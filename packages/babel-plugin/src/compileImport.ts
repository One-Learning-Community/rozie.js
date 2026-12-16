// compileImport — thin indirection between the visitor in index.ts and
// the fs-side writeSibling helper. Per CONTEXT.md recommended structure,
// this layer exists so future cache strategies (content-hash sidecar v2,
// in-memory LRU) can land without touching the visitor file or the
// fs primitives.
//
// Quick 261216-b5l (D-04) — compiling a parent also compiles the local children it
// declares in `<components>`, so the parent's emitted child import resolves to a file on
// disk. Children go through the same writer with the same node_modules refusal.
import { realpathSync } from 'node:fs';
import { writeSiblingIfStale, type RozieBabelTarget } from './writeSibling.js';
import { hasNodeModulesSegment } from './resolveBareImport.js';
// Relative paths into the sibling workspace package, as writeSibling.ts does (WR-03).
import { ProducerResolver } from '../../core/src/resolver/index.js';
import { isPublishedSpecifier } from '../../core/src/codegen/rewriteRozieImport.js';

const ROZIE_EXT = '.rozie';

/**
 * Read the .rozie at `roziePath`, compile it for `target`, and write the
 * sibling `siblingPath` (plus React sidecars when applicable), then do the same
 * for every local `<components>` child (recursively, cycle-safe). Idempotent
 * via mtime + marker check. Errors are bubbled up unchanged for the visitor to
 * re-shape into a Babel error via `path.buildCodeFrameError`.
 */
export function compileImport(
  roziePath: string,
  siblingPath: string,
  target: RozieBabelTarget,
  // Phase 23 — Angular CVA opt-out forwarded to writeSiblingIfStale → compile().
  cva?: boolean,
  // Quick 261216-51e — Solid style target forwarded to writeSiblingIfStale → compile().
  solidStyleTarget?: 'head' | 'root',
): void {
  // Extension of the sibling (`.vue`, `.tsx`, ...), derived once.
  const ext = siblingPath.slice(roziePath.length - ROZIE_EXT.length);
  // Same root the parent's compile() uses by default (no `resolverRoot` passed).
  const resolver = new ProducerResolver({ root: process.cwd() });
  const visited = new Set<string>();
  const queue: Array<{ roziePath: string; siblingPath: string }> = [{ roziePath, siblingPath }];

  while (queue.length > 0) {
    const node = queue.shift()!;
    if (visited.has(node.roziePath)) continue;
    visited.add(node.roziePath);

    const components = writeSiblingIfStale(node.roziePath, node.siblingPath, target, cva, solidStyleTarget);

    for (const importPath of components) {
      // A published package specifier is routed by the emitter to the derived
      // `-<target>` package; it is never compiled or written here.
      if (isPublishedSpecifier(importPath)) continue;

      const resolved = resolver.resolveProducerPath(importPath, node.roziePath);
      if (resolved === null) {
        throw new Error(
          `[ROZ824] @rozie/babel-plugin: cannot resolve '${importPath}' declared in <components> of ${node.roziePath}`,
        );
      }
      const childRozie = realpathSync(resolved);
      if (!childRozie.endsWith(ROZIE_EXT)) continue;
      if (hasNodeModulesSegment(childRozie)) {
        throw new Error(
          `[ROZ825] @rozie/babel-plugin: '${importPath}' declared in <components> of ${node.roziePath} resolves to ${childRozie}, ` +
            `which is inside node_modules. The plugin writes each compiled component beside its .rozie ` +
            `and does not write into installed packages. Use the package's pre-compiled build for your ` +
            `framework, @rozie/unplugin (which compiles in memory), or link the source package as a workspace package.`,
        );
      }
      queue.push({
        roziePath: childRozie,
        siblingPath: childRozie.slice(0, -ROZIE_EXT.length) + ext,
      });
    }
  }
}
