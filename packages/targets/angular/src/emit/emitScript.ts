/**
 * emitScript — Phase 5 Plan 05-04a Task 1.
 *
 * Produces the body of an Angular 17+ standalone-component CLASS declaration.
 * Output order (per RESEARCH Pattern 6 + Pitfall 8):
 *
 *   1. Field declarations (signal-style API):
 *      - input/model props        (`name = input<T>(default)` or `model<T>(default)`)
 *      - state signals            (`name = signal<T>(initializer)`)
 *      - viewChild refs           (`name = viewChild<ElementRef>('name')`)
 *      - output emits             (`name = output<T>()`)
 *      - @ContentChild slot tpls  (Plan 05-04a Task 2 — emitSlotDecl)
 *      - private __rozieDestroyRef = inject(DestroyRef);  // hoisted when a
 *        paired-cleanup $onMount lands in ngAfterViewInit (inject() is invalid
 *        outside injection context, so cleanups dereference this field).
 *   2. constructor() {
 *        const renderer = inject(Renderer2);   // Listeners use this
 *        ...user residual <script> body (DX-03 floor)
 *        ...$onUnmount standalone hooks (inject(DestroyRef).onDestroy(...))
 *        ...$onUpdate hooks (effect(() => ...))
 *        ...listener effect blocks (Plan 05-04a Task 3)
 *      }
 *   3. ngAfterContentInit() {                  // Quick task 260818-okc — MIXED
 *        ...the retimed empty-fill-map diagnostics guard (only for a producer
 *        with at least one @ContentChild-eligible slot AND at least one
 *        record-only slot; see refineSlotTypes.ts's eligibleSlotFieldNames)
 *      }
 *   4. ngAfterViewInit() {                     // mount-phase lifecycle lands here
 *        ...$onMount setup bodies (viewChild() signals are populated post-init)
 *        ...this.__rozieDestroyRef.onDestroy(<cleanup>) for paired mount+cleanup
 *      }
 *   5. computed properties (`name = computed(() => ...)`)
 *   6. method/arrow declarations from user's <script> body — emitted at class
 *      level (NOT in constructor) so they're invokable as `this.name(...)`.
 *
 * ZONE BOUNDARY (quick 261207-aqa, owner decision "Universal"): engine work runs
 * OUTSIDE the Angular zone so an engine frame adds zero change-detection ticks, and
 * everything that crosses back to consumer code re-enters it.
 *   - each author `$onMount` hook (setup + its paired onDestroy registration) sits in
 *     `this.__rozieNgZone.runOutsideAngular(() => { ... })`; `$watch` callbacks do too;
 *   - script/listener `$emit`, model-prop writes (the `<name>Change` output and the CVA
 *     callback) and portal view creation re-enter via `this.__rozieNgZone.run(...)`;
 *   - `private __rozieNgZone = inject(NgZone);` is the FIRST class field, emitted only when
 *     the final class text references it (emitAngular gates it); `NgZone` comes from the
 *     component's own `@angular/core`, so a zoneless app (NoopNgZone) is a pass-through;
 *   - unchanged: `<listeners>` registration, `$onUnmount`, `$onUpdate`, `afterRenderEffect`,
 *     `$expose` methods, computed/effect tracking, template `$emit`. Consumer callbacks
 *     passed through props / an `options` passthrough run wherever the engine invokes them.
 * See rewrite/zoneWrap.ts.
 *
 * Pitfall 8 mitigation: `inject(Renderer2)` / `inject(DestroyRef)` calls live
 * exclusively in constructor body or as field initializers — NEVER inside
 * method/arrow bodies.
 *
 * Per RESEARCH OQ A8/A9 RESOLVED: debounce/throttle/outsideClick stay
 * inlined as IIFE / Renderer2.listen — that half of the decision is
 * unchanged. `rozieDisplay`/`rozieAttr`/`rozieToken`/`RozieSlot` DO import
 * from `@rozie/runtime-angular` (Quick task 260819-qo8 reversed the other
 * half of the decision once Phase 80 created the package).
 *
 * Per CONTEXT D-08 collected-not-thrown: never throws on user input.
 *
 * @experimental — shape may change before v1.0
 */

import type { EncodedSourceMap } from '@ampproject/remapping';
import type { GeneratorOptions } from '@babel/generator';
import _generate from '@babel/generator';
import * as t from '@babel/types';
import type {
  ComputedDecl,
  Diagnostic,
  IRComponent,
  PropDecl,
  PropTypeAnnotation,
  RefDecl,
  StateDecl,
} from '@rozie/core';
import {
  blockBodiedLifecycleCallback,
  buildPropJsdoc,
  classifyCleanupReturn,
  exposeSignatureAnnotation,
  renderPropStaticType,
  renderTypesBlock,
  RozieErrorCode,
  exposedVerbSurface,
} from '@rozie/core';
import { computeTsCastWrapText, unwrapTsCast } from '../../../../core/src/ast/unwrapTsCast.js';
import {
  deconflictReservedImportBindings,
  reservedClassMembers,
} from '../../../../core/src/rewrite/deconflict.js';
import { cloneScriptProgram } from '../rewrite/cloneProgram.js';
import {
  type AngularImportCollector,
  collectAngularImports,
} from '../rewrite/collectAngularImports.js';
import { collectComponentRefTypes } from '../rewrite/componentRefs.js';
import { partitionUserImports } from '../rewrite/partitionUserImports.js';
import { rewriteAngularAssetImports } from '../rewrite/rewriteAssetUrl.js';
import {
  hoistDoubleReadAccessors,
  hoistPolymorphicModelGuards,
  normalizeModelAccessor,
  rewriteRozieIdentifiers,
} from '../rewrite/rewriteScript.js';
import { rewriteTemplateExpression } from '../rewrite/rewriteTemplateExpression.js';
import { angularOutputDecls, collectEmitsWithPayload, collectTemplateEmitsWithPayload } from './angularOutputs.js';
import { emitContext } from './emitContext.js';
// Phase 71 Plan 09 (r-keynav, Angular — highest blast radius), extended
// Phase 77 Plan 05 (multi-root) — inline controller class-body wiring (see
// emitKeynav.ts's module doc comment).
import { buildKeynavClassEmission, type KeynavEmitPlan } from './emitKeynav.js';
import { emitPortals } from './emitPortals.js';
import {
  buildEligibleSlotDecls,
  buildFamilyCtxDecls,
  buildNgTemplateContextGuard,
  eligibleSlotFieldNames,
  hasKeyedFillIntake,
  isRecordOnlySlotDecl,
} from './refineSlotTypes.js';
import { functionExpressionAsArrow } from '../../../../core/src/codegen/functionExpressionAsArrow.js';
import { blockHasOwnReturn } from '../../../../core/src/codegen/blockHasOwnReturn.js';
import { indentCode } from '../../../../core/src/codegen/indentCode.js';
import { wrapOutsideAngularText } from '../rewrite/zoneWrap.js';

// CJS interop normalization for @babel/generator default export.
type GenerateFn = typeof import('@babel/generator').default;
const generate: GenerateFn =
  typeof _generate === 'function'
    ? (_generate as GenerateFn)
    : (_generate as unknown as { default: GenerateFn }).default;

// Phase 06.1 P2: GEN_OPTS gains sourceMaps:true + sourceFileName so each
// @babel/generator call emits a per-expression child map anchored to the
// .rozie source. The synthesized-AST `.loc =` annotations (D-104/D-106) give
// those maps real positional content; non-annotated scaffolding falls back
// to nearest-segment via the surrounding shell map (D-102).
const GEN_OPTS: GeneratorOptions = {
  retainLines: false,
  compact: false,
  sourceMaps: false,
};

// Used when generating the user-authored constructor-expression statements
// with source maps, so devtools can resolve back to the .rozie file.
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
 * Quick task 260714-orv — render hoisted user imports in ONE
 * @babel/generator pass so a comment shared between two adjacent imports
 * (Babel attaches it as BOTH the earlier import's `trailingComments` AND the
 * later import's `leadingComments`) prints exactly once. Generating imports
 * one at a time (`nodes.map(genCode).join`) gives each import its OWN
 * comment-dedup set, doubling any shared comment. `t.program(nodes)` prints
 * only its body statements (no wrapping braces/`File` boilerplate), so
 * non-comment cases stay byte-identical.
 */
function genImportsBlock(nodes: t.Statement[]): string {
  return generate(t.program(nodes), GEN_OPTS).code;
}

/** True for `import '<spec>.css'`: no bindings, not type-only, specifier ends in `.css` (so `?url` / `?inline` don't match). */
function isBareCssSideEffectImport(n: t.ImportDeclaration): boolean {
  return n.specifiers.length === 0 && n.importKind !== 'type' && n.source.value.endsWith('.css');
}

/**
 * Remove bare `.css` side-effect imports (mutates `nodes` in place) for the
 * `cssSideEffectImports: 'omit'` compile option. A comment that sat on a dropped
 * import moves to the nearest kept import (trailing on the one before it, else
 * leading on the one after) so the author's note survives; comments the
 * neighbour already holds (Babel attaches an in-between comment to BOTH sides as
 * the same object) are not added twice. With no kept import left the comment
 * goes with the import.
 */
function dropCssSideEffectImports(nodes: t.ImportDeclaration[]): void {
  const dropped = (n: t.ImportDeclaration): boolean => isBareCssSideEffectImport(n);
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    if (!dropped(node)) continue;
    const comments = [...(node.leadingComments ?? []), ...(node.trailingComments ?? [])];
    if (comments.length === 0) continue;
    let prev: t.ImportDeclaration | undefined;
    for (let j = i - 1; j >= 0; j--) {
      if (!dropped(nodes[j]!)) {
        prev = nodes[j];
        break;
      }
    }
    let next: t.ImportDeclaration | undefined;
    for (let j = i + 1; j < nodes.length; j++) {
      if (!dropped(nodes[j]!)) {
        next = nodes[j];
        break;
      }
    }
    const target = prev ?? next;
    if (!target) continue;
    const held = [...(target.leadingComments ?? []), ...(target.trailingComments ?? [])];
    const fresh = comments.filter((c) => !held.includes(c));
    if (fresh.length === 0) continue;
    if (prev) target.trailingComments = [...(target.trailingComments ?? []), ...fresh];
    else target.leadingComments = [...fresh, ...(target.leadingComments ?? [])];
  }
  const kept = nodes.filter((n) => !dropped(n));
  nodes.length = 0;
  nodes.push(...kept);
}

/**
 * Emit `() => body` for an Expression or BlockStatement body.
 *
 * Building the arrow as a Babel node (rather than string-templating
 * `() => ${genCode(body)}`) lets @babel/generator auto-wrap ObjectExpression
 * bodies in parens, so `$computed(() => ({ x: 1 }))` emits `() => ({ x: 1 })`
 * instead of `() => { x: 1 }` (a BlockStatement with LabeledStatement
 * `x: 1`).
 */
function arrowBody(body: t.Expression | t.BlockStatement): string {
  return genCode(t.arrowFunctionExpression([], body));
}

/**
 * ROZ-cast-blindness fix — render a `$computed` callback body as a
 * `() => ...` arrow, re-applying the author's original TS wrapper (`as T` /
 * `!` / `satisfies T`) around the callback's RETURN VALUE rather than around
 * the whole `computed(...)` call. Angular's `computed()` returns a
 * `Signal<T>` wrapper (read via `label()`) — casting THAT to `T` is a
 * genuine type error, and every downstream call-read still expects the
 * signal. Casting the return value keeps `Signal<T>` intact while still
 * typing the produced value. No cast → byte-identical to plain
 * `arrowBody(body)`.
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
 * Bug 2: annotate any parameter that lacks a type annotation with `: any`.
 * User `<script>` arrows/functions get lifted to class fields verbatim; under
 * the consumer's `strict` tsconfig an un-annotated param is TS7006 (implicit
 * any). Mutates the params in place (callers pass cloned nodes).
 *
 * Skips params that already carry a `typeAnnotation`. Handles Identifier,
 * AssignmentPattern (default-valued params), RestElement, and patterns by
 * annotating the outermost binding node.
 */
function annotateUntypedParams(params: Array<t.Identifier | t.Pattern | t.RestElement>): void {
  const anyAnnotation = (): t.TSTypeAnnotation => t.tsTypeAnnotation(t.tsAnyKeyword());
  for (const param of params) {
    if (t.isIdentifier(param)) {
      if (!param.typeAnnotation) param.typeAnnotation = anyAnnotation();
    } else if (t.isAssignmentPattern(param)) {
      const left = param.left;
      if (
        (t.isIdentifier(left) || t.isObjectPattern(left) || t.isArrayPattern(left)) &&
        !left.typeAnnotation
      ) {
        left.typeAnnotation = anyAnnotation();
      }
    } else if (t.isRestElement(param)) {
      if (!param.typeAnnotation) param.typeAnnotation = anyAnnotation();
    } else if (t.isObjectPattern(param) || t.isArrayPattern(param)) {
      if (!param.typeAnnotation) param.typeAnnotation = anyAnnotation();
    }
  }
}

/**
 * WR-01 ROOT CAUSE 2 — render a `VariableDeclarator` `id`'s author type
 * annotation as a `": <Type>"` suffix string (empty when the id is untyped).
 * Used by the class-field rebuild site so an author declarator annotation
 * (`const f: (e: MouseEvent) => void = …`) survives onto the emitted field.
 */
function renderDeclaratorTypeSuffix(id: t.LVal): string {
  if (!t.isIdentifier(id)) return '';
  const ann = id.typeAnnotation;
  if (!ann || !t.isTSTypeAnnotation(ann)) return '';
  // @babel/generator cannot print a bare `TSTypeAnnotation` (its printer
  // dereferences a parent that no longer exists). Print the INNER type node
  // and prepend the `: ` ourselves.
  return `: ${genCode(ann.typeAnnotation)}`;
}

/**
 * WR-01 ROOT CAUSE 1 — true when a `VariableDeclarator` `id` carries a genuine
 * FUNCTION-type annotation. When true, the arrow `init`'s params are
 * contextually typed by that annotation and must NOT be `: any`-stamped. A
 * non-function annotation does not contextually type params.
 */
function declaratorHasFunctionType(id: t.LVal): boolean {
  if (!t.isIdentifier(id)) return false;
  const ann = id.typeAnnotation;
  if (!ann || !t.isTSTypeAnnotation(ann)) return false;
  return t.isTSFunctionType(ann.typeAnnotation);
}

/** Render a PropTypeAnnotation as a TS type string. */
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
        // Converge on React's permissive `any` precedent (see
        // renderPropsInterface.ts core comment) — a `Function` prop is
        // assignable to a strict typed function param (e.g. `CommandScorer<T>`).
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
 * True when the prop has an explicit `default: null` in the `.rozie` source —
 * i.e. `prop.defaultValue` is a `NullLiteral` node (NOT the `null`-the-absence
 * sentinel, which is `prop.defaultValue === null`). When true, the emitted
 * field type must be widened to `<T | null>` so `null` is assignable.
 */
function hasExplicitNullDefault(prop: PropDecl): boolean {
  return prop.defaultValue !== null && t.isNullLiteral(prop.defaultValue);
}

/**
 * Quick 261205-m0z (D-05) — an explicit `default: undefined` (the bare `undefined`
 * identifier, or `void 0`). It is the SAME optionality as a prop with no default, so
 * its published type must carry `| undefined` exactly as the no-default branch does
 * (`652573be3`); it used to emit `InputSignal<T> = input<T>(undefined)` and lose it.
 */
function hasExplicitUndefinedDefault(prop: PropDecl): boolean {
  const d = prop.defaultValue;
  if (d === null) return false;
  if (t.isIdentifier(d) && d.name === 'undefined') return true;
  return t.isUnaryExpression(d) && d.operator === 'void' && t.isNumericLiteral(d.argument);
}

/** Render the default value for an input/model field initializer. */
function renderDefault(prop: PropDecl): string {
  if (prop.defaultValue === null) return '';
  const raw = genCode(prop.defaultValue);
  // Arrow factory like `() => []` should be invoked: `(() => [])()`.
  if (
    t.isArrowFunctionExpression(prop.defaultValue) &&
    (t.isArrayExpression(prop.defaultValue.body) || t.isObjectExpression(prop.defaultValue.body))
  ) {
    return `(${raw})()`;
  }
  // Wrap arrow/function-expression defaults in parens to avoid `??` precedence issues.
  if (t.isArrowFunctionExpression(prop.defaultValue) || t.isFunctionExpression(prop.defaultValue)) {
    return `(${raw})`;
  }
  return raw;
}

/**
 * Phase 23 (angular-cva-forms-integration) — build the static CVA class shape
 * (three private members + four ControlValueAccessor methods + the
 * `__rozieCvaOnTouched` host callback) for the single `model: true` prop the
 * accessor wraps. Returns a single string ready to push into `classBodyParts`.
 *
 * The shape is the Spike 006 contract (`.planning/spikes/006-...`):
 *   - `writeValue(v: T | null)` coerces null → the prop's declared default
 *     literal (via the shared `renderDefault`), matching flatpickr's
 *     `this.date.set(v ?? '')` — null-coercion is load-bearing from NgModel's
 *     very first `writeValue(null)` call (006-A journal), not just `reset()`.
 *   - the value parameter is typed `<T> | null` reusing the prop's TS type the
 *     same way the `model()` initializer does (renderType).
 *
 * This emits ONLY the static shape. The dynamic view→model hookup at the
 * internal write site (`this.__rozieCvaOnChange(...)`) and the disabled-read
 * merge are Plan 03 — NOT here.
 */
/**
 * quick 261207-aqa review — the protected single-call write a TEMPLATE handler uses for a model
 * write of an auto-CVA component (`@click="$model.value += 3"` → `__rozieCvaSet(value() + 3)`).
 * Sets the model and reports the value read back to the form. `protected`, not `private`: a
 * template type-check block cannot reach a private member (TS2341 under strictTemplates).
 * emitAngular adds it only when the emitted template calls it.
 */
export function buildCvaTemplateSetMethod(prop: PropDecl): string {
  const tsType = renderPropStaticType(prop, renderType);
  return [
    `protected __rozieCvaSet(v: ${tsType}): void {`,
    `  this.${prop.name}.set(v);`,
    `  this.__rozieCvaOnChange(this.${prop.name}());`,
    `}`,
  ].join('\n');
}

function buildCvaClassShape(prop: PropDecl): string {
  const tsType = renderPropStaticType(prop, renderType);
  const rendered = renderDefault(prop);
  // renderDefault returns '' for the no-declared-default sentinel. NgModel's
  // very first call is `writeValue(null)` (006-A journal), so the null path is
  // load-bearing — but it MUST stay typed `T`, never `T | null`, or a
  // `model.required<T>()` setter (a required prop with no default) rejects the
  // `?? null` fallback at tsc (TS2345: 'T | null' not assignable to 'T').
  //
  // Two shapes (WR-04):
  //   - declared default present → coerce null to that literal (e.g. '' for the
  //     String `date` default; flatpickr's `this.date.set(v ?? '')`). The setter
  //     argument is always a non-null `T`.
  //   - no declared default (e.g. a `required: true` model prop) → GUARD the
  //     write so `writeValue(null)` is a true no-op: `if (v != null) set(v)`.
  //     The original `v ?? this.<name>()` form RE-READ the signal on the leading
  //     `writeValue(null)` — but a required signal input that the consumer has
  //     not bound yet throws NG0950 ("Input is required but no value is
  //     available yet") when read during the forms binding window. The guard
  //     never reads the not-yet-available required signal, and `v` narrows to
  //     `T` inside the `!= null` branch so the `.set` argument stays type-`T`.
  const writeValueBody =
    rendered.length > 0
      ? `  this.${prop.name}.set(v ?? ${rendered});`
      : `  if (v != null) this.${prop.name}.set(v);`;
  return [
    `private __rozieCvaOnChange: (v: ${tsType}) => void = () => {};`,
    `private __rozieCvaOnTouchedFn: () => void = () => {};`,
    // `protected`, not `private`: the disabled state is OR-merged into template
    // `disabled` bindings as `this.__rozieCvaDisabled()`, and Angular's template
    // type-checker (TCB) cannot access `private` component members — emitting it
    // `private` makes ng-packagr/strict-tsc fail TS2341 (the two sibling members
    // above are script-only, so they stay `private`).
    `protected __rozieCvaDisabled = signal(false);`,
    ``,
    `writeValue(v: ${tsType} | null): void {`,
    writeValueBody,
    `}`,
    `registerOnChange(fn: (v: ${tsType}) => void): void {`,
    `  this.__rozieCvaOnChange = fn;`,
    `}`,
    `registerOnTouched(fn: () => void): void {`,
    `  this.__rozieCvaOnTouchedFn = fn;`,
    `}`,
    `setDisabledState(isDisabled: boolean): void {`,
    `  this.__rozieCvaDisabled.set(isDisabled);`,
    `}`,
    `__rozieCvaOnTouched(): void {`,
    `  this.__rozieCvaOnTouchedFn();`,
    `}`,
  ].join('\n');
}

/**
 * Find the cloned `body` for each ComputedDecl by name. Matches
 * VariableDeclarators with `init = $computed(arrow|fn)`.
 *
 * ROZ-cast-blindness fix — `d.init` unwraps through any TS wrapper (`as T` /
 * `!` / `satisfies T` / `<T>`) before the CallExpression check, so
 * `const label = $computed(() => ...) as string` is still recognized. The
 * cast text is captured per name (`casts`) so the emitted `computed(...)`
 * class-field read can be re-wrapped in it.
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
 * Native events that bubble but are not composed: a Lit shadow root keeps them
 * in, so an output of the same name never meets them on the host there.
 */
const NON_COMPOSED_BUBBLING_EVENTS = new Set(['change', 'submit', 'reset', 'select']);

/** The private input field behind a two-way prop (see `rozieModel`). */
function angularModelInputField(name: string): string {
  return `__rozieModelIn_${name}`;
}

interface LifecycleClonedBody {
  setupCloned: t.Expression | t.BlockStatement;
  cleanupCloned: t.Expression | null;
  phase: 'mount' | 'unmount' | 'update';
  /**
   * quick 261207-aqa review — the setup has an EARLY `return` AND returns a cleanup over its setup
   * locals. The cleanup cannot be peeled out of the hook (it would reference variables of a scope
   * that no longer encloses it), so the whole setup stays an IIFE and its returned value is
   * registered as the cleanup.
   */
  registerReturned?: boolean;
  /**
   * Task 2b E2 — the cleanup is the setup's own trailing `return x` and `x` is not a function
   * literal (`return off`, `return subscribe()`): register it only when it is a function.
   */
  cleanupMaybeNonFunction?: boolean;
}

/**
 * Pair lifecycle hooks (D-19) by walking the cloned Program in source order.
 * Adjacent `$onMount(setup) + $onUnmount(cleanup)` Identifier-pair → ONE
 * paired hook.
 */
function pairClonedLifecycle(
  clonedProgram: t.File,
  ir: IRComponent,
): { perHook: LifecycleClonedBody[]; consumedIndices: Set<number> } {
  const perHook: LifecycleClonedBody[] = [];
  const consumed = new Set<number>();
  const lifecycleCallIndices: Array<{
    idx: number;
    calleeName: string;
    arg: t.Node;
  }> = [];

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

  let cursor = 0;
  for (const lh of ir.lifecycle) {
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
      // Task 3b — `$onMount(() => expr)` returns `expr`: lower it exactly like
      // `$onMount(() => { return expr })`, including `() => () => teardown()`.
      if (
        lh.phase === 'mount' &&
        (t.isArrowFunctionExpression(setupCloned) || t.isFunctionExpression(setupCloned))
      ) {
        setupCloned = blockBodiedLifecycleCallback(setupCloned);
      }

      // quick 261207-aqa — a mount hook whose callback RETURNS a cleanup (inline-return) already
      // owns its cleanup: the inline-return peel below extracts it. `lh.cleanup` is set for that
      // shape too, so without this guard the NEXT `$onUnmount` in the program was consumed as the
      // "paired" cleanup, the peel was skipped (`cleanupCloned !== null`), and the returned
      // cleanup was emitted nowhere. Pair with a following `$onUnmount` only when the setup has
      // no inline cleanup-return (the IR pairing rule, T-2-05-05).
      const hasInlineReturnCleanup =
        lh.phase === 'mount' &&
        (t.isArrowFunctionExpression(setupCloned) || t.isFunctionExpression(setupCloned)) &&
        !setupCloned.async &&
        t.isBlockStatement(setupCloned.body) &&
        (() => {
          const last = setupCloned.body.body[setupCloned.body.body.length - 1];
          return last !== undefined && t.isReturnStatement(last) && last.argument != null;
        })();
      if (lh.cleanup && !hasInlineReturnCleanup) {
        if (cursor < lifecycleCallIndices.length) {
          const next = lifecycleCallIndices[cursor]!;
          if (next.calleeName === '$onUnmount') {
            consumed.add(next.idx);
            cleanupCloned = next.arg as t.Expression;
            cursor++;
          }
        }
      }

      // Inline cleanup-return detection (Pitfall 5 React analog).
      if (
        cleanupCloned === null &&
        lh.phase === 'mount' &&
        (t.isArrowFunctionExpression(setupCloned) || t.isFunctionExpression(setupCloned))
      ) {
        const fnBody = setupCloned.body;
        if (t.isBlockStatement(fnBody) && !setupCloned.async) {
          const lastStmt = fnBody.body[fnBody.body.length - 1];
          // quick 261207-aqa review — an EARLY `return` plus a returned cleanup that closes over
          // setup locals: peeling the final `return` out leaves a cleanup referencing variables of
          // a scope that no longer encloses it (TS2304), and the early return forces the setup to
          // be an IIFE anyway. Keep the whole setup, final return included, as the IIFE and
          // register its returned value.
          const earlyReturn =
            lastStmt !== undefined &&
            t.isReturnStatement(lastStmt) &&
            lastStmt.argument != null &&
            blockHasOwnReturn(t.blockStatement(fnBody.body.slice(0, -1)));
          if (earlyReturn) {
            perHook.push({ setupCloned, cleanupCloned: null, phase: lh.phase, registerReturned: true });
            break;
          }
          // Task 2b E2 — a statically non-function return (`return undefined`, `return null`, a
          // literal) is no cleanup: drop it. `onDestroy(undefined)` threw at destroy.
          const returnKind =
            lastStmt && t.isReturnStatement(lastStmt) ? classifyCleanupReturn(lastStmt.argument) : 'none';
          if (lastStmt && t.isReturnStatement(lastStmt) && returnKind === 'none') {
            setupCloned = t.arrowFunctionExpression(
              setupCloned.params,
              t.blockStatement(fnBody.body.slice(0, -1)),
              setupCloned.async,
            );
          } else if (lastStmt && t.isReturnStatement(lastStmt) && lastStmt.argument) {
            cleanupCloned = lastStmt.argument;
            cleanupMaybeNonFunction = returnKind === 'maybe';
            const newBody = t.blockStatement(fnBody.body.slice(0, -1));
            // Phase 9 Plan 09-04 (RESEARCH Pitfall 3) — `returnType` is
            // intentionally NOT carried over: the `return` statement was just
            // peeled off into `cleanupCloned`, so the original setup
            // callback's return annotation no longer describes this body.
            // `params` (with any author annotations) ARE passed by reference,
            // and a lifecycle setup callback declaring `typeParameters` is
            // outside the supported TS surface (CONTEXT — annotations on
            // let/const, function params, catch bindings). Re-attaching
            // either here would be wrong.
            const newArrow = t.arrowFunctionExpression(
              setupCloned.params,
              newBody,
              setupCloned.async,
            );
            setupCloned = newArrow;
          }
        }
      }
      perHook.push({ setupCloned, cleanupCloned, phase: lh.phase, cleanupMaybeNonFunction });
      break;
    }
  }
  return { perHook, consumedIndices: consumed };
}

/**
 * One rendered lifecycle hook, bucketed into either the constructor or
 * ngAfterViewInit() — see renderLifecycleHook for the bucketing rules.
 */
interface RenderedLifecycleHook {
  /** Which class member the rendered code belongs in. */
  kind: 'constructor' | 'afterViewInit' | 'afterViewChecked';
  /** Generated source lines (already trimmed; caller handles indentation). */
  code: string;
  /**
   * True when the rendered code references `this.__rozieDestroyRef` — the
   * caller must hoist `private __rozieDestroyRef = inject(DestroyRef);` as a
   * class field. `inject()` is only valid in constructor / field-initializer
   * injection context, so cleanup callbacks emitted from ngAfterViewInit must
   * dereference the pre-injected field instead of calling inject() inline.
   */
  needsDestroyRefField: boolean;
}

/**
 * Render a single lifecycle hook into the class member it belongs in.
 *
 * Bucketing rules:
 *   - phase 'mount' (with or without paired cleanup) → `ngAfterViewInit()`.
 *     Angular's `viewChild()` signals return `undefined` until after view-init
 *     fires; running setup in the constructor breaks any `$el`-touching mount
 *     body (e.g., `new SortableJS(this.__rozieRoot()?.nativeElement, ...)`
 *     throws because the nativeElement is undefined pre-view-init). Mirrors
 *     React `useEffect(..., [])`, Vue `onMounted`, Svelte `$effect`.
 *   - phase 'mount' + paired cleanup → setup + cleanup BOTH go into
 *     ngAfterViewInit, with the cleanup registered through the hoisted
 *     `this.__rozieDestroyRef` field (inject() is invalid outside the
 *     constructor / field-initializer context). Keeping the pair together
 *     preserves any locals declared in the setup body that the cleanup
 *     closure references (cleanup-return form).
 *   - phase 'unmount' standalone → constructor: `inject(DestroyRef).onDestroy(<cleanup>);`
 *   - phase 'update' → `ngAfterViewChecked()`: runs after every check of this
 *     component's view, the first one included — the post-render hook the
 *     other five targets lower `$onUpdate` to (React `useEffect`, Vue
 *     `onUpdated`, Lit `updated()`). NOT an `effect()`: an auto-tracking
 *     effect only re-runs when a signal it read changes, so an array pushed
 *     in place never re-ran it (and Angular 19's `effect` ignores a returned
 *     function, so the old `effect(() => () => {…})` body never ran at all).
 *     Not `afterRender` / `afterEveryRender` either: the first is gone in
 *     Angular 21 and the second is missing from 19, the floor.
 */
function renderLifecycleHook(
  hook: LifecycleClonedBody,
  classMembers: ReadonlySet<string>,
  collisionRenames: ReadonlyMap<string, string>,
): RenderedLifecycleHook {
  const { setupCloned, cleanupCloned, phase, registerReturned, cleanupMaybeNonFunction } = hook;

  if (phase === 'unmount') {
    return {
      kind: 'constructor',
      code: `inject(DestroyRef).onDestroy(${invokeOrPass(setupCloned, classMembers, collisionRenames)});`,
      needsDestroyRefField: false,
    };
  }

  if (phase === 'update') {
    return {
      kind: 'afterViewChecked',
      code: invokeAndExpand(setupCloned, classMembers, collisionRenames),
      needsDestroyRefField: false,
    };
  }

  // quick 261207-aqa review — an early `return` plus a returned cleanup over setup locals: run the
  // whole setup as an IIFE (the early return stays its own) and register what it returns.
  if (registerReturned === true) {
    return {
      kind: 'afterViewInit',
      code: wrapOutsideAngularText(
        `const __rozieCleanup = (${genCode(setupCloned)})();\n` +
          `if (typeof __rozieCleanup === 'function') this.__rozieDestroyRef.onDestroy(__rozieCleanup);`,
      ),
      needsDestroyRefField: true,
    };
  }

  // phase === 'mount' — runs after view init so viewChild() signals are populated.
  //
  // quick 261207-aqa (Z-1) — each author `$onMount` hook runs OUTSIDE the Angular zone, as a
  // unit: the setup statements PLUS its paired `onDestroy` registration sit inside ONE
  // `runOutsideAngular` arrow. Per-hook wrapping keeps setup locals visible to the cleanup and
  // scopes an early `return` to its own hook (as in the source, where each `$onMount` is its
  // own closure). Emitter-owned `ngAfterViewInit` lines (keynav, portals) stay outside.
  const setupInvocation = invokeAndExpand(setupCloned, classMembers, collisionRenames);

  if (cleanupCloned === null) {
    return {
      kind: 'afterViewInit',
      // An empty body (a comment-only `$onMount`) has no engine work to keep out of the zone.
      code: setupInvocation.trim() === '' ? setupInvocation : wrapOutsideAngularText(setupInvocation),
      needsDestroyRefField: false,
    };
  }

  const cleanupRef = invokeOrPass(cleanupCloned, classMembers, collisionRenames);
  if (cleanupMaybeNonFunction === true) {
    // Task 2b E2 — evaluate the returned value where the return was; register it only when it is
    // a function (the same guard as the early-return IIFE path above).
    return {
      kind: 'afterViewInit',
      code: wrapOutsideAngularText(
        `${setupInvocation.trim() === '' ? '' : `${setupInvocation}\n`}const __rozieCleanup = ${cleanupRef};\n` +
          `if (typeof __rozieCleanup === 'function') this.__rozieDestroyRef.onDestroy(__rozieCleanup);`,
      ),
      needsDestroyRefField: true,
    };
  }
  return {
    kind: 'afterViewInit',
    code: wrapOutsideAngularText(
      `${setupInvocation.trim() === '' ? '' : `${setupInvocation}\n`}this.__rozieDestroyRef.onDestroy(${cleanupRef});`,
    ),
    needsDestroyRefField: true,
  };
}

/**
 * For an arrow/function expression, return its body inlined into a callable
 * IIFE form `(arrow)()` or — when the arrow is identifier-bound — the bare
 * identifier invocation `name()`.
 *
 * For an Identifier (function reference like `lockScroll`) emit `lockScroll();`.
 */
function renderClassMemberRef(
  name: string,
  classMembers: ReadonlySet<string>,
  collisionRenames: ReadonlyMap<string, string>,
): string {
  // Apply collision-rename if applicable, then check class membership.
  const renamed = collisionRenames.get(name) ?? name;
  if (classMembers.has(renamed)) {
    return `this.${renamed}`;
  }
  return name;
}

function invokeAndExpand(
  setup: t.Expression | t.BlockStatement,
  classMembers: ReadonlySet<string>,
  collisionRenames: ReadonlyMap<string, string>,
): string {
  if (t.isIdentifier(setup)) {
    const ref = renderClassMemberRef(setup.name, classMembers, collisionRenames);
    return `${ref}();`;
  }
  if (t.isArrowFunctionExpression(setup) || t.isFunctionExpression(setup)) {
    const fnBody = setup.body;
    if (t.isBlockStatement(fnBody)) {
      // A body that `return`s early cannot be inlined: the hooks share one
      // method, and the `return` would skip every hook after it. Called as
      // an IIFE instead. An ASYNC body is also kept as an IIFE (quick 261207-aqa):
      // inlining its `await`s into the non-async lifecycle method is invalid TS.
      if (blockHasOwnReturn(fnBody) || setup.async) return `(${genCode(setup)})();`;
      // Inline the body as a sequence of statements rather than as an
      // IIFE — this keeps the constructor reading naturally.
      const stmts = fnBody.body.map((s) => genCode(s)).join('\n');
      return stmts;
    }
    // Expression-bodied — emit as expression statement.
    return `${genCode(fnBody)};`;
  }
  if (t.isBlockStatement(setup)) {
    const stmts = setup.body.map((s) => genCode(s)).join('\n');
    return stmts;
  }
  return `(${genCode(setup)})();`;
}

/**
 * Render a callable reference suitable as `inject(DestroyRef).onDestroy(<X>)`'s
 * argument — Identifier passes verbatim, arrow/function-expression passes as
 * a callable expression, BlockStatement wraps in `() => { ... }`.
 *
 * When `wrapInArrow` is true, always wrap the result in `() => { ... }` so
 * effect() callbacks have the right shape.
 */
function invokeOrPass(
  node: t.Node,
  classMembers: ReadonlySet<string>,
  collisionRenames: ReadonlyMap<string, string>,
  wrapInArrow = false,
): string {
  if (t.isIdentifier(node)) {
    const ref = renderClassMemberRef(node.name, classMembers, collisionRenames);
    return wrapInArrow ? `() => ${ref}()` : ref;
  }
  if (t.isArrowFunctionExpression(node) || t.isFunctionExpression(node)) {
    if (wrapInArrow) {
      const fnBody = node.body;
      if (t.isBlockStatement(fnBody)) {
        return `() => ${genCode(fnBody)}`;
      }
      return `() => { ${genCode(fnBody)}; }`;
    }
    return genCode(node);
  }
  if (t.isBlockStatement(node)) {
    return `() => ${genCode(node)}`;
  }
  return genCode(node as t.Expression);
}

export interface EmitScriptResult {
  /**
   * Portal-slot primitive (Spike 003) — markup to append to the component
   * template when the wrapper uses any `<slot portal />`. Empty string when
   * no portal slots are present. emitAngular splices this into the rendered
   * template string AFTER emitTemplate runs.
   */
  portalTemplateAppend: string;
  /** The class body text (lines inside `class X { ... }`, without surrounding braces). */
  classBody: string;
  /** Import collector — populated with every @angular/core symbol referenced. */
  imports: AngularImportCollector;
  /** Standalone interface declarations (slot ctx interfaces) — emitted BEFORE the class. */
  interfaceDecls: string[];
  /**
   * Spike 001 B1 — user-authored `<script>` `ImportDeclaration` statements
   * rendered as a single string, ready to splice at module top by the shell.
   * Empty when the script has no imports. Without this hoist the imports
   * would be emitted INSIDE the constructor body and produce TS1232.
   */
  userImports: string;
  /**
   * Angular-only (template≠module scope alias) — local binding names of every
   * VALUE `<script>` import specifier (type-only imports/specifiers excluded).
   * emitAngular intersects this with the identifiers in the emitted template +
   * listener expressions and emits a `protected readonly <name> = <name>;` alias
   * field for each match, so a bare template reference to an imported symbol
   * (`:options="{ plugins: [listPlugin] }"`) resolves against the component
   * instance AND keeps the import live (Angular AOT tree-shakes a module-scope
   * import whose only use lives in the separate template compilation context).
   */
  valueImportNames: Set<string>;
  /**
   * Phase 06.1 P2 (D-100/D-101): per-expression child sourcemap produced by
   * generating the user-authored constructor-expression statements as a single
   * t.Program with sourceMaps:true. Maps generated positions back to .rozie
   * source lines. Null when no user residual statements exist or no filename
   * was provided.
   */
  scriptMap: EncodedSourceMap | null;
  /**
   * Number of lines in the class body BEFORE the user-authored
   * constructor-expression statements. Used by buildShell to compute the
   * total userCodeLineOffset (lines in the full output before user code).
   * Includes: field declaration lines + blank separator (if fields exist) +
   * constructor header line.
   */
  preambleSectionLines: number;
  /**
   * Phase 36 ($provide) — the per-key context `providers` ENTRY strings (each a
   * `{ provide: rozieToken('k'), useFactory: () => v }` literal, 4-space
   * indented). emitAngular threads these into `emitDecorator` so they MERGE with
   * the CVA `NG_VALUE_ACCESSOR` entry into ONE `providers: [...]` array — never
   * two `providers:` keys (Pitfall 2). Empty `[]` when no `$provide` (byte-
   * identical decorator for non-context components, R12).
   */
  contextProviderEntries: string[];
  /**
   * Phase 36 ($provide/$inject) — true when the `rozieToken` helper is needed.
   * emitAngular calls `imports.addRuntime('rozieToken')` on this flag
   * (`@rozie/runtime-angular` — Quick task 260819-qo8; previously an inline
   * module-scope splice). False for non-context components (no import
   * emitted, R12).
   */
  needsRozieTokenHelper: boolean;
  /**
   * Phase 71 (r-keynav) — `import { createKeynavStateMachine[,
   * normalizeClassTokens] } from '@rozie/runtime-keynav-core';\n`, or the
   * empty string when the component has no `r-keynav` root. This is a
   * SEPARATE runtime import line from `@rozie/runtime-angular` (which carries
   * `RozieSlot`/`rozieDisplay`/`rozieAttr`/`rozieToken`, added via
   * `AngularImportCollector.addRuntime()`): r-keynav's runtime lives in its
   * own `@rozie/runtime-keynav-core` package (per the 71-01 Wave-2 binding
   * decision) and is threaded through this dedicated line rather than the
   * collector's runtime bucket. `emitAngular.ts` appends this line to the
   * shell's `@angular/core` import block.
   */
  keynavRuntimeImportLine: string;
  diagnostics: Diagnostic[];
}

/**
 * Phase 06.1 P2 emitScript options.
 */
export interface EmitScriptOptions {
  /**
   * When true, bare `import '<spec>.css'` side-effect imports are dropped from
   * the module-top import block (the `angular.cssSideEffectImports: 'omit'`
   * compile option). Omitted / false → byte-identical emit.
   */
  omitCssSideEffectImports?: boolean;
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
  /**
   * Phase 23 (angular-cva-forms-integration) — the single `model: true` prop
   * the auto-`ControlValueAccessor` wraps, or `null` when CVA is off (zero/≥2
   * model props OR `cva: false`). Computed once in emitAngular() and threaded
   * here. When non-null, emitScript appends the four CVA methods
   * (`writeValue` / `registerOnChange` / `registerOnTouched` /
   * `setDisabledState`) + the `__rozieCvaOnTouched` host-callback + three
   * private members (`__rozieCvaOnChange` / `__rozieCvaOnTouchedFn` /
   * `__rozieCvaDisabled`) to the class body. When null, NOTHING is appended —
   * byte-identical to the pre-CVA output.
   */
  cvaModelProp?: PropDecl | null;
  /**
   * Phase 71 (r-keynav), extended Phase 77 (multi-root) — the per-component
   * keynav emission plans, resolved ONCE by `emitAngular.ts` via
   * `resolveKeynavPlans` and threaded here so the inline controller's field
   * decls / `ngAfterViewInit` instantiation / constructor `effect()` (one
   * full set per root) are spliced into the class body. `[]`/omitted for
   * the overwhelming majority of components (no `r-keynav` root).
   */
  keynavPlans?: readonly KeynavEmitPlan[];
}

/**
 * 260602-9lw — detect a literal `{ immediate: true }` third argument on a cloned
 * `$watch(...)` call. Mirrors the core collector's parse discipline; any other
 * shape defaults to lazy. Re-read here because the watcher loop walks the cloned
 * Program by source order rather than consuming `ir.watchers`.
 */
function watchCallIsImmediate(expr: t.CallExpression): boolean {
  const optionsArg = expr.arguments[2];
  if (!optionsArg || !t.isObjectExpression(optionsArg)) return false;
  for (const prop of optionsArg.properties) {
    if (!t.isObjectProperty(prop)) continue;
    if (prop.computed) continue;
    let key: string | null = null;
    if (t.isIdentifier(prop.key)) key = prop.key.name;
    else if (t.isStringLiteral(prop.key)) key = prop.key.value;
    if (key !== 'immediate') continue;
    if (t.isBooleanLiteral(prop.value) && prop.value.value === true) return true;
  }
  return false;
}

export function emitScript(ir: IRComponent, opts: EmitScriptOptions = {}): EmitScriptResult {
  // Phase 06.1 P2 (D-103): wire opts.filename through GEN_OPTS.sourceFileName.
  void opts.filename;
  const diagnostics: Diagnostic[] = [];

  // 1. Clone Program (NEVER mutate ir.setupBody.scriptProgram).
  const cloned = cloneScriptProgram(ir.setupBody.scriptProgram);

  // 1a-pre. quick 260718-uvp — rewrite `new URL(<string-literal>, import.meta.url)`
  //     into a hoisted `?url` asset import. analogjs AOT REJECTS `import.meta.url`
  //     (worker 404 / JIT fallback); Vite/analog's `?url` convention yields the
  //     resolved asset URL string. The synthesized default-import declarations are
  //     unshifted onto the cloned body BEFORE partitionUserImports so they bucket
  //     into the module-top `userImports` string automatically; the replaced
  //     `__rozieAsset<N>` reference remains a SCRIPT-body reference (e.g. inside
  //     the `$onMount` callback → `ngAfterViewInit`) that resolves against the
  //     module-scope import — NOT a template ref, so no valueImportNames alias is
  //     involved. Angular seam ONLY (the other 5 targets tolerate `import.meta.url`).
  //     Fires ONLY on the exact static-literal + `import.meta.url` shape; when
  //     nothing matches it returns [] → byte-identical downstream.
  const __assetImports = rewriteAngularAssetImports(cloned);
  if (__assetImports.length) cloned.program.body.unshift(...__assetImports);

  // 1a. Phase 61 Plan 04 — auto-alias a `<script>` value-import binding whose
  //     LOCAL name collides with an author PROP (rewritten to `this.<name>()`)
  //     or a reserved class member. The floating-ui `offset`/`arrow` catalogue
  //     case: a bare `{ offset }` shorthand otherwise resolves to `this.offset()`
  //     (the prop signal) → TS2322 at ng-packagr (gate 4). Aliasing the import to
  //     `offset$import` (import binding INTERNAL → renameable; the prop + export
  //     name are public contract → untouched) routes the reference back to the
  //     imported value. MUST run on the clone BEFORE partitionUserImports lifts
  //     the imports out of the body (scope.rename needs the specifier present)
  //     and BEFORE rewriteRozieIdentifiers turns the bare shorthand into
  //     `this.offset()`. The collision set = prop names ∪ the single-model-gated
  //     reserved member set. Only-on-collision: a non-colliding import is
  //     byte-identical.
  const importSingleModel = opts.cvaModelProp != null;
  const importCollisionSet = new Set<string>([
    ...ir.props.map((p) => p.name),
    ...reservedClassMembers('angular', { singleModel: importSingleModel }),
  ]);
  deconflictReservedImportBindings(cloned, importCollisionSet);

  // 1b. Spike 001 B1 + Phase 9 Plan 09-04 — partition user-authored top-level
  //     ImportDeclarations AND statement-position `interface`/`type`
  //     declarations out of the Program body BEFORE any downstream pass
  //     iterates the body. Mutate `cloned.program.body` in place so index-based
  //     passes (lifecycle pairing, $watch consumption, the residual user-script
  //     loop) naturally operate on the partitioned body.
  //
  //     `userImports` is rendered as a string for the shell to splice at module
  //     top — without this hoist imports would land in the constructor body and
  //     produce TS1232.
  //
  //     `hoistedTypeDecls` carries any `<script lang="ts">` statement-position
  //     `TSInterfaceDeclaration` / `TSTypeAliasDeclaration`. A type declaration
  //     inside the `@Component` class body is a TS syntax error (TS1068), and
  //     leaving it in `bodyStmts` would also expose its type-position
  //     identifiers to `rewriteRozieIdentifiers` below (mangling a
  //     `count: number` property signature into `this.count(): number`). We
  //     push them onto `interfaceDecls` — the shell already emits that bucket
  //     at MODULE scope, above the `@Component` decorator — so they land in
  //     legal module scope, exactly like the inline-`ClassDeclaration` hoist at
  //     Section 9 and the slot-context interfaces. `hoistedTypeDecls` is always
  //     empty for an untyped `<script>`, so untyped emit is byte-identical.
  const {
    userImports: userImportNodes,
    hoistedTypeDecls,
    bodyStmts,
    valueImportNames,
  } = partitionUserImports(cloned);
  cloned.program.body = bodyStmts;
  if (opts.omitCssSideEffectImports) dropCssSideEffectImports(userImportNodes);
  const userImports = userImportNodes.length > 0 ? genImportsBlock(userImportNodes) + '\n' : '';

  // 1b-bis. Phase 18 (Req 2) — normalize the producer-side two-way-write sigil
  //     `$model.X` → `$props.X` at the EARLIEST point, BEFORE the double-read
  //     hoist + lifecycle pairing + the identifier rewrite. Every Angular
  //     script-side classification site (hoistDoubleReadAccessors keys on
  //     `$props`/`$data`; A2) and lowering site keys on `$props`, so a single
  //     normalization here routes `$model` model writes/reads through the
  //     IDENTICAL `$props.<modelProp>` lowering — byte-identical emit (reuse,
  //     not reimplement). `$model` is model-only by contract (Wave 1) and always
  //     a member-expression object (D-03).
  normalizeModelAccessor(cloned);

  // 1b-ter. Quick task 260711-v2l (project_angular_typeof_narrow_gap) — port of
  //     Solid's `hoistPolymorphicModelGuards` (emitter-hardening backlog item
  //     #11). A union/`unknown`-typed `model: true` prop lowers to a signal
  //     accessor CALL (`this.X()`); TS does not narrow a `typeof`/`in` guard
  //     across two separate calls the way it narrows a plain variable/property
  //     read. Runs on the RAW (pre-rewrite) Program, same as
  //     `normalizeModelAccessor` above and BEFORE `hoistDoubleReadAccessors` —
  //     the injected `$props.X` prelude is left for the rewrite passes below to
  //     lower to `this.X()`, and running it first means the double-read hoist
  //     below does not also try to hoist the (now-replaced) guarded reads.
  //     A model prop with an authored `tsType` joins the set (tsType final
  //     review M2): the tsType can narrow to a union (a discriminated `Sel`)
  //     that the same accessor-call split defeats in a concise-arrow guard.
  const polymorphicModelProps = new Set(
    ir.props
      .filter(
        (p) =>
          p.isModel &&
          (p.typeAnnotation.kind === 'union' ||
            renderType(p.typeAnnotation) === 'unknown' ||
            p.tsType != null),
      )
      .map((p) => p.name),
  );
  hoistPolymorphicModelGuards(
    cloned,
    polymorphicModelProps,
    new Set(ir.props.filter((p) => p.isModel && p.tsType != null).map((p) => p.name)),
  );

  // 1c. Quick task 260520-w18 bug class 5 — hoist double-read $props/$data
  //     accessors to a single signal-read local. MUST run BEFORE
  //     pairClonedLifecycle: that pass slices `$onMount` bodies into a fresh
  //     statement array, so a `const __X` unshifted afterwards would not
  //     survive into the lifecycle copy. Running it here, on the shared
  //     statement nodes, means both the top-level body and the sliced
  //     lifecycle bodies see the hoist.
  hoistDoubleReadAccessors(cloned);

  // 2. Pair lifecycle hooks BEFORE rewriting identifiers — pairClonedLifecycle
  //    looks for top-level `$onMount(IDENTIFIER)` patterns; the rewrite would
  //    otherwise convert bare Identifier names like `lockScroll` to
  //    `this.lockScroll` MemberExpressions, breaking pairing detection. The
  //    rewriter's Identifier visitor is configured to SKIP direct lifecycle
  //    call args so the args remain bare Identifiers post-rewrite — this
  //    pre-pass is here for defensive ordering.
  const lifecyclePairing = pairClonedLifecycle(cloned, ir);

  // 2b. Bug 4: scan for `$emit('name', payload)` BEFORE the rewrite erases the
  //     `$emit` callee. Events never passed a payload → `output<void>()`.
  const emitsWithPayload = collectEmitsWithPayload(cloned);
  //     quick 260929-ua4 — a `$emit` written only in <template> or <listeners>
  //     is now in `ir.emits`, but the script scan above never sees its
  //     payload, so it would be declared `output<void>()` and the template's
  //     `name.emit(payload)` would fail TS2554. Union in the IR-side scan.
  for (const name of collectTemplateEmitsWithPayload(ir)) emitsWithPayload.add(name);

  // 3. Rewrite identifiers on the clone.
  // Phase 23 — thread the single CVA model prop NAME (or null) so the rewrite
  // injects `this.__rozieCvaOnChange(...)` at the model-write site (Task 1) and
  // OR-merges `this.__rozieCvaDisabled()` into the `disabled` read (Task 2).
  const rewriteResult = rewriteRozieIdentifiers(
    cloned,
    ir,
    opts.cvaModelProp != null ? opts.cvaModelProp.name : null,
  );
  diagnostics.push(...rewriteResult.diagnostics);

  // 4. Compute Angular imports based on IR shape.
  const imports = collectAngularImports(ir);

  // 4b. Locate cloned bodies for ComputedDecl post-rewrite.
  const { bodies: clonedComputedBodies, casts: clonedComputedCasts } =
    findClonedComputedBodies(cloned);

  // 5. Build module-scope declarations rendered above the @Component class.
  //    Author-declared `<script lang="ts">` `interface`/`type` aliases
  //    (hoisted in Section 1b) go FIRST so user-authored types read at the
  //    top of the file; the synthesized per-slot context interfaces follow.
  //    Both land at module scope via the shell's `interfaceDecls` bucket.
  const interfaceDecls: string[] = [];
  for (const typeDecl of hoistedTypeDecls) {
    interfaceDecls.push(genCode(typeDecl));
  }
  // Typed public surface P1 — `<types>` lands at module top, above `@Component`.
  const typesBlock = renderTypesBlock(ir, { module: true });
  if (typesBlock !== '') interfaceDecls.push(typesBlock);
  const slotFieldDecls: string[] = [];
  // Dedupe by DISTINCT slot name — a template may reference the same named
  // slot in multiple locations (e.g. DataTable's `colHeader`, Slider's
  // `bubble`), but each distinct name backs exactly one `@ContentChild` field
  // and one ctx interface. Without this, repeated references emit duplicate
  // class members ("Duplicate member" esbuild error) and duplicate interface
  // identifiers (TS2300), breaking the Angular build. Mirrors the per-target
  // `seenSlotNames` dedup in Lit/Solid/Svelte/React emitSlotDecl.ts (47-03).
  //
  // Phase 79 Plan 05 (R12/D-03) — the dedup AND the record-only
  // (non-identifier slot name) exclusion both live in
  // `buildEligibleSlotDecls`: a hyphenated slot name mints NO `@ContentChild`
  // field / ctx interface (the selector argument is a template-reference
  // variable, which does not resolve for a hyphenated name) — it's reachable
  // only via the `templates()` signal-map lookup (6e.bis below).
  for (const rendered of buildEligibleSlotDecls(ir.slots)) {
    interfaceDecls.push(rendered.interfaceDecl);
    slotFieldDecls.push(rendered.fieldDecl);
  }
  // Phase 79 Plan 12 (R6) — a PREFIXED dynamic-name family gets its own
  // synthesized ctx interface (no `@ContentChild` field — the family has no
  // compile-time selector to attach one to; it is reachable only via the
  // `templates()` signal-map lookup). `buildNgTemplateContextGuard` below
  // folds the SAME family names into its union independently.
  for (const familyCtxDecl of buildFamilyCtxDecls(ir.slots)) {
    interfaceDecls.push(familyCtxDecl);
  }

  // 6. Build field declarations.
  const fieldLines: string[] = [];

  // 6a. Props: model() vs input().
  for (const p of ir.props) {
    // Typed props — the authored `tsType` (paren-safe) when present, else the
    // runtime-type fallback unchanged. Decisions (polymorphic-model detection,
    // CVA isBooleanType) stay keyed to `typeAnnotation`.
    let tsType = renderPropStaticType(p, renderType);
    const defaultVal = renderDefault(p);
    const fnName = p.isModel ? 'model' : 'input';
    // Bug 1: an explicit `default: null` produces a `null` initializer, which
    // is not assignable to the bare prop type — widen the field type to
    // `(T) | null` so `input<(T) | null>(null)` typechecks. The base type is
    // parenthesized because a bare function type (`(...args) => unknown`)
    // would otherwise bind `| null` inside its return type.
    if (hasExplicitNullDefault(p)) {
      // The authored-type printer is already paren-safe (safe to suffix with
      // `| null`), so only a function type from the runtime-type fallback
      // needs the wrapper.
      tsType = !p.tsType && tsType.includes('=>') ? `(${tsType}) | null` : `${tsType} | null`;
    }
    // Phase 58 (SC-2/SC-3) — class-field JSDoc above each input()/model(),
    // gated on `p.docs` (returns '' for a docless prop → byte-identical, SC-5).
    // Built at zero indent (shell.ts prepends the 2-space class-body indent) and
    // pushed line-by-line so `fieldLines.length` (the source-map preamble line
    // count) stays accurate per emitted line.
    const jsdoc = buildPropJsdoc(p, 'angular', '');
    if (jsdoc) {
      for (const jl of jsdoc.replace(/\n$/, '').split('\n')) fieldLines.push(jl);
    }
    // Each prop field carries an explicit type annotation. Angular leaves
    // compile without `strictNullChecks`, and TypeScript then prints an
    // INFERRED field type into the published `.d.ts` with `null` and
    // `undefined` erased (`input<T | undefined>()` became `InputSignal<T>`),
    // so a strict consumer could not bind `undefined` to an optional input.
    // An explicit annotation is copied into the `.d.ts` as written.
    const ng = "import('@angular/core')";
    // `T | undefined`. A bare function type from the runtime-type fallback is
    // parenthesized, or `| undefined` would bind inside its return type (the
    // authored-type printer is already paren-safe).
    const tsTypeOrUndefined = !p.tsType && tsType.includes('=>')
      ? `(${tsType}) | undefined`
      : `${tsType} | undefined`;
    if (p.isModel) {
      // A two-way prop is an aliased input + its `<name>Change` output (the
      // pair `[(name)]` binds), read and written through `rozieModel`: a
      // write while the consumer binds a value only emits, so a consumer that
      // refuses the change keeps the control on its value — the controlled
      // rule of the React / Solid / Lit targets. Angular's `model()` updated
      // its local value on every write, and a refused write stayed on screen.
      // The component hands over its own `signal` / `computed` / `untracked`:
      // the runtime package may resolve another `@angular/core` copy, whose
      // signals this component's change detection would not see.
      const inField = angularModelInputField(p.name);
      const inputDecl = p.required && !defaultVal
        ? `${ng}.InputSignal<${tsType}> = input.required<${tsType}>({ alias: '${p.name}' })`
        : `${ng}.InputSignal<${tsTypeOrUndefined}> = input<${tsTypeOrUndefined}>(undefined, { alias: '${p.name}' })`;
      // Public: Angular rejects a private input (NG1053).
      fieldLines.push(`readonly ${inField}: ${inputDecl};`);
      fieldLines.push(`${p.name}Change: ${ng}.OutputEmitterRef<${tsType}> = output<${tsType}>();`);
      const initial = defaultVal || (p.required ? `undefined as unknown as ${tsType}` : 'undefined');
      // An explicit `default: undefined` reads `undefined` until set, like no default.
      const modelType = (defaultVal || p.required) && !hasExplicitUndefinedDefault(p) ? tsType : tsTypeOrUndefined;
      fieldLines.push(
        `${p.name}: ${ng}.ModelSignal<${modelType}> = rozieModel<${modelType}, ${ng}.ModelSignal<${modelType}>>(this.${inField}, this.${p.name}Change, ${initial}, { signal, computed, untracked });`,
      );
    } else if (defaultVal && hasExplicitUndefinedDefault(p)) {
      // Quick 261205-m0z (D-05) — mirror the no-default optional branch below: the
      // annotation and the type argument both carry `| undefined` (a bare function
      // type is parenthesized in `tsTypeOrUndefined`), so the published `.d.ts` reads
      // `InputSignal<T | undefined>` and a strictTemplates consumer can bind `undefined`.
      fieldLines.push(`${p.name}: ${ng}.InputSignal<${tsTypeOrUndefined}> = ${fnName}<${tsTypeOrUndefined}>(${defaultVal});`);
    } else if (defaultVal) {
      fieldLines.push(`${p.name}: ${ng}.InputSignal<${tsType}> = ${fnName}<${tsType}>(${defaultVal});`);
    } else if (p.required) {
      // 260521-oao — `p.required` is the SOLE optionality determinant. A
      // `required: true` no-default prop emits `input.required<T>()` /
      // `model.required<T>()` (consumer MUST pass it).
      fieldLines.push(`${p.name}: ${ng}.InputSignal<${tsType}> = ${fnName}.required<${tsType}>();`);
    } else {
      // 260521-oao — a plain no-default prop is OPTIONAL: emit `input<T>()` /
      // `model<T>()` (the initializerless signal is `T | undefined`). Angular
      // no longer treats no-default as required — `required` does that.
      fieldLines.push(`${p.name}: ${ng}.InputSignal<${tsTypeOrUndefined}> = ${fnName}<${tsType}>();`);
    }
  }

  // 6b. State signals.
  for (const s of ir.state) {
    // Quick 260717-uvl (ROZ208 make-it-work) — route the initializer through
    // rewriteTemplateExpression (the SAME machinery already used to lower
    // $props.X/$data.X in templates/handlers) so a <data> initializer that
    // reads $props.x/$data.x (the idiomatic Vue-port derived-initial
    // pattern) lowers to a this.-prefixed read (this.x, or this.x() for a
    // signal input) instead of leaking the raw sigil (TS2304 + runtime
    // ReferenceError). DESIGN CAVEAT: this SNAPSHOTS the prop/data value at
    // class-field-initializer time and does not track later changes (the
    // derived-state footgun, uniform across all six targets) — an $onMount
    // seed remains the honest REACTIVE form; this only makes the snapshot
    // form work.
    // Quick 260922-hk4 (Task 2b) — the initializer lands in a CLASS-FIELD
    // position (`x = signal(<init>)`), which is real TS in class scope, not an
    // Angular template: `prefixThis` qualifies reads as `this.value()` /
    // `this.a()` (template context emitted a bare `value()` — TS2304 + runtime
    // ReferenceError), and `scriptContext` keeps TS cast syntax valid instead
    // of lowering it to the template-only `$any()`. Inputs/models are declared
    // before data fields, so class-field order makes the read well-defined.
    const initText = initializerHasLeakingSigil(s.initializer)
      ? rewriteTemplateExpression(stripInitializerComments(s.initializer), ir, {
          prefixThis: true,
          scriptContext: true,
        })
      : genCode(s.initializer);
    // Quick task 260520-w18 bug class 2/6(iii) — an empty-array `<data>`
    // initializer (`files: []`) types as `signal<never[]>`, so
    // `files().map(f => f.id)` fails TS2339 and an `@for` over `files()`
    // types its loop variable as `never`. Annotate the empty-array literal
    // case as `signal<any[]>([])`. Mirrors the React/Vue/Svelte fix.
    //
    // Phase 16 follow-up — a NullLiteral state initializer (`observed: null`)
    // similarly types as `signal<null>` and rejects subsequent writes
    // (`observed.set({...})` fails TS2345). The author intent for `null` is
    // "sentinel/initial value that will be replaced." Annotate as
    // `signal<any>(null)` — same pattern as typeNeutralizeScript's
    // `let editor = null` → `let editor: any = null` widening (per memory
    // `project_typeneutralize_script`). PropDefaultCoercion.rozie is the canary.
    //
    // quick 261207-aqa (item 4, parity) — an empty-object literal `{}` is NOT
    // permissive: `signal({})` is `WritableSignal<{}>`, so `bag()[k]` (string key)
    // is TS7053 under noImplicitAny (witness: tests/angular-typecheck/
    // narrow-data-defaults.test.ts; the old comment here claiming `{}` already
    // typed permissively enough was wrong). Widen to `Record<string, any>`,
    // matching React / Solid / Lit (Class 2, Phase 65-02). The data field is a
    // public class member, so the published `.d.ts` widens from
    // `WritableSignal<{}>` to `WritableSignal<Record<string, any>>` (harmless).
    // A NON-empty object literal stays untyped.
    let signalTypeArg = '';
    if (t.isArrayExpression(s.initializer) && s.initializer.elements.length === 0) {
      signalTypeArg = '<any[]>';
    } else if (t.isNullLiteral(s.initializer)) {
      signalTypeArg = '<any>';
    } else if (t.isObjectExpression(s.initializer) && s.initializer.properties.length === 0) {
      signalTypeArg = '<Record<string, any>>';
    }
    fieldLines.push(`${s.name} = signal${signalTypeArg}(${initText});`);
  }

  // 6c. RefDecls — viewChild signals.
  // refs-lowering-cross-target Finding 2: a ref on a CHILD COMPONENT queries the
  // COMPONENT INSTANCE (`viewChild<FooComponent>('foo')`) — Angular's view-query
  // default read for a template-ref var on a component element returns the
  // component instance, which carries the `$expose` methods (public class
  // members). An HTML-element ref stays `viewChild<ElementRef<DomType>>('foo')`.
  // The component type name == the tag == the imported binding (shell imports
  // each child as `import { <localName> }` with no alias; self = the local class).
  const componentRefTypes = collectComponentRefTypes(ir);
  for (const r of ir.refs) {
    const componentType = componentRefTypes.get(r.name);
    if (componentType !== undefined) {
      fieldLines.push(`${r.name} = viewChild<${componentType}>('${r.name}');`);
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
    fieldLines.push(`${r.name} = viewChild<ElementRef<${domType}>>('${r.name}');`);
  }

  // 6d. Output emits.
  //     Bug 4: events that never carry a payload emit `output<void>()` so a
  //     payload-less `.emit()` call typechecks; payload-carrying events keep
  //     `output<unknown>()`.
  //     Bug 2 (260520-gi1): kebab/snake-case event names are not valid JS
  //     identifiers — sanitize the field id and preserve the consumer-facing
  //     event name via `output()`'s optional `{ alias }` argument. Names that
  //     are already valid identifiers stay byte-identical (no alias arg).
  //     Annotated like the prop fields (6a), so a payload type that admits
  //     `null` or `undefined` keeps it in a `strict: false` build's `.d.ts`.
  for (const { fieldId, alias, outputType } of angularOutputDecls(ir, emitsWithPayload)) {
    const field = `${fieldId}: import('@angular/core').OutputEmitterRef<${outputType}>`;
    if (alias === null) {
      fieldLines.push(`${field} = output<${outputType}>();`);
    } else {
      fieldLines.push(`${field} = output<${outputType}>({ alias: '${alias}' });`);
    }
  }
  // 6d.bis An output named like a native event that bubbles but is not composed
  // (`change`, `submit`, …): a consumer's `(change)` on the host element hears
  // the output AND, as a DOM listener, the native event bubbling out of this
  // component's own template — one commit, two calls. On Lit the native event
  // stays inside the shadow root, and the other targets bind a callback, not a
  // DOM listener; here the native event is stopped at the host. The listener
  // is registered while the component is constructed, before the parent
  // template adds its own listener to the host, so it runs first.
  const guardedEvents = angularOutputDecls(ir, emitsWithPayload)
    .map((d) => d.alias ?? d.fieldId)
    .filter((name) => NON_COMPOSED_BUBBLING_EVENTS.has(name));
  if (guardedEvents.length > 0) {
    imports.add('inject');
    imports.add('ElementRef');
    imports.add('Renderer2');
    const list = guardedEvents.map((n) => `'${n}'`).join(', ');
    fieldLines.push(
      `private __rozieNativeEventGuard = ((host: HTMLElement, renderer: Renderer2) => [${list}].map((type) => renderer.listen(host, type, (e: Event) => { if (e.target !== host) e.stopImmediatePropagation(); })))(inject(ElementRef).nativeElement, inject(Renderer2));`,
    );
  }

  // 6e. @ContentChild slot tpl fields.
  for (const decl of slotFieldDecls) {
    fieldLines.push(decl);
  }

  // 6e.bis Phase 07.3.2 — accept consumer-side dynamic-name templates map
  // (D-SV-16 cross-target port; signal-era `input<T>()` form per RESEARCH A7,
  // NOT decorator `@Input()`). Consumer emitter (emitTemplateNode.ts:449)
  // emits a class-body `templates` getter that returns
  // `Record<string, TemplateRef<unknown>>`; the producer-side `templates`
  // signal input declared here is the symmetric receiving half. The
  // @ContentChild static-name precedence (D-02) is preserved at the binding
  // site (emitSlotInvocation.ts:311) via the `??` LEFT operand —
  // @ContentChild populates in `ngAfterContentInit` BEFORE template binding
  // evaluation (Assumption A5). Gated on `ir.slots.length > 0` so non-slotted
  // components (Counter, SearchInput, Dropdown) stay byte-identical (D-05
  // byte-equivalence invariant). The signal-form mirrors the surrounding
  // Section 6a `input<T>()` style at L569-573 (Pattern 6); the binding-site
  // read becomes `templates()?.['<X>']` (signal call) — NOT `templates?.['<X>']`.
  if (ir.slots.length > 0) {
    fieldLines.push(
      "templates: import('@angular/core').InputSignal<Record<string, TemplateRef<unknown>> | undefined> = input<Record<string, TemplateRef<unknown>> | undefined>(undefined);",
    );
    // Defensive `input` import — Section 6a's `hasNonModelProps` path adds
    // `input` for components with any non-model prop; a slot-only component
    // with no props (or only model props) would miss it. collectAngularImports
    // already adds `TemplateRef` for `ir.slots.length > 0` at L181-184.
    imports.add('input');
  }

  // 6e.ter Phase 80 Plan 04 (R3/R5/R6), gate WIDENED by Plan 10 (D-09) —
  // content-collected fill map for every KEYED-FILLABLE producer. Before
  // Plan 10 this gate was narrower than the `ir.slots.length > 0` gate
  // above: an identifier-only-slot producer (e.g. `header`) emitted
  // `templates` but NOT these three members, which silently dropped a
  // consumer's dynamic `#[expr]` fill whenever the target producer's OWN
  // slots happened to be static identifier names (deferred-items.md #3,
  // 80-CONTEXT.md D-09). The intake gate below is now `hasKeyedFillIntake`
  // (refineSlotTypes.ts), whose doc comment is the single source of truth
  // for why it must stay exactly as wide as the `templates` gate — shared
  // verbatim with Task 3's resolution-chain splice in
  // emitSlotInvocation.ts and with `AngularImportCollector.addRuntime`
  // below: one predicate, three consumers in this file plus
  // emitSlotInvocation.ts, no drift. The DIAGNOSTICS members just below
  // this block deliberately did NOT widen — see the split point comment
  // ahead of them.
  //
  // `__rozieFills` is a SIGNAL content query (`contentChildren`, not the
  // decorator `@ContentChildren` form) over the `[rozieSlot]` marker
  // directive, `descendants: true` so a fill inside `@if`/`@for` (an
  // embedded view) is still collected — this is the fix for the sibling-
  // collision and embedded-view silent-drop bugs this phase exists to close
  // (see RED-EVIDENCE.md tests 2-4). `__rozieFillMap` folds the query into a
  // plain `Record<string, TemplateRef<unknown>>` via a PURE `computed()`.
  //
  // The fold, in fixed order (T-80-01 + D-06):
  //   1. Seed with `Object.create(null)` — the chosen prototype-pollution
  //      mitigation (a null-prototype object has no `__proto__` setter and
  //      no inherited `constructor`).
  //   2. Skip a nullish key — contributes NO entry, so the producer falls
  //      through to the next precedence tier (`templates` input).
  //   3. Skip the three-key blocklist, mirroring
  //      `LISTENERS_FORBIDDEN_KEYS_GUARD` in emitTemplateAttribute.ts,
  //      emitted IN ADDITION to the null-prototype accumulator (defence in
  //      depth, per SPEC's canon note on R3).
  //   4. Normalize an empty-string key to the producer's synthetic
  //      default-slot key (`'defaultSlot'`, the same sentinel
  //      `emitSlotInvocation.ts`'s `dynKey` and `refineSlotTypes.ts`'s
  //      `slotRefName` already use) — without this, a fill keyed on `''`
  //      would land under `''` while every lookup asks for `'defaultSlot'`,
  //      silently never rendering (D-06).
  //   5. Assign — a later entry overwrites an earlier one with the same key,
  //      so last-in-content-query-(document)-order wins, by specification.
  // Keys compare by exact JS string identity throughout — no trimming,
  // casing, or Unicode normalization. This fold text is moved onto the
  // wider gate byte-for-byte — Plan 10 does not reformat, reorder, or
  // otherwise touch a single line inside it.
  const acceptsKeyedFill = hasKeyedFillIntake(ir.slots);
  if (acceptsKeyedFill) {
    fieldLines.push('__rozieFills = contentChildren(RozieSlot, { descendants: true });');
    fieldLines.push(
      [
        '__rozieFillMap = computed(() => {',
        '  const map = Object.create(null) as Record<string, TemplateRef<unknown>>;',
        '  for (const f of this.__rozieFills()) {',
        '    const k = f.rozieSlot();',
        '    if (k == null) continue;',
        "    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;",
        "    map[k === '' ? 'defaultSlot' : k] = f.templateRef;",
        '  }',
        '  return map;',
        '});',
      ].join('\n'),
    );
    imports.add('contentChildren');
    imports.add('computed');
    imports.add('TemplateRef');
    imports.addRuntime('RozieSlot');
  }

  // Phase 80 Plan 04 Task 2 (D-08), gate DELIBERATELY LEFT NARROW by
  // Plan 10 (D-09) — dev-mode-only diagnostics stay on `isRecordOnlySlotDecl`
  // (the SAME predicate that still governs `@ContentChild` field generation
  // and per-slot context interfaces), NOT on the widened intake gate above.
  //
  // The asymmetry, in one sentence: intake must be universal so no fill is
  // ever silently dropped, while the empty-fill-map warning is only
  // meaningful for a producer whose slots can ONLY be filled through the
  // map — firing it on a producer receiving ordinary static
  // `@ContentChild`-satisfied fills would be noise, not a diagnostic.
  //
  // Quick task 260818-okc (deferred-items.md item 6, candidate D) — a
  // MIXED producer (at least one `@ContentChild`-eligible slot AND at
  // least one record-only slot) previously false-positived here: the
  // constructor `effect()` below reads `this.<field>Tpl` (a plain decorator
  // field, not a signal) to decide whether a static fill was already
  // collected, but that field races Angular's own content-query refresh —
  // empirically falsified under real ngtsc AOT at commit `275c1d64`
  // (candidate A). The fix does NOT widen the diagnostics gate itself
  // (`isRecordOnlySlotDecl` stays the gate that governs `@ContentChild`
  // field generation, per-slot context interfaces, AND whether diagnostics
  // are emitted at all — Plan 80-10 already rejected widening this onto the
  // intake gate, a strictly larger false-positive population). Instead, for
  // a producer whose `eligibleSlotFieldNames` is non-empty (a MIXED
  // producer), the empty-fill-map branch moves OUT of the constructor
  // effect (which keeps only duplicate-key detection) and INTO a new
  // `ngAfterContentInit()` lifecycle method, using the COUNTING form
  // (`projected > claimedByStaticRefs`, not a plainer "every ref empty"
  // form — the plainer form would false-negative on a consumer who fills
  // one identifier slot correctly AND forgets `RozieSlot` on another).
  // Confirmed empirically (retimedDiagnostics.probe.test.ts, 260818-okc
  // Task 1): at `ngAfterContentInit`, the decorator ref IS populated and the
  // projected-template count is correct at that same instant. Three
  // accepted residuals, deliberately not fixed here: (1) late-arriving fills
  // — a consumer `@if` flipping true after `ngAfterContentInit` runs (once,
  // per mount) loses coverage a per-cycle hook like `ngAfterContentChecked`
  // would have kept; on a mixed producer today's behavior on that shape is
  // already a false positive, so this narrows noise more than signal, but
  // it IS a narrowing; (2) a consumer wrapping a static fill in a structural
  // directive may not be captured by the decorator query while the
  // diagnostics query still counts it — pre-existing, not a regression;
  // (3) the one-shot `__rozieSlotWarned` flag stays shared between the
  // effect and the retimed method, so whichever fires first suppresses the
  // other — the existing "first warning wins" contract, unchanged.
  //
  // A SECOND content query over bare `TemplateRef` (not the `RozieSlot`
  // directive) is the chosen detection mechanism for "consumer projected
  // content but forgot to add RozieSlot to imports:" — a producer cannot
  // otherwise distinguish "nothing projected" from "something projected,
  // but not collected". `__rozieSlotWarned` is the one-shot guard so a
  // dev-mode console keeps quiet after the first warning, mirroring the
  // repo's other one-shot-warn fields. This same `hasRecordOnlySlot`
  // boolean also gates the dev-mode-only diagnostics effect pushed further
  // down once `lifecycleConstructorLines` exists.
  const hasRecordOnlySlot = ir.slots.some(isRecordOnlySlotDecl);
  // Quick task 260818-okc — the field names `eligibleSlotFieldNames` mints
  // for THIS producer's slots. Empty means "record-only, or no diagnostics
  // at all" (byte-identical path); non-empty means "mixed producer" (the
  // retimed counting-guard path). See the diagnostics-gate comment above.
  const eligibleFieldNames = eligibleSlotFieldNames(ir.slots);
  if (hasRecordOnlySlot) {
    fieldLines.push('__rozieProjectedTpls = contentChildren(TemplateRef, { descendants: true });');
    fieldLines.push('__rozieSlotWarned = false;');
  }

  // 7. Build computed properties.
  const computedLines: string[] = [];
  for (const c of ir.computed) {
    const body = clonedComputedBodies.get(c.name) ?? c.body;
    // ROZ-cast-blindness fix — renderComputedArrow re-applies the author's
    // original TS wrapper around the callback's return value (see its doc).
    const cast = clonedComputedCasts.get(c.name);
    computedLines.push(`${c.name} = computed(${renderComputedArrow(body, cast)});`);
  }

  // 8. Build lifecycle blocks, bucketed per-phase:
  //    - mount → ngAfterViewInit() so viewChild() signals are populated
  //    - unmount → constructor (inject() needs injection context)
  //    - update → ngAfterViewChecked() (a post-render hook, like the other targets)
  //    See renderLifecycleHook for the bucketing rationale.
  const lifecycleConstructorLines: string[] = [];
  const lifecycleAfterViewInitLines: string[] = [];
  const lifecycleAfterViewCheckedLines: string[] = [];
  // Quick task 260818-okc — the retimed empty-fill-map guard for a MIXED
  // producer lands here, emitted as `ngAfterContentInit()` (see the
  // diagnostics-gate comment above `hasRecordOnlySlot`/`eligibleFieldNames`).
  const lifecycleAfterContentInitLines: string[] = [];
  let lifecycleNeedsDestroyRefField = false;
  for (const hook of lifecyclePairing.perHook) {
    const rendered = renderLifecycleHook(
      hook,
      rewriteResult.classMembers,
      rewriteResult.collisionRenames,
    );
    if (rendered.kind === 'afterViewInit') {
      lifecycleAfterViewInitLines.push(rendered.code);
    } else if (rendered.kind === 'afterViewChecked') {
      lifecycleAfterViewCheckedLines.push(rendered.code);
    } else {
      lifecycleConstructorLines.push(rendered.code);
    }
    if (rendered.needsDestroyRefField) lifecycleNeedsDestroyRefField = true;
  }

  // Phase 80 Plan 04 Task 2 (D-08) — the single dev-mode-only diagnostics
  // effect for a key-fillable producer. An `effect()`, not the `computed()`
  // fold above, is where these warnings belong — a `console.warn` inside a
  // computed makes it impure.
  //
  // Dev-mode guard form is load-bearing (verified against installed
  // typings): Angular's public `@angular/core` typings for this repo's
  // floor version do NOT declare a global `ngDevMode` (only `ngHmrMode` /
  // `ngJitMode` / `ngServerMode` are declared), so a bare `ngDevMode`
  // reference would be TS2304 in every strict consumer typecheck. Reading it
  // as a `globalThis` property with an inline structural type keeping it
  // `unknown | undefined` needs no ambient `declare global` block, is silent
  // in a production build (the flag is `false`), and is truthy under TestBed
  // and a dev server.
  //
  // Effect body, in order:
  //   1. Return immediately unless dev mode is on AND `__rozieSlotWarned` is
  //      still false — this is what makes the warning fire once.
  //   2. Walk `__rozieFills()` in order tracking seen keys (skipping
  //      nullish ones); on the first repeated key, set the one-shot flag and
  //      warn, naming the duplicate key, the component, and stating the
  //      last fill wins. Prefixed with ROZ750 (Plan 02) so the message is
  //      grep-able.
  //   3. If no duplicate fired, and the fill query is empty while the
  //      projected-template query is not, set the flag and warn that
  //      projected content was found but no keyed fills were collected —
  //      pointing at the likely cause (RozieSlot missing from the
  //      consumer's `imports:` array).
  if (hasRecordOnlySlot) {
    // `effect` may not otherwise be on the import list — a key-fillable
    // producer with no <listeners>/lifecycle/watcher still needs this
    // diagnostics effect, so add unconditionally (Set dedupes).
    imports.add('effect');
    const dupCode = RozieErrorCode.RUNTIME_ANGULAR_DUPLICATE_SLOT_KEY_WARNING;
    const compName = ir.name;
    // Quick task 260818-okc — the empty-fill-map warning's message text is
    // built ONCE and read by whichever region emits it (the effect for a
    // record-only producer, the retimed `ngAfterContentInit()` method for a
    // mixed one), so the two texts cannot drift independently.
    const emptyFillMapMessageText = `[${dupCode}] ${compName}: projected template content was found but no keyed fills were collected — did you forget to add RozieSlot to the consumer\\'s imports: array?`;

    if (eligibleFieldNames.length === 0) {
      // EMPTY — record-only producer (or none at all). The path every
      // producer shipping today takes. Push the current effect text
      // UNCHANGED, character for character — must be byte-identical.
      lifecycleConstructorLines.push(
        [
          'effect(() => {',
          '  if (!(globalThis as { ngDevMode?: unknown }).ngDevMode || this.__rozieSlotWarned) return;',
          '  const fills = this.__rozieFills();',
          '  const seen = new Set<string>();',
          '  for (const f of fills) {',
          '    const k = f.rozieSlot();',
          '    if (k == null) continue;',
          '    if (seen.has(k)) {',
          '      this.__rozieSlotWarned = true;',
          `      console.warn('[${dupCode}] ${compName}: duplicate keyed fill "' + k + '" — the last fill (in content-query order) wins.');`,
          '      return;',
          '    }',
          '    seen.add(k);',
          '  }',
          '  if (fills.length === 0 && this.__rozieProjectedTpls().length > 0) {',
          '    this.__rozieSlotWarned = true;',
          `    console.warn('${emptyFillMapMessageText}');`,
          '  }',
          '});',
        ].join('\n'),
      );
    } else {
      // NON-EMPTY — a MIXED producer (quick task 260818-okc, candidate D).
      // The effect keeps ONLY duplicate-key detection; the empty-fill-map
      // branch moves to `ngAfterContentInit()`, retimed past the point
      // Angular populates the decorator `@ContentChild` refs (see the
      // diagnostics-gate comment above `hasRecordOnlySlot`).
      lifecycleConstructorLines.push(
        [
          'effect(() => {',
          '  if (!(globalThis as { ngDevMode?: unknown }).ngDevMode || this.__rozieSlotWarned) return;',
          '  const fills = this.__rozieFills();',
          '  const seen = new Set<string>();',
          '  for (const f of fills) {',
          '    const k = f.rozieSlot();',
          '    if (k == null) continue;',
          '    if (seen.has(k)) {',
          '      this.__rozieSlotWarned = true;',
          `      console.warn('[${dupCode}] ${compName}: duplicate keyed fill "' + k + '" — the last fill (in content-query order) wins.');`,
          '      return;',
          '    }',
          '    seen.add(k);',
          '  }',
          '});',
        ].join('\n'),
      );

      const claimedRefsExpr = `[${eligibleFieldNames.map((f) => `this.${f}`).join(', ')}].filter((t) => t != null).length`;
      lifecycleAfterContentInitLines.push(
        [
          'if (!(globalThis as { ngDevMode?: unknown }).ngDevMode || this.__rozieSlotWarned) return;',
          `const claimedByStaticRefs = ${claimedRefsExpr};`,
          'if (this.__rozieFills().length === 0 && this.__rozieProjectedTpls().length > claimedByStaticRefs) {',
          '  this.__rozieSlotWarned = true;',
          `  console.warn('${emptyFillMapMessageText}');`,
          '}',
        ].join('\n'),
      );
    }
  }

  // Portal-slot primitive (Spike 003) — synthesize portal scaffolding before
  // we finalize lifecycleAfterViewInitLines / fieldLines.
  //
  // Quick 260829-cd4: the `portals` closure is now a private CLASS FIELD
  // (`portalsEmit.closureBlock`), routed through `fieldLines` alongside the
  // rest of `fieldDecls` — NOT unshifted into `ngAfterViewInit()` anymore. A
  // class field is visible as `this.portals` from any class method (a
  // class-field arrow helper included), unlike the old `const portals`
  // local, which only a same-method reference could see. The reactive-handle
  // interface (`portalsEmit.interfaceDecl`) is split into the module-scope
  // `interfaceDecls` bucket (a TS `interface` is illegal inside a class
  // body). Destroy registration still runs LAST in `ngAfterViewInit()` so
  // the cleanup loop executes before user-registered cleanups (Angular runs
  // onDestroy callbacks in registration order — last in, last out); that
  // push alone keeps `lifecycleAfterViewInitLines` non-empty, so
  // `ngAfterViewInit()` is still emitted unconditionally whenever the
  // component has portals, even with no `$onMount` at all.
  const portalsEmit = emitPortals(ir, opts.portalScopeHash ?? '');
  if (portalsEmit.hasPortals) {
    for (const symName of portalsEmit.angularImports) imports.add(symName);
    for (const decl of portalsEmit.fieldDecls) fieldLines.push(decl);
    fieldLines.push(portalsEmit.closureBlock);
    if (portalsEmit.interfaceDecl) interfaceDecls.push(portalsEmit.interfaceDecl);
    lifecycleAfterViewInitLines.push(portalsEmit.destroyRegister);
    if (portalsEmit.needsDestroyRefField) {
      lifecycleNeedsDestroyRefField = true;
    }
  }

  // Cross-component context primitive (Phase 36) — emit the `$inject` class
  // fields + collect the `$provide` providers entries. Empty-gated on
  // ir.provides/injects so non-context components stay byte-identical (R12).
  // Mirrors the emitPortals wiring shape above.
  const contextEmit = emitContext(ir, cloned, ir.name);
  const contextProviderEntries: string[] = contextEmit.providerEntries;
  if (contextEmit.hasContext) {
    // `inject(rozieToken('k'))` needs `inject` from @angular/core; `rozieToken`
    // itself is imported from `@rozie/runtime-angular` (emitAngular.ts calls
    // `imports.addRuntime('rozieToken')` on this same `hasContext` gate — Quick
    // task 260819-qo8 reversed the prior "InjectionToken imported from
    // @angular/core for the inline helper" shape). The import Set dedupes
    // against any inject() the portal/lifecycle machinery already added.
    imports.add('inject');
    // Phase 36 — a provided value that reads the component instance emits a
    // `useFactory: () => { const __rozieCtxHost = inject(forwardRef(() => Foo));
    // … }` host-capture factory, so `forwardRef` must be imported (deduped
    // against the CVA `useExisting: forwardRef(() => Foo)` that may also add it).
    if (contextEmit.needsForwardRef) imports.add('forwardRef');
    // The injected value is a class member (`this.theme`) the template + methods
    // read. Field declarations are emitted as `theme = inject(rozieToken('k'));`.
    for (const field of contextEmit.injectFields) fieldLines.push(field);
  }

  // Phase 71 (r-keynav), extended Phase 77 (multi-root) — inline controller
  // class-body wiring. Gated on `opts.keynavPlans` being non-empty (the
  // overwhelming majority of components have no `r-keynav` root, SPEC §7.4
  // "no corpus rebless"). Mirrors the emitPortals/emitContext wiring shape
  // immediately above: field decls + ngAfterViewInit splice + import
  // registration + the shared needsDestroyRefField union. A SINGLE call
  // handles every resolved root (see `buildKeynavClassEmission`'s doc
  // comment for why the whole array is passed rather than looping here).
  let keynavRuntimeImportLine = '';
  if (opts.keynavPlans != null && opts.keynavPlans.length > 0) {
    const keynavEmission = buildKeynavClassEmission(opts.keynavPlans, ir, {
      collisionRenames: rewriteResult.collisionRenames,
      classMembers: rewriteResult.classMembers,
      signalMembers: rewriteResult.signalMembers,
    });
    for (const symName of keynavEmission.angularImports) imports.add(symName);
    for (const decl of keynavEmission.fieldDecls) fieldLines.push(decl);
    lifecycleAfterViewInitLines.push(...keynavEmission.afterViewInitLines);
    lifecycleConstructorLines.push(...keynavEmission.constructorLines);
    if (keynavEmission.needsDestroyRefField) {
      lifecycleNeedsDestroyRefField = true;
    }
    keynavRuntimeImportLine = `import { ${keynavEmission.runtimeImports.join(', ')} } from '@rozie/runtime-keynav-core';\n`;
  }

  // When at least one mount hook with paired cleanup landed in ngAfterViewInit,
  // hoist `private __rozieDestroyRef = inject(DestroyRef);` as a class field.
  // inject() is only valid in injection context (constructor body /
  // field initializer); cleanup callbacks run from ngAfterViewInit must call
  // `this.__rozieDestroyRef.onDestroy(...)` instead. `inject` and `DestroyRef`
  // are already on the imports list when ir.lifecycle is non-empty with cleanup
  // (see collectAngularImports).
  if (lifecycleNeedsDestroyRefField) {
    fieldLines.push('private __rozieDestroyRef = inject(DestroyRef);');
  }

  // 8b. Quick plan 260515-u2b — $watch lowers to effect(() => { (getter)(); (cb)(); }).
  // Angular signals' `effect()` is the equivalent of Svelte's $effect / Solid's
  // createEffect — it auto-tracks signal reads inside its body. We walk the
  // cloned Program to find top-level $watch calls; the bodies were already
  // rewritten by rewriteRozieIdentifiers (so `$props.open` → `this.open()` etc).
  // The `effect` symbol is already on the @angular/core import list when
  // lifecycle.update or watchers exist.
  const watcherConsumedIndices = new Set<number>();
  let watchIdx = 0;
  for (let i = 0; i < cloned.program.body.length; i++) {
    if (lifecyclePairing.consumedIndices.has(i)) continue;
    const stmt = cloned.program.body[i];
    if (!stmt || !t.isExpressionStatement(stmt)) continue;
    // ROZ-cast-blindness fix — unwrap through any TS wrapper before the
    // CallExpression check, so `$watch(...) as void` is still recognized.
    const expr = unwrapTsCast(stmt.expression);
    if (!t.isCallExpression(expr) || !t.isIdentifier(expr.callee)) continue;
    if (expr.callee.name !== '$watch') continue;
    const getterArg = expr.arguments[0];
    const cbArg = expr.arguments[1];
    if (
      !getterArg ||
      (!t.isArrowFunctionExpression(getterArg) && !t.isFunctionExpression(getterArg))
    ) {
      continue;
    }
    if (!cbArg || (!t.isArrowFunctionExpression(cbArg) && !t.isFunctionExpression(cbArg))) {
      continue;
    }
    watcherConsumedIndices.add(i);
    const getterCode = genCode(getterArg as t.Node);
    const cbCode = genCode(cbArg as t.Node);
    // Bind the getter's evaluated value as the callback's first argument so
    // user-authored `(v) => ...` params actually receive the new value at
    // invocation time. Without this the param is bound to `undefined` and
    // any `instance?.option('x', v)` writes a silent no-op.
    //
    // Only pass __watchVal when the callback declares a param to receive it —
    // passing an arg to a 0-param arrow is runtime-safe (JS drops extras) but
    // tsc flags TS2554 "Expected 0 arguments, but got 1". Conditional bind keeps
    // both `(v) => ...` and `() => ...` shapes type-clean. Matches Solid + Lit.
    const cbParamCount =
      t.isArrowFunctionExpression(cbArg) || t.isFunctionExpression(cbArg) ? cbArg.params.length : 0;
    const callArg = cbParamCount > 0 ? '__watchVal' : '';
    const idx = watchIdx++;
    const immediate = watchCallIsImmediate(expr);
    // Bug B fix (260519 linechart-watch-recreate) — the callback runs inside
    // `untracked(...)` (from @angular/core) so its reads — including transitive
    // ones via a helper call like `buildConfig()` reading `$props.data` — do
    // NOT join the watcher effect's dependency set. The getter is still invoked
    // in the tracking scope so its reads subscribe the effect; only those reads
    // define what re-runs the watcher — matching Vue's `watch(getter, cb)` and
    // Solid's untrack-wrapped $watch callback (commit e57df14).
    //
    // 260602-9lw — `$watch` is now LAZY by default on all six targets (REVERSES
    // the 260519 immediate-by-default contract). Angular's `effect()` runs once
    // initially to establish tracking — that initial run IS the eager fire. For
    // the default (`!immediate`) we make the skip EXPLICIT via a class-field
    // first-run flag read/written INSIDE `untracked(...)` (so it does not join
    // the effect's dependency set); the callback fires only on subsequent
    // changes. `{ immediate: true }` keeps today's eager shape.
    //
    // quick 261207-aqa (Z-3) — the user callback also runs OUTSIDE the Angular zone
    // (`runOutsideAngular`): a watch callback that drives an engine (e.g. `easeTo` on a
    // `zoom` change) otherwise starts a zone-tracked rAF chain that ticks change detection
    // on every frame of the animation. The getter keeps tracking in the effect scope, and the
    // `__rozieWatchInitial_*` guard stays outside the wrapper.
    if (immediate) {
      lifecycleConstructorLines.push(
        `effect(() => { const __watchVal = (${getterCode})(); untracked(() => this.__rozieNgZone.runOutsideAngular(() => (${cbCode})(${callArg}))); });`,
      );
    } else {
      const flag = `__rozieWatchInitial_${idx}`;
      fieldLines.push(`private ${flag} = true;`);
      lifecycleConstructorLines.push(
        `effect(() => { const __watchVal = (${getterCode})(); untracked(() => { if (this.${flag}) { this.${flag} = false; return; } this.__rozieNgZone.runOutsideAngular(() => (${cbCode})(${callArg})); }); });`,
      );
    }
  }
  // Ensure `effect` is on the @angular/core import list when at least one
  // watcher exists (covers the case where the IR has no $onUpdate hook).
  // `untracked` is paired with `effect` for the Bug B $watch callback wrap.
  if (ir.watchers.length > 0) {
    imports.add('effect');
    imports.add('untracked');
  }

  // 9. Build residual user-script body — methods/arrows go at CLASS level
  //    (so they're invokable via `this.name(...)`); top-level statements
  //    (console.log, expression-statements) go in the constructor body.
  const classMethodLines: string[] = [];
  // Typed public surface P1 — class-property type annotation (`: (to: number) => void`)
  // for an `$expose`d verb, from the shared core rule (`exposedVerbSurface`):
  // a signature ⇒ it; an author-typed implementation ⇒ none (its own types are
  // the surface); an untyped verb of an opt-in component ⇒
  // `(...args: any[]) => any`. '' otherwise.
  const exposedAnnotation = (name: string): string => {
    const sig = exposedVerbSurface(ir, name);
    return sig ? `: ${genCode(exposeSignatureAnnotation(sig).typeAnnotation)}` : '';
  };
  const constructorExpressionLines: string[] = [];
  // Collect the raw t.Statement nodes for user residual constructor expressions
  // so we can generate a single-program source map (for devtools line accuracy).
  const residualStmts: t.Statement[] = [];

  // Quick task 260830-j53 — printed-comment ledger for the class-body lift.
  // Every class member below is emitted as a hand-built STRING
  // (`genCode(d.init)` / `genCode(d)` / a rebuilt arrow), none of which carries
  // the STATEMENT's own comments, so an author's documentation on a promoted
  // declaration was dropped outright (1370 comments across the Angular corpus).
  //
  // Keyed on comment OBJECT IDENTITY, never offsets: a `.rzts` partial is parsed
  // as its own file and its offsets collide with unrelated host comments.
  //
  // Angular has THREE printers over one statement list — this loop's strings,
  // the module-level import block, and the single `generate(t.program(
  // residualStmts))` below — each with its own dedup set. The ledger spans them:
  // seeded from what the import block actually emitted, and UNCLAIMING (below)
  // whenever a statement turns out to produce no class member, so the residual
  // program's own printing still stands and nothing is lost.
  const printedComments = new WeakSet<t.Comment>();
  const renderOneComment = (c: t.Comment): string =>
    c.type === 'CommentLine' ? `//${c.value}` : `/*${c.value}*/`;
  for (const node of userImportNodes) {
    for (const c of [...(node.leadingComments ?? []), ...(node.trailingComments ?? [])]) {
      if (userImports.includes(renderOneComment(c))) printedComments.add(c);
    }
  }
  // Render a statement WITHOUT its own comments — the ledger above owns them and
  // prints them exactly once. Passing the node through verbatim would print them
  // a SECOND time, since @babel/generator has its own dedup set that cannot see
  // the ledger (measured: 155 duplicates corpus-wide before this).
  const genCodeCommentFree = (stmt: t.Statement): string =>
    genCode({ ...stmt, leadingComments: [], trailingComments: [] } as t.Statement);
  const takeUnprintedComments = (comments: readonly t.Comment[] | null | undefined): t.Comment[] => {
    if (!comments || comments.length === 0) return [];
    const fresh: t.Comment[] = [];
    for (const c of comments) {
      if (printedComments.has(c)) continue;
      printedComments.add(c);
      fresh.push(c);
    }
    return fresh;
  };

  let pendingComments: { claimed: t.Comment[]; atMethod: number; atCtor: number } | null = null;
  const flushPendingComments = (): void => {
    if (pendingComments === null) return;
    const { claimed, atMethod, atCtor } = pendingComments;
    pendingComments = null;
    if (claimed.length === 0) return;
    const text = claimed.map(renderOneComment).join('\n');
    // A statement lands in exactly one of the two emitted arrays. Both are
    // hand-built strings whose nodes are generated comment-free (see the
    // constructor pushes below), so the ledger is the ONLY printer for either.
    if (classMethodLines.length > atMethod) {
      classMethodLines[atMethod] = `${text}\n${classMethodLines[atMethod]}`;
      return;
    }
    if (constructorExpressionLines.length > atCtor) {
      constructorExpressionLines[atCtor] = `${text}\n${constructorExpressionLines[atCtor]}`;
      return;
    }
    // Produced no output at all (consumed by another pass — a $computed, a
    // lifecycle hook, a $provide directive). UNCLAIM so any other printer still
    // renders them: claiming without emitting is how a ledger silently DROPS
    // comments, which is strictly worse than double-printing.
    for (const c of claimed) printedComments.delete(c);
  };

  let prevLiftedStmt: t.Statement | null = null;
  for (let i = 0; i < cloned.program.body.length; i++) {
    if (lifecyclePairing.consumedIndices.has(i)) continue;
    // Quick plan 260515-u2b — $watch lines emitted into constructor above.
    if (watcherConsumedIndices.has(i)) continue;
    const stmt = cloned.program.body[i]!;

    // Claim the PREVIOUS statement's still-unclaimed trailing comments and this
    // statement's own leading comments, rendered ABOVE this member. Looking back
    // is what makes an inline host and a `.rzts` partial-inlined host agree:
    // inline, one parse gives the same comment object to prev-as-trailing and
    // this-as-leading; across a splice boundary the successor comes from a
    // DIFFERENT parse with nothing attached, so the comment exists ONLY on the
    // previous statement's trailing side.
    flushPendingComments();
    pendingComments = {
      claimed: [
        ...(prevLiftedStmt === null ? [] : takeUnprintedComments(prevLiftedStmt.trailingComments)),
        ...takeUnprintedComments(stmt.leadingComments),
      ],
      atMethod: classMethodLines.length,
      atCtor: constructorExpressionLines.length,
    };
    prevLiftedStmt = stmt;

    // Skip $computed VariableDeclarations (consumed above).
    // ROZ-cast-blindness fix — `d.init` unwraps through any TS wrapper before
    // the CallExpression check, so a cast-typed `$computed` is stripped too
    // (its `computed(...)` class-field re-emit already carries the cast).
    if (t.isVariableDeclaration(stmt)) {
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
      // directives consumed via ir.injects and re-emitted by emitContext as a
      // `x = inject(rozieToken('k'));` class field. Strip them from the residual
      // body so the bare `$inject` identifier never leaks as an undefined ref.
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

      // For each declarator that's an arrow/function-expression, emit as a
      // class-level arrow field. Other declarators (e.g., let/const with
      // primitive values) go to the constructor body.
      for (const d of stmt.declarations) {
        if (!t.isIdentifier(d.id) || !d.init) {
          // Multi-declarator non-identifier — fall back to constructor.
          // Comment-free: this array is ledger-owned (see `flushPendingComments`).
          constructorExpressionLines.push(genCodeCommentFree(stmt));
          residualStmts.push(stmt);
          break;
        }
        if (t.isArrowFunctionExpression(d.init) || t.isFunctionExpression(d.init)) {
          // Emit as class-level arrow field. WR-01 ROOT CAUSE 2: a declarator
          // type annotation (`const f: (e: MouseEvent) => void = …`) must
          // survive onto the class field — `${d.id.name} = …` alone drops it.
          // Re-emit it as `f: (e: MouseEvent) => void = …`. When that
          // annotation is a genuine FUNCTION type, the arrow's params are
          // contextually typed by it, so do NOT `annotateUntypedParams` — a
          // `: any` fill would override the author's types (and core's
          // typeNeutralizeScript already left them bare for this shape).
          // Otherwise (Bug 2 path, including a non-function declarator
          // annotation) annotate un-typed params with `: any` so the lifted
          // field typechecks under `strict`.
          const declTypeSuffix = renderDeclaratorTypeSuffix(d.id);
          if (!declaratorHasFunctionType(d.id)) {
            annotateUntypedParams(d.init.params);
          }
          // A `function` expression becomes an arrow field so the rewritten
          // `this.…` reads are lexical (core functionExpressionAsArrow).
          const arrowCode = genCode(
            t.isFunctionExpression(d.init) ? (functionExpressionAsArrow(d.init) ?? d.init) : d.init,
          );
          const exposedSuffix =
            declTypeSuffix === '' ? exposedAnnotation(d.id.name) : declTypeSuffix;
          classMethodLines.push(`${d.id.name}${exposedSuffix} = ${arrowCode};`);
        } else {
          // Primitive / other init — emit as class-level field too. Class fields
          // initialized at field declaration time match user intent ("this is
          // module-level state"). genCode the whole declarator (not just the
          // init) so a `: any` annotation added by typeNeutralizeScript — e.g.
          // `let editor = null` → `editor: any = null` — survives onto the
          // field; without it the field is typed `null` and every reassignment
          // (`this.editor = new Editor()`) is TS2322.
          classMethodLines.push(`${genCode(d)};`);
        }
      }
      continue;
    }

    // FunctionDeclaration → class method.
    if (t.isFunctionDeclaration(stmt) && stmt.id) {
      // Convert `function foo() {...}` → arrow class field. Bug 2: annotate
      // un-typed params with `: any` so the lifted field typechecks under
      // `strict`.
      annotateUntypedParams(stmt.params);
      const arrow = t.arrowFunctionExpression(stmt.params, stmt.body, stmt.async ?? false);
      // Phase 9 Plan 09-04 (RESEARCH Pitfall 3) — `t.arrowFunctionExpression`
      // does NOT carry over a `FunctionDeclaration`'s author `returnType` /
      // `typeParameters`. For a `<script lang="ts">` `function describe(x):
      // string {…}` the `: string` return annotation would be silently
      // dropped from the lifted class field. Re-attach both so author types
      // survive verbatim. `?? null` because a `FunctionDeclaration` carries
      // these as `… | null | undefined` while an `ArrowFunctionExpression`'s
      // fields are `… | null` (no `undefined` under `exactOptionalPropertyTypes`);
      // for an untyped function both are absent, so the result is `null` —
      // no emit change.
      arrow.returnType = stmt.returnType ?? null;
      arrow.typeParameters = stmt.typeParameters ?? null;
      const fnCode = genCode(arrow);
      classMethodLines.push(`${stmt.id.name}${exposedAnnotation(stmt.id.name)} = ${fnCode};`);
      continue;
    }

    // ClassDeclaration → hoist to MODULE scope (before the @Component class).
    // The Angular emitter would otherwise land the declaration in the
    // constructor body via the catch-all `else` below, which means lifecycle
    // methods (`ngAfterViewInit`, etc.) can't see the class — the
    // constructor's scope ends as soon as the constructor returns. Piggyback
    // on the shell's `interfaceDecls` slot, which already lands between
    // `importLines` and the `@Component` decorator.
    //
    // Required for inline-engine wrappers like examples/PortalList.rozie that
    // declare a tiny vanilla-JS class in `<script>` and reference it from
    // `$onMount`. Mirrors the natural shape every other target gets for free
    // (Vue/React/Svelte/Solid/Lit emit class declarations into the same
    // scope as the lifecycle hook bodies).
    if (t.isClassDeclaration(stmt) && stmt.id) {
      // NOT ledger-owned: `interfaceDecls` is a third array `flushPendingComments`
      // does not inspect, so it finds no target, UNCLAIMS, and this `genCode`
      // prints the comments itself — exactly once.
      interfaceDecls.push(genCode(stmt));
      continue;
    }

    // ExpressionStatements (console.log, $emit calls, etc.) → constructor body.
    if (t.isExpressionStatement(stmt)) {
      // Phase 21 (REQ-7) — a top-level `$expose({...})` call is a COMPILE-TIME
      // directive consumed via `ir.expose`. Angular re-emits the named user
      // functions as public class methods (Section 9 lifting); the `$expose(...)`
      // CALL itself must be STRIPPED here, not lifted into the constructor —
      // otherwise it leaks as an undefined-`$expose` runtime reference (mirrors
      // the Vue/React residual-body strip). Skip ONLY the top-level call form.
      // ROZ-cast-blindness fix — unwrap through any TS wrapper before the
      // CallExpression check, so e.g. `($expose({...}) as unknown)` /
      // `($provide(...) as void)` is still recognized as the sigil and stripped.
      const callExpr = unwrapTsCast(stmt.expression);
      if (
        t.isCallExpression(callExpr) &&
        t.isIdentifier(callExpr.callee) &&
        callExpr.callee.name === '$expose'
      ) {
        continue;
      }
      // Phase 36 — a top-level `$provide('k', v)` call is a COMPILE-TIME
      // directive consumed via `ir.provides` and re-emitted by emitContext as a
      // `@Component({ providers: [...] })` entry. Strip the call here so the bare
      // `$provide` ref never leaks into the constructor as an undefined runtime
      // reference (mirrors the Vue/Svelte residual-body strip).
      if (
        t.isCallExpression(callExpr) &&
        t.isIdentifier(callExpr.callee) &&
        callExpr.callee.name === '$provide'
      ) {
        continue;
      }
      // Already filtered $onMount/$onUnmount/$onUpdate above (consumed).
      // Remaining ExpressionStatements: e.g., `console.log("hello from rozie")`.
      constructorExpressionLines.push(genCodeCommentFree(stmt));
      residualStmts.push(stmt);
      continue;
    }

    // Fallback: emit verbatim into constructor.
    constructorExpressionLines.push(genCodeCommentFree(stmt));
    residualStmts.push(stmt);
  }
  // The LAST statement's claimed comments have no following iteration to flush
  // them. Without this they are claimed and then silently dropped — which is
  // exactly how a commented declaration written last in the `<script>` lost its
  // documentation (caught by the prohibition-4b baseline hand-diff, not by any
  // automated gate).
  flushPendingComments();

  // 10. Assemble the constructor body.
  // Order:
  //   inject(Renderer2) / inject(DestroyRef) consts (only if needed)
  //   user residual top-level statements (console.log etc.)
  //   lifecycle hook calls (paired-cleanup form)
  //   listener effect blocks (Plan 05-04a Task 3 splices in)
  const constructorBodyLines: string[] = [];

  // Note: we do NOT preemptively inject Renderer2/DestroyRef here — the
  // listener emitter (Task 3) will splice its own `inject(Renderer2)` / `inject(DestroyRef)`
  // lines into the constructor as needed. For lifecycle-only components,
  // `inject(DestroyRef).onDestroy(...)` calls are inlined directly.

  for (const line of constructorExpressionLines) {
    constructorBodyLines.push(line);
  }
  for (const line of lifecycleConstructorLines) {
    constructorBodyLines.push(line);
  }

  // 11. Build the final class body.
  const classBodyParts: string[] = [];
  if (fieldLines.length > 0) {
    classBodyParts.push(fieldLines.join('\n'));
  }
  if (constructorBodyLines.length > 0) {
    const indented = constructorBodyLines
      .map((l) => indentCode(l))
      .join('\n');
    classBodyParts.push(`constructor() {\n${indented}\n}`);
  }
  // Quick task 260818-okc — the retimed empty-fill-map guard for a mixed
  // producer, emitted BEFORE `ngAfterViewInit()` so the class reads in
  // lifecycle order. No `implements AfterContentInit` clause — Angular
  // invokes the hook duck-typed, following the existing `ngAfterViewInit`
  // precedent (no `implements AfterViewInit` clause either).
  if (lifecycleAfterContentInitLines.length > 0) {
    const indented = lifecycleAfterContentInitLines
      .map((l) => indentCode(l))
      .join('\n');
    classBodyParts.push(`ngAfterContentInit() {\n${indented}\n}`);
  }
  if (lifecycleAfterViewInitLines.length > 0) {
    const indented = lifecycleAfterViewInitLines
      .map((l) => indentCode(l))
      .join('\n');
    classBodyParts.push(`ngAfterViewInit() {\n${indented}\n}`);
  }
  if (lifecycleAfterViewCheckedLines.length > 0) {
    const indented = lifecycleAfterViewCheckedLines
      .map((l) => indentCode(l))
      .join('\n');
    classBodyParts.push(`ngAfterViewChecked() {\n${indented}\n}`);
  }
  if (computedLines.length > 0) {
    classBodyParts.push(computedLines.join('\n'));
  }
  if (classMethodLines.length > 0) {
    classBodyParts.push(classMethodLines.join('\n'));
  }

  // Phase 23 — auto-CVA static class shape, gated on the single cvaModelProp.
  // Null (zero/≥2 model props OR cva:false) → nothing appended → byte-identical
  // to the pre-CVA output. The dynamic write-site/disabled-read hookup is Plan 03.
  if (opts.cvaModelProp != null) {
    classBodyParts.push(buildCvaClassShape(opts.cvaModelProp));
  }

  // ngTemplateContextGuard static method (only if slots present).
  const guardMethod = buildNgTemplateContextGuard(ir.name, ir.slots);
  if (guardMethod) {
    classBodyParts.push(guardMethod);
  }

  const classBody = classBodyParts.join('\n\n');

  // Phase 06.1 P2: generate a single-program source map for the user-authored
  // constructor-expression statements. This lets devtools resolve
  // `console.log("hello from rozie")` back to its original .rozie line.
  // We only generate when residualStmts is non-empty and a filename was provided.
  let scriptMap: EncodedSourceMap | null = null;
  if (residualStmts.length > 0 && opts.filename !== undefined) {
    const sourceFileName = opts.filename;
    const genResult = generate(t.file(t.program(residualStmts)), {
      ...GEN_OPTS_MAP,
      sourceFileName,
    });
    if (genResult.map) {
      scriptMap = genResult.map as EncodedSourceMap;
    }
  }

  // Compute the number of lines in the class body BEFORE the user-authored
  // constructor-expression statements. This is:
  //   - lines from field declarations (one per field entry)
  //   - 1 blank separator line (if fields exist, from '\n\n' join)
  //   - 1 line for `constructor() {` header
  // buildShell will add the lines before the class body in the full output.
  const fieldLineCount = fieldLines.length;
  // The class body text before the constructor body content looks like:
  //   <field1>\n<field2>\n...<fieldN>\n\nconstructor() {\n
  // fieldLineCount lines + 1 blank (if fields > 0) + 1 for constructor header
  const preambleSectionLines = fieldLineCount + (fieldLineCount > 0 ? 1 : 0) + 1;

  return {
    portalTemplateAppend: portalsEmit.templateAppend,
    classBody,
    imports,
    interfaceDecls,
    userImports,
    valueImportNames,
    scriptMap,
    preambleSectionLines,
    contextProviderEntries,
    needsRozieTokenHelper: contextEmit.needsTokenHelper,
    keynavRuntimeImportLine,
    diagnostics,
  };
}
