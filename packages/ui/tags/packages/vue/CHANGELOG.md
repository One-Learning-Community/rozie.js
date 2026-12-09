# @rozie-ui/tags-vue

## 0.1.13

### Patch Changes

- 79a1c7a: Regenerated with the compiler's whitespace fixes. The generated source keeps a line break after an `r-if` element, which the framework drops when it renders, so the rendered output is unchanged. No API change.

## 0.1.12

### Patch Changes

- Updated dependencies [affd555]
  - @rozie/runtime-vue@0.11.0

## 0.1.11

### Patch Changes

- 3c4b293: README fixes: Angular examples use the component's `<rozie-tags>` selector (the PascalCase tag they showed fails to compile with NG8001); the Svelte theming import is shown as a TypeScript snippet; the Angular `add` handler takes the `unknown` output payload.

## 0.1.10

### Patch Changes

- 05cb9db: Regenerated with the Vue string-ARIA fix: a nullable value bound to a string ARIA attribute (for example `aria-label`) on an HTML element is emitted with an `undefined` fallback, so a strict TypeScript consumer compiling the component's `.vue` source typechecks. Rendered markup is unchanged.
  - @rozie/runtime-vue@0.10.1

## 0.1.9

### Patch Changes

- cf49212: Regenerated with the compiler fixes found while building `@rozie-ui/select`. Depending on the target and the component:
  - Angular: a two-way (`model: true`) prop is now controlled while the consumer binds a value — a write by the component only emits `<name>Change`, so a consumer that refuses the change keeps the control on its value. The prop keeps its `ModelSignal` type. `$onUpdate` hooks now run (after every render); they never ran before. An output named like a native bubbling event (`change`, `submit`, `reset`, `select`) no longer also delivers the native event to a consumer's binding.
  - Vue: a two-way prop bound one-way (`:value` without `v-model`) is now controlled too: the component's write emits `update:value` and the control keeps the consumer's value.
  - React: an `$expose` verb now runs in `flushSync`, so calls made in one tick each see what the call before left; primitive script constants are plain `const`s; a body statement no longer reads a binding declared after it on the first render.
  - Svelte, Solid: a `$watch` now sees a `$data` write made in `$onMount`.
  - Lit: a `$watch` whose getter reads both props and `$data` re-runs when only the prop changes; duplicated comments in lifecycle bodies are gone.
  - @rozie/runtime-vue@0.10.0

## 0.1.8

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- 92d6263: Paste fixes:
  - A paste no longer discards the text already typed. The parts of a split paste that are rejected (by `validate` or `max`) are inserted at the caret, as an ordinary paste would be; they used to vanish, and a successful paste cleared the input.
  - A paste with no split character is ordinary text again. With the default delimiters every paste was intercepted and committed straight away as a tag, even a single word pasted into the middle of a typed one.
  - A paste of several parts adds all of them. Only the last part used to be kept on frameworks where the model updates after the handler (React, and Vue until the next tick).
  - A paste of several parts writes the model and fires `change` once, with one `add` per added tag.
- Updated dependencies [c362398]
  - @rozie/runtime-vue@0.9.0

## 0.1.7

### Patch Changes

- @rozie/runtime-vue@0.8.0

## 0.1.6

### Patch Changes

- c2eb365: Tags now ships an OS-driven dark-mode default for its chip/input color tokens, matching the mechanism already shipped for `@rozie-ui/rete`.

  Previously, `@rozie-ui/tags`'s default chip/input colors were light-only — a consumer on a `prefers-color-scheme: dark` system with no import at all got a bright white input on a dark page. `Tags.rozie` now carries a zero-import `@media (prefers-color-scheme: dark)` default on 8 color-bearing tokens (background, border, accent, focus ring, chip background, remove-button hover, placeholder, disabled background), plus an app-toggled `.dark` / `[data-theme="dark"]` class strategy in `themes/base.css` for apps that switch theme by a root class instead of the OS setting. An app that explicitly opts into light via `.light` / `[data-theme="light"]` keeps the light look under OS dark.

  No public API changes: all new values are private `--rtg-*` wiring — no `--rozie-tags-*` token was added, renamed, or removed, so an existing consumer override of any `--rozie-tags-*` token keeps winning in both light and dark, exactly as before.

## 0.1.5

### Patch Changes

- 4f2148d: Packaging fixes bundled with this release:
  - the `themes/*.css` design-token bridge files' example `import` line named the wrong package (`@rozie-ui/<family>-react`) on every non-React target — copied byte-for-byte from one canonical source. It now names `@rozie-ui/tags-vue`, this package's own.
  - this package declared `"sideEffects": false` while still shipping `themes/*.css` — a bundler was technically permitted to tree-shake those files away even on a direct `import '@rozie-ui/tags-vue/themes/<name>.css'`. `sideEffects` is now `["*.css", "**/*.css"]`, matching the React leaf.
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
  - @rozie/runtime-vue@0.7.5

## 0.1.4

### Patch Changes

- @rozie/runtime-vue@0.7.0

## 0.1.3

### Patch Changes

- @rozie/runtime-vue@0.6.0

## 0.1.2

### Patch Changes

- First published release. `0.1.2` is the FIRST all-targets `@rozie-ui/tags` release line — all six leaves (react / vue / solid / lit / svelte / angular) aligned at the same version. The earlier `0.1.0`/`0.1.1` numbers were never published; they are changesets ripples from `@rozie/runtime-*` bumps.

## 0.1.1

### Patch Changes

- @rozie/runtime-vue@0.2.0
