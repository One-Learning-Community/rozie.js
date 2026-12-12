# Editing

By default every cell is read-only. Mark a `<Column editable>` (and bind `r-model:data` to receive the writes) to make that column's cells editable — **the component owns the edit state**: the consumer binds the single `data` model and listens for the commit events, with no manual re-sync. A committed edit writes a **fresh** `data` array back (never an in-place mutation).

::: warning Editing requires grid mode
Every pointer and keyboard edit-entry path — double-click, `singleClickEdit`, a printable keypress,
`F2`, and `Shift+F2` for full-row edit — is gated on `interactionMode="grid"`. In the default
`interactionMode="table"` a `<Column editable>` column renders read-only and the only way into an
editor is the imperative `editCell` / `editRow` handle verbs. Set `interactionMode="grid"` on the
table whenever you want editing.
:::

```rozie
<DataTable :data="$data.rows" r-model:data="$data.rows" interactionMode="grid"
  @cell-edit-commit="onCommit($event)">
  <Column field="name" header="Name" editable editor="text" />
  <Column field="qty" header="Qty" editable editor="number" :validate="(v) => Number(v) >= 0 || 'must be >= 0'" />
  <Column field="status" header="Status" editable editor="select" :editorOptions="$data.statusOptions" />
  <Column field="active" header="Active" editable editor="checkbox" />
</DataTable>
```

A cell enters edit mode on **double-click**, on `F2` / `Enter` (which seeds the current value), or via the [`editCell(rowIndex, colIndex)`](/components/data-table-api#imperative-handle) verb. Set `singleClickEdit` to open the editor on a single click instead of a double-click. `Enter` commits; `Escape` cancels.

A printable keypress also opens the editor, but what it does with the typed character depends on the editor type: on `text` / `number` it seeds the editor with that character (replacing the current value); on `select` it opens with the current value instead, exactly like `F2` / `Enter` (a typed character is not a valid option, so it is not used to seed). A `custom` editor also opens with the current `value`, and gets what was typed as `typedText` (see [Opening a custom editor by typing](#opening-a-custom-editor-by-typing)). A `checkbox` cell is different again — `Space`, `Enter`, and `F2` toggle and commit it **instantly, with no editor opening at all**; no other printable key does anything on a checkbox cell.

Committing an editor you did not change (a bare `Enter`, `Tab` or click-away) writes nothing: the cell keeps its value exactly as stored, even when the editor would have shown it as text. The one exception is a select editor opened on a value that is not among its options: it shows the first option, and `Enter` writes that option. `Tab`, a click away or a blur still write nothing.

**Built-in editor types** (the `editor` Column prop): `'text'` (default `<input type="text">`), `'number'` (also a text input, with no spinner and no `inputmode`: it accepts `-5`, `.5` and `1e3` and cancels on text that is not a number, such as `1,5`), `'select'` (populate `editorOptions` with `[{ value, label }]`), `'checkbox'`, `'date'` (a native `<input type="date">` committing an ISO `YYYY-MM-DD` string), and `'custom'` (no built-in editor — the `#editor` slot drives it).

**Validation.** The `validate` Column prop runs synchronously on commit: return `true` (or nothing) to accept, or a string to reject (any other value, such as `false`, rejects with a generic message) — the editor stays open and the message is announced via an aria-live region, and `cell-edit-commit` does **not** fire. Validators are defensively wrapped (a thrown error coerces to a generic message).

**Full-row edit.** `Shift+F2` on a row (or the [`editRow(rowIndex)`](/components/data-table-api#imperative-handle) verb) opens every editable cell in the row at once; `Tab`/`Shift+Tab` move between editors. `Enter` commits the whole row in one `r-model:data` write + one `row-edit-commit` (validated together — one failure blocks the commit); `Escape` reverts the row as a unit. Clicking outside the row commits it, the same as `Enter`. Like every other pointer/keyboard edit-entry path, `Shift+F2` is gated on `interactionMode="grid"`; the imperative `editRow` verb is not.

**The `#editor` scoped slot** (scope `{ columnId, column, row, value, commit, cancel, columnLabel, autofocus, rangeSize }`) replaces the built-in editor for a column — dispatch by `columnId`. `commit(newValue)` validates + commits (firing `cell-edit-commit`); `cancel()` closes without saving; `autofocus` tells the editor whether the host wants it to take initial focus — drive your input's focus from it.

The grid keeps its keymap around your editor: `Tab`/`Shift+Tab` commit and move to the next/previous editable cell, exactly as they do for the built-in editors, and in full-row edit `Enter` commits the whole row and `Escape` reverts it. To carry your editor's value, `Tab` moves focus off it, so **call `commit(draft)` from your control's blur handler** — every shipped drop-in does. If your editor handles `Tab` itself (a multi-field editor, say), call `preventDefault()` on the event and the grid leaves it alone. In full-row edit, `commit(value)` only stages that cell's draft; the row is written once, on `Enter`. On React/Solid it is the `renderEditor` / `editorSlot` render prop and on Lit the `.editor` property (the documented divergence).

**Filling a range from the editor.** With a block of cells selected, `Ctrl`/`Cmd`+`Enter` in the editor writes its value to every selected cell in the active cell's column; plain `Enter` and blur still commit the active cell only. Your editor needs no changes for this: any `commit(value)` it makes while handling that keypress goes to the range. Two scope fields cover the rest:

- `rangeSize` is the number of cells a range fill would write (`1` when no range is selected). Use it to show something like "Apply to 24 cells".
- `commit(value, { toRange: true })` fills the range explicitly, for an "Apply to all" button or an editor that commits after the keypress (on blur, or after an async step).

The grid sees `Ctrl`/`Cmd`+`Enter` in the capture phase, before your editor's own key handlers run. One case comes before it: on React, an `onKeyDownCapture` handler on your editor runs ahead of the grid, so a commit made there writes one cell. Commit from `onKeyDown` instead, or call `commit(value, { toRange: true })`.

A range fill writes the value as is, with no conversion to text, so an array or object survives. It follows the paste rules: cells whose validator rejects the value are skipped, the whole fill is one undo step, `cell-edit-commit` fires once per changed cell, and the result is announced as "N of M cells updated". If the cell being edited rejects the value, the editor stays open with the error, as it does for a single-cell commit. The range stays selected afterwards. See [Grid mode — clipboard, fill & clear](/components/data-table-grid-mode#clipboard-fill-clear).

**Per-column `editor-<columnId>` slot family.** Instead of dispatching `#editor` by `columnId` yourself, you can fill a single column's editor directly — `#editor-status="{ row, value, commit, cancel }"` — which wins over a generic `#editor` fill for that one column, which in turn wins over the built-in editor. Both the family and the generic `#editor` tier are gated identically: they reach only columns declaring `editor="custom"`. See [Columns — per-column slot families](/components/data-table-columns#per-column-slot-families) for the full precedence and gate rules shared across all four seams.

The commit events are `cell-edit-commit` (payload `{ rowId, columnId, oldValue, newValue }`) and `row-edit-commit` (payload `{ rowId, changes }` for the columns whose value actually changed) — see the [Events](/components/data-table-api#events) reference. Drive editing imperatively with `editCell` / `editRow` / `commitEditing` / `cancelEditing` (`cancelEditing()` closes the open editor without committing, like Escape).

**Group-header rows are never editable.** When [grouping](/components/data-table-grouping) is active, a group-header row stands for a set of records rather than being one, so it has nothing to write to. No edit-entry path opens an editor on one — Enter, F2, Space, a printable key, click-to-edit and `Shift+F2` all decline, and Enter toggles the group instead. Paste, cut, clear and fill-drag skip any group-header row inside the target range (a skipped cell still counts toward the "N of M cells" announcement). Copy is unaffected. This holds regardless of the column's own `editable` flag.

::: warning Changed in 0.3.2
Before 0.3.2 an editable non-grouping column would open an editor on a group-header row, and committing wrote to the group's **first member record** — silently modifying a row the user was not editing. Paste and fill-drag wrote through the same path. If your app allowed editing while grouped, audit for records changed this way.
:::

**Nested sub-rows (`getSubRows`) are not editable.** A child row produced by [`getSubRows`](/components/data-table-expandable) is not an element of the top-level `data` array — it lives inside its parent's `children` — so the table has no top-level record to write the edit to. No edit-entry path opens an editor on one (Enter, F2, a printable key, click-to-edit, `Shift+F2`, `editCell` / `editRow`), Space does not toggle a checkbox cell on one, and paste, cut, clear and fill-drag skip them like group-header rows. The parent rows of the same table edit normally. If you need to edit nested data, render the children with your own editable control and update your own `children` arrays; the table does not write into them.

::: warning Changed in 0.9.2 (0.9.3 for Lit)
Before 0.9.2 (0.9.3 for `@rozie-ui/data-table-lit`) an editable column opened an editor on a `getSubRows` child row, and committing wrote the value onto whichever **top-level record** sat at the child's visible row position (and emitted `cell-edit-commit` for the child). Paste and fill-drag wrote through the same path. If your app edited a tree table, audit for records changed this way.
:::

**A parent that saves and refetches.** With one-way `data` and no `getRowId`, the table can only tell rows apart by position. When new data arrives while an editor is open (for example a refetch inside your `cell-edit-commit` handler, after a `Tab` has already opened the next editor), the editor stays open only if the row under it still holds a record equal to the one it opened on. Equal means the same data: a JSON or `structuredClone` round-trip of the records the table wrote counts as equal, with nested objects, arrays and `Date`s compared by value. Otherwise, for instance when the refetch comes back in another order or the server changed the record, the editor is cancelled and nothing is written. If your refetch may return changed or reordered records, pass `getRowId`: the open editor then follows its record by id.

## What an emptied cell commits

Clearing a cell — deleting its text and committing, `Delete`/`Backspace` over a range, a `Cut`,
or pasting an empty TSV field — does **not** commit the same value for every column. The
commit funnel coerces by the column's `editor` type:

| `editor` | An emptied cell commits |
| --- | --- |
| `number` | `null` — there is no empty number, and `Number('')` is `0`, which would silently write a real zero. An editor holding text that is not a number (`-`, `.`, `1e`) cancels the edit instead: nothing is written. A paste or fill of text that is not a number (`1,5`, `abc`) leaves the cell unchanged and counts as invalid in the announcement, like a value your validator rejects |
| `text` (and the `r-else` fallback) | `''` |
| `select` | `''`. A value that matches an option is written as that option's own `value`, so a numeric option stays a number. A select editor whose cell value is not among the options shows the first option; `Enter` writes that option, and leaving with `Tab`, a click away or a blur writes nothing; a value outside the options that arrives without the editor (a paste) is left to your validator |
| `checkbox` | `false` |
| `date` | `''`. The value is written as it arrives, so a paste writes its text unchanged; check the format in your validator if you need to |
| `custom` | whatever your `#editor` fill passes to `commit(...)`; nothing is coerced. An untouched editor that commits `null` over a field that is missing (`undefined`) counts as no change: nothing is written and no event fires |

A `checkbox` column coerces on the way in as well, because paste, `Cut` and `Delete` over a
range write without opening the built-in control and arrive as a plain TSV **string**. (A
fill-drag is different: it copies each source cell's stored value, not its text, so it writes
whatever type the source holds; the target column's type rule still applies, as on a number
column.) `true` / `1` / `yes` / `y` / `on` (any case, any surrounding whitespace)
and a non-zero number commit `true`; everything else, including `''` and unrecognised text,
commits `false`. That is lossy on purpose: the alternative is letting the literal text
`"maybe"` land in a field your model declares boolean.

That is type-correct per column but it is **not uniform across columns**, which matters the
moment one operation spans several: `Delete` over a range covering a text column and a number
column writes `''` into one and `null` into the other in the same `r-model:data` update. An
"is this cell empty?" check on the consumer side has to accept both. The rule is stable and
will not change silently — it is asserted per editor type in the grid-edit battery.

## Drop-in editor components

The `#editor` slot is fully headless — you can render any control. For the common cases the package also ships **opt-in drop-in editor components** so you don't have to hand-roll the input wiring: `EditorText`, `EditorNumber`, `EditorSelect`, `EditorCheckbox`, and `EditorDate`. They are **additive named exports** alongside `DataTable` (which stays the headless **default** export — importing the editors is byte-identical-off if you never use them):

```ts
import { DataTable, Column, EditorText, EditorNumber, EditorSelect, EditorCheckbox, EditorDate }
  from '@rozie-ui/data-table-<target>';
// (Vue: `import DataTable, { Column, EditorText, … }` — DataTable is the default.
//  Lit: the single side-effect import registers the <rozie-editor-*> custom elements.)
```

Each drop-in takes the `#editor` slot scope as its props — `{ columnId, column, row, value, commit, cancel, autofocus, typedText }` (`rangeSize` is there too, for your own editors; `EditorText` and `EditorNumber` read `typedText`, the others ignore it) — and `EditorSelect` additionally takes `options: [{ value, label }]` (the same shape as `<Column editorOptions>`). Mark the column `editor="custom"` so the slot drives rendering, then dispatch by `columnId` inside `#editor` and forward the scope to the matching drop-in. Use them **as-is**, or fork one as a template for a bespoke editor.

| Component | Renders | Extra props |
| --- | --- | --- |
| `EditorText` | `<input type="text">` | `typedText` (from the scope) |
| `EditorNumber` | `<input type="text">` | `typedText` (from the scope) |
| `EditorSelect` | `<select>` | `options: [{ value, label }]` |
| `EditorCheckbox` | `<input type="checkbox">` | — |
| `EditorDate` | `<input type="date">` | — |

### Opening a custom editor by typing

When a printable key opens a `custom` editor, the `#editor` scope carries `typedText`: the key that opened it, plus any keys typed before focus reaches your editor (Backspace removes the last one). It is `null` when the editor was opened any other way (`F2`, `Enter`, a click, `editCell`, a row edit), and for every cell except the one being opened. It is set before your editor first renders and updates during that short opening window, stops changing once focus is inside the editor's cell, and goes back to `null` when the edit ends. `value` is still the stored value. An `Escape` typed in the window cancels the edit, unless your editor calls `preventDefault()` on it; an `Enter` or `Tab` is delivered to your editor's focused control once it has focus (if nothing in the editor takes focus, the editor stays open with the typed text, and the keys typed after the `Enter` or `Tab` are dropped; keys reach your editor again once it takes focus).

`EditorText` and `EditorNumber` take `typedText` as a prop: given a string they start their draft from it instead of `value`, with the caret at the end, so typing `-5` and `Enter` on a number cell commits `-5`. Spreading the scope into them forwards it with no change:

```vue
<DataTable interactionMode="grid" v-model:data="rows">
  <Column field="name" header="Name" :editable="true" editor="custom" />
  <Column field="note" header="Note" :editable="true" editor="custom" />
  <template #editor="scope">
    <EditorText v-if="scope.columnId === 'name'" v-bind="scope" />
    <!-- your own editor: start from the typed text when there is one -->
    <MyNoteEditor v-else :initial="scope.typedText ?? scope.value" :commit="scope.commit" :cancel="scope.cancel" :autofocus="scope.autofocus" />
  </template>
</DataTable>
```

**Clicking away from a custom editor.** When the user clicks outside an open `#editor` editor, or your code calls `commitEditing()`, the table blurs the focused control inside the editor so that its own blur handler can commit. A single-cell editor that is still open a frame later is cancelled only in two cases: the user pressed another cell of the same grid, or the blur came from `commitEditing()` (focus then returns to the editor's cell). A press outside the grid, or focus moving elsewhere, such as into the editor's own popup, leaves it open, and a later `commit(value)` or `cancel()` from it still works. Focus then returns to the editor's cell once it has nowhere else to be, for example when your popup is removed and focus falls to the page. The table waits up to 5 seconds for a popup that still holds focus to close. If the user has moved focus to another control outside the grid, it stays there. A row edit commits on a click outside the editing row. If your `commit` call is rejected by the column's `validate`, the editor stays open and focus goes back into it. Keys that belong to an IME composition (`isComposing`) never commit, move or open an editor.

## Per-framework code

The per-target wiring is the [editable cells snippet](/components/data-table-usage#editable-cells-inline-edit-validation) and the [drop-in editor components snippet](/components/data-table-usage#drop-in-editor-components-editor) on the usage page.

## See also

- [Columns](/components/data-table-columns) — the `editable` / `editor` / `validate` Column attributes.
- [Grid mode & keyboard](/components/data-table-grid-mode) — pairs naturally with editing for spreadsheet-style entry.
- [API reference](/components/data-table-api) — the `cell-edit-commit` / `row-edit-commit` events and the editing verbs.
