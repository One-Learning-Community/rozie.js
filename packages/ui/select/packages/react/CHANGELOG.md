# @rozie-ui/select-react

## 0.1.5

### Patch Changes

- 79a1c7a: Regenerated with the compiler's whitespace fixes. The generated source keeps a line break after an `r-if` element, which the framework drops when it renders, so the rendered output is unchanged. No API change.

## 0.1.4

### Patch Changes

- 2f28ff1: Fix React `$watch` callbacks firing once at mount under React StrictMode (development only). A lazy `$watch` is meant to run only when its watched value changes. The React output skipped the first effect pass with a one-shot flag, and StrictMode's development double-invoke replays the effect with the same refs and the same dependencies, so the spent flag let the replayed pass call the callback with the initial value. A watcher that pushes its initial value back into the engine therefore ran at mount in dev, for example a camera watcher resetting a fitted map.

  The guard now remembers the last-seen dependency values and skips any pass where they are unchanged, so the replay stays silent and a real change still fires. `{ immediate: true }` watchers are unchanged. Production builds never double-invoked effects and behave as before.

  **Who is affected:** React consumers running under `<StrictMode>` in development of any component with a lazy `$watch` (the 19 React packages above). No API change.
  - @rozie/runtime-react@0.11.1

## 0.1.3

### Patch Changes

- 4652f93: The `.d.ts` / `.d.rozie.ts` sidecars now type `Array` props as `any[]` and `Object` props as `Record<string, any>`, matching the compiled component (they said `unknown[]` / `Record<string, unknown>`). Types only.
- d964275: Regenerated with the React compiler fixes. The component now always calls your current event handler: before, a handler prop (`onChange`, `onSelect`, `onReady`, …) added or replaced after mount could be skipped in favor of an earlier one when the event came from a callback registered at mount (an engine or library event, a timer, a document listener), and an inline arrow function that reads your state could see old state. No code change is needed. In `@rozie-ui/command-palette-react` and `@rozie-ui/select-react`, elements that switch between two same-tag variants (the loading / error panels, the selected-label / placeholder span) are now separate elements, so each variant mounts fresh.
- Updated dependencies [affd555]
  - @rozie/runtime-react@0.11.0

## 0.1.2

### Patch Changes

- 3c4b293: README fixes: Angular examples use the component's `<rozie-select>` selector (the PascalCase tag they showed fails to compile with NG8001); the Svelte theming import is shown as a TypeScript snippet.

## 0.1.1

### Patch Changes

- cf49212: Regenerated with the compiler fixes found while building `@rozie-ui/select`. Depending on the target and the component:
  - Angular: a two-way (`model: true`) prop is now controlled while the consumer binds a value — a write by the component only emits `<name>Change`, so a consumer that refuses the change keeps the control on its value. The prop keeps its `ModelSignal` type. `$onUpdate` hooks now run (after every render); they never ran before. An output named like a native bubbling event (`change`, `submit`, `reset`, `select`) no longer also delivers the native event to a consumer's binding.
  - Vue: a two-way prop bound one-way (`:value` without `v-model`) is now controlled too: the component's write emits `update:value` and the control keeps the consumer's value.
  - React: an `$expose` verb now runs in `flushSync`, so calls made in one tick each see what the call before left; primitive script constants are plain `const`s; a body statement no longer reads a binding declared after it on the first render.
  - Svelte, Solid: a `$watch` now sees a `$data` write made in `$onMount`.
  - Lit: a `$watch` whose getter reads both props and `$data` re-runs when only the prop changes; duplicated comments in lifecycle bodies are gone.

- d20d282: New family: `@rozie-ui/select`, the simple select. It replaces `@rozie-ui/listbox` (only `listbox-solid` was ever published; it will be deprecated in favour of `select-solid` after this release).

  Compared with `listbox-solid`:
  - The component is `Select`, the element `rozie-select`, classes `.rozie-select-*`, tokens `--rozie-select-*`.
  - The popup is positioned by `@rozie-ui/popover` (a required peer): `placement`, `offset`, `disableFlip`, `disableShift`, `block`.
  - `@tanstack/virtual-core` is now a required peer (it was optional on `listbox-solid`, but the component imports it whether or not `virtual` is set).
  - Option groups: `groups` and a `groupHeading` slot.
  - `clearable` (with `clearLabel`), and multi-select values shown as removable chips with a `chip` slot.
  - `nativePicker`: opt-in OS picker on touch devices.
  - `hideEmpty` and `selectOnTab`.
  - The `id` prop is now `idBase`.
  - Token names follow Combobox's vocabulary (for example `--rozie-select-border-color`, `--rozie-select-list-shadow`, `--rozie-select-option-active-bg`), with the same defaults.
  - The trigger is a `div[role="combobox"]` inside `.rozie-select-control` (was a `button`).
  - The `search` event is no longer part of the surface.
  - @rozie/runtime-react@0.10.0
