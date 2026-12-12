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
import { useState } from 'react';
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

// State slices, `columns` and the function props (A-04): each two-way slice is table-core 9's
// own state type in and out, so a `useState<…State>` setter is the change handler as-is.
function Controlled() {
  const [p, setP] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [s, setS] = useState<SortingState>([]);
  const [e, setE] = useState<ExpandedState>({});
  const [g, setG] = useState<GroupingState>([]);
  const [pin, setPin] = useState<ColumnPinningState>({ start: [], end: [] });
  const [f, setF] = useState<ColumnFiltersState>([]);
  const [rs, setRs] = useState<RowSelectionState>({});
  const [cv, setCv] = useState<ColumnVisibilityState>({});
  const [cz, setCz] = useState<ColumnSizingState>({});
  const [co, setCo] = useState<ColumnOrderState>([]);
  return (
    <DataTable
      defaultData={rows}
      pagination={p} onPaginationChange={setP}
      sorting={s} onSortingChange={setS}
      expanded={e} onExpandedChange={setE}
      grouping={g} onGroupingChange={setG}
      columnPinning={pin} onColumnPinningChange={setPin}
      columnFilters={f} onColumnFiltersChange={setF}
      rowSelection={rs} onRowSelectionChange={setRs}
      columnVisibility={cv} onColumnVisibilityChange={setCv}
      columnSizing={cz} onColumnSizingChange={setCz}
      columnOrder={co} onColumnOrderChange={setCo}
      columns={[{ field: 'name', header: 'Name', editor: 'select', editorOptions: [{ value: 1, label: 'One' }] }]}
      getRowId={(r) => String(r.id)}
      getSubRows={(r) => r.children}
    />
  );
}
export { Controlled };
export type SliceTypes = [
  Expect<Same<NonNullable<P['pagination']>, PaginationState>>,
  Expect<Same<NonNullable<P['defaultPagination']>, PaginationState>>,
  Expect<Same<Parameters<NonNullable<P['onPaginationChange']>>[0], PaginationState>>,
  Expect<Same<NonNullable<P['sorting']>, SortingState>>,
  Expect<Same<NonNullable<P['columnFilters']>, ColumnFiltersState>>,
  Expect<Same<NonNullable<P['rowSelection']>, RowSelectionState>>,
  Expect<Same<NonNullable<P['expanded']>, ExpandedState>>,
  Expect<Same<NonNullable<P['grouping']>, GroupingState>>,
  Expect<Same<NonNullable<P['columnVisibility']>, ColumnVisibilityState>>,
  Expect<Same<NonNullable<P['columnSizing']>, ColumnSizingState>>,
  Expect<Same<NonNullable<P['columnOrder']>, ColumnOrderState>>,
  Expect<Same<NonNullable<P['columnPinning']>, ColumnPinningState>>,
  Expect<Same<NonNullable<P['columns']>, DataTableColumnConfig[]>>,
  Expect<Same<NonNullable<P['getRowId']>, DataTableGetRowId>>,
  Expect<Same<NonNullable<P['getSubRows']>, DataTableGetSubRows>>,
  Expect<Same<NonNullable<ColumnProps['filterFn']>, DataTableFilterFn>>,
  Expect<Same<NonNullable<ColumnProps['sortingFn']>, DataTableSortingFn>>,
  Expect<Same<NonNullable<ColumnProps['aggregationFn']>, DataTableAggregationFn>>,
  Expect<Same<NonNullable<ColumnProps['validate']>, DataTableValidate>>,
  Expect<Same<NonNullable<ColumnProps['editorOptions']>, DataTableEditorOption[]>>,
];
// @ts-expect-error — typo in a column key
export const badCol = <DataTable defaultData={rows} columns={[{ feild: 'name' }]} />;
// @ts-expect-error — a group header needs an `id` or a `header` (the runtime drops it otherwise)
export const badGroup = <DataTable defaultData={rows} columns={[{ columns: [{ field: 'name' }] }]} />;
// @ts-expect-error — a data column cannot carry `columns` (the runtime would read it as a group)
export const badLeafCols: DataTableLeafColumnConfig = { field: 'name', columns: [] };
// @ts-expect-error — `field` + `columns` is neither a data column nor a group header
export const badMixed = <DataTable defaultData={rows} columns={[{ field: 'name', columns: [{ field: 'a' }] }]} />;
export const okGroup = <DataTable defaultData={rows} columns={[{ header: 'Who', columns: [{ field: 'name' }] }, { id: 'g2', columns: [{ id: 'x' }] }]} />;
// @ts-expect-error — validate must return true | string
export const badValidate = <Column field="a" validate={() => 42} />;
// @ts-expect-error — not a table-core filter rule name
export const badFilterFn = <Column field="a" filterFn="contains" />;
// @ts-expect-error — editor options are `{ value, label }`
export const badOptions = <Column field="a" editorOptions={[{ value: 1 }]} />;
// @ts-expect-error — getRowId returns a string or a number
export const badRowId = <DataTable defaultData={rows} getRowId={() => ({})} />;
// @ts-expect-error — a pagination slice is `{ pageIndex, pageSize }`
export const badPage = <DataTable defaultData={rows} pagination={{ page: 1 }} />;
// A `columns` array held in a const: annotate it, or check it with `satisfies`, so its literal
// values (`editor`, `align`, `pinned`, rule names) keep their union types.
const annotatedCols: DataTableColumnConfig[] = [{ field: 'name', editor: 'select', align: 'end', pinned: 'start', filterFn: 'equals', sortingFn: 'text', aggregationFn: 'count' }];
export const okAnnotatedCols = <DataTable defaultData={rows} columns={annotatedCols} />;
const satisfiedCols = [{ field: 'name', editor: 'select', align: 'end', pinned: 'start' }] satisfies DataTableColumnConfig[];
export const okSatisfiedCols = <DataTable defaultData={rows} columns={satisfiedCols} />;
// Unannotated, TypeScript widens `editor: 'select'` to `string` (the documented migration case).
const widenedCols = [{ field: 'name', editor: 'select' }];
// @ts-expect-error — widened `editor: string` is not a DataTableEditorType; annotate or use `satisfies`
export const badWidenedCols = <DataTable defaultData={rows} columns={widenedCols} />;
declare const ref: { current: DataTableHandle | null };
// @ts-expect-error — scrollToRow takes a number
ref.current?.scrollToRow('abc');
ref.current?.scrollToRow(3, { align: 'center', behavior: 'smooth' });
ref.current?.pinColumn('name', 'left'); // legacy side, still typed
// @ts-expect-error — not a pin side
ref.current?.pinColumn('name', 'middle');

// 0.11.0 `typedText`: the #editor scope forwards whole to the text/number drop-ins (the docs'
// spread form), typedText included, and both sides agree on its type.
export type EditorScopeSpreadsIntoDropins = [
  Expect<[DataTableEditorSlotContext] extends [EditorTextProps] ? true : false>,
  Expect<[DataTableEditorSlotContext] extends [EditorNumberProps] ? true : false>,
  Expect<Same<DataTableEditorSlotContext['typedText'], string | null>>,
  Expect<Same<NonNullable<EditorTextProps['typedText']>, string>>,
  Expect<Same<NonNullable<EditorNumberProps['typedText']>, string>>,
];
