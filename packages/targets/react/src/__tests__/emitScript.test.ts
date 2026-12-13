// Plan 04-02 Task 2 — emitScript + emitPropsInterface + emitReact behavior +
// 3 whole-tsx file-snapshot fixtures (Counter, SearchInput, Modal).

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IRComponent } from '@rozie/core';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitPropsInterface } from '../emit/emitPropsInterface.js';
import { emitScript } from '../emit/emitScript.js';
import { emitReactTypes } from '../emit/emitTypes.js';
import { emitReact } from '../emitReact.js';
import {
  ReactImportCollector,
  RuntimeReactImportCollector,
} from '../rewrite/collectReactImports.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../../../..');
const EXAMPLES = resolve(REPO_ROOT, 'examples');
const FIXTURES = resolve(__dirname, '../../fixtures');

function lowerExample(name: string): IRComponent {
  const src = readFileSync(resolve(EXAMPLES, `${name}.rozie`), 'utf8');
  const result = parse(src, { filename: `${name}.rozie` });
  if (!result.ast) throw new Error(`parse() returned null AST for ${name}`);
  const lowered = lowerToIR(result.ast, { modifierRegistry: createDefaultRegistry() });
  if (!lowered.ir) throw new Error(`lowerToIR() returned null IR for ${name}`);
  return lowered.ir;
}

function lowerInline(src: string, name: string): IRComponent {
  const result = parse(src, { filename: `${name}.rozie` });
  if (!result.ast) throw new Error(`parse() returned null AST for ${name}`);
  const lowered = lowerToIR(result.ast, { modifierRegistry: createDefaultRegistry() });
  if (!lowered.ir) throw new Error(`lowerToIR() returned null IR for ${name}`);
  return lowered.ir;
}

describe('emitScript — behavior', () => {
  it('Test 4: Counter produces useControllableState (model:value), useState (hovering), useMemo×2 (canIncrement/canDecrement)', () => {
    const ir = lowerExample('Counter');
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    const { hookSection } = emitScript(ir, collectors);

    expect(hookSection).toMatch(/useControllableState\s*\(\s*\{/);
    expect(hookSection).toMatch(/value:\s*props\.value/);
    expect(hookSection).toMatch(/defaultValue:\s*props\.defaultValue\s*\?\?\s*0/);
    expect(hookSection).toMatch(/onValueChange:\s*props\.onValueChange/);

    // useState for hovering
    expect(hookSection).toMatch(
      /const\s*\[\s*hovering\s*,\s*setHovering\s*\]\s*=\s*useState\(\s*false\s*\)/,
    );

    // useMemo for canIncrement/canDecrement
    expect(hookSection).toMatch(/const canIncrement\s*=\s*useMemo\(/);
    expect(hookSection).toMatch(/const canDecrement\s*=\s*useMemo\(/);

    // Imports collected
    expect(collectors.react.has('useState')).toBe(true);
    expect(collectors.react.has('useMemo')).toBe(true);
    expect(collectors.runtime.has('useControllableState')).toBe(true);
  });

  it('Test 5: Modal paired LifecycleHook (lockScroll, unlockScroll) → ONE useEffect with cleanup return + savedBodyOverflow useRef hoist', () => {
    const ir = lowerExample('Modal');
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    const { hookSection, lifecycleEffectsSection } = emitScript(ir, collectors);

    // Module-let auto-hoisted to useRef('') — still in hookSection
    expect(hookSection).toMatch(/const savedBodyOverflow\s*=\s*useRef\(\s*['"]['"]\s*\)/);

    // Plan 04-04: lifecycle useEffects moved out of hookSection into
    // lifecycleEffectsSection (placed AFTER user arrows by emitReact) so
    // const-arrow / useCallback helpers from userArrowsSection are in scope
    // when the dep array literal evaluates. Eliminates Plan 04-03 deferred
    // TDZ limitation #1.
    const useEffectMatches = lifecycleEffectsSection.match(/useEffect\(/g) ?? [];
    expect(useEffectMatches.length).toBeGreaterThanOrEqual(1);
    // Modal has 3 lifecycle hooks: the paired $onMount(lockScroll)/
    // $onUnmount(unlockScroll), a standalone $onMount(arrow with
    // $refs.dialogEl?.focus()), and a $watch(() => $props.open) that drives
    // lock/unlock on every `open` toggle (the cross-target scroll-lock primitive).
    expect(useEffectMatches.length).toBe(3);

    // Quick 260806-w00 seam 4 (LC-01, D-14) — the paired-cleanup Identifier
    // form now routes through a synced ref so teardown invokes the CURRENT
    // `unlockScroll` instance rather than the render-#1 one. `lockScroll`
    // (the SETUP identifier) is deliberately untouched — D-11: `$onMount(H)`
    // executes DURING mount, when the first-render instance IS current.
    expect(lifecycleEffectsSection).toMatch(
      /return\s*\(\s*\)\s*=>\s*_unlockScrollRef\.current\(\)/,
    );
    expect(lifecycleEffectsSection).not.toMatch(/return\s*\(\s*\)\s*=>\s*unlockScroll\(\)/);
    expect(lifecycleEffectsSection).toContain('lockScroll();');

    expect(collectors.react.has('useRef')).toBe(true);
    expect(collectors.react.has('useEffect')).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // Regression R1d — debug session `linechart-watch-recreate` (round 1, commit
  // cf4f518). Bug B: a `$onMount` hook must run ONCE.
  //
  // Rozie's hook dependency analysis attributed transitive reactive reads —
  // reads occurring inside helper functions a hook merely CALLS — to the
  // caller hook. LineChart.rozie's `$onMount` calls `buildConfig()`, which
  // reads `$props.data`/`$props.options`/`$props.type`. Pre-fix, that turned
  // the mount `useEffect`'s dep array into `[Chart, buildConfig, instance]` —
  // so the mount hook (and its `new Chart()`) re-fired on every data tick.
  //
  // The fix: a mount `useEffect` ALWAYS emits an empty `[]` dep array. Assert
  // it explicitly — a snapshot would silently re-bless a regressed dep array
  // on the next `vitest -u`.
  // ---------------------------------------------------------------------------
  it('R1d: a `$onMount` hook calling a helper that reads $props emits an EMPTY `[]` dep array', () => {
    // Synthetic mirror of LineChart.rozie's mount path: $onMount calls a
    // helper (buildConfig) whose body reads a reactive prop. Pre-fix the
    // helper's reads leaked into the mount useEffect's dep array.
    const src = `<rozie name="MountSynth">
<props>{ data: { type: Object, default: () => ({}) } }</props>
<data>{ instance: null }</data>
<script>
const buildConfig = () => { return { payload: $props.data } }
$onMount(() => { $data.instance = buildConfig() })
</script>
<template><div /></template>
</rozie>`;
    const ir = lowerInline(src, 'MountSynth');
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    const { lifecycleEffectsSection } = emitScript(ir, collectors);
    // Exactly one mount useEffect, and its dep array is the empty literal.
    const useEffectMatches = lifecycleEffectsSection.match(/useEffect\(/g) ?? [];
    expect(useEffectMatches.length).toBe(1);
    // The mount hook MUST close with `, []);` — a run-once effect.
    expect(lifecycleEffectsSection).toMatch(/useEffect\([\s\S]*?,\s*\[\]\s*\)\s*;/);
    // The transitive helper read MUST NOT have pulled `buildConfig` /
    // `props.data` into the dep array (Bug B over-tracking regression).
    expect(lifecycleEffectsSection).not.toMatch(/,\s*\[[^\]]*\bbuildConfig\b[^\]]*\]\s*\)/);
    expect(lifecycleEffectsSection).not.toMatch(/,\s*\[[^\]]*\bprops\.data\b[^\]]*\]\s*\)/);
    // 260519 linechart-watch-recreate Round 4 emitted a targeted, justified
    // `eslint-disable` on the dependency-array line here, because the mount body
    // read the `buildConfig` closure helper and `exhaustive-deps` WOULD flag the
    // intentional `[]` without it.
    //
    // Quick 260803-w7b seam 3 INVERTED that for this exact source. The mount
    // body no longer reads `buildConfig`'s (unstable, per-render) identity — it
    // calls `_buildConfigRef.current()`, and refs are exempt from
    // `exhaustive-deps`. So the rule now reports NOTHING here, which makes the
    // directive an UNUSED one; ESLint v9 defaults `reportUnusedDisableDirectives`
    // to `warn`, and `lint:fixtures` runs `--max-warnings 0`, so emitting it
    // would be a hard gate failure. Measured with the package's own
    // `eslint.config.js` on the post-fix emit:
    //   without the directive → 0 messages;
    //   with it → `Unused eslint-disable directive (no problems were reported
    //   from 'react-hooks/exhaustive-deps')`.
    // The invariant is unchanged — emit the directive IFF the body actually
    // trips the rule (see R4a for the negative case, and the SRC_MAIN snapshot
    // in `emit/__tests__/mountHelperCallRefRewrite.test.ts` for a mount body that
    // still DOES trip it, via a `[]`-dep helper that D-02 leaves un-indirected).
    expect(lifecycleEffectsSection).not.toMatch(
      /\/\/ eslint-disable-line react-hooks\/exhaustive-deps/,
    );
    // ...and the reason it no longer trips is the seam-3 ref indirection. Assert
    // it here so a regression that merely DROPS the directive (rather than
    // removing the violation) fails loudly.
    expect(lifecycleEffectsSection).toContain('_buildConfigRef.current()');
  });

  // ---------------------------------------------------------------------------
  // Regression R4a — debug session `linechart-watch-recreate` (round 4). The
  // targeted `eslint-disable` is CONDITIONAL: eslint v9 reports an unused
  // `eslint-disable` directive as a warning, so emitting one on a mount
  // useEffect that has NO exhaustive-deps violation re-fails the strict gate.
  // A mount `$onMount` whose body reads NOTHING reactive (no closure helper, no
  // prop, no state) must emit a bare `, []);` with NO directive.
  // ---------------------------------------------------------------------------
  it('R4a: a `$onMount` hook with a non-reactive body emits `[]` WITHOUT an eslint-disable directive', () => {
    // Mount body reads only a global (`console`) — nothing reactive — so the
    // emitted `[]` does not trip exhaustive-deps and must NOT carry a directive.
    const src = `<rozie name="MountNoReadSynth">
<data>{ ready: false }</data>
<script>
$onMount(() => { console.log('mounted') })
</script>
<template><div /></template>
</rozie>`;
    const ir = lowerInline(src, 'MountNoReadSynth');
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    const { lifecycleEffectsSection } = emitScript(ir, collectors);
    const useEffectMatches = lifecycleEffectsSection.match(/useEffect\(/g) ?? [];
    expect(useEffectMatches.length).toBe(1);
    // Still a run-once `[]` mount effect.
    expect(lifecycleEffectsSection).toMatch(/useEffect\([\s\S]*?,\s*\[\]\s*\)\s*;/);
    // But NO directive — the body reads nothing reactive, so a directive would
    // become an unused-directive warning and re-fail `lint:fixtures`.
    expect(lifecycleEffectsSection).not.toMatch(/eslint-disable/);
  });

  it('Quick 260515-u2b — WatchHook emits useEffect(cb, deps); deps union getter body deps + callback closure refs to satisfy react-hooks/exhaustive-deps (D-62)', () => {
    const src = `<rozie name="WatchOne">
<props>{ open: { type: Boolean, default: false }, closeOnEscape: { type: Boolean, default: true } }</props>
<script>
const reposition = () => { console.log('repos') }
$watch(() => $props.open, () => { if ($props.closeOnEscape) reposition() })
</script>
<template><div /></template>
</rozie>`;
    const parsed = parse(src, { filename: 'WatchOne.rozie' });
    const ir = lowerToIR(parsed.ast!, { modifierRegistry: createDefaultRegistry() }).ir!;
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    const { lifecycleEffectsSection } = emitScript(ir, collectors);
    // Dep array MUST include props.open (getter body) — that's the watch trigger.
    // Dep array MUST also include `reposition` (closure ref read in callback body)
    // because react-hooks/exhaustive-deps requires every identifier read inside
    // the useEffect callback to appear in the deps. We union getterDeps with
    // computeHelperBodyDeps(callback) — that picks up both closure helpers AND
    // any reactive refs read in the callback body (e.g., props.closeOnEscape).
    // The cost: we lose the "getter-only" semantic purity, but the lint gate
    // (D-62 no-eslint-disable floor) hard-requires this union.
    expect(lifecycleEffectsSection).toMatch(/useEffect\([\s\S]*?\bprops\.open\b/);
    expect(lifecycleEffectsSection).toMatch(/useEffect\([\s\S]*?\breposition\b/);
    expect(collectors.react.has('useEffect')).toBe(true);
  });

  it('Quick 260515-u2b — WatchHook callback body is INLINED into the useEffect callback; deps are the GETTER deps only (props.open)', () => {
    const src = `<rozie name="WatchInlined">
<props>{ open: { type: Boolean, default: false } }</props>
<script>
const fire = () => { console.log('fired') }
$watch(() => $props.open, () => { fire() })
</script>
<template><div /></template>
</rozie>`;
    const parsed = parse(src, { filename: 'WatchInlined.rozie' });
    const ir = lowerToIR(parsed.ast!, { modifierRegistry: createDefaultRegistry() }).ir!;
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    const { lifecycleEffectsSection } = emitScript(ir, collectors);
    // Callback body is inlined; the dep array is the WATCHED EXPRESSION's deps
    // only — `[props.open]`. Bug B fix (260519 linechart-watch-recreate): a
    // $watch re-runs when its getter changes, NOT when callback-body closures
    // (`fire`) change identity. The closure-body union was removed because it
    // pulled unstable `useCallback` identities into the array and re-fired
    // engine recreation every tick. Matches all five sibling targets.
    //
    // 260602-9lw — $watch is now LAZY by default: the effect body is prefixed
    // with a first-run guard that bails on mount. Quick 261205-m0z (D-03): the
    // guard is keyed on the LAST-SEEN DEPS (`useRef(null)` holding the previous
    // deps snapshot), not a first-run boolean, so StrictMode's replayed effect
    // pass (same deps) stays silent. The ref (`_watch0Seen`) stays OUT of the dep
    // array (refs are exempt from exhaustive-deps) — the deps remain `[props.open]`.
    expect(lifecycleEffectsSection).toMatch(
      /useEffect\(\(\) => \{\s*const _watch0Cur = \[props\.open\];\s*const _watch0Prev = _watch0Seen\.current;\s*_watch0Seen\.current = _watch0Cur;\s*if \(_watch0Prev === null \|\| _watch0Cur\.every\(\(_v, _i\) => Object\.is\(_v, _watch0Prev\[_i\]\)\)\) return;\s*fire\(\);\s*\}, \[props\.open\]\);/,
    );
    // The skip ref must never enter the dep array.
    expect(lifecycleEffectsSection).not.toMatch(/\}, \[[^\]]*_watch0Seen[^\]]*\]/);
  });

  // Regression R1e — debug session `linechart-watch-recreate` (round 1, commit
  // cf4f518). The watcher `useEffect` dep array MUST NOT carry the helper /
  // callback identifier (`buildConfig`) — that identifier is an unstable
  // `useCallback` and re-firing the watcher on its identity change is exactly
  // the Bug B chart-recreation defect. Strengthens the WatchInlined case above
  // with an explicit negative assertion keyed to a `buildConfig` helper.
  it('R1e: the watcher `useEffect` dep array does NOT pull in a callback-body helper identifier', () => {
    const src = `<rozie name="WatchHelperSynth">
<props>{ type: { type: String, default: 'line' }, data: { type: Object, default: () => ({}) } }</props>
<data>{ instance: null }</data>
<script>
const buildConfig = () => { return { kind: $props.type, payload: $props.data } }
$watch(() => $props.type, () => { $data.instance = buildConfig() })
</script>
<template><div /></template>
</rozie>`;
    const ir = lowerInline(src, 'WatchHelperSynth');
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    const { lifecycleEffectsSection } = emitScript(ir, collectors);
    // The watcher fires on its getter — `props.type` MUST be in the deps.
    expect(lifecycleEffectsSection).toMatch(/useEffect\([\s\S]*?\bprops\.type\b/);
    // The unstable `buildConfig` helper identity MUST NOT be in the dep array.
    expect(lifecycleEffectsSection).not.toMatch(/,\s*\[[^\]]*\bbuildConfig\b[^\]]*\]\s*\)/);
  });

  it('Quick 260515-u2b — Counter (no watchers) emits no extra useEffect; existing fixtures untouched', () => {
    const ir = lowerExample('Counter');
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    const { lifecycleEffectsSection } = emitScript(ir, collectors);
    // Counter has zero lifecycle + zero watchers, so the section should be empty.
    expect(lifecycleEffectsSection.trim()).toBe('');
  });

  // ---------------------------------------------------------------------------
  // Regression — debug session `react-watch-onunmount-emit` bug #14. A $watch
  // whose callback's first param name COLLIDES with the getter's React-side
  // identifier. `$watch(() => $data.open, (open) => …)` rewrites the getter
  // `$data.open` to the bare `useState` binding `open`; the callback param is
  // also `open`. The param-rebind `const <param> = <getter>;` then emitted a
  // self-referential `const open = open;` — `ReferenceError: Cannot access
  // 'open' before initialization` (TDZ) at render. Fix: skip the rebind when
  // the rendered getter is textually identical to the param name (the body's
  // reads resolve straight to the outer hook binding — a pure no-op rebind).
  // ---------------------------------------------------------------------------
  it('Bug #14: $watch param name colliding with a $data-backed getter emits NO self-referential const', () => {
    const src = `<rozie name="WatchDataCollision">
<data>{ open: false }</data>
<script>
$watch(() => $data.open, (open) => { console.log(open) })
</script>
<template><div /></template>
</rozie>`;
    const ir = lowerInline(src, 'WatchDataCollision');
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    const { lifecycleEffectsSection } = emitScript(ir, collectors);
    // The TDZ-throwing self-referential declaration MUST NOT appear.
    expect(lifecycleEffectsSection).not.toMatch(/const\s+open\s*=\s*open\s*;/);
    // The watcher still fires on `open` (the getter's dep).
    expect(lifecycleEffectsSection).toMatch(/useEffect\([\s\S]*?,\s*\[open\]\s*\)/);
    // The callback body reads `open` directly — resolves to the outer binding.
    expect(lifecycleEffectsSection).toMatch(/console\.log\(open\)/);
  });

  it('Bug #14: $watch param name colliding with a $computed-backed getter emits NO self-referential const', () => {
    const src = `<rozie name="WatchComputedCollision">
<props>{ a: { type: Number, default: 1 } }</props>
<script>
const open = $computed(() => $props.a > 0)
$watch(() => open, (open) => { console.log(open) })
</script>
<template><div /></template>
</rozie>`;
    const ir = lowerInline(src, 'WatchComputedCollision');
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    const { lifecycleEffectsSection } = emitScript(ir, collectors);
    expect(lifecycleEffectsSection).not.toMatch(/const\s+open\s*=\s*open\s*;/);
    expect(lifecycleEffectsSection).toMatch(/useEffect\([\s\S]*?,\s*\[open\]\s*\)/);
  });

  it('Bug #14: a NON-colliding $watch param (getter rewrites to props.open) STILL emits the rebind', () => {
    // Guard the fix's precision — when the getter rewrites to `props.open`
    // (NOT a bare identifier) there is no collision, so the rebind
    // `const open = props.open;` must be preserved.
    const src = `<rozie name="WatchPropNoCollision">
<props>{ open: { type: Boolean, default: false } }</props>
<script>
$watch(() => $props.open, (open) => { console.log(open) })
</script>
<template><div /></template>
</rozie>`;
    const ir = lowerInline(src, 'WatchPropNoCollision');
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    const { lifecycleEffectsSection } = emitScript(ir, collectors);
    expect(lifecycleEffectsSection).toMatch(/const\s+open\s*=\s*props\.open\s*;/);
  });

  // ---------------------------------------------------------------------------
  // Regression — debug session `react-watch-onunmount-emit` bug #15. A
  // STANDALONE `$onUnmount(fn)` (not paired with a preceding `$onMount`) is a
  // cleanup-only hook: `fn` must run on UNMOUNT. The IR carries the body in
  // `lh.setup` with `lh.phase === 'unmount'`; the general lifecycle path
  // treats `lh.setup` as the useEffect SETUP body (runs on mount), so a lone
  // `$onUnmount` previously mis-lowered to `useEffect(() => { fn(); }, [fn])`
  // — firing on MOUNT. Correct shape: `useEffect(() => () => { fn(); }, [])`.
  // ---------------------------------------------------------------------------
  it('Bug #15: a standalone $onUnmount lowers to a cleanup-only useEffect (returns the body, [] deps)', () => {
    const src = `<rozie name="LoneUnmount">
<data>{ ready: false }</data>
<script>
const teardown = () => { console.log('bye') }
$onUnmount(() => { teardown() })
</script>
<template><div /></template>
</rozie>`;
    const ir = lowerInline(src, 'LoneUnmount');
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    const { lifecycleEffectsSection } = emitScript(ir, collectors);
    // Exactly one useEffect for the lone unmount hook.
    const useEffectMatches = lifecycleEffectsSection.match(/useEffect\(/g) ?? [];
    expect(useEffectMatches.length).toBe(1);
    // The body must be RETURNED as a cleanup function — `return () => { … }`.
    expect(lifecycleEffectsSection).toMatch(/useEffect\(\(\)\s*=>\s*\{\s*return\s*\(\)\s*=>\s*\{/);
    // The teardown call lives inside the returned cleanup, not the setup body.
    expect(lifecycleEffectsSection).toMatch(/return\s*\(\)\s*=>\s*\{[\s\S]*?teardown\(\)/);
    // Empty dep array — registers once, fires once on unmount.
    expect(lifecycleEffectsSection).toMatch(/,\s*\[\]\s*\)\s*;/);
    // The teardown call MUST NOT appear as a bare setup-phase statement
    // (i.e. directly inside the useEffect callback, before the `return`).
    expect(lifecycleEffectsSection).not.toMatch(/useEffect\(\(\)\s*=>\s*\{\s*teardown\(\)/);
  });
});

describe('emitPropsInterface — behavior', () => {
  it('Test 6: Counter emits 6-field interface CounterProps (model:value synthesizes 3 fields per D-31/D-56)', () => {
    const ir = lowerExample('Counter');
    const ifaceText = emitPropsInterface(ir);
    expect(ifaceText).toContain('interface CounterProps');
    expect(ifaceText).toMatch(/value\?:\s*number/);
    expect(ifaceText).toMatch(/defaultValue\?:\s*number/);
    expect(ifaceText).toMatch(/onValueChange\?:\s*\(value:\s*number\)\s*=>\s*void/);
    expect(ifaceText).toMatch(/step\?:\s*number/);
    expect(ifaceText).toMatch(/min\?:\s*number/);
    expect(ifaceText).toMatch(/max\?:\s*number/);
  });
});

describe('emitReact — whole-tsx fixture snapshots', () => {
  function readExampleSource(name: string): string {
    return readFileSync(resolve(EXAMPLES, `${name}.rozie`), 'utf8');
  }

  it('Test 7: Counter.tsx — REACT-T-01 + REACT-T-03 + REACT-T-07 anchor', async () => {
    const ir = lowerExample('Counter');
    const source = readExampleSource('Counter');
    const { code, diagnostics } = emitReact(ir, { filename: 'Counter.rozie', source });
    // Sanity: NO `import React from 'react'` (D-68 automatic JSX runtime)
    expect(code).not.toContain("import React from 'react'");
    expect(code).toContain("from 'react'");
    expect(code).toContain('useControllableState');
    expect(code).toContain('interface CounterProps');
    // No emit-time diagnostics for Counter
    expect(diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);

    await expect(code).toMatchFileSnapshot(resolve(FIXTURES, 'Counter.tsx.snap'));
  });

  it('Test 8: Modal.tsx — REACT-T-06 + Pitfall 3 module-let auto-hoist anchor', async () => {
    const ir = lowerExample('Modal');
    const source = readExampleSource('Modal');
    const { code, diagnostics } = emitReact(ir, { filename: 'Modal.rozie', source });
    expect(code).not.toContain("import React from 'react'");
    expect(code).toContain('savedBodyOverflow.current');
    expect(code).toContain('const savedBodyOverflow = useRef');
    // ROZ522 info advisory emitted
    const roz522 = diagnostics.find((d) => d.code === 'ROZ522');
    expect(roz522).toBeDefined();

    await expect(code).toMatchFileSnapshot(resolve(FIXTURES, 'Modal.tsx.snap'));
  });

  it('SearchInput.tsx fixture', async () => {
    const ir = lowerExample('SearchInput');
    const source = readExampleSource('SearchInput');
    const { code } = emitReact(ir, { filename: 'SearchInput.rozie', source });
    expect(code).not.toContain("import React from 'react'");
    expect(code).toContain('interface SearchInputProps');
    expect(code).toContain('useState');
    await expect(code).toMatchFileSnapshot(resolve(FIXTURES, 'SearchInput.tsx.snap'));
  });
});

// Phase 07.3.2-01 — D-SV-16 cross-target port. Producer-side intake of the
// consumer's dynamic-name slots map at emitSlotFiller.ts:140 (`slots={{
// [expr]: (ctx) => (<>...</>) }}`) and per-slot merge `(props.renderX ??
// props.slots?.['x'])` at every slot invocation. D-02 static-wins, D-05
// non-slotted components stay byte-equivalent (Counter has no slots field).
describe('emitPropsInterface / emitReactTypes — §slots-merge intake (Phase 07.3.2 D-SV-16 port)', () => {
  it("Modal (slotted) inline Props interface contains slots?: Record<string, () => import('react').ReactNode>", () => {
    const ir = lowerExample('Modal');
    const ifaceText = emitPropsInterface(ir);
    expect(ifaceText).toContain('interface ModalProps');
    // Phase 07.3.2 Plan 07 (CR-01) — zero-args form matches the no-params
    // named-slot invocation `?.()` at emitSlotInvocation.ts:302. Prior Plan 01
    // wrote `(ctx: any) =>` which contradicts the call site and crashes
    // consumers who destructure ctx.
    expect(ifaceText).toMatch(
      /slots\?:\s*Record<string,\s*\(\)\s*=>\s*import\('react'\)\.ReactNode>/,
    );
    expect(ifaceText).not.toContain('(ctx: any) =>');
  });

  it('Modal (slotted) public .d.ts contains slots?: Record<string, () => ReactNode>', () => {
    const ir = lowerExample('Modal');
    const dtsText = emitReactTypes(ir);
    expect(dtsText).toContain('export interface ModalProps');
    // .d.ts uses bare ReactNode (already imported at file top) — NOT
    // import('react').ReactNode — contrast with inline Props interface.
    expect(dtsText).toMatch(/slots\?:\s*Record<string,\s*\(\)\s*=>\s*ReactNode>/);
    // Ensure the .d.ts side does NOT use the import('react') verbose form.
    expect(dtsText).not.toMatch(
      /slots\?:\s*Record<string,\s*\(\)\s*=>\s*import\('react'\)\.ReactNode>/,
    );
    // Phase 07.3.2 Plan 07 (CR-01) — old one-arg form must be gone.
    expect(dtsText).not.toContain('(ctx: any) =>');
  });

  it('Counter (non-slotted) emits NO slots?: field in inline Props interface (D-05 byte-equivalence)', () => {
    const ir = lowerExample('Counter');
    const ifaceText = emitPropsInterface(ir);
    expect(ifaceText).not.toMatch(/slots\?:\s*Record/);
  });

  it('Counter (non-slotted) emits NO slots?: field in public .d.ts (D-05 byte-equivalence)', () => {
    const ir = lowerExample('Counter');
    const dtsText = emitReactTypes(ir);
    expect(dtsText).not.toMatch(/slots\?:\s*Record/);
  });
});

// Phase 07.3.2-07 — CR-01 fix from REVIEW.md. The dynamic-slots map value
// type MUST match the no-params named-slot invocation form at
// emitSlotInvocation.ts:302 (`?.()`, zero args). Plan 01 wrote `(ctx: any)
// =>` (one arg); Plan 04 wired the call site as zero-args. A consumer-
// supplied `slots={{ brand: (ctx) => ctx.x }}` crashes at runtime because
// `ctx === undefined`. This block locks the contract so future drift is a
// snapshot-layer failure rather than a runtime regression.
describe('emitPropsInterface / emitReactTypes — §slots-merge-cr01 value type matches no-args invocation form', () => {
  it('emitPropsInterface(slottedIr) emits the zero-args form on the inline TSX Props interface', () => {
    const ir = lowerExample('Modal');
    const out = emitPropsInterface(ir);
    expect(out).toContain("slots?: Record<string, () => import('react').ReactNode>");
    expect(out).not.toContain('(ctx: any) =>');
  });

  it('emitReactTypes(slottedIr) emits the zero-args form on the public .d.ts and brings ReactNode into scope', () => {
    const ir = lowerExample('Modal');
    const out = emitReactTypes(ir);
    expect(out).toContain('slots?: Record<string, () => ReactNode>');
    expect(out).not.toContain('(ctx: any) =>');
    expect(out).toContain("import type { ReactNode } from 'react';");
  });

  it('emitPropsInterface(nonSlottedIr) does NOT emit any slots?: field (Counter — D-05 byte-equivalence)', () => {
    const ir = lowerExample('Counter');
    const out = emitPropsInterface(ir);
    expect(out).not.toMatch(/slots\?:/);
  });

  it('contract symmetry: BOTH emitters declare the slots map as `() =>` (no args) for the same IR (Pitfall 1 lock)', () => {
    const ir = lowerExample('Modal');
    const ifaceText = emitPropsInterface(ir);
    const dtsText = emitReactTypes(ir);
    const ifaceSlotLine = ifaceText.split('\n').find((l) => l.includes('slots?:')) ?? '';
    const dtsSlotLine = dtsText.split('\n').find((l) => l.includes('slots?:')) ?? '';
    expect(ifaceSlotLine).not.toBe('');
    expect(dtsSlotLine).not.toBe('');
    expect(ifaceSlotLine).toContain('() =>');
    expect(dtsSlotLine).toContain('() =>');
    expect(ifaceSlotLine).not.toContain('(ctx:');
    expect(dtsSlotLine).not.toContain('(ctx:');
  });
});

describe('emitSlotInvocation — §slots-merge invocation (Phase 07.3.2 D-02 static-wins)', () => {
  it("header-slot invocation merges (props.renderHeader ?? props.slots?.['header']) at invocation site", () => {
    // Whole-Modal emit ensures the merged fieldRef expression appears at every
    // invocation site. D-02 static-wins: static prop LEFT of `??`, dynamic
    // slots map RIGHT.
    const ir = lowerExample('Modal');
    const source = readFileSync(resolve(EXAMPLES, 'Modal.rozie'), 'utf8');
    const { code } = emitReact(ir, { filename: 'Modal.rozie', source });
    // Modal declares header + default + footer slots.
    expect(code).toContain("(props.renderHeader ?? props.slots?.['header'])");
    expect(code).toContain("(props.renderFooter ?? props.slots?.['footer'])");
  });

  it("default-slot invocation uses empty-string sentinel: (props.children ?? props.slots?.['']) (D-18 invariant)", () => {
    const ir = lowerExample('Modal');
    const source = readFileSync(resolve(EXAMPLES, 'Modal.rozie'), 'utf8');
    const { code } = emitReact(ir, { filename: 'Modal.rozie', source });
    // D-18 empty-string sentinel for default slot key in the dynamic slots map.
    expect(code).toContain("(props.children ?? props.slots?.[''])");
  });
});

// Phase 21 Plan 02 ($expose) — React forwardRef + useImperativeHandle + typed
// <Name>Handle in BOTH the inline .tsx AND the hand-rolled emitTypes.ts .d.ts.
// D-03 is the hardest constraint: when ir.expose is empty, BOTH surfaces are
// byte-for-byte unchanged (no forwardRef, no Handle interface, no import change,
// the `declare function` form preserved).
const EXPOSE_PROBE_SRC = `<rozie name="ExposeProbe">
<template>
  <input :ref="inputEl" :value="text" @input="onInput" />
</template>
<data>
{ text: "" }
</data>
<script>
function reset() { $data.text = ""; }
function focus() { $refs.inputEl.focus(); }
function onInput(e) { $data.text = e.target.value; }
$expose({ reset, focus });
</script>
</rozie>`;

// A typed (`<script lang="ts">`) $expose source so the synthesized handle
// interface carries the author signatures rather than the untyped fallback.
const EXPOSE_PROBE_TS_SRC = `<rozie name="ExposeProbeTs">
<template>
  <input :ref="inputEl" :value="text" @input="onInput" />
</template>
<data>
{ text: "" }
</data>
<script lang="ts">
function reset(): void { $data.text = ""; }
function setText(next: string): void { $data.text = next; }
function onInput(e: any) { $data.text = e.target.value; }
$expose({ reset, setText });
</script>
</rozie>`;

// A non-$expose source built from the SAME template/data/script shape minus the
// `$expose(...)` line — its emitted .tsx / .d.ts is the byte-identity baseline.
const NO_EXPOSE_SRC = `<rozie name="ExposeProbe">
<template>
  <input :ref="inputEl" :value="text" @input="onInput" />
</template>
<data>
{ text: "" }
</data>
<script>
function reset() { $data.text = ""; }
function focus() { $refs.inputEl.focus(); }
function onInput(e) { $data.text = e.target.value; }
</script>
</rozie>`;

describe('emitReact — $expose forwardRef framing (Phase 21 Plan 02, REQ-5, D-03)', () => {
  it('exposed source wraps the component in forwardRef + emits useImperativeHandle with the exposed names', () => {
    const ir = lowerInline(EXPOSE_PROBE_SRC, 'ExposeProbe');
    expect(ir.expose.map((e) => e.name)).toEqual(['reset', 'focus']);
    const { code } = emitReact(ir, { filename: 'ExposeProbe.rozie', source: EXPOSE_PROBE_SRC });

    // forwardRef framing: const Foo = forwardRef<FooHandle, FooProps>(...); export default Foo;
    expect(code).toContain(
      'const ExposeProbe = forwardRef<ExposeProbeHandle, ExposeProbeProps>(function ExposeProbe(props: ExposeProbeProps, ref): JSX.Element {',
    );
    expect(code).toContain('export default ExposeProbe;');
    // The plain `export default function` shape is gone for the exposed case.
    expect(code).not.toContain('export default function ExposeProbe(');

    // 260618-ao9 — stable-identity, live-read handle: a useRef mirror + a
    // dispatch wrapper per verb (was `useImperativeHandle(ref, () => ({ reset, focus }), [])`).
    expect(code).toContain('const _rozieExposeRef = useRef({ reset, focus });');
    expect(code).toContain('_rozieExposeRef.current = { reset, focus };');
    expect(code).toContain('useImperativeHandle(ref, () => ({');
    expect(code).toContain(
      'reset: (...args: Parameters<typeof reset>): ReturnType<typeof reset> => flushSync(() => _rozieExposeRef.current.reset(...args))',
    );
    expect(code).toContain(
      'focus: (...args: Parameters<typeof focus>): ReturnType<typeof focus> => flushSync(() => _rozieExposeRef.current.focus(...args))',
    );
    expect(code).toContain('}), []);');

    // inline interface adjacent to the props interface.
    expect(code).toContain('interface ExposeProbeHandle {');

    // The raw `$expose({...})` call is stripped from the emitted body.
    expect(code).not.toContain('$expose(');
  });

  it('forwardRef + useImperativeHandle imports from `react` appear only when exposed', () => {
    const exposed = lowerInline(EXPOSE_PROBE_SRC, 'ExposeProbe');
    const exposedOut = emitReact(exposed, {
      filename: 'ExposeProbe.rozie',
      source: EXPOSE_PROBE_SRC,
    }).code;
    expect(exposedOut).toMatch(/import \{[^}]*\bforwardRef\b[^}]*\} from 'react';/);
    expect(exposedOut).toMatch(/import \{[^}]*\buseImperativeHandle\b[^}]*\} from 'react';/);

    const plain = lowerInline(NO_EXPOSE_SRC, 'ExposeProbe');
    const plainOut = emitReact(plain, {
      filename: 'ExposeProbe.rozie',
      source: NO_EXPOSE_SRC,
    }).code;
    expect(plainOut).not.toContain('forwardRef');
    expect(plainOut).not.toContain('useImperativeHandle');
  });

  it('typed <script lang="ts"> exposed methods carry their author signatures in the inline handle interface', () => {
    const ir = lowerInline(EXPOSE_PROBE_TS_SRC, 'ExposeProbeTs');
    const { code } = emitReact(ir, {
      filename: 'ExposeProbeTs.rozie',
      source: EXPOSE_PROBE_TS_SRC,
    });
    expect(code).toContain('interface ExposeProbeTsHandle {');
    expect(code).toContain('reset(): void;');
    expect(code).toContain('setText(next: string): void;');
    // 260618-ao9 — dispatch-wrapper handle (was `({ reset, setText }), []`).
    // `setText` is also the generated `useState` setter of `<data>` `text`. The author's function
    // is `setText$local` inside the component; the handle key stays `setText` (quick 261213-97y;
    // before it, this emit declared `setText` twice and the handle pointed at the state setter).
    expect(code).toContain('const _rozieExposeRef = useRef({ reset, setText: setText$local });');
    expect(code).toContain(
      'reset: (...args: Parameters<typeof reset>): ReturnType<typeof reset> => flushSync(() => _rozieExposeRef.current.reset(...args))',
    );
    expect(code).toContain(
      'setText: (...args: Parameters<typeof setText$local>): ReturnType<typeof setText$local> => flushSync(() => _rozieExposeRef.current.setText(...args))',
    );
  });

  it('byte-identity: a non-$expose source emits the EXACT plain function shape (no forwardRef, no Handle, no useImperativeHandle)', () => {
    const ir = lowerInline(NO_EXPOSE_SRC, 'ExposeProbe');
    expect(ir.expose).toEqual([]);
    const { code } = emitReact(ir, { filename: 'ExposeProbe.rozie', source: NO_EXPOSE_SRC });

    // The current canonical plain shape is preserved verbatim.
    expect(code).toContain(
      'export default function ExposeProbe(props: ExposeProbeProps): JSX.Element {',
    );
    expect(code).not.toContain('forwardRef');
    expect(code).not.toContain('useImperativeHandle');
    expect(code).not.toContain('Handle');
    expect(code).not.toContain('const ExposeProbe = forwardRef');
  });

  it('byte-identity (legacy fallback path): a non-$expose source with no opts.source emits the plain function shape', () => {
    const ir = lowerInline(NO_EXPOSE_SRC, 'ExposeProbe');
    // No `source` → buildShellLegacy path. Must also stay byte-identical.
    const { code } = emitReact(ir, {});
    expect(code).toContain(
      'export default function ExposeProbe(props: ExposeProbeProps): JSX.Element {',
    );
    expect(code).not.toContain('forwardRef');
    expect(code).not.toContain('useImperativeHandle');
  });

  it('legacy fallback path also wraps in forwardRef when exposed', () => {
    const ir = lowerInline(EXPOSE_PROBE_SRC, 'ExposeProbe');
    // No `source` → buildShellLegacy path. Must still carry the forwardRef framing.
    const { code } = emitReact(ir, {});
    expect(code).toContain(
      'const ExposeProbe = forwardRef<ExposeProbeHandle, ExposeProbeProps>(function ExposeProbe(props: ExposeProbeProps, ref): JSX.Element {',
    );
    expect(code).toContain('export default ExposeProbe;');
    // 260618-ao9 — dispatch-wrapper handle on the legacy path too.
    expect(code).toContain('const _rozieExposeRef = useRef({ reset, focus });');
    expect(code).toContain(
      'reset: (...args: Parameters<typeof reset>): ReturnType<typeof reset> => flushSync(() => _rozieExposeRef.current.reset(...args))',
    );
  });
});

describe('emitReactTypes — $expose .d.ts handle interface (Phase 21 Plan 02, REQ-10, D-03)', () => {
  it('exposed source emits `export interface <Name>Handle` and a ForwardRefExoticComponent declaration', () => {
    const ir = lowerInline(EXPOSE_PROBE_SRC, 'ExposeProbe');
    const dts = emitReactTypes(ir);
    expect(dts).toContain('export interface ExposeProbeHandle {');
    expect(dts).toContain(
      'declare const ExposeProbe: React.ForwardRefExoticComponent<ExposeProbeProps & React.RefAttributes<ExposeProbeHandle>>;',
    );
    // The plain `declare function` form is replaced for the exposed case.
    expect(dts).not.toContain('declare function ExposeProbe(');
    expect(dts).toContain('export default ExposeProbe;');
  });

  it('the ForwardRefExoticComponent/RefAttributes import is present only when exposed', () => {
    const exposed = emitReactTypes(lowerInline(EXPOSE_PROBE_SRC, 'ExposeProbe'));
    expect(exposed).toMatch(/import type \{[^}]*ForwardRefExoticComponent[^}]*\} from 'react';/);
    expect(exposed).toMatch(/import type \{[^}]*RefAttributes[^}]*\} from 'react';/);

    const plain = emitReactTypes(lowerInline(NO_EXPOSE_SRC, 'ExposeProbe'));
    expect(plain).not.toContain('ForwardRefExoticComponent');
    expect(plain).not.toContain('RefAttributes');
  });

  it('typed exposed methods carry their author signatures in the .d.ts handle interface', () => {
    const ir = lowerInline(EXPOSE_PROBE_TS_SRC, 'ExposeProbeTs');
    const dts = emitReactTypes(ir);
    expect(dts).toContain('export interface ExposeProbeTsHandle {');
    expect(dts).toContain('reset(): void;');
    expect(dts).toContain('setText(next: string): void;');
  });

  it('byte-identity: a non-$expose source emits the EXACT current `declare function` .d.ts (no Handle, no import change)', () => {
    const ir = lowerInline(NO_EXPOSE_SRC, 'ExposeProbe');
    const dts = emitReactTypes(ir);
    expect(dts).toContain('declare function ExposeProbe(props: ExposeProbeProps): JSX.Element;');
    expect(dts).not.toContain('Handle');
    expect(dts).not.toContain('ForwardRefExoticComponent');
    expect(dts).not.toContain('RefAttributes');
    // import line unchanged (only ReactNode).
    expect(dts.split('\n')[0]).toBe("import type { ReactNode } from 'react';");
  });
});

// ---------------------------------------------------------------------------
// Quick 260622-siv — setup-once props-seed fold.
//
// A top-level `$data.x = <props expr>` seed is rewritten (rewriteScript.ts)
// into a render-body `setX(expr)` call. Combined with section 5c's
// `useState(<lit>)` from the `<data>` literal default, that yields
// `useState(lit)` PLUS an unconditional render-body `setX(expr)` — which
// re-runs on every render → React error #301 (infinite re-render). The seed
// pre-pass folds the qualifying seed into a lazy `useState(() => expr)`
// initializer and drops the redundant `setX`. Four gates keep it surgical;
// the GUARDs below assert in-handler resets and multi-seeds stay as `setX`.
// ---------------------------------------------------------------------------
describe('emitScript — setup-once props-seed fold (quick 260622-siv)', () => {
  function emit(ir: IRComponent) {
    const collectors = {
      react: new ReactImportCollector(),
      runtime: new RuntimeReactImportCollector(),
    };
    return emitScript(ir, collectors);
  }

  it('Seed: a top-level `$data.x = <props expr>` seed folds into useState(() => expr) with no render-body setX', () => {
    const src = `<rozie name="Seed">
<props>{ value: { type: null, default: null } }</props>
<data>{ draft: '' }</data>
<script lang="ts">
$data.draft = $props.value != null ? String($props.value) : ''
</script>
<template><input :value="$data.draft" /></template>
</rozie>`;
    const ir = lowerInline(src, 'Seed');
    const { hookSection, userArrowsSection } = emit(ir);
    // Folded into the lazy initializer (props.value reads are render-safe).
    expect(hookSection).toContain("useState(() => props.value != null ? String(props.value) : '')");
    // The redundant render-body setter is dropped.
    expect(userArrowsSection).not.toContain('setDraft(');
  });

  it('GUARD 1 — handler not folded: top-level seed folds but an in-handler `$data.draft = ""` reset stays as setDraft', () => {
    const src = `<rozie name="SeedHandler">
<props>{ value: { type: null, default: null } }</props>
<data>{ draft: '' }</data>
<script lang="ts">
$data.draft = $props.value != null ? String($props.value) : ''
const clearDraft = () => {
  $data.draft = ''
}
</script>
<template><input :value="$data.draft" @blur="clearDraft()" /></template>
</rozie>`;
    const ir = lowerInline(src, 'SeedHandler');
    const { hookSection, userArrowsSection } = emit(ir);
    expect(hookSection).toContain("useState(() => props.value != null ? String(props.value) : '')");
    // The in-handler reset survives — only the top-level seed folds.
    expect(userArrowsSection).toContain("setDraft('')");
  });

  it('GUARD 2 — multi-seed not folded: two top-level `$data.draft = …` assignments stay as setDraft (no lazy useState)', () => {
    const src = `<rozie name="SeedMulti">
<props>{ value: { type: null, default: null } }</props>
<data>{ draft: '' }</data>
<script lang="ts">
$data.draft = $props.value != null ? String($props.value) : ''
$data.draft = 'fallback'
</script>
<template><input :value="$data.draft" /></template>
</rozie>`;
    const ir = lowerInline(src, 'SeedMulti');
    const { hookSection, userArrowsSection } = emit(ir);
    // Two top-level seeds for the same key → fold neither.
    expect(hookSection).not.toContain('useState(() =>');
    expect(userArrowsSection).toContain('setDraft(');
  });
});
