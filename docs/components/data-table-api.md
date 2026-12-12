# API reference

The full `DataTable` surface: props, the twelve two-way model slices, change events, the imperative handle, and the slots. For the `<Column>` attribute reference see [Columns](/components/data-table-columns); for the per-framework consumption code see the [usage page](/components/data-table-usage).

## Props

The full prop surface. The twelve `model: true` slices (the **Two-way** column — `data` plus the eleven state slices) are each an independent, optional two-way `r-model` with an uncontrolled fallback; with multiple model props the Angular output emits **no** `ControlValueAccessor` (the multi-model condition disables it — the per-prop `valueChange` outputs still drive each two-way binding).

```rozie-props DataTable
```

For the per-column `<Column>` attributes (`id` / `field` / `header` / `sortable` / `filterable` / `pinned` / `width` / `minWidth` / `maxWidth` / `align` / `disableResize` / `disableHiding` / `disablePinning` / `disableGrouping` / `aggregationFn` / `filterFn` / `sortingFn` / `editable` / `editor` / `editorOptions` / `validate`), see the [Columns reference](/components/data-table-columns).

### Attribute and listener fallthrough is OFF

Every component this package ships — `DataTable`, `Column`, `DetailPanel`, the five
`Editor*` drop-ins, the three `Filter*` drop-ins and `GroupBar` — declares
`inherit-attrs="false" inherit-listeners="false"`, and none of them re-applies `$attrs` /
`$listeners` anywhere in its template. **An attribute or a native listener that is not a
declared prop is dropped, not forwarded to the root element.**

It is easy to trip over, because it is the opposite of the library-wide default
(auto-fallthrough is [on unless a component opts out](/guide/composition)),
and nothing warns you:

```html
<!-- dropped — `class`, `data-*` and the listener never reach the DOM -->
<DataTable class="my-table" data-analytics="orders" @click="onAnyClick" :data="rows" />
```

Wrap the component when you need a hook of your own:

```html
<div class="my-table" data-analytics="orders" @click="onAnyClick">
  <DataTable :data="rows" />
</div>
```

The same rule governs the drop-in editors and filters, and it is why a prop a drop-in does
not declare cannot be passed through to it — `autofocus` on `<EditorSelect>` reaches the
component only because `EditorSelect` declares an `autofocus` prop, not by fallthrough.
Style the table through the [public tokens](/components/data-table-theming) — the primary
theming surface — rather than an injected `class`. For structure those tokens do not cover,
nine class hooks are supported and stable; every other `.rdt-*` class is internal and may
change in any release:

| Hook | Element |
| --- | --- |
| `.rozie-data-table-wrap` | component root |
| `.rozie-data-table` | the `<table>` |
| `.rdt-th` | header cell |
| `.rdt-tr` | row (header and body) |
| `.rdt-td` | body cell |
| `.rdt-toolbar` | toolbar region |
| `.rdt-pagination` | pager region |
| `.rdt-empty` | the empty-state row (shown when no row is left after filtering) |
| `.rdt-empty-cell` | the empty-state row's single cell, spanning every visible column |

The empty-state row does not carry `.rdt-tr`, and its cell does not carry `.rdt-td`, so a rule for record rows and cells does not reach it; style it through `.rdt-empty` / `.rdt-empty-cell`.

On Lit, `.rozie-data-table` and `.rozie-data-table-wrap` (and the other hooks) render inside the component's shadow root, where a document stylesheet cannot reach them. Theme the Lit element through the `--rozie-data-table-*` tokens, set at or above `<rozie-data-table>`.

The table's own DOM carries no `data-testid`. Four attributes mark its live regions and the
fill handle, for tests and assistive-technology tooling: `data-rdt-paste-announce`,
`data-rdt-range-announce`, `data-rdt-sortfilter-announce` and `data-rdt-fill-handle`
(valueless, present only while the element renders).

## Models (the twelve two-way slices)

Each slice is an independent, optional two-way `r-model` with its own uncontrolled fallback and its own change event (which fires **regardless** of whether the slice is bound). All twelve state transitions are funneled through table-core; the table always writes a **fresh** value (never an in-place mutation, which would be silently dropped on React/Solid/Angular/Lit). The first slice is `data` itself — a committed cell or row edit writes a fresh `data` array back; the remaining eleven are the table-state slices.

**Two distinct channels exist per slice, and they are easy to conflate.** Every `r-model:` slice is wired to its target framework's own two-way binding mechanism — that wiring fires a **model-update event** whose name is per-target: Lit dispatches a kebab-case `<slice>-change` custom event (`sorting-change`, `global-filter-change`, `column-filters-change`, `pagination-change`, `expanded-change`, `grouping-change`, `row-selection-change`, `column-visibility-change`, `column-sizing-change`, `column-order-change`, `column-pinning-change`, plus `data-change`), React/Solid take an `onSortingChange` / `onGlobalFilterChange` / … prop, Vue/Svelte/Angular use their native two-way mechanism (`update:sorting`, a bindable, an `[(ngModel)]`-style output). **Separately**, eleven of the twelve slices also fire a hand-authored notification — a plain `$emit` call in the component's write funnel, using one name fixed across all six targets (the `Change event` column below), deliberately stemmed off a distinct word (`sorting` → `sort-change`, not `sorting-change`) so it can't camelCase into the same TS interface member the model-update channel auto-generates. The same rule gives `globalFilter` → `search-change` and `columnFilters` → `column-search-change`: the search box narrows all columns, a column filter narrows one, and neither name collides with the `global-filter-change` / `column-filters-change` binding channels. This notification fires **regardless of binding** — it exists so you can observe a transition without binding the slice at all.

`data` is the exception: it has no hand-authored notification — its write funnel never calls `$emit`. The `data-change` name in the table below names only the model-update channel's Lit spelling; on React/Solid it is `onDataChange`, not `data-change`. To observe a committed data change without binding `r-model:data`, listen for `cell-edit-commit` / `row-edit-commit` instead (see the Events table below).

| Model (`r-model:`) | Shape | Change event | Description |
| --- | --- | --- | --- |
| `data` | `TData[]` | *(none — see note above)* | The row data. Two-way so committed cell/row edits flow back. Optional (defaults to `[]`): a one-way `:data` stays uncontrolled, and on React and Solid the uncontrolled form is `defaultData` with no `data` prop. Always written as a fresh array, never mutated in place. |
| `sorting` | `[{ id, desc }]` | `sort-change` | The sort state (header click; shift-click adds a secondary sort). |
| `globalFilter` | `string` | `search-change` | The global search string — narrows all columns. |
| `columnFilters` | `[{ id, value }]` | `column-search-change` | Per-column filter values (gated by each column's `filterable`). |
| `pagination` | `{ pageIndex, pageSize }` | `page-change` | The current page index + size. |
| `rowSelection` | `{ [rowId]: true }` | `selection-change` | The selected-row set (checkbox-only). |
| `expanded` | `{ [rowId]: true } \| true` | `expand-change` | The expanded-row set (multi-expand; the `true` literal = all rows expanded). |
| `grouping` | `string[]` | `group-change` | The ordered grouping key list (multi-column → nested groups). `[]` is ungrouped. |
| `columnVisibility` | `{ [columnId]: boolean }` | `visibility-change` | Per-column shown/hidden state. |
| `columnSizing` | `{ [columnId]: number }` | `resize-change` | Per-column widths (live during a resize drag). |
| `columnOrder` | `string[]` | `reorder-change` | The full column order. |
| `columnPinning` | `{ start: string[], end: string[] }` | `pin-change` | Per-side pinned-column ids. Start and end are logical edges (under `dir="rtl"` the start rail is on the right). An older `{ left, right }` value is still read, with a development-build deprecation warning, until 2.0. |

The twelve Lit model-update event names, for reference: `data-change`, `sorting-change`, `global-filter-change`, `column-filters-change`, `pagination-change`, `row-selection-change`, `expanded-change`, `grouping-change`, `column-visibility-change`, `column-sizing-change`, `column-order-change`, `column-pinning-change`.

## Row indices

Every public row index is the **absolute display-order index**: the row's position after sorting, filtering, grouping and expansion, **before pagination**. Row 0 is the first row of page 1; with a page size of 10, the first row of page 2 is row 10.

This one index space is used everywhere a row index goes in or comes out:

- verbs that take one: `focusCell`, `editCell`, `editRow`;
- verbs that return one: `getActiveCell`, `getSelectedRange`;
- events that carry one: `active-cell-change`, `range-change`, `row-activate` (in both interaction modes).
- callbacks and slots that receive one: the `rowClass` prop's `index` argument, and the `#placeholder` slot's `index` (lazy rows under `virtual`, where it is the row's position in the `rowCount` row space).

An index on another page is fine: `focusCell`, `editCell` and `editRow` switch to the page that holds the row, then act on it. An index past the end is clamped to the last row. With row windowing (`virtual`) there are no pages, so the absolute index is simply the row's position in the full model. Under `manual` pagination the index is absolute too (page 2 of a 10-row page starts at row 10): with `rowCount` set, an index on another server page switches to that page; without it the other pages are unknown, so the index is clamped into the page you fed.

To turn an absolute index into a position on the current page (for example, to index your own copy of the visible page), call `getRowIndexRelativeToPage(index)`.

## Events

Every change event fires **regardless** of whether the matching `r-model` slice is bound (the uncontrolled-fallback contract), so you can observe transitions without two-way binding. The payload is the fresh slice value itself (`search-change` carries the search string; `column-search-change` carries the `[{ id, value }]` filter array). These hand-authored events are the notification channel; `update:globalFilter` / `onGlobalFilterChange` and friends are binding plumbing.

| Event | Description |
| --- | --- |
| `sort-change` | Fired when the sort state changes (header click / shift-click multi-sort / a `sortColumn`/`clearSorting` call). Payload: the fresh `SortingState` `[{ id, desc }]`. |
| `search-change` | Fired when the global search string changes. Payload: the new search string. |
| `column-search-change` | Fired when the per-column filters change. Payload: the fresh `ColumnFiltersState` `[{ id, value }]`. |
| `page-change` | Fired when pagination changes (prev/next, a page-size change, or a `setPage`/`setPageSize` call). Payload: the fresh `{ pageIndex, pageSize }`. |
| `selection-change` | Fired when the row selection changes (a row/select-all checkbox toggle or a `toggleAllRows`/`clearSelection` call). Payload: the fresh `RowSelectionState` (`Record<string, true>`: only selected rows are present, never `false`). |
| `expand-change` | Fired when the expanded-row set changes (an expander chevron toggle — click / Enter / Space — or a `toggleRowExpanded`/`expandAll`/`collapseAll` call). Fires exactly once per change. Payload: the fresh `ExpandedState` (`{ [rowId]: true }`, or the `true` literal after `expandAll` — pass through verbatim, never `Object.keys` without a `=== true` guard). Named `expand-change` (not `expanded-change`) so it does not collide with the `expanded` model's `onExpandedChange` callback on the React/Solid Props interface. |
| `group-change` | Fired when the grouping changes (a `#groupBar` apply/clear, mutating the `grouping` model, or an `applyGrouping`/`clearGrouping` call). Fires exactly once per change. Payload: the fresh `GroupingState` — an ordered `string[]` of column ids, or `[]` when cleared. Named `group-change` (not `grouping-change`) so it does not collide with the `grouping` model's `onGroupingChange` callback on the React/Solid Props interface. |
| `visibility-change` | Fired when a column is shown/hidden (the column-toggle menu or a `toggleColumnVisibility` call). Payload: the fresh `ColumnVisibilityState` (named `VisibilityState` before table-core 9). |
| `resize-change` | Fired live during a column resize drag (`columnResizeMode: 'onChange'`). Payload: the fresh `ColumnSizingState`. |
| `reorder-change` | Fired when the column order changes. Column reorder is **programmatic only** — an `applyColumnOrder` call or a two-way `columnOrder` write; unlike visibility, resize and pin, no built-in drag or menu affordance ships. Payload: the fresh `ColumnOrderState`. |
| `pin-change` | Fired when a column is pinned/unpinned (the per-header pin buttons or a `pinColumn` call). Payload: the fresh `ColumnPinningState`. |
| `active-cell-change` | **Grid mode only.** Fired when the active cell moves: arrow-key navigation, a click on a cell, Tab into the grid, Tab / Shift+Tab from an open editor to the next editable cell (single-cell or full-row edit), or a `focusCell` call. A programmatic focus move into the grid from outside it (your own `cell.focus()` from a button, say) that lands on a new cell also fires it. A click away from an editor whose value fails validation fires for the clicked cell, then fires again for the editor's cell when focus returns to it, so the last payload always names the real active cell. It does **not** fire when the cell did not change (a clamped edge move, a click on the cell that is already active, or Tab back into the grid onto the cell it last reported). Also fired when the active cell follows its record to a new position after a re-sort, filter change or table write, and when it parks on the column header because its record left the view. Payload: `DataTableActiveCell` — `{ rowIndex, colIndex, isHeader }`, with `isHeader` always present (an [absolute row index](#row-indices) and a column index; a header reports `{ rowIndex: null, colIndex, isHeader: true }`). Listener names: Vue `@active-cell-change`, React/Solid `onActiveCellChange`, Svelte `onactivecellchange`, Angular `(active-cell-change)`, Lit `active-cell-change`. See [The active cell follows its record](/components/data-table-grid-mode#active-cell-follows-its-record). |
| `cell-edit-commit` | Fired when an editable cell commits a new, **validated** value (Enter, a blur-commit, or a `commitEditing` call). Payload: `{ rowId, columnId, oldValue, newValue }`. **Not** fired on cancel (`Escape` or `cancelEditing()`) or a validation failure. See [Editing](/components/data-table-editing). |
| `row-edit-commit` | Fired when a full-row edit commits all its changes at once (Enter in row-edit mode, a click outside the editing row, or a `commitEditing` call). Payload: `{ rowId, changes }` where `changes` is `[{ columnId, oldValue, newValue }]` for the columns whose value actually changed. **Not** fired on `Escape` or a validation failure. |
| `row-activate` | Fired when the user **opens a row** — a plain click on a body data row outside any control in the clicked cell (the selection checkbox, expander, links, inputs, drop-ins and an open editor don't count), in both modes; in grid mode also Enter on a non-editable cell that has no controls of its own (Enter on an editable cell still starts the edit). Not a shift/ctrl/meta click, a drag-select, or a `singleClickEdit` click on an editable cell. Group-header and detail rows never activate. Payload: `{ row, index, trigger }` — `row` the original data object, `index` its [absolute row index](#row-indices) (not its position on the current page), `trigger` `'click'` or `'keyboard'`. |
| `range-change` | **Grid mode only.** Fired when the rectangular cell-range selection changes (extended via `Shift+Arrow` / `Shift+Click`). Payload: `{ anchor, focus }` — each corner a `{ rowIndex, colIndex }` pair whose `rowIndex` is an [absolute row index](#row-indices), or `{ anchor: null, focus: null }` when no range is set. One-way (this event + the `getSelectedRange` verb), never a `model:true` slice. |
| `visible-range-change` | **Requires row windowing (`virtual`).** Fired when the rendered row window changes (overscan included), and once after mount. Payload: `{ start, end }` over the full row space, `end` exclusive — with lazy rows (`manual` + `rowCount` + sparse `data`) that space is `rowCount` long. Deduped: a scroll that does not move the window emits nothing. See [lazy loading](/components/data-table-virtualization#lazy-loading). |
| `history-change` | **Requires `undoable`.** Fired when undo/redo availability changes: always after an `undo()`/`redo()` call, and when a recorded edit flips `canUndo`/`canRedo` (edge-gated, so a streak of edits that leaves availability unchanged fires nothing). Payload: `{ canUndo: boolean, canRedo: boolean }`. Drive undo/redo toolbar-button enablement from it. |
| `view-state-change` | **Meaningful with `holdView`.** Fired when the held-view state changes — only when `held`, `filterMismatches` or `sortMismatches` changes. With `holdView` on it fires once at mount with `{ held: true, filterMismatches: 0, sortMismatches: 0 }` (the not-held state is the starting point). Payload: `{ held: boolean, filterMismatches: number, sortMismatches: number }`. `held` is `false` when `holdView` is off or the table fell back to live behaviour (grouping, `manual`, tree data); both counts are then 0. `filterMismatches` counts rows whose membership differs from the current filters in either direction; `sortMismatches` counts rows written since the last re-derive whose held position differs from the live sort. Drive a "Refresh" prompt from it and call `refreshView()`. |

## Imperative handle

Declared once in the source via `$expose`; obtained through each framework's native ref mechanism. Each verb drives `@tanstack/table-core` so the matching change event fires.

| Method | Description |
| --- | --- |
| `sortColumn` | Toggle (or set) the sort for a column — `sortColumn(columnId, desc?)`. Fires `sort-change`. |
| `clearSorting` | Clear all sorting — `clearSorting()`. Resets to the unsorted core row model. Fires `sort-change`. |
| `getColumnDefs` | Return the resolved table-core 9 `ColumnDef[]` (a custom sort rule sits under `sortFn`, an aggregation under `aggregationFn` as `{ aggregate }`; the id-keyed LWW union of the `:columns` array and the `<Column>` children). |
| `toggleAllRows` | Select or clear all (filtered) rows — `toggleAllRows(value)`. Fires `selection-change`. `toggleAllRows(true)` does nothing in `single` selection mode. |
| `clearSelection` | Clear the row selection — `clearSelection()`. Fires `selection-change` with `{}`. |
| `getSelectedRows` | Return the original row data for the selected rows — `getSelectedRows()` → `unknown[]`. |
| `toggleRowExpanded` | Toggle one row's expanded state — `toggleRowExpanded(rowId)` (the data `id` field or the table-core row id; both resolve). Multi-expand (does not collapse other rows). Fires `expand-change`. |
| `expandAll` | Open every expandable row — `expandAll()`. Fires `expand-change` (payload may be the `true` literal). |
| `collapseAll` | Collapse every row — `collapseAll()`. Resets the expanded set to `{}`. Fires `expand-change`. |
| `getExpandedRows` | Return the original row data for the currently-expanded rows — `getExpandedRows()` → `unknown[]` (empty when nothing is expanded). |
| `applyGrouping` | Set the full grouping — `applyGrouping(cols)` where `cols` is an ordered `string[]` of column ids (multi-column → nested groups). Fires `group-change`. (Named `applyGrouping`, not `setGrouping`, to avoid colliding with React's auto-generated `grouping` model setter.) |
| `clearGrouping` | Clear all grouping — `clearGrouping()`. Resets to the ungrouped (flat) row model. Fires `group-change` with `[]`. |
| `setPage` | Go to a 0-based page index — `setPage(index)`. Fires `page-change`. |
| `setPageSize` | Set the page size — `setPageSize(size)`. Fires `page-change`. |
| `toggleColumnVisibility` | Show/hide a column — `toggleColumnVisibility(columnId)`. Fires `visibility-change`. Works on a column that sets `disableHiding` (that option removes only the built-in menu entries) and when `disableColumnMenu` is set. |
| `applyColumnOrder` | Set the full column order — `applyColumnOrder(order)`. Fires `reorder-change`. (Named `applyColumnOrder`, not `setColumnOrder`, to avoid colliding with React's auto-generated `columnOrder` model setter.) |
| `resetColumnSizing` | Reset all column widths to their defaults — `resetColumnSizing()`. Fires `resize-change`. |
| `pinColumn` | Pin a column to a side or unpin it — `pinColumn(columnId, side)` where `side` is `'start'` \| `'end'` \| `false`. The older `'left'` \| `'right'` are still accepted (as `'start'` \| `'end'`) with a development-build deprecation warning, until 2.0. Fires `pin-change`. Works on a column that sets `disablePinning` (that option removes only the header-menu actions) and when `disableColumnMenu` is set. |
| `getFacetedUniqueValues` | Return a column's **cross-filtered** distinct values — `getFacetedUniqueValues(columnId)` → `unknown[]` (keys only; occurrence counts are not exposed). Reflects rows passing all *other* active column filters. Empty array when unavailable. Inert (the faceted models stay off-path) until this verb or the `#filter` slot reads a facet. See [Faceted filtering](/components/data-table-faceted-filtering). |
| `getFacetedMinMaxValues` | Return a numeric column's **cross-filtered** `[min, max]` range — `getFacetedMinMaxValues(columnId)` → `[number, number] \| null`. `null` when unavailable or non-numeric. The read twin handed to the `#filter` slot for a numeric range slider. |
| `editCell` | **Editing.** Open the editor on a cell — `editCell(rowIndex, colIndex)`. `rowIndex` is an [absolute row index](#row-indices); a row on another page switches to that page first. Args are coerced to integers and clamped. No-op on a non-editable cell. |
| `commitEditing` | **Editing.** Commit the open editor — `commitEditing()`. A single-cell built-in editor runs the column validator; on success it writes `r-model:data` and fires one `cell-edit-commit`; on a validation failure the editor stays open. An open row edit commits as `Enter` does (one `row-edit-commit`). A drop-in or custom `#editor` is blurred so it commits what it currently holds through its own blur commit; a single-cell one that does not commit on blur is cancelled a frame later (nothing is written) and focus returns to its cell. No-op when nothing is editing. |
| `cancelEditing` | **Editing.** Close the open cell or row editor without committing — `cancelEditing()`. The same path as Escape: the draft is discarded, nothing is written, no `cell-edit-commit` / `row-edit-commit` fires, and focus returns to the cell. Also drops an `editCell` / `editRow` request still waiting for its page to load. No-op when nothing is open. |
| `editRow` | **Editing.** Enter full-row edit on a body row — `editRow(rowIndex)` (the API twin of `Shift+F2`; `rowIndex` is an [absolute row index](#row-indices), and a row on another page switches to that page first): every editable cell in the row opens at once; a later save commits the whole row in one `r-model:data` write + one `row-edit-commit`. No-op on a row with no editable columns. |
| `getSelectedRange` | Return the current rectangular cell-range selection — `getSelectedRange()` → `{ anchor, focus }` (each corner a `{ rowIndex, colIndex }` pair whose `rowIndex` is an [absolute row index](#row-indices), or `{ anchor: null, focus: null }`). One-way (this verb + `range-change`), never a `model:true` slice. |
| `focusCell` | **Grid mode.** Move + DOM-focus the active cell by index — `focusCell(rowIndex, colIndex)`. `rowIndex` is an [absolute row index](#row-indices); a row on another page switches to that page first. Args are coerced to integers and clamped. Fires `active-cell-change`. |
| `getActiveCell` | **Grid mode.** Return the current active-cell position — `getActiveCell()` → `DataTableActiveCell`, `{ rowIndex, colIndex, isHeader }` (`rowIndex` is an [absolute row index](#row-indices); on a header cell it is `null` and `isHeader` is `true`; never a row object or DOM node). |
| `clearActiveCell` | **Grid mode.** Reset the roving position to the entry cell (`0,0`) and exit interaction mode — `clearActiveCell()`. Does not emit (a reset, not a navigation). |
| `scrollToRow` | Scroll a row into view on a `virtual` table — `scrollToRow(index, options?)`, forwarding TanStack virtual-core's own `ScrollToOptions` (`{ align?: 'start' \| 'center' \| 'end' \| 'auto'; behavior?: 'auto' \| 'smooth' \| 'instant' }`) unchanged to `virtualizer.scrollToIndex`. **Independent of grid-mode focus:** never moves the roving active cell and never fires `active-cell-change`, and is callable in either `interactionMode`. No-op when rows are not windowed. |
| `getScrollElement` | Return the DOM node the row and column virtualizer(s) scroll — `getScrollElement()` → `HTMLElement \| null`. The supported replacement for reaching into the internal `.rdt-scroll` class selector; returns `null` when nothing is windowed. |
| `getRowIndexRelativeToPage` | Convert an [absolute row index](#row-indices) to its page-relative index: `getRowIndexRelativeToPage(absRow?)`; with no argument it converts the current active cell's row. In virtual mode (windowing replaces pagination) the absolute index is returned unchanged. Mirrors MUI's `getRowIndexRelativeToVisibleRows`. |
| `cut` | **Grid mode.** Copy the current cell-range selection to the clipboard as TSV, then clear the source cells through the standard write funnel: `cut()` (the API twin of `Ctrl+X`). Read-only and validation-protected cells are left intact; each cleared cell fires `cell-edit-commit`; no-op while a header cell is active and outside grid mode. The cells are cleared only once the clipboard write succeeds. |
| `undo` | **Requires `undoable`.** Restore the `data` snapshot from before the most recent mutation (cell/row edit, paste, fill, cut): `undo()`. Replays through the standard write path, so it writes `r-model:data` — firing the `data` slice's per-target model-update event (Lit's `data-change`, React's `onDataChange`, etc.; see [Models](#models-the-twelve-two-way-slices)) — and fires `history-change`. The stack keeps up to `undoLimit` snapshots (oldest evicted). No-op when there is nothing to undo. |
| `redo` | **Requires `undoable`.** Restore the most recently undone mutation: `redo()`. Same write path and events as `undo`. No-op when there is nothing to redo. A new recorded edit invalidates the redo stack (standard undo semantics). |
| `canUndo` | Return whether an undo snapshot is available: `canUndo()` returns a boolean (always `false` when `undoable` is off). |
| `canRedo` | Return whether a redo snapshot is available: `canRedo()` returns a boolean. |
| `clearHistory` | Empty both the undo and redo stacks: `clearHistory()`. The table also clears its history automatically when the bound `data` is swapped externally (a new dataset should not inherit the old one's undo stack). |
| `refreshView` | Re-derive the view from the current filters and sort: `refreshView()`. Releases a held view (`holdView`) and resets both mismatch counts to 0. Works with `holdView` off too: it forces custom `filterFn` / `sortingFn` rules to re-run (table-core does not re-filter or re-sort when only a column rule, or the outside state a closure rule reads, changes). |
| `getViewState` | Return the held-view state: `getViewState()` → `{ held, filterMismatches, sortMismatches }` (the `view-state-change` payload). |

## Slots

All slots live on the parent `<DataTable>` (a `<Column>` carries metadata only). The `cell` / `colHeader` slots are single renderers [dispatched by `columnId`](/components/data-table-columns#cell-header-rendering-—-the-parent-cell-colheader-slot). On React/Solid these are render-prop props (`renderCell` / `renderColHeader` / `cellSlot` / `colHeaderSlot`) and on Lit the `.cell` / `.colHeader` properties — the one documented cross-framework divergence.

`cell`, `colHeader`, `filter` and `editor` each also have a **per-column slot family** — a statically-named fill per `columnId` (`cell-price`, `filter-category`, …) that takes precedence over the matching generic slot in the table below. See [Per-column slot families](/components/data-table-columns#per-column-slot-families) for the full precedence/gate rules and [Per-framework usage code](/components/data-table-usage#per-column-slot-families-cell-id-colheader-id-filter-id-editor-id) for the exact per-target syntax (React/Solid `slots`, Svelte `snippets`, Lit `.rozieSlots`, Vue/Angular native `#cell-<id>` / `[templates]`).

On React and Solid the functions a slot context hands you (`setGlobalFilter`, `toggleColumn`, `prev`, `next`, `setPage`, `setPageSize`, and the other slot callbacks) are **not stable references** across renders: each render can pass a new function. Do not put them in a `useEffect` / `useMemo` / `useCallback` dependency list or compare them by identity; call the one from the current render.

| Slot | Params | Description |
| --- | --- | --- |
| `toolbar` | `globalFilter, setGlobalFilter, columns, toggleColumn` | Replaces the whole built-in toolbar (search box + Columns menu). `globalFilter` is the current search string; `setGlobalFilter(value)` searches through the same path as the built-in box, so `search-change` fires; `columns` is every leaf data column as `{ id, label, visible, hideable }` (the Columns menu lists the `hideable` ones); `toggleColumn(columnId)` shows or hides a column like a Columns-menu checkbox, including a column marked `disableHiding` (the per-column disables only remove built-in UI). `disableToolbar` hides the region even when the slot is filled. Type: `DataTableToolbarSlotContext`. |
| `pager` | `pageIndex, pageCount, pageSize, pageSizeOptions, canPrev, canNext, prev, next, setPage, setPageSize` | Replaces the whole built-in pager. `pageIndex` is 0-based; `pageSizeOptions` is the rows-per-page list the built-in select offers (the current size included); `prev()` / `next()` / `setPage(index)` / `setPageSize(size)` act like the built-in buttons and select, so `page-change` fires. `disablePager` (and windowed rows) hide the region even when the slot is filled. Type: `DataTablePagerSlotContext`. Named `pager`, not `pagination`, because `pagination` is the model prop. |
| `empty` | — | Replaces the empty-state text. The empty state is one body row whose single cell spans every visible column; it shows when no row is left after filtering (no data, or a search or column filter that matches nothing) and `loading` is false, and only once the table has at least one visible column. Default text: `labels.empty` (`No rows`). React: `renderEmpty`. |
| `loadingIndicator` | — | Replaces the loading indicator's content. The indicator shows above the table while `loading` is true, inside a `role="status"` region; meanwhile the `<table>` has `aria-busy="true"` and its rows stay rendered (dimmed). Default text: `labels.loading` (`Loading…`). Named `loadingIndicator`, not `loading`, because `loading` is the prop. React: `renderLoadingIndicator`. |
| `placeholder` | `index, columnId` | **Lazy rows only** (`virtual` + `manual` + `rowCount` + sparse `data`). Rendered in each data cell of a row not loaded yet; default a skeleton bar. `index` is the [absolute row index](#row-indices) (with lazy rows, the row's position in the `rowCount` row space). |
| `cell` | `columnId, column, row, value` | Custom cell renderer — switch on `columnId` to vary per column. A column it does not render shows the plain accessor value. **On a group-header row `row` is a [group descriptor](/components/data-table-grouping#the-row-slot-param-on-group-header-rows), not a data record** — guard with `row.isGroupRow` before reading record fields (0.3.2). |
| `cell-<columnId>` | `columnId, column, row, value` | **Family fill** — a static per-column override of `cell` (e.g. `#cell-price`). No gate. See [Per-column slot families](/components/data-table-columns#per-column-slot-families). |
| `colHeader` | `columnId, column, label` | Custom header renderer — switch on `columnId`. Falls back to the plain `header` label. |
| `colHeader-<columnId>` | `columnId, column, label` | **Family fill** — a static per-column override of `colHeader`. No gate. See [Per-column slot families](/components/data-table-columns#per-column-slot-families). |
| `selectAll` | `checked, indeterminate, toggle` | Override the select-all header (only when `selectionMode="multiple"`). `indeterminate` is true on a partial selection. |
| `selectCell` | `row, checked, toggle` | Override the per-row select checkbox (only when `selectionMode="multiple"`). **On a group-header row `row` is a [group descriptor](/components/data-table-grouping#the-row-slot-param-on-group-header-rows), not a data record** (0.3.2). |
| `detail` | `row` | Custom expanded-row content rendered under an expanded row (only when `expandable` and no `getSubRows`). The React render-prop edge (documented divergence). |
| `groupBar` | `grouping, groupableColumns, applyGrouping, clearGrouping, labels` | **Headless** group-bar (only when `groupable`). Receives the ordered `grouping` array, the `groupableColumns` (`[{ id, label }]`), and the `applyGrouping`/`clearGrouping` helpers so a consumer builds any bar/drag UI. `groupableColumns` lists every groupable **leaf** column in declaration order — including leaves nested under a multi-level group header, and excluding the group headers themselves, which carry no accessor and cannot be a grouping key (0.3.2). Opt a leaf out with `disableGrouping: true`. The default render is a non-interactive styled-token reflection (empty when ungrouped); the component ships **no** drag affordance. The React render-prop edge (documented divergence). `labels` is the resolved [`labels`](#props) text, for naming your controls. |
| `filter` | `columnId, value, uniqueValues, minMax, columnLabel, setFilter, labels` | **Headless** faceted-filter UI (only when a column is `filterable`). `value` is the column's current filter value; `uniqueValues` is the cross-filtered distinct values (`unknown[]`, keys only); `minMax` is the cross-filtered numeric `[min, max]` (or `null`); `setFilter(columnId, value)` applies a column filter through the same funnel the built-in input uses (`value` of `null`/`''` clears it). Build a checkbox list / range slider and call `setFilter` (or drive `columnFilters` directly) — the slot fires no event. See [Faceted filtering](/components/data-table-faceted-filtering). The React render-prop edge (documented divergence). Pair it with the [drop-in filter components](/components/data-table-faceted-filtering#drop-in-filter-components). `columnLabel` is the column's header text and `labels` the resolved [`labels`](#props) text, for naming your controls. |
| `filter-<columnId>` | `columnId, value, uniqueValues, minMax, setFilter` | **Family fill** — a static per-column override of `filter`. **Requires the column to declare `filterable`**, the same gate as `filter` itself. See [Per-column slot families](/components/data-table-columns#per-column-slot-families). |
| `editor` | `columnId, column, row, value, commit, cancel, columnLabel, autofocus, typedText, rangeSize, labels` | Custom cell editor (a column with `editor="custom"`, or to override the built-in editor). `value` is the current draft; `commit(newValue)` validates + commits (fires `cell-edit-commit`), and `commit(newValue, { toRange: true })` writes it to every selected cell in this column when `rangeSize` (the number of cells a range fill would write: the range's rows in this column, `1` in a row edit) is more than 1, as `Ctrl`/`Cmd`+`Enter` does; `columnLabel` is the column's header text, for your input's accessible name; `labels` is the resolved [`labels`](#props) text; `cancel()` closes without saving; `column` is an opaque passthrough; `autofocus` tells the editor whether the host wants it to take initial focus (drive your input's `autofocus`/`focus()` from it). `typedText` (`string | null`, 0.11.0) is the text the user typed to open this editor, or `null` for any other opening and every other cell; see [Opening a custom editor by typing](/components/data-table-editing#opening-a-custom-editor-by-typing). `row` is the data record — a group-header row can never enter edit, so this slot never renders on one (0.3.2). Pair it with the [drop-in editor components](/components/data-table-editing#drop-in-editor-components). The React render-prop edge (documented divergence). |
| `editor-<columnId>` | `columnId, column, row, value, commit, cancel, columnLabel, autofocus, typedText, rangeSize, labels` | **Family fill** — a static per-column override of `editor`. **Requires the column to declare `editor="custom"`**, the same gate as `editor` itself. See [Per-column slot families](/components/data-table-columns#per-column-slot-families). |

## Labels (translating the built-in text)

The `labels` prop replaces the text the table renders on its own: the search box, the Columns menu, header menu items, button and checkbox names, the pager, and the screen-reader announcements. Pass any subset of `DataTableLabels`; keys you leave out (or set to `null`) keep the English default. Text with a number or a name is a function, so a translation can change the word order. Binding a new object updates the text in place without remounting. On Vue, Svelte and Solid a key changed in place on a reactive object also updates it; on React, Angular and Lit pass a new object. Text inside your own slots is yours.

```ts
const labels = {
  prev: 'Anterior',
  next: 'Siguiente',
  pageStatus: (page, pageCount) => `Página ${page} de ${pageCount}`,
  sorted: (label, desc) => `Ordenado por ${label}, ${desc ? 'descendente' : 'ascendente'}`,
}
```

Bind it with `:labels="labels"` (`labels={labels}` on React). Define the object in your script: Angular templates reject inline arrow functions. Every key is documented on the exported `DataTableLabels` type; the prop's type is `DataTableLabelsInput` (every `DataTableLabels` key optional, and `null` allowed). The `#groupBar`, `#filter` and `#editor` slot scopes carry the merged object as `labels` (forward it to a drop-in). That object is frozen: read it or spread it into a new object, but do not write to it.

## See also

- [Columns](/components/data-table-columns) — the `<Column>` attribute reference and cell/header rendering.
- [Theming](/components/data-table-theming) — the `--rozie-data-table-*` token vocabulary.
- [Per-framework usage code](/components/data-table-usage) — the idiomatic consumption snippet per target.
