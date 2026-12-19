/**
 * Quick 261216-51e — runtime unit tests for the Solid style sink.
 *
 * `__rozieRegisterStyle(key, local, document, engine)` records a component's CSS at module load
 * (no DOM access). `__rozieStyleSink(key)` returns a per-instance closure the compiled component
 * calls from a `ref` on each anchor element; the sink attaches the CSS to the anchor's root node
 * once the component has mounted: a shared constructable sheet in a shadow root, a constructable
 * sheet adopted into `document.adoptedStyleSheets` for the light DOM.
 *
 * Quick 261217-4fe (strict CSP): every document-level sheet (head mode, root mode's light-DOM sink
 * and its :global sink) is a constructable stylesheet adopted by the document, so a page with
 * `style-src 'self'` does not refuse it. A `<style data-rozie-style>` element in document.head is
 * only the fallback, where constructable stylesheets are missing or adoption throws.
 *
 * Each attach runs inside `createRoot` with the anchor appended inside the same callback, so the
 * sink's `onMount` flushes when `createRoot` returns. Every case uses unique keys because the
 * registry is module state.
 */
import { createRoot, onMount } from 'solid-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { __rozieInjectStyle, __rozieRegisterStyle, __rozieStyleSink } from '../index.js';

const disposers: Array<() => void> = [];
afterEach(() => {
  for (const d of disposers.splice(0)) d();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

function mkRoot(): ShadowRoot {
  return document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
}

/** One component instance: create the sink, append an anchor to `parent`, hand it to the sink. */
function attach(key: string, parent: Node): HTMLElement {
  let el!: HTMLElement;
  createRoot((dispose) => {
    disposers.push(dispose);
    const sink = __rozieStyleSink(key);
    el = parent.appendChild(document.createElement('div'));
    sink(el);
  });
  return el;
}

const sheets = (root: ShadowRoot): CSSStyleSheet[] => [...((root as any).adoptedStyleSheets as CSSStyleSheet[])];
const sheetText = (sheet: CSSStyleSheet): string =>
  Array.from(sheet.cssRules)
    .map((r) => r.cssText)
    .join('\n');
/** Sheets adopted by the document, in cascade order. */
const docSheets = (): CSSStyleSheet[] => [...((document as any).adoptedStyleSheets as CSSStyleSheet[])];
const docTexts = (): string[] => docSheets().map(sheetText);
const docSheetFor = (needle: string): CSSStyleSheet | undefined =>
  docSheets().find((sh) => sheetText(sh).includes(needle));
/** Index, in cascade order, of the document sheet that holds `needle`. */
const docIndex = (needle: string): number => docTexts().findIndex((t) => t.includes(needle));
const headEl = (id: string): HTMLStyleElement | undefined =>
  [...document.head.querySelectorAll<HTMLStyleElement>('style[data-rozie-style]')].find(
    (e) => e.getAttribute('data-rozie-style') === id,
  );
const headIds = (): string[] =>
  [...document.head.querySelectorAll('style[data-rozie-style]')].map((e) => e.getAttribute('data-rozie-style')!);

describe('__rozieRegisterStyle + __rozieStyleSink', () => {
  it('U1 shadow root: shared sheet = local then engine; :root part and engine go to head :global', () => {
    __rozieRegisterStyle('K1', '.a{color:red}', ':root{--k1:1}', '.e{color:blue}');
    const root = mkRoot();
    attach('K1', root);
    const adopted = sheets(root);
    expect(adopted).toHaveLength(1);
    const text = sheetText(adopted[0]!);
    expect(text).toContain('.a');
    expect(text).toContain('.e');
    expect(text.indexOf('.a')).toBeLessThan(text.indexOf('.e'));
    expect(text).not.toContain('--k1');
    expect(headEl('K1')).toBeUndefined();
    // the :root part and the engine rules go to the document as ONE adopted sheet, no <style>
    expect(headEl('K1:global')).toBeUndefined();
    const global = docSheetFor('--k1');
    expect(global).toBeDefined();
    const globalText = sheetText(global!);
    expect(globalText).toContain('.e');
    expect(globalText.indexOf('--k1')).toBeLessThan(globalText.indexOf('.e'));
    expect(globalText).not.toContain('.a');

    __rozieRegisterStyle('K1b', '.b{color:red}', '', '');
    const root2 = mkRoot();
    const before = docSheets().length;
    attach('K1b', root2);
    expect(sheets(root2)).toHaveLength(1);
    expect(docSheets()).toHaveLength(before);
  });

  it('U2 light DOM: one adopted document sheet with local, document and engine in that order, no <style>', () => {
    __rozieRegisterStyle('K2', '.k2a{color:red}', ':root{--k2:1}', '.k2e{color:blue}');
    const before = docSheets().length;
    attach('K2', document.body);
    expect(headEl('K2')).toBeUndefined();
    expect(docSheets()).toHaveLength(before + 1);
    const text = sheetText(docSheetFor('.k2a')!);
    expect(text.indexOf('.k2a')).toBeLessThan(text.indexOf('--k2'));
    expect(text.indexOf('--k2')).toBeLessThan(text.indexOf('.k2e'));
    __rozieRegisterStyle('K2b', '.k2b{color:red}', '', '');
    attach('K2b', document.body);
    expect(headEl('K2b')).toBeUndefined();
    expect(sheetText(docSheetFor('.k2b')!)).not.toContain('--');
    // a second anchor of the same component adds nothing
    attach('K2b', document.body);
    expect(docSheets().filter((sh) => sheetText(sh).includes('.k2b'))).toHaveLength(1);
  });

  it('U3 ordering follows registration order, in a shadow root and in the light DOM', () => {
    __rozieRegisterStyle('K3A', '.k3a{color:red}', '', '');
    __rozieRegisterStyle('K3B', '.k3b{color:red}', '', '');
    const root = mkRoot();
    const foreign = new CSSStyleSheet();
    foreign.replaceSync('.foreign{color:green}');
    (root as any).adoptedStyleSheets = [foreign];
    attach('K3B', root);
    attach('K3A', root);
    const adopted = sheets(root);
    expect(adopted).toHaveLength(3);
    expect(adopted[0]).toBe(foreign);
    expect(sheetText(adopted[1]!)).toContain('.k3a');
    expect(sheetText(adopted[2]!)).toContain('.k3b');

    // Head mode takes its registration order from the same counter as root mode: K3Head is
    // first called AFTER K3A and K3B were registered, so it sorts after both. A foreign sheet
    // adopted by the document never moves.
    const docForeign = new CSSStyleSheet();
    docForeign.replaceSync('.docforeign{color:green}');
    (document as any).adoptedStyleSheets = [...docSheets(), docForeign];
    const foreignAt = docSheets().indexOf(docForeign);
    __rozieInjectStyle('K3Head', '.k3head{color:red}');
    attach('K3B', document.body);
    attach('K3A', document.body);
    expect(docIndex('.k3a')).toBeGreaterThanOrEqual(0);
    expect(docIndex('.k3a')).toBeLessThan(docIndex('.k3b'));
    expect(docIndex('.k3b')).toBeLessThan(docIndex('.k3head'));
    // the foreign sheet kept its slot relative to the sheets that were already there
    expect(docSheets().indexOf(docForeign)).toBe(foreignAt);
    expect(headIds()).not.toContain('K3A');
    expect(headIds()).not.toContain('K3Head');
  });

  it('U4 dedupe within a root, share the sheet across roots', () => {
    __rozieRegisterStyle('K4', '.k4{color:red}', '', '');
    const r1 = mkRoot();
    attach('K4', r1);
    attach('K4', r1);
    expect(sheets(r1)).toHaveLength(1);
    const r2 = mkRoot();
    attach('K4', r2);
    expect(sheets(r2)[0]).toBe(sheets(r1)[0]);
  });

  it('U5 the sink attaches before a user onMount of the same component', () => {
    __rozieRegisterStyle('K5', '.k5{color:red}', '', '');
    const root = mkRoot();
    let seen = -1;
    createRoot((dispose) => {
      disposers.push(dispose);
      const sink = __rozieStyleSink('K5');
      onMount(() => {
        seen = sheets(root).length;
      });
      sink(root.appendChild(document.createElement('div')));
    });
    expect(seen).toBe(1);
  });

  it('U6 a late anchor (after the sink flushed) attaches through its own onMount', () => {
    __rozieRegisterStyle('K6', '.k6{color:red}', '', '');
    const r1 = mkRoot();
    const r2 = mkRoot();
    let sink!: (el: Element) => void;
    createRoot((dispose) => {
      disposers.push(dispose);
      sink = __rozieStyleSink('K6');
      sink(r1.appendChild(document.createElement('div')));
    });
    expect(sheets(r1)).toHaveLength(1);
    expect(sheets(r2)).toHaveLength(0);
    createRoot((dispose) => {
      disposers.push(dispose);
      sink(r2.appendChild(document.createElement('div')));
    });
    expect(sheets(r2)).toHaveLength(1);
  });

  it('U7 HMR: re-registering updates the same sheet and head elements, keeps the order slot', () => {
    __rozieRegisterStyle('K7A', '.k7a{color:red}', '', '');
    __rozieRegisterStyle('K7B', '.k7b{color:red}', '', '');
    const root = mkRoot();
    attach('K7A', root);
    attach('K7A', document.body);
    const sheet = sheets(root)[0]!;
    const docSheet = docSheetFor('.k7a')!;
    const docCount = docSheets().length;
    __rozieRegisterStyle('K7A', '.k7a{color:blue}', ':root{--k7:1}', '');
    expect(sheets(root)[0]).toBe(sheet);
    expect(sheetText(sheet)).toContain('blue');
    // the document sheet is rewritten in place (same object, same slot), nothing is added
    expect(docSheets()).toHaveLength(docCount);
    expect(docSheetFor('.k7a')).toBe(docSheet);
    expect(sheetText(docSheet)).toContain('blue');
    expect(sheetText(docSheet)).toContain('--k7');
    // order slot unchanged: K7A still sorts before K7B
    const root2 = mkRoot();
    attach('K7B', root2);
    attach('K7A', root2);
    expect(sheetText(sheets(root2)[0]!)).toContain('.k7a');
    expect(sheetText(sheets(root2)[1]!)).toContain('.k7b');
  });

  it('U8 a sink for a never-registered key attaches nothing and does not throw', () => {
    const root = mkRoot();
    const before = headIds().length;
    const docBefore = docSheets().length;
    expect(() => attach('K8-never-registered', root)).not.toThrow();
    expect(sheets(root)).toHaveLength(0);
    expect(headIds()).toHaveLength(before);
    expect(docSheets()).toHaveLength(docBefore);
  });

  it('U9 head mode: one adopted document sheet, no <style>, updated in place by a repeat call', () => {
    const before = docSheets().length;
    __rozieInjectStyle('K9', '.k9{color:red}');
    expect(document.head.querySelectorAll('style[data-rozie-style="K9"]')).toHaveLength(0);
    expect(docSheets()).toHaveLength(before + 1);
    const sheet = docSheetFor('.k9')!;
    expect(sheetText(sheet)).toContain('red');
    __rozieInjectStyle('K9', '.k9{color:blue}');
    expect(docSheets()).toHaveLength(before + 1);
    expect(docSheetFor('.k9')).toBe(sheet);
    expect(sheetText(sheet)).toContain('blue');
    expect(sheetText(sheet)).not.toContain('red');
  });

  it('U9b head mode: two keys keep their first-call order, whichever updates later', () => {
    __rozieInjectStyle('K9first', '.k9first{color:red}');
    __rozieInjectStyle('K9second', '.k9second{color:red}');
    __rozieInjectStyle('K9first', '.k9first{color:blue}');
    expect(docIndex('.k9first')).toBeGreaterThanOrEqual(0);
    expect(docIndex('.k9first')).toBeLessThan(docIndex('.k9second'));
  });

  it('U9c a head-mode wrapper registered before a root-mode consumer sorts before it (one shared order)', () => {
    __rozieInjectStyle('K9wrap', '.k9wrap{color:red}');
    __rozieRegisterStyle('K9cons', '.k9cons{color:red}', '', '');
    attach('K9cons', document.body);
    expect(docIndex('.k9wrap')).toBeLessThan(docIndex('.k9cons'));
  });
});

describe('document fallback without constructable stylesheets', () => {
  it('U13 head mode: a <style data-rozie-style> in head, updated in place', () => {
    vi.stubGlobal('CSSStyleSheet', undefined);
    const before = docSheets().length;
    __rozieInjectStyle('K13', '.k13{color:red}');
    __rozieInjectStyle('K13', '.k13{color:blue}');
    const all = document.head.querySelectorAll('style[data-rozie-style="K13"]');
    expect(all).toHaveLength(1);
    expect(all[0]!.textContent).toBe('.k13{color:blue}');
    expect(docSheets()).toHaveLength(before);
  });

  it('U14 document adoption that throws falls back to a <style> and nothing propagates', () => {
    const real = Object.getOwnPropertyDescriptor(document, 'adoptedStyleSheets');
    const proto = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(document), 'adoptedStyleSheets');
    Object.defineProperty(document, 'adoptedStyleSheets', {
      configurable: true,
      get: () => [],
      set: () => {
        throw new Error('adoption refused');
      },
    });
    try {
      expect(() => __rozieInjectStyle('K14', '.k14{color:red}')).not.toThrow();
      const el = headEl('K14');
      expect(el).toBeDefined();
      expect(el!.textContent).toBe('.k14{color:red}');
      __rozieRegisterStyle('K14r', '.k14r{color:red}', ':root{--k14:1}', '');
      expect(() => attach('K14r', document.body)).not.toThrow();
      expect(headEl('K14r')!.textContent).toBe('.k14r{color:red}\n:root{--k14:1}');
    } finally {
      delete (document as any).adoptedStyleSheets;
      if (real) Object.defineProperty(document, 'adoptedStyleSheets', real);
      void proto;
    }
  });
});

describe('shadow-root fallback without constructable stylesheets', () => {
  const rozieStyles = (root: ShadowRoot): HTMLStyleElement[] =>
    [...root.querySelectorAll<HTMLStyleElement>('style[data-rozie-style]')];

  it('U10 a deduped <style> inside the shadow root, in registration order, healed when removed', () => {
    vi.stubGlobal('CSSStyleSheet', undefined);
    __rozieRegisterStyle('K10', '.k10{color:red}', ':root{--k10:1}', '.e10{color:blue}');
    __rozieRegisterStyle('K10a', '.k10a{color:red}', '', '');
    __rozieRegisterStyle('K10b', '.k10b{color:red}', '', '');
    const root = mkRoot();
    attach('K10', root);
    attach('K10', root);
    const own = rozieStyles(root).filter((e) => e.getAttribute('data-rozie-style') === 'K10');
    expect(own).toHaveLength(1);
    expect(own[0]!.textContent).toBe('.k10{color:red}\n.e10{color:blue}');
    expect(sheets(root)).toHaveLength(0);
    // no constructable stylesheets: the :global document part falls back to a head <style>
    expect(headEl('K10:global')!.textContent).toBe(':root{--k10:1}\n.e10{color:blue}');
    expect(headEl('K10')).toBeUndefined();

    const root2 = mkRoot();
    attach('K10b', root2);
    attach('K10a', root2);
    expect(rozieStyles(root2).map((e) => e.getAttribute('data-rozie-style'))).toEqual(['K10a', 'K10b']);

    own[0]!.remove();
    attach('K10', root);
    expect(rozieStyles(root).filter((e) => e.getAttribute('data-rozie-style') === 'K10')).toHaveLength(1);
  });

  it('U11 adoption that throws falls back to a <style> and nothing propagates', () => {
    __rozieRegisterStyle('K11', '.k11{color:red}', '', '');
    const root = mkRoot();
    Object.defineProperty(root, 'adoptedStyleSheets', {
      configurable: true,
      get: () => [],
      set: () => {
        throw new Error('adoption refused');
      },
    });
    expect(() => attach('K11', root)).not.toThrow();
    const styles = rozieStyles(root);
    expect(styles).toHaveLength(1);
    expect(styles[0]!.textContent).toBe('.k11{color:red}');
  });

  it('U12 HMR with the fallback: the next attach refreshes the root <style> text', () => {
    vi.stubGlobal('CSSStyleSheet', undefined);
    __rozieRegisterStyle('K12', '.k12{color:red}', '', '');
    const root = mkRoot();
    attach('K12', root);
    expect(rozieStyles(root)[0]!.textContent).toBe('.k12{color:red}');
    __rozieRegisterStyle('K12', '.k12{color:blue}', '', '.e12{color:green}');
    attach('K12', root);
    const styles = rozieStyles(root);
    expect(styles).toHaveLength(1);
    expect(styles[0]!.textContent).toBe('.k12{color:blue}\n.e12{color:green}');
  });
});
