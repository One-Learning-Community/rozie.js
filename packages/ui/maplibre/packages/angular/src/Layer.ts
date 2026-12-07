import { Component, DestroyRef, NgZone, ViewEncapsulation, effect, inject, input, untracked } from '@angular/core';
import { rozieToken } from '@rozie/runtime-angular';

// Typed public surface: the style-spec types of maplibre-gl, indexed rather than
// hand-rolled. Nothing is exported from here (the family types live in MapLibre.rozie,
// whose barrel carries them), so the six leaf barrels cannot hit a duplicate-export
// collision.
import type { FilterSpecification, LayerSpecification } from 'maplibre-gl';

@Component({
  selector: 'rozie-layer',
  standalone: true,
  template: `

  `,
  styles: [`
    :host(rozie-layer) { display: contents; }
  `],
})
export class Layer {
  private __rozieNgZone = inject(NgZone);
  /**
   * The MapLibre layer id (required). Identifies the layer in the parent `<MapLibre>` registry and the underlying style. Changing it unregisters the old id (the old layer is removed) and registers the new one.
   * @example
   * <rozie-layer id="circles" type="circle" [paint]="{ 'circle-radius': 5 }" />
   */
  id: import('@angular/core').InputSignal<string> = input.required<string>();
  /**
   * The `LayerSpecification.type` — `'circle'` / `'fill'` / `'line'` / `'symbol'` / `'raster'` / `'background'` / … A `'background'` layer needs no source; every other type requires a `source` (explicit or injected from a parent `<Source>`).
   */
  type: import('@angular/core').InputSignal<LayerSpecification['type'] | undefined> = input<LayerSpecification['type'] | undefined>(undefined);
  /**
   * The layer's `paint` properties (the `LayerSpecification.paint` object, e.g. `{ 'line-color': '#e11', 'line-width': 3 }`). Changes are reconciled via `setPaintProperty` with no remount.
   */
  paint: import('@angular/core').InputSignal<LayerSpecification['paint'] | undefined> = input<LayerSpecification['paint'] | undefined>(undefined);
  /**
   * The layer's `layout` properties (the `LayerSpecification.layout` object, e.g. `{ 'line-cap': 'round' }`). Changes are reconciled via `setLayoutProperty` with no remount.
   */
  layout: import('@angular/core').InputSignal<LayerSpecification['layout'] | undefined> = input<LayerSpecification['layout'] | undefined>(undefined);
  /**
   * Explicit source id for the flat shape (a background layer needs none, or a cross-source reference). When omitted inside a `<Source>`, the injected source context supplies the id automatically.
   */
  source: import('@angular/core').InputSignal<string | undefined> = input<string | undefined>(undefined);
  /**
   * The layer inside a vector source to draw (the style spec's `'source-layer'`). Required for any layer on a `vector` source; ignored for GeoJSON.
   */
  sourceLayer: import('@angular/core').InputSignal<string | undefined> = input<string | undefined>(undefined);
  /**
   * A style-spec filter expression (e.g. `['==', ['get', 'kind'], 'park']`). Applied when the layer is added and reconciled with `setFilter` on change; removing it clears the filter.
   */
  filter: import('@angular/core').InputSignal<FilterSpecification | undefined> = input<FilterSpecification | undefined>(undefined);
  /**
   * The minimum zoom level at which the layer is drawn (`LayerSpecification.minzoom`). Reconciled with `setLayerZoomRange` on change.
   */
  minzoom: import('@angular/core').InputSignal<number | undefined> = input<number | undefined>(undefined);
  /**
   * The maximum zoom level at which the layer is drawn (`LayerSpecification.maxzoom`). Reconciled with `setLayerZoomRange` on change.
   */
  maxzoom: import('@angular/core').InputSignal<number | undefined> = input<number | undefined>(undefined);
  /**
   * Arbitrary layer `metadata` (`LayerSpecification.metadata`). Carried on the added layer; changing it re-adds the layer at the same position.
   */
  metadata: import('@angular/core').InputSignal<unknown | undefined> = input<unknown | undefined>(undefined);
  /**
   * Insert this layer immediately **before** the layer with this id, controlling draw order (the `addLayer` `beforeId` argument). Omit to append on top. Changing it later moves the layer with `moveLayer`.
   */
  beforeId: import('@angular/core').InputSignal<string | undefined> = input<string | undefined>(undefined);
  srcCtx = inject(rozieToken('maplibre:source'), { optional: true }) ?? null;
  layers = inject(rozieToken('maplibre:layers'));
  private __rozieDestroyRef = inject(DestroyRef);
  private __rozieWatchInitial_0 = true;
  private __rozieWatchInitial_1 = true;
  private __rozieWatchInitial_2 = true;
  private __rozieWatchInitial_3 = true;
  private __rozieWatchInitial_4 = true;
  private __rozieWatchInitial_5 = true;
  private __rozieWatchInitial_6 = true;
  private __rozieWatchInitial_7 = true;
  private __rozieWatchInitial_8 = true;
  private __rozieWatchInitial_9 = true;
  private __rozieWatchInitial_10 = true;

  constructor() {
    this.reg = this.layers;
    this.ctx = this.srcCtx;
    effect(() => { const __watchVal = (() => this.id())(); untracked(() => { if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((next: any) => {
      if (!this.reg || this.registeredId == null || next === this.registeredId) return;
      this.reg.unregister(this.registeredId);
      this.registeredId = next;
      this.appliedSource = this.resolveSource();
      this.reg.register(next, this.buildSpec());
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.resolveSource())(); untracked(() => { if (this.__rozieWatchInitial_1) { this.__rozieWatchInitial_1 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((src: any) => {
      if (!this.reg || src == null || src === this.appliedSource) return;
      this.appliedSource = src;
      this.reg.update(this.id(), this.buildSpec());
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.paint())(); untracked(() => { if (this.__rozieWatchInitial_2) { this.__rozieWatchInitial_2 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.republish())()); }); });
    effect(() => { const __watchVal = (() => this.layout())(); untracked(() => { if (this.__rozieWatchInitial_3) { this.__rozieWatchInitial_3 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.republish())()); }); });
    effect(() => { const __watchVal = (() => this.type())(); untracked(() => { if (this.__rozieWatchInitial_4) { this.__rozieWatchInitial_4 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.republish())()); }); });
    effect(() => { const __watchVal = (() => this.beforeId())(); untracked(() => { if (this.__rozieWatchInitial_5) { this.__rozieWatchInitial_5 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.republish())()); }); });
    effect(() => { const __watchVal = (() => this.sourceLayer())(); untracked(() => { if (this.__rozieWatchInitial_6) { this.__rozieWatchInitial_6 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.republish())()); }); });
    effect(() => { const __watchVal = (() => this.filter())(); untracked(() => { if (this.__rozieWatchInitial_7) { this.__rozieWatchInitial_7 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.republish())()); }); });
    effect(() => { const __watchVal = (() => this.minzoom())(); untracked(() => { if (this.__rozieWatchInitial_8) { this.__rozieWatchInitial_8 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.republish())()); }); });
    effect(() => { const __watchVal = (() => this.maxzoom())(); untracked(() => { if (this.__rozieWatchInitial_9) { this.__rozieWatchInitial_9 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.republish())()); }); });
    effect(() => { const __watchVal = (() => this.metadata())(); untracked(() => { if (this.__rozieWatchInitial_10) { this.__rozieWatchInitial_10 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.republish())()); }); });
  }

  ngAfterViewInit() {
    this.__rozieNgZone.runOutsideAngular(() => {
      const __id = this.id();
      if (this.reg) {
        this.didRegister = true;
        this.appliedSource = this.resolveSource();
        this.registeredId = __id;
        this.reg.register(__id, this.buildSpec());
      }
      this.__rozieDestroyRef.onDestroy(() => {
        if (this.reg && this.registeredId != null) this.reg.unregister(this.registeredId);
        this.registeredId = null;
      });
    });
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
  resolveSource = () => this.source() ?? (this.ctx && this.ctx.id);
  // The last source id we registered with. A nested <Layer> may register on mount
  // (React/Vue/Svelte/Angular) BEFORE its <Source> parent has mounted, so its
  // injected source ctx is null and resolveSource() yields undefined — registering a
  // non-background layer with no source, which applyLayers can't add. When the source
  // ctx resolves we re-register with the now-correct source id (idempotent upsert in
  // the parent registry). null = not yet registered.
  appliedSource: any = null;
  didRegister = false;
  buildSpec = () => ({
    id: this.id(),
    type: this.type(),
    paint: this.paint(),
    layout: this.layout(),
    source: this.resolveSource(),
    beforeId: this.beforeId(),
    sourceLayer: this.sourceLayer(),
    filter: this.filter(),
    minzoom: this.minzoom(),
    maxzoom: this.maxzoom(),
    metadata: this.metadata()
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

export default Layer;
