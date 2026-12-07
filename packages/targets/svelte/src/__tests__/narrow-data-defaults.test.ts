/**
 * NARROW-DATA-DEFAULTS invariants (svelte, quick 261207-aqa item 4) — only an EMPTY
 * object-literal `<data>` default gets the widened `Record<string, any>` type. A
 * NON-empty object literal and a call initializer stay untyped and byte-identical
 * (the typecheck witness lives in tests/svelte-typecheck/narrow-data-defaults.test.ts).
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitScript } from '../emit/emitScript.js';

const SRC = `<rozie name="NarrowData">
<data>
{
  bag: {},
  filled: { a: 1 },
  made: makeThing(),
  rows: [],
  marker: null,
}
</data>
<script>
function makeThing() { return {} }
</script>
<template><div>{{ $data.marker }}</div></template>
</rozie>
`;

function lowerSource(src: string) {
  const parsed = parse(src, { filename: 'NarrowData.rozie' });
  if (!parsed.ast) throw new Error('parse returned null');
  const lowered = lowerToIR(parsed.ast, { modifierRegistry: createDefaultRegistry() });
  if (!lowered.ir) throw new Error('lowerToIR returned null');
  return lowered.ir;
}

describe('narrow <data> defaults — svelte', () => {
  const out = emitScript(lowerSource(SRC)).scriptBlock;

  it('widens an empty-object literal to Record<string, any>', () => {
    expect(out).toMatch(/let bag: Record<string, any> = \$state\(\{\}\)/);
  });

  it('keeps the existing [] / null widenings', () => {
    expect(out).toMatch(/let rows: any\[\] = \$state\(\[\]\)/);
    expect(out).toMatch(/let marker: any = \$state\(null\)/);
  });

  it('leaves a non-empty object literal and a call initializer untyped', () => {
    expect(out).toMatch(/let filled = \$state\(\{\s*a: 1\s*\}\)/);
    expect(out).toMatch(/let made = \$state\(makeThing\(\)\)/);
  });
});
