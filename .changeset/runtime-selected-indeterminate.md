---
"@rozie/runtime-svelte": patch
"@rozie/runtime-react": patch
---

New helpers used by components compiled with this `@rozie/core`: `rozieSelected` (Svelte action that keeps an `<option>`'s `selected` property in step with its `:selected` binding) and `rozieIndeterminate` (React ref callback that sets an `<input>`'s `indeterminate` property and forwards the element's ref).
