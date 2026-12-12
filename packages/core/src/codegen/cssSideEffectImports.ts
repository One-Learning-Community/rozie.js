/**
 * Bare `.css` side-effect imports in a component `<script>` (`import 'pkg/a.css'`).
 *
 * Most targets leave these to the consumer's bundler. The Angular target cannot: the Angular CLI
 * application builder bundles a `.css` imported from TypeScript into a `main-*.css` it never
 * links. So the Angular emitter reads each sheet at compile time and ships it in the component's
 * own `styles`. This module owns the shared, target-neutral half: recognising the import and
 * resolving + reading the sheet.
 *
 * Resolution walks `node_modules` from the `.rozie` file (relative names are anchored at
 * `process.cwd()`, the same fallback the script-partial inliner uses) with `exports` support.
 * Everything is collected-not-thrown: any failure (no filesystem in a browser build, a missing
 * package, a sheet that needs its own path) comes back as a reason, never an exception.
 *
 * @experimental — shape may change before v1.0
 */
import * as fs from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import * as t from '@babel/types';
import enhancedResolve from 'enhanced-resolve';

/** True for `import '<spec>.css'`: no bindings, not type-only, specifier ends in `.css` (so `?url` / `?inline` don't match). */
export function isBareCssSideEffectImport(stmt: t.Node): stmt is t.ImportDeclaration {
  return (
    t.isImportDeclaration(stmt) &&
    stmt.specifiers.length === 0 &&
    stmt.importKind !== 'type' &&
    stmt.source.value.endsWith('.css')
  );
}

export type CssSideEffectImportRead =
  | { ok: true; path: string; css: string }
  | { ok: false; reason: 'unresolved' | 'unreadable' | 'relative-url' | 'nested-import'; path?: string };

/** A `url()` whose target does not depend on the sheet's own location. */
const LOCATION_FREE_URL = /^(?:data:|#|\/|[a-z][a-z0-9+.-]*:)/i;

/**
 * Resolve and read the sheet a bare css import names. Fails (without throwing) when the sheet
 * can't be found or read, or when it can't be moved: a relative `url(...)` or an `@import`
 * resolves against the sheet's own path, which inlined text no longer has.
 */
export function readCssSideEffectImport(
  specifier: string,
  hostFilename: string | undefined,
): CssSideEffectImportRead {
  const fromFile =
    hostFilename !== undefined
      ? isAbsolute(hostFilename)
        ? hostFilename
        : join(process.cwd(), hostFilename)
      : join(process.cwd(), '__rozie_host__.rozie');
  let path: string;
  try {
    const resolver = enhancedResolve.ResolverFactory.createResolver({
      fileSystem: fs as unknown as enhancedResolve.ResolveOptions['fileSystem'],
      useSyncFileSystemCalls: true,
      conditionNames: ['style', 'import', 'default'],
      exportsFields: ['exports'],
      extensions: [],
      symlinks: true,
    });
    const resolved = resolver.resolveSync({}, dirname(fromFile), specifier);
    if (resolved === false) return { ok: false, reason: 'unresolved' };
    path = resolved;
  } catch {
    return { ok: false, reason: 'unresolved' };
  }
  let css: string;
  try {
    css = fs.readFileSync(path, 'utf8');
  } catch {
    return { ok: false, reason: 'unreadable', path };
  }
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  if (/@import\b/i.test(noComments)) return { ok: false, reason: 'nested-import', path };
  for (const m of noComments.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi)) {
    const target = (m[2] ?? '').trim();
    if (target !== '' && !LOCATION_FREE_URL.test(target)) {
      return { ok: false, reason: 'relative-url', path };
    }
  }
  return { ok: true, path, css };
}
