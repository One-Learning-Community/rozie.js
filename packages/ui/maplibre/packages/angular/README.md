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
import { MapLibre } from '@rozie-ui/maplibre-angular';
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
  onMapClick(e: any) { console.log(e.lngLat); }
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

## Props

| Name | Type | Default | Two-way (model) | Required |
| --- | --- | --- | :---: | :---: |
| `center` | `Array` | `[…]` | ✓ |  |
| `zoom` | `Number` | `1` | ✓ |  |
| `bearing` | `Number` | `0` | ✓ |  |
| `pitch` | `Number` | `0` | ✓ |  |
| `mapStyle` | `unknown` | `undefined` |  |  |
| `minZoom` | `Number` | `0` |  |  |
| `maxZoom` | `Number` | `22` |  |  |
| `maxBounds` | `unknown` | `undefined` |  |  |
| `bounds` | `unknown` | `undefined` |  |  |
| `fitBoundsOptions` | `Object` | `{}` |  |  |
| `dragPan` | `Boolean` | `true` |  |  |
| `dragRotate` | `Boolean` | `true` |  |  |
| `scrollZoom` | `Boolean` | `true` |  |  |
| `doubleClickZoom` | `Boolean` | `true` |  |  |
| `boxZoom` | `Boolean` | `true` |  |  |
| `keyboard` | `Boolean` | `true` |  |  |
| `touchZoomRotate` | `Boolean` | `true` |  |  |
| `touchPitch` | `Boolean` | `true` |  |  |
| `markers` | `Array` | `[]` |  |  |
| `popups` | `Array` | `[]` |  |  |
| `sources` | `Array` | `[]` |  |  |
| `layers` | `Array` | `[]` |  |  |
| `interactiveLayerIds` | `Array` | `[]` |  |  |
| `controls` | `Array` | `[]` |  |  |
| `options` | `Object` | `{}` |  |  |

## Events

| Event | Description |
| --- | --- |
| `mapMouseenter` | |
| `mapMouseleave` | |
| `load` | |
| `idle` | |
| `move` | |
| `rotate` | |
| `dragstart` | |
| `drag` | |
| `dragend` | |
| `mapClick` | |
| `mapDblclick` | |
| `mapContextmenu` | |
| `mapMousemove` | |
| `error` | |
| `styledata` | |
| `sourcedata` | |
| `moveend` | |
| `zoomend` | |
| `rotateend` | |
| `pitchend` | |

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
