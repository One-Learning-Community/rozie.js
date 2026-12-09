import { Component, DestroyRef, ElementRef, NgZone, ViewEncapsulation, effect, inject, input, untracked, viewChild } from '@angular/core';
import { rozieToken } from '@rozie/runtime-angular';

// The public column types, shared with DataTable (which re-exports them). Imported, not
// exported: DataTable's leaf entry already exports every name.
import type { DataTableColumnPinInput, DataTableEditorType, DataTableColumnAlign, DataTableFilterFn, DataTableSortingFn, DataTableAggregationFn, DataTableValidate, DataTableEditorOption } from './helpers/publicTypes';

@Component({
  selector: 'rozie-column',
  standalone: true,
  template: `


    <div #anchor class="rozie-data-table-column" style="display:none"></div>

  `,
  styles: [`
    :host(rozie-column) { display: contents; }
  `],
})
export class Column {
  private __rozieNgZone = inject(NgZone);
  /**
   * The column id. Optional — defaults to `field` when omitted. Used as the key in the id-keyed registry union and in the `#cell` / `#colHeader` slot dispatch.
   */
  id: import('@angular/core').InputSignal<string> = input<string>('');
  /**
   * The row field this column reads (table-core `accessorKey`). The plain accessor value renders when the `#cell` slot falls through.
   * @example
   * <rozie-column field="email" header="Email" />
   */
  field: import('@angular/core').InputSignal<string> = input<string>('');
  /**
   * The header label, rendered when the parent `#colHeader` slot falls through to the plain label.
   */
  header: import('@angular/core').InputSignal<string> = input<string>('');
  /**
   * Whether this column participates in click-to-sort. Default `false`. Bind `:sortable="true"` (a bare attr only coerces on Vue+Lit).
   */
  sortable: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Whether this column participates in per-column filtering (the `#filter` slot / faceted filter chrome). Default `false`.
   */
  filterable: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Initial pin side: `''` (unpinned) | `'start'` | `'end'`. Start and end are logical edges: under `dir="rtl"` the start rail is on the right. Applied once as the table's starting `columnPinning` state, so `getIsPinned()` reports it and the column joins the matching sticky rail — which also reorders it, since visible cells are ordered `[start-pinned, center, end-pinned]`. Ignored if the consumer has already pinned something; an interactive unpin is never re-applied. The older `'left'` / `'right'` are still accepted (as `'start'` / `'end'`) with a development-build deprecation warning, and stop working in 2.0.
   */
  pinned: import('@angular/core').InputSignal<DataTableColumnPinInput> = input<DataTableColumnPinInput>('');
  /**
   * Optional fixed/initial column width, applied as the column's starting size — a px number (`120`) or a px string (`'120px'`). Column sizing is numeric px, so other CSS lengths (`'12rem'`, `'20%'`, `'auto'`) have no px value to apply and are ignored (with a console warning in development builds); the column keeps the default width. An interactive resize overrides this.
   */
  width: import('@angular/core').InputSignal<string | number> = input<string | number>('');
  /**
   * Horizontal alignment of the header and body cells: `'start'` | `'center'` | `'end'` (logical, so they follow `dir="rtl"`). Default `''` keeps the stylesheet's alignment. Any other value is ignored.
   */
  align: import('@angular/core').InputSignal<DataTableColumnAlign> = input<DataTableColumnAlign>('');
  /**
   * Smallest width the column takes, in px (a number). A drag-resize stops here, and a smaller `width` or `columnSizing` value renders at this width (the value you pass is not rewritten). Null → table-core's default minimum (20px).
   */
  minWidth: import('@angular/core').InputSignal<number | null> = input<number | null>(null);
  /**
   * Largest width the column takes, in px (a number). A drag-resize stops here, and a larger `width` or `columnSizing` value renders at this width (the value you pass is not rewritten). Null → no maximum.
   */
  maxWidth: import('@angular/core').InputSignal<number | null> = input<number | null>(null);
  /**
   * Remove this column's resize handle. Default `false`. A `columnSizing` model value or `resetColumnSizing()` still applies.
   */
  disableResize: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Leave this column out of the toolbar Columns menu and drop "Hide column" from its header menu. Default `false`. The `toggleColumnVisibility()` handle verb and the `columnVisibility` model still hide it.
   */
  disableHiding: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Drop the Pin left / Pin right / Unpin actions from this column's header menu. Default `false`. The `pinColumn()` handle verb, the `columnPinning` model and `pinned` still pin it. A column with both `disableHiding` and `disablePinning` shows no header menu at all.
   */
  disablePinning: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Opt this column out of the headless `#groupBar` grouping-target list. Default `false` (every data column is offered); this only filters the groupable-columns list. Whether grouping is engaged is driven by the parent's `grouping` model, never this flag.
   */
  disableGrouping: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * The table-core aggregation for this column inside a group-header cell. Either a built-in name string — `'sum'` | `'min'` | `'max'` | `'extent'` | `'mean'` | `'median'` | `'unique'` | `'uniqueCount'` | `'count'` | `'first'` | `'last'` — or a custom function `(columnId, leafRows, childRows) => any` (defensively wrapped by the parent so a throw cannot crash grouping). Null → no aggregation (the group-header cell renders as a placeholder).
   */
  aggregationFn: import('@angular/core').InputSignal<DataTableAggregationFn | null> = input<DataTableAggregationFn | null>(null);
  /**
   * The table-core filter rule for this column. Either a built-in name string (e.g. `'arrIncludesSome'`, `'equalsString'`) or a custom function `(value, filterValue, row) => boolean`, where `row` is the original data object. Null → table-core's auto rule for the column's value type.
   */
  filterFn: import('@angular/core').InputSignal<DataTableFilterFn | null> = input<DataTableFilterFn | null>(null);
  /**
   * The table-core sort rule for this column. Either a built-in name string (e.g. `'alphanumeric'`, `'basic'`) or a custom ascending comparator `(a, b, rowA, rowB) => number` over the cell values, with the original data objects as `rowA` / `rowB`. Null → table-core's auto rule for the column's value type.
   */
  sortingFn: import('@angular/core').InputSignal<DataTableSortingFn | null> = input<DataTableSortingFn | null>(null);
  /**
   * Whether this column's cells are editable (opt-in). Default `false` → the column is read-only and the display↔editor branch never mounts an editor. Bind `:editable="true"` (a bare attr only coerces on Vue+Lit).
   */
  editable: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Editor type for this column: `'text'` | `'number'` | `'select'` | `'checkbox'` | `'date'` (built-in inputs; `'date'` is a native `<input type="date">` committing an ISO `YYYY-MM-DD` string), or `'custom'` to hand rendering to the `#editor` scoped slot (or a per-column `editor-<columnId>` fill). Default `'text'`. **`'custom'` is the gate:** a column left on a built-in type ignores any `#editor` fill and renders the built-in input. Requires `editable: true` — and, for any pointer or keyboard edit entry, `interactionMode="grid"` on the table.
   */
  editor: import('@angular/core').InputSignal<DataTableEditorType> = input<DataTableEditorType>('text');
  /**
   * Options for `editor: 'select'` — `[{ value, label }]`. Empty for other editor types.
   */
  editorOptions: import('@angular/core').InputSignal<DataTableEditorOption[]> = input<DataTableEditorOption[]>((() => [])());
  /**
   * Synchronous per-column validator `(value, row) => true | string`. A string return is the error message (the editor stays open and the aria-live region announces it). Null → no validation. The parent wraps it defensively against a thrown/non-bool/non-string return.
   */
  validate: import('@angular/core').InputSignal<DataTableValidate | null> = input<DataTableValidate | null>(null);
  anchor = viewChild<ElementRef<HTMLDivElement>>('anchor');
  registry = inject(rozieToken('data-table:columns'));
  private __rozieDestroyRef = inject(DestroyRef);
  private __rozieWatchInitial_0 = true;

  constructor() {
    this.reg = this.registry;
    effect(() => { const __watchVal = (() => [this.id(), this.field(), this.header(), this.sortable(), this.filterable(), this.pinned(), this.width(), this.align(), this.minWidth(), this.maxWidth(), this.disableResize(), this.disableHiding(), this.disablePinning(), this.disableGrouping(), this.aggregationFn(), this.filterFn(), this.sortingFn(), this.editable(), this.editor(), this.editorOptions(), this.validate()])(); untracked(() => { if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => {
      this.latestFilterFn = this.filterFn();
      this.latestSortingFn = this.sortingFn();
      this.latestValidate = this.validate();
      this.latestAggregationFn = this.aggregationFn();
      if (this.reg) {
        const nextId = this.colId();
        // A changed id leaves the old registration behind: drop it before registering the new one.
        if (this.lastId != null && this.lastId !== nextId) this.reg.unregisterColumn(this.lastId);
        this.lastId = nextId;
        this.reg.registerColumn(nextId, this.buildSpec(), this.anchorEl);
      }
    })()); }); });
  }

  ngAfterViewInit() {
    this.__rozieNgZone.runOutsideAngular(() => {
      this.anchorEl = this.anchor()?.nativeElement;
      // register this column's spec. On Lit the injected registry may still be undefined
      // here (REQ-30 async context); the $onUpdate below performs the registration once
      // the value arrives.
      // register this column's spec. On Lit the injected registry may still be undefined
      // here (REQ-30 async context); the $onUpdate below performs the registration once
      // the value arrives.
      if (this.reg && !this.registered) {
        this.registered = true;
        this.lastId = this.colId();
        this.reg.registerColumn(this.lastId, this.buildSpec(), this.anchorEl);
      }
      this.__rozieDestroyRef.onDestroy(() => {
        if (this.reg && this.lastId != null) this.reg.unregisterColumn(this.lastId);
        // The cleanup also runs when React replays effects with the SAME refs (StrictMode in dev,
        // <Activity> in production) and when a Lit element is detached and re-appended: the latch
        // must drop with the registration or the replayed mount skips registerColumn and the
        // column never comes back.
        this.registered = false;
        this.lastId = null;
      });
    });
  }

  ngAfterViewChecked() {
    (() => {
      if (this.registered) return;
      const live = this.registry;
      if (live == null) return;
      this.reg = live;
      this.registered = true;
      this.lastId = this.colId();
      this.reg.registerColumn(this.lastId, this.buildSpec(), this.anchorEl);
    })();
  }

  // $inject is typed `unknown` (Phase 36 D-4: no rich type synthesis yet), which the
  // STRICT BUNDLED-LEAF tsc rejects on `.registerColumn(...)` (TS2339). The .rozie-native
  // fix is the null-let → `any` typeNeutralize idiom: alias the injected API through a
  // MODULE-SCOPE `let reg = null` (typeNeutralize types it `any`). Module-scope (not
  // hook-local) so the alias is in scope from the Solid teardown — which the Solid
  // emitter hoists into a sibling onCleanup() OUTSIDE the mount closure. ZERO emitter
  // change.
  reg: any = null;
  // idempotency flag so a reactive late-context registration (Lit async first paint,
  // REQ-30) and the $onMount registration never double-register the column.
  registered = false;
  // The id this column is CURRENTLY registered under (null while unregistered). A runtime
  // change of `id`/`field` re-registers under the new id; the previous id must be unregistered
  // first or the registry keeps a ghost column. Also what the unmount cleanup unregisters:
  // colId() has already moved on by then.
  lastId: any = null;
  // X-1: this column's own (hidden) element, captured in $onMount and handed to the registry with
  // every registration. The parent orders <Column> children by where these sit in the document,
  // not by when they registered: registration order is mount order, which is not template order
  // for a column under r-if that turns on later (all targets) or, on Angular, for any column inside
  // an @if block at first paint (its ngAfterViewInit runs before an earlier unconditional sibling's).
  anchorEl: any = null;
  // Stable trampolines for custom filterFn/sortingFn. An inline arrow is a new identity every
  // consumer render; registering it directly would defeat the registerColumn equivalence guard
  // (a function compares by source, but table-core would hold a stale closure). The spec holds
  // ONE trampoline per column that always calls the latest function, refreshed in the re-register
  // watch below BEFORE the equivalence check. A mutable top-level `let` (a ref on React).
  // table-core reads `autoRemove` / `resolveFilterValue` OFF the filter function itself, so the
  // filter trampoline carries stable forwarders that read the CURRENT latestFilterFn (absent on
  // the consumer's fn => table-core's own defaults: never auto-remove, value passes through).
  latestFilterFn: any = null;
  latestSortingFn: any = null;
  filterTrampoline: any = Object.assign((...args: any[]) => typeof this.latestFilterFn === 'function' ? this.latestFilterFn(...args) : true, {
    autoRemove: (value: any, column: any) => typeof this.latestFilterFn === 'function' && typeof this.latestFilterFn.autoRemove === 'function' ? this.latestFilterFn.autoRemove(value, column) : false,
    resolveFilterValue: (value: any) => typeof this.latestFilterFn === 'function' && typeof this.latestFilterFn.resolveFilterValue === 'function' ? this.latestFilterFn.resolveFilterValue(value) : value
  });
  sortingTrampoline = (...args: any[]) => typeof this.latestSortingFn === 'function' ? this.latestSortingFn(...args) : 0;
  // S-6: `validate` and a custom `aggregationFn` get the same trampoline. A validator that closes
  // over consumer state (a `max` held in data) is re-created when that state changes; the registry
  // compares functions by source, sees no change and kept the FIRST closure, so a raised limit was
  // never seen. The trampoline always calls the latest function.
  latestValidate: any = null;
  latestAggregationFn: any = null;
  validateTrampoline = (...args: any[]) => typeof this.latestValidate === 'function' ? this.latestValidate(...args) : true;
  aggregationTrampoline = (...args: any[]) => typeof this.latestAggregationFn === 'function' ? this.latestAggregationFn(...args) : undefined;
  // the column SPEC builder — shared by the $onMount register and the late-context
  // $onUpdate below. Carries METADATA ONLY (no cell/header render callbacks — D-A moved
  // per-cell rendering to the parent's #cell/#header scoped slot, dispatched by columnId).
  colId = () => this.id() !== '' ? this.id() : this.field();
  buildSpec = () => {
    const __filterFn = this.filterFn();
    const __sortingFn = this.sortingFn();
    const __validate = this.validate();
    const __aggregationFn = this.aggregationFn();
    const __field = this.field();
    // Seed the trampolines' targets at first registration (Lit props may not exist earlier).
    this.latestFilterFn = __filterFn;
    this.latestSortingFn = __sortingFn;
    this.latestValidate = __validate;
    this.latestAggregationFn = __aggregationFn;
    return {
      id: this.colId(),
      field: __field !== '' ? __field : this.colId(),
      header: this.header(),
      sortable: this.sortable(),
      filterable: this.filterable(),
      pinned: this.pinned(),
      width: this.width(),
      // Surface freeze §10 — layout: text alignment and the px size bounds.
      align: this.align(),
      minWidth: this.minWidth(),
      maxWidth: this.maxWidth(),
      // Surface freeze §4 — UI-only chrome opt-outs, read by the parent's header/Columns menus.
      disableResize: this.disableResize(),
      disableHiding: this.disableHiding(),
      disablePinning: this.disablePinning(),
      // Grouping + aggregation metadata (phase 50, reqs 4-7, D-05) — carried via the parent
      // registry; the parent resolves aggregationFn onto the ColumnDef (defensive-wrapping a
      // custom fn) and filters groupableColumns by `disableGrouping`.
      disableGrouping: this.disableGrouping(),
      aggregationFn: typeof __aggregationFn === 'function' ? this.aggregationTrampoline : __aggregationFn,
      filterFn: typeof __filterFn === 'function' ? this.filterTrampoline : __filterFn,
      sortingFn: typeof __sortingFn === 'function' ? this.sortingTrampoline : __sortingFn,
      // The source text of a custom filterFn/sortingFn. The trampolines above are the same function
      // whatever the consumer passed, so without this a swap to a different function looks like no
      // change: the registry skips it and the parent's sort/filter stages keep the old result. The
      // parent folds these into its column signature (ruleSignature) and re-runs the stages.
      filterFnSource: typeof __filterFn === 'function' ? String(__filterFn) : '',
      sortingFnSource: typeof __sortingFn === 'function' ? String(__sortingFn) : '',
      aggregationFnSource: typeof __aggregationFn === 'function' ? String(__aggregationFn) : '',
      // Editable-cell config (Phase 51) — carried into ColumnDef.meta via the parent
      // registry (the existing per-column metadata path; NO parallel registry).
      editable: this.editable(),
      editor: this.editor(),
      editorOptions: this.editorOptions(),
      validate: typeof __validate === 'function' ? this.validateTrampoline : __validate
    };
  };
}

export default Column;
