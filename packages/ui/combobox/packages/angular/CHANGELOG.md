# @rozie-ui/combobox-angular

## 0.9.1

### Patch Changes

- 46a067f: Regenerated with the template whitespace fix. Line breaks between tags in the source no longer reach the rendered DOM on Lit, and Angular keeps slot fallback content and the spaces around it as Vue renders them, so text no longer gains or loses a space next to an element. In `@rozie-ui/select-angular`, the option labels no longer render with a space before and after the label. No API change.

## 0.9.0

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

## 0.8.3

### Patch Changes

- 652573b: Regenerated with the Angular compiler fix. The published `.d.ts` now keeps `undefined` and `null` in input, output and model types. The leaves compile without `strictNullChecks`, and TypeScript then printed each inferred field type with `null` and `undefined` erased: an optional input `input<T | undefined>()` was published as `InputSignal<T>`, a `default: null` prop as `InputSignal<T>`, and a two-way prop's bound input as `InputSignal<T>`.

  **Who is affected:** Angular consumers using `strictTemplates` (the Angular CLI default). Binding `undefined` to an optional input (`[pagination]="maybePage"`) or `null` to a `default: null` input was rejected, and an `xChange` handler for a `default: null` model prop was typed without `null`. Reading an input inside a component built from these types could also skip a needed null check.

  No runtime change. Each emitted input, output and model field now carries an explicit type annotation, which TypeScript copies into the `.d.ts` as written.

  Before: `rowCount: InputSignal<number>`, `__rozieModelIn_pagination: InputSignal<PaginationState>`.

  After: `rowCount: InputSignal<number | null>`, `__rozieModelIn_pagination: InputSignal<PaginationState | undefined>`.

- 77e41d0: A disabled Combobox no longer accepts a selection from its popup. Disabling closes an open popup; a popup pinned open with `pinOpen(true)` is hidden instead and comes back when the Combobox is enabled again.
- Updated dependencies [affd555]
  - @rozie/runtime-angular@0.11.0

## 0.8.2

### Patch Changes

- 3c4b293: README fixes: the Svelte theming import is shown as a TypeScript snippet.

## 0.8.1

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
  - @rozie/runtime-angular@0.10.0

## 0.8.0

### Minor Changes

- 8053803: Free-text (token input) follow-ups, from a Gmail-style recipient field.

  Fixes:
  - A paste split on `delimiters` no longer discards the text already in the input. The parts `validate` rejects are now inserted at the caret, replacing the selection, as an ordinary paste would be. Typing `ann@` and pasting `corp.com, bob@x.test` leaves `ann@corp.com` in the input and adds `bob@x.test`; it used to leave `corp.com`.
  - `search` now fires whenever the input text changes, not only on keystrokes. It fires with the resulting text after a paste Combobox handles itself, and with `{ query: '' }` whenever Combobox clears the input itself: a pick or create under `multiple`, a free-text commit and `clear()`. A free-text commit of a value that is already selected clears the input but fires no `change`, so a host that tracked the query through `search` used to keep offering suggestions for text that was gone.
  - `idBase` now defaults to `''`, and each instance generates a unique id base after mount (`rozie-combobox-<n>`). Two comboboxes left at the default used to share their listbox and option ids, and every combobox's popup shared the panel id `rozie-popover-panel`. An explicit `idBase` is used as before.

  New:
  - `validate` may return the string to store, the same shape as Tags' `validate`. Return a string to store it (for example the bare address from `Sam Roe <sam@x.test>`), `true` to store the text as typed, or a falsy value to reject. Boolean validators behave as before. `change.text` is the stored string.
  - `splitPaste: (text) => string[] | null` replaces the built-in paste split. Return the parts to commit, or `null` to leave the paste to the browser. Use it for syntax a delimiter split cannot know, such as `"Roe, Sam" <sam@x.test>`.
  - `commitOnBlur` (default `false`) commits the typed text when the input loses focus, through `validate`.
  - `query()` on the handle returns the current input text.

  `splitPaste` and `commitOnBlur`, like `validate`, turn free-text commits on.

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- Updated dependencies [c362398]
  - @rozie/runtime-angular@0.9.0

## 0.7.0

### Minor Changes

- a9d67cb: Token-input support (from a Gmail-style recipient field built on `multiple` + `disableFilter`). Every new prop is off by default.
  - **`block`** fills the container (the root, the input and the width-matched list stretch to 100%).
  - **`chipLayout="inline"`** puts the chips and the input on one wrapping row, as Tags does (default `'stacked'` keeps the chips above the input).
  - **`disableOpenOnFocus`**: focus no longer opens the list; typing and the arrow keys still do.
  - **`hideEmpty`**: with no options and no create row to show, no popup is shown, `aria-expanded` stays `false`, and Escape is left to the host.
  - **Free text** (`multiple` only), named after Tags: **`delimiters`** (e.g. `[',', ';']`) commit the typed text, a paste containing a delimiter adds every part, and when free text is on, Enter with nothing highlighted commits too. **`validate(text) => boolean`** gates every free-text commit. A commit appends the text to `value` and fires `change` with `option: null` and a new `text` field.
  - **`selectOnTab`**: Tab picks the highlighted option (it only keeps focus when it picked). The handle gains **`activeOption()`**, the highlighted source option or `null`.
  - **Typed surface:** `search`, `change` and `create` payloads, every slot context and the handle are typed, and the types are exported (`ComboboxChangePayload`, `ComboboxChipSlotCtx`, …). Handlers typed against the payloads can now reject a wrong-typed handler that used to compile.

  Fixes:
  - **Behaviour change:** Enter with Ctrl, Cmd or Alt held no longer picks the highlighted option (0.6.0 picked it). The key is left to the host, so a Ctrl+Enter send shortcut is not doubled. If you relied on modified Enter picking, handle it yourself with `activeOption()`.
  - Keys pressed while an IME composition is in progress are ignored (the Enter that confirms a composition no longer picks).
  - Escape is consumed only when a list is actually visible.
  - The custom `chip` slot's `remove()` returns focus to the input, like the built-in remove button.
  - Angular: the input's native `change` event no longer bubbles into a consumer's `(change)` binding.

### Patch Changes

- a9d67cb: Accept `@rozie-ui/popover-<framework>` 0.3 as a peer dependency, alongside the 0.2 range (and, for data-table, the 0.1 range). Popover 0.3 adds the `reference` prop; the popover features these components already use are unchanged.
  - @rozie/runtime-angular@0.8.0

## 0.6.0

### Minor Changes

- 4f2148d: Two virtualization correctness fixes, shared with `@rozie-ui/listbox`, plus this release's
  theming fix and a token removal.

  **Fixed: a virtual list scrolled to the end now actually stays at the end.** With
  variable-height options, a scroll-to-end pin was being overwritten mid-`ResizeObserver`-batch by
  virtualizer writes computed from a stale offset, and browser scroll anchoring could independently
  move `scrollTop` when the leading spacer's height changed — both looked identical to "the user
  scrolled away" and cleared the pin. Measured before the fix: the last option was cut off by up to
  126px depending on target. Fixed the same way in both hosts.

  **Fixed (N-05): the option remeasure sweep now waits for the recycled virtualization window to
  actually commit** before handing rendered options to `measureElement`. React and Angular commit
  their recycled window one tick later than the other four targets; with variable-height options,
  the previous single-`requestAnimationFrame` sweep could measure the _old_ window and only catch
  up on virtual-core's own 150ms idle tick — visibly moving the list after the user had already
  seen it. The sweep now re-checks coverage and re-runs (bounded) until the committed options match
  the virtualizer's current window.

  **Theming — design-system bridges now yield to an ancestor's own tokens, and apply correctly on
  Lit.** Same fix as every other themed family in this release — see the `@rozie-ui/data-table`
  changeset in this release for the full description of the bridge-scoping defect and its fix.

  **BREAKING (if you set it) — the `--rozie-combobox-list-z` token is removed.** It has had no
  effect since the popup moved into the composed `@rozie-ui/popover` leaf (an earlier release):
  the popup's stacking is controlled by `--rozie-popover-z` (default `1000`) instead. If you were
  setting `--rozie-combobox-list-z` to control the popup's stacking order, set `--rozie-popover-z`
  in the same scope instead.

  **Solid packaging.** `@rozie-ui/combobox-solid` ships the same compiled-JS-by-default,
  JSX-under-the-`solid`-condition packaging shape as every other published Solid leaf this release
  — see the dedicated Solid packaging changeset for the full description. No API change.

### Patch Changes

- 4f2148d: Packaging fixes bundled with this release:
  - the generated README's `## Slots` table listed some slots more than once — once per internal template branch that declares the same logical slot (e.g. the virtualized vs. non-virtualized rendering path). The generator now dedupes by slot identity before rendering. Docs/packaging only; no runtime behavior changed.
  - the `themes/*.css` design-token bridge files' example `import` line named the wrong package (`@rozie-ui/<family>-react`) on every non-React target — copied byte-for-byte from one canonical source. It now names `@rozie-ui/combobox-angular`, this package's own.
  - @rozie/runtime-angular@0.7.5

## 0.5.3

### Patch Changes

- b084200: Declare `@rozie/runtime-*` as `workspace:^` instead of `workspace:*`.

  `workspace:*` publishes as an **exact** pin on the runtime version, so every toolchain bump forced a republish of every leaf that carried one — 76 of the 92 packages in the previous release wave had no source change at all. `workspace:^` publishes as `^<version>`, which a later patch-level runtime still satisfies, so an unchanged leaf stays valid instead of being dragged along.

  This is not a new policy: it is the caret policy already documented and applied by nine family codegen scripts ("bake the caret policy now so `workspace:*` is normalized to `workspace:^`"). It was simply never applied to the leaves whose codegen does not write `package.json`. The Svelte leaves were already fully aligned; the Vue leaves were aligned apart from three. This brings the React, Solid, Lit, and Angular leaves in line, so all six targets now state the dependency the same way.

  The `@rozie/*` toolchain packages keep `workspace:*` deliberately — they are a changesets `fixed` group and always version in lockstep, so an exact pin is correct there.

  This release still republishes these leaves, because their published `package.json` genuinely changes. The benefit is on every release after it.
  - @rozie/runtime-angular@0.7.4

## 0.5.2

### Patch Changes

- @rozie/runtime-angular@0.7.3

## 0.5.1

### Patch Changes

- 877dbdf: Data-table gains column (horizontal) windowing and content-driven auto-measure — the shared windowing engine's two remaining "what Rozie defers" bullets are closed. Combobox picks up the shared engine's new host-contract stubs as dead code, no behavior change. Command-palette republishes in lockstep, with one genuine bug fix on its Lit leaf. The compiler's inliner gets a small tree-shaking fix that this phase's own pure-helper extraction needed.

  **`data-table` — column windowing.** `virtual` widens from a Boolean to a value grammar: `false` (default, unchanged) | `true` / `'rows'` (unchanged from before — every existing consumer is untouched) | `'columns'` (new: horizontal windowing) | `'both'` (new: both axes). Under column windowing, pinned columns, the active cell's column, and a single in-progress edit's column always stay rendered regardless of scroll position; every header level (including grouped headers) windows on the same slice as the body with a clamped `colSpan`; the dedicated filter row windows the same way; and `focusCell` / `getActiveCell` / `activecell-change` all resolve against the absolute (unwindowed) column index, so off-window columns stay fully addressable through the handle. Fill-drag gets edge auto-scroll on all four container edges — this also closes a pre-existing gap on the row axis, where a fill drag previously could not reach unrendered rows past the top or bottom edge of a row-windowed table either.

  Two consumer-visible consequences: `virtual='columns'` (and `'both'`) moves the `<table>` inside an `rdt-scroll` `<div>` wrapper, the same wrapper row windowing already uses; and the windowed path applies `table-layout: fixed`, so columns stop auto-fitting their content — size them via `:columnSizing`, a `<Column size>` attribute, or the resize handle. `virtual={false}` and `virtual` unset remain byte-identical to before this change; `virtual={true}` / `'rows'` remains byte-behavior-identical to today's row-only windowing.

  The `.d.ts` for `virtual` widens from `boolean` to `boolean | string` on all six leaves — a typed-surface change existing consumers with strict TypeScript will see, even though the runtime default is unchanged.

  **`data-table` — `autoMeasure`.** A new, independent `autoMeasure: Boolean` prop (default `false`). When on, the windowing engine feeds `estimateSize()` a running mean of measured row heights instead of the fixed `estimateRowHeight` seed, so `getTotalSize()` (and the scrollbar it drives) converges toward the true content total on a large table with variable-height rows, instead of staying pinned at `rowCount x estimateRowHeight` forever. The re-feed is hysteresis-gated and anchor-preserving — the topmost rendered row's position holds steady while the estimate refines, so content does not visibly lurch. `estimateRowHeight` is unchanged and un-deprecated: it remains the required first-paint seed (the very first render has zero measurements regardless of `autoMeasure`), and remains the explicit, permanent override when `autoMeasure` is off.

  **`combobox` — engine only, no behavior change.** Gains the shared windowing engine's new required host-contract one-liners (`rowsWindowed()`, `autoMeasureOn()`) preserving today's exact semantics: `autoMeasureOn()` returns `false`, so `windowing.rzts`'s content-driven-estimate accumulator stays dead code here, exactly as before. (A gap-closure during review removed five _additional_ column-axis stub declarations — `colVirtualizer`, `colsWindowed()`, `columnCount()`, `columnSize()`, `forcedColumns()` — that an earlier draft of this same patch had also added under a mistaken premise about the compiler's tree-shaking requirements; they were genuinely dead code with zero callers, verified by tracing every function combobox imports from `windowing.rzts` back to its body. Their removal is folded into this same patch bump since neither of them has shipped to npm yet — see `87-16-SUMMARY.md`.) No new props, no behavior change, regenerated dist only. (Listbox's source gets the identical mechanical `rowsWindowed()`/`autoMeasureOn()` addition, but listbox has never been published — per standing policy this repo does not version or changelog packages that are not yet on npm, so listbox is not part of this changeset; its addition ships whenever listbox itself is first published.)

  **`@rozie/core` (and the rest of the toolchain fixed group) — two compiler-level fixes surfaced by this phase.** `@rozie/target-lit` (inlined into `@rozie/core` / `@rozie/cli` / `@rozie/unplugin` / `@rozie/babel-plugin` at build time) fixes a real bug in Lit's emitted output for any `[Boolean, String]` union prop: Lit's built-in `type: Boolean` attribute converter collapses any non-null static attribute value to `true`, silently discarding a string value. `emitNonModelProp()` now emits a custom `converter.fromAttribute` for this prop shape instead. This is the SAME fix that closes `command-palette-lit`'s `appendTo` bug above — one emitter fix, two visible symptoms. Separately, this phase's own `DataTable.rozie` pure-helper extraction (moving framework-agnostic logic into colocated `.ts` helpers) surfaced a real gap in `inlineScriptPartials()`'s tree-shaking: a script partial that only re-exports a name introduced by its own plain-module import (no local declaration body) was not recognized as a valid tree-shake target, silently dropping the backing import and producing a `TS2304` in the emitted leaves. Both are compiler-level fixes; no `.rozie`-author-visible API change.

  **`command-palette` — lockstep republish, with one genuine fix.** Five of its six leaves have a byte-identical emitted diff from this phase: command-palette composes the _published_ combobox package for its own target at compile time rather than the combobox source, so the shared engine change does not reach those five leaves' bytes at all — this patch keeps them in the same release wave as their combobox peer, per the release-mechanics decision that every published leaf should ride the same windowing engine generation. The Lit leaf is the one exception with a real emitted change: its `appendTo` property's Lit `@property({ type: Boolean })` converter previously discarded a string value (`appendTo="body"`, the documented example) by coercing it to `true` via Lit's default Boolean-attribute converter — the string was silently dropped. It now uses an explicit converter that preserves `true` / `false` / a string value correctly, matching the `[Boolean, String]` union type the prop has always declared.
  - @rozie/runtime-angular@0.7.2

## 0.5.0

### Minor Changes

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

### Patch Changes

- @rozie/runtime-angular@0.7.1

## 0.4.4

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

## 0.4.3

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

## 0.4.2

### Patch Changes

- Stale-publish reconciliation: republish so the tarball matches the committed generated source. The sole drift was a documentation-comment correction in the generated component source (removal of a stale "byte-identical to today" claim from the groupCap prose) that landed without a version bump. No behavioral change.

## 0.4.1

### Patch Changes

- Regenerated against `@rozie/core@0.3.0`. A nullable attribute binding no longer renders the literal string `null` through the property-binding path. No API surface change.

## 0.4.0

### Minor Changes

- afa0a7e: The `virtual` prop is now **live-flippable at runtime**. Previously the TanStack windowing engine was constructed exactly once in `$onMount`, so a runtime `false→true` flip rendered a blank popup and a `true→false` flip left a live `ResizeObserver` (and stale windowing state) behind.

  `buildVirtualizer()`/`teardownVirtualizer()` now share the single construction site `$onMount` also calls, wired to a new lazy watch on `virtual`: flipping to `true` (re)builds the windowing engine (rAF-deferred so the windowed popup has mounted its scroll container first) and resets any expanded-group state; flipping to `false` tears it down immediately, disconnecting the `ResizeObserver` — fixing the leak. During the brief mid-flip frame (virtual on, engine not yet attached) the popup renders the un-windowed full option list rather than going blank.

  No prop/model/emit/slot/expose surface change — `virtual` already existed. A `virtual:false` combobox that never flips it, and a `virtual:true`-at-mount combobox that never flips it back, both render byte-identically to before.

## 0.3.0

### Minor Changes

- 564ed59: Per-group result cap with an expand-in-place "+N more" affordance — new
  `groupCap` prop + `#groupMore` slot.

  Set `groupCap` alongside `groups` to cap each native section to its first
  `groupCap` options; an overflowing section renders a keyboard-reachable
  "+N more" row after its capped options. Activating the row (Enter while it
  is the active-descendant, or a click) expands **that section only**, in
  place — the remaining options render inline and the row disappears. It never
  writes the `value` model or fires `change`; expansion is purely a reveal.
  `ArrowDown`/`ArrowUp` rove onto the more-row like any option and, once
  expanded, continue into the newly-revealed options — `aria-activedescendant`
  always resolves to a rendered row. Expansion state resets whenever the
  option set or the typed query changes.

  New slot `groupMore` (scope `{ group, hidden, expand }`) customizes the
  more-row's markup; the default fill renders `+{hidden} more`.

  `0`/absent (default) is uncapped and byte-identical to plain grouping.
  `groupCap` only applies to the standard (non-`virtual`) grouped render, same
  as `groups` itself.

- 99fee43: Added a `pinOpen(boolean)` imperative handle verb. While pinned, blurring the
  input (e.g. because a host sub-surface like an action flyout took real DOM
  focus) no longer collapses the result popup — `onBlur()` early-returns while
  pinned. `pinOpen(false)` only unpins; it does not itself close the popup or
  restore focus, which stays the host's responsibility.

  Additive and render-neutral: never calling `pinOpen` leaves behavior
  byte-identical to before this release.

### Patch Changes

- d3782ef: Three additive, render-neutral tokens (every fallback replicates today's
  rendered value, so a consumer who never sets these sees no change):
  - `--rozie-combobox-focus-border-color` — the input's `:focus` border color,
    decoupled from `--rozie-combobox-accent` (which also colors the selected
    option), so a host can neutralize the focus border independently.
  - `--rozie-combobox-input-underline` — a bottom-border longhand that
    survives the `:focus` `border-color` override, letting a host render a
    persistent bottom divider (blurred and focused) without a full border.
  - `--rozie-combobox-group-heading-margin-top` — top margin above each group
    heading, for separating the leading ungrouped block from the first
    labeled section.

  Landed alongside `@rozie-ui/command-palette`'s style polish, which drives
  these tokens from its panel scope for a clean, borderless, ring-free input.

- f3e1bdf: fix: keep the active option scrolled into view during keyboard navigation in non-virtual lists

  Arrow-key navigation in a plain (non-`virtual`) popup previously moved
  `activeIndex`/`aria-activedescendant` but never scrolled the option list
  container, so the active option could walk out of view in a long list
  taller than the popup's max-height (visible in `@rozie-ui/command-palette`'s
  longer command lists). `scrollActiveIntoView()` now also resolves the active
  option element and calls `scrollIntoView({ block: 'nearest' })` on it when
  not windowing. The `virtual` (windowed) path is unchanged — it still routes
  through the virtualizer's `scrollToIndex`.

## 0.2.0

### Minor Changes

- 55b41c5: Add first-class, opt-in option grouping to `Combobox`.

  **Native option grouping:** options gain an optional `group?: string` field,
  and a new ordered `groups` prop (`[{ id, label }]`) sets section order +
  heading text. When grouping is active, the popup listbox restructures into
  semantic `role="group"` blocks with `aria-label` headings — a new
  `#groupHeading` slot (scope `{ group }`) lets you customize heading
  rendering; the default renders `group.label`. A group id present on an
  option but absent from `groups` falls back to a section titled with the id
  itself, appended after the listed ones (first-appearance order); options
  with no `group` render in a single leading, unheaded section.

  Grouping is a **stable re-partition** of the filtered option list — within
  every section, options keep their filtered/scored order (never re-sorted).
  The keyboard model (`ArrowUp`/`ArrowDown`/`Home`/`End`/`Enter`,
  `aria-activedescendant`) is unchanged: it walks the same group-ordered flat
  sequence, so on-screen order always matches keyboard order, and headings are
  never a keyboard stop.

  **Leaving `groups` empty (and no option carrying `group`) is byte-identical
  to today's flat, ungrouped combobox** — grouping is strictly additive and
  opt-in; no behavior changes for existing consumers, including
  `@rozie-ui/command-palette` and `@rozie-ui/data-table`, which vendor this
  combobox but do not yet pass `groups`.

  Grouping is supported only in the standard (non-`virtual`) render;
  `groups` × `virtual` windowing is not yet supported. Per-group item caps
  ("+N more") and `@rozie-ui/command-palette` adoption of `groups` are planned
  follow-ons, not included here.

- 458db46: Add a `seedQuery(text)` imperative handle verb to `Combobox`.

  `seedQuery` sets the combobox's internal input text (and therefore the
  filtered option list, which reads the same state) without touching the
  `value` model or selection state, and without opening the popup or emitting
  `change`/`search`. It is deliberately **imperative-only** — combobox's sole
  `model: true` prop stays `value` (a second model would forfeit the Angular
  `ControlValueAccessor`, ROZ125).

  Obtain it through each framework's native ref mechanism, alongside the
  existing `focus` and `clear` verbs:

  ```js
  $refs.combobox.seedQuery("cherry pie");
  ```

  A small, additive prerequisite for `@rozie-ui/command-palette`'s planned
  levels/restore-on-pop feature (repopulating the input's text when a consumer
  navigates back to a prior level) — not itself a `@rozie-ui/command-palette`
  or `@rozie-ui/data-table` behavior change. **Fully additive and
  render-neutral:** with `seedQuery` never invoked, `Combobox`'s default render
  and every compiled leaf's emitted output are unchanged.
