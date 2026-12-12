---
"@rozie-ui/data-table-angular": patch
---

Regenerated with the Angular compiler fix for prop reads in nested callbacks. A callback that reads the `manual` prop now reads its current value when it runs, instead of the value captured when the surrounding setup code ran. Public API is unchanged.
