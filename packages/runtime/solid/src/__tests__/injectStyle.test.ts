/**
 * Quick 261216-51e — runtime unit tests for the Solid style sink.
 *
 * `__rozieRegisterStyle(key, local, document, engine)` records a component's CSS at module load
 * (no DOM access). `__rozieStyleSink(key)` returns a per-instance closure the compiled component
 * calls from a `ref` on each anchor element; the sink attaches the CSS to the anchor's root node
 * once the component has mounted: a shared constructable sheet in a shadow root, a
 * `<style data-rozie-style>` in document.head for the light DOM.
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
    const global = headEl('K1:global');
    expect(global).toBeDefined();
    expect(global!.textContent).toBe(':root{--k1:1}\n.e{color:blue}');

    __rozieRegisterStyle('K1b', '.b{color:red}', '', '');
    const root2 = mkRoot();
    attach('K1b', root2);
    expect(sheets(root2)).toHaveLength(1);
    expect(headEl('K1b:global')).toBeUndefined();
  });

  it('U2 light DOM: one head style with local, document and engine joined by newlines', () => {
    __rozieRegisterStyle('K2', '.a{color:red}', ':root{--k2:1}', '.e{color:blue}');
    attach('K2', document.body);
    expect(headEl('K2')!.textContent).toBe('.a{color:red}\n:root{--k2:1}\n.e{color:blue}');
    __rozieRegisterStyle('K2b', '.a{color:red}', '', '');
    attach('K2b', document.body);
    expect(headEl('K2b')!.textContent).toBe('.a{color:red}');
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

    __rozieInjectStyle('K3Head', '.head{color:red}');
    attach('K3B', document.body);
    attach('K3A', document.body);
    const ids = headIds();
    expect(ids.indexOf('K3A')).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf('K3A')).toBeLessThan(ids.indexOf('K3B'));
    expect(ids.indexOf('K3Head')).toBeLessThan(ids.indexOf('K3A'));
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
    const el = headEl('K7A')!;
    __rozieRegisterStyle('K7A', '.k7a{color:blue}', ':root{--k7:1}', '');
    expect(sheets(root)[0]).toBe(sheet);
    expect(sheetText(sheet)).toContain('blue');
    expect(headEl('K7A')).toBe(el);
    expect(el.textContent).toBe('.k7a{color:blue}\n:root{--k7:1}');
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
    expect(() => attach('K8-never-registered', root)).not.toThrow();
    expect(sheets(root)).toHaveLength(0);
    expect(headIds()).toHaveLength(before);
  });

  it('U9 pin: __rozieInjectStyle appends one element and updates it in place', () => {
    __rozieInjectStyle('K9', '.k9{color:red}');
    expect(document.head.querySelectorAll('style[data-rozie-style="K9"]')).toHaveLength(1);
    __rozieInjectStyle('K9', '.k9{color:blue}');
    const all = document.head.querySelectorAll('style[data-rozie-style="K9"]');
    expect(all).toHaveLength(1);
    expect(all[0]!.textContent).toBe('.k9{color:blue}');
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
    // the :global head path is unchanged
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
