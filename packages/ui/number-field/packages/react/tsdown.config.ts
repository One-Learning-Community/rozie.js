import { defineConfig } from 'tsdown';
import { reactLeafConfig } from '../../../react-leaf-build.mjs';

// reactLeafConfig splits the output into a bundler entry that keeps the CSS import and Node entries that adopt it, see ../../../react-leaf-build.mjs.
export default defineConfig(reactLeafConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  // The generated barrel re-exports both the named component (`NumberField`) and
  // its `default`. Opt into rolldown 'named' export mode so the mix is unambiguous
  // (the default lands on `exports.default` for CJS consumers).
  outputOptions(options) {
    return { ...options, exports: 'named' };
  },
  external: ['react', 'react-dom', '@rozie/runtime-react', /\.css$/],
  // The generated component does a side-effect `import './NumberField.css'`; mark
  // it external and copy the file into dist so the relative specifier resolves at
  // the consumer's bundler.
  copy: [{ from: 'src/NumberField.css', to: 'dist', flatten: true }],
}));
