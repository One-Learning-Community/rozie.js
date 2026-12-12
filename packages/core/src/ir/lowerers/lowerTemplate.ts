/**
 * lowerTemplate — convert TemplateAST to TemplateNode IR tree + Listener[]
 * (template-event sourced).
 *
 * Plan 02-05 Task 2.
 *
 * Produces:
 *   - A recursive TemplateNode tree (Element / Conditional / Loop /
 *     SlotInvocation / Fragment / Interpolation / StaticText)
 *   - A flat list of template-event Listener IRs (for IRComponent.listeners[],
 *     SAME shape as <listeners>-block entries — D-20).
 *
 * Sibling r-if / r-else-if / r-else groups merge into ONE TemplateConditionalIR.
 *
 * Per D-08 collected-not-thrown: never throws. Expression parse failures push
 * empty deps; modifier resolution failures push diagnostics (delegated to
 * resolveModifierPipeline).
 *
 * @experimental — shape may change before v1.0
 */
import { parseExpression } from '@babel/parser';
import * as t from '@babel/types';
import type {
  TemplateElement as ASTTemplateElement,
  TemplateNode as ASTTemplateNode,
  TemplateAST,
  TemplateAttr,
} from '../../ast/blocks/TemplateAST.js';
import { RozieErrorCode } from '../../diagnostics/codes.js';
import type { Diagnostic } from '../../diagnostics/Diagnostic.js';
import { didYouMean } from '../../diagnostics/didYouMean.js';
import type { ModifierChain } from '../../modifier-grammar/parseModifierChain.js';
import { parseModifierChain } from '../../modifier-grammar/parseModifierChain.js';
import type { ModifierContext, ModifierRegistry } from '../../modifiers/ModifierRegistry.js';
import { isModelModifier } from '../../modifiers/ModifierRegistry.js';
import { computeExpressionDeps } from '../../reactivity/computeDeps.js';
import type { ReactiveDepGraph } from '../../reactivity/ReactiveDepGraph.js';
import type { SignalRef } from '../../reactivity/signalRef.js';
import { extractRForAliases } from '../../semantic/extractRForAliases.js';
import type { BindingsTable } from '../../semantic/types.js';
import type {
  AttributeBinding,
  ComponentDecl,
  TemplateNode as IRTemplateNode,
  KeynavItemIR,
  KeynavRootIR,
  Listener,
  ListenerSpreadIR,
  ResolvedModelModifier,
  SlotFillerDecl,
  TemplateConditionalIR,
  TemplateElementIR,
  TemplateInterpolationIR,
  TemplateLoopIR,
  TemplateMatchIR,
  TemplateSlotInvocationIR,
  TemplateStaticTextIR,
} from '../types.js';
import { isPascalCase } from '../utils/isPascalCase.js';
import { resolveModifierPipeline } from './lowerListeners.js';
import { extractSlotFillers } from './lowerSlotFillers.js';
import { foldConstantSlotName } from './lowerSlots.js';

/**
 * Per-element annotation of tagKind + diagnostic emission for Phase 06.2 P1
 * Task 3 / Task 4.
 *
 * Returns the resolved { tagKind, componentRef, used } triple. `used` is the
 * declared name (outerName or components-table entry) consumed by this tag —
 * tracked so Task 4's ROZ924 (UNUSED_COMPONENT_ENTRY) can skip referenced
 * entries after the walk.
 *
 * Escape-hatch sub-codes (D-124, resolves Open Question §2):
 *   - <Suspense>          → ROZ925 (React framework directly)
 *   - <Teleport>          → ROZ926 (Vue framework directly)
 *   - <ng-container>      → ROZ927 (Angular framework directly)
 *   - <svelte:fragment>   → ROZ928 (Svelte framework directly)
 *
 * Per-primitive hints provide better DX than a flat ROZ920 message.
 */
/**
 * Lightweight component-ness probe used to coerce a bare value-less attribute on
 * a COMPONENT element (`<Child combobox />`) to a `booleanLiteral(true)` binding
 * at the IR layer (ITEM-2, Phase 46). Mirrors the PascalCase + outer-name +
 * components-table classification in `annotateTagKind` WITHOUT emitting any
 * diagnostics — the full `annotateTagKind` still runs after the attribute loop
 * (and owns the ROZ920..928 sub-codes). A `tagKind` of `'component'` (a
 * `<components>`-table entry) or `'self'` (the outer `<rozie name>`) is a
 * component element; everything else (incl. unmatched PascalCase, which falls
 * through to `'html'` in annotateTagKind) is not.
 */
function isComponentElement(
  tagName: string,
  outerName: string,
  componentsTable: Map<string, ComponentDecl>,
): boolean {
  if (!isPascalCase(tagName)) return false;
  if (tagName === outerName) return true; // tagKind === 'self'
  return componentsTable.has(tagName); // tagKind === 'component'
}

function annotateTagKind(
  tagName: string,
  outerName: string,
  componentsTable: Map<string, ComponentDecl>,
  declaredNames: readonly string[],
  diagnostics: Diagnostic[],
  loc: { start: number; end: number },
): {
  tagKind: 'html' | 'component' | 'self';
  componentRef?: ComponentDecl;
  /** Declared name consumed (outerName or components-table key); null when none. */
  used: string | null;
} {
  // Escape-hatch primitives FIRST — these short-circuit before PascalCase
  // path so we can emit per-primitive ROZ925..928 sub-codes.
  if (tagName === 'Suspense') {
    diagnostics.push({
      code: RozieErrorCode.ESCAPE_HATCH_REACT_SUSPENSE,
      severity: 'error',
      message: '<Suspense> is a React-specific primitive and is not part of Rozie.',
      loc,
      hint: 'For React <Suspense>, use the React framework directly. Rozie deliberately does not expose framework-specific primitives.',
    });
    return { tagKind: 'html', used: null };
  }
  if (tagName === 'Teleport') {
    diagnostics.push({
      code: RozieErrorCode.ESCAPE_HATCH_VUE_TELEPORT,
      severity: 'error',
      message: '<Teleport> is a Vue-specific primitive and is not part of Rozie.',
      loc,
      hint: 'For Vue <Teleport>, use the Vue framework directly. Rozie deliberately does not expose framework-specific primitives.',
    });
    return { tagKind: 'html', used: null };
  }
  if (tagName === 'ng-container') {
    diagnostics.push({
      code: RozieErrorCode.ESCAPE_HATCH_NG_CONTAINER,
      severity: 'error',
      message: '<ng-container> is an Angular-specific primitive and is not part of Rozie.',
      loc,
      hint: 'For Angular <ng-container>, use the Angular framework directly. Rozie deliberately does not expose framework-specific primitives.',
    });
    return { tagKind: 'html', used: null };
  }
  if (/^svelte:/i.test(tagName)) {
    diagnostics.push({
      code: RozieErrorCode.ESCAPE_HATCH_SVELTE_FRAGMENT,
      severity: 'error',
      message: `<${tagName}> is a Svelte-specific primitive and is not part of Rozie.`,
      loc,
      hint: 'For Svelte <svelte:fragment> / <svelte:*>, use the Svelte framework directly. Rozie deliberately does not expose framework-specific primitives.',
    });
    return { tagKind: 'html', used: null };
  }

  if (isPascalCase(tagName)) {
    if (tagName === outerName) {
      return { tagKind: 'self', used: outerName };
    }
    const decl = componentsTable.get(tagName);
    if (decl !== undefined) {
      return { tagKind: 'component', componentRef: decl, used: tagName };
    }
    // Unmatched PascalCase — ROZ920 with optional did-you-mean.
    const suggestion = didYouMean(tagName, declaredNames);
    diagnostics.push({
      code: RozieErrorCode.UNKNOWN_COMPONENT,
      severity: 'error',
      message: `Unknown component <${tagName}>. PascalCase tags must be declared in <components> (or match the outer <rozie name=>).`,
      loc,
      ...(suggestion !== null
        ? { hint: `Did you mean <${suggestion}>?` }
        : {
            hint:
              declaredNames.length === 0
                ? `Declare it in <components>: { ${tagName}: './${tagName}.rozie' }.`
                : `Declared components: ${declaredNames.map((n) => `<${n}>`).join(', ')}.`,
          }),
    });
    return { tagKind: 'html', used: null };
  }

  // Non-PascalCase — Task 4 ROZ922: lowercase variant of a declared PascalCase
  // is likely a typo. Compare lowercase-insensitively against declaredNames.
  const lowerHit = declaredNames.find((n) => n.toLowerCase() === tagName.toLowerCase());
  if (lowerHit) {
    diagnostics.push({
      code: RozieErrorCode.LOWERCASE_LIKELY_TYPO,
      severity: 'warning',
      message: `<${tagName}> looks like the declared component <${lowerHit}> but starts with a lowercase letter; Rozie treats it as an HTML tag.`,
      loc,
      hint: `Use <${lowerHit}> if you meant the declared component, or rename to a kebab-case custom-element name to silence this warning.`,
    });
    // Non-PascalCase passes through as 'html' regardless.
  }
  return { tagKind: 'html', used: null };
}

export interface LowerTemplateResult {
  template: IRTemplateNode | null;
  templateListeners: Listener[];
}

/**
 * Helper: try to parse an expression text via @babel/parser. Returns null on
 * failure (D-08 — parser layer already emitted ROZ051).
 *
 * Two-pass (Spike-012 R4): parse WITHOUT plugins first (byte-identical to the
 * historical behavior — every currently-valid template expression takes this
 * path unchanged, so a `{{ a < b }}` comparison never risks the TS plugin's
 * type-argument `<…>` reinterpretation). Only if the plain parse throws do we
 * retry with the `typescript` plugin, which lets a TS `as` cast / `satisfies` /
 * type-annotated arrow inside a template expression or `@event` handler parse
 * instead of silently collapsing to `undefined` (the parse threw → tryParse
 * returned null → the binding/handler lowered to a bare `undefined`).
 */
function tryParseExpression(text: string): t.Expression | null {
  try {
    return parseExpression(text, { sourceType: 'module' });
  } catch {
    try {
      return parseExpression(text, { sourceType: 'module', plugins: ['typescript'] });
    } catch {
      return null;
    }
  }
}

/**
 * Detect mustache interpolation `{{ ... }}` inside an attribute value. Returns
 * the parsed segments if any, otherwise null.
 */
function parseInterpolatedSegments(
  rawValue: string,
  bindings: BindingsTable,
): AttributeBinding | null {
  // Cheap pre-test: does the value contain '{{' ?
  if (!rawValue.includes('{{')) return null;

  const segments: Array<
    | { kind: 'static'; text: string }
    | { kind: 'binding'; expression: t.Expression; deps: ReturnType<typeof computeExpressionDeps> }
  > = [];

  let cursor = 0;
  while (cursor < rawValue.length) {
    const open = rawValue.indexOf('{{', cursor);
    if (open === -1) {
      const tail = rawValue.slice(cursor);
      if (tail.length > 0) segments.push({ kind: 'static', text: tail });
      break;
    }
    if (open > cursor) {
      segments.push({ kind: 'static', text: rawValue.slice(cursor, open) });
    }
    const close = rawValue.indexOf('}}', open + 2);
    if (close === -1) {
      // Unterminated — append the rest as static and bail.
      segments.push({ kind: 'static', text: rawValue.slice(open) });
      break;
    }
    const exprText = rawValue.slice(open + 2, close).trim();
    const parsed = tryParseExpression(exprText);
    if (parsed) {
      segments.push({
        kind: 'binding',
        expression: parsed,
        deps: computeExpressionDeps(parsed, bindings),
      });
    } else {
      // Could not parse — preserve as literal-text segment
      segments.push({ kind: 'static', text: rawValue.slice(open, close + 2) });
    }
    cursor = close + 2;
  }

  return segments.length > 0
    ? {
        kind: 'interpolated',
        name: '',
        segments,
        sourceLoc: { start: 0, end: 0 },
      }
    : null;
}

/**
 * Convert a TemplateAttr to AttributeBinding. Returns null if the attribute is
 * a directive/event (those are handled separately by the element walker).
 */
function lowerAttribute(
  attr: TemplateAttr,
  bindings: BindingsTable,
  isComponent: boolean,
): AttributeBinding | null {
  if (attr.kind === 'directive' || attr.kind === 'event') {
    return null; // Handled in lowerElement directly.
  }

  if (attr.kind === 'static') {
    // ITEM-2 (Phase 46) — a bare value-less attr (`attr.value === null`) on a
    // COMPONENT element (`<Child combobox />`) is the author's natural form for
    // a boolean prop. Coerce it to the SAME `booleanLiteral(true)` binding the
    // bare `:combobox` arm produces below (:after the static branch) so every
    // target renders the per-target boolean-true form rather than a falsy `""`
    // (which only Vue+Lit coerce; React/Svelte/Angular/Solid pass `""`). This
    // is ZERO per-target emitter edits — all six already render a
    // `booleanLiteral(true)` binding correctly.
    //
    // CRITICAL: branch on `attr.value === null` BEFORE the `?? ''` collapse so
    // an EXPLICIT `combobox=""` (legitimately falsy) is NEVER coerced. A bare
    // attr on a DOM element keeps `{ kind: 'static', value: '' }` (unchanged
    // HTML — renders `hidden=""`).
    if (attr.value === null && isComponent) {
      return {
        kind: 'binding',
        name: attr.name,
        expression: t.booleanLiteral(true),
        deps: [],
        sourceLoc: attr.loc,
      };
    }
    // `{{ }}` mustache is permitted in plain (non-`:`) attribute values too —
    // a deliberate Rozie feature (Vue forbids it; see PROJECT.md). Lower it to
    // the same `interpolated` AttributeBinding the `:`-binding branch produces
    // below, so every target emits a real interpolation rather than the
    // literal `{{ }}` text. Values with no `{{` early-return null from
    // parseInterpolatedSegments and fall through to the plain `static` shape.
    if (attr.value !== null) {
      const interp = parseInterpolatedSegments(attr.value, bindings);
      if (interp && interp.kind === 'interpolated') {
        return {
          ...interp,
          name: attr.name,
          sourceLoc: attr.loc,
        };
      }
    }
    return {
      kind: 'static',
      name: attr.name,
      value: attr.value ?? '',
      sourceLoc: attr.loc,
    };
  }

  // kind === 'binding'
  if (attr.value === null) {
    // Boolean-style binding (rare); fall through with a null expression.
    return {
      kind: 'binding',
      name: attr.name,
      expression: t.booleanLiteral(true),
      deps: [],
      sourceLoc: attr.loc,
    };
  }

  // Detect mustache interpolation inside binding-value (Pitfall 11 / A4).
  const interp = parseInterpolatedSegments(attr.value, bindings);
  if (interp && interp.kind === 'interpolated') {
    return {
      ...interp,
      name: attr.name,
      sourceLoc: attr.loc,
    };
  }

  // Plain binding — parse as JS expression.
  const expr = tryParseExpression(attr.value);
  return {
    kind: 'binding',
    name: attr.name,
    expression: expr ?? t.identifier('undefined'),
    deps: expr ? computeExpressionDeps(expr, bindings) : [],
    sourceLoc: attr.loc,
  };
}

/**
 * Find a `:key` binding among the attrs.
 */
function findKeyExpression(attrs: TemplateAttr[], bindings: BindingsTable): t.Expression | null {
  const keyAttr = attrs.find((a) => a.kind === 'binding' && a.name === 'key' && a.value !== null);
  if (!keyAttr || !keyAttr.value) return null;
  return tryParseExpression(keyAttr.value);
}

/**
 * Find an `r-if` / `r-else-if` / `r-else` directive on a template element.
 */
function getConditionalDirective(
  el: ASTTemplateElement,
): { kind: 'if' | 'else-if' | 'else'; expr: string | null } | null {
  for (const a of el.attributes) {
    if (a.kind !== 'directive') continue;
    if (a.name === 'if') return { kind: 'if', expr: a.value };
    if (a.name === 'else-if') return { kind: 'else-if', expr: a.value };
    if (a.name === 'else') return { kind: 'else', expr: null };
  }
  return null;
}

/**
 * Find an `r-for` directive on a template element. Returns null if absent.
 */
function getRForDirective(el: ASTTemplateElement): TemplateAttr | null {
  return el.attributes.find((a) => a.kind === 'directive' && a.name === 'for') ?? null;
}

/**
 * Phase 11 — find an `r-match` / `r-case` / `r-default` directive on a
 * template element. Parallels `getConditionalDirective`. The parser strips the
 * `r-` prefix, so `a.name` is `match` / `case` / `default`.
 *
 * Returns the directive `attr` alongside `kind`/`expr` so the match-grouping
 * branch can attach the most specific source frame to ROZ953-959 diagnostics.
 */
function getMatchDirective(el: ASTTemplateElement): {
  kind: 'match' | 'case' | 'default';
  expr: string | null;
  attr: TemplateAttr;
} | null {
  for (const a of el.attributes) {
    if (a.kind !== 'directive') continue;
    if (a.name === 'match') return { kind: 'match', expr: a.value, attr: a };
    if (a.name === 'case') return { kind: 'case', expr: a.value, attr: a };
    if (a.name === 'default') return { kind: 'default', expr: null, attr: a };
  }
  return null;
}

/**
 * Phase 11 D-03 — per-component-unique hoist temp-name counter. A single
 * `{ next: number }` ref is created once per `lowerTemplate` call and threaded
 * through `lowerNodeList` recursion, so nested `r-match` blocks that hoist
 * never collide on `__rozieMatch_N` (RESEARCH Pitfall 5).
 */
interface MatchTempCounter {
  next: number;
}

/**
 * Phase 11 D-01 — fold one `r-case` value into a ready-to-emit branch test.
 *
 * The folded test is built entirely with `@babel/types` builders — never
 * string-concatenated from user expression text (threat T-11-02). The
 * comma-alternative form (a top-level `SequenceExpression` from
 * `tryParseExpression`) is an intentional Rozie sub-grammar — it lowers to a
 * `||`-chain of `===` comparisons (NOT `.includes()`, which does not narrow
 * for TypeScript — R3/R9).
 *
 * `discriminantExpr` is the raw discriminant when `discriminantMode` is
 * `'inline'`, or `t.identifier(tempName)` when `'hoist'`.
 */
function foldCaseTest(
  caseValue: t.Expression,
  discriminantExpr: t.Expression,
  discriminant: t.Expression,
): t.Expression {
  // Literal-boolean discriminant special case (R4).
  if (t.isBooleanLiteral(discriminant, { value: true })) {
    return caseValue; // bare predicate
  }
  if (t.isBooleanLiteral(discriminant, { value: false })) {
    return t.unaryExpression('!', caseValue);
  }
  // Comma-alternative sub-grammar — a top-level SequenceExpression.
  if (t.isSequenceExpression(caseValue)) {
    const comparisons: t.Expression[] = caseValue.expressions.map((v) =>
      t.binaryExpression('===', t.cloneNode(discriminantExpr), v),
    );
    return comparisons.reduce((acc, cmp) => t.logicalExpression('||', acc, cmp));
  }
  // Normal strict-equality case.
  return t.binaryExpression('===', discriminantExpr, caseValue);
}

/**
 * Phase 11 — derive a stable, type-tagged comparison key for an `r-case` value
 * for the ROZ959 duplicate-case check. Returns a tagged string when the value
 * is a literal the warning can compare (e.g. `s:foo`, `n:1`, `b:true`,
 * `null`); `undefined` for any non-literal (those are never flagged). Keys are
 * stored in a `Set` of these tagged *values* — never used as bare object keys
 * — as a prototype-pollution guard (threat T-11-03). The type tag also stops a
 * string `r-case="'1'"` colliding with a numeric `r-case="1"`.
 */
function caseLiteralValue(caseValue: t.Expression): string | undefined {
  if (t.isStringLiteral(caseValue)) return `s:${caseValue.value}`;
  if (t.isNumericLiteral(caseValue)) return `n:${caseValue.value}`;
  if (t.isBooleanLiteral(caseValue)) return `b:${caseValue.value}`;
  if (t.isNullLiteral(caseValue)) return 'null';
  // WR-03 — a negative numeric `r-case="-1"` parses (via @babel/parser) as a
  // UnaryExpression with operator `-` wrapping a NumericLiteral, NOT a plain
  // NumericLiteral. Special-case the unary-minus/plus-on-numeric form so two
  // `r-case="-1"` rungs are still caught by the ROZ959 duplicate-case check.
  if (t.isUnaryExpression(caseValue, { operator: '-' }) && t.isNumericLiteral(caseValue.argument)) {
    return `n:${-caseValue.argument.value}`;
  }
  if (t.isUnaryExpression(caseValue, { operator: '+' }) && t.isNumericLiteral(caseValue.argument)) {
    return `n:${+caseValue.argument.value}`;
  }
  return undefined;
}

/**
 * Lower a single ASTTemplateElement to IR. Handles r-for first (loop wrap),
 * then converts the bare element node.
 *
 * Note: r-if grouping is the parent walker's responsibility.
 */
function lowerElement(
  el: ASTTemplateElement,
  bindings: BindingsTable,
  depGraph: ReactiveDepGraph,
  registry: ModifierRegistry,
  diagnostics: Diagnostic[],
  templateListeners: Listener[],
  pathPrefix: string,
  index: number,
  outerName: string,
  componentsTable: Map<string, ComponentDecl>,
  declaredNames: readonly string[],
  usedNames: Set<string>,
  // Phase 07.2 D-06 — sticky-downward fill-body flag. Set true when the
  // recursion has crossed a SlotFillerDecl.body boundary; every <slot>
  // lowered with this true gets context: 'fill-body' (Pitfall 5).
  lowerInFillBody: boolean,
  // Phase 11 D-03 — per-component hoist temp-name counter, threaded so nested
  // r-match blocks allocate distinct __rozieMatch_N names (Pitfall 5).
  matchCounter: MatchTempCounter,
): IRTemplateNode {
  const elPath = `${pathPrefix}/${el.tagName}-${index}`;

  // r-for wrap: if the element has r-for, produce a TemplateLoopIR whose body
  // is the bare element (without r-for).
  const rFor = getRForDirective(el);
  if (rFor && rFor.value !== null) {
    const aliases = extractRForAliases(rFor.value);
    // Strip the r-for value text after `in`/`of` to find iterable.
    const iterMatch = rFor.value.match(/\s+(?:in|of)\s+(.+)$/);
    const iterableText = iterMatch && iterMatch[1] ? iterMatch[1].trim() : rFor.value;
    const iterableExpression = tryParseExpression(iterableText) ?? t.nullLiteral();
    const iterableDeps = computeExpressionDeps(iterableExpression, bindings);
    const keyExpression = findKeyExpression(el.attributes, bindings);

    // Phase 50 — a `<template r-for>` host is NON-RENDERING: lift its CHILDREN
    // into the loop body directly, so a single iteration can render MULTIPLE
    // sibling roots (e.g. a data <tr> plus a conditional detail <tr>). Each
    // target's emitLoop already has a wrapper-free `body.length > 1` branch
    // (Solid `<>…</>`, Svelte bare siblings, Vue `<template v-for>`, Angular
    // `@for {}`, Lit multi-node `repeat`, React keyed `React.Fragment`). A real
    // element host (`<div r-for>`) keeps `body: [inner]` byte-for-byte
    // unchanged. Mirrors the `<template r-match>`/`<template r-case>`
    // host-unwrap precedent above. The `:key` / `r-for` live on the
    // `<template>` itself; any `r-if` is handled by the parent walker (the
    // r-if ladder wraps this whole loop), so children carry no leftover
    // structural directive. A single-child body (`body.length === 1`) behaves
    // exactly as today.
    if (el.tagName === 'template') {
      const body = lowerNodeList(
        el.children,
        bindings,
        depGraph,
        registry,
        diagnostics,
        templateListeners,
        elPath,
        outerName,
        componentsTable,
        declaredNames,
        usedNames,
        lowerInFillBody,
        matchCounter,
      );

      // WR-02 (Phase 50 review) — an empty `<template r-for></template>` (no
      // children) yields `body: []`, which breaks downstream emit (React emits
      // `{items.map(i => )}` — a syntax error; Solid derefs `body[0]!` →
      // undefined). Surface an author-facing warning at the lowering site rather
      // than letting the broken output escape silently. A real element host
      // (`<div r-for>`) always has `body: [inner]`, so this only fires for the
      // non-rendering template-host with literally no children.
      if (body.length === 0) {
        diagnostics.push({
          code: RozieErrorCode.TEMPLATE_FOR_EMPTY_BODY,
          severity: 'warning',
          message:
            '<template r-for> has no children — the loop body is empty and will produce no output.',
          loc: el.loc,
          hint: 'Add at least one child element inside the <template r-for>, or remove the empty loop.',
        });
      }

      const templateLoop: TemplateLoopIR = {
        type: 'TemplateLoop',
        itemAlias: aliases?.item ?? 'item',
        indexAlias: aliases?.index ?? null,
        iterableExpression,
        iterableDeps,
        keyExpression,
        body,
        sourceLoc: el.loc,
      };
      return templateLoop;
    }

    // Inner element WITHOUT r-for/r-if conditional (we strip below to
    // avoid an infinite recursion / double processing).
    const innerEl: ASTTemplateElement = {
      ...el,
      attributes: el.attributes.filter(
        (a) =>
          !(
            a.kind === 'directive' &&
            (a.name === 'for' || a.name === 'if' || a.name === 'else-if' || a.name === 'else')
          ),
      ),
    };

    const inner = lowerBareElement(
      innerEl,
      bindings,
      depGraph,
      registry,
      diagnostics,
      templateListeners,
      elPath,
      outerName,
      componentsTable,
      declaredNames,
      usedNames,
      lowerInFillBody,
      matchCounter,
      // Keyed-remount codegen Task 1 — this element's `:key` was already
      // consumed above as the LOOP key (`keyExpression`/`findKeyExpression`).
      // Do NOT double-handle it as a component remount key.
      true,
    );

    const loop: TemplateLoopIR = {
      type: 'TemplateLoop',
      itemAlias: aliases?.item ?? 'item',
      indexAlias: aliases?.index ?? null,
      iterableExpression,
      iterableDeps,
      keyExpression,
      body: [inner],
      sourceLoc: el.loc,
    };
    return loop;
  }

  return lowerBareElement(
    el,
    bindings,
    depGraph,
    registry,
    diagnostics,
    templateListeners,
    elPath,
    outerName,
    componentsTable,
    declaredNames,
    usedNames,
    lowerInFillBody,
    matchCounter,
    // No enclosing r-for — a `:key` here (if any) is eligible to become a
    // component remount key (Keyed-remount codegen Task 1).
    false,
  );
}

/**
 * Phase 12 — the names of the BUILT-IN model modifiers. A built-in used on
 * the consumer-side `r-model:propName` two-way form is a hard error (ROZ963);
 * a CUSTOM model modifier on the two-way form is permitted (SPEC R5).
 */
const BUILTIN_MODEL_MODIFIERS = new Set(['lazy', 'number', 'trim']);

/**
 * Phase 12 / D-02, D-07 — resolve an `r-model` modifier chain against the
 * registry inline (collected-not-thrown), parallel to `resolveModifierPipeline`
 * on the event side. For each chain entry:
 *   - registry miss             → ROZ960 (did-you-mean among model modifiers)
 *   - found but `kind: 'event'` → ROZ961 (event modifier, not a model modifier)
 *   - found `kind: 'model'`     → resolve(), collect `{ name, descriptor }`
 *
 * The resolved list is ordered per D-07's Vue-canonical compose pipeline:
 * `.trim` → custom string-transforms (authored order) → `.number` (terminal).
 * `.lazy` is orthogonal (an event-binding swap, not a value transform) — it is
 * included in the list (emitters need to see it) but does not participate in
 * the value-pipeline ordering; it keeps its authored position relative to the
 * non-`.number` entries.
 */
function resolveModelModifiers(
  chain: readonly ModifierChain[],
  registry: ModifierRegistry,
  diagnostics: Diagnostic[],
): ResolvedModelModifier[] {
  // The candidate list of registered MODEL-modifier names for ROZ960's
  // did-you-mean. WR-04 (12-REVIEW) — `listModelModifiers()` is memoized on
  // the registry (invalidated on `register()`), so this is an O(1) cache hit
  // on every `r-model` attribute after the first, rather than a per-attribute
  // `list()` sort + full-registry `isModelModifier` filter.
  const modelModifierNames = registry.listModelModifiers();

  const resolved: ResolvedModelModifier[] = [];
  for (const c of chain) {
    const impl = registry.get(c.name);
    if (!impl) {
      const suggestion = didYouMean(c.name, modelModifierNames);
      diagnostics.push({
        code: RozieErrorCode.RMODEL_UNKNOWN_MODIFIER,
        severity: 'error',
        message: suggestion
          ? `Unknown r-model modifier '.${c.name}' — did you mean '.${suggestion}'?`
          : `Unknown r-model modifier '.${c.name}' — not a registered model modifier.`,
        loc: c.loc,
        hint: 'Built-in r-model modifiers are .lazy/.number/.trim. Register a custom one via registerModifier(registry, name, impl).',
      });
      continue;
    }
    if (!isModelModifier(impl)) {
      // Found, but it is an EVENT modifier — D-02's precise misuse message.
      diagnostics.push({
        code: RozieErrorCode.RMODEL_EVENT_MODIFIER_MISUSED,
        severity: 'error',
        message: `'.${c.name}' is an event modifier, not a model modifier — it cannot be used on r-model.`,
        loc: c.loc,
        hint: 'Event modifiers apply to @event bindings. r-model accepts .lazy/.number/.trim or a custom model modifier.',
      });
      continue;
    }
    const result = impl.resolve(c.args as never, {
      // Model modifiers are target-agnostic — the context only carries the
      // source-loc for diagnostics. `source`/`event` are event-side concepts;
      // reuse the chain entry's loc for both the entry and the context.
      source: 'template-event',
      event: 'model',
      sourceLoc: c.loc,
    });
    diagnostics.push(...result.diagnostics);
    resolved.push({ name: c.name, descriptor: result.descriptor });
  }

  // D-07 compose-order canonicalization: `.number` is always terminal among
  // the resolved entries; everything else keeps its relative order. This is a
  // stable partition — `.trim` and custom string-transforms stay in authored
  // order, `.lazy` keeps its slot, only `.number` migrates to the end.
  const nonNumber = resolved.filter((m) => m.name !== 'number');
  const numbers = resolved.filter((m) => m.name === 'number');
  return [...nonNumber, ...numbers];
}

/**
 * Phase 71 (r-keynav) — the fixed enum of valid `r-keynav` modifiers, used
 * both for pattern-matching and as the `didYouMean` candidate list.
 */
const KEYNAV_MODIFIER_NAMES = [
  'vertical',
  'horizontal',
  'both',
  'loop',
  'typeahead',
  'skipdisabled',
  'grid',
] as const;

interface ResolvedKeynavModifiers {
  orientation: 'vertical' | 'horizontal' | 'both';
  loop: boolean;
  typeahead: boolean;
  skipDisabled: boolean;
  /**
   * Phase 77 — `.grid(<expr>)` resolution result (SPEC.md §3). Undefined when
   * `.grid` was not authored on this chain, or when it was authored but
   * failed legality/parse validation (ROZ993/994/995 already pushed in that
   * case — the caller still gets a `keynavRoot` with `grid` absent so a bad
   * `.grid(...)` doesn't otherwise perturb the rest of the resolved chain).
   */
  grid?: {
    columnsExpression: t.Expression;
    columnsDeps: SignalRef[];
  };
}

/**
 * Phase 71 (Landmine 2, 71-01-SUMMARY.md decision) — bespoke `r-keynav`
 * modifier resolver, deliberately STANDALONE from the shared
 * `ModifierRegistry`/`ModifierImpl` machinery `resolveModelModifiers` (above)
 * and `resolveModifierPipeline` (event modifiers) both go through. `r-keynav`
 * modifiers are a fixed, closed enum
 * (`.vertical/.horizontal/.both/.loop/.typeahead/.skipdisabled`) —
 * pattern-matched directly against the `parseModifierChain` peggy tokenizer
 * output, never touching `registry.get()`/`register()`. This keeps the
 * `@public` `ModifierImpl` discriminated union at exactly
 * `EventModifierImpl | ModelModifierImpl` — no third `kind` added for a
 * directive-internal concern.
 *
 * Orientation defaults to `'vertical'`; `.loop`/`.typeahead` default `false`;
 * `.skipdisabled` defaults `true` (SPEC §3 — "skip disabled items" is the
 * safer out-of-the-box behavior). `.skipdisabled(false)` — the one modifier
 * with a meaningful argument — flips it off; any other/missing arg shape
 * falls back to the default-on behavior rather than throwing (collected-not-
 * thrown, D-08).
 *
 * Unknown modifier names are a hard error (did-you-mean against the fixed
 * enum), never a throw — mirrors `resolveModelModifiers`'s ROZ960 handling.
 */
function resolveKeynavModifiers(
  chain: readonly ModifierChain[],
  diagnostics: Diagnostic[],
  bindings: BindingsTable,
): ResolvedKeynavModifiers {
  let orientation: ResolvedKeynavModifiers['orientation'] = 'vertical';
  // Phase 77 — tracks whether the author actually wrote an orientation
  // modifier, as opposed to `orientation` sitting at its default. Needed
  // because the default ('vertical') is itself a valid modifier value — a
  // plain `.grid(7)` (which defaults orientation) must NOT self-report
  // ROZ993; only an AUTHORED `.vertical`/`.horizontal`/`.both` alongside
  // `.grid()` is the conflict.
  let orientationExplicit = false;
  let orientationLoc: ModifierChain['loc'] | undefined;
  let loop = false;
  let loopLoc: ModifierChain['loc'] | undefined;
  let typeahead = false;
  let skipDisabled = true;
  // Phase 77 — same "explicit vs defaulted" tracking as orientation: grid
  // mode's default flips to inert (skipDisabled = false, SPEC §5), so we
  // need to know whether `.skipdisabled` was actually authored before
  // applying that flip after the loop.
  let skipDisabledExplicit = false;
  let grid: ResolvedKeynavModifiers['grid'];
  let gridLoc: ModifierChain['loc'] | undefined;

  for (const m of chain) {
    switch (m.name) {
      case 'vertical':
      case 'horizontal':
      case 'both':
        orientation = m.name;
        orientationExplicit = true;
        orientationLoc = m.loc;
        break;
      case 'loop':
        loop = true;
        loopLoc = m.loc;
        break;
      case 'typeahead':
        typeahead = true;
        break;
      case 'skipdisabled': {
        const arg = m.args[0];
        skipDisabled =
          arg !== undefined && arg.kind === 'literal' && typeof arg.value === 'boolean'
            ? arg.value
            : true;
        skipDisabledExplicit = true;
        break;
      }
      case 'grid': {
        // Phase 77 (SPEC.md §3) — `.grid(<expr>)`, the column-count
        // expression. A numeric-literal argument lowers straight to a
        // numeric-literal Expression node (no parse round-trip needed); a
        // `$`-prefixed dotted-path argument (the new peggy `PathExpr`
        // alternative, planner Gap A) is handed to the same
        // `tryParseExpression` every other author expression goes through,
        // then dep-computed exactly like a binding attribute. Any other
        // argument shape (missing, string, boolean, `$refs.` handle, or an
        // unparsable `$`-path) is ROZ995 — collected-not-thrown, matching
        // this resolver's existing discipline; the chain keeps resolving.
        gridLoc = m.loc;
        const arg = m.args[0];
        if (arg === undefined) {
          diagnostics.push({
            code: RozieErrorCode.KEYNAV_GRID_BAD_COLUMNS,
            severity: 'error',
            message: '.grid requires a columns argument — write .grid(7) or .grid($data.cols).',
            loc: m.loc,
            hint: '.grid(<expr>) — a numeric literal or a $-prefixed reactive expression naming the column count.',
          });
          break;
        }
        if (arg.kind === 'literal' && typeof arg.value === 'number') {
          grid = { columnsExpression: t.numericLiteral(arg.value), columnsDeps: [] };
          break;
        }
        if (arg.kind === 'expr') {
          const parsed = tryParseExpression(arg.raw);
          if (parsed) {
            grid = {
              columnsExpression: parsed,
              columnsDeps: computeExpressionDeps(parsed, bindings),
            };
            break;
          }
        }
        diagnostics.push({
          code: RozieErrorCode.KEYNAV_GRID_BAD_COLUMNS,
          severity: 'error',
          message:
            '.grid argument must be a numeric literal or a reactive expression (e.g. $data.cols) — not a string, boolean, ref handle, or unparsable expression.',
          loc: arg.loc,
          hint: '.grid(<expr>) — a numeric literal or a $-prefixed reactive expression naming the column count.',
        });
        break;
      }
      default: {
        const suggestion = didYouMean(m.name, [...KEYNAV_MODIFIER_NAMES]);
        diagnostics.push({
          code: RozieErrorCode.KEYNAV_UNKNOWN_MODIFIER,
          severity: 'error',
          message: suggestion
            ? `Unknown r-keynav modifier '.${m.name}' — did you mean '.${suggestion}'?`
            : `Unknown r-keynav modifier '.${m.name}' — valid modifiers are .vertical/.horizontal/.both/.loop/.typeahead/.skipdisabled/.grid.`,
          loc: m.loc,
          hint: 'r-keynav modifiers: orientation (.vertical/.horizontal/.both, default .vertical), .loop, .typeahead, .skipdisabled (default on — .skipdisabled(false) to include disabled items), .grid(<columns>) (2D grid focus-model).',
        });
      }
    }
  }

  if (grid !== undefined) {
    // SPEC §3.1 legality matrix — `.grid()` owns both axes (an authored
    // orientation modifier alongside it is a conflict, not a no-op) and
    // replaces wrapping with boundary/@keynav-page events (`.loop` alongside
    // it is incoherent). Both are collected-not-thrown; the chain still
    // resolves to a usable (if flagged) result.
    if (orientationExplicit) {
      diagnostics.push({
        code: RozieErrorCode.KEYNAV_GRID_ORIENTATION_CONFLICT,
        severity: 'error',
        message: `.grid() cannot combine with .${orientation} — grid owns both axes.`,
        loc: orientationLoc ?? gridLoc!,
        hint: 'Remove the orientation modifier — .grid() always navigates both axes.',
      });
    }
    if (loop) {
      diagnostics.push({
        code: RozieErrorCode.KEYNAV_GRID_LOOP_CONFLICT,
        severity: 'error',
        message:
          '.grid() cannot combine with .loop — boundary/@keynav-page events replace wrapping in grid mode.',
        loc: loopLoc ?? gridLoc!,
        hint: 'Remove .loop and handle @keynav-page to advance a data page at the grid boundary instead.',
      });
    }
    // SPEC §5 — grid mode is inert-by-default (disabled cells are focusable
    // but arrows/Home/End land on them); `.skipdisabled` opts back into the
    // 1D skip-walk. 1D lists are untouched — `skipDisabled` still defaults
    // true when `.grid` is absent.
    if (!skipDisabledExplicit) {
      skipDisabled = false;
    }
  }

  return {
    orientation,
    loop,
    typeahead,
    skipDisabled,
    ...(grid !== undefined ? { grid } : {}),
  };
}

/**
 * Lower an element node WITHOUT r-for/r-if wrapping. Handles <slot>,
 * static + binding attrs, template @event bindings, recursive children.
 */
function lowerBareElement(
  el: ASTTemplateElement,
  bindings: BindingsTable,
  depGraph: ReactiveDepGraph,
  registry: ModifierRegistry,
  diagnostics: Diagnostic[],
  templateListeners: Listener[],
  elPath: string,
  outerName: string,
  componentsTable: Map<string, ComponentDecl>,
  declaredNames: readonly string[],
  usedNames: Set<string>,
  // Phase 07.2 D-06 — sticky-downward flag. When true, every <slot> lowered
  // here gets context: 'fill-body'; otherwise context: 'declaration' (default).
  lowerInFillBody: boolean,
  // Phase 11 D-03 — per-component hoist temp-name counter (Pitfall 5).
  matchCounter: MatchTempCounter,
  // Keyed-remount codegen Task 1 — true when this element is the STRIPPED
  // inner element of an r-for wrap (`lowerElement`'s r-for branch): its
  // `:key` (if any) was already consumed as the LOOP key
  // (`TemplateLoopIR.keyExpression`), so the component-remount-key
  // extraction below must NOT fire for it (no double-handling).
  keyConsumedByLoop = false,
): IRTemplateNode {
  // <slot> elements lower to TemplateSlotInvocationIR.
  if (el.tagName === 'slot') {
    let slotName = '';
    let isPortal = false;
    let dynamicNameExpr: t.Expression | undefined;
    const args: TemplateSlotInvocationIR['args'] = [];
    for (const attr of el.attributes) {
      if (attr.kind === 'static' && attr.name === 'name' && attr.value !== null) {
        slotName = attr.value;
      } else if (attr.kind === 'static' && attr.name === 'portal' && attr.value === null) {
        // Portal-slot primitive (Spike 003) — boolean attribute.
        isPortal = true;
      } else if (attr.kind === 'directive' && attr.name === 'portal') {
        // command-palette-portal-overlay phase — `r-portal="expr"` is the
        // ELEMENT-level teleport directive; it is not valid on a <slot>,
        // which uses the orthogonal bare boolean `portal` attribute (handled
        // above) for slot-content-INTO-container portalling. Redirect.
        diagnostics.push({
          code: RozieErrorCode.PORTAL_DIRECTIVE_ON_SLOT,
          severity: 'error',
          message:
            "r-portal is not valid on <slot> — use the boolean `portal` attribute for slot-content portalling (r-portal is a distinct directive for portalling an ordinary element's own rendered subtree).",
          loc: attr.loc,
          hint: 'Use <slot portal /> (no r-, boolean form) to portal slot content into an engine-owned container; r-portal="<expr>" portals an ordinary element out to a container.',
        });
      } else if (attr.kind === 'binding' && attr.name === 'name' && attr.value !== null) {
        // Phase 79 R1 — a bound `:name` is a slot-NAME binding, never a
        // scope arg (mirrors lowerSlots.ts's collectParamsFromSlotElement
        // skip — without it, `:name` would also leak into `args` as a bogus
        // scope prop literally named 'name'). Constant-fold it here too so
        // the INVOCATION side's effective slot name matches the declaration
        // side's SlotDecl.name exactly (AC-3 byte-identity requires both
        // sites to agree, not just the declaration). A non-constant :name is
        // a genuine dynamic/family slot — `slotName` intentionally stays at
        // the '' default sentinel for that case. No diagnostic is pushed on
        // a parse failure — `lowerSlots` already visits this same <slot>
        // element and reports ROZ096 exactly once; duplicating it here would
        // double-report the same source location.
        //
        // Phase 79 Plan 09 — when the expression does NOT constant-fold,
        // stash the parsed expression itself on the invocation node
        // (`dynamicNameExpr`) so Lit's producer-side template emitter can
        // render the SAME runtime expression both as the `rozieSlots`
        // record-lookup key and as the fallback `<slot name="${expr}">`
        // element's own name binding. Mirrors `lowerSlots.ts`'s declaration-
        // side field of the identical name; every other target ignores it.
        const expr = tryParseExpression(attr.value);
        if (expr) {
          const fold = foldConstantSlotName(expr);
          if (fold.folded) {
            slotName = fold.value;
          } else {
            // WR-03 fix (79-REVIEW-FIX) — mirror lowerSlots.ts's
            // declaration-side reset: unconditionally reset slotName to ''
            // when the fold fails, even on the already-erroring ROZ090
            // double-name path (a preceding static `name="..."` attribute
            // may have set `slotName` above). Keeps the invocation node's
            // "dynamic-name slot has name === ''" invariant true in every
            // case, matching the declaration side.
            slotName = '';
            dynamicNameExpr = expr;
          }
        }
      } else if (attr.kind === 'binding' && attr.value !== null) {
        // Portal slots use `:params="['arg']"` as a TYPE DECLARATION (consumed
        // by lowerSlots into SlotDecl.portalParamNames) — strip it here so it
        // doesn't reach the per-target template emitter as a normal scoped
        // binding. Non-portal slots and other bindings are passed through.
        if (attr.name === 'params') continue;
        if (attr.name === 'param-types') continue;
        const expr = tryParseExpression(attr.value);
        if (expr) {
          args.push({
            name: attr.name,
            expression: expr,
            deps: computeExpressionDeps(expr, bindings),
          });
        }
      }
    }
    // Sticky-downward — <slot> fallback children inherit the same flag as
    // their parent. A <slot> inside a fill body stays 'fill-body'; outside
    // it stays 'declaration'.
    const fallback = lowerNodeList(
      el.children,
      bindings,
      depGraph,
      registry,
      diagnostics,
      templateListeners,
      elPath,
      outerName,
      componentsTable,
      declaredNames,
      usedNames,
      lowerInFillBody,
      matchCounter,
    );
    const inv: TemplateSlotInvocationIR = {
      type: 'TemplateSlotInvocation',
      slotName,
      args,
      fallback,
      sourceLoc: el.loc,
      // Phase 07.2 D-06 — the sticky-downward `lowerInFillBody` flag is set
      // when the recursion has crossed any SlotFillerDecl.body boundary; every
      // nested <slot> inherits 'fill-body' until the recursion exits the body
      // (RESEARCH Pitfall 5 — re-projection-in-re-projection nesting).
      context: lowerInFillBody ? 'fill-body' : 'declaration',
    };
    if (isPortal) inv.isPortal = true;
    if (dynamicNameExpr !== undefined) inv.dynamicNameExpr = dynamicNameExpr;
    return inv;
  }

  // ITEM-2 (Phase 46) — resolve component-ness BEFORE the attribute loop so
  // `lowerAttribute` can coerce a bare value-less attr on a component to a
  // `booleanLiteral(true)` binding. The full `annotateTagKind` (which owns the
  // ROZ920..928 diagnostics) still runs after the loop; this is a diagnostic-
  // free probe mirroring its component classification.
  const elementIsComponent = isComponentElement(el.tagName, outerName, componentsTable);

  // Lower attributes + collect template @event listeners.
  const attributes: AttributeBinding[] = [];
  const events: Listener[] = [];
  // Phase 15 R2 — `r-on="<expr>"` listener-spread bindings, parallel to
  // `events`. Populated by the r-on branch in the attribute loop below.
  const listenerSpreads: ListenerSpreadIR[] = [];
  // `r-external` marker — third-party code may mutate this element's
  // contents (engine-wrapper pattern: SortableJS/TipTap/Leaflet/…). The
  // bare directive form (`<div r-external>`, no value) sets this flag;
  // any value is currently ignored. Per-target emitters consult the flag
  // to apply target-specific rebuild strategies that preserve the marked
  // element's identity across `$reconcileAfterDomMutation()` calls.
  let isExternal = false;
  // Phase 71 — `r-keynav`/`r-keynav-item`/`r-keynav-active-class` staging
  // locals. `r-keynav-active-class` may appear before OR after
  // `r-keynav:<focus-model>` in source order (they're independent attrs on
  // the same element), so its expression is staged here and merged onto
  // `keynavRoot` once after the full attribute loop (below) rather than
  // requiring `r-keynav:` to have been seen first.
  let keynavRoot: KeynavRootIR | undefined;
  let keynavItem: KeynavItemIR | undefined;
  let keynavActiveClassExpression: t.Expression | undefined;
  let keynavActiveClassDeps: SignalRef[] | undefined;
  // command-palette-portal-overlay phase — `r-portal="<container-expr>"`
  // staging locals (mirrors the isExternal staging-then-spread pattern).
  let portalToExpression: t.Expression | undefined;
  let portalToDeps: SignalRef[] | undefined;

  for (const attr of el.attributes) {
    if (attr.kind === 'event') {
      const handlerExpr = attr.value !== null ? tryParseExpression(attr.value) : null;
      // ROZ143 (Spike-012 silent-miscompile fix): a non-empty handler that
      // failed to parse as an expression — dominant cause is a statement-body
      // handler (`if (...) { a() } else { b() }`, a loop, a bare block) — is a
      // LOUD compile error, not a silent no-op. Keep the `undefined` fallback
      // below (emit-neutral); this only adds the diagnostic. A valueless
      // handler (`attr.value === null`) is a distinct, pre-existing case and
      // must NOT fire here.
      if (attr.value !== null && handlerExpr === null) {
        diagnostics.push({
          code: RozieErrorCode.EVENT_HANDLER_NOT_EXPRESSION,
          severity: 'error',
          message: `@${attr.name}="${attr.value}" is not a valid expression — statement-body event handlers (if/for/while/block) are not supported.`,
          loc: attr.loc,
          hint: `Extract it into a <script> method and bind @${attr.name}="method()".`,
        });
      }
      const handler = handlerExpr ?? t.identifier('undefined');
      const deps = handlerExpr ? computeExpressionDeps(handlerExpr, bindings) : [];

      const ctx: ModifierContext = {
        source: 'template-event',
        event: attr.name,
        sourceLoc: attr.loc,
      };
      const modifierPipeline = resolveModifierPipeline(attr.chain, ctx, registry, diagnostics);
      const tplListener: Listener = {
        type: 'Listener',
        // Template event handlers bind to the element they're declared on —
        // semantically `$el` for the receiving emitter to resolve.
        target: { kind: 'self', el: '$el' },
        event: attr.name,
        modifierPipeline,
        when: null,
        handler,
        deps,
        source: 'template-event',
        sourceLoc: attr.loc,
      };
      events.push(tplListener);
      templateListeners.push(tplListener);
      continue;
    }

    if (attr.kind === 'directive') {
      // Phase 07.3 TWO-WAY-01 — `r-model:propName="expr"` (consumer-side
      // two-way binding). The parser strips the `r-` prefix and produces
      // `name === 'model:<propName>'`. This branch MUST run BEFORE the
      // bare-`r-model` branch below so the colon form is never silently
      // routed into the form-input sugar path.
      //
      // The lowerer ALWAYS emits `kind: 'twoWayBinding'` when the directive
      // name starts with `model:` — even when the propName is empty
      // (`r-model:=`) or the target is a non-component HTML tag. Validation
      // of those shape errors happens in `validateTwoWayBindings` (ROZ950)
      // so the IR shape stays uniform and the validator owns all error
      // emission (matches the ROZ947 / threadParamTypes pattern).
      //
      // Empty value (no `="…"`) lowers with an `undefined` expression — the
      // validator's ROZ951 LHS rule will reject it (it's not a writable
      // lvalue).
      //
      // ROZ952 — typo'd colon-form directive. The colon-argument shape
      // `r-<base>:<arg>` is only valid on `r-model` (two-way binding); no
      // other Rozie directive takes a colon argument. A `<base>` that is a
      // near-miss of `model` (Levenshtein <= 2) but not exactly `model` is
      // almost certainly a typo — and would otherwise be silently dropped,
      // since no branch below matches it. Emit a did-you-mean and skip.
      const colonIdx = attr.name.indexOf(':');
      // Phase 14 R1 — `r-bind:foo="x"` colon form. The colon-argument shape
      // is a `r-model:propName`-only feature; on `r-bind` it is rejected
      // with ROZ969. The diagnostic is emitted at the PARSE level (in
      // `ast/normalize.ts` `enrichAttr`) so `parse()`-only callers see it
      // — `compile()` aggregates parse + lower diagnostics, so emitting it
      // again HERE would double-report. The colon-form attr arrives with
      // `name === 'bind:foo'`; it does NOT match the bare-`bind` spread
      // branch below, and falls through the directive `else` harmlessly
      // (the attribute is dropped; the parse-level ROZ969 already errored).
      if (colonIdx > 0) {
        const directiveBase = attr.name.slice(0, colonIdx);
        if (
          directiveBase !== 'model' &&
          directiveBase !== 'bind' &&
          didYouMean(directiveBase, ['model']) === 'model'
        ) {
          const directiveArg = attr.name.slice(colonIdx + 1);
          diagnostics.push({
            code: RozieErrorCode.TWO_WAY_DIRECTIVE_TYPO,
            severity: 'error',
            message: `Unknown directive 'r-${attr.name}' — did you mean 'r-model:${directiveArg}'? The colon-argument form is only valid on r-model (consumer-side two-way binding).`,
            loc: attr.loc,
            hint: `Write 'r-model:${directiveArg}="…"' for a two-way binding to the '${directiveArg}' prop.`,
          });
          continue;
        }
      }

      if (attr.name.startsWith('model:')) {
        const propName = attr.name.slice('model:'.length);
        const expr = attr.value !== null ? tryParseExpression(attr.value) : null;
        // Phase 12 — resolve any `.modifier` chain on the consumer-side
        // `r-model:propName` two-way form. A BUILT-IN model modifier here is
        // a hard error (ROZ963 — built-ins are form-input-`r-model`-only per
        // SPEC R5); a custom model modifier on the two-way form is permitted.
        // The resolved list is still carried on the IR regardless.
        const twoWayModifiers = resolveModelModifiers(attr.chain, registry, diagnostics);
        for (const m of twoWayModifiers) {
          if (BUILTIN_MODEL_MODIFIERS.has(m.name)) {
            diagnostics.push({
              code: RozieErrorCode.RMODEL_BUILTIN_ON_TWO_WAY,
              severity: 'error',
              message: `Built-in r-model modifier '.${m.name}' is not allowed on the consumer-side two-way form 'r-model:${propName}' — built-in modifiers apply only to the form-input r-model.`,
              loc: attr.loc,
              hint: 'Use .lazy/.number/.trim on a form-input r-model (e.g. <input r-model.number>), or register a custom model modifier for the two-way form.',
            });
          }
        }
        attributes.push({
          kind: 'twoWayBinding',
          name: propName,
          expression: expr ?? t.identifier('undefined'),
          deps: expr ? computeExpressionDeps(expr, bindings) : [],
          sourceLoc: attr.loc,
          ...(twoWayModifiers.length > 0 ? { modifiers: twoWayModifiers } : {}),
        });
        continue;
      }

      // Phase 14 R2 / D-07 — the bare-spread `r-bind="<expr>"` form. The
      // expression evaluates to an object whose own enumerable keys are each
      // applied as an attribute on the host element (attribute fallthrough).
      // Lowers to a name-less `spreadBinding` AttributeBinding.
      //
      // The push happens HERE, at the attribute's source position in the
      // `el.attributes` iteration — NOT collected separately and appended.
      // Source order is load-bearing for R6's positional last-wins
      // (RESEARCH.md Pitfall 2): a `r-bind` between two static attributes
      // yields `[static, spreadBinding, static]` in that exact order.
      //
      // `tryParseExpression` try/catch-wraps a malformed `r-bind` value into
      // a `null` return (the parser layer already collected ROZ051) — a bad
      // expression becomes a collected diagnostic, never an uncaught throw
      // (D-08 collected-not-thrown; threat T-14-03).
      if (attr.name === 'bind') {
        const expr = attr.value !== null ? tryParseExpression(attr.value) : null;
        attributes.push({
          kind: 'spreadBinding',
          expression: expr ?? t.identifier('undefined'),
          deps: expr ? computeExpressionDeps(expr, bindings) : [],
          sourceLoc: attr.loc,
        });
        continue;
      }

      // Phase 15 R2 / D-15 — the bare-spread `r-on="<expr>"` form. The
      // expression evaluates to an object whose own enumerable keys are each
      // applied as an event listener on the host element (listener
      // fallthrough). Lowers to a `ListenerSpreadIR` on the NEW
      // `listenerSpreads` field (Pitfall 3 — NOT a 6th AttributeBinding kind).
      //
      // Source order across `events` (`@event`) and `listenerSpreads` is the
      // emitter's concern: SPEC R6 locks "all-fire-in-source-order" across the
      // two arrays.
      //
      // Literal-key modifier resolution (D-15 steps 2-3): when `expr` is an
      // ObjectExpression, walk own ObjectProperty keys. A key matching the
      // PLAIN event re produces a `literalKeys` entry with empty
      // modifierPipeline. A key matching the MODIFIER-bearing re splits on the
      // first `.` and routes the suffix through `parseModifierChain` (the same
      // peggy grammar `@event.modifier(args)` uses) then `resolveModifierPipeline`
      // (the same registry-driven resolver `<listeners>` and template events
      // use — D-20 invariant). Dynamic (non-ObjectExpression) expressions leave
      // `literalKeys` undefined entirely; SPEC §Out-of-scope explicitly leaves
      // dynamic-key modifiers undefined for v1.
      if (attr.name === 'on') {
        const expr = attr.value !== null ? tryParseExpression(attr.value) : null;
        const listenerSpread: ListenerSpreadIR = {
          type: 'ListenerSpread',
          expression: expr ?? t.identifier('undefined'),
          deps: expr ? computeExpressionDeps(expr, bindings) : [],
          sourceLoc: attr.loc,
        };
        if (expr !== null && t.isObjectExpression(expr)) {
          const literalKeys: NonNullable<ListenerSpreadIR['literalKeys']> = [];
          // event slug = a single HTML-ish identifier token; modifier-bearing
          // tail = at least one `.<modifier>` segment with optional `(args)`.
          const PLAIN_EVENT_RE = /^[a-zA-Z][a-zA-Z0-9-]*$/;
          const MODIFIER_BEARING_RE =
            /^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z][a-zA-Z0-9-]*(\([^)]*\))?)+$/;
          for (const prop of expr.properties) {
            if (!t.isObjectProperty(prop)) continue;
            const key = prop.key;
            // Accept both Identifier keys (`{ click: fn }` — the natural
            // Vue-author idiom) AND StringLiteral keys (`{ 'click.stop': fn }`
            // — required for modifier-bearing names because `.` is illegal in
            // an identifier). Computed and numeric keys skip the literal path
            // and fall onto the dynamic runtime-helper route at emit time.
            let keyText: string;
            if (t.isStringLiteral(key)) {
              keyText = key.value;
            } else if (t.isIdentifier(key) && !prop.computed) {
              keyText = key.name;
            } else {
              continue;
            }
            const valueNode = prop.value;
            if (!t.isExpression(valueNode)) continue;
            if (PLAIN_EVENT_RE.test(keyText)) {
              literalKeys.push({
                eventName: keyText,
                modifierPipeline: [],
                valueExpr: valueNode,
              });
              continue;
            }
            if (MODIFIER_BEARING_RE.test(keyText)) {
              const dotIdx = keyText.indexOf('.');
              const eventName = keyText.slice(0, dotIdx);
              const modifierChainText = keyText.slice(dotIdx);
              // baseOffset is best-effort — the modifier chain text lives
              // INSIDE the key string literal which itself sits inside the
              // r-on attribute value; we anchor to the start of the attribute
              // loc as a conservative source span (diagnostics from the
              // modifier grammar still localise; downstream consumers do not
              // depend on per-character key offsets).
              const { chain } = parseModifierChain(modifierChainText, attr.loc.start);
              const ctx: ModifierContext = {
                source: 'template-event',
                event: eventName,
                sourceLoc: attr.loc,
              };
              const modifierPipeline = chain
                ? resolveModifierPipeline(chain, ctx, registry, diagnostics)
                : [];
              literalKeys.push({
                eventName,
                modifierPipeline,
                valueExpr: valueNode,
              });
            }
            // Keys matching neither shape are SILENTLY SKIPPED per SPEC R1
            // acceptance (only valid-key behavior is specified).
          }
          if (literalKeys.length > 0) {
            listenerSpread.literalKeys = literalKeys;
          }
        }
        listenerSpreads.push(listenerSpread);
        continue;
      }

      // Phase 71 — `r-keynav:<focus-model>[.<modifier>…]="<active-index>"`
      // (the nav root). Handles BOTH the well-formed colon-arg form
      // (`attr.name === 'keynav:tabindex'`, produced by the parser-level
      // Landmine-1 allowlist widening above) AND the malformed bare
      // `r-keynav`/`r-keynav.<mods>` form (`attr.name === 'keynav'` — no
      // colon-arg was ever split off it, since `directiveBase` only equals
      // `'keynav'` exactly when a colon IS present). Both still build a
      // `keynavRoot` marker (with `focusModel: ''` for the malformed case) so
      // `resolveKeynavGroups` (71-02 Task 2) — which validates focusModel
      // against the fixed enum and emits KEYNAV_BAD_FOCUS_MODEL/ROZ985 — has
      // a node to see at all; if this branch instead silently dropped the
      // malformed form, no diagnostic could ever fire for it (Task 2 only
      // walks elements that already carry `keynavRoot`).
      if (attr.name === 'keynav' || attr.name.startsWith('keynav:')) {
        const focusModelArg = attr.name.startsWith('keynav:')
          ? attr.name.slice('keynav:'.length)
          : '';
        const expr = attr.value !== null ? tryParseExpression(attr.value) : null;
        const modifiers = resolveKeynavModifiers(attr.chain, diagnostics, bindings);
        keynavRoot = {
          // Cast: `focusModel` is carried UNVALIDATED here by design (see
          // `KeynavRootIR` doc comment) — `resolveKeynavGroups` validates it.
          focusModel: focusModelArg as KeynavRootIR['focusModel'],
          orientation: modifiers.orientation,
          loop: modifiers.loop,
          typeahead: modifiers.typeahead,
          skipDisabled: modifiers.skipDisabled,
          activeExpression: expr ?? t.identifier('undefined'),
          activeDeps: expr ? computeExpressionDeps(expr, bindings) : [],
          sourceLoc: attr.loc,
          // Phase 77 — `.grid(<expr>)` (SPEC.md §3). Additive: only spread
          // when resolved, so a root without `.grid` produces the exact same
          // shape as pre-Phase-77 (no `grid: undefined` key materialized).
          ...(modifiers.grid !== undefined ? { grid: modifiers.grid } : {}),
        };
        continue;
      }

      // Phase 71 — `r-keynav-item="{ label?, disabled?, index? }"` (each
      // item, SPEC §5; `index` added Phase 77 §10.5 amendment 3, planner Gap
      // B). Object keys are optional; a non-`ObjectExpression` or unparsable
      // value still lowers to a `keynavItem` marker with all fields
      // undefined — the element remains a tagged item, it simply carries no
      // typeahead label / skip-disabled hint / explicit index. Mirrors the
      // r-on ObjectExpression own-property walk above.
      //
      // `index` is threaded exactly like `label`/`disabled` — same parse +
      // deps treatment, same in-loop scope. Absent `index`, an item's index
      // still comes from its NEAREST enclosing `r-for` context (unchanged);
      // `index` exists for the multiply-nested-loop case (e.g. the
      // date-picker day grid's panels → weeks → days) where the nearest
      // loop's index is the WRONG index and an explicit flat one is needed.
      if (attr.name === 'keynav-item') {
        const expr = attr.value !== null ? tryParseExpression(attr.value) : null;
        let labelExpression: t.Expression | undefined;
        let labelDeps: SignalRef[] | undefined;
        let disabledExpression: t.Expression | undefined;
        let disabledDeps: SignalRef[] | undefined;
        let indexExpression: t.Expression | undefined;
        let indexDeps: SignalRef[] | undefined;
        if (expr !== null && t.isObjectExpression(expr)) {
          for (const prop of expr.properties) {
            if (!t.isObjectProperty(prop)) continue;
            const key = prop.key;
            let keyName: string | null = null;
            if (t.isIdentifier(key) && !prop.computed) {
              keyName = key.name;
            } else if (t.isStringLiteral(key)) {
              keyName = key.value;
            }
            if (keyName === null || !t.isExpression(prop.value)) continue;
            if (keyName === 'label') {
              labelExpression = prop.value;
              labelDeps = computeExpressionDeps(prop.value, bindings);
            } else if (keyName === 'disabled') {
              disabledExpression = prop.value;
              disabledDeps = computeExpressionDeps(prop.value, bindings);
            } else if (keyName === 'index') {
              indexExpression = prop.value;
              indexDeps = computeExpressionDeps(prop.value, bindings);
            }
          }
        }
        keynavItem = {
          ...(labelExpression !== undefined ? { labelExpression, labelDeps: labelDeps ?? [] } : {}),
          ...(disabledExpression !== undefined
            ? { disabledExpression, disabledDeps: disabledDeps ?? [] }
            : {}),
          ...(indexExpression !== undefined ? { indexExpression, indexDeps: indexDeps ?? [] } : {}),
          sourceLoc: attr.loc,
        };
        continue;
      }

      // Phase 71 — `r-keynav-active-class="<class spec>"` (optional, on the
      // root, SPEC §9). Staged into a local and merged onto `keynavRoot`
      // after the attribute loop (see below) — it may appear before OR after
      // `r-keynav:<focus-model>` in source order on the same element.
      if (attr.name === 'keynav-active-class') {
        const expr = attr.value !== null ? tryParseExpression(attr.value) : null;
        if (expr !== null) {
          keynavActiveClassExpression = expr;
          keynavActiveClassDeps = computeExpressionDeps(expr, bindings);
        }
        continue;
      }

      // Phase 12 — generic guard (ROZ962). The parser splits a `.modifier`
      // chain off `r-model` ONLY; for every other directive the dot stays
      // inside `attr.name` (`r-show.foo` → name `show.foo`). A `.` in a
      // non-`model` directive name means the author wrote a modifier on a
      // directive that takes none — today that attribute is silently
      // dropped. Emit a hard error instead, closing the whole silent-drop
      // class, then `continue` (drop the attribute, but loudly).
      const dotInName = attr.name.indexOf('.');
      if (dotInName >= 0 && attr.name.slice(0, dotInName) !== 'model') {
        const directiveBase = attr.name.slice(0, dotInName);
        diagnostics.push({
          code: RozieErrorCode.DIRECTIVE_TAKES_NO_MODIFIERS,
          severity: 'error',
          message: `r-${directiveBase} takes no modifiers — '.${attr.name.slice(dotInName + 1)}' is not valid on r-${directiveBase}.`,
          loc: attr.loc,
          hint: 'Only r-model accepts a .modifier chain (.lazy/.number/.trim or a custom model modifier).',
        });
        continue;
      }

      // `r-external` — boolean marker for engine-wrapper hosting. Stripped
      // here (not added to `attributes`) and flagged on the IR element so
      // per-target emitters can apply rebuild strategies that preserve the
      // marked element's DOM identity across `$reconcileAfterDomMutation()`.
      // Only the bare-attribute form sets the flag; any value is currently
      // ignored (forward-compatible: a future `r-external="false"` could
      // re-set it via a conditional expression).
      if (attr.name === 'external') {
        isExternal = true;
        continue;
      }

      // command-palette-portal-overlay phase — `r-portal="<container-expr>"`.
      // ELEMENT-level teleport directive, parallel to (never interacting
      // with) the `<slot portal>` slot-content primitive above. Parsed +
      // deps-computed here so the container expression participates in
      // reactivity; the FALSY-container in-place fallback is a per-target
      // EMIT-time decision (see TemplateElementIR.portalTo doc comment) —
      // this lowerer never drops the field for a falsy literal.
      if (attr.name === 'portal') {
        if (attr.value === null || attr.value.trim() === '') {
          diagnostics.push({
            code: RozieErrorCode.PORTAL_DIRECTIVE_EMPTY_VALUE,
            severity: 'error',
            message:
              'r-portal requires a container expression (e.g. r-portal="$props.appendTo") — an empty value is not a valid portal target.',
            loc: attr.loc,
            hint: 'Provide an expression that evaluates to an Element (or a falsy value / null to render in place).',
          });
          continue;
        }
        if (elementIsComponent) {
          diagnostics.push({
            code: RozieErrorCode.PORTAL_DIRECTIVE_ON_COMPONENT,
            severity: 'error',
            message:
              'r-portal is not supported on a <components>-registered child component element (v1 limitation) — only plain/host elements can be portalled.',
            loc: attr.loc,
            hint: 'Wrap the component in a plain host element and put r-portal on that wrapper instead.',
          });
          continue;
        }
        const expr = tryParseExpression(attr.value);
        if (expr) {
          portalToExpression = expr;
          portalToDeps = computeExpressionDeps(expr, bindings);
        }
        continue;
      }

      // r-model / r-show / r-html / r-text are preserved as binding
      // attributes (named with the `r-` prefix) for downstream emitters to
      // expand into target-specific output. r-if/r-else/r-else-if/r-for
      // are handled structurally at the parent walker (they wrap the
      // element in a TemplateConditional / TemplateLoop).
      if (
        (attr.name === 'model' ||
          attr.name === 'show' ||
          attr.name === 'html' ||
          attr.name === 'text') &&
        attr.value !== null
      ) {
        const expr = tryParseExpression(attr.value);
        // Phase 12 — resolve the r-model `.modifier` chain inline (ROZ960/
        // ROZ961 collected-not-thrown). `attr.chain` is populated by
        // buildRozieAST for r-model directive attrs; it is empty for a bare
        // r-model and for r-show/r-html/r-text (they never carry a chain —
        // a dot on them was already caught by the ROZ962 guard above).
        const modifiers =
          attr.name === 'model' ? resolveModelModifiers(attr.chain, registry, diagnostics) : [];
        attributes.push({
          kind: 'binding',
          name: `r-${attr.name}`,
          expression: expr ?? t.identifier('undefined'),
          deps: expr ? computeExpressionDeps(expr, bindings) : [],
          sourceLoc: attr.loc,
          ...(modifiers.length > 0 ? { modifiers } : {}),
        });
      }
      // r-if / r-else / r-else-if / r-for handled at the parent walker.
      continue;
    }

    // static or binding
    const ab = lowerAttribute(attr, bindings, elementIsComponent);
    if (ab) attributes.push(ab);
  }

  // Phase 71 — merge a co-located `r-keynav-active-class` onto `keynavRoot`
  // now that the full attribute loop has run (source order between it and
  // `r-keynav:<focus-model>` doesn't matter — see the staging-local comment
  // above). No-op when either half is absent.
  if (keynavRoot !== undefined && keynavActiveClassExpression !== undefined) {
    keynavRoot = {
      ...keynavRoot,
      activeClassExpression: keynavActiveClassExpression,
      activeClassDeps: keynavActiveClassDeps ?? [],
    };
  }

  // Phase 06.2 P1 Task 3/4 — annotate tagKind + emit ROZ920..928 sub-codes
  // per D-114 precedence (outer-name first, then components table, then
  // HTML/custom-element fallback).
  //
  // Phase 07.2 D-06 — tagKind detection moves BEFORE the children-recursion so
  // the lowerInFillBody flag flips to true for every <slot> nested inside a
  // component-tag's fill bodies (Pitfall 5).
  const annotation = annotateTagKind(
    el.tagName,
    outerName,
    componentsTable,
    declaredNames,
    diagnostics,
    el.loc,
  );
  if (annotation.used !== null) {
    usedNames.add(annotation.used);
  }

  // Keyed-remount codegen Task 1 — a `key` binding on a COMPOSED CHILD
  // (`tagKind === 'component' | 'self'`) that was NOT already consumed as the
  // enclosing r-for's LOOP key is a component remount key: COPY its
  // expression to `remountKeyExpression`. Fix (post-ship Critical review) —
  // the raw `key` binding is intentionally left in `.attributes` untouched:
  // the Vue emitter has no `key`-drop filter for bare (non-r-for) component
  // tags and relies on the raw `:key` binding surviving to `.attributes` to
  // emit a real vnode-key remount (`<MyComp :key="foo">`) — stripping it here
  // silently deleted that working Vue idiom with no Vue task to re-add it.
  // This makes the marker truly additive: every per-target emitter task that
  // takes over remounting for its OWN target is responsible for dropping the
  // raw `key` binding at its OWN emitter seam, not here in shared lowering.
  // Plain DOM elements (`tagKind === 'html'`) and any element whose `:key`
  // the r-for path already consumed (`keyConsumedByLoop`) are left untouched
  // as before.
  let remountKeyExpression: t.Expression | undefined;
  if (!keyConsumedByLoop && (annotation.tagKind === 'component' || annotation.tagKind === 'self')) {
    const keyAttr = attributes.find((a) => a.kind === 'binding' && a.name === 'key') as
      | Extract<AttributeBinding, { kind: 'binding' }>
      | undefined;
    if (keyAttr) {
      remountKeyExpression = keyAttr.expression;
    }
  }

  // Component-tag children form fill bodies (per D-03: any non-<template>
  // child becomes default-shorthand fill content; <template #name> children
  // are explicit fills). Every <slot> inside any of these bodies must lower
  // with context: 'fill-body' (re-projection semantics, D-06).
  const childIsFillBody = annotation.tagKind === 'component' || annotation.tagKind === 'self';
  const childFillBodyFlag = childIsFillBody ? true : lowerInFillBody;

  const children = lowerNodeList(
    el.children,
    bindings,
    depGraph,
    registry,
    diagnostics,
    templateListeners,
    elPath,
    outerName,
    componentsTable,
    declaredNames,
    usedNames,
    childFillBodyFlag,
    matchCounter,
  );

  // Phase 07.2 R3 — when this element is a component-tag, extract slot fillers
  // from its children. ROZ940 / ROZ942 / ROZ946 emit here via the lowerSlotFillers
  // diagnostic accumulator.
  let slotFillers: SlotFillerDecl[] | undefined;
  if (childIsFillBody) {
    const extracted = extractSlotFillers(el.children, children, diagnostics);
    if (extracted.length > 0) slotFillers = extracted;
  }

  const result: TemplateElementIR = {
    type: 'TemplateElement',
    tagName: el.tagName,
    attributes,
    events,
    // Phase 15 R2 — `r-on="<expr>"` lowering populates the array via the
    // r-on branch in the attribute loop above. Stays empty when the element
    // has no `r-on` attribute. `synthesizeListenersFallthrough` may append a
    // bare `$listeners` spread later (only on the single root, gated on
    // `inheritListeners !== false`).
    listenerSpreads,
    children,
    sourceLoc: el.loc,
    tagKind: annotation.tagKind,
    // exactOptionalPropertyTypes: spread componentRef + slotFillers only when defined.
    ...(annotation.componentRef !== undefined ? { componentRef: annotation.componentRef } : {}),
    ...(slotFillers !== undefined ? { slotFillers } : {}),
    // `r-external` engine-wrapper marker. Spread only when set so non-marked
    // elements stay byte-identical to the pre-change IR (and dist-parity
    // strict-bytes assertions don't drift).
    ...(isExternal ? { isExternal: true } : {}),
    // Keyed-remount codegen Task 1 — component remount-key marker. Spread
    // only when set so elements without a component-level `:key` stay
    // byte-identical to the pre-change IR (no rebless for the front-end).
    ...(remountKeyExpression !== undefined ? { remountKeyExpression } : {}),
    // Phase 71 — `r-keynav`/`r-keynav-item` markers. Spread only when set so
    // non-marked elements (i.e. all existing corpus `.rozie` — SPEC §11)
    // stay byte-identical to the pre-phase IR.
    ...(keynavRoot !== undefined ? { keynavRoot } : {}),
    ...(keynavItem !== undefined ? { keynavItem } : {}),
    // command-palette-portal-overlay phase — `r-portal` marker. Spread only
    // when set so non-marked elements stay byte-identical to the pre-phase
    // IR (no rebless for the front-end; existing corpus is untouched).
    ...(portalToExpression !== undefined
      ? { portalTo: { expression: portalToExpression, deps: portalToDeps ?? [] } }
      : {}),
  };
  return result;
}

/**
 * Walk a sibling list. Groups consecutive r-if / r-else-if / r-else into a
 * single TemplateConditionalIR; groups an r-match host plus its r-case /
 * r-default children into a single TemplateMatchIR (Phase 11).
 */
function lowerNodeList(
  nodes: readonly ASTTemplateNode[],
  bindings: BindingsTable,
  depGraph: ReactiveDepGraph,
  registry: ModifierRegistry,
  diagnostics: Diagnostic[],
  templateListeners: Listener[],
  pathPrefix: string,
  outerName: string,
  componentsTable: Map<string, ComponentDecl>,
  declaredNames: readonly string[],
  usedNames: Set<string>,
  // Phase 07.2 D-06 — sticky-downward fill-body flag inherited from caller.
  lowerInFillBody: boolean,
  // Phase 11 D-03 — per-component hoist temp-name counter (Pitfall 5).
  matchCounter: MatchTempCounter,
): IRTemplateNode[] {
  const out: IRTemplateNode[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;

    if (node.type === 'TemplateText') {
      const t1: TemplateStaticTextIR = {
        type: 'TemplateStaticText',
        text: node.text,
        sourceLoc: node.loc,
        ...(node.preserveWhitespace ? { preserveWhitespace: true as const } : {}),
        ...(node.preLeadingNewline ? { preLeadingNewline: true as const } : {}),
        ...(node.formatting ? { formatting: true as const } : {}),
        ...(node.rawText ? { rawText: true as const } : {}),
      };
      out.push(t1);
      continue;
    }

    if (node.type === 'TemplateInterpolation') {
      // REQ-V13 (Phase 85 Plan 03) — parser error-recovery nodes are
      // additive-only, produced for a half-typed `{{` so the language
      // server can offer completion at that caret. They must NEVER reach
      // codegen: skipping here is what keeps emitted output byte-identical
      // to the pre-recovery compiler for every `.rozie` file (T-85-09). The
      // file is already an error file (the malformed-mustache diagnostic
      // still fired, unchanged, in parseTemplate.ts) whose output never
      // ships — this skip is what makes that true at the IR layer too.
      if (node.recovered) continue;

      const expr = tryParseExpression(node.rawExpr);
      const interp: TemplateInterpolationIR = {
        type: 'TemplateInterpolation',
        expression: expr ?? t.identifier('undefined'),
        deps: expr ? computeExpressionDeps(expr, bindings) : [],
        sourceLoc: node.loc,
        // Phase 26 (D-06/D-07) — default wrap-when-unsure; the
        // annotateDisplayWrap pass in lowerToIR refines this to `false` for
        // provably-primitive expressions (and forces all-false when
        // safeInterpolation is off).
        wrapForDisplay: true,
      };
      out.push(interp);
      continue;
    }

    // TemplateElement

    // Phase 11 — r-match grouping. An element carrying `r-match` is the group
    // HEAD; its `r-case` / `r-default` rungs are CHILDREN of the host (not
    // siblings, unlike the r-if ladder). The whole construct collapses into a
    // single folded TemplateMatchIR. All seven ROZ953-959 diagnostics are
    // detected inline here (D-05) and pushed — never thrown.
    const matchDir = getMatchDirective(node);
    if (matchDir && matchDir.kind === 'match') {
      // Parse the discriminant. An empty/whitespace-only/unparseable r-match
      // value is ROZ953 — push and skip the node entirely.
      const discriminantText = matchDir.expr;
      const discriminant =
        discriminantText && discriminantText.trim() !== ''
          ? tryParseExpression(discriminantText)
          : null;
      if (discriminant === null) {
        diagnostics.push({
          code: RozieErrorCode.MATCH_EMPTY_DISCRIMINANT,
          severity: 'error',
          message: `r-match requires a discriminant expression.`,
          loc: matchDir.attr.loc,
          hint: `Write r-match="<expression>" — e.g. r-match="status". Use r-match="true" for a predicate chain.`,
        });
        continue;
      }

      // D-03 hoist classification. A bare Identifier / MemberExpression is
      // cheap — inline it into every rung. A CallExpression (or anything else
      // non-trivial) is hoisted so it evaluates exactly once; allocate a
      // per-component-unique temp name from the threaded counter.
      const isInline = t.isIdentifier(discriminant) || t.isMemberExpression(discriminant);
      const discriminantMode: 'inline' | 'hoist' = isInline ? 'inline' : 'hoist';
      const tempName = isInline ? undefined : `__rozieMatch_${matchCounter.next++}`;
      // The expression substituted into each folded branch test.
      const discriminantExpr: t.Expression =
        tempName !== undefined ? t.identifier(tempName) : discriminant;

      const branches: TemplateMatchIR['branches'] = [];
      // ROZ959 — track seen literal r-case values by a type-tagged key
      // (NOT used as a bare object key — prototype-pollution guard, T-11-03).
      const seenLiterals = new Set<string>();
      let defaultSeen = false;

      for (let k = 0; k < node.children.length; k++) {
        const child = node.children[k]!;
        // Pure-whitespace text between rungs is skipped silently.
        if (child.type === 'TemplateText') {
          if (child.text.trim() === '') continue;
          // Non-whitespace bare text is a stray child.
          diagnostics.push({
            code: RozieErrorCode.MATCH_STRAY_CHILD,
            severity: 'error',
            message: `An r-match host may only contain r-case / r-default elements.`,
            loc: child.loc,
            hint: `Wrap stray content in <template r-case="…"> or <template r-default>.`,
          });
          continue;
        }
        if (child.type !== 'TemplateElement') {
          diagnostics.push({
            code: RozieErrorCode.MATCH_STRAY_CHILD,
            severity: 'error',
            message: `An r-match host may only contain r-case / r-default elements.`,
            loc: child.loc,
            hint: `Wrap stray content in <template r-case="…"> or <template r-default>.`,
          });
          continue;
        }

        const childDir = getMatchDirective(child);
        if (!childDir || childDir.kind === 'match') {
          // A child element with neither r-case nor r-default (or a nested
          // r-match host, which is not a valid direct rung) is stray.
          diagnostics.push({
            code: RozieErrorCode.MATCH_STRAY_CHILD,
            severity: 'error',
            message: `Direct children of an r-match host must carry r-case or r-default.`,
            loc: child.loc,
            hint: `Add r-case="<value>" or r-default to <${child.tagName}>, or move it out of the r-match block.`,
          });
          continue;
        }

        // An r-case rung that follows an r-default is misordered (ROZ957).
        // WR-01 — restrict to `kind === 'case'`: a SECOND r-default that
        // follows the first is a duplicate, not "not last", and must emit
        // only ROZ958 below — never ROZ957+ROZ958 for one mistake.
        if (defaultSeen && childDir.kind === 'case') {
          diagnostics.push({
            code: RozieErrorCode.MATCH_DEFAULT_NOT_LAST,
            severity: 'error',
            message: `r-default must be the last branch of an r-match block.`,
            loc: childDir.attr.loc,
            hint: `Move r-default after every r-case branch.`,
          });
        }

        if (childDir.kind === 'default') {
          if (defaultSeen) {
            // WR-04 — a SECOND r-default: emit ONLY the diagnostic and do
            // NOT push it into `branches[]`. A `branches[]` with two trailing
            // `test: null` entries is structurally invalid for every
            // per-target `emitConditional` (React/Solid overwrite the chain,
            // Vue/Svelte emit a doubled `v-else`/`{:else}`). Pruning the extra
            // rung keeps the IR shape stable regardless of source malformation.
            diagnostics.push({
              code: RozieErrorCode.MATCH_MULTIPLE_DEFAULT,
              severity: 'error',
              message: `An r-match block may declare at most one r-default branch.`,
              loc: childDir.attr.loc,
              hint: `Remove the extra r-default — only the first catch-all branch is reachable.`,
            });
            continue;
          }
          defaultSeen = true;
          // Phase 11 R8 / CR-01 — a `<template r-default>` host is
          // non-rendering: emit its CHILDREN directly (flattened, multi-node
          // body) rather than a literal `TemplateElement{tagName:'template'}`,
          // which 5/6 targets would render as an inert HTML `<template>`. A
          // real-element host (e.g. `<p r-default>`) keeps `[lowerElement]`.
          // Mirrors the `r-match` host-unwrap below.
          branches.push({
            test: null,
            deps: [],
            body:
              child.tagName === 'template'
                ? lowerNodeList(
                    child.children,
                    bindings,
                    depGraph,
                    registry,
                    diagnostics,
                    templateListeners,
                    pathPrefix,
                    outerName,
                    componentsTable,
                    declaredNames,
                    usedNames,
                    lowerInFillBody,
                    matchCounter,
                  )
                : [
                    lowerElement(
                      child,
                      bindings,
                      depGraph,
                      registry,
                      diagnostics,
                      templateListeners,
                      pathPrefix,
                      k,
                      outerName,
                      componentsTable,
                      declaredNames,
                      usedNames,
                      lowerInFillBody,
                      matchCounter,
                    ),
                  ],
            sourceLoc: child.loc,
          });
          continue;
        }

        // childDir.kind === 'case'.
        // r-case + r-for on the same element is forbidden (ROZ956).
        if (getRForDirective(child) !== null) {
          diagnostics.push({
            code: RozieErrorCode.MATCH_CASE_WITH_FOR,
            severity: 'error',
            message: `r-case and r-for cannot appear on the same element.`,
            loc: childDir.attr.loc,
            hint: `Wrap the r-for element in a <template r-case="…"> rung instead.`,
          });
        }

        // A valueless r-case is ROZ955 — still lower the rung with a
        // null-literal placeholder test so the IR shape stays stable.
        const caseText = childDir.expr;
        const caseValue = caseText && caseText.trim() !== '' ? tryParseExpression(caseText) : null;
        if (caseValue === null) {
          diagnostics.push({
            code: RozieErrorCode.MATCH_CASE_NO_VALUE,
            severity: 'error',
            message: `r-case requires a value.`,
            loc: childDir.attr.loc,
            hint: `Write r-case="<value>", or use r-default for the catch-all branch.`,
          });
        } else {
          // ROZ959 — duplicate literal r-case value (first occurrence wins).
          const literal = caseLiteralValue(caseValue);
          if (literal !== undefined) {
            if (seenLiterals.has(literal)) {
              diagnostics.push({
                code: RozieErrorCode.MATCH_DUPLICATE_CASE,
                severity: 'warning',
                message: `Duplicate r-case value — this branch is unreachable; the first occurrence wins.`,
                loc: childDir.attr.loc,
                hint: `Remove the duplicate r-case, or change its value.`,
              });
            } else {
              seenLiterals.add(literal);
            }
          }
        }

        const folded =
          caseValue !== null
            ? foldCaseTest(caseValue, discriminantExpr, discriminant)
            : t.nullLiteral();
        // Phase 11 R8 / CR-01 — a `<template r-case>` host is non-rendering:
        // emit its CHILDREN directly (flattened, multi-node body) rather than
        // a literal `TemplateElement{tagName:'template'}`, which 5/6 targets
        // would render as an inert HTML `<template>`. A real-element host
        // (e.g. `<p r-case>`) keeps `[lowerElement]`. Mirrors the `r-match`
        // host-unwrap below.
        branches.push({
          test: folded,
          deps: computeExpressionDeps(folded, bindings),
          body:
            child.tagName === 'template'
              ? lowerNodeList(
                  child.children,
                  bindings,
                  depGraph,
                  registry,
                  diagnostics,
                  templateListeners,
                  pathPrefix,
                  outerName,
                  componentsTable,
                  declaredNames,
                  usedNames,
                  lowerInFillBody,
                  matchCounter,
                )
              : [
                  lowerElement(
                    child,
                    bindings,
                    depGraph,
                    registry,
                    diagnostics,
                    templateListeners,
                    pathPrefix,
                    k,
                    outerName,
                    componentsTable,
                    declaredNames,
                    usedNames,
                    lowerInFillBody,
                    matchCounter,
                  ),
                ],
          sourceLoc: child.loc,
        });
      }

      // A real-element host (`<div r-match>`) keeps its <div> wrapper; a
      // `<template r-match>` host is non-rendering (hostElement undefined).
      let hostElement: TemplateElementIR | undefined;
      if (node.tagName !== 'template') {
        // Lower the host element WITHOUT its r-case/r-default children — the
        // children are the branches. Strip the r-match directive so the
        // wrapper element itself carries no leftover match attribute.
        const hostShell: ASTTemplateElement = {
          ...node,
          attributes: node.attributes.filter(
            (a) => !(a.kind === 'directive' && a.name === 'match'),
          ),
          children: [],
        };
        const loweredHost = lowerElement(
          hostShell,
          bindings,
          depGraph,
          registry,
          diagnostics,
          templateListeners,
          pathPrefix,
          i,
          outerName,
          componentsTable,
          declaredNames,
          usedNames,
          lowerInFillBody,
          matchCounter,
        );
        if (loweredHost.type === 'TemplateElement') {
          hostElement = loweredHost;
        }
      }

      const matchNode: TemplateMatchIR = {
        type: 'TemplateMatch',
        discriminant,
        discriminantMode,
        ...(tempName !== undefined ? { tempName } : {}),
        branches,
        ...(hostElement !== undefined ? { hostElement } : {}),
        sourceLoc: node.loc,
      };
      out.push(matchNode);
      continue;
    }

    const cond = getConditionalDirective(node);
    if (cond && cond.kind === 'if') {
      // Start a conditional group; consume siblings while they're else-if/else.
      const branches: TemplateConditionalIR['branches'] = [];
      const ifExpr = cond.expr ? tryParseExpression(cond.expr) : null;
      const ifDeps = ifExpr ? computeExpressionDeps(ifExpr, bindings) : [];
      // A `<template r-if>` (or r-else-if / r-else) whose only attribute is that directive is a
      // non-rendering group, as on Vue: its children are the branch body. Lowered as an element
      // it became a literal, inert <template> on the five non-Vue targets, so its content never
      // showed. Mirrors the `<template r-for>` and `<template r-case>` host unwraps.
      const branchBody = (el: ASTTemplateElement, idx: number): IRTemplateNode[] => {
        if (el.tagName === 'template' && el.attributes.length === 1) {
          const lifted = lowerNodeList(
            el.children,
            bindings,
            depGraph,
            registry,
            diagnostics,
            templateListeners,
            pathPrefix,
            outerName,
            componentsTable,
            declaredNames,
            usedNames,
            lowerInFillBody,
            matchCounter,
          );
          if (lifted.length > 0) return lifted;
        }
        return [
          lowerElement(
            el,
            bindings,
            depGraph,
            registry,
            diagnostics,
            templateListeners,
            pathPrefix,
            idx,
            outerName,
            componentsTable,
            declaredNames,
            usedNames,
            lowerInFillBody,
            matchCounter,
          ),
        ];
      };
      const ifBody = branchBody(node, i);
      branches.push({
        test: ifExpr,
        deps: ifDeps,
        body: ifBody,
        sourceLoc: node.loc,
      });

      // Look ahead for else-if / else siblings (skipping pure-whitespace
      // TemplateText separators).
      let j = i + 1;
      // The last node this conditional consumed. Whitespace between two branches belongs to the
      // chain (Vue drops it too); whitespace AFTER the last branch does not, and is lowered as the
      // next sibling (final fix wave B3: `<b r-if>Total</b>⏎{{ n }}` rendered "Total3").
      let lastConsumed = i;
      while (j < nodes.length) {
        const sib = nodes[j]!;
        if (sib.type === 'TemplateText' && sib.text.trim() === '') {
          j += 1;
          continue;
        }
        if (sib.type !== 'TemplateElement') break;
        const sibCond = getConditionalDirective(sib);
        if (!sibCond || sibCond.kind === 'if') break;
        const expr = sibCond.expr ? tryParseExpression(sibCond.expr) : null;
        branches.push({
          test: expr,
          deps: expr ? computeExpressionDeps(expr, bindings) : [],
          body: branchBody(sib, j),
          sourceLoc: sib.loc,
        });
        lastConsumed = j;
        j += 1;
      }

      out.push({
        type: 'TemplateConditional',
        branches,
        sourceLoc: node.loc,
      });
      i = lastConsumed; // continue after the last consumed branch
      continue;
    }

    // Plain element (no conditional)
    out.push(
      lowerElement(
        node,
        bindings,
        depGraph,
        registry,
        diagnostics,
        templateListeners,
        pathPrefix,
        i,
        outerName,
        componentsTable,
        declaredNames,
        usedNames,
        lowerInFillBody,
        matchCounter,
      ),
    );
  }

  return out;
}

/**
 * WR-01 — resolve the real wrapper element of a sole-structural-root
 * `r-match`, or `null` when there is none.
 *
 * `<div r-match>` lowers to a `TemplateMatch` carrying the wrapper in
 * `hostElement` (types.ts:1334); `<template r-match>` is non-rendering and
 * carries no host. The host renders UNCONDITIONALLY — only the content nested
 * inside it varies per branch — so it is a valid destination for the
 * synthesized fallthrough spread, and the shape must NOT be reported
 * element-less by ROZ098/ROZ099.
 *
 * PREDICATE AGREEMENT (T-82-06): this deliberately mirrors
 * `resolveSingleStructuralRoot` in the two validators — the match must be the
 * template itself, or a fragment's ONLY non-text child. That is exactly the
 * shape for which `countRootElements` returns 1 (a root `TemplateMatch` falls
 * into its `otherCount` bucket), so the synthesizer and the multi-root check
 * cannot disagree. It is deliberately NOT slot-tolerant the way the
 * element path is (D-01): `<div r-match>` + `<slot/>` counts 2 and keeps
 * erroring ROZ970/ROZ973 with no spread, unchanged from before WR-01.
 */
function resolveMatchHostRoot(template: IRTemplateNode | null): TemplateElementIR | null {
  if (template === null) return null;
  if (template.type === 'TemplateMatch') return template.hostElement ?? null;
  if (template.type !== 'TemplateFragment') return null;
  let only: IRTemplateNode | null = null;
  for (const child of template.children) {
    if (child.type === 'TemplateStaticText') continue; // cosmetic whitespace
    if (only !== null) return null; // more than one structural child
    only = child;
  }
  if (only === null || only.type !== 'TemplateMatch') return null;
  return only.hostElement ?? null;
}

/**
 * Typed public surface phase 3 — the element `synthesizeAttrsFallthrough` lands
 * the `$attrs` spread on, or `null` exactly when synthesis is skipped
 * (inherit-attrs off, no template, multi-root, non-element root,
 * component/self root). The single source of truth for "does auto-fallthrough
 * fire": the props-interface `extends` clause (`renderHtmlAttrsExtends`) reads
 * it at emit time, so the typing can never disagree with the runtime spread.
 */
export function resolveAttrsFallthroughRoot(
  template: IRTemplateNode | null,
  inheritAttrs: boolean,
): TemplateElementIR | null {
  if (inheritAttrs === false) return null;
  if (template === null) return null;

  // Resolve the single root TemplateElement (direct, or the sole element of a
  // whitespace-and-slot-padded TemplateFragment). Anything else is
  // multi-root / not a single element — no synthesis (R8 handles it).
  // WR-01: a sole-structural-root `<div r-match>` already has an
  // unconditionally-rendered wrapper — that host IS the spread's destination,
  // so resolve it before falling through to the element/slot loop below.
  let rootEl: TemplateElementIR | null = resolveMatchHostRoot(template);
  if (rootEl !== null) {
    // resolved — skip the element/slot root resolution entirely
  } else if (template.type === 'TemplateElement') {
    rootEl = template;
  } else if (template.type === 'TemplateFragment') {
    for (const child of template.children) {
      if (child.type === 'TemplateStaticText') continue; // cosmetic whitespace
      if (child.type === 'TemplateSlotInvocation') continue; // Phase 82 D-01: renders nothing itself, does not disqualify
      if (child.type === 'TemplateElement') {
        if (rootEl !== null) {
          rootEl = null; // multiple structural elements — not single-root
          break;
        }
        rootEl = child;
        continue;
      }
      // Every other structural sibling kind still disqualifies.
      rootEl = null;
      break;
    }
  }
  if (rootEl === null) return null;
  // Plan 14-05 — skip synthesis when the single root is NOT an HTML element.
  // Component-tag / self-tag roots are nested Rozie/cross-framework component
  // invocations: the spread would land as a "prop" on the inner component,
  // not as a DOM attribute on the consumer's element. The semantics there
  // are target-specific and out of scope for v1 — the consumer in that case
  // is itself a thin wrapper and the inner component owns its own
  // fallthrough surface. R8/R9 still apply via validateAttrFallthrough.
  if (rootEl.tagKind !== 'html') return null;
  return rootEl;
}

/**
 * Phase 14 R4 / RESEARCH.md Pattern 5 — synthesize the `$attrs` auto-fallthrough
 * spread.
 *
 * When `inheritAttrs !== false` and the lowered template resolves to exactly
 * one root `TemplateElement`, append a `spreadBinding` whose `expression` is the
 * bare `$attrs` Identifier to that root element's `attributes`. This makes
 * auto-fallthrough and a hand-written `r-bind="$attrs"` the IDENTICAL downstream
 * code path — every emitter (Waves 2-3) handles exactly one `spreadBinding`
 * branch, not a bespoke fallthrough feature.
 *
 * The synthesized spread is appended LAST so it positionally last-wins over the
 * author's own named attributes for non-class/style keys (R6). class/style
 * always-merge — that is the per-target emitter's job, not this pass's.
 *
 * No synthesis when:
 *   - `inheritAttrs === false` (the author opted out), OR
 *   - the template is multi-root / not a single `TemplateElement` (R8 — the
 *     `validateAttrFallthrough` pass errors ROZ970 instead; there is no single
 *     root to receive the spread).
 *
 * Single-root resolution mirrors `lowerRootElementRef.resolveRootElement`'s
 * shape, widened per Phase 82 (D-01, Strategy B): a `TemplateElement`
 * directly, OR a `TemplateFragment` whose children are exactly one
 * `TemplateElement` plus cosmetic whitespace text plus any number of
 * `TemplateSlotInvocation` siblings, in either order — a `<slot>` sibling no
 * longer disqualifies the element from being the single root, since it
 * renders nothing itself. Any OTHER structural sibling kind (conditional,
 * loop, match, interpolation) still disqualifies, and a second element still
 * disqualifies. This matches `countRootElements` in
 * `validateAttrFallthrough.ts` exactly, so the two predicates cannot
 * disagree (T-82-06). Mutates the passed template node in place; never
 * throws (D-08).
 *
 * @param template      - the lowered template root (`LowerTemplateResult.template`)
 * @param inheritAttrs  - `IRComponent.inheritAttrs`
 */
export function synthesizeAttrsFallthrough(
  template: IRTemplateNode | null,
  inheritAttrs: boolean,
): void {
  const rootEl = resolveAttrsFallthroughRoot(template, inheritAttrs);
  if (rootEl === null) return;

  // Append the synthesized `$attrs` spread LAST. `deps` is empty — `$attrs` is
  // a stable identifier (registered in STABLE_IDENTIFIERS, Plan 14-01), so it
  // never participates in a target's reactive dep accounting.
  //
  // CLONE the parent element's sourceLoc rather than reference it directly —
  // sharing the object reference would cause JSON snapshot dedup to collapse
  // the two identical-text positions and produce confusing snapshot diffs
  // (the rootEl's own sourceLoc would appear "moved" to the spreadBinding).
  rootEl.attributes.push({
    kind: 'spreadBinding',
    expression: t.identifier('$attrs'),
    deps: [],
    sourceLoc: { start: rootEl.sourceLoc.start, end: rootEl.sourceLoc.end },
  });
}

/**
 * synthesizeListenersFallthrough — Phase 15 R4 / D-17 parallel of
 * `synthesizeAttrsFallthrough`. Mirrors the attrs synthesizer 1:1 with
 * `inheritAttrs` → `inheritListeners`, `$attrs` → `$listeners`, and the
 * push site retargeted from `rootEl.attributes` (`AttributeBinding`) to
 * `rootEl.listenerSpreads` (`ListenerSpreadIR`).
 *
 * Appends a `ListenerSpreadIR` whose `expression` is a bare `$listeners`
 * Identifier onto the SINGLE root `TemplateElement` whose `tagKind === 'html'`
 * — the listener-side mirror of Phase 14's spread-attrs auto-fallthrough.
 *
 * No synthesis when:
 *   - `inheritListeners === false` (the author opted out), OR
 *   - the template is multi-root / not a single `TemplateElement` (R8 — the
 *     `validateListenerFallthrough` pass errors ROZ973 instead), OR
 *   - the single root's `tagKind !== 'html'` (Plan 14-05 nuance — a
 *     component-tag root is itself a wrapper; its listener-fallthrough
 *     surface is owned by the inner component).
 *
 * Single-root resolution mirrors `synthesizeAttrsFallthrough` per Phase 82
 * (D-01, Strategy B): a `TemplateElement` directly, OR a `TemplateFragment`
 * whose children are exactly one `TemplateElement` plus cosmetic whitespace
 * text plus any number of `TemplateSlotInvocation` siblings, in either
 * order — a `<slot>` sibling no longer disqualifies the element from being
 * the single root. This matches `countRootElements` in
 * `validateListenerFallthrough.ts` exactly, so the two predicates cannot
 * disagree (T-82-06).
 *
 * IMPORTANT — ORDERING vs `validateListenerFallthrough`: `lower.ts` invokes
 * `validateListenerFallthrough` BEFORE this synthesizer so the validator
 * does not see the synthesized bare-$listeners spread and emit a false
 * ROZ974 self-warning. Mutates the passed template node in place; never
 * throws (D-08).
 *
 * @param template          - the lowered template root (`LowerTemplateResult.template`)
 * @param inheritListeners  - `IRComponent.inheritListeners`
 */
export function synthesizeListenersFallthrough(
  template: IRTemplateNode | null,
  inheritListeners: boolean,
): void {
  if (inheritListeners === false) return;
  if (template === null) return;

  // Resolve the single root TemplateElement (direct, or the sole element of a
  // whitespace-and-slot-padded TemplateFragment). Mirrors synthesizeAttrsFallthrough.
  // WR-01: a sole-structural-root `<div r-match>` already has an
  // unconditionally-rendered wrapper — that host IS the spread's destination,
  // so resolve it before falling through to the element/slot loop below.
  let rootEl: TemplateElementIR | null = resolveMatchHostRoot(template);
  if (rootEl !== null) {
    // resolved — skip the element/slot root resolution entirely
  } else if (template.type === 'TemplateElement') {
    rootEl = template;
  } else if (template.type === 'TemplateFragment') {
    for (const child of template.children) {
      if (child.type === 'TemplateStaticText') continue; // cosmetic whitespace
      if (child.type === 'TemplateSlotInvocation') continue; // Phase 82 D-01: renders nothing itself, does not disqualify
      if (child.type === 'TemplateElement') {
        if (rootEl !== null) {
          rootEl = null; // multiple structural elements — not single-root
          break;
        }
        rootEl = child;
        continue;
      }
      // Every other structural sibling kind still disqualifies.
      rootEl = null;
      break;
    }
  }
  if (rootEl === null) return;
  if (rootEl.tagKind !== 'html') return;

  // Append the synthesized `$listeners` spread LAST. `deps` is empty —
  // `$listeners` is a stable identifier (registered in STABLE_IDENTIFIERS in
  // Plan 15-01), so it never participates in a target's reactive dep
  // accounting. CLONE the parent element's sourceLoc rather than reference it
  // directly (same JSON snapshot dedup concern as synthesizeAttrsFallthrough).
  rootEl.listenerSpreads.push({
    type: 'ListenerSpread',
    expression: t.identifier('$listeners'),
    deps: [],
    sourceLoc: { start: rootEl.sourceLoc.start, end: rootEl.sourceLoc.end },
  });
}

export function lowerTemplate(
  template: TemplateAST,
  bindings: BindingsTable,
  depGraph: ReactiveDepGraph,
  registry: ModifierRegistry,
  diagnostics: Diagnostic[],
  outerName: string,
  componentsTable: Map<string, ComponentDecl>,
): LowerTemplateResult {
  const templateListeners: Listener[] = [];
  // Declared names available for did-you-mean + lowercase-typo detection.
  // Outer name precedes <components> entries (D-114 precedence).
  const declaredNames: string[] = [outerName, ...componentsTable.keys()];
  // Used names tracked for ROZ924 (UNUSED_COMPONENT_ENTRY).
  const usedNames = new Set<string>();
  // Phase 11 D-03 — one hoist temp-name counter per component (per
  // lowerTemplate call), so nested r-match blocks never collide on
  // __rozieMatch_N (Pitfall 5).
  const matchCounter: MatchTempCounter = { next: 0 };
  const children = lowerNodeList(
    template.children,
    bindings,
    depGraph,
    registry,
    diagnostics,
    templateListeners,
    '',
    outerName,
    componentsTable,
    declaredNames,
    usedNames,
    // Phase 07.2 D-06 — root walk starts outside any fill body.
    false,
    matchCounter,
  );

  // Phase 06.2 P1 Task 4 — ROZ924: warn for declared <components> entries
  // never referenced anywhere in the template. Outer-name self-references
  // are not subject to ROZ924 (the parent is always trivially "used" by
  // virtue of being the file's own component).
  for (const [name, decl] of componentsTable) {
    if (!usedNames.has(name)) {
      diagnostics.push({
        code: RozieErrorCode.UNUSED_COMPONENT_ENTRY,
        severity: 'warning',
        message: `<components> declares '${name}' (${decl.importPath}) but it is never referenced in the template.`,
        loc: decl.sourceLoc,
        hint: 'Remove the unused entry, or use <' + name + '> in the template.',
      });
    }
  }

  let templateNode: IRTemplateNode | null;
  if (children.length === 0) {
    templateNode = null;
  } else if (children.length === 1) {
    templateNode = children[0]!;
  } else {
    templateNode = {
      type: 'TemplateFragment',
      children,
      sourceLoc: template.loc,
    };
  }

  return { template: templateNode, templateListeners };
}
