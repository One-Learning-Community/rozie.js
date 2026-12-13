---
"@rozie-ui/fullcalendar-react": minor
"@rozie-ui/fullcalendar-vue": minor
"@rozie-ui/fullcalendar-svelte": minor
"@rozie-ui/fullcalendar-angular": minor
"@rozie-ui/fullcalendar-solid": minor
"@rozie-ui/fullcalendar-lit": minor
---

**Breaking: FullCalendar 7.** The component now runs on FullCalendar 7.1 only. To stay on FullCalendar 6, keep the previous release line. To upgrade:

- **Packages.** The peers are now `fullcalendar` (`^7.1`) and `temporal-polyfill` (`^1.0.7`). Remove `@fullcalendar/core`, `@fullcalendar/daygrid`, `@fullcalendar/timegrid` and `@fullcalendar/interaction`, and run `npm i fullcalendar temporal-polyfill`. The list and multi-month views moved into the `fullcalendar` package (`fullcalendar/list`, `fullcalendar/multimonth`); add-ons that are still separate packages, such as `@fullcalendar/rrule`, need their 7.x versions.
- **CSS.** FullCalendar 7 injects no CSS. On React, Vue, Svelte, Solid and Lit the component imports `fullcalendar/skeleton.css` and the classic theme's `theme.css` and `palette.css` itself, and registers the classic theme, so Vite and webpack apps still need no stylesheet import. **Angular:** the Angular package imports no CSS, so add the three CSS files to your global styles: `node_modules/fullcalendar/skeleton.css`, `node_modules/fullcalendar/themes/classic/theme.css` and `node_modules/fullcalendar/themes/classic/palette.css` in `angular.json` `styles` for the Angular CLI, or `@import` them from a global stylesheet for analogjs/Vite. (Angular's webpack builders, which Karma uses, can't compile a `.css` imported from a library.) **Server-side rendering** (the other five): Node cannot import the `.css` files, so a server build that loads the package unbundled fails on them; add the package to Vite's `ssr.noExternal` (Nuxt: `build.transpile`), or import it dynamically on the client only. **Tests:** in Vitest add the package to `test.server.deps.inline`; Jest needs a `.css` `moduleNameMapper` and a `transformIgnorePatterns` that transforms the ES-module-only `fullcalendar`, `@fullcalendar/*`, `@full-ui/*`, `preact`, `temporal-polyfill` and `temporal-utils`. FullCalendar 7 uses hashed class names and `--fc-classic-*` custom properties, so CSS written against v6 `.fc-*` classes needs rewriting.
- **Themes.** To use another FullCalendar 7 theme (monarch, forma, breezy, pulse), import its plugin and CSS and pass the plugin through `options.plugins`; it replaces the default classic theme. `plugins` applies at mount only, so remount the calendar to switch themes at runtime (Vue/React `key`, Svelte `{#key}`, Solid a `<For>` over a one-item array, Angular a one-item `@for` tracked by a key, Lit a new element). A theme registered globally through its `global.js` script is not detected, and classic is then registered as well.
- **Dark mode.** Set `data-color-scheme="dark"` on any ancestor (such as `<html>`), or pass `options.colorScheme: 'dark'` for one calendar. On Lit it reaches the shadow root too.
- **Slots follow FullCalendar 7's hook names.** Rename your fills (the framework binding follows the name, e.g. React `renderDayCell` becomes `renderDayCellTop`):

  | Old slot | New slot |
  | --- | --- |
  | `dayCell` | `dayCellTop` |
  | `slotLabel` | `slotHeader` |
  | `weekNumber` | `inlineWeekNumber` (day grid) and `weekNumberHeader` (time grid) |
  | `nowIndicatorContent` | `nowIndicatorHeader` (axis) and `nowIndicatorLine` (line) |
  | `allDayContent` | `allDayHeader` |
  | `slotLaneContent` | removed; FullCalendar 7 has no such hook |

  `event`, `dayHeader`, `moreLink` and `noEventsContent` keep their names.
- **Types.** The re-exported slot argument types follow FullCalendar 7's `*Arg` → `*Info` rename and are not aliased: `EventContentArg` → `EventDisplayInfo`, `DayCellContentArg` → `DayCellInfo`, `DayHeaderContentArg` → `DayHeaderInfo`, `SlotLabelContentArg` → `SlotHeaderInfo`, `WeekNumberContentArg` → `InlineWeekNumberInfo` / `WeekNumberHeaderInfo`, `NowIndicatorContentArg` → `NowIndicatorHeaderInfo` / `NowIndicatorLineInfo`, `MoreLinkContentArg` → `MoreLinkInfo`, `AllDayContentArg` → `AllDayHeaderInfo`, `FullCalendarNoEventsContentArg` → `NoEventsInfo`; `SlotLaneContentArg` is gone. The emitted event payloads keep their shapes.
- **Locales.** A `locale` code alone localizes dates but keeps FullCalendar's default week rules. For the locale's first day of the week (Monday for `de`), register the locale object: `import de from 'fullcalendar/locales/de'` and pass `options: { locales: [de] }`.
- **`updateSize()`** is deprecated and does nothing: FullCalendar 7 resizes itself. It stays on the handle so existing code compiles, and will be removed later.
- **Background events.** The `event` slot no longer renders background events; FullCalendar 7 renders them through `backgroundEventContent`, which you can pass through `options`.

Every slot fill is still disposed when its cell goes away, now from FullCalendar 7's `*WillUnmount` hooks.
