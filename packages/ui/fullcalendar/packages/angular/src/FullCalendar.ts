import { Component, ContentChild, DestroyRef, ElementRef, EmbeddedViewRef, NgZone, Renderer2, TemplateRef, ViewContainerRef, ViewEncapsulation, computed, contentChild, contentChildren, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RozieSlot, rozieModel } from '@rozie/runtime-angular';

import { Calendar } from 'fullcalendar';
import dayGridPlugin from 'fullcalendar/daygrid';
import timeGridPlugin from 'fullcalendar/timegrid';
import interactionPlugin from 'fullcalendar/interaction';
import classicTheme from 'fullcalendar/themes/classic';
// FullCalendar 7 injects no CSS. These stay external so the consumer's
// bundler resolves them; the Angular leaf inlines them as component styles
// (see the header comment).

// The typed public surface (always TypeScript, whatever the script lang).
// Payload interfaces describe what the wrapper ACTUALLY emits (normalized
// `{ id, title, start, end, allDay }` event refs, the view TYPE string, `{ isLoading }`),
// not FullCalendar's raw callback args. Engine types come from the
// `fullcalendar` peer and are re-exported so consumers can name them.
import type { DateInput, DateRangeInput, DateSpanInput, DurationInput, Duration, EventApi, EventInput, EventSourceApi, ViewApi, EventDisplayInfo, DayCellInfo, DayHeaderInfo, SlotHeaderInfo, InlineWeekNumberInfo, WeekNumberHeaderInfo, NowIndicatorHeaderInfo, NowIndicatorLineInfo, MoreLinkInfo, AllDayHeaderInfo, NoEventsInfo } from 'fullcalendar';
/** The normalized event ref every event payload carries; `allDay` mirrors FullCalendar's `EventApi.allDay` (`true` for an all-day event, `false` for a timed one). */
export interface FullCalendarEventRef {
  id: string;
  title: string;
  start: Date | null;
  end: Date | null;
  allDay: boolean;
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
  styles: [
    `
    ::ng-deep :root {
      --fc-sticky-header-footer-z: 3;
      --fc-popover-z: 4;
    }

    ::ng-deep .fc-5r {
      z-index: 0 !important;
    }

    ::ng-deep .fc-de {
      z-index: 1 !important;
    }

    ::ng-deep .fc-h9 {
      z-index: 2 !important;
    }

    ::ng-deep .fc-Ox {
      z-index: 3 !important;
    }

    ::ng-deep .fc-4g {
      z-index: 4 !important;
    }

    ::ng-deep .fc-zk {
      z-index: 5 !important;
    }

    ::ng-deep .fc-a0 {
      z-index: 1000 !important;
    }

    ::ng-deep .fc-ql {
      z-index: 9999 !important;
    }

    ::ng-deep .fc-RJ:focus-visible {
      z-index: 2 !important;
    }

    ::ng-deep .fc-7k {
      z-index: var(--fc-popover-z) !important;
    }

    ::ng-deep .fc-tX {
      isolation: isolate !important;
    }
    ::ng-deep .fc-Wz,
    ::ng-deep .fc-Wz *,
    ::ng-deep .fc-Wz *:before,
    ::ng-deep .fc-Wz *:after {
      box-sizing: border-box !important;
    }
    ::ng-deep .fc-NA,
    ::ng-deep .fc-NA * {
      cursor: not-allowed !important;
    }

    ::ng-deep .fc-vt {
      -ms-overflow-style: none !important;
      scrollbar-width: none !important;
    }
    ::ng-deep .fc-vt::-webkit-scrollbar {
      display: none !important;
    }

    ::ng-deep .fc-YA {
      flex-shrink: 0 !important;
    }

    ::ng-deep .fc-uw .fc-De {
      display: flex !important;
      flex-direction: row !important;
      flex-wrap: wrap !important;
    }
    ::ng-deep .fc-ZA .fc-De > * {
      float: left !important;
    }

    ::ng-deep [dir=rtl] .fc-ZA .fc-De > *,
    ::ng-deep .fc-ZA[dir=rtl] .fc-De > * {
      float: right !important;
    }

    ::ng-deep .fc-ZA .fc-De::after {
      content: "" !important;
      display: block !important;
      clear: both !important;
    }

    ::ng-deep .fc-jF {
      cursor: pointer !important;
    }

    ::ng-deep .fc-TD {
      cursor: n-resize !important;
    }

    ::ng-deep .fc-3Z {
      cursor: s-resize !important;
    }

    ::ng-deep .fc-dx {
      cursor: w-resize !important;
    }

    ::ng-deep [dir=rtl] .fc-dx {
      cursor: e-resize !important;
    }

    ::ng-deep .fc-ec {
      cursor: e-resize !important;
    }

    ::ng-deep [dir=rtl] .fc-ec {
      cursor: w-resize !important;
    }

    ::ng-deep .fc-AA {
      cursor: col-resize !important;
    }

    ::ng-deep .fc-ai,
    ::ng-deep .fc-bx,
    ::ng-deep .fc-i9 {
      position: absolute !important;
      box-sizing: content-box !important;
      width: 100% !important;
      height: 100% !important;
    }

    ::ng-deep .fc-ai {
      padding: 10px !important;
      margin: -10px !important;
    }

    ::ng-deep .fc-bx {
      padding-left: 10px !important;
      padding-right: 10px !important;
      margin-left: -10px !important;
      margin-right: -10px !important;
    }

    ::ng-deep .fc-i9 {
      padding-top: 10px !important;
      padding-bottom: 10px !important;
      margin-top: -10px !important;
      margin-bottom: -10px !important;
    }
    ::ng-deep .fc-hx {
      position: absolute !important;
      top: 0 !important;
      bottom: 0 !important;
      left: -5px !important;
      right: -5px !important;
    }

    ::ng-deep .fc-fg {
      -webkit-user-select: none !important;
         -moz-user-select: none !important;
              user-select: none !important;
    }

    ::ng-deep .fc-4z {
      border: 0 !important;
    }

    ::ng-deep .fc-ca {
      border-left: 0 !important;
      border-right: 0 !important;
    }

    ::ng-deep .fc-Zq {
      border-top: 0 !important;
      border-bottom: 0 !important;
    }

    ::ng-deep .fc-Im {
      border-top: 0 !important;
    }

    ::ng-deep .fc-67 {
      border-bottom: 0 !important;
    }

    ::ng-deep .fc-MR {
      border-inline-start: 0 !important;
    }

    ::ng-deep .fc-Y4 {
      border-inline-end: 0 !important;
    }

    ::ng-deep .fc-lJ {
      display: flex !important;
      flex-direction: row !important;
    }

    ::ng-deep .fc-Xt {
      display: flex !important;
      flex-direction: column !important;
    }

    ::ng-deep .fc-0U {
      flex-grow: 1 !important;
    }

    ::ng-deep .fc-6W {
      flex-grow: 1 !important;
      flex-basis: 0 !important;
      min-width: 0 !important;
      min-height: 0 !important;
    }

    ::ng-deep .fc-jx {
      min-height: 0 !important;
    }
    ::ng-deep .fc-p5 {
      flex-grow: 1 !important;
      flex-basis: 0 !important;
      min-width: 0 !important;
    }

    ::ng-deep .fc-wU {
      width: 100% !important;
      table-layout: fixed !important;
      border: 0 !important;
      border-collapse: separate !important;
      border-spacing: 0 !important;
    }

    ::ng-deep .fc-wU > thead {
      -moz-column-break-inside: avoid !important;
           break-inside: avoid !important;
      page-break-inside: avoid !important;
    }

    ::ng-deep .fc-wU > tbody {
      background: transparent !important;
    }

    ::ng-deep .fc-wU > thead > tr > th,
    ::ng-deep .fc-wU > tbody > tr > th,
    ::ng-deep .fc-wU > tbody > tr > td {
      vertical-align: top !important;
      font-weight: inherit !important;
      text-align: inherit !important;
    }

    ::ng-deep .fc-jj {
      padding: 0 !important;
    }

    ::ng-deep .fc-jf {
      padding-top: 0 !important;
      padding-bottom: 0 !important;
    }

    ::ng-deep .fc-Kp {
      margin: 0 !important;
    }

    ::ng-deep .fc-G5 {
      margin-top: 0 !important;
      margin-bottom: 0 !important;
    }

    ::ng-deep .fc-Ut {
      margin-left: 0 !important;
      margin-right: 0 !important;
    }

    ::ng-deep .fc-Eu {
      white-space: nowrap !important;
    }

    ::ng-deep .fc-Ex {
      white-space: pre !important;
    }

    ::ng-deep .fc-FS {
      overflow-anchor: none !important;
    }

    ::ng-deep .fc-A2 {
      pointer-events: none !important;
    }

    ::ng-deep .fc-ip {
      overflow: hidden !important;
    }
    ::ng-deep .fc-i0 {
      white-space: nowrap !important;
      overflow: hidden !important;
    }

    ::ng-deep .fc-hC {
      position: relative !important;
    }

    ::ng-deep .fc-My {
      position: absolute !important;
    }

    ::ng-deep .fc-X7 {
      inset-inline-start: 0 !important;
    }

    ::ng-deep .fc-WB {
      inset-inline-end: 0 !important;
    }

    ::ng-deep .fc-YR {
      position: absolute !important;
      top: 0 !important;
      left: 0 !important;
      right: 0 !important;
      bottom: 0 !important;
    }

    ::ng-deep .fc-dz,
    ::ng-deep .fc-Db {
      position: absolute !important;
      left: 0 !important;
      right: 0 !important;
    }

    ::ng-deep .fc-QB,
    ::ng-deep .fc-3q {
      position: absolute !important;
      top: 0 !important;
      bottom: 0 !important;
    }

    ::ng-deep .fc-dz {
      top: 0 !important;
    }

    ::ng-deep .fc-3q {
      left: 0 !important;
      right: 0 !important;
      width: 0 !important;
    }

    @media not print {
      ::ng-deep .fc-Jx {
        position: sticky !important;
      }

      ::ng-deep .fc-Gm {
        position: sticky !important;
        top: 0 !important;
      }
      ::ng-deep .fc-HK {
        position: sticky !important;
        inset-inline-start: 0 !important;
      }

      ::ng-deep .fc-cF {
        position: sticky !important;
        top: 0 !important;
        z-index: var(--fc-sticky-header-footer-z) !important;
      }
    }
    ::ng-deep .fc-KX {
      box-sizing: content-box !important;
    }
    ::ng-deep .fc-Gb {
      position: absolute !important;
      left: -10000px !important;
      visibility: hidden !important;
    }
    ::ng-deep .fc-8Z {
      position: absolute !important;
      width: 1px !important;
      height: 1px !important;
      margin: 0 !important;
      padding: 0 !important;
      border: 0 !important;
      overflow: hidden !important;
      clip-path: inset(50%) !important;
      white-space: nowrap !important;
    }

    ::ng-deep .fc-Id {
      align-items: center !important;
    }

    ::ng-deep .fc-PS {
      align-items: flex-start !important;
    }

    ::ng-deep .fc-Ot {
      align-items: flex-end !important;
    }

    ::ng-deep .fc-Sm {
      position: sticky !important;
      bottom: 0 !important;
      z-index: var(--fc-sticky-header-footer-z) !important;
    }

    ::ng-deep .fc-Rw > * {
      margin-top: -1px !important;
    }

    ::ng-deep .fc-Rw > * > * {
      height: 1px !important;
    }

    ::ng-deep .fc-AH {
      -moz-column-break-inside: avoid !important;
           break-inside: avoid !important;
      page-break-inside: avoid !important;
    }

    ::ng-deep .fc-Xq {
      min-height: 4em !important;
    }

    ::ng-deep .fc-sr {
      display: flow-root !important;
    }

    ::ng-deep .fc-Lg {}

    ::ng-deep .fc-Bq {}
    ::ng-deep .fc-Nb {}
    ::ng-deep .fc-Wg {}
    ::ng-deep .fc-nT {}
    ::ng-deep .fc-sK {}
    ::ng-deep .fc-LZ {}
    ::ng-deep .fc-k1 {}
    ::ng-deep .fc-CC {}

    ::ng-deep .fc-Wh {}

    ::ng-deep .fc-ju {}

    ::ng-deep .fc-2b {}

    ::ng-deep .fc-bK {}

    ::ng-deep .fc-wB {}

    ::ng-deep .fc-TW {}
  `,
    `
    ::ng-deep .fc-classic-n5m {
      font-size: 16px;
      line-height: 1.5;
      --fc-classic-border-style: solid;
    }

    ::ng-deep .fc-classic-Z9U {
      appearance: button;
      font: inherit;
      font-feature-settings: inherit;
      font-variation-settings: inherit;
      letter-spacing: inherit;
      color: inherit;
      opacity: 1;
      background-color: #0000;
      border-radius: 0;
      margin: 0;
      border: 0;
      padding: 0
    }

    ::ng-deep .fc-classic-JiE {
      color: inherit;
      text-decoration: inherit;
    }

    ::ng-deep .fc-classic-3Lc {
      pointer-events: none
    }

    ::ng-deep .fc-classic-1EY {
      position: absolute
    }

    ::ng-deep .fc-classic-eYX {
      position: relative
    }

    ::ng-deep .fc-classic-OUe {
      position: sticky
    }

    ::ng-deep .fc-classic-MaV {
      inset-inline: 0
    }

    ::ng-deep .fc-classic-AWB {
      inset-block: 0
    }

    ::ng-deep .fc-classic-11a {
      inset-inline-start: -4px
    }

    ::ng-deep .fc-classic-rbS {
      inset-inline-start: 0
    }

    ::ng-deep .fc-classic-bEw {
      inset-inline-end: -4px
    }

    ::ng-deep .fc-classic-2w8 {
      inset-inline-end: 2px
    }

    ::ng-deep .fc-classic-dnf {
      inset-inline-end: -3px
    }

    ::ng-deep .fc-classic-YDC {
      top: -4px
    }

    ::ng-deep .fc-classic-n9G {
      top: 0
    }

    ::ng-deep .fc-classic-2ik {
      top: 2px
    }

    ::ng-deep .fc-classic-ERR {
      top: 50%
    }

    ::ng-deep .fc-classic-fJL {
      bottom: -4px
    }

    ::ng-deep .fc-classic-jGI {
      bottom: 0
    }

    ::ng-deep .fc-classic-1V6 {
      left: 50%
    }

    ::ng-deep .fc-classic-88I {
      order: -1
    }

    ::ng-deep .fc-classic-gMS {
      margin: 4px
    }

    ::ng-deep .fc-classic-bvX {
      margin: 8px
    }

    ::ng-deep .fc-classic-jD5 {
      margin: 16px
    }

    ::ng-deep .fc-classic-J04 {
      margin-inline: -5px
    }

    ::ng-deep .fc-classic-cKZ {
      margin-inline: 2px
    }

    ::ng-deep .fc-classic-rVY {
      margin-inline: 4px
    }

    ::ng-deep .fc-classic-fn8 {
      margin-inline: 8px
    }

    ::ng-deep .fc-classic-148 {
      margin-inline: 1px
    }

    ::ng-deep .fc-classic-cJ3 {
      margin-block: 2px
    }

    ::ng-deep .fc-classic-V9v {
      margin-block: 4px
    }

    ::ng-deep .fc-classic-2tF {
      margin-block: 8px
    }

    ::ng-deep .fc-classic-Jzj {
      margin-inline-start: 2px
    }

    ::ng-deep .fc-classic-Mde {
      margin-inline-start: 8px
    }

    ::ng-deep .fc-classic-qvL {
      margin-inline-start: 1px
    }

    ::ng-deep .fc-classic-kp0 {
      margin-inline-end: -4px
    }

    ::ng-deep .fc-classic-3e1 {
      margin-inline-end: 2px
    }

    ::ng-deep .fc-classic-B3G {
      margin-inline-end: 2.5%
    }

    ::ng-deep .fc-classic-9hC {
      margin-inline-end: 1px
    }

    ::ng-deep .fc-classic-Dq8 {
      margin-top: -4px
    }

    ::ng-deep .fc-classic-a10 {
      margin-top: -5px
    }

    ::ng-deep .fc-classic-Ika {
      margin-bottom: 1px
    }

    ::ng-deep .fc-classic-nHS {
      margin-bottom: -1px
    }

    ::ng-deep .fc-classic-F99 {
      margin-left: -4px
    }

    ::ng-deep .fc-classic-eF2 {
      display: contents
    }

    ::ng-deep .fc-classic-I48 {
      display: block
    }

    ::ng-deep .fc-classic-dl1 {
      display: flex
    }

    ::ng-deep .fc-classic-i3N {
      display: grid
    }

    ::ng-deep .fc-classic-pps {
      display: none
    }

    ::ng-deep .fc-classic-3wQ {
      width: 8px;
      height: 8px
    }

    ::ng-deep .fc-classic-vnf {
      width: 16px;
      height: 16px
    }

    ::ng-deep .fc-classic-XUJ {
      width: 20px;
      height: 20px
    }

    ::ng-deep .fc-classic-uuA {
      height: 8px
    }

    ::ng-deep .fc-classic-zrJ {
      height: 12px
    }

    ::ng-deep .fc-classic-84e {
      min-height: 2px
    }

    ::ng-deep .fc-classic-mhE {
      min-height: 12px
    }

    ::ng-deep .fc-classic-toR {
      min-height: 1px
    }

    ::ng-deep .fc-classic-roZ {
      width: 50%
    }

    ::ng-deep .fc-classic-hza {
      width: 8px
    }

    ::ng-deep .fc-classic-4Tv {
      width: 5px
    }

    ::ng-deep .fc-classic-kMV {
      max-width: 200px
    }

    ::ng-deep .fc-classic-2KU {
      min-width: 0
    }

    ::ng-deep .fc-classic-aNc {
      min-width: 220px
    }

    ::ng-deep .fc-classic-yi0 {
      flex-shrink: 0
    }

    ::ng-deep .fc-classic-1Zl {
      flex-shrink: 1
    }

    ::ng-deep .fc-classic-OLq {
      flex-shrink: 100
    }

    ::ng-deep .fc-classic-1El {
      flex-grow: 1
    }

    ::ng-deep .fc-classic-jmT {
      rotate: 180deg
    }

    ::ng-deep .fc-classic-sgX {
      flex-direction: column
    }

    ::ng-deep .fc-classic-1sP {
      flex-direction: row
    }

    ::ng-deep .fc-classic-dNl {
      flex-wrap: wrap
    }

    ::ng-deep .fc-classic-XpK {
      align-items: center
    }

    ::ng-deep .fc-classic-N2M {
      justify-content: space-between
    }

    ::ng-deep .fc-classic-E9P {
      justify-content: center
    }

    ::ng-deep .fc-classic-LMv {
      justify-content: flex-end
    }

    ::ng-deep .fc-classic-aTF {
      gap: 2px
    }

    ::ng-deep .fc-classic-NWN {
      gap: 4px
    }

    ::ng-deep .fc-classic-wwb {
      gap: 12px
    }

    ::ng-deep .fc-classic-yth {
      gap: 20px
    }

    ::ng-deep .fc-classic-sI7 {
      align-self: flex-start
    }

    ::ng-deep .fc-classic-pKG {
      overflow: hidden
    }

    ::ng-deep .fc-classic-Ig4 {
      border-radius: 4px
    }

    ::ng-deep .fc-classic-AAA {
      border-radius: 3.40282e38px
    }

    ::ng-deep .fc-classic-Fvv {
      border-radius: 4px
    }

    ::ng-deep .fc-classic-kmj {
      border-start-start-radius: 4px;
      border-end-start-radius: 4px
    }

    ::ng-deep .fc-classic-Skl {
      border-start-end-radius: 4px;
      border-end-end-radius: 4px
    }

    ::ng-deep .fc-classic-C2g {
      border-end-end-radius: 4px
    }

    ::ng-deep .fc-classic-Z7Q {
      border-top-left-radius: 4px;
      border-top-right-radius: 4px
    }

    ::ng-deep .fc-classic-2qh {
      border-bottom-right-radius: 4px;
      border-bottom-left-radius: 4px
    }

    ::ng-deep .fc-classic-wsy {
      border-style: var(--fc-classic-border-style);
      border-width: 1px
    }

    ::ng-deep .fc-classic-5JF {
      border-style: var(--fc-classic-border-style);
      border-width: 4px
    }

    ::ng-deep .fc-classic-yDA {
      border-style: var(--fc-classic-border-style);
      border-width: 5px
    }

    ::ng-deep .fc-classic-Mjo {
      border-style: var(--fc-classic-border-style);
      border-width: calc(var(--fc-classic-small-dot-width) / 2)
    }

    ::ng-deep .fc-classic-GOm {
      border-style: var(--fc-classic-border-style);
      border-width: calc(var(--fc-classic-large-dot-width) / 2)
    }

    ::ng-deep .fc-classic-1Wx {
      border-inline-style: var(--fc-classic-border-style);
      border-inline-width: 1px
    }

    ::ng-deep .fc-classic-ybF {
      border-inline-style: var(--fc-classic-border-style);
      border-inline-width: 5px
    }

    ::ng-deep .fc-classic-JIC {
      border-block-style: var(--fc-classic-border-style);
      border-block-width: 1px
    }

    ::ng-deep .fc-classic-XM3 {
      border-block-style: var(--fc-classic-border-style);
      border-block-width: 5px
    }

    ::ng-deep .fc-classic-3J4 {
      border-inline-start-style: var(--fc-classic-border-style);
      border-inline-start-width: 1px
    }

    ::ng-deep .fc-classic-hhi {
      border-inline-start-style: var(--fc-classic-border-style);
      border-inline-start-width: 5px
    }

    ::ng-deep .fc-classic-jIH {
      border-inline-start-style: var(--fc-classic-border-style);
      border-inline-start-width: 6px
    }

    ::ng-deep .fc-classic-USt {
      border-inline-end-style: var(--fc-classic-border-style);
      border-inline-end-width: 1px
    }

    ::ng-deep .fc-classic-Bda {
      border-inline-end-style: var(--fc-classic-border-style);
      border-inline-end-width: 5px
    }

    ::ng-deep .fc-classic-ku3 {
      border-top-style: var(--fc-classic-border-style);
      border-top-width: 1px
    }

    ::ng-deep .fc-classic-bLA {
      border-top-style: var(--fc-classic-border-style);
      border-top-width: 6px
    }

    ::ng-deep .fc-classic-zi1 {
      border-bottom-style: var(--fc-classic-border-style);
      border-bottom-width: 1px
    }

    ::ng-deep .fc-classic-TN2 {
      --fc-classic-border-style: dotted;
      border-style: dotted
    }

    ::ng-deep .fc-classic-C1x {
      border-color: var(--fc-classic-border)
    }

    ::ng-deep .fc-classic-sYT {
      border-color: var(--fc-classic-now)
    }

    ::ng-deep .fc-classic-0Pr {
      border-color: var(--fc-classic-primary)
    }

    ::ng-deep .fc-classic-vXO {
      border-color: var(--fc-classic-button-border)
    }

    ::ng-deep .fc-classic-rQI {
      border-color: var(--fc-classic-button-strong-border)
    }

    ::ng-deep .fc-classic-C0k {
      border-color: var(--fc-classic-strong-border)
    }

    ::ng-deep .fc-classic-lNM {
      border-color: var(--fc-event-color)
    }

    ::ng-deep .fc-classic-d0j {
      border-color: #0000
    }

    ::ng-deep .fc-classic-Pqk {
      border-inline-color: #0000
    }

    ::ng-deep .fc-classic-rif {
      border-block-color: #0000
    }

    ::ng-deep .fc-classic-0qY {
      border-inline-start-color: var(--fc-classic-now)
    }

    ::ng-deep .fc-classic-LaM {
      border-inline-start-color: #000
    }

    ::ng-deep .fc-classic-5JV {
      border-inline-end-color: #000
    }

    ::ng-deep .fc-classic-1Aa {
      border-top-color: var(--fc-classic-now)
    }

    ::ng-deep .fc-classic-Jk3 {
      background-color: var(--fc-classic-background)
    }

    ::ng-deep .fc-classic-iYS {
      background-color: var(--fc-classic-faint)
    }

    ::ng-deep .fc-classic-hLU {
      background-color: var(--fc-classic-highlight)
    }

    ::ng-deep .fc-classic-k3f {
      background-color: var(--fc-classic-muted)
    }

    ::ng-deep .fc-classic-YjJ {
      background-color: var(--fc-event-color)
    }

    @media not print {
      @supports (color:color-mix(in lab, red, red)) {
        ::ng-deep .fc-classic-hsC {
          background-color: color-mix(in oklab, var(--fc-event-color) var(--fc-classic-background-event-opacity), transparent)
        }
      }
      @supports not (color:color-mix(in lab, red, red)) {
        ::ng-deep .fc-classic-hsC {
          position: relative;
          isolation: isolate
        }
        ::ng-deep .fc-classic-hsC:before {
          content: '';
          position: absolute;
          inset: 0;
          background-color: var(--fc-event-color);
          opacity: var(--fc-classic-background-event-opacity);
          z-index: -1
        }
      }
    }

    ::ng-deep .fc-classic-JWq {
      background-color: var(--fc-classic-button)
    }

    ::ng-deep .fc-classic-Adi {
      background-color: var(--fc-classic-button-strong)
    }

    ::ng-deep .fc-classic-KUX {
      padding: 2px
    }

    ::ng-deep .fc-classic-XJa {
      padding: 6px
    }

    ::ng-deep .fc-classic-3N5 {
      padding: 8px
    }

    ::ng-deep .fc-classic-7A6 {
      padding: 1px
    }

    ::ng-deep .fc-classic-oQ2 {
      padding-inline: 2px
    }

    ::ng-deep .fc-classic-Eaq {
      padding-inline: 10px
    }

    ::ng-deep .fc-classic-Apf {
      padding-inline: 12px
    }

    ::ng-deep .fc-classic-F1o {
      padding-inline: 1px
    }

    ::ng-deep .fc-classic-2rx {
      padding-block: 2px
    }

    ::ng-deep .fc-classic-Jhn {
      padding-block: 4px
    }

    ::ng-deep .fc-classic-End {
      padding-block: 6px
    }

    ::ng-deep .fc-classic-dl6 {
      padding-block: 8px
    }

    ::ng-deep .fc-classic-P9h {
      padding-block: 60px
    }

    ::ng-deep .fc-classic-z5u {
      padding-block: 1px
    }

    ::ng-deep .fc-classic-a7i {
      padding-inline-start: 2px
    }

    ::ng-deep .fc-classic-166 {
      padding-top: 2px
    }

    ::ng-deep .fc-classic-8ub {
      padding-bottom: 2px
    }

    ::ng-deep .fc-classic-cM0 {
      padding-bottom: 16px
    }

    ::ng-deep .fc-classic-HXA {
      text-align: center
    }

    ::ng-deep .fc-classic-2HE {
      text-align: end
    }

    ::ng-deep .fc-classic-AVD {
      font-size: 24px;
      line-height: calc(2/1.5)
    }

    ::ng-deep .fc-classic-vQz {
      font-size: 11px;
      line-height: 1.09091
    }

    ::ng-deep .fc-classic-1Po {
      font-size: 16px;
      line-height: calc(1.5/1)
    }

    ::ng-deep .fc-classic-9yp {
      font-size: 14px;
      line-height: calc(1.25/.875)
    }

    ::ng-deep .fc-classic-a3B {
      font-size: 12px;
      line-height: calc(1/.75)
    }

    ::ng-deep .fc-classic-DIS {
      font-weight: 700
    }

    ::ng-deep .fc-classic-IPx {
      text-overflow: ellipsis
    }

    ::ng-deep .fc-classic-TZ4 {
      white-space: nowrap
    }

    ::ng-deep .fc-classic-jm6 {
      white-space: pre
    }

    ::ng-deep .fc-classic-taq {
      color: var(--fc-classic-faint-foreground)
    }

    ::ng-deep .fc-classic-m9h {
      color: var(--fc-classic-muted-foreground)
    }

    ::ng-deep .fc-classic-GAX {
      color: var(--fc-classic-foreground)
    }

    ::ng-deep .fc-classic-RnT {
      color: var(--fc-classic-button-foreground)
    }

    ::ng-deep .fc-classic-i9F {
      color: var(--fc-event-contrast-color)
    }

    ::ng-deep .fc-classic-L1Y {
      font-style: italic
    }

    ::ng-deep .fc-classic-lMo {
      opacity: .5
    }

    ::ng-deep .fc-classic-Q3Z {
      opacity: .65
    }

    ::ng-deep .fc-classic-iTG {
      opacity: .75
    }

    ::ng-deep .fc-classic-MGT {
      opacity: var(--fc-classic-background-event-foreground-opacity)
    }

    ::ng-deep .fc-classic-1kP {
      box-shadow: 0 10px 15px -3px #0000001a, 0 4px 6px -4px #0000001a
    }

    ::ng-deep .fc-classic-tkw {
      box-shadow: 0 4px 6px -1px #0000001a, 0 2px 4px -2px #0000001a
    }

    ::ng-deep .fc-classic-qNs {
      box-shadow: 0 1px 3px 0 #0000001a, 0 1px 2px -1px #0000001a
    }

    ::ng-deep .fc-classic-A3h {
      box-shadow: 0 0 0 1px var(--fc-classic-ring-color, currentcolor)
    }

    ::ng-deep .fc-classic-yKG {
      --fc-classic-ring-color: var(--fc-classic-background)
    }

    ::ng-deep .fc-classic-2R2 {
      outline-style: solid;
      outline-width: 1px
    }

    ::ng-deep .fc-classic-0Bj {
      outline-style: solid;
      outline-width: 2px
    }

    ::ng-deep .fc-classic-fFh {
      outline-offset: -2px
    }

    ::ng-deep .fc-classic-3Xj {
      outline-offset: 2px
    }

    ::ng-deep .fc-classic-lYz {
      outline-color: var(--fc-classic-button-outline)
    }

    ::ng-deep .fc-classic-zIi {
      outline-color: var(--fc-classic-primary)
    }

    ::ng-deep .fc-classic-SDU {
      background: linear-gradient(var(--fc-classic-muted), var(--fc-classic-muted))var(--fc-classic-background)
    }

    ::ng-deep .fc-classic-BaR {
      background: linear-gradient(var(--fc-classic-strong), var(--fc-classic-strong))var(--fc-classic-background)
    }

    ::ng-deep .fc-classic-mAY:not(:is(:where(.fc-classic-bCs):hover *)) {
      opacity: .65
    }

    @media not all and (hover:hover) {
      ::ng-deep .fc-classic-mAY {
        opacity: .65
      }
    }

    @media not print {
      ::ng-deep .fc-classic-hbn {
        background-color: var(--fc-classic-today)
      }
    }

    @media (hover:hover) {
      ::ng-deep .fc-classic-vs6:is(:where(.fc-classic-bCs):hover *) {
        display: block
      }

      ::ng-deep .fc-classic-Ogp:is(:where(.fc-classic-bCs):hover *) {
        text-decoration-line: underline
      }
    }

    ::ng-deep .fc-classic-uk6:first-child {
      border-start-start-radius: 4px;
      border-end-start-radius: 4px
    }

    ::ng-deep .fc-classic-Tuc:last-child {
      border-start-end-radius: 4px;
      border-end-end-radius: 4px
    }

    @media (hover:hover) {
      ::ng-deep .fc-classic-bqK:hover {
        border-color: var(--fc-classic-button-strong-border)
      }

      ::ng-deep .fc-classic-9Rj:hover {
        background-color: var(--fc-classic-button-strong)
      }

      ::ng-deep .fc-classic-Ubk:hover {
        background-color: var(--fc-classic-faint)
      }

      ::ng-deep .fc-classic-4yP:hover {
        background-color: var(--fc-classic-muted)
      }

      ::ng-deep .fc-classic-Eu0:hover {
        text-decoration-line: underline
      }
    }

    ::ng-deep .fc-classic-OIx:focus-visible {
      background-color: var(--fc-classic-faint)
    }

    ::ng-deep .fc-classic-tCP:focus-visible {
      background-color: var(--fc-classic-muted)
    }

    ::ng-deep .fc-classic-uqo:focus-visible {
      outline-style: solid;
      outline-width: 2px
    }

    ::ng-deep .fc-classic-sOR:focus-visible {
      outline-style: solid;
      outline-width: 3px
    }

    ::ng-deep .fc-classic-aIH:active {
      border-color: var(--fc-classic-button-strong-border)
    }

    ::ng-deep .fc-classic-5ky:active {
      background-color: var(--fc-classic-button-strong)
    }

    ::ng-deep .fc-classic-28F:active {
      background-color: var(--fc-classic-muted)
    }

    ::ng-deep .fc-classic-8gz:active {
      background-color: var(--fc-classic-strong)
    }

    @media print {
      ::ng-deep .fc-classic-jsy {
        border-width: 1px
      }

      ::ng-deep .fc-classic-nQ5 {
        border-color: var(--fc-classic-button-strong-border)
      }

      ::ng-deep .fc-classic-DO7 {
        border-color: var(--fc-event-color)
      }

      ::ng-deep .fc-classic-4MR {
        border-color: #000
      }

      ::ng-deep .fc-classic-vwH {
        background-color: #fff
      }

      ::ng-deep .fc-classic-cfp {
        color: #000
      }
    }

    ::ng-deep [dir=rtl] .fc-classic-jY6 {
      rotate: none
    }

    ::ng-deep [dir=rtl] .fc-classic-asP {
      rotate: 180deg
    }
  `,
    `
    ::ng-deep :root {
      --fc-classic-button: #334155;
      --fc-classic-button-border: #334155;
      --fc-classic-button-strong: #1e293b;
      --fc-classic-button-strong-border: #0f172a;
      --fc-classic-button-outline: #47556980;
      --fc-classic-button-foreground: #fff;
      --fc-classic-primary: #3788d8;
      --fc-classic-primary-foreground: #fff;
      --fc-classic-event: var(--fc-classic-primary);
      --fc-classic-event-contrast: var(--fc-classic-primary-foreground);
      --fc-classic-background-event: #22c55e;
      --fc-classic-background-event-opacity: 15%;
      --fc-classic-background-event-foreground-opacity: 50%;
      --fc-classic-highlight: #cffafe66;
      --fc-classic-today: #facc1526;
      --fc-classic-now: #ef4444;
      --fc-classic-small-dot-width: 8px;
      --fc-classic-large-dot-width: 10px;
      --fc-classic-background: #ffffff;
      --fc-classic-faint: #0000000A;
      --fc-classic-muted: #00000014;
      --fc-classic-strong: #00000024;
      --fc-classic-foreground: #030712;
      --fc-classic-faint-foreground: #9ca3af;
      --fc-classic-muted-foreground: #6b7280;
      --fc-classic-border: #ddd;
      --fc-classic-strong-border: #9ca3af;
    }

    @media not print {
      ::ng-deep [data-color-scheme=dark] {
        --fc-classic-highlight: #3b82f633;
        --fc-classic-today: #fef08a1A;
        --fc-classic-background: #030712;
        --fc-classic-faint: #ffffff0A;
        --fc-classic-muted: #ffffff14;
        --fc-classic-strong: #ffffff24;
        --fc-classic-foreground: #fff;
        --fc-classic-faint-foreground: #4b5563;
        --fc-classic-muted-foreground: #9ca3af;
        --fc-classic-border: #1f2937;
        --fc-classic-strong-border: #374151;
      }
    }
  `,
    `
    :host(rozie-full-calendar) { display: contents; }
    .rozie-fullcalendar {
      width: 100%;
      font-size: 0.875rem;
    }
  `,
  ],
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
   * FullCalendar locale code. Runtime-updatable. An object locale is an untyped runtime escape hatch — pass it through `setOption` via the imperative handle if needed.
   */
  locale: import('@angular/core').InputSignal<string> = input<string>('en');
  /**
   * First day of the week (`0` = Sunday … `1` = Monday). Leave it unset (`null`, the default) to use the `locale`'s first day, e.g. Monday for `de`. Runtime-updatable via `setOption`; setting it back to `null` after mount keeps the last applied day until remount.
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
   * Long-tail passthrough — an arbitrary bag of FullCalendar options/callbacks the curated surface does not special-case (`businessHours`, `dayMaxEvents`, `*DidMount` hooks, locale objects, …). Curated keys (the props above, `events`, every wrapped callback and filled `*Content` slot) always win: `:options` never overrides them, at mount or later. Runtime-updatable per key via `setOption`, and only for keys whose value actually changed — plain arrays and objects compare by content, so an inline literal re-created on every parent render (an inline `eventSources` list, say) does not refetch. Functions compare by identity. A removed key keeps its last applied value until remount; use `getApi()` for full imperative control. The `plugins` key is the one exception that **merges** with the baked-in defaults instead of overriding them, making the wrapper consumer-extensible.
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
  // The normalized event ref every payload carries.
  eventRef = (e: any) => ({
    id: e.id,
    title: e.title,
    start: e.start,
    end: e.end,
    allDay: e.allDay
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
