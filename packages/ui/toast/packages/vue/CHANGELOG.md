# @rozie-ui/toast-vue

## 0.3.5

### Patch Changes

- 9ce9adb: Regenerated with the compiler's whitespace fixes. The generated source keeps a line break after an `r-if` element, which the framework drops when it renders, so the rendered output is unchanged. No API change.

## 0.3.4

### Patch Changes

- Updated dependencies [affd555]
  - @rozie/runtime-vue@0.11.0

## 0.3.3

### Patch Changes

- 3c4b293: README fixes: Angular examples use the component's `<rozie-toaster>` selector (the PascalCase tag they showed fails to compile with NG8001); the Svelte theming import is shown as a TypeScript snippet; the Angular undo action narrows its `unknown` `data`.

## 0.3.2

### Patch Changes

- 05cb9db: Regenerated with the Vue string-ARIA fix: a nullable value bound to a string ARIA attribute (for example `aria-label`) on an HTML element is emitted with an `undefined` fallback, so a strict TypeScript consumer compiling the component's `.vue` source typechecks. Rendered markup is unchanged.
  - @rozie/runtime-vue@0.10.1

## 0.3.1

### Patch Changes

- @rozie/runtime-vue@0.10.0

## 0.3.0

### Minor Changes

- 3201801: The toaster now announces through two standing live regions that are mounted with it, instead of a `role="status"` on each toast as it is inserted (a live region that arrives together with its content is often not announced, VoiceOver especially). A polite `role="status"` region and an assertive `role="alert"` region exist before the first toast; each toast's `message` is written into one of them, and a `patch()` or `promise()` that changes the message rewrites that toast's line in place.

  `error` toasts are announced assertively (`role="alert"`) and every other type is polite. This changes `warning`, which was assertive before: it is now polite.

  Toast rows no longer carry `role` or `aria-live`, so a test or stylesheet that selects toasts by `[role="status"]` should select `.rozie-toast` instead. The exception is a toast shown without a `message` (for example `show({ data, type: 'error' })` drawn by a `#toast` slot): it has nothing to write into a region, so its own row keeps a live role (`role="alert"` for `error`, `role="status"` otherwise) and slot-only content is still announced. A `patch()` that adds or clears the message moves the toast between the two forms.

  The regions carry `message`, so pass one to `show()` even when a `#toast` slot renders its own content. New `disableAnnounce` prop for a slot that supplies its own `role` / `aria-live`: the toaster then renders no live regions, so nothing is announced twice or nested.

  On Solid, the `toastSlot` function no longer appears as a `toastslot` attribute on the root element (a compiler fix).

### Patch Changes

- @rozie/runtime-vue@0.9.1

## 0.2.3

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- 3fcfea0: Toaster: the `dismissed` event handler now has a real payload type instead of `(...args: any[]) => void`. It receives `ToastDismissedPayload` (`{ toast: ToastEntry; reason: ToastDismissReason }`), and the `#toast` slot's `toast` and `dismiss` parameters are typed too (`ToastEntry` and `(id: string) => void`). `ToastEntry`, `ToastType`, `ToastAction`, `ToastDismissReason` and `ToastDismissedPayload` are exported from the package entry. A handler written against a different payload shape may now be rejected by the type checker.
- Updated dependencies [c362398]
  - @rozie/runtime-vue@0.9.0

## 0.2.2

### Patch Changes

- @rozie/runtime-vue@0.8.0

## 0.2.1

### Patch Changes

- 64cebc6: The imperative handle's `show`/`dismiss`/`clear`/`patch`/`promise` methods now carry their real action/data-aware TypeScript signatures in every target's declaration output, instead of the untyped `(...args: any[]) => any` catch-all.

  `show()` and `patch()` were already functionally action/data-aware at runtime — both accept `{ message, type, duration, action: { label, onClick }, data }`, exactly as the README's Undo example documents — but none of the five methods carried an explicit TypeScript return-type annotation in the Rozie source, so every target's declaration emitter fell back to the untyped catch-all shape. A consumer typing `show({ actoin: {...} })` (typo) or misusing `patch()` got zero compile-time help.

  Purely a type-accuracy fix: no runtime behavior changed on any target.

## 0.2.0

### Minor Changes

- 4f2148d: A toast can now carry an action and pass-through data, from a dogfooding report: `show()`
  whitelisted `id`/`message`/`type`/`duration` and silently dropped everything else, so an "Undo"
  toast previously needed the `#toast` slot plus a side map from toast id to action.
  - `show({ action: { label, onClick } })` renders an action button in the default toast;
    clicking it calls `onClick({ id, data })` and dismisses with a new dismiss reason, `'action'`.
    An action with no `onClick` function is dropped — no dead button ships.
  - `show({ data })` carries any payload through untouched, available in the `#toast` slot's scope
    (`toast.data`), the `dismissed` payload, and the action callback.
  - `patch(id, { action, data })` can update both, so a promise-toast can gain its "Undo" action
    once it resolves.
  - The action button inherits the toast's own colour, matching every type variant. No new public
    theming token yet.

  Purely additive: `dismissed` can now also report reason `'action'`; existing consumers of
  `show()`/`patch()` are unaffected.

  **Theming — design-system bridges now yield to an ancestor's own tokens, and apply correctly on
  Lit.** Same fix as every other themed family in this release — see the `@rozie-ui/data-table`
  changeset in this release for the full description of the bridge-scoping defect and its fix.

  **Solid packaging.** `@rozie-ui/toast-solid` ships the same compiled-JS-by-default,
  JSX-under-the-`solid`-condition packaging shape as every other published Solid leaf this release
  — see the dedicated Solid packaging changeset for the full description. No API change.

### Patch Changes

- 4f2148d: Packaging fixes bundled with this release:
  - the `themes/*.css` design-token bridge files' example `import` line named the wrong package (`@rozie-ui/<family>-react`) on every non-React target — copied byte-for-byte from one canonical source. It now names `@rozie-ui/toast-vue`, this package's own.
  - this package declared `"sideEffects": false` while still shipping `themes/*.css` — a bundler was technically permitted to tree-shake those files away even on a direct `import '@rozie-ui/toast-vue/themes/<name>.css'`. `sideEffects` is now `["*.css", "**/*.css"]`, matching the React leaf.
- 4f2148d: Fixed two pre-release defects in the `action`/`data` API above before its first publish:
  - An action's `onClick` that threw an error used to leave its toast stuck forever (the
    dismiss never ran). `runAction` now dismisses with reason `'action'` in a `finally` block —
    the dismiss always happens, and the error itself still propagates (never silently
    swallowed).
  - The auto-dismiss timer now pauses on keyboard focus, not just pointer hover: tabbing to a
    toast's action (or close) button pauses it with the same exact-remainder precision as
    hover, so a keyboard user reading or acting on a toast never loses it to the timeout
    mid-interaction (WCAG 2.2.1). Hover-pause and focus-pause compose — leaving one does not
    resume the timer while the other is still active — and this is unconditional, not gated by
    `disablePauseOnHover`.
  - @rozie/runtime-vue@0.7.5

## 0.1.3

### Patch Changes

- @rozie/runtime-vue@0.7.0

## 0.1.2

### Patch Changes

- @rozie/runtime-vue@0.6.0

## 0.1.1

### Patch Changes

- Stale-publish reconciliation. The published `0.1.0` tarball predates the `0.4.0`-cluster's stacked-offset regeneration and never carried it — `pnpm publish` silently skipped republishing at the time, so the registry has been serving a `Toaster` missing the `stacked` mode's per-toast depth offset since the feature's introduction. This release republishes the current generated output:
  - **Fix: `stacked` mode's collapsed depth offset now actually applies.** The template's `v-for` was `v-for="t in toasts"` with `:style="toastStyle(t)"` (single-arg) in the published tarball; the depth-driven `--rozie-toast-depth` custom property that the `stacked` CSS relies on to fan/collapse the grid overlay was never computed per-row, so a `stacked` toaster rendered every toast at depth 0 (all stacked flush, no depth cascade). It is now `v-for="(t, ti) in toasts"` with `:style="toastStyle(t, ti)"`, threading the row index through to `depth(ti)`.
  - `depth()` itself changed from an O(n) `.findIndex()` scan per toast (invoked once per rendered row, so O(n²) per render) to O(1) arithmetic off the `v-for`-provided index — same observable depth values, no behavior change beyond the fix above.
  - The `swipeGesture` pointer-drag bookkeeping moves from `ref<any>(null)` to a plain module-scope `let`, matching the hoisted-non-reactive-bookkeeping convention used elsewhere in the corpus (the value is never read from the template, only from the four `onToastPointer*` handlers) — an internal implementation detail with no observable behavior change.
  - No prop/event/emit surface change. The `stacked` prop and its opt-in behavior shipped as designed in the `0.1.0` minor; only the depth-offset computation was missing from what actually reached npm.
- @rozie/runtime-vue@0.2.1 (unchanged — no runtime bump in this wave)

## 0.1.0

### Minor Changes

- a7bc443: Toast UX cluster — closes the four previously-deferred `@rozie-ui/toast` UX items in one wave:
  - **Precise remaining-time hover pause.** Hovering the stack now stores each timer's exact remainder instead of a full restart — a 1000ms toast hovered ~600ms in and released dismisses ~400ms later, not after a fresh 1000ms.
  - **The family's first event, `@dismissed { toast, reason }`.** Every dismissal (timer expiry, the close button, the `dismiss()` verb, or a swipe) routes through one funnel and fires `dismissed` exactly once, before a new CSS enter/exit animation lifecycle runs; `clear()` stays bulk and fires nothing.
  - **`patch(id, changes)` and `promise(p, { loading, success, error })`.** `patch` updates an existing toast in place (message/type/duration, with duration-key timer restart semantics). `promise` shows a `{ type: 'loading' }` spinner toast synchronously and flips it to success/error at settle — the timer starts at settle, and a toast dismissed while pending is never resurrected.
  - **Pointer swipe-to-dismiss**, on by default (`disableSwipe` opts out): direction auto-derived from `position`, a 45%-width/velocity threshold, rubber-band on the wrong direction, and spring-back below threshold.
  - **An opt-in `stacked` collapsed stack**: a sonner-style depth-driven grid overlay (newest on top, depth 3+ hidden) that expands to the normal flex column on hover or keyboard focus.
  - 6 new theming tokens (`--rozie-toast-enter-duration`, `--rozie-toast-exit-duration`, `--rozie-toast-stack-offset`, `--rozie-toast-stack-scale-step`, `--rozie-toast-spinner-size`, `--rozie-toast-spinner-color`) with preset mappings across the shadcn/Material/Bootstrap theme bridges.

  The public surface grows from 5 props / 0 events / 3-verb handle to 7 props / 1 event / 5-verb handle; the `toast` scoped slot and all five existing props are unchanged. No breaking changes.

### Patch Changes

- @rozie/runtime-vue@0.2.0
