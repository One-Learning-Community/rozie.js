/**
 * Hand-kept imperative-handle method-description manifest for
 * @rozie-ui/data-table.
 *
 * The exposed methods are derived structurally from the source via `ir.expose`
 * (the `$expose({ ... })` call in DataTable.rozie), but their human-readable
 * descriptions have no first-class IR source — so the prose lives here.
 *
 * KEYS MUST stay in lockstep with `ir.expose`: codegen.mjs asserts every exposed
 * method name has an entry here and throws if one is missing.
 *
 * Collision discipline (ROZ121/ROZ524/ROZ137/Lit-lifecycle): none of these verbs
 * collides with a declared prop name, an emitted event name, a React
 * model-setter, or an inherited `HTMLElement` member / Lit reserved lifecycle
 * name (`update`/`render`/`firstUpdated`/`updated`/`willUpdate`/`requestUpdate`).
 * Each verb drives `@tanstack/table-core` so the matching write funnel fires the
 * corresponding change event.
 */
export const handleManifest = {
  sortColumn:
    'Toggle (or set) the sort for a column — `sortColumn(columnId, desc?)`. Drives table-core so `sort-change` fires with the fresh `SortingState`.',
  clearSorting: 'Clear all sorting — `clearSorting()`. Resets to the unsorted core row model and fires `sort-change`.',
  toggleRowExpanded:
    "Toggle ONE row's expanded state — `toggleRowExpanded(rowId)` where `rowId` is the consumer's row `id` (the data field) OR the table-core row id (both resolve). Scans the core flat-row set so a collapsed parent is still resolvable. Drives table-core so `expand-change` fires with the fresh `ExpandedState`. Multi-expand: it does not collapse other open rows.",
  expandAll:
    'Open every expandable row — `expandAll()`. Drives table-core (`toggleAllRowsExpanded(true)`) so `expand-change` fires; the payload may be the `true` expand-all literal.',
  collapseAll:
    'Collapse every row — `collapseAll()`. Resets the expanded set to a blank state (`resetExpanded(true)` → `{}`) and fires `expand-change` with `{}`.',
  getExpandedRows:
    'Return the original row data for the currently-expanded rows — `getExpandedRows()` → `unknown[]` (empty when nothing is expanded). The read-verb twin of the `expand-change` event.',
  applyGrouping:
    'Set the full grouping — `applyGrouping(cols)` where `cols` is a fresh ORDERED `string[]` of column ids (multi-column → nested groups, e.g. `["region","category"]`). Drives table-core (`table.setGrouping`) so `group-change` fires with the fresh `GroupingState`. (Named `applyGrouping`, not `setGrouping`: a `set<ModelProp>` verb collides with React`s auto-generated `grouping` useState setter and an $expose verb is rename-protected — ROZ524; same `applyColumnOrder` precedent.)',
  clearGrouping:
    'Clear all grouping — `clearGrouping()`. Resets to the ungrouped (flat) row model (`table.setGrouping([])`) and fires `group-change` with `[]`.',
  getFacetedUniqueValues:
    "Return a column's CROSS-FILTERED distinct values — `getFacetedUniqueValues(columnId)` → `unknown[]` of distinct values (KEYS ONLY — occurrence counts are deliberately NOT exposed). Resolves the column via `table.getColumn(columnId)` and reads table-core's faceted unique-value map, returning `Array.from(map.keys())`. Cross-filtered: the values reflect rows passing all OTHER active column filters and update when an upstream filter changes. Empty array when the column/table is missing. Inert (the faceted models stay off-path) until this verb or the `#filter` slot reads a facet.",
  getFacetedMinMaxValues:
    "Return a numeric column's CROSS-FILTERED `[min, max]` range — `getFacetedMinMaxValues(columnId)` → `[number, number] | null`. Resolves the column via `table.getColumn(columnId)` and reads table-core's faceted min/max. Cross-filtered (reflects rows passing all OTHER active column filters) and updates when an upstream filter changes. `null` when unavailable. The read twin handed to the `#filter` scoped slot so a consumer builds a numeric range slider purely from exposed values.",
  getColumnDefs:
    'Return the resolved `ColumnDef[]` (the id-keyed LWW union of the `columns` config array and the `<Column>` children) — `getColumnDefs()`.',
  toggleAllRows:
    'Select or clear all (filtered) rows — `toggleAllRows(value)`. Drives table-core so `selection-change` fires with the fresh `RowSelectionState`.',
  clearSelection: 'Clear the row selection — `clearSelection()`. Fires `selection-change` with `{}`.',
  getSelectedRows:
    'Return the original row data for the currently-selected rows — `getSelectedRows()` → `unknown[]` (empty when nothing is selected).',
  setPage: 'Go to a 0-based page index — `setPage(index)`. Drives table-core so `page-change` fires with the fresh `{ pageIndex, pageSize }`.',
  setPageSize: 'Set the page size — `setPageSize(size)`. Fires `page-change` with the fresh pagination object.',
  toggleColumnVisibility:
    'Show/hide a column — `toggleColumnVisibility(columnId)`. Drives table-core so `visibility-change` fires with the fresh `ColumnVisibilityState`.',
  applyColumnOrder:
    'Set the full column order — `applyColumnOrder(order)` where `order` is a fresh `string[]`. Fires `reorder-change`. (Named `applyColumnOrder`, not `setColumnOrder`: a `set<ModelProp>` verb collides with React`s auto-generated `columnOrder` setter and an $expose verb is rename-protected — ROZ524.)',
  resetColumnSizing: 'Reset all column widths to their defaults — `resetColumnSizing()`. Fires `resize-change`.',
  pinColumn:
    "Pin a column to a side or unpin it — `pinColumn(columnId, side)` where `side` is `'start'` | `'end'` | `false` (logical edges: under `dir=\"rtl\"` the start rail is on the right). The pre-1.0 `'left'` / `'right'` are still accepted (as `'start'` / `'end'`) with a development-build deprecation warning, and stop working in 2.0. Fires `pin-change` with the fresh `ColumnPinningState` (`{ start, end }`).",
  focusCell:
    'Move + focus the active cell (grid interaction mode) — `focusCell(rowIndex, colIndex)`. `rowIndex` is the ABSOLUTE display-order position in `getPrePaginatedRowModel().rows` (filter+sort+expand applied, BEFORE pagination/windowing), in BOTH paginated and virtual modes: a paginated `focusCell(abs)` switches to `Math.floor(abs/pageSize)` then focuses; a virtual `focusCell(abs)` scrolls-then-focuses. Args coerced to integers + clamped to bounds. Fires `active-cell-change` with the absolute `rowIndex`. (Named `focusCell`, not `focus`: a bare `focus` verb shadows the inherited `HTMLElement.focus` on Lit — ROZ137.)',
  getActiveCell:
    'Return the current active-cell position — `getActiveCell()` → `{ rowIndex, colIndex, isHeader }`. For a body cell `rowIndex` is the ABSOLUTE display-order index (matching `focusCell` / `active-cell-change`) and `isHeader` is `false`; for a header-active cell `rowIndex` is `null` and `isHeader` is `true` (integers only — no row data, no DOM node).',
  clearActiveCell:
    'Reset the roving active-cell position to the entry cell and exit interaction mode — `clearActiveCell()`. The next Tab-in re-enters at the entry cell. (Named `clearActiveCell`, not `clear`: distinct from the listbox `clear` selection verb.)',
  scrollToRow:
    "Scroll a row into view on a `virtual` table — `scrollToRow(index, options?)` where `options` mirrors TanStack virtual-core's own `ScrollToOptions` (`{ align?: 'start'|'center'|'end'|'auto', behavior?: 'auto'|'smooth'|'instant' }`) and is forwarded UNCHANGED to `virtualizer.scrollToIndex`. INDEPENDENT of grid-mode focus: never moves the roving active cell and never fires `active-cell-change`, callable in either `interactionMode`. `index` is coerced to an integer (never range-clamped here — virtual-core's own `scrollToIndex` already clamps to `[0, options.count-1]`). A no-op when rows are not windowed (`virtual` off, or `'columns'`-only).",
  getScrollElement:
    "Return the scroll-container DOM node the row and column virtualizer(s) observe — `getScrollElement()` → `HTMLElement | null`. The supported replacement for reaching into the internal `.rdt-scroll` class selector. Returns `null` when nothing is windowed.",
  getRowIndexRelativeToPage:
    'Convert an ABSOLUTE display-order row index (the `focusCell` / `getActiveCell` / `active-cell-change` space) to the PAGE-RELATIVE index — `getRowIndexRelativeToPage(absRow?)` → `number`. With no argument it converts the current active cell (`abs - pageIndex*pageSize`). In virtual mode (no pagination) it returns the absolute index unchanged. Mirrors MUI `getRowIndexRelativeToVisibleRows`. (Named `getRowIndexRelativeToPage`: collision-clean against the verb/event/prop and Lit ROZ137 reserved sets.)',
  editCell:
    'Programmatically open the editor on a cell — `editCell(rowIndex, colIndex)`, addressed by index over the visible model (args coerced to integers + clamped). No-op on a non-editable cell. (Named `editCell`, not `edit`: collision-clean against the verb/event/prop and Lit ROZ137 reserved sets.)',
  commitEditing:
    'Programmatically commit the open editor — `commitEditing()`. Runs the column validator; on success writes the two-way `data` model and fires one `cell-edit-commit`; on a validation failure keeps the editor open. No-op when no cell is editing. (Named `commitEditing`, not `commit`.)',
  cancelEditing:
    'Programmatically cancel the open editor — `cancelEditing()`. Closes an open cell editor or full-row editor without committing, the same path as `Escape`: the draft is discarded, the two-way `data` model is not written, no `cell-edit-commit` / `row-edit-commit` fires, and focus returns to the cell. Also drops an `editCell` / `editRow` request still waiting for its page switch, so the editor does not open afterwards. No-op when nothing is open. (Named `cancelEditing`, the twin of `commitEditing`.)',
  editRow:
    'Programmatically enter FULL-ROW edit on a body row — `editRow(rowIndex)`, addressed by index over the visible model (args coerced to integers + clamped). The API twin of the `Shift+F2` shortcut: every editable cell in the row enters edit at once. A later save commits the whole row in one two-way `data` model write + one `row-edit-commit`; `Escape` reverts the row as a unit. No-op on a row with no editable columns. (Named `editRow`, not `edit`/`editColumn`: collision-clean against the verb/event/prop and Lit ROZ137 reserved sets.)',
  getSelectedRange:
    'Return the current rectangular cell-range selection — `getSelectedRange()` → `{ anchor, focus }` where each corner is a `{ rowIndex, colIndex }` index pair over the visible model (integers only — no row data, no DOM node), or `{ anchor: null, focus: null }` when no range is set. The range is extended by `Shift+Arrow` / `Shift+Click` and is ONE-WAY (this read verb + the `range-change` event), NOT a `model:true` slice. (Named `getSelectedRange`, not `getRange`/`getSelection`: collision-clean against `getSelectedRows`, the verb/event/prop, and the Lit ROZ137 reserved sets.)',
  cut:
    'Cut the current cell-range selection — `cut()`. Copies the range to the clipboard as TSV (the same escaped serialization `Ctrl+C` produces) THEN clears the source cells through the two-way `data` model write-funnel in a single `writeData` (each cell coerced to its column empty — `null` on a numeric column, the empty string on text — under the editable + validator skip rule, firing one `cell-edit-commit` per cleared cell). The API twin of the `Ctrl/Cmd+X` shortcut. A no-op while a header cell is active (the reusable clipboard guard). (Named `cut`, the spreadsheet-standard verb: collision-clean against the verb/event/prop, the React auto-setter set, and the Lit ROZ137 reserved DOM members — `cut` is not on `HTMLElement`.)',
  undo:
    'Undo the most recent data mutation (grid-wide undo/redo) — `undo()`. Only meaningful when `undoable` is `true`. Pops the most recent pre-mutation snapshot, pushes the current data onto the redo stack, and replays the snapshot through the SAME `writeData` funnel every edit/paste/fill/cut/clear commits through — so the two-way `data` model writeback keeps working with zero new code. Fires `history-change` once per call. A no-op when nothing is undoable (`canUndo()` is `false`). The API twin of the `Ctrl/Cmd+Z` shortcut.',
  redo:
    'Redo the most recently undone data mutation — `redo()`. Symmetric to `undo()`: pops the redo stack, pushes the current data back onto the undo stack, replays through the same `writeData` seam, fires `history-change` once. A no-op when nothing is redoable (`canRedo()` is `false`). The API twin of the `Ctrl/Cmd+Y` / `Ctrl/Cmd+Shift+Z` shortcuts.',
  canUndo:
    'Return whether an undo step is available — `canUndo()` → `boolean`. Reflects the undo stack depth; use alongside the `history-change` event to drive a toolbar button`s disabled state without polling.',
  canRedo:
    'Return whether a redo step is available — `canRedo()` → `boolean`. Reflects the redo stack depth; cleared by any new edit after an undo (standard undo semantics).',
  clearHistory:
    'Discard all undo/redo history — `clearHistory()`. Empties both stacks (`canUndo()`/`canRedo()` become `false`). Also called internally on an external data-reference swap (a dataset the component itself did not write), since undoing across a dataset boundary is incoherent.',
  refreshView:
    'Re-derive the view from the current filters and sort — `refreshView()`. Releases a held view (`holdView`) and resets both mismatch counts to 0, so rows the held view kept on screen leave and re-sort. Works with `holdView` off too: it forces custom `filterFn`/`sortingFn` rules (for example a closure over outside state, or a rule whose logic changed) to re-run, since table-core does not re-filter or re-sort when only a column rule changes.',
  getViewState:
    'Return the held-view state — `getViewState()` → `{ held, filterMismatches, sortMismatches }` (the `view-state-change` payload). `held` is `false` when `holdView` is off or the table fell back to live behaviour (grouping, `manual`, tree data); a non-zero count means `refreshView()` would change what is on screen.',
};

export default handleManifest;
