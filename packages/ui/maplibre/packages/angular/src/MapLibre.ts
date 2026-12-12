import { Component, ContentChild, DestroyRef, ElementRef, EmbeddedViewRef, NgZone, Renderer2, TemplateRef, ViewContainerRef, ViewEncapsulation, afterRenderEffect, computed, contentChild, contentChildren, effect, forwardRef, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RozieSlot, createRozieAttrApplier, createRozieHostAttrsReader, rozieModel, rozieToken } from '@rozie/runtime-angular';

import maplibregl from 'maplibre-gl';

// The typed public surface (always TypeScript, whatever the script lang).
// Engine types come from the `maplibre-gl` peer and are re-exported so a consumer
// can name them from the package entry. Payload types describe what the wrapper
// ACTUALLY emits (the structured pointer payload, never the raw engine event with
// its circular `target: Map`). Every exported family name carries the `MapLibre`
// prefix (the tuple is `MapLibreLngLat`, not `LngLat`, so it cannot shadow
// maplibre-gl's own `LngLat` class in a consumer that imports both).
import type { AnimationOptions, ControlPosition, EaseToOptions, FilterSpecification, FitBoundsOptions, FlyToOptions, JumpToOptions, LayerSpecification, LngLat, LngLatBounds, LngLatBoundsLike, LngLatLike, MapGeoJSONFeature, MapEventType, MapLibreMap, MapOptions, MarkerOptions, NavigationControlOptions, GeolocateControlOptions, ScaleControlOptions, FullscreenControlOptions, AttributionControlOptions, Point, PointLike, PopupOptions, QueryRenderedFeaturesOptions, SourceSpecification, StyleSpecification } from 'maplibre-gl';
/** A `[lng, lat]` pair — longitude FIRST (MapLibre's order, not Leaflet's `[lat, lng]`). */
export type MapLibreLngLat = [lng: number, lat: number];
/** A `{ lng, lat }` coordinate literal, as the wrapper puts it into event payloads. */
export interface MapLibreLngLatLiteral {
  lng: number;
  lat: number;
}
/** The pointer payload of the six `map*` pointer events — `lngLat` / `point` are `null` when the engine event carries none. */
export interface MapLibrePointerPayload {
  lngLat: MapLibreLngLatLiteral | null;
  point: {
    x: number;
    y: number;
  } | null;
  features: MapGeoJSONFeature[];
  originalEvent: MouseEvent;
}
/** `popupClose` payload — the closed popup's `id` (`undefined` for an id-less entry) and its index in `popups`. */
export interface MapLibrePopupClosePayload {
  id: string | number | undefined;
  index: number;
}
/** `markerDragend` payload — the dragged marker's `id` / `index` and the dropped position. */
export interface MapLibreMarkerDragendPayload {
  id: string | number | undefined;
  index: number;
  lngLat: MapLibreLngLatLiteral;
}
/** The `error` payload the wrapper builds when its own `sources` / `layers` reconcile caught a malformed spec. */
export interface MapLibreReconcileError {
  type: 'error';
  error: Error;
  sourceId?: string;
  layerId?: string;
}
/** The `error` event payload — the engine `ErrorEvent`, or a wrapper reconcile error. */
export type MapLibreErrorPayload = MapEventType['error'] | MapLibreReconcileError;
/** One `markers` entry — extra fields (a label) ride along on the index signature. */
export interface MapLibreMarkerEntry {
  lng: number;
  lat: number;
  id?: string | number;
  anchor?: MarkerOptions['anchor'];
  offset?: MarkerOptions['offset'];
  draggable?: boolean;
  [extra: string]: unknown;
}
/** One `popups` entry — extra fields ride along on the index signature. */
export interface MapLibrePopupEntry {
  lng: number;
  lat: number;
  id?: string | number;
  anchor?: PopupOptions['anchor'];
  offset?: PopupOptions['offset'];
  closeButton?: boolean;
  closeOnClick?: boolean;
  [extra: string]: unknown;
}
/** One `sources` entry — `{ id, spec }`, or a bare `SourceSpecification` carrying an `id`. */
export type MapLibreSourceEntry = {
  id: string;
  spec?: SourceSpecification | null;
} | (SourceSpecification & {
  id: string;
});
/** One `layers` entry — a `LayerSpecification` (with its `id`), plus `beforeId` for draw order. */
export type MapLibreLayerEntry = LayerSpecification & {
  beforeId?: string;
};
/** The five standard controls the wrapper can build. */
export type MapLibreControlType = 'navigation' | 'geolocate' | 'scale' | 'fullscreen' | 'attribution';
/** One `controls` entry — a control name, or `{ type, position?, options? }` with that control's own options type. */
export type MapLibreControl = MapLibreControlType | {
  type: 'navigation';
  position?: ControlPosition;
  options?: NavigationControlOptions;
} | {
  type: 'geolocate';
  position?: ControlPosition;
  options?: GeolocateControlOptions;
} | {
  type: 'scale';
  position?: ControlPosition;
  options?: ScaleControlOptions;
} | {
  type: 'fullscreen';
  position?: ControlPosition;
  options?: FullscreenControlOptions;
} | {
  type: 'attribution';
  position?: ControlPosition;
  options?: AttributionControlOptions;
};
/** The `mapStyle` value — a `StyleSpecification` object or a style URL. */
export type MapLibreStyle = StyleSpecification | string;
export type { AnimationOptions, ControlPosition, EaseToOptions, FilterSpecification, FitBoundsOptions, FlyToOptions, JumpToOptions, LayerSpecification, LngLat, LngLatBounds, LngLatBoundsLike, LngLatLike, MapGeoJSONFeature, MapEventType, MapLibreMap, MapOptions, MarkerOptions, NavigationControlOptions, GeolocateControlOptions, ScaleControlOptions, FullscreenControlOptions, AttributionControlOptions, Point, PointLike, PopupOptions, QueryRenderedFeaturesOptions, SourceSpecification, StyleSpecification };

interface DefaultCtx {}

interface MarkerCtx {
  $implicit: { marker: MapLibreMarkerEntry; index: number };
  marker: MapLibreMarkerEntry;
  index: number;
}

interface PopupCtx {
  $implicit: { popup: MapLibrePopupEntry; index: number };
  popup: MapLibrePopupEntry;
  index: number;
}

interface ControlCtx {
  $implicit: { map: MapLibreMap };
  map: MapLibreMap;
}

interface ReactivePortalHandle {
  update(scope: unknown): void;
  dispose(): void;
}

@Component({
  selector: 'rozie-map-libre',
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `

    <div class="rozie-maplibre" #containerEl #rozieSpread_0 #rozieListenersTarget_1></div>

    <ng-container *ngTemplateOutlet="(defaultTpl ?? __rozieFillMap()['defaultSlot'] ?? templates()?.['defaultSlot'])" />






    <ng-container #rozie_portalAnchor></ng-container>
  `,
  styles: [`
    :host(rozie-map-libre) { display: contents; }
    .rozie-maplibre {
      width: 100%;
      height: 100%;
      min-height: 300px;
      position: relative;
      overflow: hidden;
      border-radius: 6px;
    }

    ::ng-deep .rozie-maplibre .rozie-maplibre-marker {
        cursor: pointer;
      }
    ::ng-deep .rozie-maplibre .rozie-maplibre-control {
        display: flex;
        flex-direction: column;
      }
  `],
  providers: [
    {
      provide: rozieToken('maplibre:sources'),
      useFactory: () => { const __rozieCtxHost = inject(forwardRef(() => MapLibre)); return ({
  register: (id: any, spec: any) => {
    __rozieCtxHost.sourceReg.set({
      ...__rozieCtxHost.sourceReg(),
      [id]: spec
    });
  },
  update: (id: any, spec: any) => {
    __rozieCtxHost.sourceReg.set({
      ...__rozieCtxHost.sourceReg(),
      [id]: spec
    });
  },
  unregister: (id: any) => {
    const n = {
      ...__rozieCtxHost.sourceReg()
    };
    delete n[id];
    __rozieCtxHost.sourceReg.set(n);
  }
}); },
    },
    {
      provide: rozieToken('maplibre:layers'),
      useFactory: () => { const __rozieCtxHost = inject(forwardRef(() => MapLibre)); return ({
  register: (id: any, spec: any) => {
    __rozieCtxHost.layerReg.set({
      ...__rozieCtxHost.layerReg(),
      [id]: spec
    });
  },
  update: (id: any, spec: any) => {
    __rozieCtxHost.layerReg.set({
      ...__rozieCtxHost.layerReg(),
      [id]: spec
    });
  },
  unregister: (id: any) => {
    const n = {
      ...__rozieCtxHost.layerReg()
    };
    delete n[id];
    __rozieCtxHost.layerReg.set(n);
  }
}); },
    },
  ],
})
export class MapLibre {
  private __rozieNgZone = inject(NgZone);
  /**
   * The map center as `[lng, lat]` — **longitude first** (MapLibre's convention, not Leaflet's `[lat, lng]`). Two-way: panning the map writes the new center back through the model path (echo-guarded), and a consumer write `easeTo`s the live map. The `moveend` echo reads `getCenter()` as `[lng, lat]`.
   * @example
   * <rozie-map-libre [(center)]="center" [(zoom)]="zoom" />
   */
  readonly __rozieModelIn_center: import('@angular/core').InputSignal<MapLibreLngLat | undefined> = input<MapLibreLngLat | undefined>(undefined, { alias: 'center' });
  centerChange: import('@angular/core').OutputEmitterRef<MapLibreLngLat> = output<MapLibreLngLat>();
  center: import('@angular/core').ModelSignal<MapLibreLngLat> = rozieModel<MapLibreLngLat, import('@angular/core').ModelSignal<MapLibreLngLat>>(this.__rozieModelIn_center, this.centerChange, (() => [0, 0])(), { signal, computed, untracked });
  /**
   * The zoom level. Two-way: scroll / pinch writes the new zoom back, and a consumer write `easeTo`s the camera. Echo-guarded against the wrapper's own programmatic moves.
   */
  readonly __rozieModelIn_zoom: import('@angular/core').InputSignal<number | undefined> = input<number | undefined>(undefined, { alias: 'zoom' });
  zoomChange: import('@angular/core').OutputEmitterRef<number> = output<number>();
  zoom: import('@angular/core').ModelSignal<number> = rozieModel<number, import('@angular/core').ModelSignal<number>>(this.__rozieModelIn_zoom, this.zoomChange, 1, { signal, computed, untracked });
  /**
   * The map rotation (bearing) in degrees. Two-way via the `rotateend` echo and the `easeTo` reconcile.
   */
  readonly __rozieModelIn_bearing: import('@angular/core').InputSignal<number | undefined> = input<number | undefined>(undefined, { alias: 'bearing' });
  bearingChange: import('@angular/core').OutputEmitterRef<number> = output<number>();
  bearing: import('@angular/core').ModelSignal<number> = rozieModel<number, import('@angular/core').ModelSignal<number>>(this.__rozieModelIn_bearing, this.bearingChange, 0, { signal, computed, untracked });
  /**
   * The map tilt (pitch) in degrees. Two-way via the `pitchend` echo and the `easeTo` reconcile.
   */
  readonly __rozieModelIn_pitch: import('@angular/core').InputSignal<number | undefined> = input<number | undefined>(undefined, { alias: 'pitch' });
  pitchChange: import('@angular/core').OutputEmitterRef<number> = output<number>();
  pitch: import('@angular/core').ModelSignal<number> = rozieModel<number, import('@angular/core').ModelSignal<number>>(this.__rozieModelIn_pitch, this.pitchChange, 0, { signal, computed, untracked });
  /**
   * The map style — a `StyleSpecification` object **or** a style-URL string. Named `mapStyle` (not `style`) because `style` is a reserved attribute across the targets — `react-map-gl` and `vue-maplibre-gl` use the same name for the same reason. Defaults to MapLibre's official no-token demo tiles, so the component "just works" with zero config. Changing it calls `setStyle` (skipped when the new value has the same content) and your `sources` / `layers` are re-applied on the style's `style.load`, so they survive the swap.
   */
  mapStyle: import('@angular/core').InputSignal<MapLibreStyle | undefined> = input<MapLibreStyle | undefined>(undefined);
  /**
   * Minimum zoom level. Applied at construction and via `setMinZoom` on change.
   */
  minZoom: import('@angular/core').InputSignal<number> = input<number>(0);
  /**
   * Maximum zoom level. Applied at construction and via `setMaxZoom` on change.
   */
  maxZoom: import('@angular/core').InputSignal<number> = input<number>(22);
  /**
   * A `LngLatBoundsLike` the camera is constrained to. Applied via `setMaxBounds` on change (pass `undefined` to clear).
   */
  maxBounds: import('@angular/core').InputSignal<LngLatBoundsLike | undefined> = input<LngLatBoundsLike | undefined>(undefined);
  /**
   * **Construction-only** initial fit — a `LngLatBoundsLike` the map fits to on mount (overrides `center` / `zoom` when set). Pair with `fitBoundsOptions`. The fitted camera is written back into the bound `center` / `zoom` models right after mount.
   */
  bounds: import('@angular/core').InputSignal<LngLatBoundsLike | undefined> = input<LngLatBoundsLike | undefined>(undefined);
  /**
   * **Construction-only** options for the initial `bounds` fit (padding, max-zoom, etc.).
   */
  fitBoundsOptions: import('@angular/core').InputSignal<FitBoundsOptions> = input<FitBoundsOptions>((() => ({}))());
  /**
   * Toggle drag-to-pan. Applied at construction and reconciled live via the handler's `enable()` / `disable()`.
   */
  dragPan: import('@angular/core').InputSignal<boolean> = input<boolean>(true);
  /**
   * Toggle right-drag / ctrl-drag rotation. Applied at construction and reconciled live.
   */
  dragRotate: import('@angular/core').InputSignal<boolean> = input<boolean>(true);
  /**
   * Toggle scroll-wheel zoom. Applied at construction and reconciled live.
   */
  scrollZoom: import('@angular/core').InputSignal<boolean> = input<boolean>(true);
  /**
   * Toggle double-click zoom. Applied at construction and reconciled live.
   */
  doubleClickZoom: import('@angular/core').InputSignal<boolean> = input<boolean>(true);
  /**
   * Toggle shift-drag box zoom. Applied at construction and reconciled live.
   */
  boxZoom: import('@angular/core').InputSignal<boolean> = input<boolean>(true);
  /**
   * Toggle keyboard navigation. Applied at construction and reconciled live.
   */
  keyboard: import('@angular/core').InputSignal<boolean> = input<boolean>(true);
  /**
   * Toggle touch pinch-zoom + rotate. Applied at construction and reconciled live.
   */
  touchZoomRotate: import('@angular/core').InputSignal<boolean> = input<boolean>(true);
  /**
   * Toggle two-finger touch pitch. Applied at construction and reconciled live.
   */
  touchPitch: import('@angular/core').InputSignal<boolean> = input<boolean>(true);
  /**
   * The marker data that drives the reactive multi-instance `marker` slot — one entry per marker (`{ lng, lat, id?, anchor?, offset?, draggable?, ... }`). One portal handle mounts per entry; changing the array reconciles markers keep / update / dispose with no remount (position, offset and draggable update in place; an anchor change swaps the engine marker under the same slot content). Controlled semantics: a draggable marker emits `markerDragend` with `{ id, index, lngLat }` — write the new position back into the entry, or the next reconcile restores the array value. Replace the array rather than mutating it in place (Vue / Svelte watch it shallowly). Only meaningful when the `marker` slot is filled.
   */
  markers: import('@angular/core').InputSignal<MapLibreMarkerEntry[]> = input<MapLibreMarkerEntry[]>((() => [])());
  /**
   * The popup data that drives the reactive multi-instance `popup` slot — one entry per popup (`{ lng, lat, id?, anchor?, offset?, closeButton?, closeOnClick?, ... }`). One portal handle mounts per entry. Controlled semantics: closing a popup (its X button, or `closeOnClick`) emits `popupClose` with `{ id, index }` and leaves the entry in place, closed — remove the entry from the array to keep it closed; re-supplying the array reopens a closed entry. Replace the array rather than mutating it in place (Vue / Svelte watch it shallowly). Only meaningful when the `popup` slot is filled.
   */
  popups: import('@angular/core').InputSignal<MapLibrePopupEntry[]> = input<MapLibrePopupEntry[]>((() => [])());
  /**
   * Declarative GeoJSON / vector / raster sources — `[{ id, spec }]` (or a bare `SourceSpecification` carrying an `id`). Reconciled into the live style once it has loaded (`style.load`): a new id is added; a GeoJSON source gets `setData` only when its `data` **reference** changes; any other spec change (a vector `tiles` / `maxzoom`, a GeoJSON `cluster` option, ...) removes the source and its dependent layers and re-adds them; a removed id is removed (its layers first). A source with no `spec` / no `type` yet is skipped; a malformed one surfaces through `error` and never aborts the rest. Replace the array (or the `data` object) rather than mutating it in place — Vue / Svelte watch it shallowly. The config-array authoring shape for sources; declarative `<Source>` / `<Layer>` children are the alternative shape (both feed the same registry).
   */
  sources: import('@angular/core').InputSignal<MapLibreSourceEntry[]> = input<MapLibreSourceEntry[]>((() => [])());
  /**
   * Declarative layers — `LayerSpecification[]` (each with an `id`; the standard `'source-layer'`, `filter`, `minzoom`, `maxzoom` and `metadata` keys are honored, and `beforeId` controls draw order). Reconciled into the live style once it has loaded: a new layer is added; an existing one gets its changed `paint` / `layout` keys set (removed keys reset), `setFilter`, `setLayerZoomRange` and `moveLayer` as needed; a `type` / `source` / `source-layer` / `metadata` change removes and re-adds it at the same position; a removed layer is removed. Replace the array rather than mutating it in place — Vue / Svelte watch it shallowly.
   */
  layers: import('@angular/core').InputSignal<MapLibreLayerEntry[]> = input<MapLibreLayerEntry[]>((() => [])());
  /**
   * Layer ids that are interactive: their feature `mouseenter` / `mouseleave` fire the `mapMouseenter` / `mapMouseleave` events (populating `e.features`), and the four map-level pointer events (`mapClick` / `mapDblclick` / `mapContextmenu` / `mapMousemove`) fill their `features` payload by hit-testing exactly these layers under the pointer (`[]` when none are set or none exist yet). Registered / unregistered per id on change.
   */
  interactiveLayerIds: import('@angular/core').InputSignal<string[]> = input<string[]>((() => [])());
  /**
   * Standard map controls — strings (`'navigation'` / `'geolocate'` / `'scale'` / `'fullscreen'` / `'attribution'`) or `{ type, position?, options? }` objects. The wrapper adds the default attribution control itself, so listing `'attribution'` **replaces** it (one control, not two; `options.attributionControl: false` removes the default). Reconciled (remove-all + re-add) only when the controls deeply change — an inline literal re-created on every render is a no-op.
   */
  controls: import('@angular/core').InputSignal<MapLibreControl[]> = input<MapLibreControl[]>((() => [])());
  /**
   * The raw `MapOptions` passthrough — **construction-only**, spread into the `Map` constructor. A curated prop that differs from its declared default wins over the same `options` key; a curated prop left at its default does not (so `options: { dragRotate: false }` stays disabled). The MapLibre analog of an options bag for anything the curated surface doesn't special-case.
   */
  options: import('@angular/core').InputSignal<Partial<MapOptions>> = input<Partial<MapOptions>>((() => ({}))());
  sourceReg = signal<Record<string, any>>({});
  layerReg = signal<Record<string, any>>({});
  containerEl = viewChild<ElementRef<HTMLDivElement>>('containerEl');
  error: import('@angular/core').OutputEmitterRef<MapLibreErrorPayload> = output<MapLibreErrorPayload>();
  markerDragend: import('@angular/core').OutputEmitterRef<MapLibreMarkerDragendPayload> = output<MapLibreMarkerDragendPayload>();
  popupClose: import('@angular/core').OutputEmitterRef<MapLibrePopupClosePayload> = output<MapLibrePopupClosePayload>();
  mapMouseenter: import('@angular/core').OutputEmitterRef<MapLibrePointerPayload> = output<MapLibrePointerPayload>();
  mapMouseleave: import('@angular/core').OutputEmitterRef<MapLibrePointerPayload> = output<MapLibrePointerPayload>();
  load: import('@angular/core').OutputEmitterRef<MapEventType['load']> = output<MapEventType['load']>();
  idle: import('@angular/core').OutputEmitterRef<MapEventType['idle']> = output<MapEventType['idle']>();
  move: import('@angular/core').OutputEmitterRef<MapEventType['move']> = output<MapEventType['move']>();
  rotate: import('@angular/core').OutputEmitterRef<MapEventType['rotate']> = output<MapEventType['rotate']>();
  mapDragstart: import('@angular/core').OutputEmitterRef<MapEventType['dragstart']> = output<MapEventType['dragstart']>();
  mapDrag: import('@angular/core').OutputEmitterRef<MapEventType['drag']> = output<MapEventType['drag']>();
  mapDragend: import('@angular/core').OutputEmitterRef<MapEventType['dragend']> = output<MapEventType['dragend']>();
  mapClick: import('@angular/core').OutputEmitterRef<MapLibrePointerPayload> = output<MapLibrePointerPayload>();
  mapDblclick: import('@angular/core').OutputEmitterRef<MapLibrePointerPayload> = output<MapLibrePointerPayload>();
  mapContextmenu: import('@angular/core').OutputEmitterRef<MapLibrePointerPayload> = output<MapLibrePointerPayload>();
  mapMousemove: import('@angular/core').OutputEmitterRef<MapLibrePointerPayload> = output<MapLibrePointerPayload>();
  styledata: import('@angular/core').OutputEmitterRef<MapEventType['styledata']> = output<MapEventType['styledata']>();
  sourcedata: import('@angular/core').OutputEmitterRef<MapEventType['sourcedata']> = output<MapEventType['sourcedata']>();
  moveend: import('@angular/core').OutputEmitterRef<MapEventType['moveend']> = output<MapEventType['moveend']>();
  zoomend: import('@angular/core').OutputEmitterRef<MapEventType['zoomend']> = output<MapEventType['zoomend']>();
  rotateend: import('@angular/core').OutputEmitterRef<MapEventType['rotateend']> = output<MapEventType['rotateend']>();
  pitchend: import('@angular/core').OutputEmitterRef<MapEventType['pitchend']> = output<MapEventType['pitchend']>();
  @ContentChild('defaultSlot', { read: TemplateRef }) defaultTpl?: TemplateRef<DefaultCtx>;
  @ContentChild('marker', { read: TemplateRef }) markerTpl?: TemplateRef<MarkerCtx>;
  @ContentChild('popup', { read: TemplateRef }) popupTpl?: TemplateRef<PopupCtx>;
  @ContentChild('control', { read: TemplateRef }) controlTpl?: TemplateRef<ControlCtx>;
  templates: import('@angular/core').InputSignal<Record<string, TemplateRef<unknown>> | undefined> = input<Record<string, TemplateRef<unknown>> | undefined>(undefined);
  __rozieFills = contentChildren(RozieSlot, { descendants: true });
  __rozieFillMap = computed(() => {
    const map = Object.create(null) as Record<string, TemplateRef<unknown>>;
    for (const f of this.__rozieFills()) {
      const k = f.rozieSlot();
      if (k == null) continue;
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      map[k === '' ? 'defaultSlot' : k] = f.templateRef;
    }
    return map;
  });
  private _portalViews = new Set<EmbeddedViewRef<unknown>>();
  private _portalAnchor = viewChild('rozie_portalAnchor', { read: ViewContainerRef });
  private _markerTpl = contentChild('marker', { read: TemplateRef });
  private _popupTpl = contentChild('popup', { read: TemplateRef });
  private _controlTpl = contentChild('control', { read: TemplateRef });
  private portals = {
    marker: (container: HTMLElement, scope: { marker: MapLibreMarkerEntry; index: number }): ReactivePortalHandle => {
      const tpl = this._markerTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return { update() {}, dispose() {} };
      return this.__rozieNgZone.run((): ReactivePortalHandle => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-marker', 'f1ee1082');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return {
        update: (s: unknown): void => {
          this.__rozieNgZone.run(() => {
            Object.assign(view.context as object, s as object, { $implicit: s });
            view.detectChanges();
          });
        },
        dispose: (): void => {
          view.destroy();
          this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        },
      };
      });
    },
    popup: (container: HTMLElement, scope: { popup: MapLibrePopupEntry; index: number }): ReactivePortalHandle => {
      const tpl = this._popupTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return { update() {}, dispose() {} };
      return this.__rozieNgZone.run((): ReactivePortalHandle => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-popup', 'f1ee1082');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return {
        update: (s: unknown): void => {
          this.__rozieNgZone.run(() => {
            Object.assign(view.context as object, s as object, { $implicit: s });
            view.detectChanges();
          });
        },
        dispose: (): void => {
          view.destroy();
          this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        },
      };
      });
    },
    control: (container: HTMLElement, scope: { map: MapLibreMap }): (() => void) => {
      const tpl = this._controlTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-control', 'f1ee1082');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        view.destroy();
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
      };
      });
    },
  };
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
  private __rozieWatchInitial_11 = true;
  private __rozieWatchInitial_12 = true;
  private __rozieWatchInitial_13 = true;
  private __rozieWatchInitial_14 = true;
  private __rozieWatchInitial_15 = true;
  private __rozieWatchInitial_16 = true;
  private __rozieWatchInitial_17 = true;
  private __rozieWatchInitial_18 = true;
  private __rozieWatchInitial_19 = true;
  private __rozieWatchInitial_20 = true;
  private __rozieWatchInitial_21 = true;
  private __rozieWatchInitial_22 = true;
  private __rozieWatchInitial_23 = true;

  constructor() {
    effect(() => { const __watchVal = (() => this.center())(); untracked(() => { if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (!this.instance || !Array.isArray(v) || v.length !== 2) return;
      const c = this.instance.getCenter();
      if (v[0] === c.lng && v[1] === c.lat) return;
      this.haltMotion();
      this.instance.easeTo({
        center: v,
        animate: false
      }, this.PROGRAMMATIC);
      const c2 = this.instance.getCenter();
      if (Math.abs(c2.lng - v[0]) > 1e-9 || Math.abs(c2.lat - v[1]) > 1e-9) this.__rozieNgZone.run(() => this.center.set([c2.lng, c2.lat]));
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.zoom())(); untracked(() => { if (this.__rozieWatchInitial_1) { this.__rozieWatchInitial_1 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (!this.instance || typeof v !== 'number' || v === this.instance.getZoom()) return;
      this.haltMotion();
      this.instance.easeTo({
        zoom: v,
        animate: false
      }, this.PROGRAMMATIC);
      const z = this.instance.getZoom();
      if (Math.abs(z - v) > 1e-9) this.__rozieNgZone.run(() => this.zoom.set(z));
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.bearing())(); untracked(() => { if (this.__rozieWatchInitial_2) { this.__rozieWatchInitial_2 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (!this.instance || typeof v !== 'number' || v === this.instance.getBearing()) return;
      this.haltMotion();
      this.instance.easeTo({
        bearing: v,
        animate: false
      }, this.PROGRAMMATIC);
      const b = this.instance.getBearing();
      if (Math.abs(b - v) > 1e-9) this.__rozieNgZone.run(() => this.bearing.set(b));
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.pitch())(); untracked(() => { if (this.__rozieWatchInitial_3) { this.__rozieWatchInitial_3 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (!this.instance || typeof v !== 'number' || v === this.instance.getPitch()) return;
      this.haltMotion();
      this.instance.easeTo({
        pitch: v,
        animate: false
      }, this.PROGRAMMATIC);
      const p = this.instance.getPitch();
      if (Math.abs(p - v) > 1e-9) this.__rozieNgZone.run(() => this.pitch.set(p));
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.mapStyle())(); untracked(() => { if (this.__rozieWatchInitial_4) { this.__rozieWatchInitial_4 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (!this.instance) return;
      const opts = this.options();
      const next = v ?? (opts ? opts.style : undefined) ?? this.DEFAULT_STYLE;
      const key = this.keyOf(next);
      if (this.sameKey(key, this.lastStyleKey)) return;
      this.lastStyleKey = key;
      this.instance.setStyle(next);
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.minZoom())(); untracked(() => { if (this.__rozieWatchInitial_5) { this.__rozieWatchInitial_5 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (this.instance && typeof v === 'number') this.instance.setMinZoom(v);
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.maxZoom())(); untracked(() => { if (this.__rozieWatchInitial_6) { this.__rozieWatchInitial_6 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (this.instance && typeof v === 'number') this.instance.setMaxZoom(v);
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.maxBounds())(); untracked(() => { if (this.__rozieWatchInitial_7) { this.__rozieWatchInitial_7 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (!this.instance) return;
      const next = v || null;
      const key = this.keyOf(next);
      if (this.sameKey(key, this.lastMaxBoundsKey)) return;
      this.lastMaxBoundsKey = key;
      this.instance.setMaxBounds(next);
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.markers())(); untracked(() => { if (this.__rozieWatchInitial_8) { this.__rozieWatchInitial_8 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => this.reconcileMarkers(v))(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.popups())(); untracked(() => { if (this.__rozieWatchInitial_9) { this.__rozieWatchInitial_9 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => this.reconcilePopups(v))(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.sources())(); untracked(() => { if (this.__rozieWatchInitial_10) { this.__rozieWatchInitial_10 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyLayers())()); }); });
    effect(() => { const __watchVal = (() => this.layers())(); untracked(() => { if (this.__rozieWatchInitial_11) { this.__rozieWatchInitial_11 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyLayers())()); }); });
    effect(() => { const __watchVal = (() => this.sourceReg())(); untracked(() => { if (this.__rozieWatchInitial_12) { this.__rozieWatchInitial_12 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyLayers())()); }); });
    effect(() => { const __watchVal = (() => this.layerReg())(); untracked(() => { if (this.__rozieWatchInitial_13) { this.__rozieWatchInitial_13 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyLayers())()); }); });
    effect(() => { const __watchVal = (() => this.interactiveLayerIds())(); untracked(() => { if (this.__rozieWatchInitial_14) { this.__rozieWatchInitial_14 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => this.reconcileInteractive(v))(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.controls())(); untracked(() => { if (this.__rozieWatchInitial_15) { this.__rozieWatchInitial_15 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyControls(false))()); }); });
    effect(() => { const __watchVal = (() => this.dragPan())(); untracked(() => { if (this.__rozieWatchInitial_16) { this.__rozieWatchInitial_16 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyInteractionToggles())()); }); });
    effect(() => { const __watchVal = (() => this.dragRotate())(); untracked(() => { if (this.__rozieWatchInitial_17) { this.__rozieWatchInitial_17 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyInteractionToggles())()); }); });
    effect(() => { const __watchVal = (() => this.scrollZoom())(); untracked(() => { if (this.__rozieWatchInitial_18) { this.__rozieWatchInitial_18 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyInteractionToggles())()); }); });
    effect(() => { const __watchVal = (() => this.doubleClickZoom())(); untracked(() => { if (this.__rozieWatchInitial_19) { this.__rozieWatchInitial_19 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyInteractionToggles())()); }); });
    effect(() => { const __watchVal = (() => this.boxZoom())(); untracked(() => { if (this.__rozieWatchInitial_20) { this.__rozieWatchInitial_20 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyInteractionToggles())()); }); });
    effect(() => { const __watchVal = (() => this.keyboard())(); untracked(() => { if (this.__rozieWatchInitial_21) { this.__rozieWatchInitial_21 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyInteractionToggles())()); }); });
    effect(() => { const __watchVal = (() => this.touchZoomRotate())(); untracked(() => { if (this.__rozieWatchInitial_22) { this.__rozieWatchInitial_22 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyInteractionToggles())()); }); });
    effect(() => { const __watchVal = (() => this.touchPitch())(); untracked(() => { if (this.__rozieWatchInitial_23) { this.__rozieWatchInitial_23 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.applyInteractionToggles())()); }); });
  }

  ngAfterViewInit() {
    this.__rozieNgZone.runOutsideAngular(() => {
      const __mapStyle = this.mapStyle();
      const __minZoom = this.minZoom();
      const __maxZoom = this.maxZoom();
      const __maxBounds = this.maxBounds();
      const __bounds = this.bounds();
      const __fitBoundsOptions = this.fitBoundsOptions();
      const el = this.containerEl()?.nativeElement;

      // seed the null-let tracking arrays (declared null so typeNeutralize types them
      // `any`; the reconcile/teardown code only runs after this mount init).
      // seed the null-let tracking arrays (declared null so typeNeutralize types them
      // `any`; the reconcile/teardown code only runs after this mount init).
      this.controlInstances = [];
      this.appliedLayerIds = [];
      this.appliedSourceIds = [];

      // SSR / detached-container fence: the engine needs a real DOM. Wrapped in a
      // condition (not an early return) so the trailing teardown stays the single
      // returned function — the Solid emitter hoists that return into a sibling cleanup.
      // SSR / detached-container fence: the engine needs a real DOM. Wrapped in a
      // condition (not an early return) so the trailing teardown stays the single
      // returned function — the Solid emitter hoists that return into a sibling cleanup.
      if (el && typeof window !== 'undefined') {
        // mapOptions is a null-let so the bundled-leaf typeNeutralize pass annotates it
        // `any` — MapLibre's MapOptions strict-types center (LngLatLike tuple), style
        // (string|StyleSpecification) and maxBounds/bounds (LngLatBoundsLike), which the
        // loosely-typed .rozie props (any[] / unknown) don't satisfy under the strict
        // react/solid/lit tsc. Routing the construction through an `any` options object
        // is the .rozie-native fix (no codegen type-aid, no lang="ts") — the same
        // null-let idiom `let instance = null` already relies on.
        //
        // Precedence: engine default style < `options` passthrough < every curated prop
        // that differs from its DECLARED DEFAULT. A curated prop left at its default must
        // not beat an `options` key (that is what "passthrough" means).
        let mapOptions: any = null;
        mapOptions = {
          container: el,
          style: this.DEFAULT_STYLE,
          ...this.options(),
          // the wrapper owns the default attribution control (see applyControls).
          attributionControl: false
        };
        if (__mapStyle !== undefined) mapOptions.style = __mapStyle;
        if (!this.sameCenter(this.center(), [0, 0])) mapOptions.center = this.center();
        if (this.zoom() !== 1) mapOptions.zoom = this.zoom();
        if (this.bearing() !== 0) mapOptions.bearing = this.bearing();
        if (this.pitch() !== 0) mapOptions.pitch = this.pitch();
        if (__minZoom !== 0) mapOptions.minZoom = __minZoom;
        if (__maxZoom !== 22) mapOptions.maxZoom = __maxZoom;
        if (__maxBounds != null) mapOptions.maxBounds = __maxBounds;
        if (__bounds != null) mapOptions.bounds = __bounds;
        if (__fitBoundsOptions && Object.keys(__fitBoundsOptions).length > 0) {
          mapOptions.fitBoundsOptions = __fitBoundsOptions;
        }
        if (this.dragPan() === false) mapOptions.dragPan = false;
        if (this.dragRotate() === false) mapOptions.dragRotate = false;
        if (this.scrollZoom() === false) mapOptions.scrollZoom = false;
        if (this.doubleClickZoom() === false) mapOptions.doubleClickZoom = false;
        if (this.boxZoom() === false) mapOptions.boxZoom = false;
        if (this.keyboard() === false) mapOptions.keyboard = false;
        if (this.touchZoomRotate() === false) mapOptions.touchZoomRotate = false;
        if (this.touchPitch() === false) mapOptions.touchPitch = false;
        this.lastStyleKey = this.keyOf(mapOptions.style);
        this.lastMaxBoundsKey = this.keyOf(mapOptions.maxBounds || null);
        this.instance = new maplibregl.Map(mapOptions);
        const created = this.instance;

        // style readiness (F1) — registered FIRST. The constructor's initial style load is
        // asynchronous, so these catch it; a mapStyle swap that takes the synchronous diff
        // path fires its `style.load` inside setStyle(), which only a listener registered
        // BEFORE the swap (this one) can see.
        this.instance.on('styledataloading', () => {
          this.styleReady = false;
        });
        this.instance.on('style.load', () => {
          this.styleReady = true;
          this.applyLayers();
        });

        // ─── forward map events ─────────────────────────────────────────────────
        // NOTE: the CONTINUOUS `zoom` and `pitch` events are deliberately NOT forwarded
        // — `zoom` and `pitch` are also two-way `model: true` camera props, and a same-
        // named emit collides with the model on Vue (defineModel vs defineEmits) and
        // Angular (ModelSignal vs OutputEmitterRef). The two-way binding already conveys
        // zoom/pitch changes; consumers wanting an event get the terminal `zoomend` /
        // `pitchend` below. `move`/`rotate` have no such clash (the models are `center`
        // and `bearing`, not `move`/`rotate`), so those continuous events stay.
        this.instance.on('load', (e: any) => this.__rozieNgZone.run(() => this.load.emit(e)));
        this.instance.on('idle', (e: any) => this.__rozieNgZone.run(() => this.idle.emit(e)));
        this.instance.on('move', (e: any) => this.__rozieNgZone.run(() => this.move.emit(e)));
        this.instance.on('rotate', (e: any) => this.__rozieNgZone.run(() => this.rotate.emit(e)));
        // The map drag-pan family carries a `map` prefix too (mapDragstart / mapDrag /
        // mapDragend): a same-named emit collides with the NATIVE HTML5 drag events
        // (dragstart / drag / dragend) that bubble out of draggable content — e.g. an
        // `<img>` inside a marker slot — which on Angular binds the component OUTPUT and the
        // native listener, and on Lit is heard by the same addEventListener. The ENGINE
        // event names passed to `instance.on` stay as MapLibre spells them.
        this.instance.on('dragstart', (e: any) => this.__rozieNgZone.run(() => this.mapDragstart.emit(e)));
        this.instance.on('drag', (e: any) => this.__rozieNgZone.run(() => this.mapDrag.emit(e)));
        this.instance.on('dragend', (e: any) => this.__rozieNgZone.run(() => this.mapDragend.emit(e)));
        // The POINTER emits carry a `map` prefix (mapClick / mapDblclick / mapContextmenu
        // / mapMousemove, plus the layer-scoped mapMouseenter / mapMouseleave above): a
        // same-named emit collides with the NATIVE DOM event that bubbles out of the
        // canvas — on Angular a host `(click)` binds the component output AND the native
        // listener, and on Lit `addEventListener('click')` hears both (the component
        // listener unwraps `.detail`, so a native click hands over the click count). Same
        // collision-class family as the zoom/pitch model note above. The ENGINE event
        // names passed to `instance.on` stay as MapLibre spells them. The four MAP-level
        // ones fill `features` by hit-testing `interactiveLayerIds` (mapPayload).
        this.instance.on('click', (e: any) => this.__rozieNgZone.run(() => this.mapClick.emit(this.mapPayload(e))));
        this.instance.on('dblclick', (e: any) => this.__rozieNgZone.run(() => this.mapDblclick.emit(this.mapPayload(e))));
        this.instance.on('contextmenu', (e: any) => this.__rozieNgZone.run(() => this.mapContextmenu.emit(this.mapPayload(e))));
        this.instance.on('mousemove', (e: any) => this.__rozieNgZone.run(() => this.mapMousemove.emit(this.mapPayload(e))));
        this.instance.on('error', (e: any) => this.__rozieNgZone.run(() => this.error.emit(e)));
        this.instance.on('styledata', (e: any) => this.__rozieNgZone.run(() => this.styledata.emit(e)));
        this.instance.on('sourcedata', (e: any) => this.__rozieNgZone.run(() => this.sourcedata.emit(e)));

        // ─── camera-lifecycle + two-way echo (echo-guarded) ─────────────────────
        this.instance.on('moveend', (e: any) => {
          this.__rozieNgZone.run(() => this.moveend.emit(e));
          if (e.rozieProgrammatic || this.suppressEcho) return;
          const c = this.instance.getCenter();
          const next = [c.lng, c.lat];
          // literal written inline so it is contextually typed as the `[lng, lat]` tuple
          if (!this.sameCenter(next, this.center())) this.__rozieNgZone.run(() => this.center.set([c.lng, c.lat]));
          const z = this.instance.getZoom();
          if (z !== this.zoom()) this.__rozieNgZone.run(() => this.zoom.set(z));
        });
        this.instance.on('zoomend', (e: any) => {
          this.__rozieNgZone.run(() => this.zoomend.emit(e));
          if (e.rozieProgrammatic || this.suppressEcho) return;
          const z = this.instance.getZoom();
          if (z !== this.zoom()) this.__rozieNgZone.run(() => this.zoom.set(z));
        });
        this.instance.on('rotateend', (e: any) => {
          this.__rozieNgZone.run(() => this.rotateend.emit(e));
          if (e.rozieProgrammatic || this.suppressEcho) return;
          const b = this.instance.getBearing();
          if (b !== this.bearing()) this.__rozieNgZone.run(() => this.bearing.set(b));
        });
        this.instance.on('pitchend', (e: any) => {
          this.__rozieNgZone.run(() => this.pitchend.emit(e));
          if (e.rozieProgrammatic || this.suppressEcho) return;
          const p = this.instance.getPitch();
          if (p !== this.pitch()) this.__rozieNgZone.run(() => this.pitch.set(p));
        });

        // Camera write-back (F10): construction can leave the live camera somewhere the
        // models do not say — `bounds` fits it (the fit's moveend fires inside the
        // constructor, before any listener exists), `options` may carry camera keys, and
        // the engine clamps against minZoom/maxZoom/maxBounds. Write the live values back
        // ONCE, deferred a microtask so the model write stays out of the mount lifecycle
        // (Angular NG0100, Lit change-in-update, React setState-in-effect), and only while
        // this is still the live instance (React StrictMode / Lit reconnect replace it).
        Promise.resolve().then(() => {
          if (this.instance !== created) return;
          const c = created.getCenter();
          if (Math.abs(c.lng - this.center()[0]) > 1e-9 || Math.abs(c.lat - this.center()[1]) > 1e-9) {
            this.__rozieNgZone.run(() => this.center.set([c.lng, c.lat]));
          }
          const z = created.getZoom();
          if (Math.abs(z - this.zoom()) > 1e-9) this.__rozieNgZone.run(() => this.zoom.set(z));
          const b = created.getBearing();
          if (Math.abs(b - this.bearing()) > 1e-9) this.__rozieNgZone.run(() => this.bearing.set(b));
          const p = created.getPitch();
          if (Math.abs(p - this.pitch()) > 1e-9) this.__rozieNgZone.run(() => this.pitch.set(p));
        });

        // ─── mount-once custom CONTROL portal slot ──────────────────────────────
        if ((this.controlTpl ?? this.__rozieFillMap()['control'] ?? this.templates()?.['control'])) {
          const host = document.createElement('div');
          host.className = 'maplibregl-ctrl rozie-maplibre-control';
          this.customControl = {
            onAdd() {
              return host;
            },
            onRemove() {
              if (host.parentNode) host.parentNode.removeChild(host);
            }
          };
          this.instance.addControl(this.customControl, 'top-right');
          this.controlDispose = this.portals.control(host, {
            map: this.instance
          });
        }

        // standard controls don't need style load. Interaction toggles are NOT re-applied
        // here: construction already applied them, and re-applying the PROP values would
        // re-enable a handler that `options` disabled.
        this.applyControls(true);

        // markers/popups/interactive are DOM/event overlays — no style-load gate.
        this.reconcileMarkers(this.markers());
        this.reconcilePopups(this.popups());
        this.reconcileInteractive(this.interactiveLayerIds());

        // sources/layers apply from the `style.load` listener above (styleReady gate).
      }
      this.__rozieDestroyRef.onDestroy(() => {
        for (const [, entry] of this.markerEntries as any) {
          entry.handle.dispose();
          entry.engine.remove();
        }
        this.markerEntries.clear();
        for (const [, entry] of this.popupEntries as any) {
          entry.handle.dispose();
          this.dropPopup(entry);
        }
        this.popupEntries.clear();
        this.featureListeners.clear();
        if (this.controlDispose) this.controlDispose();
        this.controlDispose = null;
        this.customControl = null;
        this.controlInstances = [];
        this.appliedLayerIds = [];
        this.appliedSourceIds = [];
        this.sourceRecords.clear();
        this.layerRecords.clear();
        this.styleReady = false;
        this.lastStyleKey = null;
        this.lastControlsKey = null;
        this.lastMaxBoundsKey = null;
        this.suppressEcho = false;
        if (this.instance) this.instance.remove();
        // the docs promise getMap() returns null after destroy; Lit re-runs the mount on
        // a reconnect with the SAME element, so nothing may leak from the old instance.
        this.instance = null;
      });
    });
    this.__rozieDestroyRef.onDestroy(() => {
      for (const view of this._portalViews) {
        try {
          view.destroy();
        } catch (err) {
          console.error(err);
        }
      }
      this._portalViews.clear();
    });
  }

  instance: any = null;
  // MapLibre's official no-token demo tiles — the zero-config `mapStyle` fallback
  // (the prop default is `undefined`; see the prop note).
  DEFAULT_STYLE = 'https://demotiles.maplibre.org/style.json';
  // The eventData merged onto programmatic camera ops so the camera-lifecycle echo
  // handlers can ignore our own moves (the documented MapLibre echo-guard — robust
  // across batched ops where Leaflet's single boolean would race).
  PROGRAMMATIC = {
    rozieProgrammatic: true
  };
  // Live entry maps for the REACTIVE MULTI-INSTANCE portal slots — keyed by
  // 'id:<entry.id>' (an entry with an id) or 'idx:<index>' (an id-less entry), so an
  // id-less entry at index 1 can never collide with an entry whose id is 1. Each
  // value: { engine, handle, el, data, index, ... }. COMPONENT-scope (not
  // $onMount-local) so the $onMount-returned teardown — which the Solid emitter
  // hoists into a sibling onCleanup() OUTSIDE the mount IIFE — keeps them in scope.
  markerEntries = new Map();
  popupEntries = new Map();
  // ─── style readiness (F1) ────────────────────────────────────────────────────
  // `map.isStyleLoaded()` is NOT a safe gate for addSource/addLayer/setData: in
  // maplibre-gl 5 it is false while ANY tile manager is loading, but those calls only
  // need the style object itself to be loaded. So the wrapper tracks readiness from the
  // style's own lifecycle instead: `styledataloading` (a brand-new Style object started
  // loading — constructor / full rebuild) clears the flag, `style.load` (a load finished,
  // or a diff setStyle applied its operations) sets it and re-runs the reconcile. Both
  // listeners are persistent and registered right after construction; teardown resets
  // the flag so a Lit reconnect / React StrictMode remount starts clean.
  styleReady = false;
  // last-applied keys (null-lets → `any`) so a prop that merely got a fresh identity
  // (an inline literal re-created every React render) does not re-run the engine call.
  lastStyleKey: any = null;
  lastControlsKey: any = null;
  lastMaxBoundsKey: any = null;
  // true only for the synchronous window around `instance.stop()` — the echo handlers
  // skip those interrupted-animation `*end` events (the flag is set and cleared in the
  // same tick, never read asynchronously).
  suppressEcho = false;
  // per-id last-applied records for the source/layer reconcile. Values are plain
  // objects; `new Map()` is `Map<any, any>` so no shape typing is needed.
  sourceRecords = new Map();
  layerRecords = new Map();
  // standard-control instances (so a controls-prop change can remove + re-add) and
  // the mount-once custom-control portal dispose. controlInstances is a null-let
  // (→ typeNeutralize `any`) initialized to [] in $onMount: a bare `let x = []`
  // infers `never[]` under the strict framework-typecheck harness and rejects the
  // `any` control instances pushed into it.
  controlInstances: any = null;
  controlDispose: any = null;
  customControl: any = null;
  // layer-scoped feature listeners, registered per interactiveLayerId so they can
  // be unregistered on change. id → { enter, leave }.
  featureListeners = new Map();
  // previously-applied source/layer ids (null-lets → `any`, [] in $onMount; same
  // never[] reason as controlInstances) so a sources/layers prop change can remove
  // the dropped ones.
  appliedLayerIds: any = null;
  appliedSourceIds: any = null;
  // ─── pure helpers (no sigils → safe at top level) ───────────────────────────
  sameCenter = (a: any, b: any) => Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1];
  // JSON-based stable key. `null` means "could not serialize" and is treated as
  // CHANGED by sameKey (so an unserializable value is simply re-applied, never skipped).
  keyOf = (v: any) => {
    if (v === undefined) return 'undefined';
    try {
      return JSON.stringify(v);
    } catch (e: any) {
      return null;
    }
  };
  sameKey = (a: any, b: any) => a !== null && b !== null && a === b;
  // a source entry is `{ id, spec }` (the registry / config-array shape) or a bare
  // SourceSpecification carrying an `id`.
  specOf = (s: any) => s && Object.prototype.hasOwnProperty.call(s, 'spec') ? s.spec : s;
  // the part of a source spec whose change requires a remove + re-add. For a GeoJSON
  // source the `data` is excluded (it goes through setData, compared by reference).
  specKey = (spec: any) => {
    let rest: any = null;
    rest = {
      ...spec
    };
    if (spec.type === 'geojson') delete rest.data;
    return this.keyOf(rest);
  };
  // { propName: keyOf(value) } for a paint / layout object.
  keysOf = (obj: any) => {
    let out: any = null;
    out = {};
    if (obj) for (const k in obj) out[k] = this.keyOf(obj[k]);
    return out;
  };
  // A CLEAN LayerSpecification from a registry / config-array entry: every key except
  // `beforeId` (the addLayer 2nd argument, not a spec key), the camelCase `sourceLayer`
  // (the <Layer> prop spelling) mapped onto the standard `'source-layer'` key unless that
  // key is already set, undefined / null keys dropped (MapLibre v5 rejects an undefined
  // `layout`), and `source` dropped for a background layer (v5 rejects ANY source key
  // on one). null-let → `any` so the dynamic key writes type-check on the strict leaves.
  buildClean = (l: any) => {
    let clean: any = null;
    clean = {};
    for (const k in l) {
      if (k === 'beforeId') continue;
      if (l[k] === undefined || l[k] === null) continue;
      clean[k] = l[k];
    }
    if (clean.sourceLayer !== undefined) {
      if (clean['source-layer'] === undefined) clean['source-layer'] = clean.sourceLayer;
      delete clean.sourceLayer;
    }
    if (l.type === 'background') delete clean.source;
    return clean;
  };
  structKeyOf = (clean: any) => this.keyOf({
    t: clean.type,
    s: clean.source,
    sl: clean['source-layer'],
    m: clean.metadata
  });
  // the last-applied record for a layer just added to the engine; `before` is the beforeId
  // it was actually placed with (null = on top / auto position).
  layerRecordOf = (clean: any, struct: any, before: any) => ({
    struct,
    paint: this.keysOf(clean.paint),
    layout: this.keysOf(clean.layout),
    filter: this.keyOf(clean.filter),
    zoom: this.keyOf([clean.minzoom, clean.maxzoom]),
    beforeUsed: before !== undefined ? before : null
  });
  // structured pointer-event payload — stable across targets, avoids handing the
  // raw engine event (with its circular `target: Map`) to consumers.
  payload = (e: any) => ({
    lngLat: e.lngLat ? {
      lng: e.lngLat.lng,
      lat: e.lngLat.lat
    } : null,
    point: e.point ? {
      x: e.point.x,
      y: e.point.y
    } : null,
    features: e.features || [],
    originalEvent: e.originalEvent
  });
  // surface a reconcile failure through the `error` emit and keep going (one bad
  // spec must never abort the rest of the reconcile).
  reportError = (err: any, key: any, id: any) => this.__rozieNgZone.run(() => this.error.emit({
    type: 'error',
    error: err,
    [key]: id
  }));
  // MAP-LEVEL pointer payload: `features` is filled by hit-testing the interactive
  // layers under the pointer (the documented contract of `interactiveLayerIds`). The
  // layer-scoped mapMouseenter / mapMouseleave keep the engine's own `e.features`.
  mapPayload = (e: any) => {
    const __interactiveLayerIds = this.interactiveLayerIds();
    let features = [];
    if (this.instance && e && e.point) {
      const ids = (Array.isArray(__interactiveLayerIds) ? __interactiveLayerIds : []).filter((id: any) => id && this.instance.getLayer(id));
      if (ids.length > 0) {
        try {
          features = this.instance.queryRenderedFeatures(e.point, {
            layers: ids
          });
        } catch (err: any) {
          features = [];
        }
      }
    }
    return {
      ...this.payload(e),
      features
    };
  };
  buildControl = (spec: any) => {
    const type = typeof spec === 'string' ? spec : spec.type;
    const opts = typeof spec === 'object' && spec.options || {};
    if (type === 'navigation') return new maplibregl.NavigationControl(opts);
    if (type === 'geolocate') return new maplibregl.GeolocateControl(opts);
    if (type === 'scale') return new maplibregl.ScaleControl(opts);
    if (type === 'fullscreen') return new maplibregl.FullscreenControl(opts);
    if (type === 'attribution') return new maplibregl.AttributionControl(opts);
    return null;
  };
  // Standard controls reconcile — no reactive-portal handle to manage here, so
  // nothing ever needed mount scope (this was never a $portals/$emit constraint —
  // $emit never forces mount scope on any target). Remove-all + re-add, but ONLY when
  // the controls actually changed (stable key) or on the mount call (`force`): an inline
  // literal re-created on every React render must not tear the controls down each time.
  // The wrapper owns the DEFAULT attribution control (the constructor is always given
  // `attributionControl: false`): when `controls` has no 'attribution' entry and
  // `options.attributionControl` is not false, it adds one as part of the managed set, so
  // listing 'attribution' REPLACES the default instead of stacking a second one.
  applyControls = (force: any) => {
    const __controls = this.controls();
    const __options = this.options();
    if (!this.instance) return;
    const list = Array.isArray(__controls) ? __controls : [];
    const key = this.keyOf(list);
    if (!force && this.sameKey(key, this.lastControlsKey)) return;
    this.lastControlsKey = key;
    for (const c of this.controlInstances as any) this.instance.removeControl(c);
    this.controlInstances = [];
    const wantsAttribution = list.some((s: any) => s && (s === 'attribution' || s.type === 'attribution'));
    const attributionOpt = __options ? __options.attributionControl : undefined;
    if (!wantsAttribution && attributionOpt !== false) {
      const dflt = new maplibregl.AttributionControl(attributionOpt && typeof attributionOpt === 'object' ? attributionOpt : undefined);
      this.instance.addControl(dflt);
      this.controlInstances.push(dflt);
    }
    for (const spec of list as any) {
      if (!spec) continue;
      const ctrl = this.buildControl(spec);
      if (!ctrl) continue;
      const position = typeof spec === 'object' && spec.position || undefined;
      this.instance.addControl(ctrl, position);
      this.controlInstances.push(ctrl);
    }
  };
  // Interaction-toggle reconcile — each toggle maps to a runtime handler object.
  applyInteractionToggles = () => {
    if (!this.instance) return;
    const set = (name: any, on: any) => {
      const handler = this.instance[name];
      if (handler) on ? handler.enable() : handler.disable();
    };
    set('dragPan', this.dragPan());
    set('dragRotate', this.dragRotate());
    set('scrollZoom', this.scrollZoom());
    set('doubleClickZoom', this.doubleClickZoom());
    set('boxZoom', this.boxZoom());
    set('keyboard', this.keyboard());
    set('touchZoomRotate', this.touchZoomRotate());
    set('touchPitch', this.touchPitch());
  };
  // remove every style layer that reads from `sourceId` (a source cannot be removed or
  // re-added while a layer still uses it).
  removeLayersOf = (sourceId: any) => {
    for (const lid of this.instance.getLayersOrder() as any) {
      const lyr = this.instance.getLayer(lid);
      if (lyr && lyr.source === sourceId) {
        this.instance.removeLayer(lid);
        this.layerRecords.delete(lid);
      }
    }
  };
  // diff a paint / layout object against the last-applied key map: set changed keys,
  // reset removed keys (value undefined), and return the new key map. A missing record
  // (adopting an engine-owned layer) diffs against `{}` so every key is applied once.
  reconcileProps = (id: any, next: any, prev: any, setOne: any) => {
    let keys: any = null;
    keys = {};
    const want = next || {};
    for (const k in want) {
      const kk = this.keyOf(want[k]);
      keys[k] = kk;
      if (!this.sameKey(prev[k], kk)) setOne(id, k, want[k]);
    }
    for (const k in prev) {
      if (!(k in want)) setOne(id, k, undefined);
    }
    return keys;
  };
  setPaintOne = (id: any, k: any, v: any) => this.instance.setPaintProperty(id, k, v);
  // `visibility` has no undefined default — a removed one goes back to 'visible'.
  setLayoutOne = (id: any, k: any, v: any) => this.instance.setLayoutProperty(id, k, v === undefined && k === 'visibility' ? 'visible' : v);
  // Style-ready-gated source/layer reconcile. Order matters: drop removed layers
  // FIRST, then add/update sources, then add/update layers, then settle draw order,
  // then drop removed sources (after their layers are gone).
  applyLayers = () => {
    if (!this.instance || !this.styleReady) return;

    // ─── union the config-array props with the declarative-children registry ────
    // (registry ∪ props), keyed by id. D-02: the registry (declarative children) is
    // the LAST writer and overrides the config-array on id collision. Ordering: array
    // entries first in array order, then registry entries in registration order —
    // `[...$props.layers, ...registryLayers]` — each still honoring its explicit
    // `beforeId` (the existing applyLayers ordering contract, REUSED unchanged,
    // RESEARCH OQ3). The empty-registry path is byte-equivalent to today: with both
    // registries empty, mergeById returns exactly the config array (dedup by id of
    // an array with no registry overrides is the array itself), so (∅ ∪ props) ===
    // props in behavior — the dist-parity zero-drift guarantee (RESEARCH A3).
    const mergeById = (arr: any, reg: any) => {
      // out seeded from the (any-typed) input so strict tsc infers any[] not never[]
      // (untyped <script> can't use a TS `: any[]`/`as any[]` annotation; .slice(0,0)
      //  yields an empty array with identical runtime behavior to `const out = []`).
      const out = (Array.isArray(arr) ? arr : []).slice(0, 0);
      const idx = new Map();
      for (const e of (Array.isArray(arr) ? arr : []) as any) {
        if (!e || !e.id) {
          out.push(e);
          continue;
        }
        if (idx.has(e.id)) {
          out[idx.get(e.id)] = e;
        } else {
          idx.set(e.id, out.length);
          out.push(e);
        }
      }
      for (const id in reg) {
        const e = reg[id];
        if (!e || !e.id) continue;
        if (idx.has(e.id)) {
          out[idx.get(e.id)] = e;
        } else {
          idx.set(e.id, out.length);
          out.push(e);
        }
      }
      return out;
    };
    const mergedSources = mergeById(this.sources(), this.sourceReg());
    const mergedLayers = mergeById(this.layers(), this.layerReg());
    const wantLayerIds = mergedLayers.map((l: any) => l && l.id).filter(Boolean);
    const wantSourceIds = mergedSources.map((s: any) => s && s.id).filter(Boolean);

    // 1. drop removed layers
    for (const id of this.appliedLayerIds as any) {
      if (wantLayerIds.includes(id)) continue;
      try {
        if (this.instance.getLayer(id)) this.instance.removeLayer(id);
      } catch (e: any) {
        this.reportError(e, 'layerId', id);
      }
      this.layerRecords.delete(id);
    }

    // 2. add / re-add / update sources. A spec that is missing or has no `type` (a
    // not-yet-loaded <Source :spec>) is skipped silently; every engine call is wrapped so
    // one malformed source can never abort the rest of the reconcile.
    for (const s of mergedSources as any) {
      if (!s || !s.id) continue;
      const spec = this.specOf(s);
      if (!spec || !spec.type) continue;
      const key = this.specKey(spec);
      const rec = this.sourceRecords.get(s.id);
      const existing = this.instance.getSource(s.id);
      try {
        if (existing && rec && !this.sameKey(rec.key, key)) {
          // a non-GeoJSON spec change (or a changed GeoJSON option such as `cluster`)
          // re-adds the source, dependent layers first; step 3 re-adds those layers.
          this.removeLayersOf(s.id);
          this.instance.removeSource(s.id);
          this.sourceRecords.delete(s.id);
          this.instance.addSource(s.id, spec);
          this.sourceRecords.set(s.id, {
            key,
            data: spec.data
          });
        } else if (!existing) {
          this.instance.addSource(s.id, spec);
          this.sourceRecords.set(s.id, {
            key,
            data: spec.data
          });
        } else if (!rec) {
          // an engine-owned source with this id — adopt it without touching its data.
          this.sourceRecords.set(s.id, {
            key,
            data: spec.data
          });
        } else if (spec.type === 'geojson' && spec.data && spec.data !== rec.data) {
          // setData runs only when the data REFERENCE differs from the last one applied
          // (an unchanged source must never be re-parsed — F2).
          existing.setData(spec.data);
          rec.data = spec.data;
        }
      } catch (e: any) {
        this.reportError(e, 'sourceId', s.id);
      }
    }

    // 3. add / update layers. DEFENSIVE: a non-background layer whose `source` is not
    // (yet) present in the engine is SKIPPED rather than added — a declarative
    // <Layer> may register before its <Source> parent has supplied the source id
    // (child-before-parent mount order on React/Vue/Svelte/Angular), in which case
    // addLayer would throw "source ... doesn't exist" / read null `.type` and abort
    // the whole loop (dropping later layers like `bg`). The <Layer> re-registers with
    // the resolved source on $onUpdate, re-running this reconcile, so the layer lands
    // on the next tick. Background layers need no source. Each layer's work is wrapped
    // so any single malformed spec can't abort the rest of the loop either.
    for (const l of mergedLayers as any) {
      if (!l || !l.id) continue;
      const needsSource = l.type !== 'background';
      if (needsSource && (l.source == null || !this.instance.getSource(l.source))) continue;
      try {
        const clean = this.buildClean(l);
        const struct = this.structKeyOf(clean);
        const rec = this.layerRecords.get(l.id);
        // `beforeId` only when that layer exists (else on top; the order pass below
        // moves it once the target lands).
        const explicitBefore = l.beforeId != null && this.instance.getLayer(l.beforeId) ? l.beforeId : undefined;
        if (!this.instance.getLayer(l.id)) {
          this.instance.addLayer(clean, explicitBefore);
          if (this.instance.getLayer(l.id)) {
            this.layerRecords.set(l.id, this.layerRecordOf(clean, struct, explicitBefore));
          }
        } else if (rec && !this.sameKey(rec.struct, struct)) {
          // type / source / source-layer / metadata cannot be changed in place: re-add at
          // the SAME position (the next layer in the draw order, unless beforeId is set).
          const order = this.instance.getLayersOrder();
          const at = order.indexOf(l.id);
          const before = explicitBefore !== undefined ? explicitBefore : at >= 0 ? order[at + 1] : undefined;
          this.instance.removeLayer(l.id);
          this.layerRecords.delete(l.id);
          this.instance.addLayer(clean, before);
          if (this.instance.getLayer(l.id)) {
            this.layerRecords.set(l.id, this.layerRecordOf(clean, struct, explicitBefore));
          }
        } else {
          // in-place reconcile: paint / layout (changed keys set, removed keys reset),
          // filter, zoom range. A layer present without a record (an engine-owned layer
          // with this id) is adopted: its paint/layout are applied once, its filter /
          // zoom only when specified.
          const prev = rec || {
            struct,
            paint: {},
            layout: {},
            filter: this.keyOf(undefined),
            zoom: this.keyOf([undefined, undefined]),
            beforeUsed: null
          };
          const paintKeys = this.reconcileProps(l.id, clean.paint, prev.paint, this.setPaintOne);
          const layoutKeys = this.reconcileProps(l.id, clean.layout, prev.layout, this.setLayoutOne);
          const filterKey = this.keyOf(clean.filter);
          if (!this.sameKey(prev.filter, filterKey)) {
            this.instance.setFilter(l.id, clean.filter != null ? clean.filter : null);
          }
          const zoomKey = this.keyOf([clean.minzoom, clean.maxzoom]);
          if (!this.sameKey(prev.zoom, zoomKey)) {
            this.instance.setLayerZoomRange(l.id, clean.minzoom != null ? clean.minzoom : 0, clean.maxzoom != null ? clean.maxzoom : 24);
          }
          this.layerRecords.set(l.id, {
            struct,
            paint: paintKeys,
            layout: layoutKeys,
            filter: filterKey,
            zoom: zoomKey,
            beforeUsed: prev.beforeUsed
          });
        }
      } catch (e: any) {
        this.reportError(e, 'layerId', l.id);
      }
    }

    // 3b. settle draw order: move a layer whose requested `beforeId` differs from the
    // one it was placed with (the target may have landed in this very pass, or the
    // consumer changed / removed the beforeId).
    for (const l of mergedLayers as any) {
      if (!l || !l.id) continue;
      const rec = this.layerRecords.get(l.id);
      if (!rec || !this.instance.getLayer(l.id)) continue;
      const want = l.beforeId != null ? l.beforeId : null;
      if (want === rec.beforeUsed) continue;
      try {
        if (want === null) {
          this.instance.moveLayer(l.id);
          rec.beforeUsed = null;
        } else if (this.instance.getLayer(want)) {
          this.instance.moveLayer(l.id, want);
          rec.beforeUsed = want;
        }
      } catch (e: any) {
        this.reportError(e, 'layerId', l.id);
      }
    }

    // 4. drop removed sources — any layer still reading from one goes first.
    for (const id of this.appliedSourceIds as any) {
      if (wantSourceIds.includes(id)) continue;
      try {
        this.removeLayersOf(id);
        if (this.instance.getSource(id)) this.instance.removeSource(id);
      } catch (e: any) {
        this.reportError(e, 'sourceId', id);
      }
      this.sourceRecords.delete(id);
    }

    // provenance = the wanted ids that are actually present; records for anything that
    // is no longer in the engine are dropped (a style swap wipes user sources/layers).
    this.appliedLayerIds = wantLayerIds.filter((id: any) => !!this.instance.getLayer(id));
    this.appliedSourceIds = wantSourceIds.filter((id: any) => !!this.instance.getSource(id));
    for (const [id] of this.layerRecords as any) {
      if (!this.instance.getLayer(id)) this.layerRecords.delete(id);
    }
    for (const [id] of this.sourceRecords as any) {
      if (!this.instance.getSource(id)) this.sourceRecords.delete(id);
    }
  };
  // ─── REACTIVE MULTI-INSTANCE marker portal slot ───────────────────────────
  // One reactive portal handle per markers[] entry, reconciled keep/update/dispose
  // on prop change. The `!instance` guard is the pre-mount fence — these three
  // reconcilers are called from top-level $watches with no other downstream guard
  // and their bodies touch `instance` unconditionally (`.addTo(instance)`,
  // `instance.off(...)`, `instance.on(...)`).
  //
  // Each entry keeps its latest `data` + `index` so the engine-bound `dragend`
  // listener (which outlives any one reconcile) always reports the CURRENT entry id.
  // The engine marker is built by buildMarker(); an anchor change has no engine setter
  // (Marker has no setAnchor), so it replaces the engine marker on the SAME element node.
  buildMarker = (rec: any) => {
    const m = rec.data;
    const engine = new maplibregl.Marker({
      element: rec.el,
      anchor: m.anchor,
      offset: m.offset,
      draggable: m.draggable
    }).setLngLat([m.lng, m.lat]).addTo(this.instance);
    engine.on('dragend', () => {
      const ll = engine.getLngLat();
      this.__rozieNgZone.run(() => this.markerDragend.emit({
        id: rec.data.id,
        index: rec.index,
        lngLat: {
          lng: ll.lng,
          lat: ll.lat
        }
      }));
    });
    return engine;
  };
  reconcileMarkers = (list: any) => {
    if (!this.instance) return;
    if (!(this.markerTpl ?? this.__rozieFillMap()['marker'] ?? this.templates()?.['marker'])) return;
    const arr = Array.isArray(list) ? list : [];
    const seen = new Set();
    arr.forEach((m: any, index: any) => {
      if (!m || typeof m.lng !== 'number' || typeof m.lat !== 'number') return;
      const key = m.id != null ? 'id:' + m.id : 'idx:' + index;
      seen.add(key);
      const scope = {
        marker: m,
        index
      };
      const entry = this.markerEntries.get(key);
      if (entry) {
        entry.data = m;
        entry.index = index;
        if ((m.anchor || 'center') !== entry.anchor) {
          entry.engine.remove();
          entry.anchor = m.anchor || 'center';
          entry.offsetKey = this.keyOf(m.offset);
          entry.engine = this.buildMarker(entry);
        } else {
          const at = entry.engine.getLngLat();
          if (at.lng !== m.lng || at.lat !== m.lat) entry.engine.setLngLat([m.lng, m.lat]);
          const offsetKey = this.keyOf(m.offset);
          if (!this.sameKey(offsetKey, entry.offsetKey)) {
            entry.offsetKey = offsetKey;
            entry.engine.setOffset(m.offset || [0, 0]);
          }
          if (!!m.draggable !== entry.engine.isDraggable()) entry.engine.setDraggable(!!m.draggable);
        }
        entry.handle.update(scope);
      } else {
        const node = document.createElement('div');
        node.className = 'rozie-maplibre-marker';
        const handle = this.portals.marker(node, scope);
        // null-let → `any`: the record's `engine` is assigned after construction.
        let rec: any = null;
        rec = {
          engine: null,
          handle,
          el: node,
          data: m,
          index,
          anchor: m.anchor || 'center',
          offsetKey: this.keyOf(m.offset)
        };
        rec.engine = this.buildMarker(rec);
        this.markerEntries.set(key, rec);
      }
    });
    for (const [key, entry] of this.markerEntries as any) {
      if (!seen.has(key)) {
        entry.handle.dispose();
        entry.engine.remove();
        this.markerEntries.delete(key);
      }
    }
  };
  // ─── REACTIVE MULTI-INSTANCE popup portal slot ────────────────────────────
  // The engine `close` event (the X button, closeOnClick) emits `popupClose`; the entry
  // STAYS in the map, so re-supplying the popups array reopens it (controlled usage:
  // remove the entry from the array on popupClose to keep it closed). The wrapper's own
  // removals unbind `close` first (dropPopup) so they never emit.
  buildPopup = (rec: any) => {
    const p = rec.data;
    const engine = new maplibregl.Popup({
      closeButton: p.closeButton !== undefined ? p.closeButton : true,
      closeOnClick: p.closeOnClick !== undefined ? p.closeOnClick : false,
      anchor: p.anchor,
      offset: p.offset
    }).setLngLat([p.lng, p.lat]).setDOMContent(rec.el).addTo(this.instance);
    rec.onClose = () => this.__rozieNgZone.run(() => this.popupClose.emit({
      id: rec.data.id,
      index: rec.index
    }));
    engine.on('close', rec.onClose);
    return engine;
  };
  dropPopup = (rec: any) => {
    rec.engine.off('close', rec.onClose);
    rec.engine.remove();
  };
  popupShapeKey = (p: any) => this.keyOf([p.anchor, p.closeButton, p.closeOnClick]);
  reconcilePopups = (list: any) => {
    if (!this.instance) return;
    if (!(this.popupTpl ?? this.__rozieFillMap()['popup'] ?? this.templates()?.['popup'])) return;
    const arr = Array.isArray(list) ? list : [];
    const seen = new Set();
    arr.forEach((p: any, index: any) => {
      if (!p || typeof p.lng !== 'number' || typeof p.lat !== 'number') return;
      const key = p.id != null ? 'id:' + p.id : 'idx:' + index;
      seen.add(key);
      const scope = {
        popup: p,
        index
      };
      const entry = this.popupEntries.get(key);
      if (entry) {
        entry.data = p;
        entry.index = index;
        const shapeKey = this.popupShapeKey(p);
        if (!this.sameKey(shapeKey, entry.shapeKey)) {
          // anchor / closeButton / closeOnClick are constructor options: recreate the
          // popup on the same content node.
          this.dropPopup(entry);
          entry.shapeKey = shapeKey;
          entry.offsetKey = this.keyOf(p.offset);
          entry.engine = this.buildPopup(entry);
        } else {
          const at = entry.engine.getLngLat();
          if (at.lng !== p.lng || at.lat !== p.lat) entry.engine.setLngLat([p.lng, p.lat]);
          const offsetKey = this.keyOf(p.offset);
          if (!this.sameKey(offsetKey, entry.offsetKey)) {
            entry.offsetKey = offsetKey;
            entry.engine.setOffset(p.offset);
          }
          // a popup closed through its X (or closeOnClick) stays in the map, closed:
          // re-supplying the entry reopens it.
          if (!entry.engine.isOpen()) entry.engine.addTo(this.instance);
        }
        entry.handle.update(scope);
      } else {
        const node = document.createElement('div');
        node.className = 'rozie-maplibre-popup-body';
        const handle = this.portals.popup(node, scope);
        let rec: any = null;
        rec = {
          engine: null,
          handle,
          el: node,
          data: p,
          index,
          shapeKey: this.popupShapeKey(p),
          offsetKey: this.keyOf(p.offset),
          onClose: null
        };
        rec.engine = this.buildPopup(rec);
        this.popupEntries.set(key, rec);
      }
    });
    for (const [key, entry] of this.popupEntries as any) {
      if (!seen.has(key)) {
        entry.handle.dispose();
        this.dropPopup(entry);
        this.popupEntries.delete(key);
      }
    }
  };
  // ─── layer-scoped feature mouseenter/mouseleave (needs a layer id) ────────
  reconcileInteractive = (ids: any) => {
    if (!this.instance) return;
    const want = (Array.isArray(ids) ? ids : []).filter(Boolean);
    for (const [id, l] of this.featureListeners as any) {
      if (!want.includes(id)) {
        this.instance.off('mouseenter', id, l.enter);
        this.instance.off('mouseleave', id, l.leave);
        this.featureListeners.delete(id);
      }
    }
    for (const id of want as any) {
      if (this.featureListeners.has(id)) continue;
      const enter = (e: any) => this.__rozieNgZone.run(() => this.mapMouseenter.emit(this.payload(e)));
      const leave = (e: any) => this.__rozieNgZone.run(() => this.mapMouseleave.emit(this.payload(e)));
      this.instance.on('mouseenter', id, enter);
      this.instance.on('mouseleave', id, leave);
      this.featureListeners.set(id, {
        enter,
        leave
      });
    }
  };
  // Stop an in-flight camera animation (a handle flyTo / easeTo) BEFORE a prop write is
  // applied, so the write wins instead of being overwritten by the interrupted
  // animation's mid-flight `*end` echo. The suppress flag covers exactly the synchronous
  // `stop()` window (stop() fires the interrupted animation's moveend/zoomend/... right
  // there); it is cleared in the same tick, so it is never read across a flush.
  haltMotion = () => {
    if (!this.instance || !this.instance.isMoving()) return;
    this.suppressEcho = true;
    try {
      this.instance.stop();
    } finally {
      this.suppressEcho = false;
    }
  };
  // ─── imperative handle (Phase 21 $expose) ───────────────────────────────────
  // 15 verbs. Collision-clear across all 3 classes: NOT a React model-setter
  // (setCenter/setZoom/setBearing/setPitch are the auto-gen'd ones — none here);
  // NOT a Lit lifecycle name (update/render/firstUpdated/updated/willUpdate/
  // requestUpdate); NOT an emitted event name (move/rotate/idle/error/popupClose/
  // markerDragend/mapClick/mapDrag/mapDragstart/mapDragend — getCenter/getZoom/resize/
  // flyTo/easeTo/jumpTo/fitBounds/getMap all differ; zoomIn/zoomOut differ from the
  // `zoomend` emit). The camera verbs
  // deliberately omit PROGRAMMATIC so an imperative move echoes into $model (the
  // prop $watch then no-ops, getCenter already matching).
  //
  // Camera control is well-covered above; the read/hit-test/projection family
  // below is what a consumer needs to build custom controls, overlays, and click
  // interactivity — none reachable via prop/model/event:
  //   - queryRenderedFeatures: hit-test "what's under this pixel/box" (click-to-
  //     inspect, selection beyond per-layer mapMouseenter/mapMouseleave).
  //   - project / unproject: convert geo<->screen for positioning framework DOM
  //     overlays over map coordinates.
  //   - getBounds: read the live visible viewport bbox (lazy-fetch data for the
  //     current view) — distinct from the construction-only `bounds` prop.
  //   - zoomIn / zoomOut / panBy: ergonomic nudges for a consumer's own controls.
  getMap: () => MapLibreMap | null = () => {
    return this.instance;
  };
  flyTo: (options: FlyToOptions) => void = (opts: any) => {
    if (this.instance) this.instance.flyTo(opts);
  };
  easeTo: (options: EaseToOptions) => void = (opts: any) => {
    if (this.instance) this.instance.easeTo(opts);
  };
  jumpTo: (options: JumpToOptions) => void = (opts: any) => {
    if (this.instance) this.instance.jumpTo(opts);
  };
  fitBounds: (bounds: LngLatBoundsLike, options?: FitBoundsOptions) => void = (bounds: any, opts: any) => {
    if (this.instance) this.instance.fitBounds(bounds, opts);
  };
  // LngLat#toArray() is exactly `[lng, lat]` (and, `instance` being an untyped null-let, is not
  // inferred as `number[]` — which would conflict with the `MapLibreLngLat` signature).
  getCenter: () => MapLibreLngLat | null = () => {
    if (!this.instance) return null;
    const c = this.instance.getCenter();
    return c.toArray();
  };
  getZoom: () => number | null = () => {
    return this.instance ? this.instance.getZoom() : null;
  };
  resize: () => void = () => {
    if (this.instance) this.instance.resize();
  };
  queryRenderedFeatures: (geometryOrOptions?: PointLike | [PointLike, PointLike] | QueryRenderedFeaturesOptions, options?: QueryRenderedFeaturesOptions) => MapGeoJSONFeature[] = (geometry: any, options: any) => {
    return this.instance ? this.instance.queryRenderedFeatures(geometry, options) : [];
  };
  project: (lngLat: LngLatLike) => Point | null = (lngLat: any) => {
    return this.instance ? this.instance.project(lngLat) : null;
  };
  unproject: (point: PointLike) => LngLat | null = (point: any) => {
    return this.instance ? this.instance.unproject(point) : null;
  };
  getBounds: () => LngLatBounds | null = () => {
    return this.instance ? this.instance.getBounds() : null;
  };
  zoomIn: (options?: AnimationOptions) => void = (opts: any) => {
    if (this.instance) this.instance.zoomIn(opts);
  };
  zoomOut: (options?: AnimationOptions) => void = (opts: any) => {
    if (this.instance) this.instance.zoomOut(opts);
  };
  panBy: (offset: PointLike, options?: EaseToOptions) => void = (offset: any, opts: any) => {
    if (this.instance) this.instance.panBy(offset, opts);
  };

  static ngTemplateContextGuard(
    _dir: MapLibre,
    _ctx: unknown,
  ): _ctx is DefaultCtx | MarkerCtx | PopupCtx | ControlCtx {
    return true;
  }

  private rozieSpread_0 = viewChild<ElementRef>('rozieSpread_0');

  private __rozieApplyAttrs = createRozieAttrApplier(inject(Renderer2));

  private __rozieGetHostAttrs = createRozieHostAttrsReader(inject(ElementRef));

  private __rozieSpread_0_effect = afterRenderEffect(() => {
    const el = this.rozieSpread_0()?.nativeElement;
    if (!el) return;
    this.__rozieApplyAttrs(el, this.__rozieGetHostAttrs());
  });

  private rozieListenersTarget_1 = viewChild<ElementRef>('rozieListenersTarget_1');

  private __rozieListenersRenderer = inject(Renderer2);

  private __rozieListenersDisposers_1: Array<() => void> = [];

  private __rozieListenersDestroyRegistered_1 = false;

  private __rozieListenersEffect_1 = effect(() => {
    const el = this.rozieListenersTarget_1()?.nativeElement;
    if (!el) return;
    for (const off of this.__rozieListenersDisposers_1) off();
    this.__rozieListenersDisposers_1 = [];
    const obj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (typeof v !== 'function') continue;
      const norm = k.startsWith('on') ? k.slice(2).toLowerCase() : k;
      const dispose = this.__rozieListenersRenderer.listen(el, norm, v as EventListener);
      this.__rozieListenersDisposers_1.push(dispose);
    }
    if (!this.__rozieListenersDestroyRegistered_1) {
      this.__rozieListenersDestroyRegistered_1 = true;
      this.__rozieDestroyRef.onDestroy(() => {
        for (const off of this.__rozieListenersDisposers_1) off();
        this.__rozieListenersDisposers_1 = [];
      });
    }
  });
}

export default MapLibre;
