/**
 * Strict-TS consumer of @rozie-ui/data-table-solid (spec §9): every public type the target
 * can express is importable from the package root. Solid: slot render props are `<name>Slot`.
 */
import type {
  DataTableProps,
  ColumnProps,
  EditorTextProps,
  EditorNumberProps,
  EditorSelectProps,
  EditorCheckboxProps,
  EditorDateProps,
  FilterTextProps,
  FilterNumberRangeProps,
  FilterSelectProps,
  GroupBarProps,
  DetailPanelProps,
  DataTableHandle,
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
} from '@rozie-ui/data-table-solid';
import type { CtxOf, Expect, Same } from './assert';
import { createSignal } from 'solid-js';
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

export type DataOptional = Expect<Same<undefined extends DataTableProps['data'] ? true : false, true>>;
export type SlotContextsMatch = [
  Expect<Same<DataTableToolbarSlotContext, CtxOf<NonNullable<DataTableProps['toolbarSlot']>>>>,
  Expect<Same<DataTableGroupBarSlotContext, CtxOf<NonNullable<DataTableProps['groupBarSlot']>>>>,
  Expect<Same<DataTableSelectAllSlotContext, CtxOf<NonNullable<DataTableProps['selectAllSlot']>>>>,
  Expect<Same<DataTablePlaceholderSlotContext, CtxOf<NonNullable<DataTableProps['placeholderSlot']>>>>,
  Expect<Same<DataTableSelectCellSlotContext, CtxOf<NonNullable<DataTableProps['selectCellSlot']>>>>,
  Expect<Same<DataTableDetailSlotContext, CtxOf<NonNullable<DataTableProps['detailSlot']>>>>,
  Expect<Same<DataTablePagerSlotContext, CtxOf<NonNullable<DataTableProps['pagerSlot']>>>>,
  Expect<Same<DataTableColHeaderSlotContext, CtxOf<NonNullable<DataTableProps['colHeaderSlot']>>>>,
  Expect<Same<DataTableFilterSlotContext, CtxOf<NonNullable<DataTableProps['filterSlot']>>>>,
  Expect<Same<DataTableCellSlotContext, CtxOf<NonNullable<DataTableProps['cellSlot']>>>>,
  Expect<Same<DataTableEditorSlotContext, CtxOf<NonNullable<DataTableProps['editorSlot']>>>>,
];
export type Named = [
  DataTableProps,
  ColumnProps,
  EditorTextProps,
  EditorNumberProps,
  EditorSelectProps,
  EditorCheckboxProps,
  EditorDateProps,
  FilterTextProps,
  FilterNumberRangeProps,
  FilterSelectProps,
  GroupBarProps,
  DetailPanelProps,
  DataTableHandle,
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
// @ts-expect-error — not a selection mode
export const badSel: DataTableProps['selectionMode'] = 'multi';
// @ts-expect-error — not an interaction mode
export const badInteraction: DataTableProps['interactionMode'] = 'cell';
// @ts-expect-error — not a windowing mode
export const badVirt: DataTableProps['virtual'] = 'diagonal';
// @ts-expect-error — closed editor union
export const badEditor: ColumnProps['editor'] = 'color';
// @ts-expect-error — not an alignment
export const badAlign: ColumnProps['align'] = 'left';
export const okSel: DataTableProps['selectionMode'] = 'multiple';
export const okVirt: DataTableProps['virtual'] = true; // bare boolean still fine
export const okVirtMode: DataTableProps['virtual'] = 'both';
export const okLegacyPin: ColumnProps['pinned'] = 'left'; // deprecated but typed
export const okPin: ColumnProps['pinned'] = 'end';

// State slices, `columns` and the function props (A-04): each two-way slice is table-core 9's
// own state type in and out; `columns` and the column functions carry the public config types.
export type SliceTypes = [
  Expect<Same<NonNullable<DataTableProps['pagination']>, PaginationState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onPaginationChange']>>[0], PaginationState>>,
  Expect<Same<NonNullable<DataTableProps['sorting']>, SortingState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onSortingChange']>>[0], SortingState>>,
  Expect<Same<NonNullable<DataTableProps['columnFilters']>, ColumnFiltersState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onColumnFiltersChange']>>[0], ColumnFiltersState>>,
  Expect<Same<NonNullable<DataTableProps['rowSelection']>, RowSelectionState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onRowSelectionChange']>>[0], RowSelectionState>>,
  Expect<Same<NonNullable<DataTableProps['expanded']>, ExpandedState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onExpandedChange']>>[0], ExpandedState>>,
  Expect<Same<NonNullable<DataTableProps['grouping']>, GroupingState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onGroupingChange']>>[0], GroupingState>>,
  Expect<Same<NonNullable<DataTableProps['columnVisibility']>, ColumnVisibilityState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onColumnVisibilityChange']>>[0], ColumnVisibilityState>>,
  Expect<Same<NonNullable<DataTableProps['columnSizing']>, ColumnSizingState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onColumnSizingChange']>>[0], ColumnSizingState>>,
  Expect<Same<NonNullable<DataTableProps['columnOrder']>, ColumnOrderState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onColumnOrderChange']>>[0], ColumnOrderState>>,
  Expect<Same<NonNullable<DataTableProps['columnPinning']>, ColumnPinningState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onColumnPinningChange']>>[0], ColumnPinningState>>,
  Expect<Same<NonNullable<DataTableProps['columns']>, DataTableColumnConfig[]>>,
  Expect<Same<NonNullable<DataTableProps['getRowId']>, DataTableGetRowId>>,
  Expect<Same<NonNullable<DataTableProps['getSubRows']>, DataTableGetSubRows>>,
  Expect<Same<NonNullable<ColumnProps['filterFn']>, DataTableFilterFn>>,
  Expect<Same<NonNullable<ColumnProps['sortingFn']>, DataTableSortingFn>>,
  Expect<Same<NonNullable<ColumnProps['aggregationFn']>, DataTableAggregationFn>>,
  Expect<Same<NonNullable<ColumnProps['validate']>, DataTableValidate>>,
  Expect<Same<NonNullable<ColumnProps['editorOptions']>, DataTableEditorOption[]>>,
];
// @ts-expect-error — typo in a column key
export const badCol: NonNullable<DataTableProps['columns']> = [{ feild: 'name' }];
// @ts-expect-error — a group header needs an `id` or a `header` (the runtime drops it otherwise)
export const badGroup: NonNullable<DataTableProps['columns']> = [{ columns: [{ field: 'name' }] }];
// @ts-expect-error — a data column cannot carry `columns` (the runtime would read it as a group)
export const badLeafCols: DataTableLeafColumnConfig = { field: 'name', columns: [] };
// @ts-expect-error — `field` + `columns` is neither a data column nor a group header
export const badMixed: NonNullable<DataTableProps['columns']> = [{ field: 'name', columns: [{ field: 'a' }] }];
export const okCols: NonNullable<DataTableProps['columns']> = [{ field: 'name', header: 'Name', editor: 'select', editorOptions: [{ value: 1, label: 'One' }] }, { header: 'Who', columns: [{ field: 'a' }] }, { id: 'g2', columns: [{ id: 'x' }] }];
// @ts-expect-error — validate must return true | string
export const badValidate: NonNullable<ColumnProps['validate']> = () => 42;
// @ts-expect-error — not a table-core filter rule name
export const badFilterFn: NonNullable<ColumnProps['filterFn']> = 'contains';
// @ts-expect-error — editor options are `{ value, label }`
export const badOptions: NonNullable<ColumnProps['editorOptions']> = [{ value: 1 }];
// @ts-expect-error — getRowId returns a string or a number
export const badRowId: NonNullable<DataTableProps['getRowId']> = () => ({});
export const okRowId: NonNullable<DataTableProps['getRowId']> = (r) => String(r.id);
// @ts-expect-error — a pagination slice is `{ pageIndex, pageSize }`
export const badPage: NonNullable<DataTableProps['pagination']> = { page: 1 };
// A `createSignal` setter is the change handler as-is.
const [page, setPage] = createSignal<PaginationState>({ pageIndex: 0, pageSize: 10 });
const [pin, setPin] = createSignal<ColumnPinningState>({ start: [], end: [] });
export const controlled: DataTableProps = {
  pagination: page(), onPaginationChange: setPage,
  columnPinning: pin(), onColumnPinningChange: setPin,
  columns: [{ field: 'name', header: 'Name', editor: 'select', editorOptions: [{ value: 1, label: 'One' }] }],
  getRowId: (r) => String(r.id),
};
declare const handle: DataTableHandle;
// @ts-expect-error — scrollToRow takes a number
handle.scrollToRow('abc');
handle.scrollToRow(3, { align: 'center', behavior: 'smooth' });
handle.pinColumn('name', 'left'); // legacy side, still typed
// @ts-expect-error — not a pin side
handle.pinColumn('name', 'middle');

// 0.11.0 `typedText`: the #editor scope forwards whole to the text/number drop-ins (the docs'
// spread form), typedText included, and both sides agree on its type.
export type EditorScopeSpreadsIntoDropins = [
  Expect<[DataTableEditorSlotContext] extends [EditorTextProps] ? true : false>,
  Expect<[DataTableEditorSlotContext] extends [EditorNumberProps] ? true : false>,
  Expect<Same<DataTableEditorSlotContext['typedText'], string | null>>,
  Expect<Same<NonNullable<EditorTextProps['typedText']>, string>>,
  Expect<Same<NonNullable<EditorNumberProps['typedText']>, string>>,
];
