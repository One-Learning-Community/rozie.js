/**
 * injectAliasTracking — Quick 261205-m0z (D-04).
 *
 * `const x = $inject('k')` lowers to `const x = useContext(rozieContext('k'))`: a
 * render-scope binding whose identity changes whenever the provider re-renders with a
 * new value (the emitted `<Provider value={...}>` literal is re-evaluated each render,
 * and its live getters close over THAT render's props / state). A helper, `$computed`
 * or `$watch` getter that reads `x` is therefore stale unless `x` is one of its
 * dependencies — yet the dependency analysis only knew `$props` / `$data` / computed /
 * helper names, so `useCallback(() => x.id, [])` (or `[props.source]`) froze on the
 * first render's context object. The nested maplibre `<Layer>` hit exactly this when its
 * `<Source>` parent's `id` changed.
 *
 * The idiom authors reach for under the strict bundled-leaf tsc makes it worse. `$inject`
 * is typed `unknown`, so `Layer.rozie` aliases it through a module-scope null-let:
 *
 *     const srcCtx = $inject('maplibre:source', null)
 *     let ctx = null
 *     ctx = srcCtx
 *     const resolveSource = () => $props.source ?? (ctx && ctx.id)
 *
 * which `hoistModuleLet` turns into a ref re-synced every render
 * (`ctx.current = srcCtx`). A read of `ctx.current` is invisible to the dependency walk.
 *
 * This module records, per component:
 *   - `injectNames` — the local names bound by `$inject(...)`;
 *   - `aliasOf`     — module-scope lets whose ONLY assignments are top-level
 *                     `X = <injected local>` statements, mapped to that local.
 * `computeHelperBodyDeps` consults it so a read of an injected binding, or of such an
 * alias, counts as a read of the injected binding (a `closure` dependency).
 *
 * The alias gate is deliberately narrow (the plan's "keep it gated to that alias shape;
 * other hoisted lets are untouched"): every constant violation of the let must be a
 * plain top-level expression-statement assignment from ONE injected local. Any other
 * write — in a handler, a conditional, an update expression — disqualifies it, because
 * then the let can hold something other than the injected value.
 *
 * Analysis runs on the cloned program BEFORE `hoistModuleLet` (assignments still read
 * `X = Y`); the result is handed to the dep walk through a WeakMap keyed on the IR so
 * the ~8 `computeHelperBodyDeps` call sites need no extra parameter.
 *
 * @experimental — shape may change before v1.0
 */

import _traverse from '@babel/traverse';
import * as t from '@babel/types';
import type { IRComponent } from '@rozie/core';
import { unwrapTsCast } from '../../../../core/src/ast/unwrapTsCast.js';

type TraverseFn = typeof import('@babel/traverse').default;
const traverse: TraverseFn =
  typeof _traverse === 'function'
    ? (_traverse as TraverseFn)
    : (_traverse as unknown as { default: TraverseFn }).default;

export interface InjectTracking {
  /** Local names bound by `const x = $inject(...)`. */
  readonly injectNames: ReadonlySet<string>;
  /** Module-scope alias let → the injected local it only ever holds. */
  readonly aliasOf: ReadonlyMap<string, string>;
}

const trackingByIR = new WeakMap<IRComponent, InjectTracking>();

/** The tracking recorded for `ir` by the current emit pass, if the component injects. */
export function getInjectTracking(ir: IRComponent): InjectTracking | undefined {
  return trackingByIR.get(ir);
}

/**
 * Analyse `program` (the cloned, pre-hoist script) and record the tracking for `ir`.
 * Clears any stale entry when the component has no `$inject`. Never throws.
 */
export function recordInjectTracking(ir: IRComponent, program: t.File): InjectTracking | undefined {
  // Read the binder names from the program itself (the SAME source `emitContext` uses to
  // declare `const <name> = useContext(...)`), so a deconflict rename can never leave the
  // dependency name and the declared name out of step.
  const injectNames = new Set<string>();
  if ((ir.injects ?? []).length > 0) {
    for (const stmt of program.program.body) {
      if (!t.isVariableDeclaration(stmt)) continue;
      for (const d of stmt.declarations) {
        if (!t.isIdentifier(d.id) || !d.init) continue;
        const call = unwrapTsCast(d.init);
        if (t.isCallExpression(call) && t.isIdentifier(call.callee) && call.callee.name === '$inject') {
          injectNames.add(d.id.name);
        }
      }
    }
  }
  if (injectNames.size === 0) {
    trackingByIR.delete(ir);
    return undefined;
  }
  const aliasOf = new Map<string, string>();
  try {
    traverse(program, {
      Program(path) {
        for (const stmt of path.get('body')) {
          if (!stmt.isVariableDeclaration({ kind: 'let' })) continue;
          for (const decl of stmt.get('declarations')) {
            const id = decl.node.id;
            if (!t.isIdentifier(id)) continue;
            const name = id.name;
            if (injectNames.has(name)) continue;
            const binding = path.scope.getBinding(name);
            if (!binding || binding.path.node !== decl.node) continue;
            if (binding.constantViolations.length === 0) continue;
            let source: string | null = null;
            let ok = true;
            for (const violation of binding.constantViolations) {
              const node = violation.node;
              if (!t.isAssignmentExpression(node) || node.operator !== '=') {
                ok = false;
                break;
              }
              const stmtParent = violation.parentPath;
              if (!stmtParent || !stmtParent.isExpressionStatement() || !stmtParent.parentPath?.isProgram()) {
                ok = false;
                break;
              }
              const rhs = unwrapTsCast(node.right);
              if (!t.isIdentifier(rhs) || !injectNames.has(rhs.name)) {
                ok = false;
                break;
              }
              // The injected local itself must not be shadowed at the assignment.
              if (path.scope.getBinding(rhs.name) === undefined) {
                // `$inject` binders are program-level consts; a missing binding means the
                // name is not what we think it is.
                ok = false;
                break;
              }
              if (source !== null && source !== rhs.name) {
                ok = false;
                break;
              }
              source = rhs.name;
            }
            if (ok && source !== null) aliasOf.set(name, source);
          }
        }
        path.stop();
      },
    });
  } catch {
    // Analysis is best-effort: on any surprise fall back to "no aliases" (the direct
    // injected-binding tracking still applies).
    aliasOf.clear();
  }
  const tracking: InjectTracking = { injectNames, aliasOf };
  trackingByIR.set(ir, tracking);
  return tracking;
}
