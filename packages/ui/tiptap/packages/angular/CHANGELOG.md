# @rozie-ui/tiptap-angular

## 0.6.3

### Patch Changes

- 640a0c2: Regenerated with the compiler fix for portal-slot teardown. When one portal fill throws while it is torn down, the other fills are still torn down and the error is reported with `console.error`. A fill whose teardown throws is torn down once, not twice. Public API is unchanged.

## 0.6.2

### Patch Changes

- a60bdf1: Regenerated: a portal slot's view now carries its scope as the template context's `$implicit` as well as under its named keys, so a consumer `<ng-template let-scope>` (a whole-scope fill) receives the scope object. Destructured `let-x="x"` fills behave as before.

## 0.6.1

### Patch Changes

- 79a1c7a: Regenerated with the template whitespace fix. Line breaks between tags in the source no longer reach the rendered DOM on Lit, and Angular keeps slot fallback content and the spaces around it as Vue renders them, so text no longer gains or loses a space next to an element. In `@rozie-ui/select-angular`, the option labels no longer render with a space before and after the label. No API change.

## 0.6.0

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

## 0.5.6

### Patch Changes

- 652573b: Regenerated with the Angular compiler fix. The published `.d.ts` now keeps `undefined` and `null` in input, output and model types. The leaves compile without `strictNullChecks`, and TypeScript then printed each inferred field type with `null` and `undefined` erased: an optional input `input<T | undefined>()` was published as `InputSignal<T>`, a `default: null` prop as `InputSignal<T>`, and a two-way prop's bound input as `InputSignal<T>`.

  **Who is affected:** Angular consumers using `strictTemplates` (the Angular CLI default). Binding `undefined` to an optional input (`[pagination]="maybePage"`) or `null` to a `default: null` input was rejected, and an `xChange` handler for a `default: null` model prop was typed without `null`. Reading an input inside a component built from these types could also skip a needed null check.

  No runtime change. Each emitted input, output and model field now carries an explicit type annotation, which TypeScript copies into the `.d.ts` as written.

  Before: `rowCount: InputSignal<number>`, `__rozieModelIn_pagination: InputSignal<PaginationState>`.

  After: `rowCount: InputSignal<number | null>`, `__rozieModelIn_pagination: InputSignal<PaginationState | undefined>`.

- Updated dependencies [affd555]
  - @rozie/runtime-angular@0.11.0

## 0.5.5

### Patch Changes

- 3c4b293: README fixes: Angular examples use the component's `<rozie-tip-tap>` selector (the PascalCase tag they showed fails to compile with NG8001).

## 0.5.4

### Patch Changes

- cf49212: Regenerated with the compiler fixes found while building `@rozie-ui/select`. Depending on the target and the component:
  - Angular: a two-way (`model: true`) prop is now controlled while the consumer binds a value — a write by the component only emits `<name>Change`, so a consumer that refuses the change keeps the control on its value. The prop keeps its `ModelSignal` type. `$onUpdate` hooks now run (after every render); they never ran before. An output named like a native bubbling event (`change`, `submit`, `reset`, `select`) no longer also delivers the native event to a consumer's binding.
  - Vue: a two-way prop bound one-way (`:value` without `v-model`) is now controlled too: the component's write emits `update:value` and the control keeps the consumer's value.
  - React: an `$expose` verb now runs in `flushSync`, so calls made in one tick each see what the call before left; primitive script constants are plain `const`s; a body statement no longer reads a binding declared after it on the first render.
  - Svelte, Solid: a `$watch` now sees a `$data` write made in `$onMount`.
  - Lit: a `$watch` whose getter reads both props and `$data` re-runs when only the prop changes; duplicated comments in lifecycle bodies are gone.
  - @rozie/runtime-angular@0.10.0

## 0.5.3

### Patch Changes

- e71df98: Pasting or dropping several image files into an editor with `uploadImage` now uploads and inserts every one of them; only the first used to be handled. `uploadImage` is called once per image file, all at once. It may resolve to a URL string, as before, or to `{ src, alt }` to set the image's alt text. Each image is inserted as soon as its own upload finishes, in file order, and all of them go into the place they were pasted or dropped, the same list item or blockquote included, even if the document changed while the uploads ran. A slow upload does not hold back the others, and one that fails is skipped. The image used to stay selected, so the next key you typed replaced it; now the caret is moved after the last inserted image, but only if you have not moved it or typed in the meantime, and inserting an image never focuses the editor. Dropping image files no longer lets the browser open the file when the image extension could not be loaded. On Lit the paste and drop handlers were handed to ProseMirror without their component instance, so upload could not work there; they now run.
  - @rozie/runtime-angular@0.9.1

## 0.5.2

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- 9df9cd4: Escape pressed in the editor now reaches a surrounding native `<dialog>` (rozie Dialog included), which closes as it does from any other field. ProseMirror prevents the default of every Escape keydown, handled or not, and that kept the dialog from getting `cancel` while focus was in the editor. An Escape that nothing in the editor handled now keeps its default. An Escape that an extension shortcut or your own `editorProps.handleKeyDown` handles is still prevented — return `true` for Escape from `handleKeyDown` to keep the old behaviour.
- bf8c41e: TipTap: every event handler now has a real payload type instead of `(...args: any[]) => void`. `update` receives the HTML `string`, `ready` receives the live `Editor` (from `@tiptap/core`), `error` receives `TipTapErrorPayload` (`{ extension: 'floatingMenu' | 'image' | 'count'; error: unknown }`), and `selectionUpdate`, `focus` and `blur` take no argument. `TipTapErrorPayload` is exported from the package entry. A handler written against a different payload shape may now be rejected by the type checker.
- Updated dependencies [c362398]
  - @rozie/runtime-angular@0.9.0

## 0.5.1

### Patch Changes

- @rozie/runtime-angular@0.8.0

## 0.5.0

### Minor Changes

- TipTap now ships an OS-driven dark-mode default for its editor chrome, matching the mechanism already shipped for `@rozie-ui/rete`.

  Previously, `@rozie-ui/tiptap`'s default toolbar/editor colors were light-only — a consumer on a `prefers-color-scheme: dark` system with no import at all got a bright white editor surface on a dark page. `TipTap.rozie` now carries a zero-import `@media (prefers-color-scheme: dark)` default on 15 color-bearing tokens (background, toolbar background, button colors and states, borders, toolbar separator, character-count colors, placeholder), declared on private `--rtt-*` names so a public `--rozie-tiptap-*` override anywhere still wins. An app that explicitly opts into light via `.light` / `[data-theme="light"]` keeps the light look under OS dark. The link-editor floating surface is intentionally excluded — its dark styling is by original design, not new.

  No public API changes: all new values are private `--rtt-*` wiring — no `--rozie-tiptap-*` token was added, renamed, or removed, so an existing consumer override of any `--rozie-tiptap-*` token keeps winning in both light and dark, exactly as before.

## 0.4.0

### Minor Changes

- 4f2148d: Two findings from dogfooding, both consumer-visible on install and on construction timing.

  **BREAKING — `@tiptap/extension-bubble-menu` is now a required peer dependency, not
  optional.** The built-in link editor is a `BubbleMenu` on every editor, unconditionally, so
  declaring it optional was never accurate — a consumer who never installed it simply never
  noticed until they hit the link-editor path. If you don't already have it installed:

  ```
  npm install @tiptap/extension-bubble-menu
  ```

  **`character-count`, `image`, and `floating-menu` extension peers are now lazy-loaded, only
  when their feature is actually used**, instead of being statically imported by every leaf
  regardless of whether the consumer installed them. `@tiptap/extension-character-count` loads
  only when `maxLength` (or the `#count` slot) is used; `@tiptap/extension-image` only when
  `uploadImage` is used; `@tiptap/extension-floating-menu` only when the `floatingMenu` slot is
  used. Declaring these peers `peerDependenciesMeta.optional: true` is now actually true — you may
  drop whichever of the three you don't use.

  **New event: `ready`.** Fired once per mount, on both the synchronous and the (new) lazy
  construction path, with the live `Editor` instance as its payload. **If your component uses
  `maxLength`, `uploadImage`, or a `floatingMenu` slot, construction is now asynchronous** — use
  `ready` (`onReady` / `@ready`) to know when calling a handle verb like `focusEditor()` will
  actually work, rather than an arbitrary delay. With none of the three lazy features in use, the
  editor is still constructed synchronously at mount, exactly as before. `ready`'s payload is typed
  `unknown`, matching every other emitted event today.

  **`tiptap-vue` — Vue's `inherit-attrs`/`inherit-listeners` opt-out now applies** (see the
  `@rozie/core` changeset in this same release for the underlying emitter fix): undeclared
  attributes and listeners no longer fall through onto `tiptap-vue`'s wrapper element, matching the
  other five targets. This is a **behaviour change** if you were relying on that fallthrough on Vue
  specifically.

  **Solid packaging.** `@rozie-ui/tiptap-solid` ships the same compiled-JS-by-default,
  JSX-under-the-`solid`-condition packaging shape as every other published Solid leaf this release
  — see the dedicated Solid packaging changeset for the full description. No API change.

  Docs updated: the install line now lists all four required peers plus the three optional ones
  (it previously omitted `@tiptap/extensions` and `bubble-menu` and claimed both menu peers were
  optional).

### Patch Changes

- 4f2148d: **Fixed: a stale pre-unmount async construction could double-construct the Editor
  under React StrictMode** (`maxLength`/`uploadImage`/`floatingMenu` lazy-extension path
  only). React's dev-mode StrictMode double-invoke (mount → cleanup → mount, against the
  SAME component instance) could let a stale first invocation's async extension-load
  `.then()` construct a SECOND Editor onto the same DOM node and fire `ready` twice,
  because the internal `disposed` guard was reset by the second invocation before the
  first's `.then()` ever settled. Fixed with a per-mount-invocation guard; no API change.

  **Fixed: `setContent()`/`clearContent()` no longer drop a write made during the async
  construction gap** (`maxLength`/`uploadImage`/`floatingMenu` lazy-extension path only).
  Calling either before `ready` now updates the bound `html` model immediately, and the
  editor constructs with that value once it exists, instead of the write silently vanishing.

  **New event: `error`.** Fired when an optional extension (`floatingMenu`/`image`/`count`)
  fails to load via its dynamic `import()` — payload is `{ extension, error }`. Previously
  an unhandled rejection on the internal `Promise.all` left the editor permanently
  uncreated, silently, on ANY chunk-load failure (a real-world CDN/network blip). The
  editor now still constructs WITHOUT the failed extension (degrade) instead of never
  constructing at all; the failure is also reported via `console.error`.

  **Docs: the `ready` event's README table row is no longer empty.** Its description was
  missing from the generator's event-description map since `ready` shipped last release;
  now documented, alongside the new `error` event above.
  - @rozie/runtime-angular@0.7.5

## 0.3.6

### Patch Changes

- b084200: Declare `@rozie/runtime-*` as `workspace:^` instead of `workspace:*`.

  `workspace:*` publishes as an **exact** pin on the runtime version, so every toolchain bump forced a republish of every leaf that carried one — 76 of the 92 packages in the previous release wave had no source change at all. `workspace:^` publishes as `^<version>`, which a later patch-level runtime still satisfies, so an unchanged leaf stays valid instead of being dragged along.

  This is not a new policy: it is the caret policy already documented and applied by nine family codegen scripts ("bake the caret policy now so `workspace:*` is normalized to `workspace:^`"). It was simply never applied to the leaves whose codegen does not write `package.json`. The Svelte leaves were already fully aligned; the Vue leaves were aligned apart from three. This brings the React, Solid, Lit, and Angular leaves in line, so all six targets now state the dependency the same way.

  The `@rozie/*` toolchain packages keep `workspace:*` deliberately — they are a changesets `fixed` group and always version in lockstep, so an exact pin is correct there.

  This release still republishes these leaves, because their published `package.json` genuinely changes. The benefit is on every release after it.
  - @rozie/runtime-angular@0.7.4

## 0.3.5

### Patch Changes

- @rozie/runtime-angular@0.7.3

## 0.3.4

### Patch Changes

- @rozie/runtime-angular@0.7.2

## 0.3.3

### Patch Changes

- @rozie/runtime-angular@0.7.1

## 0.3.2

### Patch Changes

- ba42bc2: On React, Angular, and Lit, the synthesized `$portals` closure now lives at COMPONENT scope
  (React: the hook section; Angular/Lit: a private class field) instead of being declared
  inside the mount-phase lifecycle hook body. Vue, Svelte, and Solid already did the right
  thing and are unaffected in shape (Vue/Svelte additionally now declare the closure BEFORE
  the user script, matching Solid, closing a secondary TDZ hazard for a top-level invocation).

  This closes a silent parity bug: a `<script>` top-level helper reading `$portals.<name>`
  previously compiled on three targets and failed on the other three — `TS2304 Cannot find
name 'portals'` on the bundled-leaf strict typecheck, `ReferenceError: portals is not
defined` at runtime, with zero diagnostics. Three failure shapes are fixed:
  1. A top-level helper reading `$portals.<name>`, called from `$onMount`.
  2. A top-level helper reading `$portals.<name>`, with NO `$onMount` at all — previously
     the whole closure was emitted NOWHERE on React (it was attached unconditionally to the
     first mount-phase hook; no hook meant it was silently dropped).
  3. A `$portals.<name>` read from a `$watch` body — broken on all three targets, and the
     shape driving most of the corpus workarounds this closes the door on.

  React additionally synthesizes a dispose-only effect (`[]` deps) for a component that has
  portals but no mount-phase lifecycle hook at all, so portal roots still bulk-dispose on
  unmount in that shape. Angular and Lit now lower `$portals.<name>` to a `this.`-qualified
  member read (the closure is a class field, not a same-method-only `const`); the
  reactive-handle `interface ReactivePortalHandle` moved to module scope on both (a TS
  `interface` cannot live inside a class body).

  A new diagnostic, ROZ149, now flags a `$portals.<name>` reference genuinely evaluated
  during setup/render — `<script>` Program top level, a `$computed` body, a `$watch` GETTER,
  or a template binding/directive/`r-for`-iterable/interpolation — since the portal anchor
  does not exist yet at those positions on any target, even after this fix. It does NOT fire
  on an ordinary function/arrow body (the shape this fix makes correct), `$onMount` /
  `$onUnmount` / `$onUpdate` bodies, a `$watch` CALLBACK, or event handlers.

  `.rozie` authors do not need to change anything for code that already calls `$portals` from
  inside `$onMount` — a hook-scope const / class field is visible from the method that used to
  declare it, so nothing that compiled before stops compiling. Emitted output is NOT
  byte-identical for any component with a portal slot — the closure text moves and, on
  Angular/Lit, gains a `this.` qualifier — so `@rozie-ui/chartjs`, `@rozie-ui/codemirror`,
  `@rozie-ui/fullcalendar`, `@rozie-ui/maplibre`, and `@rozie-ui/rete` (the shipped leaf
  packages whose `.rozie` sources declare a portal slot) take a patch bump alongside
  `@rozie/core`.

  The workaround bridges those five packages carry to route `$portals` calls into mount scope
  (null-let bridges, a "must not be called before mount" invariant, a relocated code block)
  are now unnecessary and can be unwound at leisure as an independent, opt-in follow-up — not
  part of this change.

  **Changeset scope note.** The six `@rozie-ui/<family>` umbrella packages are `private: true` and the repo sets `privatePackages.version: false`, so listing them alone versions nothing. The published, consumer-installed artifacts are the per-framework pre-compiled leaves (`@rozie-ui/<family>-<target>`), and they carry no dependency on `@rozie/core` — a core bump does not cascade to them. Since this change rewrites their emitted source, they are bumped explicitly. `@rozie-ui/maplibre-*` is omitted deliberately: those leaves are in the changeset config's `ignore` list. `-solid` leaves are omitted because Solid already emitted the closure at component scope and its output is unchanged.

  **Why no `@rozie-ui/<family>` umbrella entries.** Those six packages are `private: true`, so changesets treats them as ignored; a changeset that mixes ignored and non-ignored packages is rejected outright (`Mixed changesets that contain both ignored and not ignored packages are not allowed`), failing `changeset status` and any release run. Only the published, consumer-installed per-framework leaves are listed.

- eb280c9: No API change. Internal helpers that read `$portals.<name>` now live at component scope
  instead of inside the mount-phase lifecycle hook, now that quick 260829-cd4 hoists the
  emitter-synthesized `$portals` closure to component scope on all six targets.

  This unwinds the `$portals` mount-scope workarounds in three shipped `@rozie-ui`
  components (of the five originally targeted — see the CodeMirror note below) carried
  before that emitter fix landed:
  - **`@rozie-ui/tiptap`** — `makeNodeView`/`makeNodeViewExtensions` read `$portals.nodeView`
    directly instead of taking it as an injected parameter.
  - **`@rozie-ui/rete`** (`NodeType`) — the `#body` portal-mount closure is a top-level
    function instead of a null-let bridge assigned inside `$onMount`.
  - **`@rozie-ui/chartjs`** (and its 8 per-type variants, generated from the same source) —
    `buildConfig` and its click/hover/tooltip helpers are top-level; `$onMount` now only
    captures the canvas ref, constructs the `Chart` instance, and tears it down.

  `@rozie-ui/maplibre`'s per-framework leaves are changesets-ignored (deliberately
  unpublished) even though the marker/popup/interactive-layer reconcile unwind landed and
  is included in the source diff — no leaf version bump applies.

  `@rozie-ui/rete`'s sibling `FlowCanvas` component was investigated and found
  correct-by-design (its reconcilers are rooted in a `$refs` read that must stay
  `$onMount`-scoped under ROZ123) — only its stale comment was corrected, no behavior change.

  **`@rozie-ui/codemirror` REVERTED, not shipped.** The relocation was implemented, gated
  green (build/test/typecheck), and committed, but the full Docker VR union caught a
  React-only regression it introduced: the CM6 `Compartment` instances (`themeCompartment`
  et al.) lost their `useMemo(() => new Compartment(), [])` wrapping and became a
  per-render `new Compartment()` once `buildState` (which reads them) moved out of
  `$onMount` to a top-level `useCallback` — an emitter memoization-heuristic gap, not a
  `.rozie`-source-fixable issue (SCOPE FENCE: no emitter code changed in this quick). Two
  React `code-mirror.spec.ts` tests failed (theme-toggle class never changing; an
  extensions-toggle readOnly reconfigure never taking effect) while all five other targets
  stayed green. The commit was reverted; CodeMirror.rozie and its six leaves are unchanged
  from `main` before this quick. Recorded as a follow-up for the emitter team, not
  worked around here.

  Several stale comments across the touched files claimed `$emit` and/or `$slots` also
  forced mount scope. Neither ever did, on any target — those comments are corrected too.

  No emitter code changed in this patch. `@rozie/core` is not bumped.

  **Why no `@rozie-ui/<family>` umbrella entries.** Those six packages are `private: true`, so changesets treats them as ignored; a changeset that mixes ignored and non-ignored packages is rejected outright (`Mixed changesets that contain both ignored and not ignored packages are not allowed`), failing `changeset status` and any release run. Only the published, consumer-installed per-framework leaves are listed.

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

## 0.3.1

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

- Updated dependencies [f3266db]
- Updated dependencies [78d5b5b]
- Updated dependencies [ae824bd]
  - @rozie/runtime-angular@0.6.0

## 0.3.0

### Minor Changes

- TipTap 0.3.0 — new imperative link-editor verbs plus four bubble-menu link-editor bug fixes, no breaking changes:
  - **New `setLink(attrs)` / `unsetLink()` imperative-handle verbs.** Thin delegates over the exact same `applyLink` / `removeLink` the `#linkEditor` slot scope already hands a consumer fragment, so the imperative handle and the slot-scope verb can never disagree. The handle is now 25 verbs.
  - **Fix: mount-time prefill.** The built-in link form now seeds its input from the live editor's link attributes at mount, so a document whose caret starts inside a link shows a prefilled URL instead of an empty field.
  - **Fix: open/close silently no-op'd on all six targets whenever the editor already had focus** — the common case, since the create/close controls are `@mousedown.prevent`-guarded precisely so pressing them does not collapse the selection. TipTap's `focus` command dispatches nothing when the view is already focused, and `@tiptap/extension-bubble-menu`'s `update()` short-circuits when neither the doc nor the selection changed, so `shouldShow` never re-ran either. Now routed through the extension's own documented escape hatch, `view.dispatch(state.tr.setMeta(pluginKey, 'show' | 'hide'))`.
  - **Fix: stale read on the reactive-refresh path.** The link scope was read in the same synchronous tick it was written — React's setState-is-async trap. The scope builder now takes `href` / `attrs` as parameters populated from the caller's freshly-computed locals. Consumer-visible effect: the `#linkEditor` slot scope's `href` / `attrs` now reflect the current link on every caret move rather than the previous one.
  - Internal, stated because it is why the React leaf's emitted body moved: the component's `link` data key was renamed to `linkState` because it collided with React's auto-generated `setLink` state setter once `setLink` became a public verb. No public surface change.
  - **Solid specifically:** before `@rozie/core@0.5.1`, the `#linkEditor` override slot's `setLink` / `unsetLink` / `close` threw a `ReferenceError` on Solid. The regenerated leaf here carries the emitter fix; Solid and Svelte 5 are now durably covered for this path for the first time.

  No breaking changes.

## 0.2.0

### Minor Changes

- b9b4351: TipTap 0.2.0 — three additive feature waves, no breaking changes:
  - **Bubble-menu link editor (#2).** A batteries-included link editor on its own selection-anchored bubble-menu surface: a toolbar **Link** button + auto-surface when the cursor is on a link, a built-in URL form (Apply / Remove / Cancel; Enter applies, Escape cancels), and a reactive `#linkEditor` override slot (`{ editor, href, attrs, setLink, unsetLink, close }`) for bring-your-own link UI. Adds the `bubbleMenuShouldShow` prop to make the general `bubbleMenu` slot's trigger consumer-controllable, the `openLinkEditor()` imperative verb, and `--rozie-tiptap-link-*` theming tokens. Custom link attributes (e.g. `data-course-link`) persist via a consumer `Link.extend({ addAttributes })` through `:extensions`.
  - **Character/word count (#1).** Optional `maxLength` renders a live `characters / maxLength` counter (overridable via the `#count` slot) with an `over` state; `enforceMaxLength` opts into a hard cap. New `getCharacterCount()` / `getWordCount()` handle verbs. Zero overhead when unused.
  - **Themeable styles (#3).** Every visual value is now a `var(--rozie-tiptap-*, <default>)` CSS custom property, so the editor chrome is themeable on install without forking — headless-UI convention, byte-identical default render.

## 0.1.1

### Patch Changes

- TipTap: configurable StarterKit, custom node registration, a richer default toolbar, and image upload.
  - **Configurable StarterKit** — new `starterKit` prop is passed straight to `StarterKit.configure(...)`, so you can disable or tune any bundled extension: `:starter-kit="{ heading: false }"`, `{ heading: { levels: [1, 2] } }`, `{ link: false }`, and so on. Supplying your own extension via `extensions` whose name matches a StarterKit-bundled node or mark (e.g. a custom `Link`) now automatically disables the built-in one — no more `Duplicate extension names found` warning, and your extension wins. (The `extensions` "consumer wins" behavior is now actually delivered; previously it was documented but did not work.)
  - **Custom node views** — new `nodeSpecs` prop lets you register your own ProseMirror nodes (`{ name, tag, group, inline, atom, content, attrs }`), rendered through the `nodeView` slot by dispatching on `node.type.name`. Note: the previously built-in `rozieMention` / `rozieCallout` demo nodes have been removed from the component — a stock `<TipTap>` no longer registers them. If you relied on them, declare them via `nodeSpecs` (see the example recipes).
  - **Richer default toolbar** — added Underline, Ordered List, Undo, and Redo buttons (all StarterKit-native; no new engine dependencies).
  - **Image upload** — new `uploadImage` prop, `(file: File) => Promise<string>`. When provided, pasted or dropped images are uploaded through your callback and inserted at the caret; when omitted, there is zero overhead. Requires `@tiptap/extension-image` (now declared as an optional peer dependency and externalized from the bundle).
