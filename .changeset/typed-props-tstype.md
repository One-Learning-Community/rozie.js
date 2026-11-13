---
"@rozie/core": minor
---

Authors can add `tsType:` to a `<props>` entry to narrow a constructor-typed prop in place, keeping the runtime `type:`:

```rozie
selectionMode: { type: String, tsType: "'none' | 'single' | 'multiple'", default: 'none' },
```

The value is a string literal holding one TypeScript type (names from `<types>`, DOM/lib types and TS built-ins resolve). Every target prints it where it printed the loose constructor type: React and Solid props interfaces and React's `.d.ts`, Vue `defineProps<…>` / `defineModel<T>`, Svelte `Props`, Angular `input<T>()`, and the Lit field, accessor and controllable generic. The Lit `.d.rozie.ts` sidecar now also declares every prop on the element class, so `document.querySelector('rozie-x')!.prop = …` is typed. A model prop's change handler carries the same type on every target: React/Solid `onXChange`, Vue `update:x`, Svelte's synthesized `on<x>change` (for a model re-exposed through a child `bind:`), Angular `xChange = output<T>()`, Lit `CustomEvent<T>`. Lit now emits its typed event map and `addEventListener` overloads when any model prop has a `tsType` (previously only with `<emits>`). The component manifest carries `props[].tsType`, and the Vue web-types and Lit custom-elements sidecars and the language server use it.

- `default: null` still widens with `| null` on top of the `tsType`, handlers included, unless the `tsType` already admits `null`.
- New diagnostics: ROZ026 (warning) when the `tsType` visibly contradicts the runtime `type:`, ROZ027 (error) when `type:` includes `Boolean` but the `tsType` cannot be `true`. ROZ022 now also covers a `tsType` that is not one valid TypeScript type.
- When `type:` includes `Boolean`, Vue prints `true | (T)` so `@vue/compiler-sfc` keeps Boolean casting and a bare attribute still means `true`.
- Angular strict templates: a bare boolean attribute (`<rozie-grid virtual>`) on a prop whose `tsType` narrows a Boolean union type-checks as `""` and is rejected. Use `[virtual]="true"`. This is documented behaviour; no `booleanAttribute` transform is added.
- The Lit `@property` token and attribute converter are unchanged. A Lit `default: null` model prop's `<prop>-change` event detail is now `T | null`, matching its accessor and the other targets.
- `.d.rozie.ts` sidecars (CLI/unplugin) make a prop with no default that is not `model: true` required, not optional; the Lit sidecar's element class adds `| null` to a `Function` prop with no default (Lit initialises it to `null`).
- Vue caveat: `@vue/compiler-sfc` derives the runtime prop check from the printed type, so the `tsType` union's member order decides Boolean casting (`type: [String, Boolean]` with `tsType: "boolean | 'x'"` makes a bare attribute `true` instead of `''`). Order the `tsType` union to match `type:`.
- Solid and Angular bind one local before a guard on a `tsType` model prop (including a discriminant check such as `$model.sel.kind === 'one'`), so a discriminated-union `tsType` narrows in the emitted body.

Types only, apart from the Vue caveat above. Components that do not use `tsType` compile byte-identically.
