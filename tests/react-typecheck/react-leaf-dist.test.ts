/**
 * REACT-LEAF-DIST — the published shape of every @rozie-ui React leaf's dist
 * (quick task 261218-9ox, D-A). Scans all 30 leaves; needs them built (turbo builds them
 * before this package's tests: they are devDependencies).
 *
 * The dual entry. For every JS entry N a leaf ships three wrappers and one shared core:
 *
 *   dist/<N>.bundler.mjs  `module` condition: `import "./<File>.css"` per CSS file, then
 *                         re-exports the core. Bundlers extract the CSS as before.
 *   dist/<N>.mjs          `import` condition: one adopter prelude per CSS file (the source CSS
 *                         byte for byte), then re-exports the core. No CSS import.
 *   dist/<N>.cjs          `require` condition: the same preludes, then requires the core.
 *   dist/core.mjs / core.cjs (index) and dist/<N>.core.mjs / .cjs: the component code with
 *                         every relative CSS statement stripped.
 *
 * The wrappers are produced by the shared builders in packages/ui/leaf-css-prelude.mjs and
 * packages/ui/react-leaf-build.mjs; this test recomputes them from the leaf's src CSS and
 * compares text exactly, so any drift in the generator or in a leaf is caught.
 *
 * FullCalendar (D-C, plan 03). fullcalendar's three ENGINE stylesheets (bare specifiers
 * `fullcalendar/skeleton.css`, `.../theme.css`, `.../palette.css`) are imported by the bundler
 * entry only, after the leaf's own `./FullCalendar.css`, in source order. No core, chunk or
 * Node entry carries a `.css` specifier, so nothing under dist except a bundler entry may
 * reference one. They are NOT embedded in the Node entry or in style.css: FullCalendar 7's
 * class names are build-hashed and differ between 7.1.5 and 7.2.0 (inside the `^7.1` peer
 * range), so only the consumer's own install can match its JavaScript.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const UI_DIR = join(ROOT, 'packages/ui');

const prelude = (await import(pathToFileURL(join(UI_DIR, 'leaf-css-prelude.mjs')).href)) as {
  bundlerEntry(o: { cssSpecifiers: string[]; core: string; hasDefault: boolean }): string;
  nodeEsmEntry(o: { preludes: string[]; core: string; hasDefault: boolean }): string;
  nodeCjsEntry(o: { preludes: string[]; core: string }): string;
  coreFileName(entryFile: string): string;
};
const { reactLeafCssPrelude } = (await import(pathToFileURL(join(UI_DIR, 'react-leaf-build.mjs')).href)) as {
  reactLeafCssPrelude(key: string, css: string): string;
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
  src: string;
  name: string;
  version: string;
  /** `./X.css` files imported by src/*.ts(x) (top level only), as bare file names. */
  sourceCss: string[];
}

function leaves(): Leaf[] {
  const out: Leaf[] = [];
  for (const f of readdirSync(UI_DIR, { withFileTypes: true })) {
    if (!f.isDirectory()) continue;
    const dir = join(UI_DIR, f.name, 'packages', 'react');
    const pkgPath = join(dir, 'package.json');
    if (!existsSync(pkgPath)) continue;
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { name: string; version: string };
    const src = join(dir, 'src');
    const sourceCss = new Set<string>();
    for (const e of readdirSync(src, { withFileTypes: true })) {
      if (!e.isFile() || !/\.(ts|tsx)$/.test(e.name)) continue;
      const text = readFileSync(join(src, e.name), 'utf8');
      for (const m of text.matchAll(/^import\s+['"]\.\/([^'"/]+\.css)['"]/gm)) sourceCss.add(m[1]!);
    }
    out.push({ family: f.name, dir, dist: join(dir, 'dist'), src, name: pkg.name, version: pkg.version, sourceCss: [...sourceCss] });
  }
  return out;
}

const read = (p: string): string => readFileSync(p, 'utf8');

/** Entry stems that have a bundler entry in dist (every entry chunk, exported or not). */
function entryStems(l: Leaf): string[] {
  if (!existsSync(l.dist)) return [];
  return readdirSync(l.dist)
    .filter((f) => f.endsWith('.bundler.mjs'))
    .map((f) => f.slice(0, -'.bundler.mjs'.length))
    .sort();
}

function walk(dir: string, acc: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

const normalise = (css: string): string => css.replace(/\n*$/, '\n');

describe('REACT-LEAF-DIST — published dist shape of the React leaves', () => {
  const all = leaves();

  it('finds 30 leaves, 29 of them with CSS', () => {
    expect(all.length).toBe(30);
    expect(all.filter((l) => l.sourceCss.length > 0).length).toBe(29);
  });

  it('every entry has a bundler entry, a Node ESM entry and a Node CJS entry equal to the shared builders', () => {
    const failures: string[] = [];
    for (const l of all) {
      const stems = entryStems(l);
      if (!stems.includes('index')) {
        failures.push(`${l.family}: no dist/index.bundler.mjs`);
        continue;
      }
      const reached = new Set<string>();
      for (const n of stems) {
        const bundlerPath = join(l.dist, `${n}.bundler.mjs`);
        const bundler = read(bundlerPath);
        // Every `import "<spec>";` line of the bundler entry: relative specs (./X.css) are the
        // leaf's own CSS and drive the adopter preludes; bare specs are engine stylesheets.
        const importSpecs = [...bundler.matchAll(/^import "([^"]+\.css)";$/gm)].map((m) => m[1]!);
        const cssList = importSpecs.filter((x) => x.startsWith('./')).map((x) => x.slice(2));
        const bareList = importSpecs.filter((x) => !x.startsWith('./'));
        const wantBare = l.family === 'fullcalendar' ? FULLCALENDAR_ENGINE_CSS : [];
        if (JSON.stringify(bareList) !== JSON.stringify(wantBare)) {
          failures.push(`${l.family} ${n}.bundler.mjs: bare CSS specifiers ${JSON.stringify(bareList)}, expected ${JSON.stringify(wantBare)}`);
        }
        // Own CSS first, then the engine's, so the cascade is what the original bundle had.
        if (JSON.stringify(importSpecs) !== JSON.stringify([...cssList.map((x) => `./${x}`), ...bareList])) {
          failures.push(`${l.family} ${n}.bundler.mjs: a bare engine stylesheet comes before the leaf's own CSS`);
        }
        for (const x of cssList) {
          reached.add(x);
          const distCss = join(l.dist, x);
          const srcCss = join(l.src, x);
          if (!existsSync(distCss)) failures.push(`${l.family} ${n}: dist/${x} missing`);
          else if (!existsSync(srcCss) || read(distCss) !== read(srcCss)) failures.push(`${l.family}: dist/${x} differs from src/${x}`);
        }
        const coreMjs = prelude.coreFileName(`${n}.mjs`);
        const coreCjs = prelude.coreFileName(`${n}.cjs`);
        const hasDefault = bundler.includes(`export { default } from "./${coreMjs}";`);
        const preludes = cssList.map((x) => reactLeafCssPrelude(`${l.name}@${l.version}/${x}`, read(join(l.src, x))));
        const wantBundler = prelude.bundlerEntry({ cssSpecifiers: [...cssList.map((x) => `./${x}`), ...bareList], core: coreMjs, hasDefault });
        const wantEsm = prelude.nodeEsmEntry({ preludes, core: coreMjs, hasDefault });
        if (bundler !== wantBundler) failures.push(`${l.family} ${n}.bundler.mjs differs from bundlerEntry()`);
        const esm = existsSync(join(l.dist, `${n}.mjs`)) ? read(join(l.dist, `${n}.mjs`)) : '(missing)';
        if (esm !== wantEsm) failures.push(`${l.family} ${n}.mjs differs from nodeEsmEntry()`);
        // The CommonJS module graph can differ from the ESM one (codemirror's languages.cjs
        // requires index.cjs, the component, where languages.mjs imports nothing local), and the
        // CSS an entry adopts follows its own graph. So the CJS CSS list is read from the file's
        // adopter keys, must contain the ESM list and stay inside the leaf's source CSS, and the
        // whole file must then equal nodeCjsEntry() on exactly that list.
        const cjs = existsSync(join(l.dist, `${n}.cjs`)) ? read(join(l.dist, `${n}.cjs`)) : '(missing)';
        const keyPrefix = `${l.name}@${l.version}/`;
        const cjsCss = [...cjs.matchAll(/^\}\)\((".*?"), /gm)]
          .map((m) => JSON.parse(m[1]!) as string)
          .filter((k) => k.startsWith(keyPrefix))
          .map((k) => k.slice(keyPrefix.length));
        for (const x of cssList) if (!cjsCss.includes(x)) failures.push(`${l.family} ${n}.cjs does not adopt ${x}`);
        for (const x of cjsCss) if (!l.sourceCss.includes(x)) failures.push(`${l.family} ${n}.cjs adopts ${x}, which src does not import`);
        const cjsPreludes = cjsCss.map((x) => reactLeafCssPrelude(`${l.name}@${l.version}/${x}`, read(join(l.src, x))));
        const wantCjs = prelude.nodeCjsEntry({ preludes: cjsPreludes, core: coreCjs });
        if (cjs !== wantCjs) failures.push(`${l.family} ${n}.cjs differs from nodeCjsEntry()`);
        for (const core of [coreMjs, coreCjs]) {
          if (!existsSync(join(l.dist, core))) failures.push(`${l.family}: dist/${core} missing`);
        }
      }
      // Every leaf CSS file reaches a bundler entry (nothing is stranded in a core).
      for (const x of l.sourceCss) {
        if (!reached.has(x)) failures.push(`${l.family}: src imports ./${x} but no bundler entry does`);
      }
      for (const x of reached) {
        if (!l.sourceCss.includes(x)) failures.push(`${l.family}: a bundler entry imports ./${x} which src does not`);
      }
    }
    expect(failures, `entry wrapper failures (${failures.length}):\n${failures.join('\n')}`).toEqual([]);
  });

  it('the shared cores and chunks carry no CSS import, adopter or style element (fullcalendar included)', () => {
    const failures: string[] = [];
    for (const l of all) {
      if (!existsSync(l.dist)) {
        failures.push(`${l.family}: no dist`);
        continue;
      }
      const stems = new Set(entryStems(l));
      if (stems.size === 0) failures.push(`${l.family}: no bundler entries, so nothing to separate from the cores`);
      const isWrapper = (f: string): boolean => {
        for (const n of stems) if (f === `${n}.mjs` || f === `${n}.cjs` || f === `${n}.bundler.mjs`) return true;
        return false;
      };
      for (const f of readdirSync(l.dist)) {
        if (!/\.(mjs|cjs)$/.test(f) || /\.d\.[cm]ts$/.test(f) || isWrapper(f)) continue;
        const text = read(join(l.dist, f));
        const specs = [...text.matchAll(/["']([^"']+\.css)["']/g)].map((m) => m[1]!);
        if (specs.length > 0) failures.push(`${l.family} ${f}: CSS specifier ${specs.join(', ')}`);
        if (text.includes('rozie.react-leaf-css')) failures.push(`${l.family} ${f}: contains the adopter registry`);
        if (/createElement\(["']style["']\)/.test(text)) failures.push(`${l.family} ${f}: creates a style element`);
      }
    }
    expect(failures, `core/chunk failures (${failures.length}):\n${failures.join('\n')}`).toEqual([]);
  });

  it('fullcalendar: the engine CSS is not embedded in the Node entries or style.css', () => {
    const l = all.find((x) => x.family === 'fullcalendar')!;
    const failures: string[] = [];
    // FullCalendar 7 build-hashes its class names (`.fc-classic-n5m`), and they differ between
    // 7.1.5 and 7.2.0 inside the ^7.1 peer range: a copy embedded at build time would silently
    // mis-style a consumer on another release, so only the bundler entry imports them.
    for (const f of ['index.mjs', 'index.cjs']) {
      const text = read(join(l.dist, f));
      if (/fullcalendar\/[^"']*\.css/.test(text)) failures.push(`${f}: names a fullcalendar/ stylesheet specifier`);
      if (text.includes('.fc-classic-')) failures.push(`${f}: embeds engine theme rules (.fc-classic-)`);
    }
    if (read(join(l.dist, 'style.css')).includes('.fc-classic-')) failures.push('style.css embeds engine theme rules (.fc-classic-)');
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('no dist file contains the absolute repo root', () => {
    const failures: string[] = [];
    for (const l of all) {
      if (!existsSync(l.dist)) continue;
      for (const p of walk(l.dist)) {
        if (read(p).includes(ROOT)) failures.push(`${l.family}: ${p.slice(l.dist.length + 1)} contains ${ROOT}`);
      }
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('dist/style.css holds every CSS text of the leaf; captcha gets a comment-only file', () => {
    const failures: string[] = [];
    for (const l of all) {
      const stylePath = join(l.dist, 'style.css');
      if (!existsSync(stylePath)) {
        failures.push(`${l.family}: dist/style.css missing`);
        continue;
      }
      const style = read(stylePath);
      if (l.sourceCss.length === 0) {
        if (style.replace(/\/\*[\s\S]*?\*\//g, '').trim() !== '') failures.push(`${l.family}: style.css is not comment-only`);
        continue;
      }
      const texts = l.sourceCss.map((x) => normalise(read(join(l.src, x))));
      const total = texts.reduce((n, t) => n + t.length, 0);
      if (style.length !== total) failures.push(`${l.family}: style.css length ${style.length}, expected ${total}`);
      for (const [i, t] of texts.entries()) {
        if (!style.includes(t)) failures.push(`${l.family}: style.css lacks ${l.sourceCss[i]}`);
      }
    }
    expect(failures, `style.css failures (${failures.length}):\n${failures.join('\n')}`).toEqual([]);
  });
});
