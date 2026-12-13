import { Component, ContentChild, DestroyRef, ElementRef, EmbeddedViewRef, NgZone, Renderer2, TemplateRef, ViewContainerRef, ViewEncapsulation, computed, contentChild, contentChildren, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RozieSlot, rozieModel } from '@rozie/runtime-angular';

import { Calendar } from 'fullcalendar';
import dayGridPlugin from 'fullcalendar/daygrid';
import timeGridPlugin from 'fullcalendar/timegrid';
import interactionPlugin from 'fullcalendar/interaction';
import classicTheme from 'fullcalendar/themes/classic';
// FullCalendar 7 injects no CSS. Its three sheets (skeleton, classic theme,
// classic palette) stay external so the consumer's bundler resolves them; the
// Angular leaf omits them and Angular apps add them to their global styles (see
// the header comment).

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

interface EventCtx {
  $implicit: { arg: EventDisplayInfo };
  arg: EventDisplayInfo;
}

interface DayCellTopCtx {
  $implicit: { arg: DayCellInfo };
  arg: DayCellInfo;
}

interface DayHeaderCtx {
  $implicit: { arg: DayHeaderInfo };
  arg: DayHeaderInfo;
}

interface SlotHeaderCtx {
  $implicit: { arg: SlotHeaderInfo };
  arg: SlotHeaderInfo;
}

interface InlineWeekNumberCtx {
  $implicit: { arg: InlineWeekNumberInfo };
  arg: InlineWeekNumberInfo;
}

interface WeekNumberHeaderCtx {
  $implicit: { arg: WeekNumberHeaderInfo };
  arg: WeekNumberHeaderInfo;
}

interface NowIndicatorHeaderCtx {
  $implicit: { arg: NowIndicatorHeaderInfo };
  arg: NowIndicatorHeaderInfo;
}

interface NowIndicatorLineCtx {
  $implicit: { arg: NowIndicatorLineInfo };
  arg: NowIndicatorLineInfo;
}

interface MoreLinkCtx {
  $implicit: { arg: MoreLinkInfo };
  arg: MoreLinkInfo;
}

interface AllDayHeaderCtx {
  $implicit: { arg: AllDayHeaderInfo };
  arg: AllDayHeaderInfo;
}

interface NoEventsContentCtx {
  $implicit: { arg: NoEventsInfo };
  arg: NoEventsInfo;
}

@Component({
  selector: 'rozie-full-calendar',
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `

    <div class="rozie-fullcalendar" #__rozieRoot></div>












    <ng-container #rozie_portalAnchor></ng-container>
  `,
  styles: [`
    :host(rozie-full-calendar) { display: contents; }
    .rozie-fullcalendar {
      width: 100%;
      font-size: 0.875rem;
    }
  `],
})
export class FullCalendar {
  private __rozieNgZone = inject(NgZone);
  /**
   * The event objects rendered on the calendar. Each event is normalized: a missing `title` renders as an empty title (the wrapper never invents one from the event id; an untitled event gets an `aria-label` so it still has an accessible name), and a missing `color` inherits `defaultColor`. Runtime-updatable — changing the array replaces only the events this prop supplied; events from `options.eventSources` or added through the `addEvent` verb are kept.
   */
  events: import('@angular/core').InputSignal<any[]> = input<any[]>((() => [])());
  /**
   * The two-way active view name (`'dayGridMonth'`, `'timeGridWeek'`, `'timeGridDay'`, …) — the sole `model: true` prop. The calendar's own toolbar writes the new view name back through the two-way path, and a consumer write switches the view via `changeView`.
   * @example
   * <rozie-full-calendar [(view)]="view" [events]="events" />
   */
  readonly __rozieModelIn_view: import('@angular/core').InputSignal<string | undefined> = input<string | undefined>(undefined, { alias: 'view' });
  viewChange: import('@angular/core').OutputEmitterRef<string> = output<string>();
  view: import('@angular/core').ModelSignal<string> = rozieModel<string, import('@angular/core').ModelSignal<string>>(this.__rozieModelIn_view, this.viewChange, 'dayGridMonth', { signal, computed, untracked });
  /**
   * Show the Saturday/Sunday columns. Runtime-updatable via `setOption`.
   */
  weekends: import('@angular/core').InputSignal<boolean> = input<boolean>(true);
  /**
   * Allow events to be dragged and resized. Runtime-updatable via `setOption`.
   */
  editable: import('@angular/core').InputSignal<boolean> = input<boolean>(true);
  /**
   * Allow date/time-range selection by click-drag. Runtime-updatable via `setOption`.
   */
  selectable: import('@angular/core').InputSignal<boolean> = input<boolean>(true);
  /**
   * The calendar height: a pixel number (`480`) or any CSS height FullCalendar accepts (`'auto'`, `'100%'`, `'32rem'`, …). A purely numeric string (`'600'`, e.g. from a static attribute) is treated as pixels. An empty string, `null`, or a number that is not positive falls back to the default `480`. This curated prop wins over `options.height` at mount and after it (`:options` never applies a curated key), so size the calendar through `height` itself. Runtime-updatable via `setOption`.
   */
  height: import('@angular/core').InputSignal<string | number> = input<string | number>(480);
  /**
   * Fallback event color stamped onto events that omit their own `color`.
   */
  defaultColor: import('@angular/core').InputSignal<string> = input<string>('#3b82f6');
  /**
   * FullCalendar locale code. Runtime-updatable. A code on its own localizes dates (through `Intl`), but FullCalendar's own strings and week rules (first day, week numbering) come from its locale object, so register that through `options.locales`: `import de from 'fullcalendar/locales/de'`, then `options: { locales: [de] }`. An object locale is an untyped runtime escape hatch — pass it through `setOption` via the imperative handle if needed.
   */
  locale: import('@angular/core').InputSignal<string> = input<string>('en');
  /**
   * First day of the week (`0` = Sunday … `1` = Monday). Leave it unset (`null`, the default) to use the registered locale's first day, e.g. Monday for `de` once `fullcalendar/locales/de` is in `options.locales` (see `locale`; a bare locale code keeps Sunday). Runtime-updatable via `setOption`; setting it back to `null` after mount keeps the last applied day until remount.
   */
  firstDay: import('@angular/core').InputSignal<number | null> = input<number | null>(null);
  /**
   * Time-grid slot length in `HH:mm:ss`. Runtime-updatable via `setOption`.
   */
  slotDuration: import('@angular/core').InputSignal<string> = input<string>('00:30:00');
  /**
   * Render the current-time indicator line in time-grid views. Runtime-updatable via `setOption`.
   */
  nowIndicator: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * The toolbar layout (`{ left, center, right }`). A consumer-passed object **fully replaces** the built-in default rather than merging with it. Runtime-updatable via `setOption`.
   */
  headerToolbar: import('@angular/core').InputSignal<Record<string, any>> = input<Record<string, any>>((() => ({
    left: 'prev,next today',
    center: 'title',
    right: 'dayGridMonth,timeGridWeek,timeGridDay'
  }))());
  /**
   * Long-tail passthrough — an arbitrary bag of FullCalendar options/callbacks the curated surface does not special-case (`businessHours`, `dayMaxEvents`, `*DidMount` hooks, locale objects, …). Curated keys (the props above, `events`, every wrapped callback and filled `*Content` slot) always win: `:options` never overrides them, at mount or later. Runtime-updatable per key via `setOption`, and only for keys whose value actually changed — plain arrays and objects compare by content, so an inline literal re-created on every parent render (an inline `eventSources` list, say) does not refetch. Functions compare by identity. A removed key keeps its last applied value until remount; use `getApi()` for full imperative control. The `plugins` key is the one exception that **merges** with the baked-in defaults instead of overriding them, making the wrapper consumer-extensible. A FullCalendar 7 theme plugin (`fullcalendar/themes/<name>`) in `plugins` replaces the default classic theme; import that theme's CSS yourself. `plugins` applies at mount only (a later change is ignored), so remount the calendar to switch themes (README: Themes and dark mode). A theme registered globally through its `global.js` script bypasses this detection, and classic is then registered as well.
   */
  options: import('@angular/core').InputSignal<Record<string, any>> = input<Record<string, any>>((() => ({}))());
  __rozieRoot = viewChild<ElementRef<HTMLDivElement>>('__rozieRoot');
  eventClick: import('@angular/core').OutputEmitterRef<FullCalendarEventClick> = output<FullCalendarEventClick>();
  dateClick: import('@angular/core').OutputEmitterRef<FullCalendarDateClick> = output<FullCalendarDateClick>();
  eventDrop: import('@angular/core').OutputEmitterRef<FullCalendarEventDrop> = output<FullCalendarEventDrop>();
  select: import('@angular/core').OutputEmitterRef<FullCalendarSelection> = output<FullCalendarSelection>();
  eventResize: import('@angular/core').OutputEmitterRef<FullCalendarEventResize> = output<FullCalendarEventResize>();
  datesSet: import('@angular/core').OutputEmitterRef<FullCalendarDatesSet> = output<FullCalendarDatesSet>();
  eventMouseEnter: import('@angular/core').OutputEmitterRef<FullCalendarEventPointer> = output<FullCalendarEventPointer>();
  eventMouseLeave: import('@angular/core').OutputEmitterRef<FullCalendarEventPointer> = output<FullCalendarEventPointer>();
  unselect: import('@angular/core').OutputEmitterRef<FullCalendarUnselect> = output<FullCalendarUnselect>();
  loading: import('@angular/core').OutputEmitterRef<FullCalendarLoading> = output<FullCalendarLoading>();
  eventsSet: import('@angular/core').OutputEmitterRef<FullCalendarEventsSet> = output<FullCalendarEventsSet>();
  private __rozieNativeEventGuard = ((host: HTMLElement, renderer: Renderer2) => ['select'].map((type) => renderer.listen(host, type, (e: Event) => { if (e.target !== host) e.stopImmediatePropagation(); })))(inject(ElementRef).nativeElement, inject(Renderer2));
  @ContentChild('event', { read: TemplateRef }) eventTpl?: TemplateRef<EventCtx>;
  @ContentChild('dayCellTop', { read: TemplateRef }) dayCellTopTpl?: TemplateRef<DayCellTopCtx>;
  @ContentChild('dayHeader', { read: TemplateRef }) dayHeaderTpl?: TemplateRef<DayHeaderCtx>;
  @ContentChild('slotHeader', { read: TemplateRef }) slotHeaderTpl?: TemplateRef<SlotHeaderCtx>;
  @ContentChild('inlineWeekNumber', { read: TemplateRef }) inlineWeekNumberTpl?: TemplateRef<InlineWeekNumberCtx>;
  @ContentChild('weekNumberHeader', { read: TemplateRef }) weekNumberHeaderTpl?: TemplateRef<WeekNumberHeaderCtx>;
  @ContentChild('nowIndicatorHeader', { read: TemplateRef }) nowIndicatorHeaderTpl?: TemplateRef<NowIndicatorHeaderCtx>;
  @ContentChild('nowIndicatorLine', { read: TemplateRef }) nowIndicatorLineTpl?: TemplateRef<NowIndicatorLineCtx>;
  @ContentChild('moreLink', { read: TemplateRef }) moreLinkTpl?: TemplateRef<MoreLinkCtx>;
  @ContentChild('allDayHeader', { read: TemplateRef }) allDayHeaderTpl?: TemplateRef<AllDayHeaderCtx>;
  @ContentChild('noEventsContent', { read: TemplateRef }) noEventsContentTpl?: TemplateRef<NoEventsContentCtx>;
  templates: import('@angular/core').InputSignal<Record<string, TemplateRef<unknown>> | undefined> = input<Record<string, TemplateRef<unknown>> | undefined>(undefined);
  __rozieFills = contentChildren(RozieSlot, { descendants: true });
  __rozieFillMap = computed(() => {
    const map = Object.create(null) as Record<string, TemplateRef<unknown>>;
    for (const f of this.__rozieFills()) {
      const k = f.rozieSlot();
      if (k == null) continue;
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      map[k === '' ? 'defaultSlot' : k] = f.templateRef;
    }
    return map;
  });
  private _portalViews = new Set<EmbeddedViewRef<unknown>>();
  private _portalAnchor = viewChild('rozie_portalAnchor', { read: ViewContainerRef });
  private _eventTpl = contentChild('event', { read: TemplateRef });
  private _dayCellTopTpl = contentChild('dayCellTop', { read: TemplateRef });
  private _dayHeaderTpl = contentChild('dayHeader', { read: TemplateRef });
  private _slotHeaderTpl = contentChild('slotHeader', { read: TemplateRef });
  private _inlineWeekNumberTpl = contentChild('inlineWeekNumber', { read: TemplateRef });
  private _weekNumberHeaderTpl = contentChild('weekNumberHeader', { read: TemplateRef });
  private _nowIndicatorHeaderTpl = contentChild('nowIndicatorHeader', { read: TemplateRef });
  private _nowIndicatorLineTpl = contentChild('nowIndicatorLine', { read: TemplateRef });
  private _moreLinkTpl = contentChild('moreLink', { read: TemplateRef });
  private _allDayHeaderTpl = contentChild('allDayHeader', { read: TemplateRef });
  private _noEventsContentTpl = contentChild('noEventsContent', { read: TemplateRef });
  private portals = {
    event: (container: HTMLElement, scope: { arg: EventDisplayInfo }): (() => void) => {
      const tpl = this._eventTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-event', '5589629a');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        view.destroy();
      };
      });
    },
    dayCellTop: (container: HTMLElement, scope: { arg: DayCellInfo }): (() => void) => {
      const tpl = this._dayCellTopTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-dayCellTop', '5589629a');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        view.destroy();
      };
      });
    },
    dayHeader: (container: HTMLElement, scope: { arg: DayHeaderInfo }): (() => void) => {
      const tpl = this._dayHeaderTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-dayHeader', '5589629a');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        view.destroy();
      };
      });
    },
    slotHeader: (container: HTMLElement, scope: { arg: SlotHeaderInfo }): (() => void) => {
      const tpl = this._slotHeaderTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-slotHeader', '5589629a');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        view.destroy();
      };
      });
    },
    inlineWeekNumber: (container: HTMLElement, scope: { arg: InlineWeekNumberInfo }): (() => void) => {
      const tpl = this._inlineWeekNumberTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-inlineWeekNumber', '5589629a');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        view.destroy();
      };
      });
    },
    weekNumberHeader: (container: HTMLElement, scope: { arg: WeekNumberHeaderInfo }): (() => void) => {
      const tpl = this._weekNumberHeaderTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-weekNumberHeader', '5589629a');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        view.destroy();
      };
      });
    },
    nowIndicatorHeader: (container: HTMLElement, scope: { arg: NowIndicatorHeaderInfo }): (() => void) => {
      const tpl = this._nowIndicatorHeaderTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-nowIndicatorHeader', '5589629a');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        view.destroy();
      };
      });
    },
    nowIndicatorLine: (container: HTMLElement, scope: { arg: NowIndicatorLineInfo }): (() => void) => {
      const tpl = this._nowIndicatorLineTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-nowIndicatorLine', '5589629a');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        view.destroy();
      };
      });
    },
    moreLink: (container: HTMLElement, scope: { arg: MoreLinkInfo }): (() => void) => {
      const tpl = this._moreLinkTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-moreLink', '5589629a');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        view.destroy();
      };
      });
    },
    allDayHeader: (container: HTMLElement, scope: { arg: AllDayHeaderInfo }): (() => void) => {
      const tpl = this._allDayHeaderTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-allDayHeader', '5589629a');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        view.destroy();
      };
      });
    },
    noEventsContent: (container: HTMLElement, scope: { arg: NoEventsInfo }): (() => void) => {
      const tpl = this._noEventsContentTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-noEventsContent', '5589629a');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
        view.destroy();
      };
      });
    },
  };
  private __rozieDestroyRef = inject(DestroyRef);
  private __rozieWatchInitial_0 = true;
  private __rozieWatchInitial_1 = true;
  private __rozieWatchInitial_2 = true;
  private __rozieWatchInitial_3 = true;
  private __rozieWatchInitial_4 = true;
  private __rozieWatchInitial_5 = true;
  private __rozieWatchInitial_6 = true;
  private __rozieWatchInitial_7 = true;
  private __rozieWatchInitial_8 = true;
  private __rozieWatchInitial_9 = true;
  private __rozieWatchInitial_10 = true;
  private __rozieWatchInitial_11 = true;

  constructor() {
    effect(() => { const __watchVal = (() => this.events())(); untracked(() => { if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (!this.instance) return;
      this.eventsSource?.remove();
      this.eventsSource = this.instance.addEventSource((v ?? []).map(this.normalizeEvent));
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.view())(); untracked(() => { if (this.__rozieWatchInitial_1) { this.__rozieWatchInitial_1 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (!this.instance || !v) return;
      if (v === this.instance.view.type) return;
      this.suppressViewSync = true;
      this.instance.changeView(v);
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.weekends())(); untracked(() => { if (this.__rozieWatchInitial_2) { this.__rozieWatchInitial_2 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => this.instance?.setOption('weekends', v))(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.editable())(); untracked(() => { if (this.__rozieWatchInitial_3) { this.__rozieWatchInitial_3 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => this.instance?.setOption('editable', v))(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.selectable())(); untracked(() => { if (this.__rozieWatchInitial_4) { this.__rozieWatchInitial_4 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => this.instance?.setOption('selectable', v))(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.height())(); untracked(() => { if (this.__rozieWatchInitial_5) { this.__rozieWatchInitial_5 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => this.instance?.setOption('height', this.normalizeHeight(v)))(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.locale())(); untracked(() => { if (this.__rozieWatchInitial_6) { this.__rozieWatchInitial_6 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => this.instance?.setOption('locale', v))(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.firstDay())(); untracked(() => { if (this.__rozieWatchInitial_7) { this.__rozieWatchInitial_7 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (!this.instance || typeof v !== 'number') return;
      this.curatedKeys.add('firstDay');
      this.instance.setOption('firstDay', v);
    })(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.slotDuration())(); untracked(() => { if (this.__rozieWatchInitial_8) { this.__rozieWatchInitial_8 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => this.instance?.setOption('slotDuration', v))(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.nowIndicator())(); untracked(() => { if (this.__rozieWatchInitial_9) { this.__rozieWatchInitial_9 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => this.instance?.setOption('nowIndicator', v))(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.headerToolbar())(); untracked(() => { if (this.__rozieWatchInitial_10) { this.__rozieWatchInitial_10 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => this.instance?.setOption('headerToolbar', v))(__watchVal)); }); });
    effect(() => { const __watchVal = (() => this.options())(); untracked(() => { if (this.__rozieWatchInitial_11) { this.__rozieWatchInitial_11 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (!this.instance || !v) return;
      for (const k in v) {
        if (this.curatedKeys.has(k)) continue;
        if (this.sameOptionValue(this.appliedOptions.get(k), v[k])) continue;
        this.appliedOptions.set(k, v[k]);
        this.instance.setOption(k, v[k]);
      }
    })(__watchVal)); }); });
  }

  ngAfterViewInit() {
    this.__rozieNgZone.runOutsideAngular(() => {
      const __options = this.options();
      const __firstDay = this.firstDay();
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
        plugins: this.mergePlugins(__options?.plugins),
        initialView: this.view(),
        weekends: this.weekends(),
        editable: this.editable(),
        selectable: this.selectable(),
        height: this.normalizeHeight(this.height()),
        locale: this.locale(),
        slotDuration: this.slotDuration(),
        nowIndicator: this.nowIndicator(),
        // D-02: a consumer-passed headerToolbar fully REPLACES the built-in
        // toolbar; the built-in default lives in the `headerToolbar` prop default.
        headerToolbar: this.headerToolbar(),
        eventClick: (info: any) => {
          this.__rozieNgZone.run(() => this.eventClick.emit({
            event: this.eventRef(info.event),
            jsEvent: info.jsEvent,
            el: info.el
          }));
        },
        dateClick: (info: any) => {
          this.__rozieNgZone.run(() => this.dateClick.emit({
            date: info.date,
            dateStr: info.dateStr,
            allDay: info.allDay,
            dayEl: info.dayEl,
            jsEvent: info.jsEvent
          }));
        },
        eventDrop: (info: any) => {
          this.__rozieNgZone.run(() => this.eventDrop.emit({
            event: this.eventRef(info.event),
            oldEvent: this.eventRef(info.oldEvent),
            delta: info.delta,
            revert: info.revert
          }));
        },
        select: (info: any) => {
          this.__rozieNgZone.run(() => this.select.emit({
            start: info.start,
            end: info.end,
            startStr: info.startStr,
            endStr: info.endStr,
            allDay: info.allDay
          }));
        },
        eventResize: (info: any) => {
          this.__rozieNgZone.run(() => this.eventResize.emit({
            event: this.eventRef(info.event),
            oldEvent: this.eventRef(info.oldEvent),
            startDelta: info.startDelta,
            endDelta: info.endDelta,
            revert: info.revert
          }));
        },
        datesSet: (info: any) => {
          this.__rozieNgZone.run(() => this.datesSet.emit({
            start: info.start,
            end: info.end,
            view: info.view.type
          }));
        },
        eventMouseEnter: (info: any) => {
          this.__rozieNgZone.run(() => this.eventMouseEnter.emit({
            event: this.eventRef(info.event),
            jsEvent: info.jsEvent,
            el: info.el
          }));
        },
        eventMouseLeave: (info: any) => {
          this.__rozieNgZone.run(() => this.eventMouseLeave.emit({
            event: this.eventRef(info.event),
            jsEvent: info.jsEvent,
            el: info.el
          }));
        },
        unselect: (info: any) => {
          this.__rozieNgZone.run(() => this.unselect.emit({
            jsEvent: info.jsEvent
          }));
        },
        loading: (isLoading: any) => {
          // FullCalendar's `loading` callback receives a bare boolean (not an info
          // object) — normalize to the structured `{ isLoading }` payload shape.
          this.__rozieNgZone.run(() => this.loading.emit({
            isLoading
          }));
        },
        eventsSet: (events: any) => {
          // `eventsSet` receives the array of current EventApi objects — map each to
          // the normalized floor shape for persistence/sync consumers.
          this.__rozieNgZone.run(() => this.eventsSet.emit({
            events: events.map(this.eventRef)
          }));
        },
        viewDidMount: (info: any) => {
          // viewDidMount fires both on initial mount AND on changeView calls.
          // Same round-trip guard pattern as Flatpickr / LeafletMap.
          if (this.suppressViewSync) {
            this.suppressViewSync = false;
            return;
          }
          if (info.view.type !== this.view()) this.__rozieNgZone.run(() => this.view.set(info.view.type));
        },
        eventDidMount: (info: any) => {
          // Every event is focusable (the wrapper always handles eventClick), so an
          // untitled one needs an accessible name. A consumer's own
          // `options.eventDidMount` still runs, read live so updates apply.
          if (!info.event.title && info.el && !info.el.hasAttribute('aria-label')) {
            info.el.setAttribute('aria-label', info.timeText ? `Untitled event, ${info.timeText}` : 'Untitled event');
          }
          const own = this.options()?.eventDidMount;
          if (typeof own === 'function') own(info);
        }
      };
      // Unset (null) keeps the locale's own first day. Never pass the key empty:
      // FullCalendar's Number refiner would turn `undefined` into NaN.
      // Unset (null) keeps the locale's own first day. Never pass the key empty:
      // FullCalendar's Number refiner would turn `undefined` into NaN.
      if (typeof __firstDay === 'number') curated.firstDay = __firstDay;

      // The *WillUnmount hook paired with a filled slot: run the consumer's own
      // `options.<hook>` first, so it still sees the cell's slot content intact,
      // then dispose the cell's fills (in `finally`, so a throwing consumer hook
      // cannot leak them). Defined inside $onMount so the consumer hook is read
      // live, like eventDidMount above.
      // The *WillUnmount hook paired with a filled slot: run the consumer's own
      // `options.<hook>` first, so it still sees the cell's slot content intact,
      // then dispose the cell's fills (in `finally`, so a throwing consumer hook
      // cannot leak them). Defined inside $onMount so the consumer hook is read
      // live, like eventDidMount above.
      const unmountHook = (slot: any, hook: any) => (info: any) => {
        try {
          const own = this.options()?.[hook];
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
      if ((this.eventTpl ?? this.__rozieFillMap()['event'] ?? this.templates()?.['event'])) {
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
      if ((this.dayCellTopTpl ?? this.__rozieFillMap()['dayCellTop'] ?? this.templates()?.['dayCellTop'])) {
        curated.dayCellTopContent = (arg: any) => this.mountPortal('dayCellTop', (node: any) => this.portals.dayCellTop(node, {
          arg
        }));
        curated.dayCellWillUnmount = unmountHook('dayCellTop', 'dayCellWillUnmount');
      }
      if ((this.dayHeaderTpl ?? this.__rozieFillMap()['dayHeader'] ?? this.templates()?.['dayHeader'])) {
        curated.dayHeaderContent = (arg: any) => this.mountPortal('dayHeader', (node: any) => this.portals.dayHeader(node, {
          arg
        }));
        curated.dayHeaderWillUnmount = unmountHook('dayHeader', 'dayHeaderWillUnmount');
      }
      if ((this.slotHeaderTpl ?? this.__rozieFillMap()['slotHeader'] ?? this.templates()?.['slotHeader'])) {
        curated.slotHeaderContent = (arg: any) => this.mountPortal('slotHeader', (node: any) => this.portals.slotHeader(node, {
          arg
        }));
        curated.slotHeaderWillUnmount = unmountHook('slotHeader', 'slotHeaderWillUnmount');
      }
      if ((this.inlineWeekNumberTpl ?? this.__rozieFillMap()['inlineWeekNumber'] ?? this.templates()?.['inlineWeekNumber'])) {
        curated.inlineWeekNumberContent = (arg: any) => this.mountPortal('inlineWeekNumber', (node: any) => this.portals.inlineWeekNumber(node, {
          arg
        }));
        curated.inlineWeekNumberWillUnmount = unmountHook('inlineWeekNumber', 'inlineWeekNumberWillUnmount');
      }
      if ((this.weekNumberHeaderTpl ?? this.__rozieFillMap()['weekNumberHeader'] ?? this.templates()?.['weekNumberHeader'])) {
        curated.weekNumberHeaderContent = (arg: any) => this.mountPortal('weekNumberHeader', (node: any) => this.portals.weekNumberHeader(node, {
          arg
        }));
        curated.weekNumberHeaderWillUnmount = unmountHook('weekNumberHeader', 'weekNumberHeaderWillUnmount');
      }
      if ((this.nowIndicatorHeaderTpl ?? this.__rozieFillMap()['nowIndicatorHeader'] ?? this.templates()?.['nowIndicatorHeader'])) {
        curated.nowIndicatorHeaderContent = (arg: any) => this.mountPortal('nowIndicatorHeader', (node: any) => this.portals.nowIndicatorHeader(node, {
          arg
        }));
        curated.nowIndicatorHeaderWillUnmount = unmountHook('nowIndicatorHeader', 'nowIndicatorHeaderWillUnmount');
      }
      if ((this.nowIndicatorLineTpl ?? this.__rozieFillMap()['nowIndicatorLine'] ?? this.templates()?.['nowIndicatorLine'])) {
        curated.nowIndicatorLineContent = (arg: any) => this.mountPortal('nowIndicatorLine', (node: any) => this.portals.nowIndicatorLine(node, {
          arg
        }));
        curated.nowIndicatorLineWillUnmount = unmountHook('nowIndicatorLine', 'nowIndicatorLineWillUnmount');
      }
      if ((this.moreLinkTpl ?? this.__rozieFillMap()['moreLink'] ?? this.templates()?.['moreLink'])) {
        curated.moreLinkContent = (arg: any) => this.mountPortal('moreLink', (node: any) => this.portals.moreLink(node, {
          arg
        }));
        curated.moreLinkWillUnmount = unmountHook('moreLink', 'moreLinkWillUnmount');
      }
      if ((this.allDayHeaderTpl ?? this.__rozieFillMap()['allDayHeader'] ?? this.templates()?.['allDayHeader'])) {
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
      // noEventsContent — the list-view "no events to display" hook. Wired like
      // the other slots, but INERT unless the consumer (a) adds the list plugin
      // (`fullcalendar/list`) via the merged :options.plugins AND (b) shows a list
      // view (listWeek/listDay/listMonth) with ZERO events. With the bundled-only
      // plugin set there is no list view, so this hook never fires — by design,
      // documented, zero bundle cost.
      if ((this.noEventsContentTpl ?? this.__rozieFillMap()['noEventsContent'] ?? this.templates()?.['noEventsContent'])) {
        curated.noEventsContent = (arg: any) => this.mountPortal('noEventsContent', (node: any) => this.portals.noEventsContent(node, {
          arg
        }));
        curated.noEventsWillUnmount = unmountHook('noEventsContent', 'noEventsWillUnmount');
      }

      // `events` is curated too: the prop owns its own event source (below), so an
      // `options.events` is ignored, exactly as before.
      // `events` is curated too: the prop owns its own event source (below), so an
      // `options.events` is ignored, exactly as before.
      this.curatedKeys = new Set([...Object.keys(curated), 'events']);
      const passthrough = Object.fromEntries(Object.entries(__options ?? {}).filter(([k]: any) => !this.curatedKeys.has(k)));
      this.appliedOptions = new Map(Object.entries(passthrough));
      this.instance = new Calendar(this.__rozieRoot()!.nativeElement, {
        ...passthrough,
        ...curated
      });
      this.eventsSource = this.instance.addEventSource(this.events().map(this.normalizeEvent));
      this.instance.render();
      // destroy() first: it fires the cells' *WillUnmount hooks, and a consumer's
      // own `options.<hook>WillUnmount` must still see intact slot content. Then
      // dispose whatever is left (disposePortal reports a throwing fill, so this
      // cannot throw).
      this.__rozieDestroyRef.onDestroy(() => {
        try {
          this.instance?.destroy();
        } finally {
          this.disposeAllPortals();
          this.instance = null;
          this.eventsSource = null;
        }
      });
    });
    this.__rozieDestroyRef.onDestroy(() => {
      for (const view of this._portalViews) {
        try {
          view.destroy();
        } catch (err) {
          console.error(err);
        }
      }
      this._portalViews.clear();
    });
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
      color: e.color || this.defaultColor()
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
  getApi: () => Calendar | null = () => {
    return this.instance;
  };
  changeView: (viewType: string, dateOrRange?: DateRangeInput | DateInput) => void = (...a: any[]) => {
    return this.instance?.changeView(...a);
  };
  // Normalized like the `events` prop (title, defaultColor).
  addEvent: (event: EventInput, source?: EventSourceApi | string | boolean) => EventApi | null | undefined = (event: any, source: any) => {
    return this.instance?.addEvent(this.normalizeEvent(event), source);
  };
  removeEvent: (id: string) => void = (id: any) => {
    this.instance?.getEventById(id)?.remove();
  };
  today: () => void = () => {
    this.instance?.today();
  };
  prev: () => void = () => {
    this.instance?.prev();
  };
  next: () => void = () => {
    this.instance?.next();
  };
  gotoDate: (date: DateInput) => void = (...a: any[]) => {
    this.instance?.gotoDate(...a);
  };
  getDate: () => Date | null = () => {
    return this.instance ? this.instance.getDate() : null;
  };
  getEvents: () => EventApi[] = () => {
    return this.instance ? this.instance.getEvents() : [];
  };
  scrollToTime: (time: DurationInput) => void = (...a: any[]) => {
    this.instance?.scrollToTime(...a);
  };
  /**
   * @deprecated No-op since FullCalendar 7, which resizes itself; will be removed.
   * FullCalendar 7 dropped `Calendar.updateSize` (it observes its own container),
   * so the verb is kept only so existing callers do not throw.
   */
  updateSize: () => void = () => {};
  prevYear: () => void = () => {
    this.instance?.prevYear();
  };
  nextYear: () => void = () => {
    this.instance?.nextYear();
  };
  selectRange: (dateOrSpan: DateInput | DateSpanInput, end?: DateInput) => void = (...a: any[]) => {
    this.instance?.select(...a);
  };
  clearSelection: () => void = () => {
    this.instance?.unselect();
  };

  static ngTemplateContextGuard(
    _dir: FullCalendar,
    _ctx: unknown,
  ): _ctx is EventCtx | DayCellTopCtx | DayHeaderCtx | SlotHeaderCtx | InlineWeekNumberCtx | WeekNumberHeaderCtx | NowIndicatorHeaderCtx | NowIndicatorLineCtx | MoreLinkCtx | AllDayHeaderCtx | NoEventsContentCtx {
    return true;
  }
}

export default FullCalendar;
