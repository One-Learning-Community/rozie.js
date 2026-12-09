---
"@rozie-ui/combobox-vue": patch
"@rozie-ui/select-vue": patch
"@rozie-ui/embla-lit": patch
"@rozie-ui/popover-lit": patch
"@rozie-ui/rete-lit": patch
"@rozie-ui/popover-angular": patch
"@rozie-ui/codemirror-angular": patch
"@rozie-ui/cropper-angular": patch
"@rozie-ui/embla-angular": patch
"@rozie-ui/flatpickr-angular": patch
"@rozie-ui/pdf-angular": patch
---

Packaging fixes. No component code changed.

- `combobox-vue` imports `@rozie-ui/popover-vue` and `@tanstack/virtual-core` from your install instead of bundling its own copies. `select-vue` does the same for `@tanstack/virtual-core`.
- `embla-lit`, `popover-lit` and `rete-lit` mark their CSS files as side effects, so bundlers keep the theme imports.
- The Angular packages of codemirror, cropper, embla, flatpickr, pdf and popover import `@angular/forms`, and now list it as a peer dependency.
