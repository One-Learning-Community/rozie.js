# FullCalendar — the cross-framework calendar & scheduler

`FullCalendar` is Rozie's data-bound port of [FullCalendar](https://fullcalendar.io/) — the vanilla-JS calendar/scheduler engine. FullCalendar publishes three official framework connectors ([@fullcalendar/react](https://www.npmjs.com/package/@fullcalendar/react), [@fullcalendar/vue3](https://www.npmjs.com/package/@fullcalendar/vue3), [@fullcalendar/angular](https://www.npmjs.com/package/@fullcalendar/angular)) plus a generic web component, each wrapping the same `Calendar` engine; Svelte, Solid and Lit have no framework-native official connector. Rozie ships the same `<FullCalendar>` (same props, events, two-way `view` binding, and imperative handle) in React, Vue, Svelte, Angular, Solid, and Lit.

This page is the **show-and-tell**: the API surface, per-framework quick starts, styles and themes, the imperative handle, the `:options` long-tail passthrough, the opt-in plugin-extension model, and the per-target recipe for the eleven custom-content portal slots. The `@rozie-ui/fullcalendar-*` packages run on FullCalendar 7; upgrading from the FullCalendar 6 line is covered in [Migrating from FullCalendar 6](/components/fullcalendar-usage#migrating-from-fullcalendar-6).

The full source for `FullCalendar.rozie` lives in the [`@rozie-ui/fullcalendar` package](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/fullcalendar/src/FullCalendar.rozie).

## The `@rozie-ui/fullcalendar` packages

`FullCalendar` ships as six pre-compiled, per-framework packages; install only the one for your framework. There is no build step and no Rozie toolchain to add:

| Package | Install | README |
| --- | --- | --- |
| `@rozie-ui/fullcalendar-react` | `npm i @rozie-ui/fullcalendar-react` | [react/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/fullcalendar/packages/react/README.md) |
| `@rozie-ui/fullcalendar-vue` | `npm i @rozie-ui/fullcalendar-vue` | [vue/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/fullcalendar/packages/vue/README.md) |
| `@rozie-ui/fullcalendar-svelte` | `npm i @rozie-ui/fullcalendar-svelte` | [svelte/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/fullcalendar/packages/svelte/README.md) |
| `@rozie-ui/fullcalendar-angular` | `npm i @rozie-ui/fullcalendar-angular` | [angular/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/fullcalendar/packages/angular/README.md) |
| `@rozie-ui/fullcalendar-solid` | `npm i @rozie-ui/fullcalendar-solid` | [solid/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/fullcalendar/packages/solid/README.md) |
| `@rozie-ui/fullcalendar-lit` | `npm i @rozie-ui/fullcalendar-lit` | [lit/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/fullcalendar/packages/lit/README.md) |

Each package carries **two engine peers**, `fullcalendar` (`^7.1`) and `temporal-polyfill` (`^1.0.7`), plus its framework peer (`react + react-dom`, `vue`, `svelte`, `@angular/core + @angular/common`, `solid-js`, or `lit`). FullCalendar 7 ships as one package, with the day-grid, time-grid, interaction, list and multi-month plugins and the themes as subpaths. Install the engine peers alongside the framework package:

```bash
npm i @rozie-ui/fullcalendar-react fullcalendar temporal-polyfill
```

## Styles

FullCalendar 7 injects no CSS of its own. Its stylesheets are `fullcalendar/skeleton.css` plus the classic theme's `theme.css` and `palette.css`, and the component registers the classic theme plugin. The wrapper's own `<style>` block carries only its layout box.

**React and Vue:** the package's bundler entry (the `module` export condition, which Next.js, Nuxt, Vite, webpack, esbuild and Rollup use) imports the three sheets as bare side-effect imports, so it renders styled with no setup. They are left external in the published packages: your bundler resolves them from your own `fullcalendar` install, so the CSS always matches the engine version. Vite and webpack client builds ship them as they are. The Node entry (plain Node, Vite's externalized SSR, Vitest) imports no CSS, so the package loads there with no setting. Without a bundler, link the three stylesheets from the same `fullcalendar` version as the JavaScript: FullCalendar 7's class names are generated per release, which is why the packages do not embed them.

**Svelte, Solid and Lit:** the component imports the three sheets as bare side-effect imports, so it renders styled with no setup. The imports are left external in the published packages: your bundler resolves them from your own `fullcalendar` install, so the CSS always matches the engine version. Vite and webpack client builds ship them as they are.

**Angular:** the Angular package carries **no CSS imports**. Every Angular app adds the three sheets to its global styles; without this step the calendar renders unstyled. Angular's webpack builders (`@angular-devkit/build-angular:browser`, which Karma uses) can't compile a `.css` imported from a library, and the application builder doesn't link one, so the package leaves the sheets to your app. With the Angular CLI, list them in `angular.json` (in the `test` target's `styles` too if your component tests render the calendar):

```json
"styles": [
  "node_modules/fullcalendar/skeleton.css",
  "node_modules/fullcalendar/themes/classic/theme.css",
  "node_modules/fullcalendar/themes/classic/palette.css",
  "src/styles.css"
]
```

With analogjs or another Vite setup, import them from a global stylesheet instead, for example at the top of `src/styles.css`:

```css
@import 'fullcalendar/skeleton.css';
@import 'fullcalendar/themes/classic/theme.css';
@import 'fullcalendar/themes/classic/palette.css';
```

If you swap the theme, add that theme's CSS to your global styles too.

**Lit** renders in a shadow root and adopts the page's stylesheets, so the bundled CSS reaches it. A stylesheet added after the element mounts (a lazily loaded chunk's CSS, a theme loaded on demand) is adopted as well, without a remount.

**Server-side rendering.** React and Vue need nothing: a server that loads the package from `node_modules` unbundled (Vite's default SSR externalization, plain Node) takes the Node entry, which imports no CSS, and your client bundle takes the bundler entry with the stylesheets. Next.js and Nuxt bundle the package, so the server-rendered page links the stylesheets. For Svelte, Solid and Lit, Node cannot import `.css` files, so a server build that loads the package from `node_modules` without bundling it fails on the CSS imports (`ERR_UNKNOWN_FILE_EXTENSION`), even if the calendar only renders on the client: the import itself is what fails. With Vite SSR (SvelteKit, SolidStart), add the package to `ssr.noExternal` so Vite bundles it and handles the CSS; in Nuxt, add it to `build.transpile`. Or import the component dynamically on the client only, so the server never loads it. The Angular package imports no CSS, so Angular SSR needs none of this.

**Tests.** In Vitest, the React and Vue packages load their Node entry and need no setting; for Svelte, Solid and Lit, add the package to `test.server.deps.inline` so Vite handles the CSS, which is the simplest route. Jest needs two things: a `moduleNameMapper` that maps `.css` to a stub, and, because `fullcalendar` 7 and its dependencies ship only ES modules, a `transformIgnorePatterns` that lets Babel transform them:

```js
// jest.config.js (with babel-jest and @babel/preset-env)
module.exports = {
  moduleNameMapper: { '\\.css$': '<rootDir>/test/style-stub.js' },
  transformIgnorePatterns: [
    '/node_modules/(?!(fullcalendar|@fullcalendar|@full-ui|preact|temporal-polyfill|temporal-utils)/)',
  ],
};
```

With pnpm, packages sit under `node_modules/.pnpm/`, so adapt the pattern as the Jest docs describe for pnpm. On Angular, only the `transformIgnorePatterns` part applies.

### Themes and dark mode

**Dark mode.** The classic palette switches to dark colors under any ancestor with `data-color-scheme="dark"`, so setting it on `<html>` makes every calendar follow your app's theme. To make one calendar dark on its own, pass FullCalendar's `colorScheme` option: `:options="{ colorScheme: 'dark' }"`.

**Another theme.** FullCalendar 7 ships five themes: classic, monarch, forma, breezy and pulse. To use one other than classic, import its plugin and its CSS and pass the plugin through `:options.plugins` (on Angular, add its CSS to your global styles instead of importing it). A theme plugin there replaces the default classic plugin, so two themes never compete. The classic CSS still loads, but its classes no longer match anything.

```vue
<script setup lang="ts">
import FullCalendar from '@rozie-ui/fullcalendar-vue';
import monarchTheme from 'fullcalendar/themes/monarch';
import 'fullcalendar/themes/monarch/theme.css';
import 'fullcalendar/themes/monarch/palettes/purple.css';
</script>

<template>
  <FullCalendar :options="{ plugins: [monarchTheme] }" />
</template>
```

The theme applies **at mount only**: `plugins` is read when the calendar is created, and a later change to `:options.plugins` is ignored. To switch themes at runtime, remount the calendar the way your framework recreates a component: Vue `:key`, React `key`, Svelte a `{#key themeKey}` block, Solid a `<For each={[themeKey()]}>` over a one-item array, Angular a one-item `@for (k of [themeKey]; track k)`, and Lit a new element (in a Lit template, the `keyed` directive). The [usage page](./fullcalendar-usage#themes-and-dark-mode) shows each. A theme registered globally through its `global.js` script bypasses the wrapper's theme detection, so classic is registered as well; pass the theme through `:options.plugins` instead.

## Quick start

The two-way value is `view` — the active **view name string** (`'dayGridMonth'`, `'timeGridWeek'`, `'timeGridDay'`, …). Clicking the calendar's own toolbar writes the new view name back through the two-way path, and a consumer write switches the calendar's view. Events are passed via `:events`; `@eventClick` surfaces the structured payload.

### React

```tsx
import { useState } from 'react';
import { FullCalendar } from '@rozie-ui/fullcalendar-react';

export function Demo() {
  const [view, setView] = useState('dayGridMonth');
  const [events] = useState([{ id: '1', title: 'Kickoff', start: '2026-06-04' }]);
  return (
    <FullCalendar
      view={view}
      onViewChange={setView}
      events={events}
      onEventClick={(e) => console.log(e.event, e.jsEvent)}
    />
  );
}
```

### Vue

```vue
<script setup lang="ts">
import { ref } from 'vue';
import FullCalendar from '@rozie-ui/fullcalendar-vue';

const view = ref('dayGridMonth');
const events = ref([{ id: '1', title: 'Kickoff', start: '2026-06-04' }]);
</script>

<template>
  <FullCalendar v-model:view="view" :events="events" @eventClick="(e) => console.log(e.event)" />
</template>
```

### Svelte

```svelte
<script lang="ts">
  import FullCalendar from '@rozie-ui/fullcalendar-svelte';

  let view = $state('dayGridMonth');
  let events = $state([{ id: '1', title: 'Kickoff', start: '2026-06-04' }]);
</script>

<FullCalendar bind:view {events} oneventclick={(e) => console.log(e.event)} />
```

### Angular

```ts
import { Component } from '@angular/core';
import { FullCalendar } from '@rozie-ui/fullcalendar-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [FullCalendar],
  template: `<rozie-full-calendar [(view)]="view" [events]="events" (eventClick)="onEventClick($event)" />`,
})
export class DemoComponent {
  view = 'dayGridMonth';
  events = [{ id: '1', title: 'Kickoff', start: '2026-06-04' }];
  onEventClick(e: { event: unknown; jsEvent: unknown }) {
    console.log(e.event);
  }
}
```

### Solid

```tsx
import { createSignal } from 'solid-js';
import { FullCalendar } from '@rozie-ui/fullcalendar-solid';

export function Demo() {
  const [view, setView] = createSignal('dayGridMonth');
  const [events] = createSignal([{ id: '1', title: 'Kickoff', start: '2026-06-04' }]);
  return (
    <FullCalendar
      view={view()}
      onViewChange={setView}
      events={events()}
      onEventClick={(e) => console.log(e.event)}
    />
  );
}
```

### Lit

```ts
import '@rozie-ui/fullcalendar-lit';

// <rozie-full-calendar> is a custom element. Bind `view`/`events` as
// properties and listen for the `view-change` / `event-click` events.
const el = document.querySelector('rozie-full-calendar');
el.view = 'dayGridMonth';
el.events = [{ id: '1', title: 'Kickoff', start: '2026-06-04' }];
el.addEventListener('view-change', (e) => { el.view = e.detail; });
el.addEventListener('event-click', (e) => {
  console.log(e.detail.event, e.detail.jsEvent);
});
```

## API

### Props

| Name | Type | Default | Two-way (model) | Description |
| --- | --- | --- | :---: | --- |
| `events` | `Array` | `[]` | | The event objects rendered on the calendar. Each event is normalized: a missing `title` renders as an empty title (the wrapper never invents one from the event id; an untitled event gets an `aria-label` so it still has an accessible name), and a missing `color` inherits `defaultColor`. Runtime-updatable — changing the array replaces only the events this prop supplied; events from `options.eventSources` or the `addEvent` verb are kept. |
| `view` | `String` | `"dayGridMonth"` | ✓ | The two-way active view name (`'dayGridMonth'`, `'timeGridWeek'`, `'timeGridDay'`, …). The calendar's own toolbar writes back through the two-way path; a consumer write calls `changeView`. |
| `weekends` | `Boolean` | `true` | | Show Saturday/Sunday columns. Runtime-updatable via `setOption`. |
| `editable` | `Boolean` | `true` | | Allow events to be dragged and resized. Runtime-updatable. |
| `selectable` | `Boolean` | `true` | | Allow date/time-range selection by click-drag. Runtime-updatable. |
| `height` | `String \| Number` | `480` | | The calendar height: a pixel number (`480`) or any CSS height FullCalendar accepts (`'auto'`, `'100%'`, `'32rem'`, …). A purely numeric string (`'600'`, e.g. from a static attribute) is treated as pixels. An empty string, `null`, or a number that is not positive falls back to the default `480`. This curated prop wins over `options.height` at mount and after it (`:options` never applies a curated key), so size the calendar through `height` itself. Runtime-updatable. |
| `defaultColor` | `String` | `"#3b82f6"` | | Fallback event color stamped onto events that omit their own `color`. |
| `locale` | `String` | `"en"` | | FullCalendar locale code. Runtime-updatable. A code on its own localizes dates (through `Intl`), but FullCalendar's own strings and week rules (first day, week numbering) come from its locale object, so register that through `options.locales`: `import de from 'fullcalendar/locales/de'`, then `:options="{ locales: [de] }"`. An object locale is an untyped runtime escape hatch — pass it through `setOption` via the handle if needed. |
| `firstDay` | `Number` | `null` | | First day of the week (`0` = Sunday … `1` = Monday). Leave it unset (`null`, the default) to use the registered locale's first day, e.g. Monday for `de` once `fullcalendar/locales/de` is in `options.locales` (see `locale`; a bare locale code keeps Sunday). Runtime-updatable; setting it back to `null` after mount keeps the last applied day until remount. |
| `slotDuration` | `String` | `"00:30:00"` | | Time-grid slot length in `HH:mm:ss`. Runtime-updatable. |
| `nowIndicator` | `Boolean` | `false` | | Render the current-time indicator line in time-grid views. Runtime-updatable. |
| `headerToolbar` | `Object` | `{…}` | | The toolbar layout (`{ left, center, right }`). A consumer-passed object **fully replaces** the built-in default. Runtime-updatable. |
| `options` | `Object` | `{}` | | Long-tail passthrough — an arbitrary bag of FullCalendar options/callbacks the curated surface doesn't special-case (`businessHours`, `dayMaxEvents`, `*DidMount` hooks, locale objects, …). Curated keys (the props above, `events`, every wrapped callback and filled `*Content` slot) always **win**: `:options` never overrides them, at mount or later, and only fills gaps. Runtime-updatable per key via `setOption`, and only for keys whose value actually changed — plain arrays and objects compare by content, so an inline literal re-created on every parent render (an inline `eventSources` list, say) does not refetch; functions compare by identity. A removed key keeps its last applied value until remount; use `getApi()` for full imperative control. The `plugins` key is the one exception: it **merges** with the baked-in defaults (see [Adding plugins](#adding-plugins)). A FullCalendar 7 theme plugin in `plugins` replaces the default classic theme. `plugins` applies at mount only, so remount the calendar to switch themes; see [Themes and dark mode](#themes-and-dark-mode). |

### Events

| Event | Description |
| --- | --- |
| `eventClick` | An event was clicked, or activated with Enter/Space. Payload: `{ event: { id, title, start, end, allDay, url, extendedProps }, jsEvent, el }` — `jsEvent` is a `MouseEvent`, or a `KeyboardEvent` for keyboard activation. `el` is the clicked event's DOM element (use it as the anchor for a popover or tooltip). |
| `dateClick` | A date/cell was clicked. Payload: `{ date, dateStr, allDay, dayEl, jsEvent }` — `dayEl` is the clicked day cell (an anchor for a popover). |
| `eventDrop` | An event was dragged to a new date. Payload: `{ event: { id, title, start, end, allDay, url, extendedProps }, oldEvent, delta, revert }` — call `revert()` to reject the move. `oldEvent` has the same shape, so a drop onto or off the all-day row shows as `event.allDay !== oldEvent.allDay`. |
| `select` | A date/time range was selected. Payload: `{ start, end, startStr, endStr, allDay }`. |
| `eventResize` | An event was resized. Payload: `{ event: { id, title, start, end, allDay, url, extendedProps }, oldEvent, startDelta, endDelta, revert }` — call `revert()` to reject the resize. `oldEvent` has the same shape. |
| `datesSet` | The visible date range changed (navigation or view switch). Payload: `{ start, end, view }`. |
| `eventMouseEnter` | The pointer entered a calendar event. Payload: `{ event: { id, title, start, end, allDay, url, extendedProps }, jsEvent, el }` (mirrors `eventClick`). |
| `eventMouseLeave` | The pointer left a calendar event. Payload: `{ event: { id, title, start, end, allDay, url, extendedProps }, jsEvent, el }` (mirrors `eventMouseEnter`). |
| `unselect` | A previously selected date/time range was cleared. Payload: `{ jsEvent }` — the pointer/touch `UIEvent` that cleared it, or `null` when the selection was cleared programmatically (e.g. `clearSelection()`). |
| `loading` | The calendar began or finished loading events (e.g. from an event source). Payload: `{ isLoading }` boolean. It fires only while FullCalendar fetches an event source itself; with only the `events` array bound it never fires — see [`loading` fires only for fetched sources](#loading-fires-only-for-fetched-sources). |
| `eventsSet` | The set of rendered events changed. Payload: `{ events: [{ id, title, start, end, allDay, url, extendedProps }, …] }` — the normalized current event set, for persistence/sync consumers. |

**Event refs.** The `event` and `oldEvent` fields, and each entry of `events`, are plain refs `{ id, title, start, end, allDay, url, extendedProps }`. `url` is an empty string when the event has none; FullCalendar renders an event that has a `url` as a link the browser follows on click, unless the `eventClick` handler calls `jsEvent.preventDefault()`. `extendedProps` is FullCalendar's own object for the event, not a copy, so treat it as read-only. For anything else on the live event (`setProp`, `setExtendedProp`, `remove`, ...), look it up through the [Imperative handle](#imperative-handle) with `getApi()?.getEventById(event.id)`.

**Vue: wrapping the calendar in your own component.** If the wrapper re-emits the calendar's events under the same names, declare them with `defineEmits` (or the `emits` option). Otherwise Vue treats the parent's listener (for example `@event-click`) as a fallthrough attribute and also hands it to the calendar, the wrapper's root, so it runs twice: once with the wrapper's payload and a second time with the calendar's own payload, the bare event ref. This is standard Vue attribute fallthrough, not a Rozie bug.

### Imperative handle

Beyond props/events, the component exposes imperative methods declared once in the Rozie source via `$expose`. Grab a handle with your framework's native ref mechanism (React `useRef` / Vue template ref / Svelte `bind:this` / Angular `viewChild` / Solid callback ref / the Lit custom element itself) and call them directly:

| Method | Description |
| --- | --- |
| `getApi` | Return the underlying FullCalendar `Calendar` instance for direct API access. Returns the raw instance (null before mount). |
| `changeView` | Switch the active view — `changeView(viewName, dateOrRange?)`. |
| `addEvent` | Add an event — `addEvent(eventInput, source?)`. |
| `removeEvent` | Remove an event by id — `removeEvent(id)`. |
| `today` | Navigate to today. |
| `prev` | Navigate to the previous date range. |
| `next` | Navigate to the next date range. |
| `gotoDate` | Navigate to a specific date — `gotoDate(date)`. |
| `getDate` | Return the calendar's current anchor date (`null` before mount). The `view` model carries only the view type and `datesSet` only the visible range; this reads the current navigation date on demand. |
| `getEvents` | Return the current event objects synchronously (`[]` before mount). The pull-based twin of the push-only `eventsSet` event. |
| `scrollToTime` | Scroll a time-grid view to a given time: `scrollToTime(duration)`. |
| `updateSize` | **Deprecated, does nothing.** FullCalendar 7 resizes itself when its container changes size, so this verb is a no-op kept so existing code compiles. It will be removed in a later release; drop your calls. (The Angular and Lit handle types mark it `@deprecated`; on React, Vue, Solid and Svelte the generated types don't flag it.) |
| `prevYear` | Navigate to the previous year (mirrors `prev`). |
| `nextYear` | Navigate to the next year (mirrors `next`). |
| `selectRange` | Select a date/time range: `selectRange(start, end?)` (the `Calendar` API's `select`). Named `selectRange` because `select` is an emitted event. |
| `clearSelection` | Clear the current date/time selection (the `Calendar` API's `unselect`). Named `clearSelection` because `unselect` is an emitted event. |

**React example:**

```tsx
import { useRef } from 'react';
import { FullCalendar, type FullCalendarHandle } from '@rozie-ui/fullcalendar-react';

const cal = useRef<FullCalendarHandle>(null);
// <FullCalendar ref={cal} ... />
cal.current?.next();
const api = cal.current?.getApi();
```

The selection verbs are named `selectRange` / `clearSelection` rather than bare `select` / `unselect`: this component emits `select` and `unselect` **events**, and an exposed method may not share a name with an emitted event (the same collision rule behind Flatpickr's `openPicker` / `closePicker`). Every other verb name is clear of the event and prop names as-is.

## Slots

The wrapper surfaces **eleven** of FullCalendar 7's `*Content` render hooks as portal slots: one authoring surface each that the per-target compiler routes through the framework's native imperative-render API (React/Solid render prop, Vue scoped slot, Svelte snippet, Angular content-child `<ng-template>`, Lit property bridge). Each slot is **guarded** in the wrapper: fill it and your fragment renders; leave it unfilled and FullCalendar's default rendering stands. Every slot receives one scope param, `arg`, which is FullCalendar's render info for that hook, typed with its FullCalendar 7 `*Info` type (re-exported from each package).

| Slot | FullCalendar option | `arg` type | Renders | Demo-verified |
| --- | --- | --- | --- | :---: |
| `event` | `eventContent` | `EventDisplayInfo` | Per-event content (`arg.event.title`, `arg.timeText`, …). Not used for background events (see below). | ✓ |
| `dayCellTop` | `dayCellTopContent` | `DayCellInfo` | The top of a day-grid cell, where the day number sits (`arg.dayNumberText`, `arg.date`, …) | ✓ |
| `dayHeader` | `dayHeaderContent` | `DayHeaderInfo` | Column-header content (`arg.text`, `arg.date`, …) | ✓ |
| `slotHeader` | `slotHeaderContent` | `SlotHeaderInfo` | Time-grid axis slot labels (`arg.text`, `arg.date`, …) | ✓ |
| `inlineWeekNumber` | `inlineWeekNumberContent` | `InlineWeekNumberInfo` | Week numbers inside day-grid rows (`arg.num`, `arg.text`) | ✓ |
| `weekNumberHeader` | `weekNumberHeaderContent` | `WeekNumberHeaderInfo` | The time-grid week-number header (`arg.text`, and `arg.num`, which is optional: `num?: number`) | ✓ |
| `nowIndicatorHeader` | `nowIndicatorHeaderContent` | `NowIndicatorHeaderInfo` | The current-time marker on the time axis (`arg.date`) | ✓ |
| `nowIndicatorLine` | `nowIndicatorLineContent` | `NowIndicatorLineInfo` | The current-time line across the day columns (`arg.date`) | ✓ |
| `moreLink` | `moreLinkContent` | `MoreLinkInfo` | The "+N more" link (`arg.num`, `arg.text`, …) | ✓ |
| `allDayHeader` | `allDayHeaderContent` | `AllDayHeaderInfo` | The time-grid all-day axis label (`arg.text`) | ✓ |
| `noEventsContent` | `noEventsContent` | `NoEventsInfo` | The list view's "no events to display" content (`arg.text`). **Inert** until you engage `fullcalendar/list` through [`:options.plugins`](#adding-plugins) and show an empty list view | ✓ |

All eleven share the **identical** per-target authoring shape shown below; only the slot name and the `arg` payload change. The `event`, `dayCellTop` and `dayHeader` slots are pixel-baselined in the VR matrix. The all-slots behavioral spec fills all eleven on every target, including `noEventsContent` through a consumer-supplied list plugin, which also proves the [plugin merge](#adding-plugins), and checks that each fill is disposed when its cell goes away.

> The current-time-indicator slots are named `nowIndicatorHeader` and `nowIndicatorLine` (after FullCalendar's hooks), so they do **not** clash with the boolean `nowIndicator` **prop**: a slot whose name equals a declared prop name is a hard compile error in Rozie (Svelte 5 unifies snippets and props into one `$props` namespace). Fill them to customize the indicator, and set the `nowIndicator` prop to `true` to enable it.

**Background events.** FullCalendar 7 renders background events (`display: 'background'`) through its `backgroundEventContent` hook, not `eventContent`, so the `event` slot does not reach them. Customize them by passing `backgroundEventContent` through `:options`.

### Custom event content

FullCalendar's `eventContent` option lets you replace the default per-event title text with your own markup. The wrapper surfaces it as the **`event` portal slot**: a single authoring surface that the per-target compiler routes through each framework's native imperative-render API. Consumers fill it the same way they fill any other named slot. The slot receives one scope param, `arg` (FullCalendar's `EventDisplayInfo`: `arg.event.title`, `arg.event.start`, `arg.timeText`, …).

Portal slots unlock the "foreign-engine cell rendering" pattern: FullCalendar owns the cell element, but the consumer's framework-native fragment is mounted inside it and disposed when the cell is torn down. See [the portal-slot primitive](/examples/portal-list) for the underlying mechanism. (Note: portal slots are not reactive after mount in v1. FullCalendar re-invokes `eventContent` when the event data changes, which is how the engine works anyway.)

**React** (render prop):

```tsx
<FullCalendar
  view={view}
  events={events}
  renderEvent={({ arg }) => <span className="my-event">{arg.event.title}</span>}
/>
```

**Solid** (render prop):

```tsx
<FullCalendar
  view={view()}
  events={events()}
  eventSlot={({ arg }) => <span class="my-event">{arg.event.title}</span>}
/>
```

**Vue** (scoped slot):

```vue
<FullCalendar v-model:view="view" :events="events">
  <template #event="{ arg }">
    <span class="my-event">{{ arg.event.title }}</span>
  </template>
</FullCalendar>
```

**Svelte** (snippet):

```svelte
<FullCalendar bind:view {events}>
  {#snippet event({ arg })}
    <span class="my-event">{arg.event.title}</span>
  {/snippet}
</FullCalendar>
```

**Angular** (content child `<ng-template>`):

```html
<rozie-full-calendar [(view)]="view" [events]="events">
  <ng-template #event let-arg="arg">
    <span class="my-event">{{ arg.event.title }}</span>
  </ng-template>
</rozie-full-calendar>
```

**Lit** (slot bridge — pass the render callback as a property):

```ts
const el = document.querySelector('rozie-full-calendar');
el.event = ({ arg }) => html`<span class="my-event">${arg.event.title}</span>`;
```

On every target the wrapper's `$portals.event(node, { arg })` closure mounts the consumer's fragment into the engine-owned cell container. FullCalendar ignores a dispose handle returned from a content hook, so the wrapper tracks each fill and disposes it itself: when the cell unmounts (from the slot's paired `*WillUnmount` hook, after your own `options.<hook>WillUnmount` has run), when FullCalendar replaces the cell's content, and when the calendar is destroyed.

### Custom day-cell content

The **`dayCellTop` portal slot** (FullCalendar's `dayCellTopContent`) replaces the top of a day-grid cell, where the day number sits. Same authoring shape as `event`; only the slot name and `arg` payload differ (`arg.dayNumberText`, `arg.date`, …):

**React / Solid** (render prop — `renderDayCellTop` on React, `dayCellTopSlot` on Solid):

```tsx
// React
<FullCalendar view={view} events={events}
  renderDayCellTop={({ arg }) => <span className="my-day">{arg.dayNumberText}</span>} />

// Solid
<FullCalendar view={view()} events={events()}
  dayCellTopSlot={({ arg }) => <span class="my-day">{arg.dayNumberText}</span>} />
```

**Vue** (scoped slot):

```vue
<FullCalendar v-model:view="view" :events="events">
  <template #dayCellTop="{ arg }">
    <span class="my-day">{{ arg.dayNumberText }}</span>
  </template>
</FullCalendar>
```

**Svelte** (snippet):

```svelte
<FullCalendar bind:view {events}>
  {#snippet dayCellTop({ arg })}
    <span class="my-day">{arg.dayNumberText}</span>
  {/snippet}
</FullCalendar>
```

**Angular** (content child `<ng-template>`):

```html
<rozie-full-calendar [(view)]="view" [events]="events">
  <ng-template #dayCellTop let-arg="arg">
    <span class="my-day">{{ arg.dayNumberText }}</span>
  </ng-template>
</rozie-full-calendar>
```

**Lit** (property bridge):

```ts
el.dayCellTop = ({ arg }) => html`<span class="my-day">${arg.dayNumberText}</span>`;
```

FullCalendar 7 renders `dayCellTop` only in day-grid views; time-grid day columns have no day-number top.

### Custom day-header content

The **`dayHeader` portal slot** (FullCalendar's `dayHeaderContent`) replaces a column header's default text. Identical recipe: substitute `dayHeader` for the slot name and read `arg.text` / `arg.date`:

```vue
<!-- Vue -->
<FullCalendar v-model:view="view" :events="events">
  <template #dayHeader="{ arg }">
    <strong class="my-header">{{ arg.text }}</strong>
  </template>
</FullCalendar>
```

```tsx
// React
<FullCalendar view={view} events={events}
  renderDayHeader={({ arg }) => <strong className="my-header">{arg.text}</strong>} />
```

The Solid (`dayHeaderSlot={…}`), Svelte (`{#snippet dayHeader(…)}`), Angular (`<ng-template #dayHeader>`), and Lit (`el.dayHeader = …`) forms follow the exact shapes shown for `event`/`dayCellTop` above.

### The long-tail slots

`slotHeader`, `inlineWeekNumber`, `weekNumberHeader`, `nowIndicatorHeader`, `nowIndicatorLine`, `moreLink`, `allDayHeader`, and `noEventsContent` use the **same shared recipe**: fill the like-named slot and read its `arg`. Where each one renders:

| Slot | Renders in |
| --- | --- |
| `slotHeader` | Time-grid views: the time-axis labels |
| `inlineWeekNumber` | Day-grid views with `weekNumbers: true` (through `:options`) |
| `weekNumberHeader` | Time-grid views with `weekNumbers: true` |
| `nowIndicatorHeader` / `nowIndicatorLine` | Time-grid views showing the current time, with the `nowIndicator` prop on |
| `moreLink` | Day-grid views where a day has more events than `dayMaxEvents` allows |
| `allDayHeader` | Time-grid views: the all-day row's axis label |
| `noEventsContent` | List views (`listWeek` / `listDay` / `listMonth`) with zero events |

FullCalendar 7 split two FullCalendar 6 hooks in two: the week number is `inlineWeekNumber` in day-grid rows and `weekNumberHeader` in the time-grid header, and the current-time indicator is `nowIndicatorHeader` on the axis and `nowIndicatorLine` across the columns. `noEventsContent` is **pre-declared but inert** with the bundled plugin set: list views exist only once you add `fullcalendar/list`; see [Adding plugins](#adding-plugins).

For example, a custom week-number badge in Vue:

```vue
<FullCalendar v-model:view="view" :events="events" :options="{ weekNumbers: true }">
  <template #inlineWeekNumber="{ arg }">
    <span class="wk">W{{ arg.num }}</span>
  </template>
</FullCalendar>
```

### Adding plugins

The wrapper ships **batteries-included, zero-config**: three FullCalendar plugins are baked in and always on, `fullcalendar/daygrid`, `fullcalendar/timegrid`, and `fullcalendar/interaction`, plus the classic theme. Those cover month/week/day grids plus drag-select-resize out of the box, so the common case needs no plugin wiring at all.

When you need more, the wrapper is **consumer-extensible**: import any FullCalendar plugin and pass it through the `:options.plugins` passthrough. The wrapper **merges** your plugins with the baked-in defaults rather than replacing them (FullCalendar dedupes plugins by name, so re-passing a default is harmless). The one exception is a theme plugin, which replaces the default classic theme (see [Themes and dark mode](#themes-and-dark-mode)). There is **no per-plugin wrapper code**, and a plugin you don't engage costs nothing in your bundle. `plugins` is read at mount; changing it later has no effect until the calendar remounts.

The worked example is the list view and its `noEventsContent` slot. The list plugin ships inside the `fullcalendar` package you already installed. Pass it through `:options.plugins`, switch to a `listWeek`/`listDay`/`listMonth` view, and the `noEventsContent` portal slot becomes live (it renders when the list is empty):

```vue
<script setup lang="ts">
import { ref } from 'vue';
import FullCalendar from '@rozie-ui/fullcalendar-vue';
import listPlugin from 'fullcalendar/list';

const view = ref('listWeek');
const events = ref([]); // empty → noEventsContent fires
</script>

<template>
  <FullCalendar
    v-model:view="view"
    :events="events"
    :options="{ plugins: [listPlugin] }"
  >
    <template #noEventsContent="{ arg }">
      <span class="empty">Nothing scheduled — enjoy your day.</span>
    </template>
  </FullCalendar>
</template>
```

The same opt-in mechanism engages every other FullCalendar plugin uniformly across all six targets: `fullcalendar/multimonth`, and the add-ons that remain separate packages in FullCalendar 7, such as **`@fullcalendar/rrule`** (recurring events; recurring fields like `rrule` already pass through `:events` untouched) and **`@fullcalendar/google-calendar`**. Install their 7.x versions. The **premium** scheduler views work the same way: pass the plugin via `:options.plugins` and supply your `schedulerLicenseKey` through `:options` (`:options="{ plugins: [resourceTimelinePlugin], schedulerLicenseKey: '…' }"`).

If you'd rather drive a one-off option imperatively, the `:options` passthrough also forwards arbitrary non-plugin options, and `getApi()` returns the raw `Calendar` instance for full control.

## Recipes

### Two-way view binding

The `view` prop is the only two-way value. Both the calendar's own toolbar buttons (`dayGridMonth` / `timeGridWeek` / `timeGridDay`) AND a consumer write update the bound state, with a round-trip guard so a programmatic `changeView` does not echo back:

```vue
<script setup lang="ts">
import { ref } from 'vue';
import FullCalendar from '@rozie-ui/fullcalendar-vue';
const view = ref('dayGridMonth');
</script>

<template>
  <button @click="view = 'timeGridWeek'">Week</button>
  <FullCalendar v-model:view="view" :events="events" />
  <p>Current view: {{ view }}</p>
</template>
```

### Reconciling events at runtime

Changing the `:events` array reconciles the live calendar without remounting. The prop's events live in one event source the wrapper owns; on a change it removes that source and adds a new one, so events from `options.eventSources` or the `addEvent` verb are kept. Each event is normalized on the way in (a missing `color` inherits `defaultColor`; a missing `title` stays empty — the wrapper never invents one from the event id). Just bind a reactive array and push/replace it:

```vue
<FullCalendar :events="events" v-model:view="view" />
<!-- events.value = [...events.value, { id: 'new', title: 'Sync', start: '2026-06-10' }] -->
```

`weekends`, `editable`, `selectable`, `height`, `locale`, `firstDay`, `slotDuration`, `nowIndicator`, and `headerToolbar` are likewise runtime-updatable — each is wired to FullCalendar's `setOption` path, so changing the prop reconciles the live calendar with no re-key.

### Driving navigation from the handle

The imperative verbs cover the navigation/mutation surface that props alone can't express. Grab the handle and call `next()`/`prev()`/`today()`/`prevYear()`/`nextYear()`/`gotoDate()`/`changeView()`, or reach the raw engine via `getApi()`:

```tsx
const cal = useRef<FullCalendarHandle>(null);
// <FullCalendar ref={cal} ... />
<button onClick={() => cal.current?.next()}>Next</button>
<button onClick={() => cal.current?.today()}>Today</button>
```

## Gotchas

### Round-trip-guarded view sync

The two-way `view` prop is guarded against the cross-framework "infinite update loop" bug class: a programmatic `changeView` sets a `suppressViewSync` flag so the engine's `viewDidMount`/`datesSet` callback does not write the same value back into `$model.view`. A user toolbar click flows up normally.

### `getApi` returns the raw instance

`getApi()` returns the underlying `Calendar` instance directly (it is **not** guard-nulled away) so you can call any FullCalendar API the wrapper doesn't surface. It is `null` before mount — callers handle the pre-mount null.

### Custom event content is not reactive after mount

Per the v1 portal-slot constraint, the `event` slot re-renders only when FullCalendar re-invokes `eventContent` (i.e. when the event data changes). This matches the engine's own behavior — it is not a limitation specific to the wrapper.

### Events are keyboard-focusable

Whenever an `eventClick` handler is registered, FullCalendar makes every event interactive (`tabindex="0"`, Enter/Space activation). The wrapper always registers one, because it powers the `eventClick` event. FullCalendar checks the `eventInteractive` option before it checks for handlers, so opt out through the passthrough: `:options="{ eventInteractive: false }"`. A per-event `interactive: false` also works when the global option is unset.

### `loading` fires only for fetched sources

`loading` reflects event sources FullCalendar fetches itself (a URL/JSON feed or a function source). The `events` prop is always an in-memory array reconciled synchronously, so with `events` alone `loading` never fires — track your own fetch state instead. For FullCalendar-managed fetching, pass sources through `options` as `eventSources`: `:options="{ eventSources: [{ url: '/api/events' }] }"`.

### `noEventsContent` needs a list view

The `noEventsContent` slot renders only in list views, and the baked-in daygrid/timegrid/interaction plugins provide none. Pass `fullcalendar/list` through `:options.plugins` and set `view` to `listWeek` / `listDay` / `listMonth`; see the worked example in [Adding plugins](#adding-plugins).

### `updateSize` does nothing

`updateSize()` is deprecated. FullCalendar 7 dropped it from the `Calendar` API because the calendar observes its own container and resizes itself. The handle keeps the verb as a no-op so existing code still compiles, and it will be removed in a later release. The Angular and Lit handle types carry `@deprecated`, so editors flag a remaining call there; the React, Vue, Solid and Svelte handle types don't flag it.

### Theme changes need a remount

A theme plugin passed through `:options.plugins` is read when the calendar is created. Changing it later is ignored, so switch themes by remounting the calendar (per framework: see [Themes and dark mode](#themes-and-dark-mode)). See [Themes and dark mode](#themes-and-dark-mode).

### Background events skip the `event` slot

FullCalendar 7 renders background events (`display: 'background'`) through `backgroundEventContent`, not `eventContent`. Pass `backgroundEventContent` through `:options` to customize them.

## Cross-references

- [`FullCalendar.rozie` source on GitHub](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/fullcalendar/src/FullCalendar.rozie) — the canonical wrapper.
- [The portal-slot primitive](/examples/portal-list) — how `<slot name="X" portal />` routes a consumer fragment through each target's imperative-render API.
- [`$expose` and the imperative handle](/guide/composition#expose-→-a-consumer-callable-imperative-handle-everywhere)
- [`r-model` — two-way binding everywhere](/guide/props-and-two-way#model-true-→-idiomatic-two-way-binding-everywhere)
