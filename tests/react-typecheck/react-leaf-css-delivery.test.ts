/**
 * REACT-LEAF-CSS-DELIVERY — what a real bundler does with a React leaf's CSS
 * (quick task 261218-9ox, D-A).
 *
 * A scratch consumer, living inside this package so it resolves `@rozie-ui/*-react` by bare
 * name exactly as an app does, is built with a programmatic Vite production build (the
 * leaves' own Vite, default minification so tree-shaking and the minifier are real). Next.js
 * (Turbopack and webpack), webpack, esbuild and Rollup choose the same entry as Vite (the
 * orchestrator probe measured all of them); Vite stands in for them here. The probe records
 * which file `@rozie-ui/*` specifiers resolved to, then the output is inspected:
 *
 *   - the resolved entry is dist/index.bundler.mjs (the `module` condition), not the Node
 *     entry, so the bundler sees `import "./X.css"` and extracts it;
 *   - a CSS asset holds the leaf's rules, which is what keeps first-paint styles in
 *     server-rendered pages (Next.js links the extracted file in its HTML);
 *   - no JS output carries the adopter registry: the bundler entry has no adopter, so the
 *     CSS is not delivered twice;
 *   - popover-react, whose `sideEffects` is an allowlist, still keeps the bundler entry's CSS
 *     import (the allowlist names the entry files and `*.css`);
 *   - an explicit `import '@rozie-ui/sortable-list-react/style.css'` emits a CSS asset;
 *   - fullcalendar-react (D-C, plan 03): the bundler entry also imports the three FullCalendar
 *     engine stylesheets from the consumer's own install, so the CSS output carries both the
 *     leaf rules and the engine's classic-theme rules (`.fc-classic-`), which is what keeps
 *     first-paint styles in server-rendered Next.js pages.
 *
 * vite comes from createRequire on the sortable-list Vue leaf's package.json (as in
 * tests/vue-typecheck).
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const leafRequire = createRequire(join(ROOT, 'packages/ui/sortable-list/packages/vue/package.json'));

function walk(dir: string, acc: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

interface Built {
  files: Array<{ path: string; text: string }>;
  resolved: Map<string, string | undefined>;
}

/** Builds a scratch consumer that renders `component` from `pkg`, plus extra imports. */
async function buildConsumer(pkg: string, component: string, extraImports: string[] = []): Promise<Built> {
  const { build } = (await import(pathToFileURL(leafRequire.resolve('vite')).href)) as typeof import('vite');
  // Inside this package so node resolution finds node_modules/@rozie-ui/<leaf>.
  const root = mkdtempSync(join(HERE, '.css-delivery-'));
  const resolved = new Map<string, string | undefined>();
  try {
    mkdirSync(join(root, 'out'));
    writeFileSync(
      join(root, 'main.js'),
      [
        "import { createElement } from 'react';",
        "import { createRoot } from 'react-dom/client';",
        `import { ${component} } from '${pkg}';`,
        ...extraImports,
        `createRoot(document.body).render(createElement(${component}, {}));`,
        '',
      ].join('\n'),
      'utf8',
    );
    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: [
        {
          name: 'record-rozie-resolution',
          enforce: 'pre',
          async resolveId(source, importer, options) {
            if (source.startsWith('@rozie-ui/')) {
              const r = await this.resolve(source, importer, { ...options, skipSelf: true });
              resolved.set(source, r?.id);
            }
            return null;
          },
        },
      ],
      build: {
        outDir: join(root, 'out'),
        emptyOutDir: true,
        rollupOptions: { input: join(root, 'main.js') },
      },
    });
    const files = walk(join(root, 'out')).map((path) => ({ path, text: readFileSync(path, 'utf8') }));
    return { files, resolved };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function expectBundlerEntryAndCss(built: Built, pkg: string, cssFragment: string): void {
  const id = built.resolved.get(pkg);
  expect(id, `Vite resolved ${pkg} to ${String(id)}`).toMatch(/\/dist\/index\.bundler\.mjs$/);
  const css = built.files.filter((f) => f.path.endsWith('.css'));
  expect(css.map((f) => f.text).join('\n'), `no CSS asset holds ${cssFragment}`).toContain(cssFragment);
  const js = built.files.filter((f) => /\.(js|mjs)$/.test(f.path)).map((f) => f.text).join('\n');
  expect(js, 'the adopter registry is in the JS although a bundler entry was resolved').not.toContain('rozie.react-leaf-css');
}

describe('REACT-LEAF-CSS-DELIVERY — a consumer build and the leaf CSS', () => {
  it('SortableList: a Vite client build takes the bundler entry and extracts the CSS', async () => {
    const built = await buildConsumer('@rozie-ui/sortable-list-react', 'SortableList');
    expectBundlerEntryAndCss(built, '@rozie-ui/sortable-list-react', '.rozie-sortable-aria-live[data-rozie-s-');
  }, 180000);

  it('Popover: an allowlist sideEffects keeps the bundler entry\'s CSS', async () => {
    const built = await buildConsumer('@rozie-ui/popover-react', 'Popover');
    expectBundlerEntryAndCss(built, '@rozie-ui/popover-react', '.rozie-popover-floating[data-rozie-s-');
  }, 180000);

  it('FullCalendar: a Vite client build takes the bundler entry and carries the engine CSS', async () => {
    const built = await buildConsumer('@rozie-ui/fullcalendar-react', 'FullCalendar');
    expectBundlerEntryAndCss(built, '@rozie-ui/fullcalendar-react', '[data-rozie-s-');
    const css = built.files.filter((f) => f.path.endsWith('.css')).map((f) => f.text).join('\n');
    expect(css, 'no CSS asset holds the engine classic-theme rules').toContain('.fc-classic-');
  }, 180000);

  it('SortableList: an explicit ./style.css import emits a CSS asset', async () => {
    const built = await buildConsumer('@rozie-ui/sortable-list-react', 'SortableList', [
      "import '@rozie-ui/sortable-list-react/style.css';",
    ]);
    const css = built.files.filter((f) => f.path.endsWith('.css'));
    expect(css.length, `no CSS asset emitted; files: ${built.files.map((f) => f.path).join(', ')}`).toBeGreaterThan(0);
    expect(css.map((f) => f.text).join('\n')).toContain('.rozie-sortable-aria-live');
  }, 180000);
});
