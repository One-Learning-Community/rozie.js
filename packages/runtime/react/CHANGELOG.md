# @rozie/runtime-react

## 0.11.5

### Patch Changes

- 5ae2447: `r-keynav`'s `@keynav-commit` now fires on an item's `click`, not on `pointerdown`. This applies to all six targets.

  Before, the root `pointerdown` listener set the active item and committed in one step. A click with no pointerdown committed nothing: a screen reader activating a button, `element.click()`, or Space on a `<button>`. It also committed on press, so pressing an item and dragging away still committed. An author who added `@click` to cover those cases got two commits on every real mouse click.

  Now pointerdown only moves the active item, and the commit happens on the click. A real mouse release, a screen-reader click, and Space on a native button each commit exactly once, and a press that is dragged off the item commits nothing. On React, a click that also changes the active item runs your handler after the re-render, so a handler that reads `$data.active` sees the new value.

  Enter on a native `<button>` or `<a href>` item is now left to the browser. `r-keynav` no longer calls `preventDefault` and no longer commits on keydown for those items, so the browser's own click is the single commit. That also means the element's default action runs: a submit button submits its form, and a link navigates. Enter on anything else (the `<input>` of an `activedescendant` root, a `<div>` or `<li>` item) still commits once, as before. In a grid, clicking a disabled cell still sets active and never commits.

  Do not bind `@click` to the same action as `@keynav-commit`.

  A click or Enter on a control nested inside an item (a row's delete `<button>`, a link, an `<input>`) belongs to that control and never commits the item, on all six targets. You do not need `@click.stop` on it, and `@click.stop` does not behave the same across targets (React, Svelte and Solid delegate their handlers). Clicking text inside a `<label>` in an item still commits the item once. If an item's own `keydown` handler cancels Enter with `preventDefault` on a native item, `r-keynav` commits it itself, because the browser then sends no click.

  Space typed in the middle of a `.typeahead` search (a label like "Save as") is now taken by the search and prevented, so it no longer clicks a native `<button>` item and commits. Space with no search in progress still clicks the focused button, which commits.

  If a re-render replaces the pressed item's node between pointerdown and the release (for example a keyed list whose key depends on the active index), the browser sends no click at all, because the node the press began on is gone. `r-keynav` then commits on the release, as long as the pointer is released on the item now rendered at the same index, and ignores any click the browser still sends for that gesture, so the commit fires exactly once. A press released on a different item commits nothing.

  On touch, cancelling `touchstart` on items stops the browser from generating a click, so a tap only moves the active item. Use `-webkit-touch-callout: none; user-select: none` in CSS instead. The guide says so.

  New exports from `@rozie/runtime-keynav-core`: `isNativeEnterActivation`, `isNestedControlTarget`, `leaveEnterToBrowser`, `createClickTracker` (and its `KeynavClickTracker` type), the `KeynavKeydownContext` type, and `onClickActivate` on the state machine. `onPointerActivate` is kept, unchanged and marked deprecated, because Angular leaves already published inline a controller that calls it on pointerdown.

  Upgrade the runtimes together with `@rozie/core`: regenerated Angular leaves import the new helpers (`leaveEnterToBrowser`, `createClickTracker`) from `@rozie/runtime-keynav-core`.

- Updated dependencies [5ae2447]
  - @rozie/runtime-keynav-core@0.11.4

## 0.11.4

### Patch Changes

- 576faae: An `r-keynav` group with no `@keynav-commit` bound no longer swallows Enter. Before, the group called `preventDefault()` on Enter as a "commit" even though nothing was listening, so a native `<button>` inside a roving group could not be activated from the keyboard. Now Enter is left to the browser unless a commit handler is bound. That holds on React, Vue, Svelte, Solid, Lit and Angular, for both list and `.grid()` roots. A click on an item in such a group only sets the active item.

  Groups that bind `@keynav-commit` behave exactly as before: Enter is prevented and the handler fires with the active index, and on a grid root a disabled active cell is still prevented and not committed. The emitted output for those groups is unchanged.

  `KeynavHost.commit` in `@rozie/runtime-keynav-core` is now optional, and so is `onCommit` on each runtime's keynav options. Absent means "no commit handler". Hosts that already supply `commit` keep working with no edit.

  Upgrade the runtime packages together with `@rozie/core`: output from this core for a group without `@keynav-commit` omits `onCommit`, which an older runtime would try to call on Enter or click.

- Updated dependencies [576faae]
  - @rozie/runtime-keynav-core@0.11.3

## 0.11.3

### Patch Changes

- 4373be2: `rozieNativeListeners` and `rozieIndeterminate` forward a React 19 callback ref's cleanup: when the element's own ref returns a cleanup function, it is called on detach instead of the ref being called again with `null`.
- 27e63f2: New helpers used by components compiled with this `@rozie/core`: `rozieSelected` (Svelte action that keeps an `<option>`'s `selected` property in step with its `:selected` binding) and `rozieIndeterminate` (React ref callback that sets an `<input>`'s `indeterminate` property and forwards the element's ref).

## 0.11.2

### Patch Changes

- @rozie/runtime-keynav-core@0.11.2

## 0.11.1

### Patch Changes

- @rozie/runtime-keynav-core@0.11.1

## 0.11.0

### Patch Changes

- affd555: Three React fixes:
  - `$emit` now calls the consumer's current handler. A `<script>` `$emit`, or an inline `$emit` in a `<listeners>` entry, read the handler prop from the render that created the calling function, so a function that outlives its render (handed to a third-party library from `$watch` or `$onMount`, or a document listener subscribed once) kept calling an old handler: a handler added or replaced after mount was never called, and an inline consumer arrow saw stale state. The other five targets already called the current handler. `$emit('x', …)` now reads `onX` through a ref updated on every render.
  - A static `key="x"` attribute is kept, on a component and on a native element. It was dropped from the React output. A bound `:key="'x'"` already worked on a component; on a native element outside an `r-for`, React output still drops a bound `:key` (unchanged by this release), so use a static `key` there.
  - The branches of an `r-if` / `r-else-if` / `r-else` chain (and of an `r-match`) remount when they switch. When two branches rendered the same component or the same native tag, React reused one instance across the switch, so it carried over: a component's state (two `<DataTable>` branches shared one table, with its page, sort, filter and selection), and for native elements the DOM node itself — an `<input>` kept its typed value and focus, and a CSS transition or animation did not restart. The other five targets remount. Such branches now get distinct keys (`rozie-if-<chain>-<branch>`), unless the author gave a `key`; inside an unkeyed `r-for` the key also carries the row index, so a switch in one row remounts only that row. A lone `r-if`, and chains whose branches are different tags, are unchanged. Hand-written React JSX (`cond ? <X /> : <X />`) still shares one instance by React's rules; give each a different `key`.

- Updated dependencies [affd555]
  - @rozie/runtime-keynav-core@0.11.0

## 0.10.3

### Patch Changes

- @rozie/runtime-keynav-core@0.10.3

## 0.10.2

### Patch Changes

- a60b6f6: `.capture`, `.passive` and `.once` now work on template `@event` bindings on every target, not only in `<listeners>`. Before, Svelte and Angular rejected them, Solid warned and bound the handler without the option, and React did the same for `.passive` and `.once` (so a `.once` handler fired every time). Vue and Lit already supported them.

  Where a target's template syntax can't carry the option, the listener is attached with `addEventListener` through a small runtime helper, with the same handler, guards and `$event` as before:
  - React: `.capture` alone still compiles to `on<Event>Capture`; `.passive`/`.once` go through `rozieNativeListeners` on the element's ref.
  - Svelte: a `use:rozieListeners` action (new in `@rozie/runtime-svelte`).
  - Angular: a `RozieListen` directive (new in `@rozie/runtime-angular`), added to the component's `imports` only when used.
  - Solid: `rozieNativeListeners` (new in `@rozie/runtime-solid`) called from the element's ref, so it works on solid-js 1.8.

  `.once` on a child component's event (`<Child @ping.once="...">`) now works on every target too, where React, Svelte, Angular and Solid used to reject it. Each rendered child gets its own once, including each child in an `r-for`: React uses a `useRozieOnce` hook keyed by the loop keys, Svelte a `rozieOnce` wrapper and Solid a `rozieOnceCall` function, each made once per child, and Angular a `RozieOnce` directive on the tag. `.capture` and `.passive` stay a compile error on a component event, since a component event is a callback, not a DOM listener. (React used to emit an `on<Event>Capture` prop that was never called.)

  Angular: the class members that template event bindings call (the wrappers for key and other guards, `.debounce`, `.throttle`, and several listeners merged onto one event) are now `protected` instead of `private`. Strict template type-checking, which the Angular CLI enables by default, rejected the `private` ones with TS2341, so an app compiling `.rozie` source with strict templates failed to build.
  - @rozie/runtime-keynav-core@0.10.2

## 0.10.1

### Patch Changes

- b52bd14: Emitter fixes:
  - React: `@change` on an `<input>` or `<textarea>` now listens to the DOM `change` event, which fires when the user commits an edit (on blur, or Enter in a single-line input), as on the other five targets. It used to compile to React's `onChange`, which fires on every keystroke. The listener is attached through the element's `ref` by a new `@rozie/runtime-react` helper, `rozieNativeListeners`; an author `ref` or bound `:ref` on the same element keeps working, and `.once`, `.passive` and `.capture` become listener options (`.once` fires once even across re-renders). `<select>` and checkbox, radio and file inputs keep `onChange`, where React's event already matches the DOM one. An input with both `r-model` and `@change` no longer merges the two into one per-keystroke handler.
  - React: top-level helpers that call each other (`ping` calls `pong`, `pong` calls `ping`) no longer throw `Cannot access 'pong' before initialization` on the first render. The call to the helper declared later goes through a ref kept up to date after its declaration; a `$computed` that calls one of them is placed after that update, and the earlier helper's dependencies include what the later one reads, so a `$watch` or `$computed` calling it still re-runs when that state changes.
  - React, Angular and Solid: `$data.n++` / `$data.n--` (and a model prop's) as a template event handler or `<listeners>` handler goes through the state setter. React emitted `n++` on the `useState` constant (a TypeError on click), Angular and Solid emitted `n()++`, which does not compile.
  - @rozie/runtime-keynav-core@0.10.1

## 0.10.0

### Patch Changes

- @rozie/runtime-keynav-core@0.10.0

## 0.9.1

### Patch Changes

- @rozie/runtime-keynav-core@0.9.1

## 0.9.0

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- Updated dependencies [c362398]
  - @rozie/runtime-keynav-core@0.9.0

## 0.8.0

### Minor Changes

- a9d67cb: React: a consumer's DOM listener now fires alongside the component's own handler when the component's root element binds its own `@event` and passes attributes through (the default). Before, the root emitted `<el {...attrs} onClick={own}>`, and JSX's last-wins rule silently dropped the consumer's `onClick` — while Vue, Svelte, Solid and Lit already fired both. The root now emits `{...mergeListeners({ onClick: own }, pickListeners(attrs))}` after its merged `className`, so both handlers fire (own first) and the merged class is never re-applied.

  `@rozie/runtime-react` gains `pickListeners`, the React port of the Solid helper: it filters the pass-through bucket down to function-valued `on*` keys before the merge.

  Every React `mergeListeners(...)` events partial is now typed with `satisfies <element props> & Record<string, unknown>`, so its handlers get the same `$event` type they would have as JSX props — previously the listener-merge partial (e.g. `r-on="$listeners"` plus a local `@click` with `inherit-attrs="false"`) emitted an untyped `$event`, an implicit-`any` error under a strict consumer tsconfig.

### Patch Changes

- @rozie/runtime-keynav-core@0.8.0

## 0.7.5

### Patch Changes

- @rozie/runtime-keynav-core@0.7.5

## 0.7.4

### Patch Changes

- @rozie/runtime-keynav-core@0.7.4

## 0.7.3

### Patch Changes

- @rozie/runtime-keynav-core@0.7.3

## 0.7.2

### Patch Changes

- @rozie/runtime-keynav-core@0.7.2

## 0.7.1

### Patch Changes

- @rozie/runtime-keynav-core@0.7.1

## 0.7.0

### Patch Changes

- @rozie/runtime-keynav-core@0.7.0

## 0.6.0

### Patch Changes

- @rozie/runtime-keynav-core@0.6.0

## 0.5.3

### Patch Changes

- @rozie/runtime-keynav-core@0.5.3

## 0.5.2

### Patch Changes

- @rozie/runtime-keynav-core@0.5.2

## 0.5.1

### Patch Changes

- Version-alignment release riding the changesets `fixed` group so the whole toolchain ships one coordinated version alongside the `@rozie/core` Solid emitter fix. No source change in this wave, no behavior change.
- Updated dependencies
  - @rozie/runtime-keynav-core@0.5.1

## 0.5.0

### Minor Changes

- `@rozie/runtime-lit` gains a new public export, `RozieSlotDistributor` — a reactive
  controller that performs manual slot assignment for a Lit shadow root, used wherever a
  component needs to route projected children into loop-generated `<slot>` targets
  (e.g. carousel slides). Adopting manual `slotAssignment` turns OFF the browser's
  automatic Text-node projection for that shadow root: raw text children must now be
  assigned to a slot explicitly, and any code reading `assignedNodes()` needs to guard
  for the manual-assignment case. A host that adopts the controller needs its
  `shadowRootOptions` typed as `ShadowRootInit`.

  `@rozie/core` adds two new compile-time diagnostics and one new template sigil:
  - **ROZ148** — flags a prop whose name collides with an emitted callback name, before
    it becomes a runtime shadowing bug on a target that lowers the prop to a method.
  - **ROZ210** — flags a reserved slot name so it can't silently collide with an
    internally-generated one.
  - **`$slotted`** — a new member sigil authors can read inside a loop to get the live,
    reactively-assigned elements projected into that iteration's slot.

  `@rozie/{cli,unplugin,babel-plugin}` bundle `@rozie/core`'s compiler, so this release
  carries the same diagnostics and `$slotted` lowering through to every consumer of
  those packages — the compiler itself moved even though none of these three changed
  their own source. `$slotted` lowers to a reactive assigned-elements signal on the Lit
  target (backed by `RozieSlotDistributor`, gated behind a new `shouldDistributeSlots`
  check so it only emits where a loop actually needs manual slot assignment) and to a
  plain `[]` on the five hostless targets (React, Vue, Svelte, Solid, Angular), where
  there's no shadow root to distribute into.

  `@rozie/runtime-{react,vue,svelte,solid,keynav-core}` are version-aligned to 0.5.0 by
  the changesets `fixed` group riding the `runtime-lit` minor above — this is a
  version-alignment release only; none of these five packages has a source or behavior
  change in this wave.

  `@rozie-ui/date-picker-*` (all six targets) — day and caption labels are now derived
  from `Intl`, with a new `labels` prop for overriding them; range-span selections now
  validate against `disabled` dates; and the calendar header adds drill-in/drill-out
  navigation verbs.

  `@rozie-ui/embla-*` (all six targets) adopts `$slotted` for its carousel slides. On
  the Lit target specifically, this closes a real projection gap: raw `slot="slide"`
  children are now distributed per-iteration instead of only the first iteration
  claiming them.

  `@rozie-ui/{combobox,command-palette,data-table,sortable-list,tags,toast}-lit` are
  regenerated against the new Lit emitter output above — each already used a loop-slot
  pattern that now runs through `RozieSlotDistributor` / `$slotted` instead of the prior
  ad hoc approach, with no observable behavior change for existing consumers of these
  specific leaves.

### Patch Changes

- Updated dependencies
  - @rozie/runtime-keynav-core@0.5.0

## 0.4.0

### Minor Changes

- `r-keynav`'s tabindex focus model no longer steals DOM focus or scrolls on a
  cold page load, or on any mount/re-appearance while focus sits on an
  unrelated element elsewhere on the page. Previously the first focus/scroll
  pass after mount (or a conditionally-rendered `r-if` root re-appearing)
  always ran unconditionally, which could yank keyboard focus into a
  just-mounted component even though the user was never interacting with it.

  The new rule is strict component containment: the guarded first/redundant
  pass only focuses and scrolls when DOM focus is already somewhere inside the
  owning component's rendered subtree (not merely "somewhere on the page").
  Arrow-key navigation and every other active-index change are completely
  unaffected — they still focus and scroll unconditionally, exactly as
  before.

  `@rozie/runtime-keynav-core` exports the shared containment predicate
  (`focusIsWithinScope` plus its `composedActiveElement`/`composedContains`/
  `documentHasRealFocus` building blocks) that every target implementation
  calls, so the semantics can never drift between React, Vue, Svelte, Solid,
  Lit, and Angular. React, Vue, Svelte, and Solid thread an additive, OPTIONAL
  runtime option — `getFocusScope` — through to the predicate; Lit derives its
  scope from `this.host` and Angular from an injected `ElementRef`, so neither
  needs the extra field. **Compatibility contract:** a previously-published
  leaf calling this runtime WITHOUT `getFocusScope` (i.e. not yet regenerated)
  degrades to the OLD document-scoped fallback rather than the old
  unconditional-focus behavior — never the reverse, and never a hard
  rejection.

  This release also folds in a drill-continuity fix: a component-internal
  transition that destroys the currently-focused element as part of the same
  render that resolves a sibling attachment's guarded pass (date-picker's
  months → days Escape exit is the concrete case) is treated as "still within
  scope" for a short, bounded window after the removal, so keyboard focus
  correctly lands back on the resolved item instead of falling to `<body>`.
  That window is chained across three animation frames rather than one,
  specifically so it survives a sibling consumer's own
  `requestAnimationFrame`-deferred value resolution (needed on React and
  Solid, whose effect/DOM-commit ordering can otherwise clear the window one
  frame too early — see `@rozie/runtime-keynav-core`'s `focusGuard.ts` module
  doc comment for the full mechanism).

  `@rozie/runtime-lit` additionally ships a previously-unreleased fix
  (`963233d1`): a multi-root `KeynavController` (multiple independent
  `r-keynav` groups sharing one shadow root, e.g. date-picker's day/months/
  years panels) no longer lets an inactive group's controller steal focus
  onto a different, currently-visible group's item at the same
  `data-rozie-keynav-item` index, and a group's root re-appearing with an
  unchanged active index is correctly re-focused instead of silently
  dropped.

  `@rozie/core`, `@rozie/cli`, `@rozie/unplugin`, and `@rozie/babel-plugin`
  bump because the compiler's five target emitters (bundled into `@rozie/core`
  and, through it, into the other three toolchain packages) now emit the
  `getFocusScope` wiring — one minted ref per top-level template element for
  the four fragment targets, an injected `ElementRef` host reference for
  Angular — alongside every `r-keynav` root's opts object.

### Patch Changes

- Updated dependencies
  - @rozie/runtime-keynav-core@0.4.0

## 0.2.3

### Patch Changes

- **Added: `normalizeComponentAttrs`** — the component-tag sibling of `normalizeAttrs`. It strips the same prototype-pollution key set (so the security guard is identical on every tag kind), but it does **not** apply the DOM alias table. Props that a child COMPONENT declared — `readonly`, `tabindex`, `for`, and friends — therefore survive a dynamic `r-bind` spread verbatim instead of being renamed to their DOM spellings and silently dropped. React additionally keeps the `class` → `className` rename, which is a genuine React prop-name requirement rather than a DOM alias.
- **`normalizeAttrs` is frozen.** Its body, its signature, and its exported key-map tables are unchanged in this release. This is guarded by an `it()` in `normalizeAttrs.test.ts` that was green both before and after the addition.
- Additive only. Shipped as a **patch** per repo precedent (`629f8a93`, `cd7c9d9e`, `55a9bb4b` all shipped new runtime exports as patches): these packages are pre-1.0 and their entire consumer surface is compiler-generated, so no human hand-writes these imports.

## 0.2.2

### Patch Changes

- Array-form `:style` merge. `parseInlineStyle` now accepts an **array** of
  style sources (`:style="[a, b]"`) and merges them left-to-right (later
  wins, mirroring Vue's `normalizeStyle`); each element still goes through
  the same single-value logic. `Object.assign`-merges every element into
  one `CSSProperties` accumulator. This closed the `ROZ144` restriction —
  emitters are unchanged, the array literal already reached this helper at
  the existing binding site.
- **Republish note:** `0.2.1` was cut before this landed
  (`cbe01eaa`), so the published `0.2.1` tarball does not contain it.
  `0.2.2` is the first published build with the array branch.

## 0.2.1

### Patch Changes

- @rozie/runtime-keynav-core@0.2.1

## 0.2.0

### Patch Changes

- @rozie/runtime-keynav-core@0.2.0
