---
"@rozie/core": patch
---

New compile error ROZ165. It fires when a `<data>` key, model prop, `$computed` or ref is named like the setter React and Solid generate for another `<data>` key or model prop. For example `log` and `setLog` in the same `<data>` block.

Before, the React and Solid output failed to build with `Identifier 'setLog' has already been declared` and the compiler reported nothing, while Vue, Svelte, Angular and Lit compiled the same source. Now it fails on every target at compile time, with a message that names both bindings. Rename one of the two.
