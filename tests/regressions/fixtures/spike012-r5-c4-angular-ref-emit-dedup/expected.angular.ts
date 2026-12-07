import { Component, DestroyRef, ElementRef, NgZone, Renderer2, ViewEncapsulation, afterRenderEffect, effect, inject, output, signal, viewChild } from '@angular/core';
import { createRozieAttrApplier, createRozieHostAttrsReader } from '@rozie/runtime-angular';

@Component({
  selector: 'rozie-ref-emit-dedup',
  standalone: true,
  template: `

    <div class="red" #rozieSpread_0 #rozieListenersTarget_1>
      <div #saveRef>x</div>
      <button (click)="go()">go</button>
    </div>

  `,
  styles: [`
    :host(rozie-ref-emit-dedup) { display: contents; }
  `],
})
export class RefEmitDedup {
  private __rozieNgZone = inject(NgZone);
  n = signal(0);
  saveRef = viewChild<ElementRef<HTMLDivElement>>('saveRef');
  save: import('@angular/core').OutputEmitterRef<unknown> = output<unknown>();

  ngAfterViewInit() {
    this.__rozieNgZone.runOutsideAngular(() => {
      void (this.saveRef()?.nativeElement as HTMLElement);
    });
  }

  go = (): void => {
    this.__rozieNgZone.run(() => this.save.emit(this.n()));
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

export default RefEmitDedup;
