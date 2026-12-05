---
"@rozie-ui/maplibre-react": minor
"@rozie-ui/maplibre-vue": minor
"@rozie-ui/maplibre-svelte": minor
"@rozie-ui/maplibre-angular": minor
"@rozie-ui/maplibre-solid": minor
"@rozie-ui/maplibre-lit": minor
---

A correctness pass over the MapLibre component before the other five packages debut. It adds two events, five `<Layer>` props and controlled popup / marker behaviour, and fixes a set of data-loss bugs in the sources / layers reconcile.

New:

- `popupClose` event, `{ id, index }`: a popup was closed by the user (its X button or `closeOnClick`). The entry stays in `popups`, closed. Remove it to keep it closed; re-supplying the array reopens it. Closures the wrapper makes itself never fire it.
- `markerDragend` event, `{ id, index, lngLat }`: a draggable marker was dropped. Write the new position back into the `markers` entry, or the next reconcile restores the array value.
- `<Layer>` props `sourceLayer` (`source-layer` in templates), `filter`, `minzoom`, `maxzoom` and `metadata`, so vector-tile layers can be declared. The `layers` config array honors the same style-spec keys.
- Markers now update `offset` and `draggable` in place and rebuild the engine marker on an `anchor` change. Popups reopen when their entry is re-supplied.

Fixed:

- `sources` and `layers` now survive a `mapStyle` swap, and updates made while tiles are loading are applied instead of dropped (the wrapper waits on the style's own `style.load` instead of `isStyleLoaded()`).
- A GeoJSON source is re-sent through `setData` only when its `data` reference changes, not on every reconcile.
- Vector layers with `source-layer` work. Existing layers reconcile `filter`, zoom range and draw order (`beforeId`), re-add on a `type` / `source` / `source-layer` / `metadata` change, and reset `paint` / `layout` keys you remove.
- A non-GeoJSON source spec change re-adds the source and its layers; removing a source removes the layers that use it first; changing a `<Source>` / `<Layer>` `id` unregisters the old id.
- A source with no `spec` yet is skipped, and a malformed one reports through the `error` event (`{ type, error, sourceId | layerId }`) instead of aborting the rest of the reconcile.
- With `bounds` set, the fitted camera is written back into the `center` / `zoom` models after mount; a programmatic `zoom` the engine clamps (above `maxZoom`) echoes the clamped value back; a prop write during a handle `flyTo` keeps the prop value.
- Hover (`mapMouseenter` / `mapMouseleave`) keeps working after a React StrictMode remount or a Lit disconnect / reconnect.
- The map is only constructed when a `window` exists, and `getMap()` returns `null` after destroy.

Behaviour changes a `@rozie-ui/maplibre-solid` 0.1.7 consumer will notice:

- `options` now beats a curated prop that is left at its default (`options: { dragRotate: false }` stays disabled). A curated prop set to a non-default value still wins over `options`.
- `'attribution'` in `controls` replaces the default attribution control instead of adding a second one, and `controls` is only re-applied when its content changes.
- The four map-level pointer events (`mapClick`, `mapDblclick`, `mapContextmenu`, `mapMousemove`) now fill `features` by hit-testing the `interactiveLayerIds` layers under the pointer; it was always `[]`.

Vue and Svelte watch `markers`, `popups`, `sources` and `layers` shallowly: replace the array (or the GeoJSON `data` object) instead of mutating it in place.
