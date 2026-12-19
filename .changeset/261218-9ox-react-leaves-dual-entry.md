---
"@rozie-ui/captcha-react": patch
"@rozie-ui/chartjs-react": patch
"@rozie-ui/codemirror-react": patch
"@rozie-ui/combobox-react": patch
"@rozie-ui/command-palette-react": patch
"@rozie-ui/cropper-react": patch
"@rozie-ui/data-table-react": patch
"@rozie-ui/date-picker-react": patch
"@rozie-ui/dialog-react": patch
"@rozie-ui/embla-react": patch
"@rozie-ui/flatpickr-react": patch
"@rozie-ui/fullcalendar-react": patch
"@rozie-ui/maplibre-react": patch
"@rozie-ui/number-field-react": patch
"@rozie-ui/otp-react": patch
"@rozie-ui/pagination-react": patch
"@rozie-ui/pdf-react": patch
"@rozie-ui/popover-react": patch
"@rozie-ui/resizable-react": patch
"@rozie-ui/rete-react": patch
"@rozie-ui/select-react": patch
"@rozie-ui/slider-react": patch
"@rozie-ui/sortable-list-react": patch
"@rozie-ui/switch-react": patch
"@rozie-ui/tags-react": patch
"@rozie-ui/text-field-react": patch
"@rozie-ui/tiptap-react": patch
"@rozie-ui/toast-react": patch
"@rozie-ui/wavesurfer-react": patch
---

The React packages now load in plain Node, and bundlers keep extracting their CSS exactly as before.

- **The bug.** Each published package imported its stylesheet from JavaScript (`import "./SortableList.css"`, or `require` in the CommonJS build). Plain Node and server-rendering setups that load `node_modules` without bundling it, such as React Router or Remix on Vite, Astro and plain Vite SSR, failed on that line with `ERR_UNKNOWN_FILE_EXTENSION` or a `SyntaxError`.
- **A dual entry.** `exports["."]` now lists `types`, `module`, `import` and `require`, in that order. Bundlers resolve the `module` condition and get the entry that imports the CSS files exactly as before and extract them, so Next.js and Vite server-rendered pages keep their styles. Plain Node, Vite's externalized SSR and Vitest get an entry with no CSS import that adopts the same CSS as a constructable stylesheet when a `document` exists; that needs no nonce under a strict Content Security Policy and does nothing on the server. Both entries re-export one shared core module, so there is one copy of the component.
- **`./style.css`.** Every rule of the package is also exported as `@rozie-ui/<name>-react/style.css`, for a `<link>` or an explicit import (under TypeScript 7 that import needs `declare module '*.css'`). The per-component CSS files stay at their `dist` paths, `@rozie-ui/captcha-react` has no styles of its own and ships a comment-only `style.css` so the export is never dangling, and `sideEffects` keeps the CSS and entry files from being tree-shaken away.
- **`require()`.** CommonJS `require` of these packages now works end to end, together with the `@rozie/runtime-react` patch in the same release.
- **FullCalendar.** The FullCalendar engine's own stylesheets are imported by the bundler entry only, so `@rozie-ui/fullcalendar-react` loads in plain Node too (details in its own changeset).

No change to the component API.
