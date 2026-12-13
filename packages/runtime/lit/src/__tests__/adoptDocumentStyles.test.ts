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
});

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
});
