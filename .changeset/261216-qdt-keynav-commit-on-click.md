---
"@rozie/core": patch
"@rozie/runtime-keynav-core": patch
"@rozie/runtime-react": patch
"@rozie/runtime-vue": patch
"@rozie/runtime-svelte": patch
"@rozie/runtime-solid": patch
"@rozie/runtime-lit": patch
---

`r-keynav`'s `@keynav-commit` now fires on an item's `click`, not on `pointerdown`. This applies to all six targets.

Before, the root `pointerdown` listener set the active item and committed in one step. A click with no pointerdown committed nothing: a screen reader activating a button, `element.click()`, or Space on a `<button>`. It also committed on press, so pressing an item and dragging away still committed. An author who added `@click` to cover those cases got two commits on every real mouse click.

Now pointerdown only moves the active item, and the commit happens on the click. A real mouse release, a screen-reader click, and Space on a native button each commit exactly once, and a press that is dragged off the item commits nothing. On React, a click that also changes the active item runs your handler after the re-render, so a handler that reads `$data.active` sees the new value.

Enter on a native `<button>` or `<a href>` item is now left to the browser. `r-keynav` no longer calls `preventDefault` and no longer commits on keydown for those items, so the browser's own click is the single commit. That also means the element's default action runs: a submit button submits its form, and a link navigates. Enter on anything else (the `<input>` of an `activedescendant` root, a `<div>` or `<li>` item) still commits once, as before. In a grid, clicking a disabled cell still sets active and never commits.

Do not bind `@click` to the same action as `@keynav-commit`.

A click or Enter on a control nested inside an item (a row's delete `<button>`, a link, an `<input>`) belongs to that control and never commits the item, on all six targets. You do not need `@click.stop` on it, and `@click.stop` does not behave the same across targets (React, Svelte and Solid delegate their handlers). Clicking text inside a `<label>` in an item still commits the item once. If an item's own `keydown` handler cancels Enter with `preventDefault` on a native item, `r-keynav` commits it itself, because the browser then sends no click.

Space typed in the middle of a `.typeahead` search (a label like "Save as") is now taken by the search and prevented, so it no longer clicks a native `<button>` item and commits. Space with no search in progress still clicks the focused button, which commits.

If a re-render replaces the pressed item's node between pointerdown and the release (for example a keyed list whose key depends on the active index), the browser sends no click at all, because the node the press began on is gone. `r-keynav` then commits on the release, as long as the pointer is released on the item now rendered at the same index, and ignores any click the browser still sends for that gesture, so the commit fires exactly once. A press released on a different item commits nothing.

On touch, cancelling `touchstart` on items stops the browser from generating a click, so a tap only moves the active item. Use `-webkit-touch-callout: none; user-select: none` in CSS instead. The guide says so.

New exports from `@rozie/runtime-keynav-core`: `isNativeEnterActivation`, `isNestedControlTarget`, `leaveEnterToBrowser`, `createClickTracker` (and its `KeynavClickTracker` type), the `KeynavKeydownContext` type, and `onClickActivate` on the state machine. `onPointerActivate` is kept, unchanged and marked deprecated, because Angular leaves already published inline a controller that calls it on pointerdown.

Upgrade the runtimes together with `@rozie/core`: regenerated Angular leaves import the new helpers (`leaveEnterToBrowser`, `createClickTracker`) from `@rozie/runtime-keynav-core`.
