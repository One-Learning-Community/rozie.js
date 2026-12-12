---
"@rozie-ui/chartjs-angular": patch
"@rozie-ui/codemirror-angular": patch
"@rozie-ui/fullcalendar-angular": patch
"@rozie-ui/maplibre-angular": patch
"@rozie-ui/tiptap-angular": patch
---

Regenerated: a portal slot's view now carries its scope as the template context's `$implicit` as well as under its named keys, so a consumer `<ng-template let-scope>` (a whole-scope fill) receives the scope object. Destructured `let-x="x"` fills behave as before.
