---
"@rozie/core": patch
"@rozie/cli": patch
"@rozie/unplugin": patch
"@rozie/babel-plugin": patch
"@rozie/runtime-keynav-core": patch
"@rozie/runtime-react": patch
"@rozie/runtime-vue": patch
"@rozie/runtime-svelte": patch
"@rozie/runtime-solid": patch
"@rozie/runtime-lit": patch
"@rozie/runtime-angular": patch
---

Three React fixes:

- `$emit` now calls the consumer's current handler. A `<script>` `$emit` read the handler prop from the render that created the calling function, so a function that outlives its render (handed to a third-party library from `$watch` or `$onMount`) kept calling an old handler: a handler added or replaced after mount was never called, and an inline consumer arrow saw stale state. The other five targets already called the current handler. `$emit('x', …)` now reads `onX` through a ref updated on every render.
- A static `key="x"` attribute is kept. It was dropped from the React output, while `:key="'x'"` worked.
- The branches of an `r-if` / `r-else-if` / `r-else` chain remount when they switch. When two branches rendered the same component or tag, React reused one instance across the switch, so its state and DOM carried over; the other five targets remount. Such branches now get distinct keys, unless the author gave one.
