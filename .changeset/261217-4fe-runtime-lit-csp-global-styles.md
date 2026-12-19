---
"@rozie/runtime-lit": patch
---

The document-level CSS that some Lit components need no longer needs `'unsafe-inline'` in a page's Content Security Policy.

Components with `:root` engine rules (charts, CodeMirror, command palette, Lexical, MapLibre, PDF viewer, Rete, Tags and TipTap) put those rules in the document, so that a portalled element stays styled. `injectGlobalStyles` wrote them into a `<style data-rozie-global-id>` element, which a strict policy refuses. It now adopts one constructable stylesheet per id into `document.adoptedStyleSheets`, and a `<style>` element is used only where constructable stylesheets are missing. `adoptDocumentStyles` still bridges the document's rules into shadow roots, and now follows the adopted sheets as well. No API change.
