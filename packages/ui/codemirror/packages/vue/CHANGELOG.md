# @rozie-ui/codemirror-vue

## 0.2.0

### Minor Changes

- 5d5d4ee: On Vue, portal slot content now reads the context provided above the component. Every slot the chart, editor, calendar and node-flow components hand to an engine to fill (the Chart.js `tooltip`, the CodeMirror `panel`, `topPanel`, `tooltip`, `gutter` and `decoration` slots, the ten FullCalendar content slots, the rete `node`, `body` and `toolbar` slots and the TipTap `nodeView`, `toolbar`, `bubbleMenu`, `floatingMenu` and `linkEditor` slots) used to be mounted with a bare `render(vnode, container)`, which has no parent component and an empty app context. An `inject()` inside the slot content found nothing: not an app-level `provide`, not a `provide()` in an ancestor of the component, not a Rozie `$provide`.

  The component now mounts each slot through a one-component bridge whose root vnode carries the component's own app context and `provides` chain, so the slot content inherits them the way any child component does. The mount is still imperative and synchronous: the content is in the DOM before the engine call returns.

  What changes for you:
  - Context reaches slot content from anywhere: an app-level `app.provide(...)`, a `provide()` in an ancestor of the component, a Rozie `$provide`, and what the component itself provides.
  - Reactive slots (TipTap `nodeView` and `linkEditor`, CodeMirror `gutter`, `decoration` and `tooltip`, rete `node`, `body` and `toolbar`) still update the rendered element in place, and a dispose still removes the content.
  - Nothing else about the slots changes: the slot props, their parameters, the moment the content is in the DOM and the dispose order are as before.

  **Who is affected:** Vue consumers of the five packages above who fill a portal slot and read a context inside it. The slot content is the one place where a context lookup used to find nothing, hence the minor bump.

## 0.1.8

### Patch Changes

- 3c4b293: README fixes: Angular examples use the component's `<rozie-code-mirror>` selector (the PascalCase tag they showed fails to compile with NG8001).

## 0.1.7

### Patch Changes

- cf49212: Regenerated with the compiler fixes found while building `@rozie-ui/select`. Depending on the target and the component:
  - Angular: a two-way (`model: true`) prop is now controlled while the consumer binds a value — a write by the component only emits `<name>Change`, so a consumer that refuses the change keeps the control on its value. The prop keeps its `ModelSignal` type. `$onUpdate` hooks now run (after every render); they never ran before. An output named like a native bubbling event (`change`, `submit`, `reset`, `select`) no longer also delivers the native event to a consumer's binding.
  - Vue: a two-way prop bound one-way (`:value` without `v-model`) is now controlled too: the component's write emits `update:value` and the control keeps the consumer's value.
  - React: an `$expose` verb now runs in `flushSync`, so calls made in one tick each see what the call before left; primitive script constants are plain `const`s; a body statement no longer reads a binding declared after it on the first render.
  - Svelte, Solid: a `$watch` now sees a `$data` write made in `$onMount`.
  - Lit: a `$watch` whose getter reads both props and `$data` re-runs when only the prop changes; duplicated comments in lifecycle bodies are gone.

## 0.1.6

### Patch Changes

- 4f2148d: **BEHAVIOUR CHANGE.** These components now emit `defineOptions({ inheritAttrs: false })` for
  their `inherit-attrs`/`inherit-listeners` opt-out, closing a Vue-target emitter bug fixed in
  `@rozie/core` in this same release (see that changeset for the full description): the opt-out
  was previously silently inert on Vue specifically, so undeclared attributes and listeners kept
  falling through onto the component's wrapper element regardless of the opt-out being declared.

  If your usage of one of these components relied on that fallthrough happening on Vue despite the
  opt-out (for example, `<DataTable class="x">` — a `@rozie-ui/data-table` example, not one of
  these four — putting `x` on `.rozie-data-table-wrap`), you will see a difference: the wrapper
  element no longer receives it, matching the behaviour every other target has always had.
  `@rozie-ui/chartjs-{react,solid,lit,svelte,angular}`, `@rozie-ui/codemirror-*` (non-Vue),
  `@rozie-ui/fullcalendar-*` (non-Vue), and `@rozie-ui/rete-*` (non-Vue) are unaffected — they
  never had the fallthrough bug.

  No other change; only the components regenerated for this fix ship in this release.

## 0.1.5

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

- 6274a5f: React's `useMemo` stabilization of an escaping top-level `const` was discovered by a
  ONE-LEVEL, NON-TRANSITIVE scan of `Listener.deps` / `LifecycleHook.setupDeps` — a
  `new X()` an effect reached only THROUGH a top-level helper (`buildState() ->
gutterCompartment.of(...)`) was invisible to that scan and never got `useMemo`, so React
  rebuilt it fresh every render. For an identity-keyed engine object (a CodeMirror6
  `Compartment`, a Map/WeakMap/Set used as cross-render scratch state) this silently no-ops
  any imperative API keyed on that instance's identity — CodeMirror's
  `scheduleReconfigure(compartment, ...)` against an `EditorState` that never saw the fresh
  Compartment being the corpus shape that surfaced this. All four turbo gates (build, test,
  dist-parity, typecheck) stayed green while the bug was live; only visual regression testing
  caught it.

  `computeEscapingNames` (`packages/targets/react/src/emit/computeEscapingNames.ts`) now runs
  a worklist-to-fixpoint over top-level helper bodies: a helper name reached by an
  effect/listener seed is walked (its body inspected for further references) but never itself
  promoted into the escaping set — only a non-function top-level `const` binder reached at any
  depth through that walk is added. This bound is deliberate: promoting a helper NAME into the
  escaping set would flip a hoisted `function` declaration back into a non-hoisted
  `useCallback` const, reopening the temporal-dead-zone class the emitter's plain-hoist branch
  exists to close, across 860+ shipped `function` declarations corpus-wide. The duplicated seed
  computation (previously maintained independently in two places in `emitScript.ts`) is now
  one shared computation, so the `useMemo`/`useCallback` wrap decision and the seam-3 staleness
  classification can never silently diverge.

  The CodeMirror unwind quick 260829-gbs had to revert (`5d48f9156`, because the two
  `code-mirror [react]` VR cells failed all retries under the pre-fix emitter) is re-landed:
  all six leaves regenerated from the fixed emitter, all ten CM6 `Compartment` instances now
  emit as `useMemo(() => new Compartment(), [])` on React, and the five non-React leaves are
  byte-identical to the original unwind (`61bf99340`) — the emitter fix itself is React-only.

  Four other shipped React leaves carried a const of this exact shape and changed wrap form as
  an expected consequence, each individually inspected (correct empty dep array on a
  non-reactive initializer, no reactive-read case regressed to `[]`, no `.current`-read freeze
  hazard, and zero helper `function` declarations flipped form anywhere in the corpus):
  `@rozie-ui/data-table-react` (`GRID_PAGE_STEP`, `DATA_WRITE_TOKEN_KEY`, `SELECT_COL_ID`,
  `EXPANDER_COL_ID`), `@rozie-ui/rete-react` (`RESIZE_MIN_FALLBACK`, `CONN_WARN_SETTLE_MS`,
  `HISTORY_CAP`, `ZOOM_STEP`), and `@rozie-ui/toast-react` (`EXIT_FAILSAFE_MS`). Every one is a
  bare literal initializer reading nothing, so `[]` is the correct and complete dep array.

  **Emitted-comment fidelity — two structural fixes.** The component-scope emission loop mixes
  statements emitted as hand-built STRINGS (four `tryWrap*` passes) with statements emitted
  through a per-statement `@babel/generator` call, each of the latter carrying its own
  printed-comment dedup set. Because Babel attaches a comment sitting BETWEEN two statements to
  BOTH neighbours at once, a shared comment printed TWICE (both neighbours rendered it) or ZERO
  times (neither did), depending purely on which pass claimed each side — and both failures
  were live in the shipped corpus simultaneously. No per-wrap rule can be right for both sides,
  so the decision moved to a block-wide printed-comment ledger keyed on comment object
  identity, which prints every comment exactly once in source order regardless of which pass
  claims either neighbour. This mirrors the single-dedup-set precedent `genBlockInner` and
  `genImportsBlock` already set for their own scopes.

  Separately, `hoistModuleLet` removed a hoisted `let`'s declaration from the component body
  and took the author's comment on that declaration with it. Those leading comments are now
  re-homed onto the nearest surviving neighbour before removal. This one was invisible from
  inside a single component: an inline host kept such a comment (its neighbour is one parse
  away and carries it as `trailingComments`) while the byte-identical `<script src>`
  partial-inlined host — whose spliced node comes from a DIFFERENT parse with no comments
  attached — lost it. `dist-parity`'s Phase 56-R8 / R11 partial-vs-inline byte-identity cells
  are what caught it.

  Net effect across the shipped React corpus: 2110 comment lines restored, 187 duplicate
  prints removed, and **zero** comments dropped and **zero** non-comment bytes changed —
  verified line-by-line against the pre-change corpus. Fifteen further React leaves are bumped
  here for that comment-fidelity restoration alone, with no code change:
  `@rozie-ui/captcha-react`, `chartjs-react`, `combobox-react`, `command-palette-react`,
  `cropper-react`, `date-picker-react`, `embla-react`, `flatpickr-react`, `otp-react`,
  `pdf-react`, `popover-react`, `sortable-list-react`, `tags-react`, `tiptap-react`, and
  `wavesurfer-react`.

  Nine more React leaves drifted the same comment-only way but are deliberately OMITTED from
  the front matter: `@rozie-ui/dialog-react`, `lexical-react`, `listbox-react`,
  `maplibre-react`, `number-field-react`, `pagination-react`, `resizable-react`,
  `slider-react` and `switch-react` are all in `.changeset/config.json`'s `ignore` list, and
  listing an ignored package alongside a non-ignored one makes `changeset status` fail
  outright — the exact breakage `8865e96df` repaired, not reintroduced here.

## 0.1.4

### Patch Changes

- Regenerated with the toolchain's Vue `$watch` flush:'post' fix: all `$watch`-driven prop/data reconcilers now run post-flush (after the DOM update, matching the React/Solid/Svelte/Angular/Lit leaves' timing) instead of Vue's default pre-flush. This closes the portal re-entrancy class (a portal fill mounting from inside an engine update can no longer synchronously flush a pending sibling watcher into the same engine mid-update) and the pre-flush `$refs`-read-too-early class (e.g. the embla runtime `thumbnails` toggle previously failed to build its thumb engine on Vue). No API surface change.

## 0.1.3

### Patch Changes

- Re-entrancy-safe compartment reconfigures: all eight prop-driven reconfigure
  paths (`language`/`theme`/`readOnly`/`placeholder`/`extensions`/`basicSetup`/
  `gutterLines`/`decorations`) now route through a microtask-deferred batcher
  that coalesces same-tick prop changes into one dispatch. Changing two
  reconfigurable props in the same tick (e.g. `gutterLines` + `decorations`
  together) could previously dispatch into an in-progress editor update on Vue
  ("Calls to EditorView.update are not allowed while an update is in progress")
  when a portal-slot fill mounted mid-update. The `value` write path is
  unchanged (synchronous, echo-guarded).

- Debut release of `@rozie-ui/codemirror` — Rozie's cross-framework port of
  [CodeMirror 6](https://codemirror.net/), the de-facto modular code editor for
  the web. One `.rozie` source compiles to six idiomatic packages
  (`@rozie-ui/codemirror-{react,vue,svelte,solid,lit,angular}`), each shipping
  the same 10-prop surface, a two-way `value` binding (`r-model:value` — the
  sole change channel, no events by design), a uniform 12-verb imperative
  handle (`getView`/`focus`/`getValue`/`replaceValue`/`dispatch`/`insertText`/
  `getSelection`/`setSelection`/`undo`/`redo`/`selectAll`/`scrollToPos`), and
  five extension-mounted portal slots (`panel`/`topPanel` mount-once, `tooltip`
  reactive, `gutter`/`decoration` reactive multi-instance). Every runtime-
  reconfigurable prop (`language`/`theme`/`readOnly`/`placeholder`/
  `extensions`/`basicSetup`/`gutterLines`/`decorations`) is wired to its own
  CodeMirror `Compartment`, so prop changes reconfigure the live editor without
  a remount — cursor, history, and scroll position are preserved.

  Each leaf declares 6 REQUIRED CodeMirror engine peers (`@codemirror/state`,
  `@codemirror/view`, `@codemirror/commands`, `@codemirror/theme-one-dark`, the
  `codemirror` meta-package, and `@codemirror/lang-javascript`) plus its
  framework peer, and 10 OPTIONAL `@codemirror/lang-*` preset peers
  (`peerDependenciesMeta` `optional: true`) — install only the language presets
  you use via the curated `/languages` subpath. `codemirror-vue` ships a
  JetBrains `web-types.json` and `codemirror-lit` ships a Custom Elements
  Manifest (`custom-elements.json`), both generated from the same lowered IR
  the READMEs use.

  This release also closes a deep audit (see
  `.planning/quick/260810-d7s-shore-up-rozie-ui-codemirror-for-first-n/AUDIT.md`)
  performed ahead of the debut: two documentation-drift fixes (the Solid
  `panel` slot's actual prop name is `panelSlot`, not `panel`; the
  handle-manifest header prose was missing 4 of 12 verb names), a real family
  unit-test suite (previously absent — `vitest run --passWithNoTests` silently
  passed with zero assertions), and expanded VR behavioral coverage for the
  `theme`/`readOnly`/`basicSetup` compartment reconfigures and the `gutter`/
  `decoration` reactive multi-instance slots. No public-surface change — this
  is a patch, not a feature release.
