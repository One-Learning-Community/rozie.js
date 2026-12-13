---
"@rozie/core": patch
---

On React and Solid, a `<script>` function, const, `$inject` binding or import named like a generated setter (`setOpen` beside `<data>` `open`) is now the thing the template, `<listeners>` and Solid's `$computed`, `$onMount`, `$onUnmount` and `$watch` bodies call. Before, they called the raw state setter instead, while the script clone had already renamed the author's binding to `setOpen$local` (an import is now aliased `setOpen$import`). An `$expose` verb named like a setter keeps its public name on the handle and points at the author's function.

React template references to a binding named like a React-internal name (`attrs`, `props`), and Solid lifecycle, computed and watch bodies that read a binding renamed for a Solid reserved name (`local`, `attrs`), now read the author's binding as well.
