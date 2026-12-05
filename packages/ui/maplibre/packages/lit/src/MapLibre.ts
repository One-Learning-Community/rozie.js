import { LitElement, css, html, nothing, render } from 'lit';
import { customElement, property, query, queryAssignedElements, state } from 'lit/decorators.js';
import { SignalWatcher, effect, signal, untracked } from '@lit-labs/preact-signals';
import { adoptDocumentStyles, createLitControllableProperty, injectGlobalStyles, rozieListeners, rozieSpread } from '@rozie/runtime-lit';
import { ContextProvider, createContext } from '@lit/context';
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

export interface RozieMapLibreEventMap extends Omit<HTMLElementEventMap, 'error' | 'marker-dragend' | 'popup-close' | 'map-mouseenter' | 'map-mouseleave' | 'load' | 'idle' | 'move' | 'rotate' | 'map-dragstart' | 'map-drag' | 'map-dragend' | 'map-click' | 'map-dblclick' | 'map-contextmenu' | 'map-mousemove' | 'styledata' | 'sourcedata' | 'moveend' | 'zoomend' | 'rotateend' | 'pitchend' | 'center-change' | 'zoom-change' | 'bearing-change' | 'pitch-change'> {
  'error': CustomEvent<MapLibreErrorPayload>;
  'marker-dragend': CustomEvent<MapLibreMarkerDragendPayload>;
  'popup-close': CustomEvent<MapLibrePopupClosePayload>;
  'map-mouseenter': CustomEvent<MapLibrePointerPayload>;
  'map-mouseleave': CustomEvent<MapLibrePointerPayload>;
  'load': CustomEvent<MapEventType['load']>;
  'idle': CustomEvent<MapEventType['idle']>;
  'move': CustomEvent<MapEventType['move']>;
  'rotate': CustomEvent<MapEventType['rotate']>;
  'map-dragstart': CustomEvent<MapEventType['dragstart']>;
  'map-drag': CustomEvent<MapEventType['drag']>;
  'map-dragend': CustomEvent<MapEventType['dragend']>;
  'map-click': CustomEvent<MapLibrePointerPayload>;
  'map-dblclick': CustomEvent<MapLibrePointerPayload>;
  'map-contextmenu': CustomEvent<MapLibrePointerPayload>;
  'map-mousemove': CustomEvent<MapLibrePointerPayload>;
  'styledata': CustomEvent<MapEventType['styledata']>;
  'sourcedata': CustomEvent<MapEventType['sourcedata']>;
  'moveend': CustomEvent<MapEventType['moveend']>;
  'zoomend': CustomEvent<MapEventType['zoomend']>;
  'rotateend': CustomEvent<MapEventType['rotateend']>;
  'pitchend': CustomEvent<MapEventType['pitchend']>;
  'center-change': CustomEvent<MapLibreLngLat>;
  'zoom-change': CustomEvent<number>;
  'bearing-change': CustomEvent<number>;
  'pitch-change': CustomEvent<number>;
}

interface ReactivePortalHandle {
  update(scope: unknown): void;
  dispose(): void;
}

const __rozieCtx_maplibre_sources = createContext(Symbol.for("rozie:maplibre:sources"));

const __rozieCtx_maplibre_layers = createContext(Symbol.for("rozie:maplibre:layers"));

interface RozieMarkerSlotCtx {
  marker: MapLibreMarkerEntry;
  index: number;
}

interface RoziePopupSlotCtx {
  popup: MapLibrePopupEntry;
  index: number;
}

interface RozieControlSlotCtx {
  map: MapLibreMap;
}

@customElement('rozie-map-libre')
export default class MapLibre extends SignalWatcher(LitElement) {
  static styles = css`
:host{display:contents}
.rozie-maplibre[data-rozie-s-f1ee1082] {
  width: 100%;
  height: 100%;
  min-height: 300px;
  position: relative;
  overflow: hidden;
  border-radius: 6px;
}
.rozie-maplibre .rozie-maplibre-marker {
    cursor: pointer;
  }
.rozie-maplibre .rozie-maplibre-control {
    display: flex;
    flex-direction: column;
  }
`;

  /**
   * The map center as `[lng, lat]` — **longitude first** (MapLibre's convention, not Leaflet's `[lat, lng]`). Two-way: panning the map writes the new center back through the model path (echo-guarded), and a consumer write `easeTo`s the live map. The `moveend` echo reads `getCenter()` as `[lng, lat]`.
   * @example
   * <rozie-map-libre .center=${center} @center-change=${…} .zoom=${zoom} @zoom-change=${…}></rozie-map-libre>
   */
  @property({ type: Array, attribute: 'center' }) _center_attr: MapLibreLngLat = [0, 0];
  private _centerControllable = createLitControllableProperty<MapLibreLngLat>({ host: this, eventName: 'center-change', defaultValue: [0, 0], initialControlledValue: undefined });
  /**
   * The zoom level. Two-way: scroll / pinch writes the new zoom back, and a consumer write `easeTo`s the camera. Echo-guarded against the wrapper's own programmatic moves.
   */
  @property({ type: Number, attribute: 'zoom' }) _zoom_attr: number = 1;
  private _zoomControllable = createLitControllableProperty<number>({ host: this, eventName: 'zoom-change', defaultValue: 1, initialControlledValue: undefined });
  /**
   * The map rotation (bearing) in degrees. Two-way via the `rotateend` echo and the `easeTo` reconcile.
   */
  @property({ type: Number, attribute: 'bearing' }) _bearing_attr: number = 0;
  private _bearingControllable = createLitControllableProperty<number>({ host: this, eventName: 'bearing-change', defaultValue: 0, initialControlledValue: undefined });
  /**
   * The map tilt (pitch) in degrees. Two-way via the `pitchend` echo and the `easeTo` reconcile.
   */
  @property({ type: Number, attribute: 'pitch' }) _pitch_attr: number = 0;
  private _pitchControllable = createLitControllableProperty<number>({ host: this, eventName: 'pitch-change', defaultValue: 0, initialControlledValue: undefined });
  /**
   * The map style — a `StyleSpecification` object **or** a style-URL string. Named `mapStyle` (not `style`) because `style` is a reserved attribute across the targets — `react-map-gl` and `vue-maplibre-gl` use the same name for the same reason. Defaults to MapLibre's official no-token demo tiles, so the component "just works" with zero config. Changing it calls `setStyle` (skipped when the new value has the same content) and your `sources` / `layers` are re-applied on the style's `style.load`, so they survive the swap.
   */
  @property({ type: Object, attribute: 'map-style' }) mapStyle?: MapLibreStyle;
  /**
   * Minimum zoom level. Applied at construction and via `setMinZoom` on change.
   */
  @property({ type: Number, reflect: true, attribute: 'min-zoom' }) minZoom: number = 0;
  /**
   * Maximum zoom level. Applied at construction and via `setMaxZoom` on change.
   */
  @property({ type: Number, reflect: true, attribute: 'max-zoom' }) maxZoom: number = 22;
  /**
   * A `LngLatBoundsLike` the camera is constrained to. Applied via `setMaxBounds` on change (pass `undefined` to clear).
   */
  @property({ type: Object, attribute: 'max-bounds' }) maxBounds?: LngLatBoundsLike;
  /**
   * **Construction-only** initial fit — a `LngLatBoundsLike` the map fits to on mount (overrides `center` / `zoom` when set). Pair with `fitBoundsOptions`. The fitted camera is written back into the bound `center` / `zoom` models right after mount.
   */
  @property({ type: Object }) bounds?: LngLatBoundsLike;
  /**
   * **Construction-only** options for the initial `bounds` fit (padding, max-zoom, etc.).
   */
  @property({ type: Object, attribute: 'fit-bounds-options' }) fitBoundsOptions: FitBoundsOptions = {};
  /**
   * Toggle drag-to-pan. Applied at construction and reconciled live via the handler's `enable()` / `disable()`.
   */
  @property({ type: Boolean, reflect: true, attribute: 'drag-pan' }) dragPan: boolean = true;
  /**
   * Toggle right-drag / ctrl-drag rotation. Applied at construction and reconciled live.
   */
  @property({ type: Boolean, reflect: true, attribute: 'drag-rotate' }) dragRotate: boolean = true;
  /**
   * Toggle scroll-wheel zoom. Applied at construction and reconciled live.
   */
  @property({ type: Boolean, reflect: true, attribute: 'scroll-zoom' }) scrollZoom: boolean = true;
  /**
   * Toggle double-click zoom. Applied at construction and reconciled live.
   */
  @property({ type: Boolean, reflect: true, attribute: 'double-click-zoom' }) doubleClickZoom: boolean = true;
  /**
   * Toggle shift-drag box zoom. Applied at construction and reconciled live.
   */
  @property({ type: Boolean, reflect: true, attribute: 'box-zoom' }) boxZoom: boolean = true;
  /**
   * Toggle keyboard navigation. Applied at construction and reconciled live.
   */
  @property({ type: Boolean, reflect: true }) keyboard: boolean = true;
  /**
   * Toggle touch pinch-zoom + rotate. Applied at construction and reconciled live.
   */
  @property({ type: Boolean, reflect: true, attribute: 'touch-zoom-rotate' }) touchZoomRotate: boolean = true;
  /**
   * Toggle two-finger touch pitch. Applied at construction and reconciled live.
   */
  @property({ type: Boolean, reflect: true, attribute: 'touch-pitch' }) touchPitch: boolean = true;
  /**
   * The marker data that drives the reactive multi-instance `marker` slot — one entry per marker (`{ lng, lat, id?, anchor?, offset?, draggable?, ... }`). One portal handle mounts per entry; changing the array reconciles markers keep / update / dispose with no remount (position, offset and draggable update in place; an anchor change swaps the engine marker under the same slot content). Controlled semantics: a draggable marker emits `markerDragend` with `{ id, index, lngLat }` — write the new position back into the entry, or the next reconcile restores the array value. Replace the array rather than mutating it in place (Vue / Svelte watch it shallowly). Only meaningful when the `marker` slot is filled.
   */
  @property({ type: Array }) markers: MapLibreMarkerEntry[] = [];
  /**
   * The popup data that drives the reactive multi-instance `popup` slot — one entry per popup (`{ lng, lat, id?, anchor?, offset?, closeButton?, closeOnClick?, ... }`). One portal handle mounts per entry. Controlled semantics: closing a popup (its X button, or `closeOnClick`) emits `popupClose` with `{ id, index }` and leaves the entry in place, closed — remove the entry from the array to keep it closed; re-supplying the array reopens a closed entry. Replace the array rather than mutating it in place (Vue / Svelte watch it shallowly). Only meaningful when the `popup` slot is filled.
   */
  @property({ type: Array }) popups: MapLibrePopupEntry[] = [];
  /**
   * Declarative GeoJSON / vector / raster sources — `[{ id, spec }]` (or a bare `SourceSpecification` carrying an `id`). Reconciled into the live style once it has loaded (`style.load`): a new id is added; a GeoJSON source gets `setData` only when its `data` **reference** changes; any other spec change (a vector `tiles` / `maxzoom`, a GeoJSON `cluster` option, ...) removes the source and its dependent layers and re-adds them; a removed id is removed (its layers first). A source with no `spec` / no `type` yet is skipped; a malformed one surfaces through `error` and never aborts the rest. Replace the array (or the `data` object) rather than mutating it in place — Vue / Svelte watch it shallowly. The config-array authoring shape for sources; declarative `<Source>` / `<Layer>` children are the alternative shape (both feed the same registry).
   */
  @property({ type: Array }) sources: MapLibreSourceEntry[] = [];
  /**
   * Declarative layers — `LayerSpecification[]` (each with an `id`; the standard `'source-layer'`, `filter`, `minzoom`, `maxzoom` and `metadata` keys are honored, and `beforeId` controls draw order). Reconciled into the live style once it has loaded: a new layer is added; an existing one gets its changed `paint` / `layout` keys set (removed keys reset), `setFilter`, `setLayerZoomRange` and `moveLayer` as needed; a `type` / `source` / `source-layer` / `metadata` change removes and re-adds it at the same position; a removed layer is removed. Replace the array rather than mutating it in place — Vue / Svelte watch it shallowly.
   */
  @property({ type: Array }) layers: MapLibreLayerEntry[] = [];
  /**
   * Layer ids that are interactive: their feature `mouseenter` / `mouseleave` fire the `mapMouseenter` / `mapMouseleave` events (populating `e.features`), and the four map-level pointer events (`mapClick` / `mapDblclick` / `mapContextmenu` / `mapMousemove`) fill their `features` payload by hit-testing exactly these layers under the pointer (`[]` when none are set or none exist yet). Registered / unregistered per id on change.
   */
  @property({ type: Array, attribute: 'interactive-layer-ids' }) interactiveLayerIds: string[] = [];
  /**
   * Standard map controls — strings (`'navigation'` / `'geolocate'` / `'scale'` / `'fullscreen'` / `'attribution'`) or `{ type, position?, options? }` objects. The wrapper adds the default attribution control itself, so listing `'attribution'` **replaces** it (one control, not two; `options.attributionControl: false` removes the default). Reconciled (remove-all + re-add) only when the controls deeply change — an inline literal re-created on every render is a no-op.
   */
  @property({ type: Array }) controls: MapLibreControl[] = [];
  /**
   * The raw `MapOptions` passthrough — **construction-only**, spread into the `Map` constructor. A curated prop that differs from its declared default wins over the same `options` key; a curated prop left at its default does not (so `options: { dragRotate: false }` stays disabled). The MapLibre analog of an options bag for anything the curated surface doesn't special-case.
   */
  @property({ type: Object }) options: Partial<MapOptions> = {};
  private _sourceReg = signal<any>({});
  private _layerReg = signal<any>({});
  @query('[data-rozie-ref="containerEl"]') private _refContainerEl!: HTMLElement;
private __rozieWatchInitial_0 = true;
private __rozieWatchInitial_1 = true;
private __rozieWatchInitial_2 = true;
private __rozieWatchInitial_3 = true;
private __rozieWatchInitial_12 = true;
private __rozieWatchInitial_13 = true;
private __rozieFirstUpdateDone = false;
private _portalContainers = new Set<HTMLElement>();
private portals = {
  marker: (container: HTMLElement, scope: { marker: MapLibreMarkerEntry; index: number }): ReactivePortalHandle => {
    const tpl = this.marker;
    if (typeof tpl !== 'function') return { update() {}, dispose() {} };
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-marker', 'f1ee1082');
    const renderScope = (s: { marker: MapLibreMarkerEntry; index: number }): void => {
      render(tpl(s), container);
    };
    renderScope(scope);
    this._portalContainers.add(container);
    return {
      update: (s: { marker: MapLibreMarkerEntry; index: number }): void => renderScope(s),
      dispose: (): void => {
        render(nothing, container);
        this._portalContainers.delete(container);
      },
    };
  },
  popup: (container: HTMLElement, scope: { popup: MapLibrePopupEntry; index: number }): ReactivePortalHandle => {
    const tpl = this.popup;
    if (typeof tpl !== 'function') return { update() {}, dispose() {} };
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-popup', 'f1ee1082');
    const renderScope = (s: { popup: MapLibrePopupEntry; index: number }): void => {
      render(tpl(s), container);
    };
    renderScope(scope);
    this._portalContainers.add(container);
    return {
      update: (s: { popup: MapLibrePopupEntry; index: number }): void => renderScope(s),
      dispose: (): void => {
        render(nothing, container);
        this._portalContainers.delete(container);
      },
    };
  },
  control: (container: HTMLElement, scope: { map: MapLibreMap }): (() => void) => {
    const tpl = this.control;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-control', 'f1ee1082');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
};
private __rozieCtxProvider_maplibre_sources = new ContextProvider(this, { context: __rozieCtx_maplibre_sources, initialValue: ((__rozieCtxHost) => ({
  register: (id: any, spec: any) => {
    __rozieCtxHost._sourceReg.value = {
      ...__rozieCtxHost._sourceReg.value,
      [id]: spec
    };
  },
  update: (id: any, spec: any) => {
    __rozieCtxHost._sourceReg.value = {
      ...__rozieCtxHost._sourceReg.value,
      [id]: spec
    };
  },
  unregister: (id: any) => {
    const n = {
      ...__rozieCtxHost._sourceReg.value
    };
    delete n[id];
    __rozieCtxHost._sourceReg.value = n;
  }
}))(this) });
private __rozieCtxProvider_maplibre_layers = new ContextProvider(this, { context: __rozieCtx_maplibre_layers, initialValue: ((__rozieCtxHost) => ({
  register: (id: any, spec: any) => {
    __rozieCtxHost._layerReg.value = {
      ...__rozieCtxHost._layerReg.value,
      [id]: spec
    };
  },
  update: (id: any, spec: any) => {
    __rozieCtxHost._layerReg.value = {
      ...__rozieCtxHost._layerReg.value,
      [id]: spec
    };
  },
  unregister: (id: any) => {
    const n = {
      ...__rozieCtxHost._layerReg.value
    };
    delete n[id];
    __rozieCtxHost._layerReg.value = n;
  }
}))(this) });

  @state() private _hasSlotDefault = false;
  @queryAssignedElements({ flatten: true }) private _slotDefaultElements!: Element[];
  @state() private _hasSlotMarker = false;
  @queryAssignedElements({ slot: 'marker', flatten: true }) private _slotMarkerElements!: Element[];
  @property({ attribute: false }) marker?: (scope: { marker: MapLibreMarkerEntry; index: number }) => unknown;
  @state() private _hasSlotPopup = false;
  @queryAssignedElements({ slot: 'popup', flatten: true }) private _slotPopupElements!: Element[];
  @property({ attribute: false }) popup?: (scope: { popup: MapLibrePopupEntry; index: number }) => unknown;
  @state() private _hasSlotControl = false;
  @queryAssignedElements({ slot: 'control', flatten: true }) private _slotControlElements!: Element[];
  @property({ attribute: false }) control?: (scope: { map: MapLibreMap }) => unknown;
  // Phase 79 Plan 08 (R4) contract for 79-09: the record intake for
  // record-routed slot fills. 79-09's consumer-side emitSlotFiller
  // accumulates an object literal onto the SAME `.rozieSlots=${{ ... }}`
  // open-tag binding; the KEY is the fill's authored (possibly
  // non-identifier) name and the VALUE is a scope-taking render
  // function. `rozieSlots?.[name]` must be checked BEFORE the legacy
  // named function-prop / <slot> fallback (AC-9). Attribute
  // deserialization is disabled — this is a function-valued record,
  // never reflected to/from an HTML attribute.
  @property({ attribute: false }) rozieSlots?: Record<string, (scope: any) => unknown>;

  private _disconnectCleanups: Array<() => void> = [];
  // Re-parenting guard: set true once the deferred teardown has actually
  // run (a genuine un-mount), so a subsequent reconnect knows to re-arm.
  private _rozieTornDown = false;

  private _armListeners(): void {
    {
      const slotEl = this.shadowRoot?.querySelector('slot:not([name])');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotDefault = this._slotDefaultElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="marker"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotMarker = this._slotMarkerElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="popup"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotPopup = this._slotPopupElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="control"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotControl = this._slotControlElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }
  }

  connectedCallback(): void {
    // Phase 07.3.1 D-LIT-15 — pre-seed _hasSlot<X> from light DOM so first render isn't deadlocked.
    this._hasSlotDefault = Array.from(this.children).some((el) => !el.hasAttribute('slot') && (el.nodeType !== 3 || (el.textContent?.trim().length ?? 0) > 0));
    this._hasSlotMarker = Array.from(this.children).some((el) => el.getAttribute('slot') === 'marker');
    this._hasSlotPopup = Array.from(this.children).some((el) => el.getAttribute('slot') === 'popup');
    this._hasSlotControl = Array.from(this.children).some((el) => el.getAttribute('slot') === 'control');
    super.connectedCallback();
    if (this.hasUpdated && this._rozieTornDown) { this._rozieTornDown = false; this.firstUpdated(); }
  }

  firstUpdated(): void {
    this._rozieTornDown = false;
    adoptDocumentStyles(this);

    if (!this.isConnected) { this._rozieTornDown = true; return; }

    this._armListeners();

    this._disconnectCleanups.push((() => {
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
    }));

    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => this.center)(); untracked(() => { if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } ((v: any) => {
      if (!this.instance || !Array.isArray(v) || v.length !== 2) return;
      const c = this.instance.getCenter();
      if (v[0] === c.lng && v[1] === c.lat) return;
      this.haltMotion();
      this.instance.easeTo({
        center: v,
        animate: false
      }, this.PROGRAMMATIC);
      const c2 = this.instance.getCenter();
      if (Math.abs(c2.lng - v[0]) > 1e-9 || Math.abs(c2.lat - v[1]) > 1e-9) this._centerControllable.write([c2.lng, c2.lat]);
    })(__watchVal); }); }));
    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => this.zoom)(); untracked(() => { if (this.__rozieWatchInitial_1) { this.__rozieWatchInitial_1 = false; return; } ((v: any) => {
      if (!this.instance || typeof v !== 'number' || v === this.instance.getZoom()) return;
      this.haltMotion();
      this.instance.easeTo({
        zoom: v,
        animate: false
      }, this.PROGRAMMATIC);
      const z = this.instance.getZoom();
      if (Math.abs(z - v) > 1e-9) this._zoomControllable.write(z);
    })(__watchVal); }); }));
    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => this.bearing)(); untracked(() => { if (this.__rozieWatchInitial_2) { this.__rozieWatchInitial_2 = false; return; } ((v: any) => {
      if (!this.instance || typeof v !== 'number' || v === this.instance.getBearing()) return;
      this.haltMotion();
      this.instance.easeTo({
        bearing: v,
        animate: false
      }, this.PROGRAMMATIC);
      const b = this.instance.getBearing();
      if (Math.abs(b - v) > 1e-9) this._bearingControllable.write(b);
    })(__watchVal); }); }));
    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => this.pitch)(); untracked(() => { if (this.__rozieWatchInitial_3) { this.__rozieWatchInitial_3 = false; return; } ((v: any) => {
      if (!this.instance || typeof v !== 'number' || v === this.instance.getPitch()) return;
      this.haltMotion();
      this.instance.easeTo({
        pitch: v,
        animate: false
      }, this.PROGRAMMATIC);
      const p = this.instance.getPitch();
      if (Math.abs(p - v) > 1e-9) this._pitchControllable.write(p);
    })(__watchVal); }); }));
    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => this._sourceReg.value)(); untracked(() => { if (this.__rozieWatchInitial_12) { this.__rozieWatchInitial_12 = false; return; } (() => this.applyLayers())(); }); }));
    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => this._layerReg.value)(); untracked(() => { if (this.__rozieWatchInitial_13) { this.__rozieWatchInitial_13 = false; return; } (() => this.applyLayers())(); }); }));

    this._disconnectCleanups.push(effect(() => { void this._sourceReg.value; this.__rozieCtxProvider_maplibre_sources.setValue(((__rozieCtxHost) => ({
      register: (id: any, spec: any) => {
        __rozieCtxHost._sourceReg.value = {
          ...__rozieCtxHost._sourceReg.value,
          [id]: spec
        };
      },
      update: (id: any, spec: any) => {
        __rozieCtxHost._sourceReg.value = {
          ...__rozieCtxHost._sourceReg.value,
          [id]: spec
        };
      },
      unregister: (id: any) => {
        const n = {
          ...__rozieCtxHost._sourceReg.value
        };
        delete n[id];
        __rozieCtxHost._sourceReg.value = n;
      }
    }))(this)); }));
    this._disconnectCleanups.push(effect(() => { void this._layerReg.value; this.__rozieCtxProvider_maplibre_layers.setValue(((__rozieCtxHost) => ({
      register: (id: any, spec: any) => {
        __rozieCtxHost._layerReg.value = {
          ...__rozieCtxHost._layerReg.value,
          [id]: spec
        };
      },
      update: (id: any, spec: any) => {
        __rozieCtxHost._layerReg.value = {
          ...__rozieCtxHost._layerReg.value,
          [id]: spec
        };
      },
      unregister: (id: any) => {
        const n = {
          ...__rozieCtxHost._layerReg.value
        };
        delete n[id];
        __rozieCtxHost._layerReg.value = n;
      }
    }))(this)); }));

    const el = this._refContainerEl;

    // seed the null-let tracking arrays (declared null so typeNeutralize types them
    // `any`; the reconcile/teardown code only runs after this mount init).
    this.controlInstances = [];
    this.appliedLayerIds = [];
    this.appliedSourceIds = [];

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
        ...this.options,
        // the wrapper owns the default attribution control (see applyControls).
        attributionControl: false
      };
      if (this.mapStyle !== undefined) mapOptions.style = this.mapStyle;
      if (!this.sameCenter(this.center, [0, 0])) mapOptions.center = this.center;
      if (this.zoom !== 1) mapOptions.zoom = this.zoom;
      if (this.bearing !== 0) mapOptions.bearing = this.bearing;
      if (this.pitch !== 0) mapOptions.pitch = this.pitch;
      if (this.minZoom !== 0) mapOptions.minZoom = this.minZoom;
      if (this.maxZoom !== 22) mapOptions.maxZoom = this.maxZoom;
      if (this.maxBounds != null) mapOptions.maxBounds = this.maxBounds;
      if (this.bounds != null) mapOptions.bounds = this.bounds;
      if (this.fitBoundsOptions && Object.keys(this.fitBoundsOptions).length > 0) {
        mapOptions.fitBoundsOptions = this.fitBoundsOptions;
      }
      if (this.dragPan === false) mapOptions.dragPan = false;
      if (this.dragRotate === false) mapOptions.dragRotate = false;
      if (this.scrollZoom === false) mapOptions.scrollZoom = false;
      if (this.doubleClickZoom === false) mapOptions.doubleClickZoom = false;
      if (this.boxZoom === false) mapOptions.boxZoom = false;
      if (this.keyboard === false) mapOptions.keyboard = false;
      if (this.touchZoomRotate === false) mapOptions.touchZoomRotate = false;
      if (this.touchPitch === false) mapOptions.touchPitch = false;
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
      this.instance.on('load', (e: any) => this.dispatchEvent(new CustomEvent<MapEventType['load']>("load", {
        detail: e,
        bubbles: false,
        composed: false
      })));
      this.instance.on('idle', (e: any) => this.dispatchEvent(new CustomEvent<MapEventType['idle']>("idle", {
        detail: e,
        bubbles: false,
        composed: false
      })));
      this.instance.on('move', (e: any) => this.dispatchEvent(new CustomEvent<MapEventType['move']>("move", {
        detail: e,
        bubbles: false,
        composed: false
      })));
      this.instance.on('rotate', (e: any) => this.dispatchEvent(new CustomEvent<MapEventType['rotate']>("rotate", {
        detail: e,
        bubbles: false,
        composed: false
      })));
      // The map drag-pan family carries a `map` prefix too (mapDragstart / mapDrag /
      // mapDragend): a same-named emit collides with the NATIVE HTML5 drag events
      // (dragstart / drag / dragend) that bubble out of draggable content — e.g. an
      // `<img>` inside a marker slot — which on Angular binds the component OUTPUT and the
      // native listener, and on Lit is heard by the same addEventListener. The ENGINE
      // event names passed to `instance.on` stay as MapLibre spells them.
      this.instance.on('dragstart', (e: any) => this.dispatchEvent(new CustomEvent<MapEventType['dragstart']>("map-dragstart", {
        detail: e,
        bubbles: false,
        composed: false
      })));
      this.instance.on('drag', (e: any) => this.dispatchEvent(new CustomEvent<MapEventType['drag']>("map-drag", {
        detail: e,
        bubbles: false,
        composed: false
      })));
      this.instance.on('dragend', (e: any) => this.dispatchEvent(new CustomEvent<MapEventType['dragend']>("map-dragend", {
        detail: e,
        bubbles: false,
        composed: false
      })));
      // The POINTER emits carry a `map` prefix (mapClick / mapDblclick / mapContextmenu
      // / mapMousemove, plus the layer-scoped mapMouseenter / mapMouseleave above): a
      // same-named emit collides with the NATIVE DOM event that bubbles out of the
      // canvas — on Angular a host `(click)` binds the component output AND the native
      // listener, and on Lit `addEventListener('click')` hears both (the component
      // listener unwraps `.detail`, so a native click hands over the click count). Same
      // collision-class family as the zoom/pitch model note above. The ENGINE event
      // names passed to `instance.on` stay as MapLibre spells them. The four MAP-level
      // ones fill `features` by hit-testing `interactiveLayerIds` (mapPayload).
      this.instance.on('click', (e: any) => this.dispatchEvent(new CustomEvent<MapLibrePointerPayload>("map-click", {
        detail: this.mapPayload(e),
        bubbles: false,
        composed: false
      })));
      this.instance.on('dblclick', (e: any) => this.dispatchEvent(new CustomEvent<MapLibrePointerPayload>("map-dblclick", {
        detail: this.mapPayload(e),
        bubbles: false,
        composed: false
      })));
      this.instance.on('contextmenu', (e: any) => this.dispatchEvent(new CustomEvent<MapLibrePointerPayload>("map-contextmenu", {
        detail: this.mapPayload(e),
        bubbles: false,
        composed: false
      })));
      this.instance.on('mousemove', (e: any) => this.dispatchEvent(new CustomEvent<MapLibrePointerPayload>("map-mousemove", {
        detail: this.mapPayload(e),
        bubbles: false,
        composed: false
      })));
      this.instance.on('error', (e: any) => this.dispatchEvent(new CustomEvent<MapLibreErrorPayload>("error", {
        detail: e,
        bubbles: false,
        composed: false
      })));
      this.instance.on('styledata', (e: any) => this.dispatchEvent(new CustomEvent<MapEventType['styledata']>("styledata", {
        detail: e,
        bubbles: false,
        composed: false
      })));
      this.instance.on('sourcedata', (e: any) => this.dispatchEvent(new CustomEvent<MapEventType['sourcedata']>("sourcedata", {
        detail: e,
        bubbles: false,
        composed: false
      })));

      // ─── camera-lifecycle + two-way echo (echo-guarded) ─────────────────────
      this.instance.on('moveend', (e: any) => {
        this.dispatchEvent(new CustomEvent<MapEventType['moveend']>("moveend", {
          detail: e,
          bubbles: false,
          composed: false
        }));
        if (e.rozieProgrammatic || this.suppressEcho) return;
        const c = this.instance.getCenter();
        const next = [c.lng, c.lat];
        // literal written inline so it is contextually typed as the `[lng, lat]` tuple
        if (!this.sameCenter(next, this.center)) this._centerControllable.write([c.lng, c.lat]);
        const z = this.instance.getZoom();
        if (z !== this.zoom) this._zoomControllable.write(z);
      });
      this.instance.on('zoomend', (e: any) => {
        this.dispatchEvent(new CustomEvent<MapEventType['zoomend']>("zoomend", {
          detail: e,
          bubbles: false,
          composed: false
        }));
        if (e.rozieProgrammatic || this.suppressEcho) return;
        const z = this.instance.getZoom();
        if (z !== this.zoom) this._zoomControllable.write(z);
      });
      this.instance.on('rotateend', (e: any) => {
        this.dispatchEvent(new CustomEvent<MapEventType['rotateend']>("rotateend", {
          detail: e,
          bubbles: false,
          composed: false
        }));
        if (e.rozieProgrammatic || this.suppressEcho) return;
        const b = this.instance.getBearing();
        if (b !== this.bearing) this._bearingControllable.write(b);
      });
      this.instance.on('pitchend', (e: any) => {
        this.dispatchEvent(new CustomEvent<MapEventType['pitchend']>("pitchend", {
          detail: e,
          bubbles: false,
          composed: false
        }));
        if (e.rozieProgrammatic || this.suppressEcho) return;
        const p = this.instance.getPitch();
        if (p !== this.pitch) this._pitchControllable.write(p);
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
        if (Math.abs(c.lng - this.center[0]) > 1e-9 || Math.abs(c.lat - this.center[1]) > 1e-9) {
          this._centerControllable.write([c.lng, c.lat]);
        }
        const z = created.getZoom();
        if (Math.abs(z - this.zoom) > 1e-9) this._zoomControllable.write(z);
        const b = created.getBearing();
        if (Math.abs(b - this.bearing) > 1e-9) this._bearingControllable.write(b);
        const p = created.getPitch();
        if (Math.abs(p - this.pitch) > 1e-9) this._pitchControllable.write(p);
      });

      // ─── mount-once custom CONTROL portal slot ──────────────────────────────
      if (this.control !== undefined) {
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
      this.reconcileMarkers(this.markers);
      this.reconcilePopups(this.popups);
      this.reconcileInteractive(this.interactiveLayerIds);

      // sources/layers apply from the `style.load` listener above (styleReady gate).
    }
  }

  updated(changedProperties: Map<string, unknown>): void {
    if (this.__rozieFirstUpdateDone && (changedProperties.has('mapStyle'))) { const __watchVal = (() => this.mapStyle)(); ((v: any) => {
      if (!this.instance) return;
      const opts = this.options;
      const next = v ?? (opts ? opts.style : undefined) ?? this.DEFAULT_STYLE;
      const key = this.keyOf(next);
      if (this.sameKey(key, this.lastStyleKey)) return;
      this.lastStyleKey = key;
      this.instance.setStyle(next);
    })(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('minZoom'))) { const __watchVal = (() => this.minZoom)(); ((v: any) => {
      if (this.instance && typeof v === 'number') this.instance.setMinZoom(v);
    })(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('maxZoom'))) { const __watchVal = (() => this.maxZoom)(); ((v: any) => {
      if (this.instance && typeof v === 'number') this.instance.setMaxZoom(v);
    })(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('maxBounds'))) { const __watchVal = (() => this.maxBounds)(); ((v: any) => {
      if (!this.instance) return;
      const next = v || null;
      const key = this.keyOf(next);
      if (this.sameKey(key, this.lastMaxBoundsKey)) return;
      this.lastMaxBoundsKey = key;
      this.instance.setMaxBounds(next);
    })(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('markers'))) { const __watchVal = (() => this.markers)(); ((v: any) => this.reconcileMarkers(v))(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('popups'))) { const __watchVal = (() => this.popups)(); ((v: any) => this.reconcilePopups(v))(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('sources'))) { const __watchVal = (() => this.sources)(); (() => this.applyLayers())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('layers'))) { const __watchVal = (() => this.layers)(); (() => this.applyLayers())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('interactiveLayerIds'))) { const __watchVal = (() => this.interactiveLayerIds)(); ((v: any) => this.reconcileInteractive(v))(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('controls'))) { const __watchVal = (() => this.controls)(); (() => this.applyControls(false))(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('dragPan'))) { const __watchVal = (() => this.dragPan)(); (() => this.applyInteractionToggles())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('dragRotate'))) { const __watchVal = (() => this.dragRotate)(); (() => this.applyInteractionToggles())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('scrollZoom'))) { const __watchVal = (() => this.scrollZoom)(); (() => this.applyInteractionToggles())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('doubleClickZoom'))) { const __watchVal = (() => this.doubleClickZoom)(); (() => this.applyInteractionToggles())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('boxZoom'))) { const __watchVal = (() => this.boxZoom)(); (() => this.applyInteractionToggles())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('keyboard'))) { const __watchVal = (() => this.keyboard)(); (() => this.applyInteractionToggles())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('touchZoomRotate'))) { const __watchVal = (() => this.touchZoomRotate)(); (() => this.applyInteractionToggles())(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('touchPitch'))) { const __watchVal = (() => this.touchPitch)(); (() => this.applyInteractionToggles())(); }
    this.__rozieFirstUpdateDone = true;
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    queueMicrotask(() => {
      if (this.isConnected || this._rozieTornDown) return;
      this._rozieTornDown = true;
      for (const container of this._portalContainers) render(nothing, container);
      this._portalContainers.clear();
      for (const fn of this._disconnectCleanups) fn();
      this._disconnectCleanups = [];
      this.__rozieWatchInitial_0 = true;
      this.__rozieWatchInitial_1 = true;
      this.__rozieWatchInitial_2 = true;
      this.__rozieWatchInitial_3 = true;
      this.__rozieWatchInitial_12 = true;
      this.__rozieWatchInitial_13 = true;
    });
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    super.attributeChangedCallback(name, old, value);
    if (name === 'center') this._centerControllable.notifyAttributeChange(value as unknown as MapLibreLngLat);
    if (name === 'zoom') this._zoomControllable.notifyAttributeChange(value === null ? 1 : Number(value));
    if (name === 'bearing') this._bearingControllable.notifyAttributeChange(value === null ? 0 : Number(value));
    if (name === 'pitch') this._pitchControllable.notifyAttributeChange(value === null ? 0 : Number(value));
  }

  render() {
    return html`
<div class="rozie-maplibre" ${rozieSpread(this.$attrs)} ${rozieListeners(this.$listeners)} data-rozie-ref="containerEl" data-rozie-s-f1ee1082></div>

<slot></slot>

<slot name="marker"></slot>

<slot name="popup"></slot>

<slot name="control"></slot>
`;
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
  reportError = (err: any, key: any, id: any) => this.dispatchEvent(new CustomEvent<MapLibreErrorPayload>("error", {
  detail: {
    type: 'error',
    error: err,
    [key]: id
  },
  bubbles: false,
  composed: false
}));

  // MAP-LEVEL pointer payload: `features` is filled by hit-testing the interactive
  // layers under the pointer (the documented contract of `interactiveLayerIds`). The
  // layer-scoped mapMouseenter / mapMouseleave keep the engine's own `e.features`.
  mapPayload = (e: any) => {
  let features = [];
  if (this.instance && e && e.point) {
    const ids = (Array.isArray(this.interactiveLayerIds) ? this.interactiveLayerIds : []).filter((id: any) => id && this.instance.getLayer(id));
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
  if (!this.instance) return;
  const list = Array.isArray(this.controls) ? this.controls : [];
  const key = this.keyOf(list);
  if (!force && this.sameKey(key, this.lastControlsKey)) return;
  this.lastControlsKey = key;
  for (const c of this.controlInstances as any) this.instance.removeControl(c);
  this.controlInstances = [];
  const wantsAttribution = list.some((s: any) => s && (s === 'attribution' || s.type === 'attribution'));
  const attributionOpt = this.options ? this.options.attributionControl : undefined;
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
  set('dragPan', this.dragPan);
  set('dragRotate', this.dragRotate);
  set('scrollZoom', this.scrollZoom);
  set('doubleClickZoom', this.doubleClickZoom);
  set('boxZoom', this.boxZoom);
  set('keyboard', this.keyboard);
  set('touchZoomRotate', this.touchZoomRotate);
  set('touchPitch', this.touchPitch);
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
  const mergedSources = mergeById(this.sources, this._sourceReg.value);
  const mergedLayers = mergeById(this.layers, this._layerReg.value);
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
    this.dispatchEvent(new CustomEvent<MapLibreMarkerDragendPayload>("marker-dragend", {
      detail: {
        id: rec.data.id,
        index: rec.index,
        lngLat: {
          lng: ll.lng,
          lat: ll.lat
        }
      },
      bubbles: false,
      composed: false
    }));
  });
  return engine;
};

  reconcileMarkers = (list: any) => {
  if (!this.instance) return;
  if (!(this.marker !== undefined)) return;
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
  rec.onClose = () => this.dispatchEvent(new CustomEvent<MapLibrePopupClosePayload>("popup-close", {
    detail: {
      id: rec.data.id,
      index: rec.index
    },
    bubbles: false,
    composed: false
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
  if (!(this.popup !== undefined)) return;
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
    const enter = (e: any) => this.dispatchEvent(new CustomEvent<MapLibrePointerPayload>("map-mouseenter", {
      detail: this.payload(e),
      bubbles: false,
      composed: false
    }));
    const leave = (e: any) => this.dispatchEvent(new CustomEvent<MapLibrePointerPayload>("map-mouseleave", {
      detail: this.payload(e),
      bubbles: false,
      composed: false
    }));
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
  getMap(): MapLibreMap | null;
  getMap() {
    return this.instance;
  }

  flyTo(options: FlyToOptions): void;
  flyTo(opts: any) {
    if (this.instance) this.instance.flyTo(opts);
  }

  easeTo(options: EaseToOptions): void;
  easeTo(opts: any) {
    if (this.instance) this.instance.easeTo(opts);
  }

  jumpTo(options: JumpToOptions): void;
  jumpTo(opts: any) {
    if (this.instance) this.instance.jumpTo(opts);
  }

  fitBounds(bounds: LngLatBoundsLike, options?: FitBoundsOptions): void;
  fitBounds(bounds: any, opts: any) {
    if (this.instance) this.instance.fitBounds(bounds, opts);
  }

  // LngLat#toArray() is exactly `[lng, lat]` (and, `instance` being an untyped null-let, is not
  // inferred as `number[]` — which would conflict with the `MapLibreLngLat` signature).
  getCenter(): MapLibreLngLat | null;
  getCenter() {
    if (!this.instance) return null;
    const c = this.instance.getCenter();
    return c.toArray();
  }

  getZoom(): number | null;
  getZoom() {
    return this.instance ? this.instance.getZoom() : null;
  }

  resize(): void;
  resize() {
    if (this.instance) this.instance.resize();
  }

  queryRenderedFeatures(geometryOrOptions?: PointLike | [PointLike, PointLike] | QueryRenderedFeaturesOptions, options?: QueryRenderedFeaturesOptions): MapGeoJSONFeature[];
  queryRenderedFeatures(geometry: any, options: any) {
    return this.instance ? this.instance.queryRenderedFeatures(geometry, options) : [];
  }

  project(lngLat: LngLatLike): Point | null;
  project(lngLat: any) {
    return this.instance ? this.instance.project(lngLat) : null;
  }

  unproject(point: PointLike): LngLat | null;
  unproject(point: any) {
    return this.instance ? this.instance.unproject(point) : null;
  }

  getBounds(): LngLatBounds | null;
  getBounds() {
    return this.instance ? this.instance.getBounds() : null;
  }

  zoomIn(options?: AnimationOptions): void;
  zoomIn(opts: any) {
    if (this.instance) this.instance.zoomIn(opts);
  }

  zoomOut(options?: AnimationOptions): void;
  zoomOut(opts: any) {
    if (this.instance) this.instance.zoomOut(opts);
  }

  panBy(offset: PointLike, options?: EaseToOptions): void;
  panBy(offset: any, opts: any) {
    if (this.instance) this.instance.panBy(offset, opts);
  }

  get center(): MapLibreLngLat { return this._centerControllable.read(); }
  set center(v: MapLibreLngLat) { this._centerControllable.notifyPropertyWrite(v); }
  get zoom(): number { return this._zoomControllable.read(); }
  set zoom(v: number) { this._zoomControllable.notifyPropertyWrite(v); }
  get bearing(): number { return this._bearingControllable.read(); }
  set bearing(v: number) { this._bearingControllable.notifyPropertyWrite(v); }
  get pitch(): number { return this._pitchControllable.read(); }
  set pitch(v: number) { this._pitchControllable.notifyPropertyWrite(v); }

  addEventListener<K extends keyof RozieMapLibreEventMap>(type: K, listener: (this: MapLibre, ev: RozieMapLibreEventMap[K]) => any, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, listener, options);
  }
  removeEventListener<K extends keyof RozieMapLibreEventMap>(type: K, listener: (this: MapLibre, ev: RozieMapLibreEventMap[K]) => any, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void {
    super.removeEventListener(type, listener, options);
  }

  /**
   * Plan 14-05 — cross-framework attribute fallthrough source. Reads the
   * host custom element's attributes on each call so a consumer-side bound
   * attribute flows through on every render. The `rozieSpread` directive
   * (D-02) does the cross-render diff downstream.
   *
   * Phase 15 follow-up Bug A — declared-prop attribute names are filtered
   * out so `$attrs` returns "rest after declared props" (semantic parity
   * with React/Vue/Svelte/Solid/Angular). Both Lit attribute-naming
   * forms are folded into the skip set: kebab-case for model props
   * (explicit `attribute:`) AND lowercased property name (Lit's default).
   *
   * command-palette-per-level-virtual / portal-through-portal cluster —
   * `data-rozie-ref` is ALWAYS skipped too (a reserved compiler bookkeeping
   * attribute, never a consumer prop) so a parent-assigned `ref=` on this
   * component's own host tag can never clobber this component's OWN
   * internal `data-rozie-ref` ref markers via fallthrough re-application.
   */
  private get $attrs(): Record<string, string> {
    const __skip = new Set<string>(['data-rozie-ref', 'center', 'zoom', 'bearing', 'pitch', 'map-style', 'mapstyle', 'min-zoom', 'minzoom', 'max-zoom', 'maxzoom', 'max-bounds', 'maxbounds', 'bounds', 'fit-bounds-options', 'fitboundsoptions', 'drag-pan', 'dragpan', 'drag-rotate', 'dragrotate', 'scroll-zoom', 'scrollzoom', 'double-click-zoom', 'doubleclickzoom', 'box-zoom', 'boxzoom', 'keyboard', 'touch-zoom-rotate', 'touchzoomrotate', 'touch-pitch', 'touchpitch', 'markers', 'popups', 'sources', 'layers', 'interactive-layer-ids', 'interactivelayerids', 'controls', 'options']);
    const out: Record<string, string> = {};
    for (const a of Array.from(this.attributes)) {
      if (__skip.has(a.name)) continue;
      out[a.name] = a.value;
    }
    return out;
  }

  /**
   * Phase 15 D-19 — consumer-passed listener cluster placeholder.
   * Lit attaches event listeners directly on the host element via
   * `addEventListener` (no per-instance prop rest binding), so the
   * runtime value is undefined; the `rozieListeners` directive's
   * nullish coercion (`obj ?? {}`) handles the no-op cleanly.
   * The declaration exists to satisfy `tsc --noEmit` on consumer
   * projects with strict mode — bare `$listeners` in `render()`
   * would otherwise raise TS2304 (Cannot find name).
   */
  private get $listeners(): Record<string, EventListener> | undefined {
    return undefined;
  }
}

injectGlobalStyles('rozie-map-libre-13ad46d2-global', `
.rozie-maplibre .rozie-maplibre-marker {
    cursor: pointer;
  }
.rozie-maplibre .rozie-maplibre-control {
    display: flex;
    flex-direction: column;
  }
`);
