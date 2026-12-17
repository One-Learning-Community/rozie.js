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

New exports from `@rozie/runtime-keynav-core`: `isNativeEnterActivation`, `isLabelForwardingClick`, the `KeynavKeydownContext` type, and `onClickActivate` on the state machine. `onPointerActivate` is kept, unchanged and marked deprecated, because Angular leaves already published inline a controller that calls it on pointerdown.

Upgrade the runtimes together with `@rozie/core`: regenerated Angular leaves import the two new helpers from `@rozie/runtime-keynav-core`.
