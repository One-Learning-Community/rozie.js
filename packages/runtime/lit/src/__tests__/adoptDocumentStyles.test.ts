/**
 * adoptDocumentStyles — the document's stylesheets reach an adopting Lit host's
 * shadow root, including sheets added, changed or removed AFTER the host mounted.
 *
 * A real LitElement calls `adoptDocumentStyles(this)` from `firstUpdated`, exactly
 * as the emitted code does, so the connect/disconnect registration goes through
 * Lit's own controller lifecycle.
 */
import { LitElement, css, html } from 'lit';
import { afterEach, describe, expect, it } from 'vitest';
import { __adoptDocumentStylesState, adoptDocumentStyles } from '../adoptDocumentStyles.js';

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

/** Let the MutationObserver callback (a microtask) run. */
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

const engineColor = (el: AdoptingHost): string =>
  getComputedStyle(el.shadowRoot!.querySelector('.engine')!).color;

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
    expect(engineColor(el)).not.toBe('rgb(10, 20, 30)');

    const late = addStyle('.engine { color: rgb(10, 20, 30); }');
    await flush();
    expect(engineColor(el)).toBe('rgb(10, 20, 30)');

    late.remove();
    await flush();
    expect(engineColor(el)).not.toBe('rgb(10, 20, 30)');
  });

  it('follows a <style> whose text changes after mount', async () => {
    const s = addStyle('.engine { color: rgb(1, 1, 1); }');
    const el = await mount();
    expect(engineColor(el)).toBe('rgb(1, 1, 1)');
    s.textContent = '.engine { color: rgb(2, 2, 2); }';
    await flush();
    expect(engineColor(el)).toBe('rgb(2, 2, 2)');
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
    await flush();
    expect(engineColor(el)).toBe('rgb(7, 8, 9)');
  });

  it('keeps the host\'s own styles and adds no duplicates on reconnect', async () => {
    addStyle('.engine { color: rgb(3, 3, 3); }');
    const el = await mount();
    const before = el.shadowRoot!.adoptedStyleSheets.length;
    el.remove();
    document.body.appendChild(el);
    await el.updateComplete;
    await flush();
    expect(el.shadowRoot!.adoptedStyleSheets.length).toBe(before);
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
});
