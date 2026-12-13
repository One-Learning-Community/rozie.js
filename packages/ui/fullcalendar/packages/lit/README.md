# @rozie-ui/fullcalendar-lit

Idiomatic **lit** `FullCalendar` — a cross-framework calendar/scheduler compiled from one [Rozie](https://github.com/One-Learning-Community/rozie.js) source wrapping [FullCalendar](https://fullcalendar.io/). This package is generated; do not edit `src/` by hand.

## Install

```bash
npm i @rozie-ui/fullcalendar-lit
```

Peer dependencies: `fullcalendar` (`^7.1`) and `temporal-polyfill` (`^1.0.7`) + `lit` + `@lit-labs/preact-signals` + `@preact/signals-core`. Install the peers your app doesn't already have alongside this package:

```bash
npm i @rozie-ui/fullcalendar-lit @lit-labs/preact-signals @preact/signals-core fullcalendar temporal-polyfill
```

The component imports FullCalendar's CSS itself, so there is no stylesheet import to add; see [Styles](#styles).

Also installed: `@rozie/runtime-lit` — Rozie's small, tree-shaken runtime helper package (controllable state, keyboard navigation, event modifiers, and safe interpolation). It arrives as a regular dependency, so npm pulls it for you. Your bundler keeps only the helpers this component actually uses — typically a few hundred bytes to a few KB, minified and gzipped. [What's in it and what it costs](https://github.com/One-Learning-Community/rozie.js/blob/main/docs/guide/output-and-runtime.md).

## Usage

```ts
import '@rozie-ui/fullcalendar-lit';

// <rozie-full-calendar> is a custom element. Bind `view`/`events` as
// properties and listen for the `event-click` event.
const el = document.querySelector('rozie-full-calendar');
el.view = 'dayGridMonth';
el.events = [{ id: '1', title: 'Kickoff', start: '2026-06-04' }];
el.addEventListener('view-change', (e) => {
  el.view = e.detail;
});
el.addEventListener('event-click', (e) => {
  console.log(e.detail.event, e.detail.el);
});
```

## Styles

FullCalendar 7 injects no CSS of its own. The component imports `fullcalendar/skeleton.css` and the classic theme's `theme.css` and `palette.css` as bare side-effect imports, and registers the classic theme plugin. The imports are left external in the published package, so your bundler resolves them from your own `fullcalendar` install and the CSS always matches it. Vite and webpack client builds ship them with no setup: there is no stylesheet import to add.

**Lit:** the custom element renders in a shadow root and adopts the page's stylesheets, so the bundled CSS reaches it. A stylesheet added after the element mounts (a lazily loaded chunk's CSS, a theme loaded on demand) is adopted too, without a remount.

**Server-side rendering.** Node cannot import `.css` files, so a server build that loads `@rozie-ui/fullcalendar-lit` from `node_modules` without bundling it fails on the CSS imports (`ERR_UNKNOWN_FILE_EXTENSION`), even if the calendar only renders on the client. With Vite SSR (SvelteKit, SolidStart, Vite-based Vue and React setups), add `@rozie-ui/fullcalendar-lit` to `ssr.noExternal` so Vite bundles it and handles the CSS; in Nuxt, add it to `build.transpile`. Or import the component dynamically on the client only, so the server never loads it.

**Tests.** In Vitest, add the package to `test.server.deps.inline` so Vite handles the CSS (the simplest route). Jest needs two things: a `moduleNameMapper` that maps `.css` to a stub, and, because `fullcalendar` 7 and its dependencies ship only ES modules, a `transformIgnorePatterns` that lets Babel transform them:

```js
// jest.config.js (with babel-jest and @babel/preset-env)
moduleNameMapper: { '\\.css$': '<rootDir>/test/style-stub.js' },
transformIgnorePatterns: ['/node_modules/(?!(fullcalendar|@fullcalendar|@full-ui|preact|temporal-polyfill|temporal-utils)/)'],
```

With pnpm, packages sit under `node_modules/.pnpm/`, so adapt the pattern as the Jest docs describe for pnpm.

## Themes and dark mode

**Dark mode.** The classic palette switches to dark colors under any ancestor with `data-color-scheme="dark"`, so set it on `<html>` to follow your app's theme. To make one calendar dark on its own, pass `colorScheme`: `el.options = { colorScheme: 'dark' };`.

**Another theme.** FullCalendar 7 ships five themes (classic, monarch, forma, breezy, pulse). To use one other than classic, import its plugin and CSS and pass the plugin through `options.plugins`. A theme plugin there replaces the default classic plugin, so the two never compete. The classic CSS still loads, but its classes no longer match anything.

```ts
import monarchTheme from 'fullcalendar/themes/monarch';
import 'fullcalendar/themes/monarch/theme.css';
import 'fullcalendar/themes/monarch/palettes/purple.css';

// el.options = { plugins: [monarchTheme] };
```

The theme applies at mount only: `plugins` is read when the calendar is created, and a later change is ignored. To switch themes at runtime, remount the calendar: recreate the element (in a Lit template, the `keyed` directive).

```ts
import { keyed } from 'lit/directives/keyed.js';

// in render():
keyed(this.themeKey, html`<rozie-full-calendar .options=${{ plugins: [this.theme] }}></rozie-full-calendar>`)
```

A theme registered globally through its `global.js` script bypasses this detection, so classic is registered as well; pass the theme through `options.plugins` instead.

## Props

| Name | Type | Default | Two-way (model) | Required |
| --- | --- | --- | :---: | :---: |
| `events` | `Array` | `[]` |  |  |
| `view` | `String` | `"dayGridMonth"` | ✓ |  |
| `weekends` | `Boolean` | `true` |  |  |
| `editable` | `Boolean` | `true` |  |  |
| `selectable` | `Boolean` | `true` |  |  |
| `height` | `String \| Number` | `480` |  |  |
| `defaultColor` | `String` | `"#3b82f6"` |  |  |
| `locale` | `String` | `"en"` |  |  |
| `firstDay` | `Number` | `null` |  |  |
| `slotDuration` | `String` | `"00:30:00"` |  |  |
| `nowIndicator` | `Boolean` | `false` |  |  |
| `headerToolbar` | `Object` | `{…}` |  |  |
| `options` | `Object` | `{}` |  |  |

## Events

`addEventListener` name — the Lit target dispatches multi-word event names kebab-cased.

| Event | Payload | Description |
| --- | --- | --- |
| `event-click` | `FullCalendarEventClick` | Fired when a calendar event is clicked, or activated with Enter/Space (then `jsEvent` is a `KeyboardEvent`). `el` is the clicked event's DOM element (use it as the anchor for a popover or tooltip). |
| `date-click` | `FullCalendarDateClick` | Fired when an empty date/time cell is clicked. `dayEl` is the clicked day cell (an anchor for a popover) and `jsEvent` the click. |
| `event-drop` | `FullCalendarEventDrop` | Fired after an event is dragged to a new date/time. Call `revert()` to reject the move; `oldEvent` is the event before it. `event` and `oldEvent` both carry `allDay`, so a drop onto or off the all-day row shows as `event.allDay !== oldEvent.allDay`. |
| `select` | `FullCalendarSelection` | Fired when a date/time range is selected by drag (requires `selectable`). |
| `event-resize` | `FullCalendarEventResize` | Fired after an event is resized by dragging its edge (requires `editable`). Call `revert()` to reject the resize; `oldEvent` is the event before it. `event` and `oldEvent` both carry `allDay`. |
| `dates-set` | `FullCalendarDatesSet` | Fired whenever the visible date range changes (navigation or view switch). `view` is the active view type string. |
| `event-mouse-enter` | `FullCalendarEventPointer` | Fired when the pointer enters a calendar event (payload mirrors `eventClick`, with `jsEvent` always a `MouseEvent`). |
| `event-mouse-leave` | `FullCalendarEventPointer` | Fired when the pointer leaves a calendar event (payload mirrors `eventMouseEnter`). |
| `unselect` | `FullCalendarUnselect` | Fired when a previously selected date/time range is cleared. `jsEvent` is the pointer/touch `UIEvent`, or `null` when it was cleared programmatically (e.g. `clearSelection`). |
| `loading` | `FullCalendarLoading` | Fired when the calendar begins or finishes loading events. It fires only while FullCalendar fetches an event source itself (a URL/JSON feed or a function source); with only the `events` array bound it never fires (see Gotchas). |
| `events-set` | `FullCalendarEventsSet` | Fired after the set of rendered events changes — the normalized current event set, for persistence/sync consumers. |

**Event refs.** The `event` and `oldEvent` fields, and each entry of `events`, are plain refs `{ id, title, start, end, allDay, url, extendedProps }`. `url` is an empty string when the event has none; FullCalendar renders an event that has a `url` as a link the browser follows on click, unless the `event-click` handler calls `jsEvent.preventDefault()`. `extendedProps` is FullCalendar's own object for the event, not a copy, so treat it as read-only. For anything else on the live event (`setProp`, `setExtendedProp`, `remove`, ...), look it up through the imperative handle with `getApi()?.getEventById(event.id)`.

## Imperative handle

Beyond props/events, the component exposes imperative methods (declared once in the Rozie source via `$expose`). Grab a handle with the native ref mechanism and call them directly:

```ts
// The custom element IS the handle — its exposed methods are public
// element methods.
const el = document.querySelector('rozie-full-calendar');
el.next();
const api = el.getApi();
```

| Method | Description |
| --- | --- |
| `getApi` | Return the underlying FullCalendar `Calendar` instance for direct API access. |
| `changeView` | Switch the active view — `changeView(viewName, dateOrRange?)`. |
| `addEvent` | Add an event — `addEvent(eventInput, source?)`. |
| `removeEvent` | Remove an event by id — `removeEvent(id)`. |
| `today` | Navigate to today. |
| `prev` | Navigate to the previous date range. |
| `next` | Navigate to the next date range. |
| `gotoDate` | Navigate to a specific date — `gotoDate(date)`. |
| `getDate` | Return the calendar’s current anchor `Date` (the `view` model carries only the view type). null before mount. |
| `getEvents` | Return all current events as an `EventApi[]` (synchronous read; `eventsSet` is push-only). `[]` before mount. |
| `scrollToTime` | Scroll a timeGrid view to a time of day — `scrollToTime(duration)` (e.g. `"09:00"`). |
| `updateSize` | **Deprecated.** No-op since FullCalendar 7, which resizes itself; will be removed. |
| `prevYear` | Navigate to the previous year. |
| `nextYear` | Navigate to the next year. |
| `selectRange` | Programmatically select a date/time range — `selectRange(dateOrObj, endDate?)` (CalendarApi.select). |
| `clearSelection` | Clear the current selection (CalendarApi.unselect). |

## Slots

| Slot | Params | Bind as |
| --- | --- | --- |
| event | arg | `` el.event = ({ arg }) => html`…` `` |
| dayCellTop | arg | `` el.dayCellTop = ({ arg }) => html`…` `` |
| dayHeader | arg | `` el.dayHeader = ({ arg }) => html`…` `` |
| slotHeader | arg | `` el.slotHeader = ({ arg }) => html`…` `` |
| inlineWeekNumber | arg | `` el.inlineWeekNumber = ({ arg }) => html`…` `` |
| weekNumberHeader | arg | `` el.weekNumberHeader = ({ arg }) => html`…` `` |
| nowIndicatorHeader | arg | `` el.nowIndicatorHeader = ({ arg }) => html`…` `` |
| nowIndicatorLine | arg | `` el.nowIndicatorLine = ({ arg }) => html`…` `` |
| moreLink | arg | `` el.moreLink = ({ arg }) => html`…` `` |
| allDayHeader | arg | `` el.allDayHeader = ({ arg }) => html`…` `` |
| noEventsContent | arg | `` el.noEventsContent = ({ arg }) => html`…` `` |

## Gotchas

**Events are keyboard-focusable.** Whenever an `eventClick` handler is registered, FullCalendar makes every event interactive (`tabindex="0"`, Enter/Space activation). This wrapper always registers one, because it powers the `eventClick` event. FullCalendar checks the `eventInteractive` option before it checks for handlers, so opt out with `el.options = { eventInteractive: false };`. A per-event `interactive: false` also works when the global option is unset.

**`loading` fires only for fetched sources.** It reflects event sources FullCalendar fetches itself (a URL/JSON feed or a function source). The `events` prop is always an in-memory array reconciled synchronously, so with `events` alone `loading` never fires; track your own fetch state instead. For FullCalendar-managed fetching, pass sources through `options` as `eventSources`: `el.options = { eventSources: [{ url: '/api/events' }] };`.

**`noEventsContent` needs a list view.** The slot renders only in list views, and the baked-in daygrid/timegrid/interaction plugins provide none. Recipe: `import listPlugin from 'fullcalendar/list'` (part of the `fullcalendar` package), pass `el.options = { plugins: [listPlugin] };` (the `plugins` key merges with the baked-in defaults), and set `view` to `listWeek`, `listDay` or `listMonth`. The slot then renders when the list is empty.

**`updateSize` does nothing.** It is deprecated: FullCalendar 7 resizes itself when its container changes size, so the method is a no-op kept for compatibility and will be removed.

**Background events skip the `event` slot.** FullCalendar 7 renders background events (`display: 'background'`) through `backgroundEventContent`, not `eventContent`. Pass `backgroundEventContent` through `options` to customize them.

## Migrating from FullCalendar 6

This release line of `@rozie-ui/fullcalendar-lit` runs on FullCalendar 7 only. To stay on FullCalendar 6, keep the previous release line. To move up:

1. **Packages.** Remove `@fullcalendar/core`, `@fullcalendar/daygrid`, `@fullcalendar/timegrid` and `@fullcalendar/interaction`, then install `fullcalendar` and `temporal-polyfill`. The list and multi-month views moved into the `fullcalendar` package: import `fullcalendar/list` instead of `@fullcalendar/list`, and `fullcalendar/multimonth` instead of `@fullcalendar/multimonth`. Add-ons that are still separate packages (`@fullcalendar/rrule`, `@fullcalendar/google-calendar`, …) need their 7.x versions.
2. **CSS.** FullCalendar 7 no longer injects CSS; the component imports the classic theme for you on React, Vue, Svelte, Solid and Lit (see Styles). The Angular package imports no CSS: Angular apps add the three sheets to their global styles (`angular.json` `styles`, or a global stylesheet for analogjs/Vite). FullCalendar 7 renders with hashed class names and renamed custom properties (`--fc-classic-*`), so CSS that targeted v6 `.fc-*` classes or `--fc-*` variables needs rewriting.
3. **Slots** follow FullCalendar 7's hook names. Rename your slot fills (the per-framework binding changes with the name, e.g. React `renderDayCell` becomes `renderDayCellTop`):

   | Old slot | New slot | FullCalendar 7 hook |
   | --- | --- | --- |
   | `event` | `event` (unchanged) | `eventContent` |
   | `dayCell` | `dayCellTop` | `dayCellTopContent` |
   | `dayHeader` | `dayHeader` (unchanged) | `dayHeaderContent` |
   | `slotLabel` | `slotHeader` | `slotHeaderContent` |
   | `weekNumber` | `inlineWeekNumber` (day grid) and `weekNumberHeader` (time grid) | `inlineWeekNumberContent`, `weekNumberHeaderContent` |
   | `nowIndicatorContent` | `nowIndicatorHeader` (axis) and `nowIndicatorLine` (line) | `nowIndicatorHeaderContent`, `nowIndicatorLineContent` |
   | `moreLink` | `moreLink` (unchanged) | `moreLinkContent` |
   | `allDayContent` | `allDayHeader` | `allDayHeaderContent` |
   | `slotLaneContent` | removed (FullCalendar 7 has no lane content hook) | — |
   | `noEventsContent` | `noEventsContent` (unchanged) | `noEventsContent` |

4. **Types.** The re-exported slot argument types follow FullCalendar 7's `*Arg` → `*Info` rename. The old names are not aliased, because the shapes changed:

   | Old type | New type |
   | --- | --- |
   | `EventContentArg` | `EventDisplayInfo` |
   | `DayCellContentArg` | `DayCellInfo` |
   | `DayHeaderContentArg` | `DayHeaderInfo` |
   | `SlotLabelContentArg` | `SlotHeaderInfo` |
   | `WeekNumberContentArg` | `InlineWeekNumberInfo`, `WeekNumberHeaderInfo` |
   | `NowIndicatorContentArg` | `NowIndicatorHeaderInfo`, `NowIndicatorLineInfo` |
   | `MoreLinkContentArg` | `MoreLinkInfo` |
   | `AllDayContentArg` | `AllDayHeaderInfo` |
   | `SlotLaneContentArg` | (removed) |
   | `FullCalendarNoEventsContentArg` | `NoEventsInfo` |

   The emitted event payloads (`FullCalendarEventClick`, `FullCalendarDateClick`, …) keep their shapes.
5. **`updateSize()`** is a deprecated no-op: FullCalendar 7 resizes itself when its container changes size. It stays on the handle so existing code still compiles, and will be removed later. Drop your calls.
6. **Background events.** The `event` slot no longer renders background events (`display: 'background'`): FullCalendar 7 routes them through `backgroundEventContent`, which you can pass through `options`.
