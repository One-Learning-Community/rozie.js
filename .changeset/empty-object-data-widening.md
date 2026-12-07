---
"@rozie/core": patch
"@rozie-ui/combobox-svelte": patch
"@rozie-ui/combobox-vue": patch
"@rozie-ui/data-table-svelte": patch
"@rozie-ui/data-table-vue": patch
"@rozie-ui/maplibre-svelte": patch
"@rozie-ui/maplibre-vue": patch
"@rozie-ui/rete-svelte": patch
"@rozie-ui/rete-vue": patch
"@rozie-ui/sortable-list-svelte": patch
"@rozie-ui/sortable-list-vue": patch
---

Vue, Svelte and Angular: an empty-object `<data>` default (`bag: {}`) is now typed `Record<string, any>` (Vue `ref<Record<string, any>>({})`, Svelte `let bag: Record<string, any> = $state({})`, Angular `signal<Record<string, any>>({})`), as React, Solid and Lit already did. Indexing it with a string key no longer fails with TS7053 under `noImplicitAny`. Non-empty object literals keep their inferred type.

On Angular the published `.d.ts` field type widens from `WritableSignal<{}>` to `WritableSignal<Record<string, any>>`; this is a widening and accepts everything it accepted before.
