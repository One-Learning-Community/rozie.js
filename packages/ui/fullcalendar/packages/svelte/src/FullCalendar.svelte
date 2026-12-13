<script module lang="ts">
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
</script>
<script lang="ts">
import type { Snippet } from 'svelte';
import { getAllContexts, mount, unmount } from 'svelte';
import PortalHost from '@rozie/runtime-svelte/PortalHost.svelte';
import { onMount, untrack } from 'svelte';

interface Props {
  /**
   * The event objects rendered on the calendar. Each event is normalized: a missing `title` renders as an empty title (the wrapper never invents one from the event id; an untitled event gets an `aria-label` so it still has an accessible name), and a missing `color` inherits `defaultColor`. Runtime-updatable — changing the array replaces only the events this prop supplied; events from `options.eventSources` or added through the `addEvent` verb are kept.
   */
  events?: any[];
  /**
   * The two-way active view name (`'dayGridMonth'`, `'timeGridWeek'`, `'timeGridDay'`, …) — the sole `model: true` prop. The calendar's own toolbar writes the new view name back through the two-way path, and a consumer write switches the view via `changeView`.
   * @example
   * <FullCalendar bind:view events={events} />
   */
  view?: string;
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
  headerToolbar?: any;
  /**
   * Long-tail passthrough — an arbitrary bag of FullCalendar options/callbacks the curated surface does not special-case (`businessHours`, `dayMaxEvents`, `*DidMount` hooks, locale objects, …). Curated keys (the props above, `events`, every wrapped callback and filled `*Content` slot) always win: `:options` never overrides them, at mount or later. Runtime-updatable per key via `setOption`, and only for keys whose value actually changed — plain arrays and objects compare by content, so an inline literal re-created on every parent render (an inline `eventSources` list, say) does not refetch. Functions compare by identity. A removed key keeps its last applied value until remount; use `getApi()` for full imperative control. The `plugins` key is the one exception that **merges** with the baked-in defaults instead of overriding them, making the wrapper consumer-extensible. A FullCalendar 7 theme plugin (`fullcalendar/themes/<name>`) in `plugins` replaces the default classic theme; import that theme's CSS yourself. `plugins` applies at mount only (a later change is ignored), so remount the calendar to switch themes (README: Themes and dark mode). A theme registered globally through its `global.js` script bypasses this detection, and classic is then registered as well.
   */
  options?: any;
  event?: Snippet<[{ arg: EventDisplayInfo }]>;
  dayCellTop?: Snippet<[{ arg: DayCellInfo }]>;
  dayHeader?: Snippet<[{ arg: DayHeaderInfo }]>;
  slotHeader?: Snippet<[{ arg: SlotHeaderInfo }]>;
  inlineWeekNumber?: Snippet<[{ arg: InlineWeekNumberInfo }]>;
  weekNumberHeader?: Snippet<[{ arg: WeekNumberHeaderInfo }]>;
  nowIndicatorHeader?: Snippet<[{ arg: NowIndicatorHeaderInfo }]>;
  nowIndicatorLine?: Snippet<[{ arg: NowIndicatorLineInfo }]>;
  moreLink?: Snippet<[{ arg: MoreLinkInfo }]>;
  allDayHeader?: Snippet<[{ arg: AllDayHeaderInfo }]>;
  noEventsContent?: Snippet<[{ arg: NoEventsInfo }]>;
  snippets?: Record<string, any>;
  oneventclick?: (payload: FullCalendarEventClick) => void;
  ondateclick?: (payload: FullCalendarDateClick) => void;
  oneventdrop?: (payload: FullCalendarEventDrop) => void;
  onselect?: (payload: FullCalendarSelection) => void;
  oneventresize?: (payload: FullCalendarEventResize) => void;
  ondatesset?: (payload: FullCalendarDatesSet) => void;
  oneventmouseenter?: (payload: FullCalendarEventPointer) => void;
  oneventmouseleave?: (payload: FullCalendarEventPointer) => void;
  onunselect?: (payload: FullCalendarUnselect) => void;
  onloading?: (payload: FullCalendarLoading) => void;
  oneventsset?: (payload: FullCalendarEventsSet) => void;
}

let __defaultEvents = (() => [])();
let __defaultHeaderToolbar = (() => ({
  left: 'prev,next today',
  center: 'title',
  right: 'dayGridMonth,timeGridWeek,timeGridDay'
}))();
let __defaultOptions = (() => ({}))();

let {
  events = __defaultEvents,
  view = $bindable('dayGridMonth'),
  weekends = true,
  editable = true,
  selectable = true,
  height = 480,
  defaultColor = '#3b82f6',
  locale = 'en',
  firstDay = null,
  slotDuration = '00:30:00',
  nowIndicator = false,
  headerToolbar = __defaultHeaderToolbar,
  options = __defaultOptions,
  event: __eventProp,
  dayCellTop: __dayCellTopProp,
  dayHeader: __dayHeaderProp,
  slotHeader: __slotHeaderProp,
  inlineWeekNumber: __inlineWeekNumberProp,
  weekNumberHeader: __weekNumberHeaderProp,
  nowIndicatorHeader: __nowIndicatorHeaderProp,
  nowIndicatorLine: __nowIndicatorLineProp,
  moreLink: __moreLinkProp,
  allDayHeader: __allDayHeaderProp,
  noEventsContent: __noEventsContentProp,
  snippets,
  oneventclick,
  ondateclick,
  oneventdrop,
  onselect,
  oneventresize,
  ondatesset,
  oneventmouseenter,
  oneventmouseleave,
  onunselect,
  onloading,
  oneventsset
}: Props = $props();

const event = $derived(__eventProp ?? snippets?.event);
const dayCellTop = $derived(__dayCellTopProp ?? snippets?.dayCellTop);
const dayHeader = $derived(__dayHeaderProp ?? snippets?.dayHeader);
const slotHeader = $derived(__slotHeaderProp ?? snippets?.slotHeader);
const inlineWeekNumber = $derived(__inlineWeekNumberProp ?? snippets?.inlineWeekNumber);
const weekNumberHeader = $derived(__weekNumberHeaderProp ?? snippets?.weekNumberHeader);
const nowIndicatorHeader = $derived(__nowIndicatorHeaderProp ?? snippets?.nowIndicatorHeader);
const nowIndicatorLine = $derived(__nowIndicatorLineProp ?? snippets?.nowIndicatorLine);
const moreLink = $derived(__moreLinkProp ?? snippets?.moreLink);
const allDayHeader = $derived(__allDayHeaderProp ?? snippets?.allDayHeader);
const noEventsContent = $derived(__noEventsContentProp ?? snippets?.noEventsContent);

let __rozieRoot = $state<HTMLElement | undefined>(undefined);

// Portal context: every context visible to the wrapper, passed to each mount().
const __roziePortalContexts = getAllContexts();
const portalInstances = new Set<Record<string, unknown>>();
const portals = {
  event: (container: HTMLElement, scope: { arg: EventDisplayInfo }): (() => void) => {
    if (!event) return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-event', '5589629a');
    const inst = mount(PortalHost, {
      target: container,
      props: { snippet: event, scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return () => {
      unmount(inst);
      portalInstances.delete(inst as Record<string, unknown>);
    };
  },
  dayCellTop: (container: HTMLElement, scope: { arg: DayCellInfo }): (() => void) => {
    if (!dayCellTop) return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-dayCellTop', '5589629a');
    const inst = mount(PortalHost, {
      target: container,
      props: { snippet: dayCellTop, scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return () => {
      unmount(inst);
      portalInstances.delete(inst as Record<string, unknown>);
    };
  },
  dayHeader: (container: HTMLElement, scope: { arg: DayHeaderInfo }): (() => void) => {
    if (!dayHeader) return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-dayHeader', '5589629a');
    const inst = mount(PortalHost, {
      target: container,
      props: { snippet: dayHeader, scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return () => {
      unmount(inst);
      portalInstances.delete(inst as Record<string, unknown>);
    };
  },
  slotHeader: (container: HTMLElement, scope: { arg: SlotHeaderInfo }): (() => void) => {
    if (!slotHeader) return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-slotHeader', '5589629a');
    const inst = mount(PortalHost, {
      target: container,
      props: { snippet: slotHeader, scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return () => {
      unmount(inst);
      portalInstances.delete(inst as Record<string, unknown>);
    };
  },
  inlineWeekNumber: (container: HTMLElement, scope: { arg: InlineWeekNumberInfo }): (() => void) => {
    if (!inlineWeekNumber) return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-inlineWeekNumber', '5589629a');
    const inst = mount(PortalHost, {
      target: container,
      props: { snippet: inlineWeekNumber, scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return () => {
      unmount(inst);
      portalInstances.delete(inst as Record<string, unknown>);
    };
  },
  weekNumberHeader: (container: HTMLElement, scope: { arg: WeekNumberHeaderInfo }): (() => void) => {
    if (!weekNumberHeader) return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-weekNumberHeader', '5589629a');
    const inst = mount(PortalHost, {
      target: container,
      props: { snippet: weekNumberHeader, scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return () => {
      unmount(inst);
      portalInstances.delete(inst as Record<string, unknown>);
    };
  },
  nowIndicatorHeader: (container: HTMLElement, scope: { arg: NowIndicatorHeaderInfo }): (() => void) => {
    if (!nowIndicatorHeader) return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-nowIndicatorHeader', '5589629a');
    const inst = mount(PortalHost, {
      target: container,
      props: { snippet: nowIndicatorHeader, scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return () => {
      unmount(inst);
      portalInstances.delete(inst as Record<string, unknown>);
    };
  },
  nowIndicatorLine: (container: HTMLElement, scope: { arg: NowIndicatorLineInfo }): (() => void) => {
    if (!nowIndicatorLine) return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-nowIndicatorLine', '5589629a');
    const inst = mount(PortalHost, {
      target: container,
      props: { snippet: nowIndicatorLine, scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return () => {
      unmount(inst);
      portalInstances.delete(inst as Record<string, unknown>);
    };
  },
  moreLink: (container: HTMLElement, scope: { arg: MoreLinkInfo }): (() => void) => {
    if (!moreLink) return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-moreLink', '5589629a');
    const inst = mount(PortalHost, {
      target: container,
      props: { snippet: moreLink, scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return () => {
      unmount(inst);
      portalInstances.delete(inst as Record<string, unknown>);
    };
  },
  allDayHeader: (container: HTMLElement, scope: { arg: AllDayHeaderInfo }): (() => void) => {
    if (!allDayHeader) return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-allDayHeader', '5589629a');
    const inst = mount(PortalHost, {
      target: container,
      props: { snippet: allDayHeader, scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return () => {
      unmount(inst);
      portalInstances.delete(inst as Record<string, unknown>);
    };
  },
  noEventsContent: (container: HTMLElement, scope: { arg: NoEventsInfo }): (() => void) => {
    if (!noEventsContent) return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-noEventsContent', '5589629a');
    const inst = mount(PortalHost, {
      target: container,
      props: { snippet: noEventsContent, scope },
      context: __roziePortalContexts,
    });
    portalInstances.add(inst as Record<string, unknown>);
    return () => {
      unmount(inst);
      portalInstances.delete(inst as Record<string, unknown>);
    };
  },
};
$effect(() => () => {
  for (const inst of portalInstances) unmount(inst as Parameters<typeof unmount>[0]);
  portalInstances.clear();
});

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
const mergePlugins = (consumer: any) => {
  const extra = Array.isArray(consumer) ? consumer : [];
  const hasTheme = extra.some((p: any) => typeof p?.name === 'string' && p.name.startsWith('theme-'));
  return [...PLUGINS, ...(hasTheme ? [] : [classicTheme]), ...extra];
};
// Mirrors the `height` prop default.
const DEFAULT_HEIGHT = 480;
// A purely numeric string height ('600') means pixels. Needed because a static
// Vue/Angular/Lit attribute arrives as a string, and Lit's String converter (see
// the height prop) would otherwise regress `height="600"`, which the old Number
// converter turned into 600. Any other CSS height ('auto', '100%', '32rem')
// passes through. An empty string, null/undefined, or a non-positive number
// falls back to the default so every target sizes the calendar the same way.
const normalizeHeight = (h: any) => {
  let v = h;
  if (typeof v === 'string') {
    const t = v.trim();
    if (t === '') return DEFAULT_HEIGHT;
    if (/^\d+(\.\d+)?$/.test(t)) v = Number(t);else return t;
  }
  if (typeof v !== 'number' || !(v > 0)) return DEFAULT_HEIGHT;
  return v;
};
const normalizeEvent = (e: any) => {
  // Object spread — common reconcile shape: pass user props through, normalize
  // the title to a string WITHOUT inventing text (internal ids must never
  // render), and honor the wrapper's defaultColor only when the event omits one.
  return {
    ...e,
    title: e.title || '',
    color: e.color || defaultColor
  };
};
// The normalized event ref every payload carries. `extendedProps` is passed by
// reference (FullCalendar's own frozen object), never copied.
const eventRef = (e: any) => ({
  id: e.id,
  title: e.title,
  start: e.start,
  end: e.end,
  allDay: e.allDay,
  url: e.url,
  extendedProps: e.extendedProps
});
// Structural equality for plain option values (arrays and plain objects by
// content, everything else — functions included — by identity). Lets an inline
// `:options` literal re-created on every parent render stay a no-op.
const sameOptionValue = (a: any, b: any) => {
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
};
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
const disposePortal = (node: any) => {
  const entry = livePortals.get(node);
  if (!entry) return;
  livePortals.delete(node);
  try {
    entry.dispose();
  } catch (err: any) {
    console.error(err);
  }
};
const sweepDetachedPortals = () => {
  sweepQueued = false;
  for (const node of [...livePortals.keys()] as any) {
    if (!node.parentNode) disposePortal(node);
  }
};
// `render` is the slot's own static `$portals.<name>` call: the emitter lowers
// only static member access on `$portals`, so the slot is not passed by name
// there. `slot` only tags the entry for disposePortalsWithin.
const mountPortal = (slot: any, render: any) => {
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
};
const disposePortalsWithin = (el: any, slot: any) => {
  if (!el) return;
  for (const [node, entry] of [...livePortals] as any) {
    if (entry.slot === slot && el.contains(node)) disposePortal(node);
  }
};
const disposeAllPortals = () => {
  for (const node of [...livePortals.keys()] as any) disposePortal(node);
};
export function getApi(): Calendar | null;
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
export function getApi() {
  return instance;
}
export function changeView(viewType: string, dateOrRange?: DateRangeInput | DateInput): void;
export function changeView(...a: any[]) {
  return instance?.changeView(...a);
}
export function addEvent(event: EventInput, source?: EventSourceApi | string | boolean): EventApi | null | undefined;
// Normalized like the `events` prop (title, defaultColor).
export function addEvent(event: any, source: any) {
  return instance?.addEvent(normalizeEvent(event), source);
}
export function removeEvent(id: string): void;
export function removeEvent(id: any) {
  instance?.getEventById(id)?.remove();
}
export function today(): void;
export function today() {
  instance?.today();
}
export function prev(): void;
export function prev() {
  instance?.prev();
}
export function next(): void;
export function next() {
  instance?.next();
}
export function gotoDate(date: DateInput): void;
export function gotoDate(...a: any[]) {
  instance?.gotoDate(...a);
}
export function getDate(): Date | null;
export function getDate() {
  return instance ? instance.getDate() : null;
}
export function getEvents(): EventApi[];
export function getEvents() {
  return instance ? instance.getEvents() : [];
}
export function scrollToTime(time: DurationInput): void;
export function scrollToTime(...a: any[]) {
  instance?.scrollToTime(...a);
}
export function updateSize(): void;
/**
 * @deprecated No-op since FullCalendar 7, which resizes itself; will be removed.
 * FullCalendar 7 dropped `Calendar.updateSize` (it observes its own container),
 * so the verb is kept only so existing callers do not throw.
 */
export function updateSize() {}
export function prevYear(): void;
export function prevYear() {
  instance?.prevYear();
}
export function nextYear(): void;
export function nextYear() {
  instance?.nextYear();
}
export function selectRange(dateOrSpan: DateInput | DateSpanInput, end?: DateInput): void;
export function selectRange(...a: any[]) {
  instance?.select(...a);
}
export function clearSelection(): void;
export function clearSelection() {
  instance?.unselect();
}

let __rozieWatchInitial_0 = true;
$effect(() => { const __watchVal = (() => events)(); untrack(() => { if (__rozieWatchInitial_0) { __rozieWatchInitial_0 = false; return; } ((v: any) => {
  if (!instance) return;
  eventsSource?.remove();
  eventsSource = instance.addEventSource((v ?? []).map(normalizeEvent));
})(__watchVal); }); });
let __rozieWatchInitial_1 = true;
$effect(() => { const __watchVal = (() => view)(); untrack(() => { if (__rozieWatchInitial_1) { __rozieWatchInitial_1 = false; return; } ((v: any) => {
  if (!instance || !v) return;
  if (v === instance.view.type) return;
  suppressViewSync = true;
  instance.changeView(v);
})(__watchVal); }); });
let __rozieWatchInitial_2 = true;
$effect(() => { const __watchVal = (() => weekends)(); untrack(() => { if (__rozieWatchInitial_2) { __rozieWatchInitial_2 = false; return; } ((v: any) => instance?.setOption('weekends', v))(__watchVal); }); });
let __rozieWatchInitial_3 = true;
$effect(() => { const __watchVal = (() => editable)(); untrack(() => { if (__rozieWatchInitial_3) { __rozieWatchInitial_3 = false; return; } ((v: any) => instance?.setOption('editable', v))(__watchVal); }); });
let __rozieWatchInitial_4 = true;
$effect(() => { const __watchVal = (() => selectable)(); untrack(() => { if (__rozieWatchInitial_4) { __rozieWatchInitial_4 = false; return; } ((v: any) => instance?.setOption('selectable', v))(__watchVal); }); });
let __rozieWatchInitial_5 = true;
$effect(() => { const __watchVal = (() => height)(); untrack(() => { if (__rozieWatchInitial_5) { __rozieWatchInitial_5 = false; return; } ((v: any) => instance?.setOption('height', normalizeHeight(v)))(__watchVal); }); });
let __rozieWatchInitial_6 = true;
$effect(() => { const __watchVal = (() => locale)(); untrack(() => { if (__rozieWatchInitial_6) { __rozieWatchInitial_6 = false; return; } ((v: any) => instance?.setOption('locale', v))(__watchVal); }); });
let __rozieWatchInitial_7 = true;
$effect(() => { const __watchVal = (() => firstDay)(); untrack(() => { if (__rozieWatchInitial_7) { __rozieWatchInitial_7 = false; return; } ((v: any) => {
  if (!instance || typeof v !== 'number') return;
  curatedKeys.add('firstDay');
  instance.setOption('firstDay', v);
})(__watchVal); }); });
let __rozieWatchInitial_8 = true;
$effect(() => { const __watchVal = (() => slotDuration)(); untrack(() => { if (__rozieWatchInitial_8) { __rozieWatchInitial_8 = false; return; } ((v: any) => instance?.setOption('slotDuration', v))(__watchVal); }); });
let __rozieWatchInitial_9 = true;
$effect(() => { const __watchVal = (() => nowIndicator)(); untrack(() => { if (__rozieWatchInitial_9) { __rozieWatchInitial_9 = false; return; } ((v: any) => instance?.setOption('nowIndicator', v))(__watchVal); }); });
let __rozieWatchInitial_10 = true;
$effect(() => { const __watchVal = (() => headerToolbar)(); untrack(() => { if (__rozieWatchInitial_10) { __rozieWatchInitial_10 = false; return; } ((v: any) => instance?.setOption('headerToolbar', v))(__watchVal); }); });
let __rozieWatchInitial_11 = true;
$effect(() => { const __watchVal = (() => options)(); untrack(() => { if (__rozieWatchInitial_11) { __rozieWatchInitial_11 = false; return; } ((v: any) => {
  if (!instance || !v) return;
  for (const k in v) {
    if (curatedKeys.has(k)) continue;
    if (sameOptionValue(appliedOptions.get(k), v[k])) continue;
    appliedOptions.set(k, v[k]);
    instance.setOption(k, v[k]);
  }
})(__watchVal); }); });

onMount(() => {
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
    plugins: mergePlugins(options?.plugins),
    initialView: view,
    weekends: weekends,
    editable: editable,
    selectable: selectable,
    height: normalizeHeight(height),
    locale: locale,
    slotDuration: slotDuration,
    nowIndicator: nowIndicator,
    // D-02: a consumer-passed headerToolbar fully REPLACES the built-in
    // toolbar; the built-in default lives in the `headerToolbar` prop default.
    headerToolbar: headerToolbar,
    eventClick: (info: any) => {
      oneventclick?.({
        event: eventRef(info.event),
        jsEvent: info.jsEvent,
        el: info.el
      });
    },
    dateClick: (info: any) => {
      ondateclick?.({
        date: info.date,
        dateStr: info.dateStr,
        allDay: info.allDay,
        dayEl: info.dayEl,
        jsEvent: info.jsEvent
      });
    },
    eventDrop: (info: any) => {
      oneventdrop?.({
        event: eventRef(info.event),
        oldEvent: eventRef(info.oldEvent),
        delta: info.delta,
        revert: info.revert
      });
    },
    select: (info: any) => {
      onselect?.({
        start: info.start,
        end: info.end,
        startStr: info.startStr,
        endStr: info.endStr,
        allDay: info.allDay
      });
    },
    eventResize: (info: any) => {
      oneventresize?.({
        event: eventRef(info.event),
        oldEvent: eventRef(info.oldEvent),
        startDelta: info.startDelta,
        endDelta: info.endDelta,
        revert: info.revert
      });
    },
    datesSet: (info: any) => {
      ondatesset?.({
        start: info.start,
        end: info.end,
        view: info.view.type
      });
    },
    eventMouseEnter: (info: any) => {
      oneventmouseenter?.({
        event: eventRef(info.event),
        jsEvent: info.jsEvent,
        el: info.el
      });
    },
    eventMouseLeave: (info: any) => {
      oneventmouseleave?.({
        event: eventRef(info.event),
        jsEvent: info.jsEvent,
        el: info.el
      });
    },
    unselect: (info: any) => {
      onunselect?.({
        jsEvent: info.jsEvent
      });
    },
    loading: (isLoading: any) => {
      // FullCalendar's `loading` callback receives a bare boolean (not an info
      // object) — normalize to the structured `{ isLoading }` payload shape.
      onloading?.({
        isLoading
      });
    },
    eventsSet: (events: any) => {
      // `eventsSet` receives the array of current EventApi objects — map each to
      // the normalized floor shape for persistence/sync consumers.
      oneventsset?.({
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
      if (info.view.type !== view) view = info.view.type;
    },
    eventDidMount: (info: any) => {
      // Every event is focusable (the wrapper always handles eventClick), so an
      // untitled one needs an accessible name. A consumer's own
      // `options.eventDidMount` still runs, read live so updates apply.
      if (!info.event.title && info.el && !info.el.hasAttribute('aria-label')) {
        info.el.setAttribute('aria-label', info.timeText ? `Untitled event, ${info.timeText}` : 'Untitled event');
      }
      const own = options?.eventDidMount;
      if (typeof own === 'function') own(info);
    }
  };
  // Unset (null) keeps the locale's own first day. Never pass the key empty:
  // FullCalendar's Number refiner would turn `undefined` into NaN.
  if (typeof firstDay === 'number') curated.firstDay = firstDay;

  // The *WillUnmount hook paired with a filled slot: run the consumer's own
  // `options.<hook>` first, so it still sees the cell's slot content intact,
  // then dispose the cell's fills (in `finally`, so a throwing consumer hook
  // cannot leak them). Defined inside $onMount so the consumer hook is read
  // live, like eventDidMount above.
  const unmountHook = (slot: any, hook: any) => (info: any) => {
    try {
      const own = options?.[hook];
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
  if (event) {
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
  if (dayCellTop) {
    curated.dayCellTopContent = (arg: any) => mountPortal('dayCellTop', (node: any) => portals.dayCellTop(node, {
      arg
    }));
    curated.dayCellWillUnmount = unmountHook('dayCellTop', 'dayCellWillUnmount');
  }
  if (dayHeader) {
    curated.dayHeaderContent = (arg: any) => mountPortal('dayHeader', (node: any) => portals.dayHeader(node, {
      arg
    }));
    curated.dayHeaderWillUnmount = unmountHook('dayHeader', 'dayHeaderWillUnmount');
  }
  if (slotHeader) {
    curated.slotHeaderContent = (arg: any) => mountPortal('slotHeader', (node: any) => portals.slotHeader(node, {
      arg
    }));
    curated.slotHeaderWillUnmount = unmountHook('slotHeader', 'slotHeaderWillUnmount');
  }
  if (inlineWeekNumber) {
    curated.inlineWeekNumberContent = (arg: any) => mountPortal('inlineWeekNumber', (node: any) => portals.inlineWeekNumber(node, {
      arg
    }));
    curated.inlineWeekNumberWillUnmount = unmountHook('inlineWeekNumber', 'inlineWeekNumberWillUnmount');
  }
  if (weekNumberHeader) {
    curated.weekNumberHeaderContent = (arg: any) => mountPortal('weekNumberHeader', (node: any) => portals.weekNumberHeader(node, {
      arg
    }));
    curated.weekNumberHeaderWillUnmount = unmountHook('weekNumberHeader', 'weekNumberHeaderWillUnmount');
  }
  if (nowIndicatorHeader) {
    curated.nowIndicatorHeaderContent = (arg: any) => mountPortal('nowIndicatorHeader', (node: any) => portals.nowIndicatorHeader(node, {
      arg
    }));
    curated.nowIndicatorHeaderWillUnmount = unmountHook('nowIndicatorHeader', 'nowIndicatorHeaderWillUnmount');
  }
  if (nowIndicatorLine) {
    curated.nowIndicatorLineContent = (arg: any) => mountPortal('nowIndicatorLine', (node: any) => portals.nowIndicatorLine(node, {
      arg
    }));
    curated.nowIndicatorLineWillUnmount = unmountHook('nowIndicatorLine', 'nowIndicatorLineWillUnmount');
  }
  if (moreLink) {
    curated.moreLinkContent = (arg: any) => mountPortal('moreLink', (node: any) => portals.moreLink(node, {
      arg
    }));
    curated.moreLinkWillUnmount = unmountHook('moreLink', 'moreLinkWillUnmount');
  }
  if (allDayHeader) {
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
  if (noEventsContent) {
    curated.noEventsContent = (arg: any) => mountPortal('noEventsContent', (node: any) => portals.noEventsContent(node, {
      arg
    }));
    curated.noEventsWillUnmount = unmountHook('noEventsContent', 'noEventsWillUnmount');
  }

  // `events` is curated too: the prop owns its own event source (below), so an
  // `options.events` is ignored, exactly as before.
  curatedKeys = new Set([...Object.keys(curated), 'events']);
  const passthrough = Object.fromEntries(Object.entries(options ?? {}).filter(([k]: any) => !curatedKeys.has(k)));
  appliedOptions = new Map(Object.entries(passthrough));
  instance = new Calendar(__rozieRoot!, {
    ...passthrough,
    ...curated
  });
  eventsSource = instance.addEventSource(events.map(normalizeEvent));
  instance.render();
  // destroy() first: it fires the cells' *WillUnmount hooks, and a consumer's
  // own `options.<hook>WillUnmount` must still see intact slot content. Then
  // dispose whatever is left (disposePortal reports a throwing fill, so this
  // cannot throw).
  return () => {
    try {
      instance?.destroy();
    } finally {
      disposeAllPortals();
      instance = null;
      eventsSource = null;
    }
  };
});
</script>

<div class="rozie-fullcalendar" bind:this={__rozieRoot} data-rozie-s-5589629a></div>

<style>
:global {
  .rozie-fullcalendar[data-rozie-s-5589629a] {
    width: 100%;
    font-size: 0.875rem;
  }
}
</style>
