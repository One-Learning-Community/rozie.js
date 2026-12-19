import { defineConfig } from 'tsdown';
import { reactLeafConfig } from '../../../react-leaf-build.mjs';

// reactLeafConfig splits the output into a bundler entry that keeps the CSS import and Node entries that adopt it, see ../../../react-leaf-build.mjs.
export default defineConfig(reactLeafConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  // The generated barrel re-exports both the named component (`Carousel`) and its
  // `default`. Opt into rolldown 'named' export mode explicitly so that mix is
  // unambiguous (silences MIXED_EXPORTS; the default lands on `exports.default`
  // for CJS consumers).
  outputOptions(options) {
    return { ...options, exports: 'named' };
  },
  // The generated React component does a side-effect CSS import
  // (`./Carousel.css` — the attribute-scoped component styles, the carousel
  // skeleton CSS). tsdown's css-guard refuses to process ANY `.css` import without
  // the optional `@tsdown/css` plugin (not a repo dep). Mark relative CSS imports
  // EXTERNAL so tsdown leaves the specifiers verbatim, then `copy` the CSS into
  // `dist/` so the relative import resolves at the consumer's own bundler. (Embla
  // ships no `:root` engine-DOM escape-hatch rules — slides are light-DOM
  // framework children — so there is NO `Carousel.global.css`.)
  external: ['react', 'react-dom', '@rozie/runtime-react', 'embla-carousel', 'embla-carousel-autoplay', /\.css$/],
  copy: [{ from: 'src/Carousel.css', to: 'dist', flatten: true }],
}));
