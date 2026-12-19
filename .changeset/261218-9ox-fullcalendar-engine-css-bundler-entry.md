---
"@rozie-ui/fullcalendar-react": patch
"@rozie-ui/fullcalendar-vue": patch
---

The FullCalendar React and Vue packages now load in plain Node and in server-rendering setups that do not bundle `node_modules`, with no `ssr.noExternal`, `build.transpile` or Vitest setting.

- **The bug.** Both packages imported FullCalendar's own stylesheets (`fullcalendar/skeleton.css` and the classic theme's `theme.css` and `palette.css`) from the component code. Node cannot load a `.css` file, so a server that took the package straight from `node_modules` (Vite's default SSR externalization, Remix or React Router on Vite, Astro, plain Node, Vitest) failed with `ERR_UNKNOWN_FILE_EXTENSION` or, for the React CommonJS build, a `SyntaxError`.
- **The fix.** The three stylesheets are now imported only by the bundler entry, the `module` export condition that Next.js, Nuxt, Vite, webpack, esbuild and Rollup use. Bundlers still ship them from your own `fullcalendar` install, so the CSS matches your FullCalendar version and server-rendered pages keep their first-paint styles. The Node entry (the `import` and `require` conditions) imports no CSS.
- **Without a bundler.** Link the three stylesheets from the same `fullcalendar` version as your JavaScript. The package does not embed them because FullCalendar 7 generates its class names per release, so a copy built into the package would mis-style a page running a different `fullcalendar` 7 version.
- **Other packages.** The Svelte, Solid, Lit and Angular FullCalendar packages are unchanged; Svelte, Solid and Lit keep the `ssr.noExternal`, `build.transpile` and `test.server.deps.inline` advice.

No change to the component API.
