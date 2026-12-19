/**
 * REACT-LEAF-SSR — every @rozie-ui React leaf loads and renders without a bundler
 * (quick task 261218-9ox).
 *
 * The bug. A React leaf's published dist/index.mjs (and index.cjs) started with
 * `import "./SortableList.css"` / `require("./SortableList.css")`. Plain Node, Vite's default
 * SSR externalization (Remix / React Router on Vite, Astro, plain Vite SSR) and Vitest hand
 * node_modules packages to Node, which cannot load a `.css` file: ERR_UNKNOWN_FILE_EXTENSION
 * for ESM, `SyntaxError: Unexpected token` for CommonJS. Next.js tolerated it because its
 * bundler processes the import.
 *
 * The dual entry. `exports["."]` now lists `types`, `module`, `import`, `require` in that
 * order. Tools that read the `module` condition (Next.js Turbopack and webpack, Vite client
 * and inlined SSR, webpack, esbuild, Rollup) take dist/<N>.bundler.mjs, which keeps the CSS
 * imports, so the CSS is extracted exactly as before and server-rendered pages keep their
 * first-paint styles. Plain Node, Vite's externalized SSR and Vitest never read `module`;
 * they take dist/<N>.mjs / dist/<N>.cjs, which carry no CSS import and adopt the same CSS as a
 * constructable stylesheet when a document exists. All three re-export one core file, so there
 * is a single copy of the component.
 *
 * FullCalendar (D-C, plan 03). fullcalendar-react's core used to import the three FullCalendar
 * ENGINE stylesheets (fullcalendar/skeleton.css, .../theme.css, .../palette.css), which pinned a
 * failure here. They now live only in the bundler entry (the `module` condition), so
 * fullcalendar-react loads like every other leaf, through import and require and under an
 * externalized Vite SSR. Bundlers still ship the engine CSS from the consumer's own install.
 *
 * Why the Vite probe forces `ssr.external`. A workspace-linked package is processed as source
 * by Vite (measured), which hides the bug. An installed package from npm is externalized, so
 * the probe lists it in `ssr.external` to behave like one.
 *
 * Why renders use one-react-hook.mjs. This workspace holds two React copies (runtime-react's
 * devDependency 18.3.1 and the leaf's 19.2.6); an installed app has one. See that file.
 *
 * Needs every leaf built (turbo builds them before this package's tests: they are
 * devDependencies).
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const UI_DIR = join(ROOT, 'packages/ui');
const SORTABLE_DIR = join(UI_DIR, 'sortable-list/packages/react');
const HOOK = pathToFileURL(join(HERE, 'one-react-hook.mjs')).href;

interface Leaf {
  family: string;
  dir: string;
  name: string;
  /** `[subpath, distFileStem]` for every JS export (`.` / `./auto` ... with an import target in dist). */
  jsExports: Array<[string, string]>;
}

function leafDirs(): Leaf[] {
  const out: Leaf[] = [];
  for (const f of readdirSync(UI_DIR, { withFileTypes: true })) {
    if (!f.isDirectory()) continue;
    const dir = join(UI_DIR, f.name, 'packages', 'react');
    const pkgPath = join(dir, 'package.json');
    if (!existsSync(pkgPath)) continue;
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { name: string; exports: Record<string, unknown> };
    const jsExports: Array<[string, string]> = [];
    for (const [sub, value] of Object.entries(pkg.exports)) {
      if (value === null || typeof value !== 'object') continue;
      const imp = (value as Record<string, unknown>).import;
      const m = typeof imp === 'string' ? /^\.\/dist\/(.+)\.mjs$/.exec(imp) : null;
      if (m) jsExports.push([sub, m[1]!]);
    }
    out.push({ family: f.name, dir, name: pkg.name, jsExports });
  }
  return out;
}

function firstErrorLine(stderr: string): string {
  return stderr.split('\n').find((l) => /Error/.test(l)) ?? stderr.split('\n')[0] ?? '';
}

function specOf(l: Leaf, sub: string): string {
  return `${l.name}${sub === '.' ? '' : sub.slice(1)}`;
}

describe('REACT-LEAF-SSR — React leaves load without a bundler', () => {
  it('every React leaf loads in plain Node by package name, in both formats', () => {
    const all = leafDirs();
    expect(all.length).toBe(30);
    const failures: string[] = [];
    for (const l of all) {
      const specs = l.jsExports.map(([sub, stem]) => ({ spec: specOf(l, sub), stem }));
      const esmScript = [
        `const specs = ${JSON.stringify(specs.map((s) => s.spec))};`,
        'for (const s of specs) {',
        '  console.log("RESOLVED " + import.meta.resolve(s));',
        '  await import(s);',
        '}',
      ].join('\n');
      const cjsScript = [
        `const specs = ${JSON.stringify(specs.map((s) => s.spec))};`,
        'for (const s of specs) {',
        '  console.log("RESOLVED " + require.resolve(s));',
        '  require(s);',
        '}',
      ].join('\n');
      const runs: Array<{ format: 'esm' | 'cjs'; ext: string; r: ReturnType<typeof spawnSync> }> = [
        {
          format: 'esm',
          ext: 'mjs',
          r: spawnSync(process.execPath, ['--input-type=module', '-e', esmScript], { cwd: l.dir, encoding: 'utf8', timeout: 60000 }),
        },
        {
          format: 'cjs',
          ext: 'cjs',
          r: spawnSync(process.execPath, ['-e', cjsScript], { cwd: l.dir, encoding: 'utf8', timeout: 60000 }),
        },
      ];
      for (const { format, ext, r } of runs) {
        const stderr = String(r.stderr);
        if (r.status !== 0) {
          failures.push(`${l.family} (${format}): ${firstErrorLine(stderr)}`);
          continue;
        }
        const resolved = String(r.stdout)
          .split('\n')
          .filter((line) => line.startsWith('RESOLVED '))
          .map((line) => line.slice('RESOLVED '.length));
        specs.forEach(({ spec, stem }, i) => {
          const got = resolved[i] ?? '(nothing)';
          const want = `/dist/${stem}.${ext}`;
          const gotPath = got.startsWith('file:') ? fileURLToPath(got) : got;
          if (!gotPath.endsWith(want)) failures.push(`${l.family} (${format}) ${spec}: resolved ${got}, expected to end with ${want}`);
        });
      }
    }
    expect(failures, `React leaf load failures (${failures.length}):\n${failures.join('\n')}`).toEqual([]);
  }, 900000);

  const component = [
    "const items = [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }];",
    'process.stdout.write(renderToString(createElement(SortableList, { items })));',
  ];

  it('SortableList: renders to a string in plain Node (import)', () => {
    const script = [
      "import { createElement } from 'react';",
      "import { renderToString } from 'react-dom/server';",
      "import { SortableList } from '@rozie-ui/sortable-list-react';",
      ...component,
    ].join('\n');
    const r = spawnSync(process.execPath, ['--import', HOOK, '--input-type=module', '-e', script], {
      cwd: SORTABLE_DIR,
      encoding: 'utf8',
      timeout: 60000,
    });
    expect(r.status, `render failed:\n${r.stderr}`).toBe(0);
    expect(r.stdout).toContain('rozie-sortable-list');
  });

  it('SortableList: renders to a string in plain Node (require)', () => {
    const script = [
      "const { createElement } = require('react');",
      "const { renderToString } = require('react-dom/server');",
      "const { SortableList } = require('@rozie-ui/sortable-list-react');",
      ...component,
    ].join('\n');
    const r = spawnSync(process.execPath, ['--import', HOOK, '-e', script], {
      cwd: SORTABLE_DIR,
      encoding: 'utf8',
      timeout: 60000,
    });
    expect(r.status, `render failed:\n${r.stderr}`).toBe(0);
    expect(r.stdout).toContain('rozie-sortable-list');
  });

  // Measured 2026-12-18 (D-C): both components are forwardRef/memo wrappers, typeof "object".
  const viteRows: Array<{ pkg: string; exportName: string; kinds: string[] }> = [
    { pkg: '@rozie-ui/sortable-list-react', exportName: 'SortableList', kinds: ['object'] },
    { pkg: '@rozie-ui/fullcalendar-react', exportName: 'FullCalendar', kinds: ['object'] },
  ];
  for (const row of viteRows) {
    it(`${row.exportName}: Vite SSR loads the Node entry when the leaf is externalized`, async () => {
      const leafRequire = createRequire(join(UI_DIR, 'sortable-list/packages/vue/package.json'));
      const { createServer } = (await import(pathToFileURL(leafRequire.resolve('vite')).href)) as typeof import('vite');
      const VIRTUAL = 'virtual:rozie-react-ssr-probe';
      const server = await createServer({
        root: HERE,
        configFile: false,
        logLevel: 'silent',
        appType: 'custom',
        server: { middlewareMode: true, hmr: false, ws: false },
        // The bundler entry would crash on its CSS import here (Node cannot load .css), so
        // success proves Vite handed the Node entry to Node.
        ssr: { external: [row.pkg] },
        plugins: [
          {
            name: 'rozie-react-ssr-probe',
            resolveId(id: string) {
              return id === VIRTUAL ? `\0${VIRTUAL}` : null;
            },
            load(id: string) {
              if (id !== `\0${VIRTUAL}`) return null;
              return [
                `import { ${row.exportName} } from '${row.pkg}';`,
                `export const kind = typeof ${row.exportName};`,
              ].join('\n');
            },
          },
        ],
      });
      try {
        const mod = (await server.ssrLoadModule(VIRTUAL)) as { kind: string };
        expect(row.kinds, `${row.exportName} is a ${mod.kind}`).toContain(mod.kind);
      } finally {
        await server.close();
      }
    }, 120000);
  }
});
