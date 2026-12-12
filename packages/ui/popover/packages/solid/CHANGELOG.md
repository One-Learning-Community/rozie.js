# @rozie-ui/popover-solid

## 0.3.6

### Patch Changes

- 640a0c2: Regenerated with the compiler fix for `$onMount` cleanups. A value returned from an `$onMount` setup is now registered as a cleanup only when it is a function; before, any truthy value was registered and then called at unmount. Public API is unchanged.

## 0.3.5

### Patch Changes

- 79a1c7a: Regenerated with the compiler's whitespace fixes. The generated source keeps a line break after an `r-if` element, which the framework drops when it renders, so the rendered output is unchanged. No API change.

## 0.3.4

### Patch Changes

- Updated dependencies [affd555]
  - @rozie/runtime-solid@0.11.0

## 0.3.3

### Patch Changes

- cf49212: Regenerated with the compiler fixes found while building `@rozie-ui/select`. Depending on the target and the component:
  - Angular: a two-way (`model: true`) prop is now controlled while the consumer binds a value — a write by the component only emits `<name>Change`, so a consumer that refuses the change keeps the control on its value. The prop keeps its `ModelSignal` type. `$onUpdate` hooks now run (after every render); they never ran before. An output named like a native bubbling event (`change`, `submit`, `reset`, `select`) no longer also delivers the native event to a consumer's binding.
  - Vue: a two-way prop bound one-way (`:value` without `v-model`) is now controlled too: the component's write emits `update:value` and the control keeps the consumer's value.
  - React: an `$expose` verb now runs in `flushSync`, so calls made in one tick each see what the call before left; primitive script constants are plain `const`s; a body statement no longer reads a binding declared after it on the first render.
  - Svelte, Solid: a `$watch` now sees a `$data` write made in `$onMount`.
  - Lit: a `$watch` whose getter reads both props and `$data` re-runs when only the prop changes; duplicated comments in lifecycle bodies are gone.
  - @rozie/runtime-solid@0.10.0

## 0.3.2

### Patch Changes

- 024ef2c: The floating panel no longer carries `aria-modal` unless it is a dialog. `aria-modal` is only valid on `role="dialog"` / `alertdialog`, yet every panel rendered `aria-modal="false"`, including the default role-neutral click popover (also when `bare`, hosting your own `role="dialog"` content) and `role="tooltip"` panels, which axe reports as `aria-allowed-attr`. The attribute is now omitted there. With `modal` set, the panel still renders `role="dialog"` and `aria-modal="true"`.
- d8de713: A popover placed to the side of its anchor (`left*` / `right*`) now stays inside the viewport on a narrow screen: when neither side has room it falls back to below or above the anchor, and when nothing fits it slides back into view. It used to stay on the side that overflowed least, cut off by the viewport edge; on a 390px-wide screen a `right-start` panel could end with its right edge past 500px. `top*` / `bottom*` placements are positioned exactly as before.

  The panel is never wider than the area it is positioned in. Popover measures that width while it tracks the anchor and publishes it on the panel as `--rozie-popover-available-width`; the built-in `max-width` is the smaller of that and `--rozie-popover-max-width`, and a `bare` panel's own content can use the property for its own cap. `disableShift` turns the measured limit off along with the shift, and the property is removed from the panel whenever positioning stops (the popover closes, or `disablePositioning` turns on), so a stale measurement never caps a panel that is no longer tracked. Turning `disablePositioning` on while the popover is open now also removes the inline `left` / `top` (and an inline `position: fixed` or `matchWidth` width) that positioning had written, which used to beat the static layout and leave the in-flow panel at its old floating coordinates.

  The panel is now `box-sizing: border-box`, so the `max-width` cap includes its padding and border (a default panel with long content was 26px wider than the cap, wider than a narrow viewport), and a `matchWidth` panel with its own chrome matches the anchor's width exactly.
  - @rozie/runtime-solid@0.9.1

## 0.3.1

### Patch Changes

- 36d4469: `onChange` is now typed `never` with a @deprecated note pointing at `onOpenChange`; it used to type-check as the native change handler and never fire. The `change` event was removed in 0.3.0, but `PopoverProps` extends the root `<div>`'s HTML attributes, so `<Popover onChange={…}>` still compiled as the DOM `change` handler. React and Solid now reject it with the note, and so does Svelte for `onchange` (use `bind:open`). Vue, Angular and Lit are unchanged; they get a version bump only.
- 36d4469: `idBase` now defaults to `''`, and each popover generates a unique id base after mount (`rozie-popover-<n>`). Every popover left at the default used to get the panel id `rozie-popover-panel`, so two open popovers shared an id and the anchor's `aria-controls` / `aria-describedby` could point at the wrong panel. An explicit `idBase` is used as before, and the `anchor` slot's `panelId` follows the generated id.

  The README and docs now explain that the root is `display: contents`: a `class` or `style` you pass reaches it, but only inherited properties (color, font, the `--rozie-popover-*` tokens) take effect there. To place a popover in a flex row or grid, wrap it in your own element.

  Lit: a popover that re-rendered before its first open (for example after a prop change) could open unpositioned, in normal flow instead of floating at the anchor, because positioning started before the panel had rendered. Positioning now waits for the panel.

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- Updated dependencies [c362398]
  - @rozie/runtime-solid@0.9.0

## 0.3.0

### Minor Changes

- a9d67cb: Add a `reference` prop for positioning the popover against an external or virtual element.

  Before this, `Popover` could only measure its own anchor wrapper, which holds whatever you project into the `anchor` slot. It could not open next to an element that another component renders, such as a calendar event element. The workaround was a `position: fixed` wrapper sized to that element's rect. Now you can pass the element directly:
  - **`reference`** (`Element | Object`, default `null`) takes either a DOM Element or a Floating UI [virtual element](https://floating-ui.com/docs/virtual-elements), which is any object with `getBoundingClientRect()` plus an optional `contextElement`. Use a virtual element to open at a pointer position.
  - **Positioning:** the panel is positioned and tracked against the reference with Floating UI's `autoUpdate`. Changing `reference` while the popover is open repositions it against the new reference.
  - **Dismissal:** a click on (or inside) a referenced Element does not count as an outside click, so a toggle on that element closes the panel instead of dismissing it and reopening it. A virtual element adds no inside region. Escape dismissal is unchanged.
  - **ARIA:** with `reference`, you own the trigger ARIA (`aria-haspopup` / `aria-expanded` / `aria-controls`) on your own element. Pair it with `trigger="manual"` and a two-way-bound `open`.
  - **Stable value:** pass the same element or object across renders. A new object on every render restarts tracking.

  The click-outside listener now receives the DOM event on every framework.

  `reference` is additive: it defaults to `null`, which keeps the built-in anchor and behaves exactly as before. (This popover release does carry one breaking change, the removal of the `change` event; see its own entry.)

- a9d67cb: **Breaking: the `change` event is removed.** Use the `open` model's own change event, which carries the same boolean and fires at the same moments:

  | Target        | Before     | Now                                |
  | ------------- | ---------- | ---------------------------------- |
  | Vue           | `@change`  | `@update:open` (or `v-model:open`) |
  | React / Solid | `onChange` | `onOpenChange`                     |
  | Svelte        | `onchange` | `bind:open`                        |
  | Angular       | `(change)` | `(openChange)` (or `[(open)]`)     |
  | Lit           | `change`   | `open-change`                      |

  On Angular and Lit, `change` collided with the native `change` event that bubbles out of any input inside the panel. Angular `(change)` handlers also received those DOM events, and Lit `change` listeners got plain `Event`s where the type promised `CustomEvent<boolean>`.

  Fixes and additions from the pre-release audit:
  - **Panel id:** the panel id is no longer the fixed `rozie-popover-floating`, which every popover on a page shared. It is `idBase + '-panel'`, with a new `idBase` prop (default `'rozie-popover'`; give each instance its own). The `anchor` slot now also passes `panelId`, so your trigger can set `aria-controls` / `aria-describedby`.
  - **ARIA:** a click popover's anchor wrapper also sets `aria-controls` while open. Hover/focus tooltips no longer claim `aria-haspopup="dialog"` / `aria-expanded`; they keep `aria-describedby`.
  - **Detached reference:** if a referenced Element is removed from the document while open, the popover closes. It used to be positioned against a zero rect at the top-left corner.
  - **Placement changes stick (React):** a change to `placement`, `offset`, `disableFlip`, `disableShift` or `strategy` while open was reverted by the next scroll or resize update on React. Tracking now restarts with the new values on every target.
  - **`matchWidth` and `arrow` reconcile:** toggling them while open now applies. Turning `matchWidth` off clears the width it set, and a zero-width reference (a point virtual element) no longer sets `width: 0px`.
  - **Focus return:** focus now returns to where it was when the popover opened for `manual` popovers too (e.g. with `reference`), and for opens through the handle or a controlled `open`. It is restored only when focus would otherwise be lost (inside the closing panel, or on `<body>`), so clicking into another input no longer pulls focus back to the trigger.
  - **Outside clicks are decided after your handlers:** the click-outside close is decided after the click's own handlers have run, against the `reference` as it is then. A handler that repoints `reference` at the element it was clicked on (keeping `open` true) now moves the panel there on every target. On Angular this used to close the panel while the parent still held `open = true`: the close and the parent's re-open landed in the same tick, and Angular does not re-push an unchanged binding.

- 5abc36f: Add a `popupRole` prop for a popover that hosts a menu (or a listbox, tree or grid), from oinbox dogfooding.
  - **`popupRole`** (`'dialog'` by default, or `'menu'`, `'listbox'`, `'tree'`, `'grid'`; any other value is treated as `'dialog'`) is the `aria-haspopup` a `click` popover's anchor wrapper announces. It was hardcoded to `"dialog"`, so a menu button had to switch to `trigger="manual"` with its own ARIA and lost the click trigger's focus return.
  - **The `anchor` slot passes `popupRole`** alongside `open` and `panelId`, so your own focusable trigger can carry `aria-haspopup` / `aria-expanded` / `aria-controls`. It is `null` for the tooltip triggers (`'hover'` / `'focus'`), which claim no popup. It is typed `PopoverPopupRole | null`, and the new `PopoverPopupRole` union is exported from every package entry, so it binds straight to `aria-haspopup` under strict React and Solid types.

  Default popovers are unchanged.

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

### Patch Changes

- a9d67cb: Props types now accept the root element's HTML attributes when a component passes attributes through to a single root element (typed public surface, phase 3).
  - React: `interface XProps extends Omit<React.ComponentPropsWithoutRef<'<tag>'>, …>` — `className`, `style`, `id`, `aria-*`, `data-*`, element-specific attributes (`disabled` on a `<button>` root, …) and DOM listeners typecheck without a cast.
  - Solid: the same with `ComponentProps<'<tag>'>`.
  - Svelte: `interface Props extends Omit<SvelteHTMLElements['<tag>'], …>` replaces `[key: string]: unknown`. **This is stricter:** an attribute the root element does not support, which the old index signature accepted, is now a type error.
  - The component's own props win on a name collision. `children` stays rejected when the component has no default slot, as do the content-replacing `dangerouslySetInnerHTML` (React) and `innerHTML` / `innerText` / `textContent` (Solid).
  - An `<svg>` root gets the SVG element's attributes (`fill`, `stroke`, `viewBox`, …). Any other non-HTML root (a custom element) gets the generic `HTMLAttributes<HTMLElement>` on React and Solid, and Svelte's permissive custom-element entry.
  - Components with `inherit-attrs="false"`, an `r-if` root or a component root are unchanged. Vue, Angular and Lit are unchanged; they already accepted pass-through attributes.

  The `.d.rozie.ts` sidecars (React, Solid, Svelte) carry the same types. Types only — no runtime change.
  - @rozie/runtime-solid@0.8.0

## 0.2.4

### Patch Changes

- 4f2148d: Packaging fixes bundled with this release:
  - the `themes/*.css` design-token bridge files' example `import` line named the wrong package (`@rozie-ui/<family>-react`) on every non-React target — copied byte-for-byte from one canonical source. It now names `@rozie-ui/popover-solid`, this package's own.
  - this package declared `"sideEffects": false` while still shipping `themes/*.css` — a bundler was technically permitted to tree-shake those files away even on a direct `import '@rozie-ui/popover-solid/themes/<name>.css'`. `sideEffects` is now `["*.css", "**/*.css"]`, matching the React leaf.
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

- Updated dependencies [4f2148d]
  - @rozie/runtime-solid@0.7.5

## 0.2.3

### Patch Changes

- b084200: Solid: slot scope values are now passed as lazy getters instead of eager reads.

  A scoped slot invocation used to build its param object as `{ open: open() }`. Because that object is constructed inside the JSX insert that invokes the slot, Solid subscribed the **insert itself** to every signal read while building it — so any change re-ran the insert, re-invoked the consumer's slot function, and replaced the rendered subtree. Emitting `{ get open() { return open(); } }` defers the read into the consumer's own reactive scope, which is Solid's own convention for passing reactive props.

  Observable fix: opening the data-table column menu no longer tears the just-focused trigger out of the DOM, so the documented "Escape returns focus to the trigger" guarantee now holds on Solid as it already did on the other five targets.

  Literals and function-valued expressions are deliberately left as plain properties — neither can read a signal, and wrapping a function would hand the consumer a new identity on every property access.

  Note for consumers: destructuring a slot scope (`({ option, index }) => …`) and spreading it behave exactly as before. The one behavior change is that **assigning** to a scope property now throws `TypeError: Cannot set property x of #<Object> which has only a getter`, where it previously succeeded silently. Writing to a slot scope was never a supported pattern.

  `@rozie/core` is named here even though no file under `packages/core/` changed: the emitter lives in the private `@rozie/target-solid` package, which is bundled into core's published dist (and into `unplugin`, `babel-plugin`, and `cli`). A changeset derived from changed paths alone would ship a toolchain that still emits the bug.
  - @rozie/runtime-solid@0.7.4

## 0.2.2

### Patch Changes

- @rozie/runtime-solid@0.7.3

## 0.2.1

### Patch Changes

- @rozie/runtime-solid@0.7.2

## 0.2.0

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

- @rozie/runtime-solid@0.7.1

## 0.1.5

### Patch Changes

- @rozie/runtime-solid@0.7.0

## 0.1.4

### Patch Changes

- @rozie/runtime-solid@0.6.0

## 0.1.3

### Patch Changes

- Regenerated against `@rozie/core@0.3.0`. The `splitProps` skip-list now correctly excludes emit-handler props from the root DOM fallthrough spread — previously a consumer's handler fired twice per emit. No API surface change.

## 0.1.2

### Patch Changes

- @rozie/runtime-solid@0.2.1

## 0.1.1

### Patch Changes

- @rozie/runtime-solid@0.2.0
