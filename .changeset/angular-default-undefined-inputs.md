---
"@rozie/core": patch
"@rozie-ui/chartjs-angular": patch
"@rozie-ui/cropper-angular": patch
"@rozie-ui/pdf-angular": patch
"@rozie-ui/rete-angular": patch
"@rozie-ui/wavesurfer-angular": patch
---

Fix Angular inputs declared with an explicit `default: undefined` being published without `undefined` in their type. The compiler emitted `input<T>(undefined)` over an `InputSignal<T>` annotation, so the published `.d.ts` read `InputSignal<T>` and a `strictTemplates` consumer binding a possibly-undefined value was rejected (TS2322 / NG error). It now emits `input<T | undefined>(undefined)`, the same shape as an optional input with no default, and a two-way prop with an explicit-undefined default publishes `ModelSignal<T | undefined>`.

**Who is affected:** Angular consumers using `strictTemplates` (the Angular CLI default) of the five packages above. The set of newly accepted `undefined` bindings is every input those packages declare with `default: undefined` (three per Chart.js component, the Cropper `data` model, the PDF viewer, the rete `Port` and the Waveform `regions` / `currentTime` models, among others). No runtime change.

Before: `InputSignal<number>`. After: `InputSignal<number | undefined>`.
