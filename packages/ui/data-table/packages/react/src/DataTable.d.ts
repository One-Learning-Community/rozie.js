import type { ReactNode } from 'react';
import type { ForwardRefExoticComponent, RefAttributes } from 'react';
import type * as React from 'react';

import type { Column as TableColumn, ColumnDef, ColumnFiltersState, ColumnOrderState, ColumnPinningState, ColumnSizingState, ExpandedState, GroupingState, PaginationState, RowSelectionState, SortingState, VisibilityState } from '@tanstack/table-core';

/** A cell position. `rowIndex` is the absolute display-order index (sorted, filtered, before pagination). */
export interface DataTableCellPosition {
  rowIndex: number;
  colIndex: number;
}
/** The active (roving-focus) cell — `getActiveCell()` and the `active-cell-change` payload. A header cell reports `rowIndex: null` and `isHeader: true`. */
export interface DataTableActiveCell {
  rowIndex: number | null;
  colIndex: number;
  isHeader: boolean;
}
/** The rectangular cell-range selection. Both corners are `null` when there is no range. */
export interface DataTableRange {
  anchor: DataTableCellPosition | null;
  focus: DataTableCellPosition | null;
}
/** One data column offered to the `#groupBar` slot. */
export interface DataTableGroupableColumn {
  id: string;
  label: string;
}
/** One changed cell inside a row edit commit. */
export interface DataTableCellChange {
  columnId: string;
  oldValue: any;
  newValue: any;
}

/** The `cell-edit-commit` payload: one committed cell. */
export interface DataTableCellEditCommitPayload {
  rowId: string;
  columnId: string;
  oldValue: any;
  newValue: any;
}
/** The `row-edit-commit` payload: the row and every cell the save changed. */
export interface DataTableRowEditCommitPayload {
  rowId: string;
  changes: DataTableCellChange[];
}
/** The `search-change` payload: the fresh global search string. */
export interface DataTableSearchChangePayload {
  globalFilter: string;
}
/** The `column-filter-change` payload: the fresh per-column filter state. */
export interface DataTableColumnFilterChangePayload {
  columnFilters: ColumnFiltersState;
}
/** The `history-change` payload: undo/redo availability. */
export interface DataTableHistoryChangePayload {
  canUndo: boolean;
  canRedo: boolean;
}
/** The held-view state (`holdView`): whether the view is held right now, and how many rows the held view disagrees with. */
export interface DataTableViewState {
  held: boolean;
  filterMismatches: number;
  sortMismatches: number;
}
/** The `range-change` payload: the new range corners (both `null` when the range cleared). */
export type DataTableRangeChangePayload = DataTableRange;
/** The `row-activate` payload. `row` is the original data object and `index` its absolute display-order index (sorted, filtered, before pagination). */
export interface DataTableRowActivatePayload {
  row: any;
  index: number;
  trigger: 'keyboard' | 'click';
}
/** The `visible-range-change` payload: the rendered row window, `end` exclusive. */
export interface DataTableVisibleRangeChangePayload {
  start: number;
  end: number;
}
/** The `#toolbar` slot context. `columns` is every leaf data column (the Columns menu lists the `hideable` ones); `setGlobalFilter` and `toggleColumn` act like the built-in search box and Columns checkboxes. */
export interface DataTableToolbarSlotContext {
  globalFilter: string;
  setGlobalFilter(v: string): void;
  columns: Array<{
    id: string;
    label: string;
    visible: boolean;
    hideable: boolean;
  }>;
  toggleColumn(columnId: string): void;
}
/** The `#pager` slot context. `pageIndex` is 0-based. `pageSizeOptions` is the rows-per-page list the built-in select offers (the current size included). `prev`/`next`/`setPage`/`setPageSize` act like the built-in pager controls. */
export interface DataTablePagerSlotContext {
  pageIndex: number;
  pageCount: number;
  pageSize: number;
  pageSizeOptions: number[];
  canPrev: boolean;
  canNext: boolean;
  prev(): void;
  next(): void;
  setPage(i: number): void;
  setPageSize(n: number): void;
}
/** The write a `cellsChanged` / `noCellsChanged` announcement reports: `paste` (Ctrl+V), `cut` (Ctrl+X), `clear` (Delete on a range), `fill` (dragging the fill handle) or `update` (a range fill: Ctrl/Cmd+Enter from an editor, `commit(value, { toRange: true })`, or Space on a checkbox cell with a range). */
export type DataTableCellsChangedOp = 'paste' | 'cut' | 'clear' | 'fill' | 'update';
/** Every piece of text the table renders on its own. Pass any subset as the `labels` prop; missing keys keep the English default. Static text is a string; text with a number or a name is a function, so a translation can change the word order. */
export interface DataTableLabels {
  /** Search box `aria-label`. Default `Search table`. */
  search: string;
  /** Columns menu button. Default `Columns`. */
  columns: string;
  /** Columns menu `aria-label`. Default `Toggle columns`. */
  toggleColumns: string;
  /** Header ⋯ button `aria-label`. Default `Column options for {label}`. */
  columnOptions: (label: string) => string;
  /** Header menu item that pins a column to the start. Default `Pin left`. */
  pinStart: string;
  /** Header menu item that pins a column to the end. Default `Pin right`. */
  pinEnd: string;
  /** Header menu item. Default `Unpin`. */
  unpin: string;
  /** Header menu item. Default `Hide column`. */
  hideColumn: string;
  /** Resize handle `aria-label`. Default `Resize {label}`. */
  resizeColumn: (label: string) => string;
  /** Header filter input `aria-label`. Default `Filter {label}`. */
  filterColumn: (label: string) => string;
  /** Row checkbox `aria-label`. Default `Select row`. */
  selectRow: string;
  /** Header checkbox `aria-label`. Default `Select all rows`. */
  selectAllRows: string;
  /** Row expander `aria-label` (collapsed). Default `Expand row`. */
  expandRow: string;
  /** Row expander `aria-label` (expanded). Default `Collapse row`. */
  collapseRow: string;
  /** Group row toggle `aria-label` (collapsed). Default `Expand group`. */
  expandGroup: string;
  /** Group row toggle `aria-label` (expanded). Default `Collapse group`. */
  collapseGroup: string;
  /** Pager `aria-label`. Default `Pagination`. */
  pagination: string;
  /** Previous-page button. Default `Prev`. */
  prev: string;
  /** Next-page button. Default `Next`. */
  next: string;
  /** Rows-per-page select `aria-label`. Default `Rows per page`. */
  rowsPerPage: string;
  /** Pager status; `page` is 1-based. Default `Page {page} of {pageCount}`. */
  pageStatus: (page: number, pageCount: number) => string;
  /** Announced after a sort. Default `Sorted by {label}, ascending` / `descending`. */
  sorted: (label: string, desc: boolean) => string;
  /** Announced when sorting is cleared. Default `Sorting cleared`. */
  sortCleared: string;
  /** Announced after a filter or search change. Default `{count} results`. */
  filterResults: (count: number) => string;
  /** Announced after a paste, cut, clear, fill or column update. Default `{applied} of {total} cells pasted` (`cut`, `cleared`, `filled`, `updated`). */
  cellsChanged: (applied: number, total: number, op: DataTableCellsChangedOp) => string;
  /** Announced when no cell could be written. Default `No cells pasted — {total} cells were invalid or read-only`. */
  noCellsChanged: (total: number, op: DataTableCellsChangedOp) => string;
  /** Validation message when a validator throws or returns a non-string rejection. Default `Invalid value`. */
  invalidValue: string;
  /** Announced when the cell range changes. Default `1 cell selected` / `{rows} rows by {cols} columns selected, {rows*cols} cells`. */
  rangeSelected: (rows: number, cols: number) => string;
  /** Empty-table text. Default `No rows`. */
  empty: string;
  /** GroupBar column chip `aria-label`. Default `Group by {label}`. */
  groupBy: (label: string) => string;
  /** GroupBar active-grouping region `aria-label`. Default `Active grouping`. */
  activeGrouping: string;
  /** GroupBar empty drop zone. Default `Drag columns here to group`. */
  groupDropHint: string;
  /** GroupBar token `aria-label`. Default `{label} grouping, position {position} of {count}. Alt+Arrow to reorder, Delete to remove.` */
  groupToken: (label: string, position: number, count: number) => string;
  /** GroupBar token remove button `aria-label`. Default `Remove {label} grouping`. */
  removeGrouping: (label: string) => string;
  /** GroupBar clear button. Default `Clear`. */
  clearGrouping: string;
  /** FilterSelect empty option. Default `All`. */
  filterAll: string;
  /** FilterNumberRange minimum input `aria-label`. Default `{label} min`. */
  rangeMin: (label: string) => string;
  /** FilterNumberRange maximum input `aria-label`. Default `{label} max`. */
  rangeMax: (label: string) => string;
  /** Loading text. Default `Loading…`. */
  loading: string;
}
/** The `labels` prop: any subset of `DataTableLabels` (`Partial<DataTableLabels>`). Keys left out, `null` or `undefined` keep the English default. */
export type DataTableLabelsInput = Partial<DataTableLabels>;
/** The `rowClass` prop: extra classes for a record row's `<tr>`. `row` is the original data object and `index` its absolute display-order index (sorted, filtered, before pagination). Return a class string, an array of them, an object of `class: boolean`, or `undefined` for none. */
export type DataTableRowClass = (row: any, index: number) => string | string[] | Record<string, boolean> | undefined;

export interface DataTableProps {
  /**
   * The row data — `model: true`, so a committed cell/row edit writes a **fresh** array back through the two-way `data` binding (uncontrolled fallback `dataDefault`). A stable reference per Rozie's setup-once model — fed directly into table-core (never map/cloned in the watcher).
   * @example
   * <DataTable data={rows} onDataChange={setRows} columns={cols} />
   */
  data?: unknown[];
  defaultData?: unknown[];
  onDataChange?: (next: unknown[]) => void;
  /**
   * Config-array column fallback (lower precedence than `<Column>` children). Each entry accepts: `id`, `field`, `header`, `sortable`, `filterable`, `filterFn`, `sortingFn`, `pinned`, `width` (px), `minWidth` / `maxWidth` (px), `align`, `disableResize`, `disableHiding`, `disablePinning`, `disableGrouping`, `aggregationFn`, `editable`, `editor`, `editorOptions`, `validate`, and `columns` (a group header whose children are entries of this same shape). `filterFn`/`sortingFn` take a table-core built-in name or a custom function. An unrecognised key is ignored and logs a `console.warn` in development builds (silent in production). Columns may come from this array, from `<Column>` children, or both (id-keyed last-write-wins union). A `pinned` value of `'left'` or `'right'` is applied once as the table's initial `columnPinning` state — identical to `<Column pinned>` — which also REORDERS that column, since table-core orders visible cells `[left-pinned, center, right-pinned]`. A consumer who has already expressed a pin (an initial two-way `columnPinning` model value or an interactive pin) owns the slice and this declaration is ignored.
   */
  columns?: unknown[];
  /**
   * Row-selection mode: `'none'` | `'single'` | `'multiple'`. `'multiple'` auto-injects a leading checkbox column with a select-all header.
   */
  selectionMode?: string;
  /**
   * `SortingState` — `[{ id, desc }]`. Uncontrolled fallback when unbound. Two-way: writes funnel a fresh value through the `sort-change` event regardless of binding.
   */
  sorting?: unknown[];
  defaultSorting?: unknown[];
  onSortingChange?: (next: unknown[]) => void;
  /**
   * The global search string — narrows all columns. Feeds `getFilteredRowModel()`. Notification event: `search-change`. Two-way: fires `search-change` regardless of binding.
   */
  globalFilter?: string;
  defaultGlobalFilter?: string;
  onGlobalFilterChange?: (next: string) => void;
  /**
   * `ColumnFiltersState` — `[{ id, value }]` per-column narrowing (gated by each column's `filterable`). Two-way: whole-array replace on write, fires `column-filter-change`.
   */
  columnFilters?: unknown[];
  defaultColumnFilters?: unknown[];
  onColumnFiltersChange?: (next: unknown[]) => void;
  /**
   * `{ pageIndex, pageSize }`. Defaults to `{ pageIndex: 0, pageSize: 10 }`; feeds the prev/next + page-size chrome (and `getPaginationRowModel()`). Two-way: funnels a fresh object through `page-change`.
   */
  pagination?: Record<string, unknown>;
  defaultPagination?: Record<string, unknown>;
  onPaginationChange?: (next: Record<string, unknown>) => void;
  /**
   * Server-side hook: sets `manualPagination` / `manualFiltering` / `manualSorting` so table-core trusts the consumer-supplied rows and only emits the change events (the consumer fetches each page).
   */
  manual?: boolean;
  /**
   * Total server-side row count for `manual` pagination; lets the table compute page count when it doesn't hold the full dataset.
   */
  rowCount?: (number) | null;
  /**
   * Explicit total page count for `manual` pagination; overrides rowCount-derived count.
   */
  pageCount?: (number) | null;
  /**
   * Hide the toolbar above the table (the search box and the Columns menu). Default `false`. The `globalFilter` model still filters rows.
   */
  disableToolbar?: boolean;
  /**
   * Hide both column menus: the toolbar Columns menu (show/hide columns) and the ⋯ options menu in each header (pin and hide). Default `false`. The search box stays; the `columnVisibility` / `columnPinning` models and the `toggleColumnVisibility()` / `pinColumn()` handle verbs still work.
   */
  disableColumnMenu?: boolean;
  /**
   * Hide the pager controls (Prev / Next, the page status and the rows-per-page select). Default `false`. Pagination still applies, so the body shows one page of `pageSize` rows; to show every row, set a `pageSize` at least as large as the data. Drive the page yourself through the `pagination` model or the `setPage()` / `setPageSize()` handle verbs.
   */
  disablePager?: boolean;
  /**
   * The choices in the rows-per-page select, as positive whole numbers. Default `[10, 25, 50, 100]`. If the current page size is not in the list it is added, and the list is shown in ascending order.
   * @example
   * <DataTable data={rows} pageSizeOptions={[5, 20, 50]} />
   */
  pageSizeOptions?: unknown[];
  /**
   * Replaces the text the table renders on its own: the search box and Columns menu, header menu items and button names, checkbox and expander names, the pager, and the screen-reader announcements. Pass any subset of `DataTableLabels` (typed `DataTableLabelsInput`); keys you leave out keep the English default. Text with a number or a name is a function (`pageStatus: (page, pageCount) => …`), so a translation can change the word order. Binding a new object updates the text in place, without a remount; on Vue, Svelte and Solid a key changed in place on a reactive object also updates it, while React, Angular and Lit need a new object. Text inside your own slots is yours. Define the object in your script and bind it (Angular templates reject inline arrow functions).
   * @example
   * <DataTable data={rows} labels={labels} />
   */
  labels?: (DataTableLabelsInput) | null;
  /**
   * Show the loading indicator (the `#loadingIndicator` slot, default text `labels.loading`) above the table and set `aria-busy="true"` on the `<table>`. Rows already rendered stay in place (dimmed); while `loading` is true the empty state is not shown. Default `false`.
   */
  loading?: boolean;
  /**
   * Extra classes for each record row's `<tr>`: `(row, index) => string | string[] | Record<string, boolean> | undefined`, where `row` is the original data object and `index` its absolute display-order index (sorted, filtered, before pagination — the same index `row-activate` reports). Group header rows and lazy placeholder rows never get it. Returning `undefined` adds nothing; a function that throws adds nothing (with one console warning outside production). Define the function in your script and bind it (Angular templates reject inline arrow functions).
   * @example
   * <DataTable data={rows} rowClass={rowClass} />
   */
  rowClass?: (DataTableRowClass) | null;
  /**
   * Opt-in **expandable rows**. When `true`, a leading chevron expander column auto-injects (after the select column) and `getExpandedRowModel` activates; default `false` is byte-identical-off. Every row can expand to reveal a `#detail` panel unless `getSubRows` is supplied (then only rows with children expand). Pass `expandable` as a real boolean — a valueless attribute only coerces to `true` on Vue and Lit.
   */
  expandable?: boolean;
  /**
   * `ExpandedState` — `{ [rowId]: true }`, or the `true` literal after `expandAll` (declared `type: [Object, Boolean]`). Multi-expand (multiple rows open at once). Surfaces through `expand-change`; defaults to `{}` (nothing expanded). When grouping is active and `expanded` is still empty and untouched, group subtrees auto-expand.
   */
  expanded?: Record<string, unknown> | boolean;
  defaultExpanded?: Record<string, unknown> | boolean;
  onExpandedChange?: (next: Record<string, unknown> | boolean) => void;
  /**
   * Row identity `(originalRow, index, parentRow?) => string | number` — the key `rowSelection`, `expanded` and the per-row caches use. Default null → table-core keys rows by position (`"0"`, `"1"`, … and `"0.1"` for sub-rows), so inserting or removing rows above a selected or expanded row moves that state onto whatever row now sits at its index. Supply it whenever rows can be added or removed while state is held (server push, live lists); the result is coerced to a string.
   */
  getRowId?: ((...args: any[]) => any) | null;
  /**
   * Table-level child-row accessor `(originalRow, index) => TData[] | undefined` that drives nested sub-rows. When supplied (with `expandable`), table-core flattens the hierarchy and the expand seam reveals depth-indented child rows. Null → the `#detail` scoped slot is the expand mode.
   */
  getSubRows?: ((...args: any[]) => any) | null;
  /**
   * Opt-in gate for the **headless `#groupBar`** host region. Default `false` is byte-identical-off. `getGroupedRowModel` is wired unconditionally (inert when `grouping` is empty), so grouping is driven by the `grouping` model; this flag only gates the consumer-facing group-bar surface (the component ships **no** built-in drag UI).
   */
  groupable?: boolean;
  /**
   * `GroupingState` — an ordered `string[]` of column ids (multi-column → nested groups, e.g. `['region','category']`). An empty/unbound list is ungrouped (byte-identical-off). Group-header rows are collapsible (they ride the expand model). Surfaces through `group-change`; defaults to `[]`. All reads are null-guarded, so table-core still receives an array.
   */
  grouping?: unknown[];
  defaultGrouping?: unknown[];
  onGroupingChange?: (next: unknown[]) => void;
  /**
   * `RowSelectionState` — `{ [rowId]: true }`. Checkbox-only toggle (the row body does not select). Driven by the `selectionMode` chrome. Two-way: fires `selection-change` regardless of binding.
   */
  rowSelection?: Record<string, unknown>;
  defaultRowSelection?: Record<string, unknown>;
  onRowSelectionChange?: (next: Record<string, unknown>) => void;
  /**
   * `VisibilityState` — `{ [columnId]: boolean }`. Hidden columns drop automatically from header + body. Two-way: funnels a fresh object through `visibility-change`.
   */
  columnVisibility?: Record<string, unknown>;
  defaultColumnVisibility?: Record<string, unknown>;
  onColumnVisibilityChange?: (next: Record<string, unknown>) => void;
  /**
   * `ColumnSizingState` — `{ [columnId]: number }`. Driven live by the pointer-drag resize handle (`columnResizeMode: 'onChange'`). Two-way: fires `resize-change`.
   */
  columnSizing?: Record<string, unknown>;
  defaultColumnSizing?: Record<string, unknown>;
  onColumnSizingChange?: (next: Record<string, unknown>) => void;
  /**
   * `ColumnOrderState` — `string[]`. A fresh order array on reorder (never an in-place splice). Two-way: fires `reorder-change`.
   */
  columnOrder?: unknown[];
  defaultColumnOrder?: unknown[];
  onColumnOrderChange?: (next: unknown[]) => void;
  /**
   * `ColumnPinningState` — `{ left: string[], right: string[] }`. Pinned columns get `position: sticky` + computed offsets. Defaults to `{ left: [], right: [] }`. Two-way: fires `pin-change`.
   */
  columnPinning?: Record<string, unknown>;
  defaultColumnPinning?: Record<string, unknown>;
  onColumnPinningChange?: (next: Record<string, unknown>) => void;
  /**
   * Pure-CSS sticky header: the `<thead>` sticks to the top of the scroll container.
   */
  stickyHeader?: boolean;
  /**
   * Draw a line between columns, plus an outer line at the start of each row and above the header row. The colour follows `--rozie-data-table-border-color` unless `--rozie-data-table-column-border-color` is set. Each line takes 1px inside the cell, so outside column windowing a column renders 1px wider than without lines; pinned and windowed columns keep their declared width.
   */
  columnLines?: boolean;
  /**
   * `'table'` (default, row-oriented, byte-behaviorally identical to a plain accessible table) | `'grid'` — lights up the full WAI-ARIA **[grid interaction mode](/components/data-table-grid-mode)**: `role="grid"`, a roving single tab-stop, 2-D APG arrow-key cell navigation, range selection, and clipboard support.
   */
  interactionMode?: string;
  /**
   * Grid mode only. When `true`, a plain click on an **editable** cell opens its editor immediately (single-click-to-edit) instead of just activating the cell. Default `false` keeps click-to-activate (double-click opens the editor). Shift+click (range selection) and clicks on non-editable cells are unaffected.
   */
  singleClickEdit?: boolean;
  /**
   * Grid mode. When `true`, every committed data mutation (cell/row edit, paste, fill, cut, clear) becomes one undo step: Ctrl/Cmd+Z undoes, Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z redoes. Default `false` records no history and Ctrl+Z/Y are inert.
   */
  undoable?: boolean;
  /**
   * The maximum number of undo steps retained (oldest evicted past this depth). Only consulted when `undoable` is `true`.
   */
  undoLimit?: number;
  /**
   * When `true`, the table holds its current view through its own writes (edit, paste, fill, range fill, cut, clear, the boolean toggle, undo and redo): rows keep the membership and order they had before the write and new values render in place, so an edited row does not jump or vanish under an active sort or filter. The view is re-derived (and both mismatch counts reset to 0) when `sorting`, `columnFilters` or `globalFilter` change, when `refreshView()` is called, when the dataset is swapped externally, or when `holdView` is toggled. Paging, page size, column visibility/order/pinning/sizing and expanding rows move through the held rows; a table write or `refreshView()` never changes the page (a sort, filter or grouping change returns to the first page). Falls back to live behaviour (with one console warning) while grouping is active, in `manual` mode, or with tree data (`getSubRows`). Passing a fresh `data` array that did not come from the table (for example reloading from the server after a save) is an external swap: it re-derives the view and clears undo history. Track mismatches with `view-state-change` / `getViewState()`.
   */
  holdView?: boolean;
  /**
   * Opt-in windowing grammar: `false` (default, off — byte-identical to a non-virtual table) | `true` or `'rows'` (vertical row windowing; `true` is byte-behavior-identical to every existing consumer, zero churn) | `'columns'` (horizontal column windowing) | `'both'` (both axes windowed). Row windowing renders only the visible slice of rows inside a bounded `rdt-scroll` container (with leading/trailing spacer rows preserving total scroll height), windowing over the full filtered + sorted (pre-pagination) model and suppressing the client pagination chrome. Column windowing renders only the visible slice of leaf columns inside the same `rdt-scroll` container. An unrecognised string behaves as `false`. Choose it when the table mounts: changing `virtual` afterwards is not supported (remount the table instead).
   */
  virtual?: boolean | string;
  /**
   * Estimated row height (px) — the first-paint seed for the windowing engine before any row has been measured. Only consulted when rows are windowed. When `autoMeasure` is `true`, later renders progressively refine the estimate from measured content; when `autoMeasure` is `false` this remains the explicit override for every render.
   */
  estimateRowHeight?: number;
  /**
   * Opt-in content-driven row-size estimation. When `true`, the windowing engine feeds `estimateSize()` a running mean of measured row heights instead of the fixed `estimateRowHeight` seed, so `getTotalSize()` converges to the true content total on a large table with variable-height rows. Falls back to `estimateRowHeight` before any row has been measured. Default `false` keeps the estimate fixed at `estimateRowHeight` for every render (today's behavior).
   */
  autoMeasure?: boolean;
  onActiveCellChange?: (payload: DataTableActiveCell) => void;
  onCellEditCommit?: (payload: DataTableCellEditCommitPayload) => void;
  onExpandChange?: (payload: ExpandedState) => void;
  onSearchChange?: (payload: DataTableSearchChangePayload) => void;
  onColumnFilterChange?: (payload: DataTableColumnFilterChangePayload) => void;
  onGroupChange?: (payload: GroupingState) => void;
  onHistoryChange?: (payload: DataTableHistoryChangePayload) => void;
  onPageChange?: (payload: PaginationState) => void;
  onPinChange?: (payload: ColumnPinningState) => void;
  onRangeChange?: (payload: DataTableRangeChangePayload) => void;
  onReorderChange?: (payload: ColumnOrderState) => void;
  onResizeChange?: (payload: ColumnSizingState) => void;
  onRowActivate?: (payload: DataTableRowActivatePayload) => void;
  onRowEditCommit?: (payload: DataTableRowEditCommitPayload) => void;
  onSelectionChange?: (payload: RowSelectionState) => void;
  onSortChange?: (payload: SortingState) => void;
  onVisibilityChange?: (payload: VisibilityState) => void;
  onViewStateChange?: (payload: DataTableViewState) => void;
  onVisibleRangeChange?: (payload: DataTableVisibleRangeChangePayload) => void;
  children?: ReactNode;
  renderToolbar?: (params: { globalFilter: string; setGlobalFilter: (value: string) => void; columns: Array<{
    id: string;
    label: string;
    visible: boolean;
    hideable: boolean;
  }>; toggleColumn: (columnId: string) => void }) => ReactNode;
  renderGroupBar?: (params: { grouping: string[]; groupableColumns: DataTableGroupableColumn[]; applyGrouping: (cols: string[]) => void; clearGrouping: () => void; labels: DataTableLabels }) => ReactNode;
  renderLoadingIndicator?: () => ReactNode;
  renderSelectAll?: (params: { checked: boolean; indeterminate: boolean; toggle: (event: any) => void }) => ReactNode;
  renderPlaceholder?: (params: { index: number; columnId: string }) => ReactNode;
  renderSelectCell?: (params: { row: any; checked: boolean; toggle: (event: any) => void }) => ReactNode;
  renderDetail?: (params: { row: any }) => ReactNode;
  renderEmpty?: () => ReactNode;
  renderPager?: (params: { pageIndex: number; pageCount: number; pageSize: number; pageSizeOptions: number[]; canPrev: boolean; canNext: boolean; prev: () => void; next: () => void; setPage: (index: number) => void; setPageSize: (size: number) => void }) => ReactNode;
  renderColHeader?: (params: { columnId: string; column: TableColumn<any, unknown>; label: string }) => ReactNode;
  renderFilter?: (params: { columnId: string; value: any; uniqueValues: any[]; minMax: [number, number] | null; columnLabel: string; setFilter: (columnId: string, value: any) => void; labels: DataTableLabels }) => ReactNode;
  renderCell?: (params: { columnId: string; column: TableColumn<any, unknown>; row: any; value: any }) => ReactNode;
  renderEditor?: (params: { columnId: string; column: TableColumn<any, unknown>; row: any; value: any; commit: (value: any, options?: {
    toRange?: boolean;
  }) => void; cancel: () => void; columnLabel: string; autofocus: boolean; rangeSize: number; labels: DataTableLabels }) => ReactNode;
  slots?: { [key: `colHeader-${string}`]: ((params: { columnId: string; column: TableColumn<any, unknown>; label: string }) => ReactNode) | undefined; [key: `filter-${string}`]: ((params: { columnId: string; value: any; uniqueValues: any[]; minMax: [number, number] | null; columnLabel: string; setFilter: (columnId: string, value: any) => void; labels: DataTableLabels }) => ReactNode) | undefined; [key: `cell-${string}`]: ((params: { columnId: string; column: TableColumn<any, unknown>; row: any; value: any }) => ReactNode) | undefined; [key: `editor-${string}`]: ((params: { columnId: string; column: TableColumn<any, unknown>; row: any; value: any; commit: (value: any, options?: {
    toRange?: boolean;
  }) => void; cancel: () => void; columnLabel: string; autofocus: boolean; rangeSize: number; labels: DataTableLabels }) => ReactNode) | undefined; [key: string]: ((...args: any[]) => ReactNode) | undefined; };
}

export interface DataTableHandle {
  sortColumn: (columnId: string, desc?: boolean) => void;
  clearSorting: () => void;
  toggleRowExpanded: (rowId: string | number) => void;
  expandAll: () => void;
  collapseAll: () => void;
  getExpandedRows: () => any[];
  applyGrouping: (cols: string[]) => void;
  clearGrouping: () => void;
  getFacetedUniqueValues: (columnId: string) => any[];
  getFacetedMinMaxValues: (columnId: string) => [number, number] | null;
  getColumnDefs: () => ColumnDef<any, any>[];
  toggleAllRows: (value?: boolean) => void;
  clearSelection: () => void;
  getSelectedRows: () => any[];
  setPage: (idx: number) => void;
  setPageSize: (size: number) => void;
  toggleColumnVisibility: (columnId: string) => void;
  applyColumnOrder: (order: string[]) => void;
  resetColumnSizing: () => void;
  pinColumn: (columnId: string, side: 'left' | 'right' | false) => void;
  focusCell: (rowIndex: number, colIndex: number) => void;
  getActiveCell: () => DataTableActiveCell;
  clearActiveCell: () => void;
  scrollToRow(index: any, options?: { align?: 'start' | 'center' | 'end' | 'auto'; behavior?: 'auto' | 'smooth' | 'instant'; }): void;
  getScrollElement: () => HTMLElement | null;
  getRowIndexRelativeToPage: (absRow?: number) => number;
  editCell: (rowIndex: number, colIndex: number) => void;
  commitEditing: () => void;
  cancelEditing: () => void;
  editRow: (rowIndex: number) => void;
  getSelectedRange: () => DataTableRange;
  cut: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  clearHistory: () => void;
  refreshView: () => void;
  getViewState: () => DataTableViewState;
}

declare const DataTable: React.ForwardRefExoticComponent<DataTableProps & React.RefAttributes<DataTableHandle>>;
export default DataTable;
