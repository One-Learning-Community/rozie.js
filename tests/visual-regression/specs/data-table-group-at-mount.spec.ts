import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * 1.0 surface freeze Task 7b — a model slice bound to a non-empty value from the FIRST render
 * is applied at mount on every target. The bug: `grouping` bound at mount rendered no group
 * rows on React/Solid/Lit (the <Column> children register after the first row-model pull, and
 * table-core's grouped stage does not key on the column set). The other slices are checked at
 * mount too, plus grouping under row windowing, and two post-mount column-definition changes
 * (aggregationFn, field under a fixed id) that table-core's row-model memos do not key on.
 * DOM assertions only (no PNG baselines).
 */
const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

function runnerFor(target: Target) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  return !built ? test.fixme : test;
}

for (const target of TARGETS) {
  test.describe(`data-table-group-at-mount [${target}]`, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(`/?example=DataTableGroupAtMount&target=${target}`);
      await expect(page.getByTestId('rozie-mount')).toBeVisible();
    });

    for (const id of ['grouping-two-way', 'grouping-one-way']) {
      runnerFor(target)(`${id}: grouping ['category'] at mount renders two group rows`, async ({ page }) => {
        const table = page.getByTestId('rozie-mount').getByTestId(id);
        const headers = table.locator('[data-group-header]');
        await expect(headers).toHaveCount(2, { timeout: 15_000 });
        await expect(headers.nth(0)).toContainText('Fruit');
        await expect(headers.nth(1)).toContainText('Veg');
        // Auto-expanded (expanded unbound + grouping active) → all four leaves visible.
        await expect(table.locator('[data-group-leaf]')).toHaveCount(4, { timeout: 10_000 });
      });
    }

    runnerFor(target)("grouping-virtual: grouping ['category'] at mount with row windowing renders two group rows", async ({ page }) => {
      const table = page.getByTestId('rozie-mount').getByTestId('grouping-virtual');
      const headers = table.locator('[data-group-header]');
      await expect(headers).toHaveCount(2, { timeout: 15_000 });
      await expect(headers.nth(0)).toContainText('Fruit');
      await expect(headers.nth(1)).toContainText('Veg');
      await expect(table.locator('[data-group-leaf]')).toHaveCount(4, { timeout: 10_000 });
    });

    runnerFor(target)("agg-change: swapping a column's aggregationFn after mount updates the aggregated cells", async ({ page }) => {
      const block = page.getByTestId('rozie-mount').getByTestId('agg-change');
      const agg = block.locator('[data-group-header] td[data-agg-cell="qty"]');
      await expect(agg).toHaveText(['8', '9'], { timeout: 15_000 });
      await block.getByTestId('agg-to-max').click();
      await expect(agg).toHaveText(['5', '7'], { timeout: 10_000 });
    });

    const swapCases: Array<{ id: string; button: string; cells: string; before: string[]; after: string[]; label: string }> = [
      { id: 'agg-custom-change', button: 'agg-custom-swap', cells: '[data-group-header] td[data-agg-cell="qty"]', before: ['2', '2'], after: ['200', '200'], label: 'custom aggregationFn → another custom fn updates the aggregated cells' },
      { id: 'filter-name-change', button: 'filter-name-swap', cells: 'tbody td[data-col="name"]', before: ['Banana', 'Carrot', 'Pea'], after: ['Apple', 'Banana', 'Carrot', 'Pea'], label: 'filterFn name swap with an active filter re-filters' },
      { id: 'filter-custom-change', button: 'filter-custom-swap', cells: 'tbody td[data-col="name"]', before: ['Apple', 'Banana', 'Carrot'], after: ['Pea'], label: 'custom filterFn → another custom fn re-filters' },
      { id: 'sort-name-change', button: 'sort-name-swap', cells: 'tbody td[data-col="code"]', before: ['a1', 'a9', 'a10'], after: ['a1', 'a10', 'a9'], label: 'sortingFn name swap with an active sort re-sorts' },
      { id: 'sort-custom-change', button: 'sort-custom-swap', cells: 'tbody td[data-col="qty"]', before: ['2', '3', '5', '7'], after: ['7', '5', '3', '2'], label: 'custom sortingFn → another custom fn re-sorts' },
    ];
    for (const c of swapCases) {
      runnerFor(target)(`${c.id}: ${c.label}`, async ({ page }) => {
        const block = page.getByTestId('rozie-mount').getByTestId(c.id);
        const cells = block.locator(c.cells);
        await expect(cells).toHaveText(c.before, { timeout: 15_000 });
        await block.getByTestId(c.button).click();
        await expect(cells).toHaveText(c.after, { timeout: 10_000 });
      });
    }

    runnerFor(target)("field-change: swapping a column's field under a fixed id updates the body", async ({ page }) => {
      const block = page.getByTestId('rozie-mount').getByTestId('field-change');
      const cells = block.locator('tbody td[data-col="metric"]');
      await expect(cells).toHaveText(['3', '5', '2', '7'], { timeout: 15_000 });
      await block.getByTestId('field-to-name').click();
      await expect(cells).toHaveText(['Apple', 'Banana', 'Carrot', 'Pea'], { timeout: 10_000 });
    });

    runnerFor(target)('sorting [{name desc}] at mount sorts the body', async ({ page }) => {
      const table = page.getByTestId('rozie-mount').getByTestId('sorting-bound');
      const names = table.locator('tbody td[data-col="name"]');
      await expect(names).toHaveCount(4, { timeout: 15_000 });
      await expect(names).toHaveText(['Pea', 'Carrot', 'Banana', 'Apple']);
    });

    runnerFor(target)('columnFilters [{category Veg}] at mount filters the body', async ({ page }) => {
      const table = page.getByTestId('rozie-mount').getByTestId('filters-bound');
      const names = table.locator('tbody td[data-col="name"]');
      await expect(names).toHaveText(['Carrot', 'Pea'], { timeout: 15_000 });
    });

    runnerFor(target)("expanded {'0': true} at mount shows row 0's detail", async ({ page }) => {
      const table = page.getByTestId('rozie-mount').getByTestId('expanded-bound');
      await expect(table.locator('[data-detail-row]')).toHaveCount(1, { timeout: 15_000 });
      await expect(table.getByTestId('at-mount-detail')).toHaveText('Detail Apple');
    });

    runnerFor(target)('columnPinning {start:[qty]} at mount pins qty first', async ({ page }) => {
      const table = page.getByTestId('rozie-mount').getByTestId('pinning-bound');
      const firstRowCells = table.locator('tbody tr.rdt-tr').first().locator('td[data-col]');
      await expect(firstRowCells).toHaveCount(2, { timeout: 15_000 });
      await expect(firstRowCells.nth(0)).toHaveAttribute('data-col', 'qty');
      await expect(firstRowCells.nth(0)).toHaveClass(/rdt-pinned/);
    });

    runnerFor(target)('columnVisibility {qty:false} at mount hides qty', async ({ page }) => {
      const table = page.getByTestId('rozie-mount').getByTestId('visibility-bound');
      await expect(table.locator('tbody td[data-col="name"]')).toHaveCount(4, { timeout: 15_000 });
      expect(await table.locator('[data-col="qty"]').count()).toBe(0);
    });
  });
}
