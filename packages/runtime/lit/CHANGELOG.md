# @rozie/runtime-lit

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

- 309f7fd: `adoptDocumentStyles` no longer adopts disabled stylesheets into the shadow root. A disabled sheet (`sheet.disabled`, or a `<link disabled>`) is skipped, and toggling a `<link>`'s `disabled` attribute after mount drops or re-adopts it without a remount.
- ebabb95: `adoptDocumentStyles` (the `<rozie adopt-document-styles>` bridge) now follows the document after mount. A stylesheet added later (a lazy chunk's CSS, a theme loaded on demand, an HMR update) reaches every connected adopting Lit host without a remount, a removed one is dropped, and a `<link>` is adopted once it has loaded. One shared observer runs only while an adopting host is connected.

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

- a46443a: Lit: a component that is removed from the page and added back works again. Its mount code (`$onMount`) runs again after a real teardown, as on the other targets, so listeners, observers and engine instances are set up again instead of staying torn down. Moving an element within the same task (remove and re-append before it has torn down) keeps the running instance, as before. Mount code and top-level script statements that run again see the element's retained property values.

  Lit: a prop typed with a `<types>` alias made only of string literals (or only of number literals) is now a plain reflected attribute, so `<my-el mode="compact">` works in HTML. It used to be an `Object` property whose attribute value was parsed as JSON, which failed and left the prop `null`.

  Lit: a plain-HTML or Lit consumer (not compiled by Rozie) can fill ANY slot that passes params through the element's `rozieSlots` property, keyed by the slot name (`default` for the default slot): ``el.rozieSlots = { default: ({ item }) => html`<span>${item.label}</span>` }``. The record was only read for dynamically named slots and names that are not identifiers, so an entry for an ordinary scoped slot was silently ignored. It is now tried first for every scoped slot (portal slots excepted), and a component's `$slots.<name>` check counts a record fill as filled, so content gated by `r-if="$slots.<name>"` (for example command-palette's `icon` / `actions` / `trailing` row slots) renders for a record-only fill. A Rozie consumer's fill and the native `<slot>` fallback work as before.

  Changed — Lit: a component's events no longer bubble or cross shadow roots, as on the other targets. `$emit('name', payload)` now dispatches `new CustomEvent('name', { detail: payload, bubbles: false, composed: false })` on the element. A listener on the element itself (`@name=${…}` in a Lit template, `el.addEventListener('name', …)`, a Rozie consumer's `@name`) works as before. A listener on an ancestor element, or outside the shadow root the element sits in, no longer hears it: listen on the element itself. This also means an outer `@rozie-ui/sortable-list` no longer hears the `start` / `add` / `remove` / `reorder` / `end` events of a list nested inside its rows, so the `e.composedPath()[0]` check is no longer needed. Model `*-change` events already behaved this way.

  Lit: a wrapper that forwards `r-on="$listeners"` to a child Rozie component re-dispatches the child's events on its host for the event types its consumer listens for (`@name=${…}`, `addEventListener`), and keeps doing so after the wrapper is moved in the DOM. More generally, an `r-on` listener object re-attaches as soon as its element reconnects, instead of at the element's next render. Listeners added before the component was defined are not seen (the DOM cannot list them); see Cross-Framework Parity.

  Lit: a component whose first render ran after it had already been removed from the page no longer runs its mount code (`$onMount`, document listeners) while detached, where nothing would tear it down; it mounts when it is added back.

  The `@rozie-ui/*-lit` packages listed here are rebuilt with one or more of these fixes; none of them has a string-union prop.
  - @rozie/runtime-keynav-core@0.10.3

## 0.10.2

### Patch Changes

- @rozie/runtime-keynav-core@0.10.2

## 0.10.1

### Patch Changes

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

### Patch Changes

- a9d67cb: Lit now converts a union prop's HTML attribute using the whole union, not just its first member. The order of the members in `type: [...]` no longer changes anything.
  - A `[Number, String]` prop, in either order, turns a numeric attribute such as `height="600"` into the number `600` and keeps `height="auto"` as the string `'auto'`. Before, `[Number, String]` turned `'auto'` into `NaN`, and `[String, Number]` never produced a number.
  - A union of `String` with complex members only (for example `[Object, String]`) reads the attribute as a string in any order. Before, an `Object`-first union JSON-parsed the attribute, so a plain string became `null`.
  - `model: true` props follow the same rules. A `[Number, String]` model prop no longer turns `'auto'` into `NaN`, and a `[Boolean, String]` model prop no longer collapses every string attribute to `true`; it now matches the non-model `[Boolean, String]` behavior (`'true'`, `'false'` and a bare attribute are booleans, any other string stays a string).
  - New `@rozie/runtime-lit` export `rozieNumberOrStringAttr`, the attribute converter the regenerated Lit output uses for a Number+String union. Shipped as `patch` like earlier additive runtime-lit exports: it is consumed by generated leaf code, and `@rozie/runtime-lit` versions in lockstep with the fixed toolchain group.

  Unchanged: the non-model `[Boolean, String]` converter, unions without a `String` member (such as `[Element, Object]` or `[Object, Boolean]`), property bindings (which never pass through an attribute converter), and the React, Vue, Svelte, Angular and Solid targets.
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

### Minor Changes

- dcc3336: Lit's `$computed` now caches on its declared dependencies, matching every other compile target
  (React's `useMemo`, Solid's `createMemo`, Vue/Angular's `computed`, Svelte's `$derived`). Before
  this release, a Lit `$computed` compiled to a plain, uncached getter re-evaluated on every property
  access — so a `$computed` returning an object or array yielded a fresh reference on every render,
  defeating any downstream `$watch(() => $props.x, ...)` that expected referential stability.

  New public export: `rozieMemo(host, key, deps, compute)`, a dep-value-compared memoization helper
  (added to `@rozie/runtime-lit`). The Lit emitter now wires every memoizable `$computed` getter
  through it automatically — no author-facing syntax change. A computed whose dependencies include a
  closure call, a `$slots`/`$slotted` read, or an otherwise-unresolvable path still emits the
  previous uncached getter, unchanged.

  No `@rozie-ui/*-lit` leaf package requires a version bump from this change: across the full shipped
  component surface, exactly one `$computed` declaration (`@rozie-ui/slider`'s `fillStyle`) exists,
  and its single dependency is a closure call — so it continues to bail to the pre-existing uncached
  getter, byte-identical.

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

## 0.2.2

### Patch Changes

- Array-form `:style` merge. `rozieStyle` now accepts an **array** of style
  sources (`:style="[a, b]"`) and merges them left-to-right (later wins,
  mirroring Vue's `normalizeStyle`); each element still goes through the
  same single-value logic. Every element is merged into ONE plain object
  (a string element's declarations parsed, keeping original casing since
  `styleMap` itself dispatches per-key on dash-presence) and then
  `styleMap(merged)`. This closed the `ROZ144` restriction — emitters are
  unchanged, the array literal already reached this helper at the existing
  binding site.
- **Republish note:** `0.2.1` was cut before this landed
  (`cbe01eaa`), so the published `0.2.1` tarball does not contain it.
  `0.2.2` is the first published build with the array branch.

## 0.2.1

### Patch Changes

- c279a7e: Add a new public `rozieResolvePortalledRef` helper, consumed by regenerated Lit leaves so author `ref="x"` bindings inside an `r-portal`-relocated subtree resolve correctly after `RoziePortalController` moves the subtree out of `this.renderRoot` (previously such refs resolved to `null` after the first render). Shipped as `patch` for this explicitly-scoped fix wave: the export is additive/non-breaking and is primarily consumed by our own generated leaf code, which pins `@rozie/runtime-lit` via `workspace:*` (resolved to the exact published version at publish time), so no consumer peer-range edit is required. Note for the record: strict semver would treat a new public export as `minor`; because `@rozie/runtime-lit` versions in lockstep with the rest of the fixed toolchain group, a `minor` bump here would rev the whole group from 0.2.0 to 0.3.0. Change this changeset to `minor` if strict-semver is preferred — no other file changes are needed either way.
  - @rozie/runtime-keynav-core@0.2.1

## 0.2.0

### Minor Changes

- 364f4c5: Add the `r-portal="<container-expr>"` element-level teleport directive. Distinct from the pre-existing `<slot portal />` slot-content-INTO-container primitive (`$portals.NAME(...)`, untouched by this change): `r-portal` relocates an ORDINARY template element's own rendered subtree OUT to a container the expression resolves to, using each target's native teleport construct — React `createPortal`, Vue `<Teleport :to :disabled>` (emitter-only; authors still cannot write `<Teleport>` directly, `ROZ926` gates author input only), Solid `<Portal>` under `<Show>`, a new Svelte `roziePortal` action (`@rozie/runtime-svelte`), an AOT-safe Angular `effect()`/`viewChild()` field pair, and a new Lit `RoziePortalController` ReactiveController (`@rozie/runtime-lit`) driving a cached `@query(..., true)` ref.

  A falsy container expression renders the subtree in place — byte-behavior-identical to omitting the directive — so a consumer-facing `appendTo`-style prop can safely default off with zero churn for existing consumers.

  Three new diagnostics (`ROZ990`–`ROZ992`) reject `r-portal` on a `<slot>` (redirect to the boolean `portal` attribute), on a `<components>`-registered child component (v1 limitation — only plain/host elements may portal), and with an empty value.

  Lit is the one target with a real correctness gap to close: `static styles`' shadow-scoped CSS never reaches a light-DOM-relocated element, so the Lit emitter now also pushes the component's own scoped CSS through the existing `injectGlobalStyles` sink whenever `r-portal` is in use — the relocated element already carries the component's scope attribute, so the globally-injected rules match only that component's own elements.

### Patch Changes

- @rozie/runtime-keynav-core@0.2.0
