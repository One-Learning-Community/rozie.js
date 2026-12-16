# @rozie/babel-plugin

A Babel 7+ plugin that detects `.rozie` imports and compiles them to a sibling per-target module by calling into `@rozie/core`'s `compile()`. Provides functional parity with `@rozie/unplugin` for non-Vite Babel pipelines (Babel-driven library builds, Metro / React Native, custom toolchains).

## Status

Shipped. The plugin visits each `import Foo from './Foo.rozie'`, resolves the file (from the importer for relative and absolute specifiers, through package resolution for package specifiers), and writes a sibling `Foo.{ext}` (`.vue` / `.tsx` / `.svelte` / `.ts`, plus React `.d.ts` sidecars) before letting the rest of the Babel pipeline resolve the import. It is intentionally thin — the heavy lifting lives in `@rozie/core.compile()` — and its output is byte-identical to the `@rozie/unplugin` and `@rozie/cli` entrypoints (gated by the `dist-parity` suite). Marked `@experimental` until v1.0.

## Install

```bash
pnpm add -D @rozie/babel-plugin
```

Add the runtime package for your target (`@rozie/runtime-react`, `-vue`, `-svelte`, `-solid`, `-lit` or `-angular`) as a normal dependency. Inside this monorepo the packages are linked with `workspace:*`.

## Usage

```jsonc
// babel.config.json
{
  "plugins": [
    ["@rozie/babel-plugin", { "target": "react" }]
  ]
}
```

Place it before `@babel/preset-typescript` / `@babel/preset-react` so the sibling file exists by the time they resolve `./Foo.rozie`.

## Importing `.rozie` files from another package

```ts
import WordPick from 'some-pkg/WordPick.rozie';
```

The plugin resolves a package specifier the way the compiler resolves `<components>`: through the package's `exports` (a plain string target, or a `rozie`, `import` or `default` condition), and workspace symlinks.

- The compiled file is written next to the real `.rozie` (inside a workspace-linked package's own source folder), and the import is rewritten to a relative path to it.
- A real path inside `node_modules` (installed packages, pnpm's `.pnpm` folder) stops the build with `ROZ825` instead of writing there. Use the package's pre-compiled build for your framework, or `@rozie/unplugin`.
- A specifier that does not resolve stops with `ROZ824`. A name without `./` that exists next to the importing file still compiles from there.
- A package that maps the subpath to a non-`.rozie` file is left to your bundler.
- Angular follows the same rules. There is no `prebuildExtraRoots` here.
- Relative and absolute imports are unchanged.

See [Importing `.rozie` files from another package](../../docs/guide/install.md#importing-rozie-files-from-another-package) in the install guide.

## Generated files

When the plugin compiles a parent, it also compiles the local children the parent declares in `<components>` (recursively), with the same writer and the same `node_modules` refusal. Published package children are routed to their per-framework package by the emitter and are not compiled here.

Next to each generated file the plugin writes a hidden marker, `.<file>.rozie-babel.json`, that records the target and the options that change the output (`angular.cva`, `solid.styleTarget`). A file is rebuilt when its `.rozie` is newer, or when the target or those options differ from the marker. Add `.*.rozie-babel.json` to your ignore rules next to the generated files.

## Options — `RozieBabelPluginOptions`

| Option | Type | Default | Notes |
| --- | --- | --- | --- |
| `target` | `'vue' \| 'react' \| 'svelte' \| 'angular' \| 'solid' \| 'lit'` | — | **Required.** Selects the emit branch and the sibling-file extension. |
| `angular` | `{ cva?: boolean }` | `{ cva: true }` | Angular-only. `cva: false` suppresses the auto `ControlValueAccessor` emit. No-op for other targets. |
| `solid` | `{ styleTarget?: 'head' \| 'root' }` | `{ styleTarget: 'head' }` | Solid-only. `styleTarget: 'root'` puts each component's CSS in the root its elements render in (an adopted stylesheet in a shadow root, the head `<style>` in the light DOM). A malformed value throws `ROZ406` at instantiation. No-op for other targets. |

## Public exports

- `default` — the Babel plugin (a `declare(...)` factory)
- Type: `RozieBabelPluginOptions`

For the Vite/Rollup/Webpack path, see [`@rozie/unplugin`](../unplugin). For ahead-of-time codegen, see [`@rozie/cli`](../cli).

## Links

- Project orientation: [`CLAUDE.md`](../../CLAUDE.md)
- Feature reference: [`docs/guide/features.md`](../../docs/guide/features.md)
- Roadmap: [`.planning/ROADMAP.md`](../../.planning/ROADMAP.md)
