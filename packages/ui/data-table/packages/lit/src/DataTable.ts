import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, query, queryAssignedElements, state } from 'lit/decorators.js';
import { SignalWatcher, effect, signal, untracked } from '@lit-labs/preact-signals';
import { RozieSlotDistributor, createLitControllableProperty, rozieAttr, rozieClass, rozieDisplay, rozieStyle } from '@rozie/runtime-lit';
import { ContextProvider, createContext } from '@lit/context';
import { repeat } from 'lit/directives/repeat.js';
import '@rozie-ui/popover-lit';
import { createLabelsResolver } from './helpers/labels';
import { makePinLegacyWarner, normalizePinningState, normalizePinSide, collectDeclaredPins } from './helpers/pinSide';
import { isSafeKey, wrapAggregationFn, indexDefsById, editorKindWarning, warnUnknownColumnKeys, warnColumnWidth, chromeOptOuts, columnLayout, orderByDocumentPosition, collectGroupableLeafDefs, isProductionEnv } from './helpers/columnDefUtils';
import { columnRuleKeys } from './helpers/columnRuleUtils';
import { applyUpdater, clamp, focusables, locateAbsRow, firstFocusableDeep } from './helpers/indexMath';
import { pageSizeOptionsWith, warnUnusablePageSizeOptions } from './helpers/pageSizeOptions';
import { callRowClass } from './helpers/rowClass';
import { allRowsSelectedIn, someRowsSelectedIn, selectAllAllowed } from './helpers/selectAll';
import { resolveFollow, sameIdSequence } from './helpers/activeFollow';
import { escapeTsvField, serializeTsv, parseTsv, tileGridToBox, tileIndex } from './helpers/tsvGrid';
import { rangeFillTargets, fillPlan, fillDragCorners } from './helpers/rangeFill';
import { getDeep, replaceRowValue, indexOfRowIn, structurallyEqualRecord, replaceRowValues } from './helpers/rowValueUtils';
import { matchOption, selectCommitValue, selectShownValue } from './helpers/selectOption';
import { parseNumberDraft, numberSourceInvalid } from './helpers/numberDraft';
import { toIsoDateString } from './helpers/dateValue';
// table-core 9: constructTable + an opt-in feature set. buildTableFeatures (helpers/
// tableFeatures.ts) registers every feature DataTable uses, the row models (the held
// filtered/sorted wrappers among them), the filter/sort/aggregation registries and the vanilla
// reactivity binding. The row models live in that feature set, read once at construction —
// they are not table options, so the reFeed's setOptions does not re-pass them. Faceting is
// registered unconditionally and stays inert until a consumer reads a column facet via the
// getFaceted* $expose verbs or the #filter slot props, so byte-identical-off (req-10) holds; its
// unique values + min/max are CROSS-FILTERED (D-03 — rows passing all OTHER active column
// filters), and occurrence counts are deliberately NOT exposed (Array.from(map.keys()) — D-03).
import { constructTable, createFilteredRowModel, createSortedRowModel } from '@tanstack/table-core';
import { buildTableFeatures } from './helpers/tableFeatures';
import { installPageResetGuard, samePagination } from './helpers/pageResetGuard';
import { sliceEqual } from './helpers/sliceEqual';
// Vertical row windowing (phase 53). A3: this static import line is emitted UNCONDITIONALLY
// (virtual-core is a peer dep the consumer installs); byte-identical-off (req-1) is satisfied
// by ALL virtual-core RUNTIME references sitting behind `if ($props.virtual)` / a `virtualizer`
// guard so they never execute when off — the import token is the only static virtual-core
// presence. NO per-framework adapter (the codegen guard forbids @tanstack/<fw>-virtual).
import { Virtualizer, elementScroll as virtualElementScroll, observeElementRect, observeElementOffset, measureElement as measureVirtualElement } from '@tanstack/virtual-core';
import { createHoldController, viewStatesEqual, CLEAN_VIEW_STATE } from './helpers/heldView';

// S-9 (0.10.x patch): the row virtualizer's `measureElement` (the windowing partial takes it from
// the host). An open #detail panel is a sibling <tr> with no data-index, so virtual-core never
// counted it: the scroll height ran one panel taller than its total, and when the row left the
// window and the panel unmounted, the content jumped by the panel height. A row's size is now its
// own <tr> plus the detail <tr> right after it. A row measured with a panel is re-read from the
// DOM on the next sweep (not from virtual-core's cache), so closing the panel shrinks it again.
// The column virtualizer (horizontal) keeps virtual-core's own measure.

// C-09's value-equality guard. Imported HERE, in DataTable.rozie's OWN script, because that
// is where it is USED: a `.rzts` partial's import of a symbol the partial itself never
// references is dropped as unused, and the host script then reaches a free identifier. That
// failed at RUNTIME, not at compile time — `ReferenceError: columnSpecsEquivalent is not
// defined` on the first paste — which is the only way this class of mistake shows up.
import { columnSpecsEquivalent, ruleSignature, ruleParts, ruleSwapIsViewChange } from './helpers/columnDefUtils';

// The registry API handed to <Column> children (whole-object-replace — T-48-PP guard).

import type { Column as TableColumn, ColumnDef, ColumnFiltersState, ColumnOrderState, ColumnPinningState, ColumnSizingState, ExpandedState, GroupingState, PaginationState, RowSelectionState, ColumnVisibilityState, SortingState } from '@tanstack/table-core';
import type { DataTableLabels } from './helpers/labels';
// Bound locally for the `tsType:` keys below (the `export type { … } from` further down binds nothing).
import type { DataTableSelectionMode, DataTableInteractionMode, DataTableVirtual, DataTableColumnConfig, DataTableGetRowId, DataTableGetSubRows } from './helpers/publicTypes';

/** A cell position. `rowIndex` is the absolute display-order index: the row's position after sorting, filtering, grouping and expansion, before pagination. */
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
/** The `search-change` payload: the fresh global search string itself. */
export type DataTableSearchChangePayload = string;
/** The `column-search-change` payload: the fresh per-column filter array (`[{ id, value }]`) itself. */
export type DataTableColumnSearchChangePayload = ColumnFiltersState;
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
/** The `row-activate` payload. `row` is the original data object and `index` its absolute display-order index: the row's position after sorting, filtering, grouping and expansion, before pagination. */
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
  setPage(index: number): void;
  setPageSize(size: number): void;
}
/** The `#groupBar` slot context. `grouping` is the active grouping (column ids, outermost first); `groupableColumns` the columns that may be grouped. Pass `labels` to `<GroupBar>`. */
export interface DataTableGroupBarSlotContext {
  grouping: string[];
  groupableColumns: DataTableGroupableColumn[];
  applyGrouping: (cols: string[]) => void;
  clearGrouping: () => void;
  labels: DataTableLabels;
}
/** The `#selectAll` slot context (the header checkbox of `selectionMode="multiple"`). */
export interface DataTableSelectAllSlotContext {
  checked: boolean;
  indeterminate: boolean;
  toggle: (event: any) => void;
}
/** The `#placeholder` slot context: a not-yet-loaded row under `lazy` virtualization. `index` is the absolute display-order index: the row's position after sorting, filtering, grouping and expansion, before pagination (with lazy rows, the row's position in the `rowCount` row space). */
export interface DataTablePlaceholderSlotContext {
  index: number;
  columnId: string;
}
/** The `#selectCell` slot context (a row's selection checkbox). `row` is the original data object. */
export interface DataTableSelectCellSlotContext {
  row: any;
  checked: boolean;
  toggle: (event: any) => void;
}
/** The `#detail` slot context (the expanded detail row). `row` is the original data object. */
export interface DataTableDetailSlotContext {
  row: any;
}
/** The `#colHeader` (and `#colHeader-<columnId>`) slot context. */
export interface DataTableColHeaderSlotContext {
  columnId: string;
  column: TableColumn<any, any, unknown>;
  label: string;
}
/** The `#filter` (and `#filter-<columnId>`) slot context. `uniqueValues` / `minMax` are the column's faceted values; `setFilter` writes the column filter. */
export interface DataTableFilterSlotContext {
  columnId: string;
  value: any;
  uniqueValues: any[];
  minMax: [number, number] | null;
  columnLabel: string;
  setFilter: (columnId: string, value: any) => void;
  labels: DataTableLabels;
}
/** The `#cell` (and `#cell-<columnId>`) slot context. `row` is the original data object. */
export interface DataTableCellSlotContext {
  columnId: string;
  column: TableColumn<any, any, unknown>;
  row: any;
  value: any;
}
/** The `#editor` (and `#editor-<columnId>`) slot context. `commit(value)` saves the edit (`{ toRange: true }` writes it to every cell of the selected range); `cancel()` discards it. `typedText` is the text the user typed to open this editor (the opening key plus any keys typed before the editor took focus), or `null` when it was opened another way (F2, Enter, a click, a verb, a row edit); `value` stays the stored value. */
export interface DataTableEditorSlotContext {
  columnId: string;
  column: TableColumn<any, any, unknown>;
  row: any;
  value: any;
  commit: (value: any, options?: {
    toRange?: boolean;
  }) => void;
  cancel: () => void;
  columnLabel: string;
  autofocus: boolean;
  rangeSize: number;
  labels: DataTableLabels;
  typedText: string | null;
}
// DataTableLabels and DataTableCellsChangedOp are declared in helpers/labels.ts (next to the
// English defaults, which a type gate holds equal to them) so the drop-ins' label types can be
// built from the same public type. Re-exported here so every leaf entry exports them.
export type { DataTableCellsChangedOp, DataTableLabels } from './helpers/labels';
// The enum-like prop types and the `columns` config-entry types live in helpers/publicTypes.ts,
// beside the runtime lists a type gate holds them equal to, and Column.rozie imports them from
// there too. Re-exported here so every leaf entry exports them.
export type { DataTableSelectionMode, DataTableInteractionMode, DataTableVirtual, DataTableColumnPin, DataTableColumnPinInput, DataTableEditorType, DataTableColumnAlign, DataTableEditorOption, DataTableGetRowId, DataTableGetSubRows, DataTableValidate, DataTableFilterFn, DataTableSortingFn, DataTableAggregationFn, DataTableColumnOptions, DataTableLeafColumnConfig, DataTableGroupColumnConfig, DataTableColumnConfig } from './helpers/publicTypes';
/** The `labels` prop: any subset of `DataTableLabels`. A key left out, `null` or `undefined` keeps the English default. */
export type DataTableLabelsInput = { [K in keyof DataTableLabels]?: DataTableLabels[K] | null };
/** The `rowClass` prop: extra classes for a record row's `<tr>`. `row` is the original data object and `index` its absolute display-order index: the row's position after sorting, filtering, grouping and expansion, before pagination. Return a class string, an array of them, an object of `class: boolean`, or `undefined` for none. */
export type DataTableRowClass = (row: any, index: number) => string | string[] | Record<string, boolean> | undefined;

export interface RozieDataTableEventMap extends Omit<HTMLElementEventMap, 'active-cell-change' | 'cell-edit-commit' | 'expand-change' | 'search-change' | 'column-search-change' | 'group-change' | 'history-change' | 'page-change' | 'pin-change' | 'range-change' | 'reorder-change' | 'resize-change' | 'row-activate' | 'row-edit-commit' | 'selection-change' | 'sort-change' | 'visibility-change' | 'view-state-change' | 'visible-range-change' | 'data-change' | 'sorting-change' | 'global-filter-change' | 'column-filters-change' | 'pagination-change' | 'expanded-change' | 'grouping-change' | 'row-selection-change' | 'column-visibility-change' | 'column-sizing-change' | 'column-order-change' | 'column-pinning-change'> {
  'active-cell-change': CustomEvent<DataTableActiveCell>;
  'cell-edit-commit': CustomEvent<DataTableCellEditCommitPayload>;
  'expand-change': CustomEvent<ExpandedState>;
  'search-change': CustomEvent<DataTableSearchChangePayload>;
  'column-search-change': CustomEvent<DataTableColumnSearchChangePayload>;
  'group-change': CustomEvent<GroupingState>;
  'history-change': CustomEvent<DataTableHistoryChangePayload>;
  'page-change': CustomEvent<PaginationState>;
  'pin-change': CustomEvent<ColumnPinningState>;
  'range-change': CustomEvent<DataTableRangeChangePayload>;
  'reorder-change': CustomEvent<ColumnOrderState>;
  'resize-change': CustomEvent<ColumnSizingState>;
  'row-activate': CustomEvent<DataTableRowActivatePayload>;
  'row-edit-commit': CustomEvent<DataTableRowEditCommitPayload>;
  'selection-change': CustomEvent<RowSelectionState>;
  'sort-change': CustomEvent<SortingState>;
  'visibility-change': CustomEvent<ColumnVisibilityState>;
  'view-state-change': CustomEvent<DataTableViewState>;
  'visible-range-change': CustomEvent<DataTableVisibleRangeChangePayload>;
  'data-change': CustomEvent<any[]>;
  'sorting-change': CustomEvent<SortingState>;
  'global-filter-change': CustomEvent<string>;
  'column-filters-change': CustomEvent<ColumnFiltersState>;
  'pagination-change': CustomEvent<PaginationState>;
  'expanded-change': CustomEvent<ExpandedState>;
  'grouping-change': CustomEvent<GroupingState>;
  'row-selection-change': CustomEvent<RowSelectionState>;
  'column-visibility-change': CustomEvent<ColumnVisibilityState>;
  'column-sizing-change': CustomEvent<ColumnSizingState>;
  'column-order-change': CustomEvent<ColumnOrderState>;
  'column-pinning-change': CustomEvent<ColumnPinningState>;
}

const __rozieCtx_data_table_columns = createContext(Symbol.for("rozie:data-table:columns"));

interface RozieToolbarSlotCtx {
  globalFilter: string;
  setGlobalFilter: (value: string) => void;
  columns: Array<{
    id: string;
    label: string;
    visible: boolean;
    hideable: boolean;
  }>;
  toggleColumn: (columnId: string) => void;
}

interface RozieGroupBarSlotCtx {
  grouping: string[];
  groupableColumns: DataTableGroupableColumn[];
  applyGrouping: (cols: string[]) => void;
  clearGrouping: () => void;
  labels: DataTableLabels;
}

interface RozieSelectAllSlotCtx {
  checked: boolean;
  indeterminate: boolean;
  toggle: (event: any) => void;
}

interface RozieDynamicColHeaderSlotCtx {
  columnId: string;
  column: TableColumn<any, any, unknown>;
  label: string;
}

interface RozieDynamicFilterSlotCtx {
  columnId: string;
  value: any;
  uniqueValues: any[];
  minMax: [number, number] | null;
  columnLabel: string;
  setFilter: (columnId: string, value: any) => void;
  labels: DataTableLabels;
}

interface RoziePlaceholderSlotCtx {
  index: number;
  columnId: string;
}

interface RozieSelectCellSlotCtx {
  row: any;
  checked: boolean;
  toggle: (event: any) => void;
}

interface RozieDynamicCellSlotCtx {
  columnId: string;
  column: TableColumn<any, any, unknown>;
  row: any;
  value: any;
}

interface RozieDynamicEditorSlotCtx {
  columnId: string;
  column: TableColumn<any, any, unknown>;
  row: any;
  value: any;
  commit: (value: any, options?: {
    toRange?: boolean;
  }) => void;
  cancel: () => void;
  columnLabel: string;
  autofocus: boolean;
  typedText: string | null;
  rangeSize: number;
  labels: DataTableLabels;
}

interface RozieDetailSlotCtx {
  row: any;
}

interface RoziePagerSlotCtx {
  pageIndex: number;
  pageCount: number;
  pageSize: number;
  pageSizeOptions: number[];
  canPrev: boolean;
  canNext: boolean;
  prev: () => void;
  next: () => void;
  setPage: (index: number) => void;
  setPageSize: (size: number) => void;
}

interface RozieColHeaderSlotCtx {
  columnId: string;
  column: TableColumn<any, any, unknown>;
  label: string;
}

interface RozieFilterSlotCtx {
  columnId: string;
  value: any;
  uniqueValues: any[];
  minMax: [number, number] | null;
  columnLabel: string;
  setFilter: (columnId: string, value: any) => void;
  labels: DataTableLabels;
}

interface RozieCellSlotCtx {
  columnId: string;
  column: TableColumn<any, any, unknown>;
  row: any;
  value: any;
}

interface RozieEditorSlotCtx {
  columnId: string;
  column: TableColumn<any, any, unknown>;
  row: any;
  value: any;
  commit: (value: any, options?: {
    toRange?: boolean;
  }) => void;
  cancel: () => void;
  columnLabel: string;
  autofocus: boolean;
  typedText: string | null;
  rangeSize: number;
  labels: DataTableLabels;
}

@customElement('rozie-data-table')
export default class DataTable extends SignalWatcher(LitElement) {
  static shadowRootOptions: ShadowRootInit = { ...LitElement.shadowRootOptions, slotAssignment: 'manual' };

  static styles = css`
:host{display:contents}
:host {
  --rdt-color: var(--rozie-data-table-fg, var(--rdt-ds-fg));
  --rdt-select-accent: var(--rozie-data-table-select-accent, var(--rozie-data-table-accent, var(--rdt-ds-select-accent)));
  --rdt-border: 1px solid var(--rozie-data-table-border-color, var(--rdt-ds-border-color));
  --rdt-filter-border: 1px solid var(--rozie-data-table-control-border-color, var(--rdt-ds-control-border-color));
  --rdt-filter-radius: var(--rozie-data-table-radius, var(--rdt-ds-radius));
  --rdt-column-border: 1px solid var(--rozie-data-table-column-border-color, var(--rozie-data-table-border-color, var(--rdt-ds-column-border-color)));
  --rdt-pinned-bg: var(--rozie-data-table-pinned-bg, var(--rdt-ds-pinned-bg));
  --rdt-font: var(--rozie-data-table-font, var(--rdt-ds-font));
  --rdt-cell-padding: var(--rozie-data-table-cell-padding, var(--rdt-ds-cell-padding));
  --rdt-header-bg: var(--rozie-data-table-header-bg, var(--rdt-ds-header-bg));
  --rdt-header-weight: var(--rozie-data-table-header-weight, var(--rdt-ds-header-weight));
  --rdt-sort-ind-opacity: var(--rozie-data-table-sort-indicator-opacity, var(--rdt-ds-sort-indicator-opacity));
  --rdt-resize-grip-color: var(--rozie-data-table-resize-grip-color, var(--rdt-ds-resize-grip-color));
  --rdt-resize-grip-active: var(--rozie-data-table-resize-grip-active, var(--rozie-data-table-accent, var(--rdt-ds-resize-grip-active)));
  --rdt-pin-btn-active-bg: var(--rozie-data-table-pin-active-bg, var(--rdt-ds-pin-active-bg));
  --rdt-colvis-menu-bg: var(--rozie-data-table-menu-bg, var(--rdt-ds-menu-bg));
  --rdt-colvis-menu-shadow: var(--rozie-data-table-menu-shadow, var(--rdt-ds-menu-shadow));
  --rdt-colvis-menu-border: 1px solid var(--rozie-data-table-border-color, var(--rdt-ds-border-color));
  --rdt-colvis-menu-radius: var(--rozie-data-table-radius, var(--rdt-ds-radius));
  --rdt-colvis-summary-border: 1px solid var(--rozie-data-table-control-border-color, var(--rdt-ds-control-border-color));
  --rdt-colvis-summary-radius: var(--rozie-data-table-radius, var(--rdt-ds-radius));
  --rdt-page-btn-disabled-opacity: var(--rozie-data-table-disabled-opacity, var(--rdt-ds-disabled-opacity));
  --rdt-page-btn-border: 1px solid var(--rozie-data-table-control-border-color, var(--rdt-ds-control-border-color));
  --rdt-page-btn-radius: var(--rozie-data-table-radius, var(--rdt-ds-radius));
  --rdt-page-size-border: 1px solid var(--rozie-data-table-control-border-color, var(--rdt-ds-control-border-color));
  --rdt-page-size-radius: var(--rozie-data-table-radius, var(--rdt-ds-radius));
}
.rozie-data-table[data-rozie-s-d5dcab4c] {
  /* SEPARATE, not collapse. With collapsed borders the browser keeps a sticky cell's shared
     border in the scrolling grid, so a 1px line of scrolled content shows beside pinned
     columns and above the sticky header. Separate borders travel with their cell; zero
     spacing keeps lines 1px because each cell draws only its own sides (see the cell rule). */
  border-collapse: separate;
  border-spacing: 0;
  width: 100%;
  font: var(--rdt-font, 14px system-ui, sans-serif);
  color: var(--rdt-color, inherit);
}
.rozie-data-table.rdt-col-windowed[data-rozie-s-d5dcab4c] {
  table-layout: fixed;
}
.rozie-data-table.rdt-col-windowed[data-rozie-s-d5dcab4c] .rdt-th[data-rozie-s-d5dcab4c],
.rozie-data-table.rdt-col-windowed[data-rozie-s-d5dcab4c] .rdt-td[data-rozie-s-d5dcab4c] {
  box-sizing: border-box;
}
.rdt-sr-live[data-rozie-s-d5dcab4c] {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-cell-editor[data-rozie-s-d5dcab4c] {
  font: inherit;
  width: 100%;
  box-sizing: border-box;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-td[aria-invalid="true"][data-rozie-s-d5dcab4c] {
  outline: var(--rdt-invalid-outline, 2px solid #d33);
  outline-offset: -2px;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-td.rdt-in-range[data-rozie-s-d5dcab4c] {
  background: var(--rdt-range-bg, rgba(37, 99, 235, 0.12));
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-td.rdt-cell-active[data-rozie-s-d5dcab4c],
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-th.rdt-cell-active[data-rozie-s-d5dcab4c] {
  outline: var(--rdt-active-cell-outline, 2px solid #2563eb);
  outline-offset: -2px;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-td[data-rozie-s-d5dcab4c] {
  position: relative;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-fill-handle[data-rozie-s-d5dcab4c] {
  position: absolute;
  right: -3px;
  bottom: -3px;
  width: 8px;
  height: 8px;
  background: var(--rdt-fill-handle-bg, #2563eb);
  border: 1px solid #fff;
  cursor: crosshair;
  z-index: 1;
  touch-action: none;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-th[data-rozie-s-d5dcab4c],
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-td[data-rozie-s-d5dcab4c] {
  padding: var(--rdt-cell-padding, 0.5rem 0.75rem);
  text-align: left;
  /* Reset every side, then draw only the row line. Under separate borders each cell owns its
     lines, and the reset keeps a host's plain \`table td { border }\` rule from drawing a second
     set inside the table (this class-scoped rule outranks it). */
  border: 0;
  border-bottom: var(--rdt-border, 1px solid rgba(0, 0, 0, 0.08));
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-empty-cell[data-rozie-s-d5dcab4c] {
  padding: var(--rdt-cell-padding, 0.5rem 0.75rem);
  text-align: center;
  /* A literal, not a token: the muted look is the text's own, not a themeable surface. Hosts
     restyle the content through the #empty slot. */
  opacity: 0.7;
  border: 0;
  border-bottom: var(--rdt-border, 1px solid rgba(0, 0, 0, 0.08));
}
.rozie-data-table[aria-busy="true"][data-rozie-s-d5dcab4c] > .rdt-tbody[data-rozie-s-d5dcab4c] {
  opacity: 0.6;
}
.rdt-loading[data-rozie-s-d5dcab4c] {
  padding: var(--rdt-cell-padding, 0.5rem 0.75rem);
  font-family: var(--rdt-font, inherit);
  color: var(--rdt-color, inherit);
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-detail-cell[data-rozie-s-d5dcab4c] {
  border: 0;
}
.rozie-data-table.rdt-column-lines[data-rozie-s-d5dcab4c] .rdt-th[data-rozie-s-d5dcab4c],
.rozie-data-table.rdt-column-lines[data-rozie-s-d5dcab4c] .rdt-td[data-rozie-s-d5dcab4c],
.rozie-data-table.rdt-column-lines[data-rozie-s-d5dcab4c] .rdt-filter-cell[data-rozie-s-d5dcab4c],
.rozie-data-table.rdt-column-lines[data-rozie-s-d5dcab4c] .rdt-detail-cell[data-rozie-s-d5dcab4c],
.rozie-data-table.rdt-column-lines[data-rozie-s-d5dcab4c] .rdt-empty-cell[data-rozie-s-d5dcab4c] {
  border-inline-end: var(--rdt-column-border, 1px solid rgba(0, 0, 0, 0.08));
}
.rozie-data-table.rdt-column-lines[data-rozie-s-d5dcab4c] tr[data-rozie-s-d5dcab4c] > [data-rozie-s-d5dcab4c]:first-child:not(.rdt-col-spacer[data-rozie-s-d5dcab4c]),
.rozie-data-table.rdt-column-lines[data-rozie-s-d5dcab4c] tr[data-rozie-s-d5dcab4c] > .rdt-col-spacer[data-rozie-s-d5dcab4c]:first-child + *[data-rozie-s-d5dcab4c] {
  border-inline-start: var(--rdt-column-border, 1px solid rgba(0, 0, 0, 0.08));
}
.rozie-data-table.rdt-column-lines[data-rozie-s-d5dcab4c] .rdt-thead[data-rozie-s-d5dcab4c] > tr[data-rozie-s-d5dcab4c]:first-child > .rdt-th[data-rozie-s-d5dcab4c] {
  border-top: var(--rdt-column-border, 1px solid rgba(0, 0, 0, 0.08));
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-thead[data-rozie-s-d5dcab4c] .rdt-th[data-rozie-s-d5dcab4c] {
  font-weight: var(--rdt-header-weight, 600);
  /* OPAQUE default (was rgba(0,0,0,0.03)): a translucent header lets the scrolling body
     bleed through in sticky mode. #f7f7f7 is the visual equivalent of the old 3%-black
     tint over white, but solid. The three design-system themes already ship opaque
     header backgrounds; this makes the zero-config default consistent with them. */
  background: var(--rdt-header-bg, #f7f7f7);
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-sort-btn[data-rozie-s-d5dcab4c] {
  display: inline-flex;
  align-items: center;
  gap: var(--rdt-sort-gap, 0.35em);
  background: none;
  border: none;
  font: inherit;
  font-weight: inherit;
  color: inherit;
  cursor: pointer;
  padding: 0;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-sort-ind[data-rozie-s-d5dcab4c] {
  font-size: 0.8em;
  opacity: var(--rdt-sort-ind-opacity, 0.7);
}
.rozie-data-table.rdt-sticky[data-rozie-s-d5dcab4c] .rdt-thead[data-rozie-s-d5dcab4c] .rdt-th[data-rozie-s-d5dcab4c] {
  position: sticky;
  top: var(--rdt-sticky-top, 0);
  z-index: var(--rdt-sticky-z, 2);
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-scroll[data-rozie-s-d5dcab4c] {
  max-height: var(--rozie-data-table-max-height);
  overflow: auto;
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-group-bar-host[data-rozie-s-d5dcab4c] {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--rdt-group-bar-gap, 0.375rem);
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-group-token {
  display: inline-flex;
  align-items: center;
  padding: var(--rdt-group-token-pad, 0.125rem 0.5rem);
  border-radius: var(--rdt-group-token-radius, 999px);
  background: var(--rdt-group-token-bg, rgba(0, 0, 0, 0.06));
  font-size: var(--rdt-group-token-size, 0.8125em);
}
::part(group-token) {
  display: inline-flex;
  align-items: center;
  padding: var(--rdt-group-token-pad, 0.125rem 0.5rem);
  border-radius: var(--rdt-group-token-radius, 999px);
  background: var(--rdt-group-token-bg, rgba(0, 0, 0, 0.06));
  font-size: var(--rdt-group-token-size, 0.8125em);
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-group-header[data-rozie-s-d5dcab4c] {
  background: var(--rdt-group-header-bg, rgba(0, 0, 0, 0.025));
  font-weight: var(--rdt-group-header-weight, 600);
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-group-toggle[data-rozie-s-d5dcab4c] {
  margin-right: var(--rdt-group-toggle-gap, 0.375rem);
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-group-count[data-rozie-s-d5dcab4c] {
  margin-left: var(--rdt-group-count-gap, 0.375rem);
  opacity: var(--rdt-group-count-opacity, 0.65);
  font-weight: 400;
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] {
  display: flex;
  flex-direction: column;
  gap: var(--rdt-chrome-gap, 0.5rem);
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-skeleton[data-rozie-s-d5dcab4c] {
  /* inline-block on the cell's own line box, exactly like a text value (a block box was 2px
     short of a text row). */
  display: inline-block;
  width: 100%;
  vertical-align: baseline;
  border-radius: 4px;
  background: color-mix(in srgb, currentColor 12%, transparent);
  color: transparent;
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-toolbar[data-rozie-s-d5dcab4c] {
  display: flex;
  gap: var(--rdt-toolbar-gap, 0.5rem);
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-global-filter[data-rozie-s-d5dcab4c],
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-col-filter {
  font: inherit;
  /* border-box so the padding + border count INSIDE the declared width — without it
     the col-filter's \`width: 100%\` + padding overflows its (constrained) header cell. */
  box-sizing: border-box;
  padding: var(--rdt-filter-padding, 0.25rem 0.5rem);
  border: var(--rdt-filter-border, 1px solid rgba(0, 0, 0, 0.2));
  border-radius: var(--rdt-filter-radius, 4px);
  background: var(--rdt-filter-bg, transparent);
  color: inherit;
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-col-filter {
  display: block;
  margin-top: var(--rdt-col-filter-gap, 0.25rem);
  width: 100%;
  font-weight: normal;
}
::part(col-filter) {
  font: inherit;
  box-sizing: border-box;
  padding: var(--rdt-filter-padding, 0.25rem 0.5rem);
  border: var(--rdt-filter-border, 1px solid rgba(0, 0, 0, 0.2));
  border-radius: var(--rdt-filter-radius, 4px);
  background: var(--rdt-filter-bg, transparent);
  color: inherit;
  display: block;
  margin-top: var(--rdt-col-filter-gap, 0.25rem);
  width: 100%;
  font-weight: normal;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-filter-row[data-rozie-s-d5dcab4c] {
  background: var(--rdt-filter-row-bg, rgba(0, 0, 0, 0.015));
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-th[data-rozie-s-d5dcab4c],
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-filter-cell[data-rozie-s-d5dcab4c],
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-td[data-rozie-s-d5dcab4c] {
  box-sizing: border-box;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-td.rdt-td[data-rozie-s-d5dcab4c] {
  background-color: var(--rdt-pinned-bg, #fff);
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-group-header[data-rozie-s-d5dcab4c] > .rdt-td.rdt-td[data-rozie-s-d5dcab4c] {
  background: linear-gradient(var(--rdt-group-header-bg, rgba(0, 0, 0, 0.025)), var(--rdt-group-header-bg, rgba(0, 0, 0, 0.025))), var(--rdt-pinned-bg, #fff);
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-filter-cell.rdt-filter-cell[data-rozie-s-d5dcab4c] {
  background: linear-gradient(var(--rdt-filter-row-bg, rgba(0, 0, 0, 0.015)), var(--rdt-filter-row-bg, rgba(0, 0, 0, 0.015))), var(--rdt-pinned-bg, #fff);
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-td.rdt-td.rdt-in-range[data-rozie-s-d5dcab4c] {
  background: linear-gradient(var(--rdt-range-bg, rgba(37, 99, 235, 0.12)), var(--rdt-range-bg, rgba(37, 99, 235, 0.12))), var(--rdt-pinned-bg, #fff);
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-filter-cell[data-rozie-s-d5dcab4c] {
  padding: var(--rdt-filter-cell-padding, 0.35rem 0.75rem);
  border: 0;
  border-bottom: var(--rdt-border, 1px solid rgba(0, 0, 0, 0.08));
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-filter-row[data-rozie-s-d5dcab4c] .rdt-col-filter {
  font-size: var(--rdt-filter-row-input-size, 0.9em);
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-pagination[data-rozie-s-d5dcab4c] {
  display: flex;
  align-items: center;
  gap: var(--rdt-pagination-gap, 0.5rem);
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-page-btn[data-rozie-s-d5dcab4c] {
  font: inherit;
  cursor: pointer;
  padding: var(--rdt-page-btn-padding, 0.25rem 0.6rem);
  border: var(--rdt-page-btn-border, 1px solid rgba(0, 0, 0, 0.2));
  border-radius: var(--rdt-page-btn-radius, 4px);
  background: var(--rdt-page-btn-bg, transparent);
  color: inherit;
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-page-btn[data-rozie-s-d5dcab4c]:disabled {
  opacity: var(--rdt-page-btn-disabled-opacity, 0.4);
  cursor: default;
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-page-status[data-rozie-s-d5dcab4c] {
  font-size: var(--rdt-page-status-size, 0.9em);
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-page-size[data-rozie-s-d5dcab4c] {
  font: inherit;
  padding: var(--rdt-page-size-padding, 0.2rem 0.4rem);
  border: var(--rdt-page-size-border, 1px solid rgba(0, 0, 0, 0.2));
  border-radius: var(--rdt-page-size-radius, 4px);
  background: var(--rdt-page-size-bg, transparent);
  color: inherit;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-th[data-rozie-s-d5dcab4c] {
  position: relative;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-resize-handle[data-rozie-s-d5dcab4c] {
  position: absolute;
  top: 0;
  right: 0;
  height: 100%;
  width: var(--rdt-resize-handle-width, 6px);
  padding: 0;
  border: none;
  background: none;
  cursor: col-resize;
  touch-action: none;
  user-select: none;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-resize-grip[data-rozie-s-d5dcab4c] {
  display: block;
  width: var(--rdt-resize-grip-width, 2px);
  height: 100%;
  margin: 0 auto;
  background: var(--rdt-resize-grip-color, rgba(0, 0, 0, 0.12));
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-resize-handle[data-rozie-s-d5dcab4c]:hover .rdt-resize-grip[data-rozie-s-d5dcab4c],
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-th-resizing[data-rozie-s-d5dcab4c] .rdt-resize-grip[data-rozie-s-d5dcab4c] {
  background: var(--rdt-resize-grip-active, rgba(0, 0, 0, 0.4));
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-col-menu-trigger[data-rozie-s-d5dcab4c] {
  font: inherit;
  font-size: var(--rdt-col-menu-trigger-size, 0.9em);
  line-height: 1;
  cursor: pointer;
  margin-left: var(--rdt-col-menu-trigger-margin, 0.35em);
  padding: var(--rdt-col-menu-trigger-padding, 0.15em 0.4em);
  border: var(--rdt-col-menu-trigger-border, 1px solid rgba(0, 0, 0, 0.15));
  border-radius: var(--rdt-col-menu-trigger-radius, 3px);
  background: var(--rdt-col-menu-trigger-bg, transparent);
  color: inherit;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-col-menu-trigger[data-rozie-s-d5dcab4c]:hover {
  background: var(--rdt-col-menu-trigger-hover-bg, rgba(0, 0, 0, 0.06));
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-col-menu-trigger[data-rozie-s-d5dcab4c]:focus-visible {
  outline: var(--rdt-col-menu-trigger-focus-outline, 2px solid #2563eb);
  outline-offset: 1px;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-col-menu[data-rozie-s-d5dcab4c] {
  display: flex;
  flex-direction: column;
  gap: var(--rdt-col-menu-item-gap, 0.15rem);
  min-width: var(--rdt-col-menu-min-width, 9rem);
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-col-menu-item[data-rozie-s-d5dcab4c] {
  display: block;
  width: 100%;
  text-align: left;
  font: inherit;
  cursor: pointer;
  padding: var(--rdt-col-menu-item-padding, 0.35em 0.6em);
  border: none;
  border-radius: var(--rdt-col-menu-item-radius, 3px);
  background: none;
  color: inherit;
  white-space: nowrap;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-col-menu-item[data-rozie-s-d5dcab4c]:hover {
  background: var(--rdt-col-menu-item-hover-bg, rgba(0, 0, 0, 0.06));
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-col-menu-item[aria-pressed='true'][data-rozie-s-d5dcab4c] {
  background: var(--rdt-pin-btn-active-bg, rgba(0, 0, 0, 0.1));
  font-weight: 700;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-col-menu-sep[data-rozie-s-d5dcab4c] {
  margin: var(--rdt-col-menu-sep-margin, 0.25rem 0);
  border: none;
  border-top: var(--rdt-col-menu-sep-border, 1px solid rgba(0, 0, 0, 0.1));
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-colvis[data-rozie-s-d5dcab4c] {
  position: relative;
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-colvis-summary[data-rozie-s-d5dcab4c] {
  cursor: pointer;
  font: inherit;
  /* Own the margin too: content-site typography styles bare \`summary\` (VitePress sets
     \`margin: 16px 0\`), which grew the <details> and stretched the toolbar's search input. */
  margin: 0;
  padding: var(--rdt-colvis-summary-padding, 0.25rem 0.6rem);
  border: var(--rdt-colvis-summary-border, 1px solid rgba(0, 0, 0, 0.2));
  border-radius: var(--rdt-colvis-summary-radius, 4px);
  list-style: none;
  user-select: none;
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-colvis-menu[data-rozie-s-d5dcab4c] {
  position: absolute;
  z-index: var(--rdt-colvis-menu-z, 5);
  margin-top: var(--rdt-colvis-menu-gap, 0.25rem);
  padding: var(--rdt-colvis-menu-padding, 0.4rem 0.6rem);
  display: flex;
  flex-direction: column;
  gap: var(--rdt-colvis-item-gap, 0.25rem);
  border: var(--rdt-colvis-menu-border, 1px solid rgba(0, 0, 0, 0.15));
  border-radius: var(--rdt-colvis-menu-radius, 4px);
  background: var(--rdt-colvis-menu-bg, #fff);
  box-shadow: var(--rdt-colvis-menu-shadow, 0 2px 8px rgba(0, 0, 0, 0.12));
}
.rozie-data-table-wrap[data-rozie-s-d5dcab4c] .rdt-colvis-item[data-rozie-s-d5dcab4c] {
  display: flex;
  align-items: center;
  gap: var(--rdt-colvis-label-gap, 0.4em);
  cursor: pointer;
  white-space: nowrap;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-select-th[data-rozie-s-d5dcab4c],
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-select-td[data-rozie-s-d5dcab4c] {
  width: var(--rdt-select-col-width, 44px);
  text-align: var(--rdt-select-col-align, center);
  white-space: nowrap;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-expander-th[data-rozie-s-d5dcab4c],
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-expander-td[data-rozie-s-d5dcab4c] {
  width: var(--rdt-expander-col-width, 40px);
  text-align: var(--rdt-expander-col-align, center);
  white-space: nowrap;
}
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="1"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before,
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="2"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before,
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="3"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before,
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="4"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before,
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="5"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before,
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="6"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before,
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="7"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before,
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="8"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before {
  content: '';
  display: inline-block;
  vertical-align: middle;
}
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="1"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before {
  width: calc(1 * var(--rdt-tree-indent, 1.25rem));
}
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="2"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before {
  width: calc(2 * var(--rdt-tree-indent, 1.25rem));
}
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="3"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before {
  width: calc(3 * var(--rdt-tree-indent, 1.25rem));
}
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="4"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before {
  width: calc(4 * var(--rdt-tree-indent, 1.25rem));
}
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="5"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before {
  width: calc(5 * var(--rdt-tree-indent, 1.25rem));
}
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="6"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before {
  width: calc(6 * var(--rdt-tree-indent, 1.25rem));
}
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="7"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before {
  width: calc(7 * var(--rdt-tree-indent, 1.25rem));
}
.rozie-data-table[data-rozie-s-d5dcab4c] tbody[data-rozie-s-d5dcab4c] tr[data-depth="8"][data-rozie-s-d5dcab4c] > .rdt-expander-td[data-rozie-s-d5dcab4c] + .rdt-td[data-rozie-s-d5dcab4c]::before {
  width: calc(8 * var(--rdt-tree-indent, 1.25rem));
}
.rozie-data-table[role="grid"][data-rozie-s-d5dcab4c] {
  user-select: none;
}
.rozie-data-table[role="grid"][data-rozie-s-d5dcab4c] input[data-rozie-s-d5dcab4c],
.rozie-data-table[role="grid"][data-rozie-s-d5dcab4c] textarea[data-rozie-s-d5dcab4c],
.rozie-data-table[role="grid"][data-rozie-s-d5dcab4c] select[data-rozie-s-d5dcab4c],
.rozie-data-table[role="grid"][data-rozie-s-d5dcab4c] [contenteditable="true"][data-rozie-s-d5dcab4c] {
  user-select: text;
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-select-all[data-rozie-s-d5dcab4c],
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-select-row[data-rozie-s-d5dcab4c] {
  cursor: pointer;
  accent-color: var(--rdt-select-accent, currentColor);
}
.rozie-data-table[data-rozie-s-d5dcab4c] .rdt-row-pinned[data-rozie-s-d5dcab4c] {
  overflow-anchor: none;
}
`;

  /**
   * The row data — `model: true`, so a committed cell/row edit writes a **fresh** array back through the two-way `data` binding; a one-way `:data` stays uncontrolled (edits are kept internally). On React and Solid the uncontrolled form is `defaultData` with no `data` prop. A stable reference per Rozie's setup-once model — fed directly into table-core (never map/cloned in the watcher).
   * @example
   * <rozie-data-table .data=${rows} @data-change=${…} .columns=${cols}></rozie-data-table>
   */
  @property({ type: Array, attribute: 'data' }) _data_attr: any[] = [];
  private _dataControllable = createLitControllableProperty<any[]>({ host: this, eventName: 'data-change', defaultValue: [], initialControlledValue: undefined });
  /**
   * Config-array column fallback (lower precedence than `<Column>` children). A leaf entry needs `field` or `id` and accepts: `id`, `field`, `header`, `sortable`, `filterable`, `filterFn`, `sortingFn`, `pinned`, `width` (px), `minWidth` / `maxWidth` (px), `align`, `disableResize`, `disableHiding`, `disablePinning`, `disableGrouping`, `aggregationFn`, `editable`, `editor`, `editorOptions`, `validate`. A group entry takes only `id`, `header` and `columns` (its children, entries of this same shape) and needs `id` or `header`; leaf options on a group are a type error (the runtime always ignored them), and a group with neither `id` nor `header` is dropped. `filterFn`/`sortingFn` take a table-core built-in name or a custom function. An unrecognised key is ignored and logs a `console.warn` in development builds (silent in production). Columns may come from this array, from `<Column>` children, or both (id-keyed last-write-wins union). A `pinned` value of `'start'` or `'end'` is applied once as the table's initial `columnPinning` state — identical to `<Column pinned>` — which also REORDERS that column, since table-core orders visible cells `[start-pinned, center, end-pinned]`. Start and end are logical edges: under `dir="rtl"` the start rail is on the right. The older `'left'` / `'right'` are still accepted (as `'start'` / `'end'`) with a development-build deprecation warning, and stop working in 2.0. A consumer who has already expressed a pin (an initial two-way `columnPinning` model value or an interactive pin) owns the slice and this declaration is ignored.
   */
  @property({ type: Array }) columns: DataTableColumnConfig[] = [];
  /**
   * Row-selection mode: `'none'` | `'single'` | `'multiple'`. `'multiple'` auto-injects a leading checkbox column with a select-all header.
   */
  @property({ type: String, reflect: true, attribute: 'selection-mode' }) selectionMode: DataTableSelectionMode = 'none';
  /**
   * `SortingState` — `[{ id, desc }]`. Uncontrolled fallback when unbound. Two-way: writes funnel a fresh value through the `sort-change` event regardless of binding.
   */
  @property({ type: Array, attribute: 'sorting' }) _sorting_attr: SortingState = [];
  private _sortingControllable = createLitControllableProperty<SortingState>({ host: this, eventName: 'sorting-change', defaultValue: [], initialControlledValue: undefined });
  /**
   * The global search string — narrows all columns. Feeds `getFilteredRowModel()`. Notification event: `search-change`. Two-way: fires `search-change` regardless of binding.
   */
  @property({ type: String, attribute: 'global-filter' }) _globalFilter_attr: string = '';
  private _globalFilterControllable = createLitControllableProperty<string>({ host: this, eventName: 'global-filter-change', defaultValue: '', initialControlledValue: undefined });
  /**
   * `ColumnFiltersState` — `[{ id, value }]` per-column narrowing (gated by each column's `filterable`). Two-way: whole-array replace on write, fires `column-search-change`.
   */
  @property({ type: Array, attribute: 'column-filters' }) _columnFilters_attr: ColumnFiltersState = [];
  private _columnFiltersControllable = createLitControllableProperty<ColumnFiltersState>({ host: this, eventName: 'column-filters-change', defaultValue: [], initialControlledValue: undefined });
  /**
   * `{ pageIndex, pageSize }`. Defaults to `{ pageIndex: 0, pageSize: 10 }`; feeds the prev/next + page-size chrome (and `getPaginatedRowModel()`). Two-way: funnels a fresh object through `page-change`.
   */
  @property({ type: Object, attribute: 'pagination' }) _pagination_attr: PaginationState = {
  pageIndex: 0,
  pageSize: 10
};
  private _paginationControllable = createLitControllableProperty<PaginationState>({ host: this, eventName: 'pagination-change', defaultValue: {
  pageIndex: 0,
  pageSize: 10
}, initialControlledValue: undefined });
  /**
   * Server-side hook: sets `manualPagination` / `manualFiltering` / `manualSorting` so table-core trusts the consumer-supplied rows and only emits the change events (the consumer fetches each page).
   */
  @property({ type: Boolean, reflect: true }) manual: boolean = false;
  /**
   * Total server-side row count for `manual` pagination; lets the table compute page count when it doesn't hold the full dataset.
   */
  @property({ type: Number, reflect: true, attribute: 'row-count' }) rowCount: number | null = null;
  /**
   * Explicit total page count for `manual` pagination; overrides rowCount-derived count.
   */
  @property({ type: Number, reflect: true, attribute: 'page-count' }) pageCount: number | null = null;
  /**
   * Hide the toolbar above the table (the search box and the Columns menu). Default `false`. The `globalFilter` model still filters rows.
   */
  @property({ type: Boolean, reflect: true, attribute: 'disable-toolbar' }) disableToolbar: boolean = false;
  /**
   * Hide both column menus: the toolbar Columns menu (show/hide columns) and the ⋯ options menu in each header (pin and hide). Default `false`. The search box stays; the `columnVisibility` / `columnPinning` models and the `toggleColumnVisibility()` / `pinColumn()` handle verbs still work.
   */
  @property({ type: Boolean, reflect: true, attribute: 'disable-column-menu' }) disableColumnMenu: boolean = false;
  /**
   * Hide the pager controls (Prev / Next, the page status and the rows-per-page select). Default `false`. Pagination still applies, so the body shows one page of `pageSize` rows; to show every row, set a `pageSize` at least as large as the data. Drive the page yourself through the `pagination` model or the `setPage()` / `setPageSize()` handle verbs.
   */
  @property({ type: Boolean, reflect: true, attribute: 'disable-pager' }) disablePager: boolean = false;
  /**
   * The choices in the rows-per-page select, as positive whole numbers. Default `[10, 25, 50, 100]`. If the current page size is not in the list it is added, and the list is shown in ascending order.
   * @example
   * <rozie-data-table .data=${rows} .pageSizeOptions=${[5, 20, 50]}></rozie-data-table>
   */
  @property({ type: Array, attribute: 'page-size-options' }) pageSizeOptions: any[] = [10, 25, 50, 100];
  /**
   * Replaces the text the table renders on its own: the search box and Columns menu, header menu items and button names, checkbox and expander names, the pager, and the screen-reader announcements. Pass any subset of `DataTableLabels` (typed `DataTableLabelsInput`); keys you leave out keep the English default. Text with a number or a name is a function (`pageStatus: (page, pageCount) => …`), so a translation can change the word order. Binding a new object updates the text in place, without a remount; on Vue, Svelte and Solid a key changed in place on a reactive object also updates it, while React, Angular and Lit need a new object. Text inside your own slots is yours. Define the object in your script and bind it (Angular templates reject inline arrow functions).
   * @example
   * <rozie-data-table .data=${rows} .labels=${labels}></rozie-data-table>
   */
  @property({ type: Object }) labels: DataTableLabelsInput | null = null;
  /**
   * Show the loading indicator (the `#loadingIndicator` slot, default text `labels.loading`) above the table and set `aria-busy="true"` on the `<table>`. Rows already rendered stay in place (dimmed); while `loading` is true the empty state is not shown. Default `false`.
   */
  @property({ type: Boolean, reflect: true }) loading: boolean = false;
  /**
   * Extra classes for each record row's `<tr>`: `(row, index) => string | string[] | Record<string, boolean> | undefined`, where `row` is the original data object and `index` its absolute display-order index: the row's position after sorting, filtering, grouping and expansion, before pagination (the same index `row-activate` reports). Group header rows and lazy placeholder rows never get it. Returning `undefined` adds nothing; a function that throws adds nothing (with one console warning outside production). Define the function in your script and bind it (Angular templates reject inline arrow functions).
   * @example
   * <rozie-data-table .data=${rows} .rowClass=${rowClass}></rozie-data-table>
   */
  @property({ type: Object, attribute: 'row-class' }) rowClass: DataTableRowClass | null = null;
  /**
   * Opt-in **expandable rows**. When `true`, a leading chevron expander column auto-injects (after the select column) and `getExpandedRowModel` activates; default `false` is byte-identical-off. Every row can expand to reveal a `#detail` panel unless `getSubRows` is supplied (then only rows with children expand). Pass `expandable` as a real boolean — a valueless attribute only coerces to `true` on Vue and Lit.
   */
  @property({ type: Boolean, reflect: true }) expandable: boolean = false;
  /**
   * `ExpandedState` — `{ [rowId]: true }`, or the `true` literal after `expandAll` (declared `type: [Object, Boolean]`). Multi-expand (multiple rows open at once). Surfaces through `expand-change`; defaults to `{}` (nothing expanded). When grouping is active and `expanded` is still empty and untouched, group subtrees auto-expand.
   */
  @property({ type: Object, attribute: 'expanded' }) _expanded_attr: ExpandedState = {};
  private _expandedControllable = createLitControllableProperty<ExpandedState>({ host: this, eventName: 'expanded-change', defaultValue: {}, initialControlledValue: undefined });
  /**
   * Row identity `(originalRow, index, parentRow?) => string | number` — the key `rowSelection`, `expanded` and the per-row caches use. Default null → table-core keys rows by position (`"0"`, `"1"`, … and `"0.1"` for sub-rows), so inserting or removing rows above a selected or expanded row moves that state onto whatever row now sits at its index. Supply it whenever rows can be added or removed while state is held (server push, live lists); the result is coerced to a string.
   */
  @property({ type: Function, attribute: 'get-row-id' }) getRowId: DataTableGetRowId | null = null;
  /**
   * Table-level child-row accessor `(originalRow, index) => TData[] | undefined` that drives nested sub-rows. When supplied (with `expandable`), table-core flattens the hierarchy and the expand seam reveals depth-indented child rows. Null → the `#detail` scoped slot is the expand mode.
   */
  @property({ type: Function, attribute: 'get-sub-rows' }) getSubRows: DataTableGetSubRows | null = null;
  /**
   * Opt-in gate for the **headless `#groupBar`** host region. Default `false` is byte-identical-off. `getGroupedRowModel` is wired unconditionally (inert when `grouping` is empty), so grouping is driven by the `grouping` model; this flag only gates the consumer-facing group-bar surface (the component ships **no** built-in drag UI).
   */
  @property({ type: Boolean, reflect: true }) groupable: boolean = false;
  /**
   * `GroupingState` — an ordered `string[]` of column ids (multi-column → nested groups, e.g. `['region','category']`). An empty/unbound list is ungrouped (byte-identical-off). Group-header rows are collapsible (they ride the expand model). Surfaces through `group-change`; defaults to `[]`. All reads are null-guarded, so table-core still receives an array.
   */
  @property({ type: Array, attribute: 'grouping' }) _grouping_attr: GroupingState = [];
  private _groupingControllable = createLitControllableProperty<GroupingState>({ host: this, eventName: 'grouping-change', defaultValue: [], initialControlledValue: undefined });
  /**
   * `RowSelectionState` — `{ [rowId]: true }`. Checkbox-only toggle (the row body does not select). Driven by the `selectionMode` chrome. Two-way: fires `selection-change` regardless of binding.
   */
  @property({ type: Object, attribute: 'row-selection' }) _rowSelection_attr: RowSelectionState = {};
  private _rowSelectionControllable = createLitControllableProperty<RowSelectionState>({ host: this, eventName: 'row-selection-change', defaultValue: {}, initialControlledValue: undefined });
  /**
   * `ColumnVisibilityState` — `{ [columnId]: boolean }`. Hidden columns drop automatically from header + body. Two-way: funnels a fresh object through `visibility-change`.
   */
  @property({ type: Object, attribute: 'column-visibility' }) _columnVisibility_attr: ColumnVisibilityState = {};
  private _columnVisibilityControllable = createLitControllableProperty<ColumnVisibilityState>({ host: this, eventName: 'column-visibility-change', defaultValue: {}, initialControlledValue: undefined });
  /**
   * `ColumnSizingState` — `{ [columnId]: number }`. Driven live by the pointer-drag resize handle (`columnResizeMode: 'onChange'`). Two-way: fires `resize-change`.
   */
  @property({ type: Object, attribute: 'column-sizing' }) _columnSizing_attr: ColumnSizingState = {};
  private _columnSizingControllable = createLitControllableProperty<ColumnSizingState>({ host: this, eventName: 'column-sizing-change', defaultValue: {}, initialControlledValue: undefined });
  /**
   * `ColumnOrderState` — `string[]`. A fresh order array on reorder (never an in-place splice). Two-way: fires `reorder-change`.
   */
  @property({ type: Array, attribute: 'column-order' }) _columnOrder_attr: ColumnOrderState = [];
  private _columnOrderControllable = createLitControllableProperty<ColumnOrderState>({ host: this, eventName: 'column-order-change', defaultValue: [], initialControlledValue: undefined });
  /**
   * `ColumnPinningState` — `{ start: string[], end: string[] }`. Start and end are logical edges: under `dir="rtl"` the start rail is on the right. Pinned columns get `position: sticky` + computed `inset-inline-start` / `inset-inline-end` offsets. Defaults to `{ start: [], end: [] }`. An older `{ left, right }` value is still accepted (read as `{ start, end }`) with a development-build deprecation warning, and stops working in 2.0; `pin-change` and the two-way value always use `{ start, end }`. Two-way: fires `pin-change`.
   */
  @property({ type: Object, attribute: 'column-pinning' }) _columnPinning_attr: ColumnPinningState = {
  start: [],
  end: []
};
  private _columnPinningControllable = createLitControllableProperty<ColumnPinningState>({ host: this, eventName: 'column-pinning-change', defaultValue: {
  start: [],
  end: []
}, initialControlledValue: undefined });
  /**
   * Pure-CSS sticky header: the `<thead>` sticks to the top of the scroll container.
   */
  @property({ type: Boolean, reflect: true, attribute: 'sticky-header' }) stickyHeader: boolean = false;
  /**
   * Draw a line between columns, plus an outer line at the start of each row and above the header row. The colour follows `--rozie-data-table-border-color` unless `--rozie-data-table-column-border-color` is set. Each line takes 1px inside the cell, so outside column windowing a column renders 1px wider than without lines; pinned and windowed columns keep their declared width.
   */
  @property({ type: Boolean, reflect: true, attribute: 'column-lines' }) columnLines: boolean = false;
  /**
   * `'table'` (default, row-oriented, byte-behaviorally identical to a plain accessible table) | `'grid'` — lights up the full WAI-ARIA **[grid interaction mode](/components/data-table-grid-mode)**: `role="grid"`, a roving single tab-stop, 2-D APG arrow-key cell navigation, range selection, and clipboard support.
   */
  @property({ type: String, reflect: true, attribute: 'interaction-mode' }) interactionMode: DataTableInteractionMode = 'table';
  /**
   * Grid mode only. When `true`, a plain click on an **editable** cell opens its editor immediately (single-click-to-edit) instead of just activating the cell. Default `false` keeps click-to-activate (double-click opens the editor). Shift+click (range selection) and clicks on non-editable cells are unaffected.
   */
  @property({ type: Boolean, reflect: true, attribute: 'single-click-edit' }) singleClickEdit: boolean = false;
  /**
   * Grid mode. When `true`, every committed data mutation (cell/row edit, paste, fill, cut, clear) becomes one undo step: Ctrl/Cmd+Z undoes, Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z redoes. Default `false` records no history and Ctrl+Z/Y are inert.
   */
  @property({ type: Boolean, reflect: true }) undoable: boolean = false;
  /**
   * The maximum number of undo steps retained (oldest evicted past this depth). Only consulted when `undoable` is `true`.
   */
  @property({ type: Number, reflect: true, attribute: 'undo-limit' }) undoLimit: number = 100;
  /**
   * When `true`, the table holds its current view through its own writes (edit, paste, fill, range fill, cut, clear, the boolean toggle, undo and redo): rows keep the membership and order they had before the write and new values render in place, so an edited row does not jump or vanish under an active sort or filter. The view is re-derived (and both mismatch counts reset to 0) when `sorting`, `columnFilters` or `globalFilter` change, when `refreshView()` is called, when the dataset is swapped externally, or when `holdView` is toggled. Paging, page size, column visibility/order/pinning/sizing and expanding rows move through the held rows; a table write or `refreshView()` never changes the page (a sort, filter or grouping change returns to the first page). Falls back to live behaviour (with one console warning) while grouping is active, in `manual` mode, or with tree data (`getSubRows`). Passing a fresh `data` array that did not come from the table (for example reloading from the server after a save) is an external swap: it re-derives the view and clears undo history. Track mismatches with `view-state-change` / `getViewState()`.
   */
  @property({ type: Boolean, reflect: true, attribute: 'hold-view' }) holdView: boolean = false;
  /**
   * Opt-in windowing grammar: `false` (default, off — byte-identical to a non-virtual table) | `true` or `'rows'` (vertical row windowing; `true` is byte-behavior-identical to every existing consumer, zero churn) | `'columns'` (horizontal column windowing) | `'both'` (both axes windowed). Row windowing renders only the visible slice of rows inside a bounded `rdt-scroll` container (with leading/trailing spacer rows preserving total scroll height), windowing over the full filtered + sorted (pre-pagination) model and suppressing the client pagination chrome. Column windowing renders only the visible slice of leaf columns inside the same `rdt-scroll` container. An unrecognised string behaves as `false`. Choose it when the table mounts: changing `virtual` afterwards is not supported (remount the table instead).
   */
  @property({ converter: { fromAttribute: (v: string | null) => (v === null ? false : v === 'true' ? true : v === 'false' ? false : v === '' ? true : v) } }) virtual: DataTableVirtual = false;
  /**
   * Estimated row height (px) — the first-paint seed for the windowing engine before any row has been measured. Only consulted when rows are windowed. When `autoMeasure` is `true`, later renders progressively refine the estimate from measured content; when `autoMeasure` is `false` this remains the explicit override for every render.
   */
  @property({ type: Number, reflect: true, attribute: 'estimate-row-height' }) estimateRowHeight: number = 40;
  /**
   * Opt-in content-driven row-size estimation. When `true`, the windowing engine feeds `estimateSize()` a running mean of measured row heights instead of the fixed `estimateRowHeight` seed, so `getTotalSize()` converges to the true content total on a large table with variable-height rows. Falls back to `estimateRowHeight` before any row has been measured. Default `false` keeps the estimate fixed at `estimateRowHeight` for every render (today's behavior).
   */
  @property({ type: Boolean, reflect: true, attribute: 'auto-measure' }) autoMeasure: boolean = false;
  private _dataDefault = signal<any[]>([]);
  private _sortingDefault = signal<any[]>([]);
  private _globalFilterDefault = signal('');
  private _columnFiltersDefault = signal<any[]>([]);
  private _paginationDefault = signal({
  pageIndex: 0,
  pageSize: 10
});
  private _rowSelectionDefault = signal<any>({});
  private _expandedDefault = signal<any>({});
  private _groupingDefault = signal<any[]>([]);
  private _columnVisibilityDefault = signal<any>({});
  private _columnSizingDefault = signal<any>({});
  private _columnOrderDefault = signal<any[]>([]);
  private _columnPinningDefault = signal({
  start: [],
  end: []
});
  private _columnSizingInfo = signal({
  startOffset: null,
  startSize: null,
  deltaOffset: null,
  deltaPercentage: null,
  isResizingColumn: false,
  columnSizingStart: []
});
  private _colReg = signal<any>({});
  private _rows = signal<any[]>([]);
  private _headerGroups = signal<any[]>([]);
  private _rowModelVer = signal(0);
  private _windowVer = signal(0);
  private _activeRow = signal(0);
  private _activeColIndex = signal(0);
  private _activeIsHeader = signal(false);
  private _activeHeaderLevel = signal(0);
  private _activeInControl = signal(false);
  private _editingRow = signal(-1);
  private _editingCol = signal(-1);
  private _draftValue = signal<any>(null);
  private _typedText = signal<any>(null);
  private _invalidMsg = signal('');
  private _editVer = signal(0);
  private _editFocusColId = signal<any>(null);
  private _editingRowIndex = signal<any>(null);
  private _rowDraft = signal<any>({});
  private _rangeAnchor = signal<any>(null);
  private _rangeFocus = signal<any>(null);
  private _pasteAnnounce = signal('');
  private _rangeAnnounce = signal('');
  private _liveAnnounce = signal('');
  @query('[data-rozie-ref="__rozieRoot"]') private _ref__rozieRoot!: HTMLElement;
private __rozieWatchInitial_0 = true;
private __rozieWatchInitial_1 = true;
private __rozieWatchPrev_2: unknown;
private __rozieWatchInitial_2 = true;
private __rozieWatchInitial_3 = true;
private __rozieFirstUpdateDone = false;
private __rozieCtxProvider_data_table_columns = new ContextProvider(this, { context: __rozieCtx_data_table_columns, initialValue: ((__rozieCtxHost) => ({
  registerColumn: (id: any, spec: any, anchor: any) => {
    if (id == null) return;
    const key = String(id);
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return;
    // X-1: where this <Column> sits in the document; columnDefs() orders the registered columns
    // by it. Recorded BEFORE the equivalence skip: a column can move without its spec changing.
    __rozieCtxHost.noteColumnAnchor(key, anchor);
    // C-09: skip the state write when the incoming spec is EQUIVALENT to the stored one.
    // `<Column>`'s re-register watch keys on reference-typed props whose documented wiring is
    // an inline literal — a fresh identity every consumer render — so without this guard every
    // render whole-object-replaced `$data.colReg`, which the parent's re-feed watch keys on,
    // which re-rendered the parent, which produced a new identity: a feedback loop, not a slow
    // path. Guarded HERE rather than in the watch because this is the single seam every
    // registration passes through, and because value-equality is the correct test for the
    // registry's own purpose (has anything the table renders from actually changed?).
    const prev = __rozieCtxHost._colReg.value ? (__rozieCtxHost._colReg.value as Record<string, any>)[key] : undefined;
    if (prev !== undefined && columnSpecsEquivalent(prev, spec)) return;
    __rozieCtxHost._colReg.value = {
      ...__rozieCtxHost._colReg.value,
      [key]: spec
    };
  },
  unregisterColumn: (id: any) => {
    if (id == null) return;
    // Before the copy: the React emitter lowers exactly `copy; delete; assign` to a functional
    // setState updater (two <Column>s leaving in one commit must not clobber each other).
    __rozieCtxHost.noteColumnAnchor(String(id), null);
    const r = {
      ...__rozieCtxHost._colReg.value
    };
    delete r[String(id)];
    __rozieCtxHost._colReg.value = r;
  }
}))(this) });

  private _rozieSlotDistributor = new RozieSlotDistributor(this);

  @state() private _hasSlotDefault = false;
  @queryAssignedElements({ flatten: true }) private _slotDefaultElements!: Element[];
  @state() private _hasSlotToolbar = false;
  @queryAssignedElements({ slot: 'toolbar', flatten: true }) private _slotToolbarElements!: Element[];
  @property({ attribute: false }) toolbar?: (scope: { globalFilter: string; setGlobalFilter: (value: string) => void; columns: Array<{
    id: string;
    label: string;
    visible: boolean;
    hideable: boolean;
  }>; toggleColumn: (columnId: string) => void }) => unknown;
  @state() private _hasSlotGroupBar = false;
  @queryAssignedElements({ slot: 'groupBar', flatten: true }) private _slotGroupBarElements!: Element[];
  @property({ attribute: false }) groupBar?: (scope: { grouping: string[]; groupableColumns: DataTableGroupableColumn[]; applyGrouping: (cols: string[]) => void; clearGrouping: () => void; labels: DataTableLabels }) => unknown;
  @state() private _hasSlotLoadingIndicator = false;
  @queryAssignedElements({ slot: 'loadingIndicator', flatten: true }) private _slotLoadingIndicatorElements!: Element[];
  @state() private _hasSlotSelectAll = false;
  @queryAssignedElements({ slot: 'selectAll', flatten: true }) private _slotSelectAllElements!: Element[];
  @property({ attribute: false }) selectAll?: (scope: { checked: boolean; indeterminate: boolean; toggle: (event: any) => void }) => unknown;
  @state() private _hasSlotDynamicColHeader = false;
  @queryAssignedElements({ flatten: true }) private _slotDynamicColHeaderElements!: Element[];
  @state() private _hasSlotDynamicFilter = false;
  @queryAssignedElements({ flatten: true }) private _slotDynamicFilterElements!: Element[];
  @state() private _hasSlotPlaceholder = false;
  @queryAssignedElements({ slot: 'placeholder', flatten: true }) private _slotPlaceholderElements!: Element[];
  @property({ attribute: false }) placeholder?: (scope: { index: number; columnId: string }) => unknown;
  @state() private _hasSlotSelectCell = false;
  @queryAssignedElements({ slot: 'selectCell', flatten: true }) private _slotSelectCellElements!: Element[];
  @property({ attribute: false }) selectCell?: (scope: { row: any; checked: boolean; toggle: (event: any) => void }) => unknown;
  @state() private _hasSlotDynamicCell = false;
  @queryAssignedElements({ flatten: true }) private _slotDynamicCellElements!: Element[];
  @state() private _hasSlotDynamicEditor = false;
  @queryAssignedElements({ flatten: true }) private _slotDynamicEditorElements!: Element[];
  @state() private _hasSlotDetail = false;
  @queryAssignedElements({ slot: 'detail', flatten: true }) private _slotDetailElements!: Element[];
  @property({ attribute: false }) detail?: (scope: { row: any }) => unknown;
  @state() private _hasSlotEmpty = false;
  @queryAssignedElements({ slot: 'empty', flatten: true }) private _slotEmptyElements!: Element[];
  @state() private _hasSlotPager = false;
  @queryAssignedElements({ slot: 'pager', flatten: true }) private _slotPagerElements!: Element[];
  @property({ attribute: false }) pager?: (scope: { pageIndex: number; pageCount: number; pageSize: number; pageSizeOptions: number[]; canPrev: boolean; canNext: boolean; prev: () => void; next: () => void; setPage: (index: number) => void; setPageSize: (size: number) => void }) => unknown;
  @state() private _hasSlotColHeader = false;
  @queryAssignedElements({ slot: 'colHeader', flatten: true }) private _slotColHeaderElements!: Element[];
  @property({ attribute: false }) colHeader?: (scope: { columnId: string; column: TableColumn<any, any, unknown>; label: string }) => unknown;
  @state() private _hasSlotFilter = false;
  @queryAssignedElements({ slot: 'filter', flatten: true }) private _slotFilterElements!: Element[];
  @property({ attribute: false }) filter?: (scope: { columnId: string; value: any; uniqueValues: any[]; minMax: [number, number] | null; columnLabel: string; setFilter: (columnId: string, value: any) => void; labels: DataTableLabels }) => unknown;
  @state() private _hasSlotCell = false;
  @queryAssignedElements({ slot: 'cell', flatten: true }) private _slotCellElements!: Element[];
  @property({ attribute: false }) cell?: (scope: { columnId: string; column: TableColumn<any, any, unknown>; row: any; value: any }) => unknown;
  @state() private _hasSlotEditor = false;
  @queryAssignedElements({ slot: 'editor', flatten: true }) private _slotEditorElements!: Element[];
  @property({ attribute: false }) editor?: (scope: { columnId: string; column: TableColumn<any, any, unknown>; row: any; value: any; commit: (value: any, options?: {
    toRange?: boolean;
  }) => void; cancel: () => void; columnLabel: string; autofocus: boolean; typedText: string | null; rangeSize: number; labels: DataTableLabels }) => unknown;
  // Phase 79 Plan 08 (R4) contract for 79-09: the record intake for
  // record-routed slot fills. 79-09's consumer-side emitSlotFiller
  // accumulates an object literal onto the SAME `.rozieSlots=${{ ... }}`
  // open-tag binding; the KEY is the fill's authored (possibly
  // non-identifier) name and the VALUE is a scope-taking render
  // function. `rozieSlots?.[name]` must be checked BEFORE the legacy
  // named function-prop / <slot> fallback (AC-9). Attribute
  // deserialization is disabled — this is a function-valued record,
  // never reflected to/from an HTML attribute.
  @property({ attribute: false }) rozieSlots?: { 'toolbar'?: (scope: { globalFilter: string; setGlobalFilter: (value: string) => void; columns: Array<{
    id: string;
    label: string;
    visible: boolean;
    hideable: boolean;
  }>; toggleColumn: (columnId: string) => void }) => unknown; 'groupBar'?: (scope: { grouping: string[]; groupableColumns: DataTableGroupableColumn[]; applyGrouping: (cols: string[]) => void; clearGrouping: () => void; labels: DataTableLabels }) => unknown; 'selectAll'?: (scope: { checked: boolean; indeterminate: boolean; toggle: (event: any) => void }) => unknown; 'placeholder'?: (scope: { index: number; columnId: string }) => unknown; 'selectCell'?: (scope: { row: any; checked: boolean; toggle: (event: any) => void }) => unknown; 'detail'?: (scope: { row: any }) => unknown; 'pager'?: (scope: { pageIndex: number; pageCount: number; pageSize: number; pageSizeOptions: number[]; canPrev: boolean; canNext: boolean; prev: () => void; next: () => void; setPage: (index: number) => void; setPageSize: (size: number) => void }) => unknown; 'colHeader'?: (scope: { columnId: string; column: TableColumn<any, any, unknown>; label: string }) => unknown; 'filter'?: (scope: { columnId: string; value: any; uniqueValues: any[]; minMax: [number, number] | null; columnLabel: string; setFilter: (columnId: string, value: any) => void; labels: DataTableLabels }) => unknown; 'cell'?: (scope: { columnId: string; column: TableColumn<any, any, unknown>; row: any; value: any }) => unknown; 'editor'?: (scope: { columnId: string; column: TableColumn<any, any, unknown>; row: any; value: any; commit: (value: any, options?: {
    toRange?: boolean;
  }) => void; cancel: () => void; columnLabel: string; autofocus: boolean; typedText: string | null; rangeSize: number; labels: DataTableLabels }) => unknown; [key: `colHeader-${string}`]: (scope: { columnId: string; column: TableColumn<any, any, unknown>; label: string }) => unknown; [key: `filter-${string}`]: (scope: { columnId: string; value: any; uniqueValues: any[]; minMax: [number, number] | null; columnLabel: string; setFilter: (columnId: string, value: any) => void; labels: DataTableLabels }) => unknown; [key: `cell-${string}`]: (scope: { columnId: string; column: TableColumn<any, any, unknown>; row: any; value: any }) => unknown; [key: `editor-${string}`]: (scope: { columnId: string; column: TableColumn<any, any, unknown>; row: any; value: any; commit: (value: any, options?: {
    toRange?: boolean;
  }) => void; cancel: () => void; columnLabel: string; autofocus: boolean; typedText: string | null; rangeSize: number; labels: DataTableLabels }) => unknown; } & Record<string, (scope: any) => unknown>;

  private _disconnectCleanups: Array<() => void> = [];
  // Re-parenting guard: set true once the deferred teardown has actually
  // run (a genuine un-mount), so a subsequent reconnect knows to re-arm.
  private _rozieTornDown = false;

  private _armListeners(): void {
    {
      const slotEl = this.shadowRoot?.querySelector('slot:not([name])');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotDefault = this._slotDefaultElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="toolbar"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotToolbar = this._slotToolbarElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="groupBar"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotGroupBar = this._slotGroupBarElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="loadingIndicator"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotLoadingIndicator = this._slotLoadingIndicatorElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="selectAll"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotSelectAll = this._slotSelectAllElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot:not([name])');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotDynamicColHeader = this._slotDynamicColHeaderElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot:not([name])');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotDynamicFilter = this._slotDynamicFilterElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="placeholder"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotPlaceholder = this._slotPlaceholderElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="selectCell"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotSelectCell = this._slotSelectCellElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot:not([name])');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotDynamicCell = this._slotDynamicCellElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot:not([name])');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotDynamicEditor = this._slotDynamicEditorElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="detail"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotDetail = this._slotDetailElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="empty"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotEmpty = this._slotEmptyElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="pager"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotPager = this._slotPagerElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="colHeader"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotColHeader = this._slotColHeaderElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="filter"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotFilter = this._slotFilterElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="cell"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotCell = this._slotCellElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="editor"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotEditor = this._slotEditorElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }
  }

  connectedCallback(): void {
    // Phase 07.3.1 D-LIT-15 — pre-seed _hasSlot<X> from light DOM so first render isn't deadlocked.
    this._hasSlotDefault = Array.from(this.children).some((el) => !el.hasAttribute('slot') && (el.nodeType !== 3 || (el.textContent?.trim().length ?? 0) > 0));
    this._hasSlotToolbar = Array.from(this.children).some((el) => el.getAttribute('slot') === 'toolbar');
    this._hasSlotGroupBar = Array.from(this.children).some((el) => el.getAttribute('slot') === 'groupBar');
    this._hasSlotLoadingIndicator = Array.from(this.children).some((el) => el.getAttribute('slot') === 'loadingIndicator');
    this._hasSlotSelectAll = Array.from(this.children).some((el) => el.getAttribute('slot') === 'selectAll');
    this._hasSlotDynamicColHeader = Array.from(this.children).some((el) => !el.hasAttribute('slot') && (el.nodeType !== 3 || (el.textContent?.trim().length ?? 0) > 0));
    this._hasSlotDynamicFilter = Array.from(this.children).some((el) => !el.hasAttribute('slot') && (el.nodeType !== 3 || (el.textContent?.trim().length ?? 0) > 0));
    this._hasSlotPlaceholder = Array.from(this.children).some((el) => el.getAttribute('slot') === 'placeholder');
    this._hasSlotSelectCell = Array.from(this.children).some((el) => el.getAttribute('slot') === 'selectCell');
    this._hasSlotDynamicCell = Array.from(this.children).some((el) => !el.hasAttribute('slot') && (el.nodeType !== 3 || (el.textContent?.trim().length ?? 0) > 0));
    this._hasSlotDynamicEditor = Array.from(this.children).some((el) => !el.hasAttribute('slot') && (el.nodeType !== 3 || (el.textContent?.trim().length ?? 0) > 0));
    this._hasSlotDetail = Array.from(this.children).some((el) => el.getAttribute('slot') === 'detail');
    this._hasSlotEmpty = Array.from(this.children).some((el) => el.getAttribute('slot') === 'empty');
    this._hasSlotPager = Array.from(this.children).some((el) => el.getAttribute('slot') === 'pager');
    this._hasSlotColHeader = Array.from(this.children).some((el) => el.getAttribute('slot') === 'colHeader');
    this._hasSlotFilter = Array.from(this.children).some((el) => el.getAttribute('slot') === 'filter');
    this._hasSlotCell = Array.from(this.children).some((el) => el.getAttribute('slot') === 'cell');
    this._hasSlotEditor = Array.from(this.children).some((el) => el.getAttribute('slot') === 'editor');
    super.connectedCallback();
    if (this.hasUpdated && this._rozieTornDown) { this._rozieTornDown = false; this.firstUpdated(); }
  }

  firstUpdated(): void {
    this._rozieTornDown = false;
    if (!this.isConnected) { this._rozieTornDown = true; return; }

    this._armListeners();

    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => this._windowVer.value)(); untracked(() => { if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } (() => this.emitVisibleRangeIfChanged())(); }); }));
    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => this._rowModelVer.value)(); untracked(() => { if (this.__rozieWatchInitial_1) { this.__rozieWatchInitial_1 = false; return; } (() => this.consumePendingAbsTarget())(); }); }));
    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => [this.sorting, this.globalFilter, this.columnFilters, this.pagination, // Server-side page-count sources (#2): re-feed when the consumer's rowCount/pageCount
    // changes at runtime (e.g. a server response updates the total) so getPageCount() and the
    // Next button availability track the new total.
    this.rowCount, this.pageCount, // D-18: `manual` re-feeds (and reFeed re-passes the manual* options) so a runtime toggle applies.
    this.manual, this.rowSelection, this.expanded, this.expandable, this.grouping, this.groupable, this.columnVisibility, this.columnSizing, this.columnOrder, this.columnPinning, this.selectionMode, // Held view: toggling holdView re-derives (reFeed → setActive).
    this.holdView, (this.data || []).length, // Phase 51 req-4: key on the data REFERENCE (both sinks) so a committed edit re-feeds
    // even when the fresh array is the SAME length (a single-cell edit replaces one row
    // object → new array ref, identical length → the .length key alone would miss it). The
    // controlled path observes $props.data; the uncontrolled path observes $data.dataDefault.
    // writeData is echo-guarded (programmatic) and reFeed writes neither sink, so no loop.
    this.data, this._dataDefault.value, // Column CONFIG prop (the `:columns` array form) — the sibling column source to
    // $data.colReg (the `<Column>` children). Watch it so a runtime `:columns` swap re-feeds:
    // columnDefs()/tableColumns() build the UNION of both, and reFeed re-passes columns.
    // (Consumers memoize the array as with $props.data/$props.sorting; the uncontrolled
    // <Column>-children path leaves $props.columns undefined — a stable no-op getter.)
    this.columns, this._colReg.value])(); untracked(() => { this.__rozieWatchPrev_2 = __watchVal; if (this.__rozieWatchInitial_2) { this.__rozieWatchInitial_2 = false; return; } (() => {
      // Seed BEFORE the re-feed so the pinning this call may write is part of the state object
      // table-core receives on this same tick (rather than landing a frame late and re-ordering
      // getVisibleCells() a render after the columns appear). One-shot and self-latching — see
      // seedColumnPinning() in stateAssembly.rzts. This is the `<Column>`-children entry point:
      // those register during mount, so the $onMount call below can find zero columns.
      this.seedColumnPinning();
      this.reFeed();
      this.maybeClearHistoryOnExternalSwap();
    })(); }); }));
    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => [this.sorting, this.columnFilters, this.globalFilter, this._sortingDefault.value, this._columnFiltersDefault.value, this._globalFilterDefault.value])(); untracked(() => { if (this.__rozieWatchInitial_3) { this.__rozieWatchInitial_3 = false; return; } (() => {
      const msg = this.buildSortFilterAnnounce();
      if (msg) this._liveAnnounce.value = msg;
    })(); }); }));

    this._disconnectCleanups.push(effect(() => { void this._colReg.value; this.__rozieCtxProvider_data_table_columns.setValue(((__rozieCtxHost) => ({
      registerColumn: (id: any, spec: any, anchor: any) => {
        if (id == null) return;
        const key = String(id);
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') return;
        // X-1: where this <Column> sits in the document; columnDefs() orders the registered columns
        // by it. Recorded BEFORE the equivalence skip: a column can move without its spec changing.
        __rozieCtxHost.noteColumnAnchor(key, anchor);
        // C-09: skip the state write when the incoming spec is EQUIVALENT to the stored one.
        // `<Column>`'s re-register watch keys on reference-typed props whose documented wiring is
        // an inline literal — a fresh identity every consumer render — so without this guard every
        // render whole-object-replaced `$data.colReg`, which the parent's re-feed watch keys on,
        // which re-rendered the parent, which produced a new identity: a feedback loop, not a slow
        // path. Guarded HERE rather than in the watch because this is the single seam every
        // registration passes through, and because value-equality is the correct test for the
        // registry's own purpose (has anything the table renders from actually changed?).
        const prev = __rozieCtxHost._colReg.value ? (__rozieCtxHost._colReg.value as Record<string, any>)[key] : undefined;
        if (prev !== undefined && columnSpecsEquivalent(prev, spec)) return;
        __rozieCtxHost._colReg.value = {
          ...__rozieCtxHost._colReg.value,
          [key]: spec
        };
      },
      unregisterColumn: (id: any) => {
        if (id == null) return;
        // Before the copy: the React emitter lowers exactly `copy; delete; assign` to a functional
        // setState updater (two <Column>s leaving in one commit must not clobber each other).
        __rozieCtxHost.noteColumnAnchor(String(id), null);
        const r = {
          ...__rozieCtxHost._colReg.value
        };
        delete r[String(id)];
        __rozieCtxHost._colReg.value = r;
      }
    }))(this)); }));

    // Seed the uncontrolled `data` fallback (Phase 51 req-4) from the initial prop so an
    // edit committed BEFORE the consumer ever pushes new rows (or when the consumer passes
    // a one-way `:data`) has a base array to whole-array-replace. currentData() then sources
    // the bound prop when controlled, this fallback otherwise.
    this._dataDefault.value = this.data || [];
    // Apply any per-column `pinned` declaration as the INITIAL pinning state BEFORE constructTable
    // reads currentState() below, so the first row model table-core builds is already correctly
    // ordered (getVisibleCells() returns [start-pinned, center, end-pinned]) rather than
    // re-ordering a render later. Covers the `:columns` config-array form, which is available
    // now; `<Column>` children register during mount and are covered by the re-feed watch's own
    // call. One-shot and self-latching — see seedColumnPinning() in stateAssembly.rzts.
    this.seedColumnPinning();
    // Build the table instance HERE so the closures below capture the live `table`.
    const cols0 = this.tableColumns();
    this.lastColumnSig = this.columnSetSignature(cols0);
    this.accessorChanged(cols0);
    this.rulesChanged(null);
    this.liveData = this.currentData() || [];
    this.liveDataSeen = this.liveData;
    this.tableDisposed = false;
    this.table = constructTable({
      // The feature set (helpers/tableFeatures.ts): every feature DataTable uses, the row models
      // — the held filtered/sorted wrappers among them, ALWAYS (see holdCtrl's declaration) — and
      // the filter / sort / aggregation registries. Built per instance (the held wrappers close
      // over this instance's hold controller).
      features: buildTableFeatures({
        filtered: this.heldFilteredRowModel,
        sorted: this.heldSortedRowModel
      }),
      // Plain value (NOT a `get data()` getter): an object-literal getter rebinds
      // `this` to the options object, and the Angular/Lit emitters resolve $props via
      // `this.data` — so `get data() { return $props.data }` lowers to `this.data`
      // re-entering the getter → infinite recursion (max call stack). `data` is re-fed
      // on every change by the watch's setOptions below, exactly like columns/state, so
      // the getter bought nothing. Snapshot the initial data here; setOptions owns updates.
      // currentData() = the bound prop when controlled, else the uncontrolled $data.dataDefault
      // (Phase 51 req-4 — so a committed edit's writeData re-feed is observed either way).
      data: this.feedData(),
      columns: cols0,
      state: this.currentState(),
      // Expandable rows (phase 50, D-04): the expanded row model is registered UNCONDITIONALLY
      // (mirrors the other models) — inert when `expanded` is empty + no getSubRows
      // (byte-identical-off, req-10). getSubRows is the TABLE-level child accessor (NOT a
      // ColumnDef field). getRowCanExpand makes EVERY row expandable for the #detail seam
      // (no subRows to gate on); when getSubRows IS supplied, leave it undefined so the
      // default `!!subRows.length` rule applies (only parents with children expand).
      getSubRows: (this.getSubRows || undefined) as any,
      // Row identity (quick 260925-rew) — see rowIdOption(). Re-passed on re-feed like the
      // other row-model fns.
      getRowId: this.rowIdOption(),
      getRowCanExpand: this.expandable === true && this.getSubRows == null ? (row: any) => !this.rowIsLazyPlaceholder(row) : undefined,
      onExpandedChange: this.onExpandedChangeCb,
      // Grouping auto-expand (phase 50 req-4): table-core's autoResetExpanded defaults TRUE, so a
      // POST-MOUNT setGrouping (the consumer #groupBar / applyGrouping verb) auto-fires
      // onExpandedChange({}) to reset the expanded set. That spurious reset funnels through
      // writeExpanded and would LATCH expandedTouched=true — defeating the grouping auto-expand
      // default (currentState().expanded would fall back to {} → nested group subtrees collapsed).
      // Disabling it makes post-mount grouping behave like initial grouping (subtrees auto-expanded
      // until the FIRST real user toggle). Inert for the plain/expand-only table (no grouping/sort/
      // filter mutation triggers an auto-reset there); explicit expandAll/collapseAll/toggle verbs
      // are unaffected (they fire regardless of this flag).
      autoResetExpanded: false,
      // Grouping (phase 50 reqs 4-7, D-04/D-05): the grouped row model is registered
      // UNCONDITIONALLY (mirrors the expand model) — inert when `grouping` is empty
      // (byte-identical-off, req-10). When `grouping` is a non-empty ordered key list,
      // table-core FLATTENS group-header rows (carrying getIsGrouped()/subRows) and their
      // members into getRowModel().rows, so they ride the SAME D-04 <template r-for> seam (no
      // nested r-for — Pitfall 1). Group rows are expandable via the EXISTING expanded model
      // (getRowCanExpand default `!!subRows.length`), so collapsing a group hides its subtree.
      onGroupingChange: this.onGroupingChangeCb,
      // Server-side hook (req-6): when `manual` is set, table-core trusts the consumer's
      // rows verbatim (no client-side filter/sort/paginate) and only emits the change
      // events so the consumer can fetch the next page/filtered slice.
      manualPagination: this.manual === true,
      manualFiltering: this.manual === true,
      manualSorting: this.manual === true,
      // Server-side page-count sources (#2): pass the consumer-supplied total row count and/or
      // explicit page count so table-core can compute getPageCount() under `manual` (where it
      // does not hold the full dataset). undefined when unset → table-core auto-derives from the
      // loaded data (client-pagination path byte-unchanged). Precedence is table-core's: explicit
      // pageCount wins, else ⌈rowCount / pageSize⌉, else auto. With a real count getCanNextPage()
      // becomes true, so a server-pagination consumer can leave page 0.
      rowCount: this.rowCount ?? undefined,
      pageCount: this.pageCount ?? undefined,
      // Row selection (req-7): enabled unless 'none'; 'single' caps at ≤1
      // (enableMultiRowSelection:false). Select-all scope = filtered rows (TanStack
      // default, D-06 — NOT overridden).
      enableRowSelection: this.rowSelectionOption(),
      enableMultiRowSelection: this.selectionMode === 'multiple',
      // PER-SLICE callbacks (Open-Q1: each maps 1:1 to a slice's r-model + change event,
      // no global onStateChange diff) — hoisted top-level consts, re-passed by the re-feed
      // $watch so React reads fresh currentState (the stale-closure fix, F6).
      onSortingChange: this.onSortingChangeCb,
      onGlobalFilterChange: this.onGlobalFilterChangeCb,
      onColumnFiltersChange: this.onColumnFiltersChangeCb,
      onPaginationChange: this.onPaginationChangeCb,
      onRowSelectionChange: this.onRowSelectionChangeCb,
      onColumnVisibilityChange: this.onColumnVisibilityChangeCb,
      onColumnSizingChange: this.onColumnSizingChangeCb,
      onColumnOrderChange: this.onColumnOrderChangeCb,
      onColumnPinningChange: this.onColumnPinningChangeCb,
      // table-core 9 names the resize-gesture slice `columnResizing` (v8: columnSizingInfo).
      onColumnResizingChange: this.onColumnSizingInfoChangeCb,
      // Resize mode: 'onChange' so the bound columnSizing model updates live during the
      // drag (the behavioral width-delta assertion observes the in-progress width). Column
      // resizing is enabled at the table level; per-column opt-out is via the ColumnDef.
      columnResizeMode: 'onChange',
      enableColumnResizing: true,
      renderFallbackValue: null
    });
    // Page index (final review #1). table-core's automatic page reset (on by default unless
    // manualPagination) runs `table.autoResetPageIndex()` in a microtask whenever the core,
    // filtered, sorted or grouped memo recomputes — which includes every table write (new data)
    // and refreshView()'s state copy — so a write on page 2 jumped back to page 1 and left the
    // active cell on another record. The page reset is explicit instead: reFeed returns to page 1
    // on a sort / columnFilters / globalFilter / grouping change. An external data swap keeps the
    // page (the #4 overflow clamp in refreshRowModel still pulls it back when the new data has
    // fewer pages): the swap is detected on different ticks per target (reFeed vs
    // maybeClearHistoryOnExternalSwap), so a reset there would race the auto-reset's re-write.
    // The queued auto-reset is NOT switched off (autoResetPageIndex: false): its pagination write
    // is a re-render tick that several React/Solid paths have come to rely on (measured: B23/WR-01
    // relocated-row focus, the column-virtual window, header tab stop, editor focus return all
    // regress without it — the focus polls run before the framework commits the re-sorted rows).
    // So installPageResetGuard (helpers/pageResetGuard.ts) replaces it with one that re-writes the
    // CURRENT page (table-core's fed state — fresh on every target, and already page 1 after an
    // explicit reset), page 0 included, instead of turning to page 1.
    // D-04: not while a pagination write has not been fed yet — that write is itself the re-render
    // tick, and the fed state the guard reads is the page it is replacing (a setPage run from the
    // verb queue right after a sort would be undone on the coarse-render targets).
    installPageResetGuard(this.table, (pg: any) => {
      if (this.table && !this.paginationWritePending) this.writePagination(pg);
    });
    // D-03: page-change reports a change, so its baseline is the page the table was built on.
    const pg0 = this.table.atoms.pagination.get();
    this.lastEmittedPagination = {
      pageIndex: pg0.pageIndex,
      pageSize: pg0.pageSize
    };
    // Held view: seed the sort/filter references the table was built with, so the first reFeed
    // (often the first write's own data re-feed) does not misread them as a view change and
    // release a just-captured hold.
    const st0 = this.currentState();
    this.lastHoldSorting = st0.sorting;
    this.lastHoldColumnFilters = st0.columnFilters;
    this.lastHoldGlobalFilter = st0.globalFilter;
    this.lastPageGrouping = st0.grouping;
    this.lastFedPagination = st0.pagination;
    this.lastPropsExpanded = this.expanded;
    this.lastSelectionMode = this.selectionMode;
    this.syncHoldActive(st0);
    // Seed the external-swap baseline with the mount-time dataset, so the first re-feed after an
    // early write (before any maybeClearHistoryOnExternalSwap ran) cannot misread the initial,
    // unstamped `$props.data` as a swap and release a just-captured hold.
    this.lastPropsData = this.data;
    this.refreshRowModel = () => {
      if (!this.table) return;
      // Capture fresh locals; never write a $data key then re-read it in the same fn
      // (ROZ138 / React stale-read — setState is async on React, the closure binds the
      // PRE-write value).
      // windowSource(): the FULL pre-pagination model when virtual (windowing replaces client
      // pagination, req-9), else the normal paginated row model (non-virtual path byte-unchanged).
      const nextRows = this.windowSource().slice();
      // headerGroupsForRender(): getHeaderGroups(), split per pin region when a multi-level
      // header has pinned columns (S-13 — see its comment in columnChrome.rzts).
      const nextGroups = this.headerGroupsForRender();
      this._rows.value = nextRows;
      this._headerGroups.value = nextGroups;
      this._rowModelVer.value = this._rowModelVer.value + 1;
      // Vertical windowing re-feed (Pitfall 2 — stale count): push the fresh full-model count
      // into the virtualizer + reconcile IMPERATIVELY here (the table.setOptions re-feed path),
      // NEVER in a render helper (Pitfall 1). Pass the COMPLETE options set (virtual-core's
      // setOptions replaces, not merges). Guarded so the off path executes no virtual-core code.
      if (this.rowsWindowed() && this.virtualizer) {
        // Rekey any placeholder rows this re-feed just filled (quick 260926, VR probe) BEFORE
        // handing the virtualizer its fresh options — see migratePlaceholderSizeCache()'s own
        // comment (virtualization.rzts) for the itemSizeCache/getMeasurements memo root cause.
        this.migratePlaceholderSizeCache();
        this.virtualizer.setOptions(this.virtualizerOptions());
        this.virtualizer._willUpdate();
        // D-19: a row count change ends a hold of the end; its overflow-anchor goes with it now.
        this.syncScrollEndAnchoring();
        // S-9: a re-pull can open or close a #detail panel without any <tr data-index> resizing, so
        // no ResizeObserver entry arrives. Sweep the window so the row's size takes the panel in.
        if (this.expandable === true) this.scheduleRemeasure();
      }
      // Phase 87 87-04: re-feed the column virtualizer's count/size on the SAME re-derive cycle
      // (a column-visibility/order/pinning change is already in the $watch list below and re-pulls
      // through here) — guarded internally on colsWindowed() && colVirtualizer, so this is a no-op
      // on every other path.
      this.remeasureColumnWindow();
      // Part 3 + D-05: on every data change (re-sort/filter/paginate/page-size/writes — all
      // re-pull here) the active cell FOLLOWS its record by row id; where it cannot (paging,
      // expand/collapse, an external swap) it falls back to the D-05 clamp (same indices, clamped
      // if the grid shrank), and a record that left the view after a view change or a table write
      // parks on its column header (followActiveCell, gridKeydownHandlers.rzts). isGrid()-gated so
      // 'table' mode is untouched.
      // B8/B23: pass the FRESH bounds and ids derived from `nextRows` (NOT $data.rows, which is the
      // async-stale useState snapshot on React) so a filter-to-fewer clamps the active cell AND
      // the range corners on React too — never re-reading the pre-change model. The follow flags
      // are plain `let`s, read and cleared here (ROZ138-safe).
      const nextRowCount = nextRows.length;
      const nextColCount = nextRows.length ? nextRows[0].getVisibleCells().length : nextGroups.length ? (nextGroups[nextGroups.length - 1].headers || []).length : 0;
      const nextIds = nextRows.map((r: any) => r.id);
      const fedData = this.table.options.data;
      const dataChanged = fedData !== this.lastFedData;
      this.lastFedData = fedData;
      const viewChangeOrWrite = this.pendingViewChange || this.pendingWrite && dataChanged;
      // Final review #8: new data that is NOT one of our writes (an external swap) without
      // `getRowId` — the row ids are source indices, meaningless across the swap, so following
      // them could land the active cell (or an open editor) on an unrelated record. Don't follow:
      // the D-05 clamp keeps today's position. Reads table.options (fresh on every target).
      const swapWithoutIds = dataChanged && !this.pendingWrite && !this.pendingViewChange && this.table.options.getRowId == null;
      // G-14: our OWN write arriving here (a commit, then a Tab-advance that opened the next editor
      // before the new data came back) brings the edited record up to date in the snapshot. The
      // snapshot was taken from the data as it stood when the editor opened, which can still be
      // the pre-commit array; without this an equal-content refresh afterwards looked like a change.
      if (dataChanged && this.pendingWrite && this.editSnapshot) this.refreshEditSnapshot(fedData);
      // A1: the same, for our write's echo arriving as a copy (pendingWrite was dropped for it as an
      // external swap): the record at the snapshot's index is the one we just wrote, so take it.
      // Only when the length is unchanged — an echo cannot add or remove rows.
      // Item 2 (0.11.0): and only when the record there equals the one the table wrote. A parent that
      // saves and refetches can hand back the same number of rows in another order; adopting the
      // record that moved into the index kept the next editor open, and Enter wrote its draft into
      // that other record. Not adopted, the swap check below cancels the edit.
      if (dataChanged && this.unstampedEcho && this.editSnapshot && (fedData || []).length === this.editSnapshot.length && this.echoMatchesWrite(fedData, this.lastTableWrite)) this.refreshEditSnapshot(fedData);
      // Fix round 1 (F5): data that is not our own stamped write either was the echo of the last
      // write (consumed just above) or replaced it (an external swap); either way that write is
      // spent, so a later swap is never compared against it.
      if (dataChanged && !this.pendingWrite) this.lastTableWrite = null;
      this.pendingViewChange = false;
      if (dataChanged) {
        this.pendingWrite = false;
        this.unstampedEcho = false;
      }
      // G-14 (spec Calls §3): an external swap without getRowId cannot prove the open editor's record
      // is still the one at its index. Cancel the edit when the data length changed or the record at
      // the edited source index is no longer shallow-equal to the one the edit opened on; a fresh
      // array of equal records keeps it open.
      if (swapWithoutIds && this.editSnapshot && this.swapInvalidatesEdit(fedData, nextRows)) this.cancelEditForSwap();
      this.followActiveCell(swapWithoutIds ? null : this.prevRowIds, nextIds, viewChangeOrWrite, nextRowCount, nextColCount, this.pendingEditFollow != null);
      this.prevRowIds = nextIds;
      // G-08: a page turn moves the active cell and the range to other absolute rows (both are held
      // page-relative). Report it: clear the range and emit the active cell's new position. Keyed on
      // the page's first absolute row, so a rows-per-page change on page 1 (same rows, clamped —
      // B8) is not a turn. Only a plain turn — a view change or a table write already re-seats both
      // through the follow above.
      const pgKeyState = this.table.atoms.pagination.get();
      const pageStart = pgKeyState.pageIndex * pgKeyState.pageSize;
      if (this.lastPageStart != null && pageStart !== this.lastPageStart && !viewChangeOrWrite) this.announcePageTurn(nextRowCount);
      this.lastPageStart = pageStart;
      // #4: clamp a pageIndex that now points PAST the last page. When the consumer holds
      // pagination.pageIndex (controlled) and shrinks the data (filter / replace) so there are
      // fewer pages, the body renders blank ("Page 6 of 3" with Next disabled). Read table-core's
      // LIVE post-re-derive state: getPageCount() is the fresh count (now correct under `manual`
      // too, #2) and atoms.pagination is the just-fed state. Funnel the correction through
      // writePagination (the single-emit + two-way-model funnel) so the consumer's controlled
      // pagination prop converges to the last valid page (page-change carries { pageIndex, pageSize }).
      //   • pc > 0 skips the manual-WITHOUT-count case (getPageCount() === -1) — never clamp toward
      //     an unknown total.
      //   • LOOP-GUARD: emit ONLY when the clamped index actually differs. After the consumer echoes
      //     the clamp back through the pagination prop, the re-feed re-enters here with
      //     pageIndex === pc - 1, so `pageIndex > pc - 1` is false → no re-emit; a consumer that
      //     ignores the event triggers no further re-feed, so it stays a single emit either way.
      //   • table-core's auto page reset no longer turns the page (table.autoResetPageIndex is
      //     overridden after constructTable — installPageResetGuard): the sort/filter/grouping
      //     page reset is explicit (reFeed), and a table write, refreshView() or an external swap never turns the page. This
      //     clamp therefore only fires on a genuine overflow — if the index is already valid we stay silent (uncontrolled self-heals too,
      //     writing paginationDefault).
      //   • D-02: through writePaginationSoon, not writePagination. On the synchronous-effect targets
      //     (Solid, Angular) a setPage(999) re-feeds INSIDE writePagination's own `programmatic`
      //     window, where a direct write is swallowed — the table stayed on "Page 1000 of N".
      //   • `manual` with neither `rowCount` nor `pageCount`: the total is unknown. table-core 9
      //     still derives a count from the fed page (⌈fed rows / pageSize⌉ = 1), which would pull a
      //     server page 3 back to page 1 the moment the count is unset — never clamp there (G-01).
      const pgState = this.table.atoms.pagination.get();
      const o = this.table.options;
      const totalUnknown = o.manualPagination && o.rowCount == null && o.pageCount == null;
      //   • D-12: under `manual`, a server total of zero (`rowCount` 0 / `pageCount` 0) is page 1 of
      //     nothing — return to the first page rather than leave the index stranded ("Page 3 of 1",
      //     Previous enabled).
      //   • Client pagination with no rows yet is NOT clamped: a saved / controlled page (say
      //     `pageIndex: 2`) bound before a fetch resolves must survive the empty `data` and apply once
      //     the rows arrive — clamped then only if it is still past the last page. "No rows yet" is
      //     the fed SOURCE data being empty, not a page count of zero: a filter that matches nothing
      //     leaves zero pages too, and a page set in the same update (which wins over the filter's
      //     page reset) must still be pulled back to the first page.
      //   • A3: under `manual`, a total of zero before any non-zero total has been seen is the count
      //     not having arrived yet (a saved page restored ahead of the first response): not clamped.
      const pc = totalUnknown ? -1 : this.table.getPageCount();
      if (o.manualPagination && pc > 0) this.manualTotalSeen = true;
      const totalPending = o.manualPagination && pc === 0 && !this.manualTotalSeen;
      const clientEmpty = !o.manualPagination && !(o.data && o.data.length);
      const lastPage = pc > 0 ? pc - 1 : 0;
      if (pc >= 0 && !clientEmpty && !totalPending && pgState.pageIndex > lastPage) {
        this.writePaginationSoon({
          pageIndex: lastPage,
          pageSize: pgState.pageSize
        });
      }
      // B23: a just-committed single-cell edit may have RELOCATED its row under an active sort/
      // filter. `nextRows` is the FRESH visible model (its index space == the rendered data-row
      // indices), so resolve the committed row's NEW index by identity HERE (never from the React-
      // stale state) and re-seat focus on that cell via the DOM-only poll (focusCellWhenReady reads
      // gridRoot only → React-safe). Consumed ONCE (cleared) so a multi-render re-feed focuses once;
      // a no-relocation commit resolves the same index → byte-behaviorally identical to before.
      // G-10: in table mode too — focusCellWhenReady focuses a table-mode cell's control (or the
      // cell itself for that moment), so a commit no longer drops focus to <body>.
      if (this.pendingEditFollow) {
        const follow = this.pendingEditFollow;
        this.pendingEditFollow = null;
        const followIdx = indexOfRowIn(nextRows, follow.rowOriginal, follow.rowId);
        if (followIdx >= 0) this.focusCellWhenReady(followIdx, follow.col, follow.onlyIfLost === true);
      }
      // keep the select-all checkbox's `indeterminate` DOM property in lockstep with the
      // selection state (bound :indeterminate is inert on 5/6 targets). The box persists
      // across selection changes; a microtask defer covers React's post-render DOM patch.
      this.syncIndeterminate();
      if (typeof queueMicrotask !== 'undefined') queueMicrotask(this.syncIndeterminate);else Promise.resolve().then(this.syncIndeterminate);
      // Held view: edge-triggered view-state-change (only when held/filterMismatches/
      // sortMismatches changed). lastViewState is a plain `let` (ROZ138-safe).
      const vs = this.holdCtrl.viewState(this.table);
      if (!viewStatesEqual(vs, this.lastViewState)) {
        this.lastViewState = vs;
        this.dispatchEvent(new CustomEvent<DataTableViewState>("view-state-change", {
          detail: vs,
          bubbles: false,
          composed: false
        }));
      }
    };

    // initial pull
    this.refreshRowModel();

    // ── Grid mode: capture the table root ──────────────────────────────────────────────
    // $el is the component root; the <table class="rozie-data-table"> is the grid root the
    // cell selectors hang off (the exact idiom proven ×6 by plan 01's probe). Captured here
    // (post-mount) so it is non-null and ROZ123-clean.
    this.gridRoot = this._ref__rozieRoot ? this._ref__rozieRoot.querySelector('.rozie-data-table') : null;
    // B-02: the click-away detector. `composedPath()` rather than `ev.target` because on Lit the
    // grid lives in a shadow root and a document-level listener sees the retargeted HOST element,
    // which is never `gridRoot.contains(...)` — every in-grid click would read as "outside".
    if (typeof document !== 'undefined') {
      this.docPointerDown = (ev: any) => {
        if (!this.gridRoot) {
          this.outsidePointerDown = false;
          return;
        }
        const path = ev && typeof ev.composedPath === 'function' ? ev.composedPath() : null;
        const inside = path ? path.indexOf(this.gridRoot) !== -1 : !!(ev && ev.target && this.gridRoot.contains && this.gridRoot.contains(ev.target));
        this.outsidePointerDown = !inside;
      };
      document.addEventListener('pointerdown', this.docPointerDown, true);
    }
    // Range fill: a CAPTURE-phase keydown on the grid root runs before any editor's own keydown
    // handler — built-in, drop-in or slotted (on Lit the slotted editor's composed path still
    // passes through the grid root). Registered here in script rather than as a template
    // `.capture` binding so it is the same code on all six targets. It reads no reactive state
    // (a mount-time closure would see stale state on React); the commit checks the range.
    if (this.gridRoot) this.gridRoot.addEventListener('keydown', this.onEditorDropinKeyDownCapture, true);
    // WR-04: NO on-mount auto-focus of the entry cell. Auto-focusing here stole focus on
    // page load AND was non-deterministic on React/Solid (the entry cell may not be
    // committed to the DOM yet at the $onMount microtask). The roving tabindex="0" entry
    // cell IS the first Tab-in target (matching the Wave-0 probe's "no auto-focus on
    // mount"); the consumer drives focus by Tabbing/clicking in, never the component.

    // ── Windowing: capture the scroll element + construct the row virtualizer (req-1/2 — the
    // row virtual-core instance ONLY when rows are windowed; the scroll-element capture whenever
    // EITHER axis is windowed, since both axes observe the SAME .rdt-scroll element — D-03). Built
    // HERE (post-mount) so getScrollElement resolves the rendered .rdt-scroll div and
    // the pre-pagination row model (table-core's getPrePaginatedRowModel) reads the live table. ENTIRELY inside the isWindowed()/rowsWindowed()
    // guards: when both axes are off, NO virtual-core runtime code executes (byte-identical-off).
    // _didMount() registers the scroll-element ResizeObserver and returns the teardown stored for
    // $onUnmount.
    // A remount (React StrictMode / <Activity> replaying effects with the same refs, a Lit element
    // detached and re-appended) runs this mount again on an instance whose unmount already latched
    // the remeasure sweep off (teardownRemeasure). Re-arm it, or every row keeps the estimate height.
    this.remeasureDisposed = false;
    if (this.isWindowed()) {
      this.gridScrollEl = this._ref__rozieRoot ? this._ref__rozieRoot.querySelector('.rdt-scroll') : null;
    }
    if (this.rowsWindowed()) {
      this.virtualizer = new Virtualizer(this.virtualizerOptions());
      this.virtualizerCleanup = this.virtualizer._didMount();
      this.watchRowCommits();
    }
    // Phase 87 87-04: construct the SECOND, horizontal Virtualizer instance when the COLUMN
    // axis is windowed — entirely inside its own colsWindowed() guard, byte-identical-off for
    // 'rows'/true/false.
    if (this.colsWindowed()) {
      this.colVirtualizer = new Virtualizer(this.columnVirtualizerOptions());
      this.colVirtualizerCleanup = this.colVirtualizer._didMount();
    }
    // FINE-GRAINED FIRST-WINDOW KICK (Solid/Svelte), either axis: the windowed <For>/{#each}
    // accessor was first evaluated at initial render — while `virtualizer`/`colVirtualizer` were
    // still null — and (because windowedRows()/windowedColIndices() read $data.windowVer up top)
    // subscribed to windowVer then returned []/the full set. Both `let`s are non-reactive, so
    // their assignment above does NOT notify the accessor; we must bump the SIGNAL it subscribed
    // to. _didMount() computes the first window synchronously but its onChange only fires on
    // SUBSEQUENT scroll/resize, so without this explicit bump the first window would never paint
    // on the fine-grained targets. Idempotent + harmless on the coarse targets (they re-render
    // wholesale anyway). ONE bump here (not one per axis, Rule 1 — see the ROZ138 note below)
    // covers both: windowedRows()/windowedColIndices() each simply re-derive against their own
    // now-non-null virtualizer instance off the SAME counter (87-02 checkpoint decision (b): no
    // separate $data.colWindowVer). Gated on isWindowed() (either axis) rather than two separate
    // per-axis bumps: a second `$data.windowVer = $data.windowVer + 1` write later in this SAME
    // $onMount body would dominate-flag ROZ138 (React stale-read) on its own right-hand-side read
    // of the counter it had just written a few lines above — a false positive (this increment
    // idiom lowers to a functional React setState update and is safe regardless of ordering, the
    // same reasoning virtualizerOptions()'s onChange documents), but collapsing to one bump avoids
    // manufacturing the false-positive warning at all rather than accepting it.
    if (this.isWindowed()) {
      this._windowVer.value = this._windowVer.value + 1;
    }
    // After the first window commits (next frame), refine heights + fire the dev-mode warns ONCE.
    // Entirely inside the isWindowed() guard so the off (neither axis windowed) emitted path adds
    // NO code and these warns can never fire there (req-1 byte-identical-off preserved). The
    // row-specific measurement + warns stay further guarded by rowsWindowed() (byte-identical to
    // before this restructure); the column-axis warn (Phase 87 D-07(a)) is guarded by
    // colsWindowed() so it can fire ONLY on the 'columns'/'both' path, never on 'rows'/true/false.
    // X-3 (0.10.x patch): judge the bound by what the box does, not by its height. A content-sized
    // box has a non-zero height on every target once anything renders, so `clientHeight === 0`
    // missed every truly unbounded table on five targets, while React, whose first window has not
    // rendered two frames after mount, warned on bounded ones. Unbounded = no resolved max-height
    // AND the box does not scroll AND is not taller than its rows. Wait (up to ~30 frames) for a rendered row first, so a bound
    // that comes from consumer CSS on a parent is judged against real content.
    const checkBoundedHeight = (tries: any) => {
      if (!this.gridScrollEl || this.tableDisposed) return;
      const hasRow = this.gridScrollEl.querySelector('tr[data-index]') != null;
      if (!hasRow && tries < 30 && typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => checkBoundedHeight(tries + 1));
        return;
      }
      const cs = typeof getComputedStyle === 'function' ? getComputedStyle(this.gridScrollEl) : null;
      const bound = cs ? cs.getPropertyValue('max-height') : 'none';
      const scrolls = this.gridScrollEl.scrollHeight > this.gridScrollEl.clientHeight + 1;
      // A definite height (not max-height) taller than the rows is a bound too: the box is then
      // taller than its content, which a content-sized box never is.
      let content = 0;
      const kids = this.gridScrollEl.children;
      for (let i = 0; i < kids.length; i++) content += kids[i].offsetHeight || 0;
      const roomy = this.gridScrollEl.clientHeight > content + 1;
      if ((!bound || bound === 'none') && !scrolls && !roomy) {
        console.warn('[rozie-data-table] virtual is on but the scroll container has no bounded height; set --rozie-data-table-max-height');
      }
    };
    if (this.isWindowed()) {
      const afterFirstFrame = () => {
        if (this.rowsWindowed()) {
          // D-10: measure the rendered rows.
          this.remeasureWindow();
          // D-08/A1: a dev-mode runtime warn when the scroll container has no bounded height (the
          // bound may come from consumer CSS the compiler can't see — no compile diagnostic). No
          // process.env guard (not bundler-portable); always-warn-on-misconfig is acceptable.
          checkBoundedHeight(0);
          // D-07 (RESOLVED — runtime warn, not a compile diagnostic): warn ONCE when the consumer
          // CONFIGURED client pagination alongside virtual, in the non-manual case (the valid
          // virtual+manual combo per D-09 is silent). The pagination prop carries a non-null default
          // ({ pageIndex: 0, pageSize: 10 }) so it is never strictly null — "configured" is therefore
          // detected as a pagination that DIFFERS from that default (a consumer who set a real page
          // size / index). The uncontrolled default ({0,10}) does NOT trip the warn. Behavior + the
          // virtual=false path are untouched (rowsWindowed()-guarded, as before this restructure).
          const pg = this.pagination;
          const pgConfigured = pg != null && !(pg.pageIndex === 0 && pg.pageSize === 10);
          if (this.manual !== true && pgConfigured) {
            console.warn('[rozie-data-table] virtual+pagination: client pagination is configured but virtual windowing replaces it — the pagination chrome is auto-suppressed. Remove the pagination prop or set manual to silence this.');
          }
        }
        // Phase 87 Task 1(a) (D-07/D-08 precedent, APPROVED): a dev-mode runtime warn when the
        // column axis is windowed but the scroll container has no bounded width — the horizontal
        // failure mode is worse than the vertical one (an unbounded width renders every column
        // with no scrollbar, so the feature silently does nothing and there is no compile
        // diagnostic possible, since the bound may come from consumer CSS). Guarded by
        // colsWindowed() so it can NEVER fire on the 'rows'/true/false path.
        if (this.colsWindowed()) {
          const w = this.gridScrollEl ? this.gridScrollEl.clientWidth : 0;
          if (!w) {
            console.warn('[rozie-data-table] virtual is on for columns but the scroll container has no bounded width; set a CSS width on an ancestor so the column window can be measured');
          }
          // COLUMN-AXIS FIRST-WINDOW BUMP (quick 260908-vcy). The mount-kick above fires right
          // after `new Virtualizer(...)` — BEFORE colVirtualizer has measured, and before the
          // spacer effects even exist. Any fine-grained subscriber created inside that measure
          // gap takes colPadLeft()/colPadRight()'s `if (!items.length) return 0` early return,
          // which reads ONLY windowVer + editVer and never reaches the live path's reads
          // (forcedColumns()/columnSize()/column state). Its dependency set is therefore those
          // two counters alone — and without this bump nothing ever touches them again, so the
          // subscriber stays frozen at 0 for the lifetime of the component. Measured on Svelte:
          // the FIRST header row's trailing spacer froze at 0px while its siblings (created
          // after measurement, on the live path) tracked correctly; under table-layout:fixed the
          // first row alone establishes column widths, so that one cell collapsed the whole
          // table's scrollWidth from 9000 to 1350. The five other targets re-render wholesale
          // (Solid re-creates these rows), which masked it.
          //
          // The ROW axis has always been safe here only by accident: remeasureWindow() above
          // already routes through bumpWindowVer() on this same post-first-frame callback. This
          // is the column axis's missing equivalent — not a Svelte workaround (the emitted
          // Svelte binding is a correct reactive template_effect; the dependency set is what was
          // wrong), so it is fixed once, in the shared engine's consumer, for all six targets.
          //
          // Routed through bumpWindowVer() rather than a raw `$data.windowVer = $data.windowVer + 1`
          // to keep 87-10's microtask coalescing AND to avoid manufacturing the ROZ138
          // false positive that a second in-body counter self-read would trip (see the
          // mount-kick's own comment above).
          this.bumpWindowVer();
        }
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(afterFirstFrame));else setTimeout(afterFirstFrame, 0);
    }

    // #14: seed the sort/filter announce baseline from the initial (post-mount) state so the LAZY
    // watch's first fire — a real user sort/filter — compares against the true starting values and
    // is classified correctly (a null sentinel would misread the first filter change as a sort change).
    this.announceState.sorting = this.effectiveSorting();
    this.announceState.columnFilters = this.effectiveColumnFilters();
    this.announceState.globalFilter = this.effectiveGlobalFilter();
  }

  updated(changedProperties: Map<string, unknown>): void {
    if (this.__rozieFirstUpdateDone && (changedProperties.has('rowCount') || changedProperties.has('pageCount') || changedProperties.has('manual') || changedProperties.has('expandable') || changedProperties.has('groupable') || changedProperties.has('selectionMode') || changedProperties.has('holdView') || changedProperties.has('columns'))) { const __watchVal = untracked(() => [this.sorting, this.globalFilter, this.columnFilters, this.pagination, // Server-side page-count sources (#2): re-feed when the consumer's rowCount/pageCount
    // changes at runtime (e.g. a server response updates the total) so getPageCount() and the
    // Next button availability track the new total.
    this.rowCount, this.pageCount, // D-18: `manual` re-feeds (and reFeed re-passes the manual* options) so a runtime toggle applies.
    this.manual, this.rowSelection, this.expanded, this.expandable, this.grouping, this.groupable, this.columnVisibility, this.columnSizing, this.columnOrder, this.columnPinning, this.selectionMode, // Held view: toggling holdView re-derives (reFeed → setActive).
    this.holdView, (this.data || []).length, // Phase 51 req-4: key on the data REFERENCE (both sinks) so a committed edit re-feeds
    // even when the fresh array is the SAME length (a single-cell edit replaces one row
    // object → new array ref, identical length → the .length key alone would miss it). The
    // controlled path observes $props.data; the uncontrolled path observes $data.dataDefault.
    // writeData is echo-guarded (programmatic) and reFeed writes neither sink, so no loop.
    this.data, this._dataDefault.value, // Column CONFIG prop (the `:columns` array form) — the sibling column source to
    // $data.colReg (the `<Column>` children). Watch it so a runtime `:columns` swap re-feeds:
    // columnDefs()/tableColumns() build the UNION of both, and reFeed re-passes columns.
    // (Consumers memoize the array as with $props.data/$props.sorting; the uncontrolled
    // <Column>-children path leaves $props.columns undefined — a stable no-op getter.)
    this.columns, this._colReg.value]); if (!Object.is(__watchVal, this.__rozieWatchPrev_2)) { this.__rozieWatchPrev_2 = __watchVal; untracked(() => (() => {
      // Seed BEFORE the re-feed so the pinning this call may write is part of the state object
      // table-core receives on this same tick (rather than landing a frame late and re-ordering
      // getVisibleCells() a render after the columns appear). One-shot and self-latching — see
      // seedColumnPinning() in stateAssembly.rzts. This is the `<Column>`-children entry point:
      // those register during mount, so the $onMount call below can find zero columns.
      this.seedColumnPinning();
      this.reFeed();
      this.maybeClearHistoryOnExternalSwap();
    })()); } }
    this.__rozieFirstUpdateDone = true;

    (() => {
      this.maybeClearHistoryOnExternalSwap();
      // visible-range-change backstop (quick 260925-dtl part 2): a re-render from new data can move
      // the rendered window WITHOUT a window-version bump (measured on React: filling placeholders
      // shifted the window by two rows and nothing was reported). Deduped, so a render that leaves
      // the window where it was emits nothing.
      this.emitVisibleRangeIfChanged();
      // A-02: the post-render hook is the one place that observes EVERY column-width change on all
      // six targets — an interactive resize writes `columnSizing` through table-core under
      // `columnResizeMode: 'onChange'` and never reaches the coarse re-feed watch (which keys on
      // `$props.columnSizing`, undefined on the uncontrolled path). Self-guarded on the width
      // signature, so a tick that changed no width costs one loop over the leaf columns.
      this.remeasureColumnSizes();
      if (!this.table) return;
      // Phase 51 req-4: track currentData() (the bound prop OR the uncontrolled
      // $data.dataDefault) so a committed edit re-feeds on Lit whether or not the two-way
      // `data` model is bound. Compare by reference AND length so a same-length single-cell edit (fresh array,
      // identical length) still re-feeds.
      const d = this.currentData() || [];
      if (d === this.lastData && d.length === this.lastDataLen) return;
      this.lastData = d;
      this.lastDataLen = d.length;
      this.reFeed();
    })();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    queueMicrotask(() => {
      if (this.isConnected || this._rozieTornDown) return;
      this._rozieTornDown = true;
      (() => {
        this.tableDisposed = true;
        this.pendingCuts = null;
        // B-02: drop the document click-away listener (it is attached for the instance's lifetime,
        // not per edit session — attaching it per session would freeze a stale closure on React).
        if (this.docPointerDown && typeof document !== 'undefined') {
          document.removeEventListener('pointerdown', this.docPointerDown, true);
          this.docPointerDown = null;
        }
        // Stop a pending focus-return watch (its timer and listeners).
        this.stopFocusWatch();
        if (this.gridRoot) this.gridRoot.removeEventListener('keydown', this.onEditorDropinKeyDownCapture, true);
        if (this.virtualizerCleanup) this.virtualizerCleanup();
        // Phase 87 87-04: tear down the column virtualizer's scroll-element ResizeObserver too.
        // No-op when column windowing was off (cleanup stays null).
        if (this.colVirtualizerCleanup) this.colVirtualizerCleanup();
        // Gap-closure 87-09: disconnect the RTL dir-attribute MutationObserver (ensureColRtlWatch(),
        // windowing.rzts). No-op if column windowing was never on (the observer was never attached).
        this.teardownColRtlWatch();
        // Gap-closure 87-13 (CR-01): cancel a deferred remeasure sweep still pending at unmount.
        // Must run here — remeasureWindow()'s `!virtualizer || !gridRoot` guard never fires, since
        // neither ref is nulled — or the pass reaches 87-07's refineRowEstimate() and writes
        // $data.windowVer against a torn-down instance.
        this.teardownRemeasure();
        // CR-04: remove any live fill-drag document listeners if we unmount mid-drag.
        this.teardownFillDrag();
        // §6 (260709-3qt): remove any live drag-select document listeners on a mid-drag unmount.
        this.teardownRangeDrag();
      })();
      for (const fn of this._disconnectCleanups) fn();
      this._disconnectCleanups = [];
      this.__rozieWatchInitial_0 = true;
      this.__rozieWatchInitial_1 = true;
      this.__rozieWatchInitial_2 = true;
      this.__rozieWatchInitial_3 = true;
    });
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    super.attributeChangedCallback(name, old, value);
    if (name === 'data') this._dataControllable.notifyAttributeChange(value as unknown as any[]);
    if (name === 'sorting') this._sortingControllable.notifyAttributeChange(value as unknown as SortingState);
    if (name === 'global-filter') this._globalFilterControllable.notifyAttributeChange(value as unknown as string);
    if (name === 'column-filters') this._columnFiltersControllable.notifyAttributeChange(value as unknown as ColumnFiltersState);
    if (name === 'pagination') this._paginationControllable.notifyAttributeChange(value as unknown as PaginationState);
    if (name === 'expanded') this._expandedControllable.notifyAttributeChange(value as unknown as ExpandedState);
    if (name === 'grouping') this._groupingControllable.notifyAttributeChange(value as unknown as GroupingState);
    if (name === 'row-selection') this._rowSelectionControllable.notifyAttributeChange(value as unknown as RowSelectionState);
    if (name === 'column-visibility') this._columnVisibilityControllable.notifyAttributeChange(value as unknown as ColumnVisibilityState);
    if (name === 'column-sizing') this._columnSizingControllable.notifyAttributeChange(value as unknown as ColumnSizingState);
    if (name === 'column-order') this._columnOrderControllable.notifyAttributeChange(value as unknown as ColumnOrderState);
    if (name === 'column-pinning') this._columnPinningControllable.notifyAttributeChange(value as unknown as ColumnPinningState);
  }

  render() {
    return html`<div class="rozie-data-table-wrap" data-rozie-ref="__rozieRoot" data-rozie-s-d5dcab4c><div class="rdt-column-defs" style="display:none" aria-hidden="true" data-rozie-s-d5dcab4c><slot></slot></div>${!!this._invalidMsg.value ? html`<div class="rdt-sr-live" role="status" aria-live="polite" aria-atomic="true" data-rozie-s-d5dcab4c>${this._invalidMsg.value}</div>` : nothing}${!!this._pasteAnnounce.value ? html`<div class="rdt-sr-live rdt-sr-paste" data-rdt-paste-announce="" role="status" aria-live="polite" aria-atomic="true" data-rozie-s-d5dcab4c>${this._pasteAnnounce.value}</div>` : nothing}${!!this._rangeAnnounce.value ? html`<div class="rdt-sr-live rdt-sr-range" data-rdt-range-announce="" role="status" aria-live="polite" aria-atomic="true" data-rozie-s-d5dcab4c>${this._rangeAnnounce.value}</div>` : nothing}${!!this._liveAnnounce.value ? html`<div class="rdt-sr-live rdt-sr-sortfilter" data-rdt-sortfilter-announce="" role="status" aria-live="polite" aria-atomic="true" data-rozie-s-d5dcab4c>${this._liveAnnounce.value}</div>` : nothing}${!this.disableToolbar ? html`${this.rozieSlots?.['toolbar'] !== undefined ? this.rozieSlots?.['toolbar']!({globalFilter: this.globalFilterValue(), setGlobalFilter: this.applyGlobalFilter, columns: this.allLeafColumns(), toggleColumn: this.onToggleVisibility}) : this.toolbar !== undefined ? this.toolbar({globalFilter: this.globalFilterValue(), setGlobalFilter: this.applyGlobalFilter, columns: this.allLeafColumns(), toggleColumn: this.onToggleVisibility}) : html`<slot name="toolbar" data-rozie-params=${(() => { try { return JSON.stringify({globalFilter: this.globalFilterValue(), columns: this.allLeafColumns()}); } catch { return '{}'; } })()} @rozie-toolbar-set-global-filter=${($event: CustomEvent) => ((this.applyGlobalFilter) as (...args: any[]) => any)($event.detail)} @rozie-toolbar-toggle-column=${($event: CustomEvent) => ((this.onToggleVisibility) as (...args: any[]) => any)($event.detail)}><div class="rdt-toolbar" data-rozie-s-d5dcab4c><input class="rdt-global-filter" type="text" role="searchbox" aria-label=${rozieAttr(this.labelsFor().search)} .value=${this.globalFilterValue()} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onGlobalFilterInput($event); }} data-rozie-s-d5dcab4c />${!this.disableColumnMenu && this.hideableLeafColumns().length ? html`<details class="rdt-colvis" data-rozie-s-d5dcab4c><summary class="rdt-colvis-summary" data-rozie-s-d5dcab4c>${rozieDisplay(this.labelsFor().columns)}</summary><div class="rdt-colvis-menu" role="group" aria-label=${rozieAttr(this.labelsFor().toggleColumns)} data-rozie-s-d5dcab4c>${repeat<any>(this.hideableLeafColumns(), (lc, _idx) => lc.id, (lc, _idx) => html`<label class="rdt-colvis-item" data-rozie-s-d5dcab4c><input class="rdt-colvis-checkbox" type="checkbox" .checked=${lc.visible} @change=${($event: Event & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onToggleVisibility(lc.id); }} data-rozie-s-d5dcab4c /><span class="rdt-colvis-label" data-rozie-s-d5dcab4c>${rozieDisplay(lc.label)}</span></label>`)}</div></details>` : nothing}</div></slot>`}` : nothing}${this.groupable ? html`<div class="rdt-group-bar-host" data-rozie-s-d5dcab4c>${this.rozieSlots?.['groupBar'] !== undefined ? this.rozieSlots?.['groupBar']!({grouping: this.groupingKeys(), groupableColumns: this.groupableColumns(), applyGrouping: this.applyGrouping, clearGrouping: this.clearGrouping, labels: this.labelsFor()}) : this.groupBar !== undefined ? this.groupBar({grouping: this.groupingKeys(), groupableColumns: this.groupableColumns(), applyGrouping: this.applyGrouping, clearGrouping: this.clearGrouping, labels: this.labelsFor()}) : html`<slot name="groupBar" data-rozie-params=${(() => { try { return JSON.stringify({grouping: this.groupingKeys(), groupableColumns: this.groupableColumns(), labels: this.labelsFor()}); } catch { return '{}'; } })()} @rozie-group-bar-apply-grouping=${($event: CustomEvent) => ((this.applyGrouping) as (...args: any[]) => any)($event.detail)} @rozie-group-bar-clear-grouping=${($event: CustomEvent) => ((this.clearGrouping) as (...args: any[]) => any)($event.detail)}>${repeat<any>(this.groupingKeys(), (gk, _idx) => gk, (gk, _idx) => html`<span class="rdt-group-token" data-group-token="" data-rozie-s-d5dcab4c>${rozieDisplay(gk)}</span>`)}</slot>`}</div>` : nothing}${this.loading ? html`<div class="rdt-loading" role="status" data-rozie-s-d5dcab4c><slot name="loadingIndicator">${rozieDisplay(this.labelsFor().loading)}</slot></div>` : nothing}${this.isWindowed() ? html`<div class="rdt-scroll" style="overflow:auto" data-rozie-s-d5dcab4c><table class="${Object.entries({ "rozie-data-table": true, 'rdt-sticky': this.stickyHeader, 'rdt-col-windowed': this.colsWindowed(), 'rdt-column-lines': this.columnLines }).filter(([, v]) => v).map(([k]) => k).join(' ')}" role=${rozieAttr(this.tableRole())} aria-rowcount=${rozieAttr(this.gridAriaRowCount())} aria-colcount=${rozieAttr(this.gridAriaColCount())} aria-busy=${rozieAttr(this.loading ? 'true' : null)} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLTableElement; target: HTMLTableElement }) => { this.onGridKeyDown($event); }} @focusin=${($event: Event & { currentTarget: HTMLTableElement; target: HTMLTableElement }) => { this.syncActiveFromEvent($event); }} @focusout=${($event: Event & { currentTarget: HTMLTableElement; target: HTMLTableElement }) => { this.onGridFocusOut($event); }} @mousedown=${($event: MouseEvent & { currentTarget: HTMLTableElement; target: HTMLTableElement }) => { this.onGridMouseDown($event); }} @dblclick=${($event: Event & { currentTarget: HTMLTableElement; target: HTMLTableElement }) => { this.onGridDblClick($event); }} @click=${($event: MouseEvent & { currentTarget: HTMLTableElement; target: HTMLTableElement }) => { this.onGridClick($event); }} data-rozie-s-d5dcab4c><thead class="rdt-thead" role="rowgroup" data-rozie-s-d5dcab4c>${repeat<any>(this._headerGroups.value, (hg, hgLevel) => hg.id, (hg, hgLevel) => html`<tr class="rdt-tr" role="row" aria-rowindex=${rozieAttr(hgLevel + 1)} data-rozie-s-d5dcab4c>${this.colsWindowed() ? html`<th class="rdt-col-spacer" aria-hidden="true" style=${rozieStyle('width:' + this.colPadLeft() + 'px;padding:0;border:0')} data-rozie-s-d5dcab4c></th>` : nothing}${repeat<any>(this.windowedHeadersFor(hg, hgLevel), (wh, _idx) => wh.header.id, (wh, _idx) => html`<th class="${Object.entries({ "rdt-th": true, 'rdt-select-th': this.isSelectColumn(wh.header.column.id), 'rdt-expander-th': this.isExpanderColumn(wh.header.column.id), 'rdt-pinned': this.headerPinSide(wh.header) !== '', 'rdt-th-resizing': this.columnIsResizing(wh.header.column.id), 'rdt-cell-active': this.isActiveCell('__header', this.headerColIndexOf(hg, wh.header), hgLevel) }).filter(([, v]) => v).map(([k]) => k).join(' ')}" role="columnheader" data-col=${rozieAttr(wh.header.column.id)} data-grid-cell="" data-row="__header" data-header-level=${rozieAttr(hgLevel)} colspan=${rozieAttr(wh.span > 1 ? wh.span : null)} data-col-index=${rozieAttr(this.headerColIndexOf(hg, wh.header))} aria-colindex=${rozieAttr(this.headerLeafStart(hg, wh.header) + 1)} tabindex=${rozieAttr(this.cellTabindex('__header', this.headerColIndexOf(hg, wh.header), hgLevel))} aria-sort=${rozieAttr(wh.header.isPlaceholder ? null : this.ariaSortFor(wh.header.column.id))} style=${rozieStyle(this.thStyle(wh.header, wh.width))} data-rozie-s-d5dcab4c>${wh.header.isPlaceholder ? html`<span style="display:contents" data-rozie-s-d5dcab4c></span>` : this.isSelectColumn(wh.header.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.rozieSlots?.['selectAll'] !== undefined ? this.rozieSlots?.['selectAll']!({checked: this.isAllRowsSelected(), indeterminate: this.isSomeRowsSelected(), toggle: this.onToggleAllRows}) : this.selectAll !== undefined ? this.selectAll({checked: this.isAllRowsSelected(), indeterminate: this.isSomeRowsSelected(), toggle: this.onToggleAllRows}) : html`<slot name="selectAll" data-rozie-params=${(() => { try { return JSON.stringify({checked: this.isAllRowsSelected(), indeterminate: this.isSomeRowsSelected()}); } catch { return '{}'; } })()} @rozie-select-all-toggle=${($event: CustomEvent) => ((this.onToggleAllRows) as (...args: any[]) => any)($event.detail)}>${this.selectionMode === 'multiple' ? html`<input class="rdt-select-all" type="checkbox" aria-label=${rozieAttr(this.labelsFor().selectAllRows)} .checked=${this.isAllRowsSelected()} @change=${($event: Event & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onToggleAllRows($event); }} data-rozie-s-d5dcab4c />` : nothing}</slot>`}</span>` : this.isExpanderColumn(wh.header.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c></span>` : html`<span style="display:contents" data-rozie-s-d5dcab4c>${wh.header.column.getCanSort && wh.header.column.getCanSort() ? html`<button class="rdt-sort-btn" type="button" @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onHeaderSort(wh.header.column.id, $event); }} data-rozie-s-d5dcab4c><span class="rdt-header-label" data-rozie-s-d5dcab4c>${this.rozieSlots?.[`colHeader-${wh.header.column.id}`] !== undefined ? this.rozieSlots?.[`colHeader-${wh.header.column.id}`]!({columnId: wh.header.column.id, column: wh.header.column, label: this.headerLabel(wh.header.column.id)}) : html`<slot name="${`colHeader-${wh.header.column.id}`}" data-rozie-params=${(() => { try { return JSON.stringify({columnId: wh.header.column.id, column: wh.header.column, label: this.headerLabel(wh.header.column.id)}); } catch { return '{}'; } })()}>${this.rozieSlots?.['colHeader'] !== undefined ? this.rozieSlots?.['colHeader']!({columnId: wh.header.column.id, column: wh.header.column, label: this.headerLabel(wh.header.column.id)}) : this.colHeader !== undefined ? this.colHeader({columnId: wh.header.column.id, column: wh.header.column, label: this.headerLabel(wh.header.column.id)}) : html`<slot name="colHeader" data-rozie-params=${(() => { try { return JSON.stringify({columnId: wh.header.column.id, column: wh.header.column, label: this.headerLabel(wh.header.column.id)}); } catch { return '{}'; } })()}>${rozieDisplay(this.headerLabel(wh.header.column.id))}</slot>`}</slot>`}</span><span class="rdt-sort-ind" aria-hidden="true" data-rozie-s-d5dcab4c>${rozieDisplay(this.sortIndicator(wh.header.column.id))}</span></button>` : html`<span style="display:contents" data-rozie-s-d5dcab4c><span class="rdt-header-label" data-rozie-s-d5dcab4c>${this.rozieSlots?.[`colHeader-${wh.header.column.id}`] !== undefined ? this.rozieSlots?.[`colHeader-${wh.header.column.id}`]!({columnId: wh.header.column.id, column: wh.header.column, label: this.headerLabel(wh.header.column.id)}) : html`<slot name="${`colHeader-${wh.header.column.id}`}" data-rozie-params=${(() => { try { return JSON.stringify({columnId: wh.header.column.id, column: wh.header.column, label: this.headerLabel(wh.header.column.id)}); } catch { return '{}'; } })()}>${this.rozieSlots?.['colHeader'] !== undefined ? this.rozieSlots?.['colHeader']!({columnId: wh.header.column.id, column: wh.header.column, label: this.headerLabel(wh.header.column.id)}) : this.colHeader !== undefined ? this.colHeader({columnId: wh.header.column.id, column: wh.header.column, label: this.headerLabel(wh.header.column.id)}) : html`<slot name="colHeader" data-rozie-params=${(() => { try { return JSON.stringify({columnId: wh.header.column.id, column: wh.header.column, label: this.headerLabel(wh.header.column.id)}); } catch { return '{}'; } })()}>${rozieDisplay(this.headerLabel(wh.header.column.id))}</slot>`}</slot>`}</span></span>`}${this.columnHasMenu(wh.header.column.id) ? html`<rozie-popover trigger="click" placement="bottom-end" strategy="fixed" .offset=${4} data-rozie-s-d5dcab4c><button class="rdt-col-menu-trigger" type="button" aria-label=${rozieAttr(this.labelsFor().columnOptions(this.headerLabel(wh.header.column.id)))} data-rozie-s-d5dcab4c slot="anchor">⋯</button><div class="rdt-col-menu" role="menu" data-rozie-s-d5dcab4c>${this.columnCanPin(wh.header.column.id) ? html`<button class="rdt-col-menu-item" type="button" role="menuitem" aria-pressed=${this.columnPinSide(wh.header.column.id) === 'start'} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onPinColumn(wh.header.column.id, 'start', $event); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.labelsFor().pinStart)}</button>` : nothing}${this.columnCanPin(wh.header.column.id) ? html`<button class="rdt-col-menu-item" type="button" role="menuitem" aria-pressed=${this.columnPinSide(wh.header.column.id) === 'end'} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onPinColumn(wh.header.column.id, 'end', $event); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.labelsFor().pinEnd)}</button>` : nothing}${this.columnCanPin(wh.header.column.id) ? html`<button class="rdt-col-menu-item" type="button" role="menuitem" aria-pressed=${!this.columnPinSide(wh.header.column.id)} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onPinColumn(wh.header.column.id, false, $event); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.labelsFor().unpin)}</button>` : nothing}${this.columnCanPin(wh.header.column.id) && this.columnCanHide(wh.header.column.id) ? html`<hr class="rdt-col-menu-sep" data-rozie-s-d5dcab4c />` : nothing}${this.columnCanHide(wh.header.column.id) ? html`<button class="rdt-col-menu-item" type="button" role="menuitem" @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onHideColumn(wh.header.column.id, $event); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.labelsFor().hideColumn)}</button>` : nothing}</div></rozie-popover>` : nothing}${this.columnCanResize(wh.header.column.id) ? html`<button class="rdt-resize-handle" type="button" aria-label=${rozieAttr(this.labelsFor().resizeColumn(this.headerLabel(wh.header.column.id)))} @pointerdown=${($event: PointerEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onResizeStart(wh.header.column.id, $event); }} @touchstart=${($event: TouchEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onResizeStart(wh.header.column.id, $event); }} data-rozie-s-d5dcab4c><span class="rdt-resize-grip" aria-hidden="true" data-rozie-s-d5dcab4c></span></button>` : nothing}</span>`}</th>`)}${this.colsWindowed() ? html`<th class="rdt-col-spacer" aria-hidden="true" style=${rozieStyle('width:' + this.colPadRight() + 'px;padding:0;border:0')} data-rozie-s-d5dcab4c></th>` : nothing}</tr>`)}${this.hasAnyFilterableColumn() ? html`<tr class="rdt-filter-row" data-rozie-s-d5dcab4c>${this.colsWindowed() ? html`<th class="rdt-col-spacer" aria-hidden="true" style=${rozieStyle('width:' + this.colPadLeft() + 'px;padding:0;border:0')} data-rozie-s-d5dcab4c></th>` : nothing}${repeat<any>(this.windowedHeadersFor(this._headerGroups.value[this._headerGroups.value.length - 1], this._headerGroups.value.length - 1), (wh, _idx) => wh.header.id, (wh, _idx) => html`<th class="${Object.entries({ "rdt-filter-cell": true, 'rdt-pinned': this.columnPinSide(wh.header.column.id) !== '' }).filter(([, v]) => v).map(([k]) => k).join(' ')}" role="presentation" data-col=${rozieAttr(wh.header.column.id)} style=${rozieStyle(this.pinStyle(wh.header.column.id))} data-rozie-s-d5dcab4c>${this.isSelectColumn(wh.header.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c></span>` : this.isExpanderColumn(wh.header.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c></span>` : html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.columnIsFilterable(wh.header.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.rozieSlots?.[`filter-${wh.header.column.id}`] !== undefined ? this.rozieSlots?.[`filter-${wh.header.column.id}`]!({columnId: wh.header.column.id, value: this.columnFilterValue(wh.header.column.id), uniqueValues: this.getFacetedUniqueValues(wh.header.column.id), minMax: this.getFacetedMinMaxValues(wh.header.column.id), columnLabel: this.headerLabel(wh.header.column.id), setFilter: this.setColumnFilter, labels: this.labelsFor()}) : html`<slot name="${`filter-${wh.header.column.id}`}" data-rozie-params=${(() => { try { return JSON.stringify({columnId: wh.header.column.id, value: this.columnFilterValue(wh.header.column.id), uniqueValues: this.getFacetedUniqueValues(wh.header.column.id), minMax: this.getFacetedMinMaxValues(wh.header.column.id), columnLabel: this.headerLabel(wh.header.column.id), labels: this.labelsFor()}); } catch { return '{}'; } })()} @rozie-default-set-filter=${($event: CustomEvent) => ((this.setColumnFilter) as (...args: any[]) => any)($event.detail)}>${this.rozieSlots?.['filter'] !== undefined ? this.rozieSlots?.['filter']!({columnId: wh.header.column.id, value: this.columnFilterValue(wh.header.column.id), uniqueValues: this.getFacetedUniqueValues(wh.header.column.id), minMax: this.getFacetedMinMaxValues(wh.header.column.id), columnLabel: this.headerLabel(wh.header.column.id), setFilter: this.setColumnFilter, labels: this.labelsFor()}) : this.filter !== undefined ? this.filter({columnId: wh.header.column.id, value: this.columnFilterValue(wh.header.column.id), uniqueValues: this.getFacetedUniqueValues(wh.header.column.id), minMax: this.getFacetedMinMaxValues(wh.header.column.id), columnLabel: this.headerLabel(wh.header.column.id), setFilter: this.setColumnFilter, labels: this.labelsFor()}) : html`<slot name="filter" data-rozie-params=${(() => { try { return JSON.stringify({columnId: wh.header.column.id, value: this.columnFilterValue(wh.header.column.id), uniqueValues: this.getFacetedUniqueValues(wh.header.column.id), minMax: this.getFacetedMinMaxValues(wh.header.column.id), columnLabel: this.headerLabel(wh.header.column.id), labels: this.labelsFor()}); } catch { return '{}'; } })()} @rozie-filter-set-filter=${($event: CustomEvent) => ((this.setColumnFilter) as (...args: any[]) => any)($event.detail)}><input class="rdt-col-filter" type="text" aria-label=${rozieAttr(this.labelsFor().filterColumn(this.headerLabel(wh.header.column.id)))} .value=${this.columnFilterValue(wh.header.column.id)} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onColumnFilterInput(wh.header.column.id, $event); }} @click=${($event: MouseEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.stopEvent($event); }} data-rozie-s-d5dcab4c /></slot>`}</slot>`}</span>` : nothing}</span>`}</th>`)}${this.colsWindowed() ? html`<th class="rdt-col-spacer" aria-hidden="true" style=${rozieStyle('width:' + this.colPadRight() + 'px;padding:0;border:0')} data-rozie-s-d5dcab4c></th>` : nothing}</tr>` : nothing}</thead><tbody class="rdt-tbody" role="rowgroup" data-rozie-s-d5dcab4c><tr class="rdt-spacer" aria-hidden="true" data-rozie-s-d5dcab4c><td colspan=${rozieAttr(this.windowedColSpan())} style=${rozieStyle('height:' + this.padTop() + 'px;padding:0;border:0')} data-rozie-s-d5dcab4c></td></tr>${repeat<any>(this.windowedRows(), (wr, _idx) => wr.row.id, (wr, _idx) => html`<tr class="rdt-tr ${(rozieClass([{ 'rdt-group-header': this.rowIsGrouped(wr.row), 'rdt-row-pinned': wr.pinned, 'rdt-placeholder-row': this.rowIsLazyPlaceholder(wr.row) }, this.rowClassFor(wr.row, wr.vi.index)]))}" role="row" data-row=${rozieAttr(wr.vi.index)} aria-rowindex=${rozieAttr(this.headerRowCount() + wr.vi.index + 1)} data-index=${rozieAttr(wr.vi.index)} data-pinned=${rozieAttr(wr.pinned ? 'true' : null)} data-depth=${rozieAttr(wr.row.depth)} data-group-header=${rozieAttr(this.rowIsGrouped(wr.row) ? wr.row.id : null)} data-group-leaf=${rozieAttr(this.groupingActive() && !this.rowIsGrouped(wr.row) ? wr.row.id : null)} aria-expanded=${rozieAttr(this.rowIsGrouped(wr.row) ? !!this.rowIsExpanded(wr.row) : null)} aria-selected=${rozieAttr(this.selectionMode !== 'none' ? !!this.rowIsSelected(wr.row) : null)} aria-level=${rozieAttr(this.groupingActive() ? wr.row.depth + 1 : null)} aria-busy=${rozieAttr(this.rowIsLazyPlaceholder(wr.row) ? 'true' : null)} data-rozie-s-d5dcab4c>${this.colsWindowed() ? html`<td class="rdt-col-spacer" aria-hidden="true" style=${rozieStyle('width:' + this.colPadLeft() + 'px;padding:0;border:0')} data-rozie-s-d5dcab4c></td>` : nothing}${repeat<any>(this.windowedCells(wr.row), (cell, _idx) => cell.id, (cell, _idx) => html`<td class="${Object.entries({ "rdt-td": true, 'rdt-select-td': this.isSelectColumn(cell.column.id), 'rdt-expander-td': this.isExpanderColumn(cell.column.id), 'rdt-pinned': this.columnPinSide(cell.column.id) !== '', 'rdt-in-range': this.inRange(wr.vi.index, this.colIndexOf(wr.row, cell)), 'rdt-cell-active': this.isActiveCell(String(wr.vi.index), this.colIndexOf(wr.row, cell)) }).filter(([, v]) => v).map(([k]) => k).join(' ')}" role=${rozieAttr(this.cellRole())} data-col=${rozieAttr(cell.column.id)} data-grid-cell="" data-row=${rozieAttr(wr.vi.index)} data-col-index=${rozieAttr(this.colIndexOf(wr.row, cell))} tabindex=${rozieAttr(this.cellTabindex(String(wr.vi.index), this.colIndexOf(wr.row, cell)))} style=${rozieStyle(this.bodyCellStyle(wr.row, cell.column.id))} aria-invalid=${rozieAttr(this.cellAriaInvalid(wr.vi.index, this.colIndexOf(wr.row, cell)))} aria-colindex=${rozieAttr(this.colIndexOf(wr.row, cell) + 1)} aria-selected=${rozieAttr(this.inRange(wr.vi.index, this.colIndexOf(wr.row, cell)) ? 'true' : null)} data-in-range=${rozieAttr(this.inRange(wr.vi.index, this.colIndexOf(wr.row, cell)) ? 'true' : null)} data-agg-cell=${rozieAttr(this.cellIsAggregated(cell) ? cell.column.id : null)} data-rozie-s-d5dcab4c>${this.rowIsLazyPlaceholder(wr.row) && this.isSelectColumn(cell.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c><input class="rdt-select-placeholder" type="checkbox" disabled="" tabindex="-1" aria-hidden="true" style="visibility:hidden" data-rozie-s-d5dcab4c /></span>` : this.rowIsLazyPlaceholder(wr.row) && this.isExpanderColumn(cell.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c></span>` : this.rowIsLazyPlaceholder(wr.row) ? html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.rozieSlots?.['placeholder'] !== undefined ? this.rozieSlots?.['placeholder']!({index: wr.vi.index, columnId: cell.column.id}) : this.placeholder !== undefined ? this.placeholder({index: wr.vi.index, columnId: cell.column.id}) : html`<slot name="placeholder" data-rozie-params=${(() => { try { return JSON.stringify({index: wr.vi.index, columnId: cell.column.id}); } catch { return '{}'; } })()}><span class="rdt-skeleton" aria-hidden="true" data-rozie-s-d5dcab4c>&#8203;</span></slot>`}</span>` : this.isExpanderColumn(cell.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.rowCanExpand(wr.row) ? html`<button class="rdt-expander" type="button" data-expander="" aria-expanded=${!!this.rowIsExpanded(wr.row)} aria-label=${rozieAttr(this.rowIsExpanded(wr.row) ? this.labelsFor().collapseRow : this.labelsFor().expandRow)} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onToggleExpand(wr.row, $event); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.rowIsExpanded(wr.row) ? '▾' : '▸')}</button>` : nothing}</span>` : this.isSelectColumn(cell.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.rozieSlots?.['selectCell'] !== undefined ? this.rozieSlots?.['selectCell']!({row: this.cellSlotRow(wr.row), checked: this.rowIsSelected(wr.row), toggle: e => this.onToggleRow(wr.row, e)}) : this.selectCell !== undefined ? this.selectCell({row: this.cellSlotRow(wr.row), checked: this.rowIsSelected(wr.row), toggle: e => this.onToggleRow(wr.row, e)}) : html`<slot name="selectCell" data-rozie-params=${(() => { try { return JSON.stringify({row: this.cellSlotRow(wr.row), checked: this.rowIsSelected(wr.row)}); } catch { return '{}'; } })()} @rozie-select-cell-toggle=${($event: CustomEvent) => ((e => this.onToggleRow(wr.row, e)) as (...args: any[]) => any)($event.detail)}><input class="rdt-select-row" type="checkbox" aria-label=${rozieAttr(this.labelsFor().selectRow)} .checked=${this.rowIsSelected(wr.row)} @change=${($event: Event & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onToggleRow(wr.row, $event); }} data-rozie-s-d5dcab4c /></slot>`}</span>` : this.cellIsGrouped(cell) ? html`<span style="display:contents" data-rozie-s-d5dcab4c><button class="rdt-expander rdt-group-toggle" type="button" data-expander="" aria-expanded=${!!this.rowIsExpanded(wr.row)} aria-label=${rozieAttr(this.rowIsExpanded(wr.row) ? this.labelsFor().collapseGroup : this.labelsFor().expandGroup)} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onToggleExpand(wr.row, $event); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.rowIsExpanded(wr.row) ? '▾' : '▸')}</button><span class="rdt-group-value" data-rozie-s-d5dcab4c>${this.rozieSlots?.[`cell-${cell.column.id}`] !== undefined ? this.rozieSlots?.[`cell-${cell.column.id}`]!({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: cell.getValue()}) : html`<slot name="${`cell-${cell.column.id}`}" data-rozie-params=${(() => { try { return JSON.stringify({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: cell.getValue()}); } catch { return '{}'; } })()}>${this.rozieSlots?.['cell'] !== undefined ? this.rozieSlots?.['cell']!({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: cell.getValue()}) : this.cell !== undefined ? this.cell({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: cell.getValue()}) : html`<slot name="cell" data-rozie-params=${(() => { try { return JSON.stringify({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: cell.getValue()}); } catch { return '{}'; } })()}>${rozieDisplay(cell.getValue())}</slot>`}</slot>`}</span><span class="rdt-group-count" data-rozie-s-d5dcab4c>${rozieDisplay('(' + this.groupSubRowCount(wr.row) + ')')}</span></span>` : this.isEditing(wr.vi.index, this.colIndexOf(wr.row, cell)) ? html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.editorTypeOf(cell.column.id) === 'number' ? html`<input class="rdt-cell-editor" type="text" data-editing-cell="" data-builtin-editor="" aria-invalid=${rozieAttr(this._invalidMsg.value ? 'true' : null)} .value=${this.editorValueFor(cell.column.id)} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onCellEditorInput(cell.column.id, $event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorKeyDown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorBlur($event); }} data-rozie-s-d5dcab4c />` : this.editorTypeOf(cell.column.id) === 'select' ? html`<select class="rdt-cell-editor" data-editing-cell="" data-builtin-editor="" aria-invalid=${rozieAttr(this._invalidMsg.value ? 'true' : null)} .value=${this.selectEditorValueFor(cell.column.id)} @change=${($event: Event & { currentTarget: HTMLSelectElement; target: HTMLSelectElement }) => { this.onCellEditorInput(cell.column.id, $event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLSelectElement; target: HTMLSelectElement }) => { this.onEditorKeyDown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLSelectElement; target: HTMLSelectElement }) => { this.onEditorBlur($event); }} data-rozie-s-d5dcab4c>${repeat<any>(this.editorOptionsOf(cell.column.id), (opt, _idx) => opt.value, (opt, _idx) => html`<option value=${rozieAttr(opt.value)} .selected=${opt.value === this.selectEditorValueFor(cell.column.id)} data-rozie-s-d5dcab4c>${rozieDisplay(opt.label)}</option>`)}</select>` : this.editorTypeOf(cell.column.id) === 'checkbox' ? html`<input class="rdt-cell-editor" type="checkbox" data-editing-cell="" data-builtin-editor="" aria-invalid=${rozieAttr(this._invalidMsg.value ? 'true' : null)} .checked=${this.editorCheckedFor(cell.column.id)} @change=${($event: Event & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onCellEditorCheckbox(cell.column.id, $event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorKeyDown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorBlur($event); }} data-rozie-s-d5dcab4c />` : this.editorTypeOf(cell.column.id) === 'date' ? html`<input class="rdt-cell-editor" type="date" data-editing-cell="" data-builtin-editor="" aria-invalid=${rozieAttr(this._invalidMsg.value ? 'true' : null)} .value=${this.editorDateValueFor(cell.column.id)} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onCellEditorInput(cell.column.id, $event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorKeyDown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorBlur($event); }} data-rozie-s-d5dcab4c />` : this.editorTypeOf(cell.column.id) === 'custom' ? html`<span style="display:contents" data-custom-editor="" @keydown=${($event: KeyboardEvent & { currentTarget: HTMLSpanElement; target: HTMLSpanElement }) => { this.onEditorDropinKeyDown($event); }} @focusout=${($event: Event & { currentTarget: HTMLSpanElement; target: HTMLSpanElement }) => { this.onEditorDropinFocusOut($event); }} data-rozie-s-d5dcab4c>${this.rozieSlots?.[`editor-${cell.column.id}`] !== undefined ? this.rozieSlots?.[`editor-${cell.column.id}`]!({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: this.editorValueFor(cell.column.id), commit: this.editorCommitFor(cell.column.id), cancel: this.editorCancelFor(), columnLabel: this.headerLabel(cell.column.id), autofocus: this.editorAutofocusFor(cell.column.id, wr.vi.index), typedText: this.typedTextFor(cell.column.id, wr.vi.index), rangeSize: this.inRowEdit() ? 1 : this.rangeSize(), labels: this.labelsFor()}) : html`<slot name="${`editor-${cell.column.id}`}" data-rozie-params=${(() => { try { return JSON.stringify({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: this.editorValueFor(cell.column.id), commit: this.editorCommitFor(cell.column.id), cancel: this.editorCancelFor(), columnLabel: this.headerLabel(cell.column.id), autofocus: this.editorAutofocusFor(cell.column.id, wr.vi.index), typedText: this.typedTextFor(cell.column.id, wr.vi.index), rangeSize: this.inRowEdit() ? 1 : this.rangeSize(), labels: this.labelsFor()}); } catch { return '{}'; } })()}>${this.rozieSlots?.['editor'] !== undefined ? this.rozieSlots?.['editor']!({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: this.editorValueFor(cell.column.id), commit: this.editorCommitFor(cell.column.id), cancel: this.editorCancelFor(), columnLabel: this.headerLabel(cell.column.id), autofocus: this.editorAutofocusFor(cell.column.id, wr.vi.index), typedText: this.typedTextFor(cell.column.id, wr.vi.index), rangeSize: this.inRowEdit() ? 1 : this.rangeSize(), labels: this.labelsFor()}) : this.editor !== undefined ? this.editor({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: this.editorValueFor(cell.column.id), commit: this.editorCommitFor(cell.column.id), cancel: this.editorCancelFor(), columnLabel: this.headerLabel(cell.column.id), autofocus: this.editorAutofocusFor(cell.column.id, wr.vi.index), typedText: this.typedTextFor(cell.column.id, wr.vi.index), rangeSize: this.inRowEdit() ? 1 : this.rangeSize(), labels: this.labelsFor()}) : html`<slot name="editor" data-rozie-params=${(() => { try { return JSON.stringify({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: this.editorValueFor(cell.column.id), commit: this.editorCommitFor(cell.column.id), cancel: this.editorCancelFor(), columnLabel: this.headerLabel(cell.column.id), autofocus: this.editorAutofocusFor(cell.column.id, wr.vi.index), typedText: this.typedTextFor(cell.column.id, wr.vi.index), rangeSize: this.inRowEdit() ? 1 : this.rangeSize(), labels: this.labelsFor()}); } catch { return '{}'; } })()}><input class="rdt-cell-editor" type="text" data-editing-cell="" data-builtin-editor="" aria-invalid=${rozieAttr(this._invalidMsg.value ? 'true' : null)} .value=${this.editorValueFor(cell.column.id)} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onCellEditorInput(cell.column.id, $event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorKeyDown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorBlur($event); }} data-rozie-s-d5dcab4c /></slot>`}</slot>`}</span>` : html`<input class="rdt-cell-editor" type="text" data-editing-cell="" data-builtin-editor="" aria-invalid=${rozieAttr(this._invalidMsg.value ? 'true' : null)} .value=${this.editorValueFor(cell.column.id)} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onCellEditorInput(cell.column.id, $event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorKeyDown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorBlur($event); }} data-rozie-s-d5dcab4c />`}</span>` : this.cellIsPlaceholder(cell) ? html`<span style="display:contents" data-rozie-s-d5dcab4c></span>` : html`<span class="rdt-cell-value" data-rozie-s-d5dcab4c>${this.rozieSlots?.[`cell-${cell.column.id}`] !== undefined ? this.rozieSlots?.[`cell-${cell.column.id}`]!({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: cell.getValue()}) : html`<slot name="${`cell-${cell.column.id}`}" data-rozie-params=${(() => { try { return JSON.stringify({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: cell.getValue()}); } catch { return '{}'; } })()}>${this.rozieSlots?.['cell'] !== undefined ? this.rozieSlots?.['cell']!({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: cell.getValue()}) : this.cell !== undefined ? this.cell({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: cell.getValue()}) : html`<slot name="cell" data-rozie-params=${(() => { try { return JSON.stringify({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(wr.row), value: cell.getValue()}); } catch { return '{}'; } })()}>${rozieDisplay(cell.getValue())}</slot>`}</slot>`}</span>`}${this.isFillHandleCell(wr.vi.index, this.colIndexOf(wr.row, cell)) ? html`<span class="rdt-fill-handle" data-fill-handle="" data-rdt-fill-handle="" aria-hidden="true" @pointerdown=${($event: PointerEvent & { currentTarget: HTMLSpanElement; target: HTMLSpanElement }) => { this.onFillHandlePointerDown($event); }} data-rozie-s-d5dcab4c></span>` : nothing}</td>`)}${this.colsWindowed() ? html`<td class="rdt-col-spacer" aria-hidden="true" style=${rozieStyle('width:' + this.colPadRight() + 'px;padding:0;border:0')} data-rozie-s-d5dcab4c></td>` : nothing}</tr>${this.rowShowsDetail(wr.row) ? html`<tr class="rdt-detail-row" role="row" data-detail-row=${rozieAttr(wr.row.id)} data-rozie-s-d5dcab4c><td class="rdt-detail-cell" colspan=${rozieAttr(this.windowedColSpan())} data-rozie-s-d5dcab4c>${this.rozieSlots?.['detail'] !== undefined ? this.rozieSlots?.['detail']!({row: wr.row.original}) : this.detail !== undefined ? this.detail({row: wr.row.original}) : html`<slot name="detail" data-rozie-params=${(() => { try { return JSON.stringify({row: wr.row.original}); } catch { return '{}'; } })()}></slot>`}</td></tr>` : nothing}`)}${this.emptyRowShown() ? html`<tr class="rdt-empty" role="row" aria-rowindex=${rozieAttr(this.headerRowCount() + 1)} data-rozie-s-d5dcab4c><td class="rdt-empty-cell" role=${rozieAttr(this.cellRole())} colspan=${rozieAttr(this.windowedColSpan())} data-rozie-s-d5dcab4c><slot name="empty">${rozieDisplay(this.labelsFor().empty)}</slot></td></tr>` : nothing}<tr class="rdt-spacer" aria-hidden="true" data-rozie-s-d5dcab4c><td colspan=${rozieAttr(this.windowedColSpan())} style=${rozieStyle('height:' + this.padBottom() + 'px;padding:0;border:0')} data-rozie-s-d5dcab4c></td></tr></tbody></table></div>` : html`<table class="${Object.entries({ "rozie-data-table": true, 'rdt-sticky': this.stickyHeader, 'rdt-column-lines': this.columnLines }).filter(([, v]) => v).map(([k]) => k).join(' ')}" role=${rozieAttr(this.tableRole())} aria-rowcount=${rozieAttr(this.gridAriaRowCount())} aria-colcount=${rozieAttr(this.gridAriaColCount())} aria-busy=${rozieAttr(this.loading ? 'true' : null)} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLTableElement; target: HTMLTableElement }) => { this.onGridKeyDown($event); }} @focusin=${($event: Event & { currentTarget: HTMLTableElement; target: HTMLTableElement }) => { this.syncActiveFromEvent($event); }} @focusout=${($event: Event & { currentTarget: HTMLTableElement; target: HTMLTableElement }) => { this.onGridFocusOut($event); }} @mousedown=${($event: MouseEvent & { currentTarget: HTMLTableElement; target: HTMLTableElement }) => { this.onGridMouseDown($event); }} @dblclick=${($event: Event & { currentTarget: HTMLTableElement; target: HTMLTableElement }) => { this.onGridDblClick($event); }} @click=${($event: MouseEvent & { currentTarget: HTMLTableElement; target: HTMLTableElement }) => { this.onGridClick($event); }} data-rozie-s-d5dcab4c><thead class="rdt-thead" role="rowgroup" data-rozie-s-d5dcab4c>${repeat<any>(this._headerGroups.value, (hg, hgLevel) => hg.id, (hg, hgLevel) => html`<tr class="rdt-tr" role="row" aria-rowindex=${rozieAttr(hgLevel + 1)} data-rozie-s-d5dcab4c>${repeat<any>(hg.headers, (header, _idx) => header.id, (header, _idx) => html`<th class="${Object.entries({ "rdt-th": true, 'rdt-select-th': this.isSelectColumn(header.column.id), 'rdt-expander-th': this.isExpanderColumn(header.column.id), 'rdt-pinned': this.headerPinSide(header) !== '', 'rdt-th-resizing': this.columnIsResizing(header.column.id), 'rdt-cell-active': this.isActiveCell('__header', this.headerColIndexOf(hg, header), hgLevel) }).filter(([, v]) => v).map(([k]) => k).join(' ')}" role="columnheader" data-col=${rozieAttr(header.column.id)} data-grid-cell="" data-row="__header" data-header-level=${rozieAttr(hgLevel)} colspan=${rozieAttr(header.colSpan > 1 ? header.colSpan : null)} data-col-index=${rozieAttr(this.headerColIndexOf(hg, header))} aria-colindex=${rozieAttr(this.headerLeafStart(hg, header) + 1)} tabindex=${rozieAttr(this.cellTabindex('__header', this.headerColIndexOf(hg, header), hgLevel))} aria-sort=${rozieAttr(header.isPlaceholder ? null : this.ariaSortFor(header.column.id))} style=${rozieStyle(this.thStyle(header))} data-rozie-s-d5dcab4c>${header.isPlaceholder ? html`<span style="display:contents" data-rozie-s-d5dcab4c></span>` : this.isSelectColumn(header.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.rozieSlots?.['selectAll'] !== undefined ? this.rozieSlots?.['selectAll']!({checked: this.isAllRowsSelected(), indeterminate: this.isSomeRowsSelected(), toggle: this.onToggleAllRows}) : this.selectAll !== undefined ? this.selectAll({checked: this.isAllRowsSelected(), indeterminate: this.isSomeRowsSelected(), toggle: this.onToggleAllRows}) : html`<slot name="selectAll" data-rozie-params=${(() => { try { return JSON.stringify({checked: this.isAllRowsSelected(), indeterminate: this.isSomeRowsSelected()}); } catch { return '{}'; } })()} @rozie-select-all-toggle=${($event: CustomEvent) => ((this.onToggleAllRows) as (...args: any[]) => any)($event.detail)}>${this.selectionMode === 'multiple' ? html`<input class="rdt-select-all" type="checkbox" aria-label=${rozieAttr(this.labelsFor().selectAllRows)} .checked=${this.isAllRowsSelected()} @change=${($event: Event & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onToggleAllRows($event); }} data-rozie-s-d5dcab4c />` : nothing}</slot>`}</span>` : this.isExpanderColumn(header.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c></span>` : html`<span style="display:contents" data-rozie-s-d5dcab4c>${header.column.getCanSort && header.column.getCanSort() ? html`<button class="rdt-sort-btn" type="button" @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onHeaderSort(header.column.id, $event); }} data-rozie-s-d5dcab4c><span class="rdt-header-label" data-rozie-s-d5dcab4c>${this.rozieSlots?.[`colHeader-${header.column.id}`] !== undefined ? this.rozieSlots?.[`colHeader-${header.column.id}`]!({columnId: header.column.id, column: header.column, label: this.headerLabel(header.column.id)}) : html`<slot name="${`colHeader-${header.column.id}`}" data-rozie-params=${(() => { try { return JSON.stringify({columnId: header.column.id, column: header.column, label: this.headerLabel(header.column.id)}); } catch { return '{}'; } })()}>${this.rozieSlots?.['colHeader'] !== undefined ? this.rozieSlots?.['colHeader']!({columnId: header.column.id, column: header.column, label: this.headerLabel(header.column.id)}) : this.colHeader !== undefined ? this.colHeader({columnId: header.column.id, column: header.column, label: this.headerLabel(header.column.id)}) : html`<slot name="colHeader" data-rozie-params=${(() => { try { return JSON.stringify({columnId: header.column.id, column: header.column, label: this.headerLabel(header.column.id)}); } catch { return '{}'; } })()}>${rozieDisplay(this.headerLabel(header.column.id))}</slot>`}</slot>`}</span><span class="rdt-sort-ind" aria-hidden="true" data-rozie-s-d5dcab4c>${rozieDisplay(this.sortIndicator(header.column.id))}</span></button>` : html`<span style="display:contents" data-rozie-s-d5dcab4c><span class="rdt-header-label" data-rozie-s-d5dcab4c>${this.rozieSlots?.[`colHeader-${header.column.id}`] !== undefined ? this.rozieSlots?.[`colHeader-${header.column.id}`]!({columnId: header.column.id, column: header.column, label: this.headerLabel(header.column.id)}) : html`<slot name="${`colHeader-${header.column.id}`}" data-rozie-params=${(() => { try { return JSON.stringify({columnId: header.column.id, column: header.column, label: this.headerLabel(header.column.id)}); } catch { return '{}'; } })()}>${this.rozieSlots?.['colHeader'] !== undefined ? this.rozieSlots?.['colHeader']!({columnId: header.column.id, column: header.column, label: this.headerLabel(header.column.id)}) : this.colHeader !== undefined ? this.colHeader({columnId: header.column.id, column: header.column, label: this.headerLabel(header.column.id)}) : html`<slot name="colHeader" data-rozie-params=${(() => { try { return JSON.stringify({columnId: header.column.id, column: header.column, label: this.headerLabel(header.column.id)}); } catch { return '{}'; } })()}>${rozieDisplay(this.headerLabel(header.column.id))}</slot>`}</slot>`}</span></span>`}${this.columnHasMenu(header.column.id) ? html`<rozie-popover trigger="click" placement="bottom-end" strategy="fixed" .offset=${4} data-rozie-s-d5dcab4c><button class="rdt-col-menu-trigger" type="button" aria-label=${rozieAttr(this.labelsFor().columnOptions(this.headerLabel(header.column.id)))} data-rozie-s-d5dcab4c slot="anchor">⋯</button><div class="rdt-col-menu" role="menu" data-rozie-s-d5dcab4c>${this.columnCanPin(header.column.id) ? html`<button class="rdt-col-menu-item" type="button" role="menuitem" aria-pressed=${this.columnPinSide(header.column.id) === 'start'} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onPinColumn(header.column.id, 'start', $event); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.labelsFor().pinStart)}</button>` : nothing}${this.columnCanPin(header.column.id) ? html`<button class="rdt-col-menu-item" type="button" role="menuitem" aria-pressed=${this.columnPinSide(header.column.id) === 'end'} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onPinColumn(header.column.id, 'end', $event); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.labelsFor().pinEnd)}</button>` : nothing}${this.columnCanPin(header.column.id) ? html`<button class="rdt-col-menu-item" type="button" role="menuitem" aria-pressed=${!this.columnPinSide(header.column.id)} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onPinColumn(header.column.id, false, $event); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.labelsFor().unpin)}</button>` : nothing}${this.columnCanPin(header.column.id) && this.columnCanHide(header.column.id) ? html`<hr class="rdt-col-menu-sep" data-rozie-s-d5dcab4c />` : nothing}${this.columnCanHide(header.column.id) ? html`<button class="rdt-col-menu-item" type="button" role="menuitem" @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onHideColumn(header.column.id, $event); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.labelsFor().hideColumn)}</button>` : nothing}</div></rozie-popover>` : nothing}${this.columnCanResize(header.column.id) ? html`<button class="rdt-resize-handle" type="button" aria-label=${rozieAttr(this.labelsFor().resizeColumn(this.headerLabel(header.column.id)))} @pointerdown=${($event: PointerEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onResizeStart(header.column.id, $event); }} @touchstart=${($event: TouchEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onResizeStart(header.column.id, $event); }} data-rozie-s-d5dcab4c><span class="rdt-resize-grip" aria-hidden="true" data-rozie-s-d5dcab4c></span></button>` : nothing}</span>`}</th>`)}</tr>`)}${this.hasAnyFilterableColumn() ? html`<tr class="rdt-filter-row" data-rozie-s-d5dcab4c>${repeat<any>(this._headerGroups.value[this._headerGroups.value.length - 1].headers, (header, _idx) => header.id, (header, _idx) => html`<th class="${Object.entries({ "rdt-filter-cell": true, 'rdt-pinned': this.columnPinSide(header.column.id) !== '' }).filter(([, v]) => v).map(([k]) => k).join(' ')}" role="presentation" style=${rozieStyle(this.pinStyle(header.column.id))} data-rozie-s-d5dcab4c>${this.isSelectColumn(header.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c></span>` : this.isExpanderColumn(header.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c></span>` : html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.columnIsFilterable(header.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.rozieSlots?.[`filter-${header.column.id}`] !== undefined ? this.rozieSlots?.[`filter-${header.column.id}`]!({columnId: header.column.id, value: this.columnFilterValue(header.column.id), uniqueValues: this.getFacetedUniqueValues(header.column.id), minMax: this.getFacetedMinMaxValues(header.column.id), columnLabel: this.headerLabel(header.column.id), setFilter: this.setColumnFilter, labels: this.labelsFor()}) : html`<slot name="${`filter-${header.column.id}`}" data-rozie-params=${(() => { try { return JSON.stringify({columnId: header.column.id, value: this.columnFilterValue(header.column.id), uniqueValues: this.getFacetedUniqueValues(header.column.id), minMax: this.getFacetedMinMaxValues(header.column.id), columnLabel: this.headerLabel(header.column.id), labels: this.labelsFor()}); } catch { return '{}'; } })()} @rozie-default-set-filter=${($event: CustomEvent) => ((this.setColumnFilter) as (...args: any[]) => any)($event.detail)}>${this.rozieSlots?.['filter'] !== undefined ? this.rozieSlots?.['filter']!({columnId: header.column.id, value: this.columnFilterValue(header.column.id), uniqueValues: this.getFacetedUniqueValues(header.column.id), minMax: this.getFacetedMinMaxValues(header.column.id), columnLabel: this.headerLabel(header.column.id), setFilter: this.setColumnFilter, labels: this.labelsFor()}) : this.filter !== undefined ? this.filter({columnId: header.column.id, value: this.columnFilterValue(header.column.id), uniqueValues: this.getFacetedUniqueValues(header.column.id), minMax: this.getFacetedMinMaxValues(header.column.id), columnLabel: this.headerLabel(header.column.id), setFilter: this.setColumnFilter, labels: this.labelsFor()}) : html`<slot name="filter" data-rozie-params=${(() => { try { return JSON.stringify({columnId: header.column.id, value: this.columnFilterValue(header.column.id), uniqueValues: this.getFacetedUniqueValues(header.column.id), minMax: this.getFacetedMinMaxValues(header.column.id), columnLabel: this.headerLabel(header.column.id), labels: this.labelsFor()}); } catch { return '{}'; } })()} @rozie-filter-set-filter=${($event: CustomEvent) => ((this.setColumnFilter) as (...args: any[]) => any)($event.detail)}><input class="rdt-col-filter" type="text" aria-label=${rozieAttr(this.labelsFor().filterColumn(this.headerLabel(header.column.id)))} .value=${this.columnFilterValue(header.column.id)} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onColumnFilterInput(header.column.id, $event); }} @click=${($event: MouseEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.stopEvent($event); }} data-rozie-s-d5dcab4c /></slot>`}</slot>`}</span>` : nothing}</span>`}</th>`)}</tr>` : nothing}</thead><tbody class="rdt-tbody" role="rowgroup" data-rozie-s-d5dcab4c>${repeat<any>(this._rows.value, (row, _idx) => row.id, (row, _idx) => html`<tr class="rdt-tr ${(rozieClass([{ 'rdt-group-header': this.rowIsGrouped(row) }, this.rowClassFor(row)]))}" role="row" data-depth=${rozieAttr(row.depth)} aria-rowindex=${rozieAttr(this.bodyAriaRowIndex(row))} data-group-header=${rozieAttr(this.rowIsGrouped(row) ? row.id : null)} data-group-leaf=${rozieAttr(this.groupingActive() && !this.rowIsGrouped(row) ? row.id : null)} aria-expanded=${rozieAttr(this.rowIsGrouped(row) ? !!this.rowIsExpanded(row) : null)} aria-selected=${rozieAttr(this.selectionMode !== 'none' ? !!this.rowIsSelected(row) : null)} aria-level=${rozieAttr(this.groupingActive() ? row.depth + 1 : null)} data-rozie-s-d5dcab4c>${repeat<any>(this.visibleCellsFor(row), (cell, _idx) => cell.id, (cell, _idx) => html`<td class="${Object.entries({ "rdt-td": true, 'rdt-select-td': this.isSelectColumn(cell.column.id), 'rdt-expander-td': this.isExpanderColumn(cell.column.id), 'rdt-pinned': this.columnPinSide(cell.column.id) !== '', 'rdt-in-range': this.inRange(this.rowIndexOf(row), this.colIndexOf(row, cell)), 'rdt-cell-active': this.isActiveCell(String(this.rowIndexOf(row)), this.colIndexOf(row, cell)) }).filter(([, v]) => v).map(([k]) => k).join(' ')}" role=${rozieAttr(this.cellRole())} data-col=${rozieAttr(cell.column.id)} data-grid-cell="" data-row=${rozieAttr(this.rowIndexOf(row))} data-col-index=${rozieAttr(this.colIndexOf(row, cell))} tabindex=${rozieAttr(this.cellTabindex(String(this.rowIndexOf(row)), this.colIndexOf(row, cell)))} style=${rozieStyle(this.bodyCellStyle(row, cell.column.id))} aria-invalid=${rozieAttr(this.cellAriaInvalid(this.rowIndexOf(row), this.colIndexOf(row, cell)))} aria-colindex=${rozieAttr(this.colIndexOf(row, cell) + 1)} aria-selected=${rozieAttr(this.inRange(this.rowIndexOf(row), this.colIndexOf(row, cell)) ? 'true' : null)} data-in-range=${rozieAttr(this.inRange(this.rowIndexOf(row), this.colIndexOf(row, cell)) ? 'true' : null)} data-agg-cell=${rozieAttr(this.cellIsAggregated(cell) ? cell.column.id : null)} data-rozie-s-d5dcab4c>${this.isExpanderColumn(cell.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.rowCanExpand(row) ? html`<button class="rdt-expander" type="button" data-expander="" aria-expanded=${!!this.rowIsExpanded(row)} aria-label=${rozieAttr(this.rowIsExpanded(row) ? this.labelsFor().collapseRow : this.labelsFor().expandRow)} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onToggleExpand(row, $event); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.rowIsExpanded(row) ? '▾' : '▸')}</button>` : nothing}</span>` : this.isSelectColumn(cell.column.id) ? html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.rozieSlots?.['selectCell'] !== undefined ? this.rozieSlots?.['selectCell']!({row: this.cellSlotRow(row), checked: this.rowIsSelected(row), toggle: e => this.onToggleRow(row, e)}) : this.selectCell !== undefined ? this.selectCell({row: this.cellSlotRow(row), checked: this.rowIsSelected(row), toggle: e => this.onToggleRow(row, e)}) : html`<slot name="selectCell" data-rozie-params=${(() => { try { return JSON.stringify({row: this.cellSlotRow(row), checked: this.rowIsSelected(row)}); } catch { return '{}'; } })()} @rozie-select-cell-toggle=${($event: CustomEvent) => ((e => this.onToggleRow(row, e)) as (...args: any[]) => any)($event.detail)}><input class="rdt-select-row" type="checkbox" aria-label=${rozieAttr(this.labelsFor().selectRow)} .checked=${this.rowIsSelected(row)} @change=${($event: Event & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onToggleRow(row, $event); }} data-rozie-s-d5dcab4c /></slot>`}</span>` : this.cellIsGrouped(cell) ? html`<span style="display:contents" data-rozie-s-d5dcab4c><button class="rdt-expander rdt-group-toggle" type="button" data-expander="" aria-expanded=${!!this.rowIsExpanded(row)} aria-label=${rozieAttr(this.rowIsExpanded(row) ? this.labelsFor().collapseGroup : this.labelsFor().expandGroup)} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onToggleExpand(row, $event); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.rowIsExpanded(row) ? '▾' : '▸')}</button><span class="rdt-group-value" data-rozie-s-d5dcab4c>${this.rozieSlots?.[`cell-${cell.column.id}`] !== undefined ? this.rozieSlots?.[`cell-${cell.column.id}`]!({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: cell.getValue()}) : html`<slot name="${`cell-${cell.column.id}`}" data-rozie-params=${(() => { try { return JSON.stringify({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: cell.getValue()}); } catch { return '{}'; } })()}>${this.rozieSlots?.['cell'] !== undefined ? this.rozieSlots?.['cell']!({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: cell.getValue()}) : this.cell !== undefined ? this.cell({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: cell.getValue()}) : html`<slot name="cell" data-rozie-params=${(() => { try { return JSON.stringify({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: cell.getValue()}); } catch { return '{}'; } })()}>${rozieDisplay(cell.getValue())}</slot>`}</slot>`}</span><span class="rdt-group-count" data-rozie-s-d5dcab4c>${rozieDisplay('(' + this.groupSubRowCount(row) + ')')}</span></span>` : this.isEditing(this.rowIndexOf(row), this.colIndexOf(row, cell)) ? html`<span style="display:contents" data-rozie-s-d5dcab4c>${this.editorTypeOf(cell.column.id) === 'number' ? html`<input class="rdt-cell-editor" type="text" data-editing-cell="" data-builtin-editor="" aria-invalid=${rozieAttr(this._invalidMsg.value ? 'true' : null)} .value=${this.editorValueFor(cell.column.id)} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onCellEditorInput(cell.column.id, $event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorKeyDown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorBlur($event); }} data-rozie-s-d5dcab4c />` : this.editorTypeOf(cell.column.id) === 'select' ? html`<select class="rdt-cell-editor" data-editing-cell="" data-builtin-editor="" aria-invalid=${rozieAttr(this._invalidMsg.value ? 'true' : null)} .value=${this.selectEditorValueFor(cell.column.id)} @change=${($event: Event & { currentTarget: HTMLSelectElement; target: HTMLSelectElement }) => { this.onCellEditorInput(cell.column.id, $event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLSelectElement; target: HTMLSelectElement }) => { this.onEditorKeyDown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLSelectElement; target: HTMLSelectElement }) => { this.onEditorBlur($event); }} data-rozie-s-d5dcab4c>${repeat<any>(this.editorOptionsOf(cell.column.id), (opt, _idx) => opt.value, (opt, _idx) => html`<option value=${rozieAttr(opt.value)} .selected=${opt.value === this.selectEditorValueFor(cell.column.id)} data-rozie-s-d5dcab4c>${rozieDisplay(opt.label)}</option>`)}</select>` : this.editorTypeOf(cell.column.id) === 'checkbox' ? html`<input class="rdt-cell-editor" type="checkbox" data-editing-cell="" data-builtin-editor="" aria-invalid=${rozieAttr(this._invalidMsg.value ? 'true' : null)} .checked=${this.editorCheckedFor(cell.column.id)} @change=${($event: Event & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onCellEditorCheckbox(cell.column.id, $event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorKeyDown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorBlur($event); }} data-rozie-s-d5dcab4c />` : this.editorTypeOf(cell.column.id) === 'date' ? html`<input class="rdt-cell-editor" type="date" data-editing-cell="" data-builtin-editor="" aria-invalid=${rozieAttr(this._invalidMsg.value ? 'true' : null)} .value=${this.editorDateValueFor(cell.column.id)} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onCellEditorInput(cell.column.id, $event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorKeyDown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorBlur($event); }} data-rozie-s-d5dcab4c />` : this.editorTypeOf(cell.column.id) === 'custom' ? html`<span style="display:contents" data-custom-editor="" @keydown=${($event: KeyboardEvent & { currentTarget: HTMLSpanElement; target: HTMLSpanElement }) => { this.onEditorDropinKeyDown($event); }} @focusout=${($event: Event & { currentTarget: HTMLSpanElement; target: HTMLSpanElement }) => { this.onEditorDropinFocusOut($event); }} data-rozie-s-d5dcab4c>${this.rozieSlots?.[`editor-${cell.column.id}`] !== undefined ? this.rozieSlots?.[`editor-${cell.column.id}`]!({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: this.editorValueFor(cell.column.id), commit: this.editorCommitFor(cell.column.id), cancel: this.editorCancelFor(), columnLabel: this.headerLabel(cell.column.id), autofocus: this.editorAutofocusFor(cell.column.id, this.rowIndexOf(row)), typedText: this.typedTextFor(cell.column.id, this.rowIndexOf(row)), rangeSize: this.inRowEdit() ? 1 : this.rangeSize(), labels: this.labelsFor()}) : html`<slot name="${`editor-${cell.column.id}`}" data-rozie-params=${(() => { try { return JSON.stringify({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: this.editorValueFor(cell.column.id), commit: this.editorCommitFor(cell.column.id), cancel: this.editorCancelFor(), columnLabel: this.headerLabel(cell.column.id), autofocus: this.editorAutofocusFor(cell.column.id, this.rowIndexOf(row)), typedText: this.typedTextFor(cell.column.id, this.rowIndexOf(row)), rangeSize: this.inRowEdit() ? 1 : this.rangeSize(), labels: this.labelsFor()}); } catch { return '{}'; } })()}>${this.rozieSlots?.['editor'] !== undefined ? this.rozieSlots?.['editor']!({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: this.editorValueFor(cell.column.id), commit: this.editorCommitFor(cell.column.id), cancel: this.editorCancelFor(), columnLabel: this.headerLabel(cell.column.id), autofocus: this.editorAutofocusFor(cell.column.id, this.rowIndexOf(row)), typedText: this.typedTextFor(cell.column.id, this.rowIndexOf(row)), rangeSize: this.inRowEdit() ? 1 : this.rangeSize(), labels: this.labelsFor()}) : this.editor !== undefined ? this.editor({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: this.editorValueFor(cell.column.id), commit: this.editorCommitFor(cell.column.id), cancel: this.editorCancelFor(), columnLabel: this.headerLabel(cell.column.id), autofocus: this.editorAutofocusFor(cell.column.id, this.rowIndexOf(row)), typedText: this.typedTextFor(cell.column.id, this.rowIndexOf(row)), rangeSize: this.inRowEdit() ? 1 : this.rangeSize(), labels: this.labelsFor()}) : html`<slot name="editor" data-rozie-params=${(() => { try { return JSON.stringify({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: this.editorValueFor(cell.column.id), commit: this.editorCommitFor(cell.column.id), cancel: this.editorCancelFor(), columnLabel: this.headerLabel(cell.column.id), autofocus: this.editorAutofocusFor(cell.column.id, this.rowIndexOf(row)), typedText: this.typedTextFor(cell.column.id, this.rowIndexOf(row)), rangeSize: this.inRowEdit() ? 1 : this.rangeSize(), labels: this.labelsFor()}); } catch { return '{}'; } })()}><input class="rdt-cell-editor" type="text" data-editing-cell="" data-builtin-editor="" aria-invalid=${rozieAttr(this._invalidMsg.value ? 'true' : null)} .value=${this.editorValueFor(cell.column.id)} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onCellEditorInput(cell.column.id, $event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorKeyDown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorBlur($event); }} data-rozie-s-d5dcab4c /></slot>`}</slot>`}</span>` : html`<input class="rdt-cell-editor" type="text" data-editing-cell="" data-builtin-editor="" aria-invalid=${rozieAttr(this._invalidMsg.value ? 'true' : null)} .value=${this.editorValueFor(cell.column.id)} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onCellEditorInput(cell.column.id, $event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorKeyDown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onEditorBlur($event); }} data-rozie-s-d5dcab4c />`}</span>` : this.cellIsPlaceholder(cell) ? html`<span style="display:contents" data-rozie-s-d5dcab4c></span>` : html`<span class="rdt-cell-value" data-rozie-s-d5dcab4c>${this.rozieSlots?.[`cell-${cell.column.id}`] !== undefined ? this.rozieSlots?.[`cell-${cell.column.id}`]!({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: cell.getValue()}) : html`<slot name="${`cell-${cell.column.id}`}" data-rozie-params=${(() => { try { return JSON.stringify({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: cell.getValue()}); } catch { return '{}'; } })()}>${this.rozieSlots?.['cell'] !== undefined ? this.rozieSlots?.['cell']!({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: cell.getValue()}) : this.cell !== undefined ? this.cell({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: cell.getValue()}) : html`<slot name="cell" data-rozie-params=${(() => { try { return JSON.stringify({columnId: cell.column.id, column: cell.column, row: this.cellSlotRow(row), value: cell.getValue()}); } catch { return '{}'; } })()}>${rozieDisplay(cell.getValue())}</slot>`}</slot>`}</span>`}${this.isFillHandleCell(this.rowIndexOf(row), this.colIndexOf(row, cell)) ? html`<span class="rdt-fill-handle" data-fill-handle="" data-rdt-fill-handle="" aria-hidden="true" @pointerdown=${($event: PointerEvent & { currentTarget: HTMLSpanElement; target: HTMLSpanElement }) => { this.onFillHandlePointerDown($event); }} data-rozie-s-d5dcab4c></span>` : nothing}</td>`)}</tr>${this.rowShowsDetail(row) ? html`<tr class="rdt-detail-row" role="row" data-detail-row=${rozieAttr(row.id)} data-rozie-s-d5dcab4c><td class="rdt-detail-cell" colspan=${rozieAttr(this.visibleColCount())} data-rozie-s-d5dcab4c>${this.rozieSlots?.['detail'] !== undefined ? this.rozieSlots?.['detail']!({row: row.original}) : this.detail !== undefined ? this.detail({row: row.original}) : html`<slot name="detail" data-rozie-params=${(() => { try { return JSON.stringify({row: row.original}); } catch { return '{}'; } })()}></slot>`}</td></tr>` : nothing}`)}${this.emptyRowShown() ? html`<tr class="rdt-empty" role="row" aria-rowindex=${rozieAttr(this.headerRowCount() + 1)} data-rozie-s-d5dcab4c><td class="rdt-empty-cell" role=${rozieAttr(this.cellRole())} colspan=${rozieAttr(this.visibleColCount())} data-rozie-s-d5dcab4c><slot name="empty">${rozieDisplay(this.labelsFor().empty)}</slot></td></tr>` : nothing}</tbody></table>`}${!this.disablePager && !this.rowsWindowed() ? html`${this.rozieSlots?.['pager'] !== undefined ? this.rozieSlots?.['pager']!({pageIndex: this.pageIndex(), pageCount: this.displayPageCount(), pageSize: this.pageSize(), pageSizeOptions: this.pageSizeOptionsList(), canPrev: this.canPrevPage(), canNext: this.canNextPage(), prev: this.onPrevPage, next: this.onNextPage, setPage: this.setPage, setPageSize: this.applyPageSize}) : this.pager !== undefined ? this.pager({pageIndex: this.pageIndex(), pageCount: this.displayPageCount(), pageSize: this.pageSize(), pageSizeOptions: this.pageSizeOptionsList(), canPrev: this.canPrevPage(), canNext: this.canNextPage(), prev: this.onPrevPage, next: this.onNextPage, setPage: this.setPage, setPageSize: this.applyPageSize}) : html`<slot name="pager" data-rozie-params=${(() => { try { return JSON.stringify({pageIndex: this.pageIndex(), pageCount: this.displayPageCount(), pageSize: this.pageSize(), pageSizeOptions: this.pageSizeOptionsList(), canPrev: this.canPrevPage(), canNext: this.canNextPage()}); } catch { return '{}'; } })()} @rozie-pager-prev=${($event: CustomEvent) => ((this.onPrevPage) as (...args: any[]) => any)($event.detail)} @rozie-pager-next=${($event: CustomEvent) => ((this.onNextPage) as (...args: any[]) => any)($event.detail)} @rozie-pager-set-page=${($event: CustomEvent) => ((this.setPage) as (...args: any[]) => any)($event.detail)} @rozie-pager-set-page-size=${($event: CustomEvent) => ((this.applyPageSize) as (...args: any[]) => any)($event.detail)}><div class="rdt-pagination" role="group" aria-label=${rozieAttr(this.labelsFor().pagination)} data-rozie-s-d5dcab4c><button class="rdt-page-btn rdt-page-prev" type="button" ?disabled=${!this.canPrevPage()} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onPrevPage(); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.labelsFor().prev)}</button><span class="rdt-page-status" aria-live="polite" data-rozie-s-d5dcab4c>${rozieDisplay(this.labelsFor().pageStatus(this.pageIndex() + 1, this.displayPageCount()))}</span><button class="rdt-page-btn rdt-page-next" type="button" ?disabled=${!this.canNextPage()} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.onNextPage(); }} data-rozie-s-d5dcab4c>${rozieDisplay(this.labelsFor().next)}</button><select class="rdt-page-size" aria-label=${rozieAttr(this.labelsFor().rowsPerPage)} .value=${this.pageSize()} @change=${($event: Event & { currentTarget: HTMLSelectElement; target: HTMLSelectElement }) => { this.onPageSizeChange($event); }} data-rozie-s-d5dcab4c>${repeat<any>(this.pageSizeOptionsList(), (n, _idx) => 'size-' + n, (n, _idx) => html`<option value=${rozieAttr(n)} .selected=${n === this.pageSize()} data-rozie-s-d5dcab4c>${rozieDisplay(n)}</option>`)}</select></div></slot>`}` : nothing}</div>`;
  }

  detailMeasuredKeys = new Set();

  detailRowAfter = (element: any) => {
  const next = element.nextElementSibling;
  return next && next.classList && next.classList.contains('rdt-detail-row') ? next : null;
};

  // rowSizeIncludesDetail(tr): the row has a panel now, or was last measured with one.
  rowSizeIncludesDetail = (element: any) => {
  if (this.detailRowAfter(element)) return true;
  if (!this.virtualizer || !this.detailMeasuredKeys.size) return false;
  return this.detailMeasuredKeys.has(this.virtualizer.options.getItemKey(this.virtualizer.indexFromElement(element)));
};

  measureElement = (element: any, entry: any, instance: any) => {
  if (instance.options.horizontal) return measureVirtualElement(element, entry, instance);
  const detail = this.detailRowAfter(element);
  const key = instance.options.getItemKey(instance.indexFromElement(element));
  if (!detail && !this.detailMeasuredKeys.has(key)) return measureVirtualElement(element, entry, instance);
  const box = entry && entry.borderBoxSize ? entry.borderBoxSize[0] : null;
  const own = box ? Math.round(box.blockSize) : element.offsetHeight;
  if (detail) {
    this.detailMeasuredKeys.add(key);
    return own + detail.offsetHeight;
  }
  this.detailMeasuredKeys.delete(key);
  return own;
};

  // D-19: the row virtualizer's `scrollToFn` (the windowing partial takes it from the host, as it
  // does `measureElement`). virtual-core corrects the scroll position when a row above the
  // viewport changes size, as `scrollTo(its cached offset + the accumulated correction)`. For a
  // view held at the END that is wrong twice over: the cached offset is only refreshed by the next
  // scroll event, so a correction issued in the same frame as a scroll the table or the user just
  // made pulls the view back to where it was; and the target is clamped to a maximum the framework
  // has not committed yet. While the end is held, every correction means "stay at the end".
  // A programmatic scroll (scrollToIndex / scrollToOffset, `scrollState` set) and the column
  // virtualizer (horizontal) keep virtual-core's own scroll.
  elementScroll = (offset: any, options: any, instance: any) => {
  if (instance.options.horizontal || instance.scrollState) return virtualElementScroll(offset, options, instance);
  this.noteScrollEnd();
  if (this.scrollEndHeld()) {
    this.holdScrollEnd();
    return;
  }
  // The view was held at the end and the user has just scrolled up out of it. Until the next
  // scroll event virtual-core's cached offset is still the END, so a correction issued now is
  // "the end, plus a little": it would put the view straight back where the user left (measured:
  // a scroll up made in the frame the end rows were first measured was undone, and the view,
  // back on the maximum, was taken for a new scroll to the end). That one stale correction is
  // dropped; the first scroll event refreshes the offset and corrections resume.
  if (this.scrollEndReleasedFrom !== null) {
    if (instance.scrollOffset === this.scrollEndReleasedFrom) return;
    this.scrollEndReleasedFrom = null;
  }
  virtualElementScroll(offset, options, instance);
  // A correction that leaves the view on the maximum is not the user arriving at the end
  // (rows above the view measured taller, rows below it had been over-estimated): recorded as
  // the table's own offset, so noteScrollEnd() does not take it for a scroll to the end and hold
  // it there (measured: a scroll that stopped 60px short of the end was held at the end). Any
  // move the user made before it has been judged above.
  if (this.gridScrollEl && this.gridScrollEl.scrollHeight - this.gridScrollEl.clientHeight - this.gridScrollEl.scrollTop <= 1) {
    this.scrollEndPinnedTop = this.gridScrollEl.scrollTop;
  }
};

  // table-core instance — top-level `let` referenced from hooks → React hoists to
  // useRef (hoistModuleLet). NULL until $onMount: constructTable lives in $onMount so its
  // getRowModel-reading closures capture the LIVE instance, NOT an empty initial
  // snapshot (the rete stale-closure anti-pattern — a top-level $computed/useCallback
  // freezes the table at the empty-initial state on React).
  table: any = null;

  // ── Vertical row windowing instance state (phase 53) ──────────────────────────────────
  // Mutable top-level instances (the `let table` precedent — React hoists to useRef; do NOT
  // const). NULL until $onMount, and ONLY constructed when $props.virtual. virtualizerCleanup
  // holds the _didMount() teardown for $onUnmount; gridScrollEl is the captured .rdt-scroll div
  // the virtualizer observes.
  virtualizer: any = null;

  virtualizerCleanup: any = null;

  gridScrollEl: any = null;

  // ── Horizontal (column-axis) windowing instance state (Phase 87 87-04) ─────────────────
  // The SECOND, independent virtual-core instance (AXIS MECHANISM, windowing.rzts): mutable
  // top-level `let`s (the `virtualizer` precedent above — React hoists to useRef). NULL until
  // $onMount, and ONLY constructed when colsWindowed(). Shares gridScrollEl (the SAME
  // .rdt-scroll element) with the row instance — D-03.
  colVirtualizer: any = null;

  colVirtualizerCleanup: any = null;

  // CR-01 remeasure scheduling state. remeasurePending dedupes the deferred sweep — at most ONE
  // rAF is in flight, so a burst of onChange ticks (a fast scroll) collapses to a single measure
  // pass per frame instead of piling up rAF callbacks that fire mid-gesture. The piled-up
  // callbacks were what broke the Solid scroll-then-focus seam (D-12 focusActiveCell →
  // scrollToIndex → double-rAF focus): a stray remeasure firing inside that focus deferral
  // disrupted the focus landing. The sweep ALSO bails while virtual-core is mid-scroll
  // (virtualizer.isScrolling), so a measure can't run during scrollToIndex; the next settled
  // onChange re-measures the now-stable window. Scroll-driven recycling (the CR-01 case, measured
  // once motion settles between scroll steps) is unaffected.
  remeasurePending = false;

  // Gap-closure 87-13: the deferred sweep's own rAF handle, plus a disposed latch. Until 87-07 a
  // post-unmount sweep was inert — it re-measured a detached tree and wrote nothing. 87-07's D-15
  // re-feed changed that: remeasureWindow() now reaches refineRowEstimate(), which calls
  // virtualizer.setOptions()/_willUpdate(), mutates gridScrollEl.scrollTop, and WRITES
  // $data.windowVer. remeasureWindow()'s existing `!virtualizer || !gridRoot` guard cannot catch
  // this — neither ref is ever nulled after $onMount assigns it — so a scroll/resize burst that
  // leaves a pass pending across unmount (a route transition mid-scroll) lands a state write on a
  // torn-down instance. Handle init is `null`, never 0: an Angular leaf types this as the DOM
  // handle and TS2322s on a numeric seed.
  remeasureRaf: any = null;

  remeasureDisposed = false;

  // D-19 (quick 260923-rrr): "the user scrolled to the end" — recorded only when the scroll
  // offset actually MOVED (a growth-driven onChange leaves it where it was), with the row count
  // and offset at that moment. See scheduleRemeasure() in virtualization.rzts.
  scrollEndPinned: boolean = false;

  scrollEndPinnedCount: number = -1;

  scrollEndPinnedTop: number = -1;

  // scrollEndSeenMax: the scroll container's maximum offset the last time the table looked. A user
  // who scrolled to the end reached THAT maximum; by the time the table judges the scroll, rows
  // measured in between may already have made the content taller.
  scrollEndSeenMax: number = -1;

  // scrollEndReleasedFrom: virtual-core's cached scroll offset at the moment a held view was let
  // go by a scroll up; `null` otherwise. See elementScroll().
  scrollEndReleasedFrom: number | null = null;

  // scrollEndAnchoringOff: the table has set `overflow-anchor: none` inline on the scroll
  // container (it does while the end is held; see syncScrollEndAnchoring()).
  scrollEndAnchoringOff: boolean = false;

  // scrollEndHolding: the shared engine is re-feeding the estimate and correcting the anchor row
  // (it writes scrollTop itself); the end-pin is not re-judged on that write.
  scrollEndHolding: boolean = false;

  // ── Grid interaction-mode constants + DOM root (phase 49, REQ-2/6) ────────────────────
  // Fixed PageUp/PageDown row step (D-06). Phase 53 swaps this for the visible-window size
  // via the same focusActiveCell() scroll-into-view seam — kept a top-level const so that
  // later change is a one-line edit.
  GRID_PAGE_STEP = 10;

  // The stable table-root element, captured in $onMount (the ONLY ROZ123-safe place to read
  // $el / query DOM across all six). focusActiveCell() resolves cells off this root; it is
  // shadow-safe because the query runs from INSIDE the component's own scope (the listbox
  // querySelector-off-root precedent, proven ×6 by plan 01's probe). NEVER read in a
  // computed/template binding (ROZ123).
  gridRoot: any = null;

  // ── B-02: "did the user just click OUTSIDE the grid?" ──────────────────────────────────
  // Set by the document-level pointerdown listener registered in $onMount, consumed by
  // onEditorBlur's null-relatedTarget branch (editorBindings.rzts), which explains in full why
  // the decision has to come from here and be routed back there. In short: a null relatedTarget
  // on its own cannot tell a click onto a non-focusable page region (the edit must commit) from
  // an editor being recycled out of the virtual window (it must NOT), and a document listener
  // cannot commit for itself on React because it closes over the render that attached it — the
  // draft it would write is the one from editor-open. A plain module-let is hoisted to a
  // per-instance `useRef` there, so it is read FRESH from the template-bound blur handler.
  // Capture phase, so a stopPropagation anywhere in the page cannot hide the click from us.
  outsidePointerDown = false;

  docPointerDown: any = null;

  // Echo-guard: while WE are writing a slice back, the re-feed watcher must not re-enter
  // the funnel. A counter (not a boolean) so nested writes are safe.
  programmatic = 0;

  // D-04: exposed verbs called while a write funnel is running (from inside a change handler) are
  // queued here, one per verb name (last call wins), and run in a microtask once the write has
  // settled — see runVerb in exposeStateVerbs.rzts. verbFlushing marks that run.
  pendingVerbs: any = null;

  verbFlushing = false;

  // Focus-intent epoch (#9) — a monotonic counter bumped at every focus-INTENT entry point
  // (focusActiveCell / focusCell+focusAbsCellWhenReady arm / a genuine active-cell-moving
  // focusin in syncActiveFromEvent). The two async focus-recovery polls (focusWhenReady for the
  // virtual off-window scroll, focusAbsCellWhenReady for the paginated page-switch) CAPTURE this
  // value at arm time (AFTER their own bump) and abort at the top of each iteration if it has since
  // changed — so a LATER user nav (ArrowKey / click) supersedes a stale poll instead of the poll
  // yanking focus back frames later. A naive guardMoved "abort if focus moved" check is WRONG here:
  // both polls arm while focus still sits on the OLD/being-left cell BY DESIGN (scroll-to /
  // page-switch), so an epoch — bumped only by a NEWER intent — is the correct abort signal.
  focusIntentEpoch = 0;

  // ── Grid-wide undo/redo (260709-8ct) — history STATE lives in top-level `let` (mirroring
  // `programmatic` above), NOT $data: recording a snapshot on every keystroke must not trigger
  // a reactive re-render. React hoists each to useRef. undoStack/redoStack hold `data` array
  // REFERENCES (never deep copies — see undoHistory.rzts's header comment on the shared-row
  // invariant). restoringHistory suppresses re-recording while an undo()/redo() replay is
  // in flight.
  //
  // The external-swap history reset keys on data ORIGIN, not a timing window. Every internal
  // writeback stamps its fresh `data` array with a durable, non-enumerable marker under
  // DATA_WRITE_TOKEN_KEY (see writeData in writeFunnels.rzts); the reset (maybeClearHistoryOnExternal
  // Swap, below) clears history ONLY when a newly-supplied `$props.data` carries no marker — it did
  // not come from us, so it is a genuine external dataset swap. Presence of the marker ⟺ "descends
  // from one of our writes", and it survives EVERYTHING that defeated the four flag/timer variants:
  //   1. A raw-reference latch (`lastWrittenData === currentData()`) — Vue `reactive()` / Svelte 5
  //      `$state` / Solid store re-wrap a written array in a NEW Proxy on its way back through props,
  //      so `===` never holds. (A non-enumerable own PROPERTY, by contrast, is forwarded through
  //      every target's reactive Proxy via `Reflect.get` — readable through the wrap.)
  //   2. A single-consume boolean — the re-feed watch fires MULTIPLE times per write; the first pass
  //      consumed the flag, a later pass wrongly cleared.
  //   3. A content signature (`JSON.stringify`) — the watch can fire with a TRANSIENTLY STALE
  //      `currentData()` mid-settle (Solid/Lit), a real-but-older value → false mismatch.
  //   4. A deferred settle-window flag (rAF, then a 96ms macrotask) — a slow re-feed on a LARGE
  //      controlled table OUTRAN the window (#8); no fixed timeout can be correct (re-feed latency
  //      scales with dataset size).
  // A STRING key (not a JS Symbol) is deliberate: it is stable BY VALUE on all six targets with ZERO
  // caching, whereas a `Symbol()` needs a per-instance memo to hold one identity — and Lit lowers
  // `$computed(() => Symbol())` to a plain getter that RE-MINTS the Symbol on every read, so writeData
  // and the reset would stamp/read DIFFERENT symbols and the marker would never match. Non-enumerable
  // → invisible to JSON.stringify / spread / Object.keys (the consumer's data stays clean); namespaced
  // so a consumer array never collides.
  DATA_WRITE_TOKEN_KEY = '__rozieDataWriteToken';

  undoStack: unknown[] = [];

  redoStack: unknown[] = [];

  restoringHistory: boolean = false;

  // ── Held view (`holdView`) ─────────────────────────────────────────────────────────────
  // ONE hold controller per instance (helpers/heldView.ts) and the two wrapped row-model
  // factories built ONCE from it, registered in the table's feature set at constructTable time
  // (table-core 9 reads row-model slots once per instance). Both wrapped factories are
  // registered ALWAYS — not only while holding — because the sort-mismatch count is only
  // correct when wrapSorted observes the live sort. While the
  // controller is not holding, the wrappers return the base model unchanged (same identity),
  // so a table without `holdView` is behaviour-identical. Top-level `const`s: React lowers each
  // to a `useMemo(..., [])` (one instance per component). NOT `let`: React hoists a `let` to
  // `useRef(init)` and does not rewrite a sibling hoisted `let` read inside that initializer to
  // `.current`, so `let heldX = holdCtrl.wrapX(...)` would call `wrapX` on the ref object.
  holdCtrl = createHoldController();

  heldFilteredRowModel = this.holdCtrl.wrapFiltered(createFilteredRowModel());

  heldSortedRowModel = this.holdCtrl.wrapSorted(createSortedRowModel());

  // Set when the view was re-derived (a sort/filter change, refreshView()) and by writeData on
  // every table write; consumed by the active-cell follow (Task 5). Plain `let`s, NOT $data —
  // written and read inside refreshRowModel's call graph (ROZ138 / React stale reads).
  pendingViewChange = false;

  pendingWrite = false;

  // A1: set when a write's echo arrives as an array that is not the table's own (one-way `data`
  // echoed as a copy, or an `update:data` handler storing a copy) and pendingWrite was dropped for
  // it as an external swap. The next refresh still brings an open edit's snapshot up to date with
  // it (same length), so a Tab-advance's new editor is not closed as if the data had been swapped.
  // One-shot: cleared by the refresh that saw the data change.
  unstampedEcho = false;

  // Item 2 (0.11.0): the array the table itself last wrote (writeData). An unstamped echo is taken
  // for the echo of that write only when the record at the open edit's index equals the one written
  // there (echoMatchesWrite); a refetch that put another record there is an external swap.
  lastTableWrite: unknown[] | null = null;

  // A3: a non-zero server total has been seen under `manual`. Until then a total of zero is the
  // count not having arrived yet, and the D-12 zero-total clamp must not reset a restored page.
  manualTotalSeen = false;

  // Part 3 (active cell follows its record): the visible row ids at the end of the last
  // refreshRowModel, and the data array that refresh fed. pendingWrite is consumed only by the
  // refresh whose fed data CHANGED — in controlled `r-model:data` mode writeData's own
  // $data.dataDefault write re-feeds the OLD `$props.data` first, and the parent's echo arrives
  // a pass later; consuming the flag on that first, unchanged pass would turn the write's
  // vanished row into a clamp instead of a park.
  prevRowIds: string[] | null = null;

  lastFedData: unknown = null;

  // G-08: the absolute index of the first row on the page the last refreshRowModel saw
  // (pageIndex * pageSize), so a page turn is noticed once (announcePageTurn,
  // gridKeydownHandlers.rzts). null until the first refresh.
  lastPageStart: any = null;

  // D-03: the last pagination payload `page-change` carried (seeded with the mount-time state in
  // constructTable). writePagination re-writes an unchanged page as a re-render tick (the page-reset
  // guard) and must not report it again — see writePagination.
  lastEmittedPagination: any = null;

  // D-04: set by writePagination, cleared by the next reFeed (which feeds the written page, or the
  // consumer's refusal of it). See installPageResetGuard's call below.
  paginationWritePending = false;

  // The last emitted view-state-change payload (refreshRowModel edge-triggers the emit).
  lastViewState = CLEAN_VIEW_STATE;

  // reFeed bookkeeping: the sort/filter references fed last time (a change releases the hold)
  // and the one-shot fallback warning latch.
  lastHoldSorting: unknown = null;

  lastHoldColumnFilters: unknown = null;

  lastHoldGlobalFilter: unknown = null;

  holdFallbackWarned = false;

  // The grouping reference fed last time (a change returns to page 1 — see installPageResetGuard).
  lastPageGrouping: unknown = null;

  // The column-set signature fed last time (see columnSetSignature / reFeed).
  lastColumnSig = '';

  // The rules as the consumer passed them, read from the two column sources (the `columns`
  // config array and the <Column> registry) rather than from the built defs: the defs hold
  // wrappers and adapters whose source is the same for every custom function, and a <Column>
  // registers a custom filterFn/sortingFn as a fixed trampoline. See ruleSignature
  // (helpers/columnDefUtils.ts) — custom functions compare by source text. Kept off the defs so
  // getColumnDefs() output is unchanged.
  rulesSignature = () => {
  let sig = '';
  const stack: any[] = Array.isArray(this.columns) ? (this.columns as any[]).slice() : [];
  while (stack.length) {
    const c = stack.pop();
    if (!c) continue;
    if (Array.isArray(c.columns)) {
      for (let i = 0; i < c.columns.length; i++) stack.push(c.columns[i]);
      continue;
    }
    sig += String(c.id != null ? c.id : c.field) + ':' + ruleSignature(c) + '|';
  }
  const reg: any = this._colReg.value || {};
  for (const id in reg) sig += id + ':' + ruleSignature(reg[id]) + '|';
  return sig;
};

  // A signature of the column set as table-core's sort / filter / grouping stages see it: each
  // column's id and whether it can sort / filter (groups flattened, iteratively — no
  // self-recursive const, which React lowers to a useCallback), plus every column's
  // aggregationFn / filterFn / sortingFn (rulesSignature). table-core memoizes those stages on
  // the sorting / columnFilters / grouping references and the upstream model only, NOT on the
  // column defs; a stage that first ran before a sorted/filtered/grouped column existed (a
  // <Column> child registering after the first pull, the norm on React/Solid/Lit) silently
  // skipped that sort/filter/grouping and stays cached. The same holds when a column's rule
  // changes after mount: the stages keep the old sort order, filter result and group totals (the
  // grouping stage caches each group row's aggregated values) until they re-run.
  columnSetSignature = (defs: any) => {
  let sig = '';
  const stack = (defs || []).slice().reverse();
  while (stack.length) {
    const d = stack.pop();
    if (!d) continue;
    sig += String(d.id) + (d.enableSorting ? '+' : '') + (d.enableColumnFilter ? '*' : '') + '|';
    if (Array.isArray(d.columns)) for (let i = d.columns.length - 1; i >= 0; i--) stack.push(d.columns[i]);
  }
  return sig + '#' + this.rulesSignature();
};

  // The rule tags ([aggregationFn, filterFn, sortingFn]) each column was last fed with, keyed by
  // source ('c:' config entry, 'r:' <Column> registry) and id. Null-prototype (T-48-PP).
  ruleTagsById: Record<string, string[]> = Object.create(null);

  // True when a column the table already had now has a different aggregationFn / filterFn /
  // sortingFn THAT THE CURRENT VIEW USES (see ruleSwapIsViewChange: a sortingFn while the column
  // is sorted, a filterFn while it has a filter value, an aggregationFn while grouping is active).
  // Records the current rules as it goes, used or not. A column seen for the first time is not a
  // change, so the incremental <Column> registration at mount (React/Solid/Lit) is not mistaken
  // for one. reFeed treats a change as a view change: it releases a held view (an edited row kept
  // in place) so the new rule applies to every row, and returns to page 1. An unused rule's swap
  // still re-runs the stages (columnSetSignature) but keeps the page and the held view.
  rulesChanged = (viewSt: any) => {
  let changed = false;
  const note = (key: string, columnId: string, spec: any) => {
    if (!isSafeKey(key)) return;
    const tags = ruleParts(spec);
    if (ruleSwapIsViewChange(this.ruleTagsById[key], tags, columnId, viewSt)) changed = true;
    this.ruleTagsById[key] = tags;
  };
  const stack: any[] = Array.isArray(this.columns) ? (this.columns as any[]).slice() : [];
  while (stack.length) {
    const c = stack.pop();
    if (!c) continue;
    if (Array.isArray(c.columns)) {
      for (let i = 0; i < c.columns.length; i++) stack.push(c.columns[i]);
      continue;
    }
    const ruleColumnId = String(c.id != null ? c.id : c.field);
    note('c:' + ruleColumnId, ruleColumnId, c);
  }
  const reg: any = this._colReg.value || {};
  for (const id in reg) note('r:' + id, id, reg[id]);
  return changed;
};

  // The accessor (field) each column id was last fed with. table-core's core row model is
  // memoized on the data reference only, and every row caches the values it has read per column
  // id — so a column that keeps its id but changes `field` would keep showing (and sorting,
  // filtering, grouping by) the old field's values. Ids are never removed from this map, so an id
  // that leaves and comes back with a different field is caught too. Null-prototype (T-48-PP).
  accessorById: Record<string, unknown> = Object.create(null);

  // True when a column id already fed before now reads a different field. Records the current
  // accessors as it goes. A column seen for the first time is not a change: no row has a cached
  // value for an id the table never had, so a newly registered <Column> costs no rebuild.
  accessorChanged = (defs: any) => {
  let changed = false;
  const stack = (defs || []).slice();
  while (stack.length) {
    const d = stack.pop();
    if (!d) continue;
    if (Array.isArray(d.columns)) {
      for (let i = 0; i < d.columns.length; i++) stack.push(d.columns[i]);
      continue;
    }
    const key = String(d.id);
    if (!isSafeKey(key)) continue;
    const acc = d.accessorKey;
    if (key in this.accessorById && this.accessorById[key] !== acc) changed = true;
    this.accessorById[key] = acc;
  }
  return changed;
};

  // The last `$props.data` reference maybeClearHistoryOnExternalSwap examined (seeded in
  // $onMount). Declared up here, before reFeed, so reFeed can call isExternalSwap() without a
  // forward reference (React useCallback ordering).
  lastPropsData: unknown = null;

  // Read-only: has `$props.data` changed to a reference we did NOT write since the last
  // maybeClearHistoryOnExternalSwap? (reFeed uses it to release a held view before its refresh.)
  isExternalSwap = () => {
  const pd = this.data;
  if (pd === this.lastPropsData) return false;
  return !(pd != null && (pd as any)[this.DATA_WRITE_TOKEN_KEY] != null);
};

  // Whether the hold applies for state `st`: holdView on, and not one of the live-behaviour
  // fallbacks (grouping active, `manual`, tree data). Called from $onMount (before the first
  // pull) and from every reFeed; warns once when holdView is on but cannot hold.
  syncHoldActive = (st: any) => {
  const wanted = this.holdView === true;
  const active = wanted && this.manual !== true && this.getSubRows == null && !(st.grouping || []).length;
  // A setActive that RELEASES a hold (holdView on→off, or a fallback flipping the controller
  // inactive while it was holding) re-derives the live view: for the active-cell follow that
  // is a view change (a record the live view drops parks on its header).
  const wasHolding = this.holdCtrl.isHolding();
  this.holdCtrl.setActive(active);
  if (wasHolding && !this.holdCtrl.isHolding()) this.pendingViewChange = true;
  if (wanted && !active && !this.holdFallbackWarned) {
    this.holdFallbackWarned = true;
    console.warn('[rozie-data-table] holdView falls back to live behaviour while grouping is active, in manual mode, or with tree data (getSubRows); the view is not held.');
  }
};

  // Grouping auto-expand latch (phase 50 req-4): when grouping is ACTIVE and the consumer
  // has not bound `expanded` and has not yet toggled any group, group-header rows default to
  // EXPANDED (so the grouped subtree is visible — the standard grouped-grid affordance + the
  // roundout-VR leaf-visible baseline). The FIRST group/row toggle sets this true (in
  // writeExpanded), after which the user's expanded state wins. Stays false (untouched) on the
  // non-grouping path → byte-identical-off (the `expanded` slice resolves to $data.expandedDefault
  // exactly as before, both for the plain table AND the expandable-rows feature).
  expandedTouched = false;

  // S-5: the `expanded` prop value the last re-feed saw. A consumer write that changes it
  // structurally (sliceEqual) also latches expandedTouched — after which `{}` means "collapsed",
  // not the grouping auto-expand default. undefined until the table is built.
  lastPropsExpanded: any = undefined;

  // D-17: the selectionMode the last re-feed saw (a switch to 'single' prunes the selection).
  lastSelectionMode: any = null;

  // S-7: the pagination the last re-feed fed. A sort / filter / grouping change resets the page
  // only when the page did not ALSO change in the same update (restoring saved sort + page).
  lastFedPagination: any = null;

  // Surface freeze §5: labelsFor() — the `labels` prop merged over the English defaults. Read by
  // the template and by every announcement (sort/filter here, clipboard/fill, range, validation).
  resolveLabelsInput = createLabelsResolver();

  labelsFor = () => this.resolveLabelsInput(this.labels);

  // Pre-1.0 physical pin input (`pinned="left"`, `pinColumn(id, 'right')`, a bound
  // `{ left, right }` columnPinning) is mapped to the logical start/end and reported through this
  // ONE per-instance warner, so a table logs the deprecation at most once (dev builds only).
  pinLegacyWarn = makePinLegacyWarner(Object.create(null));

  // pinningInput(): the consumer's columnPinning (bound prop, else the uncontrolled holder),
  // normalized to table-core 9's `{ start, end }`. A legacy `{ left, right }` is accepted with the
  // deprecation warning; an already-logical state comes back by reference.
  pinningInput = (): any => normalizePinningState(this.columnPinning != null ? this.columnPinning : this._columnPinningDefault.value, this.pinLegacyWarn);

  // groupingActiveDefault(): is grouping currently engaged (a non-empty ordered key list)? Reads
  // the same source order as currentState().grouping ($props.grouping ?? $data.groupingDefault) so
  // the expanded auto-default below tracks the live grouping state on every target.
  groupingActiveDefault = () => ((this.grouping != null ? this.grouping : this._groupingDefault.value) || []).length > 0;

  // expandedIsEmpty(v): the default / untouched ExpandedState — an object with no keys (never the
  // `true` expand-all literal). With the `{}` prop default this is how "the consumer has not expanded
  // anything" reads; paired with !expandedTouched it gates the grouping auto-expand default.
  expandedIsEmpty = (v: any) => v !== true && typeof v === 'object' && Object.keys(v).length === 0;

  // groupAutoExpand(): is the grouping auto-expand default in effect — grouping engaged, nobody
  // (user, verb or consumer write — S-5) has touched `expanded` yet, and the consumer's `expanded`
  // is unbound or empty? Then currentState() feeds table-core the `true` expand-all literal. That
  // literal marks EVERY row expanded, record rows included; it is meant for the group rows only
  // (S-2): rowIsExpanded / rowShowsDetail read record rows as collapsed while it holds, and a
  // table-originated toggle starts from the group rows only (onExpandedChangeCb).
  groupAutoExpand = () => this.groupingActiveDefault() && !this.expandedTouched && (this.expanded == null || this.expandedIsEmpty(this.expanded));

  // groupDetailDefault(): the same, for a table whose record rows can only open a #detail panel
  // (no getSubRows) — the case where "record rows read collapsed" applies. Tree data keeps
  // table-core's meaning of `true` (its parent rows really are expanded).
  groupDetailDefault = () => this.getSubRows == null && this.groupAutoExpand();

  // effectiveColumnPinning(): the auto-injected select/expander chrome columns are a STRUCTURAL
  // start-pinned rail — they ALWAYS lead the start-pinned group so the checkbox/chevron stay the
  // first body cells in EVERY case (fresh, pinned, AND grouped). Two forces would otherwise
  // push a data column ahead of the checkbox:
  //   1. Pinning — a consumer pinning `name` to the start makes it start-pinned; getVisibleCells()
  //      returns [start-pinned, center, end-pinned], so an unpinned (center) checkbox renders
  //      AFTER it.
  //   2. Grouping — table-core's groupedColumnMode defaults to 'reorder', which moves a grouped
  //      column to the FRONT of the order, ahead of an unpinned center checkbox.
  // Pinning the rail to the start beats BOTH: the start group always precedes the
  // (grouped-reordered) center group. We prepend SELECT_COL_ID then EXPANDER_COL_ID (matching the
  // tableColumns injection order [select, expander, ...userCols]) ahead of any consumer start-pins.
  // REQUIRES: the chrome column defs carry an explicit `size` (columnBuilders.rzts) — pinStyle's
  // sticky offset is col.getStart('start') = Σ preceding pinned SIZES, so a size-less chrome
  // column (table-core's 150px default) would inflate every real pinned column's offset and
  // overlap. The consumer's columnPinning model never sees these ids: writeColumnPinning() strips
  // them on the way back out (writeFunnels.rzts). Note: this ALWAYS-pin makes the default (no-pin)
  // checkbox a sticky start rail — an intentional baseline change (VR/snapshot baselines drift).
  effectiveColumnPinning = (): any => {
  const base = this.pinningInput();
  const rail: string[] = [];
  if (this.selectionEnabled()) rail.push(this.SELECT_COL_ID);
  if (this.expandable === true) rail.push(this.EXPANDER_COL_ID);
  if (rail.length === 0) return base;
  const deduped = base.start.filter((id: string) => id !== this.SELECT_COL_ID && id !== this.EXPANDER_COL_ID);
  return {
    start: rail.concat(deduped),
    end: base.end
  };
};

  // seedColumnPinning(): apply the per-column `pinned` declaration ('start' | 'end'; the legacy
  // 'left' | 'right' map to them with the deprecation warning) — from the
  // `:columns` config array or a `<Column pinned="...">` child — as the INITIAL columnPinning
  // state, until the consumer or the user sets pinning.
  //
  // Until now that field was carried onto every ColumnDef by columnBuilders.rzts and then read by
  // nobody: `column.getIsPinned()` returned false for a column declared `pinned`, so the
  // documented per-column API was inert while `r-model:columnPinning` was the only mechanism that
  // actually pinned anything.
  //
  // Three invariants, each load-bearing:
  //   1. ONE-SHOT, LATCHED ON THE OUTCOME — never merely on "we ran". The latch flips only when
  //      a seed is actually applied, or when a consumer pin is observed; a call that finds no
  //      declared pins leaves it DOWN and will look again on the next re-feed. Latching on the
  //      first call that saw any column at all was wrong, and Lit proved it: `<Column>` children
  //      register INCREMENTALLY there, one re-feed per child, so the first call sees only
  //      `name` — no pins declared yet — and a run-once latch would disable the seed
  //      permanently before `amount pinned="end"` ever registered. The other five targets
  //      batch all children into a single flush, which hid the race entirely. After a seed, the
  //      seed keeps following the declarations only while the live pinning still equals the
  //      value it seeded last (so on Lit every `pinned` child is applied as it registers, and a
  //      removed declared-pinned column leaves the seeded value). The first time the live value
  //      is anything else, it stops for good, so a subsequent interactive UNPIN is never
  //      re-seeded — which is the whole reason this is not folded into effectiveColumnPinning().
  //   2. ONLY WHEN NOTHING IS PINNED YET. Note this is NOT an `$props.columnPinning == null`
  //      check: the prop carries `default: () => ({ start: [], end: [] })`, so it is never null
  //      and a bound-vs-unbound test is impossible here. The meaningful question is whether the
  //      consumer has actually expressed a pin — if they have, they own the slice and the
  //      per-column declaration must not fight it; if the state is empty, `pinned` IS the
  //      initial state and applying it is the whole point.
  //   3. NO CHROME IDS. The select/expander rail is injected by effectiveColumnPinning() on read
  //      and stripped by writeColumnPinning() on write; the persisted state must never contain
  //      them. Seeding only real column ids keeps that discipline.
  //
  // Writes BOTH the uncontrolled holder and `$model.columnPinning` so a consumer with a two-way
  // binding sees the pinning that is actually in effect rather than a stale empty object — but
  // does NOT emit `pin-change`: this is initial state derived from the consumer's own markup, not
  // a user action, and firing a change event for it on mount would be noise.
  //
  // Called from $onMount (covers the `:columns` config-array form, known at mount) AND from the
  // re-feed watch (covers `<Column>` children, which register during mount, and a runtime
  // `:columns` swap that arrives before any pin interaction). The `!defs.length` bail is what
  // makes the mount call harmless when columns are not known yet — the latch stays down and the
  // next re-feed seeds instead.
  // The seed's state. `pinSeedDone` stops it for good. `pinSeedLast` is the key of the last value
  // this table itself seeded (null until it seeds once). While the live pinning still equals that
  // value, nobody else has set pinning, so the seed keeps following the declarations: on Lit the
  // `<Column>` children register one at a time, and a seed that stopped after the first declared
  // pin left every later `pinned` column unpinned. Once the live pinning is anything else (the
  // consumer's prop or two-way model, the header menu, a verb), the consumer owns it and the seed
  // stops.
  pinSeedDone = false;

  pinSeedLast: string | null = null;

  pinKey = (p: any): string => JSON.stringify({
  start: p.start,
  end: p.end
});

  seedColumnPinning = (): void => {
  if (this.pinSeedDone) return;
  // Invariant 2: read the same source order effectiveColumnPinning() does, minus the chrome rail
  // it injects on read — the rail is structural, not a consumer pin.
  const live = this.pinningInput();
  const isRealPin = (id: string) => id !== this.SELECT_COL_ID && id !== this.EXPANDER_COL_ID;
  const liveReal = {
    start: live.start.filter(isRealPin),
    end: live.end.filter(isRealPin)
  };
  if (this.pinSeedLast == null) {
    // Not seeded yet: any pin already present is the consumer's (an initial bound value or an
    // interaction that beat us here), and it wins over the declarations from the start.
    if (liveReal.start.length > 0 || liveReal.end.length > 0) {
      this.pinSeedDone = true;
      return;
    }
  } else if (this.pinKey(liveReal) !== this.pinSeedLast) {
    // Something other than the seed changed pinning since the last seed: stop for good.
    this.pinSeedDone = true;
    return;
  }
  const defs = this.columnDefs();
  if (!defs.length) return;
  // Walks group defs too (S-12): a leaf's `pinned` inside a group entry is a declared pin.
  // Declaration order is kept within each rail.
  const declared = collectDeclaredPins(defs, this.pinLegacyWarn);
  const start: string[] = declared.start;
  const end: string[] = declared.end;
  // Invariant 1: no declared pins in the column set we can currently SEE is not evidence there
  // are none — on Lit the set is still filling in. Before the first seed, wait for the next
  // re-feed. After it, an empty set means the declared-pinned columns were removed, and the
  // seeded value follows them.
  if (this.pinSeedLast == null && !start.length && !end.length) return;
  const key = this.pinKey({
    start,
    end
  });
  if (key === this.pinSeedLast) return;
  this.pinSeedLast = key;
  // Writes the uncontrolled holder AND the two-way model so both binding modes observe the
  // pinning that is actually in effect; deliberately does NOT route through
  // writeColumnPinning(), whose job is to emit `pin-change` for real user actions — seeding
  // never fires `pin-change`, on any target. Invariant 3: only real column ids are seeded.
  // Annotated `any` for the same reason currentState() is (see its comment below): the
  // uncontrolled holder's initial value is the empty literal `{ start: [], end: [] }`, so the
  // emitted per-target state holder infers `{ start: never[]; end: never[] }` and a genuinely
  // populated `{ start: string[]; end: string[] }` will not assign to it under the strict
  // bundled-leaf tsc (react TS2345 on setColumnPinningDefault, solid TS2769, lit TS2322 — one
  // per target, all the same never[] inference). The runtime shape is correct; this is the
  // established idiom here rather than widening three per-leaf strict baselines for it.
  const seeded: any = {
    start,
    end
  };
  this._columnPinningDefault.value = seeded;
  this._columnPinningControllable.write(seeded);
};

  // Assemble the live state object from bound r-model slices (?? uncontrolled fallback).
  // All NINE slices are wired (each ?? its own $data.<slice>Default). table-core reads
  // this whole object as `state`. Return type annotated `any`: the inferred object-literal
  // type does not structurally match table-core's `Partial<TableState>` under the strict
  // bundled-leaf tsc (the columnResizing/pagination shapes widen to Record) — the
  // runtime shape is correct; `any` sidesteps the over-strict structural check (the
  // deferred-items strict-tsc #2 / leaf-output-strict-typecheck close).
  currentState = (): any => ({
  sorting: this.sorting != null ? this.sorting : this._sortingDefault.value,
  globalFilter: this.globalFilter != null ? this.globalFilter : this._globalFilterDefault.value,
  columnFilters: this.columnFilters != null ? this.columnFilters : this._columnFiltersDefault.value,
  pagination: this.pagination != null ? this.pagination : this._paginationDefault.value,
  rowSelection: this.rowSelection != null ? this.rowSelection : this._rowSelectionDefault.value,
  // expanded (phase 50 req-1/3): ExpandedState ({ [rowId]: true } | the `true` expand-all
  // literal). Passed to table-core verbatim — never Object.keys'd without a `=== true`
  // guard (Pitfall 2). Falls back to $data.expandedDefault when r-model:expanded is unbound.
  // GROUPING AUTO-EXPAND (req-4): when grouping is active and the consumer has neither bound
  // `expanded` nor toggled a group yet (!expandedTouched), default to the `true` expand-all
  // literal so the grouped subtree is visible by default; the first toggle latches
  // expandedTouched and the user's expanded state wins thereafter. Non-grouping path is
  // unchanged → byte-identical-off (the table + the expandable-rows feature both keep
  // $data.expandedDefault).
  expanded: this.groupAutoExpand() ? true : this.expanded != null ? this.expanded : this._expandedDefault.value,
  // grouping (phase 50 reqs 4-7): GroupingState = ordered string[] of column ids. Falls back
  // to $data.groupingDefault when r-model:grouping is unbound. table-core's getGroupedRowModel
  // is inert when this is empty (byte-identical-off, req-10).
  grouping: this.grouping != null ? this.grouping : this._groupingDefault.value,
  columnVisibility: this.columnVisibility != null ? this.columnVisibility : this._columnVisibilityDefault.value,
  columnSizing: this.columnSizing != null ? this.columnSizing : this._columnSizingDefault.value,
  columnOrder: this.columnOrder != null ? this.columnOrder : this._columnOrderDefault.value,
  columnPinning: this.effectiveColumnPinning(),
  // columnResizing: table-core 9's transient resize-gesture slice (v8 called it
  // columnSizingInfo; same shape). Fed explicitly with the default shape (matches
  // table-core's getDefaultColumnResizingState) so `column.getIsResizing()` /
  // `getResizeHandler()` always read a well-formed gesture. Not a two-way model slice
  // (transient gesture state, not consumer state) — held in $data.columnSizingInfo (internal
  // name kept) and written by table-core mid-drag through onColumnResizingChange.
  columnResizing: this._columnSizingInfo.value
});

  // The live row data (Phase 51 req-4): the bound `data` prop when controlled, else the
  // uncontrolled $data.dataDefault fallback (mirrors currentState's per-slice ?? pattern).
  // A committed edit funnels a FRESH array through writeData, which writes BOTH sinks; the
  // re-feed sources here so editing works whether or not the consumer binds r-model:data.
  currentData = (): any => this.data != null ? this.data : this._dataDefault.value;

  // Build the table-core ColumnDef for ONE config-array entry. A LEAF entry
  // ({ id?, field, header?, … }) maps to an accessor ColumnDef; a GROUP entry
  // ({ id?, header, columns: [...] }) maps to a multi-level header GROUP column
  // whose children are built recursively (B12 — grouped/multi-level column headers).
  // Returns null for an unusable entry (no id/field, unsafe key, empty group).
  /**
   * A-01 — translate the public per-column `width` into table-core's `size`.
   *
   * `width` was written onto the ColumnDef in both build branches and read by NOTHING:
   * table-core resolves column width from `size` (a NUMBER of px), which only the two
   * chrome columns ever set. So the documented API was completely inert — the exact
   * sibling of the inert `pinned` that 0.5.0 closed.
   *
   * `size` is numeric px by construction, so only a number or a px string can map onto
   * it; any other CSS length (`12rem`, `20%`, `auto`) has no numeric px value at build
   * time and is deliberately NOT guessed — it returns null and the column keeps
   * table-core's default. The `width` prop's docs say exactly this.
   *
   * Returns null (not undefined) for "no usable width" so callers can test `!= null`
   * without tripping over a legitimate 0.
   */
  parseWidthToSize = (w: any) => {
  if (typeof w === 'number') return Number.isFinite(w) && w > 0 ? w : null;
  if (typeof w !== 'string') return null;
  const t = w.trim();
  if (t === '') return null;
  const m = /^(\d+(?:\.\d+)?)(px)?$/i.exec(t);
  if (!m) return null;
  const n = Number.parseFloat(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
};

  // ── E-03 ────────────────────────────────────────────────────────────────────────────────
  // The union check itself is `editorKindWarning` in helpers/columnDefUtils.ts (pure, so the
  // contract is unit-testable). Here we own the two things that are not pure: WHEN it runs and
  // how often it speaks.
  //
  // WHEN: at column-BUILD time, not in `editorTypeOf`, which is called per cell per render (D-23).
  // HOW OFTEN: latched per `id:value`, so a rebuild — the memo misses whenever the column set
  // changes identity — cannot turn one misconfiguration into a console flood.
  // Unguarded console.warn, matching the D-07/D-08 virtual-misconfig warns in DataTable.rozie:
  // a process.env guard is not bundler-portable across six targets, and always-warn-on-misconfig
  // is the established call in this component.
  editorWarned = Object.create(null);

  checkEditorKind = (id: any, editor: any) => {
  const msg = editorKindWarning(id, editor);
  if (!msg) return editor;
  const key = id + '\u0000' + String(editor);
  if (this.editorWarned[key]) return editor;
  this.editorWarned[key] = true;
  console.warn(msg);
  return editor;
};

  // Surface freeze §7: dev-only unknown-key warning (latch lives here, per instance).
  unknownKeyWarned = Object.create(null);

  // Dev-only warning for a `width` that is not plain px (latch per instance, per column and value).
  widthWarned = Object.create(null);

  buildConfigDef = (c: any) => {
  if (!c) return null;
  warnUnknownColumnKeys(c, this.unknownKeyWarned);
  // Grouped (multi-level) header column: an entry carrying a `columns` array. table-core's
  // getHeaderGroups() yields ONE extra header-row level per group depth — the parent group
  // header spans its leaf children (B12). The group id falls back to its header text so it
  // stays addressable (no accessor; group columns carry no data).
  if (Array.isArray(c.columns)) {
    const kids = [];
    for (const child of c.columns as any) {
      const cd = this.buildConfigDef(child);
      if (cd) kids.push(cd);
    }
    if (!kids.length) return null;
    // Group id: an explicit c.id wins. Otherwise synthesize a STABLE UNIQUE id from the child
    // column ids (which are unique per leaf accessor / recursively-synthesized per nested group)
    // — NOT the header text. Falling back to c.header collided two same-titled groups (e.g. both
    // "Details") into one by-id map key, so the columnDefs LWW merge silently dropped one whole
    // group column + its children. The child-id derivation is deterministic (stable across
    // renders — no Math.random/Date). A group with neither id nor header (nor derivable children)
    // stays dropped as before.
    let gid = c.id;
    if (gid == null) gid = c.header != null ? '__grp_' + kids.map((k: any) => k.id).join('_') : null;
    if (gid == null) return null;
    const id = String(gid);
    if (!isSafeKey(id)) return null;
    return {
      id,
      header: c.header != null ? c.header : id,
      columns: kids
    };
  }
  const rawId = c.id != null ? c.id : c.field;
  if (rawId == null) return null;
  const id = String(rawId);
  if (!isSafeKey(id)) return null;
  warnColumnWidth(id, c.width, this.widthWarned);
  return {
    id,
    accessorKey: c.field != null ? c.field : id,
    header: c.header != null ? c.header : id,
    enableSorting: c.sortable === true,
    // per-column filter opt-in (req-5). table-core gates the filter input + value
    // funnel on enableColumnFilter; a column with filterable !== true cannot be
    // filtered (and renders no per-column filter input in the chrome below).
    enableColumnFilter: c.filterable === true,
    filterable: c.filterable === true,
    // Grouping (phase 50 reqs 4-7): every data column is offered to the headless #groupBar
    // by default; opt OUT via disableGrouping:true. The per-column
    // aggregationFn (built-in name OR custom fn) flows straight onto the ColumnDef (D-05),
    // a custom fn defensively wrapped (T-50-04).
    disableGrouping: c.disableGrouping === true,
    aggregationFn: wrapAggregationFn(c.aggregationFn),
    // Per-column filterFn/sortingFn (built-in name or custom fn); absent when unset.
    ...columnRuleKeys(c, id),
    pinned: c.pinned != null ? c.pinned : '',
    width: c.width != null ? c.width : '',
    // Surface freeze §4: per-column chrome opt-outs, read only by the built-in UI (see
    // chromeOptOuts in helpers/columnDefUtils for why they are not table-core enable flags).
    ...chromeOptOuts(c),
    // Surface freeze §10: align + minWidth/maxWidth (→ table-core minSize/maxSize).
    ...columnLayout(c),
    // A-01 — `width` alone is inert; table-core sizes from `size`. Spread so an
    // unusable width leaves `size` ABSENT rather than explicitly undefined, which
    // would override a consumer's `defaultColumn.size`.
    ...(this.parseWidthToSize(c.width) != null ? {
      size: this.parseWidthToSize(c.width)
    } : {}),
    // Editable-cell config (Phase 51) → ColumnDef.meta, the table-core per-column
    // metadata carrier the display↔editor branch + runValidator read. Off by default.
    meta: {
      editable: c.editable === true,
      editor: c.editor != null ? this.checkEditorKind(id, c.editor) : 'text',
      editorOptions: c.editorOptions != null ? c.editorOptions : [],
      validate: typeof c.validate === 'function' ? c.validate : null
    }
  };
};

  // ══ D-23 (gap-closure, Phase 87 follow-up) — columnDefs() memoization ═══════════════════
  // ROOT CAUSE (confirmed via CPU profiling the D-13 [vue] fill-drag auto-scroll failure):
  // defFor(colId) (columnChrome.rzts) — the sole resolver behind editMetaOf/columnEditable/
  // editorTypeOf/isEditing, all called PER CELL, PER RENDER (isEditing's own header comment:
  // "Called per-cell in both <td> bodies") — called columnDefs() with ZERO caching. columnDefs()
  // rebuilds the FULL column-def array (buildConfigDef for every entry in $props.columns,
  // including recursive group traversal) from scratch on every single invocation. With N
  // columns and M rendered rows that is an O(N x M x N) = O(N^2 x M) cost PER RENDER COMMIT —
  // on this plan's 60-column fixture, up to ~1200 cells x 60 rebuilt defs = ~72,000
  // buildConfigDef calls per commit, repeated on every windowVer-driven re-render during a
  // sustained scroll gesture (the fill-drag edge-auto-scroll rAF loop bumps windowVer on
  // every frame). A CPU profile of the failing case showed buildConfigDef consuming ~39% of
  // ALL wall-clock time during the gesture, with a FURTHER ~27% in Vue's own reactive-Proxy
  // `get` trap — $props.columns/$data.colReg are reactive on Vue, so every one of the
  // ~15 property reads buildConfigDef performs per column pays Vue's track()/Reflect.get
  // overhead, an expense React's plain (non-Proxy) props do not pay. The SAME O(N^2 x M)
  // algorithmic cost exists on all six targets (this is shared-engine code, dissolved
  // identically everywhere) — Vue's per-access reactivity overhead is what tips an already
  // wasteful recompute over the fixed real-time budget used by this test's rAF-driven
  // auto-scroll hold, not a Vue-specific logic defect. Fixing the recompute (not the timing)
  // removes the accidental n^2 blowup for every target, and Vue-specifically restores enough
  // per-frame headroom to keep pace with the auto-scroll loop.
  //
  // FIX: cache the resolved array, keyed on the REFERENCE identity of $props.columns and
  // $data.colReg — the exact two dependencies the reFeed() $watch (DataTable.rozie) already
  // treats as "changed only when the reference changes" (columns is consumer-memoized like
  // $props.data/$props.sorting; colReg is reassigned via `{ ...colReg, [key]: spec }` on every
  // real mutation, NEVER written in place — see DataTable.rozie's own colReg-mutation comment).
  // A cache hit is an O(1) reference-equality check; a cache miss re-runs the exact same
  // computation as before (byte-identical output either way — this is a pure memoization, not
  // a behavior change).
  columnDefsCache: any[] | null = null;

  columnDefsCacheColumnsRef: any = undefined;

  columnDefsCacheColRegRef: any = undefined;

  // B1 (quick 260906-afh) — the def-lookup index, populated INSIDE this SAME memo block on
  // a cache MISS only (never rebuilt per call — a per-call recursive scan would restore the
  // O(N^2 x M) blowup D-23 removed, T-AFH-03). A top-level `let` lowers to a per-instance
  // `useRef` on React (verified in the emitted leaf), so this is instance-scoped like
  // columnDefsCache above.
  columnDefsIndexCache: any = null;

  // X-1: each registered <Column>'s own element (see Column.rozie's `anchorEl`), by column id.
  // Written by the registry (DataTable.rozie's registerColumn / unregisterColumn) before it
  // replaces $data.colReg, so the columnDefs() recompute that replacement triggers sees it. Not
  // state: nothing renders from it directly.
  colAnchors = Object.create(null);

  noteColumnAnchor = (id: any, anchor: any) => {
  if (anchor) this.colAnchors[id] = anchor;else delete this.colAnchors[id];
};

  columnDefs = () => {
  const cfg = this.columns || [];
  const reg = this._colReg.value || {};
  if (this.columnDefsCache && this.columns === this.columnDefsCacheColumnsRef && this._colReg.value === this.columnDefsCacheColRegRef) {
    return this.columnDefsCache;
  }
  const byId = Object.create(null);
  const order = [];
  for (const c of cfg as any) {
    const def = this.buildConfigDef(c);
    if (!def) continue;
    const id = def.id;
    if (!(id in byId)) order.push(id);
    byId[id] = def;
  }
  // X-1: <Column> children in DOCUMENT order, not registration order. A column mounts (and so
  // registers) late when its r-if turns on after the others, and on Angular any column inside an
  // @if block registers before the unconditional columns ahead of it. The DOM is the one record
  // of template order that every target shares. `:columns` config entries still come first.
  for (const id of orderByDocumentPosition(Object.keys(reg), this.colAnchors) as any) {
    if (!isSafeKey(id)) continue;
    const spec = reg[id];
    if (!spec) continue;
    if (!(id in byId)) order.push(id);
    warnColumnWidth(id, spec.width, this.widthWarned);
    byId[id] = {
      id,
      accessorKey: spec.field != null ? spec.field : id,
      header: spec.header != null ? spec.header : id,
      enableSorting: spec.sortable === true,
      enableColumnFilter: spec.filterable === true,
      filterable: spec.filterable === true,
      // Grouping (phase 50 reqs 4-7) — same shape as the config branch (D-05 / T-50-04).
      disableGrouping: spec.disableGrouping === true,
      aggregationFn: wrapAggregationFn(spec.aggregationFn),
      ...columnRuleKeys(spec, id),
      pinned: spec.pinned != null ? spec.pinned : '',
      width: spec.width != null ? spec.width : '',
      // Surface freeze §4 — see buildConfigDef; same UI-only opt-outs for the <Column> branch.
      ...chromeOptOuts(spec),
      // Surface freeze §10 — see buildConfigDef; same layout fields for the <Column> branch.
      ...columnLayout(spec),
      // A-01 — see buildConfigDef; same mapping for the <Column> registry branch.
      ...(this.parseWidthToSize(spec.width) != null ? {
        size: this.parseWidthToSize(spec.width)
      } : {}),
      // Editable-cell config (Phase 51) → ColumnDef.meta from the <Column> registry spec.
      meta: {
        editable: spec.editable === true,
        editor: spec.editor != null ? this.checkEditorKind(id, spec.editor) : 'text',
        editorOptions: spec.editorOptions != null ? spec.editorOptions : [],
        validate: typeof spec.validate === 'function' ? spec.validate : null
      }
    };
  }
  const out = [];
  for (const id of order as any) if (byId[id]) out.push(byId[id]);
  this.columnDefsCache = out;
  this.columnDefsCacheColumnsRef = this.columns;
  this.columnDefsCacheColRegRef = this._colReg.value;
  this.columnDefsIndexCache = indexDefsById(out);
  return out;
};

  // defIndex: the def-lookup map for the CURRENT columnDefs() array. Calling columnDefs()
  // first is deliberate — either an O(1) reference-equality cache hit (columnDefsIndexCache
  // is already fresh) or a miss that repopulates BOTH slots together, so the index can never
  // go stale relative to the array. Falls back to an empty null-prototype map (never null/
  // undefined) so a caller can read it unconditionally.
  defIndex = () => {
  this.columnDefs();
  return this.columnDefsIndexCache || Object.create(null);
};

  // The constant id of the auto-injected leading checkbox column (D-04). Distinct from
  // any consumer column id (the registry/config guard never produces a leading "__").
  SELECT_COL_ID = '__rdt_select';

  // The constant id of the auto-injected leading chevron expander column (phase 50, D-04).
  // Distinct from any consumer column id (the registry/config guard never produces a leading
  // "__"). Injected AFTER the select column (so order is [select, expander, ...userCols]).
  EXPANDER_COL_ID = '__rdt_expander';

  // The table-core ColumnDef set actually fed to constructTable / setOptions: the resolved
  // user columns, PLUS a LEADING checkbox column when selectionMode is 'single' OR
  // 'multiple' (D-04). The select column carries enableSorting/enableColumnFilter:false
  // and an isSelectColumn marker the template uses to render checkbox chrome (NOT an
  // accessor value). 'none' injects nothing. In 'single' mode the per-row checkbox
  // renders but the select-all HEADER checkbox is suppressed (selecting a row caps at
  // ≤1 via enableMultiRowSelection:false) — a single-select needs a per-row control,
  // not a select-all, so without injecting the column single mode would expose NO
  // selection UI at all.
  selectionEnabled = () => this.selectionMode === 'single' || this.selectionMode === 'multiple';

  tableColumns = () => {
  const cols = this.columnDefs();
  // Expander column (phase 50, D-04): injected LEADING when expandable, carrying an
  // isExpanderColumn marker the template uses to render the chevron toggle (NOT an accessor
  // value). enableSorting/enableColumnFilter:false (it is chrome, not data). Off by default
  // → byte-identical-off (req-10).
  let withExpander = cols;
  if (this.expandable === true) {
    const expanderCol = {
      id: this.EXPANDER_COL_ID,
      enableSorting: false,
      enableColumnFilter: false,
      filterable: false,
      isExpanderColumn: true,
      pinned: '',
      width: '',
      // Explicit narrow size so table-core's getSize()/getStart('start') match the RENDERED
      // width. Without it table-core assumes its 150px default, which is fine for an UNPINNED
      // chrome column (a CSS `width:1%` trick shrinks it visually) but breaks the moment the
      // column joins the start-pinned rail: pinStyle's sticky offset is Σ preceding pinned
      // SIZES, so a phantom 150px would push every real pinned column ~150px too far in and
      // overlap. Keep this in sync with the `--rdt-expander-col-width` CSS default (40px).
      size: 40
    };
    withExpander = [expanderCol].concat(cols);
  }
  if (this.selectionEnabled()) {
    const selectCol = {
      id: this.SELECT_COL_ID,
      enableSorting: false,
      enableColumnFilter: false,
      filterable: false,
      isSelectColumn: true,
      pinned: '',
      width: '',
      // Explicit narrow size so table-core's sticky-offset math (getStart('start')) matches the
      // rendered checkbox width once this column joins the start-pinned rail — see the expander
      // note above. Keep in sync with the `--rdt-select-col-width` CSS default (44px).
      size: 44
    };
    return [selectCol].concat(withExpander);
  }
  return withExpander;
};

  // ── sorting slice: STATIC-KEY fresh-object echo-guarded write funnel (A4) ──────────
  // table-core hands an Updater<SortingState> = value | (old)=>new; the onSortingChange
  // callback applies it against the CURRENT sorting, then this funnel writes a FRESH
  // array to the uncontrolled default + the two-way model + fires the change event
  // REGARDLESS of binding. STATIC key (`$data.sortingDefault` / `$model.sorting`) — a
  // dynamic-key funnel is ROZ106 on all six. The remaining 8 slices each get their own
  // such funnel in Plans 04/05.
  writeSorting = (next: any) => {
  if (this.programmatic) return;
  this.programmatic++;
  this._sortingDefault.value = next; // fresh array only (never in-place)
  this._sortingControllable.write(next); // two-way emit if bound (no-op-diff if not)
  this.dispatchEvent(new CustomEvent<SortingState>("sort-change", {
    detail: next,
    bubbles: false,
    composed: false
  }));
  this.programmatic--;
};

  // ── expanded slice: STATIC-KEY fresh-value echo-guarded write funnel (A4) ──────────
  // table-core hands an Updater<ExpandedState> = value | (old)=>new; onExpandedChange
  // applies it against the CURRENT expanded, then this funnel writes a FRESH value to the
  // uncontrolled default + the two-way model + fires `expanded-change` REGARDLESS of binding.
  // `next` may be the `true` expand-all literal OR a { [rowId]: true } object — written
  // verbatim (Pitfall 2). One emit per change (the shared `programmatic` guard dedups the
  // React multi-render re-entry, D-07). STATIC key ($data.expandedDefault / $model.expanded).
  writeExpanded = (next: any) => {
  if (this.programmatic) return;
  this.programmatic++;
  // Latch the grouping auto-expand default (req-4): the FIRST expand/collapse toggle means
  // the user now owns the expanded state, so currentState() stops defaulting grouped rows to
  // the `true` expand-all literal and honors $data.expandedDefault from here on.
  this.expandedTouched = true;
  this._expandedDefault.value = next; // fresh value only (never in-place)
  this._expandedControllable.write(next); // two-way emit if bound (no-op-diff if not)
  // Event stem is `expand-change`, NOT `expanded-change`: the model:true `expanded`
  // prop auto-generates an `onExpandedChange` callback on the React/Solid flat Props
  // interface, and an `expanded-change` event would camelCase to the SAME identifier
  // → duplicate-identifier TS2300 (the model-prop==emit-name collision class). Every
  // sibling slice avoids this by stemming the event off a DISTINCT name (sorting→
  // sort-change, rowSelection→selection-change); `expanded`→`expand-change` follows suit.
  this.dispatchEvent(new CustomEvent<ExpandedState>("expand-change", {
    detail: next,
    bubbles: false,
    composed: false
  }));
  this.programmatic--;
};

  // ── grouping slice: STATIC-KEY fresh-array echo-guarded write funnel (phase 50 reqs 4-7) ──
  // table-core hands an Updater<GroupingState> = value | (old)=>new; onGroupingChange applies it
  // against the CURRENT grouping, then this funnel writes a FRESH ordered array to the
  // uncontrolled default + the two-way model + fires `group-change` REGARDLESS of binding. One
  // emit per change (the shared `programmatic` guard dedups the React multi-render re-entry, D-07).
  // STATIC key ($data.groupingDefault / $model.grouping). Event stem is `group-change`, NOT
  // `grouping-change`: the model:true `grouping` prop auto-generates an `onGroupingChange` callback
  // on the React/Solid flat Props interface, and a `grouping-change` event would camelCase to the
  // SAME identifier → duplicate-identifier TS2300 (the model-prop==emit-name collision class 50-02
  // hit with expanded/expanded-change → expand-change). Every sibling slice stems off a DISTINCT
  // name (sorting→sort-change, rowSelection→selection-change); grouping→group-change follows suit.
  writeGrouping = (next: any) => {
  if (this.programmatic) return;
  this.programmatic++;
  this._groupingDefault.value = next; // fresh ordered array only (never in-place push)
  this._groupingControllable.write(next); // two-way emit if bound (no-op-diff if not)
  this.dispatchEvent(new CustomEvent<GroupingState>("group-change", {
    detail: next,
    bubbles: false,
    composed: false
  }));
  this.programmatic--;
};

  // ── globalFilter slice: STATIC-KEY fresh-value echo-guarded write funnel (A4) ──────
  // A fresh string (primitive) to the uncontrolled default + the two-way model + fires
  // `search-change` REGARDLESS of binding.
  writeGlobalFilter = (next: any) => {
  if (this.programmatic) return;
  this.programmatic++;
  this._globalFilterDefault.value = next;
  this._globalFilterControllable.write(next);
  this.dispatchEvent(new CustomEvent<DataTableSearchChangePayload>("search-change", {
    detail: next,
    bubbles: false,
    composed: false
  }));
  this.programmatic--;
};

  // ── columnFilters slice: STATIC-KEY fresh-array echo-guarded write funnel (A4) ─────
  // table-core hands ColumnFiltersState = [{ id, value }]; write a FRESH array (never
  // in-place push) + fire `column-search-change` (regardless of binding).
  writeColumnFilters = (next: any) => {
  if (this.programmatic) return;
  this.programmatic++;
  this._columnFiltersDefault.value = next;
  this._columnFiltersControllable.write(next);
  this.dispatchEvent(new CustomEvent<DataTableColumnSearchChangePayload>("column-search-change", {
    detail: next,
    bubbles: false,
    composed: false
  }));
  this.programmatic--;
};

  // ── pagination slice: STATIC-KEY fresh-object echo-guarded write funnel (A4) ───────
  // table-core hands { pageIndex, pageSize }; write a FRESH object + fire `page-change`.
  // D-03: the write always lands (the page-reset guard's re-write of the current page is a
  // re-render tick several paths rely on), but `page-change` fires only for a real change: not
  // when the payload equals both the last one emitted AND the page the table currently holds.
  // Checking the held page too keeps a write that undoes a consumer's own pagination change
  // (consumer moved to page 1, setPage back to the last-emitted page) reported.
  writePagination = (next: any) => {
  if (this.programmatic) return;
  this.programmatic++;
  this.paginationWritePending = true;
  this._paginationDefault.value = next;
  this._paginationControllable.write(next);
  const held = this.table ? this.table.atoms.pagination.get() : null;
  if (!(samePagination(next, this.lastEmittedPagination) && (!held || samePagination(next, held)))) {
    this.lastEmittedPagination = {
      pageIndex: next.pageIndex,
      pageSize: next.pageSize
    };
    this.dispatchEvent(new CustomEvent<PaginationState>("page-change", {
      detail: next,
      bubbles: false,
      composed: false
    }));
  }
  this.programmatic--;
};

  // ── rowSelection slice: STATIC-KEY fresh-object echo-guarded write funnel (A4) ─────
  // table-core hands RowSelectionState = { [rowId]: true }; write a FRESH object (never
  // in-place key-set) + fire `selection-change` REGARDLESS of binding.
  writeRowSelection = (next: any) => {
  if (this.programmatic) return;
  this.programmatic++;
  this._rowSelectionDefault.value = next;
  this._rowSelectionControllable.write(next);
  this.dispatchEvent(new CustomEvent<RowSelectionState>("selection-change", {
    detail: next,
    bubbles: false,
    composed: false
  }));
  this.programmatic--;
};

  // ── columnVisibility slice: STATIC-KEY fresh-object echo-guarded write funnel (A4) ──
  // table-core hands ColumnVisibilityState = { [columnId]: boolean }; write a FRESH object (never
  // in-place key-set) + fire `visibility-change` REGARDLESS of binding.
  writeColumnVisibility = (next: any) => {
  if (this.programmatic) return;
  this.programmatic++;
  this._columnVisibilityDefault.value = next;
  this._columnVisibilityControllable.write(next);
  this.dispatchEvent(new CustomEvent<ColumnVisibilityState>("visibility-change", {
    detail: next,
    bubbles: false,
    composed: false
  }));
  this.programmatic--;
};

  // ── columnSizing slice: STATIC-KEY fresh-object echo-guarded write funnel (A4) ──────
  // table-core hands ColumnSizingState = { [columnId]: number }; the pointer-drag resize
  // handle funnels a FRESH sizing object + fires `resize-change` REGARDLESS of binding.
  writeColumnSizing = (next: any) => {
  if (this.programmatic) return;
  this.programmatic++;
  this._columnSizingDefault.value = next;
  this._columnSizingControllable.write(next);
  this.dispatchEvent(new CustomEvent<ColumnSizingState>("resize-change", {
    detail: next,
    bubbles: false,
    composed: false
  }));
  this.programmatic--;
};

  // ── columnOrder slice: STATIC-KEY fresh-array echo-guarded write funnel (A4) ────────
  // table-core hands ColumnOrderState = string[]; write a FRESH order array (never an
  // in-place splice) + fire `reorder-change` REGARDLESS of binding.
  writeColumnOrder = (next: any) => {
  if (this.programmatic) return;
  this.programmatic++;
  this._columnOrderDefault.value = next;
  this._columnOrderControllable.write(next);
  this.dispatchEvent(new CustomEvent<ColumnOrderState>("reorder-change", {
    detail: next,
    bubbles: false,
    composed: false
  }));
  this.programmatic--;
};

  // ── columnPinning slice: STATIC-KEY fresh-object echo-guarded write funnel (A4) ─────
  // table-core hands ColumnPinningState = { start: string[], end: string[] }; write a
  // FRESH object (never in-place push into start/end) + fire `pin-change` REGARDLESS of
  // binding.
  writeColumnPinning = (next: any) => {
  if (this.programmatic) return;
  // effectiveColumnPinning() forces the auto-injected chrome ids (select/expander) into the
  // table-core `start` rail, so table-core hands them back here on every pin change. Strip them
  // before persisting: the CONSUMER's columnPinning model + the pin-change event must reflect
  // only their own columns, never our internal rail ids (which re-inject each render anyway).
  const strip = (ids: any) => (ids || []).filter((id: any) => id !== this.SELECT_COL_ID && id !== this.EXPANDER_COL_ID);
  const clean = {
    start: strip(next && next.start),
    end: strip(next && next.end)
  };
  this.programmatic++;
  this._columnPinningDefault.value = clean;
  this._columnPinningControllable.write(clean);
  this.dispatchEvent(new CustomEvent<ColumnPinningState>("pin-change", {
    detail: clean,
    bubbles: false,
    composed: false
  }));
  this.programmatic--;
};

  // ── data slice: STATIC-KEY fresh-array echo-guarded write funnel (Phase 51 req-4) ──
  // A committed cell/row edit (or paste/fill in a later wave) replaces ONE row object in
  // a FRESH array and funnels it here. Writes the uncontrolled default + the two-way
  // model so editing works controlled OR uncontrolled. CRITICAL: writeData does NOT emit —
  // unlike the 9 state slices (each has one change event fired inside its funnel), the
  // `data` slice's commit event (`cell-edit-commit`) carries a PER-CELL payload and fires
  // from the SINGLE commitEdit call site so the count stays exactly one per commit (React
  // multi-emit dedup, D-07). Echo-guarded by the shared `programmatic` counter so the
  // re-feed watch never re-enters mid-write.
  //
  // 260709-8ct (grid-wide undo/redo): record the PRE-mutation snapshot BEFORE writing, but
  // ONLY when `$props.undoable` is on AND we are not mid-replay (`!restoringHistory` — an
  // undo()/redo() call routes back through THIS SAME writeData to reuse the two-way model +
  // re-feed watch; without the guard the replay would re-record itself and corrupt the
  // stack). `emitHistoryChangeIfEdged` fires `history-change` only when canUndo/canRedo
  // availability actually flipped (a long streak of edits that doesn't change availability
  // must not spam consumers).
  //
  // External-swap origin marker: stamp EVERY array we write (undoable or not, incl. an undo/
  // redo replay) with the durable, non-enumerable marker under DATA_WRITE_TOKEN_KEY. The reset
  // (maybeClearHistoryOnExternalSwap in DataTable.rozie) clears history only when a new $props.data
  // lacks the marker → it did not come from us → a genuine external swap. This replaces the
  // `dataWriteSettling` settle-window flag that a slow re-feed on a large controlled table outran
  // (#8) — see DATA_WRITE_TOKEN_KEY's declaration in DataTable.rozie for the four flag/timer
  // variants it supersedes and why the marker is timing-independent. Stamped on the fresh `next`
  // array (never the consumer's original), non-enumerable so JSON.stringify / spread / Object.keys
  // never see it. We write a FRESH RAW shallow copy (`fresh`) so the marker lands on an UNWRAPPED
  // array: an undo/redo replay reuses a snapshot that, in controlled mode, is a framework reactive
  // PROXY (svelte `$state`, vue `reactive`) — and `Object.defineProperty` does NOT reliably stick
  // through a proxy's trap, so stamping the raw copy (never the possibly-proxied `next`) keeps the
  // marker readable. Normal edits already pass a fresh array; the copy shares row references (cheap).
  // `try` guards the (never-expected) frozen/sealed-array case.
  // `base` (optional): the data array `next` was built from. The write funnel passes it so the undo
  // snapshot and the held-view note describe the data actually replaced — for the deferred Cut clear
  // that is `liveData`, which on React is newer than this render's currentData().
  writeData = (next: any, base = null) => {
  if (this.programmatic) return;
  const prevData = base || this.currentData();
  if (this.undoable && !this.restoringHistory) {
    const prevU = this.canUndo();
    const prevR = this.canRedo();
    this.recordSnapshot(prevData);
    this.emitHistoryChangeIfEdged(prevU, prevR);
  }
  // Held view (`holdView`): freeze the view as it is BEFORE this write (a no-op when the
  // controller is inactive or already holding), then note which source rows this write
  // replaced (the sort-mismatch count). Outside the `!restoringHistory` branch on purpose:
  // undo/redo replays are table writes too. pendingWrite is consumed by the active-cell
  // follow.
  if (this.table) this.holdCtrl.capture(this.table);
  this.holdCtrl.noteWrite(prevData || [], Array.isArray(next) ? next : []);
  // Fix round 2: a pending Cut follows the records this write replaces (see carryPendingCuts).
  this.carryPendingCuts(prevData, next);
  this.pendingWrite = true;
  const fresh = Array.isArray(next) ? next.slice() : next;
  this.lastTableWrite = Array.isArray(fresh) ? fresh : null;
  try {
    Object.defineProperty(fresh, this.DATA_WRITE_TOKEN_KEY, {
      value: true,
      enumerable: false,
      configurable: true,
      writable: true
    });
  } catch (_e: any) {/* a frozen/sealed array can't be stamped — our fresh arrays never are */}
  this.programmatic++;
  this._dataDefault.value = fresh; // fresh raw array only (never in-place, never a proxy)
  this._dataControllable.write(fresh); // two-way emit if bound (no-op-diff if not)
  this.programmatic--;
};

  // Read the live columnFilters value for a given column id (string-safe; drives the
  // per-column filter input's bound value). Reads currentState() (NOT a $data re-read
  // of a just-written key → React stale-read safe).
  columnFilterValue = (colId: any) => {
  const cf = this.currentState().columnFilters || [];
  for (const f of cf as any) if (f && f.id === colId) return f.value != null ? f.value : '';
  return '';
};

  // Apply a per-column filter value: build a FRESH ColumnFiltersState array (drop the
  // column's prior entry, append the new one unless empty) and funnel it. Never mutate
  // the existing array in place (silent on React/Solid/Angular/Lit).
  setColumnFilter = (colId: any, value: any) => {
  const prev = this.currentState().columnFilters || [];
  const next = [];
  for (const f of prev as any) if (f && f.id !== colId) next.push(f);
  if (value != null && value !== '') next.push({
    id: colId,
    value
  });
  this.writeColumnFilters(next);
};

  // ── grid-wide undo/redo (260709-8ct) — snapshot-stack history engine ──────────────────────
  // Per the approved design (docs/superpowers/specs/2026-07-09-data-table-undo-history-design.md,
  // decisions 1-6, LOCKED). A pure, unit-testable buffer over the FOUR history lets declared
  // top-level in DataTable.rozie beside `let programmatic = 0` (undoStack/redoStack/
  // restoringHistory/lastPropsData — NOT $data, so recording an edit causes no reactive
  // re-render churn on every keystroke). This module holds the FUNCTIONS only; it references
  // those component-scope lets + `$props`, `$emit`, `writeData`, `currentData` BARE (by name,
  // zero ES imports) — the SAME inlined-partial pattern writeFunnels.rzts uses for
  // `programmatic`/`$data`/`$model` (DataTable.rozie is the ONLY place that ES-imports across
  // .rzts partials; a cross-import between writeFunnels and undoHistory would create an ES
  // cycle and/or a TDZ on the inlined lets).
  //
  // Collision-safe (ROZ121/124/137): none of undo/redo/canUndo/canRedo/clearHistory are
  // HTMLElement methods, model props, or React auto-generated setters.
  // Push the PRE-mutation snapshot (a `data` array reference — never a deep copy; unchanged
  // rows are shared across every retained snapshot because every write funnel already builds a
  // fresh array reusing unchanged row references, per the design's Memory analysis). Evict the
  // oldest snapshot once the stack exceeds `undoLimit` (default 100 — DataTable.rozie prop).
  // Any NEW recording invalidates the redo stack (standard undo semantics).
  recordSnapshot = (current: any) => {
  this.undoStack.push(current);
  const limit = this.undoLimit != null ? this.undoLimit : 100;
  while (this.undoStack.length > limit) this.undoStack.shift();
  this.redoStack = [];
};

  canUndo: () => boolean = () => this.undoStack.length > 0;

  canRedo: () => boolean = () => this.redoStack.length > 0;

  // Both stacks empty — the external-swap latch (DataTable.rozie reFeed) and the
  // clearHistory() $expose verb share this single implementation.
  clearHistory: () => void = () => {
  this.undoStack = [];
  this.redoStack = [];
};

  // `$emit('history-change', { canUndo, canRedo })` — the imperative/keyboard $expose verb
  // contract. Unconditional (used by undo()/redo() themselves, which always fire exactly once
  // per call per the design — NOT edge-gated there; only the writeData-triggered recording path
  // below is edge-gated, since a routine sequence of edits would otherwise spam the event).
  emitHistoryChange = () => {
  this.dispatchEvent(new CustomEvent<DataTableHistoryChangePayload>("history-change", {
    detail: {
      canUndo: this.canUndo(),
      canRedo: this.canRedo()
    },
    bubbles: false,
    composed: false
  }));
};

  // Fire `history-change` ONLY when canUndo/canRedo availability flipped since `prevU`/`prevR`
  // were captured (BEFORE recordSnapshot ran). Called from writeData's recording hook so a
  // long streak of edits that doesn't change availability (canUndo already true, redo already
  // empty) does not spam consumers with a no-op event per keystroke.
  emitHistoryChangeIfEdged = (prevU: any, prevR: any) => {
  const nextU = this.canUndo();
  const nextR = this.canRedo();
  if (nextU !== prevU || nextR !== prevR) this.emitHistoryChange();
};

  // undo(): pop the most recent pre-mutation snapshot, push the CURRENT data onto the redo
  // stack (so redo can restore it), then replay the popped snapshot through the SAME writeData
  // seam — under `restoringHistory = true` so writeData's own recording hook does not
  // re-capture this replay (which would corrupt the stack). Replaying through writeData
  // (rather than writing $data/$model directly) is deliberate: the two-way $model.data
  // writeback, the re-feed $watch, and the echo guard all keep working with zero new code.
  undo: () => void = () => {
  if (!this.canUndo()) return;
  const prev = this.undoStack.pop();
  this.redoStack.push(this.currentData());
  this.restoringHistory = true;
  this.writeData(prev);
  this.restoringHistory = false;
  this.emitHistoryChange();
};

  // redo(): symmetric — pop the redo stack, push the CURRENT data back onto the undo stack,
  // replay through the same guarded writeData seam.
  redo: () => void = () => {
  if (!this.canRedo()) return;
  const next = this.redoStack.pop();
  this.undoStack.push(this.currentData());
  this.restoringHistory = true;
  this.writeData(next);
  this.restoringHistory = false;
  this.emitHistoryChange();
};

  // Re-read the row model + header groups into $data (fresh arrays → the template
  // re-renders). A plain fn (NOT a $computed — getRowModel() must be pulled AFTER a
  // setOptions re-feed, imperatively). Defined inside $onMount so it captures the live
  // `table`.
  refreshRowModel: any = null;

  // PER-SLICE callbacks hoisted to top-level consts (NOT inlined in constructTable) so the
  // re-feed $watch can re-pass them on every setOptions. On React the constructTable
  // callbacks would otherwise capture the MOUNT-render's currentState() closure (table
  // instance is built once in $onMount); table-core's setOptions keeps the prior
  // callbacks unless new ones are supplied, so a stale callback applied each updater
  // against the mount-time empty slice → the sort cycle never advances + multi-row
  // selection collapses to the last row (React stale-closure, F6). Re-passing these
  // fresh (recreated each render on React, reading fresh currentState) in the re-feed
  // keeps the Updater base value current. No-op cost on the other five.
  onSortingChangeCb = (updater: any) => {
  this.writeSorting(applyUpdater(updater, this.currentState().sorting));
};

  // S-2: under the grouping auto-expand default the fed state is the `true` literal, which table-core
  // expands into "every row id" on the first toggle — opening every record row's #detail. Start a
  // table-originated change from the group rows only (groupRowsExpanded) instead.
  onExpandedChangeCb = (updater: any) => {
  const cur = this.currentState().expanded;
  const base = cur === true && this.groupDetailDefault() ? this.groupRowsExpanded() : cur;
  this.writeExpanded(applyUpdater(updater, base));
};

  onGroupingChangeCb = (updater: any) => {
  this.writeGrouping(applyUpdater(updater, this.currentState().grouping));
};

  onGlobalFilterChangeCb = (updater: any) => {
  this.writeGlobalFilter(applyUpdater(updater, this.currentState().globalFilter));
};

  onColumnFiltersChangeCb = (updater: any) => {
  this.writeColumnFilters(applyUpdater(updater, this.currentState().columnFilters));
};

  onPaginationChangeCb = (updater: any) => {
  this.writePagination(applyUpdater(updater, this.currentState().pagination));
};

  onRowSelectionChangeCb = (updater: any) => {
  this.writeRowSelection(applyUpdater(updater, this.currentState().rowSelection));
};

  onColumnVisibilityChangeCb = (updater: any) => {
  this.writeColumnVisibility(applyUpdater(updater, this.currentState().columnVisibility));
};

  // Surface freeze §10: a resize drag writes table-core's RAW size (start + pointer delta) into
  // columnSizing, which can run past a column's minWidth/maxWidth. getSize() clamps what renders,
  // so without this the model and `resize-change` would report e.g. 420 for a column drawn at 160.
  // Clamp each entry the TABLE writes to the column's resolved minSize / maxSize (table-core's
  // own bounds: columnDef.minSize ?? 20, columnDef.maxSize ?? unbounded). Only this funnel —
  // table-originated updaters — clamps; a consumer's incoming model value is never rewritten
  // (it still renders clamped through getSize()).
  clampColumnSizing = (sizing: any) => {
  if (!this.table || !sizing || typeof sizing !== 'object') return sizing;
  let out = sizing;
  // Leaf-column lookup without table.getColumn(), which console.errors on an unknown id (a
  // sizing entry can outlive its column).
  const byId = Object.create(null);
  for (const c of this.table.getAllLeafColumns() as any) byId[c.id] = c;
  for (const id of Object.keys(sizing) as any) {
    const v = sizing[id];
    if (typeof v !== 'number') continue;
    const col = byId[id];
    const def = col ? col.columnDef : null;
    if (!def) continue;
    const min = typeof def.minSize === 'number' ? def.minSize : 20;
    const max = typeof def.maxSize === 'number' ? def.maxSize : Infinity;
    const c = Math.min(Math.max(v, min), max);
    if (c !== v) {
      if (out === sizing) out = {
        ...sizing
      };
      out[id] = c;
    }
  }
  return out;
};

  onColumnSizingChangeCb = (updater: any) => {
  this.writeColumnSizing(this.clampColumnSizing(applyUpdater(updater, this.currentState().columnSizing)));
};

  onColumnOrderChangeCb = (updater: any) => {
  this.writeColumnOrder(applyUpdater(updater, this.currentState().columnOrder));
};

  onColumnPinningChangeCb = (updater: any) => {
  this.writeColumnPinning(applyUpdater(updater, this.currentState().columnPinning));
};

  // columnResizing (held internally as $data.columnSizingInfo, v8's name for the slice) is the
  // ONLY slice table-core drives as a rapid, multi-call gesture: a resize
  // drag fires this updater once on pointerdown (seeding startOffset/startSize/isResizingColumn)
  // and then again on EVERY mousemove, each call reading the values the previous one wrote.
  //
  // That read-your-own-last-write requirement is what makes a plain `$data` read wrong here on
  // React. These callbacks are handed to constructTable in $onMount, so on React the closure binds a
  // MOUNT-TIME `$data.columnSizingInfo` and never sees its own writes. Measured on the shipped
  // leaf (quick 260909, instrumented build): pointerdown correctly wrote
  // `{ startOffset: 163, isResizingColumn: 'col0' }`, and then every single mousemove still saw
  // `startOffset: null, isResizingColumn: false` — so it computed deltaOffset from 0 instead of
  // 163 (179, 195, 211… instead of 16, 32, 48…) AND wrote `isResizingColumn: false` back, wiping
  // the gesture on the first move. Net effect: column resizing did nothing at all on React while
  // working on the other five. It was masked because the one VR case that drives a real drag was
  // `test.fixme`'d on React as a presumed harness limitation (87-05 Task 3) — a real CDP drag
  // with intermediate steps fails there too, which is what proved it a product bug.
  //
  // Why not just read `currentState().columnResizing` like the eleven siblings above: that
  // idiom relies on the re-feed $watch re-passing fresh callbacks into setOptions, and that watch
  // fires on data/column changes — NOT on every render, and never mid-gesture. It is sufficient
  // for one-shot updaters (a sort toggle, a selection click) and insufficient here, where
  // table-core issues a burst of updaters between any two re-feeds.
  //
  // Fix: a synchronous module-scope mirror, written on the same tick as the state. Reads prefer
  // the mirror, so each updater in a gesture composes on the previous one's result regardless of
  // when the host framework commits. Behaviourally identical on the five targets whose state read
  // was already synchronous (mirror and state agree), and the slice is transient gesture state
  // owned entirely by table-core — nothing else writes it — so the mirror cannot drift.
  // Same trick as the `committedThisSession` commit latch (editCellLifecycle.rzts), for the same
  // reason: a sync latch survives React's async window.
  columnSizingInfoSync: any = null;

  onColumnSizingInfoChangeCb = (updater: any) => {
  const base = this.columnSizingInfoSync != null ? this.columnSizingInfoSync : this._columnSizingInfo.value;
  const next = applyUpdater(updater, base);
  if (next == null) return;
  this.columnSizingInfoSync = next;
  this._columnSizingInfo.value = next;
};

  // ══ Vertical row windowing (phase 53, req-1/2/3/6/9/10) — the virtual-core bridge ════════
  // virtual-core is a pure state machine EXACTLY like table-core: constructed once in $onMount
  // (ONLY when $props.virtual), its imperative onChange push converted to per-target reactivity
  // via the SEPARATE $data.windowVer tick, re-fed via setOptions()+_willUpdate() in the
  // refreshRowModel path (NEVER a render helper — Pitfall 1). Every runtime reference is guarded
  // so the virtual=false emitted path is dead (req-1).
  //
  // Phase 64 (D-04): the PURE windowing math (windowedRows / padTop / padBottom / pmIndexInWindow /
  // rowIsOutsideWindow / virtualizerOptions / virtualItemKey) now lives in the shared, target-agnostic
  // `@rozie-ui/headless-core/windowing.rzts` partial and is re-exported below — this file is now the
  // thin DATA-TABLE HOST SHELL holding only the impure, per-consumer pieces (the table-bound row
  // source + the DOM/refs/virtualizer-instance machinery + the D-05 edit-pinning hook). The math
  // dissolves in via inlineScriptPartials() byte-identically; behavior is unchanged (the B13 specs +
  // dist-parity are the net). The host satisfies the windowing.rzts contract by convention:
  // windowSource() (the row source), pinnedEditIndex()/pinnedMeasurement() (the D-05 pin hook),
  // scheduleRemeasure(), and the gridScrollEl/virtualizer/virtual-core-fn references.
  // ══ D-05 predicate layer (Phase 87 87-02) — resolves the windowing prop into an axis state,
  // replacing every bare truthiness read of $props.virtual (which is unsafe once the prop widens
  // to a string grammar in 87-03: 'columns' is truthy but does NOT mean "windows rows"). Modeled on
  // resolveAppendTo() in CommandPalette.rozie (the D-01 value-grammar precedent): branch on
  // typeof === 'string', switch on the known string values, fall back to the boolean cases. THIS
  // plan still declares `virtual: Boolean` (87-03 widens the declaration to [Boolean, String]), so
  // resolveVirtual() can currently only return 'off' or 'rows' and colsWindowed() is constantly
  // false — inert until 87-03/87-04 land the column axis.
  //
  // Declared BEFORE windowSource() (below): windowSource() calls rowsWindowed(), and the React
  // emitter lowers each of these to a useCallback whose dependency array is evaluated eagerly at
  // the declaration site — a forward reference here is a genuine TDZ (TS2448), not just a style
  // preference (found running the strict react typecheck gate this task, Rule 1).
  resolveVirtual = () => {
  const v = this.virtual;
  if (typeof v === 'string') {
    if (v === 'rows') return 'rows';
    if (v === 'columns') return 'columns';
    if (v === 'both') return 'both';
    return 'off';
  }
  return v === true ? 'rows' : 'off';
};

  // rowsWindowed(): the windowing.rzts host-contract symbol (D-05). Byte-behaviorally identical to
  // today's `$props.virtual` truthiness — this plan changes NO user-visible behavior.
  rowsWindowed = () => {
  const s = this.resolveVirtual();
  return s === 'rows' || s === 'both';
};

  colsWindowed = () => {
  const s = this.resolveVirtual();
  return s === 'columns' || s === 'both';
};

  isWindowed = () => this.rowsWindowed() || this.colsWindowed();

  // autoMeasureOn() (Phase 87 87-07, D-18): the windowing.rzts host-contract gate for the
  // running-mean row-size estimator. Real body here: $props.autoMeasure === true. listbox/
  // combobox define this as a permanent `() => false` one-liner (D-20) so estimateRowSize()'s
  // accumulator branch is dead code for them.
  autoMeasureOn = () => this.autoMeasure === true;

  // D-10 column-axis host-contract symbols. columnCount()/columnSize() got REAL bodies in
  // 87-04 (the tracer); forcedColumns() stays an empty-array stub until 87-05 gives it the
  // pinned + active-cell + editing-column union. Explicit return-type annotations (columnSize /
  // forcedColumns) copy the pinMeasurement() trick (windowing.rzts) so the strict bundled-leaf
  // tsc does not flow-narrow a no-op host's return to `never`.
  //
  // columnCount(): the leaf-column count the column virtualizer windows over — visibleColCount()
  // (gridFocusNav.rzts), the SAME index space colIndexOf()/data-col-index already address (D-08).
  columnCount = (): number => this.visibleColCount();

  // renderOrderLeafColumns() (D-01 / X-9): the visible leaf columns in the order they RENDER —
  // start-pinned, then center, then end-pinned. This is the single index space of the column
  // virtualizer: row.getVisibleCells() (what the body cells, colIndexOf() and data-col-index
  // follow) orders its cells by pinning the same way, and so does headerGroupsForRender()
  // (columnChrome.rzts) for the header row windowedHeadersFor() walks. table-core's
  // getVisibleLeafColumns() does NOT — it is leaf order, pinning ignored — so indexing sizes and
  // forced columns by it sized a pinned column as its neighbour and forced the wrong index.
  // Includes the auto-injected chrome columns (select/expander), unlike the host's
  // allLeafColumns() POJO wrapper.
  renderOrderLeafColumns = (): any[] => {
  if (!this.table || !this.table.getVisibleLeafColumns) return [];
  if (!this.table.getStartVisibleLeafColumns || !this.table.getCenterVisibleLeafColumns || !this.table.getEndVisibleLeafColumns) {
    return this.table.getVisibleLeafColumns();
  }
  return [...this.table.getStartVisibleLeafColumns(), ...this.table.getCenterVisibleLeafColumns(), ...this.table.getEndVisibleLeafColumns()];
};

  // columnSize(i): the authoritative width of render-order leaf column i (D-06), from table-core's
  // own Column.getSize(). Falls back to table-core's default column width (150) when the index is
  // out of range.
  columnSize = (i: number): number => {
  const cols = this.renderOrderLeafColumns();
  const c = cols[i];
  return c && typeof c.getSize === 'function' ? c.getSize() : 150;
};

  // forcedColumns() (Phase 87 87-05, D-10): the column-axis mirror of pinnedEditIndex()/
  // pinnedMeasurement() (the row axis's D-05 pin-extension hook) — unions pinned + active-cell +
  // editing column indices into the window slice so none of them ever recycle out from under the
  // user. Pinned indices come from renderOrderLeafColumns() (D-01 / X-9), the index space the
  // window, columnSize() and the rendered cells share.
  //
  // The fill-handle corner is DELIBERATELY not forced (D-10 explicit) — no call to
  // isFillHandleCell here. The whole selected RANGE is not forced either: a range's moving
  // corner tracks into $data.activeColIndex (extendRange/setRangeFocus), so even a 200-column
  // range forces at most the ONE active-cell column via the branch below, never the full span —
  // forcing the whole range would defeat the feature precisely where it is most wanted (D-10).
  forcedColumns = (): number[] => {
  if (!this.colsWindowed()) return [];
  const out = [];
  {
    const cols = this.renderOrderLeafColumns();
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c && c.getIsPinned && c.getIsPinned()) out.push(i);
    }
  }
  // Active cell's column (D-10): required or focusActiveCell()'s [data-col-index="N"]
  // querySelector cannot resolve for an off-window active cell.
  //
  // B-03: this used to be body-cells-only, on the stated grounds that "a header-active cell
  // has no column-axis rendering dependency here (headers window separately)". That is false —
  // `windowedHeadersFor()` slices the header row from `windowedColIndices()`, the very set this
  // function feeds, so a header cell has EXACTLY the same dependency a body cell does. With the
  // active header column unforced, focusing a leaf header in a 60-column windowed grid and
  // pressing End left `resolveCellEl` with nothing to find: focus froze on the old `<th>` while
  // the roving model moved on, and `cellTabindex` handed `tabindex="0"` to a cell that does not
  // exist — so the grid had no tab stop at all. The gate is gone; the column is forced for
  // whichever axis the active cell is on.
  if (this._activeColIndex.value >= 0 && out.indexOf(this._activeColIndex.value) === -1) {
    out.push(this._activeColIndex.value);
  }
  // Editing column (D-10): required or an open editor unmounts mid-keystroke when a
  // horizontal scroll recycles it — the exact failure D-02 was built to fix on the row axis
  // (T-87-05-01, the phase's one HIGH-severity threat). Single-cell edit mode only
  // ($data.editingRow/editingCol, mirroring editingColumnId()'s own index pair) — full-row
  // edit mode (editingRowIndex) has no single "the editing column" to force.
  if (this._editingRow.value >= 0 && this._editingCol.value >= 0 && out.indexOf(this._editingCol.value) === -1) {
    out.push(this._editingCol.value);
  }
  return out;
};

  // windowedCells(row) (D-09): the TEMPLATE-ONLY windowed slice of a row's visible cells — wraps
  // visibleCellsFor(row) (columnChrome.rzts) WITHOUT modifying it. Degrades to the full,
  // unsliced set when columns are not windowed (byte-identical to today). visibleCellsFor()
  // itself must never be sliced: colIndexOf/visibleColCount/columnIdAt/cellValueAt/beginEdit all
  // index into its FULL result (the A2 invariant, 87-02), and slicing it would silently break
  // all five with no compile error.
  windowedCells = (row: any) => {
  // subscribe-first (the windowedRows() discipline) so the fine-grained targets' body <td>
  // r-for re-derives when the column window moves.
  void this._windowVer.value;
  const cells = this.visibleCellsFor(row);
  if (!this.colsWindowed()) return cells;
  const idx = this.windowedColIndices();
  const out = [];
  for (let i = 0; i < idx.length; i++) {
    // WR-01 shrink-window guard, one axis over: drop any index that outruns the row's
    // current cell list (a brief stale-count window analogous to windowedRows()'s WR-01).
    const cell = cells[idx[i]];
    if (cell) out.push(cell);
  }
  return out;
};

  // remeasureColumnWindow() (Phase 87 87-04) is declared in DataTable.rozie's OWN script, NOT
  // here — even though it is conceptually this file's D-10 host-shell twin of remeasureWindow()
  // above. Reason (Rule 1, found via the react typecheck gate): remeasureColumnWindow() must call
  // columnVirtualizerOptions() (headless-core windowing.rzts). inlineScriptPartials() groups a
  // RELATIVE partial import (this file) BEFORE a bare-package-specifier partial import
  // (@rozie-ui/headless-core/windowing.rzts) in the merged per-target output, regardless of which
  // import statement appears first in DataTable.rozie's own script (verified: columnVirtualizerOptions
  // emits as a `useCallback` LATER in the react output than every symbol this file exports). A
  // function declared HERE calling INTO windowing.rzts is therefore a forward reference — the
  // exact TS2448 TDZ class the 87-02 predicate-layer reordering already fixed once. DataTable.rozie's
  // OWN top-level script code lands AFTER both partial groups, so remeasureColumnWindow() is safe
  // declared there instead (see the comment beside windowedHeaderRow()/windowedColSpan()).
  // windowSource(): the rows fed to the virtualizer AND held in $data.rows — the windowing.rzts
  // host-contract source. When virtual, the FULL filtered+sorted PRE-PAGINATION model
  // (A2-verified table.getPrePaginatedRowModel()) so windowing REPLACES client pagination (req-9);
  // else the normal (paginated) row model — the non-virtual path is byte-unchanged.
  windowSource = () => {
  if (!this.table) return [];
  if (this.rowsWindowed()) return this.table.getPrePaginatedRowModel().rows;
  return this.table.getRowModel().rows;
};

  // Defer remeasureWindow() until AFTER the framework commits the recycled window (onChange fires
  // BEFORE React/Solid commit), falling back to a microtask/timeout where rAF is unavailable (SSR /
  // test envs). DEDUPED via remeasurePending so a scroll burst queues at most one in-flight sweep
  // (piled-up rAF sweeps broke the Solid scroll-then-focus seam — and the focus seam itself now
  // polls for its target cell, so it no longer depends on remeasure timing).
  //
  // TWO deferred passes (microtask THEN rAF), both behind the single in-flight flag:
  //   - Solid's <For> / Svelte's {#each} commit the recycled <tr> set SYNCHRONOUSLY in the reactive
  //     tick that the windowVer bump triggers, so the recycled nodes already exist by the next
  //     microtask — measuring there observes them while they are still connected, BEFORE the next
  //     fast-scroll step recycles them away. A single rAF (a full frame later) was too late on the
  //     fine-grained targets under a 40ms-per-step scroll: many rows mounted-and-recycled within one
  //     frame, so the once-per-frame rAF sweep observed only a fraction of them and the measured
  //     total under-converged (the Solid ~23.5k-vs-≥24k residual). The microtask catches them.
  //   - React's setState→reconcile→commit is async (a microtask is too early — the new window is not
  //     committed yet), so the rAF pass is what observes React's recycled rows.
  // Each pass only OBSERVES + measures the live window; measureElement is idempotent on an
  // already-observed node, so running both is cheap and loop-free.
  // Upper bound on the frames scheduleRemeasure() will wait for the framework to commit a recycled
  // window (N-05). Measured commit lag is 1 frame on React/Angular; 10 is generous headroom.
  REMEASURE_MAX_FRAMES = 10;

  // ── D-19: a user who scrolled to the END stays at the end while rows measure ───────────────
  // Rows that measure taller than their estimate, and the estimate itself converging upward, make
  // the content grow under a view that sits at the bottom. The table remembers that the view was
  // at the end (the pin) and carries it down as the growth commits.
  //
  // noteScrollEnd(): judge the pin — only when the scroll offset MOVED since the last look. Two
  // writes of the table's own record the offset they left, so they are not judged as a move:
  // holdScrollEnd() (the end, while it is held) and the estimate re-feed's anchor correction
  // (remeasureWindow()). virtual-core's corrections on a view that is NOT held are not recorded:
  // they are judged like any other move. Called at every virtualizer change, at the start of
  // every sweep, and before every scroll correction, so a move the user made is always judged
  // before the table writes over it.
  //   - At the end = at the container's current maximum, OR at the maximum it had the last time
  //     the table looked (a scroll to the bottom reaches the maximum of THAT moment; rows measured
  //     before the scroll is judged may already have made the content taller — measured: a scroll
  //     made in the frame of the first measurement was judged 1,116px from the end and left
  //     there). Judged on the DOM only, never on virtual-core's model: while rendered rows are
  //     still unmeasured the DOM is taller than the model, so an offset well short of the DOM end
  //     is already past the model's — and the view would be carried to an end the user never
  //     scrolled to.
  //   - Only a container that actually scrolls can be at its end: a table shorter than its box is
  //     at offset 0 = maximum 0, and must not jump to the bottom when its rows later grow.
  //   - Once pinned, growth never clears the pin: it leaves the offset where it was. Only a move
  //     UP that the table did not make does (the user scrolling away).
  // scrollEndHeld(): the view is pinned to the end and the row count is the one it was pinned at
  // (appending rows must not auto-follow them).
  scrollEndHeld = () => this.scrollEndPinned && !!this.gridScrollEl && !this.remeasureDisposed && this.windowSource().length === this.scrollEndPinnedCount;

  // syncScrollEndAnchoring(): the browser's scroll anchoring on the container is OFF exactly
  // while the end is held. While it is held the table writes the offset itself, and the rule
  // above ("only a move up that the table did not make lets go") needs the offset to move for no
  // other reason. Anchoring breaks that: when the content above the view grows it moves the
  // offset DOWN by the growth, in the same scroll event as a scroll up the user made just before,
  // and the sum is not a move up (measured: up 300, anchored down 806, read as growth, view put
  // back at the bottom). Anchoring is left alone whenever the end is not held. Called wherever the
  // hold can end: noteScrollEnd(), holdScrollEnd() (which finds it ended), the row-model re-feed
  // (a row count change ends it) and teardownRemeasure().
  syncScrollEndAnchoring = () => {
  const off = this.scrollEndHeld();
  if (off === this.scrollEndAnchoringOff || !this.gridScrollEl) return;
  this.scrollEndAnchoringOff = off;
  if (off) this.gridScrollEl.style.setProperty('overflow-anchor', 'none');else this.gridScrollEl.style.removeProperty('overflow-anchor');
};

  noteScrollEnd = () => {
  if (!this.virtualizer || !this.gridScrollEl || this.remeasureDisposed) return;
  if (this.scrollEndHolding) return;
  const top = this.gridScrollEl.scrollTop;
  const maxTop = this.gridScrollEl.scrollHeight - this.gridScrollEl.clientHeight;
  if (!this.virtualizer.scrollState && top !== this.scrollEndPinnedTop) {
    const count = this.windowSource().length;
    const atEnd = maxTop > 1 && (maxTop - top <= 1 || this.scrollEndSeenMax > 1 && Math.abs(top - this.scrollEndSeenMax) <= 1);
    // Any decrease that did not land on the maximum is the user: the table only ever writes the
    // maximum while it holds the end, and a browser clamp (content shrank) lands ON the new
    // maximum, which `atEnd` already covers. No tolerance here — with one, a scroll that creeps
    // up a pixel per event is never seen as a move (each step is within the tolerance of the
    // offset recorded at the step before), the pin stays latched, and the next sweep puts the
    // view back at the bottom.
    const movedUp = top < this.scrollEndPinnedTop;
    const held = this.scrollEndPinned && count === this.scrollEndPinnedCount;
    // Arriving at the end is a move DOWN onto it. A move up that lands on the maximum is the
    // browser clamping the offset because the content shrank under it: that keeps a view that
    // is held, and does not make one that is not (measured: after rows were appended to a held
    // table, its total converged lower, the clamp put the view on the new maximum, and it was
    // held again — following the appended rows).
    const pinned = atEnd && (held || !movedUp) || held && !movedUp;
    // Let go. When this is judged before the scroll event for the move has reached virtual-core
    // (a correction issued in the same frame), its cached offset is still the one from before
    // the move; see the host's scrollToFn (DataTable.rozie) for what that offset must not do.
    // Judged from the scroll event itself the cached offset is already the new position, and
    // there is nothing stale to guard against: corrections must keep applying.
    this.scrollEndReleasedFrom = this.scrollEndPinned && !pinned && this.virtualizer.scrollOffset !== top ? this.virtualizer.scrollOffset : null;
    this.scrollEndPinned = pinned;
    this.scrollEndPinnedTop = top;
    this.scrollEndPinnedCount = count;
  }
  this.scrollEndSeenMax = maxTop;
  this.syncScrollEndAnchoring();
};

  // holdScrollEnd(): put a pinned view back at the container's maximum and record the offset as
  // the table's own, so noteScrollEnd() does not read it as a move.
  holdScrollEnd = () => {
  if (!this.scrollEndHeld()) {
    this.syncScrollEndAnchoring();
    return;
  }
  const maxTop = this.gridScrollEl.scrollHeight - this.gridScrollEl.clientHeight;
  if (maxTop - this.gridScrollEl.scrollTop > 1) this.gridScrollEl.scrollTop = maxTop;
  this.scrollEndPinnedTop = this.gridScrollEl.scrollTop;
  this.scrollEndSeenMax = maxTop;
};

  // See watchRowCommits(). rowCommitPass: the pass of the sweep that is waiting for the framework
  // to commit, while one is.
  rowCommitObserver: any = null;

  rowCommitPass: any = null;

  // See payRefeedRemainder(): the offset an estimate re-feed's clamped correction should have
  // reached, and the offset it left; null when nothing is owed.
  refeedRemainderTop: number | null = null;

  refeedRemainderFrom: number = -1;

  scheduleRemeasure = () => {
  // 87-13: never arm a new sweep after teardown — an onChange can still fire from a
  // virtualizer whose own ResizeObserver cleanup has run but whose queued tick was already
  // in flight.
  if (this.remeasureDisposed) return;
  this.noteScrollEnd();
  if (this.remeasurePending) return;
  this.remeasurePending = true;
  let ranMicro = false;
  const microPass = () => {
    this.remeasureWindow();
  };
  this.rowCommitPass = microPass;
  // N-05 (quick 260923-rrr): the rAF pass keys on the OUTCOME, not on "a frame went by". React
  // and Angular commit the recycled window AFTER that first rAF, so a single pass measured the
  // OLD rows and the new ones were only handed to measureElement when virtual-core's 150ms
  // scrolling-ended tick fired an onChange — the user saw the un-adjusted layout, then a 1–3 row
  // jump (measured). While the committed <tr> set does not yet cover the virtualizer's window,
  // re-run next frame, bounded so a window that can never be covered cannot spin forever.
  //
  // D-19: each pass also puts a view held at the end back at the maximum the framework has
  // committed by then (remeasureWindow → holdScrollEnd).
  let rafAttempts = 0;
  const rafPass = () => {
    this.remeasureRaf = null;
    const covered = this.remeasureWindow();
    rafAttempts = rafAttempts + 1;
    if (!covered && rafAttempts < this.REMEASURE_MAX_FRAMES && !this.remeasureDisposed && typeof requestAnimationFrame === 'function') {
      this.remeasureRaf = requestAnimationFrame(rafPass);
      return;
    }
    this.remeasurePending = false;
    this.rowCommitPass = null;
    this.refeedRemainderTop = null;
  };
  if (typeof queueMicrotask !== 'undefined') {
    ranMicro = true;
    queueMicrotask(microPass);
  }
  // 87-13: retain the handle so teardownRemeasure() can cancel a pass that is still pending
  // at unmount. Without this the callback survives teardown and writes $data.windowVer.
  if (typeof requestAnimationFrame === 'function') this.remeasureRaf = requestAnimationFrame(rafPass);else if (ranMicro) {
    this.remeasurePending = false;
    this.rowCommitPass = null;
  } else this.remeasureRaf = setTimeout(rafPass, 0);
};

  // watchRowCommits(): when the framework inserts rows while a sweep is waiting for it, run the
  // sweep in that microtask instead of a frame later, and measure the inserted rows there.
  // A row entering the window is rendered at its real height where virtual-core placed it at its
  // estimate. Two things correct the scroll position for the difference: the browser's scroll
  // anchoring, when it lays the rows out, and virtual-core, when it measures them — from the offset
  // it read at the last scroll event. Measured before the scroll event for the anchoring is
  // dispatched, virtual-core's correction starts from the offset before the anchoring and replaces
  // it: one correction. React commits in a task after a frame is painted, so its rows were measured
  // (by virtual-core's ResizeObserver) only after that scroll event, and the two corrections added
  // up (measured per wheel tick up: 24–36px with fixed 34px rows estimated at 40, up to 54 with
  // variable heights; the other targets 0, with an occasional tick of 3–16.6 that this removes too).
  // rowCommitPass (declared above scheduleRemeasure) is the waiting sweep's own pass, so the
  // observer, created once at mount, never runs a closure from an older render.
  onRowsCommitted = (records: any) => {
  const pass = this.rowCommitPass;
  if (!pass || this.remeasureDisposed || !this.virtualizer || this.virtualizer.scrollState) return;
  const added = [];
  for (const r of records as any) {
    for (const n of r.addedNodes as any) {
      if (n.nodeType === 1 && n.matches('tr[data-index]') && this.ownedByGrid(n)) added.push(n);
    }
  }
  if (!added.length) return;
  // virtual-core measures a row synchronously only when no scroll is in progress; during one it
  // waits for its ResizeObserver, which delivers after the next layout — after the scroll event
  // for the anchoring when the rows were committed after a frame was painted (React). Measure
  // the inserted rows now, judging the user's scroll first as every sweep does.
  this.noteScrollEnd();
  if (this.virtualizer.isScrolling) {
    const measured = [];
    const ms = this.virtualizer.getMeasurements();
    // virtual-core's own reference: the offset at the last scroll event plus the corrections it
    // has made since (they add up until the next scroll event).
    const from = this.virtualizer.scrollOffset + (this.virtualizer.scrollAdjustments || 0);
    let shift = 0;
    for (const tr of added as any) {
      const index = Number(tr.getAttribute('data-index'));
      const size = this.measureElement(tr, null, this.virtualizer);
      measured.push([index, size]);
      const m = ms ? ms[index] : null;
      if (m && m.start < from) shift = shift + size - m.size;
    }
    // Only when the offset is where virtual-core thinks it is, or away from it by exactly the
    // anchoring of these rows: virtual-core corrects from its own offset, so a scroll made since
    // the last scroll event (by the user, in the same task as the commit) would be undone. Such a
    // commit is left to the ResizeObserver, as before.
    const top = this.gridScrollEl.scrollTop;
    if (Math.abs(top - from) <= 2 || Math.abs(top - from - shift) <= 2) {
      for (const [index, size] of measured as any) this.virtualizer.resizeItem(index, size);
    }
  }
  pass();
};

  watchRowCommits = () => {
  if (this.rowCommitObserver || !this.gridScrollEl || !this.virtualizer || typeof MutationObserver === 'undefined') return;
  this.rowCommitObserver = new MutationObserver(this.onRowsCommitted);
  this.rowCommitObserver.observe(this.gridScrollEl, {
    childList: true,
    subtree: true
  });
};

  // 87-13 (CR-01): idempotent teardown for the deferred sweep — the same discipline
  // teardownFillDrag()/teardownRangeDrag() already follow. Cancels a pending pass and latches
  // `remeasureDisposed` so the microtask twin (which carries no cancellable handle) and any
  // in-flight onChange both bail instead of writing to a torn-down instance.
  teardownRemeasure = () => {
  this.remeasureDisposed = true;
  // The hold ends with the instance; so does the inline overflow-anchor it set (a remount reuses
  // the element: React StrictMode, a Lit element moved in the DOM).
  this.syncScrollEndAnchoring();
  this.rowCommitPass = null;
  if (this.rowCommitObserver) {
    this.rowCommitObserver.disconnect();
    this.rowCommitObserver = null;
  }
  if (this.remeasureRaf != null) {
    // Discriminate on requestAnimationFrame — the SAME predicate scheduleRemeasure() branched
    // on when it produced this handle. Testing cancelAnimationFrame instead would hand a
    // setTimeout id to cancelAnimationFrame in any env where the two disagree.
    if (typeof requestAnimationFrame === 'function') cancelAnimationFrame(this.remeasureRaf);else clearTimeout(this.remeasureRaf);
    this.remeasureRaf = null;
  }
  this.remeasurePending = false;
};

  // pinnedEditIndex(): the FULL-MODEL row index of the row currently in edit (D-02 pin-row),
  // or -1 when no editor is open. Under virtualization `$data.rows` is the FULL pre-pagination
  // model, so editingRow (single-cell) / editingRowIndex (full-row) — both in that index space —
  // ARE the full-model index. The pinned row must never recycle while editing (req-9): it is
  // unioned into the windowed slice when it scrolls off-window and its height is subtracted from
  // the appropriate spacer so the total stays exactly getTotalSize() (the 51-01-proven mechanism).
  // This is the data-table half of the D-05 windowing.rzts pin-extension hook (listbox provides none).
  //
  // B-06 widens this from "the editing row" to "the row that must not recycle out of the
  // window", which now includes the ACTIVE row in grid mode. The active cell is the grid's ONLY
  // `tabindex="0"` — `cellTabindex()` returns 0 for it and -1 for every other cell — so once a
  // wheel-scroll carried it out of the window the grid had NO tab stop at all: Tab could not
  // re-enter it, and the roving model still pointed at a cell with no DOM node, so
  // `resolveCellEl` returned null and a subsequent arrow key moved state with nothing to focus.
  // The column axis has forced the active-cell COLUMN since D-10 (`forcedColumns`); this is the
  // row-axis twin of that decision, and it costs at most one extra rendered row, in flow, with
  // its height subtracted from the spacer by the same 51-01 mechanism the editing pin uses.
  //
  // `$props.interactionMode` is read directly rather than through `isGrid()` (gridFocusNav.rzts):
  // that partial is imported AFTER this one, and this file's header documents the
  // forward-cross-partial-reference TDZ on React that the 87-02 lesson established. A prop read
  // has no such hazard.
  pinnedEditIndex = () => {
  if (this._editingRow.value >= 0) return this._editingRow.value;
  if (this._editingRowIndex.value != null) return this._editingRowIndex.value;
  if (this.interactionMode === 'grid' && !this._activeIsHeader.value && this._activeRow.value >= 0) return this._activeRow.value;
  return -1;
};

  // pinnedMeasurement(pin): the virtual-core measurement { index, start, size, end, key } for the
  // pinned full-model index — its measured (or estimated) height + offset, used to (a) decide
  // whether it sits above/below the rendered window and (b) subtract its height from the right
  // spacer. Null when out of range / not virtual.
  pinnedMeasurement = (pin: any) => {
  if (!this.virtualizer || pin < 0) return null;
  const ms = this.virtualizer.getMeasurements();
  return ms && ms[pin] ? ms[pin] : null;
};

  // measureElement sweep (D-10 / CR-01): refine estimated heights to MEASURED ones. The off-root
  // querySelector idiom (chartjs/cropper/embla precedent — no per-row callback ref). Each rendered
  // <tr> MUST be handed to virtualizer.measureElement on every window commit for it to be observed:
  // virtual-core does NOT auto-register rendered rows — measureElement is the SOLE caller of its
  // internal ResizeObserver's observe() (virtual-core@3.17.1 dist/esm/index.js:794-817), keyed by
  // getItemKey. So this sweep must run not just once at mount but on every onChange tick (via
  // scheduleRemeasure), or recycled rows keep the estimateRowHeight seed forever. measureElement is
  // idempotent on an already-observed node (the `prevNode !== node` guard), so re-sweeping the
  // visible window each commit is cheap and loop-free.
  remeasureWindow = () => {
  // 87-13 (CR-01): the disposed latch, checked BEFORE the ref guard below. That guard cannot
  // cover unmount — virtualizer/gridRoot are assigned in $onMount and never nulled — so this
  // is the only thing standing between a pass queued pre-unmount and refineRowEstimate()'s
  // setOptions/scrollTop/$data.windowVer writes against a torn-down instance.
  if (this.remeasureDisposed) return true;
  if (!this.virtualizer || !this.gridRoot) return true;
  // Bail ONLY while a PROGRAMMATIC scroll is in flight: virtualizer.scrollState is non-null
  // exclusively during scrollToIndex / scrollToOffset (the D-12 scroll-then-focus seam) and
  // null for ordinary user/scrollTop-driven scrolling (verified virtual-core@3.17.1: set in
  // scrollToIndex L992, cleared to null on reconcile L378). Measuring mid-scrollToIndex lets
  // resizeItem nudge the offset and starve the scroll target (the Solid off-window focus
  // regression); the next settled onChange re-measures the stable window. Manual-scroll
  // recycling (the CR-01 case) has scrollState === null, so it measures normally.
  if (this.virtualizer.scrollState) return true;
  // D-19: judge a scroll the user made BEFORE measuring anything — the measuring below is what
  // makes the content taller than the maximum they scrolled to.
  this.noteScrollEnd();
  this.payRefeedRemainder();
  const trs = this.gridRoot.querySelectorAll('tbody.rdt-tbody > tr[data-index]');
  const rendered = new Set();
  for (const tr of trs as any) {
    // G-07: a nested table's rows match the selector too.
    if (!this.ownedByGrid(tr)) continue;
    this.virtualizer.measureElement(tr);
    // S-9: virtual-core skips measuring for 150ms after a scroll (isScrolling). A #detail panel
    // opened or closed in that time must still reach the row's size before the row can leave the
    // window, or the scroll height jumps by the panel when it unmounts. measureElement here is
    // the host's (it adds the panel; DataTable.rozie).
    if (this.virtualizer.isScrolling && this.rowSizeIncludesDetail(tr)) {
      this.virtualizer.resizeItem(Number(tr.getAttribute('data-index')), this.measureElement(tr, null, this.virtualizer));
    }
    rendered.add(tr.getAttribute('data-index'));
  }
  // N-05: did the committed rows cover the virtualizer's CURRENT window? False while the
  // framework has not yet committed the recycled set (see scheduleRemeasure).
  let covered = true;
  const items = this.virtualizer.getVirtualItems();
  for (let i = 0; i < items.length; i++) {
    if (!rendered.has(String(items[i].index))) {
      covered = false;
      break;
    }
  }
  // D-15 (Phase 87 87-07): trigger the shared engine's post-measurement fold + hysteresis
  // re-feed via the afterRowRemeasure mutable-let hook (DataTable.rozie's own script,
  // assigned to windowing.rzts's refineRowEstimate()) — NEVER a direct call from this file
  // into windowing.rzts (see windowing.rzts's HOST CONTRACT comment for the forward-
  // reference TDZ this indirection avoids, the same class remeasureColumnWindow()'s comment
  // documents for columnVirtualizerOptions()). Inert (no-op) until the host assigns it; the
  // off/pre-mount path never reaches this line since virtualizer is null there.
  // D-19: the re-feed corrects the anchor row by writing scrollTop itself. That write is the
  // table's, never a move to judge:
  //   - for a view held at the end, the end is what it is put back to;
  //   - for any other view, the offset it left is recorded as the table's own. The write is
  //     made before the framework has committed the taller spacer, so near the end it is
  //     clamped to the container's maximum of that moment — and "the offset moved and it is at
  //     the maximum" would otherwise read as the user scrolling to the end (measured: a view the
  //     user had scrolled 360px up from the end was pinned by this write and carried to the
  //     bottom).
  const topBeforeRefeed = this.gridScrollEl ? this.gridScrollEl.scrollTop : 0;
  // The re-feed keeps the first row of the window where it was: what it should move the offset
  // by is how far that row's start moves (the shared engine's own anchor; see refineRowEstimate).
  const anchorItem = items.length ? items[0] : null;
  this.scrollEndHolding = true;
  if (this.afterRowRemeasure) this.afterRowRemeasure();
  this.scrollEndHolding = false;
  if (this.scrollEndHeld()) this.holdScrollEnd();else if (this.gridScrollEl && this.gridScrollEl.scrollTop !== topBeforeRefeed) {
    this.scrollEndPinnedTop = this.gridScrollEl.scrollTop;
    // The write is clamped to the maximum of this moment, before the framework has committed
    // the taller spacer (measured: a view the user had scrolled 300px up from the end landed
    // 1,202px from it). Keep what it could not move, for payRefeedRemainder().
    const fresh = anchorItem ? this.virtualizer.getMeasurements()[anchorItem.index] : null;
    const want = fresh ? topBeforeRefeed + fresh.start - anchorItem.start : this.gridScrollEl.scrollTop;
    if (want - this.gridScrollEl.scrollTop > 1) {
      this.refeedRemainderTop = want;
      this.refeedRemainderFrom = this.gridScrollEl.scrollTop;
    }
  }
  return covered && this.refeedRemainderTop === null;
};

  // payRefeedRemainder(): finish an estimate re-feed's correction that the container's maximum
  // clamped, once the taller spacer is committed — only while the offset is still the one the
  // clamped write left (anything that moved it since, the user or the browser's scroll anchoring
  // following the spacer, already decided where the view is) and the end is not held. Not onto
  // the maximum itself: that would read as the user scrolling to the end; it waits for a sweep
  // where the whole remainder fits. Dropped when the sweep that owes it ends (scheduleRemeasure).
  payRefeedRemainder = () => {
  if (this.refeedRemainderTop === null || !this.gridScrollEl) return;
  const top = this.gridScrollEl.scrollTop;
  if (top !== this.refeedRemainderFrom || this.scrollEndHeld()) {
    this.refeedRemainderTop = null;
    return;
  }
  const maxTop = this.gridScrollEl.scrollHeight - this.gridScrollEl.clientHeight;
  if (this.refeedRemainderTop > maxTop - 1) return;
  this.gridScrollEl.scrollTop = this.refeedRemainderTop;
  this.scrollEndPinnedTop = this.gridScrollEl.scrollTop;
  this.refeedRemainderTop = null;
};

  // D-04: this shell exports ONLY the impure, data-table-specific host pieces. The pure windowing
  // math (windowedRows / padTop / padBottom / pmIndexInWindow / rowIsOutsideWindow / virtualizerOptions
  // / virtualItemKey) is imported DIRECTLY by the host (DataTable.rozie) from
  // `@rozie-ui/headless-core/windowing.rzts` via bare specifier — the P0-proven cross-package inline
  // path that DISSOLVES the partial into the leaf (a re-export-from THROUGH this shell would survive as
  // a runtime import, not inline — verified). The math closes over these host symbols by convention.
  // ── Lazy rows (quick 260925-dtl part 2, oinbox dogfooding) ─────────────────────────────────────
  // `virtual` + `manual` + `rowCount`: the row space is rowCount long and `data` may be SPARSE —
  // an `undefined`/`null` entry (or anything past data.length) is a row not loaded yet. Such holes
  // are fed to table-core as placeholder sentinels (one cached object per index, so a re-feed does
  // not churn them) that render as placeholder rows and can't be selected, expanded, edited or
  // activated. ONLY the table-core feed is padded: every write-back derives from currentData(), the
  // consumer's own array, so a sentinel can never leak into `data`.
  LAZY_PLACEHOLDER_KEY = '__rdtLazyPlaceholder';

  // LAZY_PLACEHOLDER_ROW_ID_PREFIX: the table-core row-id table.rowIdOption() (DataTable.rozie)
  // assigns to a placeholder ('__rdt_ph_' + index — no consumer row to ask, so it keys by
  // position). Shared here (not re-literaled) because migratePlaceholderSizeCache() below and
  // rowIdOption() must agree byte-for-byte on the prefix or the migration's key scan silently
  // finds nothing.
  LAZY_PLACEHOLDER_ROW_ID_PREFIX = '__rdt_ph_';

  lazyPlaceholders: Record<number, any> = {};

  lazyRowsActive = () => this.rowsWindowed() && !!this.manual && this.rowCount != null && this.rowCount > 0;

  isLazyPlaceholder = (orig: any): boolean => !!orig && orig[this.LAZY_PLACEHOLDER_KEY] === true;

  rowIsLazyPlaceholder = (row: any): boolean => !!row && this.isLazyPlaceholder(row.original);

  feedData = () => {
  const d: any[] = this.currentData() || [];
  if (!this.lazyRowsActive()) return d;
  const n = Math.max(d.length, Number(this.rowCount));
  const out: any[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const v = d[i];
    if (v != null) {
      out[i] = v;
    } else {
      if (!this.lazyPlaceholders[i]) this.lazyPlaceholders[i] = {
        [this.LAZY_PLACEHOLDER_KEY]: true,
        index: i
      };
      out[i] = this.lazyPlaceholders[i];
    }
  }
  return out;
};

  // migratePlaceholderSizeCache() (quick 260926, VR probe on data-table-lazy [react]): a filled
  // placeholder's row id changes ('__rdt_ph_' + i -> the real getRowId id), and virtual-core's
  // getItemKey re-keys by it — but virtual-core's itemSizeCache (dist/esm/index.js@3.17.1) is a
  // bare Map keyed by the OLD key, so the new key has no entry. The next getMeasurements() recompute
  // then estimates that row at $props.estimateRowHeight instead of its already-known measured size;
  // the CR-01 sweep re-measures it moments later and each delta fires one applyScrollAdjustment,
  // walking the window's anchor off by their sum (measured: 9 rows x -4px = -36px, row 5000 -> 4999
  // on React — the other 5 targets happened to keep reading the stale pre-refeed measurements array
  // and never saw the estimate at all). Fix: carry the cached size across the rekey, keyed off
  // table-core's OWN freshly-assigned id (table.getCoreRowModel().rows[i].id, NOT a locally
  // recomputed getRowId() call — must be byte-identical to what virtualItemKey(i) reads next) so
  // the cache is already correct before the caller's virtualizer.setOptions()/_willUpdate() re-feed.
  // Invalidating the memo needs BOTH strategies below, not just one: getMeasurements() is
  // memoized on [getMeasurementOptions(), itemSizeCacheVersion] on 3.15+ (confirmed from the
  // installed source; the same fact windowing.rzts's refineRowEstimate() comment documents) —
  // but our peer range is `^3`, and versions <=3.14 have NO itemSizeCacheVersion at all and key
  // the SAME memo on `this.itemSizeCache` (Map IDENTITY) instead — verified against the 3.14.0
  // tarball, whose own resizeItem() invalidates by reassigning `this.itemSizeCache = new Map(...)`,
  // never by bumping a version counter. Mutating the Map in place would be silently invisible to
  // that memo on <=3.14 (a stray `itemSizeCacheVersion++` there just creates a NaN-valued own
  // property nobody reads). So this reassigns the Map (a public field on every 3.x we support —
  // harmless on 3.15+, whose memo body re-reads `this.itemSizeCache` fresh) AND bumps the version
  // counter only where it actually exists. Scans the CACHE's own placeholder-prefixed keys
  // (bounded by rows actually measured so far), never rowCount (unbounded — 10,000+ here).
  migratePlaceholderSizeCache = (): void => {
  if (!this.virtualizer || !this.virtualizer.itemSizeCache || !this.table) return;
  const cache = this.virtualizer.itemSizeCache;
  const coreRows = this.table.getCoreRowModel().rows;
  let migrated = false;
  for (const oldKey of Array.from(cache.keys()) as any) {
    if (typeof oldKey !== 'string' || oldKey.indexOf(this.LAZY_PLACEHOLDER_ROW_ID_PREFIX) !== 0) continue;
    const i = Number(oldKey.slice(this.LAZY_PLACEHOLDER_ROW_ID_PREFIX.length));
    const row = coreRows[i];
    if (!row || this.rowIsLazyPlaceholder(row) || row.id === oldKey) continue;
    cache.set(row.id, cache.get(oldKey));
    cache.delete(oldKey);
    migrated = true;
  }
  if (!migrated) return;
  this.virtualizer.itemSizeCache = new Map(cache);
  if (typeof this.virtualizer.itemSizeCacheVersion === 'number') this.virtualizer.itemSizeCacheVersion++;
};

  // `visible-range-change { start, end }` — the RENDERED row window (overscan included), `end`
  // exclusive, over the full row space. Driven by the window-version bump every virtualizer change
  // routes through, deduped here so a scroll that doesn't move the window emits nothing.
  lastRangeStart = -1;

  lastRangeEnd = -1;

  emitVisibleRangeIfChanged = () => {
  if (!this.rowsWindowed() || !this.virtualizer) return;
  const items = this.virtualizer.getVirtualItems();
  if (!items.length) return;
  const start = items[0].index;
  const end = items[items.length - 1].index + 1;
  if (start === this.lastRangeStart && end === this.lastRangeEnd) return;
  this.lastRangeStart = start;
  this.lastRangeEnd = end;
  this.dispatchEvent(new CustomEvent<DataTableVisibleRangeChangePayload>("visible-range-change", {
    detail: {
      start,
      end
    },
    bubbles: false,
    composed: false
  }));
};

  // scrollToRow(index, options?) — quick 260927-a2r (oinbox dogfooding): plain scroll-into-view
  // for a windowed row, forwarding TanStack virtual-core's own ScrollToOptions ({ align?,
  // behavior? }) UNCHANGED to virtualizer.scrollToIndex — the SAME call focusActiveCell's D-12
  // off-window scroll-then-focus path (gridFocusNav.rzts) already drives, exposed here as a
  // standalone public verb rather than invented plumbing. INDEPENDENT of grid-mode focus
  // (feedback_no_false_equivalent_options / the todo's own open question): never reads or
  // writes $data.activeRow/activeColIndex, never emits active-cell-change, and is callable in
  // EITHER interactionMode ('table' or 'grid') — a scroll, not a focus move. No-op when rows
  // are not windowed or the row virtualizer has not been constructed yet — mirrors the
  // isGrid()-gated no-op precedent on focusCell/clearActiveCell (gridActiveCellVerbs.rzts) for
  // the identical reason: the capability this verb drives isn't active. `index` is coerced
  // (T-260927A2R-01) — never range-clamped here: virtual-core's own scrollToIndex already
  // clamps to [0, options.count-1] internally (verified in @tanstack/virtual-core source).
  scrollToRow: (index: number, options?: {
  align?: 'start' | 'center' | 'end' | 'auto';
  behavior?: 'auto' | 'smooth' | 'instant';
}) => void = (index: number, options?: {
  align?: 'start' | 'center' | 'end' | 'auto';
  behavior?: 'auto' | 'smooth' | 'instant';
}): void => {
  if (!this.rowsWindowed() || !this.virtualizer) return;
  this.virtualizer.scrollToIndex(Math.trunc(Number(index)) || 0, options || undefined);
};

  // getScrollElement() — quick 260927-a2r: returns the DOM node the row AND column
  // virtualizer(s) observe/scroll (the `.rdt-scroll` div captured post-mount in
  // DataTable.rozie's own $onMount, D-03) — the supported replacement for a consumer reaching
  // into the internal `.rdt-scroll` class selector. Returns null when nothing is windowed:
  // gridScrollEl is only ever assigned inside the isWindowed() guard, so no extra gate is
  // needed here beyond that natural null.
  getScrollElement: () => HTMLElement | null = (): any => this.gridScrollEl;

  // ══ Generic vertical windowing math (Phase 64, D-04) — the target-agnostic virtual-core bridge ══
  // Lifted verbatim from the DataTable virtualization.rzts (the Phase 53/63 B13 baseline). This partial
  // holds ONLY the PURE windowing math; every DOM/refs/virtualizer-instance impurity stays per-consumer
  // in the host (ROZ123). It is a compile-time `.rzts` script-partial: it dissolves into each consumer's
  // compiled leaf via inlineScriptPartials() before IR lowering — leaving zero runtime dependency.
  //
  // HOST CONTRACT (symbols the consuming host MUST define before importing — the same implicit
  // by-convention mixin contract the DataTable host's other partials already use for `$data.windowVer`):
  //   - windowSource(): T[]   — the full list to window (the KEY generalization; the DataTable host
  //                             returns its pre-pagination row model, listbox/combobox return the
  //                             filtered options). This partial MUST NOT reach into the host data engine
  //                             directly — rows arrive ONLY through windowSource().
  //   - $props.estimateRowHeight — per-item size estimate (kept aliased for DataTable back-compat).
  //   - $data.windowVer / $data.editVer — window/edit-version reactivity bumps.
  //   - gridScrollEl              — the scroll-container element handle.
  //   - virtualizer               — the host virtual-core instance (built in $onMount from the ref).
  //   - observeElementRect / observeElementOffset / elementScroll / measureElement — virtual-core fns.
  //   - scheduleRemeasure()       — the host's rAF/microtask remeasure defer.
  //   - pinnedEditIndex() / pinnedMeasurement(pin) — the D-05 OPTIONAL pin-extension hook (host-provided,
  //                             defaulting to no-op): the DataTable host passes its edit-pinning hooks;
  //                             listbox passes nothing. Routing pinning through this host hook (NOT
  //                             inlining it) keeps DataTable's B13 edit-pinning behavior byte-identical.
  //   - rowsWindowed(): boolean  — is the ROW axis windowed. REQUIRED, no default — replaces every bare
  //                             truthiness read of the host's windowing prop (D-05); `windowedRows()` /
  //                             `padTop()` / `padBottom()` / `rowIsOutsideWindow()` below call it by
  //                             convention exactly as they already call `pinnedEditIndex()`.
  //   - colsWindowed(): boolean  — is the COLUMN axis windowed. REQUIRED, no default. `false` for every
  //                             host until it defines the real column-axis mechanism (87-04+).
  //   - columnCount(): number    — the leaf-column count the column virtualizer windows over. REQUIRED,
  //                             no default.
  //   - columnSize(i: number): number — the authoritative width of absolute leaf column `i`, sourced
  //                             from table-core's `getSize()` under D-06. REQUIRED, no default.
  //   - forcedColumns(): number[] — the D-10 OPTIONAL column-axis mirror of `pinnedEditIndex()`: the
  //                             DataTable host unions pinned + active-cell + editing column indices into
  //                             the column-window slice; listbox/combobox pass an empty array (host-
  //                             provided, defaulting to `[]`).
  //   - colVirtualizer           — the host's SECOND virtual-core instance, windowing the COLUMN axis
  //                             (see the AXIS MECHANISM note below). Host-provided, defaulting to `null`.
  //   - autoMeasureOn(): boolean — the D-18 REQUIRED content-driven-estimate gate (Phase 87 87-07):
  //                             data-table's real body reads `$props.autoMeasure === true`; listbox/
  //                             combobox/command-palette return `false` so the accumulator branch
  //                             estimateRowSize() gates on is dead code for them (D-20).
  //   - afterRowRemeasure        — OPTIONAL host-owned mutable `let` (defaults to a no-op / undefined),
  //                             assigned to refineRowEstimate() (below) by the host. The DataTable
  //                             host's remeasureWindow() (virtualization.rzts) calls it AFTER its
  //                             measureElement sweep so the fold + hysteresis re-feed run on every
  //                             window commit. Routed through a mutable `let` rather than a direct
  //                             call FROM virtualization.rzts INTO this file: a relative-partial CONST
  //                             calling a bare-specifier-partial CONST is the exact forward-reference
  //                             TDZ class remeasureColumnWindow()'s own DataTable.rozie comment
  //                             documents for columnVirtualizerOptions() (inlineScriptPartials()
  //                             groups the relative partial BEFORE the bare-specifier partial in the
  //                             merged per-target output, regardless of source import order). A
  //                             mutable `let` hoists to `useRef` on React and is excluded from a
  //                             useCallback's dependency array, sidestepping the hazard entirely — the
  //                             SAME mechanism `refreshRowModel` already relies on.
  //
  // AXIS MECHANISM (OQ1 / Assumption A1 — resolved from the installed source in 87-02;
  // LANDED in 87-04: `columnVirtualizerOptions()` below IS the second, horizontal instance this
  // note originally only documented). `horizontal` is a PER-INSTANCE field of `VirtualizerOptions`
  // (`node_modules/@tanstack/virtual-core/dist/esm/index.d.ts:67`, installed version 3.17.1 per
  // `package.json`), and every axis-sensitive internal read consults `instance.options.horizontal` —
  // `measureElement`'s inlineSize/blockSize + offsetWidth/offsetHeight branch
  // (`dist/esm/index.js:137,150`), `observeElementOffset`'s scrollLeft/scrollTop branch
  // (`dist/esm/index.js:118-121`), `getMaxScrollOffset`'s scrollWidth/scrollHeight branch
  // (`dist/esm/index.js:907-915`), and `scrollWithAdjustments`'s left/top branch
  // (`dist/esm/index.js:152-161`). So ONE `Virtualizer` instance windows exactly ONE axis: the column
  // axis needs its own SECOND, independent `Virtualizer` instance constructed with `horizontal: true`,
  // sharing the SAME `getScrollElement()` (the `rdt-scroll` wrapper) the row instance already uses.
  // Two options the row axis does not set that the column instance will need: `isRtl?: boolean`
  // (data-table ships an RTL grid path) and `overscan?: number` (D-07 gives the column axis its own
  // hardcoded constant, separate from the row axis's `overscan: 8` below).
  //
  // isRtl WIRING (gap-closure 87-09, LANDED — see `ensureColRtlWatch()`/`isColRtl()` below,
  // immediately ahead of `columnVirtualizerOptions()`): data-table has no construction-time RTL
  // signal (no `dir`/`rtl` prop), and `dir` can be set on `gridScrollEl` at ANY point relative to
  // mount. `isRtl` is therefore computed LIVE via `getComputedStyle`, not baked in once.
  // getItemKey reads the LIVE source (never a frozen mount-render $data.rows closure — the F6
  // React stale-closure lesson) so virtual-core's measurement cache keys by stable full-model row
  // id across recycling, aligned with the windowed <tr> :key="row.id" (Pitfall 3 / req-10).
  virtualItemKey = (i: any) => {
  const src = this.windowSource();
  return src && src[i] ? src[i].id : undefined;
};

  // COL_OVERSCAN (D-07): the column axis's own hardcoded overscan constant, separate from the
  // row axis's `overscan: 8` below. Columns are far wider than rows are tall, so one number
  // cannot serve both axes; no prop is exposed because no consumer has asked to tune the row
  // overscan across the four phases it has shipped. Unused until 87-04 constructs the second,
  // horizontal Virtualizer instance (see the AXIS MECHANISM note above).
  COL_OVERSCAN = 3;

  // columnVirtualizerOptions() (Phase 87 87-04): the SECOND, horizontal Virtualizer instance's
  // full options set — the AXIS MECHANISM note's second instance, landed. Mirrors
  // virtualizerOptions() exactly except: count/estimateSize read the COLUMN host symbols,
  // horizontal:true selects the axis, overscan is the column axis's OWN constant (D-07), and
  // there is NO getItemKey — columns have no stable per-column id in the virtual-core sense, so
  // they key by index (virtual-core's default). onChange bumps the SAME $data.windowVer counter
  // the row axis uses (87-02 checkpoint decision (b): no separate $data.colWindowVer) but does
  // NOT call scheduleRemeasure(): under D-06 column widths come from table-core's getSize()
  // oracle and are NEVER measured from the DOM, so a horizontal scroll has nothing new to
  // observe (unlike the row axis's CR-01 recycled-row remeasure sweep).
  // ══ Gap-closure 87-09 (dir="rtl" column windowing) ═══════════════════════════════════════
  // virtual-core reads `instance.options.isRtl` FRESH on every native 'scroll' event — the
  // negation lives inside `observeElementOffset`'s internal per-event closure
  // (`dist/esm/index.js:119-120`: `el.scrollLeft * (isRtl && -1 || 1)`), called anew each time
  // the browser fires 'scroll'. But `instance.options` itself is only a plain VALUE snapshot
  // taken by the LAST `setOptions()` call (`dist/esm/index.js:277-280`:
  // `for (const key in opts2) merged[key] = opts2[key]` copies the boolean, not a live binding
  // or getter) — so a static `isRtl` computed ONCE at `colVirtualizer` construction would only
  // ever reflect direction AT THAT INSTANT. `dir` can be set on `gridScrollEl` at any point
  // relative to mount (data-table has no construction-time RTL prop), so a MutationObserver on
  // `gridScrollEl`'s own `dir` attribute re-feeds `colVirtualizer`'s options — a cheap
  // object-merge via `setOptions()`, deliberately NOT a forced `_willUpdate()` recompute, since
  // nothing needs to repaint until the next real scroll — the moment direction flips. By the
  // time the NEXT native 'scroll' event's own offset read runs, `instance.options.isRtl`
  // already reflects the correction. Ordering is spec-guaranteed, not a race: MutationObserver
  // callbacks run on the microtask queue, which the HTML event loop always drains before the
  // next task — and a native 'scroll' event dispatched after a programmatic `scrollLeft` write
  // is itself a subsequent task, not a microtask racing the same tick.
  //
  // F6 STALE-CLOSURE HAZARD (found + fixed this task, React only): calling
  // columnVirtualizerOptions() FRESH from inside the MutationObserver's callback would
  // re-derive `count`/`estimateSize` via columnCount() (virtualization.rzts's
  // visibleColCount(), which reads `$data.rows`). The MutationObserver is attached ONCE,
  // inside ensureColRtlWatch() at colVirtualizer CONSTRUCTION time ($onMount) — a closure
  // FROZEN to that render's scope on React, where `$data.rows` is a useState value.
  // $onMount's row-model seed (refreshRowModel()) resolves via an ASYNC setState, so AT THE
  // EXACT INSTANT colVirtualizer is constructed, `rows` may still be `[]` in THAT render's
  // closure — and unlike a `let`-hoisted ref (virtualizer, table, gridScrollEl — always read
  // via `.current`, always live no matter which render's closure holds the reference),
  // `$data.rows` is genuine React state: a plain local binding recreated fresh EVERY render,
  // so a function captured from an OLDER render reads that OLDER render's snapshot FOREVER,
  // no matter how many later renders populate it. Confirmed empirically: calling
  // columnVirtualizerOptions() from the frozen callback read `count` back as 0 (not 60),
  // collapsing getVirtualItems() to []. This is the exact class of bug `virtualItemKey`'s own
  // header comment already documents ("never a frozen mount-render $data.rows closure") — and
  // a MUTABLE-LET INDIRECTION (the `afterRowRemeasure` shape, 87-07) does NOT fix it here,
  // because the hazard lives INSIDE columnVirtualizerOptions()'s own dependency chain
  // ($data.rows), not in "which function identity gets called" — wrapping a stale call in
  // another layer of ref does not make an inner React-state read fresh.
  //
  // FIX: never call columnVirtualizerOptions() again from this callback at all. Read
  // `colVirtualizer.options` — virtual-core's OWN internal state, mutated in place on every
  // setOptions() call regardless of which render's closure triggered it (a REAL object
  // reference the SAME way `virtualizer`/`table` are, not React state) — and merge in ONLY
  // the corrected `isRtl`. `count`/`estimateSize`/etc. keep whatever value the LAST correct
  // setOptions() call gave them (from construction, or from remeasureColumnWindow()'s own
  // FRESH-per-render re-feed via the $watch-driven refreshRowModel cycle) — untouched,
  // because this dir-flip has nothing to do with row/column count. isColRtl() itself reads
  // only `gridScrollEl` (also a ref) and does a live DOM getComputedStyle read — no React
  // state involved, so it is never stale regardless of which render's closure calls it.
  colRtlObserver: any = null;

  colRtlObserverEl: any = null;

  // isColRtl(): getComputedStyle (not a raw `.getAttribute('dir')` read) so an ANCESTOR's `dir`
  // or a CSS `direction: rtl` rule is honored the same way the browser's own bidi layout honors
  // it, not merely a literal attribute on gridScrollEl itself.
  isColRtl = (): boolean => {
  if (!this.gridScrollEl || typeof getComputedStyle !== 'function') return false;
  return getComputedStyle(this.gridScrollEl).direction === 'rtl';
};

  // ensureColRtlWatch(): idempotent — a no-op once already attached to the CURRENT gridScrollEl
  // (a stable ref for the component's lifetime once mounted). Self-attaching from inside
  // columnVirtualizerOptions() means no new host-contract symbol is needed: listbox/combobox/
  // command-palette never call columnVirtualizerOptions() at all (colsWindowed() is permanently
  // false for them, D-20), so this code path — and the observer it creates — never exists there.
  ensureColRtlWatch = (): void => {
  if (!this.gridScrollEl || this.colRtlObserverEl === this.gridScrollEl || typeof MutationObserver !== 'function') return;
  if (this.colRtlObserver) this.colRtlObserver.disconnect();
  this.colRtlObserver = new MutationObserver(() => {
    if (this.colVirtualizer) this.colVirtualizer.setOptions({
      ...this.colVirtualizer.options,
      isRtl: this.isColRtl()
    });
  });
  this.colRtlObserver.observe(this.gridScrollEl, {
    attributes: true,
    attributeFilter: ['dir']
  });
  this.colRtlObserverEl = this.gridScrollEl;
};

  // teardownColRtlWatch(): exported so the DataTable host disconnects the observer alongside
  // colVirtualizerCleanup() in $onUnmount — mirrors virtual-core's own _didMount()/teardown
  // discipline for the ResizeObserver it manages internally. No-op if never attached.
  teardownColRtlWatch = (): void => {
  if (this.colRtlObserver) this.colRtlObserver.disconnect();
  this.colRtlObserver = null;
  this.colRtlObserverEl = null;
};

  columnVirtualizerOptions = (): any => {
  this.ensureColRtlWatch();
  return {
    count: this.columnCount(),
    getScrollElement: () => this.gridScrollEl,
    estimateSize: (i: any) => this.columnSize(i),
    horizontal: true,
    isRtl: this.isColRtl(),
    observeElementRect,
    observeElementOffset,
    scrollToFn: this.elementScroll,
    measureElement: this.measureElement,
    overscan: this.COL_OVERSCAN,
    onChange: () => {
      this._windowVer.value = this._windowVer.value + 1;
    }
  };
};

  // ══ Phase 87 87-07 (D-15/D-18) — content-driven auto-measure: the shared engine's FIRST
  // mutable top-level state. Hoisted to `useRef` PER-INSTANCE by the React emitter's
  // hoistModuleLet — the SAME mechanism already load-bearing for `table`, `virtualizer`,
  // `remeasurePending`, and `gridScrollEl` in the DataTable host (Task 1's confirmed
  // precedent), so two DataTable instances on one page never share an accumulator
  // (T-87-07-04). measuredRowTotal/measuredRowCount together give the running MEAN of every
  // row folded in so far; lastFedRowEstimate is the estimate value most recently pushed into
  // virtual-core (the hysteresis comparison baseline). ══
  measuredRowTotal = 0;

  measuredRowCount = 0;

  lastFedRowEstimate = 0;

  // foldedRowHeights: dedupe map (full-model row index -> its last-folded height) so a row
  // measured TWICE (e.g. scrolled back into view) UPDATES the running mean rather than being
  // added a second time (T-87-07-03) — a skewed mean produces a lying scrollbar, the exact
  // defect this feature exists to remove.
  foldedRowHeights: Record<number, number> = {};

  // ══ Gap-closure 87-10 — windowVerBumpPending / bumpWindowVer(): coalesce EVERY $data.windowVer
  // write behind a SINGLE microtask-deferred increment, regardless of how many callers request
  // one within the same synchronous JS task. ══
  //
  // ROOT CAUSE (framework-agnostic; the Solid-specific symptom this closes only EXPOSES it) —
  // confirmed by instrumenting the installed @tanstack/virtual-core@3.17.1 source directly
  // (dist/esm/index.js), not by reasoning abstractly: virtual-core's resizeItem() calls
  // `this.notify(false)` — synchronously invoking `virtualizerOptions().onChange` below — EVERY
  // TIME a measured row's real size differs from its cached one (`delta !== 0`), independent of
  // framework (dist/esm/index.js:836-874). remeasureWindow()'s CR-01 sweep
  // (packages/ui/data-table/src/virtualization.rzts) measures EVERY currently-rendered `<tr>` in
  // ONE for-loop BEFORE calling afterRowRemeasure() (refineRowEstimate() below) — so a single
  // synchronous JS task (e.g. the very first measurement pass, which transitions N never-before-
  // measured rows from the flat seed to their real heights) can fire onChange, and therefore an
  // UNCOALESCED `$data.windowVer = $data.windowVer + 1`, MANY times in a row — well BEFORE
  // refineRowEstimate()'s own fold-then-re-feed (which runs only AFTER that loop finishes) has
  // folded those same measurements into the running mean or re-fed the converged estimate into
  // virtual-core via setOptions(). A live trace of this exact sequence (instrumented resizeItem/
  // getMeasurements calls, DataTableColumnVirtualDemo, autoMeasure on) showed Vue batching 3
  // resizeItem calls before its ONE downstream re-render reads getMeasurements() — already
  // reflecting the fully-folded, re-fed state — versus Solid re-running its padTop()/padBottom()
  // effects SYNCHRONOUSLY and IMMEDIATELY on EVERY individual windowVer write (11 interleaved
  // resize-then-immediate-recompute pairs, each recompute happening mid-sweep, before
  // refineRowEstimate() had run even once). React/Vue/Svelte/Angular/Lit all batch their own
  // reactivity to at least a microtask boundary, so their downstream reads land AFTER the whole
  // synchronous burst (measurement sweep + fold + re-feed) completes — accidentally correct, not
  // correct by construction. Solid does not auto-batch a signal write made from outside a
  // Solid-owned event/effect context, so it is the one target where the mid-burst TORN read is
  // externally observable. Because `setOptions()` + `_willUpdate()` alone do NOT invalidate
  // virtual-core's own `getMeasurements()` memo (keyed on itemSizeCacheVersion /
  // getMeasurementOptions() — never on the estimateSize FUNCTION reference itself; confirmed from
  // the same installed source, dist/esm/index.js:585-587,624), Solid's LAST such mid-sweep
  // recompute is also the LAST time getMeasurements() is ever invoked for that sweep once no
  // further row happens to differ from its cache — so the DOM stays frozen on that stale,
  // pre-fold/pre-re-feed snapshot indefinitely, even though the accumulator itself has already
  // converged correctly (T-87-07's own confirmed finding).
  //
  // FIX: coalesce every requester of a windowVer bump — virtual-core's own onChange AND
  // refineRowEstimate()'s explicit re-feed bump — behind ONE microtask-deferred write, the SAME
  // idiom scheduleRemeasure() already uses in virtualization.rzts. This makes the render happen
  // EXACTLY ONCE, strictly AFTER the entire synchronous burst (including refineRowEstimate()'s
  // fold + re-feed) on EVERY target, by construction rather than by incidental host-framework
  // batching. Scoped to the ROW axis only: colVirtualizer never calls resizeItem() at all (D-06 —
  // column widths come from table-core's getSize() oracle, never measured from the DOM), so
  // columnVirtualizerOptions()'s onChange cannot hit this burst class and is left untouched.
  windowVerBumpPending = false;

  bumpWindowVer = (): void => {
  if (this.windowVerBumpPending) return;
  this.windowVerBumpPending = true;
  const flush = () => {
    this.windowVerBumpPending = false;
    this._windowVer.value = this._windowVer.value + 1;
  };
  // Mirrors scheduleRemeasure()'s own defensive queueMicrotask-with-setTimeout-fallback
  // (virtualization.rzts) for environments where queueMicrotask is unavailable.
  if (typeof queueMicrotask !== 'undefined') queueMicrotask(flush);else setTimeout(flush, 0);
};

  // ESTIMATE_REFEED_DELTA_PX (D-15): the hysteresis threshold gating a re-feed into
  // virtual-core. Without it, a mean nudging by a fraction of a pixel on every fold would
  // re-feed on every window commit — the T-87-07-01 DoS control, paired with virtual-core's
  // own measureElement/resizeItem idempotence (see refineRowEstimate() below).
  ESTIMATE_REFEED_DELTA_PX = 4;

  // estimateRowSize(i) (D-15/D-17): the estimateSize() resolver. MUST check !autoMeasureOn()
  // FIRST so the off path touches zero accumulator state and returns $props.estimateRowHeight
  // verbatim (D-17's byte-behavioral no-op). The zero-measurements case (first paint,
  // regardless of autoMeasure) still returns the seed — the very first render has nothing
  // measured yet either way (D-15).
  estimateRowSize = (i: number): number => {
  if (!this.autoMeasureOn()) return this.estimateRowHeight;
  if (this.measuredRowCount === 0) return this.estimateRowHeight;
  return Math.round(this.measuredRowTotal / this.measuredRowCount);
};

  // foldMeasuredRow(index, height): fold ONE measured row's height into the running-mean
  // accumulator, UPDATING (not double-adding) an already-folded index (T-87-07-03).
  foldMeasuredRow = (index: number, height: number): void => {
  const prev = this.foldedRowHeights[index];
  if (prev === height) return;
  if (prev == null) {
    this.measuredRowTotal = this.measuredRowTotal + height;
    this.measuredRowCount = this.measuredRowCount + 1;
  } else {
    this.measuredRowTotal = this.measuredRowTotal - prev + height;
  }
  this.foldedRowHeights[index] = height;
};

  // refineRowEstimate() (D-15/D-16, Phase 87 87-07): the shared engine's post-measurement
  // orchestration, called via the host's afterRowRemeasure hook (see the HOST CONTRACT note
  // above for why this is never called directly FROM virtualization.rzts). Folds every
  // CURRENTLY RENDERED row's REAL measurement (from virtual-core's own getMeasurements() —
  // never a DOM read), then hysteresis-gates a re-feed into virtual-core, reusing the EXACT
  // `virtualizer.scrollState` bail remeasureWindow() already applies (T-87-07-02) rather than
  // inventing a second gating mechanism, and finally (Task 3, D-16) anchor-corrects scrollTop
  // around the re-feed so the row under the user's eye does not visibly lurch. Entirely a
  // no-op when !autoMeasureOn() — the off path never folds a measurement, touches
  // lastFedRowEstimate, or adjusts scrollTop (D-17).
  refineRowEstimate = (): void => {
  if (!this.autoMeasureOn() || !this.virtualizer) return;
  const items = this.virtualizer.getVirtualItems();
  const measurements = this.virtualizer.getMeasurements();
  for (let i = 0; i < items.length; i++) {
    const idx = items[i].index;
    const m = measurements && measurements[idx];
    if (m) this.foldMeasuredRow(idx, m.size);
  }
  // T-87-07-02: never re-feed while a PROGRAMMATIC scroll is in flight — the exact bail
  // remeasureWindow() already applies (virtualizer.scrollState is non-null only during
  // scrollToIndex/scrollToOffset).
  if (this.virtualizer.scrollState) return;
  const est = this.estimateRowSize(0);
  if (Math.abs(est - this.lastFedRowEstimate) < this.ESTIMATE_REFEED_DELTA_PX) return;
  // D-16 anchor capture: the topmost rendered row's full-model index + its CURRENT offset,
  // taken from virtual-core's own measurements (never a getBoundingClientRect() layout read
  // — slower, and inconsistent with the measurements the spacer math already uses) — taken
  // BEFORE the re-feed so the correction below can compute exactly the delta the re-feed
  // itself introduces. Not restricted to scroll offset 0 (D-16 explicit): a table restored
  // mid-scroll, or whose content changes height after scrolling, must refine too.
  const anchorIndex = items.length ? items[0].index : -1;
  const anchorStart = items.length ? items[0].start : 0;
  this.virtualizer.setOptions(this.virtualizerOptions());
  this.virtualizer._willUpdate();
  this.lastFedRowEstimate = est;
  // D-16 anchor correction: read the SAME index's fresh measurement post-re-feed and adjust
  // scrollTop by the delta so the row under the user's eye stays visually put. Guarded by
  // the SAME path the re-feed itself is gated on (autoMeasureOn() && scrollState === null,
  // both already checked above), so it can never fight a programmatic scroll (T-87-07-02).
  if (anchorIndex >= 0 && this.gridScrollEl) {
    const freshMeasurements = this.virtualizer.getMeasurements();
    const fresh = freshMeasurements && freshMeasurements[anchorIndex];
    if (fresh) {
      const delta = fresh.start - anchorStart;
      if (delta !== 0) this.gridScrollEl.scrollTop = this.gridScrollEl.scrollTop + delta;
    }
  }
  // Explicit windowVer bump (87-07, Rule 1): virtual-core's own setOptions()+_willUpdate()
  // re-feed above does NOT itself invoke notify()/onChange (confirmed from the installed
  // source: _willUpdate() is a no-op once `scrollElement` is already set, dist/esm/
  // index.js:389-393), so a re-feed needs its own explicit trigger to make the spacer
  // re-derivation happen at all. Routed through bumpWindowVer() (87-10, see its own comment
  // above) rather than a raw `$data.windowVer = $data.windowVer + 1` — coalescing this bump
  // with any onChange-triggered ones already pending from the SAME synchronous sweep is what
  // makes the eventual render land strictly AFTER this fold + re-feed has fully landed, on
  // every target (the 87-10 fix for the confirmed Solid-specific rendering gap).
  this.bumpWindowVer();
  // D-19 (quick 260923-rrr): a re-feed changes every unmeasured row's size, but — unlike a
  // measurement — it does not go through virtual-core's onChange, so the host's post-commit
  // pass (which restores an at-the-end view the growth moved off) never ran for it. Schedule it.
  this.scheduleRemeasure();
};

  // The FULL virtualizer options. virtual-core's setOptions REPLACES options with
  // `{ ...defaults, ...opts }` (it does NOT merge with prior options — verified in the 3.17.1
  // source), so the re-feed MUST pass the complete set, exactly like every TanStack adapter.
  // Returned `any` (the currentState() precedent) so the strict bundled-leaf tsc does not choke
  // on virtual-core's generic option inference. onChange's windowVer write is routed through
  // bumpWindowVer() (87-10) rather than a raw `$data.x = $data.x + 1` — resizeItem() can call
  // this onChange MANY times in a single synchronous sweep (once per row whose real measured
  // size differs from its cache, e.g. every never-before-measured row in the FIRST window),
  // and coalescing those into one microtask-deferred write is what keeps every target's render
  // landing strictly AFTER the whole sweep (see bumpWindowVer()'s own comment for the confirmed
  // Solid-specific rendering gap this closes). The React emitter still lowers the underlying
  // `$data.windowVer = $data.windowVer + 1` to functional setState — correct even deferred to a
  // microtask, exactly as it was correct from a mount closure before.
  virtualizerOptions = (): any => ({
  count: this.windowSource().length,
  getScrollElement: () => this.gridScrollEl,
  estimateSize: (i: any) => this.estimateRowSize(i),
  observeElementRect,
  observeElementOffset,
  scrollToFn: this.elementScroll,
  measureElement: this.measureElement,
  overscan: 8,
  getItemKey: this.virtualItemKey,
  onChange: () => {
    this.bumpWindowVer();
    // CR-01: re-observe the freshly-committed window so RECYCLED rows get measured.
    // virtual-core only observe()s a node you explicitly hand to measureElement (it does
    // NOT auto-discover rendered rows — measureElement is the SOLE caller of
    // observer.observe, virtual-core@3.17.1 dist/esm/index.js:794-817). Rows that recycle
    // into view on scroll are brand-new DOM nodes; without re-sweeping they keep the
    // estimateRowHeight seed forever and the spacer math drifts (req-2). Deferred one frame
    // so the new <tr> set is in the DOM before we measure. Safe from an infinite
    // measure→onChange→measure loop: measureElement is idempotent on an already-observed
    // node (the `prevNode !== node` guard), and resizeItem only re-fires onChange when the
    // measured height actually DIFFERS from the cached one (delta !== 0) — an unchanged
    // re-measure is a no-op.
    this.scheduleRemeasure();
  }
});

  // pinMeasurement(pin): the D-05 pin-hook read, RE-TYPED at the windowing layer so the
  // shared math is strict-clean across every host. The host-provided pinnedMeasurement() has
  // two shapes: the DataTable host returns a real virtual-core measurement; the listbox/combobox
  // no-op host returns bare `null` (inferred `(pin) => null`). Calling it directly makes
  // `const pm = pinnedMeasurement(pin)` flow-narrow to `null`, so the downstream `pm && pm.start`
  // guard collapses the object branch to `never` (TS2339, Class 3). Reading the hook through this
  // thin wrapper with an EXPLICIT return type (a return-type annotation is NOT flow-narrowed)
  // gives the measurement a real object-or-null shape, so `pm && pm.start` keeps the object branch.
  // Typing-only: the runtime value (a measurement or null) is unchanged.
  pinMeasurement = (pin: number): {
  start: number;
  size: number;
  index: number;
  end: number;
} | null => this.pinnedMeasurement(pin);

  // windowedRows(): the rendered slice. Off / pre-mount → the full $data.rows mapped to
  // { vi:null, row } (the r-else path never calls this, but the guard keeps it total). On → read
  // $data.windowVer to SUBSCRIBE (the rowIndexOf tick discipline) then map each VirtualItem to its
  // full-model row. NB the local is `rowList` (NOT `rows` — React lowers $data.rows to a bare
  // `rows` binding → TS2448 self-shadow, line ~1149 lesson).
  windowedRows = () => {
  // SUBSCRIBE FIRST (fine-grained targets): touch the reactive windowVer at the TOP — BEFORE any
  // early return — so Solid's <For>/Svelte's {#each} accessor subscribes to it on its FIRST eval,
  // which happens at initial render while `virtualizer` is still null (it is built in $onMount,
  // after the first render). `virtualizer` is a non-reactive `let`, so if the windowVer read sat
  // BELOW the `!virtualizer` guard the accessor would early-return [] without ever reading the
  // signal → it would NEVER re-run when onChange later bumps windowVer, and the window would stay
  // blank forever (the Solid/Svelte fine-grained bug). Coarse targets re-render wholesale so the
  // placement is a no-op for them. The post-construction windowVer bump in $onMount fires the
  // first re-run that picks up the now-non-null virtualizer.
  // ALSO subscribe to editVer here so the slice re-derives when an editor opens/closes (the
  // pin/unpin transition), mirroring the probe's windowVer bump on pin (Solid/Svelte fine-grained).
  void this._windowVer.value;
  void this._editVer.value;
  if (!this.virtualizer) {
    // Rows OFF (Phase 87 D-04: this now includes the colsWindowed()-only path, since the
    // wrapper template is entered whenever isWindowed(), not just rowsWindowed() — the row
    // virtualizer is never constructed when only the column axis is windowed, D-04) → the FULL
    // set, with a SYNTHETIC `vi.index` set to each row's array position (matching rowIndexOf's
    // own `$data.rows.indexOf(row)` semantics exactly, since $data.rows IS windowSource()'s
    // output here). Every windowed body binding reads wr.vi.index (data-row, aria-rowindex,
    // colIndexOf, isEditing, the fill handle) — a bare `null` there is a hard crash the moment
    // this branch is reached with the wrapper mounted, which colsWindowed()-only now does.
    // Row-virtual ON but the virtualizer is not yet constructed (pre-$onMount first paint) →
    // render NOTHING so the template never dereferences a not-yet-real `vi`; the rows appear on
    // the first onChange after _didMount.
    if (!this.rowsWindowed()) {
      const rowList = this._rows.value || [];
      return rowList.map((r: any, i: any) => ({
        vi: {
          index: i
        },
        row: r
      }));
    }
    return [];
  }
  const items = this.virtualizer.getVirtualItems();
  const rowList = this._rows.value || [];
  // WR-01: drop any virtual item whose index outruns the current full-model rows (a brief
  // shrink window where the virtualizer count is stale relative to $data.rows on the async
  // onChange→windowVer path). The template keys on wr.row.id, so a row:undefined entry would
  // throw "Cannot read properties of undefined"; filter it here so the template never sees it.
  const out = items.map((vi: any) => ({
    vi,
    row: rowList[vi.index]
  })).filter((wr: any) => wr.row);
  // ── D-02 pin-row union (req-9): if an editor is open on a row that is NOT in the current
  // window, UNION it into the slice (keyed on row.id so Lit repeat / Solid For never recycle it
  // into another full-model row), LEADING the slice when it sits above the window and TRAILING
  // it when below — so DOM order matches visual/aria order. The spacer subtraction (padTop/
  // padBottom) keeps the total exactly getTotalSize(). This is the 51-01-proven mechanism wired
  // into the real windowing.
  const pin = this.pinnedEditIndex();
  if (pin >= 0 && rowList[pin]) {
    let inWindow = false;
    for (let i = 0; i < items.length; i++) {
      if (items[i].index === pin) {
        inWindow = true;
        break;
      }
    }
    if (!inWindow) {
      const pm = this.pinMeasurement(pin);
      const firstStart = items.length ? items[0].start : 0;
      const above = pm ? pm.start < firstStart : pin < (items.length ? items[0].index : pin);
      const pinnedEntry = {
        vi: pm != null ? pm : {
          index: pin
        },
        row: rowList[pin],
        pinned: true
      };
      if (above) out.unshift(pinnedEntry);else out.push(pinnedEntry);
    }
  }
  return out;
};

  // Spacer-<tr> heights (D-03): the leading spacer occupies items[0].start; the trailing spacer
  // the gap between the last rendered item's end and getTotalSize(). Both windowVer-gated reads
  // (the `$data.windowVer` touch re-derives them as the window/measurements change). 0 when off.
  padTop = () => {
  // SUBSCRIBE FIRST (the windowedRows() discipline): touch windowVer + editVer at the TOP so the
  // spacer-<td> :style binding subscribes on the fine-grained targets before the early return,
  // and re-derives on the pin/unpin transition (the D-02 spacer subtraction below).
  void this._windowVer.value;
  void this._editVer.value;
  if (!this.rowsWindowed() || !this.virtualizer) return 0;
  const items = this.virtualizer.getVirtualItems();
  let pad = items.length ? items[0].start : 0;
  // D-02 spacer subtraction: when the pinned editing row sits ABOVE the window it is rendered
  // in-flow as the slice's LEADING <tr> (its measured height is now a real <tr>), so subtract
  // that height from the leading spacer to keep padTop + Σ rendered <tr> + padBottom = total.
  const pin = this.pinnedEditIndex();
  if (pin >= 0) {
    const pm = this.pinMeasurement(pin);
    const inWindow = this.pmIndexInWindow(items, pin);
    if (pm && !inWindow && pm.start < pad) pad = pad - pm.size;
  }
  return pad < 0 ? 0 : pad;
};

  padBottom = () => {
  // subscribe-first, see windowedRows() (IN-04): touch windowVer + editVer before the early
  // return so the fine-grained spacer :style binding subscribes on its first eval + re-derives
  // on pin/unpin.
  void this._windowVer.value;
  void this._editVer.value;
  if (!this.rowsWindowed() || !this.virtualizer) return 0;
  const items = this.virtualizer.getVirtualItems();
  if (!items.length) return 0;
  let pad = this.virtualizer.getTotalSize() - items[items.length - 1].end;
  // D-02 spacer subtraction: when the pinned editing row sits BELOW the window it is rendered
  // in-flow as the slice's TRAILING <tr>, so subtract its height from the trailing spacer.
  const pin = this.pinnedEditIndex();
  if (pin >= 0) {
    const pm = this.pinMeasurement(pin);
    const inWindow = this.pmIndexInWindow(items, pin);
    // WR-01: decide "below the window" by INDEX, not by start-OFFSET. On variable-height rows
    // measurement drift can leave pm.start at-or-past items[0].start while the pinned row's
    // index is actually ABOVE the window, mis-subtracting its height from the trailing spacer.
    // The pinned full-model index vs the last rendered item's index is drift-proof. Fall back to
    // the offset comparison only if the measurement lacks an index (defensive).
    const lastItemIdx = items[items.length - 1].index;
    const below = pm && pm.index != null ? pm.index > lastItemIdx : pm && pm.start >= items[0].start;
    if (pm && !inWindow && below) {
      // below the window → it trailed the slice; subtract its height from the trailing spacer.
      if (pm.end > items[items.length - 1].end) pad = pad - pm.size;
    }
  }
  return pad < 0 ? 0 : pad;
};

  // pmIndexInWindow: is full-model index `idx` present in the rendered virtual window?
  pmIndexInWindow = (items: any, idx: any) => {
  for (let i = 0; i < items.length; i++) if (items[i].index === idx) return true;
  return false;
};

  // rowIsOutsideWindow(r): is the full-model row index r absent from the currently rendered
  // window? Used by the scroll-then-focus seam (req-5 — scroll a far row in before focusing).
  rowIsOutsideWindow = (r: any) => {
  if (!this.rowsWindowed() || !this.virtualizer) return false;
  const items = this.virtualizer.getVirtualItems();
  for (const it of items as any) if (it.index === r) return false;
  return true;
};

  // ══ Phase 87 87-04 — the column-axis analogs of windowedRows()/padTop()/padBottom()/
  // rowIsOutsideWindow() above. The column axis has no "row-shaped" identity to carry alongside
  // a VirtualItem (a column is not a full-model object the way a row is), so windowedColIndices()
  // returns bare ABSOLUTE leaf-column indices; the template resolves each index back to a header/
  // cell through the host's own header-group / visibleCellsFor lookups (D-08/D-09). ══
  // windowedColIndices(): the ordered array of ABSOLUTE leaf-column indices to render.
  windowedColIndices = () => {
  // SUBSCRIBE FIRST (the windowedRows() discipline): colVirtualizer is a non-reactive `let`,
  // null at first render, so a $data.windowVer read placed BELOW the guards below would mean
  // Solid's <For> / Svelte's {#each} accessors never subscribe — the column window would stay
  // blank forever on exactly those two targets. Also subscribe to editVer (mirrors the row
  // axis's pin/unpin re-derive — the D-10 forced-column union lands on top of this in 87-05).
  void this._windowVer.value;
  void this._editVer.value;
  if (!this.colsWindowed()) {
    // Columns OFF (or rows-only windowed) → every absolute index, the degrade-to-full-set
    // path that keeps the caller (windowedCells / the header loop) axis-agnostic.
    const n = this.columnCount();
    const out = [];
    for (let i = 0; i < n; i++) out.push(i);
    return out;
  }
  // Columns windowed but the column virtualizer is not yet constructed (pre-$onMount first
  // paint) → render NOTHING, matching windowedRows()'s pre-mount behavior.
  if (!this.colVirtualizer) return [];
  const items = this.colVirtualizer.getVirtualItems();
  const idx = items.map((it: any) => it.index);
  // D-10 forced-column union (host hook — empty array until 87-05 gives it a real body):
  // dedupe-then-append any forced index not already in the virtualized window.
  const forced = this.forcedColumns();
  for (let i = 0; i < forced.length; i++) {
    if (idx.indexOf(forced[i]) === -1) idx.push(forced[i]);
  }
  // Sorted ascending: the body <td> sequence and the header <th> sequence both follow visual
  // left-to-right order, and the virtual items + forced union are not guaranteed sorted.
  idx.sort((a: any, b: any) => a - b);
  return idx;
};

  // colPadLeft() / colPadRight() (D-06): the horizontal spacer <td>/<th> widths — the leading
  // spacer occupies items[0].start, the trailing spacer the gap between the last rendered
  // item's end and getTotalSize(). Mirrors padTop()/padBottom() exactly, INCLUDING the D-02-style
  // pin subtraction (87-05): forcedColumns() can return MULTIPLE forced indices (pinned + active +
  // editing, not just one pin), so each forced index outside the virtual window is checked
  // individually. A forced column rendered outside the window contributes its OWN real width to
  // the row (via its <th>/<td>'s own inline width under table-layout:fixed), so that width must
  // come OUT of the spacer or the row's total overshoots getTotalSize() and the horizontal
  // scrollbar lengthens on every such scroll. WR-01: decide before/after the window by comparing
  // the forced INDEX against the window's first/last item INDEX, never by start-OFFSET —
  // measurement drift makes the offset comparison wrong for the variable-width case (mirrors
  // padBottom()'s existing WR-01 discipline). A forced column's width is columnSize(i) (the
  // table-core size oracle, D-06's authoritative source), never a DOM measurement.
  colPadLeft = () => {
  void this._windowVer.value;
  void this._editVer.value;
  if (!this.colsWindowed() || !this.colVirtualizer) return 0;
  const items = this.colVirtualizer.getVirtualItems();
  let pad = items.length ? items[0].start : 0;
  if (items.length) {
    const firstIdx = items[0].index;
    const forced = this.forcedColumns();
    for (let i = 0; i < forced.length; i++) {
      if (forced[i] < firstIdx) pad = pad - this.columnSize(forced[i]);
    }
  }
  return pad < 0 ? 0 : pad;
};

  colPadRight = () => {
  void this._windowVer.value;
  void this._editVer.value;
  if (!this.colsWindowed() || !this.colVirtualizer) return 0;
  const items = this.colVirtualizer.getVirtualItems();
  if (!items.length) return 0;
  let pad = this.colVirtualizer.getTotalSize() - items[items.length - 1].end;
  const lastIdx = items[items.length - 1].index;
  const forced = this.forcedColumns();
  for (let i = 0; i < forced.length; i++) {
    if (forced[i] > lastIdx) pad = pad - this.columnSize(forced[i]);
  }
  return pad < 0 ? 0 : pad;
};

  // colIsOutsideWindow(c): is the absolute leaf-column index c absent from the currently
  // rendered column window? The column-axis analog of rowIsOutsideWindow(r) (D-12's
  // scroll-then-focus seam, wired starting 87-06). Gated on colsWindowed() (never a bare prop
  // truthiness read — the 87-02 prohibition gate).
  colIsOutsideWindow = (c: any) => {
  if (!this.colsWindowed() || !this.colVirtualizer) return false;
  const items = this.colVirtualizer.getVirtualItems();
  for (const it of items as any) if (it.index === c) return false;
  return true;
};

  // afterRowRemeasure (Phase 87 87-07, D-15): a mutable-`let` indirection so
  // virtualization.rzts's remeasureWindow() (a relative-partial CONST, textually EARLIER
  // than windowing.rzts in the merged per-target output) can trigger the shared engine's
  // post-measurement fold + hysteresis re-feed (refineRowEstimate(), windowing.rzts) without
  // calling a bare-specifier-partial CONST directly — the exact forward-reference TDZ class
  // remeasureColumnWindow()'s own comment below documents for columnVirtualizerOptions(). A
  // mutable `let` hoists to `useRef` on React and never enters a useCallback's dependency
  // array, sidestepping the hazard there.
  //
  // DECLARED HERE — a plain top-level statement placed AFTER both import lines above, NOT
  // grouped with the other windowing `let`s near the top of this file, and NOT deferred into
  // $onMount. Two Rule-1 bugs were found and fixed in this exact spot this task, both via the
  // VR suite:
  //   (a) A top-level `let X = refineRowEstimate` placed BEFORE the import statements (where
  //       the other windowing `let`s live) reads a windowing.rzts symbol at its OWN
  //       declaration's evaluation time. React's own emitter re-groups DataTable.rozie's
  //       entire top-level script AFTER both inlined partials regardless of source position,
  //       so it tolerated that placement — but Vue/Svelte/Solid/Angular/Lit splice each
  //       partial's content at its IMPORT STATEMENT's source position, so a `let` positioned
  //       BEFORE the import genuinely executes before `refineRowEstimate` exists:
  //       `ReferenceError: Cannot access 'refineRowEstimate' before initialization`. Moving the
  //       declaration to AFTER the windowing.rzts import fixes every non-React target — the
  //       splice has already run by this point in the source.
  //   (b) Deferring the assignment into $onMount instead (`afterRowRemeasure = refineRowEstimate`
  //       inside the mount body, mirroring `refreshRowModel`) fixed (a) but broke REACT: it
  //       triggered the react emitter's mount-referenced-helper stable-ref synthesis for
  //       `refineRowEstimate` (a NEW code path for a plain script helper, not the `$computed`
  //       case that mechanism was built for), producing a genuine
  //       `ReferenceError: Cannot access '...' before initialization` in the component's
  //       render body. Reverted; the emitter path itself is out of this plan's scope.
  // This placement (top-level, immediately after the windowing.rzts import) is therefore the
  // ONE spot that is simultaneously safe for React (unaffected by source position) and every
  // other target (past the import-position splice).
  afterRowRemeasure = this.refineRowEstimate;

  // ── Sort/filter live-announcement (#14) ─────────────────────────────────────────────
  // A polite aria-live announcement whenever the consumer changes sorting or filtering, so a
  // screen-reader user hears that the rows were reordered / narrowed (which is otherwise silent).
  // announceState holds the last-seen references so the lazy watch below can tell WHICH slice
  // changed (sort vs filter) and pick the message. It is a top-level mutable const → stabilized
  // once per instance on all six targets (React useMemo-wraps a mutable instance; the others run
  // setup once), so it PERSISTS across renders — unlike a top-level `let`, which React resets per
  // render. Seeded from the initial state in $onMount so the first (post-mount) change compares
  // against the true starting values, not a null sentinel.
  // Typed as `unknown` members: these hold opaque last-seen references compared only by
  // identity (!==) below, never read in a typed context — the annotation keeps the null seed
  // from narrowing the members to `null` (which would reject the real reassignments under
  // strictNullChecks in the emitted leaves).
  announceState: {
  sorting: unknown;
  columnFilters: unknown;
  globalFilter: unknown;
} = {
  sorting: null,
  columnFilters: null,
  globalFilter: null
};

  // Effective (controlled-or-uncontrolled) reads of the sort/filter slices: the bound prop when
  // the consumer bound the matching r-model, else the uncontrolled $data default (mirrors currentState()).
  effectiveSorting = () => this.sorting != null ? this.sorting : this._sortingDefault.value;

  effectiveColumnFilters = () => this.columnFilters != null ? this.columnFilters : this._columnFiltersDefault.value;

  effectiveGlobalFilter = () => this.globalFilter != null ? this.globalFilter : this._globalFilterDefault.value;

  // Build the polite message for a sort/filter change and advance announceState. Sort takes
  // precedence when the sorting reference changed; otherwise a filter changed → the post-filter
  // result count (the FILTERED total via totalRowCount(), NOT the page slice). Returns '' when
  // neither actually changed (a no-op watch tick — do not re-announce).
  buildSortFilterAnnounce = () => {
  const nextSorting = this.effectiveSorting();
  const nextColumnFilters = this.effectiveColumnFilters();
  const nextGlobalFilter = this.effectiveGlobalFilter();
  // S-7: structural, so an inline literal with the same contents is not a change.
  const sortChanged = !sliceEqual(nextSorting, this.announceState.sorting);
  const filterChanged = !sliceEqual(nextColumnFilters, this.announceState.columnFilters) || !sliceEqual(nextGlobalFilter, this.announceState.globalFilter);
  this.announceState.sorting = nextSorting;
  this.announceState.columnFilters = nextColumnFilters;
  this.announceState.globalFilter = nextGlobalFilter;
  if (sortChanged) {
    const active = nextSorting && nextSorting.length ? nextSorting[0] : null;
    if (!active) return this.labelsFor().sortCleared;
    const rawLabel = this.headerLabel(active.id);
    const label = typeof rawLabel === 'string' && rawLabel ? rawLabel : active.id;
    return this.labelsFor().sorted(label, !!active.desc);
  }
  if (filterChanged) {
    return this.labelsFor().filterResults(this.totalRowCount());
  }
  return '';
};

  // The table-core `getRowId` option (quick 260925-rew). Without it table-core keys
  // rowSelection / expanded by position, so a row inserted above a selected one moves the
  // selection onto another row. The prop is captured into a local so the null check narrows
  // inside the arrow (TS2721 on the Vue leaf otherwise), and String() because table-core
  // compares ids as strings.
  rowIdOption = () => {
  const f = this.getRowId;
  // A lazy placeholder has no consumer row to ask — key it by its index (see feedData()).
  // Prefix shared with migratePlaceholderSizeCache() (virtualization.rzts) — see its own comment.
  return f ? (originalRow: any, index: any, parent: any) => this.isLazyPlaceholder(originalRow) ? this.LAZY_PLACEHOLDER_ROW_ID_PREFIX + originalRow.index : String(f(originalRow, index, parent)) : undefined;
};

  // table-core `enableRowSelection`: off for selectionMode 'none'; with lazy rows a placeholder
  // (a row not loaded yet) is never selectable, so select-all takes the loaded rows only.
  rowSelectionOption = () => {
  if (this.selectionMode === 'none') return false;
  return this.lazyRowsActive() ? (row: any) => !this.rowIsLazyPlaceholder(row) : true;
};

  // Funnel a pagination write the table makes on its own (reFeed's page reset). writePagination is echo-guarded by `programmatic`: a re-feed that runs
  // synchronously INSIDE another slice's funnel (a header filter input on the fine-grained
  // targets) would have it silently dropped, so defer it to a microtask then.
  writePaginationSoon = (next: any) => {
  if (!this.programmatic) {
    this.writePagination(next);
    return;
  }
  const run = () => this.writePagination(next);
  if (typeof queueMicrotask !== 'undefined') queueMicrotask(run);else Promise.resolve().then(run);
};

  // D-17: keep the first selected row when the mode switches to 'single'. Through the funnel (the
  // two-way model + selection-change); deferred like writePaginationSoon when a funnel is running.
  // Returns the pruned selection (or null when nothing was pruned), so the re-feed that saw the
  // switch feeds it to table-core at once: on Svelte, Solid and Lit the funnel's own write does not
  // re-run that re-feed, and the checkboxes kept showing every row selected.
  pruneSelectionToOne = (sel: any) => {
  const keys = Object.keys(sel || {}).filter((k: any) => !!sel[k]);
  if (keys.length < 2) return null;
  const next = {
    [keys[0]]: true
  };
  if (!this.programmatic) {
    this.writeRowSelection(next);
    return next;
  }
  const run = () => this.writeRowSelection(next);
  if (typeof queueMicrotask !== 'undefined') queueMicrotask(run);else Promise.resolve().then(run);
  return next;
};

  // Push fresh options into table-core + re-pull the row model. Extracted so BOTH the
  // re-feed $watch (above) and the Lit data-change $onUpdate (below) call it.
  reFeed = () => {
  if (!this.table) return;
  // NOTE: the external-swap history reset does NOT live here. reFeed() fires on EVERY watched
  // change — including our OWN synchronous internal `$data.dataDefault` write — so a clear keyed
  // on a `currentData()` read here would (on fine-grained targets) fire mid-round-trip against a
  // TRANSIENTLY-STALE `$props.data` and wrongly wipe a just-recorded edit's history. The reset is
  // keyed on the `$props.data` REFERENCE actually changing instead — see the $onUpdate backstop
  // below (`maybeClearHistoryOnExternalSwap`), which runs on all six targets.
  //
  // Held view: decide whether the hold applies (it falls back to live behaviour under
  // grouping, `manual`, and tree data), and re-derive on a sort/filter change. Fresh locals
  // only — the state object is read once here and passed to setOptions below.
  // S-5: a consumer write to `expanded` (a structural change of the prop) counts as a touch, like
  // a table-originated toggle does in writeExpanded. Before currentState(), which reads the latch.
  if (this.expanded != null && !sliceEqual(this.expanded, this.lastPropsExpanded)) this.expandedTouched = true;
  this.lastPropsExpanded = this.expanded;
  const st0 = this.currentState();
  this.syncHoldActive(st0);
  let st = st0;
  // D-17: switching selectionMode to 'single' keeps at most one selected row.
  const selMode = this.selectionMode;
  if (selMode !== this.lastSelectionMode) {
    this.lastSelectionMode = selMode;
    const pruned = selMode === 'single' ? this.pruneSelectionToOne(st0.rowSelection) : null;
    if (pruned) st = {
      ...st,
      rowSelection: pruned
    };
  }
  // Page reset (table-core's auto reset no longer turns the page — see installPageResetGuard): a sort / filter / grouping change
  // returns to page 1. The first page is fed to table-core in THIS re-feed (a fresh state
  // object), so the re-derive — and the active-cell follow, which resolves against the current
  // page — already sees page 1; writePagination (after the refresh, below) carries it to the
  // consumer's pagination model. Skipped when already on page 1 (no spurious page-change) and
  // under `manual` (table-core never auto-reset there either).
  let pageReset: {
    pageIndex: number;
    pageSize: number;
  } | null = null;
  // S-7: "changed" is structural (sliceEqual) for grouping, sorting, columnFilters and globalFilter:
  // an inline literal with the same contents on every parent render is not a change.
  const groupingChanged = !sliceEqual(st0.grouping, this.lastPageGrouping);
  this.lastPageGrouping = st0.grouping;
  const pageMovedToo = !samePagination(st0.pagination, this.lastFedPagination);
  // A column's sort / filter / aggregation rule that the view uses changed: a view change like
  // a sort or filter change (see rulesChanged). The stages themselves re-run through the column
  // signature below, whether or not the rule is in use.
  const ruleChanged = this.rulesChanged(st0);
  const viewChanged = ruleChanged || !sliceEqual(st0.sorting, this.lastHoldSorting) || !sliceEqual(st0.columnFilters, this.lastHoldColumnFilters) || !sliceEqual(st0.globalFilter, this.lastHoldGlobalFilter);
  if (viewChanged) {
    this.lastHoldSorting = st0.sorting;
    this.lastHoldColumnFilters = st0.columnFilters;
    this.lastHoldGlobalFilter = st0.globalFilter;
    this.holdCtrl.release();
    this.pendingViewChange = true;
  }
  // S-7: not when the page changed in the same update — the consumer set both (restoring a saved
  // view, or a sort handler that turns the page), and the page they set wins.
  if ((viewChanged || groupingChanged) && !pageMovedToo && this.manual !== true && st0.pagination && st0.pagination.pageIndex !== 0) {
    pageReset = {
      pageIndex: 0,
      pageSize: st0.pagination.pageSize
    };
    st = {
      ...st,
      pagination: pageReset
    };
  }
  this.lastFedPagination = st.pagination;
  this.paginationWritePending = false;
  // The column set changed (a <Column> registered, a `columns` entry was added, a column became
  // sortable/filterable): table-core's sort, filter AND grouping stages do not key on column
  // defs, so a sort, filter or grouping that referenced a column which did not exist yet stays
  // skipped (an initial `sorting` was ignored, and an initial `grouping` rendered no group rows,
  // on React/Solid/Lit). Feed shallow copies of all three arrays — the same memo invalidation
  // refreshView() uses — so they re-run against the new columns. The grouping copy is needed on
  // its own: with no filters the filter stage hands back its input model unchanged, so
  // re-running it does not invalidate the grouping stage downstream. Not a view change: the
  // hold (if any) is kept and the page is not reset (groupingChanged above reads st0, not st).
  const cols = this.tableColumns();
  const colSig = this.columnSetSignature(cols);
  if (colSig !== this.lastColumnSig) {
    this.lastColumnSig = colSig;
    st = {
      ...st,
      sorting: [...(st.sorting || [])],
      columnFilters: [...(st.columnFilters || [])],
      grouping: [...(st.grouping || [])]
    };
  }
  // A column kept its id but changed `field`: feed a shallow copy of the data so table-core
  // rebuilds its rows (dropping their per-column value caches) and every stage downstream
  // re-runs against the new values. The next re-feed passes the original array again (one
  // extra rebuild, only after a field change).
  const fieldChanged = this.accessorChanged(cols);
  // An external swap releases the hold BEFORE this re-feed's refresh, so the one
  // view-state-change it emits is already the re-derived state (never a stale held count
  // measured against the new dataset). Only the hold is touched here — the history clear and
  // the lastPropsData bookkeeping stay in maybeClearHistoryOnExternalSwap (keyed on the
  // `$props.data` reference; see its comment). isExternalSwap() is read-only and compares
  // against that same lastPropsData, so a transiently-stale `$props.data` (the reference
  // already recorded) never reads as a swap.
  if (this.holdCtrl.isHolding() && this.isExternalSwap()) this.holdCtrl.release();
  // An external swap is a reset, not one of our writes: drop a write flag the echo never
  // consumed (one-way `data`, no r-model), so the swap keeps the D-05 clamp fallback.
  if (this.pendingWrite && this.isExternalSwap()) {
    this.pendingWrite = false;
    this.unstampedEcho = true;
  }
  const liveNow = this.currentData() || [];
  if (liveNow !== this.liveDataSeen) {
    this.liveDataSeen = liveNow;
    this.liveData = liveNow;
  }
  this.table.setOptions((prev: any) => ({
    ...prev,
    data: fieldChanged ? this.feedData().slice() : this.feedData(),
    columns: cols,
    state: st,
    enableRowSelection: this.rowSelectionOption(),
    enableMultiRowSelection: this.selectionMode === 'multiple',
    // Re-pass the server-side page-count sources (#2) so a RUNTIME rowCount/pageCount change
    // takes effect: setOptions REPLACES via `...prev`, which holds the value captured at
    // constructTable time, so an omitted key would freeze the mount-time count. The re-feed
    // $watch keys on both props below.
    rowCount: this.rowCount ?? undefined,
    pageCount: this.pageCount ?? undefined,
    // D-18: re-pass `manual` so a runtime toggle reaches the row models (the watch keys on it).
    manualPagination: this.manual === true,
    manualFiltering: this.manual === true,
    manualSorting: this.manual === true,
    // Re-pass the expand accessors + callback (setOptions REPLACES via `...prev`; on React the
    // onExpandedChange callback must re-capture fresh currentState each cycle, F6). The row
    // models themselves live in the instance's feature set (buildTableFeatures), not here.
    getSubRows: (this.getSubRows || undefined) as any,
    // Row identity (quick 260925-rew) — see rowIdOption(). Re-passed on re-feed like the
    // other row-model fns.
    getRowId: this.rowIdOption(),
    getRowCanExpand: this.expandable === true && this.getSubRows == null ? (row: any) => !this.rowIsLazyPlaceholder(row) : undefined,
    onExpandedChange: this.onExpandedChangeCb,
    // Grouping auto-expand (phase 50 req-4): table-core's autoResetExpanded defaults TRUE, so a
    // POST-MOUNT setGrouping (the consumer #groupBar / applyGrouping verb) auto-fires
    // onExpandedChange({}) to reset the expanded set. That spurious reset funnels through
    // writeExpanded and would LATCH expandedTouched=true — defeating the grouping auto-expand
    // default (currentState().expanded would fall back to {} → nested group subtrees collapsed).
    // Disabling it makes post-mount grouping behave like initial grouping (subtrees auto-expanded
    // until the FIRST real user toggle). Inert for the plain/expand-only table (no grouping/sort/
    // filter mutation triggers an auto-reset there); explicit expandAll/collapseAll/toggle verbs
    // are unaffected (they fire regardless of this flag).
    autoResetExpanded: false,
    // Re-pass the grouping callback (on React onGroupingChange must re-capture fresh
    // currentState each cycle, F6).
    onGroupingChange: this.onGroupingChangeCb,
    // Re-pass the per-slice callbacks so React captures fresh currentState each cycle
    // (table-core keeps the prior callbacks otherwise → mount-time stale closure, F6).
    onSortingChange: this.onSortingChangeCb,
    onGlobalFilterChange: this.onGlobalFilterChangeCb,
    onColumnFiltersChange: this.onColumnFiltersChangeCb,
    onPaginationChange: this.onPaginationChangeCb,
    onRowSelectionChange: this.onRowSelectionChangeCb,
    onColumnVisibilityChange: this.onColumnVisibilityChangeCb,
    onColumnSizingChange: this.onColumnSizingChangeCb,
    onColumnOrderChange: this.onColumnOrderChangeCb,
    onColumnPinningChange: this.onColumnPinningChangeCb,
    onColumnResizingChange: this.onColumnSizingInfoChangeCb
  }));
  if (this.refreshRowModel) this.refreshRowModel();
  if (pageReset) this.writePaginationSoon(pageReset);
};

  // LIT (+ any fine-grained target whose effect-tracked watch does NOT observe the plain
  // `data` PROPERTY): the re-feed $watch reads `(this.data||[]).length` inside a
  // preact-signals effect, but `data` is a Lit @property (not a signal) so the effect
  // never re-runs when the consumer pushes new rows post-mount (the sticky demo seeds 20
  // rows in its own $onMount AFTER the child mounted empty → the body stayed at 0). The
  // slice models DO re-pull (their $data.<slice>Default signals are effect-tracked), so
  // only a raw `data` reference/length change slips through. $onUpdate (Lit updated())
  // fires on ANY property change incl `data`; guard with a stored last-seen data ref +
  // length so it re-feeds ONLY on a real data change (no churn). On the coarse-render
  // targets the watch already covers it; this is a cheap idempotent backstop.
  // External-swap history reset (grid-wide undo/redo, 260709-8ct; #8 fix). Keyed on the CONTROLLED
  // `$props.data` REFERENCE changing — deliberately NOT on `currentData()` inside reFeed. An internal
  // writeback changes `$data.dataDefault` SYNCHRONOUSLY and only LATER round-trips into `$props.data`;
  // keying on `$props.data`'s OWN change means we never observe the transient window where a fine-
  // grained target's reFeed reads a stale, unstamped `$props.data` mid-write and wrongly wipes a
  // just-recorded edit's history (the stale-read false-clear — the SAME failure that broke the
  // content-signature variant — that regressed Solid/Lit when this clear lived in reFeed). When
  // `$props.data` genuinely changes: a new array carrying DATA_WRITE_TOKEN round-tripped from one of
  // OUR writes → keep; one without it is a dataset the consumer handed us → external swap → clear. A
  // non-data tick (sort/filter/pagination) never touches `$props.data` → never clears. Called from
  // BOTH the coarse re-feed watch AND the $onUpdate backstop (Lit's @property `data` the effect-
  // tracked watch can't observe); both are ref-gated so the redundant call is an idempotent no-op.
  maybeClearHistoryOnExternalSwap = () => {
  const pd = this.data;
  if (pd === this.lastPropsData) return; // $props.data did not change → not an external swap
  this.lastPropsData = pd;
  if (pd != null && (pd as any)[this.DATA_WRITE_TOKEN_KEY] != null) return; // descends from our write → keep
  // An external swap is a reset, not one of our writes: drop a write flag no echo consumed
  // (one-way `data`). Here AND in reFeed, so it holds whichever of the two runs first on a
  // target (Lit's $onUpdate and React's/Solid's effect order run this one before reFeed, after
  // which reFeed's isExternalSwap() already reads false). A1: a write it drops was echoed as a
  // copy — flag it, so the refresh still brings an open edit's snapshot up to date.
  if (this.pendingWrite) this.unstampedEcho = true;
  this.pendingWrite = false;
  // A genuine external swap (runs regardless of `undoable`): it re-derives a held view (a
  // backstop — reFeed normally released it already, before its own refresh) …
  if (this.holdCtrl.isHolding()) {
    this.holdCtrl.release();
    if (this.refreshRowModel) this.refreshRowModel();
  }
  // … and clears undo history (only meaningful when `undoable`).
  if (this.undoable) this.clearHistory();
};

  lastData: any = null;

  lastDataLen = -1;

  // liveData: the data array the parent last fed the table (mount, reFeed) — never the table's own
  // write until the parent hands it back, so a write a controlled parent rejected is never built on
  // or re-emitted. A plain let, so every closure reads the newest value, including a closure
  // from an older React render. The deferred Cut clear (clipboardFill.rzts clearCutCells) finds its
  // records in it and builds its write over it: a sort, filter, page change, edit or data refresh
  // between Ctrl+X and the clipboard write settling must not make it clear the wrong records or
  // write over newer data.
  liveData: any = null;

  // liveDataSeen: the currentData() reference reFeed last took liveData from; a re-feed that runs
  // without a data change (a sort, a column change) leaves liveData as it is.
  liveDataSeen: any = null;

  // Cuts whose clipboard write has not settled (clipboardFill.rzts cutRange / carryPendingCuts).
  pendingCuts: any = null;

  // True once the table has unmounted: a late clipboard settle writes nothing.
  tableDisposed = false;

  // Header click → toggle sort. Shift-click → ADD a secondary sort (multi-sort). Driven
  // through table-core's column API so the onSortingChange funnel emits the fresh state.
  onHeaderSort = (colId: any, evt: any) => {
  if (!this.table) return;
  const col = this.table.getColumn(colId);
  if (!col || !col.getCanSort()) return;
  const multi = !!(evt && evt.shiftKey);
  // toggleSorting(desc?, isMulti?) cycles asc → desc → none; multi accumulates.
  col.toggleSorting(undefined, multi);
};

  // aria-sort string for a column header: 'ascending' | 'descending' | 'none'. Reads
  // Reactive tick: read $data.rowModelVer (bumped by every refreshRowModel) so a
  // template binding that calls a table-READING chrome helper (pagination/sort/pin/
  // visibility predicates below) re-evaluates when the row model changes. On the
  // coarse-render targets (Vue/React/Angular) the whole template re-runs anyway so this
  // is a no-op; on the FINE-GRAINED targets (Solid/Lit) a helper that only reads the
  // non-reactive `table` let would be computed ONCE (when table is still null → the
  // default branch) and never update — pagination would read "Page 1 of 1" forever,
  // aria-sort never flips, the pin position never sticks. Touching rowModelVer puts each
  // helper in the reactive scope. The chrome helpers prefix `tick()` in their guard.
  tick = () => this._rowModelVer.value;

  // the live sort direction off the table-core column (string-safe — never a bound
  // boolean, the listbox aria lesson).
  ariaSortFor = (colId: any) => {
  if (this.tick() < 0 || !this.table) return 'none';
  const col = this.table.getColumn(colId);
  if (!col) return 'none';
  const dir = col.getIsSorted();
  if (dir === 'asc') return 'ascending';
  if (dir === 'desc') return 'descending';
  return 'none';
};

  // A small sort-direction glyph for the header (▲/▼/empty). Decorative — aria-hidden.
  sortIndicator = (colId: any) => {
  if (this.tick() < 0 || !this.table) return '';
  const col = this.table.getColumn(colId);
  if (!col) return '';
  const dir = col.getIsSorted();
  if (dir === 'asc') return '▲';
  if (dir === 'desc') return '▼';
  return '';
};

  // Template helpers reading the resolved column-def metadata by id (plain fns — used
  // in template predicates + interpolation; uniform on all 6, no $computed alias trap).
  // B1 (quick 260906-afh): reads the O(1) def-lookup index (defIndex(), columnBuilders.rzts)
  // instead of linearly scanning columnDefs() — which only ever held TOP-LEVEL entries, so a
  // NESTED group leaf (a `columns:` group child) was invisible to every caller (headerLabel,
  // columnIsFilterable, editMetaOf/columnEditable/editorTypeOf/editorOptionsOf) and silently
  // took the "no def" fallback. defIndex() resolves both top-level AND nested leaf ids. This
  // also removes the per-cell O(N) scan D-23 left in place — defIndex() is memoized in the
  // SAME cache-invalidation block as columnDefs() itself, never rebuilt per call.
  defFor = (colId: any) => {
  if (colId == null) return null;
  const idx = this.defIndex();
  const d = idx[String(colId)];
  return d != null ? d : null;
};

  // Per-row visible cells for the body loop. table-core memoizes row objects by id,
  // so a re-pull after a column change (visibility/reorder/pin, or the late <Column>
  // registry on first mount) returns the SAME row references with a different cell
  // set. On Solid the row loop keeps the existing <tr> across that pull (`:key="row.id"`
  // is stable, so the emitter's `<Key>` reconciler holds the node), and Solid will NOT
  // re-run a child loop whose `each` reads no signal — so a bare `row.getVisibleCells()`
  // goes stale (header reorders, cells don't). Reading `$data.rowModelVer` (bumped by every
  // refreshRowModel) inside the `each` puts the inner loop in the reactive scope, so it
  // re-derives the cells on every row-model change. No-op on the coarse-render targets.
  visibleCellsFor = (row: any) => this._rowModelVer.value >= 0 ? row.getVisibleCells() : [];

  // ── Editable-cell column-meta accessors (phase 51 req-1/2/5) ───────────────────────
  // editMetaOf: the resolved ColumnDef.meta for a column id (the editable config carried
  // from <Column>/`:columns` via columnDefs). Null-safe — an unknown/non-editable column
  // returns null and every predicate below short-circuits to the read-only path.
  editMetaOf = (colId: any) => {
  const d = this.defFor(colId);
  return d && d.meta ? d.meta : null;
};

  // columnEditable: whether this column opted into editing (req-1). Drives every editor
  // gate; false → the cell stays the read-only #cell display (byte-identical-off).
  columnEditable = (colId: any) => {
  const m = this.editMetaOf(colId);
  return !!(m && m.editable === true);
};

  // editorTypeOf: the built-in editor kind ('text'|'number'|'select'|'checkbox'|'date') OR
  // 'custom' (the #editor scoped-slot escape hatch, req-2). Defaults to 'text'.
  editorTypeOf = (colId: any) => {
  const m = this.editMetaOf(colId);
  return m && m.editor != null ? m.editor : 'text';
};

  // editorOptionsOf: the select-editor options ([{ value, label }]) for editor='select'.
  editorOptionsOf = (colId: any) => {
  const m = this.editMetaOf(colId);
  return m && m.editorOptions != null ? m.editorOptions : [];
};

  columnIsFilterable = (colId: any) => {
  const d = this.defFor(colId);
  return !!(d && d.filterable);
};

  headerLabel = (colId: any) => {
  const d = this.defFor(colId);
  return d ? d.header : colId;
};

  // ── Column-management chrome (req-8/9/10/11) ────────────────────────────────────────
  // Live header width (px) for a <th> — drives the :style width binding. Takes the table-core
  // HEADER object (not a column id / Column lookup) and reads header.getSize() — deliberately,
  // NOT column.getSize(). table-core's own ColumnSizing feature (createHeader, always present —
  // it is in table-core's builtInFeatures, never opt-in) gives Header.getSize() a recursive
  // implementation: a LEAF header returns its own column's getSize() (identical to the old
  // column.getSize() path — byte-identical output there), but a GROUP header (one with
  // subHeaders, e.g. a multi-level `columns:` entry from buildConfigDef) SUMS every descendant
  // leaf column's getSize() instead of returning the group's own meaningless single-column
  // default (150px, table-core's defaultColumnSizing.size — group ColumnDefs never set `size`).
  // Before this fix, a colspan-N grouped <th> asked the browser for ONE column's worth of width
  // (150px) while spanning N columns; under `table-layout:fixed` the browser then divides that
  // single declared width ACROSS all N spanned <th>s (150/5 = 30px for this codebase's 5-column
  // "Group A" fixture) — a 5x collapse of the actual rendered column width, independent of (and
  // invisible to) columnSize()/the column virtualizer's windowing math, which reads
  // renderOrderLeafColumns()[i].getSize() directly and was never affected. Root cause +
  // fix confirmed via .planning/debug/datatable-d13-column-axis-all-targets.md and previously
  // documented as "Gap 1" in .planning/phases/87-.../deferred-items.md (the identical grouped-
  // header/colspan mismatch, found independently during 87-05/87-06 authoring and deferred).
  headerWidth = (header: any) => {
  if (this.tick() < 0 || !header || typeof header.getSize !== 'function') return null;
  const w = header.getSize();
  return w != null && w > 0 ? w + 'px' : null;
};

  // Pointer-drag resize handler for a resizable header — table-core's getResizeHandler()
  // returns a function bound to a pointerdown/touchstart event that drives the column
  // size through onColumnSizingChange (our writeColumnSizing funnel) under
  // columnResizeMode:'onChange'. Pure delegation; no scratch gesture state held in a
  // top-level const (the React fragile-binding rule — table-core owns the gesture state).
  onResizeStart = (colId: any, evt: any) => {
  // stop here (NOT a `.stop` modifier) — the Angular `.stop`-in-@for hoist is broken (F5).
  if (evt && evt.stopPropagation) evt.stopPropagation();
  if (!this.table) return;
  const header = this.findHeader(colId);
  if (!header || !header.getResizeHandler) return;
  const handler = header.getResizeHandler();
  if (handler) handler(evt);
};

  // Find the live header object for a column id across the rendered header groups.
  findHeader = (colId: any) => {
  const groups = this._headerGroups.value || [];
  for (const hg of groups as any) {
    const hs = hg.headers || [];
    for (const h of hs as any) if (h && h.column && h.column.id === colId) return h;
  }
  return null;
};

  columnIsResizing = (colId: any) => {
  if (this.tick() < 0 || !this.table) return false;
  const header = this.findHeader(colId);
  return !!(header && header.column && header.column.getIsResizing && header.column.getIsResizing());
};

  // Visibility toggle (req-8) — drive table-core's column.toggleVisibility so the
  // onColumnVisibilityChange funnel emits the fresh state.
  columnIsVisible = (colId: any) => {
  if (this.tick() < 0 || !this.table) return true;
  const col = this.table.getColumn(colId);
  return !!(col && (col.getIsVisible ? col.getIsVisible() : true));
};

  onToggleVisibility = (colId: any) => {
  if (!this.table) return;
  const col = this.table.getColumn(colId);
  if (col && col.toggleVisibility) col.toggleVisibility();
};

  // The full set of leaf columns (for the visibility-toggle menu) — id + header label +
  // current visibility. Excludes the auto-injected CHROME columns (select + expander) —
  // neither is a data column: they carry no header label (so they'd surface their raw
  // internal id, e.g. '__rdt_expander') and their presence is governed by the
  // selectionMode/expandable props, not user-toggleable visibility.
  allLeafColumns = () => {
  if (this.tick() < 0 || !this.table) return [];
  const cols = this.table.getAllLeafColumns ? this.table.getAllLeafColumns() : [];
  const out = [];
  for (const c of cols as any) {
    if (!c || c.id === this.SELECT_COL_ID || c.id === this.EXPANDER_COL_ID) continue;
    out.push({
      id: c.id,
      label: this.headerLabel(c.id),
      visible: !!(c.getIsVisible && c.getIsVisible()),
      hideable: this.columnCanHide(c.id)
    });
  }
  return out;
};

  // Surface freeze §4 — per-column chrome opt-outs. They gate ONLY the built-in UI; the
  // pinColumn / toggleColumnVisibility verbs and the model slices still act on the column.
  columnCanResize = (colId: any) => {
  const d = this.defFor(colId);
  return !(d && d.disableResize);
};

  columnCanHide = (colId: any) => {
  const d = this.defFor(colId);
  return !(d && d.disableHiding);
};

  columnCanPin = (colId: any) => {
  const d = this.defFor(colId);
  return !(d && d.disablePinning);
};

  // The Columns-menu entries: every leaf column except those opted out with disableHiding.
  hideableLeafColumns = () => this.allLeafColumns().filter((lc: any) => lc.hideable);

  // Whether a header renders its ⋯ menu trigger: not when the table sets disableColumnMenu,
  // and not when the column has no action left (both pinning and hiding opted out).
  columnHasMenu = (colId: any) => !this.disableColumnMenu && (this.columnCanPin(colId) || this.columnCanHide(colId));

  // Pinning (req-11) — drive table-core's column.pin('start'|'end'|false) so the
  // onColumnPinningChange funnel emits a fresh state. Sticky offsets read the live column
  // start/after positions (table-core computes them from the pinned column sizes).
  // columnPinSide() returns 'start' | 'end' | '' — '' (not table-core's `false`) for an unpinned
  // column, so the template's `columnPinSide(id) !== ''` gate puts `rdt-pinned` on pinned cells
  // only.
  columnPinSide = (colId: any) => {
  if (this.tick() < 0 || !this.table) return '';
  const col = this.table.getColumn(colId);
  if (!col || !col.getIsPinned) return '';
  const side = col.getIsPinned();
  return side === 'start' || side === 'end' ? side : '';
};

  // NOTE: the event is stopped HERE (evt.stopPropagation()) rather than via a `.stop`
  // template modifier. The Angular emitter, hoisting a `.stop`-modified handler that
  // lives INSIDE an `@for` loop into a class-field wrapper, drops the component `this.`
  // qualifier (→ `onPinColumn(...)` bare ReferenceError) and fails to capture the loop
  // var — so a `@click.stop="onPinColumn(...)"` inside the header `@for` breaks on
  // Angular (F5). Stopping inside the handler sidesteps the broken hoist on all six.
  onPinColumn = (colId: any, side: any, evt: any) => {
  if (evt && evt.stopPropagation) evt.stopPropagation();
  if (!this.table) return;
  const col = this.table.getColumn(colId);
  if (col && col.pin) col.pin(side);
};

  // Surface freeze §10: a column's `align` ('start' | 'center' | 'end', validated by columnLayout
  // at def-build time) as an inline `text-align`, for its header and body cells. '' (no align, or
  // a chrome column) adds nothing, so the stylesheet's alignment applies.
  alignStyle = (colId: any) => {
  const d = this.defFor(colId);
  return d && d.align ? 'text-align:' + d.align + ';' : '';
};

  // Sticky inline style for a pinned header/cell — position:sticky + the computed offset on the
  // LOGICAL inline edge: a start-pinned column gets `inset-inline-start` (table-core's
  // getStart('start')), an end-pinned one `inset-inline-end` (getAfter('end')). Under dir="rtl"
  // the start edge is the right edge, so the rail follows the writing direction. Returns ''
  // (no sticky) for unpinned columns. Returned as a STRING (the
  // :style binding is value-driven — never an eval'd attr).
  //
  // `zIndex` (phase 72 fix, default 1 — body <td> / filter-row <th> layer): an INLINE style
  // ALWAYS wins over the stylesheet's `.rozie-data-table.rdt-sticky .rdt-thead .rdt-th
  // { z-index: var(--rdt-sticky-z, 2) }` rule, so a pinned header cell that unconditionally
  // got `z-index:1` here (same as the pinned body/filter-row cells) silently DOWNGRADED the
  // intended sticky-header stacking level from 2 to 1 — tying it with the dedicated filter
  // row's own pinned <th> (72-05), which sits LATER in DOM order (a sibling <tr> beneath the
  // header row) and therefore visually/interactively covers the header's ⋯ menu (phase 72,
  // z-index:1000 relative to Popover's OWN local stacking context — capped by the pinned
  // header <th>'s z-index, since a `position:fixed` descendant does not escape an ancestor's
  // stacking context, only its layout containing block) whenever that SAME column is both
  // pinned and filterable. thStyle() (the header caller) passes a z-index one above the sticky
  // header layer (PINNED_HEADER_Z) so the header layer always wins against the filter-row/body
  // layers, which keep the default of 1, and against the unpinned sticky header cells.
  pinStyle = (colId: any, zIndex = 1) => {
  if (this.tick() < 0 || !this.table) return '';
  const col = this.table.getColumn(colId);
  if (!col || !col.getIsPinned) return '';
  const side = col.getIsPinned();
  if (side === 'start') {
    const start = col.getStart ? col.getStart('start') : 0;
    return 'position:sticky;inset-inline-start:' + start + 'px;z-index:' + zIndex + ';';
  }
  if (side === 'end') {
    const end = col.getAfter ? col.getAfter('end') : 0;
    return 'position:sticky;inset-inline-end:' + end + 'px;z-index:' + zIndex + ';';
  }
  return '';
};

  // ── S-13: pinning for a HEADER (a group header covers several leaf columns) ──────────────
  // table-core answers pinning per column, and a group column reports itself pinned when ANY of
  // its leaves is (getIsPinned) with an offset it cannot compute (a group column has no slot in
  // the leaf offsets). So a group <th> over one pinned leaf went sticky at inline-start 0, as
  // wide as the whole group, over the select rail and the scrolling columns. A header is pinned
  // only when every leaf column under it is pinned to the same side; its offset is that of its
  // first leaf (start) or its last leaf (end). headerGroupsForRender() below makes sure a header
  // never straddles a pin boundary, so for every rendered header the answer is all-or-nothing.
  // For a leaf header this is exactly pinStyle(column.id).
  headerLeafColumns = (header: any) => {
  const out = [];
  const walk = (h: any) => {
    if (!h) return;
    const subs = h.subHeaders || [];
    if (!subs.length) {
      if (h.column) out.push(h.column);
      return;
    }
    for (const sub of subs as any) walk(sub);
  };
  walk(header);
  return out;
};

  headerPinSide = (header: any) => {
  if (this.tick() < 0 || !this.table) return '';
  const cols = this.headerLeafColumns(header);
  if (!cols.length) return '';
  let side = '';
  for (let i = 0; i < cols.length; i++) {
    const s = cols[i].getIsPinned ? cols[i].getIsPinned() : false;
    if (s !== 'start' && s !== 'end') return '';
    if (i === 0) side = s;else if (s !== side) return '';
  }
  return side;
};

  headerPinStyle = (header: any, zIndex: number | string = 1) => {
  const side = this.headerPinSide(header);
  if (!side) return '';
  const cols = this.headerLeafColumns(header);
  if (side === 'start') {
    const first = cols[0];
    const start = first.getStart ? first.getStart('start') : 0;
    return 'position:sticky;inset-inline-start:' + start + 'px;z-index:' + zIndex + ';';
  }
  const last = cols[cols.length - 1];
  const end = last.getAfter ? last.getAfter('end') : 0;
  return 'position:sticky;inset-inline-end:' + end + 'px;z-index:' + zIndex + ';';
};

  // The header rows to render. table-core's getHeaderGroups() builds ONE header per run of
  // adjacent leaves that share a parent, so a group whose leaves sit on both sides of a pin
  // boundary (a pinned leaf next to an unpinned one) comes back as a single colspan header that
  // cannot be both sticky and scrolling. For a multi-level header with any pinned column, build
  // the rows per pin region (start, center, end — the same regions and order getHeaderGroups()
  // uses for the leaf row) and join them, so such a group gets one header per region, each sized
  // by its own leaves. The row ids stay getHeaderGroups()'s. A single-row header, or one with
  // nothing pinned, is getHeaderGroups() unchanged.
  headerGroupsForRender = () => {
  if (!this.table) return [];
  const all = this.table.getHeaderGroups();
  if (all.length < 2 || !this.table.getIsSomeColumnsPinned || !this.table.getIsSomeColumnsPinned()) return all.slice();
  const startGroups = this.table.getStartHeaderGroups();
  const centerGroups = this.table.getCenterHeaderGroups();
  const endGroups = this.table.getEndHeaderGroups();
  const out = [];
  for (let i = 0; i < all.length; i++) {
    const s = startGroups[i] ? startGroups[i].headers : [];
    const c = centerGroups[i] ? centerGroups[i].headers : [];
    const e = endGroups[i] ? endGroups[i].headers : [];
    out.push({
      id: all[i].id,
      depth: all[i].depth,
      headers: [...s, ...c, ...e]
    });
  }
  return out;
};

  // Combined inline style for a <th> (width + pin). Plain string concat — uniform on all 6, no
  // bound-object trap. PINNED_HEADER_Z (see pinStyle) so a pinned header cell — which hosts the ⋯ menu's
  // floating content — always stacks above the pinned filter-row cell for the same column
  // (zIndex=1, its own default). Takes the HEADER object (not a bare colId) so headerWidth() can
  // read header.getSize() — the group-aware size (see headerWidth's own comment). The sticky part
  // comes from headerPinStyle (S-13), which reads the leaves under the header, not the header's
  // column: a group column reports itself pinned when any one leaf is.
  // A-03: `widthPx` is the in-window leaf-width sum windowedHeadersFor() computed alongside the
  // clamped colspan. When it is present it WINS over headerWidth(), which reports
  // Header.getSize() — every descendant leaf, in-window or not — and so over-declares a straddling
  // group by exactly the leaves the colspan already excluded. Null on the unwindowed path and from
  // the non-windowed header body, which both keep headerWidth() verbatim.
  // `widthPx` carries an EXPLICIT `= null` default for the same reason setRangeFocus's anchor
  // params do: the emitted signature types a declared param as required, and the non-windowed
  // header body calls `thStyle(header)` with one argument — TS2554 on the strict leaf typecheck.
  // A pinned header cell sits one layer above the sticky header layer (`--rdt-sticky-z`, 2 by
  // default), so the unpinned sticky header cells that scroll under it on a horizontal scroll paint
  // beneath it instead of over it (at 2 each, the later unpinned cells won on DOM order). Derived
  // from the token, so a consumer override of `--rdt-sticky-z` keeps the order. Without a sticky
  // header the value (3) still sits above the pinned body and filter-row cells (1).
  PINNED_HEADER_Z = 'calc(var(--rdt-sticky-z, 2) + 1)';

  thStyle = (header: any, widthPx = null) => {
  let s = '';
  const w = widthPx != null && widthPx > 0 ? widthPx + 'px' : this.headerWidth(header);
  if (w) s += 'width:' + w + ';';
  s += this.headerPinStyle(header, this.PINNED_HEADER_Z);
  s += this.alignStyle(header && header.column ? header.column.id : null);
  return s;
};

  // ── Filter chrome handlers ─────────────────────────────────────────────────────────
  // Global search input → funnel through table-core's setGlobalFilter so the
  // onGlobalFilterChange callback fires the echo-guarded writer. Capture the fresh local
  // value (never re-read a just-written $data key — React stale-read).
  // applyGlobalFilter is the one write path: the search box and the #toolbar slot's
  // setGlobalFilter both call it.
  applyGlobalFilter = (value: any) => {
  const v = value != null ? String(value) : '';
  if (this.table) {
    this.table.setGlobalFilter(v);
    return;
  }
  this.writeGlobalFilter(v);
};

  onGlobalFilterInput = (evt: any) => {
  this.applyGlobalFilter(evt && evt.target ? evt.target.value : '');
};

  // Per-column filter input → setColumnFilter (fresh-array funnel).
  onColumnFilterInput = (colId: any, evt: any) => {
  const value = evt && evt.target ? evt.target.value : '';
  this.setColumnFilter(colId, value);
};

  // The live global filter value (bound to the search <input>, value-driven NOT eval'd).
  globalFilterValue = () => {
  const v = this.currentState().globalFilter;
  return v != null ? v : '';
};

  // ── Pagination chrome ────────────────────────────────────────────────────────────
  // Read the live pagination state off table-core (post-mount) with a currentState()
  // fallback (pre-mount / SSR). All string-safe (no bound booleans).
  pageIndex = () => {
  if (this.tick() >= 0 && this.table) return this.table.atoms.pagination.get().pageIndex;
  const p = this.currentState().pagination;
  return p && p.pageIndex != null ? p.pageIndex : 0;
};

  pageSize = () => {
  if (this.tick() >= 0 && this.table) return this.table.atoms.pagination.get().pageSize;
  const p = this.currentState().pagination;
  return p && p.pageSize != null ? p.pageSize : 10;
};

  // Renamed from `pageCount` → `displayPageCount`: `pageCount` is now a public prop
  // (server-side manual pagination), and a same-named top-level helper collides with the
  // destructured prop on Svelte and the @Input/@property class field on Angular/Lit. This
  // reader is internal (drives the "Page X of Y" chrome) and reads table-core's live
  // getPageCount(), which now reflects rowCount/pageCount when manual.
  displayPageCount = () => {
  if (this.tick() < 0 || !this.table) return 1;
  const c = this.table.getPageCount();
  return c != null && c > 0 ? c : 1;
};

  canPrevPage = () => !!(this.tick() >= 0 && this.table && this.table.getCanPreviousPage());

  canNextPage = () => !!(this.tick() >= 0 && this.table && this.table.getCanNextPage());

  // A page change by the user (or the #pager slot) drops a parked cross-page focus/edit target
  // (G-01, spec Calls §4).
  onPrevPage = () => {
  this.clearPendingAbsTarget();
  if (this.table) this.table.previousPage();
};

  onNextPage = () => {
  this.clearPendingAbsTarget();
  if (this.table) this.table.nextPage();
};

  // Surface freeze §4: the rows-per-page options — the `pageSizeOptions` prop (default
  // 10/25/50/100) with the live page size inserted when missing, sorted ascending.
  // Unusable entries are dropped with a dev-only warning (latched per entry, per instance).
  pageSizeOptionsWarned = Object.create(null);

  pageSizeOptionsList = () => {
  warnUnusablePageSizeOptions(this.pageSizeOptions, this.pageSizeOptionsWarned);
  return pageSizeOptionsWith(this.pageSizeOptions, this.pageSize());
};

  // applyPageSize is the one rows-per-page write path: the built-in select and the #pager
  // slot's setPageSize both call it (a non-positive / non-numeric size falls back to 10).
  applyPageSize = (size: any) => {
  if (!this.table) return;
  this.clearPendingAbsTarget();
  const n = parseInt(String(size), 10);
  this.table.setPageSize(Number.isFinite(n) && n > 0 ? n : 10);
};

  onPageSizeChange = (evt: any) => {
  this.applyPageSize(evt && evt.target ? evt.target.value : '');
};

  // ── Row-selection chrome (req-7) ───────────────────────────────────────────────────
  // Detect the auto-injected leading checkbox column by its constant id (template uses
  // this to render checkbox chrome instead of an accessor value).
  isSelectColumn = (colId: any) => colId === this.SELECT_COL_ID;

  // ── Expandable-rows template helpers (phase 50, D-04) ──────────────────────────────
  // isExpanderColumn: the auto-injected leading chevron column predicate (mirrors
  // isSelectColumn). rowIsExpanded / rowCanExpand read table-core row handles THROUGH the
  // reactive tick (rowModelVer) so the chevron glyph + aria-expanded + the #detail r-if
  // re-derive on a re-pull on the fine-grained targets (Solid/Lit) — same discipline as
  // visibleCellsFor. `!!`-coerced so a bound aria-expanded emits an UNWRAPPED boolean (the
  // listbox aria lesson — never a rozieAttr string → TS2322 on React/Solid).
  isExpanderColumn = (colId: any) => colId === this.EXPANDER_COL_ID;

  // rowCanExpand gates ONLY the leading expander-column detail chevron. Group-header rows
  // are excluded (`!getIsGrouped`): with `expandable` + grouping, getRowCanExpand returns
  // `() => true` for EVERY flattened row, so without this a group header rendered TWO
  // chevrons — the group-toggle in its grouped cell AND a redundant detail chevron in the
  // leading column (both fire onToggleExpand on the shared expanded state). A group row's
  // expand affordance is the group-toggle; the leading-column chevron is detail-only.
  rowCanExpand = (row: any) => !!(this.tick() >= 0 && row && row.getCanExpand && row.getCanExpand() && !(row.getIsGrouped && row.getIsGrouped()));

  // S-2: under the grouping auto-expand default only GROUP rows are expanded; a record row reads
  // collapsed (table-core's `true` literal would report it expanded).
  rowIsExpanded = (row: any) => !!(this.tick() >= 0 && row && row.getIsExpanded && row.getIsExpanded() && (this.rowIsGrouped(row) || !this.groupDetailDefault()));

  // groupRowsExpanded(): the grouping auto-expand default as an explicit ExpandedState — every
  // group row id, no record row. The base a table-originated expand change starts from (S-2).
  groupRowsExpanded = () => {
  const out = {};
  if (!this.table) return out;
  for (const r of this.table.getPreExpandedRowModel().flatRows as any) if (r.getIsGrouped && r.getIsGrouped()) out[r.id] = true;
  return out;
};

  // toggleRowExpandedState(row): toggle one row through table-core. Under the grouping auto-expand
  // default a record row cannot be expanded that way (table-core sees it as already expanded under
  // the `true` literal and returns), so expand it explicitly on top of the group rows (S-2).
  toggleRowExpandedState = (row: any) => {
  if (!row || !row.toggleExpanded) return;
  if (!this.rowIsGrouped(row) && this.groupDetailDefault()) {
    if (!(row.getCanExpand && row.getCanExpand())) return;
    this.onExpandedChangeCb((old: any) => ({
      ...(old && old !== true ? old : {}),
      [row.id]: true
    }));
    return;
  }
  row.toggleExpanded();
};

  // rowShowsDetail: the #detail <tr> renders ONLY in #detail mode (no getSubRows) when the
  // row is expanded AND is NOT a group-header row. With getSubRows the children arrive as
  // ordinary depth-indented rows in $data.rows (table-core flattens) — NO additive detail
  // row, NO nested r-for (Pitfall 1). The `!rowIsGrouped` guard is load-bearing: grouping
  // and detail-expand share table-core's SINGLE `expanded` state, so a group-header row is
  // `getIsExpanded()===true` the moment its group opens; without this guard that expanded
  // group row also satisfied `getSubRows==null && rowIsExpanded`, painting a spurious
  // #detail panel under every opened group (the group-toggle looked "linked" to detail).
  // S-2: and only with `expandable` (a #detail slot alone does not make rows expandable), and only
  // for a real per-row expanded entry — never the grouping auto-expand default (rowIsExpanded).
  rowShowsDetail = (row: any) => this.expandable === true && this.getSubRows == null && !this.rowIsGrouped(row) && this.rowIsExpanded(row);

  // Toggle a row's expanded state through table-core so onExpandedChange → writeExpanded
  // fires exactly one expanded-change. Used by the chevron @click (native <button> handles
  // Enter/Space → click, so NO explicit @keydown.enter/.space — that would DOUBLE-toggle on
  // a real button; the grid @keydown is inert in 'table' mode, isGrid()-gated).
  onToggleExpand = (row: any, evt: any) => {
  if (!row || !row.toggleExpanded) return;
  // Capture the owning row element BEFORE the toggle so DOM focus can be restored after the
  // expanded-state re-render. This guards a focus-drop that USED to happen on Solid: when the
  // cell loop reconciled by reference (bare <For>), table-core's fresh cell instances each
  // pull rebuilt the expander <td>/<button> (the <tr> persisted but its cells were rebuilt),
  // dropping DOM focus to <body> and breaking keyboard activation (Enter/Space on the focused
  // expander left nothing focused). Since the emitter now emits `<Key>` for the
  // `:key="cellCtx.id"` cell loop, Solid keeps the cell node on a stable key too — so the
  // expander is no longer recreated and this re-focus is now a defensive no-op on ALL six
  // targets (re-focusing the SAME kept element — the focusActiveCell imperative-refocus
  // precedent). Kept for safety; it costs nothing when the node is unchanged. The rAF defers
  // past the synchronous reactive flush so any (re)created node exists first.
  // preventScroll: the toggle may come from a row that is not in view (a script's click, an
  // expander scrolled just out of sight); a plain focus() scrolled it back into view, moving the
  // rows the user was looking at by the height of the panel it had just opened above them.
  const ownerRow = evt && evt.currentTarget && evt.currentTarget.closest ? evt.currentTarget.closest('tr') : null;
  this.toggleRowExpandedState(row);
  if (ownerRow && typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      const btn = ownerRow.querySelector('[data-expander]');
      if (btn) btn.focus({
        preventScroll: true
      });
    });
  }
};

  // bodyCellStyle: the body <td> inline style (both body paths) — pin offsets plus alignment.
  // S-8 (0.10.x patch): tree depth is NOT indented here. It used to pad the expander cell by
  // 0.5 + depth × 1.25rem, on top of the first data cell's [data-depth] ::before indent in the
  // component stylesheet, so depth was indented twice and the 40px expander rail overflowed.
  // The single indent lives on the content cell (see the E-06 rule in DataTable.rozie).
  bodyCellStyle = (row: any, colId: any) => this.pinStyle(colId) + this.alignStyle(colId);

  // ── Grouping template helpers (phase 50 reqs 4-7, D-04/D-05) ───────────────────────────
  // Group-header rows ARE expandable rows: table-core's getGroupedRowModel FLATTENS them into
  // $data.rows carrying getIsGrouped()/subRows, so they ride the SAME D-04 <template r-for> seam
  // (no parallel render path, no nested r-for). These predicates read through the reactive tick
  // (rowModelVer) so the group chrome + collapse state re-derive on a re-pull on the fine-grained
  // targets (Solid/Lit) — same discipline as rowIsExpanded/visibleCellsFor. `!!`-coerced (the
  // listbox aria lesson — a bound boolean must be UNWRAPPED, never a rozieAttr string → TS2322).
  // rowIsGrouped: this flattened row is a group-header row.
  rowIsGrouped = (row: any) => !!(this.tick() >= 0 && row && row.getIsGrouped && row.getIsGrouped());

  // rowClassFor (surface freeze §10): the consumer's `rowClass` for a body row, as one class
  // string. Record rows only: a group header row (synthetic — its `original` is a leaf's record)
  // and a lazy placeholder row (no record yet) get ''. `absIndex` is the row's ABSOLUTE
  // display-order index: the windowed body passes wr.vi.index (already absolute); the non-virtual
  // body passes nothing and it is computed here — AFTER the `typeof fn` guard, so a table without
  // rowClass pays no per-row indexOf. helpers/rowClass catches a throw and normalises the
  // string / array / object return.
  rowClassFor = (row: any, absIndex: number | null = null) => {
  const fn = this.rowClass;
  if (typeof fn !== 'function' || !row) return '';
  if (this.rowIsGrouped(row) || this.rowIsLazyPlaceholder(row)) return '';
  return callRowClass(fn, row.original, absIndex != null ? absIndex : this.absRowIndexOf(row));
};

  // rowIndexIsGrouped (quick 260906-cvo, C1/C2): THE single row-level editability/writability
  // predicate — a group-header row is a SYNTHETIC row whose `original` is table-core's
  // `leafRows[0].original` (the same fact cellSlotRow's header comment documents), so any
  // edit or bulk write resolved through it silently lands on an UNRELATED record. Every edit/
  // write guard in this component calls THIS predicate — never a re-implemented inline
  // `getIsGrouped()` check — so the invariant has one definition. Indexes into the SAME
  // `$data.rows` flattened row list rowIsGrouped reads.
  rowIndexIsGrouped = (rowIndex: any) => this.rowIsGrouped((this._rows.value || [])[rowIndex]);

  // groupingActive: grouping is currently engaged (a non-empty ordered key list). Drives the
  // data-group-leaf marker so it is ABSENT when ungrouped (byte-identical-off, req-10).
  groupingActive = () => this.tick() >= 0 && (this.currentState().grouping || []).length > 0;

  // cellIsGrouped / cellIsAggregated: per-CELL roles on a group-header row. The grouped cell shows
  // the group key + toggle + count; an aggregated cell shows the rolled-up value through the
  // EXISTING #cell slot (cell.getValue()) — NO new aggregatedCell template (RESEARCH State of the
  // Art). A placeholder cell (neither) falls through to the #cell r-else and renders its empty value.
  cellIsGrouped = (cellCtx: any) => !!(this.tick() >= 0 && cellCtx && cellCtx.getIsGrouped && cellCtx.getIsGrouped());

  cellIsAggregated = (cellCtx: any) => !!(this.tick() >= 0 && cellCtx && cellCtx.getIsAggregated && cellCtx.getIsAggregated());

  // cellIsPlaceholder: VERIFIED against @tanstack/table-core@9.3.1 (columnGroupingFeature.utils.js
  // cell_getIsPlaceholder; same rule as 8.21.3's ColumnGrouping.js:120-121, quick 260906-afh premise
  // correction). A placeholder cell is a cell IN A GROUPING COLUMN
  // that is NOT the row's OWN grouping column — `!cell.getIsGrouped() && column.getIsGrouped()`.
  // That is true both on a group-header row (for every OTHER grouping column) and on every leaf
  // row (for every grouping column) — it is NOT "never true on a group-header row" and it is NOT
  // "any non-grouped, non-aggregated cell". The operative consequence for this component: a
  // placeholder can only EVER be a grouping-column cell, so this branch can never reach a
  // non-grouping column — it does NOT and CANNOT guard the AGGREGATED-cell `row` leak
  // (cellSlotRow, below) fixes. Where it DOES apply (e.g. under multi-level grouping, the
  // OTHER grouping column on a group-header row), table-core still fills cell.getValue() with
  // the FIRST leaf row's value (cell.getValue() leaks e.g. "Oslo" onto a region-level group
  // line whose grouping is 'region', not 'city'); this branch renders BLANK via a dedicated
  // empty template so that leaked value never paints. Tick-gated exactly like cellIsGrouped so
  // the group chrome re-derives on a re-pull on the fine-grained targets (Solid/Lit).
  cellIsPlaceholder = (cellCtx: any) => !!(this.tick() >= 0 && cellCtx && cellCtx.getIsPlaceholder && cellCtx.getIsPlaceholder());

  // groupSubRowCount: the number of underlying TRUE LEAF RECORDS under a group-header row (the
  // count shown in the header, e.g. "North (40)"). row.subRows is the IMMEDIATE members — for
  // MULTI-LEVEL grouping those are sub-GROUPS, not records, so "North" with 2 categories / 40
  // records would show "North (2)" off subRows alone. row.getLeafRows() is table-core's
  // `flattenBy(row.subRows, d => d.subRows)` (coreRowsFeature.utils.js row_getLeafRows / utils.js,
  // verified against @tanstack/table-core@9.3.1; unchanged from 8.21.3) — it pushes EVERY node
  // it walks, INCLUDING intermediate group nodes, so under multi-level grouping it over-counts by exactly the number of sub-group
  // nodes between the row and its true leaves (C4, quick 260906-cvo: North with 2 city
  // sub-groups + 3 records reported 5, not 3). `row.getIsGrouped()` is `!!row.groupingColumnId`
  // — precisely the predicate that separates a group node from a real record — so filter the
  // flattened list on it rather than hand-rolling a recursive `subRows` walk (getLeafRows()
  // already flattens; the defect is purely that it does not filter). Single-level grouping is
  // numerically UNCHANGED: a leaf row has no `subRows`, so no node was ever miscounted there.
  groupSubRowCount = (row: any) => {
  if (row && row.getLeafRows) {
    const leaves = row.getLeafRows();
    let n = 0;
    for (let i = 0; i < leaves.length; i++) {
      const r = leaves[i];
      if (!(r && r.getIsGrouped && r.getIsGrouped())) n = n + 1;
    }
    return n;
  }
  return row && row.subRows ? row.subRows.length : 0;
};

  // ── B2 (quick 260906-afh) — group-header row #cell slot descriptor ─────────────────────
  // PROBLEM: table-core builds a flattened group-header row via
  // `createRow(table, id, leafRows[0].original, …)` (getGroupedRowModel.js), so `row.original`
  // on a group row IS the FIRST LEAF's record. The #cell scoped slot's existing 4 call sites
  // all bound `:row="row.original"` (or `wr.row.original`), so an AGGREGATED cell (a
  // non-grouping column on a group row — cellIsGrouped()===false, cellIsPlaceholder()===false,
  // so it takes the #cell r-else branch, same as any ordinary leaf cell) silently handed a
  // consumer template the WRONG record's fields (T-AFH-05). The grouped cell itself (the
  // group's own column, .rdt-group-value) has the same #cell binding and the same leak.
  //
  // FIX: `cellSlotRow(row)` returns a STABLE GROUP DESCRIPTOR — never `row.original` — for a
  // group-header row, and `row.original` unchanged for every other row. The descriptor is an
  // OBJECT, never `null` (T-AFH-06 — a consumer already reading `row.foo` would throw on
  // Vue/Angular if handed null).
  //
  // Descriptor cache (T-AFH-02/T-AFH-04): a null-prototype map keyed on `String(row.id)`,
  // invalidated wholesale whenever `$data.rowModelVer` (bumped by every refreshRowModel, the
  // SAME reactive re-derivation discipline visibleCellsFor/rowIsGrouped use) differs from the
  // generation the map was built for — so the descriptor's REFERENCE IDENTITY is stable
  // across every cell of one group row within a row-model generation (an unstable reference
  // would thrash the fine-grained targets, Solid/Lit) and refreshed the moment the grouping
  // changes. Group row ids are built from consumer grouping VALUES, so the map MUST be
  // null-prototype — a `__proto__` grouping value must not reach Object.prototype.
  groupRowDescriptorCache: any = null;

  groupRowDescriptorCacheVer: any = undefined;

  groupRowDescriptor = (row: any) => {
  const ver = this._rowModelVer.value;
  if (!this.groupRowDescriptorCache || this.groupRowDescriptorCacheVer !== ver) {
    this.groupRowDescriptorCache = Object.create(null);
    this.groupRowDescriptorCacheVer = ver;
  }
  const key = String(row.id);
  let d = this.groupRowDescriptorCache[key];
  if (!d) {
    const groupingColumnId = row.groupingColumnId != null ? row.groupingColumnId : '';
    const groupingValue = row.getGroupingValue ? row.getGroupingValue(groupingColumnId) : row.groupingValue;
    d = {
      isGroupRow: true,
      groupId: row.id,
      groupingColumnId,
      groupingValue,
      leafCount: this.groupSubRowCount(row)
    };
    this.groupRowDescriptorCache[key] = d;
  }
  return d;
};

  // cellSlotRow: the #cell slot's `:row=` value. A group-header row gets the stable
  // descriptor above (never the leaked first-leaf record); every other row is unchanged.
  cellSlotRow = (row: any) => this.rowIsGrouped(row) ? this.groupRowDescriptor(row) : row ? row.original : null;

  // groupingKeys: the live ordered grouping array — slot prop for the headless #groupBar + the
  // default styled-token reflection. Reads currentState() ($props.grouping ?? $data.groupingDefault),
  // both reactive sources, so the bar re-renders on a grouping change across all six targets.
  groupingKeys = () => this.currentState().grouping || [];

  // groupableColumns: the data columns OFFERED to the headless #groupBar — `[{ id, label }]`.
  // Excludes the chrome columns (select/expander are not in columnDefs()). C5+C6 (quick
  // 260906-cvo): delegates the actual walk to collectGroupableLeafDefs (columnDefUtils.ts) —
  // a GROUP column (a `columns:` group's own entry) is NEVER offered (it has no accessor and
  // cannot produce a grouping value, regardless of any `disableGrouping` flag on it), and every
  // groupable NESTED leaf (a `columns:` group child, opted out via `disableGrouping: true` like any
  // top-level leaf) IS offered, in declaration order. The consumer builds any bar/drag UI from
  // this; the component ships none.
  groupableColumns = () => {
  const out = [];
  const defs = collectGroupableLeafDefs(this.columnDefs());
  for (const d of defs as any) {
    out.push({
      id: d.id,
      label: d.header != null ? d.header : d.id
    });
  }
  return out;
};

  // Plain stop-propagation handler (used in place of the `@click.stop` bare modifier —
  // a bare `.stop` with no handler hoists to `_guardedUndefined` → `this.undefined($event)`
  // on Angular inside an `@for`, F5). Calling an explicit handler is uniform on all six.
  stopEvent = (evt: any) => {
  if (evt && evt.stopPropagation) evt.stopPropagation();
};

  // select-all header state (D-06: scopes to all filtered rows = TanStack default).
  // `!!`-coerced booleans (the listbox aria lesson — never a bound rozieAttr string).
  // Reads the LIVE controlled selection (currentState().rowSelection), like rowIsSelected below,
  // not table-core's atom: the atom only catches up after the re-feed, which on React can land
  // after the last re-render, leaving the controlled header checkbox stale (all loaded rows
  // selected, box unchecked — the lazy table). allRowsSelectedIn mirrors table-core 9's
  // getIsAllRowsSelected() over the same filtered rows.
  isAllRowsSelected = () => !!(this.tick() >= 0 && this.table && allRowsSelectedIn(this.table.getFilteredRowModel().flatRows, this.currentState().rowSelection, this.table));

  // Some-but-not-all (the checkbox's `indeterminate`). table-core 9's getIsSomeRowsSelected() is
  // "at least one", true when all are selected too, so exclude the all-selected case here. Same
  // live source as isAllRowsSelected (someRowsSelectedIn mirrors getIsSomeRowsSelected()), so a
  // clear-all never leaves the box indeterminate while table-core's atom catches up.
  isSomeRowsSelected = () => !!(this.tick() >= 0 && this.table && someRowsSelectedIn(this.currentState().rowSelection) && !this.isAllRowsSelected());

  onToggleAllRows = (evt: any) => {
  if (!this.table) return;
  const value = !!(evt && evt.target && evt.target.checked);
  // D-07: select-all is not a single-selection action.
  if (!selectAllAllowed(this.selectionMode, value)) return;
  this.table.toggleAllRowsSelected(value);
};

  // per-row checkbox state + toggle (checkbox-only, D-05 — row body does NOT select).
  // Read selection from the LIVE controlled state (currentState().rowSelection keyed by
  // row.id) — NOT row.getIsSelected(). The latter reads table-core's row model, which
  // only reflects a selection AFTER the re-feed watch pushes the new `state` + re-pulls
  // (two reactive cycles on React). The controlled-state read updates in the SAME cycle
  // as the write funnel, so the controlled <input :checked> reflects the toggle without
  // the row-model-re-pull latency — the React controlled-checkbox revert that left
  // `.check()` seeing no state change (F6). row.getIsSelected() is the fallback.
  rowIsSelected = (row: any) => {
  if (!row) return false;
  const id = row.id;
  const sel = this.currentState().rowSelection || {};
  if (id != null && Object.prototype.hasOwnProperty.call(sel, id)) return !!sel[id];
  return !!(row.getIsSelected && row.getIsSelected());
};

  onToggleRow = (row: any, evt: any) => {
  if (!row || !row.toggleSelected) return;
  row.toggleSelected(!!(evt && evt.target && evt.target.checked));
};

  // ── Header ⋯ menu chrome (phase 72, D-06) ──────────────────────────────────────────
  // onHideColumn: the ⋯ menu's "Hide column" item. Reuses the SAME columnVisibility write
  // funnel as the existing colvis toggle (onToggleVisibility in columnChrome.rzts) — just
  // forced to `false` rather than toggled, since hide is a one-directional action from the
  // menu (the colvis panel is the re-show path). Event stopped HERE (not a `.stop`
  // modifier) — same Angular @for-hoist hazard as onPinColumn/onResizeStart (F5).
  onHideColumn = (colId: any, evt: any) => {
  if (evt && evt.stopPropagation) evt.stopPropagation();
  if (!this.table) return;
  const col = this.table.getColumn(colId);
  if (col && col.toggleVisibility) col.toggleVisibility(false);
};

  // hasAnyFilterableColumn: gates the dedicated filter row (72-05) — true when at least one
  // leaf column (excluding the select/expander chrome columns, already excluded by
  // allLeafColumns) is filterable. Reactive via allLeafColumns()'s own tick() gate.
  hasAnyFilterableColumn = () => {
  const cols = this.allLeafColumns();
  for (const c of cols as any) {
    if (c && this.columnIsFilterable(c.id)) return true;
  }
  return false;
};

  // `indeterminate` is a DOM PROPERTY, not an HTML attribute — a `:indeterminate="…"`
  // binding only takes effect on Vue (which binds known DOM props); on
  // React/Solid/Angular/Lit/Svelte it lands as an inert attribute and `el.indeterminate`
  // stays false. So set it IMPERATIVELY: query the select-all checkbox off the component
  // root ($el — post-mount safe) and assign the property. Called from refreshRowModel
  // (every selection change re-pulls the row model) so it stays in lockstep with the
  // table-core selection state. The select-all box is NOT re-created by a selection
  // change (only its checked attr flips), so the live element persists.
  // `box` is aliased through a module-scope null-let (typeNeutralize → `any`) so the
  // strict bundled-leaf tsc accepts `.indeterminate` (querySelector returns `Element`,
  // which has no `indeterminate` — it is an HTMLInputElement DOM property). Same idiom
  // as Column's `let reg = null; reg = $inject(...)`.
  selectAllBox: any = null;

  syncIndeterminate = () => {
  if (!this._ref__rozieRoot || !this._ref__rozieRoot.querySelector) return;
  this.selectAllBox = this._ref__rozieRoot.querySelector('.rdt-select-all');
  if (this.selectAllBox) this.selectAllBox.indeterminate = this.isSomeRowsSelected() && !this.isAllRowsSelected();
};

  // Imperative handle (consumer-callable). Each verb is a PRE-DECLARED top-level
  // `const` (the canonical $expose contract — `$expose({ name })` references a
  // binding ALREADY in scope; an INLINE-defined verb `$expose({ name: () => {} })`
  // is dropped on ALL SIX targets, only the by-reference key survives → a
  // runtime ReferenceError at `defineExpose`/`useImperativeHandle`). Sorting verbs +
  // a fresh column-def readout, selection, pagination, and column-management verbs.
  //
  // D-04: every verb that writes a state slice goes through runVerb. Called while a write funnel is
  // running — that is, from inside a change handler — the call used to reach the funnel's
  // `programmatic` guard and vanish. It is now queued (one per verb name, last call wins) and run in
  // a microtask once the write has settled. A verb called from a handler WHILE the queue runs is
  // still dropped, with a development-build warning (a handler loop is never re-queued).
  flushPendingVerbs = () => {
  const queued = this.pendingVerbs;
  this.pendingVerbs = null;
  if (!queued) return;
  this.verbFlushing = true;
  try {
    for (const name of Object.keys(queued) as any) queued[name]();
  } finally {
    this.verbFlushing = false;
  }
};

  runVerb = (name: any, run: any) => {
  if (!this.programmatic) {
    run();
    return;
  }
  if (this.verbFlushing) {
    if (!isProductionEnv()) console.warn('[rozie-data-table] ' + name + '() was called from a change handler while queued verb calls were running, and was ignored.');
    return;
  }
  if (!this.pendingVerbs) {
    this.pendingVerbs = Object.create(null);
    if (typeof queueMicrotask !== 'undefined') queueMicrotask(this.flushPendingVerbs);else Promise.resolve().then(this.flushPendingVerbs);
  }
  this.pendingVerbs[name] = run;
};

  sortColumn: (columnId: string, desc?: boolean) => void = (columnId: any, desc: any) => this.runVerb('sortColumn', () => {
  if (this.table) this.table.getColumn(columnId) && this.table.getColumn(columnId).toggleSorting(desc, false);
});

  clearSorting: () => void = () => this.runVerb('clearSorting', () => {
  if (this.table) this.table.resetSorting(true);
});

  getColumnDefs: () => ColumnDef<any, any, any>[] = () => this.columnDefs();

  // selection verbs (req-7) — drive table-core so the onRowSelectionChange funnel
  // emits the fresh state + selection-change.
  // D-07: in `single` mode only a clear (`false`) goes through — never select-all.
  toggleAllRows: (value?: boolean) => void = (value: any) => this.runVerb('toggleAllRows', () => {
  if (!this.table || !selectAllAllowed(this.selectionMode, value)) return;
  this.table.toggleAllRowsSelected(value);
});

  clearSelection: () => void = () => this.runVerb('clearSelection', () => {
  if (this.table) this.table.resetRowSelection(true);
});

  getSelectedRows: () => any[] = () => this.table ? this.table.getSelectedRowModel().rows.map((r: any) => r.original) : [];

  // pagination verbs.
  setPage: (index: number) => void = (index: any) => this.runVerb('setPage', () => {
  if (this.table) this.table.setPageIndex(index);
});

  setPageSize: (size: number) => void = (size: any) => this.runVerb('setPageSize', () => {
  if (this.table) this.table.setPageSize(size);
});

  // column-management verbs (req-8/9/10/11) — drive table-core so the funnels fire.
  toggleColumnVisibility: (columnId: string) => void = (columnId: any) => this.runVerb('toggleColumnVisibility', () => {
  if (this.table) {
    const c = this.table.getColumn(columnId);
    if (c && c.toggleVisibility) c.toggleVisibility();
  }
});

  // NOT `setColumnOrder`: a verb named `set<ModelProp>` collides with React's
  // auto-generated `setColumnOrder` useState setter for the `columnOrder` model
  // prop, and an $expose verb is PUBLIC-CONTRACT-PROTECTED from the React
  // deconfliction rename (ROZ524 — the rename target is the verb, which is
  // off-limits). So the public verb is `applyColumnOrder` (semantically: apply a
  // new column order). The other set* verbs (setPage/setPageSize) do NOT match
  // any model prop's setter, so they are collision-free.
  applyColumnOrder: (order: string[]) => void = (order: any) => this.runVerb('applyColumnOrder', () => {
  if (this.table) this.table.setColumnOrder(order);
});

  resetColumnSizing: () => void = () => this.runVerb('resetColumnSizing', () => {
  if (this.table) this.table.resetColumnSizing(true);
});

  // pinColumn: the verb that drives column.pin; distinct from the template handler
  // onPinColumn (no shadow — the deferred-items finding #4 collision check). `side` is
  // 'start' | 'end' | false; the legacy 'left' | 'right' map to them with the once-per-table
  // deprecation warning. Normalizing is load-bearing: table-core 9's column.pin() treats any
  // value other than 'start'/'end' as UNPIN, so a raw 'left' would silently unpin.
  pinColumn: (columnId: string, side: 'start' | 'end' | 'left' | 'right' | false) => void = (columnId: any, side: any) => this.runVerb('pinColumn', () => {
  if (this.table) {
    const c = this.table.getColumn(columnId);
    if (c && c.pin) c.pin(normalizePinSide(side, this.pinLegacyWarn));
  }
});

  // getRowIndexRelativeToPage(absRow?) — C1 (phase 63 wave-6) converter: an ABSOLUTE display-order
  // index (the focusCell/getActiveCell/active-cell-change space) → the PAGE-RELATIVE index. Mirrors
  // MUI getRowIndexRelativeToVisibleRows. With NO argument it converts the CURRENT active cell
  // (toPageRow(toAbsRow($data.activeRow)) collapses to $data.activeRow). In virtual mode
  // there is no page (windowing replaces pagination) → the windowed model IS the full model, so it
  // returns the absolute index unchanged. Collision-safe: no *-change event, prop, React auto-setter,
  // or inherited Lit DOM method named getRowIndexRelativeToPage (ROZ121/124/137 clear).
  getRowIndexRelativeToPage: (absRow?: number) => number = (absRow: any) => {
  const abs = absRow == null ? this.toAbsRow(this._activeRow.value) : Math.trunc(Number(absRow)) || 0;
  return this.toPageRow(abs);
};

  // C3 (phase 63 wave-9) — the PUBLIC Cut verb: copy the current cell range to the clipboard then
  // clear the source cells through the write-funnel (one writeData), delegating to cutRange (the
  // clipboardFill funnel that also backs the Ctrl+X shortcut). Reads the persisted $data range /
  // active cell, so it cuts the current selection even when the call arrives off a control that
  // moved DOM focus off the grid. Collision-safe: no `cut` event / model prop / React auto-setter /
  // inherited Lit DOM method named `cut` (ROZ121/124/137 clear) — `cut` is not on HTMLElement.
  cut: () => void = () => this.cutRange();

  // 260709-8ct (grid-wide undo/redo): NO pass-through wrapper lands here for
  // undo/redo/canUndo/canRedo/clearHistory. Unlike `cut` above (which delegates to a
  // differently-named clipboardFill export, `cutRange`), the undoHistory.rzts exports already
  // use the exact public verb names and are already component-scope (imported directly into
  // DataTable.rozie) — so DataTable.rozie's $expose references them BY NAME with zero
  // indirection. This file stays the seam for verbs that need a rename/adapter, not a mandatory
  // stop for every $expose entry.
  // Held view (`holdView`). refreshView() re-derives the view from the current filters and
  // sort and resets both mismatch counts. It works with holdView off too: it forces custom
  // filter/sort functions to re-run. table-core's filter and sort stages memoize on the
  // columnFilters/sorting array REFERENCES (not on the column defs or the functions), and
  // release() alone touches neither — so feed table-core SHALLOW COPIES of both arrays, which
  // invalidates those memos. The next reFeed restores the original references (one harmless
  // extra recompute). pendingViewChange is the component-scope `let` the active-cell follow
  // consumes.
  refreshView: () => void = () => {
  this.holdCtrl.release();
  this.pendingViewChange = true;
  if (!this.table) return;
  this.table.setOptions((p: any) => ({
    ...p,
    state: {
      ...p.state,
      columnFilters: [...(p.state.columnFilters || [])],
      sorting: [...(p.state.sorting || [])]
    }
  }));
  if (this.refreshRowModel) this.refreshRowModel();
};

  getViewState: () => DataTableViewState = () => this.holdCtrl.viewState(this.table);

  // interactionMode gate. 'grid' lights up roving nav; 'table' (default) is byte-behaviorally
  // identical to phase 48 (roles fall back to the literals, tabindex drops).
  isGrid = () => this.interactionMode === 'grid';

  // Role computeds (RESEARCH Pattern 4). The 'table' branch returns the EXACT phase-48
  // literal so 'table'-mode DOM is unchanged. Header cells keep 'columnheader' and rows keep
  // 'row'/'rowgroup' in BOTH modes (APG grid) — those stay static literals in the template.
  tableRole = () => this.isGrid() ? 'grid' : 'table';

  cellRole = () => this.isGrid() ? 'gridcell' : 'cell';

  // ── Cell addressing helpers (plain fns — no $computed alias trap; safe in template) ────
  // rowIndexOf: a body row's index over the visible model ($data.rows). tick() puts the read
  // in the fine-grained reactive scope (Solid/Lit) so the data-row marker re-derives on a
  // re-pull (reorder/filter) — matching visibleCellsFor's discipline.
  rowIndexOf = (row: any) => this.tick() >= 0 ? (this._rows.value || []).indexOf(row) : -1;

  // colIndexOf: a body cell's position in its row's visible cell list.
  colIndexOf = (row: any, cellCtx: any) => this.tick() >= 0 ? this.visibleCellsFor(row).indexOf(cellCtx) : -1;

  // headerColIndexOf: a header cell's position in its header group's leaf headers.
  headerColIndexOf = (hg: any, header: any) => (hg && hg.headers ? hg.headers : []).indexOf(header);

  // E-05 — a header's ABSOLUTE LEAF-column start index, which is NOT the same as its position
  // in the group's header array: a grouped header occupies ONE array slot but spans colSpan leaf
  // columns, so positions and leaf indices diverge the moment a header group exists. Walk the
  // group accumulating colSpan to the target. Window-independent by construction (a header's
  // leaf start is a full-model property), so both the windowed grid header and the plain
  // non-grid header can share it.
  headerLeafStart = (hg: any, header: any) => {
  const list = hg && hg.headers ? hg.headers : [];
  let leaf = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === header) return leaf;
    const h = list[i];
    leaf = leaf + (h && h.colSpan > 1 ? h.colSpan : 1);
  }
  return -1;
};

  // ── C1 (phase 63 wave-6) absolute-index bridge ─────────────────────────────────────────
  // The PUBLIC active-cell rowIndex (focusCell/getActiveCell/active-cell-change) is the ABSOLUTE
  // display-order position in getPrePaginatedRowModel().rows (filter+sort+expand applied, BEFORE
  // pagination/windowing), in BOTH paginated and virtual modes — reversing the old page-relative
  // paginated meaning. INTERNALLY $data.activeRow stays PAGE-RELATIVE in the non-virtual paginated
  // body (the data-row markers + the nav math index the page slice) and FULL-MODEL in virtual mode
  // (the wr.vi.index space). paginationRowOffset() bridges the two so the API speaks one absolute language.
  //   - virtual mode: activeRow is already the full pre-pagination index → offset 0.
  //   - non-virtual:  activeRow is page-relative → offset = pageIndex * pageSize.
  // 1.0 surface freeze §1 (one absolute row-index space): EVERY public row index — focusCell,
  // getActiveCell, active-cell-change, editCell, editRow, row-activate.index, getSelectedRange and
  // range-change — speaks this absolute space, in BOTH interaction modes (row-activate fires in
  // 'table' mode too), so the offset is NOT isGrid()-gated. pageIndex()/pageSize() read live
  // table-core state through the reactive tick (filterPaginationRowChrome), so this re-derives on
  // a page change.
  paginationRowOffset = () => this.rowsWindowed() ? 0 : this.pageIndex() * this.pageSize();

  // page-relative row → absolute (display-order) index, and back.
  toAbsRow = (pageRow: any) => pageRow + this.paginationRowOffset();

  toPageRow = (absRow: any) => absRow - this.paginationRowOffset();

  // The page that HOLDS an absolute row, and the row's page-relative index on it (non-windowed
  // paginated body). Shared by focusCell and editCell/editRow (openEditorAtAbs). Bounded by
  // absRowCount(), so under `manual` a row on a later server page maps to that page (G-01).
  pageOfAbsRow = (absRow: any) => locateAbsRow(absRow, this.pageIndex(), this.pageSize(), this.absRowCount());

  // A body row's ABSOLUTE display-order index = its page-relative index + the page offset. Drives
  // aria-rowindex on the non-virtual paginated body (B27); the virtual path uses wr.vi.index
  // directly (already absolute). Reactive via rowIndexOf's tick().
  absRowIndexOf = (row: any) => this.toAbsRow(this.rowIndexOf(row));

  // ── 1.0 §2: the ONE active-cell-change emit seam ─────────────────────────────────────────────
  // activeCellKey identifies a reported position: a body cell by its ABSOLUTE row + column, a
  // header cell by its level + column (a header has no body row). Every emit site routes through
  // emitActiveCellChange, which records the key in `reportedActiveCell` (a plain component `let`,
  // read fresh on all six — React hoists it to a ref). The click / Tab-in focusin path compares
  // against that key so a focus that lands on the cell the consumer was ALREADY told about (the
  // mousedown→focusin pair, a re-Tab onto the same cell, focusCell's own synchronous re-seat)
  // never emits a second time.
  activeCellKey = (isHeader: any, absRow: any, col: any, level: number | null = null) => isHeader ? 'h' + (level == null ? this.headerLeafLevel() : level) + ':' + col : absRow + ':' + col;

  emitActiveCellChange = (isHeader: any, absRow: any, col: any, level: number | null = null) => {
  this.reportedActiveCell = this.activeCellKey(isHeader, absRow, col, level);
  this.dispatchEvent(new CustomEvent<DataTableActiveCell>("active-cell-change", {
    detail: isHeader ? {
      rowIndex: null,
      colIndex: col,
      isHeader: true
    } : {
      rowIndex: absRow,
      colIndex: col,
      isHeader: false
    },
    bubbles: false,
    composed: false
  }));
};

  // Total filtered+sorted PRE-pagination row count — the clamp bound for an absolute focusCell.
  // In virtual mode $data.rows IS the full pre-pagination model (bodyRowCount suffices); in the
  // non-virtual paginated body $data.rows is only the page slice, so read the live model.
  prePaginationRowCount = () => {
  if (!this.table || this.rowsWindowed()) return this.bodyRowCount();
  const pm = this.table.getPrePaginatedRowModel();
  return pm && pm.rows ? pm.rows.length : this.bodyRowCount();
};

  // G-01: the size of the ABSOLUTE row space the public verbs address. Under `manual` table-core
  // holds only the fed page, so the pre-pagination model is one page long while pageIndex is the
  // server page; the bound is the consumer's `rowCount` when set, else what is known so far (the
  // pages before this one plus the fed rows). Client pagination and virtual mode: the
  // pre-pagination model.
  manualRowCount = () => {
  if (this.manual !== true || this.rowsWindowed()) return null;
  const rc = Number(this.rowCount);
  return this.rowCount != null && Number.isFinite(rc) && rc >= 0 ? Math.trunc(rc) : null;
};

  absRowCount = () => {
  if (this.manual !== true || this.rowsWindowed()) return this.prePaginationRowCount();
  const rc = this.manualRowCount();
  if (rc != null) return rc;
  return this.paginationRowOffset() + this.prePaginationRowCount();
};

  // Coerce + clamp a consumer-supplied ABSOLUTE row index (focusCell / editCell / editRow). Under
  // `manual` without `rowCount` the other server pages are unknown, so the index is clamped into
  // the FED page and never changes the page (spec Calls §4).
  clampAbsRow = (rowIndex: any) => {
  const n = Math.trunc(Number(rowIndex)) || 0;
  const lo = this.manual === true && !this.rowsWindowed() && this.manualRowCount() == null ? this.paginationRowOffset() : 0;
  const hi = this.absRowCount() - 1;
  return clamp(n, lo, hi < lo ? lo : hi);
};

  // G-01: drop a parked cross-page focusCell / editCell / editRow (pendingAbsTarget). Called by
  // every user or consumer intent: a key or click in the grid, a pager page change, another
  // focus / edit verb, cancelEditing, clearActiveCell.
  clearPendingAbsTarget = () => {
  this.pendingAbsTarget = null;
  this.pendingAbsFed = null;
};

  // Roving tabindex (RESEARCH Code Examples). Reads ONLY reactive $data (ROZ123-safe,
  // fine-grained-reactive). Returns null in 'table' mode → the bound numeric attribute
  // DROPS entirely (IN-01: on React via the `cellTabindex(...) ?? undefined` numeric-attr
  // emitter path landed in 4bec3b8e — NOT rozieAttr, which would string-widen tabIndex and
  // TS2322; the other five targets drop it via their own nullish-attr handling), keeping
  // 'table'-mode DOM clean. rowKey is the literal
  // '__header' for header cells or the String(bodyRowIndex) for body cells, so the active
  // header state (activeIsHeader) is addressable through the same computed.
  cellTabindex = (rowKey: any, colIndex: any, level = null) => {
  if (!this.isGrid()) return null;
  // B6: an empty / all-filtered grid (no body rows) must STILL be keyboard-reachable. Fall
  // the single roving tab-stop back to the FIRST leaf-header cell so the grid never has ZERO
  // tab-stops (a keyboard trap). Only the leaf-level header col 0 carries the tab-stop.
  if (this.bodyRowCount() === 0) {
    return rowKey === '__header' && colIndex === 0 && level === this.headerLeafLevel() ? 0 : -1;
  }
  // B12: when a header cell is active, address it by BOTH its level AND its colIndex so a
  // grouped multi-level header carries exactly ONE tab-stop. The pre-fix level-blind compare
  // lit BOTH the parent (level 0) and the leaf (level 1) at the same colIndex → multiple
  // tab-stops (the roving invariant broke under grouped headers).
  if (this._activeIsHeader.value) {
    if (rowKey !== '__header') return -1;
    return colIndex === this._activeColIndex.value && level === this._activeHeaderLevel.value ? 0 : -1;
  }
  const isActive = rowKey === String(this._activeRow.value) && colIndex === this._activeColIndex.value;
  return isActive ? 0 : -1;
};

  // ── Active-cell ring predicate (grid pointer §1, 260708-ni6) ───────────────────────────
  // isActiveCell mirrors cellTabindex's ACTIVE branch (the same (rowKey, colIndex, level)
  // address tuples the roving tabindex uses) but returns a BOOLEAN for the `.rdt-cell-active`
  // :class binding, and is STATE-DRIVEN — so the ring shows identically on click AND keyboard
  // (independent of :focus-visible, which browsers gate off for a mouse-focused non-text <td>).
  // It DELIBERATELY omits cellTabindex's B6 empty-grid / header-fallback branch: the ring must
  // NOT light on an empty grid's synthetic tab-stop (there is no real active cell there). Reads
  // ONLY reactive $data (ROZ123-safe, fine-grained). Returns false in 'table' mode so table-mode
  // markup is byte-behaviorally unchanged. Header cells are active only while activeIsHeader is
  // true (addressed by BOTH colIndex and level — a grouped multi-level header carries exactly one
  // ring); body cells only while activeIsHeader is false.
  isActiveCell = (rowKey: any, colIndex: any, level = null) => {
  if (!this.isGrid()) return false;
  if (this._activeIsHeader.value) {
    if (rowKey !== '__header') return false;
    return colIndex === this._activeColIndex.value && level === this._activeHeaderLevel.value;
  }
  if (rowKey === '__header') return false;
  return rowKey === String(this._activeRow.value) && colIndex === this._activeColIndex.value;
};

  // ── The focus SEAM (RESEARCH Pattern 1 + 3, req-6) ─────────────────────────────────────
  // resolveCellEl: index pair → DOM element, via a data-* attribute query off the stable
  // post-mount root. Uniform on all six, shadow-safe (the query runs from inside the
  // component's own scope). rowKey is the literal '__header' or a String(integer index) and
  // colIndex is an integer — NO consumer string is interpolated into the selector (T-49-01).
  // `level` is ANNOTATED, not just defaulted: an untyped `level = null` infers the param type as
  // `null`, so every header call site passing a real level (`lvl`, activeHeaderLevel) was a
  // TS2345 under the strict leaf typecheck (quick 260922-mkb — B-03 added one more such call).
  // G-07: a DataTable nested in a #detail panel renders its own [data-grid-cell]s INSIDE this
  // table. ownedByGrid(el): el belongs to THIS table (its nearest table root is gridRoot), not to a
  // nested one. foreignTableEvent(e): the event came from inside a nested table — every grid
  // handler returns on it, so keys, clicks and focus in the inner table never drive this one.
  // Walks the composed path (Lit: a nested table's events are retargeted to its host), stopping at
  // the table the handler is bound to.
  ownedByGrid = (el: any) => !!el && !!this.gridRoot && (!el.closest || el.closest('.rozie-data-table') === this.gridRoot);

  foreignTableEvent = (e: any) => {
  if (!e) return false;
  const ct = e.currentTarget;
  const own = ct && ct.classList && ct.classList.contains('rozie-data-table') ? ct : this.gridRoot;
  if (!own) return false;
  const ne = e.nativeEvent || e;
  const path = typeof ne.composedPath === 'function' ? ne.composedPath() : null;
  if (path && path.length) {
    for (let i = 0; i < path.length; i++) {
      const n = path[i];
      if (n === own) return false;
      if (n && n.classList && n.classList.contains('rozie-data-table')) return true;
    }
    return false;
  }
  const t = e.target;
  const root = t && t.closest ? t.closest('.rozie-data-table') : null;
  return !!root && root !== own;
};

  resolveCellEl = (rowKey: any, colIndex: any, level: number | null = null) => {
  if (!this.gridRoot) return null;
  // B12: a grouped multi-level header has MULTIPLE cells sharing data-row="__header" at the
  // same data-col-index across levels (parent vs leaf). Disambiguate header lookups by the
  // integer data-header-level so resolveCellEl('__header', 0) no longer returns the FIRST DOM
  // match (the parent) when the leaf is meant. level is an integer (NO consumer string is
  // interpolated — T-49-01 stays safe); body lookups pass level=null → the selector is
  // byte-unchanged.
  let sel = '[data-grid-cell][data-row="' + rowKey + '"][data-col-index="' + colIndex + '"]';
  if (rowKey === '__header' && level != null) sel = sel + '[data-header-level="' + level + '"]';
  // G-07: the first match that belongs to THIS table (a nested table's cells match too).
  const all = this.gridRoot.querySelectorAll(sel);
  for (let i = 0; i < all.length; i++) if (this.ownedByGrid(all[i])) return all[i];
  return null;
};

  // focusActiveCell: THE single DOM-focus-resolution path (req-6). Every focus change —
  // the D-04 entry cell here, and (plan 03) arrow nav / focusCell() / the data-change clamp —
  // routes through this one function, so a verifier can point to it and phase 53 windowing
  // hooks it without a rewrite. Accepts OPTIONAL explicit (nextRow,nextCol) so callers can
  // pass FRESH post-write locals (React ROZ138 / Angular signal async — pinned by plan 01);
  // falls back to $data when none passed. NEVER stores a DOM node (index-only state).
  // 260618-ao9 — params carry explicit `= null` defaults so the cross-target
  // emitters type them OPTIONAL (untyped params lower to REQUIRED `any`, making the
  // 2-arg `focusActiveCell(r, c)` call sites a TS2554 on React/Solid/Lit — a
  // pre-existing regression from the d7166c5e header-crossing `nextIsHeader` add).
  // The `= null` default reproduces the documented "falls back to $data when
  // omitted" contract: an omitted arg arrives as `null`, and the body's `== null`
  // checks already route those to the live `$data` value — behavior-identical.
  focusActiveCell = (nextRow = null, nextCol = null, nextIsHeader = null, nextLevel = null) => {
  if (!this.isGrid() || !this.gridRoot) return;
  // #9 focus-intent epoch: focusActiveCell is THE single seam every keyboard nav re-asserts
  // focus through, so it establishes a fresh "where focus should be" on every call — bump the
  // epoch here (BEFORE arming the virtual-scroll focusWhenReady poll below). A SUBSEQUENT
  // focusActiveCell (the next user nav) bumps again → any pending focusWhenReady captured the
  // OLD value → aborts instead of yanking focus back. The poll captures the POST-bump value so
  // a lone scroll-to-focus with no later nav still lands (epoch stable across its own frames).
  this.focusIntentEpoch = this.focusIntentEpoch + 1;
  const r = nextRow == null ? this._activeRow.value : nextRow;
  const c = nextCol == null ? this._activeColIndex.value : nextCol;
  // B12: thread the FRESH post-write header level (the grouped-header analog of the
  // nextIsHeader threading) so a leaf↔parent header move resolves the cell at the correct
  // level, never the async-stale $data.activeHeaderLevel re-read (React ROZ138 / Angular signal).
  const lvl = nextLevel == null ? this._activeHeaderLevel.value : nextLevel;
  // Thread the FRESH post-write isHeader flag (the plan-01-PROVEN contract): a header
  // crossing sets $data.activeIsHeader inside moveRow, but React's setState (ROZ138) and
  // Angular's signal write are async within one handler — re-reading $data.activeIsHeader
  // here returns the PRE-write value, resolving focus to the BODY cell instead of the
  // header. Callers pass the fresh isHeader local; falls back to $data when omitted.
  const header = nextIsHeader == null ? this._activeIsHeader.value : nextIsHeader;
  // ── phase 53 scroll-then-focus (D-12): when windowing AND the target body row and/or column
  // is OUTSIDE the rendered window, scroll it in first, then defer focus to AFTER the new
  // window commits (the double-rAF — a single rAF can fire before React's async commit, Pitfall
  // 4). Header cells and fully in-window cells keep the synchronous path below (table-mode /
  // non-windowed stay byte-stable). The guard reads the resolved `header` (NOT the raw
  // `nextIsHeader`) so an omitted-arg call while a header cell is active falls back to
  // $data.activeIsHeader and skips the scroll path.
  // Phase 87 87-06 (D-12): widened to the SECOND axis — colIsOutsideWindow(c)/colsWindowed()
  // mirror rowIsOutsideWindow(r)/rowsWindowed() exactly (both landed in windowing.rzts in
  // 87-04). Either axis being out triggers the scroll+poll; both scrollToIndex calls fire when
  // both are out, and the ONE existing poll below is reused unchanged — it already resolves the
  // target cell by BOTH (row, col) via resolveCellEl(String(r), c), so a cell that becomes
  // reachable via the column axis needs no new poll logic (per the plan's own key_links note).
  // B-03: the COLUMN axis applies to HEADER cells too. This guard used to be `!header &&
  // (rowOut || colOut)`, so a header-active move to an off-window column never scrolled it in:
  // `resolveCellEl` returned null, focus froze on the old `<th>` while the state and the ring
  // ran away to a column with no DOM node, and `cellTabindex` then reported 0 for an unrendered
  // cell — leaving the grid with ZERO `tabindex="0"` cells and no way back in with Tab. Header
  // rows genuinely have no ROW-axis window (headers are not row-virtualized), so the row half
  // stays body-only; only the column half widens.
  const rowOut = this.rowsWindowed() && this.virtualizer && this.rowIsOutsideWindow(r);
  const colOut = this.colsWindowed() && this.colVirtualizer && this.colIsOutsideWindow(c);
  const rowScroll = !header && rowOut;
  if (rowScroll || colOut) {
    if (rowScroll) this.virtualizer.scrollToIndex(r, {
      align: 'center'
    });
    if (colOut) this.colVirtualizer.scrollToIndex(c, {
      align: 'center'
    });
    // Bounded rAF-poll-until-cell-present (D-12): scrollToIndex → virtual-core onChange → windowVer
    // bump → the framework commits the scrolled-in row/column. On React that commit is async
    // (setState → reconcile) and for a far scroll (e.g. row 4000, or col 55 on a 60-col table)
    // spans several frames — a one-shot double-rAF fires BEFORE resolveCellEl can find the cell,
    // so focus is silently lost (the deterministic React off-window-focus failure). Poll
    // resolveCellEl for up to ~30 frames: the five fast-committing targets resolve on the first
    // attempt (behavior unchanged), React retries across the few frames its async commit needs.
    // The poll ONLY focuses (never measures), so it cannot re-introduce the remeasure-vs-scroll
    // fight. Inside the rowOut||colOut guard only.
    let focusAttempts = 0;
    // #9: capture the epoch AFTER this call's own bump (above) so the poll never aborts itself
    // (its captured value equals the current epoch). A LATER focusActiveCell / focusCell /
    // active-cell-moving focusin bumps the epoch → the check below aborts this stale poll.
    const myEpoch = this.focusIntentEpoch;
    const focusWhenReady = () => {
      // A newer focus intent superseded this poll — abort WITHOUT focusing (the user has since
      // navigated / clicked elsewhere; re-focusing this off-window target would yank focus back).
      if (this.focusIntentEpoch !== myEpoch) return;
      // B-03: resolve with the SAME key the synchronous path below uses, so the poll can
      // find a header cell. `String(r)` alone addresses body rows only.
      const el = this.resolveCellEl(header ? '__header' : String(r), c, header ? lvl : null);
      if (el) {
        el.focus();
        return;
      }
      focusAttempts = focusAttempts + 1;
      if (focusAttempts >= 30) return;
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focusWhenReady);else setTimeout(focusWhenReady, 16);
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focusWhenReady);else setTimeout(focusWhenReady, 0);
    return;
  }
  const rowKey = header ? '__header' : String(r);
  const el = this.resolveCellEl(rowKey, c, header ? lvl : null);
  if (el) el.focus();
};

  // ══ Grid keyboard navigation (phase 49 plan 03 — RESEARCH Pattern 5 + the delegated handler) ═══
  // The nav model is plain ARRAY-INDEX MATH over the VISIBLE model. table-core has already
  // done the hard part: $data.rows (body) and $data.headerGroups (header) hold the visible,
  // reordered, pinned cell set (row.getVisibleCells() / getHeaderGroups()) — hidden columns
  // are ALREADY ABSENT, reorder/pinning is ALREADY REFLECTED (REQ-7). There is NO separate
  // "compute visible order" step. Every index is clamped to [0,max] so an out-of-range key
  // never throws or builds an injection-shaped selector (Security V5 / T-49-03).
  // IN-01: aria-rowcount for the NON-VIRTUAL table. The virtual table binds $data.rows.length
  // (the full pre-pagination model). For the non-virtual path $data.rows is the PAGINATED slice,
  // so report the FILTERED (pre-pagination) total instead — the count AT users need to know "row N
  // of TOTAL". Falls back to $data.rows.length pre-mount (table is null until $onMount).
  // NB the helper is named `totalRowCount`, NOT `ariaRowCount`: `ariaRowCount` is an inherited
  // HTMLElement ARIA-reflected property (`Element.ariaRowCount: string`), so a same-named method
  // becomes a class field that shadows it on Lit → TS2416 cascades to EVERY @property decorator
  // (the `valueOf`/`nodeType` inherited-DOM-member collision class, authoring playbook §6).
  // A-04: under `manual` the filtered row model is NOT the total — table-core holds only the
  // page the consumer handed it, so getFilteredRowModel().rows.length is the PAGE SIZE. The
  // server-side total lives in the props the consumer passes for exactly this purpose
  // (`rowCount`, else `pageCount`), which is also table-core's own precedence for getPageCount()
  // (explicit pageCount wins, else ⌈rowCount / pageSize⌉). Taking them here keeps aria-rowcount
  // consistent with bodyAriaRowIndex, which already offsets by pageIndex * pageSize and would
  // otherwise hand a screen reader an index LARGER than the advertised count on any page past
  // the first. `pageCount * pageSize` is an upper bound (the last page is usually partial) —
  // an over-count is the safe direction: an aria-rowindex can never exceed it.
  // With `manual` and NEITHER count set, table-core pins getCanNextPage() to false, so pageIndex
  // stays 0, the offset is 0 and page-slice-as-total is self-consistent; we leave it alone.
  totalRowCount = () => {
  if (!this.table) return (this._rows.value || []).length;
  if (this.manual === true) {
    if (this.rowCount != null) return this.rowCount;
    if (this.pageCount != null) return this.pageCount * this.pageSize();
  }
  const fm = this.table.getFilteredRowModel();
  return fm && fm.rows ? fm.rows.length : (this._rows.value || []).length;
};

  // ── A11y row bookkeeping (#13): consistent aria-rowindex / aria-rowcount ──────────────
  // WAI-ARIA: when aria-rowcount is set on the grid/table, EVERY row (header rows + body rows)
  // must carry an aria-rowindex, and aria-rowcount must equal the total number of rows INCLUDING
  // the header rows. Before this fix aria-rowcount was set unconditionally to totalRowCount() but
  // aria-rowindex was grid-only — so a paginated 'table'-mode grid advertised e.g. rowcount=100
  // while its 10 visible rows carried NO index (SR announced "row 1..10 of 100" on the LAST page).
  //   headerRowCount = the columnheader rows ($data.headerGroups — a grouped/multi-level header is
  //     >1; the role="presentation" filter row is NOT a row and is excluded).
  //   gridAriaRowCount = header rows + the FILTERED pre-pagination data total → equals the largest
  //     aria-rowindex any body row carries, so count and indices are always mutually consistent.
  // NB the helpers are gridAriaRowCount / bodyAriaRowIndex, NOT ariaRowCount / ariaRowIndex: the
  // latter collide with the inherited HTMLElement.ariaRowCount / .ariaRowIndex reflected properties
  // on Lit (TS2416 — the same inherited-DOM-member collision class as totalRowCount's rename note).
  headerRowCount = () => (this._headerGroups.value || []).length;

  // Surface freeze §10: the empty-state row renders when no body row survives the filters and
  // `loading` is off. It is a real row to assistive tech, so it carries aria-rowindex
  // (headerRowCount() + 1) and counts toward aria-rowcount while it renders. It also needs at
  // least one built column to span: before the engine has built its header and rows (React runs
  // the build in a post-paint effect, and <Column> children register after the first render on
  // React/Solid/Lit) the body is empty only because nothing is built yet, and showing "No rows"
  // there flashed the empty state for a frame or two on a table that has data.
  emptyRowShown = () => this.bodyRowCount() === 0 && !this.loading && this.visibleColCount() > 0;

  gridAriaRowCount = () => this.headerRowCount() + this.totalRowCount() + (this.emptyRowShown() ? 1 : 0);

  // Page offset for aria-rowindex (works in BOTH 'table' and 'grid' mode, like
  // paginationRowOffset(); this one skips the rowsWindowed() check). In the non-virtual body
  // $data.rows is only the page slice, so a data row's ABSOLUTE index = its page-relative
  // rowIndexOf + this offset. Virtual mode never reaches here (that body uses wr.vi.index).
  ariaPageOffset = () => this.table ? this.pageIndex() * this.pageSize() : 0;

  // A non-virtual body row's 1-based aria-rowindex: the header rows come first (headerRowCount),
  // then the absolute (page-aware) 0-based data index, +1 to 1-base it. Present in BOTH modes so
  // it is always consistent with gridAriaRowCount. The virtual body binds
  // `headerRowCount() + wr.vi.index + 1` inline (wr.vi.index is already the absolute full-model index).
  bodyAriaRowIndex = (row: any) => this.headerRowCount() + this.rowIndexOf(row) + this.ariaPageOffset() + 1;

  // ── E-05: the COLUMN-axis twin of gridAriaRowCount / bodyAriaRowIndex ────────────────
  // WAI-ARIA: when aria-colcount is set, every cell must carry an aria-colindex and the count
  // must equal the largest index any cell declares. The row axis has had this since #13; the
  // column axis had NOTHING repo-wide (0 occurrences of aria-colcount/aria-colindex), which
  // matters most under column windowing — the rendered <td>s are a WINDOW, so without an
  // explicit index a screen reader counts the window and announces "column 3 of 6" while the
  // user sits in absolute column 41.
  //
  // The index space is `visibleCellsFor(row)` / the header group's leaf headers — the same one
  // `colIndexOf` and `data-col-index` already use, INCLUDING the auto-injected select/expander
  // chrome columns (they are real columns in that list). `visibleColCount()` counts the same
  // list, so count and indices are mutually consistent by construction.
  //
  // NB named gridAriaColCount, NOT ariaColCount: `Element.ariaColCount` / `.ariaColIndex` are
  // inherited ARIA-reflected properties, so a same-named method becomes a Lit class field that
  // shadows them → TS2416 cascading to every @property decorator. Exactly the rename discipline
  // totalRowCount / gridAriaRowCount / bodyAriaRowIndex already document above.
  gridAriaColCount = () => this.visibleColCount();

  // Column count = the visible cell list length (uniform header+body in a flat grid). Reads
  // $data.rows (reactive) so it is fine-grained-correct on Solid/Lit; falls back to the
  // header leaf count when there are no body rows.
  visibleColCount = () => {
  // NB: local is `rowList` (NOT `rows`) — the React emitter lowers `$data.rows` to the bare
  // state binding `rows`, so a `const rows = $data.rows` self-shadows it (TS2448 TDZ). Same
  // self-shadow class as the deconflictPropShadows finding; avoid the $data-key name as a local.
  const rowList = this._rows.value || [];
  if (rowList.length) return rowList[0].getVisibleCells().length;
  const hg = this._headerGroups.value || [];
  return hg.length ? (hg[hg.length - 1].headers || []).length : 0;
};

  bodyRowCount = () => (this._rows.value || []).length;

  // ── Multi-level (grouped) header addressing (B12) ──────────────────────────────────────
  // $data.headerGroups is ordered top→bottom; the LEAF header row (the one adjacent to the
  // body) is the LAST group. The roving active-header state carries activeHeaderLevel (the
  // group index) alongside activeColIndex (the index within THAT level's headers) so the
  // single-tab-stop invariant + ArrowUp parent-resolution span every header level — a flat
  // grid has one level (leafLevel 0), so the table-mode/flat path is unchanged.
  headerLeafLevel = () => {
  const hg = this._headerGroups.value || [];
  return hg.length ? hg.length - 1 : 0;
};

  // #10: the number of header cells AT a given level. A grouped PARENT level may have FEWER
  // headers than there are leaf columns (one parent spans several leaves), so horizontal nav on a
  // non-leaf header must clamp against THIS count — not visibleColCount() (the leaf-column count),
  // which would let ArrowRight/End overrun into a phantom (null) cell → focus dropped to <body>.
  // Degenerate cases (no headerGroups, level out of range) fall back to visibleColCount() so the
  // clamp is never negative or NaN. The LEAF level's count equals visibleColCount() (one header per
  // visible leaf column), so leaf-header + body horizontal nav is byte-behaviorally unchanged.
  headerCountAtLevel = (level: any) => {
  const hg = this._headerGroups.value || [];
  if (!hg.length) return this.visibleColCount();
  const grp = level >= 0 && level < hg.length ? hg[level] : null;
  if (!grp || !grp.headers) return this.visibleColCount();
  return grp.headers.length;
};

  headerAt = (level: any, colIndex: any) => {
  const hg = this._headerGroups.value || [];
  const grp = hg[level];
  if (!grp || !grp.headers) return null;
  return grp.headers[colIndex] || null;
};

  // ArrowUp from a (level, colIndex) leaf/child header → the index of its PARENT header in the
  // level above (the parent column that spans it, via table-core header.column.parent). -1 when
  // there is no real parent (already at the top, or a placeholder with no group) → the caller
  // keeps the active header where it is.
  parentHeaderColIndex = (level: any, colIndex: any) => {
  if (level <= 0) return -1;
  const h = this.headerAt(level, colIndex);
  if (!h || !h.column || !h.column.parent) return -1;
  const parentId = h.column.parent.id;
  const hg = this._headerGroups.value || [];
  const pg = hg[level - 1];
  if (!pg || !pg.headers) return -1;
  for (let i = 0; i < pg.headers.length; i++) {
    const ph = pg.headers[i];
    if (ph && ph.column && ph.column.id === parentId) return i;
  }
  return -1;
};

  // ArrowDown from a (level, colIndex) GROUP header → the index of its FIRST child header in the
  // level below (via table-core column.columns). -1 when the header has no child columns (a leaf)
  // → the caller drops into the body instead.
  firstChildHeaderColIndex = (level: any, colIndex: any) => {
  const h = this.headerAt(level, colIndex);
  if (!h || !h.column) return -1;
  const kids = h.column.columns || [];
  if (!kids.length) return -1;
  const childId = kids[0].id;
  const hg = this._headerGroups.value || [];
  const cg = hg[level + 1];
  if (!cg || !cg.headers) return -1;
  for (let i = 0; i < cg.headers.length; i++) {
    const ch = cg.headers[i];
    if (ch && ch.column && ch.column.id === childId) return i;
  }
  return -1;
};

  // ── Nav helpers: compute the NEXT indices into LOCAL consts, write $data from them, and
  // RETURN the fresh locals so the caller threads the SAME values into BOTH focusActiveCell
  // AND the active-cell-change emit. NEVER re-read $data.activeRow/activeColIndex after the
  // write (React setState is async — ROZ138 — the re-read binds the PRE-write value; Angular
  // signal writes are async too — both proven live by plan 01's probe). ──────────────────────
  // ArrowRight/Left — clamp colIndex over [0, visibleColCount()-1] (no wrap; hidden cols
  // already excluded from the visible list per REQ-7).
  moveCol = (delta: any) => {
  // #10: when a grouped PARENT header is active, clamp against the header count AT THE ACTIVE
  // LEVEL (which may be fewer than the leaf-column count) so ArrowRight never overruns onto a
  // phantom cell past that level's headers. Body cells + the leaf header level keep visibleColCount().
  const count = this._activeIsHeader.value ? this.headerCountAtLevel(this._activeHeaderLevel.value) : this.visibleColCount();
  const max = count - 1;
  const nextCol = clamp(this._activeColIndex.value + delta, 0, max < 0 ? 0 : max);
  this._activeColIndex.value = nextCol;
  return nextCol;
};

  // ArrowUp/Down + PageUp/Down — cross the header boundary and clamp at body edges (no
  // page-cross per D-06/REQ-7). Returns { row, isHeader } fresh locals.
  //  - From the header, ArrowDown (delta>0) drops into body row 0 (activeIsHeader=false).
  //  - From body row 0, ArrowUp (delta<0) crosses into the header (activeIsHeader=true).
  //  - PageUp/Down jump by ±GRID_PAGE_STEP, clamped to the current page bounds (no cross).
  moveRow = (delta: any) => {
  const lastRow = this.bodyRowCount() - 1;
  const maxRow = lastRow < 0 ? 0 : lastRow;
  const leafLevel = this.headerLeafLevel();
  if (this._activeIsHeader.value) {
    if (delta > 0) {
      // B12 — Down: from a PARENT header level, descend to its FIRST child leaf header (one
      // level down); from the LEAF header level, drop into the body (row 0). A header-level
      // move re-targets activeColIndex (parent↔child column indices differ), so the fresh
      // col is RETURNED for the caller to thread into the focus seam (NOT re-read from $data).
      if (this._activeHeaderLevel.value < leafLevel) {
        const childCol = this.firstChildHeaderColIndex(this._activeHeaderLevel.value, this._activeColIndex.value);
        if (childCol >= 0) {
          const nextLevel = this._activeHeaderLevel.value + 1;
          this._activeHeaderLevel.value = nextLevel;
          this._activeColIndex.value = childCol;
          return {
            row: this._activeRow.value,
            col: childCol,
            isHeader: true,
            level: nextLevel
          };
        }
      }
      // At the leaf header: an empty grid has no body to drop into → stay put.
      if (this.bodyRowCount() === 0) return {
        row: this._activeRow.value,
        col: this._activeColIndex.value,
        isHeader: true,
        level: this._activeHeaderLevel.value
      };
      // B17: crossing from the leaf header INTO the body consumes ONE step; the REMAINING
      // (delta-1) continues the descent, so PageDown (delta=GRID_PAGE_STEP) lands a real
      // page-down body row, NOT row 0 (== ArrowDown). ArrowDown (delta=1) still lands row 0
      // (delta-1 = 0); clamped to the page-last body row.
      const landRow = clamp(delta - 1, 0, maxRow);
      this._activeIsHeader.value = false;
      this._activeRow.value = landRow;
      return {
        row: landRow,
        col: this._activeColIndex.value,
        isHeader: false,
        level: 0
      };
    }
    // B12 — Up: from the leaf (or any non-top) header level, ascend to the PARENT header that
    // spans the active column; at the top level (or no real parent) stay put. The parent col
    // index differs from the leaf's, so the fresh col is RETURNED (threaded into focus).
    const parentCol = this.parentHeaderColIndex(this._activeHeaderLevel.value, this._activeColIndex.value);
    if (parentCol >= 0) {
      const nextLevel = this._activeHeaderLevel.value - 1;
      this._activeHeaderLevel.value = nextLevel;
      this._activeColIndex.value = parentCol;
      return {
        row: this._activeRow.value,
        col: parentCol,
        isHeader: true,
        level: nextLevel
      };
    }
    return {
      row: this._activeRow.value,
      col: this._activeColIndex.value,
      isHeader: true,
      level: this._activeHeaderLevel.value
    };
  }
  // In the body: an upward move from row 0 crosses into the LEAF header level (the header row
  // adjacent to the body). The body col index aligns 1:1 with the leaf header col index, so
  // activeColIndex carries over unchanged.
  if (delta < 0 && this._activeRow.value === 0) {
    this._activeIsHeader.value = true;
    this._activeHeaderLevel.value = leafLevel;
    return {
      row: this._activeRow.value,
      col: this._activeColIndex.value,
      isHeader: true,
      level: leafLevel
    };
  }
  const nextRow = clamp(this._activeRow.value + delta, 0, maxRow);
  this._activeRow.value = nextRow;
  this._activeIsHeader.value = false;
  return {
    row: nextRow,
    col: this._activeColIndex.value,
    isHeader: false,
    level: 0
  };
};

  // Home/End within the current row → col 0 / max. Returns the fresh colIndex.
  gotoColEdge = (toEnd: any) => {
  // #10: End on a grouped PARENT header lands on that level's LAST header (headerCountAtLevel-1),
  // not the leaf-column max — otherwise the ring strands on a phantom cell past the level's
  // headers. Home is index 0 either way. Body cells + the leaf header level keep visibleColCount().
  const count = this._activeIsHeader.value ? this.headerCountAtLevel(this._activeHeaderLevel.value) : this.visibleColCount();
  const max = count - 1;
  const nextCol = toEnd ? max < 0 ? 0 : max : 0;
  this._activeColIndex.value = nextCol;
  return nextCol;
};

  // gotoRowEdge(toEnd): the §8 (260709-3qt) Ctrl+ArrowUp/Down vertical region-edge jump — move the
  // active cell to the data-region row edge (row 0 / last body row) in the CURRENT column, mirroring
  // gotoColEdge's horizontal edge jump. Body cells only (the caller gates on !activeIsHeader); always
  // lands in the body (activeIsHeader=false). Returns the fresh row index for the shared focus seam.
  gotoRowEdge = (toEnd: any) => {
  const lastRow = this.bodyRowCount() - 1;
  const nextRow = toEnd ? lastRow < 0 ? 0 : lastRow : 0;
  this._activeRow.value = nextRow;
  this._activeIsHeader.value = false;
  return nextRow;
};

  // Ctrl+Home → first body cell (0,0); Ctrl+End → last body cell (lastRow,max). Returns the
  // fresh { row, col } locals. Both land in the body (activeIsHeader=false).
  gotoStart = () => {
  this._activeIsHeader.value = false;
  this._activeRow.value = 0;
  this._activeColIndex.value = 0;
  return {
    row: 0,
    col: 0
  };
};

  gotoEnd = () => {
  const lastRow = this.bodyRowCount() - 1;
  const maxRow = lastRow < 0 ? 0 : lastRow;
  const max = this.visibleColCount() - 1;
  const maxCol = max < 0 ? 0 : max;
  this._activeIsHeader.value = false;
  this._activeRow.value = maxRow;
  this._activeColIndex.value = maxCol;
  return {
    row: maxRow,
    col: maxCol
  };
};

  // Resolve the active cell element (for the in-cell trap) — uses the same data-* query as
  // the focus seam. rowKey is the literal '__header' or String(integer) — no consumer string.
  currentCellEl = () => {
  const rowKey = this._activeIsHeader.value ? '__header' : String(this._activeRow.value);
  return this.resolveCellEl(rowKey, this._activeColIndex.value, this._activeIsHeader.value ? this._activeHeaderLevel.value : null);
};

  // Enter/F2 → enter interaction mode: focus the active cell's FIRST interactive control
  // (D-07 — uniform for header sort buttons and body controls; Enter does NOT sort directly).
  // No-op (stay in navigation mode) if the cell has no focusable control.
  // True when the active cell holds its own focusable controls (a link, a button, a drop-in
  // widget). Enter then ENTERS them (enterControl) rather than activating the row (row-activate).
  activeCellHasControls = () => focusables(this.currentCellEl()).length > 0;

  enterControl = () => {
  const cellEl = this.currentCellEl();
  const list = focusables(cellEl);
  if (!list.length) return;
  this._activeInControl.value = true;
  list[0].focus();
};

  // Cycle focus among the controls WITHIN the active cell (D-08 focus containment) — Tab
  // forward / Shift+Tab backward, wrapping at the ends. Uses the plan-01-PROVEN per-target
  // activeElement read: gridRoot.getRootNode().activeElement is the UNIFORM correct read on
  // ALL SIX (document in light DOM; the shadow root on Lit). Reuse verbatim — do NOT re-derive.
  cycleWithinCell = (cellEl: any, forward: any) => {
  const list = focusables(cellEl);
  if (!list.length) return;
  const active = this.gridRoot ? this.gridRoot.getRootNode().activeElement : null;
  const cur = list.indexOf(active);
  let i = cur < 0 ? 0 : forward ? cur + 1 : cur - 1;
  if (i >= list.length) i = 0;
  if (i < 0) i = list.length - 1;
  list[i].focus();
};

  // THE single delegated keydown handler (RESEARCH "Single delegated keydown handler"). Wired
  // as ONE keydown listener on the <table> root — NOT per-cell, NOT with .stop/.prevent modifiers (the
  // Angular .stop-in-@for hoist bug, F5/ROZ723). e.preventDefault() is called IMPERATIVELY for
  // handled keys. Each nav helper writes $data and RETURNS the fresh post-write locals; those
  // SAME locals feed BOTH focusActiveCell AND the active-cell-change emit (no $data re-read).
  onGridKeyDown = (e: any) => {
  if (!this.isGrid() || !e) return;
  // G-07: a key in a nested table (a DataTable inside #detail) is that table's, not ours.
  if (this.foreignTableEvent(e)) return;
  // C-17 / B-09c: a key that is part of an IME composition belongs to the IME.
  if (this.isComposingKey(e)) return;
  // A type-to-edit editor is opening and focus has not reached it yet: the key belongs to it.
  if (this.typeAheadKey(e)) return;
  // 1.0 §1: a user/consumer intent cancels a parked cross-page focusCell/editCell/editRow (internal focus
  // re-seats do NOT — they never reach here).
  this.clearPendingAbsTarget();
  this.pointerCellPending = null;
  const key = e.key;
  // Editing mode (phase 51, Pitfall 5): an OPEN editor owns Tab/Enter/Escape (+ caret keys)
  // via its local onEditorKeyDown handler. This top check (BEFORE activeInControl) returns
  // early so the grid nav keymap never hijacks an arrow/Tab/Enter while editing — the three
  // modes (editing / in-control / navigation) stay mutually exclusive and ordered.
  if (this._editingRow.value >= 0) return;
  // Full-row edit (phase 51 req-6): an OPEN row editor owns Enter/Escape/Tab via the cell
  // editors' local onEditorKeyDown. Return early (before activeInControl) so the grid nav
  // keymap never hijacks while a row is in edit — the three modes stay mutually exclusive.
  if (this._editingRowIndex.value != null) return;
  // Interaction mode (D-08): Tab cycles within the cell, Escape exits. Focus containment.
  if (this._activeInControl.value) {
    if (key === 'Escape') {
      e.preventDefault();
      this._activeInControl.value = false;
      // Return focus to the OWNING cell (no move happened) — pass the current indices
      // explicitly (the React-emitted seam types both params as required; a zero-arg call
      // is TS2554). Reading $data here is safe: no write to activeRow/activeColIndex precedes it.
      this.focusActiveCell(this._activeRow.value, this._activeColIndex.value);
    } else if (key === 'Tab') {
      e.preventDefault();
      this.cycleWithinCell(this.currentCellEl(), !e.shiftKey);
    }
    return;
  }
  // WR-05: in navigation mode, only hijack arrow/Home/End/Page keys when focus is ON a
  // grid cell. An inner control reached WITHOUT Enter (e.g. a header filter <input> the
  // user clicked into directly, or a per-cell control tabbed/clicked to) must keep its
  // NATIVE key behavior — caret movement, option cycling, etc. e.target is the deepest
  // focused node; if it is not itself a [data-grid-cell], let the event pass through.
  const tgt = e.target;
  if (!tgt || !tgt.hasAttribute || !tgt.hasAttribute('data-grid-cell')) return;
  // Navigation mode — compute fresh locals, write $data inside the helper, thread them out.
  // nextIsHeader is threaded alongside nextRow/nextCol so the focus seam never re-reads the
  // async-stale $data.activeIsHeader after a header crossing (React ROZ138 / Angular signal —
  // plan-01 Pitfall 2). moveRow returns the fresh { row, isHeader }; every other branch lands
  // in the body (isHeader = false). WR-06: snapshot the PRE-move indices so the emit below
  // fires ONLY on a real move (a clamped no-op edge move leaves them identical).
  const prevRow = this._activeRow.value;
  const prevCol = this._activeColIndex.value;
  const prevIsHeader = this._activeIsHeader.value;
  const prevLevel = this._activeHeaderLevel.value;
  let nextRow = prevRow;
  let nextCol = prevCol;
  let nextIsHeader = prevIsHeader;
  // B12: the fresh post-write header LEVEL (the grouped-header analog of nextIsHeader) is
  // threaded into the focus seam so a leaf↔parent header move lands focus at the correct
  // level. moveRow returns it; the non-vertical branches keep the pre-move level.
  let nextLevel = prevLevel;
  // ── Cell-range extend (phase 51 req-7 / D-07) — Shift+Arrow extends the rectangle from
  // the active cell's leading edge. Tested BEFORE the plain arrows (a Shift+Arrow must NOT
  // fall through to a plain navigation move). Body cells only (no range from a header). The
  // extendRange call owns focus + the range-change emit, so return immediately. ──────────
  // ── §8 (260709-3qt) Ctrl/Cmd+Arrow — jump the active cell to the data-region edge (plain
  // Ctrl) or EXTEND the range to that edge (Ctrl+Shift). Body cells only (a header-active
  // Ctrl+Arrow falls through to the plain-arrow branches unchanged). Tested BEFORE the
  // Shift+Arrow / plain-arrow cascade so the modifier combo is matched first. preventDefault
  // suppresses the browser's native Ctrl+Arrow scroll/word-jump. The Ctrl+Shift branch owns
  // extendRange's focus + range-change emit (returns); the plain-Ctrl branch sets the fresh
  // nextRow/nextCol locals and FALLS THROUGH to the shared focus seam (like Ctrl+Home/End). ──
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && !this._activeIsHeader.value && (key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight')) {
    e.preventDefault();
    // B-04: measured from the range's FOCUS corner, which is what extendRange moves — not
    // from the active cell, which a drag-select or Ctrl+A leaves somewhere else entirely.
    if (key === 'ArrowUp') this.extendRange(-this.rangeFocusRow(), 0);else if (key === 'ArrowDown') this.extendRange(this.bodyRowCount() - 1 - this.rangeFocusRow(), 0);else if (key === 'ArrowLeft') this.extendRange(0, -this.rangeFocusCol());else this.extendRange(0, this.visibleColCount() - 1 - this.rangeFocusCol());
    return;
  } else if ((e.ctrlKey || e.metaKey) && !this._activeIsHeader.value && (key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight')) {
    e.preventDefault();
    this.clearRange();
    if (key === 'ArrowUp') {
      nextRow = this.gotoRowEdge(false);
      nextIsHeader = false;
    } else if (key === 'ArrowDown') {
      nextRow = this.gotoRowEdge(true);
      nextIsHeader = false;
    } else if (key === 'ArrowLeft') {
      nextCol = this.gotoColEdge(false);
    } else {
      nextCol = this.gotoColEdge(true);
    }
  } else if (key === 'ArrowRight' && e.shiftKey && !this._activeIsHeader.value) {
    e.preventDefault();
    this.extendRange(0, 1);
    return;
  } else if (key === 'ArrowLeft' && e.shiftKey && !this._activeIsHeader.value) {
    e.preventDefault();
    this.extendRange(0, -1);
    return;
  } else if (key === 'ArrowDown' && e.shiftKey && !this._activeIsHeader.value) {
    e.preventDefault();
    this.extendRange(1, 0);
    return;
  } else if (key === 'ArrowUp' && e.shiftKey && !this._activeIsHeader.value) {
    e.preventDefault();
    this.extendRange(-1, 0);
    return;
  } else if (key === 'ArrowRight') {
    e.preventDefault();
    this.clearRange();
    nextCol = this.moveCol(1);
  } else if (key === 'ArrowLeft') {
    e.preventDefault();
    this.clearRange();
    nextCol = this.moveCol(-1);
  } else if (key === 'ArrowDown') {
    e.preventDefault();
    this.clearRange();
    const m = this.moveRow(1);
    nextRow = m.row;
    nextCol = m.col;
    nextIsHeader = m.isHeader;
    nextLevel = m.level;
  } else if (key === 'ArrowUp') {
    e.preventDefault();
    this.clearRange();
    const m = this.moveRow(-1);
    nextRow = m.row;
    nextCol = m.col;
    nextIsHeader = m.isHeader;
    nextLevel = m.level;
  } else if (key === 'PageDown') {
    e.preventDefault();
    const m = this.moveRow(this.GRID_PAGE_STEP);
    nextRow = m.row;
    nextCol = m.col;
    nextIsHeader = m.isHeader;
    nextLevel = m.level;
  } else if (key === 'PageUp') {
    e.preventDefault();
    const m = this.moveRow(-this.GRID_PAGE_STEP);
    nextRow = m.row;
    nextCol = m.col;
    nextIsHeader = m.isHeader;
    nextLevel = m.level;
  } else if (key === 'Home') {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const s = this.gotoStart();
      nextRow = s.row;
      nextCol = s.col;
      nextIsHeader = false;
    } else {
      nextCol = this.gotoColEdge(false);
    }
  } else if (key === 'End') {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const en = this.gotoEnd();
      nextRow = en.row;
      nextCol = en.col;
      nextIsHeader = false;
    } else {
      nextCol = this.gotoColEdge(true);
    }
  }
  // ── Clipboard (phase 51 req-8 / D-03) — Ctrl/Cmd+C copies the range as TSV; Ctrl/Cmd+V
  // pastes TSV into the range under the D-03 skip rule. Placed BEFORE the printable-key
  // edit-entry branch (which excludes ctrl/meta) so the shortcuts are never swallowed as a
  // type-to-edit char. Copy/paste act on the whole range (or the single active cell). B11:
  // gated by clipboardActiveAllowed() (== !activeIsHeader) so a header-active Ctrl+C/Ctrl+V
  // falls through to NATIVE behavior — never preventDefault'd, never a silent body mutation
  // (copyRange/pasteRange also self-guard; the verb guard is what plan 63-09's Cut reuses). ──
  // B-07: `clipboardWriteAvailable()` / `clipboardReadAvailable()` are part of the BRANCH
  // CONDITION, not a guard inside the verb. preventDefault ran first and copyRange/pasteRange
  // then returned early when `navigator.clipboard` was absent — an insecure `http://` origin, a
  // permissions policy, an older embedded webview — so the browser's own copy/paste was
  // suppressed and nothing replaced it: Ctrl+C did nothing whatsoever. Falling through leaves
  // the native default in charge, which is the only correct behaviour when we cannot act.
  else if ((key === 'c' || key === 'C') && (e.ctrlKey || e.metaKey) && this.clipboardActiveAllowed() && this.clipboardWriteAvailable()) {
    e.preventDefault();
    this.copyRange();
    return;
  } else if ((key === 'v' || key === 'V') && (e.ctrlKey || e.metaKey) && this.clipboardActiveAllowed() && this.clipboardReadAvailable()) {
    e.preventDefault();
    this.pasteRange();
    return;
  }
  // ── C3 (phase 63 wave-9) — Ctrl/Cmd+X CUTS the range: copy the range as TSV then clear the
  // source cells through the SAME write-funnel as paste (one writeData). Same B11 gate as
  // Ctrl+C/Ctrl+V (clipboardActiveAllowed) so a header-active Ctrl+X falls through to NATIVE cut
  // and never silently clears a body cell (cutRange also self-guards). Placed beside the C/V
  // shortcuts, BEFORE the printable-key edit-entry branch (which excludes ctrl/meta). ──
  // B-07 applies to Cut too, and gating it on WRITE availability is deliberate: a cut that
  // cannot copy is data destruction with nothing on the clipboard to paste back.
  else if ((key === 'x' || key === 'X') && (e.ctrlKey || e.metaKey) && this.clipboardActiveAllowed() && this.clipboardWriteAvailable()) {
    e.preventDefault();
    this.cutRange();
    return;
  }
  // ── 260709-8ct (grid-wide undo/redo) — Ctrl/Cmd+Z undoes; Ctrl/Cmd+Y OR Ctrl/Cmd+Shift+Z
  // redoes. Undoable-gated (`$props.undoable`) — when off, neither preventDefault nor
  // undo()/redo() runs, so a shipped grid with undoable unset is byte-behaviorally unchanged
  // (the browser's own native undo/redo, if any, still fires). NOT clipboardActiveAllowed-
  // gated (unlike Ctrl+C/V/X/Delete above): undo/redo is GRID-WIDE and must work regardless of
  // whether a header or body cell is active. Tested the Ctrl+Shift+Z (redo) combo BEFORE the
  // plain Ctrl+Z (undo) branch so a Shift+Z never falls into undo.
  else if ((key === 'z' || key === 'Z') && (e.ctrlKey || e.metaKey) && e.shiftKey) {
    if (this.undoable) {
      e.preventDefault();
      this.redo();
      return;
    }
  } else if ((key === 'y' || key === 'Y') && (e.ctrlKey || e.metaKey)) {
    if (this.undoable) {
      e.preventDefault();
      this.redo();
      return;
    }
  } else if ((key === 'z' || key === 'Z') && (e.ctrlKey || e.metaKey)) {
    if (this.undoable) {
      e.preventDefault();
      this.undo();
      return;
    }
  }
  // ── §7 (260709-3qt) — Delete/Backspace CLEARS the active cell / range through the SAME
  // write-funnel as Cut (applyGridToRange of an empty grid), MINUS the clipboard copy. B11-gated
  // by clipboardActiveAllowed so a header-active Delete/Backspace falls through to NATIVE behavior
  // (never a silent body mutation). The top-of-handler editing early-returns + the line-39
  // data-grid-cell guard keep this to navigation mode; applyGridToRange skips read-only/non-editable
  // cells. Reversible via Ctrl+Z when `undoable` is on (260709-8ct) — clearActiveRange funnels
  // through the SAME writeData seam undo/redo replay through, so no separate inverse machinery
  // is needed here.
  else if ((key === 'Delete' || key === 'Backspace') && this.clipboardActiveAllowed()) {
    e.preventDefault();
    this.clearActiveRange();
    return;
  }
  // ── §8 (260709-3qt) — Ctrl/Cmd+A selects the WHOLE BODY range (drives the same range corners
  // shift+arrow uses). preventDefault ALWAYS so the page is never selected in grid mode; only a
  // body-active Ctrl+A builds the range (a header-active Ctrl+A is a no-op — selects nothing). ──
  else if ((key === 'a' || key === 'A') && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    if (!this._activeIsHeader.value) this.selectAllBody();
    return;
  }
  // ── B-15: the APG grid pattern's row/column selection keys, and Escape in NAVIGATION mode.
  // All three were simply absent. They are placed HERE, before every `key === ' '` branch
  // below, because the boolean in-place toggle matches a bare `' '` without excluding
  // modifiers — so a Shift+Space on a checkbox cell would have toggled the checkbox instead
  // of selecting the row, and Ctrl+Space likewise.
  //
  // Shift+Space selects the ROW (table-core's own rowSelection slice, through the row's
  // toggleSelected — the same funnel the per-row checkbox uses, so the change event and the
  // two-way model behave identically). A no-op when selectionMode is 'none', which is the
  // honest behaviour: there is no row selection to make.
  //
  // Ctrl+Space selects the COLUMN as a full-height CELL RANGE rather than inventing a third
  // selection concept — the same corners Ctrl+A and shift+arrow drive, so Ctrl+C / Ctrl+X /
  // Delete / the fill handle all act on it unchanged.
  //
  // Escape in navigation mode collapses the range. In-control mode already consumed Escape at
  // the top of this handler; in navigation mode it did nothing at all, leaving a user who had
  // shift-arrowed out a rectangle with no keyboard way to drop it short of an arrow key, which
  // also MOVES. Only preventDefault'd when there is a range to clear, so a consumer's own
  // Escape handling on a table with no selection is untouched.
  else if (key === ' ' && e.shiftKey && !e.ctrlKey && !e.metaKey && !this._activeIsHeader.value) {
    e.preventDefault();
    if (this.selectionMode !== 'none') {
      const selRow = (this._rows.value || [])[this._activeRow.value];
      if (selRow && selRow.toggleSelected) selRow.toggleSelected(!this.rowIsSelected(selRow));
    }
    return;
  } else if (key === ' ' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !this._activeIsHeader.value) {
    e.preventDefault();
    this.selectActiveColumn();
    return;
  } else if (key === 'Escape') {
    if (this.rangeActive || this._rangeAnchor.value != null) {
      e.preventDefault();
      this.clearRange();
    }
    return;
  }
  // ── Full-row edit entry (phase 51 req-6 / D-06) — Shift+F2 on an editable active cell puts
  // EVERY editable cell in the active row into edit at once. Tested BEFORE the plain F2 branch
  // (a Shift+F2 must NOT fall through to single-cell F2). Shift+F2 was chosen for the lowest
  // collision risk against the Phase-49 keymap. Gated by isActiveCellEditable() (the row has
  // at least the active editable column); a non-editable active cell falls through unchanged.
  else if (key === 'F2' && e.shiftKey && this.isActiveCellEditable()) {
    e.preventDefault();
    this.beginRowEdit((this._rows.value || [])[this._activeRow.value]);
    return;
  }
  // ── Boolean in-place toggle (design doc 2026-07-05, Change 1) — a built-in
  // editor:'checkbox' cell toggles + commits INSTANTLY on Space/Enter/F2, no editor opens
  // (the spreadsheet-standard shape for a two-state value). Tested BEFORE the generic
  // Enter/F2 edit-entry branch below (a checkbox cell must never fall into the open-an-
  // editor ceremony) and gated the SAME way (isActiveCellEditable) plus editorTypeOf ===
  // 'checkbox'. Full-row edit mode is unaffected — the editingRowIndex early return at the
  // top of onGridKeyDown already excludes it.
  else if ((key === 'Enter' || key === 'F2' || key === ' ') && this.isActiveCellEditable() && this.editorTypeOf(this.activeCellColumnId()) === 'checkbox') {
    e.preventDefault();
    this.toggleActiveBooleanCell();
    return;
  }
  // ── Edit-entry (phase 51 req-1/3, D-05) — BEFORE the reserved enterControl branch.
  // Gated by isActiveCellEditable(): a non-editable active cell falls through to
  // enterControl (the Phase-49 behavior is unchanged). F2/Enter seed the EXISTING value
  // (in-place edit); a single printable char (no Ctrl/Meta/Alt) REPLACES the value.
  else if ((key === 'Enter' || key === 'F2') && this.isActiveCellEditable()) {
    e.preventDefault();
    this.beginEdit(this._activeRow.value, this._activeColIndex.value, null);
    return;
  } else if (this.isActiveCellEditable() && key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && this.editorTypeOf(this.activeCellColumnId()) !== 'checkbox') {
    // B24: a printable key only SEEDS a draft on a free-text editor (text/number). A
    // checkbox/select/date editor must NOT take the typed char as its value (it would
    // force-check the checkbox, seed a garbage select option, or corrupt the date) — open
    // those with the EXISTING value (seed=null), identical to the F2/Enter in-place entry.
    // Checkbox is excluded entirely (type-to-edit disabled — the branch above already
    // handles Space/Enter/F2; any OTHER printable key on a checkbox cell is a no-op).
    e.preventDefault();
    const editType = this.editorTypeOf(this.activeCellColumnId());
    const seed = editType === 'text' || editType === 'number' ? key : null;
    // 0.11.0: a custom (#editor) editor opens with its stored value as before; the key goes to the
    // `typedText` scope prop (beginEdit sets it before the editor renders), and the type-ahead
    // window collects the keys that follow until focus is inside the editor.
    const custom = editType === 'custom';
    const sessionBefore = this.editSession;
    this.beginEdit(this._activeRow.value, this._activeColIndex.value, seed, custom ? key : null);
    if (seed != null) this.armTypeAhead(seed);else if (custom && this.editSession !== sessionBefore) this.armTypeAhead(key, true, this._activeRow.value, this._activeColIndex.value);
    return;
  }
  // ── C2 (phase 63 wave-8): Enter on a GROUP-HEADER cell toggles that group's collapse/
  // expand (APG treegrid). C1 (quick 260906-cvo) CORRECTION: the comment here used to claim
  // "a group cell is non-editable" as "the verified invariant" — that was FALSE AS WRITTEN.
  // It held only for the grouping column's OWN cell (cellIsGrouped's branch renders before
  // the editor branch); a non-grouping EDITABLE column's cell on a group row fell straight
  // through the branch chain to isEditing(...) and opened an editor (the C1 defect this
  // quick task closed). What is now TRUE, and WHY: isActiveCellEditable() carries an
  // explicit rowIndexIsGrouped(...) row guard (filterPaginationRowChrome.rzts), so EVERY
  // editable column's cell on a group row is non-editable — that is what makes the four
  // edit-entry branches above fall through to this one, not an incidental property of the
  // grouping column alone. Route it to the SAME onToggleExpand path the chevron uses (group
  // rows ride the expand model) so one Enter toggles the group. Body cells only (a
  // header-active Enter is unchanged);
  // ($data.rows || [])[$data.activeRow] is the active flattened row (page-relative non-virtual /
  // full-model virtual — both index $data.rows). Placed BEFORE the reserved enterControl branch.
  else if (key === 'Enter' && !this._activeIsHeader.value && this.rowIsGrouped((this._rows.value || [])[this._activeRow.value])) {
    e.preventDefault();
    // C2 (phase 63 wave-11) — re-seat focus after the group collapse/expand re-render so the
    // active cell never drops focus OUT of the grid. onToggleExpand flips the expand model →
    // the tbody re-renders (the group's leaf rows appear/disappear). The active GROUP-HEADER
    // row index is UNCHANGED (a group header is never hidden by its OWN collapse), but on the
    // fine-grained-reactive targets (Solid especially) that re-render REPLACES the active cell's
    // DOM node, dropping keyboard focus into <body> — the active STATE stays on the group header
    // while DOM focus is lost (the treegrid collapsed-coherence gap; the 63-07 Solid grouping-
    // settling fragility class). Capture the active coords BEFORE the toggle (React-stale-safe —
    // onToggleExpand's expand-model write is an async setState on React) and re-seat focus via the
    // SAME deferred rAF-poll recovery B25 uses (resolveCellEl retries across the async re-render
    // until the group-header cell re-commits). The 5 sync targets resolve on attempt 1 (focus is
    // already there → a harmless no-op re-focus); Solid retries until its grouping graph settles.
    const grpRow = this._activeRow.value;
    const grpCol = this._activeColIndex.value;
    this.onToggleExpand((this._rows.value || [])[this._activeRow.value], e);
    // guardMoved=true: the group header row is UNCHANGED by its own collapse, so a stale late
    // rAF poll must not steal focus back after the user has already ArrowDown'd to another row.
    this.recoverGridFocus(String(grpRow), grpCol, null, true);
    return;
  }
  // ── row-activate (quick 260925-dtl): Enter on a NON-editable body cell with no controls of
  // its own opens the row (a list-style "open this item"). Reached only after every edit-entry
  // and group-toggle branch above has declined; a cell WITH controls keeps entering them.
  else if (key === 'Enter' && !this._activeIsHeader.value && !this.activeCellHasControls()) {
    e.preventDefault();
    this.activateRowAt(this._activeRow.value, 'keyboard');
    return;
  } else if (key === 'Enter' || key === 'F2') {
    e.preventDefault();
    this.enterControl();
    return;
  } else return;
  // THE seam — built from the SAME fresh post-write locals (Pitfall 2). Always re-assert
  // focus on the resolved cell (harmless on a no-op clamp; corrects any drift otherwise).
  this.focusActiveCell(nextRow, nextCol, nextIsHeader, nextLevel);
  // WR-06: the D-02 active-cell-change event fires ONLY when the resolved cell actually
  // changed. A clamped no-op edge move (ArrowLeft at col 0, ArrowDown at the page-last
  // row, …) leaves the indices identical → no spurious emit (a no-op is not a navigation).
  // B12: a header-LEVEL move (leaf↔parent, same colIndex) is a real navigation too.
  // C1 (phase 63 wave-6): the emitted rowIndex is the ABSOLUTE display-order index (toAbsRow) —
  // keyboard nav never crosses a page (D-06), so nextRow is in the current page slice and
  // toAbsRow adds the live page offset (0 in virtual mode where activeRow is already absolute).
  // The change-detection comparison stays in the PAGE-RELATIVE space (nextRow vs prevRow).
  if (nextRow !== prevRow || nextCol !== prevCol || nextIsHeader !== prevIsHeader || nextLevel !== prevLevel) {
    // Mirror getActiveCell's shape (this payload + getActiveCell are documented to speak the
    // SAME language): a header cell has no body-row index, so emit rowIndex:null + isHeader:true
    // rather than a bogus toAbsRow(nextRow) — which would compute a real body-row absolute index
    // for a HEADER move, misleading a consumer into thinking that body row is the active cell.
    // Emitted AFTER focusActiveCell on purpose (focusCell emits BEFORE): this focusin comes from
    // inside the <table> with pointerCellPending cleared at keydown, so the click/Tab-in path in
    // syncActiveFromEvent never fires for it — no pre-emit needed. Do not "harmonize" the two.
    this.emitActiveCellChange(nextIsHeader, nextIsHeader ? null : this.toAbsRow(nextRow), nextCol, nextLevel);
  }
};

  // WR-03: integrate mouse-click + programmatic focus with the roving model. A click on a
  // tabindex="-1" cell (or focus arriving any way other than the keyboard nav path) moves
  // DOM focus there but does NOT run onGridKeyDown — so activeRow/activeColIndex would stay
  // on the OLD cell and the NEXT arrow key would jump from the stale active cell. Wired as
  // ONE @focusin on the <table> root (focusin bubbles): resolve the focused element's owning
  // [data-grid-cell], parse its data-row/data-col-index, and write them into the active-cell
  // state (mirroring the keyboard path). Clears activeInControl ONLY when the cell ITSELF
  // (not an inner control) received focus — focusing a control via Enter keeps the in-control
  // flag. Emits active-cell-change ONLY for a click (the focusin follows a grid @mousedown on this
  // cell) or Tab into the grid (focus arrived from outside the <table>) — and only when the landed
  // cell differs from the last reported one (1.0 §2). Every other focusin — keyboard nav's own
  // re-seat, focusCell, the follow/park/recover polls, an editor taking focus — stays silent: those
  // paths emit for themselves or are not a move.
  syncActiveFromEvent = (e: any) => {
  if (!this.isGrid() || !e) return;
  if (this.foreignTableEvent(e)) return;
  const tgt = e.target;
  if (!tgt || !tgt.closest) {
    this.pointerCellPending = null;
    return;
  }
  const cellEl = tgt.closest('[data-grid-cell]');
  // 1.0 §2: every early return still consumes the click marker (it belongs to THIS focusin).
  if (!cellEl) {
    this.pointerCellPending = null;
    return;
  }
  // G-05: was focus ever in this grid before this focusin? (read before it is set below)
  const wasEngaged = this.activeCellEngaged;
  this.activeCellEngaged = true;
  const rowAttr = cellEl.getAttribute('data-row');
  const colAttr = cellEl.getAttribute('data-col-index');
  if (rowAttr == null || colAttr == null) {
    this.pointerCellPending = null;
    return;
  }
  const col = parseInt(colAttr, 10);
  if (!Number.isFinite(col)) {
    this.pointerCellPending = null;
    return;
  }
  // #9: snapshot the PRE-write active position so we can bump the focus-intent epoch ONLY when
  // this focusin genuinely MOVES the active cell (a click landing on a NEW cell). A no-op focusin
  // — focus arriving on the ALREADY-active cell, e.g. a scroll/page-switch poll's own el.focus()
  // or focusActiveCell's synchronous re-seat — must NOT bump, or it would abort a legitimate
  // in-flight recovery on its own settling frames (the poll would see a changed epoch and quit).
  const prevIsHeader = this._activeIsHeader.value;
  const prevRow = this._activeRow.value;
  const prevCol = this._activeColIndex.value;
  const prevLevel = this._activeHeaderLevel.value;
  const isHeader = rowAttr === '__header';
  this._activeIsHeader.value = isHeader;
  let movedRow = prevRow;
  let movedLevel = prevLevel;
  if (isHeader) {
    // B12: a click/focus onto a grouped header cell must capture its header LEVEL too, so the
    // roving model + a subsequent ArrowUp/ArrowDown resolve from the correct level (not a stale
    // one). data-header-level is an integer marker on the <th>; fall back to the leaf level.
    const lvlAttr = cellEl.getAttribute('data-header-level');
    const lvl = lvlAttr != null ? parseInt(lvlAttr, 10) : this.headerLeafLevel();
    movedLevel = Number.isFinite(lvl) ? lvl : this.headerLeafLevel();
    this._activeHeaderLevel.value = movedLevel;
  } else {
    const row = parseInt(rowAttr, 10);
    if (Number.isFinite(row)) {
      movedRow = row;
      this._activeRow.value = row;
    }
  }
  this._activeColIndex.value = col;
  // #9: a genuine active-cell MOVE is a fresh focus intent — supersede any pending async focus
  // poll (scroll-to / page-switch). Compare against the PRE-write snapshot: bump only when the
  // header-flag, column, or (per mode) the header LEVEL / body ROW actually changed.
  if (isHeader !== prevIsHeader || col !== prevCol || (isHeader ? movedLevel !== prevLevel : movedRow !== prevRow)) {
    this.focusIntentEpoch = this.focusIntentEpoch + 1;
  }
  // A plain focus collapses any range back to the single active cell — EXCEPT (a) the
  // programmatic settle of an in-flight extendRange (rangeTransition): that focus move lands
  // ON the new range-focus corner and must NOT wipe the range we just set; and (b) the
  // focusin that follows a Shift+Click (rangeClickPending): @mousedown already set the range
  // BEFORE this focusin fires, and a focusin carries no reliable shiftKey, so the @mousedown
  // path owns the shift case and flags it here so the collapse is skipped.
  // B-11: `rangeClickPending` carries the CELL the Shift+Click landed on, not a bare boolean.
  // A boolean leaks: Shift+Click on the cell that ALREADY holds focus fires no focusin at all,
  // so nothing consumed the flag, and the next ordinary navigation click (or Tab) hit this
  // branch instead and skipped its collapse — leaving a stale rectangle painted while the
  // active cell moved away. Matching on the coordinates makes a leak self-healing: a focusin on
  // any OTHER cell falls through to clearRange() and clears the flag on the way past.
  if (this.rangeTransition) {
    this.rangeTransition = false;
  } else if (!isHeader && tgt !== cellEl && this._editingRow.value === movedRow && this._editingCol.value === col) {
    // Focus moving INTO the open editor of this cell (a built-in input, or a slot editor that
    // focuses itself) is not navigation: keep the range so the editor can commit to it with
    // Ctrl/Cmd+Enter.
  } else if (this.rangeClickPending && this.rangeClickPending.isHeader === isHeader && this.rangeClickPending.r === movedRow && this.rangeClickPending.c === col) {
    this.rangeClickPending = null;
  } else {
    this.rangeClickPending = null;
    this.clearRange();
  }
  // The cell box (not an inner control) receiving focus = navigation mode.
  if (tgt === cellEl) this._activeInControl.value = false;
  // 1.0 §2: a click into a cell or Tab into the grid reports the active cell. `fromPointer`: this
  // focusin follows a grid @mousedown on THIS cell. `fromOutside`: focus came from an element
  // outside the <table> (a null relatedTarget — focus recovered after the focused node was
  // removed — is NOT a Tab-in). A focus from outside that lands INSIDE this cell's own open
  // editor (editCell/editRow taking focus) is not a Tab-in. The check is scoped to THIS cell —
  // never a global "an editor is open" read (defensive): clicking cell B while A edits blurs and
  // commits A just before this focusin, so a global guard would make B's emit depend on edit-state
  // write timing (today the commit lands first on all six; nothing should rely on that). Dedup against the last reported key; a click additionally emits on a real move
  // even when it lands back on the reported key (the active cell moved silently in between).
  const fromPointer = this.pointerCellPending === rowAttr + '|' + colAttr;
  this.pointerCellPending = null;
  const rel = e.relatedTarget;
  const gridEl = cellEl.closest('table');
  // G-05: a null relatedTarget is a Tab-in too when focus was never in the grid before (Tab from
  // the page with nothing focused). Afterwards it stays "focus recovered after a node removal".
  const fromOutside = rel ? !!gridEl && !gridEl.contains(rel) : !wasEngaged;
  const intoOwnEditor = !isHeader && tgt !== cellEl && (this._editingRow.value === movedRow && this._editingCol.value === col || this._editingRowIndex.value === movedRow);
  // `editorReentry`: focus moved from elsewhere in the grid INTO this cell's open editor — a
  // failed-validation click-away handing focus back to the rejected editor (D-01), or a
  // Tab-advance opening the next cell's editor. The active cell is now this cell; if the last
  // report named another cell, correct it (so the consumer never holds the rejected click target).
  const editorReentry = intoOwnEditor && !fromOutside;
  if (fromPointer || editorReentry || fromOutside && !intoOwnEditor) {
    const absRow = isHeader ? null : this.toAbsRow(movedRow);
    const moved = isHeader !== prevIsHeader || col !== prevCol || (isHeader ? movedLevel !== prevLevel : movedRow !== prevRow);
    if (this.activeCellKey(isHeader, absRow, col, movedLevel) !== this.reportedActiveCell || fromPointer && moved) {
      this.emitActiveCellChange(isHeader, absRow, col, movedLevel);
    }
  }
};

  // onGridMouseDown: the pointer range seam (phase 51 req-7 / D-07 Shift+Click; §6 260709-3qt
  // plain drag-to-select). A focusin event carries no reliable `shiftKey`, so the modifier MUST
  // be read off the pointer event — @mousedown fires BEFORE the cell's focusin and DOES carry
  // shiftKey. A shift-held mousedown on a BODY cell sets the range's moving corner to that cell
  // (keeping the anchor), then flags rangeClickPending so the follow-up focusin does not collapse
  // the range. A PLAIN (non-shift) mousedown BEGINS a drag-select anchored at that cell (§6): the
  // document pointermove/up listeners paint the range as the pointer moves. The fill handle owns
  // its own @pointerdown drag (it stops propagation), so a plain mousedown originating inside it is
  // skipped. Do NOT preventDefault — native focus must still land (focusin sync + roving tabindex).
  onGridMouseDown = (e: any) => {
  // C-02 / spec "Calls" §1: a press outside the open editor is a click-away from it — in either
  // interaction mode (table mode edits through editCell/editRow). flushOpenEditor makes a drop-in
  // commit (or, one frame later, cancels an editor that did not).
  if (e && !this.eventInOpenEditor(e)) {
    // OD-2: a press on another cell of this grid is what cancels a custom editor that did not
    // commit (scheduleEditorCheck).
    if (this.eventOnGridCell(e)) this.cellPressSession = this.editSession;
    this.flushOpenEditor('click-away');
  }
  if (!this.isGrid() || !e) return;
  // G-07: a press inside a nested table (a DataTable in #detail) is that table's.
  if (this.foreignTableEvent(e)) return;
  // 1.0 §1: a user/consumer intent cancels a parked cross-page focusCell/editCell/editRow (internal focus
  // re-seats do NOT — they never reach here).
  this.clearPendingAbsTarget();
  const tgt = e.target;
  if (!tgt || !tgt.closest) return;
  // 1.0 §2: mark the cell this press landed on so its follow-up focusin reports as a click.
  const downCell = tgt.closest('[data-grid-cell]');
  this.pointerCellPending = downCell ? downCell.getAttribute('data-row') + '|' + downCell.getAttribute('data-col-index') : null;
  // §6: a plain mousedown inside the fill handle is owned by the handle's own pointerdown drag —
  // never begin a range paint from it (the shift path never lands on the 8px handle).
  if (!e.shiftKey && tgt.closest('[data-fill-handle]')) return;
  // B-05: only the primary button selects. A middle or right press used to start a drag-select
  // (and Shift+right-press moved the range corner); on macOS a right press opens the context menu
  // and the page never sees its release, so the next pointer movement painted a range.
  if (e.button != null && e.button !== 0) return;
  const cellEl = tgt.closest('[data-grid-cell]');
  if (!cellEl) return;
  const rowAttr = cellEl.getAttribute('data-row');
  const colAttr = cellEl.getAttribute('data-col-index');
  if (rowAttr == null || colAttr == null || rowAttr === '__header') return;
  const row = parseInt(rowAttr, 10);
  const col = parseInt(colAttr, 10);
  if (!Number.isFinite(row) || !Number.isFinite(col)) return;
  if (e.shiftKey) {
    // Shift+Click: set the moving corner (keeping the anchor) and flag rangeClickPending so the
    // follow-up focusin does not collapse the range (a focusin carries no reliable shiftKey).
    this.setRangeFocus(row, col);
    this._activeIsHeader.value = false;
    this._activeRow.value = row;
    this._activeColIndex.value = col;
    // B-11: arm the skip for THIS cell only (see syncActiveFromEvent). Body cell → isHeader
    // false; the header path never reaches here (rowAttr === '__header' returned above).
    this.rangeClickPending = {
      isHeader: false,
      r: row,
      c: col
    };
    return;
  }
  // B-16: a mousedown INSIDE the cell that is currently in edit belongs to the editor — it is
  // the user placing a caret or drag-selecting TEXT. Starting a cell drag-select from it paints
  // a grid range over the very cell being typed into, and (with `undoable`) a drag that leaves
  // the cell then lets Delete/Ctrl+X act on a rectangle the user was never selecting. The
  // editor owns the gesture; return before any document listener is attached.
  if (this.isEditing(row, col)) return;
  // §6 plain mousedown → begin a document-level drag-select anchored at this cell. The anchor is
  // passed EXPLICITLY into setRangeFocus by beginRangeDrag (B-01) rather than seeded from the
  // active cell, which is still the PRE-mousedown one at this point (native focus is a default
  // action that runs after this handler). A mousedown with no move collapses to a single active
  // cell (no range).
  this.beginRangeDrag(row, col);
};

  // onGridDblClick: the double-click-into-edit seam (grid pointer §3+§5, 260708-ni6). Wired as
  // ONE @dblclick on the <table> root (mirroring the already-delegated @mousedown/@focusin). A
  // double-click on a BODY cell either toggles a group (group-header cell) or opens the editor
  // (editable cell); a non-editable body cell is a no-op (the cell stays active — its focusin
  // already set the active state + the §1 ring). Header cells return early so they keep their
  // native sort/menu/resize semantics. Reuses the SAME closest/parse/finite guards as
  // syncActiveFromEvent and the SAME beginEdit / onToggleExpand funnels the keyboard path uses —
  // no new edit or expand machinery. isGrid()-gated so 'table' mode never runs it.
  onGridDblClick = (e: any) => {
  if (!this.isGrid() || !e) return;
  if (this.foreignTableEvent(e)) return;
  // G-06: a double-click INSIDE the open editor selects a word — it must not re-open the editor
  // (which re-seeded the draft from the stored value, and in a row edit threw the row away).
  if (this.eventInOpenEditor(e)) return;
  const tgt = e.target;
  if (!tgt || !tgt.closest) return;
  const cellEl = tgt.closest('[data-grid-cell]');
  if (!cellEl) return;
  const rowAttr = cellEl.getAttribute('data-row');
  const colAttr = cellEl.getAttribute('data-col-index');
  if (rowAttr == null || colAttr == null || rowAttr === '__header') return;
  const row = parseInt(rowAttr, 10);
  const col = parseInt(colAttr, 10);
  if (!Number.isFinite(row) || !Number.isFinite(col)) return;
  // NB the local is `rowObj` (NOT `activeRow`): $data.activeRow lowers to the bare React state
  // binding `activeRow`, so a `const activeRow = …` local self-shadows it (TS2448 TDZ — the
  // visibleColCount `rowList` self-shadow class). ($data.rows || [])[row] is the active flattened
  // row (page-relative non-virtual / full-model virtual — both index $data.rows, matching the C2
  // Enter-on-group path + syncActiveFromEvent's row parse).
  const rowObj = (this._rows.value || [])[row];
  if (this.rowIsGrouped(rowObj)) {
    // Group-header cell → toggle its collapse/expand through the SAME onToggleExpand funnel the
    // chevron uses (mirrors the C2 Enter-on-group path verbatim), then re-seat focus after the
    // re-render (guardMoved=true — the group-header row is unchanged by its own collapse, so a
    // stale late rAF must not steal focus back after a subsequent nav).
    e.preventDefault();
    this.onToggleExpand(rowObj, e);
    this.recoverGridFocus(String(row), col, null, true);
    return;
  }
  // Editable body cell → open its editor (seed=null → seed the EXISTING value, the in-place F2/
  // Enter entry). A non-editable body cell is a no-op: the cell stays active (focusin already set
  // it + the §1 ring), matching the spreadsheet display-vs-edit convention.
  const colId = this.columnIdAt(row, col);
  if (colId != null && this.columnEditable(colId)) {
    e.preventDefault();
    this.beginEdit(row, col, null);
  }
};

  // onGridClick: the opt-in single-click-to-edit seam (grid pointer §4, 260708-ni6). Only active
  // when the `singleClickEdit` prop is true (default false, negative-opt-out). Wired as ONE @click
  // on the <table> root — @click fires on a genuine mouseup-no-drag click (NOT @mousedown), which
  // honors the deferred §6 drag guard (a mousedown that begins a drag-select must not open an
  // editor). A plain click on an EDITABLE body cell opens its editor via the SAME beginEdit funnel;
  // shift+click (range extend) and non-editable cells are unaffected. Same closest/parse/header-skip
  // /finite guards as onGridDblClick. isGrid()-gated so 'table' mode never runs it.
  // ── row-activate (quick 260925-dtl, oinbox dogfooding) ─────────────────────────────────────
  // `row-activate { row, index, trigger }`: `row` = the original data object, `index` = its
  // ABSOLUTE display-order index (1.0 surface freeze §1). The caller's `index` addresses $data.rows
  // (page-relative, or the full model when virtual); toAbsRow adds the page offset (0 when virtual)
  // in BOTH interaction modes.
  // Group-header rows never activate; detail rows carry no data-row so a click there never
  // resolves a row.
  activateRowAt = (index: any, trigger: any) => {
  const row = (this._rows.value || [])[index];
  if (!row || this.rowIsGrouped(row) || this.rowIsLazyPlaceholder(row)) return;
  this.dispatchEvent(new CustomEvent<DataTableRowActivatePayload>("row-activate", {
    detail: {
      row: row.original,
      index: this.toAbsRow(index),
      trigger
    },
    bubbles: false,
    composed: false
  }));
};

  // Controls a click must not activate THROUGH — the selection checkbox, the expander, links,
  // drop-in widgets and an open editor. Matched only INSIDE the clicked cell, so a host page that
  // happens to wrap the table in one of these does not silence every row.
  ROW_ACTIVATE_CONTROLS = 'input, button, a[href], select, textarea, label, summary, [contenteditable=""], [contenteditable="true"], [role="button"], [role="checkbox"], [role="link"], [data-editing-cell]';

  // Both interaction modes: a plain click on a body data cell, outside any control. Not a
  // modified click (shift/ctrl/meta are selection gestures), not the end of a drag-select, and
  // not a singleClickEdit gesture on an editable grid cell (that click opens the editor instead).
  maybeActivateRowFromClick = (e: any) => {
  if (!e || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
  if (this.rangeDragMoved) return;
  // G-07: a click on a nested table's row activates THAT table's row, never ours.
  if (this.foreignTableEvent(e)) return;
  // G-11: a click inside the open editor never activates the row. On Lit a drop-in's control is
  // in its own shadow root, so the target is the drop-in host, which matches no control selector.
  if (this.eventInOpenEditor(e)) return;
  const tgt = e.target;
  if (!tgt || !tgt.closest) return;
  const cellEl = tgt.closest('[data-row]');
  if (!cellEl) return;
  const control = tgt.closest(this.ROW_ACTIVATE_CONTROLS);
  if (control && cellEl.contains(control)) return;
  const rowAttr = cellEl.getAttribute('data-row');
  if (rowAttr == null || rowAttr === '__header') return;
  const index = parseInt(rowAttr, 10);
  if (!Number.isFinite(index)) return;
  if (this.isGrid() && this.singleClickEdit) {
    const colAttr = cellEl.getAttribute('data-col-index');
    const col = colAttr == null ? NaN : parseInt(colAttr, 10);
    const colId = Number.isFinite(col) ? this.columnIdAt(index, col) : null;
    if (colId != null && this.columnEditable(colId)) return;
  }
  this.activateRowAt(index, 'click');
};

  onGridClick = (e: any) => {
  // 1.0 §2: the click's mousedown→focusin pair is over — drop any unconsumed pointer marker.
  this.pointerCellPending = null;
  this.maybeActivateRowFromClick(e);
  if (!this.isGrid() || !e) return;
  if (this.foreignTableEvent(e)) return;
  if (!this.singleClickEdit) return;
  if (e.shiftKey) return;
  // §6 (260709-3qt): a drag-select that MOVED must never open the editor — the editor opens only
  // on a genuine mouseup-no-drag click. beginRangeDrag resets rangeDragMoved=false per gesture, so
  // the flag is always fresh; consume it here so a subsequent plain click still edits.
  if (this.rangeDragMoved) {
    this.rangeDragMoved = false;
    return;
  }
  const tgt = e.target;
  if (!tgt || !tgt.closest) return;
  const cellEl = tgt.closest('[data-grid-cell]');
  if (!cellEl) return;
  const rowAttr = cellEl.getAttribute('data-row');
  const colAttr = cellEl.getAttribute('data-col-index');
  if (rowAttr == null || colAttr == null || rowAttr === '__header') return;
  const row = parseInt(rowAttr, 10);
  const col = parseInt(colAttr, 10);
  if (!Number.isFinite(row) || !Number.isFinite(col)) return;
  // A click inside the open editor must not re-open it (G-06: in a row edit, a click into another
  // field of the editing row re-opened a single-cell editor and threw the row draft away).
  if (this.eventInOpenEditor(e)) return;
  const colId = this.columnIdAt(row, col);
  if (colId != null && this.columnEditable(colId)) this.beginEdit(row, col, null);
};

  // WR-02: reset the interaction-mode flag when focus leaves the active cell's subtree.
  // Without this, activeInControl could stick `true` — a mouse click OUTSIDE the cell, or
  // the focused inner control being removed from the DOM — leaving onGridKeyDown wedged in
  // the in-cell-trap branch so arrow nav is dead until Escape. Wired as ONE @focusout on
  // the <table> root (focusout bubbles, unlike blur). relatedTarget is the element RECEIVING
  // focus (null when focus leaves the document / is retargeted across a shadow boundary). If
  // focus is NOT moving to a descendant of the active cell, drop the flag. A Tab-cycle WITHIN
  // the cell (interaction mode) keeps relatedTarget inside cellEl → no reset.
  onGridFocusOut = (e: any) => {
  if (!this.isGrid() || !this._activeInControl.value) return;
  if (this.foreignTableEvent(e)) return;
  const next = e ? e.relatedTarget : null;
  const cellEl = this.currentCellEl();
  if (!cellEl || !next || !cellEl.contains(next)) this._activeInControl.value = false;
};

  // B25: re-focus a resolved valid cell AFTER a programmatic shrink re-renders. The clamp
  // runs synchronously BEFORE the framework commits the new tbody, so a deferred rAF-poll
  // resolves the [data-row][data-col-index] cell off gridRoot once it has rendered (the fast
  // targets land on attempt 1; React/Solid retry across the async commit). Mirrors
  // focusCellWhenReady (B23) — DOM-only (reads gridRoot), so it is React-stale-safe.
  // guardMoved (default false): when true, the poll does NOT stomp focus that a later nav has
  // already moved to a DIFFERENT, STILL-VALID row — used only by the group-collapse re-seat (the
  // target group-header row is unchanged, so a stale late rAF must not steal focus back after the
  // user ArrowDown'd away → the non-deterministic treegrid collapsed-nav focus-theft). It is left
  // OFF for the B25 shrink-recovery site, whose target is a CLAMPED index of a now-REMOVED cell:
  // there focus legitimately sits on the doomed old cell (a different row) mid-async-render on
  // React and MUST be recovered onto the clamped survivor, not preserved. Compare data-row (NOT
  // node identity) so a stale SAME-row cell on Solid's node-replacing re-render still resolves as
  // the target — a genuinely dropped focus is always recovered on both sites.
  recoverGridFocus = (rowKey: any, col: any, level: any, guardMoved = false) => {
  if (!this.gridRoot) return;
  let attempts = 0;
  const tryFocus = () => {
    if (guardMoved) {
      const ae = this.gridRoot && this.gridRoot.getRootNode ? this.gridRoot.getRootNode().activeElement : null;
      const aeCell = ae && ae.closest ? ae.closest('[data-grid-cell]') : null;
      if (aeCell && this.ownedByGrid(aeCell)) {
        const aeRow = aeCell.getAttribute('data-row');
        if (aeRow != null && aeRow !== rowKey) return;
      }
    }
    const el = this.resolveCellEl(rowKey, col, level);
    if (el) {
      el.focus();
      return;
    }
    attempts = attempts + 1;
    if (attempts >= 30) return;
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 16);
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 0);
};

  // followOpenEditors: when a re-derive changed the rows under an open single-cell editor or
  // full-row editor, re-address it to its record's new index (re-seating editor focus there),
  // or — when the record left the view — close it WITHOUT writing (its draft belonged to a record
  // that is no longer on screen; the active cell, on the same record, parks). Returns true when an
  // editor is still open on a moved record (it, not the cell, owns DOM focus).
  followOpenEditors = (prevIds: any, nextIds: any) => {
  if (!prevIds || sameIdSequence(prevIds, nextIds)) return false;
  let owns = false;
  const er = this._editingRow.value;
  if (er >= 0) {
    const ef = resolveFollow(prevIds, er, nextIds, true);
    if (ef.kind === 'move') {
      this._editingRow.value = ef.index;
      // Fix round 1 (F7): a custom editor's type-ahead window follows it to the new row.
      if (this.typeAhead && this.typeAhead.custom && this.typeAhead.session === this.editSession) this.typeAhead.row = ef.index;
      this.focusEditorWhenReady(ef.index, this._editingCol.value, false);
      owns = true;
    } else if (ef.kind !== 'stay') {
      // Latch the session (an unmount blur must not commit the stale draft) and tear down.
      this.committedThisSession = true;
      this.editTransition = true;
      this.endEdit();
      this.editTransition = false;
    }
  }
  const rr = this._editingRowIndex.value;
  if (rr != null && rr >= 0) {
    const rf = resolveFollow(prevIds, rr, nextIds, true);
    if (rf.kind === 'move') {
      this._editingRowIndex.value = rf.index;
      owns = true;
    } else if (rf.kind !== 'stay') {
      this.editTransition = true;
      this.endRowEdit();
      this.editTransition = false;
    }
  }
  return owns;
};

  // The row id at a visible index / the visible index of a row id, read off table-core's LIVE
  // model (windowSource — the same index space as $data.rows), never the React-stale $data.rows.
  rowIdInModel = (index: any) => {
  const row = this.windowSource()[index];
  return row ? row.id : null;
};

  modelIndexOfRowId = (id: any) => {
  const rows = this.windowSource();
  for (let i = 0; i < rows.length; i++) if (rows[i].id === id) return i;
  return -1;
};

  // Part 3 (design 2026-11-06): the active cell follows its RECORD across every re-derive.
  // refreshRowModel hands over the previous and next visible row ids (fresh locals — never the
  // React-stale $data.rows) and whether the rows changed because of a view change (sort /
  // columnFilters / globalFilter / refreshView / a holdView release) or one of the table's own
  // writes. resolveFollow (helpers/activeFollow.ts) decides:
  //   • stay / clamp → the D-05 clamp below, unchanged (clamp = the row is gone after navigation
  //     or a reset: paging, page size, expand/collapse, an external data swap);
  //   • move → re-seat the active row at the record's new index;
  //   • park → the record left the view after a view change / write: park on its column header.
  // Skipped while a header is active (nothing to follow), on an empty model (B6 owns that), and
  // before the active cell was ever engaged (it is still just the D-04 entry cell, not a record).
  // The range is cleared when such a change altered row membership or order — a rectangle
  // cannot follow rows that are no longer adjacent. Cleared AFTER the clamp so clampRange's
  // (React-stale) corner write can never resurrect it. While the view is held the ids keep
  // their order, so the range stays.
  followActiveCell = (prevIds: any, nextIds: any, viewChangeOrWrite: any, rowCount: any, colCount: any, editFollowPending = false) => {
  // An OPEN editor stays on the record it was opened for (its editing pair is index-addressed
  // over the visible rows). Done first so the active-cell move below knows the editor owns focus.
  // NOT grid-gated: the editCell / editRow verbs open editors in 'table' mode too (final review
  // #2); only the active-cell part below is grid-only.
  const editorOwnsFocus = this.followOpenEditors(prevIds, nextIds);
  if (!this.isGrid()) return;
  let follow: any = null;
  if (this.activeCellEngaged && rowCount > 0 && !this._activeIsHeader.value && !this.gridEmptyFallback) {
    follow = resolveFollow(prevIds, this._activeRow.value, nextIds, viewChangeOrWrite);
  }
  // Final review #3: a view change or a table write that EMPTIES the grid — B6 parks the
  // active cell on the header fallback; when DOM focus was on the vanished body cell, move it
  // there too (never to <body>).
  const focusEmptyPark = rowCount <= 0 && viewChangeOrWrite;
  this.clampActiveCell(rowCount, colCount, follow, editFollowPending || editorOwnsFocus, focusEmptyPark);
  if (viewChangeOrWrite && !sameIdSequence(prevIds, nextIds)) this.clearRange();
};

  // G-08: a plain page turn (no view change, no table write). The active cell and the range are held
  // PAGE-RELATIVE, so after the turn they address other absolute rows; report that rather than
  // change silently. The range is dropped (its rows are no longer on screen) with one range-change;
  // the active cell keeps its page-relative place (clamped to the new page, as clampActiveCell did)
  // and its new absolute position is reported once — unless it is the cell last reported (focusCell
  // already moved and reported it before turning the page). Only once the grid was engaged (before
  // that the active cell is the entry cell, not a position anyone was told about); not in virtual
  // mode (no pages) and not for a header cell (no row). Called from refreshRowModel.
  announcePageTurn = (rowCount: any) => {
  if (!this.isGrid() || this.rowsWindowed()) return;
  this.clearRange();
  // G-01: a page turn made to reach a parked absolute target (focusCell / editCell / editRow under
  // `manual`) reports nothing here — the rows on screen are still the old page's, and the target's
  // landing (landFocusAtAbs) reports the cell once its rows arrive. Dropping the target (a key,
  // a click) reports through that input instead.
  if (this.pendingAbsTarget != null) return;
  if (!this.activeCellEngaged || this._activeIsHeader.value || rowCount <= 0) return;
  const row = clamp(this._activeRow.value, 0, rowCount - 1);
  const col = this._activeColIndex.value;
  const absRow = this.toAbsRow(row);
  if (this.activeCellKey(false, absRow, col) === this.reportedActiveCell) return;
  this.emitActiveCellChange(false, absRow, col);
};

  // D-05 (now the FALLBACK of the Part 3 follow — see followActiveCell above): clamp the active
  // cell to bounds on an underlying-data change whose record could not be followed for a
  // navigation / reset reason (paging, page size, expand/collapse, an external data swap), and
  // on every change that left it in place. KEEP the same indices; clamp ONLY when the grid shrank
  // — NO bounce-to-top. Where the record CAN be found it is followed first (`follow.kind ===
  // 'move'`), and a record that left the view after a view change or a table write parks on its
  // column header (`'park'`) instead of falling through to whichever row now holds its index.
  // Gated by isGrid() so 'table' mode is entirely untouched. Invoked at the rowModelVer bump
  // path (refreshRowModel → followActiveCell).
  clampActiveCell = (rowCount: any, colCount: any, follow: any = null, editFollowPending = false, focusEmptyPark = false) => {
  if (!this.isGrid()) return;
  // B8/B23 React-stale guard: the bounds come from the FRESH model the caller (refreshRowModel)
  // just derived and passes in — NEVER re-read $data.rows here. `$data.rows = nextRows` is an
  // async useState on React, so bodyRowCount()/visibleColCount() would see the PRE-change model
  // and SKIP a legitimate shrink-clamp (a filter-to-fewer left the active cell / range corners
  // out of bounds on React only). Falls back to the live helpers when called without bounds.
  const colN = colCount != null ? colCount : this.visibleColCount();
  const rowN = rowCount != null ? rowCount : this.bodyRowCount();
  // B25: BEFORE re-indexing, detect whether DOM focus currently rests on a BODY cell that the
  // shrink will REMOVE (its row index exceeds the new bounds). We run synchronously BEFORE the
  // framework commits the new tbody (refreshRowModel calls us right after `$data.rows = nextRows`
  // — true on all six, incl React's async setState), so the doomed cell + its focus are still
  // observable in the OLD DOM. Only then do we arm a focus RECOVERY (after the re-render), so a
  // programmatic shrink (collapseAll/pageSize/data swap) never drops keyboard focus to <body>.
  // Focus elsewhere — a header sort button, an external control, an unfocused grid — is NOT a
  // doomed body cell, so recovery never STEALS focus on a routine re-sort/filter.
  // The recovery TARGET is derived from the doomed cell's OWN DOM coords (doomedRow/doomedCol),
  // NOT $data.activeRow/activeColIndex — those are React-stale (ROZ138) when a focusCell + the
  // shrink run inside one synchronous handler (focusCell's setActiveRow has not committed). The
  // DOM coords are always fresh.
  let recoverFocus = false;
  let doomedRow = -1;
  let doomedCol = 0;
  // Part 3: is DOM focus on ANY body cell of this grid (the follow re-focuses only then)?
  let focusOnBody = false;
  if (this.gridRoot) {
    const rootNode = this.gridRoot.getRootNode ? this.gridRoot.getRootNode() : null;
    const focusedEl = rootNode ? rootNode.activeElement : null;
    const focusedCell = focusedEl && focusedEl.closest ? focusedEl.closest('[data-grid-cell]') : null;
    if (focusedCell && this.ownedByGrid(focusedCell)) {
      const fRowAttr = focusedCell.getAttribute('data-row');
      const fColAttr = focusedCell.getAttribute('data-col-index');
      if (fRowAttr != null && fRowAttr !== '__header') {
        focusOnBody = true;
        const fr = parseInt(fRowAttr, 10);
        const fc = parseInt(fColAttr, 10);
        if (Number.isFinite(fr) && fr > rowN - 1) {
          recoverFocus = true;
          doomedRow = fr;
          doomedCol = Number.isFinite(fc) ? fc : 0;
        }
      }
    }
  }
  const maxCol = colN - 1;
  const col = clamp(this._activeColIndex.value, 0, maxCol < 0 ? 0 : maxCol);
  if (col !== this._activeColIndex.value) this._activeColIndex.value = col;
  // B6: an empty / all-filtered grid has NO body cell to hold the active cell. Park the active
  // cell on the leaf-header fallback (col 0) so the roving tab-stop stays on a REAL cell (never
  // an absent body cell → focus lost into <body>), and flag it so the next non-empty refresh
  // re-seats a body cell. The cellTabindex empty-fallback keeps exactly one header tab-stop.
  if (rowN <= 0) {
    this._activeIsHeader.value = true;
    this._activeHeaderLevel.value = this.headerLeafLevel();
    this._activeColIndex.value = 0;
    // B6 — `gridEmptyFallback` is a plain component-scope `let` (NOT $data): clampActiveCell is
    // reached through the mount-time refreshRowModel closure, so a `$data` READ here binds the
    // async-stale mount-time value on React (setState is async — the rangeActive / B23-nextRows
    // class). A synchronously-written plain `let` is read FRESH on all six so the empty→non-empty
    // recovery branch below actually runs on React too.
    this.gridEmptyFallback = true;
    this.clampRange(rowN - 1, colN - 1);
    // B25 does NOT actively focus in the EMPTY-grid case: B6 already keeps the grid keyboard-
    // reachable via the roving tab-stop on the header fallback (a tabindex=0, not a focus grab).
    // Moving DOM focus here would steal focus AND — on React — the fallback's @focusin
    // (setActiveIsHeader true) races the next clear-filter re-seat, leaving the tab-stop stuck on
    // the header. Focus recovery is for a shrink that leaves a VALID BODY cell to land on (below).
    // The one exception (final review #3, `focusEmptyPark`): a view change or a table write
    // emptied the grid while DOM focus was ON a body cell (or a just-committed edit expects it
    // back) — that focus is about to drop to <body>, so move it to the header fallback cell
    // (the roving tab stop). Never steals focus that is elsewhere.
    if (focusEmptyPark && (focusOnBody || editFollowPending)) this.recoverGridFocus('__header', 0, this.headerLeafLevel());
    return;
  }
  // B6 recovery: the body model returned. If we were parked on the empty-grid header fallback,
  // re-seat a valid BODY active cell (row 0) so the roving tab-stop lands back on a real body
  // cell. A user-driven header position (not the empty fallback) is left untouched.
  if (this.gridEmptyFallback) {
    this.gridEmptyFallback = false;
    this._activeIsHeader.value = false;
    this._activeRow.value = 0;
  }
  // Part 3 move: the record is still in the view at a NEW index — follow it. Emit the new
  // position (consumers tracking the active cell would otherwise hold a stale index) and, when
  // DOM focus was on a body cell of this grid, re-focus at the new position (which also scrolls
  // it into view). A pending B23 edit-follow owns focus instead (refreshRowModel resolves the
  // same row by identity). Fresh locals only — no $data re-read after the writes (ROZ138).
  if (follow && follow.kind === 'move') {
    const nextRow = follow.index;
    this._activeRow.value = nextRow;
    this.clampRange(rowN - 1, colN - 1);
    this.emitActiveCellChange(false, this.toAbsRow(nextRow), col);
    if (focusOnBody && !editFollowPending) this.focusCellWhenReady(nextRow, col);
    return;
  }
  // Part 3 park: the record left the view after a view change or one of the table's own
  // writes. Park on the column's leaf header (keeping the column) rather than falling through
  // to whichever record now sits at the old index — a typed character then lands on a header
  // and edits nothing. NOT the B6 empty-grid fallback (no gridEmptyFallback): this park is
  // user-visible and sticky until the person navigates. When DOM focus was on the vanished
  // cell (or a just-committed edit expects focus back), move focus to that header so it never
  // drops to <body> (the B25 problem).
  if (follow && follow.kind === 'park') {
    const level = this.headerLeafLevel();
    this._activeIsHeader.value = true;
    this._activeHeaderLevel.value = level;
    this.clampRange(rowN - 1, colN - 1);
    this.emitActiveCellChange(true, null, col, level);
    if (focusOnBody || editFollowPending) this.recoverGridFocus('__header', col, level);
    return;
  }
  if (!this._activeIsHeader.value) {
    const lastRow = rowN - 1;
    const maxRow = lastRow < 0 ? 0 : lastRow;
    const row = clamp(this._activeRow.value, 0, maxRow);
    if (row !== this._activeRow.value) this._activeRow.value = row;
  }
  // B8: clamp the range-selection corners to the same FRESH bounds (a sort/filter/paginate that
  // shrank the model would otherwise leave a stale rectangle → phantom copy rows + an
  // out-of-bounds getSelectedRange). Reconcile-only (no range-change emit here, B18/B19).
  this.clampRange(rowN - 1, colN - 1);
  // B25: recover DOM focus onto the re-indexed valid cell (deferred until the new model renders)
  // when the shrink removed the focused cell. The target is the DOOMED cell's own coords clamped
  // into the fresh bounds (React-stale-safe — see the doomedRow/doomedCol note above).
  if (recoverFocus) {
    const recRow = clamp(doomedRow, 0, rowN - 1);
    const recCol = clamp(doomedCol, 0, maxCol < 0 ? 0 : maxCol);
    this.recoverGridFocus(String(recRow), recCol, null);
  }
};

  // ══ Phase 87 87-04/87-05 — column-axis template windowing (D-06/D-11; declared HERE (after
  // the columnChrome/gridFocusNav imports above) so a forward cross-partial reference to
  // colsWindowed()/windowedColIndices() in the merged per-target output never TDZs on React —
  // the 87-02 useCallback-deps-array ordering lesson, the SAME reason remeasureColumnWindow()
  // below stays out of virtualization.rzts). ══
  // windowedHeadersFor(hg, hgLevel) (87-05): generalizes 87-04's windowedHeaderRow() (leaf-level
  // only) to EVERY header level with a CLAMPED colspan (D-11). A header spans the CONTIGUOUS run
  // of leaf-column indices [cursor, cursor + header.colSpan) — table-core lays out every header
  // level's `headers` array left-to-right over the SAME full leaf-column order, so walking a
  // running cursor by each header's OWN colSpan reconstructs its absolute leaf range with no
  // extra table-core calls. Intersect that range with windowedColIndices() (which already unions
  // the D-10 forced set): a header whose intersection is EMPTY is dropped entirely (a group
  // wholly outside the window renders no <th> at all — D-11); otherwise it is emitted as
  // { header, span } with span = the intersection SIZE (the clamp). Degrades to hg.headers
  // UNCHANGED (span = the header's own colSpan, or 1) when columns are not windowed — the
  // off-path the template's `:colspan="wh.span > 1 ? wh.span : null"` binding preserves
  // byte-identically (a bare colspan="1" would change the emitted markup on the unwindowed path).
  //
  // A-03: the emitted entry also carries the WIDTH of the in-window leaves, because the colspan
  // clamp above is only half the job. `thStyle` declared `Header.getSize()` — the sum of ALL
  // descendant leaves — against a colspan clamped to the leaves actually rendered. Under
  // `table-layout: fixed` a first-row spanning cell's declared width is divided across the
  // columns it spans, and only the first row establishes widths, so a group straddling the window
  // edge inflated every column it still rendered: measured on "Group A" (cols 10-14 @150px,
  // getSize() 750), each rendered group column went 150 -> 187.5 -> 250 -> 375 -> 750px as the
  // group scrolled out, and scrollWidth with it, 9000 -> 9600. Identical on all five light-DOM
  // targets. This is the SAME getSize()-vs-colspan mismatch the earlier Column.getSize() ->
  // Header.getSize() fix cured for the fully-in-window case, inverted: that one was a 5x
  // COLLAPSE, this is a 5x EXPANSION for the partial case. Summing the same leaves the clamp
  // counted keeps the declared width and the colspan describing the same set by construction.
  windowedHeadersFor = (hg: any, hgLevel: any) => {
  const headers = hg && hg.headers || [];
  if (!this.colsWindowed()) {
    return headers.map((h: any) => ({
      header: h,
      span: h && h.colSpan > 1 ? h.colSpan : 1,
      width: null
    }));
  }
  const idx = this.windowedColIndices();
  const idxSet = {};
  for (let i = 0; i < idx.length; i++) idxSet[idx[i]] = true;
  let cursor = 0;
  const out = [];
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    const leafCount = h && h.colSpan ? h.colSpan : 1;
    const start = cursor;
    const end = cursor + leafCount;
    cursor = end;
    let span = 0;
    let width = 0;
    for (let c = start; c < end; c++) if (idxSet[c]) {
      span = span + 1;
      width = width + this.columnSize(c);
    }
    if (span > 0) out.push({
      header: h,
      span,
      width
    });
  }
  return out;
};

  // windowedColSpan(): the body row's rendered <td> COUNT under column windowing — the windowed
  // cell slice length plus the two rdt-col-spacer cells, so the leading/trailing full-row spacer
  // <tr>s and the #detail <tr> span the SAME column count the body row actually renders (D-06/
  // D-11's alignment obligation under table-layout:fixed). Off → visibleColCount() unchanged
  // (byte-identical).
  windowedColSpan = () => this.colsWindowed() ? this.windowedColIndices().length + 2 : this.visibleColCount();

  // ── A-02: a column RESIZE must invalidate the column virtualizer's measurement cache ──────
  // `setOptions` is not enough, and this is a property of virtual-core, not of how we call it.
  // `getMeasurements()` is memoized on `[getMeasurementOptions(), itemSizeCacheVersion]`, and
  // `getMeasurementOptions()` is itself memoized on count / paddingStart / scrollMargin /
  // getItemKey / enabled / lanes / laneAssignmentMode — `estimateSize` is NOT among them. The
  // column axis feeds its widths ENTIRELY through `estimateSize: (i) => columnSize(i)` (it never
  // calls `measureElement`), so after a resize the memo returns the array built from the OLD
  // widths: measured on a 60x150px grid, dragging one column +1200px left `scrollWidth`
  // oscillating 9000 <-> 10200 as that column entered and left the window, and at scrollLeft 6000
  // the window started at index 37 where fresh geometry predicts 29. `measure()` is the only API
  // that bumps `itemSizeCacheVersion`, and it appeared ZERO times in this package or in
  // headless-core. Same defect for `resetColumnSizing()` and any programmatic `columnSizing` write.
  //
  // Guarded on a SIGNATURE rather than called unconditionally. `columnResizeMode` is 'onChange',
  // so `writeColumnSizing` fires on every pointermove of a drag; `measure()` clears the size cache
  // and calls `notify(false)`, which bumps `$data.windowVer` and therefore re-renders. Hashing the
  // widths (order-sensitive, so a pure A<->B swap that preserves the sum still trips it) makes the
  // steady state a ~N-integer-op no-op and guarantees the notify cannot feed itself: the second
  // pass sees an unchanged signature and returns.
  lastColSizeSig = 0;

  remeasureColumnSizes = () => {
  if (!this.colsWindowed() || !this.colVirtualizer || !this.colVirtualizer.measure) return;
  const n = this.columnCount();
  let sig = n;
  for (let i = 0; i < n; i++) sig = Math.imul(sig, 31) + this.columnSize(i) | 0;
  if (sig === this.lastColSizeSig) return;
  this.lastColSizeSig = sig;
  this.colVirtualizer.measure();
};

  // remeasureColumnWindow() (Phase 87 87-04): push a fresh column count/size into the SECOND
  // (horizontal) virtualizer on every row-model refresh — mirrors the row axis's
  // virtualizer.setOptions(virtualizerOptions()) + _willUpdate() re-feed in refreshRowModel, so a
  // runtime column-visibility/order/pinning change (all watched in the $watch list below) keeps
  // the column virtualizer's count in sync. Never a render helper (Pitfall 1); rides the EXISTING
  // refreshRowModel imperative re-feed cycle rather than adding a third scheduling path. Declared
  // HERE (DataTable.rozie's own script), not in virtualization.rzts — see that file's comment for
  // why: it must call columnVirtualizerOptions() (windowing.rzts), and a function inside
  // virtualization.rzts calling into windowing.rzts is a forward-reference TDZ on React (the
  // 87-02 predicate-layer lesson, one file-grouping boundary over).
  remeasureColumnWindow = () => {
  if (!this.colsWindowed() || !this.colVirtualizer) return;
  this.colVirtualizer.setOptions(this.columnVirtualizerOptions());
  this.remeasureColumnSizes();
  this.colVirtualizer._willUpdate();
};

  // B6 (phase 63 wave-11) — "the active cell is parked on the empty-grid header fallback" control
  // flag, written + read ONLY inside clampActiveCell (never bound in the template). It MUST be a
  // plain component-scope `let` (React hoists to useRef), NOT a $data reactive field: clampActiveCell
  // is reached through the mount-time refreshRowModel closure, so a `$data.gridEmptyFallback` READ
  // there binds the async-stale mount-time value on React (setState is async — the rangeActive /
  // pendingEditFollow / B23-nextRows stale-read class). With the body re-populated after a filter
  // CLEAR, that stale read skipped the recovery branch on React → the roving tab-stop stayed on the
  // header fallback (columnheader) instead of re-seating a body cell (the B6 recovery gap). A
  // synchronously-written plain `let` is read fresh on all six → the empty→non-empty recovery
  // re-seats activeRow 0 on React too. The other 5 targets are byte-behaviorally identical (they
  // already read reactive $data synchronously). A top-level reassigned `let` referenced from the
  // refreshRowModel/clampActiveCell chain → React hoists to useRef → persists per-instance.
  gridEmptyFallback = false;

  // Part 3: has the active cell ever been placed on a grid cell (a focusin on a cell — click, Tab-in,
  // keyboard nav, focusCell)? Until then the active cell is only the D-04 ENTRY cell, not a record
  // cursor, so a mount-time re-derive (columns registering, grouping engaging) must not drag it off
  // row 0 by following whichever record happened to sit there. Plain `let` (ROZ138-safe).
  activeCellEngaged = false;

  // ══ Cell-range selection (phase 51 plan 04 / req-7 / D-07) ═══════════════════════════════
  // A rectangular cell range over the FULL visible model, addressed BY INDEX PAIRS
  // (rangeAnchor/rangeFocus = { rowIndex, colIndex }) — NEVER a stored DOM node, so the
  // highlight reattaches to the correct cells across virtualization recycling (the
  // activeRow/activeColIndex invariant). ONE-WAY (D-07): exposed via getSelectedRange +
  // range-change, NOT a model:true slice. Coexists with — and is visually distinct from —
  // the row-selection slice (the two never touch each other's state).
  // inRange(rIdx, cIdx): is the cell at the visible-model index pair inside the current
  // rectangle? Pure index math (the min/max box of anchor+focus). False when no range —
  // the byte-identical-off guard for the range markup (no anchor/focus → no :data-in-range).
  // rangeTransition: set true while extendRange/setRangeFocus moves DOM focus to the new
  // range-focus corner. That focus move fires @focusin → syncActiveFromEvent with NO shiftKey
  // (a programmatic focus carries no modifier), which would otherwise clearRange() and wipe the
  // range we just set. The flag suppresses that collapse for the in-flight focus settle (the
  // editTransition blur-guard precedent). A top-level let → React hoists to useRef.
  rangeTransition = false;

  // rangeClickPending: set by onGridMouseDown on a Shift+Click (the range is set off the
  // pointer event's shiftKey BEFORE the cell's focusin fires); the follow-up focusin reads it
  // to SKIP the range-collapse (a focusin carries no reliable shiftKey).
  // B-11: it holds the CELL `{ isHeader, r, c }` the Shift+Click landed on, not a boolean, and
  // is null when idle. Shift+Click on the already-focused cell fires no focusin, so a boolean
  // was left armed and the NEXT ordinary click/Tab consumed it and skipped its own collapse,
  // stranding a painted rectangle. Coordinate-matched, that leak is self-healing: a focusin on
  // any other cell clears it and collapses normally. Cleared on BOTH branches of the consume.
  rangeClickPending: any = null;

  // 1.0 §2 — reportedActiveCell: the activeCellKey of the position the last active-cell-change
  // reported (null = nothing reported yet, or cleared by clearActiveCell). The click / Tab-in
  // focusin path emits only when the landed cell differs from it, so a mousedown→focusin pair or
  // a focus re-seat never double-emits. pointerCellPending: the "data-row|data-col-index" of the
  // cell a grid @mousedown landed on, consumed by the focusin that follows (marks that focusin as
  // a click). Cleared by the focusin, a keydown, the click, and focusCell, so a mousedown on the
  // already-focused cell (no focusin) cannot leak into a later programmatic focus.
  reportedActiveCell: any = null;

  pointerCellPending: any = null;

  // B19: a SYNCHRONOUS mirror of "a range currently exists" — extendRange/setRangeFocus set it
  // true, clearRange/clampRange-to-empty set it false. clearRange is invoked TWICE in one plain-
  // arrow keydown (the explicit collapse + the focusin that follows the programmatic focus move);
  // on React `$data.rangeAnchor = null` is an async setState, so the SECOND clearRange's
  // `$data.rangeAnchor == null` guard reads the STALE (pre-write) range and fires a duplicate
  // range-change. This module-let is written synchronously (no setState async), so the second
  // clearRange sees `rangeActive === false` and returns → exactly ONE range-change per real drop
  // across all six targets. A top-level let → React hoists to useRef.
  rangeActive = false;

  inRange = (rIdx: any, cIdx: any) => {
  const a = this._rangeAnchor.value;
  const f = this._rangeFocus.value;
  if (!a || !f) return false;
  const r0 = a.rowIndex < f.rowIndex ? a.rowIndex : f.rowIndex;
  const r1 = a.rowIndex > f.rowIndex ? a.rowIndex : f.rowIndex;
  const c0 = a.colIndex < f.colIndex ? a.colIndex : f.colIndex;
  const c1 = a.colIndex > f.colIndex ? a.colIndex : f.colIndex;
  return rIdx >= r0 && rIdx <= r1 && cIdx >= c0 && cIdx <= c1;
};

  // getSelectedRange(): the current range as plain integers — { anchor, focus } each a
  // { rowIndex, colIndex } pair (or null when no range). T-49-02: positions only, no row
  // data, no DOM node. Used by the getSelectedRange $expose verb AND every range-change emit
  // (the single payload source) AND copyRange/fillRange (the rectangle they operate over).
  getSelectedRange: () => DataTableRange = () => {
  // B8: clamp the corners to the CURRENT bounds ON READ so the verb (and the range-change emit
  // payload) never reports a corner past a shrunken model — React-stale-safe (the eager
  // refreshRowModel clamp is async-defeated on React; this read-time clamp is the guarantee).
  const a = this._rangeAnchor.value;
  const f = this._rangeFocus.value;
  if (!a && !f) return {
    anchor: null,
    focus: null
  };
  const maxRow = this.bodyRowCount() - 1;
  const maxCol = this.visibleColCount() - 1;
  if (maxRow < 0 || maxCol < 0) return {
    anchor: null,
    focus: null
  };
  // 1.0 surface freeze §1: the corners are stored PAGE-RELATIVE (they index $data.rows); the
  // public verb reports the ABSOLUTE display-order index (toAbsRow; offset 0 when virtual).
  const clampCorner = (c: any) => c == null ? null : {
    rowIndex: this.toAbsRow(clamp(c.rowIndex, 0, maxRow)),
    colIndex: clamp(c.colIndex, 0, maxCol)
  };
  return {
    anchor: clampCorner(a),
    focus: clampCorner(f)
  };
};

  // isFillHandleCell(rIdx, cIdx): is this cell the BOTTOM-RIGHT corner of the current range?
  // That corner hosts the fill-handle affordance (req-8 / D-04). False without a range — the
  // byte-identical-off guard for the handle markup (no range → no handle).
  isFillHandleCell = (rIdx: any, cIdx: any) => {
  const a = this._rangeAnchor.value;
  const f = this._rangeFocus.value;
  if (!a || !f) return false;
  const r1 = a.rowIndex > f.rowIndex ? a.rowIndex : f.rowIndex;
  const c1 = a.colIndex > f.colIndex ? a.colIndex : f.colIndex;
  return rIdx === r1 && cIdx === c1;
};

  // emitRangeChange(anchor, focus): fire range-change with the FRESH range corners passed by
  // the caller — NOT a re-read of $data.rangeAnchor/rangeFocus. The range corners are <data>
  // (useState on React), so re-reading right after the same-tick setState returns the STALE
  // pre-write value (ROZ138). extendRange/setRangeFocus thread the just-computed locals through
  // here so the emitted payload matches the write. The single call site keeps the count
  // predictable (React multi-emit dedup, D-07). One-way notification.
  // B-10 — announce the selection alongside the emit. This is the SINGLE site every range
  // mutation funnels through (shift+arrow via extendRange, shift+click and drag-select and
  // fill-drag via setRangeFocus, Ctrl+A via selectAllBody), so one announce here covers all of
  // them; guarding the callers individually would be five chances to miss one.
  //
  // Writes $data.rangeAnnounce directly rather than importing clipboardFill's announce(): that
  // helper drives pasteAnnounce, and a range move must not overwrite a paste/validation message
  // the user has not heard yet (hence the separate key + region). `polite` + `aria-atomic` means
  // a fast drag replaces the pending text instead of queueing every intermediate rectangle.
  rangeSummary = (anchor: any, focus: any) => {
  if (!anchor || !focus) return '';
  const rows = Math.abs(focus.rowIndex - anchor.rowIndex) + 1;
  const cols = Math.abs(focus.colIndex - anchor.colIndex) + 1;
  return this.labelsFor().rangeSelected(rows, cols);
};

  // 1.0 surface freeze §1: callers pass the PAGE-RELATIVE stored corners; the payload carries the
  // ABSOLUTE display-order row index (the same space getSelectedRange reports).
  absCorner = (c: any) => c == null ? null : {
  rowIndex: this.toAbsRow(c.rowIndex),
  colIndex: c.colIndex
};

  emitRangeChange = (anchor: any, focus: any) => {
  this._rangeAnnounce.value = this.rangeSummary(anchor, focus);
  this.dispatchEvent(new CustomEvent<DataTableRangeChangePayload>("range-change", {
    detail: {
      anchor: this.absCorner(anchor),
      focus: this.absCorner(focus)
    },
    bubbles: false,
    composed: false
  }));
};

  // extendRange(dRow, dCol): move rangeFocus by the (row,col) delta, clamped to the grid
  // bounds, seeding rangeAnchor from the active cell when no range exists yet (Shift+Arrow
  // from a bare active cell starts a 1×N / N×1 rectangle anchored at that cell). Body cells
  // only (header rows are not range-selectable). Emits range-change from this single site.
  extendRange = (dRow: any, dCol: any) => {
  if (this._activeIsHeader.value) return;
  const maxRow = this.bodyRowCount() - 1;
  const maxCol = this.visibleColCount() - 1;
  if (maxRow < 0 || maxCol < 0) return;
  // Seed the anchor + focus from the active cell on the FIRST extend (no range yet).
  let anchor = this._rangeAnchor.value;
  let focus = this._rangeFocus.value;
  const hadRange = !!(anchor && focus);
  if (!anchor || !focus) {
    anchor = {
      rowIndex: this._activeRow.value,
      colIndex: this._activeColIndex.value
    };
    focus = {
      rowIndex: this._activeRow.value,
      colIndex: this._activeColIndex.value
    };
  }
  const nextRow = clamp(focus.rowIndex + dRow, 0, maxRow);
  const nextCol = clamp(focus.colIndex + dCol, 0, maxCol);
  const nextFocus = {
    rowIndex: nextRow,
    colIndex: nextCol
  };
  // B-02: the cell that holds focus before this extend (read before the writes below).
  const focusMoves = nextRow !== this._activeRow.value || nextCol !== this._activeColIndex.value;
  this._rangeAnchor.value = anchor;
  this._rangeFocus.value = nextFocus;
  this.rangeActive = true;
  // Keep the active cell tracking the moving focus corner (so a follow-up F2 / arrow acts
  // from the range's leading edge, the spreadsheet convention).
  this._activeRow.value = nextRow;
  this._activeColIndex.value = nextCol;
  // Suppress the focus-move's @focusin clearRange (no shiftKey on a programmatic focus): the
  // settle on the new focus corner is part of THIS range extension, not a fresh navigation.
  // B-02: armed ONLY when focus really moves to another cell. A clamped extend (Shift+Arrow into
  // the grid edge) re-focuses the cell that already has focus, so no focusin ever consumes the
  // flag; left armed, it made the NEXT click / Home / PageDown keep the old range, and Delete /
  // Cut then acted on a range the user had left. Compared with the active cell rather than the
  // old focus corner: after a drag-select the two differ, and a clamped Shift+Arrow there still
  // moves focus from the drag's start cell to the corner.
  if (focusMoves) this.rangeTransition = true;
  this.focusActiveCell(nextRow, nextCol, false);
  // B18: emit range-change ONLY on an actual change. A clamped no-op (a range already exists
  // and the focus corner did not move — Shift+Arrow into the grid boundary) is not a selection
  // change → no emit. Seeding a brand-new range (no prior range) is always a change (the
  // rectangle came into existence) even if its first corner is a degenerate 1×1.
  if (!hadRange || nextRow !== focus.rowIndex || nextCol !== focus.colIndex) {
    this.emitRangeChange(anchor, nextFocus);
  }
};

  // setRangeFocus(rIdx, cIdx, anchorR, anchorC): set the moving corner to an explicit cell
  // (Shift+Click, or a drag-select's pointermove), seeding the anchor when no range exists yet.
  // Clamped to bounds. Emits range-change from this single site.
  //
  // B-01: the anchor seed is EXPLICIT when the caller knows it. Seeding it from
  // `$data.activeRow`/`$data.activeColIndex` is only correct if that state is live at the moment
  // the seed happens — and inside a drag-select it is not on React, where the document
  // pointermove closure captures the render-scoped consts from the render that ran BEFORE the
  // mousedown. Native focus moves as mousedown's DEFAULT ACTION, after handlers return, so at
  // `beginRangeDrag` time the active cell is still the PRE-mousedown one and React can never
  // show that closure a newer value. Dragging (5,2)→(7,3) on a fresh grid anchored at (0,0) and
  // selected the whole rectangle from there — which Ctrl+X and Delete then destroy.
  // The other five targets read `$data.activeRow` LIVE inside `move` (by then focusin has synced
  // it), so they were accidentally correct; taking the anchor from the caller removes the read
  // entirely and makes all six correct for the same reason. Falls back to the active cell when no
  // explicit anchor is passed — Shift+Click, where "the anchor is where you already were" IS the
  // active cell and the read happens synchronously in the same handler.
  // The two anchor params carry EXPLICIT `= null` defaults, and that is load-bearing, not style:
  // the emitted per-target signature types every declared param as REQUIRED, so the Shift+Click
  // call site's two-argument `setRangeFocus(row, col)` fails the strict leaf typecheck with
  // TS2554 "Expected 4 arguments, but got 2" on react and solid. Same rule the `focusActiveCell`
  // comment in gridKeydownHandlers records for its own optional params.
  // B-04: an EXPLICIT anchor wins over the stored one. A drag-select and a fill drag know their
  // anchor; reading `$data.rangeAnchor` first meant a drag over an existing range extended the OLD
  // range on React, whose pointermove closure still holds the mousedown render's anchor after the
  // focusin cleared it. Shift+Click passes no anchor and keeps the stored one.
  setRangeFocus = (rIdx: any, cIdx: any, anchorR = null, anchorC = null) => {
  const maxRow = this.bodyRowCount() - 1;
  const maxCol = this.visibleColCount() - 1;
  if (maxRow < 0 || maxCol < 0) return;
  let anchor: any = null;
  if (anchorR != null && anchorC != null) {
    anchor = {
      rowIndex: clamp(Math.trunc(Number(anchorR)) || 0, 0, maxRow),
      colIndex: clamp(Math.trunc(Number(anchorC)) || 0, 0, maxCol)
    };
  }
  if (!anchor) anchor = this._rangeAnchor.value;
  if (!anchor) anchor = {
    rowIndex: this._activeRow.value,
    colIndex: this._activeColIndex.value
  };
  const r = clamp(Math.trunc(Number(rIdx)) || 0, 0, maxRow);
  const c = clamp(Math.trunc(Number(cIdx)) || 0, 0, maxCol);
  const nextFocus = {
    rowIndex: r,
    colIndex: c
  };
  this._rangeAnchor.value = anchor;
  this._rangeFocus.value = nextFocus;
  this.rangeActive = true;
  this.emitRangeChange(anchor, nextFocus);
};

  // selectAllBody(): the §8 (260709-3qt) Ctrl+A whole-body select — set the range to span EVERY
  // body cell (anchor at the first body cell (0,0), moving corner at the last (maxRow, maxCol)),
  // driving the SAME range corners shift+arrow / setRangeFocus use. Emits range-change from a single
  // site (the emitRangeChange contract — pass the FRESH corners, never a $data re-read). No-op on an
  // empty grid. Body cells only — a header-active Ctrl+A is gated OUT by the caller (never builds a
  // range from a header). rangeActive is set synchronously so a follow-up clearRange collapses it.
  selectAllBody = () => {
  const maxRow = this.bodyRowCount() - 1;
  const maxCol = this.visibleColCount() - 1;
  if (maxRow < 0 || maxCol < 0) return;
  const anchor = {
    rowIndex: 0,
    colIndex: 0
  };
  const focus = {
    rowIndex: maxRow,
    colIndex: maxCol
  };
  this._rangeAnchor.value = anchor;
  this._rangeFocus.value = focus;
  this.rangeActive = true;
  this.emitRangeChange(anchor, focus);
};

  // ── B-04: where does a range EXTENSION measure its delta from? ──────────────────────────
  // `extendRange(dRow, dCol)` applies its delta to the range's FOCUS corner, not to the active
  // cell. For shift+arrow the two always agree (extendRange writes the active cell to the new
  // focus on every step), but two paths deliberately move the focus corner WITHOUT syncing the
  // active cell: a drag-select (`setRangeFocus`, which leaves the active cell on the mousedown
  // anchor) and Ctrl+A (`selectAllBody`, which sets both corners outright). After either,
  // Ctrl/Cmd+Shift+Arrow computed "distance from the active cell to the edge" and then added it
  // to a DIFFERENT cell. Drag (5,2)->(7,3) then Ctrl+Shift+ArrowUp extended to row 2 instead of
  // row 0; Ctrl+Shift+ArrowLeft to column 1 instead of column 0 — an extend-to-edge that stops
  // short of the edge by exactly the gap between the two.
  //
  // These report the corner extendRange will actually move, so the delta and its target are the
  // same cell by construction. No range yet -> the active cell IS the focus corner.
  rangeFocusRow = () => {
  const f = this._rangeFocus.value;
  return f && f.rowIndex != null ? f.rowIndex : this._activeRow.value;
};

  rangeFocusCol = () => {
  const f = this._rangeFocus.value;
  return f && f.colIndex != null ? f.colIndex : this._activeColIndex.value;
};

  // B-15: the APG grid pattern's Ctrl+Space — select the COLUMN containing the focused cell.
  // Expressed as a full-height rectangle over the SAME range corners shift+arrow and Ctrl+A
  // drive, so Ctrl+C / Ctrl+X / Delete / the fill handle all act on it with no new machinery
  // and no second selection concept for a consumer to reason about. Emits through the single
  // emitRangeChange funnel (fresh corners, never a $data re-read). No-op on an empty grid, and
  // header-active is gated OUT by the caller, exactly as selectAllBody is.
  selectActiveColumn = () => {
  const maxRow = this.bodyRowCount() - 1;
  const maxCol = this.visibleColCount() - 1;
  if (maxRow < 0 || maxCol < 0) return;
  const c = clamp(Math.trunc(Number(this._activeColIndex.value)) || 0, 0, maxCol);
  const anchor = {
    rowIndex: 0,
    colIndex: c
  };
  const focus = {
    rowIndex: maxRow,
    colIndex: c
  };
  this._rangeAnchor.value = anchor;
  this._rangeFocus.value = focus;
  this.rangeActive = true;
  this.emitRangeChange(anchor, focus);
};

  // clearRange(): drop the rectangle (a non-shift navigation / edit-entry collapses any
  // range back to a single active cell). Cheap no-op when no range is set (the guard keeps a
  // plain navigation with no active range from emitting). B19: when a range DID exist, emit
  // range-change with null corners so a consumer mirroring the selection through the event sees
  // the drop — without this they hold a STALE rectangle after every non-shift navigation /
  // edit-entry collapse (getSelectedRange already reports null, but the event never fired).
  clearRange = () => {
  // B19: gate on the SYNCHRONOUS rangeActive mirror, NOT a $data re-read. clearRange runs twice
  // in one plain-arrow keydown (explicit collapse + the focusin after the programmatic focus
  // move); on React `$data.rangeAnchor = null` is async, so a `$data.rangeAnchor == null` guard
  // would let the SECOND call through and emit a duplicate range-change. rangeActive flips
  // synchronously → the second call returns here.
  if (!this.rangeActive) return;
  this.rangeActive = false;
  this._rangeAnchor.value = null;
  this._rangeFocus.value = null;
  this.emitRangeChange(null, null);
};

  // B8: clamp the range corners to the current grid bounds after an underlying-data change
  // (sort/filter/paginate/page-size all re-derive the row model). A range whose rows now exceed
  // the shrunken model would otherwise leave STALE/phantom corners → a copy serializes empty
  // rows past the model's end (and getSelectedRange reports out-of-bounds corners). We CLAMP each
  // corner into [0,maxRow]×[0,maxCol] (preserving a valid rectangle — a corner that clamps onto
  // another keeps the range non-empty); when no selectable body cell remains the rectangle is
  // dropped. Does NOT emit range-change here — the clamp is a reconcile, not a user selection
  // move (the emit-on-change work, B18/B19, lands in plan 63-05). Called from clampActiveCell.
  clampRange = (maxRowArg: any, maxColArg: any) => {
  const a = this._rangeAnchor.value;
  const f = this._rangeFocus.value;
  if (!a && !f) return;
  // Bounds passed from the FRESH model (clampActiveCell → refreshRowModel's nextRows) so the
  // shrink-clamp is React-stale-safe; fall back to the live helpers for a direct call.
  const maxRow = maxRowArg != null ? maxRowArg : this.bodyRowCount() - 1;
  const maxCol = maxColArg != null ? maxColArg : this.visibleColCount() - 1;
  if (maxRow < 0 || maxCol < 0) {
    this._rangeAnchor.value = null;
    this._rangeFocus.value = null;
    this.rangeActive = false;
    return;
  }
  if (a) {
    const ar = clamp(a.rowIndex, 0, maxRow);
    const ac = clamp(a.colIndex, 0, maxCol);
    if (ar !== a.rowIndex || ac !== a.colIndex) this._rangeAnchor.value = {
      rowIndex: ar,
      colIndex: ac
    };
  }
  if (f) {
    const fr = clamp(f.rowIndex, 0, maxRow);
    const fc = clamp(f.colIndex, 0, maxCol);
    if (fr !== f.rowIndex || fc !== f.colIndex) this._rangeFocus.value = {
      rowIndex: fr,
      colIndex: fc
    };
  }
};

  // announce(msg): write the polite aria-live PASTE-announce region (D-03 — "N of M cells
  // pasted"). SEPARATE from the validation invalidMsg region (different semantics). '' clears it.
  announce = (msg: any) => {
  this._pasteAnnounce.value = msg != null ? msg : '';
};

  // B11: copy / paste (and the Cut verb plan 63-09 adds) are NO-OPS while a HEADER cell is
  // active. A header has no body value to copy, and a paste anchored at a header would silently
  // write body row 0 at the header's column (a silent body mutation, borderline P0). This is the
  // SINGLE reusable guard every clipboard entry path checks — copyRange/pasteRange self-guard
  // with it AND the onGridKeyDown Ctrl+C/Ctrl+V branches gate on it (so the native shortcut is
  // left untouched on a header). Plan 63-09's Cut reuses this exact predicate.
  clipboardActiveAllowed = () => !this._activeIsHeader.value;

  // fieldOfColId: the row-object key (accessorKey) to write for a column id — the same
  // accessorKey-or-id rule the edit funnels use. Used by paste/fill to apply values by field.
  fieldOfColId = (colId: any) => {
  const d = this.defFor(colId);
  return d ? d.accessorKey != null ? d.accessorKey : colId : colId;
};

  // normalizedRange(): the current rectangle as { r0, r1, c0, c1 } (min/max of anchor+focus),
  // or null when no range. The shared rectangle source for copy/paste/fill. B8: the corners are
  // CLAMPED to the CURRENT grid bounds ON READ (read at call time → React-stale-safe), so a copy
  // after a filter-to-fewer can never serialize phantom rows past the shrunken model even when
  // the stored corners were not eagerly re-clamped (refreshRowModel's clamp is async-defeated on
  // React; this read-time clamp is the cross-target guarantee). Returns null when no body cell
  // remains.
  normalizedRange = () => {
  const a = this._rangeAnchor.value;
  const f = this._rangeFocus.value;
  if (!a || !f) return null;
  const maxRow = this.bodyRowCount() - 1;
  const maxCol = this.visibleColCount() - 1;
  if (maxRow < 0 || maxCol < 0) return null;
  const ar = clamp(a.rowIndex, 0, maxRow);
  const ac = clamp(a.colIndex, 0, maxCol);
  const fr = clamp(f.rowIndex, 0, maxRow);
  const fc = clamp(f.colIndex, 0, maxCol);
  return {
    r0: ar < fr ? ar : fr,
    r1: ar > fr ? ar : fr,
    c0: ac < fc ? ac : fc,
    c1: ac > fc ? ac : fc
  };
};

  // rangeToTsv(): serialize the current range to TSV — rows joined by '\n', cells by '\t',
  // reading each cell's value off the visible model by index (cellValueAt). A single active
  // cell (no range) serializes that one cell. Each field is B10-escaped. Pure read — never writes.
  // C2 (quick 260906-cvo) — DELIBERATE NON-CHANGE: this is a READ, unlike applyGridToRange's
  // write funnel, and stays UNGUARDED for a group-header row on purpose. cellValueAt reads the
  // column's DISPLAYED aggregate value on a group row (table-core's cell.getValue()), which is
  // exactly what the user sees — serializing it is correct behavior, not a leak. Do not "fix"
  // this asymmetry; it is intentional.
  rangeToTsv = () => {
  const box = this.normalizedRange();
  const r0 = box ? box.r0 : this._activeRow.value;
  const r1 = box ? box.r1 : this._activeRow.value;
  const c0 = box ? box.c0 : this._activeColIndex.value;
  const c1 = box ? box.c1 : this._activeColIndex.value;
  const grid = [];
  for (let r = r0; r <= r1; r++) {
    const cells = [];
    for (let c = c0; c <= c1; c++) {
      const v = this.cellValueAt(r, c);
      cells.push(v == null ? '' : String(v));
    }
    grid.push(cells);
  }
  // G-03: serializeTsv escapes each field and keeps a trailing empty cell readable on the way back.
  return serializeTsv(grid);
};

  // copyRange(): write the current range as TSV to the clipboard (async). No-op when the
  // async Clipboard API is unavailable (older/insecure contexts) — a copy is best-effort.
  // B-07: is the async Clipboard API actually usable? Ctrl+C / Ctrl+X / Ctrl+V used to
  // `e.preventDefault()` FIRST and only then call a verb that self-guards on
  // `navigator.clipboard`, so on any page where the API is absent — an insecure `http://` origin,
  // a permissions policy, an older embedded webview — the browser's OWN copy/cut/paste was
  // suppressed and nothing took its place. The keystroke did nothing at all. These predicates
  // move the check into the keymap's branch CONDITION (gridKeydownHandlers.rzts), so an
  // unavailable API means the branch does not match and the native default runs. Separate
  // read/write predicates because a context can grant one and not the other.
  clipboardWriteAvailable = () => typeof navigator !== 'undefined' && !!navigator.clipboard && typeof navigator.clipboard.writeText === 'function';

  clipboardReadAvailable = () => typeof navigator !== 'undefined' && !!navigator.clipboard && typeof navigator.clipboard.readText === 'function';

  copyRange = () => {
  // B11: never copy from a header-active state (the reusable clipboard guard).
  if (!this.clipboardActiveAllowed()) return;
  if (typeof navigator === 'undefined' || !navigator.clipboard || !navigator.clipboard.writeText) return;
  try {
    const p = navigator.clipboard.writeText(this.rangeToTsv());
    if (p && p.catch) p.catch(() => {});
  } catch (err: any) {/* best-effort copy */}
};

  // applyGridToRange(grid, originRow, originCol): the SHARED write path for paste + fill. Walks
  // the grid (string[][]) anchored at (originRow, originCol), CLAMPED to the grid bounds (no
  // unbounded loop — T-51-02). For each target cell: count it (total); SKIP if the column is
  // non-editable (D-03) or the per-column validator rejects the value (D-03, T-51-01 — the
  // value passes runValidator as plain string DATA before any write); else stage it into ONE
  // running fresh array (replaceRowValue) and record the committed cell. After the walk: ONE
  // writeData (the single r-model:data write), ONE cell-edit-commit per COMMITTED cell, and the
  // N-of-M aria-live announce. Returns { wrote, total }.
  // B-09 — `op` names the OPERATION in the aria-live summary. This funnel serves paste, cut,
  // range-delete, fill AND the column update, so hardcoding "pasted" made a Cut announce "3 of 3
  // cells pasted" and a Delete announce the same — actively wrong for a screen-reader user, who has
  // no other signal that the destructive operation they invoked actually happened. `op` is one of
  // 'paste' | 'cut' | 'clear' | 'fill' | 'update' (DataTableCellsChangedOp) and is handed to
  // labels.cellsChanged / labels.noCellsChanged (surface freeze §5); defaults to 'paste'.
  // applyGridToRange is the grid-shaped front door: it turns the grid into a list of cell writes
  // (row-major, anchored at the origin) and hands them to applyCellWrites, which owns every rule
  // below. B-03: the fill handle builds its write list directly (helpers/rangeFill.ts fillPlan) so it
  // can leave its own source cells out and carry each source's RAW value.
  applyGridToRange = (grid: any, originRow: any, originCol: any, op: any) => {
  const writes = [];
  for (let gr = 0; gr < grid.length; gr++) {
    const cols = grid[gr] || [];
    for (let gc = 0; gc < cols.length; gc++) writes.push({
      r: originRow + gr,
      c: originCol + gc,
      value: cols[gc]
    });
  }
  return this.applyCellWrites(writes, op);
};

  // applyCellWrites(writes, op): the shared write funnel. `writes` is a row-major list of
  // { r, c, value } addressed by visible body index. A write outside the grid bounds is dropped
  // (T-51-02) but still counts toward the announced total (G-16): a paste taller or wider than
  // what is left of the page used to announce "3 of 3 cells pasted" for a 20-row clipboard, with
  // nothing to say the rest was cut off. Now it reads "3 of 20".
  // The rows are resolved here; the staging, the single writeData, the emits and the announce are
  // writeCellTargets below, which the deferred Cut clear (clearCutCells) also uses.
  applyCellWrites = (writes: any, op: any) => {
  const opName = op || 'paste';
  const rowList = this._rows.value || [];
  const maxRow = this.bodyRowCount() - 1;
  const maxCol = this.visibleColCount() - 1;
  if (maxRow < 0 || maxCol < 0) return {
    wrote: 0,
    changed: 0,
    total: 0
  };
  let total = 0;
  // Fix round 1: writes past the table edge. They count toward the attempted total (G-16) but not
  // toward "N cells were invalid or read-only" — nothing was wrong with them.
  let clipped = 0;
  const targets = [];
  const baseData = this.currentData();
  let rowSeen = -1;
  let rowObjAt: any = null;
  let rowGrouped = false;
  let rowPlaceholder = false;
  let rowUnlocatable = false;
  for (let wi = 0; wi < writes.length; wi++) {
    const w = writes[wi];
    const r = w.r;
    const c = w.c;
    if (r < 0 || r > maxRow || c < 0 || c > maxCol) {
      total = total + 1;
      clipped = clipped + 1;
      continue;
    }
    if (r !== rowSeen) {
      rowSeen = r;
      rowObjAt = rowList[r];
      // C2 (quick 260906-cvo) — hoisted ONCE per ROW (never per cell): a group-header row's
      // `original` is table-core's `leafRows[0].original` (a synthetic row), so a write
      // resolved through it silently lands on an unrelated record. This ONE placement closes
      // pasteRange, cutRange, clearActiveRange AND fillRange — all four build a grid and hand
      // it to this single funnel, so guarding the four callers individually would be four
      // chances to miss one. (The deferred Cut clear applies the same three rules when it
      // snapshots its rows — see cutRange.)
      rowGrouped = this.rowIsGrouped(rowObjAt);
      // Debug 260926-dtl-edit-guard: a LAZY PLACEHOLDER row (virtual+manual+rowCount, a row not
      // loaded yet) has no real underlying record — rowOriginalAt(r) returns the placeholder
      // sentinel ({__rdtLazyPlaceholder:true,index:i}, virtualization.rzts), which is never IN
      // currentData() (only the consumer's own array is), so sourceIndexOfRow's data.indexOf(...)
      // is always -1 and falls back to the VISIBLE index — either a no-op write with a FABRICATED
      // cell-edit-commit, or, inside a sparse hole, the hole gets clobbered with a partial row via
      // replaceRowValue. Hoisted per-ROW exactly like rowGrouped above.
      rowPlaceholder = this.rowIsLazyPlaceholder(rowObjAt);
      // Audit C-01 (0.9.2): a getSubRows CHILD row's record is not in the top-level data array
      // either (its `original` lives in its parent's children), so sourceIndexOfRow is -1 and a
      // write could only land on a DIFFERENT top-level record. Skipped per ROW like the two above.
      rowUnlocatable = !!rowObjAt && this.sourceIndexIn(rowObjAt, baseData || []) < 0;
    }
    // A group-row / placeholder-row cell still counts toward `total` — it is a skipped
    // TARGET, exactly like a non-editable or validator-rejected cell — so the "N of M cells
    // pasted" / "no cells pasted" announce keeps its existing semantics (never silently
    // under-reports M).
    total = total + 1;
    if (rowGrouped || rowPlaceholder || rowUnlocatable) continue;
    const cellAt = rowObjAt ? this.visibleCellsFor(rowObjAt)[c] : null;
    const colId = cellAt && cellAt.column ? cellAt.column.id : null;
    if (colId == null) continue;
    targets.push({
      srcIndex: this.sourceIndexIn(rowObjAt, baseData || []),
      record: rowObjAt ? rowObjAt.original : null,
      rowId: rowObjAt ? rowObjAt.id : null,
      colId,
      raw: w.value
    });
  }
  return this.writeCellTargets(targets, opName, baseData, total, clipped);
};

  // writeCellTargets(targets, op, baseData, total, clipped): stage every resolved target
  // { srcIndex, record, rowId, colId, raw } over `baseData` and write the result once.
  // B-08: `applied` and `committed` are DIFFERENT counts and used to be one.
  //   applied   — targets whose value now equals what was pasted, INCLUDING the ones that
  //               already did. This is the announce's numerator: from the user's point of
  //               view a cell that already held the pasted value was pasted successfully, and
  //               reporting "3 of 5" for a 5-cell paste where 2 matched would be a lie.
  //   committed — targets whose value actually CHANGED. This drives the write, the per-cell
  //               `cell-edit-commit` emits and (through writeData) the undo step.
  // Conflating them meant an unchanged cell emitted an edit event and recorded an undo entry:
  // a 1->5 fill fired 5 commits when 4 cells already held the value, and a Delete over an
  // already-empty cell pushed an undo step that undoes nothing. Consumers persisting on
  // `cell-edit-commit` were issuing writes for data that had not moved.
  writeCellTargets = (targets: any, opName: any, baseData: any, total: any, clipped: any) => {
  let applied = 0;
  const committed = [];
  // Build the fresh data array incrementally so the whole paste is ONE writeData.
  let next = baseData;
  for (let ti = 0; ti < targets.length; ti++) {
    const t = targets[ti];
    const colId = t.colId;
    if (!this.columnEditable(colId)) continue;
    const rowObj = t.record;
    const srcIndex = t.srcIndex;
    // G-16: the validator sees the row AS STAGED by this write so far, so a cross-field rule on a
    // multi-column paste checks the new sibling values, not the ones the paste is replacing.
    const stagedRow = srcIndex >= 0 && next[srcIndex] ? next[srcIndex] : rowObj;
    // B9: coerce the raw TSV string to the target column's type at commit (mirrors B3's
    // single-cell commit coercion) — a numeric column commits a real Number, an empty cell
    // commits null; every other editor type passes through verbatim. No mixed/garbage types
    // ever reach the model (T-63-03-01). Validation then runs on the COERCED value.
    // Fix round 1: text that is not a number (`1,5`, `abc`) arriving at a number column is
    // REJECTED, like a validator failure: the cell keeps its value and the cell does not count
    // as applied. Before, coercion turned it into null and wiped the cell. An empty string is
    // still a clear (null). The same holds for a fill source that is a boolean, Date or object.
    if (this.numberSourceRejected(colId, t.raw)) continue;
    const value = this.coerceCellValue(colId, t.raw);
    // T-51-01: validate the pasted value as plain DATA before any write.
    if (this.runValidator(colId, value, stagedRow) !== true) continue;
    const field = this.fieldOfColId(colId);
    const oldValue = rowObj ? getDeep(rowObj, field) : null;
    applied = applied + 1;
    // B-08: the cell already holds this value — it counts as applied, but there is nothing
    // to write, nothing to emit and nothing to undo.
    // B-03: Object.is, so NaN equals NaN and nothing is rewritten with the value it holds.
    if (Object.is(oldValue, value)) continue;
    next = replaceRowValue(next, srcIndex, field, value);
    committed.push({
      rowId: t.rowId,
      columnId: colId,
      oldValue,
      newValue: value
    });
  }
  if (committed.length > 0) {
    this.editTransition = true;
    this.writeData(next, baseData);
    this.editTransition = false;
    // One cell-edit-commit per COMMITTED cell (the per-cell event contract, D-03).
    // A-08: each emit is guarded INDIVIDUALLY. These listeners are consumer code, and a single
    // throwing one used to abort the loop — so on a 40-cell paste, cells 0..k notified and
    // k+1..39 silently never did, leaving a consumer persisting on this event with a partial
    // write of a model that had already been fully updated. Measured while building this: a
    // throwing VALIDATOR is NOT the reachable vehicle here — `runValidator`
    // (editCellLifecycle.rzts) already catches and reports 'Invalid value' — so the listener
    // is the first-party code that actually escapes.
    for (let i = 0; i < committed.length; i++) {
      try {
        this.dispatchEvent(new CustomEvent<DataTableCellEditCommitPayload>("cell-edit-commit", {
          detail: committed[i],
          bubbles: false,
          composed: false
        }));
      } catch (err: any) {
        console.error('[rozie-data-table] paste failed partway: a cell-edit-commit listener threw. The ' + 'model was already written; the remaining cells still notify.', err);
      }
    }
  }
  // WR-02: announce the N-of-M summary only when at least one cell was written. When the paste
  // targeted real cells but every one was skipped (validation-failed / non-editable), announce a
  // distinct validation-failed message instead of a misleading "0 of M cells pasted".
  if (applied > 0) this.announce(this.labelsFor().cellsChanged(applied, total, opName));else if (total - clipped > 0) this.announce(this.labelsFor().noCellsChanged(total - clipped, opName));
  // `wrote` stays the ANNOUNCED count (targets satisfied), not the written one, so every
  // existing caller and assertion keeps its meaning; `changed` is the new, narrower number.
  return {
    wrote: applied,
    changed: committed.length,
    total
  };
};

  // rowOriginalAt / rowIdAt: the underlying row object / id at a visible-model body index.
  rowOriginalAt = (rowIndex: any) => {
  const rowList = this._rows.value || [];
  const row = rowList[rowIndex];
  return row ? row.original : null;
};

  rowIdAt = (rowIndex: any) => {
  const rowList = this._rows.value || [];
  const row = rowList[rowIndex];
  return row ? row.id : null;
};

  // pasteRange(): read TSV from the clipboard (async), parse it, TILE it over the destination
  // (C3), and apply it anchored at the destination top-left under the D-03 skip rule. The grid is
  // clamped to the grid bounds (T-51-02). A failed/empty read is a silent no-op.
  pasteRange = () => {
  // B11: never paste into a header-active state (the reusable clipboard guard) — a header
  // anchor would silently write body row 0 at the header's column.
  if (!this.clipboardActiveAllowed()) return;
  if (typeof navigator === 'undefined' || !navigator.clipboard || !navigator.clipboard.readText) return;
  // CR-02 (ROZ138): SNAPSHOT the destination SYNCHRONOUSLY, before the clipboard read resolves.
  // C3: the destination is the SELECTED RANGE (the tiling target) when one exists, else the
  // single active cell. $data.rangeAnchor/rangeFocus + activeRow/activeColIndex are useState-backed
  // on React; re-reading them inside the async .then() returns the mount-render stale value, so a
  // selection/cell move between Ctrl+V and the read resolving would anchor the paste wrong. Capture
  // the box + anchor now and pass them into tileGridToBox / applyGridToRange.
  const box = this.normalizedRange();
  const anchorRow = box ? box.r0 : this._activeRow.value;
  const anchorCol = box ? box.c0 : this._activeColIndex.value;
  const destBox = box || {
    r0: anchorRow,
    r1: anchorRow,
    c0: anchorCol,
    c1: anchorCol
  };
  let p: any = null;
  try {
    p = navigator.clipboard.readText();
  } catch (err: any) {
    return;
  }
  if (!p || !p.then) return;
  // A-08: the two failure modes are separated. A REJECTED clipboard read (permission denied,
  // insecure context, an empty selection) is a legitimate silent no-op — that is the rejection
  // handler, the second argument. Anything the fulfilment handler throws is FIRST-PARTY: a
  // consumer's row accessor, a `data`-model setter, or a `cell-edit-commit` listener (which
  // `applyGridToRange` now also guards per-emit). A single trailing `.catch(() => {})`
  // swallowed both, so consumer code failing inside a paste produced no error, no warning and
  // nothing in the console to search for. NOT a column validator: `runValidator` already
  // catches a throwing one and reports 'Invalid value' — checked rather than assumed.
  p.then((text: any) => {
    try {
      const grid = parseTsv(text);
      if (!grid.length) return;
      // C3: tile the clipboard block to fill the destination range (single→range fill,
      // smaller-tiles-into-larger); a clipboard larger than the box pastes its full block.
      const tiled = tileGridToBox(grid, destBox);
      this.applyGridToRange(tiled, anchorRow, anchorCol, 'paste');
    } catch (err: any) {
      console.error('[rozie-data-table] paste failed: a row accessor, the data model setter or other ' + 'consumer code threw. The paste was abandoned.', err);
    }
  }, () => {/* clipboard read rejected (permission / insecure context) — silent by design */});
};

  // cutRange(): C3 Cut — copy the current range to the clipboard (rangeToTsv — the SAME escaped
  // serialization copyRange uses) THEN CLEAR the source cells through the SAME write-funnel as
  // paste/fill: applyGridToRange of an empty-string grid sized to the range → coerceCellValue('')
  // per column (null on a numeric column, '' on text) + the D-03 editable/validator skip rule +
  // ONE writeData + one cell-edit-commit per cleared cell + the N-of-M announce. A read-only /
  // required cell is left intact (the funnel skips it). B11: a no-op while a header cell is active
  // (reuses clipboardActiveAllowed — Cut can never silently clear a body cell from a header anchor).
  // G-15: a no-op outside grid mode (the `cut()` verb is documented grid-only; in table mode it
  // cleared cell (0,0)).
  // B-06: the clear waits for the clipboard write to SUCCEED. A cut whose copy fails (permission
  // denied, an iframe without clipboard-write, an unfocused document) used to clear the cells
  // anyway, leaving nothing on the clipboard to paste back. The range is snapshotted now (the
  // ROZ138 concern pasteRange shares) and cleared in the fulfilment handler; a rejected or throwing
  // write clears nothing.
  cutRange = () => {
  if (!this.isGrid()) return;
  if (!this.clipboardActiveAllowed()) return;
  if (!this.clipboardWriteAvailable()) return;
  // Fix round 3: one cut at a time. While a cut's clipboard write is unsettled, another cut does
  // nothing at all (no copy, no clear). Two pending clears would each build on the data the parent
  // last fed, and the second would write back the first one's cells.
  if (this.pendingCuts && this.pendingCuts.length) return;
  // Snapshot the source rectangle synchronously (same ROZ138 concern as pasteRange), as RECORDS
  // and COLUMN IDS, not visible indices (fix round 1): the clear runs when the clipboard write
  // settles, and by then a sort, filter, page change or data refresh can have put other records at
  // those positions. A group-header, lazy-placeholder or sub-row row is no record of the data
  // array, so its cells are counted and skipped here, the same rule applyCellWrites applies.
  const box = this.normalizedRange();
  const r0 = box ? box.r0 : this._activeRow.value;
  const r1 = box ? box.r1 : this._activeRow.value;
  const c0 = box ? box.c0 : this._activeColIndex.value;
  const c1 = box ? box.c1 : this._activeColIndex.value;
  const rowList = this._rows.value || [];
  const cutCols = [];
  for (let c = c0; c <= c1; c++) {
    const colId = this.columnIdAt(r0, c);
    if (colId != null) cutCols.push(colId);
  }
  const cut = {
    rows: [],
    skippedCells: 0,
    cols: cutCols
  };
  for (let r = r0; r <= r1; r++) {
    const row = rowList[r];
    if (!row) continue;
    if (this.rowIsGrouped(row) || this.rowIsLazyPlaceholder(row) || this.rowIndexIsUnlocatable(r)) {
      cut.skippedCells = cut.skippedCells + cutCols.length;
      continue;
    }
    cut.rows.push({
      id: row.id,
      original: row.original,
      carriedIndex: null
    });
  }
  // Fix round 2: the cut stays in `pendingCuts` until its write settles, so a write the table
  // makes in the gap (an edit of another column of a cut row) can re-point the cut at the record
  // that replaced the one it took (carryPendingCuts in writeData).
  this.pendingCuts = (this.pendingCuts || []).concat([cut]);
  const forget = () => {
    this.pendingCuts = (this.pendingCuts || []).filter((pc: any) => pc !== cut);
  };
  const clear = () => {
    forget();
    // Fix round 2: a write that settles after the table is gone writes nothing.
    if (this.tableDisposed) return;
    try {
      this.clearCutCells(cut);
    } catch (err: any) {
      console.error('[rozie-data-table] cut failed after the copy: a row accessor, the data model setter or ' + 'other consumer code threw.', err);
    }
  };
  // rangeToTsv() reads the CURRENT range/active cell NOW, before any clear.
  let p: any = null;
  try {
    p = navigator.clipboard.writeText(this.rangeToTsv());
  } catch (err: any) {
    forget();
    return;
  }
  if (p && typeof p.then === 'function') p.then(clear, () => {
    /* copy failed: keep the cells */forget();
  });else clear();
};

  // clearCutCells(cut): the deferred half of a Cut. Finds each cut record in the CURRENT data
  // (`liveData`, a plain let holding what the parent last fed the table, so this is right on all six
  // targets, including React, where this function is the keypress render's
  // closure) and clears its cut columns through writeCellTargets, the funnel paste and fill use.
  // With `getRowId` a record matches on its id. Without it the ids are source positions, which a
  // data refresh reassigns, so it matches on the record object; the table's own writes in the gap
  // re-point the cut at the replacing record (carryPendingCuts), so only a record the consumer
  // replaced or removed is skipped. A record that is merely filtered out or paged away is still in
  // the data and is cleared: those are the cells that were cut.
  clearCutCells = (cut: any) => {
  const data = this.liveData || this.currentData() || [];
  const getId = this.table && this.table.options ? this.table.options.getRowId : null;
  const targets = [];
  let total = cut.skippedCells;
  for (let i = 0; i < cut.rows.length; i++) {
    const want = cut.rows[i];
    let srcIndex = -1;
    for (let k = 0; k < data.length; k++) {
      const rec = data[k];
      if (rec == null) continue;
      if (getId ? String(getId(rec, k)) === String(want.id) : rec === want.original) {
        srcIndex = k;
        break;
      }
    }
    // A record the table itself replaced in the gap (carryPendingCuts) can come back from the
    // parent wrapped in that framework's reactive proxy, which is a different object. While the
    // data still descends from the table's own write (it carries the write stamp; a parent's own
    // refresh does not), the index the write used still names it.
    if (srcIndex < 0 && !getId && want.carriedIndex != null && data[this.DATA_WRITE_TOKEN_KEY] != null && want.carriedIndex < data.length) {
      srcIndex = want.carriedIndex;
    }
    if (srcIndex < 0) continue;
    const record = data[srcIndex];
    for (let j = 0; j < cut.cols.length; j++) {
      total = total + 1;
      targets.push({
        srcIndex,
        record,
        rowId: getId ? want.id : String(srcIndex),
        colId: cut.cols[j],
        raw: ''
      });
    }
  }
  if (total === 0) return;
  this.writeCellTargets(targets, 'cut', data, total, 0);
};

  // carryPendingCuts(prev, next): called by writeData for every write the table itself makes. Where
  // the write replaced the record at index i (prev[i] !== next[i], same length), a pending cut that
  // remembered prev[i] now remembers next[i]. Without getRowId the cut matches records by object,
  // so without this an edit to another column of a cut row in the gap made the cut skip that row:
  // its cells were on the clipboard but never cleared.
  // It also records the index (`carriedIndex`), because the parent may hand the new record back
  // wrapped in a reactive proxy (Vue, Svelte), which is not the object written. A write that changes
  // the length drops the carried indexes: positions no longer line up.
  carryPendingCuts = (prev: any, next: any) => {
  const cuts = this.pendingCuts || [];
  if (!cuts.length || !Array.isArray(prev) || !Array.isArray(next)) return;
  if (prev.length !== next.length) {
    for (let p = 0; p < cuts.length; p++) {
      const rows = cuts[p].rows;
      for (let k = 0; k < rows.length; k++) rows[k].carriedIndex = null;
    }
    return;
  }
  for (let i = 0; i < prev.length; i++) {
    if (prev[i] === next[i]) continue;
    for (let p = 0; p < cuts.length; p++) {
      const rows = cuts[p].rows;
      for (let k = 0; k < rows.length; k++) {
        if (rows[k].original === prev[i] || rows[k].carriedIndex === i) {
          rows[k].original = next[i];
          rows[k].carriedIndex = i;
        }
      }
    }
  }
};

  // clearActiveRange(): the §7 (260709-3qt) Delete/Backspace clear — cutRange() MINUS the clipboard
  // copy. Clears the active cell / selected range through the SAME write-funnel as Cut/paste/fill:
  // applyGridToRange of an empty-string grid sized to the range → coerceCellValue('') per column
  // (null on a numeric column, '' on text) + the D-03 editable/validator/read-only skip rule + ONE
  // writeData + one cell-edit-commit per cleared cell + the N-of-M announce. B11: a no-op while a
  // header cell is active (reuses clipboardActiveAllowed — Delete can never silently clear a body
  // cell from a header anchor). NO undo — the grid is controlled (writeData → $model.data; every
  // clear fires cell-edit-commit), so undo is the consumer's responsibility, the SAME contract
  // Cut/Paste/Fill already carry (design §7, approved 2026-07-09).
  clearActiveRange = () => {
  if (!this.clipboardActiveAllowed()) return;
  // Snapshot the source rectangle synchronously (the ROZ138 concern cutRange/pasteRange share).
  const box = this.normalizedRange();
  const r0 = box ? box.r0 : this._activeRow.value;
  const r1 = box ? box.r1 : this._activeRow.value;
  const c0 = box ? box.c0 : this._activeColIndex.value;
  const c1 = box ? box.c1 : this._activeColIndex.value;
  const grid = [];
  for (let r = r0; r <= r1; r++) {
    const cols = [];
    for (let c = c0; c <= c1; c++) cols.push('');
    grid.push(cols);
  }
  this.applyGridToRange(grid, r0, c0, 'clear');
};

  // fillRange(sourceBox, endCell): drag-fill (D-04 — VALUE-COPY ONLY, no series detection). B7: the
  // fill SOURCE is the PRE-DRAG rectangle (`sourceBox`, captured at pointerdown before the drag grew
  // the range); each target cell copies the source cell in its OWN column (and row, when the source
  // spans rows), TILED across the source dimensions. B7 (React-stale-safe): the grown rectangle comes
  // from the gesture's own endpoints (sourceBox ∪ endCell), never a $data.rangeFocus re-read.
  // B-03: the plan (helpers/rangeFill.ts fillPlan) carries each source's RAW value — a number stays a
  // number, a boolean a boolean, an object the same reference; the old path stringified every value,
  // which only number and checkbox columns coerced back — and it leaves the source cells out, so a
  // fill no longer rewrites (and emits cell-edit-commit for) the cells it was dragged from. The funnel
  // still applies the editable + validation + type-coercion skip rule: one writeData + one
  // cell-edit-commit per changed cell + the N-of-M announce (M = the new cells only).
  fillRange = (sourceBox: any, endCell: any) => {
  if (!sourceBox || sourceBox.r0 == null || !endCell) return;
  const plan = fillPlan(sourceBox, endCell, this.cellValueAt);
  if (plan.writes.length === 0) return;
  this.applyCellWrites(plan.writes, 'fill');
};

  // ══ Range fill (Ctrl/Cmd+Enter from an editor; Space on a checkbox range) ════════════════
  // rangeSize(): how many cells a range fill would write — the range's rows in the ACTIVE
  // cell's column, or 1 with no range. Exposed to editor slots as `rangeSize` so a custom
  // editor can say "Apply to 24 cells".
  fillTargets = () => rangeFillTargets(this.normalizedRange(), this._activeRow.value, this._activeColIndex.value);

  rangeSize = () => this._activeIsHeader.value ? 1 : this.fillTargets().size;

  // fillActiveColumn(value): write ONE value down the active cell's column for every row of the
  // range, through the same funnel as paste and fill (skip rule, one undo step, one
  // cell-edit-commit per changed cell, "N of M cells updated"). The value is written AS IS — a
  // one-column grid of the same value, never stringified — so an array or object survives.
  fillActiveColumn = (value: any) => {
  const t = this.fillTargets();
  const grid = [];
  for (let i = 0; i < t.size; i++) grid.push([value]);
  return this.applyGridToRange(grid, t.top, t.col, 'update');
};

  // onFillHandlePointerDown: begin a fill-handle drag (req-8 / D-04). The handle sits on the
  // range's bottom-right cell; a pointer drag extends the range (reusing setRangeFocus off the
  // cell under the pointer) and, on release, value-fills the dragged rectangle. Kept minimal:
  // pointermove extends the range to the cell under the pointer; pointerup commits the fill.
  fillDragging = false;

  // CR-04: track the live fill-drag document listeners in module-lets so $onUnmount can remove
  // them if the component unmounts MID-DRAG (the `up` handler clears them on a normal release,
  // but a mid-drag unmount would otherwise leak a pointermove/pointerup listener on document).
  fillDragMove: any = null;

  fillDragUp: any = null;

  // Phase 87 87-06 (D-13, T-87-06-02): the single rAF handle driving the fill-drag per-axis
  // edge auto-scroll — a module-`let` beside fillDragMove/fillDragUp (the `let table` precedent;
  // React hoists to useRef), cleared IDEMPOTENTLY in teardownFillDrag() so an interrupted gesture
  // never leaves an orphaned scroll loop running forever.
  fillEdgeScrollRaf: any = null;

  // Phase 87 87-06 (D-13): per-axis edge-triggered auto-scroll for the fill drag.
  // FILL_EDGE_SCROLL_PX — the pixel distance from the scroll container's edge, on either axis,
  // that engages auto-scroll. 24px: comfortably wider than the fill handle's own hit target but
  // well inside a typical row/column size, so the gesture recognizably nears an edge before
  // scrolling engages (not so wide that an ordinary drag near the middle of the viewport
  // spuriously triggers it).
  FILL_EDGE_SCROLL_PX = 24;

  // FILL_EDGE_SCROLL_STEP — pixels scrolled per animation frame while the pointer sits inside an
  // edge zone. A fixed step (not distance-proportional) keeps the scroll speed predictable and
  // the WR-01-style spacer/window math simple to reason about frame-to-frame.
  FILL_EDGE_SCROLL_STEP = 16;

  // edgeDelta(clientX, clientY): the per-frame (dx, dy) scroll delta for a pointer at the given
  // screen position, relative to the scroll container `gridScrollEl` already observed by the row
  // AND column virtualizers (D-03 — one shared `.rdt-scroll` wrapper for whichever axis/axes are
  // windowed). Each axis is independently gated on colsWindowed()/rowsWindowed() (never a bare
  // prop truthiness read — the 87-02 prohibition gate) so a drag near the left/right edge of a
  // row-only-windowed table (or vice versa) never scrolls an axis that has nothing to reveal.
  // Pure — reads no gesture state, only the live container rect + the windowing predicates.
  edgeDelta = (clientX: any, clientY: any) => {
  if (!this.gridScrollEl) return {
    dx: 0,
    dy: 0
  };
  const rect = this.gridScrollEl.getBoundingClientRect();
  let dx = 0;
  let dy = 0;
  if (this.colsWindowed()) {
    if (clientX - rect.left < this.FILL_EDGE_SCROLL_PX) dx = -this.FILL_EDGE_SCROLL_STEP;else if (rect.right - clientX < this.FILL_EDGE_SCROLL_PX) dx = this.FILL_EDGE_SCROLL_STEP;
  }
  if (this.rowsWindowed()) {
    if (clientY - rect.top < this.FILL_EDGE_SCROLL_PX) dy = -this.FILL_EDGE_SCROLL_STEP;else if (rect.bottom - clientY < this.FILL_EDGE_SCROLL_PX) dy = this.FILL_EDGE_SCROLL_STEP;
  }
  return {
    dx,
    dy
  };
};

  teardownFillDrag = () => {
  if (typeof document !== 'undefined') {
    if (this.fillDragMove) document.removeEventListener('pointermove', this.fillDragMove);
    if (this.fillDragUp) {
      document.removeEventListener('pointerup', this.fillDragUp);
      document.removeEventListener('pointercancel', this.fillDragUp);
    }
  }
  this.fillDragMove = null;
  this.fillDragUp = null;
  this.fillDragging = false;
  // D-13 (T-87-06-02): idempotent cleanup of the edge-auto-scroll rAF loop — the SAME discipline
  // fillDragMove/fillDragUp already follow. Called both on a normal pointerup release AND at the
  // TOP of the next onFillHandlePointerDown (the #leak guard below), so an interrupted gesture
  // (pointer released off-window, context menu, alt-tab) can never leave a stray rAF scrolling
  // the table forever.
  if (this.fillEdgeScrollRaf != null) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.fillEdgeScrollRaf);
    this.fillEdgeScrollRaf = null;
  }
};

  // FILL_HITTEST_PROBE_RADIUS_PX / FILL_HITTEST_PROBE_STEP_PX (hardening, authorized alongside the
  // D-13 grouped-header width fix — .planning/debug/datatable-d13-column-axis-all-targets.md):
  // resolveCellAt() below hit-tests document.elementFromPoint at ONE exact pixel — structurally
  // fragile against a scrolling DOM by construction: any narrow column transiting past that fixed
  // screen point (the edge-auto-scroll rAF loop in fillDrag re-probes the SAME fixed point every
  // frame while gridScrollEl's content slides underneath it) has only a single-frame-scale window
  // to be caught, and a probe pixel landing exactly on a border/rounding edge between two adjacent
  // `<td>`/`<th>`s can miss both. cellIndexFromPoint widens the miss case ONLY: it tries the exact
  // point first (byte-identical to the pre-hardening behavior on a hit — this is not a behavior
  // change to the common case) and, only if that misses, fans out a small nearest-first horizontal
  // search before giving up. Vertical-only misses are not probed (rows are >=24px tall by design —
  // FILL_EDGE_SCROLL_PX itself — so a row is never narrower than a single scroll step; only COLUMN
  // width has no such floor, hence a horizontal-only widening).
  FILL_HITTEST_PROBE_RADIUS_PX = 8;

  FILL_HITTEST_PROBE_STEP_PX = 2;

  // resolveCellAt: the exact-point hit-test (identical logic to the pre-hardening
  // cellIndexFromPoint body) extracted so it can be re-tried at nearby x-offsets below.
  resolveCellAt = (clientX: any, clientY: any) => {
  let el = document.elementFromPoint(clientX, clientY);
  // Pierce OPEN shadow roots (Lit): document.elementFromPoint retargets to the shadow HOST, so
  // a drag over the Lit data-table's shadow content would otherwise resolve the host (no cell)
  // and the fill never extends. Descend into each shadowRoot's own elementFromPoint until the
  // deepest element. No-op on the 5 light-DOM targets (el.shadowRoot is null).
  while (el && el.shadowRoot && el.shadowRoot.elementFromPoint) {
    const inner = el.shadowRoot.elementFromPoint(clientX, clientY);
    if (!inner || inner === el) break;
    el = inner;
  }
  if (!el || !el.closest) return null;
  const cellEl = el.closest('[data-grid-cell]');
  // G-07: a cell of a nested table (a DataTable in #detail) is not one of ours.
  if (!cellEl || !this.ownedByGrid(cellEl)) return null;
  const rowAttr = cellEl.getAttribute('data-row');
  const colAttr = cellEl.getAttribute('data-col-index');
  if (rowAttr == null || colAttr == null || rowAttr === '__header') return null;
  const r = parseInt(rowAttr, 10);
  const c = parseInt(colAttr, 10);
  if (!Number.isFinite(r) || !Number.isFinite(c)) return null;
  return {
    r,
    c
  };
};

  cellIndexFromPoint = (clientX: any, clientY: any) => {
  if (typeof document === 'undefined' || !document.elementFromPoint) return null;
  const direct = this.resolveCellAt(clientX, clientY);
  if (direct) return direct;
  // Widened nearest-cell search: only reached when the exact point misses. Fans outward
  // (nearest-first, alternating +/-x) up to FILL_HITTEST_PROBE_RADIUS_PX before giving up —
  // catches a narrow column that transited past the fixed probe point on this exact frame
  // without changing which cell wins on an ordinary (non-edge-case) hit.
  for (let d = this.FILL_HITTEST_PROBE_STEP_PX; d <= this.FILL_HITTEST_PROBE_RADIUS_PX; d += this.FILL_HITTEST_PROBE_STEP_PX) {
    const right = this.resolveCellAt(clientX + d, clientY);
    if (right) return right;
    const left = this.resolveCellAt(clientX - d, clientY);
    if (left) return left;
  }
  return null;
};

  onFillHandlePointerDown = (e: any) => {
  if (!e) return;
  // B-05: only the primary button drags the fill handle. A right press (macOS opens the context
  // menu on press, so its pointerup never reaches the page) used to arm a drag whose NEXT pointerup
  // anywhere ran a fill.
  if (e.button != null && e.button !== 0) return;
  if (e.preventDefault) e.preventDefault();
  if (e.stopPropagation) e.stopPropagation();
  // #leak: tear down any orphaned PRIOR gesture BEFORE reassigning the module-let handlers. If a
  // pointerup was missed (pointer released off-window, context menu, alt-tab), the prior fillDrag's
  // document pointermove/pointerup stay attached; overwriting fillDragMove/fillDragUp below would
  // strand them (removeEventListener could never reach the old refs) → a permanent global
  // pointermove leak. teardownFillDrag is idempotent (no-op when nothing is attached) — it ALSO
  // cancels any orphaned edge-auto-scroll rAF from the same prior gesture.
  this.teardownFillDrag();
  this.fillDragging = true;
  // B7: snapshot the PRE-DRAG rectangle (the fill SOURCE) NOW, before pointermove grows the
  // range via setRangeFocus. fillRange reads each source column's own value off THIS box, so an
  // up/left drag copies from the real origin (not the post-drag corner that would flip to a
  // target cell). Captured per-gesture in the closure (no module-let needed).
  const sourceBox = this.normalizedRange();
  // Fix round 1: the pre-drag corners, so a cancelled drag can put the selection back. Read here,
  // in the pointerdown, before any move rewrote them.
  const preAnchor = this._rangeAnchor.value;
  const preFocus = this._rangeFocus.value;
  // B7: track the LAST cell the drag reached so fillRange computes the extended rectangle from
  // the gesture's fresh endpoint (React's `up` closure can't re-read the grown $data range).
  let lastCell = sourceBox ? {
    r: sourceBox.r1,
    c: sourceBox.c1
  } : null;
  // D-13: the pointer's LAST known screen position, updated on every real pointermove AND read
  // by the rAF loop below on every frame. The scroll loop must re-resolve the cell under this
  // FIXED screen point each frame — the pointer itself may not move at all while the user simply
  // holds it at the edge, but the content sliding beneath it means a DIFFERENT cell sits there
  // each frame, which is what must extend the range (this is the whole point of "edge-triggered
  // auto-scroll": a real pointermove would never fire on a stationary pointer).
  let lastClientX = 0;
  let lastClientY = 0;
  // applyPointAt: resolve the cell under (clientX, clientY) and extend the range to it if it is
  // a NEW cell (B20 dedup — unchanged from the pre-87-06 shape). Shared by both a real
  // pointermove and every frame of the edge-auto-scroll loop.
  const applyPointAt = (clientX: any, clientY: any) => {
    const cell = this.cellIndexFromPoint(clientX, clientY);
    if (cell && (!lastCell || cell.r !== lastCell.r || cell.c !== lastCell.c)) {
      lastCell = cell;
      // G-16: paint the source box plus the cells the drag reached, with the anchor on the source
      // corner opposite the drag. `setRangeFocus(cell)` alone kept the source's own anchor, so an
      // up or left drag painted a rectangle that dropped part of the source.
      if (sourceBox) {
        const corners = fillDragCorners(sourceBox, cell);
        this.setRangeFocus(corners.focus.r, corners.focus.c, corners.anchor.r, corners.anchor.c);
      } else {
        this.setRangeFocus(cell.r, cell.c);
      }
    }
  };
  // scrollStep: the single rAF loop (T-87-06-02) — reads the LAST known pointer position each
  // frame, scrolls the windowed axis/axes still within the edge threshold, then re-resolves the
  // cell now under that same screen point. Self-terminates (never reschedules) the moment the
  // gesture ends OR the pointer no longer sits in an edge zone — so leaving the edge, or a
  // pointerup, stops the scroll immediately with no lingering frame.
  const scrollStep = () => {
    if (!this.fillDragging) {
      this.fillEdgeScrollRaf = null;
      return;
    }
    const d = this.edgeDelta(lastClientX, lastClientY);
    if (d.dx === 0 && d.dy === 0) {
      this.fillEdgeScrollRaf = null;
      return;
    }
    if (this.gridScrollEl) {
      // T-87-06-03: direct scrollLeft/scrollTop writes — NEVER virtualizer.scrollToOffset /
      // colVirtualizer.scrollToOffset. A programmatic virtual-core scroll sets
      // virtualizer.scrollState, which remeasureWindow() bails on for as long as it is non-null;
      // a SUSTAINED auto-scroll driven through that API would suppress row remeasurement for the
      // whole gesture. scrollLeft/scrollTop are ordinary user-scroll-shaped writes (scrollState
      // stays null), so remeasureWindow() keeps observing recycled rows normally throughout.
      if (d.dx !== 0) this.gridScrollEl.scrollLeft = this.gridScrollEl.scrollLeft + d.dx;
      if (d.dy !== 0) this.gridScrollEl.scrollTop = this.gridScrollEl.scrollTop + d.dy;
    }
    applyPointAt(lastClientX, lastClientY);
    this.fillEdgeScrollRaf = requestAnimationFrame(scrollStep);
  };
  const move = (ev: any) => {
    if (!this.fillDragging) return;
    lastClientX = ev.clientX;
    lastClientY = ev.clientY;
    // B20: dedup by target cell. setRangeFocus emits range-change, so calling it on EVERY
    // pointermove (the pointer fires many per cell) spams the event with identical payloads.
    // Only extend (and emit) when the pointer enters a DIFFERENT cell than the last — lastCell
    // seeds from the pre-drag bottom-right corner, so a move that stays on the source corner
    // or re-enters the same cell is suppressed (the range is unchanged).
    applyPointAt(ev.clientX, ev.clientY);
    // D-13: start the edge-auto-scroll loop the FIRST time the pointer enters an edge zone
    // (idempotent — fillEdgeScrollRaf is only null when no loop is currently scheduled). The
    // loop itself (scrollStep) re-evaluates edgeDelta every frame and self-terminates once the
    // pointer leaves the zone, so no separate "still in zone" check is needed here.
    if (this.fillEdgeScrollRaf == null && typeof requestAnimationFrame === 'function') {
      const d = this.edgeDelta(ev.clientX, ev.clientY);
      if (d.dx !== 0 || d.dy !== 0) this.fillEdgeScrollRaf = requestAnimationFrame(scrollStep);
    }
  };
  // `up` handles pointerup AND pointercancel. B-05: a cancelled gesture (a touch pan taken over by
  // the browser, a lost pointer) tears down and writes nothing.
  const up = (ev: any) => {
    // teardownFillDrag clears fillDragging + removes the listeners + cancels any in-flight
    // edge-auto-scroll rAF (CR-04 / T-87-06-02 shared path).
    this.teardownFillDrag();
    if (ev && ev.type === 'pointercancel') {
      // Fix round 1: the drag painted the range over the cells it reached; nothing was filled, so
      // put the range back on the source. Left painted, a Delete or Ctrl+X right after acted on
      // cells nobody chose.
      const moved = lastCell && sourceBox && (lastCell.r !== sourceBox.r1 || lastCell.c !== sourceBox.c1);
      if (moved) {
        if (preAnchor && preFocus) this.setRangeFocus(preFocus.rowIndex, preFocus.colIndex, preAnchor.rowIndex, preAnchor.colIndex);else this.setRangeFocus(sourceBox.r1, sourceBox.c1, sourceBox.r0, sourceBox.c0);
      }
      return;
    }
    // A plain click on the fill handle (pointerdown+up with NO intervening drag) leaves lastCell
    // at the source box's own origin corner (r1,c1), so fillRange(sourceBox, corner) would
    // recommit the source range onto ITSELF — a no-op write that pollutes undo history and fires
    // spurious per-cell cell-edit-commit events (oldValue === newValue). Only fill when the drag
    // actually reached a cell past the source origin.
    if (lastCell && sourceBox && (lastCell.r !== sourceBox.r1 || lastCell.c !== sourceBox.c1)) {
      this.fillRange(sourceBox, lastCell);
    }
  };
  // Track the live handlers so $onUnmount can remove them on a mid-drag unmount (CR-04).
  this.fillDragMove = move;
  this.fillDragUp = up;
  if (typeof document !== 'undefined') {
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  }
};

  // §6 (260709-3qt) drag-to-select — mirror the fill-drag listener discipline. rangeDragging gates
  // the live gesture; rangeDragMove/rangeDragUp track the document pointermove/pointerup handlers so
  // a mid-drag unmount ($onUnmount → teardownRangeDrag) can remove them (CR-04). rangeDragMoved flips
  // true once the drag enters a DIFFERENT cell than its mousedown anchor; onGridClick reads it to
  // suppress a singleClickEdit editor-open after a drag (reset per-gesture in beginRangeDrag). Each
  // top-level let → React hoists to useRef.
  rangeDragging = false;

  rangeDragMove: any = null;

  rangeDragUp: any = null;

  rangeDragMoved = false;

  // ══ Mouse drag-to-select (grid cell-interaction §6, 260709-3qt) ═════════════════════════
  // A plain (non-shift) mousedown on a body cell begins a document-level drag: the FIRST
  // pointermove that reaches a DIFFERENT body cell paints the range moving corner via the
  // SHARED-scope setRangeFocus (the SAME range model shift+click / shift+arrow drive), pointerup
  // ends it. Mirrors fillDrag.rzts's listener discipline VERBATIM (document pointermove/pointerup
  // tracked in module-lets so a mid-drag unmount can remove them — CR-04), and REUSES fillDrag's
  // shadow-piercing cellIndexFromPoint (shared scope) so the Lit shadow target is covered uniformly.
  // teardownRangeDrag(): remove the live drag listeners, null them, clear the dragging flag. The
  // `up` handler calls it on a normal release; $onUnmount calls it if we unmount MID-DRAG (mirrors
  // teardownFillDrag). rangeDragMoved is NOT reset here — it is read by onGridClick AFTER pointerup
  // (to suppress a singleClickEdit editor-open) and reset per-gesture in beginRangeDrag.
  teardownRangeDrag = () => {
  if (typeof document !== 'undefined') {
    if (this.rangeDragMove) document.removeEventListener('pointermove', this.rangeDragMove);
    if (this.rangeDragUp) {
      document.removeEventListener('pointerup', this.rangeDragUp);
      document.removeEventListener('pointercancel', this.rangeDragUp);
    }
  }
  this.rangeDragMove = null;
  this.rangeDragUp = null;
  this.rangeDragging = false;
};

  // beginRangeDrag(anchorR, anchorC): start a drag-select anchored at the mousedown cell.
  // B-01: the anchor is handed to setRangeFocus EXPLICITLY, never left to be seeded from the
  // active cell. The mousedown's native focus is a DEFAULT ACTION that runs after this handler
  // returns, so at this point $data.activeRow/activeColIndex still hold the PRE-mousedown cell;
  // on React the pointermove closure below is frozen at that render and can never observe the
  // post-focusin value, so the whole gesture anchored at wherever the user happened to be
  // (a fresh grid: (0,0)). We still never WRITE $data.rangeAnchor directly (React-stale,
  // ROZ138) — setRangeFocus owns that write. rangeDragMoved starts
  // false and flips true only once the pointer reaches a DIFFERENT cell, so a mousedown-with-no-move
  // leaves a single active cell + no range (a normal click). lastCell dedups the many pointermove
  // events per cell (setRangeFocus emits range-change — only extend on a NEW cell, mirroring fillDrag's
  // B20 dedup). Captured per-gesture in the closure (no module-let needed for lastCell).
  beginRangeDrag = (anchorR: any, anchorC: any) => {
  // #leak: tear down any orphaned PRIOR range gesture BEFORE reassigning the module-let handlers.
  // A missed pointerup (off-window release, context menu, alt-tab) leaves the prior drag's document
  // pointermove/pointerup attached; overwriting rangeDragMove/rangeDragUp below would strand them
  // (removeEventListener could never reach the old refs) → a permanent global pointermove leak.
  // teardownRangeDrag is idempotent (no-op when nothing is attached) and does NOT touch
  // rangeDragMoved, which is reset per-gesture immediately below.
  this.teardownRangeDrag();
  // B-04: a new drag starts a new range. The focusin that follows the press clears the old range
  // too, but not when the press lands on the cell that already holds focus (no focusin fires).
  this.clearRange();
  this.rangeDragging = true;
  this.rangeDragMoved = false;
  let lastCell = {
    r: anchorR,
    c: anchorC
  };
  const move = (ev: any) => {
    if (!this.rangeDragging) return;
    const cell = this.cellIndexFromPoint(ev.clientX, ev.clientY);
    if (cell && (cell.r !== lastCell.r || cell.c !== lastCell.c)) {
      lastCell = cell;
      this.rangeDragMoved = true;
      this.setRangeFocus(cell.r, cell.c, anchorR, anchorC);
    }
  };
  // `up` also ends the drag on a pointercancel (B-05: touch pans, a lost pointer).
  const up = () => {
    // teardownRangeDrag clears rangeDragging + removes the listeners (the fill-drag CR-04 path).
    this.teardownRangeDrag();
  };
  // Track the live handlers so $onUnmount can remove them on a mid-drag unmount (CR-04).
  this.rangeDragMove = move;
  this.rangeDragUp = up;
  if (typeof document !== 'undefined') {
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  }
};

  // The column id at the active cell (the active row's visible cell list @ activeColIndex).
  // Null when out of range (no body rows, or active cell is a header / select column).
  activeCellColumnId = () => {
  if (this._activeIsHeader.value) return null;
  const rowList = this._rows.value || [];
  const row = rowList[this._activeRow.value];
  if (!row) return null;
  const cells = this.visibleCellsFor(row);
  const cell = cells[this._activeColIndex.value];
  return cell && cell.column ? cell.column.id : null;
};

  // isActiveCellEditable: the active cell sits in an editable column AND is a body cell
  // (req-1). Gates the F2/Enter/printable edit-entry branches in onGridKeyDown; a
  // non-editable active cell falls through to the reserved enterControl path.
  // C1 (quick 260906-cvo) — Layer 1: a group-header row is NEVER editable, regardless of
  // column. This is the single highest-value guard in the cluster: it closes Shift+F2, the
  // checkbox toggle, and the F2/Enter/printable edit-entry branches in ONE edit (they are all
  // `else if` branches gated on this predicate), AND restores fallthrough so Enter on a group
  // row reaches the group-toggle branch below them instead of opening an editor.
  isActiveCellEditable = () => {
  if (this.rowIndexIsGrouped(this._activeRow.value)) return false;
  // A lazy placeholder (a row not loaded yet) has nothing to edit (quick 260925-dtl part 2).
  if (this.rowIsLazyPlaceholder((this._rows.value || [])[this._activeRow.value])) return false;
  // A getSubRows child row's record is not in the top-level data array (audit C-01): no editor.
  if (this.rowIndexIsUnlocatable(this._activeRow.value)) return false;
  const colId = this.activeCellColumnId();
  return colId != null && this.columnEditable(colId);
};

  // isEditing: is the cell at (rowIndex, colIndex) over the visible model in edit? ONE
  // predicate covers BOTH modes (RESEARCH Pattern 6):
  //  - row mode (req-6): editingRowIndex === rowIndex AND the column at colIndex is editable —
  //    so EVERY editable cell in the row enters edit simultaneously (the editor template branch
  //    re-uses this gate verbatim, no template fork);
  //  - single-cell mode (req-1/3): the editingRow/editingCol pair matches exactly.
  // Pure index compare (editingRowIndex null + editingRow -1 = none) → the byte-identical-off
  // guard for the editor template branch. $data.editVer is read first so the per-cell branch
  // re-derives on Svelte/Solid when editing state mutates from a foreign slot-callback scope.
  // Called per-cell in both <td> bodies with the body-specific row index (rowIndexOf(row)
  // non-virtual, wr.vi.index virtual).
  isEditing = (rowIndex: any, colIndex: any) => {
  if (this._editVer.value < 0) return false;
  // C1 (quick 260906-cvo) — Layer 6: the ONLY layer whose reachability does not depend on a
  // keystroke. Editing state is INDEX-based over the visible model, and nothing clears it
  // when the row model re-derives — a consumer that changes the grouping model WHILE a cell
  // editor is open can move a group-header row under the index $data.editingRow/
  // editingRowIndex still holds, rendering the editor on a group row with no beginEdit
  // involved. Placed AFTER the editVer read (preserves the Svelte/Solid re-derivation
  // discipline the header comment above documents).
  if (this.rowIndexIsGrouped(rowIndex)) return false;
  if (this._editingRowIndex.value != null && this._editingRowIndex.value === rowIndex) {
    const colId = this.columnIdAt(rowIndex, colIndex);
    return colId != null && this.columnEditable(colId);
  }
  return this._editingRow.value === rowIndex && this._editingCol.value === colIndex;
};

  // cellAriaInvalid (req-5/D-01): the STRING 'true' ONLY for the editing cell while it holds
  // an invalid value — drives :aria-invalid on the <td>. Returns null otherwise so the bound
  // attribute DROPS (the rozieAttr nullish-attr path), keeping non-editing cells byte-clean.
  // Returns the literal 'true' (NOT boolean true) so rozieAttr's string-literal-union preserve
  // keeps React's aria-invalid (Booleanish incl. 'true') happy instead of widening to string.
  cellAriaInvalid = (rowIndex: any, colIndex: any): 'true' | null => this.isEditing(rowIndex, colIndex) && !!this._invalidMsg.value ? 'true' : null;

  // runValidator: the sync per-column validator (req-5). Reads col.meta.validate; not a
  // function → valid (true). Calls it (defensively wrapped — a thrown error or a return that is
  // not true / nothing / a string coerces to a generic message so a misbehaving validator can never wedge the
  // keymap, Security V5 DoS). A string return is the error message (commit rejected, D-01).
  runValidator = (colId: any, value: any, row: any) => {
  const m = this.editMetaOf(colId);
  const v = m ? m.validate : null;
  if (typeof v !== 'function') return true;
  let r: any = null;
  try {
    r = v(value, row);
  } catch (err: any) {
    return this.labelsFor().invalidValue;
  }
  // C-20: a validator that returns nothing (undefined / null) accepts, as the docs always said;
  // a string rejects with that message; any other value (false, 0) rejects with the generic one.
  if (r === true || r == null) return true;
  if (typeof r === 'string') return r;
  return this.labelsFor().invalidValue;
};

  // setInvalid: record the current validation error (drives the aria-live region +
  // :aria-invalid wired in Task 3). Empty string clears it.
  // editRejectedSession mirrors "this editor is showing a validation error" synchronously, for the
  // host's click-away check (G-09: a rejected editor is refocused, not cancelled).
  setInvalid = (msg: any) => {
  this.editRejectedSession = msg ? this.editSession : -1;
  this._invalidMsg.value = msg != null ? msg : '';
};

  // Map a visible-model body-row index ($data.rows index) to its underlying currentData()
  // index via the row's original object identity (sorting/filtering/pagination may reorder
  // the visible model away from the source array order). Returns -1 when the row's record is
  // NOT an element of the top-level data array — a `getSubRows` child (its `original` lives in
  // its parent's children array) or a lazy placeholder. It must NOT fall back to the visible
  // index: that wrote the edit onto whichever DIFFERENT top-level record sat at that visible
  // position (data-table 0.9.2, audit C-01). Every write funnel treats -1 as "no write".
  //
  // An identity miss on a TOP-LEVEL row is not that case. Right after one of the table's own
  // writes, the data array already holds the row's fresh object while $data.rows is still the
  // pre-write snapshot on the targets that re-derive after the handler returns (Svelte, Angular):
  // Tab-commit-and-advance asks about the row it just wrote, inside the same handler. table-core
  // gives a top-level record row `index` = its index in the data array (createRow via
  // getCoreRowModel's accessRows; grouping keeps it), and a write never moves a record, so
  // `row.index` still names it. Only a getSubRows child, a group-header row or a lazy
  // placeholder has no top-level record.
  //
  // A child is NOT "parentId is set": the grouped row model sets `parentId` on every leaf row
  // inside a group too. It is "deeper than the grouping": getGroupedRowModel rewrites each
  // record row's depth to the number of active grouping columns, and a getSubRows child sits
  // below that (depth 0 with no grouping).
  recordRowDepth = () => {
  const ids = this.currentState().grouping || [];
  if (!ids.length || !this.table) return 0;
  const known = new Set(this.table.getAllFlatColumns().map((c: any) => c.id));
  return ids.filter((id: any) => known.has(id)).length;
};

  sourceIndexOfRow = (visibleRowIndex: any) => this.sourceIndexIn((this._rows.value || [])[visibleRowIndex], this.currentData() || []);

  // sourceIndexIn(row, data): the same lookup for a row object against a given data array (the
  // write funnel resolves each row once against the data array it builds its write over).
  sourceIndexIn = (row: any, data: any) => {
  if (!row) return -1;
  const idx = data.indexOf(row.original);
  if (idx >= 0) return idx;
  if (this.rowIsLazyPlaceholder(row)) return -1;
  if (typeof row.getIsGrouped === 'function' && row.getIsGrouped()) return -1;
  if ((row.depth || 0) > this.recordRowDepth()) return -1;
  return typeof row.index === 'number' && row.index >= 0 && row.index < data.length ? row.index : -1;
};

  // rowIndexIsUnlocatable: the row at this visible index EXISTS but its record cannot be
  // located in the top-level data array (a getSubRows child row; see sourceIndexOfRow). Such a
  // row can neither be written nor edited in this release — nested immutable writes into the
  // consumer's sub-row arrays are not supported — so every edit-entry and write funnel skips it
  // exactly like a group header or a lazy placeholder. A missing row (stale index) is NOT
  // "unlocatable": the callers' own `!row` checks handle that.
  rowIndexIsUnlocatable = (visibleRowIndex: any) => {
  const row = (this._rows.value || [])[visibleRowIndex];
  if (!row) return false;
  return this.sourceIndexOfRow(visibleRowIndex) < 0;
};

  // The column id / field (accessorKey) / current value / row object / row id for the cell
  // in EDIT — keyed off the authoritative editing pair ($data.editingRow/editingCol), NOT
  // the active-cell indices (which can drift from the editing cell on a Tab-advance, and are
  // async-stale right after a setState on React — ROZ138). Called only from commitEdit.
  editingColumnId = () => {
  const rowList = this._rows.value || [];
  const row = rowList[this._editingRow.value];
  if (!row) return null;
  const cells = this.visibleCellsFor(row);
  const cell = cells[this._editingCol.value];
  return cell && cell.column ? cell.column.id : null;
};

  editingColumnField = () => {
  const colId = this.editingColumnId();
  if (colId == null) return null;
  const d = this.defFor(colId);
  return d ? d.accessorKey != null ? d.accessorKey : colId : colId;
};

  editingCellValue = () => {
  const rowList = this._rows.value || [];
  const row = rowList[this._editingRow.value];
  if (!row) return null;
  const cells = this.visibleCellsFor(row);
  const cell = cells[this._editingCol.value];
  return cell ? cell.getValue() : null;
};

  editingRowOriginal = () => {
  const rowList = this._rows.value || [];
  const row = rowList[this._editingRow.value];
  return row ? row.original : null;
};

  editingRowId = () => {
  const rowList = this._rows.value || [];
  const row = rowList[this._editingRow.value];
  return row ? row.id : null;
};

  // resolveEditFocusCellEl(rowIndex, colIndex): the DOM cell element for an edit-focus
  // target, given an EXPLICIT index pair — NEVER a $data re-read inside this function or its
  // caller's poll closure. Every call site already knows this pair SYNCHRONOUSLY at the
  // moment it calls (beginEdit's own rowIndex/colIndex params; commitEdit's stable, already-
  // settled $data.editingRow/editingCol; beginRowEdit's rowIndex + the target column's
  // editable[].colIndex from editableColumnsForRow) — threading them through as PARAMETERS,
  // mirroring focusRowEditorAt's already-proven resolveCellEl(String(rowIndex), colIndex)
  // shape, closes the React batched-setState staleness class 88-05-SUMMARY.md documented
  // (REACT_STALE_GATE_SINGLE_CELL_BUG): the OLD gate read $data.editFocusColId SYNCHRONOUSLY,
  // in the SAME tick beginEdit's own setState call set it, and React's batching meant that
  // read saw the PRE-edit (null) value. A plain function argument threaded through — never a
  // reactive re-read — is not subject to that race, uniformly on all 6 targets.
  resolveEditFocusCellEl = (rowIndex: any, colIndex: any) => {
  if (rowIndex == null || colIndex == null || rowIndex < 0 || colIndex < 0) return null;
  return this.resolveCellEl(String(rowIndex), colIndex);
};

  // Focus the freshly-mounted editor (Pitfall 1, ROZ123): after beginEdit flips the editing
  // state, the editor <input> does not exist until the framework commits the r-if branch
  // (React setState async; Solid/Lit/Svelte next reactive tick). Poll for the target CELL's
  // marked built-in editor for ~30 frames — the five fast targets resolve on attempt 1, React
  // retries across its async commit. NEVER read $refs eagerly.
  // B2: selectAll gates the post-focus el.select(). Select-all is right when entering
  // edit IN PLACE (F2/Enter/click/row-edit/validation-reject — no seeded char, the user
  // retypes), but WRONG on a type-to-edit entry where a printable key already seeded the
  // draft (selecting the seeded char makes the next keystroke replace it: Zeta → eta).
  // beginEdit threads `seed == null` so a seeded entry skips the select and the caret sits
  // AFTER the seeded char; every other caller keeps the default select-all.
  // D-01/D-02 (88-07): REPLACES the deleted presence-check early-return gate AND the
  // gridRoot-wide `[data-editing-cell]` first-match query with a column-scoped, marker-driven
  // poll. Resolves the TARGET cell first (resolveEditFocusCellEl, mirroring
  // focusRowEditorAt's already-shipped two-step resolve), then queries for an editor carrying
  // BOTH `data-editing-cell` and the host-owned `data-builtin-editor` marker WITHIN that one
  // cell — "no marker found" (a drop-in target, D-01) bails immediately rather than reaching
  // into DOM the host does not own; "no editor at all yet" keeps polling (the framework hasn't
  // committed the r-if branch). This closes the D-02 wrong-column hole the old grid-wide query
  // left open (every editable cell mounts an editor at once in row-edit mode) AND fixes the
  // React staleness race documented above, as a side effect of no longer reading
  // $data.editFocusColId anywhere in this function.
  focusEditorWhenReady = (rowIndex: any, colIndex: any, selectAll = true) => {
  if (!this.gridRoot) return;
  let attempts = 0;
  const tryFocus = () => {
    const cellEl = this.resolveEditFocusCellEl(rowIndex, colIndex);
    const el = cellEl && cellEl.querySelector ? cellEl.querySelector('[data-editing-cell][data-builtin-editor]') : null;
    if (!el) {
      // Editor-owns-focus contract (quick 260711-i5m, D-01): if the cell ALREADY holds an
      // editor that carries only the base marker, it's a consumer drop-in — it owns its own
      // focus (EditorText's own $onMount + reactive `autofocus`). Bail immediately, zero
      // wasted frames, rather than burning the retry ceiling on DOM the host does not own.
      const anyEditor = cellEl && cellEl.querySelector ? cellEl.querySelector('[data-editing-cell]') : null;
      if (anyEditor) return;
      attempts = attempts + 1;
      if (attempts >= 30) return;
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 16);
      return;
    }
    // Do NOT stomp focus a later interaction already placed in a DIFFERENT column's editor of
    // this row: focusEditorWhenReady only needs to get focus INTO the (first) freshly-mounted
    // editor; if focus already sits in another editable cell, a late rAF re-focus would steal it
    // back to the first editor and break row-mode Tab containment (the non-deterministic B21
    // focus-theft). Compare the OWNING cell's data-col-index (NOT node identity) so a stale
    // SAME-column editor node on Solid's node-replacing re-render still resolves as the target —
    // a genuinely dropped focus is still recovered. Stays BROAD on `data-editing-cell` (NOT
    // narrowed to the builtin marker, D-02): focus validly placed inside a drop-in must still
    // count as "already placed" — narrowing this check would let a late rAF poll steal focus
    // back from a drop-in that legitimately holds it.
    const ae = this.gridRoot && this.gridRoot.getRootNode ? this.gridRoot.getRootNode().activeElement : null;
    if (ae && el && ae !== el && ae.closest && this.gridRoot.contains(ae) && ae.hasAttribute && ae.hasAttribute('data-editing-cell')) {
      const aeCell = ae.closest('[data-grid-cell]');
      const elCell = el.closest ? el.closest('[data-grid-cell]') : null;
      const aeCol = aeCell ? aeCell.getAttribute('data-col-index') : null;
      const elCol = elCell ? elCell.getAttribute('data-col-index') : null;
      if (aeCol != null && aeCol !== elCol) return;
    }
    el.focus();
    if (selectAll && el.select) {
      try {
        el.select();
      } catch (e: any) {}
    }
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 0);
};

  // Column id + current value at an EXPLICIT (rowIndex, colIndex) over the visible model —
  // used by beginEdit so it never re-reads $data.activeRow/activeColIndex (which are async-
  // stale right after a Tab-advance sets them on React — ROZ138).
  columnIdAt = (rowIndex: any, colIndex: any) => {
  const rowList = this._rows.value || [];
  const row = rowList[rowIndex];
  if (!row) return null;
  const cells = this.visibleCellsFor(row);
  const cell = cells[colIndex];
  return cell && cell.column ? cell.column.id : null;
};

  cellValueAt = (rowIndex: any, colIndex: any) => {
  const rowList = this._rows.value || [];
  const row = rowList[rowIndex];
  if (!row) return null;
  const cells = this.visibleCellsFor(row);
  const cell = cells[colIndex];
  return cell ? cell.getValue() : null;
};

  // beginEdit: open the editor on the (rowIndex, colIndex) cell (req-1/3, D-05). seed===null
  // → seed the EXISTING value (F2/Enter in-place edit); a printable char → REPLACE (the
  // editor opens holding just that char). Resolves the column from the PASSED indices (not
  // $data) so a Tab-advance that just setState'd activeRow/Col works on React. Clears any
  // prior invalid state. Focus moves into the editor.
  beginEdit = (rowIndex: any, colIndex: any, seed: any, typedText = null) => {
  // C1 (quick 260906-cvo) — Layer 2: closes the `onGridClick` (singleClickEdit) path, which
  // calls beginEdit directly gated ONLY on columnEditable — isActiveCellEditable (Layer 1)
  // does not run on that path at all.
  if (this.rowIndexIsGrouped(rowIndex)) return;
  if (this.rowIsLazyPlaceholder((this._rows.value || [])[rowIndex])) return;
  // Audit C-01: a getSubRows child row has no top-level record to write — never open its editor.
  if (this.rowIndexIsUnlocatable(rowIndex)) return;
  const colId = this.columnIdAt(rowIndex, colIndex);
  if (colId == null || !this.columnEditable(colId)) return;
  // A new edit session starts — reset the sync idempotency latch so THIS session's eventual
  // commit is not silently no-op'd by a PRIOR session's already-set latch.
  this.committedThisSession = false;
  this.editSession = this.editSession + 1;
  this.editOpenSession = this.editOpenSession + 1;
  // A pointerdown OUTSIDE the grid that happened BEFORE this editor opened (a toolbar button
  // that calls the editCell verb) is not a click-away from it. Left set, onEditorBlur would
  // consume it on the first null-relatedTarget blur of this editor — e.g. the blur Solid/Lit
  // fire when a keyed re-render MOVES the editor's row (a re-sort under the open editor) —
  // and commit-and-close the editor (final review #2, measured on solid + lit).
  this.outsidePointerDown = false;
  this.setInvalid('');
  // Single-cell and full-row edit are mutually exclusive (D-06): entering a single-cell
  // editor clears any row-edit state so isEditing never resolves both modes for one cell.
  this._editingRowIndex.value = null;
  this._rowDraft.value = {};
  this.rowDraftSync = {};
  // 0.11.0: a custom editor's typed text (onGridKeyDown) — written BEFORE the editing pair, so the
  // slot's first render already holds it on Solid, which renders on each write.
  this._typedText.value = typeof typedText === 'string' ? typedText : null;
  this._editingRow.value = rowIndex;
  this._editingCol.value = colIndex;
  this._draftValue.value = seed != null ? seed : this.cellValueAt(rowIndex, colIndex);
  this.takeEditSnapshot('cell', rowIndex, colId);
  this._activeInControl.value = true;
  this._editVer.value = this._editVer.value + 1;
  // Editor-owns-focus contract (quick 260711-i5m): THIS cell's column is the current
  // focus target — editorAutofocusFor derives the reactive `autofocus` #editor scope prop
  // from it. Cleared on endEdit.
  this._editFocusColId.value = colId;
  // B2: a seeded (type-to-edit) entry must NOT select-all — keep the caret after the
  // seeded char so subsequent typing appends instead of replacing it. rowIndex/colIndex
  // are THIS call's own params — passed through directly (D-02), never re-read off
  // $data.editingRow/editingCol inside the poll.
  this.focusEditorWhenReady(rowIndex, colIndex, seed == null);
};

  // ── Type-ahead while a type-to-edit editor opens ─────────────────────────────────────────
  // beginEdit mounts the editor, but focus only moves into it on a later frame
  // (focusEditorWhenReady). Keys a fast typist or a barcode scanner sends in between land on the
  // grid cell. Without this they were lost: "99⏎" committed "9" or the old value, and on React the
  // stale onGridKeyDown (it still sees editingRow -1) reopened the editor with a fresh seed.
  // armTypeAhead starts the window right after a seeded beginEdit. typeAheadKey (first thing
  // onGridKeyDown does after the IME check) appends printable keys to the draft in order, and keeps
  // an Enter/Tab/Escape to replay on the editor once it holds focus, so it commits, advances or
  // cancels with the whole text, exactly as if the editor had had focus. Keys with Ctrl/Meta/Alt
  // and IME keys are not buffered. Built-in text/number editors take the keys as their draft. A
  // custom #editor column (0.11.0) opens with its stored value as before, and the keys go to the
  // `typedText` scope prop instead (`custom` mode): the window ends once focus is anywhere inside the
  // editing cell, an Enter/Tab/Escape is replayed on the focused control there, and if nothing in the
  // cell takes focus in time an Escape still cancels while an Enter/Tab is dropped (the host cannot
  // commit an editor it does not own), leaving the editor open with its typed text.
  // R2: keys typed AFTER the closing key are queued in `after`, not swallowed. Once the closing key
  // has been replayed, they go where they would have gone with no delay: after a Tab, into the
  // editor that opened next (as if typed into it); after an Escape or an Enter (which opens no
  // other editor), to the grid, which handles them as it always does.
  armTypeAhead = (seed: any, custom = false, rowIndex = -1, colIndex = -1) => {
  this.typeAhead = {
    session: this.editSession,
    text: String(seed),
    terminal: null,
    after: [],
    custom: custom === true,
    row: rowIndex,
    col: colIndex
  };
  this.flushTypeAheadWhenReady();
};

  // The open custom editor's cell, and whether a focused node sits inside it — walking the composed
  // tree (a slot's assigned nodes, shadow hosts), so a consumer control slotted into Lit's shadow DOM
  // counts. The cell itself does not. Fix round 1 (F7): `ta.row` follows the editor when a re-derive
  // moves it with its record (followOpenEditors re-addresses it), so this is always the cell the
  // editor is in now. It is a top-level `let`, fresh on every target ($data.editingRow is stale in
  // this rAF poll's closure on React).
  typeAheadCellEl = (ta: any) => this.resolveEditFocusCellEl(ta.row, ta.col);

  insideEditingCell = (ta: any, node: any) => {
  const cellEl = this.typeAheadCellEl(ta);
  if (!cellEl || !node || node === cellEl) return false;
  let n = node;
  while (n) {
    if (n === cellEl) return true;
    n = n.assignedSlot || n.parentNode || n.host || null;
  }
  return false;
};

  typeAheadKey = (e: any) => {
  const ta = this.typeAhead;
  if (!ta) return false;
  if (ta.session !== this.editSession) {
    this.typeAhead = null;
    return false;
  }
  // A key from inside an editor is that editor's (focus already arrived there).
  const t = e.target;
  if (t && t.closest && t.closest('input, textarea, select, [contenteditable], [data-editing-cell]')) return false;
  if (ta.custom && this.insideEditingCell(ta, t)) return false;
  if (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Process') return false;
  const key = e.key;
  // After the closing key the rest is queued for after the replay (R2) — never handed to a grid
  // handler now, which on React is stale and would act on the editor that is still opening.
  if (ta.terminal) {
    e.preventDefault();
    ta.after.push({
      key: key,
      shiftKey: !!e.shiftKey
    });
    return true;
  }
  if (key === 'Enter' || key === 'Tab' || key === 'Escape') {
    e.preventDefault();
    ta.terminal = {
      key: key,
      shiftKey: !!e.shiftKey
    };
    return true;
  }
  if (key === 'Backspace') {
    e.preventDefault();
    ta.text = ta.text.slice(0, -1);
    if (ta.custom) this._typedText.value = ta.text;else this._draftValue.value = ta.text;
    return true;
  }
  if (typeof key === 'string' && key.length === 1) {
    e.preventDefault();
    ta.text = ta.text + key;
    if (ta.custom) this._typedText.value = ta.text;else this._draftValue.value = ta.text;
    return true;
  }
  return false;
};

  // The nearest `sel` ancestor of `node`, only when it belongs to THIS grid (fix round 2, G4): with
  // two tables on a page, focus can sit in the other one's cell while a replay is pending.
  ownClosest = (node: any, sel: any) => {
  const hit = node && node.closest ? node.closest(sel) : null;
  return hit && this.gridRoot && hit.closest('.rozie-data-table') === this.gridRoot ? hit : null;
};

  // Polls (after focusEditorWhenReady's own poll, in the same frame) until focus sits in the open
  // editor, built-in or drop-in, then ends the window and replays the closing key there. Gives up
  // with the editor gone (session changed) or after 60 frames.
  flushTypeAheadWhenReady = () => {
  let attempts = 0;
  const tick = () => {
    const ta = this.typeAhead;
    if (!ta) return;
    if (ta.session !== this.editSession) {
      this.typeAhead = null;
      return;
    }
    let ae = this.gridRoot && this.gridRoot.getRootNode ? this.gridRoot.getRootNode().activeElement : null;
    while (ae && ae.shadowRoot && ae.shadowRoot.activeElement) ae = ae.shadowRoot.activeElement;
    if (ae && (this.ownClosest(ae, '[data-editing-cell]') || ta.custom && this.insideEditingCell(ta, ae))) {
      this.typeAhead = null;
      this.replayTerminal(ae, ta);
      return;
    }
    attempts = attempts + 1;
    if (attempts >= 60 && ta.custom) {
      // Nothing in the custom editor's cell took focus. An Escape still cancels (replayed on the
      // drop-in wrapper, which cancels for it); an Enter/Tab cannot commit an editor the host does
      // not own, so the editor stays open with its typed text, and the keys queued after it are
      // dropped (the grid ignores keys while an editor is open). After an Escape the queued keys
      // follow the cancel to the grid (fix round 1, F6).
      this.typeAhead = null;
      const cellEl = this.typeAheadCellEl(ta);
      const wrapper = cellEl && cellEl.querySelector ? cellEl.querySelector('[data-custom-editor]') : null;
      if (wrapper && ta.terminal && ta.terminal.key === 'Escape') {
        this.replayTerminal(wrapper, {
          terminal: ta.terminal,
          after: ta.after,
          custom: true
        });
      }
      return;
    }
    if (attempts >= 60) {
      // R3: the editor never took focus. Release the window and apply the closing key to the
      // edit anyway, on the editor element itself (its own keydown handler commits, advances or
      // cancels, and reads fresh state on every target).
      this.typeAhead = null;
      const ed = this.gridRoot && this.gridRoot.querySelector ? this.gridRoot.querySelector('[data-editing-cell]') : null;
      if (ed) this.replayTerminal(ed, ta);
      return;
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tick);else setTimeout(tick, 16);
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tick);else setTimeout(tick, 16);
};

  typeAheadFrame = (fn: any) => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fn);else setTimeout(fn, 16);
};

  keydownOn = (el: any, k: any) => {
  el.dispatchEvent(new KeyboardEvent('keydown', {
    key: k.key,
    shiftKey: k.shiftKey,
    bubbles: true,
    cancelable: true,
    composed: true
  }));
};

  // Replay the window's closing key on the editor, then hand on the keys queued after it (R2).
  replayTerminal = (editorEl: any, ta: any) => {
  if (!ta.terminal) return;
  const session = this.editSession;
  // A custom editor may not handle Escape itself: the drop-in wrapper cancels this session's edit
  // for it if it is still open once the key has passed the editor (onEditorDropinKeyDown).
  if (ta.custom && ta.terminal.key === 'Escape') this.typeAheadEscapeSession = session;
  this.keydownOn(editorEl, ta.terminal);
  this.typeAheadEscapeSession = -1;
  if (ta.after && ta.after.length) this.replayQueuedKeys(ta.after, session);
};

  deepActiveElement = () => {
  let ae = this.gridRoot && this.gridRoot.getRootNode ? this.gridRoot.getRootNode().activeElement : null;
  while (ae && ae.shadowRoot && ae.shadowRoot.activeElement) ae = ae.shadowRoot.activeElement;
  return ae;
};

  // R2: wait (bounded) until the replayed closing key has taken effect, then deliver the queued
  // keys: into the editor a Tab opened (a new session holding focus), or to the grid cell focus
  // returned to once no editor is open. Everything read here is the DOM or a top-level `let`, so it
  // is fresh on React too; the keys reach handlers that the re-render has bound.
  replayQueuedKeys = (keys: any, fromSession: any) => {
  let attempts = 0;
  const tick = () => {
    if (!this.gridRoot) return;
    const ae = this.deepActiveElement();
    const inEditor = !!this.ownClosest(ae, '[data-editing-cell]');
    if (inEditor && this.editSession !== fromSession) {
      this.typeIntoEditor(ae, keys);
      return;
    }
    const editorOpen = !!(this.gridRoot.querySelector && this.gridRoot.querySelector('[data-editing-cell]'));
    if (!editorOpen && this.ownClosest(ae, '[data-grid-cell]')) {
      for (let i = 0; i < keys.length; i++) {
        const target = this.deepActiveElement() || ae;
        this.keydownOn(target, keys[i]);
      }
      return;
    }
    attempts = attempts + 1;
    if (attempts >= 60) return;
    this.typeAheadFrame(tick);
  };
  this.typeAheadFrame(tick);
};

  // Type queued keys into an editor that just opened with its stored value selected: printable keys
  // replace it (as typing over the selection does), Backspace deletes, and the next closing key is
  // replayed one frame later, once the typed draft has rendered, with any keys after it queued again.
  typeIntoEditor = (el: any, keys: any) => {
  let text = '';
  let typed = false;
  let i = 0;
  for (; i < keys.length; i++) {
    const k = keys[i].key;
    if (k === 'Enter' || k === 'Tab' || k === 'Escape') break;
    if (k === 'Backspace') {
      text = text.slice(0, -1);
      typed = true;
    } else if (typeof k === 'string' && k.length === 1) {
      text = text + k;
      typed = true;
    }
  }
  // Only a text-like control takes typed keys (the number editor is a text input). Any other input
  // (a built-in date editor, say) would sanitise the text to '' and the closing key would commit
  // that over the stored value, so its queued printable keys are dropped; the closing key still
  // applies.
  const TEXT_LIKE = ['text', 'search', 'tel', 'url', 'email', 'password'];
  const textual = el.tagName === 'INPUT' && TEXT_LIKE.indexOf(String(el.type || 'text').toLowerCase()) >= 0 || el.tagName === 'TEXTAREA';
  if (typed && textual) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, text);else el.value = text;
    el.dispatchEvent(new Event('input', {
      bubbles: true,
      composed: true
    }));
  }
  if (i >= keys.length) return;
  const closing = keys[i];
  const rest = keys.slice(i + 1);
  this.typeAheadFrame(() => {
    if (!el.isConnected) return;
    this.replayTerminal(el, {
      terminal: closing,
      after: rest
    });
  });
};

  // focusCellItself(el): focus the cell element itself. A table-mode cell has no tabindex (G-10), so
  // it is made programmatically focusable (tabindex="-1") for that moment only — the attribute is
  // removed again when focus leaves it.
  focusCellItself = (el: any) => {
  if (!el || !el.focus) return;
  if (!el.hasAttribute || el.hasAttribute('tabindex') || !el.setAttribute || !el.addEventListener) {
    el.focus();
    return;
  }
  el.setAttribute('tabindex', '-1');
  const drop = () => {
    el.removeEventListener('blur', drop);
    el.removeAttribute('tabindex');
  };
  el.addEventListener('blur', drop);
  el.focus();
};

  // focusCellEl(el): focus a body cell. A grid-mode cell carries a roving tabindex and takes focus
  // itself; a table-mode cell passes focus to its first focusable control, else to itself
  // (focusCellItself).
  focusCellEl = (el: any) => {
  if (!el || !el.focus) return;
  if (el.hasAttribute && el.hasAttribute('tabindex')) {
    el.focus();
    return;
  }
  const inner = focusables(el)[0];
  if (inner && inner.focus) {
    inner.focus();
    return;
  }
  this.focusCellItself(el);
};

  // Return focus to a body cell AFTER the editor unmounts (commit/cancel). The display↔
  // editor re-render must commit before the <td> is focusable with its roving tabindex —
  // on React/Solid/Lit that commit is async, so a synchronous focusActiveCell can run while
  // the cell is still the editor (or mid-swap) and focus is lost. Bounded rAF-poll resolves
  // the [data-row][data-col-index] cell off gridRoot for ~30 frames (the fast targets land
  // on attempt 1; React/Solid retry across the async commit). Mirrors focusEditorWhenReady.
  // onlyIfLost: a custom #editor's own commit()/cancel() after a press outside the grid (its
  // body-portaled popup). Focus goes back to the cell only once it is LOST — on <body>, null, or a
  // node that is no longer connected (the popup that held it was removed). While a live element
  // outside the grid holds it (a real click-away to a search box, or the popup still closing),
  // the poll waits; if that element keeps focus for the whole window, it is left there.
  focusLostToPage = () => {
  if (typeof document === 'undefined') return false;
  const dae = document.activeElement;
  return !dae || dae === document.body || dae.isConnected === false;
};

  // stopFocusWatch(): end the focus-return watch, if one is armed (timer + listeners), and make any
  // poll still in flight for it stand down.
  stopFocusWatch = () => {
  this.focusWatchGen = this.focusWatchGen + 1;
  if (this.focusWatchStop) {
    const stop = this.focusWatchStop;
    this.focusWatchStop = null;
    stop();
  }
};

  // With onlyIfLost, while a live element OUTSIDE the grid holds focus once the cell is ready, the
  // poll turns into a watch on that element (a popup whose close animation outlasts the 30 frames):
  // a one-shot focusout listener plus a light timer, for at most FOCUS_WATCH_MS. When the element
  // blurs or is disconnected, the same rule applies once: focus lost to the page → the cell; any
  // other live element → left alone. The watch ends on a key or pointer press outside that element,
  // on a new edit session, on the next focus return and on unmount.
  FOCUS_WATCH_MS = 5000;

  focusCellWhenReady = (row: any, col: any, onlyIfLost = false) => {
  if (!this.gridRoot) return;
  this.stopFocusWatch();
  const myGen = this.focusWatchGen;
  let attempts = 0;
  let holder: any = null;
  let deadline = 0;
  const armWatch = (el: any) => {
    holder = el;
    deadline = Date.now() + this.FOCUS_WATCH_MS;
    const recheck = () => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 16);
    };
    const pressedElsewhere = (ev: any) => {
      const path = ev && typeof ev.composedPath === 'function' ? ev.composedPath() : null;
      const inside = path ? path.indexOf(holder) !== -1 : !!(ev && ev.target && holder.contains && holder.contains(ev.target));
      if (!inside) this.stopFocusWatch();
    };
    const timer = setInterval(tryFocus, 50);
    holder.addEventListener('focusout', recheck);
    document.addEventListener('pointerdown', pressedElsewhere, true);
    document.addEventListener('keydown', pressedElsewhere, true);
    this.focusWatchStop = () => {
      clearInterval(timer);
      if (holder) holder.removeEventListener('focusout', recheck);
      document.removeEventListener('pointerdown', pressedElsewhere, true);
      document.removeEventListener('keydown', pressedElsewhere, true);
    };
  };
  // A new editor opened after this poll was armed (Escape, then F2 or a type-to-edit on the same
  // cell before the cell came back): that editor owns focus, so stand down. Without this the poll
  // moved focus from the new editor to its cell, and the click-away check cancelled the new edit.
  const myOpenSession = this.editOpenSession;
  const tryFocus = () => {
    // Only an onlyIfLost poll is tied to the watch generation; a plain focus return keeps running
    // as before even if a later call starts.
    if (onlyIfLost === true && this.focusWatchGen !== myGen) return;
    if (this.editOpenSession !== myOpenSession) {
      if (holder != null) this.stopFocusWatch();
      return;
    }
    let el = this.resolveCellEl(String(row), col);
    // A table-mode cell (no tabindex) still holding the closing editor is mid-swap: its first
    // focusable is that editor, about to unmount. Wait for the display branch.
    if (el && el.hasAttribute && !el.hasAttribute('tabindex') && el.querySelector && el.querySelector('[data-editing-cell]')) el = null;
    if (el) {
      // B-05 / F-07: do NOT stomp focus a later interaction has already placed on a DIFFERENT
      // grid cell. This poll runs up to 30 frames after commit/cancel, so without this guard a
      // user (or a test) who moves to the next cell in that window gets yanked BACK to the cell
      // they just left — and because the steal depends on rAF timing it presents as a flake that
      // rotates across targets rather than as a reproducible bug. Measured 2026-09-12: the
      // data-table-dropins editor case failed with the active cell pinned to the PREVIOUS column
      // (want 0/2, active 0/1; want 0/1, active 0/0) with no editor open.
      // focusEditorWhenReady already carries the equivalent guard against the same class of
      // theft; this is its missing twin. Compare the OWNING CELL (not node identity) so a
      // node-replacing re-render on Solid still resolves a genuinely dropped focus as recoverable.
      const ae = this.gridRoot && this.gridRoot.getRootNode ? this.gridRoot.getRootNode().activeElement : null;
      const aeInGrid = !!(ae && this.gridRoot.contains && this.gridRoot.contains(ae));
      if (ae && ae !== el && aeInGrid && ae.closest) {
        const aeCell = ae.closest('[data-grid-cell]');
        if (aeCell && aeCell !== el) {
          if (onlyIfLost === true) this.stopFocusWatch();
          return;
        }
      }
      if (onlyIfLost !== true || aeInGrid || this.focusLostToPage()) {
        if (onlyIfLost === true) this.stopFocusWatch();
        this.focusCellEl(el);
        return;
      }
      // A live element outside the grid holds focus. Watch it (once) until it lets go.
      const dae = typeof document !== 'undefined' ? document.activeElement : null;
      if (holder == null) {
        if (dae) armWatch(dae);
        return;
      }
      // It let go to another live element outside the grid (a real click-away): leave focus there.
      if (dae !== holder) {
        this.stopFocusWatch();
        return;
      }
      if (Date.now() > deadline) this.stopFocusWatch();
      return;
    }
    attempts = attempts + 1;
    if (attempts >= 30) return;
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 16);
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 0);
};

  // endEdit: tear down the editor (shared by commit/cancel). Clears the editing pair +
  // draft + invalid state and returns to navigation mode. Does NOT move focus (callers
  // decide where focus lands — commit/cancel return it to the owning cell).
  endEdit = () => {
  this.editSession = this.editSession + 1;
  this.editSnapshot = null;
  this._editingRow.value = -1;
  this._editingCol.value = -1;
  this._draftValue.value = null;
  this._typedText.value = null;
  this._invalidMsg.value = '';
  this._activeInControl.value = false;
  this._editVer.value = this._editVer.value + 1;
  this._editFocusColId.value = null;
};

  // endRowEdit: tear down full-row edit (shared by commitRow/cancelRow). Clears the row
  // index + the per-cell drafts + invalid state and returns to navigation mode. Does NOT
  // move focus (callers return it to the active cell). Mirrors endEdit for the row mode.
  endRowEdit = () => {
  this.editSession = this.editSession + 1;
  this.editSnapshot = null;
  this._editingRowIndex.value = null;
  this._rowDraft.value = {};
  this.rowDraftSync = {};
  this._typedText.value = null;
  this._invalidMsg.value = '';
  this._activeInControl.value = false;
  this._editVer.value = this._editVer.value + 1;
  this._editFocusColId.value = null;
};

  // editorAutofocusFor (quick 260711-i5m, editor-owns-focus contract): the reactive `autofocus`
  // #editor scope prop for a given (colId, rowIndex) — true for EXACTLY the current focus-
  // target cell, re-deriving on every editVer bump (mirrors isEditing's reactive gate so
  // Svelte/Solid re-run this per-cell on a foreign-slot-callback state mutation). Works for
  // BOTH single-cell ($data.editingRow) and row mode ($data.editingRowIndex) since
  // $data.editFocusColId is set by both beginEdit and beginRowEdit/commitRow/rowEditTab.
  editorAutofocusFor = (colId: any, rowIndex: any) => {
  if (this._editVer.value < 0) return false;
  if (this._editingRowIndex.value != null) {
    if (this._editingRowIndex.value !== rowIndex) return false;
  } else {
    if (this._editingRow.value !== rowIndex) return false;
  }
  return this._editFocusColId.value != null && this._editFocusColId.value === colId;
};

  // 0.11.0: the `typedText` #editor scope prop for a given (colId, rowIndex) — the text the user typed
  // to open THIS single-cell editor, and null for every other cell, for a row edit, and once the edit
  // ends. Re-derives on every editVer bump, like editorAutofocusFor.
  typedTextFor = (colId: any, rowIndex: any) => {
  if (this._editVer.value < 0 || this._editingRowIndex.value != null) return null;
  if (this._editingRow.value !== rowIndex || typeof this._typedText.value !== 'string') return null;
  return this.editingColumnId() === colId ? this._typedText.value : null;
};

  // B3: coerce the committed value by the column's built-in editor type at the single
  // commit funnel. A 'number' editor commits a real Number; an empty/whitespace/non-numeric
  // draft commits null (never '' / never NaN — Number('') === 0 is a silent footgun). Every
  // other editor type commits the value verbatim. Idempotent for the #editor drop-in path
  // (an already-numeric override passes through; an explicit null stays null).
  coerceCellValue = (colId: any, raw: any) => {
  const kind = this.editorTypeOf(colId);
  // ── C-13 ────────────────────────────────────────────────────────────────────────────
  // This funnel exists so "no mixed/garbage types ever reach the model" (B9, T-63-03-01), and
  // it covered ONE of the four built-in editor types. Every path that writes without opening
  // the built-in control — paste, Cut, Delete/Backspace over a range, a fill-drag — arrives
  // here with a plain TSV STRING, so a `checkbox` column took `''` from a Delete and the
  // literal text `'true'` from a paste, straight into a field the consumer declared boolean.
  // `select`: a value matching an option (by value, else by its string — a paste, the DOM's
  // read-back) becomes that option's OWN value, so a numeric option stays a number (C-11). An
  // out-of-range value passes through: that is a validation question, not a type one.
  //
  // Recognised spellings both ways; ANYTHING else — including '' and unrecognised text —
  // becomes `false`. That is lossy by construction and deterministic by design: the
  // alternative is letting a non-boolean reach a boolean field, which is the defect. It is
  // documented in the editing page's emptied-cell table.
  if (kind === 'checkbox') {
    if (typeof raw === 'boolean') return raw;
    if (raw == null) return false;
    if (typeof raw === 'number') return raw !== 0;
    return /^\s*(true|1|yes|y|on)\s*$/i.test(String(raw));
  }
  if (kind === 'select') {
    const m = matchOption(this.editorOptionsOf(colId), raw);
    return m ? m.value : raw;
  }
  if (kind !== 'number') return raw;
  if (raw == null) return null;
  if (typeof raw === 'number') return Number.isNaN(raw) ? null : raw;
  // X-7/C-03: one parser for every text that reaches a number column (the editor's text draft,
  // a paste, a fill). Every caller checks numberDraftRejected first: an editor commit cancels and
  // a paste or fill skips the cell (writeCellTargets), so the null below is only a fallback.
  const parsed = parseNumberDraft(String(raw));
  return parsed.ok ? parsed.value : null;
};

  // X-7, X-8, C-03, C-10: a number editor holds its draft as TEXT (a number input reads back '' for
  // the partial input on the way to a number, so '-5' committed 5 and '-' + Enter cleared the cell).
  // True when an editor's text draft for a number column is not a number ('-', '.', '1e', 'abc'):
  // the edit is cancelled — no write, no cell-edit-commit — rather than clearing the cell.
  numberDraftRejected = (colId: any, raw: any) => typeof raw === 'string' && this.editorTypeOf(colId) === 'number' && !parseNumberDraft(raw).ok;

  // A paste or fill SOURCE value for a number column. A fill carries the source cell's raw value
  // (B-03), so besides text it can be a boolean, a Date or an object. A finite number passes (NaN and
  // ±Infinity are rejected), null and ''
  // are a clear (null); text must parse as a number; anything else is rejected — the cell keeps its
  // value and counts as invalid. Before, coercion turned a boolean or object into null and wiped it.
  numberSourceRejected = (colId: any, raw: any) => this.editorTypeOf(colId) === 'number' && numberSourceInvalid(raw);

  // G-14 / C-13: remember what an edit was opened on. kind 'cell' carries the column id too (C-13:
  // a column hidden, moved or pinned under an open editor shifts the index it is addressed by, and
  // the commit then wrote the draft into whichever column now sat there).
  takeEditSnapshot = (kind: any, rowIndex: any, colId: any) => {
  const data = this.currentData() || [];
  const srcIndex = this.sourceIndexOfRow(rowIndex);
  // Item 2 (0.11.0): the record is the one the editor opens ON — the row model's. When new data
  // has already arrived but the row model has not re-derived from it yet (Svelte/Solid: a parent
  // that refetches inside its cell-edit-commit handler, before a Tab opens the next editor), the
  // row's record is no longer in `data`, and `data[srcIndex]` is whatever record now sits at that
  // index — taking it would make the refetch look like no change at all.
  // Fix round 1 (F1): always the row model's own record when it has one — also when that record
  // is still in `data` but at another index (a parent that keeps identity and re-sorts).
  const row = (this._rows.value || [])[rowIndex];
  const original = row ? row.original : undefined;
  const record = original != null ? original : srcIndex >= 0 ? data[srcIndex] : null;
  this.editSnapshot = {
    kind,
    colId,
    srcIndex,
    record,
    length: data.length,
    rowIndex
  };
};

  // Re-read the snapshot's record and length from data the table itself just wrote (see the call
  // in refreshRowModel). The source index stays: our writes replace records in place.
  refreshEditSnapshot = (data: any) => {
  if (!this.editSnapshot) return;
  const list = data || [];
  this.editSnapshot = {
    kind: this.editSnapshot.kind,
    colId: this.editSnapshot.colId,
    srcIndex: this.editSnapshot.srcIndex,
    record: this.editSnapshot.srcIndex >= 0 ? list[this.editSnapshot.srcIndex] : null,
    length: list.length,
    rowIndex: this.editSnapshot.rowIndex
  };
};

  // Item 2 (0.11.0): is unstamped fresh data the echo of the table's own last write? Only when the
  // record at the open edit's source index is structurally equal (F2: a JSON / structuredClone
  // round-trip of plain data counts; structurallyEqualRecord) to the record the table wrote there. A
  // refetch that re-sorted another record into that index (same length) is an external swap, and
  // must not be adopted as the edit's record.
  echoMatchesWrite = (data: any, written: any) => {
  if (!this.editSnapshot || this.editSnapshot.srcIndex < 0 || !Array.isArray(written)) return false;
  const list = data || [];
  if (list.length !== written.length) return false;
  return structurallyEqualRecord(list[this.editSnapshot.srcIndex], written[this.editSnapshot.srcIndex]);
};

  // True when fresh data no longer shows the record the open edit was opened on (spec Calls §3).
  // Fix round 1 (F1): `rows` is the re-derived row model. Without getRowId the editor stays at its
  // visible row, so the record the edit opened on must also still be the one that row shows — a
  // refetch that keeps record identity but re-sorts moves it elsewhere while `data[srcIndex]` still
  // holds it. Records compare structurally (F2), so a deep-clone refetch of equal data keeps it open.
  swapInvalidatesEdit = (data: any, rows: any) => {
  if (!this.editSnapshot) return false;
  const list = data || [];
  if (list.length !== this.editSnapshot.length) return true;
  if (this.editSnapshot.srcIndex < 0) return true;
  if (!structurallyEqualRecord(list[this.editSnapshot.srcIndex], this.editSnapshot.record)) return true;
  if (Array.isArray(rows) && typeof this.editSnapshot.rowIndex === 'number' && this.editSnapshot.rowIndex >= 0) {
    const shown = rows[this.editSnapshot.rowIndex];
    if (!shown || !structurallyEqualRecord(shown.original, this.editSnapshot.record)) return true;
  }
  return false;
};

  // Close the open edit without writing (latched, so its unmount blur cannot commit the draft).
  cancelEditForSwap = () => {
  const kind = this.editSnapshot ? this.editSnapshot.kind : null;
  this.committedThisSession = true;
  if (kind === 'row') this.cancelRow();else this.cancelEdit();
};

  // sameAsStored(colId, value, stored): is a commit of `value` no change? A5 / C-08: a custom
  // #editor (a drop-in) is handed a stored `undefined` through a `value` prop that defaults to null
  // on some targets, so its untouched commit sends back null — for a custom editor, null over
  // undefined is no change (no write, no event), not a rewrite of the field.
  sameAsStored = (colId: any, value: any, stored: any) => Object.is(value, stored) || value === null && stored === undefined && this.editorTypeOf(colId) === 'custom';

  // editorCommitValue(colId, raw, oldValue): the value a built-in editor commits.
  // C-08: an UNTOUCHED editor (its draft still IS the stored value) commits the stored value as it
  // is — no coercion, so a numeric string or an undefined is not rewritten by a bare Enter or blur.
  // G-12: a select whose draft is not among its options shows the first option, and commits it.
  // keepUntouched: an untouched field keeps its stored value even for a select. OD-1: the first
  // option is written over an untouched value only on an explicit Enter (single-cell: commitEdit's
  // explicitEnter; row edit: stageShownSelectOption stages it as a draft first), so every other
  // commit passes keepUntouched.
  editorCommitValue = (colId: any, raw: any, oldValue: any, keepUntouched = false) => {
  const isSelect = this.editorTypeOf(colId) === 'select';
  if (Object.is(raw, oldValue)) {
    if (!isSelect || keepUntouched === true) return oldValue;
    const opts = this.editorOptionsOf(colId);
    return opts.length === 0 || matchOption(opts, oldValue) ? oldValue : selectCommitValue(opts, oldValue);
  }
  return this.coerceCellValue(colId, isSelect ? selectCommitValue(this.editorOptionsOf(colId), raw) : raw);
};

  // commitEdit: validate the draft (req-5); on success replace one row in a fresh array,
  // funnel it through writeData (the controlled r-model:data write, req-4), emit EXACTLY
  // ONE cell-edit-commit from THIS single call site (React multi-emit dedup, D-07), then
  // return focus to the cell. On a validation FAILURE keep the editor OPEN (D-01) — set
  // invalid, re-trap focus, never write the model. Captures the optional override value
  // (the #editor slot's commit(v) call) else the live draft.
  // Returns true when the commit succeeded (model written, editor closed); false when a
  // validation failure kept the editor OPEN (D-01). Callers MUST use this return value, not
  // a synchronous re-read of $data.editingRow — React's endEdit setState is async, so an
  // immediate re-read of editingRow still shows the OLD value (the ROZ138 stale-read class).
  commitEdit = (overrideValue: any = undefined, skipFocusReturn: boolean | 'ifLost' = false, explicitEnter = false) => {
  if (this._editingRow.value < 0) return false;
  // Sync idempotency latch (drop-in double cell-edit-commit fix): a second commitEdit call
  // within the SAME edit session — the deferred drop-in's unmount-blur re-entry, which on
  // React fires while $data.editingRow is still async-stale ≥ 0 — no-ops here instead of
  // re-validating/re-writing/re-emitting. Reset by beginEdit/beginRowEdit/editCell.
  if (this.committedThisSession) return false;
  const colId = this.editingColumnId();
  if (colId == null) {
    this.endEdit();
    return false;
  }
  // C-13: the column under the editor is no longer the one it was opened on — never write the
  // draft into another field. Close it as a cancel.
  if (this.editSnapshot && this.editSnapshot.kind === 'cell' && this.editSnapshot.colId != null && colId !== this.editSnapshot.colId) {
    this.committedThisSession = true;
    this.cancelEdit(skipFocusReturn);
    return true;
  }
  const field = this.editingColumnField();
  const oldValue = this.editingCellValue();
  const rowOriginal = this.editingRowOriginal();
  const rowId = this.editingRowId();
  // B3: coerce by the column's editor type BEFORE validation + write so the validator
  // and the model both see the typed value (number/null), not the raw draft string.
  const rawValue = overrideValue !== undefined ? overrideValue : this._draftValue.value;
  // A number draft that is not a number cancels: it takes the no-op path below (unchanged value →
  // no write, no event, editor closed), and the validator is not asked about text it never sees.
  const rejected = this.numberDraftRejected(colId, rawValue);
  // OD-1: only an explicit Enter writes the first option over an untouched select whose value is
  // not among its options; any other commit (Tab, blur, click-away, commitEditing()) keeps it.
  const newValue = rejected ? oldValue : this.editorCommitValue(colId, rawValue, oldValue, explicitEnter !== true);
  const err = rejected ? true : this.runValidator(colId, newValue, rowOriginal);
  if (err !== true) {
    // D-01: reject — keep the editor open, announce, re-trap focus, NEVER write the model.
    // $data.editingRow/editingCol are STABLE here (set by a prior beginEdit call, not this
    // same tick) — safe to read directly, unlike the deleted $data.editFocusColId gate.
    this.setInvalid(err);
    this.focusEditorWhenReady(this._editingRow.value, this._editingCol.value);
    return false;
  }
  this.setInvalid('');
  // #5: a no-op commit (the coerced value is UNCHANGED — a bare Enter/Tab/blur that edited
  // nothing) must do NO model write, NO history record, and NO commit event: writeData →
  // recordSnapshot UNCONDITIONALLY clears the redo stack and mints a fresh row identity, so an
  // unconditional write on a no-op would destroy redo + spuriously re-render + emit a no-op
  // cell-edit-commit. Compute `changed` and gate the write/emit on it; ALWAYS close the editor.
  const changed = !this.sameAsStored(colId, newValue, oldValue);
  // Snapshot the EDITING cell to return focus to BEFORE endEdit clears editing state.
  const focusRow = this._editingRow.value;
  const focusCol = this._editingCol.value;
  // Guard the teardown blur: writeData/endEdit re-render unmounts the editor → its blur
  // must NOT re-enter commitEdit (double cell-edit-commit). Cleared after the focus return.
  this.editTransition = true;
  // Sync idempotency latch: flip BEFORE writeData/endEdit so the async unmount-blur re-entry
  // (which fires AFTER this call returns, once editTransition is already back to false) finds
  // it set at the top-of-function guard above and no-ops. Set on BOTH paths so a no-op commit
  // is just as re-entry-safe as a real one.
  this.committedThisSession = true;
  // Audit C-01 defense-in-depth: a row whose record is not in the top-level data array is
  // never written (and never reported as written) — beginEdit already refuses to open its editor.
  const srcIndex = changed ? this.sourceIndexOfRow(this._editingRow.value) : -1;
  const wrote = changed && srcIndex >= 0;
  if (wrote) {
    const next = replaceRowValue(this.currentData(), srcIndex, field, newValue);
    this.writeData(next);
    // Exactly one emit per commit, from this single call site (writeData does NOT emit).
    this.dispatchEvent(new CustomEvent<DataTableCellEditCommitPayload>("cell-edit-commit", {
      detail: {
        rowId,
        columnId: colId,
        oldValue,
        newValue
      },
      bubbles: false,
      composed: false
    }));
  }
  this.endEdit();
  this.editTransition = false;
  if (wrote) {
    // Defer the focus return so the display↔editor re-render commits first (async on
    // React/Solid/Lit) — the cell is focusable with its roving tabindex only after the
    // editor unmounts and the display branch (+ tabindex) re-renders. Skipped on a
    // Tab-advance (the caller immediately opens the next editor and focuses THAT).
    // B23: do NOT focus the FIXED old index here — under an active sort/filter the committed row
    // RELOCATES, and focusCellWhenReady(oldRow,col) would land on whatever row now sits at the old
    // index (or drop to <body>). Instead record a pending follow-request the refreshRowModel pass
    // consumes AFTER the row model re-derives: it resolves the row's NEW display index from the
    // fresh model (React-stale-safe) and focuses THAT cell; the @focusin sync then re-seats the
    // active-cell state so it and DOM focus stay coherent. With no sort/filter the row keeps its
    // index → byte-behaviorally identical to before.
    if (skipFocusReturn !== true) this.pendingEditFollow = {
      rowOriginal,
      rowId,
      col: focusCol,
      onlyIfLost: skipFocusReturn === 'ifLost'
    };
  } else if (skipFocusReturn !== true) {
    // #5 no-op path: nothing was written, so refreshRowModel never runs and would never consume
    // a pendingEditFollow — focus would drop to <body>. Return focus DIRECTLY. The row does NOT
    // relocate (no write), so the B23 relocation hazard that forces the pendingEditFollow path on
    // a real commit does not apply here: the fixed (focusRow, focusCol) is correct and safe.
    this.focusCellWhenReady(focusRow, focusCol, skipFocusReturn === 'ifLost');
  }
  return true;
};

  // commitEditToRange(overrideValue): the Ctrl/Cmd+Enter commit. Writes the editor's value to
  // every selected cell in the editing cell's column through fillActiveColumn (the paste/fill
  // funnel: skip rule, one undo step, one cell-edit-commit per changed cell, "N of M cells
  // updated"), then closes the editor and returns focus to the active cell WITHOUT clearing the
  // range. The value is checked against the editing cell first: if the cell being edited rejects
  // it, the editor stays open with the error, exactly as a single-cell commit does.
  commitEditToRange = (overrideValue = undefined) => {
  if (this._editingRow.value < 0) return false;
  if (this.committedThisSession) return false;
  const colId = this.editingColumnId();
  if (colId == null) {
    this.endEdit();
    return false;
  }
  const typed = overrideValue !== undefined ? overrideValue : this._draftValue.value;
  // G-12 / C-11: a select commits the option it shows, as that option's own value.
  const rawValue = this.editorTypeOf(colId) === 'select' ? selectCommitValue(this.editorOptionsOf(colId), typed) : typed;
  if (this.numberDraftRejected(colId, rawValue)) {
    this.cancelEdit();
    return true;
  }
  const err = this.runValidator(colId, this.coerceCellValue(colId, rawValue), this.editingRowOriginal());
  if (err !== true) {
    this.setInvalid(err);
    this.focusEditorWhenReady(this._editingRow.value, this._editingCol.value);
    return false;
  }
  this.setInvalid('');
  const focusRow = this._editingRow.value;
  const focusCol = this._editingCol.value;
  const rowOriginal = this.editingRowOriginal();
  const rowId = this.editingRowId();
  // Same teardown guards as commitEdit: the unmount blur of the editor must not commit again.
  this.editTransition = true;
  this.committedThisSession = true;
  const result = this.fillActiveColumn(rawValue);
  this.endEdit();
  this.editTransition = false;
  // Keep the range when focus comes back to the active cell (the selection stays put after a
  // fill, as in a spreadsheet). Coordinate-matched, like a Shift+Click: if focus lands anywhere
  // else first (the user clicks another cell, or the focus return gives up), that focusin
  // clears the range as usual instead of inheriting a stale "keep" flag.
  this.rangeClickPending = {
    isHeader: false,
    r: focusRow,
    c: focusCol
  };
  if (result && result.changed > 0) {
    // A write can re-sort or re-filter the rows (holdView off), so follow the active cell's
    // RECORD rather than its old index — the same B23 path commitEdit uses. A re-order also
    // clears the range, so the coordinate match above only keeps it when nothing moved.
    this.pendingEditFollow = {
      rowOriginal,
      rowId,
      col: focusCol
    };
  } else {
    this.focusCellWhenReady(focusRow, focusCol);
  }
  return true;
};

  // toggleActiveBooleanCell (design doc 2026-07-05, Change 1): the spreadsheet-standard
  // single-keystroke boolean toggle. Flips the ACTIVE cell's value and commits it through the
  // EXACT SAME write funnel commitEdit uses (replaceRowValue → writeData → single $emit) but
  // WITHOUT opening an editor — there is no editingRow/editingCol involvement at all, so this
  // operates entirely off $data.activeRow/activeColIndex. Gated in onGridKeyDown to
  // editor:'checkbox' columns only (Space/Enter/F2), full-row edit mode is unaffected (the
  // editingRowIndex early return in onGridKeyDown already excludes it).
  toggleActiveBooleanCell = () => {
  // C1 (quick 260906-cvo) — Layer 4: the only write funnel bypassing both beginEdit/
  // commitEdit and applyGridToRange. Reachable today only through the Layer-1-gated
  // checkbox branch, so this line is redundant AT HEAD — it earns its place by making "no
  // write ever targets a group row" a property of the write funnels themselves.
  if (this.rowIndexIsGrouped(this._activeRow.value)) return;
  const rowList = this._rows.value || [];
  const row = rowList[this._activeRow.value];
  if (!row) return;
  // Debug 260926-dtl-edit-guard: defense-in-depth, matching the redundant rowIndexIsGrouped
  // check just above (Layer 4 is reachable ONLY through the Layer-1-gated checkbox branch in
  // onGridKeyDown, whose isActiveCellEditable() already excludes a placeholder row — this makes
  // "no write ever targets a placeholder row" a property of the write funnel itself, not just of
  // its one caller).
  if (this.rowIsLazyPlaceholder(row)) return;
  // Audit C-01: a getSubRows child row has no top-level record to write (no toggle, no emit).
  if (this.rowIndexIsUnlocatable(this._activeRow.value)) return;
  const colId = this.columnIdAt(this._activeRow.value, this._activeColIndex.value);
  if (colId == null || !this.columnEditable(colId)) return;
  const rowOriginal = row.original;
  const rowId = row.id;
  const oldValue = this.cellValueAt(this._activeRow.value, this._activeColIndex.value);
  const newValue = !oldValue;
  // With a range selected, set every selected cell in this column to the active cell's new
  // value (one value for all, not a per-cell flip) through the paste/fill funnel: invalid cells
  // skipped, one undo step, one cell-edit-commit per changed cell, "N of M cells updated".
  if (this.rangeSize() > 1) {
    this.setInvalid('');
    this.fillActiveColumn(newValue);
    return;
  }
  // D-01: same discipline as commitEdit — a rejecting validator blocks the toggle. There is
  // no editor to keep open here, so the toggle simply does not apply (no model write).
  const err = this.runValidator(colId, newValue, rowOriginal);
  if (err !== true) {
    this.setInvalid(err);
    return;
  }
  this.setInvalid('');
  const def = this.defFor(colId);
  const field = def && def.accessorKey != null ? def.accessorKey : colId;
  const srcIndex = this.sourceIndexOfRow(this._activeRow.value);
  // Sync idempotency latch: this toggle is a commit-equivalent (mirrors commitEdit's D-07
  // single-emit discipline) — flip it too so a stray re-entry after this toggle no-ops.
  this.committedThisSession = true;
  this.writeData(replaceRowValue(this.currentData(), srcIndex, field, newValue));
  // Exactly one emit per toggle, from this single call site (writeData does NOT emit) —
  // mirrors commitEdit's D-07 single-emit discipline.
  this.dispatchEvent(new CustomEvent<DataTableCellEditCommitPayload>("cell-edit-commit", {
    detail: {
      rowId,
      columnId: colId,
      oldValue,
      newValue
    },
    bubbles: false,
    composed: false
  }));
  // Follow the toggled row's focus through a boolean sort/filter relocation AND a
  // fine-grained keyed-row replace (Solid) — the SAME recovery commitEdit relies on; even
  // with no editor to unmount, writeData's re-render can still drop focus.
  this.pendingEditFollow = {
    rowOriginal,
    rowId,
    col: this._activeColIndex.value
  };
};

  // cancelEdit: discard the draft (D-05 — revert to the pre-edit value, no model write) and
  // return focus to the owning cell.
  // skipFocusReturn: the host's click-away check (scheduleEditorCheck) cancels an editor the user
  // already clicked away from — focus belongs to the click destination, not the cancelled cell.
  // 'ifLost' (commitEdit too): return focus only if it ends up lost to the page (focusCellWhenReady).
  cancelEdit = (skipFocusReturn: boolean | 'ifLost' = false) => {
  if (this._editingRow.value < 0) return;
  // CR-01: capture from the EDITING pair (authoritative), NOT the active-cell indices — a
  // Tab-advance writes activeRow/activeColIndex to the NEXT cell BEFORE opening its editor, so
  // an Escape on the just-opened editor would otherwise return focus to the Tab-target cell
  // instead of the cell being cancelled. commitEdit already snapshots editingRow/editingCol.
  const focusRow = this._editingRow.value;
  const focusCol = this._editingCol.value;
  this.editTransition = true;
  this.endEdit();
  this.editTransition = false;
  if (skipFocusReturn !== true) this.focusCellWhenReady(focusRow, focusCol, skipFocusReturn === 'ifLost');
};

  // The editable [columnId, field] pairs for a body row at the given visible-model index,
  // in visible-cell order. field is the column's accessorKey (the row-object key to write).
  editableColumnsForRow = (rowIndex: any) => {
  const rowList = this._rows.value || [];
  const row = rowList[rowIndex];
  if (!row) return [];
  const cells = this.visibleCellsFor(row);
  const out = [];
  for (let c = 0; c < cells.length; c++) {
    const cell = cells[c];
    const colId = cell && cell.column ? cell.column.id : null;
    if (colId == null || !this.columnEditable(colId)) continue;
    const d = this.defFor(colId);
    const field = d ? d.accessorKey != null ? d.accessorKey : colId : colId;
    // colIndex = the VISIBLE-cell index (the data-col-index the editor cell renders under).
    // Carried so the row-mode Tab containment (B21) + the validation-failure focus (B22)
    // can address a SPECIFIC editor by column, not just the first [data-editing-cell].
    out.push({
      colId,
      field,
      colIndex: c
    });
  }
  return out;
};

  // B21/B22: focus the row-mode editor at a given VISIBLE col index. In full-row edit every
  // editable cell is already mounted as an editor, so this resolves the cell off gridRoot and
  // focuses its [data-editing-cell][data-builtin-editor] control. Bounded rAF-poll (mirrors
  // focusEditorWhenReady) so a React re-render that recreates the input across the focus call
  // still lands it. select-all on text/number editors (a no-op try/catch on select/checkbox).
  // D-01/D-02 (88-07): the old columnIdAt + presence-check early-return gate is DELETED — the
  // host-owned data-builtin-editor marker replaces it. If the resolved cell already holds an
  // editor carrying ONLY the base data-editing-cell marker (no builtin marker), that's a
  // consumer drop-in — bail immediately, it owns its own focus (EditorText's own $onMount +
  // reactive `autofocus`, which the caller already flips via $data.editFocusColId). This
  // two-step resolve (resolveCellEl THEN a scoped query within that one cell) was ALREADY
  // column-scoped and correct — it is the shape focusEditorWhenReady's D-02 rework adopts.
  focusRowEditorAt = (rowIndex: any, colIndex: any) => {
  if (!this.gridRoot) return;
  let attempts = 0;
  const tryFocus = () => {
    const cellEl = this.resolveCellEl(String(rowIndex), colIndex);
    const ed = cellEl && cellEl.querySelector ? cellEl.querySelector('[data-editing-cell][data-builtin-editor]') : null;
    if (ed) {
      ed.focus();
      if (ed.select) {
        try {
          ed.select();
        } catch (e: any) {}
      }
      return;
    }
    // No marked built-in editor yet in this cell: a drop-in mounted there owns its own
    // focus — bail immediately (D-02) rather than burning the retry ceiling on DOM the
    // host does not own. No editor at all yet just means "keep polling."
    const any = cellEl && cellEl.querySelector ? cellEl.querySelector('[data-editing-cell]') : null;
    if (any) return;
    attempts = attempts + 1;
    if (attempts >= 30) return;
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 16);
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 0);
};

  // beginRowEdit(row): enter full-row edit on a body row (req-6). Seeds rowDraft from each
  // editable column's CURRENT value (so an immediate save is a no-op), clears any single-cell
  // edit (mutual exclusivity), and focuses the first editable cell's editor (the bounded
  // rAF-poll resolves the first [data-editing-cell] off gridRoot — same mechanism as
  // focusEditorWhenReady). Accepts the row OBJECT (the template/Shift+F2 path) — index-resolved
  // internally via rowIndexOf so it stays in the editingRow/activeRow index space.
  beginRowEdit = (row: any) => {
  const rowIndex = this.rowIndexOf(row);
  if (rowIndex < 0) return;
  // C1 (quick 260906-cvo) — Layer 5: a second, independent editing-state funnel that takes a
  // row OBJECT from its caller. Reachable today only via Shift+F2 (Layer 1), so also
  // redundant at HEAD; kept for the same reason as Layer 4 — it is a mutation entry point,
  // and the natural call site for a future #rowActions "Edit" drop-in button.
  if (this.rowIndexIsGrouped(rowIndex)) return;
  // Debug 260926-dtl-edit-guard: a LAZY PLACEHOLDER row (a row not loaded yet, virtual+manual+
  // rowCount) has nothing to edit — beginEdit (editCellLifecycle.rzts) already carries this
  // guard for single-cell entry; this full-row twin was missing it, so the public editRow()
  // verb (and, redundantly with isActiveCellEditable's own placeholder check, Shift+F2) could
  // seed a row editor from a placeholder's undefined fields and commit through the same
  // sourceIndexOfRow fallback bug applyGridToRange's placeholder skip closes.
  if (this.rowIsLazyPlaceholder((this._rows.value || [])[rowIndex])) return;
  // Audit C-01: a getSubRows child row's record is not in the top-level data array, so a row
  // edit could only write a DIFFERENT record — never open the row editor on it.
  if (this.rowIndexIsUnlocatable(rowIndex)) return;
  const editable = this.editableColumnsForRow(rowIndex);
  if (editable.length === 0) return;
  // A new edit session starts — reset the sync idempotency latch (see editCellLifecycle.rzts).
  this.committedThisSession = false;
  this.editSession = this.editSession + 1;
  this.editOpenSession = this.editOpenSession + 1;
  // A pointerdown outside the grid BEFORE this row edit opened (the toolbar button that called
  // editRow) is not a click-away from it — see the same reset in beginEdit (C-12).
  this.outsidePointerDown = false;
  // Clear any single-cell editor first (mutual exclusivity).
  this._editingRow.value = -1;
  this._editingCol.value = -1;
  this._draftValue.value = null;
  this.setInvalid('');
  // Seed each editable cell's draft from its current value.
  const draft = {};
  const rowList = this._rows.value || [];
  const r = rowList[rowIndex];
  const orig = r ? r.original : null;
  for (let i = 0; i < editable.length; i++) {
    const ec = editable[i];
    draft[ec.colId] = orig ? getDeep(orig, ec.field) : null;
  }
  this._rowDraft.value = draft;
  this.rowDraftSync = draft;
  this.takeEditSnapshot('row', rowIndex, null);
  this._editingRowIndex.value = rowIndex;
  this._activeInControl.value = true;
  this._editVer.value = this._editVer.value + 1;
  // Editor-owns-focus contract (quick 260711-i5m): the row's FIRST editable column is the
  // initial focus target — editorAutofocusFor derives the reactive `autofocus` #editor scope
  // prop from it (a built-in column is also host-focused below via focusEditorWhenReady; a
  // drop-in column self-focuses via its own $onMount, gated off the host reach-in via D-01's
  // marker). editable[0].colIndex is THIS call's own already-resolved value (D-02) — passed
  // through directly, never re-read off $data.editFocusColId inside the poll.
  this._editFocusColId.value = editable[0].colId;
  this.focusEditorWhenReady(rowIndex, editable[0].colIndex);
};

  // commitRow(): validate EVERY edited column (D-01 — keep the row open if ANY fails: set
  // invalid + announce, NEVER write the model); on all-valid build ONE fresh array replacing
  // the single row object with all rowDraft values applied at once, call writeData ONCE, then
  // emit ONE row-edit-commit from THIS single call site, clear the row state, return focus.
  // Returns true on a written commit, false when a validation failure kept the row open.
  commitRow = () => {
  if (this._editingRowIndex.value == null) return false;
  const rowIndex = this._editingRowIndex.value;
  const editable = this.editableColumnsForRow(rowIndex);
  if (editable.length === 0) {
    this.endRowEdit();
    return false;
  }
  const rowList = this._rows.value || [];
  const r = rowList[rowIndex];
  const rowOriginal = r ? r.original : null;
  const rowId = r ? r.id : null;
  // C-05: the SYNC mirror, not `$data.rowDraft` — see rowDraftSync in DataTable.rozie.
  const draft = this.rowDraftSync || {};
  // Validate every edited column FIRST (D-01: a single failure blocks the whole row commit).
  // B3 (Rule 1): coerce each draft by the column's editor type BEFORE validation + write — a
  // 'number' editor must commit a real Number/null, never the raw editor STRING (the single-cell
  // commitEdit already coerces via coerceCellValue; the row path silently committed strings →
  // a number column ended up holding '99'). Coerce once here so the validator and the model both
  // see the typed value, identical to the single-cell funnel.
  for (let i = 0; i < editable.length; i++) {
    const ec = editable[i];
    // X-7/C-03: a number draft that is not a number keeps the field's value (see below).
    if (this.numberDraftRejected(ec.colId, draft[ec.colId])) continue;
    const err = this.runValidator(ec.colId, this.editorCommitValue(ec.colId, draft[ec.colId], rowOriginal ? getDeep(rowOriginal, ec.field) : null, true), rowOriginal);
    if (err !== true) {
      this.setInvalid(err);
      // Editor-owns-focus contract (quick 260711-i5m): the OFFENDING column becomes the new
      // reactive focus target BEFORE the host-focus call below — a #editor drop-in already
      // mounted (full-row edit opens every editable cell at once) picks this up via its own
      // lazy $watch on the `autofocus` scope prop flipping false→true. Bump editVer so the
      // coarse-render targets (React/Vue/Angular/Svelte) re-derive the slot binding (Solid's
      // fine-grained accessor re-runs without the bump, but the bump keeps all 6 in lockstep).
      this._editFocusColId.value = ec.colId;
      this._editVer.value = this._editVer.value + 1;
      // B22: focus the OFFENDING column's editor (the one whose validator rejected), NOT
      // unconditionally the first editor (focusEditorWhenReady resolves the first
      // [data-editing-cell] in DOM order). ec.colIndex is the offending cell's visible col.
      // Gated (Task 3) so a #editor drop-in self-focuses instead of a host DOM reach-in.
      this.focusRowEditorAt(rowIndex, ec.colIndex);
      return false;
    }
  }
  this.setInvalid('');
  // Build the changes payload (only the columns whose value actually changed) + the field→
  // value map for the single row-object replace.
  const changes = [];
  const fieldValues = {};
  for (let i = 0; i < editable.length; i++) {
    const ec = editable[i];
    // B3 (Rule 1): commit the TYPE-COERCED value (number editor → Number/null), not the raw draft
    // string — matches the single-cell commitEdit funnel so a row column never holds a stray string.
    const oldValue = rowOriginal ? getDeep(rowOriginal, ec.field) : null;
    // X-7/C-03: a number draft that is not a number ('-', '1e') leaves that field unchanged.
    // C-08 / G-12 / C-11: editorCommitValue — an untouched field keeps its stored value as is,
    // and a select commits the option it shows as that option's own value.
    const committed = this.numberDraftRejected(ec.colId, draft[ec.colId]) ? oldValue : this.editorCommitValue(ec.colId, draft[ec.colId], oldValue, true);
    // A5: a drop-in's untouched null over a stored undefined is no change (sameAsStored).
    const newValue = this.sameAsStored(ec.colId, committed, oldValue) ? oldValue : committed;
    fieldValues[ec.field] = newValue;
    if (oldValue !== newValue) changes.push({
      columnId: ec.colId,
      oldValue,
      newValue
    });
  }
  // Snapshot the active cell to return focus to (the whole row is in edit, so the active-cell
  // row/column is the roving focus target), BEFORE endRowEdit clears editing state.
  const focusRow = this._activeRow.value;
  const focusCol = this._activeColIndex.value;
  // #5: a no-op row commit (NO column's value actually changed — a bare Enter/save/outside-click
  // that edited nothing) must do NO model write, NO history record, NO row-edit-commit event:
  // writeData → recordSnapshot UNCONDITIONALLY clears the redo stack and mints a fresh row
  // identity, so an unconditional write on a no-op destroys redo + spuriously re-renders + emits
  // a no-op row-edit-commit. Gate the write/emit on `changes.length`; ALWAYS close the editor.
  const changed = changes.length > 0;
  this.editTransition = true;
  // Audit C-01 defense-in-depth: no write (and no row-edit-commit) for a row whose record is
  // not in the top-level data array — beginRowEdit already refuses to open its editor.
  const srcIndex = changed ? this.sourceIndexOfRow(rowIndex) : -1;
  const wrote = changed && srcIndex >= 0;
  if (wrote) {
    // ONE fresh-array replace of the SINGLE row object with all field values applied at once.
    const next = replaceRowValues(this.currentData(), srcIndex, fieldValues);
    this.writeData(next);
    // EXACTLY ONE emit per row commit, from THIS single call site (React multi-emit dedup, D-07).
    this.dispatchEvent(new CustomEvent<DataTableRowEditCommitPayload>("row-edit-commit", {
      detail: {
        rowId,
        changes
      },
      bubbles: false,
      composed: false
    }));
  }
  this.endRowEdit();
  this.editTransition = false;
  if (wrote) {
    // WR-01/B23 (review): a FULL-ROW commit can RELOCATE its row under an active sort/filter, exactly
    // like the single-cell commitEdit. Do NOT focus the FIXED old index — focusCellWhenReady(rowIndex,
    // col) would land on whatever DIFFERENT row now occupies the old index (or drop to <body>) AND leave
    // $data.activeRow stale, so the @focusin sync writes the WRONG activeRow (IN-02 — roving model +
    // DOM focus incoherent on the next keystroke). Instead record a pending follow-request the
    // refreshRowModel pass consumes AFTER the row model re-derives: it resolves the committed row's NEW
    // display index by IDENTITY (rowId FIRST — stable across a re-sort; rowOriginal as fallback, since
    // the fresh-spread replace changes the row object) and re-seats focus on THAT cell via the DOM-only
    // poll (React-stale-safe). With no sort/filter the row keeps its index → byte-behaviorally identical.
    this.pendingEditFollow = {
      rowOriginal,
      rowId,
      col: focusCol
    };
  } else {
    // #5 no-op path: nothing was written, so refreshRowModel never runs and would never consume a
    // pendingEditFollow — focus would drop to <body>. Return focus DIRECTLY. The row does NOT
    // relocate (no write), so the B23 relocation hazard does not apply: (focusRow, focusCol) is safe.
    this.focusCellWhenReady(focusRow, focusCol);
  }
  return true;
};

  // cancelRow(): revert the whole row as a unit (D-06 — drop every draft, NO model write) and
  // return focus to the active cell.
  cancelRow = () => {
  if (this._editingRowIndex.value == null) return;
  const focusRow = this._activeRow.value;
  const focusCol = this._activeColIndex.value;
  this.editTransition = true;
  this.endRowEdit();
  this.editTransition = false;
  this.focusCellWhenReady(focusRow, focusCol);
};

  // C-09: a row an editor can never open on — a group header, a lazy placeholder, a getSubRows child
  // (beginEdit declines all three). Tab skips over them instead of landing on one, which opened
  // nothing and dropped focus to <body>.
  rowTakesNoEditor = (rowIndex: any) => this.rowIndexIsGrouped(rowIndex) || this.rowIsLazyPlaceholder((this._rows.value || [])[rowIndex]) || this.rowIndexIsUnlocatable(rowIndex);

  // Compute the next editable cell for Tab-advance (req-3, RESEARCH Open-Q3 deterministic
  // rule): skip non-editable columns within the row; wrap to the NEXT row's first editable
  // cell at the row's end; stop (return null) at grid end. Pure index math over the visible
  // model. Returns { row, col } or null.
  nextEditableCell = (fromRow: any, fromCol: any) => {
  const rowList = this._rows.value || [];
  const rowCount = rowList.length;
  if (rowCount === 0) return null;
  let r = fromRow;
  let c = fromCol + 1;
  while (r < rowCount) {
    const row = rowList[r];
    const cells = row && !this.rowTakesNoEditor(r) ? this.visibleCellsFor(row) : [];
    while (c < cells.length) {
      const cell = cells[c];
      const cid = cell && cell.column ? cell.column.id : null;
      if (cid != null && this.columnEditable(cid)) return {
        row: r,
        col: c
      };
      c = c + 1;
    }
    r = r + 1;
    c = 0;
  }
  return null;
};

  // B4: the mirror of nextEditableCell — the PREVIOUS editable cell for a Shift+Tab
  // backward move. Skips non-editable columns leftward within the row; wraps to the END
  // of the prior row; stops (returns null) at grid start. Pure index math over the visible
  // model. Returns { row, col } or null.
  prevEditableCell = (fromRow: any, fromCol: any) => {
  const rowList = this._rows.value || [];
  const rowCount = rowList.length;
  if (rowCount === 0) return null;
  let r = fromRow;
  let c = fromCol - 1;
  while (r >= 0) {
    const row = rowList[r];
    const cells = row && !this.rowTakesNoEditor(r) ? this.visibleCellsFor(row) : [];
    while (c >= 0) {
      const cell = cells[c];
      const cid = cell && cell.column ? cell.column.id : null;
      if (cid != null && this.columnEditable(cid)) return {
        row: r,
        col: c
      };
      c = c - 1;
    }
    r = r - 1;
    if (r >= 0) {
      const prow = rowList[r];
      const pcells = prow ? this.visibleCellsFor(prow) : [];
      c = pcells.length - 1;
    }
  }
  return null;
};

  // Transient guard: true while an editor commit/cancel/Tab-advance is tearing the current
  // editor down. The unmounting editor fires a `blur` as it leaves the DOM — without this
  // guard onEditorBlur would re-enter commitEdit on the (already-resolved or newly-opened)
  // cell, double-counting cell-edit-commit. A top-level `let` (React hoists to useRef).
  editTransition = false;

  // B23: a pending "follow the committed row's focus" request, set by commitEdit (a single-cell
  // commit that may relocate the row under an active sort/filter) and consumed ONCE by the next
  // refreshRowModel pass — which runs with the FRESH re-derived row model, so it can resolve the
  // committed row's NEW display index (React-stale-safe) and re-seat focus there. Shape:
  // { rowOriginal, rowId, col } or null. A top-level `let` (React hoists to useRef → persists).
  pendingEditFollow: any = null;

  // 1.0 surface freeze §1 + G-01: a focusCell / editCell / editRow request for a row on ANOTHER
  // page, parked while the page switch lands. Set by openEditorAtAbs (editorBindings.rzts) and, under
  // `manual`, by focusCell; consumed ONCE by consumePendingAbsTarget from the rowModelVer watch
  // (fresh page slice on every target). Under `manual` it lands only on the next fed-`data`
  // identity change while pageIndex is the target page (the server's rows have arrived); fed data
  // for another page drops it. Cleared ONLY by a user/consumer intent (clearPendingAbsTarget: a
  // newer focus/edit verb, clearActiveCell, cancelEditing, a grid keydown or mousedown, a pager page
  // change) — never by an internal focus re-seat during the page switch. Shape:
  // { absRow, col, action: 'focus' | 'editCell' | 'editRow' } or null. pendingAbsFed is the fed
  // `data` reference when it was parked. Top-level `let`s (React hoists to useRef).
  pendingAbsTarget: any = null;

  pendingAbsFed: any = null;

  // Sync idempotency latch for a cell commit (drop-in double cell-edit-commit fix, 260705):
  // commitEdit's `$data.editingRow < 0` re-entry guard is ASYNC-STALE on React — a deferred
  // drop-in editor's unmount-blur (onBlur → $props.commit → commitEdit) fires AFTER commitEdit
  // has already returned (editTransition is a SYNC latch, cleared before the async blur), while
  // `$data.editingRow` in that stale closure still reads the OLD (pre-endEdit) value, so the
  // second commit slips through and re-emits `cell-edit-commit`. A top-level `let` is written/read
  // synchronously by plain assignment (unaffected by React's setState batching — that's the point)
  // so it stays correct across the async window editTransition/editingRow cannot cover. Set true on
  // a SUCCESSFUL commitEdit/toggleActiveBooleanCell; reset to false wherever a NEW edit session
  // begins (beginEdit/beginRowEdit/editCell) so the next legitimate commit fires exactly once.
  // A top-level `let` (React hoists to useRef → persists).
  committedThisSession = false;

  // rowDraftSync (quick 260922-mkb, C-05): a SYNCHRONOUS mirror of `$data.rowDraft`, written at
  // every rowDraft write and read by commitRow. A custom #editor drop-in stages its value with
  // `commit(v)` → setRowDraft in the SAME keydown that then commits the row (the host's drop-in
  // wrapper runs in the bubble phase right after the drop-in's own Enter handler). On React
  // `$data.rowDraft` is a `useState` read, so commitRow in that same tick saw the pre-write draft,
  // found no change and wrote nothing. The built-in editors never hit this only because they stage
  // on every `input` event, long before Enter. Same top-level-`let` technique as
  // committedThisSession above; on the five synchronous targets it always equals $data.rowDraft.
  rowDraftSync: Record<string, any> = {};

  // dropinTabFlush (quick 260922-mkb, C-10): non-null only for the duration of the drop-in
  // wrapper's Tab flush (see onEditorDropinKeyDown). While set, a drop-in's `commit(v)` records
  // that it ran and whether it committed, and commits WITHOUT the focus return (the Tab handler
  // moves focus on to the next editor itself).
  dropinTabFlush: {
  called: boolean;
  committed: boolean;
} | null = null;

  // rangeCommitIntent: set by the drop-in wrapper's CAPTURE-phase keydown when Ctrl/Cmd+Enter is
  // pressed while a range is selected, so the slot editor's own commit — which runs during that
  // same keypress — goes to the whole range. Cleared by the bubble-phase handler and by a
  // setTimeout(0), so an editor that does not commit during the keypress falls back to one cell.
  rangeCommitIntent = false;

  // ── Host ↔ editor channel (C-02, G-09, G-10, G-13; spec "Calls" §1) ───────────────────────
  // editSession: bumped whenever an editor opens or closes (beginEdit / beginRowEdit / endEdit /
  // endRowEdit), so a check scheduled while one editor was open can tell, a frame later, whether
  // that SAME editor is still open. editRejectedSession: the session whose commit a validator last
  // rejected and is still showing that error (setInvalid keeps it in step). editorCheckSession: the
  // session that already has a check queued (one per session).
  // Top-level `let`s — read and written synchronously, so they are fresh on React too, where an
  // rAF callback's `$data` reads are those of the render that scheduled it.
  editSession = 0;

  // editOpenSession: bumped only when an editor OPENS (beginEdit / beginRowEdit). A focus-return poll
  // armed when an editor closed stands down once it changes: the new editor owns focus. (editSession
  // cannot serve: a redundant close on React bumps it too, and the poll must still run then.)
  editOpenSession = 0;

  // The focus-return watch armed by focusCellWhenReady(…, onlyIfLost) while a live element outside
  // the grid (a custom editor's own popup, say) holds focus: its cleanup function, or null. Plain
  // top-level lets (React hoists them to refs) so a later call, a new edit session or the unmount
  // can stop it.
  focusWatchStop: any = null;

  focusWatchGen = 0;

  editRejectedSession = -1;

  editorCheckSession = -1;

  // OD-2: the edit session in which the user pressed ANOTHER cell of this grid (onGridMouseDown).
  // A single-cell custom #editor is cancelled by the click-away check only then.
  cellPressSession = -1;

  // The edit session commitEditing() flushed. The verb is not a user press or focus move, so OD-2
  // does not keep the editor open: the click-away check cancels a custom #editor that did not
  // commit, and returns focus to its cell (the main behaviour).
  verbFlushSession = -1;

  // G-14 / C-13: what the open edit was opened on — { kind: 'cell' | 'row', colId, srcIndex,
  // record, length } (takeEditSnapshot, editCellLifecycle.rzts). Null when nothing is open.
  editSnapshot: any = null;

  // Type-ahead for a type-to-edit editor that is still opening: { session, text, terminal, after }.
  // The first printable key opens the editor, but focus only reaches it a frame or more later;
  // keys landing on the grid cell meanwhile are appended to `text` (the draft), and an
  // Enter/Tab/Escape among them is kept as `terminal` and replayed on the editor once it holds
  // focus (armTypeAhead / typeAheadKey / flushTypeAheadWhenReady, editCellLifecycle.rzts).
  // Null when no editor is opening. A top-level `let`, so it is fresh on React too.
  typeAhead: any = null;

  // 0.11.0: the edit session whose type-ahead Escape is being replayed on a custom editor. The drop-in
  // wrapper (onEditorDropinKeyDown) cancels that session's edit if the editor itself did not.
  typeAheadEscapeSession = -1;

  // ── Per-cell editor draft source (req-6) ──────────────────────────────────────────────
  // In single-cell mode every editor binds the shared $data.draftValue. In full-row mode
  // (editingRowIndex != null) each editable cell owns its OWN draft keyed by columnId in
  // rowDraft — so the four editors open simultaneously never clobber one shared value. These
  // helpers let the ONE editor template branch serve BOTH modes (no per-mode template fork):
  // the template binds editorValueFor(colId)/editorCheckedFor(colId) and writes via
  // onCellEditorInput(colId, evt)/onCellEditorCheckbox(colId, evt).
  inRowEdit = () => this._editingRowIndex.value != null;

  // ── Host ↔ editor channel (C-02, G-02, G-06, G-09, G-10, G-11, G-13; spec "Calls" §1) ─────────
  // A private channel between the host and the editors in the #editor slot. The shipped drop-ins
  // commit on blur, so the host's lever is focus: on a click-away and on commitEditing() it blurs
  // the focused element inside the open editor cell. One frame later, if that same editor is still
  // open, nothing committed it — a consumer-written #editor that does not commit on blur — and the
  // host cancels it (the typed text is discarded, the keymap works again). A full-row edit commits
  // the row instead, as a click-away from a built-in row editor does. An editor showing a
  // validation error (G-09) is not cancelled: focus goes back into it.
  // IME guard (C-17 / B-09c): a keydown that is part of a composition (the Enter that confirms a
  // candidate, an arrow that moves through candidates) belongs to the IME, not to the grid.
  // React hands handlers its synthetic event, which has no isComposing: read the native one.
  isComposingKey = (e: any) => !!e && (e.isComposing === true || !!e.nativeEvent && e.nativeEvent.isComposing === true || e.keyCode === 229);

  // The grid cell `el` sits in, when that cell belongs to THIS table and is part of the open editor
  // (the single editing cell, or an editable cell of the row in full-row edit). Null otherwise.
  openEditorCellOf = (el: any) => {
  if (!this.gridRoot || !el || !el.closest) return null;
  const cell = el.closest('[data-grid-cell]');
  if (!cell || !this.gridRoot.contains(cell) || cell.closest('.rozie-data-table') !== this.gridRoot) return null;
  const rowAttr = cell.getAttribute('data-row');
  const colAttr = cell.getAttribute('data-col-index');
  if (rowAttr == null || colAttr == null || rowAttr === '__header') return null;
  const row = parseInt(rowAttr, 10);
  const col = parseInt(colAttr, 10);
  if (!Number.isFinite(row) || !Number.isFinite(col)) return null;
  return this.isEditing(row, col) ? cell : null;
};

  // Did this pointer event land inside the open editor? Walks the composed path, so on Lit a click
  // inside a drop-in's own shadow root still resolves to the cell that holds it (G-06, G-11).
  eventInOpenEditor = (e: any) => {
  if (!e || !this.gridRoot) return false;
  if (this._editingRow.value < 0 && this._editingRowIndex.value == null) return false;
  const path = typeof e.composedPath === 'function' ? e.composedPath() : null;
  if (path && path.length) {
    for (let i = 0; i < path.length; i++) {
      const n = path[i];
      if (n === this.gridRoot) return false;
      if (n && n.hasAttribute && n.hasAttribute('data-grid-cell')) {
        if (n.closest && n.closest('.rozie-data-table') !== this.gridRoot) continue;
        return !!this.openEditorCellOf(n);
      }
    }
    return false;
  }
  return !!this.openEditorCellOf(e.target);
};

  // OD-2: does a pointer event land on a cell of THIS grid (not a nested table's)?
  eventOnGridCell = (e: any) => {
  if (!e || !this.gridRoot) return false;
  const path = typeof e.composedPath === 'function' ? e.composedPath() : null;
  const nodes = path && path.length ? path : [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n === this.gridRoot) return false;
    if (n && n.hasAttribute && n.hasAttribute('data-grid-cell')) return !n.closest || n.closest('.rozie-data-table') === this.gridRoot;
  }
  const t = e.target;
  const cell = t && t.closest ? t.closest('[data-grid-cell]') : null;
  return !!cell && cell.closest('.rozie-data-table') === this.gridRoot;
};

  // The focused element inside the open editor (through open shadow roots), or null.
  focusedInOpenEditor = () => {
  const root = this.gridRoot && this.gridRoot.getRootNode ? this.gridRoot.getRootNode() : null;
  const ae = root && root.activeElement ? root.activeElement : null;
  if (!ae || !this.openEditorCellOf(ae)) return null;
  let deep = ae;
  while (deep && deep.shadowRoot && deep.shadowRoot.activeElement) deep = deep.shadowRoot.activeElement;
  return deep;
};

  // Full-row edit: is focus on any cell of the editing row (a non-editable cell included)?
  focusInEditingRow = () => {
  if (!this.inRowEdit() || !this.gridRoot) return false;
  const root = this.gridRoot.getRootNode ? this.gridRoot.getRootNode() : null;
  const ae = root && root.activeElement ? root.activeElement : null;
  const cell = ae && ae.closest ? ae.closest('[data-grid-cell]') : null;
  return !!cell && this.gridRoot.contains(cell) && cell.getAttribute('data-row') === String(this._editingRowIndex.value);
};

  // G-09: give a rejected editor its focus back — the first focusable inside the editor cell,
  // through a drop-in's own shadow root.
  refocusOpenEditor = () => {
  const cell = this.resolveEditFocusCellEl(this._editingRow.value, this._editingCol.value);
  const el = firstFocusableDeep(cell);
  if (el && el.focus) el.focus();
};

  // One frame after a click-away / flush: still the same editor session → nothing committed it.
  scheduleEditorCheck = () => {
  const session = this.editSession;
  if (this.editorCheckSession === session) return;
  this.editorCheckSession = session;
  const check = () => {
    if (this.editorCheckSession === session) this.editorCheckSession = -1;
    if (this.editSession !== session) return;
    // Focus came back into the editor (or, in a row edit, stayed in the editing row): not a
    // click-away after all.
    if (this.focusedInOpenEditor() || this.focusInEditingRow()) return;
    if (this.inRowEdit()) {
      this.commitRow();
      return;
    }
    if (this.editRejectedSession === session) {
      this.refocusOpenEditor();
      return;
    }
    // OD-2: a single-cell custom editor is cancelled only when the user pressed another cell of
    // this grid. Focus moving elsewhere — the editor's own portaled popup, a control outside the
    // grid — leaves it open; it still owns its commit.
    // commitEditing() (verbFlushSession) cancels too, and returns focus to the cell.
    const byVerb = this.verbFlushSession === session;
    if (this.cellPressSession !== session && !byVerb) return;
    this.cancelEdit(!byVerb);
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(check);else setTimeout(check, 16);
};

  // flushOpenEditor(reason): blur the focused element inside the open editor so a drop-in commits
  // (its blur-commit is the drop-in contract), then check one frame later. Only for the #editor slot
  // path: a built-in editor commits through its own blur handler (onEditorBlur) when focus moves,
  // and blurring it here would hand that handler a null relatedTarget it treats as "not a
  // click-away". reason: 'click-away' (a pointer press outside the open editor) or 'verb'
  // (commitEditing()).
  flushOpenEditor = (reason: any) => {
  if (this._editingRow.value < 0 && this._editingRowIndex.value == null) return;
  const focused = this.focusedInOpenEditor();
  const builtin = !!(focused && focused.hasAttribute && focused.hasAttribute('data-builtin-editor'));
  if (!this.inRowEdit() && this.editorTypeOf(this.editingColumnId()) !== 'custom') return;
  // commitEditing() keeps the focus return: a press outside whose mousedown was cancelled (the
  // button that called the verb) left outsidePointerDown set, and the drop-in's blur-commit would
  // otherwise skip the focus return and leave focus on <body>.
  if (reason === 'verb') {
    this.outsidePointerDown = false;
    this.verbFlushSession = this.editSession;
  }
  if (focused && !builtin && focused.blur) focused.blur();
  if (reason === 'verb' && this.inRowEdit()) return;
  this.scheduleEditorCheck();
};

  // @focusout on the #editor slot wrapper (template-bound, so fresh on React): focus left the
  // drop-in. A move within the editor cell, an unmount / recycle blur and a window blur (null
  // relatedTarget with no pointer press outside the grid) are not a click-away.
  onEditorDropinFocusOut = (e: any) => {
  if (!e || this.editTransition || this.dropinTabFlush) return;
  if (this._editingRow.value < 0 && this._editingRowIndex.value == null) return;
  const next = e.relatedTarget;
  if (next == null) {
    if (!this.outsidePointerDown) return;
  } else if (this.openEditorCellOf(next)) return;
  this.scheduleEditorCheck();
};

  editorValueFor = (colId: any) => this.inRowEdit() ? this._rowDraft.value ? this._rowDraft.value[colId] : null : this._draftValue.value;

  // Built-in 'date' editor: the native <input type="date"> only renders ISO YYYY-MM-DD, so coerce the
  // draft (a Date, ISO datetime, epoch number...) the same way the EditorDate drop-in does.
  editorDateValueFor = (colId: any) => toIsoDateString(this.editorValueFor(colId));

  // G-12: a built-in select shows the option its draft matches, else the first option — the one
  // the browser displays anyway — so the bound value and the committed value agree.
  selectEditorValueFor = (colId: any) => selectShownValue(this.editorOptionsOf(colId), this.editorValueFor(colId));

  editorCheckedFor = (colId: any) => !!(this.inRowEdit() ? this._rowDraft.value ? this._rowDraft.value[colId] : null : this._draftValue.value);

  // #editor custom-slot callbacks (req-2/6): the consumer's slot calls commit(value)/cancel().
  // In SINGLE-CELL mode commit(v) commits that cell (commitEdit override); in ROW mode commit(v)
  // only WRITES this column's draft (the row commits as a unit later — never per cell). cancel()
  // reverts the cell (single) or the whole row (row mode). Factory-bound per columnId so the
  // row-mode commit targets the right draft key.
  editorCommitFor = (colId: any) => (value: any, options: any) => {
  if (this.inRowEdit()) {
    this.setRowDraft(colId, value);
    return;
  }
  // C-19: a late commit from an editor of ANOTHER column (a drop-in's unmount-blur arriving after
  // the edit moved on) must not be written into the editor that is open now.
  if (this._editingRow.value >= 0 && this.editingColumnId() != null && this.editingColumnId() !== colId) return;
  // Range fill: an explicit `commit(v, { toRange: true })`, or any commit made during a
  // Ctrl/Cmd+Enter keypress (rangeCommitIntent), writes v to every selected cell in this column.
  const wantsRange = options != null && options.toRange === true || this.rangeCommitIntent;
  this.rangeCommitIntent = false;
  if (wantsRange && !this.dropinTabFlush && this.rangeSize() > 1) {
    this.commitEditToRange(value);
    return;
  }
  // C-10: during the drop-in wrapper's Tab flush, record the outcome and skip the focus
  // return — the Tab handler advances focus to the next editor itself.
  if (this.dropinTabFlush) {
    this.dropinTabFlush.called = true;
    // STICKY: only a successful commit may set the outcome. A re-entrant commit within the
    // same flush (any blur the write itself provokes) is latched to false by commitEdit and
    // must not clear it. Measured: before the Solid slot-fill fix this re-entry was real.
    if (this.commitEdit(value, true)) this.dropinTabFlush.committed = true;
    return;
  }
  // G-02: a drop-in committing because the user pressed outside the grid (its blur-commit) leaves
  // focus where the user put it — but only while it is really there. A custom editor that commits
  // from its own body-portaled popup was also "pressed outside", and once that popup is removed
  // focus falls to <body>: 'ifLost' returns it to the cell then (focusCellWhenReady).
  this.commitEdit(value, this.outsidePointerDown ? 'ifLost' : false);
};

  editorCancelFor = () => () => {
  if (this.inRowEdit()) {
    this.cancelRow();
    return;
  }
  this.cancelEdit(this.outsidePointerDown ? 'ifLost' : false);
};

  // Editor input handlers (the global-filter `evt.target.value` idiom — an untyped param
  // neutralizes to `any`, so reading .value/.checked typechecks ×6; an inline
  // `$data.x = $event.target.value` binding does NOT neutralize and breaks Lit/React JSX).
  // Column-aware: in row mode they write rowDraft[colId] (a FRESH object so Solid/Svelte/React
  // re-derive); single-cell they write the shared draftValue.
  onCellEditorInput = (colId: any, evt: any) => {
  const v = evt && evt.target ? evt.target.value : '';
  if (this.inRowEdit()) {
    this.setRowDraft(colId, v);
    return;
  }
  this._draftValue.value = v;
};

  onCellEditorCheckbox = (colId: any, evt: any) => {
  const v = !!(evt && evt.target && evt.target.checked);
  if (this.inRowEdit()) {
    this.setRowDraft(colId, v);
    return;
  }
  this._draftValue.value = v;
};

  // setRowDraft: write ONE key into a FRESH rowDraft object (whole-object replace — an
  // in-place mutation is silently dropped on React/Solid; the family immutable rule).
  setRowDraft = (colId: any, value: any) => {
  // C-05: build from the SYNC mirror, so two same-tick writes (and a same-tick commitRow) never
  // see a React-stale `$data.rowDraft`.
  const src = this.rowDraftSync || {};
  const next = {};
  for (const k in src) next[k] = src[k];
  next[colId] = value;
  this.rowDraftSync = next;
  this._rowDraft.value = next;
};

  // B21: contain a Tab WITHIN the editing row (editMode='row'). Resolve the editable cells'
  // visible col indices for the editing row, find the current editor's col (off the blurring
  // editor's owning [data-grid-cell]), then move to the next/prev editable col WITH WRAP so
  // focus never leaves the row. A no-op when no row is editing / the row has no editable cells.
  rowEditTab = (target: any, backward: any) => {
  const rowIndex = this._editingRowIndex.value;
  if (rowIndex == null) return;
  const editable = this.editableColumnsForRow(rowIndex);
  if (editable.length === 0) return;
  const cols = editable.map((ec: any) => ec.colIndex);
  const cell = target && target.closest ? target.closest('[data-grid-cell]') : null;
  const curAttr = cell ? cell.getAttribute('data-col-index') : null;
  const cur = curAttr != null ? parseInt(curAttr, 10) : -1;
  let pos = cols.indexOf(cur);
  if (pos < 0) pos = 0;
  const len = cols.length;
  const nextPos = backward ? (pos - 1 + len) % len : (pos + 1) % len;
  // Editor-owns-focus contract (quick 260711-i5m): the Tab target becomes the new reactive
  // focus target BEFORE the host-focus call below, so Tab onto an already-mounted #editor
  // drop-in (row mode) also refocuses it via its own lazy $watch.
  this._editFocusColId.value = editable[nextPos].colId;
  this._editVer.value = this._editVer.value + 1;
  this.focusRowEditorAt(rowIndex, cols[nextPos]);
};

  // OD-1 (row edit): Enter pressed IN a built-in select still showing the first option over a value
  // that is not among its options chooses that option — stage it as the select's draft before the
  // row commits. An untouched select elsewhere in the row keeps its stored value.
  stageShownSelectOption = (target: any) => {
  if (!target || target.tagName !== 'SELECT' || !target.closest) return;
  const cell = target.closest('[data-grid-cell]');
  const colIndex = cell ? parseInt(cell.getAttribute('data-col-index'), 10) : NaN;
  if (!Number.isFinite(colIndex) || this._editingRowIndex.value == null) return;
  const ec = this.editableColumnsForRow(this._editingRowIndex.value).find((c: any) => c.colIndex === colIndex);
  if (!ec || this.editorTypeOf(ec.colId) !== 'select') return;
  const opts = this.editorOptionsOf(ec.colId);
  const current = (this.rowDraftSync || {})[ec.colId];
  if (opts.length === 0 || matchOption(opts, current)) return;
  this.setRowDraft(ec.colId, selectCommitValue(opts, current));
};

  // onEditorKeyDown: the editor-LOCAL keymap (req-3). Enter → commit + stay (focus returns
  // to the cell); Tab → commit + advance to the next editable cell; Escape → cancel +
  // revert. preventDefault on handled keys so the grid keymap / native Tab don't double-act.
  onEditorKeyDown = (e: any) => {
  if (!e || this.isComposingKey(e)) return;
  const key = e.key;
  // Full-row mode (req-6): Enter from ANY cell editor commits the WHOLE row at once (ONE
  // model write + ONE row-edit-commit); Escape reverts the whole row. Tab moves between the
  // row's editors NATIVELY (no commit-per-cell) — let the browser advance focus, so we don't
  // preventDefault it here.
  if (this.inRowEdit()) {
    if (key === 'Enter') {
      e.preventDefault();
      this.stageShownSelectOption(e.target);
      this.commitRow();
    } else if (key === 'Escape') {
      e.preventDefault();
      this.cancelRow();
    }
    // B21: CONTAIN Tab within the editing row. Native Tab escapes the row at its first/last
    // editor (leaving editingRowIndex set so onGridKeyDown stays frozen → keyboard trap). Take
    // Tab over entirely and cycle between the row's editors WITH WRAP (forward off the last →
    // first; Shift+Tab off the first → last). Cross-target-safe (no reliance on the native DOM
    // tab order across a Lit shadow boundary).
    else if (key === 'Tab') {
      e.preventDefault();
      this.rowEditTab(e.target, e.shiftKey);
    }
    return;
  }
  if (key === 'Enter' && (e.ctrlKey || e.metaKey) && this.rangeSize() > 1) {
    // Ctrl/Cmd+Enter with a range selected: write the draft to every selected cell in this
    // column. Plain Enter (below) still commits the active cell only.
    e.preventDefault();
    this.commitEditToRange(undefined);
  } else if (key === 'Enter') {
    e.preventDefault();
    // OD-1: Enter is the explicit choice that writes a select's first option over an untouched
    // value that is not among its options.
    this.commitEdit(undefined, false, true);
  } else if (key === 'Tab') {
    e.preventDefault();
    // Resolve the advance target from the EDITING pair (the cell that is open), not the
    // active cell (they match here, but the editing pair is authoritative). B4: Shift+Tab
    // moves BACKWARD (prevEditableCell), a plain Tab FORWARD (nextEditableCell). Snapshot
    // the editing pair BEFORE commit (commitEdit resets it to -1).
    const fromRow = this._editingRow.value;
    const fromCol = this._editingCol.value;
    const target = e.shiftKey ? this.prevEditableCell(fromRow, fromCol) : this.nextEditableCell(fromRow, fromCol);
    // Part 3 (2026-11-06 design): the advance targets a RECORD, not an index. The commit below
    // can re-sort / re-filter the rows (a write under an active sort or filter on the edited
    // column), so capture the target row's id now — from table-core's live model, which agrees
    // with the rendered rows before the write — and resolve its index again after the commit.
    const targetRowId = target ? this.rowIdInModel(target.row) : null;
    // skipFocusReturn=true: don't bounce focus back to the committed cell — we advance
    // straight into the next editable cell's editor below. Use the RETURN value (not a
    // re-read of $data.editingRow — async-stale on React) to gate the advance: a validation
    // failure returns false and keeps the editor open (the user must fix the value first).
    const committed = this.commitEdit(undefined, true);
    // Where the target record is NOW: on targets whose re-derive runs synchronously inside the
    // write this is already the re-derived index; elsewhere the model has not re-derived yet,
    // the index is unchanged, and the refresh that follows moves the open editor and the active
    // cell with the record (followActiveCell). -1: the record already left the view — open
    // nothing (the refresh parked the active cell on its header).
    const advanceRow = targetRowId != null ? this.modelIndexOfRowId(targetRowId) : -1;
    if (committed && target && advanceRow >= 0) {
      this._activeRow.value = advanceRow;
      this._activeColIndex.value = target.col;
      this.beginEdit(advanceRow, target.col, null);
    } else if (committed && target) {
      // The target record left the view: nothing to advance into.
    } else if (committed) {
      // B5: no editable cell in the Tab direction (grid start/end) — keep focus INSIDE the
      // grid by returning it to the just-committed cell instead of letting it drop to <body>.
      this.focusCellWhenReady(fromRow, fromCol);
    }
  } else if (key === 'Escape') {
    e.preventDefault();
    this.cancelEdit();
  }
};

  // DECLARED AFTER onEditorKeyDown ON PURPOSE. It delegates to it, and the React emitter lowers
  // both to `useCallback`s whose DEPENDENCY ARRAY is evaluated EAGERLY at declaration time — so
  // with this one first, its deps array referenced `onEditorKeyDown` before the const existed and
  // every React cell in the family died with `ReferenceError: Cannot access 'ze' before
  // initialization` at mount. That is the 87-02 useCallback-deps-array ordering lesson, and it is
  // invisible on the other five targets. Keep this block below.
  // ── C-10 + C-05: the grid keymap for a CUSTOM #editor drop-in ───────────────────────────
  // The built-in editors bind `onEditorKeyDown` directly, so Tab commits-and-advances and, in
  // row mode, Enter commits the row. A drop-in binds nothing of ours: it is consumer markup
  // inside the `#editor` slot. Its own keydown handler covers Enter and Escape (the drop-in
  // contract) and stops there, and the keydown then bubbles to the table root where
  // `onGridKeyDown` early-returns because an editor is open. Result:
  //   C-10 — Tab in a drop-in did not commit and advance. It fell through to NATIVE tab order
  //          and walked focus out of the grid, leaving the editor open behind it.
  //   C-05 — in FULL-ROW mode a drop-in's `commit(v)` is draft-only BY DESIGN (committing per
  //          cell would split the row into N writes and N events), and the row commits only
  //          through handlers bound on the built-in inputs — which a row of drop-ins does not
  //          have. So Shift+F2, documented as "Enter commits the whole row in one
  //          `r-model:data` write", wrote a draft and nothing else, `editingRowIndex` stayed
  //          set, and `onGridKeyDown`'s early-return left arrow nav dead. The only exits were
  //          Escape (reverting the whole row) and the imperative verb.
  //
  // Bound on the `display: contents` span that wraps the slot, so it sees the bubbled event
  // from whatever the consumer rendered — including a bespoke editor that never heard of this
  // component. The host owning the GRID keymap while the drop-in owns its own CONTROL is the
  // same division the built-in path already has.
  //
  // Row mode ignores `defaultPrevented` for Enter/Escape on purpose: a drop-in preventDefaults
  // Enter to mean "do not insert a newline", not "the row is handled". Its own handler has
  // already run (target phase before bubble), so the draft is staged by the time we commit.
  // Single-cell mode honours `defaultPrevented` for Tab, so a drop-in that genuinely implements
  // its own Tab (a multi-field editor) keeps it.
  //
  // Single-cell Tab FLUSHES the drop-in before advancing (quick 260922-mkb). A drop-in owns its
  // draft: the host's `draftValue` still holds the value the editor opened with, so routing Tab
  // straight into onEditorKeyDown committed that stale value, opened the next cell's editor, and
  // then the old drop-in's unmount blur ran `commit(typed)` against the NOW-editing cell — the
  // typed text landed in the NEXT column (measured: `status=Zeta` from a Name edit, on four
  // targets). Instead the handler blurs the drop-in while its own cell is still the editing one,
  // so the drop-in's blur-commit (the drop-in contract) writes the right cell, and only then
  // advances. `dropinTabFlush` tells editorCommitFor to report the outcome and skip the focus
  // return. A drop-in that does not commit on blur (EditorCheckbox commits on change, so it holds
  // nothing pending) falls back to the host-draft path, which is exactly right in that case.
  // Capture-phase keydown on the grid root (registered at mount): runs BEFORE any editor's own
  // keydown handler. Ctrl/Cmd+Enter marks the commit an editor makes during this keypress as a
  // range commit; editorCommitFor decides whether a range is actually selected. The mark expires
  // after this event, so a commit that comes later (on blur, after an async step) writes one
  // cell, as usual. Reads NO reactive state: it is a mount-time closure (stale on React).
  onEditorDropinKeyDownCapture = (e: any) => {
  if (!e) return;
  // A key pressed inside the grid means the user is working in it again: an earlier press outside
  // whose mousedown was cancelled (a toolbar button that keeps focus) is no longer a click-away.
  // Left set, the next drop-in commit (Enter) skipped its focus return and focus fell to <body>.
  // Capture phase on gridRoot, so this runs before any editor handles the key.
  this.outsidePointerDown = false;
  if (this.isComposingKey(e)) return;
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    this.rangeCommitIntent = true;
    setTimeout(() => {
      this.rangeCommitIntent = false;
    }, 0);
  }
};

  onEditorDropinKeyDown = (e: any) => {
  if (!e || this.isComposingKey(e)) return;
  this.rangeCommitIntent = false;
  const key = e.key;
  if (this.inRowEdit()) {
    if (key === 'Enter') {
      e.preventDefault();
      this.commitRow();
      return;
    }
    if (key === 'Escape') {
      e.preventDefault();
      this.cancelRow();
      return;
    }
    if (key === 'Tab') {
      e.preventDefault();
      this.rowEditTab(e.target, e.shiftKey);
      return;
    }
    return;
  }
  // 0.11.0: an Escape typed while a custom editor was opening, replayed on it once it held focus
  // (replayTerminal). If the editor did not end the edit itself, cancel it, as Escape does for the
  // built-in editors. editSession is a top-level `let`, fresh on every target.
  if (key === 'Escape' && this.typeAheadEscapeSession >= 0 && this.typeAheadEscapeSession === this.editSession) {
    this.typeAheadEscapeSession = -1;
    if (!e.defaultPrevented) {
      e.preventDefault();
      this.cancelEdit();
    }
    return;
  }
  if (key !== 'Tab' || e.defaultPrevented) return;
  e.preventDefault();
  const fromRow = this._editingRow.value;
  const fromCol = this._editingCol.value;
  const target = e.shiftKey ? this.prevEditableCell(fromRow, fromCol) : this.nextEditableCell(fromRow, fromCol);
  // C-14: address the advance target by RECORD, as the built-in Tab path does — the commit below
  // can re-sort or re-filter the rows, so the target's index is resolved again afterwards.
  const targetRowId = target ? this.rowIdInModel(target.row) : null;
  const el = e.target;
  // Move focus to the drop-in's OWN cell rather than calling blur(): that still fires the
  // drop-in's blur-commit, but keeps focus inside the grid instead of dropping it to <body>.
  const ownCell = el && el.closest ? el.closest('[data-grid-cell]') : null;
  const flush = {
    called: false,
    committed: false
  };
  this.dropinTabFlush = flush;
  // G-10: a table-mode cell has no tabindex, so focusing it did nothing — no blur, no flush, and
  // the drop-in's later unmount-blur committed the typed text into the NEXT column.
  // focusCellItself makes the cell focusable for that moment.
  if (ownCell) this.focusCellItself(ownCell);else if (el && el.blur) el.blur();
  this.dropinTabFlush = null;
  if (!flush.called) {
    this.onEditorKeyDown(e);
    return;
  }
  // A validation failure keeps the editor open: give the drop-in its focus back (G-09: through
  // a Lit drop-in's own shadow root — focusing the host does nothing).
  if (!flush.committed) {
    const back = firstFocusableDeep(ownCell) || el;
    if (back && back.focus) back.focus();
    return;
  }
  const advanceRow = targetRowId != null ? this.modelIndexOfRowId(targetRowId) : -1;
  if (target && advanceRow >= 0) {
    this._activeRow.value = advanceRow;
    this._activeColIndex.value = target.col;
    this.beginEdit(advanceRow, target.col, null);
  } else if (target) {
    // The target record left the view: nothing to advance into.
  } else {
    // B5 twin: no editable cell in the Tab direction — keep focus INSIDE the grid.
    this.focusCellWhenReady(fromRow, fromCol);
  }
};

  // onEditorBlur: commit on a genuine click/focus-away (D-01 — an invalid value keeps the
  // editor open via commitEdit's reject path). SKIP when:
  //  - editTransition is set (a synchronous commit/cancel teardown is unmounting the editor), or
  //  - the blur is part of a controlled keyboard transition: focus is moving to a grid cell
  //    or another editor inside our gridRoot (Tab-advance, Enter/Escape focus-return). On the
  //    async-render targets the unmount-blur can fire AFTER the synchronous flag cleared, so
  //    the relatedTarget/containment check is the load-bearing guard, not the flag alone.
  onEditorBlur = (e: any) => {
  // Full-row mode (req-6): a blur that stays WITHIN the row editor — Tab/click between the
  // row's OWN fields — is a normal focus move and must NOT commit (a per-cell blur-commit
  // would split the row into N writes + N events, violating the one-write/one-event contract).
  // But an OUTSIDE-click blur (#7) MUST commit the row: otherwise the model is never written
  // AND editingRowIndex stays set, freezing onGridKeyDown's editingRowIndex early-return so
  // arrow-nav is dead the moment the user clicks back into the grid. Mirror the single-cell
  // branch's relatedTarget shape to tell an in-row focus move from a genuine click-away.
  if (this.inRowEdit()) {
    // Guard the teardown blur: commitRow's writeData/endRowEdit re-render unmounts the row's
    // editors → a same-tick re-render blur must NOT re-enter commitRow (double row-edit-commit).
    // commitRow sets editTransition synchronously BEFORE writeData, so it is set here during the
    // teardown window (the async unmount-blur that fires after endRowEdit finds editingRowIndex
    // already null → inRowEdit() false → the single-cell tail's editingRow<0 guard returns).
    if (this.editTransition) return;
    const rowNext = e ? e.relatedTarget : null;
    const rowNextCell = rowNext && rowNext.closest ? rowNext.closest('[data-grid-cell]') : null;
    const rowNextRow = rowNextCell ? rowNextCell.getAttribute('data-row') : null;
    // Focus landing on a cell of the SAME editing row (Tab/click between the row's own fields) →
    // controlled in-row move, do NOT commit. Anything else — a null relatedTarget, another row,
    // a toolbar/widget, or outside the grid entirely — is an outside-click → commit the row as a
    // unit. commitRow clears editingRowIndex, releasing onGridKeyDown's early-return so nav
    // resumes; a no-op row (nothing changed) takes commitRow's clean #5 no-write/no-emit path.
    if (rowNextRow != null && rowNextRow === String(this._editingRowIndex.value)) return;
    // C-12: a null relatedTarget is a click-away only after a pointer press outside the grid —
    // a window or tab switch blurs the editor with a null relatedTarget too, and the row edit
    // must survive it (the single-cell branch below has the same rule).
    if (rowNext == null) {
      if (!this.outsidePointerDown) return;
      this.outsidePointerDown = false;
    }
    this.commitRow();
    return;
  }
  if (this._editingRow.value < 0 || this.editTransition) return;
  const next = e ? e.relatedTarget : null;
  const fromCell = e && e.target && e.target.closest ? e.target.closest('[data-grid-cell]') : null;
  // ── B-02 ────────────────────────────────────────────────────────────────────────────
  // A null relatedTarget used to return unconditionally. That is correct for the WR-04 case
  // the comment cited — a Tab-advance fires the OLD editor's blur with a TRANSIENT null
  // relatedTarget while it unmounts, and committing there double-counts — but it is NOT the
  // only shape. Clicking any non-focusable region of the page (the body, a heading, whitespace)
  // also blurs the editor with a null relatedTarget, and that returned WITHOUT committing and
  // WITHOUT endEdit(): the typed value was silently discarded, the editor stayed open, and
  // `$data.editingRow` stayed >= 0 — which gridKeydownHandlers' `if ($data.editingRow >= 0)
  // return` reads as "an editor owns the keyboard", so arrows/Enter/F2/Home/Ctrl+C were all
  // dead until the user double-clicked somewhere else. There is no document-level click-away
  // listener anywhere in the family to catch it afterwards.
  //
  // The two shapes ARE separable, with the discriminator the branch below already uses: on a
  // Tab-advance the keyboard path has already moved the editing pair to the NEXT cell, so the
  // blurring editor's own cell no longer matches ($data.editingRow/editingCol), while a
  // click-away leaves the pair still sitting on it. The row-edit branch twenty lines above
  // reaches the same conclusion by the same reasoning and commits on null; this is that branch's
  // single-cell twin.
  if (next == null) {
    // Not a click-away unless a pointerdown OUTSIDE the grid just said so. `outsidePointerDown`
    // is the discriminator, and nothing weaker works: an editor recycled out of the virtual
    // window (or replaced by Solid's keyed-row reconcile) blurs with a null relatedTarget too,
    // and `closest()` still resolves an owning `<td>` inside a DETACHED subtree, so every
    // synchronous DOM test reads it as a click-away — measured, it closed the pinned editor in
    // data-table-edit's "open editor + index-based range survive virtualization recycle" case on
    // solid. Deferring a frame does not help either: by then the node is reattached, focus sits
    // on <body>, and the state is indistinguishable from a real click-away.
    //
    // The flag is a plain module-let set by the document pointerdown listener in DataTable.rozie
    // (NOT a $data field, and NOT a closure over one): a document listener is attached once, so
    // on React any `$data` it closes over is frozen at attach time, and a commit driven from
    // that closure would write the draft as of editor-OPEN and lose everything typed. Routing
    // the decision back through THIS handler — template-bound, so React re-binds it every
    // render — keeps the commit on the always-fresh path. Consume it here so an unmount blur
    // arriving later can never inherit it.
    if (!this.outsidePointerDown) return;
    this.outsidePointerDown = false;
    if (!fromCell) return;
    if (fromCell.getAttribute('data-row') !== String(this._editingRow.value) || fromCell.getAttribute('data-col-index') !== String(this._editingCol.value)) return;
    // Genuine click-away onto a non-focusable region outside the grid → commit + close (D-01's
    // reject path keeps the editor open on an invalid value, exactly as for a click onto another
    // cell). skipFocusReturn: the user deliberately put focus elsewhere; do not yank it back.
    this.commitEdit(undefined, true);
    return;
  }
  // Focus moving OUTSIDE the grid (a click into another widget) → commit (D-01 reject keeps
  // the editor open on an invalid value).
  // G-02: skipFocusReturn — the user put focus on a control outside the grid; do not pull it back.
  if (!(this.gridRoot && this.gridRoot.contains && this.gridRoot.contains(next))) {
    this.commitEdit(undefined, true);
    return;
  }
  // Focus stays INSIDE the grid. B1: distinguish a controlled keyboard transition (the
  // keyboard handler already committed) from a genuine click-away to ANOTHER grid cell
  // (which must commit + close so the grid is not wedged with an open editor).
  const nextCell = next.closest ? next.closest('[data-grid-cell]') : null;
  // Same cell (an inner control / the editing cell itself on an Enter focus-return) → a
  // controlled move; skip. Also skip when either cell can't be resolved (an unmounting
  // editor has no owning cell — the Tab-advance remount-blur path, never a click-away).
  if (!nextCell || !fromCell || nextCell === fromCell) return;
  // A Tab-advance already committed the old editor and opened the next one, so the live
  // editing pair has MOVED off the blurring editor's cell; only a click-away leaves the
  // editing pair still ON fromCell. Skip when they differ (the keyboard path owns it — no
  // double commit, WR-04).
  const fromRow = fromCell.getAttribute('data-row');
  const fromCol = fromCell.getAttribute('data-col-index');
  if (fromRow !== String(this._editingRow.value) || fromCol !== String(this._editingCol.value)) return;
  // Genuine click-away to another grid cell → commit + close. skipFocusReturn=true so the
  // commit does NOT bounce focus back to the just-committed editing cell (which would fight
  // the click destination). The commit's writeData re-renders the table and can DROP DOM
  // focus on the fine-grained targets (Solid keyed-row replace). Re-seat focus on the CLICK
  // DESTINATION cell ONLY IF the re-render actually dropped it — a single deferred check
  // (not a 30-frame poll) so a target whose click-focus SURVIVED (Lit) is never re-focused
  // late, which would steal focus back from a subsequent navigation.
  const destRow = nextCell.getAttribute('data-row');
  const destCol = nextCell.getAttribute('data-col-index');
  this.commitEdit(undefined, true);
  const reseatDestFocus = () => {
    if (!this.gridRoot || destRow == null || destCol == null || destRow === '__header') return;
    const root = this.gridRoot.getRootNode ? this.gridRoot.getRootNode() : null;
    const act = root && root.activeElement ? root.activeElement : null;
    // Focus already landed inside the grid (the click-focus survived the re-render) — leave it.
    if (act && this.gridRoot.contains && this.gridRoot.contains(act)) return;
    const el = this.resolveCellEl(destRow, parseInt(destCol, 10));
    if (el) el.focus();
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(reseatDestFocus);else setTimeout(reseatDestFocus, 0);
};

  // editCell(rowIndex, colIndex) — programmatic edit-entry ($expose, req-3). 1.0 surface freeze §1:
  // rowIndex is the ABSOLUTE display-order index (the focusCell/getActiveCell space), coerced +
  // clamped to the full pre-pagination model. A row on another page switches to that page first
  // (openEditorAtAbs), then opens the editor (no-op on a non-editable cell). Collision-clean
  // (RESEARCH name-check): not a verb/event/prop/ROZ137 member.
  editCell: (rowIndex: number, colIndex: number) => void = (rowIndex: any, colIndex: any) => {
  // G-01: bounded by absRowCount() (under `manual`, the server total), not the fed page.
  const absRow = this.clampAbsRow(rowIndex);
  const maxCol = this.visibleColCount() - 1;
  const c = clamp(Math.trunc(Number(colIndex)) || 0, 0, maxCol < 0 ? 0 : maxCol);
  // A new edit session starts — reset the sync idempotency latch (see editCellLifecycle.rzts).
  this.committedThisSession = false;
  this.openEditorAtAbs(absRow, c, false);
};

  // openEditorAtAbs(absRow, col, wholeRow) — the shared editCell/editRow entry: resolve the page
  // that holds the ABSOLUTE row (pageOfAbsRow, shared with focusCell) and open the editor on its
  // page-relative row. Virtual mode has no pages ($data.rows IS the full model) → open in place.
  // When the row is on ANOTHER page, switch pages and park the request in pendingAbsTarget: the
  // switched-in page's rows arrive asynchronously (a controlled pagination round-trip, React's
  // async setState, a server fetch under `manual`), and beginEdit/beginRowEdit index $data.rows —
  // so the request is opened by consumePendingAbsTarget() from the rowModelVer watch, which runs
  // with the FRESH page slice on every target.
  // Last call wins: a newer call supersedes a parked one. If one was parked, its page switch may
  // still be in flight (pageIndex() can still read the OLD page), so even a "same page" target
  // re-asserts its page via setPage and parks — otherwise the in-flight switch would land after
  // the editor opened and the page-relative editor would sit on the wrong page. Not under `manual`:
  // there a parked target waits for the server's rows, and re-asserting the current page fetches
  // nothing, so the same-page target opens at once.
  openEditorAtAbs = (absRow: any, col: any, wholeRow: any) => {
  const superseded = this.pendingAbsTarget != null && this.manual !== true;
  this.clearPendingAbsTarget();
  // A consumer edit intent supersedes any pending focusCell page-switch focus poll.
  this.focusIntentEpoch = this.focusIntentEpoch + 1;
  if (this.rowsWindowed()) {
    this.openEditorAtLocal(absRow, col, wholeRow);
    return;
  }
  const loc = this.pageOfAbsRow(absRow);
  if (!superseded && loc.page === this.pageIndex()) {
    this.openEditorAtLocal(loc.local, col, wholeRow);
    return;
  }
  // Parked BEFORE setPage: on the synchronous-effect targets the page switch (and, under
  // `manual`, the consumer's synchronous feed) can re-pull inside the setPage call.
  this.pendingAbsTarget = {
    absRow,
    col,
    action: wholeRow ? 'editRow' : 'editCell'
  };
  this.pendingAbsFed = this.table ? this.table.options.data : null;
  this.setPage(loc.page);
};

  // openEditorAtLocal(localRow, col, wholeRow) — open a single-cell editor (editCell) or a full-row
  // edit (editRow) on a row of the CURRENT page slice. Moves the active cell to the row first so
  // the commit/cancel focus-return lands in the right row.
  openEditorAtLocal = (localRow: any, col: any, wholeRow: any) => {
  if (wholeRow) {
    const row = (this._rows.value || [])[localRow];
    if (!row) return;
    this._activeIsHeader.value = false;
    this._activeRow.value = localRow;
    this.beginRowEdit(row);
    return;
  }
  this._activeIsHeader.value = false;
  this._activeRow.value = localRow;
  this._activeColIndex.value = col;
  this.beginEdit(localRow, col, null);
};

  // consumePendingAbsTarget() — run from the rowModelVer watch (DataTable.rozie): once the target
  // page's rows have been pulled, land the parked focusCell / editCell / editRow request exactly
  // once. Client pagination: waits (keeps the request) while an intermediate re-pull still shows
  // another page. `manual` (G-01, spec Calls §4): the rows come from the server, so it lands only
  // once the fed `data` reference has changed since it was parked while pageIndex is the target
  // page; fed data while pageIndex is elsewhere means the page settled elsewhere — dropped. A
  // user/consumer intent clears it directly (clearPendingAbsTarget), so nothing to check here.
  consumePendingAbsTarget = () => {
  const p = this.pendingAbsTarget;
  if (!p) return;
  const manual = this.manual === true;
  const fedChanged = !manual || !!this.table && this.table.options.data !== this.pendingAbsFed;
  const loc = this.pageOfAbsRow(p.absRow);
  if (this.pageIndex() !== loc.page) {
    if (manual && fedChanged) this.clearPendingAbsTarget();
    return;
  }
  if (!fedChanged) return;
  this.clearPendingAbsTarget();
  if (p.action === 'focus') this.landFocusAtAbs(p.absRow, loc.local, p.col);else this.openEditorAtLocal(loc.local, p.col, p.action === 'editRow');
};

  // commitEditing() — programmatic commit of the open editor ($expose, req-3). No-op when
  // nothing is editing. Collision-clean (not `commit`). Handles BOTH edit modes: a full-row
  // edit (editRow()/Shift+F2) drives editingRowIndex and leaves editingRow at -1, so the
  // single-cell commitEdit guard (editingRow >= 0) is false during a row edit — route to
  // commitRow() first so a programmatic commit of a row editor is not a silent no-op.
  // G-13: a drop-in owns its draft — the host's draft still holds the value the editor opened with
  // — so the drop-in is flushed first (blurred: it commits what was typed). A consumer #editor that
  // does not commit on blur is cancelled one frame later and focus returns to its cell: OD-2 keeps
  // such an editor open on a press outside the grid or a focus move, but not on this verb
  // (verbFlushSession). A full-row edit flushes its focused
  // drop-in (which stages its value) and then commits the row.
  commitEditing: () => void = () => {
  if (this.inRowEdit()) {
    this.flushOpenEditor('verb');
    this.commitRow();
    return;
  }
  if (this._editingRow.value < 0) return;
  // A custom column with no #editor fill renders the built-in text editor as its fallback: that
  // editor's draft is the host's, so commit it directly. A real drop-in owns its draft: flush it.
  if (this.editorTypeOf(this.editingColumnId()) === 'custom') {
    const cell = this.resolveEditFocusCellEl(this._editingRow.value, this._editingCol.value);
    if (!(cell && cell.querySelector && cell.querySelector('[data-builtin-editor]'))) {
      this.flushOpenEditor('verb');
      return;
    }
  }
  this.commitEdit(undefined);
};

  // cancelEditing() — programmatic cancel of the open editor ($expose, surface freeze §10): the
  // Escape path for each mode — cancelRow() for a full-row edit, cancelEdit() for a single cell —
  // so the draft is discarded, nothing is written, no commit event fires, and focus returns to the
  // cell as after Escape. It also drops an editCell/editRow request parked for a page switch
  // (pendingAbsTarget), so a cancel issued while the page changes does not open the editor
  // afterwards. No-op when nothing is open (cancelEdit / cancelRow guard themselves).
  cancelEditing: () => void = () => {
  this.clearPendingAbsTarget();
  if (this.inRowEdit()) {
    this.cancelRow();
    return;
  }
  this.cancelEdit();
};

  // editRow(rowIndex) — programmatically enter full-row edit on a body row ($expose, req-6 /
  // D-06), the API twin of the Shift+F2 shortcut. 1.0 surface freeze §1: rowIndex is the ABSOLUTE
  // display-order index (coerced + clamped to the full pre-pagination model); a row on another
  // page switches to that page first (openEditorAtAbs). No-op on a row with no editable columns.
  // Collision-clean (RESEARCH name-check): `editRow` is not in the 15 existing verbs, not a prop,
  // not a *-change/commit event, not a Lit ROZ137-reserved host member.
  editRow: (rowIndex: number) => void = (rowIndex: any) => {
  // G-01: bounded by absRowCount() (under `manual`, the server total), not the fed page.
  this.openEditorAtAbs(this.clampAbsRow(rowIndex), 0, true);
};

  // ── Grid active-cell $expose verbs (phase 49 plan 03, D-01) — exactly THREE, joining the
  // existing 12 (→ 15). Collision-safe names (Pitfall 1): focusCell NOT `focus` (would shadow
  // HTMLElement.focus on Lit — ROZ137); clearActiveCell NOT `clear` (listbox already exposes
  // `clear`); getActiveCell is a read-style getter. None collide with the 9 *-change events,
  // any prop, or a React auto-setter (ROZ121/137/524 clear). ──────────────────────────────────
  // focusAbsCellWhenReady — paginated page-switch focus poll (C1). After a programmatic page
  // switch the in-page (localRow, col) cell is ambiguous: EVERY page renders a row at the same
  // page-relative index, so a plain resolveCellEl(localRow, col) poll would grab the OLD page's
  // cell on frame 1 (before the switch commits) and focus it — only for the page switch to then
  // REMOVE it, dropping focus to <body>. Disambiguate by the ABSOLUTE aria-rowindex: poll until
  // the cell at (localRow, col) carries the TARGET page's body aria-rowindex (i.e. the TARGET
  // page has actually rendered), THEN focus. DOM-only (reads gridRoot), so React-stale-safe; works
  // for both controlled (round-trips through page-change) and uncontrolled pagination. ~60 frames
  // (~1s) to cover the controlled-state parent round-trip on React/Solid/Lit.
  //   #13: the body aria-rowindex is now header-offset (bodyAriaRowIndex = headerRowCount + absRow
  //   + 1) so header rows + body rows form one consistent aria-rowindex/aria-rowcount space — so
  //   the poll target must add headerRowCount() too, else it never matches and focus drops.
  focusAbsCellWhenReady = (absRow: any, localRow: any, col: any) => {
  if (!this.gridRoot) return;
  let attempts = 0;
  const want = String(this.headerRowCount() + absRow + 1);
  // #9: capture the focus-intent epoch at arm time (AFTER focusCell's own bump at its top, so
  // this poll never aborts itself). A LATER focus intent — a click landing on a new cell
  // (syncActiveFromEvent) or another focusCell / keyboard nav — bumps the epoch, so this
  // paginated page-switch poll aborts instead of grabbing focus frames after the user moved on.
  const myEpoch = this.focusIntentEpoch;
  const tryFocus = () => {
    if (this.focusIntentEpoch !== myEpoch) return;
    const el = this.resolveCellEl(String(localRow), col);
    if (el) {
      const rowEl = el.closest ? el.closest('[role="row"]') : null;
      const ari = rowEl ? rowEl.getAttribute('aria-rowindex') : null;
      if (ari === want) {
        el.focus();
        return;
      }
    }
    attempts = attempts + 1;
    if (attempts >= 60) return;
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 16);
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 0);
};

  // focusCell(rowIndex, colIndex) — move + focus the active cell. C1 (phase 63 wave-6): rowIndex
  // is the ABSOLUTE display-order position in getPrePaginatedRowModel().rows (filter+sort+expand
  // applied, BEFORE pagination/windowing), in BOTH paginated and virtual modes — REVERSING the old
  // page-relative-when-paginated meaning. Args are COERCED to integers and CLAMPED before the
  // data-* selector is built (T-49-01/T-63-06-01: never interpolate a raw consumer string; clamp
  // the abs index into getPrePaginatedRowModel bounds). The active-cell-change payload + getActiveCell
  // speak the SAME absolute language (toAbsRow).
  focusCell: (rowIndex: number, colIndex: number) => void = (rowIndex: any, colIndex: any) => {
  // B16: isGrid()-gate the verb. In 'table' mode there is no roving active cell, so focusCell
  // is a NO-OP (never an active-cell-change emit) — the keyboard path (onGridKeyDown) is already
  // isGrid-gated; the exposed verb must mirror that so a consumer's focusCell on a table-mode
  // instance does not leak a spurious active-cell-change.
  if (!this.isGrid()) return;
  // #9: focusCell is a focus-INTENT entry point — bump the epoch BEFORE arming any poll (the
  // switched-page focusAbsCellWhenReady captures the post-bump value; the same-page / virtual
  // branches route through focusActiveCell, which bumps again — harmless). A subsequent focusCell
  // or user nav bumps again → a pending focusAbsCellWhenReady from THIS call aborts.
  this.focusIntentEpoch = this.focusIntentEpoch + 1;
  // 1.0 §1: a user/consumer intent cancels a parked cross-page focusCell/editCell/editRow
  // (internal focus re-seats do NOT — they never reach here).
  this.clearPendingAbsTarget();
  this.pointerCellPending = null;
  const maxCol = this.visibleColCount() - 1;
  const c = clamp(Math.trunc(Number(colIndex)) || 0, 0, maxCol < 0 ? 0 : maxCol);
  // C1 + G-01: clamp the ABSOLUTE row index to absRowCount() — the full filtered+sorted
  // (pre-pagination) model, or under `manual` the server total (`rowCount`; without it, the fed page).
  const absRow = this.clampAbsRow(rowIndex);
  // B14: snapshot the PRE-write ABSOLUTE position so the active-cell-change emit fires ONLY on a
  // real move (mirrors the keyboard path's WR-06 suppression). A no-op focusCell to the already-
  // active cell must NOT emit; a header→body landing (prevIsHeader) is a real move.
  // Phase 87 87-06 (D-08, deferred-items.md "87-03: focusCell's active-cell-change emit guard
  // ignores column-only moves"): also snapshot the PRE-write column so a column-ONLY move (e.g.
  // focusCell(sameRow, differentCol) — the exact D-08 case) is recognized as a real move too. The
  // pre-fix guard compared only the row, so DOM focus moved correctly but the event never fired —
  // logged as a genuine, pre-existing bug in 87-03 and explicitly revisited here because this
  // plan's absolute-column-index work (and its own acceptance criteria) makes fixing it correct
  // and cheap now, rather than leaving it deferred.
  const prevAbs = this.toAbsRow(this._activeRow.value);
  const prevCol = this._activeColIndex.value;
  const prevIsHeader = this._activeIsHeader.value;
  // 1.0 §2: emit BEFORE re-seating DOM focus. The synchronous focus fires @focusin, and the
  // click / Tab-in path there skips a cell that was already reported — on React/Angular the
  // $data writes above are not yet visible to that focusin, so the reported key is the only
  // reliable "this move was already announced" signal.
  const moved = absRow !== prevAbs || c !== prevCol || prevIsHeader;
  if (this.rowsWindowed()) {
    // Virtual mode: $data.activeRow IS the full pre-pagination index (the wr.vi.index space), so
    // the absolute index maps 1:1. focusActiveCell already runs the D-12 off-window scroll-then-
    // focus path (scrollToIndex(absRow) → deferred-rAF focus) when the row is outside the window.
    this._activeIsHeader.value = false;
    this._activeInControl.value = false;
    this._activeRow.value = absRow;
    this._activeColIndex.value = c;
    if (moved) this.emitActiveCellChange(false, absRow, c);
    this.focusActiveCell(absRow, c, false);
  } else {
    // Paginated mode: resolve the page that HOLDS the absolute row, switch to it, then focus the
    // in-page cell. The page-relative local row = absRow - page*pageSize is what the non-virtual
    // body's data-row markers (and the roving tabindex) address.
    const loc = this.pageOfAbsRow(absRow);
    const targetPage = loc.page;
    const localRow = loc.local;
    const switched = targetPage !== this.pageIndex();
    if (switched && this.manual === true) {
      // G-01 (spec Calls §4): the target's rows live on the server. Park it, turn the page (the
      // consumer fetches on page-change) and land when the fed rows arrive — consumePendingAbsTarget
      // moves the active cell, reports it and focuses it then. Parked BEFORE setPage: on the
      // synchronous-effect targets the consumer's feed can re-pull inside the setPage call.
      this.pendingAbsTarget = {
        absRow,
        col: c,
        action: 'focus'
      };
      this.pendingAbsFed = this.table ? this.table.options.data : null;
      this.setPage(targetPage);
      return;
    }
    this._activeIsHeader.value = false;
    this._activeInControl.value = false;
    this._activeRow.value = localRow;
    this._activeColIndex.value = c;
    if (moved) this.emitActiveCellChange(false, absRow, c);
    // Turn the page AFTER the active cell moved: on the synchronous-effect targets the page turn
    // re-pulls inside setPage, and its G-08 page-turn report (announcePageTurn) must see the new
    // position (already reported → silent), not the old row carried onto the new page.
    if (switched) this.setPage(targetPage);
    if (switched) {
      // The switched-in page renders ASYNC — poll until the (localRow, c) cell carries the
      // TARGET page's body aria-rowindex (headerRowCount + absRow + 1, #13) before focusing, so
      // the OLD page's same-indexed cell is never grabbed-then-removed (drop-to-<body>). DOM-only.
      this.focusAbsCellWhenReady(absRow, localRow, c);
    } else {
      // Same page: re-seat focus synchronously (the REQ-5 idiom — re-focus after a button click).
      // Thread isHeader=false explicitly (focusActiveCell would otherwise re-read the React/Angular
      // async-stale $data.activeIsHeader, landing on a header when a sort button was last clicked).
      this.focusActiveCell(localRow, c, false);
    }
  }
};

  // landFocusAtAbs(absRow, localRow, col) — land a parked cross-page focusCell (`manual`, G-01) once
  // the target page's rows have been fed: move the active cell, report it (unless that cell was the
  // last one reported) and focus it when the page has rendered (the aria-rowindex-checked poll).
  landFocusAtAbs = (absRow: any, localRow: any, col: any) => {
  this.focusIntentEpoch = this.focusIntentEpoch + 1;
  this._activeIsHeader.value = false;
  this._activeInControl.value = false;
  this._activeRow.value = localRow;
  this._activeColIndex.value = col;
  if (this.activeCellKey(false, absRow, col) !== this.reportedActiveCell) this.emitActiveCellChange(false, absRow, col);
  this.focusAbsCellWhenReady(absRow, localRow, col);
};

  // getActiveCell() — return the current active-cell position. Integers only — no row data,
  // no DOM node (T-49-02 Information-Disclosure: return the screen position, nothing else).
  // B15: reflect the HEADER-active state. When a header cell is active the roving position is
  // NOT a body row — return the header sentinel (rowIndex null + isHeader true, colIndex the
  // header column) so a consumer never mistakes a header focus for body 'row 0'. A body cell
  // returns the integer rowIndex + isHeader false (back-compatible: the rowIndex/colIndex pair
  // is unchanged for the body case).
  // C1: a body cell returns the ABSOLUTE display-order rowIndex (toAbsRow) — matching focusCell's
  // addressing + the active-cell-change payload — in BOTH paginated and virtual modes.
  getActiveCell: () => DataTableActiveCell = () => this._activeIsHeader.value ? {
  rowIndex: null,
  colIndex: this._activeColIndex.value,
  isHeader: true
} : {
  rowIndex: this.toAbsRow(this._activeRow.value),
  colIndex: this._activeColIndex.value,
  isHeader: false
};

  // clearActiveCell() — reset the roving position to the D-04 entry cell (row 0, col 0) and
  // exit interaction mode; the next Tab-in re-enters at the entry cell (D-01). Does NOT emit
  // (no move to a new addressable cell — a reset, not a navigation). B16: isGrid()-gated — a
  // table-mode instance has no roving active cell, so the verb is a no-op there.
  clearActiveCell: () => void = () => {
  if (!this.isGrid()) return;
  // 1.0 §1: a user/consumer intent cancels a parked cross-page focusCell/editCell/editRow
  // (internal focus re-seats do NOT — they never reach here).
  this.clearPendingAbsTarget();
  // 1.0 §2: nothing is active any more — the next click / Tab-in reports its cell afresh.
  this.reportedActiveCell = null;
  this._activeIsHeader.value = false;
  this._activeInControl.value = false;
  this._activeRow.value = 0;
  this._activeColIndex.value = 0;
};

  // ── Expand $expose verbs (phase 50 req-3, D-06) — joining the existing 19 (→ 23).
  // Collision-safe names (ROZ121/137/524): toggleRowExpanded / expandAll / collapseAll are
  // not inherited HTMLElement members, Lit lifecycle names, React auto-setters, prop names,
  // or *-change events; getExpandedRows is a read-style getter (twin of getSelectedRows).
  // Each drives @tanstack/table-core so the onExpandedChange → writeExpanded funnel fires
  // one expanded-change. ──────────────────────────────────────────────────────────────────
  // toggleRowExpanded(rowId) — toggle ONE row's expanded state, addressed by the consumer's
  // row id (the data `id` field) OR the table-core row id. Scans the core flat-row set (all
  // rows regardless of current expansion) so a collapsed parent is still resolvable.
  // D-09: the two id spaces can collide. Without `getRowId` the table-core id is the row's index,
  // so `toggleRowExpanded(1)` matched index 1 before the record whose `id` is 1; there the data id
  // wins. With `getRowId` the table-core id IS the consumer's id and wins.
  toggleRowExpanded: (rowId: string | number) => void = (rowId: any) => this.runVerb('toggleRowExpanded', () => {
  if (!this.table) return;
  const target = String(rowId);
  const flat = this.table.getCoreRowModel().flatRows;
  const byRowId = (r: any) => r.id === target;
  const byDataId = (r: any) => !!r.original && r.original.id != null && String(r.original.id) === target;
  const passes = this.table.options.getRowId == null ? [byDataId, byRowId] : [byRowId, byDataId];
  for (const match of passes as any) {
    for (const r of flat as any) {
      if (match(r)) {
        this.toggleRowExpandedState(r);
        return;
      }
    }
  }
});

  // expandAll() — open every expandable row (table-core sets ExpandedState to the `true`
  // literal under the hood → Pitfall 2: writeExpanded passes it through verbatim).
  expandAll: () => void = () => this.runVerb('expandAll', () => {
  if (!this.table) return;
  this.table.toggleAllRowsExpanded(true);
});

  // collapseAll() — reset to a blank expanded state ({}). resetExpanded(true) forces the
  // blank reset (NOT the initialState) and fires onExpandedChange → one expanded-change.
  collapseAll: () => void = () => this.runVerb('collapseAll', () => {
  if (!this.table) return;
  this.table.resetExpanded(true);
});

  // getExpandedRows() — return the original row data for every currently-expanded row
  // (read-verb twin of expanded-change). Integers/data only — scans the core flat rows and
  // filters by getIsExpanded(). Empty when nothing is expanded.
  getExpandedRows: () => any[] = () => {
  if (!this.table) return [];
  const out = [];
  const flat = this.table.getCoreRowModel().flatRows;
  for (const r of flat as any) if (r.getIsExpanded && r.getIsExpanded()) out.push(r.original);
  return out;
};

  // ── Grouping $expose verbs (phase 50 reqs 4-7, D-06 name-check) ────────────────────────────
  // applyGrouping (RENAMED from setGrouping — ROZ524: a bare `set<ModelProp>` verb shadows
  // React's auto-generated `setGrouping` useState setter for the `grouping` model slice, and an
  // $expose verb is PUBLIC-CONTRACT-PROTECTED from the deconfliction rename; same precedent as
  // setColumnOrder→applyColumnOrder) + clearGrouping. Both drive @tanstack/table-core's
  // table.setGrouping so the onGroupingChange → writeGrouping funnel fires one group-change with
  // the fresh ordered key list. Also handed to the headless #groupBar slot as apply/clear helpers.
  applyGrouping: (cols: string[]) => void = (cols: any) => this.runVerb('applyGrouping', () => {
  if (this.table) this.table.setGrouping(cols);
});

  clearGrouping: () => void = () => this.runVerb('clearGrouping', () => {
  if (this.table) this.table.setGrouping([]);
});

  // ── Faceted filtering read helpers (phase 50 reqs 8-9, D-03) ────────────────────────────────
  // Shared by BOTH the getFaceted* $expose verbs AND the #filter slot props. They resolve a
  // column via table.getColumn(columnId) (a table-core lookup — NEVER a string-built querySelector,
  // T-50-06 / the T-49-01 index-only discipline) and read table-core's CROSS-FILTERED faceted
  // values (default impl — reflects rows passing all OTHER active column filters, D-03). They
  // touch the reactive tick (`tick() < 0` guard) so the #filter slot props re-derive when an
  // upstream filter changes on the fine-grained targets (Solid/Lit) — the visibleCellsFor idiom.
  //
  // getFacetedUniqueValues: the column's distinct values, KEYS ONLY — occurrence counts are
  // deliberately NOT exposed (D-03; the column's getFacetedUniqueValues() returns Map<any,number>,
  // we return Array.from(map.keys()) — no .entries()/count surface). Empty array on missing
  // column/table. NAMED to match the $expose verb exactly (the ExposedMethod.name shorthand
  // contract: an exposed verb lowers to `{ getFacetedUniqueValues }`, which must resolve to THIS
  // helper — the table-core factory was aliased to makeFacetedUniqueValues to free this name).
  getFacetedUniqueValues: (columnId: string) => any[] = (columnId: any) => {
  if (this.tick() < 0 || !this.table) return [];
  const col = this.table.getColumn(columnId);
  if (!col || !col.getFacetedUniqueValues) return [];
  const map = col.getFacetedUniqueValues(); // Map<any, number>
  return map ? Array.from(map.keys()) : []; // KEYS only — counts deferred (D-03)
};

  // getFacetedMinMaxValues: the column's [min, max] numeric range, or null when unavailable.
  // Named to match the $expose verb (same shorthand contract as getFacetedUniqueValues above).
  getFacetedMinMaxValues: (columnId: string) => [number, number] | null = (columnId: any) => {
  if (this.tick() < 0 || !this.table) return null;
  const col = this.table.getColumn(columnId);
  if (!col || !col.getFacetedMinMaxValues) return null;
  return col.getFacetedMinMaxValues() || null; // [number, number] | null
};

  get data(): any[] { return this._dataControllable.read(); }
  set data(v: any[]) { this._dataControllable.notifyPropertyWrite(v); }
  get sorting(): SortingState { return this._sortingControllable.read(); }
  set sorting(v: SortingState) { this._sortingControllable.notifyPropertyWrite(v); }
  get globalFilter(): string { return this._globalFilterControllable.read(); }
  set globalFilter(v: string) { this._globalFilterControllable.notifyPropertyWrite(v); }
  get columnFilters(): ColumnFiltersState { return this._columnFiltersControllable.read(); }
  set columnFilters(v: ColumnFiltersState) { this._columnFiltersControllable.notifyPropertyWrite(v); }
  get pagination(): PaginationState { return this._paginationControllable.read(); }
  set pagination(v: PaginationState) { this._paginationControllable.notifyPropertyWrite(v); }
  get expanded(): ExpandedState { return this._expandedControllable.read(); }
  set expanded(v: ExpandedState) { this._expandedControllable.notifyPropertyWrite(v); }
  get grouping(): GroupingState { return this._groupingControllable.read(); }
  set grouping(v: GroupingState) { this._groupingControllable.notifyPropertyWrite(v); }
  get rowSelection(): RowSelectionState { return this._rowSelectionControllable.read(); }
  set rowSelection(v: RowSelectionState) { this._rowSelectionControllable.notifyPropertyWrite(v); }
  get columnVisibility(): ColumnVisibilityState { return this._columnVisibilityControllable.read(); }
  set columnVisibility(v: ColumnVisibilityState) { this._columnVisibilityControllable.notifyPropertyWrite(v); }
  get columnSizing(): ColumnSizingState { return this._columnSizingControllable.read(); }
  set columnSizing(v: ColumnSizingState) { this._columnSizingControllable.notifyPropertyWrite(v); }
  get columnOrder(): ColumnOrderState { return this._columnOrderControllable.read(); }
  set columnOrder(v: ColumnOrderState) { this._columnOrderControllable.notifyPropertyWrite(v); }
  get columnPinning(): ColumnPinningState { return this._columnPinningControllable.read(); }
  set columnPinning(v: ColumnPinningState) { this._columnPinningControllable.notifyPropertyWrite(v); }

  addEventListener<K extends keyof RozieDataTableEventMap>(type: K, listener: (this: DataTable, ev: RozieDataTableEventMap[K]) => any, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, listener, options);
  }
  removeEventListener<K extends keyof RozieDataTableEventMap>(type: K, listener: (this: DataTable, ev: RozieDataTableEventMap[K]) => any, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void {
    super.removeEventListener(type, listener, options);
  }
}
