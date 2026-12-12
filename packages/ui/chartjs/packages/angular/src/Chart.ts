import { Component, ContentChild, DestroyRef, ElementRef, EmbeddedViewRef, NgZone, TemplateRef, ViewContainerRef, ViewEncapsulation, computed, contentChild, contentChildren, effect, inject, input, output, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RozieSlot } from '@rozie/runtime-angular';

import { Chart as ChartJS } from 'chart.js';

// Chart.js v3+ ships with no controllers/elements/scales pre-registered. The
// generic Chart does NOT auto-register — the consumer registers only what they
// use (the tree-shakable Chart.js v3+ idiom every framework wrapper follows), so
// an app that only renders line charts doesn't ship every controller. Two paths:
//   - selective: `import { Chart, LineController, ... } from 'chart.js';
//     Chart.register(LineController, ...)` once at app startup; OR
//   - kitchen sink: import this package's `/auto` entry
//     (`@rozie-ui/chartjs-<fw>/auto`), or `import 'chart.js/auto'`, which
//     registers everything.
// The per-type components (Line/Bar/…) register their own controller set, so
// importing one is tree-shakable by construction.

interface FallbackCtx {}

interface TooltipCtx {
  $implicit: { model: any };
  model: any;
}

@Component({
  selector: 'rozie-chart',
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `

    <div class="rozie-chart" [style]="__style">
      
      <canvas #canvasElRef role="img" [attr.aria-label]="ariaLabel()"><ng-container *ngTemplateOutlet="(fallbackTpl ?? __rozieFillMap()['fallback'] ?? templates()?.['fallback'])" /></canvas>
    </div>


    <ng-container #rozie_portalAnchor></ng-container>
  `,
  styles: [`
    :host(rozie-chart) { display: contents; }
    .rozie-chart {
      position: relative;
      width: 100%;
    }
    .rozie-chart canvas {
      display: block;
      width: 100% !important;
      height: 100% !important;
    }

    ::ng-deep .rozie-chart .rozie-chart-tooltip {
        background: rgba(0, 0, 0, 0.8);
        color: #fff;
        border-radius: 4px;
        padding: 6px 8px;
        font-size: 12px;
        transform: translate(-50%, calc(-100% - 8px));
        white-space: nowrap;
      }
  `],
})
export class Chart {
  private __rozieNgZone = inject(NgZone);
  /**
   * Chart.js data in its own `{ labels, datasets }` shape. Reconciled **in place** on change — the wrapper mutates `chart.data` and calls `chart.update()` so series tween point-to-point instead of remounting.
   * @example
   * <rozie-chart [data]="chartData" type="bar" />
   */
  data: import('@angular/core').InputSignal<Record<string, any>> = input<Record<string, any>>((() => ({
    labels: [],
    datasets: []
  }))());
  /**
   * Chart.js options (scales, legend, plugins config, …). Merged over the wrapper's responsive defaults and reapplied wholesale on change with `update('none')`. A consumer-supplied `options.onClick`/`onHover` is **composed**, not clobbered.
   */
  options: import('@angular/core').InputSignal<Record<string, any>> = input<Record<string, any>>((() => ({}))());
  /**
   * The chart kind — any Chart.js controller (`line`/`bar`/`pie`/`doughnut`/`radar`/`polarArea`/`scatter`/`bubble`/…). Changing it **re-creates** the instance, since Chart.js has no stable runtime type-swap.
   */
  type: import('@angular/core').InputSignal<string> = input<string>('line');
  /**
   * Chart height in pixels, applied to the wrapper's host box; the canvas fills it responsively.
   */
  height: import('@angular/core').InputSignal<number> = input<number>(240);
  /**
   * Optional fixed chart width in pixels. Omit for the default full-width responsive box.
   */
  width: import('@angular/core').InputSignal<number | undefined> = input<number | undefined>(undefined);
  /**
   * Per-instance Chart.js `Plugin[]` — the consumer-extensibility passthrough. Merged into the config; changing the array **re-creates** the instance, since Chart.js has no stable runtime plugin-swap.
   */
  plugins: import('@angular/core').InputSignal<any[]> = input<any[]>((() => [])());
  /**
   * The Chart.js `update` mode string used by the in-place data reconcile (e.g. `none` to skip the animation on every data tick).
   */
  updateMode: import('@angular/core').InputSignal<string | undefined> = input<string | undefined>(undefined);
  /**
   * When `true`, a `data` change **re-creates** the chart wholesale instead of reconciling in place — mirrors react-chartjs-2 `redraw` for charts whose plugins do not survive an in-place update.
   */
  redraw: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Accessible label applied to the `<canvas role="img">`, since canvas charts are otherwise opaque to assistive tech. For richer fallback content, fill the `fallback` slot.
   */
  ariaLabel: import('@angular/core').InputSignal<string | undefined> = input<string | undefined>(undefined);
  /**
   * The dataset-identity key (react-chartjs-2 parity). Across data updates, datasets are matched by `dataset[datasetIdKey]`, falling back to array index when the key is absent, so a stable keyed dataset reconciles onto its prior slot even if its index moved — guarding the "first dataset copied over the others" hazard.
   */
  datasetIdKey: import('@angular/core').InputSignal<string> = input<string>('label');
  /**
   * Milliseconds to defer `chart.destroy()` on unmount so an exit transition can finish (vue-chartjs parity). `0` (the default) destroys immediately.
   */
  destroyDelay: import('@angular/core').InputSignal<number> = input<number>(0);
  canvasElRef = viewChild<ElementRef<HTMLElement>>('canvasElRef');
  click: import('@angular/core').OutputEmitterRef<unknown> = output<unknown>();
  datasetClick: import('@angular/core').OutputEmitterRef<unknown> = output<unknown>();
  hover: import('@angular/core').OutputEmitterRef<unknown> = output<unknown>();
  @ContentChild('fallback', { read: TemplateRef }) fallbackTpl?: TemplateRef<FallbackCtx>;
  @ContentChild('tooltip', { read: TemplateRef }) tooltipTpl?: TemplateRef<TooltipCtx>;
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
  private _tooltipTpl = contentChild('tooltip', { read: TemplateRef });
  private portals = {
    tooltip: (container: HTMLElement, scope: { model: unknown }): (() => void) => {
      const tpl = this._tooltipTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return () => {};
      return this.__rozieNgZone.run(() => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-tooltip', '2228fabc');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return () => {
        view.destroy();
        this._portalViews.delete(view as EmbeddedViewRef<unknown>);
      };
      });
    },
  };
  private __rozieDestroyRef = inject(DestroyRef);
  private __rozieWatchInitial_1 = true;
  private __rozieWatchInitial_2 = true;
  private __rozieWatchInitial_3 = true;

  constructor() {
    effect(() => { const __watchVal = (() => this.data())(); untracked(() => this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      const __updateMode = this.updateMode();
      if (!this.instance) return;
      if (this.redraw()) {
        this.recreate();
        return;
      }

      // Reconcile a new data object into the LIVE chart instead of replacing
      // instance.data. Chart.js matches dataset controllers and point elements by
      // array index across an update(), so mutating the existing labels/datasets
      // arrays lets it tween every point from old value to new. Assigning a fresh
      // instance.data severs that identity.
      const next = v;
      const live = this.instance.data;

      // Aliasing guard. On identity-$snapshot targets (React / Solid / Lit) $snapshot
      // returns its argument unchanged, and Chart.js stores config.data by reference,
      // so a freshly-constructed chart has `instance.data === $props.data === next`.
      // The in-place `live.labels.length = 0` below would then empty the very array we
      // read from on the next line (`next.labels` IS `live.labels`), wiping the labels
      // → cartesian charts lose their category axis and render an empty plot (the
      // doughnut, being radial, survives — it doesn't position by label). When live and
      // next alias there is nothing to reconcile: the chart already holds this data, so
      // just repaint. (Vue/Angular never hit this — their immediate $watch runs before
      // $onMount, when instance is still null.)
      if (live === next) {
        this.instance.update(__updateMode);
        return;
      }
      live.labels ??= [];
      live.labels.length = 0;
      live.labels.push(...(next.labels ?? []));

      // Datasets are matched by `ds[datasetIdKey]` (default 'label') so a stable
      // keyed dataset reconciles onto its prior slot even if its array index moved —
      // this guards the "first dataset copied over the others" hazard react-chartjs-2
      // documents. Datasets without the key fall back to positional (index) matching.
      live.datasets ??= [];
      const nextSets = next.datasets ?? [];
      const key = this.datasetIdKey();
      const prev = live.datasets.slice();
      const byKey = new Map();
      prev.forEach((ds: any, i: any) => {
        if (ds && ds[key] != null) byKey.set(ds[key], ds);
      });
      const merged = nextSets.map((ds: any, i: any) => {
        const match = ds && ds[key] != null && byKey.get(ds[key]) || prev[i];
        if (match) {
          Object.assign(match, ds);
          return match;
        }
        return ds;
      });
      live.datasets.length = 0;
      live.datasets.push(...merged);
      this.instance.update(__updateMode);
    })(__watchVal))); });
    effect(() => { const __watchVal = (() => this.options())(); untracked(() => { if (this.__rozieWatchInitial_1) { this.__rozieWatchInitial_1 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => {
      if (!this.instance) return;
      this.instance.options = this.buildConfig().options;
      this.instance.update('none');
    })()); }); });
    effect(() => { const __watchVal = (() => this.type())(); untracked(() => { if (this.__rozieWatchInitial_2) { this.__rozieWatchInitial_2 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.recreate())()); }); });
    effect(() => { const __watchVal = (() => this.plugins())(); untracked(() => { if (this.__rozieWatchInitial_3) { this.__rozieWatchInitial_3 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => this.recreate())()); }); });
  }

  ngAfterViewInit() {
    this.__rozieNgZone.runOutsideAngular(() => {
      this.canvasEl = this.canvasElRef()?.nativeElement;
      this.instance = new ChartJS(this.canvasEl, this.buildConfig());
      this.__rozieDestroyRef.onDestroy(() => {
        const __destroyDelay = this.destroyDelay();
        this.tooltipDispose?.();
        this.tooltipEl?.remove();
        // destroyDelay (vue-chartjs parity): defer destroy() so any exit transition
        // can finish. The captured `dying` instance is destroyed after the grace;
        // 0 (default) destroys synchronously.
        const dying = this.instance;
        if (__destroyDelay > 0) {
          setTimeout(() => dying?.destroy(), __destroyDelay);
        } else {
          dying?.destroy();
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
  // $refs.canvasEl is read ONLY inside $onMount (ROZ123); re-creates use this
  // captured node so no $refs read ever executes outside the mount hook.
  canvasEl: any = null;
  // ─── @click / @hover / @datasetClick — composed, never clobbering ──────────
  // Chart.js calls onClick/onHover with (event, activeElements, chart). We call
  // any consumer-supplied handler first (read off $props.options), then emit a
  // structured payload resolving the hit element(s) via getElementsAtEventForMode.
  composedOnClick = (e: any, activeEls: any, chart: any) => {
    const userOnClick = this.options()?.onClick;
    if (typeof userOnClick === 'function') userOnClick(e, activeEls, chart);
    const nearest = chart.getElementsAtEventForMode(e, 'nearest', {
      intersect: true
    }, false);
    this.__rozieNgZone.run(() => this.click.emit({
      event: e,
      elements: nearest,
      chart
    }));
    const dataset = chart.getElementsAtEventForMode(e, 'dataset', {
      intersect: true
    }, false);
    if (dataset.length) {
      this.__rozieNgZone.run(() => this.datasetClick.emit({
        event: e,
        elements: dataset,
        datasetIndex: dataset[0].datasetIndex,
        chart
      }));
    }
  };
  composedOnHover = (e: any, activeEls: any, chart: any) => {
    const userOnHover = this.options()?.onHover;
    if (typeof userOnHover === 'function') userOnHover(e, activeEls, chart);
    this.__rozieNgZone.run(() => this.hover.emit({
      event: e,
      elements: activeEls,
      chart
    }));
  };
  // ─── external-HTML tooltip portal slot ─────────────────────────────────────
  // Only active when the consumer fills <slot name="tooltip">. The external
  // handler positions a container over the canvas and mounts the consumer's
  // framework-native fragment through $portals.tooltip(dom, scope). The scope
  // carries the live tooltip model (title/body/dataPoints/position). Chart.js
  // throttles external calls to active-element changes, so the dispose+remount
  // on body-change is cheap. enabled:false suppresses the built-in canvas
  // tooltip when we take over.
  //
  // MODULE-scope `let`s (not $onMount-locals) — this reverses the earlier
  // deliberate mount-local narrowing (emitter-hardening backlog item #2,
  // project_emitter_hardening_backlog): tooltipExternal is moving out of
  // $onMount to top level (quick 260829-gbs), so its state can no longer live
  // as a closure-captured mount-local. Required, not just convenient — and
  // harmless: a module-scope `let` in `.rozie` lowers to per-instance
  // component state on all six targets (a React/Angular/Lit class field or
  // component-scope ref, not a shared global). The $onMount teardown below
  // still reads tooltipDispose/tooltipEl directly, unchanged.
  tooltipEl: any = null;
  tooltipDispose: any = null;
  tooltipKey = '';
  tooltipExternal = (context: any) => {
    const {
      chart,
      tooltip
    } = context;
    if (!this.tooltipEl) {
      this.tooltipEl = document.createElement('div');
      this.tooltipEl.className = 'rozie-chart-tooltip';
      this.tooltipEl.style.position = 'absolute';
      this.tooltipEl.style.pointerEvents = 'none';
      this.tooltipEl.style.transition = 'opacity 0.1s ease';
      chart.canvas.parentNode.appendChild(this.tooltipEl);
    }
    if (tooltip.opacity === 0) {
      this.tooltipEl.style.opacity = '0';
      return;
    }
    const title = (tooltip.title || []).join(' ');
    const body = (tooltip.body || []).map((b: any) => b.lines.join(' ')).join(' | ');
    const key = `${title}::${body}`;
    if (key !== this.tooltipKey) {
      this.tooltipKey = key;
      this.tooltipDispose?.();
      // The scope MUST match the slot's declared param (`model`): the consumer's
      // <slot name="tooltip"> receives a single `model` scoped value.
      const scope = {
        model: {
          title: tooltip.title || [],
          body: (tooltip.body || []).map((b: any) => b.lines),
          dataPoints: tooltip.dataPoints || [],
          opacity: tooltip.opacity
        }
      };
      this.tooltipDispose = this.portals.tooltip(this.tooltipEl, scope);
    }
    const {
      offsetLeft,
      offsetTop
    } = chart.canvas;
    this.tooltipEl.style.opacity = '1';
    this.tooltipEl.style.left = `${offsetLeft + tooltip.caretX}px`;
    this.tooltipEl.style.top = `${offsetTop + tooltip.caretY}px`;
  };
  // ─── config builder ────────────────────────────────────────────────────────
  // buildConfig is a top-level factory now that quick 260829-cd4 hoists the
  // portals closure to component scope on all six targets; $portals.tooltip
  // (referenced inside tooltipExternal below) resolves directly with no
  // mount-scope bridge — the earlier rationale here ("buildConfig is DEFINED
  // inside $onMount because it reads $portals.tooltip") no longer applies.
  // $emit and $slots never needed this bridge either — both lower to
  // component-scope constructs on all six targets (the earlier
  // "$emit/$portals/$slots" phrasing here was over-broad and had been
  // copy-propagated into all 8 generated variants).
  // $snapshot strips Svelte 5's $state proxy first; Chart.js redefines property
  // descriptors on whatever object it is handed.
  buildConfig = (): any => {
    const userOpts = this.options() || {};
    const tooltipOpt = (this.tooltipTpl ?? this.__rozieFillMap()['tooltip'] ?? this.templates()?.['tooltip']) ? {
      ...(userOpts.plugins?.tooltip || {}),
      enabled: false,
      external: this.tooltipExternal
    } : userOpts.plugins?.tooltip;
    return {
      type: this.type(),
      data: this.data(),
      // per-instance plugins[] — the consumer-extensibility passthrough.
      plugins: this.plugins(),
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: {
          duration: 250
        },
        ...userOpts,
        onClick: this.composedOnClick,
        onHover: this.composedOnHover,
        plugins: {
          ...(userOpts.plugins || {}),
          tooltip: tooltipOpt
        }
      }
    };
  };
  // Re-create the live instance. Chart.js exposes no stable runtime type-swap or
  // plugin-swap, so `type`/`plugins`/`redraw`-driven changes re-create. Uses the
  // captured canvasEl (never re-reads $refs outside $onMount).
  recreate = () => {
    if (!this.canvasEl) return;
    this.instance?.destroy();
    this.instance = new ChartJS(this.canvasEl, this.buildConfig());
  };
  // Reconcile prop changes. Mutating chart.data in place and calling update() is
  // the Chart.js-supported runtime path — re-creating on every data tick would
  // flicker and leak. (When `redraw` is set, re-create wholesale instead.)
  // Imperative handle (Phase 21 $expose). The lifecycle/redraw verbs are SUFFIXED
  // with `Chart` because bare `update`/`render` collide with LitElement's
  // reactive-lifecycle methods (`update(changedProperties)` / `render()`) and
  // would shadow them on the Lit leaf; `resize`/`reset`/`stop`/`clear` are
  // suffixed too for a consistent, unambiguous handle. `getChart` returns the live
  // instance for direct API access; `toBase64Image` is the marquee PNG-export.
  //
  // The visibility + active-element family (added later) is the #1 reason a
  // consumer reaches for a chart handle — custom legends, externally-driven
  // tooltips/highlights, overlay positioning — none reachable via prop/event:
  //   - setDatasetVisibility / isDatasetVisible: drive a custom legend's series
  //     show/hide (INSTANT toggle).
  //   - hideDataset / showDataset: the ANIMATED hide/show (Chart.js hide()/show()).
  //     SUFFIXED with `Dataset` both to dodge inherited HTMLElement-ish ambiguity
  //     and to disambiguate the dataset-vs-element overload.
  //   - setActiveElements / getActiveElements: programmatically open/read the
  //     hovered/active points (sync hover from a table row, a map pin, a sibling
  //     chart) — events only REPORT hover, they cannot SET it.
  //   - getDatasetMeta: read computed geometry (pixel coords, controller) to
  //     position custom overlays/annotations over the canvas.
  // Collision-clear: none of the 15 names collide with the 11 props or the 3
  // emits (click/datasetClick/hover).
  getChart = () => {
    return this.instance;
  };
  updateChart = (mode: any) => {
    this.instance?.update(mode);
  };
  resizeChart = (w: any, h: any) => {
    this.instance?.resize(w, h);
  };
  resetChart = () => {
    this.instance?.reset();
  };
  renderChart = () => {
    this.instance?.render();
  };
  stopChart = () => {
    return this.instance?.stop();
  };
  clearChart = () => {
    return this.instance?.clear();
  };
  toBase64Image = (type: any, quality: any) => {
    return this.instance ? this.instance.toBase64Image(type, quality) : null;
  };
  setDatasetVisibility = (datasetIndex: any, visible: any) => {
    this.instance?.setDatasetVisibility(datasetIndex, visible);
  };
  isDatasetVisible = (datasetIndex: any) => {
    return this.instance ? this.instance.isDatasetVisible(datasetIndex) : false;
  };
  hideDataset = (datasetIndex: any, dataIndex: any) => {
    this.instance?.hide(datasetIndex, dataIndex);
  };
  showDataset = (datasetIndex: any, dataIndex: any) => {
    this.instance?.show(datasetIndex, dataIndex);
  };
  setActiveElements = (elements: any) => {
    this.instance?.setActiveElements(elements ?? []);
  };
  getActiveElements = () => {
    return this.instance ? this.instance.getActiveElements() : [];
  };
  getDatasetMeta = (datasetIndex: any) => {
    return this.instance ? this.instance.getDatasetMeta(datasetIndex) : null;
  };

  static ngTemplateContextGuard(
    _dir: Chart,
    _ctx: unknown,
  ): _ctx is FallbackCtx | TooltipCtx {
    return true;
  }

  protected get __style() {
      const __width = this.width();
      return { height: this.height() + 'px', width: __width ? __width + 'px' : undefined };
    }
}

export default Chart;
