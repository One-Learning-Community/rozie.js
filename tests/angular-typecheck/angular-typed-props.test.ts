/**
 * ANGULAR-TYPED-PROPS — tsType on <props> under `ngc --strictTemplates`.
 *
 * Compiles examples/PropsTsType.rozie to an Angular standalone component and
 * type-checks strict-templates host templates against it: the authored types
 * flow through `input<T>()` / `xChange = output<T>()` / `rozieModel<T>`, so a
 * narrowed string union, an object-array and a two-way `[(page)]` binding are
 * checked as authored. Each negative runs separately and must fail for the
 * RIGHT reason.
 *
 * The bare `<rozie-props-ts-type virtual>` negative is EXPECTED to fail
 * (documented behaviour, owner ruling): under strictTemplates a bare attribute
 * type-checks as `""`, which is not assignable to `true | VirtualMode`.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, symlinkSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const LEAF = resolve(ROOT, 'packages/ui/pagination/packages/angular');
const SRC = readFileSync(resolve(ROOT, 'examples/PropsTsType.rozie'), 'utf8');

function ngcStrictTemplates(files: Record<string, string>): string {
  const ngc = join(LEAF, 'node_modules/.bin/ngc');
  if (!existsSync(ngc)) throw new Error(`ngc not found at ${ngc} — install/build the workspace first.`);
  const dir = mkdtempSync(join(tmpdir(), 'rozie-angular-typed-props-'));
  try {
    for (const [name, code] of Object.entries(files)) writeFileSync(join(dir, name), code);
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          noEmit: true,
          target: 'ES2022',
          module: 'ES2022',
          moduleResolution: 'bundler',
          strict: true,
          noImplicitAny: false,
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
          useDefineForClassFields: false,
          esModuleInterop: true,
          skipLibCheck: true,
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        },
        angularCompilerOptions: { strictTemplates: true },
        include: ['*.ts'],
      }),
    );
    copyFileSync(join(HERE, 'engine-modules.d.ts'), join(dir, 'engine-modules.d.ts'));
    symlinkSync(join(LEAF, 'node_modules'), join(dir, 'node_modules'), 'dir');
    try {
      execFileSync(ngc, ['-p', 'tsconfig.json'], { cwd: dir, stdio: 'pipe' });
      return '';
    } catch (err) {
      return (
        ((err as { stdout?: Buffer }).stdout?.toString() ?? '') +
        ((err as { stderr?: Buffer }).stderr?.toString() ?? '')
      ).replace(/\x1b\[[0-9;]*m/g, '');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const host = (template: string, members = '') => `import { Component } from '@angular/core';
import { PropsTsType, type PageState, type ColumnConfig } from './PropsTsType';

@Component({
  selector: 'host-cmp',
  standalone: true,
  imports: [PropsTsType],
  template: \`${template}\`,
})
export class HostCmp {
  p: PageState = { pageIndex: 0, pageSize: 10 };
  cols: ColumnConfig[] = [{ field: 'a', header: 'A' }];
  ${members}
}
`;

const compiled = (() => {
  const r = compile(SRC, { target: 'angular', filename: 'PropsTsType.rozie', sourceMap: false });
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return r.code;
})();

const run = (template: string, members = '') =>
  ngcStrictTemplates({ 'PropsTsType.ts': compiled, 'Host.ts': host(template, members) });

describe('ANGULAR-TYPED-PROPS — strictTemplates host against PropsTsType', () => {
  it('prints the authored types on the component', () => {
    expect(compiled).toContain("selectionMode: import('@angular/core').InputSignal<('none' | 'single' | 'multiple')> = input<('none' | 'single' | 'multiple')>(");
    expect(compiled).toContain("pageChange: import('@angular/core').OutputEmitterRef<PageState> = output<PageState>();");
  });

  it('a typed host (two-way [(page)], narrowed union, ColumnConfig[]) is clean', () => {
    const out = run(
      `<rozie-props-ts-type [(page)]="p" selectionMode="multiple" [columns]="cols" [virtual]="true" [getRowId]="null" />`,
    );
    expect(out, out).toBe('');
  });

  const NEGATIVES: Array<{ name: string; template: string; match: RegExp }> = [
    {
      name: 'selectionMode outside the authored union',
      template: `<rozie-props-ts-type selectionMode="multi" />`,
      match: /Type '"multi"' is not assignable to type '"none" \| "single" \| "multiple"/,
    },
    {
      name: 'columns entry missing the required ColumnConfig.field',
      template: `<rozie-props-ts-type [columns]="[{ header: 'x' }]" />`,
      match: /'field' is missing|not assignable to type 'ColumnConfig/,
    },
    {
      name: 'bare `virtual` attribute is "" and not assignable to true | VirtualMode (EXPECTED, documented)',
      template: `<rozie-props-ts-type virtual />`,
      match: /Type '""' is not assignable to type/,
    },
  ];

  for (const neg of NEGATIVES) {
    it(`negative fails for the right reason: ${neg.name}`, () => {
      const out = run(neg.template);
      expect(out).not.toBe('');
      expect(out).toMatch(neg.match);
      expect(out).not.toMatch(/Cannot find name|has no exported member/);
    });
  }
});
