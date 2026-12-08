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
// against the displayed value (string contains). n = 1..30: `12` matches exactly the row 12.
// Before the fix table-core's auto rule (inNumberRange) read `12` as the range [1, 2].
// C-07: focusing a filter drop-in and leaving it without a change applies nothing — no
// column-search-change and the page stays where it was.
for (const target of TARGETS) {
  runnerFor(target)(`data-table-filter-events [${target}]: V-NEW-1 typing 12 in a numeric column's filter box matches the text`, async ({ page }) => {
    await page.goto(`/?example=DataTableFilterEvents&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    const table = page.getByTestId('num-table');
    const bodyRows = table.locator('tbody tr');
    await expect.poll(async () => bodyRows.count(), { timeout: 15_000 }).toBe(10);
    await table.locator('input.rdt-col-filter').fill('12');
    await expect.poll(async () => (await table.locator('tbody td').allTextContents()).map((t) => t.trim()), { timeout: 10_000 })
      .toEqual(['12']);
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
