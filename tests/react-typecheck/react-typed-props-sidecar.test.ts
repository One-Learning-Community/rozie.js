import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, symlinkSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parse, lowerToIR, createDefaultRegistry } from '@rozie/core';
import { emitReactTypes } from '@rozie/target-react';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');

const CONSUMER = `import { useState } from 'react';
import PropsTsType, { type PageState } from './PropsTsType';

export function App() {
  const [p, setP] = useState<PageState>({ pageIndex: 0, pageSize: 10 });
  return (
    <>
      <PropsTsType selectionMode="multiple" virtual="rows" page={p} onPageChange={setP}
        columns={[{ field: 'a' }]} getRowId={(r, i) => String(i)} formatter={(v) => v.toFixed()} />
      {/* @ts-expect-error — not in the selectionMode union */}
      <PropsTsType selectionMode="multi" />
      {/* @ts-expect-error — not in VirtualMode */}
      <PropsTsType virtual="diagonal" />
      {/* @ts-expect-error — ColumnConfig requires field */}
      <PropsTsType columns={[{ header: 'x' }]} />
      {/* @ts-expect-error — getRowId returns string | null */}
      <PropsTsType getRowId={() => 1} />
      {/* @ts-expect-error — page change handler takes PageState */}
      <PropsTsType onPageChange={(s: { page: number }) => {}} />
    </>
  );
}
`;

describe('REACT-TYPED-PROPS-SIDECAR - .d.ts consumer sees the authored tsType prop types', () => {
  it('Consumer typechecks clean against the sidecar; negatives stay errors', () => {
    const src = readFileSync(resolve(ROOT, 'examples/PropsTsType.rozie'), 'utf8');
    const { ast } = parse(src, { filename: 'PropsTsType.rozie' });
    if (!ast) throw new Error('parse() returned null');
    const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
    if (!ir) throw new Error('lowerToIR() returned null');
    const dts = emitReactTypes(ir);
    expect(dts).toMatch(/PropsTsTypeProps/);
    expect(dts).toContain("'single' | 'multiple'");

    const tmpDir = mkdtempSync(join(tmpdir(), 'rozie-react-typed-props-sidecar-'));
    try {
      writeFileSync(join(tmpDir, 'PropsTsType.d.ts'), dts, 'utf8');
      writeFileSync(join(tmpDir, 'Consumer.tsx'), CONSUMER, 'utf8');
      copyFileSync(join(HERE, 'tsconfig.json'), join(tmpDir, 'tsconfig.json'));
      symlinkSync(join(HERE, 'node_modules'), join(tmpDir, 'node_modules'), 'dir');
      try {
        execFileSync(resolve(HERE, 'node_modules/.bin/tsc'), ['--noEmit', '-p', 'tsconfig.json'], { cwd: tmpDir, stdio: 'pipe' });
      } catch (err) {
        const e = err as { stdout?: Buffer; stderr?: Buffer };
        throw new Error('tsc failed:\n' + (e.stdout?.toString() ?? '') + (e.stderr?.toString() ?? ''));
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
