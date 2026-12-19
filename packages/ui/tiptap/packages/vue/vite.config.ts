import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { vueLeafConfig } from '../../../vue-leaf-build.mjs';

// Vue dual-packaging: compile the raw SFC to a drop-in dist/index.mjs. The CSS is extracted
// to dist/style.css and imported by dist/index.mjs (no runtime <style> injection, so a strict
// CSP does not refuse it); see ../../../vue-leaf-build.mjs. The runtime peers are externalized.
export default defineConfig(
  vueLeafConfig({
    plugins: [vue()],
    external: [
      'vue',
      /^vue\//,
      '@tiptap/core',
      '@tiptap/extensions',
      '@tiptap/extension-bubble-menu',
      '@tiptap/extension-character-count',
      '@tiptap/extension-floating-menu',
      '@tiptap/extension-image',
      '@tiptap/starter-kit',
    ],
  }),
);
