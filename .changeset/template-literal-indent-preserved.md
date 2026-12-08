---
"@rozie/core": patch
---

React, Solid, Lit and Angular output: a multi-line template literal in `<script>` keeps its exact contents. The emitters nested generated code by prefixing every line with spaces, including the lines inside a template literal, so `` `a\nb` `` became `` `a\n  b` `` and the string's runtime value changed (Vue and Svelte were already correct). No published leaf contained such a literal, so no leaf output changes. The Lit `$inject` alias re-bind (`lit-inject-alias-rebind`) also now applies when the injected local has a reserved member name.
