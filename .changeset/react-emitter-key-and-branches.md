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

- `$emit` now calls the consumer's current handler. A `<script>` `$emit`, or an inline `$emit` in a `<listeners>` entry, read the handler prop from the render that created the calling function, so a function that outlives its render (handed to a third-party library from `$watch` or `$onMount`, or a document listener subscribed once) kept calling an old handler: a handler added or replaced after mount was never called, and an inline consumer arrow saw stale state. The other five targets already called the current handler. `$emit('x', …)` now reads `onX` through a ref updated on every render.
- A static `key="x"` attribute is kept, on a component and on a native element. It was dropped from the React output. A bound `:key="'x'"` already worked on a component; on a native element outside an `r-for`, React output still drops a bound `:key` (unchanged by this release), so use a static `key` there.
- The branches of an `r-if` / `r-else-if` / `r-else` chain (and of an `r-match`) remount when they switch. When two branches rendered the same component or the same native tag, React reused one instance across the switch, so it carried over: a component's state (two `<DataTable>` branches shared one table, with its page, sort, filter and selection), and for native elements the DOM node itself — an `<input>` kept its typed value and focus, and a CSS transition or animation did not restart. The other five targets remount. Such branches now get distinct keys (`rozie-if-<chain>-<branch>`), unless the author gave a `key`; inside an unkeyed `r-for` the key also carries the row index, so a switch in one row remounts only that row. A lone `r-if`, and chains whose branches are different tags, are unchanged. Hand-written React JSX (`cond ? <X /> : <X />`) still shares one instance by React's rules; give each a different `key`.
