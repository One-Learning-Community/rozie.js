# @rozie-ui/text-field-solid

## 0.1.5

### Patch Changes

- 640a0c2: Regenerated with the compiler fix for `$onMount` cleanups. A value returned from an `$onMount` setup is now registered as a cleanup only when it is a function; before, any truthy value was registered and then called at unmount. Public API is unchanged.

## 0.1.4

### Patch Changes

- 79a1c7a: Regenerated with the compiler's whitespace fixes. The generated source keeps a line break after an `r-if` element, which the framework drops when it renders, so the rendered output is unchanged. No API change.

## 0.1.3

### Patch Changes

- Updated dependencies [affd555]
  - @rozie/runtime-solid@0.11.0

## 0.1.2

### Patch Changes

- 3c4b293: README fixes: the Svelte theming import is shown as a TypeScript snippet.

## 0.1.1

### Patch Changes

- b52bd14: New family: `@rozie-ui/text-field`, an accessible text field and textarea. `TextField` renders a label, the control, an optional description and an error message, and wires `for` / `id`, `aria-describedby` and `aria-invalid` between them on every target, including inside the Lit shadow root.
  - Two-way `modelValue` with an uncontrolled fallback; on Angular it is a `ControlValueAccessor`, so the field works with `ngModel` and reactive forms.
  - `multiline` renders a `<textarea>` with `rows`, and `autosize` grows it with its content up to `maxRows`.
  - `type`, `placeholder`, `name`, `autocomplete`, `required` (with a visual marker), `disabled`, `readonly`, `maxLength` and a `showCount` character counter.
  - A `change` event when the user commits an edit (not on every keystroke, and not on programmatic writes), and an `enter` event for Enter in a single-line field.
  - `prefix` / `suffix` slots inside the bordered control box, and an imperative `focus()`, `select()` and `clear()`.
  - @rozie/runtime-solid@0.10.1
