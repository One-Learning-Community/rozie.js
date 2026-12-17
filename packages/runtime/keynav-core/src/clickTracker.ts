// Click resolution — 261216-qdt follow-up (F3/F4).
//
// A root `click` listener commits the item the click belongs to. Two things
// make `e.target` alone the wrong answer:
//
//  1. A control NESTED inside an item (a row's delete button, a link, an
//     input) owns its click: the item must not commit for it (F3).
//  2. pointerdown moves `active`, and the resulting re-render can REPLACE the
//     pressed item's node (a keyed list whose key or source objects depend on
//     the active index). Measured in Chromium: the browser then fires NO click
//     at all, because the node the press began on is gone. The press and the
//     release both happened on the same logical item, so the commit has to
//     happen on the release (`pointerUp` returns the index to commit). A press
//     that is released on a DIFFERENT item, or outside every item, still
//     commits nothing (F4).
//
// A browser that does fire a click for the replaced-node gesture (or a late
// click on the item that replaced it) must not commit a second time: after a
// release commit the next click is swallowed. The swallow window ends at the
// next task (the click is dispatched in the same task as the release), at the
// next pointerdown, and on pointercancel, so a later `element.click()` or a
// screen-reader click is never eaten.
//
// DOM-aware like `nativeActivation.ts` (it reads `isConnected` and the item
// marker); the controller still supplies the marker parsing and bounds check
// (`resolveIndex`, the T-71-05-01 untrusted-marker guard), so a malformed or
// out-of-range marker never reaches the machine through this path either.
import { isNestedControlTarget } from './nativeActivation.js';

const ITEM_SELECTOR = '[data-rozie-keynav-item]';

export interface KeynavClickTracker {
  /** Record the pressed item (call from `pointerdown`, after any active move). */
  pointerDown(e: { target: EventTarget | null }): void;
  /**
   * Call from `pointerup`. Returns the index to commit NOW when the pressed
   * item's node was replaced and the pointer was released on the item now
   * rendered at the same index (the browser will send no click), else `null`.
   */
  pointerUp(e: { target: EventTarget | null }): number | null;
  /** Forget the press (call from `pointercancel`). */
  pointerCancel(): void;
  /**
   * The item index this click should commit, or `null` for none. Consumes the
   * recorded press, so one click is attributed at most once.
   */
  resolveClick(e: { target: EventTarget | null }): number | null;
}

interface Press {
  idx: number;
  el: Element;
  nested: boolean;
}

export function createClickTracker(
  resolveIndex: (target: EventTarget | null) => number | null,
): KeynavClickTracker {
  let press: Press | null = null;
  let swallowClick = false;
  let swallowTimer: ReturnType<typeof setTimeout> | null = null;

  const endSwallow = (): void => {
    swallowClick = false;
    if (swallowTimer !== null) {
      clearTimeout(swallowTimer);
      swallowTimer = null;
    }
  };

  return {
    pointerDown(e) {
      endSwallow();
      const idx = resolveIndex(e.target);
      const el = e.target instanceof Element ? e.target.closest(ITEM_SELECTOR) : null;
      press = idx !== null && el !== null ? { idx, el, nested: isNestedControlTarget(e.target) } : null;
    },
    pointerUp(e) {
      const pd = press;
      press = null;
      if (pd === null || pd.nested || pd.el.isConnected) return null;
      const up = resolveIndex(e.target);
      if (up === null || up !== pd.idx) return null;
      // Replaced node, released on the same logical item: commit here and
      // swallow any click the browser still sends for this gesture.
      endSwallow();
      swallowClick = true;
      swallowTimer = setTimeout(endSwallow, 0);
      return pd.idx;
    },
    pointerCancel() {
      press = null;
      endSwallow();
    },
    resolveClick(e) {
      press = null;
      if (swallowClick) {
        endSwallow();
        return null;
      }
      // A control nested inside an item owns its click: never commit the row.
      if (isNestedControlTarget(e.target)) return null;
      // The click resolved to an item node: that is the item. (A label-text
      // click commits here; the click the browser forwards to the label's
      // checkbox is a nested-control click and returns null above, so one
      // gesture is exactly one commit.)
      return resolveIndex(e.target);
    },
  };
}
