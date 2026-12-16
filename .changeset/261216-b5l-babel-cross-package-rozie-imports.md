---
"@rozie/babel-plugin": patch
---

Importing a `.rozie` file from another package, such as `import WordPick from 'some-pkg/WordPick.rozie'` where the package maps the subpath in `exports`, now works. Before, the plugin looked for the file next to the importing file and the build failed with ENOENT. The specifier now resolves through the package's `exports` (a plain string target, or a `rozie`, `import` or `default` condition), and workspace symlinks, for all six targets. The compiled file is written next to the real `.rozie`, and the import is rewritten to a relative path to it. A real path inside `node_modules` (an installed package, or pnpm's `.pnpm` folder) is refused with ROZ825 rather than written to, and an unresolvable specifier fails with ROZ824. A package that maps the subpath to a non-`.rozie` file is left to your bundler.

The components a parent declares in `<components>` are now compiled with it, recursively, so the parent's emitted child import points at a file that exists on every target. Published package children still go to their per-framework package, a child inside `node_modules` is refused with ROZ825, and a missing child fails with ROZ824.

The plugin now rebuilds a generated file when the target or `angular.cva` / `solid.styleTarget` changes, using a hidden marker file (`.<file>.rozie-babel.json`) beside it. Before, React and Solid (both `.tsx`) and Lit and Angular (both `.ts`) reused each other's output in a shared folder, and an option change needed a manual touch of the `.rozie`.

Relative and absolute `.rozie` imports produce the same files and bytes as before.
