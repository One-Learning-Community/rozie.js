import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { clsx, rozieContext, useControllableState } from '@rozie/runtime-react';
import './MapLibre.css';
import './MapLibre.global.css';
import maplibregl from 'maplibre-gl';

interface MarkerCtx { marker: any; index: any; }

interface PopupCtx { popup: any; index: any; }

interface ControlCtx { map: any; }

interface MapLibreProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'center' | 'defaultCenter' | 'onCenterChange' | 'zoom' | 'defaultZoom' | 'onZoomChange' | 'bearing' | 'defaultBearing' | 'onBearingChange' | 'pitch' | 'defaultPitch' | 'onPitchChange' | 'mapStyle' | 'minZoom' | 'maxZoom' | 'maxBounds' | 'bounds' | 'fitBoundsOptions' | 'dragPan' | 'dragRotate' | 'scrollZoom' | 'doubleClickZoom' | 'boxZoom' | 'keyboard' | 'touchZoomRotate' | 'touchPitch' | 'markers' | 'popups' | 'sources' | 'layers' | 'interactiveLayerIds' | 'controls' | 'options' | 'onMapMouseenter' | 'onMapMouseleave' | 'onLoad' | 'onIdle' | 'onMove' | 'onRotate' | 'onDragstart' | 'onDrag' | 'onDragend' | 'onMapClick' | 'onMapDblclick' | 'onMapContextmenu' | 'onMapMousemove' | 'onError' | 'onStyledata' | 'onSourcedata' | 'onMoveend' | 'onZoomend' | 'onRotateend' | 'onPitchend' | 'children' | 'renderMarker' | 'renderPopup' | 'renderControl' | 'slots' | 'dangerouslySetInnerHTML'> {
  /**
   * The map center as `[lng, lat]` — **longitude first** (MapLibre's convention, not Leaflet's `[lat, lng]`). Two-way: panning the map writes the new center back through the model path (echo-guarded), and a consumer write `easeTo`s the live map. The `moveend` echo reads `getCenter()` as `[lng, lat]`.
   * @example
   * <MapLibre center={center} onCenterChange={setCenter} zoom={zoom} onZoomChange={setZoom} />
   */
  center?: any[];
  defaultCenter?: any[];
  onCenterChange?: (center: any[]) => void;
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
   * The map style — a `StyleSpecification` object **or** a style-URL string. Named `mapStyle` (not `style`) because `style` is a reserved attribute across the targets — `react-map-gl` and `vue-maplibre-gl` use the same name for the same reason. Defaults to MapLibre's official no-token demo tiles, so the component "just works" with zero config. Changing it calls `setStyle` and re-applies your `sources` / `layers` once the new style loads.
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
   * **Construction-only** initial fit — a `LngLatBoundsLike` the map fits to on mount (overrides `center` / `zoom` when set). Pair with `fitBoundsOptions`.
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
   * The marker data that drives the reactive multi-instance `marker` slot — one entry per marker (`{ lng, lat, id?, anchor?, offset?, draggable?, ... }`). One portal handle mounts per entry; changing the array reconciles markers keep / update / dispose with no remount. Only meaningful when the `marker` slot is filled.
   */
  markers?: any[];
  /**
   * The popup data that drives the reactive multi-instance `popup` slot — one entry per popup (`{ lng, lat, id?, anchor?, offset?, closeButton?, closeOnClick?, ... }`). One portal handle mounts per entry. Only meaningful when the `popup` slot is filled.
   */
  popups?: any[];
  /**
   * Declarative GeoJSON / vector / raster sources — `[{ id, spec }]` (or a bare `SourceSpecification` carrying an `id`). Reconciled into the live style (add / `setData` / remove) once the style has loaded. The config-array authoring shape for sources; declarative `<Source>` / `<Layer>` children are the alternative shape (both feed the same registry).
   */
  sources?: any[];
  /**
   * Declarative layers — `LayerSpecification[]` (each with an `id`). Reconciled into the live style (add / `setPaintProperty` / `setLayoutProperty` / remove) once the style has loaded; `beforeId` controls draw order.
   */
  layers?: any[];
  /**
   * Layer ids whose feature `mouseenter` / `mouseleave` fire the `mapMouseenter` / `mapMouseleave` events (populating `e.features`). Registered / unregistered per id on change.
   */
  interactiveLayerIds?: any[];
  /**
   * Standard map controls — strings (`'navigation'` / `'geolocate'` / `'scale'` / `'fullscreen'` / `'attribution'`) or `{ type, position?, options? }` objects. Reconciled (remove-all + re-add) on change.
   */
  controls?: any[];
  /**
   * The raw `MapOptions` passthrough — spread into the `Map` constructor **before** the curated keys, so explicit props win. The MapLibre analog of an options bag for anything the curated surface doesn't special-case.
   */
  options?: Record<string, any>;
  onMapMouseenter?: (...args: any[]) => void;
  onMapMouseleave?: (...args: any[]) => void;
  onLoad?: (...args: any[]) => void;
  onIdle?: (...args: any[]) => void;
  onMove?: (...args: any[]) => void;
  onRotate?: (...args: any[]) => void;
  onDragstart?: (...args: any[]) => void;
  onDrag?: (...args: any[]) => void;
  onDragend?: (...args: any[]) => void;
  onMapClick?: (...args: any[]) => void;
  onMapDblclick?: (...args: any[]) => void;
  onMapContextmenu?: (...args: any[]) => void;
  onMapMousemove?: (...args: any[]) => void;
  onError?: (...args: any[]) => void;
  onStyledata?: (...args: any[]) => void;
  onSourcedata?: (...args: any[]) => void;
  onMoveend?: (...args: any[]) => void;
  onZoomend?: (...args: any[]) => void;
  onRotateend?: (...args: any[]) => void;
  onPitchend?: (...args: any[]) => void;
  children?: ReactNode;
  renderMarker?: (ctx: MarkerCtx) => ReactNode;
  renderPopup?: (ctx: PopupCtx) => ReactNode;
  renderControl?: (ctx: ControlCtx) => ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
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

const MapLibre = forwardRef<MapLibreHandle, MapLibreProps>(function MapLibre(_props: MapLibreProps, ref): JSX.Element {
  const __ctx_maplibre_sources = rozieContext("maplibre:sources");
  const __ctx_maplibre_layers = rozieContext("maplibre:layers");
  const portalRoots = useRef<Set<Root>>(new Set());
  const __defaultFitBoundsOptions = useState(() => (() => ({}))())[0];
  const __defaultMarkers = useState(() => (() => [])())[0];
  const __defaultPopups = useState(() => (() => [])())[0];
  const __defaultSources = useState(() => (() => [])())[0];
  const __defaultLayers = useState(() => (() => [])())[0];
  const __defaultInteractiveLayerIds = useState(() => (() => [])())[0];
  const __defaultControls = useState(() => (() => [])())[0];
  const __defaultOptions = useState(() => (() => ({}))())[0];
  const props: Omit<MapLibreProps, 'mapStyle' | 'minZoom' | 'maxZoom' | 'maxBounds' | 'bounds' | 'fitBoundsOptions' | 'dragPan' | 'dragRotate' | 'scrollZoom' | 'doubleClickZoom' | 'boxZoom' | 'keyboard' | 'touchZoomRotate' | 'touchPitch' | 'markers' | 'popups' | 'sources' | 'layers' | 'interactiveLayerIds' | 'controls' | 'options'> & { mapStyle: unknown; minZoom: number; maxZoom: number; maxBounds: unknown; bounds: unknown; fitBoundsOptions: Record<string, any>; dragPan: boolean; dragRotate: boolean; scrollZoom: boolean; doubleClickZoom: boolean; boxZoom: boolean; keyboard: boolean; touchZoomRotate: boolean; touchPitch: boolean; markers: any[]; popups: any[]; sources: any[]; layers: any[]; interactiveLayerIds: any[]; controls: any[]; options: Record<string, any> } = {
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
    const { center, zoom, bearing, pitch, mapStyle, minZoom, maxZoom, maxBounds, bounds, fitBoundsOptions, dragPan, dragRotate, scrollZoom, doubleClickZoom, boxZoom, keyboard, touchZoomRotate, touchPitch, markers, popups, sources, layers, interactiveLayerIds, controls, options, defaultValue, onCenterChange, defaultCenter, onZoomChange, defaultZoom, onBearingChange, defaultBearing, onPitchChange, defaultPitch, onMapMouseenter, onMapMouseleave, onLoad, onIdle, onMove, onRotate, onDragstart, onDrag, onDragend, onMapClick, onMapDblclick, onMapContextmenu, onMapMousemove, onError, onStyledata, onSourcedata, onMoveend, onZoomend, onRotateend, onPitchend, children, renderMarker, renderPopup, renderControl, slots, ...rest } = _props as MapLibreProps & Record<string, unknown>;
    void center; void zoom; void bearing; void pitch; void mapStyle; void minZoom; void maxZoom; void maxBounds; void bounds; void fitBoundsOptions; void dragPan; void dragRotate; void scrollZoom; void doubleClickZoom; void boxZoom; void keyboard; void touchZoomRotate; void touchPitch; void markers; void popups; void sources; void layers; void interactiveLayerIds; void controls; void options; void defaultValue; void onCenterChange; void defaultCenter; void onZoomChange; void defaultZoom; void onBearingChange; void defaultBearing; void onPitchChange; void defaultPitch; void onMapMouseenter; void onMapMouseleave; void onLoad; void onIdle; void onMove; void onRotate; void onDragstart; void onDrag; void onDragend; void onMapClick; void onMapDblclick; void onMapContextmenu; void onMapMousemove; void onError; void onStyledata; void onSourcedata; void onMoveend; void onZoomend; void onRotateend; void onPitchend; void children; void renderMarker; void renderPopup; void renderControl; void slots;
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
    marker: (container: HTMLElement, scope: { marker: unknown; index: unknown }): ReactivePortalHandle => {
      const slot = _renderMarkerRef.current ?? props.slots?.['marker'];
      if (typeof slot !== 'function') return { update() {}, dispose() {} };
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal marker { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-marker', 'f1ee1082');
      const root = createRoot(container);
      const renderScope = (s: { marker: unknown; index: unknown }): void => {
        flushSync(() => root.render(slot(s)));
      };
      renderScope(scope);
      portalRoots.current.add(root);
      return {
        update: (s: { marker: unknown; index: unknown }): void => renderScope(s),
        dispose: (): void => {
          root.unmount();
          portalRoots.current.delete(root);
        },
      };
    },
    popup: (container: HTMLElement, scope: { popup: unknown; index: unknown }): ReactivePortalHandle => {
      const slot = _renderPopupRef.current ?? props.slots?.['popup'];
      if (typeof slot !== 'function') return { update() {}, dispose() {} };
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal popup { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-popup', 'f1ee1082');
      const root = createRoot(container);
      const renderScope = (s: { popup: unknown; index: unknown }): void => {
        flushSync(() => root.render(slot(s)));
      };
      renderScope(scope);
      portalRoots.current.add(root);
      return {
        update: (s: { popup: unknown; index: unknown }): void => renderScope(s),
        dispose: (): void => {
          root.unmount();
          portalRoots.current.delete(root);
        },
      };
    },
    control: (container: HTMLElement, scope: { map: unknown }): (() => void) => {
      const slot = _renderControlRef.current ?? props.slots?.['control'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal control { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-control', 'f1ee1082');
      const root = createRoot(container);
      flushSync(() => root.render(slot(scope)));
      portalRoots.current.add(root);
      return () => {
        root.unmount();
        portalRoots.current.delete(root);
      };
    },
  };
  const controlInstances = useRef<any>(null);
  const appliedLayerIds = useRef<any>(null);
  const appliedSourceIds = useRef<any>(null);
  const instance = useRef<any>(null);
  const customControl = useRef<any>(null);
  const controlDispose = useRef<any>(null);
  const [center, setCenter] = useControllableState({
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
  const _onDragRef = useRef(props.onDrag);
  _onDragRef.current = props.onDrag;
  const _onDragendRef = useRef(props.onDragend);
  _onDragendRef.current = props.onDragend;
  const _onDragstartRef = useRef(props.onDragstart);
  _onDragstartRef.current = props.onDragstart;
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
  const _onMapMouseenterRef = useRef(props.onMapMouseenter);
  _onMapMouseenterRef.current = props.onMapMouseenter;
  const _onMapMouseleaveRef = useRef(props.onMapMouseleave);
  _onMapMouseleaveRef.current = props.onMapMouseleave;
  const _onMapMousemoveRef = useRef(props.onMapMousemove);
  _onMapMousemoveRef.current = props.onMapMousemove;
  const _onMoveRef = useRef(props.onMove);
  _onMoveRef.current = props.onMove;
  const _onMoveendRef = useRef(props.onMoveend);
  _onMoveendRef.current = props.onMoveend;
  const _onPitchendRef = useRef(props.onPitchend);
  _onPitchendRef.current = props.onPitchend;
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
  const _watch0First = useRef(true);
  const _watch1First = useRef(true);
  const _watch2First = useRef(true);
  const _watch3First = useRef(true);
  const _watch4First = useRef(true);
  const _watch5First = useRef(true);
  const _watch6First = useRef(true);
  const _watch7First = useRef(true);
  const _watch8First = useRef(true);
  const _watch9First = useRef(true);
  const _watch10First = useRef(true);
  const _watch11First = useRef(true);
  const _watch12First = useRef(true);
  const _watch13First = useRef(true);
  const _watch14First = useRef(true);
  const _watch15First = useRef(true);
  const _watch16First = useRef(true);
  const _watch17First = useRef(true);
  const _watch18First = useRef(true);
  const _watch19First = useRef(true);
  const _watch20First = useRef(true);
  const _watch21First = useRef(true);
  const _watch22First = useRef(true);
  const _watch23First = useRef(true);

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
  // entry.id ?? index. Each value: { engine, handle, el }. COMPONENT-scope (not
  // $onMount-local) so the $onMount-returned teardown — which the Solid emitter
  // hoists into a sibling onCleanup() OUTSIDE the mount IIFE — keeps them in scope.
  const markerEntries = useMemo(() => new Map(), []);
  const popupEntries = useMemo(() => new Map(), []);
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
  // structured pointer-event payload — stable across targets, avoids handing the
  // raw engine event (with its circular `target: Map`) to consumers.
  const payload = useCallback((e: any) => ({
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
  }), []);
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
  // $emit never forces mount scope on any target). Remove-all + re-add from the
  // config (controls rarely change; cheap and order-correct).
  const applyControls = useCallback(() => {
    if (!instance.current) return;
    for (const c of controlInstances.current as any) instance.current.removeControl(c);
    controlInstances.current = [];
    for (const spec of props.controls as any) {
      if (!spec) continue;
      const ctrl = buildControl(spec);
      if (!ctrl) continue;
      const position = typeof spec === 'object' && spec.position || undefined;
      instance.current.addControl(ctrl, position);
      controlInstances.current.push(ctrl);
    }
  }, [buildControl, props.controls]);
  // Interaction-toggle reconcile — each toggle maps to a runtime handler object.
  const applyInteractionToggles = useCallback(() => {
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
  }, [props.boxZoom, props.doubleClickZoom, props.dragPan, props.dragRotate, props.keyboard, props.scrollZoom, props.touchPitch, props.touchZoomRotate]);
  // Style-load-gated source/layer reconcile. Order matters: drop removed layers
  // FIRST, then add/update sources, then add/update layers, then drop removed
  // sources (after their layers are gone).
  const applyLayers = useCallback(() => {
    if (!instance.current || !instance.current.isStyleLoaded()) return;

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
      if (!wantLayerIds.includes(id) && instance.current.getLayer(id)) instance.current.removeLayer(id);
    }
    // 2. add/update sources
    for (const s of mergedSources as any) {
      if (!s || !s.id) continue;
      const spec = s.spec || s;
      const existing = instance.current.getSource(s.id);
      if (!existing) instance.current.addSource(s.id, spec);else if (spec.type === 'geojson' && spec.data) existing.setData(spec.data);
    }
    // 3. add/update layers. DEFENSIVE: a non-background layer whose `source` is not
    // (yet) present in the engine is SKIPPED rather than added — a declarative
    // <Layer> may register before its <Source> parent has supplied the source id
    // (child-before-parent mount order on React/Vue/Svelte/Angular), in which case
    // addLayer would throw "source ... doesn't exist" / read null `.type` and abort
    // the whole loop (dropping later layers like `bg`). The <Layer> re-registers with
    // the resolved source on $onUpdate, re-running this reconcile, so the layer lands
    // on the next tick. Background layers need no source. addLayer is wrapped so any
    // single malformed spec can't abort the rest of the loop either.
    for (const l of mergedLayers as any) {
      if (!l || !l.id) continue;
      if (!instance.current.getLayer(l.id)) {
        const needsSource = l.type !== 'background';
        if (needsSource && (l.source == null || !instance.current.getSource(l.source))) continue;
        // Build a CLEAN LayerSpecification: a declarative <Layer> registry spec carries
        // a `beforeId` (not a LayerSpecification key — it is the addLayer 2nd arg) and
        // explicit `source: undefined` / `layout: undefined` keys (the prop defaults).
        // MapLibre v5 rejects a background layer that has ANY `source` key, and an
        // undefined `layout` — so emit only the keys MapLibre expects (the config-array
        // path is unaffected: those specs are already clean, this just re-emits them).
        // null-let → typeNeutralize `any` so the dynamic key assignments below
        // type-check on the strict bundled leaves (the `let x = null` idiom).
        let clean: any = null;
        clean = {
          id: l.id,
          type: l.type
        };
        if (needsSource) clean.source = l.source;
        if (l.paint != null) clean.paint = l.paint;
        if (l.layout != null) clean.layout = l.layout;
        if (l.sourceLayer != null) clean['source-layer'] = l.sourceLayer;
        if (l.filter != null) clean.filter = l.filter;
        if (l.minzoom != null) clean.minzoom = l.minzoom;
        if (l.maxzoom != null) clean.maxzoom = l.maxzoom;
        try {
          instance.current.addLayer(clean, l.beforeId);
        } catch (e: any) {
          // surfaced via the `error` emit path; skip so later layers still apply.
        }
      } else {
        if (l.paint) for (const k in l.paint) instance.current.setPaintProperty(l.id, k, l.paint[k]);
        if (l.layout) for (const k in l.layout) instance.current.setLayoutProperty(l.id, k, l.layout[k]);
      }
    }
    // 4. drop removed sources (their layers are gone)
    for (const id of appliedSourceIds.current as any) {
      if (!wantSourceIds.includes(id) && instance.current.getSource(id)) instance.current.removeSource(id);
    }
    appliedLayerIds.current = wantLayerIds;
    appliedSourceIds.current = wantSourceIds;
  }, [layerReg, props.layers, props.sources, sourceReg]);
  // ─── REACTIVE MULTI-INSTANCE marker portal slot ───────────────────────────
  // One reactive portal handle per markers[] entry, reconciled keep/update/dispose
  // on prop change. The `!instance` guard is the pre-mount fence — these three
  // reconcilers are called from top-level $watches with no other downstream guard
  // and their bodies touch `instance` unconditionally (`.addTo(instance)`,
  // `instance.off(...)`, `instance.on(...)`).
  const reconcileMarkers = useCallback((list: any) => {
    if (!instance.current) return;
    if (!(props.renderMarker ?? props.slots?.["marker"])) return;
    const arr = Array.isArray(list) ? list : [];
    const seen = new Set();
    arr.forEach((m: any, index: any) => {
      if (!m || typeof m.lng !== 'number' || typeof m.lat !== 'number') return;
      const key = m.id != null ? m.id : index;
      seen.add(key);
      const scope = {
        marker: m,
        index
      };
      const entry = markerEntries.get(key);
      if (entry) {
        entry.engine.setLngLat([m.lng, m.lat]);
        entry.handle.update(scope);
      } else {
        const node = document.createElement('div');
        node.className = 'rozie-maplibre-marker';
        const handle = portals.marker(node, scope);
        const engine = new maplibregl.Marker({
          element: node,
          anchor: m.anchor,
          offset: m.offset,
          draggable: m.draggable
        }).setLngLat([m.lng, m.lat]).addTo(instance.current);
        markerEntries.set(key, {
          engine,
          handle,
          el: node
        });
      }
    });
    for (const [key, entry] of markerEntries as any) {
      if (!seen.has(key)) {
        entry.handle.dispose();
        entry.engine.remove();
        markerEntries.delete(key);
      }
    }
  }, [props.renderMarker]);
  // ─── REACTIVE MULTI-INSTANCE popup portal slot ────────────────────────────
  const reconcilePopups = useCallback((list: any) => {
    if (!instance.current) return;
    if (!(props.renderPopup ?? props.slots?.["popup"])) return;
    const arr = Array.isArray(list) ? list : [];
    const seen = new Set();
    arr.forEach((p: any, index: any) => {
      if (!p || typeof p.lng !== 'number' || typeof p.lat !== 'number') return;
      const key = p.id != null ? p.id : index;
      seen.add(key);
      const scope = {
        popup: p,
        index
      };
      const entry = popupEntries.get(key);
      if (entry) {
        entry.engine.setLngLat([p.lng, p.lat]);
        entry.handle.update(scope);
      } else {
        const node = document.createElement('div');
        node.className = 'rozie-maplibre-popup-body';
        const handle = portals.popup(node, scope);
        const engine = new maplibregl.Popup({
          closeButton: p.closeButton !== undefined ? p.closeButton : true,
          closeOnClick: p.closeOnClick !== undefined ? p.closeOnClick : false,
          anchor: p.anchor,
          offset: p.offset
        }).setLngLat([p.lng, p.lat]).setDOMContent(node).addTo(instance.current);
        popupEntries.set(key, {
          engine,
          handle,
          el: node
        });
      }
    });
    for (const [key, entry] of popupEntries as any) {
      if (!seen.has(key)) {
        entry.handle.dispose();
        entry.engine.remove();
        popupEntries.delete(key);
      }
    }
  }, [props.renderPopup]);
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
  // ─── imperative handle (Phase 21 $expose) ───────────────────────────────────
  // 15 verbs. Collision-clear across all 3 classes: NOT a React model-setter
  // (setCenter/setZoom/setBearing/setPitch are the auto-gen'd ones — none here);
  // NOT a Lit lifecycle name (update/render/firstUpdated/updated/willUpdate/
  // requestUpdate); NOT an emitted event name (move/zoom/rotate/pitch/drag/mapClick/
  // idle/error — getCenter/getZoom/resize/flyTo/easeTo/jumpTo/fitBounds/getMap all
  // differ; zoomIn/zoomOut differ from the `zoomend` emit). The camera verbs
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
  function getCenter() {
    if (!instance.current) return null;
    const c = instance.current.getCenter();
    return [c.lng, c.lat];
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
  const _applyInteractionTogglesRef = useRef(applyInteractionToggles);
  _applyInteractionTogglesRef.current = applyInteractionToggles;
  const _applyLayersRef = useRef(applyLayers);
  _applyLayersRef.current = applyLayers;
  const _reconcileInteractiveRef = useRef(reconcileInteractive);
  _reconcileInteractiveRef.current = reconcileInteractive;
  const _reconcileMarkersRef = useRef(reconcileMarkers);
  _reconcileMarkersRef.current = reconcileMarkers;
  const _reconcilePopupsRef = useRef(reconcilePopups);
  _reconcilePopupsRef.current = reconcilePopups;
  useEffect(() => {
    const _applyLayersStable: typeof _applyLayersRef.current = (...args) => _applyLayersRef.current(...args);
    const el = containerEl.current;

    // seed the null-let tracking arrays (declared null so typeNeutralize types them
    // `any`; the reconcile/teardown code only runs after this mount init).
    controlInstances.current = [];
    appliedLayerIds.current = [];
    appliedSourceIds.current = [];

    // mapOptions is a null-let so the bundled-leaf typeNeutralize pass annotates it
    // `any` — MapLibre's MapOptions strict-types center (LngLatLike tuple), style
    // (string|StyleSpecification) and maxBounds/bounds (LngLatBoundsLike), which the
    // loosely-typed .rozie props (any[] / unknown) don't satisfy under the strict
    // react/solid/lit tsc. Routing the construction through an `any` options object
    // is the .rozie-native fix (no codegen type-aid, no lang="ts") — the same
    // null-let idiom `let instance = null` already relies on.
    let mapOptions: any = null;
    mapOptions = {
      container: el,
      ..._optionsRef.current,
      style: _mapStyleRef.current ?? DEFAULT_STYLE,
      center: _centerRef.current,
      zoom: _zoomRef.current,
      bearing: _bearingRef.current,
      pitch: _pitchRef.current,
      minZoom: _minZoomRef.current,
      maxZoom: _maxZoomRef.current,
      maxBounds: _maxBoundsRef.current,
      bounds: _boundsRef.current,
      fitBoundsOptions: _fitBoundsOptionsRef.current,
      dragPan: _dragPanRef.current,
      dragRotate: _dragRotateRef.current,
      scrollZoom: _scrollZoomRef.current,
      doubleClickZoom: _doubleClickZoomRef.current,
      boxZoom: _boxZoomRef.current,
      keyboard: _keyboardRef.current,
      touchZoomRotate: _touchZoomRotateRef.current,
      touchPitch: _touchPitchRef.current
    };
    instance.current = new maplibregl.Map(mapOptions);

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
    instance.current.on('dragstart', (e: any) => _onDragstartRef.current && _onDragstartRef.current(e));
    instance.current.on('drag', (e: any) => _onDragRef.current && _onDragRef.current(e));
    instance.current.on('dragend', (e: any) => _onDragendRef.current && _onDragendRef.current(e));
    // The POINTER emits carry a `map` prefix (mapClick / mapDblclick / mapContextmenu
    // / mapMousemove, plus the layer-scoped mapMouseenter / mapMouseleave above): a
    // same-named emit collides with the NATIVE DOM event that bubbles out of the
    // canvas — on Angular a host `(click)` binds the component output AND the native
    // listener, and on Lit `addEventListener('click')` hears both (the component
    // listener unwraps `.detail`, so a native click hands over the click count). Same
    // collision-class family as the zoom/pitch model note above. The ENGINE event
    // names passed to `instance.on` stay as MapLibre spells them.
    instance.current.on('click', (e: any) => _onMapClickRef.current && _onMapClickRef.current(payload(e)));
    instance.current.on('dblclick', (e: any) => _onMapDblclickRef.current && _onMapDblclickRef.current(payload(e)));
    instance.current.on('contextmenu', (e: any) => _onMapContextmenuRef.current && _onMapContextmenuRef.current(payload(e)));
    instance.current.on('mousemove', (e: any) => _onMapMousemoveRef.current && _onMapMousemoveRef.current(payload(e)));
    instance.current.on('error', (e: any) => _onErrorRef.current && _onErrorRef.current(e));
    instance.current.on('styledata', (e: any) => _onStyledataRef.current && _onStyledataRef.current(e));
    instance.current.on('sourcedata', (e: any) => _onSourcedataRef.current && _onSourcedataRef.current(e));

    // ─── camera-lifecycle + two-way echo (echo-guarded) ─────────────────────
    instance.current.on('moveend', (e: any) => {
      _onMoveendRef.current && _onMoveendRef.current(e);
      if (e.rozieProgrammatic) return;
      const c = instance.current.getCenter();
      const next = [c.lng, c.lat];
      if (!sameCenter(next, _centerRef.current)) setCenter(next);
      const z = instance.current.getZoom();
      if (z !== _zoomRef.current) setZoom(z);
    });
    instance.current.on('zoomend', (e: any) => {
      _onZoomendRef.current && _onZoomendRef.current(e);
      if (e.rozieProgrammatic) return;
      const z = instance.current.getZoom();
      if (z !== _zoomRef.current) setZoom(z);
    });
    instance.current.on('rotateend', (e: any) => {
      _onRotateendRef.current && _onRotateendRef.current(e);
      if (e.rozieProgrammatic) return;
      const b = instance.current.getBearing();
      if (b !== _bearingRef.current) setBearing(b);
    });
    instance.current.on('pitchend', (e: any) => {
      _onPitchendRef.current && _onPitchendRef.current(e);
      if (e.rozieProgrammatic) return;
      const p = instance.current.getPitch();
      if (p !== _pitchRef.current) setPitch(p);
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

    // standard controls + interaction toggles don't need style load.
    _applyControlsRef.current();
    _applyInteractionTogglesRef.current();

    // markers/popups/interactive are DOM/event overlays — no style-load gate.
    _reconcileMarkersRef.current(_markersRef.current);
    _reconcilePopupsRef.current(_popupsRef.current);
    _reconcileInteractiveRef.current(_interactiveLayerIdsRef.current);

    // sources/layers need the style loaded.
    if (instance.current.isStyleLoaded()) _applyLayersRef.current();else instance.current.on('load', _applyLayersStable);
    return () => {
      for (const root of portalRoots.current) root.unmount();
  portalRoots.current.clear();
      for (const [, entry] of markerEntries as any) {
        entry.handle.dispose();
        entry.engine.remove();
      }
      markerEntries.clear();
      for (const [, entry] of popupEntries as any) {
        entry.handle.dispose();
        entry.engine.remove();
      }
      popupEntries.clear();
      if (controlDispose.current) controlDispose.current();
      if (instance.current) instance.current.remove();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch0First.current) { _watch0First.current = false; return; }
    const v = center;
    if (!instance.current || !Array.isArray(v) || v.length !== 2) return;
    const c = instance.current.getCenter();
    if (v[0] === c.lng && v[1] === c.lat) return;
    instance.current.easeTo({
      center: v,
      animate: false
    }, PROGRAMMATIC);
  }, [center]);
  useEffect(() => {
    if (_watch1First.current) { _watch1First.current = false; return; }
    const v = zoom;
    if (!instance.current || typeof v !== 'number' || v === instance.current.getZoom()) return;
    instance.current.easeTo({
      zoom: v,
      animate: false
    }, PROGRAMMATIC);
  }, [zoom]);
  useEffect(() => {
    if (_watch2First.current) { _watch2First.current = false; return; }
    const v = bearing;
    if (!instance.current || typeof v !== 'number' || v === instance.current.getBearing()) return;
    instance.current.easeTo({
      bearing: v,
      animate: false
    }, PROGRAMMATIC);
  }, [bearing]);
  useEffect(() => {
    if (_watch3First.current) { _watch3First.current = false; return; }
    const v = pitch;
    if (!instance.current || typeof v !== 'number' || v === instance.current.getPitch()) return;
    instance.current.easeTo({
      pitch: v,
      animate: false
    }, PROGRAMMATIC);
  }, [pitch]);
  useEffect(() => {
    if (_watch4First.current) { _watch4First.current = false; return; }
    const v = props.mapStyle;
    if (!instance.current) return;
    // a new style wipes imperatively-added sources/layers — reset the applied
    // tracking and re-apply once the new style loads.
    appliedLayerIds.current = [];
    appliedSourceIds.current = [];
    instance.current.setStyle(v ?? DEFAULT_STYLE);
    instance.current.once('styledata', () => applyLayers());
  }, [props.mapStyle]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch5First.current) { _watch5First.current = false; return; }
    const v = props.minZoom;
    if (instance.current && typeof v === 'number') instance.current.setMinZoom(v);
  }, [props.minZoom]);
  useEffect(() => {
    if (_watch6First.current) { _watch6First.current = false; return; }
    const v = props.maxZoom;
    if (instance.current && typeof v === 'number') instance.current.setMaxZoom(v);
  }, [props.maxZoom]);
  useEffect(() => {
    if (_watch7First.current) { _watch7First.current = false; return; }
    const v = props.maxBounds;
    if (instance.current) instance.current.setMaxBounds(v || null);
  }, [props.maxBounds]);
  useEffect(() => {
    if (_watch8First.current) { _watch8First.current = false; return; }
    const v = props.markers;
    reconcileMarkers(v);
  }, [props.markers]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch9First.current) { _watch9First.current = false; return; }
    const v = props.popups;
    reconcilePopups(v);
  }, [props.popups]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch10First.current) { _watch10First.current = false; return; }
    applyLayers();
  }, [props.sources]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch11First.current) { _watch11First.current = false; return; }
    applyLayers();
  }, [props.layers]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch12First.current) { _watch12First.current = false; return; }
    applyLayers();
  }, [sourceReg]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch13First.current) { _watch13First.current = false; return; }
    applyLayers();
  }, [layerReg]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch14First.current) { _watch14First.current = false; return; }
    const v = props.interactiveLayerIds;
    reconcileInteractive(v);
  }, [props.interactiveLayerIds]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch15First.current) { _watch15First.current = false; return; }
    applyControls();
  }, [props.controls]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch16First.current) { _watch16First.current = false; return; }
    applyInteractionToggles();
  }, [props.dragPan]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch17First.current) { _watch17First.current = false; return; }
    applyInteractionToggles();
  }, [props.dragRotate]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch18First.current) { _watch18First.current = false; return; }
    applyInteractionToggles();
  }, [props.scrollZoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch19First.current) { _watch19First.current = false; return; }
    applyInteractionToggles();
  }, [props.doubleClickZoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch20First.current) { _watch20First.current = false; return; }
    applyInteractionToggles();
  }, [props.boxZoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch21First.current) { _watch21First.current = false; return; }
    applyInteractionToggles();
  }, [props.keyboard]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch22First.current) { _watch22First.current = false; return; }
    applyInteractionToggles();
  }, [props.touchZoomRotate]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (_watch23First.current) { _watch23First.current = false; return; }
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
    const n = {
      ...sourceReg
    };
    delete n[id];
    setSourceReg(n);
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
    const n = {
      ...layerReg
    };
    delete n[id];
    setLayerReg(n);
  }
}}>
    <>
    <div ref={containerEl} {...attrs} className={clsx("rozie-maplibre", (attrs.className as string | undefined))} data-rozie-s-f1ee1082="" />

    {(typeof (props.children ?? props.slots?.['']) === 'function' ? ((props.children ?? props.slots?.['']) as Function)() : (props.children ?? props.slots?.['']))}






    </>
    </__ctx_maplibre_layers.Provider>
    </__ctx_maplibre_sources.Provider>
  );
});
export default MapLibre;
