/**
 * Lifecycle pairing — Angular `pairClonedLifecycle` invariants (quick 261207-aqa follow-up).
 *
 * `lh.cleanup` is set both for an inline-return `$onMount` cleanup and for a paired
 * `$onMount(fn) + $onUnmount(fn)` (Identifier setup). The emitter used to treat BOTH as "pair with
 * the next `$onUnmount`", so a mount hook with an inline-return cleanup consumed a later, separate
 * `$onUnmount`, skipped the inline-return peel, and never registered the returned cleanup. The
 * runtime proof (both cleanups run on destroy) is tests/angular-runtime/lifecycleCleanups.test.ts.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitAngular } from '../emitAngular.js';

function compile(src: string): string {
  const { ast } = parse(src, { filename: 'Probe.rozie' });
  if (!ast) throw new Error('parse() null AST');
  const registry = createDefaultRegistry();
  const { ir } = lowerToIR(ast, { modifierRegistry: registry });
  if (!ir) throw new Error('lowerToIR() null IR');
  const { code, diagnostics } = emitAngular(ir, { filename: 'Probe.rozie', source: src, modifierRegistry: registry });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return code;
}

describe('angular lifecycle pairing (quick 261207-aqa follow-up)', () => {
  it('an inline-return cleanup AND a separate $onUnmount both register', () => {
    const code = compile(`<rozie name="Both">
<script>
$onMount(() => {
  const tag = 'inline'
  return () => { console.log(tag) }
})
$onUnmount(() => { console.log('separate') })
</script>
<template><div>x</div></template>
</rozie>`);
    // the returned cleanup (closing over `tag`) is registered from inside the mount hook ...
    expect(code).toMatch(/const tag = 'inline';[\s\S]*?this\.__rozieDestroyRef\.onDestroy\(\(\) => \{[\s\S]*?console\.log\(tag\)/);
    // ... and the separate $onUnmount keeps its own registration
    expect(code).toMatch(/inject\(DestroyRef\)\.onDestroy\([\s\S]*?console\.log\('separate'\)/);
  });

  it('an Identifier $onMount + $onUnmount pair stays ONE paired hook (no double registration)', () => {
    const code = compile(`<rozie name="Paired">
<script>
const lock = () => { console.log('lock') }
const unlock = () => { console.log('unlock') }
$onMount(lock)
$onUnmount(unlock)
</script>
<template><div>x</div></template>
</rozie>`);
    expect(code.split('onDestroy(this.unlock)').length - 1).toBe(1);
    expect(code).not.toMatch(/inject\(DestroyRef\)\.onDestroy\(this\.unlock\)/);
  });

  it('an inline-return cleanup with no other $onUnmount is unchanged', () => {
    const code = compile(`<rozie name="Solo">
<script>
$onMount(() => {
  const t = 1
  return () => { console.log(t) }
})
</script>
<template><div>x</div></template>
</rozie>`);
    // the returned cleanup is registered exactly once (the component's own listener-teardown
    // `onDestroy` is a different registration and does not mention the author's cleanup)
    expect(code.match(/console\.log\(t\)/g)).toHaveLength(1);
    expect(code).toMatch(/const t = 1;[\s\S]*?this\.__rozieDestroyRef\.onDestroy\(\(\) => \{[\s\S]*?console\.log\(t\)/);
  });

  it('a concise function body is the cleanup (not a dead statement)', () => {
    const code = compile(`<rozie name="Concise">
<script>
$onMount(() => () => { console.log('teardown-concise') })
</script>
<template><div>x</div></template>
</rozie>`);
    expect(code).toMatch(/this\.__rozieDestroyRef\.onDestroy\(\(\) => \{\s*console\.log\('teardown-concise'\)/);
    // the arrow must not be left as a bare expression statement
    expect(code).not.toMatch(/runOutsideAngular\(\(\) => \{\s*\(\) => \{/);
  });

  it('an early return plus a returned cleanup over locals keeps the cleanup inside the IIFE', () => {
    const code = compile(`<rozie name="Early">
<data>{ n: 0 }</data>
<script>
$onMount(() => {
  const el = document.createElement('div')
  if ($data.n > 5) return
  const t = setInterval(() => {}, 100)
  return () => { clearInterval(t); el.remove() }
})
</script>
<template><div>{{ $data.n }}</div></template>
</rozie>`);
    // the IIFE's returned value is registered; the cleanup still closes over `t` and `el`
    expect(code).toMatch(/const __rozieCleanup = \(\(\) => \{[\s\S]*?const t = setInterval[\s\S]*?return \(\) => \{\s*clearInterval\(t\);\s*el\.remove\(\);/);
    expect(code).toContain("if (typeof __rozieCleanup === 'function') this.__rozieDestroyRef.onDestroy(__rozieCleanup);");
  });
});
