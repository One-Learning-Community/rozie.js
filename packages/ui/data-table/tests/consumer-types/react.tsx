/**
 * Strict-TS consumer of @rozie-ui/data-table-react (spec §9): every public type is
 * importable from the package root, the uncontrolled `defaultData` form typechecks
 * without `data`, and each public slot-context type is the type the render prop is
 * really called with.
 */
import {
  DataTable,
  Column,
  type DataTableProps,
  type DataTableHandle,
  type ColumnProps,
  type EditorTextProps,
  type EditorNumberProps,
  type EditorSelectProps,
  type EditorCheckboxProps,
  type EditorDateProps,
  type FilterTextProps,
  type FilterNumberRangeProps,
  type FilterSelectProps,
  type GroupBarProps,
  type DetailPanelProps,
  type DataTableToolbarSlotContext,
  type DataTableGroupBarSlotContext,
  type DataTableSelectAllSlotContext,
  type DataTablePlaceholderSlotContext,
  type DataTableSelectCellSlotContext,
  type DataTableDetailSlotContext,
  type DataTablePagerSlotContext,
  type DataTableColHeaderSlotContext,
  type DataTableFilterSlotContext,
  type DataTableCellSlotContext,
  type DataTableEditorSlotContext,
  type DataTableActiveCell,
  type DataTableCellPosition,
  type DataTableRange,
  type DataTableGroupableColumn,
  type DataTableCellChange,
  type DataTableCellEditCommitPayload,
  type DataTableRowEditCommitPayload,
  type DataTableSearchChangePayload,
  type DataTableColumnSearchChangePayload,
  type DataTableHistoryChangePayload,
  type DataTableViewState,
  type DataTableRangeChangePayload,
  type DataTableRowActivatePayload,
  type DataTableVisibleRangeChangePayload,
  type DataTableCellsChangedOp,
  type DataTableLabels,
  type DataTableLabelsInput,
  type DataTableRowClass,
  type GroupBarLabels,
  type FilterSelectLabels,
  type FilterNumberRangeLabels,
  type DataTableSelectionMode,
  type DataTableInteractionMode,
  type DataTableVirtual,
  type DataTableColumnPin,
  type DataTableColumnPinInput,
  type DataTableEditorType,
  type DataTableColumnAlign,
  type DataTableEditorOption,
  type DataTableGetRowId,
  type DataTableGetSubRows,
  type DataTableValidate,
  type DataTableFilterFn,
  type DataTableSortingFn,
  type DataTableAggregationFn,
  type DataTableColumnOptions,
  type DataTableLeafColumnConfig,
  type DataTableGroupColumnConfig,
  type DataTableColumnConfig,
} from '@rozie-ui/data-table-react';
import type { CtxOf, Expect, Same } from './assert';
import type { ColumnVisibilityState, RowSelectionState } from '@tanstack/table-core';

const rows = [{ id: 1, name: 'Ada' }];
const cols = [{ field: 'name', header: 'Name' }];

// The uncontrolled form: `defaultData` alone, no `data`.
export const uncontrolled = <DataTable defaultData={rows} columns={cols} />;
// The controlled form still typechecks.
export const controlled = <DataTable data={rows} onDataChange={() => {}} columns={cols} />;

const labels: DataTableLabelsInput = { search: 'Suchen', pageStatus: (p, n) => `${p}/${n}` };
// `null` on any key keeps the English default (DataTableLabelsInput allows it explicitly).
export const nullLabels: DataTableLabelsInput = { prev: null, pageStatus: null };
const op: DataTableCellsChangedOp = 'paste';
const rowClass: DataTableRowClass = (_row, i) => (i % 2 ? 'odd' : undefined);
const onActive = (cell: DataTableActiveCell) => cell.isHeader;
const onSearch = (p: DataTableSearchChangePayload): string => p;
const onColumnFilter = (p: DataTableColumnSearchChangePayload): Array<{ id: string; value: unknown }> => p;
export const full = (
  <DataTable
    defaultData={rows}
    labels={labels}
    rowClass={rowClass}
    onActiveCellChange={onActive}
    onSearchChange={onSearch}
    onColumnSearchChange={onColumnFilter}
    renderCell={(ctx: DataTableCellSlotContext) => String(ctx.value)}
    renderToolbar={(ctx: DataTableToolbarSlotContext) => ctx.globalFilter}
    renderPager={(ctx: DataTablePagerSlotContext) => ctx.pageIndex}
  />
);

type P = DataTableProps;
export type SlotContextsMatch = [
  Expect<Same<DataTableToolbarSlotContext, CtxOf<NonNullable<P['renderToolbar']>>>>,
  Expect<Same<DataTableGroupBarSlotContext, CtxOf<NonNullable<P['renderGroupBar']>>>>,
  Expect<Same<DataTableSelectAllSlotContext, CtxOf<NonNullable<P['renderSelectAll']>>>>,
  Expect<Same<DataTablePlaceholderSlotContext, CtxOf<NonNullable<P['renderPlaceholder']>>>>,
  Expect<Same<DataTableSelectCellSlotContext, CtxOf<NonNullable<P['renderSelectCell']>>>>,
  Expect<Same<DataTableDetailSlotContext, CtxOf<NonNullable<P['renderDetail']>>>>,
  Expect<Same<DataTablePagerSlotContext, CtxOf<NonNullable<P['renderPager']>>>>,
  Expect<Same<DataTableColHeaderSlotContext, CtxOf<NonNullable<P['renderColHeader']>>>>,
  Expect<Same<DataTableFilterSlotContext, CtxOf<NonNullable<P['renderFilter']>>>>,
  Expect<Same<DataTableCellSlotContext, CtxOf<NonNullable<P['renderCell']>>>>,
  Expect<Same<DataTableEditorSlotContext, CtxOf<NonNullable<P['renderEditor']>>>>,
  // The drop-in label types are built from the public DataTableLabels (null keeps the default).
  Expect<Same<GroupBarLabels, { [K in 'groupBy' | 'activeGrouping' | 'groupDropHint' | 'groupToken' | 'removeGrouping' | 'clearGrouping']?: DataTableLabels[K] | null }>>,
  Expect<Same<FilterSelectLabels, { [K in 'filterAll']?: DataTableLabels[K] | null }>>,
  Expect<Same<FilterNumberRangeLabels, { [K in 'rangeMin' | 'rangeMax']?: DataTableLabels[K] | null }>>,
  Expect<Same<DataTableLabelsInput, { [K in keyof DataTableLabels]?: DataTableLabels[K] | null }>>,
  // `data` is optional.
  Expect<Same<undefined extends P['data'] ? true : false, true>>,
];

export type Named = [
  DataTableHandle, ColumnProps, EditorTextProps, EditorNumberProps, EditorSelectProps,
  EditorCheckboxProps, EditorDateProps, FilterTextProps, FilterNumberRangeProps, FilterSelectProps,
  GroupBarProps, DetailPanelProps, DataTableCellPosition, DataTableRange, DataTableGroupableColumn,
  DataTableCellChange, DataTableCellEditCommitPayload, DataTableRowEditCommitPayload,
  DataTableHistoryChangePayload, DataTableViewState, DataTableRangeChangePayload,
  DataTableRowActivatePayload, DataTableVisibleRangeChangePayload, DataTableLabels,
  GroupBarLabels, FilterSelectLabels, FilterNumberRangeLabels,
  DataTableSelectionMode, DataTableInteractionMode, DataTableVirtual, DataTableColumnPin, DataTableColumnPinInput, DataTableEditorType, DataTableColumnAlign,
  DataTableEditorOption, DataTableGetRowId, DataTableGetSubRows, DataTableValidate, DataTableFilterFn, DataTableSortingFn,
  DataTableAggregationFn, DataTableColumnOptions, DataTableLeafColumnConfig, DataTableGroupColumnConfig, DataTableColumnConfig,
];
export { op };

// table-core 9 state types the public surface names: `VisibilityState` became
// `ColumnVisibilityState` (same shape), and `RowSelectionState` narrowed to `Record<string, true>`.
export const vis: ColumnVisibilityState = { a: false };
// @ts-expect-error — a selection map holds `true` only.
export const sel: RowSelectionState = { a: false };

// Literal unions on the enum props (A-03).
// @ts-expect-error — not a selection mode
export const badSel = <DataTable defaultData={rows} selectionMode="multi" />;
// @ts-expect-error — not an interaction mode
export const badInteraction = <DataTable defaultData={rows} interactionMode="cell" />;
// @ts-expect-error — not a windowing mode
export const badVirt = <DataTable defaultData={rows} virtual="diagonal" />;
// @ts-expect-error — closed editor union
export const badEditor = <Column field="a" editor="color" />;
// @ts-expect-error — not an alignment
export const badAlign = <Column field="a" align="left" />;
export const okSel = <DataTable defaultData={rows} selectionMode="multiple" interactionMode="grid" virtual="both" />;
export const okLegacyPin = <Column field="a" pinned="left" />; // deprecated but typed
export const okPin = <Column field="a" pinned="end" />;
export const okVirt = <DataTable defaultData={rows} virtual />; // bare boolean still fine
