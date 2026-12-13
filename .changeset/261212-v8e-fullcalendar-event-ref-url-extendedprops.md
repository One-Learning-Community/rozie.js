---
"@rozie-ui/fullcalendar-react": patch
"@rozie-ui/fullcalendar-vue": patch
"@rozie-ui/fullcalendar-svelte": patch
"@rozie-ui/fullcalendar-angular": patch
"@rozie-ui/fullcalendar-solid": patch
"@rozie-ui/fullcalendar-lit": patch
---

Every FullCalendar event ref now carries `url` and `extendedProps`. `FullCalendarEventRef` is `{ id, title, start, end, allDay, url, extendedProps }` on `eventClick`, `eventMouseEnter`, `eventMouseLeave`, `eventDrop` and `eventResize` (both `event` and `oldEvent`), and on each entry of `eventsSet`. `url` is `''` when the event has none. `extendedProps` is FullCalendar's own object for the event, not a copy, so your custom fields come back on every payload with no `getApi().getEventById(id)` lookup. Treat it as read-only; change a value through `getApi()?.getEventById(id)?.setExtendedProp(name, value)`.

The fields are additive, but TypeScript code that builds a `FullCalendarEventRef` by hand (a test double, for instance) must now include `url` and `extendedProps`.

The README Events section now lists the ref fields and the `getApi()?.getEventById(event.id)` lookup for the live event. The Vue README also explains why a wrapper component that re-emits these events under the same names must declare `emits`: without it, Vue passes the parent's listener through to the calendar as well, and it runs a second time with the bare event ref.
