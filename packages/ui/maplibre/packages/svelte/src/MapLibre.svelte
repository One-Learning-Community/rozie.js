<script module lang="ts">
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
</script>
<script lang="ts">
import { applyListeners } from '@rozie/runtime-svelte';

import type { Snippet } from 'svelte';
import { getAllContexts, mount, unmount } from 'svelte';
import PortalHost from '@rozie/runtime-svelte/PortalHost.svelte';
import PortalHostReactive from '@rozie/runtime-svelte/PortalHostReactive.svelte';
import { onMount, setContext, untrack } from 'svelte';

interface Props extends Omit<import('svelte/elements').SvelteHTMLElements['div'], 'center' | 'zoom' | 'bearing' | 'pitch' | 'mapStyle' | 'minZoom' | 'maxZoom' | 'maxBounds' | 'bounds' | 'fitBoundsOptions' | 'dragPan' | 'dragRotate' | 'scrollZoom' | 'doubleClickZoom' | 'boxZoom' | 'keyboard' | 'touchZoomRotate' | 'touchPitch' | 'markers' | 'popups' | 'sources' | 'layers' | 'interactiveLayerIds' | 'controls' | 'options' | 'children' | 'marker' | 'popup' | 'control' | 'snippets' | 'onerror' | 'onmarkerdragend' | 'onpopupclose' | 'onmapmouseenter' | 'onmapmouseleave' | 'onload' | 'onidle' | 'onmove' | 'onrotate' | 'onmapdragstart' | 'onmapdrag' | 'onmapdragend' | 'onmapclick' | 'onmapdblclick' | 'onmapcontextmenu' | 'onmapmousemove' | 'onstyledata' | 'onsourcedata' | 'onmoveend' | 'onzoomend' | 'onrotateend' | 'onpitchend'> {
  /**
   * The map center as `[lng, lat]` — **longitude first** (MapLibre's convention, not Leaflet's `[lat, lng]`). Two-way: panning the map writes the new center back through the model path (echo-guarded), and a consumer write `easeTo`s the live map. The `moveend` echo reads `getCenter()` as `[lng, lat]`.
   * @example
   * <MapLibre bind:center bind:zoom />
   */
  center?: MapLibreLngLat;
  /**
   * The zoom level. Two-way: scroll / pinch writes the new zoom back, and a consumer write `easeTo`s the camera. Echo-guarded against the wrapper's own programmatic moves.
   */
  zoom?: number;
  /**
   * The map rotation (bearing) in degrees. Two-way via the `rotateend` echo and the `easeTo` reconcile.
   */
  bearing?: number;
  /**
   * The map tilt (pitch) in degrees. Two-way via the `pitchend` echo and the `easeTo` reconcile.
   */
  pitch?: number;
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
  children?: Snippet;
  marker?: Snippet<[{ marker: MapLibreMarkerEntry; index: number }]>;
  popup?: Snippet<[{ popup: MapLibrePopupEntry; index: number }]>;
  control?: Snippet<[{ map: MapLibreMap }]>;
  snippets?: Record<string, any>;
  onerror?: (payload: MapLibreErrorPayload) => void;
  onmarkerdragend?: (payload: MapLibreMarkerDragendPayload) => void;
  onpopupclose?: (payload: MapLibrePopupClosePayload) => void;
  onmapmouseenter?: (payload: MapLibrePointerPayload) => void;
  onmapmouseleave?: (payload: MapLibrePointerPayload) => void;
  onload?: (payload: MapEventType['load']) => void;
  onidle?: (payload: MapEventType['idle']) => void;
  onmove?: (payload: MapEventType['move']) => void;
  onrotate?: (payload: MapEventType['rotate']) => void;
  onmapdragstart?: (payload: MapEventType['dragstart']) => void;
  onmapdrag?: (payload: MapEventType['drag']) => void;
  onmapdragend?: (payload: MapEventType['dragend']) => void;
  onmapclick?: (payload: MapLibrePointerPayload) => void;
  onmapdblclick?: (payload: MapLibrePointerPayload) => void;
  onmapcontextmenu?: (payload: MapLibrePointerPayload) => void;
  onmapmousemove?: (payload: MapLibrePointerPayload) => void;
  onstyledata?: (payload: MapEventType['styledata']) => void;
  onsourcedata?: (payload: MapEventType['sourcedata']) => void;
  onmoveend?: (payload: MapEventType['moveend']) => void;
  onzoomend?: (payload: MapEventType['zoomend']) => void;
  onrotateend?: (payload: MapEventType['rotateend']) => void;
  onpitchend?: (payload: MapEventType['pitchend']) => void;
}

let __defaultFitBoundsOptions = (() => ({}))();
let __defaultMarkers = (() => [])();
let __defaultPopups = (() => [])();
let __defaultSources = (() => [])();
let __defaultLayers = (() => [])();
let __defaultInteractiveLayerIds = (() => [])();
let __defaultControls = (() => [])();
let __defaultOptions = (() => ({}))();

let {
  center = $bindable((() => [0, 0])()),
  zoom = $bindable(1),
  bearing = $bindable(0),
  pitch = $bindable(0),
  mapStyle = undefined,
  minZoom = 0,
  maxZoom = 22,
  maxBounds = undefined,
  bounds = undefined,
  fitBoundsOptions = __defaultFitBoundsOptions,
  dragPan = true,
  dragRotate = true,
  scrollZoom = true,
  doubleClickZoom = true,
  boxZoom = true,
  keyboard = true,
  touchZoomRotate = true,
  touchPitch = true,
  markers = __defaultMarkers,
  popups = __defaultPopups,
  sources = __defaultSources,
  layers = __defaultLayers,
  interactiveLayerIds = __defaultInteractiveLayerIds,
  controls = __defaultControls,
  options = __defaultOptions,
  children: __childrenProp,
  marker: __markerProp,
  popup: __popupProp,
  control: __controlProp,
  snippets,
  onerror,
  onmarkerdragend,
  onpopupclose,
  onmapmouseenter,
  onmapmouseleave,
  onload,
  onidle,
  onmove,
  onrotate,
  onmapdragstart,
  onmapdrag,
  onmapdragend,
  onmapclick,
  onmapdblclick,
  onmapcontextmenu,
  onmapmousemove,
  onstyledata,
  onsourcedata,
  onmoveend,
  onzoomend,
  onrotateend,
  onpitchend,
  ...__rozieAttrs
}: Props = $props();

const children = $derived(__childrenProp ?? snippets?.children);
const marker = $derived(__markerProp ?? snippets?.marker);
const popup = $derived(__popupProp ?? snippets?.popup);
const control = $derived(__controlProp ?? snippets?.control);

let sourceReg: Record<string, any> = $state({});
let layerReg: Record<string, any> = $state({});

let containerEl = $state<HTMLElement | undefined>(undefined);

interface ReactivePortalHandle {
  update(scope: unknown): void;
  dispose(): void;
}
// Portal context: every context visible to the wrapper, passed to each mount().
const __roziePortalContexts = getAllContexts();
const portalInstances = new Set<Record<string, unknown>>();
const portals = {
  marker: (container: HTMLElement, scope: { marker: MapLibreMarkerEntry; index: number }): ReactivePortalHandle => {
    if (!marker) return { update() {}, dispose() {} };
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-marker', 'f1ee1082');
    const inst = mount(PortalHostReactive, {
      target: container,
      props: { snippet: marker, initialScope: scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return {
      update: (s: unknown): void => {
        (inst as unknown as { update(s: unknown): void }).update(s);
      },
      dispose: (): void => {
        unmount(inst as Parameters<typeof unmount>[0]);
        portalInstances.delete(inst as Record<string, unknown>);
      },
    };
  },
  popup: (container: HTMLElement, scope: { popup: MapLibrePopupEntry; index: number }): ReactivePortalHandle => {
    if (!popup) return { update() {}, dispose() {} };
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-popup', 'f1ee1082');
    const inst = mount(PortalHostReactive, {
      target: container,
      props: { snippet: popup, initialScope: scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return {
      update: (s: unknown): void => {
        (inst as unknown as { update(s: unknown): void }).update(s);
      },
      dispose: (): void => {
        unmount(inst as Parameters<typeof unmount>[0]);
        portalInstances.delete(inst as Record<string, unknown>);
      },
    };
  },
  control: (container: HTMLElement, scope: { map: MapLibreMap }): (() => void) => {
    if (!control) return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-control', 'f1ee1082');
    const inst = mount(PortalHost, {
      target: container,
      props: { snippet: control, scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return () => {
      unmount(inst);
      portalInstances.delete(inst as Record<string, unknown>);
    };
  },
};
$effect(() => () => {
  for (const inst of portalInstances) unmount(inst as Parameters<typeof unmount>[0]);
  portalInstances.clear();
});

import maplibregl from 'maplibre-gl';
let instance: any = null;
// MapLibre's official no-token demo tiles — the zero-config `mapStyle` fallback
// (the prop default is `undefined`; see the prop note).
const DEFAULT_STYLE = 'https://demotiles.maplibre.org/style.json';
// The eventData merged onto programmatic camera ops so the camera-lifecycle echo
// handlers can ignore our own moves (the documented MapLibre echo-guard — robust
// across batched ops where Leaflet's single boolean would race).
const PROGRAMMATIC = {
  rozieProgrammatic: true
};
// Live entry maps for the REACTIVE MULTI-INSTANCE portal slots — keyed by
// 'id:<entry.id>' (an entry with an id) or 'idx:<index>' (an id-less entry), so an
// id-less entry at index 1 can never collide with an entry whose id is 1. Each
// value: { engine, handle, el, data, index, ... }. COMPONENT-scope (not
// $onMount-local) so the $onMount-returned teardown — which the Solid emitter
// hoists into a sibling onCleanup() OUTSIDE the mount IIFE — keeps them in scope.
const markerEntries = new Map();
const popupEntries = new Map();
// ─── style readiness (F1) ────────────────────────────────────────────────────
// `map.isStyleLoaded()` is NOT a safe gate for addSource/addLayer/setData: in
// maplibre-gl 5 it is false while ANY tile manager is loading, but those calls only
// need the style object itself to be loaded. So the wrapper tracks readiness from the
// style's own lifecycle instead: `styledataloading` (a brand-new Style object started
// loading — constructor / full rebuild) clears the flag, `style.load` (a load finished,
// or a diff setStyle applied its operations) sets it and re-runs the reconcile. Both
// listeners are persistent and registered right after construction; teardown resets
// the flag so a Lit reconnect / React StrictMode remount starts clean.
let styleReady = false;
// last-applied keys (null-lets → `any`) so a prop that merely got a fresh identity
// (an inline literal re-created every React render) does not re-run the engine call.
let lastStyleKey: any = null;
let lastControlsKey: any = null;
let lastMaxBoundsKey: any = null;
// true only for the synchronous window around `instance.stop()` — the echo handlers
// skip those interrupted-animation `*end` events (the flag is set and cleared in the
// same tick, never read asynchronously).
let suppressEcho = false;
// per-id last-applied records for the source/layer reconcile. Values are plain
// objects; `new Map()` is `Map<any, any>` so no shape typing is needed.
const sourceRecords = new Map();
const layerRecords = new Map();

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
// standard-control instances (so a controls-prop change can remove + re-add) and
// the mount-once custom-control portal dispose. controlInstances is a null-let
// (→ typeNeutralize `any`) initialized to [] in $onMount: a bare `let x = []`
// infers `never[]` under the strict framework-typecheck harness and rejects the
// `any` control instances pushed into it.
let controlInstances: any = null;
let controlDispose: any = null;
let customControl: any = null;
// layer-scoped feature listeners, registered per interactiveLayerId so they can
// be unregistered on change. id → { enter, leave }.
const featureListeners = new Map();
// previously-applied source/layer ids (null-lets → `any`, [] in $onMount; same
// never[] reason as controlInstances) so a sources/layers prop change can remove
// the dropped ones.
let appliedLayerIds: any = null;
let appliedSourceIds: any = null;
// ─── pure helpers (no sigils → safe at top level) ───────────────────────────
const sameCenter = (a: any, b: any) => Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1];
// JSON-based stable key. `null` means "could not serialize" and is treated as
// CHANGED by sameKey (so an unserializable value is simply re-applied, never skipped).
const keyOf = (v: any) => {
  if (v === undefined) return 'undefined';
  try {
    return JSON.stringify(v);
  } catch (e: any) {
    return null;
  }
};
const sameKey = (a: any, b: any) => a !== null && b !== null && a === b;
// a source entry is `{ id, spec }` (the registry / config-array shape) or a bare
// SourceSpecification carrying an `id`.
const specOf = (s: any) => s && Object.prototype.hasOwnProperty.call(s, 'spec') ? s.spec : s;
// the part of a source spec whose change requires a remove + re-add. For a GeoJSON
// source the `data` is excluded (it goes through setData, compared by reference).
const specKey = (spec: any) => {
  let rest: any = null;
  rest = {
    ...spec
  };
  if (spec.type === 'geojson') delete rest.data;
  return keyOf(rest);
};
// { propName: keyOf(value) } for a paint / layout object.
const keysOf = (obj: any) => {
  let out: any = null;
  out = {};
  if (obj) for (const k in obj) out[k] = keyOf(obj[k]);
  return out;
};
// A CLEAN LayerSpecification from a registry / config-array entry: every key except
// `beforeId` (the addLayer 2nd argument, not a spec key), the camelCase `sourceLayer`
// (the <Layer> prop spelling) mapped onto the standard `'source-layer'` key unless that
// key is already set, undefined / null keys dropped (MapLibre v5 rejects an undefined
// `layout`), and `source` dropped for a background layer (v5 rejects ANY source key
// on one). null-let → `any` so the dynamic key writes type-check on the strict leaves.
const buildClean = (l: any) => {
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
const structKeyOf = (clean: any) => keyOf({
  t: clean.type,
  s: clean.source,
  sl: clean['source-layer'],
  m: clean.metadata
});
// the last-applied record for a layer just added to the engine; `before` is the beforeId
// it was actually placed with (null = on top / auto position).
const layerRecordOf = (clean: any, struct: any, before: any) => ({
  struct,
  paint: keysOf(clean.paint),
  layout: keysOf(clean.layout),
  filter: keyOf(clean.filter),
  zoom: keyOf([clean.minzoom, clean.maxzoom]),
  beforeUsed: before !== undefined ? before : null
});
// structured pointer-event payload — stable across targets, avoids handing the
// raw engine event (with its circular `target: Map`) to consumers.
const payload = (e: any) => ({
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
const reportError = (err: any, key: any, id: any) => onerror?.({
  type: 'error',
  error: err,
  [key]: id
});
// MAP-LEVEL pointer payload: `features` is filled by hit-testing the interactive
// layers under the pointer (the documented contract of `interactiveLayerIds`). The
// layer-scoped mapMouseenter / mapMouseleave keep the engine's own `e.features`.
const mapPayload = (e: any) => {
  let features = [];
  if (instance && e && e.point) {
    const ids = (Array.isArray(interactiveLayerIds) ? interactiveLayerIds : []).filter((id: any) => id && instance.getLayer(id));
    if (ids.length > 0) {
      try {
        features = instance.queryRenderedFeatures(e.point, {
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
};
const buildControl = (spec: any) => {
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
const applyControls = (force: any) => {
  if (!instance) return;
  const list = Array.isArray(controls) ? controls : [];
  const key = keyOf(list);
  if (!force && sameKey(key, lastControlsKey)) return;
  lastControlsKey = key;
  for (const c of controlInstances as any) instance.removeControl(c);
  controlInstances = [];
  const wantsAttribution = list.some((s: any) => s && (s === 'attribution' || s.type === 'attribution'));
  const attributionOpt = options ? options.attributionControl : undefined;
  if (!wantsAttribution && attributionOpt !== false) {
    const dflt = new maplibregl.AttributionControl(attributionOpt && typeof attributionOpt === 'object' ? $state.snapshot(attributionOpt) : undefined);
    instance.addControl(dflt);
    controlInstances.push(dflt);
  }
  for (const spec of list as any) {
    if (!spec) continue;
    const ctrl = buildControl(spec);
    if (!ctrl) continue;
    const position = typeof spec === 'object' && spec.position || undefined;
    instance.addControl(ctrl, position);
    controlInstances.push(ctrl);
  }
};
// Interaction-toggle reconcile — each toggle maps to a runtime handler object.
const applyInteractionToggles = () => {
  if (!instance) return;
  const set = (name: any, on: any) => {
    const handler = instance[name];
    if (handler) on ? handler.enable() : handler.disable();
  };
  set('dragPan', dragPan);
  set('dragRotate', dragRotate);
  set('scrollZoom', scrollZoom);
  set('doubleClickZoom', doubleClickZoom);
  set('boxZoom', boxZoom);
  set('keyboard', keyboard);
  set('touchZoomRotate', touchZoomRotate);
  set('touchPitch', touchPitch);
};
// remove every style layer that reads from `sourceId` (a source cannot be removed or
// re-added while a layer still uses it).
const removeLayersOf = (sourceId: any) => {
  for (const lid of instance.getLayersOrder() as any) {
    const lyr = instance.getLayer(lid);
    if (lyr && lyr.source === sourceId) {
      instance.removeLayer(lid);
      layerRecords.delete(lid);
    }
  }
};
// diff a paint / layout object against the last-applied key map: set changed keys,
// reset removed keys (value undefined), and return the new key map. A missing record
// (adopting an engine-owned layer) diffs against `{}` so every key is applied once.
const reconcileProps = (id: any, next: any, prev: any, setOne: any) => {
  let keys: any = null;
  keys = {};
  const want = next || {};
  for (const k in want) {
    const kk = keyOf(want[k]);
    keys[k] = kk;
    if (!sameKey(prev[k], kk)) setOne(id, k, $state.snapshot(want[k]));
  }
  for (const k in prev) {
    if (!(k in want)) setOne(id, k, undefined);
  }
  return keys;
};
const setPaintOne = (id: any, k: any, v: any) => instance.setPaintProperty(id, k, v);
// `visibility` has no undefined default — a removed one goes back to 'visible'.
const setLayoutOne = (id: any, k: any, v: any) => instance.setLayoutProperty(id, k, v === undefined && k === 'visibility' ? 'visible' : v);
// Style-ready-gated source/layer reconcile. Order matters: drop removed layers
// FIRST, then add/update sources, then add/update layers, then settle draw order,
// then drop removed sources (after their layers are gone).
const applyLayers = () => {
  if (!instance || !styleReady) return;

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
  const mergedSources = mergeById(sources, sourceReg);
  const mergedLayers = mergeById(layers, layerReg);
  const wantLayerIds = mergedLayers.map((l: any) => l && l.id).filter(Boolean);
  const wantSourceIds = mergedSources.map((s: any) => s && s.id).filter(Boolean);

  // 1. drop removed layers
  for (const id of appliedLayerIds as any) {
    if (wantLayerIds.includes(id)) continue;
    try {
      if (instance.getLayer(id)) instance.removeLayer(id);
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
    const existing = instance.getSource(s.id);
    try {
      if (existing && rec && !sameKey(rec.key, key)) {
        // a non-GeoJSON spec change (or a changed GeoJSON option such as `cluster`)
        // re-adds the source, dependent layers first; step 3 re-adds those layers.
        removeLayersOf(s.id);
        instance.removeSource(s.id);
        sourceRecords.delete(s.id);
        instance.addSource(s.id, $state.snapshot(spec));
        sourceRecords.set(s.id, {
          key,
          data: spec.data
        });
      } else if (!existing) {
        instance.addSource(s.id, $state.snapshot(spec));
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
        existing.setData($state.snapshot(spec.data));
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
    if (needsSource && (l.source == null || !instance.getSource(l.source))) continue;
    try {
      const clean = buildClean(l);
      const struct = structKeyOf(clean);
      const rec = layerRecords.get(l.id);
      // `beforeId` only when that layer exists (else on top; the order pass below
      // moves it once the target lands).
      const explicitBefore = l.beforeId != null && instance.getLayer(l.beforeId) ? l.beforeId : undefined;
      if (!instance.getLayer(l.id)) {
        instance.addLayer($state.snapshot(clean), explicitBefore);
        if (instance.getLayer(l.id)) {
          layerRecords.set(l.id, layerRecordOf(clean, struct, explicitBefore));
        }
      } else if (rec && !sameKey(rec.struct, struct)) {
        // type / source / source-layer / metadata cannot be changed in place: re-add at
        // the SAME position (the next layer in the draw order, unless beforeId is set).
        const order = instance.getLayersOrder();
        const at = order.indexOf(l.id);
        const before = explicitBefore !== undefined ? explicitBefore : at >= 0 ? order[at + 1] : undefined;
        instance.removeLayer(l.id);
        layerRecords.delete(l.id);
        instance.addLayer($state.snapshot(clean), before);
        if (instance.getLayer(l.id)) {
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
          instance.setFilter(l.id, clean.filter != null ? $state.snapshot(clean.filter) : null);
        }
        const zoomKey = keyOf([clean.minzoom, clean.maxzoom]);
        if (!sameKey(prev.zoom, zoomKey)) {
          instance.setLayerZoomRange(l.id, clean.minzoom != null ? clean.minzoom : 0, clean.maxzoom != null ? clean.maxzoom : 24);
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
    if (!rec || !instance.getLayer(l.id)) continue;
    const want = l.beforeId != null ? l.beforeId : null;
    if (want === rec.beforeUsed) continue;
    try {
      if (want === null) {
        instance.moveLayer(l.id);
        rec.beforeUsed = null;
      } else if (instance.getLayer(want)) {
        instance.moveLayer(l.id, want);
        rec.beforeUsed = want;
      }
    } catch (e: any) {
      reportError(e, 'layerId', l.id);
    }
  }

  // 4. drop removed sources — any layer still reading from one goes first.
  for (const id of appliedSourceIds as any) {
    if (wantSourceIds.includes(id)) continue;
    try {
      removeLayersOf(id);
      if (instance.getSource(id)) instance.removeSource(id);
    } catch (e: any) {
      reportError(e, 'sourceId', id);
    }
    sourceRecords.delete(id);
  }

  // provenance = the wanted ids that are actually present; records for anything that
  // is no longer in the engine are dropped (a style swap wipes user sources/layers).
  appliedLayerIds = wantLayerIds.filter((id: any) => !!instance.getLayer(id));
  appliedSourceIds = wantSourceIds.filter((id: any) => !!instance.getSource(id));
  for (const [id] of layerRecords as any) {
    if (!instance.getLayer(id)) layerRecords.delete(id);
  }
  for (const [id] of sourceRecords as any) {
    if (!instance.getSource(id)) sourceRecords.delete(id);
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
const buildMarker = (rec: any) => {
  const m = rec.data;
  const engine = new maplibregl.Marker({
    element: rec.el,
    anchor: m.anchor,
    offset: m.offset,
    draggable: m.draggable
  }).setLngLat([m.lng, m.lat]).addTo(instance);
  engine.on('dragend', () => {
    const ll = engine.getLngLat();
    onmarkerdragend?.({
      id: rec.data.id,
      index: rec.index,
      lngLat: {
        lng: ll.lng,
        lat: ll.lat
      }
    });
  });
  return engine;
};
const reconcileMarkers = (list: any) => {
  if (!instance) return;
  if (!marker) return;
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
};
// ─── REACTIVE MULTI-INSTANCE popup portal slot ────────────────────────────
// The engine `close` event (the X button, closeOnClick) emits `popupClose`; the entry
// STAYS in the map, so re-supplying the popups array reopens it (controlled usage:
// remove the entry from the array on popupClose to keep it closed). The wrapper's own
// removals unbind `close` first (dropPopup) so they never emit.
const buildPopup = (rec: any) => {
  const p = rec.data;
  const engine = new maplibregl.Popup({
    closeButton: p.closeButton !== undefined ? p.closeButton : true,
    closeOnClick: p.closeOnClick !== undefined ? p.closeOnClick : false,
    anchor: p.anchor,
    offset: p.offset
  }).setLngLat([p.lng, p.lat]).setDOMContent(rec.el).addTo(instance);
  rec.onClose = () => onpopupclose?.({
    id: rec.data.id,
    index: rec.index
  });
  engine.on('close', rec.onClose);
  return engine;
};
const dropPopup = (rec: any) => {
  rec.engine.off('close', rec.onClose);
  rec.engine.remove();
};
const popupShapeKey = (p: any) => keyOf([p.anchor, p.closeButton, p.closeOnClick]);
const reconcilePopups = (list: any) => {
  if (!instance) return;
  if (!popup) return;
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
        if (!entry.engine.isOpen()) entry.engine.addTo(instance);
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
};
// ─── layer-scoped feature mouseenter/mouseleave (needs a layer id) ────────
const reconcileInteractive = (ids: any) => {
  if (!instance) return;
  const want = (Array.isArray(ids) ? ids : []).filter(Boolean);
  for (const [id, l] of featureListeners as any) {
    if (!want.includes(id)) {
      instance.off('mouseenter', id, l.enter);
      instance.off('mouseleave', id, l.leave);
      featureListeners.delete(id);
    }
  }
  for (const id of want as any) {
    if (featureListeners.has(id)) continue;
    const enter = (e: any) => onmapmouseenter?.(payload(e));
    const leave = (e: any) => onmapmouseleave?.(payload(e));
    instance.on('mouseenter', id, enter);
    instance.on('mouseleave', id, leave);
    featureListeners.set(id, {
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
const haltMotion = () => {
  if (!instance || !instance.isMoving()) return;
  suppressEcho = true;
  try {
    instance.stop();
  } finally {
    suppressEcho = false;
  }
};
export function getMap(): MapLibreMap | null;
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
export function getMap() {
  return instance;
}
export function flyTo(options: FlyToOptions): void;
export function flyTo(opts: any) {
  if (instance) instance.flyTo(opts);
}
export function easeTo(options: EaseToOptions): void;
export function easeTo(opts: any) {
  if (instance) instance.easeTo(opts);
}
export function jumpTo(options: JumpToOptions): void;
export function jumpTo(opts: any) {
  if (instance) instance.jumpTo(opts);
}
export function fitBounds(bounds: LngLatBoundsLike, options?: FitBoundsOptions): void;
export function fitBounds(bounds: any, opts: any) {
  if (instance) instance.fitBounds(bounds, opts);
}
export function getCenter(): MapLibreLngLat | null;
// LngLat#toArray() is exactly `[lng, lat]` (and, `instance` being an untyped null-let, is not
// inferred as `number[]` — which would conflict with the `MapLibreLngLat` signature).
export function getCenter() {
  if (!instance) return null;
  const c = instance.getCenter();
  return c.toArray();
}
export function getZoom(): number | null;
export function getZoom() {
  return instance ? instance.getZoom() : null;
}
export function resize(): void;
export function resize() {
  if (instance) instance.resize();
}
export function queryRenderedFeatures(geometryOrOptions?: PointLike | [PointLike, PointLike] | QueryRenderedFeaturesOptions, options?: QueryRenderedFeaturesOptions): MapGeoJSONFeature[];
export function queryRenderedFeatures(geometry: any, options: any) {
  return instance ? instance.queryRenderedFeatures(geometry, options) : [];
}
export function project(lngLat: LngLatLike): Point | null;
export function project(lngLat: any) {
  return instance ? instance.project(lngLat) : null;
}
export function unproject(point: PointLike): LngLat | null;
export function unproject(point: any) {
  return instance ? instance.unproject(point) : null;
}
export function getBounds(): LngLatBounds | null;
export function getBounds() {
  return instance ? instance.getBounds() : null;
}
export function zoomIn(options?: AnimationOptions): void;
export function zoomIn(opts: any) {
  if (instance) instance.zoomIn(opts);
}
export function zoomOut(options?: AnimationOptions): void;
export function zoomOut(opts: any) {
  if (instance) instance.zoomOut(opts);
}
export function panBy(offset: PointLike, options?: EaseToOptions): void;
export function panBy(offset: any, opts: any) {
  if (instance) instance.panBy(offset, opts);
}

setContext('maplibre:sources', {
  register: (id: any, spec: any) => {
    sourceReg = {
      ...sourceReg,
      [id]: spec
    };
  },
  update: (id: any, spec: any) => {
    sourceReg = {
      ...sourceReg,
      [id]: spec
    };
  },
  unregister: (id: any) => {
    const n = {
      ...sourceReg
    };
    delete n[id];
    sourceReg = n;
  }
});
setContext('maplibre:layers', {
  register: (id: any, spec: any) => {
    layerReg = {
      ...layerReg,
      [id]: spec
    };
  },
  update: (id: any, spec: any) => {
    layerReg = {
      ...layerReg,
      [id]: spec
    };
  },
  unregister: (id: any) => {
    const n = {
      ...layerReg
    };
    delete n[id];
    layerReg = n;
  }
});

let __rozieWatchInitial_0 = true;
$effect(() => { const __watchVal = (() => center)(); untrack(() => { if (__rozieWatchInitial_0) { __rozieWatchInitial_0 = false; return; } ((v: any) => {
  if (!instance || !Array.isArray(v) || v.length !== 2) return;
  const c = instance.getCenter();
  if (v[0] === c.lng && v[1] === c.lat) return;
  haltMotion();
  instance.easeTo({
    center: v,
    animate: false
  }, PROGRAMMATIC);
  const c2 = instance.getCenter();
  if (Math.abs(c2.lng - v[0]) > 1e-9 || Math.abs(c2.lat - v[1]) > 1e-9) center = [c2.lng, c2.lat];
})(__watchVal); }); });
let __rozieWatchInitial_1 = true;
$effect(() => { const __watchVal = (() => zoom)(); untrack(() => { if (__rozieWatchInitial_1) { __rozieWatchInitial_1 = false; return; } ((v: any) => {
  if (!instance || typeof v !== 'number' || v === instance.getZoom()) return;
  haltMotion();
  instance.easeTo({
    zoom: v,
    animate: false
  }, PROGRAMMATIC);
  const z = instance.getZoom();
  if (Math.abs(z - v) > 1e-9) zoom = z;
})(__watchVal); }); });
let __rozieWatchInitial_2 = true;
$effect(() => { const __watchVal = (() => bearing)(); untrack(() => { if (__rozieWatchInitial_2) { __rozieWatchInitial_2 = false; return; } ((v: any) => {
  if (!instance || typeof v !== 'number' || v === instance.getBearing()) return;
  haltMotion();
  instance.easeTo({
    bearing: v,
    animate: false
  }, PROGRAMMATIC);
  const b = instance.getBearing();
  if (Math.abs(b - v) > 1e-9) bearing = b;
})(__watchVal); }); });
let __rozieWatchInitial_3 = true;
$effect(() => { const __watchVal = (() => pitch)(); untrack(() => { if (__rozieWatchInitial_3) { __rozieWatchInitial_3 = false; return; } ((v: any) => {
  if (!instance || typeof v !== 'number' || v === instance.getPitch()) return;
  haltMotion();
  instance.easeTo({
    pitch: v,
    animate: false
  }, PROGRAMMATIC);
  const p = instance.getPitch();
  if (Math.abs(p - v) > 1e-9) pitch = p;
})(__watchVal); }); });
let __rozieWatchInitial_4 = true;
$effect(() => { const __watchVal = (() => mapStyle)(); untrack(() => { if (__rozieWatchInitial_4) { __rozieWatchInitial_4 = false; return; } ((v: any) => {
  if (!instance) return;
  const opts = $state.snapshot(options);
  const next = $state.snapshot(v) ?? (opts ? opts.style : undefined) ?? DEFAULT_STYLE;
  const key = keyOf(next);
  if (sameKey(key, lastStyleKey)) return;
  lastStyleKey = key;
  instance.setStyle(next);
})(__watchVal); }); });
let __rozieWatchInitial_5 = true;
$effect(() => { const __watchVal = (() => minZoom)(); untrack(() => { if (__rozieWatchInitial_5) { __rozieWatchInitial_5 = false; return; } ((v: any) => {
  if (instance && typeof v === 'number') instance.setMinZoom(v);
})(__watchVal); }); });
let __rozieWatchInitial_6 = true;
$effect(() => { const __watchVal = (() => maxZoom)(); untrack(() => { if (__rozieWatchInitial_6) { __rozieWatchInitial_6 = false; return; } ((v: any) => {
  if (instance && typeof v === 'number') instance.setMaxZoom(v);
})(__watchVal); }); });
let __rozieWatchInitial_7 = true;
$effect(() => { const __watchVal = (() => maxBounds)(); untrack(() => { if (__rozieWatchInitial_7) { __rozieWatchInitial_7 = false; return; } ((v: any) => {
  if (!instance) return;
  const next = $state.snapshot(v) || null;
  const key = keyOf(next);
  if (sameKey(key, lastMaxBoundsKey)) return;
  lastMaxBoundsKey = key;
  instance.setMaxBounds(next);
})(__watchVal); }); });
let __rozieWatchInitial_8 = true;
$effect(() => { const __watchVal = (() => markers)(); untrack(() => { if (__rozieWatchInitial_8) { __rozieWatchInitial_8 = false; return; } ((v: any) => reconcileMarkers(v))(__watchVal); }); });
let __rozieWatchInitial_9 = true;
$effect(() => { const __watchVal = (() => popups)(); untrack(() => { if (__rozieWatchInitial_9) { __rozieWatchInitial_9 = false; return; } ((v: any) => reconcilePopups(v))(__watchVal); }); });
let __rozieWatchInitial_10 = true;
$effect(() => { (() => sources)(); untrack(() => { if (__rozieWatchInitial_10) { __rozieWatchInitial_10 = false; return; } (() => applyLayers())(); }); });
let __rozieWatchInitial_11 = true;
$effect(() => { (() => layers)(); untrack(() => { if (__rozieWatchInitial_11) { __rozieWatchInitial_11 = false; return; } (() => applyLayers())(); }); });
let __rozieWatchInitial_12 = true;
$effect(() => { (() => sourceReg)(); untrack(() => { if (__rozieWatchInitial_12) { __rozieWatchInitial_12 = false; return; } (() => applyLayers())(); }); });
let __rozieWatchInitial_13 = true;
$effect(() => { (() => layerReg)(); untrack(() => { if (__rozieWatchInitial_13) { __rozieWatchInitial_13 = false; return; } (() => applyLayers())(); }); });
let __rozieWatchInitial_14 = true;
$effect(() => { const __watchVal = (() => interactiveLayerIds)(); untrack(() => { if (__rozieWatchInitial_14) { __rozieWatchInitial_14 = false; return; } ((v: any) => reconcileInteractive(v))(__watchVal); }); });
let __rozieWatchInitial_15 = true;
$effect(() => { (() => controls)(); untrack(() => { if (__rozieWatchInitial_15) { __rozieWatchInitial_15 = false; return; } (() => applyControls(false))(); }); });
let __rozieWatchInitial_16 = true;
$effect(() => { (() => dragPan)(); untrack(() => { if (__rozieWatchInitial_16) { __rozieWatchInitial_16 = false; return; } (() => applyInteractionToggles())(); }); });
let __rozieWatchInitial_17 = true;
$effect(() => { (() => dragRotate)(); untrack(() => { if (__rozieWatchInitial_17) { __rozieWatchInitial_17 = false; return; } (() => applyInteractionToggles())(); }); });
let __rozieWatchInitial_18 = true;
$effect(() => { (() => scrollZoom)(); untrack(() => { if (__rozieWatchInitial_18) { __rozieWatchInitial_18 = false; return; } (() => applyInteractionToggles())(); }); });
let __rozieWatchInitial_19 = true;
$effect(() => { (() => doubleClickZoom)(); untrack(() => { if (__rozieWatchInitial_19) { __rozieWatchInitial_19 = false; return; } (() => applyInteractionToggles())(); }); });
let __rozieWatchInitial_20 = true;
$effect(() => { (() => boxZoom)(); untrack(() => { if (__rozieWatchInitial_20) { __rozieWatchInitial_20 = false; return; } (() => applyInteractionToggles())(); }); });
let __rozieWatchInitial_21 = true;
$effect(() => { (() => keyboard)(); untrack(() => { if (__rozieWatchInitial_21) { __rozieWatchInitial_21 = false; return; } (() => applyInteractionToggles())(); }); });
let __rozieWatchInitial_22 = true;
$effect(() => { (() => touchZoomRotate)(); untrack(() => { if (__rozieWatchInitial_22) { __rozieWatchInitial_22 = false; return; } (() => applyInteractionToggles())(); }); });
let __rozieWatchInitial_23 = true;
$effect(() => { (() => touchPitch)(); untrack(() => { if (__rozieWatchInitial_23) { __rozieWatchInitial_23 = false; return; } (() => applyInteractionToggles())(); }); });

onMount(() => {
  const el = containerEl;

  // seed the null-let tracking arrays (declared null so typeNeutralize types them
  // `any`; the reconcile/teardown code only runs after this mount init).
  controlInstances = [];
  appliedLayerIds = [];
  appliedSourceIds = [];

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
      ...$state.snapshot(options),
      // the wrapper owns the default attribution control (see applyControls).
      attributionControl: false
    };
    if (mapStyle !== undefined) mapOptions.style = $state.snapshot(mapStyle);
    if (!sameCenter(center, [0, 0])) mapOptions.center = center;
    if (zoom !== 1) mapOptions.zoom = zoom;
    if (bearing !== 0) mapOptions.bearing = bearing;
    if (pitch !== 0) mapOptions.pitch = pitch;
    if (minZoom !== 0) mapOptions.minZoom = minZoom;
    if (maxZoom !== 22) mapOptions.maxZoom = maxZoom;
    if (maxBounds != null) mapOptions.maxBounds = $state.snapshot(maxBounds);
    if (bounds != null) mapOptions.bounds = $state.snapshot(bounds);
    if (fitBoundsOptions && Object.keys(fitBoundsOptions).length > 0) {
      mapOptions.fitBoundsOptions = $state.snapshot(fitBoundsOptions);
    }
    if (dragPan === false) mapOptions.dragPan = false;
    if (dragRotate === false) mapOptions.dragRotate = false;
    if (scrollZoom === false) mapOptions.scrollZoom = false;
    if (doubleClickZoom === false) mapOptions.doubleClickZoom = false;
    if (boxZoom === false) mapOptions.boxZoom = false;
    if (keyboard === false) mapOptions.keyboard = false;
    if (touchZoomRotate === false) mapOptions.touchZoomRotate = false;
    if (touchPitch === false) mapOptions.touchPitch = false;
    lastStyleKey = keyOf(mapOptions.style);
    lastMaxBoundsKey = keyOf(mapOptions.maxBounds || null);
    instance = new maplibregl.Map(mapOptions);
    const created = instance;

    // style readiness (F1) — registered FIRST. The constructor's initial style load is
    // asynchronous, so these catch it; a mapStyle swap that takes the synchronous diff
    // path fires its `style.load` inside setStyle(), which only a listener registered
    // BEFORE the swap (this one) can see.
    instance.on('styledataloading', () => {
      styleReady = false;
    });
    instance.on('style.load', () => {
      styleReady = true;
      applyLayers();
    });

    // ─── forward map events ─────────────────────────────────────────────────
    // NOTE: the CONTINUOUS `zoom` and `pitch` events are deliberately NOT forwarded
    // — `zoom` and `pitch` are also two-way `model: true` camera props, and a same-
    // named emit collides with the model on Vue (defineModel vs defineEmits) and
    // Angular (ModelSignal vs OutputEmitterRef). The two-way binding already conveys
    // zoom/pitch changes; consumers wanting an event get the terminal `zoomend` /
    // `pitchend` below. `move`/`rotate` have no such clash (the models are `center`
    // and `bearing`, not `move`/`rotate`), so those continuous events stay.
    instance.on('load', (e: any) => onload?.(e));
    instance.on('idle', (e: any) => onidle?.(e));
    instance.on('move', (e: any) => onmove?.(e));
    instance.on('rotate', (e: any) => onrotate?.(e));
    // The map drag-pan family carries a `map` prefix too (mapDragstart / mapDrag /
    // mapDragend): a same-named emit collides with the NATIVE HTML5 drag events
    // (dragstart / drag / dragend) that bubble out of draggable content — e.g. an
    // `<img>` inside a marker slot — which on Angular binds the component OUTPUT and the
    // native listener, and on Lit is heard by the same addEventListener. The ENGINE
    // event names passed to `instance.on` stay as MapLibre spells them.
    instance.on('dragstart', (e: any) => onmapdragstart?.(e));
    instance.on('drag', (e: any) => onmapdrag?.(e));
    instance.on('dragend', (e: any) => onmapdragend?.(e));
    // The POINTER emits carry a `map` prefix (mapClick / mapDblclick / mapContextmenu
    // / mapMousemove, plus the layer-scoped mapMouseenter / mapMouseleave above): a
    // same-named emit collides with the NATIVE DOM event that bubbles out of the
    // canvas — on Angular a host `(click)` binds the component output AND the native
    // listener, and on Lit `addEventListener('click')` hears both (the component
    // listener unwraps `.detail`, so a native click hands over the click count). Same
    // collision-class family as the zoom/pitch model note above. The ENGINE event
    // names passed to `instance.on` stay as MapLibre spells them. The four MAP-level
    // ones fill `features` by hit-testing `interactiveLayerIds` (mapPayload).
    instance.on('click', (e: any) => onmapclick?.(mapPayload(e)));
    instance.on('dblclick', (e: any) => onmapdblclick?.(mapPayload(e)));
    instance.on('contextmenu', (e: any) => onmapcontextmenu?.(mapPayload(e)));
    instance.on('mousemove', (e: any) => onmapmousemove?.(mapPayload(e)));
    instance.on('error', (e: any) => onerror?.(e));
    instance.on('styledata', (e: any) => onstyledata?.(e));
    instance.on('sourcedata', (e: any) => onsourcedata?.(e));

    // ─── camera-lifecycle + two-way echo (echo-guarded) ─────────────────────
    instance.on('moveend', (e: any) => {
      onmoveend?.(e);
      if (e.rozieProgrammatic || suppressEcho) return;
      const c = instance.getCenter();
      const next = [c.lng, c.lat];
      // literal written inline so it is contextually typed as the `[lng, lat]` tuple
      if (!sameCenter(next, center)) center = [c.lng, c.lat];
      const z = instance.getZoom();
      if (z !== zoom) zoom = z;
    });
    instance.on('zoomend', (e: any) => {
      onzoomend?.(e);
      if (e.rozieProgrammatic || suppressEcho) return;
      const z = instance.getZoom();
      if (z !== zoom) zoom = z;
    });
    instance.on('rotateend', (e: any) => {
      onrotateend?.(e);
      if (e.rozieProgrammatic || suppressEcho) return;
      const b = instance.getBearing();
      if (b !== bearing) bearing = b;
    });
    instance.on('pitchend', (e: any) => {
      onpitchend?.(e);
      if (e.rozieProgrammatic || suppressEcho) return;
      const p = instance.getPitch();
      if (p !== pitch) pitch = p;
    });

    // Camera write-back (F10): construction can leave the live camera somewhere the
    // models do not say — `bounds` fits it (the fit's moveend fires inside the
    // constructor, before any listener exists), `options` may carry camera keys, and
    // the engine clamps against minZoom/maxZoom/maxBounds. Write the live values back
    // ONCE, deferred a microtask so the model write stays out of the mount lifecycle
    // (Angular NG0100, Lit change-in-update, React setState-in-effect), and only while
    // this is still the live instance (React StrictMode / Lit reconnect replace it).
    Promise.resolve().then(() => {
      if (instance !== created) return;
      const c = created.getCenter();
      if (Math.abs(c.lng - center[0]) > 1e-9 || Math.abs(c.lat - center[1]) > 1e-9) {
        center = [c.lng, c.lat];
      }
      const z = created.getZoom();
      if (Math.abs(z - zoom) > 1e-9) zoom = z;
      const b = created.getBearing();
      if (Math.abs(b - bearing) > 1e-9) bearing = b;
      const p = created.getPitch();
      if (Math.abs(p - pitch) > 1e-9) pitch = p;
    });

    // ─── mount-once custom CONTROL portal slot ──────────────────────────────
    if (control) {
      const host = document.createElement('div');
      host.className = 'maplibregl-ctrl rozie-maplibre-control';
      customControl = {
        onAdd() {
          return host;
        },
        onRemove() {
          if (host.parentNode) host.parentNode.removeChild(host);
        }
      };
      instance.addControl(customControl, 'top-right');
      controlDispose = portals.control(host, {
        map: instance
      });
    }

    // standard controls don't need style load. Interaction toggles are NOT re-applied
    // here: construction already applied them, and re-applying the PROP values would
    // re-enable a handler that `options` disabled.
    applyControls(true);

    // markers/popups/interactive are DOM/event overlays — no style-load gate.
    reconcileMarkers(markers);
    reconcilePopups(popups);
    reconcileInteractive(interactiveLayerIds);

    // sources/layers apply from the `style.load` listener above (styleReady gate).
  }
  return () => {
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
    if (controlDispose) controlDispose();
    controlDispose = null;
    customControl = null;
    controlInstances = [];
    appliedLayerIds = [];
    appliedSourceIds = [];
    sourceRecords.clear();
    layerRecords.clear();
    styleReady = false;
    lastStyleKey = null;
    lastControlsKey = null;
    lastMaxBoundsKey = null;
    suppressEcho = false;
    if (instance) instance.remove();
    // the docs promise getMap() returns null after destroy; Lit re-runs the mount on
    // a reconnect with the SAME element, so nothing may leak from the old instance.
    instance = null;
  };
});
</script>

<div bind:this={containerEl} {...__rozieAttrs} class={["rozie-maplibre", (__rozieAttrs)?.class]} use:applyListeners={__rozieAttrs} data-rozie-s-f1ee1082></div>{@render children?.()}

<style>
:global {
  .rozie-maplibre[data-rozie-s-f1ee1082] {
    width: 100%;
    height: 100%;
    min-height: 300px;
    position: relative;
    overflow: hidden;
    border-radius: 6px;
  }
}

:global {
  .rozie-maplibre .rozie-maplibre-marker {
      cursor: pointer;
    }
  .rozie-maplibre .rozie-maplibre-control {
      display: flex;
      flex-direction: column;
    }
}
</style>
