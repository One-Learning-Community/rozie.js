import type { JSX } from 'solid-js';
import { createEffect, getOwner, mergeProps, on, onCleanup, onMount, runWithOwner, splitProps, untrack } from 'solid-js';
import { render } from 'solid-js/web';
import { __rozieInjectStyle, createControllableSignal } from '@rozie/runtime-solid';
import { Calendar } from 'fullcalendar';
import dayGridPlugin from 'fullcalendar/daygrid';
import timeGridPlugin from 'fullcalendar/timegrid';
import interactionPlugin from 'fullcalendar/interaction';
import classicTheme from 'fullcalendar/themes/classic';
// FullCalendar 7 injects no CSS. Its three sheets (skeleton, classic theme,
// classic palette) stay external so the consumer's bundler resolves them; the
// Angular leaf omits them and Angular apps add them to their global styles (see
// the header comment).
import 'fullcalendar/skeleton.css';
import 'fullcalendar/themes/classic/theme.css';
import 'fullcalendar/themes/classic/palette.css';

// The typed public surface (always TypeScript, whatever the script lang).
// Payload interfaces describe what the wrapper ACTUALLY emits (normalized
// `{ id, title, start, end, allDay, url, extendedProps }` event refs, the view TYPE string, `{ isLoading }`),
// not FullCalendar's raw callback args. Engine types come from the
// `fullcalendar` peer and are re-exported so consumers can name them.
import type { DateInput, DateRangeInput, DateSpanInput, DurationInput, Duration, EventApi, EventInput, EventSourceApi, ViewApi, EventDisplayInfo, DayCellInfo, DayHeaderInfo, SlotHeaderInfo, InlineWeekNumberInfo, WeekNumberHeaderInfo, NowIndicatorHeaderInfo, NowIndicatorLineInfo, MoreLinkInfo, AllDayHeaderInfo, NoEventsInfo } from 'fullcalendar';
/** The normalized event ref every event payload carries; `allDay` mirrors FullCalendar's `EventApi.allDay` (`true` for an all-day event, `false` for a timed one), `url` is the event's `url` (an empty string when it has none), and `extendedProps` is FullCalendar's own `extendedProps` object for the event, not a copy: treat it as read-only and change a value through `getApi()?.getEventById(id)?.setExtendedProp(name, value)`. */
export interface FullCalendarEventRef {
  id: string;
  title: string;
  start: Date | null;
  end: Date | null;
  allDay: boolean;
  url: string;
  extendedProps: Record<string, unknown>;
}
/** `eventClick` payload — `jsEvent` is a `KeyboardEvent` when the event is activated with Enter/Space. */
export interface FullCalendarEventClick {
  event: FullCalendarEventRef;
  jsEvent: MouseEvent | KeyboardEvent;
  el: HTMLElement;
}
/** `eventMouseEnter` / `eventMouseLeave` payload. */
export interface FullCalendarEventPointer {
  event: FullCalendarEventRef;
  jsEvent: MouseEvent;
  el: HTMLElement;
}
/** `dateClick` payload — `dayEl` is the clicked day cell (an anchor for a popover). */
export interface FullCalendarDateClick {
  date: Date;
  dateStr: string;
  allDay: boolean;
  dayEl: HTMLElement;
  jsEvent: MouseEvent;
}
/** `eventDrop` payload — call `revert()` to reject the move; `oldEvent` is the event before it. */
export interface FullCalendarEventDrop {
  event: FullCalendarEventRef;
  oldEvent: FullCalendarEventRef;
  delta: Duration;
  revert: () => void;
}
export interface FullCalendarSelection {
  start: Date;
  end: Date;
  startStr: string;
  endStr: string;
  allDay: boolean;
}
/** `eventResize` payload — call `revert()` to reject the resize; `oldEvent` is the event before it. */
export interface FullCalendarEventResize {
  event: FullCalendarEventRef;
  oldEvent: FullCalendarEventRef;
  startDelta: Duration;
  endDelta: Duration;
  revert: () => void;
}
export interface FullCalendarDatesSet {
  start: Date;
  end: Date;
  view: string;
}
/** `jsEvent` is the pointer/touch `UIEvent` that cleared the selection, or `null` when it was cleared programmatically (e.g. the `clearSelection` verb). */
export interface FullCalendarUnselect {
  jsEvent: UIEvent | null;
}
export interface FullCalendarLoading {
  isLoading: boolean;
}
export interface FullCalendarEventsSet {
  events: FullCalendarEventRef[];
}
export type { DateInput, EventApi, EventInput, EventDisplayInfo, DayCellInfo, DayHeaderInfo, SlotHeaderInfo, InlineWeekNumberInfo, WeekNumberHeaderInfo, NowIndicatorHeaderInfo, NowIndicatorLineInfo, MoreLinkInfo, AllDayHeaderInfo, NoEventsInfo };
export type { Calendar } from 'fullcalendar';

__rozieInjectStyle('FullCalendar-5589629a', `.rozie-fullcalendar[data-rozie-s-5589629a] {
  width: 100%;
  font-size: 0.875rem;
}`);

interface EventSlotCtx { arg: EventDisplayInfo; }

interface DayCellTopSlotCtx { arg: DayCellInfo; }

interface DayHeaderSlotCtx { arg: DayHeaderInfo; }

interface SlotHeaderSlotCtx { arg: SlotHeaderInfo; }

interface InlineWeekNumberSlotCtx { arg: InlineWeekNumberInfo; }

interface WeekNumberHeaderSlotCtx { arg: WeekNumberHeaderInfo; }

interface NowIndicatorHeaderSlotCtx { arg: NowIndicatorHeaderInfo; }

interface NowIndicatorLineSlotCtx { arg: NowIndicatorLineInfo; }

interface MoreLinkSlotCtx { arg: MoreLinkInfo; }

interface AllDayHeaderSlotCtx { arg: AllDayHeaderInfo; }

interface NoEventsContentSlotCtx { arg: NoEventsInfo; }

interface FullCalendarProps {
  /**
   * The event objects rendered on the calendar. Each event is normalized: a missing `title` renders as an empty title (the wrapper never invents one from the event id; an untitled event gets an `aria-label` so it still has an accessible name), and a missing `color` inherits `defaultColor`. Runtime-updatable — changing the array replaces only the events this prop supplied; events from `options.eventSources` or added through the `addEvent` verb are kept.
   */
  events?: any[];
  /**
   * The two-way active view name (`'dayGridMonth'`, `'timeGridWeek'`, `'timeGridDay'`, …) — the sole `model: true` prop. The calendar's own toolbar writes the new view name back through the two-way path, and a consumer write switches the view via `changeView`.
   * @example
   * <FullCalendar view={view()} onViewChange={setView} events={events} />
   */
  view?: string;
  defaultView?: string;
  onViewChange?: (view: string) => void;
  /**
   * Show the Saturday/Sunday columns. Runtime-updatable via `setOption`.
   */
  weekends?: boolean;
  /**
   * Allow events to be dragged and resized. Runtime-updatable via `setOption`.
   */
  editable?: boolean;
  /**
   * Allow date/time-range selection by click-drag. Runtime-updatable via `setOption`.
   */
  selectable?: boolean;
  /**
   * The calendar height: a pixel number (`480`) or any CSS height FullCalendar accepts (`'auto'`, `'100%'`, `'32rem'`, …). A purely numeric string (`'600'`, e.g. from a static attribute) is treated as pixels. An empty string, `null`, or a number that is not positive falls back to the default `480`. This curated prop wins over `options.height` at mount and after it (`:options` never applies a curated key), so size the calendar through `height` itself. Runtime-updatable via `setOption`.
   */
  height?: string | number;
  /**
   * Fallback event color stamped onto events that omit their own `color`.
   */
  defaultColor?: string;
  /**
   * FullCalendar locale code. Runtime-updatable. A code on its own localizes dates (through `Intl`), but FullCalendar's own strings and week rules (first day, week numbering) come from its locale object, so register that through `options.locales`: `import de from 'fullcalendar/locales/de'`, then `options: { locales: [de] }`. An object locale is an untyped runtime escape hatch — pass it through `setOption` via the imperative handle if needed.
   */
  locale?: string;
  /**
   * First day of the week (`0` = Sunday … `1` = Monday). Leave it unset (`null`, the default) to use the registered locale's first day, e.g. Monday for `de` once `fullcalendar/locales/de` is in `options.locales` (see `locale`; a bare locale code keeps Sunday). Runtime-updatable via `setOption`; setting it back to `null` after mount keeps the last applied day until remount.
   */
  firstDay?: (number) | null;
  /**
   * Time-grid slot length in `HH:mm:ss`. Runtime-updatable via `setOption`.
   */
  slotDuration?: string;
  /**
   * Render the current-time indicator line in time-grid views. Runtime-updatable via `setOption`.
   */
  nowIndicator?: boolean;
  /**
   * The toolbar layout (`{ left, center, right }`). A consumer-passed object **fully replaces** the built-in default rather than merging with it. Runtime-updatable via `setOption`.
   */
  headerToolbar?: Record<string, any>;
  /**
   * Long-tail passthrough — an arbitrary bag of FullCalendar options/callbacks the curated surface does not special-case (`businessHours`, `dayMaxEvents`, `*DidMount` hooks, locale objects, …). Curated keys (the props above, `events`, every wrapped callback and filled `*Content` slot) always win: `:options` never overrides them, at mount or later. Runtime-updatable per key via `setOption`, and only for keys whose value actually changed — plain arrays and objects compare by content, so an inline literal re-created on every parent render (an inline `eventSources` list, say) does not refetch. Functions compare by identity. A removed key keeps its last applied value until remount; use `getApi()` for full imperative control. The `plugins` key is the one exception that **merges** with the baked-in defaults instead of overriding them, making the wrapper consumer-extensible. A FullCalendar 7 theme plugin (`fullcalendar/themes/<name>`) in `plugins` replaces the default classic theme; import that theme's CSS yourself. `plugins` applies at mount only (a later change is ignored), so remount the calendar to switch themes (README: Themes and dark mode). A theme registered globally through its `global.js` script bypasses this detection, and classic is then registered as well.
   */
  options?: Record<string, any>;
  onEventClick?: (payload: FullCalendarEventClick) => void;
  onDateClick?: (payload: FullCalendarDateClick) => void;
  onEventDrop?: (payload: FullCalendarEventDrop) => void;
  onSelect?: (payload: FullCalendarSelection) => void;
  onEventResize?: (payload: FullCalendarEventResize) => void;
  onDatesSet?: (payload: FullCalendarDatesSet) => void;
  onEventMouseEnter?: (payload: FullCalendarEventPointer) => void;
  onEventMouseLeave?: (payload: FullCalendarEventPointer) => void;
  onUnselect?: (payload: FullCalendarUnselect) => void;
  onLoading?: (payload: FullCalendarLoading) => void;
  onEventsSet?: (payload: FullCalendarEventsSet) => void;
  eventSlot?: (ctx: EventSlotCtx) => JSX.Element;
  dayCellTopSlot?: (ctx: DayCellTopSlotCtx) => JSX.Element;
  dayHeaderSlot?: (ctx: DayHeaderSlotCtx) => JSX.Element;
  slotHeaderSlot?: (ctx: SlotHeaderSlotCtx) => JSX.Element;
  inlineWeekNumberSlot?: (ctx: InlineWeekNumberSlotCtx) => JSX.Element;
  weekNumberHeaderSlot?: (ctx: WeekNumberHeaderSlotCtx) => JSX.Element;
  nowIndicatorHeaderSlot?: (ctx: NowIndicatorHeaderSlotCtx) => JSX.Element;
  nowIndicatorLineSlot?: (ctx: NowIndicatorLineSlotCtx) => JSX.Element;
  moreLinkSlot?: (ctx: MoreLinkSlotCtx) => JSX.Element;
  allDayHeaderSlot?: (ctx: AllDayHeaderSlotCtx) => JSX.Element;
  noEventsContentSlot?: (ctx: NoEventsContentSlotCtx) => JSX.Element;
  slots?: Record<string, (ctx: any) => JSX.Element>;
  ref?: (h: FullCalendarHandle) => void;
}

export interface FullCalendarHandle {
  getApi: () => Calendar | null;
  changeView: (viewType: string, dateOrRange?: DateRangeInput | DateInput) => void;
  addEvent: (event: EventInput, source?: EventSourceApi | string | boolean) => EventApi | null | undefined;
  removeEvent: (id: string) => void;
  today: () => void;
  prev: () => void;
  next: () => void;
  gotoDate: (date: DateInput) => void;
  getDate: () => Date | null;
  getEvents: () => EventApi[];
  scrollToTime: (time: DurationInput) => void;
  updateSize: () => void;
  prevYear: () => void;
  nextYear: () => void;
  selectRange: (dateOrSpan: DateInput | DateSpanInput, end?: DateInput) => void;
  clearSelection: () => void;
}

export default function FullCalendar(_props: FullCalendarProps): JSX.Element {
  const _merged = mergeProps({ events: (() => [])() as any[], weekends: true, editable: true, selectable: true, height: 480, defaultColor: '#3b82f6', locale: 'en', firstDay: null, slotDuration: '00:30:00', nowIndicator: false, headerToolbar: (() => ({
  left: 'prev,next today',
  center: 'title',
  right: 'dayGridMonth,timeGridWeek,timeGridDay'
}))() as Record<string, any>, options: (() => ({}))() as Record<string, any> }, _props);
  const [local, attrs] = splitProps(_merged, ['events', 'view', 'weekends', 'editable', 'selectable', 'height', 'defaultColor', 'locale', 'firstDay', 'slotDuration', 'nowIndicator', 'headerToolbar', 'options', 'ref', 'onEventClick', 'onDateClick', 'onEventDrop', 'onSelect', 'onEventResize', 'onDatesSet', 'onEventMouseEnter', 'onEventMouseLeave', 'onUnselect', 'onLoading', 'onEventsSet', 'eventSlot', 'dayCellTopSlot', 'dayHeaderSlot', 'slotHeaderSlot', 'inlineWeekNumberSlot', 'weekNumberHeaderSlot', 'nowIndicatorHeaderSlot', 'nowIndicatorLineSlot', 'moreLinkSlot', 'allDayHeaderSlot', 'noEventsContentSlot', 'slots']);
  onMount(() => { local.ref?.({ getApi, changeView, addEvent, removeEvent, today, prev, next, gotoDate, getDate, getEvents, scrollToTime, updateSize, prevYear, nextYear, selectRange, clearSelection }); });

  const [view, setView] = createControllableSignal<string>(_props as unknown as Record<string, unknown>, 'view', 'dayGridMonth');
  // Portal context: render slot content under the wrapper's Owner so it inherits every context above.
  const __roziePortalOwner = getOwner();
  const __rozieRenderPortal = (fn: () => import('solid-js').JSX.Element, container: HTMLElement): (() => void) =>
    runWithOwner(__roziePortalOwner, () => render(fn, container)) as () => void;
  const portalDisposers = new Set<() => void>();
  const portals = {
    event: (container: HTMLElement, scope: { arg: EventDisplayInfo }): (() => void) => {
      const slot = _props.eventSlot ?? _props.slots?.['event'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-event', '5589629a');
      const dispose = __rozieRenderPortal(() => slot(scope), container);
      portalDisposers.add(dispose);
      return () => {
        portalDisposers.delete(dispose);
        dispose();
      };
    },
    dayCellTop: (container: HTMLElement, scope: { arg: DayCellInfo }): (() => void) => {
      const slot = _props.dayCellTopSlot ?? _props.slots?.['dayCellTop'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-dayCellTop', '5589629a');
      const dispose = __rozieRenderPortal(() => slot(scope), container);
      portalDisposers.add(dispose);
      return () => {
        portalDisposers.delete(dispose);
        dispose();
      };
    },
    dayHeader: (container: HTMLElement, scope: { arg: DayHeaderInfo }): (() => void) => {
      const slot = _props.dayHeaderSlot ?? _props.slots?.['dayHeader'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-dayHeader', '5589629a');
      const dispose = __rozieRenderPortal(() => slot(scope), container);
      portalDisposers.add(dispose);
      return () => {
        portalDisposers.delete(dispose);
        dispose();
      };
    },
    slotHeader: (container: HTMLElement, scope: { arg: SlotHeaderInfo }): (() => void) => {
      const slot = _props.slotHeaderSlot ?? _props.slots?.['slotHeader'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-slotHeader', '5589629a');
      const dispose = __rozieRenderPortal(() => slot(scope), container);
      portalDisposers.add(dispose);
      return () => {
        portalDisposers.delete(dispose);
        dispose();
      };
    },
    inlineWeekNumber: (container: HTMLElement, scope: { arg: InlineWeekNumberInfo }): (() => void) => {
      const slot = _props.inlineWeekNumberSlot ?? _props.slots?.['inlineWeekNumber'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-inlineWeekNumber', '5589629a');
      const dispose = __rozieRenderPortal(() => slot(scope), container);
      portalDisposers.add(dispose);
      return () => {
        portalDisposers.delete(dispose);
        dispose();
      };
    },
    weekNumberHeader: (container: HTMLElement, scope: { arg: WeekNumberHeaderInfo }): (() => void) => {
      const slot = _props.weekNumberHeaderSlot ?? _props.slots?.['weekNumberHeader'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-weekNumberHeader', '5589629a');
      const dispose = __rozieRenderPortal(() => slot(scope), container);
      portalDisposers.add(dispose);
      return () => {
        portalDisposers.delete(dispose);
        dispose();
      };
    },
    nowIndicatorHeader: (container: HTMLElement, scope: { arg: NowIndicatorHeaderInfo }): (() => void) => {
      const slot = _props.nowIndicatorHeaderSlot ?? _props.slots?.['nowIndicatorHeader'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-nowIndicatorHeader', '5589629a');
      const dispose = __rozieRenderPortal(() => slot(scope), container);
      portalDisposers.add(dispose);
      return () => {
        portalDisposers.delete(dispose);
        dispose();
      };
    },
    nowIndicatorLine: (container: HTMLElement, scope: { arg: NowIndicatorLineInfo }): (() => void) => {
      const slot = _props.nowIndicatorLineSlot ?? _props.slots?.['nowIndicatorLine'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-nowIndicatorLine', '5589629a');
      const dispose = __rozieRenderPortal(() => slot(scope), container);
      portalDisposers.add(dispose);
      return () => {
        portalDisposers.delete(dispose);
        dispose();
      };
    },
    moreLink: (container: HTMLElement, scope: { arg: MoreLinkInfo }): (() => void) => {
      const slot = _props.moreLinkSlot ?? _props.slots?.['moreLink'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-moreLink', '5589629a');
      const dispose = __rozieRenderPortal(() => slot(scope), container);
      portalDisposers.add(dispose);
      return () => {
        portalDisposers.delete(dispose);
        dispose();
      };
    },
    allDayHeader: (container: HTMLElement, scope: { arg: AllDayHeaderInfo }): (() => void) => {
      const slot = _props.allDayHeaderSlot ?? _props.slots?.['allDayHeader'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-allDayHeader', '5589629a');
      const dispose = __rozieRenderPortal(() => slot(scope), container);
      portalDisposers.add(dispose);
      return () => {
        portalDisposers.delete(dispose);
        dispose();
      };
    },
    noEventsContent: (container: HTMLElement, scope: { arg: NoEventsInfo }): (() => void) => {
      const slot = _props.noEventsContentSlot ?? _props.slots?.['noEventsContent'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-noEventsContent', '5589629a');
      const dispose = __rozieRenderPortal(() => slot(scope), container);
      portalDisposers.add(dispose);
      return () => {
        portalDisposers.delete(dispose);
        dispose();
      };
    },
  };
  onCleanup(() => {
    for (const dispose of portalDisposers) {
      try {
        dispose();
      } catch (err) {
        console.error(err);
      }
    }
    portalDisposers.clear();
  });
  createEffect(on(() => (() => local.events)(), (v) => untrack(() => ((v: any) => {
    if (!instance) return;
    eventsSource?.remove();
    eventsSource = instance.addEventSource((v ?? []).map(normalizeEvent));
  })(v)), { defer: true }));
  createEffect(on(() => (() => view())(), (v) => untrack(() => ((v: any) => {
    if (!instance || !v) return;
    if (v === instance.view.type) return;
    suppressViewSync = true;
    instance.changeView(v);
  })(v)), { defer: true }));
  createEffect(on(() => (() => local.weekends)(), (v) => untrack(() => ((v: any) => instance?.setOption('weekends', v))(v)), { defer: true }));
  createEffect(on(() => (() => local.editable)(), (v) => untrack(() => ((v: any) => instance?.setOption('editable', v))(v)), { defer: true }));
  createEffect(on(() => (() => local.selectable)(), (v) => untrack(() => ((v: any) => instance?.setOption('selectable', v))(v)), { defer: true }));
  createEffect(on(() => (() => local.height)(), (v) => untrack(() => ((v: any) => instance?.setOption('height', normalizeHeight(v)))(v)), { defer: true }));
  createEffect(on(() => (() => local.locale)(), (v) => untrack(() => ((v: any) => instance?.setOption('locale', v))(v)), { defer: true }));
  createEffect(on(() => (() => local.firstDay)(), (v) => untrack(() => ((v: any) => {
    if (!instance || typeof v !== 'number') return;
    curatedKeys.add('firstDay');
    instance.setOption('firstDay', v);
  })(v)), { defer: true }));
  createEffect(on(() => (() => local.slotDuration)(), (v) => untrack(() => ((v: any) => instance?.setOption('slotDuration', v))(v)), { defer: true }));
  createEffect(on(() => (() => local.nowIndicator)(), (v) => untrack(() => ((v: any) => instance?.setOption('nowIndicator', v))(v)), { defer: true }));
  createEffect(on(() => (() => local.headerToolbar)(), (v) => untrack(() => ((v: any) => instance?.setOption('headerToolbar', v))(v)), { defer: true }));
  createEffect(on(() => (() => local.options)(), (v) => untrack(() => ((v: any) => {
    if (!instance || !v) return;
    for (const k in v) {
      if (curatedKeys.has(k)) continue;
      if (sameOptionValue(appliedOptions.get(k), v[k])) continue;
      appliedOptions.set(k, v[k]);
      instance.setOption(k, v[k]);
    }
  })(v)), { defer: true }));
  onMount(() => {
    const _cleanup = (() => {
    // The curated config — every key the wrapper owns. The `:options`
    // passthrough below fills only the gaps (curated keys always win).
    //
    // EXCEPTION — `plugins` is the one curated key that AUGMENTS rather than
    // overrides: instead of clobbering a consumer-supplied `:options.plugins`,
    // it MERGES the always-on baked-in defaults (dayGrid + timeGrid +
    // interaction + the classic theme) with any consumer-added plugins (see
    // mergePlugins: a consumer theme plugin replaces classic). This makes the
    // wrapper consumer-extensible (opt-in) — a consumer can engage list/rrule/
    // premium/a theme via `:options="{ plugins: [listPlugin] }"` with NO bundle
    // cost and NO per-plugin wrapper code. FullCalendar 7 dedupes plugins by
    // `name` and keeps the first one, so a consumer re-passing a default is
    // harmless (the baked-in copy wins).
    // A null-let (typeNeutralize → `any` in every leaf): keys are added below
    // (`firstDay`, the filled *Content slots), which a strict object-literal type
    // would reject (TS2339).
    let curated: any = null;
    curated = {
      plugins: mergePlugins(local.options?.plugins),
      initialView: view(),
      weekends: local.weekends,
      editable: local.editable,
      selectable: local.selectable,
      height: normalizeHeight(local.height),
      locale: local.locale,
      slotDuration: local.slotDuration,
      nowIndicator: local.nowIndicator,
      // D-02: a consumer-passed headerToolbar fully REPLACES the built-in
      // toolbar; the built-in default lives in the `headerToolbar` prop default.
      headerToolbar: local.headerToolbar,
      eventClick: (info: any) => {
        _props.onEventClick?.({
          event: eventRef(info.event),
          jsEvent: info.jsEvent,
          el: info.el
        });
      },
      dateClick: (info: any) => {
        _props.onDateClick?.({
          date: info.date,
          dateStr: info.dateStr,
          allDay: info.allDay,
          dayEl: info.dayEl,
          jsEvent: info.jsEvent
        });
      },
      eventDrop: (info: any) => {
        _props.onEventDrop?.({
          event: eventRef(info.event),
          oldEvent: eventRef(info.oldEvent),
          delta: info.delta,
          revert: info.revert
        });
      },
      select: (info: any) => {
        _props.onSelect?.({
          start: info.start,
          end: info.end,
          startStr: info.startStr,
          endStr: info.endStr,
          allDay: info.allDay
        });
      },
      eventResize: (info: any) => {
        _props.onEventResize?.({
          event: eventRef(info.event),
          oldEvent: eventRef(info.oldEvent),
          startDelta: info.startDelta,
          endDelta: info.endDelta,
          revert: info.revert
        });
      },
      datesSet: (info: any) => {
        _props.onDatesSet?.({
          start: info.start,
          end: info.end,
          view: info.view.type
        });
      },
      eventMouseEnter: (info: any) => {
        _props.onEventMouseEnter?.({
          event: eventRef(info.event),
          jsEvent: info.jsEvent,
          el: info.el
        });
      },
      eventMouseLeave: (info: any) => {
        _props.onEventMouseLeave?.({
          event: eventRef(info.event),
          jsEvent: info.jsEvent,
          el: info.el
        });
      },
      unselect: (info: any) => {
        _props.onUnselect?.({
          jsEvent: info.jsEvent
        });
      },
      loading: (isLoading: any) => {
        // FullCalendar's `loading` callback receives a bare boolean (not an info
        // object) — normalize to the structured `{ isLoading }` payload shape.
        _props.onLoading?.({
          isLoading
        });
      },
      eventsSet: (events: any) => {
        // `eventsSet` receives the array of current EventApi objects — map each to
        // the normalized floor shape for persistence/sync consumers.
        _props.onEventsSet?.({
          events: events.map(eventRef)
        });
      },
      viewDidMount: (info: any) => {
        // viewDidMount fires both on initial mount AND on changeView calls.
        // Same round-trip guard pattern as Flatpickr / LeafletMap.
        if (suppressViewSync) {
          suppressViewSync = false;
          return;
        }
        if (info.view.type !== view()) setView(info.view.type);
      },
      eventDidMount: (info: any) => {
        // Every event is focusable (the wrapper always handles eventClick), so an
        // untitled one needs an accessible name. A consumer's own
        // `options.eventDidMount` still runs, read live so updates apply.
        if (!info.event.title && info.el && !info.el.hasAttribute('aria-label')) {
          info.el.setAttribute('aria-label', info.timeText ? `Untitled event, ${info.timeText}` : 'Untitled event');
        }
        const own = local.options?.eventDidMount;
        if (typeof own === 'function') own(info);
      }
    };
    // Unset (null) keeps the locale's own first day. Never pass the key empty:
    // FullCalendar's Number refiner would turn `undefined` into NaN.
    if (typeof local.firstDay === 'number') curated.firstDay = local.firstDay;

    // The *WillUnmount hook paired with a filled slot: run the consumer's own
    // `options.<hook>` first, so it still sees the cell's slot content intact,
    // then dispose the cell's fills (in `finally`, so a throwing consumer hook
    // cannot leak them). Defined inside $onMount so the consumer hook is read
    // live, like eventDidMount above.
    const unmountHook = (slot: any, hook: any) => (info: any) => {
      try {
        const own = local.options?.[hook];
        if (typeof own === 'function') own(info);
      } finally {
        disposePortalsWithin(info.el, slot);
      }
    };

    // Portal-slot primitive (Spike 003) — when a consumer supplies an `event`
    // slot, route every cell render through it. The portal helper mounts the
    // consumer's framework-native fragment (React JSX, Vue VNodes, Svelte
    // Snippet, etc.) into a DOM container that FullCalendar owns. FullCalendar
    // never disposes it, so `mountPortal` records it and the paired *WillUnmount
    // hook (plus the detached-node sweep) disposes it when the cell goes away.
    // `:options` cannot override a filled slot's unmount hook, but the consumer's
    // own `options.<hook>` still runs, before the dispose. Consumers that don't
    // fill the slot get FullCalendar's default rendering (title text) — guarded
    // by `$slots.event`.
    if ((_props.eventSlot ?? _props.slots?.["event"])) {
      curated.eventContent = (arg: any) => mountPortal('event', (node: any) => portals.event(node, {
        arg
      }));
      curated.eventWillUnmount = unmountHook('event', 'eventWillUnmount');
    }
    // The 10 remaining portal slots, wired identically to `event`. Each slot is
    // named for its FullCalendar 7 content hook (`<slot>Content`) and torn down
    // by that hook's paired `<slot>WillUnmount`. Each is guarded by its own slot
    // so unfilled slots keep FullCalendar's default rendering (or an
    // `options.*Content` passthrough). Two v7 specifics:
    //   - dayCellTop has no unmount hook of its own. It renders inside the day
    //     cell, and dayCellWillUnmount (the cell's hook) disposes it.
    //   - v6's weekNumber and nowIndicator hooks split in v7 into a header and an
    //     inline/line variant, so each becomes two slots. v6's slotLaneContent has
    //     no v7 counterpart and is gone.
    // noEventsContent keeps its name; the rest follow v7's hook names minus
    // `Content`. The slot names `nowIndicatorHeader` / `nowIndicatorLine` do not
    // clash with the boolean `nowIndicator` PROP: a slot name that equals a
    // declared prop name is a hard compile error (ROZ127
    // SLOT_PROP_NAME_COLLISION), because Svelte 5 unifies snippets and props
    // into one `$props` namespace.
    if ((_props.dayCellTopSlot ?? _props.slots?.["dayCellTop"])) {
      curated.dayCellTopContent = (arg: any) => mountPortal('dayCellTop', (node: any) => portals.dayCellTop(node, {
        arg
      }));
      curated.dayCellWillUnmount = unmountHook('dayCellTop', 'dayCellWillUnmount');
    }
    if ((_props.dayHeaderSlot ?? _props.slots?.["dayHeader"])) {
      curated.dayHeaderContent = (arg: any) => mountPortal('dayHeader', (node: any) => portals.dayHeader(node, {
        arg
      }));
      curated.dayHeaderWillUnmount = unmountHook('dayHeader', 'dayHeaderWillUnmount');
    }
    if ((_props.slotHeaderSlot ?? _props.slots?.["slotHeader"])) {
      curated.slotHeaderContent = (arg: any) => mountPortal('slotHeader', (node: any) => portals.slotHeader(node, {
        arg
      }));
      curated.slotHeaderWillUnmount = unmountHook('slotHeader', 'slotHeaderWillUnmount');
    }
    if ((_props.inlineWeekNumberSlot ?? _props.slots?.["inlineWeekNumber"])) {
      curated.inlineWeekNumberContent = (arg: any) => mountPortal('inlineWeekNumber', (node: any) => portals.inlineWeekNumber(node, {
        arg
      }));
      curated.inlineWeekNumberWillUnmount = unmountHook('inlineWeekNumber', 'inlineWeekNumberWillUnmount');
    }
    if ((_props.weekNumberHeaderSlot ?? _props.slots?.["weekNumberHeader"])) {
      curated.weekNumberHeaderContent = (arg: any) => mountPortal('weekNumberHeader', (node: any) => portals.weekNumberHeader(node, {
        arg
      }));
      curated.weekNumberHeaderWillUnmount = unmountHook('weekNumberHeader', 'weekNumberHeaderWillUnmount');
    }
    if ((_props.nowIndicatorHeaderSlot ?? _props.slots?.["nowIndicatorHeader"])) {
      curated.nowIndicatorHeaderContent = (arg: any) => mountPortal('nowIndicatorHeader', (node: any) => portals.nowIndicatorHeader(node, {
        arg
      }));
      curated.nowIndicatorHeaderWillUnmount = unmountHook('nowIndicatorHeader', 'nowIndicatorHeaderWillUnmount');
    }
    if ((_props.nowIndicatorLineSlot ?? _props.slots?.["nowIndicatorLine"])) {
      curated.nowIndicatorLineContent = (arg: any) => mountPortal('nowIndicatorLine', (node: any) => portals.nowIndicatorLine(node, {
        arg
      }));
      curated.nowIndicatorLineWillUnmount = unmountHook('nowIndicatorLine', 'nowIndicatorLineWillUnmount');
    }
    if ((_props.moreLinkSlot ?? _props.slots?.["moreLink"])) {
      curated.moreLinkContent = (arg: any) => mountPortal('moreLink', (node: any) => portals.moreLink(node, {
        arg
      }));
      curated.moreLinkWillUnmount = unmountHook('moreLink', 'moreLinkWillUnmount');
    }
    if ((_props.allDayHeaderSlot ?? _props.slots?.["allDayHeader"])) {
      curated.allDayHeaderContent = (arg: any) => mountPortal('allDayHeader', (node: any) => portals.allDayHeader(node, {
        arg
      }));
      curated.allDayHeaderWillUnmount = unmountHook('allDayHeader', 'allDayHeaderWillUnmount');
    }
    // noEventsContent — the list-view "no events to display" hook. Wired like
    // the other slots, but INERT unless the consumer (a) adds the list plugin
    // (`fullcalendar/list`) via the merged :options.plugins AND (b) shows a list
    // view (listWeek/listDay/listMonth) with ZERO events. With the bundled-only
    // plugin set there is no list view, so this hook never fires — by design,
    // documented, zero bundle cost.
    if ((_props.noEventsContentSlot ?? _props.slots?.["noEventsContent"])) {
      curated.noEventsContent = (arg: any) => mountPortal('noEventsContent', (node: any) => portals.noEventsContent(node, {
        arg
      }));
      curated.noEventsWillUnmount = unmountHook('noEventsContent', 'noEventsWillUnmount');
    }

    // `events` is curated too: the prop owns its own event source (below), so an
    // `options.events` is ignored, exactly as before.
    curatedKeys = new Set([...Object.keys(curated), 'events']);
    const passthrough = Object.fromEntries(Object.entries(local.options ?? {}).filter(([k]: any) => !curatedKeys.has(k)));
    appliedOptions = new Map(Object.entries(passthrough));
    instance = new Calendar(__rozieRootRef!, {
      ...passthrough,
      ...curated
    });
    eventsSource = instance.addEventSource(local.events.map(normalizeEvent));
    instance.render();
    // destroy() first: it fires the cells' *WillUnmount hooks, and a consumer's
    // own `options.<hook>WillUnmount` must still see intact slot content. Then
    // dispose whatever is left (disposePortal reports a throwing fill, so this
    // cannot throw).
  })() as unknown;
    if (typeof _cleanup === 'function') onCleanup(_cleanup as () => void);
    onCleanup(() => {
    try {
      instance?.destroy();
    } finally {
      disposeAllPortals();
      instance = null;
      eventsSource = null;
    }
  });
  });
  let __rozieRootRef: HTMLElement | null = null;

  let instance: any = null;
  let suppressViewSync = false;
  // The event source the `events` prop owns. Reconciling replaces only this
  // source, so events from `options.eventSources` or the `addEvent` verb survive.
  let eventsSource: any = null;
  // Keys the wrapper itself sets (curated props, wrapped callbacks, filled
  // *Content slots). `:options` never overrides them, at mount or at runtime.
  let curatedKeys = new Set();
  // The `:options` values last handed to FullCalendar, per key, so the runtime
  // reconcile only calls setOption for keys whose value actually changed.
  let appliedOptions = new Map();
  // Every portal slot fill the wrapper has mounted and not yet disposed, keyed by
  // the engine-owned container node. FullCalendar ignores a `dispose` returned
  // from a *Content hook, so the wrapper disposes these itself (see below).
  let livePortals = new Map();
  let sweepQueued = false;
  const PLUGINS = [dayGridPlugin, timeGridPlugin, interactionPlugin];

  // The plugin list for `new Calendar`: the baked-in views + interaction, the
  // default classic theme, then the consumer's `:options.plugins`. A consumer
  // theme plugin (v7 names them `theme-<name>`: theme-monarch, theme-forma, …)
  // replaces classic, so two themes never stamp classes on the same calendar.
  function mergePlugins(consumer: any) {
    const extra = Array.isArray(consumer) ? consumer : [];
    const hasTheme = extra.some((p: any) => typeof p?.name === 'string' && p.name.startsWith('theme-'));
    return [...PLUGINS, ...(hasTheme ? [] : [classicTheme]), ...extra];
  }

  // Mirrors the `height` prop default.
  const DEFAULT_HEIGHT = 480;

  // A purely numeric string height ('600') means pixels. Needed because a static
  // Vue/Angular/Lit attribute arrives as a string, and Lit's String converter (see
  // the height prop) would otherwise regress `height="600"`, which the old Number
  // converter turned into 600. Any other CSS height ('auto', '100%', '32rem')
  // passes through. An empty string, null/undefined, or a non-positive number
  // falls back to the default so every target sizes the calendar the same way.
  function normalizeHeight(h: any) {
    let v = h;
    if (typeof v === 'string') {
      const t = v.trim();
      if (t === '') return DEFAULT_HEIGHT;
      if (/^\d+(\.\d+)?$/.test(t)) v = Number(t);else return t;
    }
    if (typeof v !== 'number' || !(v > 0)) return DEFAULT_HEIGHT;
    return v;
  }
  function normalizeEvent(e: any) {
    // Object spread — common reconcile shape: pass user props through, normalize
    // the title to a string WITHOUT inventing text (internal ids must never
    // render), and honor the wrapper's defaultColor only when the event omits one.
    return {
      ...e,
      title: e.title || '',
      color: e.color || local.defaultColor
    };
  }

  // The normalized event ref every payload carries. `extendedProps` is passed by
  // reference (FullCalendar's own frozen object), never copied.
  function eventRef(e: any) {
    return {
      id: e.id,
      title: e.title,
      start: e.start,
      end: e.end,
      allDay: e.allDay,
      url: e.url,
      extendedProps: e.extendedProps
    };
  }

  // Structural equality for plain option values (arrays and plain objects by
  // content, everything else — functions included — by identity). Lets an inline
  // `:options` literal re-created on every parent render stay a no-op.
  function sameOptionValue(a: any, b: any) {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!sameOptionValue(a[i], b[i])) return false;
      return true;
    }
    const isPlain = (o: any) => o !== null && typeof o === 'object' && (Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null);
    if (isPlain(a) && isPlain(b)) {
      const ka = Object.keys(a);
      if (ka.length !== Object.keys(b).length) return false;
      for (const k of ka as any) if (!(k in b) || !sameOptionValue(a[k], b[k])) return false;
      return true;
    }
    return false;
  }

  // Portal-slot lifecycle. FullCalendar (v6 and v7) drops the `dispose` a
  // *Content hook returns, so a filled slot's framework tree would outlive its
  // cell. Two paths end a fill:
  //   1. The cell unmounts: the slot's paired *WillUnmount hook disposes that
  //      slot's fills inside `info.el`. Only that slot's: a day cell's hook must
  //      not dispose the event fills nested in the cell, whose own
  //      eventWillUnmount (and the consumer's `options.eventWillUnmount`) runs
  //      after it and must still see them.
  //   2. The cell stays but its content re-renders (a changed title, a re-render
  //      with a fresh EventApi): FullCalendar detaches the old container node and
  //      appends a new one without any unmount hook. A sweep queued behind each
  //      mount runs once the engine's synchronous render has committed, and
  //      disposes every container FullCalendar has detached from its cell
  //      (`parentNode === null`). A fresh container is already appended by then.
  // Each entry is forgotten before its dispose runs, so no path disposes twice.
  // A fill whose teardown throws is reported, not rethrown: the throw would
  // otherwise escape into FullCalendar's own unmount (breaking navigation) or
  // abort the loop that disposes the other fills.
  function disposePortal(node: any) {
    const entry = livePortals.get(node);
    if (!entry) return;
    livePortals.delete(node);
    try {
      entry.dispose();
    } catch (err: any) {
      console.error(err);
    }
  }
  function sweepDetachedPortals() {
    sweepQueued = false;
    for (const node of [...livePortals.keys()] as any) {
      if (!node.parentNode) disposePortal(node);
    }
  }

  // `render` is the slot's own static `$portals.<name>` call: the emitter lowers
  // only static member access on `$portals`, so the slot is not passed by name
  // there. `slot` only tags the entry for disposePortalsWithin.
  function mountPortal(slot: any, render: any) {
    const node = document.createElement('div');
    livePortals.set(node, {
      slot,
      dispose: render(node)
    });
    if (!sweepQueued) {
      sweepQueued = true;
      queueMicrotask(sweepDetachedPortals);
    }
    return {
      domNodes: [node]
    };
  }
  function disposePortalsWithin(el: any, slot: any) {
    if (!el) return;
    for (const [node, entry] of [...livePortals] as any) {
      if (entry.slot === slot && el.contains(node)) disposePortal(node);
    }
  }
  function disposeAllPortals() {
    for (const node of [...livePortals.keys()] as any) disposePortal(node);
  }
  // Imperative handle (Phase 21 $expose). The 16 calendar verbs a consumer can't
  // drive through props alone — exposed uniformly to all 6 targets
  // (Vue defineExpose / React useImperativeHandle / Svelte instance export /
  // Angular+Lit public method / Solid callback ref). Each delegates to the
  // underlying Calendar instance, which is null before $onMount and again after
  // unmount (destroyed and cleared) — callers handle the null.
  //
  // Collision discipline (the load-bearing flatpickr lesson): no exposed name may
  // collide with an emitted event (eventClick/dateClick/eventDrop/eventResize/
  // datesSet/eventMouseEnter/eventMouseLeave/eventsSet/loading/select/unselect) or
  // a declared prop. This is why the selection verbs are NAMED `selectRange`
  // (CalendarApi.select) and `clearSelection` (CalendarApi.unselect) — bare
  // `select`/`unselect` collide with the same-named emits (ROZ121), and `select`
  // is also Lit-risky. getApi returns the raw Calendar instance (NOT guard-nulled).
  //
  // Read-back gap closed: getDate (current anchor — the `view` model only carries
  // the view TYPE, datesSet only the visible RANGE) and getEvents (synchronous
  // event read — eventsSet is push-only). scrollToTime covers timeGrid scroll;
  // prevYear/nextYear mirror prev/next.
  function getApi() {
    return instance;
  }
  function changeView(...a: any[]) {
    return instance?.changeView(...a);
  }
  // Normalized like the `events` prop (title, defaultColor).
  function addEvent(event: any, source: any) {
    return instance?.addEvent(normalizeEvent(event), source);
  }
  function removeEvent(id: any) {
    instance?.getEventById(id)?.remove();
  }
  function today() {
    instance?.today();
  }
  function prev() {
    instance?.prev();
  }
  function next() {
    instance?.next();
  }
  function gotoDate(...a: any[]) {
    instance?.gotoDate(...a);
  }
  function getDate() {
    return instance ? instance.getDate() : null;
  }
  function getEvents() {
    return instance ? instance.getEvents() : [];
  }
  function scrollToTime(...a: any[]) {
    instance?.scrollToTime(...a);
  }
  /**
   * @deprecated No-op since FullCalendar 7, which resizes itself; will be removed.
   * FullCalendar 7 dropped `Calendar.updateSize` (it observes its own container),
   * so the verb is kept only so existing callers do not throw.
   */
  function updateSize() {}
  function prevYear() {
    instance?.prevYear();
  }
  function nextYear() {
    instance?.nextYear();
  }
  function selectRange(...a: any[]) {
    instance?.select(...a);
  }
  function clearSelection() {
    instance?.unselect();
  }

  return (
    <>
    <div class={"rozie-fullcalendar"} ref={(el) => { __rozieRootRef = el as HTMLElement; }} data-rozie-s-5589629a="" />












    </>
  );
}
