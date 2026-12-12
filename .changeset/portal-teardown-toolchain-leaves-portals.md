---
"@rozie-ui/chartjs-angular": patch
"@rozie-ui/chartjs-solid": patch
"@rozie-ui/codemirror-angular": patch
"@rozie-ui/codemirror-solid": patch
"@rozie-ui/maplibre-angular": patch
"@rozie-ui/maplibre-solid": patch
"@rozie-ui/rete-angular": patch
"@rozie-ui/rete-solid": patch
"@rozie-ui/tiptap-angular": patch
"@rozie-ui/tiptap-solid": patch
---

Regenerated with the compiler fix for portal-slot teardown. When one portal fill throws while it is torn down, the other fills are still torn down and the error is reported with `console.error`. A fill whose teardown throws is torn down once, not twice. Public API is unchanged.
