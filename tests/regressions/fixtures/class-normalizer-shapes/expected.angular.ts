import { Component, DestroyRef, ElementRef, Renderer2, ViewEncapsulation, afterRenderEffect, effect, inject, input, signal, viewChild } from '@angular/core';
import { NgClass } from '@angular/common';
import { createRozieAttrApplier, createRozieHostAttrsReader, rozieClass as __rozieClass } from '@rozie/runtime-angular';

@Component({
  selector: 'rozie-class-norm-shapes',
  standalone: true,
  imports: [NgClass],
  template: `

      <div #rozieSpread_0 #rozieListenersTarget_1>
        <span class="static-a static-b" [ngClass]="'lit-a lit-b'">string literal</span>
        <span [class]="rozieClass(variant())">string-typed prop</span>
        <span [class]="rozieClass(['arr-a', variant()])">array literal</span>
        <span [class]="{ active: cond() }">object literal</span>
        <span [class]="rozieClass(arr())">array via prop</span>
        <span [class]="rozieClass(flags())">object via prop</span>
        <span class="base" [ngClass]="rozieClass(arr())">static + dynamic merge</span>
      </div>

  `,
  styles: [`
    :host(rozie-class-norm-shapes) { display: contents; }
  `],
})
export class ClassNormShapes {
  variant: import('@angular/core').InputSignal<string> = input<string>('primary');
  arr: import('@angular/core').InputSignal<any[]> = input<any[]>((() => [])());
  flags: import('@angular/core').InputSignal<Record<string, any>> = input<Record<string, any>>((() => ({}))());
  cond = signal(true);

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

  rozieClass(...args: unknown[]): string { return __rozieClass(...args); }
}

export default ClassNormShapes;
