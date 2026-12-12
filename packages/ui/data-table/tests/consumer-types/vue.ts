/**
 * Strict-TS consumer of @rozie-ui/data-table-vue (spec §9): every public type the target
 * can express is importable from the package root. Vue: scoped slots are typed by defineSlots.
 */
import { DataTable } from '@rozie-ui/data-table-vue';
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
} from '@rozie-ui/data-table-vue';
import type { CtxOf, Expect, Same } from './assert';
import { ref } from 'vue';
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

type Slots = InstanceType<typeof DataTable>['$slots'];
export type DataOptional = Expect<Same<undefined extends DataTableProps['data'] ? true : false, true>>;
export type SlotContextsMatch = [
  Expect<Same<DataTableToolbarSlotContext, CtxOf<Slots['toolbar']>>>,
  Expect<Same<DataTableGroupBarSlotContext, CtxOf<Slots['groupBar']>>>,
  Expect<Same<DataTableSelectAllSlotContext, CtxOf<Slots['selectAll']>>>,
  Expect<Same<DataTablePlaceholderSlotContext, CtxOf<Slots['placeholder']>>>,
  Expect<Same<DataTableSelectCellSlotContext, CtxOf<Slots['selectCell']>>>,
  Expect<Same<DataTableDetailSlotContext, CtxOf<Slots['detail']>>>,
  Expect<Same<DataTablePagerSlotContext, CtxOf<Slots['pager']>>>,
  Expect<Same<DataTableColHeaderSlotContext, CtxOf<Slots['colHeader']>>>,
  Expect<Same<DataTableFilterSlotContext, CtxOf<Slots['filter']>>>,
  Expect<Same<DataTableCellSlotContext, CtxOf<Slots['cell']>>>,
  Expect<Same<DataTableEditorSlotContext, CtxOf<Slots['editor']>>>,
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
// Vue prints `true | (T)` for a Boolean-typed prop; `true` and every mode string stay assignable.
export type VirtTrueAdmitted = Expect<Same<true extends NonNullable<DataTableProps['virtual']> ? true : false, true>>;

// State slices, `columns` and the function props (A-04): each two-way slice is table-core 9's
// own state type in and out; `columns` and the column functions carry the public config types.
export type SliceTypes = [
  Expect<Same<NonNullable<DataTableProps['pagination']>, PaginationState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onUpdate:pagination']>>[0], PaginationState>>,
  Expect<Same<NonNullable<DataTableProps['sorting']>, SortingState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onUpdate:sorting']>>[0], SortingState>>,
  Expect<Same<NonNullable<DataTableProps['columnFilters']>, ColumnFiltersState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onUpdate:columnFilters']>>[0], ColumnFiltersState>>,
  Expect<Same<NonNullable<DataTableProps['rowSelection']>, RowSelectionState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onUpdate:rowSelection']>>[0], RowSelectionState>>,
  Expect<Same<NonNullable<DataTableProps['expanded']>, ExpandedState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onUpdate:expanded']>>[0], ExpandedState>>,
  Expect<Same<NonNullable<DataTableProps['grouping']>, GroupingState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onUpdate:grouping']>>[0], GroupingState>>,
  Expect<Same<NonNullable<DataTableProps['columnVisibility']>, ColumnVisibilityState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onUpdate:columnVisibility']>>[0], ColumnVisibilityState>>,
  Expect<Same<NonNullable<DataTableProps['columnSizing']>, ColumnSizingState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onUpdate:columnSizing']>>[0], ColumnSizingState>>,
  Expect<Same<NonNullable<DataTableProps['columnOrder']>, ColumnOrderState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onUpdate:columnOrder']>>[0], ColumnOrderState>>,
  Expect<Same<NonNullable<DataTableProps['columnPinning']>, ColumnPinningState>>,
  Expect<Same<Parameters<NonNullable<DataTableProps['onUpdate:columnPinning']>>[0], ColumnPinningState>>,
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
// A `columns` array held in a const: annotate it, or check it with `satisfies`, so its literal
// values (`editor`, `align`, `pinned`, rule names) keep their union types.
const annotatedCols: DataTableColumnConfig[] = [{ field: 'name', editor: 'select', align: 'end', pinned: 'start', filterFn: 'equals', sortingFn: 'text', aggregationFn: 'count' }];
export const okAnnotatedCols: DataTableProps['columns'] = annotatedCols;
const satisfiedCols = [{ field: 'name', editor: 'select', align: 'end', pinned: 'start' }] satisfies DataTableColumnConfig[];
export const okSatisfiedCols: DataTableProps['columns'] = satisfiedCols;
// Unannotated, TypeScript widens `editor: 'select'` to `string` (the documented migration case).
const widenedCols = [{ field: 'name', editor: 'select' }];
// @ts-expect-error — widened `editor: string` is not a DataTableEditorType; annotate or use `satisfies`
export const badWidenedCols: DataTableProps['columns'] = widenedCols;
// A `ref<PaginationState>` feeds `v-model:pagination`: the prop and the `update:pagination` handler both carry it.
const page = ref<PaginationState>({ pageIndex: 0, pageSize: 10 });
export const pageIn: DataTableProps['pagination'] = page.value;
export const onPage: DataTableProps['onUpdate:pagination'] = (v) => { page.value = v; };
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
