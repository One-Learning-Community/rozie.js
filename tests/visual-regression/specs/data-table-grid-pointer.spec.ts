import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Quick 260708-ni6 — the grid-mode POINTER interaction battery (§1–§5), RED-first.
 *
 * Drives `examples/demos/DataTableGridEditDemo.rozie` (?example=DataTableGridEdit — now
 * carrying the `singleClickEdit` toggle + a read-only `id` column at col 6) and
 * `examples/demos/DataTableGroupTreegridDemo.rozie` (?example=DataTableGroupTreegrid — the
 * grid+grouping fixture) across all six targets. Each assertion FAILS on the pre-fix leaves
 * (no `.rdt-cell-active` class exists anywhere; no @dblclick/@click delegation; no
 * `singleClickEdit` prop) and PASSES after the shared-source re-emit.
 *
 *   §1 Ring         — click body cell (0,0) → its <td> carries `.rdt-cell-active` (the ring
 *                     bug: browsers suppress the UA :focus outline on a mouse-focused <td>).
 *   §3 Dblclick     — double-click editable cell (0,0) → its editor opens (col '0').
 *   §3 Non-editable — double-click the read-only `id` cell (0,6) → no editor opens; the cell
 *                     keeps `.rdt-cell-active` (stays active).
 *   §4 Single off   — default: a plain single click on editable (0,0) → no editor opens.
 *   §4 Single on    — flip singleClickEdit → a plain click on editable (0,0) opens its editor;
 *                     a shift+click does NOT open (range path unaffected).
 *   §5 Group toggle — grid+grouping: double-click a group-header grouped cell → the group
 *                     collapses (its leaf rows disappear → the body row count drops).
 *
 * PER-TARGET activeElement / shadow reads (A1): every DOM read walks open shadow roots so the
 * Lit target is covered uniformly. Helpers copied verbatim from data-table-grid-edit.spec.ts.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

const KNOWN_FAILING: ReadonlySet<Target> = new Set<Target>([]);

function runnerFor(target: Target) {
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  return !built || KNOWN_FAILING.has(target) ? test.fixme : test;
}

/**
 * The active cell's [data-row]/[data-col-index]/role read off the focused element, UNIFORM
 * across all six (incl. Lit shadow) via `getRootNode().activeElement`. Null when nothing
 * inside the grid is focused. Copied from data-table-grid-edit.spec.ts (A1).
 */
async function activeCellCoords(
  page: Page,
): Promise<{ row: string | null; col: string | null; role: string | null; tag: string } | null> {
  return page.evaluate(() => {
    const findGridTable = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('table[role="grid"]');
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) {
          const inner = findGridTable(sr);
          if (inner) return inner;
        }
      }
      return null;
    };
    const grid = findGridTable(document);
    if (!grid) return null;
    const active = grid.getRootNode
      ? (grid.getRootNode() as Document | ShadowRoot).activeElement
      : document.activeElement;
    if (!active) return null;
    const cell = active.closest('[data-grid-cell]');
    return {
      row: cell ? cell.getAttribute('data-row') : null,
      col: cell ? cell.getAttribute('data-col-index') : null,
      role: cell ? cell.getAttribute('role') : null,
      tag: active.tagName.toLowerCase(),
    };
  });
}

/**
 * The open editor element ([data-editing-cell]) descriptor — tag + the owning cell's
 * [data-col-index]. Null when no editor is open. Walks open shadow roots (Lit). Copied from
 * data-table-grid-edit.spec.ts.
 */
async function openEditor(
  page: Page,
): Promise<{ tag: string; col: string | null } | null> {
  return page.evaluate(() => {
    const find = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('[data-editing-cell]');
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) {
          const inner = find(sr);
          if (inner) return inner;
        }
      }
      return null;
    };
    const el = find(document);
    if (!el) return null;
    const cell = el.closest('[data-grid-cell]');
    return {
      tag: el.tagName.toLowerCase(),
      col: cell ? cell.getAttribute('data-col-index') : null,
    };
  });
}

/** Whether the body cell (row, col) inside a grid carries a given class (shadow-pierced). */
async function cellHasClass(
  page: Page,
  testid: string,
  row: number,
  col: number,
  cls: string,
): Promise<boolean> {
  return page.evaluate(
    ({ id, r, c, k }) => {
      const findScope = (root: Document | ShadowRoot): Element | null => {
        const direct = root.querySelector(`[data-testid="${id}"]`);
        if (direct) return direct;
        for (const el of Array.from(root.querySelectorAll('*'))) {
          const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
          if (sr) {
            const inner = findScope(sr);
            if (inner) return inner;
          }
        }
        return null;
      };
      // The scope may itself be inside a shadow root; then descend into shadow roots for the cell.
      const findCell = (root: Document | ShadowRoot | Element): Element | null => {
        const sel = `[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`;
        const direct = (root as Element).querySelector
          ? (root as Element).querySelector(sel)
          : (root as Document).querySelector(sel);
        if (direct) return direct;
        const all = (root as Element).querySelectorAll
          ? (root as Element).querySelectorAll('*')
          : (root as Document).querySelectorAll('*');
        for (const el of Array.from(all)) {
          const shadow = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
          if (shadow) {
            const inner = findCell(shadow);
            if (inner) return inner;
          }
        }
        return null;
      };
      const scope = findScope(document);
      if (!scope) return false;
      const cell = findCell(scope);
      return cell ? cell.classList.contains(k) : false;
    },
    { id: testid, r: row, c: col, k: cls },
  );
}

/** Count the distinct BODY rows (data-row != '__header') rendered in a grid scope. */
async function bodyRowCount(page: Page, testid: string): Promise<number> {
  return page.evaluate((id) => {
    const findScope = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector(`[data-testid="${id}"]`);
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) {
          const inner = findScope(sr);
          if (inner) return inner;
        }
      }
      return null;
    };
    const collect = (root: Element | ShadowRoot, into: Set<string>): void => {
      const cells = (root as Element).querySelectorAll
        ? (root as Element).querySelectorAll('[data-grid-cell][data-row]')
        : (root as ShadowRoot).querySelectorAll('[data-grid-cell][data-row]');
      for (const cell of Array.from(cells)) {
        const rowAttr = cell.getAttribute('data-row');
        if (rowAttr != null && rowAttr !== '__header') into.add(rowAttr);
      }
      const all = (root as Element).querySelectorAll('*');
      for (const el of Array.from(all)) {
        const shadow = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (shadow) collect(shadow, into);
      }
    };
    const scope = findScope(document);
    if (!scope) return -1;
    const rows = new Set<string>();
    collect(scope, rows);
    return rows.size;
  }, testid);
}

/** Focus a body cell directly by (row, col) — drives @focusin → activeRow/activeColIndex sync.
 *  Walks open shadow roots (Lit). Copied from data-table-grid-edit.spec.ts. */
async function focusBodyCell(page: Page, row: number, col: number): Promise<void> {
  await page.evaluate(({ r, c }) => {
    const findGridTable = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('table[role="grid"]');
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) {
          const inner = findGridTable(sr);
          if (inner) return inner;
        }
      }
      return null;
    };
    const grid = findGridTable(document);
    if (!grid) return;
    const cell = grid.querySelector(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`) as HTMLElement | null;
    if (cell) cell.focus();
  }, { r: row, c: col });
}

/** Focus (row, col) and KEEP it focused until the active cell settles there AND HOLDS across a
 *  stability window. Copied from data-table-grid-edit.spec.ts. */
async function focusBodyCellStable(page: Page, row: number, col: number): Promise<void> {
  await focusBodyCell(page, row, col);
  let stableHits = 0;
  await expect
    .poll(
      async () => {
        const a = await activeCellCoords(page);
        if (a?.row === String(row) && a?.col === String(col)) {
          stableHits += 1;
        } else {
          stableHits = 0;
          await focusBodyCell(page, row, col);
        }
        return stableHits;
      },
      { timeout: 5_000, intervals: [40, 40, 40, 60, 100] },
    )
    .toBeGreaterThanOrEqual(2);
}

/** A genuine mouse click on a body cell box by (row, col) — mousedown+focus+mouseup+click
 *  (walks open shadow roots). Optionally holds Shift. Modeled on data-table-grid-edit.spec.ts's
 *  clickBodyCell. */
async function clickBodyCell(page: Page, row: number, col: number, shift = false): Promise<void> {
  await page.evaluate(({ r, c, s }) => {
    const findGridTable = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('table[role="grid"]');
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) {
          const inner = findGridTable(sr);
          if (inner) return inner;
        }
      }
      return null;
    };
    const grid = findGridTable(document);
    if (!grid) return;
    const cell = grid.querySelector(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`) as HTMLElement | null;
    if (cell) {
      const opts = { bubbles: true, shiftKey: s };
      cell.dispatchEvent(new MouseEvent('mousedown', opts));
      cell.focus();
      cell.dispatchEvent(new MouseEvent('mouseup', opts));
      cell.dispatchEvent(new MouseEvent('click', opts));
    }
  }, { r: row, c: col, s: shift });
}

/** A genuine double-click on a body cell box by (row, col): the realistic pointer sequence
 *  (mousedown/focus/mouseup/click ×2 then dblclick), all bubbling to the delegated table root. */
async function dblClickBodyCell(page: Page, row: number, col: number): Promise<void> {
  await page.evaluate(({ r, c }) => {
    const findGridTable = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('table[role="grid"]');
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) {
          const inner = findGridTable(sr);
          if (inner) return inner;
        }
      }
      return null;
    };
    const grid = findGridTable(document);
    if (!grid) return;
    const cell = grid.querySelector(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`) as HTMLElement | null;
    if (!cell) return;
    const opts = { bubbles: true };
    cell.dispatchEvent(new MouseEvent('mousedown', opts));
    cell.focus();
    cell.dispatchEvent(new MouseEvent('mouseup', opts));
    cell.dispatchEvent(new MouseEvent('click', opts));
    cell.dispatchEvent(new MouseEvent('mousedown', opts));
    cell.dispatchEvent(new MouseEvent('mouseup', opts));
    cell.dispatchEvent(new MouseEvent('click', opts));
    cell.dispatchEvent(new MouseEvent('dblclick', opts));
  }, { r: row, c: col });
}

async function gotoGrid(page: Page, target: Target) {
  await page.goto(`/?example=DataTableGridEdit&target=${target}`);
  await expect(page.getByTestId('rozie-mount')).toBeVisible();
  const mount = page.getByTestId('rozie-mount');
  const gridTable = mount.getByTestId('grid-table').locator('table[role="grid"]');
  await expect(gridTable).toBeVisible({ timeout: 15_000 });
  return mount;
}

async function gotoTreegrid(page: Page, target: Target) {
  await page.goto(`/?example=DataTableGroupTreegrid&target=${target}`);
  await expect(page.getByTestId('rozie-mount')).toBeVisible();
  const mount = page.getByTestId('rozie-mount');
  const gridTable = mount.getByTestId('treegrid-table').locator('table[role="grid"]');
  await expect(gridTable).toBeVisible({ timeout: 15_000 });
  // Grouping is applied one frame after mount (the VirtualGroup rAF pattern) — wait for it.
  await expect.poll(async () => (await bodyRowCount(page, 'treegrid-table')), { timeout: 10_000 }).toBe(6);
  return mount;
}

for (const target of TARGETS) {
  // ════════════════════════════════════════════════════════════════════════════════
  // §1 — RING: clicking a body cell shows the state-driven active-cell ring. Pre-fix:
  //   no `.rdt-cell-active` class exists anywhere → RED on all six.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-pointer [${target}]: §1 clicked cell carries .rdt-cell-active`, async ({ page }) => {
    await gotoGrid(page, target);
    await clickBodyCell(page, 0, 0);
    await expect
      .poll(async () => cellHasClass(page, 'grid-table', 0, 0, 'rdt-cell-active'), { timeout: 10_000 })
      .toBe(true);
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // §3 — DBLCLICK EDITABLE: double-clicking an editable cell opens its editor.
  //   Pre-fix: no @dblclick delegation → RED.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-pointer [${target}]: §3 double-click editable cell opens the editor`, async ({ page }) => {
    await gotoGrid(page, target);
    await dblClickBodyCell(page, 0, 0);
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('0');
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // §3 — DBLCLICK NON-EDITABLE: double-clicking the read-only `id` cell (col 6) opens no
  //   editor; the cell stays active (keeps `.rdt-cell-active`).
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-pointer [${target}]: §3 double-click non-editable cell is a no-op; cell stays active`, async ({ page }) => {
    await gotoGrid(page, target);
    await dblClickBodyCell(page, 0, 6);
    // No editor opened.
    await page.waitForTimeout(300);
    expect(await openEditor(page)).toBeNull();
    // The cell stays active (the ring persists).
    await expect
      .poll(async () => cellHasClass(page, 'grid-table', 0, 6, 'rdt-cell-active'), { timeout: 10_000 })
      .toBe(true);
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // §4 — SINGLE-CLICK-EDIT OFF (default): a plain click on an editable cell does NOT open
  //   the editor (click-to-activate). Pre-fix: no @click delegation → also RED (but so is
  //   the "on" case, so this asserts the DEFAULT is preserved after the fix).
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-pointer [${target}]: §4 singleClickEdit off — plain click does not open the editor`, async ({ page }) => {
    await gotoGrid(page, target);
    await clickBodyCell(page, 0, 0);
    await page.waitForTimeout(300);
    expect(await openEditor(page)).toBeNull();
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // §4 — SINGLE-CLICK-EDIT ON: flip the prop → a plain click on an editable cell opens its
  //   editor; a shift+click does NOT (the range path is unaffected). Pre-fix: no @click
  //   delegation + no singleClickEdit prop → RED.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-pointer [${target}]: §4 singleClickEdit on — plain click opens editor; shift+click does not`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await mount.getByTestId('toggle-single-click-edit').click();
    await expect
      .poll(async () => mount.getByTestId('single-click-edit-state').textContent(), { timeout: 10_000 })
      .toBe('on');
    // A shift+click on an editable cell must NOT open the editor (range extend path).
    await clickBodyCell(page, 0, 0, true);
    await page.waitForTimeout(300);
    expect(await openEditor(page)).toBeNull();
    // A plain click on an editable cell DOES open its editor.
    await clickBodyCell(page, 0, 0);
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('0');
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // §5 — GROUP-HEADER DBLCLICK toggles the group: double-clicking a group-header grouped
  //   cell collapses the group → its leaf rows disappear (body row count drops from 6→4).
  //   Pre-fix: no @dblclick delegation → RED.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-pointer [${target}]: §5 double-click a group-header cell toggles the group`, async ({ page }) => {
    await gotoTreegrid(page, target);
    // 6 flattened rows: group Fruit(0), Apple(1), Banana(2), group Veg(3), Carrot(4), Pea(5).
    expect(await bodyRowCount(page, 'treegrid-table')).toBe(6);
    // Double-click the Fruit group-header grouped cell (row 0, col 0) → collapse it.
    await dblClickBodyCell(page, 0, 0);
    // Fruit's two leaves disappear → 4 rows remain (group Fruit, group Veg, Carrot, Pea).
    await expect.poll(async () => (await bodyRowCount(page, 'treegrid-table')), { timeout: 10_000 }).toBe(4);
  });
}

// ════════════════════════════════════════════════════════════════════════════════════════
// Range leftovers (0.10.x patch, B-02 / B-04 / B-05) on the clipboard grid
// (examples/demos/DataTableGridClipboardDemo.rozie, ?example=DataTableGridClipboard):
// 5 rows × 4 editable columns (0 label, 1 qty, 2 cost, 3 city), a range-readout fed by
// @range-change, a model readout and a cell-edit-commit counter.
//
//   B-02 — a clamped Shift+Arrow (the focus corner cannot move) must not leave the range's
//          "keep me" flag armed: the next click / Home collapses the range, and Delete then
//          clears the cell the user moved to, not the range they left.
//   B-04 — a drag-select over an existing range starts a NEW range at the press (React kept
//          the old anchor).
//   B-05 — a middle or right press does not start a drag; a right press on the fill handle does
//          not fill; a pointercancel mid-fill writes nothing.
// ════════════════════════════════════════════════════════════════════════════════════════

const FIND_GRID_SRC = `
  const findGridTable = (root) => {
    const direct = root.querySelector('table[role="grid"]');
    if (direct) return direct;
    for (const el of Array.from(root.querySelectorAll('*'))) {
      const sr = el.shadowRoot;
      if (sr) { const inner = findGridTable(sr); if (inner) return inner; }
    }
    return null;
  };
`;

async function inClipGrid<T>(page: Page, body: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    ({ src, a }) => new Function('arg', src)(a),
    { src: `${FIND_GRID_SRC}\nconst grid = findGridTable(document);\n${body}`, a: arg },
  ) as Promise<T>;
}

interface ClipRow { id: number; label: string; qty: unknown; cost: unknown; city: unknown }

async function clipText(page: Page, testid: string): Promise<string> {
  return ((await page.getByTestId(testid).textContent()) ?? '').trim();
}

async function clipModel(page: Page): Promise<ClipRow[]> {
  try { return JSON.parse(await clipText(page, 'model-readout')) as ClipRow[]; } catch { return []; }
}

/** The "r,c" list of the cells painted in the range, in DOM order. */
async function rangeCells(page: Page): Promise<string> {
  return inClipGrid<string>(page, `
    if (!grid) return '';
    return Array.from(grid.querySelectorAll('td.rdt-in-range'))
      .map((td) => td.getAttribute('data-row') + ',' + td.getAttribute('data-col-index')).join(' ');
  `);
}

async function clipActive(page: Page): Promise<string> {
  const a = await activeCellCoords(page);
  return a ? `${a.row},${a.col}` : '';
}

function clipCell(page: Page, row: number, col: number) {
  return page.getByTestId('grid-table').locator(`[data-grid-cell][data-row="${row}"][data-col-index="${col}"]`);
}

async function cellCenter(page: Page, row: number, col: number): Promise<{ x: number; y: number }> {
  const box = await clipCell(page, row, col).boundingBox();
  if (!box) throw new Error(`no cell ${row},${col}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A real left click on a body cell; waits until it is the active cell. */
async function clickClipCell(page: Page, row: number, col: number): Promise<void> {
  await clipCell(page, row, col).click();
  await expect.poll(async () => clipActive(page), { timeout: 10_000 }).toBe(`${row},${col}`);
}

/** Press, move and release a non-primary mouse button from one cell to another. */
async function buttonDrag(page: Page, button: 'middle' | 'right', from: [number, number], to: [number, number]): Promise<void> {
  const a = await cellCenter(page, from[0], from[1]);
  const b = await cellCenter(page, to[0], to[1]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up({ button });
}

/** Dispatch a pointer gesture on the fill handle: down (with `button`), a move to (row, col),
 *  then optionally a pointercancel, then a pointerup. */
async function fillHandleGesture(page: Page, row: number, col: number, button: number, cancel: boolean): Promise<void> {
  await inClipGrid(page, `
    const handle = grid && grid.querySelector('[data-fill-handle]');
    const target = grid && grid.querySelector('[data-grid-cell][data-row="' + arg.r + '"][data-col-index="' + arg.c + '"]');
    if (!handle || !target) throw new Error('no fill handle or target');
    const hr = handle.getBoundingClientRect();
    const tr = target.getBoundingClientRect();
    const tx = tr.left + tr.width / 2;
    const ty = tr.top + tr.height / 2;
    handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, button: arg.button, buttons: arg.button === 2 ? 2 : 1, clientX: hr.left + hr.width / 2, clientY: hr.top + hr.height / 2 }));
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: tx, clientY: ty }));
    if (arg.cancel) document.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, clientX: tx, clientY: ty }));
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: arg.button, clientX: tx, clientY: ty }));
  `, { r: row, c: col, button, cancel });
}

async function gotoClipGrid(page: Page, target: Target) {
  await page.goto(`/?example=DataTableGridClipboard&target=${target}`);
  const mount = page.getByTestId('rozie-mount');
  await expect(mount).toBeVisible();
  await expect(mount.getByTestId('grid-table').locator('table[role="grid"]')).toBeVisible({ timeout: 15_000 });
  return mount;
}

/** Select rows `row..row+1` of `col` with Shift+ArrowDown and wait for the fill handle to sit on
 *  the range's bottom cell (the range has rendered, so a handler reads it fresh on React). */
async function twoRowRange(page: Page, row: number, col: number): Promise<void> {
  await clickClipCell(page, row, col);
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => clipText(page, 'range-readout'), { timeout: 10_000 }).toBe(`${row + 1},${col}`);
  await expect.poll(async () => inClipGrid<string>(page, `
    const h = grid && grid.querySelector('[data-fill-handle]');
    const td = h ? h.closest('[data-grid-cell]') : null;
    return td ? td.getAttribute('data-row') + ',' + td.getAttribute('data-col-index') : '';
  `), { timeout: 10_000 }).toBe(`${row + 1},${col}`);
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-pointer [${target}]: B-02 a clamped Shift+Arrow then a click — Delete clears only the clicked cell`, async ({ page }) => {
    await gotoClipGrid(page, target);
    await clickClipCell(page, 4, 1);
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(async () => clipText(page, 'range-readout'), { timeout: 10_000 }).toBe('4,1');
    await clickClipCell(page, 0, 3);
    await expect.poll(async () => rangeCells(page), { timeout: 10_000 }).toBe('');
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await clipModel(page))[0]?.city, { timeout: 10_000 }).toBe('');
    const m = await clipModel(page);
    expect(m.map((r) => r.qty)).toEqual([10, 11, 12, 13, 14]);
    expect(await clipText(page, 'commit-count')).toBe('1');
  });

  runnerFor(target)(`data-table-grid-pointer [${target}]: B-02 a clamped Shift+Arrow then Home — the range collapses`, async ({ page }) => {
    await gotoClipGrid(page, target);
    await clickClipCell(page, 4, 1);
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(async () => clipText(page, 'range-readout'), { timeout: 10_000 }).toBe('4,1');
    await page.keyboard.press('Home');
    await expect.poll(async () => clipActive(page), { timeout: 10_000 }).toBe('4,0');
    await expect.poll(async () => rangeCells(page), { timeout: 10_000 }).toBe('');
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await clipModel(page))[4]?.label, { timeout: 10_000 }).toBe('');
    expect((await clipModel(page))[4]?.qty).toBe(14);
  });

  runnerFor(target)(`data-table-grid-pointer [${target}]: B-02 control: a clamped Shift+Arrow after a drag keeps the range`, async ({ page }) => {
    await gotoClipGrid(page, target);
    // Drag (3,0) -> (4,1): the active cell stays on (3,0), the range's focus corner is (4,1).
    const a = await cellCenter(page, 3, 0);
    const b = await cellCenter(page, 4, 1);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await expect.poll(async () => clipText(page, 'range-readout'), { timeout: 10_000 }).toBe('4,1');
    await page.mouse.up();
    await expect.poll(async () => clipActive(page), { timeout: 10_000 }).toBe('3,0');
    // Shift+ArrowDown cannot move the corner (last row) but moves focus to it: the range stays.
    await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(async () => clipActive(page), { timeout: 10_000 }).toBe('4,1');
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(async () => clipText(page, 'range-readout'), { timeout: 10_000 }).toBe('4,2');
    await expect.poll(async () => rangeCells(page), { timeout: 10_000 }).toBe('3,0 3,1 3,2 4,0 4,1 4,2');
  });

  runnerFor(target)(`data-table-grid-pointer [${target}]: B-04 a drag over an existing range starts a new range at the press`, async ({ page }) => {
    await gotoClipGrid(page, target);
    await clickClipCell(page, 0, 0);
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(async () => clipText(page, 'range-readout'), { timeout: 10_000 }).toBe('1,1');
    await expect.poll(async () => rangeCells(page), { timeout: 10_000 }).toBe('0,0 0,1 1,0 1,1');
    const a = await cellCenter(page, 3, 3);
    const b = await cellCenter(page, 4, 2);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 4 });
    await expect.poll(async () => clipText(page, 'range-readout'), { timeout: 10_000 }).toBe('4,2');
    await page.mouse.up();
    await expect.poll(async () => rangeCells(page), { timeout: 10_000 }).toBe('3,2 3,3 4,2 4,3');
  });

  for (const button of ['middle', 'right'] as const) {
    runnerFor(target)(`data-table-grid-pointer [${target}]: B-05 a ${button}-button press does not start a drag`, async ({ page }) => {
      await gotoClipGrid(page, target);
      await clickClipCell(page, 1, 1);
      await buttonDrag(page, button, [1, 1], [2, 2]);
      // A Shift+ArrowRight from the active cell: with no stray range it selects (1,1)-(1,2).
      // A range painted by the non-primary drag would have moved the focus corner to (2,2).
      await clickClipCell(page, 1, 1);
      await page.keyboard.press('Shift+ArrowRight');
      await expect.poll(async () => clipText(page, 'range-readout'), { timeout: 10_000 }).toBe('1,2');
      await expect.poll(async () => rangeCells(page), { timeout: 10_000 }).toBe('1,1 1,2');
    });
  }

  runnerFor(target)(`data-table-grid-pointer [${target}]: B-05 a right press on the fill handle does not fill`, async ({ page }) => {
    await gotoClipGrid(page, target);
    await twoRowRange(page, 0, 1);
    await fillHandleGesture(page, 3, 1, 2, false);
    // Sync on a later render: Shift+ArrowRight extends the range.
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(async () => clipText(page, 'range-readout'), { timeout: 10_000 }).toBe('1,2');
    expect((await clipModel(page)).map((r) => r.qty)).toEqual([10, 11, 12, 13, 14]);
    expect(await clipText(page, 'commit-count')).toBe('0');
  });

  runnerFor(target)(`data-table-grid-pointer [${target}]: B-05 a pointercancel mid-fill writes nothing and puts the range back on the source`, async ({ page }) => {
    await gotoClipGrid(page, target);
    await twoRowRange(page, 0, 1);
    await fillHandleGesture(page, 3, 1, 0, true);
    await page.getByTestId('get-range').click();
    // Fix round 1: the drag painted rows 0..3; the cancel returns the range to the source rows.
    await expect.poll(async () => clipText(page, 'selrange-readout'), { timeout: 10_000 }).toBe('0,1-1,1');
    await expect.poll(async () => rangeCells(page), { timeout: 10_000 }).toBe('0,1 1,1');
    expect((await clipModel(page)).map((r) => r.qty)).toEqual([10, 11, 12, 13, 14]);
    expect(await clipText(page, 'commit-count')).toBe('0');
  });
}
