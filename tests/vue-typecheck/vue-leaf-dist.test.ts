/**
 * VUE-LEAF-DIST — the published shape of every @rozie-ui Vue leaf's dist
 * (quick tasks 261217-4fe bugs #2 and #3, revised by 261218-8gr and 261218-9ox). Scans all
 * 30 leaves; needs them built (turbo builds them before this package's tests: they are
 * devDependencies).
 *
 * CSS delivery: the dual entry (261218-9ox, D-A). A leaf ships three JS files:
 *
 *   dist/core.mjs          the component code, no CSS import of the leaf's own, no adopter.
 *   dist/index.bundler.mjs `module` condition: `import "./style.css"`, then re-exports the core.
 *                          Bundlers (Vite, Nuxt, webpack, esbuild, Rollup) take it, so the CSS is
 *                          extracted into a stylesheet and server-rendered pages include it.
 *   dist/index.mjs         `import` / `default` condition: the vueLeafCssPrelude (adopted
 *                          constructable stylesheet, a no-op without a document), then
 *                          re-exports the core. Plain Node, Vite's externalized SSR and Vitest
 *                          take it; it has no `.css` import, which Node cannot load
 *                          (vue-leaf-ssr.test.ts).
 *
 * The two entries are produced by the shared builders in packages/ui/leaf-css-prelude.mjs;
 * this test recomputes them and compares text exactly. exports["."] key order matters: `module`
 * must precede `import` or bundlers would pick the adopter. `sideEffects` is never false and,
 * when an array, names the CSS globs and both entry files. Only dist/index.mjs may create a
 * style element (the prelude's fallback where constructable sheets are missing).
 *
 * FullCalendar (D-C, plan 03). fullcalendar-vue's three ENGINE stylesheets (bare specifiers
 * `fullcalendar/skeleton.css`, `.../theme.css`, `.../palette.css`) are imported by
 * dist/index.bundler.mjs only, after `./style.css`, in source order; the core and the Node
 * entry carry no `.css` import. They are NOT embedded: FullCalendar 7's class names are
 * build-hashed and differ between 7.1.5 and 7.2.0 (inside the `^7.1` peer range), so only the
 * consumer's own install can match its JavaScript.
 *
 * Bug #3: dist/index.d.ts re-exported './X.vue' while dist only held X.vue.d.ts.
 * Now the declarations are X.d.ts and the barrel re-exports './X.js'.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const UI_DIR = resolve(HERE, '../../packages/ui');
const { vueLeafCssPrelude } = (await import(pathToFileURL(join(UI_DIR, 'vue-leaf-build.mjs')).href)) as {
  vueLeafCssPrelude: (key: string, css: string) => string;
};
const { bundlerEntry, nodeEsmEntry } = (await import(pathToFileURL(join(UI_DIR, 'leaf-css-prelude.mjs')).href)) as {
  bundlerEntry(o: { cssSpecifiers: string[]; core: string; hasDefault: boolean }): string;
  nodeEsmEntry(o: { preludes: string[]; core: string; hasDefault: boolean }): string;
};

/** The three FullCalendar ENGINE stylesheets, in the order the bundler entry imports them (source order). */
const FULLCALENDAR_ENGINE_CSS = [
  'fullcalendar/skeleton.css',
  'fullcalendar/themes/classic/theme.css',
  'fullcalendar/themes/classic/palette.css',
];

interface Leaf {
  family: string;
  dir: string;
  dist: string;
  pkg: Record<string, unknown>;
}

function leaves(): Leaf[] {
  const out: Leaf[] = [];
  for (const f of readdirSync(UI_DIR, { withFileTypes: true })) {
    if (!f.isDirectory()) continue;
    const dir = join(UI_DIR, f.name, 'packages', 'vue');
    const pkgPath = join(dir, 'package.json');
    if (!existsSync(pkgPath)) continue;
    out.push({ family: f.name, dir, dist: join(dir, 'dist'), pkg: JSON.parse(readFileSync(pkgPath, 'utf8')) });
  }
  return out;
}

function walk(dir: string, pred: (p: string) => boolean, acc: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, pred, acc);
    else if (pred(p)) acc.push(p);
  }
  return acc;
}

/** Relative specifiers in a declaration file: `from '...'`, `import('...')`, bare `import '...'`. */
function relativeSpecifiers(source: string): string[] {
  const re = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]*)\1/g;
  const specs: string[] = [];
  for (let m = re.exec(source); m; m = re.exec(source)) specs.push(m[2]!);
  return specs;
}

/** Does a relative declaration specifier resolve to an existing .d.ts file? */
function resolvesToDeclaration(fromFile: string, spec: string): boolean {
  const base = resolve(dirname(fromFile), spec);
  if (spec.endsWith('.js')) return existsSync(base.slice(0, -3) + '.d.ts');
  if (spec.endsWith('.mjs')) return existsSync(base.slice(0, -4) + '.d.mts');
  if (spec.endsWith('.vue')) return false; // never: vue-tsc under NodeNext cannot resolve it
  return existsSync(base + '.d.ts') || existsSync(join(base, 'index.d.ts'));
}

describe('VUE-LEAF-DIST — all 30 @rozie-ui Vue leaves', () => {
  const all = leaves();

  it('finds every Vue leaf', () => {
    expect(all.length).toBe(30);
  });

  it('every leaf is built (dist/index.mjs exists)', () => {
    const missing = all.filter((l) => !existsSync(join(l.dist, 'index.mjs'))).map((l) => l.family);
    expect(missing, `leaves without dist/index.mjs: ${missing.join(', ')}`).toEqual([]);
  });

  it('dist/style.css exists and is non-empty', () => {
    const bad = all
      .filter((l) => !existsSync(join(l.dist, 'style.css')) || statSync(join(l.dist, 'style.css')).size === 0)
      .map((l) => l.family);
    expect(bad, `leaves without a non-empty dist/style.css: ${bad.join(', ')}`).toEqual([]);
  });

  const isCommentOnly = (css: string): boolean => css.replace(/\/\*[\s\S]*?\*\//g, '').trim() === '';

  it('dist/core.mjs, dist/index.mjs (Node) and dist/index.bundler.mjs equal the shared builders', () => {
    const bad: string[] = [];
    for (const l of all) {
      const corePath = join(l.dist, 'core.mjs');
      const bundlerPath = join(l.dist, 'index.bundler.mjs');
      if (!existsSync(corePath)) bad.push(`${l.family}: dist/core.mjs missing`);
      if (!existsSync(bundlerPath)) {
        bad.push(`${l.family}: dist/index.bundler.mjs missing`);
        continue;
      }
      const css = readFileSync(join(l.dist, 'style.css'), 'utf8');
      const commentOnly = isCommentOnly(css);
      const bundler = readFileSync(bundlerPath, 'utf8');
      const hasDefault = bundler.includes('export { default } from "./core.mjs";');
      const key = `${l.pkg.name as string}@${l.pkg.version as string}`;
      const engine = l.family === 'fullcalendar' ? FULLCALENDAR_ENGINE_CSS : [];
      const wantBundler = bundlerEntry({ cssSpecifiers: [...(commentOnly ? [] : ['./style.css']), ...engine], core: 'core.mjs', hasDefault });
      const wantNode = nodeEsmEntry({ preludes: commentOnly ? [] : [vueLeafCssPrelude(key, css)], core: 'core.mjs', hasDefault });
      if (bundler !== wantBundler) bad.push(`${l.family}: dist/index.bundler.mjs differs from bundlerEntry()`);
      const node = readFileSync(join(l.dist, 'index.mjs'), 'utf8');
      if (node !== wantNode) bad.push(`${l.family}: dist/index.mjs differs from nodeEsmEntry() for ${key}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('only dist/index.bundler.mjs imports a .css file (fullcalendar included)', () => {
    const bad: string[] = [];
    for (const l of all) {
      for (const f of walk(l.dist, (p) => /\.(mjs|js|cjs)$/.test(p))) {
        const rel = f.slice(l.dist.length + 1);
        const body = readFileSync(f, 'utf8');
        // The adopter's embedded CSS string can never match: only import statements are scanned.
        const specs: string[] = [];
        const re = /\bimport\s*(?:\(\s*)?(?:[\w*${},\s]+?\s+from\s*)?(['"])([^'"]+\.css)\1/g;
        for (let m = re.exec(body); m; m = re.exec(body)) specs.push(m[2]!);
        if (rel === 'index.bundler.mjs') continue; // covered by the exact-text test above
        if (specs.length) bad.push(`${l.family}: ${rel} imports ${specs.join(', ')}`);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('fullcalendar: the engine CSS is not embedded in dist/index.mjs or style.css', () => {
    const l = all.find((x) => x.family === 'fullcalendar')!;
    const bad: string[] = [];
    // FullCalendar 7 build-hashes its class names (`.fc-classic-n5m`), and they differ between
    // 7.1.5 and 7.2.0 inside the ^7.1 peer range: only the bundler entry imports the engine CSS.
    const node = readFileSync(join(l.dist, 'index.mjs'), 'utf8');
    if (/fullcalendar\/[^"']*\.css/.test(node)) bad.push('index.mjs names a fullcalendar/ stylesheet specifier');
    if (node.includes('.fc-classic-')) bad.push('index.mjs embeds engine theme rules (.fc-classic-)');
    if (readFileSync(join(l.dist, 'style.css'), 'utf8').includes('.fc-classic-')) bad.push('style.css embeds engine theme rules (.fc-classic-)');
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('only dist/index.mjs creates a style element, once per prelude', () => {
    const bad: string[] = [];
    for (const l of all) {
      const css = readFileSync(join(l.dist, 'style.css'), 'utf8');
      const expected = isCommentOnly(css) ? 0 : 1;
      for (const f of walk(l.dist, (p) => /\.(mjs|js|cjs)$/.test(p))) {
        const src = readFileSync(f, 'utf8');
        const n = (src.match(/createElement\(\s*["'`]style["'`]\s*\)/g) ?? []).length;
        const want = f === join(l.dist, 'index.mjs') ? expected : 0;
        if (n !== want) bad.push(`${l.family}: ${f.slice(l.dist.length + 1)} creates ${n} style element(s), expected ${want}`);
      }
    }
    expect(bad, `dist scripts that create a <style> element unexpectedly:\n${bad.join('\n')}`).toEqual([]);
  });

  it('no dist file name ends in .vue.d.ts', () => {
    const bad: string[] = [];
    for (const l of all) {
      for (const f of walk(l.dist, (p) => p.endsWith('.vue.d.ts'))) bad.push(`${l.family}: ${f.slice(l.dist.length + 1)}`);
    }
    expect(bad, `declaration files still named *.vue.d.ts:\n${bad.join('\n')}`).toEqual([]);
  });

  it('every relative specifier in dist/**/*.d.ts resolves to an existing declaration file', () => {
    const bad: string[] = [];
    for (const l of all) {
      for (const f of walk(l.dist, (p) => p.endsWith('.d.ts'))) {
        for (const spec of relativeSpecifiers(readFileSync(f, 'utf8'))) {
          if (!resolvesToDeclaration(f, spec)) bad.push(`${l.family}: ${f.slice(l.dist.length + 1)} -> ${spec}`);
        }
      }
    }
    expect(bad, `unresolvable relative specifiers in declarations (${bad.length}):\n${bad.slice(0, 40).join('\n')}`).toEqual([]);
  });

  it('exports["."] is types, module, import, default in that order; sideEffects keeps the CSS and both entry files', () => {
    const bad: string[] = [];
    for (const l of all) {
      const exp = l.pkg.exports as Record<string, unknown> | undefined;
      const dot = exp?.['.'] as Record<string, unknown> | undefined;
      const keys = Object.keys(dot ?? {});
      if (JSON.stringify(keys) !== JSON.stringify(['types', 'module', 'import', 'default'])) {
        bad.push(`${l.family}: exports["."] keys are ${JSON.stringify(keys)}`);
      } else {
        if (dot!.module !== './dist/index.bundler.mjs') bad.push(`${l.family}: module is ${String(dot!.module)}`);
        if (dot!.import !== './dist/index.mjs' || dot!.default !== './dist/index.mjs') {
          bad.push(`${l.family}: import/default are ${String(dot!.import)} / ${String(dot!.default)}`);
        }
      }
      const se = l.pkg.sideEffects;
      if (se === false) bad.push(`${l.family}: sideEffects is false (a bundler would drop an explicit ./style.css import and the bundler entry's CSS import)`);
      else if (Array.isArray(se)) {
        for (const want of ['*.css', '**/*.css', './dist/index.mjs', './dist/index.bundler.mjs']) {
          if (!se.includes(want)) bad.push(`${l.family}: sideEffects array lacks ${want} (${JSON.stringify(se)})`);
        }
      }
      if (exp?.['./style.css'] !== './dist/style.css') bad.push(`${l.family}: exports["./style.css"] is ${JSON.stringify(exp?.['./style.css'])}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
