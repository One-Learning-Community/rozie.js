/**
 * NARROW-DATA-DEFAULTS (Svelte, quick 261207-aqa item 4) — an empty-object `<data>`
 * default (`bag: {}`) emitted as `let bag = $state({})` infers `{}`, so `bag[k]`
 * (string key) is TS7053 under noImplicitAny. React / Solid / Lit already widen the
 * literal (Class 2, Phase 65-02); Svelte now annotates the `let`
 * (`: Record<string, any>`), the existing Svelte convention for `: any[]` / `: any`.
 *
 * The shared tsconfig.json relaxes noImplicitAny, which hides this class, so this
 * witness writes its own temp tsconfig with noImplicitAny:true.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));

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

const CONSUMER = `<script lang="ts">
  import NarrowDefaults from './NarrowDefaults.svelte';
</script>

<NarrowDefaults />
`;

function svelteCheck(code: string): string {
  const tmpDir = mkdtempSync(join(tmpdir(), 'rozie-svelte-narrow-data-'));
  try {
    writeFileSync(
      join(tmpDir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'bundler',
          strict: true,
          noImplicitAny: true,
          strictNullChecks: false,
          exactOptionalPropertyTypes: false,
          noEmit: true,
          skipLibCheck: true,
          verbatimModuleSyntax: true,
          isolatedModules: true,
          esModuleInterop: true,
          allowSyntheticDefaultImports: true,
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
          types: ['svelte'],
        },
        include: ['**/*.svelte', '**/*.ts'],
      }),
    );
    symlinkSync(join(HERE, 'node_modules'), join(tmpDir, 'node_modules'), 'dir');
    writeFileSync(join(tmpDir, 'NarrowDefaults.svelte'), code);
    writeFileSync(join(tmpDir, 'Consumer.svelte'), CONSUMER);
    try {
      execFileSync(resolve(HERE, 'node_modules/.bin/svelte-check'), ['--tsconfig', './tsconfig.json', '--threshold', 'error', '--output', 'human'], { cwd: tmpDir, stdio: 'pipe' });
      return '';
    } catch (err) {
      const e = err as { stdout?: Buffer; stderr?: Buffer };
      return (e.stdout?.toString() ?? '') + (e.stderr?.toString() ?? '');
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

describe('SVELTE-NARROW-DATA-DEFAULTS — empty-object <data> default is widened', () => {
  const r0 = compile(FIXTURE, { target: 'svelte', filename: 'NarrowDefaults.rozie', sourceMap: false });

  it('compiles without errors and widens only the empty literals', () => {
    expect(r0.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(r0.code).toContain('let bag: Record<string, any> = $state({})');
    expect(r0.code).toContain('let rows: any[] = $state([])');
    expect(r0.code).toContain('let marker: any = $state(null)');
    expect(r0.code).toMatch(/let filled = \$state\(\{\s*a: 1\s*\}\)/);
  });

  it('is svelte-check clean under noImplicitAny (no TS7053)', () => {
    const out = svelteCheck(r0.code);
    expect(out, out).not.toMatch(/7053/);
    expect(out, out).toBe('');
  });
});
