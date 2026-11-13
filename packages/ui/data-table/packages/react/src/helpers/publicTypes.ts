// publicTypes.ts — the public types of the table's enum-like props and of a `columns` config
// entry. Types only: this module has no runtime code, and its one import is type-only, so it
// adds nothing to a leaf's bundle. DataTable.rozie's `<types>` block re-exports every name, so
// each leaf's package root exports them; Column.rozie's `<types>` imports the ones its props use.
//
// Each union mirrors the runtime list that decides what the table accepts, and a source-level
// type gate (tests/consumer-types/public-types-source.ts) holds them equal:
//   - the keys of the whole DataTableColumnConfig union (leaf and group members) ↔
//     KNOWN_COLUMN_KEYS,
//   - DataTableEditorType ↔ EDITOR_KINDS (both lists live in columnDefUtils.ts),
//   - the built-in rule names ↔ table-core 9's own BuiltIn* unions.
import type { BuiltInAggregationFn, BuiltInFilterFn, BuiltInSortFn } from '@tanstack/table-core'

/** The `selectionMode` prop. */
export type DataTableSelectionMode = 'none' | 'single' | 'multiple'
/** The `interactionMode` prop: `'grid'` turns on roving cell focus, keyboard navigation and editing. */
export type DataTableInteractionMode = 'table' | 'grid'
/** The `virtual` prop: `true` is the same as `'rows'`. */
export type DataTableVirtual = boolean | 'rows' | 'columns' | 'both'
/** A pinned side. `'start'` / `'end'` are logical edges: under `dir="rtl"` the start rail is on the right. */
export type DataTableColumnPin = 'start' | 'end'
/** Input form: '' = unpinned; 'left'/'right' deprecated aliases (removed in 2.0). */
export type DataTableColumnPinInput = '' | DataTableColumnPin | 'left' | 'right'
/** A column's editor: a built-in input, or `'custom'` for an `#editor` slot fill. */
export type DataTableEditorType = 'text' | 'number' | 'select' | 'checkbox' | 'date' | 'custom'
/** A column's cell alignment. `''` keeps the stylesheet's alignment. */
export type DataTableColumnAlign = '' | 'start' | 'center' | 'end'
/** One option of a `select` editor. */
export type DataTableEditorOption = { value: any; label: string }
/** The `getRowId` prop: a row's stable id. `originalRow` is the original data object. */
export type DataTableGetRowId = (originalRow: any, index: number, parentRow?: any) => string | number
/** The `getSubRows` prop: a row's child rows, for tree data. */
export type DataTableGetSubRows = (originalRow: any, index: number) => any[] | undefined
/** A column's validator: `true` accepts the value, a string is the error message. `row` is the original data object. */
export type DataTableValidate = (value: any, row: any) => true | string
/** A column's filter rule: a table-core built-in name, `'auto'` (table-core picks by value type), or a function over the cell value. `row` is the original data object. */
export type DataTableFilterFn = 'auto' | BuiltInFilterFn | ((value: any, filterValue: any, row: any) => boolean)
/** A column's sort rule: a table-core built-in name, `'auto'` (table-core picks by value type), or an ascending comparator over the cell values. `rowA` / `rowB` are the original data objects. */
export type DataTableSortingFn = 'auto' | BuiltInSortFn | ((a: any, b: any, rowA: any, rowB: any) => number)
/** A column's group-header aggregation: a table-core built-in name, `'auto'` (table-core picks by value type), or a function. */
export type DataTableAggregationFn = 'auto' | BuiltInAggregationFn | ((columnId: string, leafRows: any[], childRows: any[]) => any)

/** The options a leaf column takes, as a `columns` entry or as `<Column>` props. */
export interface DataTableColumnOptions {
  header?: string
  sortable?: boolean
  filterable?: boolean
  filterFn?: DataTableFilterFn | null
  sortingFn?: DataTableSortingFn | null
  pinned?: DataTableColumnPinInput
  width?: number | string
  minWidth?: number | null
  maxWidth?: number | null
  align?: DataTableColumnAlign
  disableResize?: boolean
  disableHiding?: boolean
  disablePinning?: boolean
  disableGrouping?: boolean
  aggregationFn?: DataTableAggregationFn | null
  editable?: boolean
  editor?: DataTableEditorType
  editorOptions?: DataTableEditorOption[]
  validate?: DataTableValidate | null
}
/**
 * A data column in the `columns` prop. It needs a `field` or an `id`; the id defaults to the field.
 * It never carries `columns`: the table reads any entry with a `columns` array as a group header.
 */
export type DataTableLeafColumnConfig = DataTableColumnOptions & { columns?: never } & ({ field: string; id?: string } | { id: string; field?: string })
/**
 * A group header in the `columns` prop: its `columns` render under one spanning header cell. It
 * needs an `id` or a `header` (a group with neither is dropped); without an `id`, the table
 * derives a stable one from the child column ids.
 */
export type DataTableGroupColumnConfig = { columns: DataTableColumnConfig[] } & ({ id: string; header?: string } | { header: string; id?: string })
/** One entry of the `columns` prop. */
export type DataTableColumnConfig = DataTableLeafColumnConfig | DataTableGroupColumnConfig
