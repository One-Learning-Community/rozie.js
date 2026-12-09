import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { memo as _rozieMemo, useEffect as _rozieUseEffect, useSyncExternalStore as _rozieUseSyncExternalStore } from 'react';
import { clsx, rozieAttr, rozieContext, rozieDisplay, useControllableState } from '@rozie/runtime-react';
import './FlowCanvas.css';
import './FlowCanvas.global.css';
import { NodeEditor, ClassicPreset, Scope } from 'rete';
import { AreaPlugin, AreaExtensions } from 'rete-area-plugin';
import { ConnectionPlugin, Presets as ConnectionPresets } from 'rete-connection-plugin';
import { getDOMSocketPosition, classicConnectionPath } from 'rete-render-utils';
// 260826-h7k — the pure arrange-geometry algorithm (tuned elk layout option defaults +
// truthful measured-port-rect fallback). A RELATIVE specifier — codegen vendors
// src/internal/ into every leaf (copyInternal) so this resolves verbatim on all six.
// This is NOT the arrange plugin and does not weaken the lazy-import guarantee below.
// Phase 84 (D-01/D-03/D-05) — the pure ELK-route waypoint helpers: sanitizing consumer-
// authored route data, the edgeStyleSig-safe signature, the fresh-object connection builders,
// and the waypoint `d`-string generator. Threaded through norm()/edgeStyleSig() (reconcile),
// renderConnection's redraw() (render), and autoArrange()'s write-back (compute) — every one
// CALLED directly, never handed to a third party as a bare function value (the Lit
// unbound-prototype-method hazard from quick 260826-h7k does not recur here).
import { arrangeLayoutOptions, arrangePortRect, sanitizeWaypoints, waypointArrowAngleDeg, waypointPathD, waypointsFromElkEdges, waypointsSignature, withoutWaypoints, withWaypoints } from './internal/arrangeGeometry';
// T2.6 — auto-layout (D-08, verb-only). The 3 deps (rete-auto-arrange-plugin / elkjs
// @0.8.2 / web-worker) are OPTIONAL leaf peers, installed + bundle-smoked on all 6 in
// Plan 00 (the Vite/Angular-AOT/Lit rollup build resolves elkjs to the SYNCHRONOUS
// elk.bundled.js entry — no web-worker resolution error, no manual fallback switch).
//
// THERE IS DELIBERATELY NO STATIC IMPORT HERE (quick-260823-qgi). The plugin statically
// imports elkjs at its own module top, and elk.bundled.js is 1.5 MB of GWT-transpiled Java
// in one opaque non-tree-shakeable blob — a static specifier anywhere in this module lands
// it in the main chunk of EVERY consumer, arranging or not, which is what "optional peer"
// had been quietly failing to mean. autoArrange() loads it on first call instead (see the
// verb), so a consumer who never arranges never pays. tests/lazy-arrange.test.ts is the
// guard; re-adding a static import here turns it red on all six leaves.

// ── engine instances — null-lets so typeNeutralize types them `any` (the
// MapLibre `let instance = null` discipline). Rete's NodeEditor / AreaPlugin /
// ConnectionPlugin / DOMSocketPosition carry rich generic Schemes types that the
// loosely-typed .rozie props (any[]) don't satisfy under the strict react/solid/
// lit leaf tsc; routing every engine call through an `any` instance is the
// .rozie-native fix (no lang="ts", no codegen type-aid). These are top-level lets
// referenced from hooks → React auto-hoists each to a useRef. ──

interface NodeCtx { node: any; selected: any; emit: any; }

interface ToolbarCtx { node: any; emit: any; }

interface FlowCanvasProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'graph' | 'defaultGraph' | 'onGraphChange' | 'validateTypes' | 'zoom' | 'defaultZoom' | 'onZoomChange' | 'pannable' | 'zoomable' | 'selectable' | 'readonly' | 'minZoom' | 'maxZoom' | 'snapGrid' | 'accumulateOnCtrl' | 'curvature' | 'fitOnMount' | 'controls' | 'minimap' | 'background' | 'canConnect' | 'history' | 'mode' | 'defaultMode' | 'onModeChange' | 'marquee' | 'nodeToolbar' | 'onEdgeClick' | 'onEdgeSelected' | 'onSelectionChange' | 'onConnectEnd' | 'onNodeAction' | 'onConnectionRejected' | 'onConnectionCreated' | 'onConnectionRemoved' | 'onNodePicked' | 'onNodeMoved' | 'onTranslated' | 'onContextMenu' | 'renderNode' | 'renderToolbar' | 'children' | 'slots' | 'dangerouslySetInnerHTML'> {
  /**
   * The single source of truth (two-way `r-model`) — `{ nodes: [{ id, type, x, y, data?, width?, height? }], connections: [{ id?, source, sourceOutput?, target, targetInput?, type?, label?, stroke?, dashed?, waypoints? }] }`. A node's `type` selects its `<NodeType>` template (render-by-type + port schema); `data` is the opaque payload handed to that type's `#body` scope; `width`/`height` are the explicit fixed box a `<NodeType resizable>` corner-drag persists (absent = auto-sized, and double-clicking a resize handle clears them back to auto). A connection's `type` is its path shape — `bezier` (default), `step`, `smoothstep`, or `straight`. A connection's optional `waypoints` (`{x,y}[]`) is the route the `autoArrange()` verb writes for an edge it routed around an intermediate node (see Auto-layout) — additive and optional; an edge without one renders exactly as before. The canvas writes back a FRESH top-level object on every drag (x/y) and connect/disconnect (connections) — immutable applyNodeChanges style. `sourceOutput`/`targetInput` default to `out`/`in`; a missing connection `id` is derived from the endpoints.
   * @example
   * <FlowCanvas graph={graph} onGraphChange={setGraph} validateTypes={true} />
   */
  graph?: Record<string, any>;
  defaultGraph?: Record<string, any>;
  onGraphChange?: (graph: Record<string, any>) => void;
  /**
   * Automatic typed-socket validation (default ON). When `true`, the canvas resolves each endpoint's port type from the per-`<NodeType>` `<Port type>` schema and auto-rejects a type-mismatched connection (firing `connection-rejected`). `canConnect` survives as the optional custom-rule override that runs in addition. Set `false` for pure-`canConnect` (type as metadata only).
   */
  validateTypes?: boolean;
  /**
   * The viewport zoom level (two-way `r-model`). Scroll/pinch writes the new zoom back through the model (echo-guarded against the wrapper's own programmatic zooms); a consumer write zooms the live area. There is deliberately no `zoom`/`zoomed` emit — a same-named emit collides with the model on Vue and Angular — so the two-way binding is the channel for zoom changes.
   */
  zoom?: number;
  defaultZoom?: number;
  onZoomChange?: (zoom: number) => void;
  /**
   * Whether the canvas can be panned by dragging the background. **Applied live** — flipping it after mount takes effect on the next gesture.
   */
  pannable?: boolean;
  /**
   * Whether the canvas can be zoomed by scroll/pinch. **Applied live** — flipping it after mount takes effect on the next gesture.
   */
  zoomable?: boolean;
  /**
   * Whether nodes can be selected (click; ctrl-click to accumulate). Reflected as the `selected` flag in the `<NodeType>` `#body` scope and surfaced to the consumer via the `@selection-change` event. Applied live — turning it off after mount clears the current selection and blocks further picks (including marquee, edge selection and the keyboard shortcuts).
   */
  selectable?: boolean;
  /**
   * Read-only viewer mode — no node drag, no connection editing, and no selection. Applied live. View-only zoom/fit (Controls, the `zoomTo`/`zoomToFit` verbs) stay enabled, as do the imperative `undo()`/`redo()` verbs; the Ctrl/Cmd+Z / +Y **keyboard shortcuts** are suppressed along with every other canvas shortcut.
   */
  readonly?: boolean;
  /**
   * Minimum zoom level — the lower bound of the area's zoom restrictor. `0` disables the bound.
   */
  minZoom?: number;
  /**
   * Maximum zoom level — the upper bound of the area's zoom restrictor. `0` disables the bound.
   */
  maxZoom?: number;
  /**
   * Snap-to-grid size in pixels for node dragging. `0` turns snapping off. Applied live — changing it after mount affects the next drag. Snapping applies to user drags only; positions applied from the bound `graph` are never snapped.
   */
  snapGrid?: number;
  /**
   * When selectable, hold Ctrl to add to the current selection instead of replacing it.
   */
  accumulateOnCtrl?: boolean;
  /**
   * The bezier curvature of connection paths (`classicConnectionPath`).
   */
  curvature?: number;
  /**
   * After the initial graph mounts, pan/zoom the viewport to fit all nodes (`AreaExtensions.zoomAt`).
   */
  fitOnMount?: boolean;
  /**
   * Render the built-in Controls overlay — a zoom in / zoom out / fit-view button cluster (the React Flow `<Controls/>` parity). The buttons drive the same zoom/fit path as the `zoomTo`/`zoomToFit` handle verbs (clamped to `minZoom`/`maxZoom`) and stay enabled in `readonly`. Opt out with `:controls="false"`.
   */
  controls?: boolean;
  /**
   * Render the built-in MiniMap overlay (opt-in, default OFF — the React Flow `<MiniMap/>` parity) — an absolute SVG panel (bottom-right) showing a scaled map of every node (sized from the measured engine node-view dims) plus the current viewport window (the area outside dimmed). It is pannable: dragging the minimap recenters the main viewport (via `setCenter`). Evaluated at construction — set it at mount time.
   */
  minimap?: boolean;
  /**
   * Canvas background pattern — 'dots' (default, today's grid) | 'lines' | 'cross' | 'none' (the React Flow <Background variant> parity). Gap/size/color stay CSS custom properties (--rozie-flow-grid-size, --rozie-flow-grid-dot-color, --rozie-flow-bg) — not separate props.
   */
  background?: string;
  /**
   * Connection-validation predicate `(conn) => boolean`, receiving the normalized candidate connection `{ source, sourceOutput, target, targetInput }`. Return `false` to reject the connection — no edge is committed, no ghost path is drawn, and `connection-rejected` fires. Runs in addition to the automatic `:validate-types` check (the custom-rule override) and gates all connection paths uniformly (drag-to-connect, imperative `addConnection`, graph reconcile). Absent/`null` imposes no custom rule. Note: the mid-drag incompatible-port hint (dimmed target sockets while dragging) is resolved from port TYPES only — this predicate is evaluated once, at connection time, and is deliberately not invoked per-socket during a drag.
   */
  canConnect?: ((...args: any[]) => any) | null;
  /**
   * Undo/redo, on by default. Every gesture (drag, connect, disconnect, delete) pushes ONE capped (~100) snapshot of the bound graph (nodes incl. x/y + connections; not the viewport), and `undo()`/`redo()` plus Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, and Ctrl/Cmd+Y restore it through the two-way `graph` model (echo-guarded). One gesture = one undo step; a fresh edit after an undo discards the redo branch. Opt out with `:history="false"` (the snapshot stack stays empty and the verbs no-op).
   */
  history?: boolean;
  /**
   * Two-way interaction mode (`r-model`) — the Figma-style pan ↔ select toggle, `'pan'` (default) or `'select'`. In `'pan'` an empty-canvas drag pans the viewport (unchanged). In `'select'` an empty-canvas drag draws a rubber-band marquee box that multi-selects the intersecting nodes (surfacing `@selection-change`). A node drag still drags the node in both modes — only the empty-canvas drag changes. The canvas writes it back when the built-in mode button toggles (see `marquee`).
   */
  mode?: string;
  defaultMode?: string;
  onModeChange?: (mode: string) => void;
  /**
   * Render the 4th Controls button — the pan ↔ select mode toggle (it two-way-writes `mode`). Default OFF so the default Controls overlay keeps its three buttons. The marquee behavior works whenever `mode === 'select'` regardless of this flag (a consumer can drive `mode` directly); this only governs the built-in button.
   */
  marquee?: boolean;
  /**
   * Render the opt-in NodeToolbar (default OFF) — a floating toolbar over the single selected node (positioned from the engine node-view rect + the area transform, re-tracked on pan/zoom/drag). Default content is Delete (cascading controlled-graph `deleteNode`) + Duplicate (clone the node spec at an offset with a new id into a fresh `graph` object); both fire `@node-action` (`name: 'delete' | 'duplicate'`). Override the content by filling the `#toolbar` reactive slot.
   */
  nodeToolbar?: boolean;
  onEdgeClick?: (...args: any[]) => void;
  onEdgeSelected?: (...args: any[]) => void;
  onSelectionChange?: (...args: any[]) => void;
  onConnectEnd?: (...args: any[]) => void;
  onNodeAction?: (...args: any[]) => void;
  onConnectionRejected?: (...args: any[]) => void;
  onConnectionCreated?: (...args: any[]) => void;
  onConnectionRemoved?: (...args: any[]) => void;
  onNodePicked?: (...args: any[]) => void;
  onNodeMoved?: (...args: any[]) => void;
  onTranslated?: (...args: any[]) => void;
  onContextMenu?: (...args: any[]) => void;
  renderNode?: (ctx: NodeCtx) => ReactNode;
  renderToolbar?: (ctx: ToolbarCtx) => ReactNode;
  children?: ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

export interface FlowCanvasHandle {
  getEditor: (...args: any[]) => any;
  getArea: (...args: any[]) => any;
  addNode: (...args: any[]) => any;
  removeNode: (...args: any[]) => any;
  deleteNode: (...args: any[]) => any;
  duplicateNode: (...args: any[]) => any;
  addConnection: (...args: any[]) => any;
  removeConnection: (...args: any[]) => any;
  clear: (...args: any[]) => any;
  zoomToFit: (...args: any[]) => any;
  zoomTo: (...args: any[]) => any;
  setCenter: (...args: any[]) => any;
  setViewport: (...args: any[]) => any;
  screenToFlowPosition: (...args: any[]) => any;
  getNodes: (...args: any[]) => any;
  getConnections: (...args: any[]) => any;
  getTransform: (...args: any[]) => any;
  autoArrange: (...args: any[]) => any;
  undo: (...args: any[]) => any;
  redo: (...args: any[]) => any;
  canUndo: (...args: any[]) => any;
  canRedo: (...args: any[]) => any;
  getSelectedNodes: (...args: any[]) => any;
  selectNode: (...args: any[]) => any;
  clearSelection: (...args: any[]) => any;
  selectAll: (...args: any[]) => any;
  centerOnNode: (...args: any[]) => any;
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

const FlowCanvas = forwardRef<FlowCanvasHandle, FlowCanvasProps>(function FlowCanvas(_props: FlowCanvasProps, ref): JSX.Element {
  const __ctx_rete_canvas = rozieContext("rete:canvas");
  const _roziePortalStore = useState(_rozieCreatePortalStore)[0];
  const props: Omit<FlowCanvasProps, 'validateTypes' | 'pannable' | 'zoomable' | 'selectable' | 'readonly' | 'minZoom' | 'maxZoom' | 'snapGrid' | 'accumulateOnCtrl' | 'curvature' | 'fitOnMount' | 'controls' | 'minimap' | 'background' | 'canConnect' | 'history' | 'marquee' | 'nodeToolbar'> & { validateTypes: boolean; pannable: boolean; zoomable: boolean; selectable: boolean; readonly: boolean; minZoom: number; maxZoom: number; snapGrid: number; accumulateOnCtrl: boolean; curvature: number; fitOnMount: boolean; controls: boolean; minimap: boolean; background: string; canConnect: ((...args: any[]) => any) | null; history: boolean; marquee: boolean; nodeToolbar: boolean } = {
    ..._props,
    validateTypes: _props.validateTypes ?? true,
    pannable: _props.pannable ?? true,
    zoomable: _props.zoomable ?? true,
    selectable: _props.selectable ?? true,
    readonly: _props.readonly ?? false,
    minZoom: _props.minZoom ?? 0.1,
    maxZoom: _props.maxZoom ?? 4,
    snapGrid: _props.snapGrid ?? 0,
    accumulateOnCtrl: _props.accumulateOnCtrl ?? true,
    curvature: _props.curvature ?? 0.3,
    fitOnMount: _props.fitOnMount ?? true,
    controls: _props.controls ?? true,
    minimap: _props.minimap ?? false,
    background: _props.background ?? 'dots',
    canConnect: _props.canConnect ?? null,
    history: _props.history ?? true,
    marquee: _props.marquee ?? false,
    nodeToolbar: _props.nodeToolbar ?? false,
  };
  const attrs: Record<string, unknown> = (() => {
    const { graph, validateTypes, zoom, pannable, zoomable, selectable, readonly, minZoom, maxZoom, snapGrid, accumulateOnCtrl, curvature, fitOnMount, controls, minimap, background, canConnect, history, mode, marquee, nodeToolbar, defaultValue, onGraphChange, defaultGraph, onZoomChange, defaultZoom, onModeChange, defaultMode, onEdgeClick, onEdgeSelected, onSelectionChange, onConnectEnd, onNodeAction, onConnectionRejected, onConnectionCreated, onConnectionRemoved, onNodePicked, onNodeMoved, onTranslated, onContextMenu, renderNode, renderToolbar, children, slots, ...rest } = _props as FlowCanvasProps & Record<string, unknown>;
    void graph; void validateTypes; void zoom; void pannable; void zoomable; void selectable; void readonly; void minZoom; void maxZoom; void snapGrid; void accumulateOnCtrl; void curvature; void fitOnMount; void controls; void minimap; void background; void canConnect; void history; void mode; void marquee; void nodeToolbar; void defaultValue; void onGraphChange; void defaultGraph; void onZoomChange; void defaultZoom; void onModeChange; void defaultMode; void onEdgeClick; void onEdgeSelected; void onSelectionChange; void onConnectEnd; void onNodeAction; void onConnectionRejected; void onConnectionCreated; void onConnectionRemoved; void onNodePicked; void onNodeMoved; void onTranslated; void onContextMenu; void renderNode; void renderToolbar; void children; void slots;
    return rest;
  })();
  const _renderNodeRef = useRef(props.renderNode);
  _renderNodeRef.current = props.renderNode;
  const _renderToolbarRef = useRef(props.renderToolbar);
  _renderToolbarRef.current = props.renderToolbar;
  interface ReactivePortalHandle {
    update(scope: unknown): void;
    dispose(): void;
  }
  const portals = {
    node: (container: HTMLElement, scope: { node: unknown; selected: unknown; emit: unknown }): ReactivePortalHandle => {
      const slot = _renderNodeRef.current ?? props.slots?.['node'];
      if (typeof slot !== 'function') return { update() {}, dispose() {} };
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal node { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-node', 'cd396d6a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return {
        update: (s: { node: unknown; selected: unknown; emit: unknown }): void => _roziePortalStore.update(entryKey, slot(s)),
        dispose: (): void => _roziePortalStore.remove(entryKey),
      };
    },
    toolbar: (container: HTMLElement, scope: { node: unknown; emit: unknown }): ReactivePortalHandle => {
      const slot = _renderToolbarRef.current ?? props.slots?.['toolbar'];
      if (typeof slot !== 'function') return { update() {}, dispose() {} };
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal toolbar { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-toolbar', 'cd396d6a');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return {
        update: (s: { node: unknown; emit: unknown }): void => _roziePortalStore.update(entryKey, slot(s)),
        dispose: (): void => _roziePortalStore.remove(entryKey),
      };
    },
  };
  const lastPropNodeIds = useRef<any>(null);
  const lastPropConnIds = useRef<any>(null);
  const editor = useRef<any>(null);
  const area = useRef<any>(null);
  const connectionPlugin = useRef<any>(null);
  const socketWatcher = useRef<any>(null);
  const nodeResizeObserver = useRef<any>(null);
  const programmatic = useRef(0);
  const markIncompatibleSockets = useRef<any>(null);
  const reconnectInFlight = useRef(0);
  const reconnectPreSnapshot = useRef<any>(null);
  const reconnectDidWriteBack = useRef(false);
  const reconnectCloseScheduled = useRef(false);
  const clearIncompatibleSockets = useRef<any>(null);
  const renderScope = useRef<any>(null);
  const onCanvasKeydown = useRef<any>(null);
  const selectedConnId = useRef<any>(null);
  const keydownContainer = useRef<any>(null);
  const onWindowPointerCancelClearIncompatible = useRef<any>(null);
  const onWindowKeydownClearIncompatible = useRef<any>(null);
  const onWindowBlurClearIncompatible = useRef<any>(null);
  const scheduleMinimapRedraw = useRef<any>(null);
  const activePick = useRef<any>(null);
  const imperativeAdd = useRef(0);
  const dragGestureActive = useRef(false);
  const pendingDragSnapshot = useRef<any>(null);
  const edgeClickGuard = useRef(false);
  const scheduleToolbarTrack = useRef<any>(null);
  const scheduleResizerTrack = useRef<any>(null);
  const lastContextMenuEvent = useRef<any>(null);
  const selector = useRef<any>(null);
  const nodeSelectApi = useRef<any>(null);
  const reconcileConnections = useRef<any>(null);
  const reconcileNodes = useRef<any>(null);
  const reconcileNodesRunning = useRef(false);
  const reconcileNodesPending = useRef(false);
  const minimapRedrawRaf = useRef(0);
  const minimapSvg = useRef<any>(null);
  const minimapMap = useRef<any>(null);
  const minimapHost = useRef<any>(null);
  const onMinimapPointerDown = useRef<any>(null);
  const minimapPanning = useRef(false);
  const onMinimapPointerMove = useRef<any>(null);
  const onMinimapPointerUp = useRef<any>(null);
  const toolbarTrackRaf = useRef(0);
  const toolbarHost = useRef<any>(null);
  const toolbarSelectedId = useRef<any>(null);
  const toolbarHandle = useRef<any>(null);
  const syncToolbarSelection = useRef<any>(null);
  const toolbarDeleteBtn = useRef<any>(null);
  const toolbarDuplicateBtn = useRef<any>(null);
  const onToolbarDelete = useRef<any>(null);
  const onToolbarDup = useRef<any>(null);
  const resizerTrackRaf = useRef(0);
  const resizerTrackedId = useRef<any>(null);
  const resizeHandleNw = useRef<any>(null);
  const resizeHandleNe = useRef<any>(null);
  const resizeHandleSw = useRef<any>(null);
  const resizeHandleSe = useRef<any>(null);
  const syncResizerSelection = useRef<any>(null);
  const resizeActiveHandleEl = useRef<any>(null);
  const pendingResizeSnapshot = useRef<any>(null);
  const resizeGestureActive = useRef(false);
  const onResizeHandleMove = useRef<any>(null);
  const onResizeHandleUp = useRef<any>(null);
  const lastHandlePointerUpAt = useRef(-Infinity);
  const onResizeNwDown = useRef<any>(null);
  const onResizeNeDown = useRef<any>(null);
  const onResizeSwDown = useRef<any>(null);
  const onResizeSeDown = useRef<any>(null);
  const marqueeBox = useRef<any>(null);
  const marqueeStart = useRef<any>(null);
  const marqueeCur = useRef<any>(null);
  const marqueeActive = useRef(false);
  const onCanvasPointerDownCapture = useRef<any>(null);
  const onMarqueePointerMove = useRef<any>(null);
  const onMarqueePointerUp = useRef<any>(null);
  const lastWrittenGraph = useRef<any>(null);
  const historyStack = useRef([]);
  const redoStack = useRef([]);
  const dragFlushRaf = useRef(0);
  const selfWriteInFlight = useRef(false);
  const lastSelectionIds = useRef<any>(null);
  const selectedPathEl = useRef<any>(null);
  const connWarnTimer = useRef<any>(null);
  const resizeFlushRaf = useRef(0);
  const arrangeReady = useRef<any>(null);
  const arrange = useRef<any>(null);
  const [graph, setGraph] = useControllableState({
    value: props.graph,
    defaultValue: props.defaultGraph ?? (() => ({
    nodes: [],
    connections: []
  }))(),
    onValueChange: props.onGraphChange,
  });
  const [zoom, setZoom] = useControllableState({
    value: props.zoom,
    defaultValue: props.defaultZoom ?? 1,
    onValueChange: props.onZoomChange,
  });
  const [mode, setMode] = useControllableState({
    value: props.mode,
    defaultValue: props.defaultMode ?? 'pan',
    onValueChange: props.onModeChange,
  });
  const _accumulateOnCtrlRef = useRef(props.accumulateOnCtrl);
  _accumulateOnCtrlRef.current = props.accumulateOnCtrl;
  const _canConnectRef = useRef(props.canConnect);
  _canConnectRef.current = props.canConnect;
  const _curvatureRef = useRef(props.curvature);
  _curvatureRef.current = props.curvature;
  const _fitOnMountRef = useRef(props.fitOnMount);
  _fitOnMountRef.current = props.fitOnMount;
  const _historyRef = useRef(props.history);
  _historyRef.current = props.history;
  const _maxZoomRef = useRef(props.maxZoom);
  _maxZoomRef.current = props.maxZoom;
  const _minZoomRef = useRef(props.minZoom);
  _minZoomRef.current = props.minZoom;
  const _minimapRef = useRef(props.minimap);
  _minimapRef.current = props.minimap;
  const _nodeToolbarRef = useRef(props.nodeToolbar);
  _nodeToolbarRef.current = props.nodeToolbar;
  const _onConnectEndRef = useRef(props.onConnectEnd);
  _onConnectEndRef.current = props.onConnectEnd;
  const _onConnectionCreatedRef = useRef(props.onConnectionCreated);
  _onConnectionCreatedRef.current = props.onConnectionCreated;
  const _onConnectionRejectedRef = useRef(props.onConnectionRejected);
  _onConnectionRejectedRef.current = props.onConnectionRejected;
  const _onConnectionRemovedRef = useRef(props.onConnectionRemoved);
  _onConnectionRemovedRef.current = props.onConnectionRemoved;
  const _onContextMenuRef = useRef(props.onContextMenu);
  _onContextMenuRef.current = props.onContextMenu;
  const _onEdgeClickRef = useRef(props.onEdgeClick);
  _onEdgeClickRef.current = props.onEdgeClick;
  const _onEdgeSelectedRef = useRef(props.onEdgeSelected);
  _onEdgeSelectedRef.current = props.onEdgeSelected;
  const _onNodeActionRef = useRef(props.onNodeAction);
  _onNodeActionRef.current = props.onNodeAction;
  const _onNodeMovedRef = useRef(props.onNodeMoved);
  _onNodeMovedRef.current = props.onNodeMoved;
  const _onNodePickedRef = useRef(props.onNodePicked);
  _onNodePickedRef.current = props.onNodePicked;
  const _onSelectionChangeRef = useRef(props.onSelectionChange);
  _onSelectionChangeRef.current = props.onSelectionChange;
  const _onTranslatedRef = useRef(props.onTranslated);
  _onTranslatedRef.current = props.onTranslated;
  const _pannableRef = useRef(props.pannable);
  _pannableRef.current = props.pannable;
  const _readonlyRef = useRef(props.readonly);
  _readonlyRef.current = props.readonly;
  const _selectableRef = useRef(props.selectable);
  _selectableRef.current = props.selectable;
  const _snapGridRef = useRef(props.snapGrid);
  _snapGridRef.current = props.snapGrid;
  const _validateTypesRef = useRef(props.validateTypes);
  _validateTypesRef.current = props.validateTypes;
  const _zoomableRef = useRef(props.zoomable);
  _zoomableRef.current = props.zoomable;
  const _graphRef = useRef(graph);
  _graphRef.current = graph;
  const _modeRef = useRef(mode);
  _modeRef.current = mode;
  const _zoomRef = useRef(zoom);
  _zoomRef.current = zoom;
  const [typeReg, setTypeReg] = useState<Record<string, any>>({});
  const [portReg, setPortReg] = useState<Record<string, any>>({});
  const _portRegRef = useRef(portReg);
  _portRegRef.current = portReg;
  const _typeRegRef = useRef(typeReg);
  _typeRegRef.current = typeReg;
  const canvasEl = useRef<HTMLDivElement | null>(null);
  const minimapEl = useRef<HTMLDivElement | null>(null);
  const marqueeEl = useRef<HTMLDivElement | null>(null);
  const resizeHandleNwEl = useRef<HTMLDivElement | null>(null);
  const resizeHandleNeEl = useRef<HTMLDivElement | null>(null);
  const resizeHandleSwEl = useRef<HTMLDivElement | null>(null);
  const resizeHandleSeEl = useRef<HTMLDivElement | null>(null);
  const toolbarEl = useRef<HTMLDivElement | null>(null);
  const _watch0Seen = useRef<unknown[] | null>(null);
  const _watch1Seen = useRef<unknown[] | null>(null);
  const _watch2Seen = useRef<unknown[] | null>(null);
  const _watch3Seen = useRef<unknown[] | null>(null);
  const _watch4Seen = useRef<unknown[] | null>(null);
  const _watch5Seen = useRef<unknown[] | null>(null);

  // ISSUE-8 — ONE canvas-scope ResizeObserver over every node's `box`. A node auto-sizes to
  // its `#body`, and getDOMSocketPosition stores a socket's position ONLY on a `rendered`
  // socket signal (renderSocketInto, the FRESH-BUILD path); renderNode's in-place branch
  // deliberately leaves sockets alone, so without this the position store kept its
  // first-paint coordinates for the life of the node and every attached connection stayed
  // pinned to them. Observing the BOX is the mechanism-correct trigger — "the box changed
  // size", regardless of WHY — so it covers a #body data change, a NodeResizer drag, an
  // image or webfont landing late, and a consumer component in the slot that resizes itself,
  // with no per-target assumption about when a portal patch has laid out (Lit's and
  // Angular's updates are not synchronous). Module-scope so the Solid-hoisted teardown can
  // disconnect it.
  // T2.6 — auto-layout (D-08, verb-only). The 3 deps (rete-auto-arrange-plugin / elkjs
  // @0.8.2 / web-worker) are OPTIONAL leaf peers, installed + bundle-smoked on all 6 in
  // Plan 00 (the Vite/Angular-AOT/Lit rollup build resolves elkjs to the SYNCHRONOUS
  // elk.bundled.js entry — no web-worker resolution error, no manual fallback switch).
  //
  // THERE IS DELIBERATELY NO STATIC IMPORT HERE (quick-260823-qgi). The plugin statically
  // imports elkjs at its own module top, and elk.bundled.js is 1.5 MB of GWT-transpiled Java
  // in one opaque non-tree-shakeable blob — a static specifier anywhere in this module lands
  // it in the main chunk of EVERY consumer, arranging or not, which is what "optional peer"
  // had been quietly failing to mean. autoArrange() loads it on first call instead (see the
  // verb), so a consumer who never arranges never pays. tests/lazy-arrange.test.ts is the
  // guard; re-adding a static import here turns it red on all six leaves.
  // ── engine instances — null-lets so typeNeutralize types them `any` (the
  // MapLibre `let instance = null` discipline). Rete's NodeEditor / AreaPlugin /
  // ConnectionPlugin / DOMSocketPosition carry rich generic Schemes types that the
  // loosely-typed .rozie props (any[]) don't satisfy under the strict react/solid/
  // lit leaf tsc; routing every engine call through an `any` instance is the
  // .rozie-native fix (no lang="ts", no codegen type-aid). These are top-level lets
  // referenced from hooks → React auto-hoists each to a useRef. ──
  // ISSUE-8 — node `box` element → its nodeEntries entry, so the ResizeObserver callback can
  // resolve the resized box to its per-socket re-measure closures in O(1). A WeakMap because
  // the key IS the DOM node: a culled node drops out on its own, with no disposal owed.
  const boxEntries = useMemo(() => new WeakMap(), []);
  // T2.6 — the AutoArrangePlugin instance (elkjs-backed). COMPONENT-scope (NOT $onMount-local)
  // so the top-level autoArrange() verb sees it (the editor/area discipline). null until the
  // FIRST autoArrange() call lazily imports + installs it (quick-260823-qgi) — $onMount no
  // longer constructs it, because doing so is what forced elkjs into every consumer's bundle.
  // The in-flight (or settled) lazy-load promise for the arrange engine. Memoized on the
  // PROMISE, not on `arrange` — two autoArrange() calls in the same tick would both see a
  // still-null `arrange` and race into two imports, two plugin instances and two area.use()
  // installs. Awaiting one shared promise makes the second caller wait for the first's install.
  // Win 1: the Delete/Backspace keydown listener + its host container. COMPONENT-scope
  // (NOT $onMount-local) so the $onMount-returned teardown — which the Solid emitter
  // hoists into a sibling onCleanup() OUTSIDE the mount IIFE — can still see them to
  // removeEventListener (the same component-scope discipline as nodeInstances below).
  // ISSUE-6 incompatible-port hint — the marking logic needs portTypeOf, which is
  // defined INSIDE $onMount (for React-liveness reasons — see portTypeOf's own
  // comment), but the connectionpick/connectiondrop pipe is registered at component-
  // setup time. So the pipe calls through these component-scope bridge `let`s,
  // assigned during mount, exactly like scheduleMinimapRedraw above. Component scope
  // also keeps them visible to the Solid-hoisted teardown.
  // WR-03 fix: the picked socket's `{nodeId, side, key}` for the CURRENTLY active
  // pick, or null when no pick is in flight. Set at the top of markIncompatibleSockets
  // (so it tracks the pick regardless of whether validateTypes/pickedType end up
  // marking anything) and cleared at the top of clearIncompatibleSockets — so it
  // stays in lockstep with every existing path that already clears the marking
  // (connectiondrop, the three D-14 abort listeners, unmount). This lets a
  // `portsAdded` reconcile mid-gesture (FlowCanvas.rozie's reconcileNodesPass) re-run
  // the SAME marking pass after it disposes+rebuilds a node's socket DOM, so a still-
  // genuinely-incompatible socket doesn't silently lose its dimming just because its
  // DOM element was recreated. Component-scope, non-reactive `let` — same idiom as
  // the two bridges above and the socketReg/incompatibleMarked Maps/Sets below;
  // re-invoked SYNCHRONOUSLY within the same async reconcile pass that just rebuilt
  // the DOM, never deferred to a later reactive flush (the cross-flush
  // suppress-flag antipattern — see feedback_cross_flush_suppress_flag_antipattern).
  // D-14: defensive teardown so no abort path can leave sockets permanently dimmed.
  // COMPONENT-scope (not $onMount-local) so the Solid-hoisted teardown can detach
  // them. `window` — not the canvas container — is the right scope for all three:
  // the connection drag itself is driven by `window`-level pointer listeners inside
  // rete's own usePointerListener, and focus during a pointer-driven drag is not
  // guaranteed to be inside the canvas container, so a container-scoped Escape would
  // silently fail exactly in the abort case this exists to cover.
  // Phase 42 MiniMap (opt-in :minimap) — the absolute SVG overlay host + its imperative
  // SVG layer + the pointer-pan listeners. COMPONENT-scope (NOT $onMount-local) so the
  // $onMount-returned teardown — which the Solid emitter hoists into a sibling
  // onCleanup() OUTSIDE the mount IIFE — can still removeEventListener them (the same
  // keydown / nodeInstances discipline). `minimapMap` is the live minimap-px ↔ graph-
  // coord mapping the pointer-pan handlers read; `scheduleMinimapRedraw` is the bridge
  // the top-level $watch + the engine pipes call (assigned inside $onMount, like the
  // reconcilers). minimapRedrawRaf coalesces the viewport-rect redraw to one per frame
  // (the drag-write-back discipline — the viewport rect redraws on every pan/zoom).
  // T2.4 MARQUEE select (mode:'select') — the programmatic-select handle captured from
  // AreaExtensions.selectableNodes ({ select(id, accumulate), unselect(id) }), the rubber-
  // band overlay box (component-template DOM, scoped CSS), and the capture-phase pointerdown
  // guard + window pointer listeners that draw the box in select mode. COMPONENT-scope (NOT
  // $onMount-local) so the Solid-hoisted teardown can removeEventListener them (the keydown /
  // minimap discipline). `marqueeBox` is the absolute overlay <div>; `marqueeActive` gates the
  // in-progress drag; `marqueeStart`/`marqueeCur` are container-relative px corners.
  // T2.8 NodeToolbar (opt-in :node-toolbar) — a floating component-template overlay (scoped
  // CSS, like the marquee box + Controls) over the SELECTED node, positioned from the engine
  // node-view element's rect relative to the canvas container + the area transform. COMPONENT-
  // scope (NOT $onMount-local) so the Solid-hoisted teardown sees them. `toolbarHost` is the
  // absolute overlay <div> (the $refs.toolbarEl element); `toolbarSelectedId` is the id of the
  // node the toolbar currently tracks (the SINGLE selected node — null when nothing or >1 is
  // selected, or selection is empty); `toolbarHandle` is the optional `#toolbar` reactive-
  // portal handle ({ update, dispose }) when the consumer fills the slot; `scheduleToolbarTrack`
  // is the rAF-coalesced reposition bridge (assigned in $onMount, called by the area pipes +
  // the selection emit, like scheduleMinimapRedraw); `toolbarTrackRaf` coalesces it to one per
  // frame. `toolbarDeleteBtn`/`toolbarDuplicateBtn` are the default buttons (kept so teardown
  // can removeEventListener them); their pointerup handlers are `onToolbarDelete`/`onToolbarDup`.
  // component-scope bridge to the $onMount-local syncToolbar (the scheduleMinimapRedraw
  // discipline) — called from maybeEmitSelectionChange + the area pipes so a pick/unpick /
  // pan / zoom / drag re-tracks the toolbar over the selected node.
  // Phase 74-03 — NodeResizer (D-05..D-17). Corner-anchored pointer-drag resize for a
  // SELECTED node whose TYPE was registered `resizable` (NodeType.rozie, 74-02). Follows
  // the SAME module-scope-not-$onMount-local discipline as the NodeToolbar/Marquee state
  // above (the Solid-hoisted teardown must still see these after $onMount returns).
  // `pendingResizeSizes` is the resize analog of `pendingDragPositions` — id → the latest
  // clamped `{ width, height, x?, y? }` during a gesture (`x`/`y` are set ONLY for a
  // west/north-anchored corner — nw/ne/sw — per the opposite-corner-anchored resize
  // semantics; `se` never touches position). `resizerTrackedId` is the SINGLE
  // selected+resizable node id the 4 handles currently track (the resize analog of
  // `toolbarSelectedId`) — null when nothing/multiple is selected or the selected node's
  // type isn't resizable. `resizeHandle{Nw,Ne,Sw,Se}` are the 4 overlay div refs.
  // `pendingResizeSnapshot` stashes the pre-gesture history snapshot on pointerdown
  // (mirrors `pendingDragSnapshot`) — committed on the FIRST clamp-changed pointermove,
  // not on pointerdown itself, so a pointerdown+pointerup with no move creates no history
  // entry. `lastHandlePointerUpAt` is a module-scope timestamp for double-click-via-
  // pointerup-timing detection (Rete swallows real clicks during node interaction — the
  // file's existing pointerup-not-click discipline, e.g. the NodeToolbar buttons above).
  // Initialized to -Infinity (NOT 0): `performance.now()` is relative to the page's
  // navigation start, so a `0` sentinel means the very FIRST-EVER pointerup on a freshly
  // mounted canvas is erroneously treated as "within 400ms of a prior click" whenever the
  // whole mount+gesture sequence itself completes within 400ms of page load — a real bug
  // (not test flakiness) found via 74-05's Task 2 Linux VR gate: the very first resize
  // gesture's pointerup was immediately undoing its own resize by misfiring
  // resetNodeSize(). -Infinity guarantees `now - lastHandlePointerUpAt` is always Infinity
  // (never < 400) until a REAL prior pointerup has actually happened.
  const pendingResizeSizes = useMemo(() => new Map(), []);
  // id → { width, height, x?, y? } (latest during a resize)
  // Persistent (never-removed-mid-gesture) pointerdown listener refs on each handle, kept so
  // teardown can removeEventListener them (the toolbarDeleteBtn/onToolbarDelete discipline).
  // Only ONE resize gesture is ever in flight at a time (a user drags one corner), so a
  // SINGLE shared onResizeHandleMove/onResizeHandleUp pair (rebound per-gesture) plus
  // `resizeActiveHandleEl` (which handle they're currently attached to) is enough — mirrors
  // the marquee's single pointermove/pointerup pair for its one drag surface.
  // component-scope bridges to the $onMount-local trackResizer/syncResizerSelection,
  // mirroring scheduleToolbarTrack/syncToolbarSelection — called from
  // maybeEmitSelectionChange + the 3 area pipes (nodetranslated/translated/zoomed) so a
  // pick/unpick / pan / zoom / drag re-tracks the resize handles over the selected node.
  // MiniMap geometry (px) — MUST match the .rozie-flow-minimap CSS box below.
  const MINIMAP_W = 200;
  const MINIMAP_H = 150;
  // Fallback node-rect dims when a node-view element isn't measurable yet (Lit async
  // first paint, REQ-30) — re-measured on the next render (the render pipe re-schedules).
  const MINIMAP_DEFAULT_NODE_W = 140;
  const MINIMAP_DEFAULT_NODE_H = 52;
  // Phase 74-03 (D-17) — the resize floor when a resizable NodeType declares no
  // minWidth/minHeight: a small sane default so an unconstrained drag can't shrink a
  // node to 0px (belt-and-suspenders with the double-click-to-auto-size reset, D-08).
  const RESIZE_MIN_FALLBACK = 40;
  // WR-02: types whose maxWidth/maxHeight has already been warned-about as inverted
  // (below the effective minWidth/minHeight) — a one-time-per-type warning, not a
  // per-pointermove spam during a live resize drag.
  const clampInversionWarnedTypes = useMemo(() => new Set(), []);
  const SVGNS = 'http://www.w3.org/2000/svg';

  // One Socket shared by every port (Rete sockets gate compatibility by identity;
  // a single socket = "anything connects to anything", the common editor default).
  const SOCKET = useMemo(() => new ClassicPreset.Socket('flow'), []);
  // Live engine bookkeeping — COMPONENT-scope (NOT $onMount-local) so the
  // $onMount-returned teardown, which the Solid emitter hoists into a sibling
  // onCleanup() OUTSIDE the mount IIFE, keeps them in scope (the MapLibre
  // markerEntries lesson).
  //   nodeInstances : id → live ClassicPreset.Node          (engine truth)
  //   nodeMeta      : id → the consumer's node spec object  (for the slot scope)
  //   connInstances : id → live ClassicPreset.Connection    (engine truth)
  //   nodeEntries   : id → { element, bodyHost, handle, socketDisposers }
  //   connEntries   : id → { element, dispose }
  //   socketReg     : "nodeId::side::key" → the live socket <div> element (ISSUE-6
  //                   incompatible-port hint). INSTANCE-keyed and NON-reactive — do
  //                   NOT confuse with portReg (TYPE-keyed, reactive, "type::side::key",
  //                   defined inside $onMount for React-liveness). They must never share
  //                   a variable or a key shape.
  const nodeInstances = useMemo(() => new Map(), []);
  const nodeMeta = useMemo(() => new Map(), []);
  const connInstances = useMemo(() => new Map(), []);
  const nodeEntries = useMemo(() => new Map(), []);
  const connEntries = useMemo(() => new Map(), []);
  const socketReg = useMemo(() => new Map(), []);
  // incompatibleMarked : the Set of socket elements CURRENTLY carrying
  // rozie-flow-socket--incompatible, so clearIncompatibleSockets is O(marked) and a
  // no-op clear costs nothing.
  const incompatibleMarked = useMemo(() => new Set(), []);
  // connMeta : id → the consumer's connection spec ({ …, label?, stroke?, dashed? }) — the
  // connection-side analog of nodeMeta, read by renderConnection for per-edge label/styling (F3).
  const connMeta = useMemo(() => new Map(), []);
  // ─── connection-drop diagnostics (quick 260827-mtu) ────────────────────────────
  // Console-only visibility for the five paths that used to silently drop a connection.
  // The imperative addConnection verb (Site A) warns synchronously — the caller named
  // that exact pair of endpoints in that exact call, so there is no legitimate
  // transient to wait out. reconcileConnections' three guards (Site B) route through
  // this shared debounced flush instead: reconcile can run mid-cascade, before a
  // later-declared <NodeType>/<Port> has registered, so an inline warn there would
  // false-positive on an ordinary multi-pass settle. Debouncing (re-arming the timer
  // on every queue call) waits for the cascade to quiesce, and re-checking
  // connInstances at flush time drops the warn for any edge a later pass went on to
  // place. The settle delay is 500ms rather than 0 because a late port registration
  // lands through a reactive write that arrives in a LATER macrotask (a React commit
  // / Angular CD tick), not just the microtask queue a 0ms timeout would clear.
  const CONN_WARN_SETTLE_MS = 500;
  function warnConn(msg: any) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn(`[@rozie-ui/rete] ${msg}`);
    }
  }
  const pendingConnWarns = useMemo(() => new Map(), []);
  const warnedConnIds = useMemo(() => new Set(), []);
  // connWarnTimer inits to null (not 0), matching the debounce-timer convention already
  // established by holdTimer (NumberField.rozie) / debounceTimerId (CommandPalette.rozie) /
  // remeasureTimer (Carousel.rozie): a `let x = 0` gets TS's fixed `number` inference, which
  // the Angular leaf's Node-typed `setTimeout` (returning `Timeout`, not `number`) then fails
  // to satisfy under strict typecheck; `let x = null` gets TS's "evolving any" inference
  // instead, which accepts either return shape on all six targets.
  function flushConnWarns() {
    connWarnTimer.current = null;
    for (const [id, reason] of pendingConnWarns as any) {
      if (connInstances.has(id) || warnedConnIds.has(id)) continue;
      warnedConnIds.add(id);
      warnConn(reason);
    }
    pendingConnWarns.clear();
  }
  const queueConnWarn = useCallback((id: any, reason: any) => {
    if (id == null || warnedConnIds.has(id)) return;
    pendingConnWarns.set(id, reason);
    if (connWarnTimer.current && typeof clearTimeout === 'function') {
      try {
        clearTimeout(connWarnTimer.current);
      } catch (e: any) {}
    }
    if (typeof setTimeout === 'function') connWarnTimer.current = setTimeout(flushConnWarns, CONN_WARN_SETTLE_MS);else Promise.resolve().then(flushConnWarns);
  }, [flushConnWarns]);
  // ids last applied FROM THE BOUND GRAPH, so reconcile removes only graph-managed
  // entities — an imperative $expose addNode/addConnection is NOT auto-reaped on the
  // next graph change (the power-user escape hatch stays alive). MapLibre reconciles
  // every marker because markers are purely prop-driven; a flow editor also accepts
  // imperative edits, so it tracks provenance. (Phase 41: nodes/connections now come
  // ONLY from the single `graph` model — the per-instance declarative-children
  // registries are gone; node TYPE templates + port schemas live in typeReg/portReg.)
  // Re-entrant suppression counter: while > 0 the editor/area event handlers skip
  // echoing back into $emit / $model (our own programmatic add/remove/translate/
  // zoom must not bounce out as if the user did it — the MapLibre PROGRAMMATIC
  // eventData guard, in counter form so batched/nested ops never race).
  // Raised (alongside `programmatic`) ONLY around the imperative $expose'd addConnection
  // verb's editor.addConnection call. `programmatic` still has to be raised there — it is
  // what stops an imperative add from writing back into the bound graph prop, which is the
  // documented escape-hatch contract (an imperatively added edge is NOT graph-managed and
  // is not reaped by reconcile). But a consumer calling addConnection() explicitly is NOT
  // an echo of our own reconcile, so a validation rejection on THAT path must still reach
  // them. This counter is how the connectioncreate pipe tells the two apart; it deliberately
  // does not gate connection-created / connection-removed, which stay fully suppressed.
  // Win 2: the last emitted selection id-set, joined to a stable string, so
  // @selection-change fires ONLY on an actual change (a repeated identical pick/unpick
  // set does not spam the consumer). `null` until the first emit (so the initial empty
  // selection does not emit on mount). COMPONENT-scope so it survives across area events.
  // T1.1 — EDGE SELECTION (D-08). The currently-selected CONNECTION id, or null. Lives
  // PURELY in component script (the selectedNodeIds echo-safety discipline) — NEVER
  // written into $model.graph, so the controlled-graph write-back assertions are
  // unaffected (Threat T-44-01-2: no spurious model write). COMPONENT-scope so it
  // survives across area events + so the Solid-hoisted teardown can clear it. The
  // `.is-selected` class is toggled imperatively on the engine-DOM __path; this id is the
  // source of truth the Delete branch reads. `selectedPathEl` caches the live <path>
  // element so a background-click clear (and re-select) can drop `.is-selected` without
  // re-walking the DOM. `edgeClickGuard` is a one-shot flag the area-background pointerup
  // branch checks so an edge click (which fires its own pointerup on the path AND lets the
  // area's background pointerup run) does not immediately clear the selection it just made
  // — reset on the next microtask, after the gesture settles.
  // T1.3 — UNDO / REDO (D-02 on-by-default, D-03 per-gesture graph-only scope, D-04
  // echo-guarded restore). A CAPPED snapshot stack over the BOUND GRAPH only — nodes
  // (incl x/y) + connections — and explicitly NOT the viewport (pan/zoom is excluded,
  // D-03). One entry is pushed per COMPLETED gesture: a drag = ONE entry (snapshot taken
  // on pointer-down, committed on the first translate — never per pointermove frame), a
  // connect / disconnect / delete = one each. A push is gated on `!programmatic` so a
  // restore-driven write (which runs INSIDE the programmatic guard) never re-enters the
  // history (D-04). Pushing clears the redo branch and drops the oldest entry beyond the
  // cap (Threat T-44-03-1: bounded memory). Snapshots are deep clones of the consumer's own
  // serializable graph JSON (Pattern 7; the `$clone` sigil — a deep, de-proxied copy
  // that strips the Vue/Svelte reactivity Proxy that a bare `structuredClone` THROWS
  // on) — no external input, so the restore (T-44-03-2 accept)
  // cannot loop (it rides the programmatic guard + the existing $watch(graph) reconcile).
  // Undo is ALWAYS on for v1; `:history=false` (the `history` prop) is the cheap escape
  // hatch that skips every push (the stacks stay empty → undo/redo are no-ops).
  // COMPONENT-scope so the stack survives across area events + the Solid-hoisted teardown.
  const HISTORY_CAP = 100;
  // Two-stack model (simpler + correct than a single cursor): `historyStack` holds
  // PRE-gesture snapshots (the states to UNDO back to, newest last); `redoStack` holds
  // snapshots an undo popped off (the states to REDO forward to, newest last). A new
  // gesture (pushHistory) snapshots the PRE-gesture graph onto historyStack and CLEARS
  // redoStack (a fresh edit discards the redo branch). undo() pops historyStack → pushes
  // the CURRENT (pre-undo) graph onto redoStack → restores the popped snapshot. redo()
  // pops redoStack → pushes the current graph back onto historyStack → restores it.

  // One-shot per-drag guard: a drag fires `nodetranslated` (→ flushDragWriteBack) on EVERY
  // pointermove frame, so a push-per-flush would record many entries for ONE gesture. We
  // snapshot the PRE-drag graph on `nodepicked` (pointer-DOWN, definitively before any
  // movement — capturing it on the first `nodetranslated` is too late: the engine has
  // already applied the initial delta + may have flushed a write-back, so $props.graph no
  // longer holds the start position), stash it in `pendingDragSnapshot`, and COMMIT it to
  // the history stack on the FIRST `nodetranslated` of the gesture (a pick WITHOUT a drag
  // must not create a history entry). `dragGestureActive` then holds until the drag-ending
  // `pointerup` resets it. D-03: a drag = ONE undo step.

  // One-shot per-NATIVE-EVENT guard for `contextmenu` (quick-260803-uwb, found by VR).
  // rete-area-plugin@2.1.5 attaches TWO `contextmenu` DOM listeners that both bubble from
  // the same native event and neither of which stops propagation:
  //   - NodeView / ConnectionView attach one on their OWN element and emit the SPECIFIC
  //     signal `{ event, context: <node|connection> }` (rete-area-plugin.esm.js:637, :782),
  //   - AreaPlugin attaches one on the CONTAINER and emits `{ event, context: 'root' }`
  //     (rete-area-plugin.esm.js:1519-1530).
  // So ONE right-click on a node fires the specific signal FIRST and the generic 'root' one
  // immediately after — which used to surface as TWO `@context-menu` emits whose second
  // carried `id: null` and CLOBBERED the node id. We remember the native event object of the
  // signal we already surfaced and ignore any later signal carrying the SAME event, keeping
  // the FIRST (most specific) one: one right-click = one emit. `preventDefault()` still runs
  // on every pass (idempotent, and the native menu must be suppressed either way).

  // T2.5 — RECONNECT coalescing (D-08 reconnectable edges, D-03 one-gesture-one-entry).
  // Dragging an existing edge endpoint to a new socket is a SINGLE user gesture, but the
  // shipped `Presets.classic.setup()` implements it as `editor.removeConnection(old)` then
  // `editor.addConnection(new)` — so the write-back pipe sees a `connectionremoved` followed
  // by a `connectioncreated`, which would push TWO history entries (Pitfall 2: two Ctrl+Z to
  // undo one drag). The fix is to COALESCE: the ConnectionPlugin emits `connectionpick` when
  // the user grabs a socket and `connectiondrop` when they release. While a reconnect is in
  // flight (`reconnectInFlight > 0`) we SUPPRESS the per-event history pushes that
  // writeBackConnectionRemoved / writeBackConnectionCreated normally do (the graph write-back
  // itself STILL runs — the controlled graph stays correct), capturing the PRE-gesture
  // snapshot ONCE on connectionpick (`reconnectPreSnapshot`). On `connectiondrop` we push that
  // single snapshot (whether the drop landed on a new socket → `created:true` = a real
  // reconnect, OR on an empty pane → `created:false` = the edge was removed with no re-add)
  // and clear the flag. A plain drag-to-connect from an UNCONNECTED output socket also fires
  // connectionpick/drop, but there is no remove in that gesture — the single `connectioncreated`
  // write-back's own pushHistory is suppressed and the one coalesced snapshot is pushed on drop
  // instead, so the per-gesture count stays exactly one either way. Counter form (not a bool)
  // so a re-pick mid-gesture can't desync. COMPONENT-scope (survives across area events).

  // Set true if a write-back (remove or add) actually ran during the in-flight window, so a
  // connectionpick→drop that changed NOTHING (e.g. clicking a socket then releasing on the
  // pane with no edge created/removed) does NOT push an empty history entry.

  // One-shot guard for the DEFERRED close (the drop fires BEFORE the trailing remove+add
  // writeBacks, so the window must close on a macrotask AFTER they settle — see the
  // connectiondrop branch). A re-pick before the deferred close runs cancels it.
  // ─── controlled-graph write-back (D4 — the central NEW capability) ─────────────
  // On every drag/connect/disconnect the canvas emits a FRESH top-level
  // `{ nodes, connections }` object via `$model.graph` — immutable React-Flow
  // applyNodeChanges style (Wave-0-proven 6/6; in-place deep mutation is SILENT on
  // React/Solid/Lit/Angular). Echo-guarded by the `programmatic` counter + the
  // no-op-diff property: the write-back value already matches engine truth (the node
  // is already at x/y; the edge already exists) so the consumer's re-bind →
  // $watch(graph) → reconcile is a no-op diff.
  //
  // DRAG COALESCING (Pitfall 2): `nodetranslated` fires on every pointermove during a
  // drag; emitting a fresh graph + full reconcile per frame is a rebuild storm. We
  // accumulate the latest position per node (pendingDragPositions) and flush ONE fresh
  // graph write per animation frame (dragFlushRaf), plus a final flush so the last
  // position always lands. requestAnimationFrame coalesces multiple moves in a frame
  // into a single $model.graph emit.
  const pendingDragPositions = useMemo(() => new Map(), []);
  // id → { x, y } (latest during a drag)
  // The current bound graph — NEVER mutated in place.
  const currentGraph = useCallback(() => graph || {
    nodes: [],
    connections: []
  }, [graph]);
  // T1.3 — deep-clone a graph snapshot. The graph is serializable JSON (nodes/connections of
  // primitives), so JSON round-trip is the robust path: it strips framework reactivity
  // wrappers — a Vue `reactive()` Proxy / Svelte `$state` proxy that a bare
  // `structuredClone` THROWS on ("could not be cloned"), the silent vue/svelte-only
  // failure that left the history stack empty. Phase 45 replaced the hand-rolled
  // JSON-first clone helper with the `$clone(x)` sigil at every call site below: it
  // lowers to `rozieDeepClone(x)` on Vue (Phase 45-07 — a recursive proxy-safe deep
  // clone in @rozie/runtime-vue that de-proxies nested INDEPENDENT reactive members,
  // not just the top level), `$state.snapshot(x)` on Svelte, and `structuredClone(x)`
  // on the other four — a deep, independent, de-proxied copy on all six (and
  // `$clone(null)` → `null` on all six, preserving the old `g == null` early-return
  // implicitly). The Rete graph is JSON-serializable, so `$clone` never throws here;
  // the former null-return fallbacks at the call sites are now dead but harmless.
  // T1.3 — the canvas's OWN last-written graph. Every write-back funnels through
  // `commitGraph`, which sets `$model.graph` AND records the written value here. undo/redo
  // use THIS (not the round-tripped `$props.graph`) as the "current" state to push onto the
  // opposite stack — `$props.graph` lags a drag write-back on React/Vue/Svelte (the
  // two-way re-bind is async / batched), so reading it at undo time captured an
  // INTERMEDIATE drag position. `lastWrittenGraph` is exact + synchronous. Seeded from the
  // bound graph in $onMount.
  // Funnel for every component-driven graph write: record the value, then emit it. A deep
  // clone is stored so a later consumer mutation of the live bound object can't corrupt the
  // recorded state. (Echo-guarding is the CALLER's responsibility — restoreGraph wraps this
  // in the programmatic guard.) `selfWriteInFlight` suppresses the resulting $watch(graph)
  // tick from clobbering `lastWrittenGraph` with the (possibly still-stale, async) bound
  // prop value — the value we just wrote IS the truth.
  function commitGraph(g: any) {
    const c = structuredClone(g);
    lastWrittenGraph.current = c != null ? c : g;
    selfWriteInFlight.current = true;
    setGraph(g);
  }

  // Capture the canvas's current graph state (its own last write, falling back to the bound
  // prop before the first write). Always a fresh deep clone.
  const snapshotCurrent = useCallback(() => {
    const src = lastWrittenGraph.current != null ? lastWrittenGraph.current : currentGraph();
    return structuredClone(src);
  }, [currentGraph]);
  // The BASE graph a write-back builds its fresh object from: the canvas's own last write if
  // present (immune to the async prop re-bind lag), else the bound prop. This keeps a rapid
  // gesture sequence (e.g. drag then immediately disconnect) consistent even before the
  // consumer's two-way re-bind has propagated the prior write back into `$props.graph`.
  function baseGraph() {
    return lastWrittenGraph.current != null ? lastWrittenGraph.current : currentGraph();
  }

  // Commit an ALREADY-CAPTURED snapshot onto the undo stack (caps + clears redo). Gated on
  // the `history` prop. Used by both the synchronous-commit path (connect/disconnect/delete)
  // and the drag gesture (pre-move snapshot taken on pointer-down, committed on first translate).
  const pushHistorySnapshot = useCallback((snap: any) => {
    if (props.history === false) return;
    if (!snap) return;
    historyStack.current.push(snap);
    if (historyStack.current.length > HISTORY_CAP) {
      historyStack.current = historyStack.current.slice(historyStack.current.length - HISTORY_CAP);
    }
    redoStack.current = [];
  }, [props.history]);
  // Snapshot the canvas's CURRENT graph state + commit it onto the undo stack (the connect /
  // disconnect / delete path — called BEFORE the write-back so the snapshot is the
  // pre-gesture state). Gated on `!programmatic` (echo-guard) + history. D-03: one per gesture.
  function pushHistory() {
    if (programmatic.current) return;
    if (props.history === false) return;
    pushHistorySnapshot(snapshotCurrent());
  }

  // T2.5 — close the reconnect coalesce window. Called on a DEFERRED macrotask after a
  // connectiondrop, so the trailing connectionremoved + connectioncreated writeBacks (which
  // the classic preset fires AFTER the drop) have all run with the window still open
  // (suppressing their per-event pushHistory, flagging reconnectDidWriteBack). Pushes the
  // SINGLE pre-gesture snapshot iff the gesture actually changed the graph, then resets the
  // per-gesture state. Idempotent + gated on the one-shot scheduled flag so a re-pick can
  // cancel a pending close.
  function closeReconnectGesture() {
    if (!reconnectCloseScheduled.current) return;
    reconnectCloseScheduled.current = false;
    if (reconnectInFlight.current > 0) reconnectInFlight.current = 0;
    if (!programmatic.current && props.history !== false && reconnectDidWriteBack.current && reconnectPreSnapshot.current) {
      pushHistorySnapshot(reconnectPreSnapshot.current);
    }
    reconnectPreSnapshot.current = null;
    reconnectDidWriteBack.current = false;
  }
  // Schedule the deferred close on a macrotask (setTimeout 0) — runs after the synchronous +
  // microtask writeBack signals settle. Falls back to a microtask where setTimeout is absent.
  const scheduleReconnectClose = useCallback(() => {
    if (reconnectCloseScheduled.current) return;
    reconnectCloseScheduled.current = true;
    if (typeof setTimeout === 'function') setTimeout(closeReconnectGesture, 0);else Promise.resolve().then(closeReconnectGesture);
  }, [closeReconnectGesture]);
  // T1.3 — restore a captured snapshot by writing a FRESH `{ nodes, connections }` via
  // `commitGraph` (→ `$model.graph`), wrapped in the `programmatic` guard so the consumer's
  // re-bind → $watch(graph) → reconcile applies it WITHOUT re-entering history (D-04 —
  // pushHistory / the write-back helpers all bail while `programmatic` is raised). Recorded
  // in `lastWrittenGraph` so a following undo/redo sees the restored state as "current".
  // Graph-ONLY (D-03): the viewport transform is untouched.
  function restoreGraph(snap: any) {
    if (!snap) return;
    // Cancel any in-flight drag write-back so a queued frame can't clobber the restore with
    // a stale position after the programmatic guard releases.
    pendingDragPositions.clear();
    if (dragFlushRaf.current) {
      if (typeof cancelAnimationFrame === 'function') {
        try {
          cancelAnimationFrame(dragFlushRaf.current);
        } catch (e: any) {}
      }
      dragFlushRaf.current = 0;
    }
    programmatic.current++;
    try {
      const fresh = {
        nodes: (snap.nodes || []).map((n: any) => ({
          ...n
        })),
        connections: (snap.connections || []).map((c: any) => ({
          ...c
        }))
      };
      commitGraph(fresh);
    } finally {
      programmatic.current--;
    }
  }

  // undo() — pop the newest PRE-gesture snapshot, push the CURRENT graph onto the redo
  // stack, and restore the snapshot. No-op when nothing to undo.
  const undo = useCallback(() => {
    if (historyStack.current.length === 0) return;
    const cur = snapshotCurrent();
    const snap = historyStack.current.pop();
    if (cur) redoStack.current.push(cur);
    restoreGraph(snap);
  }, [restoreGraph, snapshotCurrent]);
  // redo() — pop the newest redo snapshot, push the CURRENT graph back onto the undo
  // stack, and restore it. No-op when nothing to redo.
  const redo = useCallback(() => {
    if (redoStack.current.length === 0) return;
    const cur = snapshotCurrent();
    const snap = redoStack.current.pop();
    if (cur) historyStack.current.push(cur);
    restoreGraph(snap);
  }, [restoreGraph, snapshotCurrent]);
  function canUndo() {
    return historyStack.current.length > 0;
  }
  function canRedo() {
    return redoStack.current.length > 0;
  }

  // Flush the coalesced drag positions: one fresh graph object with every pending
  // node's x/y applied. Echo-guarded. Clears the pending map.
  function flushDragWriteBack() {
    dragFlushRaf.current = 0;
    if (programmatic.current) {
      pendingDragPositions.clear();
      return;
    }
    if (pendingDragPositions.size === 0) return;
    // Phase 84-02 (D-04) — the touched-node-id set MUST be built from pendingDragPositions'
    // OWN keys BEFORE pendingDragPositions.clear() below empties it. Building it after would
    // read an empty set and silently no-op the whole route invalidation — the single most
    // likely way this ships broken (84-02-PLAN.md Task 1).
    const touchedIds = new Set(pendingDragPositions.keys());
    const g = baseGraph();
    const nodes = (g.nodes || []).map((n: any) => {
      const p = n && n.id != null ? pendingDragPositions.get(n.id) : null;
      return p ? {
        ...n,
        x: p.x,
        y: p.y
      } : n;
    });
    // A connection whose source OR target was just dragged carries a route computed for its
    // OLD socket positions — drop it (D-04) so the edge falls back to the plain chord rather
    // than pointing at where the node used to be. A connection this gesture didn't touch
    // passes through by reference — withoutWaypoints returns the SAME object when no
    // `waypoints` field is present, so an untouched edge never allocates garbage here.
    const connections = (g.connections || []).map((c: any) => c && (touchedIds.has(c.source) || touchedIds.has(c.target)) ? withoutWaypoints(c) : c);
    pendingDragPositions.clear();
    commitGraph({
      ...g,
      nodes,
      connections
    });
  }

  // Schedule a coalesced drag write-back (rAF; falls back to a microtask where rAF is
  // unavailable — e.g. a non-DOM test env).
  const scheduleDragFlush = useCallback(() => {
    if (dragFlushRaf.current) return;
    if (typeof requestAnimationFrame === 'function') {
      dragFlushRaf.current = requestAnimationFrame(flushDragWriteBack);
    } else {
      dragFlushRaf.current = 1;
      Promise.resolve().then(flushDragWriteBack);
    }
  }, [flushDragWriteBack]);
  // Phase 74-03 (D-09) — resize write-back triad, copying flushDragWriteBack/
  // scheduleDragFlush's Map-accumulate → one commitGraph per rAF frame → clear-map shape
  // verbatim (renamed drag→resize). `x`/`y` on a pending entry are OPTIONAL — present only
  // for a west/north-anchored corner (Task 2's pointermove handler), omitted for `se` — so
  // an `se`-only resize never touches the node's position. Phase 84-02 (D-04) — the route
  // invalidation below is an identical parallel too: a resize moves sockets exactly as a
  // drag does, so it is an equally first-class invalidating gesture, not a secondary one.
  function flushResizeWriteBack() {
    resizeFlushRaf.current = 0;
    if (programmatic.current) {
      pendingResizeSizes.clear();
      return;
    }
    if (pendingResizeSizes.size === 0) return;
    // Same touched-set-before-clear ordering as flushDragWriteBack (D-04) — read the keys
    // before pendingResizeSizes.clear() below empties them.
    const touchedIds = new Set(pendingResizeSizes.keys());
    const g = baseGraph();
    const nodes = (g.nodes || []).map((n: any) => {
      const p = n && n.id != null ? pendingResizeSizes.get(n.id) : null;
      if (!p) return n;
      const next = {
        ...n,
        width: p.width,
        height: p.height
      };
      if (p.x != null) next.x = p.x;
      if (p.y != null) next.y = p.y;
      return next;
    });
    const connections = (g.connections || []).map((c: any) => c && (touchedIds.has(c.source) || touchedIds.has(c.target)) ? withoutWaypoints(c) : c);
    pendingResizeSizes.clear();
    commitGraph({
      ...g,
      nodes,
      connections
    });
  }
  const scheduleResizeFlush = useCallback(() => {
    if (resizeFlushRaf.current) return;
    if (typeof requestAnimationFrame === 'function') {
      resizeFlushRaf.current = requestAnimationFrame(flushResizeWriteBack);
    } else {
      resizeFlushRaf.current = 1;
      Promise.resolve().then(flushResizeWriteBack);
    }
  }, [flushResizeWriteBack]);
  // Phase 74-03 (D-16/D-17) — clamp a live resize delta to the type's declared
  // minWidth/minHeight/maxWidth/maxHeight, falling back to RESIZE_MIN_FALLBACK (40px)
  // when a bound isn't declared. Reads only its own arguments (plus the module-scope
  // clampInversionWarnedTypes one-time-warn dedup set, WR-02 — the only side effect).
  const clampResizeSize = useCallback((typeSpec: any, w: any, h: any) => {
    const minW = typeSpec && typeSpec.minWidth != null ? typeSpec.minWidth : RESIZE_MIN_FALLBACK;
    const minH = typeSpec && typeSpec.minHeight != null ? typeSpec.minHeight : RESIZE_MIN_FALLBACK;
    let maxW = typeSpec && typeSpec.maxWidth != null ? typeSpec.maxWidth : Infinity;
    let maxH = typeSpec && typeSpec.maxHeight != null ? typeSpec.maxHeight : Infinity;
    // WR-02: a misconfigured maxWidth/maxHeight below the effective minWidth/minHeight
    // (e.g. a typo'd `<NodeType resizable :min-width="200" :max-width="100">`) must
    // never silently win over the documented min floor — the min bound always wins, and
    // the misconfiguration is surfaced via a one-time-per-type console.warn rather than
    // silently clamping every resize below the declared minimum.
    const typeKey = typeSpec && typeSpec.type != null ? typeSpec.type : null;
    if (maxW < minW) {
      if (typeKey != null && !clampInversionWarnedTypes.has(`${typeKey}:width`)) {
        clampInversionWarnedTypes.add(`${typeKey}:width`);
        if (typeof console !== 'undefined' && console.warn) {
          console.warn(`[@rozie-ui/rete] NodeType "${typeKey}": maxWidth (${maxW}) is less than minWidth (${minW}); minWidth wins.`);
        }
      }
      maxW = minW;
    }
    if (maxH < minH) {
      if (typeKey != null && !clampInversionWarnedTypes.has(`${typeKey}:height`)) {
        clampInversionWarnedTypes.add(`${typeKey}:height`);
        if (typeof console !== 'undefined' && console.warn) {
          console.warn(`[@rozie-ui/rete] NodeType "${typeKey}": maxHeight (${maxH}) is less than minHeight (${minH}); minHeight wins.`);
        }
      }
      maxH = minH;
    }
    return {
      width: Math.min(maxW, Math.max(minW, w)),
      height: Math.min(maxH, Math.max(minH, h))
    };
  }, []);
  // Phase 74-03 (D-08) — double-click-a-handle reset: clear a node's explicit
  // width/height back to undefined (auto-size), through the SAME pushHistory/baseGraph/
  // commitGraph path as every other write-back (one history entry, gated !readonly, D-10)
  // — never a special-cased direct $model.graph write.
  const resetNodeSize = useCallback((id: any) => {
    if (programmatic.current) return;
    if (!props.selectable || props.readonly) return;
    pushHistory();
    const g = baseGraph();
    const nodes = (g.nodes || []).map((n: any) => n && n.id === id ? {
      ...n,
      width: undefined,
      height: undefined
    } : n);
    // Phase 84 (CR-01, D-04 parity): resetting a node's size moves its sockets exactly like
    // a drag/resize does — drop the route of every connection this node is an endpoint of,
    // same as flushDragWriteBack/flushResizeWriteBack. Without this, a route computed for
    // the node's PRE-reset box survives its reset to auto-size, stitching stale intermediate
    // points onto the new live socket coordinates.
    const connections = (g.connections || []).map((c: any) => c && (c.source === id || c.target === id) ? withoutWaypoints(c) : c);
    commitGraph({
      ...g,
      nodes,
      connections
    });
  }, [baseGraph, commitGraph, props.readonly, props.selectable, pushHistory]);
  // CONNECT — append a fresh connection into a fresh graph object. Echo-guarded.
  const writeBackConnectionCreated = useCallback((c: any) => {
    if (programmatic.current) return;
    // T1.3 — one history entry per CONNECT gesture (BEFORE the write so the snapshot is the
    // pre-connect state — snapshotCurrent reads lastWrittenGraph, still the pre-connect value).
    // T2.5 — SUPPRESS while a reconnect is in flight: the paired remove+add of a reconnect
    // (and a plain new-connection drag, which also rides connectionpick/drop) push ONE
    // coalesced snapshot on connectiondrop instead (D-03 one-gesture-one-entry).
    if (reconnectInFlight.current) reconnectDidWriteBack.current = true;else pushHistory();
    const g = baseGraph();
    const conn = {
      id: c.id,
      source: c.source,
      sourceOutput: c.sourceOutput,
      target: c.target,
      targetInput: c.targetInput
    };
    commitGraph({
      ...g,
      connections: [...(g.connections || []), conn]
    });
  }, [baseGraph, commitGraph, pushHistory]);
  // DISCONNECT — filter the id out into a fresh graph object. Echo-guarded.
  const writeBackConnectionRemoved = useCallback((id: any) => {
    if (programmatic.current) return;
    // T1.3 — one history entry per DISCONNECT / edge-delete gesture (BEFORE the write).
    // T2.5 — SUPPRESS while a reconnect is in flight: the remove half of a reconnect is
    // coalesced with its paired add into ONE snapshot pushed on connectiondrop (D-03).
    if (reconnectInFlight.current) reconnectDidWriteBack.current = true;else pushHistory();
    const g = baseGraph();
    commitGraph({
      ...g,
      connections: (g.connections || []).filter((e: any) => e && e.id !== id)
    });
  }, [baseGraph, commitGraph, pushHistory]);
  // T1.1 — EDGE SELECTION helpers (D-08). Selection state is kept PURELY in script
  // (selectedConnId / selectedPathEl) and surfaced to the consumer via @edge-click /
  // @edge-selected — never written into $model.graph (echo-safe like selectedNodeIds).
  //
  // `clearEdgeSelection` drops `.is-selected` from the live <path> (if still attached) and
  // nulls the selection. `selectEdge` is invoked from the per-edge pointerup listener: it
  // clears any prior selection, marks THIS path `.is-selected`, records the id + element,
  // raises the one-shot `edgeClickGuard` (so the area's own background-pointerup branch
  // does not immediately clear what this click just selected — the same pointerup gesture
  // fires on the path AND lets the area pipe run), and emits BOTH @edge-click and
  // @edge-selected ({ id }). The guard self-resets on the next microtask once the gesture
  // has settled.
  const clearEdgeSelection = useCallback(() => {
    if (selectedPathEl.current && selectedPathEl.current.classList) {
      try {
        selectedPathEl.current.classList.remove('is-selected');
      } catch (e: any) {}
    }
    selectedConnId.current = null;
    selectedPathEl.current = null;
  }, []);
  const selectEdge = useCallback((id: any, pathEl: any) => {
    if (id == null) return;
    clearEdgeSelection();
    selectedConnId.current = id;
    selectedPathEl.current = pathEl;
    if (pathEl && pathEl.classList) {
      try {
        pathEl.classList.add('is-selected');
      } catch (e: any) {}
    }
    edgeClickGuard.current = true;
    Promise.resolve().then(() => {
      edgeClickGuard.current = false;
    });
    _onEdgeClickRef.current && _onEdgeClickRef.current({
      id
    });
    _onEdgeSelectedRef.current && _onEdgeSelectedRef.current({
      id
    });
  }, [clearEdgeSelection]);
  // CASCADING DELETE (the PUBLIC controlled-graph node delete — Win 1). Distinct from
  // the engine-only `removeNode` $expose verb: `removeNode` operates directly on the
  // editor and is NOT written back to the model (the provenance-tracked imperative
  // escape hatch); `deleteNode` is the BLESSED controlled-graph delete — it filters the
  // node AND every incident connection out of FRESH arrays and writes ONE fresh
  // top-level `{ ...g, nodes, connections }` object via `$model.graph` (the Phase-41
  // write-back contract — in-place mutation is silently dropped on React/Solid/Lit/
  // Angular). The wrapper's own `$watch(graph)` reconcile then reaps the live engine
  // node + edges — we do NOT call editor.removeNode here (a double-remove would race the
  // reconcile into Rete's "cannot find node"; the controlled-model filter is the single
  // removal path). NOT echo-guarded with `programmatic` — this is a CONSUMER-driven write
  // that SHOULD update the bound model (mirrors the demo's per-node ✕ filter). Returns
  // true if a node was removed. The id-coerce-to-String mirrors the demo's onRemoveClick.
  const deleteNode = useCallback((id: any) => {
    if (id == null) return false;
    const g = baseGraph();
    const sid = String(id);
    const nodes = (g.nodes || []).filter((n: any) => n && String(n.id) !== sid);
    if (nodes.length === (g.nodes || []).length) return false;
    const connections = (g.connections || []).filter((c: any) => c && String(c.source) !== sid && String(c.target) !== sid);
    // T1.3 — one history entry per DELETE gesture (node + its incident edges = ONE undo).
    pushHistory();
    commitGraph({
      ...g,
      nodes,
      connections
    });
    return true;
  }, [baseGraph, commitGraph, pushHistory]);
  // T2.8 — a fresh unique node id for a duplicated node. Derived from the source id + an
  // incrementing suffix, skipping any id already present in the live graph so a repeated
  // duplicate never collides (Threat T-44-06-2: a NEW unique id, never a forged/colliding
  // one). String ids only (mirrors the graph contract).
  function freshNodeId(baseId: any, existing: any) {
    const taken = new Set((existing || []).map((n: any) => n && n.id != null ? String(n.id) : ''));
    const root = baseId != null ? String(baseId) : 'node';
    let i = 1;
    let candidate = root + '-copy';
    while (taken.has(candidate)) {
      i++;
      candidate = root + '-copy-' + i;
    }
    return candidate;
  }

  // T2.8 — the PURE duplicate kernel: given a graph object `g` and a node id, return a FRESH
  // `{ graph: { ...g, nodes:[...g.nodes, clone] }, newId }` (the controlled-graph write-back
  // contract — never an in-place push), or null if the source isn't found. The clone carries a
  // NEW unique id and a small offset; its `data` is deep-cloned ($clone strips any reactivity
  // proxy) so the copy is independent of the source. Connections are NOT cloned (a duplicate is
  // an isolated node — the React-Flow default).
  //
  // This helper performs NO history push and NO commit — history/commit are the CALLER's, so a
  // single-node gesture and a batch gesture each own their own coalescing (quick-260803-qwh:
  // origin is encoded by CALL SITE, never by a mutable "suppress history" flag — a sync-set
  // flag read on a later frame is a known-dead pattern here).
  function duplicateInto(g: any, id: any) {
    if (g == null || id == null) return null;
    const sid = String(id);
    const src = (g.nodes || []).find((n: any) => n && String(n.id) === sid);
    if (!src) return null;
    const newId = freshNodeId(src.id, g.nodes);
    // Phase 45-07 (WR-02/WR-06): `$clone` is now a recursive proxy-safe deep clone
    // on every target (Vue's lowering de-proxies nested reactive members via the
    // `rozieDeepClone` runtime helper). The historical `$clone({ d: src.data }).d`
    // object-literal wrapper — which never actually dodged the old single-toRaw
    // throw on a live nested proxy — is no longer needed; clone `src.data` directly.
    const clonedData = src.data != null ? structuredClone(src.data) : undefined;
    const clone = {
      ...src,
      id: newId,
      x: (typeof src.x === 'number' ? src.x : 0) + 28,
      y: (typeof src.y === 'number' ? src.y : 0) + 28,
      data: clonedData
    };
    return {
      graph: {
        ...g,
        nodes: [...(g.nodes || []), clone]
      },
      newId
    };
  }

  // T2.8 — DUPLICATE the given node (the public verb + the NodeToolbar's Duplicate button).
  // One history entry per duplicate gesture (pushHistory, gated on !programmatic + history).
  // Returns the new id, or null if the source isn't found. NOT echo-guarded — a duplicate
  // SHOULD update the model.
  const duplicateNode = useCallback((id: any) => {
    if (id == null) return null;
    const r = duplicateInto(baseGraph(), id);
    if (!r) return null;
    pushHistory();
    commitGraph(r.graph);
    return r.newId;
  }, [baseGraph, commitGraph, duplicateInto, pushHistory]);
  // DUPLICATE a SET of nodes as ONE gesture (the Ctrl/Cmd+D path — script-internal, NOT an
  // exposed verb). Folds every id through a ROLLING `g` so `freshNodeId` sees the clones minted
  // earlier in the same batch and cannot collide within it, then pushes the SINGLE pre-gesture
  // snapshot + commits ONCE — the component's "one gesture = one undo step" contract (D-03),
  // using the same snapshotCurrent/pushHistorySnapshot primitive the reconnect gesture
  // coalesces with. Returns the new ids ([] when nothing was duplicated — no history, no write).
  const duplicateNodes = useCallback((ids: any) => {
    if (!ids || ids.length === 0) return [];
    const snap = snapshotCurrent();
    let g = baseGraph();
    const newIds = [];
    for (const id of ids as any) {
      const r = duplicateInto(g, id);
      if (!r) continue;
      g = r.graph;
      newIds.push(r.newId);
    }
    if (newIds.length === 0) return [];
    if (!programmatic.current) pushHistorySnapshot(snap);
    commitGraph(g);
    return newIds;
  }, [baseGraph, commitGraph, duplicateInto, pushHistorySnapshot, snapshotCurrent]);
  // Collect the currently-SELECTED node ids from the live selector (Win 1 + Win 2). The
  // AreaExtensions.selector() `entities` Map holds the picked entities ({ label, id });
  // for selectable nodes each entity's `id` is the node id. Empty when nothing is picked
  // or selection is disabled. Read-only — no $data / engine write.
  const selectedNodeIds = useCallback(() => {
    if (!selector.current || !selector.current.entities) return [];
    const ids = [];
    for (const e of selector.current.entities.values() as any) {
      if (e && e.id != null) ids.push(e.id);
    }
    return ids;
  }, []);
  // Win 2: surface selection changes to the consumer via @selection-change ({ ids }).
  // Computes the current selected-id set, dedupes against the last-emitted set (joined
  // string), and emits only on an ACTUAL change. Echo-guarded by `programmatic` so a
  // PROGRAMMATIC unselect (clear/deleteNode may unpick) does not surface as a user
  // selection. Selection is kept PURELY in the emit — never written into the graph model
  // — so the controlled-graph echo-safety (the drag write-back assertions) is unaffected.
  // Sorted before joining so the dedup key is order-independent (the selector Map order
  // is not guaranteed stable across pick/unpick).
  function maybeEmitSelectionChange() {
    if (programmatic.current) return;
    const ids = selectedNodeIds();
    const key = [...ids].map((x: any) => String(x)).sort().join(' ');
    if (key === lastSelectionIds.current) return;
    lastSelectionIds.current = key;
    _onSelectionChangeRef.current && _onSelectionChangeRef.current({
      ids
    });
    // the selected set changed → repaint the minimap (selected nodes are highlighted).
    if (scheduleMinimapRedraw.current) scheduleMinimapRedraw.current();
    // T2.8 — the selection changed → re-track the NodeToolbar (it follows the single
    // selected node; hides on multi-select / empty selection). No-op when :node-toolbar off.
    if (syncToolbarSelection.current) syncToolbarSelection.current();
    // Phase 74-03 — the selected set changed → re-track the NodeResizer handles (follows
    // the single selected+resizable node; hides on multi-select / empty / non-resizable).
    if (syncResizerSelection.current) syncResizerSelection.current();
  }

  // Schedule the selection recompute AFTER the engine's own async selection update has
  // settled. AreaExtensions.selectableNodes does its pick / unselectAll via AWAITED
  // area.update() calls, so a bare microtask can run before `selector.entities` reflects
  // the new state. A microtask AND an rAF together guarantee we recompute once the engine
  // chain has flushed (the dedup collapses the pair to at most one emit). Falls back to a
  // double microtask where rAF is unavailable (non-DOM test env).
  const scheduleSelectionEmit = useCallback(() => {
    Promise.resolve().then(maybeEmitSelectionChange);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(maybeEmitSelectionChange);
    } else {
      Promise.resolve().then(() => Promise.resolve().then(maybeEmitSelectionChange));
    }
  }, [maybeEmitSelectionChange]);
  // The reconcilers are built INSIDE $onMount and bridged here so the top-level
  // $watch can call them — but NOT because of `$portals` or `$emit` (quick
  // 260829-gbs: reclassified, correct-by-design; see class-a-sigil-scoping.md).
  // `reconcileNodes` -> `reconcileNodesPass` -> `renderNode` -> `flowToken`, and
  // `flowToken` reads `container`, where `const container = $refs.canvasEl` is
  // the very first statement of the SAME $onMount body (ROZ123: `$refs` is only
  // safe inside `$onMount`). `reconcileConnections` reaches the same root through
  // `renderConnection`. The `$portals`/`$emit` capture inside this closure graph
  // is incidental — hoisting the reconcilers would mean hoisting the ~2000-line
  // mount-local helper graph rooted in that `$refs` read, which ROZ123 forbids.
  // This bridge is a correct-by-design $refs-lifetime bridge, not a `$portals`
  // workaround; unlike the five sites unwound elsewhere in quick 260829-gbs, this
  // one stays. (Promoting `container` to a module-scope `let` assigned at mount —
  // as MapLibre does with `instance` and chartjs does with `canvasEl` — would make
  // the whole block hoistable; that is a deliberate deferral, not an oversight.)
  // Re-entrancy guard for reconcileNodes. The declarative-children path can fire the
  // node reconcile RE-ENTRANTLY on async-context targets (Lit): a <FlowNode>'s
  // $onMount register starts reconcile #1, and its late-context $onUpdate registration
  // (REQ-30) — or the registry $watch the register triggers — starts reconcile #2 while
  // #1's awaits (editor.addNode / area.translate / area.update) are still pending. Two
  // overlapping reconciles racing the same engine throw Rete's "cannot find node" (one
  // updates/translates a node-view the other just rebuilt), which aborts the whole graph
  // build (only the config-array `cfg` node survives on Lit). This flag serializes them:
  // a reconcile requested while one is running sets a "run again" bit and returns; the
  // in-flight reconcile re-runs once it finishes, so every registry mutation is folded
  // into a fresh non-overlapping pass. The config-array-only path never re-enters (props
  // change once per tick), so this is byte-transparent to its behavior.
  // ── pure helpers (no sigils → safe at top level) ──
  const serializeConn = useCallback((c: any) => ({
    id: c.id,
    source: c.source,
    sourceOutput: c.sourceOutput,
    target: c.target,
    targetInput: c.targetInput
  }), []);
  // Resolve a node TYPE's port schema from the flat per-TYPE portReg — the entries
  // whose key starts `type + '::'`. Returns { inputs:[{key,label,multiple,portType}],
  // outputs:[…] }. Pure (no $data write) so buildNode / buildSocketRow can call it on
  // every run regardless of the order the <NodeType> vs its <Port> children registered.
  const portSchemaForType = useCallback((type: any, portReg: any) => {
    const inputs = [];
    const outputs = [];
    if (type == null || !portReg) return {
      inputs,
      outputs
    };
    const prefix = type + '::';
    for (const k in portReg) {
      if (k.indexOf(prefix) !== 0) continue;
      const p = portReg[k];
      if (!p || p.key == null) continue;
      const entry = {
        key: p.key,
        label: p.label,
        multiple: p.multiple,
        portType: p.portType
      };
      if (p.side === 'input') inputs.push(entry);else outputs.push(entry);
    }
    return {
      inputs,
      outputs
    };
  }, [portReg]);
  // Build a live Rete node from a graph-node spec ({ id, type, x, y, data }). The
  // consumer's `id` is assigned onto the node so positions, portal keys, and
  // connection source/target ids all align with the author's identifiers (Rete would
  // otherwise auto-generate ids). Sockets come from the node's TYPE port schema
  // (portReg keyed `type::side::key`) — a type's ports declared ONCE apply to every
  // instance (render-by-type). The single shared SOCKET still gates compatibility by
  // identity; the per-port `portType` drives typed VALIDATION, not socket identity.
  const buildNode = useCallback((spec: any, portReg: any) => {
    const label = spec.data && spec.data.label != null ? String(spec.data.label) : '';
    const node = new ClassicPreset.Node(label);
    node.id = spec.id;
    const {
      inputs,
      outputs
    } = portSchemaForType(spec.type, portReg);
    for (const inp of inputs as any) {
      if (!inp || inp.key == null) continue;
      node.addInput(inp.key, new ClassicPreset.Input(SOCKET, inp.label, inp.multiple === true));
    }
    for (const out of outputs as any) {
      if (!out || out.key == null) continue;
      node.addOutput(out.key, new ClassicPreset.Output(SOCKET, out.label, out.multiple !== false));
    }
    return node;
  }, [portReg, portSchemaForType]);
  // NOTE: portTypeOf (the validation-pipe port-type resolver) is DEFINED INSIDE
  // $onMount (next to the editor.addPipe that uses it), NOT here at top level. It reads
  // $data.portReg, and a top-level definition lowers on React to a `useCallback` whose
  // captured `portReg` is FROZEN at the snapshot when the validation pipe (set up once in
  // the mount effect) was created — i.e. the INITIAL empty {} before any <Port> registered.
  // A stale-empty portReg makes portTypeOf return null for every port, so the typed-socket
  // validation `srcType != null && tgtType != null && srcType !== tgtType` check is SKIPPED
  // and a cross-type connection is WRONGLY ALLOWED (the React-only "reject didn't fire" bug
  // the advanced VR cell surfaced). Defined inside $onMount, the emitter lowers its
  // $data.portReg read to the live `_portRegRef.current` (the same ref the reconcilers use),
  // so validation always sees the current schema. The 5 non-React targets read live signals
  // so they were correct either way; this is the React stale-closure fix (the MapLibre/PDF
  // $watch-reroute lesson, here as a mount-scoped definition). ZERO emitter change.
  // ─── per-TYPE registry (Phase 41 controlled-graph — the per-TYPE shift of the
  // Phase 37 per-instance $provide/$inject dogfood) ────────────────────────────────
  // The 'rete:canvas' registry API CONSUMED BY <NodeType>/<Port> (41-03). CRITICAL
  // reactive-write discipline (Pitfall 1): every mutation WHOLE-OBJECT-REPLACES the
  // registry so the watched $data.typeReg/$data.portReg reference changes exactly once
  // per call — a bare in-place $data.typeReg[type] = spec is silent on React/Solid/
  // Angular/Lit. THE CROSS-PLAN CONTRACT (41-03 calls EXACTLY these verbs):
  //   registerType(type, spec)                            → type-template registry (<NodeType>)
  //   unregisterType(type)                                → drop a type on <NodeType> unmount
  //   addTypePort(type, side, key, portType, label, multiple) → per-TYPE port schema (<Port>)
  //   bodyHostFor(nodeId)                                 → the engine `body` host div
  //                                                          (render-by-type callback target)
  // ─── imperative handle (Phase 21 $expose) ────────────────────────────────────
  // Collision discipline (ROZ121/ROZ524/Lit-lifecycle):
  //   - NO `setZoom` — `zoom` is a model prop, so React auto-generates a `setZoom`
  //     state setter (the MapLibre setCenter/setZoom lesson); the verb is `zoomTo`.
  //   - NONE equals a Lit reserved lifecycle name (update/render/firstUpdated/
  //     updated/willUpdate/requestUpdate) — note `clear` and `getNodes` are safe.
  //   - NONE equals an emitted event name (node-moved/node-picked/connection-*
  //     /translated/context-menu/node-action) or a prop name.
  // addNode/addConnection/removeNode/removeConnection operate on the engine
  // directly and are NOT reaped by props reconcile (provenance-tracked).
  function getEditor() {
    return editor.current;
  }
  function getArea() {
    return area.current;
  }
  async function addNode(spec: any) {
    if (!editor.current || !spec || spec.id == null) return null;
    const node = buildNode(spec, portReg);
    nodeInstances.set(spec.id, node);
    nodeMeta.set(spec.id, spec);
    programmatic.current++;
    try {
      await editor.current.addNode(node);
      await area.current.translate(spec.id, {
        x: spec.x || 0,
        y: spec.y || 0
      });
    } finally {
      programmatic.current--;
    }
    return spec.id;
  }
  async function removeNode(id: any) {
    if (!editor.current || id == null || !nodeInstances.has(id)) return false;
    programmatic.current++;
    try {
      for (const c of editor.current.getConnections() as any) {
        if (c.source === id || c.target === id) await editor.current.removeConnection(c.id);
      }
      await editor.current.removeNode(id);
    } finally {
      programmatic.current--;
    }
    nodeInstances.delete(id);
    nodeMeta.delete(id);
    return true;
  }
  async function addConnection(spec: any) {
    if (!editor.current || !spec || spec.source == null || spec.target == null) return null;
    const srcOut = spec.sourceOutput != null ? spec.sourceOutput : 'out';
    const tgtIn = spec.targetInput != null ? spec.targetInput : 'in';
    const sourceNode = nodeInstances.get(spec.source);
    const targetNode = nodeInstances.get(spec.target);
    if (!sourceNode || !targetNode) return null;
    if (!sourceNode.outputs || !sourceNode.outputs[srcOut]) {
      warnConn(`addConnection: source node "${spec.source}" has no output "${srcOut}".`);
      return null;
    }
    if (!targetNode.inputs || !targetNode.inputs[tgtIn]) {
      warnConn(`addConnection: target node "${spec.target}" has no input "${tgtIn}".`);
      return null;
    }
    const conn = new ClassicPreset.Connection(sourceNode, srcOut, targetNode, tgtIn);
    if (spec.id != null) conn.id = spec.id;
    let added = false;
    // BOTH counters: `programmatic` suppresses the write-back (an imperative edge is not
    // graph-managed), `imperativeAdd` re-opens the connection-rejected emit for this path
    // alone — see the connectioncreate pipe. Decremented in the same finally so a throw
    // cannot strand either one.
    programmatic.current++;
    imperativeAdd.current++;
    try {
      added = await editor.current.addConnection(conn);
    } finally {
      programmatic.current--;
      imperativeAdd.current--;
    }
    if (added === false) {
      warnConn(`addConnection: connection from "${spec.source}"."${srcOut}" to "${spec.target}"."${tgtIn}" was rejected by connection validation.`);
      return null;
    }
    connInstances.set(conn.id, conn);
    return conn.id;
  }
  async function removeConnection(id: any) {
    if (!editor.current || id == null) return false;
    programmatic.current++;
    try {
      await editor.current.removeConnection(id);
    } finally {
      programmatic.current--;
    }
    connInstances.delete(id);
    return true;
  }
  async function clear() {
    if (!editor.current) return;
    programmatic.current++;
    try {
      await editor.current.clear();
    } finally {
      programmatic.current--;
    }
    nodeInstances.clear();
    nodeMeta.clear();
    connInstances.clear();
    connMeta.clear();
    // quick 260827-mtu — a wiped graph must not carry a stale warn memo that silences
    // a re-added edge with the same id.
    warnedConnIds.clear();
    pendingConnWarns.clear();
    lastPropNodeIds.current = [];
    lastPropConnIds.current = [];
  }
  async function zoomToFit() {
    if (!area.current || !editor.current) return;
    programmatic.current++;
    try {
      await AreaExtensions.zoomAt(area.current, editor.current.getNodes());
    } finally {
      programmatic.current--;
    }
    const k = area.current.area.transform.k;
    if (k !== zoom) setZoom(k);
  }
  async function zoomTo(k: any) {
    if (!area.current || typeof k !== 'number') return;
    programmatic.current++;
    try {
      await area.current.area.zoom(k);
    } finally {
      programmatic.current--;
    }
    if (k !== zoom) setZoom(k);
  }

  // ─── viewport API (Phase 42 — the T11 gap + what the pannable minimap needs) ─────
  // Both write the AreaPlugin transform via the CONFIRMED Rete v2 area API: with the
  // origin omitted `area.area.zoom(k)` leaves x/y unchanged (transform.x += 0·d), and
  // `area.area.translate(x, y)` sets the pan ABSOLUTELY (verified against rete-area-
  // plugin@2.1.5). Echo-guarded with `programmatic` so the transform write doesn't loop
  // back through the zoomed/nodetranslated write-back (the `translated` emit stays
  // UNCONDITIONAL, so @translated still surfaces a programmatic recenter — a real
  // viewport change the consumer asked for). After, echo `$model.zoom` (mirrors zoomTo).
  // Collision discipline: setCenter/setViewport are NOT Lit lifecycle names, NOT emit
  // names, NOT prop names, NOT React model-setters (`graph`/`zoom` → setGraph/setZoom),
  // and NOT inherited DOM methods (the Embla scrollTo lesson) — clean on all 6.
  //
  // setViewport({ x, y, k }) — set the raw transform (any field omitted keeps its
  // current value).
  async function setViewport(vp: any) {
    if (!area.current || !vp || typeof vp !== 'object') return;
    const tf = area.current.area.transform;
    const k = typeof vp.k === 'number' ? vp.k : tf.k;
    const x = typeof vp.x === 'number' ? vp.x : tf.x;
    const y = typeof vp.y === 'number' ? vp.y : tf.y;
    programmatic.current++;
    try {
      if (k !== area.current.area.transform.k) await area.current.area.zoom(k);
      await area.current.area.translate(x, y);
    } finally {
      programmatic.current--;
    }
    if (k !== zoom) setZoom(k);
  }

  // setCenter(x, y, opts?) — center the viewport on graph-coords (x, y), optionally
  // setting zoom (`opts.zoom`). The transform that puts graph point (x,y) at the canvas
  // center is tx = W/2 − x·k, ty = H/2 − y·k (screen = graph·k + transform). W/H are the
  // engine container's pixel dims (area.container — public on AreaPlugin, no $refs read).
  async function setCenter(x: any, y: any, opts: any) {
    if (!area.current || typeof x !== 'number' || typeof y !== 'number') return;
    const k = opts && typeof opts.zoom === 'number' ? opts.zoom : area.current.area.transform.k;
    const el = area.current.container;
    const cw = el && el.clientWidth ? el.clientWidth : 0;
    const ch = el && el.clientHeight ? el.clientHeight : 0;
    const tx = cw / 2 - x * k;
    const ty = ch / 2 - y * k;
    programmatic.current++;
    try {
      if (k !== area.current.area.transform.k) await area.current.area.zoom(k);
      await area.current.area.translate(tx, ty);
    } finally {
      programmatic.current--;
    }
    if (k !== zoom) setZoom(k);
  }

  // ─── built-in Controls overlay handlers (Win 4) ──────────────────────────────
  // Wired to the in-template zoom in / out / fit buttons (gated r-if="$props.controls").
  // They REUSE the zoomTo / zoomToFit verbs (one implementation — no logic duplication),
  // clamping the step to [minZoom, maxZoom] so a button never exceeds the restrictor
  // bounds. Zoom/fit are view-only, so they stay enabled even when readonly (they do not
  // edit the graph). A no-op before the area mounts.
  const ZOOM_STEP = 1.2;
  function clampZoom(k: any) {
    let lo = typeof props.minZoom === 'number' && props.minZoom > 0 ? props.minZoom : 0.01;
    let hi = typeof props.maxZoom === 'number' && props.maxZoom > 0 ? props.maxZoom : 100;
    if (k < lo) return lo;
    if (k > hi) return hi;
    return k;
  }
  const controlZoomIn = useCallback(() => {
    if (!area.current) return;
    zoomTo(clampZoom(area.current.area.transform.k * ZOOM_STEP));
  }, [clampZoom, zoomTo]);
  const controlZoomOut = useCallback(() => {
    if (!area.current) return;
    zoomTo(clampZoom(area.current.area.transform.k / ZOOM_STEP));
  }, [clampZoom, zoomTo]);
  const controlFit = useCallback(() => {
    zoomToFit();
  }, [zoomToFit]);
  // T2.4 — the gated 4th Controls button toggles the two-way mode (pan ↔ select). Writes
  // $model.mode (model:true); the consumer's r-model:mode (or the internal demo state) updates.
  const toggleMode = useCallback(() => {
    setMode(prev => prev === 'select' ? 'pan' : 'select');
  }, [setMode]);
  function getNodes() {
    if (!area.current) return [];
    const out = [];
    for (const [id, node] of nodeInstances as any) {
      const view = area.current.nodeViews.get(id);
      out.push({
        id,
        label: node.label,
        x: view ? view.position.x : 0,
        y: view ? view.position.y : 0
      });
    }
    return out;
  }
  function getConnections() {
    return editor.current ? editor.current.getConnections().map(serializeConn) : [];
  }
  function getTransform() {
    return area.current ? {
      x: area.current.area.transform.x,
      y: area.current.area.transform.y,
      k: area.current.area.transform.k
    } : null;
  }

  // screenToFlowPosition(clientX, clientY) → { x, y } in GRAPH coords (Phase 43 — the
  // palette-drop / no-code-builder primitive, the React-Flow `screenToFlowPosition`
  // parity). The INVERSE of the area transform: a graph point projects to the screen as
  // `screen = containerOrigin + transform.{x,y} + graph·k`, so
  // `graph = (client − containerOrigin − transform) / k`. `area.container` is public on
  // the AreaPlugin (no $refs read). Returns null before the area mounts. The component
  // owns ONLY this projection — the consumer owns the drag/drop (a palette item's
  // `draggable` + the canvas `@dragover.prevent`/`@drop`) and writes the new node into the
  // bound `graph` at the returned coords, exactly like React Flow (which does not own the
  // palette either).
  function screenToFlowPosition(clientX: any, clientY: any) {
    if (!area.current || typeof clientX !== 'number' || typeof clientY !== 'number') return null;
    const el = area.current.container;
    const rect = el && typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
    if (!rect) return null;
    const t = area.current.area.transform;
    const k = t.k || 1;
    return {
      x: (clientX - rect.left - t.x) / k,
      y: (clientY - rect.top - t.y) / k
    };
  }

  // 260826-h7k — arrangePort(data): the LOCAL preset's port() callback, reporting each
  // socket's REAL measured geometry to elk instead of the plugin's built-in classic preset —
  // whose port offsets match rete's own DEFAULT node view, not ours, and are unfixable via
  // preset options once elk hard-pins portConstraints: FIXED_POS on every node (the root
  // cause of the fixed per-hop y staircase this fix removes). Component-scope (closes over
  // `area` + `socketReg`), so it stays in the .rozie exactly like screenToFlowPosition — NOT
  // extracted to src/internal/ (arrangeGeometry.ts holds only the pure math).
  //
  // The socket rect is measured via getBoundingClientRect() deltas against the node element,
  // divided by the canvas zoom `k`: the area is CSS-transform scaled, so both rects come back
  // in SCREEN space, and offsetTop/offsetLeft do NOT work here because a socket's
  // offsetParent is not its owning node element. A null `measured` (either element missing,
  // or the socket rect not yet laid out — the same unmeasured-first-paint class
  // MINIMAP_DEFAULT_NODE_W/H at :549-550 already covers, notably Lit's async first paint)
  // falls through to arrangePortRect's symmetric centred fallback.
  function arrangePort(data: any) {
    const nodeView = area.current && area.current.nodeViews ? area.current.nodeViews.get(data.nodeId) : null;
    const nodeEl = nodeView && nodeView.element ? nodeView.element : null;
    const socketEl = socketReg.get(data.nodeId + '::' + data.side + '::' + data.key);
    const t = area.current && area.current.area ? area.current.area.transform : null;
    const k = t && t.k ? t.k : 1;
    let measured: any = null;
    if (nodeEl && typeof nodeEl.getBoundingClientRect === 'function' && socketEl && typeof socketEl.getBoundingClientRect === 'function') {
      const nr = nodeEl.getBoundingClientRect();
      const sr = socketEl.getBoundingClientRect();
      if (sr.width > 0 && sr.height > 0) {
        measured = {
          x: (sr.left - nr.left) / k,
          y: (sr.top - nr.top) / k,
          width: sr.width / k,
          height: sr.height / k
        };
      }
    }
    return arrangePortRect(data.side, data.width, data.height, measured);
  }

  // T2.6 — autoArrange(opts?) — relayout the graph into a non-overlapping LAYERED arrangement
  // (D-08, verb-only, NO auto-trigger — the MapLibre verb-first stance). Runs the
  // AutoArrangePlugin with a LOCAL preset (`arrangePort` above) reporting each socket's real
  // measured geometry, then READS the arranged positions BACK into a FRESH
  // `{ nodes, connections }` object written through `$model.graph` (the controlled-graph
  // contract — the engine is never the source of truth, mirroring the drag write-back).
  //
  // PITFALL 3 (Plan 00 / RESEARCH): elkjs needs each node's `width`/`height`; our nodes are
  // plain `ClassicPreset.Node` with no dimensions, so without dims the classic preset collapses
  // every node to (0,0). We set `node.width`/`node.height` from the MEASURED engine node-view
  // element (area.nodeViews.get(id).element offsetW/H — target-agnostic, the measureNodeSize
  // discipline) BEFORE layout, falling back to MINIMAP_DEFAULT_NODE_W/H for Lit's unmeasured
  // first paint. (measureNodeSize itself is $onMount-local; the verb is top-level, so the same
  // measure is inlined here over the component-scope `area` + `nodeInstances`.)
  //
  // Echo-guarded (programmatic++ around layout AND the write-back) so the engine relayout and
  // the resulting $model.graph re-bind → $watch(graph) → reconcile don't re-enter; ONE history
  // snapshot is pushed for the whole gesture (D-03, gated on !programmatic + history). Layout
  // options are always the component's tuned elk defaults (src/internal/arrangeGeometry.ts's
  // arrangeLayoutOptions — spacing / node-placement strategy) merged OVER with the caller's
  // `opts.options`, key-by-key — a caller-supplied key wins, an untouched default survives.
  //
  // Collision discipline: `autoArrange` is NOT a Lit lifecycle name (update/render/firstUpdated/
  // updated/willUpdate/requestUpdate), NOT an inherited DOM method (the Embla scrollTo lesson),
  // NOT an emit (node-*/connection-*/translated/context-menu/selection-change/edge-*/node-action),
  // NOT a prop, NOT a React model-setter (graph/zoom → setGraph/setZoom) — clean on all 6.
  async function autoArrange(opts: any) {
    if (!area.current) return;
    // Lazily pull in the engine (quick-260823-qgi). The dynamic import is the ONLY reference to
    // rete-auto-arrange-plugin in this module, which is what keeps its static elkjs import — 1.5 MB
    // of elk.bundled.js — out of the default chunk for consumers who never arrange. Memoized on the
    // promise so concurrent callers share one import and one area.use() install.
    //
    // A failed import (the peer genuinely IS optional — a consumer can have skipped installing it)
    // REJECTS out of the verb rather than no-oping silently: the caller explicitly asked to
    // arrange, so a rejected promise is the honest answer and `autoArrange()` is already async.
    // The memo is cleared on failure so a later call retries instead of being poisoned by one
    // transient chunk-load error.
    if (!arrangeReady.current) {
      arrangeReady.current = import('rete-auto-arrange-plugin').then((m: any) => {
        arrange.current = new m.AutoArrangePlugin();
        // Wrap in an INLINE arrow rather than passing `arrangePort` by bare reference —
        // every other third-party callback registration in this file (addPipe below,
        // ConnectionPresets.classic.setup()) follows the same inline-closure shape. A bare
        // method reference detaches from its receiver when a target lowers a top-level
        // .rozie function to an UNBOUND prototype method (Lit) rather than an auto-bound
        // arrow class field (Angular) or a closure (React/Vue/Svelte/Solid) — the plugin
        // calls `preset.port(data)` with no receiver, so `this.area`/`this.socketReg`
        // inside arrangePort would resolve against `undefined` on that target. The inline
        // arrow's call-site (`arrangePort(data)`) is rewritten per-target the same way
        // every other internal call in this file already is, so it stays correctly bound
        // on all six.
        arrange.current.addPreset(() => ({
          port: (data: any) => arrangePort(data)
        }));
        area.current.use(arrange.current);
      });
      arrangeReady.current.catch(() => {
        arrangeReady.current = null;
      });
    }
    await arrangeReady.current;
    // Re-check after the await: the component can be torn down while the chunk is in flight, and
    // the teardown nulls `area`. Arranging a destroyed editor would throw deep inside the plugin.
    if (!arrange.current || !area.current) return;
    // Set elkjs dimensions on every live node instance from its measured node-view element
    // (Pitfall 3) — without dims the classic preset stacks all nodes at (0,0).
    for (const [id, node] of nodeInstances as any) {
      const view = area.current.nodeViews ? area.current.nodeViews.get(id) : null;
      const el = view && view.element ? view.element : null;
      node.width = el && el.offsetWidth ? el.offsetWidth : MINIMAP_DEFAULT_NODE_W;
      node.height = el && el.offsetHeight ? el.offsetHeight : MINIMAP_DEFAULT_NODE_H;
    }
    // ONE history entry for the arrange gesture, captured BEFORE the write (pushHistory reads
    // lastWrittenGraph, still the pre-arrange state). Gated on !programmatic + history.
    pushHistory();
    programmatic.current++;
    let result: any = null;
    try {
      const layoutOutcome = await arrange.current.layout({
        options: arrangeLayoutOptions(opts && opts.options)
      });
      result = layoutOutcome && layoutOutcome.result ? layoutOutcome.result : null;
    } finally {
      programmatic.current--;
    }
    // Read the arranged positions back into a FRESH graph object (controlled-graph contract).
    // Echo-guarded: commitGraph → $model.graph re-bind must not re-enter the reconcile as a new
    // gesture. (The arrange already moved the engine to these coords, so the reconcile is a
    // no-op diff; the guard is belt-and-braces + suppresses any history re-entry.)
    programmatic.current++;
    try {
      const g = baseGraph();
      const nodes = (g.nodes || []).map((n: any) => {
        const v = n && n.id != null && area.current.nodeViews ? area.current.nodeViews.get(n.id) : null;
        return v && v.position ? {
          ...n,
          x: v.position.x,
          y: v.position.y
        } : n;
      });
      // Phase 84 (D-01/D-02/D-03) — write the route ELK just computed onto each connection it
      // bent, and CLEAR it from every connection ELK left straight, so a re-arrange never
      // leaves a stale route behind. `waypointsFromElkEdges` concatenates bendPoints across
      // ALL of an edge's sections (never a hard sections[0]) and omits an edge that ELK left
      // unbent, so "no entry in the map" means "no route" here too.
      const routeById = waypointsFromElkEdges(result);
      const connections = (g.connections || []).map((c: any) => {
        if (!c || c.id == null) return c;
        const points = routeById.get(String(c.id));
        return points ? withWaypoints(c, points) : withoutWaypoints(c);
      });
      commitGraph({
        ...g,
        nodes,
        connections
      });
    } finally {
      programmatic.current--;
    }
  }

  // ─── imperative selection control ────────────────────────────────────────────
  // Selection was previously PUSH-ONLY (the `selection-change` emit fires on change,
  // but a consumer couldn't READ or DRIVE selection). These reuse the internal
  // `selector` / `nodeSelectApi` (AreaExtensions.selector + selectableNodes) already
  // wired for the marquee — no new engine state. All no-op when selection is off
  // (readonly / !selectable, when `nodeSelectApi` is null). Each schedules the same
  // post-settle `selection-change` recompute the marquee uses, so an imperative
  // select keeps the consumer's bound state in sync (the zoomTo→$model.zoom echo
  // stance). Collision discipline: `selectNode` is NOT bare `select` — `select` is
  // an inherited HTMLElement method (Lit shadow, the Embla scrollTo lesson) AND a
  // FullCalendar-style emit hazard; getSelectedNodes/clearSelection/selectAll/
  // centerOnNode are NOT emits (selection-change/node-*/edge-*), NOT props, NOT
  // React model-setters (graph/zoom → setGraph/setZoom), NOT Lit lifecycle.
  //
  // getSelectedNodes() — the currently-selected nodes as { id, label, x, y } (the
  // getNodes() shape, filtered to the live selection). Empty when nothing selected.
  function getSelectedNodes() {
    const sel = new Set(selectedNodeIds().map((x: any) => String(x)));
    return getNodes().filter((n: any) => sel.has(String(n.id)));
  }
  // selectNode(id, accumulate?) — programmatically select a node (sidebar/search →
  // highlight). accumulate=true adds to the current selection; falsy replaces it.
  function selectNode(id: any, accumulate: any) {
    if (!nodeSelectApi.current || id == null) return;
    nodeSelectApi.current.select(id, !!accumulate);
    scheduleSelectionEmit();
  }
  // clearSelection() — unselect every selected node (and any selected edge).
  function clearSelection() {
    if (nodeSelectApi.current) {
      for (const id of selectedNodeIds() as any) nodeSelectApi.current.unselect(id);
    }
    clearEdgeSelection();
    scheduleSelectionEmit();
  }
  // selectAll() — select every node. Also the verb behind Ctrl/Cmd+A, which the canvas
  // keydown handler binds to it (the marquee only ever covers a dragged region).
  // Mirrors the marquee's first-replaces / rest-accumulate pattern.
  function selectAll() {
    if (!nodeSelectApi.current) return;
    let first = true;
    for (const n of getNodes() as any) {
      nodeSelectApi.current.select(n.id, !first);
      first = false;
    }
    scheduleSelectionEmit();
  }
  // centerOnNode(id, opts?) — pan (and optionally zoom via opts.zoom) to center the
  // viewport on a node by id. setCenter is coordinate-based; this measures the node
  // to compute its center in GRAPH coords (position is the top-left; offsetW/H are
  // unscaled graph units), falling back to the minimap default dims pre-measure.
  async function centerOnNode(id: any, opts: any) {
    if (!area.current || id == null) return;
    const view = area.current.nodeViews ? area.current.nodeViews.get(id) : null;
    if (!view || !view.position) return;
    const el = view.element;
    const w = el && el.offsetWidth ? el.offsetWidth : MINIMAP_DEFAULT_NODE_W;
    const h = el && el.offsetHeight ? el.offsetHeight : MINIMAP_DEFAULT_NODE_H;
    await setCenter(view.position.x + w / 2, view.position.y + h / 2, opts);
  }

  // ── quick-260803-s3m — clear the selection when it becomes disabled ─────────────
  // The gate pipe stops NEW picks, but a selection standing at the moment the flag flips
  // would otherwise linger (still highlighted, still the delete target, still popping the
  // NodeToolbar and the resize handles). These two $watches reset it. `clearSelection`
  // transitively hides the toolbar and the handles through the existing
  // `maybeEmitSelectionChange → syncToolbarSelection / syncResizerSelection` chain, so the
  // whole cascade is free.
  //
  // Lazy-on-change is exactly the wanted semantic — this is a state RESET on a transition,
  // not a re-installation, so there is deliberately no `{ immediate: true }` and the repo's
  // lazy-$watch / Lit `__rozieFirstUpdateDone` caveat does not bite. Placed here, AFTER
  // `clearSelection`'s definition, so nothing relies on cross-target hoisting of a
  // top-level `function` declaration.

  const _buildNodeRef = useRef(buildNode);
  _buildNodeRef.current = buildNode;
  const _currentGraphRef = useRef(currentGraph);
  _currentGraphRef.current = currentGraph;
  const _deleteNodeRef = useRef(deleteNode);
  _deleteNodeRef.current = deleteNode;
  const _duplicateNodeRef = useRef(duplicateNode);
  _duplicateNodeRef.current = duplicateNode;
  const _duplicateNodesRef = useRef(duplicateNodes);
  _duplicateNodesRef.current = duplicateNodes;
  const _portSchemaForTypeRef = useRef(portSchemaForType);
  _portSchemaForTypeRef.current = portSchemaForType;
  const _pushHistorySnapshotRef = useRef(pushHistorySnapshot);
  _pushHistorySnapshotRef.current = pushHistorySnapshot;
  const _queueConnWarnRef = useRef(queueConnWarn);
  _queueConnWarnRef.current = queueConnWarn;
  const _redoRef = useRef(redo);
  _redoRef.current = redo;
  const _resetNodeSizeRef = useRef(resetNodeSize);
  _resetNodeSizeRef.current = resetNodeSize;
  const _scheduleDragFlushRef = useRef(scheduleDragFlush);
  _scheduleDragFlushRef.current = scheduleDragFlush;
  const _scheduleReconnectCloseRef = useRef(scheduleReconnectClose);
  _scheduleReconnectCloseRef.current = scheduleReconnectClose;
  const _scheduleResizeFlushRef = useRef(scheduleResizeFlush);
  _scheduleResizeFlushRef.current = scheduleResizeFlush;
  const _scheduleSelectionEmitRef = useRef(scheduleSelectionEmit);
  _scheduleSelectionEmitRef.current = scheduleSelectionEmit;
  const _selectAllRef = useRef(selectAll);
  _selectAllRef.current = selectAll;
  const _selectEdgeRef = useRef(selectEdge);
  _selectEdgeRef.current = selectEdge;
  const _setCenterRef = useRef(setCenter);
  _setCenterRef.current = setCenter;
  const _snapshotCurrentRef = useRef(snapshotCurrent);
  _snapshotCurrentRef.current = snapshotCurrent;
  const _undoRef = useRef(undo);
  _undoRef.current = undo;
  const _writeBackConnectionCreatedRef = useRef(writeBackConnectionCreated);
  _writeBackConnectionCreatedRef.current = writeBackConnectionCreated;
  const _writeBackConnectionRemovedRef = useRef(writeBackConnectionRemoved);
  _writeBackConnectionRemovedRef.current = writeBackConnectionRemoved;
  useEffect(() => {
    const container = canvasEl.current;

    // Resolve a `--rozie-flow-*` token off the live canvas element for the imperative
    // SVG attributes that can't take a raw `var()` (the arrowhead fill + the minimap
    // node/mask/viewport colors). Reads post-mount (container is live here → ROZ123-safe)
    // via getComputedStyle, in the same order the stylesheet's read sites use: the public
    // token (set on any ancestor or on the canvas), then its private `--rfc-*` wiring (the
    // built-in OS-dark palette, themes/base.css's defaults and `.dark` palette, or a
    // shadcn/material/bootstrap bridge), then the historical literal — so the zero-import
    // light default stays byte-identical while dark and the bridges track automatically.
    const flowToken = (name: any, fallback: any) => {
      try {
        if (!container) return fallback;
        const cs = getComputedStyle(container);
        const v = cs.getPropertyValue(name).trim() || cs.getPropertyValue(name.replace('--rozie-flow-', '--rfc-')).trim();
        return v || fallback;
      } catch (e: any) {
        return fallback;
      }
    };
    lastPropNodeIds.current = [];
    lastPropConnIds.current = [];
    editor.current = new NodeEditor();
    area.current = new AreaPlugin(container);
    connectionPlugin.current = new ConnectionPlugin();
    connectionPlugin.current.addPreset(ConnectionPresets.classic.setup());

    // Resolve a port's VISUAL position (F2) from the per-TYPE port schema (portReg, keyed
    // `type::side::key`), defaulting by DIRECTION (input → left, output → right) for exact
    // back-compat. DEFINED HERE inside $onMount (NOT top level) so its $data.portReg read
    // lowers on React to the live `_portRegRef.current`, not a stale-empty mount-time
    // closure (the portTypeOf discipline). Used by both the socket-anchor offset below and
    // renderNode's socket layout.
    const resolvePortPosition = (type: any, side: any, key: any) => {
      const entry = type != null && key != null ? _portRegRef.current[type + '::' + side + '::' + key] : null;
      const p = entry && entry.position != null ? entry.position : null;
      if (p === 'left' || p === 'right' || p === 'top' || p === 'bottom') return p;
      return side === 'input' ? 'left' : 'right';
    };

    // DOM-based socket position watcher — feeds connection-path redraw + the
    // ConnectionPlugin's drag-to-connect hit-testing. A CUSTOM `offset` (F2): the rete
    // default shifts the anchor 12px OUTWARD on the X axis only (`x + 12·(input?−1:1)`) —
    // correct for left/right, wrong for top/bottom. We resolve each socket's visual
    // position and shift on the matching axis (±x for left/right — IDENTICAL to the default,
    // so the rete-flow-align cell stays green; ±y for top/bottom). The position is looked up
    // live via nodeMeta→type→portReg, so it tracks late-registered ports.
    const SOCKET_SHIFT = 12;
    const socketOffset = (position: any, nodeId: any, side: any, key: any) => {
      const meta = nodeMeta.get(nodeId);
      const p = meta ? resolvePortPosition(meta.type, side, key) : side === 'input' ? 'left' : 'right';
      if (p === 'top') return {
        x: position.x,
        y: position.y - SOCKET_SHIFT
      };
      if (p === 'bottom') return {
        x: position.x,
        y: position.y + SOCKET_SHIFT
      };
      if (p === 'left') return {
        x: position.x - SOCKET_SHIFT,
        y: position.y
      };
      return {
        x: position.x + SOCKET_SHIFT,
        y: position.y
      };
    };
    socketWatcher.current = getDOMSocketPosition({
      offset: socketOffset
    });

    // ISSUE-8: create the node-box ResizeObserver BEFORE the first reconcile, so every node
    // built from here on is observed as it is created (renderNode's fresh build calls
    // observe()). The callback replays that node's per-socket re-measure closures, which
    // re-emit the `rendered` socket signal getDOMSocketPosition needs to recalculate and
    // re-store the position; each stored position is pushed straight into the
    // renderConnection `socketWatcher.listen` callbacks, which redraw the path. Nothing
    // needs to call area.update('connection', …) — and in fact that would NOT work, because
    // it redraws faithfully from the (stale) position store.
    //
    // The box→entry lookup is a WeakMap so a culled node's entry is collected with its DOM
    // and no explicit delete is owed. Iterating nodeEntries per resized box instead would be
    // O(n²) on the initial observe burst, which ResizeObserver delivers as ONE batch.
    //
    // Re-measuring cannot resize anything, so this can never feed back into itself. The
    // one-shot callback ResizeObserver fires on observe() is a harmless redundant re-measure
    // of a just-measured socket — and a useful one, since it lands after first layout has
    // settled.
    if (typeof ResizeObserver === 'function') {
      nodeResizeObserver.current = new ResizeObserver((entries: any) => {
        for (const roEntry of entries as any) {
          const nodeEntry = boxEntries.get(roEntry.target);
          if (!nodeEntry || !nodeEntry.socketRemeasures) continue;
          for (const remeasure of nodeEntry.socketRemeasures as any) {
            try {
              remeasure();
            } catch (e: any) {}
          }
        }
      });
    }
    editor.current.use(area.current);
    area.current.use(connectionPlugin.current);

    // ── T2.5 RECONNECT coalescing pipe (D-08 reconnectable edges, D-03 one-gesture-one-entry) ──
    // `connectionpick` / `connectiondrop` are emitted on the ConnectionPlugin's OWN scope (they
    // are NOT editor signals like connectioncreated/removed, nor area signals like nodepicked),
    // so they must be observed via a pipe attached DIRECTLY to `connectionPlugin` — they do not
    // propagate into editor.addPipe / area.addPipe. Grabbing an already-connected input socket
    // fires connectionpick, then the classic preset removes the old edge + (on drop over a new
    // socket) adds a new one — a remove+add pair that would push TWO history entries (Pitfall 2).
    // We open a reconnect-in-flight window on connectionpick (capturing the PRE-gesture snapshot
    // ONCE) and close it on connectiondrop (pushing that single snapshot iff the gesture actually
    // changed the graph) — so the whole reconnect is ONE undoable step.
    connectionPlugin.current.addPipe((context: any) => {
      if (!context || typeof context !== 'object' || !('type' in context)) return context;
      if (context.type === 'connectionpick') {
        // ── quick-260803-s3m — READONLY veto, BEFORE any reconnect bookkeeping ──
        // The classic flow AWAITS `emit({ type: 'connectionpick' })` and only `switchTo
        // (Picked)` if the result is truthy — otherwise it `drop()`s. Returning undefined
        // here therefore stops the connection drag from ever STARTING, so no ghost path is
        // drawn (strictly better than cancelling later at `connectioncreate`, which draws
        // the rubber band first). Placed before the window bookkeeping so a vetoed pick
        // never opens a coalesce window that nothing would close. `!programmatic` keeps
        // imperative/restore-driven engine ops unaffected.
        if (!programmatic.current && _readonlyRef.current === true) return undefined;
        // ISSUE-6 (D-10): a vetoed pick never reaches here, so nothing is marked for a
        // readonly canvas. `context.data.socket` is the render-emit payload the
        // ConnectionPlugin cached for the picked socket ({ side, key, nodeId, element,
        // … }) — see socketsCache.set(element, context.data) in the plugin source.
        if (!programmatic.current && markIncompatibleSockets.current && context.data && context.data.socket) {
          markIncompatibleSockets.current(context.data.socket.nodeId, context.data.socket.side, context.data.socket.key);
        }
        // Open the coalesce window + capture the pre-gesture snapshot once. Gated on
        // !programmatic + history (a restore-driven engine op must not record history). A
        // re-pick while a close is pending cancels the pending close (the gesture continues).
        if (!programmatic.current && _historyRef.current !== false) {
          reconnectInFlight.current++;
          reconnectPreSnapshot.current = _snapshotCurrentRef.current();
          reconnectDidWriteBack.current = false;
          reconnectCloseScheduled.current = false;
        }
      } else if (context.type === 'connectiondrop') {
        // ISSUE-6 (D-14): release the incompatible-port hint immediately on gesture end,
        // BEFORE the deferred reconnect bookkeeping below. `connectiondrop` is the NORMAL
        // path; if an abort skips it, sockets stay dimmed permanently — a visible stuck
        // state that outlives the gesture — which is exactly what the window-level abort
        // listeners defend against.
        if (clearIncompatibleSockets.current) clearIncompatibleSockets.current();
        // The gesture ended. CRITICAL ORDERING: the classic preset emits `connectiondrop`
        // BEFORE the editor's `connectionremoved` / `connectioncreated` signals fire (the
        // pseudo-connection is dropped, THEN the real add/remove run — verified in the event
        // trace: drop → connectioncreate → connectioncreated → connectionremove →
        // connectionremoved). So we must NOT close the window synchronously here, or the
        // trailing writeBacks would run with inFlight=0 and each push its own (wrong) history
        // entry. Instead DEFER the close to a macrotask (setTimeout 0), which runs after all
        // the synchronous + microtask writeBack signals have settled. The window stays open
        // across the remove+add (both suppress their per-event push, setting
        // reconnectDidWriteBack), then closeReconnectGesture pushes the SINGLE pre-gesture
        // snapshot iff the graph actually changed. Re-entrant picks can't desync because the
        // close is gated on a one-shot scheduled flag.
        _scheduleReconnectCloseRef.current();

        // ── T2.7 CONNECT-END-ON-PANE (D-07, pure emit) ──
        // A drag that STARTED on an output socket and ENDED on empty canvas (no target
        // socket, no connection created) surfaces `@connect-end { source, sourceOutput,
        // position }` so the consumer can run its OWN node-picker / create-node flow at the
        // drop point (the n8n "drag off a port → drop on the pane → pick a node" UX). The
        // component owns ONLY this hook — it creates NO node and shows NO picker (D-07,
        // consumer-owns-creation, exactly like screenToFlowPosition + the palette drop).
        // Detection: `socket == null` (released over the pane, not a socket) && `created ==
        // false` (no edge was made) && `initial.side === 'output'` (we only surface OUTPUT-
        // started drags — an input-started drag off the pane has no "source output" to seed
        // a downstream node from, and the reconnect path already owns input-endpoint drags).
        // Position = `area.area.pointer` (the AreaPlugin's live pointer, ALREADY in graph
        // coords — the same origin screenToFlowPosition projects into), so no client→graph
        // projection is needed; we still fall back to screenToFlowPosition over a raw
        // clientX/clientY if a future plugin build stops tracking area.area.pointer. Gated on
        // !programmatic so a restore/imperative-driven drop never emits. NO node is created.
        const cd = context.data;
        if (cd && !cd.socket && cd.created === false && cd.initial && cd.initial.side === 'output' && !programmatic.current) {
          let pos: any = null;
          const inner = area.current && area.current.area ? area.current.area : null;
          if (inner && inner.pointer && typeof inner.pointer.x === 'number' && typeof inner.pointer.y === 'number') {
            pos = {
              x: inner.pointer.x,
              y: inner.pointer.y
            };
          }
          if ((!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') && cd.initial && cd.initial.element && typeof cd.initial.element.getBoundingClientRect === 'function') {
            // Fallback: project the last-known pointer client coords through the shipped
            // screenToFlowPosition (graph-coord inverse of the area transform). The drop event
            // carries no pointer; use the source socket element's center as a degraded anchor.
            const r = cd.initial.element.getBoundingClientRect();
            pos = screenToFlowPosition(r.left + r.width / 2, r.top + r.height / 2);
          }
          if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
            _onConnectEndRef.current && _onConnectEndRef.current({
              source: cd.initial.nodeId,
              sourceOutput: cd.initial.key,
              position: {
                x: pos.x,
                y: pos.y
              }
            });
          }
        }
      }
      return context;
    });
    // The socket-position watcher (and, conceptually, our vanilla "render plugin")
    // must attach to a CHILD scope of the area — `attach` calls
    // `scope.parentScope(BaseAreaPlugin)`, which walks UP one level, so the scope's
    // parent must BE the area. Attaching to `area` itself fails ("actual parent is
    // not instance of type") because area's parent is the NodeEditor. So we add a
    // minimal child Scope and attach the watcher to it. Rete forwards every area
    // signal (render/nodetranslated/unmount/…) into this child's signal, so the
    // watcher sees socket renders + node moves and recomputes socket positions.
    renderScope.current = new Scope('rozie-vanilla-render');
    area.current.use(renderScope.current);
    socketWatcher.current.attach(renderScope.current);

    // ── T2.6 auto-layout (D-08, verb-only) ──
    // NOTHING IS WIRED HERE (quick-260823-qgi). The AutoArrangePlugin used to be constructed
    // and installed at this point in mount, which pulled elkjs into every consumer's bundle for
    // a verb that is opt-in and never auto-triggered. autoArrange() now imports, constructs and
    // area.use()-installs it on first call.
    //
    // Installing an area plugin AFTER mount is safe FOR THIS PLUGIN specifically, and that is a
    // property of the plugin, not a general rule: AutoArrangePlugin registers no pipe handlers
    // (no addPipe, no lifecycle subscription — its whole surface is addPreset/findPreset/
    // getArea/getEditor/nodeToLayoutChild/connectionToLayoutEdge/graphToElk/getPortId/layout),
    // and it resolves the area lazily via parentScope(BaseAreaPlugin) at layout() time. Contrast
    // `selectableNodes` below, where pipe order IS registration order and a construction-time
    // install was a real bug (quick-260803-s3m).

    // ── selection (selectableNodes) — INSTALLED FURTHER DOWN, after the gate pipe ──
    // quick-260803-s3m: the install used to sit HERE behind a construction-time
    // `if ($props.selectable && !$props.readonly)`, which is exactly what made both props
    // dead after mount. It now installs UNCONDITIONALLY, immediately after the
    // "runtime-reactive interaction gate" pipe (search that string) — pipe order IS
    // registration order, and the gate must register BEFORE `selectableNodes` for its
    // `nodepicked` veto to land. Nothing between here and there reads `selector` /
    // `nodeSelectApi` (the marquee, `selectedNodeIds()` and the $expose selection verbs all
    // run later, post-mount), so the move is free.

    // raise the picked node above its siblings.
    AreaExtensions.simpleNodesOrder(area.current);

    // ── zoom clamp (restrictor) — unconditional, with a LIVE `scaling` FUNCTION ──
    // quick-260803-s3m: `scaling` may be a FUNCTION. rete-area-plugin's restrictZoom does
    // `typeof scaling === 'function' ? scaling() : scaling` and evaluates it on EVERY `zoom`
    // event, so minZoom/maxZoom become live reads for free and a consumer can retune the
    // clamp after mount. Do NOT "simplify" this back to an object literal — that
    // re-snapshots both bounds at construction. The documented "0 disables the bound"
    // escape hatch is preserved by the 0.01 / 100 fallbacks; the only changed case is
    // minZoom === 0 && maxZoom === 0, which now installs an effectively-unbounded
    // restrictor instead of none (same behaviour, one fewer branch).
    AreaExtensions.restrictor(area.current, {
      scaling: () => ({
        min: typeof _minZoomRef.current === 'number' && _minZoomRef.current > 0 ? _minZoomRef.current : 0.01,
        max: typeof _maxZoomRef.current === 'number' && _maxZoomRef.current > 0 ? _maxZoomRef.current : 100
      })
    });

    // ── snap-to-grid: deliberately NOT AreaExtensions.snapGrid ──
    // quick-260803-s3m: the extension captures its `size` ONCE at install and has no
    // function form, so it is structurally unusable for reactivity. Its entire behaviour is
    // `Math.round(v / size) * size` on the `nodetranslate` signal — reimplemented inline in
    // the gate pipe below off a LIVE `$props.snapGrid` read.

    // ── interaction toggles: deliberately NOT setDragHandler(null)/setZoomHandler(null) ──
    // quick-260803-s3m: those were IRREVERSIBLE (rete's `Drag`/`Zoom` classes are not
    // exported, so a detached handler could never be re-instantiated — flipping
    // pannable/zoomable back on was impossible). `pannable` / `zoomable` are now per-event
    // VETOES in the gate pipe below: Area.translate / Area.zoom each AWAIT their guard emit
    // and abort on a falsy result without touching the transform, so the handlers stay
    // attached and simply have their effect refused — reversibly.

    // ── Delete / Backspace key → cascading delete of the selected node(s) (Win 1) ──
    // Attached to the engine container ($refs.canvasEl, which carries tabindex="0" in
    // the template so it can receive key focus) rather than `document`: the listener
    // lives INSIDE the Lit shadow root alongside the canvas, so a canvas-focused key
    // reaches it on Lit too (a `:target="document"` listener does not reliably see
    // shadow-scoped focus across all 6 — the canvas-element listener is the robust
    // cross-target path). We guard against deleting while focus is in a node-body text
    // field (INPUT/TEXTAREA/contenteditable) so typing in a node never nukes it. The
    // listener is removed in the teardown.
    //
    // quick-260803-s3m: the listener installs UNCONDITIONALLY and the `selectable &&
    // !readonly` rule became a LIVE guard inside the handler (below) — it used to gate the
    // install, which is what made both props dead after mount. The rule itself is unchanged:
    // every canvas shortcut (Delete/Backspace, edge-delete, Ctrl/Cmd+Z / +Shift+Z / +Y,
    // Ctrl/Cmd+A, Ctrl/Cmd+D) is suppressed while selection is off or the canvas is
    // readonly — as it already was. The imperative `undo()` / `redo()` $expose verbs were
    // never gated and stay ungated: a readonly canvas can still be driven by its consumer,
    // it just has no keyboard editing affordances of its own.
    if (container && typeof container.addEventListener === 'function') {
      onCanvasKeydown.current = (e: any) => {
        if (!e) return;
        const t = e.target;
        // Focus-guard (verbatim with the Delete branch): never act while focus is in a
        // node-body text field (INPUT/TEXTAREA/contenteditable) — Ctrl+Z must reach the
        // browser's native text undo there, and Delete must not nuke the node.
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        // quick-260803-s3m — THE LIVE GATE. One read, covering every branch below.
        if (_selectableRef.current === false || _readonlyRef.current === true) return;
        // ── T1.3 — Undo / Redo keybinds (D-02). Ctrl/Cmd+Z → undo; Ctrl/Cmd+Shift+Z and
        // Ctrl/Cmd+Y → redo. Gated on the SAME focus-guard as Delete. preventDefault so the
        // browser's page-level undo doesn't also fire. `metaKey` covers macOS Cmd. ──
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
          const k = typeof e.key === 'string' ? e.key.toLowerCase() : '';
          if (k === 'z' && !e.shiftKey) {
            e.preventDefault();
            _undoRef.current();
            return;
          }
          if (k === 'z' && e.shiftKey || k === 'y') {
            e.preventDefault();
            _redoRef.current();
            return;
          }
          // ── quick-260803-qwh — Ctrl/Cmd+A → select all; Ctrl/Cmd+D → duplicate the
          // selection. Same guards as Delete/undo, inherited for free: the live
          // `selectable && !readonly` gate at the top of this handler (quick-260803-s3m)
          // already returned, and the editable-focus guard above already returned for
          // INPUT/TEXTAREA/contenteditable — so Ctrl+A inside a node's text field still
          // reaches the browser's native select-all. preventDefault stops the page-level
          // select-all / bookmark dialog. Ctrl+D is ONE undo step for N nodes. ──
          if (k === 'a' && !e.shiftKey) {
            e.preventDefault();
            _selectAllRef.current();
            return;
          }
          if (k === 'd' && !e.shiftKey) {
            e.preventDefault();
            _duplicateNodesRef.current(selectedNodeIds());
            return;
          }
        }
        if (e.key !== 'Delete' && e.key !== 'Backspace') return;
        const ids = selectedNodeIds();
        if (ids.length > 0) {
          e.preventDefault();
          for (const id of ids as any) _deleteNodeRef.current(id);
          return;
        }
        // T1.1 — EDGE DELETE (D-08). No node is picked but an edge is selected → remove
        // exactly that edge via the controlled-graph write-back (the disconnect path: a
        // fresh `{ ...g, connections: filtered }` object), then clear the selection. The
        // wrapper's own $watch(graph) reconcile reaps the live engine connection (the
        // single removal path — we do NOT also call editor.removeConnection, which would
        // race the reconcile into "cannot find connection", mirroring deleteNode). Node
        // delete takes precedence (handled above); this only runs when nothing's picked.
        if (selectedConnId.current != null) {
          e.preventDefault();
          const id = selectedConnId.current;
          clearEdgeSelection();
          _writeBackConnectionRemovedRef.current(id);
        }
      };
      keydownContainer.current = container;
      container.addEventListener('keydown', onCanvasKeydown.current);

      // D-14: the three abort-path listeners. Each is a no-op when nothing is marked
      // (clearIncompatibleSockets returns immediately when incompatibleMarked is
      // empty), which is why they attach for the component's WHOLE lifetime rather
      // than per-gesture — an attach/detach-per-pick scheme has strictly more state
      // to get wrong and one more path that can leak, for no measurable saving.
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        // A pointercancel can originate from any element under an active pointer, so
        // window is the only reliable catch-all.
        onWindowPointerCancelClearIncompatible.current = () => {
          if (clearIncompatibleSockets.current) clearIncompatibleSockets.current();
        };
        window.addEventListener('pointercancel', onWindowPointerCancelClearIncompatible.current);
        // Escape lives HERE, on window — NOT on onCanvasKeydown above, which only
        // fires when focus is inside the canvas container. Two listeners handling
        // Escape would also risk a double-fire.
        onWindowKeydownClearIncompatible.current = (e: any) => {
          if (e.key === 'Escape' && clearIncompatibleSockets.current) clearIncompatibleSockets.current();
        };
        window.addEventListener('keydown', onWindowKeydownClearIncompatible.current);
        onWindowBlurClearIncompatible.current = () => {
          if (clearIncompatibleSockets.current) clearIncompatibleSockets.current();
        };
        window.addEventListener('blur', onWindowBlurClearIncompatible.current);
      }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // THE VANILLA RENDER PIPE. Intercepts the AreaPlugin's render/unmount signals.
    // ALWAYS returns context (returning undefined would halt the signal chain and
    // break the ConnectionPlugin / socket watcher downstream).
    // ─────────────────────────────────────────────────────────────────────────
    area.current.addPipe((context: any) => {
      if (!context || typeof context !== 'object' || !('type' in context)) return context;
      if (context.type === 'render') {
        const data = context.data;
        if (data.type === 'node') renderNode(data.element, data.payload);else if (data.type === 'connection') renderConnection(data.element, data.payload, data.start, data.end);
        // data.type === 'socket' (our own re-emitted signals) falls through
        // untouched so the ConnectionPlugin + socketWatcher consume them.
      } else if (context.type === 'unmount') {
        cleanupElement(context.data.element);
      }
      return context;
    });

    // ── node renderer ──
    // Fills the engine-created nodeView element with: input sockets, the body
    // (consumer `node` portal fragment OR default chrome), and output sockets.
    // Re-render (area.update('node', id)) reuses the same element → update in place.
    // The engine-node parameter is named `node` (matching the `node` portal slot) —
    // a script-side `$slots.node` read inside a helper whose OWN parameter also
    // shadows `node` is now AUTO-FIXED by the Svelte emitter (Phase 73 item #1):
    // `findRForSlotNameCollisions` detects the script/param-scope shadow and renames
    // the lowered slot-merge binding to `node$$slot` everywhere it's referenced
    // (including this function's own `$slots.node` read below), so `if ($slots.node)`
    // resolves to the true slot-presence check, never this local parameter.
    // 260825-mip — resolve and apply a node's box size. THE single place width/height are
    // decided, shared by renderNode's fresh-build and in-place branches so the two can never
    // disagree.
    //
    //     effective = clamp( instance node.width ?? type width ?? auto )
    //
    // Instance beats type: an instance `width` is a deliberate act (a corner-drag write-back,
    // or explicit authoring in the bound graph), while the type value is a template default.
    // The clamp applies LAST, to whichever won — that is what makes minWidth/maxWidth genuine
    // invariants of the TYPE rather than mere gesture bounds: nothing renders outside them,
    // including auto-sized body content, which is exactly what a consumer setting
    // `maxWidth: 400` means. (`clampResizeSize` is untouched and still clamps the value
    // written back into the MODEL, so the graph never stores a number CSS silently corrects.)
    //
    // The clamp is expressed as CSS min-width/max-width rather than arithmetic because CSS
    // clamps the `auto` case too, which JS cannot do without measuring.
    //
    // An explicit width ALSO writes minWidth: base.css gives .rozie-flow-node a 140px floor,
    // which is a default for AUTO-sized nodes — a node authored `:width="120"` must render
    // 120, not be silently clamped up to 140. Same for height, defensively.
    const resolveNodeBox = (box: any, meta: any, typeSpec: any) => {
      const explicitW = meta.width != null ? meta.width : typeSpec && typeSpec.width != null ? typeSpec.width : null;
      const explicitH = meta.height != null ? meta.height : typeSpec && typeSpec.height != null ? typeSpec.height : null;
      const minW = typeSpec && typeSpec.minWidth != null ? typeSpec.minWidth : null;
      const minH = typeSpec && typeSpec.minHeight != null ? typeSpec.minHeight : null;
      const maxW = typeSpec && typeSpec.maxWidth != null ? typeSpec.maxWidth : null;
      const maxH = typeSpec && typeSpec.maxHeight != null ? typeSpec.maxHeight : null;
      box.style.width = explicitW != null ? explicitW + 'px' : '';
      box.style.height = explicitH != null ? explicitH + 'px' : '';
      box.style.minWidth = explicitW != null ? explicitW + 'px' : minW != null ? minW + 'px' : '';
      box.style.minHeight = explicitH != null ? explicitH + 'px' : minH != null ? minH + 'px' : '';
      box.style.maxWidth = maxW != null ? maxW + 'px' : '';
      box.style.maxHeight = maxH != null ? maxH + 'px' : '';
    };
    const renderNode = (element: any, node: any) => {
      // a (re)render means node DOM exists / changed → refresh the minimap (its node
      // rects measure these elements; coalesced, so calling it on every render is cheap,
      // and it covers Lit's measure-after-first-paint).
      if (scheduleMinimapRedraw.current) scheduleMinimapRedraw.current();
      const id = node.id;
      const meta = nodeMeta.get(id) || {
        id,
        type: undefined,
        data: {}
      };
      const existing = nodeEntries.get(id);
      const selected = node.selected === true;
      // default-chrome fallback label (only when a node's type has no #body template).
      const chromeLabel = meta.data && meta.data.label != null ? String(meta.data.label) : meta.type != null ? String(meta.type) : '';
      if (existing && existing.element === element) {
        // in-place update — refresh chrome + reactive portal scope, leave sockets.
        existing.box.classList.toggle('is-selected', selected);
        // NodeResizer (D-06/D-07) + 260825-mip: re-apply the resolved box on every
        // re-render. A double-click-reset (74-03) clears the INSTANCE width/height, so this
        // falls back to the TYPE's authored width/height if it has one — "reset" means back
        // to the type default, which is auto only when the type declares no size — and back
        // to fully auto otherwise, reverting a previously sized box on the very next render.
        resolveNodeBox(existing.box, meta, meta.type != null ? _typeRegRef.current[meta.type] : null);
        // RENDER-BY-TYPE bodies re-project HERE. The typeSpec branch of the fresh build
        // below sets `entry.bodyHandle` and RETURNS EARLY, so a <NodeType>-templated node
        // carries handle === null AND titleEl === null — without this call both arms below
        // miss and area.update('node', id) repaints nothing, freezing the projected #body
        // at first paint for the life of the node while the bound model moves underneath
        // it (the upstream 0.2.0 report; gated by rete-flow-body-update). `bodyHandle` is
        // NodeType.rozie's { update, dispose } wrapper over its reactive `body` portal
        // handle — a reactive portal re-renders by being CALLED with a fresh scope, on all
        // 6 targets (REQ-5), never by a per-target tracked effect. Guarded + try/catch like
        // every other bodyHandle touch in this file (:2137, :2529, :3342): a per-target
        // portal hiccup must never abort the renderNode loop mid-graph.
        if (existing.bodyHandle && existing.bodyHandle.update) {
          try {
            existing.bodyHandle.update({
              node: meta,
              selected,
              emit: existing.emit
            });
          } catch (e: any) {}
        }
        if (existing.handle) {
          existing.handle.update({
            node: meta,
            selected,
            emit: existing.emit
          });
        } else if (existing.titleEl) {
          existing.titleEl.textContent = chromeLabel;
        }
        return;
      }

      // fresh build
      element.innerHTML = '';
      const box = document.createElement('div');
      box.className = 'rozie-flow-node' + (selected ? ' is-selected' : '');
      // NodeResizer (D-06/D-07) + 260825-mip: resolve the box from the instance size, then
      // the TYPE's authored width/height, then auto — clamped by the type's min/max. With no
      // instance size and no type size and no bounds every assignment is '', so CSS width/
      // height stay `auto`: today's behavior, unchanged.
      resolveNodeBox(box, meta, meta.type != null ? _typeRegRef.current[meta.type] : null);
      const body = document.createElement('div');
      body.className = 'rozie-flow-node__body';

      // ── socket layout (F2: position-aware) ───────────────────────────────────────
      // Bucket the node's ports by VISUAL position (default input→left, output→right).
      // When NO port is top/bottom (every pre-F2 graph), render the EXACT classic
      // [inputsCol | body | outputsCol] 3-column structure — byte-identical DOM, so the
      // FlowCanvasScreenshot pixel baseline is untouched. A node that declares ANY top/
      // bottom port gets the 3-ROW structure (topRow / midRow[left|body|right] / bottomRow).
      const socketDisposers = [];
      // ISSUE-8: per-socket re-measure closures, filled by renderSocketInto alongside
      // socketDisposers and replayed by the ResizeObserver below when this node's box
      // changes size. ALL of the node's sockets are re-measured, both sides and every
      // position — a strict superset of rete's own `noderesized` handler, which re-measures
      // only `side === 'output'`. That upstream assumption (a node grows right/down from its
      // top-left anchor, so only outputs move) is wrong for this component's F2
      // position-aware ports: a height change moves `bottom` sockets on BOTH sides. (That
      // handler is dead here regardless — this component never emits `noderesized`.)
      const socketRemeasures = [];
      const portEntries = [];
      for (const key of Object.keys(node.inputs) as any) portEntries.push({
        side: 'input',
        key,
        position: resolvePortPosition(meta.type, 'input', key)
      });
      for (const key of Object.keys(node.outputs) as any) portEntries.push({
        side: 'output',
        key,
        position: resolvePortPosition(meta.type, 'output', key)
      });
      const hasVertical = portEntries.some((p: any) => p.position === 'top' || p.position === 'bottom');
      if (!hasVertical) {
        // CLASSIC left/right layout — byte-for-byte identical to pre-F2 (pixel-baseline safe).
        const inputsCol = document.createElement('div');
        inputsCol.className = 'rozie-flow-node__col rozie-flow-node__col--in';
        const outputsCol = document.createElement('div');
        outputsCol.className = 'rozie-flow-node__col rozie-flow-node__col--out';
        box.appendChild(inputsCol);
        box.appendChild(body);
        box.appendChild(outputsCol);
        element.appendChild(box);
        for (const p of portEntries as any) {
          renderSocketInto(p.position === 'right' ? outputsCol : inputsCol, node, p.side, p.key, p.position, socketDisposers, socketRemeasures);
        }
      } else {
        // VERTICAL-capable 3-row layout (only when a top/bottom port exists).
        box.classList.add('rozie-flow-node--rows');
        const topRow = document.createElement('div');
        topRow.className = 'rozie-flow-node__row rozie-flow-node__row--top';
        const midRow = document.createElement('div');
        midRow.className = 'rozie-flow-node__mid';
        const leftCol = document.createElement('div');
        leftCol.className = 'rozie-flow-node__col rozie-flow-node__col--in';
        const rightCol = document.createElement('div');
        rightCol.className = 'rozie-flow-node__col rozie-flow-node__col--out';
        const bottomRow = document.createElement('div');
        bottomRow.className = 'rozie-flow-node__row rozie-flow-node__row--bottom';
        midRow.appendChild(leftCol);
        midRow.appendChild(body);
        midRow.appendChild(rightCol);
        box.appendChild(topRow);
        box.appendChild(midRow);
        box.appendChild(bottomRow);
        element.appendChild(box);
        for (const p of portEntries as any) {
          const zone = p.position === 'top' ? topRow : p.position === 'bottom' ? bottomRow : p.position === 'right' ? rightCol : leftCol;
          renderSocketInto(zone, node, p.side, p.key, p.position, socketDisposers, socketRemeasures);
        }
      }

      // emit per-node event helper handed to the slot scope so a consumer node body
      // can raise a custom event carrying its id (e.g. a delete button).
      const emit = (name: any, detail: any) => _onNodeActionRef.current && _onNodeActionRef.current({
        id,
        name,
        detail
      });
      const entry = {
        element,
        box,
        body,
        handle: null,
        bodyHandle: null,
        titleEl: null,
        bodyMoved: false,
        emit,
        socketDisposers,
        socketRemeasures
      };

      // ISSUE-8: watch THIS node's box for a size change. The unobserve rides
      // socketDisposers, which all three existing teardown sites already sweep
      // (cleanupElement, the portsAdded rebuild, and the component teardown), so a node that
      // is culled or rebuilt never leaves a live observation behind. Observing is a no-op
      // when the environment has no ResizeObserver (SSR / a bare jsdom) — the same
      // `typeof`-guard shape scheduleResizeFlush already uses for requestAnimationFrame.
      if (nodeResizeObserver.current) {
        boxEntries.set(box, entry);
        nodeResizeObserver.current.observe(box);
        socketDisposers.push(() => {
          try {
            nodeResizeObserver.current.unobserve(box);
          } catch (e: any) {}
        });
      }

      // ── RENDER-BY-TYPE: select the body by `node.type` ──────────────────────────
      // 1) the node's TYPE template (typeReg[type].bodyRenderer) — the primary path
      //    (41-03 <NodeType><template #body>); 2) the low-level `#node` portal slot
      //    (consumer switches on node.type itself — escape hatch); 3) default chrome.
      const typeSpec = meta.type != null ? _typeRegRef.current[meta.type] : null;
      if (typeSpec && typeof typeSpec.bodyRenderer === 'function') {
        // RENDER-BY-TYPE callback path. The <NodeType> cannot relocate its OWN <slot>
        // across the Lit shadow boundary (Wave-0 A3), so the PARENT projects the body
        // here from its own render scope: the type's registered bodyRenderer(host, scope)
        // mounts the type's `#body` portal INTO the engine `body` div (a FRESH render
        // root per node — no framework DOM relocation, the Phase-37 D-04 trap avoided).
        // nodeEntries must exist before the callback runs (bodyHostFor reads it), so
        // register first. The graph node's `data` flows in as scope → one template per
        // type renders every instance of that type.
        nodeEntries.set(id, entry);
        entry.bodyHandle = typeSpec.bodyRenderer(body, {
          node: meta,
          selected,
          emit
        });
        entry.bodyMoved = true;
        return;
      }
      if ((props.renderNode ?? props.slots?.["node"])) {
        // reactive multi-instance portal — one handle per node, re-rendered in
        // place on meta change (the MapLibre marker discipline). Low-level escape
        // hatch: the consumer switches on node.type inside the single `#node` slot.
        entry.handle = portals.node(body, {
          node: meta,
          selected,
          emit
        });
      } else {
        // default chrome: a title bar (the type name / data.label).
        const title = document.createElement('div');
        title.className = 'rozie-flow-node__title';
        title.textContent = chromeLabel;
        body.appendChild(title);
        entry.titleEl = title;
      }
      nodeEntries.set(id, entry);
    };

    // Render ONE socket into a zone and, crucially, EMIT its render signal so the
    // ConnectionPlugin + position watcher register it. `position` is the socket's visual
    // placement (left|right|top|bottom). For left/right the DOM is byte-identical to pre-F2
    // (the classic horizontal port row); top/bottom get a vertical port (socket above its
    // label) + a `--<position>` socket class so the socket straddles the matching edge.
    const renderSocketInto = (zone: any, node: any, side: any, key: any, position: any, socketDisposers: any, socketRemeasures: any) => {
      const port = (side === 'input' ? node.inputs : node.outputs)[key];
      if (!port) return;
      const vertical = position === 'top' || position === 'bottom';
      const row = document.createElement('div');
      row.className = 'rozie-flow-port rozie-flow-port--' + side + (vertical ? ' rozie-flow-port--vertical' : '');
      const socketEl = document.createElement('div');
      socketEl.className = 'rozie-flow-socket rozie-flow-socket--' + side + (vertical ? ' rozie-flow-socket--' + position : '');
      socketEl.setAttribute('data-testid', 'socket');
      const label = document.createElement('span');
      label.className = 'rozie-flow-port__label';
      label.textContent = port.label != null ? String(port.label) : key;

      // CLASSIC: inputs socket-first, outputs label-first (byte-identical to pre-F2).
      // VERTICAL: socket-first (the socket sits on the edge, label tucked inward).
      if (side === 'input' || vertical) {
        row.appendChild(socketEl);
        row.appendChild(label);
      } else {
        row.appendChild(label);
        row.appendChild(socketEl);
      }
      zone.appendChild(row);

      // LOAD-BEARING: announce the socket to the rest of the area's child plugins.
      // 'render' lets the ConnectionPlugin register the socket as a drag anchor.
      area.current.emit({
        type: 'render',
        data: {
          type: 'socket',
          side,
          key,
          nodeId: node.id,
          element: socketEl,
          payload: {
            socket: port.socket
          }
        }
      });
      // ALSO LOAD-BEARING (the socket-position contract): getDOMSocketPosition measures +
      // stores a socket's DOM position ONLY on a 'rendered' socket signal — the render-plugin
      // lifecycle's post-mount phase. Our vanilla pipe creates + appends the socket DOM
      // synchronously, so we fire 'rendered' right after 'render'. WITHOUT IT the position
      // store stays empty, every socketWatcher.listen() callback reads null, and NO
      // connection path (committed OR drag preview) is ever drawn.
      area.current.emit({
        type: 'rendered',
        data: {
          type: 'socket',
          side,
          key,
          nodeId: node.id,
          element: socketEl,
          payload: {
            socket: port.socket
          }
        }
      });
      // ISSUE-8: a re-measure closure for THIS socket — re-fires the SAME `rendered` signal
      // the line above emits, which is the only thing that makes getDOMSocketPosition
      // recalculate and re-store the position (and push it into every renderConnection
      // `socketWatcher.listen` callback, which redraws). Free — reuses the exact
      // side/key/node.id/socketEl/port.socket locals the two LOAD-BEARING emits already
      // need. Emitting only `rendered` and NOT `render` is deliberate: `render` is the
      // ConnectionPlugin's drag-anchor REGISTRATION, which must happen once per socket
      // element, whereas `rendered` is the measurement signal and is idempotent.
      socketRemeasures.push(() => {
        area.current.emit({
          type: 'rendered',
          data: {
            type: 'socket',
            side,
            key,
            nodeId: node.id,
            element: socketEl,
            payload: {
              socket: port.socket
            }
          }
        });
      });
      // ISSUE-6: register this socket for the incompatible-port hint. Free — reuses
      // the side/key/node.id/socketEl locals the two LOAD-BEARING emits above already
      // need. INSTANCE-keyed, non-reactive; see the socketReg comment at its declaration.
      socketReg.set(node.id + '::' + side + '::' + key, socketEl);
      socketDisposers.push(() => {
        area.current.emit({
          type: 'unmount',
          data: {
            element: socketEl
          }
        });
        // ISSUE-6 teardown: drop this socket from both registries so neither retains a
        // detached DOM element after node culling or remount (T-83-17).
        socketReg.delete(node.id + '::' + side + '::' + key);
        incompatibleMarked.delete(socketEl);
      });
    };

    // ── hand-written edge-type path generators (T1.2, D-01) ───────────────────────
    // `rete-render-utils` ships ONLY `classicConnectionPath` (bezier) + `loopConnectionPath`;
    // step/smoothstep/straight do NOT exist in any installed rete package, so they are
    // hand-written here matching React-Flow's `step|smoothstep|straight` semantics. Each is a
    // PURE `(start, end) → d-string` function over `{x,y}` graph-screen points; the `d` is
    // composed from numeric coords + literal SVG commands and written via setAttribute (never
    // innerHTML — no injection, T-44-02-2 accept). The default branch stays
    // `classicConnectionPath` → byte-identical bezier (pixel-baseline safe).
    // straight: a single line, no curvature.
    const straightPath = (s: any, e: any) => `M ${s.x} ${s.y} L ${e.x} ${e.y}`;
    // step: orthogonal HV-VH with a mid-X break.
    const stepPath = (s: any, e: any) => {
      const mx = (s.x + e.x) / 2;
      return `M ${s.x} ${s.y} L ${mx} ${s.y} L ${mx} ${e.y} L ${e.x} ${e.y}`;
    };
    // smoothstep: step with rounded corners (radius r, clamped to half the shorter leg).
    const smoothstepPath = (s: any, e: any, r = 8) => {
      const mx = (s.x + e.x) / 2;
      const dir = e.y >= s.y ? 1 : -1;
      const rr = Math.min(r, Math.abs(mx - s.x), Math.abs(e.y - s.y) / 2);
      return [`M ${s.x} ${s.y}`, `L ${mx - rr} ${s.y}`, `Q ${mx} ${s.y} ${mx} ${s.y + dir * rr}`, `L ${mx} ${e.y - dir * rr}`, `Q ${mx} ${e.y} ${mx + rr} ${e.y}`, `L ${e.x} ${e.y}`].join(' ');
    };

    // ── connection renderer ──
    // Mounts an <svg><path> and redraws it whenever either endpoint socket moves
    // (real connection) OR the dragged pointer moves (user drag-to-connect pseudo).
    //
    // A USER DRAG renders a *pseudo-connection* (rete-connection-plugin): the render
    // signal carries a literal pointer coordinate (`endPointer`/`data.end` when
    // dragging FROM an output, `startPointer`/`data.start` when dragging FROM an
    // input) alongside a payload with ONE DANGLING endpoint — `target:''`/
    // `targetInput:''` (output-side drag) or `source:''`/`sourceOutput:''`
    // (input-side drag). The dangling side has no socket to watch, so its coordinate
    // MUST come from the pointer; the live side stays watcher-driven. The
    // ConnectionPlugin re-emits this render on EVERY pointermove with a fresh pointer
    // — so the same pseudo element is re-rendered repeatedly and the dangling
    // coordinate must update in place (no SVG rebuild, no listener re-subscribe).
    const renderConnection = (element: any, connection: any, startPointer: any, endPointer: any) => {
      const id = connection.id;
      // A side is dangling when its node id OR its port key is empty/nullish.
      const srcDangling = !connection.source || !connection.sourceOutput;
      const tgtDangling = !connection.target || !connection.targetInput;

      // RE-RENDER of the SAME element (the pseudo on each pointermove): do NOT rebuild
      // the SVG or re-subscribe listeners (would leak) — just update the dangling
      // side's coordinate and redraw. This replaces the old unconditional early-return
      // that froze the preview line. For a REAL connection updatePointer is a no-op,
      // so a re-render of a committed edge is byte-for-byte the old early-return.
      const prev = connEntries.get(id);
      if (prev && prev.element === element) {
        prev.updatePointer(startPointer, endPointer);
        return;
      }
      element.innerHTML = '';
      element.classList.add('rozie-flow-connection');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'rozie-flow-connection__svg');

      // ── direction arrowhead (Win 3) ─────────────────────────────────────────────
      // A <defs><marker> in THIS connection's own <svg>, referenced by `marker-end` so
      // the triangle sits at the path END (the input socket — the path runs output→input,
      // so marker-end points INTO the target). The marker id is UNIQUE per connection
      // (`rozie-arrow-<id>`) so two edges' markers never collide on a shared document id
      // (url(#id) resolves to the first match otherwise). The def lives in the SAME
      // per-edge <svg> inside the SAME shadow root as the path, so url(#id) resolves
      // within that root — no cross-root reference (Lit-safe). markerUnits="userSpaceOnUse"
      // keeps a constant pixel size under the area zoom transform. Inline fill (the
      // `--rozie-flow-connection-stroke` token via flowToken(), default #64748b — matching
      // the connection stroke) is the cross-target-safe choice — no scoped-CSS / :root rule
      // needed for the marker DOM. The marker does NOT change the path `d`
      // or the socket geometry (the rete-flow-align cell stays green) — redraw() only
      // sets the head's `orient` and a `stroke-dasharray` that visually trims the last
      // ARROW_LEN of the stroke so the line meets the head without poking through it.
      const markerId = 'rozie-arrow-' + String(id);
      const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
      marker.setAttribute('id', markerId);
      // Sized in userSpaceOnUse (constant pixels under zoom). A 12×10 head reads
      // clearly at default zoom (the old 6×6 was barely visible). refX=12 sits the
      // TIP exactly at the path-end vertex (the socket); refY=5 centers it. `orient`
      // is recomputed per-redraw from the path's final-segment tangent, and the
      // visible stroke is trimmed back to the arrow base, so the head points along
      // the edge's actual approach AND the line meets it cleanly — see redraw().
      marker.setAttribute('markerWidth', '13');
      marker.setAttribute('markerHeight', '10');
      marker.setAttribute('refX', '12');
      marker.setAttribute('refY', '5');
      marker.setAttribute('orient', 'auto');
      marker.setAttribute('markerUnits', 'userSpaceOnUse');
      const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      arrow.setAttribute('class', 'rozie-flow-connection__arrow');
      arrow.setAttribute('d', 'M0,0 L12,5 L0,10 Z');
      arrow.setAttribute('fill', flowToken('--rozie-flow-connection-stroke', '#64748b'));
      marker.appendChild(arrow);
      defs.appendChild(marker);
      svg.appendChild(defs);
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('class', 'rozie-flow-connection__path');
      path.setAttribute('marker-end', 'url(#' + markerId + ')');
      svg.appendChild(path);

      // ── T1.1 edge-select listener (D-08) ─────────────────────────────────────────
      // Attach an IMPERATIVE pointerup listener on the engine-DOM <path> (NOT a template
      // `@` — the path is engine-created; NOT click — Rete swallows it; NOT pointerdown —
      // Rete stopPropagations it: the Phase-41 connector landmine, playbook §6a item 7).
      // Attached ONLY for COMMITTED edges — a drag-to-connect pseudo (either side dangling)
      // carries no stable id and must not be selectable. `selectEdge` reads the id back off
      // the closure (the committed connection.id == the graph connection id — conn.id =
      // spec.id at build), so it always matches what `writeBackConnectionRemoved` filters.
      // `.stop` keeps the pointerup from reaching the area's pan/background handling
      // beneath the path.
      //
      // quick-260803-s3m: the `selectable && !readonly` rule (which mirrors node delete)
      // moved from the ATTACH condition into the handler as a LIVE read — attaching per
      // render meant an edge drawn while selectable was false stayed permanently unclickable
      // even after the flag flipped back. Note the deliberate ordering: the gate returns
      // BEFORE `stopPropagation`, so a non-selectable canvas lets the pointerup reach the
      // area's background handling exactly as it did before. The `cursor: pointer` is now
      // unconditional (cosmetic only — cursors do not render in screenshots).
      if (!srcDangling && !tgtDangling) {
        path.style.cursor = 'pointer';
        path.addEventListener('pointerup', (e: any) => {
          if (_selectableRef.current === false || _readonlyRef.current === true) return;
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          _selectEdgeRef.current(connection.id, path);
        });
      }

      // ── per-edge label + styling (F3) ────────────────────────────────────────────
      // The consumer's connection spec ({ id, source, …, label?, stroke?, dashed? }) is kept
      // in connMeta keyed by id (the connection-side analog of nodeMeta). A committed edge
      // resolves its label/style here; a drag-preview pseudo (no committed id) has none.
      // Styling is applied as INLINE attributes (the arrowhead-marker discipline — engine DOM
      // carries no scope attr); a `label` renders an SVG <text> at the path midpoint (white
      // halo via paint-order for legibility over the line), repositioned in redraw().
      const emeta = connMeta.get(connection.id) || null;
      if (emeta) {
        if (emeta.stroke != null) {
          const s = String(emeta.stroke);
          path.setAttribute('stroke', s);
          arrow.setAttribute('fill', s);
        }
        if (emeta.dashed === true) path.setAttribute('stroke-dasharray', '7 5');
      }
      // ── resolved edge type (T1.2) ────────────────────────────────────────────────
      // The consumer-supplied `connection.type` selects a path generator. ALLOWLIST it
      // (`bezier|step|smoothstep|straight`); any other/absent value falls through to the
      // bezier default — no dynamic path-fn lookup keyed on the raw string, no eval
      // (T-44-02-1 mitigate). A dangling drag-preview pseudo has no committed connMeta
      // entry, so it stays bezier too.
      const rawType = emeta && emeta.type != null ? String(emeta.type) : 'bezier';
      const edgeType = rawType === 'step' || rawType === 'smoothstep' || rawType === 'straight' ? rawType : 'bezier';
      // ── ELK-routed edge (Phase 84, D-05) ─────────────────────────────────────────
      // Resolved ONCE per render (not per redraw — the route doesn't change between socket
      // moves). `emeta.waypoints` is already sanitized at norm() time, so this is a cheap
      // presence check, not a re-validation. When present and non-empty, redraw() below draws
      // a plain multi-segment polyline through the route instead of the edgeType dispatch;
      // when absent (every connection today, and any edge autoArrange() hasn't routed), the
      // existing four-way dispatch runs completely untouched — byte-identical to before this
      // phase, which is what keeps every existing pixel baseline valid.
      const route = emeta && Array.isArray(emeta.waypoints) && emeta.waypoints.length ? emeta.waypoints : null;
      // Arrowhead geometry (redraw): the head is oriented along the path's tangent
      // over its LAST `ARROW_LEN` (angled for a descending edge, aligned with where
      // the line actually meets the head — unlike the chord, which diverges from the
      // bezier's flattened end tangent), and the visible stroke is trimmed back to
      // the arrow base on SOLID edges so the line's width can't poke past the
      // tapering tip (the "square tip"). Dashed edges keep their pattern untrimmed.
      const ARROW_LEN = 12;
      const isDashed = !!(emeta && emeta.dashed === true);
      let labelEl: any = null;
      const edgeLabel = emeta && emeta.label != null ? String(emeta.label) : null;
      if (edgeLabel) {
        labelEl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        labelEl.setAttribute('class', 'rozie-flow-connection__label');
        labelEl.setAttribute('text-anchor', 'middle');
        labelEl.setAttribute('dominant-baseline', 'middle');
        labelEl.textContent = edgeLabel;
        svg.appendChild(labelEl);
      }
      element.appendChild(svg);
      let start: any = null;
      let end: any = null;
      const curvature = typeof _curvatureRef.current === 'number' ? _curvatureRef.current : 0.3;
      const redraw = () => {
        if (!start || !end) return;
        // ROUTE check FIRST (Phase 84, D-05): when autoArrange() wrote a route onto this
        // connection, draw a plain multi-segment polyline through it — matching ELK's own
        // routing style — using the socket-watcher start/end (NEVER ELK's own section
        // endpoints, which sit ~14px outside the node box per M2). Otherwise fall through
        // COMPLETELY UNCHANGED to the existing edgeType dispatch; default (bezier/unknown)
        // stays classicConnectionPath UNCHANGED → byte-identical bezier output, so this
        // fallthrough is what keeps every existing pixel baseline valid.
        const d = route ? waypointPathD(start, route, end) : edgeType === 'step' ? stepPath(start, end) : edgeType === 'smoothstep' ? smoothstepPath(start, end) : edgeType === 'straight' ? straightPath(start, end) : classicConnectionPath([start, end], curvature);
        path.setAttribute('d', d);
        // Orient the head and trim the visible stroke back to the arrow base (solid
        // edges) so the line meets the head without poking through the tip.
        // getTotalLength/getPointAtLength are SVGGeometryElement methods unavailable
        // in a non-rendering env (jsdom) → guard and fall back to orient='auto' / untrimmed.
        let pathLen = 0;
        try {
          pathLen = path.getTotalLength();
        } catch (e: any) {
          pathLen = 0;
        }
        if (pathLen > ARROW_LEN + 1) {
          // BACKWARD edge (target socket left of the source socket): the classic
          // bezier overshoots both control points, looping the curve into tight
          // u-turns right at the sockets, so a sampled local tangent is unstable and
          // the head curls. Use the path's TRUE end tangent (orient='auto' — the
          // horizontal entry into the input) for a stable, standard arrow. FORWARD
          // edges keep the final-ARROW_LEN tangent, which follows a descending edge
          // AND aligns with where the line meets the head.
          if (route) {
            // WR-01 (84-REVIEW.md): a routed edge's final leg into the port can legitimately
            // be shorter than ARROW_LEN — the arc-length walk below would then sample a
            // point BEFORE the route's final bend, cutting across the corner. Derive the
            // tangent directly from the route's own last segment instead; exact for any
            // final-leg length, and stable regardless of the backward/forward split below
            // (which only exists to route around the bezier's own u-turn instability — a
            // routed edge is drawn as a plain polyline and never u-turns like a bezier does).
            marker.setAttribute('orient', String(waypointArrowAngleDeg(route[route.length - 1], end)));
          } else if (end.x < start.x) {
            marker.setAttribute('orient', 'auto');
          } else {
            const tip = path.getPointAtLength(pathLen);
            const back = path.getPointAtLength(pathLen - ARROW_LEN);
            marker.setAttribute('orient', String(Math.atan2(tip.y - back.y, tip.x - back.x) * 180 / Math.PI));
          }
          if (!isDashed) path.setAttribute('stroke-dasharray', pathLen - ARROW_LEN + ' ' + pathLen);
        } else {
          marker.setAttribute('orient', 'auto');
          if (!isDashed) path.removeAttribute('stroke-dasharray');
        }
        if (labelEl) {
          // A waypointed edge's true midpoint is a point ALONG the polyline, not the chord
          // between its raw endpoints — using the chord would float the label off the
          // rendered line (Phase 84, D-05/FR-06). Gated on a route being present AND the
          // same pathLen guard already computed above; falls back to the chord midpoint
          // when pathLen is 0 (the non-rendering test-environment case, e.g. jsdom). When NO
          // route is present the two attribute writes stay EXACTLY as before — making this
          // unconditional would move the label on every existing labelled edge and invalidate
          // pixel baselines for no benefit.
          if (route && pathLen > 0) {
            const mid = path.getPointAtLength(pathLen / 2);
            labelEl.setAttribute('x', String(mid.x));
            labelEl.setAttribute('y', String(mid.y));
          } else {
            labelEl.setAttribute('x', String((start.x + end.x) / 2));
            labelEl.setAttribute('y', String((start.y + end.y) / 2));
          }
        }
      };

      // Seed the DANGLING side's coordinate from the pointer FIRST — socketWatcher
      // .listen() synchronously replays the current socket snapshot on subscribe, so
      // seeding before subscribing the live side means redraw() already has the
      // dangling coordinate and the preview line draws immediately on the first render.
      if (srcDangling && startPointer) start = startPointer;
      if (tgtDangling && endPointer) end = endPointer;

      // LIVE endpoints stay watcher-driven (exactly as before the fix — committed
      // connections behave byte-for-byte). DANGLING endpoints subscribe NO listener
      // (it would never fire — there is no socket); their coordinate is the pointer.
      let un1: any = null;
      let un2: any = null;
      if (!srcDangling) un1 = socketWatcher.current.listen(connection.source, 'output', connection.sourceOutput, (p: any) => {
        start = p;
        redraw();
      });
      if (!tgtDangling) un2 = socketWatcher.current.listen(connection.target, 'input', connection.targetInput, (p: any) => {
        end = p;
        redraw();
      });

      // Update only the DANGLING side(s) from a fresh pointer on each subsequent
      // render call. For a REAL connection (neither side dangling) this is a no-op,
      // so committed connections never have a pointer override and keep behaving
      // exactly as before.
      const updatePointer = (sp: any, ep: any) => {
        let moved = false;
        if (srcDangling && sp) {
          start = sp;
          moved = true;
        }
        if (tgtDangling && ep) {
          end = ep;
          moved = true;
        }
        if (moved) redraw();
      };

      // Draw once now: a pseudo seeded with an initial pointer (+ its live side
      // already replayed) draws immediately; a real connection whose sockets are
      // already known also draws (idempotent — same `d` the listeners just set).
      redraw();
      connEntries.set(id, {
        element,
        updatePointer,
        dispose: () => {
          try {
            un1 && un1();
          } catch (e: any) {}
          try {
            un2 && un2();
          } catch (e: any) {}
        }
      });
    };

    // ── unmount cleanup (keyed by the engine element area hands back) ──
    const cleanupElement = (element: any) => {
      for (const [id, entry] of nodeEntries as any) {
        if (entry.element === element) {
          if (entry.handle) entry.handle.dispose();
          if (entry.bodyHandle && entry.bodyHandle.dispose) {
            try {
              entry.bodyHandle.dispose();
            } catch (e: any) {}
          }
          for (const d of entry.socketDisposers as any) {
            try {
              d();
            } catch (e: any) {}
          }
          nodeEntries.delete(id);
          return;
        }
      }
      for (const [id, entry] of connEntries as any) {
        if (entry.element === element) {
          entry.dispose();
          connEntries.delete(id);
          return;
        }
      }
    };

    // Resolve a single port's TYPE for the validation pipe: look up the live node's
    // `type` (via nodeMeta) then the portReg entry keyed `type::side::key`. Returns the
    // portType string or null (null on either side ⇒ no type constraint ⇒ allow). DEFINED
    // HERE (inside $onMount) — NOT at top level — so its $data.portReg read lowers on React
    // to the live `_portRegRef.current` rather than a stale-empty closure snapshot captured
    // when this once-only mount effect first ran (the cross-type-reject-didn't-fire bug).
    const portTypeOf = (nodeId: any, side: any, key: any) => {
      const meta = nodeMeta.get(nodeId);
      if (!meta || meta.type == null || key == null) return null;
      const entry = _portRegRef.current[meta.type + '::' + side + '::' + key];
      return entry ? entry.portType : null;
    };

    // ISSUE-6: clear the incompatible-port hint. Empty-set fast path so an idle handler
    // costs nothing. Removing the class from an element that has since been detached is
    // harmless, so no liveness check is needed.
    clearIncompatibleSockets.current = () => {
      // WR-03: always clear the active-pick record, even on the empty-set fast path
      // below — a pick that marked nothing (validateTypes off, untyped source) is
      // still an active pick until this fires, and a stale record would make a
      // later portsAdded rebuild re-mark against a pick that has already ended.
      activePick.current = null;
      if (incompatibleMarked.size === 0) return;
      for (const el of incompatibleMarked as any) el.classList.remove('rozie-flow-socket--incompatible');
      incompatibleMarked.clear();
    };

    // ISSUE-6 (D-10/D-12/D-13): mark every type-mismatched, opposite-side socket on an
    // OTHER node as incompatible. Clears first — a re-pick while a previous marking is
    // still live must not accumulate.
    markIncompatibleSockets.current = (pickedNodeId: any, pickedSide: any, pickedKey: any) => {
      clearIncompatibleSockets.current();
      // WR-03: record the pick AFTER clearIncompatibleSockets (which just reset it to
      // null) so a portsAdded reconcile mid-gesture can re-invoke this exact call —
      // see the reconcileNodesPass portsAdded branch below.
      activePick.current = {
        nodeId: pickedNodeId,
        side: pickedSide,
        key: pickedKey
      };
      // With automatic validation off, a type-mismatched drop is ALLOWED — dimming
      // would misrepresent what will actually happen, so nothing is marked at all.
      if (_validateTypesRef.current === false) return;
      const pickedType = portTypeOf(pickedNodeId, pickedSide, pickedKey);
      // An untyped source imposes no constraint, matching the validateTypes rule.
      if (pickedType == null) return;
      const oppositeSide = pickedSide === 'output' ? 'input' : 'output';
      for (const [regKey, el] of socketReg as any) {
        const sep1 = regKey.indexOf('::');
        const sep2 = regKey.indexOf('::', sep1 + 2);
        const nodeId = regKey.slice(0, sep1);
        const side = regKey.slice(sep1 + 2, sep2);
        const key = regKey.slice(sep2 + 2);
        // D-12: other nodes only — a same-node socket is structurally not a target,
        // not "incompatible", so dimming it is noise.
        if (nodeId === pickedNodeId) continue;
        // D-12: opposite side only — same-side sockets are never targets either.
        if (side !== oppositeSide) continue;
        const candidateType = portTypeOf(nodeId, side, key);
        // A null candidate type imposes no constraint, matching the validateTypes rule.
        if (candidateType == null) continue;
        if (candidateType !== pickedType) {
          el.classList.add('rozie-flow-socket--incompatible');
          incompatibleMarked.add(el);
        }
      }
      // D-13: the consumer's canConnect predicate is DELIBERATELY never invoked here —
      // it can have side effects and arbitrary cost, and running it once per socket on
      // every pick would multiply both. The marking path is type-only; that predicate
      // still runs once, at connectioncreate, via the existing gate below.
    };

    // ─── connection-validation gate (D2/D3 — typed-socket validation + override) ──
    // Cancels Rete's cancellable `connectioncreate` pre-event when the connection is
    // rejected. TWO independent reject paths, both surfacing `connection-rejected`:
    //   1. AUTOMATIC typed validation (`:validate-types`, default ON, D3 option a):
    //      resolve src/tgt port TYPE from the per-TYPE port schema (via each endpoint
    //      node's `type`); if both are non-null and UNEQUAL → reject. A null on either
    //      side (untyped port / unknown type) imposes no constraint → allow.
    //   2. `canConnect` OVERRIDE (Phase-40 contract, SURVIVES): a consumer custom rule;
    //      runs IN ADDITION to (after) the automatic check; returning false rejects.
    // Each path TAGS its `connection-rejected` payload with a `reason` discriminator
    // ('type-mismatch' | 'can-connect', quick-260803-qwh) so the consumer knows WHICH rule
    // rejected. The tag goes on a FRESH payload object at each site — never mutated onto the
    // shared `conn`, which is also handed to the consumer's `canConnect` predicate BEFORE the
    // reason is known.
    // Cancelling makes editor.addConnection return false WITHOUT pushing the connection
    // or emitting `connectioncreated` — no ghost edge, no `connection-created`. Gates
    // drag-to-connect, imperative addConnection, and reconcile uniformly. Both predicates
    // are PURE (no $data write / engine call) — reads only. The block (return undefined)
    // stays UNCONDITIONAL so rejection is enforced on every path; only the EMIT is
    // echo-guarded, and the guard distinguishes WHICH programmatic path is running:
    //   - props-driven RECONCILE stays suppressed — an edge in the bound graph that the
    //     rule would reject is not a user-facing rejection, it is our own pass echoing
    //     back (mirrors connection-created/connection-removed).
    //   - the imperative $expose'd addConnection() verb DOES emit (`imperativeAdd`). The
    //     consumer called it deliberately, on that tick, with those endpoints; swallowing
    //     the rejection left it invisible on all three channels at once (the verb also
    //     returned a truthy id — fixed in quick 260827-mtu). The reason discriminator is
    //     resolved HERE, at the rule that rejected, and never re-derived by the caller.
    editor.current.addPipe((context: any) => {
      if (!context || typeof context !== 'object' || !('type' in context)) return context;
      if (context.type === 'connectioncreate') {
        const c = context.data;
        // ClassicPreset.Connection fields: { id, source, sourceOutput, target, targetInput }.
        // Same shape as serializeConn minus the engine-assigned `id` (never created).
        const conn = {
          source: c.source,
          sourceOutput: c.sourceOutput,
          target: c.target,
          targetInput: c.targetInput
        };
        // 1. AUTOMATIC typed validation (default ON; opt out via :validate-types="false").
        if (_validateTypesRef.current !== false) {
          const srcType = portTypeOf(c.source, 'output', c.sourceOutput);
          const tgtType = portTypeOf(c.target, 'input', c.targetInput);
          if (srcType != null && tgtType != null && srcType !== tgtType) {
            if (!programmatic.current || imperativeAdd.current) _onConnectionRejectedRef.current && _onConnectionRejectedRef.current({
              ...conn,
              reason: 'type-mismatch'
            });
            return undefined; // ← CANCEL: type mismatch
          }
        }
        // 2. canConnect OVERRIDE (Phase-40 contract — custom rule, in addition).
        if (typeof _canConnectRef.current === 'function' && _canConnectRef.current(conn) === false) {
          if (!programmatic.current || imperativeAdd.current) _onConnectionRejectedRef.current && _onConnectionRejectedRef.current({
            ...conn,
            reason: 'can-connect'
          });
          return undefined; // ← CANCEL: Signal.emit halts, addConnection returns false
        }
      }
      return context;
    });

    // ─── forward engine events (echo-guarded via `programmatic`) ───────────────
    editor.current.addPipe((context: any) => {
      if (!context || typeof context !== 'object' || !('type' in context)) return context;
      if (context.type === 'connectioncreated') {
        // keep engine truth in sync so reconcile diffs correctly — a user-drawn
        // connection (auto id) must register here or the next graph pass re-adds it.
        connInstances.set(context.data.id, context.data);
        if (!programmatic.current) {
          // WRITE-BACK: append the new connection into a fresh graph object (D4).
          _writeBackConnectionCreatedRef.current(context.data);
          // keep the discrete event too (back-compat).
          _onConnectionCreatedRef.current && _onConnectionCreatedRef.current(serializeConn(context.data));
        }
      } else if (context.type === 'connectionremoved') {
        connInstances.delete(context.data.id);
        connMeta.delete(context.data.id);
        if (!programmatic.current) {
          // WRITE-BACK: filter the removed connection out of a fresh graph object (D4).
          _writeBackConnectionRemovedRef.current(context.data.id);
          _onConnectionRemovedRef.current && _onConnectionRemovedRef.current({
            id: context.data.id
          });
        }
      }
      return context;
    });
    area.current.addPipe((context: any) => {
      if (!context || typeof context !== 'object' || !('type' in context)) return context;
      if (context.type === 'nodepicked') {
        _onNodePickedRef.current && _onNodePickedRef.current({
          id: context.data.id
        });
        // T1.3 — pointer-DOWN: stash the PRE-drag graph snapshot (before any movement). It
        // is committed to history on the first `nodetranslated` (only if a drag follows;
        // gated on !programmatic + history). A re-pick mid-drag won't overwrite a live one.
        if (!programmatic.current && _historyRef.current !== false && !dragGestureActive.current) {
          pendingDragSnapshot.current = _snapshotCurrentRef.current();
        }
        // Win 2: a pick changed the selection — surface @selection-change after the
        // engine's awaited select() for THIS pick has flushed the selector entities.
        _scheduleSelectionEmitRef.current();
      } else if (context.type === 'pointerup') {
        // Win 2: AreaExtensions.selectableNodes UNSELECTS all on a click-like background
        // pointerUP (its `twitch < 4` deselect — NOT on pointerdown, verified against
        // rete-area-plugin's selectable pipe). Its unselectAll() is async and its pipe
        // runs before ours, so recompute AFTER its awaited unselectAll() flushes (the
        // microtask + rAF schedule). The dedup makes a no-op when nothing changed (e.g. a
        // pointerup that ended a node pick — already surfaced by the nodepicked branch).
        _scheduleSelectionEmitRef.current();
        // T1.3 — a pointerup ends any in-progress drag gesture, so the NEXT drag pushes a
        // fresh history snapshot (one gesture = one undo step, D-03). Drop any stashed
        // pre-drag snapshot that was never committed (a pick with no drag).
        dragGestureActive.current = false;
        pendingDragSnapshot.current = null;
        // T1.1: a background pointerup (anywhere not on a connection path) clears the edge
        // selection — UNLESS this same gesture just selected an edge (the path's own
        // pointerup ran in the same tick and raised `edgeClickGuard`; the guard self-resets
        // on the next microtask). Mirrors the node selectable's click-to-deselect.
        if (!edgeClickGuard.current && selectedConnId.current != null) clearEdgeSelection();
      } else if (context.type === 'nodetranslated') {
        if (!programmatic.current) {
          const id = context.data.id;
          const pos = context.data.position;
          const meta = nodeMeta.get(id);
          if (meta) {
            meta.x = pos.x;
            meta.y = pos.y;
          }
          // T1.3 — commit ONE history snapshot per drag gesture, at its FIRST translate:
          // the pre-move snapshot stashed on nodepicked (a drag truly happened now, not just
          // a pick). dragGestureActive holds until the drag-ending pointerup resets it, so a
          // continuous drag = ONE undo step (D-03).
          if (!dragGestureActive.current) {
            dragGestureActive.current = true;
            if (pendingDragSnapshot.current) {
              _pushHistorySnapshotRef.current(pendingDragSnapshot.current);
              pendingDragSnapshot.current = null;
            }
          }
          // WRITE-BACK (coalesced): accumulate the latest position for this node and
          // flush ONE fresh graph object per animation frame (Pitfall 2 — the drag
          // storm). The discrete `node-moved` emit stays per-translate (back-compat).
          pendingDragPositions.set(id, {
            x: pos.x,
            y: pos.y
          });
          _scheduleDragFlushRef.current();
          _onNodeMovedRef.current && _onNodeMovedRef.current({
            id,
            x: pos.x,
            y: pos.y
          });
        }
        // a node moved → its minimap rect moves (works during a programmatic translate too).
        if (scheduleMinimapRedraw.current) scheduleMinimapRedraw.current();
        // T2.8 — the selected node moved → re-track its toolbar overlay (no-op if off).
        if (scheduleToolbarTrack.current) scheduleToolbarTrack.current();
        // Phase 74-03 — the resized/selected node moved → re-track its handles.
        if (scheduleResizerTrack.current) scheduleResizerTrack.current();
      } else if (context.type === 'translated') {
        _onTranslatedRef.current && _onTranslatedRef.current({
          x: context.data.position.x,
          y: context.data.position.y
        });
        // the viewport window moved → redraw the minimap viewport rect + mask.
        if (scheduleMinimapRedraw.current) scheduleMinimapRedraw.current();
        // T2.8 — a pan shifts the node's screen rect → re-track the toolbar (no-op if off).
        if (scheduleToolbarTrack.current) scheduleToolbarTrack.current();
        // Phase 74-03 — a pan shifts the tracked node's screen rect → re-track the handles.
        if (scheduleResizerTrack.current) scheduleResizerTrack.current();
      } else if (context.type === 'zoomed') {
        if (!programmatic.current) {
          const k = area.current.area.transform.k;
          if (k !== _zoomRef.current) setZoom(k);
        }
        // the viewport window resized (zoom) → redraw the minimap viewport rect + mask.
        if (scheduleMinimapRedraw.current) scheduleMinimapRedraw.current();
        // T2.8 — a zoom changes the node's screen rect/size → re-track the toolbar (no-op if off).
        if (scheduleToolbarTrack.current) scheduleToolbarTrack.current();
        // Phase 74-03 — a zoom changes the tracked node's screen rect/size → re-track the handles.
        if (scheduleResizerTrack.current) scheduleResizerTrack.current();
      } else if (context.type === 'contextmenu') {
        // suppress the native browser menu over the canvas; surface a hook instead.
        const ev = context.data.event;
        ev.preventDefault();
        // DEDUPE per native event (see `lastContextMenuEvent`): a node/connection right-click
        // bubbles into the container listener too, so rete emits the specific signal AND a
        // generic `context: 'root'` one for the SAME event. Keep the first (most specific).
        if (ev !== lastContextMenuEvent.current) {
          lastContextMenuEvent.current = ev;
          const ctx = context.data.context;
          _onContextMenuRef.current && _onContextMenuRef.current({
            id: ctx && ctx.id ? ctx.id : null
          });
        }
      }
      return context;
    });

    // ─── quick-260803-s3m — THE RUNTIME-REACTIVE INTERACTION GATE ────────────────────
    // ONE persistent pipe that makes `selectable` / `readonly` / `pannable` / `zoomable` /
    // `snapGrid` LIVE. Every one of them used to be applied once in $onMount (a
    // construction-time `if`, an irreversible setDragHandler(null), a one-shot snapGrid
    // install), so flipping any of them after mount did nothing. Here they are read fresh
    // on EVERY event and enforced by VETO — returning `undefined` from a pipe halts the
    // signal (rete's Signal.emit walks pipes in registration order and `return`s the moment
    // one yields undefined), and rete's own engine is built for exactly this: Area.translate,
    // Area.zoom and NodeView.translate each AWAIT their guard emit and abort on a falsy
    // result WITHOUT touching the transform and WITHOUT emitting the past-tense signal.
    //
    // REGISTRATION POSITION IS LOAD-BEARING (pipe order == registration order):
    //   - AFTER `simpleNodesOrder` — or a pick under `selectable=false` would stop z-raising
    //     the node, a regression for the legal `selectable=false, readonly=false` drag case.
    //   - AFTER the wrapper's own `nodepicked` branch (just above) — or a vetoed pick would
    //     silently lose `@node-picked` AND `pendingDragSnapshot`, killing the per-gesture
    //     undo entry for drags under `selectable=false`.
    //   - BEFORE `selectableNodes` (installed immediately below, moved down from its old
    //     construction-time home) — or the pick has already happened and the veto lands too
    //     late.
    // All three hold simultaneously only here. Do not move it.
    area.current.addPipe((context: any) => {
      if (!context || typeof context !== 'object' || !('type' in context)) return context;
      // THE ECHO GUARD, FIRST. Every programmatic viewport/node write in this wrapper is
      // wrapped in `programmatic++ … finally programmatic--`, and NO user gesture is — so
      // this single line keeps zoomTo / zoomToFit / setCenter / setViewport / autoArrange /
      // the graph reconcile / fitOnMount / undo-redo restore / the MiniMap pointer-pan
      // working unchanged under every "off" flag. Without it, `:pannable=false` would also
      // break `setCenter`, which is NOT what the prop means.
      if (programmatic.current) return context;
      if (context.type === 'nodepicked') {
        // selection off (either flag — readonly KEEPS its shipped coupling to selection):
        // halt before AreaExtensions.selectableNodes' own `nodepicked` branch runs its
        // core.pick + select.
        if (_selectableRef.current === false || _readonlyRef.current === true) return undefined;
      } else if (context.type === 'nodetranslate') {
        // readonly: no node drag at all (NodeView.translate returns false — the element
        // transform is never written and `nodetranslated` never fires, so there is also no
        // write-back into the bound graph).
        if (_readonlyRef.current === true) return undefined;
        // snap-to-grid, inlined from AreaExtensions.snapGrid (which cannot be made
        // reactive — see the note at its old install site). A FRESH context object,
        // mirroring the extension's own spread shape; never an in-place mutation.
        const size = _snapGridRef.current;
        if (typeof size === 'number' && size > 0) {
          const p = context.data.position;
          return {
            ...context,
            data: {
              ...context.data,
              position: {
                x: Math.round(p.x / size) * size,
                y: Math.round(p.y / size) * size
              }
            }
          };
        }
      } else if (context.type === 'translate') {
        // pannable: refuse the viewport pan (Area.translate returns false without touching
        // `transform` and without emitting `translated`).
        if (_pannableRef.current === false) return undefined;
      } else if (context.type === 'zoom') {
        // zoomable: refuse the wheel/pinch zoom (Area.zoom returns without touching
        // `transform` and without emitting `zoomed`). Note Area.zoom adjusts transform.x/y
        // for the zoom origin directly, without emitting `translate` — so a `pannable` veto
        // does not block zoom-origin panning, exactly as setDragHandler(null) did not.
        if (_zoomableRef.current === false) return undefined;
        // rete-resize-dblclick-zoom — AreaPlugin's built-in Zoom class installs its OWN
        // dblclick-to-zoom (k *= 1.4) on the area container (rete-area-plugin's Zoom.dblclick,
        // `container.addEventListener('dblclick', ...)`), tagging the resulting guard context
        // `source: 'dblclick'`. This is NOT a documented FlowCanvas feature — rete.md scopes
        // zoom to scroll/pinch, the Controls overlay, and the zoomTo/zoomToFit/setViewport
        // handle verbs; nowhere is double-click-to-zoom mentioned — and it collides with the
        // D-08 resize-handle double-click-to-reset gesture: double-clicking a handle to reset
        // a node's size ALSO rescaled the whole graph under the pointer.
        //
        // Vetoing THIS event through rete's own zoom guard (returning undefined here makes
        // Area.zoom() bail out before touching `transform`, exactly like the zoomable===false
        // veto above) is the only fix that is correct on all 6 targets. The alternative —
        // swallowing the native `dblclick` DOM event on each handle with a
        // `@dblclick.stop.prevent` template listener — was tried and reliably suppresses the
        // zoom on Vue/Angular/Lit but NOT on React/Svelte/Solid: those three DELEGATE the
        // `dblclick` event type (React's root-level synthetic dispatch; Svelte 5's compiler
        // `DELEGATED_EVENTS` list; Solid's `DelegatedEvents` set — both explicitly include
        // `'dblclick'`), attaching ONE listener far up the tree and re-walking the DOM
        // internally. rete's Zoom class attaches its listener with a plain, undelegated
        // `container.addEventListener('dblclick', ...)`, so on those three targets the real
        // native event has ALREADY bubbled through — and fired — that ancestor listener
        // before the framework's delegated dispatcher ever invokes our handler; calling
        // `stopPropagation()` there is structurally too late. Vue/Angular/Lit attach a true
        // native listener directly on the element (Vue's `.stop`/`.prevent` compile to native
        // pass-through; Angular's `(dblclick)=` and Lit's `@dblclick=` both call
        // `addEventListener` on the element itself), so it happened to work there — by
        // accident of each target's event architecture, not by anything the emitter could fix
        // per-target. Going through rete's own pipe sidesteps the DOM event entirely, so it
        // is uniform across all 6 and leaves the D-08 pointerup-timing reset (which never
        // touches `dblclick` at all) completely untouched.
        if (context.data && context.data.source === 'dblclick') return undefined;
      }
      return context;
    });

    // ── selection (selectableNodes), relocated here from its old construction-time home ──
    // Capture the returned handle ({ select(id, accumulate), unselect(id) }) so the T2.4
    // marquee can PROGRAMMATICALLY select each intersecting node (select(id, true) =
    // accumulate). quick-260803-s3m: the handle is now ALWAYS non-null — selection is gated
    // per-pick by the live gate pipe above, not by whether this ever installed. So the
    // $expose verbs (`selectNode` / `selectAll` / `clearSelection`) no longer no-op merely
    // because the canvas happened to MOUNT with `selectable=false`, and the marquee branch
    // no longer has to defend against a null handle for that reason.
    // `accumulateOnCtrl` stays construction-time — it is not one of the five live props.
    selector.current = AreaExtensions.selector();
    nodeSelectApi.current = AreaExtensions.selectableNodes(area.current, selector.current, {
      accumulating: _accumulateOnCtrlRef.current ? AreaExtensions.accumulateOnCtrl() : {
        active: () => false
      }
    });

    // ─── reconciler off the bound graph, bridged to the top-level $watch ──────────
    // Nodes come ONLY from `$props.graph.nodes` (the single source of truth, D1/D2);
    // sockets come from each node's TYPE port schema (portReg keyed `type::side::key`).
    // A port-schema change ($data.portReg, when a <Port> registers late on Lit) ALSO
    // drives this reconcile so a node whose type just gained ports re-renders. An
    // imperative $expose addNode (provenance NOT in lastPropNodeIds) survives the reaper.
    // Wrapped by reconcileNodes (below) with a re-entrancy guard so two passes never
    // race the engine (the Lit "cannot find node" fix).
    const reconcileNodesPass = async () => {
      if (!editor.current || !area.current) return;
      const graphNodes = Array.isArray(_graphRef.current && _graphRef.current.nodes) ? _graphRef.current.nodes : [];
      const want = [];
      programmatic.current++;
      try {
        for (const spec of graphNodes as any) {
          if (!spec || spec.id == null) continue;
          want.push(spec.id);
          nodeMeta.set(spec.id, spec);
          let node = nodeInstances.get(spec.id);
          if (!node) {
            node = _buildNodeRef.current(spec, _portRegRef.current);
            nodeInstances.set(spec.id, node);
            await editor.current.addNode(node);
            await area.current.translate(spec.id, {
              x: spec.x || 0,
              y: spec.y || 0
            });
          } else {
            // Sync any ports this node's TYPE gained AFTER the node was first built —
            // a nested <Port>'s addTypePort can land after reconcileNodes already
            // created the node (the node registered before its ports on some targets,
            // or a <Port> registered late on Lit). buildNode only runs for NEW nodes,
            // so add the missing inputs/outputs onto the live instance here from the
            // TYPE schema, then re-render.
            let portsAdded = false;
            const {
              inputs: wantIn,
              outputs: wantOut
            } = _portSchemaForTypeRef.current(spec.type, _portRegRef.current);
            for (const inp of wantIn as any) {
              if (!inp || inp.key == null || node.inputs[inp.key]) continue;
              node.addInput(inp.key, new ClassicPreset.Input(SOCKET, inp.label, inp.multiple === true));
              portsAdded = true;
            }
            for (const out of wantOut as any) {
              if (!out || out.key == null || node.outputs[out.key]) continue;
              node.addOutput(out.key, new ClassicPreset.Output(SOCKET, out.label, out.multiple !== false));
              portsAdded = true;
            }
            const view = area.current.nodeViews.get(spec.id);
            if (view && spec.x != null && spec.y != null && (view.position.x !== spec.x || view.position.y !== spec.y)) {
              await area.current.translate(spec.id, {
                x: spec.x,
                y: spec.y
              });
            }
            if (portsAdded) {
              // renderNode's in-place branch deliberately leaves existing sockets
              // untouched; to render the NEW sockets, drop this node's render entry so
              // area.update takes the fresh-build path (re-runs buildSocketRow + re-
              // emits the socket render signals the ConnectionPlugin/watcher need). The
              // render-by-type body host is re-projected by the type's bodyRenderer
              // (mounts a fresh portal root into the same host — idempotent).
              const entry = nodeEntries.get(spec.id);
              if (entry) {
                if (entry.handle) entry.handle.dispose();
                if (entry.bodyHandle && entry.bodyHandle.dispose) {
                  try {
                    entry.bodyHandle.dispose();
                  } catch (e: any) {}
                }
                for (const d of entry.socketDisposers as any) {
                  try {
                    d();
                  } catch (e: any) {}
                }
                nodeEntries.delete(spec.id);
              }
            }
            await area.current.update('node', spec.id);
            // a port change must re-run connections — an edge that was skipped because
            // its endpoint port didn't exist yet can now be drawn.
            if (portsAdded && reconcileConnections.current) await reconcileConnections.current();
            // WR-03: the block above just disposed this node's socketDisposers (each
            // of which does incompatibleMarked.delete(socketEl), :1849-1850ish) and
            // rebuilt its sockets via area.update — fresh DOM that never carries
            // rozie-flow-socket--incompatible. If a connection pick is STILL active
            // (activePick set on connectionpick, cleared on every existing abort
            // path — see its declaration), re-run the SAME marking pass now so a
            // still-genuinely-incompatible socket on this node keeps its dim state
            // for the rest of the gesture instead of silently un-marking. This runs
            // SYNCHRONOUSLY within this same async reconcile pass (not deferred to a
            // later reactive flush), so it is not the cross-flush suppress-flag
            // antipattern — it re-derives the mark from the SAME activePick record
            // markIncompatibleSockets itself maintains, not a flag read out-of-band.
            if (portsAdded && activePick.current && markIncompatibleSockets.current) {
              markIncompatibleSockets.current(activePick.current.nodeId, activePick.current.side, activePick.current.key);
            }
          }
        }
        // remove dropped GRAPH-managed nodes (+ their connections) — imperatively added
        // nodes (NOT in lastPropNodeIds) survive (the power-user escape hatch).
        const tracked = new Set(lastPropNodeIds.current);
        for (const id of tracked as any) {
          if (!want.includes(id) && nodeInstances.has(id)) {
            for (const c of editor.current.getConnections() as any) {
              if (c.source === id || c.target === id) await editor.current.removeConnection(c.id);
            }
            await editor.current.removeNode(id);
            nodeInstances.delete(id);
            nodeMeta.delete(id);
          }
        }
        lastPropNodeIds.current = want;
      } finally {
        programmatic.current--;
      }
    };

    // Re-entrancy-guarded entry point. If a pass is already running, mark a re-run and
    // return — the in-flight pass loops until no further request is pending. Serializing
    // overlapping reconciles is what stops the Lit async-context cascade from racing the
    // engine into "cannot find node" (which otherwise aborts the declarative graph build).
    reconcileNodes.current = async () => {
      if (reconcileNodesRunning.current) {
        reconcileNodesPending.current = true;
        return;
      }
      reconcileNodesRunning.current = true;
      try {
        do {
          reconcileNodesPending.current = false;
          await reconcileNodesPass();
        } while (reconcileNodesPending.current);
      } finally {
        reconcileNodesRunning.current = false;
      }
    };
    reconcileConnections.current = async () => {
      if (!editor.current) return;
      // Edges come ONLY from the bound graph's `connections` (the single source of
      // truth — declarative <Connection> children are gone). Normalize id-defaulting
      // (a connection authored without an id gets a stable derived id) so an edge the
      // canvas wrote back (carrying the engine id) and a hand-authored edge dedup.
      const graphConns = Array.isArray(_graphRef.current && _graphRef.current.connections) ? _graphRef.current.connections : [];
      const norm = (spec: any) => {
        if (!spec || spec.source == null || spec.target == null) return null;
        const srcOut = spec.sourceOutput != null ? spec.sourceOutput : 'out';
        const tgtIn = spec.targetInput != null ? spec.targetInput : 'in';
        const id = spec.id != null ? spec.id : `${spec.source}:${srcOut}->${spec.target}:${tgtIn}`;
        // carry the optional per-edge label/style (F3) — and now the optional auto-layout
        // ROUTE (Phase 84, D-01) — through to connMeta → renderConnection, the same way.
        // sanitizeWaypoints defends against a consumer-authored graph pushing malformed
        // geometry into the render path (null unless every entry is a finite {x,y}).
        return {
          id,
          source: spec.source,
          sourceOutput: srcOut,
          target: spec.target,
          targetInput: tgtIn,
          label: spec.label,
          stroke: spec.stroke,
          dashed: spec.dashed,
          type: spec.type,
          waypoints: sanitizeWaypoints(spec.waypoints)
        };
      };
      // cheap style signature so a label/style/type/ROUTE change on an EXISTING edge re-renders
      // it. waypointsSignature MUST be included here (Phase 84, D-05 — the highest-risk single
      // line in this phase): omitting the route from this string means autoArrange() writes a
      // correct route into the model while this signature stays unchanged for every PRE-EXISTING
      // edge, so the `changed` gate below never trips and the canvas keeps drawing the OLD path —
      // the exact silent no-op this phase exists to avoid.
      const edgeStyleSig = (s: any) => s ? String(s.label) + '|' + String(s.stroke) + '|' + String(s.dashed) + '|' + String(s.type) + '|' + waypointsSignature(s.waypoints) : '';
      const merged = graphConns.map(norm).filter(Boolean);
      const want = [];
      programmatic.current++;
      try {
        for (const spec of merged as any) {
          if (!spec || spec.id == null) continue;
          want.push(spec.id);
          if (connInstances.has(spec.id)) {
            // existing edge — relabel/restyle in place if its label/style changed (the
            // controlled-graph expectation: edit the bound graph → see the change). Drop the
            // render entry so area.update takes the fresh-build path (re-applies label/style).
            const changed = edgeStyleSig(connMeta.get(spec.id)) !== edgeStyleSig(spec);
            connMeta.set(spec.id, spec);
            if (changed) {
              const entry = connEntries.get(spec.id);
              if (entry) {
                entry.dispose();
                connEntries.delete(spec.id);
              }
              await area.current.update('connection', spec.id);
            }
            continue;
          }
          const sourceNode = nodeInstances.get(spec.source);
          const targetNode = nodeInstances.get(spec.target);
          if (!sourceNode || !targetNode) {
            _queueConnWarnRef.current(spec.id, `connection "${spec.id}": endpoint node "${!sourceNode ? spec.source : spec.target}" not found.`);
            continue;
          }
          // DEFENSIVE: the referenced output/input ports must exist on the live node
          // instances before addConnection (Rete throws "source node doesn't have
          // output with a key out" otherwise, aborting the loop). An edge may reference
          // a port the node's TYPE schema has not flushed yet (a <Port> registered
          // after the <NodeType>); skip until the ports exist — reconcileNodes re-runs
          // reconcileConnections after a port-schema change, so the edge lands later.
          // The warn below is deferred (queueConnWarn), not inline, precisely because of
          // that transient: an edge that lands on a later pass must stay silent.
          if (!sourceNode.outputs || !sourceNode.outputs[spec.sourceOutput]) {
            _queueConnWarnRef.current(spec.id, `connection "${spec.id}": source node "${spec.source}" has no output "${spec.sourceOutput}".`);
            continue;
          }
          if (!targetNode.inputs || !targetNode.inputs[spec.targetInput]) {
            _queueConnWarnRef.current(spec.id, `connection "${spec.id}": target node "${spec.target}" has no input "${spec.targetInput}".`);
            continue;
          }
          const conn = new ClassicPreset.Connection(sourceNode, spec.sourceOutput, targetNode, spec.targetInput);
          conn.id = spec.id;
          connInstances.set(spec.id, conn);
          // seed connMeta BEFORE addConnection so renderConnection sees the label/style on
          // its first render (the render fires synchronously inside addConnection's pipe).
          connMeta.set(spec.id, spec);
          const added = await editor.current.addConnection(conn);
          if (added === false) {
            // the pipe rejected it — roll back the optimistic seed above so this id does
            // not corrupt the next reconcile diff with a phantom entry the engine never
            // took (D-04). want.push(spec.id) above stays untouched: keeping the id
            // wanted is what lets a later reconcile pass re-attempt it.
            connInstances.delete(spec.id);
            connMeta.delete(spec.id);
            _queueConnWarnRef.current(spec.id, `connection "${spec.id}": rejected by connection validation.`);
          }
        }
        // remove dropped GRAPH-managed edges — imperatively added edges survive.
        const tracked = new Set(lastPropConnIds.current);
        for (const id of tracked as any) {
          if (!want.includes(id) && connInstances.has(id)) {
            await editor.current.removeConnection(id);
            connInstances.delete(id);
            connMeta.delete(id);
          }
        }
        lastPropConnIds.current = want;
      } finally {
        programmatic.current--;
      }
    };

    // ─── built-in MiniMap (opt-in :minimap, Phase 42) ────────────────────────────
    // An absolute light-DOM SVG overlay (bottom-right) showing a scaled map of every
    // node + the current viewport window (outside dimmed), PANNABLE (drag recenters via
    // setCenter). The host div is COMPONENT-template DOM (carries the [data-rozie-s-*]
    // scope attr → plain scoped CSS positions it); its SVG children are built
    // IMPERATIVELY with createElementNS (the connection-renderer discipline) so SVG
    // namespacing is identical on all 6 (no SVG-in-template cross-target risk) and styled
    // with INLINE attributes (the arrowhead-marker lesson — no scoped-CSS / :root rule
    // needed for engine-style DOM). Node dims come from the MEASURED engine node-view
    // elements (area.nodeViews.get(id).element offsetW/H — target-agnostic, like the
    // render pipe) with a default-rect fallback for Lit's unmeasured first paint.
    const measureNodeSize = (id: any) => {
      const view = area.current && area.current.nodeViews ? area.current.nodeViews.get(id) : null;
      const el = view && view.element ? view.element : null;
      const w = el && el.offsetWidth ? el.offsetWidth : MINIMAP_DEFAULT_NODE_W;
      const h = el && el.offsetHeight ? el.offsetHeight : MINIMAP_DEFAULT_NODE_H;
      return {
        w,
        h
      };
    };
    const mkMinimapRect = (x: any, y: any, w: any, h: any, cls: any, fill: any, stroke: any, strokeW: any) => {
      const r = document.createElementNS(SVGNS, 'rect');
      r.setAttribute('class', cls);
      r.setAttribute('x', String(x));
      r.setAttribute('y', String(y));
      r.setAttribute('width', String(Math.max(w, 0)));
      r.setAttribute('height', String(Math.max(h, 0)));
      if (fill) r.setAttribute('fill', fill);
      if (stroke) {
        r.setAttribute('stroke', stroke);
        r.setAttribute('stroke-width', String(strokeW || 1));
      }
      return r;
    };

    // Rebuild the minimap SVG: node rects (selected highlighted) + a dim mask outside the
    // viewport (evenodd punch-out) + the viewport window outline. The bounds union the
    // node rects AND the viewport window so the viewport indicator stays in-frame even
    // when panned past the nodes. Stores `minimapMap` (the px↔graph mapping the pointer-
    // pan handlers read). Cheap (a handful of rects) → a full rebuild per frame is fine.
    const redrawMinimap = () => {
      minimapRedrawRaf.current = 0;
      if (!_minimapRef.current || !minimapSvg.current || !area.current || !container) return;
      const t = area.current.area.transform;
      const k = t.k || 1;
      const cw = container.clientWidth || MINIMAP_W;
      const ch = container.clientHeight || MINIMAP_H;
      // viewport window in GRAPH coords (screen [0,cw]×[0,ch] → graph).
      const vx = -t.x / k,
        vy = -t.y / k,
        vw = cw / k,
        vh = ch / k;
      const graphNodes = _currentGraphRef.current().nodes || [];
      const selIds = new Set(selectedNodeIds().map((s: any) => String(s)));
      const rects = [];
      for (const n of graphNodes as any) {
        if (!n || n.id == null) continue;
        const view = area.current.nodeViews.get(n.id);
        const gx = view ? view.position.x : n.x || 0;
        const gy = view ? view.position.y : n.y || 0;
        const sz = measureNodeSize(n.id);
        rects.push({
          gx,
          gy,
          gw: sz.w,
          gh: sz.h,
          selected: selIds.has(String(n.id))
        });
      }
      let minX = vx,
        minY = vy,
        maxX = vx + vw,
        maxY = vy + vh;
      for (const r of rects as any) {
        if (r.gx < minX) minX = r.gx;
        if (r.gy < minY) minY = r.gy;
        if (r.gx + r.gw > maxX) maxX = r.gx + r.gw;
        if (r.gy + r.gh > maxY) maxY = r.gy + r.gh;
      }
      const padX = (maxX - minX) * 0.1 || 20;
      const padY = (maxY - minY) * 0.1 || 20;
      minX -= padX;
      minY -= padY;
      maxX += padX;
      maxY += padY;
      const bw = maxX - minX || 1;
      const bh = maxY - minY || 1;
      const scale = Math.min(MINIMAP_W / bw, MINIMAP_H / bh);
      const offX = (MINIMAP_W - bw * scale) / 2;
      const offY = (MINIMAP_H - bh * scale) / 2;
      minimapMap.current = {
        minX,
        minY,
        scale,
        offX,
        offY
      };
      const toMMx = (gx: any) => (gx - minX) * scale + offX;
      const toMMy = (gy: any) => (gy - minY) * scale + offY;
      minimapSvg.current.innerHTML = '';
      for (const r of rects as any) {
        const fill = r.selected ? flowToken('--rozie-flow-accent', '#3b82f6') : flowToken('--rozie-flow-minimap-node-fill', '#94a3b8');
        minimapSvg.current.appendChild(mkMinimapRect(toMMx(r.gx), toMMy(r.gy), r.gw * scale, r.gh * scale, 'rozie-flow-minimap__node', fill, null, 0));
      }
      // dim mask OUTSIDE the viewport: full minimap rect with the viewport rect punched
      // out (both subpaths same winding → fill-rule:evenodd leaves the viewport a hole).
      const mvx = toMMx(vx),
        mvy = toMMy(vy),
        mvw = vw * scale,
        mvh = vh * scale;
      const mask = document.createElementNS(SVGNS, 'path');
      mask.setAttribute('class', 'rozie-flow-minimap__mask');
      mask.setAttribute('fill-rule', 'evenodd');
      mask.setAttribute('fill', flowToken('--rozie-flow-minimap-mask', 'rgba(15, 23, 42, 0.18)'));
      mask.setAttribute('d', 'M0 0 H' + MINIMAP_W + ' V' + MINIMAP_H + ' H0 Z ' + 'M' + mvx + ' ' + mvy + ' h' + mvw + ' v' + mvh + ' h' + -mvw + ' Z');
      minimapSvg.current.appendChild(mask);
      minimapSvg.current.appendChild(mkMinimapRect(mvx, mvy, mvw, mvh, 'rozie-flow-minimap__viewport', 'none', flowToken('--rozie-flow-accent', '#3b82f6'), 1.5));
    };

    // rAF-coalesced scheduler (bridged to the top-level $watch + the engine pipes). No-op
    // when :minimap is off (the bridge stays callable everywhere, cheap).
    scheduleMinimapRedraw.current = () => {
      if (!_minimapRef.current || minimapRedrawRaf.current) return;
      if (typeof requestAnimationFrame === 'function') {
        minimapRedrawRaf.current = requestAnimationFrame(redrawMinimap);
      } else {
        minimapRedrawRaf.current = 1;
        Promise.resolve().then(redrawMinimap);
      }
    };

    // Map a minimap pointer event → graph coords (via the stored minimapMap) → setCenter.
    // Pan is a view op → allowed even when readonly, but gated by `pannable` (mirror the
    // main-canvas pannable gate). Pointer capture keeps the drag tracking off the box.
    const minimapPointerToGraph = (e: any) => {
      if (!minimapMap.current || !minimapHost.current) return null;
      const box = minimapHost.current.getBoundingClientRect();
      const rw = box.width || MINIMAP_W;
      const rh = box.height || MINIMAP_H;
      const mx = (e.clientX - box.left) * (MINIMAP_W / rw);
      const my = (e.clientY - box.top) * (MINIMAP_H / rh);
      return {
        gx: minimapMap.current.minX + (mx - minimapMap.current.offX) / minimapMap.current.scale,
        gy: minimapMap.current.minY + (my - minimapMap.current.offY) / minimapMap.current.scale
      };
    };
    if (_minimapRef.current && minimapEl.current) {
      minimapHost.current = minimapEl.current;
      minimapSvg.current = document.createElementNS(SVGNS, 'svg');
      minimapSvg.current.setAttribute('class', 'rozie-flow-minimap__svg');
      minimapSvg.current.setAttribute('viewBox', '0 0 ' + MINIMAP_W + ' ' + MINIMAP_H);
      minimapSvg.current.setAttribute('preserveAspectRatio', 'none');
      minimapHost.current.appendChild(minimapSvg.current);
      onMinimapPointerDown.current = (e: any) => {
        if (!_pannableRef.current) return;
        const g = minimapPointerToGraph(e);
        if (!g) return;
        minimapPanning.current = true;
        try {
          if (e.target && e.target.setPointerCapture && e.pointerId != null) e.target.setPointerCapture(e.pointerId);
        } catch (err: any) {}
        e.preventDefault();
        e.stopPropagation();
        _setCenterRef.current(g.gx, g.gy, null);
      };
      onMinimapPointerMove.current = (e: any) => {
        if (!minimapPanning.current || !_pannableRef.current) return;
        const g = minimapPointerToGraph(e);
        if (!g) return;
        e.preventDefault();
        _setCenterRef.current(g.gx, g.gy, null);
      };
      onMinimapPointerUp.current = (e: any) => {
        if (!minimapPanning.current) return;
        minimapPanning.current = false;
        try {
          if (e.target && e.target.releasePointerCapture && e.pointerId != null) e.target.releasePointerCapture(e.pointerId);
        } catch (err: any) {}
      };
      minimapHost.current.addEventListener('pointerdown', onMinimapPointerDown.current);
      minimapHost.current.addEventListener('pointermove', onMinimapPointerMove.current);
      minimapHost.current.addEventListener('pointerup', onMinimapPointerUp.current);
    }

    // ─── T2.8 NodeToolbar (opt-in :node-toolbar) ─────────────────────────────────
    // A floating component-template overlay over the SELECTED node. The host div
    // (ref="toolbarEl") carries the [data-rozie-s-*] scope attr → PLAIN scoped CSS positions
    // it absolutely (NOT the :root engine-DOM escape hatch — it's component DOM, like the
    // marquee box + Controls). It is positioned from the engine node-view ELEMENT's rect
    // (which the AreaPlugin transforms for pan/zoom/drag) relative to the canvas container, so
    // the area transform is honored automatically — we read getBoundingClientRect() and
    // subtract the container's rect (the screenToFlowPosition discipline, but the other way).
    // Re-tracked on translated/zoomed/nodetranslated (the pipe branches that schedule the
    // minimap redraw) + on every selection emit. OPT-IN (default OFF) → existing demos +
    // FlowCanvasScreenshot are pixel-identical (the host div is r-if'd off when :node-toolbar
    // is false; selecting a node never pops it).

    // Resolve the SINGLE selected node id the toolbar should track: the one picked node when
    // EXACTLY one is selected, else null (no toolbar over a multi-select or empty selection —
    // a per-node action needs an unambiguous target). Read-only.
    const singleSelectedNodeId = () => {
      const ids = selectedNodeIds();
      return ids.length === 1 ? ids[0] : null;
    };

    // Position the toolbar host over the tracked node's engine element, or hide it. The
    // node-view element is already transformed by the AreaPlugin (pan/zoom/drag), so its
    // client rect minus the container's client rect gives the toolbar's container-relative
    // px — no manual transform math. Placed just ABOVE the node (bottom of the toolbar at the
    // node's top edge); clamped so it never goes off the top of the container.
    const trackToolbar = () => {
      toolbarTrackRaf.current = 0;
      if (!_nodeToolbarRef.current || !toolbarHost.current || !area.current || !container) return;
      const id = toolbarSelectedId.current;
      if (id == null) {
        toolbarHost.current.style.display = 'none';
        return;
      }
      const view = area.current.nodeViews ? area.current.nodeViews.get(id) : null;
      const el = view && view.element ? view.element : null;
      const rect = el && typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
      if (!rect) {
        toolbarHost.current.style.display = 'none';
        return;
      }
      const cbox = container.getBoundingClientRect();
      // container-relative px of the node's top-left + width.
      const nx = rect.left - cbox.left;
      const ny = rect.top - cbox.top;
      const tbH = toolbarHost.current.offsetHeight || 30;
      let top = ny - tbH - 6;
      if (top < 2) top = ny + rect.height + 6; // flip below if it would clip the top
      toolbarHost.current.style.left = nx + 'px';
      toolbarHost.current.style.top = top + 'px';
      toolbarHost.current.style.display = 'flex';
    };
    scheduleToolbarTrack.current = () => {
      if (!_nodeToolbarRef.current || toolbarTrackRaf.current) return;
      if (typeof requestAnimationFrame === 'function') {
        toolbarTrackRaf.current = requestAnimationFrame(trackToolbar);
      } else {
        toolbarTrackRaf.current = 1;
        Promise.resolve().then(trackToolbar);
      }
    };

    // Recompute the tracked node from the live selection + (re)mount the toolbar content for
    // it. Called from the selection emit (a pick/unpick changed the selection). When the
    // tracked id changes: if the consumer fills `#toolbar`, (re)render the reactive portal
    // with the new node scope; else the default buttons stay put (they read the live tracked
    // id at click time, so no re-mount needed). Then reposition.
    const syncToolbar = () => {
      if (!_nodeToolbarRef.current || !toolbarHost.current) return;
      const id = singleSelectedNodeId();
      if (id === toolbarSelectedId.current && id == null === (toolbarSelectedId.current == null)) {
        // same target — just reposition (e.g. after a drag).
        scheduleToolbarTrack.current();
        return;
      }
      toolbarSelectedId.current = id;
      if ((props.renderToolbar ?? props.slots?.["toolbar"]) && id != null) {
        const meta = nodeMeta.get(id) || {
          id,
          type: undefined,
          data: {}
        };
        const scope = {
          node: meta,
          emit: toolbarEmit
        };
        if (toolbarHandle.current && toolbarHandle.current.update) {
          toolbarHandle.current.update(scope);
        } else {
          toolbarHandle.current = portals.toolbar(toolbarHost.current, scope);
        }
      }
      scheduleToolbarTrack.current();
    };
    syncToolbarSelection.current = syncToolbar;

    // The @node-action emit helper for the toolbar's actions (the EXISTING emit — no new emit,
    // T2.8). Carries the tracked node id. Handed to the `#toolbar` slot scope so a consumer
    // override can raise its own actions too.
    const toolbarEmit = (name: any, detail: any) => {
      const id = toolbarSelectedId.current;
      _onNodeActionRef.current && _onNodeActionRef.current({
        id,
        name,
        detail
      });
    };
    if (_nodeToolbarRef.current && toolbarEl.current) {
      toolbarHost.current = toolbarEl.current;
      toolbarHost.current.style.display = 'none';
      if (!(props.renderToolbar ?? props.slots?.["toolbar"])) {
        // default chrome: delete + duplicate buttons. Static literal labels (Threat
        // T-44-06-1: no node-derived text rendered via innerHTML — these are fixed strings
        // set via textContent). Both fire @node-action on the tracked node.
        toolbarDeleteBtn.current = document.createElement('button');
        toolbarDeleteBtn.current.type = 'button';
        toolbarDeleteBtn.current.className = 'rozie-flow-toolbar__btn rozie-flow-toolbar__btn--delete';
        toolbarDeleteBtn.current.setAttribute('data-testid', 'flow-toolbar-delete');
        toolbarDeleteBtn.current.setAttribute('aria-label', 'Delete node');
        toolbarDeleteBtn.current.textContent = 'Delete';
        toolbarDuplicateBtn.current = document.createElement('button');
        toolbarDuplicateBtn.current.type = 'button';
        toolbarDuplicateBtn.current.className = 'rozie-flow-toolbar__btn rozie-flow-toolbar__btn--duplicate';
        toolbarDuplicateBtn.current.setAttribute('data-testid', 'flow-toolbar-duplicate');
        toolbarDuplicateBtn.current.setAttribute('aria-label', 'Duplicate node');
        toolbarDuplicateBtn.current.textContent = 'Duplicate';
        onToolbarDelete.current = (e: any) => {
          if (e) {
            e.preventDefault();
            e.stopPropagation();
          }
          const id = toolbarSelectedId.current;
          if (id == null) return;
          toolbarEmit('delete', {
            id
          });
          toolbarSelectedId.current = null;
          _deleteNodeRef.current(id);
          scheduleToolbarTrack.current();
        };
        onToolbarDup.current = (e: any) => {
          if (e) {
            e.preventDefault();
            e.stopPropagation();
          }
          const id = toolbarSelectedId.current;
          if (id == null) return;
          const newId = _duplicateNodeRef.current(id);
          toolbarEmit('duplicate', {
            id,
            newId
          });
          scheduleToolbarTrack.current();
        };
        // pointerup (NOT click — Rete swallows clicks during node interaction; the §6a item-7
        // discipline) on the COMPONENT-template buttons.
        toolbarDeleteBtn.current.addEventListener('pointerup', onToolbarDelete.current);
        toolbarDuplicateBtn.current.addEventListener('pointerup', onToolbarDup.current);
        toolbarHost.current.appendChild(toolbarDeleteBtn.current);
        toolbarHost.current.appendChild(toolbarDuplicateBtn.current);
      }
    }

    // ─── Phase 74-03 NodeResizer (D-05..D-17, per-NodeType opt-in, selection-gated) ─
    // 4 corner drag handles over the SINGLE selected node whose TYPE was registered
    // resizable (typeReg[type].resizable, 74-02's NodeType.rozie declaration). Unlike
    // NodeToolbar there is NO canvas-level opt-in prop (D-14) — the handles render
    // UNCONDITIONALLY in the template (like the marquee box) and script-level
    // display:none/block is the true gate (singleResizableSelectedId() below). Positioned
    // from the engine node-view element's live rect exactly like trackToolbar
    // (getBoundingClientRect() minus the container's rect — no manual transform math),
    // just for 4 corner points instead of 1.

    // Resolve the SINGLE selected+resizable node id the handles should track — the resize
    // analog of singleSelectedNodeId, additionally gated on the type's `resizable` flag.
    const singleResizableSelectedId = () => {
      const id = singleSelectedNodeId();
      if (id == null) return null;
      const meta = nodeMeta.get(id);
      const typeSpec = meta && meta.type != null ? _typeRegRef.current[meta.type] : null;
      return typeSpec && typeSpec.resizable ? id : null;
    };
    const positionHandle = (el: any, corner: any, half: any) => {
      el.style.left = corner[0] - half + 'px';
      el.style.top = corner[1] - half + 'px';
      el.style.display = 'block';
    };
    // Position the 4 handles over the tracked node's engine element, or hide all 4. Same
    // getBoundingClientRect()-minus-container-rect discipline as trackToolbar.
    const trackResizer = () => {
      resizerTrackRaf.current = 0;
      const id = resizerTrackedId.current;
      const handles = [resizeHandleNw.current, resizeHandleNe.current, resizeHandleSw.current, resizeHandleSe.current];
      if (id == null || !area.current || !container || handles.some((h: any) => !h)) {
        for (const h of handles as any) {
          if (h) h.style.display = 'none';
        }
        return;
      }
      const view = area.current.nodeViews ? area.current.nodeViews.get(id) : null;
      const el = view && view.element ? view.element : null;
      const rect = el && typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
      if (!rect) {
        for (const h of handles as any) h.style.display = 'none';
        return;
      }
      const cbox = container.getBoundingClientRect();
      const nx = rect.left - cbox.left;
      const ny = rect.top - cbox.top;
      const HALF = 4;
      positionHandle(resizeHandleNw.current, [nx, ny], HALF);
      positionHandle(resizeHandleNe.current, [nx + rect.width, ny], HALF);
      positionHandle(resizeHandleSw.current, [nx, ny + rect.height], HALF);
      positionHandle(resizeHandleSe.current, [nx + rect.width, ny + rect.height], HALF);
    };
    // NOTE (Rule-1 deviation from the plan's literal guard text): scheduleResizerTrack does
    // NOT early-return on `resizerTrackedId == null` (unlike scheduleToolbarTrack's
    // `!$props.nodeToolbar` prop guard) — there is no canvas-level prop to gate on here, and
    // gating on the tracked id itself would mean a DESELECT (id -> null) never schedules
    // trackResizer, leaving the 4 handles stuck visible at their last position. Only the
    // in-flight-rAF guard remains; trackResizer's own id==null branch does the hiding.
    scheduleResizerTrack.current = () => {
      if (resizerTrackRaf.current) return;
      if (typeof requestAnimationFrame === 'function') {
        resizerTrackRaf.current = requestAnimationFrame(trackResizer);
      } else {
        resizerTrackRaf.current = 1;
        Promise.resolve().then(trackResizer);
      }
    };
    // Recompute the tracked node from the live selection (called from the selection emit).
    syncResizerSelection.current = () => {
      const id = singleResizableSelectedId();
      if (id === resizerTrackedId.current) {
        scheduleResizerTrack.current();
        return;
      }
      resizerTrackedId.current = id;
      scheduleResizerTrack.current();
    };

    // quick-260803-s3m: the 4 corner listeners install UNCONDITIONALLY; the
    // `selectable && !readonly` rule became a LIVE read at the top of `beginResize` (below).
    // The handles are only ever REACHABLE while a resizable node is selected, so under
    // either flag the D-10 selection-clearing $watch has already hidden them — this gate is
    // the belt to that braces.
    if (container && typeof container.addEventListener === 'function') {
      resizeHandleNw.current = resizeHandleNwEl.current || null;
      resizeHandleNe.current = resizeHandleNeEl.current || null;
      resizeHandleSw.current = resizeHandleSwEl.current || null;
      resizeHandleSe.current = resizeHandleSeEl.current || null;

      // Build the pointerdown gesture-start handler for one corner. `corner` is
      // 'nw'|'ne'|'sw'|'se'; `handleEl` is that corner's overlay div (the pointer-capture +
      // pointermove/pointerup target — a resize handle is NOT a rete-owned element, so no
      // capture-phase interception of rete's own pan Drag is needed, unlike the marquee).
      const beginResize = (corner: any, handleEl: any) => (e: any) => {
        const id = resizerTrackedId.current;
        if (id == null) return;
        // quick-260803-s3m — the live interaction gate (see the install comment above).
        if (_selectableRef.current === false || _readonlyRef.current === true) return;
        // Re-entrancy guard (WR-01): a gesture is already in flight (a second pointerdown
        // landed on another corner handle before the first gesture's pointerup) — ignore it
        // rather than clobbering the shared onResizeHandleMove/onResizeHandleUp/
        // resizeActiveHandleEl module-scope state and leaking the first handle's listeners.
        if (resizeActiveHandleEl.current) return;
        const meta = nodeMeta.get(id);
        if (!meta) return;
        e.preventDefault();
        e.stopPropagation();
        const startW = meta.width != null ? meta.width : measureNodeSize(id).w;
        const startH = meta.height != null ? meta.height : measureNodeSize(id).h;
        const startX = meta.x || 0;
        const startY = meta.y || 0;
        const startClientX = e.clientX;
        const startClientY = e.clientY;
        try {
          if (handleEl.setPointerCapture && e.pointerId != null) handleEl.setPointerCapture(e.pointerId);
        } catch (err: any) {}
        // T1.3-style pre-gesture stash — NOT pushed yet (mirrors pendingDragSnapshot). The
        // FIRST clamp-changed pointermove commits it (a pointerdown+pointerup with no move
        // never creates a history entry).
        if (!programmatic.current && _historyRef.current !== false) {
          pendingResizeSnapshot.current = _snapshotCurrentRef.current();
        }
        resizeGestureActive.current = false;
        resizeActiveHandleEl.current = handleEl;
        onResizeHandleMove.current = (me: any) => {
          const k = area.current && area.current.area && area.current.area.transform && area.current.area.transform.k || 1;
          const dx = (me.clientX - startClientX) / k;
          const dy = (me.clientY - startClientY) / k;
          let w = startW;
          let h = startH;
          if (corner === 'se') {
            w = startW + dx;
            h = startH + dy;
          } else if (corner === 'sw') {
            w = startW - dx;
            h = startH + dy;
          } else if (corner === 'ne') {
            w = startW + dx;
            h = startH - dy;
          } else {
            w = startW - dx;
            h = startH - dy;
          } // nw
          const typeSpec = meta.type != null ? _typeRegRef.current[meta.type] : null;
          const clamped = clampResizeSize(typeSpec, w, h);
          const pending = pendingResizeSizes.get(id);
          const changed = !pending || pending.width !== clamped.width || pending.height !== clamped.height;
          if (changed && !resizeGestureActive.current) {
            resizeGestureActive.current = true;
            if (pendingResizeSnapshot.current) {
              _pushHistorySnapshotRef.current(pendingResizeSnapshot.current);
              pendingResizeSnapshot.current = null;
            }
          }
          // Opposite-corner-anchored resize (React Flow NodeResizer semantics, D-15/D-16):
          // a west corner (nw/sw) also shifts x so the EAST edge stays put; a north corner
          // (nw/ne) also shifts y so the SOUTH edge stays put. `se` never touches x/y.
          const next = {
            width: clamped.width,
            height: clamped.height,
            x: startX,
            y: startY
          };
          if (corner === 'nw' || corner === 'sw') next.x = startX + (startW - clamped.width);
          if (corner === 'nw' || corner === 'ne') next.y = startY + (startH - clamped.height);
          pendingResizeSizes.set(id, next);
          _scheduleResizeFlushRef.current();
        };
        onResizeHandleUp.current = (ue: any) => {
          try {
            if (handleEl.releasePointerCapture && ue && ue.pointerId != null) handleEl.releasePointerCapture(ue.pointerId);
          } catch (err: any) {}
          if (resizeActiveHandleEl.current && onResizeHandleMove.current) {
            try {
              resizeActiveHandleEl.current.removeEventListener('pointermove', onResizeHandleMove.current);
            } catch (err: any) {}
          }
          if (resizeActiveHandleEl.current && onResizeHandleUp.current) {
            try {
              resizeActiveHandleEl.current.removeEventListener('pointerup', onResizeHandleUp.current);
            } catch (err: any) {}
          }
          onResizeHandleMove.current = null;
          onResizeHandleUp.current = null;
          resizeActiveHandleEl.current = null;
          // Read the "did THIS gesture actually move the node?" signal before discarding it
          // (CR-01). A real drag — clamp-changed movement was observed — must never be
          // mistaken for a stationary click, even if it lands within the double-click window.
          const hadMovement = resizeGestureActive.current;
          resizeGestureActive.current = false;
          pendingResizeSnapshot.current = null;
          // Double-click-via-pointerup-timing (Rete swallows real clicks during node
          // interaction — the file's existing pointerup-not-click discipline, §6a item-7).
          // Only a stationary press/release (no movement this gesture) participates in the
          // timing-based double-click pairing; a real drag never counts as a "click", so two
          // legitimate rapid resizes on different corners are never misread as a reset.
          if (!hadMovement) {
            const now = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
            if (now - lastHandlePointerUpAt.current < 400) {
              _resetNodeSizeRef.current(id);
              lastHandlePointerUpAt.current = -Infinity;
            } else {
              lastHandlePointerUpAt.current = now;
            }
          }
        };
        handleEl.addEventListener('pointermove', onResizeHandleMove.current);
        handleEl.addEventListener('pointerup', onResizeHandleUp.current);
      };
      onResizeNwDown.current = beginResize('nw', resizeHandleNw.current);
      onResizeNeDown.current = beginResize('ne', resizeHandleNe.current);
      onResizeSwDown.current = beginResize('sw', resizeHandleSw.current);
      onResizeSeDown.current = beginResize('se', resizeHandleSe.current);
      if (resizeHandleNw.current) resizeHandleNw.current.addEventListener('pointerdown', onResizeNwDown.current);
      if (resizeHandleNe.current) resizeHandleNe.current.addEventListener('pointerdown', onResizeNeDown.current);
      if (resizeHandleSw.current) resizeHandleSw.current.addEventListener('pointerdown', onResizeSwDown.current);
      if (resizeHandleSe.current) resizeHandleSe.current.addEventListener('pointerdown', onResizeSeDown.current);
    }

    // ─── T2.4 MARQUEE select (mode:'select') ─────────────────────────────────────
    // A Figma-style rubber-band box. RESTORE-PATH resolution (RESEARCH Q2/A8): rete's
    // internal `Drag` class is NOT exported, so setDragHandler(null) can't be cleanly
    // reversed (re-instantiating Drag is impossible). Instead we leave the default pan Drag
    // installed and intercept the EMPTY-canvas pointerdown in the CAPTURE phase on the
    // container — the default Drag attaches its own bubble-phase pointerdown listener on the
    // SAME container (verified rete-area-plugin@2.1.5: setDragHandler → Drag.initialize(
    // this.container)), so a capture listener fires FIRST and stopPropagation() blocks pan
    // before it starts. The interception is gated PURELY on the live `$props.mode` flag, so
    // switching back to 'pan' restores pan with ZERO engine mutation (the persistent
    // mode-guard the research preferred). A node drag is UNTOUCHED in both modes: we only act
    // when the pointerdown target is NOT inside a node element (empty canvas).
    //
    // The box is a COMPONENT-TEMPLATE overlay div (ref="marqueeEl") — it carries the
    // [data-rozie-s-*] scope attr so a PLAIN scoped rule styles it (NOT the :root engine-DOM
    // escape hatch). On release we hit-test every graph node's rect (graph coords via
    // area.nodeViews.get(id).position + measureNodeSize) against the box (converted to graph
    // coords through the live transform) and nodeSelectApi.select(id, true) each intersector,
    // then scheduleSelectionEmit() (the existing @selection-change path — NO new emit).
    // Marquee changes only SELECTION (script-state), never the graph model → no history push.
    const nodeAt = (target: any) => {
      if (!target || typeof target.closest !== 'function') return null;
      return target.closest('.rozie-flow-node');
    };
    // container-relative px → GRAPH coords (the inverse area transform, like
    // screenToFlowPosition but already container-relative). px = transform + graph·k.
    const containerPxToGraph = (px: any, py: any) => {
      const t = area.current.area.transform;
      const k = t.k || 1;
      return {
        x: (px - t.x) / k,
        y: (py - t.y) / k
      };
    };
    const updateMarqueeBox = () => {
      if (!marqueeBox.current || !marqueeStart.current || !marqueeCur.current) return;
      const x = Math.min(marqueeStart.current.x, marqueeCur.current.x);
      const y = Math.min(marqueeStart.current.y, marqueeCur.current.y);
      const w = Math.abs(marqueeCur.current.x - marqueeStart.current.x);
      const h = Math.abs(marqueeCur.current.y - marqueeStart.current.y);
      marqueeBox.current.style.left = x + 'px';
      marqueeBox.current.style.top = y + 'px';
      marqueeBox.current.style.width = w + 'px';
      marqueeBox.current.style.height = h + 'px';
      marqueeBox.current.style.display = 'block';
    };
    const finishMarquee = () => {
      if (!marqueeActive.current) return;
      marqueeActive.current = false;
      if (marqueeBox.current) marqueeBox.current.style.display = 'none';
      if (!marqueeStart.current || !marqueeCur.current || !nodeSelectApi.current) {
        marqueeStart.current = null;
        marqueeCur.current = null;
        return;
      }
      // box in graph coords (two opposite corners → min/max).
      const a = containerPxToGraph(marqueeStart.current.x, marqueeStart.current.y);
      const b = containerPxToGraph(marqueeCur.current.x, marqueeCur.current.y);
      const bx0 = Math.min(a.x, b.x),
        by0 = Math.min(a.y, b.y);
      const bx1 = Math.max(a.x, b.x),
        by1 = Math.max(a.y, b.y);
      marqueeStart.current = null;
      marqueeCur.current = null;
      const graphNodes = _currentGraphRef.current().nodes || [];
      let first = true;
      for (const n of graphNodes as any) {
        if (!n || n.id == null) continue;
        const view = area.current.nodeViews.get(n.id);
        const gx = view ? view.position.x : n.x || 0;
        const gy = view ? view.position.y : n.y || 0;
        const sz = measureNodeSize(n.id);
        // a node intersects the box if their rects overlap (AABB), in graph coords.
        const overlaps = gx < bx1 && gx + sz.w > bx0 && gy < by1 && gy + sz.h > by0;
        if (overlaps) {
          // accumulate=true keeps every intersector selected (first one replaces the prior
          // selection so an old pick doesn't linger; rest accumulate). select(id, accumulate).
          nodeSelectApi.current.select(n.id, !first);
          first = false;
        }
      }
      // surface @selection-change once the engine's awaited select() chain has flushed.
      _scheduleSelectionEmitRef.current();
    };

    // quick-260803-s3m: the marquee listeners install UNCONDITIONALLY; the
    // `selectable && !readonly` rule became a LIVE read inside the capture-phase guard,
    // alongside the `mode` read that was already live.
    if (container && typeof container.addEventListener === 'function') {
      marqueeBox.current = marqueeEl.current || null;
      onCanvasPointerDownCapture.current = (e: any) => {
        // only when selection is live, only in select mode, only the EMPTY canvas (not on a
        // node — those still drag), only the primary button. THREE live `$props` reads =
        // the persistent guard pattern (restoring pan, or re-enabling selection, is just
        // these checks returning early; no engine mutation, nothing to re-install).
        if (_selectableRef.current === false || _readonlyRef.current === true) return;
        if (_modeRef.current !== 'select') return;
        if (e && e.button != null && e.button !== 0) return;
        if (nodeAt(e.target)) return;
        // BLOCK rete's pan Drag (its bubble-phase pointerdown on the same container) — capture
        // phase runs first, so stopPropagation() here pre-empts pan; the marquee owns this drag.
        e.stopPropagation();
        e.preventDefault();
        const box = container.getBoundingClientRect();
        marqueeActive.current = true;
        marqueeStart.current = {
          x: e.clientX - box.left,
          y: e.clientY - box.top
        };
        marqueeCur.current = {
          x: marqueeStart.current.x,
          y: marqueeStart.current.y
        };
        try {
          if (container.setPointerCapture && e.pointerId != null) container.setPointerCapture(e.pointerId);
        } catch (err: any) {}
        updateMarqueeBox();
      };
      onMarqueePointerMove.current = (e: any) => {
        if (!marqueeActive.current) return;
        const box = container.getBoundingClientRect();
        marqueeCur.current = {
          x: e.clientX - box.left,
          y: e.clientY - box.top
        };
        updateMarqueeBox();
      };
      onMarqueePointerUp.current = (e: any) => {
        if (!marqueeActive.current) return;
        try {
          if (container.releasePointerCapture && e && e.pointerId != null) container.releasePointerCapture(e.pointerId);
        } catch (err: any) {}
        finishMarquee();
      };
      container.addEventListener('pointerdown', onCanvasPointerDownCapture.current, true);
      container.addEventListener('pointermove', onMarqueePointerMove.current);
      container.addEventListener('pointerup', onMarqueePointerUp.current);
    }

    // ─── initial graph: nodes first, then connections (connections reference live
    // node instances), then optional fit. Sequenced via an async IIFE so the
    // $onMount-returned teardown stays synchronous. ──────────────────────────────
    ;
    (async () => {
      // T1.3 — seed the canvas's own last-written graph from the initial bound value so the
      // first gesture's snapshot/base reflects the mounted graph (immune to prop re-bind lag).
      lastWrittenGraph.current = structuredClone(_currentGraphRef.current());
      await reconcileNodes.current();
      await reconcileConnections.current();
      if (typeof _zoomRef.current === 'number' && _zoomRef.current !== 1) {
        programmatic.current++;
        try {
          await area.current.area.zoom(_zoomRef.current);
        } finally {
          programmatic.current--;
        }
      }
      if (_fitOnMountRef.current && editor.current.getNodes().length) {
        programmatic.current++;
        try {
          await AreaExtensions.zoomAt(area.current, editor.current.getNodes());
        } finally {
          programmatic.current--;
        }
        if (area.current) {
          const k = area.current.area.transform.k;
          if (k !== _zoomRef.current) setZoom(k);
        }
      }
      // draw the minimap once the graph + fit have settled (also redrawn on every
      // render / pan / zoom / drag / selection / graph change below).
      if (scheduleMinimapRedraw.current) scheduleMinimapRedraw.current();
    })();
    return () => {
      _roziePortalStore.clear();
      if (onCanvasKeydown.current && keydownContainer.current && typeof keydownContainer.current.removeEventListener === 'function') {
        try {
          keydownContainer.current.removeEventListener('keydown', onCanvasKeydown.current);
        } catch (e: any) {}
      }
      if (dragFlushRaf.current && typeof cancelAnimationFrame === 'function') {
        try {
          cancelAnimationFrame(dragFlushRaf.current);
        } catch (e: any) {}
      }
      dragFlushRaf.current = 0;
      pendingDragPositions.clear();
      // quick 260827-mtu — no connWarnTimer may survive unmount.
      if (connWarnTimer.current && typeof clearTimeout === 'function') {
        try {
          clearTimeout(connWarnTimer.current);
        } catch (e: any) {}
      }
      connWarnTimer.current = null;
      pendingConnWarns.clear();
      // T1.1: drop the edge-selection state + its cached <path> reference on teardown.
      clearEdgeSelection();
      // MiniMap teardown — remove the pointer-pan listeners + cancel a pending redraw.
      if (minimapHost.current) {
        if (onMinimapPointerDown.current) {
          try {
            minimapHost.current.removeEventListener('pointerdown', onMinimapPointerDown.current);
          } catch (e: any) {}
        }
        if (onMinimapPointerMove.current) {
          try {
            minimapHost.current.removeEventListener('pointermove', onMinimapPointerMove.current);
          } catch (e: any) {}
        }
        if (onMinimapPointerUp.current) {
          try {
            minimapHost.current.removeEventListener('pointerup', onMinimapPointerUp.current);
          } catch (e: any) {}
        }
      }
      if (minimapRedrawRaf.current && typeof cancelAnimationFrame === 'function') {
        try {
          cancelAnimationFrame(minimapRedrawRaf.current);
        } catch (e: any) {}
      }
      minimapRedrawRaf.current = 0;
      // T2.8 NodeToolbar teardown — remove the default-button listeners, dispose the optional
      // `#toolbar` reactive portal handle, and cancel a pending reposition.
      if (toolbarDeleteBtn.current && onToolbarDelete.current) {
        try {
          toolbarDeleteBtn.current.removeEventListener('pointerup', onToolbarDelete.current);
        } catch (e: any) {}
      }
      if (toolbarDuplicateBtn.current && onToolbarDup.current) {
        try {
          toolbarDuplicateBtn.current.removeEventListener('pointerup', onToolbarDup.current);
        } catch (e: any) {}
      }
      if (toolbarHandle.current && toolbarHandle.current.dispose) {
        try {
          toolbarHandle.current.dispose();
        } catch (e: any) {}
      }
      toolbarHandle.current = null;
      toolbarSelectedId.current = null;
      if (toolbarTrackRaf.current && typeof cancelAnimationFrame === 'function') {
        try {
          cancelAnimationFrame(toolbarTrackRaf.current);
        } catch (e: any) {}
      }
      toolbarTrackRaf.current = 0;
      // Phase 74-03 NodeResizer teardown — remove the 4 persistent pointerdown listeners,
      // remove any still-attached in-flight pointermove/pointerup (a gesture was live at
      // unmount), cancel both pending rAFs, clear the pending-size map, and reset tracking
      // state — matching the NodeToolbar/Marquee teardown block's structure exactly.
      if (resizeHandleNw.current && onResizeNwDown.current) {
        try {
          resizeHandleNw.current.removeEventListener('pointerdown', onResizeNwDown.current);
        } catch (e: any) {}
      }
      if (resizeHandleNe.current && onResizeNeDown.current) {
        try {
          resizeHandleNe.current.removeEventListener('pointerdown', onResizeNeDown.current);
        } catch (e: any) {}
      }
      if (resizeHandleSw.current && onResizeSwDown.current) {
        try {
          resizeHandleSw.current.removeEventListener('pointerdown', onResizeSwDown.current);
        } catch (e: any) {}
      }
      if (resizeHandleSe.current && onResizeSeDown.current) {
        try {
          resizeHandleSe.current.removeEventListener('pointerdown', onResizeSeDown.current);
        } catch (e: any) {}
      }
      if (resizeActiveHandleEl.current && onResizeHandleMove.current) {
        try {
          resizeActiveHandleEl.current.removeEventListener('pointermove', onResizeHandleMove.current);
        } catch (e: any) {}
      }
      if (resizeActiveHandleEl.current && onResizeHandleUp.current) {
        try {
          resizeActiveHandleEl.current.removeEventListener('pointerup', onResizeHandleUp.current);
        } catch (e: any) {}
      }
      onResizeHandleMove.current = null;
      onResizeHandleUp.current = null;
      resizeActiveHandleEl.current = null;
      if (resizerTrackRaf.current && typeof cancelAnimationFrame === 'function') {
        try {
          cancelAnimationFrame(resizerTrackRaf.current);
        } catch (e: any) {}
      }
      resizerTrackRaf.current = 0;
      if (resizeFlushRaf.current && typeof cancelAnimationFrame === 'function') {
        try {
          cancelAnimationFrame(resizeFlushRaf.current);
        } catch (e: any) {}
      }
      resizeFlushRaf.current = 0;
      pendingResizeSizes.clear();
      resizerTrackedId.current = null;
      pendingResizeSnapshot.current = null;
      resizeGestureActive.current = false;
      // T2.4 Marquee teardown — remove the capture-phase pointerdown guard + window listeners.
      if (keydownContainer.current) {
        if (onCanvasPointerDownCapture.current) {
          try {
            keydownContainer.current.removeEventListener('pointerdown', onCanvasPointerDownCapture.current, true);
          } catch (e: any) {}
        }
        if (onMarqueePointerMove.current) {
          try {
            keydownContainer.current.removeEventListener('pointermove', onMarqueePointerMove.current);
          } catch (e: any) {}
        }
        if (onMarqueePointerUp.current) {
          try {
            keydownContainer.current.removeEventListener('pointerup', onMarqueePointerUp.current);
          } catch (e: any) {}
        }
      }
      marqueeActive.current = false;
      marqueeStart.current = null;
      marqueeCur.current = null;
      for (const [, entry] of nodeEntries as any) {
        if (entry.handle) entry.handle.dispose();
        if (entry.bodyHandle && entry.bodyHandle.dispose) {
          try {
            entry.bodyHandle.dispose();
          } catch (e: any) {}
        }
        for (const d of entry.socketDisposers as any) {
          try {
            d();
          } catch (e: any) {}
        }
      }
      nodeEntries.clear();
      // ISSUE-8: drop the whole observation set in one call. Each node's unobserve already
      // rode its socketDisposers above; this is the belt-and-braces sweep for an entry whose
      // disposer was skipped, matching the socketReg.clear() directly below.
      if (nodeResizeObserver.current) {
        try {
          nodeResizeObserver.current.disconnect();
        } catch (e: any) {}
      }
      nodeResizeObserver.current = null;
      // ISSUE-6: whole-map clear so an unmount leaves nothing retained even if a
      // per-socket disposer was skipped (T-83-17). WR-03: also drop the active-pick
      // record — an unmount mid-gesture must not leave a stale pick behind.
      socketReg.clear();
      incompatibleMarked.clear();
      activePick.current = null;
      for (const [, entry] of connEntries as any) entry.dispose();
      connEntries.clear();
      // D-14: detach the three abort-path listeners before area.destroy() (T-83-18) —
      // otherwise they fire against a destroyed area after unmount and retain the
      // whole closure graph.
      if (onWindowPointerCancelClearIncompatible.current && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        try {
          window.removeEventListener('pointercancel', onWindowPointerCancelClearIncompatible.current);
        } catch (e: any) {}
      }
      if (onWindowKeydownClearIncompatible.current && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        try {
          window.removeEventListener('keydown', onWindowKeydownClearIncompatible.current);
        } catch (e: any) {}
      }
      if (onWindowBlurClearIncompatible.current && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        try {
          window.removeEventListener('blur', onWindowBlurClearIncompatible.current);
        } catch (e: any) {}
      }
      onWindowPointerCancelClearIncompatible.current = null;
      onWindowKeydownClearIncompatible.current = null;
      onWindowBlurClearIncompatible.current = null;
      if (area.current) area.current.destroy();
      // Null the handle after destroying it (quick-260823-qgi). Every top-level verb already
      // opens with an `if (!area) return` guard, but before this line those guards only caught
      // the BEFORE-mount window — after unmount `area` stayed truthy and pointed at a destroyed
      // scope, so a late verb call operated on a corpse. autoArrange() made that reachable in
      // practice: it now awaits a dynamic import, so the component can be torn down between the
      // call and the layout. Nulling here makes the existing guards mean what they say.
      area.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch0Cur = [graph];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    // T1.3 — keep the canvas's own last-written graph in sync with an EXTERNAL (non-
    // programmatic) consumer change, so undo/redo's "current" state tracks reality (our own
    // write-backs / restores set lastWrittenGraph synchronously under the programmatic guard;
    // this only refreshes it for a genuine outside edit).
    if (selfWriteInFlight.current) {
      // our own commitGraph write echoing back — lastWrittenGraph is already authoritative.
      selfWriteInFlight.current = false;
    } else if (!programmatic.current) {
      const c = structuredClone(currentGraph());
      if (c != null) lastWrittenGraph.current = c;
    }
    if (reconcileNodes.current) {
      Promise.resolve(reconcileNodes.current()).then(() => {
        if (reconcileConnections.current) reconcileConnections.current();
      });
    }
    // graph changed (nodes added/removed/moved) → refresh the minimap node rects.
    if (scheduleMinimapRedraw.current) scheduleMinimapRedraw.current();
    // Phase 74-04 fix: a graph change can resize the tracked node's box WITHOUT going
    // through rete's own translate/zoom pipe — the resize write-back (flushResizeWriteBack),
    // an undo/redo restore, and an external consumer edit all land here. Without this, the 4
    // corner handles stay stuck at their pre-change screen position (only re-tracking on the
    // NEXT unrelated node-move/pan/zoom/selection-change) instead of following the box like
    // the minimap rects above already do.
    if (scheduleResizerTrack.current) scheduleResizerTrack.current();
  }, [graph]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch1Cur = [portReg];
    const _watch1Prev = _watch1Seen.current;
    _watch1Seen.current = _watch1Cur;
    if (_watch1Prev === null || _watch1Cur.every((_v, _i) => Object.is(_v, _watch1Prev[_i]))) return;
    if (reconcileNodes.current) {
      Promise.resolve(reconcileNodes.current()).then(() => {
        if (reconcileConnections.current) reconcileConnections.current();
      });
    }
  }, [portReg]);
  useEffect(() => {
    const _watch2Cur = [typeReg];
    const _watch2Prev = _watch2Seen.current;
    _watch2Seen.current = _watch2Cur;
    if (_watch2Prev === null || _watch2Cur.every((_v, _i) => Object.is(_v, _watch2Prev[_i]))) return;
    if (reconcileNodes.current) reconcileNodes.current();
  }, [typeReg]);
  useEffect(() => {
    const _watch3Cur = [zoom];
    const _watch3Prev = _watch3Seen.current;
    _watch3Seen.current = _watch3Cur;
    if (_watch3Prev === null || _watch3Cur.every((_v, _i) => Object.is(_v, _watch3Prev[_i]))) return;
    const v = zoom;
    if (!area.current || typeof v !== 'number') return;
    if (v === area.current.area.transform.k) return;
    programmatic.current++;
    Promise.resolve(area.current.area.zoom(v)).finally(() => {
      programmatic.current--;
    });
  }, [zoom]);
  useEffect(() => {
    const _watch4Cur = [props.selectable];
    const _watch4Prev = _watch4Seen.current;
    _watch4Seen.current = _watch4Cur;
    if (_watch4Prev === null || _watch4Cur.every((_v, _i) => Object.is(_v, _watch4Prev[_i]))) return;
    const v = props.selectable;
    if (v === false) clearSelection();
  }, [props.selectable]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch5Cur = [props.readonly];
    const _watch5Prev = _watch5Seen.current;
    _watch5Seen.current = _watch5Cur;
    if (_watch5Prev === null || _watch5Cur.every((_v, _i) => Object.is(_v, _watch5Prev[_i]))) return;
    const v = props.readonly;
    if (v === true) clearSelection();
  }, [props.readonly]); // eslint-disable-line react-hooks/exhaustive-deps

  const _rozieExposeRef = useRef({ getEditor, getArea, addNode, removeNode, deleteNode, duplicateNode, addConnection, removeConnection, clear, zoomToFit, zoomTo, setCenter, setViewport, screenToFlowPosition, getNodes, getConnections, getTransform, autoArrange, undo, redo, canUndo, canRedo, getSelectedNodes, selectNode, clearSelection, selectAll, centerOnNode });
  _rozieExposeRef.current = { getEditor, getArea, addNode, removeNode, deleteNode, duplicateNode, addConnection, removeConnection, clear, zoomToFit, zoomTo, setCenter, setViewport, screenToFlowPosition, getNodes, getConnections, getTransform, autoArrange, undo, redo, canUndo, canRedo, getSelectedNodes, selectNode, clearSelection, selectAll, centerOnNode };
  useImperativeHandle(ref, () => ({ getEditor: (...args: Parameters<typeof getEditor>): ReturnType<typeof getEditor> => flushSync(() => _rozieExposeRef.current.getEditor(...args)), getArea: (...args: Parameters<typeof getArea>): ReturnType<typeof getArea> => flushSync(() => _rozieExposeRef.current.getArea(...args)), addNode: (...args: Parameters<typeof addNode>): ReturnType<typeof addNode> => flushSync(() => _rozieExposeRef.current.addNode(...args)), removeNode: (...args: Parameters<typeof removeNode>): ReturnType<typeof removeNode> => flushSync(() => _rozieExposeRef.current.removeNode(...args)), deleteNode: (...args: Parameters<typeof deleteNode>): ReturnType<typeof deleteNode> => flushSync(() => _rozieExposeRef.current.deleteNode(...args)), duplicateNode: (...args: Parameters<typeof duplicateNode>): ReturnType<typeof duplicateNode> => flushSync(() => _rozieExposeRef.current.duplicateNode(...args)), addConnection: (...args: Parameters<typeof addConnection>): ReturnType<typeof addConnection> => flushSync(() => _rozieExposeRef.current.addConnection(...args)), removeConnection: (...args: Parameters<typeof removeConnection>): ReturnType<typeof removeConnection> => flushSync(() => _rozieExposeRef.current.removeConnection(...args)), clear: (...args: Parameters<typeof clear>): ReturnType<typeof clear> => flushSync(() => _rozieExposeRef.current.clear(...args)), zoomToFit: (...args: Parameters<typeof zoomToFit>): ReturnType<typeof zoomToFit> => flushSync(() => _rozieExposeRef.current.zoomToFit(...args)), zoomTo: (...args: Parameters<typeof zoomTo>): ReturnType<typeof zoomTo> => flushSync(() => _rozieExposeRef.current.zoomTo(...args)), setCenter: (...args: Parameters<typeof setCenter>): ReturnType<typeof setCenter> => flushSync(() => _rozieExposeRef.current.setCenter(...args)), setViewport: (...args: Parameters<typeof setViewport>): ReturnType<typeof setViewport> => flushSync(() => _rozieExposeRef.current.setViewport(...args)), screenToFlowPosition: (...args: Parameters<typeof screenToFlowPosition>): ReturnType<typeof screenToFlowPosition> => flushSync(() => _rozieExposeRef.current.screenToFlowPosition(...args)), getNodes: (...args: Parameters<typeof getNodes>): ReturnType<typeof getNodes> => flushSync(() => _rozieExposeRef.current.getNodes(...args)), getConnections: (...args: Parameters<typeof getConnections>): ReturnType<typeof getConnections> => flushSync(() => _rozieExposeRef.current.getConnections(...args)), getTransform: (...args: Parameters<typeof getTransform>): ReturnType<typeof getTransform> => flushSync(() => _rozieExposeRef.current.getTransform(...args)), autoArrange: (...args: Parameters<typeof autoArrange>): ReturnType<typeof autoArrange> => flushSync(() => _rozieExposeRef.current.autoArrange(...args)), undo: (...args: Parameters<typeof undo>): ReturnType<typeof undo> => flushSync(() => _rozieExposeRef.current.undo(...args)), redo: (...args: Parameters<typeof redo>): ReturnType<typeof redo> => flushSync(() => _rozieExposeRef.current.redo(...args)), canUndo: (...args: Parameters<typeof canUndo>): ReturnType<typeof canUndo> => flushSync(() => _rozieExposeRef.current.canUndo(...args)), canRedo: (...args: Parameters<typeof canRedo>): ReturnType<typeof canRedo> => flushSync(() => _rozieExposeRef.current.canRedo(...args)), getSelectedNodes: (...args: Parameters<typeof getSelectedNodes>): ReturnType<typeof getSelectedNodes> => flushSync(() => _rozieExposeRef.current.getSelectedNodes(...args)), selectNode: (...args: Parameters<typeof selectNode>): ReturnType<typeof selectNode> => flushSync(() => _rozieExposeRef.current.selectNode(...args)), clearSelection: (...args: Parameters<typeof clearSelection>): ReturnType<typeof clearSelection> => flushSync(() => _rozieExposeRef.current.clearSelection(...args)), selectAll: (...args: Parameters<typeof selectAll>): ReturnType<typeof selectAll> => flushSync(() => _rozieExposeRef.current.selectAll(...args)), centerOnNode: (...args: Parameters<typeof centerOnNode>): ReturnType<typeof centerOnNode> => flushSync(() => _rozieExposeRef.current.centerOnNode(...args)) }), []);

  return (
    <__ctx_rete_canvas.Provider value={{
  // Register/replace a node TYPE template. `spec` carries an optional
  // `bodyRenderer(host, { node })` — the render-by-type projection (mounted per graph
  // node of this type into the engine body host, see renderNode). Whole-object replace.
  registerType: (type: any, spec: any) => {
    if (type != null) setTypeReg(prev => ({
      ...prev,
      [type]: spec
    }));
  },
  // Drop a type on <NodeType> unmount (whole-object replace).
  unregisterType: (type: any) => {
    setTypeReg(prev => {
      const t = {
        ...prev
      };
      delete t[type];
      return t;
    });
  },
  // A <Port> registers a port against its TYPE + side. Stored in the flat portReg
  // under a UNIQUE per-port key `type::side::key` so registration is order-independent
  // AND concurrency-safe: two <Port>s of the same type addTypePort in one React commit,
  // and a pure `{ ...portReg, [uniqueKey]: port }` write (functional setState) merges
  // both (an array read-modify-write under one type key would clobber). buildNode reads
  // the type's portReg entries on every run regardless of mount order. The unique key
  // also makes a re-fired addTypePort (late Lit context) idempotent — same key, same value.
  // `side` is derived by <Port> from which of output=/input= is set (output⇒'output', input⇒'input');
  // `portType` carries the port type that drives validate-types + the typed-port color.
  // `position` (F2) is the socket's VISUAL placement (left|right|top|bottom; default by
  // side) — drives the render-pipe socket layout + the connection-anchor axis.
  addTypePort: (type: any, side: any, key: any, portType: any, label: any, multiple: any, position: any) => {
    if (type == null || key == null) return;
    const portKey = type + '::' + side + '::' + key;
    setPortReg(prev => ({
      ...prev,
      [portKey]: {
        type,
        side,
        key,
        portType,
        label,
        multiple,
        position
      }
    }));
  },
  // Render-by-type callback target. Returns the engine-created body host div for a
  // graph node (nodeEntries.get(nodeId).body). The render-by-type projection mounts
  // the node's TYPE template `#body` INTO this host via $portals — the Wave-0 A3
  // finding (a Lit child cannot relocate its own shadow <slot> across the boundary),
  // so the body is projected by the parent reusing the $portals host discipline.
  bodyHostFor: (nodeId: any) => {
    const entry = nodeEntries.get(nodeId);
    return entry ? entry.body : null;
  }
}}>
    <>
    <div ref={canvasEl} tabIndex={0} {...attrs} className={clsx(clsx("rozie-flow-canvas", { "rozie-flow-canvas--lines": props.background === 'lines', "rozie-flow-canvas--cross": props.background === 'cross', "rozie-flow-canvas--none": props.background === 'none' }), (attrs.className as string | undefined))} data-rozie-s-cd396d6a="">
      
      {!!(props.controls) && <div className={"rozie-flow-controls"} data-rozie-s-cd396d6a="">
        <button type="button" className={"rozie-flow-controls__btn"} data-testid="flow-zoom-in" aria-label="Zoom in" onClick={controlZoomIn} data-rozie-s-cd396d6a="">+</button>
        <button type="button" className={"rozie-flow-controls__btn"} data-testid="flow-zoom-out" aria-label="Zoom out" onClick={controlZoomOut} data-rozie-s-cd396d6a="">&#8722;</button>
        <button type="button" className={"rozie-flow-controls__btn"} data-testid="flow-fit" aria-label="Fit view" onClick={controlFit} data-rozie-s-cd396d6a="">&#9744;</button>
        
        {!!(props.marquee) && <button type="button" className={clsx("rozie-flow-controls__btn", { "is-active": mode === 'select' })} data-testid="flow-mode" aria-label={rozieAttr(mode === 'select' ? 'Select mode (click to pan)' : 'Pan mode (click to select)')} onClick={toggleMode} data-rozie-s-cd396d6a="">{rozieDisplay(mode === 'select' ? '▢' : '✥')}</button>}
      </div>}
      
      {!!(props.minimap) && <div className={"rozie-flow-minimap"} ref={minimapEl} data-testid="flow-minimap" data-rozie-s-cd396d6a="" />}
      
      <div className={"rozie-flow-marquee"} ref={marqueeEl} data-testid="flow-marquee" data-rozie-s-cd396d6a="" />
      
      <div className={"rozie-flow-resize-handle rozie-flow-resize-handle--nw"} ref={resizeHandleNwEl} data-testid="flow-resize-handle-nw" data-rozie-s-cd396d6a="" />
      <div className={"rozie-flow-resize-handle rozie-flow-resize-handle--ne"} ref={resizeHandleNeEl} data-testid="flow-resize-handle-ne" data-rozie-s-cd396d6a="" />
      <div className={"rozie-flow-resize-handle rozie-flow-resize-handle--sw"} ref={resizeHandleSwEl} data-testid="flow-resize-handle-sw" data-rozie-s-cd396d6a="" />
      <div className={"rozie-flow-resize-handle rozie-flow-resize-handle--se"} ref={resizeHandleSeEl} data-testid="flow-resize-handle-se" data-rozie-s-cd396d6a="" />
      
      {!!(props.nodeToolbar) && <div className={"rozie-flow-toolbar"} ref={toolbarEl} data-testid="flow-toolbar" data-rozie-s-cd396d6a="" />}
    </div>





    {(typeof (props.children ?? props.slots?.['']) === 'function' ? ((props.children ?? props.slots?.['']) as Function)() : (props.children ?? props.slots?.['']))}
      <_RoziePortalHost store={_roziePortalStore} />
    </>
    </__ctx_rete_canvas.Provider>
  );
});
export default FlowCanvas;
