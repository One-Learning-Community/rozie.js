---
"@rozie/core": minor
"@rozie/cli": minor
"@rozie/unplugin": minor
"@rozie/babel-plugin": minor
---

New Angular compile option `angular.cssSideEffectImports` (`'keep'` by default, or `'omit'`). With `'omit'`, bare `import '<spec>.css'` side-effect imports in a component's `<script>` are left out of the Angular output. It is meant for published Angular libraries: Angular's webpack builders (`@angular-devkit/build-angular:browser`, which Karma uses) can't compile a `.css` imported from a library's TypeScript, so a library compiles with `'omit'` and documents that apps add the sheets to their global styles. Imports with bindings or a query (`?url`, `?inline`) and non-`.css` specifiers are never touched, and a comment on a dropped import moves to the nearest kept import. The default emits every import as written, so nothing changes unless you set the option. The option is available through the `compile()` API only; there is no CLI or unplugin flag yet.
