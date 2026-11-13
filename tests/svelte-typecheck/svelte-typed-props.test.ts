/**
 * SVELTE-TYPED-PROPS — tsType on <props> (Task 4).
 *
 * Compiles examples/PropsTsType.rozie to a Svelte component, then svelte-checks
 * the component itself and a typed consumer (`bind:page`, narrowed union, typed
 * columns), plus separate expected-fail runs with matched messages.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, readFileSync, symlinkSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const SRC = readFileSync(resolve(ROOT, 'examples/PropsTsType.rozie'), 'utf8');

const CONSUMER = `<script lang="ts">
  import PropsTsType, { type PageState } from './PropsTsType.svelte';
  let p: PageState = $state({ pageIndex: 0, pageSize: 10 });
  void p;
</script>

<PropsTsType bind:page={p} selectionMode="multiple" columns={[{ field: 'a' }]} getRowId={(r) => String(r)} />
`;

const NEGATIVES: Array<{ name: string; markup: string; match: RegExp }> = [
  {
    name: 'selectionMode outside the authored union',
    markup: `<PropsTsType selectionMode="multi" />`,
    match: /Type '"multi"' is not assignable to type '"none" \| "single" \| "multiple"'/,
  },
  {
    name: 'getRowId returning a number',
    markup: `<PropsTsType getRowId={() => 1} />`,
    match: /Type 'number' is not assignable to type 'string'/,
  },
];

function svelteCheck(files: Record<string, string>): { threw: boolean; output: string } {
  const tmpDir = mkdtempSync(join(tmpdir(), 'rozie-svelte-typed-'));
  try {
    for (const [name, code] of Object.entries(files)) writeFileSync(join(tmpDir, name), code, 'utf8');
    copyFileSync(join(HERE, 'tsconfig.json'), join(tmpDir, 'tsconfig.json'));
    symlinkSync(join(HERE, 'node_modules'), join(tmpDir, 'node_modules'), 'dir');
    try {
      execFileSync(
        resolve(HERE, 'node_modules/.bin/svelte-check'),
        ['--tsconfig', './tsconfig.json', '--threshold', 'error', '--output', 'human'],
        { cwd: tmpDir, stdio: 'pipe' },
      );
      return { threw: false, output: '' };
    } catch (err) {
      return {
        threw: true,
        output:
          ((err as { stdout?: Buffer }).stdout?.toString() ?? '') +
          ((err as { stderr?: Buffer }).stderr?.toString() ?? ''),
      };
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

function compiled(): string {
  const result = compile(SRC, { target: 'svelte', filename: 'PropsTsType.rozie', sourceMap: false });
  expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return result.code;
}

describe('SVELTE-TYPED-PROPS — authored prop types reach svelte-check consumers', () => {
  const svelte = compiled();

  it('the component itself svelte-checks clean', () => {
    const r = svelteCheck({ 'PropsTsType.svelte': svelte });
    expect(r.threw, r.output).toBe(false);
  });

  it('typed consumer (bind:page, narrowed union, typed columns, typed getRowId) is clean', () => {
    const r = svelteCheck({ 'PropsTsType.svelte': svelte, 'Consumer.svelte': CONSUMER });
    expect(r.threw, r.output).toBe(false);
  });

  for (const neg of NEGATIVES) {
    it(`negative fails for the right reason: ${neg.name}`, () => {
      const consumer = `<script lang="ts">\n  import PropsTsType from './PropsTsType.svelte';\n  void PropsTsType;\n</script>\n\n${neg.markup}\n`;
      const r = svelteCheck({ 'PropsTsType.svelte': svelte, 'Consumer.svelte': consumer });
      expect(r.threw).toBe(true);
      expect(r.output).toMatch(neg.match);
      expect(r.output).not.toMatch(/TS2304|TS2614|Cannot find name|has no exported member/);
    });
  }
});
