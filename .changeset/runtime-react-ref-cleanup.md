---
"@rozie/runtime-react": patch
---

`rozieNativeListeners` and `rozieIndeterminate` forward a React 19 callback ref's cleanup: when the element's own ref returns a cleanup function, it is called on detach instead of the ref being called again with `null`.
