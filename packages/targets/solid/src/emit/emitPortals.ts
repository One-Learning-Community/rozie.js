/**
 * Portal-slot primitive (Spike 003) — Solid-target scaffolding.
 *
 * Synthesizes the per-target portal-mount machinery for a Rozie wrapper that
 * uses `<slot name="X" portal />`. Two artefacts:
 *
 *   1. `setupLines` — declared at component-body top (after hooks, before
 *                     lifecycle). Includes:
 *                      - `const portalDisposers = new Set<() => void>();`
 *                      - `const portals = { X: (...) => {...} };`
 *                      - `onCleanup(() => { /* bulk dispose *\/ });`
 *
 * Solid's `render(fn, container)` returns the dispose function directly —
 * cleanest fit of all 6 targets per Spike 002. Slot field convention matches
 * existing Solid scoped slots: `<slotName>Slot` (e.g., `eventSlot`).
 *
 * Context (Quick 261205-m0z, D-11): `render()` builds a new root whose context comes from the
 * Owner that is CURRENT when it is called. A portal called while the wrapper's own owner is
 * current (`onMount`) happened to inherit the ancestors' contexts; one called later from an
 * engine event, a timer or after an `await` (no Owner) lost them. The wrapper's Owner is
 * therefore captured at setup (`getOwner()`) and every `render()` runs under it
 * (`runWithOwner`), so portal content reads every context above the wrapper whenever the
 * engine calls it. The root is still disposed by the closure's own dispose function and the
 * bulk `onCleanup`, as before.
 *
 * V1 reactivity constraint (REQ-5): portal slots are NOT reactive after mount.
 */
import type { IRComponent, SlotDecl } from '@rozie/core';
import { portalAttrName } from '../../../../core/src/codegen/portalCss.js';
import { portalScopeType } from '../../../../core/src/codegen/slotParamTypeLowering.js';
import { portalKey } from '../../../../core/src/ir/types.js';

/**
 * Spike 004 — portal-scope `setAttribute` line, or '' when no scopeHash.
 *
 * Open question Q4 resolution: the attribute is set on the per-cell
 * `container` (the value passed to the portal closure), NOT on the wrapper
 * root once. All 6 hand-written exemplars set it per-container.
 */
function setAttrLine(slotName: string, scopeHash: string): string {
  if (scopeHash.length === 0) return '';
  return (
    `    // Spike 004: portal-scope attribute injection.\n` +
    `    container.setAttribute('${portalAttrName(slotName)}', '${scopeHash}');\n`
  );
}

/**
 * The `{ update, dispose }` interface a reactive portal slot's method returns.
 * Emitted once into the component body when any reactive portal slot is present
 * (REQ-22). Non-reactive slots keep the `() => void` shape verbatim.
 */
const REACTIVE_HANDLE_INTERFACE_SOLID =
  'interface ReactivePortalHandle {\n' +
  '  update(scope: unknown): void;\n' +
  '  dispose(): void;\n' +
  '}';

/**
 * The Owner capture + the `render()` wrapper every portal closure calls (D-11). The Owner is
 * read once at setup; `runWithOwner` makes it current for the duration of the `render()` call
 * so the new root inherits its context chain.
 */
const PORTAL_OWNER_LINES =
  '// Portal context: render slot content under the wrapper\'s Owner so it inherits every context above.\n' +
  'const __roziePortalOwner = getOwner();\n' +
  'const __rozieRenderPortal = (fn: () => import(\'solid-js\').JSX.Element, container: HTMLElement): (() => void) =>\n' +
  '  runWithOwner(__roziePortalOwner, () => render(fn, container)) as () => void;';

/**
 * Phase 37 — Solid slot-content source + render expressions.
 *
 * Named portal slots source `_props.<name>Slot ?? _props.slots?.['<name>']`
 * (render-prop functions) and render `slot(scope)`. The DEFAULT portal slot
 * sources Solid's built-in `_props.children` (with the `_props.slots?.['default']`
 * conformance fallback); children may be a node OR a render fn, so render
 * directly when it is not a function.
 */
function solidSlotSource(slot: SlotDecl): string {
  const key = portalKey(slot);
  if (slot.name === '') {
    return `_props.children ?? _props.slots?.['default']`;
  }
  return `_props.${key}Slot ?? _props.slots?.['${key}']`;
}

function buildSlotMethod(slot: SlotDecl, scopeHash: string): string {
  if (slot.isReactive === true) return buildReactiveSlotMethod(slot, scopeHash);
  const slotName = portalKey(slot);
  const isDefault = slot.name === '';
  const scopeType = portalScopeType(slot);
  // Solid's slot props are accessed via `_props.<name>Slot` — NOT `props.X`
  // (the React shape) and NOT `local.X` (which only contains keys explicitly
  // listed in splitProps's second arg, and slot props are not listed there).
  // Mirrors emitSlotInvocation.ts's `_props.${slotFieldName}` shape. The
  // merge with the dynamic-name `slots?:` map (`_props.slots?.['name']`)
  // matches Phase 07.3.2's invocation-site convention.
  // Default portal slot: source is `_props.children` (a node OR a render fn).
  const guard = isDefault
    ? `    if (slot == null) return () => {};\n`
    : `    if (typeof slot !== 'function') return () => {};\n`;
  const renderExpr = isDefault
    ? `(typeof slot === 'function' ? (slot as (s: unknown) => unknown)(scope) : slot) as import('solid-js').JSX.Element`
    : `slot(scope)`;
  return (
    `  ${slotName}: (container: HTMLElement, scope: ${scopeType}): (() => void) => {\n` +
    `    const slot = ${solidSlotSource(slot)};\n` +
    guard +
    setAttrLine(slotName, scopeHash) +
    `    const dispose = __rozieRenderPortal(() => ${renderExpr}, container);\n` +
    `    portalDisposers.add(dispose);\n` +
    // Delete before disposing: a fill whose dispose throws must not stay in the set,
    // or the bulk onCleanup loop disposes (and reports) it a second time.
    `    return () => {\n` +
    `      portalDisposers.delete(dispose);\n` +
    `      dispose();\n` +
    `    };\n` +
    `  },`
  );
}

/**
 * Phase 33 / REQ-22 — reactive portal-slot method body.
 *
 * Δ vs mount-once: returns `{ update, dispose }`. Scope is held in a SIGNAL —
 * `render(() => slot(scopeSig()), container)` builds a reactive root that
 * re-runs only the computation reading scopeSig (Solid's fine-grained
 * reactivity updates exactly the bound DOM, no remount). update() = setScopeSig.
 * `{ equals: false }` (REQ-20) forces the recompute even when the engine hands
 * back the same scope object mutated in place. dispose() calls the
 * render-returned disposer (mount-once teardown, unchanged). This is Solid's
 * natural fit — the mount-once version discarded reactivity. Mirrors spike 007
 * solid.reactive-portal.tsx.
 */
function buildReactiveSlotMethod(slot: SlotDecl, scopeHash: string): string {
  const slotName = portalKey(slot);
  const isDefault = slot.name === '';
  const scopeType = portalScopeType(slot);
  const guard = isDefault
    ? `    if (slot == null) return { update() {}, dispose() {} };\n`
    : `    if (typeof slot !== 'function') return { update() {}, dispose() {} };\n`;
  // Default portal slot: `_props.children` is usually a plain node — render it
  // directly inside the reactive root (reads of the scope signal still re-track
  // when children is a render fn). Named slots pass the scope-signal accessor.
  const renderExpr = isDefault
    ? `(typeof slot === 'function' ? (slot as (s: unknown) => unknown)(scopeSig as unknown as (() => ${scopeType})) : slot) as import('solid-js').JSX.Element`
    : `slot(scopeSig as unknown as (() => ${scopeType}))`;
  return (
    `  ${slotName}: (container: HTMLElement, scope: ${scopeType}): ReactivePortalHandle => {\n` +
    `    const slot = ${solidSlotSource(slot)};\n` +
    guard +
    setAttrLine(slotName, scopeHash) +
    `    const [scopeSig, setScopeSig] = createSignal<unknown>(scope, { equals: false });\n` +
    // Phase 33 / REQ-26 — pass the scope SIGNAL ACCESSOR to the consumer slot,
    // NOT its current value. The reactive consumer fill (emitSlotFiller) takes
    // `(_rozieScope) => …` and reads `_rozieScope().<param>` inside the render
    // computation, so every read re-tracks on `setScopeSig` → the fragment
    // re-renders IN PLACE (no remount). Passing the value (`scopeSig()`) would
    // statically capture the consumer's destructured params and never re-render
    // (the foreign-slot accessor limitation). `slot` is typed `(s) => Element`;
    // the accessor is the `s` the consumer invokes. Matches Spike 009's proven
    // `mountSolidChip(dom, scope)` where the chip reads `scope().label`.
    `    const dispose = __rozieRenderPortal(() => ${renderExpr}, container);\n` +
    `    portalDisposers.add(dispose);\n` +
    `    return {\n` +
    `      update: (s: unknown): void => {\n` +
    `        setScopeSig(s);\n` +
    `      },\n` +
    `      dispose: (): void => {\n` +
    `        portalDisposers.delete(dispose);\n` +
    `        dispose();\n` +
    `      },\n` +
    `    };\n` +
    `  },`
  );
}

export interface PortalsEmit {
  hasPortals: boolean;
  /** Lines to splice at component-body top. */
  setupLines: string;
  /** Add `import { render } from 'solid-js/web';` when true. */
  needsSolidWebRender: boolean;
  /**
   * Add `createSignal` to the 'solid-js' import when true — a reactive portal
   * slot is present (Phase 33 / REQ-20). False for mount-once-only components,
   * keeping their import line byte-identical (REQ-22).
   */
  needsCreateSignal: boolean;
}

export function emitPortals(ir: IRComponent, scopeHash: string = ''): PortalsEmit {
  const portals = ir.slots.filter((s) => s.isPortal === true);
  if (portals.length === 0) {
    return {
      hasPortals: false,
      setupLines: '',
      needsSolidWebRender: false,
      needsCreateSignal: false,
    };
  }

  const methodLines = portals.map((slot) => buildSlotMethod(slot, scopeHash)).join('\n');
  const hasReactive = portals.some((s) => s.isReactive === true);
  const lines = [
    ...(hasReactive ? [REACTIVE_HANDLE_INTERFACE_SOLID] : []),
    PORTAL_OWNER_LINES,
    'const portalDisposers = new Set<() => void>();',
    `const portals = {\n${methodLines}\n};`,
    // Task 2b E4 — run each disposer in isolation: one consumer fill whose own
    // teardown throws must not stop the others (or abort Solid's teardown of
    // this component). The error is still reported.
    'onCleanup(() => {',
    '  for (const dispose of portalDisposers) {',
    '    try {',
    '      dispose();',
    '    } catch (err) {',
    '      console.error(err);',
    '    }',
    '  }',
    '  portalDisposers.clear();',
    '});',
  ];

  return {
    hasPortals: true,
    setupLines: lines.join('\n'),
    needsSolidWebRender: true,
    needsCreateSignal: hasReactive,
  };
}
