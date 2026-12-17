// Native-activation DOM helpers — 261216-qdt.
//
// `r-keynav` commits on an item's CLICK. Two DOM questions decide whether a
// controller's keydown/click handlers would otherwise commit TWICE for one
// user gesture:
//
//   1. `isNativeEnterActivation(e)` — Enter on a focused native button/link:
//      the browser will itself fire a click, so the keydown path must neither
//      `preventDefault()` nor commit (the click is the single commit).
//   2. `isLabelForwardingClick(target)` — a click on label text inside an
//      item: the browser fires the label's click AND a forwarded click on its
//      control, so the label's own click is skipped.
//
// THE FALSE-NEGATIVE-IS-SAFE RULE. The two answers are deliberately narrow.
// A false negative on (1) still commits exactly once (the machine prevents
// the keydown, which cancels the native click, and commits on keydown); a
// false negative on (2) leaves one extra commit at worst on a rare label
// shape. A false POSITIVE on (1) would lose the commit entirely (the browser
// does NOT click on Enter for e.g. a checkbox or a `<div>`), so anything not
// provably native-activating returns false.
//
// Kept out of `stateMachine.ts`, which stays DOM-free (its header says so);
// this module, like `focusGuard.ts`, is the DOM-aware sibling. `instanceof
// Element` mirrors the controllers' own marker resolvers.

const ITEM_SELECTOR = '[data-rozie-keynav-item]';
const INTERACTIVE_IN_LABEL = 'a[href], button, input, select, textarea, details';

/**
 * True only when `e` is Enter and its target is a non-disabled `<button>` or
 * an `<a href>` that sits inside (or is) an `r-keynav` item. Everything else
 * (an activedescendant root/input, div/li items, custom elements, every
 * `<input>` type) keeps the machine's prevent-and-commit path.
 */
export function isNativeEnterActivation(e: { key: string; target: EventTarget | null }): boolean {
  if (e.key !== 'Enter') return false;
  const target = e.target;
  if (!(target instanceof Element)) return false;
  const native = target.matches('button:not(:disabled), a[href]');
  if (!native) return false;
  return target.closest(ITEM_SELECTOR) !== null;
}

/** The control a `<label>` activates, resolved manually when `.control` is missing. */
function labelControl(label: Element): Element | null {
  const withControl = label as Element & { control?: Element | null };
  if (withControl.control !== undefined) return withControl.control;
  const forId = label.getAttribute('for');
  if (forId !== null && forId !== '') {
    const root = label.getRootNode() as Document | ShadowRoot;
    return typeof root.getElementById === 'function' ? root.getElementById(forId) : null;
  }
  return label.querySelector('button, input:not([type="hidden"]), meter, output, progress, select, textarea');
}

/**
 * True (skip this click) only when the click landed on label text whose own
 * labelled control lives in the SAME item: the browser then forwards a second
 * click to the control, and THAT click is the commit.
 */
export function isLabelForwardingClick(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const label = target.closest('label');
  if (label === null) return false;
  const control = labelControl(label);
  if (control === null || control.matches(':disabled')) return false;
  // The control itself (or anything inside it) is not a label-text click.
  if (target === control || control.contains(target)) return false;
  // Other interactive content inside the label owns its own click.
  const interactive = target.closest(INTERACTIVE_IN_LABEL);
  if (interactive !== null && label.contains(interactive)) return false;
  const item = target.closest(ITEM_SELECTOR);
  if (item === null) return false;
  return control.closest(ITEM_SELECTOR) === item;
}
