// Shared tmp fixture for the cross-package babel-plugin tests (quick 261216-b5l).
//
// Layout (T = realpath of the tmp root; on macOS `/var` is a symlink and the
// resolver returns real paths):
//   T/packages/cross-pkg          workspace package, exports `./WordPick.rozie` -> ./src/WordPick.rozie
//   T/packages/cond-pkg           workspace package, exports a `rozie` condition
//   T/app                         the consumer app (its own package.json, empty src/)
//   T/app/node_modules/@rozie-fixture/cross-pkg  -> symlink to packages/cross-pkg (pnpm workspace link)
//   T/app/node_modules/@rozie-fixture/cond-pkg   -> symlink to packages/cond-pkg
//   T/app/node_modules/@rozie-fixture/store-pkg  -> symlink into a `.pnpm` store dir (real dir)
//   T/app/node_modules/@rozie-fixture/installed-pkg  npm-style installed copy (real dir)
//   T/app/node_modules/@rozie-fixture/compiled-pkg   exports map to a precompiled `.js`
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const WORDPICK_ROZIE = `<rozie name="WordPick">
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

export interface CrossPkgFixture {
  T: string;
  /** `<T>/packages/cross-pkg/src/WordPick.rozie` */
  REAL: string;
  /** `<T>/app/src/consumer.ts` */
  IMPORTER: string;
  SPEC: string;
  CROSS_PKG_DIR: string;
  COND_PKG_DIR: string;
  APP_SRC: string;
  STORE_PKG_DIR: string;
  STORE_SRC: string;
  STORE_LINK: string;
  INSTALLED_PKG_DIR: string;
  INSTALLED_SRC: string;
  COMPILED_PKG_DIR: string;
}

function writeJson(path: string, value: unknown): void {
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

function makeRozieExportPackage(dir: string, name: string, exportsMap: unknown): void {
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeJson(join(dir, 'package.json'), { name, version: '1.0.0', type: 'module', exports: exportsMap });
  writeFileSync(join(dir, 'src', 'WordPick.rozie'), WORDPICK_ROZIE, 'utf8');
}

const PLAIN_EXPORTS = {
  './WordPick.rozie': './src/WordPick.rozie',
  './package.json': './package.json',
};

export function makeCrossPkgFixture(): CrossPkgFixture {
  const T = realpathSync(mkdtempSync(join(tmpdir(), 'rozie-babel-xpkg-')));
  const CROSS_PKG_DIR = join(T, 'packages', 'cross-pkg');
  const COND_PKG_DIR = join(T, 'packages', 'cond-pkg');
  makeRozieExportPackage(CROSS_PKG_DIR, '@rozie-fixture/cross-pkg', PLAIN_EXPORTS);
  makeRozieExportPackage(COND_PKG_DIR, '@rozie-fixture/cond-pkg', {
    './WordPick.rozie': { rozie: './src/WordPick.rozie' },
  });

  const APP = join(T, 'app');
  const APP_SRC = join(APP, 'src');
  mkdirSync(APP_SRC, { recursive: true });
  writeJson(join(APP, 'package.json'), { name: 'app', private: true });

  const SCOPE = join(APP, 'node_modules', '@rozie-fixture');
  mkdirSync(SCOPE, { recursive: true });
  symlinkSync('../../../packages/cross-pkg', join(SCOPE, 'cross-pkg'), 'dir');
  symlinkSync('../../../packages/cond-pkg', join(SCOPE, 'cond-pkg'), 'dir');

  // pnpm store package: real dir under .pnpm, linked from the scope dir.
  const STORE_PKG_DIR = join(
    APP, 'node_modules', '.pnpm', '@rozie-fixture+store-pkg@1.0.0', 'node_modules', '@rozie-fixture', 'store-pkg',
  );
  makeRozieExportPackage(STORE_PKG_DIR, '@rozie-fixture/store-pkg', PLAIN_EXPORTS);
  const STORE_LINK = join(SCOPE, 'store-pkg');
  symlinkSync(
    '../.pnpm/@rozie-fixture+store-pkg@1.0.0/node_modules/@rozie-fixture/store-pkg',
    STORE_LINK,
    'dir',
  );

  // npm-style installed copy.
  const INSTALLED_PKG_DIR = join(SCOPE, 'installed-pkg');
  makeRozieExportPackage(INSTALLED_PKG_DIR, '@rozie-fixture/installed-pkg', PLAIN_EXPORTS);

  // precompiled-export package.
  const COMPILED_PKG_DIR = join(SCOPE, 'compiled-pkg');
  mkdirSync(join(COMPILED_PKG_DIR, 'dist'), { recursive: true });
  writeJson(join(COMPILED_PKG_DIR, 'package.json'), {
    name: '@rozie-fixture/compiled-pkg',
    version: '1.0.0',
    type: 'module',
    exports: { './WordPick.rozie': './dist/WordPick.js' },
  });
  writeFileSync(join(COMPILED_PKG_DIR, 'dist', 'WordPick.js'), 'export default 1;\n', 'utf8');

  return {
    T,
    REAL: join(CROSS_PKG_DIR, 'src', 'WordPick.rozie'),
    IMPORTER: join(APP_SRC, 'consumer.ts'),
    SPEC: '@rozie-fixture/cross-pkg/WordPick.rozie',
    CROSS_PKG_DIR,
    COND_PKG_DIR,
    APP_SRC,
    STORE_PKG_DIR,
    STORE_SRC: join(STORE_PKG_DIR, 'src'),
    STORE_LINK,
    INSTALLED_PKG_DIR,
    INSTALLED_SRC: join(INSTALLED_PKG_DIR, 'src'),
    COMPILED_PKG_DIR,
  };
}
