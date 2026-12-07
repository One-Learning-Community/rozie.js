import { Component, DestroyRef, ElementRef, NgZone, Renderer2, ViewEncapsulation, afterRenderEffect, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { createRozieAttrApplier, createRozieHostAttrsReader, rozieModel } from '@rozie/runtime-angular';

@Component({
  selector: 'rozie-cva-off-state',
  standalone: true,
  template: `

    <div class="cva-off-state" #rozieSpread_0 #rozieListenersTarget_1>
      <input type="text" [value]="value()" placeholder="Type a value" (input)="onInput($event)" />
      <span class="echo">{{ value() }}</span>
    </div>

  `,
  styles: [`
    :host(rozie-cva-off-state) { display: contents; }
    .cva-off-state { display: inline-flex; align-items: center; gap: 0.5rem; }
    input { padding: 0.25rem 0.5rem; }
    .echo { color: rgba(0, 0, 0, 0.6); }
  `],
})
export class CvaOffState {
  private __rozieNgZone = inject(NgZone);
  readonly __rozieModelIn_value: import('@angular/core').InputSignal<string | undefined> = input<string | undefined>(undefined, { alias: 'value' });
  valueChange: import('@angular/core').OutputEmitterRef<string> = output<string>();
  value: import('@angular/core').ModelSignal<string> = rozieModel<string, import('@angular/core').ModelSignal<string>>(this.__rozieModelIn_value, this.valueChange, '', { signal, computed, untracked });

  // Producer-side write to the `value` model prop: writing `$model.value`
  // lowers to each target's two-way emit (Vue `emit('update:value', …)`,
  // React `onValueChange?.(…)`, Angular `valueChange.emit(…)`, etc.). This is
  // the single-model shape Phase 23's CVA auto-wires the Angular accessor onto.
  onInput = (e: any) => {
    this.__rozieNgZone.run(() => this.value.set(e.target.value));
  };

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
}

export default CvaOffState;
