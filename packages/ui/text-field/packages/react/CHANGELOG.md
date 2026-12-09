# @rozie-ui/text-field-react

## 0.1.6

### Patch Changes

- 9ce9adb: Regenerated with the compiler's whitespace fixes. The generated source keeps a line break after an `r-if` element, which the framework drops when it renders, so the rendered output is unchanged. No API change.

## 0.1.5

### Patch Changes

- 2f28ff1: Fix React `$watch` callbacks firing once at mount under React StrictMode (development only). A lazy `$watch` is meant to run only when its watched value changes. The React output skipped the first effect pass with a one-shot flag, and StrictMode's development double-invoke replays the effect with the same refs and the same dependencies, so the spent flag let the replayed pass call the callback with the initial value. A watcher that pushes its initial value back into the engine therefore ran at mount in dev, for example a camera watcher resetting a fitted map.

  The guard now remembers the last-seen dependency values and skips any pass where they are unchanged, so the replay stays silent and a real change still fires. `{ immediate: true }` watchers are unchanged. Production builds never double-invoked effects and behave as before.

  **Who is affected:** React consumers running under `<StrictMode>` in development of any component with a lazy `$watch` (the 19 React packages above). No API change.
  - @rozie/runtime-react@0.11.1

## 0.1.4

### Patch Changes

- d964275: Regenerated with the React compiler fixes. The component now always calls your current event handler: before, a handler prop (`onChange`, `onSelect`, `onReady`, …) added or replaced after mount could be skipped in favor of an earlier one when the event came from a callback registered at mount (an engine or library event, a timer, a document listener), and an inline arrow function that reads your state could see old state. No code change is needed. In `@rozie-ui/command-palette-react` and `@rozie-ui/select-react`, elements that switch between two same-tag variants (the loading / error panels, the selected-label / placeholder span) are now separate elements, so each variant mounts fresh.
- Updated dependencies [affd555]
  - @rozie/runtime-react@0.11.0

## 0.1.3

### Patch Changes

- a60b6f6: Rebuilt with the current compiler: the `<input>`/`<textarea>` change listener now passes its event names to `rozieNativeListeners`, so its handler gets the precise event type. No behaviour change.
- Updated dependencies [a60b6f6]
  - @rozie/runtime-react@0.10.2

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

- Updated dependencies [b52bd14]
  - @rozie/runtime-react@0.10.1
