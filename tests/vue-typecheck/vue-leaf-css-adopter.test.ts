/**
 * VUE-LEAF-CSS-ADOPTER — behavior of the CSS prelude every Vue leaf's dist/index.mjs starts
 * with (quick task 261218-8gr, D-2 revised).
 *
 * `vueLeafCssPrelude(key, css)` (packages/ui/vue-leaf-build.mjs) returns the source text that
 * is prepended to the entry chunk. These tests run that exact text in a node:vm context
 * against a hand-built fake document, so the contract is checked without a browser (the real
 * browser proof is csp-all-components.spec.ts):
 *
 *   - no `document` (SSR, plain Node): does nothing, throws nothing;
 *   - constructable stylesheets: ONE sheet appended to document.adoptedStyleSheets, no element;
 *   - idempotent per key: re-evaluation never adds a second sheet; changed CSS rewrites the
 *     existing sheet in place (HMR); a sheet someone removed is put back;
 *   - foreign sheets are never reordered or touched;
 *   - fallback: only without constructable sheets, or when adoption throws, one
 *     `<style data-rozie-style="<key>">` in document.head, also idempotent.
 */
import { describe, it, expect } from 'vitest';
import { runInNewContext, createContext } from 'node:vm';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const BUILD = pathToFileURL(resolve(HERE, '../../packages/ui/vue-leaf-build.mjs')).href;
const { vueLeafCssPrelude } = (await import(BUILD)) as { vueLeafCssPrelude: (key: string, css: string) => string };

class FakeSheet {
  text = '';
  replaced = 0;
  replaceSync(css: string): void {
    this.text = css;
    this.replaced++;
  }
}

class FakeStyle {
  attrs = new Map<string, string>();
  textContent = '';
  isConnected = false;
  setAttribute(k: string, v: string): void {
    this.attrs.set(k, v);
  }
  getAttribute(k: string): string | null {
    return this.attrs.get(k) ?? null;
  }
}

interface Env {
  ctx: Record<string, unknown>;
  doc: {
    head: { children: FakeStyle[]; appendChild(e: FakeStyle): FakeStyle };
    adoptedStyleSheets: unknown[];
    created: number;
    createElement(tag: string): FakeStyle;
  };
}

function makeEnv(opts: { constructable?: boolean; throwOnAdopt?: boolean; foreign?: FakeSheet[] } = {}): Env {
  const { constructable = true, throwOnAdopt = false, foreign = [] } = opts;
  const head = {
    children: [] as FakeStyle[],
    appendChild(e: FakeStyle) {
      e.isConnected = true;
      head.children.push(e);
      return e;
    },
  };
  const doc: Env['doc'] = {
    head,
    adoptedStyleSheets: [...foreign],
    created: 0,
    createElement(tag: string) {
      doc.created++;
      expect(tag).toBe('style');
      return new FakeStyle();
    },
  };
  if (throwOnAdopt) {
    const stored: unknown[] = [...foreign];
    Object.defineProperty(doc, 'adoptedStyleSheets', {
      get: () => stored,
      set: () => {
        throw new Error('adoption refused');
      },
      configurable: true,
      enumerable: true,
    });
  }
  const ctx: Record<string, unknown> = { document: doc };
  if (constructable) ctx.CSSStyleSheet = FakeSheet;
  else delete (doc as { adoptedStyleSheets?: unknown }).adoptedStyleSheets;
  createContext(ctx);
  return { ctx, doc };
}

const run = (env: Env, key: string, css: string): void => {
  runInNewContext(vueLeafCssPrelude(key, css), env.ctx);
};

describe('VUE-LEAF-CSS-ADOPTER — the prelude every Vue leaf starts with', () => {
  it('does nothing and does not throw when there is no document', () => {
    const ctx = createContext({});
    expect(() => runInNewContext(vueLeafCssPrelude('@rozie-ui/x-vue@1.0.0', '.a{color:red}'), ctx)).not.toThrow();
  });

  it('adopts one constructable sheet holding the CSS and creates no element', () => {
    const env = makeEnv();
    run(env, '@rozie-ui/x-vue@1.0.0', '.a{color:red}');
    expect(env.doc.adoptedStyleSheets).toHaveLength(1);
    expect((env.doc.adoptedStyleSheets[0] as FakeSheet).text).toBe('.a{color:red}');
    expect(env.doc.created).toBe(0);
    expect(env.doc.head.children).toHaveLength(0);
  });

  it('the same key again still leaves exactly one sheet', () => {
    const env = makeEnv();
    run(env, '@rozie-ui/x-vue@1.0.0', '.a{color:red}');
    run(env, '@rozie-ui/x-vue@1.0.0', '.a{color:red}');
    expect(env.doc.adoptedStyleSheets).toHaveLength(1);
    expect((env.doc.adoptedStyleSheets[0] as FakeSheet).replaced).toBe(1);
  });

  it('the same key with new CSS rewrites the same sheet object in place', () => {
    const env = makeEnv();
    run(env, '@rozie-ui/x-vue@1.0.0', '.a{color:red}');
    const first = env.doc.adoptedStyleSheets[0] as FakeSheet;
    run(env, '@rozie-ui/x-vue@1.0.0', '.a{color:blue}');
    expect(env.doc.adoptedStyleSheets).toHaveLength(1);
    expect(env.doc.adoptedStyleSheets[0]).toBe(first);
    expect(first.text).toBe('.a{color:blue}');
  });

  it('two keys give two sheets appended after a foreign sheet, which is left untouched', () => {
    const foreign = new FakeSheet();
    foreign.text = '.page{margin:0}';
    const env = makeEnv({ foreign: [foreign] });
    run(env, '@rozie-ui/a-vue@1.0.0', '.a{}');
    run(env, '@rozie-ui/b-vue@1.0.0', '.b{}');
    expect(env.doc.adoptedStyleSheets).toHaveLength(3);
    expect(env.doc.adoptedStyleSheets[0]).toBe(foreign);
    expect(foreign.text).toBe('.page{margin:0}');
    expect(foreign.replaced).toBe(0);
    expect((env.doc.adoptedStyleSheets[1] as FakeSheet).text).toBe('.a{}');
    expect((env.doc.adoptedStyleSheets[2] as FakeSheet).text).toBe('.b{}');
  });

  it('a sheet someone removed is re-appended on re-evaluation', () => {
    const env = makeEnv();
    run(env, '@rozie-ui/x-vue@1.0.0', '.a{}');
    const sheet = env.doc.adoptedStyleSheets[0];
    env.doc.adoptedStyleSheets = [];
    run(env, '@rozie-ui/x-vue@1.0.0', '.a{}');
    expect(env.doc.adoptedStyleSheets).toHaveLength(1);
    expect(env.doc.adoptedStyleSheets[0]).toBe(sheet);
  });

  it('without constructable stylesheets it creates one data-rozie-style element, updated (not duplicated) on re-evaluation', () => {
    const env = makeEnv({ constructable: false });
    run(env, '@rozie-ui/x-vue@1.0.0', '.a{color:red}');
    expect(env.doc.head.children).toHaveLength(1);
    const el = env.doc.head.children[0]!;
    expect(el.getAttribute('data-rozie-style')).toBe('@rozie-ui/x-vue@1.0.0');
    expect(el.textContent).toBe('.a{color:red}');
    run(env, '@rozie-ui/x-vue@1.0.0', '.a{color:blue}');
    expect(env.doc.head.children).toHaveLength(1);
    expect(env.doc.created).toBe(1);
    expect(el.textContent).toBe('.a{color:blue}');
  });

  it('falls back to one style element when the adoptedStyleSheets setter throws', () => {
    const env = makeEnv({ throwOnAdopt: true });
    expect(() => run(env, '@rozie-ui/x-vue@1.0.0', '.a{}')).not.toThrow();
    expect(env.doc.head.children).toHaveLength(1);
    expect(env.doc.head.children[0]!.getAttribute('data-rozie-style')).toBe('@rozie-ui/x-vue@1.0.0');
    run(env, '@rozie-ui/x-vue@1.0.0', '.a{}');
    expect(env.doc.head.children).toHaveLength(1);
  });
});
