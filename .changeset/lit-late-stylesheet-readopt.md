---
"@rozie/runtime-lit": patch
---

`adoptDocumentStyles` (the `<rozie adopt-document-styles>` bridge) now follows the document after mount. A stylesheet added later (a lazy chunk's CSS, a theme loaded on demand, an HMR update) reaches every connected adopting Lit host without a remount, a removed one is dropped, and a `<link>` is adopted once it has loaded. One shared observer runs only while an adopting host is connected.
