---
"@rozie/core": patch
---

On Lit, `:checked` on an `<input>` sets the `checked` property, as on Vue, instead of the `checked` attribute. A checkbox the user has clicked stops following its attribute, so a later `false` used to leave it ticked.
