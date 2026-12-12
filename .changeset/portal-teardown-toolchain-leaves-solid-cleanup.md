---
"@rozie-ui/captcha-solid": patch
"@rozie-ui/chartjs-solid": patch
"@rozie-ui/codemirror-solid": patch
"@rozie-ui/cropper-solid": patch
"@rozie-ui/data-table-solid": patch
"@rozie-ui/embla-solid": patch
"@rozie-ui/flatpickr-solid": patch
"@rozie-ui/maplibre-solid": patch
"@rozie-ui/number-field-solid": patch
"@rozie-ui/popover-solid": patch
"@rozie-ui/rete-solid": patch
"@rozie-ui/sortable-list-solid": patch
"@rozie-ui/text-field-solid": patch
"@rozie-ui/wavesurfer-solid": patch
---

Regenerated with the compiler fix for `$onMount` cleanups. A value returned from an `$onMount` setup is now registered as a cleanup only when it is a function; before, any truthy value was registered and then called at unmount. Public API is unchanged.
