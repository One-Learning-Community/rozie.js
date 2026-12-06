/**
 * Portal-slot primitive (Spike 003) — Vue-target scaffolding.
 *
 * Synthesizes the per-target portal-mount machinery for a Rozie wrapper that
 * uses `<slot name="X" portal />`. Two artefacts:
 *
 *   1. `setupLines`         — declared at script-setup top level (after
 *                              residual + before lifecycle). Includes:
 *                                - `const portalContainers = new Set<HTMLElement>();`
 *                                - `const portals = { X: (...) => {...} };`
 *                                - `onBeforeUnmount(() => { /* bulk dispose *\/ });`
 *
 * The `const slots = useSlots();` declaration is emitted by emitScript when
 * either portals are present OR the rewriter saw `$slots.X` in user code;
 * portal methods read fills via `slots.${slotName}`.
 *
 * The portal closure wraps Vue 3's imperative `render(h(...), container)` /
 * `render(null, container)` mount-API in the `$portals.NAME(container, scope)
 * => disposeFn` contract per Spike 002 Demo.vue ground truth.
 *
 * Vue runs onBeforeUnmount in REVERSE registration order. We register the
 * bulk-dispose hook AFTER the user's lifecycle so it executes BEFORE the
 * user's engine.destroy() — otherwise we'd unmount Vue trees from already-
 * detached containers.
 *
 * Context (Quick 261205-m0z, D-11): a vnode mounted with the bare `render(vnode, container)`
 * has no parent component and the EMPTY app context, so `inject()` in the portal content
 * found nothing: not the app's `provide`, not a `provide()` of an ancestor of the wrapper,
 * not a Rozie `$provide`. Every portal therefore mounts through a one-component bridge
 * (`__roziePortalBridge`) whose root vnode carries the wrapper's app context with `provides`
 * set to the wrapper instance's own provides chain; the bridge's children inherit it through
 * Vue's normal `parent.provides` link. `provides` is read at CALL time (a `provide()` in the
 * wrapper's setup creates the instance's own object lazily, so it can differ from setup
 * start). The render stays imperative and synchronous (a `<Teleport>` would move it to the
 * next patch and break the synchronous contract engines rely on), and the slot vnodes are
 * still built at call time, outside any render effect, exactly as before.
 *
 * V1 reactivity constraint (REQ-5): portal slots are NOT reactive after mount.
 */
import type { IRComponent, SlotDecl } from '@rozie/core';
import { portalAttrName } from '../../../../core/src/codegen/portalCss.js';
import { portalScopeType } from '../../../../core/src/codegen/slotParamTypeLowering.js';
import { portalKey } from '../../../../core/src/ir/types.js';
import type { VueImportCollector } from '../rewrite/collectVueImports.js';

/**
 * Spike 004 — portal-scope `setAttribute` line, or '' when no scopeHash.
 *
 * Open question Q4 resolution: the attribute is set on the per-cell
 * `container` (the value passed to the portal closure), NOT on the wrapper
 * root once. The spike's vanilla smoke used root-once, but all 6 hand-written
 * exemplars — the structural snapshot contract — set it per-container. A
 * portal closure runs once per cell so the cost is negligible.
 */
function setAttrLine(slotName: string, scopeHash: string): string {
  if (scopeHash.length === 0) return '';
  return (
    `    // Spike 004: portal-scope attribute injection. Cascades the @portal\n` +
    `    // ${slotName} { … } selectors from the unscoped <style> block below into\n` +
    `    // the engine-owned subtree.\n` +
    `    container.setAttribute('${portalAttrName(slotName)}', '${scopeHash}');\n`
  );
}

/**
 * The `{ update, dispose }` interface a reactive portal slot's method returns.
 * Emitted once into script-setup when any reactive portal slot is present
 * (REQ-22). Non-reactive slots keep the `() => void` shape verbatim.
 */
const REACTIVE_HANDLE_INTERFACE_VUE =
  'interface ReactivePortalHandle {\n' +
  '  update(scope: unknown): void;\n' +
  '  dispose(): void;\n' +
  '}';

/**
 * The context bridge shared by every portal closure (D-11). `nodes` is the slot's vnode
 * array, built by the caller at call time; the bridge only renders it as a fragment so the
 * slot's nodes stay direct children of the engine-owned container. The root vnode gets the
 * wrapper's app context with the wrapper instance's `provides` chain (read lazily, see the
 * file header).
 */
const PORTAL_BRIDGE_LINES =
  '// Portal context bridge: render slot content under the wrapper\'s app context + provides.\n' +
  'const __roziePortalVm = getCurrentInstance() as unknown as {\n' +
  '  appContext: Record<string, unknown>;\n' +
  '  provides: Record<string | symbol, unknown>;\n' +
  '} | null;\n' +
  'const __roziePortalBridge = Object.assign(\n' +
  '  (p: { nodes: unknown }) => h(Fragment, null, p.nodes as never),\n' +
  "  { props: ['nodes'] },\n" +
  ');\n' +
  'const __rozieRenderPortal = (container: HTMLElement, nodes: unknown): void => {\n' +
  '  const vnode = h(__roziePortalBridge as never, { nodes });\n' +
  '  if (__roziePortalVm) {\n' +
  '    vnode.appContext = { ...__roziePortalVm.appContext, provides: __roziePortalVm.provides } as never;\n' +
  '  }\n' +
  '  render(vnode, container);\n' +
  '};';

/** Build the per-slot method body for the portals closure. */
function buildSlotMethod(slot: SlotDecl, scopeHash: string): string {
  if (slot.isReactive === true) return buildReactiveSlotMethod(slot, scopeHash);
  // Phase 37: the closure KEY and the `slots.<name>` source both use the
  // effective portal key — `default` for the DEFAULT (unnamed) portal slot, so
  // `slots.default` (Vue's built-in default slot fn) is the content source.
  const slotName = portalKey(slot);
  // Scope type from portalParamNames; falls back to `unknown` when omitted.
  const scopeType = portalScopeType(slot);
  // Wrap the slot's VNode array in a `Fragment` so the rendered output has
  // NO extra wrapper element — the slot's nodes become direct children of
  // `container`. An earlier `h('div', null, slotFn(scope))` version added an
  // unstyled <div> wrapper inside each engine-owned cell, which broke any
  // inline styles the engine set on the cell container (display: flex / gap
  // applied to container, but the slot content lived one level deeper and
  // wasn't affected). Fragment is the Vue idiom for "render these vnodes
  // here without an extra host element."
  return (
    `  ${slotName}: (container: HTMLElement, scope: ${scopeType}): (() => void) => {\n` +
    `    const slotFn = slots.${slotName};\n` +
    `    if (!slotFn) return () => {};\n` +
    setAttrLine(slotName, scopeHash) +
    `    __rozieRenderPortal(container, slotFn(scope));\n` +
    `    portalContainers.add(container);\n` +
    `    return () => {\n` +
    `      render(null, container);\n` +
    `      portalContainers.delete(container);\n` +
    `    };\n` +
    `  },`
  );
}

/**
 * Phase 33 / REQ-22 — reactive portal-slot method body.
 *
 * Δ vs mount-once: returns `{ update, dispose }`. The CONTAINER is retained;
 * `update(s)` re-runs `__rozieRenderPortal(container, slotFn(s))` — Vue's
 * runtime diffs the new bridge vnode against the container's `_vnode` and
 * patches in place (same-type root keeps DOM identity, no remount; a fresh
 * `nodes` array is a changed prop, so the bridge re-renders synchronously). dispose() calls
 * `render(null, container)` (mount-once teardown, unchanged). Mirrors spike
 * 007 vue.reactive-portal.ts.
 */
function buildReactiveSlotMethod(slot: SlotDecl, scopeHash: string): string {
  const slotName = portalKey(slot);
  const scopeType = portalScopeType(slot);
  return (
    `  ${slotName}: (container: HTMLElement, scope: ${scopeType}): ReactivePortalHandle => {\n` +
    `    const slotFn = slots.${slotName};\n` +
    `    if (!slotFn) return { update() {}, dispose() {} };\n` +
    setAttrLine(slotName, scopeHash) +
    `    const renderScope = (s: unknown): void => {\n` +
    `      __rozieRenderPortal(container, slotFn(s));\n` +
    `    };\n` +
    `    renderScope(scope);\n` +
    `    portalContainers.add(container);\n` +
    `    return {\n` +
    `      update: (s: unknown): void => renderScope(s),\n` +
    `      dispose: (): void => {\n` +
    `        render(null, container);\n` +
    `        portalContainers.delete(container);\n` +
    `      },\n` +
    `    };\n` +
    `  },`
  );
}

export interface PortalsEmit {
  hasPortals: boolean;
  /** Lines to splice between residual and lifecycle sections. */
  setupLines: string;
}

export function emitPortals(
  ir: IRComponent,
  imports: VueImportCollector,
  scopeHash: string = '',
): PortalsEmit {
  const portals = ir.slots.filter((s) => s.isPortal === true);
  if (portals.length === 0) {
    return { hasPortals: false, setupLines: '' };
  }

  imports.use('Fragment');
  imports.use('getCurrentInstance');
  imports.use('h');
  imports.use('render');
  // useSlots() is imported + declared by emitScript via the slotsUsed flag.
  imports.use('onBeforeUnmount');

  const methodLines = portals.map((slot) => buildSlotMethod(slot, scopeHash)).join('\n');
  const hasReactive = portals.some((s) => s.isReactive === true);
  const lines = [
    ...(hasReactive ? [REACTIVE_HANDLE_INTERFACE_VUE] : []),
    PORTAL_BRIDGE_LINES,
    'const portalContainers = new Set<HTMLElement>();',
    `const portals = {\n${methodLines}\n};`,
    'onBeforeUnmount(() => {',
    '  for (const container of portalContainers) render(null, container);',
    '  portalContainers.clear();',
    '});',
  ];

  return { hasPortals: true, setupLines: lines.join('\n') };
}
