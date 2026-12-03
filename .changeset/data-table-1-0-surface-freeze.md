---
"@rozie-ui/data-table-react": minor
"@rozie-ui/data-table-vue": minor
"@rozie-ui/data-table-svelte": minor
"@rozie-ui/data-table-angular": minor
"@rozie-ui/data-table-solid": minor
"@rozie-ui/data-table-lit": minor
---

data-table 0.10 freezes the public API ahead of 1.0. This release contains breaking changes; see the [migration guide](https://one-learning-community.github.io/rozie.js/components/data-table-migrating-to-1.0).

#### Breaking changes

##### Every public row index is now absolute

`editCell`, `editRow`, `row-activate.index`, `getSelectedRange()` and `range-change` now use the same row index as `focusCell` and `getActiveCell`: the row's position after sorting, filtering, grouping and expansion, before pagination. Before, these five used the row's position on the current page, so on page 2 and later the two sets of APIs disagreed.

**Why:** one index should mean one row. Code like `editCell(ac.rowIndex, c)` with `ac = getActiveCell()` edited the wrong row (or nothing) on page 2+, because `getActiveCell` returned an absolute index and `editCell` read it as a page position.

**Who is affected:** grid mode (`interactionMode="grid"`) tables with pagination, on page 2 or later; and `row-activate` listeners on paginated tables in **either** mode (table mode too). Page 1, and tables with row windowing (`virtual`), see no change: there the two indices are equal.

`editCell` and `editRow` now also switch to the page that holds the row before opening the editor, the same way `focusCell` already did.

Before (Vue template; page 2 of a 10-row-per-page grid):

```vue
<!-- row-activate fired index 0 for the first row of page 2 -->
<DataTable ref="dt" interactionMode="grid" @row-activate="(e) => open(e.index)" />
<!-- editCell(10, 1) clamped into the current page; it did not reach row 10 -->
```

After:

```vue
<!-- row-activate fires index 10 for the first row of page 2 -->
<DataTable ref="dt" interactionMode="grid" @row-activate="(e) => open(e.index)" />
<script setup>
// edits the active cell's row, on any page (rowIndex is null on a header cell)
const ac = dt.value?.getActiveCell()
if (ac?.rowIndex != null) dt.value?.editCell(ac.rowIndex, 1)
</script>
```

React: the same applies to `onRowActivate`, `onRangeChange`, and the `editCell` / `editRow` / `getSelectedRange` handle methods (`const ac = ref.current?.getActiveCell(); if (ac?.rowIndex != null) ref.current?.editCell(ac.rowIndex, 1)`).

If you need the old page-relative position, convert with `getRowIndexRelativeToPage(index)`.

##### `activecell-change` is renamed to `active-cell-change`

The grid-mode event that reports the active cell is now `active-cell-change`, and its payload type is `DataTableActiveCell` — the same type `getActiveCell()` returns. `DataTableActiveCellChangePayload` is removed. There is no alias: the old name never fires.

**Why:** every other multi-word event is hyphenated per word (`cell-edit-commit`, `row-activate`, `visible-range-change`). `activecell` was the one exception, and it produced the odd React prop `onActivecellChange`. One payload type for the event and `getActiveCell()` also means one shape to handle.

**Who is affected:** anyone listening for the event (grid mode, `interactionMode="grid"`), and TypeScript code that imports `DataTableActiveCellChangePayload`.

| Target | Before | After |
| --- | --- | --- |
| Vue | `@activecell-change` | `@active-cell-change` |
| React | `onActivecellChange` | `onActiveCellChange` |
| Solid | `onActivecellChange` | `onActiveCellChange` |
| Svelte | `onactivecellchange` | `onactivecellchange` (unchanged — Svelte lowercases the name) |
| Angular | `(activecell-change)` | `(active-cell-change)` |
| Lit | `addEventListener('activecell-change', …)` | `addEventListener('active-cell-change', …)` |
| Type | `DataTableActiveCellChangePayload` | `DataTableActiveCell` |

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

| Target | Before | After (search) | After (column filters) |
| --- | --- | --- | --- |
| Vue | `@filter-change` | `@search-change` | `@column-search-change` |
| React | `onFilterChange` | `onSearchChange` | `onColumnSearchChange` |
| Solid | `onFilterChange` | `onSearchChange` | `onColumnSearchChange` |
| Svelte | `onfilterchange` | `onsearchchange` | `oncolumnsearchchange` |
| Angular | `(filter-change)` | `(search-change)` | `(column-search-change)` |
| Lit | `filter-change` | `search-change` | `column-search-change` |

Before (Vue template):

```vue
<DataTable @filter-change="(p) => 'globalFilter' in p ? (q = p.globalFilter) : (filters = p.columnFilters)" />
```

After:

```vue
<DataTable @search-change="(value) => (q = value)" @column-search-change="(next) => (filters = next)" />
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
dt.value?.setRowsPerPage(25)
</script>
```

After:

```vue
<script setup>
dt.value?.setPageSize(25)
</script>
```

React: `ref.current?.setRowsPerPage(25)` becomes `ref.current?.setPageSize(25)`.

##### The `colId` parameter is renamed to `columnId`

Every public handle method that takes a column id now names the parameter `columnId`: `sortColumn(columnId, desc?)`, `getFacetedUniqueValues(columnId)`, `getFacetedMinMaxValues(columnId)`, `toggleColumnVisibility(columnId)` and `pinColumn(columnId, side)`. The docs for `columnVisibility` (`{ [columnId]: boolean }`) and `columnSizing` (`{ [columnId]: number }`) use the same word. Slot contexts and event payloads already said `columnId`.

**Why:** `colId` was the one spelling left over; everything else public (slot scope keys, `columnId` in `#cell` and `#filter`) already said `columnId`.

**Who is affected:** almost no one. It was only a parameter name, so call sites that pass the id positionally need no change. You are affected only if you wrote a typed wrapper or documentation that repeats the parameter name, for example a wrapper type `(colId: string) => void`.

Before (typed wrapper):

```ts
const sort = (colId: string) => dt.value?.sortColumn(colId)
```

After:

```ts
const sort = (columnId: string) => dt.value?.sortColumn(columnId)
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
const expanded = ref(null)
const grouping = ref(null)
const isGrouped = computed(() => grouping.value !== null && grouping.value.length > 0)
</script>
```

After:

```vue
<DataTable v-model:expanded="expanded" v-model:grouping="grouping" />
<script setup>
const expanded = ref({})
const grouping = ref([])
const isGrouped = computed(() => grouping.value.length > 0)
</script>
```

React: `const [grouping, setGrouping] = useState<string[]>([])` and `<DataTable grouping={grouping} onGroupingChange={setGrouping} />`; the callback now receives `string[]`, not `string[] | null`.

##### `data-testid` in the table's own DOM becomes `data-rdt-*`

Five elements the table renders carried a `data-testid`. They now carry a valueless `data-rdt-*` attribute instead, and the table's own DOM has no `data-testid` at all:

| Before | After |
| --- | --- |
| `data-testid="paste-announce"` | `data-rdt-paste-announce` |
| `data-testid="range-announce"` | `data-rdt-range-announce` |
| `data-testid="sortfilter-announce"` | `data-rdt-sortfilter-announce` |
| `data-testid="fill-handle"` (two places) | `data-rdt-fill-handle` |

**Why:** a `data-testid` baked into a library's production DOM collides with the consuming app's own test-id conventions (and its test-id attribute configuration), and it was never documented. A library-prefixed attribute cannot collide.

**Who is affected:** anyone whose tests selected one of those test ids, for example to read the live-region announcement text.

Before:

```ts
await page.getByTestId('range-announce').textContent()
screen.getByTestId('paste-announce')
```

After:

```ts
await page.locator('[data-rdt-range-announce]').textContent()
container.querySelector('[data-rdt-paste-announce]')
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
const columns = [{ field: 'status', editor: 'select' }];
<DataTable data={rows} columns={columns} pagination={page} onPaginationChange={(p: any) => setPage(p)} />
```

After:

```tsx
import type { PaginationState } from '@tanstack/table-core';
import type { DataTableColumnConfig } from '@rozie-ui/data-table-react';

const [page, setPage] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
const columns: DataTableColumnConfig[] = [{ field: 'status', editor: 'select' }];
<DataTable data={rows} columns={columns} pagination={page} onPaginationChange={setPage} />
```

#### Added

- `disableToolbar` hides the toolbar above the table (the search box and the Columns menu). The `globalFilter` model still filters.
- `disableColumnMenu` hides both column menus: the toolbar Columns menu and the ⋯ options menu in each header. The search box stays.
- `disablePager` hides the pager controls. Pagination still applies, so the body shows one page of `pageSize` rows; set a large `pageSize` to show every row.
- `pageSizeOptions` sets the rows-per-page choices (default `[10, 25, 50, 100]`). If the current page size is not in the list it is added, and the list is shown in ascending order.

  ```vue
  <DataTable :data="rows" :disableToolbar="true" :pageSizeOptions="[5, 20, 50]" />
  ```
- New column options, on `<Column>` and in `columns` entries, all default `false`: `disableResize` removes the column's resize handle; `disableHiding` leaves it out of the Columns menu and drops its "Hide column" action; `disablePinning` drops its Pin left / Pin right / Unpin actions. A column with both `disableHiding` and `disablePinning` shows no header menu. These remove built-in UI only: the `toggleColumnVisibility()` and `pinColumn()` handle verbs and the `columnVisibility` / `columnPinning` / `columnSizing` models still act on the column.

  ```vue
  <Column field="id" header="ID" :disableResize="true" :disableHiding="true" :disablePinning="true" />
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
    search: 'Buscar en la tabla',
    columns: 'Columnas',
    prev: 'Anterior',
    next: 'Siguiente',
    pageStatus: (page, pageCount) => `Página ${page} de ${pageCount}`,
    sorted: (label, desc) => `Ordenado por ${label}, ${desc ? 'descendente' : 'ascendente'}`,
  }
  </script>

  <template>
    <DataTable :data="rows" :labels="labels" />
  </template>
  ```

  On React it is the `labels` prop: `<DataTable data={rows} labels={labels} />`.

  The keys, with their English defaults:

  | Key | Type | English default |
  | --- | --- | --- |
  | `search` | string | `Search table` (search box name) |
  | `columns` | string | `Columns` (Columns menu button) |
  | `toggleColumns` | string | `Toggle columns` (Columns menu name) |
  | `columnOptions` | `(label) => string` | `Column options for {label}` (header ⋯ button) |
  | `pinStart` | string | `Pin left` |
  | `pinEnd` | string | `Pin right` |
  | `unpin` | string | `Unpin` |
  | `hideColumn` | string | `Hide column` |
  | `resizeColumn` | `(label) => string` | `Resize {label}` |
  | `filterColumn` | `(label) => string` | `Filter {label}` |
  | `selectRow` | string | `Select row` |
  | `selectAllRows` | string | `Select all rows` |
  | `expandRow` / `collapseRow` | string | `Expand row` / `Collapse row` |
  | `expandGroup` / `collapseGroup` | string | `Expand group` / `Collapse group` |
  | `pagination` | string | `Pagination` (pager name) |
  | `prev` / `next` | string | `Prev` / `Next` |
  | `rowsPerPage` | string | `Rows per page` |
  | `pageStatus` | `(page, pageCount) => string` | `Page {page} of {pageCount}` (`page` is 1-based) |
  | `sorted` | `(label, desc) => string` | `Sorted by {label}, ascending` / `descending` |
  | `sortCleared` | string | `Sorting cleared` |
  | `filterResults` | `(count) => string` | `{count} results` |
  | `cellsChanged` | `(applied, total, op) => string` | `{applied} of {total} cells pasted` (`cut`, `cleared`, `filled`, `updated`) |
  | `noCellsChanged` | `(total, op) => string` | `No cells pasted — {total} cells were invalid or read-only` (same verbs) |
  | `invalidValue` | string | `Invalid value` (when a validator throws or rejects without a message) |
  | `rangeSelected` | `(rows, cols) => string` | `1 cell selected` / `{rows} rows by {cols} columns selected, {rows*cols} cells` (singular `row` / `column` for 1) |
  | `empty` | string | `No rows` |
  | `groupBy` | `(label) => string` | `Group by {label}` (GroupBar column chip) |
  | `activeGrouping` | string | `Active grouping` (GroupBar) |
  | `groupDropHint` | string | `Drag columns here to group` (GroupBar) |
  | `groupToken` | `(label, position, count) => string` | `{label} grouping, position {position} of {count}. Alt+Arrow to reorder, Delete to remove.` (GroupBar) |
  | `removeGrouping` | `(label) => string` | `Remove {label} grouping` (GroupBar) |
  | `clearGrouping` | string | `Clear` (GroupBar) |
  | `filterAll` | string | `All` (FilterSelect empty option) |
  | `rangeMin` / `rangeMax` | `(label) => string` | `{label} min` / `{label} max` (FilterNumberRange) |
  | `loading` | string | `Loading…` |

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
  const rowClass = (row) => ({ 'is-late': row.dueDate < today, 'is-paid': row.paid })
  </script>

  <template>
    <DataTable :data="invoices" :rowClass="rowClass" />
  </template>
  ```

- New column options, on `<Column>` and in `columns` entries:
  - `align` — `'start'` | `'center'` | `'end'`: the text alignment of the column's header and body cells. Logical values, so they follow `dir="rtl"`. Leave it out to keep the stylesheet's alignment.
  - `minWidth` / `maxWidth` — px numbers bounding the column's width. A drag-resize stops at them, and the `columnSizing` model and `resize-change` report the clamped width. A `width` or a `columnSizing` value you pass that falls outside the bounds renders clamped (your value is not rewritten). Like `width`, they are px only.

  ```vue
  <Column field="amount" header="Amount" align="end" :width="120" :minWidth="80" :maxWidth="200" />
  ```
- A `cancelEditing()` handle method closes the open cell or row editor without committing — the same path as Escape: the draft is discarded, the data is not written, no `cell-edit-commit` / `row-edit-commit` fires, and focus returns to the cell. It also drops an `editCell()` / `editRow()` request that is still waiting for its page to load, so the editor does not open afterwards. With nothing open it does nothing. It is the twin of `commitEditing()`.

  ```js
  tableRef.value.cancelEditing()
  ```

- Every leaf's package root now exports the table's public types, so you can name every type that appears in a prop, event, slot or handle signature without reaching into internal files:
  - **Slot contexts** (all six targets): `DataTableToolbarSlotContext`, `DataTableGroupBarSlotContext`, `DataTableSelectAllSlotContext`, `DataTablePlaceholderSlotContext`, `DataTableSelectCellSlotContext`, `DataTableDetailSlotContext`, `DataTablePagerSlotContext`, `DataTableColHeaderSlotContext`, `DataTableFilterSlotContext`, `DataTableCellSlotContext`, `DataTableEditorSlotContext`. Each is the exact shape the slot (React render prop, Solid `…Slot` prop, Svelte snippet, Vue scoped slot) is called with.
  - **Payloads and values** (all six targets): `DataTableActiveCell`, `DataTableCellPosition`, `DataTableRange`, `DataTableGroupableColumn`, `DataTableCellChange`, `DataTableCellEditCommitPayload`, `DataTableRowEditCommitPayload`, `DataTableSearchChangePayload`, `DataTableColumnSearchChangePayload`, `DataTableHistoryChangePayload`, `DataTableViewState`, `DataTableRangeChangePayload`, `DataTableRowActivatePayload`, `DataTableVisibleRangeChangePayload`, `DataTableCellsChangedOp`, `DataTableLabels`, `DataTableLabelsInput`, `DataTableRowClass`.
  - **Drop-in label types** (all six targets, newly reachable from the root): `GroupBarLabels`, `FilterSelectLabels`, `FilterNumberRangeLabels`.
  - **Props types** (React, Vue, Svelte, Solid): `DataTableProps`, `ColumnProps`, `EditorTextProps`, `EditorNumberProps`, `EditorSelectProps`, `EditorCheckboxProps`, `EditorDateProps`, `FilterTextProps`, `FilterNumberRangeProps`, `FilterSelectProps`, `GroupBarProps`, `DetailPanelProps`. Each is derived from the component itself, so it always matches what the component accepts. Angular (class inputs) and Lit (element properties) have no props type to export.
  - Unchanged: `DataTableHandle` (React, Vue, Solid) and `RozieDataTableEventMap` (Lit).

  ```tsx
  import { DataTable, type DataTableProps, type DataTableCellSlotContext } from '@rozie-ui/data-table-react';

  const renderCell = (ctx: DataTableCellSlotContext) => <b>{String(ctx.value)}</b>;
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
