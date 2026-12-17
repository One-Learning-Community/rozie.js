# @rozie/cli

## 0.14.1

### Patch Changes

- Updated dependencies [5ae2447]
  - @rozie/core@0.14.1
  - @rozie/runtime-react@0.11.5
  - @rozie/runtime-vue@0.11.4
  - @rozie/runtime-svelte@0.11.5
  - @rozie/runtime-solid@0.11.4
  - @rozie/runtime-lit@0.11.5

## 0.14.0

### Minor Changes

- 0bbc45b: Solid components can opt into `solid: { styleTarget: 'root' }`, which puts each component's styles in the root node its elements render in. By default a Solid component's CSS goes into `document.head`, so a component mounted inside a shadow root is unstyled and its rules leak onto the host page. In root mode a shadow root gets an adopted stylesheet shared by every shadow root the component appears in (or a `<style>` inside the shadow root where constructable stylesheets are missing), and the light DOM keeps the usual head `<style>`. Components keep the same cascade order between them as in head mode, the styles are attached before the component's own `$onMount`, flat `:root { }` rules still go to `document.head`, and `r-portal` elements and slot content rendered elsewhere are styled where they land. A component whose template renders no HTML element of its own keeps head injection.

  The option is available on `compile()` (`solid: { styleTarget }`), `@rozie/unplugin` and `@rozie/babel-plugin` (`solid: { styleTarget }`), and the CLI (`--solid-style-target head|root` on `build` and `watch`). A malformed value in the plugins fails at construction with `ROZ406`. `@rozie/runtime-solid` gains the `__rozieRegisterStyle` and `__rozieStyleSink` helpers the compiler emits in root mode.

  Output without the option, or with `'head'`, is unchanged.

- 27482a6: You can now stop Rozie writing `<Name>.d.rozie.ts` type sidecars next to your `.rozie` files. In the bundler plugin pass `Rozie({ target, sidecar: false })`: nothing is written at build start or on Vite hot updates, for any bundler, and sidecars that already exist are left as they are. In the CLI, `rozie build --no-sidecar` and `rozie watch --no-sidecar` skip the `.d.rozie.ts` file for every target while React's `.d.ts` is still written (`--no-types` still drops both). A `sidecar` value that is not a boolean fails at config load with `ROZ405`.

  Leaving the option or flag out changes nothing. Angular is unaffected: it never writes a sidecar, and it still removes stale ones even with `sidecar: false`. The `--no-types` help text now says it also skips the `.d.rozie.ts` sidecar.

### Patch Changes

- Updated dependencies [60d94f3]
- Updated dependencies [0bbc45b]
- Updated dependencies [576faae]
  - @rozie/core@0.14.0
  - @rozie/runtime-solid@0.11.3
  - @rozie/runtime-react@0.11.4
  - @rozie/runtime-vue@0.11.3
  - @rozie/runtime-svelte@0.11.4
  - @rozie/runtime-lit@0.11.4

## 0.13.1

### Patch Changes

- Updated dependencies [5f8b968]
- Updated dependencies [7b9f733]
  - @rozie/core@0.13.1

## 0.13.0

### Minor Changes

- 83f05e5: New Angular compile option `angular.cssSideEffectImports` (`'keep'` by default, or `'omit'`). With `'omit'`, bare `import '<spec>.css'` side-effect imports in a component's `<script>` are left out of the Angular output. It is meant for published Angular libraries: Angular's webpack builders (`@angular-devkit/build-angular:browser`, which Karma uses) can't compile a `.css` imported from a library's TypeScript, so a library compiles with `'omit'` and documents that apps add the sheets to their global styles. Imports with bindings or a query (`?url`, `?inline`) and non-`.css` specifiers are never touched, and a comment on a dropped import moves to the nearest kept import. The default emits every import as written, so nothing changes unless you set the option. The option is available through the `compile()` API only; there is no CLI or unplugin flag yet.
- e5f909e: Lifecycle return fixes for `$onMount` and `$onUpdate`.
  - `$onMount(() => subscribe())` and other expression-bodied `$onMount` callbacks now behave exactly like `$onMount(() => { return subscribe() })` on all six targets. The expression runs once at mount, and its value becomes the cleanup if it is a function. Before, only Svelte registered it. React, Vue and Angular dropped the value. Solid and Lit called `$onMount(() => someFn)` as `someFn()` at mount, and Lit crashed at mount on `$onMount(() => undefined)`. `$onMount(() => 42)` and `$onMount(() => null)` now get the ROZ108 warning, as the block form does.
  - Behavior change for React and Svelte: a function returned from `$onUpdate` is no longer run as a cleanup. `$onUpdate` has no cleanup on any target, which is how Vue's `onUpdated` works. A returned call such as `return track()` still runs on every update; only its result is ignored. Returning a function literal from `$onUpdate` now produces a new ROZ164 warning. To tear something down, return the cleanup from `$onMount` or use `$onUnmount`.
  - Solid and Lit: `$onUpdate(() => off)` no longer calls `off` on every update. Lit no longer registers `$onUpdate(() => () => teardown())` as a disconnect cleanup.

### Patch Changes

- Updated dependencies [83f05e5]
- Updated dependencies [e5f909e]
- Updated dependencies [309f7fd]
- Updated dependencies [ebabb95]
  - @rozie/core@0.13.0
  - @rozie/runtime-lit@0.11.3

## 0.12.2

### Patch Changes

- 3099480: Compiler fixes for portal slots and `$onMount` cleanups.
  - A computed `$portals[expr]` key is now a compile error (ROZ106). It could not be resolved statically and produced broken output.
  - A non-function value returned from `$onMount` is no longer treated as a cleanup on any of the six targets. Before, a returned object or number could be called as a function when the component unmounted.
  - Behavior change for Vue, Angular and Lit: a function returned from `$onMount` (for example `return subscribe()`) is now registered as the cleanup behind a `typeof` check. Previously those three targets ignored it and the compiler emitted a ROZ108 warning. The warning no longer appears for that shape, and the cleanup now runs on unmount.
  - React: an `$onUnmount` that follows an `$onMount` with a returned cleanup is no longer folded into that `$onMount`'s effect. It used to be emitted twice, once as unreachable code after the `return`, which shifted the hooks after it. A returned expression such as `return subscribe()` is also no longer evaluated a second time at unmount: the value from setup is the cleanup.
  - Lit: `$onMount(() => { const off = subscribe(); return off })` no longer crashes at mount (the cleanup used to be read before `off` was declared). A cleanup after an early `return;` is no longer registered when the early return was taken, and when a setup local is renamed to avoid a reserved name (`id` becomes `id$local`), the cleanup now uses the renamed local too.
  - Angular: a `$props` read inside a nested callback now reads the prop when the callback runs. Before, it used the value captured when the surrounding setup code ran.
  - Angular: because that read is now live, TypeScript no longer carries a narrowing from the outer code (for example `if ($props.x)`) into the nested callback. Copy the value into a local if you need the narrowing there.
  - Angular and Solid: when a portal view's teardown throws, the remaining portal views are still torn down, and the throwing one is torn down once.

- Updated dependencies [3099480]
  - @rozie/core@0.12.2

## 0.12.1

### Patch Changes

- Updated dependencies [2696baa]
- Updated dependencies [27e63f2]
- Updated dependencies [4373be2]
- Updated dependencies [27e63f2]
- Updated dependencies [2696baa]
  - @rozie/core@0.12.1
  - @rozie/runtime-react@0.11.3
  - @rozie/runtime-svelte@0.11.3

## 0.12.0

### Patch Changes

- Updated dependencies [79a1c7a]
- Updated dependencies [79a1c7a]
- Updated dependencies [79a1c7a]
  - @rozie/core@0.12.0

## 0.11.2

### Patch Changes

- Updated dependencies [7d377b0]
- Updated dependencies [7d377b0]
- Updated dependencies [7d377b0]
- Updated dependencies [7d377b0]
- Updated dependencies [009a8a7]
- Updated dependencies [060208b]
  - @rozie/core@0.11.2
  - @rozie/runtime-react@0.11.2
  - @rozie/runtime-vue@0.11.2
  - @rozie/runtime-svelte@0.11.2
  - @rozie/runtime-solid@0.11.2
  - @rozie/runtime-lit@0.11.2

## 0.11.1

### Patch Changes

- Updated dependencies [251c877]
- Updated dependencies [45e7ba8]
- Updated dependencies [5d66b19]
- Updated dependencies [94e5044]
- Updated dependencies [2efcbfa]
- Updated dependencies [2f28ff1]
- Updated dependencies [b59da2a]
- Updated dependencies [148ef09]
- Updated dependencies [5d5d4ee]
  - @rozie/core@0.11.1
  - @rozie/runtime-react@0.11.1
  - @rozie/runtime-vue@0.11.1
  - @rozie/runtime-svelte@0.11.1
  - @rozie/runtime-solid@0.11.1
  - @rozie/runtime-lit@0.11.1

## 0.11.0

### Patch Changes

- affd555: Three React fixes:
  - `$emit` now calls the consumer's current handler. A `<script>` `$emit`, or an inline `$emit` in a `<listeners>` entry, read the handler prop from the render that created the calling function, so a function that outlives its render (handed to a third-party library from `$watch` or `$onMount`, or a document listener subscribed once) kept calling an old handler: a handler added or replaced after mount was never called, and an inline consumer arrow saw stale state. The other five targets already called the current handler. `$emit('x', …)` now reads `onX` through a ref updated on every render.
  - A static `key="x"` attribute is kept, on a component and on a native element. It was dropped from the React output. A bound `:key="'x'"` already worked on a component; on a native element outside an `r-for`, React output still drops a bound `:key` (unchanged by this release), so use a static `key` there.
  - The branches of an `r-if` / `r-else-if` / `r-else` chain (and of an `r-match`) remount when they switch. When two branches rendered the same component or the same native tag, React reused one instance across the switch, so it carried over: a component's state (two `<DataTable>` branches shared one table, with its page, sort, filter and selection), and for native elements the DOM node itself — an `<input>` kept its typed value and focus, and a CSS transition or animation did not restart. The other five targets remount. Such branches now get distinct keys (`rozie-if-<chain>-<branch>`), unless the author gave a `key`; inside an unkeyed `r-for` the key also carries the row index, so a switch in one row remounts only that row. A lone `r-if`, and chains whose branches are different tags, are unchanged. Hand-written React JSX (`cond ? <X /> : <X />`) still shares one instance by React's rules; give each a different `key`.

- Updated dependencies [652573b]
- Updated dependencies [86f7c3e]
- Updated dependencies [9c0f451]
- Updated dependencies [4652f93]
- Updated dependencies [affd555]
- Updated dependencies [7c26db9]
  - @rozie/core@0.11.0
  - @rozie/runtime-react@0.11.0
  - @rozie/runtime-vue@0.11.0
  - @rozie/runtime-svelte@0.11.0
  - @rozie/runtime-solid@0.11.0
  - @rozie/runtime-lit@0.11.0

## 0.10.3

### Patch Changes

- Updated dependencies [54962c5]
- Updated dependencies [a46443a]
  - @rozie/core@0.10.3
  - @rozie/runtime-lit@0.10.3
  - @rozie/runtime-react@0.10.3
  - @rozie/runtime-vue@0.10.3
  - @rozie/runtime-svelte@0.10.3
  - @rozie/runtime-solid@0.10.3

## 0.10.2

### Patch Changes

- Updated dependencies [a60b6f6]
  - @rozie/core@0.10.2
  - @rozie/runtime-react@0.10.2
  - @rozie/runtime-svelte@0.10.2
  - @rozie/runtime-solid@0.10.2
  - @rozie/runtime-vue@0.10.2
  - @rozie/runtime-lit@0.10.2

## 0.10.1

### Patch Changes

- Updated dependencies [b52bd14]
- Updated dependencies [05cb9db]
  - @rozie/core@0.10.1
  - @rozie/runtime-react@0.10.1
  - @rozie/runtime-vue@0.10.1
  - @rozie/runtime-svelte@0.10.1
  - @rozie/runtime-solid@0.10.1
  - @rozie/runtime-lit@0.10.1

## 0.10.0

### Patch Changes

- Updated dependencies [cf49212]
  - @rozie/core@0.10.0
  - @rozie/runtime-react@0.10.0
  - @rozie/runtime-vue@0.10.0
  - @rozie/runtime-svelte@0.10.0
  - @rozie/runtime-solid@0.10.0
  - @rozie/runtime-lit@0.10.0

## 0.9.1

### Patch Changes

- Updated dependencies [9c24bba]
  - @rozie/core@0.9.1
  - @rozie/runtime-react@0.9.1
  - @rozie/runtime-vue@0.9.1
  - @rozie/runtime-svelte@0.9.1
  - @rozie/runtime-solid@0.9.1
  - @rozie/runtime-lit@0.9.1

## 0.9.0

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- Updated dependencies [36aea25]
- Updated dependencies [c362398]
  - @rozie/core@0.9.0
  - @rozie/runtime-lit@0.9.0
  - @rozie/runtime-react@0.9.0
  - @rozie/runtime-solid@0.9.0
  - @rozie/runtime-svelte@0.9.0
  - @rozie/runtime-vue@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [a9d67cb]
- Updated dependencies [a9d67cb]
- Updated dependencies [a9d67cb]
- Updated dependencies [a9d67cb]
- Updated dependencies [5abc36f]
- Updated dependencies [a9d67cb]
- Updated dependencies [a9d67cb]
- Updated dependencies [a9d67cb]
- Updated dependencies [a9d67cb]
  - @rozie/core@0.8.0
  - @rozie/runtime-lit@0.8.0
  - @rozie/runtime-react@0.8.0
  - @rozie/runtime-vue@0.8.0
  - @rozie/runtime-svelte@0.8.0
  - @rozie/runtime-solid@0.8.0

## 0.7.5

### Patch Changes

- 4f2148d: Fixed a Solid-target compile bug: a component root with an owned `class`/`style` AND a
  directly-bound native listener compiled the R6 all-fire listener merge over the WHOLE
  pass-through props bucket, letting a consumer's own `class`/`style` silently overwrite the
  component's. The Solid emitter now filters that merge down to just its listener keys
  (`@rozie/runtime-solid`'s new `pickListeners`). Recompile any `.rozie` file targeting Solid to
  pick up the fix.
- Updated dependencies [4f2148d]
- Updated dependencies [4f2148d]
- Updated dependencies [4f2148d]
  - @rozie/core@0.7.5
  - @rozie/runtime-solid@0.7.5
  - @rozie/runtime-react@0.7.5
  - @rozie/runtime-vue@0.7.5
  - @rozie/runtime-svelte@0.7.5
  - @rozie/runtime-lit@0.7.5

## 0.7.4

### Patch Changes

- Updated dependencies [b084200]
  - @rozie/core@0.7.4
  - @rozie/runtime-react@0.7.4
  - @rozie/runtime-vue@0.7.4
  - @rozie/runtime-svelte@0.7.4
  - @rozie/runtime-solid@0.7.4
  - @rozie/runtime-lit@0.7.4

## 0.7.3

### Patch Changes

- Updated dependencies [8dbc866]
  - @rozie/core@0.7.3
  - @rozie/runtime-react@0.7.3
  - @rozie/runtime-vue@0.7.3
  - @rozie/runtime-svelte@0.7.3
  - @rozie/runtime-solid@0.7.3
  - @rozie/runtime-lit@0.7.3

## 0.7.2

### Patch Changes

- Updated dependencies [877dbdf]
  - @rozie/core@0.7.2
  - @rozie/runtime-react@0.7.2
  - @rozie/runtime-vue@0.7.2
  - @rozie/runtime-svelte@0.7.2
  - @rozie/runtime-solid@0.7.2
  - @rozie/runtime-lit@0.7.2

## 0.7.1

### Patch Changes

- Updated dependencies [287dbf2]
  - @rozie/core@0.7.1
  - @rozie/runtime-react@0.7.1
  - @rozie/runtime-vue@0.7.1
  - @rozie/runtime-svelte@0.7.1
  - @rozie/runtime-solid@0.7.1
  - @rozie/runtime-lit@0.7.1

## 0.7.0

### Patch Changes

- Updated dependencies [dcc3336]
- Updated dependencies [843ab40]
- Updated dependencies [0368a7c]
- Updated dependencies [4b8a209]
- Updated dependencies [ba42bc2]
- Updated dependencies [6274a5f]
- Updated dependencies [4888105]
- Updated dependencies [4a2de54]
- Updated dependencies [6943820]
- Updated dependencies [eebbe66]
  - @rozie/runtime-lit@0.7.0
  - @rozie/core@0.7.0
  - @rozie/runtime-react@0.7.0
  - @rozie/runtime-vue@0.7.0
  - @rozie/runtime-svelte@0.7.0
  - @rozie/runtime-solid@0.7.0

## 0.6.0

### Minor Changes

- 970c6cc: Producer-side dynamic slot names: a `.rozie` producer can now declare a slot whose
  name is computed at runtime — `<slot :name="`cell-${column.key}`">` — and consumers
  fill the resulting family with ordinary static named fills (`#cell-status`,
  `#cell-score`) that carry real, narrowed param types. All six targets (React, Vue,
  Svelte, Angular, Solid, Lit) support this. Lit additionally gains a `rozieSlots`
  record property (`Record<string, (scope) => unknown>`), closing the last remaining
  gap in slot support across the six targets; its pre-existing
  `data-rozie-params` / `observeRozieSlotCtx` light-DOM path is retained unchanged for
  the cases that don't need the record.

  (The six `@rozie/target-*` emitter packages are private workspace packages, never
  published on their own — `@rozie/core`'s emitters are what's inlined into every
  public entry point that compiles `.rozie` source: this CLI, the unplugin build-tool
  adapter, and the Babel plugin. All six targets' emit output changes with this
  release regardless of which entry point you compile through; the version bump lives
  on the public packages that actually ship it.)

  **Breaking (semantic, `<slot>` authoring only): `:name` is now reserved on
  `<slot>`.** Following Vue's own `<slot>` semantics, a bound `:name` attribute means
  "this slot's name is computed at runtime" — it no longer contributes an ordinary
  scope-param value. Concretely: if you previously wrote

  ```rozie
  <slot :name="somePresentationalValue">...</slot>
  ```

  intending `name` to be a normal scope param a consumer could destructure
  (`#mySlot="{ name }"`), that `name` param will no longer appear in the consumer's
  scope object — `:name`'s value is now read as the slot's dynamic name instead. If you
  hit this, rename the scope param to anything other than `name`
  (e.g. `:label="..."` or `:itemName="..."`). The compiler will not silently accept the
  old meaning: a `<slot :name="...">` that also declares a scope param literally named
  `name` is a hard compile error, **ROZ091**
  (`<slot :name="..."> also declares a scope param named 'name' — 'name' is reserved on
<slot> as of Phase 79 and can no longer be used as a scope-param key`).

  We audited every `.rozie` file across this repo (toolchain examples, all shipped
  `@rozie-ui` components, and every internal regression fixture) for this exact
  pattern. The blast radius is four internal regression fixtures — no shipped
  `@rozie-ui` component and no `examples/` file declares a `name` scope param on a
  `<slot>`. (One other repo-wide `:name` hit is on an `<input>` element, an unrelated
  and unaffected binding.) We're not aware of any external usage of this pattern, but
  because we can't audit code outside this repo, this ships as a **minor**, not a
  patch, specifically so it's visible in your changelog if you're bound to a caret
  range on any of these packages.

  We chose minor over major because the toolchain is still pre-1.0 (semver's "anything
  may change" allowance applies), the internal blast radius is small and already
  fixed, and no shipped component is affected — but the note above exists precisely so
  an external author who never saw this phase's internal audit still gets the warning.

  Three smaller related changes ship in the same wave:
  - **Non-identifier slot names are now legal on all six targets.** A slot named
    `cell-total` (not a valid JS identifier) used to fail to compile on some targets;
    it now compiles cleanly everywhere and routes through the same record-property
    mechanism as dynamic names. As a consequence, **ROZ127** (a slot name colliding
    with a prop name) has returned to its original, single documented meaning — it no
    longer also fires for non-identifier names, which was never its intent.
  - **A `<props>` key that collides with a target's slot-record property name
    (`slots`, `snippets`, `templates`, or `rozieSlots`) is now a hard compile error**
    with a rename hint (**ROZ095**) — previously the emitted component would have
    silently declared that identifier twice.
  - Two more new diagnostics round out the feature: **ROZ090** (a `<slot>` can't carry
    both a static `name=` and a bound `:name` at once) and **ROZ096** (a bound `:name`
    expression that fails to parse as JavaScript is now a compile error, never a
    silent `undefined` fallback).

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

### Patch Changes

- Updated dependencies [970c6cc]
- Updated dependencies [ae824bd]
  - @rozie/core@0.6.0
  - @rozie/runtime-react@0.6.0
  - @rozie/runtime-vue@0.6.0
  - @rozie/runtime-svelte@0.6.0
  - @rozie/runtime-solid@0.6.0
  - @rozie/runtime-lit@0.6.0

## 0.5.3

### Patch Changes

- 003ed52: Angular target: consumer-side event bindings on composed component tags now resolve against the callee's declared `$emit` list, which the compiler threads onto the component-tag IR. Resolution is exact match first, then canonical match in first-declaration order, with literal passthrough when the child component never resolved. A resolved match lowers through the same public-name computation the callee's own output-declaration side uses, so the two seams cannot drift apart. This changes the compiled `(output)` binding names on component composition for direct `.rozie` compiler users and correctly serves BOTH authoring conventions at once: camel-authored emits (`$emit('rangeComplete')`, unaliased — the listener previously compiled to a dead hyphenated binding that never fired) and kebab-authored emits (`$emit('sort-change')`, aliased, the data-table / rete / command-palette convention — the public name stays the raw hyphenated string instead of being wrongly camelized).
- 003ed52: Lit target: multi-word `$emit()` names are now dispatched kebab-cased, so they actually reach the consumer's listener. Compiling a component that calls `$emit('regionIn', payload)` previously emitted `dispatchEvent(new CustomEvent('regionIn', …))` — the raw camelCase source name — while the consumer's `@region-in="…"` template binding compiled to a hyphenated `addEventListener('region-in', …)`. `addEventListener` is case-sensitive, so a multi-word emit never fired its listener; single-word names were immune by construction, which is why this went unnoticed. Both `$emit` lowering sites (script-statement position and template/listener-expression position) now kebab-case the dispatched event name using the same algorithm the Lit two-way model event path already used, so the dispatch side and the model path cannot drift apart.
- React, Svelte, and Solid targets: a kebab-spelled `aria-*`/`data-*` attribute bound on a composed component tag (`:aria-label="expr"` or plain `aria-label="str"`) now resolves against the callee's declared prop names and reaches the declared camelCase prop (`ariaLabel`), matching the behavior Angular, Lit, and Vue already had. Genuine passthrough attributes — no declared match, or a callee the compiler could not resolve — keep the existing hyphen-preserving behavior, and native DOM elements are unaffected.
- New cross-target event-name diagnostics closing the last two silent failure modes in the event-name contract: (1) ROZ997 — a component that declares two `$emit` event names differing only by kebab/camel/snake word-separator spelling (`sort-change` / `sortChange` / `sort_change`) is now a hard compile error. Such a component always compiled to broken output — React and Solid declare the same `on…` callback field twice on one props interface (a TS2300 for every strict-TS consumer) and collapse both emits onto one callback at runtime, while a kebab/camel pair also declares duplicate Angular `output()` class fields (invalid TypeScript) and colliding Lit dispatch names — so rejecting it is a fix, not a tightening; settle on one spelling. (2) ROZ998 — a listener bound on a composed component tag that names an event the resolved child does not declare (neither exactly nor by kebab/camel equivalence) now warns, with a did-you-mean suggestion and the child's declared event list. Native DOM events stay silent (`@click` on a component tag is legitimate — a ~95-name allowlist sourced from the MDN / UI Events event references), as do the Rozie runtime's own `keynav-*` events. A child the compiler could not resolve stays silent, exactly as before.
- Updated dependencies [003ed52]
- Updated dependencies [003ed52]
  - @rozie/core@0.5.3
  - @rozie/runtime-react@0.5.3
  - @rozie/runtime-vue@0.5.3
  - @rozie/runtime-svelte@0.5.3
  - @rozie/runtime-solid@0.5.3
  - @rozie/runtime-lit@0.5.3

## 0.5.2

### Patch Changes

- Vue emitter: `$watch` now compiles to `watch(getter, cb, { flush: 'post' })` (and `{ immediate: true, flush: 'post' }` for eager watchers) instead of Vue's default pre-flush timing. This aligns Vue watcher timing with the other five targets' post-render primitives (React `useEffect`, Solid `createEffect`, Angular `effect()`, Svelte `$effect`, Lit `updated()`) and structurally closes the pre-flush re-entrancy class where a portal fill's nested `render()` could synchronously flush a still-pending sibling watcher into an engine mid-update ("Calls to EditorView.update are not allowed while an update is in progress"). Also fixes the pre-flush `$refs`-read-too-early class (watcher callbacks now observe the updated DOM). The `immediate` initial fire remains synchronous at registration — the documented "immediate lands before `$onMount` on vue" contract is unchanged. Rides via the bundled `@rozie/target-vue`.
  - @rozie/core@0.5.2
  - @rozie/runtime-react@0.5.2
  - @rozie/runtime-vue@0.5.2
  - @rozie/runtime-svelte@0.5.2
  - @rozie/runtime-solid@0.5.2
  - @rozie/runtime-lit@0.5.2

## 0.5.1

### Patch Changes

- Solid emitter fix: `@event` handlers now correctly rewrite a destructured reactive-portal slot-scope parameter. A component consuming a slot scope shape like `#linkEditor="{ setLink, unsetLink, close }"` and wiring `@click="unsetLink()"` previously emitted a bare, un-rewritten `unsetLink` identifier on the Solid target — a runtime `ReferenceError`, since `unsetLink` is only in scope as a property of the slot-scope render-prop argument, not as a free variable. Every other Solid attribute-expression path (bindings, interpolations, spreads) already rewrote such a parameter to the scope accessor; event handlers were the one code path that did not.

  `@rozie/cli`, `@rozie/unplugin`, and `@rozie/babel-plugin` all bundle `@rozie/core`'s compiler and therefore carry this fix too, even though none of their own source changed.

- Updated dependencies
- Updated dependencies
  - @rozie/runtime-react@0.5.1
  - @rozie/runtime-vue@0.5.1
  - @rozie/runtime-svelte@0.5.1
  - @rozie/runtime-solid@0.5.1
  - @rozie/runtime-lit@0.5.1
  - @rozie/core@0.5.1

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
  - @rozie/core@0.5.0
  - @rozie/runtime-lit@0.5.0
  - @rozie/runtime-react@0.5.0
  - @rozie/runtime-vue@0.5.0
  - @rozie/runtime-svelte@0.5.0
  - @rozie/runtime-solid@0.5.0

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
  - @rozie/core@0.4.0
  - @rozie/runtime-react@0.4.0
  - @rozie/runtime-vue@0.4.0
  - @rozie/runtime-svelte@0.4.0
  - @rozie/runtime-solid@0.4.0
  - @rozie/runtime-lit@0.4.0

## 0.3.2

### Patch Changes

- Republish for `@rozie/core@0.3.2` — the React `$onMount` staleness seams and the React/Solid component-tag prop-delivery seams. `@rozie/cli` bundles `@rozie/core` and the private `@rozie/target-*` emitters, so a stale CLI ships stale emitters; there is no independent change of its own in this release.
- @rozie/core@0.3.2

## 0.3.1

### Patch Changes

- Compiles through `@rozie/core@0.3.1`: fixes the 0.3.0 slot-param-callable regression (script-function slot params — `toggle`, `retry`, `setFilter`, … — type callable again in the public `.d.ts`; `r-for` loop vars correctly stay `unknown`), narrows the Lit `key` strip to the binding form (a static `key="…"` renders again), Lit derived-`$watch` `Object.is` NaN parity with React, Lit `:class` nullish-drop parity with React/Vue, and the new `ROZ209` `$emit`-name charset validator. The target emitters are bundled into `@rozie/core` and inlined here, so every `rozie build`/`rozie dev` invocation emits the corrected output for every target.
- Updated dependencies
  - @rozie/core@0.3.1

## 0.3.0

### Minor Changes

- Compiles through `@rozie/core@0.3.0`: adds the `$memo(fn, keyFn)` primitive plus its `ROZ146` misuse diagnostic, the `ROZ147` Lit inherited-DOM-property validator, `ROZ144` retirement (array-form `:style` now uniformly supported), the `ROZ207`/`ROZ208` narrowing plus their per-target reactive/sigil lowering, Lit slot scope-param type synthesis, the Angular `?url` import rewrite for `new URL(lit, import.meta.url)`, boundary-comment/splice-seam dedups, and this series' 8 emitter seam fixes (react/solid emit-handler fallthrough, react `autocorrect` + solid `spellcheck` attribute mapping, lit nullish-attribute-drop + `r-for` key leak, react/lit derived-getter `$watch` dep correctness, react `.d.ts` unresolved slot-param typing, angular nullish-attribute-drop). The target emitters are bundled into `@rozie/core` and inlined here, so every `rozie build`/`rozie dev` invocation emits the corrected output for every target.
- Updated dependencies
  - @rozie/core@0.3.0
  - @rozie/runtime-lit@0.2.2
  - @rozie/runtime-react@0.2.2
  - @rozie/runtime-vue@0.2.1
  - @rozie/runtime-svelte@0.2.2
  - @rozie/runtime-solid@0.2.2

## 0.2.1

### Patch Changes

- c279a7e: Fix the `@rozie/target-lit` emitter's `$attrs` auto-fallthrough skip-list to always exclude the reserved `data-rozie-ref` attribute (compiler bookkeeping, never a consumer prop). Without this fix, a parent-assigned `ref=` on a compiled Lit component's own host tag could clobber that component's own internal `data-rozie-ref` markers via attribute fallthrough re-application. The Lit emitter is bundled into `@rozie/core` (and therefore inlined into `@rozie/cli`, `@rozie/unplugin`, and `@rozie/babel-plugin`, all of which compile `.rozie` through core) — this patch corrects the emitted Lit output for every consumer compiling through any of those entry points.
- Updated dependencies [c279a7e]
- Updated dependencies [c279a7e]
  - @rozie/core@0.2.1
  - @rozie/runtime-lit@0.2.1
  - @rozie/runtime-react@0.2.1
  - @rozie/runtime-vue@0.2.1
  - @rozie/runtime-svelte@0.2.1
  - @rozie/runtime-solid@0.2.1

## 0.2.0

### Patch Changes

- Updated dependencies [364f4c5]
  - @rozie/core@0.2.0
  - @rozie/runtime-svelte@0.2.0
  - @rozie/runtime-lit@0.2.0
  - @rozie/runtime-react@0.2.0
  - @rozie/runtime-vue@0.2.0
  - @rozie/runtime-solid@0.2.0
