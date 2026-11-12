import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, type Page } from '@playwright/test';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * 1.0 surface freeze §4 — chrome opt-outs, `pageSizeOptions`, and the per-column disables, on
 * `examples/demos/DataTableChromeDemo.rozie`.
 *
 *   - No props set: toolbar, pager, Columns menu and header ⋯ triggers all render; the
 *     rows-per-page select offers 10/25/50/100.
 *   - disableToolbar hides `.rdt-toolbar`; disablePager hides `.rdt-pagination` (the body still
 *     shows `pageSize` rows); disableColumnMenu hides `.rdt-colvis` and every header ⋯ trigger
 *     but keeps the search box.
 *   - pageSizeOptions=[5, 20] with pageSize 10 → options 5/10/20 with 10 selected.
 *   - `score` (disableResize + disableHiding + disablePinning): no resize handle, absent from
 *     the Columns menu, and no ⋯ trigger (its menu would have no actions). `city`
 *     (disablePinning only): its menu has "Hide column" and no pin actions.
 *   - The pinColumn / toggleColumnVisibility verbs still act on `score`.
 *   - `#toolbar` / `#pager` (ctl-slots): a filled slot replaces the built-in bar; its context
 *     functions drive the same paths as the built-in controls (search-change fires, the column
 *     toggles, the page moves, the size changes); disableToolbar / disablePager hide the region
 *     even when the slot is filled.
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
  await page.goto(`/?example=DataTableChrome&target=${target}`);
  await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 15_000 });
}

const optionValues = (page: Page) =>
  page.locator('select.rdt-page-size option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value));

for (const target of TARGETS) {
  test.describe(`data-table chrome opt-outs [${target}]`, () => {
    runnerFor(target)(`defaults: toolbar, pager, Columns menu and header triggers render; sizes 10/25/50/100 [${target}]`, async ({ page }) => {
      await open(page, target);
      await expect(page.locator('.rdt-toolbar')).toHaveCount(1);
      await expect(page.locator('.rdt-pagination')).toHaveCount(1);
      await expect(page.locator('.rdt-colvis')).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Column options for Name', exact: true })).toHaveCount(1);
      await expect.poll(() => optionValues(page)).toEqual(['10', '25', '50', '100']);
      await expect(page.locator('select.rdt-page-size')).toHaveValue('10');
      await expect(page.locator('tbody tr')).toHaveCount(10);
    });

    runnerFor(target)(`disableToolbar hides the toolbar [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('ctl-disable-toolbar').check();
      await expect(page.locator('.rdt-toolbar')).toHaveCount(0);
      await expect(page.locator('.rdt-global-filter')).toHaveCount(0);
      await expect(page.locator('.rdt-pagination')).toHaveCount(1);
      await page.getByTestId('ctl-disable-toolbar').uncheck();
      await expect(page.locator('.rdt-toolbar')).toHaveCount(1);
    });

    runnerFor(target)(`disablePager hides the pager; the body still shows pageSize rows [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('ctl-disable-pager').check();
      await expect(page.locator('.rdt-pagination')).toHaveCount(0);
      await expect(page.locator('tbody tr')).toHaveCount(10);
      await expect(page.locator('.rdt-toolbar')).toHaveCount(1);
    });

    runnerFor(target)(`disableColumnMenu hides the Columns menu and every header trigger; search stays [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('ctl-disable-column-menu').check();
      await expect(page.locator('.rdt-colvis')).toHaveCount(0);
      await expect(page.locator('.rdt-col-menu-trigger')).toHaveCount(0);
      await expect(page.locator('.rdt-global-filter')).toHaveCount(1);
      // The column menus are UI only: resize handles stay.
      await expect(page.getByRole('button', { name: 'Resize Name', exact: true })).toHaveCount(1);
    });

    runnerFor(target)(`pageSizeOptions [5, 20] with pageSize 10 → 5/10/20, 10 selected [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('ctl-custom-sizes').check();
      await expect.poll(() => optionValues(page)).toEqual(['5', '10', '20']);
      await expect(page.locator('select.rdt-page-size')).toHaveValue('10');
      await page.locator('select.rdt-page-size').selectOption('5');
      await expect(page.locator('tbody tr')).toHaveCount(5);
      await expect.poll(() => optionValues(page)).toEqual(['5', '20']);
    });

    runnerFor(target)(`per-column disables: score has no resize handle, no Columns entry, no menu; city has no pin actions [${target}]`, async ({ page }) => {
      await open(page, target);
      await expect(page.locator('thead th[data-col="score"]')).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Resize Score', exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Resize Name', exact: true })).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Column options for Score', exact: true })).toHaveCount(0);

      await page.locator('.rdt-colvis-summary').click();
      await expect.poll(() => page.locator('.rdt-colvis-label').allTextContents().then((t) => t.map((s) => s.trim())))
        .toEqual(['Name', 'City']);

      await page.getByRole('button', { name: 'Column options for City', exact: true }).click();
      const menu = page.locator('[role="menu"].rdt-col-menu:visible');
      await expect(menu).toBeVisible();
      await expect(menu.getByRole('menuitem', { name: 'Hide column' })).toBeVisible();
      await expect(menu.getByRole('menuitem', { name: 'Pin left' })).toHaveCount(0);
      await expect(menu.getByRole('menuitem', { name: 'Pin right' })).toHaveCount(0);
      await expect(menu.getByRole('menuitem', { name: 'Unpin' })).toHaveCount(0);
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: 'Column options for Name', exact: true }).click();
      const nameMenu = page.locator('[role="menu"].rdt-col-menu:visible');
      await expect(nameMenu.getByRole('menuitem', { name: 'Pin left' })).toBeVisible();
      await expect(nameMenu.getByRole('menuitem', { name: 'Hide column' })).toBeVisible();
      await page.keyboard.press('Escape');
    });

    runnerFor(target)(`the select shows the live size after mount and after a pageSizeOptions change; no option-selected warning [${target}]`, async ({ page }) => {
      const selectedLogs: string[] = [];
      page.on('console', (msg) => {
        if ((msg.type() === 'error' || msg.type() === 'warning') && /selected/i.test(msg.text())) selectedLogs.push(msg.text());
      });
      await open(page, target);
      const select = page.locator('select.rdt-page-size');
      await expect(select).toHaveValue('10');
      // The source sets no per-option `selected`; the select's `:value` picks the size. Lit is the
      // exception by EMITTER design, unchanged from before this wave: the Lit emitter lowers a
      // select `:value` into `?selected=${opt === value}` on each option (the base build already
      // emitted `?selected=${10 === this.pageSize()}` for the old static options), so there the
      // live option carries `selected=""`.
      await expect(page.locator('select.rdt-page-size option[selected]')).toHaveCount(target === 'lit' ? 1 : 0);

      await page.getByTestId('ctl-custom-sizes').check();
      await expect.poll(() => optionValues(page)).toEqual(['5', '10', '20']);
      await expect(select).toHaveValue('10');

      await page.getByTestId('ctl-sizes-b').click();
      await expect.poll(() => optionValues(page)).toEqual(['10', '15', '30']);
      await expect(select).toHaveValue('10');
      await expect(page.locator('tbody tr')).toHaveCount(10);

      await select.selectOption('15');
      await expect(page.locator('tbody tr')).toHaveCount(15);
      await expect.poll(() => optionValues(page)).toEqual(['15', '30']);
      await expect(select).toHaveValue('15');
      expect(selectedLogs).toEqual([]);
    });

    runnerFor(target)(`<Column> disableResize + disableHiding apply and toggle at runtime [${target}]`, async ({ page }) => {
      await open(page, target);
      await expect(page.getByRole('button', { name: 'Resize City', exact: true })).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Column options for City', exact: true })).toHaveCount(1);

      await page.getByTestId('ctl-city-locked').check();
      await expect(page.getByRole('button', { name: 'Resize City', exact: true })).toHaveCount(0);
      // disablePinning + disableHiding → no action left → no menu trigger.
      await expect(page.getByRole('button', { name: 'Column options for City', exact: true })).toHaveCount(0);
      await page.locator('.rdt-colvis-summary').click();
      await expect.poll(() => page.locator('.rdt-colvis-label').allTextContents().then((t) => t.map((s) => s.trim())))
        .toEqual(['Name']);
      await page.locator('.rdt-colvis-summary').click();

      await page.getByTestId('ctl-city-locked').uncheck();
      await expect(page.getByRole('button', { name: 'Resize City', exact: true })).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Column options for City', exact: true })).toHaveCount(1);
      await page.locator('.rdt-colvis-summary').click();
      await expect.poll(() => page.locator('.rdt-colvis-label').allTextContents().then((t) => t.map((s) => s.trim())))
        .toEqual(['Name', 'City']);
    });

    runnerFor(target)(`the pinColumn / toggleColumnVisibility verbs still act on a disabled column [${target}]`, async ({ page }) => {
      await open(page, target);
      const th = page.locator('thead th[data-col="score"]');
      await page.getByTestId('verb-pin-score').click();
      await expect.poll(() => th.evaluate((el) => (el as HTMLElement).style.position)).toBe('sticky');
      await page.getByTestId('verb-hide-score').click();
      await expect(th).toHaveCount(0);
    });
  });

  test.describe(`data-table #toolbar / #pager slots [${target}]`, () => {
    const openSlotted = async (page: Page) => {
      await open(page, target);
      await page.getByTestId('ctl-slots').check();
      await expect(page.getByTestId('custom-toolbar')).toBeVisible();
    };

    runnerFor(target)(`switching r-if branches mounts a fresh table: page 1, a new <table> node [${target}]`, async ({ page }) => {
      // The default table and the slotted one are two branches of one r-if chain. React used to
      // reuse one DataTable instance across them (its page index and DOM carried over); every
      // target must remount, as Vue does.
      await open(page, target);
      await page.locator('.rdt-page-next').click();
      await expect(page.locator('.rdt-page-status')).toContainText('Page 2 of');
      await page.locator('table').first().evaluate((el) => {
        (el as HTMLElement & { __branchMark?: boolean }).__branchMark = true;
      });
      await page.getByTestId('ctl-slots').check();
      await expect(page.getByTestId('custom-pager')).toBeVisible();
      await expect(page.getByTestId('custom-page-status')).toHaveText('page 1 / 3');
      expect(
        await page.locator('table').first().evaluate((el) => (el as HTMLElement & { __branchMark?: boolean }).__branchMark === true),
      ).toBe(false);
    });

    runnerFor(target)(`a filled #toolbar replaces the built-in toolbar; setGlobalFilter narrows rows and fires search-change [${target}]`, async ({ page }) => {
      await openSlotted(page);
      await expect(page.locator('.rdt-global-filter')).toHaveCount(0);
      await expect(page.locator('.rdt-toolbar')).toHaveCount(0);
      await expect(page.locator('.rdt-colvis')).toHaveCount(0);
      await expect(page.locator('tbody tr')).toHaveCount(10);

      await page.getByTestId('custom-search').fill('Paris');
      // Paris rows: Alpha, Gamma, Lambda, Upsilon.
      await expect(page.locator('tbody tr')).toHaveCount(4);
      await expect(page.getByTestId('custom-search-value')).toHaveText('Paris');
      await expect(page.getByTestId('last-search')).toHaveText('Paris');
      await expect.poll(async () => Number(await page.getByTestId('search-count').textContent())).toBeGreaterThan(0);
    });

    runnerFor(target)(`#toolbar columns lists every leaf column; toggleColumn hides and shows it [${target}]`, async ({ page }) => {
      await openSlotted(page);
      await expect(page.getByTestId('custom-col-name')).toHaveText('Name on');
      await expect(page.getByTestId('custom-col-score')).toHaveText('Score on locked');
      await expect(page.getByTestId('custom-col-city')).toHaveText('City on');
      await page.getByTestId('custom-col-city').click();
      await expect(page.locator('thead th[data-col="city"]')).toHaveCount(0);
      await expect(page.getByTestId('custom-col-city')).toHaveText('City off');
      await page.getByTestId('custom-col-city').click();
      await expect(page.locator('thead th[data-col="city"]')).toHaveCount(1);
      await expect(page.getByTestId('custom-col-city')).toHaveText('City on');
    });

    runnerFor(target)(`a filled #pager replaces the built-in pager; next / prev / setPage / setPageSize work [${target}]`, async ({ page }) => {
      await openSlotted(page);
      await expect(page.getByTestId('custom-pager')).toBeVisible();
      await expect(page.locator('.rdt-pagination')).toHaveCount(0);
      await expect(page.locator('.rdt-page-next')).toHaveCount(0);
      await expect(page.getByTestId('custom-page-status')).toHaveText('page 1 / 3');
      await expect(page.getByTestId('custom-page-size')).toHaveText('10');
      await expect(page.getByTestId('custom-size-options')).toHaveText('10,25,50,100');
      await expect(page.getByTestId('custom-prev')).toBeDisabled();

      await page.getByTestId('custom-next').click();
      await expect(page.getByTestId('custom-page-status')).toHaveText('page 2 / 3');
      await expect(page.locator('tbody tr').first()).toContainText('Lambda');
      await expect(page.getByTestId('custom-prev')).toBeEnabled();
      await page.getByTestId('custom-next').click();
      await expect(page.getByTestId('custom-page-status')).toHaveText('page 3 / 3');
      await expect(page.getByTestId('custom-next')).toBeDisabled();
      await page.getByTestId('custom-prev').click();
      await expect(page.getByTestId('custom-page-status')).toHaveText('page 2 / 3');
      await page.getByTestId('custom-first').click();
      await expect(page.getByTestId('custom-page-status')).toHaveText('page 1 / 3');

      await page.getByTestId('custom-size-5').click();
      await expect(page.locator('tbody tr')).toHaveCount(5);
      await expect(page.getByTestId('custom-page-status')).toHaveText('page 1 / 5');
      await expect(page.getByTestId('custom-page-size')).toHaveText('5');
      // The live size is inserted into the options, as in the built-in select.
      await expect(page.getByTestId('custom-size-options')).toHaveText('5,10,25,50,100');
    });

    runnerFor(target)(`disableToolbar / disablePager hide a filled slot too [${target}]`, async ({ page }) => {
      await openSlotted(page);
      await page.getByTestId('ctl-disable-pager').check();
      await expect(page.getByTestId('custom-pager')).toBeHidden();
      await expect(page.locator('.rdt-pagination')).toHaveCount(0);
      await expect(page.getByTestId('custom-toolbar')).toBeVisible();
      await page.getByTestId('ctl-disable-toolbar').check();
      await expect(page.getByTestId('custom-toolbar')).toBeHidden();
      await expect(page.locator('.rdt-toolbar')).toHaveCount(0);
      await expect(page.locator('tbody tr')).toHaveCount(10);
      await page.getByTestId('ctl-disable-pager').uncheck();
      await page.getByTestId('ctl-disable-toolbar').uncheck();
      await expect(page.getByTestId('custom-pager')).toBeVisible();
      await expect(page.getByTestId('custom-toolbar')).toBeVisible();
      await expect(page.locator('.rdt-pagination')).toHaveCount(0);
    });
  });
}
