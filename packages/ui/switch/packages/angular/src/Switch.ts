import { Component, ContentChild, DestroyRef, ElementRef, NgZone, Renderer2, TemplateRef, ViewEncapsulation, afterRenderEffect, computed, contentChildren, effect, forwardRef, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { NgClass, NgTemplateOutlet } from '@angular/common';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { RozieSlot, createRozieAttrApplier, createRozieHostAttrsReader, rozieAttr as __rozieAttr, rozieDisplay as __rozieDisplay, rozieModel } from '@rozie/runtime-angular';

interface DefaultCtx {
  $implicit: { checked: any; toggle: any };
  checked: any;
  toggle: any;
}

@Component({
  selector: 'rozie-switch',
  standalone: true,
  imports: [NgTemplateOutlet, NgClass],
  template: `

    <button #control type="button" class="rozie-switch" [ngClass]="{ 'rozie-switch--checked': isChecked(), 'rozie-switch--disabled': (disabled() || this.__rozieCvaDisabled()) }" role="switch" [attr.tabindex]="rozieAttr(controlTabindex())" [disabled]="!!(disabled() || this.__rozieCvaDisabled())" [attr.aria-checked]="!!modelValue()" [attr.aria-disabled]="!!(disabled() || this.__rozieCvaDisabled())" [attr.aria-readonly]="!!readonly()" [attr.aria-label]="rozieAttr(ariaLabel())" #rozieSpread_0 (click)="onClick()" (keydown)="onKeydown($event)" #rozieListenersTarget_1>
      @if ((defaultTpl ?? __rozieFillMap()['defaultSlot'] ?? templates()?.['defaultSlot'])) {
    <ng-container *ngTemplateOutlet="(defaultTpl ?? __rozieFillMap()['defaultSlot'] ?? templates()?.['defaultSlot']); context: { $implicit: { checked: isChecked(), toggle: toggle }, checked: isChecked(), toggle: toggle }" />
    } @else {

        <span class="rozie-switch-track">
          <span class="rozie-switch-thumb"></span>
        </span>
      
    }
    </button>

  `,
  styles: [`
    :host(rozie-switch) { display: contents; }
    .rozie-switch {
      display: inline-flex;
      align-items: center;
      box-sizing: border-box;
      padding: 0;
      margin: 0;
      border: none;
      background: none;
      cursor: pointer;
      font: inherit;
      -webkit-tap-highlight-color: transparent;
    }
    .rozie-switch:focus-visible {
      outline: var(--rozie-switch-focus-ring-width, var(--rsw-focus-ring-width, 2px)) solid var(--rozie-switch-focus-ring-color, var(--rsw-focus-ring-color, rgba(0, 102, 204, 0.5)));
      outline-offset: var(--rozie-switch-focus-ring-offset, var(--rsw-focus-ring-offset, 2px));
      border-radius: var(--rozie-switch-radius, var(--rsw-radius, 999px));
    }
    .rozie-switch--disabled {
      cursor: not-allowed;
      opacity: var(--rozie-switch-disabled-opacity, var(--rsw-disabled-opacity, 0.55));
    }
    .rozie-switch-track {
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      width: var(--rozie-switch-width, var(--rsw-width, 2.75rem));
      height: var(--rozie-switch-height, var(--rsw-height, 1.5rem));
      padding: var(--rozie-switch-track-padding, var(--rsw-track-padding, 0.125rem));
      background: var(--rozie-switch-off-bg, var(--rsw-off-bg, rgba(0, 0, 0, 0.25)));
      border-radius: var(--rozie-switch-radius, var(--rsw-radius, 999px));
      transition: background-color 0.18s ease;
    }
    .rozie-switch--checked .rozie-switch-track {
      background: var(--rozie-switch-on-bg, var(--rsw-on-bg, #0066cc));
    }
    .rozie-switch-thumb {
      box-sizing: border-box;
      width: var(--rozie-switch-thumb-size, var(--rsw-thumb-size, 1.25rem));
      height: var(--rozie-switch-thumb-size, var(--rsw-thumb-size, 1.25rem));
      background: var(--rozie-switch-thumb-bg, var(--rsw-thumb-bg, #fff));
      border-radius: 50%;
      box-shadow: var(--rozie-switch-thumb-shadow, var(--rsw-thumb-shadow, 0 1px 2px rgba(0, 0, 0, 0.3)));
      transition: transform 0.18s ease;
      transform: translateX(0);
    }
    .rozie-switch--checked .rozie-switch-thumb {
      transform: translateX(var(--rozie-switch-thumb-travel, var(--rsw-thumb-travel, calc(2.75rem - 1.5rem))));
    }
  `],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => Switch),
      multi: true,
    },
  ],
  host: { '(focusout)': '__rozieCvaOnTouched()' },
})
export class Switch {
  private __rozieNgZone = inject(NgZone);
  /**
   * The on/off state of the switch (two-way `r-model`). As the sole `model: true` prop it drives the Angular `ControlValueAccessor`, so a switch **is** a form control (`[(ngModel)]` / `[formControl]` bind directly). `true` is the checked/on state; reflected as `aria-checked`.
   * @example
   * <rozie-switch [(modelValue)]="on" ariaLabel="Wi-Fi" />
   */
  readonly __rozieModelIn_modelValue: import('@angular/core').InputSignal<boolean | undefined> = input<boolean | undefined>(undefined, { alias: 'modelValue' });
  modelValueChange: import('@angular/core').OutputEmitterRef<boolean> = output<boolean>();
  modelValue: import('@angular/core').ModelSignal<boolean> = rozieModel<boolean, import('@angular/core').ModelSignal<boolean>>(this.__rozieModelIn_modelValue, this.modelValueChange, false, { signal, computed, untracked });
  /**
   * Disable the control entirely — it becomes non-focusable (`tabindex` is dropped), non-toggleable (click and keyboard are ignored), and `aria-disabled` is set. Also sets the Angular `ControlValueAccessor` disabled state.
   */
  disabled: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Make the switch read-only — its state is shown and the control stays focusable, but the user cannot toggle it (click and keyboard are ignored). Reflected as `aria-readonly`.
   */
  readonly: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Accessible name applied to the `role="switch"` control (`aria-label`). Provide this (or an external `<label>`) so the switch is announced.
   */
  ariaLabel: import('@angular/core').InputSignal<string | null> = input<string | null>(null);
  control = viewChild<ElementRef<HTMLButtonElement>>('control');
  change: import('@angular/core').OutputEmitterRef<unknown> = output<unknown>();
  private __rozieNativeEventGuard = ((host: HTMLElement, renderer: Renderer2) => ['change'].map((type) => renderer.listen(host, type, (e: Event) => { if (e.target !== host) e.stopImmediatePropagation(); })))(inject(ElementRef).nativeElement, inject(Renderer2));
  @ContentChild('defaultSlot', { read: TemplateRef }) defaultTpl?: TemplateRef<DefaultCtx>;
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

  // ---- derived view (plain function, uniform ×6) -----------------------------
  // The current on/off state as a real boolean. Named isChecked, NOT a bare
  // `checked` (which would become a Lit class field colliding with inherited DOM)
  // nor `valueOf` (which cascades TS1240/1271 across the Lit class). A plain
  // function (read in the template AND inside handlers/verbs) — never $computed,
  // whose value-vs-accessor form diverges between React and Solid.
  isChecked = () => this.modelValue() === true;
  // ---- write funnel (single $emit site) --------------------------------------
  // Write the model and emit change. Named commitValue (NOT writeValue) so it does
  // not collide with the generated Angular ControlValueAccessor.writeValue (TS2300).
  commitValue = (next: any) => {
    const v = next === true;
    this.__rozieNgZone.run(() => (this.modelValue.set(v), this.__rozieCvaOnChange(this.modelValue())));
    this.__rozieNgZone.run(() => this.change.emit({
      checked: v
    }));
  };
  // Flip the state, unless disabled / readonly. The public toggle verb + the
  // click/keyboard handlers all funnel through here.
  toggle = () => {
    if ((this.disabled() || this.__rozieCvaDisabled()) || this.readonly()) return;
    this.commitValue(!this.isChecked());
  };
  // ---- pointer + keyboard handlers -------------------------------------------
  onClick = () => {
    this.toggle();
  };
  // Space and Enter toggle the switch (the WAI-ARIA switch keyboard pattern).
  // preventDefault on Space so the page does not scroll.
  onKeydown = (e: any) => {
    if ((this.disabled() || this.__rozieCvaDisabled()) || this.readonly()) return;
    const key = e ? e.key : '';
    if (key === ' ' || key === 'Spacebar' || key === 'Enter') {
      if (e) e.preventDefault();
      this.toggle();
    }
  };
  // ---- focusability helper (plain function, uniform ×6) ----------------------
  // tabindex is 0 when interactive, dropped (null → attribute omitted) when
  // disabled. Returns number | null; rozieAttr drops the attr on null.
  controlTabindex = () => (this.disabled() || this.__rozieCvaDisabled()) ? null : 0;
  // ---- imperative handle -----------------------------------------------------
  // focus() — move DOM focus to the control. DELIBERATELY overrides
  // HTMLElement.focus on Lit (ROZ137 warn, accepted; the public focus() handle is
  // intended). Reads $refs in a post-mount handle call (ROZ123-safe). $refs.control
  // types to the generic HTMLElement on the tsdown/vue leaves, so we only touch
  // HTMLElement members here (`focus`). toggle() — flip the state (same funnel as
  // the UI), a no-op when disabled / readonly.
  focus = () => {
    const el = this.control()?.nativeElement;
    if (el && el.focus) el.focus();
  };

  private __rozieCvaOnChange: (v: boolean) => void = () => {};
  private __rozieCvaOnTouchedFn: () => void = () => {};
  protected __rozieCvaDisabled = signal(false);

  writeValue(v: boolean | null): void {
    this.modelValue.set(v ?? false);
  }
  registerOnChange(fn: (v: boolean) => void): void {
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
    _dir: Switch,
    _ctx: unknown,
  ): _ctx is DefaultCtx {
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

export default Switch;
