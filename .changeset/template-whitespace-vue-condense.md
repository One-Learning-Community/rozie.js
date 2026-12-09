---
"@rozie/core": patch
---

Template whitespace now renders the same on all six targets, following Vue's `condense` rules:

- Whitespace between text or an interpolation and an element on the next line now renders as one space on every target. React, Solid, Svelte and Lit used to drop it, so `{{ label }}` followed by a `<button>` on the next line ran together.
- A space between two elements on the same line (`<b>a</b> <i>b</i>`) is kept on Angular, which used to remove it.
- Text that spans lines collapses to single spaces on Svelte and Lit, which used to keep the raw line breaks.
- Whitespace at the start or end of slot fallback content and of an element's children is kept as one space where it sits next to text, as on Vue (Svelte and Angular used to trim it).
- On Angular, an interpolation on its own line inside an element (`<button>`, a line break, `{{ label }}`, a line break) no longer renders with a space before and after it.
- Line breaks between two tags render nothing on Lit and Angular, as on the other targets. Before, Lit and Angular could add a stray space, for example inside data-table header labels.
- A no-break space (`&nbsp;` or the character itself) is text, not whitespace. A no-break space character between two elements used to render as an ordinary space on Angular and Solid.
- A static attribute value that spans lines keeps its whitespace exactly. React, Solid and Angular used to add indentation after each line break inside the value.
- `<pre>` and `<textarea>` keep their whitespace exactly on every target (React and Solid used to collapse it, Angular re-indented it), and the first line break after the opening tag is dropped, as in HTML. A blank line right after the opening tag is kept on every target (Vue, Svelte and Lit used to drop it). Character references inside them (`&lt;b&gt;`, `&amp;`) render as the characters on React and Solid, which used to show the raw entity text.
- Whitespace after an `r-if` element that has no `r-else` is kept on every target: `<b r-if="ok">Total</b>` followed by `{{ n }}` on the next line renders `Total 3`, not `Total3`. On Angular, a space between a conditional block and the next element is kept too.
- Whitespace among a component's default-slot children is kept, as on Vue: `{{ n }}` followed by `<b>items</b>` on the next line renders `3 items`, not `3items`.
- On Angular, a `r-for` loop whose body starts or ends with text no longer gains a space at each end of every item.
- A no-break space in text-only slot fallback content renders as the character on React and Solid, not as the text `&nbsp;`. On Angular, default slot content that is only a no-break space counts as content.
- The static parts of an attribute that mixes text and `{{ }}` across lines keep their whitespace exactly on React, Solid and Angular, which used to add indentation after each line break.
- Whitespace at the start or end of an element's content that contains no line break is now dropped on React, Solid and Lit, as Vue drops it: a `<span> </span>` spacer renders empty, and the space in `<b>x</b> </p>` is gone. To keep such a space, write `&nbsp;` or `{{ ' ' }}`.

The compiler is also faster on large scripts: the exposed-verb and root-element checks each walk the script once. Generated code is unchanged by that.
