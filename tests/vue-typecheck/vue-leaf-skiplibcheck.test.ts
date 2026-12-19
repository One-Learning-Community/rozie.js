/**
 * VUE-LEAF-SKIPLIBCHECK — a consumer type-checking with `skipLibCheck: false`
 * (quick task 261217-4fe, bug #3).
 *
 * Every @rozie-ui Vue leaf's `dist/index.d.ts` used to re-export `./X.vue`
 * while dist only held `X.vue.d.ts`. Under `moduleResolution` Node16/NodeNext
 * vue-tsc 3 does not map a `.vue` specifier in a declaration file onto
 * `X.vue.d.ts`, so TS2307 fired INSIDE node_modules for any consumer that did
 * not set `skipLibCheck` (the adopter report that started this task).
 *
 * Two things this test pins that the others in this package do not:
 *   - the checker is the leaf's own vue-tsc 3 (the leaves declare `vue-tsc ^3`,
 *     which is what an adopter runs). This package's own vue-tsc is ^2, which
 *     resolves `.vue` declaration specifiers differently and does NOT reproduce.
 *   - the consumer tsconfig is NodeNext, the setting that exposes the pattern
 *     (Bundler resolves it; it stays in the matrix as a guard).
 *
 * The fixture imports the leaves by bare package name, exactly as a consumer
 * does, so it checks the PUBLISHED declaration shape (dist), not the SFC
 * source. It needs the leaves built; turbo builds them first because they are
 * devDependencies of this package.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
// The leaf's own toolchain: vue-tsc ^3 on TypeScript 5.9.
const leafRequire = createRequire(join(ROOT, 'packages/ui/sortable-list/packages/vue/package.json'));
const VUE_TSC = leafRequire.resolve('vue-tsc/bin/vue-tsc.js');

const CONSUMER = `<script setup lang="ts">
import { ref } from 'vue';
import { SortableList } from '@rozie-ui/sortable-list-vue';
import { DataTable, Column } from '@rozie-ui/data-table-vue';
const items = ref<Array<{ label: string }>>([{ label: 'a' }]);
const rows = ref<Array<{ id: number; name: string }>>([{ id: 1, name: 'x' }]);
</script>
<template>
  <SortableList v-model:items="items" listLabel="Fixture list" />
  <DataTable :data="rows">
    <Column id="name" header="Name" />
  </DataTable>
</template>
`;

const NEGATIVE = CONSUMER.replace('listLabel="Fixture list"', ':listLabel="42"');

type Resolution = 'NodeNext' | 'Node16' | 'Bundler';

/** Every tsc error line (stdout + stderr) from vue-tsc 3 with skipLibCheck false. */
function typecheck(consumer: string, resolution: Resolution): string[] {
  const tmpDir = mkdtempSync(join(tmpdir(), 'rozie-vue-leaf-skiplibcheck-'));
  try {
    const compilerOptions = {
      target: 'ES2022',
      module: resolution === 'Bundler' ? 'ESNext' : resolution,
      moduleResolution: resolution,
      strict: true,
      noImplicitAny: true,
      skipLibCheck: false,
      lib: ['ES2022', 'DOM'],
      types: ['vue'],
    };
    writeFileSync(
      join(tmpDir, 'tsconfig.json'),
      JSON.stringify({ compilerOptions, include: ['**/*.vue', '**/*.ts'] }),
      'utf8',
    );
    symlinkSync(join(HERE, 'node_modules'), join(tmpDir, 'node_modules'), 'dir');
    writeFileSync(join(tmpDir, 'Consumer.vue'), consumer, 'utf8');
    let out = '';
    try {
      execFileSync(process.execPath, [VUE_TSC, '--noEmit', '-p', 'tsconfig.json'], {
        cwd: tmpDir,
        stdio: 'pipe',
        maxBuffer: 64 * 1024 * 1024,
      });
    } catch (err) {
      const e = err as { stdout?: Buffer; stderr?: Buffer };
      out = (e.stdout?.toString() ?? '') + (e.stderr?.toString() ?? '');
    }
    return out.split('\n').filter((l) => /error TS\d+/.test(l));
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

/** A diagnostic reported inside either leaf's dist (workspace symlinks resolve to packages/ui). */
const inLeafDist = (line: string): boolean =>
  /(sortable-list|data-table)\/packages\/vue\/dist\//.test(line) ||
  /@rozie-ui\/(sortable-list|data-table)-vue\/dist\//.test(line);

describe('VUE-LEAF-SKIPLIBCHECK — vue-tsc 3 with skipLibCheck false (bug #3)', () => {
  it('the checker under test is vue-tsc 3 (the leaves\' own, not this package\'s ^2)', () => {
    expect(VUE_TSC).toMatch(/vue-tsc@3\./);
  });

  for (const resolution of ['NodeNext', 'Node16', 'Bundler'] as const) {
    it(`${resolution}: no error inside the sortable-list-vue or data-table-vue declaration files`, () => {
      const errors = typecheck(CONSUMER, resolution);
      const inDist = errors.filter(inLeafDist);
      expect(inDist, `errors inside leaf dist (${resolution}):\n${inDist.join('\n')}`).toEqual([]);
      expect(errors.filter((l) => /Consumer\.vue\(/.test(l))).toEqual([]);
    }, 240000);
  }

  it('SortableList is still typed: a number for listLabel errors in Consumer.vue (NodeNext)', () => {
    const errors = typecheck(NEGATIVE, 'NodeNext');
    expect(errors.filter((l) => /Consumer\.vue\(/.test(l)).join('\n')).toMatch(/listLabel|not assignable/);
  }, 240000);
});
