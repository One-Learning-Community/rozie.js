import { useCallback, useContext, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { memo as _rozieMemo, useEffect as _rozieUseEffect, useSyncExternalStore as _rozieUseSyncExternalStore } from 'react';
import { rozieContext } from '@rozie/runtime-react';

interface BodyCtx { node: any; selected: any; emit: any; }

interface NodeTypeProps {
  /**
   * The node TYPE id (required). Every graph node whose `type` matches renders this template and uses this type's `<Port>` schema. There is no id/x/y here — this is a render-by-type TEMPLATE, not an instance; instance identity and position live in the bound `graph` model.
   * @example
   * <NodeType type="source"><Port output="num" type="number" /></NodeType>
   */
  type: string;
  /**
   * Opt this node TYPE into corner-handle resizing (default OFF). When true, selecting a node of this type shows 4 corner drag handles (the React Flow <NodeResizer/> parity); dragging one persists an explicit node.width/node.height (a fixed box, D-07) that overrides auto-sizing for that node instance. A double-click on a handle resets the node back to auto-size.
   */
  resizable?: boolean;
  /**
   * Fixed width (px) for EVERY node of this type — the design-consistency knob, so a node does not resize as its `#body` content changes. Unset (the default) auto-sizes to the body. A node instance's own `width` in the bound graph (what a `resizable` corner-drag persists) overrides this; `minWidth`/`maxWidth` clamp whichever wins. An explicit width also lowers the default 140px node floor, so a value below it renders as authored.
   * @example
   * <NodeType type="task" width={240}><Port output="out" /></NodeType>
   */
  width?: (number) | null;
  /**
   * Fixed height (px) for EVERY node of this type. Unset (the default) auto-sizes to the body. Same precedence as `width`: a node instance's own `height` overrides it, and `minHeight`/`maxHeight` clamp the result.
   * @example
   * <NodeType type="task" height={120}><Port output="out" /></NodeType>
   */
  height?: (number) | null;
  /**
   * Minimum width (px) for this type. Clamps the RENDERED box whatever its size came from — auto-sized body content, an authored `width`, or a resize gesture — and bounds how far a corner-drag may shrink it. Falls back to a small sane default (~40px) if resizable is true and this is unset, so a node can never be dragged to 0px.
   */
  minWidth?: (number) | null;
  /**
   * Minimum height (px) for this type. Clamps the RENDERED box whatever its size came from, and bounds how far a corner-drag may shrink it. Falls back to a small sane default (~40px) if resizable is true and this is unset, so a node can never be dragged to 0px.
   */
  minHeight?: (number) | null;
  /**
   * Maximum width (px) for this type. Clamps the RENDERED box whatever its size came from — auto-sized body content, an authored `width`, or a resize gesture — so body content can never stretch a node past it. Unset = unbounded.
   */
  maxWidth?: (number) | null;
  /**
   * Maximum height (px) for this type. Clamps the RENDERED box whatever its size came from, so body content can never stretch a node past it. Unset = unbounded.
   */
  maxHeight?: (number) | null;
  renderBody?: (ctx: BodyCtx) => ReactNode;
  children?: ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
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

export default function NodeType(_props: NodeTypeProps): JSX.Element {
  const canvas = useContext(rozieContext("rete:canvas"));
  const __ctx_rete_nodeType = rozieContext("rete:nodeType");
  const _roziePortalStore = useState(_rozieCreatePortalStore)[0];
  const props: Omit<NodeTypeProps, 'resizable' | 'width' | 'height' | 'minWidth' | 'minHeight' | 'maxWidth' | 'maxHeight'> & { resizable: boolean; width: (number) | null; height: (number) | null; minWidth: (number) | null; minHeight: (number) | null; maxWidth: (number) | null; maxHeight: (number) | null } = {
    ..._props,
    resizable: _props.resizable ?? false,
    width: _props.width ?? null,
    height: _props.height ?? null,
    minWidth: _props.minWidth ?? null,
    minHeight: _props.minHeight ?? null,
    maxWidth: _props.maxWidth ?? null,
    maxHeight: _props.maxHeight ?? null,
  };
  const _renderBodyRef = useRef(props.renderBody);
  _renderBodyRef.current = props.renderBody;
  interface ReactivePortalHandle {
    update(scope: unknown): void;
    dispose(): void;
  }
  const portals = {
    body: (container: HTMLElement, scope: { node: unknown; selected: unknown; emit: unknown }): ReactivePortalHandle => {
      const slot = _renderBodyRef.current ?? props.slots?.['body'];
      if (typeof slot !== 'function') return { update() {}, dispose() {} };
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal body { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-body', '372f9492');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return {
        update: (s: { node: unknown; selected: unknown; emit: unknown }): void => _roziePortalStore.update(entryKey, slot(s)),
        dispose: (): void => _roziePortalStore.remove(entryKey),
      };
    },
  };
  const cv = useRef<any>(null);
  const registered = useRef(false);
  const bodyHandles = useRef<any>(null);
  const _typeRef = useRef(props.type);
  _typeRef.current = props.type;
  const _watch0Seen = useRef<unknown[] | null>(null);

  cv.current = canvas;

  // The live $portals.body handle ({ dispose }) returned by the parent-invoked
  // bodyRenderer callback. Module-scope `any` so the teardown — which the Solid
  // emitter hoists into a sibling onCleanup() OUTSIDE the mount closure — can dispose
  // it. (A NodeType type-template projects ONE body root per graph node; the canvas
  // disposes per-node on node unmount, this is the last-projection handle.)
  //
  // PER-NODE FIX: a Set of INDEPENDENT handles — ONE PER GRAPH NODE of this type.
  // render-by-type calls bodyRenderer once per node a->b->c; the old single-handle
  // form disposed the PRIOR node's body on each call, leaving only the LAST node of
  // the type rendered (3 nodes, 1 body — the count-only-VR-masking bug). Each call now
  // mounts an INDEPENDENT handle and disposes NONE of its siblings; the canvas already
  // owns per-node disposal (entry.bodyHandle in nodeEntries, torn down on node unmount).
  // Module-scope `any` so the Solid-hoisted teardown can sweep any leftovers. This is
  // the controlled-graph analog of FlowCanvas's per-node $portals.node handle map.
  bodyHandles.current = new Set();

  // The body-mount closure. Mounts an INDEPENDENT body root PER graph node (the
  // canvas calls this once per node of the type), so every instance keeps its OWN
  // #body — it must NOT dispose any sibling's handle (the bug: a single shared
  // handle torn down on each call left only the LAST node rendered). Each returned
  // { dispose } is wrapped to deregister ITSELF from `bodyHandles` when the canvas
  // disposes that node's projection (entry.bodyHandle on node unmount / port-resync);
  // a leftover handle is swept by the component teardown in $onMount. Historically
  // this closure was DEFINED INSIDE $onMount as a bridge for a mount-scoped `portals`
  // local on React/Angular/Lit — quick 260829-gbs removed that bridge after quick
  // 260829-cd4 hoisted the portals closure to component scope on all six targets, so
  // `$portals.body` now resolves correctly from this top-level closure directly.
  function mountBody(host: any, scope: any) {
    if (!host) return null;
    const s = scope || {};
    const h = portals.body(host, {
      node: s.node,
      selected: s.selected,
      emit: s.emit
    });
    if (!h) return null;
    bodyHandles.current.add(h);
    return {
      update: (next: any) => {
        if (h && h.update) {
          try {
            return h.update(next);
          } catch (e: any) {}
        }
      },
      dispose: () => {
        bodyHandles.current.delete(h);
        if (h && h.dispose) {
          try {
            h.dispose();
          } catch (e: any) {}
        }
      }
    };
  }

  // idempotency flag so a reactive late-context registration (Lit async first
  // paint, REQ-30) and the $onMount registration never double-register the type.
  // the canvas TYPE spec builder — shared by the $onMount register and the late-context
  // $onUpdate below. The bodyRenderer render-callback is invoked by the canvas's
  // renderNode (per graph node of this type) from the canvas's own render scope with
  // the engine `body` host div + the { node, selected, emit } scope; the NodeType then
  // mounts its OWN `body` portal slot INTO that host via $portals.body — reusing the
  // shipped reactive-portal machinery (6/6 green on the config-array `node` path). NO
  // framework DOM is relocated. Returns { dispose } so the canvas can tear the body
  // projection down on node unmount / port-resync.
  const buildSpec = useCallback(() => ({
    type: props.type,
    // RENDER-BY-TYPE callback: the canvas hands the engine body host + scope; delegate
    // to the top-level mountBody closure. Returns the { dispose } handle.
    bodyRenderer: (host: any, scope: any) => {
      // try/catch so a per-target portal-render hiccup (e.g. a Lit lit-html "cannot
      // find node" when re-rendering into an engine-owned host the area re-created)
      // can NEVER abort the canvas's renderNode loop — a thrown bodyRenderer would
      // propagate out of area.update/addNode and stop the whole graph from building.
      if (host) {
        try {
          return mountBody(host, scope);
        } catch (e: any) {}
      }
      return null;
    },
    // NodeResizer (D-14/D-17): carried into the canvas's typeReg registry so
    // renderNode/the resize gesture can read resizable/min/max for this type.
    resizable: props.resizable,
    // 260825-mip: the type-level authored box, read by renderNode's resolveNodeBox.
    width: props.width,
    height: props.height,
    minWidth: props.minWidth,
    minHeight: props.minHeight,
    maxWidth: props.maxWidth,
    maxHeight: props.maxHeight
  }), [mountBody, props.height, props.maxHeight, props.maxWidth, props.minHeight, props.minWidth, props.resizable, props.type, props.width]);

  const _buildSpecRef = useRef(buildSpec);
  _buildSpecRef.current = buildSpec;
  useEffect(() => {
    // register this TYPE's spec INCLUDING the bodyRenderer callback. The canvas's
    // renderNode resolves typeReg[node.type].bodyRenderer for every graph node of this
    // type and projects the body into the engine host. On Lit the injected canvas may
    // still be undefined here (REQ-30 async context); the $onUpdate below performs the
    // registration once the value arrives.
    if (cv.current && !registered.current) {
      registered.current = true;
      cv.current.registerType(_typeRef.current, _buildSpecRef.current());
    }
    return () => {
      _roziePortalStore.clear();
      // sweep any body projections still live at teardown (the canvas normally disposes
      // each per node unmount, but a component-level unmount must clean any stragglers).
      if (bodyHandles.current) {
        for (const h of bodyHandles.current as any) {
          if (h && h.dispose) {
            try {
              h.dispose();
            } catch (e: any) {}
          }
        }
        bodyHandles.current.clear();
      }
      // Reset the idempotency latch: the registration this mount made is gone (unregisterType
      // below), so a REPLAYED mount (React StrictMode's dev double-invoke, a Lit disconnect /
      // reconnect) must register again. Without this the replay saw `registered === true`,
      // skipped registerType, and the type's #body portal was never projected.
      registered.current = false;
      if (cv.current) cv.current.unregisterType(_typeRef.current);
    };
  }, []);
  useEffect(() => {
    if (registered.current) return;
    const live = canvas;
    if (live == null) return;
    cv.current = live;
    registered.current = true;
    cv.current.registerType(_typeRef.current, buildSpec());
  }, [buildSpec, canvas, cv, registered]);
  useEffect(() => {
    const _watch0Cur = [props.type];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    if (cv.current) cv.current.registerType(props.type, buildSpec());
  }, [props.type]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <__ctx_rete_nodeType.Provider value={{
  get type() {
    return props.type;
  },
  addPort: (side: any, key: any, portType: any, label: any, multiple: any, position: any) => {
    if (cv.current) cv.current.addTypePort(props.type, side, key, portType, label, multiple, position);
  }
}}>
    <>



    <div className={"rozie-node-type-children"} style={{ display: "none" }} data-rozie-s-372f9492="">{(typeof (props.children ?? props.slots?.['']) === 'function' ? ((props.children ?? props.slots?.['']) as Function)() : (props.children ?? props.slots?.['']))}</div>
      <_RoziePortalHost store={_roziePortalStore} />
    </>
    </__ctx_rete_nodeType.Provider>
  );
}
