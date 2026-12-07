import { Component, DestroyRef, ElementRef, NgZone, Renderer2, ViewEncapsulation, afterRenderEffect, computed, effect, forwardRef, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { createRozieAttrApplier, createRozieHostAttrsReader, rozieAttr as __rozieAttr, rozieDisplay as __rozieDisplay, rozieModel } from '@rozie/runtime-angular';

export type Sel = {
  kind: 'none';
} | {
  kind: 'one';
  id: string;
} | {
  kind: 'many';
  ids: string[];
};

@Component({
  selector: 'rozie-discriminated-model-narrow',
  standalone: true,
  template: `

    <div class="sel" #rozieSpread_0 #rozieListenersTarget_1>
      {{ rozieDisplay(label()) }} {{ rozieDisplay(count()) }} {{ rozieDisplay(first()) }} {{ rozieDisplay(both()) }}
      <button (click)="reset()">reset</button>
    </div>

  `,
  styles: [`
    :host(rozie-discriminated-model-narrow) { display: contents; }
  `],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DiscriminatedModelNarrow),
      multi: true,
    },
  ],
  host: { '(focusout)': '__rozieCvaOnTouched()' },
})
export class DiscriminatedModelNarrow {
  private __rozieNgZone = inject(NgZone);
  readonly __rozieModelIn_sel: import('@angular/core').InputSignal<Sel | undefined> = input<Sel | undefined>(undefined, { alias: 'sel' });
  selChange: import('@angular/core').OutputEmitterRef<Sel> = output<Sel>();
  sel: import('@angular/core').ModelSignal<Sel> = rozieModel<Sel, import('@angular/core').ModelSignal<Sel>>(this.__rozieModelIn_sel, this.selChange, (() => ({
    kind: 'none'
  }))(), { signal, computed, untracked });

  label = (): string => {
    const v = this.sel();
    return v.kind === 'one' ? v.id : '';
  };
  count = (): number => {
    const __sel = this.sel();
    if (__sel.kind === 'many') return __sel.ids.length;
    if (__sel.kind !== 'one') return 0;
    return 1;
  };
  first = (): string => {
    const __sel = this.sel();
    if (__sel.kind === 'many') {
      return __sel.ids[0] ?? '';
    }
    return '';
  };
  // Two hoistable guards in one block: the second local gets a fresh name.
  both = (): string => {
    const __sel = this.sel();
    if (__sel.kind === 'one') return __sel.id;
    if (__sel.kind === 'many') return __sel.ids.join(',');
    return '';
  };
  // A guarded region that REASSIGNS the model is not hoisted (the local would go stale).
  reset = (): void => {
    if (this.sel().kind !== 'none') {
      console.info(this.sel().kind);
      this.__rozieNgZone.run(() => (this.sel.set({
        kind: 'none'
      }), this.__rozieCvaOnChange({
        kind: 'none'
      })));
    }
  };

  private __rozieCvaOnChange: (v: Sel) => void = () => {};
  private __rozieCvaOnTouchedFn: () => void = () => {};
  protected __rozieCvaDisabled = signal(false);

  writeValue(v: Sel | null): void {
    this.sel.set(v ?? (() => ({
    kind: 'none'
  }))());
  }
  registerOnChange(fn: (v: Sel) => void): void {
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

export default DiscriminatedModelNarrow;
