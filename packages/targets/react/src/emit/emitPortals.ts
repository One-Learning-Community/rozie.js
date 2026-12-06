/**
 * Portal-slot primitive (Spike 003; reworked on `createPortal` in quick 261205-m0z,
 * D-01) — React-target scaffolding.
 *
 * Synthesizes the per-target portal-mount machinery for a Rozie wrapper that
 * uses `<slot name="X" portal />`. Artefacts:
 *
 *   1. `modulePrelude`         — module-scope helpers, emitted once per file: the
 *                                page-global effect-depth bracket (a `useEffect`
 *                                shim), the per-instance portal STORE and the
 *                                `_RoziePortalHost` component (see below)
 *   2. `refDeclLine`           — `const _roziePortalStore = useState(...)[0];`, the
 *                                per-instance store, hoisted into the hookSection
 *   3. `rendererRefLines`      — `const _renderXRef = useRef(props.renderX);` plus
 *                                a re-bind line `_renderXRef.current = props.renderX;`
 *                                per portal-slot, hoisted into the hookSection. These
 *                                lines exist so a portal call can read the latest
 *                                consumer-supplied renderer via `_renderXRef.current`
 *                                without keeping the renderer prop in any dep array
 *                                (closes the FullCalendar React VR gap — fresh-arrow
 *                                consumer renderers were triggering effect cleanup →
 *                                setup every consumer render, unmounting
 *                                just-scheduled portal content).
 *   4. `closureBlock`          — `const portals = { X: (...) => {...} };` — pushed to
 *                                hookLines (component scope, Quick 260829-cd4 — NOT
 *                                inside a mount-phase useEffect; see emitScript.ts's
 *                                `portalsDisposalAttached` comment)
 *   5. `hostJsx`               — `<_RoziePortalHost store={_roziePortalStore} />`, a
 *                                sibling of the component's root inside its innermost
 *                                `$provide` provider (renders no DOM in place)
 *   6. `bulkDisposeBlock`      — `_roziePortalStore.clear();` prepended to the FIRST
 *                                mount-phase useEffect's cleanup, or a synthesized
 *                                dispose-only effect when the component has no
 *                                mount-phase hook
 *
 * HOW A PORTAL RENDERS. The `$portals.NAME(container, scope) => disposeFn` contract
 * (engine hands over a container it owns, wrapper mounts the consumer's fragment into
 * it) is implemented as a LIST OF ENTRIES `{ key, container, content }` held in the
 * per-instance store. `_RoziePortalHost` subscribes to the store through
 * `useSyncExternalStore` and renders one keyed `createPortal(content, container)` per
 * entry, FROM THE WRAPPER'S OWN REACT TREE. So portal content sees every context above
 * the wrapper (the app's providers, routers, stores) and the wrapper's own `$provide`
 * values, and a React dev / StrictMode session no longer logs a per-item `flushSync`
 * warning (the old mechanism ran `createRoot(container)` + `flushSync` per item from
 * inside the wrapper's effects, a separate root that carried no context).
 *
 * The slot content element is built when the portal call runs (`slot(scope)`), and a
 * reactive `update(scope)` REPLACES the stored element: re-rendering the wrapper never
 * re-invokes the render prop (mount-once stays mount-once) and an entry whose element
 * is unchanged bails out by identity. Same-position, same-type nodes keep their DOM
 * identity on an update, as the old retained root did.
 *
 * COMMIT POLICY (timing-neutral). Engine code relies on a synchronous contract: a
 * portal mounted outside React has its content in the container when the call
 * returns. The store therefore commits inside `flushSync` — EXCEPT while a Rozie
 * passive effect body or cleanup is on the stack. There `flushSync` cannot flush (React
 * logs `flushSync was called from inside a lifecycle method` and degrades to the end of
 * the passive flush); the store only notifies instead, and the sync-lane render that
 * `useSyncExternalStore` schedules commits at the end of the same passive flush: the
 * moment the old deferred flushSync landed, without the warning. "A Rozie effect is on
 * the stack" is a page-global counter (`Symbol.for('rozie:react:effect-depth')`,
 * shared across files so a portal-bearing component's effect that calls into ANOTHER
 * portal-bearing component, e.g. rete's FlowCanvas -> NodeType body, is seen by both),
 * maintained by a module-scope `useEffect` shim that wraps every effect setup and
 * cleanup of the file. A consumer's own effect that calls into the engine is not
 * tracked and behaves as before (warns, degrades).
 *
 * V1 reactivity constraint (REQ-5) is unchanged: a mount-once portal slot re-renders
 * only when the wrapper's script re-invokes it; a reactive slot returns
 * `{ update, dispose }` (REQ-22).
 */
import type { IRComponent, SlotDecl } from '@rozie/core';
import { portalAttrName } from '../../../../core/src/codegen/portalCss.js';
import { portalScopeType } from '../../../../core/src/codegen/slotParamTypeLowering.js';
import { portalKey } from '../../../../core/src/ir/types.js';
import type {
  ReactImportCollector,
  RuntimeReactImportCollector,
} from '../rewrite/collectReactImports.js';

/**
 * Spike 004 — portal-scope `setAttribute` line, or '' when no scopeHash.
 *
 * Open question Q4 resolution: the attribute is set on the per-cell
 * `container` (the value passed to the portal closure), NOT on the wrapper
 * root once. All 6 hand-written exemplars set it per-container; a portal
 * closure runs once per cell so the cost is negligible.
 */
function setAttrLine(slotName: string, scopeHash: string): string {
  if (scopeHash.length === 0) return '';
  return (
    `    // Spike 004: portal-scope attribute injection.\n` +
    `    // Cascades the @portal ${slotName} { … } selectors from the\n` +
    `    // component's .module.css into the engine-owned subtree.\n` +
    `    container.setAttribute('${portalAttrName(slotName)}', '${scopeHash}');\n`
  );
}

function capitalize(name: string): string {
  // `pascalCase` filters parts through `Boolean`, so `capitalize` never
  // receives an empty string in practice — this guard is defensive only.
  /* v8 ignore next */
  if (name.length === 0) return name;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function pascalCase(name: string): string {
  const parts = name.split(/[-_]/).filter(Boolean);
  return parts.map((p) => capitalize(p)).join('');
}

/** Per-slot identifier triple — derived once and reused across emit helpers. */
interface SlotIds {
  /**
   * Effective portal key — the authored slot name, or `'default'` for the
   * default (unnamed) portal slot (Phase 37 `$portals.default`). This is the
   * `portals` closure object KEY.
   */
  slotName: string;
  /** React-side render-prop name: `render<Pascal>`. */
  renderProp: string;
  /** Internal stable ref identifier: `_render<Pascal>Ref`. */
  refIdent: string;
  /** True for the default (unnamed) portal slot — sources `props.children`. */
  isDefault: boolean;
}

function slotIdsFor(slot: SlotDecl): SlotIds {
  // Phase 37: the default portal slot keys `'default'` (portalKey) and sources
  // `props.children`, NOT a `render<Pascal>` prop. The ref/renderProp names use
  // the Pascal of the EFFECTIVE key so the default's stable ref is
  // `_renderDefaultRef` over `props.children` (kept for the stale-free pattern).
  const key = portalKey(slot);
  const pascal = pascalCase(key);
  return {
    slotName: key,
    renderProp: 'render' + pascal,
    refIdent: '_render' + pascal + 'Ref',
    isDefault: slot.name === '',
  };
}

/**
 * Build the per-slot method body for the portals closure.
 *
 * The renderer is read via `<refIdent>.current` (not `props.<renderProp>`) so
 * the closure picks up the latest consumer-supplied renderer at engine-
 * callback invocation time. Without this indirection, the closure would
 * capture the value of `props.<renderProp>` at useEffect-setup time only —
 * and emitScript drops the renderer prop from the useEffect dep array, so
 * useEffect would never re-run to refresh that captured value. The ref's
 * `.current` is mutated on every render by a sibling line in hookSection,
 * which gives the closure stale-free reads on the engine's timetable.
 *
 * `props.slots?.['<name>']` is preserved as a fallback for the
 * `<Wrapper slots={{ X: fn }} />` consumer shape used by per-target
 * conformance tests.
 */
/**
 * Phase 37 — the slot-content source expression for the portal method body.
 *
 * Named portal slots read the consumer-supplied renderer via the stable ref
 * (`<refIdent>.current ?? props.slots?.['<name>']`). The DEFAULT portal slot has
 * NO `render<Pascal>` prop — its content is React's built-in `children` prop
 * (`props.children`), with the `props.slots?.['default']` map entry as the
 * conformance-test fallback. `_renderDefaultRef.current` still indirects
 * `props.children` so the stale-free read pattern is preserved uniformly.
 */
function slotSourceExpr(ids: SlotIds): string {
  return `${ids.refIdent}.current ?? props.slots?.['${ids.slotName}']`;
}

/**
 * Phase 37 — the render expression for a portal slot's content.
 *
 * Named portal slots are render-prop FUNCTIONS — `slot(scope)`. The DEFAULT
 * portal slot's content is `props.children`, which may be a plain ReactNode
 * (`<FlowNode><MyCard/></FlowNode>`) OR a render function (a consumer passing a
 * function child). The default emit therefore renders the node directly when it
 * is not a function, and invokes it with scope when it is — handling both
 * authoring shapes. The `slot` local already holds the (children-or-fn) value.
 */
function slotRenderExpr(isDefault: boolean): string {
  // Default content is `props.children` (ReactNode) OR a render fn — the result
  // is cast to ReactNode so React's `root.render` accepts it under strict tsc.
  return isDefault
    ? `(typeof slot === 'function' ? (slot as (s: unknown) => unknown)(scope) : slot) as import('react').ReactNode`
    : `slot(scope)`;
}

function buildSlotMethod(slot: SlotDecl, scopeHash: string): string {
  if (slot.isReactive === true) return buildReactiveSlotMethod(slot, scopeHash);
  const ids = slotIdsFor(slot);
  const { slotName, isDefault } = ids;
  // Scope type: `{ arg: <authored :param-types | unknown>; ... }` from
  // portalParamNames, or `unknown` when no names declared (portalScopeType).
  const scopeType = portalScopeType(slot);
  // Default portal slot: source is `props.children` (a ReactNode OR a render
  // fn), guarded by `== null` (a JSX node is not a function). Named slots keep
  // the `typeof slot !== 'function'` render-prop guard byte-identically.
  const guard = isDefault
    ? `    if (slot == null) return () => {};\n`
    : `    if (typeof slot !== 'function') return () => {};\n`;
  return (
    `  ${slotName}: (container: HTMLElement, scope: ${scopeType}): (() => void) => {\n` +
    `    const slot = ${slotSourceExpr(ids)};\n` +
    guard +
    setAttrLine(slotName, scopeHash) +
    // The element is built NOW (mount-once: never re-invoked) and handed to the
    // store, which commits it synchronously unless a Rozie effect is on the stack
    // (see the COMMIT POLICY note above). Committing before the call returns keeps
    // the engine from observing an empty-but-attached container, and keeps a cell
    // that is disposed and re-created in one engine pass (the FullCalendar `events`
    // `$watch` runs removeAllEvents + addEvent per event) from being unmounted
    // before it ever painted.
    `    const entryKey = _roziePortalStore.add(container, ${slotRenderExpr(isDefault)});\n` +
    `    return () => {\n` +
    `      _roziePortalStore.remove(entryKey);\n` +
    `    };\n` +
    `  },`
  );
}

/**
 * Phase 33 / REQ-22 — reactive portal-slot method body.
 *
 * Δ vs mount-once: returns `{ update, dispose }` (a {@link ReactivePortalHandle})
 * instead of `() => void`. The store entry is RETAINED across updates; `update(s)`
 * replaces its element with `slot(s)` so React reconciles the portal's children in
 * place — same-position/same-type host nodes keep DOM identity, no unmount/remount.
 * dispose() removes the entry (the mount-once teardown, unchanged); an `update` after
 * `dispose` is a no-op. Mirrors spike 007 react.reactive-portal.tsx.
 */
function buildReactiveSlotMethod(slot: SlotDecl, scopeHash: string): string {
  const ids = slotIdsFor(slot);
  const { slotName, isDefault } = ids;
  const scopeType = portalScopeType(slot);
  // Default portal slot sources `props.children` (ReactNode or render fn); named
  // slots keep the render-prop function guard byte-identically.
  const guard = isDefault
    ? `    if (slot == null) return { update() {}, dispose() {} };\n`
    : `    if (typeof slot !== 'function') return { update() {}, dispose() {} };\n`;
  // For the default slot, `s` (the update scope) is unused when children is a
  // plain ReactNode — render the node directly; when it is a render fn, invoke
  // it with `s` so an in-place update re-projects with the new scope.
  const renderS = isDefault
    ? `(typeof slot === 'function' ? (slot as (x: unknown) => unknown)(s) : slot) as import('react').ReactNode`
    : `slot(s)`;
  return (
    `  ${slotName}: (container: HTMLElement, scope: ${scopeType}): ReactivePortalHandle => {\n` +
    `    const slot = ${slotSourceExpr(ids)};\n` +
    guard +
    setAttrLine(slotName, scopeHash) +
    `    const entryKey = _roziePortalStore.add(container, ${slotRenderExpr(isDefault)});\n` +
    `    return {\n` +
    // update/dispose take the SAME `scopeType` the outer method does — the slot
    // template fn is typed by its declared portal params, so a bare `unknown` here
    // fails strict typecheck where the slot fn has a typed param (Phase 33 dogfood:
    // the TipTap nodeView slot is the first typed-param reactive portal).
    `      update: (s: ${scopeType}): void => _roziePortalStore.update(entryKey, ${renderS}),\n` +
    `      dispose: (): void => _roziePortalStore.remove(entryKey),\n` +
    `    };\n` +
    `  },`
  );
}

/**
 * The `{ update, dispose }` interface a reactive portal slot's method returns.
 * Emitted once into the component when any reactive portal slot is present
 * (REQ-22). Non-reactive slots keep the `() => void` shape verbatim.
 */
const REACTIVE_HANDLE_INTERFACE_REACT =
  'interface ReactivePortalHandle {\n' +
  '  update(scope: unknown): void;\n' +
  '  dispose(): void;\n' +
  '}';

/**
 * Module-scope helpers of a component with a portal slot, emitted ONCE per file
 * (inline, no runtime export — each leaf stays self-contained).
 *
 *  - `_rozieEffectDepth` / `_rozieTracked` / the `useEffect` SHIM: the page-global
 *    "a Rozie effect is on the stack" counter behind the COMMIT POLICY (see the file
 *    header). `useEffect` is imported as `_rozieUseEffect`; the file's own `useEffect`
 *    calls (every emitted lifecycle / `$watch` / listener effect) resolve to this shim,
 *    so the exhaustive-deps lint and the emitted call sites are unchanged.
 *  - `_rozieCreatePortalStore`: the per-instance entry list (immutable snapshots,
 *    subscribe / notify) with `add` / `update` / `remove` / `clear` and the commit
 *    policy.
 *  - `_RoziePortalHost`: renders one keyed `createPortal` per entry; `memo` so a
 *    wrapper re-render does not re-render it (entries change only through the store).
 */
const PORTAL_HOST_PRELUDE = [
  `const _rozieEffectDepthKey = Symbol.for('rozie:react:effect-depth');`,
  `function _rozieEffectDepth(): number {`,
  `  return (globalThis as unknown as Record<symbol, number | undefined>)[_rozieEffectDepthKey] ?? 0;`,
  `}`,
  `function _rozieTracked<T>(fn: () => T): T {`,
  `  const g = globalThis as unknown as Record<symbol, number | undefined>;`,
  `  g[_rozieEffectDepthKey] = _rozieEffectDepth() + 1;`,
  `  try {`,
  `    return fn();`,
  `  } finally {`,
  `    g[_rozieEffectDepthKey] = _rozieEffectDepth() - 1;`,
  `  }`,
  `}`,
  `function useEffect(effect: import('react').EffectCallback, deps?: import('react').DependencyList): void {`,
  `  _rozieUseEffect(() => {`,
  `    const cleanup = _rozieTracked(effect);`,
  `    return typeof cleanup === 'function' ? () => _rozieTracked(cleanup) : cleanup;`,
  `  }, deps);`,
  `}`,
  ``,
  `interface _RoziePortalEntry {`,
  `  readonly key: number;`,
  `  readonly container: Element;`,
  `  readonly content: import('react').ReactNode;`,
  `}`,
  `function _rozieCreatePortalStore() {`,
  `  let entries: readonly _RoziePortalEntry[] = [];`,
  `  let nextKey = 0;`,
  `  const listeners = new Set<() => void>();`,
  `  const notify = (): void => {`,
  `    for (const listener of [...listeners]) listener();`,
  `  };`,
  `  // Inside a Rozie effect \`flushSync\` cannot flush (React warns and degrades to the`,
  `  // end of the passive flush), so only notify: the sync-lane render commits at the end`,
  `  // of that flush. Outside, commit before returning so the engine sees the content.`,
  `  const commit = (next: readonly _RoziePortalEntry[]): void => {`,
  `    entries = next;`,
  `    if (_rozieEffectDepth() > 0) notify();`,
  `    else flushSync(notify);`,
  `  };`,
  `  return {`,
  `    subscribe: (listener: () => void): (() => void) => {`,
  `      listeners.add(listener);`,
  `      return () => {`,
  `        listeners.delete(listener);`,
  `      };`,
  `    },`,
  `    getSnapshot: (): readonly _RoziePortalEntry[] => entries,`,
  `    add: (container: Element, content: import('react').ReactNode): number => {`,
  `      const key = nextKey++;`,
  `      commit([...entries, { key, container, content }]);`,
  `      return key;`,
  `    },`,
  `    update: (key: number, content: import('react').ReactNode): void => {`,
  `      if (!entries.some((e) => e.key === key)) return;`,
  `      commit(entries.map((e) => (e.key === key ? { key, container: e.container, content } : e)));`,
  `    },`,
  `    remove: (key: number): void => {`,
  `      if (!entries.some((e) => e.key === key)) return;`,
  `      commit(entries.filter((e) => e.key !== key));`,
  `    },`,
  `    clear: (): void => {`,
  `      if (entries.length === 0) return;`,
  `      commit([]);`,
  `    },`,
  `  };`,
  `}`,
  `type _RoziePortalStore = ReturnType<typeof _rozieCreatePortalStore>;`,
  `const _RoziePortalHost = _rozieMemo(function _RoziePortalHost(props: { store: _RoziePortalStore }): JSX.Element {`,
  `  const entries = _rozieUseSyncExternalStore(props.store.subscribe, props.store.getSnapshot, props.store.getSnapshot);`,
  `  return <>{entries.map((entry) => createPortal(entry.content, entry.container, String(entry.key)))}</>;`,
  `});`,
].join('\n');

export interface PortalsEmit {
  /** Empty when no portal slots — caller skips all portal injection. */
  hasPortals: boolean;
  /**
   * Module-scope helpers (effect-depth bracket + `useEffect` shim, portal store,
   * `_RoziePortalHost`), emitted once per file above the component. Empty when no
   * portal slots.
   */
  modulePrelude: string;
  /**
   * `<_RoziePortalHost store={_roziePortalStore} />` — the shell renders it as a
   * sibling of the component's root, inside the innermost `$provide` provider. Empty
   * when no portal slots.
   */
  hostJsx: string;
  /** Hook-section line: `const _roziePortalStore = useState(_rozieCreatePortalStore)[0];` */
  refDeclLine: string;
  /**
   * Per-portal-slot stable-renderer ref declarations + mutation lines, joined
   * by '\n'. Empty when no portal slots. Hoisted into hookSection by
   * emitScript so a portal call can read `<ref>.current` for the latest
   * consumer-supplied renderer.
   */
  rendererRefLines: string;
  /** Component-scope `const portals = { … };` */
  closureBlock: string;
  /** Cleanup prepend: clears the portal store. */
  bulkDisposeBlock: string;
  /**
   * Names of portal slots — emitScript filters
   * `{ scope: 'slots', path: [<name>] }` SignalRefs out of every
   * lifecycle hook's dep array so the mount-phase useEffect doesn't re-fire
   * on every consumer render when the renderer prop is a fresh arrow.
   * Per V1 portal constraint (REQ-5): portal slots are NOT reactive after
   * mount, so the dep filtering matches the documented runtime semantics.
   */
  portalSlotNames: ReadonlySet<string>;
}

export function emitPortals(
  ir: IRComponent,
  collectors: {
    react: ReactImportCollector;
    runtime: RuntimeReactImportCollector;
  },
  scopeHash: string = '',
): PortalsEmit {
  const portals = ir.slots.filter((s) => s.isPortal === true);
  if (portals.length === 0) {
    return {
      hasPortals: false,
      modulePrelude: '',
      hostJsx: '',
      refDeclLine: '',
      rendererRefLines: '',
      closureBlock: '',
      bulkDisposeBlock: '',
      portalSlotNames: new Set(),
    };
  }

  collectors.react.add('useRef');
  collectors.react.add('useState');
  // `useEffect` is imported as `_rozieUseEffect` by the portal import line (the
  // module-scope shim owns the `useEffect` name); the main `react` import omits it.
  collectors.react.add('useEffect');
  void collectors.runtime;

  // A per-instance store: `useState`'s lazy initializer builds it once per instance
  // (StrictMode's double render keeps the second one, and every effect closure of the
  // committed render captures that same store).
  const refDeclLine = 'const _roziePortalStore = useState(_rozieCreatePortalStore)[0];';
  const hostJsx = '<_RoziePortalHost store={_roziePortalStore} />';

  // One declaration + one mutation per portal slot:
  //   const _renderEventRef = useRef(props.renderEvent);
  //   _renderEventRef.current = props.renderEvent;
  // The mutation runs every render (React allows ref mutation outside
  // effects when the ref isn't a `useRef` value bound to a DOM node) so the
  // closure inside the mount-phase useEffect always reads the freshest
  // consumer-supplied renderer via `_renderEventRef.current`. This is the
  // canonical React workaround for "stable handler that updates value via
  // ref" — see React 18 docs on `useEvent` / referenced in
  // `useEffectEvent` RFC.
  const rendererRefLines = portals
    .map((slot) => {
      const { renderProp, refIdent, isDefault } = slotIdsFor(slot);
      // Default portal slot indirects React's built-in `props.children` (there
      // is no `render<Pascal>` prop); named slots indirect their render prop.
      const source = isDefault ? 'props.children' : `props.${renderProp}`;
      return `const ${refIdent} = useRef(${source});\n` + `${refIdent}.current = ${source};`;
    })
    .join('\n');

  const methodLines = portals.map((slot) => buildSlotMethod(slot, scopeHash)).join('\n');
  // Reactive slots return `{ update, dispose }` — declare the handle interface
  // once, immediately above the closure, when any reactive portal is present.
  // Non-reactive components never emit it, so the mount-once shape stays
  // byte-identical (REQ-22).
  const hasReactive = portals.some((s) => s.isReactive === true);
  const interfacePrefix = hasReactive ? REACTIVE_HANDLE_INTERFACE_REACT + '\n' : '';
  const closureBlock = `${interfacePrefix}const portals = {\n${methodLines}\n};`;

  const bulkDisposeBlock = '_roziePortalStore.clear();';

  const portalSlotNames = new Set(portals.map((s) => portalKey(s)));

  return {
    hasPortals: true,
    modulePrelude: PORTAL_HOST_PRELUDE,
    hostJsx,
    refDeclLine,
    rendererRefLines,
    closureBlock,
    bulkDisposeBlock,
    portalSlotNames,
  };
}
