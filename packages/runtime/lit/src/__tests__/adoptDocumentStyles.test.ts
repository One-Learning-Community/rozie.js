/**
 * adoptDocumentStyles — the document's stylesheets reach an adopting Lit host's
 * shadow root, including sheets added, changed or removed AFTER the host mounted.
 *
 * A real LitElement calls `adoptDocumentStyles(this)` from `firstUpdated`, exactly
 * as the emitted code does, so the connect/disconnect registration goes through
 * Lit's own controller lifecycle.
 */
import { LitElement, css, html } from 'lit';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { __adoptDocumentStylesState, adoptDocumentStyles } from '../adoptDocumentStyles.js';
import { injectGlobalStyles } from '../injectGlobalStyles.js';

// happy-dom 15 holds each MutationObserver's delivery callback only through a
// `WeakRef` (MutationObserverListener), so a long-lived observer silently stops
// reporting once GC collects that callback — measured: the shared observer saw
// the `<style>` addition, then never the removal, in about 1 run in 4 of the full
// suite. Browsers keep an observer alive while it observes a live node. Give
// happy-dom a strong reference for this file so the test measures the runtime,
// not the collector.
const RealWeakRef = globalThis.WeakRef;
class StrongRef<T extends object> {
  constructor(private readonly value: T) {}
  deref(): T {
    return this.value;
  }
}
(globalThis as { WeakRef: unknown }).WeakRef = StrongRef;
afterAll(() => {
  (globalThis as { WeakRef: unknown }).WeakRef = RealWeakRef;
});

class AdoptingHost extends LitElement {
  static override styles = css`:host { display: block; }`;
  protected override firstUpdated(): void {
    adoptDocumentStyles(this);
  }
  protected override render() {
    return html`<div class="engine">engine</div>`;
  }
}
customElements.define('rozie-adopt-doc-test', AdoptingHost);

const added: Element[] = [];

function addStyle(text: string): HTMLStyleElement {
  const s = document.createElement('style');
  s.textContent = text;
  document.head.appendChild(s);
  added.push(s);
  return s;
}

async function mount(): Promise<AdoptingHost> {
  const el = document.createElement('rozie-adopt-doc-test') as AdoptingHost;
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const engineColor = (el: AdoptingHost): string =>
  getComputedStyle(el.shadowRoot!.querySelector('.engine')!).color;

/**
 * The rules adopted into the host's shadow root. The after-mount cases assert on
 * these rather than on computed style: happy-dom caches computed style on a DOM
 * mutation and does not invalidate it when `adoptedStyleSheets` changes, so a
 * computed-style read between the `<head>` mutation and the re-sync goes stale.
 * Real-browser computed style is covered by the VR spec
 * (full-calendar-theme.spec.ts, "without a remount").
 */
const adopted = (el: AdoptingHost): string =>
  el.shadowRoot!.adoptedStyleSheets
    .flatMap((sh) => Array.from(sh.cssRules).map((r) => r.cssText))
    .join('\n');

afterEach(() => {
  document.body.innerHTML = '';
  for (const n of added.splice(0)) n.remove();
  setDocSheets([]);
});

/** `document.adoptedStyleSheets`, the constructable sheets the document itself adopts. */
const docSheets = (): CSSStyleSheet[] => [...(document as unknown as { adoptedStyleSheets: CSSStyleSheet[] }).adoptedStyleSheets];
function setDocSheets(sheets: CSSStyleSheet[]): void {
  (document as unknown as { adoptedStyleSheets: CSSStyleSheet[] }).adoptedStyleSheets = sheets;
}
const sheetOf = (css: string): CSSStyleSheet => {
  const sh = new CSSStyleSheet();
  sh.replaceSync(css);
  return sh;
};

describe('adoptDocumentStyles', () => {
  it('adopts the stylesheets present at mount', async () => {
    addStyle('.engine { color: rgb(1, 2, 3); }');
    const el = await mount();
    expect(engineColor(el)).toBe('rgb(1, 2, 3)');
  });

  it('applies a <style> added to <head> after mount, and drops it again when it is removed', async () => {
    const el = await mount();
    expect(adopted(el)).not.toContain('rgb(10, 20, 30)');

    const late = addStyle('.engine { color: rgb(10, 20, 30); }');
    await vi.waitFor(() => expect(adopted(el)).toContain('rgb(10, 20, 30)'));

    late.remove();
    await vi.waitFor(() => expect(adopted(el)).not.toContain('rgb(10, 20, 30)'));
  });

  it('follows a <style> whose text changes after mount', async () => {
    const s = addStyle('.engine { color: rgb(1, 1, 1); }');
    const el = await mount();
    expect(engineColor(el)).toBe('rgb(1, 1, 1)');
    s.textContent = '.engine { color: rgb(2, 2, 2); }';
    await vi.waitFor(() => expect(adopted(el)).toContain('rgb(2, 2, 2)'));
    expect(adopted(el)).not.toContain('rgb(1, 1, 1)');
  });

  it('waits for a late <link rel="stylesheet"> to load before adopting it', async () => {
    const el = await mount();
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'data:text/css,.engine%7Bcolor:rgb(7,8,9)%7D';
    const loaded = new Promise((r) => link.addEventListener('load', r, { once: true }));
    document.head.appendChild(link);
    added.push(link);
    await loaded;
    await vi.waitFor(() => expect(adopted(el)).toContain('rgb(7, 8, 9)'));
  });

  it('keeps the host\'s own styles and adds no duplicates on reconnect', async () => {
    addStyle('.engine { color: rgb(3, 3, 3); }');
    const el = await mount();
    const before = el.shadowRoot!.adoptedStyleSheets.length;
    el.remove();
    document.body.appendChild(el);
    await el.updateComplete;
    await vi.waitFor(() => expect(el.shadowRoot!.adoptedStyleSheets.length).toBe(before));
    // The component's own `static styles` sheet stays first.
    expect(el.shadowRoot!.adoptedStyleSheets[0]).toBe((AdoptingHost.styles as { styleSheet: CSSStyleSheet }).styleSheet);
  });

  it('shares one observer between hosts and releases it when the last host disconnects', async () => {
    const a = await mount();
    const b = await mount();
    expect(__adoptDocumentStylesState()).toMatchObject({ observing: true, hosts: 2 });

    a.remove();
    expect(__adoptDocumentStylesState()).toMatchObject({ observing: true, hosts: 1 });
    b.remove();
    expect(__adoptDocumentStylesState()).toEqual({ observing: false, hosts: 0, pendingLinks: 0 });

    // A sheet added while nobody is connected reaches a host when it reconnects.
    addStyle('.engine { color: rgb(4, 5, 6); }');
    document.body.appendChild(a);
    await a.updateComplete;
    expect(__adoptDocumentStylesState()).toMatchObject({ observing: true, hosts: 1 });
    expect(engineColor(a)).toBe('rgb(4, 5, 6)');
  });

  it('does not retain a host that disconnects before its first update', async () => {
    const el = document.createElement('rozie-adopt-doc-test') as AdoptingHost;
    document.body.appendChild(el);
    el.remove(); // Lit's first update still runs, now on a disconnected host
    await el.updateComplete;
    expect(el.hasUpdated).toBe(true);
    expect(__adoptDocumentStylesState()).toEqual({ observing: false, hosts: 0, pendingLinks: 0 });

    // It registers through its controller once it is connected again, and the
    // sheets reach it then.
    addStyle('.engine { color: rgb(9, 9, 9); }');
    document.body.appendChild(el);
    await el.updateComplete;
    expect(__adoptDocumentStylesState()).toMatchObject({ observing: true, hosts: 1 });
    expect(adopted(el)).toContain('rgb(9, 9, 9)');
    el.remove();
    expect(__adoptDocumentStylesState()).toEqual({ observing: false, hosts: 0, pendingLinks: 0 });
  });
  it('skips a disabled stylesheet at mount', async () => {
    const s = addStyle('.engine { color: rgb(11, 12, 13); }');
    s.sheet!.disabled = true;
    const el = await mount();
    expect(adopted(el)).not.toContain('rgb(11, 12, 13)');
  });

  it('follows a <link> whose `disabled` attribute toggles after mount', async () => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'data:text/css,.engine%7Bcolor:rgb(21,22,23)%7D';
    const loaded = new Promise((r) => link.addEventListener('load', r, { once: true }));
    document.head.appendChild(link);
    added.push(link);
    await loaded;
    const el = await mount();
    await vi.waitFor(() => expect(adopted(el)).toContain('rgb(21, 22, 23)'));

    link.setAttribute('disabled', '');
    await vi.waitFor(() => expect(adopted(el)).not.toContain('rgb(21, 22, 23)'));

    link.removeAttribute('disabled');
    await vi.waitFor(() => expect(adopted(el)).toContain('rgb(21, 22, 23)'));
  });

  // Quick 261217-4fe (strict CSP, D-5): the rules injectGlobalStyles / Solid / any script adopt
  // into the document are NOT in document.styleSheets, so the bridge mirrors
  // document.adoptedStyleSheets as well (by reference: they are already constructable).
  describe('document.adoptedStyleSheets', () => {
    it('a host mounted AFTER injectGlobalStyles carries the adopted global sheet, after the document sheet clones and the host styles', async () => {
      addStyle('.engine { color: rgb(1, 2, 3); }');
      injectGlobalStyles('adopt-doc-after', '.engine-global { color: rgb(31, 32, 33); }');
      const global = docSheets().find((sh) => Array.from(sh.cssRules).some((r) => r.cssText.includes('rgb(31, 32, 33)')));
      expect(global).toBeDefined();
      const el = await mount();
      const own = (AdoptingHost.styles as { styleSheet: CSSStyleSheet }).styleSheet;
      const list = el.shadowRoot!.adoptedStyleSheets;
      // the host's own sheet keeps slot 0; the global sheet is bridged by reference, after the clones
      expect(list[0]).toBe(own);
      expect(list).toContain(global);
      expect(list.indexOf(global!)).toBe(list.length - 1);
      expect(adopted(el)).toContain('rgb(1, 2, 3)');
      expect(adopted(el)).toContain('rgb(31, 32, 33)');
    });

    it('a host mounted BEFORE injectGlobalStyles gets the sheet at once (adopting fires no mutation record)', async () => {
      const el = await mount();
      const own = (AdoptingHost.styles as { styleSheet: CSSStyleSheet }).styleSheet;
      expect(adopted(el)).not.toContain('rgb(41, 42, 43)');
      injectGlobalStyles('adopt-doc-before', '.engine-global { color: rgb(41, 42, 43); }');
      // synchronous: no waiting for an observer that will never fire
      expect(adopted(el)).toContain('rgb(41, 42, 43)');
      const list = el.shadowRoot!.adoptedStyleSheets;
      expect(list[0]).toBe(own);
      expect(list).toContain(docSheets()[0]);
    });

    it('a re-sync replaces exactly the bridged block: no duplicates, the host\'s own sheets keep their positions', async () => {
      const el = await mount();
      const own = (AdoptingHost.styles as { styleSheet: CSSStyleSheet }).styleSheet;
      // a sheet the host adopts itself AFTER mount, behind the bridged block
      const mine = sheetOf('.mine { color: rgb(51, 52, 53); }');
      el.shadowRoot!.adoptedStyleSheets = [...el.shadowRoot!.adoptedStyleSheets, mine];
      injectGlobalStyles('adopt-doc-block-1', '.g1 { color: rgb(61, 62, 63); }');
      const afterFirst = [...el.shadowRoot!.adoptedStyleSheets];
      expect(afterFirst[0]).toBe(own);
      expect(afterFirst).toContain(mine);
      injectGlobalStyles('adopt-doc-block-2', '.g2 { color: rgb(71, 72, 73); }');
      const list = [...el.shadowRoot!.adoptedStyleSheets];
      expect(list[0]).toBe(own);
      expect(list.filter((s) => s === mine)).toHaveLength(1);
      expect(new Set(list).size).toBe(list.length);
      expect(adopted(el)).toContain('rgb(61, 62, 63)');
      expect(adopted(el)).toContain('rgb(71, 72, 73)');
      // idempotent: a repeat id changes nothing
      injectGlobalStyles('adopt-doc-block-2', '.g2 { color: rgb(1, 1, 1); }');
      expect([...el.shadowRoot!.adoptedStyleSheets]).toEqual(list);
    });

    it('a foreign sheet the document adopted is bridged when the host registers', async () => {
      setDocSheets([sheetOf('.engine { color: rgb(81, 82, 83); }')]);
      const el = await mount();
      expect(adopted(el)).toContain('rgb(81, 82, 83)');
    });

    it('an unregistered host (disconnected) is not touched by a later injectGlobalStyles', async () => {
      const el = await mount();
      el.remove();
      expect(__adoptDocumentStylesState().hosts).toBe(0);
      const before = [...el.shadowRoot!.adoptedStyleSheets];
      injectGlobalStyles('adopt-doc-disconnected', '.g { color: rgb(91, 92, 93); }');
      expect([...el.shadowRoot!.adoptedStyleSheets]).toEqual(before);
    });
  });
});
