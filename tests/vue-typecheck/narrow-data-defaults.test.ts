/**
 * NARROW-DATA-DEFAULTS (Vue, quick 261207-aqa item 4) — an empty-object `<data>`
 * default (`bag: {}`) emitted as `ref({})` types as `Ref<{}>`, so `bag.value[k]`
 * (string key) is TS7053 under noImplicitAny. React / Solid / Lit already widen the
 * literal (Class 2, Phase 65-02); Vue now emits `ref<Record<string, any>>({})`.
 * Fixture shared in shape with strict-conformance/class2-narrow-defaults.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, symlinkSync } from 'node:fs';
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

const CONSUMER = `<script setup lang="ts">
import NarrowDefaults from './NarrowDefaults.vue';
</script>
<template>
  <NarrowDefaults />
</template>
`;

function run(files: Record<string, string>): { ok: boolean; out: string } {
  const tmpDir = mkdtempSync(join(tmpdir(), 'rozie-vue-narrow-data-'));
  try {
    copyFileSync(join(HERE, 'tsconfig.consumer.strict.json'), join(tmpDir, 'tsconfig.json'));
    symlinkSync(join(HERE, 'node_modules'), join(tmpDir, 'node_modules'), 'dir');
    for (const [name, body] of Object.entries(files)) writeFileSync(join(tmpDir, name), body, 'utf8');
    try {
      execFileSync(resolve(HERE, 'node_modules/.bin/vue-tsc'), ['--noEmit', '-p', 'tsconfig.json'], { cwd: tmpDir, stdio: 'pipe' });
      return { ok: true, out: '' };
    } catch (err) {
      const e = err as { stdout?: Buffer; stderr?: Buffer };
      return { ok: false, out: (e.stdout?.toString() ?? '') + (e.stderr?.toString() ?? '') };
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

describe('VUE-NARROW-DATA-DEFAULTS — empty-object <data> default is widened', () => {
  const r0 = compile(FIXTURE, { target: 'vue', filename: 'NarrowDefaults.rozie', sourceMap: false });

  it('compiles without errors and widens only the empty literals', () => {
    expect(r0.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(r0.code).toContain('ref<Record<string, any>>({})');
    expect(r0.code).toContain('ref<any[]>([])');
    expect(r0.code).toContain('ref<any>(null)');
    // Non-empty object literal stays untyped.
    expect(r0.code).toMatch(/const filled = ref\(\{\s*a: 1\s*\}\)/);
  });

  it('typechecks under strict vue-tsc with noImplicitAny (no TS7053)', () => {
    const r = run({ 'NarrowDefaults.vue': r0.code, 'Consumer.vue': CONSUMER });
    expect(r.out, r.out).not.toMatch(/TS7053/);
    expect(r.out, r.out).toBe('');
    expect(r.ok).toBe(true);
  });
});
