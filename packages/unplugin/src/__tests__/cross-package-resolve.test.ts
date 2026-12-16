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
import { ModifierRegistry, registerBuiltins } from '@rozie/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createResolveIdHook,
  prebuildAngularRozieFiles,
  ROZIE_SELF_RESOLVE_MARKER,
} from '../transform.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../../..');
const EXAMPLES = resolve(REPO_ROOT, 'examples');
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

// ── hook-level matrix (six targets) ────────────────────────────────────────
type Target = 'vue' | 'react' | 'svelte' | 'solid' | 'lit' | 'angular';
const TARGETS: Target[] = ['vue', 'react', 'svelte', 'solid', 'lit', 'angular'];
// Suffix appended to a `.rozie` path by each target's resolveId.
const SUFFIX: Record<Target, string> = {
  vue: '.vue',
  react: '.tsx',
  svelte: '.svelte',
  solid: '.tsx',
  lit: '.ts',
  angular: '.ts',
};

function makeRegistry(): ModifierRegistry {
  const r = new ModifierRegistry();
  registerBuiltins(r);
  return r;
}

// biome-ignore lint/suspicious/noExplicitAny: fake plugin contexts
type AnyCtx = any;
function rollupCtx(result: unknown): { resolve: ReturnType<typeof vi.fn> } {
  return { resolve: vi.fn(async () => result) };
}

describe.each(TARGETS)('bare .rozie specifier through a Rollup-family context — %s', (target) => {
  const hook = createResolveIdHook(target);

  it('H1: resolves via this.resolve (skipSelf) and appends the target suffix', async () => {
    const ctx = rollupCtx({ id: `${REAL}?v=abc123`, external: false });
    // Angular routes to the prebuilt disk cache; stand it in with a stub file.
    const cached = `${REAL}.ts`;
    if (target === 'angular') writeFileSync(cached, '// stub');
    try {
      const out = await (hook as AnyCtx).call(ctx, SPEC, IMPORTER, { isEntry: false });
      expect(out).toBe(REAL + SUFFIX[target]);
      expect(ctx.resolve).toHaveBeenCalledTimes(1);
      expect(ctx.resolve).toHaveBeenCalledWith(
        SPEC,
        IMPORTER,
        expect.objectContaining({ skipSelf: true, isEntry: false }),
      );
    } finally {
      if (target === 'angular') rmSync(cached, { force: true });
    }
  });

  it('H4: external, non-.rozie and \\0 virtual results are not ours (null)', async () => {
    for (const result of [
      { id: SPEC, external: true },
      { id: '/x/dist/WordPick.js', external: false },
      { id: '\0virtual:WordPick.rozie', external: false },
    ]) {
      const out = await (hook as AnyCtx).call(rollupCtx(result), SPEC, IMPORTER, {});
      expect(out).toBeNull();
    }
  });

  it('H5: an unresolvable specifier falls back to the importer-relative file only when it exists', async () => {
    const sibling = resolve(APP, 'src', 'Sibling.rozie');
    const ctx = rollupCtx(null);
    // No such file: null.
    expect(await (hook as AnyCtx).call(ctx, 'Sibling.rozie', IMPORTER, {})).toBeNull();
    writeFileSync(sibling, WORDPICK_ROZIE);
    try {
      // HEAD returned absolutize(id, importer) + suffix synchronously.
      const out = await (hook as AnyCtx).call(ctx, 'Sibling.rozie', IMPORTER, {});
      expect(out).toBe(sibling + SUFFIX[target]);
    } finally {
      rmSync(sibling, { force: true });
    }
  });

  it('H6: an error thrown by the bundler resolver propagates unchanged', async () => {
    const err = new Error('Missing "./Nope.rozie" specifier');
    const ctx = { resolve: vi.fn(async () => { throw err; }) };
    await expect((hook as AnyCtx).call(ctx, SPEC, IMPORTER, {})).rejects.toBe(err);
  });
});

describe('Angular disk-cache rule', () => {
  const hook = createResolveIdHook('angular');
  const cached = (): string => `${REAL}.ts`;

  it('H2: routes to <real path>.rozie.ts once the prebuild wrote it (extra root = real package dir)', async () => {
    try {
      const written = prebuildAngularRozieFiles(APP, makeRegistry(), [PKG_DIR]);
      expect(written).toContain(REAL);
      expect(existsSync(cached())).toBe(true);
      const ctx = rollupCtx({ id: REAL, external: false });
      expect(await (hook as AnyCtx).call(ctx, SPEC, IMPORTER, {})).toBe(cached());
    } finally {
      rmSync(cached(), { force: true });
    }
  });

  it('H3: without the disk cache it throws naming the specifier, the path and prebuildExtraRoots; writes nothing', async () => {
    expect(existsSync(cached())).toBe(false);
    const ctx = rollupCtx({ id: REAL, external: false });
    let message = '';
    try {
      await (hook as AnyCtx).call(ctx, SPEC, IMPORTER, {});
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain(SPEC);
    expect(message).toContain(REAL);
    expect(message).toContain('prebuildExtraRoots');
    expect(existsSync(cached())).toBe(false);
    // Recorded for the SUMMARY.
    console.log('[H3 angular error text]', message);
  });
});

describe.each(TARGETS)('byte-identity controls — %s (C1)', (target) => {
  const hook = createResolveIdHook(target);
  const importer = resolve(EXAMPLES, 'foo.ts');
  const reactish = target === 'react' || target === 'solid';

  function run(id: string, imp: string | undefined): unknown {
    const ctx = { resolve: vi.fn(async () => ({ id: '/should/never/be/used.rozie' })) };
    const out = (hook as AnyCtx).call(ctx, id, imp, {});
    expect(out instanceof Promise).toBe(false);
    expect(ctx.resolve).not.toHaveBeenCalled();
    return out;
  }

  it('relative ./Counter.rozie', () => {
    expect(run('./Counter.rozie', importer)).toBe(resolve(EXAMPLES, 'Counter.rozie') + SUFFIX[target]);
  });

  it('absolute <examples>/Counter.rozie', () => {
    expect(run(resolve(EXAMPLES, 'Counter.rozie'), '/elsewhere/main.ts')).toBe(
      resolve(EXAMPLES, 'Counter.rozie') + SUFFIX[target],
    );
  });

  it('entry id (no importer) resolves against the cwd', () => {
    expect(run('Counter.rozie', undefined)).toBe(resolve(process.cwd(), 'Counter.rozie') + SUFFIX[target]);
  });

  if (target === 'react' || target === 'solid' || target === 'lit' || target === 'angular') {
    it('extensionless ./Counter', () => {
      const virtual = target === 'angular' ? '.rozie.ts' : target === 'lit' ? '.rozie.ts' : '.rozie.tsx';
      const expected = resolve(EXAMPLES, 'Counter') + virtual;
      if (target === 'angular') {
        // The disk-cache companion only counts when it exists on disk.
        expect(run('./Counter', importer)).toBe(existsSync(expected) ? expected : null);
      } else {
        expect(run('./Counter', importer)).toBe(expected);
      }
    });
  }

  if (target === 'vue') {
    it('sibling ./Counter.vue', () => {
      expect(run('./Counter.vue', importer)).toBe(resolve(EXAMPLES, 'Counter.rozie.vue'));
    });
  }
  if (target === 'svelte') {
    it('sibling ./Counter.svelte', () => {
      expect(run('./Counter.svelte', importer)).toBe(resolve(EXAMPLES, 'Counter.rozie.svelte'));
    });
  }
  if (target === 'react') {
    it('sibling ./Counter.css and ./Dropdown.global.css', () => {
      expect(run('./Counter.css', resolve(EXAMPLES, 'Counter.rozie.tsx'))).toBe(
        resolve(EXAMPLES, 'Counter.rozie.css'),
      );
      expect(run('./Dropdown.global.css', resolve(EXAMPLES, 'Dropdown.rozie.tsx'))).toBe(
        resolve(EXAMPLES, 'Dropdown.rozie.global.css'),
      );
    });
  }
  void reactish;
});

// ── real builds: Vite (build + SSR), Rollup ────────────────────────────────
describe('Vite build — lit (V1)', () => {
  it('V1: builds a cross-package .rozie import', async () => {
    const { build } = await import('vite');
    const Rozie = (await import('../vite.js')).default;
    const result = await build({
      root: APP,
      configFile: false,
      logLevel: 'silent',
      plugins: [Rozie({ target: 'lit' })],
      build: {
        write: false,
        minify: false,
        lib: { entry: IMPORTER, formats: ['es'], fileName: 'out' },
        rollupOptions: { external: LIT_EXTERNAL },
      },
    });
    const outputs = (Array.isArray(result) ? result : [result]) as Array<{
      output: Array<{ type: string; code?: string }>;
    }>;
    const code = outputs
      .flatMap((o) => o.output)
      .map((c) => (c.type === 'chunk' ? c.code : ''))
      .join('\n');
    expect(code).toMatch(LIT_MARKER);
    expect(code).toMatch(WORDPICK_MARKER);
  });

  it('V4: an unexported specifier fails with an error naming it', async () => {
    const { build } = await import('vite');
    const Rozie = (await import('../vite.js')).default;
    const bad = resolve(APP, 'src', 'bad-entry.ts');
    writeFileSync(
      bad,
      `import X from '@rozie-fixture/cross-pkg/NotExported.rozie';\nexport default X;\n`,
    );
    let message = '';
    try {
      await build({
        root: APP,
        configFile: false,
        logLevel: 'silent',
        plugins: [Rozie({ target: 'lit' })],
        build: {
          write: false,
          lib: { entry: bad, formats: ['es'], fileName: 'bad' },
          rollupOptions: { external: LIT_EXTERNAL },
        },
      });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain('NotExported.rozie');
    console.log('[V4 error text]', message.replace(/\n/g, ' | '));
  });
});

describe('Vite SSR — vue and react', () => {
  it('V2: vue — ssrLoadModule yields a Vue component', async () => {
    const { createServer } = await import('vite');
    const vue = (await import('@vitejs/plugin-vue')).default;
    const Rozie = (await import('../vite.js')).default;
    const server = await createServer({
      root: APP,
      configFile: false,
      logLevel: 'error',
      plugins: [Rozie({ target: 'vue' }), vue()],
      server: { middlewareMode: true },
      appType: 'custom',
    });
    try {
      const mod = await server.ssrLoadModule(IMPORTER);
      const def = mod.default as Record<string, unknown>;
      expect(def).toBeDefined();
      const hasComponentShape =
        typeof def.render === 'function' ||
        typeof def.setup === 'function' ||
        '__vccOpts' in def ||
        '__file' in def ||
        '__name' in def;
      expect(hasComponentShape).toBe(true);
    } finally {
      await server.close();
    }
  }, 30_000);

  it('V3: react — default export is a function and the CSS sibling routes inside the foreign package', async () => {
    const { createServer } = await import('vite');
    const react = (await import('@vitejs/plugin-react')).default;
    const Rozie = (await import('../vite.js')).default;
    const seen: string[] = [];
    // Pass-through spy AFTER Rozie: `transform` sees every module id that
    // reaches the pipeline, including the routed CSS sibling.
    const spy = {
      name: 'cross-pkg-spy',
      transform(_code: string, id: string) {
        seen.push(id);
        return null;
      },
    };
    const server = await createServer({
      root: APP,
      configFile: false,
      logLevel: 'error',
      plugins: [Rozie({ target: 'react' }), spy, react()],
      server: { middlewareMode: true },
      appType: 'custom',
    });
    try {
      const mod = await server.ssrLoadModule(IMPORTER);
      expect(typeof mod.default).toBe('function');
      const css = seen.find((id) => id.split('?')[0].endsWith('packages/cross-pkg/src/WordPick.rozie.css'));
      expect(css).toBeDefined();
    } finally {
      await server.close();
    }
  }, 30_000);
});

describe('Rollup + resolver plugin — lit (R1)', () => {
  it('R1: delegates to a package-resolver plugin without recursing', async () => {
    const rollup = await import('rollup');
    const esbuild = await import('esbuild');
    const rozieRollup = (await import('../rollup.js')).default;
    const bundle = await rollup.rollup({
      input: IMPORTER,
      plugins: [
        rozieRollup({ target: 'lit' }) as never,
        {
          // Stands in for @rollup/plugin-node-resolve (not installed here).
          name: 'inline-package-resolver',
          resolveId(source: string) {
            return source === SPEC ? REAL : null;
          },
        },
        {
          name: 'inline-esbuild-ts',
          async transform(code: string, id: string) {
            if (!id.endsWith('.ts')) return null;
            const out = await esbuild.transform(code, { loader: 'ts', target: 'es2022', format: 'esm' });
            return { code: out.code, map: out.map || null };
          },
        },
      ],
      external: LIT_EXTERNAL,
      onwarn: () => {
        /* silence */
      },
    });
    try {
      const { output } = await bundle.generate({ format: 'esm' });
      const code = output[0].type === 'chunk' ? output[0].code : '';
      expect(code).toMatch(LIT_MARKER);
      expect(code).toMatch(WORDPICK_MARKER);
    } finally {
      await bundle.close();
    }
  });
});

// ── esbuild, webpack, Rspack ───────────────────────────────────────────────
describe('esbuild build — lit (E1)', () => {
  it('E1: builds a cross-package .rozie import through esbuild\'s own resolver', async () => {
    const esbuild = await import('esbuild');
    const rozieEsbuild = (await import('../esbuild.js')).default;
    const result = await esbuild.build({
      entryPoints: [IMPORTER],
      plugins: [rozieEsbuild({ target: 'lit' })],
      bundle: true,
      write: false,
      format: 'esm',
      target: 'es2022',
      external: ['lit', 'lit/*', '@lit-labs/*', '@rozie/runtime-lit'],
      logLevel: 'silent',
    });
    const text = (result.outputFiles ?? []).map((f) => f.text).join('\n');
    expect(text).toMatch(LIT_MARKER);
    expect(text).toMatch(WORDPICK_MARKER);
  });
});

describe('webpack build — lit (W1)', () => {
  it('W1: builds a cross-package .rozie import through webpack\'s resolver', async () => {
    const webpack = (await import('webpack')).default;
    const { createFsFromVolume, Volume } = await import('memfs');
    const rozieWebpack = (await import('../webpack.js')).default;
    const outFs = createFsFromVolume(new Volume());

    const loaderPath = resolve(APP, 'inline-ts-loader.cjs');
    writeFileSync(
      loaderPath,
      `const esbuild = require('esbuild');
module.exports = function (source) {
  const callback = this.async();
  esbuild.transform(source, { loader: 'ts', target: 'es2022', format: 'esm', sourcefile: this.resourcePath }).then(
    (out) => callback(null, out.code, out.map ? JSON.parse(out.map) : undefined),
    (err) => callback(err),
  );
};
`,
    );

    const compiler = webpack({
      entry: IMPORTER,
      mode: 'production',
      context: APP,
      output: { path: '/dist', filename: 'bundle.js', library: { type: 'module' } },
      experiments: { outputModule: true },
      resolve: { extensions: ['.ts', '.js', '.rozie'] },
      module: { rules: [{ test: /\.ts$|\.rozie$/, use: { loader: loaderPath } }] },
      plugins: [rozieWebpack({ target: 'lit' }) as never],
      externals: [
        ({ request }, callback) => {
          if (
            request === 'lit' ||
            (request && request.startsWith('lit/')) ||
            (request && request.startsWith('@lit-labs/')) ||
            (request && request.startsWith('@rozie/runtime-lit'))
          ) {
            return callback(null, 'module ' + request);
          }
          callback();
        },
      ],
      optimization: { minimize: false },
      ignoreWarnings: [() => true],
    });
    (compiler as unknown as { outputFileSystem: unknown }).outputFileSystem = outFs;
    const stats = await new Promise<import('webpack').Stats | undefined>((res, rej) => {
      compiler.run((err, statsArg) => (err ? rej(err) : res(statsArg)));
    });
    await new Promise<void>((res) => compiler.close(() => res()));
    const errors = stats?.compilation.errors.map((e) => e.message) ?? [];
    expect(errors).toEqual([]);
    expect(outFs.existsSync('/dist/bundle.js')).toBe(true);
    const text = outFs.readFileSync('/dist/bundle.js', 'utf8') as string;
    expect(text).toMatch(LIT_MARKER);
    expect(text).toMatch(WORDPICK_MARKER);
  }, 30_000);
});

describe('host resolver contracts (N1-N3)', () => {
  const lit = createResolveIdHook('lit');

  it('N1: esbuild — calls build.resolve with a marked importer; rejects errors / non-file / external', async () => {
    const buildResolve = vi.fn(async () => ({ path: REAL, namespace: 'file', errors: [], external: false }));
    const ctx = { getNativeBuildContext: () => ({ framework: 'esbuild', build: { resolve: buildResolve } }) };
    const out = await (lit as AnyCtx).call(ctx, SPEC, IMPORTER, {});
    expect(out).toBe(`${REAL}.ts`);
    expect(buildResolve).toHaveBeenCalledTimes(1);
    const [spec, opts] = buildResolve.mock.calls[0] as unknown as [string, Record<string, string>];
    expect(spec).toBe(SPEC);
    expect(opts.kind).toBe('import-statement');
    expect(opts.resolveDir).toBe(dirname(IMPORTER));
    expect(opts.importer.startsWith(ROZIE_SELF_RESOLVE_MARKER)).toBe(true);

    for (const bad of [
      { path: REAL, namespace: 'file', errors: [{ text: 'nope' }], external: false },
      { path: REAL, namespace: 'rozie', errors: [], external: false },
      { path: REAL, namespace: 'file', errors: [], external: true },
    ]) {
      const badCtx = {
        getNativeBuildContext: () => ({ framework: 'esbuild', build: { resolve: vi.fn(async () => bad) } }),
      };
      expect(await (lit as AnyCtx).call(badCtx, 'Absent.rozie', IMPORTER, {})).toBeNull();
    }
  });

  it.each(['webpack', 'rspack'])('N2: %s — resolverFactory normal/esm resolver', async (framework) => {
    const resolveFn = vi.fn((_c: unknown, _d: string, _r: string, _rc: unknown, cb: (e: Error | null, r?: string | false) => void) => cb(null, REAL));
    const get = vi.fn(() => ({ resolve: resolveFn }));
    const ctx = { getNativeBuildContext: () => ({ framework, compiler: { resolverFactory: { get } } }) };
    const out = await (lit as AnyCtx).call(ctx, SPEC, IMPORTER, {});
    expect(out).toBe(`${REAL}.ts`);
    expect(get).toHaveBeenCalledWith('normal', expect.objectContaining({ dependencyType: 'esm' }));
    const [ctxInfo, dir, req] = resolveFn.mock.calls[0] as unknown as [{ issuer: string }, string, string];
    expect(dir).toBe(dirname(IMPORTER));
    expect(req).toBe(SPEC);
    expect(ctxInfo.issuer.startsWith(ROZIE_SELF_RESOLVE_MARKER)).toBe(true);

    for (const cbArgs of [[new Error('boom')], [null, false]] as const) {
      const badGet = vi.fn(() => ({
        resolve: (_c: unknown, _d: string, _r: string, _rc: unknown, cb: (...a: unknown[]) => void) => cb(...cbArgs),
      }));
      const badCtx = { getNativeBuildContext: () => ({ framework, compiler: { resolverFactory: { get: badGet } } }) };
      expect(await (lit as AnyCtx).call(badCtx, 'Absent.rozie', IMPORTER, {})).toBeNull();
    }
  });

  it.each(TARGETS)('N3: %s — a marked importer returns null and no resolver runs', (target) => {
    const hook = createResolveIdHook(target);
    const ctx = {
      resolve: vi.fn(),
      getNativeBuildContext: vi.fn(),
    };
    const out = (hook as AnyCtx).call(ctx, SPEC, ROZIE_SELF_RESOLVE_MARKER + IMPORTER, {});
    expect(out).toBeNull();
    expect(ctx.resolve).not.toHaveBeenCalled();
    expect(ctx.getNativeBuildContext).not.toHaveBeenCalled();
  });
});
