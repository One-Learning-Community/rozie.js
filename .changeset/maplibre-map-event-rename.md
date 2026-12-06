---
"@rozie-ui/maplibre-react": minor
"@rozie-ui/maplibre-vue": minor
"@rozie-ui/maplibre-svelte": minor
"@rozie-ui/maplibre-angular": minor
"@rozie-ui/maplibre-solid": minor
"@rozie-ui/maplibre-lit": minor
---

Nine MapLibre events were renamed so they no longer share a name with the native DOM events that bubble out of the map. The six pointer events (`click`, `dblclick`, `contextmenu`, `mousemove`, `mouseenter`, `mouseleave`) collided with the mouse events that bubble out of the canvas, and the three drag-pan events (`dragstart`, `drag`, `dragend`) collided with the HTML5 drag events that bubble out of draggable content such as an `<img>` inside a marker slot. The collision made an Angular `(click)` on the host, or a Lit `click` listener, fire twice: once with the map payload and once with the native event. The payload shapes are unchanged (the pointer events still carry `{ lngLat, point, features, originalEvent }`, the drag events the engine event), and the other 11 events (`load`, `idle`, `move`, `rotate`, `error`, `styledata`, `sourcedata`, `moveend`, `zoomend`, `rotateend`, `pitchend`) keep their names.

Migration for `@rozie-ui/maplibre-solid` consumers (the only one of the six packages that has been published; 0.1.7 is on npm):

| Before | After |
| --- | --- |
| `onClick` | `onMapClick` |
| `onDblclick` | `onMapDblclick` |
| `onContextmenu` | `onMapContextmenu` |
| `onMousemove` | `onMapMousemove` |
| `onMouseenter` | `onMapMouseenter` |
| `onMouseleave` | `onMapMouseleave` |
| `onDragstart` | `onMapDragstart` |
| `onDrag` | `onMapDrag` |
| `onDragend` | `onMapDragend` |

The react, vue, svelte, angular and lit packages were never published, so they debut with the new names and have nothing to migrate. For reference, the names per target, `mapClick` and `mapDragstart` shown (the other seven follow the same pattern): React and Solid `onMapClick` / `onMapDragstart`, Vue `@map-click` / `@map-dragstart`, Svelte `onmapclick` / `onmapdragstart`, Angular `(mapClick)` / `(mapDragstart)`, Lit `map-click` / `map-dragstart`.

This is a breaking change for `@rozie-ui/maplibre-solid` 0.1.7 consumers, hence `minor` on 0.x.
