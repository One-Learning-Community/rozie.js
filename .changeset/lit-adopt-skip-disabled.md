---
"@rozie/runtime-lit": patch
---

`adoptDocumentStyles` no longer adopts disabled stylesheets into the shadow root. A disabled sheet (`sheet.disabled`, or a `<link disabled>`) is skipped, and toggling a `<link>`'s `disabled` attribute after mount drops or re-adopts it without a remount.
