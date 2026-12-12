---
"@rozie/core": patch
"@rozie/cli": patch
"@rozie/unplugin": patch
"@rozie/babel-plugin": patch
---

Compiler fixes for portal slots and `$onMount` cleanups.

- A computed `$portals[expr]` key is now a compile error (ROZ106). It could not be resolved statically and produced broken output.
- A non-function value returned from `$onMount` is no longer treated as a cleanup on any of the six targets. Before, a returned object or number could be called as a function when the component unmounted.
- Behavior change for Vue, Angular and Lit: a function returned from `$onMount` (for example `return subscribe()`) is now registered as the cleanup behind a `typeof` check. Previously those three targets ignored it and the compiler emitted a ROZ108 warning. The warning no longer appears for that shape, and the cleanup now runs on unmount.
- Angular: a `$props` read inside a nested callback now stays live instead of capturing the value from when the callback was created.
- Angular and Solid: when a portal view's teardown throws, the remaining portal views are still torn down.
