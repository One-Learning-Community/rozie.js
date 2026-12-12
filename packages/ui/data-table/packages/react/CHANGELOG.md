# @rozie-ui/data-table-react

## 0.11.0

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
- Updated dependencies [4373be2]
- Updated dependencies [27e63f2]
  - @rozie/runtime-react@0.11.3

## 0.10.2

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

## 0.10.1

### Patch Changes

- 5d66b19: Fix the React emitter's model-prop seed typing. A model prop with an authored `tsType` and an array-literal factory default (for example a `[lng, lat]` tuple with `default: () => [0, 0]`) is now emitted as `useControllableState<T>({...})`, so the seed is contextually typed instead of `number[]` failing against the tuple (TS2322). Components without a `tsType`, or with an object-literal factory default, are byte-identical. In `@rozie-ui/data-table-react` four existing calls (`sorting`, `columnFilters`, `grouping`, `columnOrder`) gain their type argument; there is no runtime change.
- 2efcbfa: Fix a React bug where removing two children of a context-registry parent in one render lost one of the removals. A parent that publishes a registry with `$provide` and drops an entry with the copy, `delete`, assign shape (`const n = { ...$data.reg }; delete n[id]; $data.reg = n`) was compiled to `setReg(n)` over a copy of the render-time registry. When two children unmounted in the same commit, each wrote back a copy of the same stale registry and the last write won, so one removed child stayed registered. The shape now compiles to a functional updater, `setReg(prev => { const n = { ...prev }; delete n[id]; return n; })`, so both removals land.

  **Who is affected:** React consumers of `@rozie-ui/data-table-react` (removing two declarative `<Column>`s together left one header on screen) and `@rozie-ui/rete-react` (removing two `<NodeType>`s together left one registered). Other targets already handled this. No API change.

- 2f28ff1: Fix React `$watch` callbacks firing once at mount under React StrictMode (development only). A lazy `$watch` is meant to run only when its watched value changes. The React output skipped the first effect pass with a one-shot flag, and StrictMode's development double-invoke replays the effect with the same refs and the same dependencies, so the spent flag let the replayed pass call the callback with the initial value. A watcher that pushes its initial value back into the engine therefore ran at mount in dev, for example a camera watcher resetting a fitted map.

  The guard now remembers the last-seen dependency values and skips any pass where they are unchanged, so the replay stays silent and a real change still fires. `{ immediate: true }` watchers are unchanged. Production builds never double-invoked effects and behave as before.

  **Who is affected:** React consumers running under `<StrictMode>` in development of any component with a lazy `$watch` (the 19 React packages above). No API change.
  - @rozie/runtime-react@0.11.1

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

- Updated dependencies [affd555]
  - @rozie/runtime-react@0.11.0

## 0.9.3

### Patch Changes

- 68bd1b4: Fixed: on React, Solid and Lit, a table whose `grouping` was non-empty from the first render (`r-model:grouping="['category']"`, a one-way `:grouping`, or the target's equivalent binding) showed no group rows; the rows rendered ungrouped. This affects every React, Solid and Lit consumer that sets `grouping` when the table mounts. Vue, Svelte and Angular were not affected; they get the same rebuilt source with no behaviour change. Those three targets register their `<Column>` children after the table first builds its rows, and the grouped rows were built against no columns and then kept. The table now rebuilds them when its columns arrive, as it already did for `sorting` and `columnFilters`. If you worked around this by setting `grouping` after mount (for example one frame later in a mount hook), you no longer need to: bind it from the start.

## 0.9.2

### Patch Changes

- b42acde: Editing a `getSubRows` child row no longer overwrites a different record. A child row's record is not in the top-level `data` array, and the write used to fall back to the row's visible index, replacing whichever top-level record sat there (and emitting `cell-edit-commit` for the child). Child rows now open no editor (Enter, F2, type-to-edit, click-to-edit, `Shift+F2`, `editCell` / `editRow`), the checkbox toggle declines, and paste, cut, clear and fill-drag skip them; nothing is written and no commit event fires. Editing the parent rows is unchanged. Editing sub-rows themselves is not supported.
- 38bd21d: Fix the React leaf failing to bundle: its built entry imports a stylesheet that the package did not ship in `dist/` (`GroupBar.css` for data-table, `Chart.global.css` for chartjs, `CodeMirror.global.css` for codemirror), so the consumer's bundler could not resolve it. The stylesheets are now copied into `dist/`.

## 0.9.1

### Patch Changes

- e2ef5f6: Docs: `virtual` is chosen when the table mounts. Changing it afterwards isn't supported, so remount the table instead (for example with a `:key`). `columnLines` notes that each line takes 1px inside the cell, so unpinned columns outside column windowing render 1px wider.
- a60b6f6: Rebuilt with the current compiler: the `<input>`/`<textarea>` change listener now passes its event names to `rozieNativeListeners`, so its handler gets the precise event type. No behaviour change.
- Updated dependencies [a60b6f6]
  - @rozie/runtime-react@0.10.2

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

## 0.7.4

### Patch Changes

- b52bd14: Regenerated with the React `@change` fix: the combobox text input and the data-table date editor attach the DOM `change` event through their `ref` instead of React's per-keystroke `onChange`. Both components already stopped or ignored that event, so behaviour is unchanged.
- 05cb9db: Regenerated with the React keyed-loop fix: the detail row no longer repeats the row key that its enclosing `Fragment` already carries, so two siblings no longer share one key. Rendered markup is unchanged.
- Updated dependencies [b52bd14]
  - @rozie/runtime-react@0.10.1

## 0.7.3

### Patch Changes

- cf49212: Regenerated with the compiler fixes found while building `@rozie-ui/select`. Depending on the target and the component:
  - Angular: a two-way (`model: true`) prop is now controlled while the consumer binds a value — a write by the component only emits `<name>Change`, so a consumer that refuses the change keeps the control on its value. The prop keeps its `ModelSignal` type. `$onUpdate` hooks now run (after every render); they never ran before. An output named like a native bubbling event (`change`, `submit`, `reset`, `select`) no longer also delivers the native event to a consumer's binding.
  - Vue: a two-way prop bound one-way (`:value` without `v-model`) is now controlled too: the component's write emits `update:value` and the control keeps the consumer's value.
  - React: an `$expose` verb now runs in `flushSync`, so calls made in one tick each see what the call before left; primitive script constants are plain `const`s; a body statement no longer reads a binding declared after it on the first render.
  - Svelte, Solid: a `$watch` now sees a `$data` write made in `$onMount`.
  - Lit: a `$watch` whose getter reads both props and `$data` re-runs when only the prop changes; duplicated comments in lifecycle bodies are gone.
  - @rozie/runtime-react@0.10.0

## 0.7.2

### Patch Changes

- c362398: The npm package now includes `CHANGELOG.md`. It was written for every release but left out of the tarball, because npm no longer adds a changelog by itself, so a behaviour change recorded there (such as the 0.7.0 combobox Ctrl/Cmd/Alt+Enter change) was invisible to anyone reading the installed package.
- edb2ec4: DataTable: all 17 event handlers, the imperative handle and the scoped-slot parameters now have real types instead of `(...args: any[]) => void`, `(...args: any[]) => any` and `any`.
  - Events: the state events carry the matching TanStack Table type (`sort-change` → `SortingState`, `selection-change` → `RowSelectionState`, `page-change` → `PaginationState`, and likewise `expand-change`, `group-change`, `pin-change`, `reorder-change`, `resize-change`, `visibility-change`). The rest have exported payload types: `DataTableFilterChangePayload`, `DataTableActiveCellChangePayload`, `DataTableCellEditCommitPayload`, `DataTableRowEditCommitPayload`, `DataTableRowActivatePayload`, `DataTableRangeChangePayload`, `DataTableHistoryChangePayload` and `DataTableVisibleRangeChangePayload`.
  - Handle: every verb now has a typed signature (for example `sortColumn(colId: string, desc?: boolean)`, `getActiveCell(): DataTableActiveCell`, `getSelectedRange(): DataTableRange`, `pinColumn(colId, 'left' | 'right' | false)`). `DataTableCellPosition`, `DataTableActiveCell`, `DataTableRange` and `DataTableGroupableColumn` are exported.
  - Slots: the `#cell`, `#editor`, `#colHeader`, `#filter`, `#selectAll`, `#selectCell`, `#groupBar`, `#placeholder` and `#detail` parameters are typed (`columnId: string`, `commit: (value: any) => void`, `column: Column<any, unknown>`, …).

  Row data has no generic, so row-data positions (`row`, `value`, `oldValue`, `newValue`) stay `any`. A handler written against a different payload shape may now be rejected by the type checker.

- Updated dependencies [c362398]
  - @rozie/runtime-react@0.9.0

## 0.7.1

### Patch Changes

- a9d67cb: Accept `@rozie-ui/popover-<framework>` 0.3 as a peer dependency, alongside the 0.2 range (and, for data-table, the 0.1 range). Popover 0.3 adds the `reference` prop; the popover features these components already use are unchanged.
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

- 4f2148d: **Fixed: lazy placeholder rows are now excluded from every clipboard write and from full-row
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
  - @rozie/runtime-react@0.7.5

## 0.5.0

### Minor Changes

- b084200: Two behavior changes plus the documentation remediation pass.

  **`pinned` is now a real initial pin seed.** A per-column `pinned` of `left`/`right` — from `<Column pinned>` or from the `columns` config array — was previously inert metadata. It is now applied once as the table's starting `columnPinning` state, so `getIsPinned()` reports it and the column joins the matching sticky rail. That also **reorders** the column, since table-core orders visible cells `[left-pinned, center, right-pinned]`. A consumer who has already expressed a pin owns the slice and the declaration is ignored; an interactive unpin is never re-applied.

  **The four theme bridges now assign at `:root`.** `bootstrap`, `material`, and `shadcn` previously assigned their tokens only on the table's own classes. On the Lit target both `.rozie-data-table` and `.rozie-data-table-wrap` render inside the component's shadow root, where a document-level class selector can never match — so all four bridges were inert on Lit. Trade-off, stated rather than buried: two tables on one page can no longer take different bridges by ancestor class alone. Per-instance overrides still work on the five light-DOM targets via the class selectors, and on all six by setting the public tokens on any ancestor.

  Also fixes a column resize that did nothing on React (stale mount-time `columnSizingInfo`), a column-window versioning bug that collapsed the column spacer, and a focus steal in the grid active-cell path. The published token surface is now documented accurately: 18 public `--rozie-data-table-*` tokens wired onto 82 internal `--rdt-*` tokens, with the 58 that have no public counterpart named explicitly rather than implied to be covered.

  No type-shape change: the `.d.ts` delta is documentation comments only, with nothing removed.

### Patch Changes

- @rozie/runtime-react@0.7.4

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
  - @rozie/runtime-react@0.7.3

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

- @rozie/runtime-react@0.7.2

## 0.2.9

### Patch Changes

- 287dbf2: An emitter fix in the shared public `.d.ts` renderer closes a `TS2300` duplicate-identifier defect that shipped in the published `@rozie-ui/data-table-react` React leaf.

  **`@rozie/core`.** `src/codegen/renderPropsInterface.ts` — the framework-agnostic public `.d.ts` / `.d.rozie.ts` renderer shared by all six targets' `emitTypes.ts` — emitted one `render<Slot>` field (or `children`) per slot OCCURRENCE in `ir.slots` rather than one per DISTINCT slot name. A component that repeats the same named slot across several mutually-exclusive `r-if` render branches therefore minted a public `.d.ts` with duplicate identifiers — a hard TypeScript error, not a lint nit. Now deduped by name, first-occurrence-wins. Every per-target INLINE interface emitter already guarded this same defect class; only the shared public renderer did not.

  **`@rozie-ui/data-table-react`.** The published `0.2.8` tarball's `src/DataTable.d.ts` carried seven duplicated interface members — `renderCell`, `renderColHeader`, `renderDetail`, `renderEditor`, `renderFilter`, `renderSelectAll`, `renderSelectCell` — 14 `error TS2300: Duplicate identifier` occurrences within that file, reproducing the exact renderer defect above. Unpacking the published tarball narrows the blast radius: the duplication lives ONLY in the sidecar `src/DataTable.d.ts`; the package's actual `types` entry is `dist/index.d.mts`, which has one of each field and imports nothing but `react`, and the exports map exposes only `"."` (→ `dist`) and `"./themes/*"` (→ CSS) — `src/DataTable.d.ts` ships inside the tarball but is unreachable through the exports map and unreferenced by the type entry. This is therefore a real defect in the shipped sidecar declarations consumed by IDE and author-side tooling that reads `src/` directly, NOT a break in the ordinary consumer typecheck path (`import` resolution through `dist/index.d.mts` was never affected). This patch republishes the corrected declaration with no runtime or API change.

- 287dbf2: All six `@rozie-ui/data-table-<target>` leaves widen their `@rozie-ui/popover-<target>` peer dependency from `^0.1.0` to `^0.1.0 || ^0.2.0`.

  **Why both, not just the new one.** Combobox moves its own popover peer to `^0.2.0` in this same wave. A caret range on a 0.x version pins the minor, so leaving data-table's range at `^0.1.0` would give any consumer installing both the combobox family and the data-table family two mutually exclusive ranges for the same `@rozie-ui/popover-<target>` package — an unsatisfiable peer pair. Forcing data-table forward to `^0.2.0` alone would avoid that conflict but strand existing data-table consumers on a popover upgrade they have no reason to take, since data-table does not use any of popover's five new props. Admitting both ranges is the option that resolves the conflict without an unnecessary forced upgrade.

  **Why it is safe to admit both.** Data-table composes a `<Popover>` at exactly two sites in source (`DataTable.rozie`), and both are byte-identical, binding only four props: `trigger="click"`, `placement="bottom-end"`, `strategy="fixed"`, `:offset="4"`. All four are present, unchanged, in both `0.1.x` and `0.2.0` — data-table binds none of popover's five new props (`bare`, `disablePositioning`, `keepMounted`, `matchWidth`, `disableDismiss`). The one behavioral change in this wave that touches existing consumers — `aria-haspopup`/`aria-expanded` gating on `hasGestureTrigger()` — only affects `trigger="manual"` popovers; data-table's `trigger="click"` stays on the gesture-trigger branch and sees no ARIA change in either version.

  **Scope of the change.** There is no runtime, API, or DOM change in `@rozie-ui/data-table-<target>` itself. The entire leaf diff is the one peer dependency range line per target, six lines total. This changeset is deliberately separate from the popover-promotion changeset covering combobox and popover: it is its own story about data-table's peer contract, not a restatement of theirs.
  - @rozie/runtime-react@0.7.1

## 0.2.8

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

## 0.2.7

### Patch Changes

- @rozie/runtime-react@0.6.0

## 0.2.6

### Patch Changes

- Stale-publish reconciliation. The published `0.2.5` tarball predates commit `1b0e5254`'s value-position stale-closure fix and never carried it — `pnpm publish` silently skips an already-published version, so the registry has been serving the pre-fix bytes at `0.2.5` since 2026-08-06.
  - **Fix: the deferred indeterminate-checkbox sync ran against a stale closure.** `syncIndeterminate` was invoked twice per selection-change cycle — once synchronously through an already-fresh ref, and a second time deferred via `queueMicrotask`/`Promise.resolve().then()`, but that second call passed the raw mount-time function identity rather than the ref, so it kept re-running the closure captured when the table was first constructed instead of the current one. Both calls now route through the same fresh reference.
  - **Fix: the 12 table-core `onXChange` callbacks (sorting, filters, pagination, selection, column visibility/sizing/order/pinning, grouping, expansion) were bound by identity at the table's one-time construction.** A consumer whose `onSortingChange`/etc. prop identity changes after mount — for example an inline handler closing over updated local state — had every subsequent table-core callback keep dispatching to that first-render closure. Each callback is now ref-indirected, so table-core always calls through to the consumer's current handler.
  - No prop / event / slot / handle surface change.

- Updated dependencies
  - @rozie/runtime-react@0.5.1

## 0.2.5

### Patch Changes

- Mount-time staleness fix. Values read inside `$onMount` are now mirrored through synced refs, so a callback registered once at mount no longer reads the first render's values for the lifetime of the component. A consumer that changes a prop — or passes a new handler identity — after mount is now observed by the mount-registered callback instead of being silently ignored.

  This is the largest ripple in the wave — 19 synced refs across both shipped components:
  - **Prop reads** (`DataTable`) — `getSubRows`, `manual` and `virtual`. Switching to manual pagination/sorting, toggling virtualization, or supplying a new `getSubRows` after mount is now observed by the mount-registered table wiring.
  - **Helper calls** (`DataTable`, 14) — `clampActiveCell`, `currentData`, `currentState`, `effectiveColumnFilters`, `effectiveGlobalFilter`, `effectiveSorting`, `focusCellWhenReady`, `indexOfRowIn`, `isGrid`, `syncIndeterminate`, `tableColumns`, `virtualizerOptions`, `windowSource`, `writePagination`. The mount-time table/virtualizer wiring now reads live filter, sort, pagination and windowing state instead of the snapshot taken at mount.
  - **Helper calls** (`Column`, 2) — `buildSpec` and `colId`.

  In practice this is what makes a grid whose columns, filters or data source change after first paint keep its active-cell tracking, windowing and pagination writes consistent.

- `Column`'s mount effect no longer emits the `react-hooks/exhaustive-deps` suppression.
- No `$emit` handler prop was affected. No API surface change.
- @rozie/runtime-react@0.2.3

## 0.2.4

### Patch Changes

- Regenerated against `@rozie/core@0.3.1`. The public `.d.ts` no longer types `applyGrouping`/`clearGrouping` (on `renderGroupBar`), `toggle` (on `renderSelectAll`), or `setFilter` (on `renderFilter`) as `unknown` — all four resolve to top-level script functions and now type callable (`(...args: any[]) => any`), reversing the 0.3.0 regression that broke a strict-TS consumer calling `setFilter` per the documented API. No runtime behavior change; type surface only.

## 0.2.3

### Patch Changes

- Regenerated against `@rozie/core@0.3.0`. The public `.d.ts` no longer types unresolved `r-for` slot-context params as callable (`() => void`) — they're now `unknown`, matching what the runtime actually hands the caller. No API surface change.

## 0.2.2

### Patch Changes

- @rozie/runtime-react@0.2.1

## 0.2.1

### Patch Changes

- @rozie/runtime-react@0.2.0

## 0.2.0

### Minor Changes

- 1a2e30c: data-table composes `@rozie-ui/popover` via the published-package model (Option A) instead of vendoring its source.

  The header column `⋯` menu previously vendored the popover primitive's source into each data-table leaf. It now resolves the published `@rozie-ui/popover-<target>` package at compile time (via the schema-versioned manifest), and each data-table leaf declares `@rozie-ui/popover-<target>` (`^0.1.0`) as a required runtime **peerDependency**.

  **Consumer action:** install the matching popover leaf alongside data-table, e.g. `@rozie-ui/popover-react` for `@rozie-ui/data-table-react`. (`@floating-ui/dom` is no longer a direct data-table peer — it graduates to the popover leaf's own peer.)

  Also fixes `@rozie-ui/data-table-lit` `sideEffects` (was a css-only allowlist that left the `customElements.define(...)` registrations for `rozie-data-table` / `rozie-column` / `rozie-editor-*` / `rozie-filter-*` unprotected against production tree-shaking).

  **Release ordering:** `@rozie-ui/popover-<target>` must be published to npm before this release, since it is now a required peer of every data-table leaf.
