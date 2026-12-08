/**
 * ANGULAR-ASYNC-ZONE-WRAP (quick 261207-aqa review follow-up) — a script `$emit` or model write
 * whose arguments contain `await` keeps compiling after the zone re-entry wrap.
 *
 * `this.__rozieNgZone.run(() => this.x.emit(await f()))` put the `await` inside a NON-async arrow
 * (TS1308), so `$emit('x', await f())` and `$model.value = await f()` stopped compiling. The
 * arguments are now evaluated OUTSIDE `run`, which only wraps the emit / set call.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, symlinkSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const LEAF = resolve(ROOT, 'packages/ui/pagination/packages/angular');

const SRC = `<rozie name="AsyncWrites">
<props>{ value: { type: Number, default: 0, model: true } }</props>
<data>{ n: 0 }</data>
<script lang="ts">
const f = async (): Promise<number> => 1
const g = (): number => 2
const emitAwaited = async (): Promise<void> => { $emit('x', await f()) }
const emitMixed = async (): Promise<void> => { $emit('y', g() + (await f())) }
const setAwaited = async (): Promise<void> => { $model.value = await f() }
const addAwaited = async (): Promise<void> => { $model.value += await f() }
const viaIf = async (ok: boolean): Promise<void> => { if (ok) $model.value = await f() }
</script>
<template><div>{{ $data.n }}</div></template>
</rozie>`;

function ngcCheck(code: string): string {
  const ngc = join(LEAF, 'node_modules/.bin/ngc');
  if (!existsSync(ngc)) throw new Error(`ngc not found at ${ngc} — install/build the workspace first.`);
  const dir = mkdtempSync(join(tmpdir(), 'rozie-angular-async-zone-'));
  try {
    writeFileSync(join(dir, 'AsyncWrites.ts'), code);
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          noEmit: true,
          target: 'ES2022',
          module: 'ES2022',
          moduleResolution: 'bundler',
          strict: true,
          noImplicitAny: true,
          experimentalDecorators: true,
          useDefineForClassFields: false,
          esModuleInterop: true,
          skipLibCheck: true,
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        },
        angularCompilerOptions: { strictTemplates: false },
        files: ['AsyncWrites.ts', 'engine-modules.d.ts'],
      }),
    );
    copyFileSync(join(HERE, 'engine-modules.d.ts'), join(dir, 'engine-modules.d.ts'));
    symlinkSync(join(LEAF, 'node_modules'), join(dir, 'node_modules'), 'dir');
    try {
      execFileSync(ngc, ['-p', 'tsconfig.json'], { cwd: dir, stdio: 'pipe' });
      return '';
    } catch (err) {
      const e = err as { stdout?: Buffer; stderr?: Buffer };
      return ((e.stdout?.toString() ?? '') + (e.stderr?.toString() ?? '')).replace(/\x1b\[[0-9;]*m/g, '');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('ANGULAR-ASYNC-ZONE-WRAP — awaited $emit / model-write arguments survive the zone wrap', () => {
  const r = compile(SRC, { target: 'angular', filename: 'AsyncWrites.rozie', sourceMap: false });

  it('compiles without errors', () => {
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('evaluates the awaited argument outside `run`, keeping only the emit / set call inside it', () => {
    expect(r.code).toContain(
      '((__zoneArg0: any) => this.__rozieNgZone.run(() => this.x.emit(__zoneArg0)))(await this.f())',
    );
    expect(r.code).toMatch(
      /\(\(__zoneArg0: any\) => this\.__rozieNgZone\.run\(\(\) => \(this\.value\.set\(__zoneArg0\), this\.__rozieCvaOnChange\(this\.value\(\)\)\)\)\)\(await this\.f\(\)\)/,
    );
  });

  it('ngc (strict, noImplicitAny) is clean', () => {
    const out = ngcCheck(r.code);
    expect(out, out).toBe('');
  });
});
