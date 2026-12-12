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
- React: an `$onUnmount` that follows an `$onMount` with a returned cleanup is no longer folded into that `$onMount`'s effect. It used to be emitted twice, once as unreachable code after the `return`, which shifted the hooks after it. A returned expression such as `return subscribe()` is also no longer evaluated a second time at unmount: the value from setup is the cleanup.
- Lit: `$onMount(() => { const off = subscribe(); return off })` no longer crashes at mount (the cleanup used to be read before `off` was declared). A cleanup after an early `return;` is no longer registered when the early return was taken, and when a setup local is renamed to avoid a reserved name (`id` becomes `id$local`), the cleanup now uses the renamed local too.
- Angular: a `$props` read inside a nested callback now reads the prop when the callback runs. Before, it used the value captured when the surrounding setup code ran.
- Angular: because that read is now live, TypeScript no longer carries a narrowing from the outer code (for example `if ($props.x)`) into the nested callback. Copy the value into a local if you need the narrowing there.
- Angular and Solid: when a portal view's teardown throws, the remaining portal views are still torn down, and the throwing one is torn down once.
