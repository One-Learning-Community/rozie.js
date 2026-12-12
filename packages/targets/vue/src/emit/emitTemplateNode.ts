/**
 * emitTemplateNode — Phase 3 Plan 03 Task 1.
 *
 * Recursive switch over the IR's TemplateNode discriminated union, producing
 * Vue-template-string fragments. Coordinator (`emitTemplate`) wires this with
 * imports/diagnostics/scriptInjections context.
 *
 * Per CONTEXT D-35 (slots), D-36 (r→v 1:1), D-37 (mustache-in-attribute),
 * D-39 (native modifier passthrough). Per RESEARCH.md Pattern 6/7/8.
 *
 * @experimental — shape may change before v1.0
 */
// Phase 07.1 self-reference pattern (per Phase 07.1 type-identity fix):
// SlotFillerDecl MUST come from the `@rozie/core` barrel, not the deep-relative
// ../../../core/src/ir/types.js path. The deep path produces a distinct `.d.ts`
// SlotFillerDecl identity per target package and reintroduces the cross-package
// type-identity bug Phase 07.1 fixed.
import type {
  AttributeBinding,
  Diagnostic,
  IRComponent,
  Listener,
  ListenerSpreadIR,
  ModifierRegistry,
  SlotFillerDecl,
  TemplateConditionalIR,
  TemplateElementIR,
  TemplateFragmentIR,
  TemplateInterpolationIR,
  TemplateLoopIR,
  TemplateMatchIR,
  IRTemplateNode as TemplateNode,
  TemplateSlotInvocationIR,
  TemplateStaticTextIR,
} from '@rozie/core';
import { RozieErrorCode } from '@rozie/core';
import { rewriteTemplateExpression } from '../rewrite/rewriteTemplateExpression.js';
// Phase 71 (r-keynav) — REFERENCE emitter wiring modeled on the React target
// (see emitKeynav.ts's module doc comment).
import {
  type KeynavEmitPlan,
  type KeynavFocusScopeRef,
  keynavFocusScopeAttrs,
  keynavItemAttrs,
  keynavRootAttrs,
  loopBodyHasKeynavItem,
  stripKeynavSyntheticEvents,
} from './emitKeynav.js';
import { emitListenerSpread, emitMergedAttributes, findRHtml } from './emitTemplateAttribute.js';
import { emitTemplateEvent, type ScriptInjection } from './emitTemplateEvent.js';

/**
 * HTML void elements (no closing tag, self-close `/>`).
 *
 * Per https://html.spec.whatwg.org/#void-elements
 */
const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);

export interface EmitNodeCtx {
  ir: IRComponent;
  registry: ModifierRegistry;
  diagnostics: Diagnostic[];
  scriptInjections: ScriptInjection[];
  /** Per-component counter shared across all events for stable wrap-name suffixes. */
  injectionCounter: { next: number };
  /** Current indent prefix (two-space units). */
  indent: string;
  /**
   * Phase 71 (r-keynav), extended Phase 77 (multi-root) — the per-component
   * keynav emission plans (resolved ONCE by `emitTemplate.ts` via
   * `resolveKeynavPlans`), one entry per `r-keynav` root in document order.
   * Empty array (the default, back-compat for callers that don't thread it)
   * when the component has no `r-keynav` root. Element-level emit code
   * SELECTS the plan matching that element's own `keynavRoot.groupIndex` /
   * `keynavItem.groupIndex` (each defaulting to 0) — never assumes "the"
   * plan, since a multi-root component now has several.
   */
  keynav?: KeynavEmitPlan[];
  /**
   * Plan 260806-lz7 — the component-wide strict-containment focus scope
   * (resolved ONCE by `emitTemplate.ts` via `resolveKeynavFocusScopeRefs`),
   * one entry per `html`-kind top-level template element. `[]` (or
   * `undefined` — back-compat) when there are no keynav plans, or the
   * template has zero top-level html elements.
   */
  keynavScope?: KeynavFocusScopeRef[];
  /**
   * Phase 71 (r-keynav) — the CURRENT `r-for` loop's index-alias identifier,
   * threaded down by `emitLoop` for the duration of that loop's body subtree
   * ONLY (a nested loop overwrites it with its own). `null` when not inside
   * a loop, or the enclosing loop has no keynav item and needed no index.
   */
  keynavItemIndexAlias?: string | null;
  /**
   * command-palette-portal-overlay phase — mutable out-flag flipped when
   * `emitElementWithExtraDirective` emits a `TemplateElementIR.portalTo`
   * node as a `<Teleport>`. `undefined` for callers that don't thread it
   * (back-compat; no-op). See the React target's `EmitNodeCtx.elementPortalFlag`
   * doc comment for the shared rationale.
   */
  elementPortalFlag?: { seen: boolean };
}

/**
 * Render an indent at one level deeper than `ctx.indent`.
 */
function deeper(ctx: EmitNodeCtx): EmitNodeCtx {
  return { ...ctx, indent: ctx.indent + '  ' };
}

function emitStaticText(node: TemplateStaticTextIR, _ctx: EmitNodeCtx): string {
  // Preserve text verbatim (htmlparser2 already produced clean text). Strip
  // surrounding pure-whitespace runs of a single newline at section boundaries
  // — but conservatively render as-is for v1.
  return node.text;
}

function emitInterpolation(node: TemplateInterpolationIR, ctx: EmitNodeCtx): string {
  const expr = rewriteTemplateExpression(node.expression, ctx.ir);
  return `{{ ${expr} }}`;
}

function emitFragment(node: TemplateFragmentIR, ctx: EmitNodeCtx): string {
  return node.children.map((c) => emitNode(c, ctx)).join('');
}

/**
 * Emit a TemplateConditional as a sibling-group of elements, each carrying
 * a `v-if` / `v-else-if` / `v-else` directive on its FIRST child element.
 *
 * Per D-36: r-* → v-* 1:1. Phase 2 collapses r-if + r-else-if + r-else into
 * branches[]; we unroll them as adjacent elements with the corresponding
 * v-* directive.
 */
function emitConditional(node: TemplateConditionalIR, ctx: EmitNodeCtx): string {
  const parts: string[] = [];
  for (let i = 0; i < node.branches.length; i++) {
    const branch = node.branches[i]!;
    let directive: string;
    if (i === 0) {
      directive = branch.test ? `v-if="${rewriteTemplateExpression(branch.test, ctx.ir)}"` : 'v-if'; // shouldn't happen — first branch always has test
    } else if (branch.test) {
      directive = `v-else-if="${rewriteTemplateExpression(branch.test, ctx.ir)}"`;
    } else {
      directive = 'v-else';
    }

    // Each branch.body is a list of TemplateNode children. Per Vue's rule the
    // v-if/v-else directive applies to ONE element. If a branch has multiple
    // children, wrap in a <template> with the directive.
    if (branch.body.length === 1 && branch.body[0]!.type === 'TemplateElement') {
      parts.push(
        emitElementWithExtraDirective(branch.body[0]! as TemplateElementIR, directive, ctx),
      );
    } else {
      // Use <template v-...> wrapper.
      const inner = branch.body.map((c) => emitNode(c, ctx)).join('');
      parts.push(`<template ${directive}>${inner}</template>`);
    }
  }
  return parts.join('');
}

/**
 * Emit a TemplateLoop. The loop's `body[0]` is the bare element WITHOUT
 * r-for (Phase 2 lowerTemplate stripped it). We render it with a `v-for=...`
 * directive injected as the first attribute, plus optional `:key=...`.
 */
function emitLoop(node: TemplateLoopIR, ctx: EmitNodeCtx): string {
  const iter = rewriteTemplateExpression(node.iterableExpression, ctx.ir);

  // Phase 71 (r-keynav) — SPEC §5: "item index comes from the r-for
  // context". An author who wrote a bare `r-for="it in items"` (no `(it,
  // idx)` index alias) still needs a working `:data-rozie-keynav-item="i"`
  // marker — the compiler synthesizes the index binding itself rather than
  // requiring the author to declare an index alias just for keynav's sake.
  // `loopBodyHasKeynavItem` deliberately does not recurse into a NESTED
  // r-for, so this synthesis never fires for an unrelated outer loop.
  const needsKeynavIndex =
    (ctx.keynav ?? []).length > 0 && node.indexAlias === null && loopBodyHasKeynavItem(node.body);
  const indexAlias = node.indexAlias ?? (needsKeynavIndex ? '__rozieKeynavIndex' : null);
  const itemDecl = indexAlias ? `(${node.itemAlias}, ${indexAlias})` : node.itemAlias;
  const vfor = `v-for="${itemDecl} in ${iter}"`;
  const keyDir = node.keyExpression
    ? ` :key="${rewriteTemplateExpression(node.keyExpression, ctx.ir)}"`
    : '';

  // `keynavItemIndexAlias` is scoped to THIS loop's body subtree only — a
  // nested loop's own `emitLoop` call overwrites it for its own children.
  const childCtx: EmitNodeCtx = { ...ctx, keynavItemIndexAlias: indexAlias };

  // body[0] is expected to be a TemplateElement (the loop target). If it's not
  // (rare/unusual IR), wrap children in a <template> with the directive.
  // Phase 2 lowerTemplate strips r-for/r-if/etc. from the inner element BUT
  // NOT `:key` — so we strip it here to avoid double-emission alongside the
  // loop's `:key` directive.
  if (node.body.length === 1 && node.body[0]!.type === 'TemplateElement') {
    const inner = node.body[0]! as TemplateElementIR;
    const stripped: TemplateElementIR = {
      ...inner,
      attributes: inner.attributes.filter((a) => !(a.kind === 'binding' && a.name === 'key')),
    };
    return emitElementWithExtraDirective(stripped, `${vfor}${keyDir}`, childCtx);
  }

  const inner = node.body.map((c) => emitNode(c, childCtx)).join('');
  return `<template ${vfor}${keyDir}>${inner}</template>`;
}

/**
 * Emit a TemplateSlotInvocation. Per D-35 — native Vue scoped-slot:
 *
 *   <slot[ name="..."][ :argName="<expr>"...]>fallback...</slot>
 *
 * Conditional-presence wrap: if the matching SlotDecl has presence='conditional',
 * wrap the whole emission in `<template v-if="$slots.X">...</template>`.
 *
 * Phase 07.2 Plan 05 — slot re-projection (R6 / D-06):
 *   When `node.context === 'fill-body'` (sticky-downward flag from Plan 07.2-01),
 *   this emitter requires NO branch — Vue's `<slot name="X">…</slot>` markup
 *   inside a `<template #header>` fill body is exactly how Vue natively relays
 *   the wrapper's incoming `X` slot to the inner component's `header` slot.
 *   The scoped-slot machinery handles forwarding via the wrapper component's
 *   own `defineSlots<{ title(props): any }>` declaration (auto-generated by
 *   refineSlotTypes from the wrapper's own SlotDecl set).
 */
function emitSlotInvocation(node: TemplateSlotInvocationIR, ctx: EmitNodeCtx): string {
  // Portal-slot primitive (Spike 003) — skip template emit entirely. Portal
  // slots are invoked from script via `$portals.<name>(...)` and rendered
  // imperatively into foreign engine containers.
  if (node.isPortal) return '';
  const slotKey = node.slotName === '' ? '' : node.slotName;
  // Phase 79 Plan 10 (R3/D-09) — a producer `<slot :name="expr">` whose bound
  // name does NOT constant-fold keeps `node.slotName === ''` (79-06's
  // Assumption A1) but is NOT the genuine default slot — without this
  // branch it would silently fall through to the unnamed-default `<slot>`
  // below, discarding the author's `:name` binding entirely. Vue's native
  // `<slot>` element supports a BOUND `:name` attribute directly (unlike
  // every other target, which has no equivalent native primitive and must
  // key a `slots` record instead) — bind it to the SAME rewritten expression
  // used as the record key on every other target.
  const nameAttr =
    node.dynamicNameExpr !== undefined
      ? ` :name="${rewriteTemplateExpression(node.dynamicNameExpr, ctx.ir)}"`
      : slotKey
        ? ` name="${slotKey}"`
        : '';
  const argAttrs = node.args
    .map((a) => ` :${a.name}="${rewriteTemplateExpression(a.expression, ctx.ir)}"`)
    .join('');

  const fallbackInner = node.fallback.map((c) => emitNode(c, ctx)).join('');
  const slotEl =
    fallbackInner.length > 0
      ? `<slot${nameAttr}${argAttrs}>${fallbackInner}</slot>`
      : `<slot${nameAttr}${argAttrs}></slot>`;

  return slotEl;
}

/**
 * Emit a TemplateElement. Walks attributes (via emitMergedAttributes for
 * D-37/Pitfall 7 class merge) and events (via emitTemplateEvent), then
 * children. Self-closes void elements with no children.
 *
 * Phase 06.2 P2: tagKind === 'component' | 'self' — Vue resolves the
 * verbatim PascalCase tag via setup-scope import (component) or
 * `defineOptions({ name })` (self). No template AST rewrite needed; the
 * existing tag-emit branch below handles all three tagKinds uniformly.
 */
function emitElement(node: TemplateElementIR, ctx: EmitNodeCtx): string {
  return emitElementWithExtraDirective(node, null, ctx);
}

/**
 * Inner element renderer that allows the parent (loop/conditional) to inject
 * an extra directive (`v-if=...`, `v-for=...`) prepended before the element's
 * own attributes.
 *
 * Phase 07.2 — when `node.slotFillers` is populated (component-tag with
 * `<template #name>` children), render those fillers as the element's body via
 * `emitSlotFiller`. The IR's `node.children` array still holds the same
 * children in parallel (the lowerer doesn't strip them — `extractSlotFillers`
 * runs on the parallel pair), so we MUST emit fillers instead of children to
 * avoid double-emission. The fillers route to native Vue scoped-slot syntax
 * (`<template #header="{ close }">…</template>`); default-shorthand
 * (`{ name: '' }`) emits as bare children inside the component tag.
 */
/**
 * command-palette-portal-overlay phase — `r-portal="<expr>"` element
 * teleport. Wraps the element in Vue's NATIVE `<Teleport :to :disabled>`
 * component — authors cannot write `<Teleport>` directly (ROZ926 rejects
 * it), but the EMITTER may synthesize it as the lowering target for
 * `r-portal` (ROZ926 gates author input, not emit output). `<Teleport>`
 * tolerates a `v-if`/`v-for` child, so `extraDirective` (the r-if/r-for
 * directive the parent conditional/loop walker wants to inject) is applied
 * to the INNER element, not the `<Teleport>` wrapper — the wrapper is
 * unconditional; when `disabled` the child's own `v-if` still governs
 * whether anything renders at all.
 *
 * `:disabled="!(<expr>)"` — a falsy container renders in place (Vue's
 * Teleport skips target resolution/warnings entirely when disabled; see
 * `resolveTarget`/`mountToTarget` in @vue/runtime-core — no console warning,
 * no throw, for a falsy `to` when `disabled` is true).
 *
 * Finding 4 (R2) — the container expression is HOISTED into a single Vue
 * `computed` (the same D-04 hoist pattern `r-match` uses) instead of being
 * spliced verbatim into both `:to` and `:disabled`. This fixes three
 * defects at once:
 *   1. SSR guard — the computed body wraps the expression in the SAME
 *      `typeof document === 'undefined' ? null : (...)` guard the React and
 *      Solid targets emit, so a container expression that touches `document`
 *      (e.g. `document.querySelector(...)`) is null on the server rather
 *      than throwing; a null container makes `:disabled` truthy → renders
 *      in place (parity with React's ternary / Solid's <Show> fallback).
 *   2. single evaluation — a Vue computed caches, so a side-effecting
 *      selector runs once per render, not twice (`:to` + `:disabled`).
 *   3. escaping — the raw expression now lives in the script (where
 *      @babel/generator escapes JS strings), and `:to`/`:disabled` bind a
 *      bare computed identifier, so an expression containing a `"` can no
 *      longer break the double-quoted attribute (obviating a per-attribute
 *      escapeAttrValue call at the interpolation site).
 */
function emitPortalElement(
  node: TemplateElementIR,
  extraDirective: string | null,
  ctx: EmitNodeCtx,
): string {
  const { expression } = node.portalTo!;
  if (ctx.elementPortalFlag) ctx.elementPortalFlag.seen = true;
  const containerCode = rewriteTemplateExpression(expression, ctx.ir);
  const hoistName = `__roziePortalTo${ctx.injectionCounter.next++}`;
  ctx.scriptInjections.push({
    wrapName: hoistName,
    import: { from: 'vue', name: 'computed' },
    decl: `const ${hoistName} = computed(() => (typeof document === 'undefined' ? null : (${containerCode})));`,
  });
  const innerVue = emitElementWithExtraDirectiveInner(node, extraDirective, ctx);
  return `<Teleport :to="${hoistName}" :disabled="!${hoistName}">${innerVue}</Teleport>`;
}

function emitElementWithExtraDirective(
  origNode: TemplateElementIR,
  extraDirective: string | null,
  ctx: EmitNodeCtx,
): string {
  if (origNode.portalTo) return emitPortalElement(origNode, extraDirective, ctx);
  return emitElementWithExtraDirectiveInner(origNode, extraDirective, ctx);
}

function emitElementWithExtraDirectiveInner(
  origNode: TemplateElementIR,
  extraDirective: string | null,
  ctx: EmitNodeCtx,
): string {
  // Phase 71 (r-keynav), extended Phase 77 — strip the synthetic
  // `@keynav-commit`/`@keynav-page` listeners BEFORE any listener emission
  // runs; both are routed into `useKeynav`'s `onCommit`/`onPage` options by
  // emitKeynav.ts, never as `@keynav-commit=`/`@keynav-page=` template
  // attributes (see `stripKeynavSyntheticEvents`'s doc comment). No-op
  // (returns the SAME node) for every element that isn't a keynav root.
  const node = stripKeynavSyntheticEvents(origNode);

  // Phase 24 (req 1) — r-html intercept. Vue's `v-html` is an ATTRIBUTE
  // directive (NOT element-content like Svelte/Lit). We must compute the
  // r-html expression AND strip the `r-html` binding from the attribute set
  // BEFORE `emitMergedAttributes` runs, otherwise the literal `:r-html=`
  // leaks into `attrText` alongside the new `v-html=` (Pitfall 2). Mirrors
  // React's strip-before-emit discipline (react emitTemplateNode.ts:224).
  const rHtml = findRHtml(node.attributes);
  const effectiveAttributes = rHtml
    ? node.attributes.filter((a) => !(a.kind === 'binding' && a.name === 'r-html'))
    : node.attributes;

  const attrText = emitMergedAttributes(effectiveAttributes, {
    ir: ctx.ir,
    registry: ctx.registry,
    // WR-03 (12-REVIEW) — thread the host element's tag name + diagnostics
    // sink so the custom-modifier r-model hand-emit path can detect an
    // unsupported host (<select>/<textarea>) and warn instead of silently
    // emitting wrong output.
    elementTagName: node.tagName,
    // EB-1 (quick 261019-9g1) — the host kind gates the plain-string ARIA drop
    // to HTML hosts (a component host's slot is the child's prop type).
    elementTagKind: node.tagKind,
    diagnostics: ctx.diagnostics,
    // Phase 15 — script-injection sink shared with the listener-spread
    // emit below. `normalizeListeners` runtime imports flow through the
    // same dedup path as `debounce`/`throttle` template-event injections.
    scriptInjections: ctx.scriptInjections,
  });

  // Phase 15 R6 — assemble the per-element listener emit. Literal-key
  // spreads are decomposed into synthetic `Listener` entries spliced into
  // the events list (so modifier-bearing keys like `'click.stop'` reuse
  // `emitTemplateEvent`'s existing modifier pipeline; A5 — Vue's
  // `v-on="<obj>"` doesn't support modifiers, so this is the ONLY correct
  // path for modifier-bearing keys). Dynamic spreads emit as separate
  // `v-on="<expr>"` attributes — Vue's DOM-level `addEventListener` stacks
  // both calls automatically (no runtime `mergeListeners` helper needed
  // for Vue or Svelte; divergence from React/Solid).
  const syntheticEvents: Listener[] = [];
  const dynamicSpreads: ListenerSpreadIR[] = [];
  // Phase 15 — defensive: synthetic test-IR may omit `listenerSpreads`
  // (the real lowered IR always sets `[]` by construction per Plan 15-01).
  // Skip the per-spread walk when the field is absent.
  for (const spread of node.listenerSpreads ?? []) {
    const literalKeys = spread.literalKeys;
    if (literalKeys !== undefined && literalKeys.length > 0) {
      for (const lk of literalKeys) {
        syntheticEvents.push(listenerFromLiteralKey(spread, lk));
      }
    } else {
      dynamicSpreads.push(spread);
    }
  }
  const allEvents: Listener[] = [...node.events, ...syntheticEvents];
  const eventText = emitEvents(allEvents, ctx);

  // Dynamic spreads → one `v-on="..."` attribute each, in source order.
  // Each spread routes through `emitListenerSpread` which handles D-19
  // ($listeners exempt) vs dynamic (normalizeListeners wrap + script
  // injection).
  const spreadTexts: string[] = [];
  if (dynamicSpreads.length > 0) {
    const attrCtx: import('./emitTemplateAttribute.js').EmitAttrCtx = {
      ir: ctx.ir,
      registry: ctx.registry,
      scriptInjections: ctx.scriptInjections,
    };
    for (const spread of dynamicSpreads) {
      const text = emitListenerSpread(spread, attrCtx);
      // Phase 15 D-19 — Vue's bare-$listeners path emits empty string (Vue 3
      // folds listeners into $attrs; emit suppressed to avoid TS2339 +
      // runtime warning). Skip empty strings so partsHead.join(' ') doesn't
      // produce double-spaces in the emitted template attribute slot.
      if (text.length > 0) spreadTexts.push(text);
    }
  }
  // Phase 15 — `hasDynamicListenerSpread` is read here only for its side-
  // effect-free classification value; the real branching happens implicitly
  // via the (literal/dynamic) partition above. Reference kept to satisfy
  // TS "unused import" hygiene under exactOptionalPropertyTypes.
  void hasDynamicListenerSpread;

  // Phase 71 (r-keynav), extended Phase 77 (multi-root) — root
  // `ref="…"`/`:aria-activedescendant` and item
  // `:id`/`:data-rozie-keynav-item`/`:data-rozie-keynav-active`/`:tabindex`
  // fragments. Both resolve to `[]` for the overwhelming majority of
  // elements (no keynav plans, or this element carries neither marker) — a
  // cheap two-property check, not a tree walk, so non-keynav components pay
  // no emission cost (SPEC §7.4: "no corpus rebless"). Each element selects
  // the plan matching ITS OWN root's/item's `groupIndex` (defaulting to 0) —
  // never "the" plan, since a multi-root component has several.
  const keynavPlans = ctx.keynav ?? [];
  const keynavRootPlan =
    node.keynavRoot !== undefined
      ? (keynavPlans.find((p) => p.groupIndex === (node.keynavRoot!.groupIndex ?? 0)) ?? null)
      : null;
  const keynavItemPlan =
    node.keynavItem !== undefined
      ? (keynavPlans.find((p) => p.groupIndex === (node.keynavItem!.groupIndex ?? 0)) ?? null)
      : null;
  const keynavAttrs = [
    ...keynavRootAttrs(keynavRootPlan, node, ctx.ir),
    ...keynavItemAttrs(keynavItemPlan, node, ctx.keynavItemIndexAlias ?? null, ctx.ir),
    // Plan 260806-lz7 — `origNode` (not the post-strip `node`), since
    // `resolveKeynavFocusScopeRefs` walked the ORIGINAL `ir.template` tree.
    ...keynavFocusScopeAttrs(ctx.keynavScope ?? [], origNode),
  ];

  const partsHead: string[] = [];
  if (extraDirective) partsHead.push(extraDirective);
  // Phase 24 (req 1) — r-html → `v-html="<expr>"` attribute directive. Emit
  // BEFORE the other attributes so the directive leads the head (mirrors the
  // RESEARCH "emit forms" reference). The `r-html` binding was stripped from
  // the attribute set above, so it can no longer leak into `attrText`.
  if (rHtml) {
    // WR-01 (24-REVIEW) — narrow the children-coexistence guard so it does NOT
    // false-fire on a component-tag element whose only "children" are
    // slot-fillers. The Phase 07.2 parallel-array invariant
    // (lowerSlotFillers.ts) means `node.children` mirrors the slot-filler body,
    // so a component tag carrying both `r-html` AND `<template #name>` fills has
    // a non-empty `node.children` even though those children NEVER emit as raw
    // HTML content — emit routes through the `slotFillers` branch below (L367),
    // not the `node.children` content branch. Because `extractSlotFillers`
    // consumes ALL meaningful children into fillers (named or a synthesized
    // default), a populated `slotFillers` guarantees no real markup children
    // render here, so the genuine "r-html clobbers real children" guard is
    // preserved for the non-slotFiller case.
    const hasRealChildren =
      node.children.length > 0 && (node.slotFillers === undefined || node.slotFillers.length === 0);
    if (hasRealChildren) {
      ctx.diagnostics.push({
        code: RozieErrorCode.TARGET_VUE_RHTML_WITH_CHILDREN,
        severity: 'error',
        message:
          'r-html cannot coexist with template children on the same element. Move r-html to a child element or remove the children.',
        loc: node.sourceLoc,
      });
    }
    const htmlExpr = rewriteTemplateExpression(rHtml.expression, ctx.ir);
    partsHead.push(`v-html="${htmlExpr}"`);
  }
  if (attrText) partsHead.push(attrText);
  if (eventText) partsHead.push(eventText);
  for (const sp of spreadTexts) partsHead.push(sp);
  for (const ka of keynavAttrs) partsHead.push(ka);

  const head = partsHead.length > 0 ? ' ' + partsHead.join(' ') : '';

  const isVoid = VOID_ELEMENTS.has(node.tagName.toLowerCase());

  // Phase 07.2 — component-tag with slot fillers: render fillers, not children.
  // The parallel-array lowering invariant (lowerSlotFillers.ts L186-310) means
  // node.children and node.slotFillers reference the SAME underlying body
  // content; emit only the structured `slotFillers` view to avoid duplication.
  if (node.slotFillers !== undefined && node.slotFillers.length > 0) {
    const inner = node.slotFillers.map((f) => emitSlotFiller(f, ctx)).join('');
    if (inner.length === 0) {
      return `<${node.tagName}${head}></${node.tagName}>`;
    }
    return `<${node.tagName}${head}>${inner}</${node.tagName}>`;
  }

  if (node.children.length === 0) {
    if (isVoid) return `<${node.tagName}${head} />`;
    return `<${node.tagName}${head}></${node.tagName}>`;
  }

  // Fix round 1 (F9): Vue's template compiler drops a `<style>` / `<script>` written in a
  // template ("Tags with side effect … are ignored"). Rendered through `<component is>` the
  // element is kept; its raw text goes in through `v-text` as a string literal, so nothing in it
  // is read as markup, a character reference or an interpolation.
  const rawTag = node.tagName.toLowerCase();
  if ((rawTag === 'style' || rawTag === 'script') && node.children.every((c) => c.type === 'TemplateStaticText' && c.rawText)) {
    const text = node.children.map((c) => (c as { text: string }).text).join('');
    const literal = JSON.stringify(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    return `<component is="${rawTag}"${head} v-text="${literal}"></component>`;
  }

  const inner = node.children.map((c) => emitNode(c, ctx)).join('');
  return `<${node.tagName}${head}>${inner}</${node.tagName}>`;
}

/**
 * Emit a single consumer-side `SlotFillerDecl` as Vue scoped-slot markup.
 *
 * Vue is the 1:1 mapping per RESEARCH §"Pattern 3.a Vue": consumer's
 * `<template #header="{ close }">…</template>` lowers verbatim to Vue's native
 * scoped-slot syntax. No re-shaping required.
 *
 * Cases (D-03 default-shorthand, R5 dynamic-name, R4 scoped params):
 *   - default-shorthand `{ name: '' }` → bare children inside the component
 *     tag (Vue treats `name`-less children as default-slot content)
 *   - named static `{ name: 'header' }` → `<template #header>…</template>`
 *   - named scoped `{ name: 'header', params: [{name:'close'}, ...] }` →
 *     `<template #header="{ close, ... }">…</template>`
 *   - dynamic `{ isDynamic: true, dynamicNameExpr }` →
 *     `<template #[<rewrittenExpr>]>…</template>` (Vue handles natively)
 *
 * Body recursion uses `emitNode` so magic-identifier rewrites
 * (`$props.x` → `props.x`, `$data.x` → `x`) apply naturally via
 * `rewriteTemplateExpression` on any `TemplateInterpolation` / attribute
 * binding inside the fill body — no separate rewrite pass needed.
 */
function emitSlotFiller(filler: SlotFillerDecl, ctx: EmitNodeCtx): string {
  const bodyText = filler.body.map((c) => emitNode(c, ctx)).join('');

  // Default-shorthand: bare children, NO <template> wrapper. Vue treats
  // children-without-`#name` as the default-slot fill.
  //
  // SCOPE-PARAM CARVE-OUT: the shorthand is only valid when the consumer
  // didn't introduce slot-scope bindings. `<template #default="{ item }">`
  // MUST emit the explicit `<template #default="{ item }">` form — dropping
  // the wrapper there loses the scope-parameter binding entirely (Vue's
  // template compiler then treats `item` as a top-level instance reference
  // and renders `_ctx.item.label`, which is undefined).
  if (!filler.isDynamic && filler.name === '' && filler.params.length === 0 && filler.scopeAs === undefined) {
    return bodyText;
  }

  // Scoped-param attribute string. Empty when no params.
  // Rename support (quick 260526-ljo): `{ item: column }` emits as
  // `<template #default="{ item: column }">` — Vue's template parser accepts
  // identifier-rename inside the destructure pattern natively.
  // Whole scope `#row="scope"` passes through (round 4, C1).
  const paramsAttr =
    filler.scopeAs !== undefined
      ? `="${filler.scopeAs}"`
      : filler.params.length > 0
        ? `="{ ${filler.params.map((p) => (p.bindAs ? `${p.name}: ${p.bindAs}` : p.name)).join(', ')} }"`
        : '';

  // Dynamic-name form `<template #[expr]>`. Vue's compiler-sfc handles the
  // bracketed-name form natively (Vue 3.4+).
  if (filler.isDynamic && filler.dynamicNameExpr) {
    const rewritten = rewriteTemplateExpression(filler.dynamicNameExpr, ctx.ir);
    return `<template #[${rewritten}]${paramsAttr}>${bodyText}</template>`;
  }

  // Named static form `<template #name>` / `<template #name="{ a, b }">`.
  // For the default slot with scope params (the new carve-out branch from
  // above), normalize the empty IR name to the explicit `default` so the
  // emitted text reads `<template #default="{ a, b }">`.
  const slotName = filler.name === '' ? 'default' : filler.name;
  return `<template #${slotName}${paramsAttr}>${bodyText}</template>`;
}

/**
 * Phase 15 — synthesize a virtual `Listener` from a `ListenerSpreadIR`'s
 * `literalKeys[i]` entry. Each literal-key entry carries
 * `{ eventName, modifierPipeline, valueExpr }` — enough to fabricate a
 * Listener with the same shape `emitTemplateEvent` already consumes from
 * `el.events`. `target` defaults to `'self'` (the element this spread lives
 * on); `when` is null; `deps` inherits the parent spread's deps (over-
 * approximate but never under-approximate for reactivity accounting);
 * `source` is `'template-event'` (codegen path treats both sources
 * identically). Mirror of the React target's `listenerFromLiteralKey`.
 */
function listenerFromLiteralKey(
  spread: ListenerSpreadIR,
  literalKey: NonNullable<ListenerSpreadIR['literalKeys']>[number],
): Listener {
  return {
    type: 'Listener',
    target: { kind: 'self', el: '$el' },
    event: literalKey.eventName,
    modifierPipeline: literalKey.modifierPipeline,
    when: null,
    handler: literalKey.valueExpr,
    deps: spread.deps,
    source: 'template-event',
    sourceLoc: spread.sourceLoc,
  };
}

/**
 * Phase 15 R6 — does this element have at least one dynamic
 * `ListenerSpreadIR` (no `literalKeys` field, OR explicitly empty)?
 *
 *   - All-literal (no dynamic spread): synthesize Listeners from each
 *     literal-key entry, splice into events, then run the events emit
 *     (which performs the R6 same-event merge into a single dispatcher).
 *   - Mixed / dynamic: literal-key spreads still splice into events;
 *     dynamic spreads emit as separate `v-on="<expr>"` attributes — Vue's
 *     DOM-level `addEventListener` stacks both calls automatically (no
 *     runtime `mergeListeners` helper needed for Vue or Svelte).
 */
function hasDynamicListenerSpread(node: TemplateElementIR): boolean {
  for (const spread of node.listenerSpreads) {
    if (spread.literalKeys === undefined || spread.literalKeys.length === 0) {
      return true;
    }
  }
  return false;
}

/**
 * Emit element events. Each Listener returns one event-attribute string plus
 * an optional scriptInjection (debounce/throttle wrap) which we accumulate on
 * the shared ctx.scriptInjections list.
 *
 * Phase 15 R6 — when multiple Listeners on this element share the SAME event
 * name AND have empty (or identical-shape) modifier chains, they collide on
 * a single Vue template `@event=` attribute. Vue's template parser silently
 * keeps only the LAST one when two `@click=` directives appear on a native
 * element. To preserve R6 all-fire semantics we synthesize a single inline
 * dispatcher arrow over the colliding handlers: `@click="($event) => {
 * f1($event); f2($event); }"`. Modifier-bearing listeners (`@click.stop`,
 * `@click.debounce(300)`) keep distinct attribute names from Vue's POV
 * (the modifier suffix is part of the binding) and emit separately —
 * no merge needed there.
 */
function emitEvents(events: Listener[], ctx: EmitNodeCtx): string {
  if (events.length === 0) return '';

  // Pass 1: emit each Listener individually, capture the `@event[.mods]=` head
  // and the handler-value body so we can re-group collisions.
  type Emitted = { eventAttrHead: string; body: string; raw: string };
  const emitted: Emitted[] = [];
  for (const ev of events) {
    const result = emitTemplateEvent(ev, {
      ir: ctx.ir,
      registry: ctx.registry,
      injectionCounter: ctx.injectionCounter,
    });
    if (result.scriptInjection) {
      ctx.scriptInjections.push(result.scriptInjection);
    }
    for (const d of result.diagnostics) ctx.diagnostics.push(d);
    // emitTemplateEvent emits `@event[.mods]="<body>"` — split on the first
    // `="`. Quote-escape inside the body uses JS escapes via @babel/generator,
    // not embedded HTML escapes, so the first `"` after `=` is always the
    // closing wrap quote of the LAST handler attribute (since handler bodies
    // never contain a bare `"` outside string literals which @babel/generator
    // backslash-escapes).
    const m = result.eventAttr.match(/^(@[^=]+)="(.*)"$/s);
    if (!m) {
      emitted.push({ eventAttrHead: '', body: result.eventAttr, raw: result.eventAttr });
      continue;
    }
    emitted.push({ eventAttrHead: m[1]!, body: m[2]!, raw: result.eventAttr });
  }

  // Pass 2: group by eventAttrHead (`@click`, `@click.stop`, `@keydown.enter`).
  // The head includes Vue native modifier suffixes, so two listeners with
  // DIFFERENT modifier chains stay in separate groups (Vue keeps both bindings).
  // Bare same-event collisions (`@click + @click`) merge into a dispatcher.
  const groups = new Map<string, Emitted[]>();
  const order: string[] = [];
  for (const e of emitted) {
    if (!groups.has(e.eventAttrHead)) {
      groups.set(e.eventAttrHead, []);
      order.push(e.eventAttrHead);
    }
    groups.get(e.eventAttrHead)!.push(e);
  }

  const out: string[] = [];
  for (const head of order) {
    const items = groups.get(head)!;
    if (items.length === 1) {
      out.push(items[0]!.raw);
      continue;
    }
    // R6 same-event merge — synthesize a dispatcher arrow over the bodies.
    // A bare-identifier body (`onSearch`) becomes `onSearch($event);`; any
    // other shape (already-arrow, expression) is wrapped in a callable
    // invocation `(...)($event);`.
    const branches = items.map((it) =>
      /^[A-Za-z_$][\w$]*$/.test(it.body) ? `${it.body}($event);` : `(${it.body})($event);`,
    );
    out.push(`${head}="($event) => { ${branches.join(' ')} }"`);
  }
  return out.join(' ');
}

/**
 * Recursively scan an AST node for an `Identifier` whose name equals `name`.
 *
 * Used to decide whether a `hoist`-mode match actually needs its temp emitted:
 * core (plan 11-01) classifies a literal-`true` predicate-chain discriminant as
 * `hoist` (it is not a bare Identifier / MemberExpression) and allocates a
 * `tempName` — but `foldCaseTest` folds each rung to the BARE predicate, so the
 * temp is never referenced. Emitting the hoist declaration anyway would produce
 * a dead, unused `computed`. We skip the injection when no branch test mentions
 * the temp.
 */
function astReferencesIdentifier(node: unknown, name: string): boolean {
  if (node === null || typeof node !== 'object') return false;
  const n = node as { type?: string; name?: string };
  if (n.type === 'Identifier' && n.name === name) return true;
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'sourceLoc') continue;
    const value = (node as Record<string, unknown>)[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (astReferencesIdentifier(item, name)) return true;
      }
    } else if (value !== null && typeof value === 'object') {
      if (astReferencesIdentifier(value, name)) return true;
    }
  }
  return false;
}

/** True when at least one folded branch test references the hoist temp. */
function hoistTempIsReferenced(node: TemplateMatchIR): boolean {
  if (node.tempName === undefined) return false;
  const tempName = node.tempName;
  return node.branches.some((b) => b.test !== null && astReferencesIdentifier(b.test, tempName));
}

/**
 * Emit a TemplateMatch (Phase 11 `r-match` / `r-case` / `r-default`).
 *
 * D-02 — pure delegation: the `r-match` construct lowers to a node whose
 * `branches[]` is byte-identical to `TemplateConditionalIR.branches[]`, with
 * the discriminant already folded into each `r-case` test by core (plan 11-01).
 * We construct a synthetic `TemplateConditionalIR` and hand it straight to the
 * existing inline `emitConditional` — no bespoke match emit logic (RESEARCH
 * Open Question 2 recommendation (a)).
 *
 * `discriminantMode === 'hoist'` (D-04 — plan 11-06): an impure
 * `CallExpression` discriminant must be evaluated EXACTLY ONCE per render. Vue
 * has no template-level `computed` precedent (`computed` appears only in
 * `emitScript.ts`), so the hoist temp is synthesized as a `<script setup>`
 * injection: `const <tempName> = computed(() => <rewritten-discriminant>);`.
 * The `v-if` ladder references `<tempName>` by name — core (plan 11-01) already
 * folded each `r-case` test to `<tempName> === <caseValue>`, and a `computed`
 * ref is auto-unwrapped inside a Vue template, so no `.value` is needed.
 *
 * `hostElement` (real-element `<div r-match>` host): the wrapper element must
 * survive emission. We render the host's tag/attributes via `emitElement` with
 * the `v-if`/`v-else-if`/`v-else` sibling group spliced in as a single verbatim
 * child — `emitStaticText` passes its `text` through unchanged.
 */
function delegateMatchToConditional(node: TemplateMatchIR, ctx: EmitNodeCtx): string {
  // D-04 hoist: synthesize the `computed` script injection BEFORE the ladder is
  // emitted, so `<tempName>` is declared in `<script setup>` and the ladder's
  // folded branch tests resolve. Nested hoisting matches recurse through
  // `emitNode`/`emitConditional` and push their own distinct-`tempName`
  // injections — the core per-component counter (plan 11-01) guarantees the
  // names never collide.
  //
  // The `hoistTempIsReferenced` guard skips the injection for literal-`true`
  // predicate-chain matches: core marks them `hoist` and allocates a `tempName`,
  // but `foldCaseTest` folds each rung to a bare predicate that never mentions
  // the temp — emitting the `computed` anyway would be dead code.
  //
  // r-for LIMITATION: a `computed` is created once and shared across all loop
  // iterations — wrong for a per-iteration discriminant. The correct fix inside
  // an `r-for` is a METHOD injection taking the loop variables as args, but the
  // Vue `EmitNodeCtx` carries no loop-bindings signal to detect that context.
  // Per plan 11-06 we emit the `computed` form unconditionally (correct for the
  // common non-loop case) and record the in-`r-for` gap as a SUMMARY follow-up
  // rather than emitting code that silently mis-detects the context.
  if (
    node.discriminantMode === 'hoist' &&
    node.tempName !== undefined &&
    hoistTempIsReferenced(node)
  ) {
    const rewritten = rewriteTemplateExpression(node.discriminant, ctx.ir);
    ctx.scriptInjections.push({
      wrapName: node.tempName,
      import: { from: 'vue', name: 'computed' },
      decl: `const ${node.tempName} = computed(() => ${rewritten});`,
    });
  }
  const synthetic: TemplateConditionalIR = {
    type: 'TemplateConditional',
    branches: node.branches,
    sourceLoc: node.sourceLoc,
  };
  const ladder = emitConditional(synthetic, ctx);
  if (node.hostElement === undefined) {
    return ladder;
  }
  const verbatim: TemplateStaticTextIR = {
    type: 'TemplateStaticText',
    text: ladder,
    sourceLoc: node.hostElement.sourceLoc,
  };
  const hostWithLadder: TemplateElementIR = {
    ...node.hostElement,
    children: [verbatim],
  };
  return emitElement(hostWithLadder, ctx);
}

/**
 * Top-level recursive dispatch over TemplateNode discriminator.
 */
export function emitNode(node: TemplateNode, ctx: EmitNodeCtx): string {
  switch (node.type) {
    case 'TemplateStaticText':
      return emitStaticText(node, ctx);
    case 'TemplateInterpolation':
      return emitInterpolation(node, ctx);
    case 'TemplateFragment':
      return emitFragment(node, ctx);
    case 'TemplateConditional':
      return emitConditional(node, ctx);
    case 'TemplateMatch':
      return delegateMatchToConditional(node, ctx);
    case 'TemplateLoop':
      return emitLoop(node, ctx);
    case 'TemplateSlotInvocation':
      return emitSlotInvocation(node, ctx);
    case 'TemplateElement':
      return emitElement(node, ctx);
    default: {
      // Exhaustiveness — never expected at runtime.
      const _exhaustive: never = node;
      void _exhaustive;
      return '';
    }
  }
}
