/**
 * @rozie/unplugin options validation (D-49 / ROZ400+ / ROZ500+ / ROZ600+ / ROZ700+).
 *
 * `target` is REQUIRED per D-49. Phase 3 shipped `vue` only; Phase 4 (Plan
 * 04-05) extends to `react`; Phase 5 Plan 05-02b extends to `svelte`; Plan
 * 05-04b extends to `angular`. All four canonical targets are now shipped.
 *
 * Validation throws synchronously when `Rozie({ target: ... })` is called
 * at consumer-side, before any Vite hooks run — so config-load fails fast
 * with a code-bearing Error.
 *
 * Phase 4 additions:
 * - `target: 'react'` is accepted; in addition to ROZ400/401 (shape), the
 *   factory raises ROZ500 when neither @vitejs/plugin-react nor
 *   @vitejs/plugin-react-swc is resolvable from the consumer's cwd, and
 *   ROZ501 when `react` itself is not resolvable. Detection happens at
 *   factory-call time, not at every transform — Pitfall 9 mitigation.
 *
 * Phase 5 additions:
 * - `target: 'svelte'` is accepted; the factory raises ROZ600 when
 *   `@sveltejs/vite-plugin-svelte` is not resolvable from the consumer's
 *   cwd, and ROZ601 when `svelte` itself is not resolvable. Detection
 *   happens at factory-call time (mirrors React's `assertReactPeerDeps`).
 * - `target: 'angular'` is accepted (Plan 05-04b); the factory raises
 *   ROZ700 when `@analogjs/vite-plugin-angular` is not resolvable from the
 *   consumer's cwd (D-72), ROZ701 when `@angular/core` is not resolvable,
 *   and ROZ702 when the consumer's Vite version is < 6 (analogjs 2.5.x
 *   requires vite ^6 || ^7 || ^8 per RESEARCH OQ6 RESOLVED).
 *
 * @experimental — shape may change before v1.0
 */

import { RozieErrorCode } from '@rozie/core';
import { canResolveAngularCore, detectAnalogjs, detectViteMajor } from './analogjs-detect.js';
import { canResolveLit, canResolvePreactSignals } from './lit-detect.js';
import { canResolveReact, detectReactPlugin } from './react-detect.js';
import { canResolveSolidJs, detectSolidPlugin } from './solid-detect.js';
import { canResolveSvelte, detectSveltePlugin } from './svelte-detect.js';

export interface RozieOptions {
  /**
   * Target framework. Phase 3 shipped `vue`. Phase 4 (Plan 04-05) adds
   * `react`. Phase 5 Plan 05-02b adds `svelte`; Plan 05-04b adds `angular`.
   * Plan 06.3-01 adds `solid`. Plan 06.4-01 adds `lit`.
   */
  target: 'vue' | 'react' | 'svelte' | 'angular' | 'solid' | 'lit';
  /**
   * Additional filesystem roots (absolute paths) to scan for `.rozie` files
   * during the Angular target's D-70 disk-cache prebuild. Each root is walked
   * in addition to Vite's `resolvedConfig.root`. Trust boundary: emitted
   * `.rozie.ts` files MUST land inside one of (resolvedConfig.root |
   * ...prebuildExtraRoots); writes outside throw the same WR-01 / T-05-04b-03
   * refusal as before. Each extra root MUST be a real directory path —
   * symlinks are refused (mirrors the walker's symlink refusal).
   *
   * No-op for non-Angular targets.
   *
   * Quick task 260515-1y4 — cross-tree prebuild for visual-regression rig.
   *
   * @experimental
   */
  prebuildExtraRoots?: readonly string[];
  /**
   * Phase 23 — per-target emit-semantics config namespace (the FIRST such
   * `<target>: { ... }` key). Mirrors `CompileOptions.angular` in @rozie/core
   * so unplugin and compile() expose an identical surface.
   *
   * `angular.cva` (default ON): when `false`, suppresses the auto
   * `ControlValueAccessor` emit on single-model Angular components. The
   * emitter-side default is `opts.cva ?? true`, so OMITTING this namespace is
   * byte-identical to compile()/CLI omitting it (dist-parity Pitfall 2). The
   * shape is validated at factory-call time (ROZ405) — a malformed `angular`
   * or non-boolean `cva` throws a code-bearing Error BEFORE any Vite hook runs.
   *
   * No-op for non-Angular targets.
   *
   * @experimental
   */
  angular?: { cva?: boolean };
  /**
   * Quick 261216-51e — Solid per-target emit-semantics namespace. Mirrors
   * `CompileOptions.solid` in @rozie/core so unplugin and compile() expose an
   * identical surface (the `angular` namespace above is the precedent).
   *
   * `solid.styleTarget` (default `'head'`): where a component's CSS goes at
   * runtime. `'root'` puts it in the root node the component's elements render
   * in (an adopted stylesheet in a shadow root, the usual head `<style>` in the
   * light DOM). OMITTING this namespace, or passing `'head'`, is byte-identical
   * to compile()/CLI omitting it. The shape is validated at factory-call time
   * (ROZ406) — a non-object `solid` or a `styleTarget` other than `'head'` /
   * `'root'` throws a code-bearing Error BEFORE any Vite hook runs.
   *
   * No-op for non-Solid targets.
   *
   * @experimental
   */
  solid?: { styleTarget?: 'head' | 'root' };
  /**
   * Phase 26 (D-11) — the GLOBAL, cross-target safe-interpolation opt-out.
   * Mirrors `CompileOptions.safeInterpolation` in @rozie/core so unplugin and
   * compile() expose an identical surface. Default ON: non-provably-primitive
   * interpolations are wrapped in the injected `rozieDisplay` helper on the five
   * non-Vue targets (Vue is untouched). When `false`, interpolation reverts to
   * RAW per-target emit (re-exposes React's object-child crash if a non-primitive
   * is interpolated — the author's informed choice). OMITTING this is byte-identical
   * to compile()/CLI omitting it (dist-parity). The shape is validated at
   * factory-call time (ROZ405-style) — a non-boolean value throws a code-bearing
   * Error BEFORE any Vite hook runs. The per-component `<rozie safe-interpolation>`
   * envelope attribute wins over this global. ROZ978 is unaffected (always-on).
   *
   * No-op for the `vue` target.
   *
   * @experimental
   */
  safeInterpolation?: boolean;
  /**
   * Quick 261216-51f — opt out of the `.d.rozie.ts` type sidecars. Default `true`.
   *
   * `false` stops the build writing `<Name>.d.rozie.ts` next to `.rozie` sources, both in
   * `buildStart` and on Vite HMR, for every bundler adapter. Sidecars already on disk are left
   * untouched (not rewritten, not deleted). No effect for `target: 'angular'`: it never writes a
   * sidecar, and it still deletes stale ones. OMITTING this is identical to `true`. The shape is
   * validated at factory-call time (ROZ405) — a non-boolean value throws a code-bearing Error
   * BEFORE any bundler hook runs.
   *
   * @experimental
   */
  sidecar?: boolean;
}

export type TargetValue = RozieOptions['target'];

/** All targets the registry knows about (validation allowlist). */
export const ALL_TARGETS: readonly TargetValue[] = [
  'vue',
  'react',
  'svelte',
  'angular',
  'solid',
  'lit',
] as const;

/** Targets actually shipped in Phase 3. (Kept for diagnostic message clarity.) */
export const SUPPORTED_TARGETS_PHASE_3: readonly TargetValue[] = ['vue'] as const;

/**
 * Targets shipped through Phase 06.4 Plan 01. All six v1 targets are now
 * supported (vue, react, svelte, angular, solid, lit).
 *
 * Plan 05-04b extends the prior PHASE_5 list (which Plan 05-02b set to
 * ['vue', 'react', 'svelte']) with 'angular'. Plan 06.3-01 adds 'solid'.
 * Plan 06.4-01 adds 'lit'. ROZ402 is no longer reachable in v1 — every
 * value of `RozieOptions['target']` is now in SUPPORTED_TARGETS_PHASE_5.
 * The constant is kept for diagnostic-message clarity; future phases may
 * add new optional targets that initially raise ROZ402 again.
 */
export const SUPPORTED_TARGETS_PHASE_5: readonly TargetValue[] = [
  'vue',
  'react',
  'svelte',
  'angular',
  'solid',
  'lit',
] as const;

interface RozieError extends Error {
  code: string;
}

function rozieError(code: string, message: string): RozieError {
  const err = new Error(`[${code}] ${message}`) as RozieError;
  err.code = code;
  return err;
}

/**
 * Validate the `RozieOptions` passed to the unplugin factory.
 *
 * @throws ROZ400 — `target` option missing
 * @throws ROZ401 — `target` value not in the known allowlist
 * @throws ROZ402 — `target` known but a phase doesn't ship it yet (currently unreachable in v1)
 *
 * @returns the same options object (narrowed) when validation passes
 *
 * Note: ROZ500/ROZ501 (React peer-dep checks) and ROZ600/ROZ601 (Svelte
 * peer-dep checks) are NOT raised here — they fire at factory-call time
 * via `assertReactPeerDeps()` / `assertSveltePeerDeps()` so unit tests
 * that synthesize options without a React or Svelte install can still
 * exercise validation.
 */
export function validateOptions(options: Partial<RozieOptions> | undefined): RozieOptions {
  if (!options || typeof options.target !== 'string') {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_TARGET_REQUIRED,
      "Rozie() requires the `target` option. Example: Rozie({ target: 'vue' })",
    );
  }
  const target = options.target as TargetValue;
  if (!ALL_TARGETS.includes(target)) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_TARGET_UNKNOWN,
      `Unknown target '${options.target}'. Supported: ${ALL_TARGETS.join(', ')}.`,
    );
  }
  // NOTE: SUPPORTED_TARGETS_PHASE_5 now equals ALL_TARGETS, so this branch
  // is currently unreachable. It is kept as a forward-compatibility guard for
  // future phases that may add new target strings to ALL_TARGETS before fully
  // implementing them. The message has been updated from "not yet supported"
  // to "unknown target" to avoid confusion if a typo slips through the
  // ALL_TARGETS check above. Closes IN-02.
  if (!SUPPORTED_TARGETS_PHASE_5.includes(target)) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_TARGET_NOT_YET_SUPPORTED,
      `Unknown target '${target}'. Valid targets: ${SUPPORTED_TARGETS_PHASE_5.join(', ')}.`,
    );
  }
  // Phase 23 — validate the `angular` per-target emit-semantics namespace at
  // factory-call time (T-23-04-OPT): a malformed shape (non-object `angular`,
  // or non-boolean `angular.cva`) throws a code-bearing ROZ405 BEFORE any Vite
  // hook runs, alongside the existing ROZ400/700 fail-fast checks. A valid or
  // absent namespace is preserved through via conditional-spread (the exact
  // prebuildExtraRoots precedent) so omission stays byte-identical to compile().
  if (options.angular !== undefined) {
    const ang = options.angular as unknown;
    if (typeof ang !== 'object' || ang === null || Array.isArray(ang)) {
      throw rozieError(
        RozieErrorCode.UNPLUGIN_ANGULAR_OPTIONS_INVALID,
        `The 'angular' option must be an object (e.g. { cva: false }). Received ${Array.isArray(ang) ? 'array' : typeof ang}.`,
      );
    }
    const cva = (ang as { cva?: unknown }).cva;
    if (cva !== undefined && typeof cva !== 'boolean') {
      throw rozieError(
        RozieErrorCode.UNPLUGIN_ANGULAR_OPTIONS_INVALID,
        `The 'angular.cva' option must be a boolean (received ${typeof cva}). Use { angular: { cva: false } } to opt out of the auto ControlValueAccessor emit.`,
      );
    }
  }

  // Quick 261216-51e — validate the `solid` per-target namespace at factory-call time, the
  // same way as `angular` above (ROZ406, thrown before any Vite hook runs). A valid or absent
  // namespace is preserved through via conditional-spread so omission stays byte-identical.
  if (options.solid !== undefined) {
    const sol = options.solid as unknown;
    if (typeof sol !== 'object' || sol === null || Array.isArray(sol)) {
      throw rozieError(
        RozieErrorCode.UNPLUGIN_SOLID_OPTIONS_INVALID,
        `The 'solid' option must be an object (e.g. { styleTarget: 'root' }). Received ${sol === null ? 'null' : Array.isArray(sol) ? 'array' : typeof sol}.`,
      );
    }
    const styleTarget = (sol as { styleTarget?: unknown }).styleTarget;
    if (styleTarget !== undefined && styleTarget !== 'head' && styleTarget !== 'root') {
      throw rozieError(
        RozieErrorCode.UNPLUGIN_SOLID_OPTIONS_INVALID,
        `The 'solid.styleTarget' option must be 'head' or 'root' (received ${JSON.stringify(styleTarget)}).`,
      );
    }
  }

  // Phase 26 (D-11) — validate the flat top-level `safeInterpolation` opt-out at
  // factory-call time (T-26-06-OPTINJECT, mirror the angular.cva check above): a
  // non-boolean value throws a code-bearing ROZ405 BEFORE any Vite hook runs. A
  // valid or absent value is preserved through via conditional-spread so omission
  // stays byte-identical to compile().
  if (options.safeInterpolation !== undefined && typeof options.safeInterpolation !== 'boolean') {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_ANGULAR_OPTIONS_INVALID,
      `The 'safeInterpolation' option must be a boolean (received ${typeof options.safeInterpolation}). Use { safeInterpolation: false } to opt out of the safe-interpolation wrap on the five non-Vue targets.`,
    );
  }

  // Quick 261216-51f — validate the flat top-level `sidecar` opt-out the same way as
  // `safeInterpolation` (ROZ405, strict boolean so a string 'false' from env-driven config
  // cannot read as enabled). A valid or absent value is preserved via conditional-spread so
  // omission returns no key.
  if (options.sidecar !== undefined && typeof options.sidecar !== 'boolean') {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_ANGULAR_OPTIONS_INVALID,
      `The 'sidecar' option must be a boolean (received ${typeof options.sidecar}). Use { sidecar: false } to stop writing .d.rozie.ts type sidecars next to .rozie sources.`,
    );
  }

  // Quick task 260515-1y4: preserve prebuildExtraRoots through validation.
  // Shape is intentionally NOT validated here — runtime safety lives in
  // emitRozieTsToDisk's trust-boundary check. Pass-through only.
  // Phase 23: `angular` is shape-validated above, then preserved verbatim.
  return {
    target,
    ...(options.prebuildExtraRoots ? { prebuildExtraRoots: options.prebuildExtraRoots } : {}),
    ...(options.angular !== undefined ? { angular: options.angular } : {}),
    ...(options.solid !== undefined ? { solid: options.solid } : {}),
    ...(options.safeInterpolation !== undefined
      ? { safeInterpolation: options.safeInterpolation }
      : {}),
    ...(options.sidecar !== undefined ? { sidecar: options.sidecar } : {}),
  };
}

/**
 * Plan 04-05 — runtime peer-dep assertions for `target: 'react'`.
 *
 * Called from the factory after `validateOptions` succeeds. Separated from
 * `validateOptions` so:
 *   - Pure-shape validation tests don't need to mock `require.resolve`.
 *   - The factory can choose whether to throw or `console.warn` based on
 *     environment (e.g., test runs vs. production builds).
 *
 * @throws ROZ500 — neither @vitejs/plugin-react nor @vitejs/plugin-react-swc
 *   is resolvable from `cwd` (D-59 / Pitfall 9).
 * @throws ROZ501 — `react` itself is not resolvable.
 *
 * Note: ROZ502 (plugin-chain misorder — @rozie/unplugin not declared with
 * `enforce: 'pre'`) is enforced at the createUnplugin factory level by
 * always returning `enforce: 'pre'` — there is no consumer-side knob that
 * can break the chain.
 */
export function assertReactPeerDeps(cwd?: string): void {
  const choice = detectReactPlugin(cwd);
  if (choice === null) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_REACT_PEER_DEP_MISSING,
      `target: 'react' requires either '@vitejs/plugin-react' (^4 || ^5) or '@vitejs/plugin-react-swc' (^3 || ^4) installed in your project. ` +
        `Install one and add it to your vite.config.ts plugins array AFTER Rozie({ target: 'react' }).`,
    );
  }
  if (!canResolveReact(cwd)) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_REACT_DEP_MISSING,
      `target: 'react' requires 'react' (^18.2 || ^19) installed in your project. Install: pnpm add react react-dom`,
    );
  }
}

/**
 * Plan 05-02b — runtime peer-dep assertions for `target: 'svelte'`.
 *
 * Mirrors `assertReactPeerDeps`. Called from the factory after
 * `validateOptions` succeeds when target === 'svelte'. Separated from
 * `validateOptions` so:
 *   - Pure-shape validation tests don't need to mock `require.resolve`.
 *   - The factory can choose whether to throw or `console.warn` based on
 *     environment.
 *
 * @throws ROZ600 — `@sveltejs/vite-plugin-svelte` is not resolvable from `cwd`.
 * @throws ROZ601 — `svelte` itself is not resolvable.
 *
 * Note: ROZ602 (plugin-chain misorder — @rozie/unplugin not declared with
 * `enforce: 'pre'`) is enforced at the createUnplugin factory level by
 * always returning `enforce: 'pre'` — there is no consumer-side knob that
 * can break the chain. Reserved code-only.
 */
export function assertSveltePeerDeps(cwd?: string): void {
  if (!detectSveltePlugin(cwd)) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_SVELTE_PEER_DEP_MISSING,
      `target: 'svelte' requires '@sveltejs/vite-plugin-svelte' (^5.1.1) installed in your project. ` +
        `Install: pnpm add -D @sveltejs/vite-plugin-svelte and add svelte() to your vite.config.ts plugins array AFTER Rozie({ target: 'svelte' }).`,
    );
  }
  if (!canResolveSvelte(cwd)) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_SVELTE_DEP_MISSING,
      `target: 'svelte' requires 'svelte' (^5.0.0) installed in your project. Install: pnpm add svelte`,
    );
  }
}

/**
 * Plan 05-04b — runtime peer-dep assertions for `target: 'angular'` (D-72).
 *
 * Mirrors `assertReactPeerDeps` / `assertSveltePeerDeps`. Called from the
 * factory after `validateOptions` succeeds when target === 'angular'.
 *
 * Three preconditions are checked in order:
 *
 *   1. ROZ700 — `@analogjs/vite-plugin-angular` resolvable from `cwd`.
 *      Per D-72, consumers add this explicitly to their `vite.config.ts`
 *      plugins array AFTER `Rozie({ target: 'angular' })`. Rozie does NOT
 *      auto-detect or chain into it.
 *   2. ROZ701 — `@angular/core` resolvable from `cwd`. Rozie's emitter
 *      output imports from `@angular/core`; without it the consumer's
 *      type-checker / runtime fails with cryptic errors.
 *   3. ROZ702 — consumer's installed Vite is >= 6 (analogjs 2.5.x peerDeps
 *      require `vite ^6 || ^7 || ^8` per RESEARCH OQ6 RESOLVED). When vite
 *      is not resolvable at all, `detectViteMajor` returns null and we
 *      skip this check (analogjs's own peer-dep machinery will surface
 *      the missing-vite error first).
 *
 * @throws ROZ700 — `@analogjs/vite-plugin-angular` not resolvable.
 * @throws ROZ701 — `@angular/core` not resolvable.
 * @throws ROZ702 — consumer's Vite < 6.
 */
export function assertAngularPeerDeps(cwd?: string): void {
  if (!detectAnalogjs(cwd)) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_ANGULAR_PEER_DEP_MISSING,
      `target: 'angular' requires '@analogjs/vite-plugin-angular' (^2.5.0) installed in your project. ` +
        `Install: pnpm add -D @analogjs/vite-plugin-angular @angular-devkit/build-angular and add angular() to your vite.config.ts plugins array AFTER Rozie({ target: 'angular' }).`,
    );
  }
  if (!canResolveAngularCore(cwd)) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_ANGULAR_DEP_MISSING,
      `target: 'angular' requires '@angular/core' (^17 || ^18 || ^19 || ^20 || ^21) installed in your project. ` +
        `Install: pnpm add @angular/core @angular/common @angular/platform-browser`,
    );
  }
  const viteMajor = detectViteMajor(cwd);
  if (viteMajor !== null && viteMajor < 6) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_ANGULAR_VITE_VERSION_TOO_LOW,
      `target: 'angular' requires Vite >= 6 (your project has Vite ${viteMajor}.x). ` +
        `@analogjs/vite-plugin-angular@^2.5.0 peerDeps require vite ^6 || ^7 || ^8. ` +
        `Upgrade: pnpm add -D vite@^6 (or ^7 / ^8).`,
    );
  }
}

/**
 * Plan 06.3-01 — runtime peer-dep assertions for `target: 'solid'` (D-139).
 *
 * Mirrors assertReactPeerDeps / assertSveltePeerDeps. Called from the factory
 * after `validateOptions` succeeds when target === 'solid'. Separated from
 * `validateOptions` so:
 *   - Pure-shape validation tests don't need to mock `require.resolve`.
 *   - The factory can choose whether to throw or `console.warn` based on
 *     environment (e.g., test runs vs. production builds).
 *
 * @throws ROZ810 — `vite-plugin-solid` is not resolvable from `cwd`.
 * @throws ROZ811 — `solid-js` itself is not resolvable.
 */
export function assertSolidPeerDeps(cwd?: string): void {
  if (!detectSolidPlugin(cwd)) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_SOLID_PEER_DEP_MISSING,
      `target: 'solid' requires 'vite-plugin-solid' (^2.0) installed in your project. ` +
        `Install: pnpm add -D vite-plugin-solid and add solidPlugin() to your vite.config.ts plugins array AFTER Rozie({ target: 'solid' }).`,
    );
  }
  if (!canResolveSolidJs(cwd)) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_SOLID_DEP_MISSING,
      `target: 'solid' requires 'solid-js' (^1.8) installed in your project. Install: pnpm add solid-js`,
    );
  }
}

/**
 * Plan 06.4-01 — runtime peer-dep assertions for `target: 'lit'` (D-LIT-20).
 *
 * Mirrors assertSolidPeerDeps / assertSveltePeerDeps. Called from the factory
 * after `validateOptions` succeeds when target === 'lit'. Lit has NO host
 * Vite plugin — Lit components are plain ES modules emitting their own
 * `customElements.define()` call at module load, so there is no
 * `detectLitPlugin` analog. Only the two consumer deps (`lit` and
 * `@lit-labs/preact-signals`) are required.
 *
 * @throws ROZ830 — `lit` (^3.2.0) is not resolvable from `cwd`.
 * @throws ROZ831 — `@lit-labs/preact-signals` (^1.0.0) is not resolvable.
 */
export function assertLitPeerDeps(cwd?: string): void {
  if (!canResolveLit(cwd)) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_LIT_PEER_DEP_MISSING,
      `target: 'lit' requires 'lit' (^3.2.0) installed in your project. Install: pnpm add lit`,
    );
  }
  if (!canResolvePreactSignals(cwd)) {
    throw rozieError(
      RozieErrorCode.UNPLUGIN_LIT_SIGNALS_PEER_DEP_MISSING,
      `target: 'lit' requires '@lit-labs/preact-signals' (^1.0.0) installed in your project. Install: pnpm add @lit-labs/preact-signals`,
    );
  }
}
