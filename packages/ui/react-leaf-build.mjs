// Shared tsdown build additions for every @rozie-ui/*-react leaf (quick task 261218-9ox, D-A).
//
// The measured bug. A React leaf's component imports its stylesheet (`import "./SortableList.css"`),
// tsdown keeps that specifier verbatim (the leaf marks `/\.css$/` external and `copy`s the CSS
// into dist), and the published dist/index.mjs / index.cjs started with it. Plain Node, Vite's
// default SSR externalization (Remix / React Router on Vite, Astro, plain Vite SSR) and Vitest
// cannot load a `.css` file: ERR_UNKNOWN_FILE_EXTENSION for ESM, a SyntaxError for CommonJS.
// Next.js tolerated it because its bundler processes the import and links the extracted CSS in the
// server-rendered HTML, which is the behavior every bundler consumer must keep.
//
// The dual entry. After tsdown builds as it always did, the `rozie:react-leaf-dual-entry` plugin
// splits each entry in `generateBundle`, so exports["."] can list `types, module, import,
// require` (this key order: `module` before `import`, so every bundler matches it first and only
// plain Node falls through to `import` / `require`):
//
//   dist/<N>.bundler.mjs  `module`   `import "./X.css"` per CSS file, then re-exports the core.
//                                    Chosen (orchestrator probe, 2026-12-18) by Vite 6/8 client
//                                    and inlined SSR, Next.js 16 Turbopack and webpack (build and
//                                    dev, server and client), webpack 5 (also for require()),
//                                    esbuild (browser and node) and Rollup node-resolve.
//   dist/<N>.mjs          `import`   one adopter prelude per CSS file (the source CSS embedded),
//                                    then re-exports the core. No CSS import. Chosen by plain Node
//                                    ESM/CJS, Vite SSR externalization and Vitest.
//   dist/<N>.cjs          `require`  the same preludes, then `module.exports = require(core)`.
//   dist/core.{mjs,cjs}, dist/<N>.core.{mjs,cjs}
//                                    the component code with every relative CSS statement removed.
//
// All three entries re-export the same core, so there is one copy of the component (no
// dual-package hazard) and a bundler build never carries an adopter (no duplicate CSS).
//
// What generateBundle does, in each format build:
//   1. strips the exact relative CSS statements rolldown writes at line start (ESM
//      `import "./X.css";`, CJS `require("./X.css");`) from every JS chunk and records them per
//      chunk; any relative `.css` specifier left over (another quote style, a dynamic import)
//      is a build error, because the format drifted and the leaf would crash Node again;
//   2. writes each entry chunk's stripped code to its core file (index -> core.mjs / core.cjs,
//      any other entry N -> N.core.mjs / N.core.cjs) and rewrites every `"./<entry file>"`
//      reference in all JS chunks to the core. This matters for chartjs: its entries import each
//      other (index.mjs imports ./Chart.mjs, ./Line.mjs, ...), and a core must reach the other
//      entries' CORES, never their wrappers, or a bundler would pull an adopter in;
//   3. replaces the entry chunk's code with the Node wrapper;
//   4. in the ESM build only, emits `<N>.bundler.mjs` and `style.css`.
// An entry's CSS list is its own stripped list plus, depth-first, that of every chunk it
// statically imports, deduped in first-seen order, so the bundler entry imports exactly the CSS
// files the original bundle imported and the Node entry adopts the same set.
//
// The CSS text adopted in a Node entry is read from `src/<File>.css`, the file `copy` ships, so
// dist/<File>.css (kept where it is) and the embedded text are the same bytes. `dist/style.css`
// holds every CSS text of the package (each ending in one newline) in first-seen order from the
// index entry, for a `<link>` or an explicit `import '@rozie-ui/<leaf>-react/style.css'`; a leaf
// with no CSS (captcha) gets a comment-only file so the export never dangles.
//
// Exception (L-6). fullcalendar's ENGINE stylesheets (`import "fullcalendar/skeleton.css"`,
// theme.css, palette.css) are bare package specifiers, not relative ones: they stay in the core,
// untouched, and fullcalendar-react (like -vue) still cannot load in plain Node. The tests pin it.
//
// What stays as it was. Each leaf's `external: [/\.css$/]` and `copy` keep working: the bundler
// entry needs the CSS files in dist. `sideEffects` must never be `false`; withReactLeafDualEntry
// keeps an absent field absent (absent means every file is side-effectful; chartjs's codegen
// documents why its field is deliberately undefined: the variant modules register Chart.js
// controllers) and extends an allowlist with every entry file next to its CSS globs.
//
// Usage in a leaf's tsdown.config.ts (keep `entry` / `external` / `copy` literal: the chartjs and
// codemirror codegens patch them in place):
//
//   export default defineConfig(reactLeafConfig({ entry: [...], external: [...], copy: [...] }));
//
// Node built-ins only, like solid-leaf-build.mjs.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundlerEntry, coreFileName, leafCssPrelude, nodeCjsEntry, nodeEsmEntry } from './leaf-css-prelude.mjs';

/**
 * The adopter prelude of one React leaf CSS file: `leafCssPrelude` with the React registry
 * `Symbol.for('rozie.react-leaf-css')` (separate from the Vue leaves') and a banner that names
 * dist/style.css.
 *
 * @param {string} key `name@version/File.css` of the stylesheet
 * @param {string} css the CSS text (must contain no `@import`)
 * @returns {string}
 */
export function reactLeafCssPrelude(key, css) {
  return leafCssPrelude(
    {
      registry: 'rozie.react-leaf-css',
      banner: '/* Rozie React leaf CSS: adopted as a constructable stylesheet; dist/style.css holds the same rules. */',
    },
    key,
    css,
  );
}

const JS_FILE = /\.(mjs|cjs)$/;
const DTS_FILE = /\.d\.[cm]?ts$/;
const NO_CSS_STYLE = '/* This package ships no component CSS; the file exists so ./style.css always resolves. */\n';

const stripPatterns = {
  es: /^import "\.\/([^"/]+\.css)";\r?\n/gm,
  cjs: /^require\("\.\/([^"/]+\.css)"\);\r?\n/gm,
};

function reactLeafDualEntry() {
  return {
    name: 'rozie:react-leaf-dual-entry',
    generateBundle(options, bundle) {
      const isEsm = options.format === 'es' || options.format === 'esm';
      const isCjs = options.format === 'cjs' || options.format === 'commonjs';
      if (!isEsm && !isCjs) return;
      const files = Object.values(bundle);
      const jsChunks = files.filter((f) => f.type === 'chunk' && JS_FILE.test(f.fileName) && !DTS_FILE.test(f.fileName));
      const entries = jsChunks.filter((c) => c.isEntry);
      // A d.ts-only build pass has nothing to split.
      if (entries.length === 0) return;

      const leafDir = process.cwd();
      const pkg = JSON.parse(readFileSync(join(leafDir, 'package.json'), 'utf8'));
      const pattern = isEsm ? stripPatterns.es : stripPatterns.cjs;

      // 1. Strip the relative CSS statements, recording them per chunk.
      /** @type {Map<string, string[]>} */
      const stripped = new Map();
      for (const chunk of jsChunks) {
        const list = [];
        chunk.code = chunk.code.replace(pattern, (_m, file) => {
          list.push(file);
          return '';
        });
        const left = /["']\.{1,2}\/[^"']*\.css["']/.exec(chunk.code);
        if (left) {
          this.error(
            `react-leaf-dual-entry: ${chunk.fileName} still references ${left[0]} after the CSS statements were stripped. ` +
              'rolldown changed how it writes an external CSS import; update stripPatterns in packages/ui/react-leaf-build.mjs.',
          );
        }
        stripped.set(chunk.fileName, list);
      }

      // 2. Core file names and references.
      /** @type {Map<string, string>} */
      const coreOf = new Map();
      for (const entry of entries) {
        if (!JS_FILE.test(entry.fileName)) this.error(`react-leaf-dual-entry: unexpected entry file name ${entry.fileName}`);
        coreOf.set(entry.fileName, coreFileName(entry.fileName));
      }
      for (const chunk of jsChunks) {
        for (const core of coreOf.values()) {
          if (chunk.fileName === core) {
            this.error(`react-leaf-dual-entry: a chunk is already named ${core}, which is reserved for an entry's core.`);
          }
        }
      }
      for (const chunk of jsChunks) {
        for (const [entryFile, core] of coreOf) {
          chunk.code = chunk.code.split(`"./${entryFile}"`).join(`"./${core}"`);
        }
      }

      // CSS list per entry (own, then depth-first over static imports).
      const byName = new Map(jsChunks.map((c) => [c.fileName, c]));
      const cssListOf = (entry) => {
        const list = [];
        const seen = new Set();
        const visit = (chunk) => {
          if (seen.has(chunk.fileName)) return;
          seen.add(chunk.fileName);
          for (const x of stripped.get(chunk.fileName) ?? []) if (!list.includes(x)) list.push(x);
          for (const dyn of chunk.dynamicImports ?? []) {
            if ((stripped.get(dyn) ?? []).length > 0) {
              this.error(`react-leaf-dual-entry: ${dyn} is imported dynamically and carries CSS; a dynamic chunk's CSS cannot be hoisted into an entry.`);
            }
          }
          for (const imp of chunk.imports ?? []) {
            const next = byName.get(imp);
            if (next) visit(next);
          }
        };
        visit(entry);
        return list;
      };

      const cssText = (file) => {
        const p = join(leafDir, 'src', file);
        if (!existsSync(p)) this.error(`react-leaf-dual-entry: src/${file} is missing (the component imports ./${file}).`);
        const text = readFileSync(p, 'utf8');
        if (/@import\b/.test(text)) {
          this.error(
            `react-leaf-dual-entry: src/${file} contains @import, which CSSStyleSheet.replaceSync() silently drops. Inline it or load it another way.`,
          );
        }
        return text;
      };

      const plans = entries.map((entry) => {
        const css = cssListOf(entry);
        return {
          entry,
          css,
          core: coreOf.get(entry.fileName),
          hasDefault: (entry.exports ?? []).includes('default'),
          strippedCode: entry.code,
        };
      });

      // 3. Cores and Node wrappers.
      for (const { entry, css, core, hasDefault, strippedCode } of plans) {
        this.emitFile({ type: 'asset', fileName: core, source: strippedCode });
        const preludes = css.map((x) => reactLeafCssPrelude(`${pkg.name}@${pkg.version}/${x}`, cssText(x)));
        entry.code = isEsm
          ? nodeEsmEntry({ preludes, core, hasDefault })
          : nodeCjsEntry({ preludes, core });
      }

      // 4. Bundler entries and style.css (ESM build only).
      if (isEsm) {
        for (const { entry, css, core, hasDefault } of plans) {
          this.emitFile({
            type: 'asset',
            fileName: entry.fileName.replace(/\.mjs$/, '.bundler.mjs'),
            source: bundlerEntry({ cssSpecifiers: css.map((x) => `./${x}`), core, hasDefault }),
          });
        }
        const ordered = [];
        const rank = (p) => (p.entry.fileName === 'index.mjs' ? 0 : 1);
        for (const { css } of [...plans].sort((a, b) => rank(a) - rank(b))) {
          for (const x of css) if (!ordered.includes(x)) ordered.push(x);
        }
        this.emitFile({
          type: 'asset',
          fileName: 'style.css',
          source: ordered.length === 0 ? NO_CSS_STYLE : ordered.map((x) => cssText(x).replace(/\n*$/, '\n')).join(''),
        });
      }
    },
  };
}

/**
 * Adds the dual-entry plugin to a leaf's tsdown options.
 *
 * @param {import('tsdown').UserConfig} base the leaf's own options (entry, external, copy, ...)
 * @returns {import('tsdown').UserConfig}
 */
export function reactLeafConfig(base) {
  return { ...base, plugins: [...(base.plugins ?? []), reactLeafDualEntry()] };
}

/**
 * Gives a React leaf's package.json manifest the dual-entry shape (D-A): every export whose
 * `import` is a `./dist/<N>.mjs` becomes `{ types, module, import, require }` in that key order
 * (`module` -> `./dist/<N>.bundler.mjs`), `./style.css` is exported (appended last), the top-level
 * `module` field names the bundler entry, and an `sideEffects` allowlist gains every entry file
 * after its CSS globs. `sideEffects: false` is an error (it would let a bundler drop the CSS
 * import); an absent field stays absent. Idempotent. For the family codegens that rewrite a React
 * leaf's package.json (chartjs, codemirror), so a regen keeps the shape.
 *
 * @param {Record<string, any>} pkg a parsed package.json
 * @returns {Record<string, any>} a new manifest
 */
export function withReactLeafDualEntry(pkg) {
  if (pkg.sideEffects === false) {
    throw new Error(`withReactLeafDualEntry: ${pkg.name} has sideEffects:false, which would tree-shake the leaf's CSS import.`);
  }
  const entryFiles = [];
  const exportsMap = {};
  for (const [sub, value] of Object.entries(pkg.exports ?? {})) {
    const imp = value !== null && typeof value === 'object' ? value.import : undefined;
    const m = typeof imp === 'string' ? /^\.\/dist\/(.+)\.mjs$/.exec(imp) : null;
    if (!m) {
      if (sub !== './style.css') exportsMap[sub] = value;
      continue;
    }
    const stem = m[1];
    const next = {
      types: value.types,
      module: `./dist/${stem}.bundler.mjs`,
      import: `./dist/${stem}.mjs`,
      require: `./dist/${stem}.cjs`,
    };
    exportsMap[sub] = next;
    entryFiles.push(next.module, next.import, next.require);
  }
  exportsMap['./style.css'] = './dist/style.css';
  const out = { ...pkg, exports: exportsMap, module: './dist/index.bundler.mjs' };
  if (Array.isArray(pkg.sideEffects)) {
    const globs = pkg.sideEffects.filter((x) => typeof x === 'string' && !entryFiles.includes(x));
    out.sideEffects = [...globs, ...entryFiles];
  }
  return out;
}
