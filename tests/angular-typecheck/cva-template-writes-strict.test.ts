/**
 * ANGULAR-CVA-TEMPLATE-WRITES (quick 261207-aqa review follow-up) — a model-prop write inside a
 * TEMPLATE handler of a single-model (auto-CVA) component compiles under `ngc` with
 * `strictTemplates`, for every write shape.
 *
 * Two defects this guards (both confirmed against a real ngtsc strictTemplates compile):
 *   - the form notification was emitted as a comma expression `(value.set(x), __rozieCvaOnChange(..))`.
 *     Angular's template parser has no comma operator at all (not even parenthesised), so a write
 *     nested in `cond && (...)` or a ternary arm made the whole component fail to compile;
 *   - the template called `__rozieCvaOnChange`, declared `private`, which a template type-check
 *     block cannot reach (TS2341 under strictTemplates).
 * The write is now ONE call to a protected class helper.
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

/** `ngc` with strictTemplates over one emitted component; returns the raw output ('' when clean). */
function ngcStrictTemplates(file: string, code: string): string {
  const ngc = join(LEAF, 'node_modules/.bin/ngc');
  if (!existsSync(ngc)) {
    throw new Error(`ngc not found at ${ngc} — install/build the workspace first.`);
  }
  const dir = mkdtempSync(join(tmpdir(), 'rozie-angular-strict-templates-'));
  try {
    writeFileSync(join(dir, file), code);
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          noEmit: true,
          target: 'ES2022',
          module: 'ES2022',
          moduleResolution: 'bundler',
          strict: true,
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
          useDefineForClassFields: false,
          esModuleInterop: true,
          skipLibCheck: true,
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        },
        angularCompilerOptions: {
          strictTemplates: true,
          strictInputAccessModifiers: true,
          strictNullInputTypes: true,
        },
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


const wrap = (name: string, template: string, extraProps = ''): string => `<rozie name="${name}">
<props>{ value: { type: Number, default: 0, model: true }, ok: { type: Boolean, default: true }${extraProps} }</props>
<template>
${template}
</template>
</rozie>`;

const CASES: { name: string; src: string }[] = [
  { name: 'CvaTopLevel', src: wrap('CvaTopLevel', '<button @click="$model.value = 1">a</button>') },
  { name: 'CvaCompound', src: wrap('CvaCompound', '<button @click="$model.value += 3">a</button>') },
  { name: 'CvaNestedAnd', src: wrap('CvaNestedAnd', '<button @click="$props.ok && ($model.value = 0)">a</button>') },
  { name: 'CvaTernary', src: wrap('CvaTernary', '<button @click="$props.ok ? ($model.value = 1) : ($model.value = 2)">a</button>') },
  { name: 'CvaRModel', src: wrap('CvaRModel', '<input r-model="$model.value" />') },
];

describe('ANGULAR-CVA-TEMPLATE-WRITES — template model writes of an auto-CVA component compile under strictTemplates', () => {
  for (const c of CASES) {
    it(`${c.name}: ngc strictTemplates is clean`, () => {
      const r = compile(c.src, { target: 'angular', filename: `${c.name}.rozie`, sourceMap: false });
      expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      const out = ngcStrictTemplates(`${c.name}.ts`, r.code);
      expect(out, out).toBe('');
    });
  }
});
