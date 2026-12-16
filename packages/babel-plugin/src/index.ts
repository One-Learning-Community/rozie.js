// @rozie/babel-plugin — Phase 6 Plan 04 / D-92 ImportDeclaration visitor.
//
// Replaces the Phase 1 placeholder with a thin Babel plugin that:
//   1. Visits each `import Foo from './Foo.rozie'` declaration.
//   2. Resolves the absolute .rozie path via the importer's `state.filename`
//      (relative / absolute specifiers), or through package resolution
//      (`exports`, workspace symlinks, tsconfig paths) for package specifiers —
//      the sibling then lands beside the real .rozie (quick 261216-b5l).
//   3. Calls compileImport() → writeSiblingIfStale() → @rozie/core.compile()
//      to emit a sibling `Foo.{ext}` (and React sidecars when target='react').
//   4. Rewrites the import source to the sibling extension so downstream
//      Babel passes (preset-typescript / preset-react / preset-vue) and
//      bundler resolution (Webpack / Metro) handle it as a normal module.
//
// Targets non-Vite distributions: Webpack/babel-loader, Metro, or any
// Babel-driven pipeline. The Vite path remains @rozie/unplugin per D-48.
//
// Plugin order (Pitfall 3): plugins run BEFORE presets in default Babel
// order, so this plugin's import-source rewrite lands before
// preset-typescript / preset-react try to resolve `./Foo.rozie`. Document
// the canonical config in README.md.
//
// Errors are surfaced as Babel errors via `path.buildCodeFrameError` per
// D-97 — consumer sees a Babel-shaped error frame, not a raw Node throw.
//
// Source-LOC budget per D-92: ~50 LOC for this visitor file. Helpers
// (writeSibling.ts, compileImport.ts) carry the fs + cache logic.
import { declare } from '@babel/helper-plugin-utils';
import type { PluginObj } from '@babel/core';
import { resolve as pathResolve, dirname } from 'node:path';
import { compileImport } from './compileImport.js';
import { isBareRozieSpecifier, resolveBareRozieImport } from './resolveBareImport.js';
import type { RozieBabelTarget } from './writeSibling.js';

export interface RozieBabelPluginOptions {
  /** Required: target framework. Selects emit branch + sibling extension. */
  target: RozieBabelTarget;
  /**
   * Phase 23 — per-target emit-semantics namespace (mirrors
   * `CompileOptions.angular`). `angular.cva` (default ON) opts out of the auto
   * `ControlValueAccessor` emit when `false`. Omitting it preserves the
   * emitter default-ON path byte-identically to the other entrypoints.
   * No-op for non-Angular targets.
   */
  angular?: { cva?: boolean };
  /**
   * Quick 261216-51e — Solid per-target emit-semantics namespace (mirrors
   * `CompileOptions.solid`). `solid.styleTarget` (default `'head'`): `'root'` puts a
   * component's CSS in the root node its elements render in (shadow root or document).
   * Omission and `'head'` are byte-identical. Validated at plugin instantiation (ROZ406).
   * No-op for non-Solid targets.
   */
  solid?: { styleTarget?: 'head' | 'root' };
}

/** D-92 sibling-extension dispatch table. */
const TARGET_EXTENSIONS = {
  vue: '.vue',
  react: '.tsx',
  svelte: '.svelte',
  angular: '.ts',
  solid: '.tsx',
  lit: '.ts',
} as const satisfies Record<RozieBabelTarget, string>;

const ROZIE_EXT = '.rozie';

export default declare((api, options: RozieBabelPluginOptions): PluginObj => {
  api.assertVersion(7);

  const { target } = options;
  // Phase 23 — Angular CVA opt-out forwarded into the compile chain. Undefined
  // when omitted → emitter default-ON (byte-identical to the other entrypoints).
  const cva = options.angular?.cva;
  // Quick 261216-51e — Solid style target forwarded into the compile chain. Undefined when
  // omitted → emitter default `'head'` (byte-identical to the other entrypoints).
  const solidStyleTarget = options.solid?.styleTarget;
  if (!target || !(target in TARGET_EXTENSIONS)) {
    // ROZ820 — invalid target option. Thrown at plugin instantiation so
    // misconfigurations fail fast (before any visitor runs).
    throw new Error(
      `[ROZ820] @rozie/babel-plugin: 'target' option is required and must be one of vue|react|svelte|angular|solid|lit (got ${JSON.stringify(target)})`,
    );
  }
  // ROZ406 — malformed `solid` option; thrown at instantiation like ROZ820 (same messages as
  // @rozie/unplugin).
  if (options.solid !== undefined) {
    const sol = options.solid as unknown;
    if (typeof sol !== 'object' || sol === null || Array.isArray(sol)) {
      throw new Error(
        `[ROZ406] @rozie/babel-plugin: the 'solid' option must be an object (e.g. { styleTarget: 'root' }). Received ${sol === null ? 'null' : Array.isArray(sol) ? 'array' : typeof sol}.`,
      );
    }
    const st = (sol as { styleTarget?: unknown }).styleTarget;
    if (st !== undefined && st !== 'head' && st !== 'root') {
      throw new Error(
        `[ROZ406] @rozie/babel-plugin: the 'solid.styleTarget' option must be 'head' or 'root' (received ${JSON.stringify(st)}).`,
      );
    }
  }
  const ext = TARGET_EXTENSIONS[target];

  return {
    name: '@rozie/babel-plugin',
    visitor: {
      ImportDeclaration(path, state) {
        const src = path.node.source.value;
        // Phase 54 negative route: this guard is INTENTIONALLY `.rozie`-only.
        // A `.rzts`/`.rzjs` script-partial import falls through here and is NOT
        // intercepted — it has no standalone module surface to compile, so it
        // must never trigger compileImport → writeSiblingIfStale (no `Foo.tsx`
        // sibling for a partial). Partials vanish into the host's emitted module
        // at lowerToIR inline time; the host's compiled sibling already carries
        // the inlined declarations. Do NOT widen this guard to the partial exts.
        if (!src.endsWith(ROZIE_EXT)) return;

        // state.filename is the importer; needed to resolve the relative
        // .rozie path. Babel always provides this when caller passes
        // `filename` to transformAsync; if missing, surface ROZ821 with
        // a code-frame so the consumer sees the offending import.
        const importerFile = state.filename ?? state.file?.opts?.filename;
        if (!importerFile) {
          throw path.buildCodeFrameError(
            `[ROZ821] @rozie/babel-plugin: cannot resolve relative .rozie import without state.filename`,
          );
        }
        let roziePath: string;
        let siblingPath: string;
        let newSrc: string;
        if (isBareRozieSpecifier(src)) {
          // Quick 261216-b5l — package specifier: resolve through package resolution,
          // write beside the real .rozie, rewrite the import relative to it.
          let bare: ReturnType<typeof resolveBareRozieImport>;
          try {
            bare = resolveBareRozieImport(src, importerFile, ext);
          } catch (err) {
            throw path.buildCodeFrameError(`${(err as Error).message}`);
          }
          if (bare === null) return;
          ({ roziePath, siblingPath, newSrc } = bare);
        } else {
          roziePath = pathResolve(dirname(importerFile), src);
          siblingPath = roziePath.slice(0, -ROZIE_EXT.length) + ext;
          newSrc = src.slice(0, -ROZIE_EXT.length) + ext;
        }

        try {
          compileImport(roziePath, siblingPath, target, cva, solidStyleTarget);
        } catch (err) {
          // Re-shape any error from compileImport (ROZ822 compile error
          // or ROZ823 fs error) as a Babel error with code-frame per D-97.
          throw path.buildCodeFrameError(`${(err as Error).message}`);
        }

        // Rewrite the import source so downstream Babel passes + the
        // consumer's bundler resolve the sibling artifact naturally.
        path.node.source.value = newSrc;
      },
    },
  };
});
