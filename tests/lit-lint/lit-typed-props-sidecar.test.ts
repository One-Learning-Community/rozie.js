import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, symlinkSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parse, lowerToIR, createDefaultRegistry } from '@rozie/core';
import { emitLitTypes } from '@rozie/target-lit';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');

const CONSUMER = `import type { PropsTsTypeProps, PageState } from './PropsTsType';
// The Lit sidecar declares props on the exported \`<Name>Props\` interface (the class body is
// event/expose surface only), so the authored tsType is asserted there.
const ok: PropsTsTypeProps = {
  selectionMode: 'single',
  virtual: 'rows',
  page: { pageIndex: 1, pageSize: 5 },
  columns: [{ field: 'a' }],
  getRowId: (r, i) => String(i),
  formatter: (v) => v.toFixed(),
};
const ok2: PropsTsTypeProps = { formatter: (v) => String(v), getRowId: null };
const pc: PropsTsTypeProps['onPageChange'] = (s: PageState) => void s.pageIndex.toFixed();
// @ts-expect-error - not in the selectionMode union
const b1: PropsTsTypeProps = { formatter: String, selectionMode: 'multi' };
// @ts-expect-error - not in VirtualMode
const b2: PropsTsTypeProps = { formatter: String, virtual: 'diagonal' };
// @ts-expect-error - ColumnConfig requires field
const b3: PropsTsTypeProps = { formatter: String, columns: [{ header: 'x' }] };
// @ts-expect-error - getRowId returns string | null
const b4: PropsTsTypeProps = { formatter: String, getRowId: () => 1 };
// @ts-expect-error - page change handler takes PageState
const b5: PropsTsTypeProps['onPageChange'] = (s: { page: number }) => {};
void ok; void ok2; void pc; void b1; void b2; void b3; void b4; void b5;
`;

describe('LIT-TYPED-PROPS-SIDECAR - .d.ts consumer sees the authored tsType prop types', () => {
  it('Consumer typechecks clean against the sidecar; negatives stay errors', () => {
    const src = readFileSync(resolve(ROOT, 'examples/PropsTsType.rozie'), 'utf8');
    const { ast } = parse(src, { filename: 'PropsTsType.rozie' });
    if (!ast) throw new Error('parse() returned null');
    const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
    if (!ir) throw new Error('lowerToIR() returned null');
    const dts = emitLitTypes(ir);
    expect(dts).toMatch(/PropsTsTypeProps/);
    expect(dts).toContain("'single' | 'multiple'");

    const tmpDir = mkdtempSync(join(tmpdir(), 'rozie-lit-typed-props-sidecar-'));
    try {
      writeFileSync(join(tmpDir, 'PropsTsType.d.ts'), dts, 'utf8');
      writeFileSync(join(tmpDir, 'Consumer.ts'), CONSUMER, 'utf8');
      writeFileSync(
        join(tmpDir, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: {
            target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', strict: true,
            exactOptionalPropertyTypes: true, noEmit: true, skipLibCheck: false,
            lib: ['ES2022', 'DOM', 'DOM.Iterable'],
          },
          include: ['*.ts'],
        }),
        'utf8',
      );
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
