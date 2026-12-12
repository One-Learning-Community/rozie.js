# @rozie-ui/codemirror-solid

## 0.2.1

### Patch Changes

- 640a0c2: Regenerated with the compiler fix for portal-slot teardown. When one portal fill throws while it is torn down, the other fills are still torn down and the error is reported with `console.error`. A fill whose teardown throws is torn down once, not twice. Public API is unchanged.
- 640a0c2: Regenerated with the compiler fix for `$onMount` cleanups. A value returned from an `$onMount` setup is now registered as a cleanup only when it is a function; before, any truthy value was registered and then called at unmount. Public API is unchanged.

## 0.2.0

### Minor Changes

- b59da2a: On Solid, portal slot content now reads the context provided above the component, whenever the engine mounts it. Every slot the chart, editor, calendar and node-flow components hand to an engine to fill (the Chart.js `tooltip`, the CodeMirror `panel`, `topPanel`, `tooltip`, `gutter` and `decoration` slots, the ten FullCalendar content slots, the rete `node`, `body` and `toolbar` slots and the TipTap `nodeView`, `toolbar`, `bubbleMenu`, `floatingMenu` and `linkEditor` slots) was rendered with a bare `render()`, which takes its context from whichever owner is current at the call. Mounted from the component's own `onMount` that happened to be the component's owner, but an engine event, a timer or a promise continuation (a MapLibre-style popup on update, a FullCalendar re-render on navigate, a Chart.js tooltip) runs with no owner, so a `useContext` inside the slot content returned its default.

  The component now captures its owner once at setup and runs every slot `render()` under it (`runWithOwner`), so the slot content inherits every context above the component whenever the engine calls it. The root is still disposed by the slot's own dispose and by the component's cleanup.

  What changes for you:
  - Context reaches slot content from anywhere: any Solid context above the component, and the contexts the component itself provides, also when the slot is filled from an engine event, a timer or after an `await`.
  - Reactive slots (TipTap `nodeView` and `linkEditor`, CodeMirror `gutter`, `decoration` and `tooltip`, rete `node`, `body` and `toolbar`) still update the rendered element in place, and a dispose still removes the content.
  - Nothing else about the slots changes: the slot props, their parameters, the moment the content is in the DOM and the dispose order are as before.

  **Who is affected:** Solid consumers of the five packages above who fill a portal slot and read a context inside it. The slot content is the one place where a context lookup used to find nothing, hence the minor bump.

### Patch Changes

- @rozie/runtime-solid@0.11.1

## 0.1.16

### Patch Changes

- Updated dependencies [affd555]
  - @rozie/runtime-solid@0.11.0

## 0.1.15

### Patch Changes

- 3c4b293: README fixes: Angular examples use the component's `<rozie-code-mirror>` selector (the PascalCase tag they showed fails to compile with NG8001).

## 0.1.14

### Patch Changes

- cf49212: Regenerated with the compiler fixes found while building `@rozie-ui/select`. Depending on the target and the component:
  - Angular: a two-way (`model: true`) prop is now controlled while the consumer binds a value — a write by the component only emits `<name>Change`, so a consumer that refuses the change keeps the control on its value. The prop keeps its `ModelSignal` type. `$onUpdate` hooks now run (after every render); they never ran before. An output named like a native bubbling event (`change`, `submit`, `reset`, `select`) no longer also delivers the native event to a consumer's binding.
  - Vue: a two-way prop bound one-way (`:value` without `v-model`) is now controlled too: the component's write emits `update:value` and the control keeps the consumer's value.
  - React: an `$expose` verb now runs in `flushSync`, so calls made in one tick each see what the call before left; primitive script constants are plain `const`s; a body statement no longer reads a binding declared after it on the first render.
  - Svelte, Solid: a `$watch` now sees a `$data` write made in `$onMount`.
  - Lit: a `$watch` whose getter reads both props and `$data` re-runs when only the prop changes; duplicated comments in lifecycle bodies are gone.
  - @rozie/runtime-solid@0.10.0

## 0.1.13

### Patch Changes

- 67902f8: React and Solid: slot props passed to the component are no longer part of the attribute pass-through spread onto its root element. On Solid a slot render function passed as `<name>Slot` (or a `slots` record) was written to the DOM as an attribute holding the function source; on React the slot members (`render<Name>`, `children`, `slots`) were left in the rest bucket. Regenerated with the compiler fix; no API change.
  - @rozie/runtime-solid@0.9.1

## 0.1.12

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- Updated dependencies [c362398]
  - @rozie/runtime-solid@0.9.0

## 0.1.11

### Patch Changes

- @rozie/runtime-solid@0.8.0

## 0.1.10

### Patch Changes

- 4f2148d: **Fixed: published Solid leaves now ship compiled JavaScript for `import`/`require`, with JSX
  kept only under the `solid` export condition.**

  Every `@rozie-ui/*-solid` leaf with markup previously shipped Solid JSX inside
  `dist/index.{mjs,cjs}` under a plain `import`/`require` (`chartjs-solid` renders no markup of its
  own, but ships the same corrected export shape for consistency with its siblings). That is not
  valid JavaScript on its own — a default `vite-plugin-solid` setup
  fails with "JSX syntax is disabled" (the plugin only transforms `.[mc]?[jt]sx` files), and any
  bundler without a Solid plugin fails outright. The only way to consume these packages was to
  manually point `vite-plugin-solid` at the package's `.mjs` files inside `node_modules` — a
  workaround, not a supported shape.

  New export shape (the standard one for a published Solid library):
  - `import` / `require` → `dist/<entry>.{mjs,cjs}`, compiled to plain DOM output by
    `babel-preset-solid`. Any bundler consumes this with no Solid plugin at all.
  - `solid` (export condition) → `dist/source/<entry>.jsx`, JSX kept intact. `vite-plugin-solid`
    and SolidStart resolve this condition first and compile it themselves for their own mode (DOM /
    SSR / hydration).

  **If you were using the `extensions: ['.mjs']` / `node_modules` `include` workaround with
  `vite-plugin-solid` to consume one of these packages, remove it — it is no longer needed** and a
  default `vite-plugin-solid` setup now resolves the `solid` condition correctly on its own. No
  public API change on any of these leaves.

- Updated dependencies [4f2148d]
  - @rozie/runtime-solid@0.7.5

## 0.1.9

### Patch Changes

- b084200: Declare `@rozie/runtime-*` as `workspace:^` instead of `workspace:*`.

  `workspace:*` publishes as an **exact** pin on the runtime version, so every toolchain bump forced a republish of every leaf that carried one — 76 of the 92 packages in the previous release wave had no source change at all. `workspace:^` publishes as `^<version>`, which a later patch-level runtime still satisfies, so an unchanged leaf stays valid instead of being dragged along.

  This is not a new policy: it is the caret policy already documented and applied by nine family codegen scripts ("bake the caret policy now so `workspace:*` is normalized to `workspace:^`"). It was simply never applied to the leaves whose codegen does not write `package.json`. The Svelte leaves were already fully aligned; the Vue leaves were aligned apart from three. This brings the React, Solid, Lit, and Angular leaves in line, so all six targets now state the dependency the same way.

  The `@rozie/*` toolchain packages keep `workspace:*` deliberately — they are a changesets `fixed` group and always version in lockstep, so an exact pin is correct there.

  This release still republishes these leaves, because their published `package.json` genuinely changes. The benefit is on every release after it.
  - @rozie/runtime-solid@0.7.4

## 0.1.8

### Patch Changes

- @rozie/runtime-solid@0.7.3

## 0.1.7

### Patch Changes

- @rozie/runtime-solid@0.7.2

## 0.1.6

### Patch Changes

- @rozie/runtime-solid@0.7.1

## 0.1.5

### Patch Changes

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
  - @rozie/runtime-solid@0.7.0

## 0.1.4

### Patch Changes

- @rozie/runtime-solid@0.6.0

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

## 0.1.2

### Patch Changes

- @rozie/runtime-solid@0.2.1

## 0.1.1

### Patch Changes

- @rozie/runtime-solid@0.2.0
