---
"@rozie-ui/data-table-vue": minor
"@rozie-ui/data-table-react": minor
"@rozie-ui/data-table-svelte": minor
"@rozie-ui/data-table-angular": minor
"@rozie-ui/data-table-solid": minor
"@rozie-ui/data-table-lit": minor
---

### Added

- `typedText` on the `#editor` slot scope (`string | null`). When a printable key opens a `custom` editor, it holds that key plus any keys typed before focus reaches the editor; it is `null` for any other opening (`F2`, `Enter`, a click, `editCell`, a row edit) and for every other cell, and goes back to `null` when the edit ends. `value` is unchanged. An `Escape` typed while the editor is opening cancels it, unless your editor calls `preventDefault()` on it; an `Enter` or `Tab` is delivered to the editor's focused control. If the editor never takes focus, an `Enter` or `Tab` leaves it open with its typed text, and the keys typed after it are dropped; keys reach the editor again once it takes focus.
- `EditorText` and `EditorNumber` take an optional `typedText` prop (default `null`). Given a string they start their draft from it, with the caret at the end, so spreading the slot scope into them makes typing `-5` then `Enter` commit `-5`.

### Fixed

- One-way `data` with no `getRowId`, and a `cell-edit-commit` handler that saves and refetches: when the refetch came back in another order, so that a different record sat at the edited row, the editor a `Tab` had opened on that row stayed open and `Enter` wrote its draft into that other record. Refetched data is now taken for the echo of the table's write only when the record at the edited row equals the record the table wrote, and an open editor stays open only while its row still shows the record it opened on (also when the parent keeps the other records' identity and re-sorts); otherwise the open editor is cancelled and nothing is written. "Equal" compares the data: a JSON or `structuredClone` round-trip of the records the table wrote (nested objects, arrays, `Date`s) keeps the next editor open, as before, while a record the server changed cancels it. A parent whose refetch may return changed or reordered records should pass `getRowId`, so the editor follows its record by id.
- Lit: the page-size select, the built-in select editor, `EditorSelect` and `FilterSelect` follow their bound value after the user has picked an option (the options' `selected` is now set as a property).
- `virtual` (row windowing; most visible with `autoMeasure`, which also re-estimates the rows not yet rendered): a scroll to the bottom made while the first rows were still being measured (a "open at the end" scroll right after the data loads, or a fast drag to the bottom) could stop well short of the last row and stay there. The table took the scroll corrections it makes for rows measured above the viewport as the user scrolling away, and judged "at the end" against a height that had already grown since the scroll. A view at the end now stays at the end until the user scrolls up, and a table too short to scroll is never treated as scrolled to its end. A scroll up made while those rows are still measuring is kept: it is no longer undone by a correction computed from the old position, nor taken for a new scroll to the end. For as long as a view sits held at the end (not only while rows first measure) the table sets `overflow-anchor: none` inline on its scroll container (it positions the view itself), and removes it when the hold ends: the user scrolls up, or the row count changes.
