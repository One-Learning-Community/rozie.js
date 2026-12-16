// Quick 261216-b5l Task 1/2 — package `.rozie` specifiers through @rozie/babel-plugin.
//
// Fixtures live in `mkdtempSync(tmpdir())` (see helpers/fixture.ts); nothing is
// written inside the repo. Each test builds its own fixture.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { transformAsync } from '@babel/core';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import rozieBabelPlugin from '../index.js';
import { compile } from '../../../core/src/compile.js';
import { ProducerResolver } from '../../../core/src/resolver/index.js';
import { makeCrossPkgFixture, WORDPICK_ROZIE, type CrossPkgFixture } from './helpers/fixture.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const EXAMPLES_DIR = resolve(HERE, '../../../../examples');

type Target = 'vue' | 'react' | 'svelte' | 'angular' | 'solid' | 'lit';
const TARGETS: ReadonlyArray<readonly [Target, string]> = [
  ['vue', '.vue'],
  ['react', '.tsx'],
  ['svelte', '.svelte'],
  ['angular', '.ts'],
  ['solid', '.tsx'],
  ['lit', '.ts'],
];

let fx: CrossPkgFixture;
beforeEach(() => {
  fx = makeCrossPkgFixture();
});
afterEach(() => {
  rmSync(fx.T, { recursive: true, force: true });
});

async function run(
  code: string,
  filename: string,
  target: Target,
): Promise<string> {
  mkdirSync(dirname(filename), { recursive: true });
  writeFileSync(filename, code, 'utf8');
  const result = await transformAsync(code, {
    filename,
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

const ls = (dir: string): string[] => readdirSync(dir).sort();
const read = (p: string): string => readFileSync(p, 'utf8');

describe('cross-package — fixture sanity (F1)', () => {
  it('F1: the resolver finds the real file; the made-up path does not exist; links are symlinks', () => {
    const resolver = new ProducerResolver({ root: process.cwd() });
    expect(resolver.resolveProducerPath(fx.SPEC, fx.IMPORTER)).toBe(fx.REAL);
    expect(existsSync(join(fx.APP_SRC, '@rozie-fixture', 'cross-pkg', 'WordPick.rozie'))).toBe(false);
    expect(
      lstatSync(join(fx.T, 'app', 'node_modules', '@rozie-fixture', 'cross-pkg')).isSymbolicLink(),
    ).toBe(true);
    const store = resolver.resolveProducerPath('@rozie-fixture/store-pkg/WordPick.rozie', fx.IMPORTER);
    expect(store).toContain('/node_modules/.pnpm/');
  });
});

describe('cross-package — tracer (T1)', () => {
  it('T1: react — sibling beside the real .rozie, import rewritten relative to it', async () => {
    const out = await run(`import WordPick from '${fx.SPEC}';\n`, fx.IMPORTER, 'react');
    expect(out).toBe('import WordPick from "../../packages/cross-pkg/src/WordPick.tsx";');
    const sib = join(fx.CROSS_PKG_DIR, 'src', 'WordPick.tsx');
    const expected = compile(WORDPICK_ROZIE, { target: 'react', filename: fx.REAL });
    expect(read(sib)).toBe(expected.code);
    expect(read(join(fx.CROSS_PKG_DIR, 'src', 'WordPick.d.ts'))).toBe(expected.types);
    expect(read(join(fx.CROSS_PKG_DIR, 'src', 'WordPick.css'))).toBe(expected.css);
    expect(resolve(dirname(fx.IMPORTER), '../../packages/cross-pkg/src/WordPick.tsx')).toBe(sib);
    expect(ls(fx.APP_SRC)).toEqual(['consumer.ts']);
  });
});

describe.each(TARGETS)('cross-package — %s (B1)', (target, ext) => {
  it('B1: sibling beside the real .rozie equals compile() output', async () => {
    const out = await run(`import WordPick from '${fx.SPEC}';\n`, fx.IMPORTER, target);
    expect(out).toBe(`import WordPick from "../../packages/cross-pkg/src/WordPick${ext}";`);
    const sib = join(fx.CROSS_PKG_DIR, 'src', `WordPick${ext}`);
    expect(read(sib)).toBe(compile(WORDPICK_ROZIE, { target, filename: fx.REAL }).code);
    expect(ls(fx.APP_SRC)).toEqual(['consumer.ts']);
  });
});

describe('cross-package — self reference and conditions (B3, B4)', () => {
  it('B3: package self-reference and the package-relative import hit the one sibling', async () => {
    const pkgIndex = join(fx.CROSS_PKG_DIR, 'index.ts');
    const self = await run(`import WordPick from '${fx.SPEC}';\n`, pkgIndex, 'react');
    expect(self).toBe('import WordPick from "./src/WordPick.tsx";');
    const local = await run(
      "import WordPick from './WordPick.rozie';\n",
      join(fx.CROSS_PKG_DIR, 'src', 'local.ts'),
      'react',
    );
    expect(local).toBe('import WordPick from "./WordPick.tsx";');
    expect(ls(join(fx.CROSS_PKG_DIR, 'src')).filter((f) => f.endsWith('.tsx'))).toEqual(['WordPick.tsx']);
  });

  it('B4: the `rozie` export condition is honoured', async () => {
    const out = await run(
      "import WordPick from '@rozie-fixture/cond-pkg/WordPick.rozie';\n",
      fx.IMPORTER,
      'react',
    );
    expect(out).toBe('import WordPick from "../../packages/cond-pkg/src/WordPick.tsx";');
    const real = join(fx.COND_PKG_DIR, 'src', 'WordPick.rozie');
    expect(read(join(fx.COND_PKG_DIR, 'src', 'WordPick.tsx'))).toBe(
      compile(WORDPICK_ROZIE, { target: 'react', filename: real }).code,
    );
  });
});

describe.each(TARGETS)('cross-package — node_modules refusal — %s (N1, N2)', (target) => {
  it('N1: pnpm store link is refused with ROZ825; nothing written', async () => {
    const spec = '@rozie-fixture/store-pkg/WordPick.rozie';
    const msg = await rejection(run(`import WordPick from '${spec}';\n`, fx.IMPORTER, target));
    expect(msg).toContain('ROZ825');
    expect(msg).toContain(spec);
    expect(msg).toContain(join(fx.STORE_SRC, 'WordPick.rozie'));
    expect(msg).toContain('@rozie/unplugin');
    expect(ls(fx.STORE_SRC)).toEqual(['WordPick.rozie']);
    expect(ls(fx.APP_SRC)).toEqual(['consumer.ts']);
  });

  it('N2: npm-style installed copy is refused with ROZ825; nothing written', async () => {
    const spec = '@rozie-fixture/installed-pkg/WordPick.rozie';
    const msg = await rejection(run(`import WordPick from '${spec}';\n`, fx.IMPORTER, target));
    expect(msg).toContain('ROZ825');
    expect(msg).toContain(spec);
    expect(msg).toContain(join(fx.INSTALLED_SRC, 'WordPick.rozie'));
    expect(msg).toContain('@rozie/unplugin');
    expect(ls(fx.INSTALLED_SRC)).toEqual(['WordPick.rozie']);
    expect(ls(fx.APP_SRC)).toEqual(['consumer.ts']);
  });
});

describe.each(TARGETS)('cross-package — relative/absolute byte identity — %s (C1)', (target, ext) => {
  it('C1: ./, ../ and absolute .rozie imports print as at HEAD and write compile() bytes', async () => {
    const counterSrc = read(join(EXAMPLES_DIR, 'Counter.rozie'));
    const sharedDir = join(fx.T, 'app', 'shared');
    mkdirSync(sharedDir, { recursive: true });
    copyFileSync(join(EXAMPLES_DIR, 'Counter.rozie'), join(fx.APP_SRC, 'Counter.rozie'));
    copyFileSync(join(EXAMPLES_DIR, 'Counter.rozie'), join(sharedDir, 'Counter.rozie'));

    const cases: Array<[string, string, string]> = [
      ['./Counter.rozie', `import Counter from "./Counter${ext}";`, join(fx.APP_SRC, 'Counter.rozie')],
      ['../shared/Counter.rozie', `import Counter from "../shared/Counter${ext}";`, join(sharedDir, 'Counter.rozie')],
      [join(sharedDir, 'Counter.rozie'), `import Counter from "${join(sharedDir, 'Counter')}${ext}";`, join(sharedDir, 'Counter.rozie')],
    ];
    for (const [spec, expectedImport, rozieAbs] of cases) {
      const out = await run(`import Counter from '${spec}';\n`, fx.IMPORTER, target);
      expect(out).toBe(expectedImport);
      const expected = compile(counterSrc, { target, filename: rozieAbs });
      const sib = rozieAbs.slice(0, -'.rozie'.length) + ext;
      expect(read(sib)).toBe(expected.code);
      if (target === 'react') {
        const stem = rozieAbs.slice(0, -'.rozie'.length);
        expect(read(`${stem}.d.ts`)).toBe(expected.types);
        expect(read(`${stem}.css`)).toBe(expected.css);
      }
    }
  });
});

describe.each(TARGETS)('cross-package — importer-relative fallback — %s (FB1)', (target, ext) => {
  it("FB1: a bare-looking id with an importer-relative file still compiles from there", async () => {
    const counterSrc = read(join(EXAMPLES_DIR, 'Counter.rozie'));
    const rozieAbs = join(fx.APP_SRC, 'Sibling.rozie');
    copyFileSync(join(EXAMPLES_DIR, 'Counter.rozie'), rozieAbs);
    const out = await run("import Sibling from 'Sibling.rozie';\n", fx.IMPORTER, target);
    expect(out).toBe(`import Sibling from "Sibling${ext}";`);
    expect(read(join(fx.APP_SRC, `Sibling${ext}`))).toBe(
      compile(counterSrc, { target, filename: rozieAbs }).code,
    );
  });
});

describe.each(TARGETS)('cross-package — unresolved and non-.rozie specifiers — %s (E1, E2, P1)', (target) => {
  it('E1: a subpath the package does not export fails with ROZ824; nothing written', async () => {
    const spec = '@rozie-fixture/cross-pkg/NotExported.rozie';
    const msg = await rejection(run(`import X from '${spec}';\n`, fx.IMPORTER, target));
    expect(msg).toContain('ROZ824');
    expect(msg).toContain(spec);
    expect(msg).toContain('exports');
    expect(ls(join(fx.CROSS_PKG_DIR, 'src'))).toEqual(['WordPick.rozie']);
    expect(ls(fx.APP_SRC)).toEqual(['consumer.ts']);
  });

  it('E2: a missing package fails with ROZ824; nothing written', async () => {
    const spec = '@rozie-fixture/missing/WordPick.rozie';
    const msg = await rejection(run(`import X from '${spec}';\n`, fx.IMPORTER, target));
    expect(msg).toContain('ROZ824');
    expect(msg).toContain(spec);
    expect(ls(fx.APP_SRC)).toEqual(['consumer.ts']);
  });

  it('P1: an export target that is not a .rozie file is left to the bundler', async () => {
    const spec = '@rozie-fixture/compiled-pkg/WordPick.rozie';
    const before = [ls(fx.COMPILED_PKG_DIR), ls(join(fx.COMPILED_PKG_DIR, 'dist'))];
    const out = await run(`import WordPick from '${spec}';\n`, fx.IMPORTER, target);
    // Untouched node: Babel keeps the author's quote style ("left exactly as written").
    expect(out).toBe(`import WordPick from '${spec}';`);
    expect([ls(fx.COMPILED_PKG_DIR), ls(join(fx.COMPILED_PKG_DIR, 'dist'))]).toEqual(before);
    expect(ls(fx.APP_SRC)).toEqual(['consumer.ts']);
  });
});
