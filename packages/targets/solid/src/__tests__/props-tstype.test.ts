/**
 * tsType on <props> — solid prints the authored type at every type print site
 * (props interface field, defaultX, onXChange) while components without tsType
 * stay byte-identical. Fixture: examples/PropsTsType.rozie.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');
const SRC = readFileSync(resolve(ROOT, 'examples/PropsTsType.rozie'), 'utf8');

function emit(src: string): string {
  const { code, diagnostics } = compile(src, {
    target: 'solid',
    filename: 'PropsTsType.rozie',
    sourceMap: false,
  });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return code;
}

const PROP_NAMES = ['selectionMode', 'virtual', 'page', 'expanded', 'columns', 'getRowId', 'formatter', 'label'];

describe('props tsType — solid', () => {
  const code = emit(SRC);

  it('prints authored types on interface fields', () => {
    expect(code).toContain("selectionMode?: ('none' | 'single' | 'multiple');");
    expect(code).toContain('page?: PageState;');
    expect(code).toContain('defaultPage?: PageState;');
    expect(code).toContain('onPageChange?: (page: PageState) => void;');
    expect(code).toContain('getRowId?: (((row: unknown, index: number) => string | null)) | null;');
    expect(code).toContain('formatter?: ((value: number) => string);');
    expect(code).toContain('label?: string;');
  });

  it('byte-inert: stripping tsType changes only lines naming the props', () => {
    const stripped = SRC.replace(/\btsType:\s*(?:'[^']*'|"[^"]*"),?\s*/g, '');
    expect(stripped).not.toBe(SRC);
    const strip = (c: string) =>
      c
        .split('\n')
        .filter((l) => !PROP_NAMES.some((n) => new RegExp('(^|[^A-Za-z0-9_])(?:default|on)?' + n + '(?:Change)?(?![A-Za-z0-9_])', 'i').test(l)))
        .join('\n');
    expect(strip(emit(stripped))).toBe(strip(code));
  });

  it('createControllableSignal generic carries the authored type', () => {
    expect(code).toContain('createControllableSignal<PageState>');
    expect(code).toContain('createControllableSignal<ExpandedMap>');
  });
  it('zero-seed cast for a no-default model prop prints the authored type', () => {
    const src = `<rozie name="Zero">
<types>
export type Mode = 'a' | 'b'
</types>
<props>
{
  mode: { type: [String, Number], model: true, tsType: 'Mode' },
}
</props>
<template>
<div>{{ $model.mode }}</div>
</template>
</rozie>`;
    const out = emit(src);
    expect(out).toContain('undefined as unknown as Mode');
    expect(out).not.toMatch(/undefined as unknown as (string|number)/);
  });
});
