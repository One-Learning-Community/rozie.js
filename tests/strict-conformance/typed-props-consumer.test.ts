/**
 * TYPED-PROPS-CONSUMER — a strict consumer of examples/PropsTsType.rozie sees
 * the authored prop types (literal unions, model state, function types) on
 * React and Solid. `@ts-expect-error` lines are the negatives (TS2578 if one
 * stops erroring).
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { compile } from '@rozie/core';
import { typecheckCompiled, totalErrors } from './strict-conformance.harness.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FIXTURE = readFileSync(resolve(ROOT, 'examples/PropsTsType.rozie'), 'utf8');

const REACT_CONSUMER = `import { useState } from 'react';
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

const SOLID_CONSUMER = `import { createSignal } from 'solid-js';
import PropsTsType, { type PageState } from './PropsTsType';

const [p, setP] = createSignal<PageState>({ pageIndex: 0, pageSize: 10 });
export const ok = (
  <PropsTsType selectionMode="multiple" virtual="rows" page={p()} onPageChange={setP}
    columns={[{ field: 'a' }]} getRowId={(r, i) => String(i)} formatter={(v) => v.toFixed()} />
);
// @ts-expect-error — not in the selectionMode union
export const b1 = <PropsTsType selectionMode="multi" />;
// @ts-expect-error — not in VirtualMode
export const b2 = <PropsTsType virtual="diagonal" />;
// @ts-expect-error — ColumnConfig requires field
export const b3 = <PropsTsType columns={[{ header: 'x' }]} />;
// @ts-expect-error — getRowId returns string | null
export const b4 = <PropsTsType getRowId={() => 1} />;
// @ts-expect-error — page change handler takes PageState
export const b5 = <PropsTsType onPageChange={(s: { page: number }) => {}} />;
`;

describe('TYPED-PROPS-CONSUMER — strict consumer (tsType on <props>)', () => {
  for (const target of ['react', 'solid'] as const) {
    it(target, () => {
      const { code, diagnostics } = compile(FIXTURE, {
        target,
        filename: 'PropsTsType.rozie',
        sourceMap: false,
      });
      expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      const { raw, inventory } = typecheckCompiled({
        target,
        files: {
          'PropsTsType.tsx': code,
          'Consumer.tsx': target === 'react' ? REACT_CONSUMER : SOLID_CONSUMER,
        },
        nodeModulesFrom: `packages/ui/combobox/packages/${target}`,
      });
      expect(totalErrors(inventory), raw).toBe(0);
    });
  }
});
