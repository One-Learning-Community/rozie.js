---
"@rozie/core": patch
---

A `<props>` entry can declare `reflect: false` to keep a prop out of the DOM on Lit.

Lit mirrors every primitive prop to a host attribute (`label="..."`), which CSS attribute selectors can read. For a value that must not be readable from the page, such as a CSP nonce, write `cspNonce: { type: String, default: '', reflect: false }`. The attribute is still observed, so a consumer can set it in markup; only the echo from property to attribute stops. Only the literal `false` counts, the key has no effect on the other five targets, and a component that does not use it compiles to the same output as before. The new `cspNonce` prop of `CodeMirror` and `Waveform` uses it, so the nonce is never exposed as a `csp-nonce` attribute. See "`reflect: false`" in the props guide.
