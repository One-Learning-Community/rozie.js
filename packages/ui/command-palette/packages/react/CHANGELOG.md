# @rozie-ui/command-palette-react

## 0.5.7

### Patch Changes

- 79a1c7a: Regenerated with the compiler's whitespace fixes. The generated source keeps a line break after an `r-if` element, which the framework drops when it renders, so the rendered output is unchanged. No API change.

## 0.5.6

### Patch Changes

- 2f28ff1: Fix React `$watch` callbacks firing once at mount under React StrictMode (development only). A lazy `$watch` is meant to run only when its watched value changes. The React output skipped the first effect pass with a one-shot flag, and StrictMode's development double-invoke replays the effect with the same refs and the same dependencies, so the spent flag let the replayed pass call the callback with the initial value. A watcher that pushes its initial value back into the engine therefore ran at mount in dev, for example a camera watcher resetting a fitted map.

  The guard now remembers the last-seen dependency values and skips any pass where they are unchanged, so the replay stays silent and a real change still fires. `{ immediate: true }` watchers are unchanged. Production builds never double-invoked effects and behave as before.

  **Who is affected:** React consumers running under `<StrictMode>` in development of any component with a lazy `$watch` (the 19 React packages above). No API change.
  - @rozie/runtime-react@0.11.1

## 0.5.5

### Patch Changes

- 4652f93: The `.d.ts` / `.d.rozie.ts` sidecars now type `Array` props as `any[]` and `Object` props as `Record<string, any>`, matching the compiled component (they said `unknown[]` / `Record<string, unknown>`). Types only.
- d964275: Regenerated with the React compiler fixes. The component now always calls your current event handler: before, a handler prop (`onChange`, `onSelect`, `onReady`, …) added or replaced after mount could be skipped in favor of an earlier one when the event came from a callback registered at mount (an engine or library event, a timer, a document listener), and an inline arrow function that reads your state could see old state. No code change is needed. In `@rozie-ui/command-palette-react` and `@rozie-ui/select-react`, elements that switch between two same-tag variants (the loading / error panels, the selected-label / placeholder span) are now separate elements, so each variant mounts fresh.
- Updated dependencies [affd555]
  - @rozie/runtime-react@0.11.0

## 0.5.4

### Patch Changes

- 3c4b293: README fixes: the Svelte theming import is shown as a TypeScript snippet; the Vue and Angular `select` handlers accept the payload's `(string | null)[]` path.

## 0.5.3

### Patch Changes

- 0e2ac44: Combobox:
  - `@tanstack/virtual-core` is a required peer. Combobox imports it at module top level whether or not `virtual` is set, so it was never optional; the README install line now includes it (command-palette's too, which composes Combobox).
  - `--rozie-combobox-color` reaches the chips and the popup options, not only the input.
  - `--rozie-combobox-option-selected-color` is declared in `themes/base.css` (default: the accent), like the other public tokens; it was read but never declared.

- cf49212: Regenerated with the compiler fixes found while building `@rozie-ui/select`. Depending on the target and the component:
  - Angular: a two-way (`model: true`) prop is now controlled while the consumer binds a value — a write by the component only emits `<name>Change`, so a consumer that refuses the change keeps the control on its value. The prop keeps its `ModelSignal` type. `$onUpdate` hooks now run (after every render); they never ran before. An output named like a native bubbling event (`change`, `submit`, `reset`, `select`) no longer also delivers the native event to a consumer's binding.
  - Vue: a two-way prop bound one-way (`:value` without `v-model`) is now controlled too: the component's write emits `update:value` and the control keeps the consumer's value.
  - React: an `$expose` verb now runs in `flushSync`, so calls made in one tick each see what the call before left; primitive script constants are plain `const`s; a body statement no longer reads a binding declared after it on the first render.
  - Svelte, Solid: a `$watch` now sees a `$data` write made in `$onMount`.
  - Lit: a `$watch` whose getter reads both props and `$data` re-runs when only the prop changes; duplicated comments in lifecycle bodies are gone.
  - @rozie/runtime-react@0.10.0

## 0.5.2

### Patch Changes

- 67902f8: React and Solid: slot props passed to the component are no longer part of the attribute pass-through spread onto its root element. On Solid a slot render function passed as `<name>Slot` (or a `slots` record) was written to the DOM as an attribute holding the function source; on React the slot members (`render<Name>`, `children`, `slots`) were left in the rest bucket. Regenerated with the compiler fix; no API change.
  - @rozie/runtime-react@0.9.1

## 0.5.1

### Patch Changes

- e3c717c: Accept `@rozie-ui/combobox-<framework>` 0.8 as a peer dependency, alongside 0.5–0.7. Combobox 0.8 adds free-text options (`splitPaste`, `commitOnBlur`, a normalising `validate`) and the `query()` handle method; nothing command-palette uses changes. With no explicit `idBase`, the palette's inner combobox now generates a unique id base per instance.
- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- 78080bf: CommandPalette: every event handler now has a real payload type instead of `(...args: any[]) => void`. `navigate` receives `CommandPaletteNavigatePayload` (`{ item, depth }`), `select` receives `CommandPaletteSelectPayload` (`{ item, path, args? }`), `action-select` receives `CommandPaletteActionSelectPayload` (`{ item, action }`), and `back` takes no argument. The `item` in each payload is a `CommandPaletteItem` (fields the palette does not read stay `any`), and `CommandPaletteAction` and `CommandPaletteArg` are exported alongside the payload types. A handler written against a different payload shape may now be rejected by the type checker.
- Updated dependencies [c362398]
  - @rozie/runtime-react@0.9.0

## 0.5.0

### Minor Changes

- 5abc36f: Two additions for a row that is not an ordinary match, such as a synthetic "Create '…'" row pinned below the results (from oinbox dogfooding):
  - **`score` receives the built-in scorer as its third argument:** `(item, query, defaultScore) => number | null`. A hook can now adjust the default ranking instead of reimplementing fuzzy matching: pin a row last with `item.id === 'create' ? -Infinity : defaultScore(item, query)`, or add a recency boost with `const base = defaultScore(item, query); return base === null ? null : base + bonus`. The `query` passed in is trimmed. Existing two-argument hooks are unaffected.
  - **An item's `highlight` field overrides the marked characters** in its label. `false` marks none (the default marks the query's first subsequence match in the label, so a `Create 'ea'` row marked letters of "Create"), and an array of `[start, end)` index pairs into `label` marks those instead (clamped to the label; overlapping ranges are merged). The same ranges reach the `#option` slot as `matches`. Items without the field are unchanged.

### Patch Changes

- a9d67cb: Accept `@rozie-ui/combobox-<framework>` 0.7 as a peer dependency, alongside the 0.5 and 0.6 ranges. Combobox 0.7 adds opt-in token-input props and typed events; the combobox features the command palette uses are unchanged.
- a9d67cb: Typed public surface, phase 1: a component can now declare real TypeScript types for its events, slot parameters and imperative handle, and a consumer on any target sees them instead of `any`. See the new guide, "Typed public surface".

  Four opt-in authoring features (a component that uses none of them compiles exactly as before; all are types-only, with no runtime change on any target):
  - `<types>` block: type-only statements (`import type`, `interface`, `type`, and `export` of those) hoisted into every target and re-exported from the package entry. Anything else is an error (ROZ019, ROZ020). A `<types>` import that clashes with a `<script>` import is ROZ024; an identical duplicate is dropped silently. A `<types>` name that collides with a generated name (`<Name>Props`, `<Name>Handle`, `Rozie<Name>EventMap`, slot context interfaces, …), with a name the compiled module imports (a `<components>` key, its `<Local>Handle`, or a framework / `@rozie/runtime-*` import such as `ReactNode` or `TemplateRef`, reserved on every target), or with a top-level `<script>` declaration is ROZ025.
  - `<emits>` block: `{ name: { payload?: '<type>', docs?: {...} } }`. When present it is the complete list: an undeclared `$emit` is an error (ROZ151), reported at the `$emit` call, and a declared event that is never emitted is a warning (ROZ152), reported at its `<emits>` entry. A `$emit` whose argument count does not match the declared payload is a warning (ROZ157), reported at the call. Invalid entries (including a repeated event name or `payload`/`docs` key), types and docs are ROZ021, ROZ022 and ROZ023. React and Solid get `onX?: (payload: P) => void`, Vue a typed `defineEmits`, Svelte a lowercase `onx` callback, Angular `output<P>()`, and Lit a `CustomEvent<P>` with a generated `Rozie<Name>EventMap` and typed `addEventListener`/`removeEventListener` overloads.
  - `<slot :param-types="{ row: 'Row' }">` types a slot parameter (unknown key ROZ153, malformed value ROZ154).
  - `$expose(verbs, signatures)`: a compile-time-only second argument typing the handle (unknown verb ROZ155, malformed ROZ156). The signature strings are stripped from every emitted module. A verb without a signature keeps its implementation's own types when it has them (a return-type annotation or an annotated `const`, in `<script lang="ts">`) on every target; only a fully untyped verb is `(...args: any[]) => any`.

  Also in this release:
  - The component manifest (`rozie-manifest.json`) is schema v2 and carries emit payloads, expose signatures, the `<types>` text and slot `:param-types`. The reader still accepts v1, so composing an already-published v1 package keeps working. Composing a package whose leaves ship a v2 manifest (`@rozie-ui/popover`, `@rozie-ui/combobox`, …) from your own `.rozie` requires `@rozie/*` at or above this release; a compiler that is too old now says so in ROZ988 (upgrade the toolchain) instead of advising a reinstall of the primitive.
  - `.d.rozie.ts` sidecars now carry `<types>` and type slots and events exactly as each compiled module does. Apart from `<types>`, these changes apply to every component, not only to ones that use the new features: Solid `<slot>Slot` props and JSX.Element shapes; Svelte Snippet shapes and lowercase handler names; no spurious `render<X>` props on Vue, Angular and Lit (Lit declares its slot receivers on the element class instead); no `on<X>` props on Lit; and on Angular, every component with events loses its spurious `on<Event>` props, and the declared class gets typed `OutputEmitterRef<T>` outputs from the same derivation as the compiled `output()` fields (`T` is the declared payload, otherwise `void`, or `unknown` when an untyped `$emit` passes a payload). The `<Name>Handle` of an `$expose` component now keeps the type of a verb declared as an annotated `const` (`const add: AddFn = …`) instead of `(...args: any[]) => any` (or the implementation's own signature). A Solid scoped default slot now accepts a function child.
  - Text such as `<script`, `<style`, `<title` or `<textarea` inside a `<types>`, `<emits>`, `<props>`, `<data>`, `<listeners>` or `<components>` body (in a comment, a docs string, or a generic like `Array<Style>`) no longer desynchronises the block splitter. Those bodies are now opaque to the HTML tokenizer.

  Untyped-handler convergence (the one planned typing change for components that do not opt in; the sidecar fixes above reach them too): an untyped event handler is now `(...args: any[]) => void` on every target. The shared `.d.ts` sidecar, Solid and Svelte used to emit `unknown[]`, which rejected handlers written with a concrete parameter type; React already used `any[]`. The generated sources of the Solid and Svelte leaves (and the React `.d.ts`) change accordingly, hence the patch bumps. `@rozie-ui/sortable-list-solid` and `@rozie-ui/switch-solid` also pick up the scoped-default-slot function-child fix.

  `@rozie-ui/popover-*` and `@rozie-ui/fullcalendar-*` adopt the features and are bumped minor, because typed events can reject a previously accepted wrong-typed handler:
  - popover: the `anchor` slot context is typed (including the new `panelId: string`) and the handle (`show`, `hide`, `toggle`, `reposition`) is typed. Its open state's change event is the `open` model's (Lit: `open-change`, now in `RoziePopoverEventMap` as `CustomEvent<boolean>`).
  - fullcalendar: 11 typed events (for example `eventClick` with `jsEvent: MouseEvent | KeyboardEvent`, and `unselect` with `jsEvent: UIEvent | null`), 10 typed portal slot arguments and 16 typed handle verbs. The `<types>` names are re-exported from every package entry, and the package barrels re-export the handle types and Lit event maps.
  - Both families generate their README event tables from `<emits>` and no longer ship `scripts/event-manifest.mjs`.

- Updated dependencies [a9d67cb]
  - @rozie/runtime-react@0.8.0

## 0.4.12

### Patch Changes

- 4f2148d: All six `@rozie-ui/command-palette-<target>` leaves widen their required
  `@rozie-ui/combobox-<target>` peer dependency from `^0.5.0` to `^0.5.0 || ^0.6.0`.

  `@rozie-ui/combobox` moves to `0.6.0` in this same release (see that changeset). A caret range
  on a 0.x version pins the minor, so leaving command-palette's declared range at `^0.5.0` would
  make every command-palette leaf uninstallable against the combobox version it now needs once
  combobox actually publishes at `0.6.0` — the same shape as the `data-table`/`popover` peer-widen
  precedent from an earlier release.

  **Why it is safe to admit both, not just force the new one.** Command-palette composes exactly
  one `<Combobox>` per leaf, and combobox's `0.6.0` changes in this release are internal
  virtualization-timing fixes, a CSS-cascade theming fix, and the removal of an already-inert
  `--rozie-combobox-list-z` token — none of which command-palette's own usage reads or depends on.
  There is no runtime, API, or DOM change in `@rozie-ui/command-palette-<target>` itself from this
  edit; the entire diff is the one peer-dependency range line per target.

  This changeset is deliberately kept separate from the theming changeset covering
  command-palette in this same release — it is its own story about command-palette's peer
  contract, not a restatement of the theming fix.

- 4f2148d: Design-system bridges now yield to a token set on any ancestor, and apply correctly on Lit.

  Each family's `bootstrap`/`material`/`shadcn` theme bridge previously assigned the tokens it
  maps directly on the component's own class. In CSS, a value an element declares for itself
  always beats one it would inherit — so with a bridge imported, a public
  `--rozie-<family>-*` token set on an ancestor (`:root`, `.dark`, a themed wrapper) had no effect;
  only setting it on the component element itself worked. On Lit specifically, where the
  component's class lives inside a shadow root that a document-level bridge selector can never
  match, every bridge was completely inert.

  Every read site that base.css gives a default, or a bridge maps, is now public-token-first, then
  a private wiring name, then the inline default — e.g.
  `var(--rozie-switch-on-bg, var(--rsw-on-bg, #0066cc))` — so a value set on any ancestor always
  wins over a bridge's own mapping, and a public accent set on an ancestor now also recolours the
  bridge-mapped tokens that default to it (ring colour, check colour, etc). Each bridge now
  redeclares only the wiring for the tokens it maps, with the design system's own variable as the
  fallback, resolved on the component itself — so it follows the nearest theme scope rather than
  only ever reading `:root`, and a Lit host in the document's light DOM is matched directly by its
  tag. Zero-import rendering is unchanged in every case: with nothing imported, every chain still
  resolves to the same built-in default it always has.

  **Behaviour changes a consumer can see:** with a bridge imported, a `--rozie-<family>-*` token
  set on any ancestor now wins over the bridge's mapping (previously it only won when set directly
  on the component element). On Lit, the bridges now actually apply (previously inert); a Lit
  component nested inside another shadow root reads the design system's variables at the document
  root.

  **`@rozie-ui/rete`** additionally fixes its dark palette specifically: `FlowCanvas`'s
  OS-dark palette was declared directly on the canvas element (competing with base.css's own
  `.dark`/OS-dark declarations on the same element), so any ancestor override of a
  `--rozie-flow-*` token was dead in OS-dark mode even with nothing else imported. The palette now
  lives at the document root at zero specificity, so an ancestor override reaches it in every mode.

  No component source behaviour changes beyond the CSS cascade described above; this is a pure
  theming/cascade fix in every family listed.
  - @rozie/runtime-react@0.7.5

## 0.4.11

### Patch Changes

- b084200: Declare `@rozie/runtime-*` as `workspace:^` instead of `workspace:*`.

  `workspace:*` publishes as an **exact** pin on the runtime version, so every toolchain bump forced a republish of every leaf that carried one — 76 of the 92 packages in the previous release wave had no source change at all. `workspace:^` publishes as `^<version>`, which a later patch-level runtime still satisfies, so an unchanged leaf stays valid instead of being dragged along.

  This is not a new policy: it is the caret policy already documented and applied by nine family codegen scripts ("bake the caret policy now so `workspace:*` is normalized to `workspace:^`"). It was simply never applied to the leaves whose codegen does not write `package.json`. The Svelte leaves were already fully aligned; the Vue leaves were aligned apart from three. This brings the React, Solid, Lit, and Angular leaves in line, so all six targets now state the dependency the same way.

  The `@rozie/*` toolchain packages keep `workspace:*` deliberately — they are a changesets `fixed` group and always version in lockstep, so an exact pin is correct there.

  This release still republishes these leaves, because their published `package.json` genuinely changes. The benefit is on every release after it.
  - @rozie/runtime-react@0.7.4

## 0.4.10

### Patch Changes

- 9ceb7a3: Regenerated with the corrected React slot-invocation emitter (see `@rozie/core`'s
  `??`/`?:` slot-fallback precedence fix in this same release).

  **No behavior change.** The emitter fix parenthesizes a slot fallback expression at the
  single shared strip point in `renderInvocationFallback`. In these four leaves the affected
  fallbacks all sit in the `:` (else) branch of a render-prop/slot ternary, where the added
  parentheses are semantically inert — `cond ? x : (y)` is identical to `cond ? x : y`. The
  emitted output differs textually from the published tarballs and is regenerated here so the
  shipped source matches what the current compiler produces; runtime behavior is unchanged.

  The defect the emitter fix closes (an off-type non-function `slots` record entry throwing
  `TypeError`, or rendering the wrong branch, when a dynamic-name family slot's fallback is
  itself a nested `<slot>`) is not reachable in these four components, none of which declare
  dynamic-name slot families. They are regenerated for source/registry consistency only.
  - @rozie/runtime-react@0.7.3

## 0.4.9

### Patch Changes

- 877dbdf: Data-table gains column (horizontal) windowing and content-driven auto-measure — the shared windowing engine's two remaining "what Rozie defers" bullets are closed. Combobox picks up the shared engine's new host-contract stubs as dead code, no behavior change. Command-palette republishes in lockstep, with one genuine bug fix on its Lit leaf. The compiler's inliner gets a small tree-shaking fix that this phase's own pure-helper extraction needed.

  **`data-table` — column windowing.** `virtual` widens from a Boolean to a value grammar: `false` (default, unchanged) | `true` / `'rows'` (unchanged from before — every existing consumer is untouched) | `'columns'` (new: horizontal windowing) | `'both'` (new: both axes). Under column windowing, pinned columns, the active cell's column, and a single in-progress edit's column always stay rendered regardless of scroll position; every header level (including grouped headers) windows on the same slice as the body with a clamped `colSpan`; the dedicated filter row windows the same way; and `focusCell` / `getActiveCell` / `activecell-change` all resolve against the absolute (unwindowed) column index, so off-window columns stay fully addressable through the handle. Fill-drag gets edge auto-scroll on all four container edges — this also closes a pre-existing gap on the row axis, where a fill drag previously could not reach unrendered rows past the top or bottom edge of a row-windowed table either.

  Two consumer-visible consequences: `virtual='columns'` (and `'both'`) moves the `<table>` inside an `rdt-scroll` `<div>` wrapper, the same wrapper row windowing already uses; and the windowed path applies `table-layout: fixed`, so columns stop auto-fitting their content — size them via `:columnSizing`, a `<Column size>` attribute, or the resize handle. `virtual={false}` and `virtual` unset remain byte-identical to before this change; `virtual={true}` / `'rows'` remains byte-behavior-identical to today's row-only windowing.

  The `.d.ts` for `virtual` widens from `boolean` to `boolean | string` on all six leaves — a typed-surface change existing consumers with strict TypeScript will see, even though the runtime default is unchanged.

  **`data-table` — `autoMeasure`.** A new, independent `autoMeasure: Boolean` prop (default `false`). When on, the windowing engine feeds `estimateSize()` a running mean of measured row heights instead of the fixed `estimateRowHeight` seed, so `getTotalSize()` (and the scrollbar it drives) converges toward the true content total on a large table with variable-height rows, instead of staying pinned at `rowCount x estimateRowHeight` forever. The re-feed is hysteresis-gated and anchor-preserving — the topmost rendered row's position holds steady while the estimate refines, so content does not visibly lurch. `estimateRowHeight` is unchanged and un-deprecated: it remains the required first-paint seed (the very first render has zero measurements regardless of `autoMeasure`), and remains the explicit, permanent override when `autoMeasure` is off.

  **`combobox` — engine only, no behavior change.** Gains the shared windowing engine's new required host-contract one-liners (`rowsWindowed()`, `autoMeasureOn()`) preserving today's exact semantics: `autoMeasureOn()` returns `false`, so `windowing.rzts`'s content-driven-estimate accumulator stays dead code here, exactly as before. (A gap-closure during review removed five _additional_ column-axis stub declarations — `colVirtualizer`, `colsWindowed()`, `columnCount()`, `columnSize()`, `forcedColumns()` — that an earlier draft of this same patch had also added under a mistaken premise about the compiler's tree-shaking requirements; they were genuinely dead code with zero callers, verified by tracing every function combobox imports from `windowing.rzts` back to its body. Their removal is folded into this same patch bump since neither of them has shipped to npm yet — see `87-16-SUMMARY.md`.) No new props, no behavior change, regenerated dist only. (Listbox's source gets the identical mechanical `rowsWindowed()`/`autoMeasureOn()` addition, but listbox has never been published — per standing policy this repo does not version or changelog packages that are not yet on npm, so listbox is not part of this changeset; its addition ships whenever listbox itself is first published.)

  **`@rozie/core` (and the rest of the toolchain fixed group) — two compiler-level fixes surfaced by this phase.** `@rozie/target-lit` (inlined into `@rozie/core` / `@rozie/cli` / `@rozie/unplugin` / `@rozie/babel-plugin` at build time) fixes a real bug in Lit's emitted output for any `[Boolean, String]` union prop: Lit's built-in `type: Boolean` attribute converter collapses any non-null static attribute value to `true`, silently discarding a string value. `emitNonModelProp()` now emits a custom `converter.fromAttribute` for this prop shape instead. This is the SAME fix that closes `command-palette-lit`'s `appendTo` bug above — one emitter fix, two visible symptoms. Separately, this phase's own `DataTable.rozie` pure-helper extraction (moving framework-agnostic logic into colocated `.ts` helpers) surfaced a real gap in `inlineScriptPartials()`'s tree-shaking: a script partial that only re-exports a name introduced by its own plain-module import (no local declaration body) was not recognized as a valid tree-shake target, silently dropping the backing import and producing a `TS2304` in the emitted leaves. Both are compiler-level fixes; no `.rozie`-author-visible API change.

  **`command-palette` — lockstep republish, with one genuine fix.** Five of its six leaves have a byte-identical emitted diff from this phase: command-palette composes the _published_ combobox package for its own target at compile time rather than the combobox source, so the shared engine change does not reach those five leaves' bytes at all — this patch keeps them in the same release wave as their combobox peer, per the release-mechanics decision that every published leaf should ride the same windowing engine generation. The Lit leaf is the one exception with a real emitted change: its `appendTo` property's Lit `@property({ type: Boolean })` converter previously discarded a string value (`appendTo="body"`, the documented example) by coercing it to `true` via Lit's default Boolean-attribute converter — the string was silently dropped. It now uses an explicit converter that preserves `true` / `false` / a string value correctly, matching the `[Boolean, String]` union type the prop has always declared.
  - @rozie/runtime-react@0.7.2

## 0.4.8

### Patch Changes

- f1fd891: Combobox gains multi-select, a floating-positioned popup, and creatable mode; popover gains two opt-in composition primitives; command-palette's combobox peer moves to admit the new minor.

  **`@rozie-ui/combobox` — multi-select via a widened model, not a second one.** A new `multiple: Boolean` prop (default `false`) turns the existing sole `value` model into an array of selected values — there is still only one `model: true` prop, so `[formControl]` / `[(ngModel)]` binding on Angular is unaffected. Re-selecting a selected option toggles it off; selected values render as chips in selection order through a new `#chip` scoped slot (`{ option, remove, index }`); duplicate values dedupe to one chip; a chip whose option later disappears from `options` persists, labelled by its raw value; Backspace on an empty query removes the last chip. `aria-multiselectable="true"` and per-option `aria-selected` are present on the listbox when `multiple` is on. Works across all four render branches (plain, `groups`, `groups`+`groupCap`, `virtual`).

  The `change` event payload gains a `selected` field — the direction of the toggle (`true` when a value was added, `false` when removed or after `clear()`). This is purely additive for existing single-select consumers destructuring `{ value, option }`: `selected` is simply a new property, always `true` for a single-select pick.

  **Consumer-visible DOM change under `multiple`:** selected chips render as a `<ul class="rozie-combobox-chips">` inside the composed popover's anchor content, immediately before the `<input>`, guarded solely on `multiple` — so the chip rail plus the input together become what the floating popup's `matchWidth` measures. Consumer CSS that targets `.rozie-combobox`'s direct children may need attention when opting into `multiple`; the non-`multiple` DOM shape is unchanged.

  **`@rozie-ui/combobox` — floating-positioned popup, composed rather than reimplemented.** The popup is now positioned by Floating UI through the published `@rozie-ui/popover` leaf (a new `@rozie-ui/popover-<target>` peer on all six leaves) rather than static CSS: it flips and shifts to stay on screen near a viewport edge. `placement`, `offset`, `disableFlip`, and `disableShift` forward to the composed popover. Under `inline`, a Popover is still mounted — what `inline` switches off is positioning and dismissal, via `disablePositioning` and `disableDismiss`; the list continues to render through the same composed popover as the floating mode.

  **`@rozie-ui/combobox` — creatable mode.** A new `creatable: Boolean` prop (default `false`). When committed text matches no existing option (case-insensitive, trimmed, exact label match), combobox emits a new `create` event with the query string and writes nothing to `value` — the consumer owns adding the option and updating the model. The create affordance renders last, through a new `#create` scoped slot, after all options and group sections. Composes with `multiple`.

  **`@rozie-ui/popover` — five new opt-in, gated capabilities, shipping as a MINOR.** All six leaves land on `0.2.0` in this wave. `bare: Boolean` strips Popover's own positioning wrapper output down to a minimal unstyled surface — for a composing component (like combobox's floating mode) that wants Popover's mount/dismiss lifecycle without its default chrome. `disablePositioning: Boolean` takes the panel out of Floating UI's positioning path entirely, so it participates in ordinary document flow instead of being absolutely positioned — this is what `inline` mode now relies on, and it previously had no release note at all. `keepMounted: Boolean` hides the floating panel instead of unmounting it (a one-shot position on mount, `autoUpdate` still strictly open-gated) — useful for a composed virtualizer whose scroll container must survive close/open. `matchWidth: Boolean` matches the panel's width exactly to its anchor via Floating UI's `size` middleware, width-only. `disableDismiss: Boolean` suppresses Popover's own Escape-key and click-outside dismissal listeners — for a composing component that drives `open` itself and needs to veto Popover's independent dismissal while a host sub-surface anchored to (but not nested inside) the composed control legitimately holds focus. All five default to `false`; existing click/hover/focus, non-`bare`, non-`disablePositioning`, non-`keepMounted`, non-`matchWidth`, non-`disableDismiss` consumers see no behavioral or visual change to the pre-wave 12-prop surface — verified via an additive-only `.d.ts` diff and Docker VR runs with zero unexplained baseline diffs. Three CSS rules were ADDED to support these capabilities (`--static`, `--bare`, `--hidden`); the pre-existing rule set is itself unchanged, but a reader should not infer that no rules were added at all.

  Two caveats existing consumers should know before adopting either capability: **`matchWidth` is not reversible** — there is no `$watch` and no code path that ever clears the inline `style.width` the `size` middleware writes once applied, so a consumer that toggles `matchWidth` off at runtime will see the stale width persist. And **existing `trigger="manual"` consumers DO see an emitted-DOM change**: `aria-haspopup`/`aria-expanded` were unconditional pre-wave and are now gated on a new `hasGestureTrigger()` check (`trigger === 'click' || 'hover' || 'focus'`), so a `trigger="manual"` popover no longer emits those two attributes.

  **`@rozie-ui/command-palette` — combobox peer range widens; the FILES and the COMPONENT tell two different stories.** All six leaves widen their `@rozie-ui/combobox-<target>` peer from `^0.4.0` to `^0.5.0`. A caret range on a 0.x version pins the minor, so the previous range does not admit combobox's incoming `0.5.0` — every leaf moves in this same wave or the published command-palette leaves become uninstallable against the combobox version they actually need.

  **File-truth:** zero source drift. The complete diff across all six `@rozie-ui/command-palette-<target>` leaves is six `package.json` peer lines, independently confirmed by a published-tarball audit showing all six leaves drifting on `package.json:manifest` only.

  **Component-truth:** the rendered component is not unchanged, because it composes combobox and inherits combobox's own popover composition. It now unconditionally mounts a Popover, adding `.rozie-popover-anchor` / `.rozie-popover-floating` wrapper elements to the DOM; it gains an unconditional `queueMicrotask` focus re-assertion routed through combobox's `onFocus` on all six targets; and `pinned` moves from a module-scope `let` to reactive `$data`. `command-palette` itself still uses `inline` (never floats). The command-palette audit traced all three of these and found no defect follows from any of them — noted here so a reader relying on "peer range only" does not miss real, if inert, DOM and behavior changes.
  - @rozie/runtime-react@0.7.1

## 0.4.7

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

- 4a2de54: React dropped the author's leading comments on any top-level `const f = () => {…}`. The
  emitter rebuilds those as `function f() {…}` so the binding hoists (a real TDZ fix), but it
  returned the bare synthetic node — no source position and no comments attached — so
  `@babel/generator` printed the declaration and silently discarded everything documenting it.
  Measured against the shipped corpus, that was 683 of React's 899 lost comments; Solid, whose
  identically-named `tryHoistArrowToFunction` has always ended with `t.inherits(fn, stmt)`,
  lost none. React simply never got that line.

  Restoring it alone is only half the mechanism, and the half on its own is a regression. A
  comment authored between a hoisted module-`let` and the declaration below it survives on the
  inline path (one parse attaches the comment object to both neighbours, so the successor still
  carries it) but not across a `<script src>` partial boundary, where the spliced successor
  comes from a different parse with nothing attached. There the comment lives only on the
  removed `let`'s trailing side and dies with the statement — so the inline host printed a
  comment the partial-inlined host could not, and the two stopped being byte-identical.

  Quick task 260829-j18 re-homed a removed statement's LEADING comments onto a surviving
  neighbour but deliberately skipped the trailing side, on the reasoning that a removed
  statement's trailing comments are the same objects Babel attached as the next statement's
  leading comments, so that side already had an owner. That holds for an inline-authored
  `<script>` and fails at a splice boundary. `hoistModuleLet` now re-homes the trailing side
  too, onto the nearest following survivor, deduped by comment object IDENTITY — which is what
  keeps the inline case from double-printing, since there the object is already present on the
  successor.

  The two changes ship together and are asserted together: `dist-parity`'s multi-boundary
  "DataTable-shaped permanent guard" goes red with either half missing, and green with both.

  Across the 38 regenerated React leaves this restores **2655 comments, with zero comments
  dropped and zero non-comment bytes changed** — verified by parsing each file before and
  after, comparing the parser's own comment list as a multiset, and comparing
  `generate(ast, { comments: false })` on both sides, rather than by reading the diff. The
  dist-parity fixture rebless was verified the same way (55 comments restored, no code delta).

  One cosmetic wart, not fixed here: in `@rozie-ui/data-table-react` a single restored comment
  prints on the same line as the preceding function's closing brace (`} // …`) instead of
  starting its own line, because it is re-homed as the previous statement's trailing comment.
  The block still reads immediately above the declaration it documents and the AST is
  unaffected. Output prettiness stays a v2 concern.

  Nine further React leaves drifted the same comment-only way but are deliberately absent from
  the front matter — `@rozie-ui/dialog-react`, `lexical-react`, `listbox-react`,
  `maplibre-react`, `number-field-react`, `pagination-react`, `resizable-react`,
  `slider-react` and `switch-react` are all in `.changeset/config.json`'s `ignore` list, and
  listing an ignored package beside a non-ignored one makes `changeset status` fail outright.
  - @rozie/runtime-react@0.7.0

## 0.4.6

### Patch Changes

- Fix the second Escape after popping a level being silently dropped ~1-in-6 of the time. `reopenComboboxPopup()` used to blur focus to `<body>` for the gap between the pop and its refocus; a keydown landing there never reached the Escape handler at all. The frame now keeps focus on itself (`tabindex="-1"`) across that gap, so every keystroke — including a fast second Escape — is still routed.

- @rozie/runtime-react@0.6.0

## 0.4.5

### Patch Changes

- 3b37a92: Restore the search input's accessible name. The palette's `ariaLabel` prop is forwarded to the composed Combobox that owns the search input; the binding was spelled kebab-case (`:aria-label`), which React/Svelte/Solid preserve verbatim on custom components, so the value never reached the Combobox's `ariaLabel` prop and the input shipped with no `aria-label` on these three targets. The binding is now camelCase and the value threads end-to-end (Angular and Lit were already correct and are byte-identical, unbumped). The Vue leaf was also already correct at runtime — Vue resolves both spellings to the same prop — but its emitted SFC now spells the binding camelCase, so it takes a cosmetic patch to keep the published tarball in sync with source.

## 0.4.4

### Patch Changes

- Mount-time staleness fix. Values read inside `$onMount` are now mirrored through synced refs, so a callback registered once at mount no longer reads the first render's values for the lifetime of the component. A consumer that changes a prop — or passes a new handler identity — after mount is now observed by the mount-registered callback instead of being silently ignored.

  Only the **helper-call** read kind landed here — the `onOpen()` script helper is now invoked through a synced ref, so the open transition runs against current state rather than mount-time state. No prop read or `$emit` handler in this component was affected.

- The mount effect's dependency array is now honest, so the `react-hooks/exhaustive-deps` suppression is no longer emitted.
- No API surface change.
- @rozie/runtime-react@0.2.3

## 0.4.3

### Patch Changes

- Regenerated against `@rozie/core@0.3.1`. The public `.d.ts` no longer types the `back` slot-context param (on `renderBreadcrumb`) or the `retry` slot-context param (on `renderError`) as `unknown` — both resolve to a top-level script function and now type callable (`(...args: any[]) => any`), reversing the 0.3.0 regression that broke a strict-TS consumer following the documented render-prop pattern. No runtime behavior change; type surface only.

## 0.4.2

### Patch Changes

- Regenerated against `@rozie/core@0.3.0`. Declared emit handlers were also landing in the root DOM fallthrough spread and firing twice per emit — the emitter now keeps them out of it. The public `.d.ts` no longer types unresolved `r-for` slot-context params as callable (`() => void`) — they're now `unknown`, matching what the runtime actually hands the caller. No API surface change.

## 0.4.1

### Patch Changes

- @rozie/runtime-react@0.2.1

## 0.4.0

### Minor Changes

- e0b8383: Breadcrumb ancestor segments are now click-to-jump — clicking a muted ancestor pops the level stack straight back to that tier, emitting one `back` event per popped level (exactly like pressing Backspace that many times), keyboard-focusable with a "Back to `<title>`" aria-label. The current segment stays non-interactive. It composes with the already-staged 0.4.0 minor.
- eaaff1d: Command items may now carry an optional `hotKey?: string` field — a display-only teaching badge advertising an app-global shortcut the consumer owns (e.g. Copy `$mod+c`, Print `$mod+p`), rendered right-aligned before the `#actions` affordance and gated on the item's `hotKey`. It reuses the same portable `$mod`/`$shift`/`$alt`/`$ctrl` modifier grammar as the existing `actionKey` hint — the palette never binds or listens for the key, it is purely visual. That grammar is now factored out into a shared `formatKeyToken` helper that `actionKey`'s own default hint also renders through. Five new `--rozie-command-palette-hotkey-*` theming tokens fall back to the existing `--rozie-command-palette-actions-hint-*` values.
- d9ba7c2: New **inline command arguments** (Raycast-style): a command item declares `args: [{ id, placeholder?, required?, default? }]` (text inputs only in v1). Selecting an args-bearing item (Enter or click) automatically enters a panel-internal args surface — reusing the same real-focus/`pinOpen` mechanics as the existing per-row action menu, with zero new props/events. A non-interactive chip shows the pending command's label above the field(s); the result list stays visibly open but is dimmed and `aria-hidden` while the args surface is active.

  Enter with every `required` field non-empty (after trim) fires the EXISTING `select` event with an added `args: { [id]: value }` key — additive and non-breaking: an argless command's `select` payload carries no `args` key at all. Enter with a missing required field instead focuses the first unfilled field. `default` prefills its field (selected on focus so typing replaces it). Escape closes the args surface and restores the list + query (same precedence tier as closing the sub-actions menu); Backspace on an empty first field also pops back to the list. `args` wins over a `source`/`children` navigation on the same item (mutually exclusive); `args` is compatible with the per-row `actions` menu (which is inactive once the args surface is open).

  New optional slot `argsField` (scope `{ item, arg, value, setValue }`) replaces the default field chrome (surface 11→12 slots). New `--rozie-command-palette-args-{padding,gap,chip-bg,chip-color,field-padding,field-border,field-radius,field-bg,dim-opacity}` tokens alias the existing panel/input fallbacks. No compiler change, no `@rozie-ui/combobox` change — the args surface reuses `pinOpen`/`reopenComboboxPopup` verbatim.

- 27dc962: Added a per-level `virtual` (long-list windowing) author-side API, threading three new props — `virtual` (Boolean), `virtualMaxHeight` (String), `virtualEstimateRowHeight` (Number) — onto the vendored combobox's own windowing support. Resolved PER LEVEL, exactly like `defaultItems`/`title`/`placeholder`: the top-level props window the ROOT list, while a navigating item's own `virtual`/`virtualMaxHeight`/`virtualEstimateRowHeight` fields window THAT pushed child level (captured onto its frame at push time). This is unblocked by `@rozie-ui/combobox`'s `virtual` prop now being live-flippable at runtime (see that package's own changeset) — a level pushed with `virtual: true` windows immediately, no remount required.

  A virtual level renders **flat**: the vendored combobox's `isGrouped` requires `!virtual`, so auto-derived groups, `groupCap`, and the `groupHeading` slot are inactive for that level. This is honestly bidirectional — popping back to a level whose `virtual` resolves `false` restores its non-windowed (and, if applicable, grouped) render.

  Surface grows 15 → 18 props (`virtual`/`virtualMaxHeight`/`virtualEstimateRowHeight`, placed after `appendTo`); models/emits/slots/expose are unchanged. All three props unset is byte-behavior-identical to today (`:virtual="false"`, `:max-height="''"`, `:estimate-row-height="36"`).

- 35250cc: New `appendTo` prop (surface 14→15) lets the overlay escape an ancestor whose `overflow: hidden` / `transform` / `filter` / `contain` would otherwise clip the palette's `position: fixed` overlay — a real embedding bug (an app-shell iframe or a designer-chrome wrapper with its own layout is the common case). Defaults to `false` (render in place, today's behavior — zero change for existing consumers); set it to `true`/`'body'` to portal to `document.body`, a CSS selector string to portal to the first matching element, or an `Element` reference to portal to that element directly.

  Built on a new compiler primitive (`r-portal`, see the toolchain changeset) using each target's native element-teleport construct — React `createPortal`, Vue `<Teleport>`, Solid `<Portal>`, a Svelte action, an AOT-safe Angular effect, and a Lit `ReactiveController`. Everything else about the palette works unchanged through the portal — the levels Escape funnel, combobox's own focus management, and the row-action-menu arbitration are all rooted at `$refs.panel`/`$refs.frame` (never `$el`), so a moved node's ref identity survives the relocation with zero logic changes. Theming custom properties (`--rozie-command-palette-*`) must be set on `:root` (or the `appendTo` container itself) to reach a portalled overlay — see the [API reference](/components/command-palette-api#escaping-a-clipped-ancestor-appendto) for the full value grammar and the Lit-specific theming note.

  Also corrects a stale header comment in `CommandPalette.rozie` that cited an already-fixed compiler gap as the reason native `<dialog>` was avoided — the actual (unchanged) reason is that `<dialog>.showModal()`'s native focus-trap/Escape would fight the palette's own levels Escape funnel and combobox focus management.

### Patch Changes

- ea7c6a8: Fix `groupCap` composition with per-row `actions`: the ⌘K / Right-arrow action menu now always anchors to the exact highlighted VISIBLE row — it previously mis-anchored to the uncapped-order neighbour once any section overflowed its cap. Firing the action key on a "+N more" row is now correctly a no-op (it previously could wrongly open a menu). Composes into the already-staged `0.4.0` minor.
- bd68fdb: Platform-aware `actionKey` hint: the row-actions affordance's default hint badge rendered the mac `⌘` glyph on every platform. It now shows `⌘K` on Apple platforms and `Ctrl+K` elsewhere (SSR-safe sniff, display-only — shortcut matching was already portable via `metaKey || ctrlKey` and is unchanged).
  - @rozie/runtime-react@0.2.0

## 0.3.0

### Minor Changes

- 564ed59: Pass-through `groupCap` prop — cap command sections with an expand-in-place
  "+N more" row.

  Set `groupCap` to cap each command section (see [Grouped
  commands](/components/command-palette-api#grouped-commands)) to its first
  `groupCap` results, straight through to the vendored `@rozie-ui/combobox`
  primitive's own `groupCap`. An overflowing section renders a
  keyboard-reachable "+N more" row that expands that section in place when
  activated — no new palette prop/slot/emit/expose beyond `groupCap` itself.
  `0`/absent (default) is uncapped, byte-identical to before this release.

  Note: the ⌘K/Right-arrow row action menu resolves the highlighted row by
  section index, which assumes the uncapped section order — combining
  `groupCap` with per-row `actions` is not composed in this release.

  This release requires the sibling `@rozie-ui/combobox-*` packages at a
  version carrying the native `groupCap` prop / `groupMore` slot
  (`combobox-group-cap`).

- 019b02e: **BREAKING:** `@select` now emits `{ item, path }` — `item` is the full chosen
  command object (everything you put on the item: `id`/`label`/`group`/
  `keywords`/`icon`/`actions`/`disabled`/any custom fields), and `path` is the
  levels id-breadcrumb (unchanged). Previously `@select` emitted a slim
  projection, `{ id, label, group, path }`, dropping any other fields you'd
  attached to the item and forcing consumers to re-resolve the full item from
  just its `id`.

  This mirrors the existing `@navigate` event's `{ item, depth }` shape — both
  navigation events now consistently hand back the full item.

  **Migrate:** `e.id` → `e.item.id`, `e.label` → `e.item.label`, `e.group` →
  `e.item.group`. `e.path` is unchanged.

- e8e2192: Added interactive secondary actions (the "⌘K-within-the-palette" pattern):
  each result row may now carry its own `actions?: [{ id, label, icon?,
shortcut?, disabled? }]` array, opened via a configurable `actionKey` prop
  (default `"$mod+k"` — ⌘K/Ctrl+K), a caret-at-end Right-arrow, or clicking the
  row's `#actions` affordance (now interactive — was display-only). Selecting
  an action fires the new `action-select` event (`{ item, action }`); the new
  `closeOnAction` prop (default `true`) controls whether running an action
  also closes the palette.

  Opening the menu moves real DOM focus into the first enabled `role="menuitem"`
  while the result list stays visibly open. Inside the menu: ↑/↓ rove over
  enabled actions (disabled entries are skipped, clamped at the ends); Enter/
  Space fires `action-select` and always closes the menu; Escape/← close the
  menu, restore focus to the search input, and reopen the result list — they do
  **not** pop a level or close the palette (a sub-surface being open always
  takes precedence over level-pop, which always takes precedence over closing
  at the root). Pushing or popping a level while the menu is open closes it
  first.

  New slot `actionItem` (scope `{ action, item, active, disabled }`) customizes
  each menu row; the existing `actions` slot is unchanged (its display scope
  `{ option, actions }` still works — it now also doubles as the click
  affordance that opens the menu). No new imperative handle verb was added.

  This release also requires the sibling `@rozie-ui/combobox-*` packages at a
  version carrying the `pinOpen(boolean)` imperative handle verb (added in the
  `combobox-keepopen` change) — the action flyout uses it to keep the result
  list open while it holds focus.

- 6820171: Grouped commands now render as real labeled sections via the vendored
  `@rozie-ui/combobox` primitive's native option grouping, instead of a per-row
  text badge. Commands sharing the same `items[].group` string are auto-derived
  into `[{ id, label }]` sections (no new opt-in prop) and rendered under a
  labeled `role="group"` heading; commands with no `group` render first in a
  headingless block. Global relevance ranking is preserved WITHIN a group and
  sacrificed ACROSS groups (the intended semantics of a sectioned list) —
  groups themselves appear in first-appearance order.

  The previous per-row `.rozie-command-palette-option-group` badge is
  suppressed whenever grouping is active; a consumer whose items carry no
  `group` sees today's flat, unsectioned list, byte-identical to before this
  change.

  New slot `groupHeading` (scope `{ group }`, where `group` is `{ id, label }`)
  customizes the section heading; the default fill renders `group.label`.

  This release requires the sibling `@rozie-ui/combobox-*` packages at a
  version carrying the native `groups` prop / `groupHeading` slot
  (`combobox-native-groups`).

- 46bad6c: New prop `defaultItems` — a first-class empty/home view, resolved **per
  level**. The top-level `defaultItems` prop is the ROOT level's home view; a
  navigating item's own `defaultItems` field (alongside its `children`/
  `source`) is that child level's home view, captured onto its pushed level
  exactly like `title`/`placeholder` already are.

  Whichever `defaultItems` is active renders as soon as the query is empty (on
  open, and whenever the query is cleared) and switches to scored `items`/
  `source` results the moment the user types; clearing returns to
  `defaultItems` again. They compose with grouped commands for free — an entry
  carrying a `group` field renders in its labeled section. Scoring never
  reorders `defaultItems` — they render in author order, since an empty query
  short-circuits before ranking runs.

  This is the first-class replacement for branching on `query === ''` inside a
  `source` function to return a "default" view, and the natural home for a
  recents/frecency list (it composes with the `score` prop's own
  recency-boost hook). Pushing a level whose item carries `defaultItems` shows
  that home view immediately — no loading flash, and `source('')` is never
  invoked.

  A palette (or level) with no `defaultItems` set is byte-behavior-identical
  to before this feature — the full, unfiltered `items`/`children` list in
  source order.

### Patch Changes

- d3782ef: Style polish for the nested-levels + sub-actions UI, driven by a rendered
  audit:
  - **fix:** the per-row action flyout escaped to the viewport's right edge
    instead of staying anchored to the palette (the panel established no
    containing block). A new non-clipping `.rozie-command-palette-frame`
    wrapper now owns positioning; the flyout is a frame child (sibling of the
    panel) so it can extend past a short panel without ever being clipped or
    escaping to the viewport.
  - The default `#breadcrumb` fill now renders the full root..current trail
    (muted ancestors › an emphasized current segment) instead of a bare `‹` +
    the current title alone. The slot API (`{ stack, back }`) is unchanged.
  - The composed search input renders borderless with a subtle bottom divider
    instead of the vendored combobox's default bordered/blue-focus-ring look,
    via panel-scope token overrides (see the combobox tokens release below).
  - Subtle top spacing now separates the leading ungrouped command block from
    the first labeled group heading.

  No new props/emits/slots/expose; no behavior change. Requires the sibling
  `@rozie-ui/combobox-*` packages at a version carrying
  `--rozie-combobox-focus-border-color` / `--rozie-combobox-input-underline` /
  `--rozie-combobox-group-heading-margin-top`.

- Updated dependencies [d3782ef]
- Updated dependencies [564ed59]
- Updated dependencies [99fee43]
- Updated dependencies [f3e1bdf]
  - @rozie-ui/combobox-react@0.3.0

## 0.2.0

### Minor Changes

- aaae31a: Add nested levels — an action-driven drill-in stack with breadcrumb/back
  navigation, per-level async sources (loading/error/race-drop), and an
  `openTo(path)` deep-link. This is the "Go to page…" hybrid-palette backbone
  and absorbs the previously-planned async-search feature.

  **Nested levels:** selecting an item that carries `children` (a static
  array) or `source` (a `(query) => items | Promise<items>` function) now
  **pushes** a child level instead of firing `select` — presence of either
  field is the navigation signal, no separate flag. Selecting a leaf item
  (no `children`/`source`) still emits `select`, and its payload gains an
  optional `path` — the id breadcrumb of levels navigated through to reach
  it.

  **Async sources:** a `source` returning a `Promise` puts its level into a
  `'loading'` status until it settles; only the LATEST in-flight request's
  result is applied (a monotonic request token drops stale resolutions from
  overlapping calls). A new `searchDebounce` prop (default ~150ms) debounces
  an async level's keystroke refetch only — a `children` level re-ranks
  locally with no debounce. New `loading` (`{ query }`) and `error`
  (`{ query, error, retry }`) slots render the in-flight/failed states
  (re-projected inside the existing `empty` region); a rejected `source`
  leaves the input usable and is retried on the next keystroke or via the
  `error` slot's `retry`.

  **Query lifecycle:** pushing a level clears the query to `''` for the child
  level; popping restores the PARENT level's query — both the two-way `query`
  model AND the visible search-box text — full undo, "back" feels like
  undo.

  **Navigation:** Backspace on an empty query pops one level; Escape pops one
  level at depth > 0 and only closes the palette at the root. A breadcrumb/
  back header renders above the input at depth > 0 (a new `breadcrumb` slot,
  scope `{ stack, back }`, overrides the default back-button + title fill).
  Two new events, `navigate` (a level was pushed, payload `{ item, depth }`)
  and `back` (a level was popped, no payload). Two new imperative handle
  methods: `openTo(path)` — deep-link straight into a nested level, drilling
  through an array of item ids from the root, async-aware (awaiting each
  hop's `Promise` source before resolving the next) — and `goBack()` — pop
  one level (a no-op at the root). The pop verb is named `goBack`, **not**
  `back`, to avoid colliding with the new `back` event.

  **Per-item title/placeholder:** a navigating item's optional `title` drives
  its level's breadcrumb/header label (falling back to `label`); its optional
  `placeholder` drives its level's search-box placeholder (falling back to
  the component's `placeholder` prop).

  None of this affects a consumer with no `children`/`source` items — every
  item stays a leaf and behaves exactly as before.

- b40d851: Add a pluggable ranking/scoring seam with query-match highlighting, and three
  new display-only option-row slots (`#icon` / `#trailing` / `#actions`).

  **Scoring seam:** `CommandPalette` now accepts an optional `score` prop —
  `(item, query) => number | null` — to customize how `items` are ranked and
  filtered. Return `null` to exclude an item from the results; higher numbers
  rank first. Leave it unset to use the new built-in fuzzy-subsequence scorer,
  which matches the query against each item's `label` (weighted above its
  `keywords`) and ranks stronger matches first.

  **Behavior change:** the built-in default matching changed from 0.1.0's plain
  substring filter to fuzzy-subsequence matching. This is **more permissive** —
  queries that previously matched nothing (because the characters weren't
  contiguous) may now match and rank an item. Ordering may also differ, since
  results are now ranked by match strength rather than left as a simple
  filtered subset in source order. Empty/whitespace queries are unaffected —
  `items` are still returned in source order.

  Query-matched characters in each visible option's label are now highlighted
  (a `.rozie-command-palette-option-label-match` class on the matched runs,
  themeable via `--rozie-command-palette-match-*` custom properties) — this
  applies regardless of whether the built-in scorer or a custom `score` is
  used, since highlighting is computed independently from the label + query.

  **Option-row slots:** the default `#option` row gained three additive,
  display-only scoped slots — `#icon` (`{ option }`), `#actions`
  (`{ option, actions }`), and `#trailing` (`{ option }`) — laid out as
  `[icon] [label + group] <spacer> [actions] [trailing]`. None render anything
  when left unfilled, so existing consumers of the default row are unaffected.
  Items may now carry optional `icon` and `actions` fields; both are
  display-only and ignored by ranking.

### Patch Changes

- Updated dependencies [55b41c5]
- Updated dependencies [458db46]
  - @rozie-ui/combobox-react@0.2.0
