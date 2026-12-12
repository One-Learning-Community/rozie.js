---
"@rozie/core": patch
---

- A `<style>` or `<script>` written inside a template keeps its text exactly as written on every target. The static-text escaping added for ordinary text no longer reaches their raw text: Svelte and Angular wrote `{`, `}` (and Angular `@`) as character references, which reached the CSS as `&#123;`, and Solid's template HTML kept `&#123;` / `&gt;` undecoded; React emits the text as a string literal and Solid sets it through `textContent`. On Vue, whose template compiler drops `<style>` and `<script>` tags from a template, they are rendered through `<component is>` with the text set by `v-text`. (Angular itself still removes a `<script>` from a template.)
- A static attribute value arrives exactly as written on every target. Lit escapes it for the template literal like static text, so `pattern="\d{3}"` keeps its backslash and a backtick or `${` in a value no longer breaks the module. React and Solid no longer double a backslash (a JSX attribute string has no backslash escapes, so `pattern="\d{3}"` reached the DOM as `\\d{3}`); a `"` in the value is written as `&quot;`. Svelte writes `{` and `}` in a static value as character references, so `pattern="\d{3}"` is no longer read as an expression tag.
- Lit: `:muted` on `<video>` / `<audio>` sets the `muted` property.
- Svelte: `<option :selected="…">` follows state after the user has picked another option (it is set as the property, through the `rozieSelected` action, instead of the attribute).
- React: `<input :indeterminate="…">` sets the checkbox's `indeterminate` property (through the element's ref, `rozieIndeterminate`), forwarding the element's own ref. React has no `indeterminate` prop, so the binding did nothing.
