import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, type Page } from '@playwright/test';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * 1.0 surface freeze §5 — the `labels` prop, on `examples/demos/DataTableLabelsDemo.rozie`.
 *
 *   - No `labels`: every built-in string is the English text the table rendered before the prop
 *     existed (search box, Columns menu, header menu/resize names, selection checkboxes, pager,
 *     page status, sort announcement).
 *   - The Spanish object: the same places render the Spanish text; keys it leaves out stay
 *     English; the sort live region speaks `labels.sorted` / `labels.sortCleared`.
 *   - Swapping in a second object changes the text in place: DOM nodes captured before the swap
 *     are still connected after it (no remount).
 *   - Mutating one key of the same object in place updates the text (the per-key cache compare).
 *     Angular does not see an in-place change to an input that keeps its identity, so there the
 *     case asserts the documented path instead: a new object.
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
  await page.goto(`/?example=DataTableLabels&target=${target}`);
  await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 15_000 });
}

const text = (page: Page, sel: string) => page.locator(sel).first().textContent().then((t) => (t ?? '').trim());
const attr = (page: Page, sel: string, name: string) => page.locator(sel).first().getAttribute(name);
const announce = (page: Page) => page.locator('[data-rdt-sortfilter-announce]');

for (const target of TARGETS) {
  test.describe(`data-table labels [${target}]`, () => {
    runnerFor(target)(`no labels: the English text is unchanged [${target}]`, async ({ page }) => {
      await open(page, target);
      expect(await attr(page, '.rdt-global-filter', 'aria-label')).toBe('Search table');
      expect(await text(page, '.rdt-colvis-summary')).toBe('Columns');
      expect(await attr(page, '.rdt-colvis-menu', 'aria-label')).toBe('Toggle columns');
      await expect(page.getByRole('button', { name: 'Column options for Name', exact: true })).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Resize Score', exact: true })).toHaveCount(1);
      await expect(page.getByRole('checkbox', { name: 'Select all rows', exact: true })).toHaveCount(1);
      await expect(page.getByRole('checkbox', { name: 'Select row', exact: true })).toHaveCount(10);
      expect(await attr(page, '.rdt-pagination', 'aria-label')).toBe('Pagination');
      expect(await text(page, '.rdt-page-prev')).toBe('Prev');
      expect(await text(page, '.rdt-page-next')).toBe('Next');
      expect(await text(page, '.rdt-page-status')).toBe('Page 1 of 2');
      expect(await attr(page, 'select.rdt-page-size', 'aria-label')).toBe('Rows per page');
      await page.getByTestId('call-sort-score').click();
      await expect(announce(page)).toHaveText('Sorted by Score, descending', { timeout: 10_000 });
      await page.getByTestId('call-clear-sort').click();
      await expect(announce(page)).toHaveText('Sorting cleared', { timeout: 10_000 });
    });

    runnerFor(target)(`Spanish labels render in every built-in place [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('ctl-es').click();
      await expect.poll(() => attr(page, '.rdt-global-filter', 'aria-label')).toBe('Buscar en la tabla');
      expect(await text(page, '.rdt-colvis-summary')).toBe('Columnas');
      expect(await attr(page, '.rdt-colvis-menu', 'aria-label')).toBe('Mostrar columnas');
      await expect(page.getByRole('button', { name: 'Opciones de Name', exact: true })).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Redimensionar Score', exact: true })).toHaveCount(1);
      await expect(page.getByRole('checkbox', { name: 'Seleccionar todas las filas', exact: true })).toHaveCount(1);
      await expect(page.getByRole('checkbox', { name: 'Seleccionar fila', exact: true })).toHaveCount(10);
      expect(await attr(page, '.rdt-pagination', 'aria-label')).toBe('Paginación');
      expect(await text(page, '.rdt-page-prev')).toBe('Anterior');
      expect(await text(page, '.rdt-page-next')).toBe('Siguiente');
      expect(await text(page, '.rdt-page-status')).toBe('Página 1 de 2');
      expect(await attr(page, 'select.rdt-page-size', 'aria-label')).toBe('Filas por página');

      // Header menu: translated keys render, the ones the object leaves out stay English.
      await page.getByRole('button', { name: 'Opciones de Name', exact: true }).click();
      const menu = page.locator('[role="menu"].rdt-col-menu:visible');
      await expect(menu).toBeVisible();
      await expect(menu.getByRole('menuitem', { name: 'Ocultar columna', exact: true })).toBeVisible();
      await expect(menu.getByRole('menuitem', { name: 'Pin left', exact: true })).toBeVisible();
      await page.keyboard.press('Escape');

      await page.getByTestId('call-sort-score').click();
      await expect(announce(page)).toHaveText('Ordenado por Score, descendente', { timeout: 10_000 });
      await page.getByTestId('call-clear-sort').click();
      await expect(announce(page)).toHaveText('Orden quitado', { timeout: 10_000 });
    });

    runnerFor(target)(`swapping the labels object updates the text without a remount [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('ctl-es').click();
      await expect.poll(() => text(page, '.rdt-page-status')).toBe('Página 1 de 2');
      const status = await page.locator('.rdt-page-status').first().elementHandle();
      const search = await page.locator('.rdt-global-filter').first().elementHandle();
      const firstRow = await page.locator('tbody tr').first().elementHandle();

      await page.getByTestId('ctl-alt').click();
      await expect.poll(() => text(page, '.rdt-page-status')).toBe('1/2');
      expect(await attr(page, '.rdt-global-filter', 'aria-label')).toBe('Filter rows');
      expect(await text(page, '.rdt-colvis-summary')).toBe('Fields');
      expect(await text(page, '.rdt-page-prev')).toBe('Back');
      expect(await text(page, '.rdt-page-next')).toBe('Forward');
      // Keys the second object leaves out fall back to English, not to the Spanish object.
      expect(await attr(page, '.rdt-pagination', 'aria-label')).toBe('Pagination');
      await expect(page.getByRole('button', { name: 'Column options for Name', exact: true })).toHaveCount(1);

      expect(await status!.evaluate((el) => el.isConnected)).toBe(true);
      expect(await search!.evaluate((el) => el.isConnected)).toBe(true);
      expect(await firstRow!.evaluate((el) => el.isConnected)).toBe(true);
      expect(await status!.evaluate((el) => (el.textContent ?? '').trim())).toBe('1/2');

      await page.getByTestId('call-sort-score').click();
      await expect(announce(page)).toHaveText('Score high to low', { timeout: 10_000 });

      await page.getByTestId('ctl-none').click();
      await expect.poll(() => text(page, '.rdt-page-status')).toBe('Page 1 of 2');
      expect(await text(page, '.rdt-colvis-summary')).toBe('Columns');
      expect(await status!.evaluate((el) => el.isConnected)).toBe(true);
    });

    runnerFor(target)(`mutating one key of the same labels object in place updates the text [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('ctl-es').click();
      await expect.poll(() => text(page, '.rdt-page-prev')).toBe('Anterior');
      const prev = await page.locator('.rdt-page-prev').first().elementHandle();
      await page.getByTestId('ctl-mutate-prev').click();
      if (target === 'angular') {
        // Angular: the DataTable input keeps its identity, so an in-place key change is not
        // seen (documented: pass a new object on React/Angular/Lit). A new object still works.
        await expect.poll(() => text(page, '.rdt-page-prev')).toBe('Anterior');
        await page.getByTestId('ctl-alt').click();
        await expect.poll(() => text(page, '.rdt-page-prev')).toBe('Back');
        expect(await prev!.evaluate((el) => el.isConnected)).toBe(true);
        return;
      }
      await expect.poll(() => text(page, '.rdt-page-prev')).toBe('Atrás');
      // The other keys of the same object are unchanged, and the button was not remounted.
      expect(await text(page, '.rdt-page-next')).toBe('Siguiente');
      expect(await prev!.evaluate((el) => el.isConnected)).toBe(true);
    });
  });
}
