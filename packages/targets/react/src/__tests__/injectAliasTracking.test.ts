// quick 261205-m0z (D-04) — emit-invariant gates for the `$inject` dependency tracking
// (`emit/injectAliasTracking.ts`, consumed by `computeHelperBodyDeps` and the lazy-`$watch`
// guard in `emit/emitScript.ts`).
//
// Behaviour (a nested consumer's watch sees a re-provided value) is proven by the MOUNTED
// tests/inject-alias-rebind.test.tsx; this file pins the SHAPE GATES: what must become a
// dependency, and what must be left alone. Assertions are on emitted-text invariants.
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitReact } from '../emitReact.js';

function compileReact(script: string): string {
  const src = `<rozie name="Probe">
<props>
{ source: { type: String, default: undefined } }
</props>
<data>
{ seen: '' }
</data>
<script>
${script}
</script>
<template>
<div>{{ $data.seen }}</div>
</template>
</rozie>`;
  const parsed = parse(src, { filename: 'Probe.rozie' });
  if (!parsed.ast) throw new Error('parse failed');
  const lowered = lowerToIR(parsed.ast, { modifierRegistry: createDefaultRegistry() });
  if (!lowered.ir) throw new Error('lowerToIR failed');
  return emitReact(lowered.ir, { filename: 'Probe.rozie', source: src }).code;
}

const squash = (s: string): string => s.replace(/\s+/g, ' ');

const MOUNT_USES = `$onMount(() => { $data.seen = String(read()) })`;

describe('$inject dependency tracking (D-04)', () => {
  it('a helper that reads an injected binding directly depends on it', () => {
    const out = squash(
      compileReact(`
const injected = $inject('k', null)
const read = () => $props.source ?? (injected && injected.id)
${MOUNT_USES}`),
    );
    expect(out).toMatch(/const read = useCallback\([^;]*\[injected, props\.source\]\)/);
  });

  it('a helper that reads a module-let alias of the injected binding depends on the binding', () => {
    const out = squash(
      compileReact(`
const injected = $inject('k', null)
let alias = null
alias = injected
const read = () => $props.source ?? (alias && alias.id)
${MOUNT_USES}`),
    );
    expect(out).toMatch(/const read = useCallback\([^;]*alias\.current[^;]*\[injected, props\.source\]\)/);
  });

  it('an alias that is ALSO written elsewhere is not tracked (it can hold something else)', () => {
    const out = squash(
      compileReact(`
const injected = $inject('k', null)
let alias = null
alias = injected
const reset = () => { alias = null }
const read = () => $props.source ?? (alias && alias.id)
${MOUNT_USES}`),
    );
    expect(out).not.toMatch(/\[injected, props\.source\]/);
  });

  it('an alias assigned from a non-injected value is not tracked', () => {
    const out = squash(
      compileReact(`
const injected = $inject('k', null)
let alias = null
alias = { id: 'x' }
const read = () => $props.source ?? (alias && alias.id)
${MOUNT_USES}`),
    );
    expect(out).not.toContain('injected,');
  });

  it('a helper that reads neither the binding nor an alias is untouched', () => {
    const out = squash(
      compileReact(`
const injected = $inject('k', null)
const read = () => $props.source ?? 'none'
${MOUNT_USES}`),
    );
    expect(out).toMatch(/const read = useCallback\([^;]*\[props\.source\]\)/);
    expect(out).not.toMatch(/\[injected/);
  });

  it('a component without $inject emits no injected dependency', () => {
    const out = squash(
      compileReact(`
const read = () => $props.source ?? 'none'
${MOUNT_USES}`),
    );
    expect(out).not.toContain('useContext');
  });

  it('a lazy $watch over an injected-dependent getter guards on the watched VALUE', () => {
    const out = squash(
      compileReact(`
const injected = $inject('k', null)
const read = () => $props.source ?? (injected && injected.id)
${MOUNT_USES}
$watch(() => read(), (v) => { $data.seen = v })`),
    );
    expect(out).toContain('const _watch0Cur = [read()]');
    // the effect still re-runs on the helper's identity
    expect(out).toMatch(/\}, \[read\]\)/);
  });

  it('a lazy $watch over a call that never reaches an injected binding keeps its identity guard', () => {
    const out = squash(
      compileReact(`
const injected = $inject('k', null)
const read = () => $props.source ?? 'none'
${MOUNT_USES}
$watch(() => read(), (v) => { $data.seen = v })`),
    );
    expect(out).toContain('const _watch0Cur = [read]');
  });
});
