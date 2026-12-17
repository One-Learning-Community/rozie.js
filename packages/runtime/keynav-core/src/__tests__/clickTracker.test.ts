// Behavior tests for `createClickTracker` — 261216-qdt follow-up (F3/F4).
// The tracker decides which item (if any) a gesture commits. The case it
// exists for: pointerdown moves `active`, the re-render REPLACES the pressed
// item's node, and the browser (measured in Chromium) then fires NO click.
// Press and release on the same logical item must still commit, from the
// release; a drag-off must never commit; a click the browser DOES send for the
// same gesture must not commit a second time.
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClickTracker } from '../clickTracker.js';

function mount(html: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = html;
  document.body.appendChild(host);
  return host;
}

afterEach(() => {
  document.body.innerHTML = '';
});

const resolveIndex = (target: EventTarget | null): number | null => {
  if (!(target instanceof Element)) return null;
  const el = target.closest('[data-rozie-keynav-item]');
  if (el === null) return null;
  return Number(el.getAttribute('data-rozie-keynav-item'));
};

function list(): { ul: HTMLElement; li: (i: number) => HTMLElement } {
  const host = mount(
    '<ul id="ul"><li data-rozie-keynav-item="0" id="a">a</li><li data-rozie-keynav-item="1" id="b">' +
      '<button id="btn" type="button">x</button></li><li data-rozie-keynav-item="2">c</li></ul>',
  );
  const ul = host.querySelector('#ul') as HTMLElement;
  return { ul, li: (i) => ul.children[i] as HTMLElement };
}

/** Simulates the re-render: the node is replaced by an equivalent one at the same index. */
function replace(ul: HTMLElement, i: number): HTMLElement {
  const old = ul.children[i] as HTMLElement;
  const fresh = old.cloneNode(true) as HTMLElement;
  old.replaceWith(fresh);
  return fresh;
}

describe('createClickTracker', () => {
  it('a click whose target resolves to an item returns that index', () => {
    const { li } = list();
    const t = createClickTracker(resolveIndex);
    t.pointerDown({ target: li(2) });
    expect(t.pointerUp({ target: li(2) })).toBeNull();
    expect(t.resolveClick({ target: li(2) })).toBe(2);
  });

  it('a click with no pointer events (element.click(), AT, Space) resolves from its target', () => {
    const { li } = list();
    const t = createClickTracker(resolveIndex);
    expect(t.resolveClick({ target: li(1) })).toBe(1);
  });

  it('a click on a non-item with no pointer history is null', () => {
    const { ul } = list();
    const t = createClickTracker(resolveIndex);
    expect(t.resolveClick({ target: ul })).toBeNull();
  });

  it('REPLACED node: press item 0, node swapped, release on the new node -> pointerUp returns 0', () => {
    const { ul, li } = list();
    const t = createClickTracker(resolveIndex);
    t.pointerDown({ target: li(0) });
    const fresh = replace(ul, 0);
    expect(t.pointerUp({ target: fresh })).toBe(0);
  });

  it('after a release commit the click the browser still sends is swallowed (exactly once), even when it resolves to the new item', () => {
    const { ul, li } = list();
    const t = createClickTracker(resolveIndex);
    t.pointerDown({ target: li(0) });
    const fresh = replace(ul, 0);
    expect(t.pointerUp({ target: fresh })).toBe(0);
    expect(t.resolveClick({ target: fresh })).toBeNull();
    // The swallow is consumed by that one click.
    expect(t.resolveClick({ target: li(2) })).toBe(2);
  });

  it('the swallow ends at the next task: a later element.click() is never eaten', () => {
    vi.useFakeTimers();
    try {
      const { ul, li } = list();
      const t = createClickTracker(resolveIndex);
      t.pointerDown({ target: li(0) });
      const fresh = replace(ul, 0);
      expect(t.pointerUp({ target: fresh })).toBe(0);
      vi.advanceTimersByTime(1);
      expect(t.resolveClick({ target: li(2) })).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the swallow ends at the next pointerdown', () => {
    const { ul, li } = list();
    const t = createClickTracker(resolveIndex);
    t.pointerDown({ target: li(0) });
    const fresh = replace(ul, 0);
    expect(t.pointerUp({ target: fresh })).toBe(0);
    t.pointerDown({ target: li(2) });
    expect(t.resolveClick({ target: li(2) })).toBe(2);
  });

  it('drag-off with a REPLACED node: released on a different item -> null, and the click commits nothing', () => {
    const { ul, li } = list();
    const t = createClickTracker(resolveIndex);
    t.pointerDown({ target: li(0) });
    replace(ul, 0);
    expect(t.pointerUp({ target: li(2) })).toBeNull();
    expect(t.resolveClick({ target: ul })).toBeNull();
  });

  it('drag-off with a replaced node: released outside every item -> null', () => {
    const { ul, li } = list();
    const t = createClickTracker(resolveIndex);
    t.pointerDown({ target: li(0) });
    replace(ul, 0);
    expect(t.pointerUp({ target: ul })).toBeNull();
    expect(t.resolveClick({ target: ul })).toBeNull();
  });

  it('drag-off with the pressed node still connected: null from both (the old behavior must not return)', () => {
    const { ul, li } = list();
    const t = createClickTracker(resolveIndex);
    t.pointerDown({ target: li(0) });
    expect(t.pointerUp({ target: li(2) })).toBeNull();
    expect(t.resolveClick({ target: ul })).toBeNull();
  });

  it('press and release on the SAME connected item whose click lands on the list -> null (nothing was replaced, nothing to commit)', () => {
    const { ul, li } = list();
    const t = createClickTracker(resolveIndex);
    t.pointerDown({ target: li(0) });
    expect(t.pointerUp({ target: li(0) })).toBeNull();
    expect(t.resolveClick({ target: ul })).toBeNull();
  });

  it('nested control: a click on a button inside an item is null', () => {
    const { ul } = list();
    const t = createClickTracker(resolveIndex);
    const btn = ul.querySelector('#btn');
    t.pointerDown({ target: btn });
    expect(t.pointerUp({ target: btn })).toBeNull();
    expect(t.resolveClick({ target: btn })).toBeNull();
  });

  it('nested control pressed, then its row node replaced: the release commits nothing', () => {
    const { ul } = list();
    const t = createClickTracker(resolveIndex);
    const btn = ul.querySelector('#btn');
    t.pointerDown({ target: btn });
    const fresh = replace(ul, 1);
    expect(t.pointerUp({ target: fresh.querySelector('#btn') })).toBeNull();
    expect(t.resolveClick({ target: ul })).toBeNull();
  });

  it('label text click commits (the label is not a control); the forwarded checkbox click does not', () => {
    const host = mount(
      '<ul><li data-rozie-keynav-item="0"><label><input type="checkbox" id="c"><span id="t">text</span></label></li></ul>',
    );
    const t = createClickTracker(resolveIndex);
    expect(t.resolveClick({ target: host.querySelector('#t') })).toBe(0);
    expect(t.resolveClick({ target: host.querySelector('#c') })).toBeNull();
  });

  it('pointerCancel clears the recorded press', () => {
    const { ul, li } = list();
    const t = createClickTracker(resolveIndex);
    t.pointerDown({ target: li(0) });
    const fresh = replace(ul, 0);
    t.pointerCancel();
    expect(t.pointerUp({ target: fresh })).toBeNull();
  });

  it('a pointerdown that lands on no item clears an older press', () => {
    const { ul, li } = list();
    const t = createClickTracker(resolveIndex);
    t.pointerDown({ target: li(0) });
    replace(ul, 0);
    t.pointerDown({ target: ul });
    expect(t.pointerUp({ target: replace(ul, 0) })).toBeNull();
  });

  it('a release with no recorded press is null', () => {
    const { li } = list();
    const t = createClickTracker(resolveIndex);
    expect(t.pointerUp({ target: li(0) })).toBeNull();
  });
});
