/**
 * emitSlotFiller — Phase 07.2 Plan 03 Task 1 (Solid target).
 *
 * Consumer-side mirror of emitSlotInvocation (producer side). Where the
 * producer reads `{_props.headerSlot?.({ close })}` / `{resolved()}`, the
 * consumer emits the matching `headerSlot={({ close }) => …body…}` JSX prop
 * ASSIGNMENT (or bare children for default-shorthand) on the component tag.
 *
 * The producer's field-name convention is the source-of-truth — slot 'header'
 * lands on the producer's props as `headerSlot` (see emitSlotInvocation.ts
 * L105: `slotName + 'Slot'`). Default slot (`name === ''`) is consumed via
 * `children(() => local.children)` on the producer's `local.children` accessor
 * (shell.ts L169) — so the consumer just writes bare JSX children, no
 * `defaultSlot=` or similar prop. Mirrors React's `children` magic-prop.
 *
 * Output shapes (per RESEARCH §"Pattern 3.d Solid"):
 *
 *   { name: 'header', params: [] }
 *     → `headerSlot={() => (<>…body…</>)}`
 *
 *   { name: 'header', params: [{name:'close'},{name:'open'}] }
 *     → `headerSlot={({ close, open }) => (<>…body…</>)}`
 *
 *   { name: '', params: [] }                            (default-shorthand)
 *     → bare children inside the component tag — Solid's `children(() =>
 *       local.children)` accessor handles them on the producer side. No prop
 *       assignment.
 *
 *   { name: '', params: [{name:'item'}] }              (scoped default fill)
 *     → `children={({ item }) => (<>…body…</>)}`
 *       ↑ scoped default needs an explicit function form because bare JSX
 *         children can't accept ctx — symmetric with React's dual-shape
 *         (emitSlotInvocation.ts L97-102) and Solid's `_props.children?.(ctx)`
 *         producer-side pattern.
 *
 *   { isDynamic: true, dynamicNameExpr } — R5 dynamic name
 *     → emit a `slots={{ [expr]: ({…}) => (<>…</>) }}` prop fragment.
 *       Multiple dynamic fillers on the same tag merge into one `slots={…}`.
 *       Wave 1 has no dynamic fixture exercising this; the symmetry is in
 *       place so Wave 2's consumer-dynamic-name fixture can fill it without
 *       re-engineering emitTemplateNode.
 *
 * Body recursion uses the same emitNode pipeline as the rest of the Solid
 * emitter — magic-identifier rewrites (`$props.x` → `local.x` / `_props.x`
 * via rewriteTemplateExpression's Solid mode) apply naturally inside any
 * `TemplateInterpolation` / attribute binding nested in the fill body. No
 * separate rewrite pass needed.
 *
 * Phase 07.1 self-reference pattern: SlotFillerDecl is imported via the
 * `@rozie/core` package specifier, NOT the deep ../../../core/src/ir/types.js
 * relative path that would reintroduce the cross-package `.d.ts` identity bug
 * Phase 07.1 fixed.
 *
 * @experimental — shape may change before v1.0
 */
import type { SlotFillerDecl } from '@rozie/core';
import { rewriteTemplateExpression, withoutNarrowedRoots } from '../rewrite/rewriteTemplateExpression.js';
import type { ScopeAccessorParams, ScopeParamBinding } from '../rewrite/rewriteTemplateExpression.js';
import { isSlotNameIdentifier } from '../../../../core/src/codegen/slotNameIdentifier.js';
import type { EmitNodeCtx } from './emitTemplateNode.js';
// Late-import to avoid a circular module-init dependency — emitTemplateNode
// imports this file via emitElement's component-tag branch; this file needs
// emitNode to recurse the body. The cycle is benign at runtime because both
// modules complete top-level evaluation before any export is called.
import * as _emitTemplateNodeModule from './emitTemplateNode.js';
import { escapeSingleQuotedKey } from '../../../../core/src/codegen/escapeSingleQuotedKey.js';

/**
 * Producer-mirrored field-name convention.
 *   - '' (default) → 'children'  (handled separately — bare-children path)
 *   - 'header'      → 'headerSlot'  (mirrors emitSlotInvocation.ts L105)
 *
 * MUST match the Solid producer-side `slotName + 'Slot'` formula so consumer-
 * fill prop names align with producer props interface fields byte-for-byte.
 */
function propFieldName(slotName: string): string {
  if (slotName === '') return 'children';
  return slotName + 'Slot';
}

/**
 * Escape a single-quoted string-literal key body: backslash first (so a
 * backslash inserted by the quote-escape step is not itself re-escaped),
 * then single quotes. Mirrors emitSlotInvocation.ts's escape helper (Phase 79
 * Plan 04) so both sides of a record entry agree on the exact key (T-79-07).
 */
/**
 * Render the destructure-args list for a scoped fill.
 *   - []                                 → ''
 *   - [{name:'close'}]                   → '{ close }'
 *   - [{name:'a'},{name:'b'}]            → '{ a, b }'
 *   - [{name:'item', bindAs:'column'}]   → '{ item: column }'  (rename)
 */
function paramsDestructure(filler: SlotFillerDecl): string {
  if (filler.params.length === 0) return '';
  return `{ ${filler.params.map((p) => (p.bindAs ? `${p.name}: ${p.bindAs}` : p.name)).join(', ')} }`;
}

/**
 * Phase 33 / REQ-26 — internal accessor identifier the reactive-portal fill
 * arrow binds the scope to. Chosen to never collide with author param names
 * (the leading `_rozie` prefix is reserved emitter namespace).
 */
const REACTIVE_SCOPE_ACCESSOR_IDENT = '_rozieScope';

/**
 * quick 260922-mkb — the identifier a plain scoped fill binds its ctx object to.
 * Same reserved `_rozie` namespace; nested fills append a depth suffix.
 */
const LAZY_SLOT_CTX_IDENT = '_rozieSlot';

/**
 * Does this fill bind its scope LAZILY (a ctx object read at each use site)
 * rather than by destructuring? Every scoped fill except a mount-once portal
 * fill, whose producer hands over a static value object by design.
 */
function usesLazyScope(filler: SlotFillerDecl): boolean {
  if (filler.params.length === 0) return false;
  if (filler.isPortal === true && filler.isReactive !== true) return false;
  return true;
}

/**
 * Is this filler a REACTIVE portal slot fill with scope params? Only then does
 * the Solid consumer switch to the accessor-scope arrow form (the producer's
 * reactive portal passes scope as a `() => scope` accessor, not a value).
 */
function isReactivePortalFill(filler: SlotFillerDecl): boolean {
  return (
    filler.isPortal === true &&
    filler.isReactive === true &&
    (filler.params.length > 0 || filler.scopeAs !== undefined)
  );
}

/**
 * Build the scope-accessor rewrite map for a reactive portal fill: each local
 * binding name (bindAs when renamed, else the param name) → the scope PROPERTY
 * it resolves to (always the param's declared `name`). Threaded onto the body
 * emit ctx so bare param reads become `_rozieScope().<prop>` (in-place re-render).
 */
function buildScopeAccessorParams(
  filler: SlotFillerDecl,
  outer: ScopeAccessorParams | undefined,
): { ident: string; params: ScopeAccessorParams } {
  const reactivePortal = isReactivePortalFill(filler);
  // quick 260922-mkb — a nested fill needs its OWN ctx identifier (it closes over
  // the outer fill's, which must stay reachable): `_rozieSlot`, `_rozieSlot1`, …
  // numbered by how many distinct plain-fill idents are already in scope. The
  // reactive-portal ident keeps its historical name.
  let ident = REACTIVE_SCOPE_ACCESSOR_IDENT;
  if (!reactivePortal) {
    const taken = new Set<string>();
    for (const b of outer?.values() ?? []) taken.add(b.ident);
    let n = 0;
    ident = LAZY_SLOT_CTX_IDENT;
    while (taken.has(ident)) ident = `${LAZY_SLOT_CTX_IDENT}${++n}`;
  }
  // Outer bindings stay visible; this fill's own params shadow any of the same name.
  const params = new Map<string, ScopeParamBinding>(outer ?? []);
  for (const p of filler.params) {
    params.set(p.bindAs ?? p.name, { ident, prop: p.name, invoke: reactivePortal });
  }
  // A whole-scope reactive portal fill reads the accessor itself: `scope` → `_rozieScope()`.
  if (filler.scopeAs !== undefined) params.set(filler.scopeAs, { ident, prop: '', invoke: true });
  return { ident, params };
}

/**
 * Render the body of one filler as a JSX fragment string. Wraps multi-node
 * bodies in `<>…</>`; single nodes pass through verbatim.
 *
 * The body is the SlotFillerDecl.body — already-lowered TemplateNode[].
 *
 * For a REACTIVE portal fill, the body emit ctx carries `scopeAccessorParams`
 * so scope-param reads lower to `_rozieScope().<prop>` (lazy, tracked) instead
 * of bare destructured-value reads (statically captured) — the in-place
 * re-render fix (REQ-26). Every other fill renders with the unchanged ctx.
 */
function renderFillerBody(
  filler: SlotFillerDecl,
  ctx: EmitNodeCtx,
): { jsx: string; argList: string } {
  const emitNodeFn = _emitTemplateNodeModule.emitNode;
  let bodyCtx: EmitNodeCtx = ctx;
  let argList: string;
  if (filler.scopeAs !== undefined && !isReactivePortalFill(filler)) {
    // Whole scope `#row="scope"` (round 4, C1): the arrow binds the scope object itself, whose
    // properties the producer keeps live (getters), so reads through it stay tracked. It
    // shadows an outer lazily-bound slot param of the same name.
    argList = `(${filler.scopeAs})`;
    if (ctx.scopeAccessorParams?.has(filler.scopeAs)) {
      const params = new Map(ctx.scopeAccessorParams);
      params.delete(filler.scopeAs);
      bodyCtx = { ...ctx, scopeAccessorParams: params };
    }
  } else if (filler.scopeAs !== undefined) {
    const built = buildScopeAccessorParams(filler, ctx.scopeAccessorParams);
    bodyCtx = { ...ctx, scopeAccessorParams: built.params };
    argList = built.ident;
  } else if (usesLazyScope(filler)) {
    const built = buildScopeAccessorParams(filler, ctx.scopeAccessorParams);
    bodyCtx = { ...ctx, scopeAccessorParams: built.params };
    argList = isReactivePortalFill(filler) ? built.ident : `(${built.ident})`;
  } else {
    const destructure = paramsDestructure(filler);
    argList = destructure === '' ? '()' : `(${destructure})`;
    // A mount-once portal fill destructures: its own params shadow any outer
    // lazily-bound slot param of the same name.
    if (ctx.scopeAccessorParams && filler.params.length > 0) {
      const params = new Map(ctx.scopeAccessorParams);
      for (const p of filler.params) params.delete(p.bindAs ?? p.name);
      bodyCtx = { ...ctx, scopeAccessorParams: params };
    }
  }
  // SN-1 — a fill scope param shadows a `$computed`-rooted narrowed read of the
  // same name; a PORTAL fill body may run after the enclosing Show closed (it is
  // invoked from script), where the narrowed accessor would throw — keep live reads.
  const fillNarrowed =
    filler.isPortal === true
      ? undefined
      : withoutNarrowedRoots(
          ctx.narrowedReads,
          [...filler.params.map((p) => p.bindAs ?? p.name), ...(filler.scopeAs !== undefined ? [filler.scopeAs] : [])],
        );
  if (fillNarrowed !== bodyCtx.narrowedReads) {
    bodyCtx = { ...bodyCtx, narrowedReads: fillNarrowed };
  }
  const parts = filler.body.map((c) => emitNodeFn(c, bodyCtx));
  const inner = parts.join('');
  // Wrap in a fragment so the arrow returns a single JSX expression.
  return { jsx: `<>${inner}</>`, argList };
}

/**
 * Result of emitting a single filler. Two-shape return lets the caller
 * distinguish between filler-as-prop-assignment and filler-as-bare-children:
 *
 *   - `kind: 'prop'`: emit `text` as an additional JSX prop on the component
 *     tag (e.g. `headerSlot={() => (<>...</>)}`).
 *   - `kind: 'children'`: emit `text` as bare children inside the component
 *     tag body (e.g. `<Producer>...text...</Producer>`). Used only for
 *     default-shorthand WITHOUT scoped params.
 */
export type SolidFillerEmission =
  | { kind: 'prop'; text: string }
  | { kind: 'children'; text: string };

/**
 * Format ONE static-named filler (or default-shorthand) as either a JSX prop
 * assignment OR bare children for the parent component tag.
 *
 * - default-shorthand without scope → bare children (Solid's `children(() =>
 *   local.children)` accessor handles them on the producer side)
 * - default with scope, named, named-scoped → JSX prop assignment with arrow
 */
export function emitSlotFiller(
  filler: SlotFillerDecl,
  ctx: EmitNodeCtx,
): SolidFillerEmission {
  // Phase 79 Plan 04 (R12/D-03) — a fill targeting a non-identifier,
  // non-default slot name (e.g. `#cell-status`) has no named-prop path; it is
  // folded into the merged `slots={{ ... }}` record prop by
  // emitDynamicSlotsProp instead (same code path the R5 dynamic-name fills
  // already use). The empty 'prop' emission is inert at the call site, which
  // pushes `out.text` into an array joined with spaces.
  // Phase 79 Plan 10 (R5/D-09) — a `matchedFamily` fill has no producer
  // named-prop field either (its exact name never appeared as a producer
  // SlotDecl — it only matched a name-PREFIX family), so it must ALSO be
  // excluded here even when its name happens to be identifier-shaped,
  // otherwise it would emit BOTH a named prop assignment AND a record entry.
  if (filler.matchedFamily === true) {
    return { kind: 'prop', text: '' };
  }
  if (filler.name !== '' && !isSlotNameIdentifier(filler.name)) {
    return { kind: 'prop', text: '' };
  }

  const fieldName = propFieldName(filler.name);
  const { jsx: bodyJsx, argList } = renderFillerBody(filler, ctx);

  // Default-shorthand WITHOUT scoped params: emit as bare children of the
  // component tag. The producer's `children(() => local.children)` accessor
  // (shell.ts L169) reads them via `local.children`.
  if (filler.name === '' && filler.params.length === 0 && filler.scopeAs === undefined) {
    // bodyJsx is wrapped in <> … </>; for the bare-children path we want to
    // emit just the inner content (the component tag itself is the wrapper).
    // Strip the outermost fragment wrap so the inner content sits naturally
    // between <Producer> … </Producer>.
    const inner = bodyJsx.slice(2, -3); // strip leading `<>` and trailing `</>`
    return { kind: 'children', text: inner };
  }

  // Phase 33 / REQ-26 — REACTIVE portal fill: the producer passes scope as a
  // Solid Accessor (`() => scope`), so the arrow takes ONE accessor param and
  // the body reads `_rozieScope().<param>` (rewritten via scopeAccessorParams in
  // renderFillerBody). This is the in-place re-render fix — every scope read
  // re-tracks on `setScopeSig`, so the consumer fragment updates without remount
  // (matches Spike 009's proven `scope().label` chip). Mount-once portal fills
  // and every non-reactive scoped slot keep the destructured-value shape below.
  // Scoped default OR named fill: arrow wrapper that destructures scoped
  // params (or `()` when no params) and returns the JSX body. The producer's
  // refineSlotTypes treats `_props.headerSlot` / scoped `_props.children` as
  // `(ctx) => JSX.Element`, so the consumer's function-form lines up byte-for-
  // byte.
  return { kind: 'prop', text: `${fieldName}={${argList} => (${bodyJsx})}` };
}

/**
 * R5 dynamic-name path — collect ALL dynamic fillers on a single component
 * tag into one `slots={{ [expr1]: fn1, [expr2]: fn2 }}` prop.
 *
 * Returns null when no dynamic fillers are present (caller skips the slots
 * attribute entirely). When non-null, returns the full JSX attribute text
 * `slots={...}`. The producer-side Solid shell must declare a matching
 * `slots?: Record<string, (ctx) => JSX.Element>` prop for this to wire end-to-
 * end (RESEARCH §3.d "D-04 Solid"). Wave 1 doesn't exercise this; the
 * symmetry is in place for Wave 2's consumer-dynamic-name fixture.
 */
export function emitDynamicSlotsProp(
  fillers: readonly SlotFillerDecl[],
  ctx: EmitNodeCtx,
): string | null {
  // Phase 79 Plan 04 (R12/D-03) — a static fill whose target name is not a
  // valid JS identifier (e.g. `#cell-status`) has no named-prop path, so it
  // merges into this SAME record alongside genuinely dynamic (`#[expr]`)
  // fills. A single pass over `fillers` (rather than two separate filters)
  // preserves true IR/authoring order across the two categories.
  // Phase 79 Plan 10 (R5/D-09) — a fill whose name had NO exact producer
  // SlotDecl match but resolved against a producer name-PREFIX family
  // instead (`matchedFamily`) merges into this SAME record — reuses Phase
  // 07.3.2's existing emit verbatim, keyed on the fill's own static name.
  const recordFillers = fillers.filter(
    (f) =>
      f.isDynamic ||
      f.matchedFamily === true ||
      (f.name !== '' && !isSlotNameIdentifier(f.name)),
  );
  if (recordFillers.length === 0) return null;

  const entries: string[] = [];
  for (const filler of recordFillers) {
    const { jsx: bodyJsx, argList } = renderFillerBody(filler, ctx);
    if (filler.isDynamic) {
      if (!filler.dynamicNameExpr) continue; // ROZ946 was already emitted upstream
      const keyExpr = rewriteTemplateExpression(filler.dynamicNameExpr, ctx.ir, { invokeAccessors: ctx.invokeAccessors, loopValueBindings: ctx.loopValueBindings, scopeAccessorParams: ctx.scopeAccessorParams, narrowedReads: ctx.narrowedReads });
      entries.push(`[${keyExpr}]: ${argList} => (${bodyJsx})`);
    } else {
      const keyLiteral = `'${escapeSingleQuotedKey(filler.name)}'`;
      entries.push(`${keyLiteral}: ${argList} => (${bodyJsx})`);
    }
  }
  if (entries.length === 0) return null;
  return `slots={{ ${entries.join(', ')} }}`;
}
