/**
 * NARROW-DATA-DEFAULTS (Angular, quick 261207-aqa item 4, parity) — an empty-object
 * `<data>` default (`bag: {}`) emitted as `signal({})` types as `WritableSignal<{}>`,
 * so `this.bag()[k]` (string key) is TS7053 under noImplicitAny. React / Solid / Lit
 * already widen the literal (Class 2, Phase 65-02); Angular now emits
 * `signal<Record<string, any>>({})`. The old emitter comment claiming `{}` "already
 * types permissively enough" was wrong; this witness is its correction.
 *
 * Runs `ngc` (strict + noImplicitAny) over the emitted class, borrowing the Angular 19
 * resolution tree from the committed pagination-angular leaf.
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

const FIXTURE = `<rozie name="NarrowDefaults">
<data>
{
  // empty-array default infers never[]
  rows: [],
  // empty-object default infers {} (implicit-any index, TS7053)
  bag: {},
  // bare-null default infers null
  marker: null,
  // non-empty object literal: must stay untyped
  filled: { a: 1 },
}
</data>
<script lang="ts">
function rowIds() {
  return $data.rows.map((r: any) => r.id)
}
function lookup(k: string) {
  return $data.bag[k]
}
function setMark() {
  $data.marker = { x: 1, y: 2 }
}
</script>
<template>
  <div>
    <button type="button" @click="setMark()">mark</button>
    <span>{{ lookup("k") }}</span>
    <span>{{ rowIds().length }}</span>
    <span>{{ $data.filled.a }}</span>
  </div>
</template>
</rozie>
`;

function ngcCheck(code: string): string {
  const ngc = join(LEAF, 'node_modules/.bin/ngc');
  if (!existsSync(ngc)) throw new Error(`ngc not found at ${ngc} — install/build the workspace first.`);
  const dir = mkdtempSync(join(tmpdir(), 'rozie-angular-narrow-data-'));
  try {
    writeFileSync(join(dir, 'NarrowDefaults.ts'), code);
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
        files: ['NarrowDefaults.ts', 'engine-modules.d.ts'],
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

describe('ANGULAR-NARROW-DATA-DEFAULTS — empty-object <data> default is widened', () => {
  const r0 = compile(FIXTURE, { target: 'angular', filename: 'NarrowDefaults.rozie', sourceMap: false });

  it('compiles without errors and widens only the empty literals', () => {
    expect(r0.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(r0.code).toContain('signal<Record<string, any>>({})');
    expect(r0.code).toContain('signal<any[]>([])');
    expect(r0.code).toContain('signal<any>(null)');
    expect(r0.code).toMatch(/filled = signal\(\{\s*a: 1\s*\}\)/);
  });

  it('typechecks under strict ngc with noImplicitAny (no TS7053)', () => {
    const out = ngcCheck(r0.code);
    expect(out, out).not.toMatch(/TS7053/);
    expect(out, out).toBe('');
  });
});
