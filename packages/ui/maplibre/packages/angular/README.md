# @rozie-ui/maplibre-angular

Idiomatic **angular** `MapLibre` — a cross-framework interactive map component compiled from one [Rozie](https://github.com/One-Learning-Community/rozie.js) source wrapping [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/). The camera is two-way bound across `center`/`zoom`/`bearing`/`pitch`; `center` is `[lng, lat]` (lng FIRST). This package is generated; do not edit `src/` by hand.

## Install

```bash
npm i @rozie-ui/maplibre-angular
```

Peer dependencies: the `maplibre-gl` engine (`^5`) + `@angular/core + @angular/common`. Install them alongside this package.

Also installed: `@rozie/runtime-angular` — Rozie's small, tree-shaken runtime helper package (controllable state, keyboard navigation, event modifiers, and safe interpolation). It arrives as a regular dependency, so npm pulls it for you. Your bundler keeps only the helpers this component actually uses — typically a few hundred bytes to a few KB, minified and gzipped. [What's in it and what it costs](https://github.com/One-Learning-Community/rozie.js/blob/main/docs/guide/output-and-runtime.md).

Import the engine CSS once at your app entry (the scoped component `<style>` cannot reach the engine-rendered control/popup/marker DOM):

```ts
import 'maplibre-gl/dist/maplibre-gl.css';
```

## Usage

```ts
import { Component } from '@angular/core';
import { MapLibre, type MapLibrePointerPayload } from '@rozie-ui/maplibre-angular';
// Add 'maplibre-gl/dist/maplibre-gl.css' to your global styles.

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [MapLibre],
  template: `
    <div style="height: 400px">
      <rozie-map-libre
        [(center)]="center"
        [(zoom)]="zoom"
        [controls]="['navigation', 'scale']"
        (mapClick)="onMapClick($event)"
      />
    </div>
  `,
})
export class DemoComponent {
  center: [number, number] = [0, 0];
  zoom = 2;
  onMapClick(e: MapLibrePointerPayload) { console.log(e.lngLat); }
}
```

## Declarative sources and layers

The package also exports the `Source` and `Layer` child components. Nest a `Layer` inside a `Source` and it binds to that source; a `Layer` placed directly under the map takes a `source` id instead. They work alongside the `sources` / `layers` config-array props:

```ts
import { Component } from '@angular/core';
import { MapLibre, Source, Layer } from '@rozie-ui/maplibre-angular';

@Component({
  selector: 'app-points',
  standalone: true,
  imports: [MapLibre, Source, Layer],
  template: `
    <rozie-map-libre [center]="[0, 0]" [zoom]="2">
      <rozie-source id="pts" [spec]="geojsonSource">
        <rozie-layer id="circles" type="circle" [paint]="{ 'circle-radius': 5 }" />
      </rozie-source>
    </rozie-map-libre>
  `,
})
export class PointsComponent {
  geojsonSource = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
}
```

`Source` takes `id` and `spec` (a `SourceSpecification`). `Layer` takes `id`, `type`, `paint`, `layout`, `source` (flat shape), `sourceLayer` (vector sources), `filter`, `minzoom`, `maxzoom`, `metadata` and `beforeId`. Changing a `Source` / `Layer` `id` moves its registration.

## Props

| Name | Type | Default | Two-way (model) | Required | Description |
| --- | --- | --- | :---: | :---: | --- |
| `center` | `Array` | `[…]` | ✓ |  | The map center as `[lng, lat]` — **longitude first** (MapLibre's convention, not Leaflet's `[lat, lng]`). Two-way: panning the map writes the new center back through the model path (echo-guarded), and a consumer write `easeTo`s the live map. The `moveend` echo reads `getCenter()` as `[lng, lat]`. |
| `zoom` | `Number` | `1` | ✓ |  | The zoom level. Two-way: scroll / pinch writes the new zoom back, and a consumer write `easeTo`s the camera. Echo-guarded against the wrapper's own programmatic moves. |
| `bearing` | `Number` | `0` | ✓ |  | The map rotation (bearing) in degrees. Two-way via the `rotateend` echo and the `easeTo` reconcile. |
| `pitch` | `Number` | `0` | ✓ |  | The map tilt (pitch) in degrees. Two-way via the `pitchend` echo and the `easeTo` reconcile. |
| `mapStyle` | `unknown` | `undefined` |  |  | The map style — a `StyleSpecification` object **or** a style-URL string. Named `mapStyle` (not `style`) because `style` is a reserved attribute across the targets — `react-map-gl` and `vue-maplibre-gl` use the same name for the same reason. Defaults to MapLibre's official no-token demo tiles, so the component "just works" with zero config. Changing it calls `setStyle` (skipped when the new value has the same content) and your `sources` / `layers` are re-applied on the style's `style.load`, so they survive the swap. |
| `minZoom` | `Number` | `0` |  |  | Minimum zoom level. Applied at construction and via `setMinZoom` on change. |
| `maxZoom` | `Number` | `22` |  |  | Maximum zoom level. Applied at construction and via `setMaxZoom` on change. |
| `maxBounds` | `unknown` | `undefined` |  |  | A `LngLatBoundsLike` the camera is constrained to. Applied via `setMaxBounds` on change (pass `undefined` to clear). |
| `bounds` | `unknown` | `undefined` |  |  | **Construction-only** initial fit — a `LngLatBoundsLike` the map fits to on mount (overrides `center` / `zoom` when set). Pair with `fitBoundsOptions`. The fitted camera is written back into the bound `center` / `zoom` models right after mount. |
| `fitBoundsOptions` | `Object` | `{}` |  |  | **Construction-only** options for the initial `bounds` fit (padding, max-zoom, etc.). |
| `dragPan` | `Boolean` | `true` |  |  | Toggle drag-to-pan. Applied at construction and reconciled live via the handler's `enable()` / `disable()`. |
| `dragRotate` | `Boolean` | `true` |  |  | Toggle right-drag / ctrl-drag rotation. Applied at construction and reconciled live. |
| `scrollZoom` | `Boolean` | `true` |  |  | Toggle scroll-wheel zoom. Applied at construction and reconciled live. |
| `doubleClickZoom` | `Boolean` | `true` |  |  | Toggle double-click zoom. Applied at construction and reconciled live. |
| `boxZoom` | `Boolean` | `true` |  |  | Toggle shift-drag box zoom. Applied at construction and reconciled live. |
| `keyboard` | `Boolean` | `true` |  |  | Toggle keyboard navigation. Applied at construction and reconciled live. |
| `touchZoomRotate` | `Boolean` | `true` |  |  | Toggle touch pinch-zoom + rotate. Applied at construction and reconciled live. |
| `touchPitch` | `Boolean` | `true` |  |  | Toggle two-finger touch pitch. Applied at construction and reconciled live. |
| `markers` | `Array` | `[]` |  |  | The marker data that drives the reactive multi-instance `marker` slot — one entry per marker (`{ lng, lat, id?, anchor?, offset?, draggable?, ... }`). One portal handle mounts per entry; changing the array reconciles markers keep / update / dispose with no remount (position, offset and draggable update in place; an anchor change swaps the engine marker under the same slot content). Controlled semantics: a draggable marker emits `markerDragend` with `{ id, index, lngLat }` — write the new position back into the entry, or the next reconcile restores the array value. Replace the array rather than mutating it in place (Vue / Svelte watch it shallowly). Only meaningful when the `marker` slot is filled. |
| `popups` | `Array` | `[]` |  |  | The popup data that drives the reactive multi-instance `popup` slot — one entry per popup (`{ lng, lat, id?, anchor?, offset?, closeButton?, closeOnClick?, ... }`). One portal handle mounts per entry. Controlled semantics: closing a popup (its X button, or `closeOnClick`) emits `popupClose` with `{ id, index }` and leaves the entry in place, closed — remove the entry from the array to keep it closed; re-supplying the array reopens a closed entry. Replace the array rather than mutating it in place (Vue / Svelte watch it shallowly). Only meaningful when the `popup` slot is filled. |
| `sources` | `Array` | `[]` |  |  | Declarative GeoJSON / vector / raster sources — `[{ id, spec }]` (or a bare `SourceSpecification` carrying an `id`). Reconciled into the live style once it has loaded (`style.load`): a new id is added; a GeoJSON source gets `setData` only when its `data` **reference** changes; any other spec change (a vector `tiles` / `maxzoom`, a GeoJSON `cluster` option, ...) removes the source and its dependent layers and re-adds them; a removed id is removed (its layers first). A source with no `spec` / no `type` yet is skipped; a malformed one surfaces through `error` and never aborts the rest. Replace the array (or the `data` object) rather than mutating it in place — Vue / Svelte watch it shallowly. The config-array authoring shape for sources; declarative `<Source>` / `<Layer>` children are the alternative shape (both feed the same registry). |
| `layers` | `Array` | `[]` |  |  | Declarative layers — `LayerSpecification[]` (each with an `id`; the standard `'source-layer'`, `filter`, `minzoom`, `maxzoom` and `metadata` keys are honored, and `beforeId` controls draw order). Reconciled into the live style once it has loaded: a new layer is added; an existing one gets its changed `paint` / `layout` keys set (removed keys reset), `setFilter`, `setLayerZoomRange` and `moveLayer` as needed; a `type` / `source` / `source-layer` / `metadata` change removes and re-adds it at the same position; a removed layer is removed. Replace the array rather than mutating it in place — Vue / Svelte watch it shallowly. |
| `interactiveLayerIds` | `Array` | `[]` |  |  | Layer ids that are interactive: their feature `mouseenter` / `mouseleave` fire the `mapMouseenter` / `mapMouseleave` events (populating `e.features`), and the four map-level pointer events (`mapClick` / `mapDblclick` / `mapContextmenu` / `mapMousemove`) fill their `features` payload by hit-testing exactly these layers under the pointer (`[]` when none are set or none exist yet). Registered / unregistered per id on change. |
| `controls` | `Array` | `[]` |  |  | Standard map controls — strings (`'navigation'` / `'geolocate'` / `'scale'` / `'fullscreen'` / `'attribution'`) or `{ type, position?, options? }` objects. The wrapper adds the default attribution control itself, so listing `'attribution'` **replaces** it (one control, not two; `options.attributionControl: false` removes the default). Reconciled (remove-all + re-add) only when the controls deeply change — an inline literal re-created on every render is a no-op. |
| `options` | `Object` | `{}` |  |  | The raw `MapOptions` passthrough — **construction-only**, spread into the `Map` constructor. A curated prop that differs from its declared default wins over the same `options` key; a curated prop left at its default does not (so `options: { dragRotate: false }` stays disabled). The MapLibre analog of an options bag for anything the curated surface doesn't special-case. |

## Events

| Event | Description |
| --- | --- |
| `error` | The map hit an error. Either the engine `ErrorEvent` (tile or style load failure, ...), or `{ type: "error", error, sourceId }` / `{ type: "error", error, layerId }` when the wrapper's own `sources` / `layers` reconcile caught a malformed spec — the rest of the reconcile still runs. |
| `markerDragend` | A draggable marker was dropped. Payload `{ id, index, lngLat: { lng, lat } }`. Controlled usage: write the new position back into the `markers` entry, or the next reconcile restores the array value. |
| `popupClose` | A popup was closed by the user (its X button or `closeOnClick`). Payload `{ id, index }`. The entry stays in `popups`, closed; remove it to keep it closed (re-supplying the array reopens it). Never fires for removals the wrapper makes itself. |
| `mapMouseenter` | The pointer entered a feature of an `interactiveLayerIds` layer. Payload `{ lngLat, point, features, originalEvent }` with the engine's own `features`. |
| `mapMouseleave` | The pointer left a feature of an `interactiveLayerIds` layer. Payload `{ lngLat, point, features, originalEvent }`. |
| `load` | The map's style and initial resources finished loading. Payload: the engine event. |
| `idle` | The map settled: no pending transitions, all tiles loaded. Payload: the engine event. |
| `move` | The camera is moving; fires continuously during a pan / zoom / rotate / pitch. Payload: the engine event. (The continuous `zoom` and `pitch` events are not emitted: they would collide with the `zoom` / `pitch` models. Use the models, `zoomend` or `pitchend`.) |
| `rotate` | The bearing is changing; fires continuously during a rotation. Payload: the engine event. |
| `mapDragstart` | A drag-pan started (engine `dragstart`, `map`-prefixed so it cannot collide with the native HTML5 `dragstart` bubbling out of draggable marker content). Payload: the engine event. |
| `mapDrag` | The map is being drag-panned (engine `drag`, `map`-prefixed like `mapDragstart`). Fires continuously. Payload: the engine event. |
| `mapDragend` | A drag-pan ended (engine `dragend`, `map`-prefixed like `mapDragstart`). Payload: the engine event. |
| `mapClick` | The map was clicked. Payload `{ lngLat, point, features, originalEvent }`; `features` is filled by hit-testing the `interactiveLayerIds` layers under the pointer (`[]` when none are set). |
| `mapDblclick` | The map was double-clicked. Payload `{ lngLat, point, features, originalEvent }`; `features` filled from `interactiveLayerIds` like `mapClick`. |
| `mapContextmenu` | The map was right-clicked. Payload `{ lngLat, point, features, originalEvent }`; `features` filled from `interactiveLayerIds` like `mapClick`. |
| `mapMousemove` | The pointer moved over the map. Payload `{ lngLat, point, features, originalEvent }`; `features` filled from `interactiveLayerIds` like `mapClick`. |
| `styledata` | The map's style data loaded or changed. Payload: the engine event. |
| `sourcedata` | One of the map's sources loaded or changed. Payload: the engine event. |
| `moveend` | A camera move ended. Payload: the engine event. Also drives the two-way `center` / `zoom` models (echo-guarded). |
| `zoomend` | A zoom change ended. Payload: the engine event. Drives the two-way `zoom` model. |
| `rotateend` | A rotation ended. Payload: the engine event. Drives the two-way `bearing` model. |
| `pitchend` | A pitch change ended. Payload: the engine event. Drives the two-way `pitch` model. |

## Imperative handle

Beyond props, the component exposes imperative methods (declared once in the Rozie source via `$expose`). Grab a handle with the native ref mechanism and call them directly:

```ts
@Component({ /* ... */ })
export class DemoComponent {
  @ViewChild(MapLibre) map!: MapLibre;  // or the viewChild() signal
  fly() { this.map.flyTo({ center: [-74.5, 40], zoom: 9 }); }
  raw() { return this.map.getMap(); }
}
```

| Method | Description |
| --- | --- |
| `getMap` | Return the underlying MapLibre GL `Map` instance for direct API access (the engine escape hatch). |
| `flyTo` | Animate the camera along a curved flight path — `flyTo(opts)` (MapLibre `FlyToOptions`). |
| `easeTo` | Animate the camera with an eased transition — `easeTo(opts)` (MapLibre `EaseToOptions`). |
| `jumpTo` | Move the camera instantly with no animation — `jumpTo(opts)` (MapLibre `JumpToOptions`). |
| `fitBounds` | Pan and zoom to contain the given bounds — `fitBounds(bounds, opts)`. |
| `getCenter` | Return the current map center as `[lng, lat]` (lng FIRST), or null before mount. |
| `getZoom` | Return the current zoom level as a number, or null before mount. |
| `resize` | Re-read the container size and resize the map — call after a layout change reveals the container. |
| `queryRenderedFeatures` | Hit-test rendered features at a point/box (or the whole viewport) — `queryRenderedFeatures(geometry?, options?)`. Click-to-inspect, selection, custom tooltips. `[]` before mount. |
| `project` | Project a geographic `[lng, lat]` / `LngLat` to pixel `{ x, y }` container coordinates — for positioning framework DOM overlays. null before mount. |
| `unproject` | Unproject pixel `[x, y]` / `Point` container coordinates back to a geographic `LngLat`. null before mount. |
| `getBounds` | Return the current visible viewport as a `LngLatBounds` (lazy-fetch data for the live view) — distinct from the construction-only `bounds` prop. null before mount. |
| `zoomIn` | Increase the zoom by one level with animation — `zoomIn(opts?)` (for a consumer’s own zoom control). |
| `zoomOut` | Decrease the zoom by one level with animation — `zoomOut(opts?)`. |
| `panBy` | Pan the map by a pixel offset — `panBy([x, y], opts?)` — not expressible through the absolute-center model. |

## Slots

| Slot | Params |
| --- | --- |
| (default) |  |
| marker | marker, index |
| popup | popup, index |
| control | map |
