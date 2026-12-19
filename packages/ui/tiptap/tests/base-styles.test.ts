/**
 * base-styles.test.ts — TipTap's own base rules ship in the wrapper's component CSS
 * (quick 261217-4fe, decision D-7).
 *
 * @tiptap/core appends `<style data-tiptap-style>` to document.head when an Editor is built with
 * `injectCSS: true` (the default). A page whose CSP has `style-src` without 'unsafe-inline' refuses
 * that element and the editor loses TipTap's base styling. The wrapper builds the editor with
 * `injectCSS: false` and carries the same rules in its own `<style>` block, in the `:root { }`
 * engine-DOM escape hatch (the ProseMirror element is engine-built, so it never carries Rozie's
 * scope attribute), where every target delivers them through its normal CSP-safe CSS path.
 *
 * Reads source files with readFileSync('utf8') (the .rozie has an em-dash; a plain grep would call
 * it binary). The drift guard reads @tiptap/core's own style source, so an upgrade that changes
 * TipTap's rules fails here instead of silently drifting.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = readFileSync(resolve(HERE, '../src/TipTap.rozie'), 'utf8');
const require = createRequire(import.meta.url);

/** The CSS template literal TipTap injects, from @tiptap/core's own source. */
function tiptapStyleSource(): string {
  // `package.json` is not an exported subpath: resolve the entry and walk up to the package root.
  let dir = dirname(require.resolve('@tiptap/core'));
  while (!existsSync(resolve(dir, 'package.json'))) dir = dirname(dir);
  const src = readFileSync(resolve(dir, 'src/style.ts'), 'utf8');
  const m = /export const style = `([\s\S]*?)`/.exec(src);
  if (!m) throw new Error('could not read the style template literal from @tiptap/core/src/style.ts');
  return m[1]!;
}

/** Drop comments and every whitespace run so formatting differences do not matter. */
const squash = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, '');

/** The wrapper's `<style>` block. */
function styleBlock(): string {
  const start = SOURCE.lastIndexOf('<style>');
  const end = SOURCE.lastIndexOf('</style>');
  if (start < 0 || end < start) throw new Error('no <style> block in TipTap.rozie');
  return SOURCE.slice(start + '<style>'.length, end);
}

describe('TipTap base rules (D-7)', () => {
  it('builds the editor with injectCSS: false', () => {
    const at = SOURCE.indexOf('editor = new Editor({');
    expect(at).toBeGreaterThan(0);
    const options = SOURCE.slice(at, at + 600);
    expect(options).toMatch(/injectCSS:\s*false/);
  });

  it("ships every rule of @tiptap/core's injected style in the wrapper's :root { } engine block", () => {
    const core = tiptapStyleSource();
    // Split TipTap's CSS into top-level rules (brace-depth aware) and require each to appear,
    // squashed, in the wrapper's style block.
    const rules: string[] = [];
    let depth = 0;
    let startAt = 0;
    for (let i = 0; i < core.length; i++) {
      const ch = core[i];
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          rules.push(core.slice(startAt, i + 1));
          startAt = i + 1;
        }
      }
    }
    expect(rules.length).toBeGreaterThan(8);
    const block = squash(styleBlock());
    const missing = rules.filter((r) => !block.includes(squash(r)));
    expect(missing).toEqual([]);
  });

  it('puts them inside a :root { } block, not as top-level (scoped) rules', () => {
    const style = styleBlock();
    const at = style.indexOf('.ProseMirror {');
    expect(at).toBeGreaterThan(0);
    // Walk back to the enclosing block opener and check it is a bare `:root {`.
    let depth = 0;
    let open = -1;
    for (let i = at - 1; i >= 0; i--) {
      const ch = style[i];
      if (ch === '}') depth++;
      else if (ch === '{') {
        if (depth === 0) {
          open = i;
          break;
        }
        depth--;
      }
    }
    expect(open).toBeGreaterThan(0);
    expect(style.slice(Math.max(0, open - 10), open).trim().endsWith(':root')).toBe(true);
  });
});
