/**
 * Strict-TS consumer of @rozie-ui/data-table-lit (spec §9): every public type the target
 * can express is importable from the package root. Lit has no props interface (properties live on the element class), so this checks the shared names plus the event map.
 */
import type {
  RozieDataTableEventMap,
  DataTableToolbarSlotContext,
  DataTableGroupBarSlotContext,
  DataTableSelectAllSlotContext,
  DataTablePlaceholderSlotContext,
  DataTableSelectCellSlotContext,
  DataTableDetailSlotContext,
  DataTablePagerSlotContext,
  DataTableColHeaderSlotContext,
  DataTableFilterSlotContext,
  DataTableCellSlotContext,
  DataTableEditorSlotContext,
  DataTableActiveCell,
  DataTableCellPosition,
  DataTableRange,
  DataTableGroupableColumn,
  DataTableCellChange,
  DataTableCellEditCommitPayload,
  DataTableRowEditCommitPayload,
  DataTableSearchChangePayload,
  DataTableColumnSearchChangePayload,
  DataTableHistoryChangePayload,
  DataTableViewState,
  DataTableRangeChangePayload,
  DataTableRowActivatePayload,
  DataTableVisibleRangeChangePayload,
  DataTableCellsChangedOp,
  DataTableLabels,
  DataTableLabelsInput,
  DataTableRowClass,
  GroupBarLabels,
  FilterSelectLabels,
  FilterNumberRangeLabels,
  DataTableSelectionMode,
  DataTableInteractionMode,
  DataTableVirtual,
  DataTableColumnPin,
  DataTableColumnPinInput,
  DataTableEditorType,
  DataTableColumnAlign,
  DataTableEditorOption,
  DataTableGetRowId,
  DataTableGetSubRows,
  DataTableValidate,
  DataTableFilterFn,
  DataTableSortingFn,
  DataTableAggregationFn,
  DataTableColumnOptions,
  DataTableLeafColumnConfig,
  DataTableGroupColumnConfig,
  DataTableColumnConfig,
} from '@rozie-ui/data-table-lit';
import type { Expect, Same } from './assert';
import type {
  ColumnFiltersState,
  ColumnOrderState,
  ColumnPinningState,
  ColumnSizingState,
  ColumnVisibilityState,
  ExpandedState,
  GroupingState,
  PaginationState,
  RowSelectionState,
  SortingState,
} from '@tanstack/table-core';

export type Named = [
  RozieDataTableEventMap,
  DataTableToolbarSlotContext,
  DataTableGroupBarSlotContext,
  DataTableSelectAllSlotContext,
  DataTablePlaceholderSlotContext,
  DataTableSelectCellSlotContext,
  DataTableDetailSlotContext,
  DataTablePagerSlotContext,
  DataTableColHeaderSlotContext,
  DataTableFilterSlotContext,
  DataTableCellSlotContext,
  DataTableEditorSlotContext,
  DataTableActiveCell,
  DataTableCellPosition,
  DataTableRange,
  DataTableGroupableColumn,
  DataTableCellChange,
  DataTableCellEditCommitPayload,
  DataTableRowEditCommitPayload,
  DataTableSearchChangePayload,
  DataTableColumnSearchChangePayload,
  DataTableHistoryChangePayload,
  DataTableViewState,
  DataTableRangeChangePayload,
  DataTableRowActivatePayload,
  DataTableVisibleRangeChangePayload,
  DataTableCellsChangedOp,
  DataTableLabels,
  DataTableLabelsInput,
  DataTableRowClass,
  GroupBarLabels,
  FilterSelectLabels,
  FilterNumberRangeLabels,
  DataTableSelectionMode,
  DataTableInteractionMode,
  DataTableVirtual,
  DataTableColumnPin,
  DataTableColumnPinInput,
  DataTableEditorType,
  DataTableColumnAlign,
  DataTableEditorOption,
  DataTableGetRowId,
  DataTableGetSubRows,
  DataTableValidate,
  DataTableFilterFn,
  DataTableSortingFn,
  DataTableAggregationFn,
  DataTableColumnOptions,
  DataTableLeafColumnConfig,
  DataTableGroupColumnConfig,
  DataTableColumnConfig,
];

// Literal unions on the enum props (A-03).
import type { DataTable, Column } from "@rozie-ui/data-table-lit";
type SelT = DataTable["selectionMode"]; type InterT = DataTable["interactionMode"]; type VirtT = DataTable["virtual"];
type EdT = Column["editor"]; type AlT = Column["align"]; type PinT = Column["pinned"];
// @ts-expect-error — not a selection mode
export const badSel: SelT = 'multi';
// @ts-expect-error — not an interaction mode
export const badInteraction: InterT = 'cell';
// @ts-expect-error — not a windowing mode
export const badVirt: VirtT = 'diagonal';
// @ts-expect-error — closed editor union
export const badEditor: EdT = 'color';
// @ts-expect-error — not an alignment
export const badAlign: AlT = 'left';
export const okSel: SelT = 'multiple';
export const okVirt: VirtT = true;
export const okVirtMode: VirtT = 'both';
export const okLegacyPin: PinT = 'left'; // deprecated but typed
export const okPin: PinT = 'end';

// State slices, `columns` and the function props (A-04): each two-way slice is table-core 9's
// own state type in and out; `columns` and the column functions carry the public config types.
export type SliceTypes = [
  Expect<Same<NonNullable<DataTable['pagination']>, PaginationState>>,
  Expect<Same<RozieDataTableEventMap['pagination-change']['detail'], PaginationState>>,
  Expect<Same<NonNullable<DataTable['sorting']>, SortingState>>,
  Expect<Same<RozieDataTableEventMap['sorting-change']['detail'], SortingState>>,
  Expect<Same<NonNullable<DataTable['columnFilters']>, ColumnFiltersState>>,
  Expect<Same<RozieDataTableEventMap['column-filters-change']['detail'], ColumnFiltersState>>,
  Expect<Same<NonNullable<DataTable['rowSelection']>, RowSelectionState>>,
  Expect<Same<RozieDataTableEventMap['row-selection-change']['detail'], RowSelectionState>>,
  Expect<Same<NonNullable<DataTable['expanded']>, ExpandedState>>,
  Expect<Same<RozieDataTableEventMap['expanded-change']['detail'], ExpandedState>>,
  Expect<Same<NonNullable<DataTable['grouping']>, GroupingState>>,
  Expect<Same<RozieDataTableEventMap['grouping-change']['detail'], GroupingState>>,
  Expect<Same<NonNullable<DataTable['columnVisibility']>, ColumnVisibilityState>>,
  Expect<Same<RozieDataTableEventMap['column-visibility-change']['detail'], ColumnVisibilityState>>,
  Expect<Same<NonNullable<DataTable['columnSizing']>, ColumnSizingState>>,
  Expect<Same<RozieDataTableEventMap['column-sizing-change']['detail'], ColumnSizingState>>,
  Expect<Same<NonNullable<DataTable['columnOrder']>, ColumnOrderState>>,
  Expect<Same<RozieDataTableEventMap['column-order-change']['detail'], ColumnOrderState>>,
  Expect<Same<NonNullable<DataTable['columnPinning']>, ColumnPinningState>>,
  Expect<Same<RozieDataTableEventMap['column-pinning-change']['detail'], ColumnPinningState>>,
  Expect<Same<NonNullable<DataTable['columns']>, DataTableColumnConfig[]>>,
  Expect<Same<NonNullable<DataTable['getRowId']>, DataTableGetRowId>>,
  Expect<Same<NonNullable<DataTable['getSubRows']>, DataTableGetSubRows>>,
  Expect<Same<NonNullable<Column['filterFn']>, DataTableFilterFn>>,
  Expect<Same<NonNullable<Column['sortingFn']>, DataTableSortingFn>>,
  Expect<Same<NonNullable<Column['aggregationFn']>, DataTableAggregationFn>>,
  Expect<Same<NonNullable<Column['validate']>, DataTableValidate>>,
  Expect<Same<NonNullable<Column['editorOptions']>, DataTableEditorOption[]>>,
];
// @ts-expect-error — typo in a column key
export const badCol: NonNullable<DataTable['columns']> = [{ feild: 'name' }];
// @ts-expect-error — a group header needs an `id` or a `header` (the runtime drops it otherwise)
export const badGroup: NonNullable<DataTable['columns']> = [{ columns: [{ field: 'name' }] }];
// @ts-expect-error — a data column cannot carry `columns` (the runtime would read it as a group)
export const badLeafCols: DataTableLeafColumnConfig = { field: 'name', columns: [] };
// @ts-expect-error — `field` + `columns` is neither a data column nor a group header
export const badMixed: NonNullable<DataTable['columns']> = [{ field: 'name', columns: [{ field: 'a' }] }];
export const okCols: NonNullable<DataTable['columns']> = [{ field: 'name', header: 'Name', editor: 'select', editorOptions: [{ value: 1, label: 'One' }] }, { header: 'Who', columns: [{ field: 'a' }] }, { id: 'g2', columns: [{ id: 'x' }] }];
// @ts-expect-error — validate must return true | string
export const badValidate: NonNullable<Column['validate']> = () => 42;
// @ts-expect-error — not a table-core filter rule name
export const badFilterFn: NonNullable<Column['filterFn']> = 'contains';
// @ts-expect-error — editor options are `{ value, label }`
export const badOptions: NonNullable<Column['editorOptions']> = [{ value: 1 }];
// @ts-expect-error — getRowId returns a string or a number
export const badRowId: NonNullable<DataTable['getRowId']> = () => ({});
export const okRowId: NonNullable<DataTable['getRowId']> = (r) => String(r.id);
// @ts-expect-error — a pagination slice is `{ pageIndex, pageSize }`
export const badPage: NonNullable<DataTable['pagination']> = { page: 1 };
declare const el: DataTable;
// @ts-expect-error — scrollToRow takes a number
el.scrollToRow('abc');
el.scrollToRow(3, { align: 'center', behavior: 'smooth' });
// The `pagination-change` event carries the slice; the property takes it back.
el.addEventListener('pagination-change', (e) => { el.pagination = e.detail; });
// @ts-expect-error — not a windowing mode
el.virtual = 'diagonal';
el.pinColumn('name', 'left'); // legacy side, still typed
el.pinColumn('name', 'end');
// @ts-expect-error — not a pin side
el.pinColumn('name', 'middle');
