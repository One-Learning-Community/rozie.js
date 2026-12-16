// Plan 06-04 Task 2 — option-validation paths (DIST-03 O1/O2/O3).
//
// O1/O2 fail at plugin instantiation (declare()'s factory throws ROZ820)
// — Babel re-throws within transformAsync as a rejected promise.
// O3 fails inside the visitor when state.filename is unset (no `filename`
// passed to transformAsync) and uses path.buildCodeFrameError → ROZ821.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { transformAsync } from '@babel/core';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { compile } from '../../../core/src/compile.js';
import rozieBabelPlugin from '../index.js';

const EXAMPLES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../examples');

describe('rozieBabelPlugin options — validation (DIST-03)', () => {
  let tmpDir: string;
  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'rozie-babel-options-'));
  });
  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('O1: missing target option throws ROZ820 at instantiation', async () => {
    const importer = join(tmpDir, 'consumer.ts');
    writeFileSync(importer, "import x from 'react';\n", 'utf8');

    await expect(
      transformAsync('import x from "y";', {
        filename: importer,
        plugins: [[rozieBabelPlugin, {}]],
        babelrc: false,
        configFile: false,
      }),
    ).rejects.toThrow(/ROZ820/);
  });

  it('O1b: missing target message references "target" + "required"', async () => {
    const importer = join(tmpDir, 'consumer.ts');
    writeFileSync(importer, "import x from 'react';\n", 'utf8');

    await expect(
      transformAsync('import x from "y";', {
        filename: importer,
        plugins: [[rozieBabelPlugin, {}]],
        babelrc: false,
        configFile: false,
      }),
    ).rejects.toThrow(/target.*required/);
  });

  it('O2: invalid target throws ROZ820 + lists valid targets', async () => {
    const importer = join(tmpDir, 'consumer.ts');
    writeFileSync(importer, "import x from 'react';\n", 'utf8');

    await expect(
      transformAsync('import x from "y";', {
        filename: importer,
        plugins: [[rozieBabelPlugin, { target: 'preact' }]],
        babelrc: false,
        configFile: false,
      }),
    ).rejects.toThrow(/ROZ820.*vue\|react\|svelte\|angular/);
  });

  it('O3: missing state.filename throws ROZ821 with code-frame', async () => {
    // No `filename` in transformAsync opts AND a .rozie import — visitor
    // hits the importerFile-undefined branch and calls buildCodeFrameError.
    await expect(
      transformAsync("import Foo from './Foo.rozie';\n", {
        plugins: [[rozieBabelPlugin, { target: 'vue' }]],
        babelrc: false,
        configFile: false,
      }),
    ).rejects.toThrow(/ROZ821/);
  });
});

describe('rozieBabelPlugin options — solid.styleTarget (quick 261216-51e, P4)', () => {
  let tmpDir: string;
  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'rozie-babel-solid-style-'));
  });
  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  const run = async (options: Record<string, unknown>) => {
    copyFileSync(resolve(EXAMPLES_DIR, 'Counter.rozie'), join(tmpDir, 'Counter.rozie'));
    const importer = join(tmpDir, 'consumer.ts');
    writeFileSync(importer, "import Counter from './Counter.rozie';\n", 'utf8');
    return transformAsync(readFileSync(importer, 'utf8'), {
      filename: importer,
      plugins: [[rozieBabelPlugin, options]],
      babelrc: false,
      configFile: false,
    });
  };

  it('rejects a bad styleTarget with ROZ406 at instantiation', async () => {
    await expect(run({ target: 'solid', solid: { styleTarget: 'bogus' } })).rejects.toThrow(/ROZ406/);
  });

  it('rejects a non-object solid option with ROZ406', async () => {
    await expect(run({ target: 'solid', solid: 'root' })).rejects.toThrow(/ROZ406/);
  });

  it('root writes a sibling equal to compile() root output', async () => {
    await run({ target: 'solid', solid: { styleTarget: 'root' } });
    const sibling = readFileSync(join(tmpDir, 'Counter.tsx'), 'utf8');
    const expected = compile(readFileSync(join(tmpDir, 'Counter.rozie'), 'utf8'), {
      target: 'solid',
      filename: join(tmpDir, 'Counter.rozie'),
      solid: { styleTarget: 'root' },
    } as never).code;
    expect(sibling).toContain('__rozieStyleSink(');
    expect(sibling).toBe(expected);
  });

  it('omitting the option writes a head-mode sibling', async () => {
    await run({ target: 'solid' });
    expect(readFileSync(join(tmpDir, 'Counter.tsx'), 'utf8')).toContain('__rozieInjectStyle(');
  });
});
