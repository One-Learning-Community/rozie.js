---
"@rozie/core": minor
---

Authors can add `tsType:` to a `<props>` entry to narrow a constructor-typed prop in place, keeping the runtime `type:`:

```rozie
selectionMode: { type: String, tsType: "'none' | 'single' | 'multiple'", default: 'none' },
```

The value is a string literal holding one TypeScript type (names from `<types>`, DOM/lib types and TS built-ins resolve). Every target prints it where it printed the loose constructor type: React and Solid props interfaces and React's `.d.ts`, Vue `defineProps<…>` / `defineModel<T>`, Svelte `Props`, Angular `input<T>()`, and the Lit field, accessor and controllable generic. A model prop's change handler carries the same type on every target: React/Solid `onXChange`, Vue `update:x`, Svelte's synthesized `on<x>change`, Angular `xChange = output<T>()`, Lit `CustomEvent<T>`. Lit now emits its typed event map and `addEventListener` overloads when any model prop has a `tsType` (previously only with `<emits>`). The component manifest carries `props[].tsType`, and the Vue web-types and Lit custom-elements sidecars and the language server use it.

- `default: null` still widens with `| null` on top of the `tsType`, handlers included, unless the `tsType` already admits `null`.
- New diagnostics: ROZ026 (warning) when the `tsType` visibly contradicts the runtime `type:`, ROZ027 (error) when `type:` includes `Boolean` but the `tsType` cannot be `true`. ROZ022 now also covers a `tsType` that is not one valid TypeScript type.
- When `type:` includes `Boolean`, Vue prints `true | (T)` so `@vue/compiler-sfc` keeps Boolean casting and a bare attribute still means `true`.
- Angular strict templates: a bare boolean attribute (`<rozie-grid virtual>`) on a prop whose `tsType` narrows a Boolean union type-checks as `""` and is rejected. Use `[virtual]="true"`. This is documented behaviour; no `booleanAttribute` transform is added.
- The Lit `@property` token and attribute converter are unchanged.

Types only. Components that do not use `tsType` compile byte-identically.
