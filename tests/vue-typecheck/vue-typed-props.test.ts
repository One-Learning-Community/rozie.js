/**
 * VUE-TYPED-PROPS — tsType on <props> (Task 4).
 *
 * Compiles examples/PropsTsType.rozie to a Vue SFC, then vue-tsc-checks the
 * component itself and a strict consumer that binds the authored types
 * (`v-model:page`, a narrowed string union, typed columns), plus separate
 * expected-fail runs with matched messages (no vacuous passes).
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, symlinkSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');

const CONSUMER = `<script setup lang="ts">
import { ref } from 'vue';
import PropsTsType, { type PageState } from './PropsTsType.vue';
const p = ref<PageState>({ pageIndex: 0, pageSize: 10 });
void PropsTsType;
</script>
<template>
  <PropsTsType v-model:page="p" selection-mode="multiple" :columns="[{ field: 'a' }]" virtual />
</template>
`;

const NEGATIVES: Array<{ name: string; template: string; script?: string; match: RegExp }> = [
  {
    name: 'selection-mode outside the authored union',
    template: `<PropsTsType selection-mode="multi" />`,
    match: /TS2322: Type '"multi"' is not assignable to type '"none" \| "single" \| "multiple"/,
  },
  {
    name: 'columns entry missing the required field',
    template: `<PropsTsType :columns="[{ header: 'x' }]" />`,
    match: /TS2(322|353|741): .*(header|field)/s,
  },
  {
    name: 'update:page handler with the wrong payload type',
    template: `<PropsTsType @update:page="onBad" />`,
    script: `const onBad = (s: { page: number }) => s.page;`,
    match: /TS2322: Type '\(s: \{ page: number; \}\) => number' is not assignable to type/,
  },
];

function run(files: Record<string, string>): { ok: boolean; out: string } {
  const tmpDir = mkdtempSync(join(tmpdir(), 'rozie-vue-typed-'));
  try {
    copyFileSync(join(HERE, 'tsconfig.consumer.strict.json'), join(tmpDir, 'tsconfig.json'));
    symlinkSync(join(HERE, 'node_modules'), join(tmpDir, 'node_modules'), 'dir');
    for (const [name, body] of Object.entries(files)) writeFileSync(join(tmpDir, name), body, 'utf8');
    try {
      execFileSync(resolve(HERE, 'node_modules/.bin/vue-tsc'), ['--noEmit', '-p', 'tsconfig.json'], {
        cwd: tmpDir,
        stdio: 'pipe',
      });
      return { ok: true, out: '' };
    } catch (err) {
      const e = err as { stdout?: Buffer; stderr?: Buffer };
      return { ok: false, out: (e.stdout?.toString() ?? '') + (e.stderr?.toString() ?? '') };
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

function compileFixture(): string {
  const source = readFileSync(resolve(ROOT, 'examples/PropsTsType.rozie'), 'utf8');
  const result = compile(source, { target: 'vue', filename: 'PropsTsType.rozie', sourceMap: false });
  expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return result.code;
}

describe('VUE-TYPED-PROPS — authored prop types reach vue-tsc consumers', () => {
  const vue = compileFixture();

  it('the component itself vue-tsc-checks clean', () => {
    const r = run({ 'PropsTsType.vue': vue });
    expect(r.out).toBe('');
    expect(r.ok).toBe(true);
  });

  it('strict consumer (v-model:page, narrowed union, typed columns, bare Boolean-union attr) is clean', () => {
    const r = run({ 'PropsTsType.vue': vue, 'Consumer.vue': CONSUMER });
    expect(r.out).toBe('');
    expect(r.ok).toBe(true);
  });

  for (const neg of NEGATIVES) {
    it(`negative fails for the right reason: ${neg.name}`, () => {
      const consumer = `<script setup lang="ts">\nimport PropsTsType from './PropsTsType.vue';\nvoid PropsTsType;\n${neg.script ?? ''}\n</script>\n<template>\n  ${neg.template}\n</template>\n`;
      const r = run({ 'PropsTsType.vue': vue, 'Consumer.vue': consumer });
      expect(r.ok).toBe(false);
      expect(r.out).toMatch(neg.match);
      expect(r.out).not.toMatch(/TS2304|TS2614/);
    });
  }
});
