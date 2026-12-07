# @rozie-ui/chartjs-vue

## 0.2.0

### Minor Changes

- 5d5d4ee: On Vue, portal slot content now reads the context provided above the component. Every slot the chart, editor, calendar and node-flow components hand to an engine to fill (the Chart.js `tooltip`, the CodeMirror `panel`, `topPanel`, `tooltip`, `gutter` and `decoration` slots, the ten FullCalendar content slots, the rete `node`, `body` and `toolbar` slots and the TipTap `nodeView`, `toolbar`, `bubbleMenu`, `floatingMenu` and `linkEditor` slots) used to be mounted with a bare `render(vnode, container)`, which has no parent component and an empty app context. An `inject()` inside the slot content found nothing: not an app-level `provide`, not a `provide()` in an ancestor of the component, not a Rozie `$provide`.

  The component now mounts each slot through a one-component bridge whose root vnode carries the component's own app context and `provides` chain, so the slot content inherits them the way any child component does. The mount is still imperative and synchronous: the content is in the DOM before the engine call returns.

  What changes for you:
  - Context reaches slot content from anywhere: an app-level `app.provide(...)`, a `provide()` in an ancestor of the component, a Rozie `$provide`, and what the component itself provides.
  - Reactive slots (TipTap `nodeView` and `linkEditor`, CodeMirror `gutter`, `decoration` and `tooltip`, rete `node`, `body` and `toolbar`) still update the rendered element in place, and a dispose still removes the content.
  - Nothing else about the slots changes: the slot props, their parameters, the moment the content is in the DOM and the dispose order are as before.

  **Who is affected:** Vue consumers of the five packages above who fill a portal slot and read a context inside it. The slot content is the one place where a context lookup used to find nothing, hence the minor bump.

## 0.1.7

### Patch Changes

- 3c4b293: README fixes: Angular examples use the component's `<rozie-chart>` selector (the PascalCase tag they showed fails to compile with NG8001).

## 0.1.6

### Patch Changes

- 05cb9db: Regenerated with the Vue string-ARIA fix: a nullable value bound to a string ARIA attribute (for example `aria-label`) on an HTML element is emitted with an `undefined` fallback, so a strict TypeScript consumer compiling the component's `.vue` source typechecks. Rendered markup is unchanged.

## 0.1.5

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

## 0.1.4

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

## 0.1.3

### Patch Changes

- Debut release of `@rozie-ui/chartjs` — Rozie's cross-framework port of [Chart.js](https://www.chartjs.org/), the most-used canvas charting library on the web. One `.rozie` source ships idiomatic React, Vue, Svelte, Angular, Solid, and Lit components with no per-framework wrapper boilerplate.

  Each of the six packages exports **nine components**: the generic `Chart` — whose `type` prop switches the chart kind across the whole Chart.js controller set (`line`/`bar`/`pie`/`doughnut`/`radar`/`polarArea`/`scatter`/`bubble`) — plus eight **per-type components** (`Line`, `Bar`, `Pie`, `Doughnut`, `PolarArea`, `Radar`, `Scatter`, `Bubble`), each pinning its own `type` and registering only its own Chart.js controller/element/scale set so importing one is tree-shakable by construction. The compiled React/Solid/Lit packages additionally expose a per-variant deep-import subpath (`@rozie-ui/chartjs-react/line`, etc.) for guaranteed chunk isolation; the source-shipped Vue/Svelte/Angular packages tree-shake per-type imports natively.

  Surface: 11 props (`data`/`options`/`type`/`height`/`width`/`plugins`/`updateMode`/`redraw`/`ariaLabel`/`datasetIdKey`/`destroyDelay`), 3 structured events (`click`/`hover`/`datasetClick`, composed over any consumer-supplied `options.onClick`/`onHover` without clobbering it), a 15-verb imperative handle (lifecycle/redraw verbs plus dataset-visibility, active-element, and metadata verbs — including the marquee `toBase64Image` PNG export), and two slots (a non-portal `fallback` slot for in-canvas a11y content, and an external-HTML `tooltip` portal slot driven by Chart.js's external-tooltip handler). `data` reconciles in place (tweening point-to-point); `type`/`plugins` changes — and `data` changes when `redraw` is set — re-create the instance, since Chart.js has no stable runtime type/plugin-swap.

  Requires the `chart.js` engine (`^4`) as a required peer dependency alongside the framework peer.

  A deep pre-release audit (`.planning/quick/260810-usc-chartjs-debut-shore-up/AUDIT.md`) traced the full surface against all four docs pages and all four VR specs before this release: two DOCS-DRIFT findings were fixed (a stale "auto-registers every controller" claim in `docs/components/chartjs.md` that contradicted both the source and the rest of the same page, and a stale hand-counted `Chart.rozie` header comment), and several COVERAGE-GAP findings were closed by a new family test suite (`packages/ui/chartjs/tests/{surface,sidecars}.test.ts`, replacing the previously test-less `vitest run --passWithNoTests`) and new VR legs exercising the imperative handle and the composed-`onClick` contract. Zero SOURCE-BUG and zero EMITTER-BACKLOG findings — no public surface changed, so this debut ships as a patch.

  The `-vue` leaf ships a JetBrains `web-types.json` and the `-lit` leaf ships a Custom Elements Manifest (`custom-elements.json`), both covering all nine components and both generated by the family codegen from the same lowered IR the READMEs use.
