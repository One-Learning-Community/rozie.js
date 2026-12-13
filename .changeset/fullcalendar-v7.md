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
- **CSS.** FullCalendar 7 injects no CSS. The component imports `fullcalendar/skeleton.css` and the classic theme's `theme.css` and `palette.css` itself, and registers the classic theme, so Vite and webpack apps still need no stylesheet import. **Angular CLI apps** (`@angular/build:application`) must add `node_modules/fullcalendar/skeleton.css`, `node_modules/fullcalendar/themes/classic/theme.css` and `node_modules/fullcalendar/themes/classic/palette.css` to `angular.json` `styles`, because the CLI does not link CSS imported from a library's JavaScript; analogjs/Vite Angular apps need nothing. Server-side rendering and Node test runners cannot load the `.css` imports: render the calendar on the client, and mock `.css` in tests. FullCalendar 7 uses hashed class names and `--fc-classic-*` custom properties, so CSS written against v6 `.fc-*` classes needs rewriting.
- **Themes.** To use another FullCalendar 7 theme (monarch, forma, breezy, pulse), import its plugin and CSS and pass the plugin through `options.plugins`; it replaces the default classic theme. `plugins` applies at mount only, so change the calendar's `key` to switch themes at runtime. A theme registered globally through its `global.js` script is not detected, and classic is then registered as well.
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
- **`updateSize()`** is deprecated and does nothing: FullCalendar 7 resizes itself. It stays on the handle so existing code compiles, and will be removed later.
- **Background events.** The `event` slot no longer renders background events; FullCalendar 7 renders them through `backgroundEventContent`, which you can pass through `options`.

Every slot fill is still disposed when its cell goes away, now from FullCalendar 7's `*WillUnmount` hooks.
