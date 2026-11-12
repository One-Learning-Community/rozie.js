import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * 1.0 surface freeze §3 — `filter-change` is split. Typing in the search box fires
 * `search-change` once and `column-filter-change` zero times; a per-column filter fires the
 * reverse. DOM assertions only.
 */
const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

function runnerFor(target: Target) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  return !built ? test.fixme : test;
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-filter-events [${target}]: search-change and column-filter-change are separate`, async ({ page }) => {
    await page.goto(`/?example=DataTableFilterEvents&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    const searchCount = page.getByTestId('search-count');
    const columnCount = page.getByTestId('column-count');
    const search = mount.locator('[role="searchbox"]').first();
    await expect(search).toBeVisible({ timeout: 15_000 });

    await search.fill('Paris');
    await expect.poll(async () => searchCount.textContent(), { timeout: 10_000 }).toBe('1');
    await expect(page.getByTestId('last-search')).toHaveText('{"globalFilter":"Paris"}');
    expect(await columnCount.textContent()).toBe('0');

    const colFilter = mount.locator('input.rdt-col-filter').first();
    await colFilter.fill('Gam');
    await expect.poll(async () => columnCount.textContent(), { timeout: 10_000 }).toBe('1');
    await expect(page.getByTestId('last-column')).toHaveText('{"columnFilters":[{"id":"name","value":"Gam"}]}');
    expect(await searchCount.textContent()).toBe('1');
  });
}
