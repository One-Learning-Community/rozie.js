---
"@rozie-ui/captcha-solid": patch
"@rozie-ui/chartjs-angular": patch
"@rozie-ui/chartjs-solid": patch
"@rozie-ui/codemirror-angular": patch
"@rozie-ui/codemirror-solid": patch
"@rozie-ui/cropper-solid": patch
"@rozie-ui/data-table-angular": patch
"@rozie-ui/data-table-solid": patch
"@rozie-ui/embla-solid": patch
"@rozie-ui/flatpickr-solid": patch
"@rozie-ui/maplibre-angular": patch
"@rozie-ui/maplibre-solid": patch
"@rozie-ui/number-field-solid": patch
"@rozie-ui/popover-solid": patch
"@rozie-ui/rete-angular": patch
"@rozie-ui/rete-solid": patch
"@rozie-ui/sortable-list-solid": patch
"@rozie-ui/text-field-solid": patch
"@rozie-ui/tiptap-angular": patch
"@rozie-ui/tiptap-solid": patch
"@rozie-ui/wavesurfer-solid": patch
---

Regenerated with the compiler fixes for `$onMount` cleanups and portal teardown. On Angular, a prop read inside a nested callback now stays live. On Solid, a non-function value returned from `$onMount` is no longer called as a cleanup, and a throwing portal teardown no longer stops the others. Public API is unchanged.
