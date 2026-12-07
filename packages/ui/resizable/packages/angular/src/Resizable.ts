import { Component, ContentChild, DestroyRef, ElementRef, NgZone, Renderer2, TemplateRef, ViewEncapsulation, afterRenderEffect, computed, contentChildren, effect, forwardRef, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { NgClass, NgTemplateOutlet } from '@angular/common';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { RozieSlot, createRozieAttrApplier, createRozieHostAttrsReader, rozieAttr as __rozieAttr, rozieDisplay as __rozieDisplay, rozieModel } from '@rozie/runtime-angular';

import { clampPercent, percentFromPointer, nudge } from './internal/resizeMath';

// ---- derived view (plain functions, uniform ×6) ------------------------
// The current size, normalized + clamped. Plain function (called in template
// bindings AND handlers) — never $computed (a $computed is a value on React but
// an accessor on Solid; a plain fn reads uniformly).

interface StartCtx {}

interface HandleCtx {}

interface EndCtx {}

@Component({
  selector: 'rozie-resizable',
  standalone: true,
  imports: [NgTemplateOutlet, NgClass],
  template: `

    <div class="rozie-resizable" [ngClass]="{ 'rozie-resizable--vertical': isVertical(), 'rozie-resizable--horizontal': !isVertical(), 'rozie-resizable--dragging': dragging(), 'rozie-resizable--disabled': (disabled() || this.__rozieCvaDisabled()) }" #root [style]="sizeStyle()" #rozieSpread_0 #rozieListenersTarget_1>
      
      <div class="rozie-resizable-panel rozie-resizable-panel--start">
        <ng-container *ngTemplateOutlet="(startTpl ?? __rozieFillMap()['start'] ?? templates()?.['start'])" />
      </div>

      
      <div class="rozie-resizable-handle" role="separator" tabindex="0" [attr.aria-orientation]="rozieAttr(isVertical() ? 'horizontal' : 'vertical')" [attr.aria-valuenow]="rozieAttr(currentSize())" [attr.aria-valuemin]="min()" [attr.aria-valuemax]="max()" [attr.aria-disabled]="!!(disabled() || this.__rozieCvaDisabled())" [attr.aria-label]="ariaLabel()" (pointerdown)="onPointerDown($event)" (pointermove)="onPointerMove($event)" (pointerup)="onPointerUp($event)" (keydown)="onKeydown($event)">
        @if ((handleTpl ?? __rozieFillMap()['handle'] ?? templates()?.['handle'])) {
    <ng-container *ngTemplateOutlet="(handleTpl ?? __rozieFillMap()['handle'] ?? templates()?.['handle'])" />
    } @else {

          <span class="rozie-resizable-grip" aria-hidden="true"></span>
        
    }
      </div>

      
      <div class="rozie-resizable-panel rozie-resizable-panel--end">
        <ng-container *ngTemplateOutlet="(endTpl ?? __rozieFillMap()['end'] ?? templates()?.['end'])" />
      </div>
    </div>

  `,
  styles: [`
    :host(rozie-resizable) { display: contents; }
    .rozie-resizable {
      display: flex;
      position: relative;
      box-sizing: border-box;
      width: 100%;
      height: 100%;
      font: var(--rozie-resizable-font, inherit);
    }
    .rozie-resizable--horizontal {
      flex-direction: row;
    }
    .rozie-resizable--vertical {
      flex-direction: column;
    }
    .rozie-resizable-panel {
      box-sizing: border-box;
      overflow: auto;
    }
    .rozie-resizable-panel--start {
      flex: 0 0 auto;
    }
    .rozie-resizable--horizontal .rozie-resizable-panel--start {
      width: var(--rozie-resizable-size, var(--rrz-size, 50%));
      height: 100%;
    }
    .rozie-resizable--vertical .rozie-resizable-panel--start {
      height: var(--rozie-resizable-size, var(--rrz-size, 50%));
      width: 100%;
    }
    .rozie-resizable-panel--end {
      flex: 1 1 0;
      min-width: 0;
      min-height: 0;
    }
    .rozie-resizable-handle {
      flex: 0 0 var(--rozie-resizable-handle-size, var(--rrz-handle-size, 0.5rem));
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--rozie-resizable-handle-bg, var(--rrz-handle-bg, rgba(0, 0, 0, 0.08)));
      outline: none;
      transition: background-color 0.15s;
      touch-action: none;
    }
    .rozie-resizable--horizontal .rozie-resizable-handle {
      cursor: col-resize;
      align-self: stretch;
    }
    .rozie-resizable--vertical .rozie-resizable-handle {
      cursor: row-resize;
    }
    .rozie-resizable-handle:hover {
      background: var(--rozie-resizable-handle-hover-bg, var(--rrz-handle-hover-bg, rgba(0, 0, 0, 0.16)));
    }
    .rozie-resizable-handle:focus-visible {
      box-shadow: 0 0 0 var(--rozie-resizable-focus-ring-width, var(--rrz-focus-ring-width, 2px))
        var(--rozie-resizable-focus-ring-color, var(--rrz-focus-ring-color, rgba(0, 102, 204, 0.5)));
      z-index: 1;
    }
    .rozie-resizable--dragging .rozie-resizable-handle {
      background: var(--rozie-resizable-handle-active-bg, var(--rozie-resizable-accent, var(--rrz-handle-active-bg, var(--rrz-accent, #0066cc))));
    }
    .rozie-resizable-grip {
      display: block;
      border-radius: 999px;
      background: var(--rozie-resizable-grip-bg, var(--rrz-grip-bg, rgba(0, 0, 0, 0.35)));
    }
    .rozie-resizable--horizontal .rozie-resizable-grip {
      width: var(--rozie-resizable-grip-thickness, var(--rrz-grip-thickness, 2px));
      height: var(--rozie-resizable-grip-length, var(--rrz-grip-length, 1.5rem));
    }
    .rozie-resizable--vertical .rozie-resizable-grip {
      height: var(--rozie-resizable-grip-thickness, var(--rrz-grip-thickness, 2px));
      width: var(--rozie-resizable-grip-length, var(--rrz-grip-length, 1.5rem));
    }
    .rozie-resizable--disabled .rozie-resizable-handle {
      cursor: default;
      opacity: var(--rozie-resizable-disabled-opacity, var(--rrz-disabled-opacity, 0.55));
    }
  `],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => Resizable),
      multi: true,
    },
  ],
  host: { '(focusout)': '__rozieCvaOnTouched()' },
})
export class Resizable {
  private __rozieNgZone = inject(NgZone);
  /**
   * The first (`start`) panel's size as a percent of the container along the split axis (its width when `direction="horizontal"`, its height when `"vertical"`). Two-way via `r-model:size`. As the sole `model: true` prop it drives the Angular `ControlValueAccessor`, so the splitter position **is** a form control (`[(ngModel)]` / `[formControl]` bind directly). Every commit (drag, keyboard, or a programmatic `applySize`) is clamped to `[min, max]` and written back.
   * @example
   * <rozie-resizable [(size)]="split" [min]="20" [max]="80" direction="horizontal" />
   */
  readonly __rozieModelIn_size: import('@angular/core').InputSignal<number | undefined> = input<number | undefined>(undefined, { alias: 'size' });
  sizeChange: import('@angular/core').OutputEmitterRef<number> = output<number>();
  size: import('@angular/core').ModelSignal<number> = rozieModel<number, import('@angular/core').ModelSignal<number>>(this.__rozieModelIn_size, this.sizeChange, 50, { signal, computed, untracked });
  /**
   * The split axis. `'horizontal'` (default) lays the two panels out side-by-side with a vertical drag handle between them (`size` is the first panel's **width**); `'vertical'` stacks them with a horizontal handle (`size` is the first panel's **height**). Also sets the handle's `aria-orientation`.
   */
  direction: import('@angular/core').InputSignal<string> = input<string>('horizontal');
  /**
   * The minimum `size` percent — the first panel can never be dragged or nudged below this. Clamps every commit.
   */
  min: import('@angular/core').InputSignal<number> = input<number>(10);
  /**
   * The maximum `size` percent — the first panel can never be dragged or nudged beyond this (so the second panel keeps at least `100 - max` percent). Clamps every commit.
   */
  max: import('@angular/core').InputSignal<number> = input<number>(90);
  /**
   * Disable resizing — the handle becomes non-interactive (pointer drag and keyboard are ignored) and the panels lock at the current `size`. Also sets the Angular `ControlValueAccessor` disabled state.
   */
  disabled: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Accessible name applied to the `role="separator"` handle (its `aria-label`). The handle has no visible text of its own, so a screen reader needs this to announce it. Defaults to `"Resize panels"`.
   */
  ariaLabel: import('@angular/core').InputSignal<string> = input<string>('Resize panels');
  dragging = signal(false);
  root = viewChild<ElementRef<HTMLDivElement>>('root');
  resize: import('@angular/core').OutputEmitterRef<unknown> = output<unknown>();
  @ContentChild('start', { read: TemplateRef }) startTpl?: TemplateRef<StartCtx>;
  @ContentChild('handle', { read: TemplateRef }) handleTpl?: TemplateRef<HandleCtx>;
  @ContentChild('end', { read: TemplateRef }) endTpl?: TemplateRef<EndCtx>;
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

  currentSize = () => {
    const __size = this.size();
    const __min = this.min();
    const raw = typeof __size === 'number' ? __size : __min;
    return clampPercent(raw, __min, this.max());
  };
  isVertical = () => this.direction() === 'vertical';
  // Inline CSS custom property positioning the panels. Read BARE in the template
  // via :style — a plain object literal, recomputed each render.
  sizeStyle = () => ({
    '--rozie-resizable-size': this.currentSize() + '%'
  });
  // ---- write funnel (single $emit site) ----------------------------------
  // Clamp, write the model, emit resize. The SOLE $emit('resize') site so the
  // React prop-destructure for onResize hoists exactly once.
  commitSize = (raw: any) => {
    const next = clampPercent(raw, this.min(), this.max());
    this.__rozieNgZone.run(() => (this.size.set(next), this.__rozieCvaOnChange(this.size())));
    this.__rozieNgZone.run(() => this.resize.emit({
      size: next
    }));
  };
  // ---- pointer drag (template @event + pointer capture) ------------------
  // $refs.root is post-mount-only (ROZ123-safe): read inside these handlers.
  onPointerDown = (e: any) => {
    if ((this.disabled() || this.__rozieCvaDisabled())) return;
    if (e && e.preventDefault) e.preventDefault();
    this.dragging.set(true);
    // Capture the pointer on the handle so move/up keep firing on it even when the
    // pointer leaves the handle mid-drag.
    if (e && e.currentTarget && e.currentTarget.setPointerCapture && e.pointerId != null) {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };
  onPointerMove = (e: any) => {
    if (!this.dragging() || (this.disabled() || this.__rozieCvaDisabled())) return;
    const root = this.root()?.nativeElement;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    const pct = this.isVertical() ? percentFromPointer(e.clientY, rect.top, rect.height) : percentFromPointer(e.clientX, rect.left, rect.width);
    this.commitSize(pct);
  };
  onPointerUp = (e: any) => {
    if (!this.dragging()) return;
    this.dragging.set(false);
    if (e && e.currentTarget && e.currentTarget.releasePointerCapture && e.pointerId != null) {
      if (e.currentTarget.hasPointerCapture && e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };
  // ---- keyboard (role="separator") ---------------------------------------
  // Arrow keys nudge by 1% (toward/away from the start panel along the axis);
  // Home/End jump to min/max. Matches the WAI-ARIA window-splitter pattern.
  onKeydown = (e: any) => {
    const __min = this.min();
    const __max = this.max();
    if ((this.disabled() || this.__rozieCvaDisabled())) return;
    const key = e ? e.key : '';
    const vertical = this.isVertical();
    const decKey = vertical ? 'ArrowUp' : 'ArrowLeft';
    const incKey = vertical ? 'ArrowDown' : 'ArrowRight';
    if (key === decKey) {
      if (e) e.preventDefault();
      this.commitSize(nudge(this.currentSize(), -1, __min, __max));
    } else if (key === incKey) {
      if (e) e.preventDefault();
      this.commitSize(nudge(this.currentSize(), 1, __min, __max));
    } else if (key === 'Home') {
      if (e) e.preventDefault();
      this.commitSize(__min);
    } else if (key === 'End') {
      if (e) e.preventDefault();
      this.commitSize(__max);
    }
  };
  // ---- imperative handle -------------------------------------------------
  // applySize(percent) — set the split programmatically (clamped + emits resize).
  // reset() — recentre to the midpoint of [min, max].
  // COLLISION NOTE: the verb is `applySize`, NOT the natural `setSize` — the model
  // prop is `size`, so the React emitter auto-generates a `setSize` state setter.
  // A `$expose` verb named `setSize` collapses onto that setter ident and trips
  // ROZ524 (it fires as an INTERNAL diagnostic because the Phase-46 deconfliction
  // pass does NOT rename inside an `$expose`-verb closure — see the emitter-gap
  // note in the family README). `apply<X>` is the listbox/data-table precedent for
  // dodging a generated React setter. It is also NOT `resize` (→ ROZ121 emit clash)
  // and NOT a host-element member.
  applySize = (percent: any) => this.commitSize(percent);
  reset = () => this.commitSize((this.min() + this.max()) / 2);

  private __rozieCvaOnChange: (v: number) => void = () => {};
  private __rozieCvaOnTouchedFn: () => void = () => {};
  protected __rozieCvaDisabled = signal(false);

  writeValue(v: number | null): void {
    this.size.set(v ?? 50);
  }
  registerOnChange(fn: (v: number) => void): void {
    this.__rozieCvaOnChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.__rozieCvaOnTouchedFn = fn;
  }
  setDisabledState(isDisabled: boolean): void {
    this.__rozieCvaDisabled.set(isDisabled);
  }
  __rozieCvaOnTouched(): void {
    this.__rozieCvaOnTouchedFn();
  }

  static ngTemplateContextGuard(
    _dir: Resizable,
    _ctx: unknown,
  ): _ctx is StartCtx | HandleCtx | EndCtx {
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

export default Resizable;
