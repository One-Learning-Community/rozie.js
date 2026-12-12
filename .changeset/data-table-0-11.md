---
"@rozie-ui/data-table-vue": minor
"@rozie-ui/data-table-react": minor
"@rozie-ui/data-table-svelte": minor
"@rozie-ui/data-table-angular": minor
"@rozie-ui/data-table-solid": minor
"@rozie-ui/data-table-lit": minor
---

### Added

- `typedText` on the `#editor` slot scope (`string | null`). When a printable key opens a `custom` editor, it holds that key plus any keys typed before focus reaches the editor; it is `null` for any other opening (`F2`, `Enter`, a click, `editCell`, a row edit) and for every other cell, and goes back to `null` when the edit ends. `value` is unchanged. An `Escape` typed while the editor is opening cancels it; an `Enter` or `Tab` is delivered to the editor's focused control.
- `EditorText` and `EditorNumber` take an optional `typedText` prop (default `null`). Given a string they start their draft from it, with the caret at the end, so spreading the slot scope into them makes typing `-5` then `Enter` commit `-5`.

### Fixed

- One-way `data` with no `getRowId`, and a `cell-edit-commit` handler that saves and refetches: when the refetch came back in another order, so that a different record sat at the edited row, the editor a `Tab` had opened on that row stayed open and `Enter` wrote its draft into that other record. Refetched data is now taken for the echo of the table's write only when the record at the edited row equals the record the table wrote; otherwise it is an external swap and the open editor is cancelled. A parent that echoes a copy of the same records still keeps the next editor open.
- Lit: the page-size select, the built-in select editor, `EditorSelect` and `FilterSelect` follow their bound value after the user has picked an option (the options' `selected` is now set as a property).
- `virtual` + `autoMeasure`: a scroll to the bottom made while the first rows were still being measured (a "open at the end" scroll right after the data loads, or a fast drag to the bottom) could stop well short of the last row and stay there. The table took the scroll corrections it makes for rows measured above the viewport as the user scrolling away, and judged "at the end" against a height that had already grown since the scroll. A view at the end now stays at the end until the user scrolls up, and a table too short to scroll is never treated as scrolled to its end.
