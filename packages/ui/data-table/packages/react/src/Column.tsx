import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { rozieContext } from '@rozie/runtime-react';

// The public column types, shared with DataTable (which re-exports them). Imported, not
// exported: DataTable's leaf entry already exports every name.
import type { DataTableColumnPinInput, DataTableEditorType, DataTableColumnAlign, DataTableFilterFn, DataTableSortingFn, DataTableAggregationFn, DataTableValidate, DataTableEditorOption } from './helpers/publicTypes';

interface ColumnProps {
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
   * Initial pin side: `''` (unpinned) | `'start'` | `'end'`. Start and end are logical edges: under `dir="rtl"` the start rail is on the right. Applied once as the table's starting `columnPinning` state, so `getIsPinned()` reports it and the column joins the matching sticky rail — which also reorders it, since visible cells are ordered `[start-pinned, center, end-pinned]`. Ignored if the consumer has already pinned something; an interactive unpin is never re-applied. The older `'left'` / `'right'` are still accepted (as `'start'` / `'end'`) with a development-build deprecation warning, and stop working in 2.0.
   */
  pinned?: DataTableColumnPinInput;
  /**
   * Optional fixed/initial column width, applied as the column's starting size — a px number (`120`) or a px string (`'120px'`). Column sizing is numeric px, so other CSS lengths (`'12rem'`, `'20%'`, `'auto'`) have no px value to apply and are ignored (with a console warning in development builds); the column keeps the default width. An interactive resize overrides this.
   */
  width?: string | number;
  /**
   * Horizontal alignment of the header and body cells: `'start'` | `'center'` | `'end'` (logical, so they follow `dir="rtl"`). Default `''` keeps the stylesheet's alignment. Any other value is ignored.
   */
  align?: DataTableColumnAlign;
  /**
   * Smallest width the column takes, in px (a number). A drag-resize stops here, and a smaller `width` or `columnSizing` value renders at this width (the value you pass is not rewritten). Null → table-core's default minimum (20px).
   */
  minWidth?: (number) | null;
  /**
   * Largest width the column takes, in px (a number). A drag-resize stops here, and a larger `width` or `columnSizing` value renders at this width (the value you pass is not rewritten). Null → no maximum.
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
   * The table-core aggregation for this column inside a group-header cell. Either a built-in name string — `'sum'` | `'min'` | `'max'` | `'extent'` | `'mean'` | `'median'` | `'unique'` | `'uniqueCount'` | `'count'` | `'first'` | `'last'` — or a custom function `(columnId, leafRows, childRows) => any` (defensively wrapped by the parent so a throw cannot crash grouping). Null → no aggregation (the group-header cell renders as a placeholder).
   */
  aggregationFn?: (DataTableAggregationFn) | null;
  /**
   * The table-core filter rule for this column. Either a built-in name string (e.g. `'arrIncludesSome'`, `'equalsString'`) or a custom function `(value, filterValue, row) => boolean`, where `row` is the original data object. Null → table-core's auto rule for the column's value type.
   */
  filterFn?: (DataTableFilterFn) | null;
  /**
   * The table-core sort rule for this column. Either a built-in name string (e.g. `'alphanumeric'`, `'basic'`) or a custom ascending comparator `(a, b, rowA, rowB) => number` over the cell values, with the original data objects as `rowA` / `rowB`. Null → table-core's auto rule for the column's value type.
   */
  sortingFn?: (DataTableSortingFn) | null;
  /**
   * Whether this column's cells are editable (opt-in). Default `false` → the column is read-only and the display↔editor branch never mounts an editor. Bind `:editable="true"` (a bare attr only coerces on Vue+Lit).
   */
  editable?: boolean;
  /**
   * Editor type for this column: `'text'` | `'number'` | `'select'` | `'checkbox'` | `'date'` (built-in inputs; `'date'` is a native `<input type="date">` committing an ISO `YYYY-MM-DD` string), or `'custom'` to hand rendering to the `#editor` scoped slot (or a per-column `editor-<columnId>` fill). Default `'text'`. **`'custom'` is the gate:** a column left on a built-in type ignores any `#editor` fill and renders the built-in input. Requires `editable: true` — and, for any pointer or keyboard edit entry, `interactionMode="grid"` on the table.
   */
  editor?: DataTableEditorType;
  /**
   * Options for `editor: 'select'` — `[{ value, label }]`. Empty for other editor types.
   */
  editorOptions?: DataTableEditorOption[];
  /**
   * Synchronous per-column validator `(value, row) => true | string`. A string return is the error message (the editor stays open and the aria-live region announces it). Null → no validation. The parent wraps it defensively against a thrown/non-bool/non-string return.
   */
  validate?: (DataTableValidate) | null;
}

export default function Column(_props: ColumnProps): JSX.Element {
  const registry = useContext(rozieContext("data-table:columns"));
  const __defaultEditorOptions = useState(() => (() => [])())[0];
  const props: Omit<ColumnProps, 'id' | 'field' | 'header' | 'sortable' | 'filterable' | 'pinned' | 'width' | 'align' | 'minWidth' | 'maxWidth' | 'disableResize' | 'disableHiding' | 'disablePinning' | 'disableGrouping' | 'aggregationFn' | 'filterFn' | 'sortingFn' | 'editable' | 'editor' | 'editorOptions' | 'validate'> & { id: string; field: string; header: string; sortable: boolean; filterable: boolean; pinned: DataTableColumnPinInput; width: string | number; align: DataTableColumnAlign; minWidth: (number) | null; maxWidth: (number) | null; disableResize: boolean; disableHiding: boolean; disablePinning: boolean; disableGrouping: boolean; aggregationFn: (DataTableAggregationFn) | null; filterFn: (DataTableFilterFn) | null; sortingFn: (DataTableSortingFn) | null; editable: boolean; editor: DataTableEditorType; editorOptions: DataTableEditorOption[]; validate: (DataTableValidate) | null } = {
    ..._props,
    id: _props.id ?? '',
    field: _props.field ?? '',
    header: _props.header ?? '',
    sortable: _props.sortable ?? false,
    filterable: _props.filterable ?? false,
    pinned: _props.pinned ?? '',
    width: _props.width ?? '',
    align: _props.align ?? '',
    minWidth: _props.minWidth ?? null,
    maxWidth: _props.maxWidth ?? null,
    disableResize: _props.disableResize ?? false,
    disableHiding: _props.disableHiding ?? false,
    disablePinning: _props.disablePinning ?? false,
    disableGrouping: _props.disableGrouping ?? false,
    aggregationFn: _props.aggregationFn ?? null,
    filterFn: _props.filterFn ?? null,
    sortingFn: _props.sortingFn ?? null,
    editable: _props.editable ?? false,
    editor: _props.editor ?? 'text',
    editorOptions: _props.editorOptions ?? __defaultEditorOptions,
    validate: _props.validate ?? null,
  };
  const anchorEl = useRef<any>(null);
  const reg = useRef<any>(null);
  const registered = useRef(false);
  const lastId = useRef<any>(null);
  const latestFilterFn = useRef<any>(null);
  const latestSortingFn = useRef<any>(null);
  const latestValidate = useRef<any>(null);
  const latestAggregationFn = useRef<any>(null);
  const anchor = useRef<HTMLDivElement | null>(null);
  const _watch0Seen = useRef<unknown[] | null>(null);

  reg.current = registry;

  // idempotency flag so a reactive late-context registration (Lit async first paint,
  // REQ-30) and the $onMount registration never double-register the column.

  // The id this column is CURRENTLY registered under (null while unregistered). A runtime
  // change of `id`/`field` re-registers under the new id; the previous id must be unregistered
  // first or the registry keeps a ghost column. Also what the unmount cleanup unregisters:
  // colId() has already moved on by then.

  // X-1: this column's own (hidden) element, captured in $onMount and handed to the registry with
  // every registration. The parent orders <Column> children by where these sit in the document,
  // not by when they registered: registration order is mount order, which is not template order
  // for a column under r-if that turns on later (all targets) or, on Angular, for any column inside
  // an @if block at first paint (its ngAfterViewInit runs before an earlier unconditional sibling's).

  // Stable trampolines for custom filterFn/sortingFn. An inline arrow is a new identity every
  // consumer render; registering it directly would defeat the registerColumn equivalence guard
  // (a function compares by source, but table-core would hold a stale closure). The spec holds
  // ONE trampoline per column that always calls the latest function, refreshed in the re-register
  // watch below BEFORE the equivalence check. A mutable top-level `let` (a ref on React).
  // table-core reads `autoRemove` / `resolveFilterValue` OFF the filter function itself, so the
  // filter trampoline carries stable forwarders that read the CURRENT latestFilterFn (absent on
  // the consumer's fn => table-core's own defaults: never auto-remove, value passes through).
  const filterTrampoline = useMemo(() => Object.assign((...args: any[]) => typeof latestFilterFn.current === 'function' ? latestFilterFn.current(...args) : true, {
    autoRemove: (value: any, column: any) => typeof latestFilterFn.current === 'function' && typeof latestFilterFn.current.autoRemove === 'function' ? latestFilterFn.current.autoRemove(value, column) : false,
    resolveFilterValue: (value: any) => typeof latestFilterFn.current === 'function' && typeof latestFilterFn.current.resolveFilterValue === 'function' ? latestFilterFn.current.resolveFilterValue(value) : value
  }), []);
  function sortingTrampoline(...args: any[]) {
    return typeof latestSortingFn.current === 'function' ? latestSortingFn.current(...args) : 0;
  }
  // S-6: `validate` and a custom `aggregationFn` get the same trampoline. A validator that closes
  // over consumer state (a `max` held in data) is re-created when that state changes; the registry
  // compares functions by source, sees no change and kept the FIRST closure, so a raised limit was
  // never seen. The trampoline always calls the latest function.
  function validateTrampoline(...args: any[]) {
    return typeof latestValidate.current === 'function' ? latestValidate.current(...args) : true;
  }
  function aggregationTrampoline(...args: any[]) {
    return typeof latestAggregationFn.current === 'function' ? latestAggregationFn.current(...args) : undefined;
  }

  // the column SPEC builder — shared by the $onMount register and the late-context
  // $onUpdate below. Carries METADATA ONLY (no cell/header render callbacks — D-A moved
  // per-cell rendering to the parent's #cell/#header scoped slot, dispatched by columnId).
  const colId = useCallback(() => props.id !== '' ? props.id : props.field, [props.field, props.id]);
  const buildSpec = useCallback(() => {
    // Seed the trampolines' targets at first registration (Lit props may not exist earlier).
    latestFilterFn.current = props.filterFn;
    latestSortingFn.current = props.sortingFn;
    latestValidate.current = props.validate;
    latestAggregationFn.current = props.aggregationFn;
    return {
      id: colId(),
      field: props.field !== '' ? props.field : colId(),
      header: props.header,
      sortable: props.sortable,
      filterable: props.filterable,
      pinned: props.pinned,
      width: props.width,
      // Surface freeze §10 — layout: text alignment and the px size bounds.
      align: props.align,
      minWidth: props.minWidth,
      maxWidth: props.maxWidth,
      // Surface freeze §4 — UI-only chrome opt-outs, read by the parent's header/Columns menus.
      disableResize: props.disableResize,
      disableHiding: props.disableHiding,
      disablePinning: props.disablePinning,
      // Grouping + aggregation metadata (phase 50, reqs 4-7, D-05) — carried via the parent
      // registry; the parent resolves aggregationFn onto the ColumnDef (defensive-wrapping a
      // custom fn) and filters groupableColumns by `disableGrouping`.
      disableGrouping: props.disableGrouping,
      aggregationFn: typeof props.aggregationFn === 'function' ? aggregationTrampoline : props.aggregationFn,
      filterFn: typeof props.filterFn === 'function' ? filterTrampoline : props.filterFn,
      sortingFn: typeof props.sortingFn === 'function' ? sortingTrampoline : props.sortingFn,
      // The source text of a custom filterFn/sortingFn. The trampolines above are the same function
      // whatever the consumer passed, so without this a swap to a different function looks like no
      // change: the registry skips it and the parent's sort/filter stages keep the old result. The
      // parent folds these into its column signature (ruleSignature) and re-runs the stages.
      filterFnSource: typeof props.filterFn === 'function' ? String(props.filterFn) : '',
      sortingFnSource: typeof props.sortingFn === 'function' ? String(props.sortingFn) : '',
      aggregationFnSource: typeof props.aggregationFn === 'function' ? String(props.aggregationFn) : '',
      // Editable-cell config (Phase 51) — carried into ColumnDef.meta via the parent
      // registry (the existing per-column metadata path; NO parallel registry).
      editable: props.editable,
      editor: props.editor,
      editorOptions: props.editorOptions,
      validate: typeof props.validate === 'function' ? validateTrampoline : props.validate
    };
  }, [aggregationTrampoline, colId, props.aggregationFn, props.align, props.disableGrouping, props.disableHiding, props.disablePinning, props.disableResize, props.editable, props.editor, props.editorOptions, props.field, props.filterFn, props.filterable, props.header, props.maxWidth, props.minWidth, props.pinned, props.sortable, props.sortingFn, props.validate, props.width, sortingTrampoline, validateTrampoline]);

  const _buildSpecRef = useRef(buildSpec);
  _buildSpecRef.current = buildSpec;
  const _colIdRef = useRef(colId);
  _colIdRef.current = colId;
  useEffect(() => {
    anchorEl.current = anchor.current;
    // register this column's spec. On Lit the injected registry may still be undefined
    // here (REQ-30 async context); the $onUpdate below performs the registration once
    // the value arrives.
    if (reg.current && !registered.current) {
      registered.current = true;
      lastId.current = _colIdRef.current();
      reg.current.registerColumn(lastId.current, _buildSpecRef.current(), anchorEl.current);
    }
    return () => {
      if (reg.current && lastId.current != null) reg.current.unregisterColumn(lastId.current);
      // The cleanup also runs when React replays effects with the SAME refs (StrictMode in dev,
      // <Activity> in production) and when a Lit element is detached and re-appended: the latch
      // must drop with the registration or the replayed mount skips registerColumn and the
      // column never comes back.
      registered.current = false;
      lastId.current = null;
    };
  }, []);
  useEffect(() => {
    if (registered.current) return;
    const live = registry;
    if (live == null) return;
    reg.current = live;
    registered.current = true;
    lastId.current = colId();
    reg.current.registerColumn(lastId.current, buildSpec(), anchorEl.current);
  }, [anchorEl, buildSpec, colId, lastId, reg, registered, registry]);
  useEffect(() => {
    const _watch0Cur = [props.aggregationFn, props.align, props.disableGrouping, props.disableHiding, props.disablePinning, props.disableResize, props.editable, props.editor, props.editorOptions, props.field, props.filterFn, props.filterable, props.header, props.id, props.maxWidth, props.minWidth, props.pinned, props.sortable, props.sortingFn, props.validate, props.width];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    latestFilterFn.current = props.filterFn;
    latestSortingFn.current = props.sortingFn;
    latestValidate.current = props.validate;
    latestAggregationFn.current = props.aggregationFn;
    if (reg.current) {
      const nextId = colId();
      // A changed id leaves the old registration behind: drop it before registering the new one.
      if (lastId.current != null && lastId.current !== nextId) reg.current.unregisterColumn(lastId.current);
      lastId.current = nextId;
      reg.current.registerColumn(nextId, buildSpec(), anchorEl.current);
    }
  }, [props.aggregationFn, props.align, props.disableGrouping, props.disableHiding, props.disablePinning, props.disableResize, props.editable, props.editor, props.editorOptions, props.field, props.filterFn, props.filterable, props.header, props.id, props.maxWidth, props.minWidth, props.pinned, props.sortable, props.sortingFn, props.validate, props.width]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>

    <div ref={anchor} className={"rozie-data-table-column"} style={{ display: "none" }} data-rozie-s-289f2d72="" />
    </>
  );
}
