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
  // A real row to assistive tech: indexed after the header row and counted in aria-rowcount.
  const headerRows = await scope.locator('thead tr[role="row"]').count();
  expect(await empty.getAttribute('aria-rowindex')).toBe(String(headerRows + 1));
  expect(await scope.locator('table').getAttribute('aria-rowcount')).toBe(String(headerRows + 1));
  await expect(bodyRows(scope)).toHaveCount(0);
}

for (const target of TARGETS) {
  test.describe(`data-table basics [${target}]`, () => {
    runnerFor(target)(`empty data shows one full-width "No rows" row [${target}]`, async ({ page }) => {
      await open(page, target);
      await expect(tableA(page).locator('tbody tr.rdt-empty')).toHaveCount(0);
      await page.getByTestId('ctl-empty').click();
      // Table A pins `name` left: the empty cell still spans every visible column.
      await expect(tableA(page).locator('th[data-col="name"]')).toHaveClass(/\brdt-pinned\b/);
      await expectEmptyRow(tableA(page), 'No rows');
      await page.getByTestId('ctl-rows').click();
      await expect(bodyRows(tableA(page))).toHaveCount(4);
      await expect(tableA(page).locator('tbody tr.rdt-empty')).toHaveCount(0);
    });

    runnerFor(target)(`a table with data never paints the empty row while it mounts [${target}]`, async ({ page }) => {
      // Sample every frame from navigation on, piercing shadow roots (on Lit the demo itself is a
      // shadow host, so `basic-a` is only reachable through them): the empty-state row must not
      // flash before the table has built its columns and rows (it did for 1-2 frames on React).
      // Positive control: sampling runs until a record row (`tr.rdt-tr` in tbody) of table A has
      // been seen, plus a few frames, so a sampler that never found the table cannot pass.
      await page.addInitScript(() => {
        const w = window as unknown as { __rdtEmptySeen: number; __rdtRecordSeen: boolean; __rdtSampleDone: boolean };
        w.__rdtEmptySeen = 0;
        w.__rdtRecordSeen = false;
        w.__rdtSampleDone = false;
        type Root = Document | ShadowRoot | Element;
        const shadowOf = (el: Element): ShadowRoot | null =>
          (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot ?? null;
        // Every match of `sel` under `root`, descending into open shadow roots.
        const findAll = (root: Root, sel: string, out: Element[] = []): Element[] => {
          out.push(...Array.from(root.querySelectorAll(sel)));
          for (const el of Array.from(root.querySelectorAll('*'))) {
            const sr = shadowOf(el);
            if (sr) findAll(sr, sel, out);
          }
          return out;
        };
        const started = performance.now();
        let framesAfterRecord = 0;
        const tick = () => {
          // Table A has data from the start (table B is the deliberately empty one).
          const a = findAll(document, '[data-testid="basic-a"]')[0];
          if (a) {
            w.__rdtEmptySeen = Math.max(w.__rdtEmptySeen, findAll(a, 'tr.rdt-empty').length);
            if (findAll(a, 'tbody tr.rdt-tr').length > 0) w.__rdtRecordSeen = true;
          }
          if (w.__rdtRecordSeen) framesAfterRecord++;
          if (framesAfterRecord >= 10 || performance.now() - started > 15_000) {
            w.__rdtSampleDone = true;
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await open(page, target);
      await page.waitForFunction(() => (window as unknown as { __rdtSampleDone: boolean }).__rdtSampleDone === true, null, { timeout: 20_000 });
      const seen = await page.evaluate(() => {
        const w = window as unknown as { __rdtEmptySeen: number; __rdtRecordSeen: boolean };
        return { empty: w.__rdtEmptySeen, record: w.__rdtRecordSeen };
      });
      expect(seen.record).toBe(true);
      expect(seen.empty).toBe(0);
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
      // The rows it keeps are dimmed.
      expect(await tableA(page).locator('tbody').evaluate((el) => getComputedStyle(el).opacity)).toBe('0.6');
      await page.getByTestId('ctl-loading').click();
      await expect(tableA(page).locator('.rdt-loading')).toHaveCount(0);
      expect(await tableA(page).locator('tbody').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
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

    runnerFor(target)(`rowClass on the windowed body: absolute index, record rows [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('rc-index').click();
      const rows = bodyRows(tableC(page));
      await expect(rows.first()).toHaveClass(/\bidx-0\b/);
      await expect(rows.nth(1)).toHaveClass(/\bidx-1\b/);
      for (const r of await rows.all()) {
        const idx = await r.getAttribute('data-index');
        await expect(r).toHaveClass(new RegExp('\\bidx-' + idx + '\\b'));
      }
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

// ── Column align / minWidth / maxWidth and cancelEditing() (surface freeze §10) ──────────────
const tableD = (page: Page) => page.getByTestId('basic-d');
const editors = (page: Page) => tableD(page).locator('[data-editing-cell]');
const firstNameCell = (page: Page) => tableD(page).locator('tbody tr.rdt-tr').first().locator('td[data-col="name"]');

async function dragResize(page: Page, colId: string, dx: number) {
  const handle = tableA(page).locator(`th[data-col="${colId}"] button.rdt-resize-handle`);
  const hb = await handle.boundingBox();
  expect(hb, 'resize handle must have a layout box').not.toBeNull();
  const x = hb!.x + hb!.width / 2;
  const y = hb!.y + hb!.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  const step = dx / 4;
  for (let i = 1; i <= 4; i++) await page.mouse.move(x + step * i, y, { steps: 2 });
  await page.mouse.up();
}

for (const target of TARGETS) {
  test.describe(`data-table column align / min / max and cancelEditing [${target}]`, () => {
    runnerFor(target)(`align: 'end' sets text-align on the th and the td [${target}]`, async ({ page }) => {
      await open(page, target);
      const th = tableA(page).locator('th[data-col="amount"]');
      const td = tableA(page).locator('tbody tr.rdt-tr').first().locator('td[data-col="amount"]');
      await expect.poll(() => th.evaluate((el) => getComputedStyle(el).textAlign)).toBe('end');
      expect(await td.evaluate((el) => getComputedStyle(el).textAlign)).toBe('end');
      // A column without align keeps the stylesheet default.
      const nameTd = tableA(page).locator('tbody tr.rdt-tr').first().locator('td[data-col="name"]');
      expect(await nameTd.evaluate((el) => getComputedStyle(el).textAlign)).not.toBe('end');
    });

    runnerFor(target)(`resizing stops at maxWidth and at minWidth [${target}]`, async ({ page }) => {
      await open(page, target);
      const th = tableA(page).locator('th[data-col="amount"]');
      const width = () => th.evaluate((el) => (el as HTMLElement).style.width);
      await expect.poll(width).toBe('120px');
      await dragResize(page, 'amount', 300);
      await expect.poll(width).toBe('160px');
      // The model and resize-change carry the clamped width, not the raw drag size.
      await expect(page.getByTestId('a-amount-size')).toHaveText('160');
      await dragResize(page, 'amount', -400);
      await expect.poll(width).toBe('80px');
      await expect(page.getByTestId('a-amount-size')).toHaveText('80');
    });

    runnerFor(target)(`cancelEditing() closes a cell editor without committing [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('d-edit-cell').click();
      await expect(editors(page)).toHaveCount(1);
      await expect(editors(page).first()).toBeFocused();
      await page.keyboard.type('XYZ');
      await page.keyboard.press('F8');
      await expect(editors(page)).toHaveCount(0);
      await expect(firstNameCell(page)).toHaveText('Alpha');
      // Move focus out of the grid: a blur after the cancel must not commit either.
      await page.mouse.click(2, 2);
      await page.waitForTimeout(300);
      await expect(page.getByTestId('d-cell-commits')).toHaveText('0');
      await expect(firstNameCell(page)).toHaveText('Alpha');
    });

    runnerFor(target)(`cancelEditing() closes a row editor without committing [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('d-edit-row').click();
      await expect(editors(page)).toHaveCount(2);
      await expect(editors(page).first()).toBeFocused();
      await page.keyboard.type('XYZ');
      await page.keyboard.press('F8');
      await expect(editors(page)).toHaveCount(0);
      await expect(firstNameCell(page)).toHaveText('Alpha');
      // Move focus out of the grid: a blur after the cancel must not commit either.
      await page.mouse.click(2, 2);
      await page.waitForTimeout(300);
      await expect(page.getByTestId('d-row-commits')).toHaveText('0');
      await expect(page.getByTestId('d-cell-commits')).toHaveText('0');
      await expect(firstNameCell(page)).toHaveText('Alpha');
    });

    runnerFor(target)(`cancelEditing() with nothing open throws nothing [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('d-cancel').click();
      await expect(page.getByTestId('d-cancel-result')).toHaveText('ok');
      await expect(editors(page)).toHaveCount(0);
    });

    runnerFor(target)(`cancelEditing() drops an edit parked for a page switch [${target}]`, async ({ page }) => {
      await open(page, target);
      await page.getByTestId('d-edit-cancel-parked').click();
      await expect(firstNameCell(page)).toHaveText('Delta');
      await page.waitForTimeout(500);
      await expect(editors(page)).toHaveCount(0);
    });
  });
}
