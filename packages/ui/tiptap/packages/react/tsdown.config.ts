import { defineConfig } from 'tsdown';
import { reactLeafConfig } from '../../../react-leaf-build.mjs';

// reactLeafConfig splits the output into a bundler entry that keeps the CSS import and Node entries that adopt it, see ../../../react-leaf-build.mjs.
export default defineConfig(reactLeafConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  // The generated barrel re-exports both the named component (`TipTap`) and its
  // `default`. Opt into rolldown 'named' export mode explicitly so that mix is
  // unambiguous (silences MIXED_EXPORTS; the default lands on `exports.default`
  // for CJS consumers).
  outputOptions(options) {
    return { ...options, exports: 'named' };
  },
  // The generated React component does side-effect CSS imports: `./TipTap.css`
  // (plain attribute-scoped CSS — `[data-rozie-s-HASH]` is the sole isolation
  // layer) AND `./TipTap.global.css` (the `:root` OS-dark escape-hatch styles).
  // tsdown's css-guard refuses to process ANY `.css` import without the
  // optional `@tsdown/css` plugin (not a repo dep). Mark the relative CSS
  // imports EXTERNAL so tsdown leaves the specifiers verbatim, then `copy`
  // both CSS files into `dist/` so the relative imports resolve at the
  // consumer's own bundler. The leaf also ships `src` in `files`, so the
  // source-side import resolves.
  external: [
    'react',
    'react-dom',
    'react-dom/client',
    '@rozie/runtime-react',
    '@tiptap/core',
    '@tiptap/starter-kit',
    '@tiptap/extension-image',
    '@tiptap/extension-character-count',
    /\.css$/,
  ],
  copy: [
    { from: 'src/TipTap.css', to: 'dist', flatten: true },
    { from: 'src/TipTap.global.css', to: 'dist', flatten: true },
  ],
}));
