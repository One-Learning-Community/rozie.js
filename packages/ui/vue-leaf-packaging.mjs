// Shared packaging shapes for every @rozie-ui/*-vue leaf (quick task 261217-4fe; the CSS
// delivery was revised by 261218-8gr and again by 261218-9ox, which gave the leaves a dual
// entry: see the header of vue-leaf-build.mjs).
//
// Imported by the family codegens that write Vue-leaf packaging (vite.config.ts and
// package.json) and by the one-off rewrite that moved all 30 leaves onto the shared build, so
// a regenerated leaf is byte-equal to a hand-maintained one. The Vite side lives in
// vue-leaf-build.mjs, the declaration fix in vue-leaf-dts.mjs; read those headers for why.

/** `scripts.build` of every Vue leaf: extract CSS, emit declarations, fix the declaration specifiers. */
export const VUE_LEAF_BUILD_SCRIPT =
  'vite build && vue-tsc --declaration --emitDeclarationOnly && node ../../../vue-leaf-dts.mjs';

/**
 * `sideEffects` for a Vue leaf that was `false` (or is being created): an explicit
 * `./style.css` import, the published theme CSS and the bundler entry's own CSS import must
 * survive a bundler's tree-shaking, and so must the entry files themselves (the Node entry's
 * module-top prelude runs when a component export is used). A leaf with NO `sideEffects` field
 * stays that way (chartjs, select, slider, tiptap): absent means every file is side-effectful.
 */
export const VUE_LEAF_SIDE_EFFECTS = ['*.css', '**/*.css', './dist/index.mjs', './dist/index.bundler.mjs'];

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
// to dist/style.css, which dist/index.bundler.mjs imports (bundlers extract it) and
// dist/index.mjs adopts as a constructable stylesheet (Node, externalized SSR); both re-export
// dist/core.mjs. See ../../../vue-leaf-build.mjs. The runtime peers are externalized.
export default defineConfig(
  vueLeafConfig({
    plugins: [vue()],
    external: ${literal},
  }),
);
`;
}

/**
 * Gives a Vue leaf's `exports` the dual-entry shape (261218-9ox, D-A): `exports["."]` becomes
 * `{ types (kept), module: ./dist/index.bundler.mjs, import: ./dist/index.mjs, default:
 * ./dist/index.mjs }` in that key order (`module` before `import`, so bundlers match it first and
 * only plain Node falls through), and `./style.css` is appended last (replacing any existing
 * entry, so a rerun is stable). Other export keys (`./source`) are untouched. The name is kept
 * from before the dual entry so the 10 family codegens need no edit.
 */
export function withVueLeafStyleExport(exports) {
  const { './style.css': _dropped, ...rest } = exports;
  const dot = rest['.'];
  if (dot !== null && typeof dot === 'object') {
    rest['.'] = {
      types: dot.types,
      module: './dist/index.bundler.mjs',
      import: './dist/index.mjs',
      default: './dist/index.mjs',
    };
  }
  return { ...rest, './style.css': './dist/style.css' };
}

/**
 * Normalize the `sideEffects` field of an existing leaf manifest: `false` -> the CSS and entry
 * array, an array -> every missing entry file appended, absent stays absent.
 */
export function vueLeafSideEffects(current) {
  if (current === false) return VUE_LEAF_SIDE_EFFECTS;
  if (Array.isArray(current)) {
    const missing = VUE_LEAF_SIDE_EFFECTS.filter((x) => !current.includes(x));
    return missing.length === 0 ? current : [...current, ...missing];
  }
  return current;
}
