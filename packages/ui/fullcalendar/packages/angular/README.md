# @rozie-ui/fullcalendar-angular

Idiomatic **angular** `FullCalendar` — a cross-framework calendar/scheduler compiled from one [Rozie](https://github.com/One-Learning-Community/rozie.js) source wrapping [FullCalendar](https://fullcalendar.io/). This package is generated; do not edit `src/` by hand.

## Install

```bash
npm i @rozie-ui/fullcalendar-angular
```

Peer dependencies: `fullcalendar` (`^7.1`) and `temporal-polyfill` (`^1.0.7`) + `@angular/core + @angular/common`. Install them alongside this package. The wrapper imports FullCalendar's `skeleton.css` and the classic theme's CSS itself, and your bundler ships them — there is **no manual CSS import** to add.

Also installed: `@rozie/runtime-angular` — Rozie's small, tree-shaken runtime helper package (controllable state, keyboard navigation, event modifiers, and safe interpolation). It arrives as a regular dependency, so npm pulls it for you. Your bundler keeps only the helpers this component actually uses — typically a few hundred bytes to a few KB, minified and gzipped. [What's in it and what it costs](https://github.com/One-Learning-Community/rozie.js/blob/main/docs/guide/output-and-runtime.md).

## Usage

```ts
import { Component } from '@angular/core';
import { FullCalendar } from '@rozie-ui/fullcalendar-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [FullCalendar],
  template: `
    <rozie-full-calendar [(view)]="view" [events]="events" (eventClick)="onEventClick($event)" />
  `,
})
export class DemoComponent {
  view = 'dayGridMonth';
  events = [{ id: '1', title: 'Kickoff', start: '2026-06-04' }];
  onEventClick(e: { event: unknown; el: HTMLElement }) {
    console.log(e.event, e.el);
  }
}
```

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

| Event | Payload | Description |
| --- | --- | --- |
| `eventClick` | `FullCalendarEventClick` | Fired when a calendar event is clicked, or activated with Enter/Space (then `jsEvent` is a `KeyboardEvent`). `el` is the clicked event's DOM element (use it as the anchor for a popover or tooltip). |
| `dateClick` | `FullCalendarDateClick` | Fired when an empty date/time cell is clicked. `dayEl` is the clicked day cell (an anchor for a popover) and `jsEvent` the click. |
| `eventDrop` | `FullCalendarEventDrop` | Fired after an event is dragged to a new date/time. Call `revert()` to reject the move; `oldEvent` is the event before it. `event` and `oldEvent` both carry `allDay`, so a drop onto or off the all-day row shows as `event.allDay !== oldEvent.allDay`. |
| `select` | `FullCalendarSelection` | Fired when a date/time range is selected by drag (requires `selectable`). |
| `eventResize` | `FullCalendarEventResize` | Fired after an event is resized by dragging its edge (requires `editable`). Call `revert()` to reject the resize; `oldEvent` is the event before it. `event` and `oldEvent` both carry `allDay`. |
| `datesSet` | `FullCalendarDatesSet` | Fired whenever the visible date range changes (navigation or view switch). `view` is the active view type string. |
| `eventMouseEnter` | `FullCalendarEventPointer` | Fired when the pointer enters a calendar event (payload mirrors `eventClick`, with `jsEvent` always a `MouseEvent`). |
| `eventMouseLeave` | `FullCalendarEventPointer` | Fired when the pointer leaves a calendar event (payload mirrors `eventMouseEnter`). |
| `unselect` | `FullCalendarUnselect` | Fired when a previously selected date/time range is cleared. `jsEvent` is the pointer/touch `UIEvent`, or `null` when it was cleared programmatically (e.g. `clearSelection`). |
| `loading` | `FullCalendarLoading` | Fired when the calendar begins or finishes loading events. It fires only while FullCalendar fetches an event source itself (a URL/JSON feed or a function source); with only the `events` array bound it never fires (see Gotchas). |
| `eventsSet` | `FullCalendarEventsSet` | Fired after the set of rendered events changes — the normalized current event set, for persistence/sync consumers. |

## Imperative handle

Beyond props/events, the component exposes imperative methods (declared once in the Rozie source via `$expose`). Grab a handle with the native ref mechanism and call them directly:

```ts
@Component({ /* ... */ })
export class DemoComponent {
  @ViewChild(FullCalendar) cal!: FullCalendar;  // or the viewChild() signal
  advance() { this.cal.next(); }
  api() { return this.cal.getApi(); }
}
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
| `updateSize` | Force a relayout after the container resized outside FullCalendar’s knowledge (tab reveal, sidebar collapse). |
| `prevYear` | Navigate to the previous year. |
| `nextYear` | Navigate to the next year. |
| `selectRange` | Programmatically select a date/time range — `selectRange(dateOrObj, endDate?)` (CalendarApi.select). |
| `clearSelection` | Clear the current selection (CalendarApi.unselect). |

## Slots

| Slot | Params | Bind as |
| --- | --- | --- |
| event | arg | `<ng-template #event let-arg="arg">` |
| dayCellTop | arg | `<ng-template #dayCellTop let-arg="arg">` |
| dayHeader | arg | `<ng-template #dayHeader let-arg="arg">` |
| slotHeader | arg | `<ng-template #slotHeader let-arg="arg">` |
| inlineWeekNumber | arg | `<ng-template #inlineWeekNumber let-arg="arg">` |
| weekNumberHeader | arg | `<ng-template #weekNumberHeader let-arg="arg">` |
| nowIndicatorHeader | arg | `<ng-template #nowIndicatorHeader let-arg="arg">` |
| nowIndicatorLine | arg | `<ng-template #nowIndicatorLine let-arg="arg">` |
| moreLink | arg | `<ng-template #moreLink let-arg="arg">` |
| allDayHeader | arg | `<ng-template #allDayHeader let-arg="arg">` |
| noEventsContent | arg | `<ng-template #noEventsContent let-arg="arg">` |

## Gotchas

**Events are keyboard-focusable.** Whenever an `eventClick` handler is registered, FullCalendar makes every event interactive (`tabindex="0"`, Enter/Space activation). This wrapper always registers one, because it powers the `eventClick` event. FullCalendar checks the `eventInteractive` option before it checks for handlers, so opt out with `[options]="{ eventInteractive: false }"`. A per-event `interactive: false` also works when the global option is unset.

**`loading` fires only for fetched sources.** It reflects event sources FullCalendar fetches itself (a URL/JSON feed or a function source). The `events` prop is always an in-memory array reconciled synchronously, so with `events` alone `loading` never fires; track your own fetch state instead. For FullCalendar-managed fetching, pass sources through `options` as `eventSources`: `[options]="{ eventSources: [{ url: '/api/events' }] }"`.

**`noEventsContent` needs a list view.** The slot renders only in list views, and the baked-in daygrid/timegrid/interaction plugins provide none. Recipe: `import listPlugin from 'fullcalendar/list'` (part of the `fullcalendar` package), pass `[options]="{ plugins: [listPlugin] }"` (the `plugins` key merges with the baked-in defaults), and set `view` to `listWeek`, `listDay` or `listMonth`. The slot then renders when the list is empty.
