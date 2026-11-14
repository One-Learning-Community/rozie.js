/**
 * Strict-TS consumer of @rozie-ui/data-table-angular (spec §9): every public type the target
 * can express is importable from the package root. Angular has no props interface (inputs live on the class) and its ng-template contexts are not public, so this checks the shared names only.
 */
import type {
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
} from '@rozie-ui/data-table-angular';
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
import type { DataTable, Column } from "@rozie-ui/data-table-angular";
type In<S> = S extends () => infer T ? T : never;
type SelT = In<DataTable["selectionMode"]>; type InterT = In<DataTable["interactionMode"]>; type VirtT = In<DataTable["virtual"]>;
type EdT = In<Column["editor"]>; type AlT = In<Column["align"]>; type PinT = In<Column["pinned"]>;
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
type Out<O> = O extends { emit(value: infer T): void } ? T : never;
export type SliceTypes = [
  Expect<Same<In<DataTable['pagination']>, PaginationState>>,
  Expect<Same<Out<DataTable['paginationChange']>, PaginationState>>,
  Expect<Same<In<DataTable['sorting']>, SortingState>>,
  Expect<Same<Out<DataTable['sortingChange']>, SortingState>>,
  Expect<Same<In<DataTable['columnFilters']>, ColumnFiltersState>>,
  Expect<Same<Out<DataTable['columnFiltersChange']>, ColumnFiltersState>>,
  Expect<Same<In<DataTable['rowSelection']>, RowSelectionState>>,
  Expect<Same<Out<DataTable['rowSelectionChange']>, RowSelectionState>>,
  Expect<Same<In<DataTable['expanded']>, ExpandedState>>,
  Expect<Same<Out<DataTable['expandedChange']>, ExpandedState>>,
  Expect<Same<In<DataTable['grouping']>, GroupingState>>,
  Expect<Same<Out<DataTable['groupingChange']>, GroupingState>>,
  Expect<Same<In<DataTable['columnVisibility']>, ColumnVisibilityState>>,
  Expect<Same<Out<DataTable['columnVisibilityChange']>, ColumnVisibilityState>>,
  Expect<Same<In<DataTable['columnSizing']>, ColumnSizingState>>,
  Expect<Same<Out<DataTable['columnSizingChange']>, ColumnSizingState>>,
  Expect<Same<In<DataTable['columnOrder']>, ColumnOrderState>>,
  Expect<Same<Out<DataTable['columnOrderChange']>, ColumnOrderState>>,
  Expect<Same<In<DataTable['columnPinning']>, ColumnPinningState>>,
  Expect<Same<Out<DataTable['columnPinningChange']>, ColumnPinningState>>,
  Expect<Same<In<DataTable['columns']>, DataTableColumnConfig[]>>,
  Expect<Same<In<DataTable['getRowId']>, DataTableGetRowId | null>>,
  Expect<Same<In<DataTable['getSubRows']>, DataTableGetSubRows | null>>,
  Expect<Same<In<Column['filterFn']>, DataTableFilterFn | null>>,
  Expect<Same<In<Column['sortingFn']>, DataTableSortingFn | null>>,
  Expect<Same<In<Column['aggregationFn']>, DataTableAggregationFn | null>>,
  Expect<Same<In<Column['validate']>, DataTableValidate | null>>,
  Expect<Same<In<Column['editorOptions']>, DataTableEditorOption[]>>,
];
// A `default: null` prop keeps `| null` in the published type, and a two-way prop's bound
// input takes `undefined` (unbound), so `[pagination]="maybe"` compiles. The leaves build
// with `strict: false`; before the emitter annotated its fields, the `.d.ts` dropped both.
export type NullabilityTypes = [
  Expect<Same<In<DataTable['__rozieModelIn_pagination']>, PaginationState | undefined>>,
  Expect<Same<In<DataTable['__rozieModelIn_sorting']>, SortingState | undefined>>,
  Expect<Same<In<DataTable['rowClass']>, DataTableRowClass | null>>,
  Expect<Same<In<DataTable['rowCount']>, number | null>>,
];
// @ts-expect-error — typo in a column key
export const badCol: NonNullable<In<DataTable['columns']>> = [{ feild: 'name' }];
// @ts-expect-error — a group header needs an `id` or a `header` (the runtime drops it otherwise)
export const badGroup: NonNullable<In<DataTable['columns']>> = [{ columns: [{ field: 'name' }] }];
// @ts-expect-error — a data column cannot carry `columns` (the runtime would read it as a group)
export const badLeafCols: DataTableLeafColumnConfig = { field: 'name', columns: [] };
// @ts-expect-error — `field` + `columns` is neither a data column nor a group header
export const badMixed: NonNullable<In<DataTable['columns']>> = [{ field: 'name', columns: [{ field: 'a' }] }];
export const okCols: NonNullable<In<DataTable['columns']>> = [{ field: 'name', header: 'Name', editor: 'select', editorOptions: [{ value: 1, label: 'One' }] }, { header: 'Who', columns: [{ field: 'a' }] }, { id: 'g2', columns: [{ id: 'x' }] }];
// @ts-expect-error — validate must return true | string
export const badValidate: NonNullable<In<Column['validate']>> = () => 42;
// @ts-expect-error — not a table-core filter rule name
export const badFilterFn: NonNullable<In<Column['filterFn']>> = 'contains';
// @ts-expect-error — editor options are `{ value, label }`
export const badOptions: NonNullable<In<Column['editorOptions']>> = [{ value: 1 }];
// @ts-expect-error — getRowId returns a string or a number
export const badRowId: NonNullable<In<DataTable['getRowId']>> = () => ({});
export const okRowId: NonNullable<In<DataTable['getRowId']>> = (r) => String(r.id);
// @ts-expect-error — a pagination slice is `{ pageIndex, pageSize }`
export const badPage: NonNullable<In<DataTable['pagination']>> = { page: 1 };
declare const dt: DataTable;
// @ts-expect-error — scrollToRow takes a number
dt.scrollToRow('abc');
dt.scrollToRow(3, { align: 'center', behavior: 'smooth' });
// The `paginationChange` output emits the state type a `signal<PaginationState>` setter takes.
declare const setPage: (v: PaginationState) => void;
dt.paginationChange.subscribe(setPage);
dt.pinColumn('name', 'left'); // legacy side, still typed
dt.pinColumn('name', 'end');
// @ts-expect-error — not a pin side
dt.pinColumn('name', 'middle');
