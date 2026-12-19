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

The Vue packages ship their CSS as a file, and their type declarations resolve under strict TypeScript settings.

- **CSS.** Each package now builds its CSS to `dist/style.css` and `dist/index.mjs` imports it, instead of injecting a `<style>` element from JavaScript when the module loads. A page with a strict Content Security Policy (`style-src` without `'unsafe-inline'`) refuses the injected element, so the components came up unstyled. Importing the package in a Vite, Rollup or webpack project works as before. The file is also exported as `@rozie-ui/<name>-vue/style.css`, and `sideEffects` keeps CSS files from being tree-shaken away. For server rendering, list the package in `ssr.noExternal` so your bundler processes the CSS import. `@rozie-ui/captcha-vue` has no styles of its own and ships a comment-only `style.css` so the export is never dangling.
- **Declarations.** `dist/index.d.ts` re-exported `./X.vue`, a file that is not in the package, so `vue-tsc` 3 with `skipLibCheck: false` under `NodeNext` or `Node16` module resolution reported `TS2307` and the component type was silently `any`. The declarations now sit next to the bundle as `X.d.ts`, and every relative specifier carries its `.js` extension, so they resolve under `NodeNext`, `Node16` and `Bundler`.

No change to the component API.
