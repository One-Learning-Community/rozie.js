/**
 * VUE-LEAF-SSR — every @rozie-ui Vue leaf loads under server rendering (quick tasks
 * 261218-8gr and 261218-9ox).
 *
 * The bug. Quick task 261217-4fe made every leaf's dist/index.mjs start with
 * `import "./style.css"`. Vite SSR externalizes node_modules packages and hands them to
 * Node, which cannot import a `.css` file: ERR_UNKNOWN_FILE_EXTENSION. The published
 * 0.3.3 leaves (CSS injected from JS) rendered fine under the same default settings, so the
 * change was a regression for every Nuxt / Vite SSR adopter.
 *
 * The dual entry (261218-9ox). exports["."] is { types, module, import, default }. Bundlers
 * take `module` (dist/index.bundler.mjs, which imports dist/style.css and so gets the CSS
 * extracted); plain Node, Vite's externalized SSR and Vitest never read `module` and take
 * `import` (dist/index.mjs: the CSS embedded and adopted as a constructable stylesheet, a
 * no-op without a document, no `.css` import). This test proves the Node side: every leaf,
 * imported by its package name from its own directory (package self-reference, which uses the
 * exports map exactly as an installed copy would), resolves to dist/index.mjs and loads.
 *
 * Pinned exception. fullcalendar-vue's dist/core.mjs also imports the three FullCalendar
 * ENGINE stylesheets (fullcalendar/skeleton.css, .../theme.css, .../palette.css). That is the
 * engine's CSS, not the leaf's, documented in docs/components/fullcalendar.md (as for the
 * React/Svelte/Solid/Lit leaves). The test pins it: it must still fail, and only on the
 * engine stylesheet, never on the leaf's own dist/style.css.
 *
 * Why the Vite probe forces `ssr.external`. A workspace-linked package is processed as
 * source by Vite (measured), which hides the bug. An installed package from npm is
 * externalized, so the probe lists it in `ssr.external` to behave like one.
 *
 * Needs every leaf built (turbo builds them before this package's tests).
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
const SORTABLE_DIR = join(UI_DIR, 'sortable-list/packages/vue');

function leafDirs(): Array<{ family: string; dir: string }> {
  const out: Array<{ family: string; dir: string }> = [];
  for (const f of readdirSync(UI_DIR, { withFileTypes: true })) {
    if (!f.isDirectory()) continue;
    const dir = join(UI_DIR, f.name, 'packages', 'vue');
    if (existsSync(join(dir, 'package.json'))) out.push({ family: f.name, dir });
  }
  return out;
}

function firstErrorLine(stderr: string): string {
  return stderr.split('\n').find((l) => /Error/.test(l)) ?? stderr.split('\n')[0] ?? '';
}

describe('VUE-LEAF-SSR — Vue leaves load without a bundler', () => {
  it('every Vue leaf loads in plain Node by package name, through dist/index.mjs', () => {
    const all = leafDirs();
    expect(all.length).toBe(30);
    const failures: string[] = [];
    for (const { family, dir } of all) {
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name: string };
      const script = [
        `const resolved = import.meta.resolve(${JSON.stringify(pkg.name)});`,
        'process.stdout.write(resolved + "\\n");',
        `await import(${JSON.stringify(pkg.name)});`,
      ].join('\n');
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
        cwd: dir,
        encoding: 'utf8',
        timeout: 60000,
      });
      const resolved = r.stdout.split('\n')[0] ?? '';
      if (!resolved.endsWith('/dist/index.mjs')) failures.push(`${family}: resolved ${resolved || '(nothing)'}, expected .../dist/index.mjs; ${firstErrorLine(r.stderr)}`);
      if (family === 'fullcalendar') {
        const ok =
          r.status !== 0 &&
          r.stderr.includes('ERR_UNKNOWN_FILE_EXTENSION') &&
          r.stderr.includes('fullcalendar/skeleton.css') &&
          !r.stderr.includes('dist/style.css');
        if (!ok) {
          failures.push(
            `fullcalendar: expected to fail ONLY on fullcalendar/skeleton.css (engine CSS, documented); update this pin if that changed. status=${r.status} ${firstErrorLine(r.stderr)}`,
          );
        }
        continue;
      }
      if (r.status !== 0) failures.push(`${family}: ${firstErrorLine(r.stderr)}`);
    }
    expect(failures, `leaves that do not load in plain Node (${failures.length}):\n${failures.join('\n')}`).toEqual([]);
  }, 600000);

  it('SortableList: renders to a string in plain Node', () => {
    const script = [
      "import { createSSRApp, h } from 'vue';",
      "import { renderToString } from 'vue/server-renderer';",
      "import { SortableList } from './dist/index.mjs';",
      "const app = createSSRApp({ render: () => h(SortableList, { items: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }] }) });",
      'process.stdout.write(await renderToString(app));',
    ].join('\n');
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: SORTABLE_DIR,
      encoding: 'utf8',
      timeout: 60000,
    });
    expect(r.status, `render failed:\n${r.stderr}`).toBe(0);
    expect(r.stdout).toContain('rozie-sortable-list');
  });

  it('SortableList: Vite SSR loads the leaf when externalized like an installed package', async () => {
    const leafRequire = createRequire(join(SORTABLE_DIR, 'package.json'));
    const { createServer } = (await import(pathToFileURL(leafRequire.resolve('vite')).href)) as typeof import('vite');
    const VIRTUAL = 'virtual:rozie-ssr-probe';
    const server = await createServer({
      root: HERE,
      configFile: false,
      logLevel: 'silent',
      appType: 'custom',
      server: { middlewareMode: true, hmr: false, ws: false },
      ssr: { external: ['@rozie-ui/sortable-list-vue'] },
      plugins: [
        {
          name: 'rozie-ssr-probe',
          resolveId(id: string) {
            return id === VIRTUAL ? `\0${VIRTUAL}` : null;
          },
          load(id: string) {
            if (id !== `\0${VIRTUAL}`) return null;
            return [
              "import { SortableList } from '@rozie-ui/sortable-list-vue';",
              'export const kind = typeof SortableList;',
            ].join('\n');
          },
        },
      ],
    });
    try {
      const mod = (await server.ssrLoadModule(VIRTUAL)) as { kind: string };
      expect(mod.kind).toBe('object');
    } finally {
      await server.close();
    }
  }, 120000);
});
