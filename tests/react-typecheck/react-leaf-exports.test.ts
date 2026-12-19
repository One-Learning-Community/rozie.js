/**
 * REACT-LEAF-EXPORTS — the dual-entry `exports` shape of every @rozie-ui React leaf
 * (quick task 261218-9ox, D-A).
 *
 * Condition order is the whole contract. Bundlers (Next.js, Vite client, webpack, esbuild,
 * Rollup) match `module`; Node and Vite's externalized SSR never do. Resolution takes the
 * first matching key in object order, so `module` must come after `types` and BEFORE
 * `import`: with `module` after `import`, every bundler would match `import` first, get the
 * Node entry and lose its first-paint CSS (the probe measured exactly that). `require` last.
 *
 * Also pinned: `./style.css` is exported (every rule of the package, for a `<link>` or an
 * explicit import), the top-level `module` / `main` fields agree, and `sideEffects` is either
 * absent or an array that lists `*.css` plus every entry file (never `false`, which would let
 * a bundler tree-shake the adopter away).
 *
 * Scans all 30 leaves; reads package.json only.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const UI_DIR = resolve(HERE, '../../packages/ui');

function leaves(): Array<{ family: string; pkg: Record<string, unknown> }> {
  const out: Array<{ family: string; pkg: Record<string, unknown> }> = [];
  for (const f of readdirSync(UI_DIR, { withFileTypes: true })) {
    if (!f.isDirectory()) continue;
    const p = join(UI_DIR, f.name, 'packages', 'react', 'package.json');
    if (existsSync(p)) out.push({ family: f.name, pkg: JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown> });
  }
  return out;
}

describe('REACT-LEAF-EXPORTS — dual-entry package.json shape', () => {
  it('every JS export has keys types, module, import, require pointing at the right files', () => {
    const all = leaves();
    expect(all.length).toBe(30);
    const failures: string[] = [];
    for (const { family, pkg } of all) {
      const exportsMap = pkg.exports as Record<string, unknown>;
      let jsExports = 0;
      for (const [sub, value] of Object.entries(exportsMap)) {
        if (value === null || typeof value !== 'object') continue;
        const v = value as Record<string, string>;
        const m = typeof v.import === 'string' ? /^\.\/dist\/(.+)\.mjs$/.exec(v.import) : null;
        if (!m) continue;
        jsExports++;
        const stem = m[1]!;
        const keys = Object.keys(v);
        if (JSON.stringify(keys) !== JSON.stringify(['types', 'module', 'import', 'require'])) {
          failures.push(`${family} ${sub}: keys ${JSON.stringify(keys)}, expected types, module, import, require`);
        }
        if (v.module !== `./dist/${stem}.bundler.mjs`) failures.push(`${family} ${sub}: module ${v.module}`);
        if (v.require !== `./dist/${stem}.cjs`) failures.push(`${family} ${sub}: require ${v.require}`);
        if (v.types !== `./dist/${stem}.d.mts`) failures.push(`${family} ${sub}: types ${v.types}`);
      }
      if (jsExports === 0) failures.push(`${family}: no JS export found`);
      if (exportsMap['./style.css'] !== './dist/style.css') {
        failures.push(`${family}: exports["./style.css"] is ${JSON.stringify(exportsMap['./style.css'])}`);
      }
      if (pkg.module !== './dist/index.bundler.mjs') failures.push(`${family}: top-level module is ${String(pkg.module)}`);
      if (pkg.main !== './dist/index.cjs') failures.push(`${family}: top-level main is ${String(pkg.main)}`);
    }
    expect(failures, `exports shape failures (${failures.length}):\n${failures.join('\n')}`).toEqual([]);
  });

  it('sideEffects is absent or lists the CSS files and every entry file, never false', () => {
    const failures: string[] = [];
    for (const { family, pkg } of leaves()) {
      const se = pkg.sideEffects;
      if (se === undefined) continue;
      if (!Array.isArray(se)) {
        failures.push(`${family}: sideEffects is ${JSON.stringify(se)}`);
        continue;
      }
      if (!se.includes('*.css')) failures.push(`${family}: sideEffects lacks "*.css"`);
      for (const value of Object.values(pkg.exports as Record<string, unknown>)) {
        if (value === null || typeof value !== 'object') continue;
        const v = value as Record<string, string>;
        if (typeof v.import !== 'string' || !/^\.\/dist\/.+\.mjs$/.test(v.import)) continue;
        for (const key of ['module', 'import', 'require']) {
          if (!se.includes(v[key])) failures.push(`${family}: sideEffects lacks ${v[key]}`);
        }
      }
    }
    expect(failures, `sideEffects failures (${failures.length}):\n${failures.join('\n')}`).toEqual([]);
  });
});
