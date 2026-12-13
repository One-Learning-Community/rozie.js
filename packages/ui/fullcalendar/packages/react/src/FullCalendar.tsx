import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { memo as _rozieMemo, useEffect as _rozieUseEffect, useSyncExternalStore as _rozieUseSyncExternalStore } from 'react';
import { useControllableState } from '@rozie/runtime-react';
import './FullCalendar.css';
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

interface EventCtx { arg: EventDisplayInfo; }

interface DayCellTopCtx { arg: DayCellInfo; }

interface DayHeaderCtx { arg: DayHeaderInfo; }

interface SlotHeaderCtx { arg: SlotHeaderInfo; }

interface InlineWeekNumberCtx { arg: InlineWeekNumberInfo; }

interface WeekNumberHeaderCtx { arg: WeekNumberHeaderInfo; }

interface NowIndicatorHeaderCtx { arg: NowIndicatorHeaderInfo; }

interface NowIndicatorLineCtx { arg: NowIndicatorLineInfo; }

interface MoreLinkCtx { arg: MoreLinkInfo; }

interface AllDayHeaderCtx { arg: AllDayHeaderInfo; }

interface NoEventsContentCtx { arg: NoEventsInfo; }

interface FullCalendarProps {
  /**
   * The event objects rendered on the calendar. Each event is normalized: a missing `title` renders as an empty title (the wrapper never invents one from the event id; an untitled event gets an `aria-label` so it still has an accessible name), and a missing `color` inherits `defaultColor`. Runtime-updatable — changing the array replaces only the events this prop supplied; events from `options.eventSources` or added through the `addEvent` verb are kept.
   */
  events?: any[];
  /**
   * The two-way active view name (`'dayGridMonth'`, `'timeGridWeek'`, `'timeGridDay'`, …) — the sole `model: true` prop. The calendar's own toolbar writes the new view name back through the two-way path, and a consumer write switches the view via `changeView`.
   * @example
   * <FullCalendar view={view} onViewChange={setView} events={events} />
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
  renderEvent?: (ctx: EventCtx) => ReactNode;
  renderDayCellTop?: (ctx: DayCellTopCtx) => ReactNode;
  renderDayHeader?: (ctx: DayHeaderCtx) => ReactNode;
  renderSlotHeader?: (ctx: SlotHeaderCtx) => ReactNode;
  renderInlineWeekNumber?: (ctx: InlineWeekNumberCtx) => ReactNode;
  renderWeekNumberHeader?: (ctx: WeekNumberHeaderCtx) => ReactNode;
  renderNowIndicatorHeader?: (ctx: NowIndicatorHeaderCtx) => ReactNode;
  renderNowIndicatorLine?: (ctx: NowIndicatorLineCtx) => ReactNode;
  renderMoreLink?: (ctx: MoreLinkCtx) => ReactNode;
  renderAllDayHeader?: (ctx: AllDayHeaderCtx) => ReactNode;
  renderNoEventsContent?: (ctx: NoEventsContentCtx) => ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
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

const _rozieEffectDepthKey = Symbol.for('rozie:react:effect-depth');
function _rozieEffectDepth(): number {
  return (globalThis as unknown as Record<symbol, number | undefined>)[_rozieEffectDepthKey] ?? 0;
}
function _rozieTracked<T>(fn: () => T): T {
  const g = globalThis as unknown as Record<symbol, number | undefined>;
  g[_rozieEffectDepthKey] = _rozieEffectDepth() + 1;
  try {
    return fn();
  } finally {
    g[_rozieEffectDepthKey] = _rozieEffectDepth() - 1;
  }
}
function useEffect(effect: import('react').EffectCallback, deps?: import('react').DependencyList): void {
  _rozieUseEffect(() => {
    const cleanup = _rozieTracked(effect);
    return typeof cleanup === 'function' ? () => _rozieTracked(cleanup) : cleanup;
  }, deps);
}

interface _RoziePortalEntry {
  readonly key: number;
  readonly container: Element;
  readonly content: import('react').ReactNode;
}
function _rozieCreatePortalStore() {
  let entries: readonly _RoziePortalEntry[] = [];
  let nextKey = 0;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };
  // Inside a Rozie effect `flushSync` cannot flush (React warns and degrades to the
  // end of the passive flush), so only notify: the sync-lane render commits at the end
  // of that flush. Outside, commit before returning so the engine sees the content.
  const commit = (next: readonly _RoziePortalEntry[]): void => {
    entries = next;
    if (_rozieEffectDepth() > 0) notify();
    else flushSync(notify);
  };
  return {
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: (): readonly _RoziePortalEntry[] => entries,
    add: (container: Element, content: import('react').ReactNode): number => {
      const key = nextKey++;
      commit([...entries, { key, container, content }]);
      return key;
    },
    update: (key: number, content: import('react').ReactNode): void => {
      if (!entries.some((e) => e.key === key)) return;
      commit(entries.map((e) => (e.key === key ? { key, container: e.container, content } : e)));
    },
    remove: (key: number): void => {
      if (!entries.some((e) => e.key === key)) return;
      commit(entries.filter((e) => e.key !== key));
    },
    clear: (): void => {
      if (entries.length === 0) return;
      commit([]);
    },
  };
}
type _RoziePortalStore = ReturnType<typeof _rozieCreatePortalStore>;
const _RoziePortalHost = _rozieMemo(function _RoziePortalHost(props: { store: _RoziePortalStore }): JSX.Element {
  const entries = _rozieUseSyncExternalStore(props.store.subscribe, props.store.getSnapshot, props.store.getSnapshot);
  return <>{entries.map((entry) => createPortal(entry.content, entry.container, String(entry.key)))}</>;
});

const FullCalendar = forwardRef<FullCalendarHandle, FullCalendarProps>(function FullCalendar(_props: FullCalendarProps, ref): JSX.Element {
  const _roziePortalStore = useState(_rozieCreatePortalStore)[0];
  const __defaultEvents = useState(() => (() => [])())[0];
  const __defaultHeaderToolbar = useState(() => (() => ({
    left: 'prev,next today',
    center: 'title',
    right: 'dayGridMonth,timeGridWeek,timeGridDay'
  }))())[0];
  const __defaultOptions = useState(() => (() => ({}))())[0];
  const props: Omit<FullCalendarProps, 'events' | 'weekends' | 'editable' | 'selectable' | 'height' | 'defaultColor' | 'locale' | 'firstDay' | 'slotDuration' | 'nowIndicator' | 'headerToolbar' | 'options'> & { events: any[]; weekends: boolean; editable: boolean; selectable: boolean; height: string | number; defaultColor: string; locale: string; firstDay: (number) | null; slotDuration: string; nowIndicator: boolean; headerToolbar: Record<string, any>; options: Record<string, any> } = {
    ..._props,
    events: _props.events ?? __defaultEvents,
    weekends: _props.weekends ?? true,
    editable: _props.editable ?? true,
    selectable: _props.selectable ?? true,
    height: _props.height ?? 480,
    defaultColor: _props.defaultColor ?? '#3b82f6',
    locale: _props.locale ?? 'en',
    firstDay: _props.firstDay ?? null,
    slotDuration: _props.slotDuration ?? '00:30:00',
    nowIndicator: _props.nowIndicator ?? false,
    headerToolbar: _props.headerToolbar ?? __defaultHeaderToolbar,
    options: _props.options ?? __defaultOptions,
  };
  const _renderEventRef = useRef(props.renderEvent);
  _renderEventRef.current = props.renderEvent;
  const _renderDayCellTopRef = useRef(props.renderDayCellTop);
  _renderDayCellTopRef.current = props.renderDayCellTop;
  const _renderDayHeaderRef = useRef(props.renderDayHeader);
  _renderDayHeaderRef.current = props.renderDayHeader;
  const _renderSlotHeaderRef = useRef(props.renderSlotHeader);
  _renderSlotHeaderRef.current = props.renderSlotHeader;
  const _renderInlineWeekNumberRef = useRef(props.renderInlineWeekNumber);
  _renderInlineWeekNumberRef.current = props.renderInlineWeekNumber;
  const _renderWeekNumberHeaderRef = useRef(props.renderWeekNumberHeader);
  _renderWeekNumberHeaderRef.current = props.renderWeekNumberHeader;
  const _renderNowIndicatorHeaderRef = useRef(props.renderNowIndicatorHeader);
  _renderNowIndicatorHeaderRef.current = props.renderNowIndicatorHeader;
  const _renderNowIndicatorLineRef = useRef(props.renderNowIndicatorLine);
  _renderNowIndicatorLineRef.current = props.renderNowIndicatorLine;
  const _renderMoreLinkRef = useRef(props.renderMoreLink);
  _renderMoreLinkRef.current = props.renderMoreLink;
  const _renderAllDayHeaderRef = useRef(props.renderAllDayHeader);
  _renderAllDayHeaderRef.current = props.renderAllDayHeader;
  const _renderNoEventsContentRef = useRef(props.renderNoEventsContent);
  _renderNoEventsContentRef.current = props.renderNoEventsContent;
  const portals = {
    event: (container: HTMLElement, scope: { arg: EventDisplayInfo }): (() => void) => {
      const slot = _renderEventRef.current ?? props.slots?.['event'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal event { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-event', '5589629a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    dayCellTop: (container: HTMLElement, scope: { arg: DayCellInfo }): (() => void) => {
      const slot = _renderDayCellTopRef.current ?? props.slots?.['dayCellTop'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal dayCellTop { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-dayCellTop', '5589629a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    dayHeader: (container: HTMLElement, scope: { arg: DayHeaderInfo }): (() => void) => {
      const slot = _renderDayHeaderRef.current ?? props.slots?.['dayHeader'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal dayHeader { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-dayHeader', '5589629a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    slotHeader: (container: HTMLElement, scope: { arg: SlotHeaderInfo }): (() => void) => {
      const slot = _renderSlotHeaderRef.current ?? props.slots?.['slotHeader'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal slotHeader { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-slotHeader', '5589629a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    inlineWeekNumber: (container: HTMLElement, scope: { arg: InlineWeekNumberInfo }): (() => void) => {
      const slot = _renderInlineWeekNumberRef.current ?? props.slots?.['inlineWeekNumber'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal inlineWeekNumber { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-inlineWeekNumber', '5589629a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    weekNumberHeader: (container: HTMLElement, scope: { arg: WeekNumberHeaderInfo }): (() => void) => {
      const slot = _renderWeekNumberHeaderRef.current ?? props.slots?.['weekNumberHeader'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal weekNumberHeader { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-weekNumberHeader', '5589629a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    nowIndicatorHeader: (container: HTMLElement, scope: { arg: NowIndicatorHeaderInfo }): (() => void) => {
      const slot = _renderNowIndicatorHeaderRef.current ?? props.slots?.['nowIndicatorHeader'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal nowIndicatorHeader { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-nowIndicatorHeader', '5589629a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    nowIndicatorLine: (container: HTMLElement, scope: { arg: NowIndicatorLineInfo }): (() => void) => {
      const slot = _renderNowIndicatorLineRef.current ?? props.slots?.['nowIndicatorLine'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal nowIndicatorLine { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-nowIndicatorLine', '5589629a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    moreLink: (container: HTMLElement, scope: { arg: MoreLinkInfo }): (() => void) => {
      const slot = _renderMoreLinkRef.current ?? props.slots?.['moreLink'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal moreLink { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-moreLink', '5589629a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    allDayHeader: (container: HTMLElement, scope: { arg: AllDayHeaderInfo }): (() => void) => {
      const slot = _renderAllDayHeaderRef.current ?? props.slots?.['allDayHeader'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal allDayHeader { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-allDayHeader', '5589629a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    noEventsContent: (container: HTMLElement, scope: { arg: NoEventsInfo }): (() => void) => {
      const slot = _renderNoEventsContentRef.current ?? props.slots?.['noEventsContent'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal noEventsContent { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-noEventsContent', '5589629a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
  };
  const suppressViewSync = useRef(false);
  const curatedKeys = useRef(new Set());
  const appliedOptions = useRef(new Map());
  const instance = useRef<any>(null);
  const eventsSource = useRef<any>(null);
  const livePortals = useRef(new Map());
  const sweepQueued = useRef(false);
  const [view, setView] = useControllableState({
    value: props.view,
    defaultValue: props.defaultView ?? 'dayGridMonth',
    onValueChange: props.onViewChange,
  });
  const _editableRef = useRef(props.editable);
  _editableRef.current = props.editable;
  const _eventsRef = useRef(props.events);
  _eventsRef.current = props.events;
  const _firstDayRef = useRef(props.firstDay);
  _firstDayRef.current = props.firstDay;
  const _headerToolbarRef = useRef(props.headerToolbar);
  _headerToolbarRef.current = props.headerToolbar;
  const _heightRef = useRef(props.height);
  _heightRef.current = props.height;
  const _localeRef = useRef(props.locale);
  _localeRef.current = props.locale;
  const _nowIndicatorRef = useRef(props.nowIndicator);
  _nowIndicatorRef.current = props.nowIndicator;
  const _onDateClickRef = useRef(props.onDateClick);
  _onDateClickRef.current = props.onDateClick;
  const _onDatesSetRef = useRef(props.onDatesSet);
  _onDatesSetRef.current = props.onDatesSet;
  const _onEventClickRef = useRef(props.onEventClick);
  _onEventClickRef.current = props.onEventClick;
  const _onEventDropRef = useRef(props.onEventDrop);
  _onEventDropRef.current = props.onEventDrop;
  const _onEventMouseEnterRef = useRef(props.onEventMouseEnter);
  _onEventMouseEnterRef.current = props.onEventMouseEnter;
  const _onEventMouseLeaveRef = useRef(props.onEventMouseLeave);
  _onEventMouseLeaveRef.current = props.onEventMouseLeave;
  const _onEventResizeRef = useRef(props.onEventResize);
  _onEventResizeRef.current = props.onEventResize;
  const _onEventsSetRef = useRef(props.onEventsSet);
  _onEventsSetRef.current = props.onEventsSet;
  const _onLoadingRef = useRef(props.onLoading);
  _onLoadingRef.current = props.onLoading;
  const _onSelectRef = useRef(props.onSelect);
  _onSelectRef.current = props.onSelect;
  const _onUnselectRef = useRef(props.onUnselect);
  _onUnselectRef.current = props.onUnselect;
  const _optionsRef = useRef(props.options);
  _optionsRef.current = props.options;
  const _selectableRef = useRef(props.selectable);
  _selectableRef.current = props.selectable;
  const _slotDurationRef = useRef(props.slotDuration);
  _slotDurationRef.current = props.slotDuration;
  const _weekendsRef = useRef(props.weekends);
  _weekendsRef.current = props.weekends;
  const _viewRef = useRef(view);
  _viewRef.current = view;
  const __rozieRoot = useRef<HTMLDivElement | null>(null);
  const _watch0Seen = useRef<unknown[] | null>(null);
  const _watch1Seen = useRef<unknown[] | null>(null);
  const _watch2Seen = useRef<unknown[] | null>(null);
  const _watch3Seen = useRef<unknown[] | null>(null);
  const _watch4Seen = useRef<unknown[] | null>(null);
  const _watch5Seen = useRef<unknown[] | null>(null);
  const _watch6Seen = useRef<unknown[] | null>(null);
  const _watch7Seen = useRef<unknown[] | null>(null);
  const _watch8Seen = useRef<unknown[] | null>(null);
  const _watch9Seen = useRef<unknown[] | null>(null);
  const _watch10Seen = useRef<unknown[] | null>(null);
  const _watch11Seen = useRef<unknown[] | null>(null);

  // Every portal slot fill the wrapper has mounted and not yet disposed, keyed by
  // the engine-owned container node. FullCalendar ignores a `dispose` returned
  // from a *Content hook, so the wrapper disposes these itself (see below).
  // The `:options` values last handed to FullCalendar, per key, so the runtime
  // reconcile only calls setOption for keys whose value actually changed.
  // Keys the wrapper itself sets (curated props, wrapped callbacks, filled
  // *Content slots). `:options` never overrides them, at mount or at runtime.
  // The event source the `events` prop owns. Reconciling replaces only this
  // source, so events from `options.eventSources` or the `addEvent` verb survive.
  const PLUGINS = useMemo(() => [dayGridPlugin, timeGridPlugin, interactionPlugin], []);
  // The plugin list for `new Calendar`: the baked-in views + interaction, the
  // default classic theme, then the consumer's `:options.plugins`. A consumer
  // theme plugin (v7 names them `theme-<name>`: theme-monarch, theme-forma, …)
  // replaces classic, so two themes never stamp classes on the same calendar.
  const mergePlugins = useCallback((consumer: any) => {
    const extra = Array.isArray(consumer) ? consumer : [];
    const hasTheme = extra.some((p: any) => typeof p?.name === 'string' && p.name.startsWith('theme-'));
    return [...PLUGINS, ...(hasTheme ? [] : [classicTheme]), ...extra];
  }, []);
  // Mirrors the `height` prop default.
  const DEFAULT_HEIGHT = 480;

  // A purely numeric string height ('600') means pixels. Needed because a static
  // Vue/Angular/Lit attribute arrives as a string, and Lit's String converter (see
  // the height prop) would otherwise regress `height="600"`, which the old Number
  // converter turned into 600. Any other CSS height ('auto', '100%', '32rem')
  // passes through. An empty string, null/undefined, or a non-positive number
  // falls back to the default so every target sizes the calendar the same way.
  const normalizeHeight = useCallback((h: any) => {
    let v = h;
    if (typeof v === 'string') {
      const t = v.trim();
      if (t === '') return DEFAULT_HEIGHT;
      if (/^\d+(\.\d+)?$/.test(t)) v = Number(t);else return t;
    }
    if (typeof v !== 'number' || !(v > 0)) return DEFAULT_HEIGHT;
    return v;
  }, []);
  const normalizeEvent = useCallback((e: any) => {
    // Object spread — common reconcile shape: pass user props through, normalize
    // the title to a string WITHOUT inventing text (internal ids must never
    // render), and honor the wrapper's defaultColor only when the event omits one.
    return {
      ...e,
      title: e.title || '',
      color: e.color || props.defaultColor
    };
  }, [props.defaultColor]);
  // The normalized event ref every payload carries. `extendedProps` is passed by
  // reference (FullCalendar's own frozen object), never copied.
  const eventRef = useCallback((e: any) => ({
    id: e.id,
    title: e.title,
    start: e.start,
    end: e.end,
    allDay: e.allDay,
    url: e.url,
    extendedProps: e.extendedProps
  }), []);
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
    const entry = livePortals.current.get(node);
    if (!entry) return;
    livePortals.current.delete(node);
    try {
      entry.dispose();
    } catch (err: any) {
      console.error(err);
    }
  }
  function sweepDetachedPortals() {
    sweepQueued.current = false;
    for (const node of [...livePortals.current.keys()] as any) {
      if (!node.parentNode) disposePortal(node);
    }
  }

  // `render` is the slot's own static `$portals.<name>` call: the emitter lowers
  // only static member access on `$portals`, so the slot is not passed by name
  // there. `slot` only tags the entry for disposePortalsWithin.
  const mountPortal = useCallback((slot: any, render: any) => {
    const node = document.createElement('div');
    livePortals.current.set(node, {
      slot,
      dispose: render(node)
    });
    if (!sweepQueued.current) {
      sweepQueued.current = true;
      queueMicrotask(sweepDetachedPortals);
    }
    return {
      domNodes: [node]
    };
  }, [sweepDetachedPortals]);
  const disposePortalsWithin = useCallback((el: any, slot: any) => {
    if (!el) return;
    for (const [node, entry] of [...livePortals.current] as any) {
      if (entry.slot === slot && el.contains(node)) disposePortal(node);
    }
  }, [disposePortal]);
  const disposeAllPortals = useCallback(() => {
    for (const node of [...livePortals.current.keys()] as any) disposePortal(node);
  }, [disposePortal]);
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
    return instance.current;
  }
  function changeView(...a: any[]) {
    return instance.current?.changeView(...a);
  }
  // Normalized like the `events` prop (title, defaultColor).
  function addEvent(event: any, source: any) {
    return instance.current?.addEvent(normalizeEvent(event), source);
  }
  function removeEvent(id: any) {
    instance.current?.getEventById(id)?.remove();
  }
  function today() {
    instance.current?.today();
  }
  function prev() {
    instance.current?.prev();
  }
  function next() {
    instance.current?.next();
  }
  function gotoDate(...a: any[]) {
    instance.current?.gotoDate(...a);
  }
  function getDate() {
    return instance.current ? instance.current.getDate() : null;
  }
  function getEvents() {
    return instance.current ? instance.current.getEvents() : [];
  }
  function scrollToTime(...a: any[]) {
    instance.current?.scrollToTime(...a);
  }
  /**
   * @deprecated No-op since FullCalendar 7, which resizes itself; will be removed.
   * FullCalendar 7 dropped `Calendar.updateSize` (it observes its own container),
   * so the verb is kept only so existing callers do not throw.
   */
  function updateSize() {}
  function prevYear() {
    instance.current?.prevYear();
  }
  function nextYear() {
    instance.current?.nextYear();
  }
  function selectRange(...a: any[]) {
    instance.current?.select(...a);
  }
  function clearSelection() {
    instance.current?.unselect();
  }

  const _disposeAllPortalsRef = useRef(disposeAllPortals);
  _disposeAllPortalsRef.current = disposeAllPortals;
  const _disposePortalsWithinRef = useRef(disposePortalsWithin);
  _disposePortalsWithinRef.current = disposePortalsWithin;
  const _mountPortalRef = useRef(mountPortal);
  _mountPortalRef.current = mountPortal;
  useEffect(() => {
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
      plugins: mergePlugins(_optionsRef.current?.plugins),
      initialView: _viewRef.current,
      weekends: _weekendsRef.current,
      editable: _editableRef.current,
      selectable: _selectableRef.current,
      height: normalizeHeight(_heightRef.current),
      locale: _localeRef.current,
      slotDuration: _slotDurationRef.current,
      nowIndicator: _nowIndicatorRef.current,
      // D-02: a consumer-passed headerToolbar fully REPLACES the built-in
      // toolbar; the built-in default lives in the `headerToolbar` prop default.
      headerToolbar: _headerToolbarRef.current,
      eventClick: (info: any) => {
        _onEventClickRef.current && _onEventClickRef.current({
          event: eventRef(info.event),
          jsEvent: info.jsEvent,
          el: info.el
        });
      },
      dateClick: (info: any) => {
        _onDateClickRef.current && _onDateClickRef.current({
          date: info.date,
          dateStr: info.dateStr,
          allDay: info.allDay,
          dayEl: info.dayEl,
          jsEvent: info.jsEvent
        });
      },
      eventDrop: (info: any) => {
        _onEventDropRef.current && _onEventDropRef.current({
          event: eventRef(info.event),
          oldEvent: eventRef(info.oldEvent),
          delta: info.delta,
          revert: info.revert
        });
      },
      select: (info: any) => {
        _onSelectRef.current && _onSelectRef.current({
          start: info.start,
          end: info.end,
          startStr: info.startStr,
          endStr: info.endStr,
          allDay: info.allDay
        });
      },
      eventResize: (info: any) => {
        _onEventResizeRef.current && _onEventResizeRef.current({
          event: eventRef(info.event),
          oldEvent: eventRef(info.oldEvent),
          startDelta: info.startDelta,
          endDelta: info.endDelta,
          revert: info.revert
        });
      },
      datesSet: (info: any) => {
        _onDatesSetRef.current && _onDatesSetRef.current({
          start: info.start,
          end: info.end,
          view: info.view.type
        });
      },
      eventMouseEnter: (info: any) => {
        _onEventMouseEnterRef.current && _onEventMouseEnterRef.current({
          event: eventRef(info.event),
          jsEvent: info.jsEvent,
          el: info.el
        });
      },
      eventMouseLeave: (info: any) => {
        _onEventMouseLeaveRef.current && _onEventMouseLeaveRef.current({
          event: eventRef(info.event),
          jsEvent: info.jsEvent,
          el: info.el
        });
      },
      unselect: (info: any) => {
        _onUnselectRef.current && _onUnselectRef.current({
          jsEvent: info.jsEvent
        });
      },
      loading: (isLoading: any) => {
        // FullCalendar's `loading` callback receives a bare boolean (not an info
        // object) — normalize to the structured `{ isLoading }` payload shape.
        _onLoadingRef.current && _onLoadingRef.current({
          isLoading
        });
      },
      eventsSet: (events: any) => {
        // `eventsSet` receives the array of current EventApi objects — map each to
        // the normalized floor shape for persistence/sync consumers.
        _onEventsSetRef.current && _onEventsSetRef.current({
          events: events.map(eventRef)
        });
      },
      viewDidMount: (info: any) => {
        // viewDidMount fires both on initial mount AND on changeView calls.
        // Same round-trip guard pattern as Flatpickr / LeafletMap.
        if (suppressViewSync.current) {
          suppressViewSync.current = false;
          return;
        }
        if (info.view.type !== _viewRef.current) setView(info.view.type);
      },
      eventDidMount: (info: any) => {
        // Every event is focusable (the wrapper always handles eventClick), so an
        // untitled one needs an accessible name. A consumer's own
        // `options.eventDidMount` still runs, read live so updates apply.
        if (!info.event.title && info.el && !info.el.hasAttribute('aria-label')) {
          info.el.setAttribute('aria-label', info.timeText ? `Untitled event, ${info.timeText}` : 'Untitled event');
        }
        const own = _optionsRef.current?.eventDidMount;
        if (typeof own === 'function') own(info);
      }
    };
    // Unset (null) keeps the locale's own first day. Never pass the key empty:
    // FullCalendar's Number refiner would turn `undefined` into NaN.
    if (typeof _firstDayRef.current === 'number') curated.firstDay = _firstDayRef.current;

    // The *WillUnmount hook paired with a filled slot: run the consumer's own
    // `options.<hook>` first, so it still sees the cell's slot content intact,
    // then dispose the cell's fills (in `finally`, so a throwing consumer hook
    // cannot leak them). Defined inside $onMount so the consumer hook is read
    // live, like eventDidMount above.
    const unmountHook = (slot: any, hook: any) => (info: any) => {
      try {
        const own = _optionsRef.current?.[hook];
        if (typeof own === 'function') own(info);
      } finally {
        _disposePortalsWithinRef.current(info.el, slot);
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
    if ((props.renderEvent ?? props.slots?.["event"])) {
      curated.eventContent = (arg: any) => _mountPortalRef.current('event', (node: any) => portals.event(node, {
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
    if ((props.renderDayCellTop ?? props.slots?.["dayCellTop"])) {
      curated.dayCellTopContent = (arg: any) => _mountPortalRef.current('dayCellTop', (node: any) => portals.dayCellTop(node, {
        arg
      }));
      curated.dayCellWillUnmount = unmountHook('dayCellTop', 'dayCellWillUnmount');
    }
    if ((props.renderDayHeader ?? props.slots?.["dayHeader"])) {
      curated.dayHeaderContent = (arg: any) => _mountPortalRef.current('dayHeader', (node: any) => portals.dayHeader(node, {
        arg
      }));
      curated.dayHeaderWillUnmount = unmountHook('dayHeader', 'dayHeaderWillUnmount');
    }
    if ((props.renderSlotHeader ?? props.slots?.["slotHeader"])) {
      curated.slotHeaderContent = (arg: any) => _mountPortalRef.current('slotHeader', (node: any) => portals.slotHeader(node, {
        arg
      }));
      curated.slotHeaderWillUnmount = unmountHook('slotHeader', 'slotHeaderWillUnmount');
    }
    if ((props.renderInlineWeekNumber ?? props.slots?.["inlineWeekNumber"])) {
      curated.inlineWeekNumberContent = (arg: any) => _mountPortalRef.current('inlineWeekNumber', (node: any) => portals.inlineWeekNumber(node, {
        arg
      }));
      curated.inlineWeekNumberWillUnmount = unmountHook('inlineWeekNumber', 'inlineWeekNumberWillUnmount');
    }
    if ((props.renderWeekNumberHeader ?? props.slots?.["weekNumberHeader"])) {
      curated.weekNumberHeaderContent = (arg: any) => _mountPortalRef.current('weekNumberHeader', (node: any) => portals.weekNumberHeader(node, {
        arg
      }));
      curated.weekNumberHeaderWillUnmount = unmountHook('weekNumberHeader', 'weekNumberHeaderWillUnmount');
    }
    if ((props.renderNowIndicatorHeader ?? props.slots?.["nowIndicatorHeader"])) {
      curated.nowIndicatorHeaderContent = (arg: any) => _mountPortalRef.current('nowIndicatorHeader', (node: any) => portals.nowIndicatorHeader(node, {
        arg
      }));
      curated.nowIndicatorHeaderWillUnmount = unmountHook('nowIndicatorHeader', 'nowIndicatorHeaderWillUnmount');
    }
    if ((props.renderNowIndicatorLine ?? props.slots?.["nowIndicatorLine"])) {
      curated.nowIndicatorLineContent = (arg: any) => _mountPortalRef.current('nowIndicatorLine', (node: any) => portals.nowIndicatorLine(node, {
        arg
      }));
      curated.nowIndicatorLineWillUnmount = unmountHook('nowIndicatorLine', 'nowIndicatorLineWillUnmount');
    }
    if ((props.renderMoreLink ?? props.slots?.["moreLink"])) {
      curated.moreLinkContent = (arg: any) => _mountPortalRef.current('moreLink', (node: any) => portals.moreLink(node, {
        arg
      }));
      curated.moreLinkWillUnmount = unmountHook('moreLink', 'moreLinkWillUnmount');
    }
    if ((props.renderAllDayHeader ?? props.slots?.["allDayHeader"])) {
      curated.allDayHeaderContent = (arg: any) => _mountPortalRef.current('allDayHeader', (node: any) => portals.allDayHeader(node, {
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
    if ((props.renderNoEventsContent ?? props.slots?.["noEventsContent"])) {
      curated.noEventsContent = (arg: any) => _mountPortalRef.current('noEventsContent', (node: any) => portals.noEventsContent(node, {
        arg
      }));
      curated.noEventsWillUnmount = unmountHook('noEventsContent', 'noEventsWillUnmount');
    }

    // `events` is curated too: the prop owns its own event source (below), so an
    // `options.events` is ignored, exactly as before.
    curatedKeys.current = new Set([...Object.keys(curated), 'events']);
    const passthrough = Object.fromEntries(Object.entries(_optionsRef.current ?? {}).filter(([k]: any) => !curatedKeys.current.has(k)));
    appliedOptions.current = new Map(Object.entries(passthrough));
    instance.current = new Calendar(__rozieRoot.current!, {
      ...passthrough,
      ...curated
    });
    eventsSource.current = instance.current.addEventSource(_eventsRef.current.map(normalizeEvent));
    instance.current.render();
    // destroy() first: it fires the cells' *WillUnmount hooks, and a consumer's
    // own `options.<hook>WillUnmount` must still see intact slot content. Then
    // dispose whatever is left (disposePortal reports a throwing fill, so this
    // cannot throw).
    return () => {
      _roziePortalStore.clear();
      try {
        instance.current?.destroy();
      } finally {
        _disposeAllPortalsRef.current();
        instance.current = null;
        eventsSource.current = null;
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch0Cur = [props.events];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    const v = props.events;
    if (!instance.current) return;
    eventsSource.current?.remove();
    eventsSource.current = instance.current.addEventSource((v ?? []).map(normalizeEvent));
  }, [props.events]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch1Cur = [view];
    const _watch1Prev = _watch1Seen.current;
    _watch1Seen.current = _watch1Cur;
    if (_watch1Prev === null || _watch1Cur.every((_v, _i) => Object.is(_v, _watch1Prev[_i]))) return;
    const v = view;
    if (!instance.current || !v) return;
    if (v === instance.current.view.type) return;
    suppressViewSync.current = true;
    instance.current.changeView(v);
  }, [view]);
  useEffect(() => {
    const _watch2Cur = [props.weekends];
    const _watch2Prev = _watch2Seen.current;
    _watch2Seen.current = _watch2Cur;
    if (_watch2Prev === null || _watch2Cur.every((_v, _i) => Object.is(_v, _watch2Prev[_i]))) return;
    const v = props.weekends;
    instance.current?.setOption('weekends', v);
  }, [props.weekends]);
  useEffect(() => {
    const _watch3Cur = [props.editable];
    const _watch3Prev = _watch3Seen.current;
    _watch3Seen.current = _watch3Cur;
    if (_watch3Prev === null || _watch3Cur.every((_v, _i) => Object.is(_v, _watch3Prev[_i]))) return;
    const v = props.editable;
    instance.current?.setOption('editable', v);
  }, [props.editable]);
  useEffect(() => {
    const _watch4Cur = [props.selectable];
    const _watch4Prev = _watch4Seen.current;
    _watch4Seen.current = _watch4Cur;
    if (_watch4Prev === null || _watch4Cur.every((_v, _i) => Object.is(_v, _watch4Prev[_i]))) return;
    const v = props.selectable;
    instance.current?.setOption('selectable', v);
  }, [props.selectable]);
  useEffect(() => {
    const _watch5Cur = [props.height];
    const _watch5Prev = _watch5Seen.current;
    _watch5Seen.current = _watch5Cur;
    if (_watch5Prev === null || _watch5Cur.every((_v, _i) => Object.is(_v, _watch5Prev[_i]))) return;
    const v = props.height;
    instance.current?.setOption('height', normalizeHeight(v));
  }, [props.height]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch6Cur = [props.locale];
    const _watch6Prev = _watch6Seen.current;
    _watch6Seen.current = _watch6Cur;
    if (_watch6Prev === null || _watch6Cur.every((_v, _i) => Object.is(_v, _watch6Prev[_i]))) return;
    const v = props.locale;
    instance.current?.setOption('locale', v);
  }, [props.locale]);
  useEffect(() => {
    const _watch7Cur = [props.firstDay];
    const _watch7Prev = _watch7Seen.current;
    _watch7Seen.current = _watch7Cur;
    if (_watch7Prev === null || _watch7Cur.every((_v, _i) => Object.is(_v, _watch7Prev[_i]))) return;
    const v = props.firstDay;
    if (!instance.current || typeof v !== 'number') return;
    curatedKeys.current.add('firstDay');
    instance.current.setOption('firstDay', v);
  }, [props.firstDay]);
  useEffect(() => {
    const _watch8Cur = [props.slotDuration];
    const _watch8Prev = _watch8Seen.current;
    _watch8Seen.current = _watch8Cur;
    if (_watch8Prev === null || _watch8Cur.every((_v, _i) => Object.is(_v, _watch8Prev[_i]))) return;
    const v = props.slotDuration;
    instance.current?.setOption('slotDuration', v);
  }, [props.slotDuration]);
  useEffect(() => {
    const _watch9Cur = [props.nowIndicator];
    const _watch9Prev = _watch9Seen.current;
    _watch9Seen.current = _watch9Cur;
    if (_watch9Prev === null || _watch9Cur.every((_v, _i) => Object.is(_v, _watch9Prev[_i]))) return;
    const v = props.nowIndicator;
    instance.current?.setOption('nowIndicator', v);
  }, [props.nowIndicator]);
  useEffect(() => {
    const _watch10Cur = [props.headerToolbar];
    const _watch10Prev = _watch10Seen.current;
    _watch10Seen.current = _watch10Cur;
    if (_watch10Prev === null || _watch10Cur.every((_v, _i) => Object.is(_v, _watch10Prev[_i]))) return;
    const v = props.headerToolbar;
    instance.current?.setOption('headerToolbar', v);
  }, [props.headerToolbar]);
  useEffect(() => {
    const _watch11Cur = [props.options];
    const _watch11Prev = _watch11Seen.current;
    _watch11Seen.current = _watch11Cur;
    if (_watch11Prev === null || _watch11Cur.every((_v, _i) => Object.is(_v, _watch11Prev[_i]))) return;
    const v = props.options;
    if (!instance.current || !v) return;
    for (const k in v) {
      if (curatedKeys.current.has(k)) continue;
      if (sameOptionValue(appliedOptions.current.get(k), v[k])) continue;
      appliedOptions.current.set(k, v[k]);
      instance.current.setOption(k, v[k]);
    }
  }, [props.options]); // eslint-disable-line react-hooks/exhaustive-deps

  const _rozieExposeRef = useRef({ getApi, changeView, addEvent, removeEvent, today, prev, next, gotoDate, getDate, getEvents, scrollToTime, updateSize, prevYear, nextYear, selectRange, clearSelection });
  _rozieExposeRef.current = { getApi, changeView, addEvent, removeEvent, today, prev, next, gotoDate, getDate, getEvents, scrollToTime, updateSize, prevYear, nextYear, selectRange, clearSelection };
  useImperativeHandle(ref, () => ({ getApi: (...args: Parameters<typeof getApi>): ReturnType<typeof getApi> => flushSync(() => _rozieExposeRef.current.getApi(...args)), changeView: (...args: Parameters<typeof changeView>): ReturnType<typeof changeView> => flushSync(() => _rozieExposeRef.current.changeView(...args)), addEvent: (...args: Parameters<typeof addEvent>): ReturnType<typeof addEvent> => flushSync(() => _rozieExposeRef.current.addEvent(...args)), removeEvent: (...args: Parameters<typeof removeEvent>): ReturnType<typeof removeEvent> => flushSync(() => _rozieExposeRef.current.removeEvent(...args)), today: (...args: Parameters<typeof today>): ReturnType<typeof today> => flushSync(() => _rozieExposeRef.current.today(...args)), prev: (...args: Parameters<typeof prev>): ReturnType<typeof prev> => flushSync(() => _rozieExposeRef.current.prev(...args)), next: (...args: Parameters<typeof next>): ReturnType<typeof next> => flushSync(() => _rozieExposeRef.current.next(...args)), gotoDate: (...args: Parameters<typeof gotoDate>): ReturnType<typeof gotoDate> => flushSync(() => _rozieExposeRef.current.gotoDate(...args)), getDate: (...args: Parameters<typeof getDate>): ReturnType<typeof getDate> => flushSync(() => _rozieExposeRef.current.getDate(...args)), getEvents: (...args: Parameters<typeof getEvents>): ReturnType<typeof getEvents> => flushSync(() => _rozieExposeRef.current.getEvents(...args)), scrollToTime: (...args: Parameters<typeof scrollToTime>): ReturnType<typeof scrollToTime> => flushSync(() => _rozieExposeRef.current.scrollToTime(...args)), updateSize: (...args: Parameters<typeof updateSize>): ReturnType<typeof updateSize> => flushSync(() => _rozieExposeRef.current.updateSize(...args)), prevYear: (...args: Parameters<typeof prevYear>): ReturnType<typeof prevYear> => flushSync(() => _rozieExposeRef.current.prevYear(...args)), nextYear: (...args: Parameters<typeof nextYear>): ReturnType<typeof nextYear> => flushSync(() => _rozieExposeRef.current.nextYear(...args)), selectRange: (...args: Parameters<typeof selectRange>): ReturnType<typeof selectRange> => flushSync(() => _rozieExposeRef.current.selectRange(...args)), clearSelection: (...args: Parameters<typeof clearSelection>): ReturnType<typeof clearSelection> => flushSync(() => _rozieExposeRef.current.clearSelection(...args)) }), []);

  return (
    <>
    <div className={"rozie-fullcalendar"} ref={__rozieRoot} data-rozie-s-5589629a="" />












      <_RoziePortalHost store={_roziePortalStore} />
    </>
  );
});
export default FullCalendar;
