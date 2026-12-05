/**
 * model-tuple-seed-typecheck.test.ts — red-first gate for the React model-prop
 * seed typing seam (quick 261205-jx6).
 *
 * `useControllableState<T>` infers T from `value`, `defaultValue` and
 * `onValueChange`. For a model prop with a `tsType` and an array-literal FACTORY
 * default (`default: () => [0, 0]`), the seed is `(() => [0, 0])()`, an IIFE whose
 * array literal gets no tuple context and is typed `number[]`. The contravariant
 * `onValueChange` candidate (the tuple) wins inference, and `number[]` is then
 * rejected: TS2322 "Type 'number[]' is not assignable to type 'MapLibreLngLat'".
 *
 * Fix: give the call its type argument (`useControllableState<T>({...})`) from the
 * prop's authored type, so the seed is contextually typed. Only that shape changes.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = resolve(HERE, '../..');
const ROOT = resolve(HERE, '../../../../..');

const SRC = `<rozie name="TupleSeed">
<types>
export type Pair = [lng: number, lat: number]
</types>
<props>
{
  center: { type: Array, model: true, tsType: 'Pair', default: () => [0, 0] },
  tags: { type: Array, model: true, tsType: 'string[]', default: () => [] },
}
</props>
<template>
<div>{{ $props.center[0] }}</div>
</template>
</rozie>`;

function emit(): string {
  const { code, diagnostics } = compile(SRC, { target: 'react', filename: 'TupleSeed.rozie', sourceMap: false });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return code;
}

describe('React model seed typing — tuple-typed model with an array factory default', () => {
  it('emitted TupleSeed.tsx is tsc --noEmit clean (strict)', () => {
    const code = emit();
    const dir = mkdtempSync(join(tmpdir(), 'rozie-react-tuple-seed-'));
    try {
      writeFileSync(join(dir, 'TupleSeed.tsx'), code, 'utf8');
      writeFileSync(
        join(dir, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: {
            noEmit: true, module: 'ESNext', target: 'ES2022', moduleResolution: 'bundler',
            strict: true, jsx: 'react-jsx', skipLibCheck: true, types: ['react'],
            lib: ['ES2022', 'DOM', 'DOM.Iterable'],
          },
          include: ['TupleSeed.tsx'],
        }),
        'utf8',
      );
      symlinkSync(join(PKG_ROOT, 'node_modules'), join(dir, 'node_modules'), 'dir');
      try {
        execFileSync(resolve(ROOT, 'node_modules/.bin/tsc'), ['--noEmit', '-p', 'tsconfig.json'], { cwd: dir, stdio: 'pipe' });
      } catch (err) {
        const out = (err as { stdout?: Buffer }).stdout?.toString() ?? '';
        throw new Error('tsc --noEmit exited non-zero:\n' + out);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a model prop WITHOUT a tsType keeps the untyped call (byte-inert)', () => {
    const src = `<rozie name="Plain">
<props>
{
  items: { type: Array, model: true, default: () => [] },
}
</props>
<template><div>{{ $props.items.length }}</div></template>
</rozie>`;
    const { code } = compile(src, { target: 'react', filename: 'Plain.rozie', sourceMap: false });
    expect(code).toContain('useControllableState({');
    expect(code).not.toContain('useControllableState<');
  });
});
