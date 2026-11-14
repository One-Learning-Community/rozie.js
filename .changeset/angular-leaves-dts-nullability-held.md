---
"@rozie-ui/lexical-angular": patch
"@rozie-ui/maplibre-angular": patch
---

Regenerated with the Angular compiler fix. The published `.d.ts` now keeps `undefined` and `null` in input, output and model types. The leaves compile without `strictNullChecks`, and TypeScript then printed each inferred field type with `null` and `undefined` erased: an optional input `input<T | undefined>()` was published as `InputSignal<T>`, a `default: null` prop as `InputSignal<T>`, and a two-way prop's bound input as `InputSignal<T>`.

**Who is affected:** Angular consumers using `strictTemplates` (the Angular CLI default). Binding `undefined` to an optional input (`[pagination]="maybePage"`) or `null` to a `default: null` input was rejected, and an `xChange` handler for a `default: null` model prop was typed without `null`. Reading an input inside a component built from these types could also skip a needed null check.

No runtime change. Each emitted input, output and model field now carries an explicit type annotation, which TypeScript copies into the `.d.ts` as written.

Before: `rowCount: InputSignal<number>`, `__rozieModelIn_pagination: InputSignal<PaginationState>`.

After: `rowCount: InputSignal<number | null>`, `__rozieModelIn_pagination: InputSignal<PaginationState | undefined>`.
