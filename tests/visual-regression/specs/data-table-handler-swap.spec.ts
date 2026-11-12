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
      await page.locator('.rdt-global-filter').fill('Row 1');
      await expect(page.getByTestId('last-search')).toHaveText('a:Row 1');
      const aBefore = await count(page, 'search-a');
      expect(aBefore).toBeGreaterThan(0);

      await flipToB(page);
      await page.locator('.rdt-global-filter').fill('Row 2');
      await expect(page.getByTestId('last-search')).toHaveText('b:Row 2');
      expect(await count(page, 'search-b')).toBeGreaterThan(0);
      expect(await count(page, 'search-a')).toBe(aBefore);
    });

    runnerFor(target)(`page-change reaches the handler chosen after mount [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.locator('.rdt-page-next').click();
      await expect(page.getByTestId('last-page')).toHaveText('a:1');
      const aBefore = await count(page, 'page-a');

      await flipToB(page);
      await page.locator('.rdt-page-next').click();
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
