---
"@rozie/core": patch
"@rozie-ui/chartjs-react": patch
"@rozie-ui/codemirror-react": patch
"@rozie-ui/combobox-react": patch
"@rozie-ui/command-palette-react": patch
"@rozie-ui/cropper-react": patch
"@rozie-ui/data-table-react": patch
"@rozie-ui/dialog-react": patch
"@rozie-ui/embla-react": patch
"@rozie-ui/flatpickr-react": patch
"@rozie-ui/fullcalendar-react": patch
"@rozie-ui/pdf-react": patch
"@rozie-ui/popover-react": patch
"@rozie-ui/rete-react": patch
"@rozie-ui/select-react": patch
"@rozie-ui/sortable-list-react": patch
"@rozie-ui/text-field-react": patch
"@rozie-ui/tiptap-react": patch
"@rozie-ui/wavesurfer-react": patch
---

Fix React `$watch` callbacks firing once at mount under React StrictMode (development only). A lazy `$watch` is meant to run only when its watched value changes. The React output skipped the first effect pass with a one-shot flag, and StrictMode's development double-invoke replays the effect with the same refs and the same dependencies, so the spent flag let the replayed pass call the callback with the initial value. A watcher that pushes its initial value back into the engine therefore ran at mount in dev, for example a camera watcher resetting a fitted map.

The guard now remembers the last-seen dependency values and skips any pass where they are unchanged, so the replay stays silent and a real change still fires. `{ immediate: true }` watchers are unchanged. Production builds never double-invoked effects and behave as before.

**Who is affected:** React consumers running under `<StrictMode>` in development of any component with a lazy `$watch` (the 19 React packages above). No API change.
