---
"@rozie/core": patch
"@rozie/cli": patch
"@rozie/unplugin": patch
"@rozie/babel-plugin": patch
---

Lifecycle return fixes for `$onMount` and `$onUpdate`.

- `$onMount(() => subscribe())` and other expression-bodied `$onMount` callbacks now behave exactly like `$onMount(() => { return subscribe() })` on all six targets. The expression runs once at mount, and its value becomes the cleanup if it is a function. Before, only Svelte registered it. React, Vue and Angular dropped the value. Solid and Lit called `$onMount(() => someFn)` as `someFn()` at mount, and Lit crashed at mount on `$onMount(() => undefined)`. `$onMount(() => 42)` and `$onMount(() => null)` now get the ROZ108 warning, as the block form does.
- Behavior change for React and Svelte: a function returned from `$onUpdate` is no longer run as a cleanup. `$onUpdate` has no cleanup on any target, which is how Vue's `onUpdated` works. A returned call such as `return track()` still runs on every update; only its result is ignored. Returning a function literal from `$onUpdate` now produces a new ROZ164 warning. To tear something down, return the cleanup from `$onMount` or use `$onUnmount`.
- Solid and Lit: `$onUpdate(() => off)` no longer calls `off` on every update. Lit no longer registers `$onUpdate(() => () => teardown())` as a disconnect cleanup.
