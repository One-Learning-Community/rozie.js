import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { memo as _rozieMemo, useEffect as _rozieUseEffect, useSyncExternalStore as _rozieUseSyncExternalStore } from 'react';
import { clsx, rozieContext, useControllableState } from '@rozie/runtime-react';
import './MapLibre.css';
import './MapLibre.global.css';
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

interface MarkerCtx { marker: MapLibreMarkerEntry; index: number; }

interface PopupCtx { popup: MapLibrePopupEntry; index: number; }

interface ControlCtx { map: MapLibreMap; }

interface MapLibreProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'center' | 'defaultCenter' | 'onCenterChange' | 'zoom' | 'defaultZoom' | 'onZoomChange' | 'bearing' | 'defaultBearing' | 'onBearingChange' | 'pitch' | 'defaultPitch' | 'onPitchChange' | 'mapStyle' | 'minZoom' | 'maxZoom' | 'maxBounds' | 'bounds' | 'fitBoundsOptions' | 'dragPan' | 'dragRotate' | 'scrollZoom' | 'doubleClickZoom' | 'boxZoom' | 'keyboard' | 'touchZoomRotate' | 'touchPitch' | 'markers' | 'popups' | 'sources' | 'layers' | 'interactiveLayerIds' | 'controls' | 'options' | 'onError' | 'onMarkerDragend' | 'onPopupClose' | 'onMapMouseenter' | 'onMapMouseleave' | 'onLoad' | 'onIdle' | 'onMove' | 'onRotate' | 'onMapDragstart' | 'onMapDrag' | 'onMapDragend' | 'onMapClick' | 'onMapDblclick' | 'onMapContextmenu' | 'onMapMousemove' | 'onStyledata' | 'onSourcedata' | 'onMoveend' | 'onZoomend' | 'onRotateend' | 'onPitchend' | 'children' | 'renderMarker' | 'renderPopup' | 'renderControl' | 'slots' | 'dangerouslySetInnerHTML'> {
  /**
   * The map center as `[lng, lat]` — **longitude first** (MapLibre's convention, not Leaflet's `[lat, lng]`). Two-way: panning the map writes the new center back through the model path (echo-guarded), and a consumer write `easeTo`s the live map. The `moveend` echo reads `getCenter()` as `[lng, lat]`.
   * @example
   * <MapLibre center={center} onCenterChange={setCenter} zoom={zoom} onZoomChange={setZoom} />
   */
  center?: MapLibreLngLat;
  defaultCenter?: MapLibreLngLat;
  onCenterChange?: (center: MapLibreLngLat) => void;
  /**
   * The zoom level. Two-way: scroll / pinch writes the new zoom back, and a consumer write `easeTo`s the camera. Echo-guarded against the wrapper's own programmatic moves.
   */
  zoom?: number;
  defaultZoom?: number;
  onZoomChange?: (zoom: number) => void;
  /**
   * The map rotation (bearing) in degrees. Two-way via the `rotateend` echo and the `easeTo` reconcile.
   */
  bearing?: number;
  defaultBearing?: number;
  onBearingChange?: (bearing: number) => void;
  /**
   * The map tilt (pitch) in degrees. Two-way via the `pitchend` echo and the `easeTo` reconcile.
   */
  pitch?: number;
  defaultPitch?: number;
  onPitchChange?: (pitch: number) => void;
  /**
   * The map style — a `StyleSpecification` object **or** a style-URL string. Named `mapStyle` (not `style`) because `style` is a reserved attribute across the targets — `react-map-gl` and `vue-maplibre-gl` use the same name for the same reason. Defaults to MapLibre's official no-token demo tiles, so the component "just works" with zero config. Changing it calls `setStyle` (skipped when the new value has the same content) and your `sources` / `layers` are re-applied on the style's `style.load`, so they survive the swap.
   */
  mapStyle?: MapLibreStyle;
  /**
   * Minimum zoom level. Applied at construction and via `setMinZoom` on change.
   */
  minZoom?: number;
  /**
   * Maximum zoom level. Applied at construction and via `setMaxZoom` on change.
   */
  maxZoom?: number;
  /**
   * A `LngLatBoundsLike` the camera is constrained to. Applied via `setMaxBounds` on change (pass `undefined` to clear).
   */
  maxBounds?: LngLatBoundsLike;
  /**
   * **Construction-only** initial fit — a `LngLatBoundsLike` the map fits to on mount (overrides `center` / `zoom` when set). Pair with `fitBoundsOptions`. The fitted camera is written back into the bound `center` / `zoom` models right after mount.
   */
  bounds?: LngLatBoundsLike;
  /**
   * **Construction-only** options for the initial `bounds` fit (padding, max-zoom, etc.).
   */
  fitBoundsOptions?: FitBoundsOptions;
  /**
   * Toggle drag-to-pan. Applied at construction and reconciled live via the handler's `enable()` / `disable()`.
   */
  dragPan?: boolean;
  /**
   * Toggle right-drag / ctrl-drag rotation. Applied at construction and reconciled live.
   */
  dragRotate?: boolean;
  /**
   * Toggle scroll-wheel zoom. Applied at construction and reconciled live.
   */
  scrollZoom?: boolean;
  /**
   * Toggle double-click zoom. Applied at construction and reconciled live.
   */
  doubleClickZoom?: boolean;
  /**
   * Toggle shift-drag box zoom. Applied at construction and reconciled live.
   */
  boxZoom?: boolean;
  /**
   * Toggle keyboard navigation. Applied at construction and reconciled live.
   */
  keyboard?: boolean;
  /**
   * Toggle touch pinch-zoom + rotate. Applied at construction and reconciled live.
   */
  touchZoomRotate?: boolean;
  /**
   * Toggle two-finger touch pitch. Applied at construction and reconciled live.
   */
  touchPitch?: boolean;
  /**
   * The marker data that drives the reactive multi-instance `marker` slot — one entry per marker (`{ lng, lat, id?, anchor?, offset?, draggable?, ... }`). One portal handle mounts per entry; changing the array reconciles markers keep / update / dispose with no remount (position, offset and draggable update in place; an anchor change swaps the engine marker under the same slot content). Controlled semantics: a draggable marker emits `markerDragend` with `{ id, index, lngLat }` — write the new position back into the entry, or the next reconcile restores the array value. Replace the array rather than mutating it in place (Vue / Svelte watch it shallowly). Only meaningful when the `marker` slot is filled.
   */
  markers?: MapLibreMarkerEntry[];
  /**
   * The popup data that drives the reactive multi-instance `popup` slot — one entry per popup (`{ lng, lat, id?, anchor?, offset?, closeButton?, closeOnClick?, ... }`). One portal handle mounts per entry. Controlled semantics: closing a popup (its X button, or `closeOnClick`) emits `popupClose` with `{ id, index }` and leaves the entry in place, closed — remove the entry from the array to keep it closed; re-supplying the array reopens a closed entry. Replace the array rather than mutating it in place (Vue / Svelte watch it shallowly). Only meaningful when the `popup` slot is filled.
   */
  popups?: MapLibrePopupEntry[];
  /**
   * Declarative GeoJSON / vector / raster sources — `[{ id, spec }]` (or a bare `SourceSpecification` carrying an `id`). Reconciled into the live style once it has loaded (`style.load`): a new id is added; a GeoJSON source gets `setData` only when its `data` **reference** changes; any other spec change (a vector `tiles` / `maxzoom`, a GeoJSON `cluster` option, ...) removes the source and its dependent layers and re-adds them; a removed id is removed (its layers first). A source with no `spec` / no `type` yet is skipped; a malformed one surfaces through `error` and never aborts the rest. Replace the array (or the `data` object) rather than mutating it in place — Vue / Svelte watch it shallowly. The config-array authoring shape for sources; declarative `<Source>` / `<Layer>` children are the alternative shape (both feed the same registry).
   */
  sources?: MapLibreSourceEntry[];
  /**
   * Declarative layers — `LayerSpecification[]` (each with an `id`; the standard `'source-layer'`, `filter`, `minzoom`, `maxzoom` and `metadata` keys are honored, and `beforeId` controls draw order). Reconciled into the live style once it has loaded: a new layer is added; an existing one gets its changed `paint` / `layout` keys set (removed keys reset), `setFilter`, `setLayerZoomRange` and `moveLayer` as needed; a `type` / `source` / `source-layer` / `metadata` change removes and re-adds it at the same position; a removed layer is removed. Replace the array rather than mutating it in place — Vue / Svelte watch it shallowly.
   */
  layers?: MapLibreLayerEntry[];
  /**
   * Layer ids that are interactive: their feature `mouseenter` / `mouseleave` fire the `mapMouseenter` / `mapMouseleave` events (populating `e.features`), and the four map-level pointer events (`mapClick` / `mapDblclick` / `mapContextmenu` / `mapMousemove`) fill their `features` payload by hit-testing exactly these layers under the pointer (`[]` when none are set or none exist yet). Registered / unregistered per id on change.
   */
  interactiveLayerIds?: string[];
  /**
   * Standard map controls — strings (`'navigation'` / `'geolocate'` / `'scale'` / `'fullscreen'` / `'attribution'`) or `{ type, position?, options? }` objects. The wrapper adds the default attribution control itself, so listing `'attribution'` **replaces** it (one control, not two; `options.attributionControl: false` removes the default). Reconciled (remove-all + re-add) only when the controls deeply change — an inline literal re-created on every render is a no-op.
   */
  controls?: MapLibreControl[];
  /**
   * The raw `MapOptions` passthrough — **construction-only**, spread into the `Map` constructor. A curated prop that differs from its declared default wins over the same `options` key; a curated prop left at its default does not (so `options: { dragRotate: false }` stays disabled). The MapLibre analog of an options bag for anything the curated surface doesn't special-case.
   */
  options?: Partial<MapOptions>;
  onError?: (payload: MapLibreErrorPayload) => void;
  onMarkerDragend?: (payload: MapLibreMarkerDragendPayload) => void;
  onPopupClose?: (payload: MapLibrePopupClosePayload) => void;
  onMapMouseenter?: (payload: MapLibrePointerPayload) => void;
  onMapMouseleave?: (payload: MapLibrePointerPayload) => void;
  onLoad?: (payload: MapEventType['load']) => void;
  onIdle?: (payload: MapEventType['idle']) => void;
  onMove?: (payload: MapEventType['move']) => void;
  onRotate?: (payload: MapEventType['rotate']) => void;
  onMapDragstart?: (payload: MapEventType['dragstart']) => void;
  onMapDrag?: (payload: MapEventType['drag']) => void;
  onMapDragend?: (payload: MapEventType['dragend']) => void;
  onMapClick?: (payload: MapLibrePointerPayload) => void;
  onMapDblclick?: (payload: MapLibrePointerPayload) => void;
  onMapContextmenu?: (payload: MapLibrePointerPayload) => void;
  onMapMousemove?: (payload: MapLibrePointerPayload) => void;
  onStyledata?: (payload: MapEventType['styledata']) => void;
  onSourcedata?: (payload: MapEventType['sourcedata']) => void;
  onMoveend?: (payload: MapEventType['moveend']) => void;
  onZoomend?: (payload: MapEventType['zoomend']) => void;
  onRotateend?: (payload: MapEventType['rotateend']) => void;
  onPitchend?: (payload: MapEventType['pitchend']) => void;
  children?: ReactNode;
  renderMarker?: (ctx: MarkerCtx) => ReactNode;
  renderPopup?: (ctx: PopupCtx) => ReactNode;
  renderControl?: (ctx: ControlCtx) => ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

export interface MapLibreHandle {
  getMap: () => MapLibreMap | null;
  flyTo: (options: FlyToOptions) => void;
  easeTo: (options: EaseToOptions) => void;
  jumpTo: (options: JumpToOptions) => void;
  fitBounds: (bounds: LngLatBoundsLike, options?: FitBoundsOptions) => void;
  getCenter: () => MapLibreLngLat | null;
  getZoom: () => number | null;
  resize: () => void;
  queryRenderedFeatures: (geometryOrOptions?: PointLike | [PointLike, PointLike] | QueryRenderedFeaturesOptions, options?: QueryRenderedFeaturesOptions) => MapGeoJSONFeature[];
  project: (lngLat: LngLatLike) => Point | null;
  unproject: (point: PointLike) => LngLat | null;
  getBounds: () => LngLatBounds | null;
  zoomIn: (options?: AnimationOptions) => void;
  zoomOut: (options?: AnimationOptions) => void;
  panBy: (offset: PointLike, options?: EaseToOptions) => void;
}

const _rozieEffectDepthKey = Symbol.for('rozie:react:effect-depth');
function _rozieEffectDepth(): number {
  return (globalThis as unknown as Record<symbol, number | undefined>)[_rozieEffectDepthKey] ?? 0;
}
function _rozieTracked<T>(fn: () => T): T {
  const g = globalThis as unknown as Record<symbol, number | undefined>;
  g[_rozieEffectDepthKey] = _rozieEffectDepth() + 1;
  try {
    return fn();
  } finally {
    g[_rozieEffectDepthKey] = _rozieEffectDepth() - 1;
  }
}
function useEffect(effect: import('react').EffectCallback, deps?: import('react').DependencyList): void {
  _rozieUseEffect(() => {
    const cleanup = _rozieTracked(effect);
    return typeof cleanup === 'function' ? () => _rozieTracked(cleanup) : cleanup;
  }, deps);
}

interface _RoziePortalEntry {
  readonly key: number;
  readonly container: Element;
  readonly content: import('react').ReactNode;
}
function _rozieCreatePortalStore() {
  let entries: readonly _RoziePortalEntry[] = [];
  let nextKey = 0;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };
  // Inside a Rozie effect `flushSync` cannot flush (React warns and degrades to the
  // end of the passive flush), so only notify: the sync-lane render commits at the end
  // of that flush. Outside, commit before returning so the engine sees the content.
  const commit = (next: readonly _RoziePortalEntry[]): void => {
    entries = next;
    if (_rozieEffectDepth() > 0) notify();
    else flushSync(notify);
  };
  return {
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: (): readonly _RoziePortalEntry[] => entries,
    add: (container: Element, content: import('react').ReactNode): number => {
      const key = nextKey++;
      commit([...entries, { key, container, content }]);
      return key;
    },
    update: (key: number, content: import('react').ReactNode): void => {
      if (!entries.some((e) => e.key === key)) return;
      commit(entries.map((e) => (e.key === key ? { key, container: e.container, content } : e)));
    },
    remove: (key: number): void => {
      if (!entries.some((e) => e.key === key)) return;
      commit(entries.filter((e) => e.key !== key));
    },
    clear: (): void => {
      if (entries.length === 0) return;
      commit([]);
    },
  };
}
type _RoziePortalStore = ReturnType<typeof _rozieCreatePortalStore>;
const _RoziePortalHost = _rozieMemo(function _RoziePortalHost(props: { store: _RoziePortalStore }): JSX.Element {
  const entries = _rozieUseSyncExternalStore(props.store.subscribe, props.store.getSnapshot, props.store.getSnapshot);
  return <>{entries.map((entry) => createPortal(entry.content, entry.container, String(entry.key)))}</>;
});

const MapLibre = forwardRef<MapLibreHandle, MapLibreProps>(function MapLibre(_props: MapLibreProps, ref): JSX.Element {
  const __ctx_maplibre_sources = rozieContext("maplibre:sources");
  const __ctx_maplibre_layers = rozieContext("maplibre:layers");
  const _roziePortalStore = useState(_rozieCreatePortalStore)[0];
  const __defaultFitBoundsOptions = useState(() => (() => ({}))())[0];
  const __defaultMarkers = useState(() => (() => [])())[0];
  const __defaultPopups = useState(() => (() => [])())[0];
  const __defaultSources = useState(() => (() => [])())[0];
  const __defaultLayers = useState(() => (() => [])())[0];
  const __defaultInteractiveLayerIds = useState(() => (() => [])())[0];
  const __defaultControls = useState(() => (() => [])())[0];
  const __defaultOptions = useState(() => (() => ({}))())[0];
  const props: Omit<MapLibreProps, 'mapStyle' | 'minZoom' | 'maxZoom' | 'maxBounds' | 'bounds' | 'fitBoundsOptions' | 'dragPan' | 'dragRotate' | 'scrollZoom' | 'doubleClickZoom' | 'boxZoom' | 'keyboard' | 'touchZoomRotate' | 'touchPitch' | 'markers' | 'popups' | 'sources' | 'layers' | 'interactiveLayerIds' | 'controls' | 'options'> & { mapStyle: (MapLibreStyle) | undefined; minZoom: number; maxZoom: number; maxBounds: (LngLatBoundsLike) | undefined; bounds: (LngLatBoundsLike) | undefined; fitBoundsOptions: FitBoundsOptions; dragPan: boolean; dragRotate: boolean; scrollZoom: boolean; doubleClickZoom: boolean; boxZoom: boolean; keyboard: boolean; touchZoomRotate: boolean; touchPitch: boolean; markers: MapLibreMarkerEntry[]; popups: MapLibrePopupEntry[]; sources: MapLibreSourceEntry[]; layers: MapLibreLayerEntry[]; interactiveLayerIds: string[]; controls: MapLibreControl[]; options: Partial<MapOptions> } = {
    ..._props,
    mapStyle: _props.mapStyle ?? undefined,
    minZoom: _props.minZoom ?? 0,
    maxZoom: _props.maxZoom ?? 22,
    maxBounds: _props.maxBounds ?? undefined,
    bounds: _props.bounds ?? undefined,
    fitBoundsOptions: _props.fitBoundsOptions ?? __defaultFitBoundsOptions,
    dragPan: _props.dragPan ?? true,
    dragRotate: _props.dragRotate ?? true,
    scrollZoom: _props.scrollZoom ?? true,
    doubleClickZoom: _props.doubleClickZoom ?? true,
    boxZoom: _props.boxZoom ?? true,
    keyboard: _props.keyboard ?? true,
    touchZoomRotate: _props.touchZoomRotate ?? true,
    touchPitch: _props.touchPitch ?? true,
    markers: _props.markers ?? __defaultMarkers,
    popups: _props.popups ?? __defaultPopups,
    sources: _props.sources ?? __defaultSources,
    layers: _props.layers ?? __defaultLayers,
    interactiveLayerIds: _props.interactiveLayerIds ?? __defaultInteractiveLayerIds,
    controls: _props.controls ?? __defaultControls,
    options: _props.options ?? __defaultOptions,
  };
  const attrs: Record<string, unknown> = (() => {
    const { center, zoom, bearing, pitch, mapStyle, minZoom, maxZoom, maxBounds, bounds, fitBoundsOptions, dragPan, dragRotate, scrollZoom, doubleClickZoom, boxZoom, keyboard, touchZoomRotate, touchPitch, markers, popups, sources, layers, interactiveLayerIds, controls, options, defaultValue, onCenterChange, defaultCenter, onZoomChange, defaultZoom, onBearingChange, defaultBearing, onPitchChange, defaultPitch, onError, onMarkerDragend, onPopupClose, onMapMouseenter, onMapMouseleave, onLoad, onIdle, onMove, onRotate, onMapDragstart, onMapDrag, onMapDragend, onMapClick, onMapDblclick, onMapContextmenu, onMapMousemove, onStyledata, onSourcedata, onMoveend, onZoomend, onRotateend, onPitchend, children, renderMarker, renderPopup, renderControl, slots, ...rest } = _props as MapLibreProps & Record<string, unknown>;
    void center; void zoom; void bearing; void pitch; void mapStyle; void minZoom; void maxZoom; void maxBounds; void bounds; void fitBoundsOptions; void dragPan; void dragRotate; void scrollZoom; void doubleClickZoom; void boxZoom; void keyboard; void touchZoomRotate; void touchPitch; void markers; void popups; void sources; void layers; void interactiveLayerIds; void controls; void options; void defaultValue; void onCenterChange; void defaultCenter; void onZoomChange; void defaultZoom; void onBearingChange; void defaultBearing; void onPitchChange; void defaultPitch; void onError; void onMarkerDragend; void onPopupClose; void onMapMouseenter; void onMapMouseleave; void onLoad; void onIdle; void onMove; void onRotate; void onMapDragstart; void onMapDrag; void onMapDragend; void onMapClick; void onMapDblclick; void onMapContextmenu; void onMapMousemove; void onStyledata; void onSourcedata; void onMoveend; void onZoomend; void onRotateend; void onPitchend; void children; void renderMarker; void renderPopup; void renderControl; void slots;
    return rest;
  })();
  const _renderMarkerRef = useRef(props.renderMarker);
  _renderMarkerRef.current = props.renderMarker;
  const _renderPopupRef = useRef(props.renderPopup);
  _renderPopupRef.current = props.renderPopup;
  const _renderControlRef = useRef(props.renderControl);
  _renderControlRef.current = props.renderControl;
  interface ReactivePortalHandle {
    update(scope: unknown): void;
    dispose(): void;
  }
  const portals = {
    marker: (container: HTMLElement, scope: { marker: MapLibreMarkerEntry; index: number }): ReactivePortalHandle => {
      const slot = _renderMarkerRef.current ?? props.slots?.['marker'];
      if (typeof slot !== 'function') return { update() {}, dispose() {} };
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal marker { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-marker', 'f1ee1082');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return {
        update: (s: { marker: MapLibreMarkerEntry; index: number }): void => _roziePortalStore.update(entryKey, slot(s)),
        dispose: (): void => _roziePortalStore.remove(entryKey),
      };
    },
    popup: (container: HTMLElement, scope: { popup: MapLibrePopupEntry; index: number }): ReactivePortalHandle => {
      const slot = _renderPopupRef.current ?? props.slots?.['popup'];
      if (typeof slot !== 'function') return { update() {}, dispose() {} };
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal popup { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-popup', 'f1ee1082');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return {
        update: (s: { popup: MapLibrePopupEntry; index: number }): void => _roziePortalStore.update(entryKey, slot(s)),
        dispose: (): void => _roziePortalStore.remove(entryKey),
      };
    },
    control: (container: HTMLElement, scope: { map: MapLibreMap }): (() => void) => {
      const slot = _renderControlRef.current ?? props.slots?.['control'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal control { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-control', 'f1ee1082');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
  };
  const controlInstances = useRef<any>(null);
  const appliedLayerIds = useRef<any>(null);
  const appliedSourceIds = useRef<any>(null);
  const lastStyleKey = useRef<any>(null);
  const lastMaxBoundsKey = useRef<any>(null);
  const instance = useRef<any>(null);
  const styleReady = useRef(false);
  const suppressEcho = useRef(false);
  const customControl = useRef<any>(null);
  const controlDispose = useRef<any>(null);
  const lastControlsKey = useRef<any>(null);
  const [center, setCenter] = useControllableState<MapLibreLngLat>({
    value: props.center,
    defaultValue: props.defaultCenter ?? (() => [0, 0])(),
    onValueChange: props.onCenterChange,
  });
  const [zoom, setZoom] = useControllableState({
    value: props.zoom,
    defaultValue: props.defaultZoom ?? 1,
    onValueChange: props.onZoomChange,
  });
  const [bearing, setBearing] = useControllableState({
    value: props.bearing,
    defaultValue: props.defaultBearing ?? 0,
    onValueChange: props.onBearingChange,
  });
  const [pitch, setPitch] = useControllableState({
    value: props.pitch,
    defaultValue: props.defaultPitch ?? 0,
    onValueChange: props.onPitchChange,
  });
  const _boundsRef = useRef(props.bounds);
  _boundsRef.current = props.bounds;
  const _boxZoomRef = useRef(props.boxZoom);
  _boxZoomRef.current = props.boxZoom;
  const _doubleClickZoomRef = useRef(props.doubleClickZoom);
  _doubleClickZoomRef.current = props.doubleClickZoom;
  const _dragPanRef = useRef(props.dragPan);
  _dragPanRef.current = props.dragPan;
  const _dragRotateRef = useRef(props.dragRotate);
  _dragRotateRef.current = props.dragRotate;
  const _fitBoundsOptionsRef = useRef(props.fitBoundsOptions);
  _fitBoundsOptionsRef.current = props.fitBoundsOptions;
  const _interactiveLayerIdsRef = useRef(props.interactiveLayerIds);
  _interactiveLayerIdsRef.current = props.interactiveLayerIds;
  const _keyboardRef = useRef(props.keyboard);
  _keyboardRef.current = props.keyboard;
  const _mapStyleRef = useRef(props.mapStyle);
  _mapStyleRef.current = props.mapStyle;
  const _markersRef = useRef(props.markers);
  _markersRef.current = props.markers;
  const _maxBoundsRef = useRef(props.maxBounds);
  _maxBoundsRef.current = props.maxBounds;
  const _maxZoomRef = useRef(props.maxZoom);
  _maxZoomRef.current = props.maxZoom;
  const _minZoomRef = useRef(props.minZoom);
  _minZoomRef.current = props.minZoom;
  const _onErrorRef = useRef(props.onError);
  _onErrorRef.current = props.onError;
  const _onIdleRef = useRef(props.onIdle);
  _onIdleRef.current = props.onIdle;
  const _onLoadRef = useRef(props.onLoad);
  _onLoadRef.current = props.onLoad;
  const _onMapClickRef = useRef(props.onMapClick);
  _onMapClickRef.current = props.onMapClick;
  const _onMapContextmenuRef = useRef(props.onMapContextmenu);
  _onMapContextmenuRef.current = props.onMapContextmenu;
  const _onMapDblclickRef = useRef(props.onMapDblclick);
  _onMapDblclickRef.current = props.onMapDblclick;
  const _onMapDragRef = useRef(props.onMapDrag);
  _onMapDragRef.current = props.onMapDrag;
  const _onMapDragendRef = useRef(props.onMapDragend);
  _onMapDragendRef.current = props.onMapDragend;
  const _onMapDragstartRef = useRef(props.onMapDragstart);
  _onMapDragstartRef.current = props.onMapDragstart;
  const _onMapMouseenterRef = useRef(props.onMapMouseenter);
  _onMapMouseenterRef.current = props.onMapMouseenter;
  const _onMapMouseleaveRef = useRef(props.onMapMouseleave);
  _onMapMouseleaveRef.current = props.onMapMouseleave;
  const _onMapMousemoveRef = useRef(props.onMapMousemove);
  _onMapMousemoveRef.current = props.onMapMousemove;
  const _onMarkerDragendRef = useRef(props.onMarkerDragend);
  _onMarkerDragendRef.current = props.onMarkerDragend;
  const _onMoveRef = useRef(props.onMove);
  _onMoveRef.current = props.onMove;
  const _onMoveendRef = useRef(props.onMoveend);
  _onMoveendRef.current = props.onMoveend;
  const _onPitchendRef = useRef(props.onPitchend);
  _onPitchendRef.current = props.onPitchend;
  const _onPopupCloseRef = useRef(props.onPopupClose);
  _onPopupCloseRef.current = props.onPopupClose;
  const _onRotateRef = useRef(props.onRotate);
  _onRotateRef.current = props.onRotate;
  const _onRotateendRef = useRef(props.onRotateend);
  _onRotateendRef.current = props.onRotateend;
  const _onSourcedataRef = useRef(props.onSourcedata);
  _onSourcedataRef.current = props.onSourcedata;
  const _onStyledataRef = useRef(props.onStyledata);
  _onStyledataRef.current = props.onStyledata;
  const _onZoomendRef = useRef(props.onZoomend);
  _onZoomendRef.current = props.onZoomend;
  const _optionsRef = useRef(props.options);
  _optionsRef.current = props.options;
  const _popupsRef = useRef(props.popups);
  _popupsRef.current = props.popups;
  const _scrollZoomRef = useRef(props.scrollZoom);
  _scrollZoomRef.current = props.scrollZoom;
  const _touchPitchRef = useRef(props.touchPitch);
  _touchPitchRef.current = props.touchPitch;
  const _touchZoomRotateRef = useRef(props.touchZoomRotate);
  _touchZoomRotateRef.current = props.touchZoomRotate;
  const _bearingRef = useRef(bearing);
  _bearingRef.current = bearing;
  const _centerRef = useRef(center);
  _centerRef.current = center;
  const _pitchRef = useRef(pitch);
  _pitchRef.current = pitch;
  const _zoomRef = useRef(zoom);
  _zoomRef.current = zoom;
  const [sourceReg, setSourceReg] = useState<Record<string, any>>({});
  const [layerReg, setLayerReg] = useState<Record<string, any>>({});
  const containerEl = useRef<HTMLDivElement | null>(null);
  const _watch0Seen = useRef<unknown[] | null>(null);
  const _watch1Seen = useRef<unknown[] | null>(null);
  const _watch2Seen = useRef<unknown[] | null>(null);
  const _watch3Seen = useRef<unknown[] | null>(null);
  const _watch4Seen = useRef<unknown[] | null>(null);
  const _watch5Seen = useRef<unknown[] | null>(null);
  const _watch6Seen = useRef<unknown[] | null>(null);
  const _watch7Seen = useRef<unknown[] | null>(null);
  const _watch8Seen = useRef<unknown[] | null>(null);
  const _watch9Seen = useRef<unknown[] | null>(null);
  const _watch10Seen = useRef<unknown[] | null>(null);
  const _watch11Seen = useRef<unknown[] | null>(null);
  const _watch12Seen = useRef<unknown[] | null>(null);
  const _watch13Seen = useRef<unknown[] | null>(null);
  const _watch14Seen = useRef<unknown[] | null>(null);
  const _watch15Seen = useRef<unknown[] | null>(null);
  const _watch16Seen = useRef<unknown[] | null>(null);
  const _watch17Seen = useRef<unknown[] | null>(null);
  const _watch18Seen = useRef<unknown[] | null>(null);
  const _watch19Seen = useRef<unknown[] | null>(null);
  const _watch20Seen = useRef<unknown[] | null>(null);
  const _watch21Seen = useRef<unknown[] | null>(null);
  const _watch22Seen = useRef<unknown[] | null>(null);
  const _watch23Seen = useRef<unknown[] | null>(null);

  // MapLibre's official no-token demo tiles — the zero-config `mapStyle` fallback
  // (the prop default is `undefined`; see the prop note).
  const DEFAULT_STYLE = 'https://demotiles.maplibre.org/style.json';

  // The eventData merged onto programmatic camera ops so the camera-lifecycle echo
  // handlers can ignore our own moves (the documented MapLibre echo-guard — robust
  // across batched ops where Leaflet's single boolean would race).
  const PROGRAMMATIC = useMemo(() => ({
    rozieProgrammatic: true
  }), []);
  // Live entry maps for the REACTIVE MULTI-INSTANCE portal slots — keyed by
  // 'id:<entry.id>' (an entry with an id) or 'idx:<index>' (an id-less entry), so an
  // id-less entry at index 1 can never collide with an entry whose id is 1. Each
  // value: { engine, handle, el, data, index, ... }. COMPONENT-scope (not
  // $onMount-local) so the $onMount-returned teardown — which the Solid emitter
  // hoists into a sibling onCleanup() OUTSIDE the mount IIFE — keeps them in scope.
  const markerEntries = useMemo(() => new Map(), []);
  const popupEntries = useMemo(() => new Map(), []);
  // ─── style readiness (F1) ────────────────────────────────────────────────────
  // `map.isStyleLoaded()` is NOT a safe gate for addSource/addLayer/setData: in
  // maplibre-gl 5 it is false while ANY tile manager is loading, but those calls only
  // need the style object itself to be loaded. So the wrapper tracks readiness from the
  // style's own lifecycle instead: `styledataloading` (a brand-new Style object started
  // loading — constructor / full rebuild) clears the flag, `style.load` (a load finished,
  // or a diff setStyle applied its operations) sets it and re-runs the reconcile. Both
  // listeners are persistent and registered right after construction; teardown resets
  // the flag so a Lit reconnect / React StrictMode remount starts clean.
  // last-applied keys (null-lets → `any`) so a prop that merely got a fresh identity
  // (an inline literal re-created every React render) does not re-run the engine call.
  // true only for the synchronous window around `instance.stop()` — the echo handlers
  // skip those interrupted-animation `*end` events (the flag is set and cleared in the
  // same tick, never read asynchronously).
  // per-id last-applied records for the source/layer reconcile. Values are plain
  // objects; `new Map()` is `Map<any, any>` so no shape typing is needed.
  const sourceRecords = useMemo(() => new Map(), []);
  const layerRecords = useMemo(() => new Map(), []);
  // ─── declarative-children registry (Phase 37 $provide/$inject dogfood) ───────
  // Publish the source/layer register-API the <Source>/<Layer> children $inject and
  // self-register into. EVERY method uses WHOLE-OBJECT REPLACEMENT (spread / clone-
  // and-delete) so the watched $data.sourceReg/$data.layerReg reference changes once
  // per mutation and the parent $watch fires on all 6 targets (D-3 / Pitfall 1 — an
  // in-place `$data.sourceReg[id] = spec` is silent on React/Solid/Angular/Lit). The
  // register surface mirrors the SHIPPED Tabs.rozie $provide('tabs', { … }) shape;
  // register/update share a body (both upsert by id). The values feed the SAME
  // applyLayers() reconcile + appliedSourceIds/appliedLayerIds provenance as the
  // config-array props, so registry-managed sources/layers are reaped on unregister
  // exactly like prop-managed ones (D37-08).
  // layer-scoped feature listeners, registered per interactiveLayerId so they can
  // be unregistered on change. id → { enter, leave }.
  const featureListeners = useMemo(() => new Map(), []);
  // previously-applied source/layer ids (null-lets → `any`, [] in $onMount; same
  // never[] reason as controlInstances) so a sources/layers prop change can remove
  // the dropped ones.
  // ─── pure helpers (no sigils → safe at top level) ───────────────────────────
  const sameCenter = useCallback((a: any, b: any) => Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1], []);
  // JSON-based stable key. `null` means "could not serialize" and is treated as
  // CHANGED by sameKey (so an unserializable value is simply re-applied, never skipped).
  const keyOf = useCallback((v: any) => {
    if (v === undefined) return 'undefined';
    try {
      return JSON.stringify(v);
    } catch (e: any) {
      return null;
    }
  }, []);
  function sameKey(a: any, b: any) {
    return a !== null && b !== null && a === b;
  }

  // a source entry is `{ id, spec }` (the registry / config-array shape) or a bare
  // SourceSpecification carrying an `id`.
  function specOf(s: any) {
    return s && Object.prototype.hasOwnProperty.call(s, 'spec') ? s.spec : s;
  }

  // the part of a source spec whose change requires a remove + re-add. For a GeoJSON
  // source the `data` is excluded (it goes through setData, compared by reference).
  function specKey(spec: any) {
    let rest: any = null;
    rest = {
      ...spec
    };
    if (spec.type === 'geojson') delete rest.data;
    return keyOf(rest);
  }

  // { propName: keyOf(value) } for a paint / layout object.
  function keysOf(obj: any) {
    let out: any = null;
    out = {};
    if (obj) for (const k in obj) out[k] = keyOf(obj[k]);
    return out;
  }

  // A CLEAN LayerSpecification from a registry / config-array entry: every key except
  // `beforeId` (the addLayer 2nd argument, not a spec key), the camelCase `sourceLayer`
  // (the <Layer> prop spelling) mapped onto the standard `'source-layer'` key unless that
  // key is already set, undefined / null keys dropped (MapLibre v5 rejects an undefined
  // `layout`), and `source` dropped for a background layer (v5 rejects ANY source key
  // on one). null-let → `any` so the dynamic key writes type-check on the strict leaves.
  function buildClean(l: any) {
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
  }
  function structKeyOf(clean: any) {
    return keyOf({
      t: clean.type,
      s: clean.source,
      sl: clean['source-layer'],
      m: clean.metadata
    });
  }
  // the last-applied record for a layer just added to the engine; `before` is the beforeId
  // it was actually placed with (null = on top / auto position).
  function layerRecordOf(clean: any, struct: any, before: any) {
    return {
      struct,
      paint: keysOf(clean.paint),
      layout: keysOf(clean.layout),
      filter: keyOf(clean.filter),
      zoom: keyOf([clean.minzoom, clean.maxzoom]),
      beforeUsed: before !== undefined ? before : null
    };
  }

  // structured pointer-event payload — stable across targets, avoids handing the
  // raw engine event (with its circular `target: Map`) to consumers.
  function payload(e: any) {
    return {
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
    };
  }

  // surface a reconcile failure through the `error` emit and keep going (one bad
  // spec must never abort the rest of the reconcile).
  function reportError(err: any, key: any, id: any) {
    return _onErrorRef.current && _onErrorRef.current({
      type: 'error',
      error: err,
      [key]: id
    });
  }

  // MAP-LEVEL pointer payload: `features` is filled by hit-testing the interactive
  // layers under the pointer (the documented contract of `interactiveLayerIds`). The
  // layer-scoped mapMouseenter / mapMouseleave keep the engine's own `e.features`.
  const mapPayload = useCallback((e: any) => {
    let features = [];
    if (instance.current && e && e.point) {
      const ids = (Array.isArray(props.interactiveLayerIds) ? props.interactiveLayerIds : []).filter((id: any) => id && instance.current.getLayer(id));
      if (ids.length > 0) {
        try {
          features = instance.current.queryRenderedFeatures(e.point, {
            layers: ids
          });
        } catch (err: any) {
          features = [];
        }
      }
    }
    return {
      ...payload(e),
      features
    };
  }, [payload, props.interactiveLayerIds]);
  function buildControl(spec: any) {
    const type = typeof spec === 'string' ? spec : spec.type;
    const opts = typeof spec === 'object' && spec.options || {};
    if (type === 'navigation') return new maplibregl.NavigationControl(opts);
    if (type === 'geolocate') return new maplibregl.GeolocateControl(opts);
    if (type === 'scale') return new maplibregl.ScaleControl(opts);
    if (type === 'fullscreen') return new maplibregl.FullscreenControl(opts);
    if (type === 'attribution') return new maplibregl.AttributionControl(opts);
    return null;
  }

  // Standard controls reconcile — no reactive-portal handle to manage here, so
  // nothing ever needed mount scope (this was never a $portals/$emit constraint —
  // $emit never forces mount scope on any target). Remove-all + re-add, but ONLY when
  // the controls actually changed (stable key) or on the mount call (`force`): an inline
  // literal re-created on every React render must not tear the controls down each time.
  // The wrapper owns the DEFAULT attribution control (the constructor is always given
  // `attributionControl: false`): when `controls` has no 'attribution' entry and
  // `options.attributionControl` is not false, it adds one as part of the managed set, so
  // listing 'attribution' REPLACES the default instead of stacking a second one.
  const applyControls = useCallback((force: any) => {
    if (!instance.current) return;
    const list = Array.isArray(props.controls) ? props.controls : [];
    const key = keyOf(list);
    if (!force && sameKey(key, lastControlsKey.current)) return;
    lastControlsKey.current = key;
    for (const c of controlInstances.current as any) instance.current.removeControl(c);
    controlInstances.current = [];
    const wantsAttribution = list.some((s: any) => s && (s === 'attribution' || s.type === 'attribution'));
    const attributionOpt = props.options ? props.options.attributionControl : undefined;
    if (!wantsAttribution && attributionOpt !== false) {
      const dflt = new maplibregl.AttributionControl(attributionOpt && typeof attributionOpt === 'object' ? attributionOpt : undefined);
      instance.current.addControl(dflt);
      controlInstances.current.push(dflt);
    }
    for (const spec of list as any) {
      if (!spec) continue;
      const ctrl = buildControl(spec);
      if (!ctrl) continue;
      const position = typeof spec === 'object' && spec.position || undefined;
      instance.current.addControl(ctrl, position);
      controlInstances.current.push(ctrl);
    }
  }, [buildControl, keyOf, props.controls, props.options, sameKey]);
  // Interaction-toggle reconcile — each toggle maps to a runtime handler object.
  function applyInteractionToggles() {
    if (!instance.current) return;
    const set = (name: any, on: any) => {
      const handler = instance.current[name];
      if (handler) on ? handler.enable() : handler.disable();
    };
    set('dragPan', props.dragPan);
    set('dragRotate', props.dragRotate);
    set('scrollZoom', props.scrollZoom);
    set('doubleClickZoom', props.doubleClickZoom);
    set('boxZoom', props.boxZoom);
    set('keyboard', props.keyboard);
    set('touchZoomRotate', props.touchZoomRotate);
    set('touchPitch', props.touchPitch);
  }

  // remove every style layer that reads from `sourceId` (a source cannot be removed or
  // re-added while a layer still uses it).
  function removeLayersOf(sourceId: any) {
    for (const lid of instance.current.getLayersOrder() as any) {
      const lyr = instance.current.getLayer(lid);
      if (lyr && lyr.source === sourceId) {
        instance.current.removeLayer(lid);
        layerRecords.delete(lid);
      }
    }
  }

  // diff a paint / layout object against the last-applied key map: set changed keys,
  // reset removed keys (value undefined), and return the new key map. A missing record
  // (adopting an engine-owned layer) diffs against `{}` so every key is applied once.
  function reconcileProps(id: any, next: any, prev: any, setOne: any) {
    let keys: any = null;
    keys = {};
    const want = next || {};
    for (const k in want) {
      const kk = keyOf(want[k]);
      keys[k] = kk;
      if (!sameKey(prev[k], kk)) setOne(id, k, want[k]);
    }
    for (const k in prev) {
      if (!(k in want)) setOne(id, k, undefined);
    }
    return keys;
  }
  function setPaintOne(id: any, k: any, v: any) {
    return instance.current.setPaintProperty(id, k, v);
  }
  // `visibility` has no undefined default — a removed one goes back to 'visible'.
  function setLayoutOne(id: any, k: any, v: any) {
    return instance.current.setLayoutProperty(id, k, v === undefined && k === 'visibility' ? 'visible' : v);
  }

  // Style-ready-gated source/layer reconcile. Order matters: drop removed layers
  // FIRST, then add/update sources, then add/update layers, then settle draw order,
  // then drop removed sources (after their layers are gone).
  const applyLayers = useCallback(() => {
    if (!instance.current || !styleReady.current) return;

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
    const mergedSources = mergeById(props.sources, sourceReg);
    const mergedLayers = mergeById(props.layers, layerReg);
    const wantLayerIds = mergedLayers.map((l: any) => l && l.id).filter(Boolean);
    const wantSourceIds = mergedSources.map((s: any) => s && s.id).filter(Boolean);

    // 1. drop removed layers
    for (const id of appliedLayerIds.current as any) {
      if (wantLayerIds.includes(id)) continue;
      try {
        if (instance.current.getLayer(id)) instance.current.removeLayer(id);
      } catch (e: any) {
        reportError(e, 'layerId', id);
      }
      layerRecords.delete(id);
    }

    // 2. add / re-add / update sources. A spec that is missing or has no `type` (a
    // not-yet-loaded <Source :spec>) is skipped silently; every engine call is wrapped so
    // one malformed source can never abort the rest of the reconcile.
    for (const s of mergedSources as any) {
      if (!s || !s.id) continue;
      const spec = specOf(s);
      if (!spec || !spec.type) continue;
      const key = specKey(spec);
      const rec = sourceRecords.get(s.id);
      const existing = instance.current.getSource(s.id);
      try {
        if (existing && rec && !sameKey(rec.key, key)) {
          // a non-GeoJSON spec change (or a changed GeoJSON option such as `cluster`)
          // re-adds the source, dependent layers first; step 3 re-adds those layers.
          removeLayersOf(s.id);
          instance.current.removeSource(s.id);
          sourceRecords.delete(s.id);
          instance.current.addSource(s.id, spec);
          sourceRecords.set(s.id, {
            key,
            data: spec.data
          });
        } else if (!existing) {
          instance.current.addSource(s.id, spec);
          sourceRecords.set(s.id, {
            key,
            data: spec.data
          });
        } else if (!rec) {
          // an engine-owned source with this id — adopt it without touching its data.
          sourceRecords.set(s.id, {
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
        reportError(e, 'sourceId', s.id);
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
      if (needsSource && (l.source == null || !instance.current.getSource(l.source))) continue;
      try {
        const clean = buildClean(l);
        const struct = structKeyOf(clean);
        const rec = layerRecords.get(l.id);
        // `beforeId` only when that layer exists (else on top; the order pass below
        // moves it once the target lands).
        const explicitBefore = l.beforeId != null && instance.current.getLayer(l.beforeId) ? l.beforeId : undefined;
        if (!instance.current.getLayer(l.id)) {
          instance.current.addLayer(clean, explicitBefore);
          if (instance.current.getLayer(l.id)) {
            layerRecords.set(l.id, layerRecordOf(clean, struct, explicitBefore));
          }
        } else if (rec && !sameKey(rec.struct, struct)) {
          // type / source / source-layer / metadata cannot be changed in place: re-add at
          // the SAME position (the next layer in the draw order, unless beforeId is set).
          const order = instance.current.getLayersOrder();
          const at = order.indexOf(l.id);
          const before = explicitBefore !== undefined ? explicitBefore : at >= 0 ? order[at + 1] : undefined;
          instance.current.removeLayer(l.id);
          layerRecords.delete(l.id);
          instance.current.addLayer(clean, before);
          if (instance.current.getLayer(l.id)) {
            layerRecords.set(l.id, layerRecordOf(clean, struct, explicitBefore));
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
            filter: keyOf(undefined),
            zoom: keyOf([undefined, undefined]),
            beforeUsed: null
          };
          const paintKeys = reconcileProps(l.id, clean.paint, prev.paint, setPaintOne);
          const layoutKeys = reconcileProps(l.id, clean.layout, prev.layout, setLayoutOne);
          const filterKey = keyOf(clean.filter);
          if (!sameKey(prev.filter, filterKey)) {
            instance.current.setFilter(l.id, clean.filter != null ? clean.filter : null);
          }
          const zoomKey = keyOf([clean.minzoom, clean.maxzoom]);
          if (!sameKey(prev.zoom, zoomKey)) {
            instance.current.setLayerZoomRange(l.id, clean.minzoom != null ? clean.minzoom : 0, clean.maxzoom != null ? clean.maxzoom : 24);
          }
          layerRecords.set(l.id, {
            struct,
            paint: paintKeys,
            layout: layoutKeys,
            filter: filterKey,
            zoom: zoomKey,
            beforeUsed: prev.beforeUsed
          });
        }
      } catch (e: any) {
        reportError(e, 'layerId', l.id);
      }
    }

    // 3b. settle draw order: move a layer whose requested `beforeId` differs from the
    // one it was placed with (the target may have landed in this very pass, or the
    // consumer changed / removed the beforeId).
    for (const l of mergedLayers as any) {
      if (!l || !l.id) continue;
      const rec = layerRecords.get(l.id);
      if (!rec || !instance.current.getLayer(l.id)) continue;
      const want = l.beforeId != null ? l.beforeId : null;
      if (want === rec.beforeUsed) continue;
      try {
        if (want === null) {
          instance.current.moveLayer(l.id);
          rec.beforeUsed = null;
        } else if (instance.current.getLayer(want)) {
          instance.current.moveLayer(l.id, want);
          rec.beforeUsed = want;
        }
      } catch (e: any) {
        reportError(e, 'layerId', l.id);
      }
    }

    // 4. drop removed sources — any layer still reading from one goes first.
    for (const id of appliedSourceIds.current as any) {
      if (wantSourceIds.includes(id)) continue;
      try {
        removeLayersOf(id);
        if (instance.current.getSource(id)) instance.current.removeSource(id);
      } catch (e: any) {
        reportError(e, 'sourceId', id);
      }
      sourceRecords.delete(id);
    }

    // provenance = the wanted ids that are actually present; records for anything that
    // is no longer in the engine are dropped (a style swap wipes user sources/layers).
    appliedLayerIds.current = wantLayerIds.filter((id: any) => !!instance.current.getLayer(id));
    appliedSourceIds.current = wantSourceIds.filter((id: any) => !!instance.current.getSource(id));
    for (const [id] of layerRecords as any) {
      if (!instance.current.getLayer(id)) layerRecords.delete(id);
    }
    for (const [id] of sourceRecords as any) {
      if (!instance.current.getSource(id)) sourceRecords.delete(id);
    }
  }, [buildClean, keyOf, layerRecordOf, layerReg, props.layers, props.sources, reconcileProps, removeLayersOf, reportError, sameKey, setLayoutOne, setPaintOne, sourceReg, specKey, specOf, structKeyOf]);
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
  function buildMarker(rec: any) {
    const m = rec.data;
    const engine = new maplibregl.Marker({
      element: rec.el,
      anchor: m.anchor,
      offset: m.offset,
      draggable: m.draggable
    }).setLngLat([m.lng, m.lat]).addTo(instance.current);
    engine.on('dragend', () => {
      const ll = engine.getLngLat();
      _onMarkerDragendRef.current && _onMarkerDragendRef.current({
        id: rec.data.id,
        index: rec.index,
        lngLat: {
          lng: ll.lng,
          lat: ll.lat
        }
      });
    });
    return engine;
  }
  const reconcileMarkers = useCallback((list: any) => {
    if (!instance.current) return;
    if (!(props.renderMarker ?? props.slots?.["marker"])) return;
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
      const entry = markerEntries.get(key);
      if (entry) {
        entry.data = m;
        entry.index = index;
        if ((m.anchor || 'center') !== entry.anchor) {
          entry.engine.remove();
          entry.anchor = m.anchor || 'center';
          entry.offsetKey = keyOf(m.offset);
          entry.engine = buildMarker(entry);
        } else {
          const at = entry.engine.getLngLat();
          if (at.lng !== m.lng || at.lat !== m.lat) entry.engine.setLngLat([m.lng, m.lat]);
          const offsetKey = keyOf(m.offset);
          if (!sameKey(offsetKey, entry.offsetKey)) {
            entry.offsetKey = offsetKey;
            entry.engine.setOffset(m.offset || [0, 0]);
          }
          if (!!m.draggable !== entry.engine.isDraggable()) entry.engine.setDraggable(!!m.draggable);
        }
        entry.handle.update(scope);
      } else {
        const node = document.createElement('div');
        node.className = 'rozie-maplibre-marker';
        const handle = portals.marker(node, scope);
        // null-let → `any`: the record's `engine` is assigned after construction.
        let rec: any = null;
        rec = {
          engine: null,
          handle,
          el: node,
          data: m,
          index,
          anchor: m.anchor || 'center',
          offsetKey: keyOf(m.offset)
        };
        rec.engine = buildMarker(rec);
        markerEntries.set(key, rec);
      }
    });
    for (const [key, entry] of markerEntries as any) {
      if (!seen.has(key)) {
        entry.handle.dispose();
        entry.engine.remove();
        markerEntries.delete(key);
      }
    }
  }, [buildMarker, keyOf, props.renderMarker, sameKey]);
  // ─── REACTIVE MULTI-INSTANCE popup portal slot ────────────────────────────
  // The engine `close` event (the X button, closeOnClick) emits `popupClose`; the entry
  // STAYS in the map, so re-supplying the popups array reopens it (controlled usage:
  // remove the entry from the array on popupClose to keep it closed). The wrapper's own
  // removals unbind `close` first (dropPopup) so they never emit.
  function buildPopup(rec: any) {
    const p = rec.data;
    const engine = new maplibregl.Popup({
      closeButton: p.closeButton !== undefined ? p.closeButton : true,
      closeOnClick: p.closeOnClick !== undefined ? p.closeOnClick : false,
      anchor: p.anchor,
      offset: p.offset
    }).setLngLat([p.lng, p.lat]).setDOMContent(rec.el).addTo(instance.current);
    rec.onClose = () => _onPopupCloseRef.current && _onPopupCloseRef.current({
      id: rec.data.id,
      index: rec.index
    });
    engine.on('close', rec.onClose);
    return engine;
  }
  const dropPopup = useCallback((rec: any) => {
    rec.engine.off('close', rec.onClose);
    rec.engine.remove();
  }, []);
  function popupShapeKey(p: any) {
    return keyOf([p.anchor, p.closeButton, p.closeOnClick]);
  }
  const reconcilePopups = useCallback((list: any) => {
    if (!instance.current) return;
    if (!(props.renderPopup ?? props.slots?.["popup"])) return;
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
      const entry = popupEntries.get(key);
      if (entry) {
        entry.data = p;
        entry.index = index;
        const shapeKey = popupShapeKey(p);
        if (!sameKey(shapeKey, entry.shapeKey)) {
          // anchor / closeButton / closeOnClick are constructor options: recreate the
          // popup on the same content node.
          dropPopup(entry);
          entry.shapeKey = shapeKey;
          entry.offsetKey = keyOf(p.offset);
          entry.engine = buildPopup(entry);
        } else {
          const at = entry.engine.getLngLat();
          if (at.lng !== p.lng || at.lat !== p.lat) entry.engine.setLngLat([p.lng, p.lat]);
          const offsetKey = keyOf(p.offset);
          if (!sameKey(offsetKey, entry.offsetKey)) {
            entry.offsetKey = offsetKey;
            entry.engine.setOffset(p.offset);
          }
          // a popup closed through its X (or closeOnClick) stays in the map, closed:
          // re-supplying the entry reopens it.
          if (!entry.engine.isOpen()) entry.engine.addTo(instance.current);
        }
        entry.handle.update(scope);
      } else {
        const node = document.createElement('div');
        node.className = 'rozie-maplibre-popup-body';
        const handle = portals.popup(node, scope);
        let rec: any = null;
        rec = {
          engine: null,
          handle,
          el: node,
          data: p,
          index,
          shapeKey: popupShapeKey(p),
          offsetKey: keyOf(p.offset),
          onClose: null
        };
        rec.engine = buildPopup(rec);
        popupEntries.set(key, rec);
      }
    });
    for (const [key, entry] of popupEntries as any) {
      if (!seen.has(key)) {
        entry.handle.dispose();
        dropPopup(entry);
        popupEntries.delete(key);
      }
    }
  }, [buildPopup, dropPopup, keyOf, popupShapeKey, props.renderPopup, sameKey]);
  // ─── layer-scoped feature mouseenter/mouseleave (needs a layer id) ────────
  const reconcileInteractive = useCallback((ids: any) => {
    if (!instance.current) return;
    const want = (Array.isArray(ids) ? ids : []).filter(Boolean);
    for (const [id, l] of featureListeners as any) {
      if (!want.includes(id)) {
        instance.current.off('mouseenter', id, l.enter);
        instance.current.off('mouseleave', id, l.leave);
        featureListeners.delete(id);
      }
    }
    for (const id of want as any) {
      if (featureListeners.has(id)) continue;
      const enter = (e: any) => _onMapMouseenterRef.current && _onMapMouseenterRef.current(payload(e));
      const leave = (e: any) => _onMapMouseleaveRef.current && _onMapMouseleaveRef.current(payload(e));
      instance.current.on('mouseenter', id, enter);
      instance.current.on('mouseleave', id, leave);
      featureListeners.set(id, {
        enter,
        leave
      });
    }
  }, [payload]);
  // Stop an in-flight camera animation (a handle flyTo / easeTo) BEFORE a prop write is
  // applied, so the write wins instead of being overwritten by the interrupted
  // animation's mid-flight `*end` echo. The suppress flag covers exactly the synchronous
  // `stop()` window (stop() fires the interrupted animation's moveend/zoomend/... right
  // there); it is cleared in the same tick, so it is never read across a flush.
  function haltMotion() {
    if (!instance.current || !instance.current.isMoving()) return;
    suppressEcho.current = true;
    try {
      instance.current.stop();
    } finally {
      suppressEcho.current = false;
    }
  }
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
  function getMap() {
    return instance.current;
  }
  function flyTo(opts: any) {
    if (instance.current) instance.current.flyTo(opts);
  }
  function easeTo(opts: any) {
    if (instance.current) instance.current.easeTo(opts);
  }
  function jumpTo(opts: any) {
    if (instance.current) instance.current.jumpTo(opts);
  }
  function fitBounds(bounds: any, opts: any) {
    if (instance.current) instance.current.fitBounds(bounds, opts);
  }
  // LngLat#toArray() is exactly `[lng, lat]` (and, `instance` being an untyped null-let, is not
  // inferred as `number[]` — which would conflict with the `MapLibreLngLat` signature).
  function getCenter() {
    if (!instance.current) return null;
    const c = instance.current.getCenter();
    return c.toArray();
  }
  function getZoom() {
    return instance.current ? instance.current.getZoom() : null;
  }
  function resize() {
    if (instance.current) instance.current.resize();
  }
  function queryRenderedFeatures(geometry: any, options: any) {
    return instance.current ? instance.current.queryRenderedFeatures(geometry, options) : [];
  }
  function project(lngLat: any) {
    return instance.current ? instance.current.project(lngLat) : null;
  }
  function unproject(point: any) {
    return instance.current ? instance.current.unproject(point) : null;
  }
  function getBounds() {
    return instance.current ? instance.current.getBounds() : null;
  }
  function zoomIn(opts: any) {
    if (instance.current) instance.current.zoomIn(opts);
  }
  function zoomOut(opts: any) {
    if (instance.current) instance.current.zoomOut(opts);
  }
  function panBy(offset: any, opts: any) {
    if (instance.current) instance.current.panBy(offset, opts);
  }

  const _applyControlsRef = useRef(applyControls);
  _applyControlsRef.current = applyControls;
  const _applyLayersRef = useRef(applyLayers);
  _applyLayersRef.current = applyLayers;
  const _mapPayloadRef = useRef(mapPayload);
  _mapPayloadRef.current = mapPayload;
  const _reconcileInteractiveRef = useRef(reconcileInteractive);
  _reconcileInteractiveRef.current = reconcileInteractive;
  const _reconcileMarkersRef = useRef(reconcileMarkers);
  _reconcileMarkersRef.current = reconcileMarkers;
  const _reconcilePopupsRef = useRef(reconcilePopups);
  _reconcilePopupsRef.current = reconcilePopups;
  useEffect(() => {
    const el = containerEl.current;

    // seed the null-let tracking arrays (declared null so typeNeutralize types them
    // `any`; the reconcile/teardown code only runs after this mount init).
    controlInstances.current = [];
    appliedLayerIds.current = [];
    appliedSourceIds.current = [];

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
        style: DEFAULT_STYLE,
        ..._optionsRef.current,
        // the wrapper owns the default attribution control (see applyControls).
        attributionControl: false
      };
      if (_mapStyleRef.current !== undefined) mapOptions.style = _mapStyleRef.current;
      if (!sameCenter(_centerRef.current, [0, 0])) mapOptions.center = _centerRef.current;
      if (_zoomRef.current !== 1) mapOptions.zoom = _zoomRef.current;
      if (_bearingRef.current !== 0) mapOptions.bearing = _bearingRef.current;
      if (_pitchRef.current !== 0) mapOptions.pitch = _pitchRef.current;
      if (_minZoomRef.current !== 0) mapOptions.minZoom = _minZoomRef.current;
      if (_maxZoomRef.current !== 22) mapOptions.maxZoom = _maxZoomRef.current;
      if (_maxBoundsRef.current != null) mapOptions.maxBounds = _maxBoundsRef.current;
      if (_boundsRef.current != null) mapOptions.bounds = _boundsRef.current;
      if (_fitBoundsOptionsRef.current && Object.keys(_fitBoundsOptionsRef.current).length > 0) {
        mapOptions.fitBoundsOptions = _fitBoundsOptionsRef.current;
      }
      if (_dragPanRef.current === false) mapOptions.dragPan = false;
      if (_dragRotateRef.current === false) mapOptions.dragRotate = false;
      if (_scrollZoomRef.current === false) mapOptions.scrollZoom = false;
      if (_doubleClickZoomRef.current === false) mapOptions.doubleClickZoom = false;
      if (_boxZoomRef.current === false) mapOptions.boxZoom = false;
      if (_keyboardRef.current === false) mapOptions.keyboard = false;
      if (_touchZoomRotateRef.current === false) mapOptions.touchZoomRotate = false;
      if (_touchPitchRef.current === false) mapOptions.touchPitch = false;
      lastStyleKey.current = keyOf(mapOptions.style);
      lastMaxBoundsKey.current = keyOf(mapOptions.maxBounds || null);
      instance.current = new maplibregl.Map(mapOptions);
      const created = instance.current;

      // style readiness (F1) — registered FIRST. The constructor's initial style load is
      // asynchronous, so these catch it; a mapStyle swap that takes the synchronous diff
      // path fires its `style.load` inside setStyle(), which only a listener registered
      // BEFORE the swap (this one) can see.
      instance.current.on('styledataloading', () => {
        styleReady.current = false;
      });
      instance.current.on('style.load', () => {
        styleReady.current = true;
        _applyLayersRef.current();
      });

      // ─── forward map events ─────────────────────────────────────────────────
      // NOTE: the CONTINUOUS `zoom` and `pitch` events are deliberately NOT forwarded
      // — `zoom` and `pitch` are also two-way `model: true` camera props, and a same-
      // named emit collides with the model on Vue (defineModel vs defineEmits) and
      // Angular (ModelSignal vs OutputEmitterRef). The two-way binding already conveys
      // zoom/pitch changes; consumers wanting an event get the terminal `zoomend` /
      // `pitchend` below. `move`/`rotate` have no such clash (the models are `center`
      // and `bearing`, not `move`/`rotate`), so those continuous events stay.
      instance.current.on('load', (e: any) => _onLoadRef.current && _onLoadRef.current(e));
      instance.current.on('idle', (e: any) => _onIdleRef.current && _onIdleRef.current(e));
      instance.current.on('move', (e: any) => _onMoveRef.current && _onMoveRef.current(e));
      instance.current.on('rotate', (e: any) => _onRotateRef.current && _onRotateRef.current(e));
      // The map drag-pan family carries a `map` prefix too (mapDragstart / mapDrag /
      // mapDragend): a same-named emit collides with the NATIVE HTML5 drag events
      // (dragstart / drag / dragend) that bubble out of draggable content — e.g. an
      // `<img>` inside a marker slot — which on Angular binds the component OUTPUT and the
      // native listener, and on Lit is heard by the same addEventListener. The ENGINE
      // event names passed to `instance.on` stay as MapLibre spells them.
      instance.current.on('dragstart', (e: any) => _onMapDragstartRef.current && _onMapDragstartRef.current(e));
      instance.current.on('drag', (e: any) => _onMapDragRef.current && _onMapDragRef.current(e));
      instance.current.on('dragend', (e: any) => _onMapDragendRef.current && _onMapDragendRef.current(e));
      // The POINTER emits carry a `map` prefix (mapClick / mapDblclick / mapContextmenu
      // / mapMousemove, plus the layer-scoped mapMouseenter / mapMouseleave above): a
      // same-named emit collides with the NATIVE DOM event that bubbles out of the
      // canvas — on Angular a host `(click)` binds the component output AND the native
      // listener, and on Lit `addEventListener('click')` hears both (the component
      // listener unwraps `.detail`, so a native click hands over the click count). Same
      // collision-class family as the zoom/pitch model note above. The ENGINE event
      // names passed to `instance.on` stay as MapLibre spells them. The four MAP-level
      // ones fill `features` by hit-testing `interactiveLayerIds` (mapPayload).
      instance.current.on('click', (e: any) => _onMapClickRef.current && _onMapClickRef.current(_mapPayloadRef.current(e)));
      instance.current.on('dblclick', (e: any) => _onMapDblclickRef.current && _onMapDblclickRef.current(_mapPayloadRef.current(e)));
      instance.current.on('contextmenu', (e: any) => _onMapContextmenuRef.current && _onMapContextmenuRef.current(_mapPayloadRef.current(e)));
      instance.current.on('mousemove', (e: any) => _onMapMousemoveRef.current && _onMapMousemoveRef.current(_mapPayloadRef.current(e)));
      instance.current.on('error', (e: any) => _onErrorRef.current && _onErrorRef.current(e));
      instance.current.on('styledata', (e: any) => _onStyledataRef.current && _onStyledataRef.current(e));
      instance.current.on('sourcedata', (e: any) => _onSourcedataRef.current && _onSourcedataRef.current(e));

      // ─── camera-lifecycle + two-way echo (echo-guarded) ─────────────────────
      instance.current.on('moveend', (e: any) => {
        _onMoveendRef.current && _onMoveendRef.current(e);
        if (e.rozieProgrammatic || suppressEcho.current) return;
        const c = instance.current.getCenter();
        const next = [c.lng, c.lat];
        // literal written inline so it is contextually typed as the `[lng, lat]` tuple
        if (!sameCenter(next, _centerRef.current)) setCenter([c.lng, c.lat]);
        const z = instance.current.getZoom();
        if (z !== _zoomRef.current) setZoom(z);
      });
      instance.current.on('zoomend', (e: any) => {
        _onZoomendRef.current && _onZoomendRef.current(e);
        if (e.rozieProgrammatic || suppressEcho.current) return;
        const z = instance.current.getZoom();
        if (z !== _zoomRef.current) setZoom(z);
      });
      instance.current.on('rotateend', (e: any) => {
        _onRotateendRef.current && _onRotateendRef.current(e);
        if (e.rozieProgrammatic || suppressEcho.current) return;
        const b = instance.current.getBearing();
        if (b !== _bearingRef.current) setBearing(b);
      });
      instance.current.on('pitchend', (e: any) => {
        _onPitchendRef.current && _onPitchendRef.current(e);
        if (e.rozieProgrammatic || suppressEcho.current) return;
        const p = instance.current.getPitch();
        if (p !== _pitchRef.current) setPitch(p);
      });

      // Camera write-back (F10): construction can leave the live camera somewhere the
      // models do not say — `bounds` fits it (the fit's moveend fires inside the
      // constructor, before any listener exists), `options` may carry camera keys, and
      // the engine clamps against minZoom/maxZoom/maxBounds. Write the live values back
      // ONCE, deferred a microtask so the model write stays out of the mount lifecycle
      // (Angular NG0100, Lit change-in-update, React setState-in-effect), and only while
      // this is still the live instance (React StrictMode / Lit reconnect replace it).
      Promise.resolve().then(() => {
        if (instance.current !== created) return;
        const c = created.getCenter();
        if (Math.abs(c.lng - _centerRef.current[0]) > 1e-9 || Math.abs(c.lat - _centerRef.current[1]) > 1e-9) {
          setCenter([c.lng, c.lat]);
        }
        const z = created.getZoom();
        if (Math.abs(z - _zoomRef.current) > 1e-9) setZoom(z);
        const b = created.getBearing();
        if (Math.abs(b - _bearingRef.current) > 1e-9) setBearing(b);
        const p = created.getPitch();
        if (Math.abs(p - _pitchRef.current) > 1e-9) setPitch(p);
      });

      // ─── mount-once custom CONTROL portal slot ──────────────────────────────
      if ((props.renderControl ?? props.slots?.["control"])) {
        const host = document.createElement('div');
        host.className = 'maplibregl-ctrl rozie-maplibre-control';
        customControl.current = {
          onAdd() {
            return host;
          },
          onRemove() {
            if (host.parentNode) host.parentNode.removeChild(host);
          }
        };
        instance.current.addControl(customControl.current, 'top-right');
        controlDispose.current = portals.control(host, {
          map: instance.current
        });
      }

      // standard controls don't need style load. Interaction toggles are NOT re-applied
      // here: construction already applied them, and re-applying the PROP values would
      // re-enable a handler that `options` disabled.
      _applyControlsRef.current(true);

      // markers/popups/interactive are DOM/event overlays — no style-load gate.
      _reconcileMarkersRef.current(_markersRef.current);
      _reconcilePopupsRef.current(_popupsRef.current);
      _reconcileInteractiveRef.current(_interactiveLayerIdsRef.current);

      // sources/layers apply from the `style.load` listener above (styleReady gate).
    }
    return () => {
      _roziePortalStore.clear();
      for (const [, entry] of markerEntries as any) {
        entry.handle.dispose();
        entry.engine.remove();
      }
      markerEntries.clear();
      for (const [, entry] of popupEntries as any) {
        entry.handle.dispose();
        dropPopup(entry);
      }
      popupEntries.clear();
      featureListeners.clear();
      if (controlDispose.current) controlDispose.current();
      controlDispose.current = null;
      customControl.current = null;
      controlInstances.current = [];
      appliedLayerIds.current = [];
      appliedSourceIds.current = [];
      sourceRecords.clear();
      layerRecords.clear();
      styleReady.current = false;
      lastStyleKey.current = null;
      lastControlsKey.current = null;
      lastMaxBoundsKey.current = null;
      suppressEcho.current = false;
      if (instance.current) instance.current.remove();
      // the docs promise getMap() returns null after destroy; Lit re-runs the mount on
      // a reconnect with the SAME element, so nothing may leak from the old instance.
      instance.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch0Cur = [center];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    const v = center;
    if (!instance.current || !Array.isArray(v) || v.length !== 2) return;
    const c = instance.current.getCenter();
    if (v[0] === c.lng && v[1] === c.lat) return;
    haltMotion();
    instance.current.easeTo({
      center: v,
      animate: false
    }, PROGRAMMATIC);
    const c2 = instance.current.getCenter();
    if (Math.abs(c2.lng - v[0]) > 1e-9 || Math.abs(c2.lat - v[1]) > 1e-9) setCenter([c2.lng, c2.lat]);
  }, [center]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch1Cur = [zoom];
    const _watch1Prev = _watch1Seen.current;
    _watch1Seen.current = _watch1Cur;
    if (_watch1Prev === null || _watch1Cur.every((_v, _i) => Object.is(_v, _watch1Prev[_i]))) return;
    const v = zoom;
    if (!instance.current || typeof v !== 'number' || v === instance.current.getZoom()) return;
    haltMotion();
    instance.current.easeTo({
      zoom: v,
      animate: false
    }, PROGRAMMATIC);
    const z = instance.current.getZoom();
    if (Math.abs(z - v) > 1e-9) setZoom(z);
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch2Cur = [bearing];
    const _watch2Prev = _watch2Seen.current;
    _watch2Seen.current = _watch2Cur;
    if (_watch2Prev === null || _watch2Cur.every((_v, _i) => Object.is(_v, _watch2Prev[_i]))) return;
    const v = bearing;
    if (!instance.current || typeof v !== 'number' || v === instance.current.getBearing()) return;
    haltMotion();
    instance.current.easeTo({
      bearing: v,
      animate: false
    }, PROGRAMMATIC);
    const b = instance.current.getBearing();
    if (Math.abs(b - v) > 1e-9) setBearing(b);
  }, [bearing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch3Cur = [pitch];
    const _watch3Prev = _watch3Seen.current;
    _watch3Seen.current = _watch3Cur;
    if (_watch3Prev === null || _watch3Cur.every((_v, _i) => Object.is(_v, _watch3Prev[_i]))) return;
    const v = pitch;
    if (!instance.current || typeof v !== 'number' || v === instance.current.getPitch()) return;
    haltMotion();
    instance.current.easeTo({
      pitch: v,
      animate: false
    }, PROGRAMMATIC);
    const p = instance.current.getPitch();
    if (Math.abs(p - v) > 1e-9) setPitch(p);
  }, [pitch]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch4Cur = [props.mapStyle];
    const _watch4Prev = _watch4Seen.current;
    _watch4Seen.current = _watch4Cur;
    if (_watch4Prev === null || _watch4Cur.every((_v, _i) => Object.is(_v, _watch4Prev[_i]))) return;
    const v = props.mapStyle;
    if (!instance.current) return;
    const opts = props.options;
    const next = v ?? (opts ? opts.style : undefined) ?? DEFAULT_STYLE;
    const key = keyOf(next);
    if (sameKey(key, lastStyleKey.current)) return;
    lastStyleKey.current = key;
    instance.current.setStyle(next);
  }, [props.mapStyle]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch5Cur = [props.minZoom];
    const _watch5Prev = _watch5Seen.current;
    _watch5Seen.current = _watch5Cur;
    if (_watch5Prev === null || _watch5Cur.every((_v, _i) => Object.is(_v, _watch5Prev[_i]))) return;
    const v = props.minZoom;
    if (instance.current && typeof v === 'number') instance.current.setMinZoom(v);
  }, [props.minZoom]);
  useEffect(() => {
    const _watch6Cur = [props.maxZoom];
    const _watch6Prev = _watch6Seen.current;
    _watch6Seen.current = _watch6Cur;
    if (_watch6Prev === null || _watch6Cur.every((_v, _i) => Object.is(_v, _watch6Prev[_i]))) return;
    const v = props.maxZoom;
    if (instance.current && typeof v === 'number') instance.current.setMaxZoom(v);
  }, [props.maxZoom]);
  useEffect(() => {
    const _watch7Cur = [props.maxBounds];
    const _watch7Prev = _watch7Seen.current;
    _watch7Seen.current = _watch7Cur;
    if (_watch7Prev === null || _watch7Cur.every((_v, _i) => Object.is(_v, _watch7Prev[_i]))) return;
    const v = props.maxBounds;
    if (!instance.current) return;
    const next = v || null;
    const key = keyOf(next);
    if (sameKey(key, lastMaxBoundsKey.current)) return;
    lastMaxBoundsKey.current = key;
    instance.current.setMaxBounds(next);
  }, [props.maxBounds]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch8Cur = [props.markers];
    const _watch8Prev = _watch8Seen.current;
    _watch8Seen.current = _watch8Cur;
    if (_watch8Prev === null || _watch8Cur.every((_v, _i) => Object.is(_v, _watch8Prev[_i]))) return;
    const v = props.markers;
    reconcileMarkers(v);
  }, [props.markers]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch9Cur = [props.popups];
    const _watch9Prev = _watch9Seen.current;
    _watch9Seen.current = _watch9Cur;
    if (_watch9Prev === null || _watch9Cur.every((_v, _i) => Object.is(_v, _watch9Prev[_i]))) return;
    const v = props.popups;
    reconcilePopups(v);
  }, [props.popups]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch10Cur = [props.sources];
    const _watch10Prev = _watch10Seen.current;
    _watch10Seen.current = _watch10Cur;
    if (_watch10Prev === null || _watch10Cur.every((_v, _i) => Object.is(_v, _watch10Prev[_i]))) return;
    applyLayers();
  }, [props.sources]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch11Cur = [props.layers];
    const _watch11Prev = _watch11Seen.current;
    _watch11Seen.current = _watch11Cur;
    if (_watch11Prev === null || _watch11Cur.every((_v, _i) => Object.is(_v, _watch11Prev[_i]))) return;
    applyLayers();
  }, [props.layers]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch12Cur = [sourceReg];
    const _watch12Prev = _watch12Seen.current;
    _watch12Seen.current = _watch12Cur;
    if (_watch12Prev === null || _watch12Cur.every((_v, _i) => Object.is(_v, _watch12Prev[_i]))) return;
    applyLayers();
  }, [sourceReg]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch13Cur = [layerReg];
    const _watch13Prev = _watch13Seen.current;
    _watch13Seen.current = _watch13Cur;
    if (_watch13Prev === null || _watch13Cur.every((_v, _i) => Object.is(_v, _watch13Prev[_i]))) return;
    applyLayers();
  }, [layerReg]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch14Cur = [props.interactiveLayerIds];
    const _watch14Prev = _watch14Seen.current;
    _watch14Seen.current = _watch14Cur;
    if (_watch14Prev === null || _watch14Cur.every((_v, _i) => Object.is(_v, _watch14Prev[_i]))) return;
    const v = props.interactiveLayerIds;
    reconcileInteractive(v);
  }, [props.interactiveLayerIds]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch15Cur = [props.controls];
    const _watch15Prev = _watch15Seen.current;
    _watch15Seen.current = _watch15Cur;
    if (_watch15Prev === null || _watch15Cur.every((_v, _i) => Object.is(_v, _watch15Prev[_i]))) return;
    applyControls(false);
  }, [props.controls]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch16Cur = [props.dragPan];
    const _watch16Prev = _watch16Seen.current;
    _watch16Seen.current = _watch16Cur;
    if (_watch16Prev === null || _watch16Cur.every((_v, _i) => Object.is(_v, _watch16Prev[_i]))) return;
    applyInteractionToggles();
  }, [props.dragPan]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch17Cur = [props.dragRotate];
    const _watch17Prev = _watch17Seen.current;
    _watch17Seen.current = _watch17Cur;
    if (_watch17Prev === null || _watch17Cur.every((_v, _i) => Object.is(_v, _watch17Prev[_i]))) return;
    applyInteractionToggles();
  }, [props.dragRotate]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch18Cur = [props.scrollZoom];
    const _watch18Prev = _watch18Seen.current;
    _watch18Seen.current = _watch18Cur;
    if (_watch18Prev === null || _watch18Cur.every((_v, _i) => Object.is(_v, _watch18Prev[_i]))) return;
    applyInteractionToggles();
  }, [props.scrollZoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch19Cur = [props.doubleClickZoom];
    const _watch19Prev = _watch19Seen.current;
    _watch19Seen.current = _watch19Cur;
    if (_watch19Prev === null || _watch19Cur.every((_v, _i) => Object.is(_v, _watch19Prev[_i]))) return;
    applyInteractionToggles();
  }, [props.doubleClickZoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch20Cur = [props.boxZoom];
    const _watch20Prev = _watch20Seen.current;
    _watch20Seen.current = _watch20Cur;
    if (_watch20Prev === null || _watch20Cur.every((_v, _i) => Object.is(_v, _watch20Prev[_i]))) return;
    applyInteractionToggles();
  }, [props.boxZoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch21Cur = [props.keyboard];
    const _watch21Prev = _watch21Seen.current;
    _watch21Seen.current = _watch21Cur;
    if (_watch21Prev === null || _watch21Cur.every((_v, _i) => Object.is(_v, _watch21Prev[_i]))) return;
    applyInteractionToggles();
  }, [props.keyboard]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch22Cur = [props.touchZoomRotate];
    const _watch22Prev = _watch22Seen.current;
    _watch22Seen.current = _watch22Cur;
    if (_watch22Prev === null || _watch22Cur.every((_v, _i) => Object.is(_v, _watch22Prev[_i]))) return;
    applyInteractionToggles();
  }, [props.touchZoomRotate]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch23Cur = [props.touchPitch];
    const _watch23Prev = _watch23Seen.current;
    _watch23Seen.current = _watch23Cur;
    if (_watch23Prev === null || _watch23Cur.every((_v, _i) => Object.is(_v, _watch23Prev[_i]))) return;
    applyInteractionToggles();
  }, [props.touchPitch]); // eslint-disable-line react-hooks/exhaustive-deps

  const _rozieExposeRef = useRef({ getMap, flyTo, easeTo, jumpTo, fitBounds, getCenter, getZoom, resize, queryRenderedFeatures, project, unproject, getBounds, zoomIn, zoomOut, panBy });
  _rozieExposeRef.current = { getMap, flyTo, easeTo, jumpTo, fitBounds, getCenter, getZoom, resize, queryRenderedFeatures, project, unproject, getBounds, zoomIn, zoomOut, panBy };
  useImperativeHandle(ref, () => ({ getMap: (...args: Parameters<typeof getMap>): ReturnType<typeof getMap> => flushSync(() => _rozieExposeRef.current.getMap(...args)), flyTo: (...args: Parameters<typeof flyTo>): ReturnType<typeof flyTo> => flushSync(() => _rozieExposeRef.current.flyTo(...args)), easeTo: (...args: Parameters<typeof easeTo>): ReturnType<typeof easeTo> => flushSync(() => _rozieExposeRef.current.easeTo(...args)), jumpTo: (...args: Parameters<typeof jumpTo>): ReturnType<typeof jumpTo> => flushSync(() => _rozieExposeRef.current.jumpTo(...args)), fitBounds: (...args: Parameters<typeof fitBounds>): ReturnType<typeof fitBounds> => flushSync(() => _rozieExposeRef.current.fitBounds(...args)), getCenter: (...args: Parameters<typeof getCenter>): ReturnType<typeof getCenter> => flushSync(() => _rozieExposeRef.current.getCenter(...args)), getZoom: (...args: Parameters<typeof getZoom>): ReturnType<typeof getZoom> => flushSync(() => _rozieExposeRef.current.getZoom(...args)), resize: (...args: Parameters<typeof resize>): ReturnType<typeof resize> => flushSync(() => _rozieExposeRef.current.resize(...args)), queryRenderedFeatures: (...args: Parameters<typeof queryRenderedFeatures>): ReturnType<typeof queryRenderedFeatures> => flushSync(() => _rozieExposeRef.current.queryRenderedFeatures(...args)), project: (...args: Parameters<typeof project>): ReturnType<typeof project> => flushSync(() => _rozieExposeRef.current.project(...args)), unproject: (...args: Parameters<typeof unproject>): ReturnType<typeof unproject> => flushSync(() => _rozieExposeRef.current.unproject(...args)), getBounds: (...args: Parameters<typeof getBounds>): ReturnType<typeof getBounds> => flushSync(() => _rozieExposeRef.current.getBounds(...args)), zoomIn: (...args: Parameters<typeof zoomIn>): ReturnType<typeof zoomIn> => flushSync(() => _rozieExposeRef.current.zoomIn(...args)), zoomOut: (...args: Parameters<typeof zoomOut>): ReturnType<typeof zoomOut> => flushSync(() => _rozieExposeRef.current.zoomOut(...args)), panBy: (...args: Parameters<typeof panBy>): ReturnType<typeof panBy> => flushSync(() => _rozieExposeRef.current.panBy(...args)) }), []);

  return (
    <__ctx_maplibre_sources.Provider value={{
  register: (id: any, spec: any) => {
    setSourceReg(prev => ({
      ...prev,
      [id]: spec
    }));
  },
  update: (id: any, spec: any) => {
    setSourceReg(prev => ({
      ...prev,
      [id]: spec
    }));
  },
  unregister: (id: any) => {
    setSourceReg(prev => {
      const n = {
        ...prev
      };
      delete n[id];
      return n;
    });
  }
}}>
    <__ctx_maplibre_layers.Provider value={{
  register: (id: any, spec: any) => {
    setLayerReg(prev => ({
      ...prev,
      [id]: spec
    }));
  },
  update: (id: any, spec: any) => {
    setLayerReg(prev => ({
      ...prev,
      [id]: spec
    }));
  },
  unregister: (id: any) => {
    setLayerReg(prev => {
      const n = {
        ...prev
      };
      delete n[id];
      return n;
    });
  }
}}>
    <>
    <div ref={containerEl} {...attrs} className={clsx("rozie-maplibre", (attrs.className as string | undefined))} data-rozie-s-f1ee1082="" />

    {(typeof (props.children ?? props.slots?.['']) === 'function' ? ((props.children ?? props.slots?.['']) as Function)() : (props.children ?? props.slots?.['']))}






      <_RoziePortalHost store={_roziePortalStore} />
    </>
    </__ctx_maplibre_layers.Provider>
    </__ctx_maplibre_sources.Provider>
  );
});
export default MapLibre;
