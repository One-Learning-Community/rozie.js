/**
 * rewriteRozieIdentifiers — Plan 04-02 Task 1 (React target).
 *
 * Walks a CLONED Babel Program and rewrites Rozie-specific magic accessors
 * into React-idiomatic identifier shapes per RESEARCH.md Pattern 2 (lines
 * 466-501) verbatim:
 *
 *   - `$props.value` (model: true) read   → `value`              (NO .value — useState/useControllableState return T directly)
 *   - `$props.value = X` (model write)    → `setValue(X)`         (CallExpression replacing the AssignmentExpression)
 *   - `$props.value += X` (model compound) → `setValue(prev => prev + X)`  (Pitfall 6 functional updater for concurrent-safe semantics)
 *   - `$props.step` (non-model) read      → `props.step`
 *   - `$data.foo` read                    → `foo`                (bare local from useState)
 *   - `$data.foo = X`                     → `setFoo(X)`
 *   - `$data.foo += 1`                    → `setFoo(prev => prev + 1)`
 *   - `$data.foo.bar = X` nested write    → emit ROZ521, leave AST unchanged (Pitfall 7)
 *   - `$refs.foo` read                    → `foo.current`
 *   - `$slots.foo` (boolean check)        → `(props.renderFoo ?? props.slots?.['foo'])`  (Phase 07.3.2 Plan 08 — merge guard with dynamic-name fallback; mirrors rewriteTemplateExpression)
 *   - `$slotted.foo`                       → `[]`  (quick 260807-cor D4 — compile-time constant; live only on Lit)
 *   - `$emit('search', q)`                → `props.onSearch?.(q)`  (camelCase + on-prefix + optional-chain)
 *
 * `$onMount`/`$onUnmount`/`$onUpdate` calls are NOT mutated by this pass —
 * they're consumed STRUCTURALLY from `ir.lifecycle` by emitScript (Task 2).
 *
 * Per CONTEXT D-08 collected-not-thrown: never throws on user input.
 *
 * Per Phase 2 D-T-2-01-04 CJS-interop pattern: normalize `@babel/traverse`
 * default-export at import time.
 *
 * @experimental — shape may change before v1.0
 */

import type { NodePath } from '@babel/traverse';
import _traverse from '@babel/traverse';
import type { File } from '@babel/types';
import * as t from '@babel/types';
import type { Diagnostic, IRComponent } from '@rozie/core';
import { isInTypePosition, RozieErrorCode } from '@rozie/core';
import { portalKey } from '../../../../core/src/ir/types.js';
import {
  DECONFLICT_SUFFIX,
  deconflictGeneratedSymbols,
  generatedSetterNames,
  type GeneratedSymbolGroup,
  setterCollisionRenames,
  subtreeReads,
  topLevelBindingCollisionRenames,
} from '../../../../core/src/rewrite/deconflict.js';
import { getHoistableModuleLetNames } from './hoistModuleLet.js';
import { lowerClassSelectorCall } from './lowerClassSelectorCall.js';
import { reactGeneratedBindingNames } from './reactGeneratedNames.js';

// CJS interop normalization (Phase 2 D-T-2-01-04 pattern).
type TraverseFn = typeof import('@babel/traverse').default;
const traverse: TraverseFn =
  typeof _traverse === 'function'
    ? (_traverse as TraverseFn)
    : (_traverse as unknown as { default: TraverseFn }).default;

/**
 * Decide whether a `$refs.X` / `$el` access should lower to a non-null
 * assertion (`foo.current!`) instead of the default nullable handle
 * (`foo.current`).
 *
 * Ported verbatim from the Angular target's `refLowersToNonNull`
 * (`packages/targets/angular/src/rewrite/rewriteScript.ts`) — quick task
 * 260520-w18 bug class 1. Each target package owns its own copy of this
 * helper per the per-package `cloneProgram.ts` convention.
 *
 * The nullable handle is the safe DEFAULT — a ref whose element is `r-if`-gated
 * (e.g. Dropdown's `panelEl`) is genuinely null before it renders, and guard
 * code like `if (!$refs.panelEl) return` depends on the handle yielding `null`.
 *
 * Two contexts prove the author has asserted the element exists:
 *
 *   1. The author wrote a NON-optional access on it — `$refs.X.method()` /
 *      `$refs.X.prop` — so each independent nullable lowering would otherwise
 *      defeat TS narrowing across an earlier `if (!$refs.X) return` (TS18047).
 *   2. It is handed to a function/constructor call — `flatpickr($refs.inputEl)`,
 *      `new SortableJS($el, …)`, `new Editor({ element: $refs.editorEl })` —
 *      the canonical engine-wrapper pattern. The host element a vanilla-JS
 *      engine mounts into is unconditional by construction; passing a
 *      possibly-`null` value into a typed engine constructor is TS18047. The
 *      walk steps out through enclosing object/array literals so
 *      `{ element: $refs.editorEl }` is recognised as "passed into `new Editor(...)`".
 */
function refLowersToNonNull(
  path: NodePath<t.MemberExpression> | NodePath<t.OptionalMemberExpression>,
): boolean {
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
   * `onX` handler-prop names a `<script>` `$emit('x', …)` was lowered to read
   * through `_onXRef.current`. The emitter declares one
   * `const _onXRef = useRef(props.onX); _onXRef.current = props.onX;` pair per
   * name so the call always reaches the consumer's LATEST handler.
   */
  emitRefPropNames: Set<string>;
}

/** Convert an event name (`'search'` / `'value-change'`) to a `props.onX` field name (`onSearch` / `onValueChange`). */
function toReactEventPropName(eventName: string): string {
  // Hyphen / underscore split + camelCase + 'on' prefix.
  const parts = eventName.split(/[-_]/).filter(Boolean);
  if (parts.length === 0) return 'on';
  const camel = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  return 'on' + camel;
}

/** Capitalize first letter of a name: `value` → `Value`, `hovering` → `Hovering`. */
/**
 * Quick 261213-97y — THE rename map for top-level `<script>` bindings on React: the union of
 * - bindings named like a generated setter (`function setOpen` -> `setOpen$local`, an import ->
 *   `setOpen$import`), and
 * - bindings named like a synthesized internal this component mints (`const attrs`, `const
 *   props` -> `$local`; `reactGeneratedBindingNames`).
 * A setter-named `$expose` verb IS renamed (the public handle key stays the verb name, see
 * `topLevelRenames.ts`); a verb named like a synthesized internal is not. `emitScript` applies the map to the script clone and
 * `emitReact` applies the same map to the IR (template, listeners, dependency lists), so the two
 * can never diverge.
 */
export function reactTopLevelRenames(program: File, ir: IRComponent): Map<string, string> {
  const renames = setterCollisionRenames(program, ir);
  const exposeVerbs = new Set<string>((ir.expose ?? []).map((e) => e.name));
  for (const [from, to] of topLevelBindingCollisionRenames(
    program,
    reactGeneratedBindingNames(ir),
    exposeVerbs,
  )) {
    if (!renames.has(from)) renames.set(from, to);
  }
  return renames;
}

function capitalize(name: string): string {
  if (name.length === 0) return name;
  return name.charAt(0).toUpperCase() + name.slice(1);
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

/**
 * Detect whether `expr` reads the magic accessor `<accessor>.<name>` anywhere
 * inside it (e.g. `$data.points` inside `[...$data.points.slice(-19), next]`).
 *
 * Walks the expression's own subtree only; nested function bodies count too
 * (a stale read inside an inline callback is just as stale). Returns true on
 * the first match.
 */
function exprReadsAccessor(
  expr: t.Expression,
  accessor: '$data' | '$props',
  name: string,
): boolean {
  let found = false;
  const file = t.file(t.program([t.expressionStatement(expr)]));
  try {
    traverse(file, {
      MemberExpression(path) {
        if (path.node.computed) return;
        const o = path.node.object;
        const pr = path.node.property;
        if (t.isIdentifier(o) && o.name === accessor && t.isIdentifier(pr) && pr.name === name) {
          found = true;
          path.stop();
        }
      },
      OptionalMemberExpression(path) {
        if (path.node.computed) return;
        const o = path.node.object;
        const pr = path.node.property;
        if (t.isIdentifier(o) && o.name === accessor && t.isIdentifier(pr) && pr.name === name) {
          found = true;
          path.stop();
        }
      },
    });
  } catch {
    // Defensive (D-08) — never throw on an unusual AST shape.
  }
  return found;
}

/**
 * Rewrite every `<accessor>.<name>` SELF-REFERENCE inside `expr` to a bare
 * `Identifier(paramName)`. Used to build the React functional-updater form:
 * `$data.points = f($data.points)` → `setPoints(prev => f(prev))` so the
 * `prev` is always the latest state, never a stale closure capture.
 *
 * Only the SAME-name accessor reads are rewritten; reads of OTHER state /
 * props pass through untouched and flow into the normal MemberExpression
 * rewrite downstream. Mutates `expr` in place.
 */
function rewriteSelfReadsToParam(
  expr: t.Expression,
  accessor: '$data' | '$props',
  name: string,
  paramName: string,
): void {
  const file = t.file(t.program([t.expressionStatement(expr)]));
  try {
    traverse(file, {
      MemberExpression(path) {
        if (path.node.computed) return;
        const o = path.node.object;
        const pr = path.node.property;
        if (t.isIdentifier(o) && o.name === accessor && t.isIdentifier(pr) && pr.name === name) {
          path.replaceWith(t.identifier(paramName));
          path.skip();
        }
      },
      OptionalMemberExpression(path) {
        if (path.node.computed) return;
        const o = path.node.object;
        const pr = path.node.property;
        if (t.isIdentifier(o) && o.name === accessor && t.isIdentifier(pr) && pr.name === name) {
          path.replaceWith(t.identifier(paramName));
          path.skip();
        }
      },
    });
  } catch {
    // Defensive (D-08).
  }
}

/**
 * Detect whether `expr` reads a DISQUALIFYING reactive accessor that would be
 * stale inside a functional updater — i.e. a `$data.<otherKey>` (any key OTHER
 * than the one being written) or a `$props.<modelProp>`. Such reads must NOT be
 * inlined into a `setKey(prev => …)` updater because only `<key>` is threaded
 * through `prev`; every other reactive read would still capture the stale
 * render-time value, so the via-a-local inlining is only behavior-preserving
 * when the derivation is from `<key>` ALONE.
 *
 * Reads of non-model `$props.<x>` (lowered to `props.x`, always the current
 * props param) and free locals are FINE — they are not stale-prone. Returns
 * true on the first disqualifying match. Defensive (D-08): never throws.
 */
function readsDisqualifyingReactiveState(
  expr: t.Expression,
  writtenKey: string,
  modelProps: ReadonlySet<string>,
): boolean {
  let found = false;
  const file = t.file(t.program([t.expressionStatement(expr)]));
  const check = (o: t.Node, pr: t.Node): void => {
    if (!t.isIdentifier(o) || !t.isIdentifier(pr)) return;
    if (o.name === '$data' && pr.name !== writtenKey) {
      found = true;
    } else if (o.name === '$props' && modelProps.has(pr.name)) {
      found = true;
    } else if (o.name === '$model' && modelProps.has(pr.name)) {
      // $model normalizes to $props upstream, but guard defensively in case
      // this helper ever runs before normalization.
      found = true;
    }
  };
  try {
    traverse(file, {
      MemberExpression(path) {
        if (path.node.computed) return;
        check(path.node.object, path.node.property);
        if (found) path.stop();
      },
      OptionalMemberExpression(path) {
        if (path.node.computed) return;
        check(path.node.object, path.node.property);
        if (found) path.stop();
      },
    });
  } catch {
    // Defensive (D-08) — treat an unusual AST as "cannot prove safe" → disqualify.
    return true;
  }
  return found;
}

/**
 * quick 260718-uvo — conservative derived-local dataflow.
 *
 * When a `$data.<stateName>` write's RHS is a bare local `Identifier` that was
 * assigned by a single `const`/`let` declarator whose initializer is derived
 * SOLELY from the SAME `$data.<stateName>` and is consumed EXACTLY ONCE (only as
 * this write's RHS), return the inlinable initializer expression (a CLONE) plus
 * the declarator's NodePath so the caller can remove the now-dead declarator.
 * Otherwise return `null` and the caller falls back to the current
 * `setKey(local)` behavior.
 *
 * The five conservative gates (all must hold):
 *   1. `rhs` is a bare `Identifier` (not member/call/etc.).
 *   2. It resolves to a SINGLE never-reassigned `const`/`let` declarator (with an
 *      initializer) in the SAME enclosing function scope as the write.
 *   3. The initializer READS the same `$data.<stateName>` (the derivation source).
 *   4. The initializer is derived SOLELY from that key — it reads no OTHER
 *      `$data.<k>` and no `$props.<modelProp>` that would itself be stale in the
 *      updater.
 *   5. The local is consumed EXACTLY ONCE, and that one reference is THIS write's
 *      RHS — guaranteeing no other reader observes the pre-write value.
 *
 * Wrapped in try/catch (D-08): never throws on an unusual AST — returns null and
 * falls back.
 */
function resolveInlinableDerivedLocal(
  assignPath: NodePath<t.AssignmentExpression>,
  rhs: t.Expression,
  stateName: string,
  modelProps: ReadonlySet<string>,
): { init: t.Expression; declaratorPath: NodePath<t.VariableDeclarator> } | null {
  try {
    // (1) bare identifier RHS.
    if (!t.isIdentifier(rhs)) return null;
    const localName = rhs.name;

    // (2) single never-reassigned const/let declarator in the same function scope.
    const binding = assignPath.scope.getBinding(localName);
    if (!binding) return null;
    if (binding.kind !== 'const' && binding.kind !== 'let') return null;
    if (!binding.constant) return null; // reassigned let → disqualify.
    if (binding.scope.getFunctionParent() !== assignPath.scope.getFunctionParent()) {
      return null;
    }
    const declPath = binding.path;
    if (!declPath.isVariableDeclarator()) return null;
    // The declarator id MUST be a plain Identifier binding EXACTLY this local —
    // never a destructuring pattern (`const { stack, restoreQuery } = f(…)`).
    // A pattern's initializer is NOT the local's value (it is the whole
    // destructured source), and removing the declarator would also kill sibling
    // bindings that other code still reads. Both make inlining unsafe.
    if (!t.isIdentifier(declPath.node.id) || declPath.node.id.name !== localName) {
      return null;
    }
    const init = declPath.node.init;
    if (!init || !t.isExpression(init)) return null;

    // (5) consumed exactly once, and that reference IS this write's RHS.
    if (binding.references !== 1) return null;
    if (binding.referencePaths.length !== 1) return null;
    if (binding.referencePaths[0]!.node !== rhs) return null;

    // (3) initializer reads the same $data.<stateName> (the derivation source).
    if (!exprReadsAccessor(init, '$data', stateName)) return null;

    // (4) derived SOLELY from that key — no other stale-prone reactive read.
    if (readsDisqualifyingReactiveState(init, stateName, modelProps)) return null;

    return { init, declaratorPath: declPath };
  } catch {
    // Defensive (D-08) — never throw on an unusual AST shape; fall back.
    return null;
  }
}

/**
 * quick 260718-uvo — PRE-PASS: normalize the "compute-then-commit" via-a-local
 * `$data` write into the direct-RHS shape BEFORE the main lowering traverse.
 *
 * This MUST run before the main `traverse` because that pass lowers every
 * `$data.<key>` read to its bare local — which would strip the `$data.<key>`
 * self-read out of the declarator's initializer and defeat the
 * `exprReadsAccessor` functional-updater gate. Running here, on the still-magic
 * AST, we transform a qualifying
 *
 *   const next = $data.items.concat([x]); $data.items = next
 *
 * into the exactly-equivalent direct-RHS form
 *
 *   $data.items = $data.items.concat([x])
 *
 * and delete the now-dead declarator. The main traverse's EXISTING literal
 * `exprReadsAccessor` → `rewriteSelfReadsToParam` → `setKey(prev => …)` path then
 * lowers it BYTE-IDENTICALLY to the direct-RHS control — no new emit shape, just
 * a wider set of inputs reaching the concurrent-safe updater. Conservative: only
 * fires under the five gates in `resolveInlinableDerivedLocal`; any deviation is
 * left untouched. Wrapped in try/catch (D-08): never throws.
 */
function inlineDerivedLocalDataWrites(
  program: File,
  dataNames: ReadonlySet<string>,
  modelProps: ReadonlySet<string>,
): void {
  try {
    traverse(program, {
      AssignmentExpression(path) {
        const node = path.node;
        if (node.operator !== '=') return;
        const left = node.left;
        if (!t.isMemberExpression(left) || left.computed) return;
        const obj = left.object;
        const prop = left.property;
        if (!t.isIdentifier(obj) || obj.name !== '$data') return;
        if (!t.isIdentifier(prop) || !dataNames.has(prop.name)) return;

        const inlinable = resolveInlinableDerivedLocal(path, node.right, prop.name, modelProps);
        if (!inlinable) return;

        // Clone the un-lowered initializer (still contains `$data.<key>`) BEFORE
        // removing the declarator. Guard the removal (D-08): only inline when the
        // dead declarator is safely removed — otherwise leave the shape untouched
        // so no orphaned `const next = …` and no double-evaluation can occur.
        const clonedInit = t.cloneNode(inlinable.init, /* deep */ true);
        try {
          inlinable.declaratorPath.remove();
        } catch {
          return; // removal failed → do NOT inline; fall back to current behavior.
        }
        node.right = clonedInit;
        path.skip();
      },
    });
  } catch {
    // Defensive (D-08) — never throw on an unusual AST; leave the program as-is.
  }
}

/**
 * quick 261205-m0z (D-02, P-5) — copy-mutate-commit registry writes.
 *
 * The context-registry `unregister` idiom
 *
 *   const n = { ...$data.reg }; delete n[id]; $data.reg = n
 *
 * is NOT covered by the via-a-local pre-pass above (the local is referenced more
 * than once: the delete and the commit). Lowered naively it becomes
 * `const n = { ...reg }; delete n[id]; setReg(n)` over a copy of the RENDER-TIME
 * `reg`, so two `unregister` calls in ONE React commit (two <Layer>s / <Column>s
 * unmounting together) each commit a copy of the same stale registry and the last
 * write wins — one removal is lost.
 *
 * This pass rewrites a qualifying run of CONSECUTIVE statements in one block
 *
 *   const L = { ...$data.K, … }            (or an array literal led by `...$data.K`)
 *   delete L[…]  /  L[…] = v  /  L.x = v   (one or more, direct members of L only)
 *   $data.K = L
 *
 * into ONE block-bodied functional updater over a fresh copy:
 *
 *   setK(prev => { const L = { ...prev, … }; delete L[…]; return L })
 *
 * which is pure under StrictMode's double-invoked updaters (the copy is made
 * inside the updater, the mutations only touch that copy) and merges across a
 * commit. Gates (ALL must hold; anything else falls through untouched):
 *   - declaration, ≥1 middle statements, commit are consecutive in one block;
 *   - `const` with a plain identifier id, K a known `$data` name;
 *   - initializer: object/array literal whose FIRST member is a spread of `$data.K`;
 *   - middle statements: `delete L[…]` / `L[…] = v` / `L.x = v` ONLY — no mutator
 *     calls, no nested-member writes (a deep write would mutate shared `prev`);
 *   - no other reactive read in the run (`readsDisqualifyingReactiveState`), no
 *     `await` / `yield`, no identifier already named `prev`;
 *   - the commit is a plain `=` of `$data.K` from the bare local, and the local has
 *     no reference outside the middle statements and the commit.
 * Wrapped in try/catch (D-08): never throws.
 */
function lowerCopyMutateCommitWrites(
  program: File,
  dataNames: ReadonlySet<string>,
  modelProps: ReadonlySet<string>,
): void {
  const isDataKey = (n: t.Node | null | undefined): string | null => {
    if (!n || !t.isMemberExpression(n) || n.computed) return null;
    if (!t.isIdentifier(n.object) || n.object.name !== '$data') return null;
    if (!t.isIdentifier(n.property) || !dataNames.has(n.property.name)) return null;
    return n.property.name;
  };
  const containsIdentifier = (node: t.Node, name: string): boolean => {
    let hit = false;
    const file = t.file(t.program([t.expressionStatement(node as t.Expression)]));
    traverse(file, {
      Identifier(p) {
        if (p.node.name === name) {
          hit = true;
          p.stop();
        }
      },
      AwaitExpression(p) {
        if (name === '#await') {
          hit = true;
          p.stop();
        }
      },
      YieldExpression(p) {
        if (name === '#await') {
          hit = true;
          p.stop();
        }
      },
    });
    return hit;
  };
  const hasAwaitOrYield = (node: t.Node): boolean => containsIdentifier(node, '#await');

  const tryRun = (
    blockPath: NodePath<t.BlockStatement> | NodePath<t.Program>,
    stmts: t.Statement[],
    start: number,
  ): boolean => {
    const decl = stmts[start];
    if (!t.isVariableDeclaration(decl) || decl.kind !== 'const' || decl.declarations.length !== 1) {
      return false;
    }
    const declarator = decl.declarations[0]!;
    if (!t.isIdentifier(declarator.id)) return false;
    const local = declarator.id.name;
    const init = declarator.init;
    if (!init) return false;

    // initializer: object/array literal led by a spread of `$data.K`.
    let key: string | null = null;
    if (t.isObjectExpression(init)) {
      const first = init.properties[0];
      if (!first || !t.isSpreadElement(first)) return false;
      key = isDataKey(first.argument);
    } else if (t.isArrayExpression(init)) {
      const first = init.elements[0];
      if (!first || !t.isSpreadElement(first)) return false;
      key = isDataKey(first.argument);
    } else {
      return false;
    }
    if (key === null) return false;
    if (readsDisqualifyingReactiveState(init, key, modelProps)) return false;
    if (hasAwaitOrYield(init) || containsIdentifier(init, 'prev') || containsIdentifier(init, local)) {
      return false;
    }

    // middle statements (≥1) then the commit, all consecutive.
    let i = start + 1;
    const middle: t.ExpressionStatement[] = [];
    while (i < stmts.length) {
      const st = stmts[i]!;
      if (!t.isExpressionStatement(st)) break;
      const e = st.expression;
      // a `$data.<key> = …` statement is the COMMIT, never a middle statement.
      if (t.isAssignmentExpression(e) && isDataKey(e.left) !== null) break;
      let member: t.MemberExpression | null = null;
      let rhs: t.Expression | null = null;
      if (t.isUnaryExpression(e) && e.operator === 'delete' && t.isMemberExpression(e.argument)) {
        member = e.argument;
      } else if (t.isAssignmentExpression(e) && e.operator === '=' && t.isMemberExpression(e.left)) {
        member = e.left;
        rhs = e.right;
      }
      if (!member) break; // not a middle statement → must be the commit
      if (!t.isIdentifier(member.object) || member.object.name !== local) return false;
      const parts: t.Node[] = [];
      if (member.computed) parts.push(member.property);
      if (rhs) parts.push(rhs);
      for (const part of parts) {
        if (!t.isExpression(part)) return false;
        if (
          containsIdentifier(part, local) ||
          containsIdentifier(part, 'prev') ||
          hasAwaitOrYield(part) ||
          readsDisqualifyingReactiveState(part, key, modelProps)
        ) {
          return false;
        }
      }
      middle.push(st);
      i++;
    }
    if (middle.length === 0) return false;
    const commit = stmts[i];
    if (!commit || !t.isExpressionStatement(commit)) return false;
    const ce = commit.expression;
    if (!t.isAssignmentExpression(ce) || ce.operator !== '=') return false;
    if (isDataKey(ce.left) !== key) return false;
    if (!t.isIdentifier(ce.right) || ce.right.name !== local) return false;

    // the local has NO reference outside the middle statements + the commit.
    const expected = new Set<t.Node>();
    for (const m of middle) {
      const e = m.expression;
      const member = t.isUnaryExpression(e)
        ? (e.argument as t.MemberExpression)
        : ((e as t.AssignmentExpression).left as t.MemberExpression);
      expected.add(member.object);
    }
    expected.add(ce.right);
    let stray = false;
    blockPath.traverse({
      Identifier(p) {
        if (p.node.name !== local) return;
        if (p.node === declarator.id) return;
        const parent = p.parent;
        // a property key / member property named like the local is harmless.
        if (t.isMemberExpression(parent) && parent.property === p.node && !parent.computed) return;
        if (t.isObjectProperty(parent) && parent.key === p.node && !parent.computed && parent.value !== p.node) return;
        // any other non-reference position (binding / assignment target) is a
        // (re)definition → bail; a plain reference must be one of the expected nodes.
        if (!expected.has(p.node)) {
          stray = true;
          p.stop();
        }
      },
    });
    if (stray) return false;

    // Build `setK(prev => { <decl'>; <middle>; return L })` with the self-reads → prev.
    const body: t.Statement[] = [
      t.cloneNode(decl, true),
      ...middle.map((m) => t.cloneNode(m, true)),
    ];
    const wrap = t.file(t.program(body));
    const toPrev = (pth: NodePath<t.MemberExpression> | NodePath<t.OptionalMemberExpression>): void => {
      const n = pth.node;
      if (n.computed) return;
      if (t.isIdentifier(n.object) && n.object.name === '$data' && t.isIdentifier(n.property) && n.property.name === key) {
        pth.replaceWith(t.identifier('prev'));
        pth.skip();
      }
    };
    traverse(wrap, { MemberExpression: toPrev, OptionalMemberExpression: toPrev });
    const updaterBody: t.Statement[] = [...wrap.program.body, t.returnStatement(t.identifier(local))];
    const setterCall = t.callExpression(t.identifier('set' + capitalize(key)), [
      t.arrowFunctionExpression([t.identifier('prev')], t.blockStatement(updaterBody)),
    ]);
    stmts.splice(start, i - start + 1, t.expressionStatement(setterCall));
    return true;
  };

  const scan = (blockPath: NodePath<t.BlockStatement> | NodePath<t.Program>): void => {
    try {
      const stmts = blockPath.node.body as t.Statement[];
      for (let k = 0; k < stmts.length; k++) {
        if (tryRun(blockPath, stmts, k)) {
          // keep the (rewritten) tree's scope info honest for later traversals.
          try {
            blockPath.scope.crawl();
          } catch {
            /* best effort */
          }
        }
      }
    } catch {
      // Defensive (D-08) — never throw; leave the block as-is.
    }
  };

  try {
    traverse(program, {
      BlockStatement: (p) => scan(p),
      Program: (p) => scan(p),
    });
  } catch {
    // Defensive (D-08).
  }
}

/**
 * Build the per-state setter call.
 *
 *   - plain `=` with NO self-read of the same state  → `setName(rhs)`
 *   - plain `=` whose RHS reads the SAME state        → `setName(prev => rhs')`
 *     (functional updater; `rhs'` has the self-reads rewritten to `prev`)
 *   - compound `+=` etc.                              → `setName(prev => prev OP rhs)`
 *
 * The functional-updater form for plain `=` (Pitfall 6, extended) is what
 * keeps `$data.points = [...$data.points.slice(-19), next]` correct: React's
 * `setX(value)` form captures the rendered-time `points`, so a setter pinned
 * by `setInterval` rebuilds from a stale array forever. `setX(prev => ...)`
 * always receives the current state. `accessor` selects which magic accessor
 * counts as the self-reference ($data for state writes, $props for model
 * writes).
 */
function buildSetterCall(
  stateName: string,
  operator: string,
  rhs: t.Expression,
  accessor: '$data' | '$props',
): t.CallExpression {
  const setterName = 'set' + capitalize(stateName);
  if (operator === '=') {
    if (exprReadsAccessor(rhs, accessor, stateName)) {
      // Functional updater — rewrite the self-reads to the `prev` param so the
      // updater is concurrent-safe and free of stale-closure capture.
      rewriteSelfReadsToParam(rhs, accessor, stateName, 'prev');
      const arrow = t.arrowFunctionExpression([t.identifier('prev')], rhs);
      return t.callExpression(t.identifier(setterName), [arrow]);
    }
    return t.callExpression(t.identifier(setterName), [rhs]);
  }
  const binOp = COMPOUND_OP_MAP[operator];
  if (!binOp) {
    return t.callExpression(t.identifier(setterName), [rhs]);
  }
  const arrow = t.arrowFunctionExpression(
    [t.identifier('prev')],
    t.binaryExpression(binOp, t.identifier('prev'), rhs),
  );
  return t.callExpression(t.identifier(setterName), [arrow]);
}

/**
 * Phase 18 (Req 2) — normalize the producer-side two-way-write sigil `$model`
 * to `$props` across the cloned Program, in place.
 *
 * `$model.X` is the producer-side sigil for writing a `model: true` prop. By
 * contract it is model-only: Wave 1's core semantic pass already emitted
 * ROZ205 / ROZ113 for `$model.<nonModelProp>` / `$model.<nonExistent>` BEFORE
 * lowering, so every `$model.X` reaching the emitter is a declared model prop.
 * `$model` is ALWAYS a member-expression object (it is deliberately NOT in
 * STABLE_IDENTIFIERS, D-03), so renaming the object Identifier of every
 * non-computed Member/OptionalMember expression from `$model` → `$props` routes
 * the read/write through the IDENTICAL `$props.<modelProp>` lowering and yields
 * byte-identical emit. Reuse, not reimplement.
 */
function normalizeModelAccessor(program: File): void {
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

/**
 * Phase 61 Plan 05 risk A — declare-then-assign ref shadow.
 *
 * The accessor-`$refs` deconfliction group (in `rewriteRozieIdentifiers`) only
 * catches a `const X = $refs.X` INIT-shape self-shadow, AND it runs AFTER
 * `hoistModuleLet` has already removed/rewritten the declaration. A
 * declare-then-assign module-let — `let anchorEl = null; … anchorEl = $refs.anchorEl`
 * (the canonical "populate the ref handle inside `$onMount`" form) — collides
 * with the ref-const the emitter mints for `ref="anchorEl"` in TWO ways:
 *   1. `hoistModuleLet` hoists the module-let (it is referenced from the
 *      `$onMount` body) → `const anchorEl = useRef(null)`.
 *   2. emitScript generates the ref-const → a SECOND `const anchorEl = useRef(...)`.
 * Two `anchorEl` bindings → TS2451 redeclare.
 *
 * Fix: rename the colliding module-`let` (the renameable side — `refNames` are
 * the contract) to `<name>$local` on the freshly-cloned Program BEFORE
 * `hoistModuleLet` and the ref-const generation run. The hoist then lifts
 * `anchorEl$local` to its own `useRef`, and the ref-const keeps the bare name.
 *
 * Gated on EITHER of two signals:
 *   1. an actual `$refs.<name>` read ANYWHERE in the program (the original
 *      declare-then-assign signal — `anchorEl = $refs.anchorEl`), OR
 *   2. (Phase 73 item #9) the module-`let` is ITSELF reachable from a
 *      lifecycle hook/watcher/`$expose` verb/template-called helper — i.e.
 *      `hoistModuleLet` WILL hoist it regardless of whether it ever reads
 *      `$refs.<name>`. The chartjs case: `let chart = null` populated from
 *      `new Chart(...)` (never `$refs.chart`), colliding with `ref="chart"`
 *      on the canvas element. Signal 1 alone missed this — the collision
 *      still fires because BOTH sides mint a `useRef` regardless of how the
 *      let's value was produced.
 * A non-colliding module-let (no ref-name match) stays byte-identical either
 * way. MUST run on the freshly-cloned, not-yet-mutated Program (scope cache
 * valid, and `getHoistableModuleLetNames` needs the pre-hoist shape).
 * Mutates `program` in place.
 */
export function deconflictDeclareThenAssignRef(program: File, ir: IRComponent): void {
  const refNames = new Set(ir.refs.map((r) => r.name));
  if (refNames.size === 0) return;

  // Phase 73 item #9 — names `hoistModuleLet` WILL hoist regardless of a
  // direct `$refs.X` read (computed lazily; cheap no-op when there are no
  // module-lets at all).
  const hoistableLetNames = getHoistableModuleLetNames(program, ir);

  // Collect program-scope `let` declarator names that collide with a ref name
  // AND (a) whose program scope reads `$refs.<name>` somewhere (the declare-
  // then-assign signal — a `const X = $refs.X` init-shape is already handled
  // by the accessor group; this catches the `let`-declared, later-assigned
  // form) OR (b) that `hoistModuleLet` will hoist independent of any `$refs.X`
  // read (Phase 73 item #9 — the chartjs case).
  const targets = new Set<string>();
  for (const stmt of program.program.body) {
    if (!t.isVariableDeclaration(stmt) || stmt.kind !== 'let') continue;
    for (const decl of stmt.declarations) {
      if (!t.isIdentifier(decl.id)) continue;
      const name = decl.id.name;
      if (!refNames.has(name)) continue;
      // Only-on-collision: require EITHER an actual `$refs.<name>` read in
      // the program (signal 1) OR that this let is independently reachable
      // from a hook/watcher/$expose/template-called helper — i.e. would be
      // hoisted regardless (signal 2, Phase 73 item #9).
      if (subtreeReads(program.program, '$refs', name) || hoistableLetNames.has(name)) {
        targets.add(name);
      }
    }
  }
  if (targets.size === 0) return;

  // Rename atomically via the program scope (declaration + every reference).
  traverse(program, {
    Program(path) {
      for (const name of targets) {
        const binding = path.scope.getBinding(name);
        if (binding && binding.scope === path.scope) {
          path.scope.rename(name, `${name}${DECONFLICT_SUFFIX}`);
        }
      }
      path.stop();
    },
  });
}

/**
 * Detect whether a MemberExpression LHS represents a NESTED write
 * (e.g., `$data.todo.title = X`). Returns the root `$data`/`$props`
 * Identifier name when so; null otherwise.
 */
function nestedWriteRoot(left: t.LVal | t.OptionalMemberExpression): string | null {
  if (!t.isMemberExpression(left)) return null;
  // SHALLOW write would be MemberExpression{object: Identifier('$data'), property: Identifier('field')}.
  // NESTED write would be MemberExpression{object: MemberExpression{...$data.X}, property: Identifier('subField')}.
  if (!t.isMemberExpression(left.object) && !t.isOptionalMemberExpression(left.object)) {
    return null;
  }
  // Walk to root.
  let node: t.Node = left.object;
  while (
    (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) &&
    (t.isMemberExpression(node.object) || t.isOptionalMemberExpression(node.object))
  ) {
    node = node.object;
  }
  if (!t.isMemberExpression(node) && !t.isOptionalMemberExpression(node)) return null;
  const root = node.object;
  if (!t.isIdentifier(root)) return null;
  if (root.name !== '$data' && root.name !== '$props') return null;
  return root.name;
}

/**
 * quick 260718-uvq — ROZ207 partial nested-`$data` reactive lowering.
 *
 * For the statically-analyzable COVERED subset, emit a REACTIVE immutable-
 * replace of the top-level `$data` key instead of a silent in-place mutation.
 * The "next value" expressions below are target-agnostic given a `mkPrev()`
 * factory that returns a FRESH clone of the current-value expression each call
 * (React `prev`, Solid `key()`, Angular `a`, Lit `this._key.value`). React wraps
 * them in its functional-updater setter idiom `setKey(prev => …)`.
 *
 * Immutable forms (see PLAN objective):
 *   CW-MEMBER `$data.k.f = rhs`     → `{ ...prev, f: rhs }`
 *   CW-INDEX  `$data.k[n] = rhs`    → `prev.map((__v, __i) => __i === n ? rhs : __v)`
 *   CW-ARRAY  push  `[...prev, ...args]`     unshift `[...args, ...prev]`
 *             pop   `prev.slice(0, -1)`      shift   `prev.slice(1)`
 *             splice(start, del, ...items)
 *               `[...prev.slice(0, start), ...items, ...prev.slice(start + del)]`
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
 * quick 260830-m30 — the INITIALIZER GATE (D2).
 *
 * A computed depth-2 write `$data.<key>[<k>]` is ambiguous between an array
 * index and an object dynamic key. Resolve it ONCE from the DECLARED `<data>`
 * initializer rather than guessing from the key's literal type:
 *
 *   | init kind | `$data.k[E] = rhs`                     | `delete $data.k[E]`   |
 *   |-----------|----------------------------------------|-----------------------|
 *   | object    | `{ ...prev, [E]: rhs }`                | clone-then-delete     |
 *   | array     | `prev.map((__v, __i) => __i === E …)`, | NOT COVERED (a delete |
 *   |           | and only for a non-string key          | leaves a HOLE)        |
 *   | other     | NOT COVERED                            | NOT COVERED           |
 *
 * This SUBSUMES the old CW-INDEX path, which lowered a numeric-literal index to
 * `.map(...)` unconditionally — emitting `{}.map(...)` (a runtime TypeError) for
 * an object-initialized key. Silently-wrong emitted code inside the exempt subset
 * is strictly worse than a loud ROZ207, so `$data.obj[0] = x` now takes the
 * object lowering and a non-literal initializer becomes flagged.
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

/**
 * quick 260830-m30 (D1) — a computed key is COVERED only when it is an
 * `Identifier`, a `StringLiteral` or a `NumericLiteral`. All three are
 * side-effect-free by construction, which is load-bearing for the array
 * lowering: `immutableIndexValue` re-evaluates the key expression ONCE PER
 * ELEMENT inside `.map(...)`. A call, member chain, template literal or binary
 * expression stays ROZ207-flagged. Deliberately conservative.
 */
function isPureKeyExpr(node: t.Node): node is t.Identifier | t.StringLiteral | t.NumericLiteral {
  return t.isIdentifier(node) || t.isStringLiteral(node) || t.isNumericLiteral(node);
}

/** CW-DYNKEY object form: `{ ...prev, [<key>]: rhs }` (COMPUTED property). */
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

/**
 * CW-DYNDELETE (D3) clone-then-delete statements: `const __next = { ...<prev> };
 * delete __next[<key>]; return __next;`. Chosen over rest-omit destructuring and
 * `Object.fromEntries(...filter)` because it is the shape five live corpus sites
 * already hand-write, so it is empirically proven to typecheck under the leaves'
 * TS settings on every target. `__next` is emitted bare (matching the `__v`/`__i`
 * precedent) and is block-scoped by construction, so two deletes cannot collide.
 */
function dynDeleteStatements(prev: t.Expression, keyExpr: t.Expression): t.Statement[] {
  return [
    t.variableDeclaration('const', [
      t.variableDeclarator(
        t.identifier('__next'),
        t.objectExpression([t.spreadElement(prev)]),
      ),
    ]),
    t.expressionStatement(
      t.unaryExpression(
        'delete',
        t.memberExpression(t.identifier('__next'), keyExpr, /* computed */ true),
      ),
    ),
  ];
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
      if (args.length < 2) return null; // need start + deleteCount to rebuild immutably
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

/**
 * Detect a COVERED nested `$data` assignment (CW-MEMBER / CW-INDEX). Returns the
 * top-level key plus the target-agnostic immutable "next value" builder input,
 * or null when the write is NOT in the covered predicate (→ ROZ207 owns it).
 *
 * Predicate: plain `=` AssignmentExpression in statement-context; LHS is
 * `$data.<key>.<field>` (both non-computed identifiers → CW-MEMBER) or
 * `$data.<key>[<k>]` with `<k>` a PURE key expression (quick 260830-m30 —
 * CW-DYNKEY / retrofitted CW-INDEX, resolved by the declared-initializer gate).
 * `<key>` must be a declared `<data>` key. Everything else (depth ≥ 3, impure
 * key expression, non-literal `<data>` initializer, compound `+=`) returns null.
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
  const base = left.object; // must be `$data.<key>`
  if (!t.isMemberExpression(base) || base.computed) return null;
  if (!t.isIdentifier(base.object) || base.object.name !== '$data') return null;
  if (!t.isIdentifier(base.property)) return null;
  const key = base.property.name;
  if (!dataNames.has(key)) return null;
  if (!left.computed) {
    // CW-MEMBER: non-computed depth-2 field.
    if (!t.isIdentifier(left.property)) return null;
    return { kind: 'member', key, field: left.property.name };
  }
  // quick 260830-m30 — computed depth-2 property, resolved by the D2 gate.
  if (!isPureKeyExpr(left.property)) return null;
  const initKind = initKinds.get(key) ?? 'other';
  if (initKind === 'object') {
    // CW-DYNKEY (object) — also absorbs the old numeric-literal CW-INDEX case on
    // an object-initialized key, which used to emit `{}.map(...)`.
    return { kind: 'dynkey', key, keyExpr: left.property };
  }
  if (initKind === 'array') {
    // CW-INDEX — a StringLiteral is never an array index, so it is not covered.
    if (t.isStringLiteral(left.property)) return null;
    return { kind: 'index', key, index: left.property };
  }
  return null; // 'other' — no sound single-key replace exists.
}

/**
 * quick 260830-m30 — detect a COVERED dynamic-key DELETE (CW-DYNDELETE):
 * `delete $data.<key>[<pure-key>]` as an ExpressionStatement, `<key>` a declared
 * `<data>` key whose declared initializer is a literal OBJECT. An array-initialized
 * key is NOT covered: `delete arr[i]` leaves a hole, a genuinely different
 * semantic from an immutable replace. Returns null → ROZ207 owns it.
 */
function detectCoveredDynDelete(
  path: NodePath<t.UnaryExpression>,
  dataNames: ReadonlySet<string>,
  initKinds: ReadonlyMap<string, DataInitKind>,
): { key: string; keyExpr: t.Expression } | null {
  if (path.node.operator !== 'delete') return null;
  if (!path.parentPath?.isExpressionStatement()) return null; // D4 statement-context only
  const arg = path.node.argument;
  if (!t.isMemberExpression(arg) || !arg.computed) return null;
  const base = arg.object; // must be `$data.<key>`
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
 * Detect a COVERED depth-1 array mutator call (CW-ARRAY) in statement-context:
 * `$data.<key>.<m>(<args>)` where `<m>` ∈ push/pop/shift/unshift/splice, `<key>`
 * a declared non-computed `<data>` key, and every argument is a plain
 * expression. Returns { key, method, args } or null (→ ROZ207 owns it).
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
  const base = callee.object; // must be depth-1 `$data.<key>`
  if (!t.isMemberExpression(base) || base.computed) return null;
  if (!t.isIdentifier(base.object) || base.object.name !== '$data') return null;
  if (!t.isIdentifier(base.property)) return null;
  const key = base.property.name;
  if (!dataNames.has(key)) return null;
  const args: t.Expression[] = [];
  for (const a of path.node.arguments) {
    if (!t.isExpression(a)) return null; // spread/placeholder → not covered
    args.push(a);
  }
  return { key, method, args };
}

/**
 * Rewrite Rozie magic-accessor identifiers in-place on a cloned Program.
 *
 * Strategy: single-pass @babel/traverse with multiple visitors. Replacements
 * use `path.replaceWith` and DO NOT call `path.skip()` — letting traversal
 * descend into the replacement node ensures nested rewrites apply (e.g., the
 * `node.right` of a setter-replaced AssignmentExpression still gets walked
 * so `$props.step` references inside it are rewritten to `props.step`).
 */
export function rewriteRozieIdentifiers(program: File, ir: IRComponent): RewriteScriptResult {
  const diagnostics: Diagnostic[] = [];
  const emitRefPropNames = new Set<string>();

  const modelProps = new Set(ir.props.filter((p) => p.isModel).map((p) => p.name));
  const nonModelProps = new Set(ir.props.filter((p) => !p.isModel).map((p) => p.name));
  const dataNames = new Set(ir.state.map((s) => s.name));
  // quick 260830-m30 — declared-initializer classification for the D2 gate.
  const dataInitKinds = collectDataInitKinds(ir);
  const refNames = new Set(ir.refs.map((r) => r.name));
  const slotNames = new Set(ir.slots.map((s) => s.name));
  const portalSlotNames = new Set(
    ir.slots.filter((s) => s.isPortal === true).map((s) => portalKey(s)),
  );

  // Phase 06.1 P2 (D-104/D-106): name → IR-primitive lookups so synthesized
  // identifier nodes can inherit the IR's sourceLoc. The .loc cast is `as any`
  // because @babel/types' SourceLocation expects {line, column} while our
  // SourceLoc is {start, end} byte offsets — runtime shape diverges; the
  // metadata is present for v2 to refine into proper line/column.
  const stateByName = new Map(ir.state.map((s) => [s.name, s]));
  const refByName = new Map(ir.refs.map((r) => [r.name, r]));
  const propByName = new Map(ir.props.map((p) => [p.name, p]));

  // Phase 18 (Req 2) — producer-side two-way-write sigil `$model.X`.
  // `$model` is model-only by contract: Wave 1's core semantic pass already
  // rejected `$model.<nonModelProp>` (ROZ205) and `$model.<nonExistent>`
  // (ROZ113) BEFORE lowering, so every `$model.X` that survives to here is a
  // declared model prop. We normalize the accessor identifier `$model` → `$props`
  // in a single pre-pass over the cloned Program so EVERY downstream write/read
  // site (AssignmentExpression, UpdateExpression, MemberExpression,
  // OptionalMemberExpression — AND the RHS self-read detection inside
  // buildSetterCall) routes through the IDENTICAL `$props.<modelProp>` path.
  // This is "reuse, not reimplement" (SPEC Req 2) in its purest form: the emit
  // is byte-identical to the prior `$props.X` model form, proven in Wave 3.
  normalizeModelAccessor(program);

  // UNIFIED DECONFLICTION PASS (Phase 46 ITEM-5 / D-02) — the single shared,
  // target-parameterized, collision-aware rename pass in @rozie/core. Runs on
  // the freshly-cloned, not-yet-mutated Program (after the $model→$props
  // normalization, which renames only $model object identifiers — not bindings —
  // so the scope cache is valid) BEFORE the scope-blind bare-identifier rewrite
  // below. Subsumes the former React-local `deconflictRefShadows` AND the ROZ524
  // setter-collision ERROR (now an auto-rename of the user side).
  //
  // React's generated-symbol set (RESEARCH Pattern 3):
  //   - `$refs.X` → bare `X` (`.current`): accessor-shadow, gated on a real
  //     `$refs.X` read (the canonical `const flow = $refs.flow` TDZ).
  //   - model-prop → bare `X` (useControllableState value): accessor-shadow on
  //     `$props` (model props read via `$props.X` after $model normalization).
  //   - `setX` setter (per state + per model prop): a pure binding collision —
  //     a user helper named `setX` (the ROZ524 case) auto-renames to
  //     `setX$local`; the generated `setX` setter is the contract.
  //   NOT non-model props — React keeps those as `props.X` member access, so a
  //   like-named local never collides. NOT `$data` keys here — a `$data` key that
  //   collides with an `$expose` verb is renamed at the GENERATED-state level by
  //   the shared `deconflictStateExposeCollision` IR pass (which renames the
  //   state key `open`→`open$local` UNIFORMLY across all 6 targets, leaving the
  //   exposed verb intact). The user-side `$data` self-shadow (`const open =
  //   $data.open`) is folded into that same IR rename.
  //
  // PUBLIC-CONTRACT guard: `$expose` verb names + prop names are NEVER renamed,
  // even on a model-prop accessor collision.
  // Shared spelling (core `generatedSetterNames`): the top-level collisions were already renamed
  // by `emitScript` step 1a (and the IR by `emitReact`), so this group now only catches a
  // nested param / local named like a setter, which the template cannot see.
  const setterNames = generatedSetterNames(ir);
  // Protected = $expose verbs ONLY. Prop names are NOT protected — the accessor
  // groups rename a USER LOCAL shadowing a prop/ref, which shares that name and
  // IS the renameable side. (The exposed-function case `const open` is guarded
  // because `open` is an $expose verb.)
  const reactProtected = new Set<string>((ir.expose ?? []).map((e) => e.name));

  // Phase 61 Plan 05 risk D — SYNTHESIZED-INTERNAL cross-kind collisions. The
  // React emitter mints a fixed set of internal bindings the author never sees:
  //   - `props`              — the component function parameter (non-model props
  //                            read via `props.X`; also the slot/$emit object).
  //   - `attrs`              — the inherit-attrs fallthrough spread object.
  //   - `_props`             — the controllable-state internal props alias.
  //   - `_rozieExposeRef`    — the `$expose` handle-stash useRef.
  //   - `portals`            — the portal-slot closure injected in the mount hook.
  // A user `<script>` TOP-LEVEL helper/const named one of these REDECLARES the
  // synthesized program-scope binding → broken emit (e.g. a top-level `const
  // attrs = …` clobbers the fallthrough spread). The renameable side is the USER
  // binding (the synthesized name is the contract) → rename to `<name>$local`.
  //
  // Phase 61 Plan 09 — TWO precise gates (mirrors the Vue 61-07 over-application
  // fix). (1) `programOnly: true` on the group: ONLY a PROGRAM/setup-scope
  // binding is renamed; a function PARAMETER (tiptap `(attrs) => …` /
  // `function isActive(name, attrs)`) or a function-LOCAL `const` (chartjs
  // `const prev = live.datasets.slice()`) is a LEGAL nested shadow (no
  // redeclare) — never touched. (2) `reactGeneratedBindingNames(ir)`: the set is
  // the ACTUALLY-generated names for THIS component, each gated on the IR
  // condition that mints it at program scope. `prev` is EXCLUDED entirely (React
  // never emits a top-level `prev` — it is only the `setX(prev => …)` updater
  // PARAMETER). Without these gates the static set + unconditional binding
  // trigger drifted the committed React leaves (`prev → prev$local` ×35,
  // `attrs → attrs$local` ×4, `props → props$local` ×2). Only-on-collision: a
  // component with no such TOP-LEVEL helper is byte-identical.
  // Prefix-pattern internals (`_*Ref`/`__ctx_*`/`__default*`/`_rozieProp_*`) are
  // lower-risk (collision-react §2) — handle the literal short names first; add
  // prefix matching only if a corpus fixture needs it.
  const synthesizedInternalNames = reactGeneratedBindingNames(ir);

  // Phase 61 Plan 05 risk E — `$computed` name == helper: NO React group needed.
  // The plan flagged a `$computed`-name vs helper collision as "rare but
  // unguarded," but on React it is a NON-ISSUE, proven by the ModelParamShadow
  // corpus fixture (a closure param `label` shadowing a `$computed label`):
  //   - A TOP-LEVEL helper named the same as a `$computed` would be a SECOND
  //     program-scope `const <name>` → a duplicate-declaration parse error; it
  //     cannot reach the emitter. (Distinct from Vue, where the `bare-read`
  //     trigger guards a NESTED shadow that would otherwise `.value`-wrap to the
  //     computed ref.)
  //   - A NESTED param/local named the same LEXICALLY SHADOWS the React
  //     `const <name> = useMemo(...)` correctly — `{ token: label }` reads the
  //     PARAM (React does not `.value`-wrap a computed read), so there is no
  //     mis-capture to fix. Adding a `bare-read` computed group here WRONGLY
  //     renames that param to `label$local` → ModelParamShadow react drift (the
  //     fixture explicitly guarantees the five non-Vue targets carry NO rename).
  // So the React computed collision is left to natural lexical shadowing; no
  // group is added. (Risk E is a Vue-only concern — handled in Plan 02.)

  const reactGroups: GeneratedSymbolGroup[] = [
    { names: refNames, trigger: { kind: 'accessor', accessor: '$refs' } },
    { names: modelProps, trigger: { kind: 'accessor', accessor: '$props' } },
    { names: setterNames, trigger: { kind: 'binding' } },
    {
      names: synthesizedInternalNames,
      trigger: { kind: 'binding', programOnly: true },
    },
  ];
  deconflictGeneratedSymbols(program, reactGroups, reactProtected);

  // quick 260718-uvo — normalize qualifying "compute-then-commit" via-a-local
  // `$data` writes into the direct-RHS shape BEFORE the main lowering traverse
  // strips the `$data.<key>` self-read out of the declarator initializer. This
  // routes the natural multi-step derivation through the identical concurrent-
  // safe functional-updater path the direct-RHS shape already uses. Runs after
  // the $model→$props normalization (so model reads are detectable as $props)
  // and after deconfliction (so bindings carry their final renamed names).
  inlineDerivedLocalDataWrites(program, dataNames, modelProps);
  // quick 261205-m0z (D-02) — copy-then-mutate-then-commit registry writes →
  // ONE block-bodied functional updater (see lowerCopyMutateCommitWrites).
  lowerCopyMutateCommitWrites(program, dataNames, modelProps);

  traverse(program, {
    AssignmentExpression(path) {
      const node = path.node;
      const left = node.left;

      // quick 260718-uvq — COVERED nested-$data reactive lowering (CW-MEMBER /
      // CW-INDEX). Intercept BEFORE the nestedWriteRoot/ROZ521 branch so covered
      // writes lower to `setKey(prev => <immutable>)` (no spurious ROZ521).
      // Non-covered nested writes fall through unchanged (ROZ207 owns them).
      const covered = detectCoveredNestedAssign(path, dataNames, dataInitKinds);
      if (covered !== null) {
        const mkPrev = (): t.Expression => t.identifier('prev');
        const value =
          covered.kind === 'member'
            ? immutableMemberValue(mkPrev, covered.field, node.right)
            : covered.kind === 'index'
              ? immutableIndexValue(mkPrev, covered.index, node.right)
              : immutableDynKeyValue(mkPrev, covered.keyExpr, node.right);
        const setterCall = t.callExpression(t.identifier('set' + capitalize(covered.key)), [
          t.arrowFunctionExpression([t.identifier('prev')], value),
        ]);
        path.replaceWith(setterCall);
        // No skip — descend so `$data.Y` reads inside the rhs still lower.
        return;
      }

      // Detect nested writes BEFORE we attempt any rewrite. Emit ROZ521 +
      // leave AST unchanged (Pitfall 7).
      const nested = nestedWriteRoot(left);
      if (nested !== null) {
        const startLoc = node.loc?.start;
        const endLoc = node.loc?.end;
        diagnostics.push({
          code: RozieErrorCode.TARGET_REACT_NESTED_STATE_MUTATION,
          severity: 'warning',
          message: `Nested member write \`${nested}.<deep-path> = …\` is not auto-rewritten in v1 (Pitfall 7). Use \`set${nested === '$data' ? 'Field' : 'Field'}(prev => ({ ...prev, ... }))\` or accept the leftover \`${nested}.\` reference in emitted output. AST left unchanged.`,
          loc: {
            start: startLoc?.index ?? 0,
            end: endLoc?.index ?? 0,
          },
        });
        return;
      }

      // SHALLOW writes: `$data.X = ...` or `$props.X = ...` (model only).
      if (!t.isMemberExpression(left)) return;
      const obj = left.object;
      const prop = left.property;
      if (!t.isIdentifier(obj)) return;
      if (left.computed) return;
      if (!t.isIdentifier(prop)) return;

      if (obj.name === '$data') {
        if (!dataNames.has(prop.name)) return;
        const setterCall = buildSetterCall(prop.name, node.operator, node.right, '$data');
        path.replaceWith(setterCall);
        // No path.skip() — let traversal descend into the new arrow body so
        // `$props.step` references inside `prev + $props.step` get rewritten,
        // and so other-name `$data.Y` reads in a functional updater body still
        // lower to their bare locals. Same-name `$data.X` reads were already
        // replaced with the `prev` param by buildSetterCall.
        return;
      }

      if (obj.name === '$props') {
        if (!modelProps.has(prop.name)) return;
        const setterCall = buildSetterCall(prop.name, node.operator, node.right, '$props');
        path.replaceWith(setterCall);
        return;
      }
    },

    /**
     * quick 260830-m30 — CW-DYNDELETE. `delete $data.<key>[<pure-key>]` on an
     * object-initialized `<data>` key lowers to a reactive clone-then-delete
     * whole-key replace. There was NO `UnaryExpression` visitor here before, so
     * this shape emitted a bare `delete reg[id]` — silently non-reactive.
     *
     * React keeps its FUNCTIONAL-UPDATER form (`setKey(prev => …)`), which is
     * load-bearing: FlowCanvas depends on updaters merging across one React
     * commit, so a read-then-write (`setKey({ ...reg })`) would drop a
     * concurrently-queued sibling update.
     */
    UnaryExpression(path) {
      if (path.node.operator !== 'delete') return;
      const dyn = detectCoveredDynDelete(path, dataNames, dataInitKinds);
      if (dyn === null) return; // uncovered → ROZ207 owns fail-loud in core
      const setterCall = t.callExpression(t.identifier('set' + capitalize(dyn.key)), [
        t.arrowFunctionExpression(
          [t.identifier('prev')],
          t.blockStatement([
            ...dynDeleteStatements(t.identifier('prev'), dyn.keyExpr),
            t.returnStatement(t.identifier('__next')),
          ]),
        ),
      ]);
      path.replaceWith(setterCall);
      // D5 — no skip: `<key>` may contain `$data.Y` reads that still need
      // lowering. The synthesized `delete __next[E]` is re-visited here and
      // rejected immediately (`__next` is not `$data`), so there is no recursion.
    },

    /**
     * `$data.x++` / `$data.x--` (and the `$props.x` model forms) — the
     * UpdateExpression mutation. `count` is `const [count, setCount] =
     * useState(...)`, so the bare `count++` that would otherwise pass through
     * is an assignment-to-const and will not compile. Route through the SAME
     * `buildSetterCall` path the compound-assignment case uses: `++` becomes
     * `+= 1`, `--` becomes `-= 1`, yielding `setCount(prev => prev + 1)`.
     *
     * Statement-context only: in `arr[i++]` / `const y = x++` the postfix
     * pre-increment VALUE matters, and a functional-updater setter call returns
     * the SETTER's result, not the prior value — semantically different. We
     * only rewrite when the UpdateExpression sits directly under an
     * ExpressionStatement (the `inc = () => { $data.count++ }` common case);
     * any expression-context `$data.x++` is left unchanged (it would already
     * be broken on a bare local, but we do not silently mis-lower it).
     */
    UpdateExpression(path) {
      const node = path.node;
      const arg = node.argument;
      if (!t.isMemberExpression(arg) || arg.computed) return;
      const obj = arg.object;
      const prop = arg.property;
      if (!t.isIdentifier(obj) || !t.isIdentifier(prop)) return;
      if (obj.name !== '$data' && obj.name !== '$props') return;

      const isData = obj.name === '$data';
      if (isData && !dataNames.has(prop.name)) return;
      if (!isData && !modelProps.has(prop.name)) return;

      // Only rewrite in statement context, where prefix/postfix are equivalent
      // and the returned value is discarded.
      if (!path.parentPath?.isExpressionStatement()) return;

      const op = node.operator === '++' ? '+=' : '-=';
      const setterCall = buildSetterCall(
        prop.name,
        op,
        t.numericLiteral(1),
        isData ? '$data' : '$props',
      );
      path.replaceWith(setterCall);
    },

    Identifier(path) {
      // Spike 001 B2 — script-context `$el` lowers to
      // `MemberExpression($refs, __rozieRoot)`. The IR pass `lowerRootElementRef`
      // already appended `RefDecl { name: '__rozieRoot' }` to `ir.refs` when a
      // free `$el` read was detected and the root template qualifies, so the
      // synthesised MemberExpression naturally flows into the existing
      // `$refs.X` handler below and lowers to `__rozieRoot.current` (React's
      // useRef accessor). When the IR pass declined to synthesise (root is
      // conditional/loop/fragment, OR user already has root ref), `$el`
      // remains a free identifier — v1 limitation, surfaced in spike docs.
      // WR-02 (Phase 9) — skip identifiers in TS type position. `$el` is a
      // Rozie sigil that should never appear in a type annotation, but the
      // guard keeps this visitor uniform with the other targets.
      if (isInTypePosition(path)) return;
      if (path.node.name !== '$el') return;
      const parentPath = path.parentPath;
      if (!parentPath) return;
      // Skip binding/declaration positions — same gating as Lit's existing
      // pattern at rewriteScript.ts:234.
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
      // MemberExpression so the `$refs.X` handler downstream lowers it to
      // the target-native ref.
      return;
    },

    MemberExpression(path) {
      // WR-02 (Phase 9) — skip member expressions in TS type position
      // (`let x: typeof $data.foo`). Without this the `$data.foo` rewrite
      // would mangle a `typeof`-query inside a type annotation.
      if (isInTypePosition(path)) return;
      const obj = path.node.object;
      if (!t.isIdentifier(obj)) return;
      if (path.node.computed) return;
      const prop = path.node.property;
      if (!t.isIdentifier(prop)) return;

      if (obj.name === '$props') {
        if (modelProps.has(prop.name)) {
          // $props.value (model) → value
          // Phase 06.1 P2 D-104/D-106: anchor synth identifier loc to IR PropDecl.
          const propDecl = propByName.get(prop.name);
          const synthId = t.identifier(prop.name);
          if (propDecl) synthId.loc = propDecl.sourceLoc as any;
          path.replaceWith(synthId);
          return;
        }
        if (nonModelProps.has(prop.name)) {
          // $props.step → props.step (mutate object, retain property)
          path.node.object = t.identifier('props');
          return;
        }
        return;
      }
      if (obj.name === '$data' && dataNames.has(prop.name)) {
        // $data.hovering → hovering (bare)
        // Phase 06.1 P2 D-104/D-106: anchor synth identifier loc to IR StateDecl.
        const stateDecl = stateByName.get(prop.name);
        const synthId = t.identifier(prop.name);
        if (stateDecl) synthId.loc = stateDecl.sourceLoc as any;
        path.replaceWith(synthId);
        return;
      }
      if (obj.name === '$refs' && refNames.has(prop.name)) {
        // $refs.dialogEl → dialogEl.current  (default, nullable)
        // Phase 06.1 P2 D-104/D-106: anchor synth identifier loc to IR RefDecl.
        const refDecl = refByName.get(prop.name);
        const newObj = t.identifier(prop.name);
        if (refDecl) newObj.loc = refDecl.sourceLoc as any;
        // Lower to `dialogEl.current!` (non-null) vs `dialogEl.current`
        // (nullable) per refLowersToNonNull — authored non-optional access
        // (TS18047 narrowing) OR passed into an engine constructor/function
        // call (TS18047 on a `HTMLElement | null` argument). Quick task
        // 260520-w18 bug class 1. See refLowersToNonNull's doc comment.
        if (refLowersToNonNull(path)) {
          path.replaceWith(
            t.tsNonNullExpression(t.memberExpression(newObj, t.identifier('current'))),
          );
          return;
        }
        path.node.object = newObj;
        path.node.property = t.identifier('current');
        return;
      }
      if (obj.name === '$slots' && slotNames.has(prop.name)) {
        // Phase 07.3.2 Plan 08 (F-07.3.2-05-A) — script-context mirror of the
        // template rewriter. $slots.foo lowers to:
        //   (props.renderFoo ?? props.slots?.['foo'])
        // so listener `when:` conditions, computed bodies, and any other
        // $slots.X check site agree with the template-side guard and the
        // canonical invocation-site merge at emitSlotInvocation.ts:231.
        // See rewriteTemplateExpression.ts for the full rationale.
        const renderName = 'render' + capitalize(prop.name);
        const fieldKey = prop.name;
        const merged = t.parenthesizedExpression(
          t.logicalExpression(
            '??',
            t.memberExpression(t.identifier('props'), t.identifier(renderName)),
            t.optionalMemberExpression(
              t.memberExpression(t.identifier('props'), t.identifier('slots')),
              t.stringLiteral(fieldKey),
              true, // computed
              true, // optional
            ),
          ),
        );
        path.replaceWith(merged);
        path.skip();
        return;
      }
      if (obj.name === '$portals' && portalSlotNames.has(prop.name)) {
        // Portal-slot primitive (Spike 003). $portals.<name> resolves to the
        // synthesized local `portals` closure that emitScript injects at the
        // top of the mount-phase useEffect body. Just rename the object —
        // member traversal continues into the call args.
        path.node.object = t.identifier('portals');
        return;
      }
      if (obj.name === '$slotted') {
        // quick 260807-cor (D4) — `$slotted.<name>` is a compile-time
        // constant on React: there's no shadow boundary here, slot content
        // is already a real light-DOM descendant of the component, so the
        // sigil always resolves to an empty array. Any property name is
        // accepted (unvalidated against declared slots — see
        // computeDeps.ts's sibling branch doc comment); this mirrors the
        // 5-no-ops/1-real shape of `$reconcileAfterDomMutation`, whose one
        // "real" target is Lit instead of React.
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
      if (!t.isIdentifier(prop)) return;

      if (obj.name === '$props') {
        if (modelProps.has(prop.name)) {
          // Phase 06.1 P2 D-104/D-106: anchor synth identifier loc to IR PropDecl.
          const propDecl = propByName.get(prop.name);
          const synthId = t.identifier(prop.name);
          if (propDecl) synthId.loc = propDecl.sourceLoc as any;
          path.replaceWith(synthId);
          return;
        }
        if (nonModelProps.has(prop.name)) {
          path.node.object = t.identifier('props');
          return;
        }
        return;
      }
      if (obj.name === '$data' && dataNames.has(prop.name)) {
        // Phase 06.1 P2 D-104/D-106: anchor synth identifier loc to IR StateDecl.
        const stateDecl = stateByName.get(prop.name);
        const synthId = t.identifier(prop.name);
        if (stateDecl) synthId.loc = stateDecl.sourceLoc as any;
        path.replaceWith(synthId);
        return;
      }
      if (obj.name === '$refs' && refNames.has(prop.name)) {
        // Phase 06.1 P2 D-104/D-106: anchor synth identifier loc to IR RefDecl.
        const refDecl = refByName.get(prop.name);
        const newObj = t.identifier(prop.name);
        if (refDecl) newObj.loc = refDecl.sourceLoc as any;
        // refLowersToNonNull non-null lowering (260520-w18 bug class 1) —
        // mirrors the MemberExpression branch above for `$refs.foo?.bar`.
        if (refLowersToNonNull(path)) {
          path.replaceWith(
            t.tsNonNullExpression(t.memberExpression(newObj, t.identifier('current'))),
          );
          return;
        }
        path.node.object = newObj;
        path.node.property = t.identifier('current');
        return;
      }
    },

    /**
     * `$emit('event', ...args)` → `props.onEvent?.(...args)` optional-chain.
     *
     * Leave $onMount/$onUnmount/$onUpdate untouched (consumed structurally
     * by emitScript). Leave console.log untouched (DX-03 floor).
     */
    CallExpression(path) {
      // quick 260718-uvq — COVERED depth-1 array-mutator reactive lowering
      // (CW-ARRAY). `$data.<key>.push(x)` → `setKey(prev => [...prev, x])`, etc.
      // Statement-context + depth-1 only; Map/Set mutators, sort/reverse/fill/
      // copyWithin, expression-context and depth≥2 calls stay for ROZ207.
      const arrayMut = detectCoveredArrayMutation(path, dataNames);
      if (arrayMut !== null) {
        const mkPrev = (): t.Expression => t.identifier('prev');
        const value = immutableArrayValue(mkPrev, arrayMut.method, arrayMut.args);
        if (value !== null) {
          const setterCall = t.callExpression(t.identifier('set' + capitalize(arrayMut.key)), [
            t.arrowFunctionExpression([t.identifier('prev')], value),
          ]);
          path.replaceWith(setterCall);
          return;
        }
      }

      const callee = path.node.callee;
      if (!t.isIdentifier(callee)) return;

      // $snapshot(x) → x — React props are plain JS values (no reactive
      // proxies), so the engine library already receives a non-reactive
      // value. Identity lowering keeps wrapper authors' `$snapshot()`
      // calls cross-target safe (the Svelte target uses
      // `$state.snapshot(x)`).
      if (callee.name === '$snapshot') {
        const args = path.node.arguments;
        if (args.length === 1) {
          const arg = args[0]!;
          if (t.isExpression(arg)) path.replaceWith(arg);
        }
        return;
      }

      // Phase 45 — $clone(x) → structuredClone(x) (D-01 plain leg). React
      // props/state are plain JS values, so there is no reactive proxy to
      // unwrap (no toRaw / $state.snapshot — those are Vue/Svelte-only); a
      // direct structuredClone gives an independent deep copy safe for
      // undo/history stacks. Do NOT path.skip(): the single argument may carry
      // $props/$data reactive reads that still need per-target lowering.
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
      // the sigil exists for the Lit target only — React's keyed reconciler
      // diffs against live DOM at patch time, so the in-source DOM-restore
      // dance the engine wrappers all implement is sufficient.
      if (callee.name === '$reconcileAfterDomMutation') {
        path.replaceWith(t.unaryExpression('void', t.numericLiteral(0)));
        return;
      }

      // Phase 16 — $restoreFocus(sel, idx) → `void 0` (no-op). React's keyed
      // reconciler MOVES the existing DOM element on reorder; focus survives
      // natively. SPEC R4 lowering table.
      if (callee.name === '$restoreFocus') {
        path.replaceWith(t.unaryExpression('void', t.numericLiteral(0)));
        return;
      }

      // $classSelector('grip') → "." + styles.grip — React runs class names
      // through CSS Modules, so a literal ".grip" never matches the hashed
      // DOM. Shared with rewriteTemplateExpression.ts via lowerClassSelectorCall
      // so the two hooks cannot drift (Pitfall 4).
      if (callee.name === '$classSelector') {
        lowerClassSelectorCall(path);
        return;
      }

      if (callee.name !== '$emit') return;

      const args = path.node.arguments;
      if (args.length === 0) return;
      const firstArg = args[0]!;
      if (!t.isStringLiteral(firstArg)) {
        // Non-literal event name — emit cannot be statically rewritten.
        return;
      }
      const eventName = firstArg.value;
      const propName = toReactEventPropName(eventName);
      // Filter out JSXNamespacedName which can never appear here (TS narrowing).
      const restArgs = args.slice(1).filter((a) => !t.isJSXNamespacedName(a)) as Array<
        t.Expression | t.SpreadElement | t.ArgumentPlaceholder
      >;
      // Plan 04-04 lint-clean fix — `props.onClose?.()` (OptionalCallExpression
      // of OptionalMemberExpression) confuses eslint-plugin-react-hooks v5's
      // exhaustive-deps narrowing: the deps array entry `props.onClose` is a
      // plain MemberExpression but the body's optional chain doesn't structurally
      // match, so the lint rule warns "missing dependency: props". Workaround:
      // emit a logical-AND guard `props.onClose && props.onClose(...)` which
      // uses MemberExpression on both sides — matches deps[] entry exactly.
      //
      // The handler is read through a ref synced every render
      // (`_onXRef.current`), not from the `props` of the render that created
      // the closure: a `<script>` helper can outlive its render (handed to a
      // third-party store in a `$watch` / `$onMount`), and an event must reach
      // the consumer's CURRENT handler, as it does on the other five targets
      // and on the React model setter (`useControllableState` keeps
      // `onValueChange` in a ref the same way). A ref is stable, so it stays out
      // of every dependency array.
      emitRefPropNames.add(propName);
      const memberExpr = t.memberExpression(
        t.identifier(`_${propName}Ref`),
        t.identifier('current'),
      );
      const replacement = t.logicalExpression(
        '&&',
        memberExpr,
        t.callExpression(t.cloneNode(memberExpr), restArgs),
      );
      path.replaceWith(replacement);
    },
  });

  return { rewrittenProgram: program, diagnostics, emitRefPropNames };
}
