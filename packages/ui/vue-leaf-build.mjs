// Shared Vite build for every @rozie-ui/*-vue leaf.
//
// A Vue leaf compiles the raw SFC to a drop-in `dist/index.mjs` (Vite library mode +
// @vitejs/plugin-vue; tsdown cannot compile SFCs). Its `<style scoped>` CSS has been delivered
// four ways over time, and the current one is the result of three measured failures:
//
//   1. Published 0.3.3: vite-plugin-css-injected-by-js folded the CSS into the JS and injected a
//      `<style>` element at import time. A page whose Content-Security-Policy has no
//      'unsafe-inline' in `style-src` refuses that element: unstyled components plus console
//      errors (quick task 261217-4fe, bug #2).
//   2. 261217-4fe: `dist/index.mjs` started with `import "./style.css";`. Strict-CSP clean, but
//      Vite SSR externalizes node_modules packages and hands them to Node, which cannot import a
//      `.css` file: ERR_UNKNOWN_FILE_EXTENSION for every default Nuxt / Vite SSR setup, where
//      0.3.3 had rendered fine (measured 2026-12-18).
//   3. 261218-8gr: the CSS was embedded in the entry chunk and ADOPTED as a constructable
//      stylesheet for everyone. Node loaded it, but bundlers lost the extracted stylesheet: a
//      server-rendered Nuxt / Next page had no leaf CSS until JavaScript ran (a flash of unstyled
//      content that the static import of step 2 had avoided).
//   4. Now (261218-9ox, D-A): a DUAL ENTRY, the same as the React leaves (react-leaf-build.mjs).
//
// How delivery works now. package.json `exports["."]` is `{ types, module, import, default }`
// (this key order: `module` before `import`, so every bundler matches it first):
//
//   dist/index.bundler.mjs  `module`          `import "./style.css"`, then re-exports the core.
//                                             Chosen (orchestrator probe, 2026-12-18) by Vite 6/8
//                                             client and inlined SSR, Nuxt / Next.js bundling,
//                                             webpack, esbuild and Rollup node-resolve. The CSS is
//                                             extracted into a stylesheet, so server-rendered
//                                             pages include it.
//   dist/index.mjs          `import`/`default` `vueLeafCssPrelude(name@version, css)` (the shared
//                                             adopter in leaf-css-prelude.mjs), then re-exports the
//                                             core. No CSS import. Chosen by plain Node, Vite's
//                                             externalized SSR and Vitest, which never read
//                                             `module`.
//   dist/core.mjs                             the component code, shared by both entries, so there
//                                             is one copy (no dual-package hazard) and a bundler
//                                             build never carries an adopter (no duplicate CSS).
//   dist/style.css                            still written (`cssCodeSplit: false`) and exported
//                                             as `./style.css`, for a `<link>` or an explicit
//                                             `import '@rozie-ui/<family>-vue/style.css'`.
//
//   - Strict CSP: the bundler path is a same-origin stylesheet, which `style-src 'self'` allows.
//     The adopter path uses a constructable stylesheet, not governed by `style-src`, so no nonce
//     and no 'unsafe-inline' are needed; a `<style data-rozie-style="<key>">` element is created
//     only where constructable sheets are missing or adoption throws (the marker the CSP sweep
//     classifies as rozie).
//   - SSR: bundlers extract the CSS into the server HTML; the Node entry's prelude does nothing
//     without a `document`, and it has no `.css` import, so Node and default Vite SSR
//     externalization load it.
//   - Idempotency (adopter path): a registry on `globalThis[Symbol.for('rozie.vue-leaf-css')]`,
//     keyed by `name@version`, so module re-evaluation, HMR and duplicate copies never add a
//     second sheet. Changed CSS rewrites the existing sheet in place; two installed versions keep
//     two sheets.
//   - Cascade (adopter path only): adopted sheets apply after every document stylesheet. Accepted
//     (D-2 revised): the same as Solid and Lit, and close to 0.3.3, whose injected element was
//     appended late. A leaf composed by another leaf evaluates first, so its sheet comes first.
//     The bundler path is an ordinary stylesheet, placed as before 261218-8gr.
//   - `sideEffects` must never be `false`: the allowlist names the CSS globs and BOTH entry
//     files (`./dist/index.mjs`, `./dist/index.bundler.mjs`), so a bundler keeps the entry's CSS
//     import and the module-top prelude. A leaf with no `sideEffects` field keeps none (absent
//     means every file is side-effectful).
//   - Engine stylesheets (D-C, plan 03). A leaf that imports a third-party stylesheet by a bare
//     specifier (fullcalendar-vue: `fullcalendar/skeleton.css`, theme.css, palette.css) keeps
//     that import external, so the entry chunk starts with `import "fullcalendar/skeleton.css";`
//     lines. takeCssStatements removes them from the core, and the bundler entry imports them
//     after `./style.css`, in source order. Node, Vite's externalized SSR and Vitest then load
//     the leaf with no setting, and bundlers still ship the engine CSS from the consumer's own
//     install. They are NOT embedded in the Node entry or style.css: MIT licence and ~24 KB
//     would allow it, but FullCalendar 7's class names are build-hashed and differ between 7.1.5
//     and 7.2.0 (both inside the `^7.1` peer range), so only the consumer's install can match
//     its JavaScript. Without a bundler a page links the three stylesheets itself (documented).
//     A relative `.css` statement in the chunk would be a build error: Vite lib mode never
//     writes one (the leaf's own CSS is the extracted style.css asset).
//   - This build assumes ONE JS chunk (measured on all 30 leaves); the plugin errors if the
//     bundle has more, so a future split cannot silently skip the entry split.
//
// Why inline per leaf and not a `@rozie/runtime-vue` export: 13 of the 30 leaves have no
// runtime-vue dependency, and an import would add one (and a version range to keep in step) to
// each. The prelude is about 1 KB of fixed code per leaf, needs no new dependency, and stays
// idempotent through the shared registry. Reversible: it can later become an import without
// changing the public package surface.
//
// Usage in a leaf's vite.config.ts (keep `external` literal — family codegens patch it in
// place). The leaf passes `vue()` itself so `@vitejs/plugin-vue` resolves from the leaf, as
// solid-leaf-build.mjs resolves its Babel from the leaf; this shared file has no bare imports.
//
//   export default defineConfig(vueLeafConfig({ plugins: [vue()], external: [...] }));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundlerEntry, coreFileName, leafCssPrelude, nodeEsmEntry, takeCssStatements } from './leaf-css-prelude.mjs';

/**
 * The source text prepended to a leaf's entry chunk: the shared adopter
 * (packages/ui/leaf-css-prelude.mjs, also used by the React leaves) with the Vue registry
 * `Symbol.for('rozie.vue-leaf-css')` and the Vue banner. See `leafCssPrelude` for the text's
 * constraints (ES2015 syntax, no PURE annotation, `replaceSync` / `textContent` only).
 *
 * @param {string} key `name@version` of the leaf package
 * @param {string} css the leaf's extracted CSS text (must contain no `@import`)
 * @returns {string}
 */
export function vueLeafCssPrelude(key, css) {
  return leafCssPrelude(
    {
      registry: 'rozie.vue-leaf-css',
      banner: '/* Rozie Vue leaf CSS: adopted as a constructable stylesheet; dist/style.css holds the same rules. */',
    },
    key,
    css,
  );
}

/**
 * Makes the CSS contract uniform and splits the entry (D-A). Runs after Vite's own CSS plugins
 * (post-enforced `generateBundle`), when the extracted asset exists:
 *
 *   - the entry chunk's code moves to `core.mjs` (an emitted asset, byte for byte, except that
 *     bare engine-stylesheet imports are taken out of it);
 *   - `index.mjs` becomes the Node entry: the CSS prelude, then the core re-exports;
 *   - `index.bundler.mjs` is emitted: `import "./style.css"`, any engine stylesheets, then the
 *     same core re-exports.
 *
 * A leaf whose components carry no CSS at all (captcha) gets a comment-only `style.css`, no
 * prelude and no CSS import, so the `./style.css` export is never dangling and a consumer never
 * has to special-case a family. The key is `name@version` from the leaf's package.json, so two
 * installed versions of one leaf keep separate sheets while a re-evaluation of the same build
 * rewrites in place.
 */
function vueLeafDualEntry() {
  let key = '';
  return {
    name: 'rozie:vue-leaf-dual-entry',
    enforce: 'post',
    configResolved(config) {
      const pkg = JSON.parse(readFileSync(join(config.root, 'package.json'), 'utf8'));
      key = `${pkg.name}@${pkg.version}`;
    },
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((f) => f.type === 'chunk');
      if (chunks.length !== 1 || !chunks[0].isEntry) {
        this.error(
          `vue-leaf-dual-entry: expected exactly one entry chunk, found ${chunks.length} chunk(s) (${chunks.map((c) => c.fileName).join(', ')}). ` +
            'The dual entry assumes the single chunk every Vue leaf produces; extend the plugin like react-leaf-build.mjs before splitting.',
        );
      }
      const entry = chunks[0];
      const core = coreFileName(entry.fileName);
      const hasDefault = (entry.exports ?? []).includes('default');

      let hasCss = false;
      let preludes = [];
      const asset = Object.values(bundle).find((f) => f.type === 'asset' && f.fileName === 'style.css');
      if (!asset) {
        this.emitFile({
          type: 'asset',
          fileName: 'style.css',
          source: '/* This package ships no component CSS; the file exists so ./style.css always resolves. */\n',
        });
      } else {
        const css = typeof asset.source === 'string' ? asset.source : new TextDecoder().decode(asset.source);
        if (/@import\b/.test(css)) {
          this.error(
            'vue-leaf-css: the extracted CSS contains @import, which CSSStyleSheet.replaceSync() silently drops. Inline it or load it another way.',
          );
        }
        hasCss = true;
        preludes = [vueLeafCssPrelude(key, css)];
      }

      const taken = takeCssStatements(entry.code, 'es');
      const relative = taken.specs.filter((x) => x.startsWith('.'));
      if (relative.length > 0) {
        this.error(
          `vue-leaf-dual-entry: the entry chunk imports ${relative.join(', ')}, a relative stylesheet. Vite library mode writes the leaf's own CSS as style.css and never a relative CSS import; ` +
            'update packages/ui/vue-leaf-build.mjs before shipping this.',
        );
      }
      const engineCss = taken.specs; // bare engine stylesheets, in source order
      this.emitFile({ type: 'asset', fileName: core, source: taken.code });
      entry.code = nodeEsmEntry({ preludes, core, hasDefault });
      this.emitFile({
        type: 'asset',
        fileName: entry.fileName.replace(/\.mjs$/, '.bundler.mjs'),
        source: bundlerEntry({ cssSpecifiers: [...(hasCss ? ['./style.css'] : []), ...engineCss], core, hasDefault }),
      });
    },
  };
}

/**
 * @param {{ plugins?: unknown[], external?: Array<string | RegExp> }} opts
 *   `plugins`: the leaf's Vite plugins (always `[vue()]`); `external`: the runtime peers and
 *   cross-family imports to keep out of the bundle.
 * @returns {import('vite').UserConfig}
 */
export function vueLeafConfig({ plugins = [], external = [] }) {
  return {
    plugins: [...plugins, vueLeafDualEntry()],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      // One CSS file for the whole library, not one per async chunk.
      cssCodeSplit: false,
      lib: {
        entry: 'src/index.ts',
        formats: ['es'],
        fileName: () => 'index.mjs',
        // Vite 6+: name the extracted CSS exactly dist/style.css (the default derives from
        // the package name).
        cssFileName: 'style',
      },
      rollupOptions: { external },
    },
  };
}
