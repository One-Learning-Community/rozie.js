import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, type Page } from '@playwright/test';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * The table calls the CURRENT event handlers (examples/demos/DataTableHandlerSwapDemo.rozie).
 *
 * The demo picks each handler by `$data.mode` and every handler writes the mode it saw into its
 * `last-*` readout. After a mode flip (no data or column change, so nothing re-feeds the table)
 * search-change / page-change / active-cell-change must reach the B handler, and the handler
 * must see mode `b`. React used to keep calling the handler of the render that last re-fed
 * table-core (the A handler, with mode `a`): `$emit` read `props.onX` from a stale closure.
 *
 * DOM assertions only (no PNG baseline). Playwright locators pierce Lit's open shadow root.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

function runnerFor(target: Target) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  return built ? test : test.fixme;
}

async function open(page: Page, target: Target) {
  await page.goto(`/?example=DataTableHandlerSwap&target=${target}`);
  await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 15_000 });
}

const count = async (page: Page, id: string) => Number(await page.getByTestId(id).textContent());

async function flipToB(page: Page) {
  await page.getByTestId('flip-mode').click();
  await expect(page.getByTestId('mode')).toHaveText('b');
}

for (const target of TARGETS) {
  test.describe(`data-table handler swap [${target}]`, () => {
    runnerFor(target)(`search-change reaches the handler chosen after mount [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.locator('.rdt-global-filter').first().fill('Row 1');
      await expect(page.getByTestId('last-search')).toHaveText('a:Row 1');
      const aBefore = await count(page, 'search-a');
      expect(aBefore).toBeGreaterThan(0);

      await flipToB(page);
      await page.locator('.rdt-global-filter').first().fill('Row 2');
      await expect(page.getByTestId('last-search')).toHaveText('b:Row 2');
      expect(await count(page, 'search-b')).toBeGreaterThan(0);
      expect(await count(page, 'search-a')).toBe(aBefore);
    });

    runnerFor(target)(`page-change reaches the handler chosen after mount [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.locator('.rdt-page-next').first().click();
      await expect(page.getByTestId('last-page')).toHaveText('a:1');
      const aBefore = await count(page, 'page-a');

      await flipToB(page);
      await page.locator('.rdt-page-next').first().click();
      await expect(page.getByTestId('last-page')).toHaveText('b:2');
      expect(await count(page, 'page-b')).toBeGreaterThan(0);
      expect(await count(page, 'page-a')).toBe(aBefore);
    });

    runnerFor(target)(`active-cell-change reaches the handler chosen after mount [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.locator('[data-grid-cell][data-row="0"]').first().click();
      await expect(page.getByTestId('last-cell')).toHaveText('a:0');
      const aBefore = await count(page, 'cell-a');

      await flipToB(page);
      await page.locator('[data-grid-cell][data-row="2"]').first().click();
      await expect(page.getByTestId('last-cell')).toHaveText('b:2');
      expect(await count(page, 'cell-b')).toBeGreaterThan(0);
      expect(await count(page, 'cell-a')).toBe(aBefore);
    });
  });
}

// data-table 0.10.x patch, Task 5. #verb-table: single selection, sortable Name, a sort-change
// handler that calls the exposed setPage(2).
//   D-04 — a verb called from inside a change handler used to be dropped (the write funnels'
//          shared `programmatic` guard). It is now queued and runs once the write settles.
//   D-07 — toggleAllRows(true) in single mode selected every row.
for (const target of TARGETS) {
  test.describe(`data-table verbs from handlers [${target}]`, () => {
    runnerFor(target)(`D-04 a verb called from a sort-change handler takes effect once [${target}]`, async ({ page }) => {
      await open(page, target);
      const table = page.getByTestId('verb-table');
      const status = table.locator('.rdt-page-status');
      await expect(status).toHaveText('Page 1 of 3', { timeout: 15_000 });
      await table.locator('.rdt-sort-btn').first().click();
      await expect(page.getByTestId('sort-hits')).toHaveText('1');
      await expect(status).toHaveText('Page 3 of 3', { timeout: 15_000 });
      await expect(page.getByTestId('verb-page')).toHaveText('2');
      // Two animation frames, then the counts are final: one sort, one page change.
      await page.evaluate(
        () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      );
      await expect(page.getByTestId('sort-hits')).toHaveText('1');
      await expect(page.getByTestId('verb-page-hits')).toHaveText('1');
    });

    runnerFor(target)(`D-07 toggleAllRows(true) never selects every row in single mode [${target}]`, async ({ page }) => {
      await open(page, target);
      const table = page.getByTestId('verb-table');
      await expect(table.locator('tbody tr').first()).toBeVisible({ timeout: 15_000 });
      await page.getByTestId('toggle-all').click();
      await page.evaluate(
        () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      );
      expect(await count(page, 'selected-count')).toBeLessThanOrEqual(1);
      expect(await table.locator('tbody input[type="checkbox"]:checked').count()).toBeLessThanOrEqual(1);
    });

    // C11 / D-17: three rows selected in `multiple`, then the mode switches to `single`: one
    // row stays selected, in the table and in the selection the parent was told about.
    runnerFor(target)(`D-17 switching selectionMode to single keeps one selected row [${target}]`, async ({ page }) => {
      await open(page, target);
      const table = page.getByTestId('flip-table');
      const boxes = table.locator('tbody input[type="checkbox"]');
      await expect(boxes.first()).toBeVisible({ timeout: 15_000 });
      for (let i = 0; i < 3; i++) await boxes.nth(i).click();
      await expect(page.getByTestId('flip-selected')).toHaveText('3');
      await page.getByTestId('flip-single').click();
      await expect(page.getByTestId('flip-sel-mode')).toHaveText('single');
      await expect(page.getByTestId('flip-selected')).toHaveText('1', { timeout: 10_000 });
      await expect.poll(async () => table.locator('tbody input[type="checkbox"]:checked').count(), { timeout: 10_000 }).toBe(1);
    });
  });
}
