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
