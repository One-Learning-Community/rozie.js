import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * 1.0 surface freeze §6 — the table's own DOM carries `data-rdt-*` attributes, not
 * `data-testid`. After a range selection, a Delete and a sort, the four attributes
 * (`data-rdt-range-announce`, `data-rdt-paste-announce`, `data-rdt-sortfilter-announce`,
 * `data-rdt-fill-handle`) are present, and no `[data-testid]` exists inside the table root.
 * DOM assertions only.
 */
const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

function runnerFor(target: Target) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  return !built ? test.fixme : test;
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-rdt-attrs [${target}]: data-rdt-* present, no data-testid in the table root`, async ({ page }) => {
    await page.goto(`/?example=DataTableRdtAttrs&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    const root = mount.locator('.rozie-data-table-wrap');
    await expect(root).toBeVisible({ timeout: 15_000 });

    // Range of two cells: announces the range and renders the fill handle on the corner cell.
    await mount.locator('[data-grid-cell][data-row="0"][data-col-index="1"]').click();
    await page.keyboard.press('Shift+ArrowDown');
    await expect(mount.locator('[data-rdt-range-announce]')).toHaveText(/2 rows by 1 column selected/, { timeout: 10_000 });
    await expect(mount.locator('[data-rdt-fill-handle]')).toHaveCount(1, { timeout: 10_000 });

    // Delete clears the range and announces through the paste/clear live region.
    await page.keyboard.press('Delete');
    await expect(mount.locator('[data-rdt-paste-announce]')).toHaveText(/cleared/, { timeout: 10_000 });

    // A sort announces through the sort/filter live region.
    await page.getByTestId('call-sort-score').click();
    await expect(mount.locator('[data-rdt-sortfilter-announce]')).toBeAttached({ timeout: 10_000 });

    // The attributes are valueless-present and the old test ids are gone from the table's DOM.
    expect(await mount.locator('[data-rdt-paste-announce][data-testid], [data-rdt-range-announce][data-testid], [data-rdt-sortfilter-announce][data-testid], [data-rdt-fill-handle][data-testid]').count()).toBe(0);
    expect(await root.locator('[data-testid]').count()).toBe(0);
    expect(await root.getAttribute('data-testid')).toBeNull();
  });
}
