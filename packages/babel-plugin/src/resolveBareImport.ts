// resolveBareImport — package-specifier resolution for @rozie/babel-plugin
// (quick 261216-b5l, D-01 / D-02).
//
// `import WordPick from '@scope/pkg/WordPick.rozie'` is resolved the way the
// compiler resolves `<components>` producers: @rozie/core's ProducerResolver
// (enhanced-resolve with `exports`, the conditions `rozie` / `import` /
// `default`, symlinks followed to real paths, tsconfig `paths`). The compiled
// sibling is written beside the REAL `.rozie`, never into node_modules.
import { existsSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve as pathResolve } from 'node:path';
// Relative path into the sibling workspace package, as writeSibling.ts does (WR-03).
import { ProducerResolver } from '../../core/src/resolver/index.js';

const ROZIE_EXT = '.rozie';

export interface ResolvedBareImport {
  /** Real path of the `.rozie` source. */
  roziePath: string;
  /** Path of the compiled sibling (the `.rozie` swapped for the target extension). */
  siblingPath: string;
  /** Import specifier to write back into the importer. */
  newSrc: string;
}

/** True for a specifier that is neither relative (`.`-prefixed) nor absolute. */
export function isBareRozieSpecifier(src: string): boolean {
  return !src.startsWith('.') && !isAbsolute(src);
}

/** True when `p` contains a `node_modules` path segment. */
export function hasNodeModulesSegment(p: string): boolean {
  return p.split(/[\\/]/).includes('node_modules');
}

/**
 * Resolve a bare `.rozie` specifier from `importerFile`.
 *
 * Returns `null` when the import is not Rozie's to handle (the package maps the
 * subpath to a non-`.rozie` file; the bundler resolves it as written).
 *
 * @throws Error `[ROZ825]` when the real path lies inside node_modules (D-02).
 */
export function resolveBareRozieImport(
  src: string,
  importerFile: string,
  ext: string,
): ResolvedBareImport | null {
  const resolver = new ProducerResolver({ root: process.cwd() });
  const resolved = resolver.resolveProducerPath(src, pathResolve(importerFile));

  if (resolved === null) {
    // HEAD behaviour: a file next to the importer (`import X from 'X.rozie'`) still compiles
    // from there. Without one, the specifier is unresolvable.
    const headRozie = pathResolve(dirname(importerFile), src);
    if (existsSync(headRozie)) {
      return {
        roziePath: headRozie,
        siblingPath: headRozie.slice(0, -ROZIE_EXT.length) + ext,
        newSrc: src.slice(0, -ROZIE_EXT.length) + ext,
      };
    }
    throw new Error(
      `[ROZ824] @rozie/babel-plugin: cannot resolve '${src}' from ${importerFile}. ` +
        `A package .rozie import resolves through the package's \`exports\` (a plain string target, ` +
        `or a \`rozie\`, \`import\` or \`default\` condition) or a tsconfig \`paths\` alias; ` +
        `a file next to the importer needs a leading './'.`,
    );
  }

  const roziePath = realpathSync(resolved);
  // The package maps the subpath to something else (e.g. a pre-compiled .js): not ours;
  // the bundler resolves it as written.
  if (!roziePath.endsWith(ROZIE_EXT)) return null;
  if (hasNodeModulesSegment(roziePath)) {
    throw new Error(
      `[ROZ825] @rozie/babel-plugin: '${src}' (imported from ${importerFile}) resolves to ${roziePath}, ` +
        `which is inside node_modules. The plugin writes each compiled component beside its .rozie ` +
        `and does not write into installed packages. Import the package's pre-compiled build for your ` +
        `framework, use @rozie/unplugin (which compiles in memory), or link the source package as a workspace package.`,
    );
  }

  const siblingPath = roziePath.slice(0, -ROZIE_EXT.length) + ext;
  let rel = relative(dirname(importerFile), siblingPath);
  let newSrc: string;
  if (isAbsolute(rel)) {
    // Another Windows drive: no relative form exists.
    newSrc = siblingPath.replace(/\\/g, '/');
  } else {
    rel = rel.replace(/\\/g, '/');
    newSrc = rel.startsWith('../') ? rel : `./${rel}`;
  }
  return { roziePath, siblingPath, newSrc };
}
