/**
 * rewriteTemplateExpression — Solid target (P2 complete implementation).
 *
 * Renders a Babel Expression for use inside JSX (template @event handler,
 * :prop binding, or {{ }} interpolation). Mirrors the React target's
 * rewriteTemplateExpression but with Solid-specific identifier shapes.
 *
 * Mappings (Solid-specific):
 *   - `$props.value` (model)     → `local.value`   (via splitProps; createControllableSignal call)
 *   - `$props.step`  (non-model) → `local.step`    (via splitProps local)
 *   - `$data.foo`                → `foo()`          (signal getter — D-131)
 *   - `$data.foo = v`            → `setFoo(v)`      (signal setter)
 *   - `$refs.foo`                → `fooRef`         (plain variable; ref={(el) => { fooRef = el; }})
 *   - `$slots.foo`               → `(_props.fooSlot ?? _props.slots?.['foo'])` (Phase 07.3.2 Plan 09 merge — dynamic-name fallback)
 *   - `$emit('foo', x)` call     → `_props.onFoo?.(x)` (camelCase + on-prefix + optional-chain)
 *
 * NOTE: Signal reads (data + model props) need () calls in JSX — Solid reactivity.
 * The createControllableSignal accessor for model props IS a signal; call as name().
 *
 * Inputs are deep-cloned BEFORE traversal so the IR's referential preservation
 * is never violated.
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
import { lowerClassSelectorCall } from './lowerClassSelectorCall.js';

// CJS interop normalization.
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

// jsescOption.quotes='single' aligns generator string-literal output with the
// canonical merge shape emitted by `emitSlotInvocation.ts:139` (string
// template uses single quotes). Without this, `$slots.X` rewrite produces
// `_props.slots?.["x"]` (double quotes) which diverges visually from the
// invocation site in dist-parity fixtures and tests.
const GEN_OPTS: GeneratorOptions = {
  retainLines: false,
  compact: false,
  jsescOption: { quotes: 'single' },
};

function flattenInlineCode(code: string): string {
  return code
    .replace(/\s*\n\s*/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function capitalize(name: string): string {
  /* v8 ignore next -- defensive: state/model-prop names are never empty (parser rejects empty identifiers) */
  if (name.length === 0) return name;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function toSolidEventPropName(eventName: string): string {
  const parts = eventName.split(/[-_]/).filter(Boolean);
  if (parts.length === 0) return 'on';
  const camel = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  return 'on' + camel;
}

/** Map of compound-assignment operator → matching binary operator. */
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

function buildSetterCall(stateName: string, operator: string, rhs: t.Expression): t.CallExpression {
  const setterName = 'set' + capitalize(stateName);
  if (operator === '=') {
    return t.callExpression(t.identifier(setterName), [rhs]);
  }
  const binOp = COMPOUND_OP_MAP[operator];
  /* v8 ignore next -- defensive: COMPOUND_OP_MAP covers every compound operator @babel/parser produces */
  if (!binOp) return t.callExpression(t.identifier(setterName), [rhs]);
  // Functional updater for compound: setX(prev => prev + rhs)
  const arrow = t.arrowFunctionExpression(
    [t.identifier('prev')],
    t.binaryExpression(binOp, t.identifier('prev'), rhs),
  );
  return t.callExpression(t.identifier(setterName), [arrow]);
}

/**
 * Optional knobs for callers that need to influence rewriting beyond the IR.
 */
/**
 * One slot-scope parameter binding in a consumer fill body: a bare reference to
 * the LOCAL name is rewritten to `<ident>.<prop>` (a plain scoped fill — the
 * producer passes a getter-backed ctx object) or `<ident>().<prop>` (a reactive
 * portal fill — the producer passes an Accessor). Either way the read happens
 * lazily, inside whichever fine-grained computation uses it (quick 260922-mkb;
 * Phase 33 / REQ-26 for the portal form).
 */
export interface ScopeParamBinding {
  ident: string;
  /** The scope property the local reads; `''` for a whole-scope binding (`#row="scope"`). */
  prop: string;
  invoke: boolean;
}

/** Local param name → its binding. Nested fills merge their own over the outer map. */
export type ScopeAccessorParams = ReadonlyMap<string, ScopeParamBinding>;

/**
 * SN-1 (quick 261019-ti9) — one component-state read that an enclosing gated
 * `<Show when={…}>{(accessor) => …}</Show>` has narrowed.
 *
 * `path` is the dotted component-state path with a `$model` root normalized to
 * `$props` (`$props.label`, `$data.picked.child`) or a `$computed` identifier
 * path (`sel`, `sel.child`). `accessor` is the Show callback parameter
 * (`_rozieWhen0`). `boxed` marks a null-comparison gate whose `when` value is a
 * `{ value }` box, so the read becomes `accessor().value`.
 */
export interface NarrowedRead {
  path: string;
  accessor: string;
  boxed: boolean;
}

/** One entry per enclosing gated Show, outermost first. */
export type NarrowedReads = ReadonlyArray<NarrowedRead>;

export interface RewriteTemplateOpts {
  /**
   * Identifiers that resolve to a Solid `Accessor<T>` (a `() => T` getter) at
   * runtime — bare references in expression position get auto-wrapped in a
   * CallExpression so the unwrapped VALUE is used, not the accessor function.
   *
   * Today's sole caller is `emitLoop`, which passes the loop's `indexAlias`
   * here because Solid `<For>`'s callback shape is
   * `(item: T, index: () => number) => JSX.Element` — the index parameter is
   * a reactive accessor, NOT a scalar. Without this rewrite, user expressions
   * like `:key="keyFor(item, index)"` would pass the function itself as the
   * second argument, breaking eslint-plugin-solid's `solid/reactivity` rule
   * (and silently producing wrong values at runtime).
   */
  invokeAccessors?: ReadonlySet<string> | undefined;
  /**
   * Phase 33 / REQ-26 — reactive-portal scope-param accessor rewrite. Maps each
   * in-scope local param name (the consumer's bindAs/local name) to the SCOPE
   * PROPERTY it resolves to. A bare reference to one of these locals is rewritten
   * to `<scopeAccessorIdent>().<scopeProp>` so the read happens lazily inside the
   * tracking computation each render — making the consumer fragment re-render IN
   * PLACE on `setScopeSig` (no remount).
   *
   * Only the Solid reactive-portal consumer filler (emitSlotFiller) passes this,
   * and only when the matching producer slot is `<slot portal reactive>`. Empty/
   * undefined is the universal back-compat path (mount-once portals + every
   * non-portal scoped slot keep the destructured-value shape).
   */
  scopeAccessorParams?: ScopeAccessorParams | undefined;
  /**
   * Spike-012 NEW-4 — identifiers bound to a RAW loop VALUE by an enclosing
   * keyless `<For>` (the item alias). Under `<For>` the item callback param is a
   * scalar, NOT an accessor, so a bare reference must stay bare — even when the
   * SAME name also happens to be a `$computed` (a lexical shadow: the loop param
   * shadows the outer memo inside the body). Without this, the Identifier visitor
   * would see the name in `computedNames` and rewrite `item` → `item()`, calling
   * the scalar (TS2349 + runtime TypeError). Populated by `emitLoop` on the child
   * ctx for the keyless-`<For>` body only; a keyed `<Key>` item alias is a real
   * accessor and is threaded via `invokeAccessors` instead (so it DOES get `()`).
   */
  loopValueBindings?: ReadonlySet<string> | undefined;
  /**
   * SN-1 (quick 261019-ti9) — component-state reads narrowed by enclosing gated
   * `<Show>` callbacks. A read whose dotted path equals an entry is rewritten to
   * the entry's Show accessor (`_rozieWhen0()`, or `_rozieWhen0().value` for a
   * boxed null-comparison gate) BEFORE the `$props` / `$data` / `$computed`
   * rewrite, so TypeScript sees the `NonNullable` accessor type.
   *
   * Only template-BODY callers pass it (never event handlers or their modifier
   * wrappers: the accessor throws once the condition turned falsy and is out of
   * scope in hoisted wrappers). Assignment / update / `delete` targets are never
   * substituted. Undefined / empty is the byte-identical back-compat path.
   */
  narrowedReads?: NarrowedReads | undefined;
}

/**
 * SN-1 — drop narrowed-read entries whose ROOT identifier is re-bound by a loop
 * alias or a slot-fill scope param (only a `$computed`-rooted entry can collide;
 * `$props` / `$data` roots never do). Returns the SAME array when nothing is
 * shadowed so ctx identity is unchanged outside the rare collision.
 */
export function withoutNarrowedRoots(
  reads: NarrowedReads | undefined,
  names: readonly string[],
): NarrowedReads | undefined {
  if (!reads || reads.length === 0) return reads;
  const kept = reads.filter((r) => !names.includes(r.path.split('.')[0]!));
  return kept.length === reads.length ? reads : kept;
}

/**
 * Render a Babel Expression as a JSX-context string for Solid.
 * IR is consulted for prop/data/ref/computed/slot name lookups.
 */
export function rewriteTemplateExpression(
  expr: t.Expression,
  ir: IRComponent,
  opts: RewriteTemplateOpts = {},
): string {
  const cloned = t.cloneNode(expr, true, false);

  const modelProps = new Set(ir.props.filter((p) => p.isModel).map((p) => p.name));
  const nonModelProps = new Set(ir.props.filter((p) => !p.isModel).map((p) => p.name));
  const dataNames = new Set(ir.state.map((s) => s.name));
  const computedNames = new Set(ir.computed.map((c) => c.name));
  const refNames = new Set(ir.refs.map((r) => r.name));
  const slotNames = new Set(ir.slots.map((s) => s.name));
  const invokeAccessors = opts.invokeAccessors;
  const scopeAccessor = opts.scopeAccessorParams;
  const loopValueBindings = opts.loopValueBindings;

  const wrapper = t.file(t.program([t.expressionStatement(cloned)]));

  // Phase 18 (Req 2) — producer-side two-way-write sigil `$model.X` in template
  // event handlers / bindings. `$model` is model-only by contract (Wave 1
  // rejected non-model/non-existent `$model.X` before lowering) and always a
  // member-expression object (D-03); normalize `$model` → `$props` before the
  // main traversal so every write/read routes through the IDENTICAL
  // `$props.<modelProp>` lowering → byte-identical emit. Reuse, not reimplement.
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

  // SN-1 — substitute narrowed component-state reads with their Show accessor.
  // Top-down: an outer node is checked before its object, so the LONGEST matching
  // path wins (`$data.picked.child.name` with entries for `$data.picked` and
  // `$data.picked.child` becomes `<inner accessor>().name`).
  const narrowed = opts.narrowedReads;
  if (narrowed !== undefined && narrowed.length > 0) {
    const entries = new Map<string, NarrowedRead>();
    for (const e of narrowed) entries.set(e.path, e);
    const rootOf = (n: t.Node): string => {
      let cur: t.Node = n;
      while (t.isMemberExpression(cur)) cur = cur.object;
      return t.isIdentifier(cur) ? cur.name : '';
    };
    const accessorRead = (e: NarrowedRead): t.Expression => {
      const call = t.callExpression(t.identifier(e.accessor), []);
      return e.boxed ? t.memberExpression(call, t.identifier('value')) : call;
    };
    const trySubstitute = (path: NodePath<t.MemberExpression | t.Identifier>): void => {
      const node = path.node;
      const p = narrowPathOf(node);
      if (p === null) return;
      const entry = entries.get(p);
      if (entry === undefined) return;
      const parent = path.parent;
      // A write / update / delete target is never a read.
      if (t.isAssignmentExpression(parent) && parent.left === node) return;
      if (t.isUpdateExpression(parent) && parent.argument === node) return;
      if (t.isUnaryExpression(parent) && parent.operator === 'delete' && parent.argument === node) return;
      // Already a call callee (`sel()` lowered upstream) — never re-wrap.
      if (t.isCallExpression(parent) && parent.callee === node && t.isIdentifier(node)) return;
      // A binding introduced inside this expression (arrow param, catch clause…)
      // shadows a `$computed` root.
      const root = rootOf(node);
      if (root !== '' && path.scope.hasBinding(root, true)) return;
      if (t.isIdentifier(node)) {
        // Property of a member access / object key: a name, not a read.
        if (
          (t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent)) &&
          parent.property === node &&
          !parent.computed
        ) {
          return;
        }
        if (t.isObjectProperty(parent) && parent.key === node && !parent.computed) {
          if (
            parent.shorthand &&
            t.isIdentifier(parent.value) &&
            parent.value.name === node.name &&
            path.parentPath
          ) {
            path.parentPath.replaceWith(
              t.objectProperty(t.identifier(node.name), accessorRead(entry), false, false),
            );
            path.parentPath.skip();
          }
          return;
        }
        // The value half of a shorthand property was already expanded via the key.
        if (t.isObjectProperty(parent) && parent.shorthand && parent.value === node) return;
      }
      path.replaceWith(accessorRead(entry));
      path.skip();
    };
    traverse(wrapper, {
      // A function expression's body runs LATER (a callback prop, an event-ish
      // closure) and may outlive the branch — there the narrowed accessor would
      // throw "Stale read from <Show>". Keep the live read inside it.
      Function(path) {
        path.skip();
      },
      MemberExpression(path) {
        trySubstitute(path);
      },
      Identifier(path) {
        trySubstitute(path);
      },
    });
  }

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
      if (!t.isIdentifier(obj) || !t.isIdentifier(prop) || left.computed) return;

      if (obj.name === '$data' && dataNames.has(prop.name)) {
        const setterCall = buildSetterCall(prop.name, node.operator, node.right);
        path.replaceWith(setterCall);
        return;
      }
      if (obj.name === '$props' && (modelProps.has(prop.name) || nonModelProps.has(prop.name))) {
        // Model prop write → setter call; non-model prop write is a bug but emit setter for best-effort
        if (modelProps.has(prop.name)) {
          const setterCall = buildSetterCall(prop.name, node.operator, node.right);
          path.replaceWith(setterCall);
        }
        return;
      }
    },

    MemberExpression(path) {
      const obj = path.node.object;
      if (!t.isIdentifier(obj)) return;
      if (path.node.computed) return;
      const prop = path.node.property;
      /* v8 ignore next -- defensive: a non-computed MemberExpression always has an Identifier property */
      if (!t.isIdentifier(prop)) return;

      if (obj.name === '$props') {
        // All props (model + non-model) go through local (splitProps result).
        // Model props are signals: local.value is an Accessor, call as local.value()
        // But since local already holds the splitProps local, just use local.name
        if (modelProps.has(prop.name)) {
          // createControllableSignal returns [Accessor<T>, Setter<T>]
          // In template expressions, we call the accessor: value()
          // Replace $props.value with a call expression: value()
          path.replaceWith(t.callExpression(t.identifier(prop.name), []));
          path.skip();
          return;
        }
        if (nonModelProps.has(prop.name)) {
          // Non-model: local.propName
          path.node.object = t.identifier('local');
          return;
        }
        // Unknown prop — use local fallback
        path.node.object = t.identifier('local');
        return;
      }

      if (obj.name === '$data' && dataNames.has(prop.name)) {
        // Signal getter: foo()
        path.replaceWith(t.callExpression(t.identifier(prop.name), []));
        path.skip();
        return;
      }

      if (obj.name === '$refs' && refNames.has(prop.name)) {
        // $refs.foo → fooRef (plain variable, set via ref callback)
        path.replaceWith(t.identifier(prop.name + 'Ref'));
        path.skip();
        return;
      }

      if (obj.name === '$slots' && slotNames.has(prop.name)) {
        // $slots.foo → (_props.fooSlot ?? _props.slots?.['foo'])
        //
        // Phase 07.3.2 Plan 09 — gap closure for F-07.3.2-05-A row #4 (Solid
        // Modal 2 dynamic-fill). The static-named slot field is merged with
        // the consumer-side dynamic-name `slots?:` map so r-if guards
        // (`r-if="$slots.header"`) evaluate truthy when ONLY a dynamic-name
        // fill is present (consumer used `<template #[expr]>` without a
        // static-name fill). Mirrors the canonical merge already in place at
        // the invocation site in `emit/emitSlotInvocation.ts` (line ~139).
        //
        // Pitfall 2 (Solid reactive-tracking): the merge expression stays
        // inline — wrapped only with `extra: { parenthesized: true }` so
        // `@babel/generator` emits the outer parens. Solid's compiler wraps
        // the whole surrounding JSX expression (`<Show when={...}>` body /
        // `{...}` braces) in a tracking accessor → reactivity-on-change of
        // `_props.slots` is preserved. NO hoisting to `untrack(...)` or a
        // top-level `const merged = ...`.
        //
        // Default slot (name === '') keeps the legacy `_props.children`
        // shape; default-slot guards never reference `$slots.<empty>` from
        // template source so the dynamic-map merge does not apply there.
        const fieldName = prop.name === '' ? 'children' : prop.name + 'Slot';
        if (prop.name === '') {
          path.node.object = t.identifier('_props');
          path.node.property = t.identifier(fieldName);
          return;
        }
        const fieldKey = prop.name;
        const lhs = t.memberExpression(t.identifier('_props'), t.identifier(fieldName));
        const slotsMember = t.memberExpression(t.identifier('_props'), t.identifier('slots'));
        // _props.slots?.['header']  (optional, computed)
        const rhs = t.optionalMemberExpression(
          slotsMember,
          t.stringLiteral(fieldKey),
          /* computed */ true,
          /* optional */ true,
        );
        const merged = t.logicalExpression('??', lhs, rhs);
        // `t.parenthesizedExpression` wraps the LogicalExpression so the
        // generator emits outer parens unconditionally — including when the
        // merge sits at the top level (where `extra.parenthesized` would be
        // suppressed as redundant). Matches the canonical merge shape
        // emitted at the invocation site (`emit/emitSlotInvocation.ts:139`).
        const wrapped = t.parenthesizedExpression(merged);
        path.replaceWith(wrapped);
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
        if (modelProps.has(prop.name)) {
          path.replaceWith(t.callExpression(t.identifier(prop.name), []));
          path.skip();
          return;
        }
        if (nonModelProps.has(prop.name)) {
          path.node.object = t.identifier('local');
          return;
        }
        path.node.object = t.identifier('local');
        return;
      }
      if (obj.name === '$data' && dataNames.has(prop.name)) {
        path.replaceWith(t.callExpression(t.identifier(prop.name), []));
        path.skip();
        return;
      }
      if (obj.name === '$refs' && refNames.has(prop.name)) {
        path.replaceWith(t.identifier(prop.name + 'Ref'));
        path.skip();
        return;
      }
    },

    Identifier(path) {
      const name = path.node.name;

      // Phase 33 / REQ-26 — reactive-portal scope-param accessor rewrite. A bare
      // reference to a reactive-portal scope param (`node`, `selected`, …) is
      // rewritten to `<accessor>().<scopeProp>` so the read tracks the scope
      // signal each render → in-place re-render on update(scope). Runs FIRST so
      // these locals never fall through to the computed/invokeAccessor branches.
      if (scopeAccessor) {
        const binding = scopeAccessor.get(name);
        // A binding introduced INSIDE this expression (an arrow param, a catch
        // clause…) shadows the slot param — leave it alone. Template-level names
        // are never bindings of the synthetic wrapper program, so this only ever
        // matches expression-local shadows.
        if (binding !== undefined && !path.scope.hasBinding(name)) {
          const parentPath = path.parentPath;
          /* v8 ignore next -- defensive: a traversed Identifier always has a parentPath */
          if (parentPath) {
            // Skip property keys / shorthand keys — only VALUE positions rewrite.
            const parentNode = parentPath.node;
            const isMemberProp =
              (t.isMemberExpression(parentNode) || t.isOptionalMemberExpression(parentNode)) &&
              parentNode.property === path.node &&
              !parentNode.computed;
            const isObjectKey =
              t.isObjectProperty(parentNode) &&
              parentNode.key === path.node &&
              !parentNode.computed;
            const scopeBase = binding.invoke
              ? t.callExpression(t.identifier(binding.ident), [])
              : t.identifier(binding.ident);
            // An empty `prop` is a whole-scope binding (`#row="scope"`): the scope itself.
            const scopeRead =
              binding.prop === '' ? scopeBase : t.memberExpression(scopeBase, t.identifier(binding.prop));
            // `{ label }` — a SHORTHAND property whose key and value are the same
            // identifier: keep the key, rewrite the value (`label: ctx.label`).
            if (
              isObjectKey &&
              t.isObjectProperty(parentNode) &&
              parentNode.shorthand &&
              t.isIdentifier(parentNode.value) &&
              parentNode.value.name === name
            ) {
              parentPath.replaceWith(
                t.objectProperty(t.identifier(name), scopeRead, false, false),
              );
              parentPath.skip();
              return;
            }
            if (!isMemberProp && !isObjectKey) {
              path.replaceWith(scopeRead);
              path.skip();
              return;
            }
          }
        }
      }

      // Phase 14 D-04 — the `$attrs` magic accessor lowers to the bare `attrs`
      // identifier. The spread emitter decides this is a `$attrs` case BEFORE
      // calling rewrite (so it skips the `normalizeAttrs` wrap); this branch
      // turns `{...$attrs}` into the lowered `{...attrs}`. `attrs` is the
      // synthesised binding the per-target shell will introduce when synthesis
      // is un-gated in Plan 14-05.
      //
      // Phase 15 D-19 — `$listeners` lowers to bare `attrs` as well (Solid's
      // listener cluster is the SAME rest-of-props bucket as `$attrs`;
      // splitProps yields ONE bucket and both `$attrs` + `$listeners`
      // resolve to it). Routing the rewrite directly into `attrs` avoids
      // declaring a separate `const $listeners = attrs` line — that decl
      // would read `attrs` outside JSX and trip eslint-plugin-solid's
      // `solid/reactivity` rule (every reactive variable must be consumed
      // inside JSX / createEffect / event handlers). Inlining at the JSX
      // call site keeps the reactivity check satisfied.
      if (name === '$attrs' || name === '$listeners') {
        const parent = path.parent;
        if (
          (t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent)) &&
          parent.property === path.node
        ) {
          return;
        }
        if (t.isObjectProperty(parent) && parent.key === path.node && !parent.computed) {
          return;
        }
        path.replaceWith(t.identifier('attrs'));
        path.skip();
        return;
      }

      // Spike-012 NEW-4 — a keyless `<For>` item alias is a RAW value in the
      // loop body; leave it bare even if the same name is also a `$computed`
      // (the loop param lexically shadows the memo). Guard BEFORE the computed /
      // invoke-accessor rewrite so `item` never becomes `item()` inside the loop.
      if (loopValueBindings?.has(name)) return;

      const isComputed = computedNames.has(name);
      const isInvokeAccessor = invokeAccessors?.has(name) ?? false;
      // Both branches rewrite bare references to `name()` — computed getters
      // and loop-index accessors share the same wrap-in-CallExpression shape.
      // Only when the identifier is used as a value (not as a callee — already
      // a call, not as a property key, not in a declaration).
      if (!isComputed && !isInvokeAccessor) return;

      const parentPath = path.parentPath;
      /* v8 ignore next -- defensive: a traversed Identifier always has a parentPath */
      if (!parentPath) return;

      // Skip: already being called → `remaining()`
      if (parentPath.isCallExpression() && parentPath.node.callee === path.node) return;
      // Skip: property key in member expression → `obj.remaining`
      if (
        parentPath.isMemberExpression() &&
        parentPath.node.property === path.node &&
        !parentPath.node.computed
      )
        return;
      // Skip: object property key in shorthand or non-computed form
      if (
        parentPath.isObjectProperty() &&
        parentPath.node.key === path.node &&
        !parentPath.node.computed
      ) {
        // Shorthand `{ index }` would otherwise lose its value half on rewrite;
        // expand to `{ index: index() }` to keep the rewrite well-formed.
        if (parentPath.node.shorthand) {
          parentPath.node.shorthand = false;
          parentPath.node.value = t.callExpression(t.identifier(name), []);
          path.skip();
        }
        return;
      }

      path.replaceWith(t.callExpression(t.identifier(name), []));
      path.skip();
    },

    CallExpression(path) {
      const callee = path.node.callee;
      if (!t.isIdentifier(callee)) return;

      // $classSelector('grip') → ".grip" — same lowering as the <script> path
      // (rewriteScript.ts); both hooks call the SAME shared helper so they
      // cannot drift (Pitfall 4). Handled BEFORE the $emit-only early-return so
      // a :attr-position $classSelector is rewritten.
      if (callee.name === '$classSelector') {
        lowerClassSelectorCall(path);
        return;
      }

      if (callee.name !== '$emit') return;

      const args = path.node.arguments;
      if (args.length === 0) return;
      const firstArg = args[0]!;
      if (!t.isStringLiteral(firstArg)) return;

      const eventName = firstArg.value;
      const propName = toSolidEventPropName(eventName);
      const restArgs = args.slice(1).filter((a) => !t.isJSXNamespacedName(a)) as Array<
        t.Expression | t.SpreadElement | t.ArgumentPlaceholder
      >;
      const replacement = t.optionalCallExpression(
        t.memberExpression(t.identifier('_props'), t.identifier(propName)),
        restArgs,
        true,
      );
      path.replaceWith(replacement);
    },
  });

  const stmt = wrapper.program.body[0]!;
  const raw = !t.isExpressionStatement(stmt)
    ? /* v8 ignore next -- defensive: the wrapper is built from a single ExpressionStatement, so this arm is unreachable */
      generate(cloned, GEN_OPTS).code
    : generate(stmt.expression, GEN_OPTS).code;
  return flattenInlineCode(raw);
}
