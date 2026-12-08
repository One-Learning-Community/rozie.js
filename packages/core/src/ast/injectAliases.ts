/**
 * injectAliases — shared, pure `$inject` alias analysis (quick 261207-aqa, item 2).
 *
 * Extracted from React's `recordInjectTracking` (Quick 261205-m0z, D-04) so Lit can
 * reuse the SAME alias gate. `const x = $inject('k')` binds a local to the injected
 * value; the idiom authors reach for under the strict bundled-leaf tsc (`$inject` is
 * typed `unknown`) aliases it through a module-scope null-let:
 *
 *     const srcCtx = $inject('maplibre:source', null)
 *     let ctx = null
 *     ctx = srcCtx
 *
 * This module reports, for a program:
 *   - `injectNames` — the local names bound by `$inject(...)`;
 *   - `aliasOf`     — module-scope lets whose ONLY assignments are top-level
 *                     `X = <injected local>` expression statements, mapped to that local.
 *
 * The alias gate is deliberately narrow: every constant violation of the let must be a
 * plain top-level expression-statement assignment from ONE injected local. Any other
 * write — in a handler, a conditional, an update expression, or from two different
 * injected locals — disqualifies it, because then the let can hold something other than
 * the injected value.
 *
 * Run on a program whose assignments still read `X = Y` (before any per-target
 * hoisting / member lowering). Never mutates the program; never throws.
 *
 * @experimental — shape may change before v1.0
 */

import _traverse from '@babel/traverse';
import * as t from '@babel/types';
import { unwrapTsCast } from './unwrapTsCast.js';

type TraverseFn = typeof import('@babel/traverse').default;
const traverse: TraverseFn =
  typeof _traverse === 'function'
    ? (_traverse as TraverseFn)
    : (_traverse as unknown as { default: TraverseFn }).default;

export interface InjectAliasAnalysis {
  /** Local names bound by `const x = $inject(...)`. */
  readonly injectNames: ReadonlySet<string>;
  /** Module-scope alias let → the injected local it only ever holds. */
  readonly aliasOf: ReadonlyMap<string, string>;
}

/**
 * Analyse `program`. `hasInjects` is the cheap gate (`ir.injects.length > 0`): when
 * false the program is not even scanned. Returns empty sets when nothing is injected.
 */
export function analyzeInjectAliases(program: t.File, hasInjects: boolean): InjectAliasAnalysis {
  // Read the binder names from the program itself (the SAME source the emitters use to
  // declare the injected binding), so a deconflict rename can never leave the analysed
  // name and the declared name out of step.
  const injectNames = new Set<string>();
  if (hasInjects) {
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
  const aliasOf = new Map<string, string>();
  if (injectNames.size === 0) return { injectNames, aliasOf };
  try {
    // Babel caches scope information on the node objects. The emitters rename identifiers IN PLACE
    // on the shared IR program (the reserved-member deconfliction: `render` -> `render$local`)
    // without updating that cache, so `getBinding('render$local')` came back undefined and a
    // perfectly qualifying alias was rejected. Rebuild the scope for this walk.
    traverse.cache.clear();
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
  return { injectNames, aliasOf };
}
