import { Component, DestroyRef, ElementRef, Renderer2, ViewEncapsulation, afterRenderEffect, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { createRozieAttrApplier, createRozieHostAttrsReader, rozieModel } from '@rozie/runtime-angular';

export interface PageState {
  pageIndex: number;
  pageSize: number;
}
export interface ColumnConfig {
  field: string;
  header?: string;
}
export type VirtualMode = boolean | 'rows' | 'columns';
export type ExpandedMap = true | Record<string, boolean>;

@Component({
  selector: 'rozie-props-ts-type',
  standalone: true,
  template: `

    <div class="props-tstype" #rozieSpread_0 #rozieListenersTarget_1>
      <span>{{ selectionMode() }} {{ String(virtual()) }} {{ columns().length }} {{ label() }}</span>
      <button (click)="nextPage()">next</button>
    </div>

  `,
  styles: [`
    :host(rozie-props-ts-type) { display: contents; }
  `],
})
export class PropsTsType {
  selectionMode = input<('none' | 'single' | 'multiple')>('none');
  virtual = input<VirtualMode>(false);
  readonly __rozieModelIn_page = input<PageState | undefined>(undefined, { alias: 'page' });
  pageChange = output<PageState>();
  page = rozieModel<PageState, import('@angular/core').ModelSignal<PageState>>(this.__rozieModelIn_page, this.pageChange, (() => ({
    pageIndex: 0,
    pageSize: 10
  }))(), { signal, computed, untracked });
  readonly __rozieModelIn_expanded = input<ExpandedMap | undefined>(undefined, { alias: 'expanded' });
  expandedChange = output<ExpandedMap>();
  expanded = rozieModel<ExpandedMap, import('@angular/core').ModelSignal<ExpandedMap>>(this.__rozieModelIn_expanded, this.expandedChange, (() => ({}))(), { signal, computed, untracked });
  columns = input<ColumnConfig[]>((() => [])());
  getRowId = input<((row: unknown, index: number) => string | null) | null>(null);
  formatter = input<((value: number) => string)>();
  label = input<string>('');

  nextPage = () => {
    this.page.set({
      pageIndex: this.page().pageIndex + 1,
      pageSize: this.page().pageSize
    });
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

  protected readonly String = String;
}

export default PropsTsType;
