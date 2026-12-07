---
"@rozie-ui/lexical-angular": minor
"@rozie-ui/lexical-lit": patch
---

Regenerated with the Angular zone-boundary fix (engine work from `$onMount` / `$watch` runs outside the Angular zone; `$emit`, model writes and portal content re-enter it) and the Lit `$inject` alias re-bind fix (a module-let alias follows the provider's latest published value).
