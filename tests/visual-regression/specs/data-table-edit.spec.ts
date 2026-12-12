import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  deepQuerySelectorAllCount,
  deepQuerySelectorAllTextInPage,
  deepQuerySelectorFirstTextInPage,
  deepQuerySelectorFirstAttrInPage,
  deepActiveElementProbeInPage,
} from './_shadow-utils';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Phase 51 (data-table editable cells) — the DOM/behavioral VR matrix for
 * spreadsheet-grade inline editing (req-11). FINAL state (phase gate, Plan 51-05): reqs
 * 1-9 are ALL real assertions ×6 — there is NO permanent fixme stub anywhere in this
 * file (`KNOWN_FAILING` is the empty set; the only `.fixme` runner is the `runnerFor`
 * build-gate below, the Phase-49/53 precedent that skips a target whose host bundle has
 * not been built). The file was stood up in the Wave-0 de-risking plan (51-01)
 * with two probe blocks and the editing reqs stubbed; each stub was promoted to a real
 * assertion as its wave shipped (Plans 51-02..04), and this plan (51-05) consolidates +
 * stabilizes the matrix for the pinned-container single-worker gate.
 *
 *   D-02 PIN-ROW PROBE (51-01, RESEARCH A4 / Pitfall 3 / Open-Q2) — drives the STANDALONE
 *     examples/demos/DataTablePinProbeDemo.rozie (NO DataTable / @tanstack import; a
 *     minimal LOCAL copy of the Phase-53 windowedRows/padTop/padBottom math). Proves a
 *     keyed editing <tr> stays MOUNTED in-flow when it scrolls outside the virtual window,
 *     with aria-rowindex monotonic + total scroll height (padTop + Σ + padBottom =
 *     getTotalSize()) invariant — across all six reactivity systems. Resolves the
 *     in-flow-vs-out-of-flow question Plan 51-04 wired into the real DataTable.rozie.
 *
 *   CLIPBOARD SPIKE (51-01, RESEARCH A3 / Pitfall 4) — confirms Playwright grants
 *     clipboard-read + clipboard-write in the pinned Linux Chromium container under
 *     single-worker, so the clipboard wave (req-8) has a working harness. A TSV string
 *     written via navigator.clipboard.writeText reads back identically via readText; the
 *     documented page.evaluate shim fallback is asserted if grantPermissions is blocked.
 *
 *   EDITING REQS 1-9 (built-in editors, #editor slot, lifecycle, write-back, validation,
 *     full-row, range, clipboard paste, virtualization-survival) — real assertions ×6,
 *     driving DataTableEdit{,Virtual}Demo against the Plan-02..04 editing surface.
 *
 * PER-TARGET activeElement READ (A1, pinned by the Phase-49 grid spec): the editor
 * focus checks read the focused element UNIFORMLY across all six via
 * `root.getRootNode().activeElement` — document in the 5 light-DOM targets, the open
 * shadow root on Lit. The `activeCellCoords` helper is copied verbatim from
 * data-table-grid.spec.ts.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

// No target is gated for the Wave-0 probe + clipboard spike (both pass ×6). As editing
// waves land, a target blocked on an emitter gap would be added here with a tracking
// note (the Phase-49 KNOWN_FAILING precedent); req-11 acceptance is an empty set.
const KNOWN_FAILING: ReadonlySet<Target> = new Set<Target>([]);

function runnerFor(target: Target) {
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  return !built || KNOWN_FAILING.has(target) ? test.fixme : test;
}

/**
 * The active cell's [data-row]/[data-col-index]/role read off the focused element,
 * UNIFORM across all six (incl. Lit shadow) via `getRootNode().activeElement`. The
 * root is resolved from the grid <table role="grid"> by recursively walking open shadow
 * roots. Returns null when nothing inside the grid is focused. Copied verbatim from
 * data-table-grid.spec.ts (A1).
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

// ── D-02 pin-row probe helpers (shadow-piercing geometry off the probe scroll root) ──

/**
 * The probe's bounded windowed scroll container's scrollHeight = padTop + Σ(rendered tr
 * heights) + padBottom = totalSize() (the getTotalSize() DOM proxy, the Phase-53
 * data-table-virtual.spec.ts precedent). Walks open shadow roots for Lit. null if absent.
 */
async function probeScrollHeight(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    const find = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('.pin-probe-scroll');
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
    return el ? (el as HTMLElement).scrollHeight : null;
  });
}

/** Programmatically scroll the probe container to `top` (walks open shadow roots). */
async function scrollProbeTo(page: Page, top: number): Promise<void> {
  await page.evaluate((y) => {
    const find = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('.pin-probe-scroll');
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
    if (el) {
      el.scrollTop = y;
      el.dispatchEvent(new Event('scroll', { bubbles: false }));
    }
  }, top);
}

/**
 * The rendered body rows' [data-index]/[data-pinned] read off the probe table, in DOM
 * order. Walks open shadow roots for Lit. Used to assert the editing row stays mounted
 * + aria-rowindex monotonicity.
 */
async function probeRenderedRows(
  page: Page,
): Promise<{ index: number; ariaRowIndex: number; pinned: boolean }[]> {
  return page.evaluate(() => {
    const find = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('.pin-probe-table');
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
    const table = find(document);
    if (!table) return [];
    return Array.from(table.querySelectorAll('tr.pin-probe-tr')).map((tr) => ({
      index: Number(tr.getAttribute('data-index')),
      ariaRowIndex: Number(tr.getAttribute('aria-rowindex')),
      pinned: tr.getAttribute('data-pinned') === 'true',
    }));
  });
}

/** True when the probe editor <input data-editing-cell> is present in the DOM. */
async function probeEditorPresent(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const find = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('.pin-probe-table [data-editing-cell]');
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
    return !!find(document);
  });
}

// ── Editable-cell helpers (Plan 51-02, Wave-(a)) — read the open editor + commit readout
//    off the DataTableEditDemo fixture, shadow-piercing for Lit. ─────────────────────────

/**
 * The open editor element ([data-editing-cell]) descriptor — its tag, type, value, and the
 * owning cell's [data-col-index]. Null when no editor is open. Walks open shadow roots (Lit).
 */
// ═══════════════════════════════════════════════════════════════════════════════════════
// SELECT_SEED_KNOWN_FAILING — now EMPTY. It held C-03 (lit) and C-06 (angular), both
// MEASURED red here on 2026-09-16 and green on the other four, and both closed the same
// day at the emitter. Kept as a set so any recurrence has a documented home; do not widen it.
//
// A `<select>` can only hold a value that one of its `<option>` children already carries.
// Lit and Angular both apply an element's OWN bindings before creating that element's
// dynamic children, so `.value` / `[value]` lands on an empty `<select>`, the browser
// rejects it, and `selectedIndex` falls back to 0. The user sees the wrong option and, if
// they accept what is shown, commits a value they never chose.
//
//   lit     — `html\`<select .value=${draft}>${repeat(options, …)}</select>\`` — lit-html
//             builds parts in template-traversal order, so the select's property part
//             commits before its child part populates the options.
//   angular — `<select [value]="draft()">@for (opt of options(); …)` — same parent-before
//             -children ordering within one change-detection pass.
//
// Measured: expected "archived" (statusOptions[1]), received "active" (index 0).
//
// NOTE the coverage trap this replaced. The row-0 seed asserted a few lines above is
// VACUOUS for this defect: row 0's status is 'active', which is ALSO statusOptions[0], so
// the fallback value and the correct value are the same string and the assertion passes
// whether the binding worked or was rejected. Any future case here must seed from a row
// whose value is not option 0.
// ═══════════════════════════════════════════════════════════════════════════════════════
const SELECT_SEED_KNOWN_FAILING: ReadonlySet<string> = new Set([]);

/**
 * The open editor's `selectedIndex`, shadow-pierced like `openEditor`. A `<select>` whose
 * value binding was applied before its options existed reports index 0 with no option
 * genuinely chosen, so index is the assertion that cannot pass by coincidence.
 */
async function selectedOptionIndex(page: Page): Promise<number | null> {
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
    const el = find(document) as HTMLSelectElement | null;
    if (!el || el.tagName.toLowerCase() !== 'select') return null;
    return el.selectedIndex;
  });
}

async function openEditor(
  page: Page,
): Promise<{ tag: string; type: string | null; inputmode: string | null; value: string; checked: boolean; col: string | null } | null> {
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
      inputmode: el.getAttribute('inputmode'),
      value: el.value != null ? String(el.value) : '',
      checked: !!el.checked,
      col: cell ? cell.getAttribute('data-col-index') : null,
    };
  });
}

/** True when the custom #editor stepped-slot control is mounted (req-2). */
async function stepEditorPresent(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const find = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('[data-testid="step-editor"]');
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
    return !!find(document);
  });
}

/** The focused element's tagName (shadow-pierced), to assert the editor is focused. */
async function focusedTag(page: Page): Promise<string | null> {
  return page.evaluate(deepActiveElementProbeInPage, 'tag') as Promise<string | null>;
}

/** The first cell-display cell's text for a given visible column (the model-driven value). */
async function cellDisplayValues(page: Page): Promise<string[]> {
  return page.evaluate(deepQuerySelectorAllTextInPage, '[data-testid="cell-display"]');
}

/** The commit-count readout (number of cell-edit-commit emits). */
async function commitCount(page: Page): Promise<number> {
  const text = await page.evaluate(deepQuerySelectorFirstTextInPage, '[data-testid="commit-count"]');
  return text != null ? Number(text || '0') : -1;
}

/** The number of open built-in editors ([data-editing-cell]) in the grid (shadow-pierced). In
 *  full-row mode every BUILT-IN editable cell of the active row is open at once; the custom
 *  #editor `score` column renders the stepped slot instead (counted separately). */
async function editingCellCount(page: Page): Promise<number> {
  return deepQuerySelectorAllCount(page, '[data-editing-cell]');
}

/** The [data-col-index] of every open built-in editor's owning cell, in DOM order
 *  (shadow-pierced) — to assert editors land on the editable columns and not elsewhere. */
async function editingColIndices(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: Element[] = [];
    const walk = (root: Document | ShadowRoot): void => {
      out.push(...Array.from(root.querySelectorAll('[data-editing-cell]')));
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) walk(sr);
      }
    };
    walk(document);
    return out
      .map((el) => {
        const cell = el.closest('[data-grid-cell]');
        return cell ? cell.getAttribute('data-col-index') : null;
      })
      .filter((c): c is string => c != null);
  });
}

/** The row-commit-count readout (number of row-edit-commit emits, req-6). */
async function rowCommitCount(page: Page): Promise<number> {
  const text = await page.evaluate(deepQuerySelectorFirstTextInPage, '[data-testid="row-commit-count"]');
  return text != null ? Number(text || '0') : -1;
}

/** The row-commit readout ("col=v;col=v" of the changed columns, sorted) for the last
 *  row-edit-commit (req-6). */
async function rowCommitReadout(page: Page): Promise<string> {
  return (await page.evaluate(deepQuerySelectorFirstTextInPage, '[data-testid="row-commit-readout"]')) ?? '';
}

/** The commit-readout ("columnId=newValue" of the last commit). */
async function commitReadout(page: Page): Promise<string> {
  return (await page.evaluate(deepQuerySelectorFirstTextInPage, '[data-testid="commit-readout"]')) ?? '';
}

/** Focus a body cell directly by (row, col) — drives @focusin → activeRow/activeColIndex
 *  sync without relying on per-arrow timing (the editor-block sequencing is deterministic
 *  this way). Walks open shadow roots (Lit). */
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

/** The [data-col-index] of the cell currently flagged aria-invalid="true" (req-5), or null.
 *  Walks open shadow roots (Lit). */
async function ariaInvalidColIndex(page: Page): Promise<string | null> {
  return page.evaluate(deepQuerySelectorFirstAttrInPage, {
    selector: '[data-grid-cell][aria-invalid="true"]',
    attr: 'data-col-index',
  });
}

/** The text in the polite aria-live status region (req-5/D-01), '' when absent/empty. */
async function srLiveText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const find = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('[role="status"][aria-live="polite"].rdt-sr-live');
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
  });
}

/** Focus (row, col) and KEEP it focused until the active cell settles there AND HOLDS across a
 *  stability window. A pending deferred focus-return (the commit/cancel rAF poll from a prior
 *  block — `focusCellWhenReady`) can fire AFTER focus first lands on the target and steal it
 *  back; checking once (the old behavior) could return during that window, so a subsequent F2
 *  lands on the wrong cell. We wait a settle tick AFTER focusing (so a pending steal manifests
 *  and is detected), then require the target to still hold after a second tick before returning
 *  — the deterministic root-cause fix for the editor-open-after-Escape race (51-02/04
 *  focus-settle / `rangeTransition` precedent), NOT a retry-budget bump. */
async function focusBodyCellStable(page: Page, row: number, col: number): Promise<void> {
  // WR-06: drive stabilization off the ACTUAL active-cell coords, not fixed 40ms sleeps. We
  // re-assert focus on the target each poll iteration (so a pending deferred focus-return that
  // steals focus is re-corrected, not just slept-through) and require the target to HOLD across
  // two consecutive reads before resolving. expect.poll's escalating intervals give a
  // deterministic condition (active cell == target, twice running) with a real timeout budget —
  // equivalent-or-stronger than the old retry-and-sleep loop, no flake-masking fixed sleep.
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
          // A pending deferred focus-return stole focus (or it never landed) — re-assert it.
          await focusBodyCell(page, row, col);
        }
        return stableHits;
      },
      { timeout: 5_000, intervals: [40, 40, 40, 60, 100] },
    )
    .toBeGreaterThanOrEqual(2);
}

/** Settle the grid to an idle state, focus (row, col), and press F2 to open its editor. The
 *  editor-open-after-Escape race (the rotating-target flake at the built-in-editors block,
 *  51-04 deferred-items) had THREE deterministic causes, each fixed here so the gate is green
 *  by construction rather than retry-masked:
 *    (1) a prior step's editor must be FULLY unmounted before we steer focus — its async
 *        focus-return rAF (`focusCellWhenReady`) fires on unmount and yanks focus mid-enter;
 *    (2) focus must be STABLE on the target cell before F2 (a pending deferred focus-return
 *        can steal it after it first lands) — `focusBodyCellStable` now holds across a window;
 *    (3) no editor may be open at the instant of F2, else `onGridKeyDown`'s editing-mode
 *        early-return swallows the keypress (the F2 routes to the editor keymap, not the
 *        grid edit-entry seam).
 *  The loop remains as a belt-and-suspenders bound; the deterministic settles mean it
 *  normally enters on the first pass. */
async function enterEditAt(page: Page, row: number, col: number): Promise<void> {
  for (let i = 0; i < 8; i++) {
    // Fast path: already editing this EXACT cell (a prior retry's F2 may have landed late).
    const cur = await openEditor(page);
    if (cur?.col === String(col)) return;
    // (1) Close any editor open at a different cell and wait for it to FULLY unmount, so its
    //     focus-return rAF has fired + stopped before we steer focus.
    if (cur) {
      await page.keyboard.press('Escape');
      await expect.poll(async () => openEditor(page), { timeout: 5_000 }).toBeNull().catch(() => {});
    }
    // (2) Steer focus to the target cell and confirm it HOLDS (no pending focus-return steal).
    await focusBodyCellStable(page, row, col);
    const coords = await activeCellCoords(page);
    if (coords?.row !== String(row) || coords?.col !== String(col)) continue;
    // (3) No editor may be open at the instant of F2 (else onGridKeyDown swallows it).
    if (await openEditor(page)) continue;
    await page.keyboard.press('F2');
    try {
      await expect.poll(async () => (await openEditor(page))?.col, { timeout: 3_000 }).toBe(String(col));
      return;
    } catch {
      // opened at the wrong col / not at all — re-settle and retry.
    }
  }
  // Surface a genuine failure clearly instead of a silent fallthrough past the budget.
  await expect.poll(async () => (await openEditor(page))?.col, { timeout: 3_000 }).toBe(String(col));
}

/** Focus the grid's roving entry cell (data-row=0, data-col-index=0) to begin keyboard nav. */
async function focusEntryCell(page: Page): Promise<void> {
  await focusBodyCell(page, 0, 0);
}

/** The set of `[data-row]:[data-col-index]` for every cell carrying data-in-range="true",
 *  sorted (shadow-pierced) — to assert the selected rectangle's exact boundaries (req-7). */
async function inRangeCells(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: Element[] = [];
    const walk = (root: Document | ShadowRoot): void => {
      out.push(...Array.from(root.querySelectorAll('[data-grid-cell][data-in-range="true"]')));
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) walk(sr);
      }
    };
    walk(document);
    return out
      .map((el) => `${el.getAttribute('data-row')}:${el.getAttribute('data-col-index')}`)
      .sort();
  });
}

/** Scroll the real DataTable's `.rdt-scroll` viewport to `top` (walks open shadow roots). */
async function scrollGridTo(page: Page, top: number): Promise<void> {
  await page.evaluate((y) => {
    const find = (root: Document | ShadowRoot): Element | null => {
      const direct = root.querySelector('.rdt-scroll');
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
    if (el) {
      el.scrollTop = y;
      el.dispatchEvent(new Event('scroll', { bubbles: false }));
    }
  }, top);
}

/** The rendered body rows' [data-index]/[aria-rowindex]/[data-pinned] off the real virtual
 *  table, in DOM order (shadow-pierced) — for the req-9 pin-row survival assertions. */
async function virtualRenderedRows(
  page: Page,
): Promise<{ index: number; ariaRowIndex: number; pinned: boolean }[]> {
  return page.evaluate(() => {
    const out: Element[] = [];
    const walk = (root: Document | ShadowRoot): void => {
      out.push(...Array.from(root.querySelectorAll('tbody.rdt-tbody > tr.rdt-tr[data-index]')));
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) walk(sr);
      }
    };
    walk(document);
    return out.map((tr) => ({
      index: Number(tr.getAttribute('data-index')),
      ariaRowIndex: Number(tr.getAttribute('aria-rowindex')),
      pinned: tr.getAttribute('data-pinned') === 'true',
    }));
  });
}

/** Read the readout testid's trimmed text (shadow-pierced), '' when absent. */
async function readoutText(page: Page, testid: string): Promise<string> {
  return (await page.evaluate(deepQuerySelectorFirstTextInPage, `[data-testid="${testid}"]`)) ?? '';
}

// ════════════════════════════════════════════════════════════════════════════════════
// D-02 PIN-ROW PROBE (51-01) — the editing <tr> stays mounted in-flow out-of-window with
//   monotonic aria-rowindex + invariant total scroll height. The hard cross-target
//   surface, proven ×6 BEFORE Plan 51-04 wires it into the real DataTable windowing.
// ════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-edit [${target}]: D-02 pin-row stays mounted out-of-window; aria monotonic; total height invariant`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTablePinProbe&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();

    const mount = page.getByTestId('rozie-mount');
    const scroll = mount.locator('.pin-probe-scroll');
    await expect(scroll).toBeVisible({ timeout: 15_000 });

    // The full model is 100 rows → windowing renders only a small slice.
    await expect
      .poll(async () => probeRenderedRows(page).then((r) => r.length), { timeout: 15_000 })
      .toBeGreaterThan(0);
    await expect
      .poll(async () => probeRenderedRows(page).then((r) => r.length), { timeout: 15_000 })
      .toBeLessThan(20);

    // Baseline total height with NO editor open (editor-closed state).
    const baselineHeight = await probeScrollHeight(page);
    expect(baselineHeight).not.toBeNull();
    expect(baselineHeight as number).toBeGreaterThan(0);

    // Open an editor on row index 3 (initially IN the natural window at scrollTop=0).
    await mount.getByTestId('begin-edit-btn').click();
    await expect
      .poll(async () => mount.getByTestId('pinned-readout').textContent(), { timeout: 10_000 })
      .toBe('3');
    // The editor element is mounted while the row is in view.
    await expect.poll(async () => probeEditorPresent(page), { timeout: 10_000 }).toBe(true);

    // Now scroll the pinned editing row FAR out of the natural window (row 3 → scroll
    // well past it; ~50 rows * 32px = 1600px is far beyond row 3's ~96px offset).
    await scrollProbeTo(page, 1600);

    // ── D-02 CORE ASSERTION ───────────────────────────────────────────────────────
    // The keyed editing <tr> is STILL in the DOM (the pin kept it mounted out of window).
    await expect.poll(async () => probeEditorPresent(page), { timeout: 10_000 }).toBe(true);
    const rowsScrolledAway = await probeRenderedRows(page);
    const pinnedRow = rowsScrolledAway.find((r) => r.index === 3);
    expect(pinnedRow, 'pinned editing row 3 must remain rendered out-of-window').toBeTruthy();
    expect(pinnedRow?.pinned).toBe(true);

    // aria-rowindex is monotonic with no gap across the rendered rows (the pinned row
    // leads the slice when it sits above the window). aria-rowindex == data-index + 1.
    for (const r of rowsScrolledAway) {
      expect(r.ariaRowIndex).toBe(r.index + 1);
    }
    for (let i = 1; i < rowsScrolledAway.length; i++) {
      expect(
        rowsScrolledAway[i].ariaRowIndex,
        'aria-rowindex must be strictly increasing in DOM order',
      ).toBeGreaterThan(rowsScrolledAway[i - 1].ariaRowIndex);
    }

    // Total scroll height (padTop + Σ rendered tr + padBottom = getTotalSize()) does NOT
    // change between editor-closed and editor-open-scrolled-away — the spacer-subtraction
    // math kept the total exact despite the pinned row living outside its natural spacer.
    const scrolledHeight = await probeScrollHeight(page);
    expect(scrolledHeight).not.toBeNull();
    expect(
      Math.abs((scrolledHeight as number) - (baselineHeight as number)),
      'total scroll height must stay invariant with the pinned row out-of-window',
    ).toBeLessThanOrEqual(1);

    // Committing/cancelling the edit lets the row rejoin normal windowing (unmount when
    // out of view): the editor is gone and no row is flagged pinned.
    await mount.getByTestId('end-edit-btn').click();
    await expect
      .poll(async () => mount.getByTestId('pinned-readout').textContent(), { timeout: 10_000 })
      .toBe('-1');
    await expect.poll(async () => probeEditorPresent(page), { timeout: 10_000 }).toBe(false);
    const rowsAfterCommit = await probeRenderedRows(page);
    expect(rowsAfterCommit.some((r) => r.pinned)).toBe(false);
    // Height is still the exact total after the row rejoined normal windowing.
    const afterHeight = await probeScrollHeight(page);
    expect(Math.abs((afterHeight as number) - (baselineHeight as number))).toBeLessThanOrEqual(1);
  });
}

// ════════════════════════════════════════════════════════════════════════════════════
// CLIPBOARD SPIKE (51-01, RESEARCH A3 / Pitfall 4) — confirm Playwright grants
//   clipboard-read + clipboard-write in the pinned Linux Chromium container under
//   single-worker, so the later clipboard wave (req-8, TSV copy/paste) has a working
//   harness. A TSV string written via navigator.clipboard.writeText must read back
//   identically via readText. The existing data-table specs never exercised clipboard —
//   this is NEW harness territory. If grantPermissions is BLOCKED in the container, the
//   documented page.evaluate clipboard-shim fallback is asserted through instead (the
//   spike records which path won in the SUMMARY).
//
// The spike runs once per target only to confirm the API surface is uniform ×6 — the
// page is irrelevant to the clipboard round-trip, but goto'ing a real cell keeps the
// browser context realistic (a clipboard call from about:blank can behave differently).
// ════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-edit [${target}]: clipboard spike — TSV writeText/readText round-trips in the pinned container`, async ({
    page,
    context,
  }) => {
    // Grant both clipboard permissions on the context (Chromium supports both; the
    // harness is Chromium-pinned). If the container blocks the grant, the catch falls
    // through to the page.evaluate shim path below.
    let grantOk = true;
    try {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    } catch {
      grantOk = false;
    }

    await page.goto(`/?example=DataTablePinProbe&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();

    const tsv = 'a1\tb1\na2\tb2';

    // Primary path: the real async Clipboard API (what req-8 copy/paste will use). A
    // round-trip through writeText → readText proves grantPermissions works in the
    // container under single-worker.
    const realRoundTrip = await page.evaluate(async (text) => {
      try {
        if (!navigator.clipboard || !navigator.clipboard.writeText || !navigator.clipboard.readText) {
          return { ok: false, value: null as string | null };
        }
        await navigator.clipboard.writeText(text);
        const read = await navigator.clipboard.readText();
        return { ok: true, value: read };
      } catch {
        return { ok: false, value: null as string | null };
      }
    }, tsv);

    if (grantOk && realRoundTrip.ok) {
      // grantPermissions path works — the SUMMARY records "grantPermissions works".
      expect(realRoundTrip.value).toBe(tsv);
    } else {
      // FALLBACK (documented shim, Pitfall 4): if the container blocked the grant or the
      // async API threw, prove the page.evaluate clipboard-shim round-trips so the later
      // clipboard wave has a deterministic harness. The shim stubs navigator.clipboard
      // with an in-page buffer so the component code path (writeText/readText) is
      // unchanged; only the backing store is shimmed.
      const shimRoundTrip = await page.evaluate(async (text) => {
        let buffer = '';
        const shim = {
          writeText: async (t: string) => {
            buffer = t;
          },
          readText: async () => buffer,
        };
        // Override only for this assertion (does not persist past the page).
        Object.defineProperty(navigator, 'clipboard', { value: shim, configurable: true });
        await navigator.clipboard.writeText(text);
        return navigator.clipboard.readText();
      }, tsv);
      expect(shimRoundTrip).toBe(tsv);
    }
  });
}

// ════════════════════════════════════════════════════════════════════════════════════
// EDITING REQS 1-9 — REAL assertions ×6 (phase gate, Plan 51-05). These drive the
//   DataTableEdit{,Virtual}Demo fixtures against the Plan-02..04 editing surface (Column
//   `editable`/`editor`/`editorOptions`/`validate`, the DataTable `#editor` slot,
//   `r-model:data` write-back, `cell-edit-commit`/`row-edit-commit`/`range-change`). No
//   fixme stub remains (req-11 acceptance: no permanent fixme by phase end).
// ════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  // req-1/2/3/4 — built-in editors + #editor slot + lifecycle + write-back (Wave-(a),
  // Plan 51-02). Drives DataTableEditDemo. (req-5 validation is a separate assertion below,
  // promoted in Plan 51-02 Task 3.)
  runnerFor(target)(`data-table-edit [${target}]: built-in editors enter/commit/cancel; #editor slot; one cell-edit-commit per commit`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEdit&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('edit-table')).toBeVisible({ timeout: 15_000 });

    // The columns are name(0,text) qty(1,number) status(2,select) active(3,checkbox)
    // score(4,#editor slot). Begin keyboard nav at the entry cell (row 0, col 0).
    // ── req-1: F2 on the editable text cell mounts an <input> with data-editing-cell,
    //    focused, holding the existing value ('Alpha'). ────────────────────────────────
    await enterEditAt(page, 0, 0);
    await expect.poll(async () => (await openEditor(page))?.tag, { timeout: 10_000 }).toBe('input');
    {
      const ed = await openEditor(page);
      expect(ed?.type).toBe('text');
      expect(ed?.value).toBe('Alpha'); // F2 seeds the existing value (D-05).
      expect(ed?.col).toBe('0');
    }
    await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).toBe('input');

    // ── req-3 (Escape revert): Escape closes the editor + reverts; no model write. ─────
    await page.keyboard.press('Escape');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    expect(await commitCount(page)).toBe(0);
    {
      const cells = await cellDisplayValues(page);
      expect(cells[0]).toBe('Alpha'); // unchanged (cancel writes nothing).
    }

    // ── req-1 + req-3 + req-4: F2 → type → Enter commits ONE cell-edit-commit + returns
    //    focus to the cell; the rendered cell updates FROM the model write. ─────────────
    await enterEditAt(page, 0, 0);
    await expect.poll(async () => (await openEditor(page))?.tag, { timeout: 10_000 }).toBe('input');
    // Wait for the component's rAF focus poll to land focus in the editor, then fill the
    // value (Playwright locators pierce open shadow DOM → Lit-safe). fill() focuses +
    // replaces the value + fires the input event the controlled draftValue binds.
    const editor1 = mount.locator('[data-editing-cell]');
    await editor1.fill('Zeta');
    await editor1.press('Enter');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    // Exactly one commit; the rendered cell reflects the MODEL write (req-4).
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(1);
    expect(await commitReadout(page)).toBe('name=Zeta');
    await expect.poll(async () => cellDisplayValues(page).then((c) => c[0]), { timeout: 10_000 }).toBe('Zeta');
    // Focus returned to the cell (data-grid-cell), not stuck in an input.
    await expect.poll(async () => (await activeCellCoords(page))?.col, { timeout: 10_000 }).toBe('0');

    // ── req-1: the select editor enters a native <select> seeded with the cell value. ──
    await enterEditAt(page, 0, 2); // col 2 (status, select)
    await expect.poll(async () => (await openEditor(page))?.tag, { timeout: 10_000 }).toBe('select');
    expect((await openEditor(page))?.value).toBe('active'); // row 0 status seed.
    // Press Escape ON the editor locator (focuses it first → the editor keymap receives it).
    await mount.locator('[data-editing-cell]').press('Escape');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();

    // ── C-03/C-06: the seed above is VACUOUS for the defect it looks like it covers.
    //    Row 0's status is 'active', which is also statusOptions[0]. A <select> handed a
    //    value it cannot match (because its <option> children have not been created yet)
    //    falls back to selectedIndex 0 — which reads back as exactly 'active'. So that
    //    assertion passes identically whether the binding worked or was rejected.
    //
    //    Re-seed from a row whose value is NOT option 0. Row 1 (Beta) is 'archived',
    //    statusOptions[1]. On a target that applies the element's own value binding before
    //    committing its dynamic <option> children, this reads 'active' (index 0), not
    //    'archived'. selectedIndex is asserted too, because a target could in principle
    //    report the right .value with nothing visibly selected. ─────────────────────────
    await enterEditAt(page, 1, 2); // row 1 (Beta, status='archived'), col 2
    await expect.poll(async () => (await openEditor(page))?.tag, { timeout: 10_000 }).toBe('select');
    if (!SELECT_SEED_KNOWN_FAILING.has(target)) {
      expect((await openEditor(page))?.value).toBe('archived');
      expect(await selectedOptionIndex(page)).toBe(1);
    }
    await mount.locator('[data-editing-cell]').press('Escape');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();

    // ── Boolean in-place toggle (design doc 2026-07-05, Change 1): col 3 (active, checkbox)
    //    FLIPS + commits INSTANTLY on Space — NO editor opens, exactly one cell-edit-commit,
    //    and focus stays on the cell. Row 0 active=true → false. This SUPERSEDES the pre-toggle
    //    "checkbox editor opens" vehicle: a built-in editor:'checkbox' cell no longer opens an
    //    editor (matches the canonical data-table-grid-edit boolean-toggle tests). ───────────
    await focusBodyCellStable(page, 0, 3); // col 3 (active, checkbox)
    const beforeToggle = await commitCount(page);
    await page.keyboard.press(' ');
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(beforeToggle + 1);
    expect(await commitReadout(page)).toBe('active=false'); // true → false, exactly one commit
    expect(await openEditor(page)).toBeNull(); // no editor opened
    {
      const coords = await activeCellCoords(page); // focus held on the cell, not an input
      expect(coords?.col).toBe('3');
      expect(coords?.tag).not.toBe('input');
    }

    // ── req-2: the custom #editor stepped slot replaces the built-in editor on `score`,
    //    receives commit (the React render-prop edge), and a step commits one edit. ─────
    await focusBodyCellStable(page, 0, 4); // col 4 (score, custom #editor slot)
    await page.keyboard.press('F2');
    await expect.poll(async () => stepEditorPresent(page), { timeout: 10_000 }).toBe(true);
    // No built-in input is mounted for the custom column.
    expect((await openEditor(page))).toBeNull();
    const beforeStep = await commitCount(page);
    // The stepped control's "+" calls commit(value+1) → one cell-edit-commit; row 0 score 41 → 42.
    await page.getByTestId('step-up').click();
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(beforeStep + 1);
    expect(await commitReadout(page)).toBe('score=42');

    // ── req-3 (Tab advances to the next editable cell): F2 on col 0, edit, Tab commits +
    //    moves the editor to the next editable cell (col 1). ───────────────────────────
    await enterEditAt(page, 0, 0);
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('0');
    const editor2 = mount.locator('[data-editing-cell]');
    await editor2.fill('Omega');
    const beforeTab = await commitCount(page);
    await editor2.press('Tab');
    // Commit fired once and the editor advanced to col 1 (qty, number).
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(beforeTab + 1);
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('1');
    // X-7: the built-in number editor is a text input (a number input dropped the partial '-' /
    // '.' / '1e') with no inputmode (the iOS decimal keypad has no minus key and no "e").
    {
      const ed = await openEditor(page);
      expect(ed?.type).toBe('text');
      expect(ed?.inputmode).toBeNull();
    }
    await mount.locator('[data-editing-cell]').press('Escape');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
  });

  // req-5 — synchronous validation D-01 keep-open + aria-live + aria-invalid (Plan 51-02 Task 3).
  runnerFor(target)(`data-table-edit [${target}]: invalid commit keeps editor open, aria-live announces, no model write`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEdit&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('edit-table')).toBeVisible({ timeout: 15_000 });

    // The qty column (col 1) carries the validator `value >= 0 || 'must be >= 0'`.
    await enterEditAt(page, 0, 1);
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('1');

    // Enter an INVALID value (negative) and commit → D-01: the editor STAYS OPEN, the model
    // is NOT written, zero cell-edit-commit, aria-invalid="true" on the <td>, aria-live announces.
    const editor = mount.locator('[data-editing-cell]');
    await editor.fill('-5');
    await editor.press('Enter');
    // The editor is still open (D-01 keep-open).
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('1');
    // No commit fired → no model write (the qty cell display is replaced by the open editor,
    // so the unchanged-model proof is the zero commit count + unchanged commit readout).
    expect(await commitCount(page)).toBe(0);
    expect(await commitReadout(page)).toBe('');
    // aria-invalid="true" on the editing cell (col 1).
    await expect
      .poll(async () => ariaInvalidColIndex(page), { timeout: 10_000 })
      .toBe('1');
    // The aria-live polite region announces the validator's message.
    await expect.poll(async () => srLiveText(page), { timeout: 10_000 }).toBe('must be >= 0');

    // Fix the value to a valid one → commits normally, clears aria-invalid + aria-live.
    await editor.fill('9');
    await editor.press('Enter');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(1);
    expect(await commitReadout(page)).toBe('qty=9');
    await expect.poll(async () => cellDisplayValues(page).then((c) => c[1]), { timeout: 10_000 }).toBe('9');
    // aria-invalid cleared (no cell flagged) and the aria-live region cleared/removed.
    expect(await ariaInvalidColIndex(page)).toBeNull();
    expect(await srLiveText(page)).toBe('');

    // Escape reverts: open again, enter invalid, Escape → editor closes, value reverts, no commit.
    await enterEditAt(page, 0, 1);
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('1');
    const editor2 = mount.locator('[data-editing-cell]');
    await editor2.fill('-3');
    await editor2.press('Escape');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    expect(await commitCount(page)).toBe(1); // still 1 (Escape wrote nothing).
    expect((await cellDisplayValues(page))[1]).toBe('9'); // reverted to the last committed value.
  });

  // req-6 — full-row edit (Wave-(b), Plan 51-03). Drives DataTableEditDemo.
  // Shift+F2 + the editRow verb enter every editable cell in the active row; one r-model:data
  // write + one row-edit-commit; Escape reverts the row as a unit.
  runnerFor(target)(`data-table-edit [${target}]: Shift+F2 + editRow verb full-row edit; one row-edit-commit; Escape reverts the row`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEdit&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('edit-table')).toBeVisible({ timeout: 15_000 });

    // Columns: name(0,text) qty(1,number) status(2,select) active(3,checkbox) score(4,#editor
    // custom slot). ALL FIVE are editable → full-row edit opens 4 built-in editors + the
    // stepped #editor slot on `score`.

    // ── Shift+F2 puts EVERY editable cell in the active row into edit at once. ────────────
    await focusBodyCellStable(page, 0, 0);
    await page.keyboard.press('Shift+F2');
    // Four built-in editors mount (name/qty/status/active); the score column shows its
    // stepped #editor slot instead (counted separately).
    await expect.poll(async () => editingCellCount(page), { timeout: 10_000 }).toBe(4);
    expect(await stepEditorPresent(page)).toBe(true);
    // The built-in editors land on the editable data columns (cols 0-3), not on any other.
    {
      const cols = (await editingColIndices(page)).sort();
      expect(cols).toEqual(['0', '1', '2', '3']);
    }

    // Edit TWO cells in the row — name (col 0, text) and qty (col 1, number). Each editor
    // writes its OWN rowDraft key (the shared single-cell draftValue is never used in row mode).
    const nameEditor = mount.locator('[data-grid-cell][data-col-index="0"] [data-editing-cell]');
    const qtyEditor = mount.locator('[data-grid-cell][data-col-index="1"] [data-editing-cell]');
    await nameEditor.fill('AlphaEdited');
    await qtyEditor.fill('42');

    // Save the WHOLE row with one Enter (from the qty editor) → EXACTLY ONE row-edit-commit
    // carrying BOTH changed cells; the rendered row updates from the SINGLE model write.
    const beforeRowCommit = await rowCommitCount(page);
    expect(beforeRowCommit).toBe(0);
    await qtyEditor.press('Enter');
    // The row editors are gone (the whole row committed + closed as a unit).
    await expect.poll(async () => editingCellCount(page), { timeout: 10_000 }).toBe(0);
    await expect.poll(async () => stepEditorPresent(page), { timeout: 10_000 }).toBe(false);
    // EXACTLY ONE row-edit-commit (NOT one-per-cell) carrying both changed columns (sorted).
    await expect.poll(async () => rowCommitCount(page), { timeout: 10_000 }).toBe(1);
    expect(await rowCommitReadout(page)).toBe('name=AlphaEdited;qty=42');
    // No per-cell cell-edit-commit fired (the row path is its own single event).
    expect(await commitCount(page)).toBe(0);
    // The rendered row reflects the single model write (req-6): both cells updated.
    await expect
      .poll(async () => cellDisplayValues(page).then((c) => c[0]), { timeout: 10_000 })
      .toBe('AlphaEdited');
    await expect
      .poll(async () => cellDisplayValues(page).then((c) => c[1]), { timeout: 10_000 })
      .toBe('42');

    // ── Escape reverts the WHOLE row as a unit (no model write, no row-edit-commit). ──────
    await focusBodyCellStable(page, 0, 0);
    await page.keyboard.press('Shift+F2');
    await expect.poll(async () => editingCellCount(page), { timeout: 10_000 }).toBe(4);
    // Edit both cells again, then Escape — the drafts are dropped, the row is unchanged.
    await mount.locator('[data-grid-cell][data-col-index="0"] [data-editing-cell]').fill('SHOULD_REVERT');
    await mount.locator('[data-grid-cell][data-col-index="1"] [data-editing-cell]').fill('999');
    await mount.locator('[data-grid-cell][data-col-index="1"] [data-editing-cell]').press('Escape');
    await expect.poll(async () => editingCellCount(page), { timeout: 10_000 }).toBe(0);
    // No NEW row-edit-commit (still 1 from the prior save); the row reverted to its last values.
    expect(await rowCommitCount(page)).toBe(1);
    {
      const cells = await cellDisplayValues(page);
      expect(cells[0]).toBe('AlphaEdited'); // unchanged by the Escape'd row edit.
      expect(cells[1]).toBe('42');
    }

    // ── The editRow $expose verb enters the SAME full-row edit state (row index 1, Beta). ─
    await mount.getByTestId('call-editrow').click();
    // Row 1's four built-in editors + the score step slot open.
    await expect.poll(async () => editingCellCount(page), { timeout: 10_000 }).toBe(4);
    expect(await stepEditorPresent(page)).toBe(true);
    // The open editors sit on row 1 (data-row="1"), proving the verb targeted the right row.
    {
      const onRow1 = await page.evaluate(() => {
        const find = (root: Document | ShadowRoot): Element[] => {
          const out: Element[] = [];
          out.push(...Array.from(root.querySelectorAll('[data-editing-cell]')));
          for (const el of Array.from(root.querySelectorAll('*'))) {
            const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
            if (sr) out.push(...find(sr));
          }
          return out;
        };
        return find(document).every((el) => el.closest('[data-grid-cell]')?.getAttribute('data-row') === '1');
      });
      expect(onRow1).toBe(true);
    }
    // Escape closes the verb-opened row edit without a commit (the verb enters the same state).
    await mount.locator('[data-grid-cell][data-row="1"][data-col-index="0"] [data-editing-cell]').press('Escape');
    await expect.poll(async () => editingCellCount(page), { timeout: 10_000 }).toBe(0);
    expect(await rowCommitCount(page)).toBe(1); // verb-entered row was Escaped → no commit.
  });

  // req-7 — cell-range selection (Wave-(c), Plan 51-04). Index-based, one-way, distinct from
  // the row-selection slice. Drives DataTableEditDemo.
  runnerFor(target)(`data-table-edit [${target}]: Shift+Arrow/Shift+Click rectangular range; getSelectedRange + range-change; distinct from row-selection`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEdit&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('edit-table')).toBeVisible({ timeout: 15_000 });

    // Columns: name(0) qty(1) status(2) active(3) score(4). Settle the active cell at (1,1).
    await focusBodyCellStable(page, 1, 1);

    // ── Shift+ArrowDown then Shift+ArrowRight marks the rectangle anchored at (1,1) →
    //    focus (2,2): the box is rows 1-2 × cols 1-2 (4 cells), each data-in-range="true". ──
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowRight');
    await expect
      .poll(async () => inRangeCells(page), { timeout: 10_000 })
      .toEqual(['1:1', '1:2', '2:1', '2:2']);
    // range-change fired (one emit per extend → 2) with the anchor:focus readout.
    await expect.poll(async () => readoutText(page, 'range-count'), { timeout: 10_000 }).toBe('2');
    expect(await readoutText(page, 'range-readout')).toBe('1,1:2,2');

    // ── B-10 + E-05: the range's ACCESSIBLE surface. Before this, range selection had none:
    //    zero aria-selected on any cell (the only two occurrences were ROW selection on the
    //    <tr>), and rangeSelection.rzts contained zero announce calls — so a screen-reader
    //    user extending a rectangle got silence, then invoked Cut/Delete over a selection
    //    they could not perceive. E-05 is the column-axis half: aria-colcount/aria-colindex
    //    were absent repo-wide (0 occurrences) while the row-axis twin had been complete
    //    since #13, which matters most under column windowing, where the rendered <td>s are
    //    a WINDOW and an AT counting them announces the wrong column number. ──────────────
    {
      const aria = await page.evaluate(() => {
        const findGrid = (root: Document | ShadowRoot): Element | null => {
          const d = root.querySelector('table.rozie-data-table');
          if (d) return d;
          for (const el of Array.from(root.querySelectorAll('*'))) {
            const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
            if (sr) { const i = findGrid(sr); if (i) return i; }
          }
          return null;
        };
        const t = findGrid(document);
        if (!t) return null;
        const sel = Array.from(t.querySelectorAll('[data-grid-cell][aria-selected="true"]'))
          .map((el) => `${el.getAttribute('data-row')}:${el.getAttribute('data-col-index')}`)
          .sort();
        const firstBody = t.querySelector('tbody [data-grid-cell]');
        const firstHead = t.querySelector('thead [data-grid-cell]');
        return {
          colcount: t.getAttribute('aria-colcount'),
          rowcount: t.getAttribute('aria-rowcount'),
          bodyColIndex: firstBody ? firstBody.getAttribute('aria-colindex') : null,
          headColIndex: firstHead ? firstHead.getAttribute('aria-colindex') : null,
          selected: sel,
        };
      });
      expect(aria).not.toBeNull();
      // aria-colcount must be present and consistent with the indices the cells declare.
      expect(Number(aria!.colcount)).toBeGreaterThan(0);
      // 1-BASED, per ARIA — an off-by-one here is the whole point of asserting it.
      expect(aria!.bodyColIndex).toBe('1');
      expect(aria!.headColIndex).toBe('1');
      // Every cell in the rectangle carries aria-selected, and ONLY those cells do.
      expect(aria!.selected).toEqual(['1:1', '1:2', '2:1', '2:2']);
    }
    // The range is announced in its own polite live region (separate from the paste region so
    // a selection move cannot clobber an unheard paste/validation message).
    await expect
      .poll(async () => mount.locator('[data-rdt-range-announce]').textContent(), { timeout: 10_000 })
      .toBe('2 rows by 2 columns selected, 4 cells');

    // getSelectedRange() returns the integer index pairs (no DOM node, no row data).
    await mount.getByTestId('call-getrange').click();
    await expect
      .poll(async () => readoutText(page, 'selected-range-readout'), { timeout: 10_000 })
      .toBe('1,1:2,2');

    // ── Shift+Click extends the range's moving corner to the clicked cell (0,0): the box is
    //    now rows 0-1 × cols 0-1 anchored at (1,1). ────────────────────────────────────────
    await page.evaluate(() => {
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
      const cell = grid?.querySelector('[data-grid-cell][data-row="0"][data-col-index="0"]') as HTMLElement | null;
      if (cell) {
        // Shift+Click: a shift-held mousedown carries shiftKey (a focusin does NOT), riding
        // the @mousedown range-extend seam, then the cell focuses (the follow-up focusin syncs
        // the active cell without collapsing the range).
        cell.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, shiftKey: true }));
        cell.focus();
      }
    });
    await expect
      .poll(async () => inRangeCells(page), { timeout: 10_000 })
      .toEqual(['0:0', '0:1', '1:0', '1:1']);
    expect(await readoutText(page, 'range-readout')).toBe('1,1:0,0');

    // ── Range vs row-selection do NOT corrupt each other: toggling all rows leaves the
    //    range intact; and a plain (non-shift) arrow collapses the range without touching
    //    row selection. ────────────────────────────────────────────────────────────────────
    await mount.getByTestId('call-toggleall').click();
    // The range is unchanged after a row-selection toggle.
    await mount.getByTestId('call-getrange').click();
    await expect
      .poll(async () => readoutText(page, 'selected-range-readout'), { timeout: 10_000 })
      .toBe('1,1:0,0');
    expect(await inRangeCells(page)).toEqual(['0:0', '0:1', '1:0', '1:1']);

    // A plain ArrowDown (no shift) collapses the range (no data-in-range cells remain).
    await focusBodyCellStable(page, 1, 1);
    await page.keyboard.press('ArrowDown');
    await expect.poll(async () => inRangeCells(page), { timeout: 10_000 }).toEqual([]);
  });

  // req-8 — clipboard TSV copy/paste + drag-fill (Wave-(c), Plan 51-04 Task 2). Drives
  // DataTableEditDemo; clipboard permissions granted per the Plan-01-proven approach.
  runnerFor(target)(`data-table-edit [${target}]: Ctrl/Cmd+C/V TSV skip-invalid + N-of-M announce; drag-fill value-copy; paste-as-text`, async ({
    page,
    context,
  }) => {
    // Grant clipboard permissions (the Plan-01-proven grantPermissions path — works in the
    // pinned container under single-worker). Use Control for the keyboard shortcut on Linux.
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`/?example=DataTableEdit&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('edit-table')).toBeVisible({ timeout: 15_000 });

    // Columns: name(0,text) qty(1,number,validate>=0) status(2,select) active(3,checkbox)
    // score(4,#editor). Rows: Alpha/Beta/Gamma/Delta.

    // ── Ctrl/Cmd+C copies a 2×2 range (rows 0-1 × cols 0-1: name+qty of Alpha,Beta) as TSV. ─
    await focusBodyCellStable(page, 0, 0);
    await page.keyboard.press('Shift+ArrowDown'); // → (1,0)
    await page.keyboard.press('Shift+ArrowRight'); // → (1,1): box rows 0-1 × cols 0-1
    await expect
      .poll(async () => inRangeCells(page), { timeout: 10_000 })
      .toEqual(['0:0', '0:1', '1:0', '1:1']);
    await page.keyboard.press('ControlOrMeta+c');
    // The clipboard now holds the 2×2 TSV (Alpha\t3 / Beta\t7).
    await expect
      .poll(async () => page.evaluate(() => navigator.clipboard.readText()), { timeout: 10_000 })
      .toBe('Alpha\t3\nBeta\t7');

    // ── Ctrl/Cmd+V pastes a TSV grid anchored at the active cell under the D-03 skip rule.
    //    Seed a 1×2 TSV "Echo\t-5": col 0 (name, editable) writes; col 1 (qty) fails the
    //    >=0 validator → SKIPPED. Result: 1 of 2 cells pasted, one cell-edit-commit. ────────
    await page.evaluate(() => navigator.clipboard.writeText('Echo\t-5'));
    await focusBodyCellStable(page, 2, 0); // anchor at Gamma's name cell (row 2, col 0)
    const beforePaste = await commitCount(page);
    await page.keyboard.press('ControlOrMeta+v');
    // The name cell committed (Gamma → Echo); the qty cell was skipped (validator).
    // 5 columns per row → row r, col c is cell-display index (r*5 + c). Row 2 col 0 = index 10.
    await expect
      .poll(async () => cellDisplayValues(page).then((c) => c[10]), { timeout: 10_000 })
      .toBe('Echo');
    // Exactly ONE cell-edit-commit fired (the skipped invalid cell emitted nothing).
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(beforePaste + 1);
    // The N-of-M aria-live announce (D-03): 1 of 2 cells pasted.
    await expect
      .poll(async () => (await page.evaluate(deepQuerySelectorFirstTextInPage, '[data-rdt-paste-announce]')) ?? '', { timeout: 10_000 })
      .toBe('1 of 2 cells pasted');

    // ── T-51-01 (BLOCKING-high): pasted TSV is plain string DATA — markup is rendered as
    //    LITERAL TEXT, never parsed into elements / executed. Paste an <img onerror> payload
    //    into the editable name cell and assert the cell's textContent is the literal string
    //    and NO <img> element was created. ──────────────────────────────────────────────────
    const xss = '<img src=x onerror=alert(1)>';
    await page.evaluate((payload) => navigator.clipboard.writeText(payload), xss);
    await focusBodyCellStable(page, 3, 0); // Delta's name cell (row 3, col 0)
    await page.keyboard.press('ControlOrMeta+v');
    await expect
      .poll(async () => cellDisplayValues(page).then((c) => c[15]), { timeout: 10_000 })
      .toBe(xss); // row 3, col 0 = cell-display index 15: literal text, not markup.
    // No <img> element exists anywhere in the grid (shadow-pierced) — the payload was DATA.
    const imgCount = await deepQuerySelectorAllCount(page, 'img');
    expect(imgCount, 'pasted markup must render as text — no <img> element created (T-51-01)').toBe(0);

    // ── Drag-fill (D-04 — VALUE-COPY ONLY, no series detection; B7 — PER-COLUMN copy, no
    //    multi-column clobber): select a 1×2 horizontal SOURCE (row 0, cols 0-1 = Alpha + qty
    //    3), then drag the fill handle DOWN to row 2. Each source column copies its OWN value
    //    down its OWN column — name → Alpha down col 0, qty → 3 down col 1 — never a single
    //    scalar broadcast (which clobbered col 1, the B7 data-loss), never a numeric series. ──
    await focusBodyCellStable(page, 0, 0);
    await page.keyboard.press('Shift+ArrowRight'); // source row 0, cols 0-1 (handle at (0,1))
    await expect
      .poll(async () => inRangeCells(page), { timeout: 10_000 })
      .toEqual(['0:0', '0:1']);
    const anchorName = (await cellDisplayValues(page))[0]; // row 0 name (the col-0 fill source).
    await page.waitForTimeout(150); // let the SOURCE range internally commit (React useState async)
    // pointerdown on the handle (captures the pre-drag source box) + pointermove to cell (2,1)
    // (extends the range via the shadow-pierced cellIndexFromPoint; tracks the gesture's end cell).
    await page.evaluate(() => {
      const findCell = (sel: string): HTMLElement | null => {
        const walk = (root: Document | ShadowRoot): HTMLElement | null => {
          const direct = root.querySelector(sel) as HTMLElement | null;
          if (direct) return direct;
          for (const el of Array.from(root.querySelectorAll('*'))) {
            const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
            if (sr) { const inner = walk(sr); if (inner) return inner; }
          }
          return null;
        };
        return walk(document);
      };
      const handle = findCell('[data-fill-handle]');
      const target = findCell('[data-grid-cell][data-row="2"][data-col-index="1"]');
      if (handle && target) {
        const tr = target.getBoundingClientRect();
        const cx = tr.left + tr.width / 2;
        const cy = tr.top + tr.height / 2;
        const hr = handle.getBoundingClientRect();
        handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: hr.left + hr.width / 2, clientY: hr.top + hr.height / 2 }));
        document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cx, clientY: cy }));
      }
    });
    await page.waitForTimeout(250); // let setRangeFocus + the gesture end cell settle (React)
    await page.evaluate(() => {
      const findCell = (sel: string): HTMLElement | null => {
        const walk = (root: Document | ShadowRoot): HTMLElement | null => {
          const direct = root.querySelector(sel) as HTMLElement | null;
          if (direct) return direct;
          for (const el of Array.from(root.querySelectorAll('*'))) {
            const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
            if (sr) { const inner = walk(sr); if (inner) return inner; }
          }
          return null;
        };
        return walk(document);
      };
      const target = findCell('[data-grid-cell][data-row="2"][data-col-index="1"]');
      if (target) {
        const tr = target.getBoundingClientRect();
        document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: tr.left + tr.width / 2, clientY: tr.top + tr.height / 2 }));
      }
    });
    // col 0 (name): rows 0-2 all equal the source name (value-copy down, NOT a series).
    // Name cells are at indices 0, 5, 10 (col 0 of rows 0,1,2 with 5 columns per row).
    await expect
      .poll(async () => cellDisplayValues(page).then((c) => [c[0], c[5], c[10]]), { timeout: 10_000 })
      .toEqual([anchorName, anchorName, anchorName]);
    // B7: col 1 (qty) ALSO copied its OWN source value (3) down — NOT clobbered by the name
    // broadcast (the pre-fix data loss), NOT incremented into a series. qty cells = 1, 6, 11.
    await expect
      .poll(async () => cellDisplayValues(page).then((c) => [c[1], c[6], c[11]]), { timeout: 10_000 })
      .toEqual(['3', '3', '3']);
  });

  // req-9 — editor + index-based range survive virtualization recycling (Wave-(c), Plan 51-04
  // Task 3). The D-02 pin-row mechanism wired into the real DataTable windowing. Drives
  // DataTableEditVirtualDemo (~2000 rows, virtual, maxHeight 400px).
  runnerFor(target)(`data-table-edit [${target}]: open editor + index-based range survive virtualization recycle`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEditVirtual&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('edit-virtual-table')).toBeVisible({ timeout: 15_000 });

    // The virtual window renders only a small slice of the 2000-row model.
    await expect
      .poll(async () => virtualRenderedRows(page).then((r) => r.length), { timeout: 15_000 })
      .toBeGreaterThan(0);

    // ── Open an editor on a row initially IN the window (row index 3, name col 0). ──────────
    await enterEditAt(page, 3, 0);
    await expect.poll(async () => (await openEditor(page))?.col, { timeout: 10_000 }).toBe('0');
    // Type a value into the editor (controlled draft) so we can prove it persists across scroll.
    const editor = mount.locator('[data-editing-cell]');
    await editor.fill('PinnedEdit');
    await expect.poll(async () => (await openEditor(page))?.value, { timeout: 10_000 }).toBe('PinnedEdit');

    // ── Scroll the editing row FAR out of the window (row 3 → scroll ~30000px down, well past
    //    its ~120px offset). The pinned row must stay mounted (D-02). ─────────────────────────
    await scrollGridTo(page, 30_000);

    // Exactly ONE editor exists throughout (no orphan / duplicate), its value persists, and the
    // pinned <tr> (data-index=3) is rendered + flagged pinned out-of-window.
    await expect.poll(async () => editingCellCount(page), { timeout: 10_000 }).toBe(1);
    await expect.poll(async () => (await openEditor(page))?.value, { timeout: 10_000 }).toBe('PinnedEdit');
    {
      const rows = await virtualRenderedRows(page);
      const pinned = rows.find((r) => r.index === 3);
      expect(pinned, 'the editing row 3 must stay mounted out-of-window (D-02)').toBeTruthy();
      expect(pinned?.pinned).toBe(true);
      // aria-rowindex stays monotonic with no gap across the rendered rows (== data-index + 2, header-inclusive).
      for (const r of rows) expect(r.ariaRowIndex).toBe(r.index + 2);
      for (let i = 1; i < rows.length; i++) {
        expect(rows[i].ariaRowIndex).toBeGreaterThan(rows[i - 1].ariaRowIndex);
      }
    }

    // ── Scroll BACK so the editing row re-enters the natural window. The same single editor is
    //    still open with its value (NOT recycled into another row's data). ────────────────────
    await scrollGridTo(page, 0);
    await expect.poll(async () => editingCellCount(page), { timeout: 10_000 }).toBe(1);
    await expect.poll(async () => (await openEditor(page))?.value, { timeout: 10_000 }).toBe('PinnedEdit');
    {
      // Back in the window, row 3 is no longer a PINNED union entry (it rejoined naturally).
      const rows = await virtualRenderedRows(page);
      const r3 = rows.find((r) => r.index === 3);
      expect(r3, 'row 3 must be present back in the natural window').toBeTruthy();
      expect(r3?.pinned).toBe(false);
    }

    // ── Commit closes the editor; the pinned row rejoins normal windowing (no row flagged
    //    pinned, exactly zero open editors). Re-focus the editor before Enter and retry: after
    //    the scroll-back re-render the editor is a fresh DOM node on the fine-grained targets,
    //    so a one-shot .press() can race the remount (focus lands on a detached node). ─────────
    for (let i = 0; i < 8; i++) {
      const ed = mount.locator('[data-editing-cell]');
      if ((await ed.count()) === 0) break;
      await ed.first().focus();
      await ed.first().press('Enter');
      try {
        await expect.poll(async () => editingCellCount(page), { timeout: 1_500 }).toBe(0);
        break;
      } catch {
        // editor still open (remount race) — re-focus + retry.
      }
    }
    await expect.poll(async () => editingCellCount(page), { timeout: 10_000 }).toBe(0);
    expect((await virtualRenderedRows(page)).some((r) => r.pinned)).toBe(false);
    // The committed value rendered from the single model write (req-4/9).
    await expect
      .poll(async () => readoutText(page, 'commit-readout'), { timeout: 10_000 })
      .toBe('name=PinnedEdit');

    // ── The index-based range reattaches to the CORRECT cells across scroll-out-and-back
    //    (req-9): select a small rectangle, scroll it out and back, assert the range highlight
    //    lands on the same index cells. Re-settle focus + retry the Shift+ArrowDown: a stray
    //    deferred focus-return from the just-committed editor (the commit's rAF focus poll) can
    //    drift the active cell off (2,0) before the keypress on the fine-grained targets. ──────
    for (let i = 0; i < 8; i++) {
      await focusBodyCellStable(page, 2, 0);
      await page.keyboard.press('Shift+ArrowDown'); // box rows 2-3 × col 0
      try {
        await expect.poll(async () => readoutText(page, 'range-readout'), { timeout: 1_500 }).toBe('2,0:3,0');
        break;
      } catch {
        // focus drifted / range not set — clear any partial range and retry from (2,0).
        await page.keyboard.press('ArrowUp');
      }
    }
    await expect
      .poll(async () => readoutText(page, 'range-readout'), { timeout: 10_000 })
      .toBe('2,0:3,0');
    // Scroll the range far out of view, then back.
    await scrollGridTo(page, 30_000);
    await scrollGridTo(page, 0);
    // getSelectedRange still reports the same index pairs (index-based — survives recycling).
    await mount.getByTestId('call-getrange').click();
    await expect
      .poll(async () => readoutText(page, 'selected-range-readout'), { timeout: 10_000 })
      .toBe('2,0:3,0');
    // The highlight reattached to the SAME index cells (rows 2-3, col 0).
    await expect
      .poll(async () => inRangeCells(page), { timeout: 10_000 })
      .toEqual(['2:0', '3:0']);
  });
}

// ════════════════════════════════════════════════════════════════════════════════════
// 1.0 surface freeze §7 — the built-in `editor="date"` kind: a native <input type="date">
// seeded with the ISO cell value; committing writes the ISO YYYY-MM-DD string to the model.
for (const target of TARGETS) {
  runnerFor(target)(`data-table-edit [${target}]: built-in editor="date" opens a date input and commits the ISO string`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableDateEditor&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('date-edit-table')).toBeVisible({ timeout: 15_000 });

    await enterEditAt(page, 0, 1);
    await expect.poll(async () => (await openEditor(page))?.tag, { timeout: 10_000 }).toBe('input');
    {
      const ed = await openEditor(page);
      expect(ed?.type).toBe('date');
      expect(ed?.value).toBe('2024-03-05');
      expect(ed?.col).toBe('1');
    }
    const editor = mount.locator('[data-editing-cell]');
    await editor.fill('2024-04-09');
    await editor.press('Enter');
    await expect.poll(async () => openEditor(page), { timeout: 10_000 }).toBeNull();
    await expect.poll(async () => commitCount(page), { timeout: 10_000 }).toBe(1);
    expect(await commitReadout(page)).toBe('due=2024-04-09');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// G-10 — interactionMode="table": Tab in a drop-in editor wrote the typed text into the NEXT
// column (vue/svelte/angular/lit) or lost it (react/solid), and focus fell to <body>. A
// table-mode cell has no tabindex, so the Tab flush's `cell.focus()` did nothing. Fixture: the
// second table of DataTableEditDemo (`table-mode-table`), drop-ins on two adjacent columns.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-edit [${target}]: G-10 table mode: Tab in a drop-in commits its own column and keeps focus`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEdit&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    const tableT = mount.getByTestId('table-mode-table');
    await expect(tableT.locator('table')).toBeVisible({ timeout: 15_000 });
    const tModel = async () => {
      try {
        return JSON.parse(((await mount.getByTestId('t-model').textContent()) || '').trim());
      } catch {
        return [];
      }
    };
    await mount.getByTestId('t-edit-first').click();
    const first = tableT.locator('input[aria-label="First"]');
    await expect(first).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('x');
    await page.keyboard.press('Tab');
    await expect.poll(async () => (await tModel())[0]?.first, { timeout: 10_000 }).toBe('x');
    expect((await tModel())[0]?.second).toBe('b1');
    await expect.poll(async () => focusedTag(page), { timeout: 10_000 }).not.toBe('body');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Task 9 — edit data integrity, on the `integrity-table` grid of DataTableEditDemo (no getRowId).
// Columns: name(0) address.city(1) status(2, select open/closed; row 0 holds null)
// qty(3, number, validate qty <= maxI, maxI raised 5 → 99 by `i-raise-max`).
//   C-04 — a dotted field writes deep (it wrote a flat 'address.city' key; the cell kept the old value).
//   G-12 — Enter on a select showing its first option (the value is not an option) commits it.
//   S-6  — a validator closing over consumer state sees the current state.
//   G-14 — an external swap: equal records keep the editor open; a removed row closes it unwritten.
// ═══════════════════════════════════════════════════════════════════════════════════════
const iCell = (page: Page, r: number, c: number) =>
  page.getByTestId('rozie-mount').getByTestId('integrity-table').locator(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`);

async function iModel(page: Page): Promise<Array<Record<string, any>>> {
  const raw = ((await page.getByTestId('rozie-mount').getByTestId('i-model').textContent()) || '').trim();
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function openIntegrity(page: Page, target: Target) {
  await page.goto(`/?example=DataTableEdit&target=${target}`);
  const mount = page.getByTestId('rozie-mount');
  await expect(mount.getByTestId('integrity-table').locator('table')).toBeVisible({ timeout: 15_000 });
  return mount;
}

/** Focus a cell of the integrity table and open its built-in editor with F2. */
async function f2At(page: Page, r: number, c: number) {
  await iCell(page, r, c).click();
  await page.keyboard.press('F2');
  await expect(iCell(page, r, c).locator('[data-editing-cell]')).toBeFocused({ timeout: 10_000 });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-edit [${target}]: C-04 a dotted field writes deep`, async ({ page }) => {
    await openIntegrity(page, target);
    await f2At(page, 0, 1);
    await iCell(page, 0, 1).locator('[data-editing-cell]').fill('Bergen');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await iModel(page))[0]?.address?.city, { timeout: 10_000 }).toBe('Bergen');
    const row0 = (await iModel(page))[0];
    expect(Object.keys(row0)).not.toContain('address.city');
    expect(row0.address.zip).toBe('0150');
    await expect(iCell(page, 0, 1)).toHaveText('Bergen');
  });

  runnerFor(target)(`data-table-edit [${target}]: G-12 Enter on a select showing its first option commits it`, async ({ page }) => {
    await openIntegrity(page, target);
    await f2At(page, 0, 2);
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await iModel(page))[0]?.status, { timeout: 10_000 }).toBe('open');
  });

  // C19: the built-in number editor opened on a stored string ('3') and committed untouched keeps
  // the string — no write, no cell-edit-commit.
  runnerFor(target)(`data-table-edit [${target}]: C19 an untouched number-editor commit keeps the stored type`, async ({ page }) => {
    const mount = await openIntegrity(page, target);
    const before = Number(await mount.getByTestId('i-commit-count').textContent());
    await f2At(page, 2, 3);
    await page.keyboard.press('Enter');
    await expect.poll(async () => mount.getByTestId('integrity-table').locator('[data-editing-cell]').count(), { timeout: 10_000 }).toBe(0);
    await settle2(page);
    expect((await iModel(page))[2]?.qty).toBe('3');
    expect(Number(await mount.getByTestId('i-commit-count').textContent())).toBe(before);
  });

  runnerFor(target)(`data-table-edit [${target}]: S-6 a validator sees the consumer state it closes over`, async ({ page }) => {
    const mount = await openIntegrity(page, target);
    await mount.getByTestId('i-raise-max').click();
    await f2At(page, 0, 3);
    await iCell(page, 0, 3).locator('[data-editing-cell]').fill('50');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await iModel(page))[0]?.qty, { timeout: 10_000 }).toBe(50);
  });

  runnerFor(target)(`data-table-edit [${target}]: G-14 a data swap keeps the editor on equal records and closes it on a removed row`, async ({ page }) => {
    const mount = await openIntegrity(page, target);
    await f2At(page, 1, 0);
    const ed = iCell(page, 1, 0).locator('[data-editing-cell]');
    await ed.fill('draft');
    await mount.getByTestId('i-replace-equal').click();
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    await expect(ed).toHaveValue('draft');
    await mount.getByTestId('i-replace-removed').click();
    await expect.poll(async () => mount.getByTestId('integrity-table').locator('[data-editing-cell]').count(), { timeout: 10_000 }).toBe(0);
    const model = await iModel(page);
    expect(model.map((r) => r.name)).toEqual(['i2', 'i3']);
    expect(Number(await mount.getByTestId('i-commit-count').textContent())).toBe(0);
  });
}

// ── Fix round 1 (Task 9 review) ──────────────────────────────────────────────────────────────
// G-14: a Tab-advance opens the next editor in the same handler as the commit's write, before the
// new data comes back; the snapshot must still end up holding the committed record, or an
// equal-content refresh afterwards cancels the draft. A same-length refresh whose edited record
// changed must cancel.
// G-12 (row edit): a select the user did not touch keeps its stored value on a row commit (it
// was rewritten to the first option and reported in row-edit-commit); a bare row commit is a no-op.
async function settle2(page: Page) {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-edit [${target}]: G-14 an equal refresh after a Tab-advance keeps the next editor's draft`, async ({ page }) => {
    const mount = await openIntegrity(page, target);
    await f2At(page, 0, 0);
    await iCell(page, 0, 0).locator('[data-editing-cell]').fill('nn');
    await page.keyboard.press('Tab');
    const next = iCell(page, 0, 1).locator('[data-editing-cell]');
    await expect(next).toBeFocused({ timeout: 10_000 });
    await expect.poll(async () => (await iModel(page))[0]?.name, { timeout: 10_000 }).toBe('nn');
    await next.fill('Paris');
    await mount.getByTestId('i-replace-equal').click();
    await settle2(page);
    await expect(next).toHaveValue('Paris');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await iModel(page))[0]?.address?.city, { timeout: 10_000 }).toBe('Paris');
  });

  runnerFor(target)(`data-table-edit [${target}]: G-14 a same-length refresh that changed the edited record closes the editor unwritten`, async ({ page }) => {
    const mount = await openIntegrity(page, target);
    await f2At(page, 0, 1);
    await iCell(page, 0, 1).locator('[data-editing-cell]').fill('X');
    await mount.getByTestId('i-replace-changed').click();
    await expect.poll(async () => mount.getByTestId('integrity-table').locator('[data-editing-cell]').count(), { timeout: 10_000 }).toBe(0);
    const row0 = (await iModel(page))[0];
    expect(row0.name).toBe('i1!');
    expect(row0.address.city).toBe('Oslo');
    expect(Number(await mount.getByTestId('i-commit-count').textContent())).toBe(0);
  });

  runnerFor(target)(`data-table-edit [${target}]: G-12 a row commit leaves an untouched select alone`, async ({ page }) => {
    const mount = await openIntegrity(page, target);
    await iCell(page, 0, 0).click();
    await page.keyboard.press('Shift+F2');
    const name = iCell(page, 0, 0).locator('[data-editing-cell]');
    await expect(name).toBeFocused({ timeout: 10_000 });
    await name.fill('rr');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await iModel(page))[0]?.name, { timeout: 10_000 }).toBe('rr');
    expect((await iModel(page))[0]?.status).toBeNull();
    await expect(mount.getByTestId('i-row-commit-cols')).toHaveText('name');
  });

  runnerFor(target)(`data-table-edit [${target}]: G-12 a bare row commit writes nothing`, async ({ page }) => {
    const mount = await openIntegrity(page, target);
    const before = await iModel(page);
    await iCell(page, 0, 0).click();
    await page.keyboard.press('Shift+F2');
    await expect(iCell(page, 0, 0).locator('[data-editing-cell]')).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('Enter');
    await expect.poll(async () => mount.getByTestId('integrity-table').locator('[data-editing-cell]').count(), { timeout: 10_000 }).toBe(0);
    await settle2(page);
    expect(Number(await mount.getByTestId('i-row-commit-count').textContent())).toBe(0);
    expect(await iModel(page)).toEqual(before);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Final fix wave — the `echo-table` grid of DataTableEditDemo: one-way `:data`, no getRowId, a
// cell-edit-commit handler that stores a COPY of the rows.
//   A1 — a Tab-advance closed the next editor: the copy was taken for an external swap and the
//        next editor's snapshot still held the pre-commit record.
//   C1 — the validator contract: `true` or nothing accepts, `false` rejects.
// ═══════════════════════════════════════════════════════════════════════════════════════
const jCell = (page: Page, r: number, c: number) =>
  page.getByTestId('rozie-mount').getByTestId('echo-table').locator(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`);

async function jModel(page: Page): Promise<Array<Record<string, any>>> {
  const raw = ((await page.getByTestId('rozie-mount').getByTestId('j-model').textContent()) || '').trim();
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function openEcho(page: Page, target: Target) {
  await page.goto(`/?example=DataTableEdit&target=${target}`);
  const mount = page.getByTestId('rozie-mount');
  await expect(mount.getByTestId('echo-table').locator('table')).toBeVisible({ timeout: 15_000 });
  return mount;
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-edit [${target}]: A1 a Tab-advance survives a parent that echoes a copy without getRowId`, async ({ page }) => {
    const mount = await openEcho(page, target);
    await jCell(page, 0, 0).click();
    await page.keyboard.press('F2');
    const first = jCell(page, 0, 0).locator('[data-editing-cell]');
    await expect(first).toBeFocused({ timeout: 10_000 });
    await first.fill('A!');
    await page.keyboard.press('Tab');
    const next = jCell(page, 0, 1).locator('[data-editing-cell]');
    await expect(next).toBeFocused({ timeout: 10_000 });
    await expect.poll(async () => (await jModel(page))[0]?.a, { timeout: 10_000 }).toBe('A!');
    await settle2(page);
    await settle2(page);
    await expect(next).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('B!');
    await expect(next).toHaveValue('B!');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await jModel(page))[0]?.b, { timeout: 10_000 }).toBe('B!');
    expect(Number(await mount.getByTestId('j-commit-count').textContent())).toBe(2);
  });

  runnerFor(target)(`data-table-edit [${target}]: C1 a validator returning nothing accepts, false rejects`, async ({ page }) => {
    const mount = await openEcho(page, target);
    await jCell(page, 1, 1).click();
    await page.keyboard.press('F2');
    const ed = jCell(page, 1, 1).locator('[data-editing-cell]');
    await expect(ed).toBeFocused({ timeout: 10_000 });
    await ed.fill('no');
    await page.keyboard.press('Enter');
    await settle2(page);
    await expect(ed).toBeFocused();
    await expect(jCell(page, 1, 1)).toHaveAttribute('aria-invalid', 'true');
    expect((await jModel(page))[1]?.b).toBe('b2');
    await ed.fill('ok');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await jModel(page))[1]?.b, { timeout: 10_000 }).toBe('ok');
    expect(Number(await mount.getByTestId('j-commit-count').textContent())).toBe(1);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// data-table 0.11.0 wave (item 2) — the `resort-table` grid of DataTableEditDemo: one-way
// `:data`, no getRowId, a cell-edit-commit handler that saves and refetches the rows SORTED, so
// another record sits at the edited index. The refetch is an external swap, not the echo of the
// table's write: the editor a Tab opened on that row is cancelled, and nothing is written to the
// record that moved there. (A1 above: an echo whose record equals the write keeps it open.)
// ═══════════════════════════════════════════════════════════════════════════════════════
const kCell = (page: Page, r: number, c: number) =>
  page.getByTestId('rozie-mount').getByTestId('resort-table').locator(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`);

async function kModel(page: Page): Promise<Array<Record<string, any>>> {
  const raw = ((await page.getByTestId('rozie-mount').getByTestId('k-model').textContent()) || '').trim();
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-edit [${target}]: a refetch that re-sorts another record under the next editor never writes its draft there`, async ({ page }) => {
    await page.goto(`/?example=DataTableEdit&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('resort-table').locator('table')).toBeVisible({ timeout: 15_000 });
    await kCell(page, 0, 0).click();
    await page.keyboard.press('F2');
    const first = kCell(page, 0, 0).locator('[data-editing-cell]');
    await expect(first).toBeFocused({ timeout: 10_000 });
    await first.fill('z');
    await page.keyboard.press('Tab');
    // The refetch puts a2 at row 0 and the edited record (now a: 'z') at row 1.
    await expect.poll(async () => (await kModel(page)).map((r) => r.a).join(','), { timeout: 10_000 }).toBe('a2,z');
    await settle2(page);
    await settle2(page);
    // An editor the Tab opened BEFORE the refetch arrived holds the draft of the record that moved
    // away: it is closed. (Where the refetch lands first — Solid — the Tab opens the editor on the
    // record now at row 0, holding that record's own value, which is not stale.) Either way no
    // open editor holds a value other than the one of the record its row shows.
    const openEditorIsStale = async () => {
      const ed = mount.getByTestId('resort-table').locator('[data-editing-cell]');
      if ((await ed.count()) === 0) return false;
      const row = Number(await ed.first().locator('xpath=ancestor::*[@data-grid-cell][1]').getAttribute('data-row'));
      return (await ed.first().inputValue()) !== (await kModel(page))[row]?.b;
    };
    await expect.poll(openEditorIsStale, { timeout: 10_000 }).toBe(false);
    // An Enter now (on a stale editor it would commit its draft into the other record) writes nothing.
    await page.keyboard.press('Enter');
    await settle2(page);
    await page.keyboard.press('Escape');
    await settle2(page);
    expect(await kModel(page)).toEqual([
      { a: 'a2', b: 'b2' },
      { a: 'z', b: 'b1' },
    ]);
    expect(Number(await mount.getByTestId('k-commit-count').textContent())).toBe(1);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// 0.11.0 fix round 1. F1 — `identity-table`: the parent replaces only the edited record (the
// others keep their identity) and re-sorts by `b`, so after the Tab wraps to row 1 the record
// the editor opened on moves to row 0. The editor is cancelled or holds its row's own value;
// nothing is written to another record. F2 — `clone-table`: the parent hands back a deep clone
// (nested object + Date) of what the table wrote, same order: the next editor stays open.
// ═══════════════════════════════════════════════════════════════════════════════════════
const tCell = (page: Page, table: string, r: number, c: number) =>
  page.getByTestId('rozie-mount').getByTestId(table).locator(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`);

async function readModel(page: Page, id: string): Promise<Array<Record<string, any>>> {
  const raw = ((await page.getByTestId('rozie-mount').getByTestId(id).textContent()) || '').trim();
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-edit [${target}]: F1 an identity-keeping refetch that re-sorts under the Tab-opened editor writes nothing to the moved record`, async ({ page }) => {
    await page.goto(`/?example=DataTableEdit&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    const table = mount.getByTestId('identity-table');
    await expect(table.locator('table')).toBeVisible({ timeout: 15_000 });
    await tCell(page, 'identity-table', 0, 1).click();
    await page.keyboard.press('F2');
    const first = tCell(page, 'identity-table', 0, 1).locator('[data-editing-cell]');
    await expect(first).toBeFocused({ timeout: 10_000 });
    await first.fill('z');
    await page.keyboard.press('Tab');
    await expect.poll(async () => (await readModel(page, 'l-model')).map((r) => r.a).join(','), { timeout: 10_000 }).toBe('a2,a1');
    await settle2(page);
    await settle2(page);
    const openEditorIsStale = async () => {
      const ed = table.locator('[data-editing-cell]');
      if ((await ed.count()) === 0) return false;
      const row = Number(await ed.first().locator('xpath=ancestor::*[@data-grid-cell][1]').getAttribute('data-row'));
      return (await ed.first().inputValue()) !== (await readModel(page, 'l-model'))[row]?.b;
    };
    await expect.poll(openEditorIsStale, { timeout: 10_000 }).toBe(false);
    await page.keyboard.press('Enter');
    await settle2(page);
    await page.keyboard.press('Escape');
    await settle2(page);
    expect(await readModel(page, 'l-model')).toEqual([
      { a: 'a2', b: 'b2' },
      { a: 'a1', b: 'z' },
    ]);
    expect(Number(await mount.getByTestId('l-commit-count').textContent())).toBe(1);
  });

  runnerFor(target)(`data-table-edit [${target}]: F2 a deep-clone refetch of what the table wrote keeps the next editor open`, async ({ page }) => {
    await page.goto(`/?example=DataTableEdit&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('clone-table').locator('table')).toBeVisible({ timeout: 15_000 });
    await tCell(page, 'clone-table', 0, 0).click();
    await page.keyboard.press('F2');
    const first = tCell(page, 'clone-table', 0, 0).locator('[data-editing-cell]');
    await expect(first).toBeFocused({ timeout: 10_000 });
    await first.fill('z');
    await page.keyboard.press('Tab');
    await expect.poll(async () => (await readModel(page, 'm-model'))[0]?.a, { timeout: 10_000 }).toBe('z');
    await settle2(page);
    await settle2(page);
    const next = tCell(page, 'clone-table', 0, 1).locator('[data-editing-cell]');
    await expect(next).toBeFocused({ timeout: 10_000 });
    await expect(next).toHaveValue('b1');
    await next.fill('q');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await readModel(page, 'm-model'))[0]?.b, { timeout: 10_000 }).toBe('q');
    expect(await readModel(page, 'm-model')).toEqual([
      { a: 'z', b: 'q', meta: { n: 1, tags: ['x'] }, when: '2026-01-02T00:00:00.000Z' },
      { a: 'a2', b: 'b2', meta: { n: 2, tags: ['y'] }, when: '2026-01-03T00:00:00.000Z' },
    ]);
    expect(Number(await mount.getByTestId('m-commit-count').textContent())).toBe(2);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Final fix wave A4 (owner decision OD-1): a select whose stored value is not among its options
// shows the first option, and writes it ONLY on an explicit Enter. Leaving by Tab, blur or a
// click elsewhere writes nothing and fires no commit event — single-cell and row edit.
// integrity-table row 0 holds status null; column 2 is the select.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-edit [${target}]: OD-1 Tab off an untouched select writes nothing`, async ({ page }) => {
    const mount = await openIntegrity(page, target);
    await f2At(page, 0, 2);
    await page.keyboard.press('Tab');
    await expect(iCell(page, 0, 3).locator('[data-editing-cell]')).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('Escape');
    await settle2(page);
    expect((await iModel(page))[0]?.status).toBeNull();
    expect(Number(await mount.getByTestId('i-commit-count').textContent())).toBe(0);
  });

  runnerFor(target)(`data-table-edit [${target}]: OD-1 a click away from an untouched select writes nothing`, async ({ page }) => {
    const mount = await openIntegrity(page, target);
    await f2At(page, 0, 2);
    await iCell(page, 1, 0).click();
    await expect.poll(async () => mount.getByTestId('integrity-table').locator('[data-editing-cell]').count(), { timeout: 10_000 }).toBe(0);
    await settle2(page);
    expect((await iModel(page))[0]?.status).toBeNull();
    expect(Number(await mount.getByTestId('i-commit-count').textContent())).toBe(0);
  });

  runnerFor(target)(`data-table-edit [${target}]: OD-1 row edit: Enter in the untouched select writes its first option`, async ({ page }) => {
    const mount = await openIntegrity(page, target);
    await iCell(page, 0, 2).click();
    await page.keyboard.press('Shift+F2');
    const sel = iCell(page, 0, 2).locator('[data-editing-cell]');
    await expect.poll(async () => mount.getByTestId('integrity-table').locator('[data-editing-cell]').count(), { timeout: 10_000 }).toBeGreaterThan(1);
    await sel.focus();
    await expect(sel).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await iModel(page))[0]?.status, { timeout: 10_000 }).toBe('open');
    await expect(mount.getByTestId('i-row-commit-cols')).toHaveText('status');
  });
}
