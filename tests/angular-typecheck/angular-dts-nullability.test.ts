/**
 * Published Angular `.d.ts` keeps `undefined` and `null` in input types.
 *
 * The @rozie-ui Angular leaves build with `strict: false`. TypeScript then prints an
 * inferred field type into the `.d.ts` with `null` and `undefined` erased, so
 * `input<T | undefined>()` was published as `InputSignal<T>` and a strict consumer could
 * not bind `[x]="undefined"` to an optional input. The emitter annotates every prop
 * field, and an explicit annotation is copied into the `.d.ts` as written.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, readFileSync, copyFileSync, symlinkSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const LEAF = resolve(ROOT, 'packages/ui/pagination/packages/angular');

const SRC = `<rozie name="Nullable">
<props>{
  label: { type: String },
  note: { type: String, default: null },
  count: { type: Number, default: 0, model: true },
  picked: { type: String, model: true },
  cleared: { type: String, default: null, model: true },
  size: { type: Number, default: 1 },
  needed: { type: String, required: true },
}</props>
<emits>{ chose: { payload: 'string | null' } }</emits>
<script lang="ts">
const fire = () => $emit('chose', null)
</script>
<template><span @click="fire()">{{ $props.label }} {{ $props.note }} {{ $props.needed }}</span></template>
</rozie>`;

/** Compiles like a leaf (`strict: false`, partial Ivy) and returns the `.d.ts`. */
function leafDts(code: string): string {
  const ngc = join(LEAF, 'node_modules/.bin/ngc');
  if (!existsSync(ngc)) throw new Error(`ngc not found at ${ngc} — install/build the workspace first.`);
  const dir = mkdtempSync(join(tmpdir(), 'rozie-angular-dts-nullability-'));
  try {
    writeFileSync(join(dir, 'Nullable.ts'), code);
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          declaration: true,
          emitDeclarationOnly: false,
          outDir: 'out',
          target: 'ES2022',
          module: 'ES2022',
          moduleResolution: 'bundler',
          strict: false,
          experimentalDecorators: true,
          esModuleInterop: true,
          skipLibCheck: true,
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        },
        angularCompilerOptions: { compilationMode: 'partial', strictTemplates: false },
        files: ['Nullable.ts', 'engine-modules.d.ts'],
      }),
    );
    copyFileSync(join(HERE, 'engine-modules.d.ts'), join(dir, 'engine-modules.d.ts'));
    symlinkSync(join(LEAF, 'node_modules'), join(dir, 'node_modules'), 'dir');
    try {
      execFileSync(ngc, ['-p', 'tsconfig.json'], { cwd: dir, stdio: 'pipe' });
    } catch (err) {
      const out = ((err as { stdout?: Buffer }).stdout?.toString() ?? '') +
        ((err as { stderr?: Buffer }).stderr?.toString() ?? '');
      throw new Error(out.replace(/\x1b\[[0-9;]*m/g, ''));
    }
    return readFileSync(join(dir, 'out/Nullable.d.ts'), 'utf8');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('Angular .d.ts nullability under a strict:false leaf build', () => {
  it('keeps undefined and null in input, output, model and event types', () => {
    const r = compile(SRC, { target: 'angular', filename: 'Nullable.rozie', sourceMap: false });
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const dts = leafDts(r.code);
    // ngc copies the emitted annotation text, quotes included.
    const ng = "import('@angular/core')";
    // Optional, no default.
    expect(dts).toContain(`label: ${ng}.InputSignal<string | undefined>;`);
    // `default: null`.
    expect(dts).toContain(`note: ${ng}.InputSignal<string | null>;`);
    // Model inputs take `undefined` (unbound), whatever the default.
    expect(dts).toContain(`readonly __rozieModelIn_count: ${ng}.InputSignal<number | undefined>;`);
    expect(dts).toContain(`count: ${ng}.ModelSignal<number>;`);
    // A model with no default reads `undefined` until set.
    expect(dts).toContain(`picked: ${ng}.ModelSignal<string | undefined>;`);
    // A `default: null` model emits and reads `null`.
    expect(dts).toContain(`clearedChange: ${ng}.OutputEmitterRef<string | null>;`);
    expect(dts).toContain(`cleared: ${ng}.ModelSignal<string | null>;`);
    // An event payload that admits `null`.
    expect(dts).toContain(`chose: ${ng}.OutputEmitterRef<string | null>;`);
    // Non-nullable shapes stay exact.
    expect(dts).toContain(`size: ${ng}.InputSignal<number>;`);
    expect(dts).toContain(`needed: ${ng}.InputSignal<string>;`);
  }, 120000);
});
