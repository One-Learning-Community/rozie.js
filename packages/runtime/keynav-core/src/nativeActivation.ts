// Native-activation DOM helpers — 261216-qdt.
//
// `r-keynav` commits on an item's CLICK. Three DOM questions decide whether a
// controller's keydown/click handlers would otherwise commit TWICE (or commit
// the wrong thing) for one user gesture:
//
//   1. `isNestedControlTarget(target)` — the event landed on a control NESTED
//      inside an item (a row's delete `<button>`, a link, an `<input>`). That
//      control owns the gesture: the item must never commit for it, on every
//      target, with no `@click.stop` needed (delegated-event frameworks
//      cannot stop a root listener anyway).
//   2. `leaveEnterToBrowser(e)` — Enter must be left entirely to the browser:
//      no `preventDefault()` and no commit. True for Enter on a nested control
//      (rule 1) and for Enter on a native `<button>` / `<a href>` that IS the
//      item, unless the item's own `keydown` handler already cancelled it
//      (then no click will ever come, so the machine commits itself).
//   3. `isNativeEnterActivation(e)` — the item-itself half of (2), exported
//      for callers that only need that question.
//
// THE FALSE-NEGATIVE-IS-SAFE RULE. A false negative on (2)/(3) still commits
// exactly once (the machine prevents the keydown, which cancels the native
// click, and commits on keydown). A false POSITIVE would lose the commit
// entirely (the browser does NOT click on Enter for e.g. a checkbox or a
// `<div>`), so anything not provably native-activating returns false.
//
// Kept out of `stateMachine.ts`, which stays DOM-free (its header says so);
// this module, like `focusGuard.ts`, is the DOM-aware sibling. `instanceof
// Element` mirrors the controllers' own marker resolvers.

const ITEM_SELECTOR = '[data-rozie-keynav-item]';
const CONTROL_SELECTOR =
  'button, a[href], input, select, textarea, summary, [contenteditable]:not([contenteditable="false"])';

/**
 * True when `target` sits inside a control that is nested INSIDE an
 * `r-keynav` item, i.e. the nearest control walking up from `target` is a
 * strict descendant of the item that contains `target`. The item element
 * itself never counts (a `<button r-keynav-item>` is the item, not a nested
 * control), nor does a control that merely CONTAINS the item. A label is not
 * a control: a click on label text still belongs to the item.
 */
export function isNestedControlTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const item = target.closest(ITEM_SELECTOR);
  if (item === null) return false;
  const control = target.closest(CONTROL_SELECTOR);
  if (control === null || control === item) return false;
  return item.contains(control);
}

/**
 * True only when `e` is Enter and its target is a non-disabled `<button>` or
 * `<a href>` that IS an `r-keynav` item. (A control nested inside an item is
 * `isNestedControlTarget`'s case.) Everything else (an activedescendant
 * root/input, div/li items, custom elements, every `<input>` type) keeps the
 * machine's prevent-and-commit path.
 */
export function isNativeEnterActivation(e: { key: string; target: EventTarget | null }): boolean {
  if (e.key !== 'Enter') return false;
  const target = e.target;
  if (!(target instanceof Element)) return false;
  if (!target.matches('button:not(:disabled), a[href]')) return false;
  return target.matches(ITEM_SELECTOR);
}

/**
 * The single Enter verdict controllers pass as `ctx.nativeActivation`. True
 * (the machine then neither prevents nor commits) for:
 *  - Enter on a control nested inside an item, whatever `defaultPrevented`
 *    says: the control owns Enter;
 *  - Enter on a native `<button>` / `<a href>` item, but only while
 *    `!e.defaultPrevented`. When the item's own `keydown` already cancelled
 *    Enter the browser will not click, so the machine must commit it.
 */
export function leaveEnterToBrowser(e: {
  key: string;
  target: EventTarget | null;
  defaultPrevented?: boolean;
}): boolean {
  if (e.key !== 'Enter') return false;
  if (isNestedControlTarget(e.target)) return true;
  return isNativeEnterActivation(e) && e.defaultPrevented !== true;
}
