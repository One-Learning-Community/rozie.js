# MapLibre — the cross-framework interactive map

`MapLibre` is Rozie's data-bound port of [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/) — the open-source (BSD-3) WebGL map engine, the community fork of Mapbox GL JS v1. The per-framework ecosystem is **uneven**: [react-map-gl / @vis.gl/react-maplibre](https://visgl.github.io/react-map-gl/) is deep, [@indoorequal/vue-maplibre-gl](https://indoorequal.github.io/vue-maplibre-gl/), [svelte-maplibre-gl](https://svelte-maplibre-gl.mierune.dev/) and [@maplibre/ngx-maplibre-gl](https://maplibre.org/ngx-maplibre-gl/) are solid — but **Solid has only a stale/Mapbox-first option and Lit has no real wrapper at all**. Rozie ships the same `<MapLibre>` (same props, events, two-way camera bindings, and imperative handle) in React, Vue, Svelte, Angular, Solid, and Lit. See the [MapLibre libraries comparison](/components/maplibre-comparison) for the full per-framework matrix.

This page is the **show-and-tell**: the API surface, per-framework quick starts, the 22 map events, the four two-way camera bindings, the imperative handle, the consumer-extensible `:sources` / `:layers` / `:options` passthroughs, and the per-target recipe for the reactive `marker` / `popup` portal slots and the mount-once `control` slot.

The full source for `MapLibre.rozie` lives in the [`@rozie-ui/maplibre` package](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/maplibre/src/MapLibre.rozie).

<PublishedTargetsNotice family="maplibre" :published="['solid']" />

## The `@rozie-ui/maplibre` packages

`MapLibre` is designed to ship as six pre-compiled, per-framework packages, but today only `@rozie-ui/maplibre-solid` is on npm — the rest are still in dogfooding. Install the published one for real use; the other rows below link to their workspace README for review:

| Package | Install | README |
| --- | --- | --- |
| `@rozie-ui/maplibre-react` | *not yet published (dogfooding)* | [react/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/maplibre/packages/react/README.md) |
| `@rozie-ui/maplibre-vue` | *not yet published (dogfooding)* | [vue/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/maplibre/packages/vue/README.md) |
| `@rozie-ui/maplibre-svelte` | *not yet published (dogfooding)* | [svelte/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/maplibre/packages/svelte/README.md) |
| `@rozie-ui/maplibre-angular` | *not yet published (dogfooding)* | [angular/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/maplibre/packages/angular/README.md) |
| `@rozie-ui/maplibre-solid` | `npm i @rozie-ui/maplibre-solid` | [solid/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/maplibre/packages/solid/README.md) |
| `@rozie-ui/maplibre-lit` | *not yet published (dogfooding)* | [lit/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/maplibre/packages/lit/README.md) |

Each package carries the **`maplibre-gl` engine peer** (`^5`) plus its framework peer (`react + react-dom`, `vue`, `svelte`, `@angular/core + @angular/common`, `solid-js`, or `lit + @lit/context + @lit-labs/preact-signals + @preact/signals-core`). Install the engine peer alongside the framework package — today that's only the Solid package (see the notice above):

```bash
npm i @rozie-ui/maplibre-solid maplibre-gl
```

You must **import the engine CSS once** at your app entry. The component's scoped `<style>` cannot reach the engine-rendered control / popup / marker DOM (that DOM never carries Rozie's `[data-rozie-s-*]` scope attribute), so the base MapLibre styles come from the engine's own stylesheet:

```ts
import 'maplibre-gl/dist/maplibre-gl.css';
```

…or `<link>` the CDN copy in your `index.html`. Anything the curated prop surface doesn't special-case (custom data sources, styled layers, the full `MapOptions` bag) comes through the first-class `:sources` / `:layers` / `:options` passthroughs — MapLibre's own config shapes.

## Quick start

The camera is two-way bound across **four** model props — `center`, `zoom`, `bearing`, and `pitch`. Panning or zooming the map writes the new camera back through those model paths (echo-guarded so a programmatic move doesn't ping-pong); a consumer write reflects into the live map. **`center` is `[lng, lat]` — longitude FIRST** (MapLibre's convention, *not* Leaflet's `[lat, lng]`). The map style comes through `:map-style` (the prop is `mapStyle`, **not** `style` — a reserved attribute across the targets).

### React

```tsx
import { useState } from 'react';
import { MapLibre } from '@rozie-ui/maplibre-react';
import 'maplibre-gl/dist/maplibre-gl.css';

export function Demo() {
  const [center, setCenter] = useState<[number, number]>([-74.5, 40]);
  const [zoom, setZoom] = useState(9);
  return (
    <div style={{ height: 400 }}>
      <MapLibre
        center={center}
        onCenterChange={(c) => setCenter(c as [number, number])}
        zoom={zoom}
        onZoomChange={setZoom}
        controls={['navigation', 'scale']}
        onMapClick={(e) => console.log(e.lngLat)}
      />
    </div>
  );
}
```

### Vue

```vue
<script setup lang="ts">
import { ref } from 'vue';
import MapLibre from '@rozie-ui/maplibre-vue';
import 'maplibre-gl/dist/maplibre-gl.css';

const center = ref<[number, number]>([-74.5, 40]);
const zoom = ref(9);
</script>

<template>
  <div style="height: 400px">
    <MapLibre
      v-model:center="center"
      v-model:zoom="zoom"
      :controls="['navigation', 'scale']"
      @map-click="(e) => console.log(e.lngLat)"
    />
  </div>
</template>
```

### Svelte

```svelte
<script lang="ts">
  import MapLibre from '@rozie-ui/maplibre-svelte';
  import 'maplibre-gl/dist/maplibre-gl.css';

  let center = $state<[number, number]>([-74.5, 40]);
  let zoom = $state(9);
</script>

<div style="height: 400px">
  <MapLibre
    bind:center
    bind:zoom
    controls={['navigation', 'scale']}
    onmapclick={(e) => console.log(e.lngLat)}
  />
</div>
```

### Angular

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
  center: [number, number] = [-74.5, 40];
  zoom = 9;
  onMapClick(e: MapLibrePointerPayload) { console.log(e.lngLat); }
}
```

### Solid

```tsx
import { createSignal } from 'solid-js';
import { MapLibre } from '@rozie-ui/maplibre-solid';
import 'maplibre-gl/dist/maplibre-gl.css';

export function Demo() {
  const [center, setCenter] = createSignal<[number, number]>([-74.5, 40]);
  const [zoom, setZoom] = createSignal(9);
  return (
    <div style={{ height: '400px' }}>
      <MapLibre
        center={center()}
        onCenterChange={(c) => setCenter(c as [number, number])}
        zoom={zoom()}
        onZoomChange={setZoom}
        controls={['navigation', 'scale']}
        onMapClick={(e) => console.log(e.lngLat)}
      />
    </div>
  );
}
```

### Lit

```ts
import '@rozie-ui/maplibre-lit';
import 'maplibre-gl/dist/maplibre-gl.css';

// <rozie-map-libre> is a custom element. Bind `center`/`zoom` as properties
// and listen for `center-change`/`zoom-change` (the two-way change channels).
const el = document.querySelector('rozie-map-libre');
el.center = [-74.5, 40];
el.zoom = 9;
el.controls = ['navigation', 'scale'];
el.addEventListener('center-change', (e) => { el.center = e.detail; });
el.addEventListener('map-click', (e) => console.log(e.detail.lngLat));
```

## API

### Props

The four camera props (`center` / `zoom` / `bearing` / `pitch`) are **two-way** (bind with `r-model` / `v-model` / `bind:` / `[(…)]` / `onXChange`). `options`, `bounds` and `fitBoundsOptions` are **construction-only**: they are read once when the map is created (`bounds` then writes the fitted camera back into the `center` / `zoom` models right after mount). Every other prop reconciles into the live map on change — no remount. `sources`, `layers`, `markers`, `popups` and `controls` reconcile by content: Vue and Svelte watch them shallowly, so [replace the array rather than mutating it](#replace-arrays-dont-mutate-them).

| Name | Type | Default | Two-way (model) | Description |
| --- | --- | --- | :---: | --- |
| `center` | `Array` | `[…]` | ✓ | The map center as `[lng, lat]` — **longitude first** (MapLibre's convention, not Leaflet's `[lat, lng]`). Two-way: panning the map writes the new center back through the model path (echo-guarded); a consumer write `easeTo`s the live map. The `moveend` echo reads `getCenter()` as `[lng, lat]`. |
| `zoom` | `Number` | `1` | ✓ | The zoom level. Two-way: scroll / pinch writes the new zoom back; a consumer write `easeTo`s the camera. Echo-guarded against the wrapper's own programmatic moves. |
| `bearing` | `Number` | `0` | ✓ | The map rotation (bearing) in degrees. Two-way via the `rotateend` echo / `easeTo` reconcile. |
| `pitch` | `Number` | `0` | ✓ | The map tilt (pitch) in degrees. Two-way via the `pitchend` echo / `easeTo` reconcile. |
| `mapStyle` | `unknown` | `undefined` | | The map style — a [StyleSpecification](https://maplibre.org/maplibre-style-spec/) object **or** a style-URL string. Named `mapStyle` (not `style`) because `style` is a reserved attribute across the targets — `react-map-gl` and `vue-maplibre-gl` use the same name for the same reason. Defaults to MapLibre's official no-token demo tiles, so the component "just works" with zero config. Changing it calls `setStyle` (skipped when the new value has the same content) and your `sources` / `layers` are re-applied on the style's `style.load`, so they survive the swap. |
| `minZoom` | `Number` | `0` | | Minimum zoom level. Applied at construction and via `setMinZoom` on change. |
| `maxZoom` | `Number` | `22` | | Maximum zoom level. Applied at construction and via `setMaxZoom` on change. |
| `maxBounds` | `unknown` | `undefined` | | A [`LngLatBoundsLike`](https://maplibre.org/maplibre-gl-js/docs/API/types/LngLatBoundsLike/) the camera is constrained to. Applied via `setMaxBounds` on change (pass `undefined` to clear). |
| `bounds` | `unknown` | `undefined` | | **Construction-only** initial fit — a [`LngLatBoundsLike`](https://maplibre.org/maplibre-gl-js/docs/API/types/LngLatBoundsLike/) the map fits to on mount (overrides `center` / `zoom` when set). Pair with `fitBoundsOptions`. The fitted camera is written back into the bound `center` / `zoom` models right after mount. |
| `fitBoundsOptions` | `Object` | `{}` | | **Construction-only** options for the initial `bounds` fit (padding, max-zoom, etc.). |
| `dragPan` | `Boolean` | `true` | | Toggle drag-to-pan. Applied at construction and reconciled live via the handler's `enable()` / `disable()`. |
| `dragRotate` | `Boolean` | `true` | | Toggle right-drag / ctrl-drag rotation. Live-reconciled. |
| `scrollZoom` | `Boolean` | `true` | | Toggle scroll-wheel zoom. Live-reconciled. |
| `doubleClickZoom` | `Boolean` | `true` | | Toggle double-click zoom. Live-reconciled. |
| `boxZoom` | `Boolean` | `true` | | Toggle shift-drag box zoom. Live-reconciled. |
| `keyboard` | `Boolean` | `true` | | Toggle keyboard navigation. Live-reconciled. |
| `touchZoomRotate` | `Boolean` | `true` | | Toggle touch pinch-zoom + rotate. Live-reconciled. |
| `touchPitch` | `Boolean` | `true` | | Toggle two-finger touch pitch. Live-reconciled. |
| `markers` | `Array` | `[]` | | The marker data that drives the reactive multi-instance `marker` slot — one entry per marker (`{ lng, lat, id?, anchor?, offset?, draggable?, ... }`). One portal handle mounts per entry; changing the array reconciles markers keep / update / dispose with no remount (position, offset and draggable update in place; an anchor change swaps the engine marker under the same slot content). Controlled semantics: a draggable marker emits `markerDragend` with `{ id, index, lngLat }` — write the new position back into the entry, or the next reconcile restores the array value. Replace the array rather than mutating it in place (Vue / Svelte watch it shallowly). Only meaningful when the `marker` slot is filled. |
| `popups` | `Array` | `[]` | | The popup data that drives the reactive multi-instance `popup` slot — one entry per popup (`{ lng, lat, id?, anchor?, offset?, closeButton?, closeOnClick?, ... }`). One portal handle mounts per entry. Controlled semantics: closing a popup (its X button, or `closeOnClick`) emits `popupClose` with `{ id, index }` and leaves the entry in place, closed — remove the entry from the array to keep it closed; re-supplying the array reopens a closed entry. Replace the array rather than mutating it in place (Vue / Svelte watch it shallowly). Only meaningful when the `popup` slot is filled. |
| `sources` | `Array` | `[]` | | Declarative GeoJSON / vector / raster sources — `[{ id, spec }]` (or a bare `SourceSpecification` carrying an `id`). Reconciled into the live style once it has loaded (`style.load`): a new id is added; a GeoJSON source gets `setData` only when its `data` **reference** changes; any other spec change (a vector `tiles` / `maxzoom`, a GeoJSON `cluster` option, ...) removes the source and its dependent layers and re-adds them; a removed id is removed (its layers first). A source with no `spec` / no `type` yet is skipped; a malformed one surfaces through `error` and never aborts the rest. Replace the array (or the `data` object) rather than mutating it in place — Vue / Svelte watch it shallowly. The config-array authoring shape for sources; declarative `<Source>` / `<Layer>` children are the alternative shape (both feed the same registry). |
| `layers` | `Array` | `[]` | | Declarative layers — `LayerSpecification[]` (each with an `id`; the standard `'source-layer'`, `filter`, `minzoom`, `maxzoom` and `metadata` keys are honored, and `beforeId` controls draw order). Reconciled into the live style once it has loaded: a new layer is added; an existing one gets its changed `paint` / `layout` keys set (removed keys reset), `setFilter`, `setLayerZoomRange` and `moveLayer` as needed; a `type` / `source` / `source-layer` / `metadata` change removes and re-adds it at the same position; a removed layer is removed. Replace the array rather than mutating it in place — Vue / Svelte watch it shallowly. |
| `interactiveLayerIds` | `Array` | `[]` | | Layer ids that are interactive: their feature `mouseenter` / `mouseleave` fire the `mapMouseenter` / `mapMouseleave` events (populating `e.features`), and the four map-level pointer events (`mapClick` / `mapDblclick` / `mapContextmenu` / `mapMousemove`) fill their `features` payload by hit-testing exactly these layers under the pointer (`[]` when none are set or none exist yet). Registered / unregistered per id on change. |
| `controls` | `Array` | `[]` | | Standard map controls — strings (`'navigation'` / `'geolocate'` / `'scale'` / `'fullscreen'` / `'attribution'`) or `{ type, position?, options? }` objects. The wrapper adds the default attribution control itself, so listing `'attribution'` **replaces** it (one control, not two; `options.attributionControl: false` removes the default). Reconciled (remove-all + re-add) only when the controls deeply change — an inline literal re-created on every render is a no-op. |
| `options` | `Object` | `{}` | | The raw [`MapOptions`](https://maplibre.org/maplibre-gl-js/docs/API/type-aliases/MapOptions/) passthrough — **construction-only**, spread into the `Map` constructor. A curated prop that differs from its declared default wins over the same `options` key; a curated prop left at its default does not (so `options: { dragRotate: false }` stays disabled). The MapLibre analog of an options bag for anything the curated surface doesn't special-case. |

### Events

MapLibre is event-ful, and the wrapper forwards **22** structured events. The four camera-lifecycle events (`moveend` / `zoomend` / `rotateend` / `pitchend`) also drive the two-way camera model; the pointer events (`mapClick` / `mapDblclick` / `mapContextmenu` / `mapMousemove` / `mapMouseenter` / `mapMouseleave`) carry a structured payload (`{ lngLat, point, features, originalEvent }`) so the raw engine event (with its circular `target: Map`) is never handed to consumers. On the four map-level pointer events (`mapClick` / `mapDblclick` / `mapContextmenu` / `mapMousemove`) `features` is **filled** by hit-testing the `interactiveLayerIds` layers under the pointer (`[]` when none are set or none exist yet); `mapMouseenter` / `mapMouseleave` carry the engine's own `features` for the layer they fired on. Two overlay events, `popupClose` and `markerDragend`, support controlled popups and draggable markers (see the recipes below).

The pointer events and the drag-pan family carry a `map` prefix so they never collide with a native DOM event that bubbles out of the map: a same-named emit would make an Angular host `(click)` binding or a Lit `addEventListener('click')` fire twice, once with the map payload and once with the native event. Pointer events collide with the `click` / `dblclick` / `contextmenu` / `mousemove` / `mouseenter` / `mouseleave` that bubble out of the canvas; the drag family collides with the HTML5 `dragstart` / `drag` / `dragend` that bubble out of draggable content such as an `<img>` inside a marker slot. Each target spells `mapClick` its own way: React / Solid `onMapClick`, Vue `@map-click`, Svelte `onmapclick`, Angular `(mapClick)`, Lit `map-click`. The other pointer events follow the same pattern (`mapDblclick`, `mapContextmenu`, `mapMousemove`, `mapMouseenter`, `mapMouseleave`), and so does the drag family: `mapDragstart` is React / Solid `onMapDragstart`, Vue `@map-dragstart`, Svelte `onmapdragstart`, Angular `(mapDragstart)`, Lit `map-dragstart` (likewise `mapDrag` and `mapDragend`). The new overlay events follow the usual spelling: `popupClose` is `onPopupClose` / `@popup-close` / `onpopupclose` / `(popupClose)` / `popup-close`, and `markerDragend` is `onMarkerDragend` / `@marker-dragend` / `onmarkerdragend` / `(markerDragend)` / `marker-dragend`.

| Event | Payload | Fires when |
| --- | --- | --- |
| `load` | engine event | The map's style and initial resources finish loading. |
| `move` | engine event | The camera is moving (fires continuously during pan / zoom). |
| `moveend` | engine event | A camera move ends. Also drives the two-way `center` / `zoom` model (echo-guarded). |
| `zoomend` | engine event | A zoom change ends. Drives the two-way `zoom` model. (The continuous `zoom` event is **not** emitted — it would collide with the `zoom` model prop on Vue/Angular; track zoom via `r-model:zoom` or `zoomend`.) |
| `rotate` | engine event | The bearing is changing. |
| `rotateend` | engine event | A rotation ends. Drives the two-way `bearing` model. |
| `pitchend` | engine event | A pitch change ends. Drives the two-way `pitch` model. (The continuous `pitch` event is **not** emitted — same `pitch`-model collision; track pitch via `r-model:pitch` or `pitchend`.) |
| `mapDragstart` | engine event | A drag-pan starts (the engine's `dragstart`). |
| `mapDrag` | engine event | The map is being drag-panned (the engine's `drag`; fires continuously). |
| `mapDragend` | engine event | A drag-pan ends (the engine's `dragend`). |
| `mapClick` | `{ lngLat, point, features, originalEvent }` | The map is clicked. `features` are the `interactiveLayerIds` features under the pointer. |
| `mapDblclick` | `{ lngLat, point, features, originalEvent }` | The map is double-clicked. |
| `mapContextmenu` | `{ lngLat, point, features, originalEvent }` | The map is right-clicked. |
| `mapMousemove` | `{ lngLat, point, features, originalEvent }` | The pointer moves over the map. |
| `mapMouseenter` | `{ lngLat, point, features, originalEvent }` | The pointer enters a feature in an `interactiveLayerIds` layer (`features` populated). |
| `mapMouseleave` | `{ lngLat, point, features, originalEvent }` | The pointer leaves a feature in an `interactiveLayerIds` layer. |
| `popupClose` | `{ id, index }` | A popup is closed by the user (X button or `closeOnClick`). The entry stays in `popups`, closed; remove it to keep it closed. Never fires for removals the wrapper makes itself. |
| `markerDragend` | `{ id, index, lngLat }` | A draggable marker is dropped. Write the new position back into the `markers` entry or the next reconcile restores the array value. |
| `idle` | engine event | The map has settled — no pending transitions, all tiles loaded. |
| `error` | engine `ErrorEvent`, or `{ type, error, sourceId }` / `{ type, error, layerId }` | The map encountered an error (tile load failure, etc.), or the wrapper's own `sources` / `layers` reconcile caught a malformed spec (the rest of the reconcile still runs). |
| `styledata` | engine event | The map's style data is loaded or changed. |
| `sourcedata` | engine event | One of the map's sources loads or changes. |

### Imperative handle

Beyond props, the component exposes imperative methods declared once in the Rozie source via `$expose`. Grab a handle with your framework's native ref mechanism (React `useRef` / Vue template ref / Svelte `bind:this` / Angular `viewChild` / Solid callback ref / the Lit custom element itself) and call them directly:

| Method | Description |
| --- | --- |
| `getMap` | Return the underlying MapLibre `Map` instance for direct API access (the raw-engine escape hatch). `null` before mount and after destroy. |
| `flyTo` | Fly the camera to a target with an animated curve — `flyTo(options)` (MapLibre's `CameraOptions` + `AnimationOptions`). |
| `easeTo` | Ease the camera to a target — `easeTo(options)`. |
| `jumpTo` | Jump the camera instantly (no animation) — `jumpTo(options)`. |
| `fitBounds` | Fit the camera to a bounding box — `fitBounds(bounds, options?)`. |
| `getCenter` | Return the current center as `[lng, lat]` (longitude first) — normalized from MapLibre's `LngLat`. |
| `getZoom` | Return the current zoom level as a number. |
| `resize` | Resize the map to its container (call after the container's size changes). |
| `queryRenderedFeatures` | Hit-test the rendered features under a pixel point or box: `queryRenderedFeatures(geometry?, options?)` returns the hit features (`[]` before mount). Click-to-inspect and selection beyond the per-layer `mapMouseenter`/`mapMouseleave` events. |
| `project` | Convert a geographic coordinate to a screen pixel point: `project(lngLat)` (`null` before mount). For positioning framework DOM overlays over map coordinates. |
| `unproject` | Convert a screen pixel point back to a geographic coordinate: `unproject(point)` (`null` before mount). |
| `getBounds` | Return the live visible viewport bounds (`null` before mount). Distinct from the construction-only `bounds` prop; use it to lazy-fetch data for the current view. |
| `zoomIn` | Zoom in one level: `zoomIn(options?)`. An ergonomic nudge for building your own controls. |
| `zoomOut` | Zoom out one level: `zoomOut(options?)`. |
| `panBy` | Pan the camera by a pixel offset: `panBy(offset, options?)`. |

::: tip The camera verbs echo back into the two-way model
The `$expose` camera verbs (`flyTo` / `easeTo` / `jumpTo` / `fitBounds` / `zoomIn` / `zoomOut` / `panBy`) deliberately **do not** pass the wrapper's programmatic echo-guard marker, so an imperative `flyTo()` echoes back into the bound `center` / `zoom` / `bearing` / `pitch` model — and the prop `$watch` then no-ops (the camera already matches). This keeps the handle and the two-way binding consistent. The internal prop-driven reconcile *does* mark its moves, so a consumer state write never bounces.
:::

The handle method names are clear of all three collision classes: none is a React auto-generated model setter (`setCenter` / `setZoom` / `setBearing` / `setPitch` would be the auto-generated ones — none here), none is an emitted event name (`zoomIn` / `zoomOut` differ from the `zoomend` emit; `move` / `rotate` / `pitch` / `mapDrag` / `mapClick` / `popupClose` / `markerDragend` / `idle` / `error` all differ from the verbs), and none shadows a LitElement lifecycle method (`update` / `render` / `requestUpdate` / …).

**React example:**

```tsx
import { useRef } from 'react';
import { MapLibre, type MapLibreHandle } from '@rozie-ui/maplibre-react';

const map = useRef<MapLibreHandle>(null);
// <MapLibre ref={map} ... />
map.current?.flyTo({ center: [-74.5, 40], zoom: 9 });
const [lng, lat] = map.current?.getCenter() ?? [0, 0];
const raw = map.current?.getMap();   // the raw MapLibre Map instance
```

### TypeScript

The props, the 22 event payloads, the portal-slot parameters and the imperative handle are typed from one declaration in the Rozie source, so every target sees the same types. Import them from the leaf's package entry, for example `import type { MapLibrePointerPayload } from '@rozie-ui/maplibre-react'`.

| Type | What it types |
| --- | --- |
| `MapLibreLngLat` | The `[lng, lat]` tuple (longitude first): the `center` model, its change event and `getCenter()`. |
| `MapLibreLngLatLiteral` | A `{ lng, lat }` object, as carried in pointer and drag payloads. |
| `MapLibrePointerPayload` | The payload of `mapClick`, `mapDblclick`, `mapContextmenu`, `mapMousemove`, `mapMouseenter` and `mapMouseleave`: `lngLat`, `point`, `features`, `originalEvent`. |
| `MapLibrePopupClosePayload` | The `popupClose` payload: the popup's `id` and `index`. |
| `MapLibreMarkerDragendPayload` | The `markerDragend` payload: `id`, `index` and the dropped `lngLat`. |
| `MapLibreErrorPayload` | The `error` payload: MapLibre's own error event, or `MapLibreReconcileError` for a source or layer the wrapper could not apply. |
| `MapLibreMarkerEntry`, `MapLibrePopupEntry` | One item of the `markers` / `popups` props, and the `marker` / `popup` slot parameter. Extra keys are allowed. |
| `MapLibreSourceEntry`, `MapLibreLayerEntry` | One item of the `sources` / `layers` props. |
| `MapLibreControl`, `MapLibreControlType` | One item of the `controls` prop: a control name, or an object with a `position` and that control's own options. |
| `MapLibreStyle` | The `mapStyle` prop: a style URL or a full style document. |

The wrapper re-exports the maplibre-gl types it builds on (`LngLatLike`, `LngLatBoundsLike`, `LayerSpecification`, `SourceSpecification`, `StyleSpecification`, `FilterSpecification`, `MapOptions`, `FlyToOptions`, `FitBoundsOptions` and the rest), so you can name them without a second import. They come from your own `maplibre-gl` install.

The handle type depends on the target: `MapLibreHandle` on React, Solid and Vue; the `<rozie-map-libre>` element itself on Lit (its events are typed by `RozieMapLibreEventMap`); the component instance on Angular and Svelte.

## Slots

The wrapper surfaces **three** portal slots — two **reactive multi-instance** overlay slots (`marker` / `popup`, driven by the `markers` / `popups` props) and one **mount-once** `control` slot for a custom map control. Each is **guarded** — fill it and your fragments render; leave it unfilled and the surface stays absent.

Each slot's **singular** name (`marker` / `popup` / `control`) is distinct from its **plural** driving prop (`markers` / `popups` / `controls`), because a slot name equal to a prop key is a hard compile error in Rozie.

| Slot | Mounts via | Renders | Scope params | Kind | Driven by |
| --- | --- | --- | --- | --- | --- |
| `marker` | `new maplibregl.Marker({ element })` | A framework fragment as a map marker | `marker`, `index` | **reactive multi-instance** | `markers` prop |
| `popup` | `new maplibregl.Popup().setDOMContent(el)` | A framework fragment as a map popup | `popup`, `index` | **reactive multi-instance** | `popups` prop |
| `control` | A custom `IControl` host added via `addControl` | A framework fragment as a custom map control | `map` | mount-once | — |

`marker` and `popup` are **reactive multi-instance** slots: the wrapper mounts **one portal handle per entry** in the driving prop, so a single slot fill renders an unbounded number of live fragments — one per marker in `markers` (scope: the `marker` data + its `index`) or per popup in `popups` (scope: the `popup` data + its `index`). When the driving array changes, the wrapper reconciles keep / update / dispose: an existing entry's fragment **re-renders in place** (engine-driven `{ update, dispose }` handle) and its engine marker / popup is moved with `setLngLat`, a new entry mounts a fresh fragment, and a dropped entry is disposed. No remount of the surviving fragments.

`control` is a **mount-once** portal slot: its fragment mounts once into a custom `IControl` host (added via `addControl` at `top-right`) and is disposed on unmount. Its scope carries the live `map`.

Portal slots unlock the "foreign-engine cell rendering" pattern: MapLibre owns the marker / popup / control DOM, but the consumer's framework-native fragment is mounted inside it and disposed when the engine tears it down. Solid and Lit get framework-native marker / popup content they otherwise can't have. See [the portal-slot primitive](/examples/portal-list) for the underlying mechanism. Each target fills `#marker` through its native imperative-render API:

**React** (render prop):

```tsx
<MapLibre
  center={center}
  onCenterChange={(c) => setCenter(c as [number, number])}
  markers={[{ id: 'a', lng: -74.5, lat: 40, label: 'NYC' }]}
  renderMarker={({ marker }) => (
    <span className="pin" title={marker.label}>📍</span>
  )}
/>
```

**Solid** (render prop — note the `markerSlot` / `popupSlot` scope is an **accessor**, `ctx()`, for fine-grained reactivity; `controlSlot` receives the plain `{ map }` object instead):

```tsx
<MapLibre
  center={center()}
  onCenterChange={(c) => setCenter(c as [number, number])}
  markers={[{ id: 'a', lng: -74.5, lat: 40, label: 'NYC' }]}
  markerSlot={(ctx) => <span class="pin" title={ctx().marker.label}>📍</span>}
/>
```

**Vue** (scoped slot):

```vue
<MapLibre v-model:center="center" :markers="markers">
  <template #marker="{ marker }">
    <span class="pin" :title="marker.label">📍</span>
  </template>
</MapLibre>
```

**Svelte** (snippet):

```svelte
<MapLibre bind:center {markers}>
  {#snippet marker({ marker })}
    <span class="pin" title={marker.label}>📍</span>
  {/snippet}
</MapLibre>
```

**Angular** (content child `<ng-template>`):

```html
<rozie-map-libre [(center)]="center" [markers]="markers">
  <ng-template #marker let-marker="marker">
    <span class="pin" [title]="marker.label">📍</span>
  </ng-template>
</rozie-map-libre>
```

**Lit** (slot bridge — pass the render callback as a property):

```ts
const el = document.querySelector('rozie-map-libre');
el.markers = [{ id: 'a', lng: -74.5, lat: 40, label: 'NYC' }];
el.marker = ({ marker }) => html`<span class="pin" title=${marker.label}>📍</span>`;
```

On every target the wrapper's `$portals.marker(node, { marker, index })` closure mounts the consumer's fragment into the engine-owned `Marker` element and returns the reactive `{ update, dispose }` handle the wrapper calls as the marker data changes or the marker is removed. The `popup` and `control` slots mirror it exactly, with the same per-target fill API: a render prop on **React** (`renderMarker` / `renderPopup` / `renderControl`) and **Solid** (`markerSlot` / `popupSlot` scope passed as an accessor, `controlSlot` as the plain `{ map }` object), a scoped slot on **Vue** (`#marker` / `#popup` / `#control`), a snippet on **Svelte**, an `<ng-template #…>` content child on **Angular**, and an `attribute: false` property on **Lit** (`.marker` / `.popup` / `.control`). The `popup` scope is `{ popup, index }`; the `control` scope is `{ map }`.

## Recipes

### Markers from a data array

The `marker` slot renders a framework fragment as a map marker for each entry in the `markers` prop. It is **reactive multi-instance** — one portal handle per entry — so the markers track your data: add / remove entries and the wrapper mounts / disposes the matching fragments, and an entry that stays (matched by `id`, falling back to array index) re-renders in place while its marker is moved with `setLngLat`. Give each entry a stable `id` so a reorder doesn't churn fragments:

```vue
<script setup lang="ts">
import { ref } from 'vue';
import MapLibre from '@rozie-ui/maplibre-vue';
import 'maplibre-gl/dist/maplibre-gl.css';

const center = ref<[number, number]>([-74.5, 40]);
const markers = ref([
  { id: 'nyc', lng: -74.006, lat: 40.7128, label: 'New York' },
  { id: 'bos', lng: -71.0589, lat: 42.3601, label: 'Boston' },
]);
</script>

<template>
  <div style="height: 400px">
    <MapLibre v-model:center="center" :markers="markers">
      <template #marker="{ marker }">
        <span class="pin" :title="marker.label">📍</span>
      </template>
    </MapLibre>
  </div>
</template>
```

### Popups from a data array

The `popup` slot mirrors `marker` exactly — drive it with the `popups` prop (entries `{ lng, lat, id?, closeButton?, closeOnClick?, anchor?, offset? }`) and fill the `#popup` scoped slot / `renderPopup` render prop / snippet / content-child. Each fragment is mounted into a `maplibregl.Popup` via `setDOMContent`, with the live `{ popup, index }` in scope:

```tsx
// React
<MapLibre
  center={center}
  onCenterChange={(c) => setCenter(c as [number, number])}
  popups={[{ id: 'nyc', lng: -74.006, lat: 40.7128, title: 'New York' }]}
  renderPopup={({ popup }) => <strong>{popup.title}</strong>}
/>
```

Popups are **controlled**. When the user closes one (its X button, or `closeOnClick`), the wrapper emits `popupClose` with `{ id, index }` and leaves the entry in `popups`, closed. Remove the entry from the array to keep it closed; re-supplying the array (a new array containing the entry) reopens it:

```vue
<script setup lang="ts">
import { ref } from 'vue';
const popups = ref([{ id: 'nyc', lng: -74.006, lat: 40.7128, title: 'New York' }]);
const onPopupClose = ({ id }: { id: string }) => {
  popups.value = popups.value.filter((p) => p.id !== id); // keep it closed
};
const reopen = () => {
  popups.value = [{ id: 'nyc', lng: -74.006, lat: 40.7128, title: 'New York' }];
};
</script>

<template>
  <MapLibre :popups="popups" @popup-close="onPopupClose">
    <template #popup="{ popup }"><strong>{{ popup.title }}</strong></template>
  </MapLibre>
</template>
```

Give popups a stable `id`: the wrapper keys them by `id`, falling back to the array index (an id-less entry is keyed separately from an entry whose id happens to equal its index).

### Draggable markers

Set `draggable: true` on a `markers` entry and the marker can be dragged. Dropping it emits `markerDragend` with `{ id, index, lngLat: { lng, lat } }`. Markers are **controlled** the same way as popups: write the dropped position back into the entry, or the next reconcile moves the marker back to the array value. Position, `offset` and `draggable` update in place on an existing marker; changing `anchor` swaps the engine marker underneath the same slot content:

```vue
<script setup lang="ts">
import { ref } from 'vue';
const markers = ref([{ id: 'a', lng: -74.5, lat: 40, draggable: true }]);
const onMarkerDragend = ({ id, lngLat }: { id: string; lngLat: { lng: number; lat: number } }) => {
  markers.value = markers.value.map((m) => (m.id === id ? { ...m, lng: lngLat.lng, lat: lngLat.lat } : m));
};
</script>

<template>
  <MapLibre :markers="markers" @marker-dragend="onMarkerDragend">
    <template #marker="{ marker }"><span class="pin">📍</span></template>
  </MapLibre>
</template>
```

### Two-way camera binding

Bind any of the four camera props two-way to keep your component state and the map in sync. The wrapper echo-guards its own programmatic moves (via the `eventData` 2nd arg merged onto camera ops), so a consumer state write never ping-pongs:

```vue
<script setup lang="ts">
import { ref } from 'vue';
import MapLibre from '@rozie-ui/maplibre-vue';

const center = ref<[number, number]>([0, 0]);
const zoom = ref(2);
const bearing = ref(0);
const pitch = ref(0);
</script>

<template>
  <button @click="center = [-0.1276, 51.5072]; zoom = 10">Fly to London</button>
  <MapLibre
    v-model:center="center"
    v-model:zoom="zoom"
    v-model:bearing="bearing"
    v-model:pitch="pitch"
  />
  <p>Center: {{ center[0].toFixed(3) }}, {{ center[1].toFixed(3) }} @ z{{ zoom.toFixed(1) }}</p>
</template>
```

### Declarative `<Source>` / `<Layer>` children {#declarative-source-layer-children}

Data and styled layers come in through the `:sources` / `:layers` config-array props, or as declarative `<Source>` / `<Layer>` children nested under `<MapLibre>`; both shapes feed the same id-keyed, style-load-gated registry. The full sub-API (both authoring shapes, hit-testing layer features via `:interactiveLayerIds`, and the style-load timing rules) lives on [Sources & layers](/components/maplibre-sources-layers).

### Driving the map from the handle

The `$expose` verbs cover the imperative surface props alone can't express. Grab the handle and call the camera verbs (`flyTo` / `easeTo` / `jumpTo` / `fitBounds` / `zoomIn` / `zoomOut` / `panBy`), the readers (`getCenter` / `getZoom` / `getBounds`), or the hit-test/projection helpers (`queryRenderedFeatures` / `project` / `unproject`), or reach the raw engine via `getMap()`:

```tsx
const map = useRef<MapLibreHandle>(null);
// <MapLibre ref={map} ... />
<button onClick={() => map.current?.flyTo({ center: [2.3522, 48.8566], zoom: 11 })}>Paris</button>
<button onClick={() => map.current?.fitBounds([[-74.3, 40.5], [-73.7, 40.9]])}>Fit NYC</button>
<button onClick={() => console.log(map.current?.getCenter())}>Log center</button>
```

### A custom control with the `control` slot

Fill the `control` slot to mount a framework-native fragment as a custom map control (added to the `top-right` corner via a custom `IControl`). It is **mount-once** — its `{ map }` scope is the live `Map`, so the control can drive the map directly:

```vue
<MapLibre v-model:center="center">
  <template #control="{ map }">
    <button @click="map.zoomIn()">＋</button>
    <button @click="map.zoomOut()">－</button>
  </template>
</MapLibre>
```

## Gotchas

### `center` is `[lng, lat]` — longitude first

The single most common porting bug: MapLibre uses `[lng, lat]` order everywhere — `center`, marker / popup `setLngLat`, GeoJSON coordinates — **not** Leaflet's `[lat, lng]`. `getCenter()` (the prop and the handle verb) returns `[lng, lat]` too. If your markers land in the ocean off Africa, you've swapped the order.

### The camera echo-guard survives batched moves

A two-way camera binding can ping-pong: the wrapper's own `easeTo` fires a `moveend` that would echo straight back into the model. The wrapper guards this with the `eventData` 2nd arg — programmatic camera ops pass `{ rozieProgrammatic: true }`, which merges onto the fired `moveend` / `zoomend` / `rotateend` / `pitchend`, and the echo handlers skip when they see it. This is more robust than a single boolean flag: it survives batched / nested camera ops with no stale-flag race. (The `$expose` camera verbs deliberately omit the marker so an imperative move *does* echo into the model — see the handle tip above.)

### Import the engine CSS yourself

The component's `<style>` is scoped, so it cannot ship the `.maplibregl-*` selectors — the engine-rendered control / popup / marker DOM never carries Rozie's `[data-rozie-s-*]` scope attribute. You must `import 'maplibre-gl/dist/maplibre-gl.css'` at your app entry (or `<link>` the CDN copy). The wrapper's own marker / control affordances reach that engine DOM through the `:root { }` engine-DOM escape hatch, but the base MapLibre styles are the engine's responsibility.

### Replace arrays, don't mutate them {#replace-arrays-dont-mutate-them}

`markers`, `popups`, `sources`, `layers` (and `controls`) reconcile from the prop **value**. React, Solid, Angular and Lit see any new reference, but Vue and Svelte watch these props **shallowly**: pushing onto the array, splicing it, or editing an entry in place does not trigger the reconcile. Assign a new array (`markers.value = [...markers.value, next]` / `markers = [...markers, next]`). The same goes for a GeoJSON source: a source's `data` is re-sent with `setData` only when its `data` **reference** changes, on every target, so replace the `data` object rather than editing its `features` in place.

### Sources and layers wait for `style.load`

`sources` / `layers` (and `<Source>` / `<Layer>` children) are applied once the style has loaded, and re-applied automatically after every `mapStyle` swap, because the wrapper tracks readiness from the style's own `styledataloading` / `style.load` events. They are **not** gated on `map.isStyleLoaded()`: in maplibre-gl 5 that is `false` while any tile is loading, which used to drop updates made during a pan or the initial fetch. A spec that is not ready yet (a `<Source :spec>` still `undefined`) is skipped silently; a malformed one reports through the `error` event and never aborts the rest of the reconcile.

### `'attribution'` in `controls` replaces the default

The wrapper adds the engine's default attribution control itself. Listing `'attribution'` in `controls` configures that control instead of adding a second one (pass `options: { attributionControl: false }` to drop it entirely). `controls` is re-applied only when it deeply changes, so an inline literal created on every render is a no-op.

### The container needs a height

MapLibre needs an explicitly-sized container. The wrapper's `.rozie-maplibre` host sets `width: 100%; height: 100%; min-height: 300px`, so give the **parent** a height (the quick-start examples wrap the map in a `400px`-tall `<div>`). A zero-height parent renders a zero-height map.

## Cross-references

- [MapLibre libraries comparison](/components/maplibre-comparison) — the per-framework wrapper matrix, the Solid / Lit gap, and the honest "what Rozie defers" row.
- [`MapLibre.rozie` source on GitHub](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/maplibre/src/MapLibre.rozie) — the canonical wrapper.
- [The portal-slot primitive](/examples/portal-list) — how `<slot name="X" portal reactive />` routes a consumer fragment through each target's imperative-render API.
- [`$expose` and the imperative handle](/guide/composition#expose-→-a-consumer-callable-imperative-handle-everywhere)
- [`r-model` — two-way binding everywhere](/guide/props-and-two-way#model-true-→-idiomatic-two-way-binding-everywhere)
