---
"@rozie-ui/lexical-vue": patch
---

The Vue packages ship their CSS as a file, and their type declarations resolve under strict TypeScript settings.

- **CSS.** Each package now builds its CSS to `dist/style.css` and `dist/index.mjs` imports it, instead of injecting a `<style>` element from JavaScript when the module loads. A page with a strict Content Security Policy (`style-src` without `'unsafe-inline'`) refuses the injected element, so the components came up unstyled. Importing the package in a Vite, Rollup or webpack project works as before. The file is also exported as `@rozie-ui/<name>-vue/style.css`, and `sideEffects` keeps CSS files from being tree-shaken away. For server rendering, list the package in `ssr.noExternal` so your bundler processes the CSS import. `@rozie-ui/captcha-vue` has no styles of its own and ships a comment-only `style.css` so the export is never dangling.
- **Declarations.** `dist/index.d.ts` re-exported `./X.vue`, a file that is not in the package, so `vue-tsc` 3 with `skipLibCheck: false` under `NodeNext` or `Node16` module resolution reported `TS2307` and the component type was silently `any`. The declarations now sit next to the bundle as `X.d.ts`, and every relative specifier carries its `.js` extension, so they resolve under `NodeNext`, `Node16` and `Bundler`.

No change to the component API.
