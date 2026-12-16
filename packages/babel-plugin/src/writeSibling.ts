// writeSibling — fs-side effects for @rozie/babel-plugin (Plan 06-04 D-92).
//
// Idempotency strategy: mtime comparison with a 100ms tolerance window.
// Per RESEARCH Pitfall 1 (atomic-save editor jitter on APFS/NFS), if the
// sibling's mtime is within 100ms BEHIND the .rozie's mtime, treat the
// sibling as up-to-date. False negatives (an unnecessary recompile) are
// preferred over false positives (silent stale output).
//
// Quick 261216-b5l (D-05) — the mtime check alone is target-blind: React and
// Solid both emit `.tsx`, Lit and Angular both `.ts`, so a shared source folder
// kept whichever target wrote first. A hidden marker beside each sibling,
// `.<sibling name>.rozie-babel.json`, records `{ version, target, options }`
// (options = the normalized set that changes THIS target's output: angular `cva`,
// solid `styleTarget`). A sibling is fresh only when the mtime check passes AND
// the marker matches the requested target and options. A sibling with no marker
// (older plugin, hand-written, unplugin's Angular prebuild shim) is rebuilt once.
// The marker is written last, so its presence means the siblings are complete.
//
// Recovery: consumers can `rm Foo.{ext}` to force a fresh compile. The v2
// path is a content-hash sidecar (deferred per CONTEXT.md).
//
// All writes go through a single try/catch so any fs error becomes a
// stable ROZ823 diagnostic carrying the offending path.
//
// React-only sidecars: when target='react' and compile() populated
// result.types/css/globalCss, write Foo.d.ts / Foo.css / Foo.global.css
// alongside the primary Foo.tsx (Phase 25 — the scoped-CSS sibling is a plain
// stylesheet, not a CSS-Modules sidecar; React no longer routes scoped <style>
// through CSS Modules). Other targets only receive the primary artifact
// (D-84 inline-typed).
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
// WR-03 — import compile() via RELATIVE path into the sibling workspace package,
// matching every other compile() entrypoint (compile.ts, unplugin/transform.ts,
// cli/commands/*, dist-parity). The package-name form (`@rozie/core`) can
// resolve to a stale built dist/ while the others resolve to live source —
// under which the Phase 23 dist-parity byte-equality contract
// (FIXTURE_ANGULAR_CVA_OFF across all four entrypoints) could pass in CI yet
// drift in a real babel consumer build. tsdown inlines the workspace sibling
// when bundling (the strategy proven by @rozie/unplugin — see compile.ts:30-37).
import { compile } from '../../core/src/compile.js';

/** Editor atomic-save jitter window per RESEARCH Pitfall 1. */
const MTIME_TOLERANCE_MS = 100;

export type RozieBabelTarget = 'vue' | 'react' | 'svelte' | 'angular' | 'solid' | 'lit';

/** Marker path beside a sibling: `.<sibling basename>.rozie-babel.json`. */
export function markerPathFor(siblingPath: string): string {
  return join(dirname(siblingPath), '.' + basename(siblingPath) + '.rozie-babel.json');
}

/**
 * The normalized emit options that change THIS target's output. An omitted option
 * equals its default, so toggling to an explicit default does not rebuild.
 */
function freshnessKey(
  target: RozieBabelTarget,
  cva: boolean | undefined,
  solidStyleTarget: 'head' | 'root' | undefined,
): Record<string, unknown> {
  if (target === 'angular') return { cva: cva !== false };
  if (target === 'solid') return { styleTarget: solidStyleTarget ?? 'head' };
  return {};
}

/**
 * Read a marker and return its declared `<components>` import paths when it matches the
 * requested target and options; `null` when it is missing, malformed or mismatched (stale).
 */
function readMatchingMarker(
  markerPath: string,
  target: RozieBabelTarget,
  key: Record<string, unknown>,
): string[] | null {
  try {
    const marker = JSON.parse(readFileSync(markerPath, 'utf8')) as {
      version?: unknown;
      target?: unknown;
      options?: unknown;
      components?: unknown;
    };
    if (
      marker.version === 1 &&
      marker.target === target &&
      JSON.stringify(marker.options) === JSON.stringify(key) &&
      Array.isArray(marker.components) &&
      marker.components.every((c) => typeof c === 'string')
    ) {
      return marker.components as string[];
    }
    return null;
  } catch {
    return null; // missing or malformed marker == stale
  }
}

/**
 * Compile the .rozie at `roziePath` and write its sibling `siblingPath`,
 * skipping the work entirely when the sibling appears up-to-date.
 *
 * @param roziePath  Absolute path to the source .rozie file on disk.
 * @param siblingPath Absolute path to the target sibling (e.g. Foo.tsx).
 * @param target Target framework — selects emit branch and sidecar layout.
 *
 * @returns the import paths the parent declares in `<components>` (from `compile()` when it
 *          compiled, from the marker when it skipped) so the caller can walk the children.
 *
 * @throws Error with `[ROZ822]` prefix when compile() reports any error
 *         severity diagnostic. The message embeds each [ROZxxx] code so the
 *         babel-plugin caller can buildCodeFrameError around it.
 * @throws Error with `[ROZ823]` prefix when fs writeFileSync fails.
 */
export function writeSiblingIfStale(
  roziePath: string,
  siblingPath: string,
  target: RozieBabelTarget,
  // Phase 23 — Angular CVA opt-out. Undefined → emitter default-ON path,
  // byte-identical to compile()/CLI/unplugin when omitted.
  cva?: boolean,
  // Quick 261216-51e — Solid `solid.styleTarget`. Undefined → emitter default `'head'`.
  solidStyleTarget?: 'head' | 'root',
): string[] {
  // Idempotency check — if sibling is fresher than .rozie (or within the
  // 100ms tolerance window), skip. Saves the compile() cost on hot paths
  // (HMR, rebuild after unrelated edit, etc).
  const rozieStat = statSync(roziePath);
  const markerPath = markerPathFor(siblingPath);
  const key = freshnessKey(target, cva, solidStyleTarget);
  if (existsSync(siblingPath)) {
    const sibStat = statSync(siblingPath);
    if (sibStat.mtimeMs >= rozieStat.mtimeMs - MTIME_TOLERANCE_MS) {
      const components = readMatchingMarker(markerPath, target, key);
      if (components !== null) {
        return components; // up-to-date within tolerance, same target + options
      }
    }
  }

  // Compile via the @rozie/core single source of truth (D-93 byte-identical).
  const source = readFileSync(roziePath, 'utf8');
  const result = compile(source, {
    target,
    filename: roziePath,
    // Phase 23 — attach the `angular` namespace only on opt-out so the
    // default-ON path stays byte-identical to the other entrypoints.
    ...(cva === false ? { angular: { cva: false } } : {}),
    // Quick 261216-51e — attach the `solid` namespace only when the option was given.
    ...(solidStyleTarget !== undefined ? { solid: { styleTarget: solidStyleTarget } } : {}),
  });
  const errors = result.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    const detail = errors.map((d) => `[${d.code}] ${d.message}`).join('; ');
    throw new Error(`[ROZ822] @rozie/babel-plugin: compile failed: ${detail}`);
  }

  const components = result.componentDeps?.map((d) => d.importPath) ?? [];

  // Write phase — primary artifact + react sidecars in a single try/catch.
  try {
    writeFileSync(siblingPath, result.code, 'utf8');
    if (target === 'react') {
      // WR-03: assert the canonical .tsx invariant before deriving sidecar
      // paths. `String.prototype.replace(/\.tsx$/, …)` is a no-op on a path
      // that doesn't end in `.tsx`, which would silently overwrite the
      // primary `.tsx` with the .d.ts/.css text. The visitor in `index.ts`
      // is the only known caller and feeds canonical extensions via
      // TARGET_EXTENSIONS, so this is defense-in-depth — bailing loudly is
      // safer than silent corruption if a future caller drifts.
      if (!siblingPath.endsWith('.tsx')) {
        throw new Error(
          `[ROZ823] @rozie/babel-plugin: react sibling path must end with .tsx, got ${siblingPath}`,
        );
      }
      const stem = siblingPath.slice(0, -'.tsx'.length);
      if (result.types) {
        writeFileSync(`${stem}.d.ts`, result.types, 'utf8');
      }
      if (result.css) {
        // Phase 25 — plain `.css` sidecar (no longer a CSS-Modules sidecar).
        // React no longer routes scoped `<style>` through CSS Modules; the
        // emitted `.tsx` body imports it for side effect via `import './Foo.css'`,
        // and class isolation is the `[data-rozie-s-HASH]` attribute selector
        // inside the CSS. The bundler treats the plain `.css` as a global
        // stylesheet.
        writeFileSync(`${stem}.css`, result.css, 'utf8');
      }
      if (result.globalCss) {
        writeFileSync(`${stem}.global.css`, result.globalCss, 'utf8');
      }
    }
    // Marker last: its presence means the siblings beside it are complete.
    writeFileSync(markerPath, JSON.stringify({ version: 1, target, options: key, components }) + '\n', 'utf8');
  } catch (err) {
    throw new Error(
      `[ROZ823] @rozie/babel-plugin: failed to write sibling ${siblingPath}: ${(err as Error).message}`,
    );
  }
  return components;
}
