---
"@rozie-ui/captcha-vue": patch
"@rozie-ui/chartjs-vue": patch
"@rozie-ui/codemirror-vue": patch
"@rozie-ui/combobox-vue": patch
"@rozie-ui/command-palette-vue": patch
"@rozie-ui/cropper-vue": patch
"@rozie-ui/data-table-vue": patch
"@rozie-ui/date-picker-vue": patch
"@rozie-ui/dialog-vue": patch
"@rozie-ui/embla-vue": patch
"@rozie-ui/flatpickr-vue": patch
"@rozie-ui/fullcalendar-vue": patch
"@rozie-ui/maplibre-vue": patch
"@rozie-ui/number-field-vue": patch
"@rozie-ui/otp-vue": patch
"@rozie-ui/pagination-vue": patch
"@rozie-ui/pdf-vue": patch
"@rozie-ui/popover-vue": patch
"@rozie-ui/resizable-vue": patch
"@rozie-ui/rete-vue": patch
"@rozie-ui/select-vue": patch
"@rozie-ui/slider-vue": patch
"@rozie-ui/sortable-list-vue": patch
"@rozie-ui/switch-vue": patch
"@rozie-ui/tags-vue": patch
"@rozie-ui/text-field-vue": patch
"@rozie-ui/tiptap-vue": patch
"@rozie-ui/toast-vue": patch
"@rozie-ui/wavesurfer-vue": patch
---

The Vue packages deliver their CSS without a runtime `<style>` element, and their type declarations resolve under strict TypeScript settings.

- **CSS.** The published versions injected a `<style>` element from JavaScript when the module loaded, which a page with a strict Content Security Policy (`style-src` without `'unsafe-inline'`) refuses, so the components came up unstyled. Each package now has two entries. Bundlers (Vite, Nuxt, webpack, esbuild, Rollup) resolve the `module` export condition and get an entry that imports `dist/style.css`, so the CSS is extracted like any stylesheet and a server-rendered page includes it. Plain Node, server-rendering setups that do not bundle `node_modules` (such as Vite's default SSR) and Vitest get an entry with no CSS import that adopts the same CSS as a constructable stylesheet (`document.adoptedStyleSheets`) when a `document` exists. That needs no nonce under a strict policy, does nothing on the server and needs no bundler setting. Both entries re-export one core module, so there is one copy of the component, and loading the adopter twice, or hot-reloading it, never adds a second sheet. The rules also ship as `dist/style.css`, exported as `@rozie-ui/<name>-vue/style.css`, for a `<link>` or an explicit import (under TypeScript 7 that import needs `declare module '*.css'`), and `sideEffects` keeps CSS files and both entry files from being tree-shaken away. `@rozie-ui/captcha-vue` has no styles of its own and ships a comment-only `style.css` so the export is never dangling.
- **Declarations.** `dist/index.d.ts` re-exported `./X.vue`, a file that is not in the package, so `vue-tsc` 3 with `skipLibCheck: false` under `NodeNext` or `Node16` module resolution reported `TS2307` and the component type was silently `any`. The declarations now sit next to the bundle as `X.d.ts`, and every relative specifier carries its `.js` extension, so they resolve under `NodeNext`, `Node16` and `Bundler`.

No change to the component API.
