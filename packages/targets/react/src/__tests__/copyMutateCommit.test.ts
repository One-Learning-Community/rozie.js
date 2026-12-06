// quick 261205-m0z (D-02, P-5) — emit-invariant gates for the copy-mutate-commit
// `$data` write lowering (`lowerCopyMutateCommitWrites` in rewrite/rewriteScript.ts).
//
// Behaviour (two unregisters in one commit both land) is proven by the MOUNTED
// tests/registry-unregister.test.tsx; this file pins the SHAPE GATES: the shape that
// must lower to ONE block-bodied functional updater, and the shapes that must fall
// through untouched. Assertions are on emitted-text invariants, never a golden snapshot.
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitReact } from '../emitReact.js';

function compileReact(script: string): string {
  const src = `<rozie name="Reg">
<data>
{ reg: {}, list: [], other: 0 }
</data>
<script>
${script}
</script>
<template>
<div>{{ $data.other }}</div>
</template>
</rozie>`;
  const parsed = parse(src, { filename: 'Reg.rozie' });
  if (!parsed.ast) throw new Error('parse failed');
  const lowered = lowerToIR(parsed.ast, { modifierRegistry: createDefaultRegistry() });
  if (!lowered.ir) throw new Error('lowerToIR failed');
  return emitReact(lowered.ir, { filename: 'Reg.rozie', source: src }).code;
}

const squash = (s: string): string => s.replace(/\s+/g, ' ');

describe('copy-mutate-commit $data write (D-02)', () => {
  it('lowers copy / delete / assign to ONE block-bodied updater over prev', () => {
    const out = squash(
      compileReact(`const drop = (id) => { const n = { ...$data.reg }; delete n[id]; $data.reg = n }`),
    );
    expect(out).toContain('setReg(prev => { const n = { ...prev }; delete n[id]; return n; })');
    expect(out).not.toContain('setReg(n)');
  });

  it('keeps a leading guard and handles member assignment plus delete on an array copy', () => {
    const out = squash(
      compileReact(
        `const edit = (i, v) => { if (i == null) return; const a = [...$data.list]; a[i] = v; delete a[0]; $data.list = a }`,
      ),
    );
    expect(out).toContain('if (i == null) return;');
    expect(out).toContain('setList(prev => { const a = [...prev]; a[i] = v; delete a[0]; return a; })');
  });

  it('falls through when the copy is mutated through a method call', () => {
    const out = squash(
      compileReact(`const add = (v) => { const a = [...$data.list]; a.push(v); $data.list = a }`),
    );
    expect(out).toContain('setList(a)');
    expect(out).not.toContain('setList(prev => {');
  });

  it('falls through when the local is referenced after the commit', () => {
    const out = squash(
      compileReact(`const drop = (id) => { const n = { ...$data.reg }; delete n[id]; $data.reg = n; return n }`),
    );
    expect(out).toContain('setReg(n)');
  });

  it('falls through when another reactive key is read inside the run', () => {
    const out = squash(
      compileReact(`const drop = (id) => { const n = { ...$data.reg }; delete n[id + $data.other]; $data.reg = n }`),
    );
    expect(out).not.toContain('setReg(prev => {');
  });

  it('falls through on a nested-member write (would mutate shared prev)', () => {
    const out = squash(
      compileReact(`const set = (id, v) => { const n = { ...$data.reg }; n[id].x = v; $data.reg = n }`),
    );
    expect(out).not.toContain('setReg(prev => {');
  });

  it('falls through when the copy is not led by a spread of the written key', () => {
    const out = squash(
      compileReact(`const drop = (id) => { const n = { a: 1 }; delete n[id]; $data.reg = n }`),
    );
    expect(out).not.toContain('setReg(prev => {');
  });
});
