import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * 1.0 surface freeze §3 — `filter-change` is split. Typing in the search box fires
 * `search-change` once and `column-search-change` zero times; a per-column filter fires the
 * reverse. DOM assertions only.
 */
const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

function runnerFor(target: Target) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  return !built ? test.fixme : test;
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-filter-events [${target}]: search-change and column-search-change are separate`, async ({ page }) => {
    await page.goto(`/?example=DataTableFilterEvents&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    const searchCount = page.getByTestId('search-count');
    const columnCount = page.getByTestId('column-count');
    const search = mount.locator('[role="searchbox"]').first();
    await expect(search).toBeVisible({ timeout: 15_000 });

    await search.fill('Paris');
    await expect.poll(async () => searchCount.textContent(), { timeout: 10_000 }).toBe('1');
    await expect(page.getByTestId('last-search')).toHaveText('"Paris"');
    expect(await columnCount.textContent()).toBe('0');

    const colFilter = mount.locator('input.rdt-col-filter').first();
    await colFilter.fill('Gam');
    await expect.poll(async () => columnCount.textContent(), { timeout: 10_000 }).toBe('1');
    await expect(page.getByTestId('last-column')).toHaveText('[{"id":"name","value":"Gam"}]');
    expect(await searchCount.textContent()).toBe('1');
  });
}

// 0.10.x patch — V-NEW-1: the built-in filter box on a numeric column matches the typed text
// against the value as text (string contains). n = 1..30: `12` matches exactly the row 12, and
// `1` matches 1, 10..19 and 21. Fix round 1: FilterSelect hands back the raw number, which is an
// exact match — choosing 1 shows only the row whose value is 1.
// Before the fix table-core's auto rule (inNumberRange) read `12` as the range [1, 2].
// C-07: focusing a filter drop-in and leaving it without a change applies nothing — no
// column-search-change and the page stays where it was.
for (const target of TARGETS) {
  runnerFor(target)(`data-table-filter-events [${target}]: V-NEW-1 typing in a numeric column's filter box matches the value as text`, async ({ page }) => {
    await page.goto(`/?example=DataTableFilterEvents&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    const table = page.getByTestId('num-table');
    const bodyRows = table.locator('tbody tr');
    const cellTexts = async () => (await table.locator('tbody td').allTextContents()).map((t) => t.trim());
    await expect.poll(async () => bodyRows.count(), { timeout: 15_000 }).toBe(10);
    const box = table.locator('input.rdt-col-filter');
    await box.fill('12');
    await expect.poll(cellTexts, { timeout: 10_000 }).toEqual(['12']);
    // `1` -> 1, 10..19, 21: twelve rows, ten on the first page.
    await box.fill('1');
    await expect.poll(cellTexts, { timeout: 10_000 }).toEqual(['1', '10', '11', '12', '13', '14', '15', '16', '17', '18']);
    await table.getByRole('button', { name: 'Next' }).click();
    await expect.poll(cellTexts, { timeout: 10_000 }).toEqual(['19', '21']);
  });

  runnerFor(target)(`data-table-filter-events [${target}]: fix-1 FilterSelect on a numeric column is an exact match`, async ({ page }) => {
    await page.goto(`/?example=DataTableFilterEvents&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    const table = page.getByTestId('select-table');
    await expect.poll(async () => table.locator('tbody tr').count(), { timeout: 15_000 }).toBe(10);
    const select = table.locator('select.rdt-col-filter');
    await select.selectOption('1');
    await expect.poll(async () => (await table.locator('tbody td').allTextContents()).map((t) => t.trim()), { timeout: 10_000 })
      .toEqual(['1']);
    await expect.poll(async () => select.inputValue(), { timeout: 10_000 }).toBe('1');
    // C19: column-search-change carries the raw number, not its text.
    await expect(page.getByTestId('select-last-column')).toHaveText('[{"id":"n","value":1}]');
  });

  runnerFor(target)(`data-table-filter-events [${target}]: C-07 leaving a filter drop-in unchanged applies nothing and keeps the page`, async ({ page }) => {
    await page.goto(`/?example=DataTableFilterEvents&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    const table = page.getByTestId('dropin-table');
    await expect(table.locator('tbody tr').first()).toBeVisible({ timeout: 15_000 });
    const next = table.getByRole('button', { name: 'Next' });
    await next.click();
    await expect(page.getByTestId('dropin-page')).toHaveText('2');
    await next.click();
    await expect(page.getByTestId('dropin-page')).toHaveText('3');
    // Into the FilterText box, over to the range's min box, then out to the heading.
    await table.locator('input.rdt-col-filter[aria-label="Label"]').click();
    await table.locator('input.rdt-col-filter[aria-label="N min"]').click();
    await page.getByTestId('dropin-heading').click();
    // A later render to sync on: one more page forward.
    await next.click();
    await expect(page.getByTestId('dropin-page')).toHaveText('4');
    expect(await page.getByTestId('dropin-column-count').textContent()).toBe('0');
  });
}
