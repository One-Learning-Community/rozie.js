---
"@rozie-ui/captcha-react": patch
"@rozie-ui/chartjs-react": patch
"@rozie-ui/combobox-react": patch
"@rozie-ui/command-palette-react": patch
"@rozie-ui/cropper-react": patch
"@rozie-ui/date-picker-react": patch
"@rozie-ui/dialog-react": patch
"@rozie-ui/number-field-react": patch
"@rozie-ui/otp-react": patch
"@rozie-ui/pagination-react": patch
"@rozie-ui/pdf-react": patch
"@rozie-ui/resizable-react": patch
"@rozie-ui/rete-react": patch
"@rozie-ui/select-react": patch
"@rozie-ui/slider-react": patch
"@rozie-ui/switch-react": patch
"@rozie-ui/tags-react": patch
"@rozie-ui/text-field-react": patch
"@rozie-ui/toast-react": patch
"@rozie-ui/wavesurfer-react": patch
---

Regenerated with the React compiler fixes. The component now always calls your current event handler: before, a handler prop (`onChange`, `onSelect`, `onReady`, …) added or replaced after mount could be skipped in favor of an earlier one when the event came from a callback registered at mount (an engine or library event, a timer, a document listener), and an inline arrow function that reads your state could see old state. No code change is needed. In `@rozie-ui/command-palette-react` and `@rozie-ui/select-react`, elements that switch between two same-tag variants (the loading / error panels, the selected-label / placeholder span) are now separate elements, so each variant mounts fresh.
