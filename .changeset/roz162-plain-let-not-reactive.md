---
"@rozie/core": patch
---

New warning `ROZ162`: a plain top-level `let` that the `<template>` reads (directly or through helper functions) and that is written from inside a function (a lifecycle hook, a `$watch` callback, a `<listeners>` handler, a helper or any nested closure). A plain script variable is not reactive on any target, so the view does not update when it changes; declare it in `<data>` and write `$data.x`. The warning is reported once per variable and is the same on all six targets. It stays silent for a `let` the template never reads, a write that only happens in synchronous top-level setup, a read only inside an event handler, a name shadowed by an `r-for` alias or slot parameter, a function passed as a value (a slot prop), a helper that also reads reactive state, and a guard the render path itself writes. No published component is affected.

Angular used to look like an exception, because any task running in the zone re-rendered a plain `let` by accident; the Angular zone boundary ended that, and Angular now behaves like the other five targets. See the "A plain `let` is not reactive" section of the reactivity guide.
