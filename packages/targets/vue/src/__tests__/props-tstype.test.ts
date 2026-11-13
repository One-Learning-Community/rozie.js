/**
 * tsType on <props> — vue prints the authored type at every static type print
 * site (defineProps field, defineModel / computed generics), and keeps the
 * Boolean guard `true | (T)` so @vue/compiler-sfc still infers Boolean
 * casting. Components without tsType stay byte-identical.
 * Fixture: examples/PropsTsType.rozie.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');
const SRC = readFileSync(resolve(ROOT, 'examples/PropsTsType.rozie'), 'utf8');

function emit(src: string): string {
  const { code, diagnostics } = compile(src, {
    target: 'vue',
    filename: 'PropsTsType.rozie',
    sourceMap: false,
  });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return code;
}

const stripTsType = (s: string): string => s.replace(/\btsType:\s*(?:'[^']*'|"[^"]*"),?\s*/g, '');

/** Run compiler-sfc with no registerTS (worst case) and return the `props:` object. */
function inferredProps(sfcSource: string): string {
  const sfc = require('@vue/compiler-sfc') as typeof import('@vue/compiler-sfc');
  const { descriptor } = sfc.parse(sfcSource, { filename: 'x.vue' });
  const out = sfc.compileScript(descriptor, { id: 'x' });
  const m = out.content.match(/ {2}props: ([\s\S]*?),\n {2}emits:/);
  expect(m, out.content).not.toBeNull();
  return m![1]!;
}

describe('props tsType — vue', () => {
  const code = emit(SRC);

  it('prints authored types on defineProps fields and model generics', () => {
    expect(code).toContain("selectionMode?: ('none' | 'single' | 'multiple')");
    expect(code).toContain('virtual?: true | VirtualMode');
    expect(code).toContain('columns?: ColumnConfig[]');
    expect(code).toContain('getRowId?: ((row: unknown, index: number) => string | null) | null');
    expect(code).toContain('formatter?: ((value: number) => string)');
    expect(code).toContain("defineModel<PageState>('page'");
    expect(code).toContain("defineModel<true | ExpandedMap>('expanded'");
    expect(code).toContain('computed<PageState>');
    expect(code).toContain('computed<true | ExpandedMap>');
    expect(code).toContain('label?: string');
  });

  it('compiler-sfc infers identical runtime props with and without tsType', () => {
    const withTs = inferredProps(code);
    const without = inferredProps(emit(stripTsType(SRC)));
    expect(withTs).toBe(without);
    expect(withTs).toMatch(/virtual: \{ type: \[Boolean, String\]/);
    // a Boolean model prop keeps its Boolean casting through defineModel too
    expect(withTs).toMatch(/"expanded": \{ type: \[Boolean, Object\]/);
  });

  it('guard-off control: a String prop has no `true |`', () => {
    const out = emit(`<rozie name="G">
<props>
{
  mode: { type: String, tsType: "'a' | 'b'", default: 'a' },
}
</props>
<template>
<div>{{ $props.mode }}</div>
</template>
</rozie>`);
    expect(out).toContain("mode?: ('a' | 'b')");
    expect(out).not.toContain('true |');
  });

  it('no-tsType component is unchanged (no authored-type leakage)', () => {
    const out = emit(stripTsType(SRC));
    expect(out).not.toMatch(/\w\?: true \|/);
    expect(out).not.toContain('<true |');
    expect(out).not.toContain('PageState>');
  });
});
