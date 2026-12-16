// Quick 261216-51g — cross-package `.rozie` imports.
//
// `import WordPick from '@rozie-fixture/cross-pkg/WordPick.rozie'` where the
// package maps `./WordPick.rozie` -> `./src/WordPick.rozie` through `exports`
// and is linked into the app's node_modules by a pnpm-style symlink. Before
// this change every resolveId hook treated any `.rozie` id as importer-relative
// (`absolutize`), so the bundler's own package resolution never ran.
import { existsSync, lstatSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SPEC = '@rozie-fixture/cross-pkg/WordPick.rozie';

const WORDPICK_ROZIE = `<rozie name="WordPick">
<props>
{ word: { type: String, default: 'hello' } }
</props>
<template>
<span class="word-pick">{{ $props.word }}</span>
</template>
<style>
.word-pick { color: rebeccapurple; }
</style>
</rozie>
`;

// ── fixture ────────────────────────────────────────────────────────────────
let TMP: string; // realpath of the tmp root
let PKG_DIR: string; // <tmp>/packages/cross-pkg
let REAL: string; // <tmp>/packages/cross-pkg/src/WordPick.rozie
let APP: string; // <tmp>/app
let IMPORTER: string; // <tmp>/app/src/entry.ts
let prevCwd: string;

beforeAll(() => {
  const raw = resolve(__dirname, '..', '..', `.tmp-cross-pkg-${Date.now()}`);
  mkdirSync(raw, { recursive: true });
  TMP = realpathSync(raw);
  PKG_DIR = resolve(TMP, 'packages', 'cross-pkg');
  APP = resolve(TMP, 'app');
  REAL = resolve(PKG_DIR, 'src', 'WordPick.rozie');
  IMPORTER = resolve(APP, 'src', 'entry.ts');

  mkdirSync(resolve(PKG_DIR, 'src'), { recursive: true });
  writeFileSync(
    resolve(PKG_DIR, 'package.json'),
    JSON.stringify(
      {
        name: '@rozie-fixture/cross-pkg',
        version: '0.0.0',
        type: 'module',
        exports: {
          './WordPick.rozie': './src/WordPick.rozie',
          './package.json': './package.json',
        },
      },
      null,
      2,
    ),
  );
  writeFileSync(REAL, WORDPICK_ROZIE);

  mkdirSync(resolve(APP, 'src'), { recursive: true });
  mkdirSync(resolve(APP, 'node_modules', '@rozie-fixture'), { recursive: true });
  symlinkSync(
    '../../../packages/cross-pkg',
    resolve(APP, 'node_modules', '@rozie-fixture', 'cross-pkg'),
    'dir',
  );
  writeFileSync(IMPORTER, `import WordPick from '${SPEC}';\nexport default WordPick;\n`);

  // cwd isolation: the `buildStart` sidecar walk roots at process.cwd() for
  // non-Vite bundlers (see bundlers-smoke.test.ts). Without this the walk
  // litters the repo.
  prevCwd = process.cwd();
  process.chdir(TMP);
});

afterAll(() => {
  process.chdir(prevCwd);
  if (TMP) rmSync(TMP, { recursive: true, force: true });
});

const LIT_EXTERNAL = (id: string): boolean =>
  id === 'lit' ||
  id.startsWith('lit/') ||
  id.startsWith('@lit-labs/') ||
  id.startsWith('@rozie/runtime-lit');

const LIT_MARKER = /data-rozie-s-|rozieSpread|rozieListeners/;
const WORDPICK_MARKER = /rozie[-_]word[-_]pick|class WordPick/;

describe('fixture sanity (F1)', () => {
  it('F1: package src exists, the naive path does not, node_modules entry is a symlink', () => {
    expect(existsSync(REAL)).toBe(true);
    expect(existsSync(resolve(APP, 'node_modules', '@rozie-fixture', 'cross-pkg', 'WordPick.rozie'))).toBe(false);
    expect(lstatSync(resolve(APP, 'node_modules', '@rozie-fixture', 'cross-pkg')).isSymbolicLink()).toBe(true);
  });
});

describe('tracer — Rolldown, lit', () => {
  it('T1: builds a cross-package .rozie import end to end', async () => {
    const rolldown = await import('rolldown');
    const rozieRolldown = (await import('../rolldown.js')).default;

    const bundle = await rolldown.rolldown({
      input: IMPORTER,
      plugins: [rozieRolldown({ target: 'lit' }) as never],
      external: LIT_EXTERNAL,
      onwarn: () => {
        /* silence */
      },
    });
    try {
      const { output } = await bundle.generate({ format: 'esm' });
      const chunk = output[0];
      expect(chunk.type).toBe('chunk');
      const code = chunk.type === 'chunk' ? chunk.code : '';
      expect(code).toMatch(LIT_MARKER);
      expect(code).toMatch(WORDPICK_MARKER);
      const ids = chunk.type === 'chunk' ? chunk.moduleIds : [];
      expect(ids).toContain(`${REAL}.ts`);
    } finally {
      if (typeof (bundle as { close?: () => Promise<void> }).close === 'function') {
        await (bundle as { close: () => Promise<void> }).close();
      }
    }
  });

  it('T2: the build writes no sidecar or .rozie.ts into the foreign package', () => {
    expect(existsSync(resolve(PKG_DIR, 'src', 'WordPick.rozie.ts'))).toBe(false);
    expect(existsSync(resolve(PKG_DIR, 'src', 'WordPick.d.rozie.ts'))).toBe(false);
  });
});
