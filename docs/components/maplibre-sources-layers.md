# Sources & layers

The declarative sources-and-layers sub-API of [`<MapLibre>`](/components/maplibre): the `:sources` / `:layers` config arrays, the `<Source>` / `<Layer>` children, hit-testing, and style-load timing.

## Declarative sources & layers via `:sources` / `:layers`

Add GeoJSON / vector / raster data and styled layers through the `:sources` and `:layers` props — MapLibre's own [source](https://maplibre.org/maplibre-style-spec/sources/) and [layer](https://maplibre.org/maplibre-style-spec/layers/) specs. The wrapper waits for the style to load, then reconciles them into the live style (add / update / remove); changing the bound arrays applies the diff with no remount. **Replace the array (or the GeoJSON `data` object) rather than mutating it in place**: Vue and Svelte watch these props shallowly, and a GeoJSON source is re-sent through `setData` only when its `data` reference changes.

```vue
<script setup lang="ts">
import { ref } from 'vue';
import MapLibre from '@rozie-ui/maplibre-vue';

const sources = ref([
  {
    id: 'route',
    spec: {
      type: 'geojson',
      data: { type: 'LineString', coordinates: [[-74.5, 40], [-74.0, 40.7]] },
    },
  },
]);
const layers = ref([
  { id: 'route-line', type: 'line', source: 'route', paint: { 'line-color': '#e11', 'line-width': 3 } },
]);
</script>

<template>
  <MapLibre :center="[-74.25, 40.35]" :zoom="9" :sources="sources" :layers="layers" />
</template>
```

### What the reconcile does

On every change the wrapper diffs the new `sources` / `layers` against what it last applied:

- **GeoJSON data:** `setData` runs only when the `data` reference differs from the last one applied. An unchanged source is never re-sent, so repainting a layer does not re-parse your data.
- **Any other source spec change** (a vector source's `tiles` / `maxzoom`, a GeoJSON `cluster` option, ...): the source and every layer that uses it are removed and re-added.
- **Layers:** a new layer is added; on an existing one the changed `paint` / `layout` keys are set (a removed key resets to its default), `filter` goes through `setFilter`, `minzoom` / `maxzoom` through `setLayerZoomRange`, and `beforeId` through `moveLayer`. A change to `type`, `source`, `source-layer` or `metadata` removes the layer and re-adds it at the same position.
- **Removal:** a removed layer is removed; a removed source is removed after any layer that still references it.
- **Failures:** a source with no `spec` / no `type` yet is skipped silently; a malformed spec emits `error` (`{ type, error, sourceId }` or `{ layerId }`) and the rest of the reconcile carries on.

Vector tiles work the standard way: put the style-spec `'source-layer'` key on the layer (`filter`, `minzoom`, `maxzoom` and `metadata` are honored too):

```vue
<MapLibre
  :sources="[{ id: 'roads', spec: { type: 'vector', tiles: ['https://tiles.example.com/{z}/{x}/{y}.pbf'], maxzoom: 14 } }]"
  :layers="[{ id: 'road-lines', type: 'line', source: 'roads', 'source-layer': 'roads', filter: ['==', 'class', 'motorway'], minzoom: 4 }]"
/>
```

## Declarative `<Source>` / `<Layer>` children {#declarative-source-layer-children}

Sources and layers can also be authored as **declarative child components** — `<Source>` and `<Layer>` nested under `<MapLibre>`, the authoring shape the big-framework wrappers (`react-map-gl`, `vue-maplibre-gl`, `svelte-maplibre-gl`, `ngx-maplibre-gl`) are known for. Both shapes are supported, side by side with the `:sources` / `:layers` config arrays above:

```html
<MapLibre :center="[-74.25, 40.35]" :zoom="9">
  <Source id="pts" :spec="geojson">
    <Layer id="circles" type="circle" :paint="{ 'circle-radius': 5 }" />
  </Source>
  <Layer id="bg" type="background" :paint="{ 'background-color': '#eef' }" />
</MapLibre>
```

- **Nested `<Source><Layer/></Source>` auto-binds** the layer to its parent source via injected context — no `source` attr needed.
- **Flat `<Layer source="id" />`** directly under `<MapLibre>` also works, for background layers (no source) and cross-source references.
- **Both shapes coexist with `:sources` / `:layers`.** A config array and declarative children feed the **same id-keyed registry** through the same style-load-gated `addSource` / `addLayer` reconcile; on an id collision the declarative child wins (last-writer-wins, matching the engine's own reconcile).

`<Source>` takes `id` (required) plus `:spec` (the `SourceSpecification`); `<Layer>` takes `id` (required), `type`, `:paint` / `:layout`, an optional `source` (for the flat shape), `source-layer` (the `sourceLayer` prop, kebab in templates; for vector sources), `:filter`, `:minzoom` / `:maxzoom`, `:metadata`, and `beforeId` for draw order. Changing a `<Source>` or `<Layer>` `id` unregisters the old id and registers the new one. This dogfoods Rozie's own [`$provide` / `$inject` cross-component context primitive](/guide/features) — the map provides the registry, each child injects it and registers on mount / updates on prop change / unregisters on unmount. The big incumbents still ship deeper component catalogs (see the [comparison page](/components/maplibre-comparison#declarative-children)) — Rozie's declarative children are a curated subset that works identically on all six targets.

Every `@rozie-ui/maplibre-*` package exports `Source` and `Layer` next to `MapLibre`:

| Target | Import | Tags |
| --- | --- | --- |
| React, Vue, Svelte, Solid | `import { MapLibre, Source, Layer } from '@rozie-ui/maplibre-<target>'` | `<MapLibre>` / `<Source>` / `<Layer>` |
| Angular | `import { MapLibre, Source, Layer } from '@rozie-ui/maplibre-angular'` (add all three to `imports`) | `<rozie-map-libre>` / `<rozie-source>` / `<rozie-layer>` |
| Lit | `import '@rozie-ui/maplibre-lit'` registers all three elements | `<rozie-map-libre>` / `<rozie-source>` / `<rozie-layer>` |

## Hit-testing layer features

Set `:interactiveLayerIds` to the layer ids you want hit-testing on. `@map-mouseenter` / `@map-mouseleave` then fire with the hit `features` in the payload, and the four map-level pointer events (`@map-click` / `@map-dblclick` / `@map-contextmenu` / `@map-mousemove`) fill their `features` by hit-testing those layers under the pointer (`[]` when none are set):

```vue
<MapLibre
  :sources="sources"
  :layers="layers"
  :interactive-layer-ids="['route-line']"
  @map-mouseenter="(e) => (hovered = e.features[0]?.id)"
  @map-mouseleave="() => (hovered = null)"
/>
```

## Sources & layers wait for the style to load

`addSource` / `addLayer` only work after the style has loaded. The wrapper tracks readiness from the style's own lifecycle: `styledataloading` marks the style not ready, and `style.load` marks it ready and re-runs the reconcile. An update that arrives while the style is not ready is not lost, because the next `style.load` applies the current arrays. The same re-run restores your sources and layers after a `mapStyle` swap (a new style wipes imperatively-added ones). The wrapper does **not** gate on `map.isStyleLoaded()`: in maplibre-gl 5 that returns `false` while any tile is loading, which would drop updates made during a pan or the initial fetch. You don't have to sequence any of this yourself — bind the arrays and the wrapper handles the timing.

## See also

- [MapLibre showcase & API](/components/maplibre): the `sources` / `layers` / `interactiveLayerIds` prop rows, the 22 events, and the imperative handle.
- [MapLibre libraries comparison](/components/maplibre-comparison#declarative-children): how the declarative-children subset compares to the big-framework wrappers.
