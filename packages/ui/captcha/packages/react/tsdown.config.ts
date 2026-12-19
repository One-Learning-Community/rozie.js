import { defineConfig } from 'tsdown';
import { reactLeafConfig } from '../../../react-leaf-build.mjs';

// reactLeafConfig splits the output into a bundler entry that keeps the CSS import and Node entries that adopt it, see ../../../react-leaf-build.mjs.
export default defineConfig(reactLeafConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  // The generated barrel re-exports the named component AND its default; opt
  // into rolldown 'named' export mode so that mix is unambiguous.
  outputOptions(options) {
    return { ...options, exports: 'named' };
  },
  external: [
    'react',
    'react-dom',
    '@rozie/runtime-react',
  ],
}));
