import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Phase 63 Wave-3 — the clipboard + fill correctness behavioral battery (B7, B8, B9, B10,
 * B11), RED-first. Drives `examples/demos/DataTableGridClipboardDemo.rozie`
 * (?example=DataTableGridClipboard) across all six targets. Each assertion FAILS on the
 * pre-fix build for the affected targets and PASSES after the shared-source fix is
 * re-emitted (SC-1).
 *
 *   B7  — fill-drag copies each SOURCE column's OWN value down its OWN column (not a single
 *         scalar broadcast); an UP drag reads the pre-drag origin row, not the post-drag
 *         box corner. (DATA LOSS pre-fix.)
 *   B8  — no phantom/stale rows after a shrink: a filter-to-fewer CLEARS the range (a view
 *         change, per the 2026-11-06 design Part 3), and a page-size shrink (navigation)
 *         clamps the range corners to the new bounds.
 *   B9  — paste coerces each TSV cell to its column type: a numeric column commits a Number,
 *         an empty pasted cell commits null (never a raw string).
 *   B10 — a cell containing a tab + newline + double-quote round-trips through copy→paste
 *         exactly (TSV field escaping).
 *   B11 — Ctrl+C / Ctrl+V are NO-OPS while a HEADER cell is active (no silent body mutation).
 *
 * Helpers (activeCellCoords / focusBodyCell* / readoutText / modelRows / shadow-pierced
 * finds) follow data-table-grid-edit.spec.ts / data-table-grid-rowedit.spec.ts.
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
 * The active cell's [data-row]/[data-col-index]/role read off the focused element,
 * UNIFORM across all six (incl. Lit shadow) via `getRootNode().activeElement`.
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
        if (sr) { const inner = findGridTable(sr); if (inner) return inner; }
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

/** Read a readout testid's trimmed text (shadow-pierced), '' when absent. */
async function readoutBySelector(page: Page, selector: string): Promise<string> {
  return page.evaluate((sel) => {
    const find = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector(sel);
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) { const inner = find(sr); if (inner) return inner; }
      }
      return null;
    };
    const el = find(document);
    return el ? (el.textContent || '').trim() : '';
  }, selector);
}
async function readoutText(page: Page, testid: string): Promise<string> {
  return readoutBySelector(page, `[data-testid="${testid}"]`);
}

interface ModelRow { id: number; label: string; qty: unknown; cost: unknown; city: string }

/** The committed model (JSON.parsed from the model-readout dump). Preserves number-vs-string
 *  types through the JSON round-trip (the B9 typeof assertions rely on this). */
async function modelRows(page: Page): Promise<ModelRow[]> {
  const raw = await readoutText(page, 'model-readout');
  try {
    return JSON.parse(raw) as ModelRow[];
  } catch {
    return [];
  }
}

/** Focus a body cell directly by (row, col) — drives @focusin → activeRow/activeColIndex sync. */
async function focusBodyCell(page: Page, row: number, col: number): Promise<void> {
  await page.evaluate(({ r, c }) => {
    const findGridTable = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('table[role="grid"]');
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) { const inner = findGridTable(sr); if (inner) return inner; }
      }
      return null;
    };
    const grid = findGridTable(document);
    if (!grid) return;
    const cell = grid.querySelector(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`) as HTMLElement | null;
    if (cell) cell.focus();
  }, { r: row, c: col });
}

/** Focus (row, col) and KEEP it until the active cell settles there AND holds. */
async function focusBodyCellStable(page: Page, row: number, col: number): Promise<void> {
  await focusBodyCell(page, row, col);
  let stableHits = 0;
  await expect
    .poll(
      async () => {
        const a = await activeCellCoords(page);
        if (a?.row === String(row) && a?.col === String(col)) stableHits += 1;
        else { stableHits = 0; await focusBodyCell(page, row, col); }
        return stableHits;
      },
      { timeout: 5_000, intervals: [40, 40, 40, 60, 100] },
    )
    .toBeGreaterThanOrEqual(2);
}

/**
 * Build a range from the active cell by pressing Shift+<dir> `steps` times, then wait for
 * @range-change to flush the moving focus corner to (toRow,toCol). The range-readout gate is
 * load-bearing on React (setState is async — without it a same-tick re-read sees the stale
 * pre-move corner).
 */
async function extendRangeBy(page: Page, dir: 'Right' | 'Left' | 'Down' | 'Up', steps: number, toRow: number, toCol: number): Promise<void> {
  for (let i = 0; i < steps; i++) await page.keyboard.press(`Shift+Arrow${dir}`);
  await expect.poll(async () => readoutText(page, 'range-readout'), { timeout: 10_000 }).toBe(`${toRow},${toCol}`);
}

/**
 * Drive a fill-handle drag to the cell (toRow,toCol). Dispatches a real pointerdown on the
 * [data-fill-handle] (capturing the pre-drag source rectangle), a document pointermove to the
 * target cell's center (extends the range via setRangeFocus → cellIndexFromPoint), WAITS for
 * @range-change to flush (so fillRange reads the FRESH rectangle on React), then a document
 * pointerup (→ fillRange). Coordinates come from getBoundingClientRect so it is deterministic
 * (no Playwright pixel hit-testing of the 8px handle); cellIndexFromPoint pierces the Lit
 * shadow root.
 */
async function fillDragTo(page: Page, toRow: number, toCol: number): Promise<void> {
  // Settle so the SOURCE range (built before this call) is INTERNALLY committed on React
  // before pointerdown snapshots it (the range-readout gate observes the emitted event, which
  // fires a tick before React's internal $data.rangeFocus useState commits — a synthetic
  // same-tick concern only; real drags span real frames).
  await page.waitForTimeout(150);
  await page.evaluate(({ tr, tc }) => {
    const findGridTable = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('table[role="grid"]');
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) { const inner = findGridTable(sr); if (inner) return inner; }
      }
      return null;
    };
    const grid = findGridTable(document);
    if (!grid) return;
    const handle = grid.querySelector('[data-fill-handle]') as HTMLElement | null;
    const target = grid.querySelector(`[data-grid-cell][data-row="${tr}"][data-col-index="${tc}"]`) as HTMLElement | null;
    if (!handle || !target) return;
    const hr = handle.getBoundingClientRect();
    const trc = target.getBoundingClientRect();
    const hx = hr.left + hr.width / 2;
    const hy = hr.top + hr.height / 2;
    const cx = trc.left + trc.width / 2;
    const cy = trc.top + trc.height / 2;
    handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: hx, clientY: hy }));
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cx, clientY: cy }));
  }, { tr: toRow, tc: toCol });
  // Wait for setRangeFocus to flush the moving corner (the emitted event), then settle so the
  // data-table's INTERNAL $data.rangeFocus useState commits on React before pointerup →
  // fillRange reads normalizedRange() (else it reads the pre-move stale rectangle, ROZ138).
  await expect.poll(async () => readoutText(page, 'range-readout'), { timeout: 10_000 }).toBe(`${toRow},${toCol}`);
  await page.waitForTimeout(200);
  await page.evaluate(({ tr, tc }) => {
    const findGridTable = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('table[role="grid"]');
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) { const inner = findGridTable(sr); if (inner) return inner; }
      }
      return null;
    };
    const grid = findGridTable(document);
    if (!grid) return;
    const target = grid.querySelector(`[data-grid-cell][data-row="${tr}"][data-col-index="${tc}"]`) as HTMLElement | null;
    if (!target) return;
    const r = target.getBoundingClientRect();
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  }, { tr: toRow, tc: toCol });
}

async function gotoGrid(page: Page, target: Target) {
  await page.goto(`/?example=DataTableGridClipboard&target=${target}`);
  await expect(page.getByTestId('rozie-mount')).toBeVisible();
  const mount = page.getByTestId('rozie-mount');
  const gridTable = mount.getByTestId('grid-table').locator('table[role="grid"]');
  await expect(gridTable).toBeVisible({ timeout: 15_000 });
  return mount;
}

// The tricky B10 payload: a tab, a newline, AND a double-quote in one cell (row 0, label).
const TRICKY = 'a"x\ty\nz';

for (const target of TARGETS) {
  // ════════════════════════════════════════════════════════════════════════════════
  // B7 (down) — fill-drag copies each SOURCE column's OWN value down its OWN column.
  //   Source = row 1 cols 0..2 (['Beta', 11, 21]); drag the handle DOWN to row 3.
  //   Pre-fix: fillRange broadcasts cellValueAt(box.r0,box.c0) ('Beta') into EVERY cell →
  //   qty/cost columns get the string 'Beta' (multi-column data loss).
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-clipboard [${target}]: B7 fill-drag DOWN copies each source column down its own column`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 1, 0);
    await extendRangeBy(page, 'Right', 2, 1, 2); // range row1 cols 0..2
    await fillDragTo(page, 3, 2); // drag down to row 3

    // Rows 2 + 3 each equal the source row PER COLUMN (label='Beta', qty=11, cost=21) —
    // NOT all 'Beta', NOT clobbered.
    await expect
      .poll(async () => { const m = await modelRows(page); return JSON.stringify([m[2]?.label, m[2]?.qty, m[2]?.cost]); }, { timeout: 10_000 })
      .toBe(JSON.stringify(['Beta', 11, 21]));
    const m = await modelRows(page);
    expect([m[3]?.label, m[3]?.qty, m[3]?.cost]).toEqual(['Beta', 11, 21]);
    // The numeric columns committed as Numbers (per-column source preserved its type).
    expect(typeof m[2]?.qty).toBe('number');
    expect(typeof m[2]?.cost).toBe('number');
    // The source row is intact.
    expect([m[1]?.label, m[1]?.qty, m[1]?.cost]).toEqual(['Beta', 11, 21]);
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // B7 (up) — an UP drag reads the PRE-DRAG origin row, not the post-drag box corner.
  //   Source = row 4 cols 0..2 (['Echo', 14, 24]); drag the handle UP to row 2 → rows 2 + 3
  //   must copy ROW 4's values. Pre-fix: fillRange reads cellValueAt(box.r0=2, box.c0=0) =
  //   'Gamma' (a TARGET cell at the flipped top corner) and broadcasts it.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-clipboard [${target}]: B7 fill-drag UP reads the pre-drag origin row, not the flipped corner`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 4, 0);
    await extendRangeBy(page, 'Right', 2, 4, 2); // range row4 cols 0..2
    await fillDragTo(page, 2, 2); // drag UP to row 2

    await expect
      .poll(async () => { const m = await modelRows(page); return JSON.stringify([m[2]?.label, m[2]?.qty, m[2]?.cost]); }, { timeout: 10_000 })
      .toBe(JSON.stringify(['Echo', 14, 24]));
    const m = await modelRows(page);
    expect([m[3]?.label, m[3]?.qty, m[3]?.cost]).toEqual(['Echo', 14, 24]);
    // It did NOT read the flipped top corner (row 2's pre-fill 'Gamma').
    expect(m[2]?.label).not.toBe('Gamma');
    expect(typeof m[2]?.qty).toBe('number');
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // B8 — no phantom rows after a filter-to-fewer. Select qty rows 0..2, then filter 'Oslo'
  //   (keeps rows 0 + 4 → a 2-row model). Since the 2026-11-06 data-table design, Part 3 ("the
  //   active cell follows its record": clear the range on any re-derive that changes row
  //   membership or order — a rectangle cannot follow rows that are no longer adjacent), a
  //   filter is a VIEW CHANGE, so the range is CLEARED rather than clamped: getSelectedRange()
  //   is null, and a copy afterwards yields the single active cell — no phantom rows past the
  //   shrunken model. (The filter input does not re-enter the grid, so @focusin never collapses
  //   the range on its own — the clear is the re-derive's.) The corner CLAMP itself is still
  //   proven below on a navigation shrink (page size), which keeps the range and clamps it.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-clipboard [${target}]: B8 filter-to-fewer clears the range (no phantom rows)`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await focusBodyCellStable(page, 0, 1);
    await extendRangeBy(page, 'Down', 2, 2, 1); // range col1 rows 0..2 (focus row 2)

    await mount.getByTestId('global-filter').fill('Oslo');
    await expect
      .poll(async () => mount.getByTestId('grid-table').locator('tbody [role="row"]').count(), { timeout: 10_000 })
      .toBe(2);

    // The range was cleared by the view change (spec Part 3) — no out-of-bounds corners.
    await mount.getByTestId('get-range').click();
    await expect.poll(async () => readoutText(page, 'selrange-readout'), { timeout: 10_000 }).toBe('null');

    // A copy now yields only the active cell's value (row 0 qty = 10) — never the stale
    // 3-row rectangle or a phantom row off the 2-row model.
    await page.evaluate(() => navigator.clipboard.writeText('__sentinel__'));
    await focusBodyCellStable(page, 0, 1);
    await page.keyboard.press('Control+c');
    await expect.poll(async () => page.evaluate(() => navigator.clipboard.readText()), { timeout: 10_000 }).toBe('10');
  });

  // B8 (clamp) — a NAVIGATION shrink keeps the range and clamps its corners into the new
  //   bounds. Select qty rows 0..2, then setPageSize(2) → a 2-row page: the corners clamp
  //   to '0,1-1,1' (focus row 2 → 1) — no corner past the shrunken page.
  runnerFor(target)(`data-table-grid-clipboard [${target}]: B8 range corners clamp on a page-size shrink (no phantom rows)`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await focusBodyCellStable(page, 0, 1);
    await extendRangeBy(page, 'Down', 2, 2, 1); // range col1 rows 0..2 (focus row 2)

    await mount.getByTestId('rows-per-page-2').click();
    await expect
      .poll(async () => mount.getByTestId('grid-table').locator('tbody [role="row"]').count(), { timeout: 10_000 })
      .toBe(2);

    await mount.getByTestId('get-range').click();
    await expect.poll(async () => readoutText(page, 'selrange-readout'), { timeout: 10_000 }).toBe('0,1-1,1');
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // B9 — paste coerces each TSV cell to its column type. '42\t7' into (0,1) → qty Number 42,
  //   cost Number 7; '8\t' into (1,1) → qty 8, cost null (empty). Pre-fix: raw strings.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-clipboard [${target}]: B9 paste coerces TSV to the column type (number / empty→null)`, async ({ page }) => {
    await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    await page.evaluate(() => navigator.clipboard.writeText('42\t7'));
    await focusBodyCellStable(page, 0, 1);
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await modelRows(page))[0]?.qty, { timeout: 10_000 }).toBe(42);
    const m1 = await modelRows(page);
    expect(typeof m1[0]?.qty).toBe('number');
    expect(m1[0]?.cost).toBe(7);
    expect(typeof m1[0]?.cost).toBe('number');

    await page.evaluate(() => navigator.clipboard.writeText('8\t'));
    await focusBodyCellStable(page, 1, 1);
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await modelRows(page))[1]?.qty, { timeout: 10_000 }).toBe(8);
    const m2 = await modelRows(page);
    expect(typeof m2[1]?.qty).toBe('number');
    expect(m2[1]?.cost).toBeNull();
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // B10 — a tab+newline+quote cell round-trips through copy→paste exactly. Copy (0,0)
  //   (label TRICKY), paste into (1,0) → model[1].label === TRICKY. Pre-fix: no escaping →
  //   the raw tab/newline split corrupts the cell on parse.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-clipboard [${target}]: B10 TSV round-trips a tab+newline+quote cell`, async ({ page }) => {
    await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    // Sanity: row 0 label holds the tricky value.
    await expect.poll(async () => (await modelRows(page))[0]?.label, { timeout: 10_000 }).toBe(TRICKY);

    await focusBodyCellStable(page, 0, 0);
    await page.keyboard.press('Control+c');
    // The clipboard holds an ESCAPED (quoted, doubled-quote) field — not the raw value.
    await expect.poll(async () => page.evaluate(() => navigator.clipboard.readText()), { timeout: 10_000 }).toBe('"a""x\ty\nz"');

    await focusBodyCellStable(page, 1, 0);
    await page.keyboard.press('Control+v');
    // Round-tripped EXACTLY into (1,0).
    await expect.poll(async () => (await modelRows(page))[1]?.label, { timeout: 10_000 }).toBe(TRICKY);
    // Source unchanged.
    expect((await modelRows(page))[0]?.label).toBe(TRICKY);
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // B11 — Ctrl+C / Ctrl+V are NO-OPS while a HEADER cell is active. Pre-fix: pasteRange
  //   anchors at the stale body activeRow and silently writes the body.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-clipboard [${target}]: B11 Ctrl+C/Ctrl+V are no-ops on a header cell (no body mutation)`, async ({ page }) => {
    await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    // Sit on a body cell, then ArrowUp into the header row (active becomes the columnheader).
    await focusBodyCellStable(page, 0, 0);
    await page.keyboard.press('ArrowUp');
    await expect.poll(async () => (await activeCellCoords(page))?.row, { timeout: 10_000 }).toBe('__header');

    const before = await readoutText(page, 'model-readout');
    await page.evaluate(() => navigator.clipboard.writeText('999\t999'));
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Control+v');
    // Give the async clipboard read a chance to (wrongly) apply, then assert NOTHING changed.
    await page.waitForTimeout(400);
    expect(await readoutText(page, 'model-readout')).toBe(before);
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // C3 (single→range fill) — pasting a SINGLE copied cell into a selected RANGE fills the
  //   WHOLE range (spreadsheet semantics). Copy qty (0,1) = 10, select a 3×2 range over the
  //   two numeric columns (qty+cost, rows 0..2), paste → all six cells == 10 (Number).
  //   Pre-fix: pasteRange lands a 1×1 block at the range top-left, leaving the other 5 cells
  //   untouched (RED). Numeric columns keep the assertion type-clean.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-clipboard [${target}]: C3 single cell pasted into a range fills the whole range`, async ({ page }) => {
    await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    // Copy the single qty cell (0,1) = 10.
    await focusBodyCellStable(page, 0, 1);
    await page.keyboard.press('Control+c');
    await expect.poll(async () => page.evaluate(() => navigator.clipboard.readText()), { timeout: 10_000 }).toBe('10');

    // Select a 3×2 range over the two numeric columns: rows 0..2 (Shift+Down ×2), cols 1..2 (Shift+Right ×1).
    await extendRangeBy(page, 'Down', 2, 2, 1);
    await extendRangeBy(page, 'Right', 1, 2, 2);
    await page.waitForTimeout(200); // settle React's internal range commit before the synchronous paste read

    await page.keyboard.press('Control+v');

    // All six cells in the 3×2 range == 10 (Number) — the single cell FILLED the range, not a 1×1 block.
    await expect
      .poll(async () => { const m = await modelRows(page); return JSON.stringify([m[0]?.qty, m[1]?.qty, m[2]?.qty, m[0]?.cost, m[1]?.cost, m[2]?.cost]); }, { timeout: 10_000 })
      .toBe(JSON.stringify([10, 10, 10, 10, 10, 10]));
    const m = await modelRows(page);
    expect(typeof m[2]?.cost).toBe('number');
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // C3 (tiling) — a SMALLER clipboard block TILES into a LARGER selection. Copy a 2×2 block
  //   (qty+cost, rows 0..1) = [[10,20],[11,21]], extend to a 4×2 range (rows 0..3), paste → the
  //   2×2 block REPEATS down the four rows: row r mirrors source[r % 2] (row 2 repeats row 0,
  //   row 3 repeats row 1). Pre-fix: a single 2×2 block lands at the top, rows 2..3 untouched
  //   (RED). Numeric columns keep the tiling assertion type-clean.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-clipboard [${target}]: C3 a 2x2 clipboard tiling into a 4x2 selection repeats`, async ({ page }) => {
    await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    // Build + copy the 2×2 source (qty+cost rows 0..1). From (0,1): Shift+Right (→0,2), Shift+Down (→1,2).
    await focusBodyCellStable(page, 0, 1);
    await extendRangeBy(page, 'Right', 1, 0, 2);
    await extendRangeBy(page, 'Down', 1, 1, 2);
    await page.waitForTimeout(150);
    await page.keyboard.press('Control+c');
    await expect.poll(async () => page.evaluate(() => navigator.clipboard.readText()), { timeout: 10_000 }).toBe('10\t20\n11\t21');

    // Extend the SAME range down to a 4×2 destination (rows 0..3): Shift+Down ×2 → focus (3,2).
    await extendRangeBy(page, 'Down', 2, 3, 2);
    await page.waitForTimeout(200);

    await page.keyboard.press('Control+v');

    // The 2×2 block tiled down the four rows: row 2 repeats row 0, row 3 repeats row 1.
    await expect
      .poll(async () => { const m = await modelRows(page); return JSON.stringify([m[2]?.qty, m[2]?.cost, m[3]?.qty, m[3]?.cost]); }, { timeout: 10_000 })
      .toBe(JSON.stringify([10, 20, 11, 21]));
    const m = await modelRows(page);
    // Source rows unchanged; every tiled numeric cell committed as a Number.
    expect([m[0]?.qty, m[0]?.cost, m[1]?.qty, m[1]?.cost]).toEqual([10, 20, 11, 21]);
    expect(typeof m[2]?.qty).toBe('number');
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // C3 (Cut) — Ctrl+X copies the source range THEN clears the source cells through the SAME
  //   write-funnel as paste (one writeData). Select a 2×1 range (qty rows 0..1 = [10,11]),
  //   Ctrl+X → qty rows 0+1 cleared to null (a numeric column's empty); the clipboard holds
  //   "10\n11"; a paste at qty rows 3..4 RESTORES them. Pre-fix: Cut does not exist — Ctrl+X
  //   is unhandled, so the source is never cleared and the clipboard is never written (RED).
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-clipboard [${target}]: C3 Cut clears the source through the write-funnel and the clipboard restores on paste`, async ({ page }) => {
    await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    // Select a 2×1 range over qty rows 0..1.
    await focusBodyCellStable(page, 0, 1);
    await extendRangeBy(page, 'Down', 1, 1, 1);
    await page.waitForTimeout(200);

    await page.keyboard.press('Control+x');

    // Source cells cleared to null (a numeric column's empty), committed in a single writeData.
    await expect.poll(async () => (await modelRows(page))[0]?.qty, { timeout: 10_000 }).toBeNull();
    expect((await modelRows(page))[1]?.qty).toBeNull();
    // The clipboard holds the cut values (a subsequent paste can restore them).
    await expect.poll(async () => page.evaluate(() => navigator.clipboard.readText()), { timeout: 10_000 }).toBe('10\n11');

    // Paste the cut values elsewhere (qty rows 3..4) — restored.
    await focusBodyCellStable(page, 3, 1);
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await modelRows(page))[3]?.qty, { timeout: 10_000 }).toBe(10);
    expect((await modelRows(page))[4]?.qty).toBe(11);
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // C3 (Cut header no-op) — Ctrl+X is a NO-OP while a HEADER cell is active (extends the B11
  //   clipboardActiveAllowed() guard to Cut, so Cut can never silently clear a body cell from a
  //   header anchor). Guard non-regression: GREEN both pre- and post-fix (pre-fix Ctrl+X is
  //   unhandled; post-fix the guard blocks it) — it cements the guard the way B11 cements copy/paste.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-clipboard [${target}]: C3 Cut is a no-op on a header cell (no body mutation)`, async ({ page }) => {
    await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    await focusBodyCellStable(page, 0, 1);
    await page.keyboard.press('ArrowUp');
    await expect.poll(async () => (await activeCellCoords(page))?.row, { timeout: 10_000 }).toBe('__header');

    const before = await readoutText(page, 'model-readout');
    await page.keyboard.press('Control+x');
    await page.waitForTimeout(400);
    expect(await readoutText(page, 'model-readout')).toBe(before);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// B-08 — an UNCHANGED cell is not a commit.
//
// `applyGridToRange` staged, emitted and undo-recorded every editable cell whose value passed
// validation, whether or not that value had actually moved. A fill from one cell into four
// that already held it fired five `cell-edit-commit` events; a Delete over an already-empty
// cell pushed an undo step that undoes nothing. A consumer persisting on `cell-edit-commit`
// was issuing writes for data that had not changed.
//
// The announce keeps its old numerator on purpose — a cell that already held the pasted value
// WAS pasted successfully as far as the user is concerned — so the assertion is on the EVENT
// count, which is the thing with a consumer contract attached.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-clipboard [${target}]: B-08 re-pasting a value a cell already holds emits no cell-edit-commit`, async ({ page }) => {
    await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    // Copy row 1's city ('Lima') and paste it onto row 1's city — a genuine no-op paste.
    await focusBodyCellStable(page, 1, 3);
    await page.keyboard.press('Control+c');
    await page.waitForTimeout(150);

    const before = Number(await readoutText(page, 'commit-count'));
    const modelBefore = await readoutText(page, 'model-readout');
    await page.keyboard.press('Control+v');
    // The announce still reports the cell as pasted — the paste DID apply, there was simply
    // nothing to change. Poll on it so the async clipboard read has definitely completed
    // before the commit-count assertion below, which is a negative and would otherwise pass
    // simply by running too early.
    await expect
      .poll(async () => readoutBySelector(page, '[data-rdt-paste-announce]'), { timeout: 10_000 })
      .toBe('1 of 1 cells pasted');

    // ...and no event fired, and the model is untouched.
    expect(Number(await readoutText(page, 'commit-count'))).toBe(before);
    expect(await readoutText(page, 'model-readout')).toBe(modelBefore);

    // Control: pasting the SAME clipboard onto a DIFFERENT city cell does emit exactly one.
    await focusBodyCellStable(page, 2, 3);
    await page.keyboard.press('Control+v');
    await expect
      .poll(async () => Number(await readoutText(page, 'commit-count')), { timeout: 10_000 })
      .toBe(before + 1);
    expect((await modelRows(page))[2]?.city).toBe('Lima');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// B-07 — with no usable Clipboard API, Ctrl+C/X/V must fall through to the NATIVE default.
//
// The keymap called `e.preventDefault()` and THEN a verb that self-guards on
// `navigator.clipboard`. On any context where the API is missing — an insecure `http://`
// origin, a permissions policy, an older embedded webview — that meant the browser's own
// copy/cut/paste was suppressed and nothing replaced it: the keystroke did nothing at all,
// with no error. The availability check is now part of the branch condition.
//
// Asserted on `defaultPrevented`, which is the actual contract ("did we consume the
// keystroke?"), rather than on a clipboard side effect that is by definition unobservable
// once the API is gone.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-clipboard [${target}]: B-07 with no Clipboard API the copy/cut/paste keys are not swallowed`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 1, 0);

    // Record `defaultPrevented` as seen by a document-level listener on the BUBBLE phase —
    // it runs after the grid's own delegated handler, so it observes that handler's verdict.
    await page.evaluate(() => {
      (window as unknown as { __dp: Record<string, boolean> }).__dp = {};
      document.addEventListener('keydown', (ev) => {
        const k = (ev as KeyboardEvent).key.toLowerCase();
        if ((ev as KeyboardEvent).ctrlKey && (k === 'c' || k === 'v' || k === 'x')) {
          (window as unknown as { __dp: Record<string, boolean> }).__dp[k] = ev.defaultPrevented;
        }
      });
    });

    // Baseline: WITH the API present the grid owns these keys.
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.keyboard.press('Control+c');
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => (window as unknown as { __dp: Record<string, boolean> }).__dp.c)).toBe(true);

    // Now remove the API, exactly as an insecure origin would present it.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
      (window as unknown as { __dp: Record<string, boolean> }).__dp = {};
    });
    await focusBodyCellStable(page, 1, 0);
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Control+x');
    await page.keyboard.press('Control+v');
    await page.waitForTimeout(150);
    const dp = await page.evaluate(() => (window as unknown as { __dp: Record<string, boolean> }).__dp);
    expect(dp.c).toBe(false);
    expect(dp.x).toBe(false);
    expect(dp.v).toBe(false);
    // And Ctrl+X in particular destroyed nothing — a cut that cannot copy must not clear.
    expect((await modelRows(page))[1]?.label).toBe('Beta');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// A-08 — a throwing consumer listener must not silently truncate a paste.
//
// `pasteRange` ended its promise chain with a bare `.catch(() => {})`, which swallowed two
// entirely different failures: a rejected clipboard READ (permission denied / insecure
// context — legitimately silent) and anything thrown inside the fulfilment handler, which is
// consumer code. `applyGridToRange`'s per-cell emit loop was unguarded on top of that, so ONE
// throwing `cell-edit-commit` listener aborted the rest: the earlier cells of a multi-cell
// paste notified, the later ones silently never did, and the model had already been written in
// full. A consumer persisting on that event ended up with a partial write and no error.
//
// TWO MEASUREMENTS SHAPED THIS CASE, both of which invalidated an earlier version of it:
//
// 1. The vehicle is the LISTENER, not a validator. `runValidator` (editCellLifecycle.rzts)
//    already wraps a consumer validator in try/catch and reports 'Invalid value', so a
//    throwing validator never escapes — the first version used one and stayed green against
//    the UNFIXED code on all six, i.e. it could not fail.
// 2. Where our own message is observable is target-dependent, and that is a property of the
//    frameworks, not of the fix. On react/svelte/solid `$emit` is a direct call, so the guard
//    catches the throw and logs. On vue (callWithAsyncErrorHandling), angular (an RxJS
//    Subject) and lit (`dispatchEvent`) the framework absorbs a listener throw BEFORE our
//    frame sees it and reports it through its own channel — so our catch never runs there,
//    and asserting our message on all six would be asserting a framework detail.
//
// The claim asserted on ALL SIX is therefore the consumer-visible one: every cell of the paste
// still notifies, and the model is fully written. The message assertion is scoped to the three
// targets where our guard is the operative mechanism.
// ═══════════════════════════════════════════════════════════════════════════════════════
const A08_DIRECT_DISPATCH: ReadonlySet<Target> = new Set<Target>(['react', 'svelte', 'solid']);

for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-clipboard [${target}]: A-08 a throwing cell-edit-commit listener does not truncate the paste`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    // Lit reports a listener throw out of `dispatchEvent` as an uncaught page error rather
    // than a console message; swallow it so it cannot fail the run on its own.
    page.on('pageerror', () => {});

    await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    await page.getByTestId('toggle-throw-commit').click();
    await expect
      .poll(async () => readoutText(page, 'throw-commit-state'), { timeout: 10_000 })
      .toBe('on');

    // Paste one value down a THREE-cell column range, so "the other cells still notify" is a
    // real claim: pre-fix the first throw aborted the loop and cells 2 and 3 never fired.
    await page.evaluate(() => navigator.clipboard.writeText('Zzz'));
    await focusBodyCellStable(page, 1, 3);
    await extendRangeBy(page, 'Down', 2, 3, 3); // rows 1..3, city column
    const before = Number(await readoutText(page, 'commit-count'));
    await page.keyboard.press('Control+v');

    // All three cells notified despite the throw...
    await expect
      .poll(async () => Number(await readoutText(page, 'commit-count')), { timeout: 10_000 })
      .toBe(before + 3);
    // ...and the model really was written.
    const rows = await modelRows(page);
    expect([rows[1]?.city, rows[2]?.city, rows[3]?.city]).toEqual(['Zzz', 'Zzz', 'Zzz']);

    if (A08_DIRECT_DISPATCH.has(target)) {
      expect(errors.some((e) => e.includes('[rozie-data-table] paste failed partway'))).toBe(true);
      expect(errors.find((e) => e.includes('[rozie-data-table] paste failed partway'))).toContain(
        'cell-edit-commit listener threw',
      );
    }
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// 0.10.x patch — Cut waits for the clipboard (B-06), empty cells round-trip (G-03), cut() is
// grid-only (G-15), and a paste cut off by the page end says so (G-16).
//
// These cases replace `navigator.clipboard` IN THE PAGE with a stub (writeText records the
// text, readText returns it), so they never touch the OS clipboard that the other clipboard
// cases share and cannot be disturbed by them in a parallel run. The serialisation under test
// is the table's own: the stub only stores what the table wrote.
// ═══════════════════════════════════════════════════════════════════════════════════════

type StubMode = 'store' | 'reject' | 'deferred';

async function stubClipboard(page: Page, mode: StubMode, initial = ''): Promise<void> {
  await page.evaluate(({ m, init }) => {
    const w = window as unknown as Record<string, unknown>;
    w.__clipText = init;
    w.__clipWrites = 0;
    const writeText = (t: string): Promise<void> => {
      w.__clipWrites = (w.__clipWrites as number) + 1;
      if (m === 'reject') return Promise.reject(new Error('clipboard write denied'));
      if (m === 'deferred') {
        // Every pending write is kept; __clipResolve settles all of them, in order, in one tick.
        return new Promise<void>((res) => {
          const pending = (w.__clipPending as Array<() => void> | undefined) ?? [];
          pending.push(() => { w.__clipText = t; res(); });
          w.__clipPending = pending;
          w.__clipResolve = () => {
            const all = (w.__clipPending as Array<() => void>) ?? [];
            w.__clipPending = [];
            for (const f of all) f();
          };
        });
      }
      w.__clipText = t;
      return Promise.resolve();
    };
    const readText = (): Promise<string> => Promise.resolve(w.__clipText as string);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText, readText } });
  }, { m: mode, init: initial });
}

async function clipWrites(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __clipWrites: number }).__clipWrites);
}

async function clipStored(page: Page): Promise<string> {
  return page.evaluate(() => (window as unknown as { __clipText: string }).__clipText);
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-clipboard [${target}]: B-06 a cut whose clipboard write rejects clears nothing`, async ({ page }) => {
    await gotoGrid(page, target);
    await stubClipboard(page, 'reject');
    await focusBodyCellStable(page, 1, 1);
    await page.keyboard.press('Control+x');
    await expect.poll(async () => clipWrites(page), { timeout: 5_000 }).toBe(1);
    // A later render to sync on: move the active cell.
    await page.keyboard.press('ArrowDown');
    await expect.poll(async () => (await activeCellCoords(page))?.row, { timeout: 5_000 }).toBe('2');
    expect((await modelRows(page)).map((r) => r.qty)).toEqual([10, 11, 12, 13, 14]);
    expect(await readoutText(page, 'commit-count')).toBe('0');
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: B-06 a cut clears its cells only after the clipboard write resolves`, async ({ page }) => {
    await gotoGrid(page, target);
    await stubClipboard(page, 'deferred');
    await focusBodyCellStable(page, 1, 1);
    await extendRangeBy(page, 'Down', 1, 2, 1);
    await page.keyboard.press('Control+x');
    await expect.poll(async () => clipWrites(page), { timeout: 5_000 }).toBe(1);
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await activeCellCoords(page))?.col, { timeout: 5_000 }).toBe('2');
    // The write has not settled: nothing is cleared yet.
    expect((await modelRows(page)).map((r) => r.qty)).toEqual([10, 11, 12, 13, 14]);
    expect(await readoutText(page, 'commit-count')).toBe('0');
    await page.evaluate(() => (window as unknown as { __clipResolve: () => void }).__clipResolve());
    await expect.poll(async () => JSON.stringify((await modelRows(page)).map((r) => r.qty)), { timeout: 10_000 })
      .toBe(JSON.stringify([10, null, null, 13, 14]));
    expect(await readoutText(page, 'commit-count')).toBe('2');
    expect(await clipStored(page)).toBe('11\n12');
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: G-03 a copied empty cell pastes as empty`, async ({ page }) => {
    await gotoGrid(page, target);
    await stubClipboard(page, 'store', 'untouched');
    await focusBodyCellStable(page, 1, 0);
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await modelRows(page))[1]?.label, { timeout: 10_000 }).toBe('');
    await page.keyboard.press('Control+c');
    await expect.poll(async () => clipWrites(page), { timeout: 5_000 }).toBe(1);
    await focusBodyCellStable(page, 2, 0);
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await modelRows(page))[2]?.label, { timeout: 10_000 }).toBe('');
    expect((await modelRows(page))[3]?.label).toBe('Delta');
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: G-03 a one-column copy ending in an empty cell pastes both rows`, async ({ page }) => {
    await gotoGrid(page, target);
    await stubClipboard(page, 'store', 'untouched');
    await focusBodyCellStable(page, 2, 0);
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await modelRows(page))[2]?.label, { timeout: 10_000 }).toBe('');
    await focusBodyCellStable(page, 1, 0);
    await extendRangeBy(page, 'Down', 1, 2, 0);
    await page.keyboard.press('Control+c');
    await expect.poll(async () => clipWrites(page), { timeout: 5_000 }).toBe(1);
    await focusBodyCellStable(page, 3, 0);
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await modelRows(page))[3]?.label, { timeout: 10_000 }).toBe('Beta');
    await expect.poll(async () => (await modelRows(page))[4]?.label, { timeout: 10_000 }).toBe('');
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: G-15 cut() in table mode changes nothing`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await stubClipboard(page, 'store');
    await mount.getByTestId('toggle-table-mode').click();
    await expect(mount.getByTestId('mode-state')).toHaveText('table');
    await mount.getByTestId('cut-btn').click();
    // A later render to sync on.
    await mount.getByTestId('toggle-throw-commit').click();
    await expect(mount.getByTestId('throw-commit-state')).toHaveText('on');
    expect((await modelRows(page)).map((r) => r.label)).toEqual(['a"x\ty\nz', 'Beta', 'Gamma', 'Delta', 'Echo']);
    expect(await readoutText(page, 'commit-count')).toBe('0');
    expect(await clipWrites(page)).toBe(0);
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: G-16 a paste cut off by the end of the page announces the shortfall`, async ({ page }) => {
    await gotoGrid(page, target);
    await stubClipboard(page, 'store', 'p\nq\nr');
    await focusBodyCellStable(page, 3, 0);
    await page.keyboard.press('Control+v');
    await expect.poll(async () => JSON.stringify((await modelRows(page)).map((r) => r.label).slice(3)), { timeout: 10_000 })
      .toBe(JSON.stringify(['p', 'q']));
    await expect.poll(async () => readoutBySelector(page, '[data-rdt-paste-announce]'), { timeout: 5_000 }).toBe('2 of 3 cells pasted');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Fix round 1 — the deferred Cut clear acts on the records that were cut, over current data.
// The clear runs when the clipboard write settles. It used to clear by VISIBLE ROW INDEX, read
// when it ran (vue/svelte/angular/solid/lit: a sort in between cleared other records), and on
// React it rebuilt the data from the keypress render (an edit made in between was lost, a removed
// row came back). Cut rows 1..2 of qty = Beta (11) and Gamma (12), then change things, then settle.
// ═══════════════════════════════════════════════════════════════════════════════════════
async function cutBetaGammaQtyDeferred(page: Page): Promise<void> {
  await stubClipboard(page, 'deferred');
  await focusBodyCellStable(page, 1, 1);
  await extendRangeBy(page, 'Down', 1, 2, 1);
  await page.keyboard.press('Control+x');
  await expect.poll(async () => clipWrites(page), { timeout: 5_000 }).toBe(1);
}

async function settleClipboard(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __clipResolve: () => void }).__clipResolve());
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-clipboard [${target}]: fix-1 a sort before the cut settles still clears the cut records`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await cutBetaGammaQtyDeferred(page);
    await mount.getByTestId('sort-qty-desc').click();
    // Rows now show Echo, Delta, Gamma, Beta, Alpha.
    await expect.poll(async () => (await page.getByTestId('grid-table').locator('tbody tr').first().textContent()) ?? '', { timeout: 10_000 })
      .toContain('Echo');
    await settleClipboard(page);
    await expect.poll(async () => readoutText(page, 'commit-count'), { timeout: 10_000 }).toBe('2');
    expect((await modelRows(page)).map((r) => r.qty)).toEqual([10, null, null, 13, 14]);
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: fix-1 an edit made before the cut settles survives`, async ({ page }) => {
    await gotoGrid(page, target);
    await cutBetaGammaQtyDeferred(page);
    // Edit Echo's label: type-to-edit, Enter commits.
    await focusBodyCellStable(page, 4, 0);
    await page.keyboard.type('Z');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await modelRows(page))[4]?.label, { timeout: 10_000 }).toBe('Z');
    await settleClipboard(page);
    await expect.poll(async () => JSON.stringify((await modelRows(page)).map((r) => r.qty)), { timeout: 10_000 })
      .toBe(JSON.stringify([10, null, null, 13, 14]));
    expect((await modelRows(page))[4]?.label).toBe('Z');
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: fix-1 a cut row removed before the cut settles is skipped`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await cutBetaGammaQtyDeferred(page);
    await mount.getByTestId('drop-beta').click();
    await expect.poll(async () => (await modelRows(page)).length, { timeout: 10_000 }).toBe(4);
    await settleClipboard(page);
    await expect.poll(async () => readoutText(page, 'commit-count'), { timeout: 10_000 }).toBe('1');
    const rows = await modelRows(page);
    expect(rows.map((r) => r.id)).toEqual([1, 3, 4, 5]);
    expect(rows.map((r) => r.qty)).toEqual([10, null, 13, 14]);
    expect(errors).toEqual([]);
  });

  // Fix round 1 — cells cut off by the table edge are not "invalid or read-only". Range-fill demo:
  // the label column is read-only; a 3-row paste at row 4 of 6 hits two read-only cells and one
  // cell past the end.
  runnerFor(target)(`data-table-grid-clipboard [${target}]: fix-1 clipped cells are not counted as invalid or read-only`, async ({ page }) => {
    await page.goto(`/?example=DataTableRangeFill&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    await expect(page.getByTestId('grid-table').locator('table[role="grid"]')).toBeVisible({ timeout: 15_000 });
    await stubClipboard(page, 'store', 'p\nq\nr');
    await focusBodyCellStable(page, 4, 0);
    await page.keyboard.press('Control+v');
    await expect.poll(async () => readoutBySelector(page, '[data-rdt-paste-announce]'), { timeout: 5_000 })
      .toBe('No cells pasted — 2 cells were invalid or read-only');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Fix round 2 — the deferred Cut follows the table's own writes, overlapping cuts build on each
// other, and with `getRowId` the records are found by id.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-clipboard [${target}]: fix-2 an edit to another column of a cut row in the gap still clears the cut cell`, async ({ page }) => {
    await gotoGrid(page, target);
    await cutBetaGammaQtyDeferred(page);
    // Edit Beta's label (a cut row, a column that was not cut).
    await focusBodyCellStable(page, 1, 0);
    await page.keyboard.type('Z');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await modelRows(page))[1]?.label, { timeout: 10_000 }).toBe('Z');
    await settleClipboard(page);
    await expect.poll(async () => JSON.stringify((await modelRows(page)).map((r) => r.qty)), { timeout: 10_000 })
      .toBe(JSON.stringify([10, null, null, 13, 14]));
    expect((await modelRows(page))[1]?.label).toBe('Z');
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: fix-3 a second cut while one is pending does nothing`, async ({ page }) => {
    await gotoGrid(page, target);
    // Cut A: Beta + Gamma qty, pending.
    await cutBetaGammaQtyDeferred(page);
    // A second cut, on Delta, while A is pending: ignored — no clipboard write, no clear.
    await page.getByTestId('grid-table').locator('[data-grid-cell][data-row="3"][data-col-index="1"]').click();
    await expect.poll(async () => (await activeCellCoords(page))?.row, { timeout: 5_000 }).toBe('3');
    await page.keyboard.press('Control+x');
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await activeCellCoords(page))?.col, { timeout: 5_000 }).toBe('0');
    expect(await clipWrites(page)).toBe(1);
    await settleClipboard(page);
    await expect.poll(async () => JSON.stringify((await modelRows(page)).map((r) => r.qty)), { timeout: 10_000 })
      .toBe(JSON.stringify([10, null, null, 13, 14]));
    expect(await clipStored(page)).toBe('11\n12');
    // After A settled, a new cut works normally.
    await page.getByTestId('grid-table').locator('[data-grid-cell][data-row="3"][data-col-index="1"]').click();
    await expect.poll(async () => (await activeCellCoords(page))?.col, { timeout: 5_000 }).toBe('1');
    await page.keyboard.press('Control+x');
    await expect.poll(async () => clipWrites(page), { timeout: 5_000 }).toBe(2);
    await settleClipboard(page);
    await expect.poll(async () => JSON.stringify((await modelRows(page)).map((r) => r.qty)), { timeout: 10_000 })
      .toBe(JSON.stringify([10, null, null, null, 14]));
    expect(await clipStored(page)).toBe('13');
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: fix-3 a cut after a write the parent rejected builds on the parent's data`, async ({ page }) => {
    await page.goto(`/?example=DataTableGridCutIds&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    await mount.getByTestId('one-way').click();
    await expect(mount.getByTestId('grid-table').locator('table[role="grid"]')).toBeVisible({ timeout: 15_000 });
    // Edit Beta's qty to 99. The parent does not take it (its rows keep 11).
    await focusBodyCellStable(page, 1, 1);
    await page.keyboard.type('99');
    await page.keyboard.press('Enter');
    await expect(mount.getByTestId('last-commit')).toHaveText('qty:11->99');
    expect((await modelRows(page)).map((r) => r.qty)).toEqual([10, 11, 12, 13, 14]);
    // The cut is built on the data the table holds and shows, never on a write that was not taken.
    // A one-way `data` keeps showing the parent's 11 on five targets. Svelte 5 lets a component
    // assign an unbound prop locally, so there the table's own write stands and it shows 99:
    // that is the table's data on Svelte, and the cut must agree with it.
    const qtyCell = page.getByTestId('grid-table').locator('[data-grid-cell][data-row="1"][data-col-index="1"]');
    // Svelte 5 lets a component assign an unbound one-way prop, so only Svelte shows the 99. The
    // other targets can show the rejected 99 for a moment before the parent's 11 comes back.
    const shown = target === 'svelte' ? '99' : '11';
    await expect.poll(async () => ((await qtyCell.textContent()) ?? '').trim(), { timeout: 10_000 }).toBe(shown);
    await stubClipboard(page, 'deferred');
    await focusBodyCellStable(page, 1, 1);
    await page.keyboard.press('Control+x');
    await expect.poll(async () => clipWrites(page), { timeout: 5_000 }).toBe(1);
    expect(await clipStored(page)).not.toBe(shown); // not settled yet
    await settleClipboard(page);
    expect(await clipStored(page)).toBe(shown);
    await expect(mount.getByTestId('last-commit')).toHaveText(`qty:${shown}->null`);
    expect(await readoutText(page, 'commit-count')).toBe('2');
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: fix-2 with getRowId a sort and a refresh in the gap still clear the cut records`, async ({ page }) => {
    await page.goto(`/?example=DataTableGridCutIds&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    await expect(mount.getByTestId('grid-table').locator('table[role="grid"]')).toBeVisible({ timeout: 15_000 });
    await cutBetaGammaQtyDeferred(page);
    await mount.getByTestId('sort-qty-desc').click();
    await expect.poll(async () => (await mount.getByTestId('grid-table').locator('tbody tr').first().textContent()) ?? '', { timeout: 10_000 })
      .toContain('Echo');
    await mount.getByTestId('refresh-records').click();
    await settleClipboard(page);
    await expect.poll(async () => readoutText(page, 'commit-count'), { timeout: 10_000 }).toBe('2');
    const rows = await modelRows(page);
    expect(rows.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
    expect(rows.map((r) => r.qty)).toEqual([10, null, null, 13, 14]);
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: fix-2 a cut that settles after the table unmounts writes nothing`, async ({ page }) => {
    await page.goto(`/?example=DataTableGridCutIds&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    await expect(mount.getByTestId('grid-table').locator('table[role="grid"]')).toBeVisible({ timeout: 15_000 });
    await cutBetaGammaQtyDeferred(page);
    await mount.getByTestId('hide-table').click();
    await expect(mount.getByTestId('grid-table')).toHaveCount(0);
    await settleClipboard(page);
    // A later render of the demo (still mounted) to sync on, then the model must be unchanged.
    await mount.getByTestId('sort-qty-desc').click();
    await mount.getByTestId('refresh-records').click();
    await expect(mount.getByTestId('commit-count')).toHaveText('0');
    expect((await modelRows(page)).map((r) => r.qty)).toEqual([10, 11, 12, 13, 14]);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Deferred Cut — coverage added after the cut path was reviewed fit to ship: a cut record that
// leaves the view before the write settles, the one-pending-cut latch after a REJECTED write,
// and undo of a deferred cut.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-clipboard [${target}]: cut records filtered out before the cut settles are still cleared`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await cutBetaGammaQtyDeferred(page);
    // 'Oslo' keeps rows 0 and 4 only: Beta and Gamma leave the view.
    await mount.getByTestId('global-filter').fill('Oslo');
    await expect.poll(async () => mount.getByTestId('grid-table').locator('tbody tr').count(), { timeout: 10_000 }).toBe(2);
    await settleClipboard(page);
    await expect.poll(async () => readoutText(page, 'commit-count'), { timeout: 10_000 }).toBe('2');
    expect((await modelRows(page)).map((r) => r.qty)).toEqual([10, null, null, 13, 14]);
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: cut records paged away before the cut settles are still cleared`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await cutBetaGammaQtyDeferred(page);
    // Two rows per page: Gamma (row 2) is no longer on the page.
    await mount.getByTestId('rows-per-page-2').click();
    await expect.poll(async () => mount.getByTestId('grid-table').locator('tbody tr').count(), { timeout: 10_000 }).toBe(2);
    await settleClipboard(page);
    await expect.poll(async () => readoutText(page, 'commit-count'), { timeout: 10_000 }).toBe('2');
    expect((await modelRows(page)).map((r) => r.qty)).toEqual([10, null, null, 13, 14]);
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: a cut after a rejected clipboard write works`, async ({ page }) => {
    await gotoGrid(page, target);
    await stubClipboard(page, 'reject');
    await focusBodyCellStable(page, 1, 1);
    await page.keyboard.press('Control+x');
    await expect.poll(async () => clipWrites(page), { timeout: 5_000 }).toBe(1);
    // The rejected cut is no longer pending: the next cut writes and clears.
    await stubClipboard(page, 'store');
    await focusBodyCellStable(page, 2, 1);
    await page.keyboard.press('Control+x');
    await expect.poll(async () => clipWrites(page), { timeout: 5_000 }).toBe(1);
    await expect.poll(async () => JSON.stringify((await modelRows(page)).map((r) => r.qty)), { timeout: 10_000 })
      .toBe(JSON.stringify([10, 11, null, 13, 14]));
    expect(await clipStored(page)).toBe('12');
    expect(await readoutText(page, 'commit-count')).toBe('1');
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: undo after a deferred cut restores exactly the cut cells in one step`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await mount.getByTestId('toggle-undoable').click();
    await expect(mount.getByTestId('undoable-state')).toHaveText('on');
    await cutBetaGammaQtyDeferred(page);
    // An edit in the gap: it is its own undo step and must survive undoing the cut.
    await focusBodyCellStable(page, 4, 0);
    await page.keyboard.type('Z');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await modelRows(page))[4]?.label, { timeout: 10_000 }).toBe('Z');
    await settleClipboard(page);
    await expect.poll(async () => JSON.stringify((await modelRows(page)).map((r) => r.qty)), { timeout: 10_000 })
      .toBe(JSON.stringify([10, null, null, 13, 14]));
    await focusBodyCellStable(page, 0, 3);
    await page.keyboard.press('Control+z');
    await expect.poll(async () => JSON.stringify((await modelRows(page)).map((r) => r.qty)), { timeout: 10_000 })
      .toBe(JSON.stringify([10, 11, 12, 13, 14]));
    const rows = await modelRows(page);
    expect(rows.map((r) => r.label)).toEqual(['a"x\ty\nz', 'Beta', 'Gamma', 'Delta', 'Z']);
    expect(rows.map((r) => r.cost)).toEqual([20, 21, 22, 23, 24]);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Fix round 1 (Batch D) — text that is not a number, pasted or filled into a number column,
// is rejected like a validator failure: the cell keeps its value and the announcement counts
// it as not written. Before, coercion turned it into null and wiped the cell. An empty field
// is still a clear (null).
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-clipboard [${target}]: pasting non-numeric text into a number column leaves the cell unchanged`, async ({ page }) => {
    await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    // '1,5' into qty is rejected; 7 into cost is written.
    await page.evaluate(() => navigator.clipboard.writeText('1,5\t7'));
    await focusBodyCellStable(page, 0, 1);
    await page.keyboard.press('Control+v');
    await expect
      .poll(async () => readoutBySelector(page, '[data-rdt-paste-announce]'), { timeout: 10_000 })
      .toBe('1 of 2 cells pasted');
    let m = await modelRows(page);
    expect([m[0]?.qty, m[0]?.cost]).toEqual([10, 7]);

    // A lone 'abc' writes nothing and says so.
    await page.evaluate(() => navigator.clipboard.writeText('abc'));
    await focusBodyCellStable(page, 1, 1);
    await page.keyboard.press('Control+v');
    await expect
      .poll(async () => readoutBySelector(page, '[data-rdt-paste-announce]'), { timeout: 10_000 })
      .toBe('No cells pasted — 1 cell was invalid or read-only');
    m = await modelRows(page);
    expect(m[1]?.qty).toBe(11);

    // An empty field still clears: '\t5' clears qty and writes 5 to cost.
    await page.evaluate(() => navigator.clipboard.writeText('\t5'));
    await focusBodyCellStable(page, 2, 1);
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await modelRows(page))[2]?.cost, { timeout: 10_000 }).toBe(5);
    expect((await modelRows(page))[2]?.qty).toBeNull();
  });

  runnerFor(target)(`data-table-grid-clipboard [${target}]: filling text across into number columns leaves them unchanged`, async ({ page }) => {
    await gotoGrid(page, target);
    const modelBefore = await modelRows(page);
    const commitsBefore = Number(await readoutText(page, 'commit-count'));

    // Source = the labels of rows 1..2 ('Beta', 'Gamma'); drag the handle RIGHT over qty and cost.
    await focusBodyCellStable(page, 1, 0);
    await extendRangeBy(page, 'Down', 1, 2, 0);
    await fillDragTo(page, 2, 2);
    await expect
      .poll(async () => readoutBySelector(page, '[data-rdt-paste-announce]'), { timeout: 10_000 })
      .toBe('No cells filled — 4 cells were invalid or read-only');
    const m = await modelRows(page);
    expect([m[1]?.qty, m[1]?.cost, m[2]?.qty, m[2]?.cost]).toEqual([11, 21, 12, 22]);
    expect(m).toEqual(modelBefore);
    expect(Number(await readoutText(page, 'commit-count'))).toBe(commitsBefore);
  });
}

// C2 — a paste validator sees the row as staged by the same paste (G-16). The demo's cost
// validator (switched on here) rejects a cost below the row's qty. Row 1 holds qty 11, cost 21.
//   '30\t25' → staged qty 30, so cost 25 is rejected (against the stored qty 11 it would pass).
//   '5\t8'   → staged qty 5, so cost 8 is accepted (against the stored qty 11 it would fail).
for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-clipboard [${target}]: C2 a cross-field paste validator sees the row's other pasted values`, async ({ page }) => {
    await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByTestId('toggle-cross-field').click();
    await expect.poll(async () => readoutText(page, 'cross-field-state'), { timeout: 10_000 }).toBe('on');

    await page.evaluate(() => navigator.clipboard.writeText('30\t25'));
    await focusBodyCellStable(page, 1, 1);
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await modelRows(page))[1]?.qty, { timeout: 10_000 }).toBe(30);
    expect((await modelRows(page))[1]?.cost).toBe(21);

    await page.evaluate(() => navigator.clipboard.writeText('5\t8'));
    await focusBodyCellStable(page, 1, 1);
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await modelRows(page))[1]?.qty, { timeout: 10_000 }).toBe(5);
    expect((await modelRows(page))[1]?.cost).toBe(8);
  });
}
