import { Component, ContentChild, DestroyRef, ElementRef, NgZone, Renderer2, TemplateRef, ViewEncapsulation, afterRenderEffect, computed, contentChildren, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { NgClass, NgTemplateOutlet } from '@angular/common';
import { RozieSlot, createRozieAttrApplier, createRozieHostAttrsReader, rozieAttr as __rozieAttr, rozieDisplay as __rozieDisplay } from '@rozie/runtime-angular';

/** A toast's visual/semantic kind. Only `error` is announced assertively (`role="alert"`); every other type is announced politely. */
export type ToastType = 'info' | 'success' | 'error' | 'warning' | 'loading';
/** Why a toast was dismissed: auto-dismiss timeout, a swipe past threshold, the built-in close button, the action button, or the `dismiss(id)` handle verb. */
export type ToastDismissReason = 'timeout' | 'swipe' | 'close' | 'action' | 'api';
/** A toast's action button: `onClick` runs with the toast's id and its `data`, then the toast dismisses (reason `'action'`). */
export interface ToastAction {
  label: string;
  onClick: (ctx: {
    id: string;
    data: unknown;
  }) => void;
}
/** One queue entry, as held by the Toaster and handed to the `#toast` slot and the `dismissed` event. */
export interface ToastEntry {
  id: string;
  message: string;
  type: ToastType;
  duration: number;
  action: ToastAction | null;
  /** The consumer payload passed to `show({ data })`, carried untouched. `null` when none was given. */
  data: unknown;
  /** True once dismissal has begun (the exit animation is running). */
  exiting?: boolean;
  /** Set on a swipe dismissal: the direction sign the exit animation follows. */
  swipeExitSign?: number;
}
/** The `dismissed` event payload. */
export interface ToastDismissedPayload {
  toast: ToastEntry;
  reason: ToastDismissReason;
}

interface ToastCtx {
  $implicit: { toast: ToastEntry; dismiss: (id: string) => void };
  toast: ToastEntry;
  dismiss: (id: string) => void;
}

@Component({
  selector: 'rozie-toaster',
  standalone: true,
  imports: [NgTemplateOutlet, NgClass],
  template: `

    <div class="rozie-toaster" [ngClass]="'rozie-toaster--' + position() + (stacked() ? ' rozie-toaster--stacked' : '')" role="region" [attr.aria-label]="rozieAttr(regionLabel())" #rozieSpread_0 (mouseenter)="onMouseEnter()" (mouseleave)="onMouseLeave()" (focusin)="onFocusIn()" (focusout)="onFocusOut($event)" #rozieListenersTarget_1>
      
      @if (!disableAnnounce()) {
    <div class="rozie-toaster-live">
        <div role="status" aria-live="polite" aria-atomic="false">
          @for (line of politeToasts(); track line.id) {
    <div>{{ rozieDisplay(line.message) }}</div>
    }
        </div>
        <div role="alert" aria-live="assertive" aria-atomic="false">
          @for (line of assertiveToasts(); track line.id) {
    <div>{{ rozieDisplay(line.message) }}</div>
    }
        </div>
      </div>
    }
      
      @for (t of toasts(); track t.id; let ti = $index) {
    <div class="rozie-toast" [ngClass]="'rozie-toast--' + t.type + (t.exiting ? ' rozie-toast--exiting' : '') + (t.swipeExitSign != null ? ' rozie-toast--swipe-exit' : '')" [attr.role]="rozieAttr(rowLiveRole(t))" [style]="toastStyle(t, ti)" (animationend)="t.exiting && removeToast(t.id)" (pointerdown)="onToastPointerDown(t, $event)" (pointermove)="onToastPointerMove(t, $event)" (pointerup)="onToastPointerUp(t, $event)" (pointercancel)="onToastPointerCancel(t)">
        @if ((toastTpl ?? __rozieFillMap()['toast'] ?? templates()?.['toast'])) {
    <ng-container *ngTemplateOutlet="(toastTpl ?? __rozieFillMap()['toast'] ?? templates()?.['toast']); context: { $implicit: { toast: t, dismiss: dismiss }, toast: t, dismiss: dismiss }" />
    } @else {
          @if (t.type === 'loading') {
    <span class="rozie-toast-spinner" aria-hidden="true"></span>
    }
          <span class="rozie-toast-message">{{ rozieDisplay(t.message) }}</span>
          @if (t.action) {
    <button type="button" class="rozie-toast-action" (click)="runAction(t)">{{ rozieDisplay(t.action.label) }}</button>
    }
          <button type="button" class="rozie-toast-close" aria-label="Dismiss" (click)="dismissBegin(t.id, 'close')">×</button>
        }
      </div>
    }
    </div>

  `,
  styles: [`
    :host(rozie-toaster) { display: contents; }
    @media (prefers-reduced-motion: reduce) {
      .rozie-toast {
        animation-name: rozie-toast-fade-in;
        animation-duration: 1ms;
      }
      .rozie-toast--exiting {
        animation-name: rozie-toast-fade-out;
        animation-duration: 1ms;
      }
    }
    .rozie-toaster {
      position: fixed;
      z-index: var(--rozie-toast-z, var(--rto-z, 9999));
      display: flex;
      flex-direction: column;
      gap: var(--rozie-toast-gap, var(--rto-gap, 0.5rem));
      padding: var(--rozie-toast-region-padding, var(--rto-region-padding, 1rem));
      max-width: var(--rozie-toast-max-width, var(--rto-max-width, calc(100vw - 2rem)));
      pointer-events: none;
      font: var(--rozie-toast-font, inherit);
    }
    .rozie-toaster > * {
      pointer-events: auto;
    }
    .rozie-toaster > .rozie-toaster-live {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      padding: 0;
      border: 0;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      clip-path: inset(50%);
      white-space: nowrap;
      pointer-events: none;
    }
    .rozie-toaster--top-left { top: 0; left: 0; align-items: flex-start; }
    .rozie-toaster--top-right { top: 0; right: 0; align-items: flex-end; }
    .rozie-toaster--top-center { top: 0; left: 50%; transform: translateX(-50%); align-items: center; }
    .rozie-toaster--bottom-left { bottom: 0; left: 0; align-items: flex-start; flex-direction: column-reverse; }
    .rozie-toaster--bottom-right { bottom: 0; right: 0; align-items: flex-end; flex-direction: column-reverse; }
    .rozie-toaster--bottom-center { bottom: 0; left: 50%; transform: translateX(-50%); align-items: center; flex-direction: column-reverse; }
    .rozie-toaster--stacked .rozie-toast {
      grid-area: 1 / 1;
      z-index: calc(100 - var(--rozie-toast-depth, var(--rto-depth, 0)));
    }
    .rozie-toaster--stacked:not(:hover):not(:focus-within) {
      display: grid;
    }
    .rozie-toaster--stacked:not(:hover):not(:focus-within) .rozie-toast {
      transform:
        translateY(calc(var(--rozie-toast-depth, var(--rto-depth, 0)) * var(--rozie-toast-stack-offset, var(--rto-stack-offset, 8px))))
        scale(calc(1 - var(--rozie-toast-depth, var(--rto-depth, 0)) * var(--rozie-toast-stack-scale-step, var(--rto-stack-scale-step, 0.05))));
      opacity: calc(1 - min(1, max(0, var(--rozie-toast-depth, var(--rto-depth, 0)) - 2)));
    }
    .rozie-toaster--stacked.rozie-toaster--bottom-left:not(:hover):not(:focus-within) .rozie-toast,
    .rozie-toaster--stacked.rozie-toaster--bottom-right:not(:hover):not(:focus-within) .rozie-toast,
    .rozie-toaster--stacked.rozie-toaster--bottom-center:not(:hover):not(:focus-within) .rozie-toast {
      transform:
        translateY(calc(var(--rozie-toast-depth, var(--rto-depth, 0)) * var(--rozie-toast-stack-offset, var(--rto-stack-offset, 8px)) * -1))
        scale(calc(1 - var(--rozie-toast-depth, var(--rto-depth, 0)) * var(--rozie-toast-stack-scale-step, var(--rto-stack-scale-step, 0.05))));
    }
    .rozie-toast {
      display: flex;
      align-items: center;
      gap: var(--rozie-toast-content-gap, var(--rto-content-gap, 0.75rem));
      min-width: var(--rozie-toast-min-width, var(--rto-min-width, 16rem));
      max-width: var(--rozie-toast-toast-max-width, var(--rto-toast-max-width, 24rem));
      padding: var(--rozie-toast-padding, var(--rto-padding, 0.75rem 1rem));
      color: var(--rozie-toast-color, var(--rto-color, #fff));
      background: var(--rozie-toast-bg, var(--rto-bg, #333));
      border-radius: var(--rozie-toast-radius, var(--rto-radius, 0.5rem));
      box-shadow: var(--rozie-toast-shadow, var(--rto-shadow, 0 6px 20px rgba(0, 0, 0, 0.25)));
      /* Swipe: page scroll stays alive on touch along the axis the toast does
         NOT move on. The transition here drives the spring-back (the active-drag
         :style sets an inline \`transition: none\` to track the finger 1:1;
         releasing it without a further gesture falls back to this transition). */
      touch-action: pan-y;
      transition: transform 200ms ease, opacity 200ms ease;
    }
    .rozie-toaster--top-center .rozie-toast,
    .rozie-toaster--bottom-center .rozie-toast {
      touch-action: pan-x;
    }
    .rozie-toast--success { background: var(--rozie-toast-success-bg, var(--rto-success-bg, #16a34a)); }
    .rozie-toast--error { background: var(--rozie-toast-error-bg, var(--rto-error-bg, #dc2626)); }
    .rozie-toast--warning { background: var(--rozie-toast-warning-bg, var(--rto-warning-bg, #ca8a04)); }
    .rozie-toast--info { background: var(--rozie-toast-info-bg, var(--rozie-toast-bg, var(--rto-info-bg, var(--rto-bg, #333)))); }
    from { opacity: 0; transform: translateY(-0.5rem); }
    to { opacity: 1; transform: translateY(0); }
    from { opacity: 0; transform: translateY(0.5rem); }
    to { opacity: 1; transform: translateY(0); }
    from { opacity: 1; transform: translateY(0); }
    to { opacity: 0; transform: translateY(-0.5rem); }
    from { opacity: 1; transform: translateY(0); }
    to { opacity: 0; transform: translateY(0.5rem); }
    .rozie-toast {
      animation: rozie-toast-enter var(--rozie-toast-enter-duration, var(--rto-enter-duration, 200ms)) ease-out;
    }
    .rozie-toaster--bottom-left .rozie-toast,
    .rozie-toaster--bottom-right .rozie-toast,
    .rozie-toaster--bottom-center .rozie-toast {
      animation-name: rozie-toast-enter-from-bottom;
    }
    .rozie-toast--exiting {
      animation: rozie-toast-exit var(--rozie-toast-exit-duration, var(--rto-exit-duration, 200ms)) ease-in forwards;
    }
    .rozie-toaster--bottom-left .rozie-toast--exiting,
    .rozie-toaster--bottom-right .rozie-toast--exiting,
    .rozie-toaster--bottom-center .rozie-toast--exiting {
      animation-name: rozie-toast-exit-to-bottom;
    }
    from { opacity: 0; }
    to { opacity: 1; }
    from { opacity: 1; }
    to { opacity: 0; }
    from { opacity: 1; transform: translateX(0); }
    to { opacity: 0; transform: translateX(calc(var(--rozie-toast-swipe-exit, var(--rto-swipe-exit, 1)) * 100%)); }
    from { opacity: 1; transform: translateY(0); }
    to { opacity: 0; transform: translateY(calc(var(--rozie-toast-swipe-exit, var(--rto-swipe-exit, 1)) * 100%)); }
    .rozie-toast--exiting.rozie-toast--swipe-exit {
      animation-name: rozie-toast-swipe-exit-x;
    }
    .rozie-toaster--top-center .rozie-toast--exiting.rozie-toast--swipe-exit,
    .rozie-toaster--bottom-center .rozie-toast--exiting.rozie-toast--swipe-exit {
      animation-name: rozie-toast-swipe-exit-y;
    }
    .rozie-toast-spinner {
      flex: 0 0 auto;
      width: var(--rozie-toast-spinner-size, var(--rto-spinner-size, 1em));
      height: var(--rozie-toast-spinner-size, var(--rto-spinner-size, 1em));
      border: 2px solid color-mix(in srgb, var(--rozie-toast-spinner-color, var(--rto-spinner-color, currentColor)) 25%, transparent);
      border-top-color: var(--rozie-toast-spinner-color, var(--rto-spinner-color, currentColor));
      border-radius: 50%;
      animation: rozie-toast-spin 0.75s linear infinite;
    }
    to { transform: rotate(360deg); }
    .rozie-toast-message {
      flex: 1 1 auto;
      font-size: var(--rozie-toast-font-size, var(--rto-font-size, 0.9rem));
    }
    .rozie-toast-action {
      flex: 0 0 auto;
      padding: 0.2rem 0.6rem;
      font: inherit;
      font-weight: 600;
      line-height: 1.2;
      color: inherit;
      background: transparent;
      border: 1px solid currentColor;
      border-radius: 4px;
      cursor: pointer;
    }
    .rozie-toast-action:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 2px;
    }
    .rozie-toast-close {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--rozie-toast-close-size, var(--rto-close-size, 1.25rem));
      height: var(--rozie-toast-close-size, var(--rto-close-size, 1.25rem));
      padding: 0;
      font-size: 1.1rem;
      line-height: 1;
      color: inherit;
      background: transparent;
      border: none;
      border-radius: 0.25rem;
      opacity: var(--rozie-toast-close-opacity, var(--rto-close-opacity, 0.75));
      cursor: pointer;
    }
    .rozie-toast-close:hover {
      opacity: 1;
    }
  `],
})
export class Toaster {
  private __rozieNgZone = inject(NgZone);
  /**
   * Which corner the toast stack renders in: `'top-left'`, `'top-right'`, `'top-center'`, `'bottom-left'`, `'bottom-right'`, or `'bottom-center'`. Drives the fixed-position layout and the stack direction.
   */
  position: import('@angular/core').InputSignal<string> = input<string>('bottom-right');
  /**
   * Default auto-dismiss time in milliseconds, applied to any toast that does not pass its own `duration`. `0` (or a per-toast `duration` of `0`) makes the toast sticky — it stays until explicitly dismissed.
   */
  duration: import('@angular/core').InputSignal<number> = input<number>(4000);
  /**
   * Maximum number of visible toasts (`0` = unlimited). When the queue exceeds this, the oldest toasts drop off the stack.
   */
  max: import('@angular/core').InputSignal<number> = input<number>(0);
  /**
   * Opt **out** of pausing the auto-dismiss timers while the pointer is over the stack. By default hovering pauses every timer and leaving restarts them; set this to keep toasts dismissing on schedule regardless of hover.
   */
  disablePauseOnHover: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Accessible name for the toaster's landmark (`role="region"`), applied as its `aria-label`. Defaults to `'Notifications'` when not set, so assistive tech can navigate to the toast stack as a landmark.
   */
  ariaLabel: import('@angular/core').InputSignal<string | null> = input<string | null>(null);
  /**
   * Opt **out** of pointer swipe-to-dismiss. By default, dragging a toast past 45% of its own width/height (direction auto-derived from `position`) or a fast flick dismisses it with reason `'swipe'`; a short drag springs back. A drag starting on the close button (or any button/link) never swipes.
   */
  disableSwipe: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Opt **in** to a sonner-style collapsed stack: a single-cell grid overlay with depth-driven transforms (toasts at depth 3+ fade to invisible), newest on top. Hovering the region or moving keyboard focus into it expands to the normal flex-column stack; leaving re-collapses. `false` (default) renders the plain flex column at all times.
   */
  stacked: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Opt **out** of the toaster's own announcements. By default the toaster keeps two visually hidden live regions mounted — a polite `role="status"` one and an assertive `role="alert"` one — and writes each toast's `message` into one of them (`error` toasts into the assertive region, every other type into the polite one). Set this when the `#toast` slot content supplies its own `role` / `aria-live`: the toaster then renders no live regions, so nothing is announced twice or nested.
   */
  disableAnnounce: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  toasts = signal<any[]>([]);
  seq = signal(0);
  swipe = signal<any>(null);
  dismissed: import('@angular/core').OutputEmitterRef<ToastDismissedPayload> = output<ToastDismissedPayload>();
  @ContentChild('toast', { read: TemplateRef }) toastTpl?: TemplateRef<ToastCtx>;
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

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.unmounted = true;
      this.teardownTimers();
    });
  }

  // Mutable cross-render scratch (NOT reactive): per-id timer bookkeeping. A
  // top-level `let` → React useRef (it escapes into $onUnmount's effect, so the
  // emitter hoists it). The id counter lives in $data.seq instead (see <data>).
  //
  // Shape: { [id]: { handle, startedAt, remaining } }. `pauseTimers` clears the
  // live setTimeout handle but KEEPS the entry with a decremented `remaining` —
  // the remainder IS the state (this is what makes the hover pause PRECISE
  // instead of a full restart). `resumeTimers` re-arms with exactly that
  // remainder. `clearTimer`/the full-teardown helper below are the only ways an
  // entry is actually removed from the map.
  timers = {};
  // Per-id handles for the ~350ms exit-removal failsafe (the fallback that
  // removes a toast if its @animationend never fires). Tracked in a module map
  // — NOT an anonymous window.setTimeout — so teardownTimers ($onUnmount /
  // clear()) can cancel a pending failsafe (else it fires post-unmount and
  // writes $data on a torn-down instance) and removeToast can cancel it
  // first-wins when @animationend beats it. Escapes into $onUnmount's effect →
  // React hoists it to useRef alongside `timers`.
  exitFailsafes = {};
  // Set true in $onUnmount; read by promise()'s settle guard (never-resurrect
  // a toast after the host itself is gone). A top-level `let` → React useRef
  // (it escapes into $onUnmount's effect).
  unmounted = false;
  // Same-tick id-uniqueness guard for React. The id counter lives in reactive
  // $data.seq (persists across renders), but React batches setState so within a
  // SINGLE synchronous tick two show() calls read the SAME stale $data.seq →
  // duplicate ids. `seqLocal` is a plain counter incremented SYNCHRONOUSLY in
  // show(); it survives the same tick (and, because show() is an $expose verb,
  // the emitter hoists it to a persistent useRef on React too — but the design
  // does NOT depend on that: `Math.max($data.seq, seqLocal)` is correct whether
  // seqLocal persists OR resets per render, since the monotonic $data.seq
  // carries the high-water mark across any reset). On the other five targets
  // $data.seq is synchronous, so the two simply stay in lockstep. Result:
  // strictly-increasing, collision-free ids on all six with NO randomness.
  seqLocal = 0;
  // Hover-pause flag: true while the pointer is over the stack (set by
  // pauseTimers, cleared by resumeTimers). Read by patch() so a duration change
  // arriving mid-hover stores the new remainder WITHOUT arming a live timer
  // (which would dismiss the toast while it is still hovered) — resume arms it
  // on leave. A top-level `let` reachable from the $expose verbs (patch/show →
  // startTimer) and the @mouseenter/@mouseleave handlers, so React hoists it to
  // useRef (persistent) like `timers`.
  paused = false;
  // The ACTIVE pointer-drag gesture's non-visual bookkeeping: { id, axis, sign,
  // size, startX, startY, startTime } | null (set on @pointerdown, read on
  // @pointermove/@pointerup, cleared on @pointerup/@pointercancel). Referenced
  // ONLY from the four onToastPointer* handlers below, which are bound ONLY via
  // template `@pointerdown`/`@pointermove`/`@pointerup`/`@pointercancel` — the
  // template-@event-handler reachability root (Quick 260717-8zb Task 3 Item 6,
  // hoistModuleLet.ts) hoists this to useRef on React so it persists across the
  // re-renders the sibling `$data.swipe` write triggers mid-gesture. Never read
  // directly in the template — script-only bookkeeping.
  swipeGesture: any = null;
  // ---- timers ------------------------------------------------------------
  startTimer = (toast: any) => {
    if (!toast || !toast.duration || toast.duration <= 0) return;
    if (typeof window === 'undefined') return;
    // Belt-and-braces: clear any pre-existing live handle for this id before
    // overwriting the entry, so a re-arm never orphans a running timeout.
    const existing = this.timers[toast.id];
    if (existing && existing.handle != null) window.clearTimeout(existing.handle);
    const remaining = toast.duration;
    const handle = window.setTimeout(() => this.dismissBegin(toast.id, 'timeout'), remaining);
    this.timers[toast.id] = {
      handle,
      startedAt: Date.now(),
      remaining
    };
  };
  clearTimer = (id: any) => {
    const entry = this.timers[id];
    if (entry && entry.handle != null && typeof window !== 'undefined') window.clearTimeout(entry.handle);
    delete this.timers[id];
  };
  // Pauses every live timer WITHOUT losing the remainder: clears the handle,
  // decrements `remaining` by the elapsed time, and KEEPS the entry (does NOT
  // delete it — the old v1 shortcut deleted entries here, which is why leave
  // had to do a full restart).
  pauseTimers = () => {
    this.paused = true;
    if (typeof window === 'undefined') return;
    for (const id in this.timers) {
      const entry = this.timers[id];
      // Idempotent: an entry already paused (handle cleared) keeps its stored
      // remainder. A second pause must NOT re-subtract elapsed against the
      // original startedAt — that drove `remaining` negative and stranded the
      // toast forever once resume saw the non-positive value.
      if (entry.handle == null) continue;
      window.clearTimeout(entry.handle);
      const elapsed = Date.now() - entry.startedAt;
      // Clamp so a late pause (e.g. a background-tab timer that overran) can
      // never store a negative remainder.
      const remaining = Math.max(0, entry.remaining - elapsed);
      this.timers[id] = {
        handle: null,
        startedAt: entry.startedAt,
        remaining
      };
    }
  };
  // Re-arms every paused timer with EXACTLY its stored remainder (called on
  // mouse leave). An entry with a non-positive remainder is left un-armed
  // (it will be cleaned up by the next dismiss/clear pass) rather than firing
  // immediately from inside this loop.
  resumeTimers = () => {
    this.paused = false;
    if (typeof window === 'undefined') return;
    for (const id in this.timers) {
      const entry = this.timers[id];
      // Only re-arm entries that are actually paused (handle cleared). A live
      // handle is left alone — re-arming it would orphan the running timeout.
      if (entry.handle != null) continue;
      if (entry.remaining == null || entry.remaining <= 0) {
        // Its deadline elapsed while paused (a background-tab overrun, or a
        // remainder clamped to 0): treat as EXPIRED and dismiss now — its time
        // is up — rather than leaving it un-armed and stranded forever.
        this.dismissBegin(id, 'timeout');
        continue;
      }
      const remaining = entry.remaining;
      const handle = window.setTimeout(() => this.dismissBegin(id, 'timeout'), remaining);
      this.timers[id] = {
        handle,
        startedAt: Date.now(),
        remaining
      };
    }
  };
  // FULL teardown: clears every live handle AND drops every entry (unlike
  // pauseTimers, which deliberately keeps entries to hold their remainders).
  // clear() and $onUnmount can no longer reuse pauseTimers for this reason.
  teardownTimers = () => {
    if (typeof window !== 'undefined') {
      for (const id in this.timers) {
        const entry = this.timers[id];
        if (entry.handle != null) window.clearTimeout(entry.handle);
      }
      // Also cancel every pending exit failsafe — otherwise a removal timeout
      // scheduled just before unmount/clear() fires afterward and writes $data.
      for (const id in this.exitFailsafes) {
        if (this.exitFailsafes[id] != null) window.clearTimeout(this.exitFailsafes[id]);
      }
    }
    this.timers = {};
    this.exitFailsafes = {};
  };
  // ---- queue (imperative handle implementations) -------------------------
  // An action button's spec, normalized once at the entry points (show / patch). Kept only
  // when `onClick` is a function — a label with nothing to call would render a dead button.
  normAction = (a: any) => a && typeof a.onClick === 'function' ? {
    label: a.label != null ? String(a.label) : '',
    onClick: a.onClick
  } : null;
  show = (input?: {
    message?: string;
    type?: 'info' | 'success' | 'error' | 'warning' | 'loading';
    duration?: number;
    id?: string | number;
    action?: {
      label?: string;
      onClick: (ctx: {
        id: string;
        data: unknown;
      }) => void;
    };
    data?: unknown;
  }): string => {
    const __max = this.max();
    const t = input || {};
    let id;
    if (t.id != null) {
      // Coerce a consumer-supplied id to a String once, at the single entry
      // point. Ids flow through the `timers` map (whose `for (const id in …)`
      // keys are ALWAYS strings) and every downstream `t.id === id` strict
      // comparison; a numeric consumer id (`show({ id: 42 })`) would otherwise
      // stop matching after a hover pause/resume re-arms with the string key.
      id = String(t.id);
    } else {
      // Take the high-water mark of the persistent-but-tick-stale $data.seq and
      // the synchronous-but-maybe-per-render seqLocal (see the <script> comment)
      // so same-tick multi-show yields DISTINCT ids on React too. Read both
      // BEFORE writing either (no read-after-write of $data.seq → ROZ138-safe).
      const s = Math.max(this.seq(), this.seqLocal);
      id = 't' + s;
      this.seqLocal = s + 1;
      this.seq.set(s + 1);
    }
    const toast = {
      id,
      message: t.message != null ? t.message : '',
      type: t.type || 'info',
      duration: t.duration != null ? t.duration : this.duration(),
      // Rendered as a button in the default toast; see runAction().
      action: this.normAction(t.action),
      // Consumer payload, carried untouched: in the #toast slot scope, the `dismissed`
      // payload and the action callback (e.g. the thread an "Undo" restores).
      data: t.data !== undefined ? t.data : null
    };
    // ONE self-referential assignment so the React emitter lowers it to the
    // concurrent-safe functional updater `setToasts(prev => …)` (it only does so
    // when the RHS reads $data.toasts DIRECTLY — a via-a-local form lowered to a
    // stale-closure `setToasts(<value>)`, losing the first of two same-tick
    // toasts). slice() start: keep the newest `max` when over the cap
    // (Math.max(0, len+1-max)), else slice(0) = the whole fresh array.
    this.toasts.set(this.toasts().concat([toast]).slice(__max > 0 ? Math.max(0, this.toasts().length + 1 - __max) : 0));
    this.startTimer(toast);
    return id;
  };
  // ---- exit lifecycle ------------------------------------------------------
  // Deliberately exceeds the 200ms default --rozie-toast-exit-duration token
  // comfortably; a consumer overriding the exit duration beyond ~350ms gets cut
  // short by this failsafe (documented in docs/components/toast.md).
  EXIT_FAILSAFE_MS = 350;
  // Idempotent removal: filters the entry out of $data.toasts. Safe to call
  // twice (from the inline @animationend binding AND the failsafe) — the
  // second call is a harmless no-op filter over an already-absent id.
  removeToast = (id: any) => {
    // Cancel any pending exit failsafe for this id (first-wins: @animationend
    // beating the ~350ms timeout, or vice-versa — either way, only one removal).
    if (typeof window !== 'undefined' && this.exitFailsafes[id] != null) {
      window.clearTimeout(this.exitFailsafes[id]);
    }
    delete this.exitFailsafes[id];
    this.toasts.set(this.toasts().filter((t: any) => t.id !== id));
  };
  // The single dismissal funnel every path routes through: the `dismiss(id)`
  // verb ('api'), the built-in close button ('close'), a timer expiry
  // ('timeout'), and a swipe past threshold ('swipe'). Idempotent via the
  // entry's `exiting` flag — a second call on an id already exiting (or
  // already gone) is a no-op, so a stray timeout firing mid-exit never
  // double-emits. `extra` (swipe only) carries `{ swipeExitSign }` so the
  // template can apply the direction-matched swipe-exit animation.
  dismissBegin = (id: any, reason: any, extra?: {
    swipeExitSign?: number;
  }) => {
    const entry = this.toasts().find((t: any) => t.id === id);
    if (!entry || entry.exiting) return;
    this.clearTimer(id);
    this.__rozieNgZone.run(() => this.dismissed.emit({
      toast: entry,
      reason
    }));
    this.toasts.set(this.toasts().map((t: any) => t.id === id ? {
      ...t,
      exiting: true,
      ...(extra || {})
    } : t));
    if (typeof window === 'undefined') {
      this.removeToast(id);
    } else {
      this.exitFailsafes[id] = window.setTimeout(() => this.removeToast(id), this.EXIT_FAILSAFE_MS);
    }
  };
  // The default toast's action button: run the consumer's callback with the toast's id and
  // data, then dismiss with reason 'action'. Read before dismissing — the entry is replaced
  // (exiting: true) by dismissBegin. try/finally: dismissBegin MUST run even if onClick
  // throws (else the toast is stuck forever — it never dismisses and there is no other
  // event to route through the funnel). The error itself is NOT swallowed: it is left to
  // propagate out of the click handler like any other native DOM handler exception (every
  // target's own event-dispatch reports it — e.g. Vue logs "Unhandled error during
  // execution of native event handler" — matching the field's existing convention of never
  // wrapping a consumer callback in a silencing try/catch elsewhere in this codebase).
  runAction = (t: any) => {
    const a = t.action;
    if (!a) return;
    try {
      a.onClick({
        id: t.id,
        data: t.data
      });
    } finally {
      this.dismissBegin(t.id, 'action');
    }
  };
  dismiss = (id: string): void => {
    this.dismissBegin(id, 'api');
  };
  // clear() is bulk: immediate full teardown, NO per-toast exit animation and
  // NO emit (documented — see docs/components/toast.md).
  clear = (): void => {
    this.teardownTimers();
    this.toasts.set([]);
  };
  // ---- patch / promise ------------------------------------------------------
  // Update-in-place primitive: merges ONLY the present `{message,type,duration}`
  // keys into the matching entry via a fresh-array map (never in-place
  // mutation). Returns whether the id existed. A `duration` key clears+restarts
  // the timer (0 → sticky/no-arm; positive → arm); any other key leaves a
  // running timer untouched.
  patch = (id: string, changes?: {
    message?: string;
    type?: 'info' | 'success' | 'error' | 'warning' | 'loading';
    duration?: number;
    action?: {
      label?: string;
      onClick: (ctx: {
        id: string;
        data: unknown;
      }) => void;
    };
    data?: unknown;
  }): boolean => {
    const c = changes || {};
    let existed = false;
    const next = this.toasts().map((t: any) => {
      if (t.id !== id) return t;
      // Treat an EXITING entry as absent — never resurrect a toast whose
      // dismissal is already in flight (removal deferred to @animationend / the
      // failsafe). `existed` stays false → patch returns false, writes nothing,
      // arms no timer.
      if (t.exiting) return t;
      existed = true;
      const merged = {
        ...t
      };
      if (c.message !== undefined) merged.message = c.message;
      if (c.type !== undefined) merged.type = c.type;
      if (c.duration !== undefined) merged.duration = c.duration;
      if (c.action !== undefined) merged.action = this.normAction(c.action);
      if (c.data !== undefined) merged.data = c.data;
      return merged;
    });
    if (!existed) return false;
    this.toasts.set(next);
    if (c.duration !== undefined) {
      this.clearTimer(id);
      const patched = next.find((t: any) => t.id === id);
      if (this.paused) {
        // Hovered: store the new duration as the pending remainder WITHOUT
        // arming a live timer (which would dismiss the toast while the pointer
        // is still over the stack). resumeTimers() arms it on leave.
        if (patched && patched.duration > 0 && typeof window !== 'undefined') {
          this.timers[id] = {
            handle: null,
            startedAt: Date.now(),
            remaining: patched.duration
          };
        }
      } else {
        this.startTimer(patched);
      }
    }
    return true;
  };
  // The settle guard: a no-op if the host unmounted OR the toast was already
  // dismissed while the promise was still pending (never-resurrect).
  settlePromise = (id: any, type: any, messageOrFn: any, value: any) => {
    if (this.unmounted) return;
    // Never-resurrect: no-op if the toast is gone OR already exiting (its
    // dismissal is in flight — settling now would flip it back to a live
    // success/error toast and re-arm a timer).
    const entry = this.toasts().find((t: any) => t.id === id);
    if (!entry || entry.exiting) return;
    const message = typeof messageOrFn === 'function' ? messageOrFn(value) : messageOrFn;
    this.patch(id, {
      type,
      message,
      duration: this.duration()
    });
  };
  // Sugar over show()+patch(): shows a sticky loading toast synchronously
  // (returns its id immediately — the consumer already holds `p`), then patches
  // the SAME entry to success/error on settle (the auto-dismiss timer starts AT
  // SETTLE, via patch's duration-key restart). Never returns/derives a new
  // promise — `p`'s own .then/.catch still fire for the consumer untouched.
  promise = (p: Promise<unknown>, opts?: {
    loading?: string;
    success?: string | ((value: unknown) => string);
    error?: string | ((err: unknown) => string);
  }): string => {
    const o = opts || {};
    const id = this.show({
      type: 'loading',
      duration: 0,
      message: o.loading
    });
    if (p && typeof p.then === 'function') {
      p.then((value: any) => this.settlePromise(id, 'success', o.success, value)).catch((err: any) => this.settlePromise(id, 'error', o.error, err));
    }
    return id;
  };
  // ---- swipe-to-dismiss ------------------------------------------------------
  // Axis + dismiss-direction sign, purely derived from the corner (no per-
  // gesture state needed for these two — they only depend on $props.position).
  swipeAxisFor = (position: any) => position === 'top-center' || position === 'bottom-center' ? 'y' : 'x';
  swipeSignFor = (position: any) => {
    if (position === 'top-right' || position === 'bottom-right') return 1;
    if (position === 'top-left' || position === 'bottom-left') return -1;
    if (position === 'bottom-center') return 1;
    return -1; // top-center
  };
  onToastPointerDown = (t: any, event: any) => {
    const __position = this.position();
    if (this.disableSwipe()) return;
    if (event.button != null && event.button !== 0) return;
    // Ignore drags starting on the close button / any button-or-link chrome.
    const chrome = event.target && event.target.closest ? event.target.closest('button, a') : null;
    if (chrome) return;
    const axis = this.swipeAxisFor(__position);
    const sign = this.swipeSignFor(__position);
    const el = event.currentTarget;
    const size = axis === 'x' ? el.offsetWidth : el.offsetHeight;
    this.swipeGesture = {
      id: t.id,
      axis,
      sign,
      size,
      startX: event.clientX,
      startY: event.clientY,
      startTime: Date.now()
    };
    if (el && el.setPointerCapture) {
      try {
        el.setPointerCapture(event.pointerId);
      } catch (e: any) {
        // Some embedded contexts throw on setPointerCapture — swipe still
        // works without capture (just loses "keeps tracking off-element").
      }
    }
  };
  onToastPointerMove = (t: any, event: any) => {
    if (this.disableSwipe()) return;
    const gesture = this.swipeGesture;
    if (!gesture || gesture.id !== t.id) return;
    const raw = gesture.axis === 'x' ? event.clientX - gesture.startX : event.clientY - gesture.startY;
    const towardDismiss = raw * gesture.sign > 0;
    const d = towardDismiss ? raw : raw * 0.15;
    this.swipe.set({
      id: t.id,
      d,
      axis: gesture.axis,
      sign: gesture.sign,
      size: gesture.size
    });
  };
  onToastPointerUp = (t: any, event: any) => {
    if (this.disableSwipe()) return;
    const gesture = this.swipeGesture;
    this.swipeGesture = null;
    // Local named `dragState`, NOT `swipe` — a local `swipe` would shadow the
    // reactive `$data.swipe` key on Svelte 5 (top-level `let swipe = $state(…)`
    // self-shadow TDZ: `const swipe = swipe` then `swipe = null` throws
    // "Cannot assign to constant"). Same collision class as the documented
    // $refs/$props self-shadow, just for a $data key.
    const dragState = this.swipe();
    this.swipe.set(null);
    if (!gesture || gesture.id !== t.id || !dragState) return;
    const elapsed = Math.max(1, Date.now() - gesture.startTime);
    const magnitude = dragState.d * gesture.sign;
    const velocity = magnitude / elapsed;
    if (magnitude > 0 && (magnitude > gesture.size * 0.45 || velocity > 0.11)) {
      this.dismissBegin(t.id, 'swipe', {
        swipeExitSign: gesture.sign
      });
    }
  };
  onToastPointerCancel = (t: any) => {
    if (this.disableSwipe()) return;
    if (this.swipeGesture && this.swipeGesture.id === t.id) this.swipeGesture = null;
    if (this.swipe() && this.swipe().id === t.id) this.swipe.set(null);
  };
  // ---- stacked mode ----------------------------------------------------------
  // Depth from newest: the newest toast (last in the array — show() appends)
  // is depth 0; each older toast is one deeper. Corner-independent — the
  // collapsed grid overlay ignores flex-direction/column-reverse entirely, so
  // this needs no position-aware math.
  //
  // quick 260716-npt Finding 3 (perf): depth USED to be a per-toast
  // `$data.toasts.findIndex(...)` scan invoked from toastStyle() for every row
  // — O(n) work × n toasts rendered = O(n^2) per render. The template's r-for
  // already computes each row's array index for free (the r-for bare-comma
  // index form, `t, ti in ...` — see TreeNode.rozie/Table.rozie precedent), so
  // depth(ti) is now O(1) arithmetic off that index — no scan, and `t`'s id
  // can never be "not found" via this call path (ti IS t's own index), so the
  // old idx===-1→0 fallback collapses to unreachable-by-construction (same
  // observable semantics: newest=depth 0, older=length-1-idx).
  depth = (ti: any) => this.toasts().length - 1 - ti;
  // String-form `:style` for the toast row. ALWAYS carries `--rozie-toast-depth`
  // (a no-op unless `stacked` is on — CSS reads it only inside
  // `.rozie-toaster--stacked`), plus EITHER the active drag transform (while
  // $data.swipe tracks this id) OR the swipe-exit sign custom property (once
  // `dismissBegin('swipe')` flipped `t.swipeExitSign`). Drag/exit never overlap.
  toastStyle = (t: any, ti: any) => {
    const depthDecl = '--rozie-toast-depth: ' + this.depth(ti) + ';';
    if (t.exiting) {
      return t.swipeExitSign != null ? depthDecl + ' --rozie-toast-swipe-exit: ' + t.swipeExitSign + ';' : depthDecl;
    }
    // Local named `dragState`, NOT `swipe` — see the onToastPointerUp comment
    // above (Svelte 5 $data-key self-shadow).
    const dragState = this.swipe();
    if (!dragState || dragState.id !== t.id) return depthDecl;
    const translate = dragState.axis === 'x' ? 'translateX(' + dragState.d + 'px)' : 'translateY(' + dragState.d + 'px)';
    const magnitude = dragState.d * dragState.sign;
    const opacity = magnitude > 0 && dragState.size > 0 ? Math.max(0.3, 1 - magnitude / dragState.size) : 1;
    return depthDecl + ' transform: ' + translate + '; opacity: ' + opacity + '; transition: none;';
  };
  // ---- hover pause + keyboard-focus pause (WCAG 2.2.1) -------------------
  // `hovering`/`focusedWithin` are independent pause SOURCES that must compose:
  // leaving one must NOT resume the timers while the other is still active
  // (else a keyboard user tabbing to the action button while the pointer has
  // already left loses the toast to the timeout mid-interaction — the exact
  // 2.2.1 failure this fixes). Keyboard focus ALWAYS pauses regardless of
  // `disablePauseOnHover` — that prop's docs scope it to "the pointer is over
  // the stack"; gating the keyboard-only equivalent behind the same opt-out
  // would let an author silently ship a stack that fails 2.2.1 for
  // assistive-tech users while remaining "compliant-looking" for mouse users.
  // Both are top-level `let`s reachable only from these template-bound
  // handlers, same hoisting class as `paused`/`swipeGesture` above.
  hovering = false;
  focusedWithin = false;
  onMouseEnter = () => {
    this.hovering = true;
    if (this.disablePauseOnHover()) return;
    this.pauseTimers();
  };
  onMouseLeave = () => {
    this.hovering = false;
    if (this.disablePauseOnHover()) return;
    // Focus is still inside the region — do not resume out from under it.
    if (this.focusedWithin) return;
    this.resumeTimers();
  };
  onFocusIn = () => {
    this.focusedWithin = true;
    this.pauseTimers();
  };
  onFocusOut = (event: any) => {
    // focusout bubbles for EVERY focus change, including one child of the
    // region handing off to another (action button → close button). Only a
    // relatedTarget outside the region counts as actually leaving it.
    const region = event && event.currentTarget;
    const next = event && event.relatedTarget;
    if (region && next && region.contains && region.contains(next)) return;
    this.focusedWithin = false;
    // The pointer is still hovering (and hover-pause is enabled) — do not
    // resume out from under it.
    if (this.hovering && !this.disablePauseOnHover()) return;
    this.resumeTimers();
  };
  // ---- helpers -----------------------------------------------------------
  regionLabel = () => this.ariaLabel() != null ? this.ariaLabel() : 'Notifications';
  // ---- live-region projection ----------------------------------------------
  // The standing polite/assertive regions are a PURE PROJECTION of the toast
  // queue: each region renders one keyed line per matching toast, so a line lives
  // exactly as long as its toast (no second state, no timers, nothing to tear
  // down). A `patch()` that changes the message rewrites that toast's line in
  // place — that text change is what a screen reader announces — and a change to
  // or from 'error' moves the line between regions. Only 'error' is assertive;
  // every other type ('info' | 'success' | 'warning' | 'loading') is polite. The
  // regions are explicitly aria-atomic="false" so a new toast does not re-read
  // the lines of toasts still on screen. Plain functions called with `()` — NOT
  // $computed (playbook section 8) — and no $data write: render purity.
  //
  // A toast with NO message text (e.g. `show({ data, type: 'error' })` painted by a
  // `#toast` slot, or a `promise()` whose message function returns '') has nothing
  // to write into a region, so it must not become silent: its ROW carries the live
  // role itself (role="alert" for 'error', role="status" otherwise — each implies
  // its aria-live, so none is bound). `rowLiveRole` returns null for every other
  // toast (and under `disableAnnounce`), and a `:role` bound to null is omitted on
  // all six targets. A `patch()` that gives such a toast a message moves it to a
  // standing region and drops the row role (and the reverse).
  hasMessage = (t: any) => !!t.message && String(t.message).trim() !== '';
  politeToasts = () => this.toasts().filter((t: any) => this.hasMessage(t) && t.type !== 'error');
  assertiveToasts = () => this.toasts().filter((t: any) => this.hasMessage(t) && t.type === 'error');
  rowLiveRole = (t: any) => {
    if (this.disableAnnounce() || this.hasMessage(t)) return null;
    return t.type === 'error' ? 'alert' : 'status';
  };

  static ngTemplateContextGuard(
    _dir: Toaster,
    _ctx: unknown,
  ): _ctx is ToastCtx {
    return true;
  }

  private __rozieDestroyRef = inject(DestroyRef);

  private rozieSpread_0 = viewChild<ElementRef>('rozieSpread_0');

  private __rozieApplyAttrs = createRozieAttrApplier(inject(Renderer2));

  private __rozieGetHostAttrs = createRozieHostAttrsReader(inject(ElementRef));

  private __rozieSpread_0_effect = afterRenderEffect(() => {
    const el = this.rozieSpread_0()?.nativeElement;
    if (!el) return;
    this.__rozieApplyAttrs(el, this.__rozieGetHostAttrs());
  });

  private rozieListenersTarget_1 = viewChild<ElementRef>('rozieListenersTarget_1');

  private __rozieListenersRenderer = inject(Renderer2);

  private __rozieListenersDisposers_1: Array<() => void> = [];

  private __rozieListenersDestroyRegistered_1 = false;

  private __rozieListenersEffect_1 = effect(() => {
    const el = this.rozieListenersTarget_1()?.nativeElement;
    if (!el) return;
    for (const off of this.__rozieListenersDisposers_1) off();
    this.__rozieListenersDisposers_1 = [];
    const obj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (typeof v !== 'function') continue;
      const norm = k.startsWith('on') ? k.slice(2).toLowerCase() : k;
      const dispose = this.__rozieListenersRenderer.listen(el, norm, v as EventListener);
      this.__rozieListenersDisposers_1.push(dispose);
    }
    if (!this.__rozieListenersDestroyRegistered_1) {
      this.__rozieListenersDestroyRegistered_1 = true;
      this.__rozieDestroyRef.onDestroy(() => {
        for (const off of this.__rozieListenersDisposers_1) off();
        this.__rozieListenersDisposers_1 = [];
      });
    }
  });

  rozieDisplay(v: unknown): string { return __rozieDisplay(v); }

  rozieAttr(v: unknown): string | null { return __rozieAttr(v); }
}

export default Toaster;
