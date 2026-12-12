---
"@rozie/core": patch
"@rozie/cli": patch
"@rozie/unplugin": patch
"@rozie/babel-plugin": patch
"@rozie/runtime-lit": patch
---

Engine CSS now reaches the page on the Angular CLI and reaches already-mounted Lit components.

- Angular: a component's bare `.css` side-effect imports (`import 'fullcalendar/skeleton.css'`) are compiled into the component's own `styles` instead of staying as imports. The Angular CLI application builder (`@angular/build:application`) bundles a `.css` imported from TypeScript into a `main-*.css` that it never links, so such a component rendered unstyled there; Vite/analogjs and webpack were unaffected. The sheet is read at compile time and shipped unscoped (every selector `::ng-deep`-prefixed, which Angular compiles to the plain selector) in a leading `styles` entry, while the component's own `<style>` stays emulated-scoped. The import itself is dropped from the emitted code, so Vite no longer delivers the sheet twice. Imports with bindings or a query (`?url`, `?inline`) and all other targets are unchanged. A sheet that can't be resolved, or that needs its own path (a relative `url()` or an `@import`), keeps its import and gets the new ROZ726 warning.
- Lit (`@rozie/runtime-lit`): `adoptDocumentStyles` (the `<rozie adopt-document-styles>` bridge) now follows the document after mount. A stylesheet added later (a lazy chunk's CSS, a theme loaded on demand, an HMR update) reaches every connected adopting host without a remount, a removed one is dropped, and a `<link>` is adopted once it has loaded. One shared observer runs only while an adopting host is connected.
