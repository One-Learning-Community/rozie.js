/**
 * emitScript — Plan 04-02 Task 2 (React target).
 *
 * Produces the body of the React functional component above the `return ( <JSX> );`.
 * Returns a TWO-SECTION result so downstream plans (04-04) can layer listener
 * wrappers BETWEEN hook declarations and user-authored arrows without
 * retroactively modifying this contract.
 *
 *   hookSection   — useRef hoists + useControllableState + useState +
 *                   useRef (template refs) + useMemo + useEffect (lifecycle)
 *   userArrowsSection — top-level user-authored arrows / helpers / console.log
 *                       preserved verbatim from <script> (DX-03 floor)
 *
 * Plan 04-04 will replace the Plan 04-02 single-string concatenation with
 * the interleaved order: hookSection → userArrowsSection → listener wrappers
 * → listener useEffects.
 *
 * Per CONTEXT D-30 hybrid codegen: <script> body is rewritten via
 * @babel/traverse over a CLONED Babel Program, then printed with
 * @babel/generator. The TOP-LEVEL string assembly is template-builder.
 *
 * Per CONTEXT D-08 collected-not-thrown: never throws on user input.
 *
 * @experimental — shape may change before v1.0
 */

import type { EncodedSourceMap } from '@ampproject/remapping';
import type { GeneratorOptions } from '@babel/generator';
import _generate from '@babel/generator';
import type { NodePath } from '@babel/traverse';
import _traverse from '@babel/traverse';
import * as t from '@babel/types';
import type {
  ComputedDecl,
  Diagnostic,
  IRComponent,
  LifecycleHook,
  PropDecl,
  PropTypeAnnotation,
  RefDecl,
  SetupBody,
  SignalRef,
  StateDecl,
} from '@rozie/core';
import {
  RozieErrorCode,
  blockBodiedLifecycleCallback,
  classifyCleanupReturn,
  discardReturnValues,
  renderPropStaticType,
} from '@rozie/core';
import { computeTsCastWrapText, unwrapTsCast } from '../../../../core/src/ast/unwrapTsCast.js';
import { isMutableLiteralFactoryDefault } from '../../../../core/src/codegen/propDefaultFactory.js';
import { resolveComponentRefs } from '../../../../core/src/codegen/resolveComponentRefs.js';
import {
  applyProgramScopeRenames,
  setterCollisionRenames,
} from '../../../../core/src/rewrite/deconflict.js';
import { cloneScriptProgram } from '../rewrite/cloneProgram.js';
import type {
  ReactImportCollector,
  RuntimeReactImportCollector,
} from '../rewrite/collectReactImports.js';
import { hoistModuleLet } from '../rewrite/hoistModuleLet.js';
import { partitionUserImports } from '../rewrite/partitionUserImports.js';
import {
  deconflictDeclareThenAssignRef,
  rewriteRozieIdentifiers,
} from '../rewrite/rewriteScript.js';
import {
  collectListenerEmitPropNames,
  rewriteTemplateExpression,
} from '../rewrite/rewriteTemplateExpression.js';
import { computeEscapingNames } from './computeEscapingNames.js';
import { computeHelperBodyDeps } from './computeHelperDeps.js';
import { getInjectTracking, recordInjectTracking } from './injectAliasTracking.js';
import { emitContext } from './emitContext.js';
import { emitPortals } from './emitPortals.js';
import { toPascalCase } from './emitPropsInterface.js';
import { slotPropFieldNames } from './emitSlotDecl.js';
import { renderDepArray as renderDepArrayWithIR } from './renderDepArray.js';
import { propsInterfaceName } from '../../../../core/src/codegen/generatedTypeNames.js';
import { linesStartingInsideTemplateText } from '../../../../core/src/codegen/indentCode.js';

// CJS interop normalization for @babel/generator default export.
type GenerateFn = typeof import('@babel/generator').default;
const generate: GenerateFn =
  typeof _generate === 'function'
    ? (_generate as GenerateFn)
    : (_generate as unknown as { default: GenerateFn }).default;

type TraverseFn = typeof import('@babel/traverse').default;
const traverse: TraverseFn =
  typeof _traverse === 'function'
    ? (_traverse as TraverseFn)
    : (_traverse as unknown as { default: TraverseFn }).default;

// Phase 06.1 P2: GEN_OPTS gains sourceMaps:true + sourceFileName so each
// @babel/generator call emits a per-expression child map anchored to the
// .rozie source. The synthesized-AST `.loc =` annotations below (D-104/D-106)
// give those maps real positional content; non-annotated scaffolding nodes
// fall back to nearest-segment via the surrounding shell map (D-102).
//
// v1 limitation: emitScript assembles its output via string concatenation
// across multiple genCode calls (one per IR primitive). v1 surfaces
// scriptMap=null and relies on the buildShell per-block accuracy (DX-04 P1
// floor); the sourceMaps:true switch + .loc annotations give v2 a drop-in
// upgrade path.
const GEN_OPTS: GeneratorOptions = {
  retainLines: false,
  compact: false,
  sourceMaps: true,
  sourceFileName: '<rozie>',
};

// Used only when emitting the user-authored statement block with source maps.
const GEN_OPTS_MAP: GeneratorOptions = {
  retainLines: false,
  compact: false,
  sourceMaps: true,
};

function genCode(node: t.Node): string {
  return generate(node, GEN_OPTS).code;
}

/**
 * Quick 260717-uvl — rewriteTemplateExpression's flattenInlineCode collapses
 * every newline to a single space WITHOUT stripping `//` line comments. A
 * multi-line `<data>` initializer (e.g. an object literal with an inline
 * `// comment` on one of its properties) would have that comment silently
 * swallow the REST of the flattened line — a real, observed corpus bug (the
 * FlowCanvas demo's `graph` initializer). Strip all comments from a cloned
 * copy of the initializer before routing it through the per-target rewriter,
 * scoped to ONLY this new call site (template/handler expressions elsewhere
 * are single-line already and keep their comments untouched).
 */
function stripInitializerComments<T extends t.Node>(node: T): T {
  const cloned = t.cloneNode(node, true, false);
  t.traverseFast(cloned, (n) => {
    delete n.leadingComments;
    delete n.trailingComments;
    delete n.innerComments;
  });
  return cloned;
}

/**
 * Quick 260717-uvl — true when a `<data>` initializer contains a `$props`/
 * `$data` member access anywhere in its subtree (the ONLY shapes that reach
 * emit — `$refs`/`$slots` in a `<data>` initializer remain a ROZ208 error and
 * never get this far). Gates the rewriteTemplateExpression routing so a
 * PLAIN initializer (the overwhelming majority — no sigil at all) keeps its
 * ORIGINAL genCode() output byte-identical (multi-line pretty-printed,
 * comments intact). Only a sigil-bearing initializer pays the
 * flattened-single-line cost rewriteTemplateExpression's shared
 * flattenInlineCode imposes — scoping this quick task's snapshot diff to
 * exactly the initializers it is meant to fix.
 */
function initializerHasLeakingSigil(node: t.Node): boolean {
  let found = false;
  t.traverseFast(node, (n) => {
    if (found) return;
    if (t.isMemberExpression(n) && t.isIdentifier(n.object)) {
      // quick 260922-hk4: `$model` too — the rewriter normalizes it to `$props`,
      // but without it here a `$model.X` initializer skipped the rewrite and leaked.
      if (
        n.object.name === '$props' ||
        n.object.name === '$data' ||
        n.object.name === '$model'
      )
        found = true;
    }
  });
  return found;
}

/**
 * Render the inner statements of a BlockStatement as a string, generated
 * in ONE @babel/generator pass.
 *
 * Why one pass: a comment sitting BETWEEN two statements is attached by
 * Babel's parser to BOTH neighbours — as the `trailingComments` of the
 * earlier statement and the `leadingComments` of the later one. Each
 * `generate()` call carries its own printed-comments dedup set, so
 * rendering statements one-at-a-time (`body.map(genCode)`) emits such a
 * comment TWICE: once trailing the earlier stmt, once leading the later.
 * Generating the whole block keeps a single dedup set across every
 * statement, so each comment prints exactly once.
 *
 * The outer braces are stripped (callers supply their own useEffect
 * block). `indent` is prepended to every continuation line — the first
 * line is left flush, since the call site's template provides its
 * indentation.
 */
function genBlockInner(block: t.BlockStatement, indent: string): string {
  const code = genCode(block);
  const inner = code.slice(1, -1).replace(/^\n/, '').replace(/\s+$/, '');
  if (inner === '') return '';
  // A line that begins inside the TEXT of a multi-line template literal is string content: neither
  // the dedent nor the indent below may touch it (it changes the string's runtime value).
  const insideTemplate = linesStartingInsideTemplateText(inner);
  return inner
    .split('\n')
    .map((line, i) => {
      if (insideTemplate[i] === true) return line;
      // Drop @babel/generator's base 2-space block indent; deeper
      // (nested) indentation is preserved relative to it.
      const dedented = line.startsWith('  ') ? line.slice(2) : line;
      if (i === 0) return dedented;
      return dedented === '' ? '' : indent + dedented;
    })
    .join('\n');
}

/**
 * Quick task 260714-orv — render hoisted user imports in ONE
 * @babel/generator pass so a comment shared between two adjacent imports
 * (Babel attaches it as BOTH the earlier import's `trailingComments` AND the
 * later import's `leadingComments`) prints exactly once. Mirrors
 * `genBlockInner`'s single-pass precedent — generating imports one at a time
 * (`nodes.map(genCode).join`) gives each import its OWN comment-dedup set,
 * doubling any shared comment. `t.program(nodes)` prints only its body
 * statements (no wrapping braces/`File` boilerplate), so non-comment cases
 * stay byte-identical.
 */
function genImportsBlock(nodes: t.Statement[]): string {
  return generate(t.program(nodes), GEN_OPTS).code;
}

/**
 * Phase 14.1 follow-up — does any element in the IR template carry a
 * `spreadBinding` attribute? The Plan 14-05 gate at `emitScript` only
 * synthesises `const attrs = ...` (the source for the `$attrs` rewrite at
 * `rewriteTemplateExpression.ts:137`) when `inheritAttrs !== false`. That's
 * correct for the auto-fallthrough wrapper (root element auto-spread), but
 * wrong for the explicit-manual case: `inherit-attrs="false"` plus
 * author-written `r-bind="$attrs"` produces a `spreadBinding` in the IR whose
 * emit references `attrs` — but the destructure that declares `attrs` is
 * gated off, so the rendered component hits ReferenceError and React unmounts
 * the whole tree.
 *
 * Mirrors the Lit fix at `emitLit.ts:160` (`rozieSpreadUsed && inheritAttrs
 * !== false` → `rozieSpreadUsed`). The semantic: `inherit-attrs="false"` only
 * opts out of auto-fallthrough, not out of the author's right to reference
 * `$attrs` explicitly via `r-bind="$attrs"`.
 */
function templateUsesSpreadBinding(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  node: any,
): boolean {
  if (node === null || node === undefined) return false;
  // TemplateElementIR: scan its own attrs + recurse into children.
  if (node.type === 'TemplateElement') {
    for (const a of node.attributes ?? []) {
      if (a.kind === 'spreadBinding') return true;
    }
    for (const c of node.children ?? []) {
      if (templateUsesSpreadBinding(c)) return true;
    }
    // TemplateMatch hostElement is itself a TemplateElement, covered above
    // when recursion reaches it via the parent's children.
    return false;
  }
  // TemplateConditional / TemplateMatch — recurse into branch bodies.
  if (node.type === 'TemplateConditional' || node.type === 'TemplateMatch') {
    for (const branch of node.branches ?? []) {
      for (const c of branch.body ?? []) {
        if (templateUsesSpreadBinding(c)) return true;
      }
    }
    if (node.hostElement && templateUsesSpreadBinding(node.hostElement)) return true;
    return false;
  }
  // TemplateLoop — recurse into body.
  if (node.type === 'TemplateLoop') {
    for (const c of node.body ?? []) {
      if (templateUsesSpreadBinding(c)) return true;
    }
    return false;
  }
  // TemplateFragment — recurse into children.
  if (node.type === 'TemplateFragment') {
    for (const c of node.children ?? []) {
      if (templateUsesSpreadBinding(c)) return true;
    }
    return false;
  }
  // TemplateSlotInvocation — fallback body (no attrs of its own).
  if (node.type === 'TemplateSlotInvocation') {
    for (const c of node.fallback ?? []) {
      if (templateUsesSpreadBinding(c)) return true;
    }
    return false;
  }
  // TemplateInterpolation / TemplateStaticText carry no spreadBinding.
  return false;
}

/**
 * Phase 15 D-19 mirror of `templateUsesSpreadBinding`. Returns true if any
 * descendant `TemplateElement` carries a `listenerSpreads` entry whose
 * `expression` is a bare `$listeners` Identifier — that bare reference lands
 * verbatim in the emitted JSX (`{...$listeners}` or `mergeListeners(..., $listeners)`),
 * so the function shell must declare `$listeners` for the reference to
 * type-check (otherwise tsc reports TS2304 `Cannot find name '$listeners'`,
 * which the react-typecheck / vue-typecheck / svelte-typecheck gates trip on
 * the typed fixture set even when dist-parity byte-equality is green).
 *
 * The synthesized auto-fallthrough push (lowerTemplate.ts
 * `synthesizeListenersFallthrough`) AND author-written `r-on="$listeners"`
 * both lower to the bare-identifier shape, so this single scan covers both
 * cases. A dynamic `r-on="someObj"` spread routes through the runtime
 * `normalizeListeners(someObj)` wrap — no `$listeners` declaration is needed
 * for that path.
 */
function templateUsesListenersSpread(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  node: any,
): boolean {
  if (node === null || node === undefined) return false;
  if (node.type === 'TemplateElement') {
    for (const s of node.listenerSpreads ?? []) {
      const expr = s.expression;
      if (
        expr !== null &&
        expr !== undefined &&
        expr.type === 'Identifier' &&
        expr.name === '$listeners'
      ) {
        return true;
      }
    }
    for (const c of node.children ?? []) {
      if (templateUsesListenersSpread(c)) return true;
    }
    return false;
  }
  if (node.type === 'TemplateConditional' || node.type === 'TemplateMatch') {
    for (const branch of node.branches ?? []) {
      for (const c of branch.body ?? []) {
        if (templateUsesListenersSpread(c)) return true;
      }
    }
    if (node.hostElement && templateUsesListenersSpread(node.hostElement)) return true;
    return false;
  }
  if (node.type === 'TemplateLoop') {
    for (const c of node.body ?? []) {
      if (templateUsesListenersSpread(c)) return true;
    }
    return false;
  }
  if (node.type === 'TemplateFragment') {
    for (const c of node.children ?? []) {
      if (templateUsesListenersSpread(c)) return true;
    }
    return false;
  }
  if (node.type === 'TemplateSlotInvocation') {
    for (const c of node.fallback ?? []) {
      if (templateUsesListenersSpread(c)) return true;
    }
    return false;
  }
  return false;
}

/**
 * Emit `() => body` for an Expression or BlockStatement body.
 *
 * Why not `\`() => ${genCode(body)}\``? When `body` is an ObjectExpression
 * (e.g. `$computed(() => ({ x: 1 }))`), `genCode(body)` returns `{ x: 1 }`
 * and the template yields `() => { x: 1 }` — an arrow with a BlockStatement
 * body containing a LabeledStatement `x: 1`, not an arrow returning an
 * object literal. Building the arrow as a Babel node lets @babel/generator
 * auto-wrap the body in parens.
 */
function arrowBody(body: t.Expression | t.BlockStatement): string {
  return genCode(t.arrowFunctionExpression([], body));
}

/**
 * ROZ-cast-blindness fix — render a `$computed` callback body as a
 * `() => ...` arrow, re-applying the author's original TS wrapper (`as T` /
 * `!` / `satisfies T`) around the callback's RETURN VALUE rather than around
 * the whole `useMemo(...)` call. `useMemo` happens to return the raw value
 * (not a wrapper type) so either placement is safe for React specifically,
 * but the shared per-target pattern applies the cast at the return-value
 * site because Vue's `computed()` / Solid's `createMemo()` return a
 * `ComputedRef<T>`/`Accessor<T>` wrapper — casting THAT to `T` is a genuine
 * type error (TS2352), and every downstream read still expects the wrapper
 * (`.value`/`()`). Casting the return value keeps the wrapper type intact on
 * every target while still typing the produced value. No cast → byte-
 * identical to plain `arrowBody(body)`.
 */
function renderComputedArrow(
  body: t.Expression | t.BlockStatement,
  cast: { prefix: string; suffix: string } | undefined,
): string {
  if (!cast || (cast.prefix === '' && cast.suffix === '')) {
    return arrowBody(body);
  }
  const inner = t.isBlockStatement(body) ? `(${arrowBody(body)})()` : genCode(body);
  return `() => (${cast.prefix}${inner}${cast.suffix})`;
}

/**
 * Convert `const X = (...args) => body` (or function expression) into
 * `function X(...args) { ... }` so the binding hoists. Returns the new
 * statement on success, or null when the input is not a single-declarator
 * arrow/function-expression initializer.
 *
 * **Why hoist?** Plan 04-03 deferred limitation #1 — lifecycle useEffects
 * appear in `hookSection` (top of function body), but their dep arrays
 * may include user-authored helpers from `userArrowsSection` (bottom of
 * body). Const arrows do not hoist; the dep-array literal `[lockScroll]`
 * is evaluated AT render time, before `const lockScroll = ...` is reached
 * → TDZ ReferenceError. Function declarations hoist — no TDZ.
 *
 * **Multi-declarator and non-initialized declarators** are left as-is
 * (rare; would require splitting the declaration into multiple statements).
 *
 * **Functions with leading async** are preserved via FunctionDeclaration's
 * `async: true` flag.
 *
 * Per D-08 collected-not-thrown — never throws on user input.
 */
/**
 * Plan 04-04 Wave 0 spike Variant A — wrap a helper that escapes into useEffect
 * (i.e., its identifier appears as a `closure` SignalRef in any Listener.deps
 * or LifecycleHook.setupDeps) in `useCallback(fn, [...bodyDeps])`.
 *
 * Returns the rendered `const X = useCallback(...);` line on success, or
 * null when:
 *   - stmt isn't a single-declarator arrow/function-expression initializer,
 *   - OR the helper's name isn't in `escapingHelperNames` (no wrap needed).
 *
 * **Why useCallback?** Plain function-decl hoists (no TDZ) but creates a
 * fresh function identity every render, so `useEffect(() => {...}, [helper])`
 * re-runs every render — and `react-hooks/exhaustive-deps` lint warns
 * "function makes deps change every render". useCallback gives the helper
 * stable identity (modulo its own bodyDeps), satisfying the lint rule.
 *
 * Body deps are computed via `computeHelperBodyDeps` (the React-side
 * SignalRef walker mirroring Phase 2's `computeExpressionDeps`).
 */
function tryWrapEscapingHelperUseCallback(
  stmt: t.Statement,
  escapingHelperNames: Set<string>,
  ir: IRComponent,
  allHelperNames: Set<string>,
  collectors: { react: ReactImportCollector; runtime: RuntimeReactImportCollector },
  // ITEM-1 (Phase 46) — prop names whose `_rozieProp_*` destructure is HOISTED
  // to a single combined `const { … } = props;` at the top of the user-arrows
  // section (because 2+ escaping helpers call the same `props.X`). When a name
  // is in this set, this helper does NOT mint its own per-helper destructure
  // prefix for it (avoids the duplicate `const` → TS2451). The body rewrite to
  // the bare `_rozieProp_*` local still happens (the hoisted destructure binds
  // it in the enclosing scope). Empty set = the byte-identical pre-fix path.
  hoistedPropNames: ReadonlySet<string> = new Set(),
  // Cycle forward edges (see `computeCycleForwardRefs`). `declared` is shared
  // across the wrap loop so each `_rozieFwd_<X>` ref is declared once, ahead
  // of the first helper that calls through it.
  forward: CycleForwardRefs = { refs: new Map(), deps: new Map(), targets: new Set(), declared: new Set() },
): string | null {
  if (!t.isVariableDeclaration(stmt)) return null;
  if (stmt.declarations.length !== 1) return null;
  const decl = stmt.declarations[0]!;
  if (!t.isIdentifier(decl.id)) return null;
  const init = decl.init;
  if (!init) return null;
  if (!t.isArrowFunctionExpression(init) && !t.isFunctionExpression(init)) return null;
  const helperName = decl.id.name;
  if (!escapingHelperNames.has(helperName)) return null;

  collectors.react.add('useCallback');

  // Plan 04-04 lint-clean fix — eslint-plugin-react-hooks v5 exhaustive-deps
  // narrows `props.onX(...)` CALLS inconsistently: even with `[props.onX]` in
  // deps, the lint warns "missing dependency: props" with hint "destructure
  // outside the useCallback". Workaround: pre-destructure all `props.onX`
  // names that this helper CALLS to a bare local before the useCallback,
  // then rewrite the body to use the bare local. This satisfies lint without
  // needing the whole `props` in deps.
  //
  // Naming: each destructured local uses a `_rozieProp_` prefix to avoid
  // collision with the helper's own name (e.g. helper `onSearch` calling
  // `props.onSearch` would clash if both share the bare name `onSearch`).
  const destructureNames = collectPropsCallsToDestructure(init.body);
  const renameMap = new Map<string, string>();
  for (const n of destructureNames) {
    renameMap.set(n, `_rozieProp_${n}`);
  }
  let initToEmit: t.Node = init;
  let destructurePrefix = '';
  if (destructureNames.size > 0) {
    // The body rewrite ALWAYS happens for every renamed name — `props.X` →
    // `_rozieProp_X`. The destructure that BINDS the bare local is either the
    // per-helper prefix (below) or the hoisted combined line (ITEM-1).
    initToEmit = rewritePropsToBareLocals(init, renameMap);
    // ITEM-1 — names that are hoisted to the combined destructure must NOT be
    // re-declared here (a duplicate `const` in the same scope = TS2451). Only
    // emit the per-helper prefix for the names NOT hoisted. When NO names are
    // hoisted (the common single-emit-site case), this is byte-identical to the
    // pre-fix path.
    const perHelperNames = [...renameMap.keys()].filter((n) => !hoistedPropNames.has(n)).sort();
    if (perHelperNames.length > 0) {
      const renamedPairs = perHelperNames.map((n) => `${n}: ${renameMap.get(n)}`);
      destructurePrefix = `const { ${renamedPairs.join(', ')} } = props;\n  `;
    }
  }

  // Compute body deps using the ORIGINAL body so the walker classifies
  // `props.X` as `{scope:'props', path:['X']}` SignalRefs. After we render
  // the deps array, replace `props.X` with the renamed local for any X that
  // was destructured — eslint expects the deps[] entry to match the body's
  // bare-identifier reference.
  const forwardNames = forward.refs.get(helperName) ?? new Set<string>();
  // The dropped forward deps are replaced by what those helpers read, so this
  // helper's identity still changes when the state behind the call does (a
  // `$watch` or `useMemo` calling it would otherwise never re-run).
  const bodyDeps = [
    ...computeHelperBodyDeps(init.body, ir, allHelperNames, helperName).filter(
      (ref) => !(ref.scope === 'closure' && forwardNames.has(ref.identifier)),
    ),
    ...(forward.deps.get(helperName) ?? []),
  ];
  const rawDepsLiteral = renderDepArrayWithIR(bodyDeps, ir);
  // Rewrite `props.onSearch` → `_rozieProp_onSearch` in the deps array
  // for each destructured name. Sort the resulting list lexically again.
  let depsLiteral = rawDepsLiteral;
  if (renameMap.size > 0) {
    if (depsLiteral === '[]') {
      depsLiteral = '[]';
    } else {
      const items = depsLiteral
        .slice(1, -1)
        .split(', ')
        .map((tok) => {
          for (const [orig, renamed] of renameMap) {
            if (tok === `props.${orig}`) return renamed;
          }
          return tok;
        });
      const unique = [...new Set(items)].sort();
      depsLiteral = `[${unique.join(', ')}]`;
    }
  }

  let forwardPrefix = '';
  if (forwardNames.size > 0) {
    initToEmit = rewriteForwardHelperRefs(initToEmit, forwardNames);
    for (const name of [...forwardNames].sort()) {
      if (forward.declared.has(name)) continue;
      forward.declared.add(name);
      collectors.react.add('useRef');
      forwardPrefix += `const _rozieFwd_${name} = useRef<typeof ${name}>(null!);\n`;
    }
  }
  const forwardSync = forward.targets.has(helperName)
    ? `\n_rozieFwd_${helperName}.current = ${helperName};`
    : '';

  const arrowSource = genCode(initToEmit);

  // WR-01 ROOT CAUSE 2 — the `useCallback` wrap rebuilds the declaration as a
  // string from `helperName`, which drops a declarator-id type annotation
  // (`const handleClick: (e: MouseEvent) => void = …`). Re-emit that
  // annotation onto the `const` so the author's contextual typing survives the
  // wrap. (typeNeutralizeScript already leaves the arrow's params bare for the
  // declarator-typed shape, so `: (e: MouseEvent) => void` on the const is the
  // sole — and sufficient — carrier.)
  const declTypeSuffix = renderDeclaratorTypeSuffix(decl.id);

  return `${forwardPrefix}${destructurePrefix}const ${helperName}${declTypeSuffix} = useCallback(${arrowSource}, ${depsLiteral});${forwardSync}`;
}

interface CycleForwardRefs {
  /** helper name → the cycle members declared after it that it references */
  refs: ReadonlyMap<string, ReadonlySet<string>>;
  /** helper name → what its forward targets read, standing in for the dropped deps */
  deps: ReadonlyMap<string, readonly SignalRef[]>;
  /** every helper some earlier cycle member reaches through a ref */
  targets: ReadonlySet<string>;
  /** refs already declared by an earlier helper in the wrap loop */
  declared: Set<string>;
}

/**
 * The forward edges of helper cycles among the `useCallback`-wrapped helpers:
 * helper A references helper B, B is declared after A, and B reaches A again
 * through helper references. Those are the dep-array entries no statement
 * order can satisfy. A forward reference outside a cycle is left alone —
 * `orderByEagerDeps` moves B above A for it.
 */
function computeCycleForwardRefs(
  useCallbackHelperNames: ReadonlySet<string>,
  helperBodyByName: ReadonlyMap<string, t.Node>,
  ir: IRComponent,
  allHelperNames: Set<string>,
): Map<string, Set<string>> {
  const order = [...helperBodyByName.keys()].filter((n) => useCallbackHelperNames.has(n));
  const index = new Map(order.map((n, i) => [n, i]));
  const edges = new Map<string, Set<string>>();
  for (const name of order) {
    const out = new Set<string>();
    for (const ref of computeHelperBodyDeps(helperBodyByName.get(name)!, ir, allHelperNames, name)) {
      if (ref.scope === 'closure' && index.has(ref.identifier) && ref.identifier !== name) out.add(ref.identifier);
    }
    edges.set(name, out);
  }
  const reaches = (from: string, to: string): boolean => {
    const seen = new Set<string>();
    const stack = [from];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (cur === to) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      stack.push(...(edges.get(cur) ?? []));
    }
    return false;
  };
  const result = new Map<string, Set<string>>();
  for (const name of order) {
    for (const next of edges.get(name)!) {
      if (index.get(next)! <= index.get(name)!) continue;
      if (!reaches(next, name)) continue;
      if (!result.has(name)) result.set(name, new Set());
      result.get(name)!.add(next);
    }
  }
  return result;
}

/**
 * For each helper with forward refs, the deps of the helpers it reaches through
 * them: everything those bodies read, following further calls into helpers
 * declared at or after it (which it can't list) and keeping references to
 * helpers declared before it.
 */
function computeForwardTargetDeps(
  forwardRefs: ReadonlyMap<string, ReadonlySet<string>>,
  useCallbackHelperNames: ReadonlySet<string>,
  helperBodyByName: ReadonlyMap<string, t.Node>,
  ir: IRComponent,
  allHelperNames: Set<string>,
): Map<string, SignalRef[]> {
  const order = [...helperBodyByName.keys()].filter((n) => useCallbackHelperNames.has(n));
  const index = new Map(order.map((n, i) => [n, i]));
  const result = new Map<string, SignalRef[]>();
  for (const [name, targets] of forwardRefs) {
    const own = index.get(name)!;
    const out: SignalRef[] = [];
    const seen = new Set<string>([name]);
    const stack = [...targets];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const ref of computeHelperBodyDeps(helperBodyByName.get(cur)!, ir, allHelperNames, cur)) {
        if (ref.scope === 'closure') {
          const at = index.get(ref.identifier);
          if (at !== undefined && at >= own) {
            stack.push(ref.identifier);
            continue;
          }
        }
        out.push(ref);
      }
    }
    result.set(name, out);
  }
  return result;
}

/**
 * Rewrite references to the given helpers (not shadowed inside `node`) to
 * `_rozieFwd_<name>.current`. Returns a rewritten clone.
 */
function rewriteForwardHelperRefs(node: t.Node, names: ReadonlySet<string>): t.Node {
  const cloned = t.cloneNode(node, true, false);
  const file = t.file(t.program([t.expressionStatement(cloned as t.Expression)]));
  traverse(file, {
    Identifier(path) {
      if (!names.has(path.node.name)) return;
      if (!path.isReferencedIdentifier()) return;
      if (path.scope.hasBinding(path.node.name)) return;
      path.replaceWith(
        t.memberExpression(t.identifier(`_rozieFwd_${path.node.name}`), t.identifier('current')),
      );
      path.skip();
    },
  });
  return cloned;
}

/**
 * WR-01 ROOT CAUSE 2 helper — render a `VariableDeclarator` `id`'s author type
 * annotation as a `": <Type>"` suffix string (empty when the id is untyped).
 * Used by the `const`-preserving rebuild sites (`useCallback` wrap) so an
 * author declarator annotation survives a string-template rebuild.
 */
function renderDeclaratorTypeSuffix(id: t.LVal): string {
  if (!t.isIdentifier(id)) return '';
  const ann = id.typeAnnotation;
  if (!ann || !t.isTSTypeAnnotation(ann)) return '';
  // @babel/generator cannot print a bare `TSTypeAnnotation` (its printer
  // dereferences a parent that no longer exists → "Cannot read properties of
  // null"). Print the INNER type node and prepend the `: ` ourselves.
  return `: ${genCode(ann.typeAnnotation)}`;
}

/**
 * Plan 07.7 follow-up, transitive closure per quick 260829-j18 — wrap a
 * top-level NON-FUNCTION `const X = init` declaration in
 * `useMemo(() => init, [...initDeps])` when the binding escapes into a
 * useEffect: its name is a member of `escapingHelperNames`
 * (`computeEscapingNames.ts`), which as of quick 260829-j18 is a TRANSITIVE
 * closure — `X` may be referenced DIRECTLY from a `Listener.deps` /
 * `LifecycleHook.setupDeps` closure entry, OR only through one or more
 * top-level HELPER bodies an effect/listener reaches (a `new Compartment()`
 * behind `buildState()` behind `$onMount`, to a fixpoint). `WatchHook.
 * getterDeps` is a seed source only if quick 260829-j18 Task 4 landed — see
 * `computeEscapingNames.ts`'s own doc comment for whether it did.
 *
 * Why useMemo? A bare `const X = [a, b, c]` inside the component function
 * is re-evaluated on every render, producing a fresh value identity
 * (`Object.is(prev, curr) === false`) and re-firing every useEffect that
 * lists X in its dep array — or, for the transitive case, silently no-oping
 * any imperative call keyed on X's identity (CodeMirror's
 * `scheduleReconfigure(compartment, ...)` against an instance the currently-
 * mounted `EditorState` never saw). The "engine wrapper" pattern
 * (FullCalendar / AG-Grid / Swiper / Flatpickr — Vue/Svelte-flavored
 * module-scoped consts read from `$onMount`) trips this every time: the
 * engine destroys + recreates on every consumer render → portal
 * portal entries disposed before commit. `useMemo(() => init,
 * [...initDeps])` gives the const stable identity across renders (modulo its
 * real reactive deps — the dep array is computed from the const's OWN
 * initializer, unaffected by how many helper hops reached it).
 *
 * The companion case (function-shaped escapees → useCallback) is handled
 * by `tryWrapEscapingHelperUseCallback` above. The companion-companion
 * (top-level mutable `let X` referenced from a lifecycle hook → useRef
 * via `hoistModuleLet`) is handled in `hoistModuleLet.ts`. A helper NAME
 * reached only as an intermediate hop is NEVER promoted into
 * `escapingHelperNames` by the transitive walk (F-06) — only a non-function
 * top-level `const` binder is; see `computeEscapingNames.ts` for the bound.
 *
 * Returns the rendered `const X = useMemo(...);` line on success, or null
 * when:
 *   - stmt isn't a single-declarator initializer,
 *   - OR init IS an arrow/fn (handled by tryWrapEscapingHelperUseCallback),
 *   - OR the binding's name isn't in `escapingHelperNames` (no wrap needed —
 *     the binding doesn't escape into any effect, directly or transitively).
 */
function tryWrapEscapingConstUseMemo(
  stmt: t.Statement,
  escapingHelperNames: Set<string>,
  ir: IRComponent,
  allHelperNames: Set<string>,
  collectors: { react: ReactImportCollector; runtime: RuntimeReactImportCollector },
): string | null {
  if (!t.isVariableDeclaration(stmt)) return null;
  if (stmt.kind !== 'const') return null;
  if (stmt.declarations.length !== 1) return null;
  const decl = stmt.declarations[0]!;
  if (!t.isIdentifier(decl.id)) return null;
  const init = decl.init;
  if (!init) return null;
  // Arrow/fn-expression inits are handled by tryWrapEscapingHelperUseCallback.
  if (t.isArrowFunctionExpression(init) || t.isFunctionExpression(init)) return null;
  const constName = decl.id.name;
  if (!escapingHelperNames.has(constName)) return null;
  // A primitive literal is the same value on every render: a plain const.
  if (isPrimitiveLiteral(init)) return null;

  collectors.react.add('useMemo');

  // Compute deps the same way useCallback wraps do — walk the initializer
  // for reactive references.
  const initDeps = computeHelperBodyDeps(init, ir, allHelperNames, constName);
  const depsLiteral = renderDepArrayWithIR(initDeps, ir);

  // Comments are NOT rendered here. This pass emits a hand-built STRING, so
  // Babel's comment-attachment machinery never runs on it — but so do its
  // three sibling wraps, and a comment BETWEEN two statements belongs to both
  // neighbours at once. Deciding locally, per-wrap, whether to print leading
  // and/or trailing is unwinnable: the same choice that saves a comment whose
  // other neighbour is silent (TipTap's `buildStarterKitConfig`) double-prints
  // one whose other neighbour speaks (MapLibre's DEFAULT_STYLE/PROGRAMMATIC).
  // Both failures were live in the shipped corpus simultaneously. The decision
  // therefore belongs to the ONE pass that can see both neighbours — the
  // block-wide ledger in the component-scope emission loop
  // (`takeUnprintedComments`), which prints every comment exactly once in
  // source order regardless of which wrap claims either side.
  return `const ${constName} = useMemo(${arrowBody(init)}, ${depsLiteral});`;
}

/** `5`, `'x'`, `true`, `null`, `-1`, a template literal without expressions. */
function isPrimitiveLiteral(node: t.Expression): boolean {
  if (
    t.isStringLiteral(node) ||
    t.isNumericLiteral(node) ||
    t.isBooleanLiteral(node) ||
    t.isNullLiteral(node) ||
    t.isBigIntLiteral(node)
  ) {
    return true;
  }
  if (t.isTemplateLiteral(node)) return node.expressions.length === 0;
  if (t.isUnaryExpression(node) && (node.operator === '-' || node.operator === '+')) {
    return t.isNumericLiteral(node.argument);
  }
  return false;
}

/**
 * Member-mutating instance methods. A call `X.<m>(...)` where `<m>` is one of
 * these MUTATES the instance `X` (rather than reading from it — `.has`/`.get`/
 * `.map`/`.size` are reads and deliberately excluded). Used by
 * `collectMutatedInstanceBinders` to distinguish a cross-render scratch binder
 * (must persist) from a read-only one.
 */
const MUTATING_INSTANCE_METHODS = new Set<string>([
  // Set / Map
  'add',
  'set',
  'delete',
  'clear',
  // Array
  'push',
  'pop',
  'shift',
  'unshift',
  'splice',
  'sort',
  'reverse',
  'fill',
  'copyWithin',
]);

/** A `new X()`, `[...]`, or `{...}` initializer — a freshly-built mutable instance. */
function isFreshMutableInstanceInit(init: t.Expression): boolean {
  return t.isNewExpression(init) || t.isArrayExpression(init) || t.isObjectExpression(init);
}

/** Root identifier name of a (possibly nested) MemberExpression: `X.a.b`/`X[k]` → `X`. */
function memberRootName(node: t.Node): string | null {
  let cur: t.Node = node;
  while (t.isMemberExpression(cur) || t.isOptionalMemberExpression(cur)) {
    cur = cur.object;
  }
  return t.isIdentifier(cur) ? cur.name : null;
}

/**
 * Phase 35 follow-up (feedback_react_const_mutinstance_not_stabilized) —
 * collect the names of top-level `const`/`let` binders whose initializer is a
 * freshly-constructed MUTABLE INSTANCE (`new X()`, `[...]`, `{...}`) AND which
 * are MEMBER-MUTATED somewhere in the component (`X.add(...)`, `X.set(...)`,
 * `X.push(...)`, `X.delete(...)`, `X[k] = …`, `X.foo++`, `delete X[k]`).
 *
 * Such a binder is cross-render scratch state in the author's setup-once mental
 * model: the 5 setup-once targets run `<script>` ONCE so the instance persists,
 * but React re-runs the component body every render, re-creating the instance
 * and silently resetting the state. CodeMirrorDemo's `const gutterSeen = new
 * Set()` dedupe guard is the canonical case — re-created every render →
 * `markGutterMount` always re-increments `$data` (the guard never deduplicates)
 * → render side-effect → re-render → infinite loop → 30s VR hang. Wrapping the
 * binder in `useMemo(() => init, [])` restores per-instance setup-once identity
 * (the const-analog of the reassigned-`let`→`useRef` hoist in `hoistModuleLet`,
 * but useMemo keeps the binder name so reads/mutations need no `.current`
 * rewrite).
 *
 * Conservatism, two gates:
 *   - init-shape: only `new`/array/object literals — a pure derived `const total
 *     = a + b` is never a fresh-instance init, so it is never frozen.
 *   - member-mutation: the binder must actually be mutated; a read-only fresh
 *     instance is left alone (its identity churn is harmless).
 *
 * `let` binders that are also REASSIGNED (`X = …`, a bare-identifier write) are
 * excluded — useMemo cannot model reassignment; those are the `hoistModuleLet`
 * → `useRef` case (already handled when they escape into a lifecycle hook).
 */
function collectMutatedInstanceBinders(program: t.File): Set<string> {
  // 1. Candidate binders: top-level single-name const/let with a fresh-instance init.
  const candidates = new Set<string>();
  for (const stmt of program.program.body) {
    if (!t.isVariableDeclaration(stmt)) continue;
    if (stmt.kind !== 'const' && stmt.kind !== 'let') continue;
    for (const d of stmt.declarations) {
      if (!t.isIdentifier(d.id)) continue;
      if (!d.init) continue;
      if (t.isArrowFunctionExpression(d.init) || t.isFunctionExpression(d.init)) continue;
      if (!isFreshMutableInstanceInit(d.init)) continue;
      candidates.add(d.id.name);
    }
  }
  if (candidates.size === 0) return candidates;

  // 2. Walk the whole program. Record member-mutations (→ mutated) and bare
  //    reassignments (→ reassigned, which disqualify a `let`).
  const mutated = new Set<string>();
  const reassigned = new Set<string>();
  traverse(program, {
    AssignmentExpression(path) {
      const left = path.node.left;
      if (t.isIdentifier(left)) {
        if (candidates.has(left.name)) reassigned.add(left.name);
        return;
      }
      if (t.isMemberExpression(left)) {
        const r = memberRootName(left);
        if (r && candidates.has(r)) mutated.add(r);
      }
    },
    UpdateExpression(path) {
      const arg = path.node.argument;
      if (t.isIdentifier(arg)) {
        if (candidates.has(arg.name)) reassigned.add(arg.name);
        return;
      }
      if (t.isMemberExpression(arg)) {
        const r = memberRootName(arg);
        if (r && candidates.has(r)) mutated.add(r);
      }
    },
    UnaryExpression(path) {
      if (path.node.operator !== 'delete') return;
      const arg = path.node.argument;
      if (t.isMemberExpression(arg)) {
        const r = memberRootName(arg);
        if (r && candidates.has(r)) mutated.add(r);
      }
    },
    CallExpression(path) {
      const callee = path.node.callee;
      if (!t.isMemberExpression(callee) || callee.computed) return;
      if (!t.isIdentifier(callee.property)) return;
      if (!MUTATING_INSTANCE_METHODS.has(callee.property.name)) return;
      if (!t.isIdentifier(callee.object)) return;
      if (candidates.has(callee.object.name)) mutated.add(callee.object.name);
    },
  });

  // Member-mutated AND not bare-reassigned (consts can never be reassigned).
  const result = new Set<string>();
  for (const name of mutated) {
    if (!reassigned.has(name)) result.add(name);
  }
  return result;
}

/**
 * Phase 35 follow-up — wrap a top-level member-mutated fresh-instance
 * `const`/`let X = init` in `useMemo(() => init, [])` so the instance is built
 * ONCE per component instance (setup-once parity). Companion detection lives in
 * `collectMutatedInstanceBinders`. Returns the rendered line, or null when the
 * binder isn't a stabilization target.
 *
 * Distinct from `tryWrapEscapingConstUseMemo`: that wraps a const that escapes
 * into a useEffect dep array, keyed on its real reactive deps (`[...initDeps]`).
 * This wraps cross-render MUTABLE STATE, which must NEVER be re-created — hence
 * the empty `[]` dep array regardless of what the init reads (matching the
 * setup-once targets, which capture init values once and never re-read them).
 * Runs FIRST in the loop so a binder that is both escaping and mutated gets the
 * stable `[]` identity.
 */
function tryWrapMutatedInstanceUseMemo(
  stmt: t.Statement,
  mutatedInstanceNames: ReadonlySet<string>,
  collectors: { react: ReactImportCollector; runtime: RuntimeReactImportCollector },
): string | null {
  if (!t.isVariableDeclaration(stmt)) return null;
  if (stmt.kind !== 'const' && stmt.kind !== 'let') return null;
  if (stmt.declarations.length !== 1) return null;
  const decl = stmt.declarations[0]!;
  if (!t.isIdentifier(decl.id)) return null;
  const init = decl.init;
  if (!init) return null;
  if (t.isArrowFunctionExpression(init) || t.isFunctionExpression(init)) return null;
  if (!mutatedInstanceNames.has(decl.id.name)) return null;

  collectors.react.add('useMemo');
  // Preserve an author declarator annotation (`const seen: Set<string> = …`):
  // `useMemo(() => new Set(), [])` would otherwise infer `Set<unknown>`.
  const declTypeSuffix = renderDeclaratorTypeSuffix(decl.id);
  return `const ${decl.id.name}${declTypeSuffix} = useMemo(${arrowBody(init)}, []);`;
}

/**
 * Quick 260828-uyn (Finding 1 of
 * `react-object-prop-stability-vs-lit-computed-getter.md`) — collect the free
 * bare identifiers an object/array literal cites, EXCLUDING identifiers bound
 * INSIDE the literal itself (method/arrow params, block locals) and
 * property-KEY / non-computed `.property` positions (never real reference
 * sites). Companion to `collectPureLiteralBinders`'s Gate 2.
 *
 * Mirrors `computeHelperBodyDeps`'s `isLocallyBound` technique: wrap `init`
 * in a synthetic top-level function so Babel's scope chain has nothing ABOVE
 * it to resolve against. A name the chain resolves locally is bound inside
 * the literal; anything else is FREE — either a genuine global (`Math`,
 * `console`) or a name bound at the top level of the REAL `cloned` program.
 * `collectPureLiteralBinders` tells those two apart by checking `free`
 * against the real top-level binder set.
 */
function collectFreeTopLevelIdentifiers(init: t.Expression): Set<string> {
  const free = new Set<string>();
  const wrappedFn = t.functionDeclaration(
    t.identifier('__rozie_pure_literal_probe'),
    [],
    t.blockStatement([t.expressionStatement(init)]),
    false,
    false,
  );
  const file = t.file(t.program([wrappedFn]));

  traverse(file, {
    Identifier(path) {
      const name = path.node.name;
      // Gate 1 (computeHelperBodyDeps) already classifies magic-accessor /
      // stable-identifier reads; a candidate only reaches Gate 2 once Gate 1
      // has returned zero deps, so these forms cannot be reactive here — skip
      // them the same way computeHelperBodyDeps does so they never masquerade
      // as an unresolved top-level reference.
      if (name === '$emit' || name === '$el') return;
      if (name === '$props' || name === '$data' || name === '$refs' || name === '$slots') return;
      if (name === 'props') return;

      if (
        (t.isMemberExpression(path.parent) || t.isOptionalMemberExpression(path.parent)) &&
        path.parent.property === path.node &&
        !path.parent.computed
      ) {
        return;
      }
      if (t.isVariableDeclarator(path.parent) && path.parent.id === path.node) return;
      if (
        t.isObjectProperty(path.parent) &&
        path.parent.key === path.node &&
        !path.parent.computed
      ) {
        return;
      }
      if (
        (t.isObjectMethod(path.parent) || t.isClassMethod(path.parent)) &&
        path.parent.key === path.node &&
        !path.parent.computed
      ) {
        return;
      }
      if (t.isFunctionDeclaration(path.parent) && path.parent.id === path.node) return;
      if (t.isFunctionExpression(path.parent) && path.parent.id === path.node) return;

      // Bound INSIDE the literal (method/arrow param, block local) — the
      // synthetic wrapper has nothing above it, so a resolved binding here
      // can only be local to the literal itself.
      if (path.scope.getBinding(name)) return;

      free.add(name);
    },
  });

  return free;
}

/**
 * Quick 260828-uyn — pre-scan for the THIRD `useMemo(…, [])` stabilization
 * class: top-level `const X = { … }` / `const X = [ … ]` initializers that
 * read nothing reactive and cite nothing unstable. Companion to
 * `collectMutatedInstanceBinders` (mutated fresh instances — cross-render
 * MUTABLE state) and `tryWrapEscapingConstUseMemo` (a const escaping into an
 * effect, keyed on its REAL reactive deps). This pass targets a PURE literal:
 * empty deps, `[]` regardless of whether the const escapes anywhere.
 *
 * Motivation: authors hoist a value to a top-level const specifically to get
 * referential stability. The five setup-once targets (Vue/Svelte setup body,
 * Angular/Lit class fields, Solid's once-run component function) build it
 * exactly once. React re-runs the whole component body every render, so a
 * plain `const PLUGINS = [dayGridPlugin]` silently gets a fresh identity on
 * every render — authors get the stability on five targets and silently do
 * not get it on React.
 *
 * Two gates, BOTH must pass:
 *
 *   GATE 1 (purity) — `computeHelperBodyDeps(init, ir, allHelperNames, name)`
 *   returns an EMPTY SignalRef[]. Reuses the SAME analyzer the escaping-const
 *   wrap already calls above; no second dep-computation is written.
 *
 *   GATE 2 (allowed-reference set — the ordering hazard) — `allHelperNames`
 *   contains ONLY arrow/function-expression consts and `function`
 *   declarations (built in the pre-scan above this point), so Gate 1 ALONE
 *   returns EMPTY for `const b = { inner: a }` where `a` is another
 *   top-level OBJECT const: a plain-object reference is invisible to
 *   `computeHelperBodyDeps` (it isn't a prop/data/computed/ref/helper name).
 *   Gate 2 walks the literal for free identifiers
 *   (`collectFreeTopLevelIdentifiers`) and rejects the candidate if any of
 *   them is bound at the top level of `cloned` and is NOT one of:
 *     1. a module-scope import binding (`importedNames`) — already
 *        partitioned out of `cloned.program.body` by `partitionUserImports`
 *        before this pre-scan runs, so this class is a defensive no-op
 *        today; kept for the contract's own documentation value and in case
 *        a future pass changes the partition order.
 *     2. a name in `hoistResult.hoisted` (`hoistedRefNames`) — a module-`let`
 *        already lowered to `useRef`, read as `X.current`. Same
 *        already-removed reasoning as (1): `hoistModuleLet` deletes the
 *        ORIGINAL `let` statement from `cloned.program.body`, so a hoisted
 *        name is never top-level-bound in `cloned` by the time this
 *        pre-scan runs.
 *     3. an `ir.refs` name (`refNames`) — stable per D-21b.
 *     4. an EARLIER literal already admitted to the returned set. Candidates
 *        are processed in declaration order, so a candidate may only cite
 *        earlier-admitted candidates — matching JS TDZ reality, no fixpoint
 *        iteration needed.
 *   Anything else top-level-bound in `cloned` — a `function` declaration, an
 *   arrow const, a non-hoisted `let`, a non-literal const, a destructured
 *   binder — is a BAIL. A name that resolves to NOTHING top-level-bound in
 *   `cloned` (a genuine global like `Math`/`console`, OR — per the
 *   already-removed notes above — a hoisted-ref/import name) is allowed by
 *   construction: it simply never appears in `topLevelBoundNames`.
 *
 * Why `useMemo(…, [])` and not module-scope hoisting: module scope would
 * share ONE object across ALL component instances; every other target
 * builds it per-instance. `useMemo(…, [])` is per-instance and stable, and
 * safe even if something later mutates the object.
 *
 * SCOPE FENCE (deliberate, this pass only): object/array literal
 * initializers ONLY. Arrow consts, `function` declarations, `NewExpression`
 * inits and scalars are each a different existing/deferred class — see
 * `.planning/todos/pending/react-object-prop-stability-vs-lit-computed-getter.md`
 * for the deferred arrow-function-helper remainder and its measurement.
 */
function collectPureLiteralBinders(
  cloned: t.File,
  ir: IRComponent,
  allHelperNames: Set<string>,
  hoistedRefNames: ReadonlySet<string>,
  importedNames: ReadonlySet<string>,
  lifecycleConsumedIndices: ReadonlySet<number>,
  watcherConsumedIndices: ReadonlySet<number>,
): Set<string> {
  const refNames = new Set(ir.refs.map((r) => r.name));

  // All names bound at the top level of `cloned` (post import-partition,
  // post module-let hoist) — function/class declarations and every
  // let/const/var declarator identifier, including destructured ones.
  const topLevelBoundNames = new Set<string>();
  for (const s of cloned.program.body) {
    if (t.isVariableDeclaration(s)) {
      for (const d of s.declarations) {
        for (const n of Object.keys(t.getBindingIdentifiers(d.id))) topLevelBoundNames.add(n);
      }
    } else if (t.isFunctionDeclaration(s) && s.id) {
      topLevelBoundNames.add(s.id.name);
    } else if (t.isClassDeclaration(s) && s.id) {
      topLevelBoundNames.add(s.id.name);
    }
  }

  const admitted = new Set<string>();

  for (let i = 0; i < cloned.program.body.length; i++) {
    if (lifecycleConsumedIndices.has(i)) continue;
    if (watcherConsumedIndices.has(i)) continue;
    const stmt = cloned.program.body[i]!;
    if (!t.isVariableDeclaration(stmt)) continue;
    if (stmt.kind !== 'const') continue;
    if (stmt.declarations.length !== 1) continue;
    const decl = stmt.declarations[0]!;
    if (!t.isIdentifier(decl.id)) continue;
    if (!decl.init) continue;
    // Detect the init shape after unwrapping any TS cast wrapper, so a
    // literal carrying an author cast (`{ … } as const`) is still
    // recognized. Rendering (tryWrapPureLiteralUseMemo) uses the ORIGINAL
    // `decl.init`, preserving the cast in the emitted memo body.
    const unwrappedInit = unwrapTsCast(decl.init);
    if (!t.isObjectExpression(unwrappedInit) && !t.isArrayExpression(unwrappedInit)) continue;
    const name = decl.id.name;

    // Gate 1 — purity. Walk the ORIGINAL (possibly cast-wrapped) init; a TS
    // cast node is a transparent single-child wrapper, so traversal reaches
    // the same reads either way.
    const deps = computeHelperBodyDeps(decl.init, ir, allHelperNames, name);
    if (deps.length > 0) continue;

    // Gate 2 — allowed-reference set.
    const free = collectFreeTopLevelIdentifiers(decl.init);
    let allReferencesAllowed = true;
    for (const ref of free) {
      if (!topLevelBoundNames.has(ref)) continue; // global, or already-removed import/hoisted-ref
      if (
        importedNames.has(ref) ||
        hoistedRefNames.has(ref) ||
        refNames.has(ref) ||
        admitted.has(ref)
      ) {
        continue;
      }
      allReferencesAllowed = false;
      break;
    }
    if (!allReferencesAllowed) continue;

    admitted.add(name);
  }

  return admitted;
}

/**
 * Quick 260828-uyn — render a list of comments as standalone `//`/`/* *\/`
 * lines, verbatim. A statement claimed by one of the emission loop's
 * `tryWrap*` passes is emitted as a hand-built STRING rather than generated
 * from AST, so @babel/generator never prints its comments and real author
 * documentation would silently vanish the moment a commented declaration
 * started qualifying for a wrap (first observed on `MapLibre.rozie`'s
 * `PROGRAMMATIC` and `TipTap.rozie`'s `STARTERKIT_COLLISION_MAP`).
 *
 * Quick 260829-j18 — the CALLER decides which comments reach here. Every
 * wrap now routes through the emission loop's `pushWrapped`, which feeds this
 * only the comments the block ledger has not already spent
 * (`takeUnprintedComments`); passing a raw `stmt.leadingComments` would
 * reintroduce the double-print this function's callers used to cause.
 *
 * Deliberately hand-formats each comment on its own line rather than
 * attaching the original `t.Comment` nodes to a synthetic AST node and
 * calling `genCode` on it: @babel/generator's comment placement leans on the
 * commented node's `.loc` to decide spacing, and a synthetic node (no
 * `.loc`, matching every other synthetic wrap in this file) prints a
 * trailing comment squashed onto the statement's own line instead of below
 * it.
 */
function renderStatementComments(comments: readonly t.Comment[] | null | undefined): string | null {
  if (!comments || comments.length === 0) return null;
  return comments
    .map((c) => (c.type === 'CommentLine' ? `//${c.value}` : `/*${c.value}*/`))
    .join('\n');
}

/**
 * Quick 260829-j18 — take the comments in `comments` that this block has not
 * printed yet, recording them as printed.
 *
 * This is the whole mechanism behind the component-scope loop's
 * exactly-once guarantee. The loop walks statements in SOURCE ORDER and asks
 * for each statement's leading comments, then its trailing comments; a
 * comment shared between statement N (as trailing) and statement N+1 (as
 * leading) is therefore claimed by whichever position comes first in that
 * walk — N's trailing — and skipped at N+1. No pass has to know or care what
 * claimed its neighbour.
 *
 * Mirrors the single-dedup-set precedent `genBlockInner` and
 * `genImportsBlock` already set for their own scopes; the loop cannot reuse
 * their trick (one `generate()` call for the whole block) because most of its
 * statements are emitted as hand-built strings, not generated from AST.
 *
 * The ledger keys on OBJECT IDENTITY (a `WeakSet`), not on a derived
 * `start`/`end` key. Babel attaches the very same `t.Comment` object to both
 * neighbours of the gap it sits in, so identity is exact. Source offsets are
 * NOT: a `<script src>` partial (`.rzts`/`.rzjs`) is parsed as its own file
 * and its comment offsets are relative to THAT file, so a partial comment and
 * an unrelated host comment can share a byte range and an offset-keyed ledger
 * silently swallows the second one. `dist-parity`'s partial-vs-inline
 * byte-identity cells (Phase 56-R8 / R11) catch exactly that, and did.
 */
function takeUnprintedComments(
  comments: readonly t.Comment[] | null | undefined,
  printed: WeakSet<t.Comment>,
): t.Comment[] {
  if (!comments || comments.length === 0) return [];
  const fresh: t.Comment[] = [];
  for (const c of comments) {
    if (printed.has(c)) continue;
    printed.add(c);
    fresh.push(c);
  }
  return fresh;
}

/**
 * Quick 260829-j18 — the ledger's counterpart for the loop's `genCode`
 * fallthrough, where @babel/generator (not `renderStatementComments`) does
 * the printing.
 *
 * Returns a SHALLOW COPY of `stmt` with any already-printed comment removed
 * from its `leadingComments`/`trailingComments`, and records whatever remains
 * as printed. A copy rather than a mutation because `stmt` is the real IR
 * node: the loop also pushes it onto `mappableStmts` for source-map
 * generation, and other passes read it afterwards. Only the two comment
 * arrays differ, which is all @babel/generator consults for comment output.
 */
function withCommentLedger<T extends t.Statement>(stmt: T, printed: WeakSet<t.Comment>): T {
  const leadingComments = takeUnprintedComments(stmt.leadingComments, printed);
  const trailingComments = takeUnprintedComments(stmt.trailingComments, printed);
  return { ...stmt, leadingComments, trailingComments };
}

/**
 * Quick 260828-uyn — wrap a top-level pure object/array literal `const X =
 * init` in `useMemo(() => init, [])` so it is constructed ONCE per component
 * instance (setup-once parity with the other five targets). Candidate
 * detection lives in `collectPureLiteralBinders`. Returns the rendered line,
 * or null when the binder isn't a stabilization target.
 *
 * Distinct from the two existing `useMemo` wraps: `tryWrapMutatedInstance
 * UseMemo` targets cross-render MUTABLE state (member-mutated fresh
 * instances); `tryWrapEscapingConstUseMemo` targets a const that escapes
 * into an effect, keyed on the const's REAL reactive deps. This pass targets
 * a PURE literal that reads nothing reactive at all — always `[]`.
 */
function tryWrapPureLiteralUseMemo(
  stmt: t.Statement,
  pureLiteralNames: ReadonlySet<string>,
  collectors: { react: ReactImportCollector; runtime: RuntimeReactImportCollector },
): string | null {
  if (!t.isVariableDeclaration(stmt)) return null;
  if (stmt.kind !== 'const') return null;
  if (stmt.declarations.length !== 1) return null;
  const decl = stmt.declarations[0]!;
  if (!t.isIdentifier(decl.id)) return null;
  const init = decl.init;
  if (!init) return null;
  if (!pureLiteralNames.has(decl.id.name)) return null;

  collectors.react.add('useMemo');
  // Preserve an author declarator annotation, same rationale as the sibling
  // mutated-instance wrap.
  const declTypeSuffix = renderDeclaratorTypeSuffix(decl.id);
  // Comment rendering is the emission loop's job, not this pass's — see the
  // note in `tryWrapEscapingConstUseMemo` for why a per-wrap decision cannot
  // be right for both neighbours of a shared comment.
  return `const ${decl.id.name}${declTypeSuffix} = useMemo(${arrowBody(init)}, []);`;
}

/**
 * Find all distinct `props.onX` names that appear in CALL position inside
 * `body`. Returns the set of names (without the `on` prefix? no — keep raw
 * since the destructure binds the same name, e.g. `const { onClose } = props`).
 *
 * Only names that are KNOWN prop names (declared in the IR's `emits` array
 * via the auto-synthesized `onX` form) are eligible. We discover them by
 * looking for any MemberExpression `props.X` where X is the callee of a
 * CallExpression — that's the lint-triggering shape.
 */
function collectPropsCallsToDestructure(body: t.Node): Set<string> {
  const names = new Set<string>();
  const wrapped: t.BlockStatement = t.isBlockStatement(body)
    ? body
    : t.blockStatement([t.expressionStatement(body as t.Expression)]);
  const file = t.file(
    t.program([t.functionDeclaration(t.identifier('__h'), [], wrapped, false, false)]),
  );

  traverse(file, {
    CallExpression(path) {
      const callee = path.node.callee;
      if (!t.isMemberExpression(callee)) return;
      if (callee.computed) return;
      if (!t.isIdentifier(callee.object) || callee.object.name !== 'props') return;
      if (!t.isIdentifier(callee.property)) return;
      names.add(callee.property.name);
    },
  });
  return names;
}

/**
 * ITEM-1 (Phase 46) — pre-scan: for an escaping-helper statement, return the
 * set of `props.X` call-names it would destructure to a `_rozieProp_X` local
 * (the SAME `collectPropsCallsToDestructure` set used by the wrap). Returns an
 * empty set for any statement that is not an escaping-helper arrow/fn const.
 * Used to compute the cross-helper duplicate set BEFORE the wrap loop runs.
 */
function escapingHelperDestructureNames(
  stmt: t.Statement,
  escapingHelperNames: Set<string>,
): Set<string> {
  if (!t.isVariableDeclaration(stmt)) return new Set();
  if (stmt.declarations.length !== 1) return new Set();
  const decl = stmt.declarations[0]!;
  if (!t.isIdentifier(decl.id)) return new Set();
  const init = decl.init;
  if (!init) return new Set();
  if (!t.isArrowFunctionExpression(init) && !t.isFunctionExpression(init)) {
    return new Set();
  }
  if (!escapingHelperNames.has(decl.id.name)) return new Set();
  return collectPropsCallsToDestructure(init.body);
}

/**
 * Replace every `props.X` MemberExpression where X is a key of `renameMap`
 * with a bare Identifier of the mapped name. Returns a CLONED node (input
 * is not mutated).
 */
function rewritePropsToBareLocals(node: t.Node, renameMap: Map<string, string>): t.Node {
  const cloned = t.cloneNode(node, true, false);
  const file = t.file(t.program([t.expressionStatement(cloned as t.Expression)]));

  traverse(file, {
    MemberExpression(path) {
      const n = path.node;
      if (n.computed) return;
      if (!t.isIdentifier(n.object) || n.object.name !== 'props') return;
      if (!t.isIdentifier(n.property)) return;
      const renamed = renameMap.get(n.property.name);
      if (!renamed) return;
      path.replaceWith(t.identifier(renamed));
    },
  });
  return cloned;
}

/**
 * Plan 07.7 follow-up — rewrite watched-prop reads inside a lifecycle hook
 * body to stable-ref `.current` reads, returning the rewritten cloned node.
 *
 * For each prop X with a sibling `$watch(() => $props.X, ...)` declaration,
 * any read of X inside the lifecycle setup/cleanup body — either as a bare
 * `<X>` Identifier (model-bound props post-rewrite) or as a `props.<X>`
 * MemberExpression (non-model props post-rewrite) — is replaced with a
 * MemberExpression `_<X>Ref.current`. The caller is responsible for
 * declaring the matching `const _<X>Ref = useRef(<reactIdent>); _<X>Ref.current = <reactIdent>;`
 * lines in `hookSection`.
 *
 * Why? The React useEffect's exhaustive-deps lint rule (D-62 floor — no
 * eslint-disable) requires every identifier READ inside the callback to
 * appear in the dep array. For the "engine wrapper" pattern (FullCalendar /
 * AG-Grid / Swiper / Flatpickr — Vue/Svelte-flavored module-let mutators
 * read from `$onMount`) we ALSO need the watched prop OUT of the dep array
 * (otherwise the engine destroy + recreate cycle thrashes portal trees on
 * every consumer render). Rewriting the read to `_<X>Ref.current` satisfies
 * both constraints simultaneously: the body now reads from the stable ref
 * (no lint warning), and the dep array can drop `props.<X>` / `<X>` (no
 * re-mount cycle). The watcher itself handles reactive updates for X.
 *
 * Identifier-rewrite safety: skips
 *   - property keys of MemberExpressions (e.g., `obj.X` — X is a key, not a ref)
 *   - ObjectProperty keys (non-shorthand `{X: ...}` — X is a key)
 *   - VariableDeclarator id positions (`let X = ...` — X is a binding)
 *   - Function param positions (`(X) => ...` — X is a binding)
 *   - Function declaration names
 *   - Import / export specifier slots
 *   - Label identifiers
 *
 * BlockStatement bodies and Expression bodies are both supported.
 */
function rewriteWatchedPropReads(
  bodyClone: t.Expression | t.BlockStatement,
  watchedModelProps: ReadonlySet<string>,
  watchedNonModelProps: ReadonlySet<string>,
): t.Expression | t.BlockStatement {
  // Wrap into a Program-rooted file so we can traverse with scope.
  const programStmts: t.Statement[] = t.isBlockStatement(bodyClone)
    ? bodyClone.body
    : [t.expressionStatement(bodyClone as t.Expression)];
  const file = t.file(t.program(programStmts));

  // Identifiers we MANUFACTURED as the `object` of a freshly-built
  // `_<X>Ref.current` MemberExpression — visiting them would re-rewrite
  // and produce `_<X>Ref.current.current`. Tracked via WeakSet keyed on
  // node identity (same pattern as hoistModuleLet).
  const synthesizedIdentifiers = new WeakSet<t.Node>();

  traverse(file, {
    MemberExpression(path: NodePath<t.MemberExpression>) {
      // Match `props.<X>` where X is a watched non-model prop.
      const obj = path.node.object;
      const prop = path.node.property;
      if (path.node.computed) return;
      if (!t.isIdentifier(obj) || obj.name !== 'props') return;
      if (!t.isIdentifier(prop)) return;
      if (!watchedNonModelProps.has(prop.name)) return;
      const refIdent = t.identifier(`_${prop.name}Ref`);
      synthesizedIdentifiers.add(refIdent);
      path.replaceWith(t.memberExpression(refIdent, t.identifier('current')));
      path.skip();
    },
    Identifier(path: NodePath<t.Identifier>) {
      if (synthesizedIdentifiers.has(path.node)) return;
      const name = path.node.name;
      if (!watchedModelProps.has(name)) return;
      // Quick 260829-8lz — same shadow-rewrite gap as `findRefsInBody`'s
      // discovery walk (this function's REWRITE counterpart): a name locally
      // declared inside the body being rewritten HAS a binding in this
      // Program-rooted synthetic scope; the outer reactive name does not.
      // `path.scope.getBinding(name)` is the same "correct, machinery-free
      // shadow test" already documented for `rewriteMountHelperCalls`'s D-11.
      if (path.scope.getBinding(name)) return;
      const parent = path.parent;
      // Skip property positions of MemberExpressions: `obj.X` — X is a property,
      // not a real reference.
      if (
        (t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent)) &&
        parent.property === path.node &&
        !parent.computed
      ) {
        return;
      }
      // Skip ObjectProperty key positions (non-shorthand).
      if (t.isObjectProperty(parent) && parent.key === path.node && !parent.shorthand) {
        return;
      }
      // Skip declaration-id positions.
      if (t.isVariableDeclarator(parent) && parent.id === path.node) return;
      if (t.isFunctionDeclaration(parent) && parent.id === path.node) return;
      if (t.isFunction(parent) && parent.params.includes(path.node)) return;
      if (t.isImportSpecifier(parent) || t.isImportDefaultSpecifier(parent)) return;
      if (t.isExportSpecifier(parent)) return;
      if (t.isLabeledStatement(parent) && parent.label === path.node) return;
      // Skip identifiers nested ANYWHERE inside a binding pattern (e.g.,
      // destructuring on the LHS of an assignment or in a function param).
      let p: NodePath | null = path.parentPath;
      while (p) {
        if (t.isObjectPattern(p.node) || t.isArrayPattern(p.node)) {
          // We're inside a destructure binding — skip rewrite.
          return;
        }
        // Stop early at function boundaries (param-list patterns are caught
        // by the above; function bodies are normal scope).
        if (t.isFunction(p.node) || t.isBlockStatement(p.node) || t.isProgram(p.node)) break;
        p = p.parentPath;
      }
      // Rewrite to `_<name>Ref.current`.
      const refIdent = t.identifier(`_${name}Ref`);
      synthesizedIdentifiers.add(refIdent);
      path.replaceWith(t.memberExpression(refIdent, t.identifier('current')));
    },
  });

  // Reassemble — file.program.body now contains the rewritten Program body.
  if (t.isBlockStatement(bodyClone)) {
    return t.blockStatement(file.program.body);
  }
  // Expression body: pop the single ExpressionStatement.
  const stmt = file.program.body[0];
  if (stmt && t.isExpressionStatement(stmt)) {
    return stmt.expression;
  }
  // Defensive fallback (shouldn't happen for well-formed input).
  return bodyClone;
}

/**
 * Quick 260803-w7b seam 3 — rewrite `<H>(...)` to `_<H>Ref.current(...)` for
 * every eligible top-level helper `H` called lexically inside a MOUNT-phase
 * lifecycle body.
 *
 * A mount hook lowers to a `[]`-dep `useEffect` by contract (see the `depsArr`
 * ternary in the lifecycle loop), so a closure created inside it captures the
 * FIRST render's `H` and calls it forever — and `H`, being
 * `useCallback(fn, [<reactive deps>])`, closes over the first render's props /
 * state. Routing the CALL through a synced ref (`_<H>Ref.current = <H>` is
 * re-assigned on every render) makes the mount closure invoke the CURRENT
 * instance while leaving every other consumer of `H`'s identity — `$watch`
 * getter deps, listener deps, sibling helpers' `useCallback` deps, render-scope
 * JSX — completely untouched. That is the whole point of D-01: this changes
 * exactly one thing, which instance the mount closure invokes.
 *
 * Deliberately narrow, mirroring `rewriteWatchedPropReads` above:
 *   - CALL positions only (D-03). A VALUE-position reference
 *     (`addEventListener('x', H)`) has the same defect, but the only fix is a
 *     wrapper `(...a) => _HRef.current(...a)`, which mints a NEW function
 *     identity and breaks the paired `removeEventListener(H)`. Rewriting the
 *     bare identifier to `_HRef.current` would be WORSE than doing nothing (it
 *     snapshots the current instance at registration time while adding bytes).
 *     Filed to the emitter-hardening backlog.
 *   - Plain non-computed `Identifier` callees only. `OptionalCallExpression`
 *     (`H?.()`) is a different node shape and does not occur in the corpus.
 *   - Locally-shadowed names are skipped (D-11). Because we traverse a
 *     synthetic Program built from the BODY, a locally-declared name HAS a
 *     binding in that scope while a real top-level helper does NOT — so
 *     `path.scope.getBinding(name)` is a correct, machinery-free shadow test.
 *
 * `residual` collects every reference to an eligible helper that SURVIVES in a
 * non-property, non-binding position (i.e. the D-03 value positions). It is the
 * input to the D-07 dep filter: a closure dep may only be dropped when the
 * helper has zero residual references, otherwise the emitted
 * `eslint-disable-line` would flip from unused-directive to missing-dep.
 */
/**
 * Quick 260806-w00 seam 4, D-03/D-04 — shared "is this Identifier reference a
 * VALUE position" predicate. A value position is any reference that is NOT a
 * declaration/binding site (variable declarator id, function-decl id, param,
 * import/export specifier, labeled-statement label), NOT a non-computed
 * member-property / shorthand-object-key slot, and NOT the callee of a call
 * we've already rewritten. This is the exact skip ladder
 * `rewriteMountHelperCalls`'s `Identifier` visitor used to inline for
 * "residual" classification; it is now factored out so the value-position
 * REWRITE (this function) and the D-04 pairing-safety CENSUS
 * (`collectHelperValuePositions`) share ONE definition and cannot diverge.
 */
function isHelperIdentifierValuePosition(path: NodePath<t.Identifier>): boolean {
  const parent = path.parent;
  if (t.isCallExpression(parent) && parent.callee === path.node) return false;
  if (
    (t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent)) &&
    parent.property === path.node &&
    !parent.computed
  ) {
    return false;
  }
  // The KEY slot of an ObjectProperty is NEVER a value position — not even
  // when shorthand (`{ helperName }`). For a shorthand property, `key` and
  // `value` are DISTINCT node objects with the same name, so this check
  // (identity comparison) correctly excludes only the key-side occurrence;
  // the value-side occurrence still passes through and may be rewritten
  // (see `rewriteMountHelperCalls`'s Identifier visitor for the
  // shorthand-to-explicit conversion that keeps the PROPERTY NAME intact).
  if (t.isObjectProperty(parent) && parent.key === path.node) return false;
  if (t.isVariableDeclarator(parent) && parent.id === path.node) return false;
  if (t.isFunctionDeclaration(parent) && parent.id === path.node) return false;
  if (t.isFunction(parent) && parent.params.includes(path.node)) return false;
  if (t.isImportSpecifier(parent) || t.isImportDefaultSpecifier(parent)) return false;
  if (t.isExportSpecifier(parent)) return false;
  if (t.isLabeledStatement(parent) && parent.label === path.node) return false;
  return true;
}

/**
 * Quick 260806-w00 seam 4, D-04 — non-mutating census of which eligible
 * helpers appear in a VALUE position (per `isHelperIdentifierValuePosition`)
 * inside a given lifecycle/watcher body. Used to build the pairing-safety
 * map BEFORE any rewrite runs, so eligibility for one hook can be decided by
 * looking at every OTHER hook/watcher without perturbing them.
 */
function collectHelperValuePositions(
  bodyNode: t.Expression | t.BlockStatement,
  eligibleHelpers: ReadonlySet<string>,
): Set<string> {
  const found = new Set<string>();
  if (eligibleHelpers.size === 0) return found;
  const programStmts: t.Statement[] = t.isBlockStatement(bodyNode)
    ? bodyNode.body
    : [t.expressionStatement(bodyNode as t.Expression)];
  const file = t.file(t.program(programStmts));
  traverse(file, {
    Identifier(path: NodePath<t.Identifier>) {
      const name = path.node.name;
      if (!eligibleHelpers.has(name)) return;
      // D-11 shadow guard parity — a locally-shadowed name is a different
      // binding, not a reference to the top-level helper.
      if (path.scope.getBinding(name)) return;
      if (!isHelperIdentifierValuePosition(path)) return;
      found.add(name);
    },
  });
  return found;
}

function rewriteMountHelperCalls(
  bodyClone: t.Expression | t.BlockStatement,
  eligibleHelpers: ReadonlySet<string>,
  wrappableHelpers: ReadonlySet<string> = new Set(),
): {
  node: t.Expression | t.BlockStatement;
  rewritten: Set<string>;
  residual: Set<string>;
  /**
   * Quick 260806-w00 seam 4 (D-01/D-03) — helper names whose VALUE-position
   * reference(s) in THIS body were replaced with the stable wrapper ident
   * (`_<H>Stable`). Disjoint in effect from `residual`: a wrapped reference
   * no longer needs the bare identifier to survive, so it does NOT count
   * toward the D-07 "keep the dep" test.
   */
  wrapped: Set<string>;
} {
  const rewritten = new Set<string>();
  const residual = new Set<string>();
  const wrapped = new Set<string>();
  if (eligibleHelpers.size === 0) return { node: bodyClone, rewritten, residual, wrapped };

  // Wrap into a Program-rooted file so we can traverse WITH SCOPE — the shadow
  // test depends on it.
  const programStmts: t.Statement[] = t.isBlockStatement(bodyClone)
    ? bodyClone.body
    : [t.expressionStatement(bodyClone as t.Expression)];
  const file = t.file(t.program(programStmts));

  // Identifiers we MANUFACTURED as the `object` of a freshly-built
  // `_<H>Ref.current` MemberExpression, or as a freshly-built `_<H>Stable`
  // wrapper reference — visiting them would mis-classify them as residual
  // references. Tracked via WeakSet keyed on node identity (same pattern as
  // `rewriteWatchedPropReads` / `hoistModuleLet`).
  const synthesizedIdentifiers = new WeakSet<t.Node>();

  traverse(file, {
    CallExpression(path: NodePath<t.CallExpression>) {
      const callee = path.node.callee;
      if (!t.isIdentifier(callee)) return;
      const name = callee.name;
      if (!eligibleHelpers.has(name)) return;
      // D-11 shadow guard — a binding resolvable from this scope means the name
      // refers to a LOCAL declaration, not the top-level helper.
      if (path.scope.getBinding(name)) return;
      const refIdent = t.identifier(`_${name}Ref`);
      synthesizedIdentifiers.add(refIdent);
      path.node.callee = t.memberExpression(refIdent, t.identifier('current'));
      rewritten.add(name);
    },
    Identifier(path: NodePath<t.Identifier>) {
      if (synthesizedIdentifiers.has(path.node)) return;
      const name = path.node.name;
      if (!eligibleHelpers.has(name)) return;
      // D-11 shadow guard — a binding resolvable from this scope means the name
      // refers to a LOCAL declaration, not the top-level helper.
      if (path.scope.getBinding(name)) return;
      if (!isHelperIdentifierValuePosition(path)) return;
      // Quick 260806-w00 seam 4 (D-01/D-03) — a genuine value-position
      // reference. Pairing-safe + collision-clean helpers route through the
      // ONE stable wrapper minted for this hook (D-02); everything else
      // stays residual exactly as before this seam.
      if (wrappableHelpers.has(name)) {
        const wrapperIdent = t.identifier(`_${name}Stable`);
        synthesizedIdentifiers.add(wrapperIdent);
        // Shorthand-object-property safety: `{ handlePaste }` has a VALUE
        // slot (this node) whose identifier name doubles as the PROPERTY
        // NAME. Naively replacing the value would leave `shorthand: true`
        // pointing at a value whose name no longer matches the key, which
        // @babel/generator resolves unpredictably across versions — and
        // downstream consumers that spread this object (e.g. ProseMirror's
        // `editorProps` reading `handlePaste`/`handleDrop` by exact name)
        // would silently stop receiving the callback. Force the property to
        // its EXPLICIT `key: value` form first so the property NAME survives
        // untouched and only the VALUE reference is indirected.
        const parent = path.parent;
        if (t.isObjectProperty(parent) && parent.value === path.node && parent.shorthand) {
          parent.shorthand = false;
        }
        path.replaceWith(wrapperIdent);
        wrapped.add(name);
        return;
      }
      residual.add(name);
    },
  });

  // Reassemble — file.program.body now contains the rewritten Program body.
  let node: t.Expression | t.BlockStatement = bodyClone;
  if (t.isBlockStatement(bodyClone)) {
    node = t.blockStatement(file.program.body);
  } else {
    const stmt = file.program.body[0];
    if (stmt && t.isExpressionStatement(stmt)) node = stmt.expression;
  }
  return { node, rewritten, residual, wrapped };
}

function tryHoistArrowToFunction(stmt: t.Statement): t.Statement | null {
  if (!t.isVariableDeclaration(stmt)) return null;
  if (stmt.declarations.length !== 1) return null;
  const decl = stmt.declarations[0]!;
  if (!t.isIdentifier(decl.id)) return null;
  const init = decl.init;
  if (!init) return null;
  if (!t.isArrowFunctionExpression(init) && !t.isFunctionExpression(init)) return null;

  // Only hoist `const`/`let` (not destructuring, not multi-decl). The runtime
  // semantics of `function name() {}` declarations match `const name = () => {}`
  // for our use case (plain top-level helpers).
  // Skip if the arrow body is an Expression but contains TS type assertion or
  // similar — let it fall through unhoisted.

  const body: t.BlockStatement = t.isBlockStatement(init.body)
    ? init.body
    : t.blockStatement([t.returnStatement(init.body)]);

  const params = init.params.filter(
    (p): p is t.Identifier | t.Pattern | t.RestElement =>
      t.isIdentifier(p) ||
      t.isRestElement(p) ||
      t.isAssignmentPattern(p) ||
      t.isObjectPattern(p) ||
      t.isArrayPattern(p),
  );

  // Phase 09 rebuild-site audit (Pattern 4 / Pitfall 3): `params` is passed by
  // reference, so each param's `typeAnnotation` survives verbatim into output.
  // `t.functionDeclaration` has no `returnType` / `typeParameters` parameters —
  // those fields are NOT carried from `init`. The locked Phase 09 TS surface
  // (annotations on declarations/params/catch + interface/type + import type)
  // excludes explicit return types and generic functions, so the drop is in
  // scope; a future maintainer adding return-type / generic support must
  // copy `init.returnType` / `init.typeParameters` onto `fn` here.
  const fn = t.functionDeclaration(decl.id, params, body, false, init.async ?? false);
  // WR-01 ROOT CAUSE 2 — `function f() {}` cannot carry a type annotation on
  // its `id`, so hoisting `const f: (e: MouseEvent) => void = (e) => {…}` would
  // drop the author's declarator annotation. Re-project the declarator's
  // function-type onto the hoisted FunctionDeclaration's params + returnType so
  // the author's types survive (and the hoist — which fixes a real TDZ — is
  // preserved). `init`'s OWN returnType/typeParameters are also carried so a
  // future return-type/generics surface expansion is covered.
  reprojectDeclaratorFunctionType(decl.id, init, fn);
  // Quick task 260830-fwb — inherit the original statement's `loc` and attached
  // comments onto the synthetic FunctionDeclaration. Without this the rebuilt
  // node has no source position, so @babel/generator drops every user `<script>`
  // comment attached to the declaration and falls back to default blank-line
  // spacing. Solid's identically named `tryHoistArrowToFunction` has always
  // ended this way and loses no comments at all.
  //
  // This is HALF the mechanism. On its own it breaks partial-vs-inline
  // byte-identity: an inline host keeps such a comment via the declaration's own
  // `leadingComments`, while a `<script src>` partial-inlined host carries it
  // ONLY as the preceding statement's `trailingComments` — and when that
  // preceding statement is a hoisted module-`let`, it is deleted. See the
  // trailing-comment re-home in `rewrite/hoistModuleLet.ts`, which closes that
  // side; the two must ship together.
  return t.inherits(fn, stmt);
}

/**
 * WR-01 ROOT CAUSE 2 — re-project an author function-type annotation written
 * on a `VariableDeclarator` `id` (`const f: (e: E) => R = …`) onto a rebuilt
 * `FunctionDeclaration` (which has no annotatable `id`). Each declarator-type
 * parameter type is copied onto the matching positional param of `fn`; the
 * declarator-type return type becomes `fn.returnType`.
 *
 * Idempotent / conservative: only fills a param that has NO `typeAnnotation`
 * already (a directly-typed param wins), and only when `id.typeAnnotation` is
 * genuinely a `TSFunctionType`. `init`'s own `returnType`/`typeParameters`
 * (rare on an arrow but legal) are carried first so nothing is lost.
 */
function reprojectDeclaratorFunctionType(
  id: t.Identifier,
  init: t.ArrowFunctionExpression | t.FunctionExpression,
  fn: t.FunctionDeclaration,
): void {
  // Carry the arrow's own type metadata (defensive — usually absent).
  if (init.returnType) fn.returnType = init.returnType;
  if (init.typeParameters && !t.isNoop(init.typeParameters)) {
    fn.typeParameters = init.typeParameters;
  }
  const ann = id.typeAnnotation;
  if (!ann || !t.isTSTypeAnnotation(ann)) return;
  const fnType = ann.typeAnnotation;
  if (!t.isTSFunctionType(fnType)) return;
  // Return type: declarator wins only when the arrow didn't declare its own.
  if (!fn.returnType && fnType.typeAnnotation) {
    fn.returnType = fnType.typeAnnotation;
  }
  // Param types: positional copy onto bare params.
  const declParams = fnType.parameters;
  for (let i = 0; i < fn.params.length && i < declParams.length; i++) {
    const target = fn.params[i]!;
    const sourceParam = declParams[i]!;
    const sourceAnn =
      t.isIdentifier(sourceParam) || t.isRestElement(sourceParam)
        ? sourceParam.typeAnnotation
        : undefined;
    if (!sourceAnn || !t.isTSTypeAnnotation(sourceAnn)) continue;
    if (
      (t.isIdentifier(target) ||
        t.isObjectPattern(target) ||
        t.isArrayPattern(target) ||
        t.isRestElement(target)) &&
      !target.typeAnnotation
    ) {
      target.typeAnnotation = t.cloneNode(sourceAnn, true);
    }
  }
}

function capitalize(name: string): string {
  if (name.length === 0) return name;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Quick 260622-siv — GATE 4 for the setup-once seed fold. Returns true when
 * `arg` contains a REFERENCED bare identifier whose name is a render-time
 * `useState` local (`ir.state` name). Section 5c declares states in `ir.state`
 * order, so folding a seed that reads ANOTHER state local into that state's
 * `useState(() => …)` initializer would hit a render-time TDZ (`setA(b + 1)`
 * where `b`'s `useState` is declared later). `props.X` member reads are NOT
 * referenced identifiers for `X` and are always safe.
 */
function argReadsStateLocal(arg: t.Expression, stateLocalNames: Set<string>): boolean {
  if (stateLocalNames.size === 0) return false;
  let reads = false;
  const wrapped = t.file(
    t.program([
      t.functionDeclaration(
        t.identifier('__seedProbe'),
        [],
        t.blockStatement([t.returnStatement(arg)]),
        false,
        false,
      ),
    ]),
  );
  traverse(wrapped, {
    Identifier(path) {
      if (!path.isReferencedIdentifier()) return;
      if (stateLocalNames.has(path.node.name)) reads = true;
    },
  });
  return reads;
}

/** Render a PropTypeAnnotation as a TS type string. Mirrors emitPropsInterface. */
function renderType(ann: PropTypeAnnotation): string {
  if (ann.kind === 'identifier') {
    switch (ann.name) {
      case 'Number':
        return 'number';
      case 'String':
        return 'string';
      case 'Boolean':
        return 'boolean';
      case 'Array':
        return 'any[]';
      case 'Object':
        return 'Record<string, any>';
      case 'Function':
        return '(...args: any[]) => any';
      default:
        return ann.name;
    }
  }
  if (ann.kind === 'union')
    // A function-type member MUST be parenthesized inside a union — `string | (...) => x`
    // is ambiguous/invalid TS (the arrow binds the whole union); `string | ((...) => x)` is
    // correct. Only function members need wrapping.
    return ann.members
      .map((m) => {
        const r = renderType(m);
        const isFn =
          (m.kind === 'identifier' && m.name === 'Function') ||
          (m.kind === 'literal' && m.value === 'function');
        return isFn ? `(${r})` : r;
      })
      .join(' | ');
  if (ann.kind === 'literal') {
    if (ann.value === 'array') return 'any[]';
    if (ann.value === 'object') return 'Record<string, any>';
    if (ann.value === 'function') return '(...args: any[]) => any';
    return ann.value;
  }
  return 'unknown';
}

/**
 * 260521-oao — builtin zero-value for a prop type, used as the
 * `useControllableState` `defaultValue` seed for a no-default model prop. A
 * custom (non-builtin) identifier type has no synthesizable zero — fall back
 * to `undefined as unknown as <T>` so the option still typechecks (the seed
 * is unobserved for a required model prop, which is always controlled).
 */
function zeroValueFor(ann: PropTypeAnnotation, prop?: Pick<PropDecl, 'typeAnnotation' | 'tsType'>): string {
  if (ann.kind === 'identifier') {
    switch (ann.name) {
      case 'Number':
        return '0';
      case 'String':
        return "''";
      case 'Boolean':
        return 'false';
      case 'Array':
        return '[]';
      case 'Object':
        return '{}';
      case 'Function':
        return 'null';
    }
  }
  if (ann.kind === 'literal') {
    if (ann.value === 'number') return '0';
    if (ann.value === 'string') return "''";
    if (ann.value === 'boolean') return 'false';
    if (ann.value === 'array') return '[]';
    if (ann.value === 'object') return '{}';
    if (ann.value === 'function') return 'null';
  }
  return `undefined as unknown as ${prop ? renderPropStaticType(prop, renderType) : renderType(ann)}`;
}

/**
 * For the merged `props` const's intersection-type override: render the prop's
 * TS type WITHOUT the `?` optional marker. Used to narrow defaulted props from
 * `step?: number` (interface) to `step: number` (in the merged const), so
 * downstream `props.step` reads don't fire TS18048. See 5.0 below.
 */
function renderPropTypeForOverride(prop: PropDecl): string {
  return renderPropStaticType(prop, renderType);
}

/**
 * Render a SignalRef as the React-side identifier per RESEARCH Pattern 3
 * lines 510-518:
 *
 *   { scope: 'props', path: ['foo'] } (non-model) → 'props.foo'
 *   { scope: 'props', path: ['value'] } (model:true) → 'value'
 *   { scope: 'data', path: ['foo'] }              → 'foo'
 *   { scope: 'computed', path: ['canIncrement'] } → 'canIncrement'
 *   { scope: 'slots', path: ['header'] }          → 'props.renderHeader'
 *   { scope: 'closure', identifier: 'helperFn' }  → 'helperFn'
 *
 * Refs are excluded by Phase 2 D-21b — Listener.deps / LifecycleHook.setupDeps
 * already contain no $refs.
 */
function renderSignalRef(ref: SignalRef, modelProps: ReadonlySet<string>): string {
  if (ref.scope === 'props') {
    const head = ref.path[0] ?? '';
    if (modelProps.has(head)) {
      return head;
    }
    return `props.${head}`;
  }
  if (ref.scope === 'data') {
    return ref.path[0] ?? '';
  }
  if (ref.scope === 'computed') {
    return ref.path[0] ?? '';
  }
  if (ref.scope === 'slots') {
    const head = ref.path[0] ?? '';
    return `props.render${capitalize(head)}`;
  }
  if (ref.scope === 'slotted') {
    // quick 260807-cor (D4) — defensive branch; `renderDepArray` below skips
    // 'slotted' deps before this is ever called on one. See
    // emit/renderDepArray.ts's identical comment for the full rationale.
    return '';
  }
  // closure
  return ref.identifier;
}

/**
 * Build a sorted, deduplicated dep-array literal from a set of SignalRefs.
 * Output: `[]`, `[X]`, `[X, Y]`, etc. (alphabetized for snapshot stability).
 */
function renderDepArray(deps: SignalRef[], modelProps: ReadonlySet<string>): string {
  const rendered = new Set<string>();
  for (const d of deps) {
    // quick 260807-cor (D4) — drop `slotted`-scoped deps; compile-time
    // constant `[]` on React, never a legitimate dependency.
    if (d.scope === 'slotted') continue;
    rendered.add(renderSignalRef(d, modelProps));
  }
  const sorted = [...rendered].sort();
  return `[${sorted.join(', ')}]`;
}

/**
 * Find the scriptProgram-cloned `body` Expression/BlockStatement for each
 * ComputedDecl by name. We match VariableDeclarators with init = $computed(arrow|fn).
 * Returns map { computedName → cloned-body }.
 *
 * ROZ-cast-blindness fix — `d.init` unwraps through any TS wrapper (`as T` /
 * `!` / `satisfies T` / `<T>`) before the CallExpression check, so
 * `const label = $computed(() => ...) as string` is still recognized. The
 * cast text is captured per name (`casts`) so the emitted `useMemo(...)` can
 * be re-wrapped in the author's original cast, keeping the type flowing.
 */
function findClonedComputedBodies(clonedProgram: t.File): {
  bodies: Map<string, t.Expression | t.BlockStatement>;
  casts: Map<string, { prefix: string; suffix: string }>;
} {
  const bodies = new Map<string, t.Expression | t.BlockStatement>();
  const casts = new Map<string, { prefix: string; suffix: string }>();
  for (const stmt of clonedProgram.program.body) {
    if (!t.isVariableDeclaration(stmt)) continue;
    for (const d of stmt.declarations) {
      if (!t.isIdentifier(d.id)) continue;
      if (!d.init) continue;
      const call = unwrapTsCast(d.init);
      if (!t.isCallExpression(call)) continue;
      const callee = call.callee;
      if (!t.isIdentifier(callee) || callee.name !== '$computed') continue;
      const cb = call.arguments[0];
      if (!cb) continue;
      if (t.isArrowFunctionExpression(cb) || t.isFunctionExpression(cb)) {
        bodies.set(d.id.name, cb.body);
        casts.set(d.id.name, computeTsCastWrapText(d.init, genCode));
      }
    }
  }
  return { bodies, casts };
}

/**
 * Find the cloned body for each LifecycleHook by source-order matching the
 * ir.lifecycle entries to top-level $onMount/$onUnmount/$onUpdate
 * CallExpressions in the cloned Program.
 *
 * For each LifecycleHook (in IR order) we capture:
 *   - setupCloned: the (cloned) setup expression to embed in useEffect
 *   - cleanupCloned: the (cloned) cleanup expression (if any) — paired
 *     LifecycleHooks have `cleanup` set; we use the cloned $onUnmount arg.
 *   - consumedIndices: the set of Program-body indices to skip when emitting
 *     residual user-authored statements.
 */
interface LifecycleClonedBody {
  setupCloned: t.Expression | t.BlockStatement;
  cleanupCloned: t.Expression | null;
  /**
   * Task 2b E2 — the cleanup is the setup's own trailing `return x` and `x` is
   * not a function literal (`return off`, `return subscribe()`): it is
   * evaluated where the return was and registered only when it is a function.
   */
  cleanupMaybeNonFunction?: boolean;
}

function pairClonedLifecycle(
  clonedProgram: t.File,
  ir: IRComponent,
): { perHook: LifecycleClonedBody[]; consumedIndices: Set<number> } {
  const perHook: LifecycleClonedBody[] = [];
  const consumed = new Set<number>();
  // Walk top-level lifecycle calls in source order.
  const lifecycleCallIndices: Array<{ idx: number; calleeName: string; arg: t.Node }> = [];
  for (let i = 0; i < clonedProgram.program.body.length; i++) {
    const stmt = clonedProgram.program.body[i]!;
    if (!t.isExpressionStatement(stmt)) continue;
    // ROZ-cast-blindness fix — unwrap through any TS wrapper before the
    // CallExpression check, so `$onMount(...) as void` is still paired.
    const expr = unwrapTsCast(stmt.expression);
    if (!t.isCallExpression(expr)) continue;
    const callee = expr.callee;
    if (!t.isIdentifier(callee)) continue;
    if (callee.name !== '$onMount' && callee.name !== '$onUnmount' && callee.name !== '$onUpdate') {
      continue;
    }
    const arg = expr.arguments[0];
    if (!arg) continue;
    lifecycleCallIndices.push({ idx: i, calleeName: callee.name, arg });
  }

  // Pair $onMount Identifier with adjacent $onUnmount Identifier (D-19 conservative).
  let cursor = 0;
  for (const lh of ir.lifecycle) {
    // Find the next lifecycle call entry that matches this hook's phase.
    while (cursor < lifecycleCallIndices.length) {
      const entry = lifecycleCallIndices[cursor]!;
      cursor++;
      const expectedCallee =
        lh.phase === 'mount' ? '$onMount' : lh.phase === 'unmount' ? '$onUnmount' : '$onUpdate';
      if (entry.calleeName !== expectedCallee) continue;
      consumed.add(entry.idx);
      let setupCloned = entry.arg as t.Expression | t.BlockStatement;
      let cleanupCloned: t.Expression | null = null;
      let cleanupMaybeNonFunction = false;
      // If the IR LifecycleHook has cleanup, first try to pair with an
      // adjacent $onUnmount call (D-19 conservative pairing of two
      // top-level Identifier args, e.g. Modal's lockScroll/unlockScroll).
      // Task 2b E2 — pair with the following `$onUnmount` only when the IR did:
      // its pairing rule (T-2-05-05) leaves an Identifier setup carrying the
      // unmount callback as `cleanup`. A setup that RETURNS its own cleanup also
      // sets `lh.cleanup`; consuming the next `$onUnmount` for it emitted that
      // unmount body twice (once unreachable after the returned cleanup, once as
      // its own effect) and misaligned every later hook.
      if (lh.cleanup && t.isIdentifier(lh.setup)) {
        if (cursor < lifecycleCallIndices.length) {
          const next = lifecycleCallIndices[cursor]!;
          if (next.calleeName === '$onUnmount') {
            consumed.add(next.idx);
            cleanupCloned = next.arg as t.Expression;
            cursor++;
          }
        }
      }
      // Pitfall 5 fallback: if cleanup wasn't paired with an $onUnmount,
      // detect `return <expr>` as last stmt of the setup arrow's
      // BlockStatement body and lift it to cleanup. Applies when:
      //   - lh.cleanup is falsy (no Phase 2 detection — pure Pitfall 5), OR
      //   - lh.cleanup is truthy BUT no adjacent $onUnmount existed
      //     (cleanup originated from the setup body's return, like
      //     SearchInput's $onMount(() => { ...; return () => {} })).
      if (
        cleanupCloned === null &&
        lh.phase === 'mount' &&
        (t.isArrowFunctionExpression(setupCloned) || t.isFunctionExpression(setupCloned))
      ) {
        // Task 3b — `$onMount(() => expr)` returns `expr`: lower it exactly like
        // `$onMount(() => { return expr })`.
        setupCloned = blockBodiedLifecycleCallback(setupCloned);
        const fnBody = setupCloned.body;
        if (t.isBlockStatement(fnBody) && !setupCloned.async) {
          const lastStmt = fnBody.body[fnBody.body.length - 1];
          // A statically non-function return (`return`, `return undefined`,
          // `return null`, a literal — classifyCleanupReturn 'none') is "no
          // cleanup": skip the lift so React's useEffect sees a plain mount-only
          // effect (without this guard, the emit wraps the literal in a callable
          // `() => undefined()` → runtime TypeError when React fires cleanup).
          const isNoCleanupReturn =
            lastStmt &&
            t.isReturnStatement(lastStmt) &&
            classifyCleanupReturn(lastStmt.argument) === 'none';
          if (isNoCleanupReturn && lastStmt && t.isReturnStatement(lastStmt)) {
            // Strip the dead return so it doesn't show up in residual emit.
            // Phase 09 rebuild-site audit (Pattern 4): `setupCloned.params` is
            // reused by reference — param `typeAnnotation`s survive. Lifecycle
            // setup arrows take no params in the locked surface and never
            // carry a `returnType`, so nothing else needs copying here.
            setupCloned = t.arrowFunctionExpression(
              setupCloned.params,
              t.blockStatement(fnBody.body.slice(0, -1)),
              setupCloned.async,
            );
          } else if (lastStmt && t.isReturnStatement(lastStmt) && lastStmt.argument) {
            cleanupCloned = lastStmt.argument;
            cleanupMaybeNonFunction = classifyCleanupReturn(lastStmt.argument) === 'maybe';
            // Strip the return from the setup body.
            const newBody = t.blockStatement(fnBody.body.slice(0, -1));
            // Construct a new arrow with the trimmed body.
            const newArrow = t.arrowFunctionExpression(
              setupCloned.params,
              newBody,
              setupCloned.async,
            );
            setupCloned = newArrow;
          }
        }
      }
      // Task 3b — `$onUpdate` has no cleanup (Vue's `onUpdated` model): a value
      // the callback returns must not reach `useEffect`, which would run a
      // returned function as a cleanup. Every own-scope `return <arg>` is
      // emptied; a returned call still runs on every update.
      if (
        lh.phase === 'update' &&
        (t.isArrowFunctionExpression(setupCloned) || t.isFunctionExpression(setupCloned)) &&
        !setupCloned.async
      ) {
        const normalized = blockBodiedLifecycleCallback(setupCloned);
        const block = normalized.body as t.BlockStatement;
        const discarded = discardReturnValues(block);
        if (discarded !== block) {
          setupCloned = t.arrowFunctionExpression(normalized.params, discarded, false);
        }
      }
      perHook.push({ setupCloned, cleanupCloned, cleanupMaybeNonFunction });
      break;
    }
  }
  return { perHook, consumedIndices: consumed };
}

/**
 * Quick plan 260515-u2b — locate the cloned getter/callback bodies for each
 * WatchHook by source-order matching to top-level $watch CallExpressions in
 * the cloned Program. After rewriteRozieIdentifiers runs on the clone,
 * `$props.x` reads inside the cloned bodies have been rewritten to React-side
 * identifiers; we reuse those rewritten bodies verbatim for emission.
 */
interface WatcherClonedBody {
  /** Cloned getter body — used only when callback inlining needs access. */
  getterCloned: t.Expression | t.BlockStatement;
  /** Cloned callback body — inlined into the useEffect callback. */
  callbackCloned: t.Expression | t.BlockStatement;
  /**
   * Cloned callback parameter list — preserved so the watcher emission can
   * re-bind each named param to its corresponding getter value before
   * splicing the body into the useEffect. Without this binding, a callback
   * like `(v) => instance?.option('disabled', v)` lowers to a useEffect that
   * references an unresolved `v` (compiles, runs, silently passes undefined).
   * v1 supports only the first param (the new-value position).
   */
  callbackParams: ReadonlyArray<t.Identifier | t.Pattern | t.RestElement>;
}

function pairClonedWatchers(
  clonedProgram: t.File,
  ir: IRComponent,
): { perWatcher: WatcherClonedBody[]; consumedIndices: Set<number> } {
  const perWatcher: WatcherClonedBody[] = [];
  const consumed = new Set<number>();
  const watcherCallIndices: Array<{
    idx: number;
    getter: t.ArrowFunctionExpression | t.FunctionExpression;
    callback: t.ArrowFunctionExpression | t.FunctionExpression;
  }> = [];

  for (let i = 0; i < clonedProgram.program.body.length; i++) {
    const stmt = clonedProgram.program.body[i]!;
    if (!t.isExpressionStatement(stmt)) continue;
    // ROZ-cast-blindness fix — unwrap through any TS wrapper before the
    // CallExpression check, so `$watch(...) as void` is still paired.
    const expr = unwrapTsCast(stmt.expression);
    if (!t.isCallExpression(expr)) continue;
    const callee = expr.callee;
    if (!t.isIdentifier(callee) || callee.name !== '$watch') continue;
    const getter = expr.arguments[0];
    const callback = expr.arguments[1];
    if (!getter || (!t.isArrowFunctionExpression(getter) && !t.isFunctionExpression(getter))) {
      continue;
    }
    if (
      !callback ||
      (!t.isArrowFunctionExpression(callback) && !t.isFunctionExpression(callback))
    ) {
      continue;
    }
    watcherCallIndices.push({
      idx: i,
      getter: getter as t.ArrowFunctionExpression | t.FunctionExpression,
      callback: callback as t.ArrowFunctionExpression | t.FunctionExpression,
    });
  }

  // 1:1 match — each IR WatchHook corresponds to the next $watch call in
  // source order. ir.watchers length should match watcherCallIndices length
  // (malformed calls were dropped by the collector + warned by the validator).
  let cursor = 0;
  for (let i = 0; i < ir.watchers.length; i++) {
    if (cursor >= watcherCallIndices.length) break;
    const entry = watcherCallIndices[cursor]!;
    cursor++;
    consumed.add(entry.idx);
    perWatcher.push({
      getterCloned: entry.getter.body,
      callbackCloned: entry.callback.body,
      callbackParams: entry.callback.params,
    });
  }
  return { perWatcher, consumedIndices: consumed };
}

/**
 * Render a getter body (either the cloned expression/block from the watcher
 * source, or the raw IR getter ArrowFunctionExpression) as a React-side
 * expression. Block-bodied getters become an IIFE; expression-bodied getters
 * inline directly.
 */
function renderGetterExpression(
  getter: t.Expression | t.BlockStatement | t.ArrowFunctionExpression | t.FunctionExpression,
): string {
  // If we got the full arrow/function (no clone available), pull the body.
  let body: t.Expression | t.BlockStatement;
  if (t.isArrowFunctionExpression(getter) || t.isFunctionExpression(getter)) {
    body = getter.body;
  } else {
    body = getter;
  }
  if (t.isBlockStatement(body)) {
    return `(() => ${genCode(body)})()`;
  }
  return genCode(body);
}

/**
 * Quick 260802-v1v seam 2 — is `node` a "stable-comparable derived
 * expression": a bare (non-optional, non-computed) MemberExpression chain
 * rooted in a plain Identifier, with NO CallExpression anywhere in the
 * chain?
 *
 * Gated tightly on purpose. A member chain like `props.xs.length` is safe to
 * use AS THE DEP ITSELF — React's `Object.is` comparison on the derived
 * primitive (a number) does exactly what the watcher contract wants (fire
 * when the WATCHED VALUE changes), matching Vue/Svelte/Solid/Angular's
 * getter-tracks-whatever-it-reads semantics. A CALL anywhere in the chain
 * (`buildConfig()`, `getX().length`) is explicitly EXCLUDED — that is the
 * shape the 260519 linechart-watch-recreate fix (Bug B) exists to protect:
 * an unstable call-derived identity in the dep array re-fires the effect on
 * every render. Optional chaining (`xs?.length`) and computed member access
 * (`xs[i]`) are ALSO excluded — neither is a proven-safe shape, and this
 * gate does not guess.
 */
function isStableMemberChainGetter(node: t.Expression | t.BlockStatement): boolean {
  if (t.isBlockStatement(node)) return false;
  let cur: t.Node = node;
  while (t.isMemberExpression(cur)) {
    if (cur.computed) return false;
    cur = cur.object;
  }
  return t.isIdentifier(cur);
}

export interface EmitScriptResult {
  /**
   * Portal-slot primitive (Spike 003) — true when the IR has any slot with
   * `isPortal === true`. emitReact uses this to inject the portal-host import
   * line (`createPortal` / `flushSync` + the aliased `react` helpers) into the
   * shell and to omit `useEffect` from the main `react` import (the module-scope
   * `useEffect` shim owns that name — see emitPortals.ts).
   */
  hasPortals: boolean;
  /**
   * Quick 261205-m0z (D-01) — the module-scope portal helpers (effect-depth
   * bracket + `useEffect` shim, per-instance portal store, `_RoziePortalHost`),
   * emitted once above the component. Empty when no portal slots.
   */
  portalPrelude: string;
  /**
   * Quick 261205-m0z (D-01) — `<_RoziePortalHost store={…} />`, rendered by the shell
   * as a sibling of the component's root inside the innermost `$provide` provider.
   * Empty when no portal slots.
   */
  portalHostJsx: string;
  /**
   * React state-style hook declarations: useRef hoists + useControllableState +
   * useState + useRef (template refs) + useMemo. NO useEffects here.
   *
   * Plan 04-04 split: lifecycle useEffects moved to `lifecycleEffectsSection`
   * (placed AFTER user arrows) so const-arrow + useCallback helpers from
   * userArrowsSection are in scope when the lifecycle dep arrays evaluate.
   * Eliminates the Plan 04-03 deferred TDZ limitation #1.
   */
  hookSection: string;
  /** User-authored top-level arrows / helpers / console.log preserved verbatim from <script>. */
  userArrowsSection: string;
  /**
   * Spike 001 B1 — user-authored `<script>` `ImportDeclaration` statements
   * rendered as a single string, ready to splice at module top by the shell.
   * Empty string when the script has no imports. Without this hoist the
   * imports would be emitted INSIDE the component function body and produce
   * `TS1232: An import declaration can only be used at the top level of a
   * namespace or module.`
   */
  userImports: string;
  /**
   * Quick task 260521-mj9 — author-declared `<script lang="ts">`
   * statement-position `interface` / `type` declarations, each rendered as a
   * string. emitReact routes these into the shell's module-scope interface
   * bucket so they land ABOVE the props interface. Without this hoist they
   * stay inside the component function body, where the module-scope props
   * interface cannot see them — a custom prop type (`kind?: Kind`) referencing
   * such a name fails with TS2304. Always empty for an untyped `<script>`, so
   * untyped emit is byte-identical.
   */
  hoistedTypeDecls: string[];
  /**
   * Plan 04-04 — useEffect blocks for each LifecycleHook. Emitted AFTER user
   * arrows (and after listener wrapper consts via shell.ts) so they can
   * reference any user helper without TDZ.
   */
  lifecycleEffectsSection: string;
  /**
   * True when at least one non-model prop has a declared default. The script's
   * hookSection rebinds `props` from `_props` to merge defaults, so shell.ts
   * needs to name the function parameter `_props` instead of `props`.
   */
  hasPropsDefaults: boolean;
  /**
   * Number of statement lines in hookSection (useRef, useControllableState,
   * useState, useRef for template refs, useMemo). Used by buildShell to compute
   * where userArrowsSection starts in the output so the script source map can
   * be line-offset-adjusted correctly.
   */
  hookSectionLines: number;
  /**
   * Phase 06.1 P2 (D-100/D-101): per-expression child sourcemap from
   * @babel/generator's sourceMaps:true mode. Generated from mappable
   * user-authored statements (those not wrapped by tryWrapEscapingHelperUseCallback).
   * Null when no mappable statements exist or no filename was provided.
   */
  scriptMap: EncodedSourceMap | null;
  /**
   * Phase 36 ($provide) — `<__ctx_<key>.Provider value={…}>` open tags,
   * OUTERMOST key first (nested for multiple keys). buildShell wraps ONLY the
   * `jsxIndented` payload with `providerOpen.join('')` … `providerClose`,
   * leaving the `return (` line + the `$expose` forwardRef close-tail
   * BYTE-UNTOUCHED (Pitfall 3). Empty when the component has no `$provide`.
   */
  providerOpen: string[];
  /**
   * Phase 36 ($provide) — `</__ctx_<key>.Provider>` close tags, in REVERSE
   * order so the nesting balances against `providerOpen`. Empty when no
   * `$provide`.
   */
  providerClose: string[];
  diagnostics: Diagnostic[];
}

export interface EmitScriptCollectors {
  react: ReactImportCollector;
  runtime: RuntimeReactImportCollector;
  /** .rozie filename; when provided, enables per-statement source map generation. */
  filename?: string | undefined;
}

/**
 * Phase 06.1 P2 emitScript options.
 */
export interface EmitScriptOptions {
  /**
   * .rozie filename surfaced as `sourceFileName` on @babel/generator's
   * per-call output map (D-103). Defaults to '<rozie>' when omitted.
   */
  filename?: string;
  /**
   * Spike 004 — per-component scope hash threaded into `emitPortals` so the
   * portal closure's `container.setAttribute('data-rozie-portal-<name>', …)`
   * line uses the same hash the `@portal` CSS rules are scoped with. Empty
   * string / omitted when the caller has no portal slots to scope.
   */
  portalScopeHash?: string;
}

export function emitScript(
  ir: IRComponent,
  collectors: EmitScriptCollectors,
  opts: EmitScriptOptions = {},
): EmitScriptResult {
  // Phase 06.1 P2 (D-103): wire opts.filename through GEN_OPTS.sourceFileName.
  // void here keeps unused-locals quiet until v2 wires per-call emitState.
  void opts.filename;
  const diagnostics: Diagnostic[] = [];
  const modelProps = new Set(ir.props.filter((p) => p.isModel).map((p) => p.name));

  // 1. Clone the Babel Program (NEVER mutate ir.setupBody.scriptProgram).
  const cloned = cloneScriptProgram(ir.setupBody.scriptProgram);

  // 1a. Quick 261213-97y — rename a top-level binding that collides with a generated setter
  //     (`function setOpen` beside `<data>` `open` -> `setOpen$local`; a value import ->
  //     `setOpen$import`) BEFORE the import partition, so the import specifier still sits in
  //     the clone and takes its `as` alias. `emitReact` applied this same map to the IR
  //     (template, listeners, dependency lists) before this function ran, so every later
  //     analysis (hoistModuleLet, recordInjectTracking, computeEscapingNames) sees final names
  //     on both sides.
  applyProgramScopeRenames(cloned, setterCollisionRenames(cloned, ir));

  // 1b. Spike 001 B1 + quick task 260521-mj9 — partition user-authored
  //     top-level ImportDeclarations AND statement-position `interface`/`type`
  //     declarations out of the Program body BEFORE any downstream pass
  //     iterates the body. Mutate `cloned.program.body` in place to drop both;
  //     index-based pairing passes (`pairClonedLifecycle`, `pairClonedWatchers`)
  //     naturally operate on the partitioned body because their input IS the
  //     mutated `cloned.program.body`.
  //
  //     `userImports` is surfaced as a string for the shell to splice at module
  //     top — without this hoist imports would land inside the component
  //     function body and produce TS1232.
  //
  //     `hoistedTypeDecls` carries any `<script lang="ts">` statement-position
  //     `TSInterfaceDeclaration` / `TSTypeAliasDeclaration`. Left in the
  //     function body they are out of scope of the MODULE-scope props interface
  //     (`interface FooProps { kind?: Kind }`), so a custom prop type like
  //     `Kind` referenced from that interface fails with TS2304. emitReact
  //     routes the rendered strings into the shell's module-scope bucket —
  //     mirroring Angular/Lit, which already hoist these. Always empty for an
  //     untyped `<script>`, so untyped emit stays byte-identical.
  const {
    userImports: userImportNodes,
    hoistedTypeDecls: hoistedTypeNodes,
    bodyStmts,
  } = partitionUserImports(cloned);
  cloned.program.body = bodyStmts;
  const userImports = userImportNodes.length > 0 ? genImportsBlock(userImportNodes) + '\n' : '';
  const hoistedTypeDecls = hoistedTypeNodes.map((decl) => genCode(decl));

  // 1c. Phase 61 Plan 05 risk A — declare-then-assign ref shadow. Rename a
  //     module-`let X` that collides with a `ref="X"` name AND reads
  //     `$refs.X` somewhere (`let anchorEl = null; anchorEl = $refs.anchorEl`)
  //     to `X$local`, BEFORE the hoist + ref-const generation both mint an `X`
  //     → TS2451. Only-on-collision (a non-colliding module-let is untouched);
  //     MUST run before `hoistModuleLet` (which would otherwise remove/rewrite
  //     the declaration first, leaving the accessor-group rename nothing to act
  //     on).
  deconflictDeclareThenAssignRef(cloned, ir);

  // 1d. Quick 261205-m0z (D-04) — record which locals are `$inject` binders and which
  //     module-scope null-let aliases only ever hold one of them, BEFORE the hoist
  //     rewrites `X = Y` to `X.current = Y`. `computeHelperBodyDeps` reads this so a
  //     helper / computed / watcher getter that reads the injected value (directly or
  //     through the alias) re-creates when the provider re-provides.
  recordInjectTracking(ir, cloned);

  // 2. Hoist module-scoped `let X = init` declarations referenced from
  //    lifecycle hooks. ROZ522 advisories collected.
  const hoistResult = hoistModuleLet(cloned, ir);
  diagnostics.push(...hoistResult.diagnostics);
  if (hoistResult.hoisted.length > 0) {
    collectors.react.add('useRef');
  }

  // 3. Rewrite Rozie magic accessors on the clone (ROZ521 advisories collected).
  const rewriteResult = rewriteRozieIdentifiers(cloned, ir);
  diagnostics.push(...rewriteResult.diagnostics);

  // 4. Locate cloned bodies for ComputedDecl + LifecycleHook so we can embed
  //    REWRITTEN expressions in the emitted hooks.
  const { bodies: clonedComputedBodies, casts: clonedComputedCasts } =
    findClonedComputedBodies(cloned);
  const lifecyclePairing = pairClonedLifecycle(cloned, ir);
  // Quick plan 260515-u2b — locate cloned $watch call sites so we can emit
  // useEffect with the REWRITTEN callback body and consume the source-level
  // statements so they don't appear in userArrowsSection.
  const watcherPairing = pairClonedWatchers(cloned, ir);

  // 4a. Quick 260622-siv — setup-once props-seed fold.
  //
  // rewriteScript.ts turns a top-level `$data.x = <expr>` seed into a
  // render-body `setX(<expr>)` call on `cloned.program.body`. Section 5c
  // independently lowers the `<data>` literal default into `useState(<lit>)`.
  // Together that yields `useState(lit)` PLUS an UNCONDITIONAL render-body
  // `setX(expr)` — a state write on every render → React error #301 (infinite
  // re-render). The fix folds the qualifying seed into a lazy
  // `useState(() => expr)` initializer (APPLY (a), section 5c) and drops the
  // now-redundant setter call (APPLY (b), residual-body loop).
  //
  // React-only: rewriteScript.ts (untouched) is the only producer of `setX`;
  // Vue/Svelte/Angular have no setX/useState lowering, and Solid's setup body
  // runs once so its signal seed is already correct.
  //
  // Four gates — ALL must hold for a seed to fold:
  //   GATE 1 (top-level only): the index is not consumed by a lifecycle/watcher
  //          pairing. A `setX` nested in a handler arrow or useEffect is never a
  //          direct body element, so it is auto-excluded.
  //   GATE 2 (single unconditional seed): EXACTLY ONE top-level `setX(...)`
  //          exists for that state key. 2+ → fold neither (a conditional seed
  //          lives inside an `if` block → not a direct body element → not
  //          counted; FilterNumberRange's minDraft/maxDraft are DISTINCT keys
  //          and each fold independently via this per-key gate).
  //   GATE 3 (plain arg): the single argument is a plain Expression, NOT an
  //          arrow/function expression — buildSetterCall emits `prev => …` only
  //          for compound ops / self-reads, which need prior state.
  //   GATE 4 (no cross-state TDZ): the arg reads no OTHER `useState` local
  //          (argReadsStateLocal); `props.X` reads are always safe.
  const seedInitByState = new Map<string, t.Expression>();
  const seedConsumedIndices = new Set<number>();
  {
    const setterToState = new Map<string, (typeof ir.state)[number]>();
    for (const s of ir.state) {
      setterToState.set('set' + capitalize(s.name), s);
    }
    const stateLocalNames = new Set(ir.state.map((s) => s.name));
    // First pass: collect candidate top-level `setX(arg)` calls per state key.
    const candidatesByState = new Map<string, { index: number; arg: t.Expression }[]>();
    for (let i = 0; i < cloned.program.body.length; i++) {
      if (lifecyclePairing.consumedIndices.has(i)) continue; // GATE 1
      if (watcherPairing.consumedIndices.has(i)) continue; // GATE 1
      const stmt = cloned.program.body[i]!;
      if (!t.isExpressionStatement(stmt)) continue;
      const expr = stmt.expression;
      if (!t.isCallExpression(expr)) continue;
      if (!t.isIdentifier(expr.callee)) continue;
      const state = setterToState.get(expr.callee.name);
      if (!state) continue;
      if (expr.arguments.length !== 1) continue;
      const arg = expr.arguments[0]!;
      if (!t.isExpression(arg)) continue; // exclude SpreadElement / etc.
      const list = candidatesByState.get(state.name) ?? [];
      list.push({ index: i, arg });
      candidatesByState.set(state.name, list);
    }
    for (const [stateName, list] of candidatesByState) {
      if (list.length !== 1) continue; // GATE 2 (per state key)
      const { index, arg } = list[0]!;
      if (t.isArrowFunctionExpression(arg) || t.isFunctionExpression(arg)) {
        continue; // GATE 3
      }
      if (argReadsStateLocal(arg, stateLocalNames)) continue; // GATE 4
      seedInitByState.set(stateName, arg);
      seedConsumedIndices.add(index);
    }
  }

  // Portal-slot primitive (Spike 003) — synthesize per-target portal
  // scaffolding when ir.slots has any portal entries. Three artefacts
  // (see emitPortals.ts):
  //   - refDeclLine    → pushed to hookLines below (component-scope useRef)
  //   - closureBlock   → pushed to hookLines below (component scope, Quick
  //                      260829-cd4 — NOT inside a mount-phase useEffect
  //                      anymore; see the `portalsDisposalAttached` comment
  //                      further down for why disposal still rides the
  //                      first mount-phase hook's cleanup)
  //   - bulkDispose    → prepended to the first mount-phase useEffect
  //                      cleanup, or a synthesized dispose-only effect when
  //                      the component has no mount-phase hook at all
  const portalsEmit = emitPortals(ir, collectors, opts.portalScopeHash ?? '');

  // Phase 36 — cross-component context ($provide/$inject). Reads the
  // rewritten value/fallback expressions from `cloned` so a provided getter
  // over `$data.color` picks up the React-state rewrite. Empty-gated (R12/D-5):
  // `contextEmit.hasContext` is false (and nothing is spliced/wrapped) when the
  // component has no $provide/$inject — existing fixtures stay byte-identical.
  const contextEmit = emitContext(ir, collectors, cloned);

  // Pre-scan ALL top-level helpers (arrow + function decl) so the
  // `computeHelperBodyDeps` walk knows which identifiers are sibling helpers
  // (and should be classified as `closure` deps, not unknown identifiers).
  //
  // 260519 linechart-watch-recreate Round 4 — this pre-scan was previously
  // built in section 6b (AFTER the lifecycle + watcher loops). It was hoisted
  // above them so the watcher loop's callback-body walk could consult it when
  // deciding whether to emit the targeted `react-hooks/exhaustive-deps`
  // disable directive.
  //
  // Quick 260803-w7b — hoisted AGAIN, now above pass 4b, so that pass's
  // lifecycle loop can consult it while rewriting mount-phase bodies (it needs
  // to know which CallExpression callees are top-level helpers). The move is
  // semantically inert: its three inputs — `cloned`, `lifecyclePairing` and
  // `watcherPairing` — are all declared above this point, and both mutations of
  // `cloned.program.body` (the import/type partitioning reassignment and the
  // module-let hoist's filter) also run above this point — nothing reassigns it
  // between here and the old pre-scan position. `helperLocByName`'s only consumer is the
  // ROZ524 assertion in section 6b, which runs later either way. Proved
  // byte-neutral by its own forced whole-repo build before the seam fix was
  // layered on top.
  const allHelperNames = new Set<string>();
  // Build helper-name -> declaration-location map for the ROZ524 diagnostic.
  const helperLocByName = new Map<string, { start: number; end: number }>();
  // Quick 260803-w7b — helper-name -> body, so the eligibility gate below can
  // run the SAME dep computation the `useCallback` wrap makes.
  const helperBodyByName = new Map<string, t.Expression | t.BlockStatement>();
  // Which helpers are `function` DECLARATIONS (vs arrow / function-expression
  // consts). Only the latter are ever wrapped in `useCallback`, and only a
  // `useCallback` helper is flagged by `react-hooks/exhaustive-deps`.
  const helperIsFunctionDecl = new Set<string>();
  // Quick 260829-j18 Task 3 — top-level `const` declarators whose init is
  // PRESENT and is NOT an arrow/function-expression (i.e. every candidate
  // `tryWrapEscapingConstUseMemo` itself could ever accept). This is the
  // traversal TARGET set for the transitive escaping-name walk below: helper
  // BODIES are the traversal medium, but only a name in THIS set may be
  // ADDED to the escaping-const result (F-06 — promoting a helper NAME here
  // would flip a hoisted `function` declaration into a non-hoisted
  // `useCallback` const, re-opening the TDZ class the plain-hoist branch
  // exists to close). Restricted to `const` because
  // `tryWrapEscapingConstUseMemo` only ever accepts `const`, and a
  // reassigned top-level `let` is already filtered out of `cloned.program.body`
  // by the module-let-to-`useRef` hoist that ran above this point (step 2).
  const stabilizableConstNames = new Set<string>();
  for (let i = 0; i < cloned.program.body.length; i++) {
    if (lifecyclePairing.consumedIndices.has(i)) continue;
    // Quick plan 260515-u2b - $watch lines were emitted as useEffects.
    if (watcherPairing.consumedIndices.has(i)) continue;
    const stmt = cloned.program.body[i]!;
    if (t.isFunctionDeclaration(stmt) && stmt.id) {
      allHelperNames.add(stmt.id.name);
      helperBodyByName.set(stmt.id.name, stmt.body);
      helperIsFunctionDecl.add(stmt.id.name);
      if (stmt.id.loc) {
        helperLocByName.set(stmt.id.name, {
          start: stmt.id.loc.start.index ?? 0,
          end: stmt.id.loc.end.index ?? 0,
        });
      }
      continue;
    }
    if (t.isVariableDeclaration(stmt)) {
      for (const d of stmt.declarations) {
        if (!t.isIdentifier(d.id) || !d.init) continue;
        if (t.isArrowFunctionExpression(d.init) || t.isFunctionExpression(d.init)) {
          allHelperNames.add(d.id.name);
          helperBodyByName.set(d.id.name, d.init.body);
          if (d.id.loc) {
            helperLocByName.set(d.id.name, {
              start: d.id.loc.start.index ?? 0,
              end: d.id.loc.end.index ?? 0,
            });
          }
          continue;
        }
        if (stmt.kind === 'const') {
          stabilizableConstNames.add(d.id.name);
        }
      }
    }
  }

  // Quick 260829-j18 Task 2/3 — the ONE computation of the escaping-binding
  // name set, consumed by BOTH the `useCallbackHelperNames` eligibility
  // filter directly below and section 6a's wrap-pass loop further down. As
  // of Task 3 this is a TRANSITIVE closure through helper bodies to a
  // fixpoint (bounded to `stabilizableConstNames` — see
  // `computeEscapingNames`'s own doc comment for the full contract and the
  // F-06 narrowness rationale).
  const escapingHelperNames = computeEscapingNames({
    ir,
    allHelperNames,
    helperBodyByName,
    stabilizableConstNames,
  });

  // Quick 260803-w7b seam 3 — which top-level helpers are STALENESS-CAPABLE
  // when called from a `[]`-dep mount effect.
  //
  // D-02 eligibility gate: the helper's RENDERED dep array is non-empty. This
  // is the IDENTICAL computation `tryWrapEscapingHelperUseCallback` makes when
  // it emits `useCallback(fn, <deps>)`, so the gate is exactly "React may mint a
  // new instance of this helper between renders". `'[]'` ⇒ the helper reads
  // nothing reactive ⇒ its identity is stable by construction ⇒ the instance
  // the mount closure captured IS the current one ⇒ leave the call site
  // byte-identical. Using the RENDERED array rather than the raw `SignalRef[]`
  // matters: `renderDepArray` drops the `$event` sigil, so a helper whose only
  // "dep" is `$event` correctly renders `[]`.
  //
  // Transitive staleness needs no new machinery: a helper whose body calls
  // another helper records a `closure` dep, so `A = useCallback(fn, [B])` is
  // non-empty and gets a ref. Over-inclusion is possible in principle (`B` may
  // itself be `[]`-stable) and is ACCEPTED — a fixed-point over the helper dep
  // graph is new machinery, and the over-included shape is byte churn with
  // identical behaviour.
  //
  // Shapes deliberately NOT here, each a distinct seam:
  //   D-03 value-position references (see `rewriteMountHelperCalls`);
  //   D-04 the `$onMount(H)` / `$onUnmount(H)` Identifier lifecycle form, which
  //        never reaches an AST rewrite (the lifecycle loop synthesizes `H();`
  //        as a STRING from `setupCloned.name`). `$onMount(H)` is provably
  //        identity-safe — it executes DURING mount, when the first-render
  //        instance IS current — while `$onUnmount(H)` is a real stale-at-
  //        teardown defect living in three separate string builders. Backlog;
  //   D-05 non-mount phases, which keep their real dep array and therefore
  //        re-create their closures when a dep changes;
  //   D-06 no nesting predicate — a call at the TOP level of the mount body is
  //        behaviourally identical before and after (the ref holds the
  //        first-render instance at mount time). Only calls inside deferred
  //        closures actually change. Rewriting only the nested ones would need
  //        a NEW lexical predicate, which seam 2's D-04 rejected for the same
  //        trade. The cost is byte churn with identical behaviour.
  const eligibleMountHelpers = new Set<string>();
  // Quick 260806-w00 seam 4 (D-05) — helper names whose WRAPPER identifier
  // (`_<H>Stable`, minted by the value-position pass) would collide with a
  // prop / state / template-ref name, a portal renderer ident, or another
  // top-level helper's literal name. Populated inside the D-10 block below
  // (which already computes `reservedNames` / `reservedRefIdents`); ships
  // regardless of measured collision count, mirroring D-10's own insurance
  // rationale — a duplicate `const _<H>Stable` is a TS2451.
  const wrapperCollisionUnsafe = new Set<string>();
  // The helpers `exhaustive-deps` actually flags when they are referenced from
  // an effect: exactly the ones emitted as `useCallback(...)`. A helper emitted
  // as a plain `function` DECLARATION (pdf's `cdnBase`) is treated as static by
  // the rule and is NOT flagged — while a `useCallback(fn, [])` helper
  // (number-field's `stopHold`, popover's `stopTracking`) IS, despite having a
  // stable identity, because the rule wants every component-scope binding in
  // the array. This mirrors the wrap condition in section 6a
  // (`escapingHelperNames`, quick 260829-j18 Task 2 — now the SAME shared
  // computation, not a re-derivation) intersected with the arrow /
  // function-EXPRESSION declaration form that `tryWrapEscapingHelperUseCallback`
  // accepts.
  const useCallbackHelperNames = new Set<string>();
  {
    for (const name of escapingHelperNames) {
      if (!allHelperNames.has(name)) continue;
      if (helperIsFunctionDecl.has(name)) continue;
      useCallbackHelperNames.add(name);
    }
  }
  // Helpers that call each other in a cycle can't all list each other as
  // `useCallback` deps: whichever is declared first would read the next one
  // before its declaration ran (TS2448, and a TDZ ReferenceError on the first
  // render), and no statement order fixes a cycle. For each call from a
  // helper to a cycle member declared LATER, the dep is dropped and the call
  // goes through `_rozieFwd_<X>`, a ref declared ahead of the helpers and kept
  // current after `<X>`'s declaration. Empty when there is no cycle.
  const cycleForwardRefs = computeCycleForwardRefs(useCallbackHelperNames, helperBodyByName, ir, allHelperNames);
  const cycleForwardDeps = computeForwardTargetDeps(
    cycleForwardRefs,
    useCallbackHelperNames,
    helperBodyByName,
    ir,
    allHelperNames,
  );
  const cycleForwardTargets = new Set([...cycleForwardRefs.values()].flatMap((s) => [...s]));
  const declaredForwardRefs = new Set<string>();
  {
    // D-10 collision guard — this path, seam 2, 5b-bis and `emitPortals` all
    // mint `_<name>Ref`. Skip any helper whose ref ident could collide with a
    // prop / state / template-ref name or a portal renderer ident (mirroring
    // `emitPortals`' `'_render' + pascalCase(key) + 'Ref'` construction). The
    // T0-d probe found ZERO collisions across the corpus (58 files / 1151
    // helpers / 743 existing `useRef` bindings); the guard is insurance against
    // a duplicate `const _<X>Ref` (TS2451) and ships regardless.
    const pascalCase = (name: string): string =>
      name
        .split(/[-_]/)
        .filter(Boolean)
        .map((p) => capitalize(p))
        .join('');
    const reservedRefIdents = new Set<string>();
    for (const key of portalsEmit.portalSlotNames) {
      reservedRefIdents.add(`_render${pascalCase(key)}Ref`);
    }
    const reservedNames = new Set<string>();
    for (const p of ir.props) reservedNames.add(p.name);
    for (const s of ir.state) reservedNames.add(s.name);
    for (const r of ir.refs) reservedNames.add(r.name);

    for (const name of allHelperNames) {
      const body = helperBodyByName.get(name);
      if (!body) continue;
      const deps = renderDepArrayWithIR(computeHelperBodyDeps(body, ir, allHelperNames, name), ir);
      if (deps === '[]') continue;
      if (reservedNames.has(name)) continue;
      if (reservedRefIdents.has(`_${name}Ref`)) continue;
      eligibleMountHelpers.add(name);
    }

    // Quick 260806-w00 seam 4 (D-05) — the wrapper-collision guard. Checked
    // against the SAME `reservedNames` / `reservedRefIdents` sets, plus
    // `allHelperNames` itself (a wrapper ident could theoretically collide
    // with an unrelated top-level helper's literal name).
    for (const name of eligibleMountHelpers) {
      const wrapperIdent = `_${name}Stable`;
      if (
        reservedNames.has(wrapperIdent) ||
        reservedRefIdents.has(wrapperIdent) ||
        allHelperNames.has(wrapperIdent)
      ) {
        wrapperCollisionUnsafe.add(name);
      }
    }
  }

  // Quick 260806-w00 seam 4 (D-04) — the pairing-safety census. Non-mutating:
  // walks every `ir.lifecycle` entry's setup + cleanup bodies (ALL phases,
  // including standalone `unmount` hooks) and every `ir.watchers` callback,
  // recording which eligible helpers appear in a VALUE position and WHERE.
  // The registration/de-registration pairing this seam relies on is scoped to
  // ONE hook's setup+cleanup (the same `useEffect` closure, D-02); a value
  // position that also appears in a DIFFERENT lifecycle hook or in a watcher
  // is a different scope entirely and must NOT be wrapped (its sibling
  // occurrence would keep passing the bare identifier, breaking the pairing
  // that made the wrapper safe in the first place). Template/JSX value
  // positions are deliberately excluded — React re-attaches JSX handlers per
  // render, so there is no identity-paired de-registration to protect there.
  const helperValuePositionHookIdx = new Map<string, Set<number>>();
  const helperValuePositionInWatcher = new Set<string>();
  if (eligibleMountHelpers.size > 0) {
    ir.lifecycle.forEach((lh, idx) => {
      const paired = lifecyclePairing.perHook[idx];
      const bodies: Array<t.Expression | t.BlockStatement> = [];
      const setupNode = paired?.setupCloned ?? lh.setup;
      if (t.isArrowFunctionExpression(setupNode) || t.isFunctionExpression(setupNode)) {
        bodies.push(setupNode.body);
      } else if (t.isIdentifier(setupNode)) {
        // The IDENTIFIER lifecycle form (`$onMount(H)` / `$onUnmount(H)`,
        // e.g. Modal's `lockScroll`/`unlockScroll`) — the whole argument IS
        // the identifier, a "call H at this phase" instruction, NOT a body
        // that could contain a value-position REFERENCE to H. Scanning it
        // here would misclassify the identifier as referencing itself.
        // LC-01 (Quick 260806-w00 seam 4, Task 2) owns this shape via a
        // separate ref-indirection path; the value-position wrapper never
        // applies to it.
      } else if (t.isBlockStatement(setupNode) || t.isExpression(setupNode)) {
        bodies.push(setupNode as t.Expression | t.BlockStatement);
      }
      const cleanupNode = paired?.cleanupCloned ?? null;
      if (cleanupNode) {
        if (t.isArrowFunctionExpression(cleanupNode) || t.isFunctionExpression(cleanupNode)) {
          bodies.push(cleanupNode.body);
        } else if (t.isIdentifier(cleanupNode)) {
          // Same exclusion as `setupNode` above, for the paired-cleanup
          // Identifier form (`$onMount(setup, H)`).
        } else if (t.isExpression(cleanupNode)) {
          bodies.push(cleanupNode);
        }
      }
      for (const body of bodies) {
        for (const name of collectHelperValuePositions(body, eligibleMountHelpers)) {
          let set = helperValuePositionHookIdx.get(name);
          if (!set) {
            set = new Set<number>();
            helperValuePositionHookIdx.set(name, set);
          }
          set.add(idx);
        }
      }
    });
    ir.watchers.forEach((wh, wIdx) => {
      const paired = watcherPairing.perWatcher[wIdx];
      const cbNode = paired?.callbackCloned ?? wh.callback;
      for (const name of collectHelperValuePositions(
        cbNode as t.Expression | t.BlockStatement,
        eligibleMountHelpers,
      )) {
        helperValuePositionInWatcher.add(name);
      }
    });
  }

  /**
   * Quick 260806-w00 seam 4 (D-04/D-05) — is helper `name`'s value position
   * inside lifecycle hook `idx` safe to route through the stable wrapper?
   * Safe iff: (a) its wrapper ident does not collide with anything (D-05),
   * (b) it never appears in a value position inside ANY watcher callback, and
   * (c) every lifecycle hook where it appears in a value position IS `idx`
   * itself — i.e. its registration and de-registration live in the SAME
   * `useEffect` closure.
   */
  function isHelperWrappableForHook(name: string, idx: number): boolean {
    if (wrapperCollisionUnsafe.has(name)) return false;
    if (helperValuePositionInWatcher.has(name)) return false;
    const hooksSet = helperValuePositionHookIdx.get(name);
    if (!hooksSet || hooksSet.size === 0) return false;
    for (const otherIdx of hooksSet) {
      if (otherIdx !== idx) return false;
    }
    return true;
  }

  // 4b. Plan 07.7 follow-up — pre-compute the watched-prop ref-rewrite plan.
  // For each prop X that has a sibling `$watch(() => $props.X, ...)`, we
  // want the mount-phase useEffect body to read `_<X>Ref.current` instead
  // of `props.<X>` (or bare `<X>` for model props), so the useEffect dep
  // array can drop the watched prop without tripping
  // `react-hooks/exhaustive-deps` (D-62 floor: no eslint-disable in
  // emitted output).
  //
  // The watcher itself owns reactive updates for X. The mount useEffect
  // captures the INITIAL value of X via `useRef(<X>)` and re-reads the
  // latest value on every engine callback via `.current` — without
  // re-mounting the engine on every consumer render.
  //
  // Two passes:
  //   (a) Walk every lifecycle hook's setup AND cleanup bodies to discover
  //       which watched props are actually referenced. Skip emitting refs
  //       for watched props that aren't read from any lifecycle body
  //       (avoids unused-variable noise).
  //   (b) Rewrite those references in-place on the cloned bodies before
  //       the lifecycle forEach below emits them.
  //
  // The model-prop vs non-model-prop distinction follows `renderSignalRef`:
  // model props lower to bare identifiers, non-model props lower to
  // `props.<X>` MemberExpressions. The rewriter handles both shapes.
  const watchedModelPropNames = new Set<string>();
  const watchedNonModelPropNames = new Set<string>();
  for (const wh of ir.watchers) {
    for (const d of wh.getterDeps) {
      if (d.scope === 'props' && d.path.length > 0) {
        const name = d.path[0]!;
        if (modelProps.has(name)) watchedModelPropNames.add(name);
        else watchedNonModelPropNames.add(name);
      }
    }
  }

  // 260521 sortable-stale-state — the watched-prop ref-rewrite above fixes
  // stale reads of *props*, but a mount-phase `$onMount` that registers a
  // long-lived engine callback can ALSO read reactive STATE / MODEL values
  // (`useState` / `useControllableState` destructured locals). A mount hook
  // lowers to `useEffect(() => {...}, [])` (mount-once, by contract — see the
  // `depsArr` comment in the lifecycle loop), so any closure created inside
  // it permanently captures the FIRST-render value of those plain destructured
  // consts. The other 5 targets are immune: they read bound state through a
  // LIVE accessor (`.value` / signal call / getter) that a mount-once closure
  // still resolves freshly. React alone destructures a frozen plain value.
  //
  // Surfaced by SortableList.rozie: its `$onMount` registers SortableJS's
  // `onUpdate`, whose body does `const next = [...items]` where `items` is the
  // `model: true` prop. Every drop spliced a stale snapshot (the initial empty
  // `[]`) and committed a wrong order.
  //
  // The fix routes those reactive state/model reads through the SAME synced
  // ref (`_<X>Ref.current`, kept current via `_<X>Ref.current = <X>`) the
  // watched-prop rewrite already uses — the ref-sync idiom generalizes to any
  // read inside a mount-once effect, not just the splice-then-set case.
  //
  // Reactive state/model names lower to BARE identifiers (see `renderSignalRef`):
  //   - `ir.state`  → `useState` destructure  → bare `<name>`
  //   - model props → `useControllableState` destructure → bare `<name>`
  // so they slot into `rewriteWatchedPropReads`'s model-set (bare-identifier)
  // path.
  //
  // CORRECTED (Quick 260829-8lz) — `ir.computed` was previously excluded here
  // on the reasoning "a `useMemo` value is recomputed by React and a fresh
  // closure already sees it." That reasoning is TRUE only for a closure React
  // RE-CREATES (an `$onUpdate` hook with a real dep array — CONTROL A in
  // `mountComputedLiveRef.test.ts`). It is FALSE for a `[]`-dep MOUNT-ONCE
  // closure: that closure is never re-created, so it never observes a
  // recomputed `useMemo` — it captures the FIRST render's value forever, the
  // identical freeze class `ir.state`/model props above were fixed for.
  // `ir.computed` names read bare inside a mount-phase body now join the same
  // live-ref treatment via `mountReactiveComputedNames` below, routed into
  // their OWN `actuallyRewrittenComputed` set (deliberately NOT merged into
  // `actuallyRewrittenModelProps`) with a DEFERRED ref-decl emit placed AFTER
  // the `ir.computed` `useMemo` loop (section 5e-bis) — see that set's
  // declaration for the temporal-dead-zone hazard this ordering avoids.
  const mountReactiveStateNames = new Set<string>();
  for (const s of ir.state) mountReactiveStateNames.add(s.name);
  for (const name of modelProps) mountReactiveStateNames.add(name);

  // Quick 260829-8lz — the mount-scoped `$computed` discovery set. Guarded by
  // the same collision check `mountReadablePropNames` (below) and the D-10
  // helper-ref guard use: skip any computed whose `_<name>Ref` ident could
  // collide with a prop / state / template-ref name or a portal
  // `_render<Pascal>Ref`. A duplicate `const _<X>Ref` would be TS2451 and
  // would fail typecheck (GATE 5); this bails that computed out of the
  // live-ref treatment instead, leaving it byte-identical.
  const mountReactiveComputedNames = new Set<string>();
  {
    const pascalCase = (name: string): string =>
      name
        .split(/[-_]/)
        .filter(Boolean)
        .map((p) => capitalize(p))
        .join('');
    const reservedNames = new Set<string>();
    for (const p of ir.props) reservedNames.add(p.name);
    for (const s of ir.state) reservedNames.add(s.name);
    for (const r of ir.refs) reservedNames.add(r.name);
    const reservedRefIdents = new Set<string>();
    for (const key of portalsEmit.portalSlotNames) {
      reservedRefIdents.add(`_render${pascalCase(key)}Ref`);
    }
    for (const c of ir.computed) {
      if (reservedNames.has(c.name)) continue;
      if (reservedRefIdents.has(`_${c.name}Ref`)) continue;
      mountReactiveComputedNames.add(c.name);
    }
  }

  // Quick 260803-swj seam 2 — the two sets above still leave a hole: a plain
  // DECLARED prop read inside a `$onMount`-created closure. Ref synthesis was
  // gated on `watchedNonModelPropNames`, i.e. a prop got a live ref only if it
  // HAPPENED to also be a `$watch` getter dep. Two props read identically in
  // the same mount closure therefore behaved differently — one live
  // (`_gainRef.current`), its neighbour permanently frozen at the first-render
  // value, because a mount hook always emits `depsArr = '[]'` (see the "Bug B
  // fix 260519 linechart-watch-recreate" comment in the lifecycle loop). Live
  // on the other five targets, dead on React alone.
  //
  // Surfaced by rete's FlowCanvas: `onMinimapPointerDown`/`onMinimapPointerMove`
  // (long-lived handlers stashed in refs at mount) each guard on
  // `props.pannable`, so minimap panning never saw a post-mount change.
  // `_readonlyRef` exists in that same file only because `readonly` happens to
  // be a `$watch` source.
  //
  // Breadth is every DECLARED, NON-MODEL prop, read as a `props.<X>`
  // MemberExpression, anywhere lexically inside a MOUNT-phase lifecycle body
  // (setup or cleanup, nested closures included) — exactly matching how the
  // 260521 mount-state path above already treats reactive state, so props and
  // state do not diverge without an explanation. A synchronous top-level read
  // is behaviourally IDENTICAL before and after (`_XRef.current` at mount time
  // IS the first-render value); only the emitted bytes move. Only reads inside
  // deferred closures change, and every one of those was a stale-snapshot bug.
  //
  // Gating on `ir.props` alone would mechanically exclude three shapes. One of
  // them has since been unioned back in; two remain deliberate exclusions:
  // (a) `props.on<Event>` from `$emit` lowering — swj fenced these out pending
  // the naming-collision question, and quick 260804-f0f measured that question
  // closed and UNIONED THEM IN via the `ir.emits` loop below (they were always
  // visible to the walk: the lowering runs BEFORE `pairClonedLifecycle`);
  // (b) `props.render<Slot>` portal renderers, which already have their own
  // `_render<Pascal>Ref` machinery in emitPortals; (c) `props.slots` /
  // `props.default<X>` / `props.on<X>Change`.
  const mountReadablePropNames = new Set<string>();
  {
    // Collision guard — both this path and the portal-renderer path mint
    // `_<name>Ref`. A DECLARED prop literally named `render<Pascal>` for a slot
    // that is ALSO a portal slot would emit a duplicate `const _render<Pascal>Ref`
    // (TS2451). Mirror emitPortals' `'_render' + pascalCase(key) + 'Ref'`
    // construction and skip any prop whose ref ident would collide. No family
    // trips this today; the guard is cheap and ships regardless.
    const pascalCase = (name: string): string =>
      name
        .split(/[-_]/)
        .filter(Boolean)
        .map((p) => capitalize(p))
        .join('');
    const portalRefIdents = new Set<string>();
    for (const key of portalsEmit.portalSlotNames) {
      portalRefIdents.add(`_render${pascalCase(key)}Ref`);
    }
    for (const p of ir.props) {
      if (p.isModel) continue;
      if (portalRefIdents.has(`_${p.name}Ref`)) continue;
      mountReadablePropNames.add(p.name);
    }
    // Quick 260804-f0f — the `$emit` flavour of the same seam. `$emit('x', …)`
    // lowers to `props.onX && props.onX(…)` (rewriteScript.ts:1365-1381) — a
    // LogicalExpression over TWO plain `props.<X>` MemberExpressions, i.e.
    // precisely the shape `findRefsInBody`'s MemberExpression visitor already
    // matches and `rewriteWatchedPropReads` already rewrites. Nothing new is
    // needed but membership.
    //
    // swj deliberately fenced these out (its comment above, and GREEN GUARD-4)
    // pending the naming-collision question; measured answer: `_on<Pascal>Ref`
    // is prefix-disjoint from the portal `_render<Pascal>Ref` family by
    // construction, and disjoint from `actuallyRewrittenModelProps`, which
    // mints BARE-name refs (`_valueRef`), never `_on…Ref`. A declared prop that
    // happens to be NAMED `on<X>` is already in this set from the `ir.props`
    // loop above and the `Set` dedupes it to one decl.
    //
    // Names come from emitPropsInterface's `toPascalCase` + empty-guard rather
    // than a fourth local re-derivation, so the discovery set and the interface
    // field it reads (`on<Pascal>?: (...args: any[]) => void`,
    // emitPropsInterface.ts:160-164) cannot drift on a kebab emit name — the
    // same move quick 260802-v1v seam 1 made at :2745.
    for (const e of ir.emits) {
      const eventPascal = toPascalCase(e);
      if (eventPascal.length === 0) continue;
      const name = `on${eventPascal}`;
      if (portalRefIdents.has(`_${name}Ref`)) continue;
      mountReadablePropNames.add(name);
    }
  }

  // Discover-then-rewrite per lifecycle hook. We collect the rewritten
  // bodies into Maps keyed by hook index so the lifecycle forEach below
  // uses them instead of `paired?.setupCloned` / `paired?.cleanupCloned`.
  const rewrittenSetupByIdx = new Map<number, t.Expression | t.BlockStatement>();
  const rewrittenCleanupByIdx = new Map<number, t.Expression>();
  // 260521 sortable-stale-state — `actuallyRewrittenModelProps` holds two
  // flavours of bare-identifier name post-discovery: watched model props (its
  // original role) AND mount-phase reactive state/model reads (the new path).
  // Both lower to the identical `_<X>Ref.current` synced-ref shape, so they
  // share this one set; section 5b-bis emits one ref decl per entry.
  const actuallyRewrittenModelProps = new Set<string>();
  const actuallyRewrittenNonModelProps = new Set<string>();
  // Quick 260829-8lz — mount-scoped `ir.computed` names discovered as bare
  // reads live in their OWN set, deliberately NOT merged into
  // `actuallyRewrittenModelProps`. That set's ref decls are emitted in
  // section 5b-bis, which runs BEFORE the `ir.computed` `useMemo` loop
  // (section 5e) — seeding `useRef(doubled)` there would reference a const
  // still in its temporal dead zone, a render-time ReferenceError for every
  // consumer (T-2608298LZ-01). This set gets its own DEFERRED emit (section
  // 5e-bis) placed immediately after the `useMemo` loop, mirroring 5c-bis's
  // deferral of `ir.state` refs past `useState`.
  const actuallyRewrittenComputed = new Set<string>();
  // Quick 260803-swj seam 2 — the newly-discovered mount-scoped prop names live
  // in their OWN set, deliberately NOT merged into
  // `actuallyRewrittenNonModelProps`. That set's dep filter (see the lifecycle
  // loop) is COMPONENT-WIDE: any name in it is dropped from EVERY hook's dep
  // array. Widening it would silently strip a legitimately-depended prop from
  // an `$onUpdate` hook's dep array — a behaviour regression. So:
  //   - `actuallyRewrittenNonModelProps` keeps its EXACT current membership
  //     (watch-sourced names only) and its component-wide filter role → zero
  //     byte drift for non-mount hooks;
  //   - this set participates in (i) ref-decl emission at 5b-bis (union,
  //     sorted) and (ii) the dep filter ONLY under `lh.phase === 'mount'`.
  const mountOnlyRewrittenNonModelProps = new Set<string>();
  // Quick 260803-w7b seam 3 — the union of helper names actually rewritten in
  // ANY mount body; section 5b-bis emits one `_<H>Ref` pair per entry.
  const actuallyRewrittenMountHelpers = new Set<string>();
  // ...and, keyed by hook index, the subset that is FULLY indirected in THAT
  // hook (rewritten in at least one of its bodies AND with zero residual
  // references across both). Only those may be dropped from the hook's dep
  // array — see the D-07 filter in the lifecycle loop.
  const fullyIndirectedHelpersByIdx = new Map<number, Set<string>>();
  // Quick 260806-w00 seam 4 (D-01/D-02) — keyed by hook index, the helper
  // names whose value position was wrapped in THAT hook. Drives the wrapper
  // DECLARATION emission (prepended into that hook's `setupInvocation`, D-02)
  // — a helper is wrapped in at most one hook (D-04 guarantees this).
  const wrappedByIdx = new Map<number, Set<string>>();

  if (
    (watchedModelPropNames.size > 0 ||
      watchedNonModelPropNames.size > 0 ||
      mountReactiveStateNames.size > 0 ||
      mountReactiveComputedNames.size > 0 ||
      mountReadablePropNames.size > 0 ||
      // Quick 260803-w7b seam 3 — a component with NO declared props and no
      // reactive state can still have a staleness-capable helper (e.g. one that
      // reads a `$computed` or calls a sibling helper), so this pass must run
      // for it too.
      eligibleMountHelpers.size > 0) &&
    ir.lifecycle.length > 0
  ) {
    // `bareNames` is the set of bare-identifier reactive names this walk
    // should discover (watched model props always; mount-phase reactive
    // state/model names ADDITIONALLY for mount hooks — see the caller). The
    // discovered names are merged into `outModel` because both flavours lower
    // to the identical `_<X>Ref.current` bare-identifier rewrite shape.
    const findRefsInBody = (
      bodyNode: t.Expression | t.BlockStatement,
      outModel: Set<string>,
      outNonModel: Set<string>,
      bareNames: ReadonlySet<string>,
      // Quick 260803-swj seam 2 — the `props.<X>` MemberExpression flavour of
      // `bareNames`. Previously the MemberExpression visitor closed over
      // `watchedNonModelPropNames` directly, which is what made the discovery
      // set un-widenable per hook phase. Now parameterised, exactly mirroring
      // `bareNames`.
      memberNames: ReadonlySet<string>,
    ): void => {
      const programStmts: t.Statement[] = t.isBlockStatement(bodyNode)
        ? bodyNode.body
        : [t.expressionStatement(bodyNode as t.Expression)];
      const f = t.file(t.program(programStmts));
      traverse(f, {
        MemberExpression(p) {
          if (p.node.computed) return;
          const obj = p.node.object;
          const prop = p.node.property;
          if (!t.isIdentifier(obj) || obj.name !== 'props') return;
          if (!t.isIdentifier(prop)) return;
          if (memberNames.has(prop.name)) outNonModel.add(prop.name);
        },
        Identifier(p) {
          const name = p.node.name;
          if (!bareNames.has(name)) return;
          // Quick 260829-8lz — pre-existing shadow-discovery gap, found while
          // building CONTROL C for the computed live-ref fixture: this walk
          // is scope-aware (traverses a Program-rooted synthetic file, same
          // as `rewriteMountHelperCalls`'s D-11 shadow test) but never
          // consulted that scope. A `const doubled = 99` inside the SAME
          // mount body shadows the outer `ir.computed`/state/model name, and
          // pre-fix this walk still discovered `doubled` as "referenced" —
          // it just happened to be invisible because nothing routed
          // `ir.computed` through this path yet. `path.scope.getBinding(name)`
          // is the identical "correct, machinery-free shadow test" already
          // documented for the helper-rewrite pass: a locally-declared name
          // HAS a binding in this synthetic scope; a real outer reactive name
          // does NOT.
          if (p.scope.getBinding(name)) return;
          const parent = p.parent;
          if (
            (t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent)) &&
            parent.property === p.node &&
            !parent.computed
          )
            return;
          if (t.isObjectProperty(parent) && parent.key === p.node && !parent.shorthand) return;
          if (t.isVariableDeclarator(parent) && parent.id === p.node) return;
          if (t.isFunctionDeclaration(parent) && parent.id === p.node) return;
          if (t.isFunction(parent) && parent.params.includes(p.node)) return;
          outModel.add(name);
        },
      });
    };

    ir.lifecycle.forEach((lh, idx) => {
      const paired = lifecyclePairing.perHook[idx];
      const setupCloned = paired?.setupCloned ?? lh.setup;
      const cleanupCloned = paired?.cleanupCloned ?? null;

      // 260521 sortable-stale-state — reactive state/model reads are routed
      // through a synced ref ONLY for MOUNT-phase hooks. A mount hook lowers
      // to a `[]`-dep `useEffect` (mount-once), so a closure created inside it
      // permanently freezes the destructured state value. `$onUpdate` hooks
      // keep their real dep array, so React re-creates the effect (and its
      // closures) when the state changes — no staleness to defend against.
      // Watched props are rewritten regardless of phase (their existing
      // contract); reactive state names join the bare-identifier set only
      // here, for `phase === 'mount'`.
      // Quick 260829-8lz — same phase gate for `ir.computed` names: joins the
      // bare-identifier set only for `phase === 'mount'`, where the `[]` dep
      // array freezes a bare `useMemo` read forever.
      const bareNamesForHook =
        lh.phase === 'mount'
          ? new Set<string>([
              ...watchedModelPropNames,
              ...mountReactiveStateNames,
              ...mountReactiveComputedNames,
            ])
          : watchedModelPropNames;
      // Quick 260803-swj seam 2 — same phase gate for the `props.<X>`
      // MemberExpression flavour: watched props are rewritten regardless of
      // phase (their existing contract), declared props join only for
      // `phase === 'mount'` where the `[]` dep array freezes the closure.
      const memberNamesForHook =
        lh.phase === 'mount'
          ? new Set<string>([...watchedNonModelPropNames, ...mountReadablePropNames])
          : watchedNonModelPropNames;

      // Determine the actual body to walk + rewrite. For arrow/fn-expr
      // setups, we operate on the body (block or expression). For Identifier
      // setups (e.g. `$onMount(lockScroll)`), the helper's body is in
      // userArrows — out of scope for this pass (the helper's reads are
      // tracked separately via the closure-dep system).
      let setupBodyForRewrite: t.Expression | t.BlockStatement | null = null;
      if (t.isArrowFunctionExpression(setupCloned) || t.isFunctionExpression(setupCloned)) {
        setupBodyForRewrite = setupCloned.body;
      } else if (t.isBlockStatement(setupCloned) || t.isExpression(setupCloned)) {
        setupBodyForRewrite = setupCloned as t.Expression | t.BlockStatement;
      }
      if (!setupBodyForRewrite) return;

      // Quick 260803-swj seam 2 (follow-up) — discovery is per-HOOK (a name read
      // in EITHER body needs its ref declared once) but the REWRITE must be
      // per-BODY. Rebuilding a function node that contains zero rewritten reads
      // is a pure no-op that only destroys bytes: `t.arrowFunctionExpression(...)`
      // reconstruction drops comments attached to the block. Caught by the
      // SearchInput fixture, whose mount cleanup contains ONLY a comment —
      // widening the discovery set pulled that hook into the rewrite path for
      // the first time and silently replaced the comment with whitespace.
      // So: collect per body, union for the ref decls, gate each rebuild on its
      // OWN body's discovery.
      const setupModel = new Set<string>();
      const setupNonModel = new Set<string>();
      findRefsInBody(
        setupBodyForRewrite,
        setupModel,
        setupNonModel,
        bareNamesForHook,
        memberNamesForHook,
      );

      // Walk cleanup too (engine wrappers sometimes read props from cleanup
      // for teardown sequencing).
      const cleanupModel = new Set<string>();
      const cleanupNonModel = new Set<string>();
      let cleanupBodyForRewrite: t.Expression | t.BlockStatement | null = null;
      if (cleanupCloned) {
        if (t.isArrowFunctionExpression(cleanupCloned) || t.isFunctionExpression(cleanupCloned)) {
          cleanupBodyForRewrite = cleanupCloned.body;
        } else if (t.isExpression(cleanupCloned)) {
          cleanupBodyForRewrite = cleanupCloned;
        }
        if (cleanupBodyForRewrite) {
          findRefsInBody(
            cleanupBodyForRewrite,
            cleanupModel,
            cleanupNonModel,
            bareNamesForHook,
            memberNamesForHook,
          );
        }
      }

      const localModel = new Set<string>([...setupModel, ...cleanupModel]);
      const localNonModel = new Set<string>([...setupNonModel, ...cleanupNonModel]);

      // Quick 260803-w7b seam 3 — mount-phase helper CALLS. Gated on
      // `lh.phase === 'mount'` (D-05): an `$onUpdate` hook keeps its real dep
      // array, so React re-creates its closures when a dep changes and there is
      // no staleness to defend against. Verified live at `FlowCanvas.tsx:3653`,
      // where the same `currentGraph()` call sits in the `[graph]`-dep effect
      // and must stay byte-identical.
      const helperRewriteActive = lh.phase === 'mount' && eligibleMountHelpers.size > 0;

      // Quick 260806-w00 seam 4 (D-01..D-05) — the subset of eligible helpers
      // whose VALUE positions may be routed through the stable wrapper for
      // THIS hook. Computed per-hook (not once) because the D-04
      // pairing-safety test is relative to `idx`.
      const wrappableForThisHook: Set<string> = helperRewriteActive
        ? new Set([...eligibleMountHelpers].filter((n) => isHelperWrappableForHook(n, idx)))
        : new Set<string>();

      // The old early return lived here. It is now conditional on the HELPER
      // pass also having nothing to do — otherwise a hook whose body reads no
      // prop / state but DOES call a stale-capable helper would be skipped.
      if (localModel.size === 0 && localNonModel.size === 0 && !helperRewriteActive) return;

      // 260521 sortable-stale-state — `localModel` now holds two flavours of
      // bare-identifier name: watched model props AND mount-phase reactive
      // state/model reads. Both rewrite to `_<X>Ref.current` and both want the
      // identical synced-ref decl (`const _<X>Ref = useRef(<bareName>); …`),
      // so both are merged into `actuallyRewrittenModelProps` — the section
      // 5b-bis ref-decl emit iterates that one set, and because it is a `Set`
      // a name that is BOTH a watched prop and a mount-state read emits
      // exactly once.
      //
      // Quick 260829-8lz — route by ORIGIN here too. A name discovered via
      // `mountReactiveComputedNames` goes to its OWN `actuallyRewrittenComputed`
      // set instead: 5b-bis (which `actuallyRewrittenModelProps` drives) runs
      // BEFORE the `ir.computed` `useMemo` loop, so seeding `useRef(doubled)`
      // there would be a TDZ ReferenceError (T-2608298LZ-01). The two sets are
      // disjoint by construction — `mountReactiveComputedNames`'s collision
      // guard already excludes any computed name that collides with a prop /
      // state / template-ref name.
      for (const n of localModel) {
        if (mountReactiveComputedNames.has(n)) actuallyRewrittenComputed.add(n);
        else actuallyRewrittenModelProps.add(n);
      }
      // Quick 260803-swj seam 2 — route by ORIGIN, not by hook. A watch-sourced
      // name keeps its existing component-wide semantics; a name discovered
      // only via the mount-phase widening goes to the mount-scoped set so the
      // dep filter below stays narrow (see that set's declaration).
      for (const n of localNonModel) {
        if (watchedNonModelPropNames.has(n)) actuallyRewrittenNonModelProps.add(n);
        else mountOnlyRewrittenNonModelProps.add(n);
      }

      // Now rewrite setupCloned. We replace setupBodyForRewrite (the inner
      // body) with the rewritten version. For arrow/fn-expr setups, we
      // rebuild the arrow with the rewritten body. For block/expression
      // setups, we rewrite directly.
      //
      // Quick 260803-swj seam 2 (follow-up) — skipped entirely when THIS body
      // has no discovered read (the names came from the cleanup body only).
      // Leaving the map entry unset makes the lifecycle loop fall back to
      // `paired?.setupCloned ?? lh.setup`, i.e. the original node, byte-identical.
      //
      // Quick 260803-w7b seam 3 — the helper-CALL rewrite composes INTO that
      // same gate rather than adding a second rebuild: one discovery, one
      // rewrite, one rebuild. A second `t.arrowFunctionExpression(...)`
      // reconstruction is exactly the comment-destroying shape swj's S2 caught.
      const helperSetup = helperRewriteActive
        ? rewriteMountHelperCalls(setupBodyForRewrite, eligibleMountHelpers, wrappableForThisHook)
        : null;
      if (helperSetup) {
        for (const n of helperSetup.rewritten) actuallyRewrittenMountHelpers.add(n);
        // Quick 260806-w00 seam 4 (D-01) — a wrapped value position reads
        // `_<H>Ref.current` from inside the wrapper, so it needs the SAME
        // synced-ref decl as a call rewrite.
        for (const n of helperSetup.wrapped) actuallyRewrittenMountHelpers.add(n);
      }
      if (
        setupModel.size > 0 ||
        setupNonModel.size > 0 ||
        (helperSetup?.rewritten.size ?? 0) > 0 ||
        (helperSetup?.wrapped.size ?? 0) > 0
      ) {
        // The helper pass mutated the SAME body node in place (its callee slots),
        // so the prop rewrite below runs over the already-indirected body and
        // both changes land in ONE rebuilt arrow.
        const rewrittenInner =
          setupModel.size > 0 || setupNonModel.size > 0
            ? rewriteWatchedPropReads(
                helperSetup ? helperSetup.node : setupBodyForRewrite,
                localModel,
                localNonModel,
              )
            : helperSetup!.node;
        // Phase 09 rebuild-site audit (Pattern 4 / Pitfall 3): both the arrow
        // and function-expression rebuilds below reuse `setupCloned.params` /
        // `cleanupCloned.params` by reference — every param `typeAnnotation`
        // survives. `t.arrowFunctionExpression` / `t.functionExpression` do NOT
        // carry `returnType` / `typeParameters`; the locked Phase 09 TS surface
        // excludes both, so the drop is in scope and intentional.
        let newSetupCloned: t.Expression | t.BlockStatement;
        if (t.isArrowFunctionExpression(setupCloned)) {
          newSetupCloned = t.arrowFunctionExpression(
            setupCloned.params,
            rewrittenInner,
            setupCloned.async,
          );
        } else if (t.isFunctionExpression(setupCloned)) {
          newSetupCloned = t.functionExpression(
            setupCloned.id,
            setupCloned.params,
            t.isBlockStatement(rewrittenInner)
              ? rewrittenInner
              : t.blockStatement([t.returnStatement(rewrittenInner)]),
            setupCloned.generator ?? false,
            setupCloned.async ?? false,
          );
        } else {
          newSetupCloned = rewrittenInner;
        }
        rewrittenSetupByIdx.set(idx, newSetupCloned);
      }

      // Quick 260803-swj seam 2 (follow-up) — same per-body gate for cleanup.
      const helperCleanup =
        helperRewriteActive && cleanupBodyForRewrite
          ? rewriteMountHelperCalls(
              cleanupBodyForRewrite,
              eligibleMountHelpers,
              wrappableForThisHook,
            )
          : null;
      if (helperCleanup) {
        for (const n of helperCleanup.rewritten) actuallyRewrittenMountHelpers.add(n);
        for (const n of helperCleanup.wrapped) actuallyRewrittenMountHelpers.add(n);
      }

      // Quick 260806-w00 seam 4 (D-01/D-02) — the union of value positions
      // wrapped in EITHER body of this hook. D-04's pairing-safety gate
      // guarantees a wrappable helper's value positions are ALL inside this
      // one hook, so there is no cross-hook union concern — a helper is
      // wrapped in at most one hook.
      const wrappedForHook = new Set<string>([
        ...(helperSetup?.wrapped ?? []),
        ...(helperCleanup?.wrapped ?? []),
      ]);
      if (wrappedForHook.size > 0) wrappedByIdx.set(idx, wrappedForHook);

      // Quick 260803-w7b seam 3 (D-07) — a helper may be dropped from THIS
      // hook's dep array only when it was rewritten (call OR value-position
      // wrap) in at least one body AND has zero residual references across
      // BOTH. A helper that is both called/wrapped and left with a bare
      // (unsafe-to-wrap) value position keeps its dep, so the emitted
      // directive survives.
      if (helperRewriteActive) {
        const residual = new Set<string>([
          ...(helperSetup?.residual ?? []),
          ...(helperCleanup?.residual ?? []),
        ]);
        const fully = new Set<string>();
        for (const n of [
          ...(helperSetup?.rewritten ?? []),
          ...(helperCleanup?.rewritten ?? []),
          ...(helperSetup?.wrapped ?? []),
          ...(helperCleanup?.wrapped ?? []),
        ]) {
          if (!residual.has(n)) fully.add(n);
        }
        if (fully.size > 0) fullyIndirectedHelpersByIdx.set(idx, fully);
      }

      if (cleanupCloned) {
        if (
          cleanupBodyForRewrite &&
          (cleanupModel.size > 0 ||
            cleanupNonModel.size > 0 ||
            (helperCleanup?.rewritten.size ?? 0) > 0 ||
            (helperCleanup?.wrapped.size ?? 0) > 0)
        ) {
          const rewrittenCleanupInner =
            cleanupModel.size > 0 || cleanupNonModel.size > 0
              ? rewriteWatchedPropReads(
                  helperCleanup ? helperCleanup.node : cleanupBodyForRewrite,
                  localModel,
                  localNonModel,
                )
              : helperCleanup!.node;
          let newCleanupCloned: t.Expression;
          if (t.isArrowFunctionExpression(cleanupCloned)) {
            newCleanupCloned = t.arrowFunctionExpression(
              cleanupCloned.params,
              rewrittenCleanupInner,
              cleanupCloned.async,
            );
          } else if (t.isFunctionExpression(cleanupCloned)) {
            newCleanupCloned = t.functionExpression(
              cleanupCloned.id,
              cleanupCloned.params,
              t.isBlockStatement(rewrittenCleanupInner)
                ? rewrittenCleanupInner
                : t.blockStatement([t.returnStatement(rewrittenCleanupInner)]),
              cleanupCloned.generator ?? false,
              cleanupCloned.async ?? false,
            );
          } else {
            newCleanupCloned = rewrittenCleanupInner as t.Expression;
          }
          rewrittenCleanupByIdx.set(idx, newCleanupCloned);
        }
      }
    });
  }

  // 5. Build hookSection.
  const hookLines: string[] = [];

  // Phase 36 — cross-component context. `useContext(...)` is a hook and MUST
  // run at the top of the component body (before any conditional return), so
  // the inject binders + the `const __ctx_<key> = rozieContext('<key>')`
  // declarations (referenced by the shell's `<__ctx_<key>.Provider>` wrap) lead
  // the hookSection. Empty-gated: nothing is pushed when there is no context.
  if (contextEmit.injectLines.length > 0) {
    hookLines.push(...contextEmit.injectLines);
  }
  if (contextEmit.contextDecls.length > 0) {
    hookLines.push(...contextEmit.contextDecls);
  }

  if (portalsEmit.hasPortals) {
    hookLines.push(portalsEmit.refDeclLine);
  }

  // 5.0. Defaults rebind for non-model props that declare a default. We rebind
  //     the function parameter `_props` to a new const `props` whose missing
  //     fields are filled from declared defaults. Model:true props are handled
  //     by useControllableState below; their defaults route through the
  //     `default<Name>` seed prop rather than this rebind. shell.ts uses the function
  //     parameter name `_props` whenever `propsDefaultsBlock` is non-empty.
  //
  // Phase 16 R1 / D-01 / D-02 — include `default: null` and all primitive
  // defaults (0 / '' / false). The prior `!t.isNullLiteral` filter dropped
  // null-default props so an empty consumer call read `undefined` (not the
  // declared `null`) — divergent from Vue/Angular. Null IS the declared
  // default; assigning null is the intended semantic. For factory defaults
  // (() => [] / () => ({})) emit a `useRef(() => (<factory>)()).current`
  // hoist line BEFORE the merged-`props` block so the cached value is
  // referenced by the coalesce. This is the D-02 once-per-instance contract
  // (matches Vue 3's withDefaults factory-default behavior). The previous
  // inline `(<factory>)()` form re-invoked the factory on every render,
  // breaking referential equality across renders.
  const defaultedNonModelProps = ir.props.filter((p) => !p.isModel && p.defaultValue !== null);
  let propsDefaultsBlock = '';
  if (defaultedNonModelProps.length > 0) {
    // Step 1 — for FACTORY defaults, emit `const __default<X> = useRef(() =>
    // (<factory>)()).current;` BEFORE the merged-`props` block. The ref's
    // initializer arg is invoked exactly once at mount time and the cached
    // value is reused across the instance's lifetime (D-02 once-per-instance).
    // Spike-012 — a FACTORY default is an arrow whose BODY is an array/object
    // LITERAL (per-instance mutable default). A `type: Function, default: () => {}`
    // arrow is NOT a factory (the arrow IS the value) — matching the file's own
    // model-prop rule below + Vue/Angular/Lit.
    const factoryDefaultProps = defaultedNonModelProps.filter((p) =>
      isMutableLiteralFactoryDefault(p.defaultValue),
    );
    if (factoryDefaultProps.length > 0) {
      collectors.react.add('useState');
      for (const p of factoryDefaultProps) {
        const raw = genCode(p.defaultValue!);
        const cachedName = `__default${capitalize(p.name)}`;
        // `useState(() => factory())[0]` is the React-idiomatic once-per-
        // instance lazy-init pattern (React docs: "If you pass a function to
        // useState, React will only call it during the initial render").
        // The setter is dropped because the cached value never changes.
        // useRef(() => factory()) would NOT work — useRef stores its first
        // arg verbatim (the factory function), not its invocation result.
        hookLines.push(`const ${cachedName} = useState(() => (${raw})())[0];`);
      }
    }
    const defaultLines = defaultedNonModelProps.map((p) => {
      const dv = p.defaultValue!;
      // FACTORY = array/object-literal-body arrow (see the filter above); it is
      // cached in a `__default<X>` useState above and reused here.
      const isFactory = isMutableLiteralFactoryDefault(dv);
      let dflt: string;
      if (isFactory) {
        dflt = `__default${capitalize(p.name)}`;
      } else if (t.isArrowFunctionExpression(dv) || t.isFunctionExpression(dv)) {
        // A NON-factory function VALUE (e.g. `type: Function, default: () => {}`) —
        // the arrow IS the default. Parenthesize so `?? (() => {})` parses (arrow
        // has lower precedence than `??`).
        dflt = `(${genCode(dv)})`;
      } else {
        // Primitive default — emit the literal expression in the coalesce
        // operand (null / 0 / '' / false / identifier / member expr / etc.).
        dflt = genCode(dv);
      }
      return `  ${p.name}: _props.${p.name} ?? ${dflt},`;
    });
    // 2026-05-18 — Override defaulted fields as REQUIRED in the merged `props`
    // type so downstream `props.step` reads don't fire TS18048 ("possibly
    // undefined"). The override narrows just the defaulted slots; other
    // fields keep the interface's optional-marker. Without this override, the
    // declared type was bare `${propsInterfaceName(ir.name)}` and TS treated `..._props` spread
    // as "still optional" → every `props.step + 1` arithmetic was an error.
    //
    // Phase 16 — for `default: null` props, widen the override type with
    // `| null` so the merged-props type accepts null as a legal value
    // (mirrors Svelte's `(${typeText}) | null` widening at svelte/
    // emit/emitScript.ts:232). Without this widening,
    // `{ a: ((...args)=>any) | null }` would fail to narrow from
    // `_props.a ?? null` for `((...args)=>any) | undefined` slots.
    //
    // Use `Omit<XProps, 'defaulted...'> & { ... }` rather than `XProps & { ... }`:
    // a plain intersection narrows to the COMMON subtype of the original
    // optional field and the override (`string | undefined` ∩ `string | null`
    // = `string`), which strips the `| null` widening and the coalesce write
    // `field: _props.field ?? null` fails to assign back. `Omit` cleanly
    // removes the original field type so the override stands alone.
    const defaultedNames = defaultedNonModelProps.map((p) => `'${p.name}'`);
    const requiredOverride = defaultedNonModelProps
      .map((p) => {
        const tsTypeForOverride = renderPropTypeForOverride(p);
        // quick 261207-aqa (item 3): `default: undefined` (Identifier `undefined`) widens
        // with `| undefined` for the same reason `default: null` widens with `| null` —
        // the `x: _props.x ?? undefined` merge line yields `T | undefined`, which a bare
        // required `T` override rejects (TS2322). Internal body type only; the `.d.ts`
        // / consumer surface is untouched.
        const dv = p.defaultValue!;
        const widened = t.isNullLiteral(dv)
          ? `(${tsTypeForOverride}) | null`
          : t.isIdentifier(dv, { name: 'undefined' })
            ? `(${tsTypeForOverride}) | undefined`
            : tsTypeForOverride;
        return `${p.name}: ${widened}`;
      })
      .join('; ');
    const mergedType = `Omit<${propsInterfaceName(ir.name)}, ${defaultedNames.join(' | ')}> & { ${requiredOverride} }`;
    // Spread first so user-supplied values come through, then explicit
    // `X: _props.X ?? <default>` lines override any missing/undefined values
    // with the declared default.
    propsDefaultsBlock =
      `const props: ${mergedType} = {\n` + `  ..._props,\n` + `${defaultLines.join('\n')}\n` + `};`;
    hookLines.push(propsDefaultsBlock);
  }

  // Plan 14-05 — cross-framework attribute fallthrough rest binding. When
  // `inheritAttrs !== false`, synthesise `const { foo, ...attrs } = <propsParam>`
  // so the rewriteTemplateExpression `$attrs` Identifier rewrite (which lowers
  // `$attrs` → bare `attrs`, set up in Plan 14-03) resolves. Declared prop
  // names are listed explicitly so the rest bucket carries only consumer-
  // passed attributes the component did NOT declare. A `void name1, name2;`
  // line follows the destructure to suppress TS6133 (unused-locals) for the
  // declared names — the prop values are read via the existing `props.X` /
  // `_props.X` patterns set up above, NOT via these destructured locals
  // (which would collide with the upstream state hooks).
  //
  // `hasPropsDefaults` decides the parameter name: when at least one non-
  // model prop has a declared default, shell.ts renames the function param
  // from `props` to `_props` (the rebinder block creates `props` as the
  // merged object). Both expose every consumer-passed key — read from
  // whichever the shell named.
  //
  // Phase 14.1 follow-up — also synthesise when the template carries an
  // explicit `spreadBinding` (`r-bind="$attrs"`) even if `inherit-attrs="false"`
  // suppresses auto-fallthrough. The `$attrs` rewrite at
  // `rewriteTemplateExpression.ts:137` lowers the identifier to bare `attrs`;
  // without this destructure that reference dangles and React throws at
  // render, killing the whole tree. Mirrors the Lit fix at
  // `emitLit.ts:160` (same gate-widening for the explicit-manual case).
  // Phase 15 D-19 gate widening — also trigger the `attrs` IIFE when the
  // template references `$listeners` (synthesized auto-fallthrough OR
  // explicit `r-on="$listeners"`). React lowers `$listeners` to bare
  // `attrs` at template-expression rewrite time, so the IIFE must emit
  // even when `inherit-attrs="false"` AND no `r-bind="$attrs"` — without
  // this widening the lowered `attrs` reference would dangle and tsc
  // reports TS2304 (Cannot find name 'attrs').
  if (
    ir.inheritAttrs !== false ||
    templateUsesSpreadBinding(ir.template) ||
    ir.inheritListeners !== false ||
    templateUsesListenersSpread(ir.template)
  ) {
    const propsParam = defaultedNonModelProps.length > 0 ? '_props' : 'props';
    // `declaredNames` covers every field `emitPropsInterface.ts` puts on the
    // props interface — `ir.props` (+ the model triplet) AND `ir.emits`
    // (Quick 260802-v1v seam 1). Before this, `ir.emits` never entered the
    // list: `emitPropsInterface.ts` declares `onChange?` etc. on the
    // interface, but the destructure/rest-bucket skip list didn't know about
    // it, so an emit-handler prop fell into the `attrs` fallthrough spread on
    // the root DOM element and a consumer's handler fired twice — once via
    // the direct `props.onX(...)` call, once more as a native DOM listener.
    // When `ir.props.length === 0` the destructure is empty regardless of
    // `ir.emits.length`; previously the guard
    // `ir.props.length === 0 && ir.emits.length === 0` would emit
    // `const { , ...rest } = ...` + `void ;` (both JS syntax errors) for a
    // no-`<props>` + `$emit(...)` component. Compute the declared-names list
    // first, then route on its emptiness — covering both no-props/no-emits
    // and no-props/with-emits via the same simple path. (CR-01)
    const declaredNames = [
      ...ir.props.map((p) => p.name),
      // model: true props add `defaultValue` + `onValueChange` consumer-side
      // (useControllableState convention) — strip both so they never leak
      // into the rest bucket. The model prop name itself (`value`) is in
      // declaredNames already.
      ...ir.props.flatMap((p) =>
        p.isModel
          ? [
              'defaultValue',
              `on${p.name[0]!.toUpperCase()}${p.name.slice(1)}Change`,
              // Some model props use `default<Name>` (e.g. `defaultItems` for `items` model);
              `default${p.name[0]!.toUpperCase()}${p.name.slice(1)}`,
            ]
          : [],
      ),
      // Emit-handler props — same `toPascalCase` + empty-guard emitPropsInterface.ts
      // uses to declare `on<Pascal>?` on the interface (:151-155), imported
      // rather than re-derived so the two sides cannot drift on a kebab
      // emit name.
      ...ir.emits.flatMap((e) => {
        const eventPascal = toPascalCase(e);
        return eventPascal.length === 0 ? [] : [`on${eventPascal}`];
      }),
      // Slot props (Quick 261008-mmu) — the third member of this class after
      // props and emit handlers. `emitPropsInterface.ts` declares `children?`
      // (default slot) / `render<Name>?` (named) via `emitSlotDecl`, plus the
      // `slots?:` record whenever any slot exists; none of them were on this
      // skip list, so they fell into the `attrs` rest bucket spread onto the
      // root DOM element. Names come from the same helper that names the
      // interface fields; the `slots` gate is the interface's own
      // `ir.slots.length > 0`.
      ...slotPropFieldNames(ir),
      ...(ir.slots.length > 0 ? ['slots'] : []),
    ];
    const declaredNamesUnique = Array.from(new Set(declaredNames));
    if (declaredNamesUnique.length === 0) {
      // No declared prop surface — every key on the param is a fallthrough
      // attribute. (Includes the `ir.props.length === 0 && ir.emits.length > 0`
      // case that previously fell into the IIFE branch and emitted invalid
      // empty-destructure / empty-void code.)
      hookLines.push(`const attrs = ${propsParam} as Record<string, unknown>;`);
    } else {
      // Wrap the destructure in an IIFE so the destructured prop locals are
      // scoped inside the IIFE — otherwise a declared prop name collides with
      // an outer state hook (`const items` clashes with
      // `const [items, setItems] = useControllableState(...)`). The IIFE
      // returns ONLY the rest bucket; outer `attrs` carries no inner locals.
      const propNameList = declaredNamesUnique.join(', ');
      // TypeScript flags unused destructured locals (TS6133) under strict
      // settings; the IIFE wrapper plus `void` short-circuits also silences
      // them. We use a single statement chain since the IIFE only returns
      // the rest bucket.
      hookLines.push(
        `const attrs: Record<string, unknown> = (() => {\n` +
          `  const { ${propNameList}, ...rest } = ${propsParam} as ${propsInterfaceName(ir.name)} & Record<string, unknown>;\n` +
          `  void ${declaredNamesUnique.join('; void ')};\n` +
          `  return rest;\n` +
          `})();`,
      );
    }
  }

  // 5a-bis. Portal-slot stable-renderer refs (Spike 003 FullCalendar React fix).
  //
  // For each portal slot, emit two lines:
  //   const _render<Pascal>Ref = useRef(props.render<Pascal>);
  //   _render<Pascal>Ref.current = props.render<Pascal>;
  //
  // The mount-phase useEffect's portal closure (emitPortals.closureBlock)
  // reads `_render<Pascal>Ref.current` instead of `props.render<Pascal>`,
  // and the slot SignalRef is filtered out of the useEffect dep array below.
  // Without this indirection, a consumer passing a fresh-arrow
  // `renderEvent={({ arg }) => <span>...</span>}` would trigger useEffect
  // cleanup → setup on every consumer render, unmounting just-scheduled-
  // but-not-yet-committed portal entries and leaving
  // engine-owned portal containers empty (FullCalendar VR `react` cell).
  //
  // The during-render `ref.current = props.X` assignment is the canonical
  // React 18 idiom for "stable handler / mutable value" — see useEffectEvent
  // RFC + React 18 useRef docs. It's safe here because the assignment is
  // idempotent (same prop → same value) and the ref isn't a DOM ref.
  if (portalsEmit.hasPortals && portalsEmit.rendererRefLines.length > 0) {
    hookLines.push(portalsEmit.rendererRefLines);
  }

  // Quick 260829-cd4 — the `portals` closure is declared at COMPONENT scope
  // (hook section), immediately after `rendererRefLines` (whose
  // `_render<Pascal>Ref.current` reads the closure body consumes — order is
  // load-bearing). Previously it was declared INSIDE the first mount-phase
  // `useEffect`, which meant a top-level `<script>` helper (or a `$watch`
  // body, which is NOT part of `ir.lifecycle` and therefore never got the
  // closure at all) referencing `$portals.<name>` resolved to an
  // out-of-scope `portals` — a silent `ReferenceError` at runtime and
  // `TS2304` on the bundled-leaf strict typecheck. Recreating the closure
  // object each render is harmless and intentional: it is a pure closure
  // reading `<ref>.current`, so a stale capture still resolves the current
  // renderer. See `.planning/notes/class-a-sigil-scoping.md` §3.
  if (portalsEmit.hasPortals) {
    hookLines.push(portalsEmit.closureBlock);
  }

  // 5a. Hoisted useRef declarations (one per hoist instruction).
  //     `h.tsType` carries the explicit type argument when typeNeutralizeScript
  //     annotated the source `let` declarator (a null/undefined-initialised
  //     module-let — the engine-wrapper pattern). Bare `useRef(null)` infers
  //     `RefObject<null>`, so the engine assignment would be TS2322;
  //     `useRef<any>(null)` keeps `.current` assignable.
  for (const h of hoistResult.hoisted) {
    const typeArg = h.tsType ? `<${h.tsType}>` : '';
    hookLines.push(`const ${h.name} = useRef${typeArg}(${genCode(h.initialExpr)});`);
  }

  // 5b. useControllableState for each model:true prop.
  for (const p of ir.props) {
    if (!p.isModel) continue;
    collectors.runtime.add('useControllableState');
    const setterName = 'set' + capitalize(p.name);
    // Plan 04-04 — defaults like `() => []` (arrow factory) need parens when
    // appearing as the RHS of `??` because `a ?? () => []` doesn't parse
    // (operator precedence: `??` has higher precedence than the arrow's `=>`).
    // Wrap in parens unconditionally for arrow / function-expression defaults.
    let dflt: string;
    let controllableTypeArg: string | null = null;
    if (p.defaultValue === null) {
      // 260521-oao — a no-default model prop (notably a `required: true`
      // model prop) has no author `default:`. `useControllableState`'s
      // `defaultValue` option is typed `T` (non-optional), so a bare
      // `undefined` fails tsc. Seed the uncontrolled-mode fallback with the
      // builtin zero-value for the prop's type (matching Lit's `renderDefault`
      // fallback and Dropdown's explicit `false`). For a required model prop
      // `value` is always present so the hook is always controlled and this
      // seed is never observed; for an optional no-default model prop it is a
      // sound uncontrolled-mode initial value.
      dflt = zeroValueFor(p.typeAnnotation, p);
    } else {
      const raw = genCode(p.defaultValue);
      const needsParens =
        t.isArrowFunctionExpression(p.defaultValue) || t.isFunctionExpression(p.defaultValue);
      dflt = needsParens ? `(${raw})` : raw;
      // Arrow factory case: emit `(props.defaultValue ?? <factoryArrow>)()` so
      // the default callable is invoked and we get the actual value (Vue's
      // factory-form prop default convention). Detect by checking if the
      // default's body is an array/object literal (the factory pattern).
      if (
        t.isArrowFunctionExpression(p.defaultValue) &&
        (t.isArrayExpression(p.defaultValue.body) || t.isObjectExpression(p.defaultValue.body))
      ) {
        // Invoke the factory: `(() => [])()` → `[]`. The user's default is
        // intended as a per-instance fresh value (avoiding shared-mutable-default).
        dflt = `${dflt}()`;
        // quick 261205-jx6 — an authored `tsType` + an ARRAY-literal factory seed
        // (e.g. a `[lng, lat]` tuple model with `default: () => [0, 0]`): the IIFE
        // gives the literal no tuple context, so it is typed `number[]`, and the
        // contravariant `onValueChange` candidate (the tuple) then wins `T`
        // inference and rejects it (TS2322). Pass `T` explicitly so the seed is
        // contextually typed. Scoped to exactly this shape: no tsType, or an
        // object-literal factory, keeps the byte-identical untyped call.
        if (p.tsType && t.isArrayExpression(p.defaultValue.body)) {
          controllableTypeArg = renderPropStaticType(p, renderType);
        }
      }
    }
    // D-84 model:true triplet — the public seed prop is keyed to the model
    // name (`default${Pascal}`: defaultValue / defaultOpen / defaultItems),
    // matching emitTypes.ts's `.d.ts` emission and Radix's `defaultOpen` /
    // `defaultChecked` convention. The `useControllableState` OPTION key stays
    // `defaultValue` — that's the runtime hook's own API, not the public prop.
    hookLines.push(
      `const [${p.name}, ${setterName}] = useControllableState${controllableTypeArg ? `<${controllableTypeArg}>` : ''}({\n` +
        `  value: props.${p.name},\n` +
        `  defaultValue: props.default${capitalize(p.name)} ?? ${dflt},\n` +
        `  onValueChange: props.on${capitalize(p.name)}Change,\n` +
        `});`,
    );
  }

  // 5b-bis. Plan 07.7 follow-up — watched-prop / mount-state stable refs.
  //
  // For each prop X that has a sibling `$watch(() => $props.X, ...)` AND is
  // actually read from a lifecycle hook body — OR (260521 sortable-stale-state)
  // each reactive state/model value read from a MOUNT-phase hook body —
  // emit:
  //   const _<X>Ref = useRef(<reactIdent>);
  //   _<X>Ref.current = <reactIdent>;
  //
  // The lifecycle body's `<reactIdent>` reads were rewritten to
  // `_<X>Ref.current` by the same pre-compute pass, so (for watched props) the
  // useEffect dep array drops the watched prop without tripping
  // `react-hooks/exhaustive-deps`, and (for mount-state reads) a closure
  // created in the `[]`-dep mount effect reads the LATEST value via `.current`
  // instead of the frozen first-render destructured const. The watcher /
  // React state owns reactive updates; the synced `_<X>Ref.current = <X>`
  // assignment during render keeps the ref live.
  //
  // ORDERING — a ref decl `useRef(<reactIdent>)` references the bound binding,
  // so it MUST be emitted AFTER that binding's declaration:
  //   - non-model props  → `props.<X>` is always in scope → emit here.
  //   - model props      → `useControllableState` (section 5b above) → emit here.
  //   - `ir.state` names → `useState` (section 5c BELOW) → DEFERRED to 5c-bis,
  //                        else `const _<X>Ref = useRef(<X>)` would hit the
  //                        not-yet-declared `useState` const (TDZ at render).
  // `actuallyRewrittenModelProps` carries both watched model props and
  // mount-state model/`ir.state` reads; we partition `ir.state` names out so
  // they emit after section 5c.
  //
  // Sorting (alphabetical) keeps the emit deterministic across runs
  // for snapshot stability.
  const stateDeclNames = new Set(ir.state.map((s) => s.name));
  const deferredStateRefNames: string[] = [];
  {
    const sortedModelRefs = [...actuallyRewrittenModelProps].sort();
    // Quick 260803-swj seam 2 — SORTED UNION of both non-model sets, so each
    // name emits exactly one `const _<X>Ref = useRef(props.<X>)` pair (a Set
    // dedupes a name that is both watch-sourced and mount-read). Alphabetical
    // ordering keeps the emit deterministic for snapshot stability.
    // `$emit` handler refs (`rewriteScript` for `<script>`, and
    // `collectListenerEmitPropNames` for inline `<listeners>` handlers — the
    // latest-handler lowering) join the same union, so a handler that is also
    // read directly in the mount body still emits one pair.
    //
    // The `_<X>Ref.current = props.<X>` line writes a ref DURING RENDER on
    // purpose: closures created in an earlier render must see this render's
    // handler before any effect runs. It is the same idiom `useControllableState`
    // (@rozie/runtime-react) uses for `onValueChange`; the written value is a
    // pure function of props, so a discarded concurrent render leaves nothing
    // wrong behind (the next committed render overwrites it).
    const sortedNonModelRefs = [
      ...new Set([
        ...actuallyRewrittenNonModelProps,
        ...mountOnlyRewrittenNonModelProps,
        ...rewriteResult.emitRefPropNames,
        ...collectListenerEmitPropNames(ir),
      ]),
    ].sort();
    for (const name of sortedNonModelRefs) {
      collectors.react.add('useRef');
      hookLines.push(
        `const _${name}Ref = useRef(props.${name});\n` + `_${name}Ref.current = props.${name};`,
      );
    }
    for (const name of sortedModelRefs) {
      // `ir.state` names lower to `useState` (section 5c) which is declared
      // AFTER this block — defer their ref decls to section 5c-bis.
      if (stateDeclNames.has(name)) {
        deferredStateRefNames.push(name);
        continue;
      }
      collectors.react.add('useRef');
      hookLines.push(`const _${name}Ref = useRef(${name});\n` + `_${name}Ref.current = ${name};`);
    }
  }

  // 5c. useState for each StateDecl.
  for (const s of ir.state) {
    collectors.react.add('useState');
    const setterName = 'set' + capitalize(s.name);
    // Quick task 260520-w18 bug class 2 — an empty-array `<data>` initializer
    // (`files: []`) types as `useState<never[]>([])`, so `files.map(f => f.id)`
    // fails TS2339 ("Property 'id' does not exist on type 'never'"). Engine
    // wrappers routinely seed a `$data` array empty and let the engine
    // populate it. Annotate the empty-array literal case as `any[]`.
    //
    // Phase 16-04 — a `<data>` initializer of `null` types as `useState<null>`,
    // so a later `setX(<number>)` fails TS2345. The SortableList keyboard
    // re-land uses `liftedIndex: null` and writes `liftedIndex.set(index)`
    // where `index` is a number. Same widening intent as Angular's
    // `signal<any>(null)` (Plan 16-01) — annotate the bare-null case as `any`.
    let stateTypeArg = '';
    if (t.isArrayExpression(s.initializer) && s.initializer.elements.length === 0) {
      stateTypeArg = '<any[]>';
    } else if (t.isNullLiteral(s.initializer)) {
      stateTypeArg = '<any>';
    } else if (t.isObjectExpression(s.initializer) && s.initializer.properties.length === 0) {
      // Class 2 (Phase 65-02) — an empty-object `<data>` default
      // (`rowSelectionDefault: {}`) types as `useState<{}>({})`, so a later
      // string-key index (`bag[id]`) fails TS7053 ("no index signature on type
      // '{}'"). Widen to `Record<string, any>` — the same widening the props
      // renderer applies to a bare `Object` type — so the narrow inference is
      // gone. Narrow-literal ONLY: a non-empty object literal is well-inferred
      // and stays byte-identical (no type arg).
      stateTypeArg = '<Record<string, any>>';
    }
    // Quick 260622-siv — APPLY (a): when a top-level props-seed folded for this
    // state (all 4 gates held in the pre-pass), emit the lazy initializer
    // `useState(() => <seed expr>)` instead of `useState(<lit>)`. The literal
    // `<data>` default is correctly discarded — the seed always overwrote it on
    // first render. `arrowBody` wraps the expression as `() => …` (and parens an
    // object-literal body). The redundant render-body `setX` is dropped in the
    // residual-body loop via `seedConsumedIndices`.
    const seedInit = seedInitByState.get(s.name);
    // Quick 260717-uvl (ROZ208 make-it-work) — route a NON-seed initializer
    // through the SAME rewriteTemplateExpression the seed branch above already
    // uses, so a `<data>` initializer that reads `$props.x`/`$data.x` (the
    // idiomatic Vue-port derived-initial pattern) lowers to the per-target
    // read instead of leaking the raw `$props`/`$data` sigil (TS2304 +
    // runtime ReferenceError). DESIGN CAVEAT: this SNAPSHOTS the prop/data
    // value at mount — it does not track later changes (the derived-state
    // footgun, uniform across all six targets). The `$onMount` seed above
    // remains the honest REACTIVE form; this only makes the snapshot form work.
    hookLines.push(
      seedInit
        ? `const [${s.name}, ${setterName}] = useState${stateTypeArg}(${arrowBody(seedInit)});`
        : `const [${s.name}, ${setterName}] = useState${stateTypeArg}(${
            initializerHasLeakingSigil(s.initializer)
              ? rewriteTemplateExpression(stripInitializerComments(s.initializer), ir)
              : genCode(s.initializer)
          });`,
    );
  }

  // 5c-bis. 260521 sortable-stale-state — synced refs for `ir.state` names
  // read from a mount-phase hook body, deferred from section 5b-bis so they
  // land AFTER the `useState` declarations they reference (avoids a TDZ
  // ReferenceError at render — see the 5b-bis ORDERING note). Same shape as
  // the model-prop refs: `const _<X>Ref = useRef(<X>); _<X>Ref.current = <X>;`.
  for (const name of deferredStateRefNames.sort()) {
    collectors.react.add('useRef');
    hookLines.push(`const _${name}Ref = useRef(${name});\n` + `_${name}Ref.current = ${name};`);
  }

  // 5d. useRef for each RefDecl. Element type guessed from elementTag.
  //
  // Phase 66 (D-2 Handle-INTERFACE route, SC-1): a ref that points at a
  // `<components>`-composed CHILD is typed as the child's already-exported
  // `<Name>Handle` interface (React's `$expose` handle is a plain object) so
  // `$refs.child.exposedMethod()` typechecks. The shared core resolver decides
  // "is this ref a composed component" — it returns NOTHING for a DOM ref, so
  // the DOM `switch` below runs UNCHANGED for every non-composed ref (the
  // inertness/byte-identity carve-out). The `<Name>Handle` import is wired at
  // the child-import synthesis site (emitReact.ts).
  const componentRefs = resolveComponentRefs(ir);
  for (const r of ir.refs) {
    collectors.react.add('useRef');
    const componentLocalName = componentRefs.get(r.name);
    if (componentLocalName !== undefined) {
      hookLines.push(`const ${r.name} = useRef<${componentLocalName}Handle | null>(null);`);
      continue;
    }
    let domType = 'HTMLElement';
    switch (r.elementTag.toLowerCase()) {
      case 'input':
        domType = 'HTMLInputElement';
        break;
      case 'textarea':
        domType = 'HTMLTextAreaElement';
        break;
      case 'select':
        domType = 'HTMLSelectElement';
        break;
      case 'button':
        domType = 'HTMLButtonElement';
        break;
      case 'form':
        domType = 'HTMLFormElement';
        break;
      case 'canvas':
        domType = 'HTMLCanvasElement';
        break;
      case 'div':
        domType = 'HTMLDivElement';
        break;
      case 'dialog':
        domType = 'HTMLDialogElement';
        break;
      case 'img':
        domType = 'HTMLImageElement';
        break;
      case 'ul':
        domType = 'HTMLUListElement';
        break;
      case 'li':
        domType = 'HTMLLIElement';
        break;
    }
    hookLines.push(`const ${r.name} = useRef<${domType} | null>(null);`);
  }

  // 5e. useMemo for each ComputedDecl.
  for (const c of ir.computed) {
    collectors.react.add('useMemo');
    const body = clonedComputedBodies.get(c.name) ?? c.body;
    const depsArr = renderDepArray(c.deps, modelProps);
    // arrowBody handles BlockStatement vs Expression bodies (incl. the
    // ObjectExpression paren-wrap case) by building the arrow as an AST node.
    // ROZ-cast-blindness fix — renderComputedArrow re-applies the author's
    // original TS wrapper around the callback's return value (see its doc).
    const cast = clonedComputedCasts.get(c.name);
    hookLines.push(`const ${c.name} = useMemo(${renderComputedArrow(body, cast)}, ${depsArr});`);
  }

  // 5e-bis. Quick 260829-8lz — synced refs for `ir.computed` names read from a
  // mount-phase hook body, deferred from section 5b-bis so they land AFTER
  // the `useMemo` declarations they reference (avoids a TDZ ReferenceError at
  // render — mirrors section 5c-bis's deferral of `ir.state` refs past
  // `useState`, T-2608298LZ-01). Same shape as the model-prop/state refs:
  // `const _<C>Ref = useRef(<C>); _<C>Ref.current = <C>;`. Sorted
  // alphabetically for snapshot determinism, matching 5b-bis/5c-bis.
  for (const name of [...actuallyRewrittenComputed].sort()) {
    collectors.react.add('useRef');
    hookLines.push(`const _${name}Ref = useRef(${name});\n` + `_${name}Ref.current = ${name};`);
  }

  // 5f. useEffect for each paired LifecycleHook — Plan 04-04: split into a
  // separate `lifecycleEffectsSection` (placed AFTER user arrows) so const-
  // arrow + useCallback helpers from userArrowsSection are in scope when the
  // dep arrays evaluate. Eliminates Plan 04-03 deferred TDZ limitation #1.
  //
  // Quick plan 260515-u2b — WatchHook also lowers to useEffect, but the dep
  // array comes from WatchHook.getterDeps (NOT the callback body's deps).
  // Same `renderDepArray` helper applies; callback body is inlined into the
  // useEffect callback exactly like a lifecycle setup body.

  // Helper-name pre-scan (`allHelperNames` / `helperLocByName`) is built
  // earlier — hoisted above pass 4b in quick
  // 260803-w7b so that pass's lifecycle loop can consult it when deciding
  // which mount-scoped helper CALLS to route through a synced ref. (It was
  // already hoisted once before, out of section 6b and above the lifecycle +
  // watcher loops, in Round 4 of 260519 linechart-watch-recreate.) See the
  // pre-scan block above the pass-4b comment.

  // Quick 260806-w00 seam 4 (LC-01, D-11/D-12) — byte-neutral discovery
  // PRESCAN for the Identifier lifecycle form. `$onUnmount(H)` (standalone)
  // and the paired-cleanup `$onMount(setup, H)` shape never reach pass 4b's
  // `rewriteMountHelperCalls` (there is no AST body to walk — the lifecycle
  // loop below synthesizes the invocation as a STRING from `<node>.name`),
  // so the `_<H>Ref` seeding block right after this comment (keyed off
  // `actuallyRewrittenMountHelpers`, which pass 4b populates) would never
  // learn about these names on its own. Discover them HERE, before that
  // seeding block runs, exactly mirroring seam 3's own hoisted prescan (same
  // failure mode: a name discovered too late never gets its declaration —
  // a render-time ReferenceError for every consumer). `$onMount(H)` is
  // deliberately EXCLUDED (D-11) — it is provably identity-safe (runs DURING
  // mount, when the first-render instance IS current); only the identifier
  // forms that execute at TEARDOWN are eligible.
  const identifierFormCleanupHelpers = new Set<string>();
  ir.lifecycle.forEach((lh, idx) => {
    const paired = lifecyclePairing.perHook[idx];
    if (lh.phase === 'unmount') {
      const unmountCloned = paired?.setupCloned ?? lh.setup;
      if (t.isIdentifier(unmountCloned) && eligibleMountHelpers.has(unmountCloned.name)) {
        identifierFormCleanupHelpers.add(unmountCloned.name);
      }
      return;
    }
    const cleanupCloned = paired?.cleanupCloned ?? null;
    if (
      cleanupCloned &&
      t.isIdentifier(cleanupCloned) &&
      eligibleMountHelpers.has(cleanupCloned.name)
    ) {
      identifierFormCleanupHelpers.add(cleanupCloned.name);
    }
  });
  for (const n of identifierFormCleanupHelpers) actuallyRewrittenMountHelpers.add(n);

  const lifecycleEffectLines: string[] = [];
  // Quick 260803-w7b seam 3 (D-08) — the `_<H>Ref` decls SEED
  // `lifecycleEffectLines`; they must NOT go in `hookSection`.
  // `emitReact.ts` joins `[hookSection, userArrowsSection,
  // lifecycleEffectsSection]` IN THAT ORDER, so a `useRef(<helper>)` emitted
  // into `hookSection` — where seam 2's `_XRef` decls live — would reference a
  // `const … = useCallback(…)` still in its temporal dead zone: a render-time
  // ReferenceError for every consumer. Seeding here puts the decls after every
  // user arrow and immediately before the lifecycle effects, which is the
  // narrowest position that is provably in scope. (A dedicated
  // `helperRefsSection` on `EmitScriptResult` was considered and rejected: it
  // would change the emitScript↔emitReact interface and the sourcemap offset
  // contract for a purely cosmetic gain.) Sorted for snapshot determinism,
  // matching 5b-bis.
  if (actuallyRewrittenMountHelpers.size > 0) {
    collectors.react.add('useRef');
    for (const name of [...actuallyRewrittenMountHelpers].sort()) {
      lifecycleEffectLines.push(`const _${name}Ref = useRef(${name});`);
      lifecycleEffectLines.push(`_${name}Ref.current = ${name};`);
    }
  }
  // Portal-slot primitive (Spike 003) — the `portals` closure itself now
  // lives at component scope (pushed into `hookLines` above, Quick
  // 260829-cd4). What remains to attach here is DISPOSAL ONLY: the bulk-
  // dispose block still rides the FIRST mount-phase lifecycle hook's cleanup
  // (matching every other target's teardown timing). `portalsDisposalAttached`
  // tracks whether that attachment has already happened, so a component with
  // MULTIPLE `$onMount` hooks disposes exactly once. When the component has
  // portals but ends up with NO mount-phase hook at all (a top-level helper
  // or a bare `$watch`, neither of which contributes to `ir.lifecycle`), a
  // dispose-only effect is synthesized after this loop (below) so unmount
  // still clears every portal entry.
  let portalsDisposalAttached = false;
  let sawMountPhaseHook = false;
  ir.lifecycle.forEach((lh, idx) => {
    collectors.react.add('useEffect');
    const paired = lifecyclePairing.perHook[idx];

    // Bug #15 fix (260519 react-watch-onunmount-emit) — a STANDALONE
    // `$onUnmount(fn)` (one not paired with a preceding `$onMount`) is a
    // cleanup-only lifecycle hook: `fn` must run on UNMOUNT. The IR carries
    // its body in `lh.setup` with `lh.phase === 'unmount'`. The general path
    // below treats `lh.setup` as the useEffect SETUP body — which runs on
    // MOUNT — so a lone `$onUnmount` previously mis-lowered to
    // `useEffect(() => { fn(); }, [fn])` (fires on mount). The correct React
    // shape is `useEffect(() => () => { fn(); }, [])`: an empty setup that
    // RETURNS the body as the cleanup, with `[]` deps so it registers once
    // and fires exactly once on unmount. This matches the five sibling
    // targets (Vue `onBeforeUnmount(fn)`, Svelte/Solid `onMount` return,
    // Angular `DestroyRef`, Lit `disconnectedCallback`).
    if (lh.phase === 'unmount') {
      const unmountCloned = paired?.setupCloned ?? lh.setup;
      let unmountBody: string;
      if (t.isIdentifier(unmountCloned)) {
        // Quick 260806-w00 seam 4 (LC-01) — a standalone `$onUnmount(H)`
        // executes AT TEARDOWN, inside a `[]`-dep effect's returned cleanup
        // closure, which freezes `H` at its render-#1 instance. When `H` is
        // eligible (its rendered dep array is non-empty — D-06/D-02 parity),
        // route through the synced ref the D-12 prescan seeded so teardown
        // invokes the CURRENT instance instead.
        unmountBody = identifierFormCleanupHelpers.has(unmountCloned.name)
          ? `_${unmountCloned.name}Ref.current();`
          : `${unmountCloned.name}();`;
      } else if (
        t.isArrowFunctionExpression(unmountCloned) ||
        t.isFunctionExpression(unmountCloned)
      ) {
        const fnBody = unmountCloned.body;
        if (t.isBlockStatement(fnBody)) {
          unmountBody = genBlockInner(fnBody, '    ');
        } else {
          unmountBody = genCode(fnBody) + ';';
        }
      } else {
        unmountBody = genCode(unmountCloned) + ';';
      }
      lifecycleEffectLines.push(
        `useEffect(() => {\n  return () => {\n    ${unmountBody}\n  };\n}, []);`,
      );
      return;
    }

    // Use the rewritten setup/cleanup bodies (watched-prop reads replaced
    // with `_<X>Ref.current`) when the pre-compute pass produced them.
    // Falls back to the un-rewritten paired clone otherwise.
    const setupCloned = rewrittenSetupByIdx.get(idx) ?? paired?.setupCloned ?? lh.setup;
    const cleanupCloned = rewrittenCleanupByIdx.get(idx) ?? paired?.cleanupCloned ?? null;
    // Filter SignalRefs out of the mount-phase useEffect dep array when
    // keeping them would re-fire the engine-mount cleanup+setup loop on
    // every consumer render:
    //
    //   1. Portal-slot renderer SignalRefs (`{ scope: 'slots', path: [<portalName>] }`)
    //      — the portal closure reads the latest renderer via
    //      `_render<Pascal>Ref.current` (Spike 003 FullCalendar React fix).
    //      Per V1 portal-slot constraint (REQ-5): portal slots are NOT
    //      reactive after mount.
    //
    //   2. Watched-prop SignalRefs (`{ scope: 'props', path: [X] }` where
    //      a sibling `$watch(() => $props.X, ...)` exists AND X was
    //      actually read from this hook's body). The body's reads were
    //      already rewritten to `_<X>Ref.current` by the pre-compute pass,
    //      so the dep can drop `props.<X>` / `<X>` without tripping
    //      `react-hooks/exhaustive-deps` (D-62 floor: no eslint-disable).
    //
    // Non-portal slots never appear in `setupDeps` (their content lives
    // in the template, not the lifecycle hook body), so the slot filter
    // doesn't disturb general code paths.
    const filteredSetupDeps = lh.setupDeps.filter((d) => {
      if (d.scope === 'slots' && d.path.length > 0 && portalsEmit.portalSlotNames.has(d.path[0]!)) {
        return false;
      }
      if (
        d.scope === 'props' &&
        d.path.length > 0 &&
        (actuallyRewrittenModelProps.has(d.path[0]!) ||
          actuallyRewrittenNonModelProps.has(d.path[0]!) ||
          // Quick 260803-swj seam 2 — mount-SCOPED, unlike its two siblings.
          // A mount hook's `depsArr` is `[]` regardless of this filter, so the
          // only observable effect is the `mountHasFlaggableDep` predicate
          // below: once the body's reads are rewritten to `_<X>Ref.current`
          // (refs are exempt from react-hooks/exhaustive-deps), an emitted
          // `// eslint-disable-line` would become an UNUSED directive — and
          // `lint:fixtures` runs `--max-warnings 0` with ESLint v9's default
          // `reportUnusedDisableDirectives: 'warn'`, so that is a hard gate
          // failure. Omitting this disjunct fails the gate one way (unused
          // directive); applying it component-wide fails it the other (missing
          // dep on an $onUpdate hook). The gate is self-checking.
          (lh.phase === 'mount' && mountOnlyRewrittenNonModelProps.has(d.path[0]!)))
      ) {
        return false;
      }
      // Quick 260803-w7b seam 3 (D-07) — the helper flavour of the same
      // argument, and PER-HOOK rather than component-wide (seam 2's D-05
      // lesson). A mount hook's `depsArr` is `[]` regardless of this filter, so
      // the ONLY observable effect is the `mountHasFlaggableDep` predicate
      // below: once every call has become `_<H>Ref.current(...)` — and refs are
      // exempt from `react-hooks/exhaustive-deps` — an emitted
      // `// eslint-disable-line` would become an UNUSED directive, and
      // `lint:fixtures` runs `--max-warnings 0` with ESLint v9's default
      // `reportUnusedDisableDirectives: 'warn'`, i.e. a hard gate failure.
      // Omitting this disjunct fails the gate one way (unused directive);
      // over-broadening it fails the other (missing dep). The membership test
      // is deliberately the FULLY-indirected set: a helper that is also PASSED
      // in a value position (D-03) still has a live bare reference and keeps its
      // dep. The gate is self-checking.
      if (
        d.scope === 'closure' &&
        lh.phase === 'mount' &&
        fullyIndirectedHelpersByIdx.get(idx)?.has(d.identifier)
      ) {
        return false;
      }
      return true;
    });
    // Bug B fix (260519 linechart-watch-recreate) — a MOUNT-phase lifecycle
    // hook runs exactly ONCE by contract. The other five targets honour this
    // structurally: Vue `onMounted`, Svelte `onMount`, Solid `onMount`, Lit
    // `firstUpdated`, Angular `ngAfterViewInit` all run once regardless of
    // what reactive values their body reads. React's useEffect has no such
    // primitive — re-run is governed entirely by the dep array — so a mount
    // hook MUST emit `[]`. Any non-empty dep array makes the hook re-run on a
    // consumer render, which (for engine-wrapper components like LineChart)
    // destroys + recreates the engine instance every tick.
    //
    // `filteredSetupDeps` is correct for $onUpdate (update-phase re-runs on
    // dependency change) but wrong for $onMount: the closure deps it carries
    // (`Chart` import, `buildConfig` helper, the `instance` let) are setup
    // ingredients, not subscription sources. Reconciliation of post-mount
    // prop changes is owned by the sibling $watch hooks, never the mount
    // useEffect. So: mount → `[]`; update → keep the computed deps.
    const depsArr = lh.phase === 'mount' ? '[]' : renderDepArray(filteredSetupDeps, modelProps);
    if (lh.phase === 'mount') sawMountPhaseHook = true;
    // Quick 260829-cd4 — the closure DECLARATION no longer injects here (it
    // is component-scope, above). This flag now gates DISPOSAL only: the
    // bulk-dispose block still rides the first mount-phase hook's cleanup.
    const attachPortalsDisposalHere =
      portalsEmit.hasPortals && !portalsDisposalAttached && lh.phase === 'mount';
    if (attachPortalsDisposalHere) portalsDisposalAttached = true;

    // Build the useEffect callback body.
    // setup may be Identifier (helper fn ref) or arrow/fn (inline body).
    let setupInvocation: string;
    if (t.isIdentifier(setupCloned)) {
      setupInvocation = `${setupCloned.name}();`;
    } else if (t.isArrowFunctionExpression(setupCloned) || t.isFunctionExpression(setupCloned)) {
      // Inline the body: if BlockStatement, splice it in; if Expression, call it.
      const fnBody = setupCloned.body;
      if (t.isBlockStatement(fnBody)) {
        // Strip the surrounding block braces — the useEffect callback
        // already provides its own block. Generated as ONE block so
        // @babel/generator de-dups comments across statement boundaries.
        setupInvocation = genBlockInner(fnBody, '  ');
      } else {
        setupInvocation = genCode(fnBody) + ';';
      }
    } else {
      setupInvocation = genCode(setupCloned) + ';';
    }

    // Quick 260806-w00 seam 4 (D-01/D-02) — prepend the stable-wrapper
    // declaration(s) for every helper wrapped in THIS hook (D-02): both
    // `setupInvocation` and `cleanupInvocation` are inlined into the SAME
    // effect callback, so a `const` at the head of setup is in scope for the
    // returned cleanup, and `[]` deps mean it is constructed exactly once.
    // Sorted for snapshot determinism (D-08).
    const wrapperNamesForHook = wrappedByIdx.get(idx);
    if (wrapperNamesForHook && wrapperNamesForHook.size > 0) {
      const wrapperDeclLines = [...wrapperNamesForHook]
        .sort()
        .map(
          (name) =>
            `const _${name}Stable: typeof _${name}Ref.current = (...args) => _${name}Ref.current(...args);`,
        );
      setupInvocation = wrapperDeclLines.join('\n  ') + '\n  ' + setupInvocation;
    }

    let cleanupInvocation = '';
    // A returned top-level helper (`return cleanup3`) is statically a function
    // and keeps the identifier path below, which calls its CURRENT instance at
    // teardown (LC-01).
    const returnsHelper =
      paired?.cleanupCloned != null &&
      t.isIdentifier(paired.cleanupCloned) &&
      allHelperNames.has(paired.cleanupCloned.name);
    if (cleanupCloned && paired?.cleanupMaybeNonFunction && !returnsHelper) {
      // Task 2b E2 — `return off` / `return subscribe()`: evaluate the value
      // where the return was (as the other five targets do) and call it at
      // teardown only if it is a function. Wrapping it as `() => (x)()`
      // re-evaluated `x` at teardown (a returned call ran again) and called a
      // non-function.
      setupInvocation += `\n  const _rozieCleanup = ${genCode(cleanupCloned)};`;
      const guarded = `if (typeof _rozieCleanup === 'function') _rozieCleanup();`;
      cleanupInvocation = attachPortalsDisposalHere
        ? `\n  return () => {\n    ${portalsEmit.bulkDisposeBlock}\n    ${guarded}\n  };`
        : `\n  return () => {\n    ${guarded}\n  };`;
    } else if (cleanupCloned) {
      if (t.isIdentifier(cleanupCloned)) {
        // Quick 260806-w00 seam 4 (LC-01) — same treatment as the standalone
        // unmount builder above, for the PAIRED `$onMount(setup, H)` shape
        // (`H` as the cleanup identifier). `$onMount`'s OWN identifier form
        // (`setupInvocation`, below) is deliberately left untouched — D-11.
        cleanupInvocation = identifierFormCleanupHelpers.has(cleanupCloned.name)
          ? `\n  return () => _${cleanupCloned.name}Ref.current();`
          : `\n  return () => ${cleanupCloned.name}();`;
      } else if (
        t.isArrowFunctionExpression(cleanupCloned) ||
        t.isFunctionExpression(cleanupCloned)
      ) {
        const fnBody = cleanupCloned.body;
        if (t.isBlockStatement(fnBody)) {
          const innerStmts = genBlockInner(fnBody, '    ');
          const cleanupBody = attachPortalsDisposalHere
            ? portalsEmit.bulkDisposeBlock + '\n    ' + innerStmts
            : innerStmts;
          cleanupInvocation = `\n  return () => {\n    ${cleanupBody}\n  };`;
        } else {
          const cleanupBody = attachPortalsDisposalHere
            ? `{\n    ${portalsEmit.bulkDisposeBlock}\n    ${genCode(fnBody)};\n  }`
            : genCode(fnBody);
          cleanupInvocation = attachPortalsDisposalHere
            ? `\n  return () => ${cleanupBody};`
            : `\n  return () => ${cleanupBody};`;
        }
      } else {
        const inner = `(${genCode(cleanupCloned)})()`;
        if (attachPortalsDisposalHere) {
          cleanupInvocation = `\n  return () => {\n    ${portalsEmit.bulkDisposeBlock}\n    ${inner};\n  };`;
        } else {
          cleanupInvocation = `\n  return () => ${inner};`;
        }
      }
    } else if (attachPortalsDisposalHere) {
      // No user cleanup but portals need bulk-dispose — synthesize one.
      cleanupInvocation = `\n  return () => {\n    ${portalsEmit.bulkDisposeBlock}\n  };`;
    }

    // 260519 linechart-watch-recreate Round 4 — emit a TARGETED
    // `react-hooks/exhaustive-deps` disable on the dependency-array line of an
    // intentional mount-once useEffect. A mount hook emits `[]` by contract
    // (see the `depsArr` comment above); `exhaustive-deps` is a static lint
    // that cannot distinguish that intentional `[]` from a forgotten
    // dependency, so it flags every mount useEffect whose body reads a
    // closure helper / state var / prop. D-62 (relaxed for justified cases)
    // permits this rule-specific, idiomatic disable — it is exactly what a
    // careful React dev hand-writes for an intentional `[]`.
    //
    // PLACEMENT: `exhaustive-deps` reports on the dependency-array node, i.e.
    // the `}, [...]);` line. The directive is appended as a trailing
    // `eslint-disable-line` on that exact line so it suppresses the report.
    //
    // CONDITIONAL: eslint v9 flat config defaults `reportUnusedDisableDirectives`
    // to `warn`, so a directive on a non-violating effect (an empty-body mount
    // useEffect, or one that only reads stable refs) becomes an unused-directive
    // warning that re-fails the strict gate. `filteredSetupDeps` is non-empty
    // only when the body reads a flagged binding (closure / props / data /
    // computed — refs are already excluded per D-21b), so it is the exact
    // proxy for "this `[]` mount effect actually trips the rule".
    //
    // PREDICATE PRECISION: `filteredSetupDeps` non-empty is NOT a sufficient
    // proxy on its own. The IR's dep analysis classifies a bare global
    // (`console`, `window`, ...) read inside the hook body as a `closure`
    // SignalRef — but `exhaustive-deps` knows globals are stable and does NOT
    // flag them. A directive emitted for a body that reads ONLY globals would
    // become an unused-directive warning. So a setup dep counts as
    // lint-flaggable only when it is a genuine reactive binding:
    //   - props / data / computed / slots — always real reactive reads;
    //   - closure — real ONLY when the identifier is a top-level helper
    //     (`allHelperNames`); those get a `useCallback` wrap (section 6a) and
    //     thus an unstable identity the rule flags. A `closure` ref whose
    //     identifier is NOT a known helper is a mis-tagged global — skip it.
    let mountHasFlaggableDep = filteredSetupDeps.some((d) =>
      d.scope === 'closure' ? allHelperNames.has(d.identifier) : true,
    );

    // Quick 260803-w7b seam 3 — `filteredSetupDeps` is an IR-DERIVED MODEL of
    // what `exhaustive-deps` will flag, and it is imprecise in BOTH directions.
    // That imprecision is invisible while the model's dominant entries (the
    // closure helpers) are present; indirecting them exposes it:
    //
    //   UNDER-approximation — an `$emit`-lowered `props.on<Event>` read, a
    //     `props.slots` / `props.render<Slot>` read, or a generated setter
    //     never enters `setupDeps`, so once the helper deps are dropped the
    //     model says "nothing flaggable" while ESLint still reports a missing
    //     `props` dependency. Measured on captcha/Captcha, captcha/RecaptchaV3,
    //     codemirror/CodeMirror, rete/NodeType and sortable-list/SortableList:
    //     dropping the directive there turns 5 clean files into 5 ESLint ERRORS.
    //
    //   OVER-approximation — the model can carry an entry ESLint considers
    //     stable, so the directive is kept on an effect that no longer trips the
    //     rule at all, which `reportUnusedDisableDirectives` reports as a
    //     warning. Measured on listbox/Listbox and pdf/PdfViewer.
    //
    // Neither edge is new — both are pre-existing approximations of a heuristic
    // that happened to be exactly calibrated for the pre-seam emit.
    //
    // Quick 260806-w00 seam 4 (DIR-01) — seam 3 contained this (rather than
    // closing it) by re-deriving the predicate from the ACTUAL EMITTED BODY
    // ONLY for the hooks it indirected (`fullyIndirectedHelpersByIdx.get(idx)`
    // bound below), which kept that change surgical but left the imprecise
    // IR-derived model as the default for every OTHER mount hook — still
    // wrong in both directions, just not currently observable because
    // nothing else perturbed its inputs. This seam is exactly that
    // perturbation (the value-position wrapper pass, D-01..D-08), so the
    // bound is dropped: body-derivation is now the default for EVERY mount
    // hook, closing the todo. Corpus-wide acceptance (0-new ESLint messages,
    // or the D-10 fork) is measured and recorded in Task 3's SUMMARY.
    if (lh.phase === 'mount') {
      const emittedBody = `${setupInvocation}\n${cleanupInvocation}`
        // Comments are not code — a helper name mentioned in a `//` note (e.g.
        // combobox's "Routes through the SAME buildVirtualizer() …") must not
        // register as a reference.
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/^[ \t]*\/\/.*$/gm, ' ')
        // ...and neither is a quoted string literal: pdf's mount body contains
        // `? 'width' : 'page'`, and `page` is one of its `useState` names.
        // Template literals are deliberately NOT stripped — they can embed real
        // `${...}` references, and keeping them only ever KEEPS a directive,
        // which is the safe direction.
        .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
        .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
        // Ref reads are exempt from the rule, so strip them before testing —
        // otherwise `_<H>Ref.current` would match on the helper name it embeds.
        .replace(/_[A-Za-z0-9_$]+Ref\.current/g, '');
      const referencesBare = (name: string): boolean =>
        new RegExp(String.raw`(?<![\w$.])${name}(?![\w$])`).test(emittedBody);
      mountHasFlaggableDep =
        // any `props.<x>` read the model may have missed
        /(?<![\w$.])props\./.test(emittedBody) ||
        // any surviving helper reference the rule actually flags
        [...useCallbackHelperNames].some(referencesBare) ||
        // any reactive state / computed / model binding read bare
        [...mountReactiveStateNames].some(referencesBare) ||
        ir.computed.some((c) => referencesBare(c.name));
    }

    const mountNeedsDisable = lh.phase === 'mount' && mountHasFlaggableDep;
    if (mountNeedsDisable) {
      lifecycleEffectLines.push(
        `useEffect(() => {\n  ${setupInvocation}${cleanupInvocation}\n}, ${depsArr}); // eslint-disable-line react-hooks/exhaustive-deps`,
      );
    } else {
      lifecycleEffectLines.push(
        `useEffect(() => {\n  ${setupInvocation}${cleanupInvocation}\n}, ${depsArr});`,
      );
    }
  });

  // Quick 260829-cd4 — the unmount-safety line the closure relocation
  // exposes. Before this fix, the dispose-block only ever rode a mount-phase
  // `useEffect`'s cleanup, and (because the OLD closure declaration was
  // itself gated on that same hook existing) a component with NO mount-phase
  // hook simply had no portals machinery at all — a `$watch`-only or
  // top-level-helper-only consumer could never leak a portal entry because it
  // could never successfully call one either. Post-hoist, such a component
  // CAN call a portal (the closure is always in scope), so it must also
  // dispose one. When the component has portals and the lifecycle loop above
  // never attached disposal to a mount-phase hook (either because there is
  // no `ir.lifecycle` entry at all, or every entry is `phase === 'unmount'`),
  // synthesize a dedicated dispose-only effect with `[]` deps.
  if (portalsEmit.hasPortals && !sawMountPhaseHook) {
    collectors.react.add('useEffect');
    lifecycleEffectLines.push(
      `useEffect(() => {\n  return () => {\n    ${portalsEmit.bulkDisposeBlock}\n  };\n}, []);`,
    );
  }

  // Quick plan 260515-u2b — emit one useEffect per WatchHook.
  //
  // Bug B fix (260519 linechart-watch-recreate) — the dep array is the
  // WatchHook's GETTER deps only (see the per-watcher block below). The
  // previous implementation also walked the callback body via
  // computeHelperBodyDeps and unioned those deps to satisfy
  // `react-hooks/exhaustive-deps`; that pulled the unstable `buildConfig`
  // useCallback identity into the `type`-watcher array and re-fired the
  // engine recreation every data tick. The watcher-fires-on-getter contract
  // (shared by all six targets) is the correctness invariant, so the
  // callback-body walk is gone.
  ir.watchers.forEach((wh, idx) => {
    collectors.react.add('useEffect');
    const paired = watcherPairing.perWatcher[idx];
    // `callbackCloned` is the post-rewrite callback body (BlockStatement or
    // Expression). Inline its statements directly into the useEffect callback.
    const cbCloned = paired?.callbackCloned ?? wh.callback;
    let cbInvocation: string;
    if (t.isBlockStatement(cbCloned)) {
      cbInvocation = genBlockInner(cbCloned, '  ');
    } else {
      // Concise arrow body — emit as an expression statement.
      cbInvocation = `${genCode(cbCloned)};`;
    }

    // Bind the callback's first parameter (the new-value position) to the
    // getter expression so source like `$watch(() => $props.x, v => ... v)`
    // lowers to `useEffect(() => { const v = props.x; ... v }, [props.x])`.
    // useEffect callbacks don't receive args, so without this binding the
    // identifier `v` would resolve to nothing — body silently passes undefined.
    //
    // Bug #14 fix (260519 react-watch-onunmount-emit) — SKIP the rebind when
    // the rendered getter expression is textually IDENTICAL to the param name.
    // `$watch(() => $data.open, (open) => …)` rewrites the getter `$data.open`
    // to the bare React-side identifier `open` (the `useState`/`useMemo`
    // binding); the param is also named `open`. Emitting `const open = open;`
    // is a self-referential declaration — the RHS `open` resolves to the
    // not-yet-initialised `const open` (TDZ), throwing
    // `ReferenceError: Cannot access 'open' before initialization` at render.
    // When the getter already IS the param identifier the rebind is a pure
    // no-op: the callback body's reads of `open` resolve straight to the outer
    // hook binding, which holds exactly the watched value. So we drop it.
    const cbParams = paired?.callbackParams ?? [];
    const firstParam = cbParams[0];
    const renderedGetter = renderGetterExpression(paired?.getterCloned ?? wh.getter);
    const paramBinding =
      firstParam && t.isIdentifier(firstParam) && renderedGetter !== firstParam.name
        ? `const ${firstParam.name} = ${renderedGetter};\n  `
        : '';

    // Bug B fix (260519 linechart-watch-recreate) — the watcher useEffect's
    // dep array is the GETTER's deps ONLY. A $watch re-runs when its WATCHED
    // expression changes; this is the contract on every other target —
    // Vue `watch(getter, cb)`, Svelte/Solid untrack-wrapped callbacks, Lit
    // `changedProperties`-gated `updated()`. The callback BODY's reads are
    // NOT subscription sources: they're consequences of the watcher firing.
    //
    // The previous code unioned `computeHelperBodyDeps(callback)` into the
    // dep array to satisfy `react-hooks/exhaustive-deps`. But that pulled
    // unstable identities into the array — LineChart's `type` watcher
    // callback calls `buildConfig()`, a `useCallback` keyed on
    // `[props.data, props.options, props.type]`, so its identity changes
    // every data tick. Listing it made the `type` watcher re-fire (and
    // recreate the Chart.js instance) on every data change. The exhaustive-
    // deps rule is advisory tooling; the watcher-fires-on-getter contract is
    // the correctness invariant — and it matches the five sibling targets.
    //
    // Quick 260802-v1v seam 2 — `renderDepArray`'s `props` case path-narrows
    // a member-chain getter (`props.xs.length`) to the root identifier
    // (`props.xs`) — an IDENTITY dep, not the actual watched VALUE. The
    // rendered getter text (`renderedGetter`, computed above for the param
    // rebind) is the derived value itself; when it is a proven-safe stable
    // member chain (`isStableMemberChainGetter`, gated on the RAW un-rewritten
    // getter body so a call ANYWHERE in the chain is excluded), dep the
    // effect on THAT instead of the narrowed root. Do NOT widen
    // `renderDepArray` / `renderSignalRef` here — they are shared with
    // `$computed` (:2548-ish) and `$onMount` (:2720-ish); a global change
    // would move dep arrays across the entire repo for reasons unrelated to
    // this seam (S3).
    const rawGetterNode = paired?.getterCloned ?? wh.getter;
    // Quick 261205-m0z (D-04) — a getter that reads an `$inject` binder (or its alias)
    // DIRECTLY, in a non-member-chain shape (`() => ctx && ctx.id`), has no `getterDeps`
    // entry for it: the IR dep graph only knows props / data / computed / helpers. The
    // injected binding's identity changes when the provider re-provides, so add it as a
    // `closure` dep (helper-call getters already carry the helper, whose own deps now
    // include the injected binding — nothing extra is added for them).
    const injectGetterDeps: SignalRef[] = getInjectTracking(ir)
      ? computeHelperBodyDeps(rawGetterNode, ir, allHelperNames, '').filter(
          (d) => d.scope === 'closure' && getInjectTracking(ir)!.injectNames.has(d.identifier),
        )
      : [];
    const isStableChainGetter = isStableMemberChainGetter(rawGetterNode);
    const depsArr = isStableChainGetter
      ? `[${renderedGetter}]`
      : renderDepArray([...wh.getterDeps, ...injectGetterDeps], modelProps);
    // Quick 261205-m0z (D-04) — an `$inject` binding changes identity on EVERY provider
    // render (the provider re-evaluates its value literal), so a watcher whose getter
    // reaches one — directly or through helpers — has an effect that re-runs on every
    // provider render. The last-seen guard below would then compare IDENTITIES (the
    // helper / binding) and fire the callback each time with an unchanged value. For
    // such a watcher the guard compares the WATCHED VALUE instead (the getter's result),
    // matching Vue's `watch(getter, cb)`. The effect's dependency array is unchanged; only
    // what the guard snapshots differs. Gated on actually reaching an injected binding, so
    // every other call-shaped getter keeps its identity guard (the linechart-watch-recreate
    // contract above).
    const injectTrackingForWatch = getInjectTracking(ir);
    const watchReachesInject = (): boolean => {
      if (!injectTrackingForWatch) return false;
      const seen = new Set<string>();
      const stack: SignalRef[] = [...computeHelperBodyDeps(rawGetterNode, ir, allHelperNames, '')];
      while (stack.length > 0) {
        const d = stack.pop()!;
        if (d.scope !== 'closure') continue;
        if (injectTrackingForWatch.injectNames.has(d.identifier)) return true;
        if (seen.has(d.identifier)) continue;
        seen.add(d.identifier);
        const helperBody = helperBodyByName.get(d.identifier);
        if (helperBody) {
          stack.push(...computeHelperBodyDeps(helperBody, ir, allHelperNames, d.identifier));
        }
      }
      return false;
    };
    const guardSnapshot =
      !wh.immediate && !isStableChainGetter && watchReachesInject() ? `[${renderedGetter}]` : depsArr;

    // IN-01 (Quick 260803-ibt, no behavior change — documentation only) —
    // `[${renderedGetter}]` (e.g. `[props.a.b]`) EXECUTES the getter's member
    // chain at render time, INCLUDING the first render — where the prior
    // identity dep (`[props.a]`) never dereferenced `.b`. A `$watch(() =>
    // $props.a.b, …)` whose intermediate (`a`) is `undefined` at mount
    // previously mounted fine on React (the lazy first run returned before
    // the param rebind); it now throws during the first render. This is
    // DELIBERATE crash-parity with Vue/Solid/Svelte, which all evaluate the
    // getter eagerly — kept as-is, not reverted — but it is a real,
    // documented-late behavior change for existing React consumers whose
    // getter chain can be undefined at mount. See `docs/features/` (the
    // watcher page) for the consumer-facing note and the
    // `$watch(() => $props.a?.b, …)` optional-chaining workaround. No
    // nullability gate (reusing the seam-3 `isNullablePropRead` machinery)
    // was added here — that is a minor-release design question, not a
    // patch-wave fix.
    //
    // 260519 linechart-watch-recreate Round 4 — emit a TARGETED
    // `react-hooks/exhaustive-deps` disable on the watcher useEffect's
    // dependency-array line WHEN (and only when) the callback body reads a
    // binding beyond the getter's deps. The watcher's dep array is the
    // getter's deps ONLY (the watcher-fires-on-getter contract above); the
    // callback body's reads are consequences of the watcher firing, not
    // subscription sources. `exhaustive-deps` cannot know that, so it flags
    // any callback-body read missing from `depsArr`.
    //
    // CONDITIONAL: `computeHelperBodyDeps` (the pre-Bug-B helper that the dep
    // array used to union in) computes exactly the set of bindings the
    // callback body reads. If every one of those is already covered by
    // `wh.getterDeps`, the effect does not trip the rule and a directive
    // would become an unused-directive warning — so emit it only for the
    // genuine over-read case. Refs / stable identifiers are excluded by
    // `computeHelperBodyDeps` itself (D-21b), so a callback that only touches
    // refs correctly gets no directive.
    const getterDepKeys = new Set(
      wh.getterDeps.map((d) =>
        d.scope === 'closure' ? `closure::${d.identifier}` : `${d.scope}::${d.path.join('.')}`,
      ),
    );
    const callbackBodyDeps = computeHelperBodyDeps(cbCloned, ir, allHelperNames, '');
    const watcherNeedsDisable = callbackBodyDeps.some((d) => {
      const key =
        d.scope === 'closure' ? `closure::${d.identifier}` : `${d.scope}::${d.path.join('.')}`;
      return !getterDepKeys.has(key);
    });
    // 260602-9lw — `$watch` is now LAZY by default on all six targets (REVERSES
    // the 260519 immediate-by-default contract). `useEffect` fires on mount, so
    // for the default (`!wh.immediate`) the effect body must bail out on the first
    // run — the callback then fires only on subsequent re-runs (driven by `depsArr`
    // reference-`!==` changes). `{ immediate: true }` keeps today's eager shape.
    //
    // Quick 261205-m0z (D-03) — the guard is keyed on the LAST-SEEN DEPS, not a
    // first-run boolean. A boolean ref is spent by the first effect pass, so React
    // StrictMode's dev double-invoke (mount → cleanup → mount, SAME refs, SAME deps)
    // found it spent on the replayed pass and fired the callback at mount with the
    // initial values — resetting, for example, a `bounds`-fitted map camera. Instead a
    // hoisted `useRef(null)` holds the previous deps values: the body snapshots the
    // current deps (the SAME expressions as `depsArr`), swaps them into the ref, and
    // returns early when there was no previous snapshot (first run) or every element
    // is `Object.is`-equal to it (a replay with identical deps). A genuine change
    // differs in at least one element, so the callback still fires exactly then.
    //
    // The ref is read ONLY inside the body — it MUST NOT enter `depsArr`
    // (exhaustive-deps exempts refs) — and the guard is prepended AFTER
    // `callbackBodyDeps` / `watcherNeedsDisable` were computed from `cbCloned`, so the
    // directive logic is unaffected. It runs BEFORE the param rebind so a getter whose
    // chain throws on an undefined intermediate behaves as before (the `depsArr`
    // already evaluates it at render time — see IN-01 above).
    let effectBody = `${paramBinding}${cbInvocation}`;
    if (!wh.immediate) {
      collectors.react.add('useRef');
      const seenRefName = `_watch${idx}Seen`;
      const curName = `_watch${idx}Cur`;
      const prevName = `_watch${idx}Prev`;
      hookLines.push(`const ${seenRefName} = useRef<unknown[] | null>(null);`);
      effectBody =
        `const ${curName} = ${guardSnapshot};\n` +
        `  const ${prevName} = ${seenRefName}.current;\n` +
        `  ${seenRefName}.current = ${curName};\n` +
        `  if (${prevName} === null || ${curName}.every((_v, _i) => Object.is(_v, ${prevName}[_i]))) return;\n` +
        `  ${effectBody}`;
    }
    if (watcherNeedsDisable) {
      lifecycleEffectLines.push(
        `useEffect(() => {\n  ${effectBody}\n}, ${depsArr}); // eslint-disable-line react-hooks/exhaustive-deps`,
      );
    } else {
      lifecycleEffectLines.push(`useEffect(() => {\n  ${effectBody}\n}, ${depsArr});`);
    }
  });

  const hookSection = hookLines.join('\n');
  const lifecycleEffectsSection = lifecycleEffectLines.join('\n');

  // 6. Build userArrowsSection — top-level user-authored arrows / helpers /
  //    console.log preserved verbatim. Skip:
  //    - VariableDeclarations whose ALL declarators are $computed initializers
  //      (consumed by useMemo above)
  //    - Lifecycle ExpressionStatements (consumed via lifecyclePairing)
  //
  // Plan 04-04 (Wave 0 spike Variant A) — helpers whose IDENTIFIER is referenced
  // as a `closure` SignalRef from any Listener.deps or LifecycleHook.setupDeps
  // ESCAPE INTO useEffect. To satisfy `react-hooks/exhaustive-deps` without
  // emitting any `eslint-disable` comments (D-62 floor), wrap such helpers in
  // useCallback(fn, [...bodyDeps]). The wrap gives the helper stable identity
  // across renders (modulo its real reactive deps), eliminating the
  // "function identity changes every render" lint warning that would otherwise
  // appear on the listener/lifecycle useEffect deps[] containing the helper.
  //
  // Helpers whose names DON'T appear in any escaping-deps set are emitted as
  // plain function-decls (hoisted, no useCallback overhead).

  // 6a. `escapingHelperNames` (quick 260829-j18 Task 2 — `computeEscapingNames`)
  // is already bound above, immediately after the `allHelperNames` pre-scan,
  // so the `useCallbackHelperNames` eligibility filter and this section's
  // wrap-pass loop read the identical set — the wrap decision and the seam-3
  // staleness classification can never silently diverge.

  // 6a'. Phase 35 follow-up (feedback_react_const_mutinstance_not_stabilized) —
  // collect top-level fresh-instance const/let binders that are member-mutated
  // (cross-render scratch state, e.g. CodeMirrorDemo's `const gutterSeen = new
  // Set()` dedupe guard). These must persist per-instance like the setup-once
  // targets; without stabilization React re-creates them every render and the
  // guard resets → render side-effects re-fire → infinite re-render → VR hang.
  const mutatedInstanceNames = collectMutatedInstanceBinders(cloned);

  // 6a''. Quick 260828-uyn — pre-scan for the THIRD `useMemo(…, [])`
  // stabilization class: pure top-level object/array literal consts. See
  // `collectPureLiteralBinders`'s own doc comment for the two-gate contract.
  // `importedNames` derives from `userImportNodes` (partitioned OUT of
  // `cloned.program.body` in step 1b, above); `hoistedRefNames` derives from
  // `hoistResult.hoisted` (module-lets already lowered to `useRef` in step 2).
  const importedNames = new Set<string>();
  for (const imp of userImportNodes) {
    for (const spec of imp.specifiers) {
      importedNames.add(spec.local.name);
    }
  }
  const hoistedRefNames = new Set(hoistResult.hoisted.map((h) => h.name));
  const pureLiteralNames = collectPureLiteralBinders(
    cloned,
    ir,
    allHelperNames,
    hoistedRefNames,
    importedNames,
    lifecyclePairing.consumedIndices,
    watcherPairing.consumedIndices,
  );

  // 6b. Helper-name pre-scan (`allHelperNames` / `helperLocByName`) is built
  // earlier — hoisted above the lifecycle + watcher loops in Round 4 of
  // 260519 linechart-watch-recreate so the watcher loop's callback-body walk
  // can consult it. See the pre-scan block before `lifecycleEffectLines`.

  // Phase 07.7 → Phase 46 ITEM-5 (D-02): the former ROZ524 `setX` collision.
  //
  // React auto-generates `set<Cap>` setters for every state / model-prop via the
  // `useState` / `useControllableState` destructure. A user helper authored with
  // the SAME name (e.g. `const setView = (v) => { $model.view = v }` when `view`
  // is a model prop) previously produced a HARD ERROR (ROZ524) the author had to
  // rename by hand.
  //
  // As of Phase 46 ITEM-5 the unified deconfliction pass (the `{ kind: 'binding' }`
  // setter group in rewrite/rewriteScript.ts) AUTO-RENAMES the user helper to
  // `setView$local` on the freshly-cloned Program BEFORE this point. The
  // renameable side is the USER HELPER — `setX` IS the generated setter contract.
  //
  // ROZ524 is KEPT here as a defense-in-depth assertion: post-rename, NO entry of
  // `allHelperNames` should still equal a generated setter name. If one does, the
  // deconfliction pass failed to fire (a bug in the pass, not the author's
  // source), and surfacing the error is preferable to emitting a double-binding /
  // infinite-recursion. In normal operation this loop never fires.
  const autoSetters = new Set<string>();
  for (const p of ir.props) {
    if (p.isModel) autoSetters.add('set' + capitalize(p.name));
  }
  for (const s of ir.state) {
    autoSetters.add('set' + capitalize(s.name));
  }
  for (const name of allHelperNames) {
    if (autoSetters.has(name)) {
      const loc = helperLocByName.get(name);
      diagnostics.push({
        code: RozieErrorCode.TARGET_REACT_SETTER_NAME_COLLISION,
        severity: 'error',
        message:
          `INTERNAL: user-defined function '${name}' still collides with the React auto-generated setter after the Phase 46 deconfliction pass. ` +
          `This indicates the unified deconfliction pass (rewrite/rewriteScript.ts setter group) failed to rename the user helper to '${name}$local'. ` +
          `Expected the pass to auto-rename '${name}' → '${name}$local' on the cloned Program. ` +
          `If you are seeing this, please file a Rozie compiler bug.`,
        loc: loc ? { start: loc.start, end: loc.end } : { start: 0, end: 0 },
      });
    }
  }

  // ITEM-1 (Phase 46) — pre-scan all escaping-helper statements to find which
  // `_rozieProp_*` prop-names are destructured by 2+ helpers. Those names get
  // ONE combined `const { … } = props;` hoisted above the user-arrows section;
  // each helper then omits its per-helper prefix for them (avoids the duplicate
  // `const` that produced TS2451). Gated on ACTUAL duplication: a name used by
  // a single helper stays on the per-helper path (byte-identical to pre-fix).
  const propDestructureCounts = new Map<string, number>();
  for (let i = 0; i < cloned.program.body.length; i++) {
    if (lifecyclePairing.consumedIndices.has(i)) continue;
    if (watcherPairing.consumedIndices.has(i)) continue;
    const stmt = cloned.program.body[i]!;
    const names = escapingHelperDestructureNames(stmt, escapingHelperNames);
    for (const n of names) {
      propDestructureCounts.set(n, (propDestructureCounts.get(n) ?? 0) + 1);
    }
  }
  const hoistedPropNames = new Set<string>(
    [...propDestructureCounts.entries()].filter(([, count]) => count >= 2).map(([n]) => n),
  );

  const userArrowsLines: string[] = [];
  // ITEM-1 — when there are shared prop-destructures, hoist the single combined
  // `const { onOpenChange: _rozieProp_onOpenChange, … } = props;` line FIRST so
  // every wrapped helper's body can read the bare `_rozieProp_*` local from the
  // enclosing scope. Deterministic ordering (sorted) matches the per-helper
  // `[...renameMap.keys()].sort()` discipline.
  if (hoistedPropNames.size > 0) {
    const sorted = [...hoistedPropNames].sort();
    const pairs = sorted.map((n) => `${n}: _rozieProp_${n}`);
    userArrowsLines.push(`const { ${pairs.join(', ')} } = props;`);
  }
  // Collect statements that are emitted as-is (not wrapped by
  // tryWrapEscapingHelperUseCallback) so we can generate a unified source map
  // from them. Wrapped statements produce string output (not AST) and have no
  // reliable source location after the useCallback transformation, so they are
  // excluded from the map (acceptable partial fix per brief).
  const mappableStmts: t.Statement[] = [];

  // Quick 260829-j18 — the block-wide printed-comment ledger. See
  // `takeUnprintedComments`: this loop mixes hand-built STRING output (four
  // `tryWrap*` passes) with per-statement `genCode` fallthroughs, each of the
  // latter carrying its OWN @babel/generator dedup set. Nothing but a ledger
  // spanning the whole loop can make a comment shared between two neighbours
  // print exactly once, whichever pass claims either side.
  const printedComments = new WeakSet<t.Comment>();

  /**
   * Emit one wrapped (string-rendered) statement, framed by whichever of its
   * own comments the ledger has not already spent. Every `tryWrap*` pass
   * routes through here, so none of them renders comments itself.
   */
  const pushWrapped = (main: string, stmt: t.Statement): void => {
    const leading = renderStatementComments(
      takeUnprintedComments(stmt.leadingComments, printedComments),
    );
    const trailing = renderStatementComments(
      takeUnprintedComments(stmt.trailingComments, printedComments),
    );
    if (leading === null && trailing === null) {
      userArrowsLines.push(main);
      return;
    }
    userArrowsLines.push(
      [leading, main, trailing].filter((part): part is string => part !== null).join('\n'),
    );
  };

  for (let i = 0; i < cloned.program.body.length; i++) {
    if (lifecyclePairing.consumedIndices.has(i)) continue;
    // Quick plan 260515-u2b — $watch lines were emitted as useEffects.
    if (watcherPairing.consumedIndices.has(i)) continue;
    // Quick 260622-siv — APPLY (b): drop the redundant render-body `setX` seed
    // that was folded into a lazy `useState(() => …)` initializer (section 5c).
    if (seedConsumedIndices.has(i)) continue;
    const stmt = cloned.program.body[i]!;
    if (t.isVariableDeclaration(stmt)) {
      // ROZ-cast-blindness fix — `d.init` unwraps through any TS wrapper
      // (`as T` / `!` / `satisfies T` / `<T>`) before the CallExpression
      // check, so `const label = $computed(() => ...) as string` is stripped
      // too (its useMemo re-emit already carries the cast — see 5e above).
      const allComputed =
        stmt.declarations.length > 0 &&
        stmt.declarations.every((d) => {
          if (!d.init) return false;
          const call = unwrapTsCast(d.init);
          return (
            t.isCallExpression(call) &&
            t.isIdentifier(call.callee) &&
            call.callee.name === '$computed'
          );
        });
      if (allComputed) continue;

      // Phase 36 — `const x = $inject('k', f?)` binders are COMPILE-TIME
      // directives consumed via ir.injects and re-emitted by emitContext as
      // `const x = useContext(rozieContext('k'))[ ?? f]`. Strip them from the
      // residual body so the bare `$inject` identifier never leaks as an
      // undefined runtime ref.
      // ROZ132 cast-blindness fix — `d.init` unwraps through any TS wrapper
      // (`as T` / `!` / `satisfies T` / `<T>`) before the CallExpression check,
      // so `const theme = $inject('theme') as ThemeContext` is stripped too.
      const allInject =
        stmt.declarations.length > 0 &&
        stmt.declarations.every((d) => {
          if (!d.init) return false;
          const call = unwrapTsCast(d.init);
          return (
            t.isCallExpression(call) &&
            t.isIdentifier(call.callee) &&
            call.callee.name === '$inject'
          );
        });
      if (allInject) continue;
    }
    // ROZ-cast-blindness fix — unwrap `stmt.expression` through any TS wrapper
    // before the CallExpression check, so a nonsensical-but-authored
    // `$onMount(...) as void` / `($provide(...) as void)` / etc. is still
    // recognized as the sigil call and stripped (the cast carries no runtime
    // meaning for these statement-form sigils — it simply vanishes).
    if (t.isExpressionStatement(stmt) && t.isCallExpression(unwrapTsCast(stmt.expression))) {
      const call = unwrapTsCast(stmt.expression) as t.CallExpression;
      const callee = call.callee;
      if (
        t.isIdentifier(callee) &&
        (callee.name === '$onMount' ||
          callee.name === '$onUnmount' ||
          callee.name === '$onUpdate' ||
          // Quick plan 260515-u2b — defensive: should already be consumed by
          // watcherPairing, but skip here as a safety net.
          callee.name === '$watch')
      ) {
        // Safety net — should already have been consumed by lifecyclePairing.
        continue;
      }
      // Phase 21 ($expose) — the top-level `$expose({...})` call is a compiler
      // directive, not runtime code: its contract is lowered into `ir.expose`
      // and re-emitted as the React `useImperativeHandle` handle. Strip the raw
      // call from the body so it never reaches the output (a bare `$expose(...)`
      // would be an undefined-identifier ReferenceError at runtime).
      if (t.isIdentifier(callee) && callee.name === '$expose') {
        continue;
      }
      // Phase 36 — `$provide('k', v)` is a COMPILE-TIME directive consumed via
      // ir.provides and re-emitted by emitContext as the `<C.Provider value={…}>`
      // JSX wrap (spliced by shell.ts). Strip the raw call so the bare
      // `$provide` ref never leaks as an undefined-identifier ReferenceError.
      if (t.isIdentifier(callee) && callee.name === '$provide') {
        continue;
      }
    }

    // Phase 35 follow-up — member-mutated fresh-instance binder → useMemo(()=>init,[]).
    // Runs FIRST so a binder that is BOTH escaping and mutated gets the stable
    // `[]` identity (cross-render mutable state must never be re-created),
    // rather than the reactive-deps `[...]` from tryWrapEscapingConstUseMemo.
    const mutMemoWrapped = tryWrapMutatedInstanceUseMemo(stmt, mutatedInstanceNames, collectors);
    if (mutMemoWrapped) {
      pushWrapped(mutMemoWrapped, stmt);
      // String output (like the other wraps) — excluded from mappableStmts.
      continue;
    }

    // Try the useCallback escape-wrap first; falls back to function-decl
    // hoist if the helper isn't escaping.
    const wrapped = tryWrapEscapingHelperUseCallback(
      stmt,
      escapingHelperNames,
      ir,
      allHelperNames,
      collectors,
      hoistedPropNames,
      { refs: cycleForwardRefs, deps: cycleForwardDeps, targets: cycleForwardTargets, declared: declaredForwardRefs },
    );
    if (wrapped) {
      pushWrapped(wrapped, stmt);
      // Wrapped statements are emitted as strings via genCode on the callback
      // body; their source locations are unreliable post-transformation.
      // Exclude from mappableStmts.
      continue;
    }

    // Plan 07.7 follow-up — non-function const escapees → useMemo wrap.
    // Handles patterns like `const PLUGINS = [dayGridPlugin, ...]` referenced
    // from `$onMount` body: without stable identity, every consumer render
    // produces a fresh array → mount-phase useEffect dep change → engine
    // destroy + recreate cycle → portal trees unmounted before commit.
    const memoWrapped = tryWrapEscapingConstUseMemo(
      stmt,
      escapingHelperNames,
      ir,
      allHelperNames,
      collectors,
    );
    if (memoWrapped) {
      pushWrapped(memoWrapped, stmt);
      // Same source-map exclusion rationale as the useCallback wrap above.
      continue;
    }

    // Quick 260828-uyn — pure object/array literal → useMemo(() => init, []).
    // Runs AFTER the escaping-const wrap above so a const that both escapes
    // AND is pure keeps the escaping branch's dep array (byte-identical to
    // `[]` for a zero-dep literal anyway, but the escaping branch's semantics
    // — "keyed on real reactive deps" — take precedence when both could
    // apply). See `tryWrapPureLiteralUseMemo` / `collectPureLiteralBinders`.
    const pureLiteralWrapped = tryWrapPureLiteralUseMemo(stmt, pureLiteralNames, collectors);
    if (pureLiteralWrapped) {
      pushWrapped(pureLiteralWrapped, stmt);
      // Same source-map exclusion rationale as the useCallback wrap above.
      continue;
    }

    // Plan 04-04 fix: hoist `const X = (...) => body` to `function X(...) { body }`.
    // Function declarations hoist; const arrows DO NOT. Lifecycle useEffects in
    // hookSection (top of body) include these helpers in their dep arrays, and
    // const-arrow + dep-array literal evaluation order = TDZ ReferenceError at
    // render time. Function-decl hoist eliminates the TDZ. (Per Plan 04-03
    // deferred limitation #1; see RESEARCH Pitfall 3/8.)
    const hoisted = tryHoistArrowToFunction(stmt);
    const emitted = hoisted ?? stmt;
    // Quick 260829-j18 — @babel/generator prints this statement's leading AND
    // trailing comments, and every `genCode` call carries its own dedup set,
    // so a comment already spent by the PREVIOUS statement (as its trailing)
    // would print a second time here. Run it through the block ledger first.
    userArrowsLines.push(genCode(withCommentLedger(emitted, printedComments)));
    // Only collect the ORIGINAL stmt for source-map purposes — hoisted nodes are
    // synthetic (no .loc) and would produce empty mappings. The original stmt
    // retains the .rozie source location from @babel/parser.
    mappableStmts.push(stmt);
  }
  const userArrowsSection = userArrowsLines.join('\n');

  // Generate a source map from mappable user statements. We generate ONE map
  // from the combined program so generated-line numbers are relative to the
  // start of userArrowsSection (line 0 = first user statement). buildShell
  // shifts this by userCodeLineOffset so it aligns with tsx output lines.
  let scriptMap: EncodedSourceMap | null = null;
  const sourceFileName = collectors.filename;
  if (mappableStmts.length > 0 && sourceFileName !== undefined) {
    const genResult = generate(t.file(t.program(mappableStmts)), {
      ...GEN_OPTS_MAP,
      sourceFileName,
    });
    if (genResult.map) {
      scriptMap = genResult.map as EncodedSourceMap;
    }
  }

  // Count the actual OUTPUT lines of hookSection, not the number of entries.
  // React hookSection entries can span multiple lines (e.g., useControllableState
  // block with 4 sub-lines, propsDefaultsBlock with 5 sub-lines). The shell
  // needs the actual line count to compute userCodeLineOffset correctly.
  const hookSectionLines = hookSection.length > 0 ? hookSection.split('\n').length : 0;

  return {
    hasPortals: portalsEmit.hasPortals,
    portalPrelude: portalsEmit.modulePrelude,
    portalHostJsx: portalsEmit.hostJsx,
    hookSection,
    userArrowsSection,
    userImports,
    hoistedTypeDecls,
    lifecycleEffectsSection,
    hasPropsDefaults: defaultedNonModelProps.length > 0,
    hookSectionLines,
    scriptMap,
    providerOpen: contextEmit.providerOpen,
    providerClose: contextEmit.providerClose,
    diagnostics,
  };
}
