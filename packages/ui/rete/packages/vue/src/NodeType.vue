<template>




<div class="rozie-node-type-children" style="display:none"><slot></slot></div>

</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false });

import { Fragment, getCurrentInstance, h, inject, onBeforeUnmount, onMounted, onUpdated, provide, render, useSlots, watch } from 'vue';

const props = withDefaults(
  defineProps<{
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
     * <NodeType type="task" :width="240"><Port output="out" /></NodeType>
     */
    width?: number | null;
    /**
     * Fixed height (px) for EVERY node of this type. Unset (the default) auto-sizes to the body. Same precedence as `width`: a node instance's own `height` overrides it, and `minHeight`/`maxHeight` clamp the result.
     * @example
     * <NodeType type="task" :height="120"><Port output="out" /></NodeType>
     */
    height?: number | null;
    /**
     * Minimum width (px) for this type. Clamps the RENDERED box whatever its size came from — auto-sized body content, an authored `width`, or a resize gesture — and bounds how far a corner-drag may shrink it. Falls back to a small sane default (~40px) if resizable is true and this is unset, so a node can never be dragged to 0px.
     */
    minWidth?: number | null;
    /**
     * Minimum height (px) for this type. Clamps the RENDERED box whatever its size came from, and bounds how far a corner-drag may shrink it. Falls back to a small sane default (~40px) if resizable is true and this is unset, so a node can never be dragged to 0px.
     */
    minHeight?: number | null;
    /**
     * Maximum width (px) for this type. Clamps the RENDERED box whatever its size came from — auto-sized body content, an authored `width`, or a resize gesture — so body content can never stretch a node past it. Unset = unbounded.
     */
    maxWidth?: number | null;
    /**
     * Maximum height (px) for this type. Clamps the RENDERED box whatever its size came from, so body content can never stretch a node past it. Unset = unbounded.
     */
    maxHeight?: number | null;
  }>(),
  { resizable: false, width: null, height: null, minWidth: null, minHeight: null, maxWidth: null, maxHeight: null }
);

defineSlots<{
  body(props: { node: any; selected: any; emit: any }): any;
  default(props: {  }): any;
}>();

const slots = useSlots();

const canvas = inject('rete:canvas');

interface ReactivePortalHandle {
  update(scope: unknown): void;
  dispose(): void;
}
// Portal context bridge: render slot content under the wrapper's app context + provides.
const __roziePortalVm = getCurrentInstance() as unknown as {
  appContext: Record<string, unknown>;
  provides: Record<string | symbol, unknown>;
} | null;
const __roziePortalBridge = Object.assign(
  (p: { nodes: unknown }) => h(Fragment, null, p.nodes as never),
  { props: ['nodes'] },
);
const __rozieRenderPortal = (container: HTMLElement, nodes: unknown): void => {
  const vnode = h(__roziePortalBridge as never, { nodes });
  if (__roziePortalVm) {
    vnode.appContext = { ...__roziePortalVm.appContext, provides: __roziePortalVm.provides } as never;
  }
  render(vnode, container);
};
const portalContainers = new Set<HTMLElement>();
const portals = {
  body: (container: HTMLElement, scope: { node: unknown; selected: unknown; emit: unknown }): ReactivePortalHandle => {
    const slotFn = slots.body;
    if (!slotFn) return { update() {}, dispose() {} };
    // Spike 004: portal-scope attribute injection. Cascades the @portal
    // body { … } selectors from the unscoped <style> block below into
    // the engine-owned subtree.
    container.setAttribute('data-rozie-portal-body', '372f9492');
    const renderScope = (s: unknown): void => {
      __rozieRenderPortal(container, slotFn(s));
    };
    renderScope(scope);
    portalContainers.add(container);
    return {
      update: (s: unknown): void => renderScope(s),
      dispose: (): void => {
        render(null, container);
        portalContainers.delete(container);
      },
    };
  },
};
onBeforeUnmount(() => {
  for (const container of portalContainers) render(null, container);
  portalContainers.clear();
});

// $inject is typed `unknown` (Phase 36 D-4: no rich type synthesis yet), which the
// STRICT BUNDLED-LEAF tsc rejects on `.registerType(...)` (TS2339). The .rozie-native
// fix is the null-let → `any` typeNeutralize idiom: alias the injected API through
// a MODULE-SCOPE `let cv = null` (typeNeutralize types it `any`). Module-scope (not
// hook-local) so the alias is in scope from the Solid teardown — which the Solid
// emitter hoists into a sibling onCleanup() OUTSIDE the mount closure (the MapLibre
// Source/Layer lesson). ZERO emitter change.
let cv: any = null;
cv = canvas;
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
let bodyHandles: any = null;
bodyHandles = new Set();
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
const mountBody = (host: any, scope: any) => {
  if (!host) return null;
  const s = scope || {};
  const h = portals.body(host, {
    node: s.node,
    selected: s.selected,
    emit: s.emit
  });
  if (!h) return null;
  bodyHandles.add(h);
  return {
    update: (next: any) => {
      if (h && h.update) {
        try {
          return h.update(next);
        } catch (e: any) {}
      }
    },
    dispose: () => {
      bodyHandles.delete(h);
      if (h && h.dispose) {
        try {
          h.dispose();
        } catch (e: any) {}
      }
    }
  };
};
// idempotency flag so a reactive late-context registration (Lit async first
// paint, REQ-30) and the $onMount registration never double-register the type.
let registered = false;
// the canvas TYPE spec builder — shared by the $onMount register and the late-context
// $onUpdate below. The bodyRenderer render-callback is invoked by the canvas's
// renderNode (per graph node of this type) from the canvas's own render scope with
// the engine `body` host div + the { node, selected, emit } scope; the NodeType then
// mounts its OWN `body` portal slot INTO that host via $portals.body — reusing the
// shipped reactive-portal machinery (6/6 green on the config-array `node` path). NO
// framework DOM is relocated. Returns { dispose } so the canvas can tear the body
// projection down on node unmount / port-resync.
const buildSpec = () => ({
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
});

provide('rete:nodeType', {
  get type() {
    return props.type;
  },
  addPort: (side: any, key: any, portType: any, label: any, multiple: any, position: any) => {
    if (cv) cv.addTypePort(props.type, side, key, portType, label, multiple, position);
  }
});

let _cleanup_0: (() => void) | undefined;
onMounted(() => {
  // register this TYPE's spec INCLUDING the bodyRenderer callback. The canvas's
  // renderNode resolves typeReg[node.type].bodyRenderer for every graph node of this
  // type and projects the body into the engine host. On Lit the injected canvas may
  // still be undefined here (REQ-30 async context); the $onUpdate below performs the
  // registration once the value arrives.
  if (cv && !registered) {
    registered = true;
    cv.registerType(props.type, buildSpec());
  }
  _cleanup_0 = () => {
    // sweep any body projections still live at teardown (the canvas normally disposes
    // each per node unmount, but a component-level unmount must clean any stragglers).
    if (bodyHandles) {
      for (const h of bodyHandles as any) {
        if (h && h.dispose) {
          try {
            h.dispose();
          } catch (e: any) {}
        }
      }
      bodyHandles.clear();
    }
    // Reset the idempotency latch: the registration this mount made is gone (unregisterType
    // below), so a REPLAYED mount (React StrictMode's dev double-invoke, a Lit disconnect /
    // reconnect) must register again. Without this the replay saw `registered === true`,
    // skipped registerType, and the type's #body portal was never projected.
    registered = false;
    if (cv) cv.unregisterType(props.type);
  };
});
onBeforeUnmount(() => { _cleanup_0?.(); });
onUpdated(() => {
  if (registered) return;
  const live = canvas;
  if (live == null) return;
  cv = live;
  registered = true;
  cv.registerType(props.type, buildSpec());
});

watch(() => props.type, () => {
  if (cv) cv.registerType(props.type, buildSpec());
}, { flush: 'post' });
</script>
