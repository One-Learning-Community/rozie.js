// Shared Vite build for every @rozie-ui/*-vue leaf.
//
// A Vue leaf compiles the raw SFC to a drop-in `dist/index.mjs` (Vite library mode +
// @vitejs/plugin-vue; tsdown cannot compile SFCs). Its `<style scoped>` CSS used to be
// folded INTO that JS by vite-plugin-css-injected-by-js and injected as a `<style>` element
// at import time. A page whose Content-Security-Policy has no 'unsafe-inline' in `style-src`
// refuses that element, so a strict-CSP adopter got unstyled components and console errors
// (quick task 261217-4fe, bug #2).
//
// Now the CSS is a real file:
//
//   1. `dist/style.css` — the library's extracted CSS (one file, `cssCodeSplit: false`).
//   2. `dist/index.mjs` starts with `import "./style.css";` — exactly what the React leaves
//      do (`import "./X.css"`). The CONSUMER's bundler extracts it into its own CSS output,
//      which `style-src 'self'` allows. No script creates a style element.
//   3. `package.json` exports it as `./style.css` too, for a consumer that prefers an explicit
//      `import '@rozie-ui/<family>-vue/style.css'` (or a plain `<link>`).
//
// Two consequences every leaf must honour:
//
//   - `sideEffects` must never be `false`. The CSS import is a side-effect-only import; a
//     bundler that trusts `"sideEffects": false` drops it and the component ships unstyled.
//     Leaves use `["*.css", "**/*.css"]` (or leave the field absent).
//   - SSR frameworks that externalize node_modules (Nuxt, SvelteKit-style setups) hand the
//     package to Node, which cannot import a `.css` file. Such a consumer must let its bundler
//     process the package (Vite: `ssr.noExternal: [/@rozie-ui\//]`), the same requirement the
//     React leaves already have.
//
// Usage in a leaf's vite.config.ts (keep `external` literal — family codegens patch it in
// place). The leaf passes `vue()` itself so `@vitejs/plugin-vue` resolves from the leaf, as
// solid-leaf-build.mjs resolves its Babel from the leaf; this shared file has no bare imports.
//
//   export default defineConfig(vueLeafConfig({ plugins: [vue()], external: [...] }));

/**
 * Makes the CSS contract uniform: every leaf ships `dist/style.css` and its entry chunk starts
 * with `import "./style.css";`. Runs after Vite's own CSS plugins (post-enforced
 * `generateBundle`), when the extracted asset exists. A leaf whose components carry no CSS at
 * all (captcha) gets a comment-only `style.css`, so the `./style.css` export is never dangling
 * and a consumer never has to special-case a family.
 */
function vueLeafCssImport() {
  return {
    name: 'rozie:vue-leaf-css-import',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const hasCss = Object.values(bundle).some((f) => f.type === 'asset' && f.fileName === 'style.css');
      if (!hasCss) {
        this.emitFile({
          type: 'asset',
          fileName: 'style.css',
          source: '/* This package ships no component CSS; the file exists so ./style.css always resolves. */\n',
        });
      }
      for (const file of Object.values(bundle)) {
        if (file.type === 'chunk' && file.isEntry) {
          file.code = `import "./style.css";\n${file.code}`;
        }
      }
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
    plugins: [...plugins, vueLeafCssImport()],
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
