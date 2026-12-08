# @rozie-ui/maplibre-react

## 0.2.1

### Patch Changes

- 7d377b0: React: the internal merged `props` type of a component now includes `| undefined` for a non-model prop declared `default: undefined` (as `default: null` already included `| null`). Under a strict compile the merge line `x: _props.x ?? undefined` produced a TS2322 for every such prop (a `tsType` prop such as a map `paint` or `layout`). This is an internal body type: the public prop types and the `.d.ts` are unchanged.
  - @rozie/runtime-react@0.11.2

## 0.2.0

### Minor Changes

- a1c5287: A correctness pass over the MapLibre component before the other five packages debut. It adds two events, five `<Layer>` props and controlled popup / marker behaviour, and fixes a set of data-loss bugs in the sources / layers reconcile.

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
  - Props, events, the handle and slot params are now typed, so code that leaned on the old loose `any` types may need annotations. For example `center` is the `[lng, lat]` tuple (`MapLibreLngLat`), not `number[]`, and an event handler's parameter is its payload type rather than `any`.

  React:
  - Removing two `<Source>` or two `<Layer>` children in one render now removes both. The registry's `unregister` was compiled over a stale copy of the registry, so the second removal of a commit overwrote the first and one layer stayed on the map. It now compiles to a functional updater.
  - Under React StrictMode (development), the camera `$watch`es no longer fire once at mount with the initial model values, so a `bounds`-fitted camera is no longer reset to `[0, 0]` / zoom 1 on mount. Production builds were unaffected.
  - A nested `<Layer>` now follows a `<Source>` whose `id` changes. It kept reporting the old source id to the map, because the helper that resolves it was compiled with a dependency list that did not include the injected source context. The renamed source's layers now re-bind to the new id.
  - The `marker`, `popup` and `control` slots now render inside the wrapper's own React tree through `createPortal`, instead of each item mounting into its own detached React root. A context provided above `<MapLibre>` (a provider, router, theme or store, or a Rozie `$provide`) is now readable from inside marker, popup and control content, and synthetic events from that content bubble through the wrapper's React ancestors. React development and StrictMode builds no longer log a `flushSync was called from inside a lifecycle method` warning per marker or popup, and a marker's or popup's content still updates in place.

  Vue, Svelte and Solid:
  - The `marker`, `popup` and `control` slots now read the context provided above `<MapLibre>` (an app-level `provide`, a `provide()` or `setContext()` in an ancestor, a Solid context, or a Rozie `$provide`) from inside the marker, popup and control content. Vue mounts the slot content through a bridge that carries the wrapper's app context and provides, Svelte passes the wrapper's contexts to `mount`, and Solid renders under the wrapper's owner, so it also works when the map event, timer or promise that fills the slot runs outside any component.

  Lit:
  - A nested `<Layer>` now follows a `<Source>` whose `id` changes. A `<Source>`'s provided context reads only its `id` prop, which Lit never re-published, and the layer's watch over the resolved source id tracked nothing. The source re-publishes when `id` changes and the layer's watch re-runs.

  Angular:
  - Inputs declared with an explicit `default: undefined` now publish `InputSignal<T | undefined>`, so a `strictTemplates` consumer can bind a possibly-undefined value to `<Layer>` `type` / `paint` / `layout` / `source` / `sourceLayer` / `filter` / `minzoom` / `maxzoom` / `metadata` / `beforeId`, `<Source>` `spec` and `<MapLibre>` `mapStyle` / `bounds` / `maxBounds`. They were published without `undefined`.

  Vue and Svelte watch `markers`, `popups`, `sources` and `layers` shallowly: replace the array (or the GeoJSON `data` object) instead of mutating it in place.

  Typed public surface:
  - Every prop, event payload, slot parameter and handle verb now has a real TypeScript type on all six targets. `center` and its change event are the `[lng, lat]` tuple `MapLibreLngLat`; the six pointer events carry `MapLibrePointerPayload`; `popupClose`, `markerDragend` and `error` carry `MapLibrePopupClosePayload`, `MapLibreMarkerDragendPayload` and `MapLibreErrorPayload`; the other 13 events carry maplibre-gl's own `MapEventType` payloads. The 15 handle verbs take and return maplibre-gl's option and result types.
  - `mapStyle`, `bounds`, `maxBounds`, `fitBoundsOptions`, `markers`, `popups`, `sources`, `layers`, `interactiveLayerIds`, `controls` and `options` are typed, as are the `marker`, `popup` and `control` slot parameters and every `<Source>` / `<Layer>` prop (`type` / `paint` / `layout` from `LayerSpecification`, `filter` from `FilterSpecification`, `spec` from `SourceSpecification`).
  - The family types (`MapLibreLngLat`, `MapLibrePointerPayload`, `MapLibreMarkerEntry`, `MapLibrePopupEntry`, `MapLibreSourceEntry`, `MapLibreLayerEntry`, `MapLibreControl`, `MapLibreStyle`, and the rest) and the maplibre-gl types they build on (`LngLatLike`, `LayerSpecification`, `SourceSpecification`, `StyleSpecification`, ...) are importable from each package entry. `MapLibreHandle` is exported on React, Solid and Vue; Lit exports `RozieMapLibreEventMap`.
  - `@rozie-ui/maplibre-vue` ships a JetBrains `web-types.json` and `@rozie-ui/maplibre-lit` ships a Custom Elements Manifest (`custom-elements.json`), each covering `MapLibre`, `Source` and `Layer`, for completion in PhpStorm, WebStorm and VS Code.

- a1c5287: Nine MapLibre events were renamed so they no longer share a name with the native DOM events that bubble out of the map. The six pointer events (`click`, `dblclick`, `contextmenu`, `mousemove`, `mouseenter`, `mouseleave`) collided with the mouse events that bubble out of the canvas, and the three drag-pan events (`dragstart`, `drag`, `dragend`) collided with the HTML5 drag events that bubble out of draggable content such as an `<img>` inside a marker slot. The collision made an Angular `(click)` on the host, or a Lit `click` listener, fire twice: once with the map payload and once with the native event. The payload shapes are unchanged (the pointer events still carry `{ lngLat, point, features, originalEvent }`, the drag events the engine event), and the other 11 events (`load`, `idle`, `move`, `rotate`, `error`, `styledata`, `sourcedata`, `moveend`, `zoomend`, `rotateend`, `pitchend`) keep their names.

  Migration for `@rozie-ui/maplibre-solid` consumers (the only one of the six packages that has been published; 0.1.7 is on npm):

  | Before          | After              |
  | --------------- | ------------------ |
  | `onClick`       | `onMapClick`       |
  | `onDblclick`    | `onMapDblclick`    |
  | `onContextmenu` | `onMapContextmenu` |
  | `onMousemove`   | `onMapMousemove`   |
  | `onMouseenter`  | `onMapMouseenter`  |
  | `onMouseleave`  | `onMapMouseleave`  |
  | `onDragstart`   | `onMapDragstart`   |
  | `onDrag`        | `onMapDrag`        |
  | `onDragend`     | `onMapDragend`     |

  The react, vue, svelte, angular and lit packages were never published, so they debut with the new names and have nothing to migrate. For reference, the names per target, `mapClick` and `mapDragstart` shown (the other seven follow the same pattern): React and Solid `onMapClick` / `onMapDragstart`, Vue `@map-click` / `@map-dragstart`, Svelte `onmapclick` / `onmapdragstart`, Angular `(mapClick)` / `(mapDragstart)`, Lit `map-click` / `map-dragstart`.

  This is a breaking change for `@rozie-ui/maplibre-solid` 0.1.7 consumers, hence `minor` on 0.x.

### Patch Changes

- a1c5287: Regenerated with the compiler fixes found while building `@rozie-ui/select`. Depending on the target and the component:
  - Angular: a two-way (`model: true`) prop is now controlled while the consumer binds a value — a write by the component only emits `<name>Change`, so a consumer that refuses the change keeps the control on its value. The prop keeps its `ModelSignal` type. `$onUpdate` hooks now run (after every render); they never ran before. An output named like a native bubbling event (`change`, `submit`, `reset`, `select`) no longer also delivers the native event to a consumer's binding.
  - Vue: a two-way prop bound one-way (`:value` without `v-model`) is now controlled too: the component's write emits `update:value` and the control keeps the consumer's value.
  - React: an `$expose` verb now runs in `flushSync`, so calls made in one tick each see what the call before left; primitive script constants are plain `const`s; a body statement no longer reads a binding declared after it on the first render.
  - Svelte, Solid: a `$watch` now sees a `$data` write made in `$onMount`.
  - Lit: a `$watch` whose getter reads both props and `$data` re-runs when only the prop changes; duplicated comments in lifecycle bodies are gone.

- a1c5287: First npm release of the React, Vue, Svelte, Angular and Lit packages. The Solid package has been on npm since September 2026; this version brings all six targets to the same component revision.
- a1c5287: React and Solid: slot props passed to the component are no longer part of the attribute pass-through spread onto its root element. On Solid a slot render function passed as `<name>Slot` (or a `slots` record) was written to the DOM as an attribute holding the function source; on React the slot members (`render<Name>`, `children`, `slots`) were left in the rest bucket. Regenerated with the compiler fix; no API change.
- a1c5287: Props types now accept the root element's HTML attributes when a component passes attributes through to a single root element (typed public surface, phase 3).
  - React: `interface XProps extends Omit<React.ComponentPropsWithoutRef<'<tag>'>, …>` — `className`, `style`, `id`, `aria-*`, `data-*`, element-specific attributes (`disabled` on a `<button>` root, …) and DOM listeners typecheck without a cast.
  - Solid: the same with `ComponentProps<'<tag>'>`.
  - Svelte: `interface Props extends Omit<SvelteHTMLElements['<tag>'], …>` replaces `[key: string]: unknown`. **This is stricter:** an attribute the root element does not support, which the old index signature accepted, is now a type error.
  - The component's own props win on a name collision. `children` stays rejected when the component has no default slot, as do the content-replacing `dangerouslySetInnerHTML` (React) and `innerHTML` / `innerText` / `textContent` (Solid).
  - An `<svg>` root gets the SVG element's attributes (`fill`, `stroke`, `viewBox`, …). Any other non-HTML root (a custom element) gets the generic `HTMLAttributes<HTMLElement>` on React and Solid, and Svelte's permissive custom-element entry.
  - Components with `inherit-attrs="false"`, an `r-if` root or a component root are unchanged. Vue, Angular and Lit are unchanged; they already accepted pass-through attributes.

  The `.d.rozie.ts` sidecars (React, Solid, Svelte) carry the same types. Types only — no runtime change.
  - @rozie/runtime-react@0.11.1

## 0.1.2

### Patch Changes

- @rozie/runtime-react@0.2.1

## 0.1.1

### Patch Changes

- @rozie/runtime-react@0.2.0
