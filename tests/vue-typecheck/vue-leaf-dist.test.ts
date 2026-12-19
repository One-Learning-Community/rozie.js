/**
 * VUE-LEAF-DIST — the published shape of every @rozie-ui Vue leaf's dist
 * (quick task 261217-4fe, bugs #2 and #3). Scans all 30 leaves; needs them built
 * (turbo builds them before this package's tests: they are devDependencies).
 *
 * Bug #2 (strict CSP): a leaf used to inline its component CSS into the JS and
 * inject a `<style>` element at import time, which a `style-src` policy without
 * 'unsafe-inline' refuses. Now dist/style.css is a real file that dist/index.mjs
 * imports, so the consumer's bundler extracts it, and no JS creates a style element.
 *
 * Bug #3: dist/index.d.ts re-exported './X.vue' while dist only held X.vue.d.ts.
 * Now the declarations are X.d.ts and the barrel re-exports './X.js'.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const UI_DIR = resolve(HERE, '../../packages/ui');

interface Leaf {
  family: string;
  dir: string;
  dist: string;
  pkg: Record<string, unknown>;
}

function leaves(): Leaf[] {
  const out: Leaf[] = [];
  for (const f of readdirSync(UI_DIR, { withFileTypes: true })) {
    if (!f.isDirectory()) continue;
    const dir = join(UI_DIR, f.name, 'packages', 'vue');
    const pkgPath = join(dir, 'package.json');
    if (!existsSync(pkgPath)) continue;
    out.push({ family: f.name, dir, dist: join(dir, 'dist'), pkg: JSON.parse(readFileSync(pkgPath, 'utf8')) });
  }
  return out;
}

function walk(dir: string, pred: (p: string) => boolean, acc: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, pred, acc);
    else if (pred(p)) acc.push(p);
  }
  return acc;
}

/** Relative specifiers in a declaration file: `from '...'`, `import('...')`, bare `import '...'`. */
function relativeSpecifiers(source: string): string[] {
  const re = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]*)\1/g;
  const specs: string[] = [];
  for (let m = re.exec(source); m; m = re.exec(source)) specs.push(m[2]!);
  return specs;
}

/** Does a relative declaration specifier resolve to an existing .d.ts file? */
function resolvesToDeclaration(fromFile: string, spec: string): boolean {
  const base = resolve(dirname(fromFile), spec);
  if (spec.endsWith('.js')) return existsSync(base.slice(0, -3) + '.d.ts');
  if (spec.endsWith('.mjs')) return existsSync(base.slice(0, -4) + '.d.mts');
  if (spec.endsWith('.vue')) return false; // never: vue-tsc under NodeNext cannot resolve it
  return existsSync(base + '.d.ts') || existsSync(join(base, 'index.d.ts'));
}

describe('VUE-LEAF-DIST — all 30 @rozie-ui Vue leaves', () => {
  const all = leaves();

  it('finds every Vue leaf', () => {
    expect(all.length).toBe(30);
  });

  it('every leaf is built (dist/index.mjs exists)', () => {
    const missing = all.filter((l) => !existsSync(join(l.dist, 'index.mjs'))).map((l) => l.family);
    expect(missing, `leaves without dist/index.mjs: ${missing.join(', ')}`).toEqual([]);
  });

  it('dist/style.css exists and is non-empty', () => {
    const bad = all
      .filter((l) => !existsSync(join(l.dist, 'style.css')) || statSync(join(l.dist, 'style.css')).size === 0)
      .map((l) => l.family);
    expect(bad, `leaves without a non-empty dist/style.css: ${bad.join(', ')}`).toEqual([]);
  });

  it('the first statement of dist/index.mjs imports ./style.css', () => {
    const bad = all
      .filter((l) => {
        const js = readFileSync(join(l.dist, 'index.mjs'), 'utf8');
        // Skip leading whitespace and comments; the first statement must be the CSS import.
        const head = js.replace(/^(?:\s+|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)+/, '');
        return !/^import\s*(?:\(\s*)?["']\.\/style\.css["']/.test(head);
      })
      .map((l) => l.family);
    expect(bad, `leaves whose dist/index.mjs does not start with import "./style.css": ${bad.join(', ')}`).toEqual([]);
  });

  it('no dist script creates a style element at runtime', () => {
    const bad: string[] = [];
    for (const l of all) {
      for (const f of walk(l.dist, (p) => /\.(mjs|js|cjs)$/.test(p))) {
        if (/createElement\(\s*["'`]style["'`]\s*\)/.test(readFileSync(f, 'utf8'))) bad.push(`${l.family}: ${f.slice(l.dist.length + 1)}`);
      }
    }
    expect(bad, `dist scripts that create a <style> element:\n${bad.join('\n')}`).toEqual([]);
  });

  it('no dist file name ends in .vue.d.ts', () => {
    const bad: string[] = [];
    for (const l of all) {
      for (const f of walk(l.dist, (p) => p.endsWith('.vue.d.ts'))) bad.push(`${l.family}: ${f.slice(l.dist.length + 1)}`);
    }
    expect(bad, `declaration files still named *.vue.d.ts:\n${bad.join('\n')}`).toEqual([]);
  });

  it('every relative specifier in dist/**/*.d.ts resolves to an existing declaration file', () => {
    const bad: string[] = [];
    for (const l of all) {
      for (const f of walk(l.dist, (p) => p.endsWith('.d.ts'))) {
        for (const spec of relativeSpecifiers(readFileSync(f, 'utf8'))) {
          if (!resolvesToDeclaration(f, spec)) bad.push(`${l.family}: ${f.slice(l.dist.length + 1)} -> ${spec}`);
        }
      }
    }
    expect(bad, `unresolvable relative specifiers in declarations (${bad.length}):\n${bad.slice(0, 40).join('\n')}`).toEqual([]);
  });

  it('package.json sideEffects is never false and, when an array, covers *.css; ./style.css is exported', () => {
    const bad: string[] = [];
    for (const l of all) {
      const se = l.pkg.sideEffects;
      if (se === false) bad.push(`${l.family}: sideEffects is false (a bundler would drop the CSS import)`);
      else if (Array.isArray(se) && !(se.includes('*.css') && se.includes('**/*.css'))) {
        bad.push(`${l.family}: sideEffects array does not cover *.css and **/*.css (${JSON.stringify(se)})`);
      }
      const exp = l.pkg.exports as Record<string, unknown> | undefined;
      if (exp?.['./style.css'] !== './dist/style.css') bad.push(`${l.family}: exports["./style.css"] is ${JSON.stringify(exp?.['./style.css'])}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
