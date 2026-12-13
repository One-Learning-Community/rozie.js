# @rozie-ui/fullcalendar-lit

## 0.3.1

### Patch Changes

- b2e2b54: Every FullCalendar event ref now carries `url` and `extendedProps`. `FullCalendarEventRef` is `{ id, title, start, end, allDay, url, extendedProps }` on `eventClick`, `eventMouseEnter`, `eventMouseLeave`, `eventDrop` and `eventResize` (both `event` and `oldEvent`), and on each entry of `eventsSet`. `url` is `''` when the event has none. `extendedProps` is FullCalendar's own object for the event, not a copy, so your custom fields come back on every payload with no `getApi().getEventById(id)` lookup. Treat it as read-only; change a value through `getApi()?.getEventById(id)?.setExtendedProp(name, value)`.

  The fields are additive, but TypeScript code that builds a `FullCalendarEventRef` by hand (a test double, for instance) must now include `url` and `extendedProps`.

  The README Events section now lists the ref fields and the `getApi()?.getEventById(event.id)` lookup for the live event. The Vue README also explains why a wrapper component that re-emits these events under the same names must declare `emits`: without it, Vue passes the parent's listener through to the calendar as well, and it runs a second time with the bare event ref.

## 0.3.0

### Minor Changes

- 9bd8ac7: **Breaking: FullCalendar 7.** The component now runs on FullCalendar 7.1 only. To stay on FullCalendar 6, keep the previous release line. To upgrade:
  - **Packages.** The peers are now `fullcalendar` (`^7.1`) and `temporal-polyfill` (`^1.0.7`). Remove `@fullcalendar/core`, `@fullcalendar/daygrid`, `@fullcalendar/timegrid` and `@fullcalendar/interaction`, and run `npm i fullcalendar temporal-polyfill`. The list and multi-month views moved into the `fullcalendar` package (`fullcalendar/list`, `fullcalendar/multimonth`); add-ons that are still separate packages, such as `@fullcalendar/rrule`, need their 7.x versions.
  - **CSS.** FullCalendar 7 injects no CSS. On React, Vue, Svelte, Solid and Lit the component imports `fullcalendar/skeleton.css` and the classic theme's `theme.css` and `palette.css` itself, and registers the classic theme, so Vite and webpack apps still need no stylesheet import. **Angular:** the Angular package imports no CSS, so add the three CSS files to your global styles: `node_modules/fullcalendar/skeleton.css`, `node_modules/fullcalendar/themes/classic/theme.css` and `node_modules/fullcalendar/themes/classic/palette.css` in `angular.json` `styles` for the Angular CLI, or `@import` them from a global stylesheet for analogjs/Vite. (Angular's webpack builders, which Karma uses, can't compile a `.css` imported from a library.) **Server-side rendering** (the other five): Node cannot import the `.css` files, so a server build that loads the package unbundled fails on them; add the package to Vite's `ssr.noExternal` (Nuxt: `build.transpile`), or import it dynamically on the client only. **Tests:** in Vitest add the package to `test.server.deps.inline`; Jest needs a `.css` `moduleNameMapper` and a `transformIgnorePatterns` that transforms the ES-module-only `fullcalendar`, `@fullcalendar/*`, `@full-ui/*`, `preact`, `temporal-polyfill` and `temporal-utils`. FullCalendar 7 uses hashed class names and `--fc-classic-*` custom properties, so CSS written against v6 `.fc-*` classes needs rewriting.
  - **Themes.** To use another FullCalendar 7 theme (monarch, forma, breezy, pulse), import its plugin and CSS and pass the plugin through `options.plugins`; it replaces the default classic theme. `plugins` applies at mount only, so remount the calendar to switch themes at runtime (Vue/React `key`, Svelte `{#key}`, Solid a `<For>` over a one-item array, Angular a one-item `@for` tracked by a key, Lit a new element). A theme registered globally through its `global.js` script is not detected, and classic is then registered as well.
  - **Dark mode.** Set `data-color-scheme="dark"` on any ancestor (such as `<html>`), or pass `options.colorScheme: 'dark'` for one calendar. On Lit it reaches the shadow root too.
  - **Slots follow FullCalendar 7's hook names.** Rename your fills (the framework binding follows the name, e.g. React `renderDayCell` becomes `renderDayCellTop`):

    | Old slot              | New slot                                                         |
    | --------------------- | ---------------------------------------------------------------- |
    | `dayCell`             | `dayCellTop`                                                     |
    | `slotLabel`           | `slotHeader`                                                     |
    | `weekNumber`          | `inlineWeekNumber` (day grid) and `weekNumberHeader` (time grid) |
    | `nowIndicatorContent` | `nowIndicatorHeader` (axis) and `nowIndicatorLine` (line)        |
    | `allDayContent`       | `allDayHeader`                                                   |
    | `slotLaneContent`     | removed; FullCalendar 7 has no such hook                         |

    `event`, `dayHeader`, `moreLink` and `noEventsContent` keep their names.

  - **Types.** The re-exported slot argument types follow FullCalendar 7's `*Arg` → `*Info` rename and are not aliased: `EventContentArg` → `EventDisplayInfo`, `DayCellContentArg` → `DayCellInfo`, `DayHeaderContentArg` → `DayHeaderInfo`, `SlotLabelContentArg` → `SlotHeaderInfo`, `WeekNumberContentArg` → `InlineWeekNumberInfo` / `WeekNumberHeaderInfo`, `NowIndicatorContentArg` → `NowIndicatorHeaderInfo` / `NowIndicatorLineInfo`, `MoreLinkContentArg` → `MoreLinkInfo`, `AllDayContentArg` → `AllDayHeaderInfo`, `FullCalendarNoEventsContentArg` → `NoEventsInfo`; `SlotLaneContentArg` is gone. The emitted event payloads keep their shapes.
  - **Locales.** A `locale` code alone localizes dates but keeps FullCalendar's default week rules. For the locale's first day of the week (Monday for `de`), register the locale object: `import de from 'fullcalendar/locales/de'` and pass `options: { locales: [de] }`.
  - **`updateSize()`** is deprecated and does nothing: FullCalendar 7 resizes itself. It stays on the handle so existing code compiles, and will be removed later.
  - **Background events.** The `event` slot no longer renders background events; FullCalendar 7 renders them through `backgroundEventContent`, which you can pass through `options`.

  Every slot fill is still disposed when its cell goes away, now from FullCalendar 7's `*WillUnmount` hooks.

### Patch Changes

- Updated dependencies [309f7fd]
- Updated dependencies [ebabb95]
  - @rozie/runtime-lit@0.11.3

## 0.2.8

### Patch Changes

- 3099480: Slot content rendered into calendar cells is now unmounted when FullCalendar removes the cell, and when the calendar is destroyed. Previously it was never unmounted, so components inside those slots kept running and held on to their resources after the cell was gone. If one slot fill throws while it is being torn down, the others are still torn down.

  Known limitation on Angular: a slot fill that throws while being destroyed can still disrupt teardown, because Angular destroys those views before the wrapper's cleanup runs. This is the same as any native Angular child that throws on destroy.

## 0.2.7

### Patch Changes

- 79a1c7a: Regenerated with the template whitespace fix. Line breaks between tags in the source no longer reach the rendered DOM on Lit, and Angular keeps slot fallback content and the spaces around it as Vue renders them, so text no longer gains or loses a space next to an element. In `@rozie-ui/select-angular`, the option labels no longer render with a space before and after the label. No API change.

## 0.2.6

### Patch Changes

- Updated dependencies [affd555]
  - @rozie/runtime-lit@0.11.0

## 0.2.5

### Patch Changes

- a46443a: Lit: a component that is removed from the page and added back works again. Its mount code (`$onMount`) runs again after a real teardown, as on the other targets, so listeners, observers and engine instances are set up again instead of staying torn down. Moving an element within the same task (remove and re-append before it has torn down) keeps the running instance, as before. Mount code and top-level script statements that run again see the element's retained property values.

  Lit: a prop typed with a `<types>` alias made only of string literals (or only of number literals) is now a plain reflected attribute, so `<my-el mode="compact">` works in HTML. It used to be an `Object` property whose attribute value was parsed as JSON, which failed and left the prop `null`.

  Lit: a plain-HTML or Lit consumer (not compiled by Rozie) can fill ANY slot that passes params through the element's `rozieSlots` property, keyed by the slot name (`default` for the default slot): ``el.rozieSlots = { default: ({ item }) => html`<span>${item.label}</span>` }``. The record was only read for dynamically named slots and names that are not identifiers, so an entry for an ordinary scoped slot was silently ignored. It is now tried first for every scoped slot (portal slots excepted), and a component's `$slots.<name>` check counts a record fill as filled, so content gated by `r-if="$slots.<name>"` (for example command-palette's `icon` / `actions` / `trailing` row slots) renders for a record-only fill. A Rozie consumer's fill and the native `<slot>` fallback work as before.

  Changed — Lit: a component's events no longer bubble or cross shadow roots, as on the other targets. `$emit('name', payload)` now dispatches `new CustomEvent('name', { detail: payload, bubbles: false, composed: false })` on the element. A listener on the element itself (`@name=${…}` in a Lit template, `el.addEventListener('name', …)`, a Rozie consumer's `@name`) works as before. A listener on an ancestor element, or outside the shadow root the element sits in, no longer hears it: listen on the element itself. This also means an outer `@rozie-ui/sortable-list` no longer hears the `start` / `add` / `remove` / `reorder` / `end` events of a list nested inside its rows, so the `e.composedPath()[0]` check is no longer needed. Model `*-change` events already behaved this way.

  Lit: a wrapper that forwards `r-on="$listeners"` to a child Rozie component re-dispatches the child's events on its host for the event types its consumer listens for (`@name=${…}`, `addEventListener`), and keeps doing so after the wrapper is moved in the DOM. More generally, an `r-on` listener object re-attaches as soon as its element reconnects, instead of at the element's next render. Listeners added before the component was defined are not seen (the DOM cannot list them); see Cross-Framework Parity.

  Lit: a component whose first render ran after it had already been removed from the page no longer runs its mount code (`$onMount`, document listeners) while detached, where nothing would tear it down; it mounts when it is added back.

  The `@rozie-ui/*-lit` packages listed here are rebuilt with one or more of these fixes; none of them has a string-union prop.

- Updated dependencies [a46443a]
  - @rozie/runtime-lit@0.10.3

## 0.2.4

### Patch Changes

- 3c4b293: README fixes: Angular examples use the component's `<rozie-full-calendar>` selector (the PascalCase tag they showed fails to compile with NG8001).

## 0.2.3

### Patch Changes

- cf49212: Regenerated with the compiler fixes found while building `@rozie-ui/select`. Depending on the target and the component:
  - Angular: a two-way (`model: true`) prop is now controlled while the consumer binds a value — a write by the component only emits `<name>Change`, so a consumer that refuses the change keeps the control on its value. The prop keeps its `ModelSignal` type. `$onUpdate` hooks now run (after every render); they never ran before. An output named like a native bubbling event (`change`, `submit`, `reset`, `select`) no longer also delivers the native event to a consumer's binding.
  - Vue: a two-way prop bound one-way (`:value` without `v-model`) is now controlled too: the component's write emits `update:value` and the control keeps the consumer's value.
  - React: an `$expose` verb now runs in `flushSync`, so calls made in one tick each see what the call before left; primitive script constants are plain `const`s; a body statement no longer reads a binding declared after it on the first render.
  - Svelte, Solid: a `$watch` now sees a `$data` write made in `$onMount`.
  - Lit: a `$watch` whose getter reads both props and `$data` re-runs when only the prop changes; duplicated comments in lifecycle bodies are gone.
  - @rozie/runtime-lit@0.10.0

## 0.2.2

### Patch Changes

- 935985f: Every event ref now carries `allDay`: `FullCalendarEventRef` is `{ id, title, start, end, allDay }`. It is on `eventDrop` and `eventResize` (both `event` and `oldEvent`), and on `eventClick`, `eventMouseEnter`, `eventMouseLeave` and each `eventsSet` entry. In an `eventDrop` handler `event.allDay !== oldEvent.allDay` tells a drop onto or off the all-day row from a plain move, with no `getApi().getEventById(id)` lookup.

  The field is additive. TypeScript code that builds a `FullCalendarEventRef` by hand (a test double, for instance) must now include `allDay`.
  - @rozie/runtime-lit@0.9.1

## 0.2.1

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- Updated dependencies [c362398]
  - @rozie/runtime-lit@0.9.0

## 0.2.0

### Minor Changes

- a9d67cb: Fixes from the pre-release audit:
  - **`:options` no longer re-applies every key on every render.** Before, each new `options` object (an inline literal re-created by every parent render) called `setOption` for every key. That refetched `eventSources` on every render, which looped forever when the parent stored `loading`/`eventsSet` in state, and it let `options` override curated keys after mount. Now only keys whose value changed are applied (plain arrays and objects compare by content, functions by identity), and curated keys (the props, `events`, every wrapped callback and filled slot) are never taken from `options`, at mount or later. `options.height`, `options.eventClick` and `options.viewDidMount` can no longer replace the wrapper's own.
  - **`firstDay` follows the locale by default.** Its default is now `null` (it was `0`, which forced Sunday even for `locale="de"`). Set a number to override; `options.firstDay` also works while the prop is unset.
  - **`height` edge cases:** an empty string, `null`, or a non-positive number falls back to `480` on every target (React used to fall back while the others passed the value through).
  - **`events` replaces only its own events.** Changing `events` used to call `removeAllEvents`, which also removed events from `options.eventSources` and from the `addEvent` verb. The prop now owns an event source of its own. `addEvent` also normalizes like `events` (empty title, `defaultColor`).
  - **Richer payloads:** `dateClick` adds `dayEl` (the clicked day cell, an anchor for a popover) and `jsEvent`; `eventDrop` and `eventResize` add `oldEvent` and `revert()`, so a handler can reject the change.
  - **Untitled events have an accessible name:** they get `aria-label="Untitled event"` (with the time when there is one). A consumer's `options.eventDidMount` still runs.
  - **After unmount** the handle's `getApi()` returns `null` instead of the destroyed calendar.
  - **Docs:** the Svelte example used `oneventClick`, which Svelte ignores (the prop is `oneventclick`); the Solid slot examples used `event` / `dayCell` instead of `eventSlot` / `dayCellSlot`. Each README's slot table now lists the binding for its framework.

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

### Patch Changes

- a9d67cb: FullCalendar now accepts CSS heights, forwards the event DOM element on hover/click payloads, and stops leaking event ids into untitled events (external consumer feedback).

  `height` now accepts a CSS height string (`'auto'`, `'100%'`, any CSS length) as well as a pixel number, and a purely numeric string such as `'600'` is treated as pixels. Set the height through this prop: the curated `height` wins over `options.height`, so `options.height` can never supply it.

  The `eventClick`, `eventMouseEnter` and `eventMouseLeave` payloads now include `el`, the event's DOM element, so a popover or tooltip can anchor on it.

  BEHAVIOR CHANGE: an event without a `title` now renders an empty title instead of text derived from its `id` (`Event <id>`), which leaked internal server ids into the calendar. Consumers who relied on that fallback must supply titles. The `defaultColor` fallback is unchanged.

  The README now documents the keyboard-focusability opt-out (`options.eventInteractive: false`), that `loading` fires only for event sources FullCalendar fetches itself, and the `noEventsContent` list-view recipe. It also no longer claims a `view` key on the `eventClick` / `dateClick` payloads, which was never emitted.

- a9d67cb: Regenerated with the union-aware Lit attribute converter. On `<rozie-full-calendar>`, a numeric `height` attribute (`height="600"`) now arrives as the number `600`; on `<rozie-column>`, a numeric `width` attribute (`width="120"`) now arrives as the number `120`. A CSS string such as `height="auto"` or `width="120px"` still arrives as a string. Rendering is unchanged, because both components already treated a numeric string as pixels.
- Updated dependencies [a9d67cb]
  - @rozie/runtime-lit@0.8.0

## 0.1.9

### Patch Changes

- b084200: Declare `@rozie/runtime-*` as `workspace:^` instead of `workspace:*`.

  `workspace:*` publishes as an **exact** pin on the runtime version, so every toolchain bump forced a republish of every leaf that carried one — 76 of the 92 packages in the previous release wave had no source change at all. `workspace:^` publishes as `^<version>`, which a later patch-level runtime still satisfies, so an unchanged leaf stays valid instead of being dragged along.

  This is not a new policy: it is the caret policy already documented and applied by nine family codegen scripts ("bake the caret policy now so `workspace:*` is normalized to `workspace:^`"). It was simply never applied to the leaves whose codegen does not write `package.json`. The Svelte leaves were already fully aligned; the Vue leaves were aligned apart from three. This brings the React, Solid, Lit, and Angular leaves in line, so all six targets now state the dependency the same way.

  The `@rozie/*` toolchain packages keep `workspace:*` deliberately — they are a changesets `fixed` group and always version in lockstep, so an exact pin is correct there.

  This release still republishes these leaves, because their published `package.json` genuinely changes. The benefit is on every release after it.
  - @rozie/runtime-lit@0.7.4

## 0.1.8

### Patch Changes

- @rozie/runtime-lit@0.7.3

## 0.1.7

### Patch Changes

- @rozie/runtime-lit@0.7.2

## 0.1.6

### Patch Changes

- @rozie/runtime-lit@0.7.1

## 0.1.5

### Patch Changes

- ba42bc2: On React, Angular, and Lit, the synthesized `$portals` closure now lives at COMPONENT scope
  (React: the hook section; Angular/Lit: a private class field) instead of being declared
  inside the mount-phase lifecycle hook body. Vue, Svelte, and Solid already did the right
  thing and are unaffected in shape (Vue/Svelte additionally now declare the closure BEFORE
  the user script, matching Solid, closing a secondary TDZ hazard for a top-level invocation).

  This closes a silent parity bug: a `<script>` top-level helper reading `$portals.<name>`
  previously compiled on three targets and failed on the other three — `TS2304 Cannot find
name 'portals'` on the bundled-leaf strict typecheck, `ReferenceError: portals is not
defined` at runtime, with zero diagnostics. Three failure shapes are fixed:
  1. A top-level helper reading `$portals.<name>`, called from `$onMount`.
  2. A top-level helper reading `$portals.<name>`, with NO `$onMount` at all — previously
     the whole closure was emitted NOWHERE on React (it was attached unconditionally to the
     first mount-phase hook; no hook meant it was silently dropped).
  3. A `$portals.<name>` read from a `$watch` body — broken on all three targets, and the
     shape driving most of the corpus workarounds this closes the door on.

  React additionally synthesizes a dispose-only effect (`[]` deps) for a component that has
  portals but no mount-phase lifecycle hook at all, so portal roots still bulk-dispose on
  unmount in that shape. Angular and Lit now lower `$portals.<name>` to a `this.`-qualified
  member read (the closure is a class field, not a same-method-only `const`); the
  reactive-handle `interface ReactivePortalHandle` moved to module scope on both (a TS
  `interface` cannot live inside a class body).

  A new diagnostic, ROZ149, now flags a `$portals.<name>` reference genuinely evaluated
  during setup/render — `<script>` Program top level, a `$computed` body, a `$watch` GETTER,
  or a template binding/directive/`r-for`-iterable/interpolation — since the portal anchor
  does not exist yet at those positions on any target, even after this fix. It does NOT fire
  on an ordinary function/arrow body (the shape this fix makes correct), `$onMount` /
  `$onUnmount` / `$onUpdate` bodies, a `$watch` CALLBACK, or event handlers.

  `.rozie` authors do not need to change anything for code that already calls `$portals` from
  inside `$onMount` — a hook-scope const / class field is visible from the method that used to
  declare it, so nothing that compiled before stops compiling. Emitted output is NOT
  byte-identical for any component with a portal slot — the closure text moves and, on
  Angular/Lit, gains a `this.` qualifier — so `@rozie-ui/chartjs`, `@rozie-ui/codemirror`,
  `@rozie-ui/fullcalendar`, `@rozie-ui/maplibre`, and `@rozie-ui/rete` (the shipped leaf
  packages whose `.rozie` sources declare a portal slot) take a patch bump alongside
  `@rozie/core`.

  The workaround bridges those five packages carry to route `$portals` calls into mount scope
  (null-let bridges, a "must not be called before mount" invariant, a relocated code block)
  are now unnecessary and can be unwound at leisure as an independent, opt-in follow-up — not
  part of this change.

  **Changeset scope note.** The six `@rozie-ui/<family>` umbrella packages are `private: true` and the repo sets `privatePackages.version: false`, so listing them alone versions nothing. The published, consumer-installed artifacts are the per-framework pre-compiled leaves (`@rozie-ui/<family>-<target>`), and they carry no dependency on `@rozie/core` — a core bump does not cascade to them. Since this change rewrites their emitted source, they are bumped explicitly. `@rozie-ui/maplibre-*` is omitted deliberately: those leaves are in the changeset config's `ignore` list. `-solid` leaves are omitted because Solid already emitted the closure at component scope and its output is unchanged.

  **Why no `@rozie-ui/<family>` umbrella entries.** Those six packages are `private: true`, so changesets treats them as ignored; a changeset that mixes ignored and non-ignored packages is rejected outright (`Mixed changesets that contain both ignored and not ignored packages are not allowed`), failing `changeset status` and any release run. Only the published, consumer-installed per-framework leaves are listed.

- 6943820: Lit and Angular dropped every leading comment on a top-level declaration promoted into
  the component class — 1370 apiece across the shipped corpus. Both emitters build each
  class member as a hand-built string (`generate(decl)` / `renderExpression` / a rebuilt
  arrow or `t.classMethod`), and none of those carries the STATEMENT's own comments, so an
  author's documentation simply vanished from the emitted component.

  Both now run a printed-comment ledger keyed on comment OBJECT IDENTITY. Identity rather
  than source offsets is load-bearing: a `.rzts` script partial is parsed as its own file,
  so its comment offsets collide with unrelated host comments. A per-branch rule cannot
  work here at all, because @babel/parser attaches a comment sitting BETWEEN two statements
  to BOTH neighbours at once — whichever side a local rule picks, the other side either
  double-prints it or drops it.

  Three properties this needed, each found by measuring the corpus rather than by reading
  code:

  **It looks back, not just down.** Each statement claims the PREVIOUS statement's
  still-unclaimed trailing comments as well as its own leading ones, rendering both above
  its member. Inline, one parse hands the same comment object to both sides, so it prints
  once. Across a `.rzts` splice boundary the successor comes from a different parse with
  nothing attached, and the previous statement's trailing side is the only place the
  comment exists. Without this the inline host printed a comment the partial-inlined host
  could not, and the partial-vs-inline byte-identity guards went red.

  **The ledger spans the import block.** A comment between the last import and the first
  promoted declaration is printed by the module-scope import generation — a separate
  printer with its own dedup set. Unseeded, 132 comments printed twice on Lit and 155 on
  Angular. Seeding from every comment merely ATTACHED to an import node over-corrected and
  lost 16, since a comment can hang off a node the block never prints; the seed is taken
  from what the block actually emitted.

  **It unclaims.** A statement can be consumed by another pass — a `$computed`, a lifecycle
  hook, a `$provide` directive — and produce no class member at all. When the flush finds
  no target it releases the claim so whichever printer does emit that statement still
  renders its comments. Claiming without emitting is how a ledger silently drops comments,
  which is strictly worse than double-printing, and this is why both targets report zero
  lost despite several statement kinds never reaching a ledger-owned array.

  Net effect: 5311 comments restored across 53 Lit leaves and 5266 across the Angular
  leaves, with ZERO comments dropped and ZERO non-comment bytes changed, plus 16
  pre-existing double-prints fixed on each target (a comment that had been emitted both at
  module scope and again inside the mount hook). Verified by parsing every file before and
  after, comparing the parser's own comment list as a multiset, and comparing
  `generate(ast, { comments: false })` on both sides — never by reading the diff.

  Emitted code is unchanged in every case; this is documentation fidelity only.

  Eighteen further Lit/Angular leaves drifted the same comment-only way but are
  deliberately absent from the front matter — dialog, lexical, listbox, maplibre,
  number-field, pagination, resizable, slider and switch (both targets) are all in
  `.changeset/config.json`'s `ignore` list, and listing an ignored package beside a
  non-ignored one makes `changeset status` fail outright.

- Updated dependencies [dcc3336]
  - @rozie/runtime-lit@0.7.0

## 0.1.4

### Patch Changes

- @rozie/runtime-lit@0.6.0

## 0.1.3

### Patch Changes

- Fixed: a multi-word `$emit()` event was dispatched in its raw camelCase source
  casing instead of being kebab-cased, so a consumer's kebab-cased
  `@event-click`/etc. template listener never fired on the Lit target —
  `addEventListener` is case-sensitive, and the two names never matched. The
  dispatch side now kebab-cases the event name to match the listener, the same
  convention the two-way model event path (`<prop>-change`) already used.

  **This changes the DOM event name string a Lit consumer must pass to
  `addEventListener`.** If you discovered the camelCase name empirically — the
  only form that worked before this fix — you must update your listener names:

  | Old (broken, never fired) | New (correct)       |
  | ------------------------- | ------------------- |
  | `eventClick`              | `event-click`       |
  | `dateClick`               | `date-click`        |
  | `eventDrop`               | `event-drop`        |
  | `eventResize`             | `event-resize`      |
  | `datesSet`                | `dates-set`         |
  | `eventMouseEnter`         | `event-mouse-enter` |
  | `eventMouseLeave`         | `event-mouse-leave` |
  | `eventsSet`               | `events-set`        |

  Single-word events (`loading`, `select`, `unselect`) are unaffected —
  kebab-casing a single lowercase word is a no-op. The package's own README
  already documented the correct kebab form (`event-click`), so this fix makes
  the previously-published example actually work.

## 0.1.2

### Patch Changes

- First all-targets release line debut publish. `@rozie-ui/fullcalendar-lit` graduates from "deliberately out of release scope" (vue-only dogfooding) to a verified publish, aligned with `-vue`/`-react`/`-solid`/`-svelte`/`-angular`. Build/typecheck/codegen-idempotency/family-test/VR gates all pass clean for the Lit target — no emitter changes were needed.
- Updated dependencies [c279a7e]
  - @rozie/runtime-lit@0.2.1

## 0.1.1

### Patch Changes

- Updated dependencies [364f4c5]
  - @rozie/runtime-lit@0.2.0
