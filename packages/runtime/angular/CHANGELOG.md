# @rozie/runtime-angular

## 0.11.2

## 0.11.1

## 0.11.0

### Patch Changes

- affd555: Three React fixes:
  - `$emit` now calls the consumer's current handler. A `<script>` `$emit`, or an inline `$emit` in a `<listeners>` entry, read the handler prop from the render that created the calling function, so a function that outlives its render (handed to a third-party library from `$watch` or `$onMount`, or a document listener subscribed once) kept calling an old handler: a handler added or replaced after mount was never called, and an inline consumer arrow saw stale state. The other five targets already called the current handler. `$emit('x', …)` now reads `onX` through a ref updated on every render.
  - A static `key="x"` attribute is kept, on a component and on a native element. It was dropped from the React output. A bound `:key="'x'"` already worked on a component; on a native element outside an `r-for`, React output still drops a bound `:key` (unchanged by this release), so use a static `key` there.
  - The branches of an `r-if` / `r-else-if` / `r-else` chain (and of an `r-match`) remount when they switch. When two branches rendered the same component or the same native tag, React reused one instance across the switch, so it carried over: a component's state (two `<DataTable>` branches shared one table, with its page, sort, filter and selection), and for native elements the DOM node itself — an `<input>` kept its typed value and focus, and a CSS transition or animation did not restart. The other five targets remount. Such branches now get distinct keys (`rozie-if-<chain>-<branch>`), unless the author gave a `key`; inside an unkeyed `r-for` the key also carries the row index, so a switch in one row remounts only that row. A lone `r-if`, and chains whose branches are different tags, are unchanged. Hand-written React JSX (`cond ? <X /> : <X />`) still shares one instance by React's rules; give each a different `key`.

## 0.10.3

### Patch Changes

- 54962c5: Angular: an object or nested array inside a `:class` list is now applied, matching the other targets. `:class="['card', { active: isActive }]"`, or a list holding a prop whose value is an object or array, used to lose those classes on Angular, because Angular's own `[class]` binding only takes plain strings inside a list (and `[ngClass]` rejected them). Such values are now flattened to one class string by the new `rozieClass` helper in `@rozie/runtime-angular`. Plain strings, plain `{ ... }` objects and lists of plain strings bind as before.

  `@rozie-ui/sortable-list-angular`: an object or array `itemClass` / `listClass` (for example `{ 'is-flagged': true }`) now lands on the rows and the list.

- 983dd15: Fast key presses no longer drop updates on Angular. A two-way (`model: true`) prop that the consumer binds read the old value until Angular's next change detection, a task after the write, and keyboard events run before it. A component that reads its value and writes the next one (number-field ArrowUp, sortable-list ArrowDown) built each press on the stale value: ten quick ArrowUp presses on a number field moved it by one, and sortable-list keyboard reordering moved the wrong row. A write is now held until the consumer answers; any value the consumer sends wins at once, and a refused write still goes back to the consumer's value one task later.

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

## 0.10.1

### Patch Changes

- 05cb9db: Emitter fixes for strict TypeScript consumers of the generated source:
  - Vue: a nullable value bound to a string ARIA attribute on an HTML element (`aria-controls`, `aria-describedby`, `aria-details`, `aria-errormessage`, `aria-flowto`, `aria-keyshortcuts`, `aria-label`, `aria-labelledby`, `aria-owns`, `aria-placeholder`, `aria-roledescription`, `aria-valuetext`) is emitted with an `undefined` fallback, so a strict vue-tsc consumer compiling the `.vue` source no longer reports TS2322. This now also covers the interpolated form (`aria-label="{{ x }}"`). `aria-colspan`, `aria-rowspan`, `aria-posinset` and `aria-setsize` join the numeric ARIA names that Vue and React already drop when null. Rendering is unchanged (Vue removes the attribute for `null` and `undefined` alike); a binding on a component tag is left as written.
  - Solid: an `r-if` / `r-else-if` / `r-else` inside an `r-for` whose condition reads the loop item lowers to a JSX conditional inside a fragment instead of `Show`, so TypeScript narrows the item in the branch (a union item fed to a `number` slot param no longer fails). The other five targets already narrowed; rendering and updates are unchanged.
  - React: a keyed `r-for` with several root nodes no longer repeats the key on the branches of an `r-if` child (the enclosing `Fragment` already carries it). The repeat was redundant and, when the key expression re-tests the discriminant the branch narrows, failed strict TypeScript (TS2367).
  - Solid: an `r-if` / `r-else-if` whose condition tests a `$props`, `$data`, `$computed` or model value (truthiness, `!!x`, or a `!= null` / `!== null` / `!== undefined` comparison) and passes that value on (a slot param, a function argument, a member access, a child prop) now renders through `Show`'s callback form, so TypeScript narrows the value in the branch the way the other targets already did. Rendering and updates are unchanged; every other conditional is emitted exactly as before, and event handlers keep reading the live value.
  - Angular: inside an `@if` branch that tested a `$props`, `$data`, `$computed` or model value non-null (the same guard shapes), a re-read of that value as a member access, a function argument or a child component input is emitted with a type-only non-null assertion (`picked()!.name`), so an Angular `strictTemplates` build no longer reports TS2531 / TS2345 on it. The assertion is erased by the template compiler; runtime is unchanged and every other binding is emitted exactly as before.
  - Lit: a `model: true` prop with `default: null` types its controllable generic and its public accessor `T | null` (it was `T`, a strict TS2322 on the generated source), matching the other five targets.
  - React: a keyed `r-for` whose only child is an `r-if` / `r-else` chain or an `r-match` no longer repeats the key on the branch elements (the row's `Fragment`, or the `r-match` host element, carries it once). The repeat failed strict TypeScript (TS2367) when the key re-tests the narrowed value.
  - `@rozie/runtime-angular`: the published tarball no longer contains `src/__tests__/rozieModel.test.ts` (the `files` list now excludes test files like every other runtime).

## 0.10.0

## 0.9.1

## 0.9.0

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.

## 0.8.0

## 0.7.5

## 0.7.4

## 0.7.3

## 0.7.2

## 0.7.1

## 0.7.0

## 0.6.0

### Minor Changes

- f3266db: `@rozie/runtime-angular` now exports `rozieDisplay`, `rozieAttr`, and `rozieToken`
  alongside the existing `RozieSlot` marker directive. The Angular target used to
  inline a copy of these three helpers (and, for `rozieToken`, its
  `globalThis`-backed cross-package registry) as module-scope declarations in
  _every_ emitted component that wrapped an interpolation or used the
  `$provide`/`$inject` context primitive — duplicating the same ~40 lines across 21
  `@rozie-ui/*-angular` leaves. The emitter now imports the helpers from
  `@rozie/runtime-angular` instead.

  Behavior is unchanged: the delegating `rozieDisplay`/`rozieAttr` class methods
  Angular templates call are untouched, `rozieToken`'s `globalThis`-backed identity
  guarantee is preserved verbatim, and a component using none of the three continues
  to carry no reference to `@rozie/runtime-angular` at all. `number-field` and `otp`
  (previously the only two Angular leaves with no existing `@rozie/runtime-angular`
  dependency) now declare it in both `package.json` and `ng-package.json`'s
  `allowedNonPeerDependencies`.

- 78d5b5b: `@rozie/runtime-angular` now exports `createRozieAttrApplier` and
  `createRozieHostAttrsReader` alongside the existing `RozieSlot`,
  `rozieDisplay`, `rozieAttr`, and `rozieToken` exports. The Angular target
  used to inline a copy of the `r-bind`/`$attrs` spread attribute applier and
  host-attribute reader (~85 lines: three `WeakMap` prev-state caches, the
  class/style merge logic, and the host-attribute fold) as a private-field
  IIFE pair in _every_ emitted component that used `r-bind` spread or read
  `$attrs` — 158 tracked emitted files, of which 23 are shipped
  `@rozie-ui/*-angular` leaf sources across 21 leaves.

  The emitted component keeps performing both `inject(Renderer2)` /
  `inject(ElementRef)` calls itself, in the same class-field initializer
  position; it now passes the resolved instance into the runtime factory
  (`createRozieAttrApplier(inject(Renderer2))`) instead of resolving it
  internally. Neither factory ever calls `inject()` or names an Angular
  type — both accept a structural interface (`RozieAttrRenderer`,
  `RozieHostRef`) — so this package still never resolves an Angular DI token
  itself, and the peer-keyed cross-package instance-identity hazard
  (`71dff1d5`) is structurally unreachable rather than merely tested against.

  Merge semantics, applied DOM output, and evaluation order are unchanged: a
  wrapper's own static `class` survives a spread that also sets `class`; a
  dropped `class`/`style` key removes only the tokens/properties this applier
  previously applied; an applied style still lands with `!important` priority,
  winning the last-write race against Angular's own `[ngClass]`/`ɵɵstyleMap`
  re-apply.

  A component using neither `r-bind` spread nor `$attrs` carries no new
  reference to `@rozie/runtime-angular` — the import gate is keyed on whether
  the emitter actually pushed the corresponding field declaration, independent
  of the two Tier-1 gates (`rozieDisplay`/`rozieAttr`/`rozieToken`,
  `RozieSlot`).

- ae824bd: Angular consumers filling a producer's **record-path** slot — a dynamically-named
  slot (`<slot :name="...">`), a non-identifier statically-named slot
  (`<slot name="cell-status">`), or a `matchedFamily`-routed slot — now do it with a
  keyed `[rozieSlot]` marker directive on the fill's own `<ng-template>`, instead of
  the old `@ViewChild(..., { static: true })` + class-body `templates` getter path.

  This closes two silent-wrong-render bugs the old mechanism could not express
  correctly:
  - **A fill inside a conditional or a loop** (`r-if` / `r-for`) used to be silently
    dropped — a static `@ViewChild` query resolves once, before change detection, and
    never sees a `<ng-template>` that only exists inside an `@if`/`@for` block.
  - **Two sibling producers on one page** used to collide — the emitter's synthetic
    template-reference-variable naming reset per producer tag, so both producers'
    fills shared the same reference name and the class-body `templates` getter only
    ever emitted an entry for the first producer, silently dropping the second.

  Both are now correct: the producer collects keyed fills via a signal
  `contentChildren(RozieSlot, { descendants: true })` content query, which — unlike a
  static view query — re-evaluates on every change-detection pass and sees content
  regardless of which conditional or loop iteration it lives inside.

  **A third, related bug is fixed in the same release: a consumer's dynamic
  `#[expr]` fill used to be silently dropped whenever its target producer's own
  slots were all plain static names** (e.g. `<slot name="header">`), because the
  producer's keyed-fill intake — and, one layer up, the structural `r-if` gate
  deciding whether the wrapper element carrying that slot renders at all — only
  activated for producers that themselves declared a dynamically- or
  non-identifier-named slot. Both gates now activate for every producer that
  declares at least one slot of any kind, so a dynamic consumer fill reaches its
  target regardless of how that target names its own slots.

  **Hand-written Angular consumers get the same capability in one line of markup, no
  class-body code required:**

  ```html
  <my-producer>
    <ng-template [rozieSlot]="'cell-status'">...</ng-template>
  </my-producer>
  ```

  with `RozieSlot` imported from the new `@rozie/runtime-angular` package. The
  `templates` input survives unchanged as the documented programmatic escape hatch —
  nothing that used it needs to change.

  **`@rozie/runtime-angular` is a new published package.** Emitted Angular output
  imports it whenever a component declares **at least one slot of any kind** —
  record-path or plain static-named — since either shape can now receive a keyed
  fill; a component that declares no slots at all gets no new runtime dependency.
  It ships Ivy partial-compilation output (the standard library-authoring format,
  linked into your app by the Angular CLI's own build pipeline) and joins the
  `fixed` changesets group with the other five `@rozie/runtime-*` packages, so it
  versions in lockstep. Concretely, this release adds the dependency to every
  shipped `@rozie-ui` Angular component package that declares a slot.

  (As with prior releases, the six `@rozie/target-*` emitter packages are private
  workspace packages, never published on their own — `@rozie/core`'s emitters are
  what's inlined into every public entry point that compiles `.rozie` source: this
  CLI, the unplugin build-tool adapter, and the Babel plugin. Only the Angular target
  changes with this release; the other five targets are byte-identical.)
