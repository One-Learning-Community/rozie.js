---
"@rozie/core": patch
"@rozie-ui/captcha-react": patch
"@rozie-ui/chartjs-react": patch
"@rozie-ui/codemirror-react": patch
"@rozie-ui/combobox-react": patch
"@rozie-ui/command-palette-react": patch
"@rozie-ui/cropper-react": patch
"@rozie-ui/date-picker-react": patch
"@rozie-ui/embla-react": patch
"@rozie-ui/flatpickr-react": patch
"@rozie-ui/fullcalendar-react": patch
"@rozie-ui/number-field-react": patch
"@rozie-ui/pdf-react": patch
"@rozie-ui/popover-react": patch
"@rozie-ui/rete-react": patch
"@rozie-ui/select-react": patch
"@rozie-ui/slider-react": patch
"@rozie-ui/sortable-list-react": patch
"@rozie-ui/tags-react": patch
"@rozie-ui/tiptap-react": patch
"@rozie-ui/wavesurfer-react": patch
---

The `.d.ts` / `.d.rozie.ts` sidecars now type `Array` props as `any[]` and `Object` props as `Record<string, any>`, matching the compiled component (they said `unknown[]` / `Record<string, unknown>`). Types only.
