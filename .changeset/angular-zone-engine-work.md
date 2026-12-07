---
"@rozie/core": patch
"@rozie-ui/captcha-angular": minor
"@rozie-ui/chartjs-angular": minor
"@rozie-ui/codemirror-angular": minor
"@rozie-ui/combobox-angular": minor
"@rozie-ui/command-palette-angular": minor
"@rozie-ui/cropper-angular": minor
"@rozie-ui/data-table-angular": minor
"@rozie-ui/date-picker-angular": minor
"@rozie-ui/dialog-angular": minor
"@rozie-ui/embla-angular": minor
"@rozie-ui/flatpickr-angular": minor
"@rozie-ui/fullcalendar-angular": minor
"@rozie-ui/maplibre-angular": minor
"@rozie-ui/number-field-angular": minor
"@rozie-ui/otp-angular": minor
"@rozie-ui/pagination-angular": minor
"@rozie-ui/pdf-angular": minor
"@rozie-ui/popover-angular": minor
"@rozie-ui/resizable-angular": minor
"@rozie-ui/rete-angular": minor
"@rozie-ui/select-angular": minor
"@rozie-ui/slider-angular": minor
"@rozie-ui/sortable-list-angular": minor
"@rozie-ui/switch-angular": minor
"@rozie-ui/tags-angular": minor
"@rozie-ui/text-field-angular": minor
"@rozie-ui/tiptap-angular": minor
"@rozie-ui/toast-angular": minor
"@rozie-ui/wavesurfer-angular": minor
---

Angular: engine work no longer drives zone.js change detection on every frame. The compiler now runs each `$onMount` hook (its setup and its paired cleanup registration) and each `$watch` callback inside `NgZone.runOutsideAngular`, so a DOM listener, timer or animation-frame chain that an engine wrapper starts from them adds no change-detection pass per frame. A `$data` write from that code still updates the template.

Everything that crosses back to consumer code re-enters the zone with `NgZone.run`: a script `$emit` (and a `$emit` in a `<listeners>` handler), a script-side write to a two-way (`model: true`) prop (the `<name>Change` output and the `ControlValueAccessor` callback), and the creation and update of consumer content rendered through a portal slot. So a consumer `(output)` handler, a `[(x)]` or `[formControl]` binding and a `(click)` inside portal content keep updating plain (non-signal) fields.

A component that uses none of these emits no `NgZone` import and no new field. `NgZone` comes from the component's own `@angular/core`; in a zoneless app it is `NoopNgZone`, so both calls are pass-throughs. `$onUnmount`, `$onUpdate`, `<listeners>` registration and `$expose` methods are unchanged. An async `$onMount` body is now emitted as an async IIFE (inlined `await`s were invalid TypeScript).

Also in this regeneration, for the Angular leaves with an empty-object `<data>` default (combobox, data-table, maplibre, rete, sortable-list): the state signal is typed `signal<Record<string, any>>({})`, so the published `.d.ts` field type widens from `WritableSignal<{}>` to `WritableSignal<Record<string, any>>`. It is a widening and accepts everything it accepted before.

**Minor bump, with one behaviour edge for consumers.** A callback that a consumer passes through a function prop or an `options` object, and that the engine then calls from its own events or timers, now runs outside the Angular zone, because it runs wherever the engine runs. If such a callback changes a plain (non-signal) field and nothing else triggers change detection, the view will not update: use a signal, or run the update through `NgZone.run` or `ChangeDetectorRef.markForCheck()`. `$emit` outputs and model writes still re-enter the zone and are not affected. This matches the convention of other Angular engine wrappers (ngx-maplibre-gl, AG Grid Angular).
