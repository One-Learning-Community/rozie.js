/**
 * VUE-LEAF-CSS-DELIVERY — a real bundler turns a leaf's CSS into a CSS asset
 * (quick task 261217-4fe, bug #2).
 *
 * A scratch consumer, living inside this package so it resolves
 * `@rozie-ui/sortable-list-vue` by bare name exactly as an app does, is built
 * with a programmatic Vite build (the leaves' own Vite). The build must emit a
 * CSS asset holding the leaf's rules and no JS that creates a style element: a
 * strict `style-src` policy then never has anything to refuse. This also proves
 * the package.json `sideEffects` field keeps the leaf's `import "./style.css"`.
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

describe('VUE-LEAF-CSS-DELIVERY — a consumer build extracts the leaf CSS', () => {
  it('emits a CSS asset with .rozie-sortable-aria-live and no JS that creates a style element', async () => {
    const { build } = (await import(pathToFileURL(leafRequire.resolve('vite')).href)) as typeof import('vite');
    // Inside this package so node resolution finds node_modules/@rozie-ui/sortable-list-vue.
    const root = mkdtempSync(join(HERE, '.css-delivery-'));
    try {
      mkdirSync(join(root, 'out'));
      writeFileSync(
        join(root, 'main.ts'),
        [
          "import { createApp, h } from 'vue';",
          "import { SortableList } from '@rozie-ui/sortable-list-vue';",
          "createApp({ render: () => h(SortableList, { items: [] }) }).mount(document.body);",
          '',
        ].join('\n'),
        'utf8',
      );
      await build({
        root,
        configFile: false,
        logLevel: 'silent',
        build: {
          outDir: join(root, 'out'),
          emptyOutDir: true,
          minify: false,
          rollupOptions: { input: join(root, 'main.ts') },
        },
      });
      const files = walk(join(root, 'out'));
      const css = files.filter((f) => f.endsWith('.css'));
      const js = files.filter((f) => /\.(js|mjs)$/.test(f));
      expect(css.length, `no CSS asset emitted; files: ${files.join(', ')}`).toBeGreaterThan(0);
      expect(css.map((f) => readFileSync(f, 'utf8')).join('\n')).toContain('.rozie-sortable-aria-live');
      const styleCreators = js.filter((f) => /createElement\(\s*["'`]style["'`]\s*\)/.test(readFileSync(f, 'utf8')));
      expect(styleCreators, `JS that creates a <style> element: ${styleCreators.join(', ')}`).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 120000);
});
