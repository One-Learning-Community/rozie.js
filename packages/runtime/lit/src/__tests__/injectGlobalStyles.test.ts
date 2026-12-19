/**
 * Quick task 260521-qsh — injectGlobalStyles tests for @rozie/runtime-lit.
 * Quick 261217-4fe (strict CSP, D-5) — constructable stylesheets.
 *
 * D-LIT-15 idempotent global-styles injection. Where constructable stylesheets are available the
 * CSS is delivered as ONE `CSSStyleSheet` per id adopted into `document.adoptedStyleSheets`
 * (first-call order, foreign sheets never move), because a page with `style-src 'self'` refuses
 * the `<style>` element the runtime used to append. A `<style data-rozie-global-id>` in
 * document.head is only the fallback, where constructable stylesheets are missing or adoption
 * throws. A second call with the same id is a no-op either way (first call wins).
 * The `typeof document === 'undefined'` SSR guard is unreachable under
 * happy-dom and carries a justified /* v8 ignore *\/ in injectGlobalStyles.ts.
 *
 * Every case uses unique ids: the id -> sheet map is module state.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { injectGlobalStyles } from '../injectGlobalStyles.js';

afterEach(() => {
  // Drain any injected <style> markers and adopted sheets between cases.
  for (const el of Array.from(document.head.querySelectorAll('style[data-rozie-global-id]'))) {
    el.remove();
  }
  (document as unknown as { adoptedStyleSheets: CSSStyleSheet[] }).adoptedStyleSheets = [];
  vi.unstubAllGlobals();
});

const injected = (): NodeListOf<Element> => document.head.querySelectorAll('style[data-rozie-global-id]');
const docSheets = (): CSSStyleSheet[] => [...(document as unknown as { adoptedStyleSheets: CSSStyleSheet[] }).adoptedStyleSheets];
const sheetText = (sh: CSSStyleSheet): string =>
  Array.from(sh.cssRules)
    .map((r) => r.cssText)
    .join('\n');
const docIndex = (needle: string): number => docSheets().findIndex((sh) => sheetText(sh).includes(needle));

describe('injectGlobalStyles — runtime-lit, constructable stylesheets', () => {
  it('first call adopts one sheet into the document and creates no <style>', () => {
    injectGlobalStyles('rozie-modal-global', ':root { --z: 9999; }');
    expect(injected()).toHaveLength(0);
    expect(docSheets()).toHaveLength(1);
    expect(sheetText(docSheets()[0]!)).toContain('--z');
  });

  it('second call with the same id is a no-op (still exactly one sheet, first css wins)', () => {
    injectGlobalStyles('rozie-dup', ':root { --dup-a: 1; }');
    injectGlobalStyles('rozie-dup', ':root { --dup-b: 2; }');
    expect(docSheets()).toHaveLength(1);
    expect(sheetText(docSheets()[0]!)).toContain('--dup-a');
    expect(sheetText(docSheets()[0]!)).not.toContain('--dup-b');
    expect(injected()).toHaveLength(0);
  });

  it('two different ids adopt two sheets in first-call order', () => {
    injectGlobalStyles('rozie-one', ':root { --one: 1; }');
    injectGlobalStyles('rozie-two', ':root { --two: 2; }');
    expect(injected()).toHaveLength(0);
    expect(docSheets()).toHaveLength(2);
    expect(docIndex('--one')).toBe(0);
    expect(docIndex('--two')).toBe(1);
    // a repeat of the first id does not move it
    injectGlobalStyles('rozie-one', ':root { --one: 9; }');
    expect(docIndex('--one')).toBe(0);
    expect(docSheets()).toHaveLength(2);
  });

  it('a foreign sheet already adopted keeps its position; ours follow it, in first-call order; nothing moves', () => {
    const foreign = new CSSStyleSheet();
    foreign.replaceSync('.foreign-x { color: green; }');
    (document as unknown as { adoptedStyleSheets: CSSStyleSheet[] }).adoptedStyleSheets = [foreign];
    injectGlobalStyles('rozie-after-foreign-1', ':root { --af1: 1; }');
    injectGlobalStyles('rozie-after-foreign-2', ':root { --af2: 2; }');
    expect(docSheets()[0]).toBe(foreign);
    expect(docIndex('--af1')).toBe(1);
    expect(docIndex('--af2')).toBe(2);
    // a foreign sheet adopted AFTER ours stays after ours
    const late = new CSSStyleSheet();
    late.replaceSync('.late-x { color: blue; }');
    (document as unknown as { adoptedStyleSheets: CSSStyleSheet[] }).adoptedStyleSheets = [...docSheets(), late];
    injectGlobalStyles('rozie-after-foreign-3', ':root { --af3: 3; }');
    expect(docSheets()).toHaveLength(5);
    expect(docSheets()[3]).toBe(late);
    expect(docIndex('--af3')).toBe(4);
  });
});

describe('injectGlobalStyles — runtime-lit, <style> fallback', () => {
  it('without constructable stylesheets, appends a <style> with the id attribute + css textContent', () => {
    vi.stubGlobal('CSSStyleSheet', undefined);
    injectGlobalStyles('rozie-fallback', ':root { --fb: 1; }');
    expect(injected()).toHaveLength(1);
    const styleEl = injected()[0]!;
    expect(styleEl.tagName).toBe('STYLE');
    expect(styleEl.getAttribute('data-rozie-global-id')).toBe('rozie-fallback');
    expect(styleEl.textContent).toBe(':root { --fb: 1; }');
    expect(docSheets()).toHaveLength(0);
  });

  it('the fallback is idempotent too (a second call with the same id adds nothing, first css wins)', () => {
    vi.stubGlobal('CSSStyleSheet', undefined);
    injectGlobalStyles('rozie-fallback-dup', ':root { --fbd: 1; }');
    injectGlobalStyles('rozie-fallback-dup', ':root { --fbd: 2; }');
    expect(injected()).toHaveLength(1);
    expect(injected()[0]!.textContent).toBe(':root { --fbd: 1; }');
  });

  it('adoption that throws falls back to a <style> and nothing propagates', () => {
    Object.defineProperty(document, 'adoptedStyleSheets', {
      configurable: true,
      get: () => [],
      set: () => {
        throw new Error('adoption refused');
      },
    });
    try {
      expect(() => injectGlobalStyles('rozie-throws', ':root { --th: 1; }')).not.toThrow();
      expect(injected()).toHaveLength(1);
      expect(injected()[0]!.textContent).toBe(':root { --th: 1; }');
    } finally {
      delete (document as unknown as Record<string, unknown>).adoptedStyleSheets;
    }
  });

  it('an id with CSS-syntactic chars round-trips through CSS.escape without throwing', () => {
    // The CSS.escape() call protects the querySelector against syntactic chars
    // (], \, etc.). Note: happy-dom's selector engine does not match an
    // attribute selector whose value contains an escaped backslash/bracket, so
    // the idempotency lookup itself cannot be exercised for such an id under
    // happy-dom — the contract verified here is "does not throw".
    vi.stubGlobal('CSSStyleSheet', undefined);
    const trickyId = 'a]b\\c';
    expect(() => injectGlobalStyles(trickyId, ':root { --x: 1; }')).not.toThrow();
    expect(injected()).toHaveLength(1);
    expect(injected()[0]!.getAttribute('data-rozie-global-id')).toBe(trickyId);
  });
});
