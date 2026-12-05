import type { ReactNode } from 'react';
import type { ForwardRefExoticComponent, RefAttributes } from 'react';
import type * as React from 'react';

export interface MapLibreProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'center' | 'defaultCenter' | 'onCenterChange' | 'zoom' | 'defaultZoom' | 'onZoomChange' | 'bearing' | 'defaultBearing' | 'onBearingChange' | 'pitch' | 'defaultPitch' | 'onPitchChange' | 'mapStyle' | 'minZoom' | 'maxZoom' | 'maxBounds' | 'bounds' | 'fitBoundsOptions' | 'dragPan' | 'dragRotate' | 'scrollZoom' | 'doubleClickZoom' | 'boxZoom' | 'keyboard' | 'touchZoomRotate' | 'touchPitch' | 'markers' | 'popups' | 'sources' | 'layers' | 'interactiveLayerIds' | 'controls' | 'options' | 'onError' | 'onMarkerDragend' | 'onPopupClose' | 'onMapMouseenter' | 'onMapMouseleave' | 'onLoad' | 'onIdle' | 'onMove' | 'onRotate' | 'onMapDragstart' | 'onMapDrag' | 'onMapDragend' | 'onMapClick' | 'onMapDblclick' | 'onMapContextmenu' | 'onMapMousemove' | 'onStyledata' | 'onSourcedata' | 'onMoveend' | 'onZoomend' | 'onRotateend' | 'onPitchend' | 'children' | 'renderMarker' | 'renderPopup' | 'renderControl' | 'slots' | 'dangerouslySetInnerHTML'> {
  /**
   * The map center as `[lng, lat]` — **longitude first** (MapLibre's convention, not Leaflet's `[lat, lng]`). Two-way: panning the map writes the new center back through the model path (echo-guarded), and a consumer write `easeTo`s the live map. The `moveend` echo reads `getCenter()` as `[lng, lat]`.
   * @example
   * <MapLibre center={center} onCenterChange={setCenter} zoom={zoom} onZoomChange={setZoom} />
   */
  center?: any[];
  defaultCenter?: any[];
  onCenterChange?: (next: any[]) => void;
  /**
   * The zoom level. Two-way: scroll / pinch writes the new zoom back, and a consumer write `easeTo`s the camera. Echo-guarded against the wrapper's own programmatic moves.
   */
  zoom?: number;
  defaultZoom?: number;
  onZoomChange?: (next: number) => void;
  /**
   * The map rotation (bearing) in degrees. Two-way via the `rotateend` echo and the `easeTo` reconcile.
   */
  bearing?: number;
  defaultBearing?: number;
  onBearingChange?: (next: number) => void;
  /**
   * The map tilt (pitch) in degrees. Two-way via the `pitchend` echo and the `easeTo` reconcile.
   */
  pitch?: number;
  defaultPitch?: number;
  onPitchChange?: (next: number) => void;
  /**
   * The map style — a `StyleSpecification` object **or** a style-URL string. Named `mapStyle` (not `style`) because `style` is a reserved attribute across the targets — `react-map-gl` and `vue-maplibre-gl` use the same name for the same reason. Defaults to MapLibre's official no-token demo tiles, so the component "just works" with zero config. Changing it calls `setStyle` (skipped when the new value has the same content) and your `sources` / `layers` are re-applied on the style's `style.load`, so they survive the swap.
   */
  mapStyle?: unknown;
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
  maxBounds?: unknown;
  /**
   * **Construction-only** initial fit — a `LngLatBoundsLike` the map fits to on mount (overrides `center` / `zoom` when set). Pair with `fitBoundsOptions`. The fitted camera is written back into the bound `center` / `zoom` models right after mount.
   */
  bounds?: unknown;
  /**
   * **Construction-only** options for the initial `bounds` fit (padding, max-zoom, etc.).
   */
  fitBoundsOptions?: Record<string, any>;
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
  markers?: any[];
  /**
   * The popup data that drives the reactive multi-instance `popup` slot — one entry per popup (`{ lng, lat, id?, anchor?, offset?, closeButton?, closeOnClick?, ... }`). One portal handle mounts per entry. Controlled semantics: closing a popup (its X button, or `closeOnClick`) emits `popupClose` with `{ id, index }` and leaves the entry in place, closed — remove the entry from the array to keep it closed; re-supplying the array reopens a closed entry. Replace the array rather than mutating it in place (Vue / Svelte watch it shallowly). Only meaningful when the `popup` slot is filled.
   */
  popups?: any[];
  /**
   * Declarative GeoJSON / vector / raster sources — `[{ id, spec }]` (or a bare `SourceSpecification` carrying an `id`). Reconciled into the live style once it has loaded (`style.load`): a new id is added; a GeoJSON source gets `setData` only when its `data` **reference** changes; any other spec change (a vector `tiles` / `maxzoom`, a GeoJSON `cluster` option, ...) removes the source and its dependent layers and re-adds them; a removed id is removed (its layers first). A source with no `spec` / no `type` yet is skipped; a malformed one surfaces through `error` and never aborts the rest. Replace the array (or the `data` object) rather than mutating it in place — Vue / Svelte watch it shallowly. The config-array authoring shape for sources; declarative `<Source>` / `<Layer>` children are the alternative shape (both feed the same registry).
   */
  sources?: any[];
  /**
   * Declarative layers — `LayerSpecification[]` (each with an `id`; the standard `'source-layer'`, `filter`, `minzoom`, `maxzoom` and `metadata` keys are honored, and `beforeId` controls draw order). Reconciled into the live style once it has loaded: a new layer is added; an existing one gets its changed `paint` / `layout` keys set (removed keys reset), `setFilter`, `setLayerZoomRange` and `moveLayer` as needed; a `type` / `source` / `source-layer` / `metadata` change removes and re-adds it at the same position; a removed layer is removed. Replace the array rather than mutating it in place — Vue / Svelte watch it shallowly.
   */
  layers?: any[];
  /**
   * Layer ids that are interactive: their feature `mouseenter` / `mouseleave` fire the `mapMouseenter` / `mapMouseleave` events (populating `e.features`), and the four map-level pointer events (`mapClick` / `mapDblclick` / `mapContextmenu` / `mapMousemove`) fill their `features` payload by hit-testing exactly these layers under the pointer (`[]` when none are set or none exist yet). Registered / unregistered per id on change.
   */
  interactiveLayerIds?: any[];
  /**
   * Standard map controls — strings (`'navigation'` / `'geolocate'` / `'scale'` / `'fullscreen'` / `'attribution'`) or `{ type, position?, options? }` objects. The wrapper adds the default attribution control itself, so listing `'attribution'` **replaces** it (one control, not two; `options.attributionControl: false` removes the default). Reconciled (remove-all + re-add) only when the controls deeply change — an inline literal re-created on every render is a no-op.
   */
  controls?: any[];
  /**
   * The raw `MapOptions` passthrough — **construction-only**, spread into the `Map` constructor. A curated prop that differs from its declared default wins over the same `options` key; a curated prop left at its default does not (so `options: { dragRotate: false }` stays disabled). The MapLibre analog of an options bag for anything the curated surface doesn't special-case.
   */
  options?: Record<string, any>;
  onError?: (...args: any[]) => void;
  onMarkerDragend?: (...args: any[]) => void;
  onPopupClose?: (...args: any[]) => void;
  onMapMouseenter?: (...args: any[]) => void;
  onMapMouseleave?: (...args: any[]) => void;
  onLoad?: (...args: any[]) => void;
  onIdle?: (...args: any[]) => void;
  onMove?: (...args: any[]) => void;
  onRotate?: (...args: any[]) => void;
  onMapDragstart?: (...args: any[]) => void;
  onMapDrag?: (...args: any[]) => void;
  onMapDragend?: (...args: any[]) => void;
  onMapClick?: (...args: any[]) => void;
  onMapDblclick?: (...args: any[]) => void;
  onMapContextmenu?: (...args: any[]) => void;
  onMapMousemove?: (...args: any[]) => void;
  onStyledata?: (...args: any[]) => void;
  onSourcedata?: (...args: any[]) => void;
  onMoveend?: (...args: any[]) => void;
  onZoomend?: (...args: any[]) => void;
  onRotateend?: (...args: any[]) => void;
  onPitchend?: (...args: any[]) => void;
  children?: ReactNode;
  renderMarker?: (params: { marker: unknown; index: unknown }) => ReactNode;
  renderPopup?: (params: { popup: unknown; index: unknown }) => ReactNode;
  renderControl?: (params: { map: unknown }) => ReactNode;
  slots?: Record<string, () => ReactNode>;
}

export interface MapLibreHandle {
  getMap: (...args: any[]) => any;
  flyTo: (...args: any[]) => any;
  easeTo: (...args: any[]) => any;
  jumpTo: (...args: any[]) => any;
  fitBounds: (...args: any[]) => any;
  getCenter: (...args: any[]) => any;
  getZoom: (...args: any[]) => any;
  resize: (...args: any[]) => any;
  queryRenderedFeatures: (...args: any[]) => any;
  project: (...args: any[]) => any;
  unproject: (...args: any[]) => any;
  getBounds: (...args: any[]) => any;
  zoomIn: (...args: any[]) => any;
  zoomOut: (...args: any[]) => any;
  panBy: (...args: any[]) => any;
}

declare const MapLibre: React.ForwardRefExoticComponent<MapLibreProps & React.RefAttributes<MapLibreHandle>>;
export default MapLibre;
