// Click resolution — 261216-qdt follow-up (F3/F4).
//
// A root `click` listener commits the item the click belongs to. Resolving
// that from `e.target` alone breaks when pointerdown moves `active` and the
// resulting re-render REPLACES the pressed item's node (index-keyed lists over
// a recomputed array): the browser then fires the click on the nearest common
// ancestor, which resolves to no item, and nothing commits. This tracker
// remembers the press and the release so a click that lost its node can still
// be attributed to the item the pointer pressed AND released on, while a press
// dragged off the item (a different item, or outside every item) commits
// nothing.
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
  /** Record the item under the release (call from `pointerup`). */
  pointerUp(e: { target: EventTarget | null }): void;
  /** Forget the press (call from `pointercancel`). */
  pointerCancel(): void;
  /**
   * The item index this click should commit, or `null` for none. Consumes the
   * recorded press/release, so one click is attributed at most once.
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
  let upIdx: number | null = null;

  const reset = (): void => {
    press = null;
    upIdx = null;
  };

  return {
    pointerDown(e) {
      upIdx = null;
      const idx = resolveIndex(e.target);
      const el = e.target instanceof Element ? e.target.closest(ITEM_SELECTOR) : null;
      press = idx !== null && el !== null ? { idx, el, nested: isNestedControlTarget(e.target) } : null;
    },
    pointerUp(e) {
      upIdx = resolveIndex(e.target);
    },
    pointerCancel: reset,
    resolveClick(e) {
      const pd = press;
      const up = upIdx;
      reset();
      // A control nested inside an item owns its click: never commit the row.
      if (isNestedControlTarget(e.target)) return null;
      // The click resolved to an item node: that is the item. (A label-text
      // click commits here; the click the browser forwards to the label's
      // checkbox is a nested-control click and returns null above, so one
      // gesture is exactly one commit.)
      const direct = resolveIndex(e.target);
      if (direct !== null) return direct;
      // The pressed node is gone (re-render replaced it) and the pointer was
      // released on the item now rendered at the same index: same logical item.
      if (pd !== null && !pd.nested && !pd.el.isConnected && up === pd.idx) return pd.idx;
      return null;
    },
  };
}
