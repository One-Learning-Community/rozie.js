/**
 * VUE-LEAF-CSS-DELIVERY — what a real bundler does with a leaf's CSS
 * (quick tasks 261217-4fe bug #2, 261218-8gr, revised by 261218-9ox).
 *
 * A scratch consumer, living inside this package so it resolves
 * `@rozie-ui/sortable-list-vue` by bare name exactly as an app does, is built
 * with a programmatic Vite production build (the leaves' own Vite, default
 * minification so tree-shaking and the minifier are real). Bundlers resolve the
 * `module` export condition, which points at dist/index.bundler.mjs: that entry imports
 * dist/style.css, so the CSS is extracted into a stylesheet and server-rendered pages
 * include it. The adopter (dist/index.mjs) is for Node-side tools (vue-leaf-ssr.test.ts).
 * Next.js, Nuxt, webpack, esbuild and Rollup choose the same entry as Vite (the orchestrator
 * probe measured them); Vite stands in for them here. A probe plugin records which file the
 * `@rozie-ui/*` specifier resolved to, then the output is inspected:
 *
 *   - the resolved entry is dist/index.bundler.mjs, not the Node entry;
 *   - a CSS asset holds the leaf's rules, and no JS output carries the adopter registry
 *     (so the CSS is not delivered twice);
 *   - also importing `@rozie-ui/sortable-list-vue/style.css`: the bundler emits a CSS asset
 *     (a consumer that prefers a `<link>` or its own extraction still gets one).
 *
 * vite comes from createRequire on the sortable-list Vue leaf's package.json.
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

/** Builds a scratch consumer with the given extra imports; returns every emitted file and what `@rozie-ui/*` resolved to. */
async function buildConsumer(extraImports: string[]): Promise<Built> {
  const { build } = (await import(pathToFileURL(leafRequire.resolve('vite')).href)) as typeof import('vite');
  // Inside this package so node resolution finds node_modules/@rozie-ui/sortable-list-vue.
  const root = mkdtempSync(join(HERE, '.css-delivery-'));
  const resolved = new Map<string, string | undefined>();
  try {
    mkdirSync(join(root, 'out'));
    writeFileSync(
      join(root, 'main.ts'),
      [
        "import { createApp, h } from 'vue';",
        "import { SortableList } from '@rozie-ui/sortable-list-vue';",
        ...extraImports,
        'createApp({ render: () => h(SortableList, { items: [] }) }).mount(document.body);',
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
        rollupOptions: { input: join(root, 'main.ts') },
      },
    });
    const files = walk(join(root, 'out')).map((path) => ({ path, text: readFileSync(path, 'utf8') }));
    return { files, resolved };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('VUE-LEAF-CSS-DELIVERY — a consumer build and the leaf CSS', () => {
  it('SortableList: a Vite client build takes the bundler entry and extracts the CSS', async () => {
    const { files, resolved } = await buildConsumer([]);
    const id = resolved.get('@rozie-ui/sortable-list-vue');
    expect(id, `Vite resolved @rozie-ui/sortable-list-vue to ${String(id)}`).toMatch(/\/dist\/index\.bundler\.mjs$/);
    const css = files.filter((f) => f.path.endsWith('.css'));
    expect(css.map((f) => f.text).join('\n'), 'no CSS asset holds the leaf rules').toContain('.rozie-sortable-aria-live[data-v-');
    const js = files.filter((f) => /\.(js|mjs)$/.test(f.path)).map((f) => f.text).join('\n');
    expect(js, 'the adopter registry is in the JS although a bundler entry was resolved').not.toContain('rozie.vue-leaf-css');
  }, 120000);

  it('SortableList: an explicit ./style.css import emits a CSS asset', async () => {
    const { files } = await buildConsumer(["import '@rozie-ui/sortable-list-vue/style.css';"]);
    const css = files.filter((f) => f.path.endsWith('.css'));
    expect(css.length, `no CSS asset emitted; files: ${files.map((f) => f.path).join(', ')}`).toBeGreaterThan(0);
    expect(css.map((f) => f.text).join('\n')).toContain('.rozie-sortable-aria-live');
  }, 120000);
});
