import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, type Locator, type Page } from '@playwright/test';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * 1.0 surface freeze §10 ("missing basics"), on `examples/demos/DataTableBasicsDemo.rozie`.
 *
 *   Empty state — no data, a search that matches nothing (flat and grouped): one body row whose
 *   single cell spans every visible column and reads `labels.empty`. A filled `#empty` replaces
 *   the text. Under row windowing too.
 *   Loading — `table[aria-busy="true"]`, the `labels.loading` text, rows still rendered; with zero
 *   rows only the indicator shows (no empty row). A filled `#loadingIndicator` replaces the text.
 *   rowClass — string, array and object returns add classes to matching record rows; `undefined`
 *   adds nothing; a throw adds nothing; group header rows never get it; `index` is absolute.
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
  await page.goto(`/?example=DataTableBasics&target=${target}`);
  await expect(page.getByTestId('basic-a').locator('tbody tr[role="row"]').first()).toBeVisible({ timeout: 15_000 });
}

const tableA = (page: Page) => page.getByTestId('basic-a');
const tableB = (page: Page) => page.getByTestId('basic-b');
const tableC = (page: Page) => page.getByTestId('basic-c');
// Record + group rows of a body (they carry data-group-* / aria-rowindex; the empty row does not).
const bodyRows = (scope: Locator) => scope.locator('tbody tr.rdt-tr');
const leafHeaderCount = (scope: Locator) =>
  scope.locator('thead tr').first().locator('th.rdt-th').count();

// What a slot host actually shows. Light-DOM targets render the fill inside the element, so its
// innerText is it. On Lit the fill is slotted into a <slot> (not a DOM descendant, and the
// unrendered fallback stays in the DOM), so read the slot's flattened assigned elements instead
// — non-empty means the fallback is not rendered.
const shownText = (scope: Locator) =>
  scope.evaluate((el) => {
    const slot = el.querySelector('slot');
    if (slot) return slot.assignedElements({ flatten: true }).map((e) => (e.textContent ?? '').trim()).join('|');
    return (el as HTMLElement).innerText.trim();
  });

async function expectEmptyRow(scope: Locator, text: string) {
  const empty = scope.locator('tbody tr.rdt-empty');
  await expect(empty).toHaveCount(1, { timeout: 10_000 });
  const cells = empty.locator('td');
  await expect(cells).toHaveCount(1);
  await expect(cells.first()).toHaveText(text);
  const span = await cells.first().getAttribute('colspan');
  expect(Number(span)).toBe(await leafHeaderCount(scope));
  await expect(bodyRows(scope)).toHaveCount(0);
}

for (const target of TARGETS) {
  test.describe(`data-table basics [${target}]`, () => {
    runnerFor(target)(`empty data shows one full-width "No rows" row [${target}]`, async ({ page }) => {
      await open(page, target);
      await expect(tableA(page).locator('tbody tr.rdt-empty')).toHaveCount(0);
      await page.getByTestId('ctl-empty').click();
      await expectEmptyRow(tableA(page), 'No rows');
      await page.getByTestId('ctl-rows').click();
      await expect(bodyRows(tableA(page))).toHaveCount(4);
      await expect(tableA(page).locator('tbody tr.rdt-empty')).toHaveCount(0);
    });

    runnerFor(target)(`a search that matches nothing shows the empty row, flat and grouped [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('ctl-filter-none').click();
      await expectEmptyRow(tableA(page), 'No rows');
      await page.getByTestId('ctl-filter-clear').click();
      await expect(bodyRows(tableA(page))).toHaveCount(4);
      await page.getByTestId('ctl-group').click();
      await expect(tableA(page).locator('tbody tr[data-group-header]').first()).toBeVisible();
      await page.getByTestId('ctl-filter-none').click();
      await expectEmptyRow(tableA(page), 'No rows');
    });

    runnerFor(target)(`a filled #empty replaces the text [${target}]`, async ({ page }) => {
      await open(page, target);
      const cell = tableB(page).locator('tbody tr.rdt-empty td');
      await expect(cell).toHaveCount(1);
      await expect(tableB(page).locator('.custom-empty')).toBeVisible();
      await expect.poll(() => shownText(cell)).toBe('Nothing here yet');
    });

    runnerFor(target)(`loading: aria-busy, the indicator text, rows stay rendered [${target}]`, async ({ page }) => {
      await open(page, target);
      const table = tableA(page).locator('table');
      expect(await table.getAttribute('aria-busy')).toBeNull();
      await expect(tableA(page).locator('.rdt-loading')).toHaveCount(0);
      await page.getByTestId('ctl-loading').click();
      await expect(table).toHaveAttribute('aria-busy', 'true');
      await expect(tableA(page).locator('.rdt-loading')).toHaveText('Loading…');
      await expect(bodyRows(tableA(page))).toHaveCount(4);
      await page.getByTestId('ctl-loading').click();
      await expect(tableA(page).locator('.rdt-loading')).toHaveCount(0);
      expect(await table.getAttribute('aria-busy')).toBeNull();
    });

    runnerFor(target)(`loading with zero rows shows only the indicator [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('ctl-empty').click();
      await expect(tableA(page).locator('tbody tr.rdt-empty')).toHaveCount(1);
      await page.getByTestId('ctl-loading').click();
      await expect(tableA(page).locator('.rdt-loading')).toHaveText('Loading…');
      await expect(tableA(page).locator('tbody tr.rdt-empty')).toHaveCount(0);
      await page.getByTestId('ctl-loading').click();
      await expect(tableA(page).locator('tbody tr.rdt-empty')).toHaveCount(1);
    });

    runnerFor(target)(`a filled #loadingIndicator replaces the default [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('ctl-loading-b').click();
      const indicator = tableB(page).locator('.rdt-loading');
      await expect(tableB(page).locator('.custom-loading')).toBeVisible();
      await expect.poll(() => shownText(indicator)).toBe('Fetching rows');
      await expect(tableB(page).locator('table')).toHaveAttribute('aria-busy', 'true');
      await expect(tableB(page).locator('tbody tr.rdt-empty')).toHaveCount(0);
    });

    runnerFor(target)(`windowed rows: empty state and loading [${target}]`, async ({ page }) => {
      await open(page, target);
      await expect(bodyRows(tableC(page)).first()).toBeVisible();
      await expect(tableC(page).locator('tbody tr.rdt-empty')).toHaveCount(0);
      await page.getByTestId('ctl-v-empty').click();
      await expectEmptyRow(tableC(page), 'No rows');
      await page.getByTestId('ctl-loading').click();
      await expect(tableC(page).locator('table')).toHaveAttribute('aria-busy', 'true');
      await expect(tableC(page).locator('.rdt-loading')).toHaveText('Loading…');
      await expect(tableC(page).locator('tbody tr.rdt-empty')).toHaveCount(0);
    });

    runnerFor(target)(`rowClass: string, array and object forms; undefined adds nothing [${target}]`, async ({ page }) => {
      await open(page, target);
      const rows = bodyRows(tableA(page));
      await expect(rows).toHaveCount(4);
      // name → the row's classes other than rdt-tr, sorted. Polled as a whole, so a check never
      // reads the rows before a prop swap has re-rendered all of them.
      const classesByName = async () => {
        const out: Record<string, string> = {};
        for (const r of await rows.all()) {
          const name = ((await r.locator('td').first().textContent()) ?? '').trim();
          const tokens = ((await r.getAttribute('class')) ?? '').split(/\s+/).filter(Boolean);
          out[name] = (tokens.includes('rdt-tr') ? '' : 'MISSING-rdt-tr ') + tokens.filter((t) => t !== 'rdt-tr').sort().join(' ');
        }
        return out;
      };
      const expected = (late: string) => ({ Alpha: late, Beta: '', Gamma: late, Delta: '' });
      await page.getByTestId('rc-string').click();
      await expect.poll(classesByName).toEqual(expected('is-late'));
      await page.getByTestId('rc-array').click();
      await expect.poll(classesByName).toEqual(expected('arr-extra is-late'));
      await page.getByTestId('rc-object').click();
      await expect.poll(classesByName).toEqual(expected('is-late'));
      await page.getByTestId('rc-undefined').click();
      await expect.poll(classesByName).toEqual(expected(''));
    });

    runnerFor(target)(`rowClass: a throw adds nothing and the table still renders [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('rc-throw').click();
      await page.getByTestId('ctl-page2').click();
      await expect(bodyRows(tableA(page))).toHaveCount(2);
      for (const r of await bodyRows(tableA(page)).all()) {
        expect(((await r.getAttribute('class')) ?? '').trim()).toBe('rdt-tr');
      }
    });

    runnerFor(target)(`rowClass: index is absolute on page 2 [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('rc-index').click();
      await expect(bodyRows(tableA(page)).first()).toHaveClass(/\bidx-0\b/);
      await page.getByTestId('ctl-page2').click();
      await expect(bodyRows(tableA(page))).toHaveCount(2);
      await expect(bodyRows(tableA(page)).nth(0)).toHaveClass(/\bidx-4\b/);
      await expect(bodyRows(tableA(page)).nth(1)).toHaveClass(/\bidx-5\b/);
    });

    runnerFor(target)(`rowClass: group header rows never get it [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('rc-index').click();
      await page.getByTestId('ctl-group').click();
      const headers = tableA(page).locator('tbody tr[data-group-header]');
      await expect(headers.first()).toBeVisible();
      const leaves = tableA(page).locator('tbody tr[data-group-leaf]');
      await expect(leaves.first()).toHaveClass(/\bidx-\d+\b/);
      for (const h of await headers.all()) {
        expect((await h.getAttribute('class')) ?? '').not.toMatch(/idx-/);
      }
    });
  });
}

