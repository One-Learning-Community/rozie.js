import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Phase 63 Wave-1 — the cell-edit-under-grid-nav behavioral battery (B1, B2, B3, B4,
 * B5, B24, B26), RED-first. Drives `examples/demos/DataTableGridEditDemo.rozie`
 * (?example=DataTableGridEdit) across all six targets. Each assertion FAILS on the
 * pre-fix build for the affected targets and PASSES after the shared-source fix is
 * re-emitted (SC-1).
 *
 *   B1 — click-away to another grid cell COMMITS + closes the open built-in editor and
 *        the grid stays navigable (ArrowDown still moves the active cell).
 *   B2 — type-to-edit on a text cell keeps the FIRST typed char (Zeta stays Zeta).
 *   B3 — the built-in number editor commits a Number; an emptied number cell commits
 *        null (not '' / not a string).
 *   B4 — Shift+Tab inside an editor moves the active cell BACKWARD.
 *   B5 — Tab on the LAST editable cell keeps focus INSIDE the grid (no drop to <body>).
 *   B24 — type-to-edit on a checkbox/select cell does NOT seed a forced-checked /
 *        garbage draft.
 *   B26 — a #editor drop-in cell and a built-in cell commit click-away IDENTICALLY.
 *
 * PER-TARGET activeElement READ (A1): the focus checks read the focused element through
 * Lit's shadow root uniformly via `getRootNode().activeElement`. Helpers copied verbatim
 * from data-table-edit.spec.ts / data-table-grid.spec.ts.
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
 * UNIFORM across all six (incl. Lit shadow) via `getRootNode().activeElement`. Returns
 * null when nothing inside the grid is focused. Copied from data-table-grid.spec.ts (A1).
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
 * The open editor element ([data-editing-cell]) descriptor — its tag, type, value, checked,
 * and the owning cell's [data-col-index]. Null when no editor is open. Walks open shadow
 * roots (Lit). Copied from data-table-edit.spec.ts.
 */
async function openEditor(
  page: Page,
): Promise<{ tag: string; type: string | null; value: string; checked: boolean; col: string | null } | null> {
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
    const el = find(document) as (HTMLInputElement & HTMLSelectElement) | null;
    if (!el) return null;
    const cell = el.closest('[data-grid-cell]');
    return {
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute('type'),
      value: el.value != null ? String(el.value) : '',
      checked: !!el.checked,
      col: cell ? cell.getAttribute('data-col-index') : null,
    };
  });
}

/** The deepest shadow-pierced active element's tagName (Lit nests the drop-in editor in its
 *  OWN shadow root, so the editor <input> is below the grid's root activeElement). Copied
 *  from data-table-edit.spec.ts. */
async function focusedTag(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    let active: Element | null = document.activeElement;
    while (active && (active as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot) {
      const sr = (active as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot as ShadowRoot;
      if (!sr.activeElement) break;
      active = sr.activeElement;
    }
    return active ? active.tagName.toLowerCase() : null;
  });
}

/** Focus the open editor's [data-editing-cell] control directly (deep shadow-pierced). On
 *  Lit a #editor drop-in renders its <input> in its OWN nested shadow root which the
 *  component's gridRoot.querySelector auto-focus can't reach, so the spec focuses it the way
 *  a user clicking into the editor would, isolating the blur→commit parity check (B26). */
async function focusEditorInput(page: Page): Promise<void> {
  await page.evaluate(() => {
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
    const el = find(document) as HTMLElement | null;
    if (el) el.focus();
  });
}

/** Read a readout testid's trimmed text (shadow-pierced), '' when absent. */
async function readoutText(page: Page, testid: string): Promise<string> {
  return page.evaluate((id) => {
    const find = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector(`[data-testid="${id}"]`);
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
    return el ? (el.textContent || '').trim() : '';
  }, testid);
}

/** The committed model (JSON.parsed from the model-readout dump). */
async function modelRows(
  page: Page,
): Promise<Array<{ id: number; name: string; qty: unknown; note: string; status: string; active: boolean; verified: boolean }>> {
  const raw = await readoutText(page, 'model-readout');
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

/** The commit-count readout (number of cell-edit-commit emits). */
async function commitCount(page: Page): Promise<number> {
  const t = await readoutText(page, 'commit-count');
  return t === '' ? -1 : Number(t);
}

/** Focus a body cell directly by (row, col) — drives @focusin → activeRow/activeColIndex
 *  sync. Walks open shadow roots (Lit). Copied from data-table-edit.spec.ts. */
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

/** Click a body cell box by (row, col) — a genuine mouse click-away (walks open shadow roots). */
async function clickBodyCell(page: Page, row: number, col: number): Promise<void> {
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
    if (cell) {
      cell.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      cell.focus();
      cell.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      cell.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }
  }, { r: row, c: col });
}

/** Focus (row, col) and KEEP it focused until the active cell settles there AND HOLDS across a
 *  stability window. Copied from data-table-edit.spec.ts. */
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

/** Settle the grid, focus (row, col), press F2 to open its editor. Copied from
 *  data-table-edit.spec.ts (the editor-open-after-Escape race fix). */
async function enterEditAt(page: Page, row: number, col: number): Promise<void> {
  for (let i = 0; i < 8; i++) {
    const cur = await openEditor(page);
    if (cur?.col === String(col)) return;
    if (cur) {
      await page.keyboard.press('Escape');
      await expect.poll(async () => openEditor(page), { timeout: 5_000 }).toBeNull().catch(() => {});
    }
    await focusBodyCellStable(page, row, col);
    const coords = await activeCellCoords(page);
    if (coords?.row !== String(row) || coords?.col !== String(col)) continue;
    if (await openEditor(page)) continue;
    await page.keyboard.press('F2');
    try {
      await expect.poll(async () => (await openEditor(page))?.col, { timeout: 3_000 }).toBe(String(col));
      return;
    } catch {
      // opened at the wrong col / not at all — re-settle and retry.
    }
  }
  await expect.poll(async () => (await openEditor(page))?.col, { timeout: 3_000 }).toBe(String(col));
}

// Columns (reordered 2026-07-05 — see the demo's header comment): name(0,text) qty(1,number)
// note(2,#editor drop-in) active(3,checkbox) verified(4,checkbox — always-rejecting
// validator, D-01 vehicle) status(5,select — kept LAST: a checkbox no longer opens an
// editor at all, so B5's Tab-off-the-last-editable-cell vehicle needs an editor-opening
// column here).

/** Cells currently painted `.rdt-in-range` inside one scope. Copied from
 *  data-table-grid-selection.spec.ts (each spec inlines its own shadow-piercing walker —
 *  `page.evaluate` re-executes a callback's SOURCE TEXT in the browser, so an imported helper
 *  referenced from inside one throws ReferenceError). */
async function countInRange(page: Page, testid: string): Promise<number> {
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
    let count = 0;
    const collect = (root: Element | ShadowRoot): void => {
      count += root.querySelectorAll('[data-grid-cell].rdt-in-range').length;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const shadow = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (shadow) collect(shadow);
      }
    };
    const scope = findScope(document);
    if (!scope) return -1;
    collect(scope);
    return count;
  }, testid);
}

/**
 * B-02 / B-16 — dispatch a real `pointerdown` + `mousedown` on an element resolved by a
 * shadow-piercing selector, then (for the click-away case) let native focus follow. A
 * Playwright `.click()` on a `<pre>`/`<h3>` does move focus to `<body>`, but it does NOT
 * reliably emit the `pointerdown` the click-away detector listens for through the Lit shadow
 * boundary in this harness, so the events are dispatched explicitly and identically on all six.
 */
async function pointerDownOn(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((sel) => {
    const deepFirst = (root: Document | ShadowRoot, s: string): Element | null => {
      const direct = root.querySelector(s);
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) {
          const inner = deepFirst(sr, s);
          if (inner) return inner;
        }
      }
      return null;
    };
    const el = deepFirst(document, sel) as HTMLElement | null;
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const x = r.left + Math.min(4, r.width / 2);
    const y = r.top + Math.min(4, r.height / 2);
    const opts = { bubbles: true, composed: true, clientX: x, clientY: y };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    // A non-focusable target takes no focus, so the browser drops it to <body> — which is
    // exactly the null-relatedTarget blur B-02 is about. Reproduce that explicitly.
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function') active.blur();
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.dispatchEvent(new MouseEvent('click', opts));
    return true;
  }, selector);
}

async function gotoGrid(page: Page, target: Target) {
  await page.goto(`/?example=DataTableGridEdit&target=${target}`);
  await expect(page.getByTestId('rozie-mount')).toBeVisible();
  const mount = page.getByTestId('rozie-mount');
  const gridTable = mount.getByTestId('grid-table').locator('table[role="grid"]');
  await expect(gridTable).toBeVisible({ timeout: 15_000 });
  return mount;
}

for (const target of TARGETS) {
  // ════════════════════════════════════════════════════════════════════════════════
  // B1 — click-away to another grid cell COMMITS + closes the built-in editor; the grid
  //   stays navigable. Pre-fix: onEditorBlur skips commit when relatedTarget is inside
  //   gridRoot → the editor stays open + onGridKeyDown early-returns while editing.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-edit [${target}]: B1 click-away to another grid cell commits+closes; grid stays navigable`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await enterEditAt(page, 0, 0); // open the name editor
    // Confirm the editor <input> actually holds focus before the click-away, else the blur
    // (and the commit that rides it) never fires under container/worker load.
    await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');
    // Change the value so the click-away is a REAL commit (a no-op commit emits nothing — #5).
    await mount.locator('[data-editing-cell]').fill('B1Edit');
    const before = await commitCount(page);
    await clickBodyCell(page, 1, 1); // click a DIFFERENT grid cell
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull(); // editor closed
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(before + 1);
    // The real edit was written to the model row 0.
    await expect.poll(async () => (await modelRows(page))[0]?.name, { timeout: 10_000 }).toBe('B1Edit');
    // The grid is navigable again: ArrowDown moves the active cell off row 1.
    await expect.poll(async () => (await activeCellCoords(page))?.row, { timeout: 10_000 }).toBe('1');
    await page.keyboard.press('ArrowDown');
    await expect.poll(async () => (await activeCellCoords(page))?.row, { timeout: 10_000 }).toBe('2');
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // B2 — type-to-edit on the text cell (0,0) keeps the FIRST typed char. Pre-fix:
  //   focusEditorWhenReady's unconditional el.select() selects the seeded char so the
  //   next keystroke replaces it (Zeta → eta).
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-edit [${target}]: B2 type-to-edit preserves the leading char (Zeta stays Zeta)`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await focusBodyCellStable(page, 0, 0);
    await page.keyboard.press('Z'); // type-to-edit: seeds the editor draft with 'Z'
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('0');
    // Confirm the seeded editor <input> holds focus (caret AFTER the seeded char) before
    // typing the rest, else the appended chars go nowhere under container/worker load.
    await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');
    await page.keyboard.type('eta'); // append into the now-open editor
    await expect.poll(async () => (await openEditor(page))?.value, { timeout: 10_000 }).toBe('Zeta');
    await mount.locator('[data-editing-cell]').press('Enter');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    await expect.poll(async () => (await modelRows(page))[0]?.name, { timeout: 10_000 }).toBe('Zeta');
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // B3 — the built-in number editor commits a Number; an emptied cell commits null.
  //   Pre-fix: commitEdit writes the raw draft STRING ('42'); an empty draft writes ''.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-edit [${target}]: B3 number editor commits a Number; emptied cell commits null`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await enterEditAt(page, 0, 1); // qty (number)
    {
      const ed = mount.locator('[data-editing-cell]');
      await ed.fill('42');
      await ed.press('Enter');
    }
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    await expect.poll(async () => typeof (await modelRows(page))[0]?.qty, { timeout: 10_000 }).toBe('number');
    expect((await modelRows(page))[0]?.qty).toBe(42);
    // Clear the number cell → commit null (not '' / not a string).
    await enterEditAt(page, 0, 1);
    {
      const ed = mount.locator('[data-editing-cell]');
      await ed.fill('');
      await ed.press('Enter');
    }
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    await expect.poll(async () => (await modelRows(page))[0]?.qty, { timeout: 10_000 }).toBeNull();
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // X-7 / X-8 / C-03 / C-10 — negative, decimal and exponent numbers. The built-in number
  //   editor was an `<input type="number">`, which reads back '' for the partial input on the
  //   way to a number: type-to-edit `-5` committed 5 and `.5` committed 5 on all six, an open
  //   editor could not take `-` or `1e3` on lit/angular/solid, and `-` + Enter cleared the
  //   cell. The draft is text now and is parsed at commit; text that is not a number cancels.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-edit [${target}]: X-7 type-to-edit takes -5 and .5 in a number cell`, async ({ page }) => {
    await gotoGrid(page, target);
    const typeToEdit = async (row: number, text: string) => {
      await focusBodyCellStable(page, row, 1);
      await page.keyboard.press(text[0]);
      await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('1');
      await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');
      await page.keyboard.type(text.slice(1));
      await expect.poll(async () => (await openEditor(page))?.value, { timeout: 10_000 }).toBe(text);
      await page.keyboard.press('Enter');
      await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    };
    await typeToEdit(0, '-5');
    await expect.poll(async () => (await modelRows(page))[0]?.qty, { timeout: 10_000 }).toBe(-5);
    await typeToEdit(1, '.5');
    await expect.poll(async () => (await modelRows(page))[1]?.qty, { timeout: 10_000 }).toBe(0.5);
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: X-8 an open number editor takes -5 and 1e3`, async ({ page }) => {
    await gotoGrid(page, target);
    const typeIntoOpen = async (row: number, text: string) => {
      await enterEditAt(page, row, 1);
      await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type(text);
      await expect.poll(async () => (await openEditor(page))?.value, { timeout: 10_000 }).toBe(text);
      await page.keyboard.press('Enter');
      await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    };
    await typeIntoOpen(2, '1e3');
    await expect.poll(async () => (await modelRows(page))[2]?.qty, { timeout: 10_000 }).toBe(1000);
    await typeIntoOpen(1, '-5');
    await expect.poll(async () => (await modelRows(page))[1]?.qty, { timeout: 10_000 }).toBe(-5);
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: C-03 "-" + Enter in a number cell cancels the edit`, async ({ page }) => {
    await gotoGrid(page, target);
    const before = await commitCount(page);
    await focusBodyCellStable(page, 3, 1);
    await page.keyboard.press('-');
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('1');
    await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');
    await expect.poll(async () => (await openEditor(page))?.value, { timeout: 10_000 }).toBe('-');
    await page.keyboard.press('Enter');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    // The previous value stays and nothing committed.
    expect((await modelRows(page))[3]?.qty).toBe(5);
    expect(await commitCount(page)).toBe(before);
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // B4 — Shift+Tab inside an editor moves the active cell BACKWARD. Pre-fix: the Tab
  //   handler always advances FORWARD (nextEditableCell), ignoring shiftKey.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-edit [${target}]: B4 Shift+Tab moves the active cell backward`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await enterEditAt(page, 0, 1); // qty (col 1)
    await mount.locator('[data-editing-cell]').press('Shift+Tab');
    // The editor re-opens on the PREVIOUS editable cell (col 0, name — a built-in editor).
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('0');
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // B5 — Tab on the LAST editable cell of the LAST row keeps focus INSIDE the grid.
  //   Pre-fix: nextEditableCell returns null at grid end → the editor commits + closes
  //   but no focus is re-seated → focus drops to <body>. Vehicle updated 2026-07-05:
  //   `status` (select, col 5) is now the LAST editable column — a checkbox column no
  //   longer opens ANY editor (the boolean in-place toggle), so it can no longer serve as
  //   this test's "Tab off an OPEN editor at grid end" vehicle.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-edit [${target}]: B5 Tab on the last editable cell keeps focus inside the grid`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await enterEditAt(page, 3, 5); // last row, last editable col (select)
    await mount.locator('[data-editing-cell]').press('Tab');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    // Focus stayed inside the grid (the active element resolves to a gridcell, not <body>).
    await expect.poll(async () => (await activeCellCoords(page))?.role, { timeout: 10_000 }).toBe('gridcell');
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // B24 — type-to-edit / printable key on a select cell does NOT seed a garbage draft.
  //   Pre-fix: beginEdit seeded the printable char into draftValue → select value = 'z'
  //   (garbage). The CHECKBOX half of this historical assertion (a printable key must not
  //   force-check it) is SUPERSEDED 2026-07-05 by the boolean in-place toggle's "printable
  //   key on a checkbox cell opens no editor (type-to-edit disabled)" test below — a
  //   checkbox cell no longer opens ANY editor via a printable key, so there is no draft to
  //   inspect here anymore.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-edit [${target}]: B24 printable key on select does not seed a garbage draft`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    // Select (col 5) — row 0 status='active'. A printable key must NOT seed a garbage option.
    await focusBodyCellStable(page, 0, 5);
    await page.keyboard.press('z');
    await expect.poll(async () => (await openEditor(page))?.tag, { timeout: 10_000 }).toBe('select');
    expect((await openEditor(page))?.value).toBe('active'); // the real option, not 'z'.
    await mount.locator('[data-editing-cell]').press('Escape');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // B26 — a #editor drop-in cell and a built-in cell commit click-away IDENTICALLY.
  //   Pre-fix: the drop-in (EditorText) commits on ANY blur, but the built-in only
  //   commits on blur-leaving-grid → click-away to another cell is inconsistent.
  // ════════════════════════════════════════════════════════════════════════════════
  // B26a — a BUILT-IN editor commits + closes on click-away to another grid cell (the
  // parity baseline). Single navigation per test so the click-away focus teardown is not
  // coupled across the two editor kinds.
  runnerFor(target)(`data-table-grid-edit [${target}]: B26 built-in editor commits on click-away`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await enterEditAt(page, 0, 0); // built-in text editor
    // Confirm the editor <input> holds focus before the click-away (else no blur → no commit).
    await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');
    // Change the value so the click-away is a REAL commit (a no-op commit emits nothing — #5).
    await mount.locator('[data-editing-cell]').fill('B26aEdit');
    const before = await commitCount(page);
    await clickBodyCell(page, 2, 0);
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(before + 1);
    // The real edit was written to the model row 0.
    await expect.poll(async () => (await modelRows(page))[0]?.name, { timeout: 10_000 }).toBe('B26aEdit');
  });

  // B26b — a #editor DROP-IN editor (EditorText) commits + closes on click-away IDENTICALLY
  // to the built-in (same one-commit-then-closed semantics).
  runnerFor(target)(`data-table-grid-edit [${target}]: B26 #editor drop-in commits on click-away identically`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    // Open the note (col 2) #editor drop-in via the editCell handle (deterministic open).
    // Assert by TAG, not the owning-cell col: on Lit the EditorText drop-in renders its
    // <input> in its OWN nested shadow root, so input.closest('[data-grid-cell]') can't cross
    // that boundary to read data-col-index (the col is read fine on the 5 light-DOM targets).
    await mount.getByTestId('edit-note').click();
    await expect.poll(async () => (await openEditor(page))?.tag, { timeout: 10_000 }).toBe('input');
    // The drop-in commits on BLUR — focus its <input> (as a user editing it would) and confirm
    // focus landed, else the click-away produces no blur (and no commit).
    await focusEditorInput(page);
    await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');
    // Mutate the drop-in draft so the click-away is a REAL commit (a no-op commit emits nothing — #5).
    // The drop-in renders its <input> in a nested shadow root on Lit, so drive it via the focused
    // input (keyboard) and assert the model changed by inequality (target/shadow agnostic).
    const beforeNote = (await modelRows(page))[0]?.note;
    await page.keyboard.type('X');
    const before = await commitCount(page);
    await clickBodyCell(page, 2, 0);
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(before + 1);
    // The real edit was written to the model row 0 note.
    await expect.poll(async () => (await modelRows(page))[0]?.note, { timeout: 10_000 }).not.toBe(beforeNote);
  });

  // B26c — a #editor drop-in cell (EditorText, own nested shadow root) auto-focuses its
  // inner <input> on open WITHOUT a manual focusEditorInput call. Pre-fix: on Lit,
  // focusEditorWhenReady's gridRoot.querySelector('[data-editing-cell]') cannot pierce the
  // drop-in's OWN nested shadow root, so the input never receives focus (the deepest active
  // element stays the grid cell/body) — the light-DOM targets (react/vue/svelte/solid/
  // angular) and Lit's built-in editors already auto-focus fine (no nested shadow to cross).
  runnerFor(target)(`data-table-grid-edit [${target}]: B26c #editor drop-in auto-focuses its nested-shadow input on open`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    // Open the note (col 2) #editor drop-in via the component's own auto-focus path — do NOT
    // call focusEditorInput (that would defeat the assertion by manually focusing it).
    await mount.getByTestId('edit-note').click();
    await expect.poll(async () => (await openEditor(page))?.tag, { timeout: 10_000 }).toBe('input');
    // The COMPONENT must have auto-focused the drop-in's nested-shadow <input> — the deepest
    // shadow-pierced active element is 'input', with no manual focus call in between.
    await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');
  });

  // B26d (quick 260711-i5m, editor-owns-focus contract) — a BUILT-IN editor still
  // auto-focuses its input on open, host-direct-focused, guarding against a regression from
  // the g52 shadow-pierce revert + the new !hasEditorSlot host-focus gate (Task 3): a
  // built-in column is never gated (hasEditorSlot is false for it), so it must keep
  // auto-focusing exactly as before. A standalone guard, isolated from B1/B2/B4/B26's other
  // click-away/typing assertions.
  runnerFor(target)(`data-table-grid-edit [${target}]: B26d built-in text editor auto-focuses its input on open (host direct-focus)`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 0, 0); // name (built-in text editor, col 0)
    await page.keyboard.press('F2');
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('0');
    // The COMPONENT must have auto-focused the built-in editor's input — no manual focus call.
    await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');
  });

  // ════════════════════════════════════════════════════════════════════════════════
  // Boolean in-place toggle (design doc 2026-07-05, Change 1) — a built-in
  // editor:'checkbox' cell flips + commits INSTANTLY on Space/Enter/F2: no editor opens,
  // EXACTLY ONE cell-edit-commit per keystroke, and the active cell keeps focus (col 3,
  // `active`, row 0 starts false). A printable key on a checkbox cell is a no-op
  // (type-to-edit disabled). A rejecting column validator (col 4, `verified` —
  // `rejectToggle` always returns a string) blocks the toggle entirely (D-01): no model
  // write, no commit-count bump — proven by the model + commit-count staying UNCHANGED.
  // ════════════════════════════════════════════════════════════════════════════════
  runnerFor(target)(`data-table-grid-edit [${target}]: boolean toggle — Space flips+commits instantly, no editor, focus held`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 0, 3); // active column, row 0 (active=false)
    const before = await commitCount(page);
    const beforeValue = (await modelRows(page))[0]?.active;
    await page.keyboard.press(' ');
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(before + 1);
    await expect.poll(async () => (await modelRows(page))[0]?.active, { timeout: 10_000 }).toBe(!beforeValue);
    expect(await openEditor(page)).toBeNull(); // no editor opened
    const coords = await activeCellCoords(page);
    expect(coords?.row).toBe('0');
    expect(coords?.col).toBe('3');
    expect(coords?.tag).not.toBe('input'); // deepest active tag is the CELL, not an editor
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: boolean toggle — Enter flips+commits instantly, no editor, focus held`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 0, 3);
    const before = await commitCount(page);
    const beforeValue = (await modelRows(page))[0]?.active;
    await page.keyboard.press('Enter');
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(before + 1);
    await expect.poll(async () => (await modelRows(page))[0]?.active, { timeout: 10_000 }).toBe(!beforeValue);
    expect(await openEditor(page)).toBeNull();
    const coords = await activeCellCoords(page);
    expect(coords?.row).toBe('0');
    expect(coords?.col).toBe('3');
    expect(coords?.tag).not.toBe('input');
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: boolean toggle — F2 flips+commits instantly, no editor, focus held`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 0, 3);
    const before = await commitCount(page);
    const beforeValue = (await modelRows(page))[0]?.active;
    await page.keyboard.press('F2');
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(before + 1);
    await expect.poll(async () => (await modelRows(page))[0]?.active, { timeout: 10_000 }).toBe(!beforeValue);
    expect(await openEditor(page)).toBeNull();
    const coords = await activeCellCoords(page);
    expect(coords?.row).toBe('0');
    expect(coords?.col).toBe('3');
    expect(coords?.tag).not.toBe('input');
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: boolean toggle — a printable key on a checkbox cell opens no editor (type-to-edit disabled)`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 0, 3);
    const before = await commitCount(page);
    await page.keyboard.press('x');
    // Give any (incorrect) editor-open / commit a moment, then assert neither happened.
    await page.waitForTimeout(300);
    expect(await openEditor(page)).toBeNull();
    expect(await commitCount(page)).toBe(before);
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: boolean toggle — a rejecting validator blocks the toggle (no write, no commit)`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 0, 4); // verified column — rejectToggle always rejects
    const before = await commitCount(page);
    const beforeValue = (await modelRows(page))[0]?.verified;
    await page.keyboard.press(' ');
    // Give the (would-be) write a moment, then assert NOTHING changed — the unchanged
    // model + unchanged commit-count IS the proof of "no write" (D-01: there is no editor
    // to keep open on a reject, so the toggle simply does not apply).
    await page.waitForTimeout(300);
    expect(await commitCount(page)).toBe(before);
    expect((await modelRows(page))[0]?.verified).toBe(beforeValue);
    expect(await openEditor(page)).toBeNull();
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// B-02 — a click onto a NON-FOCUSABLE region outside the grid commits the edit and releases
// the keymap.
//
// `onEditorBlur` returned unconditionally on a null `relatedTarget`. Clicking the page
// background, a heading, whitespace — anything unfocusable — blurs the editor exactly that
// way, so the typed value was discarded AND `endEdit()` never ran: the editor stayed open and
// `$data.editingRow >= 0`, which `gridKeydownHandlers`' `if ($data.editingRow >= 0) return`
// reads as "an editor owns the keyboard". Arrows, Enter, F2, Home and Ctrl+C were all dead
// until the user double-clicked somewhere else. There is no document-level click-away listener
// anywhere in the family to recover it.
//
// All three consequences are asserted, because any one of them alone could pass against a
// partial fix: the value is committed, the editor is closed, and the keymap is live again.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-edit [${target}]: B-02 clicking a non-focusable region outside the grid commits and unfreezes the keymap`, async ({
    page,
  }) => {
    await gotoGrid(page, target);
    const before = await commitCount(page);

    await enterEditAt(page, 1, 0);
    // Confirm the editor <input> actually holds focus before typing — the established
    // discipline in this file: under container/worker load the keystrokes otherwise go
    // nowhere and the case fails in its SETUP rather than on its claim. F2 opens with
    // select-all, so the typed text replaces the cell value outright.
    await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');
    await page.keyboard.type('ClickAway');
    await expect.poll(async () => (await openEditor(page))?.value, { timeout: 10_000 }).toBe('ClickAway');

    // The model readout is a `<pre>` OUTSIDE the grid and takes no focus — the exact shape
    // that produced a null relatedTarget.
    expect(await pointerDownOn(page, '[data-testid="model-readout"]')).toBe(true);

    // (1) committed.
    await expect
      .poll(async () => (await modelRows(page))[1]?.name, { timeout: 10_000 })
      .toBe('ClickAway');
    expect(await commitCount(page)).toBe(before + 1);
    // (2) the editor is closed.
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    // (3) the grid keymap is live again: re-enter the grid and arrow down.
    await focusBodyCellStable(page, 1, 0);
    await page.keyboard.press('ArrowDown');
    await expect
      .poll(async () => { const a = await activeCellCoords(page); return a ? `${a.row},${a.col}` : null; }, { timeout: 10_000 })
      .toBe('2,0');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// B-16 — a mousedown INSIDE an open editor belongs to the editor, not to drag-select.
// `onGridMouseDown` is delegated on the `<table>` root and only skipped the fill handle, so
// pressing into the editor's own `<input>` to place a caret (or to drag-select TEXT) started a
// document-level grid drag: moving the pointer painted a cell rectangle over the very cell
// being typed into, and Delete/Ctrl+X then act on a range the user never meant to make.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-edit [${target}]: B-16 a mousedown inside the open editor starts no drag-select`, async ({
    page,
  }) => {
    await gotoGrid(page, target);
    await enterEditAt(page, 1, 0);

    // Press inside the editor input and drag across two cells, exactly as selecting text does.
    await page.evaluate(() => {
      const deepFirst = (root: Document | ShadowRoot, s: string): Element | null => {
        const direct = root.querySelector(s);
        if (direct) return direct;
        for (const el of Array.from(root.querySelectorAll('*'))) {
          const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
          if (sr) { const inner = deepFirst(sr, s); if (inner) return inner; }
        }
        return null;
      };
      const ed = deepFirst(document, '[data-editing-cell]') as HTMLElement | null;
      if (!ed) return;
      const r = ed.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      ed.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true, clientX: x, clientY: y }));
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x + 240, clientY: y + 60 }));
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x + 240, clientY: y + 60 }));
    });
    await page.waitForTimeout(250);

    // No range was painted...
    expect(await countInRange(page, 'grid-table')).toBe(0);
    // ...and the editor is still open, still holding the value it had.
    expect((await openEditor(page))?.col).toBe('0');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// C-13 — a checkbox column's value stays a BOOLEAN through the range-write funnel.
//
// `coerceCellValue` exists so "no mixed/garbage types ever reach the model" (B9/T-63-03-01),
// and it covered exactly one of the four built-in editor types. Every path that writes without
// opening the built-in control — paste, Cut, Delete/Backspace over a range, a fill-drag —
// arrives with a plain TSV STRING, so a `checkbox` column took `''` from a Delete and the
// literal text `'true'` from a paste, straight into a field the consumer declared boolean.
//
// Asserted on `typeof`, not on truthiness: `'false'` is a truthy STRING, so a truthiness
// assertion would pass against exactly the value that is wrong.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-edit [${target}]: C-13 a paste and a Delete over a checkbox column commit booleans`, async ({ page }) => {
    await gotoGrid(page, target);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);

    // Paste the TEXT 'true' onto a checkbox cell.
    await page.evaluate(() => navigator.clipboard.writeText('true'));
    await focusBodyCellStable(page, 0, 3);
    await page.keyboard.press('Control+v');
    // Poll the VALUE, then check the type. Row 0's `active` is SEEDED `false` — already a
    // boolean — so a `typeof` poll here passed before the paste landed and the `toBe(true)`
    // that followed raced the write (flaked on angular in the 260922 Docker union).
    await expect
      .poll(async () => (await modelRows(page))[0]?.active, { timeout: 10_000 })
      .toBe(true);
    expect(typeof (await modelRows(page))[0]?.active).toBe('boolean');

    // ...and the text 'false', which is a TRUTHY string — the case a truthiness check misses.
    await page.evaluate(() => navigator.clipboard.writeText('false'));
    await page.keyboard.press('Control+v');
    await expect
      .poll(async () => (await modelRows(page))[0]?.active, { timeout: 10_000 })
      .toBe(false);
    expect(typeof (await modelRows(page))[0]?.active).toBe('boolean');

    // Delete over the cell clears it to `false`, not to `''`.
    await page.evaluate(() => navigator.clipboard.writeText('true'));
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await modelRows(page))[0]?.active, { timeout: 10_000 }).toBe(true);
    await page.keyboard.press('Delete');
    await expect
      .poll(async () => (await modelRows(page))[0]?.active, { timeout: 10_000 })
      .toBe(false);
    expect(typeof (await modelRows(page))[0]?.active).toBe('boolean');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Task 8 — the editor host channel (spec "Calls" §1) for the BUILT-IN editors.
//   G-02 — a click from an open editor onto a focusable control OUTSIDE the grid commits and
//          leaves focus on that control (it was pulled back into the grid a frame later).
//   G-06 — a double-click (or, with singleClickEdit, a click) INSIDE an open editor keeps the
//          draft; in a row edit it keeps the other fields' drafts (it re-opened a single-cell
//          editor and threw the row away).
//   C-17 — a keydown that is part of an IME composition neither moves, opens, nor commits.
// ═══════════════════════════════════════════════════════════════════════════════════════
async function settleFrames(page: Page, n = 2): Promise<void> {
  await page.evaluate(
    (count) =>
      new Promise<void>((r) => {
        let left = count;
        const step = () => (--left <= 0 ? r() : requestAnimationFrame(step));
        requestAnimationFrame(step);
      }),
    n,
  );
}

/** Dispatch a composing keydown (an IME candidate key) on the deepest focused element. */
async function composingKey(page: Page, key: string): Promise<void> {
  await page.evaluate((k) => {
    let a: Element | null = document.activeElement;
    while (a && (a as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot?.activeElement) {
      a = (a as Element & { shadowRoot: ShadowRoot }).shadowRoot.activeElement;
    }
    a?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, isComposing: true }));
  }, key);
}

const rowEditorAt = (page: Page, row: number, col: number) =>
  page.getByTestId('rozie-mount').locator(`[data-grid-cell][data-row="${row}"][data-col-index="${col}"] [data-editing-cell]`);

for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-edit [${target}]: G-02 a click onto a focusable control outside the grid commits and keeps focus there`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await enterEditAt(page, 0, 0);
    await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');
    await mount.locator('[data-editing-cell]').fill('G02');
    const outside = page.getByTestId('outside');
    await outside.click();
    await expect.poll(async () => (await modelRows(page))[0]?.name, { timeout: 10_000 }).toBe('G02');
    await expect(outside).toBeFocused();
    // Still there about 100ms later — nothing pulls focus back into the grid.
    await settleFrames(page, 6);
    await expect(outside).toBeFocused();
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: G-06 a double-click inside an open editor keeps the draft (cell and row edit)`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await enterEditAt(page, 0, 0);
    const ed = mount.locator('[data-editing-cell]');
    await ed.fill('hello world');
    await ed.dblclick();
    await settleFrames(page);
    expect((await openEditor(page))?.value).toBe('hello world');
    await page.keyboard.press('Escape');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();

    // Row edit: a double-click inside one field keeps every other field's draft.
    await focusBodyCellStable(page, 0, 0);
    await page.keyboard.press('Shift+F2');
    await expect(rowEditorAt(page, 0, 1)).toBeVisible({ timeout: 10_000 });
    await rowEditorAt(page, 0, 1).fill('9');
    await rowEditorAt(page, 0, 0).fill('hello world');
    await rowEditorAt(page, 0, 0).dblclick();
    await settleFrames(page);
    await expect(rowEditorAt(page, 0, 1)).toHaveValue('9');
    await expect(rowEditorAt(page, 0, 0)).toHaveValue('hello world');
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: G-06 with singleClickEdit, a click into another field of a row edit keeps the row`, async ({ page }) => {
    await gotoGrid(page, target);
    await page.getByTestId('toggle-single-click-edit').click();
    await expect.poll(async () => readoutText(page, 'single-click-edit-state'), { timeout: 10_000 }).toBe('on');
    await focusBodyCellStable(page, 0, 0);
    await page.keyboard.press('Shift+F2');
    await expect(rowEditorAt(page, 0, 1)).toBeVisible({ timeout: 10_000 });
    await rowEditorAt(page, 0, 1).fill('9');
    await rowEditorAt(page, 0, 0).click();
    await settleFrames(page);
    await expect(rowEditorAt(page, 0, 1)).toHaveValue('9');
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: C-17 a composing Enter or ArrowDown neither moves, opens nor commits`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await focusBodyCellStable(page, 0, 0);
    await composingKey(page, 'ArrowDown');
    await composingKey(page, 'Enter');
    await settleFrames(page);
    expect((await activeCellCoords(page))?.row).toBe('0');
    expect(await openEditor(page)).toBeNull();

    await enterEditAt(page, 0, 0);
    await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');
    await mount.locator('[data-editing-cell]').fill('ime');
    const before = await commitCount(page);
    await composingKey(page, 'Enter');
    await composingKey(page, 'ArrowDown');
    await settleFrames(page);
    expect((await openEditor(page))?.value).toBe('ime');
    expect(await commitCount(page)).toBe(before);
  });
}

// Fix round 1: G-06 for a SINGLE click inside an open single-cell editor (singleClickEdit on) —
// the click places the caret; it must not re-open the editor and re-seed the draft.
for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-edit [${target}]: G-06 with singleClickEdit, a click inside an open cell editor keeps the draft`, async ({ page }) => {
    const mount = await gotoGrid(page, target);
    await page.getByTestId('toggle-single-click-edit').click();
    await expect.poll(async () => readoutText(page, 'single-click-edit-state'), { timeout: 10_000 }).toBe('on');
    await enterEditAt(page, 0, 0);
    const ed = mount.locator('[data-editing-cell]');
    await ed.fill('hello world');
    await ed.click();
    await settleFrames(page);
    expect((await openEditor(page))?.value).toBe('hello world');
  });
}

// ════════════════════════════════════════════════════════════════════════════════
// TA — type-ahead while a type-to-edit editor is opening. The first printable key opens the
//   editor, and focus only moves into it on a later frame. Keys that arrive before then (a fast
//   typist, a barcode scanner) land on the grid cell. Pre-fix they were lost: "99⏎" committed 9
//   or nothing, and on React the stale handler reopened the editor with a fresh seed. Each case
//   fires its whole key burst as keydown events on the focused cell in ONE task, so no frame
//   runs between the keys.
// ════════════════════════════════════════════════════════════════════════════════
async function keyBurst(page: Page, keys: string[]): Promise<void> {
  await page.evaluate((ks) => {
    let active: Element | null = document.activeElement;
    while (active && (active as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot?.activeElement) {
      active = (active as Element & { shadowRoot: ShadowRoot }).shadowRoot.activeElement;
    }
    if (!active) throw new Error('nothing focused');
    for (const k of ks) {
      const [key, shift] = k === 'Shift+Tab' ? ['Tab', true] : [k, false];
      active.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: shift, bubbles: true, cancelable: true, composed: true }));
    }
  }, keys);
}

async function shownCellText(page: Page, row: number, col: number): Promise<string | null> {
  return page.evaluate(({ r, c }) => {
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
    const cell = findGridTable(document)?.querySelector(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`);
    return cell ? (cell.textContent || '').trim() : null;
  }, { r: row, c: col });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-edit [${target}]: TA-1 "9","9",Enter in one task commits 99`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 0, 1);
    await keyBurst(page, ['9', '9', 'Enter']);
    await expect.poll(async () => (await modelRows(page))[0]?.qty, { timeout: 10_000 }).toBe(99);
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: TA-2 a typed string and Enter in one task commit the whole string`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 1, 0);
    await keyBurst(page, [...'Scanned 0042-X', 'Enter']);
    await expect.poll(async () => (await modelRows(page))[1]?.name, { timeout: 10_000 }).toBe('Scanned 0042-X');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: TA-3 Escape inside the opening window leaves the cell unchanged`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 2, 1);
    await keyBurst(page, ['4', '2', 'Escape']);
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    await expect.poll(async () => (await modelRows(page))[2]?.qty, { timeout: 10_000 }).toBe(1);
    await expect.poll(async () => shownCellText(page, 2, 1), { timeout: 10_000 }).toBe('1');
    // No late commit or reopen once things settle.
    await page.waitForTimeout(300);
    expect((await modelRows(page))[2]?.qty).toBe(1);
    expect(await openEditor(page)).toBeNull();
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: TA-4 Tab inside the opening window commits the text and advances`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 3, 0);
    await keyBurst(page, ['Q', 'r', 'Tab']);
    await expect.poll(async () => (await modelRows(page))[3]?.name, { timeout: 10_000 }).toBe('Qr');
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('1');
  });
}

// Final fix wave R2: keys typed after the closing key are not lost. After a Tab they seed the
// editor that opens next ("A b Tab 4 2 Tab" commits "Ab" AND 42); after an Escape (or an Enter,
// which opens no editor) they act on the grid as they normally would.
for (const target of TARGETS) {
  runnerFor(target)(`data-table-grid-edit [${target}]: TA-5 a two-cell burst commits both values`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 0, 0);
    await keyBurst(page, ['A', 'b', 'Tab', '4', '2', 'Tab']);
    await expect.poll(async () => (await modelRows(page))[0]?.name, { timeout: 10_000 }).toBe('Ab');
    await expect.poll(async () => (await modelRows(page))[0]?.qty, { timeout: 10_000 }).toBe(42);
  });

  runnerFor(target)(`data-table-grid-edit [${target}]: TA-6 a key after Escape acts on the grid`, async ({ page }) => {
    await gotoGrid(page, target);
    await focusBodyCellStable(page, 1, 1);
    await keyBurst(page, ['9', 'Escape', 'ArrowDown']);
    await expect.poll(async () => (await activeCellCoords(page))?.row, { timeout: 10_000 }).toBe('2');
    expect(await openEditor(page)).toBeNull();
    expect((await modelRows(page))[1]?.qty).toBe(7);
  });
  // Closing patch, item 4: a burst that crosses into a built-in date editor. The date input
  // cannot take typed text (the browser sanitises '42' to ''), so the queued printable keys are
  // dropped there and only the closing Tab applies: the date is committed untouched, i.e. not at
  // all. Before, '' was committed over the stored date.
  runnerFor(target)(`data-table-grid-edit [${target}]: TA-7 a burst into a date editor leaves the date alone`, async ({ page }) => {
    await page.goto(`/?example=DataTableDateEditor&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    const table = mount.getByTestId('date-edit-table');
    const cell = table.locator('[data-grid-cell][data-row="0"][data-col-index="0"]');
    await expect(cell).toBeVisible({ timeout: 15_000 });
    await cell.click();
    await expect.poll(async () => (await activeCellCoords(page))?.row, { timeout: 10_000 }).toBe('0');
    await keyBurst(page, ['Z', 'Tab', '4', '2', 'Tab']);
    await expect.poll(async () => mount.getByTestId('commit-readout').textContent(), { timeout: 10_000 }).toBe('name=Z');
    await page.evaluate(() => new Promise<void>((r) => { let n = 0; const f = () => (++n >= 20 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));
    expect(await mount.getByTestId('commit-count').textContent()).toBe('1');
    expect(await mount.getByTestId('commit-readout').textContent()).toBe('name=Z');
  });
}
