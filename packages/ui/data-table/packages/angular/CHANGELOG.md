# @rozie-ui/data-table-angular

## 0.12.1

### Patch Changes

- 640a0c2: Regenerated with the Angular compiler fix for prop reads in nested callbacks. A callback that reads the `manual` prop now reads its current value when it runs, instead of the value captured when the surrounding setup code ran. Public API is unchanged.

## 0.12.0

### Minor Changes

- 2a25b6b: ### Added
  - `typedText` on the `#editor` slot scope (`string | null`). When a printable key opens a `custom` editor, it holds that key plus any keys typed before focus reaches the editor; it is `null` for any other opening (`F2`, `Enter`, a click, `editCell`, a row edit) and for every other cell, and goes back to `null` when the edit ends. `value` is unchanged. An `Escape` typed while the editor is opening cancels it, unless your editor calls `preventDefault()` on it; an `Enter` or `Tab` is delivered to the editor's focused control. If the editor never takes focus, an `Enter` or `Tab` leaves it open with its typed text, and the keys typed after it are dropped; keys reach the editor again once it takes focus.
  - `EditorText` and `EditorNumber` take an optional `typedText` prop (default `null`). Given a string they start their draft from it, with the caret at the end, so spreading the slot scope into them makes typing `-5` then `Enter` commit `-5`.

  ### Fixed
  - One-way `data` with no `getRowId`, and a `cell-edit-commit` handler that saves and refetches: when the refetch came back in another order, so that a different record sat at the edited row, the editor a `Tab` had opened on that row stayed open and `Enter` wrote its draft into that other record. Refetched data is now taken for the echo of the table's write only when the record at the edited row equals the record the table wrote, and an open editor stays open only while its row still shows the record it opened on (also when the parent keeps the other records' identity and re-sorts); otherwise the open editor is cancelled and nothing is written. "Equal" compares the data: a JSON or `structuredClone` round-trip of the records the table wrote (nested objects, arrays, `Date`s) keeps the next editor open, as before, while a record the server changed cancels it. A parent whose refetch may return changed or reordered records should pass `getRowId`, so the editor follows its record by id.
  - Lit: the page-size select, the built-in select editor, `EditorSelect` and `FilterSelect` follow their bound value after the user has picked an option (the options' `selected` is now set as a property).
  - `virtual` (row windowing; most visible with `autoMeasure`, which also re-estimates the rows not yet rendered): a scroll to the bottom made while the first rows were still being measured (a "open at the end" scroll right after the data loads, or a fast drag to the bottom) could stop well short of the last row and stay there. The table took the scroll corrections it makes for rows measured above the viewport as the user scrolling away, and judged "at the end" against a height that had already grown since the scroll. A view at the end now stays at the end until the user scrolls up, and a table too short to scroll is never treated as scrolled to its end. A scroll up made while those rows are still measuring is kept: it is no longer undone by a correction computed from the old position, nor taken for a new scroll to the end. For as long as a view sits held at the end (not only while rows first measure) the table sets `overflow-anchor: none` inline on its scroll container (it positions the view itself), and removes it when the hold ends: the user scrolls up, or the row count changes.
  - React, `virtual`: wheeling up through rows not rendered before moved the content further than the wheel — by the difference between each row's real height and `estimateRowHeight`, per row entering the view (measured: 24–36px per wheel tick with 34px rows and the default estimate of 40, up to 54 with variable heights, up to 42 with `autoMeasure`). The browser's scroll anchoring and the table's own correction for those rows both applied; the table now measures newly rendered rows as soon as they are inserted, so only one does. The other targets showed the same on an occasional tick (3–17px), now also gone.
  - `virtual`, a row kept rendered outside the row window (the row being edited, the active row in grid mode): the browser used it as its scroll-anchoring reference, so rows inserted between it and the view when the window moved up pushed the view up by their height, and the window followed. A scroll up from the bottom while the rows there were still measuring (`autoMeasure`) could keep scrolling on its own — on React up to the top. Such a row no longer takes part in scroll anchoring (`overflow-anchor: none` on `.rdt-row-pinned`).
  - `virtual` + `expandable` with a `#detail` panel: opening the panel of a row scrolled just out of view (a script's click on its expander) moved the rows in view down by the panel's height on Solid and Lit. The expander re-takes focus after the toggle, and the browser scrolled it into view; it is now focused with `preventScroll`.
  - `virtual`: a scroll that stopped just short of the bottom while rows were still measuring could be held at the bottom (and carried down as the content grew) when the table's own correction for rows measured above it landed the view on the last pixel, or when the content shrank under it. Only a scroll down to the bottom starts holding it now. When rows are added to a table held at the bottom, the hold ends and its inline `overflow-anchor: none` is removed in the same update (it used to stay until the next scroll); on Svelte the view used to be held again and follow the added rows.

### Patch Changes

- 4f235fd: Regenerated with the compiler's character-reference fix. Static text written with a character reference (`&#8203;` in the data-table placeholder skeleton, `&#8722;` and `&#9744;` on the rete controls) is now emitted as the character itself. What renders is unchanged.

## 0.11.1

### Patch Changes

- 79a1c7a: Bug fixes from the 0.10.x review of the data table. No prop, event, verb, slot, type or CSS class was added, removed or renamed. Some behaviour that an app could have relied on changed, and the template whitespace fix moves a few spaces in rendered text; both are listed under Changed.

  ### Fixed

  **Columns and structure**
  - Columns register again after React StrictMode replays effects (the same unmount-and-remount path `<Activity>` takes when it hides and shows the table) and after a Lit element is removed and re-inserted. The table used to render rows with no columns.
  - Row measurement in a virtual table works after a StrictMode remount and a Lit reconnect.
  - Changing a `<Column>`'s `id` or `field` removes the old column.
  - On Angular, a conditional `<Column r-if>` takes its place in template order instead of moving to the end.
  - When grouped and ungrouped columns are mixed, the empty header cells above an ungrouped column are blank: one label and one select-all checkbox, not two.
  - On Lit, every `<Column pinned>` takes effect. Only the first declared pin used to apply, because Lit registers the columns one at a time. Declared pins keep their declaration order within each rail, and they stop applying once the app or the user sets pinning.
  - `pinned` on a leaf inside a `columns` group entry is honoured. When only some of a group's leaves are pinned, the group header is split: the pinned part sticks and is exactly as wide as the pinned leaves, and the rest scrolls with the body.
  - Lit and Angular no longer add stray spaces inside header labels and group counts.

  **Pages, row indexes and state**
  - With `manual` pagination, `focusCell`, `editCell` and `editRow` take the same absolute row index that `getActiveCell`, `active-cell-change` and `row-activate` report. A row on another server page changes the page and is focused when that page's rows arrive. This needs `rowCount`; without it the index is clamped to the current page.
  - An out-of-range page (`setPage(999)`) goes to the last page on every target, once rows exist.
  - `page-change` fires only when the page actually changed.
  - A verb called from inside a change handler runs once after the change instead of being dropped.
  - A sorting, filter or grouping value that is a new object with the same contents no longer resets the page or repeats the announcement. Sort and page can be restored together after mount.
  - Setting `expanded` to `{}` collapses all groups once `expanded` has changed. Writing `{}` while it is still the untouched `{}` is no change, so groups that grouping opened stay open.
  - With column windowing, pinned columns stay at their edge and keep their widths, and the column index counts start-pinned, centre and end-pinned columns in the order they are shown.
  - `toggleAllRows(true)` does nothing in `single` selection mode, and switching to `single` keeps one selected row. On Lit, the row checkboxes follow the change; a box the user had clicked used to stay ticked.
  - Without `getRowId`, `toggleRowExpanded(id)` finds the row by its data `id`; with `getRowId`, by the id it returns.
  - Turning `manual` on or off at runtime takes effect.

  **Editors and editing**
  - Typing into a number column keeps `-`, `.`, `+` and `e`: `-5` then Enter commits -5, `.5` commits 0.5, and `-` then Enter leaves the cell unchanged instead of clearing it. `-5` and `1e3` work on Lit, Angular and Solid as on the other targets.
  - Clicking away from a drop-in editor commits it, so `EditorCheckbox` no longer leaves the keyboard stuck. If the column's validator rejects the value, the editor stays open and keeps focus. After a click-away commit, focus stays on what you clicked when that is outside the grid body.
  - Clicks inside an open editor no longer restart the edit, so a row edit keeps what you typed.
  - Keys typed while a built-in text or number editor is still opening are no longer lost (custom `#editor` columns are unchanged). A fast typist or a barcode scanner sending `99` and Enter commits 99, and Tab or Escape sent in that moment commits and moves on, or cancels, with all the text typed. Keys typed after that Tab or Escape, in a burst that arrives before the first editor has taken focus, are kept too: they seed the next editor, or act on the grid once the editor has closed, so `Ab`, Tab, `42`, Tab fills two cells. A next editor that does not take typed text (a date editor) drops those keys, and the closing key still applies, so it commits nothing. If the editor never takes focus, the closing key is applied after about a second. Before, the keys after the first went nowhere (`99` committed 9, or the editor stayed open), and on React the second key reopened the editor with only that key.
  - An editor opened on a cell right after the previous one closed (Escape, then F2) stays open. On a slow device, the focus return from the closed editor could pull focus out of the new one, which then cancelled it.
  - A drop-in whose commit is rejected keeps focus. In `interactionMode="table"`, Tab from a drop-in commits into its own cell.
  - On Lit, a click inside an open drop-in editor no longer fires `row-activate`.
  - `commitEditing()` commits what a drop-in currently holds. A custom `#editor` that does not commit on blur is cancelled by it, as before, and focus returns to its cell.
  - A custom `#editor` that commits or cancels from its own popup rendered outside the grid (a dialog portaled to `<body>`) returns focus to its cell once that popup is gone, so the grid keyboard works again. Before, focus was left on the page. This holds for a popup that takes a while to close: the table waits for it for up to 5 seconds. If the user had clicked into another control outside the grid, focus stays there.
  - Keys pressed in a table nested inside a `#detail` panel no longer act on the outer table.
  - A dotted `field` (`address.city`) is written back to the nested object, without changing the original.
  - No grid or editor key handling runs while an IME is composing text.
  - A column's `validate` and `aggregationFn` always use the latest function you passed.
  - `EditorNumber` text that is not a number leaves the field unchanged instead of writing `null`. In a row edit the row stays open with its other drafts, and a click on a control outside the grid keeps focus on that control.
  - `EditorCheckbox` left untouched on a cell with no value, or with a value that is not a boolean, writes nothing and fires no event when you click or Tab away.
  - A single-cell commit whose column was removed or moved under the open editor cancels instead of writing into another field.
  - Tab and Shift+Tab between editable cells skip group headers, lazy placeholder rows and nested sub-rows.
  - A row edit no longer commits when the browser window loses focus; it commits after a pointer press outside the editing row.
  - In `GroupBar`, removing a token or pressing Clear no longer drops focus to the page: it moves to the token now in the removed one's place, else the one before it, else the removed column's palette chip (after Clear, the first palette chip).

  **Range, clipboard and fill**
  - Fill copies each source value with its type and no longer rewrites its own source cells or emits `cell-edit-commit` for cells that did not change.
  - On React, a drag-select over an existing range starts a new range. Only the primary mouse button starts a drag, and a cancelled pointer ends it without writing.
  - An empty cell, and a range ending in an empty column, round-trip through copy and paste.
  - `cut()` does nothing outside grid mode.
  - A paste or fill of something that is not a number into a number column (text such as `1,5`, or a boolean, date, object, `NaN` or `Infinity` from a fill) leaves the cell unchanged and is announced as invalid. Before, the cell was cleared.
  - A shift+arrow range at the grid edge no longer leaves a stale range that Delete or Cut then used.
  - A paste cut off at the table edge announces the full count ("2 of 3 cells pasted") and does not count the cells past the edge as invalid.
  - Paste and fill validators see the row's other pasted values.

  **Rendering**
  - React no longer logs a false "no bounded height" warning on a bounded virtual table, and a virtual table with no bounded height gets the warning on all six targets. A table with a fixed height taller than its rows does not warn.
  - Opening a detail panel in a virtual table no longer makes the scroll position jump.
  - Tree rows are indented once per level.
  - With `stickyHeader`, a pinned header cell paints above the unpinned header cells that scroll under it. Its z-index is one above `--rdt-sticky-z`, so an override of that token keeps the order.
  - The filter announcement says "1 result" instead of "1 results", and a paste or fill that changed nothing says "1 cell was invalid or read-only" instead of "1 cells were".

  **Packaging, docs and samples**
  - The Vue package imports the `@rozie-ui/popover-vue` peer instead of bundling its own copy of the popover and floating-ui.
  - The Lit package marks its CSS files as side effects, so bundlers keep the theme imports.
  - All six packages accept the same popover peer range.
  - The Lit usage samples use the attribute names the element observes (`selection-mode`, `sticky-header`, `interaction-mode`, `estimate-row-height`), and the editing samples write the edit back.
  - The expandable-rows sample is split into a nested sub-rows sample and a detail-panel sample, because `getSubRows` and a detail panel do not combine.
  - React and Solid samples bind state through the model events and type-check under strict TypeScript.
  - The README's counts of props, events, handle methods, slots and theme tokens are generated from the source.
  - The Angular package keeps `@angular/forms` as a peer dependency, because the `@rozie-ui/popover-angular` releases its range admits (0.4.0 and earlier) import it without declaring it.
  - The Vue web-types and the Lit custom-elements manifest list each slot once, name the per-column slot families, and keep the case of named prop types.
  - The docs list five built-in editors, say that `aria-colcount` and `aria-colindex` are emitted, count 20 theme tokens, document the editor, filter and group-bar slot params and the `getActiveCell` shape, and say what copy, cut and paste do without the Clipboard API.

  ### Changed

  Behaviour that an app could have relied on:
  - Detail rows no longer open under grouped rows by default. `expandAll` still opens every detail panel.
  - Tab into the grid when nothing on the page had focus before now fires `active-cell-change`.
  - `DetailPanel` shows an object or array value as JSON instead of `[object Object]`.
  - A page change clears the cell range and emits `range-change` and `active-cell-change` when the active cell or range moves to other rows.
  - Typing in the filter box of a numeric column matches the value as text (`12` finds 12, 112 and 120) instead of being read as a number range. A number filter value is an exact match, so choosing `1` in a `FilterSelect` shows only the rows whose value is 1, and `FilterSelect` reports the raw number in `column-search-change`.
  - A sorting or filter value equal to the current one no longer returns the table to page 1.
  - A custom `#editor` that does not commit on blur is cancelled when you press another cell of the same grid; before, it stayed open. Focus moving elsewhere, such as into the editor's own popup, or a press outside the grid leaves it open, and its later `commit(value)` still writes. A row edit commits on click-away.
  - A `data` replacement without `getRowId` that changes the record being edited cancels the edit.
  - Verbs called from change handlers now run once after the change.
  - Number editors are text inputs, without the native spinner and without `inputmode`. Text that is not a valid number (`1,5`, `abc`) is rejected when typed, pasted or filled; a typed one cancels the edit.
  - A select editor (the built-in one and `EditorSelect`, in single-cell and row edit) opened on a value that is not among its options shows the first option and writes it only when you press Enter. Tab, a click away or a blur writes nothing and fires no event. An untouched editor commit keeps the stored type, and a numeric select option is stored as a number.
  - A fill copies the stored source value, not its text; the target column's type rule still applies, so a number column still rejects text that is not a number. Objects and Dates are shared by reference with the source. A fill drag leaves the source plus the filled cells selected; a cancelled fill puts the selection back on the source.
  - Cut clears cells only after the clipboard write succeeds, does nothing when the Clipboard API is unavailable or the write fails, and one cut waits at a time: a second cut while the first write is pending does nothing. A cut clears the records that were cut even if they moved in the meantime, and never re-sends a write the controlled parent did not take.
  - An out-of-range page is clamped to the last page once rows exist; a saved page index survives while the data is still loading. With `manual` pagination, a restored page index is kept, with no `page-change`, until the first non-zero `rowCount` arrives.
  - A validator that returns `true` or nothing (`undefined`/`null`) accepts; any other value rejects.
  - `FilterText` and `FilterNumberRange` apply only when the value changed, so focusing and leaving them no longer fires `column-search-change` or returns the table to page 1. `FilterNumberRange` keeps the other bound when one side changes.
  - Template whitespace follows Vue's rules on every target, which moves a few spaces in rendered text:
    - React, Solid, Svelte and Lit put a space between a group-bar token's label and its remove button.
    - On Angular, the page status ("Page 1 of 3") no longer has a space at each end, and a group-bar token label no longer starts with a space.
    - On Svelte, the `-` between the two `FilterNumberRange` inputs keeps its spaces.
    - On Lit, the stray spaces between inline buttons and spans are gone.

## 0.11.0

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

## 0.10.0

### Minor Changes

- 8113d39: data-table 0.10 freezes the public API ahead of 1.0. This release contains breaking changes; see the [migration guide](https://one-learning-community.github.io/rozie.js/components/data-table-migrating-to-1.0).

  #### Breaking changes

  ##### Every public row index is now absolute

  `editCell`, `editRow`, `row-activate.index`, `getSelectedRange()` and `range-change` now use the same row index as `focusCell` and `getActiveCell`: the row's position after sorting, filtering, grouping and expansion, before pagination. Before, these five used the row's position on the current page, so on page 2 and later the two sets of APIs disagreed.

  **Why:** one index should mean one row. Code like `editCell(ac.rowIndex, c)` with `ac = getActiveCell()` edited the wrong row (or nothing) on page 2+, because `getActiveCell` returned an absolute index and `editCell` read it as a page position.

  **Who is affected:** grid mode (`interactionMode="grid"`) tables with pagination, on page 2 or later; and `row-activate` listeners on paginated tables in **either** mode (table mode too). Page 1, and tables with row windowing (`virtual`), see no change: there the two indices are equal.

  `editCell` and `editRow` now also switch to the page that holds the row before opening the editor, the same way `focusCell` already did.

  Before (Vue template; page 2 of a 10-row-per-page grid):

  ```vue
  <!-- row-activate fired index 0 for the first row of page 2 -->
  <DataTable
    ref="dt"
    interactionMode="grid"
    @row-activate="(e) => open(e.index)"
  />
  <!-- editCell(10, 1) clamped into the current page; it did not reach row 10 -->
  ```

  After:

  ```vue
  <!-- row-activate fires index 10 for the first row of page 2 -->
  <DataTable
    ref="dt"
    interactionMode="grid"
    @row-activate="(e) => open(e.index)"
  />
  <script setup>
  // edits the active cell's row, on any page (rowIndex is null on a header cell)
  const ac = dt.value?.getActiveCell();
  if (ac?.rowIndex != null) dt.value?.editCell(ac.rowIndex, 1);
  </script>
  ```

  React: the same applies to `onRowActivate`, `onRangeChange`, and the `editCell` / `editRow` / `getSelectedRange` handle methods (`const ac = ref.current?.getActiveCell(); if (ac?.rowIndex != null) ref.current?.editCell(ac.rowIndex, 1)`).

  If you need the old page-relative position, convert with `getRowIndexRelativeToPage(index)`.

  ##### `activecell-change` is renamed to `active-cell-change`

  The grid-mode event that reports the active cell is now `active-cell-change`, and its payload type is `DataTableActiveCell` — the same type `getActiveCell()` returns. `DataTableActiveCellChangePayload` is removed. There is no alias: the old name never fires.

  **Why:** every other multi-word event is hyphenated per word (`cell-edit-commit`, `row-activate`, `visible-range-change`). `activecell` was the one exception, and it produced the odd React prop `onActivecellChange`. One payload type for the event and `getActiveCell()` also means one shape to handle.

  **Who is affected:** anyone listening for the event (grid mode, `interactionMode="grid"`), and TypeScript code that imports `DataTableActiveCellChangePayload`.

  | Target  | Before                                     | After                                                         |
  | ------- | ------------------------------------------ | ------------------------------------------------------------- |
  | Vue     | `@activecell-change`                       | `@active-cell-change`                                         |
  | React   | `onActivecellChange`                       | `onActiveCellChange`                                          |
  | Solid   | `onActivecellChange`                       | `onActiveCellChange`                                          |
  | Svelte  | `onactivecellchange`                       | `onactivecellchange` (unchanged — Svelte lowercases the name) |
  | Angular | `(activecell-change)`                      | `(active-cell-change)`                                        |
  | Lit     | `addEventListener('activecell-change', …)` | `addEventListener('active-cell-change', …)`                   |
  | Type    | `DataTableActiveCellChangePayload`         | `DataTableActiveCell`                                         |

  Before (Vue template):

  ```vue
  <DataTable interactionMode="grid" @activecell-change="onMove($event)" />
  ```

  After:

  ```vue
  <DataTable interactionMode="grid" @active-cell-change="onMove($event)" />
  ```

  React:

  ```tsx
  // before
  <DataTable interactionMode="grid" onActivecellChange={(c: DataTableActiveCellChangePayload) => onMove(c)} />
  // after
  <DataTable interactionMode="grid" onActiveCellChange={(c: DataTableActiveCell) => onMove(c)} />
  ```

  ##### `filter-change` is split into `search-change` and `column-search-change`

  The single `filter-change` event is gone. `search-change` fires when the global search string changes, and its payload is the new search string itself (type `DataTableSearchChangePayload`, which is `string`). `column-search-change` fires when the per-column filters change, and its payload is the new `[{ id, value }]` filter array itself (type `DataTableColumnSearchChangePayload`, which is `ColumnFiltersState`). Neither payload is wrapped in an object. `DataTableFilterChangePayload` is removed. There is no alias: `filter-change` never fires.

  **Why:** the old payload had two optional keys and exactly one was ever set, so every handler had to branch on `'globalFilter' in payload`. Two events give two exact payload types. The global event is `search-change`, not `global-filter-change`, because `global-filter-change` already names the `globalFilter` two-way binding channel (`onGlobalFilterChange` on React and Solid, the `global-filter-change` event on Lit, the `globalFilterChange` output on Angular). The same convention gives `sort-change` for `sorting` and `expand-change` for `expanded`. The column event follows the same rule: `columnFilters` pairs with `column-search-change`, as `globalFilter` pairs with `search-change`. The search box narrows all columns; a column filter narrows one.

  **Who is affected:** anyone listening for `filter-change`, and TypeScript code that imports `DataTableFilterChangePayload`. Each write fires its event once; writing both `globalFilter` and `columnFilters` fires one of each.

  | Target  | Before            | After (search)    | After (column filters)   |
  | ------- | ----------------- | ----------------- | ------------------------ |
  | Vue     | `@filter-change`  | `@search-change`  | `@column-search-change`  |
  | React   | `onFilterChange`  | `onSearchChange`  | `onColumnSearchChange`   |
  | Solid   | `onFilterChange`  | `onSearchChange`  | `onColumnSearchChange`   |
  | Svelte  | `onfilterchange`  | `onsearchchange`  | `oncolumnsearchchange`   |
  | Angular | `(filter-change)` | `(search-change)` | `(column-search-change)` |
  | Lit     | `filter-change`   | `search-change`   | `column-search-change`   |

  Before (Vue template):

  ```vue
  <DataTable
    @filter-change="
      (p) =>
        'globalFilter' in p ? (q = p.globalFilter) : (filters = p.columnFilters)
    "
  />
  ```

  After:

  ```vue
  <DataTable
    @search-change="(value) => (q = value)"
    @column-search-change="(next) => (filters = next)"
  />
  ```

  React:

  ```tsx
  // before
  <DataTable onFilterChange={(p) => ('globalFilter' in p ? setQ(p.globalFilter) : setFilters(p.columnFilters))} />
  // after
  <DataTable onSearchChange={(value) => setQ(value)} onColumnSearchChange={(next) => setFilters(next)} />
  ```

  ##### `setRowsPerPage` is renamed to `setPageSize`

  The handle method that sets the page size is now `setPageSize(size)`. It does the same thing: it fires `page-change` with the fresh `{ pageIndex, pageSize }`.

  **Why:** the pagination state calls the value `pageSize`, and so does the `#pager` slot context. The verb was the one place that said "rows per page".

  **Who is affected:** anyone calling `setRowsPerPage` on a DataTable ref, on every target. There is no alias; the old name is gone.

  Before (Vue template):

  ```vue
  <script setup>
  dt.value?.setRowsPerPage(25);
  </script>
  ```

  After:

  ```vue
  <script setup>
  dt.value?.setPageSize(25);
  </script>
  ```

  React: `ref.current?.setRowsPerPage(25)` becomes `ref.current?.setPageSize(25)`.

  ##### The `colId` parameter is renamed to `columnId`

  Every public handle method that takes a column id now names the parameter `columnId`: `sortColumn(columnId, desc?)`, `getFacetedUniqueValues(columnId)`, `getFacetedMinMaxValues(columnId)`, `toggleColumnVisibility(columnId)` and `pinColumn(columnId, side)`. The docs for `columnVisibility` (`{ [columnId]: boolean }`) and `columnSizing` (`{ [columnId]: number }`) use the same word. Slot contexts and event payloads already said `columnId`.

  **Why:** `colId` was the one spelling left over; everything else public (slot scope keys, `columnId` in `#cell` and `#filter`) already said `columnId`.

  **Who is affected:** almost no one. It was only a parameter name, so call sites that pass the id positionally need no change. You are affected only if you wrote a typed wrapper or documentation that repeats the parameter name, for example a wrapper type `(colId: string) => void`.

  Before (typed wrapper):

  ```ts
  const sort = (colId: string) => dt.value?.sortColumn(colId);
  ```

  After:

  ```ts
  const sort = (columnId: string) => dt.value?.sortColumn(columnId);
  ```

  ##### The `maxHeight` prop is removed; use `--rozie-data-table-max-height`

  `maxHeight` is no longer a prop. The `--rozie-data-table-max-height` CSS custom property is the one way to bound the scroll container of a windowed (`virtual`) table. The property already did this on its own, so the prop only duplicated it.

  **Why:** two ways to say the same thing, with a precedence rule between them ("the prop wins, the token is the fallback"). One way is easier to document and to theme.

  **Who is affected:** anyone passing `maxHeight` (React `maxHeight`, Vue/Svelte `maxHeight` or `max-height`, Angular `maxHeight`, Lit `maxheight`). The value is now ignored, and a `virtual` table without a bounded height logs the dev warning. DataTable does not forward a `style` attribute to its own wrapper, so set the token on a wrapper element (or any ancestor, or in your stylesheet).

  Before (Vue template):

  ```vue
  <DataTable :data="rows" virtual maxHeight="400px" />
  ```

  After:

  ```vue
  <div style="--rozie-data-table-max-height: 400px">
    <DataTable :data="rows" virtual />
  </div>
  ```

  React:

  ```tsx
  // before
  <DataTable data={rows} virtual maxHeight="400px" />
  // after
  <div style={{ '--rozie-data-table-max-height': '400px' } as React.CSSProperties}>
    <DataTable data={rows} virtual />
  </div>
  ```

  ##### Column `expandable` is removed

  **What changed.** The per-column `expandable` option (on `<Column>` and in a `columns` entry) is gone.

  **Why.** It did nothing. The expander chevron is its own leading column, switched on by the table-level `expandable` prop, so the per-column flag never controlled anything.

  **Who is affected.** Anyone who set `expandable` on a `<Column>` or a `columns` entry. Delete it; nothing changes. The table-level `expandable` prop is unchanged. In development builds an `expandable` key in a `columns` entry logs an unknown-key warning.

  ```vue
  <!-- before -->
  <Column field="name" header="Name" :expandable="true" />
  <!-- after -->
  <Column field="name" header="Name" />
  ```

  ##### Column `groupable` is renamed to `disableGrouping`

  **What changed.** The per-column `groupable` option (default `true`) is now `disableGrouping` (default `false`). It still only controls whether the column is offered to the `#groupBar` slot as a grouping target. The table-level `groupable` prop, which turns the `#groupBar` host on, is unchanged.

  **Why.** Boolean options in this library default to `false` and are opted into. `groupable` defaulted to `true`, so the way to use it was to write `false`. `disableGrouping` follows the same opt-out naming as the other `disableX` options.

  **Who is affected.** Anyone who wrote `groupable: false` / `:groupable="false"` on a column. A column that wrote `groupable` or `:groupable="true"` can just drop it, since that was the default.

  Vue template:

  ```vue
  <!-- before -->
  <Column field="amount" header="Amount" :groupable="false" />
  <!-- after -->
  <Column field="amount" header="Amount" :disableGrouping="true" />
  ```

  React:

  ```tsx
  // before
  <Column field="amount" header="Amount" groupable={false} />
  // after
  <Column field="amount" header="Amount" disableGrouping />
  ```

  In a `columns` array: `{ field: 'amount', groupable: false }` becomes `{ field: 'amount', disableGrouping: true }`. Per-target prop names for `<Column>`: Vue `:disableGrouping` or `:disable-grouping`, Svelte/Solid/Angular/React `disableGrouping`, Lit `disablegrouping`.

  ##### `expanded` defaults to `{}` and `grouping` to `[]`

  The two-way `expanded` and `grouping` props used to default to `null`; they now default to an empty value: `expanded` to `{}` (nothing expanded) and `grouping` to `[]` (ungrouped). The React/Solid/Svelte/Angular types lose `| null`, and so do the `onExpandedChange` / `onGroupingChange` callback parameters. Passing an explicit `null` is still tolerated and reads as the default.

  **Why:** every other state slice (`rowSelection`, `columnVisibility`, `sorting`, ...) defaults to an empty value of its own type, so these two were the odd ones out, and `null` forced a null check in every consumer.

  **Who is affected:** code that compared `expanded` or `grouping` to `null` (or tested `== null` on the value of a bound model), and TypeScript code that handled the `null` branch. Compare to the empty value instead.

  Grouping still auto-expands its subtrees until you toggle a group: an `expanded` that is empty (`{}`) and untouched counts as untouched. One consequence: binding `expanded` to `{}` while grouping is active now auto-expands the groups until the first toggle; before, a bound `{}` meant everything collapsed. To start with all groups collapsed, bind `expanded` to a non-empty object that matches no row, for example `{ none: true }`: only an empty `expanded` triggers the auto-expand.

  Before:

  ```vue
  <DataTable v-model:expanded="expanded" v-model:grouping="grouping" />
  <script setup>
  const expanded = ref(null);
  const grouping = ref(null);
  const isGrouped = computed(
    () => grouping.value !== null && grouping.value.length > 0,
  );
  </script>
  ```

  After:

  ```vue
  <DataTable v-model:expanded="expanded" v-model:grouping="grouping" />
  <script setup>
  const expanded = ref({});
  const grouping = ref([]);
  const isGrouped = computed(() => grouping.value.length > 0);
  </script>
  ```

  React: `const [grouping, setGrouping] = useState<string[]>([])` and `<DataTable grouping={grouping} onGroupingChange={setGrouping} />`; the callback now receives `string[]`, not `string[] | null`.

  ##### `data-testid` in the table's own DOM becomes `data-rdt-*`

  Five elements the table renders carried a `data-testid`. They now carry a valueless `data-rdt-*` attribute instead, and the table's own DOM has no `data-testid` at all:

  | Before                                   | After                          |
  | ---------------------------------------- | ------------------------------ |
  | `data-testid="paste-announce"`           | `data-rdt-paste-announce`      |
  | `data-testid="range-announce"`           | `data-rdt-range-announce`      |
  | `data-testid="sortfilter-announce"`      | `data-rdt-sortfilter-announce` |
  | `data-testid="fill-handle"` (two places) | `data-rdt-fill-handle`         |

  **Why:** a `data-testid` baked into a library's production DOM collides with the consuming app's own test-id conventions (and its test-id attribute configuration), and it was never documented. A library-prefixed attribute cannot collide.

  **Who is affected:** anyone whose tests selected one of those test ids, for example to read the live-region announcement text.

  Before:

  ```ts
  await page.getByTestId("range-announce").textContent();
  screen.getByTestId("paste-announce");
  ```

  After:

  ```ts
  await page.locator("[data-rdt-range-announce]").textContent();
  container.querySelector("[data-rdt-paste-announce]");
  ```

  ##### The supported class hooks are narrowed to nine

  The docs used to promise that every `.rozie-data-table*` / `.rdt-*` class name was stable. That promise is narrowed to the nine hooks the docs now list: `.rozie-data-table-wrap` (component root), `.rozie-data-table` (the `<table>`), `.rdt-th` (header cell), `.rdt-tr` (row), `.rdt-td` (body cell), `.rdt-toolbar`, `.rdt-pagination`, and the new empty-state row's `.rdt-empty` and `.rdt-empty-cell`. Every other `.rdt-*` class is internal and may be renamed or removed in any release. No class was renamed in this release. The `--rozie-data-table-*` tokens are the primary theming surface.

  **Who is affected:** stylesheets or tests that target `.rdt-*` classes outside the nine. Move to a supported hook or a token, or pin the exact version.

  ##### data-table runs on @tanstack/table-core 9

  The peer range is now `@tanstack/table-core` `^9.3` on all six packages. table-core 8 is dropped.

  **Why:** the engine moved to table-core 9. The type, pinning and slot changes below follow from it.

  **Who is affected:** everyone. On table-core 8, stay on `@rozie-ui/data-table@0.9`.

  Before:

  ```bash
  npm i @rozie-ui/data-table-react @tanstack/table-core@^8 @tanstack/virtual-core @rozie-ui/popover-react
  ```

  After:

  ```bash
  npm i @rozie-ui/data-table-react @tanstack/table-core@^9.3 @tanstack/virtual-core @rozie-ui/popover-react
  ```

  - **Subpath and module format.** The packages also import `@tanstack/table-core/store-reactivity-bindings`; add it next to `@tanstack/table-core` in any bundler allowlist. table-core 9 is ESM-only, and the React, Solid and Lit `dist/index.cjs` `require()` it. That works on Node 22.12 or later and through bundlers. A CommonJS-transforming test runner such as Jest needs `transformIgnorePatterns` to let `@tanstack/table-core` through.
  - **Types.** `VisibilityState` becomes `ColumnVisibilityState`; `RowSelectionState` is `Record<string, true>` (a deselected row is absent, never `false`); the slot `column` is `TableColumn<any, any, unknown>`, whose methods lose `this` when destructured, so call `column.getIsPinned()`; `getColumnDefs()` returns v9 `ColumnDef<any, any, any>[]` (`sortFn` key, `{ aggregate }` aggregation object).
  - **Multi-level grouping.** A custom `aggregationFn(columnId, leafRows, childRows)` receives the sub-group rows as `childRows`; before, they were the group's records. Use `leafRows` for the records. Single-level grouping is unchanged.
  - **`data-agg-cell`.** On a group row, the attribute is now present only on cells of columns that declare an `aggregationFn`; it is gone from select, expander and non-aggregating cells.
  - Unpinned cells render as in 0.9.x.

  ##### Column pinning uses `start`/`end`

  `columnPinning` is `{ start: string[], end: string[] }` and `pin-change` carries it. `pinColumn(columnId, side)`, `<Column pinned>` and `columns[].pinned` take `'start' | 'end'` (`pinColumn` also `false`). Under `dir="rtl"` a `start`-pinned column now sticks to the right edge.

  **Why:** table-core 9 pins to logical edges, and a physical `left` was wrong in right-to-left layouts.

  **Who is affected:** code that writes or reads a `columnPinning` value, calls `pinColumn`, or declares `pinned`. `'left'`, `'right'` and `{ left, right }` still work as input, mapped to `start` and `end`, with one development-build `console.warn` per table. (In TypeScript, the `{ left, right }` object no longer type-checks against `columnPinning`; `pinned="left"` and `pinColumn(id, 'left')` still compile.) That support is removed in 2.0. The header menu's default labels stay "Pin left" and "Pin right"; localize them through `labels` in an RTL app.

  Before:

  ```vue
  <Column field="name" header="Name" pinned="left" />
  <!-- columnPinning = { left: ['name'], right: [] } -->
  ```

  After:

  ```vue
  <Column field="name" header="Name" pinned="start" />
  <!-- columnPinning = { start: ['name'], end: [] } -->
  ```

  ##### Props are typed

  The enum-like props, `columns` entries and change handlers carry real TypeScript types, and the package root exports them (`DataTableSelectionMode`, `DataTableInteractionMode`, `DataTableVirtual`, `DataTableColumnPin`, `DataTableColumnPinInput`, `DataTableEditorType`, `DataTableColumnAlign`, `DataTableColumnConfig` and the other config types).

  **Why:** a typo in `columns={...}` or a wrong enum value should fail at compile time, not warn at run time.

  **Who is affected:** TypeScript consumers. The runtime did not change.
  - `columns` entries are checked: `feild`, or an `editor` outside `'text' | 'number' | 'select' | 'checkbox' | 'date' | 'custom'`, is a type error. `selectionMode` takes `'multiple'`, not `'multi'`.
  - A group entry takes only `id`, `header` and `columns`, and needs `id` or `header`. Leaf-only options on a group (such as `sortable`) are a type error. The runtime always ignored them, and dropped a group with neither `id` nor `header`.
  - A `columns` array kept in an unannotated `const` no longer type-checks: TypeScript widens its literals (`editor: 'select'`, `align`, `pinned`, the `filterFn` / `sortingFn` / `aggregationFn` names) to `string`, and the prop rejects them with TS2322. Annotate the array as `DataTableColumnConfig[]`, or write `satisfies DataTableColumnConfig[]`. Inline `columns={[...]}` arrays are unaffected.
  - Each state slice's change handler takes the slice type, so `useState<PaginationState>` setters plug in directly. `RowSelectionState` holds only `true`.
  - Angular, under `strictTemplates`: write `[virtual]="true"`. A bare `<rozie-data-table virtual>` is checked as `""` and fails with TS2322.

  Before:

  ```tsx
  const [page, setPage] = useState<any>({ pageIndex: 0, pageSize: 10 });
  const columns = [{ field: "status", editor: "select" }];
  <DataTable
    data={rows}
    columns={columns}
    pagination={page}
    onPaginationChange={(p: any) => setPage(p)}
  />;
  ```

  After:

  ```tsx
  import type { PaginationState } from "@tanstack/table-core";
  import type { DataTableColumnConfig } from "@rozie-ui/data-table-react";

  const [page, setPage] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 10,
  });
  const columns: DataTableColumnConfig[] = [
    { field: "status", editor: "select" },
  ];
  <DataTable
    data={rows}
    columns={columns}
    pagination={page}
    onPaginationChange={setPage}
  />;
  ```

  #### Added
  - `disableToolbar` hides the toolbar above the table (the search box and the Columns menu). The `globalFilter` model still filters.
  - `disableColumnMenu` hides both column menus: the toolbar Columns menu and the ⋯ options menu in each header. The search box stays.
  - `disablePager` hides the pager controls. Pagination still applies, so the body shows one page of `pageSize` rows; set a large `pageSize` to show every row.
  - `pageSizeOptions` sets the rows-per-page choices (default `[10, 25, 50, 100]`). If the current page size is not in the list it is added, and the list is shown in ascending order.

    ```vue
    <DataTable
      :data="rows"
      :disableToolbar="true"
      :pageSizeOptions="[5, 20, 50]"
    />
    ```

  - New column options, on `<Column>` and in `columns` entries, all default `false`: `disableResize` removes the column's resize handle; `disableHiding` leaves it out of the Columns menu and drops its "Hide column" action; `disablePinning` drops its Pin left / Pin right / Unpin actions. A column with both `disableHiding` and `disablePinning` shows no header menu. These remove built-in UI only: the `toggleColumnVisibility()` and `pinColumn()` handle verbs and the `columnVisibility` / `columnPinning` / `columnSizing` models still act on the column.

    ```vue
    <Column
      field="id"
      header="ID"
      :disableResize="true"
      :disableHiding="true"
      :disablePinning="true"
    />
    ```

  - The `editor` column option accepts `'date'`: a built-in native `<input type="date">` that commits an ISO `YYYY-MM-DD` string. Before, `editor="date"` warned and fell back to a text input, and the date input was only reachable through `editor="custom"` plus the `EditorDate` drop-in (which still works).
  - A `#toolbar` slot replaces the whole built-in toolbar (search box and Columns menu). Its context (type `DataTableToolbarSlotContext`):
    - `globalFilter` — the current search string.
    - `setGlobalFilter(value)` — searches through the same path as the built-in box, so `search-change` fires.
    - `columns` — every leaf data column as `{ id, label, visible, hideable }`. The built-in Columns menu lists the ones with `hideable: true`.
    - `toggleColumn(columnId)` — shows or hides a column, like a Columns-menu checkbox (`visibility-change` fires). It also works on a column marked `disableHiding`: the per-column disables only remove built-in UI.
  - A `#pager` slot replaces the whole built-in pager. It is named `pager`, not `pagination`, because `pagination` is the model prop. Its context (type `DataTablePagerSlotContext`):
    - `pageIndex` — the current page, 0-based.
    - `pageCount` — the number of pages.
    - `pageSize` — rows per page.
    - `pageSizeOptions` — the rows-per-page list the built-in select offers, with the current size included.
    - `canPrev` / `canNext` — whether there is a previous / next page.
    - `prev()` / `next()` — go back or forward one page, like the built-in buttons.
    - `setPage(index)` — go to a page (0-based).
    - `setPageSize(size)` — change rows per page, like the built-in select.

    `disableToolbar` / `disablePager` hide the region even when the slot is filled, and windowed rows still hide the pager. On React the slots are the `renderToolbar` / `renderPager` props; both context types are exported from every package.

    ```vue
    <DataTable :data="rows">
      <template #pager="{ pageIndex, pageCount, canPrev, canNext, prev, next }">
        <button :disabled="!canPrev" @click="prev()">Back</button>
        Page {{ pageIndex + 1 }} of {{ pageCount }}
        <button :disabled="!canNext" @click="next()">Forward</button>
      </template>
    </DataTable>
    ```

  - A `labels` prop replaces the text the table renders on its own: the search box, the Columns menu, header menu items, button and checkbox names, the pager, and the screen-reader announcements. Pass any subset; keys you leave out (or set to `null`) keep the English default. Text that carries a number or a name is a function, so a translation can change the word order. Binding a new `labels` object updates the text in place, without remounting the table. On Vue, Svelte and Solid a key changed in place on a reactive labels object also updates it; on React, Angular and Lit pass a new object. Text inside your own slots (a filled `#toolbar` or `#pager`, `#cell`, …) is yours and is not touched. There are no bundled locale packs.

    The types `DataTableLabels` (every key), `DataTableLabelsInput` (the prop's type: every `DataTableLabels` key optional, and `null` allowed) and `DataTableCellsChangedOp` are exported from every package. The drop-ins' `GroupBarLabels`, `FilterSelectLabels` and `FilterNumberRangeLabels` are built the same way from their keys of `DataTableLabels`. The merged labels object the table hands to slot scopes and drop-ins is frozen: read from it, or spread it into a new object, but do not write to it. Define the object in your script and bind it: Angular templates reject inline arrow functions.

    ```vue
    <script setup>
    const labels = {
      search: "Buscar en la tabla",
      columns: "Columnas",
      prev: "Anterior",
      next: "Siguiente",
      pageStatus: (page, pageCount) => `Página ${page} de ${pageCount}`,
      sorted: (label, desc) =>
        `Ordenado por ${label}, ${desc ? "descendente" : "ascendente"}`,
    };
    </script>

    <template>
      <DataTable :data="rows" :labels="labels" />
    </template>
    ```

    On React it is the `labels` prop: `<DataTable data={rows} labels={labels} />`.

    The keys, with their English defaults:

    | Key                             | Type                                 | English default                                                                                                   |
    | ------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
    | `search`                        | string                               | `Search table` (search box name)                                                                                  |
    | `columns`                       | string                               | `Columns` (Columns menu button)                                                                                   |
    | `toggleColumns`                 | string                               | `Toggle columns` (Columns menu name)                                                                              |
    | `columnOptions`                 | `(label) => string`                  | `Column options for {label}` (header ⋯ button)                                                                    |
    | `pinStart`                      | string                               | `Pin left`                                                                                                        |
    | `pinEnd`                        | string                               | `Pin right`                                                                                                       |
    | `unpin`                         | string                               | `Unpin`                                                                                                           |
    | `hideColumn`                    | string                               | `Hide column`                                                                                                     |
    | `resizeColumn`                  | `(label) => string`                  | `Resize {label}`                                                                                                  |
    | `filterColumn`                  | `(label) => string`                  | `Filter {label}`                                                                                                  |
    | `selectRow`                     | string                               | `Select row`                                                                                                      |
    | `selectAllRows`                 | string                               | `Select all rows`                                                                                                 |
    | `expandRow` / `collapseRow`     | string                               | `Expand row` / `Collapse row`                                                                                     |
    | `expandGroup` / `collapseGroup` | string                               | `Expand group` / `Collapse group`                                                                                 |
    | `pagination`                    | string                               | `Pagination` (pager name)                                                                                         |
    | `prev` / `next`                 | string                               | `Prev` / `Next`                                                                                                   |
    | `rowsPerPage`                   | string                               | `Rows per page`                                                                                                   |
    | `pageStatus`                    | `(page, pageCount) => string`        | `Page {page} of {pageCount}` (`page` is 1-based)                                                                  |
    | `sorted`                        | `(label, desc) => string`            | `Sorted by {label}, ascending` / `descending`                                                                     |
    | `sortCleared`                   | string                               | `Sorting cleared`                                                                                                 |
    | `filterResults`                 | `(count) => string`                  | `{count} results`                                                                                                 |
    | `cellsChanged`                  | `(applied, total, op) => string`     | `{applied} of {total} cells pasted` (`cut`, `cleared`, `filled`, `updated`)                                       |
    | `noCellsChanged`                | `(total, op) => string`              | `No cells pasted — {total} cells were invalid or read-only` (same verbs)                                          |
    | `invalidValue`                  | string                               | `Invalid value` (when a validator throws or rejects without a message)                                            |
    | `rangeSelected`                 | `(rows, cols) => string`             | `1 cell selected` / `{rows} rows by {cols} columns selected, {rows*cols} cells` (singular `row` / `column` for 1) |
    | `empty`                         | string                               | `No rows`                                                                                                         |
    | `groupBy`                       | `(label) => string`                  | `Group by {label}` (GroupBar column chip)                                                                         |
    | `activeGrouping`                | string                               | `Active grouping` (GroupBar)                                                                                      |
    | `groupDropHint`                 | string                               | `Drag columns here to group` (GroupBar)                                                                           |
    | `groupToken`                    | `(label, position, count) => string` | `{label} grouping, position {position} of {count}. Alt+Arrow to reorder, Delete to remove.` (GroupBar)            |
    | `removeGrouping`                | `(label) => string`                  | `Remove {label} grouping` (GroupBar)                                                                              |
    | `clearGrouping`                 | string                               | `Clear` (GroupBar)                                                                                                |
    | `filterAll`                     | string                               | `All` (FilterSelect empty option)                                                                                 |
    | `rangeMin` / `rangeMax`         | `(label) => string`                  | `{label} min` / `{label} max` (FilterNumberRange)                                                                 |
    | `loading`                       | string                               | `Loading…`                                                                                                        |

    `op` (type `DataTableCellsChangedOp`) is `'paste'` (Ctrl+V), `'cut'` (Ctrl+X), `'clear'` (Delete on a range), `'fill'` (dragging the fill handle) or `'update'` (a range fill: Ctrl/Cmd+Enter from an editor, an editor's `commit(value, { toRange: true })`, or Space on a checkbox cell with a range selected). `pinStart` / `pinEnd` are named for the start/end pinning planned after 1.0, so the key names will not change then.

  - The `#groupBar`, `#filter` and `#editor` slot scopes now include a `labels` key: the table's merged labels object (your `labels` prop over the English defaults). The `GroupBar`, `FilterSelect` and `FilterNumberRange` drop-ins take a matching `labels` prop (typed `GroupBarLabels`, `FilterSelectLabels` and `FilterNumberRangeLabels`: the keys each renders, any subset, English by default; a reactive object edited in place updates on Vue, Svelte and Solid, a new object on React, Angular and Lit), so forwarding it puts their built-in text (`groupBy`, `activeGrouping`, `groupDropHint`, `groupToken`, `removeGrouping`, `clearGrouping`, `filterAll`, `rangeMin`, `rangeMax`) in your language with no extra setup. Vue form: `<template #groupBar="{ grouping, groupableColumns, applyGrouping, clearGrouping, labels }"><GroupBar :grouping="grouping" :groupableColumns="groupableColumns" :applyGrouping="applyGrouping" :clearGrouping="clearGrouping" :labels="labels" /></template>`; in React pass `labels={labels}` from the render-prop scope the same way. The `#filter` and `#editor` scopes carry it on the per-column `filter-<id>` / `editor-<id>` slots too. `FilterText`, `DetailPanel` and the `Editor*` drop-ins render no text of their own (their names come from the column header), so they take no `labels`.
  - An empty state. When no row is left after filtering (no data, or a search or column filter that matches nothing, grouped or not), the body shows one row whose single cell spans every visible column and reads `labels.empty` (`No rows`). A filled `#empty` slot replaces that text. On React the slot is the `renderEmpty` prop. The empty row needs at least one visible column: a table with no visible column shows no empty row, so a table that has data never flashes it while it mounts. The row and its cell carry the class hooks `.rdt-empty` and `.rdt-empty-cell` (not `.rdt-tr` / `.rdt-td`).

    ```vue
    <DataTable :data="rows">
      <template #empty>No orders match your filters.</template>
    </DataTable>
    ```

  - A `loading` prop (default `false`) for data that is on its way. While it is `true` the table shows a loading indicator above the rows (`labels.loading`, `Loading…`, in a `role="status"` region), sets `aria-busy="true"` on the `<table>`, and dims the rows it already has without removing them. The empty-state row is not shown while loading, so a first load with no rows yet shows only the indicator. A filled `#loadingIndicator` slot replaces the default text; it is not named `#loading` because a slot cannot share a name with a prop. On React the slot is the `renderLoadingIndicator` prop.

    ```vue
    <DataTable :data="rows" :loading="isFetching">
      <template #loadingIndicator><MySpinner /> Fetching orders…</template>
    </DataTable>
    ```

  - A `rowClass` prop adds classes to a record row's `<tr>`: `(row, index) => string | string[] | Record<string, boolean> | undefined` (type `DataTableRowClass`). `row` is the original data object and `index` its absolute display-order index: the row's position after sorting, filtering, grouping and expansion, before pagination (the same index `row-activate` reports, so the first row of page 2 at page size 10 is `10`). Return a class string, an array of them, or an object of `class: boolean`; `undefined` adds nothing. Group header rows and lazy placeholder rows never get it. A function that throws adds no class (with one console warning outside production) instead of breaking the render. Define the function in your script and bind it: Angular templates reject inline arrow functions.

    ```vue
    <script setup>
    const rowClass = (row) => ({
      "is-late": row.dueDate < today,
      "is-paid": row.paid,
    });
    </script>

    <template>
      <DataTable :data="invoices" :rowClass="rowClass" />
    </template>
    ```

  - New column options, on `<Column>` and in `columns` entries:
    - `align` — `'start'` | `'center'` | `'end'`: the text alignment of the column's header and body cells. Logical values, so they follow `dir="rtl"`. Leave it out to keep the stylesheet's alignment.
    - `minWidth` / `maxWidth` — px numbers bounding the column's width. A drag-resize stops at them, and the `columnSizing` model and `resize-change` report the clamped width. A `width` or a `columnSizing` value you pass that falls outside the bounds renders clamped (your value is not rewritten). Like `width`, they are px only.

    ```vue
    <Column
      field="amount"
      header="Amount"
      align="end"
      :width="120"
      :minWidth="80"
      :maxWidth="200"
    />
    ```

  - A `cancelEditing()` handle method closes the open cell or row editor without committing — the same path as Escape: the draft is discarded, the data is not written, no `cell-edit-commit` / `row-edit-commit` fires, and focus returns to the cell. It also drops an `editCell()` / `editRow()` request that is still waiting for its page to load, so the editor does not open afterwards. With nothing open it does nothing. It is the twin of `commitEditing()`.

    ```js
    tableRef.value.cancelEditing();
    ```

  - Every leaf's package root now exports the table's public types, so you can name every type that appears in a prop, event, slot or handle signature without reaching into internal files:
    - **Slot contexts** (all six targets): `DataTableToolbarSlotContext`, `DataTableGroupBarSlotContext`, `DataTableSelectAllSlotContext`, `DataTablePlaceholderSlotContext`, `DataTableSelectCellSlotContext`, `DataTableDetailSlotContext`, `DataTablePagerSlotContext`, `DataTableColHeaderSlotContext`, `DataTableFilterSlotContext`, `DataTableCellSlotContext`, `DataTableEditorSlotContext`. Each is the exact shape the slot (React render prop, Solid `…Slot` prop, Svelte snippet, Vue scoped slot) is called with.
    - **Payloads and values** (all six targets): `DataTableActiveCell`, `DataTableCellPosition`, `DataTableRange`, `DataTableGroupableColumn`, `DataTableCellChange`, `DataTableCellEditCommitPayload`, `DataTableRowEditCommitPayload`, `DataTableSearchChangePayload`, `DataTableColumnSearchChangePayload`, `DataTableHistoryChangePayload`, `DataTableViewState`, `DataTableRangeChangePayload`, `DataTableRowActivatePayload`, `DataTableVisibleRangeChangePayload`, `DataTableCellsChangedOp`, `DataTableLabels`, `DataTableLabelsInput`, `DataTableRowClass`.
    - **Drop-in label types** (all six targets, newly reachable from the root): `GroupBarLabels`, `FilterSelectLabels`, `FilterNumberRangeLabels`.
    - **Props types** (React, Vue, Svelte, Solid): `DataTableProps`, `ColumnProps`, `EditorTextProps`, `EditorNumberProps`, `EditorSelectProps`, `EditorCheckboxProps`, `EditorDateProps`, `FilterTextProps`, `FilterNumberRangeProps`, `FilterSelectProps`, `GroupBarProps`, `DetailPanelProps`. Each is derived from the component itself, so it always matches what the component accepts. Angular (class inputs) and Lit (element properties) have no props type to export.
    - Unchanged: `DataTableHandle` (React, Vue, Solid) and `RozieDataTableEventMap` (Lit).

    ```tsx
    import {
      DataTable,
      type DataTableProps,
      type DataTableCellSlotContext,
    } from "@rozie-ui/data-table-react";

    const renderCell = (ctx: DataTableCellSlotContext) => (
      <b>{String(ctx.value)}</b>
    );
    ```

  #### Changed

  ##### The rows-per-page list includes the current page size

  The rows-per-page select used to offer exactly 10, 25, 50 and 100. If `pagination.pageSize` was something else (say 15), the select had no matching option and showed the wrong value. Now the current page size is added to the list when it is missing, and the list is shown in ascending order: a table at `pageSize: 15` offers 10, 15, 25, 50, 100. The same rule applies to a custom `pageSizeOptions` list. Entries that are not positive whole numbers are dropped, with a `console.warn` in development builds.

  ##### `active-cell-change` always sends `isHeader`, and fires on click and Tab-in
  - `focusCell()` now sends `isHeader: false` in its `active-cell-change` payload. Before, `focusCell` left `isHeader` out, so the payload shape depended on what moved the cell. `isHeader` is now always present.
  - A click on a cell, Tab into the grid, and Tab / Shift+Tab from an open editor to the next editable cell (single-cell or full-row edit) now fire `active-cell-change`. Before, only keyboard navigation, `focusCell`, and the active cell following its record fired it, so a consumer mirroring the active cell missed every mouse move.
  - It still fires only when the cell changed: a click on the cell that is already active, or Tab back onto the cell it last reported, fires nothing; one click fires once.
  - When a click leaves an editor whose value fails validation, the editor stays open and takes focus back; the event fires for the clicked cell and then again for the editor's cell, so the last payload names the real active cell.

  ##### Unknown column options warn in development

  A key in a `columns` entry that the table does not recognise (a typo such as `feild`, or the removed `expandable` / `groupable`) now logs one `console.warn` naming the column and the key, in development builds. The key is still ignored, as before, and production builds stay silent. The warning lists the accepted keys; the `columns` prop description lists them too.

  ##### `width` is documented as px

  A column's `width` is numeric px (`120` or `'120px'`). Other CSS lengths (`'12rem'`, `'20%'`, `'auto'`) were never applied, because pinned-column offsets, column windowing and `columnSizing` all run on px sizes. The docs no longer call it a CSS length. A `width` string that is not plain px now logs a `console.warn` in development builds (silent in production); the column still keeps its default width, as before.

  ##### A drag-resize reports the width the column actually takes

  A drag-resize below a column's minimum used to report the dragged width in the `columnSizing` model and `resize-change` while the column rendered at the minimum. It now reports the width the column renders at. With no `minWidth`, that minimum is table-core's default of 20px, so a drag below 20px reports `20`, not the smaller number. The same applies to `maxWidth`. This affects only widths the table writes itself: a `width` or `columnSizing` value you pass that falls outside the bounds renders clamped, and your value is not rewritten.

  ##### `grouping` bound at mount now applies on React, Solid and Lit

  Fixed: a table whose `grouping` was non-empty from the first render (`r-model:grouping="['category']"`, or a one-way `:grouping`) rendered no group rows on React, Solid and Lit; Vue, Svelte and Angular were correct. Those three targets register `<Column>` children after the table first builds its rows, and the grouped rows were built once against no columns and then kept. The table now rebuilds them when its columns arrive, as it already did for `sorting` and `columnFilters`. You no longer need to set `grouping` after mount to see groups. `sorting`, `columnFilters`, `expanded`, `columnPinning` and `columnVisibility` bound at mount were checked on all six targets and already applied.

  ##### Changing a column's `aggregationFn`, `filterFn`, `sortingFn` or `field` after mount now updates the table

  Fixed on all six targets: the table caches sort order, filter results, group totals and each row's column values, and it did not rebuild them when a column definition changed. So:
  - Changing a column's `aggregationFn` after mount (for example `<Column :aggregationFn="fn">` where `fn` goes from `'sum'` to `'max'`, or from one custom function to another) left the group rows showing the old totals.
  - Changing `filterFn` or `sortingFn` while a filter or sort was active kept the old rule.
  - Changing a column's `field` while keeping its `id` left the old field's values on screen, and sorting, filtering and grouping kept using them too.

  The table now re-sorts, re-filters and re-groups when one of these rules changes, and rebuilds every row when a column's `field` changes. A change to a rule the current view uses counts as a view change, like a new sort or filter: it releases a held view (`holdView`) and returns to page 1. That means a `sortingFn` change on a sorted column, a `filterFn` change on a column with a filter value, and an `aggregationFn` change while grouping is active. A rule change the view does not use yet (or a `field` change) still re-runs the stages and rebuilds the rows, but keeps the page and the held view. A custom function is compared by its source text, the same way `<Column>` already compares props. So passing an inline arrow function does not rebuild the table on every render, but a closure whose captured value changes without its source changing is not picked up (see [Columns](https://one-learning-community.github.io/rozie.js/components/data-table-columns)).

  ##### React: event handlers changed after mount are called

  Fixed on React: the table called the event handlers it was given when its data or columns last changed. A handler added or replaced later (`onSearchChange`, `onPageChange`, `onActiveCellChange`, and every other `on…` event prop) was not called until the next data or column change, and an inline arrow function that reads your component's state saw the old state. The table now always calls the current handler, as the other five targets do. No code change is needed.

  ##### `data` is optional; React's `defaultData` works on its own

  `data` was a required prop, so on React (and Solid) the uncontrolled form `<DataTable defaultData={rows} columns={cols} />` failed to typecheck: TypeScript asked for `data` too. `data` is now optional on every target and defaults to `[]`. On React and Solid, pass `defaultData` alone for an uncontrolled table; on Vue, Svelte, Angular and Lit, a one-way `:data` (no `r-model`) is the uncontrolled form, as before. The docs used the internal name `dataDefault` for this; they now say `defaultData`, which is the prop React and Solid actually take.

  ```tsx
  // React — now typechecks
  <DataTable defaultData={rows} columns={cols} />
  ```

  ##### React: one type surface

  The React package shipped extra `.d.ts` files next to each `.tsx` in `src/` (for example `src/DataTable.d.ts`). TypeScript never read them — it resolves the `.tsx` first, and the published `dist` types come from the `.tsx` — and they had drifted (they declared `data` optional while the real props required it). They are gone. The package root (`dist`) is the only type surface; import every type from `@rozie-ui/data-table-react`.

### Patch Changes

- 652573b: Regenerated with the Angular compiler fix. The published `.d.ts` now keeps `undefined` and `null` in input, output and model types. The leaves compile without `strictNullChecks`, and TypeScript then printed each inferred field type with `null` and `undefined` erased: an optional input `input<T | undefined>()` was published as `InputSignal<T>`, a `default: null` prop as `InputSignal<T>`, and a two-way prop's bound input as `InputSignal<T>`.

  **Who is affected:** Angular consumers using `strictTemplates` (the Angular CLI default). Binding `undefined` to an optional input (`[pagination]="maybePage"`) or `null` to a `default: null` input was rejected, and an `xChange` handler for a `default: null` model prop was typed without `null`. Reading an input inside a component built from these types could also skip a needed null check.

  No runtime change. Each emitted input, output and model field now carries an explicit type annotation, which TypeScript copies into the `.d.ts` as written.

  Before: `rowCount: InputSignal<number>`, `__rozieModelIn_pagination: InputSignal<PaginationState>`.

  After: `rowCount: InputSignal<number | null>`, `__rozieModelIn_pagination: InputSignal<PaginationState | undefined>`.

- Updated dependencies [affd555]
  - @rozie/runtime-angular@0.11.0

## 0.9.3

### Patch Changes

- 68bd1b4: Fixed: on React, Solid and Lit, a table whose `grouping` was non-empty from the first render (`r-model:grouping="['category']"`, a one-way `:grouping`, or the target's equivalent binding) showed no group rows; the rows rendered ungrouped. This affects every React, Solid and Lit consumer that sets `grouping` when the table mounts. Vue, Svelte and Angular were not affected; they get the same rebuilt source with no behaviour change. Those three targets register their `<Column>` children after the table first builds its rows, and the grouped rows were built against no columns and then kept. The table now rebuilds them when its columns arrive, as it already did for `sorting` and `columnFilters`. If you worked around this by setting `grouping` after mount (for example one frame later in a mount hook), you no longer need to: bind it from the start.

## 0.9.2

### Patch Changes

- b42acde: Editing a `getSubRows` child row no longer overwrites a different record. A child row's record is not in the top-level `data` array, and the write used to fall back to the row's visible index, replacing whichever top-level record sat there (and emitting `cell-edit-commit` for the child). Child rows now open no editor (Enter, F2, type-to-edit, click-to-edit, `Shift+F2`, `editCell` / `editRow`), the checkbox toggle declines, and paste, cut, clear and fill-drag skip them; nothing is written and no commit event fires. Editing the parent rows is unchanged. Editing sub-rows themselves is not supported.

## 0.9.1

### Patch Changes

- e2ef5f6: Docs: `virtual` is chosen when the table mounts. Changing it afterwards isn't supported, so remount the table instead (for example with a `:key`). `columnLines` notes that each line takes 1px inside the cell, so unpinned columns outside column windowing render 1px wider.
- Updated dependencies [a60b6f6]
  - @rozie/runtime-angular@0.10.2

## 0.9.0

### Minor Changes

- cb54e7e: Range fill and border fixes.
  - **Range fill:** with a block of cells selected, `Ctrl`/`Cmd`+`Enter` in a cell editor writes its value to every selected cell in the active cell's column. It works with built-in, drop-in and custom slot editors. Editor slots get `rangeSize` and `commit(value, { toRange: true })`. The fill follows the paste rules: invalid cells are skipped, it's one undo step with one `cell-edit-commit` per changed cell, and it's announced as "N of M cells updated". The value is written as is, not converted to text. The range stays selected while the editor is open and after the fill.
  - **Checkbox ranges:** `Space` (or `Enter`/`F2`) on a checkbox range sets every selected cell to the opposite of the active cell's value.
  - **Border gaps:** the 1px lines of scrolled content beside pinned columns and above the sticky header are gone. The table now uses separate borders, and each cell draws its own lines. Cells also reset their borders, so a host's global `table td { border }` rule no longer draws inside the table.
  - **Pinned cells:** pinned body and filter cells are opaque, and the group-row and filter-row bands still show on them. The new `--rozie-data-table-pinned-bg` token sets their background. It defaults to `#fff` in the base theme, and to the design system's surface colour in the bootstrap, material and shadcn bridges. On a dark or tinted page, set it to the colour behind the table.
  - **Column lines:** the new `columnLines` prop draws column lines plus the outer lines at the start of each row and above the header; they follow the writing direction. Their colour follows the row-line colour unless `--rozie-data-table-column-border-color` is set.

## 0.8.1

### Patch Changes

- 3c4b293: README fixes: Angular examples use the `<rozie-data-table>`, `<rozie-column>` and other child-component selectors (the PascalCase tags they showed fail to compile with NG8001), and the grouping and faceting examples no longer nest backticks inside the template string.

## 0.8.0

### Minor Changes

- a80d5aa: Custom column filter and sort rules, holding the view while editing, and an active cell that stays on its record.
  - **`filterFn` / `sortingFn`** on `<Column>` and on `columns` config entries. Each takes a table-core built-in name (`'arrIncludesSome'`, `'equalsString'`, `'alphanumeric'`, …) or a function: `filterFn(value, filterValue, row) => boolean` and an ascending `sortingFn(a, b, rowA, rowB) => number`, called with cell values and the original data objects. An unknown name falls back to `'auto'` with one console warning; a filter function that throws counts as a match and a sort function that throws counts as equal. List- and id-valued columns can now be filtered inside the table, so filtering no longer replaces the `data` array or clears undo history. The table re-filters only when `data`, `columnFilters`, `globalFilter` or `sorting` change; call `refreshView()` after the outside state a rule reads changes.
  - **`holdView`** (default `false`): the table's own writes (edits, paste, fill, cut, clear, the boolean toggle, undo, redo) keep the rows' membership and order, and new values render in place. The view is re-derived when `sorting`, `columnFilters` or `globalFilter` change, on `refreshView()`, on an external `data` swap, or when `holdView` is toggled. New `refreshView()` and `getViewState()` verbs and a `view-state-change` event report `{ held, filterMismatches, sortMismatches }`. Grouping, `manual` mode and tree data fall back to live behaviour with one console warning. `getRowId` is not required.
  - **Fix: the active cell follows its record.** After a re-sort, a filter change, `refreshView()` or one of the table's own writes, the active cell (and any open cell or row editor) moves with its record and fires `activecell-change` with the new position. If the record left the view, the active cell parks on the column header (`{ rowIndex: null, isHeader: true }`) and an open editor closes without writing, so the next keystroke can no longer edit a record nobody was looking at. Paging, page-size changes, expand/collapse and external data swaps still clamp to the same position when the record is gone. A sort, filter or write that reorders the rows clears an active cell range; a page-size change still clamps it. This applies to every grid, with or without `holdView`.
  - **Fix: a table write or `refreshView()` no longer turns the page.** Before, any edit, paste, fill, cut, clear, boolean toggle, undo, redo or `refreshView()` on a paginated table jumped back to the first page (table-core's automatic page reset), leaving the active cell on a different record. The page now stays put for those, with or without `holdView`. A sort, `columnFilters`, `globalFilter` or grouping change still returns to the first page (with `page-change` when the page was not already the first); an external `data` swap now keeps the page (clamped to the last page when the new data has fewer), and the active cell follows its record there or parks on its column header. An external swap on a table without `getRowId` keeps the active cell's position (clamped) instead of following row positions that no longer mean the same records.
  - **Fix: an initial `sorting` or `columnFilters` now applies when the columns come from `<Column>` children.** On React, Solid and Lit the first row model was built before the `<Column>` children registered, so a sort or filter on those columns was skipped and stayed skipped until the next sort or filter change. The table now re-runs both whenever the set of columns changes.
  - **Fix: an editor opened from outside the grid stays open.** An editor opened by the `editCell` verb from a toolbar button closed itself (committing its value) on Solid and Lit as soon as a re-sort moved its row.

## 0.7.3

### Patch Changes

- cf49212: Regenerated with the compiler fixes found while building `@rozie-ui/select`. Depending on the target and the component:
  - Angular: a two-way (`model: true`) prop is now controlled while the consumer binds a value — a write by the component only emits `<name>Change`, so a consumer that refuses the change keeps the control on its value. The prop keeps its `ModelSignal` type. `$onUpdate` hooks now run (after every render); they never ran before. An output named like a native bubbling event (`change`, `submit`, `reset`, `select`) no longer also delivers the native event to a consumer's binding.
  - Vue: a two-way prop bound one-way (`:value` without `v-model`) is now controlled too: the component's write emits `update:value` and the control keeps the consumer's value.
  - React: an `$expose` verb now runs in `flushSync`, so calls made in one tick each see what the call before left; primitive script constants are plain `const`s; a body statement no longer reads a binding declared after it on the first render.
  - Svelte, Solid: a `$watch` now sees a `$data` write made in `$onMount`.
  - Lit: a `$watch` whose getter reads both props and `$data` re-runs when only the prop changes; duplicated comments in lifecycle bodies are gone.
  - @rozie/runtime-angular@0.10.0

## 0.7.2

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- edb2ec4: DataTable: all 17 event handlers, the imperative handle and the scoped-slot parameters now have real types instead of `(...args: any[]) => void`, `(...args: any[]) => any` and `any`.
  - Events: the state events carry the matching TanStack Table type (`sort-change` → `SortingState`, `selection-change` → `RowSelectionState`, `page-change` → `PaginationState`, and likewise `expand-change`, `group-change`, `pin-change`, `reorder-change`, `resize-change`, `visibility-change`). The rest have exported payload types: `DataTableFilterChangePayload`, `DataTableActiveCellChangePayload`, `DataTableCellEditCommitPayload`, `DataTableRowEditCommitPayload`, `DataTableRowActivatePayload`, `DataTableRangeChangePayload`, `DataTableHistoryChangePayload` and `DataTableVisibleRangeChangePayload`.
  - Handle: every verb now has a typed signature (for example `sortColumn(colId: string, desc?: boolean)`, `getActiveCell(): DataTableActiveCell`, `getSelectedRange(): DataTableRange`, `pinColumn(colId, 'left' | 'right' | false)`). `DataTableCellPosition`, `DataTableActiveCell`, `DataTableRange` and `DataTableGroupableColumn` are exported.
  - Slots: the `#cell`, `#editor`, `#colHeader`, `#filter`, `#selectAll`, `#selectCell`, `#groupBar`, `#placeholder` and `#detail` parameters are typed (`columnId: string`, `commit: (value: any) => void`, `column: Column<any, unknown>`, …).

  Row data has no generic, so row-data positions (`row`, `value`, `oldValue`, `newValue`) stay `any`. A handler written against a different payload shape may now be rejected by the type checker.

- Updated dependencies [c362398]
  - @rozie/runtime-angular@0.9.0

## 0.7.1

### Patch Changes

- a9d67cb: Accept `@rozie-ui/popover-<framework>` 0.3 as a peer dependency, alongside the 0.2 range (and, for data-table, the 0.1 range). Popover 0.3 adds the `reference` prop; the popover features these components already use are unchanged.
  - @rozie/runtime-angular@0.8.0

## 0.7.0

### Minor Changes

- d6e1909: Added `scrollToRow(index, options?)` and `getScrollElement()` to the DataTable imperative handle.

  Previously, scrolling a `virtual` table to a specific row programmatically meant reaching into the internal `.rdt-scroll` class selector — the only prior way to do it, and one that breaks on any internal refactor. `scrollToRow` closes that gap: it mirrors TanStack virtual-core's own `scrollToIndex` API shape exactly, forwarding `options` (`{ align?: 'start' | 'center' | 'end' | 'auto', behavior?: 'auto' | 'smooth' | 'instant' }`) unchanged. `getScrollElement()` returns the same `.rdt-scroll` DOM node the row/column virtualizer(s) observe, for a consumer that wants to read scroll position directly.

  Both verbs are independent of `focusCell`'s grid-mode focus — `scrollToRow` never moves the roving active cell or fires `activecell-change`, and is callable in either `interactionMode`, table or grid. Both are safe no-ops/`null` when the table is not `virtual`.

## 0.6.0

### Minor Changes

- 4f2148d: Three new capabilities, a cross-target `<select>` correctness fix, an extensive keyboard/a11y
  hardening pass, and the theming + packaging fixes shared with the rest of this release.

  **`getRowId` — selection and expansion now follow the row, not its position.** `table-core`
  keys `rowSelection`/`expanded` by row position unless given a `getRowId`, so a row inserted
  above a checked one silently moved the selection (and an open detail row) onto a different row.
  New prop `getRowId: (originalRow, index, parentRow?) => string | number`. The active cell and an
  in-progress edit remain positional by design of the grid — a push insert above them still shifts
  the keyboard cursor; that is a separate, deliberately deferred design question.

  **`row-activate` — open a row by click, or Enter in grid mode.** New event
  `row-activate { row, index, trigger }` (`trigger` is `'click' | 'keyboard'`) for list-style use
  (e.g. opening an email thread). Fires on a plain click outside any control in the clicked cell,
  or on Enter over a non-editable, control-less cell in grid mode; never on group-header or detail
  rows, selection gestures, drag-select, or a `singleClickEdit` click. Table mode is click-only (no
  row focus there). Purely additive.

  **Virtual lazy loading — sparse data up to `rowCount`, placeholder rows, and a
  `visible-range-change` event.** Under `virtual` + `manual` + `rowCount`, `data` may now be
  sparse: any `undefined`/`null` entry, or anything past `data.length`, is treated as a
  not-yet-loaded row and fed to `table-core` as a cached placeholder. Placeholder rows carry
  `aria-busy`, a new `#placeholder` scoped slot per data cell (`{ index, columnId }`, default a
  skeleton bar), and are excluded from selection, expansion, editing and activation. New event
  `visible-range-change { start, end }` reports the rendered window (overscan included) over the
  full row space, deduped, so a consumer can fetch the rows currently on screen. Placeholder rows
  are keyed `__rdt_ph_<index>` until they fill.

  **Fixed: a filled placeholder row's cached measured size now migrates to its real id** (and the
  migration is compatible with `@tanstack/virtual-core` `<=3.14`, whose cache-invalidation shape
  differs from `3.15+`). Previously, when a lazy-loaded placeholder row filled with real data and
  changed id, the virtualizer's size cache kept the stale entry — the new id had no cached size,
  got re-estimated, and every re-keyed row's remeasure nudged the scroll anchor (measured: -4px per
  row on React). No API surface change; this is purely an internal scroll-anchoring correctness fix
  for `virtual` + `manual` + `getRowId` tables that lazy-fill placeholder rows.

  **Cross-target — a bound `<select>`'s value now survives its own options rendering after it**
  (Lit and Angular only; see the `@rozie/core` changeset in this same release for the emitter-level
  fix). Consumer-visible symptom before this fix: a `<select>`-backed editor or filter could commit
  whatever option happened to render first, not the value you set.

  **An extensive keyboard/a11y hardening pass**, covering (non-exhaustively): pinned columns now
  stick exactly past the pinned columns before them; a header-active-cell move that reaches an
  off-window column keeps the tab stop; the active row stays rendered when the viewport scrolls it
  away; Ctrl+Shift+Arrow extends a range from its focus corner rather than the active cell;
  Shift+Space selects the row and Ctrl+Space the column, Escape drops an in-progress range; the
  `GroupBar` is now fully keyboard-operable; the grid keymap now reaches a custom `#editor`
  drop-in; the clipboard cluster (copy/cut/paste/fill/delete) is closed and each operation
  announces the correct verb to assistive tech instead of always saying "pasted"; the column axis
  and cell-range selection now carry a real accessible surface (`aria-colindex`/`aria-colcount` on
  header and body cells, matching the row-axis equivalent that already existed); filter re-sync and
  date-coercion edge cases are fixed; every built-in drop-in editor (not just `EditorText`) now
  focuses on open and refocuses correctly on a reactive re-open; `width` now actually maps to the
  underlying column `size` (it was previously a fully inert documented prop); a text filter's
  commit timing no longer races the input's own draft write; and column headers announce their
  label text to assistive tech instead of the raw column id.

  **Theming — design-system bridges now yield to an ancestor's own tokens, and apply correctly on
  Lit.** Same fix as every other themed family in this release: previously a bridge (`bootstrap`,
  `material`, `shadcn`) assigned the tokens it maps directly on the table's own class, which always
  beats an ancestor's value by CSS specificity rules regardless of import order — so with a bridge
  imported, an ancestor override of a public `--rozie-data-table-*` token had no effect, and on Lit
  (whose classes render inside a shadow root) every bridge was completely inert. Bridges now
  redeclare only the wiring they map, with the design system's own variable as the fallback,
  resolved at the table itself — so it follows the nearest theme scope and works identically
  whichever CSS is imported first.

  **Fixed: the toolbar keeps its shape under a host page's typography CSS.** A host page that
  styles bare `<summary>` elements (VitePress, Tailwind's `prose`, most CMS themes) grew the
  column-visibility `<details>` and stretched the search input to match, because the component set
  padding/border but not margin on its own `<summary>`. `margin: 0` is now set explicitly.

  **Solid packaging.** `@rozie-ui/data-table-solid` ships the same compiled-JS-by-default,
  JSX-under-the-`solid`-condition packaging shape as every other published Solid leaf this release
  — see the dedicated Solid packaging changeset for the full description. No API change.

  No breaking type-shape change: the public `.d.ts` surface only grows (`getRowId`, the
  `row-activate` event, the `visible-range-change` event, and the `#placeholder` slot scope).

### Patch Changes

- 4f2148d: Fixed: the `themes/*.css` design-token bridge files' example `import` line named the wrong package (`@rozie-ui/<family>-react`) on every non-React target — copied byte-for-byte from one canonical source. It now names `@rozie-ui/data-table-angular`, this package's own.

  **Fixed: lazy placeholder rows are now excluded from every clipboard write and from full-row
  edit**, making the "excluded from selection, expansion, editing and activation" claim above
  actually true. A paste, a cut, the Delete/Backspace range clear, and a fill-drag that span a
  placeholder row (including a Ctrl+A that spans the whole `rowCount` space) no longer fabricate
  a `cell-edit-commit` for it, inflate the N-of-M aria-live announce, or write a partial row into
  the still-unloaded sparse hole; `editRow()` (and Shift+F2) on a placeholder row is now a no-op
  instead of opening a row editor seeded with `undefined`s.

  **Docs: the `placeholder` slot's per-target prop name is now documented**, alongside
  `detail`/`groupBar`/`filter`, in the Slots section below (`renderPlaceholder` on React,
  `placeholderSlot` on Solid, the `.placeholder` property on Lit, `#placeholder` elsewhere) — it
  was previously listed only in the generic slots table with no naming note.
  - @rozie/runtime-angular@0.7.5

## 0.5.0

### Minor Changes

- b084200: Two behavior changes plus the documentation remediation pass.

  **`pinned` is now a real initial pin seed.** A per-column `pinned` of `left`/`right` — from `<Column pinned>` or from the `columns` config array — was previously inert metadata. It is now applied once as the table's starting `columnPinning` state, so `getIsPinned()` reports it and the column joins the matching sticky rail. That also **reorders** the column, since table-core orders visible cells `[left-pinned, center, right-pinned]`. A consumer who has already expressed a pin owns the slice and the declaration is ignored; an interactive unpin is never re-applied.

  **The four theme bridges now assign at `:root`.** `bootstrap`, `material`, and `shadcn` previously assigned their tokens only on the table's own classes. On the Lit target both `.rozie-data-table` and `.rozie-data-table-wrap` render inside the component's shadow root, where a document-level class selector can never match — so all four bridges were inert on Lit. Trade-off, stated rather than buried: two tables on one page can no longer take different bridges by ancestor class alone. Per-instance overrides still work on the five light-DOM targets via the class selectors, and on all six by setting the public tokens on any ancestor.

  Also fixes a column resize that did nothing on React (stale mount-time `columnSizingInfo`), a column-window versioning bug that collapsed the column spacer, and a focus steal in the grid active-cell path. The published token surface is now documented accurately: 18 public `--rozie-data-table-*` tokens wired onto 82 internal `--rdt-*` tokens, with the 58 that have no public counterpart named explicitly rather than implied to be covered.

  No type-shape change: the `.d.ts` delta is documentation comments only, with nothing removed.

### Patch Changes

- @rozie/runtime-angular@0.7.4

## 0.4.0

### Minor Changes

- 5ad5ef4: Adds a **per-column dynamic-name slot family** on each of data-table's four column-scoped slots — `cell`, `colHeader`, `filter`, and `editor`. Previously the only way to customize one column's rendering was the single catch-all `#cell` slot, branched by hand on the `columnId` scoped param; that branch does not compose, and the same story applied to `#colHeader`, `#filter`, and `#editor`. Now you can fill a specific column directly with an ordinary static named slot, e.g.:

  ```html
  <DataTable :columns="columns">
    <template #cell-price="{ row, value }">
      <span class="price">{{ formatCurrency(value) }}</span>
    </template>
  </DataTable>
  ```

  replacing `cell-price` with `colHeader-price`, `filter-price`, or `editor-price` for the other three seams. On React, Solid, Svelte, Lit, and Vue the slot key is template-literal-typed with the same scoped-parameter typing the generic slot already had (`{ row, value }` for `cell`, not an untyped `(...args) => ReactNode`). Angular's `templates()` intake stays `Record<string, TemplateRef<unknown>>`, type-erased per key — see `docs/parity.md` for that divergence.

  **Precedence is three-tier and structural, not a runtime presence check:** a family fill (`#cell-price`) wins over a generic fill (`#cell`), which wins over the built-in render. A column that only fills `#cell` behaves exactly as before for every other column; a column that fills neither renders the built-in cell.

  **Both `filter-<id>` and `editor-<id>` are gated the same way their generic siblings already were:** a `filter-<id>` fill only applies to a column with `filterable: true`, and an `editor-<id>` fill only applies to a column with `editor: 'custom'` — filling `#editor-status` on a column that isn't `editor: 'custom'` is a no-op, matching today's `#editor` behavior. `cell-<id>` and `colHeader-<id>` are ungated (every column is eligible), matching their generic siblings.

  **The built-in editor inputs now carry a `data-builtin-editor` marker attribute.** This is an internal implementation detail of the editor-owns-focus contract (the host needs to tell "this is my own editor" from "this is a consumer's drop-in editor" without a runtime slot-presence test) — it has no effect on a consumer's own markup or fills, and no prop or event surface changed.

  **Emitted markup is no longer byte-identical to 0.3.2 on any of the six targets**, even for a consumer who never touches a family slot: the filter seam's built-in `<input>` moved from a sibling gated by a presence check into a slot fallback, the editor chain now nests inside a fourth branch, and the built-in editors gained the marker attribute above. Behavior for an existing consumer is unchanged — this is a structural refactor of how the same three tiers (family / generic / built-in) are expressed, verified by the full data-table behavioral suite and a dedicated six-target focus-contract spec, not by comparing generated source. See the "Per-column slot families" section on the data-table columns docs page for the full precedence and gating reference.

  This release also folds in a separately-landed grouped-header width fix (`.changeset/data-table-grouped-header-width-fix.md`): under `table-layout: fixed`, a multi-level group header's `<th>` now correctly sums its spanned leaf columns' widths instead of reporting table-core's flat single-column default.

### Patch Changes

- c62c832: Fixes a grouped-header rendering defect: under `table-layout: fixed` (which every windowed/virtualized data-table already opts into), a multi-level group header's `<th>` reported table-core's flat single-column default size (150px) instead of the sum of its spanned leaf columns' sizes, so the browser divided that single declared width across every leaf column the group spans — a 5-column group rendered each leaf at 30px (150 / 5) instead of its real declared width. This was a pre-existing gap (tracked since Phase 87 as "Gap 1" in that phase's deferred-items ledger) that surfaced whenever a grouped-header table's rendered column window happened to include the grouped columns; it is now fixed at the source — the header-width chrome helper reads table-core's own `Header.getSize()` (which already sums descendant leaf-column sizes correctly for a group header, and is behavior-identical to the old code path for an ordinary leaf header) instead of the ungrouped `Column.getSize()` accessor. No prop or markup changes; any consumer using multi-level grouped headers will simply see the grouped columns render at their correct, intended width.

  Also hardens the fill-drag edge-auto-scroll gesture's cell hit-test (`fillDrag.rzts`, shared by the drag-select gesture too): the single-exact-pixel `elementFromPoint` probe used to resolve which cell sits under a stationary pointer while content auto-scrolls beneath it now falls back to a small nearest-cell horizontal search when the exact point misses, making the gesture robust against a narrow column transiting past the fixed probe point within a single animation frame. This is defense-in-depth alongside the width fix above (which was the actual root cause of the one observed user-facing symptom, a fill-drag range that failed to extend past a grouped-header column region during auto-scroll) — behavior is unchanged on every ordinary (non-edge-case) frame.
  - @rozie/runtime-angular@0.7.3

## 0.3.2

### Patch Changes

- Fix eight defects in grouped columns and grouped rows. All six targets.

  **Nested group leaf columns now resolve their own column definition.** A leaf declared inside a `columns:` group entry was never registered in the internal by-id lookup, so every definition-derived lookup fell back: the `<th>` rendered the raw column id instead of the declared `header`, the column could never be filterable or editable whatever its config said, and the clipboard/fill accessor fell back to the column id instead of the configured `field` — writing to the wrong key. Nested leaves now behave identically to top-level leaves.

  **A group-header row no longer receives an unrelated record in scoped slots.** The table engine builds each group-header row from its first leaf's record, which the `#cell`, `#selectCell` and `#editor` slots passed straight through as `row` — so a template reading `{{ row.someField }}` painted the first leaf's value on the group line. These slots now receive a group descriptor on group-header rows:

  ```js
  {
    isGroupRow: (true, groupId, groupingColumnId, groupingValue, leafCount);
  }
  ```

  Ordinary rows are unchanged and still receive their record. If your template reads record fields off `row`, guard with `row.isGroupRow` — the previous value on those rows was another row's data, never this one's.

  **Group-header rows are no longer editable, and bulk writes skip them.** Enter, F2, Space, a printable key, or a click on an editable non-grouping column would open an editor on a group-header row, and committing wrote to the first leaf's record. Paste, cut, clear and fill-drag wrote through the same path. Group rows are now guarded at every edit and write entry point; Enter on a group row toggles the group, as it already did for the grouping column. Copy is unaffected — it still serializes the displayed aggregate.

  **The group member count now counts records, not nodes.** Under multi-level grouping the count included intermediate sub-group nodes, so a region with 2 sub-groups and 3 records displayed `(5)`. It now displays `(3)`. Single-level grouping is unchanged.

  **`groupableColumns` (the `#groupBar` slot prop) now offers the right set.** Group columns are no longer offered — a group entry has no accessor and cannot be a grouping key. Groupable leaves nested under a group header are now offered, in declaration order; they were previously omitted entirely. Opt a leaf out with `groupable: false` as before.

## 0.3.1

### Patch Changes

- Performance: `columnDefs()` is now memoized, removing an accidental O(columns² × rows) recompute from the per-cell metadata path.

  `columnDefs()` rebuilt the entire column-definition array on every call, and its caller chain (`defFor` → `editMetaOf` / `columnEditable` / `editorTypeOf` / `isEditing`) runs once per rendered cell, per render commit. On a 60-column table that is roughly 72,000 column-definition rebuilds per commit — repeated on every frame during a sustained scroll gesture, because the fill-drag edge auto-scroll bumps the window version each frame.

  The array is now cached on the reference identity of `:columns` and the internal `<Column>` registry — the same two dependencies the component's existing re-feed watch already treats as reference-only. A cache hit is an O(1) identity check; a miss recomputes exactly as before. Output is byte-identical; this is a pure memoization with no behavior or API change.

  The cost was identical on all six targets, but it was most visible on Vue, where `:columns` and the column registry are reactive proxies and every property read the builder performs pays proxy-tracking overhead on top of the redundant work. Under CPU contention that combination could starve the fill-drag auto-scroll loop badly enough that a drag toward the bottom edge scrolled the viewport without the selection range keeping pace with the newly revealed rows. That is fixed, and the same fix removes the wasted work for every other target too.

## 0.3.0

### Minor Changes

- 877dbdf: Data-table gains column (horizontal) windowing and content-driven auto-measure — the shared windowing engine's two remaining "what Rozie defers" bullets are closed. Combobox picks up the shared engine's new host-contract stubs as dead code, no behavior change. Command-palette republishes in lockstep, with one genuine bug fix on its Lit leaf. The compiler's inliner gets a small tree-shaking fix that this phase's own pure-helper extraction needed.

  **`data-table` — column windowing.** `virtual` widens from a Boolean to a value grammar: `false` (default, unchanged) | `true` / `'rows'` (unchanged from before — every existing consumer is untouched) | `'columns'` (new: horizontal windowing) | `'both'` (new: both axes). Under column windowing, pinned columns, the active cell's column, and a single in-progress edit's column always stay rendered regardless of scroll position; every header level (including grouped headers) windows on the same slice as the body with a clamped `colSpan`; the dedicated filter row windows the same way; and `focusCell` / `getActiveCell` / `activecell-change` all resolve against the absolute (unwindowed) column index, so off-window columns stay fully addressable through the handle. Fill-drag gets edge auto-scroll on all four container edges — this also closes a pre-existing gap on the row axis, where a fill drag previously could not reach unrendered rows past the top or bottom edge of a row-windowed table either.

  Two consumer-visible consequences: `virtual='columns'` (and `'both'`) moves the `<table>` inside an `rdt-scroll` `<div>` wrapper, the same wrapper row windowing already uses; and the windowed path applies `table-layout: fixed`, so columns stop auto-fitting their content — size them via `:columnSizing`, a `<Column size>` attribute, or the resize handle. `virtual={false}` and `virtual` unset remain byte-identical to before this change; `virtual={true}` / `'rows'` remains byte-behavior-identical to today's row-only windowing.

  The `.d.ts` for `virtual` widens from `boolean` to `boolean | string` on all six leaves — a typed-surface change existing consumers with strict TypeScript will see, even though the runtime default is unchanged.

  **`data-table` — `autoMeasure`.** A new, independent `autoMeasure: Boolean` prop (default `false`). When on, the windowing engine feeds `estimateSize()` a running mean of measured row heights instead of the fixed `estimateRowHeight` seed, so `getTotalSize()` (and the scrollbar it drives) converges toward the true content total on a large table with variable-height rows, instead of staying pinned at `rowCount x estimateRowHeight` forever. The re-feed is hysteresis-gated and anchor-preserving — the topmost rendered row's position holds steady while the estimate refines, so content does not visibly lurch. `estimateRowHeight` is unchanged and un-deprecated: it remains the required first-paint seed (the very first render has zero measurements regardless of `autoMeasure`), and remains the explicit, permanent override when `autoMeasure` is off.

  **`combobox` — engine only, no behavior change.** Gains the shared windowing engine's new required host-contract one-liners (`rowsWindowed()`, `autoMeasureOn()`) preserving today's exact semantics: `autoMeasureOn()` returns `false`, so `windowing.rzts`'s content-driven-estimate accumulator stays dead code here, exactly as before. (A gap-closure during review removed five _additional_ column-axis stub declarations — `colVirtualizer`, `colsWindowed()`, `columnCount()`, `columnSize()`, `forcedColumns()` — that an earlier draft of this same patch had also added under a mistaken premise about the compiler's tree-shaking requirements; they were genuinely dead code with zero callers, verified by tracing every function combobox imports from `windowing.rzts` back to its body. Their removal is folded into this same patch bump since neither of them has shipped to npm yet — see `87-16-SUMMARY.md`.) No new props, no behavior change, regenerated dist only. (Listbox's source gets the identical mechanical `rowsWindowed()`/`autoMeasureOn()` addition, but listbox has never been published — per standing policy this repo does not version or changelog packages that are not yet on npm, so listbox is not part of this changeset; its addition ships whenever listbox itself is first published.)

  **`@rozie/core` (and the rest of the toolchain fixed group) — two compiler-level fixes surfaced by this phase.** `@rozie/target-lit` (inlined into `@rozie/core` / `@rozie/cli` / `@rozie/unplugin` / `@rozie/babel-plugin` at build time) fixes a real bug in Lit's emitted output for any `[Boolean, String]` union prop: Lit's built-in `type: Boolean` attribute converter collapses any non-null static attribute value to `true`, silently discarding a string value. `emitNonModelProp()` now emits a custom `converter.fromAttribute` for this prop shape instead. This is the SAME fix that closes `command-palette-lit`'s `appendTo` bug above — one emitter fix, two visible symptoms. Separately, this phase's own `DataTable.rozie` pure-helper extraction (moving framework-agnostic logic into colocated `.ts` helpers) surfaced a real gap in `inlineScriptPartials()`'s tree-shaking: a script partial that only re-exports a name introduced by its own plain-module import (no local declaration body) was not recognized as a valid tree-shake target, silently dropping the backing import and producing a `TS2304` in the emitted leaves. Both are compiler-level fixes; no `.rozie`-author-visible API change.

  **`command-palette` — lockstep republish, with one genuine fix.** Five of its six leaves have a byte-identical emitted diff from this phase: command-palette composes the _published_ combobox package for its own target at compile time rather than the combobox source, so the shared engine change does not reach those five leaves' bytes at all — this patch keeps them in the same release wave as their combobox peer, per the release-mechanics decision that every published leaf should ride the same windowing engine generation. The Lit leaf is the one exception with a real emitted change: its `appendTo` property's Lit `@property({ type: Boolean })` converter previously discarded a string value (`appendTo="body"`, the documented example) by coercing it to `true` via Lit's default Boolean-attribute converter — the string was silently dropped. It now uses an explicit converter that preserves `true` / `false` / a string value correctly, matching the `[Boolean, String]` union type the prop has always declared.

### Patch Changes

- @rozie/runtime-angular@0.7.2

## 0.2.4

### Patch Changes

- 287dbf2: All six `@rozie-ui/data-table-<target>` leaves widen their `@rozie-ui/popover-<target>` peer dependency from `^0.1.0` to `^0.1.0 || ^0.2.0`.

  **Why both, not just the new one.** Combobox moves its own popover peer to `^0.2.0` in this same wave. A caret range on a 0.x version pins the minor, so leaving data-table's range at `^0.1.0` would give any consumer installing both the combobox family and the data-table family two mutually exclusive ranges for the same `@rozie-ui/popover-<target>` package — an unsatisfiable peer pair. Forcing data-table forward to `^0.2.0` alone would avoid that conflict but strand existing data-table consumers on a popover upgrade they have no reason to take, since data-table does not use any of popover's five new props. Admitting both ranges is the option that resolves the conflict without an unnecessary forced upgrade.

  **Why it is safe to admit both.** Data-table composes a `<Popover>` at exactly two sites in source (`DataTable.rozie`), and both are byte-identical, binding only four props: `trigger="click"`, `placement="bottom-end"`, `strategy="fixed"`, `:offset="4"`. All four are present, unchanged, in both `0.1.x` and `0.2.0` — data-table binds none of popover's five new props (`bare`, `disablePositioning`, `keepMounted`, `matchWidth`, `disableDismiss`). The one behavioral change in this wave that touches existing consumers — `aria-haspopup`/`aria-expanded` gating on `hasGestureTrigger()` — only affects `trigger="manual"` popovers; data-table's `trigger="click"` stays on the gesture-trigger branch and sees no ARIA change in either version.

  **Scope of the change.** There is no runtime, API, or DOM change in `@rozie-ui/data-table-<target>` itself. The entire leaf diff is the one peer dependency range line per target, six lines total. This changeset is deliberately separate from the popover-promotion changeset covering combobox and popover: it is its own story about data-table's peer contract, not a restatement of theirs.
  - @rozie/runtime-angular@0.7.1

## 0.2.3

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

## 0.2.2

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

## 0.2.1

### Patch Changes

- Stale-publish reconciliation. The published `0.2.0` tarball predates a regeneration that landed on `main` without a version bump, so the registry kept serving stale bytes across 11 files (`Column.ts`, `DataTable.ts`, the five `Editor*.ts` cell editors, the three `Filter*.ts` filter controls, and `GroupBar.ts`). This release republishes the current generated output. The drift is one mechanical, repo-wide theme, not 11 separate changes: every `Function`-typed input (`aggregationFn`, `validate`, `getSubRows`, each editor's `commit`/`cancel`, each filter's `setFilter`, `applyGrouping`/`clearGrouping`) is now widened from `(...args: unknown[]) => unknown` to `(...args: any[]) => any` — the Angular half of the emitter's function-prop type-lowering fix. The published `unknown`-typed signature rejected a consumer's own typed callback at the call site (`TS2345`, since `unknown` params/return are not assignable from/to a concrete function type); `any` accepts it. No runtime behavior change — these are compile-time-only input type annotations.

## 0.2.0

### Minor Changes

- 1a2e30c: data-table composes `@rozie-ui/popover` via the published-package model (Option A) instead of vendoring its source.

  The header column `⋯` menu previously vendored the popover primitive's source into each data-table leaf. It now resolves the published `@rozie-ui/popover-<target>` package at compile time (via the schema-versioned manifest), and each data-table leaf declares `@rozie-ui/popover-<target>` (`^0.1.0`) as a required runtime **peerDependency**.

  **Consumer action:** install the matching popover leaf alongside data-table, e.g. `@rozie-ui/popover-react` for `@rozie-ui/data-table-react`. (`@floating-ui/dom` is no longer a direct data-table peer — it graduates to the popover leaf's own peer.)

  Also fixes `@rozie-ui/data-table-lit` `sideEffects` (was a css-only allowlist that left the `customElements.define(...)` registrations for `rozie-data-table` / `rozie-column` / `rozie-editor-*` / `rozie-filter-*` unprotected against production tree-shaking).

  **Release ordering:** `@rozie-ui/popover-<target>` must be published to npm before this release, since it is now a required peer of every data-table leaf.
