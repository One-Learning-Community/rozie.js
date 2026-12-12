/**
 * emitTemplateNode — Plan 04-03 Task 1 (React target).
 *
 * Recursive switch over the IR's TemplateNode discriminated union, producing
 * JSX-string fragments per RESEARCH Pattern 5 emission map (lines 671-679).
 *
 * Element-level special-cases (handled in emitTemplateElement):
 *   - r-show on element → wrap with style={{ display: cond ? '' : 'none' }}
 *   - r-html on element → emit dangerouslySetInnerHTML; ROZ520 if children present
 *   - r-text on element → replace children with {expr}
 *   - r-model on element → delegate to emitRModel for value/onChange pair
 *   - @event attributes → delegate to emitTemplateEvent
 *   - class/:class → composeClassName via emitTemplateAttribute (D-53/D-55)
 *
 * Component-scope attribute injection (paired with `emitStyle`'s `scopeCss`):
 *   When `ctx.scopeAttr` is set, every emitted HTML host element (i.e.
 *   `tagKind === 'html'`) gets a bare attribute (e.g. `data-rozie-s-abc123`).
 *   This matches the attribute appended to every selector by `scopeCss`, so
 *   the component's CSS rules apply only to elements it actually renders —
 *   mirroring Vue's `<style scoped>` data-v-* semantics. Component tags
 *   (`tagKind === 'component'` / `'self'`) intentionally DO NOT get the
 *   attribute: child components carry their own scope.
 *
 * @experimental — shape may change before v1.0
 */

import type { GeneratorOptions } from '@babel/generator';
import _generate from '@babel/generator';
import * as t from '@babel/types';
import type {
  AttributeBinding,
  Diagnostic,
  IRComponent,
  Listener,
  ListenerSpreadIR,
  ModifierRegistry,
  TemplateConditionalIR,
  TemplateElementIR,
  TemplateFragmentIR,
  TemplateInterpolationIR,
  TemplateLoopIR,
  TemplateMatchIR,
  IRTemplateNode as TemplateNode,
  TemplateStaticTextIR,
} from '@rozie/core';
import { RozieErrorCode, renderHtmlAttrsBaseType } from '@rozie/core';
import { jsxShownChildren, jsxStaticText, markVerbatimJsx } from '../../../../core/src/emit/jsxBoundaryWhitespace.js';
import type {
  ReactImportCollector,
  RuntimeReactImportCollector,
} from '../rewrite/collectReactImports.js';
import { rewriteTemplateExpression } from '../rewrite/rewriteTemplateExpression.js';
import { emitConditional } from './emitConditional.js';
// Phase 71 (r-keynav) — REFERENCE emitter wiring (see emitKeynav.ts doc comment).
import {
  type KeynavEmitPlan,
  type KeynavFocusScopeRef,
  keynavFocusScopeAttrs,
  keynavItemAttrs,
  keynavRootAttrs,
  loopBodyHasKeynavItem,
  stripKeynavSyntheticEvents,
} from './emitKeynav.js';
import { emitRModel } from './emitRModel.js';
// Phase 07.2 — consumer-side slot-fill emission for component-tag elements.
import { emitDynamicSlotsProp, emitSlotFiller } from './emitSlotFiller.js';
import { emitSlotInvocation } from './emitSlotInvocation.js';
import {
  emitAttributes,
  emitListenerSpread,
  emitListenerSpreadAsMergePartial,
} from './emitTemplateAttribute.js';
import { domElementType } from './domElementTypes.js';
import { emitTemplateEvent, resolveJsxEventPropName } from './emitTemplateEvent.js';
import { stripBalancedMustache } from './unwrapMustache.js';

type GenerateFn = typeof import('@babel/generator').default;
const generate: GenerateFn =
  typeof _generate === 'function'
    ? (_generate as GenerateFn)
    : (_generate as unknown as { default: GenerateFn }).default;

/**
 * N-01 — build the fresh-value binding for a merged `r-model` + same-event
 * handler, or return `null` to leave the merge exactly as it was.
 *
 * Recognises ONE shape, the one every `emitRModel` value branch produces:
 *
 *     (<param>) => <setter>(<committed>)
 *
 * and returns the pieces needed to emit
 *
 *     const <local> = <committed'>; <setter>(<local>);
 *
 * where `<committed'>` is `<committed>` with `<param>` renamed to `$event` (the
 * merged arrow's own parameter). `<local>` is the model cell's render-scope
 * identifier, so the declaration SHADOWS the stale `useState` const for the
 * remainder of the merged arrow — which is what makes the folded-in explicit
 * handlers read the new value.
 *
 * Deliberately narrow (one seam, one shape):
 *  - the component-tag `:onValueChange` branch hands over a BARE setter
 *    identifier rather than an arrow, and its handler receives the new value as
 *    its argument already — no stale read to fix, and no arrow to destructure;
 *  - `.lazy` emits `:defaultValue` + `:onBlur`; a colliding `@blur` DOES merge
 *    and DOES take this path (verified by probe). That is correct — the blur
 *    handler must see the value being committed, not the last rendered one;
 *  - a radio's setter takes a LITERAL (`setX('V')`), so hoisting it is harmless
 *    but also pointless; it still flows through this path correctly.
 *
 * Renaming the parameter is safe without scope machinery because a `committed`
 * expression is a pure expression by construction — `r-model` value transforms
 * are validated to contain no arrows/statements/returns — so it can hold no
 * nested binding that could shadow `<param>`.
 */
function buildFreshValueBinding(
  modelHandler: t.Expression,
  modelTarget: { local: string; setter: string } | undefined,
): { local: string; setter: string; valueCode: string } | null {
  if (!modelTarget) return null;
  if (!t.isArrowFunctionExpression(modelHandler)) return null;
  if (modelHandler.params.length !== 1) return null;
  const param = modelHandler.params[0];
  if (!t.isIdentifier(param)) return null;
  const body = modelHandler.body;
  if (!t.isCallExpression(body)) return null;
  if (!t.isIdentifier(body.callee) || body.callee.name !== modelTarget.setter) return null;
  if (body.arguments.length !== 1) return null;
  const arg = body.arguments[0];
  if (!t.isExpression(arg)) return null;

  // Rename the handler's own parameter to the merged arrow's `$event`.
  const committed = t.cloneNode(arg, true, false) as t.Expression;
  const renamed = renameIdentifier(committed, param.name, '$event');

  return {
    local: modelTarget.local,
    setter: modelTarget.setter,
    valueCode: generate(renamed, { concise: true, jsescOption: { minimal: true } }).code,
  };
}

/**
 * Replace every bare `from` Identifier reference in a pure expression with
 * `to`. Skips non-computed member/object-property KEY positions (`x.from`,
 * `{ from: 1 }`) — those are names, not references. No scope walk is needed:
 * see `buildFreshValueBinding`'s purity note.
 */
function renameIdentifier(expr: t.Expression, from: string, to: string): t.Expression {
  const walk = (node: t.Node): void => {
    for (const key of Object.keys(node) as (keyof typeof node)[]) {
      const child = (node as unknown as Record<string, unknown>)[key as string];
      if (Array.isArray(child)) {
        for (let i = 0; i < child.length; i++) {
          const el = child[i];
          if (el && typeof el === 'object' && 'type' in el) {
            if (t.isIdentifier(el as t.Node) && (el as t.Identifier).name === from) {
              child[i] = t.identifier(to);
            } else {
              walk(el as t.Node);
            }
          }
        }
        continue;
      }
      if (!child || typeof child !== 'object' || !('type' in child)) continue;
      const childNode = child as t.Node;
      // `x.from` / `{ from: 1 }` — a key, not a reference.
      const isMemberKey =
        (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) &&
        node.property === childNode &&
        !node.computed;
      const isPropKey =
        t.isObjectProperty(node) && node.key === childNode && !node.computed && !node.shorthand;
      if (isMemberKey || isPropKey) continue;
      if (t.isIdentifier(childNode) && childNode.name === from) {
        (node as unknown as Record<string, unknown>)[key as string] = t.identifier(to);
      } else {
        walk(childNode);
      }
    }
  };
  if (t.isIdentifier(expr) && expr.name === from) return t.identifier(to);
  walk(expr);
  return expr;
}

const GEN_OPTS: GeneratorOptions = { retainLines: false, compact: false };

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
  collectors: { react: ReactImportCollector; runtime: RuntimeReactImportCollector };
  registry: ModifierRegistry;
  diagnostics: Diagnostic[];
  /** Top-of-component-body lines (e.g., wrapped helper consts, default-content lifts) */
  scriptInjections: string[];
  /** Per-component counter for stable wrap-name suffixes */
  injectionCounter: { next: number };
  /** Optional key expression to inject into the immediate next TemplateElement (used by r-for) */
  pendingKey?: string | null;
  /**
   * Row-index identifier of an UNKEYED r-for whose sole child is an r-if chain
   * / hostless r-match: that conditional is the `.map` return itself, so its
   * branch keys (emitConditional) must carry the row index, or every row on
   * the same branch would share one key.
   */
  branchKeyRowIndex?: string | null;
  /** Set by emitConditional when a branch key actually used `branchKeyRowIndex`. */
  branchKeyRowIndexUse?: { used: boolean } | null;
  /**
   * Component-scope attribute name (e.g. `data-rozie-s-abc12345`) to inject on
   * every emitted HTML host element. Paired with `emitStyle`'s `scopeCss`
   * selector rewriter so this component's CSS rules apply only to elements
   * it actually renders. Empty string (or undefined) disables injection —
   * back-compat for callers that don't thread a scope hash.
   */
  scopeAttr?: string;
  /**
   * Phase 71 (r-keynav), extended Phase 77 (multi-root) — the per-component
   * keynav emission plans (resolved ONCE by `emitTemplate.ts` via
   * `resolveKeynavPlans`), one entry per `r-keynav` root in document order.
   * Empty (or `undefined` — back-compat for callers that don't thread it)
   * when the component has no `r-keynav` root. Element-level emit code
   * SELECTS the plan matching that element's own `keynavRoot.groupIndex` /
   * `keynavItem.groupIndex` (each defaulting to 0) — never assumes "the"
   * single plan, since there may now be several.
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
   * The key expressions of the enclosing `r-for` loops, outermost first (the item alias when a
   * loop has no `:key`). A component event's `.once` keys its fired state by these, so each
   * rendered child fires once.
   */
  loopKeys?: string[];
  /**
   * command-palette-portal-overlay phase — mutable out-flag flipped by
   * `emitElement` when it emits a `TemplateElementIR.portalTo` node. Reusing
   * the existing single tree-walk (rather than a second dedicated walker)
   * lets `emitTemplate.ts` learn, after `emitNode` returns, whether the
   * component needs the `import { createPortal } from 'react-dom';` line —
   * mirrors the P33 `hasPortals` flag emitScript.ts threads for the (distinct,
   * untouched) slot-content-INTO-container primitive. `undefined` for callers
   * that don't thread it (back-compat; no-op).
   */
  elementPortalFlag?: { seen: boolean };
}

function emitStaticText(node: TemplateStaticTextIR, _ctx: EmitNodeCtx): string {
  // Verbatim pass-through. This is the lone-node dispatch path (`emitNode`) AND
  // the carrier for spliced JSX handed through as a synthetic static-text node
  // (the r-match host-element ladder in `delegateMatchToConditional`), so it must
  // NOT rewrite whitespace. Cross-framework whitespace parity is applied one
  // level up in `emitChildren`, which alone has the sibling context needed to
  // decide boundary significance (260709-f7q).
  // Gate A: <pre>/<textarea> text is emitted as a string literal (JSX would re-flow it).
  return jsxStaticText(node);
}

/**
 * Emit a children array, concatenated (JSX has no separator). Static text arrives already
 * condensed by core (Gate A, condenseWhitespace.ts): <pre>/<textarea> text is a string literal,
 * formatting whitespace keeps only the line layout, and any other text has no line break left,
 * so JSX keeps it verbatim.
 */
function emitChildren(
  children: readonly TemplateNode[],
  ctx: EmitNodeCtx,
  ctxFor?: (child: TemplateNode) => EmitNodeCtx,
): string {
  return children
    .map((c) =>
      c.type === 'TemplateStaticText'
        ? jsxStaticText(c)
        : emitNode(c, ctxFor ? ctxFor(c) : ctx),
    )
    .join('');
}

function emitInterpolation(node: TemplateInterpolationIR, ctx: EmitNodeCtx): string {
  const code = rewriteTemplateExpression(node.expression, ctx.ir);
  // Phase 26 (D-06/D-07) — gate on the IR-precomputed wrap decision. When
  // `wrapForDisplay` is true the value may be a non-primitive (object/array/
  // unknown) which React cannot render directly ("Objects are not valid as a
  // React child"); `rozieDisplay` pretty-prints it as portable JSON. When
  // false the expression is provably string|number|boolean (or
  // safeInterpolation is off) → emit raw, byte-identical to pre-phase (SPEC-3).
  if (node.wrapForDisplay) {
    ctx.collectors.runtime.add('rozieDisplay');
    return `{rozieDisplay(${code})}`;
  }
  return `{${code}}`;
}

function emitFragment(node: TemplateFragmentIR, ctx: EmitNodeCtx): string {
  if (node.children.length === 1) return emitNode(node.children[0]!, ctx);
  const parts = emitChildren(node.children, ctx);
  return `<>${parts}</>`;
}

/**
 * AST node kinds whose printed form can carry a trailing `.map(...)` without
 * being reparented by member-access precedence. Everything else (a TS `as` /
 * `satisfies` cast, a binary/logical/conditional/sequence, an arrow, …) binds
 * looser than member access, so `EXPR.map(...)` would parse as `EXPR_head as
 * (Type.map)` — the whole iterable must be parenthesized first. Kept as an
 * allow-list so the entire existing r-for corpus (bare identifiers, `$data.x`
 * member reads, call results, array literals) stays byte-identical.
 */
const POSTFIX_SAFE_ITERABLE_TYPES = new Set<string>([
  'Identifier',
  'MemberExpression',
  'OptionalMemberExpression',
  'CallExpression',
  'OptionalCallExpression',
  'ParenthesizedExpression',
  'ArrayExpression',
  'ThisExpression',
  'TSNonNullExpression', // `x!` — postfix, `x!.map(...)` is well-formed
]);

/**
 * Emit a TemplateLoop as `{items.map((item) => <El key={...}>...</El>)}`.
 * The body[0] is the bare element; we inject `key={...}` into its attribute
 * list via the pendingKey context channel.
 */
function emitLoop(node: TemplateLoopIR, ctx: EmitNodeCtx): string {
  const iterableRewritten = rewriteTemplateExpression(node.iterableExpression, ctx.ir);
  // A low-precedence iterable (e.g. `$data.items as number[]`) must be wrapped
  // before `.map(...)` is appended, or `items as number[].map(...)` mis-parses.
  const iterableCode = POSTFIX_SAFE_ITERABLE_TYPES.has(node.iterableExpression.type)
    ? iterableRewritten
    : `(${iterableRewritten})`;

  // Phase 71 (r-keynav) — SPEC §5: "item index comes from the r-for
  // context". An author who wrote a bare `r-for="it in items"` (no `(it,
  // idx)` index alias) still needs a working `data-rozie-keynav-item={i}`
  // marker — the compiler synthesizes the index binding itself (SPEC §1's
  // "the primitive reads as markup ... the compiler owns the rest") rather
  // than requiring the author to declare an index alias just for keynav's
  // sake. `loopBodyHasKeynavItem` deliberately does not recurse into a
  // NESTED r-for, so this synthesis never fires for an unrelated outer loop.
  const needsKeynavIndex =
    (ctx.keynav ?? []).length > 0 && node.indexAlias === null && loopBodyHasKeynavItem(node.body);
  // An unkeyed loop whose sole child is a conditional ladder returns that
  // ladder straight from `.map`; its branch keys need the row index (see
  // `branchKeyRowIndex`). Synthesize the index binding when the author wrote none.
  const soleLadder =
    node.keyExpression === null &&
    node.body.length === 1 &&
    (node.body[0]!.type === 'TemplateConditional' ||
      (node.body[0]!.type === 'TemplateMatch' && node.body[0]!.hostElement === undefined));
  // The synthetic name must not equal the item alias (a duplicate parameter).
  let syntheticRowIndex = '__rozieRowIndex';
  while (syntheticRowIndex === node.itemAlias) syntheticRowIndex += '_';
  const indexAlias =
    node.indexAlias ??
    (needsKeynavIndex ? '__rozieKeynavIndex' : soleLadder ? syntheticRowIndex : null);
  const rowIndexUse = { used: false };
  const aliasStr = indexAlias ? `(${node.itemAlias}, ${indexAlias})` : `(${node.itemAlias})`;
  const keyCode = node.keyExpression ? rewriteTemplateExpression(node.keyExpression, ctx.ir) : null;

  // Inject the key into the next element via pendingKey. `keynavItemIndexAlias`
  // is scoped to THIS loop's body subtree only — a nested loop's own
  // `emitLoop` call overwrites it for its own children.
  const childCtx: EmitNodeCtx = {
    ...ctx,
    pendingKey: keyCode,
    keynavItemIndexAlias: indexAlias,
    loopKeys: [...(ctx.loopKeys ?? []), keyCode ?? node.itemAlias],
  };
  let bodyJsx: string;
  // A lone text child (or a body of formatting only) takes the fragment path below.
  const shownBody = jsxShownChildren(node.body);
  if (shownBody.length === 1 && shownBody[0]!.type !== 'TemplateStaticText') {
    // quick 261019-ti9 (RK-1) — single-root twin of the 9g1 multi-root comment
    // below. A conditional (r-if chain) or hostless r-match ALWAYS emits as a `{…}`
    // mustache, which the 260711-cy1 branch below wraps in a keyed
    // `<Fragment key>` — that Fragment is the array item. Letting the branch
    // elements consume `pendingKey` as well repeated the key redundantly and, when
    // the key re-tests the discriminant the branch narrows, was a strict-tsc
    // TS2367. A host-element r-match keeps `childCtx`: its HOST is the array item
    // and consumes the key (its ladder withholds it, see delegateMatchToConditional).
    const only = shownBody[0]!;
    const ladderChild =
      keyCode !== null &&
      (only.type === 'TemplateConditional' ||
        (only.type === 'TemplateMatch' && only.hostElement === undefined));
    bodyJsx = emitNode(
      only,
      ladderChild
        ? { ...childCtx, pendingKey: null }
        : soleLadder
          ? { ...childCtx, branchKeyRowIndex: indexAlias, branchKeyRowIndexUse: rowIndexUse }
          : childCtx,
    );
    // R11-1 fix (260711-ad5) — loop twin of R10-1's `renderBranchBody`. A
    // single-child body that emits as a bare `{...}` mustache (a `<slot>`,
    // a lone interpolation, or a nested conditional-slot) splices directly
    // into the render-callback arrow below (`item => ${bodyJsx}`). Left
    // as-is, `item => {expr}` parses as an ARROW BLOCK BODY with no
    // `return` — valid JS, but the callback silently yields `undefined`
    // and the loop renders NOTHING. Strip the outer braces and re-splice as
    // a parenthesized arrow-EXPRESSION body. Element/fragment bodies start
    // with `<` (stripBalancedMustache returns null) and are left untouched.
    const rendered = bodyJsx;
    const inner = stripBalancedMustache(rendered);
    if (inner !== null && keyCode !== null) {
      // 260711-cy1 fix — keyed twin of the R11-1 single-child fix above,
      // mirroring the multi-child keyed-Fragment path below. A mustache
      // body has no element to consume `childCtx.pendingKey`, so a keyed
      // loop (`:key`) whose single-child body is a mustache silently
      // dropped the key and React reconciled rows by index. Wrap the
      // ORIGINAL mustache (not the stripped/parenthesized form) in a named
      // `Fragment key={...}` so React reconciles by key.
      ctx.collectors.react.add('Fragment');
      bodyJsx = `<Fragment key={${keyCode}}>${rendered}</Fragment>`;
    } else if (inner !== null) {
      bodyJsx = `(${inner})`;
    }
  } else {
    // Multiple children — use React.Fragment with key= injected, since the
    // parent needs a single keyed JSX element. We use the JSX shorthand
    // `<Fragment key={k}>...</Fragment>` only if pendingKey was not consumed;
    // otherwise concatenate.
    // quick 261019-9g1 (add-on A) — when the loop is keyed, the enclosing
    // `<Fragment key>` below already keys each row. A conditional (r-if chain) or
    // r-match CHILD must therefore not repeat the key on its branch elements:
    // the repeat is redundant, and when the key expression re-tests the
    // discriminant the branch narrows (`item === 'gap' ? … : item` inside
    // `item !== 'gap' && <span key=…>`) it is a strict-tsc TS2367. Element
    // children keep consuming `pendingKey`, so existing output is unchanged.
    const parts = emitChildren(
      node.body,
      childCtx,
      keyCode !== null
        ? (c) =>
            c.type === 'TemplateConditional' || c.type === 'TemplateMatch'
              ? { ...childCtx, pendingKey: null }
              : childCtx
        : undefined,
    );
    if (keyCode !== null) {
      // A keyed multi-root loop body needs a keyed Fragment (the `<>` shorthand
      // cannot carry a key). Use the NAMED `Fragment` import (registered on the
      // react import collector) rather than `React.Fragment` — leaves import named
      // hooks only, never the `React` namespace (D-68 automatic JSX runtime), so
      // `React.Fragment` would be an undefined UMD global (TS2686) under strict tsc.
      ctx.collectors.react.add('Fragment');
      bodyJsx = `<Fragment key={${keyCode}}>${parts}</Fragment>`;
    } else {
      // Keyless multi-root: a bare concatenation (`<tr/><tr/>`) is INVALID JSX
      // ("Adjacent JSX elements must be wrapped in an enclosing tag"). Wrap in a
      // short-form fragment — valid here precisely because there is no key (the
      // `<>` shorthand cannot carry `key=`; the keyed branch above uses the named
      // `Fragment` for that reason). Mirrors the Solid emitter's keyless behavior.
      bodyJsx = `<>${parts}</>`;
    }
  }
  // The synthesized row index is only kept when a branch key used it.
  const finalAlias =
    node.indexAlias === null && !needsKeynavIndex && soleLadder && !rowIndexUse.used
      ? `(${node.itemAlias})`
      : aliasStr;
  return `{${iterableCode}.map(${finalAlias} => ${bodyJsx})}`;
}

/**
 * Find an attribute by name (returns the first match).
 */
function findAttribute(attrs: AttributeBinding[], name: string): AttributeBinding | null {
  for (const a of attrs) {
    // Phase 14 — `spreadBinding` is the name-less kind; it never matches a
    // by-name lookup.
    if (a.kind === 'spreadBinding') continue;
    if (a.name === name) return a;
  }
  return null;
}

/**
 * Build the bare component-scope attribute JSX fragment (e.g.
 * `data-rozie-s-abc12345=""`). Returns `null` only when the context has no
 * scope attr. Applies to both host elements AND child-component invocations
 * (Phase 14.1 cross-target scope propagation): the child's auto-fallthrough
 * spread (or manual `r-bind="$attrs"`) carries the consumer's scope attr onto
 * the child's root element, so the consumer's scoped CSS rules
 * (`.foo[data-rozie-s-CONSUMER]`) match elements styled via consumer-passed
 * `class=` on a child-component invocation. Mirrors Vue's `__scopeId`
 * runtime propagation, baked into the consumer-side emit.
 */
function scopeAttrForElement(node: TemplateElementIR, ctx: EmitNodeCtx): string | null {
  if (!ctx.scopeAttr) return null;
  // tagKind 'html' → bare DOM element; 'component'/'self' → child component
  // invocation (consumer-side). Both receive the scope attr so consumer
  // styled-via-class propagates onto the child's root.
  void node.tagKind;
  // Empty-string attribute value is the canonical "boolean attribute"
  // selector-friendly form. CSS `[data-rozie-s-xyz]` matches it.
  return `${ctx.scopeAttr}=""`;
}

/**
 * Emit a TemplateElement. Applies element-level special-cases (r-show, r-html,
 * r-text, r-model) before falling through to the standard tag/attr/children form.
 *
 * Phase 06.2 P2: tagKind === 'component' resolves to a top-of-file
 * `import {LocalName} from './LocalName';` (synthesized by emitReact); 'self'
 * resolves to the enclosing named-function declaration (Pitfall 7 — function
 * declarations are hoisted within their containing scope). Both emit the tag
 * verbatim PascalCase below; no template AST rewrite needed.
 */
/**
 * command-palette-portal-overlay phase — `r-portal="<expr>"` element
 * teleport. Wraps the normal element emit (`emitElementInner`) in a
 * `container ? createPortal(tree, container) : tree` check, using React's
 * native `createPortal` (react-dom) — distinct from the P33 `emitPortals.ts` slot
 * portal host (that is the INVERSE direction: slot content mounted INTO an
 * engine-owned container, not a component's own subtree relocated OUT; the host
 * also uses `createPortal`, keyed per engine entry).
 *
 * SSR guard: the container expression is evaluated ONLY when `document`
 * exists — some author expressions call `document.querySelector` internally
 * (see `resolveAppendTo`/`resolveTo` in the authoring convention), so simply
 * checking the RESULT for null is not enough; the whole resolution must be
 * skipped on the server. Falsy/null container falls back to rendering the
 * subtree in place — this is what makes `appendTo:false` byte-behavior-
 * identical to no directive at emit time (the lower-time field is always
 * present per Task 1; this is the runtime decision point).
 *
 * Returns a `{...}` JSX-expression-container mustache — valid directly in
 * JSX children position, and `renderBranchBody` (emitConditional.ts) strips
 * the outer braces via `stripBalancedMustache` when this is a single-child
 * r-if branch body, so `r-portal` + `r-if` on the same element compose for
 * free with zero special-casing in the conditional emitter.
 */
function emitPortalElement(node: TemplateElementIR, ctx: EmitNodeCtx): string {
  const { expression } = node.portalTo!;
  if (ctx.elementPortalFlag) ctx.elementPortalFlag.seen = true;
  const containerCode = rewriteTemplateExpression(expression, ctx.ir);
  // `emitElementInner` never reads `.portalTo` — call it directly (not via
  // the `emitElement` dispatcher) so there is no risk of re-entering this
  // portal branch for the same node.
  const treeJsx = emitElementInner(node, ctx);
  return `{(() => { const __rozieContainer = typeof document === 'undefined' ? null : (${containerCode}); return __rozieContainer ? createPortal(${treeJsx}, __rozieContainer) : (${treeJsx}); })()}`;
}

function emitElement(origNode: TemplateElementIR, ctx: EmitNodeCtx): string {
  if (origNode.portalTo) return emitPortalElement(origNode, ctx);
  return emitElementInner(origNode, ctx);
}

function emitElementInner(origNode: TemplateElementIR, ctx: EmitNodeCtx): string {
  // Phase 71 (r-keynav), extended Phase 77 — strip the synthetic
  // `@keynav-commit`/`@keynav-page` listeners BEFORE any listener emission
  // runs; both are routed into `useKeynav`'s `onCommit`/`onPage` options by
  // emitTemplate.ts, never as JSX `onKeynavCommit=`/`onKeynavPage=` props
  // (see emitKeynav.ts's `stripKeynavSyntheticEvents` doc comment). No-op
  // (returns the SAME node) for every element that isn't a keynav root.
  // `let` — the r-model/same-event-listener collision merge (bug §3.3) below
  // reassigns `node` to a copy with the colliding listener(s) stripped from
  // `events`, so `emitElementListeners` doesn't also emit them.
  let node = stripKeynavSyntheticEvents(origNode);

  // Capture and clear pendingKey for this element ONLY.
  const pendingKey = ctx.pendingKey ?? null;
  const childCtx: EmitNodeCtx = { ...ctx, pendingKey: null };

  // Build a working set of attributes — start with element's own.
  let workingAttrs: AttributeBinding[] = [...node.attributes];

  // Listeners JSX can't express as a prop — `@change` on a text control (the
  // DOM `change` event, which JSX `onChange` is not: React fires it per
  // keystroke) and any listener carrying `.passive` / `.once` (JSX props take
  // no listener options) — leave `node.events` here, before the r-model
  // same-event merge, which would otherwise fold them into the model's
  // per-keystroke handler. They are attached with `addEventListener` through
  // the element's ref (`nativeListenerRefJsx` below), all in ONE call. The
  // author's own `ref` is forwarded through the same callback, since an
  // element takes a single `ref`.
  const nativeEvents = node.events.filter((ev) => isNativeListener(ev, node));
  let nativeForwardRef: string | null = null;
  if (nativeEvents.length > 0) {
    node = { ...node, events: node.events.filter((ev) => !nativeEvents.includes(ev)) };
    const refNames = new Set(ctx.ir.refs.map((r) => r.name));
    const authorRef = workingAttrs.find(
      (a) => a.kind === 'static' && a.name === 'ref' && refNames.has(a.value),
    );
    if (authorRef && authorRef.kind === 'static') {
      nativeForwardRef = authorRef.value;
      workingAttrs = workingAttrs.filter((a) => a !== authorRef);
    }
    // A bound `:ref` (a callback or ref object) is forwarded the same way.
    const boundRef = workingAttrs.find((a) => a.kind === 'binding' && a.name === 'ref');
    if (nativeForwardRef === null && boundRef && boundRef.kind === 'binding') {
      nativeForwardRef = rewriteTemplateExpression(boundRef.expression, ctx.ir);
      workingAttrs = workingAttrs.filter((a) => a !== boundRef);
    }
  }

  // Keyed-remount codegen Task 2 — a component-level `:key="expr"` (NOT
  // under r-for; that path owns `key` via `pendingKey` above) lowers to
  // `remountKeyExpression` (Task 1). React natively destroys+recreates a
  // component when its `key` prop changes, so emitting `key={<expr>}` here
  // IS the remount — no runtime helper needed. The raw `key`/`:key` binding
  // is already dropped by `isConsumedAttribute` (emitTemplateAttribute.ts),
  // so this is the ONLY place `key=` is emitted for this element; guarded on
  // `pendingKey === null` so the (mutually-exclusive, per the IR contract)
  // r-for loop-key path is never double-emitted.
  //
  // A STATIC `key="x"` (any element) has no IR channel — `isConsumedAttribute`
  // drops it with the bound forms — so it is emitted here too, as the literal
  // string, under the same r-for guard. Without this it vanished entirely.
  const staticKeyAttr =
    pendingKey === null && !node.remountKeyExpression
      ? node.attributes.find((a) => a.kind === 'static' && a.name === 'key')
      : undefined;
  const remountKeyJsx =
    pendingKey === null && node.remountKeyExpression
      ? `key={${rewriteTemplateExpression(node.remountKeyExpression, ctx.ir)}}`
      : staticKeyAttr && staticKeyAttr.kind === 'static'
        ? `key=${JSON.stringify(staticKeyAttr.value)}`
        : null;

  const scopeAttrJsx = scopeAttrForElement(node, ctx);
  // Phase 71 (r-keynav), extended Phase 77 (multi-root) — root
  // `ref={...}`/`aria-activedescendant` and item
  // `id`/`data-rozie-keynav-item`/`data-rozie-keynav-active`/`tabIndex`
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
    ...keynavRootAttrs(keynavRootPlan, node),
    ...keynavItemAttrs(keynavItemPlan, node, ctx.keynavItemIndexAlias ?? null, ctx.ir),
    // Plan 260806-lz7 — `origNode` (not the post-strip `node`), since
    // `resolveKeynavFocusScopeRefs` walked the ORIGINAL `ir.template` tree.
    ...keynavFocusScopeAttrs(ctx.keynavScope ?? [], origNode),
  ];

  // Inject the loop key BEFORE emitAttributes is called. We synthesise a
  // binding-kind attr with name=':key' and a placeholder identifier whose
  // expression is parsed back from the keyCode string. To stay safe, we
  // inject the key as a SPECIAL attribute that emitAttributes treats specially.
  // Simpler approach: append a key={...} jsx attribute directly to the head.

  // r-html special-case
  const rHtmlAttr = findAttribute(workingAttrs, 'r-html');
  if (rHtmlAttr && rHtmlAttr.kind === 'binding') {
    if (node.children.length > 0) {
      ctx.diagnostics.push({
        code: RozieErrorCode.TARGET_REACT_RHTML_WITH_CHILDREN,
        severity: 'warning',
        message: `<${node.tagName}> r-html on element with children — children dropped (Pitfall 10).`,
        loc: rHtmlAttr.sourceLoc,
      });
    }
    const exprCode = rewriteTemplateExpression(rHtmlAttr.expression, ctx.ir);
    // Strip r-html from emitted attrs.
    workingAttrs = workingAttrs.filter((a) => a !== rHtmlAttr);
    const attrsResult = emitAttributes(workingAttrs, {
      ir: ctx.ir,
      collectors: ctx.collectors,
      elementTagKind: node.tagKind,
      tagName: node.tagName,
      // 260812-2ur — callee's declared prop names (threadParamTypes).
      producerProps: node.producerProps,
    });
    for (const d of attrsResult.diagnostics) ctx.diagnostics.push(d);
    const listenerResult = emitElementListeners(node, childCtx);
    const headParts = [
      attrsResult.jsx,
      listenerResult.eventsJsx,
      ...listenerResult.extraSpreads,
      `dangerouslySetInnerHTML={{ __html: ${exprCode} }}`,
      ...keynavAttrs,
    ].filter(Boolean);
    if (scopeAttrJsx) headParts.push(scopeAttrJsx);
    if (remountKeyJsx) headParts.push(remountKeyJsx);
    if (pendingKey !== null) headParts.unshift(`key={${pendingKey}}`);
    const head = headParts.length > 0 ? ' ' + headParts.join(' ') : '';
    return `<${node.tagName}${head} />`;
  }

  // r-text special-case: replace children with {expr}
  const rTextAttr = findAttribute(workingAttrs, 'r-text');
  let rTextChildren: string | null = null;
  if (rTextAttr && rTextAttr.kind === 'binding') {
    const exprCode = rewriteTemplateExpression(rTextAttr.expression, ctx.ir);
    rTextChildren = `{${exprCode}}`;
    workingAttrs = workingAttrs.filter((a) => a !== rTextAttr);
  }

  // r-show special-case: emit style={{ display: cond ? '' : 'none' }}.
  // Wrap the rewritten expression in parens so any inner low-precedence
  // operators (`||`, `??`, `&&`) bind correctly relative to the trailing `?`.
  const rShowAttr = findAttribute(workingAttrs, 'r-show');
  let rShowStyleAttr: string | null = null;
  if (rShowAttr && rShowAttr.kind === 'binding') {
    const exprCode = rewriteTemplateExpression(rShowAttr.expression, ctx.ir);
    rShowStyleAttr = `style={{ display: (${exprCode}) ? '' : 'none' }}`;
    workingAttrs = workingAttrs.filter((a) => a !== rShowAttr);
  }

  // Fix round 1 (F13): `:indeterminate` on an `<input>`. React has no such prop, so the
  // binding goes through the element's ref (`rozieIndeterminate`, below), which sets the DOM
  // property after every render. The element's own ref is forwarded through it.
  let indeterminateExpr: string | null = null;
  let indeterminateForward: string | null = null;
  if (node.tagKind === 'html' && node.tagName.toLowerCase() === 'input') {
    const ind = workingAttrs.find((a) => a.kind === 'binding' && a.name === 'indeterminate');
    if (ind && ind.kind === 'binding') {
      indeterminateExpr = rewriteTemplateExpression(ind.expression, ctx.ir);
      workingAttrs = workingAttrs.filter((a) => a !== ind);
      if (nativeEvents.length === 0) {
        const refNames = new Set(ctx.ir.refs.map((r) => r.name));
        const authorRef = workingAttrs.find(
          (a) => a.kind === 'static' && a.name === 'ref' && refNames.has(a.value),
        );
        const boundRef = workingAttrs.find((a) => a.kind === 'binding' && a.name === 'ref');
        if (authorRef && authorRef.kind === 'static') {
          indeterminateForward = authorRef.value;
          workingAttrs = workingAttrs.filter((a) => a !== authorRef);
        } else if (boundRef && boundRef.kind === 'binding') {
          indeterminateForward = rewriteTemplateExpression(boundRef.expression, ctx.ir);
          workingAttrs = workingAttrs.filter((a) => a !== boundRef);
        }
      }
    }
  }

  // r-model special-case: lower to value+onChange (or checked+onChange)
  const rModelAttr = findAttribute(workingAttrs, 'r-model');
  // Finding §3.3 (data-table-super-crosstarget-findings.md) — when an
  // element carries BOTH `r-model` AND an explicit `@event` listener for the
  // SAME React synthetic event r-model lowers to (e.g. `@change` on a
  // `<select r-model="...">`), emitting both independently produces TWO
  // same-named JSX attributes (`onChange={...} onChange={...}`). JS
  // object-literal semantics silently keep only the LAST one, so the
  // r-model two-way write is dropped. `mergedModelEventJsx`, when set, is
  // the single pre-merged handler (model write first, then the explicit
  // handler(s), in source order) that replaces BOTH the model's own
  // on-event attribute and the colliding `@event` listener(s).
  let mergedModelEventJsx: string | null = null;
  if (rModelAttr) {
    const rModelResult = emitRModel(node, ctx.ir);
    for (const d of rModelResult.diagnostics) ctx.diagnostics.push(d);
    if (rModelResult.replacementAttributes.length > 0) {
      // Replace the r-model attribute with the emitted pair.
      workingAttrs = workingAttrs.filter((a) => a !== rModelAttr);

      const modelEventAttr = rModelResult.replacementAttributes.find(
        (a) => a.kind === 'binding' && a.name.startsWith(':on'),
      );
      // fix2 (review finding) — compare against the listener's ACTUAL
      // rendered JSX prop name (modifier-pipeline-aware, `.capture`-aware),
      // NOT a prediction from the bare event name. `eventNameToJsxProp`
      // alone would falsely collide `@change.capture` (renders as the
      // DISTINCT prop `onChangeCapture`) with the model's `onChange`,
      // silently dropping the capture-phase registration. See
      // resolveJsxEventPropName's doc comment in emitTemplateEvent.ts.
      const collidingEvents =
        modelEventAttr && modelEventAttr.kind === 'binding'
          ? node.events.filter(
              (ev) => resolveJsxEventPropName(ev, ctx.registry) === modelEventAttr.name.slice(1),
            )
          : [];

      if (modelEventAttr && modelEventAttr.kind === 'binding' && collidingEvents.length > 0) {
        const modelJsxName = modelEventAttr.name.slice(1); // ':onChange' -> 'onChange'
        const modelHandlerCode = rewriteTemplateExpression(modelEventAttr.expression, ctx.ir);
        // Model write runs FIRST, then each colliding explicit handler, in
        // source order — matching the other 5 targets' "both fire" semantics.
        //
        // N-01 — ordering alone is not enough. The explicit handler was
        // rewritten to read the model cell as its render-scope local (a
        // `useState` const), and `setState` is ASYNC on React, so running the
        // write first still hands the handler the PRE-change value. The other
        // five targets read a signal/ref and see the new one.
        //
        // This is emitter-owned, not author-owned: ROZ138 steers authors away
        // from a write-then-read they WROTE, but here the merge SYNTHESISES
        // the dominated read — the author's source contains no such sequence
        // and there is nothing for them to fix.
        //
        // Fix: when the model handler has the exact shape
        // `(<p>) => <setter>(<committed>)`, hoist `<committed>` into a local
        // NAMED FOR THE MODEL CELL. It shadows the outer render const for the
        // rest of the merged arrow, so the write and every folded-in handler
        // agree on one value. Any other handler shape falls through to the
        // original behaviour untouched.
        const freshLocal = buildFreshValueBinding(
          modelEventAttr.expression,
          rModelResult.modelTarget,
        );
        const callParts: string[] = freshLocal
          ? [
              `const ${freshLocal.local} = ${freshLocal.valueCode}; ${freshLocal.setter}(${freshLocal.local});`,
            ]
          : [`(${modelHandlerCode})($event);`];
        for (const ev of collidingEvents) {
          const result = emitTemplateEvent(ev, {
            ir: ctx.ir,
            registry: ctx.registry,
            collectors: ctx.collectors,
            injectionCounter: ctx.injectionCounter,
            isComponent: node.tagKind !== 'html',
            loopKeys: ctx.loopKeys ?? [],
          });
          if (result.scriptInjection !== null) {
            ctx.scriptInjections.push(result.scriptInjection);
          }
          for (const d of result.diagnostics) ctx.diagnostics.push(d);
          const match = result.jsxAttr.match(/^([A-Za-z][\w]*)=\{([\s\S]*)\}$/);
          const body = match ? match[2]! : result.jsxAttr;
          callParts.push(
            /^[A-Za-z_$][\w$]*$/.test(body) ? `${body}($event);` : `(${body})($event);`,
          );
        }
        mergedModelEventJsx = `${modelJsxName}={($event) => { ${callParts.join(' ')} }}`;
        // Drop the model's own on-event attribute (folded into
        // mergedModelEventJsx above) and strip the now-consumed listener(s)
        // from `node.events` so emitElementListeners doesn't re-emit them.
        workingAttrs = [
          ...workingAttrs,
          ...rModelResult.replacementAttributes.filter((a) => a !== modelEventAttr),
        ];
        node = { ...node, events: node.events.filter((ev) => !collidingEvents.includes(ev)) };
      } else {
        workingAttrs = [...workingAttrs, ...rModelResult.replacementAttributes];
      }
    }
  }

  // Standard attribute emission
  const attrsResult = emitAttributes(workingAttrs, {
    ir: ctx.ir,
    collectors: ctx.collectors,
    elementTagKind: node.tagKind,
    tagName: node.tagName,
    // 260812-2ur — callee's declared prop names (threadParamTypes).
    producerProps: node.producerProps,
  });
  for (const d of attrsResult.diagnostics) ctx.diagnostics.push(d);

  const listenerResult = emitElementListeners(node, childCtx);

  const headParts = [
    attrsResult.jsx,
    listenerResult.eventsJsx,
    ...listenerResult.extraSpreads,
    ...keynavAttrs,
  ];
  if (mergedModelEventJsx) headParts.push(mergedModelEventJsx);
  if (nativeEvents.length > 0) {
    // A synthesized keynav ref is forwarded too (it is emitted only when the
    // author wrote none, so there is at most one to forward).
    const refAt = headParts.findIndex((part) => /^ref=\{[\w$]+\}$/.test(part));
    if (refAt !== -1) {
      nativeForwardRef = headParts[refAt]!.slice('ref={'.length, -1);
      headParts.splice(refAt, 1);
    }
    headParts.push(nativeListenerRefJsx(node, nativeEvents, nativeForwardRef, ctx));
  }
  if (indeterminateExpr !== null) {
    // F13: wrap the element's ref (the native-listener ref when there is one) — one `ref` per
    // element.
    let forward = indeterminateForward;
    const refAt = headParts.findIndex((part) => part.startsWith('ref={') && part.endsWith('}'));
    if (refAt !== -1) {
      forward = headParts[refAt]!.slice('ref={'.length, -1);
      headParts.splice(refAt, 1);
    }
    ctx.collectors.runtime.add('rozieIndeterminate');
    headParts.push(`ref={rozieIndeterminate(${indeterminateExpr}${forward !== null ? `, ${forward}` : ''})}`);
  }
  if (rShowStyleAttr) headParts.push(rShowStyleAttr);
  if (scopeAttrJsx) headParts.push(scopeAttrJsx);
  if (remountKeyJsx) headParts.push(remountKeyJsx);
  if (pendingKey !== null) headParts.unshift(`key={${pendingKey}}`);

  // Phase 07.2 consumer-side slot-fill emit (R3 + R4 + R5).
  //
  // When this element is a component-tag (tagKind 'component' | 'self') and
  // carries SlotFillerDecl[] from the lowerer (lowerSlotFillers.ts L186-310),
  // the body content lives in node.slotFillers. The same body content is ALSO
  // present in node.children (the lowerer doesn't strip it — extractSlotFillers
  // walks a parallel array). To avoid double-emission we MUST emit fillers
  // via JSX-attribute assignments and SKIP the raw children path below.
  //
  // Per producer-side dual-shape (emitSlotInvocation.ts L22-32), the React
  // mapping is:
  //   - default-shorthand → `children={…JSX…}` prop (raw ReactNode form)
  //   - default scoped     → `children={(args) => …}` (function form)
  //   - named static       → `render<Pascal>={() => …}`
  //   - named scoped       → `render<Pascal>={(args) => …}`
  //   - dynamic-name (R5)  → `slots={{ [expr]: (args) => … }}`
  if (node.slotFillers !== undefined && node.slotFillers.length > 0) {
    const fillerAttrs: string[] = [];
    for (const filler of node.slotFillers) {
      if (filler.isDynamic) continue; // merged into a single slots={…} below
      fillerAttrs.push(emitSlotFiller(filler, childCtx));
    }
    const dynamicSlotsAttr = emitDynamicSlotsProp(node.slotFillers, childCtx);
    if (dynamicSlotsAttr !== null) fillerAttrs.push(dynamicSlotsAttr);

    const headWithFills = [...headParts.filter(Boolean), ...fillerAttrs].join(' ');
    const headOutFills = headWithFills.length > 0 ? ' ' + headWithFills : '';
    // Component tags with slot fills self-close — body content is wholly
    // represented by the slot-prop assignments above.
    return `<${node.tagName}${headOutFills} />`;
  }

  const head = headParts.filter(Boolean).join(' ');
  const headOut = head.length > 0 ? ' ' + head : '';

  const isVoid = VOID_ELEMENTS.has(node.tagName.toLowerCase());

  // Children emission (or rTextChildren replacement)
  if (rTextChildren !== null) {
    return `<${node.tagName}${headOut}>${rTextChildren}</${node.tagName}>`;
  }

  if (node.children.length === 0) {
    if (isVoid) return `<${node.tagName}${headOut} />`;
    return `<${node.tagName}${headOut} />`;
  }

  const inner = emitChildren(node.children, childCtx);
  return `<${node.tagName}${headOut}>${inner}</${node.tagName}>`;
}

/**
 * Phase 15 — synthesize a virtual `Listener` from a `ListenerSpreadIR`'s
 * `literalKeys[i]` entry so the per-key dispatcher merge in
 * `emitElementEvents` can fold literal-key spread handlers in alongside
 * `@event` handlers.
 *
 * Each literal-key entry carries `{ eventName, modifierPipeline, valueExpr }`
 * — enough to fabricate a Listener with the same shape `emitTemplateEvent`
 * already consumes from `node.events`. `target` defaults to `'self'` (the
 * element this spread lives on); `when` is null (template `@event` Listener
 * lowering also leaves it null); `deps` is the parent spread's deps array
 * (deps are over-approximate but never under-approximate for reactivity
 * accounting); `source` is `'template-event'` (the codegen path treats both
 * sources identically).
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
 * `ListenerSpreadIR` (no `literalKeys` field, OR explicitly empty)? Drives
 * the per-element merge classification.
 *
 *   - All-literal (no dynamic spread): the per-key dispatcher emit in
 *     `emitElementEvents` handles R6 via the existing same-name merge,
 *     after we splice literal-key entries into the events list.
 *   - Mixed / dynamic: a single `{...mergeListeners(...)}` runtime call
 *     replaces the per-event JSX-prop emit so JSX last-wins cannot
 *     silently drop one of the handlers.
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
 * Phase 15 follow-up Bug B — `$attrs` / `$listeners` collapse-to-`attrs`
 * dedup. React doesn't syntactically separate listener props from attribute
 * props (a consumer-passed `onClick` lands in the SAME `_props` rest bucket
 * as `id`/`className`), so both `$attrs` and `$listeners` lower to the same
 * bare `attrs` identifier (see `rewriteTemplateExpression` Identifier
 * visitor — Phase 14 D-04 + Phase 15 D-19). When an element carries BOTH
 * a bare-`$attrs` attribute-spread AND a bare-`$listeners` listener-spread,
 * the naive emit produces a duplicate `{...attrs}` JSX spread — and JSX is
 * last-write-wins per key, so the second spread silently re-applies
 * `attrs.className` over the Phase 14.1 R6 className merge (and re-applies
 * every other attrs key over any local attribute too). For the standard
 * auto-fallthrough case (`<rozie>` defaults, no opt-outs) this drops
 * locally-styled CSS module classes entirely — the ThemedButton fixture
 * loses its `.btn` styling.
 *
 * Returns the source-order-preserving listenerSpreads list with bare
 * `$listeners` entries DROPPED when the element has a bare-`$attrs`
 * spreadBinding. The dropped listener cluster is already covered by the
 * `$attrs` spread (same `attrs` identifier) — both carry the entire splitProps
 * rest bucket, attrs + listeners alike. Returns the unchanged list when no
 * collapse is needed.
 *
 * R6 all-fire for the attrs+listeners+local-`@event` case — dropping the
 * listener-spread side used to leave the local `onClick={…}` AFTER
 * `{...attrs}`, so JSX last-wins silently dropped the consumer's `onClick`
 * (typed-surface phase 3 review finding). `emitElementListeners` now routes
 * that case through `{...mergeListeners(<events>, pickListeners(attrs))}`:
 * `pickListeners` hands the merge ONLY the function-valued `on[A-Z]*` keys,
 * so `attrs.className` / `attrs.style` never re-enter the trailing spread
 * (no className clobber) — the React port of the Solid fix (0cff671ed).
 */
function isBareListenersSpread(spread: ListenerSpreadIR): boolean {
  return t.isIdentifier(spread.expression, { name: '$listeners' });
}

function elementHasBareAttrsSpread(node: TemplateElementIR): boolean {
  for (const a of node.attributes) {
    if (a.kind !== 'spreadBinding') continue;
    if (t.isIdentifier(a.expression, { name: '$attrs' })) return true;
  }
  return false;
}

function dedupListenersAgainstAttrs(node: TemplateElementIR): TemplateElementIR {
  if (node.listenerSpreads.length === 0) return node;
  if (!elementHasBareAttrsSpread(node)) return node;
  const filtered = node.listenerSpreads.filter((s) => !isBareListenersSpread(s));
  if (filtered.length === node.listenerSpreads.length) return node;
  return { ...node, listenerSpreads: filtered };
}

/**
 * Phase 15 R6 — assemble the per-element listener emit.
 *
 * Returns `{ eventsJsx, extraSpreads }`:
 *   - `eventsJsx`     — string for placement alongside other JSX attributes.
 *                       In the all-literal merge case this includes per-key
 *                       dispatcher emits for both `@event` and literal-key
 *                       spread entries. In the mixed/dynamic merge case it
 *                       is empty (events fold into the merged spread).
 *   - `extraSpreads`  — JSX spread tokens (e.g. `{...$listeners}` or
 *                       `{...mergeListeners(...)}` ) for placement after
 *                       attributes / events. Empty when no spreads exist or
 *                       all are folded into the merge.
 *
 * Three cases:
 *
 *   1. No spreads: classic Plan 04-04 dispatcher-merge over `node.events`.
 *
 *   2. All-literal (every spread has populated `literalKeys`): synthesize
 *      virtual Listeners from each literal-key entry, splice into the events
 *      list (preserving source order via the spread's index in
 *      `node.listenerSpreads`), and run the existing per-key dispatcher
 *      merge. Zero runtime cost — every collision resolves to an inline
 *      arrow `(e) => { f1(e); f2(e); }` at compile time.
 *
 *   3. Mixed / dynamic (at least one spread is dynamic): emit a single
 *      `{...mergeListeners(<events-partial>, <spread-1>, <spread-2>, ...)}`
 *      spread — the runtime merge collapses all colliding keys into source-
 *      order dispatchers at first-render time. Each partial is built using
 *      the same key conventions: the events-partial uses target-native
 *      `onClick` keys via `emitTemplateEvent`; each spread-partial is
 *      `normalizeListeners(<expr>)` (or the raw `$listeners` identifier for
 *      D-19 exempt spreads).
 *
 * D-19 bare-$listeners handling: a bare `$listeners` spread is emitted as
 * `{...$listeners}` (no normalizeListeners wrap) when it does NOT participate
 * in a runtime merge, and is passed through to `mergeListeners(...)` un-
 * wrapped when it does (the consumer's $listeners already carries target-
 * native keys).
 */
function emitElementListeners(
  origNode: TemplateElementIR,
  ctx: EmitNodeCtx,
): { eventsJsx: string; extraSpreads: string[] } {
  // Phase 15 follow-up Bug B — when a bare `$attrs` spread is already
  // present on this element, drop any bare-`$listeners` listenerSpread
  // (both lower to the same `attrs` identifier in React; the `$attrs`
  // spread already carries the whole splitProps rest bucket, listeners
  // included). Prevents the duplicate `{...attrs}` JSX spread that
  // silently re-applies `attrs.className` over the R6 className merge.
  const node = dedupListenersAgainstAttrs(origNode);
  const hasEvents = node.events.length > 0;
  const hasSpreads = node.listenerSpreads.length > 0;
  // The bare `$listeners` spread the dedup dropped (it rides inside `attrs`).
  // When the element ALSO binds local `@event`s, the consumer's listener keys
  // must still all-fire alongside them (R6): force the runtime-merge path and
  // feed it `pickListeners(attrs)` — listener keys only, so the merged
  // className/style computed earlier is never re-applied.
  const droppedBareListeners =
    node !== origNode ? origNode.listenerSpreads.find(isBareListenersSpread) : undefined;
  const mergeDroppedListeners = droppedBareListeners !== undefined && hasEvents;

  if (!hasEvents && !hasSpreads) {
    return { eventsJsx: '', extraSpreads: [] };
  }

  // No spreads → classic events-only path.
  if (!hasSpreads && !mergeDroppedListeners) {
    return { eventsJsx: emitElementEvents(node, ctx), extraSpreads: [] };
  }

  const dynamic = mergeDroppedListeners || hasDynamicListenerSpread(node);

  // CASE: all-literal merge — synthesize virtual Listeners from each
  // literal-key entry, run the existing per-key dispatcher merge. Bare
  // `$listeners` cannot have `literalKeys` populated (it's an Identifier,
  // not an ObjectExpression), so it is always classified as dynamic; the
  // all-literal branch implicitly excludes it.
  if (!dynamic) {
    const syntheticEvents: Listener[] = [];
    for (const spread of node.listenerSpreads) {
      for (const lk of spread.literalKeys ?? []) {
        syntheticEvents.push(listenerFromLiteralKey(spread, lk));
      }
    }
    const merged: TemplateElementIR = {
      ...node,
      events: [...node.events, ...syntheticEvents],
    };
    return { eventsJsx: emitElementEvents(merged, ctx), extraSpreads: [] };
  }

  // CASE: single dynamic-spread, no events, no other spreads — direct emit
  // with no runtime merge overhead. Bare `$listeners` emits as
  // `{...$listeners}` (D-19); dynamic expr emits as
  // `{...normalizeListeners(expr)}`. This covers the `r-on="$listeners"`
  // auto-fallthrough case (synthesized by lowerTemplate) on an element with
  // no `@event` handlers — extremely common.
  if (!hasEvents && node.listenerSpreads.length === 1) {
    const only = node.listenerSpreads[0]!;
    const attrCtx: import('./emitTemplateAttribute.js').EmitAttrCtx = {
      ir: ctx.ir,
      collectors: ctx.collectors,
    };
    return { eventsJsx: '', extraSpreads: [emitListenerSpread(only, attrCtx)] };
  }

  // CASE: mixed / dynamic merge — build a runtime `mergeListeners(...)` call.
  // Walk node.attributes / events / listenerSpreads in source order to keep
  // the dispatcher's invocation order matching the author's source order.
  //
  // The events-partial is an object literal whose keys are target-native
  // JSX listener-prop names (`onClick`, `onMouseEnter`) and whose values
  // are the handler expressions `emitTemplateEvent` produces. Each event
  // emits independently; if two events on the element collide on the same
  // JSX prop (e.g. two `@keydown` listeners), they pre-merge into a single
  // dispatcher arrow via the existing Plan 04-04 per-key dispatcher emit
  // BEFORE going into the partial — so the runtime mergeListeners never
  // sees collisions inside the events-partial.

  // 1. Emit each @event listener individually and group by JSX-prop name.
  type EmittedAttr = { jsxName: string; body: string };
  const emitted: EmittedAttr[] = [];
  for (const ev of node.events) {
    if (ev === null || ev === undefined) continue;
    const result = emitTemplateEvent(ev, {
      ir: ctx.ir,
      registry: ctx.registry,
      collectors: ctx.collectors,
      injectionCounter: ctx.injectionCounter,
      isComponent: node.tagKind !== 'html',
      loopKeys: ctx.loopKeys ?? [],
    });
    if (result.scriptInjection !== null) {
      ctx.scriptInjections.push(result.scriptInjection);
    }
    for (const d of result.diagnostics) ctx.diagnostics.push(d);
    const match = result.jsxAttr.match(/^([A-Za-z][\w]*)=\{(.*)\}$/s);
    if (!match) continue;
    emitted.push({ jsxName: match[1]!, body: match[2]! });
  }
  // 2. Same-JSX-name pre-merge inside the events-partial (so the runtime
  // mergeListeners never receives a key collision INSIDE one partial).
  const eventGroups = new Map<string, EmittedAttr[]>();
  const eventOrder: string[] = [];
  for (const e of emitted) {
    if (!eventGroups.has(e.jsxName)) {
      eventGroups.set(e.jsxName, []);
      eventOrder.push(e.jsxName);
    }
    eventGroups.get(e.jsxName)!.push(e);
  }

  const eventsPartialEntries: string[] = [];
  for (const name of eventOrder) {
    const items = eventGroups.get(name)!;
    if (items.length === 1) {
      eventsPartialEntries.push(`${name}: ${items[0]!.body}`);
      continue;
    }
    const branches = items.map((it) =>
      /^[A-Za-z_$][\w$]*$/.test(it.body) ? `${it.body}($event);` : `(${it.body})($event);`,
    );
    eventsPartialEntries.push(`${name}: ($event) => { ${branches.join(' ')} }`);
  }

  // 3. Build the mergeListeners argument list. Source-order traversal of
  // node.listenerSpreads ensures the runtime merge dispatcher invokes
  // handlers in source order across spreads.
  const mergeArgs: string[] = [];
  if (eventsPartialEntries.length > 0) {
    // As JSX props on the element these handlers would get their `$event`
    // type contextually; an object-literal merge partial has none (implicit-
    // any `$event` under a strict consumer tsconfig). `satisfies <element
    // props>` restores exactly that typing on EVERY merge partial
    // (typed-surface P3 review). The element surface is the SAME one the
    // props interface extends (`renderHtmlAttrsBaseType`); `& Record<string,
    // unknown>` so a custom-event key never trips an excess-property check.
    const partial = `{ ${eventsPartialEntries.join(', ')} }`;
    mergeArgs.push(
      `${partial} satisfies ${renderHtmlAttrsBaseType('react', node.tagName)} & Record<string, unknown>`,
    );
  }
  const attrCtx: import('./emitTemplateAttribute.js').EmitAttrCtx = {
    ir: ctx.ir,
    collectors: ctx.collectors,
  };
  for (const spread of node.listenerSpreads) {
    mergeArgs.push(emitListenerSpreadAsMergePartial(spread, attrCtx));
  }
  if (mergeDroppedListeners) {
    ctx.collectors.runtime.add('pickListeners');
    mergeArgs.push(
      `pickListeners(${emitListenerSpreadAsMergePartial(droppedBareListeners!, attrCtx)})`,
    );
  }

  // 4. Single mergeListeners runtime helper call.
  ctx.collectors.runtime.add('mergeListeners');
  const spreadToken = `{...mergeListeners(${mergeArgs.join(', ')})}`;
  return { eventsJsx: '', extraSpreads: [spreadToken] };
}

/** Input types whose JSX `onChange` already is the DOM `change` event. */
const ONCHANGE_IS_NATIVE_INPUT_TYPES = new Set(['checkbox', 'radio', 'file']);

/**
 * True for a `@change` listener on an `<input>` / `<textarea>` whose JSX
 * `onChange` would fire per keystroke. A static `type` of checkbox, radio or
 * file keeps `onChange` (React's event matches the native one there), as
 * does `<select>`. A bound `:type` can be a text type, so it goes native.
 */
function isNativeChangeListener(ev: Listener, node: TemplateElementIR): boolean {
  if (ev.event !== 'change' || node.tagKind !== 'html') return false;
  const tag = node.tagName.toLowerCase();
  if (tag === 'textarea') return true;
  if (tag !== 'input') return false;
  const type = node.attributes.find((a) => a.kind === 'static' && a.name === 'type');
  return !(
    type &&
    type.kind === 'static' &&
    ONCHANGE_IS_NATIVE_INPUT_TYPES.has(type.value.toLowerCase())
  );
}

/**
 * True for a listener on a DOM element that JSX can't bind as a prop: a
 * native `@change` (above), or one carrying `.passive` / `.once`. `.capture`
 * alone has a JSX form (`on<Event>Capture`) and stays a prop. A component
 * tag's `@event` is a Rozie event, not a DOM listener, so it never goes here.
 */
function isNativeListener(ev: Listener, node: TemplateElementIR): boolean {
  if (node.tagKind !== 'html') return false;
  if (isNativeChangeListener(ev, node)) return true;
  return ev.modifierPipeline.some(
    (entry) =>
      entry.kind === 'listenerOption' && (entry.option === 'passive' || entry.option === 'once'),
  );
}

/**
 * `ref={rozieNativeListeners<El, ["change", …]>([["change", handler, options?], …], forward)}`
 * for the listeners `isNativeListener` routed off JSX. Each handler is the
 * same expression `emitTemplateEvent` builds for the JSX prop, so modifiers
 * (`.stop`, `.prevent`, `.self`, key filters, debounce/throttle wraps) behave
 * as on a prop; `.capture`, `.passive` and `.once` become listener options.
 * The event names (DOM names, `keydown` — not JSX's `onKeyDown`) are repeated
 * as the second type argument so each handler's event is typed from
 * `HTMLElementEventMap`; `El` is the tag's DOM interface (`domElementType`).
 */
function nativeListenerRefJsx(
  node: TemplateElementIR,
  listeners: Listener[],
  forwardRef: string | null,
  ctx: EmitNodeCtx,
): string {
  const entries: string[] = [];
  for (const ev of listeners) {
    const result = emitTemplateEvent(ev, {
      ir: ctx.ir,
      registry: ctx.registry,
      collectors: ctx.collectors,
      injectionCounter: ctx.injectionCounter,
      addEventListener: true,
    });
    if (result.scriptInjection !== null) ctx.scriptInjections.push(result.scriptInjection);
    for (const d of result.diagnostics) ctx.diagnostics.push(d);
    const match = result.jsxAttr.match(/^([A-Za-z][\w]*)=\{([\s\S]*)\}$/);
    const jsxName = match ? match[1]! : '';
    const body = match ? match[2]! : result.jsxAttr;
    const flags = [...(jsxName.endsWith('Capture') ? ['capture'] : []), ...result.listenerOptions];
    const options =
      flags.length === 0
        ? ''
        : flags.length === 1 && flags[0] === 'capture'
          ? ', true'
          : `, { ${flags.map((f) => `${f}: true`).join(', ')} }`;
    entries.push(`[${JSON.stringify(ev.event)}, ${body}${options}]`);
  }
  ctx.collectors.runtime.add('rozieNativeListeners');
  const elType = domElementType(node.tagName);
  const names = listeners.map((ev) => JSON.stringify(ev.event)).join(', ');
  const forward = forwardRef !== null ? `, ${forwardRef}` : '';
  return `ref={rozieNativeListeners<${elType}, [${names}]>([${entries.join(', ')}]${forward})}`;
}

/**
 * Emit all template @event listeners on an element.
 *
 * **Plan 04-04 dispatcher-merge** (Plan 04-03 deferred limitation #2):
 * Multiple `@event` bindings on the SAME element that resolve to the SAME
 * JSX prop name (e.g., `@keydown.enter` + `@keydown.escape` both map to
 * `onKeyDown`) are combined into a single dispatcher arrow:
 *
 *   onKeyDown={($event) => {
 *     // Branch 1 (from @keydown.enter):
 *     if ($event.key === 'Enter') { onSearch($event); return; }
 *     // Branch 2 (from @keydown.escape):
 *     if ($event.key === 'Escape') { clear($event); return; }
 *   }}
 *
 * Without this merge, JSX silently keeps only the LAST attribute when keys
 * collide — losing the first listener and producing surprising behavior.
 *
 * Phase 15 R6 extension: when a literal-key `r-on` spread contributes
 * synthetic Listener entries (via `listenerFromLiteralKey`), they participate
 * in the same per-key merge — `@click` + `r-on="{ click: fn }"` collide on
 * `onClick` and produce a single inline dispatcher arrow at compile time.
 */
function emitElementEvents(node: TemplateElementIR, ctx: EmitNodeCtx): string {
  if (node.events.length === 0) return '';

  // Pass 1: emit each listener individually. Capture jsxName + handler body.
  type EmittedAttr = { jsxName: string; body: string };
  const emitted: EmittedAttr[] = [];
  for (const ev of node.events) {
    if (ev === null || ev === undefined) continue;
    const result = emitTemplateEvent(ev, {
      ir: ctx.ir,
      registry: ctx.registry,
      collectors: ctx.collectors,
      injectionCounter: ctx.injectionCounter,
      isComponent: node.tagKind !== 'html',
      loopKeys: ctx.loopKeys ?? [],
    });
    if (result.scriptInjection !== null) {
      ctx.scriptInjections.push(result.scriptInjection);
    }
    for (const d of result.diagnostics) ctx.diagnostics.push(d);

    // Parse `<jsxName>={<body>}` so we can re-group when names collide.
    // emitTemplateEvent guarantees `${jsxName}={${handlerExpr}}`.
    const match = result.jsxAttr.match(/^([A-Za-z][\w]*)=\{(.*)\}$/s);
    if (!match) {
      // Defensive — pass through unchanged if parse failed.
      emitted.push({ jsxName: '', body: result.jsxAttr });
      continue;
    }
    emitted.push({ jsxName: match[1]!, body: match[2]! });
  }

  // Pass 2: group by jsxName, preserving original order.
  const groups = new Map<string, EmittedAttr[]>();
  const order: string[] = [];
  for (const e of emitted) {
    if (!groups.has(e.jsxName)) {
      groups.set(e.jsxName, []);
      order.push(e.jsxName);
    }
    groups.get(e.jsxName)!.push(e);
  }

  const out: string[] = [];
  for (const name of order) {
    const items = groups.get(name)!;
    if (items.length === 1) {
      const it = items[0]!;
      if (it.jsxName === '') out.push(it.body);
      else out.push(`${it.jsxName}={${it.body}}`);
      continue;
    }
    // Multi-listener merge: build a dispatcher arrow that calls each branch
    // in source order. Each `body` is a handler expression — wrap it so the
    // event arg `e` is forwarded.
    const branches = items.map((it) => {
      const body = it.body;
      // If body is a plain identifier (e.g. `close`), call as `body(e)`.
      // If body is an arrow `($event) => {...}`, invoke as `(body)($event)`.
      if (/^[A-Za-z_$][\w$]*$/.test(body)) {
        return `${body}($event);`;
      }
      return `(${body})($event);`;
    });
    const dispatcher = `($event) => { ${branches.join(' ')} }`;
    out.push(`${name}={${dispatcher}}`);
  }
  return out.join(' ');
}

/**
 * True when some `r-match` branch test references an `Identifier` named
 * `tempName` — i.e. core actually folded the hoist temp into the rungs.
 *
 * Core classifies a non-`Identifier`/`MemberExpression` discriminant as
 * `hoist` (D-03), but the literal-`true`/`false` predicate-chain form (R4)
 * lowers each rung to a BARE predicate that never references the temp. For
 * that form the hoist wrapper would be a dead `const __rozieMatch_N = true`
 * binding — so the wrapper is emitted only when the temp is genuinely used.
 */
function tempNameIsReferenced(node: TemplateMatchIR, tempName: string): boolean {
  const walk = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.some(walk);
    if (value === null || typeof value !== 'object') return false;
    const obj = value as Record<string, unknown>;
    if (obj['type'] === 'Identifier' && obj['name'] === tempName) return true;
    return Object.values(obj).some(walk);
  };
  return node.branches.some((b) => b.test !== null && walk(b.test));
}

/**
 * Emit a TemplateMatch (Phase 11 `r-match` / `r-case` / `r-default`).
 *
 * D-02 — pure delegation: the `r-match` construct lowers to a node whose
 * `branches[]` is byte-identical to `TemplateConditionalIR.branches[]`, with
 * the discriminant already folded into each `r-case` test by core (plan 11-01).
 * We construct a synthetic `TemplateConditionalIR` and hand it straight to the
 * existing `emitConditional` — no bespoke match emit logic (RESEARCH Open
 * Question 2 recommendation (a)).
 *
 * `discriminantMode === 'hoist'` (D-04 — plan 11-05): an expensive
 * `CallExpression` discriminant must be evaluated EXACTLY ONCE per render. We
 * wrap the conditional ladder in a return-position IIFE that binds the
 * discriminant to `node.tempName` (`__rozieMatch_N`, allocated by core):
 * `{(() => { const <tempName> = <discriminant>; return <ladder>; })()}`. The
 * folded branch tests already reference `t.identifier(node.tempName)`, so the
 * rungs read the temp, never re-invoke the call. JSX return-position IIFE is
 * idiomatic React. `inline`-mode discriminants — and `hoist`-classified
 * literal predicate chains whose rungs never reference the temp — need no
 * wrapper (pure delegation).
 *
 * `hostElement` (real-element `<div r-match>` host): the wrapper element must
 * survive emission. We render the host's tag/attributes via `emitElement` with
 * the conditional ladder spliced in as a single verbatim child — `emitStaticText`
 * passes its `text` through unchanged, so the `{...}` JSX expression produced by
 * `emitConditional` (or the hoist IIFE) lands intact inside the wrapper.
 */
function delegateMatchToConditional(node: TemplateMatchIR, ctx: EmitNodeCtx): string {
  const synthetic: TemplateConditionalIR = {
    type: 'TemplateConditional',
    branches: node.branches,
    sourceLoc: node.sourceLoc,
  };
  // quick 261019-ti9 (RK-1) — inside a keyed loop a host-element r-match's HOST is
  // the array item and consumes `pendingKey` (emitElement below); the ladder is
  // only its CHILD, so its branch elements must not repeat the key.
  const ladderCtx = node.hostElement !== undefined ? { ...ctx, pendingKey: null } : ctx;
  let ladder = emitConditional(synthetic, ladderCtx, emitNode);
  if (
    node.discriminantMode === 'hoist' &&
    node.tempName !== undefined &&
    tempNameIsReferenced(node, node.tempName)
  ) {
    // D-04 hoist — `emitConditional` returns a `{...}`-wrapped JSX expression;
    // strip the braces and re-wrap as a return-position IIFE binding the
    // discriminant temp once. `node.discriminant` is routed through the SAME
    // `rewriteTemplateExpression` the folded branch tests use, so magic
    // accessors (`$data.x()`) are rewritten identically.
    const inner = ladder.startsWith('{') && ladder.endsWith('}') ? ladder.slice(1, -1) : ladder;
    const discriminantCode = rewriteTemplateExpression(node.discriminant, ctx.ir);
    ladder = `{(() => { const ${node.tempName} = ${discriminantCode}; return ${inner}; })()}`;
  }
  if (node.hostElement === undefined) {
    return ladder;
  }
  const verbatim: TemplateStaticTextIR = markVerbatimJsx({
    type: 'TemplateStaticText',
    text: ladder,
    sourceLoc: node.hostElement.sourceLoc,
  });
  const hostWithLadder: TemplateElementIR = {
    ...node.hostElement,
    children: [verbatim],
  };
  return emitElement(hostWithLadder, ctx);
}

/**
 * Top-level dispatch.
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
      return emitConditional(node, ctx, emitNode);
    case 'TemplateMatch':
      return delegateMatchToConditional(node, ctx);
    case 'TemplateLoop':
      return emitLoop(node, ctx);
    case 'TemplateSlotInvocation':
      return emitSlotInvocation(node, ctx);
    case 'TemplateElement':
      return emitElement(node, ctx);
    default: {
      const _exhaustive: never = node;
      void _exhaustive;
      return '';
    }
  }
}

// Re-export generator / GEN_OPTS so other emit/* modules can share them.
export { GEN_OPTS, generate };
