/**
 * rewriteTemplateExpression — Phase 5 Plan 05-04a Task 2 (Angular target).
 *
 * Renders a Babel Expression as an Angular-template-friendly string. Mirrors
 * rewriteRozieIdentifiers but operates on a single Expression. Same rewrites
 * as the script-side path because Angular's template surface uses `this.x()`
 * signal-call shape just like the script body — well, actually Angular
 * templates don't need `this.` prefix (templates implicitly bind to component
 * instance), so signal accessors become `x()` not `this.x()`.
 *
 * EXCEPTION — `$refs.X` keeps `this.`: every `ref="X"` is also the template
 * reference variable `#X`, which shadows the same-named `viewChild` member
 * inside the template, so the read must be `this.X()`. When the ref is the
 * object of a member access/call it also gets the `<script>` path's `!`
 * (`this.X()!.verb()`, `this.X()!.nativeElement.focus()`): `viewChild<T>()` is
 * `T | undefined`, and strict template type-checking rejects the bare access.
 *
 *   - `$props.value`  (model)     → `value()`     (signal call, no `this.`)
 *   - `$props.step`   (non-model) → `step()`
 *   - `$data.hovering`            → `hovering()`
 *   - `$refs.dialogEl`            → `this.dialogEl()?.nativeElement` (DOM-element ref)
 *   - `$refs.tbl` (composed ref)  → `this.tbl()` (component instance — NO `.nativeElement`,
 *                                   so `$expose`d verbs resolve; see componentRefs.ts)
 *   - `$slots.foo`                → `fooTpl` (TemplateRef ref check is `!!fooTpl`)
 *   - `$emit('foo', x)`           → `foo.emit(x)` (no `this.` prefix in template)
 *
 * EXCEPT for `@for` track-expression context: do NOT prefix loop variable
 * with anything (e.g., `track item.id` should NOT become `track this.item.id`).
 * Loop-local bindings shadow the component instance.
 *
 * Inputs are deep-cloned BEFORE traversal so the IR's referential preservation
 * (IR-04) is never violated.
 *
 * @experimental — shape may change before v1.0
 */

import type { GeneratorOptions } from '@babel/generator';
import _generate from '@babel/generator';
import _traverse from '@babel/traverse';
import type { NodePath } from '@babel/traverse';
import * as t from '@babel/types';
import type { IRComponent } from '@rozie/core';
import { narrowPathOf } from '../../../../core/src/codegen/narrowGate.js';
import { hasKeyedFillIntake } from '../emit/refineSlotTypes.js';
import { buildSlotsMerge } from './buildSlotsMerge.js';
import { collectComponentRefTypes } from './componentRefs.js';
import { lowerClassSelectorCall } from './lowerClassSelectorCall.js';
import { collectUserMethodNames } from './rewriteScript.js';
import { sanitizeEventName } from './sanitizeEventName.js';

// CJS interop normalization (Phase 2 D-T-2-01-04 pattern).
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

const GEN_OPTS: GeneratorOptions = { retainLines: false, compact: false };

function flattenInlineCode(code: string): string {
  return code
    .replace(/\s*\n\s*/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

// Phase 80 Plan 14 (D-10) — the local two-tier `buildSlotsMerge` that used
// to live here is DELETED. The shared, three-tier-capable builder now lives
// in `./buildSlotsMerge.js` and is imported above; see its doc comment for
// the full tier-order contract and why extraction (not a fourth in-place
// widening) was required.

/**
 * Build `name.set(rhs)` for a plain `=`, or `name.set(name() OP rhs)` for
 * compound operators. Used when rewriting template-context AssignmentExpressions
 * targeting signal-typed members.
 */
function buildTemplateSetterCall(
  signalName: string,
  operator: string,
  rhs: t.Expression,
  compoundOpMap: Record<string, t.BinaryExpression['operator']>,
): t.CallExpression {
  const setterCallee = t.memberExpression(t.identifier(signalName), t.identifier('set'));
  if (operator === '=') {
    return t.callExpression(setterCallee, [rhs]);
  }
  const binOp = compoundOpMap[operator];
  if (!binOp) {
    return t.callExpression(setterCallee, [rhs]);
  }
  const innerRead = t.callExpression(t.identifier(signalName), []);
  return t.callExpression(setterCallee, [t.binaryExpression(binOp, innerRead, rhs)]);
}

/**
 * Phase 23 (angular-cva-forms-integration) — the value handed to `__rozieCvaOnChange(...)` from a
 * TEMPLATE-context model write: the model's value AFTER the write, read back with the template
 * signal-call shape (`name()`, no `this.`). quick 261207-aqa — rebuilding it from the rhs
 * evaluated the rhs twice (see rewriteScript.ts:buildCvaNewValueExpr).
 */
function buildTemplateCvaNewValue(signalName: string): t.Expression {
  return t.callExpression(t.identifier(signalName), []);
}

export interface RewriteTemplateOpts {
  /**
   * Names of identifiers that are loop-local bindings within this expression's
   * context (e.g., `item` in `r-for="item in items"`). Bare identifier
   * references matching these names are NOT rewritten — they shadow component
   * members.
   */
  loopBindings?: ReadonlySet<string> | undefined;
  /**
   * Collision-renames from rewriteScript (e.g., `close` → `_close`). When the
   * template references a renamed user method, rewrite the bare identifier
   * accordingly. Output fields (e.g., emit `close = output()`) keep their bare
   * names — only user methods that collided are renamed.
   */
  collisionRenames?: ReadonlyMap<string, string> | undefined;
  /**
   * When true, emit class-body-scoped references (`this.X()` instead of `X()`,
   * `this.headerTpl` instead of `headerTpl`). Used when the rewritten expression
   * is interpolated into a class-body context — e.g., the dynamic-slot `templates`
   * getter — where Angular's template-scope auto-resolution does not apply.
   * Default false (template-binding context).
   */
  prefixThis?: boolean;
  /**
   * Spike-012 R4 — when true, the rewritten expression is spliced into a REAL TS
   * position (a `.debounce`/`.throttle` class-field IIFE), NOT the template
   * string. There a TS `as` cast / `!` is VALID and Angular's `$any()` template
   * built-in is undefined, so the TS-type-syntax lowering (`as` → `$any`, `!` →
   * drop) is SUPPRESSED. Default false (template-string context — lower them).
   */
  scriptContext?: boolean;
  /**
   * Phase 23 (angular-cva-forms-integration) — the single CVA model prop name
   * (or null when the component is not CVA-receiving). When non-null, a template
   * model-write to this prop (`@input="$model.value = x"`) additionally emits
   * `this.__rozieCvaOnChange(<newValue>)` (Task 1). When undefined (the default
   * for direct callers/tests), the rewrite is byte-identical to the pre-CVA path
   * — emitAngular threads the RESOLVED gate (honoring `cva:false`).
   */
  cvaModelProp?: string | null | undefined;
  /**
   * Phase 23 — Task 2: when true, a template read of `$props.disabled` lowers to
   * `(disabled() || this.__rozieCvaDisabled())`. Set only when the component is
   * CVA-receiving AND declares a `disabled` prop.
   */
  cvaMergeDisabled?: boolean | undefined;
  /**
   * SN-1 parity (quick 261019-ti9, add-on G) — dotted component-state paths
   * (`$props.label`, `$data.picked.child`, `sel`; `$model` normalized to
   * `$props`) that an enclosing `@if` branch has tested non-nullish. Angular
   * signal reads lower to calls (`picked()`), which TypeScript never narrows, so
   * `@if (picked()) { picked().name }` is TS2531 under `strictTemplates`. A read
   * of an entry path in a position that NEEDS the narrowing (the object of a
   * member access, a call callee / argument, or — with `nonNullTop` — the whole
   * expression) is wrapped in a non-null assertion, `picked()!.name`. The `!` is
   * type-only (the template compiler erases it), so runtime is unchanged. The
   * template parser accepts it (ngc strictTemplates verified). Undefined / empty
   * is the byte-identical back-compat path.
   */
  nonNullReads?: ReadonlySet<string> | undefined;
  /**
   * With `nonNullReads`: also treat the WHOLE expression as a needs-narrowing
   * position. Set for a `[prop]` binding on a composed child component, whose
   * declared input type is checked against the bound value under strictTemplates.
   */
  nonNullTop?: boolean | undefined;
}

/**
 * Phase 18 (Req 2) — return a CLONE of `expr` with the producer-side
 * two-way-write sigil `$model` renamed to `$props` on every member-expression
 * object. Never mutates the input (IR-04 referential preservation). `$model` is
 * model-only by contract (Wave 1 rejected non-model/non-existent before
 * lowering) and always a member-expression object (D-03), so the rename routes
 * the read/write through the IDENTICAL `$props.<modelProp>` Angular lowering →
 * byte-identical emit. Reuse, not reimplement (SPEC Req 2).
 */
function normalizeTemplateModelAccessor(expr: t.Expression): t.Expression {
  const clone = t.cloneNode(expr, true, false);
  const wrapper = t.file(t.program([t.expressionStatement(clone)]));
  traverse(wrapper, {
    MemberExpression(path) {
      const obj = path.node.object;
      if (t.isIdentifier(obj) && obj.name === '$model') obj.name = '$props';
    },
    OptionalMemberExpression(path) {
      const obj = path.node.object;
      if (t.isIdentifier(obj) && obj.name === '$model') obj.name = '$props';
    },
  });
  return clone;
}

/**
 * Render a Babel Expression as an Angular-template-friendly string.
 */
export function rewriteTemplateExpression(
  expr: t.Expression,
  ir: IRComponent,
  opts: RewriteTemplateOpts = {},
): string {
  const cloned = t.cloneNode(expr, true, false);
  const loopBindings = opts.loopBindings ?? new Set<string>();
  const collisionRenames = opts.collisionRenames ?? new Map<string, string>();
  const prefixThis = opts.prefixThis ?? false;
  const scriptContext = opts.scriptContext ?? false;
  const cvaModelProp = opts.cvaModelProp ?? null;
  const cvaMergeDisabled = opts.cvaMergeDisabled ?? false;
  const mkRef = (name: string): t.Expression =>
    prefixThis ? t.memberExpression(t.thisExpression(), t.identifier(name)) : t.identifier(name);
  // `$refs.X` reads ALWAYS qualify with `this.`, in template context too. Every
  // `ref="X"` is emitted twice: as the template reference variable `#X` and as
  // the class member `X = viewChild(...)`. In an Angular template a template
  // variable shadows a same-named component member, so a bare `X()` called the
  // `#X` variable (the child instance / DOM element) and threw at runtime.
  // Angular resolves an explicit `this.X` on the root component context and
  // skips the template-scope lookup, so `this.X()` always reaches the signal.
  const mkRefMember = (name: string): t.Expression =>
    t.memberExpression(t.thisExpression(), t.identifier(name));

  const modelProps = new Set(ir.props.filter((p) => p.isModel).map((p) => p.name));
  const nonModelProps = new Set(ir.props.filter((p) => !p.isModel).map((p) => p.name));
  const dataNames = new Set(ir.state.map((s) => s.name));
  const refNames = new Set(ir.refs.map((r) => r.name));
  // Finding §3.2 (data-table-super-crosstarget-findings.md) — a ref on a
  // CHILD COMPONENT lowers to the COMPONENT INSTANCE (`X()`), NOT the host
  // `ElementRef` (`X()?.nativeElement`) — the instance carries the $expose
  // methods; the host DOM node does not. Same classification the <script>-body
  // path already uses (rewriteScript.ts, Phase 66) — reused here so this
  // SEPARATE inline-template-expression lowering path agrees.
  const componentRefNames = new Set(collectComponentRefTypes(ir).keys());
  // Is this `$refs.X` read the OBJECT of a non-optional member access
  // (`$refs.X.verb()`, `$refs.X.value = …`)? Then the `viewChild` read needs the
  // `<script>` path's `!`; `$refs.X?.verb()` and bare reads keep the plain shape.
  const isRefMemberObject = (path: NodePath<t.Node>): boolean => {
    const parent = path.parent;
    if (t.isMemberExpression(parent)) return parent.object === path.node;
    if (t.isOptionalMemberExpression(parent)) return parent.object === path.node && !parent.optional;
    return false;
  };
  const lowerTemplateRef = (name: string, memberObject: boolean): t.Expression => {
    const refCall = t.callExpression(mkRefMember(name), []);
    if (componentRefNames.has(name)) return memberObject ? t.tsNonNullExpression(refCall) : refCall;
    return memberObject
      ? t.memberExpression(t.tsNonNullExpression(refCall), t.identifier('nativeElement'))
      : t.optionalMemberExpression(refCall, t.identifier('nativeElement'), false, true);
  };
  const slotNames = new Set(ir.slots.map((s) => (s.name === '' ? '' : s.name)));
  const computedNames = new Set(ir.computed.map((c) => c.name));

  // Bare identifier names that, when referenced in template expressions in
  // READ position (not call/lvalue), need a `()` invocation (signal-call).
  const signalIdentifiers = new Set<string>([
    ...modelProps,
    ...nonModelProps,
    ...dataNames,
    ...refNames,
    ...computedNames,
  ]);

  // Quick 260717-8zb (Task 2 Item 2) — a bare top-level `<script>` HELPER
  // reference (a plain function/const, NOT a signal-backed prop/data/ref/
  // computed) needs a `this.` qualification ONLY in `prefixThis: true`
  // contexts (a synthesized class-body getter — REAL TypeScript class-body
  // code, not an Angular template; Angular's implicit-this template
  // auto-resolution does not apply there). In ordinary template-string
  // context (`prefixThis: false`) Angular's own template compiler already
  // resolves a bare helper call against the component instance, so this set
  // is intentionally EMPTY (and never computed) when `prefixThis` is false —
  // zero-cost and zero-drift on the overwhelming majority of call sites.
  // Signal-identifier names are excluded to avoid overlapping the `()`-wrap
  // branch below with a plain `this.`-wrap.
  // Defensive: some test fixtures build a partial IRComponent without a real
  // `setupBody.scriptProgram` (cast through `as unknown as IRComponent`) —
  // treat a missing script program as "no helper names" rather than throwing.
  const scriptProgram = ir.setupBody?.scriptProgram;
  const helperIdentifiers: ReadonlySet<string> =
    prefixThis && scriptProgram
      ? new Set(
          [...collectUserMethodNames(scriptProgram)].filter((name) => !signalIdentifiers.has(name)),
        )
      : new Set();

  // Spike-012 R5 (C3a) — identifiers the AssignmentExpression visitor synthesises
  // as a SETTER TARGET (`X` in `X.set(...)`). After a write is lowered we let the
  // traversal descend into the replaced node so the RHS's own `$data`/`$props`/
  // `$refs` reads get lowered too — but the setter-target `X` must NOT be wrapped
  // to `X()` by the Identifier visitor. Preserved here so it stays bare.
  const preserveIdents = new WeakSet<t.Node>();
  const preserveSetterTarget = (setter: t.CallExpression): void => {
    const callee = setter.callee;
    if (t.isMemberExpression(callee) && t.isIdentifier(callee.object)) {
      preserveIdents.add(callee.object);
    }
  };

  const wrapper = t.file(t.program([t.expressionStatement(cloned)]));

  // Phase 18 (Req 2) — producer-side two-way-write sigil `$model.X` in template
  // event handlers (`@click="$model.open = false"`) and bindings. Normalize the
  // accessor `$model` → `$props` before the main traversal so every downstream
  // write/read site routes through the IDENTICAL `$props.<modelProp>` Angular
  // lowering → same signal setter/getter, byte-identical emit.
  traverse(wrapper, {
    MemberExpression(path) {
      const obj = path.node.object;
      if (t.isIdentifier(obj) && obj.name === '$model') obj.name = '$props';
    },
    OptionalMemberExpression(path) {
      const obj = path.node.object;
      if (t.isIdentifier(obj) && obj.name === '$model') obj.name = '$props';
    },
    // Spike-012 R4 — Angular's template expression language has NO TS `as` cast
    // or `!` non-null assertion (its parser errors on them). Now that a template
    // expression can carry TS type-syntax (core two-pass parse lets `$event.x as
    // T` survive instead of collapsing to `undefined`), lower it for Angular:
    //   `X as T` → `$any(X)`  (Angular's built-in template cast — always parses
    //             and typechecks; a bare strip to `X` would fail Angular's strict
    //             template check for e.g. `$event.currentTarget.value`)
    //   `X!`     → `X`        (drop the non-null assertion)
    // ONLY in genuine TEMPLATE-STRING context (`!scriptContext`). The debounce/
    // throttle hoist reuses this rewriter to build a `this.`-prefixed class-field
    // IIFE (real TS, `as` valid, `$any` undefined) and passes scriptContext:true
    // to leave the TS type-syntax intact there.
    // Done in THIS pre-pass so the strip runs BEFORE the AssignmentExpression
    // lowering reuses `node.right` (babel skips re-visiting a reused node after
    // replaceWith, so an `as` in a `@click="$data.x = (y as T)"` RHS would
    // otherwise survive).
    TSAsExpression(path) {
      if (scriptContext) return; // hoisted TS field — `as` is valid here.
      path.replaceWith(t.callExpression(t.identifier('$any'), [path.node.expression]));
    },
    TSNonNullExpression(path) {
      if (scriptContext) return;
      path.replaceWith(path.node.expression);
    },
  });

  // SN-1 parity (add-on G) — assert the tested component-state value non-null at
  // the positions that need it. Runs AFTER the pre-pass above (whose
  // TSNonNullExpression visitor drops AUTHORED `!`), so the synthesized
  // assertions survive; the main lowering below then rewrites the wrapped
  // `$data.picked` to `picked()` inside the assertion.
  const nonNullReads = opts.nonNullReads;
  if (!scriptContext && nonNullReads !== undefined && nonNullReads.size > 0) {
    const needsNarrowing = (path: NodePath<t.MemberExpression | t.Identifier>): boolean => {
      const parent = path.parent;
      const node = path.node;
      if (t.isExpressionStatement(parent)) return opts.nonNullTop === true;
      if (t.isMemberExpression(parent) && parent.object === node) return true;
      if (t.isOptionalMemberExpression(parent) && parent.object === node && !parent.optional) {
        return true;
      }
      if (
        (t.isCallExpression(parent) || t.isOptionalCallExpression(parent)) &&
        (parent.callee === node || (parent.arguments as t.Node[]).includes(node))
      ) {
        return true;
      }
      if (t.isNewExpression(parent) && (parent.arguments as t.Node[]).includes(node)) return true;
      return false;
    };
    const trySubstitute = (path: NodePath<t.MemberExpression | t.Identifier>): void => {
      const node = path.node;
      const p = narrowPathOf(node);
      if (p === null || !nonNullReads.has(p)) return;
      const parent = path.parent;
      // A write / update target is never a read.
      if (t.isAssignmentExpression(parent) && parent.left === node) return;
      if (t.isUpdateExpression(parent) && parent.argument === node) return;
      if (t.isIdentifier(node)) {
        // A loop binding shadows a `$computed` root; a property key is a name.
        if (loopBindings.has(node.name)) return;
        if (
          (t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent)) &&
          parent.property === node &&
          !parent.computed
        ) {
          return;
        }
        if (t.isObjectProperty(parent) && parent.key === node && !parent.computed) return;
        if (t.isCallExpression(parent) && parent.callee === node) return;
      } else {
        let root: t.Node = node;
        while (t.isMemberExpression(root)) root = root.object;
        if (t.isIdentifier(root) && loopBindings.has(root.name)) return;
      }
      if (!needsNarrowing(path)) return;
      // No `path.skip()`: the traversal re-enters the wrapped node, where its
      // parent is now the assertion (not a needs-narrowing position, so it is not
      // wrapped twice) and continues to the NEXT entry down the chain
      // (`$data.picked.child.name` -> `picked()!.child!.name`).
      path.replaceWith(t.tsNonNullExpression(node));
    };
    traverse(wrapper, {
      MemberExpression(path) {
        trySubstitute(path);
      },
      Identifier(path) {
        trySubstitute(path);
      },
    });
  }

  const COMPOUND_OP_MAP: Record<string, t.BinaryExpression['operator']> = {
    '+=': '+',
    '-=': '-',
    '*=': '*',
    '/=': '/',
    '%=': '%',
    '**=': '**',
    '<<=': '<<',
    '>>=': '>>',
    '>>>=': '>>>',
    '&=': '&',
    '|=': '|',
    '^=': '^',
  };

  traverse(wrapper, {
    // `$data.x++` / `$data.x--` (and a model prop's) as a handler statement:
    // rewritten to `$data.x += 1` / `-= 1`, which the AssignmentExpression
    // visitor then lowers through the setter (a bare `x()++` is not valid).
    UpdateExpression(path) {
      const arg = path.node.argument;
      if (!t.isMemberExpression(arg) || arg.computed) return;
      if (!t.isIdentifier(arg.object) || !t.isIdentifier(arg.property)) return;
      if (arg.object.name !== '$data' && arg.object.name !== '$props') return;
      if (!path.parentPath?.isExpressionStatement()) return;
      path.replaceWith(
        t.assignmentExpression(path.node.operator === '++' ? '+=' : '-=', arg, t.numericLiteral(1)),
      );
    },

    AssignmentExpression(path) {
      const node = path.node;
      const left = node.left;
      if (!t.isMemberExpression(left)) return;
      const obj = left.object;
      const prop = left.property;
      if (!t.isIdentifier(obj)) return;
      if (left.computed) return;
      if (!t.isIdentifier(prop)) return;

      // $data.X = Y → X.set(Y) — but template binding can also be
      // `$props.X = Y` for model:true props.
      if (obj.name === '$data' && dataNames.has(prop.name)) {
        const setterCall = buildTemplateSetterCall(
          prop.name,
          node.operator,
          node.right,
          COMPOUND_OP_MAP,
        );
        preserveSetterTarget(setterCall);
        path.replaceWith(setterCall);
        // Do NOT path.skip(): the RHS's own `$data`/`$props`/`$refs` reads must
        // still be lowered by the visitors below (Spike-012 R5 C3a — a raw
        // `$data.n` on the RHS is undefined in an Angular template). Only the
        // setter-target `X` is preserved (above) so it is not wrapped to `X()`.
        return;
      }
      if (obj.name === '$props' && modelProps.has(prop.name)) {
        const setterCall = buildTemplateSetterCall(
          prop.name,
          node.operator,
          node.right,
          COMPOUND_OP_MAP,
        );
        // Phase 23 — Task 1: a TEMPLATE model write to the single CVA prop
        // (`@input="$model.value = x"`) also notifies the form via
        // `__rozieCvaOnChange(<newValue>)`. Template event bindings run in the
        // component instance scope, so the bare `__rozieCvaOnChange(...)` resolves
        // against `this` — matching the bare `value.set(...)` setter convention.
        // A SequenceExpression keeps the replacement a single expression node
        // (template event expressions are not statement-context).
        if (prop.name === cvaModelProp) {
          // quick 261207-aqa review — in TEMPLATE context (an event binding) the write must be ONE
          // call: Angular's template parser has no comma operator (not even parenthesised, so a
          // write nested in `cond && (...)` or a ternary arm failed with NG5002), and a template
          // type-check block cannot reach a `private` class member (the old direct call to
          // `__rozieCvaOnChange` was TS2341 under strictTemplates). `__rozieCvaSet(<new value>)` is
          // a protected class helper (emitAngular adds it when the template uses it) that sets the
          // model and reports the value read back. The class-field IIFE path (`.debounce` /
          // `.throttle`, scriptContext / prefixThis) is real TypeScript, so it keeps the sequence.
          if (!scriptContext && !prefixThis) {
            path.replaceWith(
              t.callExpression(t.identifier('__rozieCvaSet'), [setterCall.arguments[0] as t.Expression]),
            );
            return;
          }
          const newValue = buildTemplateCvaNewValue(prop.name);
          preserveSetterTarget(setterCall);
          path.replaceWith(
            t.sequenceExpression([
              setterCall,
              // Bare in template context (resolves against `this`); the
              // `.debounce`/`.throttle` script-lift's applyThisPrefixing pass
              // prefixes `this.` in the class-field IIFE (Spike-012 R5 C3b).
              t.callExpression(t.identifier('__rozieCvaOnChange'), [newValue]),
            ]),
          );
          // Descend (no skip) so RHS reads in the setter AND the CVA newValue
          // are lowered; the setter target is preserved above.
          return;
        }
        preserveSetterTarget(setterCall);
        path.replaceWith(setterCall);
        return;
      }
    },

    MemberExpression(path) {
      const obj = path.node.object;
      if (!t.isIdentifier(obj)) return;
      if (path.node.computed) return;
      const prop = path.node.property;
      if (!t.isIdentifier(prop)) return;

      if (obj.name === '$props') {
        if (modelProps.has(prop.name) || nonModelProps.has(prop.name)) {
          // $props.value → value()  (signal call; no `this.` prefix in templates)
          const read = t.callExpression(mkRef(prop.name), []);
          // Phase 23 — Task 2: OR-merge the CVA disabled signal into every
          // internal `disabled` read on a CVA component declaring a `disabled`
          // prop → `(disabled() || this.__rozieCvaDisabled())`. The
          // `__rozieCvaDisabled` private member is referenced via `this.` so the
          // read is unambiguous in both template and class-body (prefixThis)
          // contexts.
          if (cvaMergeDisabled && prop.name === 'disabled') {
            path.replaceWith(
              t.parenthesizedExpression(
                t.logicalExpression(
                  '||',
                  read,
                  t.callExpression(
                    t.memberExpression(t.thisExpression(), t.identifier('__rozieCvaDisabled')),
                    [],
                  ),
                ),
              ),
            );
            path.skip();
            return;
          }
          path.replaceWith(read);
          path.skip();
        }
        return;
      }
      if (obj.name === '$data' && dataNames.has(prop.name)) {
        path.replaceWith(t.callExpression(mkRef(prop.name), []));
        path.skip();
        return;
      }
      if (obj.name === '$refs' && refNames.has(prop.name)) {
        // $refs.foo → this.foo()?.nativeElement (HTML-element ref: signal call +
        // optional chain to the DOM node) OR this.foo() (composed-component ref:
        // the COMPONENT INSTANCE itself — finding §3.2, no .nativeElement
        // deref, matches the <script>-body lowering). As the object of a
        // member access/call: this.foo()!.verb() / this.foo()!.nativeElement.x.
        path.replaceWith(lowerTemplateRef(prop.name, isRefMemberObject(path)));
        path.skip();
        return;
      }
      if (obj.name === '$slots' && slotNames.has(prop.name)) {
        // Phase 07.3.2 Plan 10 — guard must merge with dynamic-name fallback
        // so r-if="$slots.foo" evaluates truthy when ONLY dynamic-name fills
        // exist. mkRef() respects prefixThis (d46f597) for class-body callsites.
        // Phase 80 Plan 14 (D-10) — the merge now carries a THIRD tier, the
        // content-collected fill map, gated on the SAME `hasKeyedFillIntake`
        // predicate the outlet chain (emitSlotInvocation.ts) and the intake
        // emission (emitScript.ts) both gate on. `prop.name` is only reached
        // here because it is a member of `slotNames`, itself derived from
        // `ir.slots` — this producer therefore always declares the slot
        // being read, so the predicate is provably true; see the throw below.
        const tplName = prop.name === '' ? 'defaultTpl' : `${prop.name}Tpl`;
        const dynKey = prop.name === '' ? 'defaultSlot' : prop.name;
        if (!hasKeyedFillIntake(ir.slots)) {
          throw new Error(
            'unreachable: rewriteTemplateExpression lowered $slots.' +
              prop.name +
              " against a producer with no slot declarations — every '$slots.X' " +
              'presence read implies its own producer declares slot X (Phase 80 Plan 14, D-10)',
          );
        }
        path.replaceWith(buildSlotsMerge(mkRef, tplName, dynKey, true));
        path.skip();
        return;
      }
    },

    OptionalMemberExpression(path) {
      const obj = path.node.object;
      if (!t.isIdentifier(obj)) return;
      if (path.node.computed) return;
      const prop = path.node.property;
      if (!t.isIdentifier(prop)) return;

      if (obj.name === '$props') {
        if (modelProps.has(prop.name) || nonModelProps.has(prop.name)) {
          path.replaceWith(t.callExpression(mkRef(prop.name), []));
          path.skip();
        }
        return;
      }
      if (obj.name === '$data' && dataNames.has(prop.name)) {
        path.replaceWith(t.callExpression(mkRef(prop.name), []));
        path.skip();
        return;
      }
      if (obj.name === '$refs' && refNames.has(prop.name)) {
        // See MemberExpression branch above — same composed-vs-DOM ref split.
        path.replaceWith(lowerTemplateRef(prop.name, isRefMemberObject(path)));
        path.skip();
        return;
      }
      if (obj.name === '$slots' && slotNames.has(prop.name)) {
        // Phase 07.3.2 Plan 10 — same merge as MemberExpression branch.
        // Phase 80 Plan 14 (D-10) — same three-tier widening and gate as the
        // MemberExpression branch above; see that branch's comment.
        const tplName = prop.name === '' ? 'defaultTpl' : `${prop.name}Tpl`;
        const dynKey = prop.name === '' ? 'defaultSlot' : prop.name;
        if (!hasKeyedFillIntake(ir.slots)) {
          throw new Error(
            'unreachable: rewriteTemplateExpression lowered $slots?.' +
              prop.name +
              " against a producer with no slot declarations — every '$slots?.X' " +
              'presence read implies its own producer declares slot X (Phase 80 Plan 14, D-10)',
          );
        }
        path.replaceWith(buildSlotsMerge(mkRef, tplName, dynKey, true));
        path.skip();
        return;
      }
    },

    /**
     * `$emit('event', x)` → `event.emit(x)` (no `this.` in template context).
     */
    CallExpression(path) {
      const callee = path.node.callee;
      if (!t.isIdentifier(callee)) return;

      // $classSelector('panel') → ".panel" — same lowering as the <script> path
      // (rewriteScript.ts); both hooks call the SAME shared helper so they
      // cannot drift (Pitfall 4). Handled BEFORE the $emit-only early-return so
      // a :attr-position $classSelector is rewritten.
      if (callee.name === '$classSelector') {
        // 'single' — an Angular `[attr]="..."` binding double-quotes its
        // expression; the lowered literal must serialize with single quotes so
        // it does not collide with that wrapper (`[attr]="".panel""`).
        lowerClassSelectorCall(path, 'single');
        return;
      }

      if (callee.name !== '$emit') return;
      const args = path.node.arguments;
      if (args.length === 0) return;
      const first = args[0];
      if (!t.isStringLiteral(first)) return;
      // Bug 2 (260520-gi1): the output() field id is the sanitized
      // (valid-identifier) name; `<field>.emit(…)` must agree with the
      // field declaration emitted in emitScript.ts.
      const eventName = sanitizeEventName(first.value);
      const rest = args.slice(1);
      const replacement = t.callExpression(
        t.memberExpression(t.identifier(eventName), t.identifier('emit')),
        rest as Array<t.Expression | t.SpreadElement | t.ArgumentPlaceholder>,
      );
      path.replaceWith(replacement);
    },

    /**
     * Bare-identifier rewrite for template context:
     *   - Apply collision-rename (e.g., `close` → `_close`).
     *   - Wrap signal-typed bare identifier reads in a `()` invocation
     *     (e.g., `canDecrement` → `canDecrement()`).
     *
     * Loop-local bindings are excluded — they shadow component members.
     */
    Identifier(path) {
      const name = path.node.name;
      // Spike-012 R5 (C3a) — a synthesised setter target (`X` in `X.set(...)`)
      // must stay bare, never wrapped to `X()`.
      if (preserveIdents.has(path.node)) return;
      if (loopBindings.has(name)) return;
      // Skip declaration-site identifiers and member-property positions.
      const parent = path.parent;
      if (
        (t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent)) &&
        parent.property === path.node &&
        !parent.computed
      ) {
        return;
      }
      if (
        (t.isObjectProperty(parent) || t.isObjectMethod(parent)) &&
        parent.key === path.node &&
        !parent.computed
      ) {
        return;
      }

      // Apply collision rename in-place when applicable. Signals that use
      // collision-rename are unusual (output names colliding with user methods
      // — outputs aren't signals), so this rename happens BEFORE the signal-call
      // wrap check.
      let effectiveName = name;
      if (collisionRenames.has(name)) {
        effectiveName = collisionRenames.get(name)!;
        path.node.name = effectiveName;
      }

      // Signal-call wrap: bare identifier reference to a signal in READ
      // position needs a `()` invocation suffix.
      if (signalIdentifiers.has(name)) {
        const isCallee =
          (t.isCallExpression(parent) || t.isOptionalCallExpression(parent)) &&
          parent.callee === path.node;
        const isAssignLeft = t.isAssignmentExpression(parent) && parent.left === path.node;
        if (isCallee || isAssignLeft) {
          // Already a call/assignment — no wrap.
          return;
        }
        path.replaceWith(t.callExpression(mkRef(effectiveName), []));
        path.skip();
        return;
      }

      // Quick 260717-8zb (Task 2 Item 2) — a bare top-level `<script>` HELPER
      // reference (function or plain value, NOT signal-backed) inside a
      // `prefixThis: true` class-body-getter context needs a `this.`
      // qualification — it is real TypeScript class-body code, so a free
      // identifier resolves lexically (undefined), not against the component
      // instance the way an Angular TEMPLATE STRING expression would. Just
      // `this.`-prefix the reference in place; no `()` wrap (unlike a signal,
      // a helper's own call parens — if any — are already present in source).
      if (helperIdentifiers.has(name)) {
        path.replaceWith(mkRef(effectiveName));
        path.skip();
      }
    },
  });

  const stmt = wrapper.program.body[0]!;
  const rewrittenExpr = !t.isExpressionStatement(stmt) ? cloned : stmt.expression;
  const raw = generate(rewrittenExpr, GEN_OPTS).code;
  return flattenInlineCode(raw);
}

/**
 * Quick task 260520-w18 follow-up — Angular TEMPLATE-expression double-read
 * narrowing.
 *
 * The script-body sibling `hoistDoubleReadAccessors` (rewriteScript.ts) fixes
 * the same class for `<script>` bodies by hoisting `const __X = $props.X` to
 * the top of a BlockStatement. A template attribute expression has no block
 * to hoist into — Angular templates cannot declare locals. The 260520-w18
 * SUMMARY explicitly flagged this as an unsolved residual.
 *
 * The clean Angular idiom for "compute once, use in template" is a class
 * member. When a template attribute expression reads the SAME `$props.X` /
 * `$data.X` accessor 2+ times in a guard-and-use shape — i.e.
 *
 *   `$props.allowedFileTypes ? $props.allowedFileTypes.join(',') : null`
 *
 * — each `$props.X` independently lowers to `X()`, and `strictTemplates`
 * cannot narrow a signal-call result across two separate call expressions
 * (the `.join(',')` consequent still sees `string[] | null` → TS2531/TS2538).
 *
 * This pre-pass detects that shape and synthesises a getter class member that
 * reads the signal ONCE into a local and performs the guard-and-use against
 * the narrowed local:
 *
 *   protected get __accept() {
 *     const __allowedFileTypes = this.allowedFileTypes();
 *     return __allowedFileTypes ? __allowedFileTypes.join(',') : null;
 *   }
 *
 * The template attr then binds to the bare getter (`[accept]="__accept"`).
 *
 * Scope discipline: this triggers ONLY when the SAME accessor is read 2+
 * times in one attribute expression. Reference examples (Counter / Dropdown /
 * Modal / SearchInput / TodoList) have no such shape — each template
 * accessor is read once — so their emitted output is byte-stable. Two
 * DIFFERENT accessors in one expression (e.g. `$props.disabled ||
 * $data.uploading`) each lower to a single call and are untouched.
 *
 * Returns `null` when the expression has no double-read accessor — callers
 * fall back to the normal `rewriteTemplateExpression` path.
 *
 * @experimental — shape may change before v1.0
 */
export interface TemplateAccessorHoist {
  /** Getter member name to bind the attribute to (e.g. `__accept`). */
  memberName: string;
  /** Full class-body getter declaration text. */
  decl: string;
}

/**
 * Count non-computed read-only `$props.X` / `$data.X` MemberExpressions in an
 * Expression, keyed by `accessor.name`. Descent stops at nested function
 * boundaries (their reads run in a later scope) and does NOT descend into a
 * matched `$props.X` (no rewritable children for this purpose). Mirrors the
 * `collectInScope` walker in rewriteScript.ts:hoistDoubleReadAccessors.
 */
function collectTemplateAccessorReads(node: t.Node, found: Map<string, number>): void {
  if (
    t.isFunctionDeclaration(node) ||
    t.isFunctionExpression(node) ||
    t.isArrowFunctionExpression(node) ||
    t.isObjectMethod(node) ||
    t.isClassMethod(node)
  ) {
    return;
  }
  if (
    (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) &&
    !node.computed &&
    t.isIdentifier(node.object) &&
    (node.object.name === '$props' || node.object.name === '$data') &&
    t.isIdentifier(node.property)
  ) {
    const key = `${node.object.name}.${node.property.name}`;
    found.set(key, (found.get(key) ?? 0) + 1);
    return;
  }
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') {
      continue;
    }
    const child = (node as unknown as Record<string, unknown>)[key];
    if (Array.isArray(child)) {
      for (const c of child) {
        if (c && typeof c === 'object' && 'type' in c) {
          collectTemplateAccessorReads(c as t.Node, found);
        }
      }
    } else if (child && typeof child === 'object' && 'type' in child) {
      collectTemplateAccessorReads(child as t.Node, found);
    }
  }
}

/**
 * Replace every non-computed `$accessor.name` MemberExpression in `node`
 * (recursively, NOT crossing nested-function boundaries — same discipline as
 * the collector) with `Identifier(localName)`.
 */
function replaceTemplateAccessorReads(
  node: t.Node,
  accessor: string,
  name: string,
  localName: string,
): void {
  if (
    t.isFunctionDeclaration(node) ||
    t.isFunctionExpression(node) ||
    t.isArrowFunctionExpression(node) ||
    t.isObjectMethod(node) ||
    t.isClassMethod(node)
  ) {
    return;
  }
  for (const key of Object.keys(node)) {
    if (key === 'loc') continue;
    const child = (node as unknown as Record<string, unknown>)[key];
    const isMatch = (cn: t.Node): boolean =>
      (t.isMemberExpression(cn) || t.isOptionalMemberExpression(cn)) &&
      !cn.computed &&
      t.isIdentifier(cn.object) &&
      cn.object.name === accessor &&
      t.isIdentifier(cn.property) &&
      cn.property.name === name;
    if (Array.isArray(child)) {
      for (let i = 0; i < child.length; i++) {
        const c = child[i];
        if (c && typeof c === 'object' && 'type' in c) {
          const cn = c as t.Node;
          if (isMatch(cn)) {
            child[i] = t.identifier(localName);
          } else {
            replaceTemplateAccessorReads(cn, accessor, name, localName);
          }
        }
      }
    } else if (child && typeof child === 'object' && 'type' in child) {
      const cn = child as t.Node;
      if (isMatch(cn)) {
        (node as unknown as Record<string, unknown>)[key] = t.identifier(localName);
      } else {
        replaceTemplateAccessorReads(cn, accessor, name, localName);
      }
    }
  }
}

/**
 * Detect the template-expression double-read shape and, when present,
 * synthesise a single-read getter class member.
 *
 * `attrName` is the (already kebab/camel-resolved) attribute name — used to
 * derive a stable, collision-resistant getter name (`__<attr>` plus a
 * disambiguating counter when the same element carries two bindings of the
 * same name, or when sibling elements collide).
 *
 * Only `$props.X` / `$data.X` accessors that are READ-ONLY in the expression
 * qualify (template attribute expressions never assign, so no extra
 * assignment guard is needed — unlike the script-body sibling). Loop-local
 * bindings are NOT accessors and are left untouched, so a loop-variable
 * double-read (`f.id … f.id`) never triggers this path.
 */
export function hoistTemplateDoubleReadAccessor(
  expr: t.Expression,
  ir: IRComponent,
  attrName: string,
  takenNames: ReadonlySet<string>,
  opts: RewriteTemplateOpts = {},
): TemplateAccessorHoist | null {
  // Phase 18 (Req 2) — normalize the producer-side two-way-write sigil
  // `$model.X` → `$props.X` on a CLONE (never mutate the caller's IR-referenced
  // node — IR-04) before the double-read classification below keys on `$props`/
  // `$data` (A2: this classification site would otherwise miss `$model` reads
  // and skip the hoist, diverging from the byte-identical `$props.X` form).
  // `$model` is model-only by contract (Wave 1) and always a member-expression
  // object (D-03).
  expr = normalizeTemplateModelAccessor(expr);
  // A synthesised getter lives in class scope and cannot see loop-local
  // bindings (`f` from `r-for="f in $data.files"`). If the expression
  // references ANY loop binding, lifting it into a class member would emit a
  // class-scope reference to an undeclared identifier — bail and let the
  // attribute lower in-place. (A loop-element attr that ALSO double-reads a
  // signal is vanishingly rare; in-place keeps the double call, which is the
  // pre-existing residual rather than a regression.)
  const loopBindings = opts.loopBindings;
  if (loopBindings !== undefined && loopBindings.size > 0) {
    let touchesLoopVar = false;
    const scanLoop = (node: t.Node): void => {
      if (touchesLoopVar) return;
      if (t.isIdentifier(node) && loopBindings.has(node.name)) {
        touchesLoopVar = true;
        return;
      }
      for (const key of Object.keys(node)) {
        if (key === 'loc') continue;
        const child = (node as unknown as Record<string, unknown>)[key];
        if (Array.isArray(child)) {
          for (const c of child) {
            if (c && typeof c === 'object' && 'type' in c) scanLoop(c as t.Node);
          }
        } else if (child && typeof child === 'object' && 'type' in child) {
          scanLoop(child as t.Node);
        }
      }
    };
    scanLoop(expr);
    if (touchesLoopVar) return null;
  }

  const found = new Map<string, number>();
  collectTemplateAccessorReads(expr, found);

  // Collect accessors read 2+ times. Anything below the threshold lowers to a
  // single call and needs no hoist.
  const doubleRead: Array<{ accessor: string; name: string }> = [];
  for (const [key, count] of found) {
    if (count < 2) continue;
    const dotIdx = key.indexOf('.');
    doubleRead.push({
      accessor: key.slice(0, dotIdx),
      name: key.slice(dotIdx + 1),
    });
  }
  if (doubleRead.length === 0) return null;

  // Verify each double-read accessor names a declared signal — guards against
  // hoisting an unknown `$props.X` the rewrite would not lower anyway.
  const modelProps = new Set(ir.props.filter((p) => p.isModel).map((p) => p.name));
  const nonModelProps = new Set(ir.props.filter((p) => !p.isModel).map((p) => p.name));
  const dataNames = new Set(ir.state.map((s) => s.name));
  const knownDoubleRead = doubleRead.filter((d) =>
    d.accessor === '$props'
      ? modelProps.has(d.name) || nonModelProps.has(d.name)
      : dataNames.has(d.name),
  );
  if (knownDoubleRead.length === 0) return null;

  // Build the getter body: hoist `const __X = $props.X;` for each double-read
  // accessor, then `return <expr-with-accessors-replaced>;`. The hoisted
  // initializers + the return expression flow through rewriteTemplateExpression
  // with prefixThis:true so `$props.X` lowers to `this.X()` and the local
  // identifiers stay bare.
  const exprClone = t.cloneNode(expr, true, false);
  for (const { accessor, name } of knownDoubleRead) {
    replaceTemplateAccessorReads(exprClone, accessor, name, `__${name}`);
  }

  // Lower the hoisted const initializers + the return expression. Each is an
  // independent statement; rewriteTemplateExpression handles single expressions
  // so lower each piece and reassemble. prefixThis:true → class-body scope.
  const lowerOpts: RewriteTemplateOpts = { ...opts, prefixThis: true };
  const declLines = knownDoubleRead.map(({ accessor, name }) => {
    const localName = `__${name}`;
    const initExpr = t.memberExpression(t.identifier(accessor), t.identifier(name));
    const loweredInit = rewriteTemplateExpression(initExpr, ir, lowerOpts);
    return `const ${localName} = ${loweredInit};`;
  });
  const loweredReturn = rewriteTemplateExpression(exprClone, ir, lowerOpts);

  // Derive a stable, collision-free getter name.
  const base = `__${attrName.replace(/[^A-Za-z0-9_$]/g, '_')}`;
  let memberName = base;
  let n = 2;
  while (takenNames.has(memberName)) {
    memberName = `${base}_${n}`;
    n++;
  }

  const decl = [
    `protected get ${memberName}() {`,
    ...declLines.map((l) => `    ${l}`),
    `    return ${loweredReturn};`,
    `  }`,
  ].join('\n');

  return { memberName, decl };
}

/**
 * Emitter-hardening item #7 sub-shape (ii) — walk `node` (and every
 * descendant) for an ArrowFunctionExpression or FunctionExpression. Angular's
 * template expression parser is a deliberately restricted subset of JS that
 * rejects function-literal expressions wherever they appear (e.g.
 * `{{ items.find((x) => x > 1) }}`) — the component silently JIT-falls-back
 * and then throws "JIT compiler unavailable" at runtime under an AOT-only
 * bootstrap (`project_angular_aot_no_template_arrow`; passes `compile()` ×6
 * and the surface gate, fails only the AOT/consumer-demo build).
 *
 * Mirrors `emitSlotInvocation.ts`'s `containsFunctionExpression` — kept as a
 * separate small local predicate (not imported) per this codebase's IN-04
 * per-seam-AST-predicate convention; both walk the exact same two node kinds.
 */
function containsFunctionLiteral(node: t.Node): boolean {
  if (t.isArrowFunctionExpression(node) || t.isFunctionExpression(node)) return true;
  for (const key of Object.keys(node)) {
    const child = (node as unknown as Record<string, unknown>)[key];
    if (child && typeof child === 'object' && 'type' in (child as object)) {
      if (containsFunctionLiteral(child as t.Node)) return true;
    }
    if (Array.isArray(child)) {
      for (const item of child) {
        if (item && typeof item === 'object' && 'type' in (item as object)) {
          if (containsFunctionLiteral(item as t.Node)) return true;
        }
      }
    }
  }
  return false;
}

/**
 * Emitter-hardening item #7 sub-shape (ii) — when `expr` (or any descendant)
 * is a function literal, hoist the WHOLE expression into a generated
 * class-body getter, mirroring `hoistTemplateDoubleReadAccessor`'s getter
 * shape (Analog B — item #7's `rozieDisplay`/`usedGlobals` field-injection
 * precedent generalized to an arbitrary expression). The arrow now lives in
 * real TS class-body code — never spliced into the template string — so the
 * template reference becomes a bare identifier (`{{ __interp_0 }}`), which
 * Angular's restricted template-expression grammar always accepts.
 *
 * `hintName` seeds the synthesized member name (same disambiguation scheme as
 * `hoistTemplateDoubleReadAccessor`'s `attrName`); callers pass a
 * position-derived hint (e.g. `interp_<N>`) since an interpolation has no
 * natural "attribute name".
 *
 * Bails (returns `null`) when `expr` touches a loop-local binding — a
 * synthesized getter lives in class scope and cannot see loop variables (same
 * discipline as `hoistTemplateDoubleReadAccessor`; a loop-element expression
 * that ALSO contains a function literal is a vanishingly rare shape left as a
 * pre-existing residual, not a regression).
 *
 * Returns `null` when `expr` has no function literal — every existing
 * fixture with no arrow-bearing template expression is unaffected, so this is
 * purely additive (zero-drift on the corpus).
 */
export function hoistNonPureTemplateExpression(
  expr: t.Expression,
  ir: IRComponent,
  hintName: string,
  takenNames: ReadonlySet<string>,
  opts: RewriteTemplateOpts = {},
): TemplateAccessorHoist | null {
  // Phase 18 (Req 2) — normalize `$model.X` → `$props.X` on a CLONE first, so
  // the function-literal scan below sees the SAME shape rewriteTemplateExpression
  // will eventually lower (mirrors hoistTemplateDoubleReadAccessor).
  const normalized = normalizeTemplateModelAccessor(expr);
  if (!containsFunctionLiteral(normalized)) return null;

  const loopBindings = opts.loopBindings;
  if (loopBindings !== undefined && loopBindings.size > 0) {
    let touchesLoopVar = false;
    const scanLoop = (node: t.Node): void => {
      if (touchesLoopVar) return;
      if (t.isIdentifier(node) && loopBindings.has(node.name)) {
        touchesLoopVar = true;
        return;
      }
      for (const key of Object.keys(node)) {
        if (key === 'loc') continue;
        const child = (node as unknown as Record<string, unknown>)[key];
        if (Array.isArray(child)) {
          for (const c of child) {
            if (c && typeof c === 'object' && 'type' in c) scanLoop(c as t.Node);
          }
        } else if (child && typeof child === 'object' && 'type' in child) {
          scanLoop(child as t.Node);
        }
      }
    };
    scanLoop(normalized);
    if (touchesLoopVar) return null;
  }

  const lowerOpts: RewriteTemplateOpts = { ...opts, prefixThis: true, scriptContext: true };
  const loweredReturn = rewriteTemplateExpression(normalized, ir, lowerOpts);

  const base = `__${hintName.replace(/[^A-Za-z0-9_$]/g, '_')}`;
  let memberName = base;
  let n = 2;
  while (takenNames.has(memberName)) {
    memberName = `${base}_${n}`;
    n++;
  }

  const decl = [`protected get ${memberName}() {`, `    return ${loweredReturn};`, `  }`].join(
    '\n',
  );

  return { memberName, decl };
}
