---
"@rozie-ui/data-table-vue": patch
"@rozie-ui/data-table-react": patch
"@rozie-ui/data-table-svelte": patch
"@rozie-ui/data-table-angular": patch
"@rozie-ui/data-table-solid": patch
"@rozie-ui/data-table-lit": patch
---

Bug fixes from the 0.10.x review of the data table. No prop, event, verb, slot, type or CSS class was added, removed or renamed. Some behaviour that an app could have relied on changed, and the template whitespace fix moves a few spaces in rendered text; both are listed under Changed.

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
  - On Svelte, the ` - ` between the two `FilterNumberRange` inputs keeps its spaces.
  - On Lit, the stray spaces between inline buttons and spans are gone.
