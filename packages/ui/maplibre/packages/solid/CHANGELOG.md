# @rozie-ui/maplibre-solid

## 0.2.1

### Patch Changes

- 640a0c2: Regenerated with the compiler fix for portal-slot teardown. When one portal fill throws while it is torn down, the other fills are still torn down and the error is reported with `console.error`. A fill whose teardown throws is torn down once, not twice. Public API is unchanged.
- 640a0c2: Regenerated with the compiler fix for `$onMount` cleanups. A value returned from an `$onMount` setup is now registered as a cleanup only when it is a function; before, any truthy value was registered and then called at unmount. Public API is unchanged.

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

- @rozie/runtime-solid@0.11.1

## 0.1.7

### Patch Changes

- cf49212: Regenerated with the compiler fixes found while building `@rozie-ui/select`. Depending on the target and the component:
  - Angular: a two-way (`model: true`) prop is now controlled while the consumer binds a value — a write by the component only emits `<name>Change`, so a consumer that refuses the change keeps the control on its value. The prop keeps its `ModelSignal` type. `$onUpdate` hooks now run (after every render); they never ran before. An output named like a native bubbling event (`change`, `submit`, `reset`, `select`) no longer also delivers the native event to a consumer's binding.
  - Vue: a two-way prop bound one-way (`:value` without `v-model`) is now controlled too: the component's write emits `update:value` and the control keeps the consumer's value.
  - React: an `$expose` verb now runs in `flushSync`, so calls made in one tick each see what the call before left; primitive script constants are plain `const`s; a body statement no longer reads a binding declared after it on the first render.
  - Svelte, Solid: a `$watch` now sees a `$data` write made in `$onMount`.
  - Lit: a `$watch` whose getter reads both props and `$data` re-runs when only the prop changes; duplicated comments in lifecycle bodies are gone.
  - @rozie/runtime-solid@0.10.0

## 0.1.6

### Patch Changes

- 67902f8: React and Solid: slot props passed to the component are no longer part of the attribute pass-through spread onto its root element. On Solid a slot render function passed as `<name>Slot` (or a `slots` record) was written to the DOM as an attribute holding the function source; on React the slot members (`render<Name>`, `children`, `slots`) were left in the rest bucket. Regenerated with the compiler fix; no API change.
  - @rozie/runtime-solid@0.9.1

## 0.1.5

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- Updated dependencies [c362398]
  - @rozie/runtime-solid@0.9.0

## 0.1.4

### Patch Changes

- a9d67cb: Typed public surface, phase 1: a component can now declare real TypeScript types for its events, slot parameters and imperative handle, and a consumer on any target sees them instead of `any`. See the new guide, "Typed public surface".

  Four opt-in authoring features (a component that uses none of them compiles exactly as before; all are types-only, with no runtime change on any target):
  - `<types>` block: type-only statements (`import type`, `interface`, `type`, and `export` of those) hoisted into every target and re-exported from the package entry. Anything else is an error (ROZ019, ROZ020). A `<types>` import that clashes with a `<script>` import is ROZ024; an identical duplicate is dropped silently. A `<types>` name that collides with a generated name (`<Name>Props`, `<Name>Handle`, `Rozie<Name>EventMap`, slot context interfaces, …), with a name the compiled module imports (a `<components>` key, its `<Local>Handle`, or a framework / `@rozie/runtime-*` import such as `ReactNode` or `TemplateRef`, reserved on every target), or with a top-level `<script>` declaration is ROZ025.
  - `<emits>` block: `{ name: { payload?: '<type>', docs?: {...} } }`. When present it is the complete list: an undeclared `$emit` is an error (ROZ151), reported at the `$emit` call, and a declared event that is never emitted is a warning (ROZ152), reported at its `<emits>` entry. A `$emit` whose argument count does not match the declared payload is a warning (ROZ157), reported at the call. Invalid entries (including a repeated event name or `payload`/`docs` key), types and docs are ROZ021, ROZ022 and ROZ023. React and Solid get `onX?: (payload: P) => void`, Vue a typed `defineEmits`, Svelte a lowercase `onx` callback, Angular `output<P>()`, and Lit a `CustomEvent<P>` with a generated `Rozie<Name>EventMap` and typed `addEventListener`/`removeEventListener` overloads.
  - `<slot :param-types="{ row: 'Row' }">` types a slot parameter (unknown key ROZ153, malformed value ROZ154).
  - `$expose(verbs, signatures)`: a compile-time-only second argument typing the handle (unknown verb ROZ155, malformed ROZ156). The signature strings are stripped from every emitted module. A verb without a signature keeps its implementation's own types when it has them (a return-type annotation or an annotated `const`, in `<script lang="ts">`) on every target; only a fully untyped verb is `(...args: any[]) => any`.

  Also in this release:
  - The component manifest (`rozie-manifest.json`) is schema v2 and carries emit payloads, expose signatures, the `<types>` text and slot `:param-types`. The reader still accepts v1, so composing an already-published v1 package keeps working. Composing a package whose leaves ship a v2 manifest (`@rozie-ui/popover`, `@rozie-ui/combobox`, …) from your own `.rozie` requires `@rozie/*` at or above this release; a compiler that is too old now says so in ROZ988 (upgrade the toolchain) instead of advising a reinstall of the primitive.
  - `.d.rozie.ts` sidecars now carry `<types>` and type slots and events exactly as each compiled module does. Apart from `<types>`, these changes apply to every component, not only to ones that use the new features: Solid `<slot>Slot` props and JSX.Element shapes; Svelte Snippet shapes and lowercase handler names; no spurious `render<X>` props on Vue, Angular and Lit (Lit declares its slot receivers on the element class instead); no `on<X>` props on Lit; and on Angular, every component with events loses its spurious `on<Event>` props, and the declared class gets typed `OutputEmitterRef<T>` outputs from the same derivation as the compiled `output()` fields (`T` is the declared payload, otherwise `void`, or `unknown` when an untyped `$emit` passes a payload). The `<Name>Handle` of an `$expose` component now keeps the type of a verb declared as an annotated `const` (`const add: AddFn = …`) instead of `(...args: any[]) => any` (or the implementation's own signature). A Solid scoped default slot now accepts a function child.
  - Text such as `<script`, `<style`, `<title` or `<textarea` inside a `<types>`, `<emits>`, `<props>`, `<data>`, `<listeners>` or `<components>` body (in a comment, a docs string, or a generic like `Array<Style>`) no longer desynchronises the block splitter. Those bodies are now opaque to the HTML tokenizer.

  Untyped-handler convergence (the one planned typing change for components that do not opt in; the sidecar fixes above reach them too): an untyped event handler is now `(...args: any[]) => void` on every target. The shared `.d.ts` sidecar, Solid and Svelte used to emit `unknown[]`, which rejected handlers written with a concrete parameter type; React already used `any[]`. The generated sources of the Solid and Svelte leaves (and the React `.d.ts`) change accordingly, hence the patch bumps. `@rozie-ui/sortable-list-solid` and `@rozie-ui/switch-solid` also pick up the scoped-default-slot function-child fix.

  `@rozie-ui/popover-*` and `@rozie-ui/fullcalendar-*` adopt the features and are bumped minor, because typed events can reject a previously accepted wrong-typed handler:
  - popover: the `anchor` slot context is typed (including the new `panelId: string`) and the handle (`show`, `hide`, `toggle`, `reposition`) is typed. Its open state's change event is the `open` model's (Lit: `open-change`, now in `RoziePopoverEventMap` as `CustomEvent<boolean>`).
  - fullcalendar: 11 typed events (for example `eventClick` with `jsEvent: MouseEvent | KeyboardEvent`, and `unselect` with `jsEvent: UIEvent | null`), 10 typed portal slot arguments and 16 typed handle verbs. The `<types>` names are re-exported from every package entry, and the package barrels re-export the handle types and Lit event maps.
  - Both families generate their README event tables from `<emits>` and no longer ship `scripts/event-manifest.mjs`.

- a9d67cb: Props types now accept the root element's HTML attributes when a component passes attributes through to a single root element (typed public surface, phase 3).
  - React: `interface XProps extends Omit<React.ComponentPropsWithoutRef<'<tag>'>, …>` — `className`, `style`, `id`, `aria-*`, `data-*`, element-specific attributes (`disabled` on a `<button>` root, …) and DOM listeners typecheck without a cast.
  - Solid: the same with `ComponentProps<'<tag>'>`.
  - Svelte: `interface Props extends Omit<SvelteHTMLElements['<tag>'], …>` replaces `[key: string]: unknown`. **This is stricter:** an attribute the root element does not support, which the old index signature accepted, is now a type error.
  - The component's own props win on a name collision. `children` stays rejected when the component has no default slot, as do the content-replacing `dangerouslySetInnerHTML` (React) and `innerHTML` / `innerText` / `textContent` (Solid).
  - An `<svg>` root gets the SVG element's attributes (`fill`, `stroke`, `viewBox`, …). Any other non-HTML root (a custom element) gets the generic `HTMLAttributes<HTMLElement>` on React and Solid, and Svelte's permissive custom-element entry.
  - Components with `inherit-attrs="false"`, an `r-if` root or a component root are unchanged. Vue, Angular and Lit are unchanged; they already accepted pass-through attributes.

  The `.d.rozie.ts` sidecars (React, Solid, Svelte) carry the same types. Types only — no runtime change.
  - @rozie/runtime-solid@0.8.0

## 0.1.3

### Patch Changes

- 4f2148d: **Debut — the Solid target of eight families publishes for the first time.** The React/Vue/
  Svelte/Lit/Angular targets of these eight families (`dialog`, `listbox`, `maplibre`,
  `number-field`, `pagination`, `resizable`, `slider`, `switch`) remain unpublished for now, held
  back until they get their own dogfooding pass — only the Solid leaf of each debuts in this
  release:
  - `@rozie-ui/dialog-solid` — headless WAI-ARIA modal dialog on the native `<dialog>` element
    (top-layer, `::backdrop` scrim, focus trap, Esc-to-dismiss, scroll-lock).
  - `@rozie-ui/listbox-solid` — a headless WAI-ARIA listbox/combobox primitive (single + multi
    select, type-ahead, virtualized keyboard navigation).
  - `@rozie-ui/maplibre-solid` — MapLibre GL map component.
  - `@rozie-ui/number-field-solid` — an accessible numeric input with stepper controls.
  - `@rozie-ui/pagination-solid` — page-range navigation control.
  - `@rozie-ui/resizable-solid` — resizable split-pane primitive.
  - `@rozie-ui/slider-solid` — an accessible range/slider control.
  - `@rozie-ui/switch-solid` — an accessible on/off switch control.

  Each ships with the same day-one fixes as every other Solid leaf in this release, since none of
  these eight has published before and there is no prior version to compare against:
  - **Compiled-JS-by-default packaging.** `import`/`require` resolve to plain compiled DOM output
    (`dist/index.{mjs,cjs}`); Solid JSX is kept only behind the `solid` export condition
    (`dist/source/<entry>.jsx`), which `vite-plugin-solid`/SolidStart resolve and compile
    themselves. No workaround needed in a default `vite-plugin-solid` setup, and any bundler
    without a Solid plugin still works.
  - **Boolean HTML attributes lower correctly** — a bare attribute like `disabled` emits Solid's
    strict-typed `disabled={true}` JSX boolean form rather than the string `disabled=""`, which
    would otherwise fail typecheck (`TS2322`) in a consumer's own strict build.
  - **Theming — design-system bridges yield to an ancestor's own tokens.** Each of these families'
    `bootstrap`/`material`/`shadcn` theme bridges resolve their mapped CSS custom properties on the
    component itself with the design system's variable as the fallback, so a token set on any
    ancestor (`:root`, `.dark`, a themed wrapper) always wins over the bridge's own mapping — see
    the theming changeset in this same release for the full description of the underlying fix
    applied across the whole component catalogue.

  `solid-js ^1.8` is a required peer on all eight, consistent with every other Solid leaf.

- Updated dependencies [4f2148d]
  - @rozie/runtime-solid@0.7.5

## 0.1.2

### Patch Changes

- @rozie/runtime-solid@0.2.1

## 0.1.1

### Patch Changes

- @rozie/runtime-solid@0.2.0
