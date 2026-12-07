import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { SignalWatcher, effect, signal, untracked } from '@lit-labs/preact-signals';
import { ContextConsumer, createContext } from '@lit/context';

// Typed public surface: the style-spec types of maplibre-gl, indexed rather than
// hand-rolled. Nothing is exported from here (the family types live in MapLibre.rozie,
// whose barrel carries them), so the six leaf barrels cannot hit a duplicate-export
// collision.
import type { FilterSpecification, LayerSpecification } from 'maplibre-gl';

const __rozieCtx_maplibre_source = createContext(Symbol.for("rozie:maplibre:source"));

const __rozieCtx_maplibre_layers = createContext(Symbol.for("rozie:maplibre:layers"));

@customElement('rozie-layer')
export default class Layer extends SignalWatcher(LitElement) {
  static styles = css`
:host{display:contents}
`;

  /**
   * The MapLibre layer id (required). Identifies the layer in the parent `<MapLibre>` registry and the underlying style. Changing it unregisters the old id (the old layer is removed) and registers the new one.
   * @example
   * <rozie-layer id="circles" type="circle" .paint=${{ 'circle-radius': 5 }}></rozie-layer>
   */
  @property({ type: String, reflect: true }) id!: string;
  /**
   * The `LayerSpecification.type` — `'circle'` / `'fill'` / `'line'` / `'symbol'` / `'raster'` / `'background'` / … A `'background'` layer needs no source; every other type requires a `source` (explicit or injected from a parent `<Source>`).
   */
  @property({ type: String, reflect: true }) type?: LayerSpecification['type'];
  /**
   * The layer's `paint` properties (the `LayerSpecification.paint` object, e.g. `{ 'line-color': '#e11', 'line-width': 3 }`). Changes are reconciled via `setPaintProperty` with no remount.
   */
  @property({ type: Object }) paint?: LayerSpecification['paint'];
  /**
   * The layer's `layout` properties (the `LayerSpecification.layout` object, e.g. `{ 'line-cap': 'round' }`). Changes are reconciled via `setLayoutProperty` with no remount.
   */
  @property({ type: Object }) layout?: LayerSpecification['layout'];
  /**
   * Explicit source id for the flat shape (a background layer needs none, or a cross-source reference). When omitted inside a `<Source>`, the injected source context supplies the id automatically.
   */
  @property({ type: String, reflect: true }) source?: string;
  /**
   * The layer inside a vector source to draw (the style spec's `'source-layer'`). Required for any layer on a `vector` source; ignored for GeoJSON.
   */
  @property({ type: String, reflect: true, attribute: 'source-layer' }) sourceLayer?: string;
  /**
   * A style-spec filter expression (e.g. `['==', ['get', 'kind'], 'park']`). Applied when the layer is added and reconciled with `setFilter` on change; removing it clears the filter.
   */
  @property({ type: Object }) filter?: FilterSpecification;
  /**
   * The minimum zoom level at which the layer is drawn (`LayerSpecification.minzoom`). Reconciled with `setLayerZoomRange` on change.
   */
  @property({ type: Number, reflect: true }) minzoom?: number;
  /**
   * The maximum zoom level at which the layer is drawn (`LayerSpecification.maxzoom`). Reconciled with `setLayerZoomRange` on change.
   */
  @property({ type: Number, reflect: true }) maxzoom?: number;
  /**
   * Arbitrary layer `metadata` (`LayerSpecification.metadata`). Carried on the added layer; changing it re-adds the layer at the same position.
   */
  @property({ type: Object }) metadata?: unknown;
  /**
   * Insert this layer immediately **before** the layer with this id, controlling draw order (the `addLayer` `beforeId` argument). Omit to append on top. Changing it later moves the layer with `moveLayer`.
   */
  @property({ type: String, reflect: true, attribute: 'before-id' }) beforeId?: string;
private __rozieWatchVer_1 = -1;
private __rozieWatchPrev_1: unknown;
private __rozieWatchInitial_1 = true;
private __rozieFirstUpdateDone = false;
private __rozieCtxVer = signal(0);
private __rozieCtxConsumer_maplibre_source = new ContextConsumer(this, { context: __rozieCtx_maplibre_source, subscribe: true, callback: () => { this.ctx = this.srcCtx; untracked(() => { this.__rozieCtxVer.value += 1; }); } });
private get srcCtx() { return this.__rozieCtxConsumer_maplibre_source.value ?? null; }
private __rozieCtxConsumer_maplibre_layers = new ContextConsumer(this, { context: __rozieCtx_maplibre_layers, subscribe: true, callback: () => { this.reg = this.layers; untracked(() => { this.__rozieCtxVer.value += 1; }); } });
private get layers() { return this.__rozieCtxConsumer_maplibre_layers.value; }

  private _disconnectCleanups: Array<() => void> = [];
  // Re-parenting guard: set true once the deferred teardown has actually
  // run (a genuine un-mount), so a subsequent reconnect knows to re-arm.
  private _rozieTornDown = false;

  connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated && this._rozieTornDown) { this._rozieTornDown = false; this.firstUpdated(); }
  }

  firstUpdated(): void {
    this._rozieTornDown = false;
    if (!this.isConnected) { this._rozieTornDown = true; return; }

    this.reg = this.layers;
    this.ctx = this.srcCtx;

    this._disconnectCleanups.push((() => {
      if (this.reg && this.registeredId != null) this.reg.unregister(this.registeredId);
      this.registeredId = null;
    }));

    this._disconnectCleanups.push(effect(() => { const __ctxVer = this.__rozieCtxVer.value; const __watchVal = (() => this.resolveSource())(); untracked(() => { const __ctxOnly = this.__rozieWatchVer_1 !== -1 && __ctxVer !== this.__rozieWatchVer_1; this.__rozieWatchVer_1 = __ctxVer; const __prevVal = this.__rozieWatchPrev_1; this.__rozieWatchPrev_1 = __watchVal; if (this.__rozieWatchInitial_1) { this.__rozieWatchInitial_1 = false; return; } if (__ctxOnly && Object.is(__prevVal, __watchVal)) return; ((src: any) => {
      if (!this.reg || src == null || src === this.appliedSource) return;
      this.appliedSource = src;
      this.reg.update(this.id, this.buildSpec());
    })(__watchVal); }); }));

    if (this.reg) {
      this.didRegister = true;
      this.appliedSource = this.resolveSource();
      this.registeredId = this.id;
      this.reg.register(this.id, this.buildSpec());
    }
  }

  updated(changedProperties: Map<string, unknown>): void {
    if (this.__rozieFirstUpdateDone && (changedProperties.has('id'))) { const __watchVal = (() => this.id)(); ((next: any) => {
      if (!this.reg || this.registeredId == null || next === this.registeredId) return;
      this.reg.unregister(this.registeredId);
      this.registeredId = next;
      this.appliedSource = this.resolveSource();
      this.reg.register(next, this.buildSpec());
    })(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('paint'))) { const __watchVal = (() => this.paint)(); (() => this.republish())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('layout'))) { const __watchVal = (() => this.layout)(); (() => this.republish())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('type'))) { const __watchVal = (() => this.type)(); (() => this.republish())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('beforeId'))) { const __watchVal = (() => this.beforeId)(); (() => this.republish())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('sourceLayer'))) { const __watchVal = (() => this.sourceLayer)(); (() => this.republish())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('filter'))) { const __watchVal = (() => this.filter)(); (() => this.republish())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('minzoom'))) { const __watchVal = (() => this.minzoom)(); (() => this.republish())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('maxzoom'))) { const __watchVal = (() => this.maxzoom)(); (() => this.republish())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('metadata'))) { const __watchVal = (() => this.metadata)(); (() => this.republish())(); }
    this.__rozieFirstUpdateDone = true;
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    queueMicrotask(() => {
      if (this.isConnected || this._rozieTornDown) return;
      this._rozieTornDown = true;
      for (const fn of this._disconnectCleanups) fn();
      this._disconnectCleanups = [];
      this.__rozieWatchInitial_1 = true;
    });
  }

  render() {
    return html``;
  }

  // $inject is typed `unknown` (Phase 36 D-4), which the STRICT BUNDLED-LEAF tsc
  // rejects on `.register(...)` / `srcCtx.id` (TS2339). The .rozie-native fix is the
  // null-let → `any` typeNeutralize idiom: alias each injected value through a
  // MODULE-SCOPE `let … = null` (typeNeutralize types it `any`). Module-scope (not
  // hook-local) so the alias is in scope from the Solid teardown — which the Solid
  // emitter hoists into a sibling onCleanup() OUTSIDE the mount closure. On React the
  // aliases auto-hoist to per-instance useRef storage and re-sync every render, and the
  // emitter treats a read of an alias (`ctx.current` in the emitted code) as a read of the
  // injected binding it was assigned from, so `resolveSource` and the `$watch` over it
  // list the injected source context as a dependency and re-run when the parent <Source>
  // publishes a new object (its `get id()` reads that render's props). On Lit the
  // provider re-publishes from `updated()` when a `$props` value it reads changes, and the
  // consumer's effect-route `$watch` re-runs; the alias holds the provided object, whose
  // `get id()` reads the provider live.
  reg: any = null;

  ctx: any = null;

  // Effective source id: explicit prop wins, else the nearest <Source> ancestor id,
  // else undefined (a sourceless layer e.g. background). Reads the LIVE `ctx`/`srcCtx`
  // at CALL time so a late-resolving <Source> context (parent mounts AFTER this child
  // on React/Vue/Svelte/Angular; async on Lit) is picked up on re-register. `ctx` is
  // the `any` alias so the `.id` read type-checks on the strict bundled leaves.
  resolveSource = () => this.source ?? (this.ctx && this.ctx.id);

  // The last source id we registered with. A nested <Layer> may register on mount
  // (React/Vue/Svelte/Angular) BEFORE its <Source> parent has mounted, so its
  // injected source ctx is null and resolveSource() yields undefined — registering a
  // non-background layer with no source, which applyLayers can't add. When the source
  // ctx resolves we re-register with the now-correct source id (idempotent upsert in
  // the parent registry). null = not yet registered.
  appliedSource: any = null;

  didRegister = false;

  buildSpec = () => ({
  id: this.id,
  type: this.type,
  paint: this.paint,
  layout: this.layout,
  source: this.resolveSource(),
  beforeId: this.beforeId,
  sourceLayer: this.sourceLayer,
  filter: this.filter,
  minzoom: this.minzoom,
  maxzoom: this.maxzoom,
  metadata: this.metadata
});

  // The id this layer is CURRENTLY registered under (module-scope null-let, same reason
  // as `reg`/`ctx` above). An `id` change must unregister the OLD id and register the
  // NEW one; teardown unregisters this tracked id, never `$props.id` (which has already
  // moved on by then).
  registeredId: any = null;

  // React to spec-prop changes (lazy $watch — post-mount transitions). Every one
  // re-publishes the WHOLE spec through buildSpec(); the parent's reconcile diffs it.
  republish = () => {
  if (this.reg && this.registeredId != null) this.reg.update(this.registeredId, this.buildSpec());
};
}
