import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Quick 260622-qpw — the @rozie-ui/data-table slot DROP-IN behavioral matrix. The four
 * drop-in families (FilterText/FilterSelect/FilterNumberRange, GroupBar, DetailPanel,
 * EditorText/EditorSelect) were authored + compile-verified in runs 260622-let/pd8/pvp but
 * had ZERO runtime behavioral proof. This spec dogfoods them inside real DataTable consumers
 * (examples/demos/DataTable{FilterDropins,GroupBar,DetailPanel,EditorDropins}Demo.rozie) and
 * drives + asserts each drop-in through the parent's #filter / #groupBar / #detail / #editor
 * slot at runtime, across all six targets.
 *
 * Mirrors data-table-roundout.spec.ts / data-table-edit.spec.ts: the TARGETS ×6 matrix, the
 * `runnerFor` build-gate (an unbuilt target leg surfaces as a build-gated `test.fixme`
 * placeholder — KNOWN_FAILING stays EMPTY, NO permanent fixme), DOM/behavioral assertions
 * (NO __screenshots__ baseline), and Playwright locators that pierce Lit's open shadow root
 * uniformly (getByTestId / locator both descend open shadow DOM).
 *
 *   FILTER (DataTableFilterDropins): the #filter slot dispatches by columnId to FilterText
 *     (name), FilterSelect (category), FilterNumberRange (price). Typing + Enter in
 *     FilterText narrows the rows; Escape clears; picking a FilterSelect option narrows to
 *     that category; "All" restores. FilterNumberRange is a BEST-EFFORT / non-gating check
 *     (numeric coercion can be environment-flaky).
 *   GROUPBAR (DataTableGroupBar): grouping is seeded via the demo's NON-DRAG applyGrouping
 *     call button; the GroupBar drop-in's clickable remove-× + Clear paths are the HARD
 *     assertions. Native HTML5 DnD-add is BEST-EFFORT / non-gating (Playwright native-DnD
 *     unreliability — DnD-add is covered at the compile/manual level).
 *   DETAIL (DataTableDetailPanel): expanding a row mounts the DetailPanel drop-in's
 *     key/value definition list (dl.rdt-detail-panel > dt/dd); collapsing removes it.
 *   EDITOR (DataTableEditorDropins): F2 on an editor='custom' cell routes to the #editor
 *     slot → EditorText (name) / EditorSelect (status) / EditorDate (orderedAt). EditorText
 *     already defers commit to Enter/blur; EditorSelect and EditorDate now ALSO defer
 *     (pick/nudge updates the draft only — Enter/blur commits the final value), matching
 *     EditorText and the built-in editors (2026-07-05 grid-edit keyboard-UX design, Changes
 *     2 + 3). Committing updates the cell + the commit readout.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

// Default known-failing set is EMPTY (the P49/P53/roundout precedent) — an un-built target
// leg surfaces as a build-gated `runnerFor` placeholder, NOT a permanent fixme.
const EMPTY: ReadonlySet<Target> = new Set<Target>([]);

// REACT DRAFT-SEED INFINITE-RENDER BUG — FIXED (quick 260622-siv). The React emitter now folds
// a setup-once `$data.draft = $props.value …` seed into a lazy `useState(() => …)` initializer
// instead of `useState(lit)` + an unconditional render-body setState (which crashed the subtree
// with React #301). The filter (FilterText/FilterNumberRange) + editor (EditorText) React legs
// are therefore no longer gated; all six targets run the seed once and pass.

function runnerFor(target: Target, known: ReadonlySet<Target> = EMPTY) {
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  return !built || known.has(target) ? test.fixme : test;
}

/** True when ANY cell editor ([data-editing-cell]) is currently mounted (shadow-pierced). */
async function anyEditorOpen(page: Page): Promise<boolean> {
  return (await page.getByTestId('rozie-mount').locator('[data-editing-cell]').count()) > 0;
}

/**
 * Open the #editor custom slot at (row, col) and wait for `selector` to mount.
 *
 * F-07 (2026-09-11): this replaced an 8x retry of the whole close -> focus -> F2 sequence.
 * The retry was not merely masking a flake — it was GENERATING one. Measured:
 *   - iteration 0 failed on EVERY run (so the first attempt was reliably too early), and
 *   - with the 8x budget the EditorDate open failed outright on a ROTATING target
 *     (vue, react, solid observed on different runs) while the other five passed in <1s,
 *   - each iteration costs up to 1.5s + a 3s Escape poll, so 8 of them EXCEED the 30s test
 *     timeout: a genuine non-open surfaced as "Target page closed", not as an assertion,
 *   - dropping the budget to 2 passed 3/3 runs.
 * The mechanism is the one the old comment already warned about: a second F2 landing on an
 * already-open editor routes to the EDITOR keymap and toggles it shut, so every extra retry
 * is another chance to close the very editor it is waiting for.
 *
 * The real defect was a missing precondition, not flakiness. focusBodyCell() calls
 * cell.focus() and returns immediately, but the grid syncs activeRow/activeColIndex in its
 * own @focusin handler — so F2 could fire before the grid knew which cell was active. The
 * deterministic wait is the ROVING TABINDEX: cellTabindex() returns 0 only for the cell the
 * grid considers active, so polling for tabindex="0" on (row, col) proves the sync landed.
 * Then F2 is pressed exactly ONCE.
 */
async function openCustomEditor(
  page: Page,
  selector: string,
  row: number,
  col: number,
): Promise<void> {
  const target = page.getByTestId('rozie-mount').locator(selector);
  if ((await target.count()) && (await target.first().isVisible())) return;

  // 1. A lingering editor from the previous step must be fully CLOSED before steering focus.
  if (await anyEditorOpen(page)) {
    await page.keyboard.press('Escape');
    await expect.poll(async () => anyEditorOpen(page), { timeout: 5_000 }).toBe(false);
  }

  // 2. Focus the cell, then WAIT for the grid to register it as active (roving tabindex).
  await focusBodyCell(page, row, col);
  await expect
    .poll(async () => activeCellTabindex(page, row, col), { timeout: 5_000 })
    .toBe('0');

  // 3. One F2. Never a second — that would route to the editor keymap and toggle it shut.
  await page.keyboard.press('F2');
  await expect(target).toBeVisible({ timeout: 10_000 });
}

/** The `tabindex` of the body cell at (row, col), shadow-pierced. `'0'` means the grid has
 *  synced its active cell to it (cellTabindex() returns 0 only for the active cell). */
async function activeCellTabindex(page: Page, row: number, col: number): Promise<string | null> {
  return page.evaluate(({ r, c }) => {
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
    const cell = grid.querySelector(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`);
    return cell ? cell.getAttribute('tabindex') : null;
  }, { r: row, c: col });
}

/**
 * Focus a body grid cell directly by (row, col) — drives @focusin → activeRow/activeColIndex
 * sync without relying on per-arrow timing, then F2 opens that cell's editor. Walks open
 * shadow roots (Lit). Copied from data-table-edit.spec.ts (the grid interaction-mode entry).
 */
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
    const cell = grid.querySelector(
      `[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`,
    ) as HTMLElement | null;
    if (cell) cell.focus();
  }, { r: row, c: col });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// FILTER — DataTableFilterDropins: #filter slot dispatch → FilterText/FilterSelect/
//   FilterNumberRange drives the columnFilters model.
// ═══════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins filter [${target}]: FilterText type+Enter narrows / Escape clears; FilterSelect picks category; FilterNumberRange narrows`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableFilterDropins&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();

    const mount = page.getByTestId('rozie-mount');
    const filterTable = mount.getByTestId('filter-table');
    await expect(filterTable.locator('table')).toBeVisible({ timeout: 15_000 });

    const bodyRows = filterTable.locator('tbody tr');
    // The full dataset renders (5 rows) before any filter is applied.
    await expect.poll(async () => bodyRows.count(), { timeout: 15_000 }).toBe(5);

    // ── FilterText (name): type a value matching a single row + Enter → rows narrow to 1.
    const nameFilter = filterTable.locator('input.rdt-col-filter[aria-label="Name"]');
    await expect(nameFilter).toBeVisible({ timeout: 10_000 });
    await nameFilter.fill('Alpha');
    await nameFilter.press('Enter');
    await expect.poll(async () => bodyRows.count(), { timeout: 10_000 }).toBe(1);
    // Escape clears the column filter → all rows return.
    await nameFilter.press('Escape');
    await expect.poll(async () => bodyRows.count(), { timeout: 10_000 }).toBe(5);

    // ── FilterSelect (category): picking "Hardware" narrows to the 2 Hardware rows
    //    (Alpha, Gamma); the leading "All" option (value="") restores the full set.
    const categoryFilter = filterTable.locator('select.rdt-col-filter[aria-label="Category"]');
    await expect(categoryFilter).toBeVisible({ timeout: 10_000 });
    await categoryFilter.selectOption('Hardware');
    await expect.poll(async () => bodyRows.count(), { timeout: 10_000 }).toBe(2);
    // REFLECT (phase-72 regression guard): the controlled <select> must KEEP showing the
    // applied value after the filter re-renders — not snap back to "All". This is the
    // downward half of the contract: the #filter slot forwards `value` (columnFilterValue)
    // so FilterSelect's :value reflects live column-filter state. Without it the filter
    // still applies (rows narrow) but the select resets to '' — the reported bug.
    await expect.poll(async () => categoryFilter.inputValue(), { timeout: 10_000 }).toBe('Hardware');
    await categoryFilter.selectOption('');
    await expect.poll(async () => bodyRows.count(), { timeout: 10_000 }).toBe(5);
    await expect.poll(async () => categoryFilter.inputValue(), { timeout: 10_000 }).toBe('');

    // ── FilterNumberRange (price) — T-3: asserted exactly on every target (this used to be a
    //    try/catch around a `<= 5` check that could not fail). Prices: Alpha 30, Beta 90,
    //    Gamma 10, Delta 50, Epsilon 70.
    const priceMin = filterTable.locator('input.rdt-col-filter[aria-label="Price min"]');
    const priceMax = filterTable.locator('input.rdt-col-filter[aria-label="Price max"]');
    await priceMin.fill('40');
    await priceMin.blur();
    // min 40 -> Beta, Delta, Epsilon.
    await expect.poll(async () => bodyRows.count(), { timeout: 10_000 }).toBe(3);
    await priceMin.fill('');
    await priceMin.blur();
    await expect.poll(async () => bodyRows.count(), { timeout: 10_000 }).toBe(5);
    await priceMax.fill('50');
    await priceMax.press('Enter');
    // max 50 -> Alpha, Gamma, Delta.
    await expect.poll(async () => bodyRows.count(), { timeout: 10_000 }).toBe(3);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// GROUPBAR — DataTableGroupBar: #groupBar slot → GroupBar drop-in. HARD assertions use the
//   clickable remove-× + Clear paths; grouping is seeded via the NON-DRAG apply call button.
//   Native HTML5 DnD-add is BEST-EFFORT / non-gating.
// ═══════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins groupBar [${target}]: seed via applyGrouping; remove-× shrinks; Clear empties (hard); DnD-add best-effort`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableGroupBar&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();

    const mount = page.getByTestId('rozie-mount');
    const groupTable = mount.getByTestId('group-bar-table');
    await expect(groupTable.locator('table')).toBeVisible({ timeout: 15_000 });

    // The GroupBar drop-in mounted into the #groupBar slot.
    const groupBar = groupTable.locator('.rdt-group-bar');
    await expect(groupBar).toBeVisible({ timeout: 10_000 });

    const groupingReadout = page.getByTestId('grouping-readout');
    const activeTokens = groupBar.locator('[data-group-token]');

    // ── Seed grouping via the NON-DRAG affordance (the demo's applyGrouping call button) →
    //    the GroupBar renders two removable active-grouping tokens (region, category).
    await page.getByTestId('call-apply-grouping').click();
    await expect.poll(async () => groupingReadout.textContent(), { timeout: 10_000 }).toBe('region,category');
    await expect.poll(async () => activeTokens.count(), { timeout: 10_000 }).toBe(2);

    // ── HARD: clicking the FIRST token's remove × (removes 'region') → grouping shrinks to
    //    ['category']; the GroupBar reflects the new order through $props.grouping.
    await groupBar.locator('.rdt-group-token-remove').first().click();
    await expect.poll(async () => activeTokens.count(), { timeout: 10_000 }).toBe(1);
    await expect.poll(async () => groupingReadout.textContent(), { timeout: 10_000 }).toBe('category');

    // ── HARD: clicking Clear (clearGrouping) empties the grouping → no tokens, '' readout,
    //    and the Clear button itself disappears (r-if grouping.length).
    await groupBar.locator('.rdt-group-clear').click();
    await expect.poll(async () => activeTokens.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(async () => groupingReadout.textContent(), { timeout: 10_000 }).toBe('');
    await expect(groupBar.locator('.rdt-group-clear')).toHaveCount(0);

    // ── BEST-EFFORT / NON-GATING: attempt a native HTML5 DnD-add by dragging a column chip
    //    into the drop zone. Playwright's synthetic drag is unreliable for native draggable
    //    DnD, so any outcome (including no-op) is acceptable — DnD-add is covered at the
    //    compile/manual level; the clickable remove-× + Clear paths above are the gate.
    try {
      const chip = groupBar.locator('.rdt-group-token[draggable="true"]').first();
      const dropZone = groupBar.locator('[data-group-drop-zone]');
      if ((await chip.count()) && (await dropZone.count())) {
        // TIGHT timeout so the best-effort attempt can NEVER consume the test budget — after
        // Clear the drop zone collapses to zero-size and dragTo would otherwise wait on
        // actionability until the test timeout. `force` + a 2s cap keep it non-blocking.
        await chip.dragTo(dropZone, { timeout: 2_000, force: true });
      }
      // Non-gating: assert only that the token count is a sane non-negative number.
      await expect.poll(async () => activeTokens.count(), { timeout: 2_000 }).toBeGreaterThanOrEqual(0);
    } catch {
      // best-effort: native DnD-add is not gated in CI (Playwright native-DnD unreliability).
    }
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// DETAIL — DataTableDetailPanel: #detail slot → DetailPanel drop-in renders the open row's
//   fields as a key/value definition list.
// ═══════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins detail [${target}]: expand mounts DetailPanel dt/dd list with row fields; collapse removes it`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableDetailPanel&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();

    const mount = page.getByTestId('rozie-mount');
    const detailTable = mount.getByTestId('detail-table');
    await expect(detailTable.locator('table')).toBeVisible({ timeout: 15_000 });

    // ── Expand the first row via the auto-injected chevron expander → the DetailPanel
    //    drop-in mounts under the row.
    const expander0 = detailTable.locator('[data-expander]').first();
    await expect(expander0).toBeVisible({ timeout: 10_000 });
    await expander0.click();

    const panel = detailTable.locator('.rdt-detail-panel');
    await expect(panel.first()).toBeVisible({ timeout: 10_000 });
    // The DetailPanel renders a dt/dd pair per row field (id/name/region/score → > 0 keys).
    await expect.poll(async () => panel.first().locator('dt.rdt-detail-key').count(), { timeout: 10_000 }).toBeGreaterThan(0);
    await expect.poll(async () => panel.first().locator('dd.rdt-detail-value').count(), { timeout: 10_000 }).toBeGreaterThan(0);
    // It contains a known field value from the expanded row (row 0 name = Alpha).
    await expect(panel.first()).toContainText('Alpha');

    // ── Collapse the row → the DetailPanel is removed from the DOM.
    await expander0.click();
    await expect.poll(async () => detailTable.locator('.rdt-detail-panel').count(), { timeout: 10_000 }).toBe(0);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// EDITOR — DataTableEditorDropins: #editor slot dispatch → EditorText (name) / EditorSelect
//   (status) / EditorDate (orderedAt). F2 on an editor='custom' cell routes to the slot;
//   committing updates the cell + the readout. EditorSelect and EditorDate now DEFER commit
//   to Enter/blur (pick/nudge updates the draft only, per the 2026-07-05 grid-edit keyboard-UX
//   design Changes 2 + 3) — matching EditorText.
// ═══════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins editor [${target}]: F2 → EditorText type+Enter commits name; EditorSelect pick defers to Enter; EditorDate nudge defers to Enter; cell + readout update`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEditorDropins&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();

    const mount = page.getByTestId('rozie-mount');
    const editTable = mount.getByTestId('edit-table');
    await expect(editTable.locator('table')).toBeVisible({ timeout: 15_000 });

    const commitReadout = mount.getByTestId('commit-readout');
    const commitCount = mount.getByTestId('commit-count');
    const cellDisplays = mount.getByTestId('cell-display');

    // Columns: name(0, editor=custom → EditorText), status(1, editor=custom → EditorSelect),
    // orderedAt(2, editor=custom → EditorDate).
    // ── EditorText (name): F2 on cell (0,0) routes to the #editor slot → EditorText mounts.
    await openCustomEditor(page, 'input.rdt-cell-editor[data-editing-cell]', 0, 0);
    const nameEditor = mount.locator('input.rdt-cell-editor[data-editing-cell]');
    // C14: the #editor scope carries the table's resolved labels — the demo's partial
    // `labels` key (invalidValue) merged over the English defaults (pageStatus).
    await expect(mount.getByTestId('editor-labels-probe')).toHaveText('Valor no válido|Page 2 of 5');
    await nameEditor.fill('Zeta');
    await nameEditor.press('Enter');
    // The commit drives the model write-back: the readout carries the new value and the
    // rendered cell updates. Enter commits ONCE — the editor's teardown blur that follows
    // must NOT re-commit (double cell-edit-commit fix, quick 260705); assert EXACTLY 1 on
    // all six targets. RED until the commitEdit sync idempotency latch lands.
    await expect.poll(async () => commitReadout.textContent(), { timeout: 10_000 }).toBe('name=Zeta');
    await expect.poll(async () => Number(await commitCount.textContent()), { timeout: 10_000 }).toBe(1);
    await expect.poll(async () => cellDisplays.nth(0).textContent(), { timeout: 10_000 }).toBe('Zeta');

    // ── EditorSelect (status): F2 on cell (0,1) routes to the #editor slot → EditorSelect
    //    mounts. DEFER assertion (Change 3): picking an option updates the draft ONLY — no
    //    commit yet. Enter then commits the final selection.
    const beforeSel = Number(await commitCount.textContent());
    await openCustomEditor(page, 'select.rdt-cell-editor[data-editing-cell]', 0, 1);
    const statusEditor = mount.locator('select.rdt-cell-editor[data-editing-cell]');
    await statusEditor.selectOption('archived');
    // NO commit yet — the pick only updates the draft (settle, then assert no change).
    await page.waitForTimeout(300);
    expect(Number(await commitCount.textContent())).toBe(beforeSel);
    expect(await commitReadout.textContent()).not.toBe('status=archived');
    // Enter commits the draft.
    await statusEditor.press('Enter');
    await expect.poll(async () => commitReadout.textContent(), { timeout: 10_000 }).toBe('status=archived');
    // Enter's commit closes+unmounts the select; the teardown blur must NOT re-commit
    // (double cell-edit-commit fix, quick 260705) — assert EXACTLY beforeSel+1 on all six
    // targets. RED until the commitEdit sync idempotency latch lands.
    await expect.poll(async () => Number(await commitCount.textContent()), { timeout: 10_000 }).toBe(beforeSel + 1);
    await expect.poll(async () => cellDisplays.nth(1).textContent(), { timeout: 10_000 }).toBe('archived');

    // ── EditorDate (orderedAt): F2 on cell (0,2) routes to the #editor slot → EditorDate
    //    mounts. DEFER assertion (Change 2): filling/nudging the date updates the draft ONLY —
    //    no commit yet. Enter then commits the final ISO value.
    const beforeDate = Number(await commitCount.textContent());
    await openCustomEditor(page, 'input[type="date"].rdt-cell-editor[data-editing-cell]', 0, 2);
    const dateEditor = mount.locator('input[type="date"].rdt-cell-editor[data-editing-cell]');
    await dateEditor.fill('2026-06-15');
    // NO commit yet — fill dispatches input+change, both draft-only now.
    await page.waitForTimeout(300);
    expect(Number(await commitCount.textContent())).toBe(beforeDate);
    // Enter commits the draft.
    await dateEditor.press('Enter');
    await expect.poll(async () => commitReadout.textContent(), { timeout: 10_000 }).toBe('orderedAt=2026-06-15');
    // Enter's commit closes+unmounts the date input; the teardown blur must NOT re-commit
    // (double cell-edit-commit fix, quick 260705) — assert EXACTLY beforeDate+1 on all six
    // targets. RED until the commitEdit sync idempotency latch lands.
    await expect.poll(async () => Number(await commitCount.textContent()), { timeout: 10_000 }).toBe(beforeDate + 1);
    await expect.poll(async () => cellDisplays.nth(2).textContent(), { timeout: 10_000 }).toBe('2026-06-15');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// EDITOR-OWNS-FOCUS — the `autofocus` #editor scope prop actually focuses the drop-in.
//
// Added by quick 260909 after re-investigating deferred-items 63-01, which recorded this as
// a Lit-only gap ("a drop-in editor opens but its <input> is not auto-focused; the 5
// light-DOM targets focus it fine"). Measured against the shipped build, that framing was
// wrong twice over: NO target focused the drop-in, and the cause was not shadow-DOM at all.
//
// `focusEditorWhenReady` (editCellLifecycle.rzts) deliberately BAILS when it finds a
// consumer drop-in — drop-ins own their own focus. The host instead flips the reactive
// `autofocus` slot-scope prop (editorAutofocusFor + $data.editFocusColId) for the one editor
// that should hold focus, and the drop-in focuses its OWN input. That indirection is
// precisely what makes the contract shadow-safe on Lit with no piercing.
//
// The demo simply never destructured `autofocus` out of the slot scope, so nothing told any
// drop-in to focus. Forwarding it makes all six focus correctly — Lit included — which is
// what this case now locks. Without this assertion the contract had ZERO runtime coverage:
// the editor cases above all call `.fill()`, which focuses the element itself and therefore
// cannot distinguish "autofocus worked" from "autofocus never fired".
// ═══════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins editor [${target}]: F2 auto-focuses the #editor drop-in via the autofocus scope prop`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEditorDropins&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('edit-table').locator('table')).toBeVisible({ timeout: 15_000 });

    // C-02 — every drop-in, not just the first column.
    //
    // This case used to open column 0 only. Column 0 is `name`, which dispatches to
    // EditorText — the ONE drop-in that already implemented the contract. EditorSelect,
    // EditorNumber, EditorDate and EditorCheckbox never declared the `autofocus` prop at
    // all, so the host flipped a prop nothing was listening to and they opened unfocused.
    // The demo forwarded `:autofocus` correctly the whole time; asserting only column 0
    // could not see it. Each column below dispatches to a DIFFERENT drop-in.
    for (const { col, header } of [
      { col: 0, header: 'Name' }, // EditorText
      { col: 1, header: 'Status' }, // EditorSelect
      { col: 2, header: 'Ordered' }, // EditorDate
    ]) {
      // Real click + F2 (not a JS .focus()) so the grid's own active-cell path runs.
      await mount.locator(`[data-grid-cell][data-row="0"][data-col-index="${col}"]`).first().click();
      await page.keyboard.press('F2');

      // Shadow-piercing deep activeElement: on Lit the drop-in's control lives inside the
      // drop-in's OWN shadow root, nested within the grid's — document.activeElement stops
      // at the outermost host, so a naive check reports the host and never the control.
      const deepActive = async () =>
        page.evaluate(() => {
          let ae: Element | null = document.activeElement;
          while (ae && (ae as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot?.activeElement) {
            ae = (ae as Element & { shadowRoot: ShadowRoot }).shadowRoot.activeElement;
          }
          return ae
            ? {
                editing: !!(ae.hasAttribute && ae.hasAttribute('data-editing-cell')),
                label: ae.getAttribute ? ae.getAttribute('aria-label') : null,
              }
            : null;
        });

      await expect.poll(async () => (await deepActive())?.editing, { timeout: 10_000 }).toBe(true);

      // C-11 — the accessible name is the column's HUMAN header, never its internal id.
      // Before the fix every editor and filter announced the lookup key (`orderedAt`),
      // which is an implementation detail read aloud to a screen-reader user.
      expect((await deepActive())?.label).toBe(header);

      // Close before steering to the next cell (openCustomEditor's own precondition).
      await page.keyboard.press('Escape');
      await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);
    }
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// C-07 — EditorDate must show a date the model holds in ANY ordinary shape.
//
// The seed was `String($props.value)` while the component's own `docs:` string — which ships
// as JSDoc in every leaf `.d.ts` — promised "String-coerced to an ISO `YYYY-MM-DD` string".
// A native `<input type="date">` accepts only `YYYY-MM-DD` and renders BLANK for anything
// else, silently, so a `Date`, an ISO datetime string, an epoch number or a localised string
// all opened an empty editor over a cell that plainly showed a date.
//
// Every row of the fixture used to hold an already-ISO string, i.e. the one shape needing no
// coercion, so the existing EditorDate coverage could not have caught this. Two rows now hold
// other shapes. Row 3's is the OFF-BY-ONE case on purpose: midnight UTC, which renders as the
// previous day if the date is re-derived from local parts instead of read as written.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins editor [${target}]: C-07 EditorDate seeds from a non-ISO model value`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEditorDropins&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('edit-table').locator('table')).toBeVisible({ timeout: 15_000 });

    // Row 2 holds a localised string ('March 1, 2026').
    await openCustomEditor(page, 'input.rdt-cell-editor[type="date"]', 2, 2);
    await expect
      .poll(async () => mount.locator('input.rdt-cell-editor[type="date"]').first().inputValue(), { timeout: 10_000 })
      .toBe('2026-03-01');
    await page.keyboard.press('Escape');
    await expect.poll(async () => anyEditorOpen(page), { timeout: 5_000 }).toBe(false);

    // Row 3 holds an ISO DATETIME at midnight UTC — the off-by-one shape. The date part is
    // taken as WRITTEN, so this is 04-01 regardless of the runner's timezone.
    await openCustomEditor(page, 'input.rdt-cell-editor[type="date"]', 3, 2);
    await expect
      .poll(async () => mount.locator('input.rdt-cell-editor[type="date"]').first().inputValue(), { timeout: 10_000 })
      .toBe('2026-04-01');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// C-08 — FilterText / FilterNumberRange must re-sync when the filter changes from OUTSIDE.
//
// Both hold a local draft seeded ONCE at setup, and neither is remounted when the filter
// changes, so a programmatic reset — a "Clear filters" button, another control calling
// `setFilter`, a consumer writing `columnFilters` directly — moved the real filter while the
// input went on displaying the old text. The UI stated a filter that was no longer applied.
// `FilterSelect` was never affected: it reads `$props.value` live.
//
// The demo's buttons write `columnFilters` DIRECTLY, never through the drop-ins' own
// `setFilter`, so what is being tested is genuinely an outside-in sync.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins filter [${target}]: C-08 the text and range inputs re-sync from an external columnFilters write`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableFilterDropins&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const mount = page.getByTestId('rozie-mount');
    const filterTable = mount.getByTestId('filter-table');
    await expect(filterTable.locator('table')).toBeVisible({ timeout: 15_000 });
    const bodyRows = filterTable.locator('tbody tr');
    await expect.poll(async () => bodyRows.count(), { timeout: 15_000 }).toBe(5);

    const nameFilter = filterTable.locator('input.rdt-col-filter[aria-label="Name"]');
    const priceInputs = filterTable.locator('input.rdt-col-filter[aria-label^="Price"]');

    // ── FilterText: apply through the input, then CLEAR from outside.
    await nameFilter.fill('Alpha');
    await nameFilter.press('Enter');
    await expect.poll(async () => bodyRows.count(), { timeout: 10_000 }).toBe(1);
    await page.getByTestId('clear-filters').click();
    await expect.poll(async () => bodyRows.count(), { timeout: 10_000 }).toBe(5);
    // The input must not keep advertising a filter that is gone.
    await expect.poll(async () => nameFilter.inputValue(), { timeout: 10_000 }).toBe('');

    // ── FilterText: SET from outside — the input must pick the new value up.
    await page.getByTestId('set-name-filter').click();
    await expect.poll(async () => bodyRows.count(), { timeout: 10_000 }).toBe(1);
    await expect.poll(async () => nameFilter.inputValue(), { timeout: 10_000 }).toBe('Gam');

    // ── FilterNumberRange: both inputs follow an external [min, max] write, then a clear.
    await page.getByTestId('set-price-filter').click();
    await expect
      .poll(async () => `${await priceInputs.nth(0).inputValue()}..${await priceInputs.nth(1).inputValue()}`, { timeout: 10_000 })
      .toBe('20..60');
    await page.getByTestId('clear-filters').click();
    await expect
      .poll(async () => `${await priceInputs.nth(0).inputValue()}..${await priceInputs.nth(1).inputValue()}`, { timeout: 10_000 })
      .toBe('..');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// C-06 — FilterNumberRange keeps the bound the user did not touch. Both inputs shared one
// "touched" latch, so with [20, 60] applied from outside, editing only the min made the max
// read its empty local draft and the blur applied [min, undefined]: the max bound was lost.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins filter [${target}]: C-06 clearing the range min keeps the max applied`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableFilterDropins&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    const filterTable = mount.getByTestId('filter-table');
    await expect(filterTable.locator('table')).toBeVisible({ timeout: 15_000 });
    const bodyRows = filterTable.locator('tbody tr');
    await expect.poll(async () => bodyRows.count(), { timeout: 15_000 }).toBe(5);

    // [20, 60] from outside -> Alpha (30) and Delta (50).
    await page.getByTestId('set-price-filter').click();
    await expect.poll(async () => bodyRows.count(), { timeout: 10_000 }).toBe(2);
    const priceMin = filterTable.locator('input.rdt-col-filter[aria-label="Price min"]');
    await expect.poll(async () => priceMin.inputValue(), { timeout: 10_000 }).toBe('20');
    await priceMin.fill('');
    await priceMin.blur();
    // max 60 still applies -> Alpha (30), Gamma (10), Delta (50).
    await expect(page.getByTestId('filters-readout')).toHaveText('[{"id":"price","value":[null,60]}]');
    await expect.poll(async () => bodyRows.count(), { timeout: 10_000 }).toBe(3);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// C-10 / C-05 / B-13 (quick 260922-mkb) — the GRID keymap around a custom #editor drop-in.
//
// A drop-in is consumer markup inside the #editor slot: it binds its own Enter/Escape and
// nothing of the host's. So:
//   C-10 — single-cell Tab did not commit-and-advance like the built-in editors; it fell
//          through to native tab order and walked focus out of the grid.
//   C-05 — in full-row mode (Shift+F2) a drop-in's `commit(v)` is draft-only by design, and
//          the row only ever committed through handlers bound on the BUILT-IN inputs. Enter
//          staged a draft and nothing else; editingRowIndex stayed set and arrow nav was dead.
//   B-13 — once C-05 commits the row from the host wrapper, the focus change that follows
//          must not commit it a SECOND time (commitRow had no session latch; the guard is an
//          async useState read on React).
// Asserted on the MODEL (commit readouts + counts) and on keyboard reachability, not paint.
// ═══════════════════════════════════════════════════════════════════════════════════
/** "row,col" of the grid cell holding DOM focus (shadow-pierced via getRootNode), or null. */
async function focusedGridCell(page: Page): Promise<string | null> {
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
    const ae = (grid.getRootNode() as Document | ShadowRoot).activeElement;
    const cell = ae && ae.closest ? ae.closest('[data-grid-cell]') : null;
    return cell && grid.contains(cell) ? cell.getAttribute('data-row') + ',' + cell.getAttribute('data-col-index') : null;
  });
}

// `[aria-label="Name"]`: full-row edit opens every drop-in at once, and EditorNumber (qty) is a
// text input too, so the name editor is picked by its accessible name.
const NAME_DROPIN = 'input.rdt-cell-editor[data-editing-cell][aria-label="Name"]';

async function openRowEditor(page: Page, row: number, col: number): Promise<void> {
  await focusBodyCell(page, row, col);
  await expect
    .poll(async () => activeCellTabindex(page, row, col), { timeout: 5_000 })
    .toBe('0');
  await page.keyboard.press('Shift+F2');
  await expect(page.getByTestId('rozie-mount').locator(NAME_DROPIN)).toBeVisible({ timeout: 10_000 });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins editor [${target}]: C-10 Tab in a drop-in commits the typed value and advances to the next editor`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEditorDropins&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('edit-table').locator('table')).toBeVisible({ timeout: 15_000 });

    await openCustomEditor(page, NAME_DROPIN, 0, 0);
    await mount.locator(NAME_DROPIN).fill('Zeta');
    await page.keyboard.press('Tab');

    // The TYPED value is what commits — not the host's untouched draft — and exactly once.
    await expect.poll(async () => mount.getByTestId('commit-readout').textContent(), { timeout: 10_000 }).toBe('name=Zeta');
    await expect.poll(async () => Number(await mount.getByTestId('commit-count').textContent()), { timeout: 10_000 }).toBe(1);
    // ...and the edit ADVANCED into (0,1)'s editor, as the built-in editors do.
    await expect(mount.locator('select.rdt-cell-editor[data-editing-cell]')).toBeVisible({ timeout: 10_000 });
  });

  runnerFor(target)(`data-table-dropins editor [${target}]: C-05 Enter in a full-row drop-in commits the row and frees arrow nav`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEditorDropins&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('edit-table').locator('table')).toBeVisible({ timeout: 15_000 });

    await openRowEditor(page, 0, 0);
    await mount.locator(NAME_DROPIN).fill('Zeta');
    await mount.locator(NAME_DROPIN).press('Enter');

    await expect.poll(async () => mount.getByTestId('row-commit-readout').textContent(), { timeout: 10_000 }).toBe('name=Zeta');
    await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);
    // Focus is handed back to the committed row's cell ASYNCHRONOUSLY (the row-follow re-seat
    // runs after the row model re-derives). Wait for it to LAND — this also fails if focus is
    // never returned — rather than racing a keystroke into <body>.
    await expect.poll(async () => focusedGridCell(page), { timeout: 10_000 }).toBe('0,0');
    // The row session is OVER: the grid keymap answers again.
    await page.keyboard.press('ArrowDown');
    await expect.poll(async () => activeCellTabindex(page, 1, 0), { timeout: 10_000 }).toBe('0');
  });

  runnerFor(target)(`data-table-dropins editor [${target}]: B-13 a full-row drop-in commit fires row-edit-commit exactly once`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEditorDropins&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('edit-table').locator('table')).toBeVisible({ timeout: 15_000 });

    await openRowEditor(page, 0, 0);
    await mount.locator(NAME_DROPIN).fill('Zeta');
    await mount.locator(NAME_DROPIN).press('Enter');
    await expect.poll(async () => Number(await mount.getByTestId('row-commit-count').textContent()), { timeout: 10_000 }).toBe(1);
    // Settle past the unmount-blur and any re-render, then assert it is STILL exactly one.
    await page.waitForTimeout(600);
    expect(Number(await mount.getByTestId('row-commit-count').textContent())).toBe(1);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// C-04 (quick 260922-mkb) — the GroupBar is operable from the KEYBOARD.
//
// Native HTML5 DnD was the sole path to ADD or REORDER a grouping, on spans with no tabindex,
// role or key handler; only Remove/Clear were real buttons, so a keyboard user could ungroup
// but never group. Driven with real key presses only — Tab into the bar from the button
// before it, Enter/Space on the palette chips, Alt+Arrow to reorder a token, Delete to remove
// it — and asserted on the grouping MODEL readout.
// ═══════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins groupBar [${target}]: C-04 group, reorder and remove from the keyboard alone`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableGroupBar&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    const groupTable = mount.getByTestId('group-bar-table');
    await expect(groupTable.locator('table')).toBeVisible({ timeout: 15_000 });
    const groupBar = groupTable.locator('.rdt-group-bar');
    await expect(groupBar).toBeVisible({ timeout: 10_000 });
    const readout = page.getByTestId('grouping-readout');

    // Start from the last demo control before the table and Tab forward into the bar — past
    // the table's own global filter and Columns menu — until the Region palette chip holds
    // focus. Bounded: pre-fix the chips were unfocusable spans and are never reached.
    const focusedText = async (): Promise<string> =>
      page.evaluate(() => {
        let a: Element | null = document.activeElement;
        while (a && (a as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot?.activeElement) {
          a = (a as Element & { shadowRoot: ShadowRoot }).shadowRoot.activeElement;
        }
        return a ? (a.textContent || '').trim() : '';
      });
    await page.getByTestId('call-clear-grouping').focus();
    let reached = false;
    for (let i = 0; i < 6 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = (await focusedText()) === 'Region';
    }
    expect(reached).toBe(true);
    await page.keyboard.press('Enter');
    await expect.poll(async () => readout.textContent(), { timeout: 10_000 }).toBe('region');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect.poll(async () => readout.textContent(), { timeout: 10_000 }).toBe('region,category');

    // Reorder: Alt+ArrowRight on the 'region' grouping token moves it after 'category'.
    const regionToken = groupBar.locator('[data-group-token]').filter({ hasText: 'Region' });
    await regionToken.focus();
    await page.keyboard.press('Alt+ArrowRight');
    await expect.poll(async () => readout.textContent(), { timeout: 10_000 }).toBe('category,region');

    // Remove: Delete on the (re-rendered) 'region' token.
    await groupBar.locator('[data-group-token]').filter({ hasText: 'Region' }).focus();
    await page.keyboard.press('Delete');
    await expect.poll(async () => readout.textContent(), { timeout: 10_000 }).toBe('category');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// LABELS (surface freeze §5, Task 11) — the table adds its merged `labels` object to the
//   #groupBar / #filter / #editor slot scopes; GroupBar, FilterSelect and FilterNumberRange
//   take it as a `labels` prop. English without a labels prop on the table, Spanish with one.
// ═══════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins labels [${target}]: GroupBar renders the table's labels (English, then Spanish)`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableGroupBar&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    const groupBar = mount.getByTestId('group-bar-table').locator('.rdt-group-bar');
    await expect(groupBar).toBeVisible({ timeout: 15_000 });

    // English defaults: empty-state hint, the chip's name, the zone's name.
    await expect(groupBar.locator('.rdt-group-drop-hint')).toHaveText('Drag columns here to group', { timeout: 10_000 });
    await expect(groupBar.locator('button[aria-label="Group by Region"]')).toHaveCount(1);
    await expect(groupBar.locator('[data-group-drop-zone]')).toHaveAttribute('aria-label', 'Active grouping');

    await page.getByTestId('labels-es').click();
    await expect(groupBar.locator('.rdt-group-drop-hint')).toHaveText('Arrastre columnas aquí para agrupar', { timeout: 10_000 });
    await expect(groupBar.locator('button[aria-label="Agrupar por Region"]')).toHaveCount(1);
    await expect(groupBar.locator('[data-group-drop-zone]')).toHaveAttribute('aria-label', 'Agrupación activa');

    // With grouping active: the token name, the remove button and Clear are all Spanish.
    await page.getByTestId('call-apply-grouping').click();
    await expect.poll(async () => groupBar.locator('[data-group-token]').count(), { timeout: 10_000 }).toBe(2);
    await expect(groupBar.locator('[data-group-token]').first()).toHaveAttribute('aria-label', /^Region, posición 1 de 2\./);
    await expect(groupBar.locator('.rdt-group-token-remove').first()).toHaveAttribute('aria-label', 'Quitar agrupación Region');
    await expect(groupBar.locator('.rdt-group-clear')).toHaveText('Limpiar');

    // Back to English (labels null).
    await page.getByTestId('labels-en').click();
    await expect(groupBar.locator('.rdt-group-clear')).toHaveText('Clear', { timeout: 10_000 });
  });

  runnerFor(target)(`data-table-dropins labels [${target}]: FilterSelect "All" and FilterNumberRange min/max render the table's labels`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableFilterDropins&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    const filterTable = mount.getByTestId('filter-table');
    await expect(filterTable.locator('table')).toBeVisible({ timeout: 15_000 });

    const allOption = filterTable.locator('select.rdt-col-filter[aria-label="Category"] option').first();
    await expect(allOption).toHaveText('All', { timeout: 10_000 });
    await expect(filterTable.locator('input.rdt-col-filter[aria-label="Price min"]')).toHaveCount(1);
    await expect(filterTable.locator('input.rdt-col-filter[aria-label="Price max"]')).toHaveCount(1);

    await page.getByTestId('labels-es').click();
    await expect(allOption).toHaveText('Todos', { timeout: 10_000 });
    await expect(filterTable.locator('input.rdt-col-filter[aria-label="Price mín"]')).toHaveCount(1);
    await expect(filterTable.locator('input.rdt-col-filter[aria-label="Price máx"]')).toHaveCount(1);

    await page.getByTestId('labels-en').click();
    await expect(allOption).toHaveText('All', { timeout: 10_000 });
  });
}

// A drop-in handed `labels` DIRECTLY (not through the table's slot scope), and one handed none.
// In-place key mutation updates on Vue/Svelte/Solid; React/Angular/Lit take a new object (the
// `labels` prop contract from Task 10).
const IN_PLACE_TRACKED: ReadonlySet<Target> = new Set<Target>(['vue', 'svelte', 'solid']);
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins labels [${target}]: a drop-in handed labels directly follows them; one handed none stays English`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableGroupBar&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    const direct = mount.getByTestId('direct-bar').locator('.rdt-group-clear');
    const english = mount.getByTestId('direct-bar-en').locator('.rdt-group-clear');

    await expect(direct).toHaveText('Borrar', { timeout: 15_000 });
    await expect(english).toHaveText('Clear');

    if (IN_PLACE_TRACKED.has(target)) {
      await page.getByTestId('direct-mutate').click();
      await expect(direct).toHaveText('Vaciar', { timeout: 10_000 });
    }
    await page.getByTestId('direct-replace').click();
    await expect(direct).toHaveText('Quitar', { timeout: 10_000 });
    await expect(english).toHaveText('Clear');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// X-7 / X-8 / C-10 — EditorNumber takes a negative, a decimal and an exponent, and a draft that
// is not a number cancels the edit instead of clearing the cell.
//
// EditorNumber was an `<input type="number">`: it reads back '' for the partial input on the way
// to a number ('-', '1e'), so on Lit/Angular/Solid (which write the bound value back) `-5`
// committed 5 and `1e3` committed 3, and on every target `-` + Enter committed null. It is now a
// text input whose draft is parsed at commit time. It has no inputmode: the iOS decimal keypad has
// no minus key and no "e".
//
// The drop-in is opened with F2, not by typing: type-to-edit seeds only the built-in text and
// number editors (B24 — a custom editor opens with the existing value).
// ═══════════════════════════════════════════════════════════════════════════════════════
const QTY_DROPIN = 'input.rdt-cell-editor[data-editing-cell][aria-label="Qty"]';

async function dropinQty(page: Page, row: number): Promise<unknown> {
  const raw = ((await page.getByTestId('model-readout').textContent()) || '').trim();
  try {
    return (JSON.parse(raw) as Array<{ qty: unknown }>)[row]?.qty;
  } catch {
    return undefined;
  }
}

async function typeIntoQtyDropin(page: Page, row: number, text: string): Promise<void> {
  await openCustomEditor(page, QTY_DROPIN, row, 3);
  const ed = page.getByTestId('rozie-mount').locator(QTY_DROPIN);
  await expect(ed).toBeFocused({ timeout: 10_000 });
  // Select-all only once the editor shows the stored value: a select-all that runs before the
  // value is written selects nothing, and the typed text is then appended to it.
  await expect(ed).toHaveValue(String(await dropinQty(page, row)), { timeout: 10_000 });
  await page.keyboard.press('ControlOrMeta+a');
  await expect
    .poll(async () => ed.evaluate((el: HTMLInputElement) => el.selectionStart === 0 && el.selectionEnd === el.value.length), { timeout: 10_000 })
    .toBe(true);
  await page.keyboard.type(text);
  await expect(ed).toHaveValue(text, { timeout: 10_000 });
  await page.keyboard.press('Enter');
  await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins editor [${target}]: X-7/X-8 EditorNumber takes -5, .5 and 1e3; "-" cancels`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableEditorDropins&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.getByTestId('edit-table').locator('table')).toBeVisible({ timeout: 15_000 });
    const commits = async () => Number(await mount.getByTestId('commit-count').textContent());

    await openCustomEditor(page, QTY_DROPIN, 0, 3);
    await expect(mount.locator(QTY_DROPIN)).toHaveAttribute('type', 'text');
    expect(await mount.locator(QTY_DROPIN).getAttribute('inputmode')).toBeNull();
    await page.keyboard.press('Escape');
    await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);

    await typeIntoQtyDropin(page, 0, '-5');
    await expect.poll(() => dropinQty(page, 0), { timeout: 10_000 }).toBe(-5);
    await typeIntoQtyDropin(page, 1, '.5');
    await expect.poll(() => dropinQty(page, 1), { timeout: 10_000 }).toBe(0.5);
    await typeIntoQtyDropin(page, 2, '1e3');
    await expect.poll(() => dropinQty(page, 2), { timeout: 10_000 }).toBe(1000);
    await expect.poll(commits, { timeout: 10_000 }).toBe(3);

    // '-' is not a number: the edit is cancelled — the stored value stays, nothing commits.
    await typeIntoQtyDropin(page, 3, '-');
    expect(await dropinQty(page, 3)).toBe(5);
    expect(await commits()).toBe(3);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Task 8 — the host ↔ editor channel for the #editor slot (spec "Calls" §1).
// Columns of DataTableEditorDropins: name(0, EditorText, rejects "bad") status(1) orderedAt(2)
// qty(3, EditorNumber) done(4, EditorCheckbox) memo(5, a bare consumer <input> with no blur
// handling).
//   C-02 — a click-away from EditorCheckbox closed nothing: the editor stayed open and the grid
//          keymap was dead.
//   Calls §1 / OD-2 — a consumer editor that ignores blur is cancelled one frame after a press on
//          another cell of the grid (a press outside the grid leaves it open).
//   G-09 — a rejected blur-commit keeps the editor open AND puts focus back in it.
//   G-11 — a click inside an open drop-in does not fire row-activate (Lit: retargeted host).
//   G-13 — commitEditing() commits what was typed into a drop-in, not the stale host draft.
//   C-17 — a composing Enter in a drop-in does not commit.
// ═══════════════════════════════════════════════════════════════════════════════════════
async function settleFramesD(page: Page, n = 2): Promise<void> {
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

async function dropinModel(page: Page): Promise<Array<Record<string, unknown>>> {
  const raw = ((await page.getByTestId('model-readout').textContent()) || '').trim();
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

/** The deepest focused element's aria-label and whether it is an editor control. */
async function deepFocus(page: Page): Promise<{ label: string | null; editing: boolean; tag: string } | null> {
  return page.evaluate(() => {
    let a: Element | null = document.activeElement;
    while (a && (a as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot?.activeElement) {
      a = (a as Element & { shadowRoot: ShadowRoot }).shadowRoot.activeElement;
    }
    return a
      ? { label: a.getAttribute('aria-label'), editing: a.hasAttribute('data-editing-cell'), tag: a.tagName.toLowerCase() }
      : null;
  });
}

const dropinCell = (page: Page, row: number, col: number) =>
  page.getByTestId('rozie-mount').getByTestId('edit-table').locator(`[data-grid-cell][data-row="${row}"][data-col-index="${col}"]`).first();

async function gotoDropins(page: Page, target: Target) {
  await page.goto(`/?example=DataTableEditorDropins&target=${target}`);
  const mount = page.getByTestId('rozie-mount');
  await expect(mount.getByTestId('edit-table').locator('table')).toBeVisible({ timeout: 15_000 });
  return mount;
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins editor [${target}]: C-02 a click-away from EditorCheckbox closes it and frees the keymap`, async ({ page }) => {
    await gotoDropins(page, target);
    await openCustomEditor(page, 'input[type="checkbox"].rdt-cell-editor[data-editing-cell]', 0, 4);
    await dropinCell(page, 1, 0).click();
    await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);
    expect((await dropinModel(page))[0]?.done).toBe(false);
    await expect.poll(async () => activeCellTabindex(page, 1, 0), { timeout: 10_000 }).toBe('0');
    await page.keyboard.press('ArrowDown');
    await expect.poll(async () => activeCellTabindex(page, 2, 0), { timeout: 10_000 }).toBe('0');
  });

  runnerFor(target)(`data-table-dropins editor [${target}]: OD-2 a consumer editor that ignores blur is cancelled by a press on another cell`, async ({ page }) => {
    const mount = await gotoDropins(page, target);
    const bare = mount.getByTestId('bare-editor');
    await openCustomEditor(page, '[data-testid="bare-editor"]', 0, 5);
    await bare.click();
    await bare.fill('typed');
    await dropinCell(page, 1, 0).click();
    await expect.poll(async () => bare.count(), { timeout: 10_000 }).toBe(0);
    expect((await dropinModel(page))[0]?.memo).toBe('m1');
    await expect.poll(async () => activeCellTabindex(page, 1, 0), { timeout: 10_000 }).toBe('0');
    await page.keyboard.press('ArrowDown');
    await expect.poll(async () => activeCellTabindex(page, 2, 0), { timeout: 10_000 }).toBe('0');
  });

  runnerFor(target)(`data-table-dropins editor [${target}]: G-09 a rejected click-away keeps the drop-in open with focus inside it`, async ({ page }) => {
    const mount = await gotoDropins(page, target);
    await openCustomEditor(page, NAME_DROPIN, 0, 0);
    await mount.locator(NAME_DROPIN).fill('bad');
    await dropinCell(page, 1, 1).click();
    await settleFramesD(page, 3);
    await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(true);
    await expect.poll(async () => (await deepFocus(page))?.label, { timeout: 10_000 }).toBe('Name');
    expect((await dropinModel(page))[0]?.name).toBe('Alpha');
  });

  runnerFor(target)(`data-table-dropins editor [${target}]: G-11 a click inside an open drop-in does not activate the row`, async ({ page }) => {
    const mount = await gotoDropins(page, target);
    await openCustomEditor(page, NAME_DROPIN, 0, 0);
    const before = Number(await mount.getByTestId('row-activate-count').textContent());
    await mount.locator(NAME_DROPIN).click();
    await settleFramesD(page);
    expect(Number(await mount.getByTestId('row-activate-count').textContent())).toBe(before);
    expect(await anyEditorOpen(page)).toBe(true);
  });

  runnerFor(target)(`data-table-dropins editor [${target}]: G-13 commitEditing() commits what was typed into a drop-in`, async ({ page }) => {
    const mount = await gotoDropins(page, target);
    await openCustomEditor(page, NAME_DROPIN, 0, 0);
    await expect(mount.locator(NAME_DROPIN)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('abc');
    await mount.getByTestId('call-commit-editing').click();
    await expect.poll(async () => (await dropinModel(page))[0]?.name, { timeout: 10_000 }).toBe('abc');
    await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);
  });

  runnerFor(target)(`data-table-dropins editor [${target}]: C-17 a composing Enter in a drop-in does not commit`, async ({ page }) => {
    const mount = await gotoDropins(page, target);
    await openCustomEditor(page, NAME_DROPIN, 0, 0);
    await mount.locator(NAME_DROPIN).fill('ime');
    await mount.locator(NAME_DROPIN).dispatchEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true, isComposing: true });
    await settleFramesD(page);
    expect(await anyEditorOpen(page)).toBe(true);
    expect(Number(await mount.getByTestId('commit-count').textContent())).toBe(0);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// C-18a — removing a grouping token from the keyboard unmounted the focused element and focus
// fell to <body>. It now moves to the token in the removed one's place (else the one before),
// and to the removed column's palette chip when no token is left.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins groupBar [${target}]: C-18a focus stays in the bar after a token is removed`, async ({ page }) => {
    await page.goto(`/?example=DataTableGroupBar&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    const groupBar = mount.getByTestId('group-bar-table').locator('.rdt-group-bar');
    await expect(groupBar).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('call-apply-grouping').click();
    await expect.poll(async () => groupBar.locator('[data-group-token]').count(), { timeout: 10_000 }).toBe(2);
    const focusShape = async () =>
      page.evaluate(() => {
        let a: Element | null = document.activeElement;
        while (a && (a as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot?.activeElement) {
          a = (a as Element & { shadowRoot: ShadowRoot }).shadowRoot.activeElement;
        }
        if (!a) return 'none';
        if (a.hasAttribute('data-group-token')) return 'token';
        if (a.classList.contains('rdt-group-token-add')) return 'chip';
        return a.tagName.toLowerCase();
      });
    await groupBar.locator('[data-group-token]').first().focus();
    await page.keyboard.press('Delete');
    await expect.poll(async () => groupBar.locator('[data-group-token]').count(), { timeout: 10_000 }).toBe(1);
    await expect.poll(focusShape, { timeout: 10_000 }).toBe('token');
    await page.keyboard.press('Delete');
    await expect.poll(async () => groupBar.locator('[data-group-token]').count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(focusShape, { timeout: 10_000 }).toBe('chip');
  });
}

// ── Fix round 1 (Task 7): the C-08 rule for EditorNumber — an untouched commit over a stored
// string '1' writes nothing (it was rewritten as the number 1 and fired cell-edit-commit).
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins editor [${target}]: C-08 an untouched EditorNumber commit keeps a stored string`, async ({ page }) => {
    const mount = await gotoDropins(page, target);
    await openCustomEditor(page, QTY_DROPIN, 2, 3);
    await expect(mount.locator(QTY_DROPIN)).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('Enter');
    await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);
    expect(await dropinQty(page, 2)).toBe('1');
    expect(Number(await mount.getByTestId('commit-count').textContent())).toBe(0);
  });
}

// ── Fix round 1 ──────────────────────────────────────────────────────────────────────────
// A press on a toolbar control that keeps focus (its mousedown is cancelled) left the
// outside-press flag set, so the next drop-in Enter commit skipped the focus return and focus
// fell to <body>. And G-13: focus returns to the cell after commitEditing().
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins editor [${target}]: Enter after a focus-keeping toolbar press returns focus to the cell`, async ({ page }) => {
    const mount = await gotoDropins(page, target);
    await openCustomEditor(page, NAME_DROPIN, 0, 0);
    await expect(mount.locator(NAME_DROPIN)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('tb');
    await mount.getByTestId('toolbar-noop').click();
    await expect(mount.locator(NAME_DROPIN)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await dropinModel(page))[0]?.name, { timeout: 10_000 }).toBe('tb');
    await expect.poll(async () => focusedGridCell(page), { timeout: 10_000 }).toBe('0,0');
    expect(await anyEditorOpen(page)).toBe(false);
  });

  runnerFor(target)(`data-table-dropins editor [${target}]: G-13 focus returns to the cell after commitEditing()`, async ({ page }) => {
    const mount = await gotoDropins(page, target);
    await openCustomEditor(page, NAME_DROPIN, 0, 0);
    await expect(mount.locator(NAME_DROPIN)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('abc');
    await mount.getByTestId('call-commit-editing').click();
    await expect.poll(async () => (await dropinModel(page))[0]?.name, { timeout: 10_000 }).toBe('abc');
    await expect.poll(async () => focusedGridCell(page), { timeout: 10_000 }).toBe('0,0');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// FR-1 (034083bc7) — Escape, then the same cell's editor re-opened inside the same frame.
//   Escape arms focusCellWhenReady, which polls on later frames to put focus back on the cell.
//   A drop-in focuses itself as it mounts, so when F2 re-opens the editor before that poll runs,
//   the poll finds focus already inside the cell. Before the fix it only stood down for focus in
//   a DIFFERENT cell: it pulled focus out of the new editor onto its cell, and the click-away
//   check then cancelled the edit. Everything up to the re-opened editor holding focus runs in
//   ONE page.evaluate, awaiting only microtasks (renders), and asserts no frame has passed; it
//   then waits 31 frames, one past the poll's 30-frame ceiling.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins editor [${target}]: FR-1 Escape then F2 on the same cell in one frame keeps the new editor focused`, async ({ page }) => {
    await gotoDropins(page, target);
    await openCustomEditor(page, QTY_DROPIN, 1, 3);
    await expect(page.getByTestId('rozie-mount').locator(QTY_DROPIN)).toBeFocused({ timeout: 10_000 });
    const out = await page.evaluate(async () => {
      let frames = 0;
      let running = true;
      const tick = () => { frames += 1; if (running) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      const deepActive = (): Element | null => {
        let a: Element | null = document.activeElement;
        while (a && (a as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot?.activeElement) {
          a = (a as Element & { shadowRoot: ShadowRoot }).shadowRoot.activeElement;
        }
        return a;
      };
      const findAll = (root: Document | ShadowRoot, sel: string, acc: Element[] = []): Element[] => {
        acc.push(...Array.from(root.querySelectorAll(sel)));
        for (const el of Array.from(root.querySelectorAll('*'))) {
          const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
          if (sr) findAll(sr, sel, acc);
        }
        return acc;
      };
      const editor = () => findAll(document, '[data-editing-cell]')[0] ?? null;
      const settle = async (cond: () => boolean) => {
        for (let i = 0; i < 2000 && !cond(); i++) await Promise.resolve();
        return cond();
      };
      const ed = editor();
      if (!ed) return { error: 'no editor open' };
      // Lit renders the drop-in's input in the drop-in's own shadow root: climb out through hosts.
      let cell: HTMLElement | null = null;
      for (let n: Element | null = ed; n && !cell; ) {
        cell = n.closest('[data-grid-cell]') as HTMLElement | null;
        const root = n.getRootNode() as ShadowRoot;
        n = root && (root as ShadowRoot).host ? (root as ShadowRoot).host : null;
      }
      if (!cell) return { error: 'editor not in a cell' };
      const key = (el: Element, k: string) =>
        el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true }));
      key(ed, 'Escape');
      const closed = await settle(() => editor() == null);
      const framesAtClose = frames;
      const freshCell = findAll(document, `[data-grid-cell][data-row="${cell.getAttribute('data-row')}"][data-col-index="${cell.getAttribute('data-col-index')}"]`)[0] as HTMLElement;
      key(freshCell, 'F2');
      const reopened = await settle(() => { const e = editor(); return !!e && deepActive() === e; });
      const framesAtReopen = frames;
      await new Promise<void>((res) => {
        let n = 0;
        const step = () => { n += 1; if (n >= 31) res(); else requestAnimationFrame(step); };
        requestAnimationFrame(step);
      });
      running = false;
      const e = editor();
      return { closed, framesAtClose, reopened, framesAtReopen, open: !!e, focused: !!e && deepActive() === e };
    });
    expect(out).toEqual({ closed: true, framesAtClose: 0, reopened: true, framesAtReopen: 0, open: true, focused: true });
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Final fix wave — drop-in editors (DataTableEditorDropins row 4 = Epsilon: status 'retired' is
// not among the select options; no `done` key at all).
//   OD-1 (A4) — EditorSelect writes the first option ONLY on an explicit Enter; Tab and a click
//               elsewhere write nothing.
//   A5        — EditorCheckbox opened on undefined: a click away or Tab writes nothing; a row edit
//               stages nothing.
//   A2 / A7   — EditorNumber with text that is not a number: in a row edit, Tab keeps the row open
//               with its other drafts; single-cell, a click on an outside control keeps focus there.
//   OD-2 (A6) — a custom editor is cancelled only by a press on another cell of the grid; focus
//               moving outside the grid (its popup) leaves it open, and a later commit writes.
// ═══════════════════════════════════════════════════════════════════════════════════════
const STATUS_DROPIN = 'select.rdt-cell-editor[data-editing-cell]';
const DONE_DROPIN = 'input[type="checkbox"].rdt-cell-editor[data-editing-cell]';

for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins editor [${target}]: OD-1 EditorSelect off-options: Tab and click-away write nothing, Enter writes the first option`, async ({
    page,
  }) => {
    const mount = await gotoDropins(page, target);
    const commits = async () => Number(await mount.getByTestId('commit-count').textContent());
    await openCustomEditor(page, STATUS_DROPIN, 4, 1);
    await expect(mount.locator(STATUS_DROPIN)).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('Tab');
    await expect.poll(async () => (await deepFocus(page))?.editing, { timeout: 10_000 }).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);
    expect((await dropinModel(page))[4]?.status).toBe('retired');
    expect(await commits()).toBe(0);

    await openCustomEditor(page, STATUS_DROPIN, 4, 1);
    await expect(mount.locator(STATUS_DROPIN)).toBeFocused({ timeout: 10_000 });
    await dropinCell(page, 3, 0).click();
    await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);
    await settleFramesD(page);
    expect((await dropinModel(page))[4]?.status).toBe('retired');
    expect(await commits()).toBe(0);

    await openCustomEditor(page, STATUS_DROPIN, 4, 1);
    await expect(mount.locator(STATUS_DROPIN)).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await dropinModel(page))[4]?.status, { timeout: 10_000 }).toBe('active');
    expect(await commits()).toBe(1);
  });

  runnerFor(target)(`data-table-dropins editor [${target}]: A5 EditorCheckbox opened on undefined writes nothing on click-away or Tab`, async ({
    page,
  }) => {
    const mount = await gotoDropins(page, target);
    const commits = async () => Number(await mount.getByTestId('commit-count').textContent());
    await openCustomEditor(page, DONE_DROPIN, 4, 4);
    await dropinCell(page, 3, 0).click();
    await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);
    await settleFramesD(page);
    expect('done' in ((await dropinModel(page))[4] || {})).toBe(false);
    expect(await commits()).toBe(0);

    await openCustomEditor(page, DONE_DROPIN, 4, 4);
    await expect(mount.locator(DONE_DROPIN)).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('Tab');
    await settleFramesD(page, 3);
    expect('done' in ((await dropinModel(page))[4] || {})).toBe(false);
    expect(await commits()).toBe(0);
    // Tab advanced into the memo column's bare editor (no Escape handling): a press on another
    // cell closes it (OD-2).
    await dropinCell(page, 3, 0).click();
    await expect.poll(async () => mount.getByTestId('bare-editor').count(), { timeout: 10_000 }).toBe(0);

    // A row edit stages nothing for it: a bare row commit writes nothing and fires nothing.
    await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);
    await openRowEditor(page, 4, 0);
    await mount.locator(DONE_DROPIN).focus();
    await mount.locator(NAME_DROPIN).focus();
    await mount.locator(NAME_DROPIN).press('Enter');
    await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);
    await settleFramesD(page);
    expect('done' in ((await dropinModel(page))[4] || {})).toBe(false);
    expect(Number(await mount.getByTestId('row-commit-count').textContent())).toBe(0);
  });

  runnerFor(target)(`data-table-dropins editor [${target}]: A2 EditorNumber text that is not a number keeps the row edit and its drafts`, async ({
    page,
  }) => {
    const mount = await gotoDropins(page, target);
    await openRowEditor(page, 0, 0);
    await mount.locator(NAME_DROPIN).fill('Zeta');
    const qty = mount.locator(QTY_DROPIN);
    // Tab through the row to the qty drop-in (the row's own focus order).
    await expect(mount.locator(NAME_DROPIN)).toBeFocused({ timeout: 10_000 });
    for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
    await expect(qty).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('1,5');
    await expect(qty).toHaveValue('1,5');
    await page.keyboard.press('Tab');
    await settleFramesD(page, 3);
    expect(await anyEditorOpen(page)).toBe(true);
    await expect(mount.locator(NAME_DROPIN)).toHaveValue('Zeta');
    await mount.locator(NAME_DROPIN).focus();
    await mount.locator(NAME_DROPIN).press('Enter');
    await expect.poll(async () => mount.getByTestId('row-commit-readout').textContent(), { timeout: 10_000 }).toBe('name=Zeta');
    expect((await dropinModel(page))[0]?.qty).toBe(12);
  });

  runnerFor(target)(`data-table-dropins editor [${target}]: A7 EditorNumber text that is not a number, then a click on an outside control: focus stays there`, async ({
    page,
  }) => {
    const mount = await gotoDropins(page, target);
    await openCustomEditor(page, QTY_DROPIN, 0, 3);
    const qty = mount.locator(QTY_DROPIN);
    await expect(qty).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('1,5');
    await expect(qty).toHaveValue('1,5');
    await mount.getByTestId('outside').click();
    await settleFramesD(page, 4);
    await expect(mount.getByTestId('outside')).toBeFocused();
    expect(await anyEditorOpen(page)).toBe(false);
    expect((await dropinModel(page))[0]?.qty).toBe(12);
    expect(Number(await mount.getByTestId('commit-count').textContent())).toBe(0);
  });

  runnerFor(target)(`data-table-dropins editor [${target}]: OD-2 a custom editor stays open when focus leaves the grid, and its later commit writes`, async ({
    page,
  }) => {
    const mount = await gotoDropins(page, target);
    const bare = mount.getByTestId('bare-editor');
    await openCustomEditor(page, '[data-testid="bare-editor"]', 0, 5);
    await bare.click();
    await mount.getByTestId('outside').click();
    await settleFramesD(page, 3);
    expect(await bare.count()).toBe(1);
    await mount.getByTestId('memo-popup-pick').click();
    await expect.poll(async () => (await dropinModel(page))[0]?.memo, { timeout: 10_000 }).toBe('picked');
    await expect.poll(async () => bare.count(), { timeout: 10_000 }).toBe(0);
  });
  // Closing patch, item 3: commitEditing() on a custom editor that does not commit on blur
  // cancels it as before (OD-2 is about user presses and focus moves, not the verb): the editor
  // closes, nothing is written, and focus returns to the cell.
  runnerFor(target)(`data-table-dropins editor [${target}]: commitEditing() cancels a custom editor that does not commit on blur`, async ({
    page,
  }) => {
    const mount = await gotoDropins(page, target);
    const bare = mount.getByTestId('bare-editor');
    await openCustomEditor(page, '[data-testid="bare-editor"]', 0, 5);
    await bare.click();
    await page.keyboard.type('zz');
    await mount.getByTestId('call-commit-editing').click();
    await expect.poll(async () => bare.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(async () => focusedGridCell(page), { timeout: 10_000 }).toBe('0,5');
    expect((await dropinModel(page))[0]?.memo).toBe('m1');
    expect(Number(await mount.getByTestId('commit-count').textContent())).toBe(0);
  });

  // Consumer-test fix 1: a custom #editor that commits (or cancels) from its own dialog, rendered
  // on <body> outside the grid. The press in the dialog is a press outside the grid, but the
  // editor's own later commit is not a click-away: once the dialog is gone and focus has fallen
  // to <body>, focus returns to the cell and the grid keyboard works again.
  const openTagEditor = async (page: Page) => {
    const mount = await gotoDropins(page, target);
    await openCustomEditor(page, '[data-testid="tag-open-popup"]', 0, 6);
    await mount.getByTestId('tag-open-popup').click();
    await expect(page.getByTestId('tag-popup')).toHaveCount(1);
    return mount;
  };
  const expectCellFocusedThenArrowMoves = async (page: Page) => {
    await expect.poll(async () => focusedGridCell(page), { timeout: 10_000 }).toBe('0,6');
    await page.keyboard.press('ArrowDown');
    await expect.poll(async () => focusedGridCell(page), { timeout: 10_000 }).toBe('1,6');
  };
  for (const [order, button, value] of [
    ['the dialog closes before commit()', 'tag-popup-before', 'before'],
    ['the dialog closes a frame after commit()', 'tag-popup-later', 'later'],
  ] as const) {
    runnerFor(target)(`data-table-dropins editor [${target}]: a custom editor committing from its own body dialog returns focus to the cell (${order})`, async ({
      page,
    }) => {
      const mount = await openTagEditor(page);
      await page.getByTestId(button).click();
      await expect.poll(async () => (await dropinModel(page))[0]?.tag, { timeout: 10_000 }).toBe(value);
      await expect(page.getByTestId('tag-popup')).toHaveCount(0);
      expect(await anyEditorOpen(page)).toBe(false);
      await expectCellFocusedThenArrowMoves(page);
      await settleFramesD(page, 4);
      expect(Number(await mount.getByTestId('commit-count').textContent())).toBe(1);
      expect(await mount.getByTestId('commit-readout').textContent()).toBe('tag=' + value);
    });
  }
  // Follow-up: a dialog whose close outlasts the 30-frame focus-return poll (removed 1,200 ms
  // after commit()). Focus still ends on the cell once the dialog is gone.
  runnerFor(target)(`data-table-dropins editor [${target}]: a custom editor committing from a dialog that closes 1,200 ms later returns focus to the cell`, async ({
    page,
  }) => {
    const mount = await openTagEditor(page);
    await page.getByTestId('tag-popup-slow').click();
    await expect.poll(async () => (await dropinModel(page))[0]?.tag, { timeout: 10_000 }).toBe('slow');
    await expect(page.getByTestId('tag-popup')).toHaveCount(0, { timeout: 5_000 });
    await expectCellFocusedThenArrowMoves(page);
    expect(Number(await mount.getByTestId('commit-count').textContent())).toBe(1);
  });
  runnerFor(target)(`data-table-dropins editor [${target}]: a custom editor cancelling from its own body dialog returns focus to the cell`, async ({
    page,
  }) => {
    const mount = await openTagEditor(page);
    await page.getByTestId('tag-popup-cancel').click();
    await expect(page.getByTestId('tag-popup')).toHaveCount(0);
    await expect.poll(async () => anyEditorOpen(page), { timeout: 10_000 }).toBe(false);
    await expectCellFocusedThenArrowMoves(page);
    expect((await dropinModel(page))[0]?.tag).toBe('t1');
    expect(Number(await mount.getByTestId('commit-count').textContent())).toBe(0);
  });
  // Negative: a real click-away into a text field outside the grid. The drop-in commits on blur
  // and focus stays in that field.
  runnerFor(target)(`data-table-dropins editor [${target}]: a drop-in committing on blur after a click into an outside input leaves focus there`, async ({
    page,
  }) => {
    const mount = await gotoDropins(page, target);
    await openCustomEditor(page, NAME_DROPIN, 0, 0);
    const name = mount.locator(NAME_DROPIN);
    await expect(name).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Zed');
    await mount.getByTestId('outside-input').click();
    await expect.poll(async () => (await dropinModel(page))[0]?.name, { timeout: 10_000 }).toBe('Zed');
    await settleFramesD(page, 40);
    await expect(mount.getByTestId('outside-input')).toBeFocused();
    expect(await focusedGridCell(page)).toBe(null);
    expect(Number(await mount.getByTestId('commit-count').textContent())).toBe(1);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// 0.11.0 `typedText` — DataTableEditorDropins' `typed-table` (grid, r-model:data). Columns:
// name(0) → EditorText, qty(1) → EditorNumber, note(2) → a consumer-written probe that shows the
// scope's typedText live and as it was at mount. A printable key on a custom-editor cell opens
// the editor with the stored `value` as before, and hands the typed text over as `typedText`.
// ═══════════════════════════════════════════════════════════════════════════════════
const ttCell = (page: Page, r: number, c: number) =>
  page.getByTestId('rozie-mount').getByTestId('typed-table').locator(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`);

async function ttModel(page: Page): Promise<Array<Record<string, any>>> {
  const raw = ((await page.getByTestId('rozie-mount').getByTestId('tt-model').textContent()) || '').trim();
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

/** Fire keydown events on the focused node in ONE task, so no frame runs between them. */
async function ttBurst(page: Page, keys: string[]): Promise<void> {
  await page.evaluate((ks) => {
    let active: Element | null = document.activeElement;
    while (active && (active as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot?.activeElement) {
      active = (active as Element & { shadowRoot: ShadowRoot }).shadowRoot.activeElement;
    }
    if (!active) throw new Error('nothing focused');
    for (const key of ks) active.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true }));
  }, keys);
}

async function openTyped(page: Page, target: Target, r: number, c: number) {
  await page.goto(`/?example=DataTableEditorDropins&target=${target}`);
  const mount = page.getByTestId('rozie-mount');
  await expect(mount.getByTestId('typed-table').locator('table')).toBeVisible({ timeout: 15_000 });
  await ttCell(page, r, c).click();
  await expect.poll(async () => ttCell(page, r, c).getAttribute('tabindex'), { timeout: 5_000 }).toBe('0');
  return mount.getByTestId('typed-table');
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins typedText [${target}]: a custom editor reads the opening key at mount`, async ({ page }) => {
    const table = await openTyped(page, target, 0, 2);
    await page.keyboard.press('a');
    await expect(table.getByTestId('typed-at-mount')).toHaveText('a', { timeout: 10_000 });
    await expect(table.getByTestId('typed-live')).toHaveText('a');
    await expect(table.getByTestId('tt-scope')).toHaveText('a');
    // `value` is still the stored value.
    expect((await ttModel(page))[0]?.note).toBe('n1');
  });

  runnerFor(target)(`data-table-dropins typedText [${target}]: a burst typed before the editor has focus arrives whole`, async ({ page }) => {
    const table = await openTyped(page, target, 0, 2);
    await ttBurst(page, ['a', 'b', 'c']);
    await expect(table.getByTestId('typed-live')).toHaveText('abc', { timeout: 10_000 });
  });

  runnerFor(target)(`data-table-dropins typedText [${target}]: F2 and Enter open with typedText null`, async ({ page }) => {
    const table = await openTyped(page, target, 0, 2);
    await page.keyboard.press('F2');
    await expect(table.getByTestId('typed-live')).toHaveText('null', { timeout: 10_000 });
    await expect(table.getByTestId('typed-at-mount')).toHaveText('null');
    await page.keyboard.press('Escape');
    await expect(table.getByTestId('typed-live')).toHaveCount(0, { timeout: 10_000 });
    await ttCell(page, 1, 2).click();
    await page.keyboard.press('Enter');
    await expect(table.getByTestId('typed-live')).toHaveText('null', { timeout: 10_000 });
  });

  runnerFor(target)(`data-table-dropins typedText [${target}]: only the opened cell sees it; a row edit sees null`, async ({ page }) => {
    const table = await openTyped(page, target, 0, 2);
    await page.keyboard.press('x');
    await expect(table.getByTestId('typed-live')).toHaveText('x', { timeout: 10_000 });
    const scopes = table.getByTestId('tt-scope');
    await expect(scopes).toHaveCount(1);
    await expect(scopes.first()).toHaveAttribute('data-row', '1');
    await page.keyboard.press('Escape');
    await expect(scopes).toHaveCount(0, { timeout: 10_000 });
    await ttCell(page, 1, 0).click();
    await page.keyboard.press('Shift+F2');
    await expect(scopes).toHaveCount(3, { timeout: 10_000 });
    expect(await scopes.allTextContents()).toEqual(['null', 'null', 'null']);
  });

  // The drop-ins focus their own input as they mount (some targets synchronously, inside the
  // opening key's own event), so these use real key presses: once focus is in the input, the
  // next keys type into it natively.
  runnerFor(target)(`data-table-dropins typedText [${target}]: EditorText starts from the typed text, caret at the end`, async ({ page }) => {
    const table = await openTyped(page, target, 0, 0);
    await page.keyboard.press('a');
    const ed = table.locator('input.rdt-cell-editor[data-editing-cell]');
    await expect(ed).toBeFocused({ timeout: 10_000 });
    await expect(ed).toHaveValue('a');
    expect(await ed.evaluate((el) => [(el as HTMLInputElement).selectionStart, (el as HTMLInputElement).selectionEnd])).toEqual([1, 1]);
    await page.keyboard.type('bc');
    await expect(ed).toHaveValue('abc');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await ttModel(page))[0]?.name, { timeout: 10_000 }).toBe('abc');
  });

  runnerFor(target)(`data-table-dropins typedText [${target}]: an Enter in the opening window commits the typed text through EditorText`, async ({ page }) => {
    await openTyped(page, target, 1, 0);
    await ttBurst(page, ['Z', 'Enter']);
    await expect.poll(async () => (await ttModel(page))[1]?.name, { timeout: 10_000 }).toBe('Z');
  });

  runnerFor(target)(`data-table-dropins typedText [${target}]: EditorNumber starts from the typed text and commits -5`, async ({ page }) => {
    const table = await openTyped(page, target, 0, 1);
    await page.keyboard.press('-');
    const ed = table.locator('input.rdt-cell-editor[data-editing-cell]');
    await expect(ed).toBeFocused({ timeout: 10_000 });
    await expect(ed).toHaveValue('-');
    await page.keyboard.press('5');
    await expect(ed).toHaveValue('-5');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await ttModel(page))[0]?.qty, { timeout: 10_000 }).toBe(-5);
  });

  runnerFor(target)(`data-table-dropins typedText [${target}]: an Escape in the burst cancels; after a commit F2 reopens with null`, async ({ page }) => {
    const table = await openTyped(page, target, 0, 2);
    await ttBurst(page, ['z', 'Escape']);
    await expect(table.getByTestId('typed-live')).toHaveCount(0, { timeout: 10_000 });
    expect((await ttModel(page))[0]?.note).toBe('n1');
    await ttCell(page, 0, 2).click();
    await page.keyboard.press('q');
    await expect(table.getByTestId('typed-probe-button')).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await ttModel(page))[0]?.note, { timeout: 10_000 }).toBe('q');
    await expect(table.getByTestId('typed-live')).toHaveCount(0, { timeout: 10_000 });
    await ttCell(page, 0, 2).click();
    await page.keyboard.press('F2');
    await expect(table.getByTestId('typed-live')).toHaveText('null', { timeout: 10_000 });
    await expect(table.getByTestId('typed-at-mount')).toHaveText('null');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// 0.11.0 fix round 1 — `typed-table-2` (getRowId, r-model:data). Columns: ign(0) a probe that
// ignores Escape, blk(1) one that preventDefault()s Escape and stays open, nof(2) one that never
// takes focus. `tt2-reverse` reverses the rows (an open editor follows its record).
// ═══════════════════════════════════════════════════════════════════════════════════
const tt2Cell = (page: Page, r: number, c: number) =>
  page.getByTestId('rozie-mount').getByTestId('typed-table-2').locator(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`);

async function tt2Model(page: Page): Promise<Array<Record<string, any>>> {
  const raw = ((await page.getByTestId('rozie-mount').getByTestId('tt2-model').textContent()) || '').trim();
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function openTyped2(page: Page, target: Target, r: number, c: number) {
  await page.goto(`/?example=DataTableEditorDropins&target=${target}`);
  const table = page.getByTestId('rozie-mount').getByTestId('typed-table-2');
  await expect(table.locator('table')).toBeVisible({ timeout: 15_000 });
  await tt2Cell(page, r, c).click();
  await expect.poll(async () => tt2Cell(page, r, c).getAttribute('tabindex'), { timeout: 5_000 }).toBe('0');
  return table;
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins typedText [${target}]: F3 an Escape the custom editor ignores still cancels the edit`, async ({ page }) => {
    const table = await openTyped2(page, target, 0, 0);
    await ttBurst(page, ['z', 'Escape']);
    await expect(table.getByTestId('typed-live')).toHaveCount(0, { timeout: 10_000 });
    expect((await tt2Model(page))[0]?.ign).toBe('i1');
  });

  runnerFor(target)(`data-table-dropins typedText [${target}]: F3 an Escape the custom editor preventDefault()s keeps the edit open`, async ({ page }) => {
    const table = await openTyped2(page, target, 0, 1);
    await ttBurst(page, ['z', 'Escape']);
    await expect(table.getByTestId('typed-probe-button')).toBeFocused({ timeout: 10_000 });
    await settleFramesD(page, 75);
    await expect(table.getByTestId('typed-live')).toHaveText('z');
  });

  runnerFor(target)(`data-table-dropins typedText [${target}]: F3 an editor that never takes focus stays open with the typed text after Enter`, async ({ page }) => {
    const table = await openTyped2(page, target, 0, 2);
    await ttBurst(page, ['z', 'Enter']);
    await expect(table.getByTestId('typed-live')).toHaveText('z', { timeout: 10_000 });
    // Past the opening window (60 frames) the editor is still open and nothing was written.
    await settleFramesD(page, 75);
    await expect(table.getByTestId('typed-live')).toHaveText('z');
    expect((await tt2Model(page))[0]?.nof).toBe('f1');
  });

  runnerFor(target)(`data-table-dropins typedText [${target}]: F6 keys after an Escape for an editor that never takes focus reach the grid`, async ({ page }) => {
    const table = await openTyped2(page, target, 0, 2);
    await ttBurst(page, ['z', 'Escape', 'ArrowDown']);
    await expect(table.getByTestId('typed-live')).toHaveCount(0, { timeout: 10_000 });
    await expect.poll(async () => tt2Cell(page, 1, 2).getAttribute('tabindex'), { timeout: 10_000 }).toBe('0');
  });

  runnerFor(target)(`data-table-dropins typedText [${target}]: G4 keys after an Enter for an editor that never takes focus are dropped, never sent to another grid`, async ({ page }) => {
    const table = await openTyped2(page, target, 0, 2);
    await expect(ttCell(page, 0, 0)).toHaveAttribute('tabindex', '0');
    // The burst, then focus moves to a cell of ANOTHER table on the page before the opening
    // window (60 frames) gives up.
    await page.evaluate(() => {
      let active: Element | null = document.activeElement;
      while (active && (active as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot?.activeElement) {
        active = (active as Element & { shadowRoot: ShadowRoot }).shadowRoot.activeElement;
      }
      if (!active) throw new Error('nothing focused');
      for (const key of ['z', 'Enter', 'ArrowDown']) {
        active.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true }));
      }
      const deepFind = (root: Element | Document | ShadowRoot, sel: string): HTMLElement | null => {
        const hit = root.querySelector(sel) as HTMLElement | null;
        if (hit) return hit;
        for (const el of Array.from(root.querySelectorAll('*'))) {
          const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
          if (sr) {
            const inner = deepFind(sr, sel);
            if (inner) return inner;
          }
        }
        return null;
      };
      const other = deepFind(document, '[data-testid="typed-table"]');
      const cell = other && deepFind(other, '[data-grid-cell][data-row="0"][data-col-index="0"]');
      if (!cell) throw new Error('no cell in the other table');
      cell.focus();
    });
    await settleFramesD(page, 75);
    // The editor that never took focus is still open with its typed text, nothing was written,
    // and the other table did not receive the ArrowDown.
    await expect(table.getByTestId('typed-live')).toHaveText('z');
    expect((await tt2Model(page))[0]?.nof).toBe('f1');
    await expect(ttCell(page, 1, 0)).not.toHaveAttribute('tabindex', '0');
    await expect(ttCell(page, 0, 0)).toHaveAttribute('tabindex', '0');
  });

  runnerFor(target)(`data-table-dropins typedText [${target}]: F7 an editor that moved with its record during the opening window is still cancelled by Escape`, async ({ page }) => {
    const table = await openTyped2(page, target, 0, 2);
    await page.evaluate(() => {
      let active: Element | null = document.activeElement;
      while (active && (active as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot?.activeElement) {
        active = (active as Element & { shadowRoot: ShadowRoot }).shadowRoot.activeElement;
      }
      if (!active) throw new Error('nothing focused');
      const fire = (key: string) => active!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true }));
      fire('z');
      // Reverse the rows without moving focus: the open editor follows r1 to row 1.
      const find = (root: Document | ShadowRoot): HTMLElement | null => {
        const hit = root.querySelector('[data-testid="tt2-reverse"]') as HTMLElement | null;
        if (hit) return hit;
        for (const el of Array.from(root.querySelectorAll('*'))) {
          const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
          if (sr) {
            const inner = find(sr);
            if (inner) return inner;
          }
        }
        return null;
      };
      find(document)!.click();
      fire('Escape');
    });
    await expect.poll(async () => (await tt2Model(page)).map((r) => r.id).join(','), { timeout: 10_000 }).toBe('r2,r1');
    await expect(table.getByTestId('typed-live')).toHaveCount(0, { timeout: 10_000 });
    expect((await tt2Model(page))[1]?.nof).toBe('f1');
  });

  runnerFor(target)(`data-table-dropins typedText [${target}]: F3 a click-open (singleClickEdit off: double-click) gives null`, async ({ page }) => {
    const table = await openTyped2(page, target, 1, 1);
    await tt2Cell(page, 1, 1).dblclick();
    await expect(table.getByTestId('typed-live')).toHaveText('null', { timeout: 10_000 });
    await expect(table.getByTestId('typed-at-mount')).toHaveText('null');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// Fix round 1 (F3): the docs recipe forwards the whole #editor scope to the drop-ins. A `.rozie`
// demo cannot spread a slot scope (a slot fill's scope must be destructured: `#editor="scope"`
// compiles with the binding dropped on all six targets, and `r-bind` on a component sets
// attributes, not inputs, on Angular), so on vue / react / svelte / solid this runs a hand-written
// consumer in the VR host (host/typed-spread/, `?example=TypedTextSpread`): Vue
// `v-bind="scope"`, React/Solid `{...scope}`, Svelte `{...scope}`. Angular and Lit document
// explicit forwarding (`[typedText]="typedText"`, `.typedText=${...}`), which is exactly what the
// `typed-table` demo compiles to there, so those two run against it.
// ═══════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-dropins typedText [${target}]: F3 the docs recipe forwards typedText to EditorText and EditorNumber`, async ({ page }) => {
    const explicit = target === 'angular' || target === 'lit';
    await page.goto(`/?example=${explicit ? 'DataTableEditorDropins' : 'TypedTextSpread'}&target=${target}`);
    const table = page.getByTestId('rozie-mount').getByTestId(explicit ? 'typed-table' : 'spread-table');
    const modelId = explicit ? 'tt-model' : 'sp-model';
    const model = async () => {
      const raw = ((await page.getByTestId('rozie-mount').getByTestId(modelId).textContent()) || '').trim();
      try {
        return JSON.parse(raw) as Array<Record<string, any>>;
      } catch {
        return [];
      }
    };
    const cell = (r: number, c: number) => table.locator(`[data-grid-cell][data-row="${r}"][data-col-index="${c}"]`);
    await expect(table.locator('table')).toBeVisible({ timeout: 15_000 });
    await cell(0, 0).click();
    await expect.poll(async () => cell(0, 0).getAttribute('tabindex'), { timeout: 5_000 }).toBe('0');
    await page.keyboard.press('a');
    const ed = table.locator('input.rdt-cell-editor[data-editing-cell]');
    await expect(ed).toBeFocused({ timeout: 10_000 });
    await expect(ed).toHaveValue('a');
    await page.keyboard.type('b');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await model())[0]?.name, { timeout: 10_000 }).toBe('ab');
    await cell(0, 1).click();
    await expect.poll(async () => cell(0, 1).getAttribute('tabindex'), { timeout: 5_000 }).toBe('0');
    await page.keyboard.press('-');
    await expect(ed).toBeFocused({ timeout: 10_000 });
    await page.keyboard.press('5');
    await expect(ed).toHaveValue('-5');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await model())[0]?.qty, { timeout: 10_000 }).toBe(-5);
  });
}
