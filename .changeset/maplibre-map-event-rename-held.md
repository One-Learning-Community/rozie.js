---
"@rozie-ui/maplibre-react": minor
"@rozie-ui/maplibre-vue": minor
"@rozie-ui/maplibre-svelte": minor
"@rozie-ui/maplibre-angular": minor
"@rozie-ui/maplibre-solid": minor
"@rozie-ui/maplibre-lit": minor
---

The six MapLibre pointer events were renamed so they no longer share a name with the native DOM events that bubble out of the map canvas. That collision made an Angular `(click)` on the host, or a Lit `click` listener, fire twice: once with the map payload and once with the native `MouseEvent`. The payload shape (`{ lngLat, point, features, originalEvent }`) is unchanged, and the other 14 events (`load`, `idle`, `move`, `rotate`, `dragstart`, `drag`, `dragend`, `error`, `styledata`, `sourcedata`, `moveend`, `zoomend`, `rotateend`, `pitchend`) keep their names.

Migration, `click` shown (`dblclick`, `contextmenu`, `mousemove`, `mouseenter` and `mouseleave` follow the same pattern with `mapDblclick`, `mapContextmenu`, `mapMousemove`, `mapMouseenter`, `mapMouseleave`):

| Target | Before | After |
| --- | --- | --- |
| React | `onClick` | `onMapClick` |
| Vue | `@click` | `@map-click` |
| Svelte | `onclick` | `onmapclick` |
| Angular | `(click)` | `(mapClick)` |
| Solid | `onClick` | `onMapClick` |
| Lit | `click` | `map-click` |

The other five events map the same way per target: React and Solid `onMapDblclick` / `onMapContextmenu` / `onMapMousemove` / `onMapMouseenter` / `onMapMouseleave`; Vue `@map-dblclick` / `@map-contextmenu` / `@map-mousemove` / `@map-mouseenter` / `@map-mouseleave`; Svelte `onmapdblclick` / `onmapcontextmenu` / `onmapmousemove` / `onmapmouseenter` / `onmapmouseleave`; Angular `(mapDblclick)` / `(mapContextmenu)` / `(mapMousemove)` / `(mapMouseenter)` / `(mapMouseleave)`; Lit `map-dblclick` / `map-contextmenu` / `map-mousemove` / `map-mouseenter` / `map-mouseleave`.

This is a breaking change for `@rozie-ui/maplibre-solid` 0.1.7 consumers, hence `minor` on 0.x.
