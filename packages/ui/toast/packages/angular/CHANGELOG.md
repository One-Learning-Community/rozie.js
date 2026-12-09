# @rozie-ui/toast-angular

## 0.4.1

### Patch Changes

- 46a067f: Regenerated with the template whitespace fix. Line breaks between tags in the source no longer reach the rendered DOM on Lit, and Angular keeps slot fallback content and the spaces around it as Vue renders them, so text no longer gains or loses a space next to an element. In `@rozie-ui/select-angular`, the option labels no longer render with a space before and after the label. No API change.

## 0.4.0

### Minor Changes

- 7d377b0: Angular: engine work no longer drives zone.js change detection on every frame. The compiler now runs each `$onMount` hook (its setup and its paired cleanup registration) and each `$watch` callback inside `NgZone.runOutsideAngular`, so a DOM listener, timer or animation-frame chain that an engine wrapper starts from them adds no change-detection pass per frame. A `$data` write from that code still updates the template.

  Everything that crosses back to consumer code re-enters the zone with `NgZone.run`: a script `$emit` (and a `$emit` in a `<listeners>` handler), a script-side write to a two-way (`model: true`) prop (the `<name>Change` output and the `ControlValueAccessor` callback), and the creation and update of consumer content rendered through a portal slot. So a consumer `(output)` handler, a `[(x)]` or `[formControl]` binding and a `(click)` inside portal content keep updating plain (non-signal) fields.

  A component that uses none of these emits no `NgZone` import and no new field. `NgZone` comes from the component's own `@angular/core`; in a zoneless app it is `NoopNgZone`, so both calls are pass-throughs. `$onUnmount`, `$onUpdate`, `<listeners>` registration and `$expose` methods are unchanged. An async `$onMount` body is now emitted as an async IIFE (inlined `await`s were invalid TypeScript).

  Also in this regeneration, for the Angular leaves with an empty-object `<data>` default (combobox, data-table, maplibre, rete, sortable-list): the state signal is typed `signal<Record<string, any>>({})`, so the published `.d.ts` field type widens from `WritableSignal<{}>` to `WritableSignal<Record<string, any>>`. It is a widening and accepts everything it accepted before.

  Also in this regeneration, two Angular compiler bug fixes found while proving the zone work:
  - **Form-control value after a model write.** A write to the single `model: true` prop of a component that is also a `ControlValueAccessor` (`$model.value = ...`, `+=`, `++`, in script, `<listeners>` or a template handler) handed the form control a value rebuilt from the right-hand side AFTER the model had already been set. A right-hand side that read the model was applied twice (a write of `$props.value + 1` reported `value + 2`; a stepper such as `Counter` reported `value + 2 * step`) and a side-effecting right-hand side ran twice. The form control now receives the value the model holds after the write, and the right-hand side is evaluated once. A model write written inline in a template handler also no longer emits a comma expression that Angular's template parser rejects (it emits `;`-separated statements).
  - **Awaited arguments.** A script `$emit('x', await f())` or `$model.value = await f()` stopped compiling once the call was wrapped for the zone (`await` inside a non-async arrow). The awaited argument is now evaluated outside the wrapper.
  - **Template writes of a form-control component.** A model write nested in a larger template expression (`cond && ($model.value = 0)`, a ternary arm) emitted a comma expression that Angular's template parser rejects, and every template write or `r-model` binding called a `private` member from the template (TS2341 under `strictTemplates`). A template write is now one call to a `protected` helper, `__rozieCvaOnChange` is `protected` when the template uses it, and `r-model="$model.x"` on a form input no longer falls back to an unsupported `[(ngModel)]="x()"`. The compiled `.d.ts` of a component whose template uses these shows `protected` members.
  - **`$onMount` cleanup next to `$onUnmount`.** A `$onMount` whose callback returns a cleanup, in a component that also has a separate `$onUnmount`, lost the returned cleanup (the later `$onUnmount` was taken as its pair). Both now run on destroy. A concise cleanup body (`$onMount(() => () => teardown())`) and an early `return` followed by a returned cleanup over setup locals are registered too (they were dropped, or referenced out-of-scope variables). No published leaf's output changed for these.

  **Minor bump, with one behaviour edge for consumers.** A callback that a consumer passes through a function prop or an `options` object, and that the engine then calls from its own events or timers, now runs outside the Angular zone, because it runs wherever the engine runs. If such a callback changes a plain (non-signal) field and nothing else triggers change detection, the view will not update: use a signal, or run the update through `NgZone.run` or `ChangeDetectorRef.markForCheck()`. `$emit` outputs and model writes still re-enter the zone and are not affected. This matches the convention of other Angular engine wrappers (ngx-maplibre-gl, AG Grid Angular).

### Patch Changes

- @rozie/runtime-angular@0.11.2

## 0.3.3

### Patch Changes

- 652573b: Regenerated with the Angular compiler fix. The published `.d.ts` now keeps `undefined` and `null` in input, output and model types. The leaves compile without `strictNullChecks`, and TypeScript then printed each inferred field type with `null` and `undefined` erased: an optional input `input<T | undefined>()` was published as `InputSignal<T>`, a `default: null` prop as `InputSignal<T>`, and a two-way prop's bound input as `InputSignal<T>`.

  **Who is affected:** Angular consumers using `strictTemplates` (the Angular CLI default). Binding `undefined` to an optional input (`[pagination]="maybePage"`) or `null` to a `default: null` input was rejected, and an `xChange` handler for a `default: null` model prop was typed without `null`. Reading an input inside a component built from these types could also skip a needed null check.

  No runtime change. Each emitted input, output and model field now carries an explicit type annotation, which TypeScript copies into the `.d.ts` as written.

  Before: `rowCount: InputSignal<number>`, `__rozieModelIn_pagination: InputSignal<PaginationState>`.

  After: `rowCount: InputSignal<number | null>`, `__rozieModelIn_pagination: InputSignal<PaginationState | undefined>`.

- Updated dependencies [affd555]
  - @rozie/runtime-angular@0.11.0

## 0.3.2

### Patch Changes

- 3c4b293: README fixes: Angular examples use the component's `<rozie-toaster>` selector (the PascalCase tag they showed fails to compile with NG8001); the Svelte theming import is shown as a TypeScript snippet; the Angular undo action narrows its `unknown` `data`.

## 0.3.1

### Patch Changes

- @rozie/runtime-angular@0.10.0

## 0.3.0

### Minor Changes

- 3201801: The toaster now announces through two standing live regions that are mounted with it, instead of a `role="status"` on each toast as it is inserted (a live region that arrives together with its content is often not announced, VoiceOver especially). A polite `role="status"` region and an assertive `role="alert"` region exist before the first toast; each toast's `message` is written into one of them, and a `patch()` or `promise()` that changes the message rewrites that toast's line in place.

  `error` toasts are announced assertively (`role="alert"`) and every other type is polite. This changes `warning`, which was assertive before: it is now polite.

  Toast rows no longer carry `role` or `aria-live`, so a test or stylesheet that selects toasts by `[role="status"]` should select `.rozie-toast` instead. The exception is a toast shown without a `message` (for example `show({ data, type: 'error' })` drawn by a `#toast` slot): it has nothing to write into a region, so its own row keeps a live role (`role="alert"` for `error`, `role="status"` otherwise) and slot-only content is still announced. A `patch()` that adds or clears the message moves the toast between the two forms.

  The regions carry `message`, so pass one to `show()` even when a `#toast` slot renders its own content. New `disableAnnounce` prop for a slot that supplies its own `role` / `aria-live`: the toaster then renders no live regions, so nothing is announced twice or nested.

  On Solid, the `toastSlot` function no longer appears as a `toastslot` attribute on the root element (a compiler fix).

### Patch Changes

- @rozie/runtime-angular@0.9.1

## 0.2.3

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- 3fcfea0: Toaster: the `dismissed` event handler now has a real payload type instead of `(...args: any[]) => void`. It receives `ToastDismissedPayload` (`{ toast: ToastEntry; reason: ToastDismissReason }`), and the `#toast` slot's `toast` and `dismiss` parameters are typed too (`ToastEntry` and `(id: string) => void`). `ToastEntry`, `ToastType`, `ToastAction`, `ToastDismissReason` and `ToastDismissedPayload` are exported from the package entry. A handler written against a different payload shape may now be rejected by the type checker.
- Updated dependencies [c362398]
  - @rozie/runtime-angular@0.9.0

## 0.2.2

### Patch Changes

- @rozie/runtime-angular@0.8.0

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

- 4f2148d: Fixed: the `themes/*.css` design-token bridge files' example `import` line named the wrong package (`@rozie-ui/<family>-react`) on every non-React target — copied byte-for-byte from one canonical source. It now names `@rozie-ui/toast-angular`, this package's own.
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
  - @rozie/runtime-angular@0.7.5

## 0.1.7

### Patch Changes

- b084200: Declare `@rozie/runtime-*` as `workspace:^` instead of `workspace:*`.

  `workspace:*` publishes as an **exact** pin on the runtime version, so every toolchain bump forced a republish of every leaf that carried one — 76 of the 92 packages in the previous release wave had no source change at all. `workspace:^` publishes as `^<version>`, which a later patch-level runtime still satisfies, so an unchanged leaf stays valid instead of being dragged along.

  This is not a new policy: it is the caret policy already documented and applied by nine family codegen scripts ("bake the caret policy now so `workspace:*` is normalized to `workspace:^`"). It was simply never applied to the leaves whose codegen does not write `package.json`. The Svelte leaves were already fully aligned; the Vue leaves were aligned apart from three. This brings the React, Solid, Lit, and Angular leaves in line, so all six targets now state the dependency the same way.

  The `@rozie/*` toolchain packages keep `workspace:*` deliberately — they are a changesets `fixed` group and always version in lockstep, so an exact pin is correct there.

  This release still republishes these leaves, because their published `package.json` genuinely changes. The benefit is on every release after it.
  - @rozie/runtime-angular@0.7.4

## 0.1.6

### Patch Changes

- @rozie/runtime-angular@0.7.3

## 0.1.5

### Patch Changes

- @rozie/runtime-angular@0.7.2

## 0.1.4

### Patch Changes

- @rozie/runtime-angular@0.7.1

## 0.1.3

### Patch Changes

- 6943820: Lit and Angular dropped every leading comment on a top-level declaration promoted into
  the component class — 1370 apiece across the shipped corpus. Both emitters build each
  class member as a hand-built string (`generate(decl)` / `renderExpression` / a rebuilt
  arrow or `t.classMethod`), and none of those carries the STATEMENT's own comments, so an
  author's documentation simply vanished from the emitted component.

  Both now run a printed-comment ledger keyed on comment OBJECT IDENTITY. Identity rather
  than source offsets is load-bearing: a `.rzts` script partial is parsed as its own file,
  so its comment offsets collide with unrelated host comments. A per-branch rule cannot
  work here at all, because @babel/parser attaches a comment sitting BETWEEN two statements
  to BOTH neighbours at once — whichever side a local rule picks, the other side either
  double-prints it or drops it.

  Three properties this needed, each found by measuring the corpus rather than by reading
  code:

  **It looks back, not just down.** Each statement claims the PREVIOUS statement's
  still-unclaimed trailing comments as well as its own leading ones, rendering both above
  its member. Inline, one parse hands the same comment object to both sides, so it prints
  once. Across a `.rzts` splice boundary the successor comes from a different parse with
  nothing attached, and the previous statement's trailing side is the only place the
  comment exists. Without this the inline host printed a comment the partial-inlined host
  could not, and the partial-vs-inline byte-identity guards went red.

  **The ledger spans the import block.** A comment between the last import and the first
  promoted declaration is printed by the module-scope import generation — a separate
  printer with its own dedup set. Unseeded, 132 comments printed twice on Lit and 155 on
  Angular. Seeding from every comment merely ATTACHED to an import node over-corrected and
  lost 16, since a comment can hang off a node the block never prints; the seed is taken
  from what the block actually emitted.

  **It unclaims.** A statement can be consumed by another pass — a `$computed`, a lifecycle
  hook, a `$provide` directive — and produce no class member at all. When the flush finds
  no target it releases the claim so whichever printer does emit that statement still
  renders its comments. Claiming without emitting is how a ledger silently drops comments,
  which is strictly worse than double-printing, and this is why both targets report zero
  lost despite several statement kinds never reaching a ledger-owned array.

  Net effect: 5311 comments restored across 53 Lit leaves and 5266 across the Angular
  leaves, with ZERO comments dropped and ZERO non-comment bytes changed, plus 16
  pre-existing double-prints fixed on each target (a comment that had been emitted both at
  module scope and again inside the mount hook). Verified by parsing every file before and
  after, comparing the parser's own comment list as a multiset, and comparing
  `generate(ast, { comments: false })` on both sides — never by reading the diff.

  Emitted code is unchanged in every case; this is documentation fidelity only.

  Eighteen further Lit/Angular leaves drifted the same comment-only way but are
  deliberately absent from the front matter — dialog, lexical, listbox, maplibre,
  number-field, pagination, resizable, slider and switch (both targets) are all in
  `.changeset/config.json`'s `ignore` list, and listing an ignored package beside a
  non-ignored one makes `changeset status` fail outright.
  - @rozie/runtime-angular@0.7.0

## 0.1.2

### Patch Changes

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

- Updated dependencies [f3266db]
- Updated dependencies [78d5b5b]
- Updated dependencies [ae824bd]
  - @rozie/runtime-angular@0.6.0

## 0.1.1

### Patch Changes

- Stale-publish reconciliation. The published `0.1.0` tarball predates the `0.4.0`-cluster's stacked-offset regeneration and never carried it — `pnpm publish` silently skipped republishing at the time, so the registry has been serving a `Toaster` missing the `stacked` mode's per-toast depth offset since the feature's introduction. This release republishes the current generated output:
  - **Fix: `stacked` mode's collapsed depth offset now actually applies.** The template's per-toast style call was `toastStyle(t)` (single-arg) in the published tarball; the depth-driven `--rozie-toast-depth` custom property that the `stacked` CSS relies on to fan/collapse the grid overlay was never computed per-row, so a `stacked` toaster rendered every toast at depth 0 (all stacked flush, no depth cascade). It is now `toastStyle(t, ti)`, threading the row index through to `depth(ti)`.
  - `depth()` itself changed from an O(n) `findIndex` scan per toast (invoked once per rendered row, so O(n²) per render) to O(1) arithmetic off the `@for`-provided index (`let ti = $index`) — same observable depth values, no behavior change beyond the fix above.
  - The `swipeGesture` pointer-drag bookkeeping moves from a component signal (`swipeGesture = signal<any>(null)`) to a plain instance field, matching the hoisted-non-reactive-bookkeeping convention used elsewhere in the corpus (the value is never read from the template, only from the four `onToastPointer*` handlers) — an internal implementation detail with no observable behavior change.
  - No prop/event/emit surface change. The `stacked` prop and its opt-in behavior shipped as designed in the `0.1.0` minor; only the depth-offset computation was missing from what actually reached npm.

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
