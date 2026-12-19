---
"@rozie-ui/codemirror-react": patch
"@rozie-ui/codemirror-vue": patch
"@rozie-ui/codemirror-svelte": patch
"@rozie-ui/codemirror-angular": patch
"@rozie-ui/codemirror-solid": patch
"@rozie-ui/codemirror-lit": patch
"@rozie-ui/wavesurfer-react": patch
"@rozie-ui/wavesurfer-vue": patch
"@rozie-ui/wavesurfer-svelte": patch
"@rozie-ui/wavesurfer-angular": patch
"@rozie-ui/wavesurfer-solid": patch
"@rozie-ui/wavesurfer-lit": patch
---

New `cspNonce` prop on `CodeMirror` and `Waveform`, for pages with a strict Content Security Policy.

Both engines build a `<style>` element at runtime that cannot be turned into a static file: CodeMirror's `style-mod` writes its theme and base CSS into the document, and wavesurfer.js injects a style into its shadow root. A policy with `style-src` and no `'unsafe-inline'` refuses them, and the editor or waveform renders unstyled. Pass your page's nonce as `cspNonce`; CodeMirror receives it through `EditorView.cspNonce` and wavesurfer through its `cspNonce` option. It is read once, when the editor or player is created. The default is empty, which adds no nonce, so nothing changes unless you set it. On Lit the prop is not mirrored to a host attribute, so the nonce is not readable from the page by CSS attribute selectors. The docs for both components have a "Strict Content Security Policy needs a nonce" section.
