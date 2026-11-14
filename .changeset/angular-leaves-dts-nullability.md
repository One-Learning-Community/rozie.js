---
"@rozie-ui/captcha-angular": patch
"@rozie-ui/chartjs-angular": patch
"@rozie-ui/codemirror-angular": patch
"@rozie-ui/combobox-angular": patch
"@rozie-ui/command-palette-angular": patch
"@rozie-ui/cropper-angular": patch
"@rozie-ui/data-table-angular": patch
"@rozie-ui/date-picker-angular": patch
"@rozie-ui/dialog-angular": patch
"@rozie-ui/embla-angular": patch
"@rozie-ui/flatpickr-angular": patch
"@rozie-ui/fullcalendar-angular": patch
"@rozie-ui/number-field-angular": patch
"@rozie-ui/otp-angular": patch
"@rozie-ui/pagination-angular": patch
"@rozie-ui/pdf-angular": patch
"@rozie-ui/popover-angular": patch
"@rozie-ui/resizable-angular": patch
"@rozie-ui/rete-angular": patch
"@rozie-ui/select-angular": patch
"@rozie-ui/slider-angular": patch
"@rozie-ui/sortable-list-angular": patch
"@rozie-ui/switch-angular": patch
"@rozie-ui/tags-angular": patch
"@rozie-ui/text-field-angular": patch
"@rozie-ui/tiptap-angular": patch
"@rozie-ui/toast-angular": patch
"@rozie-ui/wavesurfer-angular": patch
---

Regenerated with the Angular compiler fix. The published `.d.ts` now keeps `undefined` and `null` in input, output and model types. The leaves compile without `strictNullChecks`, and TypeScript then printed each inferred field type with `null` and `undefined` erased: an optional input `input<T | undefined>()` was published as `InputSignal<T>`, a `default: null` prop as `InputSignal<T>`, and a two-way prop's bound input as `InputSignal<T>`.

**Who is affected:** Angular consumers using `strictTemplates` (the Angular CLI default). Binding `undefined` to an optional input (`[pagination]="maybePage"`) or `null` to a `default: null` input was rejected, and an `xChange` handler for a `default: null` model prop was typed without `null`. Reading an input inside a component built from these types could also skip a needed null check.

No runtime change. Each emitted input, output and model field now carries an explicit type annotation, which TypeScript copies into the `.d.ts` as written.

Before: `rowCount: InputSignal<number>`, `__rozieModelIn_pagination: InputSignal<PaginationState>`.

After: `rowCount: InputSignal<number | null>`, `__rozieModelIn_pagination: InputSignal<PaginationState | undefined>`.
