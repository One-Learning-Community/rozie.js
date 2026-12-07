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

import type * as t from '@babel/types';
import type { IRComponent } from '@rozie/core';
import { analyzeInjectAliases } from '../../../../core/src/ast/injectAliases.js';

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
 *
 * The analysis itself lives in core (`analyzeInjectAliases`, quick 261207-aqa) so Lit
 * shares the exact alias gate; this wrapper keeps React's WeakMap API.
 */
export function recordInjectTracking(ir: IRComponent, program: t.File): InjectTracking | undefined {
  const { injectNames, aliasOf } = analyzeInjectAliases(program, (ir.injects ?? []).length > 0);
  if (injectNames.size === 0) {
    trackingByIR.delete(ir);
    return undefined;
  }
  const tracking: InjectTracking = { injectNames, aliasOf };
  trackingByIR.set(ir, tracking);
  return tracking;
}
