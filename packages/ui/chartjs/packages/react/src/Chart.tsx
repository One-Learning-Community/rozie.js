import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { memo as _rozieMemo, useEffect as _rozieUseEffect, useSyncExternalStore as _rozieUseSyncExternalStore } from 'react';
import './Chart.css';
import './Chart.global.css';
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

interface TooltipCtx { model: any; }

interface ChartProps {
  /**
   * Chart.js data in its own `{ labels, datasets }` shape. Reconciled **in place** on change — the wrapper mutates `chart.data` and calls `chart.update()` so series tween point-to-point instead of remounting.
   * @example
   * <Chart data={chartData} type="bar" />
   */
  data?: Record<string, any>;
  /**
   * Chart.js options (scales, legend, plugins config, …). Merged over the wrapper's responsive defaults and reapplied wholesale on change with `update('none')`. A consumer-supplied `options.onClick`/`onHover` is **composed**, not clobbered.
   */
  options?: Record<string, any>;
  /**
   * The chart kind — any Chart.js controller (`line`/`bar`/`pie`/`doughnut`/`radar`/`polarArea`/`scatter`/`bubble`/…). Changing it **re-creates** the instance, since Chart.js has no stable runtime type-swap.
   */
  type?: string;
  /**
   * Chart height in pixels, applied to the wrapper's host box; the canvas fills it responsively.
   */
  height?: number;
  /**
   * Optional fixed chart width in pixels. Omit for the default full-width responsive box.
   */
  width?: number;
  /**
   * Per-instance Chart.js `Plugin[]` — the consumer-extensibility passthrough. Merged into the config; changing the array **re-creates** the instance, since Chart.js has no stable runtime plugin-swap.
   */
  plugins?: any[];
  /**
   * The Chart.js `update` mode string used by the in-place data reconcile (e.g. `none` to skip the animation on every data tick).
   */
  updateMode?: string;
  /**
   * When `true`, a `data` change **re-creates** the chart wholesale instead of reconciling in place — mirrors react-chartjs-2 `redraw` for charts whose plugins do not survive an in-place update.
   */
  redraw?: boolean;
  /**
   * Accessible label applied to the `<canvas role="img">`, since canvas charts are otherwise opaque to assistive tech. For richer fallback content, fill the `fallback` slot.
   */
  ariaLabel?: string;
  /**
   * The dataset-identity key (react-chartjs-2 parity). Across data updates, datasets are matched by `dataset[datasetIdKey]`, falling back to array index when the key is absent, so a stable keyed dataset reconciles onto its prior slot even if its index moved — guarding the "first dataset copied over the others" hazard.
   */
  datasetIdKey?: string;
  /**
   * Milliseconds to defer `chart.destroy()` on unmount so an exit transition can finish (vue-chartjs parity). `0` (the default) destroys immediately.
   */
  destroyDelay?: number;
  onClick?: (...args: any[]) => void;
  onDatasetClick?: (...args: any[]) => void;
  onHover?: (...args: any[]) => void;
  renderFallback?: () => ReactNode;
  renderTooltip?: (ctx: TooltipCtx) => ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

export interface ChartHandle {
  getChart: (...args: any[]) => any;
  updateChart: (...args: any[]) => any;
  resizeChart: (...args: any[]) => any;
  resetChart: (...args: any[]) => any;
  renderChart: (...args: any[]) => any;
  stopChart: (...args: any[]) => any;
  clearChart: (...args: any[]) => any;
  toBase64Image: (...args: any[]) => any;
  setDatasetVisibility: (...args: any[]) => any;
  isDatasetVisible: (...args: any[]) => any;
  hideDataset: (...args: any[]) => any;
  showDataset: (...args: any[]) => any;
  setActiveElements: (...args: any[]) => any;
  getActiveElements: (...args: any[]) => any;
  getDatasetMeta: (...args: any[]) => any;
}

const _rozieEffectDepthKey = Symbol.for('rozie:react:effect-depth');
function _rozieEffectDepth(): number {
  return (globalThis as unknown as Record<symbol, number | undefined>)[_rozieEffectDepthKey] ?? 0;
}
function _rozieTracked<T>(fn: () => T): T {
  const g = globalThis as unknown as Record<symbol, number | undefined>;
  g[_rozieEffectDepthKey] = _rozieEffectDepth() + 1;
  try {
    return fn();
  } finally {
    g[_rozieEffectDepthKey] = _rozieEffectDepth() - 1;
  }
}
function useEffect(effect: import('react').EffectCallback, deps?: import('react').DependencyList): void {
  _rozieUseEffect(() => {
    const cleanup = _rozieTracked(effect);
    return typeof cleanup === 'function' ? () => _rozieTracked(cleanup) : cleanup;
  }, deps);
}

interface _RoziePortalEntry {
  readonly key: number;
  readonly container: Element;
  readonly content: import('react').ReactNode;
}
function _rozieCreatePortalStore() {
  let entries: readonly _RoziePortalEntry[] = [];
  let nextKey = 0;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };
  // Inside a Rozie effect `flushSync` cannot flush (React warns and degrades to the
  // end of the passive flush), so only notify: the sync-lane render commits at the end
  // of that flush. Outside, commit before returning so the engine sees the content.
  const commit = (next: readonly _RoziePortalEntry[]): void => {
    entries = next;
    if (_rozieEffectDepth() > 0) notify();
    else flushSync(notify);
  };
  return {
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: (): readonly _RoziePortalEntry[] => entries,
    add: (container: Element, content: import('react').ReactNode): number => {
      const key = nextKey++;
      commit([...entries, { key, container, content }]);
      return key;
    },
    update: (key: number, content: import('react').ReactNode): void => {
      if (!entries.some((e) => e.key === key)) return;
      commit(entries.map((e) => (e.key === key ? { key, container: e.container, content } : e)));
    },
    remove: (key: number): void => {
      if (!entries.some((e) => e.key === key)) return;
      commit(entries.filter((e) => e.key !== key));
    },
    clear: (): void => {
      if (entries.length === 0) return;
      commit([]);
    },
  };
}
type _RoziePortalStore = ReturnType<typeof _rozieCreatePortalStore>;
const _RoziePortalHost = _rozieMemo(function _RoziePortalHost(props: { store: _RoziePortalStore }): JSX.Element {
  const entries = _rozieUseSyncExternalStore(props.store.subscribe, props.store.getSnapshot, props.store.getSnapshot);
  return <>{entries.map((entry) => createPortal(entry.content, entry.container, String(entry.key)))}</>;
});

const Chart = forwardRef<ChartHandle, ChartProps>(function Chart(_props: ChartProps, ref): JSX.Element {
  const _roziePortalStore = useState(_rozieCreatePortalStore)[0];
  const __defaultData = useState(() => (() => ({
    labels: [],
    datasets: []
  }))())[0];
  const __defaultOptions = useState(() => (() => ({}))())[0];
  const __defaultPlugins = useState(() => (() => [])())[0];
  const props: Omit<ChartProps, 'data' | 'options' | 'type' | 'height' | 'width' | 'plugins' | 'updateMode' | 'redraw' | 'ariaLabel' | 'datasetIdKey' | 'destroyDelay'> & { data: Record<string, any>; options: Record<string, any>; type: string; height: number; width: (number) | undefined; plugins: any[]; updateMode: (string) | undefined; redraw: boolean; ariaLabel: (string) | undefined; datasetIdKey: string; destroyDelay: number } = {
    ..._props,
    data: _props.data ?? __defaultData,
    options: _props.options ?? __defaultOptions,
    type: _props.type ?? 'line',
    height: _props.height ?? 240,
    width: _props.width ?? undefined,
    plugins: _props.plugins ?? __defaultPlugins,
    updateMode: _props.updateMode ?? undefined,
    redraw: _props.redraw ?? false,
    ariaLabel: _props.ariaLabel ?? undefined,
    datasetIdKey: _props.datasetIdKey ?? 'label',
    destroyDelay: _props.destroyDelay ?? 0,
  };
  const _renderTooltipRef = useRef(props.renderTooltip);
  _renderTooltipRef.current = props.renderTooltip;
  const portals = {
    tooltip: (container: HTMLElement, scope: { model: unknown }): (() => void) => {
      const slot = _renderTooltipRef.current ?? props.slots?.['tooltip'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal tooltip { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-tooltip', '2228fabc');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
  };
  const instance = useRef<any>(null);
  const tooltipEl = useRef<any>(null);
  const tooltipKey = useRef('');
  const tooltipDispose = useRef<any>(null);
  const canvasEl$local = useRef<any>(null);
  const _destroyDelayRef = useRef(props.destroyDelay);
  _destroyDelayRef.current = props.destroyDelay;
  const _onClickRef = useRef(props.onClick);
  _onClickRef.current = props.onClick;
  const _onDatasetClickRef = useRef(props.onDatasetClick);
  _onDatasetClickRef.current = props.onDatasetClick;
  const _onHoverRef = useRef(props.onHover);
  _onHoverRef.current = props.onHover;
  const canvasEl = useRef<HTMLCanvasElement | null>(null);
  const _watch1Seen = useRef<unknown[] | null>(null);
  const _watch2Seen = useRef<unknown[] | null>(null);
  const _watch3Seen = useRef<unknown[] | null>(null);

  // $refs.canvasEl is read ONLY inside $onMount (ROZ123); re-creates use this
  // captured node so no $refs read ever executes outside the mount hook.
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

  // ─── @click / @hover / @datasetClick — composed, never clobbering ──────────
  // Chart.js calls onClick/onHover with (event, activeElements, chart). We call
  // any consumer-supplied handler first (read off $props.options), then emit a
  // structured payload resolving the hit element(s) via getElementsAtEventForMode.
  function composedOnClick(e: any, activeEls: any, chart: any) {
    const userOnClick = props.options?.onClick;
    if (typeof userOnClick === 'function') userOnClick(e, activeEls, chart);
    const nearest = chart.getElementsAtEventForMode(e, 'nearest', {
      intersect: true
    }, false);
    _onClickRef.current && _onClickRef.current({
      event: e,
      elements: nearest,
      chart
    });
    const dataset = chart.getElementsAtEventForMode(e, 'dataset', {
      intersect: true
    }, false);
    if (dataset.length) {
      _onDatasetClickRef.current && _onDatasetClickRef.current({
        event: e,
        elements: dataset,
        datasetIndex: dataset[0].datasetIndex,
        chart
      });
    }
  }
  function composedOnHover(e: any, activeEls: any, chart: any) {
    const userOnHover = props.options?.onHover;
    if (typeof userOnHover === 'function') userOnHover(e, activeEls, chart);
    _onHoverRef.current && _onHoverRef.current({
      event: e,
      elements: activeEls,
      chart
    });
  }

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
  function tooltipExternal(context: any) {
    const {
      chart,
      tooltip
    } = context;
    if (!tooltipEl.current) {
      tooltipEl.current = document.createElement('div');
      tooltipEl.current.className = 'rozie-chart-tooltip';
      tooltipEl.current.style.position = 'absolute';
      tooltipEl.current.style.pointerEvents = 'none';
      tooltipEl.current.style.transition = 'opacity 0.1s ease';
      chart.canvas.parentNode.appendChild(tooltipEl.current);
    }
    if (tooltip.opacity === 0) {
      tooltipEl.current.style.opacity = '0';
      return;
    }
    const title = (tooltip.title || []).join(' ');
    const body = (tooltip.body || []).map((b: any) => b.lines.join(' ')).join(' | ');
    const key = `${title}::${body}`;
    if (key !== tooltipKey.current) {
      tooltipKey.current = key;
      tooltipDispose.current?.();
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
      tooltipDispose.current = portals.tooltip(tooltipEl.current, scope);
    }
    const {
      offsetLeft,
      offsetTop
    } = chart.canvas;
    tooltipEl.current.style.opacity = '1';
    tooltipEl.current.style.left = `${offsetLeft + tooltip.caretX}px`;
    tooltipEl.current.style.top = `${offsetTop + tooltip.caretY}px`;
  }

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
  const buildConfig = useCallback((): any => {
    const userOpts = props.options || {};
    const tooltipOpt = (props.renderTooltip ?? props.slots?.["tooltip"]) ? {
      ...(userOpts.plugins?.tooltip || {}),
      enabled: false,
      external: tooltipExternal
    } : userOpts.plugins?.tooltip;
    return {
      type: props.type,
      data: props.data,
      // per-instance plugins[] — the consumer-extensibility passthrough.
      plugins: props.plugins,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: {
          duration: 250
        },
        ...userOpts,
        onClick: composedOnClick,
        onHover: composedOnHover,
        plugins: {
          ...(userOpts.plugins || {}),
          tooltip: tooltipOpt
        }
      }
    };
  }, [composedOnClick, composedOnHover, props.data, props.options, props.plugins, props.renderTooltip, props.type, tooltipExternal]);
  // Re-create the live instance. Chart.js exposes no stable runtime type-swap or
  // plugin-swap, so `type`/`plugins`/`redraw`-driven changes re-create. Uses the
  // captured canvasEl (never re-reads $refs outside $onMount).
  function recreate() {
    if (!canvasEl$local.current) return;
    instance.current?.destroy();
    instance.current = new ChartJS(canvasEl$local.current, buildConfig());
  }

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
  function getChart() {
    return instance.current;
  }
  function updateChart(mode: any) {
    instance.current?.update(mode);
  }
  function resizeChart(w: any, h: any) {
    instance.current?.resize(w, h);
  }
  function resetChart() {
    instance.current?.reset();
  }
  function renderChart() {
    instance.current?.render();
  }
  function stopChart() {
    return instance.current?.stop();
  }
  function clearChart() {
    return instance.current?.clear();
  }
  function toBase64Image(type: any, quality: any) {
    return instance.current ? instance.current.toBase64Image(type, quality) : null;
  }
  function setDatasetVisibility(datasetIndex: any, visible: any) {
    instance.current?.setDatasetVisibility(datasetIndex, visible);
  }
  function isDatasetVisible(datasetIndex: any) {
    return instance.current ? instance.current.isDatasetVisible(datasetIndex) : false;
  }
  function hideDataset(datasetIndex: any, dataIndex: any) {
    instance.current?.hide(datasetIndex, dataIndex);
  }
  function showDataset(datasetIndex: any, dataIndex: any) {
    instance.current?.show(datasetIndex, dataIndex);
  }
  function setActiveElements(elements: any) {
    instance.current?.setActiveElements(elements ?? []);
  }
  function getActiveElements() {
    return instance.current ? instance.current.getActiveElements() : [];
  }
  function getDatasetMeta(datasetIndex: any) {
    return instance.current ? instance.current.getDatasetMeta(datasetIndex) : null;
  }

  const _buildConfigRef = useRef(buildConfig);
  _buildConfigRef.current = buildConfig;
  useEffect(() => {
    canvasEl$local.current = canvasEl.current;
    instance.current = new ChartJS(canvasEl$local.current, _buildConfigRef.current());
    return () => {
      _roziePortalStore.clear();
      tooltipDispose.current?.();
      tooltipEl.current?.remove();
      // destroyDelay (vue-chartjs parity): defer destroy() so any exit transition
      // can finish. The captured `dying` instance is destroyed after the grace;
      // 0 (default) destroys synchronously.
      const dying = instance.current;
      if (_destroyDelayRef.current > 0) {
        setTimeout(() => dying?.destroy(), _destroyDelayRef.current);
      } else {
        dying?.destroy();
      }
    };
  }, []);
  useEffect(() => {
    const v = props.data;
    if (!instance.current) return;
    if (props.redraw) {
      recreate();
      return;
    }

    // Reconcile a new data object into the LIVE chart instead of replacing
    // instance.data. Chart.js matches dataset controllers and point elements by
    // array index across an update(), so mutating the existing labels/datasets
    // arrays lets it tween every point from old value to new. Assigning a fresh
    // instance.data severs that identity.
    const next = v;
    const live = instance.current.data;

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
      instance.current.update(props.updateMode);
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
    const key = props.datasetIdKey;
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
    instance.current.update(props.updateMode);
  }, [props.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch1Cur = [props.options];
    const _watch1Prev = _watch1Seen.current;
    _watch1Seen.current = _watch1Cur;
    if (_watch1Prev === null || _watch1Cur.every((_v, _i) => Object.is(_v, _watch1Prev[_i]))) return;
    if (!instance.current) return;
    instance.current.options = buildConfig().options;
    instance.current.update('none');
  }, [props.options]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch2Cur = [props.type];
    const _watch2Prev = _watch2Seen.current;
    _watch2Seen.current = _watch2Cur;
    if (_watch2Prev === null || _watch2Cur.every((_v, _i) => Object.is(_v, _watch2Prev[_i]))) return;
    recreate();
  }, [props.type]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch3Cur = [props.plugins];
    const _watch3Prev = _watch3Seen.current;
    _watch3Seen.current = _watch3Cur;
    if (_watch3Prev === null || _watch3Cur.every((_v, _i) => Object.is(_v, _watch3Prev[_i]))) return;
    recreate();
  }, [props.plugins]); // eslint-disable-line react-hooks/exhaustive-deps

  const _rozieExposeRef = useRef({ getChart, updateChart, resizeChart, resetChart, renderChart, stopChart, clearChart, toBase64Image, setDatasetVisibility, isDatasetVisible, hideDataset, showDataset, setActiveElements, getActiveElements, getDatasetMeta });
  _rozieExposeRef.current = { getChart, updateChart, resizeChart, resetChart, renderChart, stopChart, clearChart, toBase64Image, setDatasetVisibility, isDatasetVisible, hideDataset, showDataset, setActiveElements, getActiveElements, getDatasetMeta };
  useImperativeHandle(ref, () => ({ getChart: (...args: Parameters<typeof getChart>): ReturnType<typeof getChart> => flushSync(() => _rozieExposeRef.current.getChart(...args)), updateChart: (...args: Parameters<typeof updateChart>): ReturnType<typeof updateChart> => flushSync(() => _rozieExposeRef.current.updateChart(...args)), resizeChart: (...args: Parameters<typeof resizeChart>): ReturnType<typeof resizeChart> => flushSync(() => _rozieExposeRef.current.resizeChart(...args)), resetChart: (...args: Parameters<typeof resetChart>): ReturnType<typeof resetChart> => flushSync(() => _rozieExposeRef.current.resetChart(...args)), renderChart: (...args: Parameters<typeof renderChart>): ReturnType<typeof renderChart> => flushSync(() => _rozieExposeRef.current.renderChart(...args)), stopChart: (...args: Parameters<typeof stopChart>): ReturnType<typeof stopChart> => flushSync(() => _rozieExposeRef.current.stopChart(...args)), clearChart: (...args: Parameters<typeof clearChart>): ReturnType<typeof clearChart> => flushSync(() => _rozieExposeRef.current.clearChart(...args)), toBase64Image: (...args: Parameters<typeof toBase64Image>): ReturnType<typeof toBase64Image> => flushSync(() => _rozieExposeRef.current.toBase64Image(...args)), setDatasetVisibility: (...args: Parameters<typeof setDatasetVisibility>): ReturnType<typeof setDatasetVisibility> => flushSync(() => _rozieExposeRef.current.setDatasetVisibility(...args)), isDatasetVisible: (...args: Parameters<typeof isDatasetVisible>): ReturnType<typeof isDatasetVisible> => flushSync(() => _rozieExposeRef.current.isDatasetVisible(...args)), hideDataset: (...args: Parameters<typeof hideDataset>): ReturnType<typeof hideDataset> => flushSync(() => _rozieExposeRef.current.hideDataset(...args)), showDataset: (...args: Parameters<typeof showDataset>): ReturnType<typeof showDataset> => flushSync(() => _rozieExposeRef.current.showDataset(...args)), setActiveElements: (...args: Parameters<typeof setActiveElements>): ReturnType<typeof setActiveElements> => flushSync(() => _rozieExposeRef.current.setActiveElements(...args)), getActiveElements: (...args: Parameters<typeof getActiveElements>): ReturnType<typeof getActiveElements> => flushSync(() => _rozieExposeRef.current.getActiveElements(...args)), getDatasetMeta: (...args: Parameters<typeof getDatasetMeta>): ReturnType<typeof getDatasetMeta> => flushSync(() => _rozieExposeRef.current.getDatasetMeta(...args)) }), []);

  return (
    <>
    <div className={"rozie-chart"} style={{ height: props.height + 'px', width: props.width ? props.width + 'px' : undefined }} data-rozie-s-2228fabc="">
      
      <canvas ref={canvasEl} role="img" aria-label={props.ariaLabel} data-rozie-s-2228fabc="">{(props.renderFallback ?? props.slots?.['fallback'])?.()}</canvas>
    </div>


      <_RoziePortalHost store={_roziePortalStore} />
    </>
  );
});
export default Chart;
