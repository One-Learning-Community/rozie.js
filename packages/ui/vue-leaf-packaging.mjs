// Shared packaging shapes for every @rozie-ui/*-vue leaf (quick task 261217-4fe).
//
// Imported by the family codegens that write Vue-leaf packaging (vite.config.ts and
// package.json) and by the one-off rewrite that moved all 30 leaves onto the shared build, so
// a regenerated leaf is byte-equal to a hand-maintained one. The Vite side lives in
// vue-leaf-build.mjs, the declaration fix in vue-leaf-dts.mjs; read those headers for why.

/** `scripts.build` of every Vue leaf: extract CSS, emit declarations, fix the declaration specifiers. */
export const VUE_LEAF_BUILD_SCRIPT =
  'vite build && vue-tsc --declaration --emitDeclarationOnly && node ../../../vue-leaf-dts.mjs';

/**
 * `sideEffects` for a Vue leaf that was `false` (or is being created): the CSS import in
 * dist/index.mjs and the published theme CSS must survive a bundler's tree-shaking. A leaf with
 * NO `sideEffects` field stays that way (chartjs, select, slider, tiptap).
 */
export const VUE_LEAF_SIDE_EFFECTS = ['*.css', '**/*.css'];

/** devDependencies the shared build replaced (vite-plugin-css-injected-by-js is no longer used). */
export const VUE_LEAF_DROPPED_DEV_DEPS = ['vite-plugin-css-injected-by-js'];

/** Source text of one `external` entry (a string or a RegExp) as it appears in vite.config.ts. */
export function renderVueLeafExternal(e) {
  return e instanceof RegExp ? e.toString() : `'${e}'`;
}

/**
 * The leaf's vite.config.ts. `externals` are strings / RegExps (or already-rendered source
 * strings via `renderedExternals`). One line when it fits in 70 chars, one entry per line otherwise.
 */
export function renderVueLeafViteConfig(externals, renderedExternals) {
  const parts = renderedExternals ?? externals.map(renderVueLeafExternal);
  const one = `[${parts.join(', ')}]`;
  const literal = one.length <= 70 ? one : `[\n${parts.map((x) => `      ${x},`).join('\n')}\n    ]`;
  return `import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { vueLeafConfig } from '../../../vue-leaf-build.mjs';

// Vue dual-packaging: compile the raw SFC to a drop-in dist/index.mjs. The CSS is extracted
// to dist/style.css and imported by dist/index.mjs (no runtime <style> injection, so a strict
// CSP does not refuse it); see ../../../vue-leaf-build.mjs. The runtime peers are externalized.
export default defineConfig(
  vueLeafConfig({
    plugins: [vue()],
    external: ${literal},
  }),
);
`;
}

/** `exports` with `./style.css` appended last (replacing any existing entry, so a rerun is stable). */
export function withVueLeafStyleExport(exports) {
  const { './style.css': _dropped, ...rest } = exports;
  return { ...rest, './style.css': './dist/style.css' };
}

/** Normalize the `sideEffects` field of an existing leaf manifest: `false` -> the CSS array. */
export function vueLeafSideEffects(current) {
  return current === false ? VUE_LEAF_SIDE_EFFECTS : current;
}
