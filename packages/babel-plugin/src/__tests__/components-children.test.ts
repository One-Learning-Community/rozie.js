// Quick 261216-b5l Task 4 (D-04) — compiling a parent also compiles the local children
// it declares in `<components>` (same writer, same node_modules refusal, cycle-safe).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { transformAsync } from '@babel/core';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import rozieBabelPlugin from '../index.js';
import { compile } from '../../../core/src/compile.js';
import { makeCrossPkgFixture, type CrossPkgFixture } from './helpers/fixture.js';

type Target = 'vue' | 'react' | 'svelte' | 'angular' | 'solid' | 'lit';

const child = (name: string, extraComponents = '', extraTemplate = ''): string => `<rozie name="${name}">
<props>
{ label: { type: String, default: '' } }
</props>
${extraComponents}
<template>
<span class="${name.toLowerCase()}">{{ $props.label }}${extraTemplate}</span>
</template>
</rozie>
`;

const parentOf = (name: string, decl: Record<string, string>, tag: string): string => `<rozie name="${name}">
<components>
{ ${Object.entries(decl).map(([k, v]) => `${k}: '${v}'`).join(', ')} }
</components>
<template>
<div class="${name.toLowerCase()}"><${tag} label="hi" /></div>
</template>
</rozie>
`;

const CHILD_SRC = child('Child');
const PARENT_SRC = parentOf('Parent', { Child: './Child.rozie' }, 'Child');

async function transform(importerDir: string, spec: string, target: Target): Promise<string> {
  const importer = join(importerDir, 'consumer.ts');
  const code = `import X from '${spec}';\n`;
  writeFileSync(importer, code, 'utf8');
  const result = await transformAsync(code, {
    filename: importer,
    plugins: [[rozieBabelPlugin, { target }]],
    babelrc: false,
    configFile: false,
  });
  return result?.code ?? '';
}

async function rejection(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('expected the transform to reject');
}

const read = (p: string): string => readFileSync(p, 'utf8');
const ls = (dir: string): string[] => readdirSync(dir).sort();
function age(path: string): void {
  const old = (Date.now() - 20_000) / 1000;
  utimesSync(path, old, old);
}

describe('<components> children compiled with the parent (D-04)', () => {
  let T: string;
  let SRC: string;
  beforeEach(() => {
    T = realpathSync(mkdtempSync(join(tmpdir(), 'rozie-babel-xpkg-kids-')));
    SRC = join(T, 'src');
    mkdirSync(SRC, { recursive: true });
  });
  afterEach(() => {
    rmSync(T, { recursive: true, force: true });
  });

  const put = (name: string, source: string): string => {
    const p = join(SRC, name);
    writeFileSync(p, source, 'utf8');
    age(p);
    return p;
  };

  const K1: ReadonlyArray<readonly [Target, string, string]> = [
    ['vue', '.vue', "import Child from './Child.vue';"],
    ['react', '.tsx', "import Child from './Child';"],
    ['svelte', '.svelte', "import Child from './Child.svelte';"],
    ['angular', '.ts', "import { Child } from './Child';"],
    ['solid', '.tsx', "import Child from './Child';"],
    ['lit', '.ts', "import './Child.rozie';"],
  ];

  describe.each(K1)('K1 — %s', (target, ext, childImport) => {
    it('writes the child beside the parent; the parent\'s child import resolves', async () => {
      const childPath = put('Child.rozie', CHILD_SRC);
      const parentPath = put('Parent.rozie', PARENT_SRC);
      await transform(SRC, './Parent.rozie', target);
      expect(read(join(SRC, `Child${ext}`))).toBe(
        compile(CHILD_SRC, { target, filename: childPath }).code,
      );
      const parentOut = compile(PARENT_SRC, { target, filename: parentPath }).code;
      expect(read(join(SRC, `Parent${ext}`))).toBe(parentOut);
      expect(parentOut).toContain(childImport);
      expect(existsSync(join(SRC, `Child${ext}`))).toBe(true);
    });
  });

  it('K2: Parent -> Mid -> Leaf in one transform', async () => {
    put('Leaf.rozie', child('Leaf'));
    put('Mid.rozie', parentOf('Mid', { Leaf: './Leaf.rozie' }, 'Leaf'));
    put('Parent.rozie', parentOf('Parent', { Mid: './Mid.rozie' }, 'Mid'));
    await transform(SRC, './Parent.rozie', 'react');
    expect(ls(SRC).filter((f) => f.endsWith('.tsx'))).toEqual(['Leaf.tsx', 'Mid.tsx', 'Parent.tsx']);
  });

  it('K3: a mutual pair terminates and writes both', async () => {
    put('A.rozie', parentOf('A', { B: './B.rozie' }, 'B'));
    put('B.rozie', parentOf('B', { A: './A.rozie' }, 'A'));
    await transform(SRC, './A.rozie', 'react');
    expect(ls(SRC).filter((f) => f.endsWith('.tsx'))).toEqual(['A.tsx', 'B.tsx']);
  });

  it('K4: a fresh parent still re-checks its children through the marker', async () => {
    put('Child.rozie', CHILD_SRC);
    put('Parent.rozie', PARENT_SRC);
    await transform(SRC, './Parent.rozie', 'react');
    const parentTsx = join(SRC, 'Parent.tsx');
    const pinned = (Date.now() - 5_000) / 1000;
    utimesSync(parentTsx, pinned, pinned);
    const parentMtime = statSync(parentTsx).mtimeMs;
    rmSync(join(SRC, 'Child.tsx'));
    rmSync(join(SRC, '.Child.tsx.rozie-babel.json'));
    await transform(SRC, './Parent.rozie', 'react');
    expect(statSync(parentTsx).mtimeMs).toBe(parentMtime);
    expect(existsSync(join(SRC, 'Child.tsx'))).toBe(true);
  });

  describe('with the cross-package fixture', () => {
    let fx: CrossPkgFixture;
    beforeEach(() => {
      fx = makeCrossPkgFixture();
    });
    afterEach(() => {
      rmSync(fx.T, { recursive: true, force: true });
    });

    it('K5: a published package child is not compiled or written', async () => {
      const parent = join(fx.APP_SRC, 'Parent.rozie');
      writeFileSync(parent, parentOf('Parent', { WordPick: fx.SPEC }, 'WordPick'), 'utf8');
      await transform(fx.APP_SRC, './Parent.rozie', 'react');
      expect(existsSync(join(fx.APP_SRC, 'Parent.tsx'))).toBe(true);
      expect(ls(join(fx.CROSS_PKG_DIR, 'src'))).toEqual(['WordPick.rozie']);
    });

    it('K6: a child that resolves into node_modules is refused with ROZ825', async () => {
      const spec = '../node_modules/@rozie-fixture/installed-pkg/src/WordPick.rozie';
      const parent = join(fx.APP_SRC, 'Parent.rozie');
      writeFileSync(parent, parentOf('Parent', { WordPick: spec }, 'WordPick'), 'utf8');
      const msg = await rejection(transform(fx.APP_SRC, './Parent.rozie', 'react'));
      expect(msg).toContain('ROZ825');
      expect(msg).toContain(parent);
      expect(msg).toContain(spec);
      expect(ls(fx.INSTALLED_SRC)).toEqual(['WordPick.rozie']);
    });
  });

  it('K7: a child deleted after the first build fails with ROZ824 even when the parent is fresh', async () => {
    const childPath = put('Child.rozie', CHILD_SRC);
    const parentPath = put('Parent.rozie', PARENT_SRC);
    await transform(SRC, './Parent.rozie', 'react');
    rmSync(childPath);
    const msg = await rejection(transform(SRC, './Parent.rozie', 'react'));
    expect(msg).toContain('ROZ824');
    expect(msg).toContain('./Child.rozie');
    expect(msg).toContain(parentPath);
  });
});
