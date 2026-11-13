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
