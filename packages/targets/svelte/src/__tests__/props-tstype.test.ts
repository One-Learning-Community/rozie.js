/**
 * tsType on <props> — svelte prints the authored type on the Props interface and
 * on the synthesized `on<x>change` handler (only for a prop with tsType).
 * Fixture: examples/PropsTsType.rozie.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');
const SRC = readFileSync(resolve(ROOT, 'examples/PropsTsType.rozie'), 'utf8');

function emit(src: string, filename = 'PropsTsType.rozie'): string {
  const { code, diagnostics } = compile(src, { target: 'svelte', filename, sourceMap: false });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return code;
}

describe('props tsType — svelte', () => {
  const code = emit(SRC);

  it('prints authored types on interface Props', () => {
    expect(code).toContain("selectionMode?: ('none' | 'single' | 'multiple');");
    expect(code).toContain('page?: PageState;');
    expect(code).toContain('getRowId?: (((row: unknown, index: number) => string | null)) | null;');
    expect(code).toContain('formatter?: ((value: number) => string);');
    expect(code).toContain('label?: string;');
  });

  const WRAP = (tsTypeAttr: string) => `<rozie name="Wrap">
<components>
{
  Modal: './Modal.rozie',
}
</components>
<types>
export interface PageState { pageIndex: number }
</types>
<props>
{
  open: { type: Object, model: true, ${tsTypeAttr} default: () => ({ pageIndex: 0 }) },
}
</props>
<template>
<Modal r-model:open="$props.open" />
</template>
</rozie>`;

  it('synthesized on<x>change is typed (x: T) => void when the prop has tsType', () => {
    const out = emit(WRAP("tsType: 'PageState',"), resolve(ROOT, 'examples/Wrap.rozie'));
    expect(out).toContain('onopenchange?: (open: PageState) => void;');
    // the call site passes exactly the single value
    expect(out).toContain('onopenchange?.(__rozieNext)');
  });

  it('synthesized on<x>change stays untyped without tsType', () => {
    const out = emit(WRAP(''), resolve(ROOT, 'examples/Wrap.rozie'));
    expect(out).toContain('onopenchange?: (...args: any[]) => void;');
  });
});
