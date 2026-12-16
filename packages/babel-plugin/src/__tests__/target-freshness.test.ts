// Quick 261216-b5l Task 3 (D-05) — skip-recompile is aware of target and emit options.
//
// React and Solid both emit `.tsx`; Lit and Angular both emit `.ts`. A shared source
// folder used to keep whichever target wrote first. A hidden marker beside each sibling
// (`.<sibling>.rozie-babel.json`) records target + normalized options.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { transformAsync } from '@babel/core';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import rozieBabelPlugin from '../index.js';
import { compile } from '../../../core/src/compile.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const EXAMPLES_DIR = resolve(HERE, '../../../../examples');

type Target = 'vue' | 'react' | 'svelte' | 'angular' | 'solid' | 'lit';
type PluginOpts = { angular?: { cva?: boolean }; solid?: { styleTarget?: 'head' | 'root' } };

describe('rozieBabelPlugin freshness — target and option aware (D-05)', () => {
  let T: string;
  let SRC: string;
  let ROZIE: string;
  let counterSource: string;
  beforeEach(() => {
    T = realpathSync(mkdtempSync(join(tmpdir(), 'rozie-babel-xpkg-fresh-')));
    SRC = join(T, 'src');
    ROZIE = join(SRC, 'Counter.rozie');
    mkdirSync(SRC, { recursive: true });
    copyFileSync(join(EXAMPLES_DIR, 'Counter.rozie'), ROZIE);
    counterSource = readFileSync(ROZIE, 'utf8');
    // Rozie source is old; siblings written now are newer.
    const old = (Date.now() - 20_000) / 1000;
    utimesSync(ROZIE, old, old);
  });
  afterEach(() => {
    rmSync(T, { recursive: true, force: true });
  });

  async function build(target: Target, opts: PluginOpts = {}): Promise<void> {
    const importer = join(SRC, 'consumer.ts');
    const code = "import Counter from './Counter.rozie';\n";
    writeFileSync(importer, code, 'utf8');
    await transformAsync(code, {
      filename: importer,
      plugins: [[rozieBabelPlugin, { target, ...opts }]],
      babelrc: false,
      configFile: false,
    });
  }
  const outFile = (ext: string): string => join(SRC, `Counter${ext}`);
  const read = (p: string): string => readFileSync(p, 'utf8');
  const expected = (target: Target, extra: Record<string, unknown> = {}): string =>
    compile(counterSource, { target, filename: ROZIE, ...extra }).code;

  it('TF1: react -> solid -> react on one folder (both .tsx) each leave their own output', async () => {
    await build('react');
    expect(read(outFile('.tsx'))).toBe(expected('react'));
    await build('solid');
    expect(read(outFile('.tsx'))).toBe(expected('solid'));
    await build('react');
    expect(read(outFile('.tsx'))).toBe(expected('react'));
  });

  it('TF2: lit -> angular -> lit on one folder (both .ts) each leave their own output', async () => {
    await build('lit');
    expect(read(outFile('.ts'))).toBe(expected('lit'));
    await build('angular');
    expect(read(outFile('.ts'))).toBe(expected('angular'));
    await build('lit');
    expect(read(outFile('.ts'))).toBe(expected('lit'));
  });

  it('TF3: toggling angular.cva / solid.styleTarget rebuilds the file', async () => {
    await build('angular');
    expect(read(outFile('.ts'))).toBe(expected('angular'));
    await build('angular', { angular: { cva: false } });
    expect(read(outFile('.ts'))).toBe(expected('angular', { angular: { cva: false } }));
    expect(expected('angular', { angular: { cva: false } })).not.toBe(expected('angular'));

    await build('solid');
    expect(read(outFile('.tsx'))).toBe(expected('solid'));
    await build('solid', { solid: { styleTarget: 'root' } });
    expect(read(outFile('.tsx'))).toBe(expected('solid', { solid: { styleTarget: 'root' } }));
    expect(expected('solid', { solid: { styleTarget: 'root' } })).not.toBe(expected('solid'));
  });

  it('TF4: an explicit default option, or a same-target rerun, does not rebuild', async () => {
    const pinned = (Date.now() - 5_000) / 1000;
    const pin = (p: string): number => {
      utimesSync(p, pinned, pinned);
      return statSync(p).mtimeMs;
    };

    await build('angular');
    const angularMtime = pin(outFile('.ts'));
    await build('angular', { angular: { cva: true } });
    expect(statSync(outFile('.ts')).mtimeMs).toBe(angularMtime);
    await build('angular');
    expect(statSync(outFile('.ts')).mtimeMs).toBe(angularMtime);

    await build('solid');
    const solidMtime = pin(outFile('.tsx'));
    await build('solid', { solid: { styleTarget: 'head' } });
    expect(statSync(outFile('.tsx')).mtimeMs).toBe(solidMtime);
    await build('solid');
    expect(statSync(outFile('.tsx')).mtimeMs).toBe(solidMtime);
  });

  it('TF5: a marker-less newer sibling is replaced; the marker records target and options', async () => {
    writeFileSync(outFile('.tsx'), '// stale\n', 'utf8'); // mtime is now, newer than the .rozie
    await build('react');
    expect(read(outFile('.tsx'))).toBe(expected('react'));
    const marker = JSON.parse(read(join(SRC, '.Counter.tsx.rozie-babel.json')));
    expect(marker).toMatchObject({ version: 1, target: 'react', options: {} });

    await build('solid');
    expect(JSON.parse(read(join(SRC, '.Counter.tsx.rozie-babel.json')))).toMatchObject({
      version: 1,
      target: 'solid',
      options: { styleTarget: 'head' },
    });
  });
});
