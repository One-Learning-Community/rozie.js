---
"@rozie/core": patch
---

On Solid, a `$computed` that reads a top-level `<script>` const, let or class no longer throws `ReferenceError: Cannot access 'x' before initialization` at mount. That holds whether the binding is declared before or after the `$computed`, and whether the `$computed` reads it directly, through a script function it calls, or through another `$computed` declared later. The memo (and any `$inject` binder whose fallback reads a script const) now sits below the bindings it reads; a `$computed` that only reads `<data>`, props or other state stays where it was.

On Svelte, `$inject('key', FALLBACK)` where `FALLBACK` is a script const no longer throws the same error when no provider is mounted. The binder is emitted after the const it reads and before any statement that reads the binder.

Components where nothing reads ahead compile exactly as before.
