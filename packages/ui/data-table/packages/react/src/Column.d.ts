import type { ReactNode } from 'react';

export interface ColumnProps {
  /**
   * The column id. Optional — defaults to `field` when omitted. Used as the key in the id-keyed registry union and in the `#cell` / `#colHeader` slot dispatch.
   */
  id?: string;
  /**
   * The row field this column reads (table-core `accessorKey`). The plain accessor value renders when the `#cell` slot falls through.
   * @example
   * <Column field="email" header="Email" />
   */
  field?: string;
  /**
   * The header label, rendered when the parent `#colHeader` slot falls through to the plain label.
   */
  header?: string;
  /**
   * Whether this column participates in click-to-sort. Default `false`. Bind `:sortable="true"` (a bare attr only coerces on Vue+Lit).
   */
  sortable?: boolean;
  /**
   * Whether this column participates in per-column filtering (the `#filter` slot / faceted filter chrome). Default `false`.
   */
  filterable?: boolean;
  /**
   * Initial pin side: `''` (unpinned) | `'left'` | `'right'`. Applied once as the table's starting `columnPinning` state, so `getIsPinned()` reports it and the column joins the matching sticky rail — which also reorders it, since visible cells are ordered `[left-pinned, center, right-pinned]`. Ignored if the consumer has already pinned something; an interactive unpin is never re-applied.
   */
  pinned?: string;
  /**
   * Optional fixed/initial column width, applied as the column's starting size — a px number (`120`) or a px string (`'120px'`). Column sizing is numeric px, so other CSS lengths (`'12rem'`, `'20%'`, `'auto'`) have no px value to apply and are ignored; the column keeps the default width. An interactive resize overrides this.
   */
  width?: string | number;
  /**
   * Horizontal alignment of the header and body cells: `'start'` | `'center'` | `'end'` (logical, so they follow `dir="rtl"`). Default `''` keeps the stylesheet's alignment. Any other value is ignored.
   */
  align?: string;
  /**
   * Smallest width the column takes, in px (a number). A drag-resize stops here, and a smaller `width` or `columnSizing` value is raised to it. Null → table-core's default minimum (20px).
   */
  minWidth?: (number) | null;
  /**
   * Largest width the column takes, in px (a number). A drag-resize stops here, and a larger `width` or `columnSizing` value is lowered to it. Null → no maximum.
   */
  maxWidth?: (number) | null;
  /**
   * Remove this column's resize handle. Default `false`. A `columnSizing` model value or `resetColumnSizing()` still applies.
   */
  disableResize?: boolean;
  /**
   * Leave this column out of the toolbar Columns menu and drop "Hide column" from its header menu. Default `false`. The `toggleColumnVisibility()` handle verb and the `columnVisibility` model still hide it.
   */
  disableHiding?: boolean;
  /**
   * Drop the Pin left / Pin right / Unpin actions from this column's header menu. Default `false`. The `pinColumn()` handle verb, the `columnPinning` model and `pinned` still pin it. A column with both `disableHiding` and `disablePinning` shows no header menu at all.
   */
  disablePinning?: boolean;
  /**
   * Opt this column out of the headless `#groupBar` grouping-target list. Default `false` (every data column is offered); this only filters the groupable-columns list. Whether grouping is engaged is driven by the parent's `grouping` model, never this flag.
   */
  disableGrouping?: boolean;
  /**
   * The table-core aggregation for this column inside a group-header cell. Either a built-in name string — `'sum'` | `'min'` | `'max'` | `'extent'` | `'mean'` | `'median'` | `'unique'` | `'uniqueCount'` | `'count'` — or a custom function `(columnId, leafRows, childRows) => any` (defensively wrapped by the parent so a throw cannot crash grouping). Null → no aggregation (the group-header cell renders as a placeholder).
   */
  aggregationFn?: (string | ((...args: any[]) => any)) | null;
  /**
   * The table-core filter rule for this column. Either a built-in name string (e.g. `'arrIncludesSome'`, `'equalsString'`) or a custom function `(value, filterValue, row) => boolean`, where `row` is the original data object. Null → table-core's auto rule for the column's value type.
   */
  filterFn?: (string | ((...args: any[]) => any)) | null;
  /**
   * The table-core sort rule for this column. Either a built-in name string (e.g. `'alphanumeric'`, `'basic'`) or a custom ascending comparator `(a, b, rowA, rowB) => number` over the cell values, with the original data objects as `rowA` / `rowB`. Null → table-core's auto rule for the column's value type.
   */
  sortingFn?: (string | ((...args: any[]) => any)) | null;
  /**
   * Whether this column's cells are editable (opt-in). Default `false` → the column is read-only and the display↔editor branch never mounts an editor. Bind `:editable="true"` (a bare attr only coerces on Vue+Lit).
   */
  editable?: boolean;
  /**
   * Editor type for this column: `'text'` | `'number'` | `'select'` | `'checkbox'` | `'date'` (built-in inputs; `'date'` is a native `<input type="date">` committing an ISO `YYYY-MM-DD` string), or `'custom'` to hand rendering to the `#editor` scoped slot (or a per-column `editor-<columnId>` fill). Default `'text'`. **`'custom'` is the gate:** a column left on a built-in type ignores any `#editor` fill and renders the built-in input. Requires `editable: true` — and, for any pointer or keyboard edit entry, `interactionMode="grid"` on the table.
   */
  editor?: string;
  /**
   * Options for `editor: 'select'` — `[{ value, label }]`. Empty for other editor types.
   */
  editorOptions?: unknown[];
  /**
   * Synchronous per-column validator `(value, row) => true | string`. A string return is the error message (the editor stays open and the aria-live region announces it). Null → no validation. The parent wraps it defensively against a thrown/non-bool/non-string return.
   */
  validate?: ((...args: any[]) => any) | null;
}

declare function Column(props: ColumnProps): JSX.Element;
export default Column;
