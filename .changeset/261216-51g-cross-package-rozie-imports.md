---
"@rozie/unplugin": patch
---

Importing a `.rozie` file from another package, such as `import WordPick from 'some-pkg/WordPick.rozie'` where the package maps the subpath in `exports`, now works. Before, the plugin looked for the file next to the importing file and the build failed with ENOENT. The specifier now goes through your bundler's own resolver on Vite, Rollup (with a resolver plugin such as `@rollup/plugin-node-resolve`), Rolldown, esbuild, webpack and Rspack, for all six targets. On Angular, the package's real directory must be listed in `prebuildExtraRoots` so its `.rozie.ts` files exist on disk; otherwise the build stops with an error that says so. Relative and absolute `.rozie` imports compile exactly as before.
