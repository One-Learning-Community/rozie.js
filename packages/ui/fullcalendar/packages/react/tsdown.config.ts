import { defineConfig } from 'tsdown';
import { reactLeafConfig } from '../../../react-leaf-build.mjs';

// reactLeafConfig splits the output into a bundler entry that keeps the CSS import and Node entries that adopt it, see ../../../react-leaf-build.mjs.
export default defineConfig(reactLeafConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  // The generated barrel re-exports both the named component (`FullCalendar`)
  // and its `default`. Opt into rolldown 'named' export mode explicitly so that
  // mix is unambiguous (silences MIXED_EXPORTS; the default lands on
  // `exports.default` for CJS consumers).
  outputOptions(options) {
    return { ...options, exports: 'named' };
  },
  // The generated React component does a side-effect `import './FullCalendar.css'`
  // (plain attribute-scoped CSS — `[data-rozie-s-HASH]` is the sole isolation
  // layer). tsdown's css-guard refuses to process ANY `.css` import without the
  // optional `@tsdown/css` plugin (not a repo dep). Mark the relative CSS import
  // EXTERNAL so tsdown leaves the `./FullCalendar.css` specifier verbatim in the
  // bundle, then `copy` the CSS file into `dist/` so the relative import resolves
  // at the consumer's own bundler. The leaf also ships `src` in `files`, so the
  // source-side import resolves.
  external: [
    'react',
    'react-dom',
    '@rozie/runtime-react',
    'fullcalendar',
    /^fullcalendar\//,
    'temporal-polyfill',
    /\.css$/,
  ],
  copy: [{ from: 'src/FullCalendar.css', to: 'dist', flatten: true }],
}));
