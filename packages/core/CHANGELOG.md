# @rozie/core

## 0.14.1

### Patch Changes

- 5ae2447: `r-keynav`'s `@keynav-commit` now fires on an item's `click`, not on `pointerdown`. This applies to all six targets.

  Before, the root `pointerdown` listener set the active item and committed in one step. A click with no pointerdown committed nothing: a screen reader activating a button, `element.click()`, or Space on a `<button>`. It also committed on press, so pressing an item and dragging away still committed. An author who added `@click` to cover those cases got two commits on every real mouse click.

  Now pointerdown only moves the active item, and the commit happens on the click. A real mouse release, a screen-reader click, and Space on a native button each commit exactly once, and a press that is dragged off the item commits nothing. On React, a click that also changes the active item runs your handler after the re-render, so a handler that reads `$data.active` sees the new value.

  Enter on a native `<button>` or `<a href>` item is now left to the browser. `r-keynav` no longer calls `preventDefault` and no longer commits on keydown for those items, so the browser's own click is the single commit. That also means the element's default action runs: a submit button submits its form, and a link navigates. Enter on anything else (the `<input>` of an `activedescendant` root, a `<div>` or `<li>` item) still commits once, as before. In a grid, clicking a disabled cell still sets active and never commits.

  Do not bind `@click` to the same action as `@keynav-commit`.

  A click or Enter on a control nested inside an item (a row's delete `<button>`, a link, an `<input>`) belongs to that control and never commits the item, on all six targets. You do not need `@click.stop` on it, and `@click.stop` does not behave the same across targets (React, Svelte and Solid delegate their handlers). Clicking text inside a `<label>` in an item still commits the item once. If an item's own `keydown` handler cancels Enter with `preventDefault` on a native item, `r-keynav` commits it itself, because the browser then sends no click.

  Space typed in the middle of a `.typeahead` search (a label like "Save as") is now taken by the search and prevented, so it no longer clicks a native `<button>` item and commits. Space with no search in progress still clicks the focused button, which commits.

  If a re-render replaces the pressed item's node between pointerdown and the release (for example a keyed list whose key depends on the active index), the browser sends no click at all, because the node the press began on is gone. `r-keynav` then commits on the release, as long as the pointer is released on the item now rendered at the same index, and ignores any click the browser still sends for that gesture, so the commit fires exactly once. A press released on a different item commits nothing.

  On touch, cancelling `touchstart` on items stops the browser from generating a click, so a tap only moves the active item. Use `-webkit-touch-callout: none; user-select: none` in CSS instead. The guide says so.

  New exports from `@rozie/runtime-keynav-core`: `isNativeEnterActivation`, `isNestedControlTarget`, `leaveEnterToBrowser`, `createClickTracker` (and its `KeynavClickTracker` type), the `KeynavKeydownContext` type, and `onClickActivate` on the state machine. `onPointerActivate` is kept, unchanged and marked deprecated, because Angular leaves already published inline a controller that calls it on pointerdown.

  Upgrade the runtimes together with `@rozie/core`: regenerated Angular leaves import the new helpers (`leaveEnterToBrowser`, `createClickTracker`) from `@rozie/runtime-keynav-core`.

## 0.14.0

### Minor Changes

- 0bbc45b: Solid components can opt into `solid: { styleTarget: 'root' }`, which puts each component's styles in the root node its elements render in. By default a Solid component's CSS goes into `document.head`, so a component mounted inside a shadow root is unstyled and its rules leak onto the host page. In root mode a shadow root gets an adopted stylesheet shared by every shadow root the component appears in (or a `<style>` inside the shadow root where constructable stylesheets are missing), and the light DOM keeps the usual head `<style>`. Components keep the same cascade order between them as in head mode, the styles are attached before the component's own `$onMount`, flat `:root { }` rules still go to `document.head`, and `r-portal` elements and slot content rendered elsewhere are styled where they land. A component whose template renders no HTML element of its own keeps head injection.

  The option is available on `compile()` (`solid: { styleTarget }`), `@rozie/unplugin` and `@rozie/babel-plugin` (`solid: { styleTarget }`), and the CLI (`--solid-style-target head|root` on `build` and `watch`). A malformed value in the plugins fails at construction with `ROZ406`. `@rozie/runtime-solid` gains the `__rozieRegisterStyle` and `__rozieStyleSink` helpers the compiler emits in root mode.

  Output without the option, or with `'head'`, is unchanged.

### Patch Changes

- 60d94f3: On Solid, a `$computed` that reads a top-level `<script>` const, let or class no longer throws `ReferenceError: Cannot access 'x' before initialization` at mount. That holds whether the binding is declared before or after the `$computed`, and whether the `$computed` reads it directly, through a script function it calls, or through another `$computed` declared later. The memo (and any `$inject` binder whose fallback reads a script const) now sits below the bindings it reads; a `$computed` that only reads `<data>`, props or other state stays where it was.

  On Svelte, `$inject('key', FALLBACK)` where `FALLBACK` is a script const no longer throws the same error when no provider is mounted. The binder is emitted after the const it reads and before any statement that reads the binder.

  Components where nothing reads ahead compile exactly as before.

- 576faae: An `r-keynav` group with no `@keynav-commit` bound no longer swallows Enter. Before, the group called `preventDefault()` on Enter as a "commit" even though nothing was listening, so a native `<button>` inside a roving group could not be activated from the keyboard. Now Enter is left to the browser unless a commit handler is bound. That holds on React, Vue, Svelte, Solid, Lit and Angular, for both list and `.grid()` roots. A click on an item in such a group only sets the active item.

  Groups that bind `@keynav-commit` behave exactly as before: Enter is prevented and the handler fires with the active index, and on a grid root a disabled active cell is still prevented and not committed. The emitted output for those groups is unchanged.

  `KeynavHost.commit` in `@rozie/runtime-keynav-core` is now optional, and so is `onCommit` on each runtime's keynav options. Absent means "no commit handler". Hosts that already supply `commit` keep working with no edit.

  Upgrade the runtime packages together with `@rozie/core`: output from this core for a group without `@keynav-commit` omits `onCommit`, which an older runtime would try to call on Enter or click.

## 0.13.1

### Patch Changes

- 5f8b968: New compile error ROZ165. It fires when a `<data>` key, model prop, `$computed` or ref is named like the setter React and Solid generate for another `<data>` key or model prop. For example `log` and `setLog` in the same `<data>` block.

  Before, the React and Solid output failed to build with `Identifier 'setLog' has already been declared` and the compiler reported nothing, while Vue, Svelte, Angular and Lit compiled the same source. Now it fails on every target at compile time, with a message that names both bindings. Rename one of the two.

- 7b9f733: On React and Solid, a `<script>` function, const, `$inject` binding or import named like a generated setter (`setOpen` beside `<data>` `open`) is now the thing the template, `<listeners>` and Solid's `$computed`, `$onMount`, `$onUnmount` and `$watch` bodies call. Before, they called the raw state setter instead, while the script clone had already renamed the author's binding to `setOpen$local` (an import is now aliased `setOpen$import`). An `$expose` verb named like a setter keeps its public name on the handle and points at the author's function.

  React template references to a binding named like a React-internal name (`attrs`, `props`), and Solid lifecycle, computed and watch bodies that read a binding renamed for a Solid reserved name (`local`, `attrs`), now read the author's binding as well.

## 0.13.0

### Minor Changes

- 83f05e5: New Angular compile option `angular.cssSideEffectImports` (`'keep'` by default, or `'omit'`). With `'omit'`, bare `import '<spec>.css'` side-effect imports in a component's `<script>` are left out of the Angular output. It is meant for published Angular libraries: Angular's webpack builders (`@angular-devkit/build-angular:browser`, which Karma uses) can't compile a `.css` imported from a library's TypeScript, so a library compiles with `'omit'` and documents that apps add the sheets to their global styles. Imports with bindings or a query (`?url`, `?inline`) and non-`.css` specifiers are never touched, and a comment on a dropped import moves to the nearest kept import. The default emits every import as written, so nothing changes unless you set the option. The option is available through the `compile()` API only; there is no CLI or unplugin flag yet.
- e5f909e: Lifecycle return fixes for `$onMount` and `$onUpdate`.
  - `$onMount(() => subscribe())` and other expression-bodied `$onMount` callbacks now behave exactly like `$onMount(() => { return subscribe() })` on all six targets. The expression runs once at mount, and its value becomes the cleanup if it is a function. Before, only Svelte registered it. React, Vue and Angular dropped the value. Solid and Lit called `$onMount(() => someFn)` as `someFn()` at mount, and Lit crashed at mount on `$onMount(() => undefined)`. `$onMount(() => 42)` and `$onMount(() => null)` now get the ROZ108 warning, as the block form does.
  - Behavior change for React and Svelte: a function returned from `$onUpdate` is no longer run as a cleanup. `$onUpdate` has no cleanup on any target, which is how Vue's `onUpdated` works. A returned call such as `return track()` still runs on every update; only its result is ignored. Returning a function literal from `$onUpdate` now produces a new ROZ164 warning. To tear something down, return the cleanup from `$onMount` or use `$onUnmount`.
  - Solid and Lit: `$onUpdate(() => off)` no longer calls `off` on every update. Lit no longer registers `$onUpdate(() => () => teardown())` as a disconnect cleanup.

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

## 0.12.1

### Patch Changes

- 2696baa: On Lit, `:selected` on an `<option>` and `:indeterminate` on an `<input>` set the DOM property, as on Vue, instead of an attribute. An option the user has picked stops following its `selected` attribute, so a later state change left the select on the user's pick; `indeterminate` has no attribute at all, so the binding never changed the checkbox. The `selected` binding Lit adds to the options of a `<select :value>` is a property binding too now, as it was meant to be. Custom elements and components keep their bindings.
- 27e63f2: - A `<style>` written inside a template keeps its text exactly as written on every target, and so does a `<script>` on every target but Angular, whose template compiler removes a `<script>`. The static-text escaping added for ordinary text no longer reaches their raw text: Svelte and Angular wrote `{`, `}` (and Angular `@`) as character references, which reached the CSS as `&#123;`, and Solid's template HTML kept `&#123;` / `&gt;` undecoded; React emits the text as a string literal and Solid sets it through `textContent`. On Vue, whose template compiler dropped `<style>` and `<script>` tags from a template, they are now rendered through `<component is>` with the text set by `v-text`, so a JavaScript `<script>` written inside a Vue template is now inserted, and runs, where before it was dropped. A `{{ }}` inside a template `<style>` or `<script>` is raw text as well and comes out as written; before, every target interpolated it (and an unmatched `{{` there was ROZ051).
  - A static attribute value means, on every target, what an HTML parser reads from it, and so does each static part of a value with a `{{ }}` interpolation: character references are decoded with HTML's attribute rules, so `title="a &amp; b"` is `a & b`, `&check;`, `&#x41` and `&copy x` are their characters, and a query string such as `href="/s?id={{ id }}&region=eu&times=2"` keeps `&region` and `&times` as written (a name with no `;` before `=` or a letter is not a reference in an attribute). A bare `&` is itself (`AT&T; Verizon`, `&foo;`), and a `"` or `'` arrives as written. Before, Vue, Svelte and Angular escaped the `&` again and showed `a &amp; b`; React and Solid left decoding to JSX, which knows only HTML4 names written with `;` (and `&#x110000;` stopped the build); React, Solid and Svelte decoded the static parts next to a `{{ }}` with text rules (`&region=eu` became `®ion=eu`); and Angular failed to compile a value such as `AT&T; Verizon`, `&foo;` or `&#65`. A static string prop on a component therefore arrives decoded on Vue, Svelte and Angular (`label="a &amp; b"` is `a & b`), as it already did on React, Solid and Lit. Next to a `{{ }}`, a reference is a character and never template-literal syntax: on Vue and Angular `&#96;` broke the template, `&#36;{price}` evaluated `price` and `&#92;` dropped the interpolation. On Angular, a value or static text that decodes to `{{ x }}` (`&#123;&#123; x &#125;&#125;`) stays literal (it is bound as a string literal) where Angular interpolated it. Lit escapes a value for the template literal like static text, so `pattern="\d{3}"` keeps its backslash and a backtick or `${` in a value no longer breaks the module, and writes a `"` as `&quot;` (it ended the attribute). React and Solid no longer double a backslash (a JSX attribute string has no backslash escapes, so `pattern="\d{3}"` reached the DOM as `\\d{3}`). Svelte writes `{` and `}` in a static value as character references, so `pattern="\d{3}"` is no longer read as an expression tag.
  - Static text means what an HTML parser reads from it, character references decoded with HTML's text rules: on React and Solid `&check;`, `&#x41` and `&region=eu` (`®ion=eu`) are their characters (JSX left them as written), and on Angular `&region=eu` is `®ion=eu` (it stayed as written) and `&#x41` with no `;` no longer fails to compile.
  - Lit: `:muted` on `<video>` / `<audio>` sets the `muted` property.
  - Svelte: `<option :selected="…">` follows state after the user has picked another option (it is set as the property, through the `rozieSelected` action; the `selected` attribute is still written, so server-rendered HTML carries the initial selection). Because that attribute follows state too, `option.defaultSelected` and `form.reset()` restore the current `:selected` value, not the one the page was first rendered with.
  - React: `<input :indeterminate="…">` sets the checkbox's `indeterminate` property (through the element's ref, `rozieIndeterminate`), forwarding the element's own ref. React has no `indeterminate` prop, so the binding did nothing.
  - Angular: a `<script>` written inside a template is reported as warning ROZ725 when compiling for Angular, whose template compiler removes it, so the element is not rendered there (the other five targets render it).
  - `<template #name="scope">` (a bare identifier, no destructuring) binds `scope` to the slot's whole params object on every target, as in Vue. Before, the binding was dropped: Vue left `scope` unbound, Angular emitted no `let-`, and React, Svelte, Solid and Lit compiled a fill whose `scope` was undefined, which threw when it rendered. On Angular a portal slot's view (`<slot portal>`) now carries the scope as its context's `$implicit` too, so a whole-scope fill of a portal slot reads it (the named keys stay for destructured fills). The binding is emitted under a generated name (`scope$$scope`) and the fill's own reads of `scope`, and its writes (`@click="scope = null"`, a destructuring assignment), are rewritten to it, so a scope named like an identifier a target generates in the fill (`#default="props"` reading `{{ $props.label }}`, which on React read the slot scope's `label`; likewise `local` on Solid and a prop or state name on Svelte, Vue and Angular) reads what the author wrote. A scope name that starts with `$` or is a reserved word (`#row="$props"`, `#row="let"`) is error ROZ163. A whole-scope fill of a slot that declares no params gets `({})` as its scope on every target (parenthesised, so a handler such as `@click="n.onClose?.()"` is not read as a block), and keeps the shape of a fill without a scope (before, React rendered a default-slot fill as a function child, Lit threw a ReferenceError, and the other targets read `undefined`).
  - Solid: a `<script>` function or variable named like a helper or local the Solid emitter generates (`function rozieAttr`, `const on`, `const attrs`) was already renamed `<name>$local` in the script, but the template and `<listeners>` still used the bare name, which called the runtime helper, read the emitter's own `attrs`, or was unbound (a ReferenceError). Every template and `<listeners>` reference now uses the renamed binding; an `r-for` alias or slot fill param of the same name still reads its own value.
- 2696baa: Static template text renders literally on every target. On React and Solid, `{` in text was read as a JSX expression and a raw `}`, `<` or `>` broke the JSX; on Svelte, `{` opened an expression tag and a raw `<` a tag; on Angular, `{`, `}` and `@` were read as ICU and control-flow syntax and the template did not compile; on Lit, a backtick, `${` or a backslash in text broke or changed the template literal. Each target now writes those characters escaped at its text boundary. Vue was already correct.

## 0.12.0

### Minor Changes

- 79a1c7a: `<template r-if>`, `<template r-else-if>` and `<template r-else>` group their children without adding an element, as on Vue. Before, React, Svelte, Angular, Solid and Lit rendered a literal `<template>` element, whose content the browser never shows. A `<template>` that carries any other attribute, and an empty `<template r-if>`, is still an element. On Angular, a branch whose content starts or ends with text renders that text without an added space at each end.

  A text-only `<template r-case>` or `<template r-for>` body (`<template r-case="1">one</template>`) now compiles on React and Solid; it used to produce invalid code.

  If your app relied on the old output on React, Svelte, Angular, Solid or Lit: content inside a bare `<template r-if>` used to be hidden and now renders, and `querySelector('template')` no longer finds a bare `<template r-if>`, because there is no element any more.

- 79a1c7a: Template whitespace now renders the same on all six targets, following Vue's `condense` rules:
  - Whitespace between text or an interpolation and an element on the next line now renders as one space on every target. React, Solid, Svelte and Lit used to drop it, so `{{ label }}` followed by a `<button>` on the next line ran together.
  - A space between two elements on the same line (`<b>a</b> <i>b</i>`) is kept on Angular, which used to remove it.
  - Text that spans lines collapses to single spaces on Svelte and Lit, which used to keep the raw line breaks.
  - Whitespace at the start or end of slot fallback content and of an element's children is kept as one space where it sits next to text, as on Vue (Svelte and Angular used to trim it).
  - On Angular, an interpolation on its own line inside an element (`<button>`, a line break, `{{ label }}`, a line break) no longer renders with a space before and after it.
  - Line breaks between two tags render nothing on Lit and Angular, as on the other targets. Before, Lit and Angular could add a stray space, for example inside data-table header labels.
  - A no-break space (`&nbsp;` or the character itself) is text, not whitespace. A no-break space character between two elements used to render as an ordinary space on Angular and Solid.
  - A static attribute value that spans lines keeps its whitespace exactly. React, Solid and Angular used to add indentation after each line break inside the value.
  - `<pre>` and `<textarea>` keep their whitespace exactly on every target (React and Solid used to collapse it, Angular re-indented it), and the first line break after the opening tag is dropped, as in HTML.
  - Whitespace after an `r-if` element that has no `r-else` is kept on every target: `<b r-if="ok">Total</b>` followed by `{{ n }}` on the next line renders `Total 3`, not `Total3`. On Angular, a space between a conditional block and the next element is kept too.
  - Whitespace among a component's default-slot children is kept, as on Vue: `{{ n }}` followed by `<b>items</b>` on the next line renders `3 items`, not `3items`.
  - On Angular, a `r-for` loop whose body starts or ends with text no longer gains a space at each end of every item.
  - On Angular, default slot content that is only a no-break space counts as content.
  - The static parts of an attribute that mixes text and `{{ }}` across lines keep their whitespace exactly on React, Solid and Angular, which used to add indentation after each line break.
  - Whitespace at the start or end of an element's content that contains no line break is now dropped on React, Solid and Lit, as Vue drops it: a `<span> </span>` spacer renders empty, and the space in `<b>x</b> </p>` is gone. To keep such a space, write `&nbsp;` or `{{ ' ' }}`.

  The compiler is also faster on large scripts: the exposed-verb and root-element checks each walk the script once. Generated code is unchanged by that.

### Patch Changes

- 79a1c7a: On Lit, `:checked` on an `<input>` sets the `checked` property, as on Vue, instead of the `checked` attribute. A checkbox the user has clicked stops following its attribute, so a later `false` used to leave it ticked.

## 0.11.2

### Patch Changes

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

- 7d377b0: Vue, Svelte and Angular: an empty-object `<data>` default (`bag: {}`) is now typed `Record<string, any>` (Vue `ref<Record<string, any>>({})`, Svelte `let bag: Record<string, any> = $state({})`, Angular `signal<Record<string, any>>({})`), as React, Solid and Lit already did. Indexing it with a string key no longer fails with TS7053 under `noImplicitAny`. Non-empty object literals keep their inferred type.

  On Angular the published `.d.ts` field type widens from `WritableSignal<{}>` to `WritableSignal<Record<string, any>>`; this is a widening and accepts everything it accepted before.

- 7d377b0: Lit: a `$inject` module-let alias (`let ctx = null; ctx = injected`) is now re-bound each time the provider publishes a new value. The alias copied the injected object once, so a provider that re-published a new object (for example `$provide('k', { id: $props.id })` after `id` changed) left the alias pointing at the stale one. The consumer's callback now re-assigns the alias before it re-runs any `$watch`. Only aliases whose every write is a top-level `X = <injected local>` statement from one injected value qualify; an alias that is also written in a handler or conditionally is left alone. This makes Lit match React, which already re-published.
- 7d377b0: React: the internal merged `props` type of a component now includes `| undefined` for a non-model prop declared `default: undefined` (as `default: null` already included `| null`). Under a strict compile the merge line `x: _props.x ?? undefined` produced a TS2322 for every such prop (a `tsType` prop such as a map `paint` or `layout`). This is an internal body type: the public prop types and the `.d.ts` are unchanged.
- 009a8a7: New warning `ROZ162`: a plain top-level `let` that the `<template>` reads (directly or through helper functions) and that is written from inside a function (a lifecycle hook, a `$watch` callback, a `<listeners>` handler, a helper or any nested closure). A plain script variable is not reactive on any target, so the view does not update when it changes; declare it in `<data>` and write `$data.x`. The warning is reported once per variable and is the same on all six targets. It stays silent for a `let` the template never reads, a write that only happens in synchronous top-level setup, a read only inside an event handler, a name shadowed by an `r-for` alias or slot parameter, a function passed as a value (a slot prop), a helper that also reads reactive state, and a guard the render path itself writes. No published component is affected.

  Angular used to look like an exception, because any task running in the zone re-rendered a plain `let` by accident; the Angular zone boundary ended that, and Angular now behaves like the other five targets. See the "A plain `let` is not reactive" section of the reactivity guide.

- 060208b: React, Solid, Lit and Angular output: a multi-line template literal in `<script>` keeps its exact contents. The emitters nested generated code by prefixing every line with spaces, including the lines inside a template literal, so `` `a\nb` `` became `` `a\n  b` `` and the string's runtime value changed (Vue and Svelte were already correct). No published leaf contained such a literal, so no leaf output changes. The Lit `$inject` alias re-bind (`lit-inject-alias-rebind`) also now applies when the injected local has a reserved member name.

## 0.11.1

### Patch Changes

- 251c877: Fix Angular inputs declared with an explicit `default: undefined` being published without `undefined` in their type. The compiler emitted `input<T>(undefined)` over an `InputSignal<T>` annotation, so the published `.d.ts` read `InputSignal<T>` and a `strictTemplates` consumer binding a possibly-undefined value was rejected (TS2322 / NG error). It now emits `input<T | undefined>(undefined)`, the same shape as an optional input with no default, and a two-way prop with an explicit-undefined default publishes `ModelSignal<T | undefined>`.

  **Who is affected:** Angular consumers using `strictTemplates` (the Angular CLI default) of the five packages above. The set of newly accepted `undefined` bindings is every input those packages declare with `default: undefined` (three per Chart.js component, the Cropper `data` model, the PDF viewer, the rete `Port` and the Waveform `regions` / `currentTime` models, among others). No runtime change.

  Before: `InputSignal<number>`. After: `InputSignal<number | undefined>`.

- 45e7ba8: A nested `$inject` consumer now sees a provider's changed value on React and Lit. Vue, Svelte, Angular and Solid already did.

  React: a helper, `$computed` or `$watch` getter that read an injected value (`const ctx = $inject('k')`) did not list it as a dependency, so `useCallback(() => ctx.id, [])` kept the first render's context object. The provider re-evaluates its value every render and its live getters close over that render, so the consumer kept reading the old one. The same happened when the value was aliased through a module-scope `let ctx = null; ctx = injected`, which compiles to a ref the dependency analysis could not see through. Reads of an injected binding, and of an alias that only ever holds one, are now dependencies. A `$watch` whose getter reaches an injected value compares the watched value, not the helper's identity, so it fires when the value changes and not on every provider render.

  Lit: a provided value that read only `$props` (`{ get id() { return $props.id } }`) was published once and never again, because a `@property` is not a signal. The provider now re-publishes from `updated()` when a prop its value reads changes. On the consumer side, an effect-route `$watch` (one over a getter that reads the injected value, directly, through a helper or through the `let` alias) tracked no signal and never re-ran. A component with an `$inject` and such a watch now bumps a version signal from each consumer's callback; the watch touches it and fires when the watched value changed.

  **Who is affected:** `@rozie-ui/rete-lit`: `<NodeType>` re-publishes its provided value to its `<Port>` children when `type` changes. No API change.

- 5d66b19: Fix the React emitter's model-prop seed typing. A model prop with an authored `tsType` and an array-literal factory default (for example a `[lng, lat]` tuple with `default: () => [0, 0]`) is now emitted as `useControllableState<T>({...})`, so the seed is contextually typed instead of `number[]` failing against the tuple (TS2322). Components without a `tsType`, or with an object-literal factory default, are byte-identical. In `@rozie-ui/data-table-react` four existing calls (`sorting`, `columnFilters`, `grouping`, `columnOrder`) gain their type argument; there is no runtime change.
- 94e5044: On React, portal slot content now renders inside your app's React tree. Every slot the chart, editor, calendar and node-flow components hand to an engine to fill (the Chart.js `tooltip`, the CodeMirror `panel`, `topPanel`, `tooltip`, `gutter` and `decoration` slots, the ten FullCalendar content slots, the rete `node`, `body` and `toolbar` slots and the TipTap `nodeView`, `toolbar`, `bubbleMenu`, `floatingMenu` and `linkEditor` slots) used to mount into its own detached React root. That root carried no context, so a context provider, router, theme or store above the component never reached the slot content, and React logged `flushSync was called from inside a lifecycle method` in development for every mounted item.

  The slot content is now drawn with `createPortal` from the component's own tree, into the same container the engine hands over. What changes for you:
  - Context reaches slot content: anything provided above the component (React context, a router, a query client, a Rozie `$provide`, and what the component provides itself) is readable from inside a slot.
  - Synthetic React events raised inside slot content now bubble through the component's React ancestors, as they would for any child, so an `onClick` or `onKeyDown` on a wrapping element above the component can see them. Add `event.stopPropagation()` in the slot if you relied on the old isolation.
  - The `flushSync` warning is gone from development and StrictMode builds. Slot content is still in the DOM before the engine call returns when the engine calls from outside React (an engine event or a timer); when the engine call comes from inside one of the component's own effects, the content lands at the end of that effect flush, as before.
  - Reactive slots (TipTap `nodeView` and `linkEditor`, CodeMirror `gutter`, `decoration` and `tooltip`, rete `node`, `body` and `toolbar`) still update the rendered element in place; a DOM node you stamped inside slot content survives an update.

  **Who is affected:** React consumers of the five packages above who fill a portal slot. The slot props and their parameters are unchanged. The one visible difference is the event bubbling above, hence the minor bump.

- 2efcbfa: Fix a React bug where removing two children of a context-registry parent in one render lost one of the removals. A parent that publishes a registry with `$provide` and drops an entry with the copy, `delete`, assign shape (`const n = { ...$data.reg }; delete n[id]; $data.reg = n`) was compiled to `setReg(n)` over a copy of the render-time registry. When two children unmounted in the same commit, each wrote back a copy of the same stale registry and the last write won, so one removed child stayed registered. The shape now compiles to a functional updater, `setReg(prev => { const n = { ...prev }; delete n[id]; return n; })`, so both removals land.

  **Who is affected:** React consumers of `@rozie-ui/data-table-react` (removing two declarative `<Column>`s together left one header on screen) and `@rozie-ui/rete-react` (removing two `<NodeType>`s together left one registered). Other targets already handled this. No API change.

- 2f28ff1: Fix React `$watch` callbacks firing once at mount under React StrictMode (development only). A lazy `$watch` is meant to run only when its watched value changes. The React output skipped the first effect pass with a one-shot flag, and StrictMode's development double-invoke replays the effect with the same refs and the same dependencies, so the spent flag let the replayed pass call the callback with the initial value. A watcher that pushes its initial value back into the engine therefore ran at mount in dev, for example a camera watcher resetting a fitted map.

  The guard now remembers the last-seen dependency values and skips any pass where they are unchanged, so the replay stays silent and a real change still fires. `{ immediate: true }` watchers are unchanged. Production builds never double-invoked effects and behave as before.

  **Who is affected:** React consumers running under `<StrictMode>` in development of any component with a lazy `$watch` (the 19 React packages above). No API change.

- b59da2a: On Solid, portal slot content now reads the context provided above the component, whenever the engine mounts it. Every slot the chart, editor, calendar and node-flow components hand to an engine to fill (the Chart.js `tooltip`, the CodeMirror `panel`, `topPanel`, `tooltip`, `gutter` and `decoration` slots, the ten FullCalendar content slots, the rete `node`, `body` and `toolbar` slots and the TipTap `nodeView`, `toolbar`, `bubbleMenu`, `floatingMenu` and `linkEditor` slots) was rendered with a bare `render()`, which takes its context from whichever owner is current at the call. Mounted from the component's own `onMount` that happened to be the component's owner, but an engine event, a timer or a promise continuation (a MapLibre-style popup on update, a FullCalendar re-render on navigate, a Chart.js tooltip) runs with no owner, so a `useContext` inside the slot content returned its default.

  The component now captures its owner once at setup and runs every slot `render()` under it (`runWithOwner`), so the slot content inherits every context above the component whenever the engine calls it. The root is still disposed by the slot's own dispose and by the component's cleanup.

  What changes for you:
  - Context reaches slot content from anywhere: any Solid context above the component, and the contexts the component itself provides, also when the slot is filled from an engine event, a timer or after an `await`.
  - Reactive slots (TipTap `nodeView` and `linkEditor`, CodeMirror `gutter`, `decoration` and `tooltip`, rete `node`, `body` and `toolbar`) still update the rendered element in place, and a dispose still removes the content.
  - Nothing else about the slots changes: the slot props, their parameters, the moment the content is in the DOM and the dispose order are as before.

  **Who is affected:** Solid consumers of the five packages above who fill a portal slot and read a context inside it. The slot content is the one place where a context lookup used to find nothing, hence the minor bump.

- 148ef09: On Svelte, portal slot content now reads the context provided above the component, whenever the engine mounts it. Every slot the chart, editor, calendar and node-flow components hand to an engine to fill (the Chart.js `tooltip`, the CodeMirror `panel`, `topPanel`, `tooltip`, `gutter` and `decoration` slots, the ten FullCalendar content slots, the rete `node`, `body` and `toolbar` slots and the TipTap `nodeView`, `toolbar`, `bubbleMenu`, `floatingMenu` and `linkEditor` slots) was mounted with a bare `mount()`, which inherits the component context that is current at the call. Called from the component's own `onMount` that happened to be the component, but an engine event, a timer or a promise continuation runs with no component context, so a `getContext` inside the slot content found nothing.

  The component now captures every context visible to it once at init (`getAllContexts()`) and passes the map as `mount`'s `context` option, so the slot content reads every context above the component whenever the engine calls it.

  What changes for you:
  - Context reaches slot content from anywhere: any `setContext` value above the component and any Rozie `$provide`, also when the slot is filled from an engine event, a timer or after an `await`.
  - Reactive slots (TipTap `nodeView` and `linkEditor`, CodeMirror `gutter`, `decoration` and `tooltip`, rete `node`, `body` and `toolbar`) still update the rendered element in place, and a dispose still removes the content.
  - Nothing else about the slots changes: the slot props, their parameters, the moment the content is in the DOM and the dispose order are as before.

  **Who is affected:** Svelte consumers of the five packages above who fill a portal slot and read a context inside it. The slot content is the one place where a context lookup used to find nothing, hence the minor bump.

- 5d5d4ee: On Vue, portal slot content now reads the context provided above the component. Every slot the chart, editor, calendar and node-flow components hand to an engine to fill (the Chart.js `tooltip`, the CodeMirror `panel`, `topPanel`, `tooltip`, `gutter` and `decoration` slots, the ten FullCalendar content slots, the rete `node`, `body` and `toolbar` slots and the TipTap `nodeView`, `toolbar`, `bubbleMenu`, `floatingMenu` and `linkEditor` slots) used to be mounted with a bare `render(vnode, container)`, which has no parent component and an empty app context. An `inject()` inside the slot content found nothing: not an app-level `provide`, not a `provide()` in an ancestor of the component, not a Rozie `$provide`.

  The component now mounts each slot through a one-component bridge whose root vnode carries the component's own app context and `provides` chain, so the slot content inherits them the way any child component does. The mount is still imperative and synchronous: the content is in the DOM before the engine call returns.

  What changes for you:
  - Context reaches slot content from anywhere: an app-level `app.provide(...)`, a `provide()` in an ancestor of the component, a Rozie `$provide`, and what the component itself provides.
  - Reactive slots (TipTap `nodeView` and `linkEditor`, CodeMirror `gutter`, `decoration` and `tooltip`, rete `node`, `body` and `toolbar`) still update the rendered element in place, and a dispose still removes the content.
  - Nothing else about the slots changes: the slot props, their parameters, the moment the content is in the DOM and the dispose order are as before.

  **Who is affected:** Vue consumers of the five packages above who fill a portal slot and read a context inside it. The slot content is the one place where a context lookup used to find nothing, hence the minor bump.

## 0.11.0

### Minor Changes

- 7c26db9: Authors can add `tsType:` to a `<props>` entry to narrow a constructor-typed prop in place, keeping the runtime `type:`:

  ```rozie
  selectionMode: { type: String, tsType: "'none' | 'single' | 'multiple'", default: 'none' },
  ```

  The value is a string literal holding one TypeScript type (names from `<types>`, DOM/lib types and TS built-ins resolve). Every target prints it where it printed the loose constructor type: React and Solid props interfaces and React's `.d.ts`, Vue `defineProps<…>` / `defineModel<T>`, Svelte `Props`, Angular `input<T>()`, and the Lit field, accessor and controllable generic. The Lit `.d.rozie.ts` sidecar now also declares every prop on the element class, so `document.querySelector('rozie-x')!.prop = …` is typed. A model prop's change handler carries the same type on every target: React/Solid `onXChange`, Vue `update:x`, Svelte's synthesized `on<x>change` (for a model re-exposed through a child `bind:`), Angular `xChange = output<T>()`, Lit `CustomEvent<T>`. Lit now emits its typed event map and `addEventListener` overloads when any model prop has a `tsType` (previously only with `<emits>`). The component manifest carries `props[].tsType`, and the Vue web-types and Lit custom-elements sidecars and the language server use it.
  - `default: null` still widens with `| null` on top of the `tsType`, handlers included, unless the `tsType` already admits `null`.
  - New diagnostics: ROZ026 (warning) when the `tsType` visibly contradicts the runtime `type:`, ROZ027 (error) when `type:` includes `Boolean` but the `tsType` cannot be `true`. ROZ022 now also covers a `tsType` that is not one valid TypeScript type.
  - When `type:` includes `Boolean`, Vue prints `true | (T)` so `@vue/compiler-sfc` keeps Boolean casting and a bare attribute still means `true`.
  - Angular strict templates: a bare boolean attribute (`<rozie-grid virtual>`) on a prop whose `tsType` narrows a Boolean union type-checks as `""` and is rejected. Use `[virtual]="true"`. This is documented behaviour; no `booleanAttribute` transform is added.
  - The Lit `@property` token and attribute converter are unchanged. A Lit `default: null` model prop's `<prop>-change` event detail is now `T | null`, matching its accessor and the other targets.
  - `.d.rozie.ts` sidecars (CLI/unplugin) make a prop with no default that is not `model: true` required, not optional; the Lit sidecar's element class adds `| null` to a `Function` prop with no default (Lit initialises it to `null`).
  - Vue caveat: `@vue/compiler-sfc` derives the runtime prop check from the printed type, so the `tsType` union's member order decides Boolean casting (`type: [String, Boolean]` with `tsType: "boolean | 'x'"` makes a bare attribute `true` instead of `''`). Order the `tsType` union to match `type:`.
  - Solid and Angular bind one local before a guard on a `tsType` model prop (including a discriminant check such as `$model.sel.kind === 'one'`), so a discriminated-union `tsType` narrows in the emitted body.

  Types only, apart from the Vue caveat above. Components that do not use `tsType` compile byte-identically.

### Patch Changes

- 652573b: Angular: the published `.d.ts` now keeps `undefined` and `null` in input, output and model types. When a library compiled the output without `strictNullChecks` (the @rozie-ui Angular leaves do), TypeScript printed each inferred field type with `null` and `undefined` erased: an optional input `input<T | undefined>()` was published as `InputSignal<T>`, a `default: null` prop as `InputSignal<T>`, and a two-way prop's bound input as `InputSignal<T>`.

  **Who is affected:** Angular consumers using `strictTemplates` (the Angular CLI default). Binding `undefined` to an optional input (`[pagination]="maybePage"`) or `null` to a `default: null` input was rejected, and an `xChange` handler for a `default: null` model prop was typed without `null`. Reading an input inside a component built from these types could also skip a needed null check.

  No runtime change. Each emitted input, output and model field now carries an explicit type annotation, which TypeScript copies into the `.d.ts` as written.

  Before: `rowCount: InputSignal<number>`, `__rozieModelIn_pagination: InputSignal<PaginationState>`.

  After: `rowCount: InputSignal<number | null>`, `__rozieModelIn_pagination: InputSignal<PaginationState | undefined>`.

- 86f7c3e: CLI/unplugin-emitted Angular `.d.rozie.ts` sidecars: class members for props with `default: null` now include `| null`, matching the component's inputs. Published `@rozie-ui/*-angular` packages ship ngtsc-generated `.d.ts` and are unaffected. Types only.
- 9c0f451: Angular: an inline template `$refs.X.method()` call now reads the component's ref instead of the template variable. It emits `this.X()!` (DOM refs: `this.X()!.nativeElement`).

  **Why:** every `ref="X"` is emitted both as a `#X` template variable and as an `X = viewChild(...)` class member. Inside an Angular template the variable shadows the member, so `X()` called the child instance or the DOM element and threw `X is not a function`.

  **Who is affected:** Angular components with a `$refs.X.method()` call in a template expression (an event handler, a binding, an `r-if`) where `#X` is in scope. `<script>` reads were already correct, and the other five targets are unchanged.

  A template member access on a DOM ref whose element is not rendered now throws. `foo()?.nativeElement.focus()` used to short-circuit to a silent no-op; the emitted `this.foo()!.nativeElement.focus()` throws a `TypeError`. React, Vue and the Angular `<script>` path already threw here. Guard the call (`r-if`, or a check in a `<script>` method) if the element can be absent.

  Before: `(click)="api().pinColumn('amount', 'end')"` threw at click time.

  After: `(click)="this.api()!.pinColumn('amount', 'end')"` calls the component's `viewChild`.

- 4652f93: The `.d.ts` / `.d.rozie.ts` sidecars now type `Array` props as `any[]` and `Object` props as `Record<string, any>`, matching the compiled component (they said `unknown[]` / `Record<string, unknown>`). Types only.
- affd555: Three React fixes:
  - `$emit` now calls the consumer's current handler. A `<script>` `$emit`, or an inline `$emit` in a `<listeners>` entry, read the handler prop from the render that created the calling function, so a function that outlives its render (handed to a third-party library from `$watch` or `$onMount`, or a document listener subscribed once) kept calling an old handler: a handler added or replaced after mount was never called, and an inline consumer arrow saw stale state. The other five targets already called the current handler. `$emit('x', …)` now reads `onX` through a ref updated on every render.
  - A static `key="x"` attribute is kept, on a component and on a native element. It was dropped from the React output. A bound `:key="'x'"` already worked on a component; on a native element outside an `r-for`, React output still drops a bound `:key` (unchanged by this release), so use a static `key` there.
  - The branches of an `r-if` / `r-else-if` / `r-else` chain (and of an `r-match`) remount when they switch. When two branches rendered the same component or the same native tag, React reused one instance across the switch, so it carried over: a component's state (two `<DataTable>` branches shared one table, with its page, sort, filter and selection), and for native elements the DOM node itself — an `<input>` kept its typed value and focus, and a CSS transition or animation did not restart. The other five targets remount. Such branches now get distinct keys (`rozie-if-<chain>-<branch>`), unless the author gave a `key`; inside an unkeyed `r-for` the key also carries the row index, so a switch in one row remounts only that row. A lone `r-if`, and chains whose branches are different tags, are unchanged. Hand-written React JSX (`cond ? <X /> : <X />`) still shares one instance by React's rules; give each a different `key`.

## 0.10.3

### Patch Changes

- 54962c5: Angular: an object or nested array inside a `:class` list is now applied, matching the other targets. `:class="['card', { active: isActive }]"`, or a list holding a prop whose value is an object or array, used to lose those classes on Angular, because Angular's own `[class]` binding only takes plain strings inside a list (and `[ngClass]` rejected them). Such values are now flattened to one class string by the new `rozieClass` helper in `@rozie/runtime-angular`. Plain strings, plain `{ ... }` objects and lists of plain strings bind as before.

  `@rozie-ui/sortable-list-angular`: an object or array `itemClass` / `listClass` (for example `{ 'is-flagged': true }`) now lands on the rows and the list.

- a46443a: Lit: a component that is removed from the page and added back works again. Its mount code (`$onMount`) runs again after a real teardown, as on the other targets, so listeners, observers and engine instances are set up again instead of staying torn down. Moving an element within the same task (remove and re-append before it has torn down) keeps the running instance, as before. Mount code and top-level script statements that run again see the element's retained property values.

  Lit: a prop typed with a `<types>` alias made only of string literals (or only of number literals) is now a plain reflected attribute, so `<my-el mode="compact">` works in HTML. It used to be an `Object` property whose attribute value was parsed as JSON, which failed and left the prop `null`.

  Lit: a plain-HTML or Lit consumer (not compiled by Rozie) can fill ANY slot that passes params through the element's `rozieSlots` property, keyed by the slot name (`default` for the default slot): ``el.rozieSlots = { default: ({ item }) => html`<span>${item.label}</span>` }``. The record was only read for dynamically named slots and names that are not identifiers, so an entry for an ordinary scoped slot was silently ignored. It is now tried first for every scoped slot (portal slots excepted), and a component's `$slots.<name>` check counts a record fill as filled, so content gated by `r-if="$slots.<name>"` (for example command-palette's `icon` / `actions` / `trailing` row slots) renders for a record-only fill. A Rozie consumer's fill and the native `<slot>` fallback work as before.

  Changed — Lit: a component's events no longer bubble or cross shadow roots, as on the other targets. `$emit('name', payload)` now dispatches `new CustomEvent('name', { detail: payload, bubbles: false, composed: false })` on the element. A listener on the element itself (`@name=${…}` in a Lit template, `el.addEventListener('name', …)`, a Rozie consumer's `@name`) works as before. A listener on an ancestor element, or outside the shadow root the element sits in, no longer hears it: listen on the element itself. This also means an outer `@rozie-ui/sortable-list` no longer hears the `start` / `add` / `remove` / `reorder` / `end` events of a list nested inside its rows, so the `e.composedPath()[0]` check is no longer needed. Model `*-change` events already behaved this way.

  Lit: a wrapper that forwards `r-on="$listeners"` to a child Rozie component re-dispatches the child's events on its host for the event types its consumer listens for (`@name=${…}`, `addEventListener`), and keeps doing so after the wrapper is moved in the DOM. More generally, an `r-on` listener object re-attaches as soon as its element reconnects, instead of at the element's next render. Listeners added before the component was defined are not seen (the DOM cannot list them); see Cross-Framework Parity.

  Lit: a component whose first render ran after it had already been removed from the page no longer runs its mount code (`$onMount`, document listeners) while detached, where nothing would tear it down; it mounts when it is added back.

  The `@rozie-ui/*-lit` packages listed here are rebuilt with one or more of these fixes; none of them has a string-union prop.

## 0.10.2

### Patch Changes

- a60b6f6: `.capture`, `.passive` and `.once` now work on template `@event` bindings on every target, not only in `<listeners>`. Before, Svelte and Angular rejected them, Solid warned and bound the handler without the option, and React did the same for `.passive` and `.once` (so a `.once` handler fired every time). Vue and Lit already supported them.

  Where a target's template syntax can't carry the option, the listener is attached with `addEventListener` through a small runtime helper, with the same handler, guards and `$event` as before:
  - React: `.capture` alone still compiles to `on<Event>Capture`; `.passive`/`.once` go through `rozieNativeListeners` on the element's ref.
  - Svelte: a `use:rozieListeners` action (new in `@rozie/runtime-svelte`).
  - Angular: a `RozieListen` directive (new in `@rozie/runtime-angular`), added to the component's `imports` only when used.
  - Solid: `rozieNativeListeners` (new in `@rozie/runtime-solid`) called from the element's ref, so it works on solid-js 1.8.

  `.once` on a child component's event (`<Child @ping.once="...">`) now works on every target too, where React, Svelte, Angular and Solid used to reject it. Each rendered child gets its own once, including each child in an `r-for`: React uses a `useRozieOnce` hook keyed by the loop keys, Svelte a `rozieOnce` wrapper and Solid a `rozieOnceCall` function, each made once per child, and Angular a `RozieOnce` directive on the tag. `.capture` and `.passive` stay a compile error on a component event, since a component event is a callback, not a DOM listener. (React used to emit an `on<Event>Capture` prop that was never called.)

  Angular: the class members that template event bindings call (the wrappers for key and other guards, `.debounce`, `.throttle`, and several listeners merged onto one event) are now `protected` instead of `private`. Strict template type-checking, which the Angular CLI enables by default, rejected the `private` ones with TS2341, so an app compiling `.rozie` source with strict templates failed to build.

## 0.10.1

### Patch Changes

- b52bd14: Emitter fixes:
  - React: `@change` on an `<input>` or `<textarea>` now listens to the DOM `change` event, which fires when the user commits an edit (on blur, or Enter in a single-line input), as on the other five targets. It used to compile to React's `onChange`, which fires on every keystroke. The listener is attached through the element's `ref` by a new `@rozie/runtime-react` helper, `rozieNativeListeners`; an author `ref` or bound `:ref` on the same element keeps working, and `.once`, `.passive` and `.capture` become listener options (`.once` fires once even across re-renders). `<select>` and checkbox, radio and file inputs keep `onChange`, where React's event already matches the DOM one. An input with both `r-model` and `@change` no longer merges the two into one per-keystroke handler.
  - React: top-level helpers that call each other (`ping` calls `pong`, `pong` calls `ping`) no longer throw `Cannot access 'pong' before initialization` on the first render. The call to the helper declared later goes through a ref kept up to date after its declaration; a `$computed` that calls one of them is placed after that update, and the earlier helper's dependencies include what the later one reads, so a `$watch` or `$computed` calling it still re-runs when that state changes.
  - React, Angular and Solid: `$data.n++` / `$data.n--` (and a model prop's) as a template event handler or `<listeners>` handler goes through the state setter. React emitted `n++` on the `useState` constant (a TypeError on click), Angular and Solid emitted `n()++`, which does not compile.

- 05cb9db: Emitter fixes for strict TypeScript consumers of the generated source:
  - Vue: a nullable value bound to a string ARIA attribute on an HTML element (`aria-controls`, `aria-describedby`, `aria-details`, `aria-errormessage`, `aria-flowto`, `aria-keyshortcuts`, `aria-label`, `aria-labelledby`, `aria-owns`, `aria-placeholder`, `aria-roledescription`, `aria-valuetext`) is emitted with an `undefined` fallback, so a strict vue-tsc consumer compiling the `.vue` source no longer reports TS2322. This now also covers the interpolated form (`aria-label="{{ x }}"`). `aria-colspan`, `aria-rowspan`, `aria-posinset` and `aria-setsize` join the numeric ARIA names that Vue and React already drop when null. Rendering is unchanged (Vue removes the attribute for `null` and `undefined` alike); a binding on a component tag is left as written.
  - Solid: an `r-if` / `r-else-if` / `r-else` inside an `r-for` whose condition reads the loop item lowers to a JSX conditional inside a fragment instead of `Show`, so TypeScript narrows the item in the branch (a union item fed to a `number` slot param no longer fails). The other five targets already narrowed; rendering and updates are unchanged.
  - React: a keyed `r-for` with several root nodes no longer repeats the key on the branches of an `r-if` child (the enclosing `Fragment` already carries it). The repeat was redundant and, when the key expression re-tests the discriminant the branch narrows, failed strict TypeScript (TS2367).
  - Solid: an `r-if` / `r-else-if` whose condition tests a `$props`, `$data`, `$computed` or model value (truthiness, `!!x`, or a `!= null` / `!== null` / `!== undefined` comparison) and passes that value on (a slot param, a function argument, a member access, a child prop) now renders through `Show`'s callback form, so TypeScript narrows the value in the branch the way the other targets already did. Rendering and updates are unchanged; every other conditional is emitted exactly as before, and event handlers keep reading the live value.
  - Angular: inside an `@if` branch that tested a `$props`, `$data`, `$computed` or model value non-null (the same guard shapes), a re-read of that value as a member access, a function argument or a child component input is emitted with a type-only non-null assertion (`picked()!.name`), so an Angular `strictTemplates` build no longer reports TS2531 / TS2345 on it. The assertion is erased by the template compiler; runtime is unchanged and every other binding is emitted exactly as before.
  - Lit: a `model: true` prop with `default: null` types its controllable generic and its public accessor `T | null` (it was `T`, a strict TS2322 on the generated source), matching the other five targets.
  - React: a keyed `r-for` whose only child is an `r-if` / `r-else` chain or an `r-match` no longer repeats the key on the branch elements (the row's `Fragment`, or the `r-match` host element, carries it once). The repeat failed strict TypeScript (TS2367) when the key re-tests the narrowed value.
  - `@rozie/runtime-angular`: the published tarball no longer contains `src/__tests__/rozieModel.test.ts` (the `files` list now excludes test files like every other runtime).

## 0.10.0

### Minor Changes

- cf49212: Compiler fixes found while building `@rozie-ui/select`:
  - `model: true` props follow one rule on every target: controlled while the consumer binds a value (anything but `undefined`), uncontrolled otherwise. Vue (a one-way `:x`) and Angular (one-way, and two-way with the old value written back) used to show a write the consumer had refused. Angular lowers the prop to an aliased input + `<name>Change` output read through the new `rozieModel` (`@rozie/runtime-angular`); the field keeps its `ModelSignal` type. Svelte with a one-way binding keeps the component's write (Svelte cannot tell it from `bind:`).
  - Angular: `$onUpdate` lowers to `ngAfterViewChecked()` (it was an `effect` returning a function, which never ran). An output named like a native bubbling, non-composed event (`change`, `submit`, `reset`, `select`) stops that native event at the host, so a consumer's `(change)` fires once.
  - `$expose` accepts aliased keys (`{ open: openGated }`), inline arrows and methods on all six targets; they were silently dropped. A verb whose name is already a top-level binding is ROZ160.
  - React: body statements are ordered so nothing reads a binding before its declaration on the first render (a `useCallback` listing a later one, a `$computed` calling a `$memo`); primitive literal constants are plain `const`s; `$expose` verbs run in `flushSync` (`react-dom`), so calls in one tick act on each other's state.
  - Lit: a mixed props + `$data` `$watch` getter re-runs on a prop change; lifecycle bodies print each comment once, and one that returns early no longer skips the hooks after it (also Angular).
  - Svelte, Solid: watchers are created before `onMount`, so a `$data` write in `$onMount` fires them. Svelte renames a parameter that shadows a `$data` key (`open$local`).
  - An `r-for` alias named like a `<data>` key or a prop is ROZ161 (every target mis-resolved it).
  - Solid: `<select :value>` re-applies the value when the options change (`rozieSelectValue`, `@rozie/runtime-solid`); `rozieAttr(boolean)` (Solid, React) is typed `'true' | 'false'`, which aria attributes accept.
  - Script partials: a tree-shaken declaration takes its leading comments with it.
  - Vue: a template-hoisted `computed` no longer adds a second `import … from 'vue'`.

## 0.9.1

### Patch Changes

- 9c24bba: React and Solid: a component's own slot props are no longer part of the attribute pass-through spread onto the root element. The rest bucket already skipped declared props and emit-handler props; the slot members the props interface declares (`<name>Slot` and `slots` on Solid; `render<Name>`, `children` for a declared default slot, and `slots` on React) were the missing third group. On Solid a consumer's slot render function was written to the DOM as an attribute holding the function's source (for example `toastslot="({toast:e,dismiss:n})=>…"`), and a `slots` record as a serialized object. A component with no slots compiles to the same rest-bucket code as before. Vue, Svelte, Angular and Lit were never affected.

## 0.9.0

### Minor Changes

- 36aea25: Removed-member tombstones: a `<props>` or `<emits>` entry can now be `name: { removed: '<message>' }` to keep a removed or renamed member visible to typed consumers for a release.
  - **React, Solid and Svelte:** the props interface gains the old key typed `never` under a `@deprecated <message>` note (`onChange?: never` on React/Solid, `onchange?: never` on Svelte for a removed `change` event; `oldName?: never` for a removed prop), and the key is left out of the `Omit<…>` native-attributes base. Before this, a removed event's handler on a component with attribute fallthrough type-checked as the native DOM handler (`<Popover onChange>`) and never fired. The `.d.rozie.ts` sidecar carries the same members.
  - **No runtime presence** on any target: no event, output, prop, input or property is generated for a tombstone. Vue, Angular and Lit output is unchanged.
  - **ROZ158** (error): the component itself `$emit`s a removed event, or reads or writes `$props.x` / `$model.x` of a removed prop. **ROZ159** (error): a tombstone is not exactly `{ removed: '<non-empty message>' }`. A removed event is not reported as declared-but-never-emitted (ROZ152).
  - Tombstones are not written to `rozie-manifest.json` (schema stays v2) and don't appear in generated props and events tables.

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.

## 0.8.0

### Minor Changes

- a9d67cb: Node 24 is now the supported floor for the Rozie toolchain (compiler, unplugin, Babel plugin, CLI). Node 20 reached end-of-life in April 2026; CI now builds and tests on Node 24 only. No toolchain package declares `engines`, so installing on an older Node is not blocked, but it is no longer tested.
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

- a9d67cb: Props types now accept the root element's HTML attributes when a component passes attributes through to a single root element (typed public surface, phase 3).
  - React: `interface XProps extends Omit<React.ComponentPropsWithoutRef<'<tag>'>, …>` — `className`, `style`, `id`, `aria-*`, `data-*`, element-specific attributes (`disabled` on a `<button>` root, …) and DOM listeners typecheck without a cast.
  - Solid: the same with `ComponentProps<'<tag>'>`.
  - Svelte: `interface Props extends Omit<SvelteHTMLElements['<tag>'], …>` replaces `[key: string]: unknown`. **This is stricter:** an attribute the root element does not support, which the old index signature accepted, is now a type error.
  - The component's own props win on a name collision. `children` stays rejected when the component has no default slot, as do the content-replacing `dangerouslySetInnerHTML` (React) and `innerHTML` / `innerText` / `textContent` (Solid).
  - An `<svg>` root gets the SVG element's attributes (`fill`, `stroke`, `viewBox`, …). Any other non-HTML root (a custom element) gets the generic `HTMLAttributes<HTMLElement>` on React and Solid, and Svelte's permissive custom-element entry.
  - Components with `inherit-attrs="false"`, an `r-if` root or a component root are unchanged. Vue, Angular and Lit are unchanged; they already accepted pass-through attributes.

  The `.d.rozie.ts` sidecars (React, Solid, Svelte) carry the same types. Types only — no runtime change.

### Patch Changes

- a9d67cb: `<listeners>` handlers now invoke identically on all six targets. Previously the React, Vue, Svelte, Angular, Solid and Lit emitters each decided on their own how to call a `<listener>` handler, and only Lit got it right.

  The contract, now shared by every emitter through one classifier (`classifyListenerHandler`, exported from `@rozie/core`), applies to plain listeners, `.outside(...)` listeners and `.debounce(...)` / `.throttle(...)` listeners alike:
  - **Method name, member reference or function expression** (`close`, `(e) => close(e)`): called with the DOM event, so a method-ref handler can read `event.target` or `event.composedPath()`.
  - **Any other expression** (`close($event)`, `$data.open = false`): runs as a statement with `$event` in scope. It is never called as a function and never evaluated at setup.

  This fixes the following bugs:
  - **Method-name handlers lost the event.** Vue, Svelte, Angular and Solid called them with no arguments. The Vue and Svelte `.outside` paths did the same.
  - **Inline statements were called as functions.** Vue, Svelte and Angular did `(close($event))($event)`, which throws a `TypeError` or `ReferenceError` when the listener fires.
  - **Function expressions did nothing.** React and Solid emitted `(e) => close(e)` as a bare, no-op statement. Vue `.outside` returned the function without calling it.
  - **Statements under `.debounce` / `.throttle` failed on all six targets.** They were either evaluated eagerly at setup (a `ReferenceError` on `$event`) or had their result called as a function.

  Components whose `<listener>` handlers are method names now receive the event on every target. Handlers that ignore their argument are unaffected, because the call goes through a permissive cast, so a zero-argument method still typechecks.

- a9d67cb: A `$emit('name', …)` written only in `<template>` or only in a `<listeners>` handler is now declared as an event on all six targets. Before, the compiler only collected event names from `<script>`, so a template-only or listeners-only emit lowered its call site without declaring the event:
  - React and Solid had no `on<Event>` prop in the generated props interface (or in the React `.d.ts`).
  - Vue had no `defineEmits`, so `emit` was undefined and clicking the element threw.
  - Svelte never declared or destructured the `on<event>` callback prop, so the handler threw a ReferenceError.
  - Angular had no `output()` field for the event, which is an AOT compile error.

  Lit was already correct: it dispatches a `CustomEvent` at the call site and needs no declaration.

  Angular now types an event as `output<unknown>()` when any template or listeners call passes it a payload, and as `output<void>()` otherwise, matching how script-emitted events were already typed.

  The collected order is `<script>` names first, then `<template>` names in document order, then `<listeners>` names, so every existing component's event order is unchanged. A component with no `<script>` block now gets its template events too. The collision checks that read the event list (ROZ148 for a prop named `on<Event>`, ROZ142 / ROZ981 for reserved and normalization collisions, and the `$expose` name check) now see template and listeners events as well.

- a9d67cb: Lit now converts a union prop's HTML attribute using the whole union, not just its first member. The order of the members in `type: [...]` no longer changes anything.
  - A `[Number, String]` prop, in either order, turns a numeric attribute such as `height="600"` into the number `600` and keeps `height="auto"` as the string `'auto'`. Before, `[Number, String]` turned `'auto'` into `NaN`, and `[String, Number]` never produced a number.
  - A union of `String` with complex members only (for example `[Object, String]`) reads the attribute as a string in any order. Before, an `Object`-first union JSON-parsed the attribute, so a plain string became `null`.
  - `model: true` props follow the same rules. A `[Number, String]` model prop no longer turns `'auto'` into `NaN`, and a `[Boolean, String]` model prop no longer collapses every string attribute to `true`; it now matches the non-model `[Boolean, String]` behavior (`'true'`, `'false'` and a bare attribute are booleans, any other string stays a string).
  - New `@rozie/runtime-lit` export `rozieNumberOrStringAttr`, the attribute converter the regenerated Lit output uses for a Number+String union. Shipped as `patch` like earlier additive runtime-lit exports: it is consumed by generated leaf code, and `@rozie/runtime-lit` versions in lockstep with the fixed toolchain group.

  Unchanged: the non-model `[Boolean, String]` converter, unions without a `String` member (such as `[Element, Object]` or `[Object, Boolean]`), property bindings (which never pass through an attribute converter), and the React, Vue, Svelte, Angular and Solid targets.

- 5abc36f: Lit: a standalone `$onUnmount(() => { … })` now runs when the element is removed. The Lit emitter spliced the callback into `disconnectedCallback` as an uncalled arrow, so the teardown never ran on Lit (the other five targets were unaffected, as was an `$onMount` cleanup return or an `$onUnmount` paired with an `$onMount(fn)`). The body now runs as its own function, so an early `return` in it cannot skip the remaining teardown.

  Leaves regenerated with the fix: `combobox-lit` now tears down its list virtualizer on removal, `command-palette-lit` clears its pending search debounce timer, `data-table-lit` removes its document `pointerdown` listener, and `toast-lit` stops its auto-dismiss timers (which could otherwise fire against a removed element).

- a9d67cb: Emitter fixes:
  - **`.outside` listeners run in the capture phase on every target.** React, Vue, Solid and Lit already dismissed in the capture phase (through their runtime helpers); Angular and Svelte listened in the bubble phase, so the dismissal ran after the consumer's own click handlers. On Angular that undid a handler that repointed a popover at the element just clicked and reopened it, because the dismissal still saw the previous reference. All six targets now dismiss before consumer handlers, see the click target while it is still attached, and ignore a consumer's bubble-phase `stopPropagation` the same way. Angular attaches with `addEventListener(…, true)` (`Renderer2.listen` takes no options) behind a `typeof document` guard for SSR. Components using `.outside` are regenerated (`@rozie-ui/popover` here; the held `@rozie-ui/listbox` in its own entry).
  - **Lit event maps include model change events.** A component with an `<emits>` block now lists each `model: true` prop's `<prop>-change` event in its `Rozie<Name>EventMap`, typed `CustomEvent<T>` with the prop's own type, so `addEventListener('open-change', …)` is typed like the declared events.
  - **Lit: multi-word props observe their kebab attribute.** A non-model prop such as `idBase` or `matchWidth` now declares `attribute: 'id-base'` / `'match-width'`, the same kebab form model props already used (`page-size`). Before, Lit observed the lowercased name (`idbase`), so a static `id-base="…"` never reached the prop. **Breaking for raw-HTML consumers** who wrote the lowercased or camelCase form (`idbase="…"`, `idBase="…"`, which HTML lowercases): write the kebab attribute (`id-base="…"`) or set the property. Single-word props are unchanged.
  - **Static attributes on composed components reach the declared prop on Angular and Lit.** A static `id-base="x"` (or `idBase="x"`) on a Rozie child is now written as the child's input name on Angular (`idBase="x"`; Angular binds a static attribute to an input only under its exact name) and as its kebab attribute on Lit. React, Solid and Svelte already resolved it against the child's declared props, and Vue normalizes it itself.

- a9d67cb: React: a consumer's DOM listener now fires alongside the component's own handler when the component's root element binds its own `@event` and passes attributes through (the default). Before, the root emitted `<el {...attrs} onClick={own}>`, and JSX's last-wins rule silently dropped the consumer's `onClick` — while Vue, Svelte, Solid and Lit already fired both. The root now emits `{...mergeListeners({ onClick: own }, pickListeners(attrs))}` after its merged `className`, so both handlers fire (own first) and the merged class is never re-applied.

  `@rozie/runtime-react` gains `pickListeners`, the React port of the Solid helper: it filters the pass-through bucket down to function-valued `on*` keys before the merge.

  Every React `mergeListeners(...)` events partial is now typed with `satisfies <element props> & Record<string, unknown>`, so its handlers get the same `$event` type they would have as JSX props — previously the listener-merge partial (e.g. `r-on="$listeners"` plus a local `@click` with `inherit-attrs="false"`) emitted an untyped `$event`, an implicit-`any` error under a strict consumer tsconfig.

## 0.7.5

### Patch Changes

- 4f2148d: Fixed a Solid-target compile bug: a component root with an owned `class`/`style` AND a
  directly-bound native listener compiled the R6 all-fire listener merge over the WHOLE
  pass-through props bucket, letting a consumer's own `class`/`style` silently overwrite the
  component's. The Solid emitter now filters that merge down to just its listener keys
  (`@rozie/runtime-solid`'s new `pickListeners`), and a root `style` bound before an opaque
  attrs spread now merges with the consumer's `style` instead of being replaced by it.
  Recompile any `.rozie` file targeting Solid to pick up the fix.
- 4f2148d: Eleven emitter/diagnostic fixes across five targets, closing a cluster of cross-target
  correctness gaps found while hardening `@rozie-ui/data-table` for its own release (the N-01
  through N-05 series) plus two standalone emitter-scope bugs found elsewhere.

  **React — N-01: a merged same-event handler now sees the fresh model value.** When `r-model`
  and a colliding same-event `@handler` (e.g. `r-model` plus `@change` on the same element) are
  folded into one arrow function, the folded-in handler previously read the React `useState`
  render const from BEFORE the model write landed — `setState` is async, so the other five
  targets (which read a signal/ref) saw the new value while React saw the stale one. The emitter
  now shadows the stale render const with a `const <local> = <committed>;` declaration inside the
  merged arrow, so every statement after the model write sees the value that was just written.
  Emitter-only; no author-visible change unless you rely on the emitted output directly.

  **Vue — N-03: the `inherit-attrs`/`inherit-listeners` opt-out now actually opts out.**
  `inheritAttrs: false` is now correctly emitted via `defineOptions({ inheritAttrs: false })` when
  a component declares the opt-out. Previously the opt-out was silently inert on the Vue target —
  undeclared attributes and listeners kept falling through to the wrapper element regardless.
  **BEHAVIOUR CHANGE for Vue consumers of any component that declares this opt-out:** a component
  that already sets it now genuinely stops Vue's attribute/listener fallthrough onto its wrapper
  element — matching what the other five targets have always done. If you were relying on the
  old (buggy) fallthrough-despite-opt-out behavior on Vue specifically, you will see a difference.
  Every published leaf that declares the opt-out ships this change as part of its own release note
  in this same wave (`@rozie-ui/chartjs-vue`, `@rozie-ui/codemirror-vue`, `@rozie-ui/data-table-vue`,
  `@rozie-ui/fullcalendar-vue`, `@rozie-ui/rete-vue`, `@rozie-ui/tiptap-vue`).

  **Vue — a ternary of two non-nullish branches is no longer wrapped in `?? undefined`.** The Vue
  emitter wraps a gated nullable DOM-attribute binding as `(expr) ?? undefined` and exempts shapes
  TypeScript proves can never be nullish (wrapping those trips `TS2869`, "unreachable right
  operand"). Every conditional expression was previously excluded from that exemption, so
  `c ? 'true' : 'false'` — which can never be nullish — still failed typecheck. A ternary is now
  exempt only when both of its branches are provably non-nullish; a branch normalized to
  `: undefined` still wraps as before.

  **Angular — `<data>` initializers reading `$props`/`$model` are now `this.`-qualified.** A
  `<data>` initializer is class-field position, not template position; it now routes through the
  same expression rewriter used elsewhere with `this.`-prefixing enabled, so `$props.value` /
  `$data.a` / `$model.open` correctly lower to `this.value()` / `this.a()` / `this.open()` instead
  of leaking the bare (undefined) identifier — previously a `TS2304` compile error plus a runtime
  `ReferenceError` had it actually run. All six targets also now recognize `$model` (not just
  `$props`) in this position; a `$model.X` initializer previously slipped past the gate entirely.
  Vue additionally now renders the initializer in _script_ context rather than template context,
  avoiding a latent ref-aliasing bug (`ref(existingRef)` returns the same ref, so a template-context
  render was silently aliasing state rather than copying it).

  **New diagnostic — ROZ150.** A new warning fires when top-level (`Program`-level, outside any
  function) `<script>` code reads `$props.<x>` or `$model.<x>` in setup-once code — a shape that
  is correct on some targets (Angular constructor / class field reads the input's default once)
  but silently stale on others. Diagnostic only; no codegen behavior changes as a result of this
  warning. Extended to also cover a `<data>` initializer reading `$props`/`$model` (a class-field
  position on Angular/Lit, subject to the same staleness).

  **Lit — a computed object key that references a component-scope name is now rewritten in two
  more shapes.** `{ [X]: 1 }` (an object literal) and `const { [X]: v } = o` (a destructuring
  pattern) both previously left a component-scope identifier used as a _computed key_ bare in the
  emitted class body, throwing `"X is not defined"` at runtime — the key is an expression, not a
  binding, and two separate guards were walking past it into binding-position logic. Both shapes
  are now correctly rewritten to `this.X`. Angular carries an identical (intentionally
  byte-mirrored) fix for the same destructuring-computed-key gap in its own class emitter.

  **Solid — a valueless boolean HTML attribute now lowers to `={true}`, not `=""`.** A bare
  attribute (`<input disabled>`) collapses in the IR to a static binding with an empty string
  value; the Solid target rendered that as the literal string `disabled=""`, which fails Solid's
  strict boolean-typed JSX props (`TS2322`). It now emits the JSX boolean form (`disabled={true}`)
  for any attribute name in the shared boolean-HTML-attribute allowlist, matching what React/Vue/
  Svelte already did for this shape.

  **Solid — a scoped slot fill now reads its scope lazily instead of destructuring it.** A
  producer that calls a scoped slot inside a tracked JSX expression (passing a getter-backed
  context object) was met with a consumer emit of `slotName={({ a, b }) => …}` — destructuring
  reads every getter immediately, inside the producer's own tracking scope, so any unrelated
  scope change re-ran the producer's expression and tore down the entire fill (lost focus, reset
  child component state). The fill now binds the context object itself and rewrites every
  scope-param read to a property access on it (`_rozieSlot.a`), tracked by whichever fine-grained
  computation actually reads it. Covers nested fills, reactive vs. mount-once portals, `r-for`
  aliases and expression-local shadowing, shorthand destructuring (`{ label }`), dynamic slot
  names, and dynamic-record keys.

  **Lit + Angular — a bound `<select>`'s value now survives its own not-yet-rendered
  `<option>`s.** Both targets apply an element's own bindings before creating that element's
  dynamic children, so a `<select>` with a value-bound property/attribute had that value applied
  to an _empty_ `<select>` — the browser rejects it and falls back to index 0, silently showing
  (and letting the user commit) the wrong option. Fixed by additionally binding `selected` on each
  `<option>` against the select's own value expression, which is correct the moment each option is
  created and needs no ordering guarantee. React/Vue/Svelte/Solid were already unaffected. An
  explicit author `:selected` still always wins.

  Every fix above is emitter-scoped; per-fix blast radius on the shipped `@rozie-ui` corpus was
  measured individually (mostly zero — no shipped `.rozie`/`.rzts`/`.rzjs` source hits several of
  these shapes today) and the leaves that DO carry regenerated output as a result ship their own
  changeset in this same release (`@rozie-ui/data-table-*` for the `<select>`/N-05-adjacent fixes,
  `@rozie-ui/tiptap-*`/`@rozie-ui/combobox-*` etc. where applicable).

## 0.7.4

### Patch Changes

- b084200: Solid: slot scope values are now passed as lazy getters instead of eager reads.

  A scoped slot invocation used to build its param object as `{ open: open() }`. Because that object is constructed inside the JSX insert that invokes the slot, Solid subscribed the **insert itself** to every signal read while building it — so any change re-ran the insert, re-invoked the consumer's slot function, and replaced the rendered subtree. Emitting `{ get open() { return open(); } }` defers the read into the consumer's own reactive scope, which is Solid's own convention for passing reactive props.

  Observable fix: opening the data-table column menu no longer tears the just-focused trigger out of the DOM, so the documented "Escape returns focus to the trigger" guarantee now holds on Solid as it already did on the other five targets.

  Literals and function-valued expressions are deliberately left as plain properties — neither can read a signal, and wrapping a function would hand the consumer a new identity on every property access.

  Note for consumers: destructuring a slot scope (`({ option, index }) => …`) and spreading it behave exactly as before. The one behavior change is that **assigning** to a scope property now throws `TypeError: Cannot set property x of #<Object> which has only a getter`, where it previously succeeded silently. Writing to a slot scope was never a supported pattern.

  `@rozie/core` is named here even though no file under `packages/core/` changed: the emitter lives in the private `@rozie/target-solid` package, which is bundled into core's published dist (and into `unplugin`, `babel-plugin`, and `cli`). A changeset derived from changed paths alone would ship a toolchain that still emits the bug.

## 0.7.3

### Patch Changes

- 8dbc866: Fixes a `??`/`?:` operator-precedence defect in the React target's slot-invocation emitter that could silently mis-render or throw when a dynamic-name (family) slot's inline fallback was itself a nested `<slot>` invocation (or an interpolation, `r-if`/`r-else`, or `r-match`/`r-case` node) — for example, a `cell-<columnId>` family slot whose fallback content is the generic `#cell` slot.

  `renderInvocationFallback` strips the `{…}` wrap off a single-child fallback so it can be spliced into a `` `${fieldRef} ?? ${fallback}` `` expression. When that fallback child's own emission was already a bare top-level `cond ? a : b` (or `??`-chain) — which is exactly what a nested slot invocation, an interpolation whose author-written expression is a ternary, an `r-if`/`r-else`, or an `r-match`/`r-case` produces — the unparenthesized splice mis-parsed as `(fieldRef ?? cond) ? a : b` instead of the intended `fieldRef ?? (cond ? a : b)`. Because `??` binds tighter than `?:`, an off-type non-function entry in a `slots` record with no generic fill would then either throw `TypeError` (calling `undefined` as a function) or silently render the wrong branch, even though the passed value was itself a valid, truthy fallback node.

  The fix parenthesizes the stripped fallback expression at the single shared strip point in `renderInvocationFallback` whenever the fallback child's own emission is a bare top-level JS expression — `TemplateInterpolation`, `TemplateSlotInvocation`, `TemplateConditional` (`r-if`/`r-else`), and `TemplateMatch` (`r-match`/`r-case`). JSX-element fallbacks and string-literal fallbacks are unaffected — they never reach this branch, so their emitted output is unchanged.

## 0.7.2

### Patch Changes

- 877dbdf: Data-table gains column (horizontal) windowing and content-driven auto-measure — the shared windowing engine's two remaining "what Rozie defers" bullets are closed. Combobox picks up the shared engine's new host-contract stubs as dead code, no behavior change. Command-palette republishes in lockstep, with one genuine bug fix on its Lit leaf. The compiler's inliner gets a small tree-shaking fix that this phase's own pure-helper extraction needed.

  **`data-table` — column windowing.** `virtual` widens from a Boolean to a value grammar: `false` (default, unchanged) | `true` / `'rows'` (unchanged from before — every existing consumer is untouched) | `'columns'` (new: horizontal windowing) | `'both'` (new: both axes). Under column windowing, pinned columns, the active cell's column, and a single in-progress edit's column always stay rendered regardless of scroll position; every header level (including grouped headers) windows on the same slice as the body with a clamped `colSpan`; the dedicated filter row windows the same way; and `focusCell` / `getActiveCell` / `activecell-change` all resolve against the absolute (unwindowed) column index, so off-window columns stay fully addressable through the handle. Fill-drag gets edge auto-scroll on all four container edges — this also closes a pre-existing gap on the row axis, where a fill drag previously could not reach unrendered rows past the top or bottom edge of a row-windowed table either.

  Two consumer-visible consequences: `virtual='columns'` (and `'both'`) moves the `<table>` inside an `rdt-scroll` `<div>` wrapper, the same wrapper row windowing already uses; and the windowed path applies `table-layout: fixed`, so columns stop auto-fitting their content — size them via `:columnSizing`, a `<Column size>` attribute, or the resize handle. `virtual={false}` and `virtual` unset remain byte-identical to before this change; `virtual={true}` / `'rows'` remains byte-behavior-identical to today's row-only windowing.

  The `.d.ts` for `virtual` widens from `boolean` to `boolean | string` on all six leaves — a typed-surface change existing consumers with strict TypeScript will see, even though the runtime default is unchanged.

  **`data-table` — `autoMeasure`.** A new, independent `autoMeasure: Boolean` prop (default `false`). When on, the windowing engine feeds `estimateSize()` a running mean of measured row heights instead of the fixed `estimateRowHeight` seed, so `getTotalSize()` (and the scrollbar it drives) converges toward the true content total on a large table with variable-height rows, instead of staying pinned at `rowCount x estimateRowHeight` forever. The re-feed is hysteresis-gated and anchor-preserving — the topmost rendered row's position holds steady while the estimate refines, so content does not visibly lurch. `estimateRowHeight` is unchanged and un-deprecated: it remains the required first-paint seed (the very first render has zero measurements regardless of `autoMeasure`), and remains the explicit, permanent override when `autoMeasure` is off.

  **`combobox` — engine only, no behavior change.** Gains the shared windowing engine's new required host-contract one-liners (`rowsWindowed()`, `autoMeasureOn()`) preserving today's exact semantics: `autoMeasureOn()` returns `false`, so `windowing.rzts`'s content-driven-estimate accumulator stays dead code here, exactly as before. (A gap-closure during review removed five _additional_ column-axis stub declarations — `colVirtualizer`, `colsWindowed()`, `columnCount()`, `columnSize()`, `forcedColumns()` — that an earlier draft of this same patch had also added under a mistaken premise about the compiler's tree-shaking requirements; they were genuinely dead code with zero callers, verified by tracing every function combobox imports from `windowing.rzts` back to its body. Their removal is folded into this same patch bump since neither of them has shipped to npm yet — see `87-16-SUMMARY.md`.) No new props, no behavior change, regenerated dist only. (Listbox's source gets the identical mechanical `rowsWindowed()`/`autoMeasureOn()` addition, but listbox has never been published — per standing policy this repo does not version or changelog packages that are not yet on npm, so listbox is not part of this changeset; its addition ships whenever listbox itself is first published.)

  **`@rozie/core` (and the rest of the toolchain fixed group) — two compiler-level fixes surfaced by this phase.** `@rozie/target-lit` (inlined into `@rozie/core` / `@rozie/cli` / `@rozie/unplugin` / `@rozie/babel-plugin` at build time) fixes a real bug in Lit's emitted output for any `[Boolean, String]` union prop: Lit's built-in `type: Boolean` attribute converter collapses any non-null static attribute value to `true`, silently discarding a string value. `emitNonModelProp()` now emits a custom `converter.fromAttribute` for this prop shape instead. This is the SAME fix that closes `command-palette-lit`'s `appendTo` bug above — one emitter fix, two visible symptoms. Separately, this phase's own `DataTable.rozie` pure-helper extraction (moving framework-agnostic logic into colocated `.ts` helpers) surfaced a real gap in `inlineScriptPartials()`'s tree-shaking: a script partial that only re-exports a name introduced by its own plain-module import (no local declaration body) was not recognized as a valid tree-shake target, silently dropping the backing import and producing a `TS2304` in the emitted leaves. Both are compiler-level fixes; no `.rozie`-author-visible API change.

  **`command-palette` — lockstep republish, with one genuine fix.** Five of its six leaves have a byte-identical emitted diff from this phase: command-palette composes the _published_ combobox package for its own target at compile time rather than the combobox source, so the shared engine change does not reach those five leaves' bytes at all — this patch keeps them in the same release wave as their combobox peer, per the release-mechanics decision that every published leaf should ride the same windowing engine generation. The Lit leaf is the one exception with a real emitted change: its `appendTo` property's Lit `@property({ type: Boolean })` converter previously discarded a string value (`appendTo="body"`, the documented example) by coercing it to `true` via Lit's default Boolean-attribute converter — the string was silently dropped. It now uses an explicit converter that preserves `true` / `false` / a string value correctly, matching the `[Boolean, String]` union type the prop has always declared.

## 0.7.1

### Patch Changes

- 287dbf2: An emitter fix in the shared public `.d.ts` renderer closes a `TS2300` duplicate-identifier defect that shipped in the published `@rozie-ui/data-table-react` React leaf.

  **`@rozie/core`.** `src/codegen/renderPropsInterface.ts` — the framework-agnostic public `.d.ts` / `.d.rozie.ts` renderer shared by all six targets' `emitTypes.ts` — emitted one `render<Slot>` field (or `children`) per slot OCCURRENCE in `ir.slots` rather than one per DISTINCT slot name. A component that repeats the same named slot across several mutually-exclusive `r-if` render branches therefore minted a public `.d.ts` with duplicate identifiers — a hard TypeScript error, not a lint nit. Now deduped by name, first-occurrence-wins. Every per-target INLINE interface emitter already guarded this same defect class; only the shared public renderer did not.

  **`@rozie-ui/data-table-react`.** The published `0.2.8` tarball's `src/DataTable.d.ts` carried seven duplicated interface members — `renderCell`, `renderColHeader`, `renderDetail`, `renderEditor`, `renderFilter`, `renderSelectAll`, `renderSelectCell` — 14 `error TS2300: Duplicate identifier` occurrences within that file, reproducing the exact renderer defect above. Unpacking the published tarball narrows the blast radius: the duplication lives ONLY in the sidecar `src/DataTable.d.ts`; the package's actual `types` entry is `dist/index.d.mts`, which has one of each field and imports nothing but `react`, and the exports map exposes only `"."` (→ `dist`) and `"./themes/*"` (→ CSS) — `src/DataTable.d.ts` ships inside the tarball but is unreachable through the exports map and unreferenced by the type entry. This is therefore a real defect in the shipped sidecar declarations consumed by IDE and author-side tooling that reads `src/` directly, NOT a break in the ordinary consumer typecheck path (`import` resolution through `dist/index.d.mts` was never affected). This patch republishes the corrected declaration with no runtime or API change.

## 0.7.0

### Patch Changes

- 843ab40: On React, a top-level `.rozie` `<script>` object or array literal const that reads nothing
  reactive (`$props`, `$data`, a computed, or a helper) is now constructed ONCE per component
  instance, matching Vue/Svelte/Angular/Lit/Solid — instead of being rebuilt with a fresh reference
  on every render.

  Before this release, only two narrow shapes were stabilized on React: a member-mutated fresh
  instance (`new X()` / `[...]` / `{...}` later mutated via `.push`/`.add`/etc.) and a const escaping
  into an effect's dependency array. A plain object/array literal outside both shapes — the common
  "engine options" / "plugin list" pattern — silently kept a fresh identity every render, so any
  `$watch` a child component ran on that prop re-fired on every unrelated parent re-render.

  `.rozie` authors do not need to change anything — this is a compiler-side fix. A literal that reads
  anything reactive, or cites a non-stable top-level reference (a helper, a plain `let`, another
  un-stabilized const), is left byte-identical to before: only a literal PROVABLY safe to build once
  gets the new `useMemo(..., [])` wrap.

  No other `@rozie-ui/*-react` leaf package changes: across the full shipped component surface, only
  `@rozie-ui/maplibre-react`'s `PROGRAMMATIC` and `@rozie-ui/tiptap-react`'s
  `STARTERKIT_COLLISION_MAP` qualify for the new stabilization.

  **Changeset scope note.** `@rozie-ui/maplibre-react` was removed from this changeset: it is in the changeset config's `ignore` list, and changesets rejects a changeset that mixes ignored and non-ignored packages (`Mixed changesets that contain both ignored and not ignored packages are not allowed`), which made `changeset status` — and any release run — fail outright. The maplibre leaves are deliberately unpublished, so nothing consumer-facing is lost by the removal.

- 0368a7c: On React, a `$computed` value read bare from inside a `$onMount`-registered callback now
  observes the CURRENT value instead of the first render's frozen snapshot, matching
  Vue/Svelte/Angular/Solid/Lit.

  `$computed` lowers to `const C = useMemo(() => ..., deps)`. `$onMount` lowers to a `[]`-dep
  `useEffect` by contract (mount-once). A long-lived callback registered inside that effect and
  reading `C` bare previously captured the FIRST render's value forever — even though the
  `useMemo` recomputes on every dependency change, React never re-creates a mount-once closure
  to observe the recomputation. The read is now routed through a synced ref
  (`_<C>Ref.current`), the same live-ref treatment already applied to reactive state and model
  props read from a mount body.

  `.rozie` authors do not need to change anything — this is a compiler-side fix. A computed read
  from a non-mount hook (`$onUpdate`), a locally-shadowed name, or a computed read only from the
  template is unaffected, byte-identical.

  No `@rozie-ui/*-react` leaf package requires a version bump from this change: a corpus-wide
  post-lower census (12 `.rozie` files pairing `$computed` with `$onMount`) found zero shipped
  sites that read a computed bare from inside a mount body. The three production workarounds
  this defect otherwise motivated (`FlowCanvas.portTypeOf`, `DataTable.table` /
  `refreshRowModel`, `PdfViewer`'s `$watch` hand-off) all deliberately avoid `$computed` in a
  mount-read position for independent reasons and are left unchanged.

- 4b8a209: ROZ138 (React stale-read) no longer fires when the write it would pair with the read is
  provably unreachable before that read — either because the write sits in a branch that
  `return`s/`throw`s before control can fall through to the read, or because the write and
  the read sit in mutually exclusive `.consequent`/`.alternate` arms of the same `if`
  statement. The diagnostic still fires on the genuine bug shape it was built for: a write
  inside a plain (non-returning) conditional followed by a read after the `if`, and a
  write-then-read within the same branch.

  Previously the validator's dominance test was a raw textual offset comparison with no
  branch/loop reasoning, so a write buried in a `return`ing arm or an `else`-exclusive arm
  still "dominated" every later read in the function body — even though that write could
  never actually run on the same path as the read. On the shipped `packages/ui` corpus this
  produced 24 warnings, 100% of them false positives, concentrated in the two components
  (`SortableList`, `DataTable`) that are already the most carefully engineered against this
  exact React footgun. Narrowing the analysis to two sound control-flow suppressions (still no
  general CFG — no loop-iteration reasoning, no cross-function/async-window reasoning) drops
  that count to 3, all in `DataTable`'s `clampActiveCell`, where a real (if currently harmless)
  React-vs-others control-flow divergence exists.

  `.rozie` authors do not need to change anything — this is a diagnostic-only compiler fix.
  Emitted output is byte-identical across all six targets; no `@rozie-ui/*` leaf package
  requires a version bump.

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

- 4888105: Angular and Lit lowered a component-state write to `this.<name>` inside a non-arrow member
  of an object literal, where `this` is the OBJECT and not the component — so the write landed
  on the object, the component never updated, and nothing was reported. Silent, zero-diagnostic,
  and only on the two class targets; React/Vue/Svelte/Solid close over the binding instead and
  were always correct.

  `redirectNestedThis` exists precisely to repair every emitter-injected `this` that would
  rebind, redirecting it to a `const __rozieSelf = this;` alias. Its guard returned early for
  any top-level non-arrow function, on the reasoning that a top-level function is a promoted
  class method whose `this` is the component. That reasoning does not hold for an object-literal
  member: a top-level `const api = { load() { … } }` is promoted to a class FIELD, so `api`'s
  members have no function parent and read as top-level, yet their `this` is `api`.

  The gap covers every non-arrow object member — method shorthand, getter/setter, and a
  function-expression property — with or without a nested callback. The arrow-property form was
  always correct, and is the reason the fix works: an arrow member of a class-field initializer
  already resolves `this` to the instance, because a field initializer's `this` is the instance
  and an arrow inherits it.

  Two changes, applied to both byte-identical target mirrors. Detection now treats
  object-literal membership as a non-component-`this` context. For the host, when the outermost
  enclosing function is itself an object member there is no function to hold the alias, so the
  field initializer is wrapped in an arrow IIFE that carries it —
  `api = (() => { const __rozieSelf = this; return { … }; })();`. An object nested inside a
  function keeps using the existing function host and emits no IIFE. The IIFE was chosen over
  rewriting methods into arrow properties because it preserves the object's own method
  semantics and is the one mechanism that also covers getters and setters, which cannot be
  arrow-converted at all.

  `$provide(...)` payloads are excluded. `emitContext.bindProvidedValue` already owns that
  seam: it wraps the payload in a host-capturing IIFE, rewrites every `ThisExpression` to a
  `__rozieCtxHost` parameter, and keys its reactivity bridge on finding those `ThisExpression`s.
  Because `redirectNestedThis` runs earlier, an unguarded fix consumed that `this` first and the
  entire reactive `effect(...)` bridge disappeared from every emitted provider — caught by
  Lit's existing context test and now locked by a dedicated case in both targets' fixtures.

  No emitted output changes. A scan of all 218 emitted Angular and Lit files in this repo found
  3497 object literals and 60 non-arrow object member functions, none of which contained a
  `this` — so the shape was latent and the whole-repo rebuild produced zero drift, with
  dist-parity 1049/1049. This closes an authorable correctness hole rather than a shipped
  defect, and no `@rozie-ui` leaf needs regenerating.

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

- eebbe66: ROZ207: the id-keyed registry pair now compiles reactively, and uncovered nested `delete` is no longer silent

  **The registry pair works now.** `$data.reg[id] = spec` (register/update) and
  `delete $data.reg[id]` (unregister) — where `<data>` declares `reg: {}` — now
  lower to a reactive whole-key replace on React, Solid, Angular and Lit, and raise
  no ROZ207. Vue and Svelte already worked via deep reactivity, so the idiom is now
  correct on all six targets. This is the one real-world shape the previous covered
  subset could not reach; you no longer need to hand-write the whole-object-replace
  workaround for it.

  A dynamic index into an array-declared key (`$data.arr[i] = v` with `arr: []`) is
  covered too. The key expression must be a plain identifier, string literal or
  number literal — a call or a computed chain stays flagged, because the array
  lowering re-evaluates the key once per element.

  **Behavior change you can hit (1):** a nested `delete` on a `<data>` key that is
  NOT covered is now a compile ERROR. It previously compiled clean and was silently
  non-reactive on React/Solid/Angular/Lit — the key was removed but no re-render
  fired. The validator simply had no `delete` visitor. Newly flagged:
  `delete $data.arr[i]` on an array-declared key (deleting an array element leaves a
  hole, which is a different semantic from an immutable replace),
  `delete $data.obj.field` (non-computed), `delete $data.a.b[k]` (depth 3), a
  `delete` whose result is consumed as an expression, and a `delete` on a key whose
  declared value is not a literal object. The diagnostic carries a clone-then-delete
  hint: `const next = { ...$data.reg }; delete next[id]; $data.reg = next;`.

  **Behavior change you can hit (2):** `$data.k[0] = v` where `k`'s declared value
  is neither a literal array nor a literal object is now a compile error. It
  previously emitted an array `.map(...)` operation unconditionally, so
  `$data.obj[0] = v` with `obj: {}` shipped `{}.map(...)` — a runtime TypeError.
  An object-declared key now takes the object lowering instead, and the
  genuinely-unresolvable case fails loud rather than emitting broken code.

  **Note on semantics:** a dynamic key written through the new object lowering
  becomes an OWN property, because the compiler emits a computed property in an
  object literal (`{ ...prev, [id]: v }`) rather than a bracket assignment. A key of
  `"__proto__"` therefore adds an own property instead of setting the prototype.
  This matches the whole-object-replace workaround this shape supersedes, and is
  strictly safer than the in-place bracket write it replaces.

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

## 0.5.3

### Patch Changes

- 003ed52: Angular target: consumer-side event bindings on composed component tags now resolve against the callee's declared `$emit` list, which the compiler threads onto the component-tag IR. Resolution is exact match first, then canonical match in first-declaration order, with literal passthrough when the child component never resolved. A resolved match lowers through the same public-name computation the callee's own output-declaration side uses, so the two seams cannot drift apart. This changes the compiled `(output)` binding names on component composition for direct `.rozie` compiler users and correctly serves BOTH authoring conventions at once: camel-authored emits (`$emit('rangeComplete')`, unaliased — the listener previously compiled to a dead hyphenated binding that never fired) and kebab-authored emits (`$emit('sort-change')`, aliased, the data-table / rete / command-palette convention — the public name stays the raw hyphenated string instead of being wrongly camelized).
- 003ed52: Lit target: multi-word `$emit()` names are now dispatched kebab-cased, so they actually reach the consumer's listener. Compiling a component that calls `$emit('regionIn', payload)` previously emitted `dispatchEvent(new CustomEvent('regionIn', …))` — the raw camelCase source name — while the consumer's `@region-in="…"` template binding compiled to a hyphenated `addEventListener('region-in', …)`. `addEventListener` is case-sensitive, so a multi-word emit never fired its listener; single-word names were immune by construction, which is why this went unnoticed. Both `$emit` lowering sites (script-statement position and template/listener-expression position) now kebab-case the dispatched event name using the same algorithm the Lit two-way model event path already used, so the dispatch side and the model path cannot drift apart.
- React, Svelte, and Solid targets: a kebab-spelled `aria-*`/`data-*` attribute bound on a composed component tag (`:aria-label="expr"` or plain `aria-label="str"`) now resolves against the callee's declared prop names and reaches the declared camelCase prop (`ariaLabel`), matching the behavior Angular, Lit, and Vue already had. Genuine passthrough attributes — no declared match, or a callee the compiler could not resolve — keep the existing hyphen-preserving behavior, and native DOM elements are unaffected.
- New cross-target event-name diagnostics closing the last two silent failure modes in the event-name contract: (1) ROZ997 — a component that declares two `$emit` event names differing only by kebab/camel/snake word-separator spelling (`sort-change` / `sortChange` / `sort_change`) is now a hard compile error. Such a component always compiled to broken output — React and Solid declare the same `on…` callback field twice on one props interface (a TS2300 for every strict-TS consumer) and collapse both emits onto one callback at runtime, while a kebab/camel pair also declares duplicate Angular `output()` class fields (invalid TypeScript) and colliding Lit dispatch names — so rejecting it is a fix, not a tightening; settle on one spelling. (2) ROZ998 — a listener bound on a composed component tag that names an event the resolved child does not declare (neither exactly nor by kebab/camel equivalence) now warns, with a did-you-mean suggestion and the child's declared event list. Native DOM events stay silent (`@click` on a component tag is legitimate — a ~95-name allowlist sourced from the MDN / UI Events event references), as do the Rozie runtime's own `keynav-*` events. A child the compiler could not resolve stays silent, exactly as before.

## 0.5.2

## 0.5.1

### Patch Changes

- Solid emitter fix: `@event` handlers now correctly rewrite a destructured reactive-portal slot-scope parameter. A component consuming a slot scope shape like `#linkEditor="{ setLink, unsetLink, close }"` and wiring `@click="unsetLink()"` previously emitted a bare, un-rewritten `unsetLink` identifier on the Solid target — a runtime `ReferenceError`, since `unsetLink` is only in scope as a property of the slot-scope render-prop argument, not as a free variable. Every other Solid attribute-expression path (bindings, interpolations, spreads) already rewrote such a parameter to the scope accessor; event handlers were the one code path that did not.

  `@rozie/cli`, `@rozie/unplugin`, and `@rozie/babel-plugin` all bundle `@rozie/core`'s compiler and therefore carry this fix too, even though none of their own source changed.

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

## 0.3.2

### Patch Changes

- **Fixed (React, 3 seams) — `$onMount` staleness.** A callback registered inside `$onMount` runs once, but it used to close over the values present on the FIRST render and keep reading them forever. Three read kinds are now mirrored through synced refs so the mount-registered callback stays live:
  - **Prop reads** — `$props.x` read inside `$onMount` now resolves through a synced ref.
  - **Helper calls** — a `<script>` helper invoked inside `$onMount` now resolves through a synced ref, so the helper's own captured state is current at call time rather than at mount time.
  - **`$emit` handler props** — the emitted `on<Event>` prop read inside `$onMount` is mirrored too, so a consumer that swaps handler identity after mount actually gets called. This is what makes engine-callback components (rete, fullcalendar, embla, flatpickr, sortable-list) deliver events to the CURRENT handler.

  Because the emitted `useEffect` dep array is now honest about what it reads, the accompanying `// eslint-disable-line react-hooks/exhaustive-deps` suppression is no longer emitted on the mount effect.

- **Fixed (React + Solid, 4 seams) — component-tag prop delivery.** Props addressed to a CHILD COMPONENT are no longer renamed through the DOM attribute map. The map exists to translate authored attribute names to their DOM/JSX spellings on native elements; applying it to a component tag silently renamed — and therefore dropped — props the child had actually declared (`readonly`, `tabindex`, `for`, and friends).
  - `r-bind` with **literal** keys on a component tag (React + Solid).
  - `r-bind` with **dynamic** keys on a component tag (React + Solid). The dynamic path routes through the new `normalizeComponentAttrs` runtime helper, which strips the same prototype-pollution key set as `normalizeAttrs` but does **not** apply the DOM alias table — so the security strip survives on every tag kind. No security regression.
  - Solid `:attr` bindings on a component tag are likewise no longer remapped.

- **Fixed:** `reservedNames` — `normalizeComponentAttrs` is now reserved on Solid, so an author `<data>` key cannot shadow the auto-injected bare-name runtime import.

The target emitters are bundled into `@rozie/core` and inlined into `@rozie/cli`, `@rozie/unplugin` and `@rozie/babel-plugin` — every fix above changes emitted output for every consumer compiling through any of those entry points.

## 0.3.1

### Patch Changes

- **Fixed:** slot params that resolve to a script function are typed callable again (`(...args: any[]) => any`), reversing the 0.3.0 regression that typed documented render-prop callbacks (`toggle`, `retry`, `setFilter`, …) as `unknown` in the published `.d.ts`. `r-for` loop vars correctly remain `unknown` — that half of the 0.3.0 change was right and is unchanged. (`inferParamType`/`renderPropsInterface` — consumed by all six targets' `emitTypes.ts`.)
- **Fixed:** Lit no longer swallows a static `key="…"` attribute — the strip is now narrowed to the binding form (`:key="expr"`), matching the Svelte/Angular filter shape. A bound `r-for` loop key is still consumed by `repeat()`'s key function, never emitted as a DOM attribute.
- **Fixed:** Lit derived-`$watch` NaN comparison now matches React (`Object.is`) — a NaN-valued derived getter no longer re-fires the watch callback on every cycle the base prop's setter ran.
- **Fixed:** Lit `:class` bound to a null-defaulted prop drops the attribute instead of rendering `class="null"`, matching React/Vue.
- **Added:** `ROZ209` — an `$emit` event name that cannot lower to a valid JS identifier (e.g. `update:foo`, `a.b`) is now a compile error, with a hint pointing two-way-binding authors at a `model: true` prop instead of Vue's `update:x` convention.
- **Note (0.3.0 behavior change, documented late — no further behavior change in this release):** React `$watch` dep arrays for a derived member-chain getter now evaluate the getter's chain eagerly, including on first render — crash-parity with Vue/Solid/Svelte/Angular. See the [`$watch` guide](https://github.com/rozie-js/rozie/blob/main/docs/guide/features.md#watch-getter-cb--react-to-value-transitions) for the consumer-facing note.

## 0.3.0

### Minor Changes

- Add the `$memo(fn, keyFn)` core primitive for memoizing an expensive derived computation against an explicit dependency key, plus the `ROZ146` misuse diagnostic (rejects `$memo` calls that don't fit the `(fn, keyFn)` shape). The cache is strict-null-safe — a `null`-keys sentinel plus a locally-captured, property-cast cache shape so a `null`/`undefined` key never collides with "no cache yet".
- Add the `ROZ147` Lit inherited-DOM-property prop-name validator, which rejects a Lit-targeted prop name that collides with a property Lit's base `ReactiveElement`/`HTMLElement` already defines (shadowing hazard). The `ROZ142` known-safe corpus (already-vetted DOM-method-shaped prop names) is exempted so existing components don't regress.
- Retire `ROZ144` — array-form `:style` (`:style="[{color},{fontSize}]"`) is now uniformly supported across every target, including the Angular `[attr.style]="__rozieMergeStyle(...)"` merge path and the react/solid/lit/svelte runtime normalizers. What was previously a hard compile error is now a supported author pattern.
- Narrow `ROZ207` to exempt the covered nested-`$data` subset (a `$data` object literal whose nested member is read-and-written in the same tick), with reactive lowering for that subset on react, vue, svelte, solid, angular, and lit — previously this shape either mis-lowered or was rejected outright depending on target.
- Scope `ROZ208` down to `$refs`/`$slots` sigils specifically inside `<data>` initializers, with per-target data-init sigil lowering on all six targets (angular/lit lowered first, then react/vue/svelte/solid) — other `<data>` initializer shapes that were incorrectly caught by the old, broader `ROZ208` now compile.
- Synthesize Lit slot scope-param types via a shared helper rather than leaving them typed as `unknown`.
- Rewrite the Angular `new URL(lit, import.meta.url)` pattern to a hoisted `?url` import — `import.meta.url` breaks Angular AOT (`project_angular_aot_no_import_meta_url`), so the emitter now avoids emitting it at all.
- Dedup the last-import / hoisted-type-decl boundary comment (previously duplicated onto both the last top-level import and the first hoisted type declaration) and the vue/svelte splice-seam boundary dedups (after-side + leading splice, entangled trailing splice) that produced duplicate or malformed seams in some `<script>` rewrite shapes.
- **This series' 8 emitter seam fixes**, closing gaps found while regenerating the `otp`/`embla` leaves and auditing their neighbors:
  - React: map `autocorrect` correctly (was dropped/miscased) and keep `spellcheck` native-cased on Solid.
  - React + Solid: keep emit-handler props (`onChange`/`onComplete`-style) out of the root DOM fallthrough spread — previously a declared emit handler landed in both the direct prop call and the attrs/rest spread, firing every consumer handler twice.
  - Lit: drop a nullish attribute for a nullable provably-primitive prop read instead of rendering the literal string `null` through the attribute binding.
  - Lit: strip `r-for` loop keys from the emitted element instead of leaking them as literal DOM attributes.
  - React + Lit: dep a derived-getter `$watch` on its tracked read path, not the base prop's identity, so the watcher actually fires on the value it derives from.
  - React: stop typing unresolved `r-for` slot-context params as callable (`() => void`) in the emitted public `.d.ts` — they're now `unknown`, matching what the runtime actually hands the caller.
  - Angular: the same nullish-attribute-drop fix as the Lit case, applied to Angular's `[attr.*]` property-binding path.

  The target emitters are bundled into `@rozie/core` and inlined into `@rozie/cli`, `@rozie/unplugin`, and `@rozie/babel-plugin` — every one of these fixes changes the emitted output for every consumer compiling through any of those entry points.

## 0.2.1

### Patch Changes

- c279a7e: Fix the `@rozie/target-lit` emitter's `$attrs` auto-fallthrough skip-list to always exclude the reserved `data-rozie-ref` attribute (compiler bookkeeping, never a consumer prop). Without this fix, a parent-assigned `ref=` on a compiled Lit component's own host tag could clobber that component's own internal `data-rozie-ref` markers via attribute fallthrough re-application. The Lit emitter is bundled into `@rozie/core` (and therefore inlined into `@rozie/cli`, `@rozie/unplugin`, and `@rozie/babel-plugin`, all of which compile `.rozie` through core) — this patch corrects the emitted Lit output for every consumer compiling through any of those entry points.

## 0.2.0

### Minor Changes

- 364f4c5: Add the `r-portal="<container-expr>"` element-level teleport directive. Distinct from the pre-existing `<slot portal />` slot-content-INTO-container primitive (`$portals.NAME(...)`, untouched by this change): `r-portal` relocates an ORDINARY template element's own rendered subtree OUT to a container the expression resolves to, using each target's native teleport construct — React `createPortal`, Vue `<Teleport :to :disabled>` (emitter-only; authors still cannot write `<Teleport>` directly, `ROZ926` gates author input only), Solid `<Portal>` under `<Show>`, a new Svelte `roziePortal` action (`@rozie/runtime-svelte`), an AOT-safe Angular `effect()`/`viewChild()` field pair, and a new Lit `RoziePortalController` ReactiveController (`@rozie/runtime-lit`) driving a cached `@query(..., true)` ref.

  A falsy container expression renders the subtree in place — byte-behavior-identical to omitting the directive — so a consumer-facing `appendTo`-style prop can safely default off with zero churn for existing consumers.

  Three new diagnostics (`ROZ990`–`ROZ992`) reject `r-portal` on a `<slot>` (redirect to the boolean `portal` attribute), on a `<components>`-registered child component (v1 limitation — only plain/host elements may portal), and with an empty value.

  Lit is the one target with a real correctness gap to close: `static styles`' shadow-scoped CSS never reaches a light-DOM-relocated element, so the Lit emitter now also pushes the component's own scoped CSS through the existing `injectGlobalStyles` sink whenever `r-portal` is in use — the relocated element already carries the component's scope attribute, so the globally-injected rules match only that component's own elements.
