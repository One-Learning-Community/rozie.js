---
"@rozie/core": patch
"@rozie/runtime-keynav-core": patch
"@rozie/runtime-react": patch
"@rozie/runtime-vue": patch
"@rozie/runtime-svelte": patch
"@rozie/runtime-solid": patch
"@rozie/runtime-lit": patch
---

An `r-keynav` group with no `@keynav-commit` bound no longer swallows Enter. Before, the group called `preventDefault()` on Enter as a "commit" even though nothing was listening, so a native `<button>` inside a roving group could not be activated from the keyboard. Now Enter is left to the browser unless a commit handler is bound. That holds on React, Vue, Svelte, Solid, Lit and Angular, for both list and `.grid()` roots. A click on an item in such a group only sets the active item.

Groups that bind `@keynav-commit` behave exactly as before: Enter is prevented and the handler fires with the active index, and on a grid root a disabled active cell is still prevented and not committed. The emitted output for those groups is unchanged.

`KeynavHost.commit` in `@rozie/runtime-keynav-core` is now optional, and so is `onCommit` on each runtime's keynav options. Absent means "no commit handler". Hosts that already supply `commit` keep working with no edit.

Upgrade the runtime packages together with `@rozie/core`: output from this core for a group without `@keynav-commit` omits `onCommit`, which an older runtime would try to call on Enter or click.
