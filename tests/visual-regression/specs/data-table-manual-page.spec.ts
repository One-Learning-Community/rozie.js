import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page, test } from '@playwright/test';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Quick task 260921-tsu — A-04, and the `manual` server-side pagination contract it sits on.
 *
 * A-04: `totalRowCount()` (gridFocusNav.rzts) read `getFilteredRowModel().rows.length`. Under
 * `manual` table-core holds ONLY the page the consumer handed it, so that length IS the page
 * size — `aria-rowcount` advertised 11 (1 header + a 10-row page) for a 137-row server dataset.
 * The body rows meanwhile carry `aria-rowindex` offset by `pageIndex * pageSize`
 * (`ariaPageOffset`), so from page 2 onward a screen reader was handed indices LARGER than the
 * advertised count — an internally inconsistent grid, not merely an understated one. The fix
 * prefers the counts the consumer passes for exactly this purpose: `rowCount`, else
 * `pageCount * pageSize`.
 *
 * The surrounding coverage gap is the reason A-04 shipped. The 260910 audit's zero-coverage
 * list names "`rowCount`/`pageCount` and the whole `manual` server-side contract (no demo
 * passes either prop)" — measured again here before writing this file: zero `:rowCount` /
 * `:pageCount` bindings existed anywhere in `examples/`, the docs demos or the VR specs. Three
 * documented props with no exercise at all.
 *
 * Fixture: examples/demos/DataTableManualPageDemo.rozie — two `<DataTable>` mounts, one per
 * count source, each fed a locally sliced 10-row page out of a 137-row master array (which is
 * exactly what a server-paginated consumer does, and what makes table-core see a 10-row
 * dataset):
 *   - `manual-rowcount`  — `:manual` + `:rowCount="137"`  → aria-rowcount 138 (137 + 1 header)
 *   - `manual-pagecount` — `:manual` + `:pageCount="14"`  → aria-rowcount 141 (14*10 + 1)
 *
 * 137 is deliberately NOT a multiple of the page size, so the two count sources cannot
 * accidentally agree: `pageCount * pageSize` is a strict over-count (140 vs 137). An
 * over-count is the safe direction — an `aria-rowindex` can never exceed it — and asserting
 * the two DIFFERENT numbers is what proves each source is actually consulted rather than one
 * of them shadowing the other.
 *
 * RED on the pre-fix build: both tables report `aria-rowcount="11"`.
 *
 * The `Next` assertions are not decoration. Without a count table-core pins `getPageCount()`
 * to -1 and `getCanNextPage()` to false, so a `manual` consumer can never leave page 0 — the
 * whole reason these two props exist. `Next` being enabled, and the page-change readout
 * advancing, is the proof the props reach table-core at all.
 *
 * DOM assertions only — no PNG baseline. The family has no pixel baseline on any target
 * (`matrix.spec.ts` has zero data-table entries); a screenshot could not read an ARIA
 * attribute anyway.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

// Empty known-failing set — `totalRowCount` lives in a shared `.rzts` partial consumed
// identically by all six emitters, so a single-target failure would be a real finding.
const KNOWN_FAILING: ReadonlySet<Target> = new Set<Target>([]);

function runnerFor(target: Target) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  return !built || KNOWN_FAILING.has(target) ? test.fixme : test;
}

async function gotoDemo(page: Page, target: Target): Promise<void> {
  await page.goto(`/?example=DataTableManualPage&target=${target}`);
  await expect(page.getByTestId('rozie-mount')).toBeVisible();
  // Both mounts must be up before any assertion: the master array is built in $onMount, so a
  // first paint can legitimately show two empty tables.
  await expect
    .poll(async () => await bodyRowCount(page, 'manual-rowcount'), { timeout: 15_000 })
    .toBe(10);
  await expect
    .poll(async () => await bodyRowCount(page, 'manual-pagecount'), { timeout: 15_000 })
    .toBe(10);
}

/**
 * Shadow-piercing walker, INLINED into every `page.evaluate` below rather than imported from
 * `./_shadow-utils`: Playwright serializes an evaluate callback with
 * `Function.prototype.toString()` and re-executes the text in the browser, so an imported
 * helper referenced from inside it throws `ReferenceError`. On Lit the `<th>`/`<td>` sit TWO
 * shadow roots deep (the demo component has one, the `<rozie-data-table>` inside it another),
 * so a plain `document.querySelector` finds nothing there.
 */
/** The `aria-rowcount` the table root advertises for one mount ('' when absent). */
async function ariaRowCount(page: Page, testid: string): Promise<string> {
  return page.evaluate((id) => {
    const deepAll = (root: Document | ShadowRoot | Element, sel: string): Element[] => {
      const out: Element[] = [...root.querySelectorAll(sel)];
      for (const el of root.querySelectorAll('*')) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) out.push(...deepAll(sr, sel));
      }
      return out;
    };
    const host = deepAll(document, `[data-testid="${id}"]`)[0];
    if (!host) return '';
    const table = deepAll(host, 'table.rozie-data-table')[0];
    return table ? table.getAttribute('aria-rowcount') || '' : '';
  }, testid);
}

/** Rendered body-row count for one mount. */
async function bodyRowCount(page: Page, testid: string): Promise<number> {
  return page.evaluate((id) => {
    const deepAll = (root: Document | ShadowRoot | Element, sel: string): Element[] => {
      const out: Element[] = [...root.querySelectorAll(sel)];
      for (const el of root.querySelectorAll('*')) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) out.push(...deepAll(sr, sel));
      }
      return out;
    };
    const host = deepAll(document, `[data-testid="${id}"]`)[0];
    if (!host) return -1;
    return deepAll(host, 'tbody tr.rdt-tr').length;
  }, testid);
}

/** The `aria-rowindex` values the rendered body rows carry, in order. */
async function bodyRowIndices(page: Page, testid: string): Promise<string[]> {
  return page.evaluate((id) => {
    const deepAll = (root: Document | ShadowRoot | Element, sel: string): Element[] => {
      const out: Element[] = [...root.querySelectorAll(sel)];
      for (const el of root.querySelectorAll('*')) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) out.push(...deepAll(sr, sel));
      }
      return out;
    };
    const host = deepAll(document, `[data-testid="${id}"]`)[0];
    if (!host) return [];
    return deepAll(host, 'tbody tr.rdt-tr').map((tr) => tr.getAttribute('aria-rowindex') || '');
  }, testid);
}

/** `{ disabled }` for one mount's pagination Next button, plus the page-status text. */
async function pagerState(
  page: Page,
  testid: string,
): Promise<{ nextDisabled: boolean; status: string }> {
  return page.evaluate((id) => {
    const deepAll = (root: Document | ShadowRoot | Element, sel: string): Element[] => {
      const out: Element[] = [...root.querySelectorAll(sel)];
      for (const el of root.querySelectorAll('*')) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) out.push(...deepAll(sr, sel));
      }
      return out;
    };
    const host = deepAll(document, `[data-testid="${id}"]`)[0];
    if (!host) return { nextDisabled: true, status: '' };
    const next = deepAll(host, 'button.rdt-page-next')[0] as HTMLButtonElement | undefined;
    const status = deepAll(host, '.rdt-page-status')[0];
    return {
      nextDisabled: next ? next.disabled : true,
      status: status ? (status.textContent || '').trim() : '',
    };
  }, testid);
}

/** Click one mount's Next button, shadow-piercingly. */
async function clickNext(page: Page, testid: string): Promise<void> {
  await page.evaluate((id) => {
    const deepAll = (root: Document | ShadowRoot | Element, sel: string): Element[] => {
      const out: Element[] = [...root.querySelectorAll(sel)];
      for (const el of root.querySelectorAll('*')) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) out.push(...deepAll(sr, sel));
      }
      return out;
    };
    const host = deepAll(document, `[data-testid="${id}"]`)[0];
    if (!host) return;
    const next = deepAll(host, 'button.rdt-page-next')[0] as HTMLButtonElement | undefined;
    if (next) next.click();
  }, testid);
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// A-04 — `rowCount` is the server-side total, and aria-rowcount must report it.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: manual + rowCount reports the SERVER total in aria-rowcount`, async ({
    page,
  }) => {
    await gotoDemo(page, target);

    // 137 data rows + 1 header row. Pre-fix this was '11' — the 10-row page table-core holds
    // plus the header — on all six.
    await expect
      .poll(async () => await ariaRowCount(page, 'manual-rowcount'), { timeout: 15_000 })
      .toBe('138');

    // The count reached table-core too: ⌈137/10⌉ = 14 pages, so Next is live. Without a count
    // getPageCount() is -1, getCanNextPage() false, and the consumer is stuck on page 0.
    const pager = await pagerState(page, 'manual-rowcount');
    expect(pager.nextDisabled).toBe(false);
    expect(pager.status).toBe('Page 1 of 14');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// A-04 — `pageCount` is the fallback source, and it yields a DIFFERENT number (140 + header),
// which is what proves it is consulted in its own right rather than shadowed by `rowCount`.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: manual + pageCount derives the total from pages x pageSize`, async ({
    page,
  }) => {
    await gotoDemo(page, target);

    // 14 pages x pageSize 10 = 140, + 1 header = 141. Deliberately NOT 138: the real dataset is
    // 137, so this is the documented upper bound, and the difference is the assertion's value.
    await expect
      .poll(async () => await ariaRowCount(page, 'manual-pagecount'), { timeout: 15_000 })
      .toBe('141');

    const pager = await pagerState(page, 'manual-pagecount');
    expect(pager.nextDisabled).toBe(false);
    expect(pager.status).toBe('Page 1 of 14');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// The consistency invariant A-04 actually breaks: on page 2 the body rows carry
// aria-rowindex 12..21 while the pre-fix aria-rowcount was 11. A count SMALLER than an index
// it advertises is invalid per WAI-ARIA, not merely imprecise.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: page 2 aria-rowindex values stay within aria-rowcount`, async ({
    page,
  }) => {
    await gotoDemo(page, target);

    await clickNext(page, 'manual-rowcount');

    // The consumer refetched: page-change fired and handed back rows 11-20.
    await expect
      .poll(async () => (await page.getByTestId('page-a-readout').textContent() || '').trim(), {
        timeout: 15_000,
      })
      .toBe('1');

    // aria-rowindex = headerRowCount(1) + absolute 0-based index + 1 → 12..21 on page 2.
    await expect
      .poll(async () => (await bodyRowIndices(page, 'manual-rowcount')).join(','), {
        timeout: 15_000,
      })
      .toBe('12,13,14,15,16,17,18,19,20,21');

    // The invariant, stated as an invariant rather than as a literal: every rendered index is
    // within the advertised count. Pre-fix max index 21 > count 11.
    const count = Number(await ariaRowCount(page, 'manual-rowcount'));
    const indices = (await bodyRowIndices(page, 'manual-rowcount')).map(Number);
    expect(Math.max(...indices)).toBeLessThanOrEqual(count);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// data-table 0.10.x patch, Task 4 — pagination and the absolute row index.
//
// #manual-grid: `manual` + grid mode over a 95-row "server" (10 pages, page size 10). The demo
// feeds the requested page from its page-change handler, or holds it until "deliver" when the
// deferred-feed toggle is on. `rowCount` (95) can be unset with a toggle.
//   G-01 — focusCell / editCell / editRow accept the absolute index getActiveCell /
//          active-cell-change report. Pre-fix they clamped it to the fed page (10 rows), so
//          editRow(25) on server page 3 went to page 1 and focusCell(47) went to page 1.
// #client-grid: client pagination, controlled `pagination`, sortable Qty.
//   D-02 — setPage(999) clamps to the last page (pre-fix: "Page 1000 of 10" on solid + angular).
//   G-08 — a page turn clears the range and reports the moved active cell, once each.
//   D-03 — page-change fires only when the payload changes (pre-fix: a sort on page 1 fired
//          page-change { pageIndex: 0 } from the page-reset guard's re-render write).
// ═══════════════════════════════════════════════════════════════════════════════════════

/** data-row / data-col-index of the grid cell that holds DOM focus (shadow-piercing). */
async function focusedCell(page: Page): Promise<string> {
  return page.evaluate(() => {
    let a: Element | null = document.activeElement;
    while (a && (a as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot?.activeElement) {
      a = (a as Element & { shadowRoot: ShadowRoot }).shadowRoot.activeElement;
    }
    const cell = a ? a.closest('[data-grid-cell]') : null;
    return cell ? `${cell.getAttribute('data-row')},${cell.getAttribute('data-col-index')}` : '';
  });
}

/** Two animation frames: lets any rAF-deferred focus landing run before a negative check. */
async function settleFrames(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
}

const readout = async (page: Page, id: string): Promise<string> =>
  ((await page.getByTestId(id).textContent()) || '').trim();

async function gotoGridDemo(page: Page, target: Target): Promise<void> {
  await gotoDemo(page, target);
  await expect
    .poll(async () => await bodyRowCount(page, 'manual-grid'), { timeout: 15_000 })
    .toBe(10);
  await expect
    .poll(async () => await bodyRowCount(page, 'client-grid'), { timeout: 15_000 })
    .toBe(10);
}

/** First body cell text of one mount. */
async function firstCellText(page: Page, testid: string): Promise<string> {
  const cell = page.getByTestId(testid).locator('tbody tr.rdt-tr [data-grid-cell]').first();
  return ((await cell.textContent()) || '').trim();
}

const status = async (page: Page, testid: string): Promise<string> =>
  (await pagerState(page, testid)).status;

/** #manual-grid to server page 3 (pageIndex 2) with its rows fed. */
async function toServerPage3(page: Page): Promise<void> {
  await clickNext(page, 'manual-grid');
  await expect.poll(() => status(page, 'manual-grid'), { timeout: 15_000 }).toBe('Page 2 of 10');
  await clickNext(page, 'manual-grid');
  await expect.poll(() => status(page, 'manual-grid'), { timeout: 15_000 }).toBe('Page 3 of 10');
  await expect.poll(() => firstCellText(page, 'manual-grid'), { timeout: 15_000 }).toBe('Item 21');
}

const gridCell = (page: Page, testid: string, row: number, col: number) =>
  page
    .getByTestId(testid)
    .locator(`[data-grid-cell][data-row="${row}"][data-col-index="${col}"]`)
    .first();

for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: G-01 manual: the reported absolute row round-trips through editRow`, async ({
    page,
  }) => {
    await gotoGridDemo(page, target);
    await toServerPage3(page);

    // Row 6 of server page 3 = absolute row 25.
    await gridCell(page, 'manual-grid', 5, 0).click();
    await expect.poll(() => readout(page, 'c-last-active'), { timeout: 15_000 }).toBe('25,0');
    await page.getByTestId('c-get-active').click();
    await expect.poll(() => readout(page, 'c-get-active-readout'), { timeout: 15_000 }).toBe('25,0');
    const pageChanges = await readout(page, 'c-page-count');

    // editRow(25) opens the row editor on that same row (aria-rowindex = 1 header + 25 + 1).
    await page.getByTestId('c-editrow-25').click();
    const grid = page.getByTestId('manual-grid');
    await expect
      .poll(async () => grid.locator('[role="row"][aria-rowindex="27"] [data-editing-cell]').count(), {
        timeout: 15_000,
      })
      .toBe(1);
    expect(await grid.locator('[data-editing-cell]').count()).toBe(1);
    expect(await status(page, 'manual-grid')).toBe('Page 3 of 10');
    expect(await readout(page, 'c-page-count')).toBe(pageChanges);
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: G-01 manual: focusCell on another server page lands when its rows arrive`, async ({
    page,
  }) => {
    await gotoGridDemo(page, target);
    await toServerPage3(page);
    await page.getByTestId('c-toggle-defer').click();
    // Engage the grid first (a click on page 3, row 6 = absolute 25): the page turn below must
    // not report that page-relative cell on page 5 (absolute 45) before the target lands.
    await gridCell(page, 'manual-grid', 5, 1).click();
    await expect.poll(() => readout(page, 'c-last-active'), { timeout: 15_000 }).toBe('25,1');
    await settleFrames(page);
    const activeBefore = Number(await readout(page, 'c-active-count'));

    // Absolute row 47 = server page 5 (pageIndex 4), row 8 (local 7).
    await page.getByTestId('c-focus-47').click();
    await expect.poll(() => status(page, 'manual-grid'), { timeout: 15_000 }).toBe('Page 5 of 10');
    // The server has not answered: page 3's rows are still on screen, nothing has landed, and
    // nothing has been reported for a page whose rows have not arrived.
    await settleFrames(page);
    expect(await firstCellText(page, 'manual-grid')).toBe('Item 21');
    expect(Number(await readout(page, 'c-active-count'))).toBe(activeBefore);
    expect(await readout(page, 'c-last-active')).toBe('25,1');

    await page.getByTestId('c-deliver').click();
    await expect.poll(() => firstCellText(page, 'manual-grid'), { timeout: 15_000 }).toBe('Item 41');
    await expect.poll(() => focusedCell(page), { timeout: 15_000 }).toBe('7,1');
    await expect.poll(() => readout(page, 'c-last-active'), { timeout: 15_000 }).toBe('47,1');
    // Exactly one active-cell-change for the focusCell call: the landing.
    await settleFrames(page);
    expect(Number(await readout(page, 'c-active-count'))).toBe(activeBefore + 1);
    await page.getByTestId('c-get-active').click();
    await expect.poll(() => readout(page, 'c-get-active-readout'), { timeout: 15_000 }).toBe('47,1');
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: G-01 manual: a key pressed before the rows arrive drops the pending target`, async ({
    page,
  }) => {
    await gotoGridDemo(page, target);
    await toServerPage3(page);
    await page.getByTestId('c-toggle-defer').click();
    await gridCell(page, 'manual-grid', 5, 0).click();
    await expect.poll(() => focusedCell(page), { timeout: 15_000 }).toBe('5,0');
    await expect.poll(() => readout(page, 'c-last-active'), { timeout: 15_000 }).toBe('25,0');
    await settleFrames(page);
    const activeBefore = Number(await readout(page, 'c-active-count'));

    // dispatchEvent: a click that leaves DOM focus on the grid cell, so the key below reaches it.
    await page.getByTestId('c-focus-47').dispatchEvent('click');
    await expect.poll(() => status(page, 'manual-grid'), { timeout: 15_000 }).toBe('Page 5 of 10');
    await settleFrames(page);
    // The page turned for the parked target: nothing reported for it.
    expect(Number(await readout(page, 'c-active-count'))).toBe(activeBefore);
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => focusedCell(page), { timeout: 15_000 }).toBe('6,0');
    // The key reports its own move, and only that.
    await expect.poll(() => readout(page, 'c-last-active'), { timeout: 15_000 }).toBe('46,0');
    expect(Number(await readout(page, 'c-active-count'))).toBe(activeBefore + 1);

    await page.getByTestId('c-deliver').dispatchEvent('click');
    await expect.poll(() => firstCellText(page, 'manual-grid'), { timeout: 15_000 }).toBe('Item 41');
    await settleFrames(page);
    await settleFrames(page);
    // No late jump to row 47: the active cell is where the key put it (page 5, row 7 = abs 46).
    expect(await focusedCell(page)).toBe('6,0');
    expect(Number(await readout(page, 'c-active-count'))).toBe(activeBefore + 1);
    await page.getByTestId('c-get-active').dispatchEvent('click');
    await expect.poll(() => readout(page, 'c-get-active-readout'), { timeout: 15_000 }).toBe('46,0');
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: G-01 manual without rowCount: focusCell stays on the fed page`, async ({
    page,
  }) => {
    await gotoGridDemo(page, target);
    await toServerPage3(page);
    await page.getByTestId('c-toggle-rowcount').click();
    await expect.poll(() => readout(page, 'c-rowcount'), { timeout: 15_000 }).toBe('unset');
    const pageChanges = await readout(page, 'c-page-count');

    await page.getByTestId('c-focus-47').click();
    // Clamped to the last fed row (absolute 29), no page change.
    await expect.poll(() => focusedCell(page), { timeout: 15_000 }).toBe('9,1');
    await expect.poll(() => readout(page, 'c-last-active'), { timeout: 15_000 }).toBe('29,1');
    expect(await firstCellText(page, 'manual-grid')).toBe('Item 21');
    expect(await readout(page, 'c-page-count')).toBe(pageChanges);
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: D-02 client: setPage(999) clamps to the last page`, async ({
    page,
  }) => {
    await gotoGridDemo(page, target);
    await page.getByTestId('d-setpage-999').click();
    await expect.poll(() => status(page, 'client-grid'), { timeout: 15_000 }).toBe('Page 10 of 10');
    await expect.poll(async () => await bodyRowCount(page, 'client-grid'), { timeout: 15_000 }).toBe(5);
    await expect.poll(() => readout(page, 'd-last-page'), { timeout: 15_000 }).toBe('9/10');
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: G-08 client: a page turn clears the range and reports the active cell once`, async ({
    page,
  }) => {
    await gotoGridDemo(page, target);
    await gridCell(page, 'client-grid', 2, 0).click();
    await gridCell(page, 'client-grid', 4, 1).click({ modifiers: ['Shift'] });
    await expect.poll(() => readout(page, 'd-last-range'), { timeout: 15_000 }).toBe('2,0-4,1');
    await settleFrames(page);
    const ranges = Number(await readout(page, 'd-range-count'));
    const actives = Number(await readout(page, 'd-active-count'));
    const lastActive = await readout(page, 'd-last-active');
    const [r, c] = lastActive.split(',').map(Number);

    await clickNext(page, 'client-grid');
    await expect.poll(() => status(page, 'client-grid'), { timeout: 15_000 }).toBe('Page 2 of 10');
    await expect.poll(() => readout(page, 'd-last-range'), { timeout: 15_000 }).toBe('none');
    await settleFrames(page);
    await settleFrames(page);
    expect(Number(await readout(page, 'd-range-count'))).toBe(ranges + 1);
    expect(Number(await readout(page, 'd-active-count'))).toBe(actives + 1);
    // Same page-relative cell, now ten rows further on.
    expect(await readout(page, 'd-last-active')).toBe(`${r + 10},${c}`);
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: D-03 client: sorting on page 1 fires no page-change`, async ({
    page,
  }) => {
    await gotoGridDemo(page, target);
    await settleFrames(page);
    const before = await readout(page, 'd-page-count');
    const firstBefore = await firstCellText(page, 'client-grid');
    await page.getByTestId('client-grid').locator('.rdt-sort-btn').last().click();
    await expect
      .poll(() => firstCellText(page, 'client-grid'), { timeout: 15_000 })
      .not.toBe(firstBefore);
    await settleFrames(page);
    await settleFrames(page);
    expect(await readout(page, 'd-page-count')).toBe(before);
    expect(await status(page, 'client-grid')).toBe('Page 1 of 10');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// D-12 (fix round 1 ruling).
//   • `manual` with a server total of zero (`rowCount` 0) on page 3 returns to page 1.
//   • Client pagination with a saved `pagination: {pageIndex: 2}` and `data = []` until a fetch
//     resolves: the empty data must not clamp the page or fire page-change. When the rows arrive
//     the saved page applies; it is clamped then only if it is still past the last page.
// ═══════════════════════════════════════════════════════════════════════════════════
const lateFirstCell = async (page: Page): Promise<string> =>
  ((await page.getByTestId('late-grid').locator('tbody tr.rdt-tr td').first().textContent()) || '').trim();

for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: D-12 manual: rowCount 0 returns to the first page`, async ({
    page,
  }) => {
    await gotoGridDemo(page, target);
    await toServerPage3(page);
    await page.getByTestId('c-rowcount-zero').click();
    await expect.poll(() => status(page, 'manual-grid'), { timeout: 15_000 }).toBe('Page 1 of 1');
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: D-12 client: a saved page survives data = [] and applies when rows arrive`, async ({
    page,
  }) => {
    await gotoGridDemo(page, target);
    await settleFrames(page);
    await settleFrames(page);
    expect(await readout(page, 'e-page-count')).toBe('0');
    await page.getByTestId('e-load').click();
    await expect.poll(() => status(page, 'late-grid'), { timeout: 15_000 }).toBe('Page 3 of 10');
    await expect.poll(() => lateFirstCell(page), { timeout: 15_000 }).toBe('Item 21');
    await settleFrames(page);
    expect(await readout(page, 'e-page-count')).toBe('0');
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: D-12 client: a saved page past the loaded rows clamps once they arrive`, async ({
    page,
  }) => {
    await gotoGridDemo(page, target);
    await settleFrames(page);
    expect(await readout(page, 'e-page-count')).toBe('0');
    await page.getByTestId('e-load-short').click();
    await expect.poll(() => status(page, 'late-grid'), { timeout: 15_000 }).toBe('Page 2 of 2');
    await expect.poll(() => readout(page, 'e-last-page'), { timeout: 15_000 }).toBe('1/10');
    await expect.poll(() => lateFirstCell(page), { timeout: 15_000 }).toBe('Item 11');
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: D-12 client: a filter that matches nothing does not strand the page`, async ({
    page,
  }) => {
    await gotoGridDemo(page, target);
    await page.getByTestId('e-load').click();
    await expect.poll(() => status(page, 'late-grid'), { timeout: 15_000 }).toBe('Page 3 of 10');
    // Filter to zero matches and set page 4 in the same update: the page set by the consumer wins
    // over the filter's own page reset, so only the overflow clamp can return it to the first page.
    // The source data is not empty, so the "saved page survives data = []" rule does not apply.
    await page.getByTestId('e-filter-none').click();
    await expect.poll(async () => await bodyRowCount(page, 'late-grid'), { timeout: 15_000 }).toBe(0);
    await expect.poll(() => readout(page, 'e-last-page'), { timeout: 15_000 }).toBe('0/10');
  });
}

// Final fix wave A3: the D-12 zero-total clamp applies only once a non-zero server total has been
// seen. A saved page restored before the first response (rowCount still 0) is kept: it was reset
// to the first page at mount, firing page-change {0}, before the server had answered.
for (const target of TARGETS) {
  runnerFor(target)(`data-table-manual-page [${target}]: A3 a restored server page survives rowCount 0 before the first response`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    await settleFrames(page);
    await settleFrames(page);
    expect(await readout(page, 'f-page-count')).toBe('0');
    expect(await readout(page, 'f-page-index')).toBe('2');
    await page.getByTestId('f-respond').click();
    await expect.poll(async () => await bodyRowCount(page, 'restored-grid'), { timeout: 15_000 }).toBe(10);
    await settleFrames(page);
    expect(await readout(page, 'f-page-index')).toBe('2');
    expect(await readout(page, 'f-page-count')).toBe('0');
    // Once a real total has been seen, a total of zero is page 1 of nothing again (D-12).
    await page.getByTestId('f-respond-empty').click();
    await expect.poll(() => readout(page, 'f-last-page'), { timeout: 15_000 }).toBe('0/10');
    expect(await readout(page, 'f-page-index')).toBe('0');
  });
}
