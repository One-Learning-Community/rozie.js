/**
 * rewriteScript — Phase 5 Plan 05-04a Task 1 (Angular target).
 *
 * Walks a CLONED Babel Program and rewrites Rozie magic accessors into
 * Angular 17+ idiomatic identifier shapes per RESEARCH Pattern 6:
 *
 *   - `$props.value`  (model)     → `this.value()`              (model() signal call)
 *   - `$props.value = x` (model)  → `this.value.set(x)`         (model.set())
 *   - `$props.value += step`      → `this.value.set(this.value() + step)` (compound)
 *   - `$props.step`   (non-model) → `this.step()`               (input() signal call)
 *   - `$data.foo`                 → `this.foo()`                (signal() call)
 *   - `$data.foo = x`             → `this.foo.set(x)`           (signal.set())
 *   - `$data.foo += 1`            → `this.foo.set(this.foo() + 1)`
 *   - `$refs.foo`                 → `this.foo()?.nativeElement` (viewChild signal)
 *   - `$slots.foo` (boolean)      → `this.fooTpl` (TemplateRef-typed @ContentChild)
 *   - `$slotted.foo`              → `[]`  (quick 260807-cor D4 — compile-time constant; live only on Lit)
 *   - `$emit('foo', x)`           → `this.foo.emit(x)`          (output() signal)
 *
 * Bare identifier references to top-level user-introduced names ALSO get
 * rewritten so cross-method calls and computed reads work as class members:
 *
 *   - bare `canIncrement` (ComputedDecl)  → `this.canIncrement()` (signal read)
 *   - bare `increment`    (user arrow)    → `this.increment`      (member ref)
 *   - bare `increment()`                  → `this.increment()`    (member call)
 *
 * Collision rename: when a user method/arrow collides with an emit name (e.g.,
 * Modal: user `close` arrow + `$emit('close')` → field `close = output<unknown>()`),
 * the user's arrow is renamed to `_close` so the output keeps the bare name.
 *
 * `$onMount`/`$onUnmount`/`$onUpdate` are NOT mutated by this pass — consumed
 * structurally from `ir.lifecycle` by emitScript.
 *
 * Per CONTEXT D-08 collected-not-thrown: never throws.
 * Per Phase 2 D-T-2-01-04 CJS-interop: normalize default-export.
 *
 * @experimental — shape may change before v1.0
 */

import type { NodePath } from '@babel/traverse';
import _traverse from '@babel/traverse';
import type { File } from '@babel/types';
import * as t from '@babel/types';
import type { Diagnostic, IRComponent } from '@rozie/core';
import { isInTypePosition } from '@rozie/core';
import { portalKey } from '../../../../core/src/ir/types.js';
import {
  deconflictReservedClassFields,
  reservedClassMembers,
} from '../../../../core/src/rewrite/deconflict.js';
import { hasBooleanDisabledProp } from '../cvaDiagnostics.js';
import { hasKeyedFillIntake } from '../emit/refineSlotTypes.js';
import { buildSlotsMerge } from './buildSlotsMerge.js';
import { collectComponentRefTypes } from './componentRefs.js';
import { lowerClassSelectorCall } from './lowerClassSelectorCall.js';
import { redirectNestedThis } from './redirectNestedThis.js';
import { sanitizeEventName } from './sanitizeEventName.js';
import { hasShadowingBinding, isInBindingPosition } from './scopeAwareSkip.js';
import { zoneRunCall, zoneRunWithArgs } from './zoneWrap.js';

// CJS interop normalization (Phase 2 D-T-2-01-04 pattern).
type TraverseFn = typeof import('@babel/traverse').default;
const traverse: TraverseFn =
  typeof _traverse === 'function'
    ? (_traverse as TraverseFn)
    : (_traverse as unknown as { default: TraverseFn }).default;

/**
 * Decide whether a `$refs.X` access should lower to a non-null assertion
 * (`this.foo()!.nativeElement`) instead of the default optional chain
 * (`this.foo()?.nativeElement`).
 *
 * The optional chain is the safe DEFAULT — a ref whose element is `r-if`-gated
 * (e.g. Dropdown's `panelEl`) is genuinely `undefined` before it renders, and
 * guard code like `if (!$refs.panelEl) return` depends on `?.` yielding
 * `undefined`.
 *
 * Two contexts prove the author has asserted the element exists:
 *
 *   1. The author wrote a NON-optional access on it — `$refs.X.method()` /
 *      `$refs.X.prop` — so each independent `?.` lowering would otherwise
 *      defeat TS narrowing across an earlier `if (!$refs.X) return` (TS2532).
 *   2. It is handed to a function/constructor call — `flatpickr($refs.inputEl)`,
 *      `new Chart($refs.canvasEl)`, `new Editor({ element: $refs.editorEl })`
 *      — the canonical engine-wrapper pattern. The host element a vanilla-JS
 *      engine mounts into is unconditional by construction; passing a
 *      possibly-`undefined` value into a typed engine constructor is TS2379
 *      under `exactOptionalPropertyTypes`. The walk steps out through enclosing
 *      object/array literals so `{ element: $refs.editorEl }` is recognised as
 *      "passed into `new Editor(...)`".
 */
function refLowersToNonNull(path: NodePath<t.MemberExpression>): boolean {
  const parent = path.parent;
  // (1) authored non-optional member/call on the ref itself. OptionalMember /
  //     OptionalCall parents are intentionally excluded — the author opted
  //     into optionality there (`$refs.dialogEl?.focus()`).
  if (t.isMemberExpression(parent) && parent.object === path.node) return true;
  if (t.isCallExpression(parent) && parent.callee === path.node) return true;
  // (2) flows into a Call/NewExpression argument, possibly nested inside
  //     object/array literals.
  let child: t.Node = path.node;
  let p: NodePath | null = path.parentPath;
  while (p) {
    const n = p.node;
    if (
      (t.isCallExpression(n) || t.isNewExpression(n)) &&
      n.arguments.some((a) => (a as t.Node) === child)
    ) {
      return true;
    }
    if (t.isObjectProperty(n) && n.value === child) {
      child = n;
      p = p.parentPath;
      continue;
    }
    if (t.isObjectExpression(n) || t.isArrayExpression(n) || t.isSpreadElement(n)) {
      child = n;
      p = p.parentPath;
      continue;
    }
    break;
  }
  return false;
}

export interface RewriteScriptResult {
  rewrittenProgram: File;
  diagnostics: Diagnostic[];
  /**
   * Map of collision-renames applied to top-level user-method/arrow names
   * that conflict with emit-output field names. Plumbed to template + listener
   * emitters so identifier references in template attrs/events also get renamed.
   *
   * Example: when user has `const close = () => {...}` AND `$emit('close')`,
   * the user's arrow becomes `_close` (so output `close = output<unknown>()` can
   * keep its bare name). Template binding `@click="close"` rewrites to
   * `_close()` consequently.
   */
  collisionRenames: Map<string, string>;
  /**
   * Set of computed/state/method names that should be prefixed with `this.`
   * when referenced as bare identifiers. Plumbed to template + listener
   * emitters.
   */
  classMembers: Set<string>;
  /**
   * Subset of `classMembers` that are SIGNAL-typed (computed/state/props/refs/
   * model/input). When referenced as a bare identifier in READ position (NOT
   * call/assign), they need a `()` invocation suffix.
   */
  signalMembers: Set<string>;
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

// Phase 80 Plan 14 (D-10) — the local `buildScriptSlotsMerge` that used to
// live here is DELETED. The shared, three-tier-capable builder now lives in
// `./buildSlotsMerge.js` (imported above), called with a class-scope
// reference factory at this file's own call site below.

/**
 * Phase 23 (angular-cva-forms-integration) — the value handed to
 * `this.__rozieCvaOnChange(...)`: the value the model signal holds AFTER the write.
 *
 * quick 261207-aqa — this used to rebuild the new value from the right-hand side (a clone of the
 * rhs, or `this.foo() OP rhs` for compound writes), evaluated AFTER the setter had already run.
 * An rhs that read the model (`$model.value = $props.value + 1`, `+=`, `++`) was therefore
 * applied twice (the form control saw 2 for a write of 1) and a side-effecting rhs ran twice.
 * Reading the signal back evaluates the rhs exactly once and reports what the model holds.
 * `rozieModel.set()` makes that value readable at once in both modes: uncontrolled, the local
 * signal is updated before the emit; controlled, the written value is held as `pending` until the
 * consumer answers (or one task passes), so `this.foo()` returns it in the same synchronous run.
 * (006-B contract: never the pre-write value; never an `effect()`.)
 */
function buildCvaNewValueExpr(signalName: string): t.Expression {
  return t.callExpression(t.memberExpression(t.thisExpression(), t.identifier(signalName)), []);
}

/**
 * Phase 23 — `this.__rozieCvaOnChange(<newValue>)` call. The view→model bridge:
 * every internal write to the single CVA model prop notifies Angular's form
 * machinery via the registered onChange callback. NEVER wired via `effect()`
 * (proven echo bug 006-D — an effect re-fires on `writeValue`'s own `.set`,
 * looping the value back into the form control).
 */
function buildCvaOnChangeCall(newValue: t.Expression): t.CallExpression {
  return t.callExpression(
    t.memberExpression(t.thisExpression(), t.identifier('__rozieCvaOnChange')),
    [newValue],
  );
}

/**
 * Build `this.foo.set(rhs)` for a plain `=`, or
 * `this.foo.set(this.foo() OP rhs)` for compound operators.
 */
function buildAngularSetterCall(
  signalName: string,
  operator: string,
  rhs: t.Expression,
): t.CallExpression {
  // this.foo.set(...)
  const setterCallee = t.memberExpression(
    t.memberExpression(t.thisExpression(), t.identifier(signalName)),
    t.identifier('set'),
  );
  if (operator === '=') {
    return t.callExpression(setterCallee, [rhs]);
  }
  const binOp = COMPOUND_OP_MAP[operator];
  /* v8 ignore next 3 -- defensive: COMPOUND_OP_MAP covers every compound operator @babel/parser produces */
  if (!binOp) {
    return t.callExpression(setterCallee, [rhs]);
  }
  // Inner read: this.foo()
  const innerRead = t.callExpression(
    t.memberExpression(t.thisExpression(), t.identifier(signalName)),
    [],
  );
  return t.callExpression(setterCallee, [t.binaryExpression(binOp, innerRead, rhs)]);
}

/**
 * quick 260718-uvq — ROZ207 partial nested-`$data` reactive lowering (Angular).
 *
 * Emits a REACTIVE immutable-replace of the top-level `$data` signal for the
 * COVERED subset via the signal `.update` idiom
 * (`this.key.update(param => <immutable>)`). The `mkPrev()` factory returns the
 * update param identifier (`o` for member spread, `a` for array/index) — the
 * live prior value threaded by Angular's `.update`.
 */
const COVERED_ARRAY_MUTATORS = new Set(['push', 'pop', 'shift', 'unshift', 'splice']);

function immutableMemberValue(
  mkPrev: () => t.Expression,
  field: string,
  rhs: t.Expression,
): t.Expression {
  return t.objectExpression([
    t.spreadElement(mkPrev()),
    t.objectProperty(t.identifier(field), rhs),
  ]);
}

function immutableIndexValue(
  mkPrev: () => t.Expression,
  index: t.Expression,
  rhs: t.Expression,
): t.Expression {
  const arrow = t.arrowFunctionExpression(
    [t.identifier('__v'), t.identifier('__i')],
    t.conditionalExpression(
      t.binaryExpression('===', t.identifier('__i'), index),
      rhs,
      t.identifier('__v'),
    ),
  );
  return t.callExpression(t.memberExpression(mkPrev(), t.identifier('map')), [arrow]);
}

/**
 * quick 260830-m30 — the INITIALIZER GATE (D2). See the React target for the
 * full decision table and rationale.
 */
type DataInitKind = 'object' | 'array' | 'other';

function collectDataInitKinds(ir: IRComponent): ReadonlyMap<string, DataInitKind> {
  const kinds = new Map<string, DataInitKind>();
  for (const decl of ir.state) {
    const init: t.Node | undefined = decl.initializer;
    kinds.set(
      decl.name,
      t.isObjectExpression(init) ? 'object' : t.isArrayExpression(init) ? 'array' : 'other',
    );
  }
  return kinds;
}

/** quick 260830-m30 (D1) — side-effect-free computed keys only. See React. */
function isPureKeyExpr(node: t.Node): node is t.Identifier | t.StringLiteral | t.NumericLiteral {
  return t.isIdentifier(node) || t.isStringLiteral(node) || t.isNumericLiteral(node);
}

/** CW-DYNKEY object form: `{ ...<param>, [<key>]: rhs }` (COMPUTED property). */
function immutableDynKeyValue(
  mkPrev: () => t.Expression,
  keyExpr: t.Expression,
  rhs: t.Expression,
): t.Expression {
  return t.objectExpression([
    t.spreadElement(mkPrev()),
    t.objectProperty(keyExpr, rhs, /* computed */ true),
  ]);
}

/** null → not lowerable (leave to ROZ207). */
function immutableArrayValue(
  mkPrev: () => t.Expression,
  method: string,
  args: t.Expression[],
): t.Expression | null {
  const slice = (...sliceArgs: t.Expression[]): t.CallExpression =>
    t.callExpression(t.memberExpression(mkPrev(), t.identifier('slice')), sliceArgs);
  switch (method) {
    case 'push':
      return t.arrayExpression([t.spreadElement(mkPrev()), ...args]);
    case 'unshift':
      return t.arrayExpression([...args, t.spreadElement(mkPrev())]);
    case 'pop':
      return slice(t.numericLiteral(0), t.unaryExpression('-', t.numericLiteral(1)));
    case 'shift':
      return slice(t.numericLiteral(1));
    case 'splice': {
      if (args.length < 2) return null;
      const start = args[0]!;
      const deleteCount = args[1]!;
      const items = args.slice(2);
      return t.arrayExpression([
        t.spreadElement(slice(t.numericLiteral(0), t.cloneNode(start, true))),
        ...items,
        t.spreadElement(
          slice(t.binaryExpression('+', t.cloneNode(start, true), t.cloneNode(deleteCount, true))),
        ),
      ]);
    }
    default:
      return null;
  }
}

/** `this.<key>.update(<param> => <value>)`. */
function buildAngularUpdateCall(key: string, param: string, value: t.Expression): t.CallExpression {
  const updateCallee = t.memberExpression(
    t.memberExpression(t.thisExpression(), t.identifier(key)),
    t.identifier('update'),
  );
  return t.callExpression(updateCallee, [t.arrowFunctionExpression([t.identifier(param)], value)]);
}

/**
 * Detect a COVERED nested `$data` assignment (CW-MEMBER / CW-INDEX / CW-DYNKEY).
 * See the React target for the full predicate; the computed branch is resolved
 * by the quick 260830-m30 declared-initializer gate.
 */
function detectCoveredNestedAssign(
  path: NodePath<t.AssignmentExpression>,
  dataNames: ReadonlySet<string>,
  initKinds: ReadonlyMap<string, DataInitKind>,
):
  | { kind: 'member'; key: string; field: string }
  | { kind: 'index'; key: string; index: t.Expression }
  | { kind: 'dynkey'; key: string; keyExpr: t.Expression }
  | null {
  const node = path.node;
  if (node.operator !== '=') return null;
  if (!path.parentPath?.isExpressionStatement()) return null;
  const left = node.left;
  if (!t.isMemberExpression(left)) return null;
  const base = left.object;
  if (!t.isMemberExpression(base) || base.computed) return null;
  if (!t.isIdentifier(base.object) || base.object.name !== '$data') return null;
  if (!t.isIdentifier(base.property)) return null;
  const key = base.property.name;
  if (!dataNames.has(key)) return null;
  if (!left.computed) {
    if (!t.isIdentifier(left.property)) return null;
    return { kind: 'member', key, field: left.property.name };
  }
  // quick 260830-m30 — computed depth-2 property, resolved by the D2 gate.
  if (!isPureKeyExpr(left.property)) return null;
  const initKind = initKinds.get(key) ?? 'other';
  if (initKind === 'object') return { kind: 'dynkey', key, keyExpr: left.property };
  if (initKind === 'array') {
    if (t.isStringLiteral(left.property)) return null; // never an array index
    return { kind: 'index', key, index: left.property };
  }
  return null; // 'other' — no sound single-key replace exists.
}

/**
 * quick 260830-m30 — detect a COVERED dynamic-key DELETE (CW-DYNDELETE) on an
 * object-initialized `<data>` key. See the React target for the full predicate.
 */
function detectCoveredDynDelete(
  path: NodePath<t.UnaryExpression>,
  dataNames: ReadonlySet<string>,
  initKinds: ReadonlyMap<string, DataInitKind>,
): { key: string; keyExpr: t.Expression } | null {
  if (path.node.operator !== 'delete') return null;
  if (!path.parentPath?.isExpressionStatement()) return null; // D4
  const arg = path.node.argument;
  if (!t.isMemberExpression(arg) || !arg.computed) return null;
  const base = arg.object;
  if (!t.isMemberExpression(base) || base.computed) return null;
  if (!t.isIdentifier(base.object) || base.object.name !== '$data') return null;
  if (!t.isIdentifier(base.property)) return null;
  const key = base.property.name;
  if (!dataNames.has(key)) return null;
  if (!isPureKeyExpr(arg.property)) return null;
  if ((initKinds.get(key) ?? 'other') !== 'object') return null;
  return { key, keyExpr: arg.property };
}

/**
 * Detect a COVERED depth-1 array mutator call (CW-ARRAY) in statement-context.
 * See the React target for the full predicate.
 */
function detectCoveredArrayMutation(
  path: NodePath<t.CallExpression>,
  dataNames: ReadonlySet<string>,
): { key: string; method: string; args: t.Expression[] } | null {
  if (!path.parentPath?.isExpressionStatement()) return null;
  const callee = path.node.callee;
  if (!t.isMemberExpression(callee) || callee.computed) return null;
  if (!t.isIdentifier(callee.property)) return null;
  const method = callee.property.name;
  if (!COVERED_ARRAY_MUTATORS.has(method)) return null;
  const base = callee.object;
  if (!t.isMemberExpression(base) || base.computed) return null;
  if (!t.isIdentifier(base.object) || base.object.name !== '$data') return null;
  if (!t.isIdentifier(base.property)) return null;
  const key = base.property.name;
  if (!dataNames.has(key)) return null;
  const args: t.Expression[] = [];
  for (const a of path.node.arguments) {
    if (!t.isExpression(a)) return null;
    args.push(a);
  }
  return { key, method, args };
}

/**
 * Pre-walk Program top-level statements to discover user-method/arrow names.
 * Returns the set of names that map to class methods/arrows in emitted output.
 */
export function collectUserMethodNames(program: File): Set<string> {
  const names = new Set<string>();
  for (const stmt of program.program.body) {
    if (t.isVariableDeclaration(stmt)) {
      for (const d of stmt.declarations) {
        if (!t.isIdentifier(d.id) || !d.init) continue;
        // Skip $computed declarators (handled separately via ComputedDecl).
        if (
          t.isCallExpression(d.init) &&
          t.isIdentifier(d.init.callee) &&
          d.init.callee.name === '$computed'
        ) {
          continue;
        }
        names.add(d.id.name);
      }
      continue;
    }
    if (t.isFunctionDeclaration(stmt) && stmt.id) {
      names.add(stmt.id.name);
    }
  }
  return names;
}

/**
 * Quick task 260520-w18 bug class 5 — Angular signal double-call narrowing.
 *
 * A `$props.X` / `$data.X` referenced TWICE in one function lowers to two
 * independent `this.X()` signal calls. TS narrowing does not survive across
 * two separate call expressions, so a guarded `if ($props.itemKey) … item[$props.itemKey]`
 * still sees `string | null` at the index (TS2538), and
 * `$props.allowedFileTypes ? $props.allowedFileTypes.join(',') : null` sees
 * `… | null` at `.join` (TS2531).
 *
 * The idiomatic fix is to read the signal ONCE into a local. This pre-pass
 * runs BEFORE the magic-accessor rewrite: for every function whose body is a
 * BlockStatement, it counts the non-computed `$props.X` / `$data.X` reads that
 * occur DIRECTLY in that function's own scope (descent stops at nested
 * function boundaries — a later-running callback must keep reading the live
 * signal). When the same accessor is read 2+ times read-only, it hoists a
 * `const __<X> = $props.<X>;` at the top of the block and rewrites every
 * occurrence to the bare `__<X>` identifier. The hoisted declarator's
 * `$props.<X>` initializer then flows through the normal MemberExpression
 * rewrite below and becomes `const __X = this.X();` — a single signal read
 * the rest of the body narrows against.
 *
 * Scope discipline keeps this from disturbing already-clean reference
 * examples: Counter's `$props.value += $props.step` reads each accessor once,
 * Dropdown / Modal / SearchInput / TodoList have no in-function double reads.
 */
export function hoistDoubleReadAccessors(program: File): void {
  // Walk one function body's OWN scope (not nested functions) collecting
  // read-only $props.X / $data.X MemberExpressions, keyed by `$accessor.name`.
  function collectInScope(node: t.Node, found: Map<string, t.MemberExpression[]>): void {
    // Stop at nested function boundaries — their reads belong to a different
    // (possibly later-running) scope.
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
      t.isMemberExpression(node) &&
      !node.computed &&
      t.isIdentifier(node.object) &&
      (node.object.name === '$props' || node.object.name === '$data') &&
      t.isIdentifier(node.property)
    ) {
      const key = `${node.object.name}.${node.property.name}`;
      const list = found.get(key) ?? [];
      list.push(node);
      found.set(key, list);
      // Do NOT descend — $props.X has no rewritable children for this purpose.
      return;
    }
    // Recurse into children.
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') {
        continue;
      }
      const child = (node as unknown as Record<string, unknown>)[key];
      if (Array.isArray(child)) {
        for (const c of child) {
          if (c && typeof c === 'object' && 'type' in c) {
            collectInScope(c as t.Node, found);
          }
        }
      } else if (child && typeof child === 'object' && 'type' in child) {
        collectInScope(child as t.Node, found);
      }
    }
  }

  // True when the given MemberExpression is the LHS of an AssignmentExpression
  // anywhere in the body — model writes / `$data.X = …` must NOT be hoisted.
  function isAssignedAnywhere(node: t.Node, accessor: string, name: string): boolean {
    let assigned = false;
    function walk(n: t.Node): void {
      if (assigned) return;
      if (t.isAssignmentExpression(n)) {
        const l = n.left;
        if (
          t.isMemberExpression(l) &&
          !l.computed &&
          t.isIdentifier(l.object) &&
          l.object.name === accessor &&
          t.isIdentifier(l.property) &&
          l.property.name === name
        ) {
          assigned = true;
          return;
        }
      }
      for (const key of Object.keys(n)) {
        if (key === 'loc') continue;
        const child = (n as unknown as Record<string, unknown>)[key];
        if (Array.isArray(child)) {
          for (const c of child) {
            if (c && typeof c === 'object' && 'type' in c) walk(c as t.Node);
          }
        } else if (child && typeof child === 'object' && 'type' in child) {
          walk(child as t.Node);
        }
      }
    }
    walk(node);
    return assigned;
  }

  // Replace every occurrence of `$accessor.name` in `body` (own scope only)
  // with `Identifier(localName)`.
  //
  // Task 2b E3 — stop at nested function boundaries, exactly as collectInScope
  // does. A nested function may run long after this body (an engine callback
  // built in `$onMount`, e.g. FullCalendar's eventDidMount reading
  // `$props.options`); rewriting its read to the hoisted const froze it at the
  // value this body saw, so a later prop change never reached it. On the other
  // five targets it reads the prop live.
  function replaceInScope(node: t.Node, accessor: string, name: string, localName: string): void {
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
      if (Array.isArray(child)) {
        for (let i = 0; i < child.length; i++) {
          const c = child[i];
          if (c && typeof c === 'object' && 'type' in c) {
            const cn = c as t.Node;
            if (
              t.isMemberExpression(cn) &&
              !cn.computed &&
              t.isIdentifier(cn.object) &&
              cn.object.name === accessor &&
              t.isIdentifier(cn.property) &&
              cn.property.name === name
            ) {
              child[i] = t.identifier(localName);
            } else {
              replaceInScope(cn, accessor, name, localName);
            }
          }
        }
      } else if (child && typeof child === 'object' && 'type' in child) {
        const cn = child as t.Node;
        if (
          t.isMemberExpression(cn) &&
          !cn.computed &&
          t.isIdentifier(cn.object) &&
          cn.object.name === accessor &&
          t.isIdentifier(cn.property) &&
          cn.property.name === name
        ) {
          (node as unknown as Record<string, unknown>)[key] = t.identifier(localName);
        } else {
          replaceInScope(cn, accessor, name, localName);
        }
      }
    }
  }

  // Process a single function-body BlockStatement: hoist double-read accessors.
  function processBlock(block: t.BlockStatement): void {
    const found = new Map<string, t.MemberExpression[]>();
    for (const stmt of block.body) {
      collectInScope(stmt, found);
    }
    const hoists: t.Statement[] = [];
    for (const [key, occurrences] of found) {
      if (occurrences.length < 2) continue;
      const dotIdx = key.indexOf('.');
      const accessor = key.slice(0, dotIdx);
      const name = key.slice(dotIdx + 1);
      // Skip accessors that are also ASSIGNED in the body — single-reading a
      // mutated value would change semantics.
      if (isAssignedAnywhere(block, accessor, name)) continue;
      const localName = `__${name}`;
      // Hoist `const __X = $props.X;` — the initializer flows through the
      // normal $props.X → this.X() lowering downstream.
      hoists.push(
        t.variableDeclaration('const', [
          t.variableDeclarator(
            t.identifier(localName),
            t.memberExpression(t.identifier(accessor), t.identifier(name)),
          ),
        ]),
      );
      replaceInScope(block, accessor, name, localName);
    }
    if (hoists.length > 0) {
      block.body.unshift(...hoists);
    }
  }

  // Visit every function body in the Program.
  function visit(node: t.Node): void {
    if (
      (t.isFunctionDeclaration(node) ||
        t.isFunctionExpression(node) ||
        t.isArrowFunctionExpression(node) ||
        t.isObjectMethod(node) ||
        t.isClassMethod(node)) &&
      t.isBlockStatement(node.body)
    ) {
      processBlock(node.body);
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc') continue;
      const child = (node as unknown as Record<string, unknown>)[key];
      if (Array.isArray(child)) {
        for (const c of child) {
          if (c && typeof c === 'object' && 'type' in c) visit(c as t.Node);
        }
      } else if (child && typeof child === 'object' && 'type' in child) {
        visit(child as t.Node);
      }
    }
  }

  visit(program.program);
}

/** True for `$props.X` where X is in `polymorphicModelProps`. */
function isPolymorphicModelRead(node: t.Node, polymorphicModelProps: ReadonlySet<string>): boolean {
  return (
    t.isMemberExpression(node) &&
    !node.computed &&
    t.isIdentifier(node.object) &&
    node.object.name === '$props' &&
    t.isIdentifier(node.property) &&
    polymorphicModelProps.has(node.property.name)
  );
}

const EMPTY_SET: ReadonlySet<string> = new Set();

/** A literal a discriminant property can be compared against. */
function isDiscriminantLiteral(node: t.Node): boolean {
  return (
    t.isStringLiteral(node) ||
    t.isNumericLiteral(node) ||
    t.isBooleanLiteral(node) ||
    t.isNullLiteral(node) ||
    (t.isIdentifier(node) && node.name === 'undefined')
  );
}

/**
 * `$props.X.<k> <op> <literal>` (either side), X in `discriminantModelProps` —
 * returns X, else null. Mirrors the Solid port.
 */
function matchDiscriminantRead(
  left: t.Node,
  right: t.Node,
  discriminantModelProps: ReadonlySet<string>,
): string | null {
  for (const [member, other] of [
    [left, right],
    [right, left],
  ] as const) {
    if (
      t.isMemberExpression(member) &&
      !member.computed &&
      isPolymorphicModelRead(member.object, discriminantModelProps) &&
      isDiscriminantLiteral(other)
    ) {
      return ((member.object as t.MemberExpression).property as t.Identifier).name;
    }
  }
  return null;
}

/**
 * When `test` is `typeof $props.X === '<lit>'` (or `!==`), `'<lit>' in
 * $props.X`, for X in `polymorphicModelProps`, or a discriminant check
 * `$props.X.<k> === <literal>` (`!==`, `==`, `!=`) for X in
 * `discriminantModelProps`, returns X. Otherwise null.
 */
function matchesPolymorphicModelGuard(
  test: t.Expression,
  polymorphicModelProps: Set<string>,
  discriminantModelProps: ReadonlySet<string> = EMPTY_SET,
): string | null {
  // A compound guard (`typeof $props.X === 'string' && $props.X.length > 0`)
  // still narrows once the reads are bound to a local — recurse into both sides
  // of a `&&`/`||` and hoist for the first branch that carries the guard
  // (mirrors the Solid port, Spike-012 BUG-4, `logical-guard` context).
  if (t.isLogicalExpression(test)) {
    return (
      matchesPolymorphicModelGuard(test.left, polymorphicModelProps, discriminantModelProps) ??
      matchesPolymorphicModelGuard(test.right, polymorphicModelProps, discriminantModelProps)
    );
  }
  if (!t.isBinaryExpression(test)) return null;
  const { operator, left, right } = test;
  if (operator === '===' || operator === '!==' || operator === '==' || operator === '!=') {
    // Discriminant check (`$props.X.kind === 'one'`) — narrows a discriminated
    // union, again only on ONE bound read. Gated to `tsType` model props (the
    // only way to author a discriminated union on a model prop), so a runtime
    // union's incidental `$props.X.length === 2` stays untouched.
    const discriminant = matchDiscriminantRead(left, right, discriminantModelProps);
    if (discriminant !== null) return discriminant;
  }
  if (operator === '===' || operator === '!==') {
    if (
      t.isUnaryExpression(left) &&
      left.operator === 'typeof' &&
      isPolymorphicModelRead(left.argument, polymorphicModelProps) &&
      t.isStringLiteral(right)
    ) {
      return (left.argument as t.MemberExpression & { property: t.Identifier }).property.name;
    }
    if (
      t.isUnaryExpression(right) &&
      right.operator === 'typeof' &&
      isPolymorphicModelRead(right.argument, polymorphicModelProps) &&
      t.isStringLiteral(left)
    ) {
      return (right.argument as t.MemberExpression & { property: t.Identifier }).property.name;
    }
    return null;
  }
  if (operator === 'in' && isPolymorphicModelRead(right, polymorphicModelProps)) {
    return (right as t.MemberExpression & { property: t.Identifier }).property.name;
  }
  return null;
}

/**
 * Quick task 260711-v2l (project_angular_typeof_narrow_gap) — port of Solid's
 * `hoistPolymorphicModelGuards` (emitter-hardening backlog item #11,
 * `project_solid_polymorphic_model_typeof_narrow_gap`, 73-02 Task 2) to the
 * Angular target. `$props.X` (a union or `unknown`-typed `model: true` prop)
 * lowers to an Angular signal accessor CALL (`this.X()`); TS does not narrow a
 * `typeof`/`in` guard across two SEPARATE calls to that accessor the way it
 * narrows a plain variable/property read. When a `ConditionalExpression`
 * guards on `typeof $props.X === '<lit>'` / `'<lit>' in $props.X` (X a
 * polymorphic/unknown model prop) AND re-reads `$props.X` again inside the
 * conditional, hoist ONE local binding before the guard and route every
 * `$props.X` read inside the conditional through it — mirroring the hand-
 * authored `const v = $props.value; return typeof v === 'string' ? v : ''`
 * workaround this replaces (DatePicker.rozie, commit bf3766b5).
 *
 * Gated to two known-safe shapes so this never mis-hoists into the wrong scope:
 *   1. the conditional IS an arrow function's own concise body — converted to
 *      a block body wrapping `const v = ...; return <conditional>;`
 *   2. the conditional sits inside a statement that lives in a statement LIST
 *      (block body, switch-case consequent, program body) — including
 *      statements nested inside control-flow blocks (`if`/`for`/`while`/
 *      `switch`/`try`). The local is inserted right before that statement, in
 *      the same block as the guarded reads (Spike-012 BUG-4).
 * A conditional not in either shape (e.g. a bare single-statement `if (x)
 * return …;` with no block) is left alone (falsify-to-no-op, never a wrong fix).
 *
 * Runs on the raw (pre-$props-rewrite) Program, before the main
 * `rewriteRozieIdentifiers` traversal — the injected `$props.X` reference is
 * left for that later pass to lower to the normal `this.X()` accessor call
 * (identical downstream lowering to the DatePicker hand-authored workaround
 * this replaces).
 */
export function hoistPolymorphicModelGuards(
  cloned: File,
  polymorphicModelProps: Set<string>,
  discriminantModelProps: ReadonlySet<string> = EMPTY_SET,
): void {
  if (polymorphicModelProps.size === 0) return;

  traverse(cloned, {
    ConditionalExpression(path: NodePath<t.ConditionalExpression>) {
      const propName = matchesPolymorphicModelGuard(path.node.test, polymorphicModelProps, discriminantModelProps);
      if (!propName) return;

      // Count occurrences of `$props.<propName>` in test+consequent+alternate;
      // need at least 2 (the guard's own occurrence + at least one re-read) to
      // be worth hoisting.
      let occurrences = 0;
      path.traverse({
        MemberExpression(inner: NodePath<t.MemberExpression>) {
          if (
            isPolymorphicModelRead(inner.node, polymorphicModelProps) &&
            (inner.node.property as t.Identifier).name === propName
          ) {
            occurrences++;
          }
        },
      });
      if (occurrences < 2) return;

      // Determine which shape (if any) applies FIRST — no mutation yet. The
      // two shapes below are the ONLY ones this hoist is safe for; every other
      // nesting (guard one level inside an `if`/`for`/`try`/`switch`, etc.)
      // must be a TRUE no-op, matching the falsify-to-no-op contract above.
      // Computing this before any replacement prevents mutating the tree to
      // reference an undeclared local (`v`) when neither shape matched.
      const parentPath = path.parentPath;
      const isConciseArrowBody =
        parentPath.isArrowFunctionExpression() && parentPath.node.body === path.node;

      // Shape 2 (generalized): the conditional sits inside a statement that
      // lives in a statement LIST (a block body, switch-case consequent,
      // program body), INCLUDING statements nested inside control-flow blocks
      // (`if`/`for`/`while`/`switch`/`try`). The `const v` is inserted
      // immediately before that statement via `insertBefore`, landing in the
      // SAME block as the guarded reads, so it is always in scope for them.
      const stmtPath = path.getStatementParent();
      const canInsertBeforeStmt = !!stmtPath && stmtPath.inList;

      if (!isConciseArrowBody && !canInsertBeforeStmt) return; // true no-op, nothing touched

      // Pick a local name, defaulting to `v` (mirrors the hand-authored
      // pattern) — fall back to a generated uid on the rare collision.
      const localName = path.scope.hasBinding('v')
        ? path.scope.generateUidIdentifier('v').name
        : 'v';

      // Replace every `$props.<propName>` read inside the conditional
      // (including the guard itself) with a bare reference to the local.
      // Safe now — a matching shape is guaranteed, so the declaration below
      // always lands in scope for this replacement.
      path.traverse({
        MemberExpression(inner: NodePath<t.MemberExpression>) {
          if (
            isPolymorphicModelRead(inner.node, polymorphicModelProps) &&
            (inner.node.property as t.Identifier).name === propName
          ) {
            inner.replaceWith(t.identifier(localName));
            inner.skip();
          }
        },
      });

      const varDecl = t.variableDeclaration('const', [
        t.variableDeclarator(
          t.identifier(localName),
          t.memberExpression(t.identifier('$props'), t.identifier(propName)),
        ),
      ]);

      // Shape 1: the conditional IS the arrow function's own concise body.
      if (isConciseArrowBody) {
        parentPath.node.body = t.blockStatement([varDecl, t.returnStatement(path.node)]);
        return;
      }

      // Shape 2: the conditional sits inside a statement that is a direct
      // child of its nearest enclosing function's own block body (or a
      // control-flow block nested within it).
      stmtPath!.insertBefore(varDecl);
    },
  });
}

/**
 * Rewrite Rozie magic-accessor identifiers in-place on a cloned Program.
 *
 * Strategy: single-pass @babel/traverse with multiple visitors. Replacements
 * use `path.replaceWith` and DO NOT call `path.skip()` — letting traversal
 * descend into the replacement node ensures nested rewrites apply.
 */
/**
 * Phase 18 (Req 2) — normalize the producer-side two-way-write sigil `$model`
 * to `$props` across a cloned Program, in place.
 *
 * `$model.X` is the producer-side sigil for writing a `model: true` prop. By
 * contract it is model-only: Wave 1's core semantic pass already emitted
 * ROZ205 / ROZ113 for `$model.<nonModelProp>` / `$model.<nonExistent>` BEFORE
 * lowering, so every `$model.X` reaching the emitter is a declared model prop.
 * `$model` is ALWAYS a member-expression object (deliberately NOT in
 * STABLE_IDENTIFIERS, D-03), so renaming the object Identifier `$model` →
 * `$props` routes the read/write through the IDENTICAL `$props.<modelProp>`
 * lowering and yields byte-identical emit.
 *
 * On Angular this MUST run at the EARLIEST point in emitScript — BEFORE
 * `hoistDoubleReadAccessors` (a classification site that collects `$props`/
 * `$data` double-reads, A2) and BEFORE `rewriteRozieIdentifiers` — so every
 * downstream classification + lowering pass sees `$props`. Reuse, not
 * reimplement (SPEC Req 2).
 */
export function normalizeModelAccessor(program: File): void {
  traverse(program, {
    MemberExpression(path) {
      const obj = path.node.object;
      if (t.isIdentifier(obj) && obj.name === '$model') obj.name = '$props';
    },
    OptionalMemberExpression(path) {
      const obj = path.node.object;
      if (t.isIdentifier(obj) && obj.name === '$model') obj.name = '$props';
    },
  });
}

export function rewriteRozieIdentifiers(
  program: File,
  ir: IRComponent,
  /**
   * Phase 23 — the single CVA model prop name (or null when the component is
   * not CVA-receiving: zero/≥2 model props, or `cva:false`). When non-null,
   * every internal write to this prop additionally emits
   * `this.__rozieCvaOnChange(<newValue>)` (Task 1), and every internal read of a
   * declared `disabled` prop is OR-merged with `this.__rozieCvaDisabled()`
   * (Task 2). When null, the rewrite is byte-identical to the pre-CVA path.
   */
  cvaModelProp: string | null = null,
): RewriteScriptResult {
  const diagnostics: Diagnostic[] = [];

  // Quick task 260520-w18 bug class 5 — the double-read accessor hoist is
  // run by emitScript BEFORE pairClonedLifecycle (which slices lifecycle
  // hook bodies). Running it here would be too late: a hoisted `const`
  // unshifted after the slice would not survive into the lifecycle copy.

  const modelProps = new Set(ir.props.filter((p) => p.isModel).map((p) => p.name));
  const nonModelProps = new Set(ir.props.filter((p) => !p.isModel).map((p) => p.name));
  // Phase 23 — Task 2: OR-merge `this.__rozieCvaDisabled()` into the `disabled`
  // read ONLY when the component is CVA-receiving AND declares a BOOLEAN
  // `disabled` prop (WR-05). A CVA component with no Boolean `disabled` prop
  // (ROZ126) has no read to merge; a non-Boolean `disabled` prop is NOT merged
  // (the merge would be truthy-broken — `'no' || false` is `'no'`). The shared
  // `hasBooleanDisabledProp` helper keeps this in lockstep with the
  // emitAngular-level gate and ROZ126.
  const cvaMergeDisabled = cvaModelProp !== null && hasBooleanDisabledProp(ir.props);
  const dataNames = new Set(ir.state.map((s) => s.name));
  // quick 260830-m30 — declared-initializer classification for the D2 gate.
  const dataInitKinds = collectDataInitKinds(ir);
  const refNames = new Set(ir.refs.map((r) => r.name));
  // refs-lowering-cross-target Finding 2: refs on a CHILD COMPONENT lower to the
  // component INSTANCE (`this.X()`), not the host `ElementRef` (`this.X()?.nativeElement`).
  const componentRefNames = new Set(collectComponentRefTypes(ir).keys());
  const slotNames = new Set(ir.slots.map((s) => (s.name === '' ? '' : s.name)));
  const portalSlotNames = new Set(
    ir.slots.filter((s) => s.isPortal === true).map((s) => portalKey(s)),
  );
  const computedNames = new Set(ir.computed.map((c) => c.name));
  const emits = new Set(ir.emits);

  // Phase 06.1 P2 (D-104/D-106): name → IR-primitive lookups so synthesized
  // identifier nodes can inherit the IR's sourceLoc. The .loc cast is `as any`
  // because @babel/types' SourceLocation expects {line, column} while our
  // SourceLoc is {start, end} byte offsets — runtime shape diverges; the
  // metadata is present for v2 to refine into proper line/column.
  const stateByName = new Map(ir.state.map((s) => [s.name, s]));
  const refByName = new Map(ir.refs.map((r) => [r.name, r]));
  const propByName = new Map(ir.props.map((p) => [p.name, p]));

  // UNIFIED DECONFLICTION PASS (Phase 46 ITEM-5 / D-02) — CLASS-TARGET sub-case.
  // Angular's accessors are `this.`-qualified (`this.x()`), so it is structurally
  // immune to the bare-ident accessor-shadow bug — BUT a top-level user `<script>`
  // binding becomes a CLASS FIELD, and a field named `valueOf`/`toString`/
  // `hasOwnProperty`/etc. overrides the inherited `Object.prototype` member and
  // breaks assignability. Rename such a top-level binding to `X$local`. MUST run
  // BEFORE `collectUserMethodNames` so the renamed name flows into `classMembers`
  // (the `this.`-qualification set) — otherwise the renamed `valueOf$local`
  // references stay bare and ReferenceError at runtime. Only-on-collision:
  // a non-reserved top-level name is byte-identical. $expose verbs + prop names
  // are NEVER renamed (public contract).
  //
  // Phase 61 Plan 04 — single-model gate. The widened `reservedClassMembers`
  // folds in the Angular ControlValueAccessor quartet (`writeValue`/
  // `registerOnChange`/…) ONLY when the component is CVA-receiving (exactly one
  // `model:true` prop, `cva !== false`). `cvaModelProp !== null` IS that gate
  // (resolved once in emitAngular and threaded here), so a plain `<script>`
  // helper named a CVA method auto-renames on a single-model component and stays
  // byte-identical everywhere else.
  const singleModel = cvaModelProp !== null;
  deconflictReservedClassFields(
    program,
    reservedClassMembers('angular', { singleModel }),
    new Set<string>([
      ...(ir.expose ?? []).map((e) => e.name),
      ...(ir.props ?? []).map((p) => p.name),
    ]),
  );

  const userMethodNames = collectUserMethodNames(program);

  // Compute collision renames: any user method whose name matches an emit.
  const collisionRenames = new Map<string, string>();
  for (const name of userMethodNames) {
    if (emits.has(name)) {
      collisionRenames.set(name, `_${name}`);
    }
  }

  // Class member names — used for bare-identifier rewriting (`canIncrement` →
  // `this.canIncrement()`). Includes the RENAMED user methods (e.g., `_close`).
  const classMembers = new Set<string>();
  // Signal-typed members need `()` invocation when read as bare identifier.
  const signalMembers = new Set<string>();

  for (const name of modelProps) {
    classMembers.add(name);
    signalMembers.add(name);
  }
  for (const name of nonModelProps) {
    classMembers.add(name);
    signalMembers.add(name);
  }
  for (const name of dataNames) {
    classMembers.add(name);
    signalMembers.add(name);
  }
  for (const name of refNames) {
    classMembers.add(name);
    signalMembers.add(name);
  }
  for (const name of computedNames) {
    classMembers.add(name);
    signalMembers.add(name);
  }
  for (const name of emits) {
    // Output fields are NOT signals — they're EventEmitter-like. Bare reads
    // shouldn't be invoked, but they shouldn't appear in user code anyway
    // (user uses $emit instead).
    // Bug 2 (260520-gi1): the output() FIELD identifier is the sanitized
    // (valid-identifier) name; `this.<field>.emit(…)` must reference it.
    classMembers.add(sanitizeEventName(name));
  }
  // User methods (after collision rename) are class members but NOT signals.
  for (const original of userMethodNames) {
    const renamed = collisionRenames.get(original) ?? original;
    classMembers.add(renamed);
  }
  // SlotDecl tplFields are class members.
  for (const name of slotNames) {
    const tplField = name === '' ? 'defaultTpl' : `${name}Tpl`;
    classMembers.add(tplField);
  }

  /**
   * Determine whether an Identifier node should be treated as a bare reference
   * to a class member. Returns `true` when:
   *   - The identifier is NOT the LHS of an AssignmentExpression
   *     (we need to allow `_close = ...` declarations on rename, but those
   *     are wrapped in VariableDeclarator paths, not AssignmentExpression LHS).
   *   - The identifier is NOT a property name of a MemberExpression (e.g., `obj.x`).
   *   - The identifier is NOT a key of an ObjectProperty (e.g., `{ x: 1 }`).
   *   - The identifier is NOT a function/arrow parameter binding.
   *   - The identifier is NOT the id of a VariableDeclarator (`const X = ...`).
   *   - The identifier is NOT the id of a FunctionDeclaration.
   *   - The identifier is NOT the local of an ImportSpecifier.
   *   - The identifier is NOT a label.
   */
  function isBareReference(path: import('@babel/traverse').NodePath<t.Identifier>): boolean {
    const parent = path.parent;
    const node = path.node;

    // VariableDeclarator id position: `const X = ...` — declaration, skip.
    if (t.isVariableDeclarator(parent) && parent.id === node) return false;
    // FunctionDeclaration/ArrowFunctionExpression id — declaration.
    if ((t.isFunctionDeclaration(parent) || t.isFunctionExpression(parent)) && parent.id === node) {
      return false;
    }
    // Parameter position.
    if (
      (t.isArrowFunctionExpression(parent) ||
        t.isFunctionExpression(parent) ||
        t.isFunctionDeclaration(parent)) &&
      parent.params.includes(node)
    ) {
      return false;
    }
    // Object property key (non-computed) — `{ key: val }`.
    if (
      (t.isObjectProperty(parent) || t.isObjectMethod(parent)) &&
      parent.key === node &&
      !parent.computed
    ) {
      return false;
    }
    // MemberExpression property (non-computed) — `obj.prop`.
    if (
      (t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent)) &&
      parent.property === node &&
      !parent.computed
    ) {
      return false;
    }
    // Label / Break / Continue.
    if (
      t.isLabeledStatement(parent) ||
      t.isBreakStatement(parent) ||
      t.isContinueStatement(parent)
    ) {
      return false;
    }
    // ImportSpecifier — skip imports.
    if (
      t.isImportSpecifier(parent) ||
      t.isImportDefaultSpecifier(parent) ||
      t.isImportNamespaceSpecifier(parent) ||
      t.isExportSpecifier(parent)
    ) {
      return false;
    }
    return true;
  }

  // Phase 18 (Req 2) — normalize `$model` → `$props` before the lowering
  // traversal. emitScript already runs this earlier (before the double-read
  // hoist classification, A2), but doing it here too makes rewriteRozieIdentifiers
  // self-contained for any direct caller (e.g. emitAngular's preview rewrite).
  // Idempotent: a second pass finds no `$model`.
  normalizeModelAccessor(program);

  traverse(program, {
    /**
     * quick 260830-m30 — CW-DYNDELETE. `delete $data.<key>[<pure-key>]` on an
     * object-initialized `<data>` key lowers to a reactive clone-then-delete via
     * signal `.update`. There was NO `UnaryExpression` visitor here before, so
     * this shape emitted a bare `delete this.reg()[id]` — silently non-reactive.
     *
     * The arrow takes a BLOCK body. Angular AOT's no-arrow / no-statement
     * constraint applies to TEMPLATE expressions, not to `<script>`-derived
     * class-method bodies, so this is fine and needs no template-side change.
     */
    UnaryExpression(path) {
      if (path.node.operator !== 'delete') return;
      const dyn = detectCoveredDynDelete(path, dataNames, dataInitKinds);
      if (dyn === null) return; // uncovered → ROZ207 owns fail-loud in core
      const param = 'o';
      const updateCallee = t.memberExpression(
        t.memberExpression(t.thisExpression(), t.identifier(dyn.key)),
        t.identifier('update'),
      );
      path.replaceWith(
        t.callExpression(updateCallee, [
          t.arrowFunctionExpression(
            [t.identifier(param)],
            t.blockStatement([
              t.variableDeclaration('const', [
                t.variableDeclarator(
                  t.identifier('__next'),
                  t.objectExpression([t.spreadElement(t.identifier(param))]),
                ),
              ]),
              t.expressionStatement(
                t.unaryExpression(
                  'delete',
                  t.memberExpression(t.identifier('__next'), dyn.keyExpr, /* computed */ true),
                ),
              ),
              t.returnStatement(t.identifier('__next')),
            ]),
          ),
        ]),
      );
      // D5 — no skip: `<key>` may hold `$data.Y` reads that still need lowering.
      // The synthesized `delete __next[E]` is re-visited and rejected (`__next`
      // is not `$data`), so there is no recursion.
    },

    AssignmentExpression(path) {
      const node = path.node;
      const left = node.left;

      // quick 260718-uvq — COVERED nested-$data reactive lowering (CW-MEMBER /
      // CW-INDEX) via signal `.update`. Intercept before the shallow-write path.
      const covered = detectCoveredNestedAssign(path, dataNames, dataInitKinds);
      if (covered !== null) {
        // quick 260830-m30 — CW-DYNKEY takes the OBJECT param name (`o`), the
        // same one the CW-MEMBER spread uses; CW-INDEX keeps the array param.
        const param = covered.kind === 'index' ? 'a' : 'o';
        const mkPrev = (): t.Expression => t.identifier(param);
        const value =
          covered.kind === 'member'
            ? immutableMemberValue(mkPrev, covered.field, node.right)
            : covered.kind === 'index'
              ? immutableIndexValue(mkPrev, covered.index, node.right)
              : immutableDynKeyValue(mkPrev, covered.keyExpr, node.right);
        path.replaceWith(buildAngularUpdateCall(covered.key, param, value));
        // No skip — descend so `$data.Y` reads inside the rhs still lower.
        return;
      }

      if (!t.isMemberExpression(left)) return;
      const obj = left.object;
      const prop = left.property;
      if (!t.isIdentifier(obj)) return;
      if (left.computed) return;
      /* v8 ignore next -- defensive: a non-computed MemberExpression LHS always has an Identifier property */
      if (!t.isIdentifier(prop)) return;

      if (obj.name === '$data') {
        if (!dataNames.has(prop.name)) return;
        const setterCall = buildAngularSetterCall(prop.name, node.operator, node.right);
        path.replaceWith(setterCall);
        return;
      }

      if (obj.name === '$props') {
        if (!modelProps.has(prop.name)) return;
        // Phase 23 — Task 1: the CVA view→model bridge. When this write targets
        // the single CVA model prop, additionally notify Angular's form
        // machinery via `this.__rozieCvaOnChange(<newValue>)`. The
        // AssignmentExpression visitor has NO statement-context guard — model
        // writes legally appear in expression position (a ternary arm, an arrow
        // body) — so the replacement must stay a SINGLE expression node:
        // a SequenceExpression `(setter, onChange)` evaluates both and yields
        // the onChange call's value in expression position (Pitfall 1). The
        // onChange arg is the resolved post-write value, NOT the live signal.
        // quick 261207-aqa (Z-5) — a script-side model write re-enters the zone: the setter's
        // `.set()` emits the `<name>Change` OUTPUT (a consumer `[(x)]` / `(xChange)`
        // listener) and the CVA callback drives Angular forms, so both run inside
        // `this.__rozieNgZone.run(...)` even when the write comes from outside-zone engine
        // code. Still a single expression node. `$data` writes are plain signals (no
        // consumer code) and stay unwrapped.
        // An awaited right-hand side is evaluated OUTSIDE `run` (its callback is not async; see
        // zoneRunWithArgs), then passed in.
        if (prop.name === cvaModelProp) {
          const newValue = buildCvaNewValueExpr(prop.name);
          path.replaceWith(
            zoneRunWithArgs([node.right], ([rhs]) =>
              t.sequenceExpression([
                buildAngularSetterCall(prop.name, node.operator, rhs as t.Expression),
                buildCvaOnChangeCall(newValue),
              ]),
            ),
          );
          return;
        }
        path.replaceWith(
          zoneRunWithArgs([node.right], ([rhs]) =>
            buildAngularSetterCall(prop.name, node.operator, rhs as t.Expression),
          ),
        );
        return;
      }
    },

    /**
     * `$data.x++` / `$data.x--` (and the model `$props.x` forms) — the
     * UpdateExpression mutation. `this.count` is a `signal()` GETTER, so the
     * verbatim `this.count()++` is invalid. Route through the SAME
     * `buildAngularSetterCall` path the compound-assignment case uses: `++`
     * becomes `+= 1` → `this.count.set(this.count() + 1)`, `--` becomes `-= 1`
     * → `this.count.set(this.count() - 1)`.
     *
     * Statement-context only — see the React target's UpdateExpression visitor
     * for the postfix-expression-value rationale. Expression-context
     * `$data.x++` is left unchanged rather than mis-lowered.
     */
    UpdateExpression(path) {
      const node = path.node;
      const arg = node.argument;
      if (!t.isMemberExpression(arg) || arg.computed) return;
      const obj = arg.object;
      const prop = arg.property;
      if (!t.isIdentifier(obj) || !t.isIdentifier(prop)) return;

      const isData = obj.name === '$data' && dataNames.has(prop.name);
      const isModel = obj.name === '$props' && modelProps.has(prop.name);
      if (!isData && !isModel) return;

      if (!path.parentPath?.isExpressionStatement()) return;

      const op = node.operator === '++' ? '+=' : '-=';
      const setterCall = buildAngularSetterCall(prop.name, op, t.numericLiteral(1));
      // Phase 23 — Task 1: a statement-context `$props.<cvaProp>++` is the model
      // write. Because the parent is an ExpressionStatement (guarded above), we
      // can emit TWO statements: the setter then the onChange. The onChange arg
      // is the resolved new value `this.X() + 1` / `this.X() - 1`.
      // quick 261207-aqa (Z-5) — the model write (setter + CVA notify) re-enters the zone.
      if (isModel && prop.name === cvaModelProp) {
        const newValue = buildCvaNewValueExpr(prop.name);
        const onChangeStmt = t.expressionStatement(zoneRunCall(buildCvaOnChangeCall(newValue)));
        path.replaceWith(zoneRunCall(setterCall));
        path.parentPath.insertAfter(onChangeStmt);
        return;
      }
      path.replaceWith(isModel ? zoneRunCall(setterCall) : setterCall);
    },

    MemberExpression(path) {
      // WR-02 (Phase 9) — skip member expressions in TS type position.
      // Defensive: `typeof X.Y` parses its entity name as a TSQualifiedName,
      // not a MemberExpression, so a MemberExpression node in genuine type
      // position does not arise from current TS syntax — the guard mirrors the
      // Identifier visitor's and is kept for safety.
      /* v8 ignore next -- defensive: MemberExpression nodes do not occur in TS type position */
      if (isInTypePosition(path)) return;
      const obj = path.node.object;
      if (!t.isIdentifier(obj)) return;
      if (path.node.computed) return;
      const prop = path.node.property;
      /* v8 ignore next -- defensive: a non-computed MemberExpression always has an Identifier property */
      if (!t.isIdentifier(prop)) return;

      if (obj.name === '$props') {
        if (modelProps.has(prop.name) || nonModelProps.has(prop.name)) {
          // $props.value → this.value()  (signal read)
          // Phase 06.1 P2 D-104/D-106: anchor synth nodes to IR PropDecl.
          const propDecl = propByName.get(prop.name);
          const synthId = t.identifier(prop.name);
          if (propDecl) synthId.loc = propDecl.sourceLoc as any;
          const synthCall = t.callExpression(t.memberExpression(t.thisExpression(), synthId), []);
          if (propDecl) synthCall.loc = propDecl.sourceLoc as any;
          // Phase 23 — Task 2: the disabled OR-merge. On a CVA component
          // declaring a `disabled` prop, every internal `$props.disabled` read
          // lowers to `(this.disabled() || this.__rozieCvaDisabled())` so a
          // `setDisabledState(true)` from a parent form disables the control
          // even when the author's own `disabled` prop is false. Parenthesized
          // so the `||` binds correctly wherever the read is interpolated.
          if (cvaMergeDisabled && prop.name === 'disabled') {
            const merged = t.parenthesizedExpression(
              t.logicalExpression(
                '||',
                synthCall,
                t.callExpression(
                  t.memberExpression(t.thisExpression(), t.identifier('__rozieCvaDisabled')),
                  [],
                ),
              ),
            );
            path.replaceWith(merged);
            path.skip();
            return;
          }
          path.replaceWith(synthCall);
          return;
        }
        return;
      }
      if (obj.name === '$data' && dataNames.has(prop.name)) {
        // $data.hovering → this.hovering()  (signal read)
        // Phase 06.1 P2 D-104/D-106: anchor synth nodes to IR StateDecl.
        const stateDecl = stateByName.get(prop.name);
        const synthId = t.identifier(prop.name);
        if (stateDecl) synthId.loc = stateDecl.sourceLoc as any;
        const synthCall = t.callExpression(t.memberExpression(t.thisExpression(), synthId), []);
        if (stateDecl) synthCall.loc = stateDecl.sourceLoc as any;
        path.replaceWith(synthCall);
        return;
      }
      if (obj.name === '$refs' && refNames.has(prop.name)) {
        // $refs.foo → this.foo()?.nativeElement  (default, optional)
        // Phase 06.1 P2 D-104/D-106: anchor synth nodes to IR RefDecl.
        const refDecl = refByName.get(prop.name);
        const synthId = t.identifier(prop.name);
        if (refDecl) synthId.loc = refDecl.sourceLoc as any;
        const refCall = t.callExpression(t.memberExpression(t.thisExpression(), synthId), []);
        // refs-lowering-cross-target Finding 2: a ref on a CHILD COMPONENT
        // resolves to the COMPONENT INSTANCE (`this.foo()` — Angular's view-query
        // default read for a template-ref var on a component element), which
        // carries the $expose methods. An HTML-element ref keeps the
        // `.nativeElement` access (the DOM element).
        const isComponentRef = componentRefNames.has(prop.name);
        // Lower to `this.foo()!`(.nativeElement) (non-null) vs
        // `this.foo()`(?.nativeElement) (optional) per refLowersToNonNull —
        // authored non-optional access (TS2532 narrowing) OR passed into an
        // engine constructor/function call (TS2379 under
        // exactOptionalPropertyTypes). See refLowersToNonNull's doc comment.
        if (refLowersToNonNull(path)) {
          path.replaceWith(
            isComponentRef
              ? t.tsNonNullExpression(refCall)
              : t.memberExpression(t.tsNonNullExpression(refCall), t.identifier('nativeElement')),
          );
          return;
        }
        path.replaceWith(
          isComponentRef
            ? refCall
            : t.optionalMemberExpression(refCall, t.identifier('nativeElement'), false, true),
        );
        return;
      }
      if (obj.name === '$slots' && slotNames.has(prop.name)) {
        // Phase 07.3.2 Plan 10 — merge with dynamic-name fallback so script
        // expressions referencing $slots.X also benefit from the consumer-side
        // templates() input map. Script context always uses `this.` prefix.
        // Phase 80 Plan 14 (D-10) — three-tier chain via the shared builder,
        // gated on the same `hasKeyedFillIntake` predicate the outlet chain
        // and the intake emission both gate on. `prop.name` is only reached
        // here because it is a member of `slotNames` (derived from
        // `ir.slots`), so this producer always declares slot X.
        const tplName = prop.name === '' ? 'defaultTpl' : `${prop.name}Tpl`;
        const dynKey = prop.name === '' ? 'defaultSlot' : prop.name;
        if (!hasKeyedFillIntake(ir.slots)) {
          throw new Error(
            'unreachable: rewriteRozieIdentifiers lowered $slots.' +
              prop.name +
              " against a producer with no slot declarations — every '$slots.X' " +
              'presence read implies its own producer declares slot X (Phase 80 Plan 14, D-10)',
          );
        }
        path.replaceWith(
          buildSlotsMerge(
            (name) => t.memberExpression(t.thisExpression(), t.identifier(name)),
            tplName,
            dynKey,
            true,
          ),
        );
        return;
      }
      if (obj.name === '$portals' && portalSlotNames.has(prop.name)) {
        // Portal-slot primitive (Spike 003). $portals.<name> resolves to the
        // synthesized `portals` class field emitScript declares alongside
        // the component's other fields (Quick 260829-cd4 — the closure is
        // no longer a `const` local scoped to ngAfterViewInit(), so a bare
        // `portals` identifier would be unresolved outside that one method;
        // the read must be `this.`-qualified). This edit is a MATCHED PAIR
        // with the class-field placement in emitPortals.ts/emitScript.ts —
        // landing either half alone emits broken code.
        path.node.object = t.memberExpression(t.thisExpression(), t.identifier('portals'));
        return;
      }
      if (obj.name === '$slotted') {
        // quick 260807-cor (D4) — compile-time constant `[]` on Angular; no
        // shadow boundary, slot content is already a real light-DOM
        // descendant. See react/src/rewrite/rewriteScript.ts's sibling
        // branch for the full rationale.
        path.replaceWith(t.arrayExpression([]));
        path.skip();
        return;
      }
    },

    OptionalMemberExpression(path) {
      const obj = path.node.object;
      if (!t.isIdentifier(obj)) return;
      if (path.node.computed) return;
      const prop = path.node.property;
      /* v8 ignore next -- defensive: a non-computed OptionalMemberExpression always has an Identifier property */
      if (!t.isIdentifier(prop)) return;

      if (obj.name === '$props') {
        if (modelProps.has(prop.name) || nonModelProps.has(prop.name)) {
          path.replaceWith(
            t.callExpression(t.memberExpression(t.thisExpression(), t.identifier(prop.name)), []),
          );
          return;
        }
        return;
      }
      if (obj.name === '$data' && dataNames.has(prop.name)) {
        path.replaceWith(
          t.callExpression(t.memberExpression(t.thisExpression(), t.identifier(prop.name)), []),
        );
        return;
      }
      if (obj.name === '$refs' && refNames.has(prop.name)) {
        // refs-lowering-cross-target Finding 2 — component ref → instance
        // (`this.X()`); HTML-element ref → `this.X()?.nativeElement`.
        const refCall = t.callExpression(
          t.memberExpression(t.thisExpression(), t.identifier(prop.name)),
          [],
        );
        path.replaceWith(
          componentRefNames.has(prop.name)
            ? refCall
            : t.optionalMemberExpression(refCall, t.identifier('nativeElement'), false, true),
        );
        return;
      }
      if (obj.name === '$slotted') {
        // quick 260807-cor (D4) — mirror of MemberExpression branch above
        // for optional-chained `$slotted.X?.foo` patterns.
        path.replaceWith(t.arrayExpression([]));
        path.skip();
        return;
      }
    },

    /**
     * `$emit('event', ...args)` → `this.event.emit(...args)`
     *
     * Also: `$snapshot(x)` → `x` — Angular signal reads via `this.X()` yield
     * plain values, so the engine library already receives a non-reactive
     * value. Identity lowering keeps wrapper authors' `$snapshot()` calls
     * cross-target safe (the Svelte target uses `$state.snapshot(x)`).
     */
    CallExpression(path) {
      // quick 260718-uvq — COVERED depth-1 array-mutator reactive lowering
      // (CW-ARRAY). `$data.<key>.push(x)` → `this.key.update(a => [...a, x])`.
      const arrayMut = detectCoveredArrayMutation(path, dataNames);
      if (arrayMut !== null) {
        const mkPrev = (): t.Expression => t.identifier('a');
        const value = immutableArrayValue(mkPrev, arrayMut.method, arrayMut.args);
        if (value !== null) {
          path.replaceWith(buildAngularUpdateCall(arrayMut.key, 'a', value));
          return;
        }
      }

      const callee = path.node.callee;
      if (!t.isIdentifier(callee)) return;

      if (callee.name === '$snapshot') {
        const args = path.node.arguments;
        if (args.length === 1) {
          const arg = args[0]!;
          if (t.isExpression(arg)) path.replaceWith(arg);
        }
        return;
      }

      // $clone(x) → structuredClone(x) — Phase 45 (D-01). Angular signal reads
      // via `this.X()` yield plain values, so there is no reactive proxy to
      // unwrap; a direct structuredClone gives an independent deep copy safe
      // for undo/history stacks. No `toRaw` (Vue-only) / `$state.snapshot`
      // (Svelte-only) here. Do NOT path.skip() — the single argument may carry
      // $props.X / $data.X reactive reads (e.g. $clone($data.graph)) that still
      // need rewriting to the `this.X()` value form.
      if (callee.name === '$clone') {
        const args = path.node.arguments;
        if (args.length === 1) {
          const arg = args[0]!;
          if (t.isExpression(arg)) {
            path.replaceWith(t.callExpression(t.identifier('structuredClone'), [arg]));
          }
        }
        return;
      }

      // $reconcileAfterDomMutation() → `void 0` (no-op). Pre-Phase-16 Item 3:
      // the sigil exists for the Lit target only — Angular's keyed reconciler
      // diffs against live DOM at patch time, so the in-source DOM-restore
      // dance the engine wrappers all implement is sufficient.
      if (callee.name === '$reconcileAfterDomMutation') {
        path.replaceWith(t.unaryExpression('void', t.numericLiteral(0)));
        return;
      }

      // Phase 16 — $restoreFocus(sel, idx) → `void 0` (no-op). Angular's
      // keyed reconciler (*ngFor; trackBy) MOVES the existing DOM element on
      // reorder; focus survives natively. SPEC R4 lowering table.
      if (callee.name === '$restoreFocus') {
        path.replaceWith(t.unaryExpression('void', t.numericLiteral(0)));
        return;
      }

      // $classSelector('grip') → ".grip" — Angular keeps authored class names
      // literal in the emitted DOM (style isolation via [data-rozie-s-<hash>]),
      // so the compile-time literal is correct. Shared with
      // rewriteTemplateExpression.ts via lowerClassSelectorCall so the two
      // hooks cannot drift (Pitfall 4).
      if (callee.name === '$classSelector') {
        lowerClassSelectorCall(path);
        return;
      }

      if (callee.name !== '$emit') return;

      const args = path.node.arguments;
      if (args.length === 0) return;
      const firstArg = args[0]!;
      if (!t.isStringLiteral(firstArg)) {
        return;
      }
      // Bug 2 (260520-gi1): the output() field id is the sanitized
      // (valid-identifier) name; `this.<field>.emit(…)` must agree with the
      // field declaration emitted in emitScript.ts.
      const eventName = sanitizeEventName(firstArg.value);
      const restArgs = args.slice(1) as Array<
        t.Expression | t.SpreadElement | t.ArgumentPlaceholder
      >;
      // quick 261207-aqa (Z-2) — a CLASS-CODE `$emit` re-enters the Angular zone: the
      // consumer's `(output)` handler must run in the zone even when the `$emit` is fired
      // from outside-zone engine code (an `$onMount` listener). One expression node, so it
      // stays valid in arrow bodies, ternaries and sequences. An awaited argument is evaluated
      // OUTSIDE `run` (its callback is not async); see zoneRunWithArgs.
      path.replaceWith(
        zoneRunWithArgs(restArgs, (a) =>
          t.callExpression(
            t.memberExpression(
              t.memberExpression(t.thisExpression(), t.identifier(eventName)),
              t.identifier('emit'),
            ),
            a,
          ),
        ),
      );
    },

    /**
     * Bare-identifier rewrite: top-level user-introduced names → class members.
     *
     * Examples:
     *   - bare `canIncrement` (ComputedDecl)        → `this.canIncrement()`
     *   - bare `increment` (user arrow callee)      → `this.increment`
     *   - bare `close` (user arrow, collision-renamed) → `this._close`
     *
     * For VariableDeclarator id positions where the name is a collision-rename
     * target, ALSO rename the declaration site (so `const close = ...` becomes
     * `const _close = ...` before later being lifted to the class field).
     *
     * NOTE: This visitor runs after the structural rewrites above, so we won't
     * accidentally re-rewrite already-rewritten `this.X.emit(...)` calls.
     */
    Identifier(path) {
      const name = path.node.name;

      // WR-02 (Phase 9) — skip identifiers in TypeScript type position. A
      // `<script lang="ts">` Program carries `TS*` nodes and @babel/traverse
      // descends into them; without this guard a type-reference identifier
      // (`let x: someClassMember`) whose name collides with a promoted class
      // member would be rewritten to `this.someClassMember` INSIDE the type
      // annotation, producing invalid TS. Mirrors the identical guard in
      // core's computeDeps.
      if (isInTypePosition(path)) return;

      // Spike 001 B2 — script-context `$el` lowers to
      // `MemberExpression($refs, __rozieRoot)`. The IR pass `lowerRootElementRef`
      // already appended `RefDecl { name: '__rozieRoot' }` to `ir.refs` when a
      // free `$el` read was detected, so the synthesised MemberExpression
      // naturally flows into the existing `$refs.X` handler above and lowers
      // to `this.__rozieRoot()?.nativeElement` (Angular's viewChild() signal
      // accessor).
      if (name === '$el') {
        const parentPath = path.parentPath;
        /* v8 ignore next -- defensive: a traversed Identifier always has a parentPath */
        if (!parentPath) return;
        if (parentPath.isVariableDeclarator() && parentPath.node.id === path.node) return;
        if (
          parentPath.isMemberExpression() &&
          parentPath.node.property === path.node &&
          !parentPath.node.computed
        ) {
          return;
        }
        if (
          parentPath.isObjectProperty() &&
          parentPath.node.key === path.node &&
          !parentPath.node.computed
        ) {
          return;
        }
        if (parentPath.isFunction()) {
          const params = (parentPath.node as { params: t.Node[] }).params;
          if (params.includes(path.node)) return;
        }
        path.replaceWith(t.memberExpression(t.identifier('$refs'), t.identifier('__rozieRoot')));
        // Do NOT path.skip() — let the visitor re-visit the synthesised
        // MemberExpression so the `$refs.X` handler downstream lowers it.
        return;
      }

      // Handle declaration-site renames for collisions: `const close` →
      // `const _close`, `function close()` → `function _close()`.
      if (collisionRenames.has(name)) {
        const parent = path.parent;
        // VariableDeclarator id position (e.g., `const close = ...`).
        if (t.isVariableDeclarator(parent) && parent.id === path.node) {
          path.node.name = collisionRenames.get(name)!;
          return;
        }
        // FunctionDeclaration id (e.g., `function close() {}`).
        if (t.isFunctionDeclaration(parent) && parent.id === path.node) {
          path.node.name = collisionRenames.get(name)!;
          return;
        }
      }

      // Scope-aware binding guards (Bug 1 — quick task 260520-gi1).
      //
      // Shorthand ObjectProperty `{ X }`: after cloneScriptProgram the key and
      // value Identifiers may be distinct nodes, so `isBareReference` no longer
      // reliably skips the value side. Handle it explicitly:
      //   - grandparent ObjectPattern (a destructuring BINDING, e.g.
      //     `onUpdate: ({ editor }) => …`) → skip; rewriting it to
      //     `{ editor: this.editor }` is an illegal binding pattern.
      //   - grandparent ObjectExpression (a VALUE position, e.g.
      //     `return { editor }`) → un-shorthand to `{ editor: this.editor() }`
      //     so the class-member reference still resolves; the `()` signal
      //     suffix is applied by the normal rewrite path below.
      {
        const p = path.parent;
        if (
          t.isObjectProperty(p) &&
          !p.computed &&
          p.shorthand &&
          (p.key === path.node || p.value === path.node)
        ) {
          const grandparent = path.parentPath?.parentPath?.node;
          if (t.isObjectPattern(grandparent)) return;
          if (t.isObjectExpression(grandparent)) {
            if (!classMembers.has(name) && !collisionRenames.has(name)) return;
            const renamed = collisionRenames.get(name) ?? name;
            const memberRef = t.memberExpression(t.thisExpression(), t.identifier(renamed));
            p.shorthand = false;
            p.value = signalMembers.has(name) ? t.callExpression(memberRef, []) : memberRef;
            path.skip();
            return;
          }
        }
      }
      // Identifiers nested ANYWHERE inside an ObjectPattern / ArrayPattern are
      // destructuring BINDING positions, not references — skip. Catches nested
      // patterns (`{ a: { editor } }`) and array-pattern elements that the flat
      // `parent.params.includes(node)` guard in `isBareReference` misses.
      if (isInBindingPosition(path)) return;
      // Lexical-scope shadowing: a local binding (function param, destructuring
      // pattern, inner let/const/var) that shadows a promoted class-member name
      // means the reference points at the LOCAL — skip the `this.` rewrite.
      if (hasShadowingBinding(path, name)) return;

      if (!isBareReference(path)) return;
      // Don't rewrite the magic Rozie identifiers themselves — already handled.
      if (name === '$props' || name === '$data' || name === '$refs' || name === '$slots') {
        return;
      }
      if (
        name === '$emit' ||
        name === '$onMount' ||
        name === '$onUnmount' ||
        name === '$onUpdate'
      ) {
        return;
      }

      // Skip if the Identifier IS the direct first argument of a lifecycle
      // call (e.g., `$onMount(lockScroll)`) — emitScript's pairClonedLifecycle
      // pass needs to see bare Identifier names so it can pair $onMount /
      // $onUnmount Identifier-pair entries (D-19). The renderLifecycleHook
      // helper handles `this.` prefixing on the rendered output side.
      const parent = path.parent;
      if (
        t.isCallExpression(parent) &&
        t.isIdentifier(parent.callee) &&
        (parent.callee.name === '$onMount' ||
          parent.callee.name === '$onUnmount' ||
          parent.callee.name === '$onUpdate') &&
        parent.arguments.includes(path.node)
      ) {
        return;
      }

      // Skip if not a known class member (handles user-local vars, globals, params, etc.).
      if (!classMembers.has(name) && !collisionRenames.has(name)) {
        return;
      }

      const renamedName = collisionRenames.get(name) ?? name;

      // Determine if a `()` call suffix is needed:
      // - Signal members read as a bare identifier in NON-call position need `()`.
      // - In call position (callee of CallExpression), no `()` because the
      //   call expression itself provides invocation; just rewrite to `this.X`.
      // - In the LHS of an AssignmentExpression, rewrite to `this.X` (no call).
      //   But assignments to signals are handled by the AssignmentExpression
      //   visitor above (e.g., `$data.x = y` becomes `this.x.set(y)`); a bare
      //   `hovering = true` (no `$data.` prefix) is technically valid user code
      //   but unusual — Counter doesn't use it. Skip to avoid breaking semantics.

      const isCallee =
        (t.isCallExpression(parent) || t.isOptionalCallExpression(parent)) &&
        parent.callee === path.node;
      const isAssignLeft = t.isAssignmentExpression(parent) && parent.left === path.node;

      if (isAssignLeft && signalMembers.has(name)) {
        // Bare `signalName = X` would need `.set(X)` semantics. The structural
        // AssignmentExpression visitor above only handles `$data.X = Y` /
        // `$props.X = Y` shapes — bare assignments are unusual in practice and
        // not exercised by reference examples. Defer to v2 for safety.
        return;
      }

      const memberExpr = t.memberExpression(t.thisExpression(), t.identifier(renamedName));

      if (isAssignLeft) {
        // Non-signal class member assignment: `savedBodyOverflow = X`
        // → `this.savedBodyOverflow = X`. Plain LValue rewrite.
        path.replaceWith(memberExpr);
        return;
      }

      if (isCallee || !signalMembers.has(name)) {
        // Direct member ref — `this.X` (no auto-call).
        path.replaceWith(memberExpr);
        return;
      }

      // Signal in read position — append `()` for invocation.
      path.replaceWith(t.callExpression(memberExpr, []));
    },
  });

  // Post-pass: repair `this` inside nested plain functions (BUG-2). Runs after
  // the main lowering so every emitter-injected `this.<…>` is visible.
  redirectNestedThis(program);

  return {
    rewrittenProgram: program,
    diagnostics,
    collisionRenames,
    classMembers,
    signalMembers,
  };
}
