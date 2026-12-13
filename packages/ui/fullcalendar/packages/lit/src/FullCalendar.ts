import { LitElement, css, html, nothing, render } from 'lit';
import { customElement, property, query, queryAssignedElements, state } from 'lit/decorators.js';
import { SignalWatcher, effect, untracked } from '@lit-labs/preact-signals';
import { adoptDocumentStyles, createLitControllableProperty, rozieNumberOrStringAttr } from '@rozie/runtime-lit';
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

export interface RozieFullCalendarEventMap extends Omit<HTMLElementEventMap, 'event-click' | 'date-click' | 'event-drop' | 'select' | 'event-resize' | 'dates-set' | 'event-mouse-enter' | 'event-mouse-leave' | 'unselect' | 'loading' | 'events-set' | 'view-change'> {
  'event-click': CustomEvent<FullCalendarEventClick>;
  'date-click': CustomEvent<FullCalendarDateClick>;
  'event-drop': CustomEvent<FullCalendarEventDrop>;
  'select': CustomEvent<FullCalendarSelection>;
  'event-resize': CustomEvent<FullCalendarEventResize>;
  'dates-set': CustomEvent<FullCalendarDatesSet>;
  'event-mouse-enter': CustomEvent<FullCalendarEventPointer>;
  'event-mouse-leave': CustomEvent<FullCalendarEventPointer>;
  'unselect': CustomEvent<FullCalendarUnselect>;
  'loading': CustomEvent<FullCalendarLoading>;
  'events-set': CustomEvent<FullCalendarEventsSet>;
  'view-change': CustomEvent<string>;
}

interface RozieEventSlotCtx {
  arg: EventDisplayInfo;
}

interface RozieDayCellTopSlotCtx {
  arg: DayCellInfo;
}

interface RozieDayHeaderSlotCtx {
  arg: DayHeaderInfo;
}

interface RozieSlotHeaderSlotCtx {
  arg: SlotHeaderInfo;
}

interface RozieInlineWeekNumberSlotCtx {
  arg: InlineWeekNumberInfo;
}

interface RozieWeekNumberHeaderSlotCtx {
  arg: WeekNumberHeaderInfo;
}

interface RozieNowIndicatorHeaderSlotCtx {
  arg: NowIndicatorHeaderInfo;
}

interface RozieNowIndicatorLineSlotCtx {
  arg: NowIndicatorLineInfo;
}

interface RozieMoreLinkSlotCtx {
  arg: MoreLinkInfo;
}

interface RozieAllDayHeaderSlotCtx {
  arg: AllDayHeaderInfo;
}

interface RozieNoEventsContentSlotCtx {
  arg: NoEventsInfo;
}

@customElement('rozie-full-calendar')
export default class FullCalendar extends SignalWatcher(LitElement) {
  static styles = css`
:host{display:contents}
.rozie-fullcalendar[data-rozie-s-5589629a] {
  width: 100%;
  font-size: 0.875rem;
}
`;

  /**
   * The event objects rendered on the calendar. Each event is normalized: a missing `title` renders as an empty title (the wrapper never invents one from the event id; an untitled event gets an `aria-label` so it still has an accessible name), and a missing `color` inherits `defaultColor`. Runtime-updatable — changing the array replaces only the events this prop supplied; events from `options.eventSources` or added through the `addEvent` verb are kept.
   */
  @property({ type: Array }) events: any[] = [];
  /**
   * The two-way active view name (`'dayGridMonth'`, `'timeGridWeek'`, `'timeGridDay'`, …) — the sole `model: true` prop. The calendar's own toolbar writes the new view name back through the two-way path, and a consumer write switches the view via `changeView`.
   * @example
   * <rozie-full-calendar .view=${view} @view-change=${…} .events=${events}></rozie-full-calendar>
   */
  @property({ type: String, attribute: 'view' }) _view_attr: string = 'dayGridMonth';
  private _viewControllable = createLitControllableProperty<string>({ host: this, eventName: 'view-change', defaultValue: 'dayGridMonth', initialControlledValue: undefined });
  /**
   * Show the Saturday/Sunday columns. Runtime-updatable via `setOption`.
   */
  @property({ type: Boolean, reflect: true }) weekends: boolean = true;
  /**
   * Allow events to be dragged and resized. Runtime-updatable via `setOption`.
   */
  @property({ type: Boolean, reflect: true }) editable: boolean = true;
  /**
   * Allow date/time-range selection by click-drag. Runtime-updatable via `setOption`.
   */
  @property({ type: Boolean, reflect: true }) selectable: boolean = true;
  /**
   * The calendar height: a pixel number (`480`) or any CSS height FullCalendar accepts (`'auto'`, `'100%'`, `'32rem'`, …). A purely numeric string (`'600'`, e.g. from a static attribute) is treated as pixels. An empty string, `null`, or a number that is not positive falls back to the default `480`. This curated prop wins over `options.height` at mount and after it (`:options` never applies a curated key), so size the calendar through `height` itself. Runtime-updatable via `setOption`.
   */
  @property({ converter: { fromAttribute: rozieNumberOrStringAttr } }) height: string | number = 480;
  /**
   * Fallback event color stamped onto events that omit their own `color`.
   */
  @property({ type: String, reflect: true, attribute: 'default-color' }) defaultColor: string = '#3b82f6';
  /**
   * FullCalendar locale code. Runtime-updatable. A code on its own localizes dates (through `Intl`), but FullCalendar's own strings and week rules (first day, week numbering) come from its locale object, so register that through `options.locales`: `import de from 'fullcalendar/locales/de'`, then `options: { locales: [de] }`. An object locale is an untyped runtime escape hatch — pass it through `setOption` via the imperative handle if needed.
   */
  @property({ type: String, reflect: true }) locale: string = 'en';
  /**
   * First day of the week (`0` = Sunday … `1` = Monday). Leave it unset (`null`, the default) to use the registered locale's first day, e.g. Monday for `de` once `fullcalendar/locales/de` is in `options.locales` (see `locale`; a bare locale code keeps Sunday). Runtime-updatable via `setOption`; setting it back to `null` after mount keeps the last applied day until remount.
   */
  @property({ type: Number, reflect: true, attribute: 'first-day' }) firstDay: number | null = null;
  /**
   * Time-grid slot length in `HH:mm:ss`. Runtime-updatable via `setOption`.
   */
  @property({ type: String, reflect: true, attribute: 'slot-duration' }) slotDuration: string = '00:30:00';
  /**
   * Render the current-time indicator line in time-grid views. Runtime-updatable via `setOption`.
   */
  @property({ type: Boolean, reflect: true, attribute: 'now-indicator' }) nowIndicator: boolean = false;
  /**
   * The toolbar layout (`{ left, center, right }`). A consumer-passed object **fully replaces** the built-in default rather than merging with it. Runtime-updatable via `setOption`.
   */
  @property({ type: Object, attribute: 'header-toolbar' }) headerToolbar: any = {
  left: 'prev,next today',
  center: 'title',
  right: 'dayGridMonth,timeGridWeek,timeGridDay'
};
  /**
   * Long-tail passthrough — an arbitrary bag of FullCalendar options/callbacks the curated surface does not special-case (`businessHours`, `dayMaxEvents`, `*DidMount` hooks, locale objects, …). Curated keys (the props above, `events`, every wrapped callback and filled `*Content` slot) always win: `:options` never overrides them, at mount or later. Runtime-updatable per key via `setOption`, and only for keys whose value actually changed — plain arrays and objects compare by content, so an inline literal re-created on every parent render (an inline `eventSources` list, say) does not refetch. Functions compare by identity. A removed key keeps its last applied value until remount; use `getApi()` for full imperative control. The `plugins` key is the one exception that **merges** with the baked-in defaults instead of overriding them, making the wrapper consumer-extensible. A FullCalendar 7 theme plugin (`fullcalendar/themes/<name>`) in `plugins` replaces the default classic theme; import that theme's CSS yourself. `plugins` applies at mount only (a later change is ignored), so remount the calendar to switch themes (README: Themes and dark mode). A theme registered globally through its `global.js` script bypasses this detection, and classic is then registered as well.
   */
  @property({ type: Object }) options: any = {};
  @query('[data-rozie-ref="__rozieRoot"]') private _ref__rozieRoot!: HTMLElement;
private __rozieWatchInitial_1 = true;
private __rozieFirstUpdateDone = false;
private _portalContainers = new Set<HTMLElement>();
private portals = {
  event: (container: HTMLElement, scope: { arg: EventDisplayInfo }): (() => void) => {
    const tpl = this.event;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-event', '5589629a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  dayCellTop: (container: HTMLElement, scope: { arg: DayCellInfo }): (() => void) => {
    const tpl = this.dayCellTop;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-dayCellTop', '5589629a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  dayHeader: (container: HTMLElement, scope: { arg: DayHeaderInfo }): (() => void) => {
    const tpl = this.dayHeader;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-dayHeader', '5589629a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  slotHeader: (container: HTMLElement, scope: { arg: SlotHeaderInfo }): (() => void) => {
    const tpl = this.slotHeader;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-slotHeader', '5589629a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  inlineWeekNumber: (container: HTMLElement, scope: { arg: InlineWeekNumberInfo }): (() => void) => {
    const tpl = this.inlineWeekNumber;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-inlineWeekNumber', '5589629a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  weekNumberHeader: (container: HTMLElement, scope: { arg: WeekNumberHeaderInfo }): (() => void) => {
    const tpl = this.weekNumberHeader;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-weekNumberHeader', '5589629a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  nowIndicatorHeader: (container: HTMLElement, scope: { arg: NowIndicatorHeaderInfo }): (() => void) => {
    const tpl = this.nowIndicatorHeader;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-nowIndicatorHeader', '5589629a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  nowIndicatorLine: (container: HTMLElement, scope: { arg: NowIndicatorLineInfo }): (() => void) => {
    const tpl = this.nowIndicatorLine;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-nowIndicatorLine', '5589629a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  moreLink: (container: HTMLElement, scope: { arg: MoreLinkInfo }): (() => void) => {
    const tpl = this.moreLink;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-moreLink', '5589629a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  allDayHeader: (container: HTMLElement, scope: { arg: AllDayHeaderInfo }): (() => void) => {
    const tpl = this.allDayHeader;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-allDayHeader', '5589629a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  noEventsContent: (container: HTMLElement, scope: { arg: NoEventsInfo }): (() => void) => {
    const tpl = this.noEventsContent;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-noEventsContent', '5589629a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
};

  @state() private _hasSlotEvent = false;
  @queryAssignedElements({ slot: 'event', flatten: true }) private _slotEventElements!: Element[];
  @property({ attribute: false }) event?: (scope: { arg: EventDisplayInfo }) => unknown;
  @state() private _hasSlotDayCellTop = false;
  @queryAssignedElements({ slot: 'dayCellTop', flatten: true }) private _slotDayCellTopElements!: Element[];
  @property({ attribute: false }) dayCellTop?: (scope: { arg: DayCellInfo }) => unknown;
  @state() private _hasSlotDayHeader = false;
  @queryAssignedElements({ slot: 'dayHeader', flatten: true }) private _slotDayHeaderElements!: Element[];
  @property({ attribute: false }) dayHeader?: (scope: { arg: DayHeaderInfo }) => unknown;
  @state() private _hasSlotSlotHeader = false;
  @queryAssignedElements({ slot: 'slotHeader', flatten: true }) private _slotSlotHeaderElements!: Element[];
  @property({ attribute: false }) slotHeader?: (scope: { arg: SlotHeaderInfo }) => unknown;
  @state() private _hasSlotInlineWeekNumber = false;
  @queryAssignedElements({ slot: 'inlineWeekNumber', flatten: true }) private _slotInlineWeekNumberElements!: Element[];
  @property({ attribute: false }) inlineWeekNumber?: (scope: { arg: InlineWeekNumberInfo }) => unknown;
  @state() private _hasSlotWeekNumberHeader = false;
  @queryAssignedElements({ slot: 'weekNumberHeader', flatten: true }) private _slotWeekNumberHeaderElements!: Element[];
  @property({ attribute: false }) weekNumberHeader?: (scope: { arg: WeekNumberHeaderInfo }) => unknown;
  @state() private _hasSlotNowIndicatorHeader = false;
  @queryAssignedElements({ slot: 'nowIndicatorHeader', flatten: true }) private _slotNowIndicatorHeaderElements!: Element[];
  @property({ attribute: false }) nowIndicatorHeader?: (scope: { arg: NowIndicatorHeaderInfo }) => unknown;
  @state() private _hasSlotNowIndicatorLine = false;
  @queryAssignedElements({ slot: 'nowIndicatorLine', flatten: true }) private _slotNowIndicatorLineElements!: Element[];
  @property({ attribute: false }) nowIndicatorLine?: (scope: { arg: NowIndicatorLineInfo }) => unknown;
  @state() private _hasSlotMoreLink = false;
  @queryAssignedElements({ slot: 'moreLink', flatten: true }) private _slotMoreLinkElements!: Element[];
  @property({ attribute: false }) moreLink?: (scope: { arg: MoreLinkInfo }) => unknown;
  @state() private _hasSlotAllDayHeader = false;
  @queryAssignedElements({ slot: 'allDayHeader', flatten: true }) private _slotAllDayHeaderElements!: Element[];
  @property({ attribute: false }) allDayHeader?: (scope: { arg: AllDayHeaderInfo }) => unknown;
  @state() private _hasSlotNoEventsContent = false;
  @queryAssignedElements({ slot: 'noEventsContent', flatten: true }) private _slotNoEventsContentElements!: Element[];
  @property({ attribute: false }) noEventsContent?: (scope: { arg: NoEventsInfo }) => unknown;
  // Phase 79 Plan 08 (R4) contract for 79-09: the record intake for
  // record-routed slot fills. 79-09's consumer-side emitSlotFiller
  // accumulates an object literal onto the SAME `.rozieSlots=${{ ... }}`
  // open-tag binding; the KEY is the fill's authored (possibly
  // non-identifier) name and the VALUE is a scope-taking render
  // function. `rozieSlots?.[name]` must be checked BEFORE the legacy
  // named function-prop / <slot> fallback (AC-9). Attribute
  // deserialization is disabled — this is a function-valued record,
  // never reflected to/from an HTML attribute.
  @property({ attribute: false }) rozieSlots?: Record<string, (scope: any) => unknown>;

  private _disconnectCleanups: Array<() => void> = [];
  // Re-parenting guard: set true once the deferred teardown has actually
  // run (a genuine un-mount), so a subsequent reconnect knows to re-arm.
  private _rozieTornDown = false;

  private _armListeners(): void {
    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="event"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotEvent = this._slotEventElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="dayCellTop"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotDayCellTop = this._slotDayCellTopElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="dayHeader"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotDayHeader = this._slotDayHeaderElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="slotHeader"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotSlotHeader = this._slotSlotHeaderElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="inlineWeekNumber"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotInlineWeekNumber = this._slotInlineWeekNumberElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="weekNumberHeader"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotWeekNumberHeader = this._slotWeekNumberHeaderElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="nowIndicatorHeader"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotNowIndicatorHeader = this._slotNowIndicatorHeaderElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="nowIndicatorLine"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotNowIndicatorLine = this._slotNowIndicatorLineElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="moreLink"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotMoreLink = this._slotMoreLinkElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="allDayHeader"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotAllDayHeader = this._slotAllDayHeaderElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="noEventsContent"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotNoEventsContent = this._slotNoEventsContentElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }
  }

  connectedCallback(): void {
    // Phase 07.3.1 D-LIT-15 — pre-seed _hasSlot<X> from light DOM so first render isn't deadlocked.
    this._hasSlotEvent = Array.from(this.children).some((el) => el.getAttribute('slot') === 'event');
    this._hasSlotDayCellTop = Array.from(this.children).some((el) => el.getAttribute('slot') === 'dayCellTop');
    this._hasSlotDayHeader = Array.from(this.children).some((el) => el.getAttribute('slot') === 'dayHeader');
    this._hasSlotSlotHeader = Array.from(this.children).some((el) => el.getAttribute('slot') === 'slotHeader');
    this._hasSlotInlineWeekNumber = Array.from(this.children).some((el) => el.getAttribute('slot') === 'inlineWeekNumber');
    this._hasSlotWeekNumberHeader = Array.from(this.children).some((el) => el.getAttribute('slot') === 'weekNumberHeader');
    this._hasSlotNowIndicatorHeader = Array.from(this.children).some((el) => el.getAttribute('slot') === 'nowIndicatorHeader');
    this._hasSlotNowIndicatorLine = Array.from(this.children).some((el) => el.getAttribute('slot') === 'nowIndicatorLine');
    this._hasSlotMoreLink = Array.from(this.children).some((el) => el.getAttribute('slot') === 'moreLink');
    this._hasSlotAllDayHeader = Array.from(this.children).some((el) => el.getAttribute('slot') === 'allDayHeader');
    this._hasSlotNoEventsContent = Array.from(this.children).some((el) => el.getAttribute('slot') === 'noEventsContent');
    super.connectedCallback();
    if (this.hasUpdated && this._rozieTornDown) { this._rozieTornDown = false; this.firstUpdated(); }
  }

  firstUpdated(): void {
    this._rozieTornDown = false;
    adoptDocumentStyles(this);

    if (!this.isConnected) { this._rozieTornDown = true; return; }

    this._armListeners();

    this._disconnectCleanups.push((() => {
      try {
        this.instance?.destroy();
      } finally {
        this.disposeAllPortals();
        this.instance = null;
        this.eventsSource = null;
      }
    }));

    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => this.view)(); untracked(() => { if (this.__rozieWatchInitial_1) { this.__rozieWatchInitial_1 = false; return; } ((v: any) => {
      if (!this.instance || !v) return;
      if (v === this.instance.view.type) return;
      this.suppressViewSync = true;
      this.instance.changeView(v);
    })(__watchVal); }); }));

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
      plugins: this.mergePlugins(this.options?.plugins),
      initialView: this.view,
      weekends: this.weekends,
      editable: this.editable,
      selectable: this.selectable,
      height: this.normalizeHeight(this.height),
      locale: this.locale,
      slotDuration: this.slotDuration,
      nowIndicator: this.nowIndicator,
      // D-02: a consumer-passed headerToolbar fully REPLACES the built-in
      // toolbar; the built-in default lives in the `headerToolbar` prop default.
      headerToolbar: this.headerToolbar,
      eventClick: (info: any) => {
        this.dispatchEvent(new CustomEvent<FullCalendarEventClick>("event-click", {
          detail: {
            event: this.eventRef(info.event),
            jsEvent: info.jsEvent,
            el: info.el
          },
          bubbles: false,
          composed: false
        }));
      },
      dateClick: (info: any) => {
        this.dispatchEvent(new CustomEvent<FullCalendarDateClick>("date-click", {
          detail: {
            date: info.date,
            dateStr: info.dateStr,
            allDay: info.allDay,
            dayEl: info.dayEl,
            jsEvent: info.jsEvent
          },
          bubbles: false,
          composed: false
        }));
      },
      eventDrop: (info: any) => {
        this.dispatchEvent(new CustomEvent<FullCalendarEventDrop>("event-drop", {
          detail: {
            event: this.eventRef(info.event),
            oldEvent: this.eventRef(info.oldEvent),
            delta: info.delta,
            revert: info.revert
          },
          bubbles: false,
          composed: false
        }));
      },
      select: (info: any) => {
        this.dispatchEvent(new CustomEvent<FullCalendarSelection>("select", {
          detail: {
            start: info.start,
            end: info.end,
            startStr: info.startStr,
            endStr: info.endStr,
            allDay: info.allDay
          },
          bubbles: false,
          composed: false
        }));
      },
      eventResize: (info: any) => {
        this.dispatchEvent(new CustomEvent<FullCalendarEventResize>("event-resize", {
          detail: {
            event: this.eventRef(info.event),
            oldEvent: this.eventRef(info.oldEvent),
            startDelta: info.startDelta,
            endDelta: info.endDelta,
            revert: info.revert
          },
          bubbles: false,
          composed: false
        }));
      },
      datesSet: (info: any) => {
        this.dispatchEvent(new CustomEvent<FullCalendarDatesSet>("dates-set", {
          detail: {
            start: info.start,
            end: info.end,
            view: info.view.type
          },
          bubbles: false,
          composed: false
        }));
      },
      eventMouseEnter: (info: any) => {
        this.dispatchEvent(new CustomEvent<FullCalendarEventPointer>("event-mouse-enter", {
          detail: {
            event: this.eventRef(info.event),
            jsEvent: info.jsEvent,
            el: info.el
          },
          bubbles: false,
          composed: false
        }));
      },
      eventMouseLeave: (info: any) => {
        this.dispatchEvent(new CustomEvent<FullCalendarEventPointer>("event-mouse-leave", {
          detail: {
            event: this.eventRef(info.event),
            jsEvent: info.jsEvent,
            el: info.el
          },
          bubbles: false,
          composed: false
        }));
      },
      unselect: (info: any) => {
        this.dispatchEvent(new CustomEvent<FullCalendarUnselect>("unselect", {
          detail: {
            jsEvent: info.jsEvent
          },
          bubbles: false,
          composed: false
        }));
      },
      loading: (isLoading: any) => {
        // FullCalendar's `loading` callback receives a bare boolean (not an info
        // object) — normalize to the structured `{ isLoading }` payload shape.
        this.dispatchEvent(new CustomEvent<FullCalendarLoading>("loading", {
          detail: {
            isLoading
          },
          bubbles: false,
          composed: false
        }));
      },
      eventsSet: (events: any) => {
        // `eventsSet` receives the array of current EventApi objects — map each to
        // the normalized floor shape for persistence/sync consumers.
        this.dispatchEvent(new CustomEvent<FullCalendarEventsSet>("events-set", {
          detail: {
            events: events.map(this.eventRef)
          },
          bubbles: false,
          composed: false
        }));
      },
      viewDidMount: (info: any) => {
        // viewDidMount fires both on initial mount AND on changeView calls.
        // Same round-trip guard pattern as Flatpickr / LeafletMap.
        if (this.suppressViewSync) {
          this.suppressViewSync = false;
          return;
        }
        if (info.view.type !== this.view) this._viewControllable.write(info.view.type);
      },
      eventDidMount: (info: any) => {
        // Every event is focusable (the wrapper always handles eventClick), so an
        // untitled one needs an accessible name. A consumer's own
        // `options.eventDidMount` still runs, read live so updates apply.
        if (!info.event.title && info.el && !info.el.hasAttribute('aria-label')) {
          info.el.setAttribute('aria-label', info.timeText ? `Untitled event, ${info.timeText}` : 'Untitled event');
        }
        const own = this.options?.eventDidMount;
        if (typeof own === 'function') own(info);
      }
    };
    // Unset (null) keeps the locale's own first day. Never pass the key empty:
    // FullCalendar's Number refiner would turn `undefined` into NaN.
    if (typeof this.firstDay === 'number') curated.firstDay = this.firstDay;

    // The *WillUnmount hook paired with a filled slot: run the consumer's own
    // `options.<hook>` first, so it still sees the cell's slot content intact,
    // then dispose the cell's fills (in `finally`, so a throwing consumer hook
    // cannot leak them). Defined inside $onMount so the consumer hook is read
    // live, like eventDidMount above.
    const unmountHook = (slot: any, hook: any) => (info: any) => {
      try {
        const own = this.options?.[hook];
        if (typeof own === 'function') own(info);
      } finally {
        this.disposePortalsWithin(info.el, slot);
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
    if (this.event !== undefined) {
      curated.eventContent = (arg: any) => this.mountPortal('event', (node: any) => this.portals.event(node, {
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
    if (this.dayCellTop !== undefined) {
      curated.dayCellTopContent = (arg: any) => this.mountPortal('dayCellTop', (node: any) => this.portals.dayCellTop(node, {
        arg
      }));
      curated.dayCellWillUnmount = unmountHook('dayCellTop', 'dayCellWillUnmount');
    }
    if (this.dayHeader !== undefined) {
      curated.dayHeaderContent = (arg: any) => this.mountPortal('dayHeader', (node: any) => this.portals.dayHeader(node, {
        arg
      }));
      curated.dayHeaderWillUnmount = unmountHook('dayHeader', 'dayHeaderWillUnmount');
    }
    if (this.slotHeader !== undefined) {
      curated.slotHeaderContent = (arg: any) => this.mountPortal('slotHeader', (node: any) => this.portals.slotHeader(node, {
        arg
      }));
      curated.slotHeaderWillUnmount = unmountHook('slotHeader', 'slotHeaderWillUnmount');
    }
    if (this.inlineWeekNumber !== undefined) {
      curated.inlineWeekNumberContent = (arg: any) => this.mountPortal('inlineWeekNumber', (node: any) => this.portals.inlineWeekNumber(node, {
        arg
      }));
      curated.inlineWeekNumberWillUnmount = unmountHook('inlineWeekNumber', 'inlineWeekNumberWillUnmount');
    }
    if (this.weekNumberHeader !== undefined) {
      curated.weekNumberHeaderContent = (arg: any) => this.mountPortal('weekNumberHeader', (node: any) => this.portals.weekNumberHeader(node, {
        arg
      }));
      curated.weekNumberHeaderWillUnmount = unmountHook('weekNumberHeader', 'weekNumberHeaderWillUnmount');
    }
    if (this.nowIndicatorHeader !== undefined) {
      curated.nowIndicatorHeaderContent = (arg: any) => this.mountPortal('nowIndicatorHeader', (node: any) => this.portals.nowIndicatorHeader(node, {
        arg
      }));
      curated.nowIndicatorHeaderWillUnmount = unmountHook('nowIndicatorHeader', 'nowIndicatorHeaderWillUnmount');
    }
    if (this.nowIndicatorLine !== undefined) {
      curated.nowIndicatorLineContent = (arg: any) => this.mountPortal('nowIndicatorLine', (node: any) => this.portals.nowIndicatorLine(node, {
        arg
      }));
      curated.nowIndicatorLineWillUnmount = unmountHook('nowIndicatorLine', 'nowIndicatorLineWillUnmount');
    }
    if (this.moreLink !== undefined) {
      curated.moreLinkContent = (arg: any) => this.mountPortal('moreLink', (node: any) => this.portals.moreLink(node, {
        arg
      }));
      curated.moreLinkWillUnmount = unmountHook('moreLink', 'moreLinkWillUnmount');
    }
    if (this.allDayHeader !== undefined) {
      curated.allDayHeaderContent = (arg: any) => this.mountPortal('allDayHeader', (node: any) => this.portals.allDayHeader(node, {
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
    if (this.noEventsContent !== undefined) {
      curated.noEventsContent = (arg: any) => this.mountPortal('noEventsContent', (node: any) => this.portals.noEventsContent(node, {
        arg
      }));
      curated.noEventsWillUnmount = unmountHook('noEventsContent', 'noEventsWillUnmount');
    }

    // `events` is curated too: the prop owns its own event source (below), so an
    // `options.events` is ignored, exactly as before.
    this.curatedKeys = new Set([...Object.keys(curated), 'events']);
    const passthrough = Object.fromEntries(Object.entries(this.options ?? {}).filter(([k]: any) => !this.curatedKeys.has(k)));
    this.appliedOptions = new Map(Object.entries(passthrough));
    this.instance = new Calendar(this._ref__rozieRoot, {
      ...passthrough,
      ...curated
    });
    this.eventsSource = this.instance.addEventSource(this.events.map(this.normalizeEvent));
    this.instance.render();
    // destroy() first: it fires the cells' *WillUnmount hooks, and a consumer's
    // own `options.<hook>WillUnmount` must still see intact slot content. Then
    // dispose whatever is left (disposePortal reports a throwing fill, so this
    // cannot throw).
  }

  updated(changedProperties: Map<string, unknown>): void {
    if (this.__rozieFirstUpdateDone && (changedProperties.has('events'))) { const __watchVal = (() => this.events)(); ((v: any) => {
      if (!this.instance) return;
      this.eventsSource?.remove();
      this.eventsSource = this.instance.addEventSource((v ?? []).map(this.normalizeEvent));
    })(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('weekends'))) { const __watchVal = (() => this.weekends)(); ((v: any) => this.instance?.setOption('weekends', v))(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('editable'))) { const __watchVal = (() => this.editable)(); ((v: any) => this.instance?.setOption('editable', v))(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('selectable'))) { const __watchVal = (() => this.selectable)(); ((v: any) => this.instance?.setOption('selectable', v))(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('height'))) { const __watchVal = (() => this.height)(); ((v: any) => this.instance?.setOption('height', this.normalizeHeight(v)))(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('locale'))) { const __watchVal = (() => this.locale)(); ((v: any) => this.instance?.setOption('locale', v))(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('firstDay'))) { const __watchVal = (() => this.firstDay)(); ((v: any) => {
      if (!this.instance || typeof v !== 'number') return;
      this.curatedKeys.add('firstDay');
      this.instance.setOption('firstDay', v);
    })(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('slotDuration'))) { const __watchVal = (() => this.slotDuration)(); ((v: any) => this.instance?.setOption('slotDuration', v))(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('nowIndicator'))) { const __watchVal = (() => this.nowIndicator)(); ((v: any) => this.instance?.setOption('nowIndicator', v))(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('headerToolbar'))) { const __watchVal = (() => this.headerToolbar)(); ((v: any) => this.instance?.setOption('headerToolbar', v))(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('options'))) { const __watchVal = (() => this.options)(); ((v: any) => {
      if (!this.instance || !v) return;
      for (const k in v) {
        if (this.curatedKeys.has(k)) continue;
        if (this.sameOptionValue(this.appliedOptions.get(k), v[k])) continue;
        this.appliedOptions.set(k, v[k]);
        this.instance.setOption(k, v[k]);
      }
    })(__watchVal); }
    this.__rozieFirstUpdateDone = true;
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    queueMicrotask(() => {
      if (this.isConnected || this._rozieTornDown) return;
      this._rozieTornDown = true;
      for (const container of this._portalContainers) render(nothing, container);
      this._portalContainers.clear();
      for (const fn of this._disconnectCleanups) fn();
      this._disconnectCleanups = [];
      this.__rozieWatchInitial_1 = true;
    });
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    super.attributeChangedCallback(name, old, value);
    if (name === 'view') this._viewControllable.notifyAttributeChange(value as unknown as string);
  }

  render() {
    return html`<div class="rozie-fullcalendar" data-rozie-ref="__rozieRoot" data-rozie-s-5589629a></div><slot name="event"></slot><slot name="dayCellTop"></slot><slot name="dayHeader"></slot><slot name="slotHeader"></slot><slot name="inlineWeekNumber"></slot><slot name="weekNumberHeader"></slot><slot name="nowIndicatorHeader"></slot><slot name="nowIndicatorLine"></slot><slot name="moreLink"></slot><slot name="allDayHeader"></slot><slot name="noEventsContent"></slot>`;
  }

  instance: any = null;

  suppressViewSync = false;

  // The event source the `events` prop owns. Reconciling replaces only this
  // source, so events from `options.eventSources` or the `addEvent` verb survive.
  eventsSource: any = null;

  // Keys the wrapper itself sets (curated props, wrapped callbacks, filled
  // *Content slots). `:options` never overrides them, at mount or at runtime.
  curatedKeys = new Set();

  // The `:options` values last handed to FullCalendar, per key, so the runtime
  // reconcile only calls setOption for keys whose value actually changed.
  appliedOptions = new Map();

  // Every portal slot fill the wrapper has mounted and not yet disposed, keyed by
  // the engine-owned container node. FullCalendar ignores a `dispose` returned
  // from a *Content hook, so the wrapper disposes these itself (see below).
  livePortals = new Map();

  sweepQueued = false;

  PLUGINS = [dayGridPlugin, timeGridPlugin, interactionPlugin];

  // The plugin list for `new Calendar`: the baked-in views + interaction, the
  // default classic theme, then the consumer's `:options.plugins`. A consumer
  // theme plugin (v7 names them `theme-<name>`: theme-monarch, theme-forma, …)
  // replaces classic, so two themes never stamp classes on the same calendar.
  mergePlugins = (consumer: any) => {
  const extra = Array.isArray(consumer) ? consumer : [];
  const hasTheme = extra.some((p: any) => typeof p?.name === 'string' && p.name.startsWith('theme-'));
  return [...this.PLUGINS, ...(hasTheme ? [] : [classicTheme]), ...extra];
};

  // Mirrors the `height` prop default.
  DEFAULT_HEIGHT = 480;

  // A purely numeric string height ('600') means pixels. Needed because a static
  // Vue/Angular/Lit attribute arrives as a string, and Lit's String converter (see
  // the height prop) would otherwise regress `height="600"`, which the old Number
  // converter turned into 600. Any other CSS height ('auto', '100%', '32rem')
  // passes through. An empty string, null/undefined, or a non-positive number
  // falls back to the default so every target sizes the calendar the same way.
  normalizeHeight = (h: any) => {
  let v = h;
  if (typeof v === 'string') {
    const t = v.trim();
    if (t === '') return this.DEFAULT_HEIGHT;
    if (/^\d+(\.\d+)?$/.test(t)) v = Number(t);else return t;
  }
  if (typeof v !== 'number' || !(v > 0)) return this.DEFAULT_HEIGHT;
  return v;
};

  normalizeEvent = (e: any) => {
  // Object spread — common reconcile shape: pass user props through, normalize
  // the title to a string WITHOUT inventing text (internal ids must never
  // render), and honor the wrapper's defaultColor only when the event omits one.
  return {
    ...e,
    title: e.title || '',
    color: e.color || this.defaultColor
  };
};

  // The normalized event ref every payload carries. `extendedProps` is passed by
  // reference (FullCalendar's own frozen object), never copied.
  eventRef = (e: any) => ({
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
  sameOptionValue = (a: any, b: any) => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!this.sameOptionValue(a[i], b[i])) return false;
    return true;
  }
  const isPlain = (o: any) => o !== null && typeof o === 'object' && (Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null);
  if (isPlain(a) && isPlain(b)) {
    const ka = Object.keys(a);
    if (ka.length !== Object.keys(b).length) return false;
    for (const k of ka as any) if (!(k in b) || !this.sameOptionValue(a[k], b[k])) return false;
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
  disposePortal = (node: any) => {
  const entry = this.livePortals.get(node);
  if (!entry) return;
  this.livePortals.delete(node);
  try {
    entry.dispose();
  } catch (err: any) {
    console.error(err);
  }
};

  sweepDetachedPortals = () => {
  this.sweepQueued = false;
  for (const node of [...this.livePortals.keys()] as any) {
    if (!node.parentNode) this.disposePortal(node);
  }
};

  // `render` is the slot's own static `$portals.<name>` call: the emitter lowers
  // only static member access on `$portals`, so the slot is not passed by name
  // there. `slot` only tags the entry for disposePortalsWithin.
  mountPortal = (slot: any, render: any) => {
  const node = document.createElement('div');
  this.livePortals.set(node, {
    slot,
    dispose: render(node)
  });
  if (!this.sweepQueued) {
    this.sweepQueued = true;
    queueMicrotask(this.sweepDetachedPortals);
  }
  return {
    domNodes: [node]
  };
};

  disposePortalsWithin = (el: any, slot: any) => {
  if (!el) return;
  for (const [node, entry] of [...this.livePortals] as any) {
    if (entry.slot === slot && el.contains(node)) this.disposePortal(node);
  }
};

  disposeAllPortals = () => {
  for (const node of [...this.livePortals.keys()] as any) this.disposePortal(node);
};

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
  getApi(): Calendar | null;
  getApi() {
    return this.instance;
  }

  changeView(viewType: string, dateOrRange?: DateRangeInput | DateInput): void;
  changeView(...a: any[]) {
    return this.instance?.changeView(...a);
  }

  // Normalized like the `events` prop (title, defaultColor).
  addEvent(event: EventInput, source?: EventSourceApi | string | boolean): EventApi | null | undefined;
  addEvent(event: any, source: any) {
    return this.instance?.addEvent(this.normalizeEvent(event), source);
  }

  removeEvent(id: string): void;
  removeEvent(id: any) {
    this.instance?.getEventById(id)?.remove();
  }

  today(): void;
  today() {
    this.instance?.today();
  }

  prev(): void;
  prev() {
    this.instance?.prev();
  }

  next(): void;
  next() {
    this.instance?.next();
  }

  gotoDate(date: DateInput): void;
  gotoDate(...a: any[]) {
    this.instance?.gotoDate(...a);
  }

  getDate(): Date | null;
  getDate() {
    return this.instance ? this.instance.getDate() : null;
  }

  getEvents(): EventApi[];
  getEvents() {
    return this.instance ? this.instance.getEvents() : [];
  }

  scrollToTime(time: DurationInput): void;
  scrollToTime(...a: any[]) {
    this.instance?.scrollToTime(...a);
  }

  /**
   * @deprecated No-op since FullCalendar 7, which resizes itself; will be removed.
   * FullCalendar 7 dropped `Calendar.updateSize` (it observes its own container),
   * so the verb is kept only so existing callers do not throw.
   */
  updateSize(): void;
  updateSize() {}

  prevYear(): void;
  prevYear() {
    this.instance?.prevYear();
  }

  nextYear(): void;
  nextYear() {
    this.instance?.nextYear();
  }

  selectRange(dateOrSpan: DateInput | DateSpanInput, end?: DateInput): void;
  selectRange(...a: any[]) {
    this.instance?.select(...a);
  }

  clearSelection(): void;
  clearSelection() {
    this.instance?.unselect();
  }

  get view(): string { return this._viewControllable.read(); }
  set view(v: string) { this._viewControllable.notifyPropertyWrite(v); }

  addEventListener<K extends keyof RozieFullCalendarEventMap>(type: K, listener: (this: FullCalendar, ev: RozieFullCalendarEventMap[K]) => any, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, listener, options);
  }
  removeEventListener<K extends keyof RozieFullCalendarEventMap>(type: K, listener: (this: FullCalendar, ev: RozieFullCalendarEventMap[K]) => any, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void {
    super.removeEventListener(type, listener, options);
  }
}
