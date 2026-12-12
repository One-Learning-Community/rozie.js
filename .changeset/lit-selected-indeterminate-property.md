---
"@rozie/core": patch
---

On Lit, `:selected` on an `<option>` and `:indeterminate` on an `<input>` set the DOM property, as on Vue, instead of an attribute. An option the user has picked stops following its `selected` attribute, so a later state change left the select on the user's pick; `indeterminate` has no attribute at all, so the binding never changed the checkbox. The `selected` binding Lit adds to the options of a `<select :value>` is a property binding too now, as it was meant to be. Custom elements and components keep their bindings.
