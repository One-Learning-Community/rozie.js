/**
 * REACT-LEAF-CSS-ADOPTER — behavior of the CSS prelude every React leaf's Node entries
 * (dist/<N>.mjs, dist/<N>.cjs) start with (quick task 261218-9ox, D-A, L-2).
 *
 * `reactLeafCssPrelude(key, css)` (packages/ui/react-leaf-build.mjs) wraps the shared
 * `leafCssPrelude` generator (packages/ui/leaf-css-prelude.mjs) with the React registry
 * `Symbol.for('rozie.react-leaf-css')`. The text runs here in a node:vm context against a
 * reduced fake document, so the contract is checked without a browser. The full
 * fallback / HMR / throwing matrix of the shared generator lives in
 * tests/vue-typecheck/vue-leaf-css-adopter.test.ts; this file proves the React wrapper:
 *
 *   - no `document`: does nothing, throws nothing;
 *   - one constructable sheet per key, no element;
 *   - two keys (a leaf with two CSS files) give two sheets, in order; re-evaluation keeps two;
 *   - the Vue and React registries are separate, so a page holding both kinds of leaf keeps
 *     both sheets even for equal keys;
 *   - `reactLeafCssPrelude` is exactly `leafCssPrelude` with the React registry and banner.
 */
import { describe, it, expect } from 'vitest';
import { runInNewContext, createContext } from 'node:vm';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const UI = resolve(HERE, '../../packages/ui');
const { reactLeafCssPrelude } = (await import(pathToFileURL(resolve(UI, 'react-leaf-build.mjs')).href)) as {
  reactLeafCssPrelude: (key: string, css: string) => string;
};
const { leafCssPrelude } = (await import(pathToFileURL(resolve(UI, 'leaf-css-prelude.mjs')).href)) as {
  leafCssPrelude: (o: { registry: string; banner: string }, key: string, css: string) => string;
};
const { vueLeafCssPrelude } = (await import(pathToFileURL(resolve(UI, 'vue-leaf-build.mjs')).href)) as {
  vueLeafCssPrelude: (key: string, css: string) => string;
};

class FakeSheet {
  text = '';
  replaceSync(css: string): void {
    this.text = css;
  }
}

function makeEnv(): { ctx: Record<string, unknown>; doc: { adoptedStyleSheets: FakeSheet[]; created: number; head: { appendChild(e: unknown): void } } } {
  const doc = {
    adoptedStyleSheets: [] as FakeSheet[],
    created: 0,
    head: { appendChild(_e: unknown): void {} },
    createElement(): never {
      doc.created++;
      throw new Error('no element expected');
    },
  };
  const ctx: Record<string, unknown> = { document: doc, CSSStyleSheet: FakeSheet };
  createContext(ctx);
  return { ctx, doc };
}

describe('REACT-LEAF-CSS-ADOPTER — the prelude every React Node entry starts with', () => {
  it('does nothing and does not throw when there is no document', () => {
    const ctx = createContext({});
    expect(() => runInNewContext(reactLeafCssPrelude('@rozie-ui/x-react@1.0.0/X.css', '.a{color:red}'), ctx)).not.toThrow();
  });

  it('adopts one constructable sheet per key and creates no element', () => {
    const { ctx, doc } = makeEnv();
    runInNewContext(reactLeafCssPrelude('@rozie-ui/x-react@1.0.0/X.css', '.a{color:red}'), ctx);
    expect(doc.adoptedStyleSheets).toHaveLength(1);
    expect(doc.adoptedStyleSheets[0]!.text).toBe('.a{color:red}');
    expect(doc.created).toBe(0);
  });

  it('two keys give two sheets in order, and re-evaluating both keeps exactly two', () => {
    const { ctx, doc } = makeEnv();
    const a = reactLeafCssPrelude('@rozie-ui/x-react@1.0.0/X.css', '.a{}');
    const b = reactLeafCssPrelude('@rozie-ui/x-react@1.0.0/X.global.css', '.b{}');
    runInNewContext(a, ctx);
    runInNewContext(b, ctx);
    expect(doc.adoptedStyleSheets.map((s) => s.text)).toEqual(['.a{}', '.b{}']);
    runInNewContext(a, ctx);
    runInNewContext(b, ctx);
    expect(doc.adoptedStyleSheets.map((s) => s.text)).toEqual(['.a{}', '.b{}']);
  });

  it('the Vue and React registries are separate: equal keys in one context give two sheets', () => {
    const { ctx, doc } = makeEnv();
    runInNewContext(vueLeafCssPrelude('@rozie-ui/x@1.0.0', '.v{}'), ctx);
    runInNewContext(reactLeafCssPrelude('@rozie-ui/x@1.0.0', '.r{}'), ctx);
    expect(doc.adoptedStyleSheets.map((s) => s.text)).toEqual(['.v{}', '.r{}']);
  });

  it('reactLeafCssPrelude is leafCssPrelude with the React registry and banner', () => {
    const css = '.a[data-rozie-s-1]{color:red}\n/* — */\n';
    const text = reactLeafCssPrelude('@rozie-ui/x-react@1.0.0/X.css', css);
    expect(text).toContain('"rozie.react-leaf-css"');
    expect(text).not.toContain('rozie.vue-leaf-css');
    const banner = text.split('\n')[0]!;
    expect(banner).toMatch(/^\/\* .*dist\/style\.css.* \*\/$/);
    expect(text).toBe(leafCssPrelude({ registry: 'rozie.react-leaf-css', banner }, '@rozie-ui/x-react@1.0.0/X.css', css));
  });
});
