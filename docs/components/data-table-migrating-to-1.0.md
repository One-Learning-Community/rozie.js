---
title: Migrating to 0.10
---

# Migrating to 0.10

`@rozie-ui/data-table` 0.10 freezes the public API ahead of 1.0. Some props, events, and slots were renamed or reshaped on the way there. This page lists every change and what to do about it.

Each entry shows the Vue-template form and the React form, plus the per-target event names where they differ.

## Find-and-replace checklist

| Find | Replace with | Notes |
| --- | --- | --- |
| `activecell-change` | `active-cell-change` | Vue `@…`, Angular `(…)`, Lit `addEventListener('…')`. Grid mode only. |
| `onActivecellChange` | `onActiveCellChange` | React and Solid. Svelte's `onactivecellchange` is unchanged. |
| `DataTableActiveCellChangePayload` | `DataTableActiveCell` | Same fields; `isHeader` is now always present. |
| `filter-change` | `search-change` and `column-search-change` | Split by payload: `search-change` is the search box (payload is the string), `column-search-change` is the column filters (payload is the array). See "`filter-change` is split" below. |
| `onFilterChange` | `onSearchChange` and `onColumnSearchChange` | React and Solid. Svelte `onfilterchange` becomes `onsearchchange` and `oncolumnsearchchange`. |
| `DataTableFilterChangePayload` | `DataTableSearchChangePayload` and `DataTableColumnSearchChangePayload` | |
| `setRowsPerPage(` | `setPageSize(` | Handle method, every target. |
| `colId` (typed wrappers and docs only) | `columnId` | Parameter name only; call sites need no change. |
| `maxHeight="400px"` | `style="--rozie-data-table-max-height: 400px"` on a wrapper element | Not on `<DataTable>` itself; see "The `maxHeight` prop is removed" below. |
| `<Column :expandable="true">` / `expandable: true` in a `columns` entry | (delete it) | Per-column only; the table-level `expandable` prop stays. |
| `:groupable="false"` on a `<Column>` | `:disableGrouping="true"` | Per-column only; the table-level `groupable` prop stays. In a `columns` entry: `groupable: false` becomes `disableGrouping: true`. |
| `ref(null)` / `useState(null)` for a bound `expanded` or `grouping`, and `=== null` checks on them | `ref({})` / `ref([])`, and compare to the empty value | `expanded` defaults to `{}` and `grouping` to `[]`; the callback types lose `\| null`. See "`expanded` and `grouping` default to empty values" below. |
| `getByTestId('paste-announce')` / `[data-testid="paste-announce"]` | `[data-rdt-paste-announce]` | Same for `range-announce`, `sortfilter-announce` and `fill-handle` (`[data-rdt-range-announce]`, `[data-rdt-sortfilter-announce]`, `[data-rdt-fill-handle]`). See "Test ids become `data-rdt-*`" below. |
| `.rdt-*` selectors outside `.rdt-th`, `.rdt-tr`, `.rdt-td`, `.rdt-toolbar`, `.rdt-pagination`, `.rdt-empty`, `.rdt-empty-cell` | a supported hook or a `--rozie-data-table-*` token | Only nine class hooks are supported now; see "Class hooks" below. |
| `left:` / `right:` in a `columnPinning` value; `pinned: 'left'` / `'right'` in a `columns[]` entry; `pinned="left"` | `start:` / `end:`; `pinned: 'start'` / `'end'`; `pinned="start"` | Logical edges; the old names still work at runtime with a development warning until 2.0 (a `{ left, right }` `columnPinning` object is a TypeScript error). See "Column pinning uses `start`/`end`" below. |
| `'left'` / `'right'` in `pinColumn(id, side)` | `'start'` / `'end'` | Same warning until 2.0. |
| `VisibilityState` | `ColumnVisibilityState` | table-core 9 renamed the type. See "`VisibilityState` is now `ColumnVisibilityState`" below. |
| `{ rowId: false }` in a `rowSelection` value | (omit the key) | `RowSelectionState` holds only `true`. |

## Behavior changes

### table-core 9 is required

**What changed.** The six packages now peer-depend on `@tanstack/table-core` `^9.3`. table-core 8 is no longer supported. `@tanstack/store` is a dependency of table-core 9 itself, so you do not install it.

**Why.** The engine moved to table-core 9, which the type and pinning changes below follow from.

**Who is affected.** Everyone. If you are on table-core 8 and cannot move, stay on `@rozie-ui/data-table@0.9`.

```bash
# before
npm i @rozie-ui/data-table-react @tanstack/table-core@^8 @tanstack/virtual-core @rozie-ui/popover-react
# after
npm i @rozie-ui/data-table-react @tanstack/table-core@^9.3 @tanstack/virtual-core @rozie-ui/popover-react
```

All six packages import two specifiers: `@tanstack/table-core` and its subpath `@tanstack/table-core/store-reactivity-bindings`. If your bundler config allowlists or externalizes dependencies (an SSR `noExternal` list, a `ssr.external` rule, a Vite `optimizeDeps.include`), add both.

table-core 9 is ESM-only (`"type": "module"`, no `require` condition), and the React, Solid and Lit packages' `dist/index.cjs` `require()` it. That works on Node 22.12 or later and through bundlers. A CommonJS-transforming test runner such as Jest must let `@tanstack/table-core` through its transform, for example `transformIgnorePatterns: ['/node_modules/(?!@tanstack/table-core)']`.

Three behaviours differ on table-core 9:

- **Multi-level grouping and `aggregationFn`.** A custom `aggregationFn(columnId, leafRows, childRows)` now receives the group's direct children as `childRows`. Under multi-level grouping those are the sub-group rows; before, they were always the group's records. Use `leafRows` for the records. Single-level grouping is unchanged.
- **`data-agg-cell`.** On a group row, the attribute is now present only on cells of columns that declare an `aggregationFn`. It is gone from the select, expander and non-aggregating cells. Update any CSS or test that queries `[data-agg-cell]` for all of a group row's cells. Those cells still render through the same `#cell` slot with the group descriptor.
- **Built-in rule names.** Filters gain `equalsStringSensitive`, `startsWith`, `endsWith`, `arrHas`, `empty`, `notEmpty`, `inDateRange`, `between` and `betweenInclusive`; aggregations gain `first` and `last`.

Unpinned cells render exactly as in 0.9.x.

### Column pinning uses `start`/`end`

**What changed.** Pinning is named for the logical edge, not the physical side. `columnPinning` is `{ start: string[], end: string[] }` (it was `{ left, right }`); `pin-change` carries that shape; `pinColumn(columnId, side)` takes `'start' | 'end' | false`; and `<Column pinned>` and `columns[].pinned` take `'start' | 'end'`. Under `dir="rtl"` a `start`-pinned column now sticks to the **right** edge, with the matching inline offset.

**Why.** table-core 9 pins to `start` and `end`, and a physical `left` was wrong in right-to-left layouts.

**Who is affected.** Anyone who writes or reads a `columnPinning` value, calls `pinColumn`, or declares `pinned`. The old values `'left'` and `'right'` (and `{ left, right }`) are still accepted as input at runtime and map to `start` and `end`. In TypeScript, `pinned="left"` and `pinColumn(id, 'left')` still compile, but a `{ left, right }` object passed to `columnPinning` is a compile error, because that prop is typed with table-core 9's `ColumnPinningState`. Any legacy input logs one development-build `console.warn` per table; production is silent. This support is removed in 2.0. What you read back, such as the `pin-change` payload, is always `{ start, end }`.

The header menu's default labels stay "Pin left" and "Pin right". In an RTL app, localize them through `labels` (`pinStart`, `pinEnd`).

```vue
<!-- before -->
<Column field="name" header="Name" pinned="left" />
<DataTable v-model:columnPinning="pinning" />  <!-- pinning = { left: ['name'], right: [] } -->
<!-- after -->
<Column field="name" header="Name" pinned="start" />
<DataTable v-model:columnPinning="pinning" />  <!-- pinning = { start: ['name'], end: [] } -->
```

React:

```tsx
// before
<DataTable columnPinning={{ left: ['name'], right: [] }} onPinChange={(s) => s.left} />
ref.current?.pinColumn('amount', 'right')
// after
<DataTable columnPinning={{ start: ['name'], end: [] }} onPinChange={(s) => s.start} />
ref.current?.pinColumn('amount', 'end')
```

### `VisibilityState` is now `ColumnVisibilityState`

**What changed.** table-core 9 renamed the type, and the `columnVisibility` model and the `visibility-change` payload use the new name.

**Who is affected.** TypeScript code that imports or names `VisibilityState` from the data-table or table-core types. The runtime shape (`Record<string, boolean>`) is unchanged.

```ts
// before
import type { VisibilityState } from '@tanstack/table-core'
const vis: VisibilityState = { amount: false }
// after
import type { ColumnVisibilityState } from '@tanstack/table-core'
const vis: ColumnVisibilityState = { amount: false }
```

```vue
<script setup lang="ts">
// before
const vis = ref<VisibilityState>({})
// after
const vis = ref<ColumnVisibilityState>({})
</script>
```

### `RowSelectionState` holds only `true`

**What changed.** `RowSelectionState` is `Record<string, true>`. A deselected row is absent from the object; the table never writes `false`. A `false` value is a type error.

**Who is affected.** Code that writes `{ [id]: false }` into a bound `rowSelection`, or that reads `rowSelection[id] === false`. Use key absence for "not selected".

```ts
// before
const sel: RowSelectionState = { a: true, b: false }
// after
const sel: RowSelectionState = { a: true }
```

### Slot `column` is table-core 9's `Column`

**What changed.** The `column` slot parameter (in `#cell`, `#colHeader` and `#editor`, and in their per-column families) is typed `TableColumn<any, any, unknown>`, the table-core 9 `Column`. Its methods live on the prototype, so destructuring one loses `this`.

**Who is affected.** Slot code that destructures column methods, and any code typed against the old two-parameter `TableColumn<any, unknown>`.

```vue
<template #colHeader="{ column }">
  <!-- before: worked, the v8 methods were closures -->
  <!-- const { getIsPinned } = column; getIsPinned() -->
  <!-- after: call it on the column -->
  {{ column.getIsPinned() }}
</template>
```

React: `const { getIsPinned } = column` stops working; write `column.getIsPinned()`.

### `getColumnDefs()` returns v9 `ColumnDef`s

**What changed.** The handle's `getColumnDefs()` returns `ColumnDef<any, any, any>[]` in table-core 9's shape. A custom sort rule is under `sortFn` (the `<Column sortingFn>` prop keeps its name; it maps to `sortFn` internally), and an aggregation is an object, `{ aggregate }`, not a bare function.

**Who is affected.** Code that reads the defs back, for example to export or to build a second table.

```ts
// before
defs.find((d) => d.id === 'amount').sortingFn
defs.find((d) => d.id === 'amount').aggregationFn // (columnId, leafRows, childRows) => any
// after
defs.find((d) => d.id === 'amount').sortFn
defs.find((d) => d.id === 'amount').aggregationFn // { aggregate: ({ columnId, rows, subRows }) => any }
```

### Props are typed

**What changed.** The enum-like props, the `columns` entries and the change handlers now carry real TypeScript types, and the package root exports them:

- Unions: `DataTableSelectionMode` (`'none' | 'single' | 'multiple'`), `DataTableInteractionMode` (`'table' | 'grid'`), `DataTableVirtual` (`boolean | 'rows' | 'columns' | 'both'`), `DataTableColumnPin` and `DataTableColumnPinInput` (the input also accepts the deprecated `'left'` and `'right'`), `DataTableEditorType` (`'text' | 'number' | 'select' | 'checkbox' | 'date' | 'custom'`) and `DataTableColumnAlign`.
- Config types: `DataTableColumnConfig` (one `columns` entry, a leaf or a group), `DataTableLeafColumnConfig`, `DataTableGroupColumnConfig`, `DataTableColumnOptions`, `DataTableEditorOption`, `DataTableFilterFn`, `DataTableSortingFn`, `DataTableAggregationFn`, `DataTableValidate`, `DataTableGetRowId` and `DataTableGetSubRows`.

**Who is affected.** TypeScript consumers. Plain JavaScript is unaffected, and the runtime did not change.

- `columns={…}` entries are checked. A typo such as `feild`, or a value outside a union, is now a compile error. It used to be a development-build `console.warn`.
- A `columns` array kept in a `const` needs a type. Without one, TypeScript widens its literal values (`editor: 'select'`, `align`, `pinned`, and the `filterFn` / `sortingFn` / `aggregationFn` names) to `string`, and passing it to `columns` fails with `TS2322: Type 'string' is not assignable to type 'DataTableEditorType | undefined'`. Annotate the array as `DataTableColumnConfig[]`, or check it with `satisfies DataTableColumnConfig[]`. An array written inline in `columns` is unaffected.

  ```ts
  // Vue (<script setup lang="ts">)
  import type { DataTableColumnConfig } from '@rozie-ui/data-table-vue'
  const columns: DataTableColumnConfig[] = [{ field: 'status', editor: 'select', align: 'end' }]
  ```

  ```tsx
  // React
  import type { DataTableColumnConfig } from '@rozie-ui/data-table-react'
  const columns = [{ field: 'status', editor: 'select', align: 'end' }] satisfies DataTableColumnConfig[]
  <DataTable data={rows} columns={columns} />
  ```
- Group entries in `columns` take only `id`, `header` and `columns`, and need `id` or `header`. A leaf-only option on a group, such as `sortable`, is a type error. The runtime always ignored those options on a group, and it dropped a group that had neither `id` nor `header`; the types now say so.
- `editor` is a closed union. `'color'` and other unlisted values are errors. `selectionMode` takes `'multiple'`, not `'multi'`.
- `RowSelectionState` holds only `true` (see above).
- Each state slice's change handler takes the slice type, so a `useState<PaginationState>` setter plugs into `onPaginationChange` directly. The same holds for the other slices (`SortingState`, `ColumnFiltersState`, `ColumnVisibilityState` and the rest).
- Row positions (`data`, the slot `row` and `value`, `getSelectedRows`, event payload `row`) stay `any`, so a row generic can be added later without a breaking change.

**Angular.** Under `strictTemplates`, a bare attribute is checked as the empty string, and `''` is not a `DataTableVirtual`. Write `[virtual]="true"`; `<rozie-data-table virtual>` fails with `TS2322: Type '""' is not assignable to type 'DataTableVirtual'`.

```html
<!-- before: rejected under strictTemplates -->
<rozie-data-table virtual></rozie-data-table>
<!-- after -->
<rozie-data-table [virtual]="true"></rozie-data-table>
```

### Every public row index is absolute

**What changed.** `editCell`, `editRow`, the `row-activate` event's `index`, `getSelectedRange()` and the `range-change` event now all use the **absolute row index**: the row's position after sorting, filtering, grouping and expansion, before pagination. This is the index `focusCell` and `getActiveCell` already used. Before 0.10 these five used the row's position on the current page. See [Row indices](/components/data-table-api#row-indices).

**Why.** The two sets of APIs disagreed on page 2 and later, so passing an index from one to the other hit the wrong row.

**Who is affected.**

- Grid mode (`interactionMode="grid"`) with pagination, when the user is on page 2 or later: `editCell`, `editRow`, `getSelectedRange()`, `range-change` and `row-activate`.
- Table mode (no `interactionMode`) with pagination, on page 2 or later: `row-activate`.
- Not affected: page 1, unpaginated tables, and tables with row windowing (`virtual`). There the two indices were already equal.

**Also new.** `editCell` and `editRow` switch to the page that holds the row before opening the editor, as `focusCell` already did. Before, an index past the current page was clamped to the page's last row.

**Before** (page 2 of a grid with 10 rows per page — this edited the wrong row, or none):

```vue
<script setup>
const ac = dt.value?.getActiveCell()   // { rowIndex: 12, ... } — absolute
if (ac?.rowIndex != null) dt.value?.editCell(ac.rowIndex, 1)   // read 12 as a page position → clamped to row 9 of the page
</script>
```

**After** (the same code now edits the active row):

```vue
<script setup>
const ac = dt.value?.getActiveCell()   // { rowIndex: 12, ... }; rowIndex is null on a header cell
if (ac?.rowIndex != null) dt.value?.editCell(ac.rowIndex, 1)   // opens the editor on row 12 (page 2, third row)
</script>
```

React:

```tsx
const ac = ref.current?.getActiveCell()
if (ac?.rowIndex != null) ref.current?.editCell(ac.rowIndex, 1)
// onRowActivate={(e) => e.index}  → 12 for the third row of page 2 (was 2)
```

The event and verb names are unchanged on every target (`row-activate` / `onRowActivate` / `onrowactivate`, `range-change` / `onRangeChange` / `onrangechange`); only the index values change.

**Converting code that relied on page-relative indices.** If you were indexing your own copy of the current page with these values, convert the absolute index first:

```ts
const pageRow = ref.current?.getRowIndexRelativeToPage(e.index)
```

Or compute it yourself: `index - pageIndex * pageSize`.

### `active-cell-change` (renamed from `activecell-change`) sends `isHeader` and fires on click and Tab-in

**What changed.** Besides the rename (see the checklist above), the event now:

- always includes `isHeader` — `focusCell()` used to leave it out, so its payload was `{ rowIndex, colIndex }` while keyboard moves sent `{ rowIndex, colIndex, isHeader }`;
- fires when the user clicks a cell, and when the user tabs into the grid. Before, only keyboard navigation, `focusCell`, and the active cell following its record fired it.

It still fires only when the cell changed. A click on the cell that is already active fires nothing, one click on a new cell fires once, and tabbing back onto the cell the event last reported fires nothing.

**Why.** A consumer that mirrors the active cell (a status bar, a details pane) missed every mouse move, and had to handle two payload shapes.

**Who is affected.** Grid mode (`interactionMode="grid"`) listeners. If your handler assumed the event meant "the keyboard moved", it now also runs for clicks and Tab-in. If you checked `'isHeader' in payload` to tell a `focusCell` move apart, read `payload.isHeader` instead.

**Before:**

```vue
<DataTable interactionMode="grid" @activecell-change="(c) => status = c.isHeader ? 'header' : `row ${c.rowIndex}`" />
<!-- a mouse click on row 4 did not fire; focusCell(2, 0) sent { rowIndex: 2, colIndex: 0 } -->
```

**After:**

```vue
<DataTable interactionMode="grid" @active-cell-change="(c) => status = c.isHeader ? 'header' : `row ${c.rowIndex}`" />
<!-- a click on row 4 fires { rowIndex: 4, colIndex, isHeader: false };
     focusCell(2, 0) sends { rowIndex: 2, colIndex: 0, isHeader: false } -->
```

React:

```tsx
<DataTable interactionMode="grid" onActiveCellChange={(c: DataTableActiveCell) => setStatus(c.isHeader ? 'header' : `row ${c.rowIndex}`)} />
```

Per target: Vue `@active-cell-change`, React/Solid `onActiveCellChange`, Svelte `onactivecellchange`, Angular `(active-cell-change)`, Lit `active-cell-change`.

### `filter-change` is split into `search-change` and `column-search-change`

**What changed.** `filter-change` carried `{ globalFilter }` for the search box or `{ columnFilters }` for a column filter. It is replaced by two events whose payload is the value itself, not an object: `search-change` carries the search string (`DataTableSearchChangePayload` is `string`), and `column-search-change` carries the `[{ id, value }]` filter array (`DataTableColumnSearchChangePayload` is `ColumnFiltersState`). There is no alias.

**Why.** Every handler had to branch on `'globalFilter' in payload`. Two events give each handler one exact payload type. The global event is called `search-change`, not `global-filter-change`, because `global-filter-change` would collide with the `globalFilter` two-way binding channel on React, Solid, Lit and Angular. `search-change` and `column-search-change` are the notification events; `update:globalFilter` / `onGlobalFilterChange` are binding plumbing. The column event follows the same rule: `columnFilters` pairs with `column-search-change`, as `globalFilter` pairs with `search-change`. The search box narrows all columns; a column filter narrows one.

**Who is affected.** Anyone listening for `filter-change`. Each write fires its event once. Writing both `globalFilter` and `columnFilters` fires one of each.

**Before:**

```vue
<DataTable @filter-change="(p) => 'globalFilter' in p ? (q = p.globalFilter) : (filters = p.columnFilters)" />
```

**After:**

```vue
<DataTable @search-change="(value) => (q = value)" @column-search-change="(next) => (filters = next)" />
```

React:

```tsx
<DataTable onSearchChange={(value) => setQ(value)} onColumnSearchChange={(next) => setFilters(next)} />
```

Per target: Vue `@search-change` / `@column-search-change`, React/Solid `onSearchChange` / `onColumnSearchChange`, Svelte `onsearchchange` / `oncolumnsearchchange`, Angular `(search-change)` / `(column-search-change)`, Lit `search-change` / `column-search-change`.

### `setRowsPerPage` is renamed to `setPageSize`

**What changed.** The handle method `setRowsPerPage(size)` is now `setPageSize(size)`. It still fires `page-change` with the fresh `{ pageIndex, pageSize }`.

**Why.** The pagination state and the `#pager` slot context both say `pageSize`. The verb was the one place that said "rows per page".

**Who is affected.** Anyone calling `setRowsPerPage` on a ref. There is no alias.

**Before:**

```vue
<script setup>
dt.value?.setRowsPerPage(25)
</script>
```

**After:**

```vue
<script setup>
dt.value?.setPageSize(25)
</script>
```

React: `ref.current?.setPageSize(25)`.

### The `colId` parameter is renamed to `columnId`

**What changed.** `sortColumn`, `getFacetedUniqueValues`, `getFacetedMinMaxValues`, `toggleColumnVisibility` and `pinColumn` now name their first parameter `columnId`, and the docs write the `columnVisibility` and `columnSizing` shapes as `{ [columnId]: … }`. Slot contexts and event payloads already used `columnId`.

**Why.** `colId` was the last leftover spelling of the same idea.

**Who is affected.** Almost no one. It was a parameter name, so `dt.sortColumn('name')` needs no change. Update only typed wrappers and docs that repeat the name:

```ts
// before
const sort = (colId: string) => dt.value?.sortColumn(colId)
// after
const sort = (columnId: string) => dt.value?.sortColumn(columnId)
```

### The `maxHeight` prop is removed

**What changed.** `maxHeight` is no longer a prop on any target. A windowed (`virtual`) table is bounded by the `--rozie-data-table-max-height` CSS custom property, and that was already how the prop worked underneath (the prop just copied its value into the property).

**Why.** Two ways to set one height, with a rule for which wins, is one way too many.

**Who is affected.** Anyone passing `maxHeight` (React/Vue/Svelte/Solid/Angular `maxHeight`, Vue `max-height`, Lit `maxheight`). A `virtual` table with no bounded height logs a dev warning that names the token.

DataTable does not forward a `style` attribute to its own wrapper, so set the token on an element around it, on any ancestor, or in your stylesheet. The value inherits into the table on every target, including inside the Lit shadow root.

**Before:**

```vue
<DataTable :data="rows" virtual maxHeight="400px" />
```

**After:**

```vue
<div style="--rozie-data-table-max-height: 400px">
  <DataTable :data="rows" virtual />
</div>
```

React:

```tsx
<div style={{ '--rozie-data-table-max-height': '400px' } as React.CSSProperties}>
  <DataTable data={rows} virtual />
</div>
```

Angular: `<div style="--rozie-data-table-max-height: 400px"><rozie-data-table [data]="rows" [virtual]="true" /></div>`. Lit: put the same `style` on a wrapper, or on `<rozie-data-table>` itself.

### Column `expandable` is removed

**What changed.** The per-column `expandable` option (on `<Column>` and in a `columns` entry) is gone.

**Why.** It did nothing. The expander chevron is its own leading column, switched on by the table-level `expandable` prop.

**Who is affected.** Anyone who set it on a column. Delete it; nothing changes. In development builds an `expandable` key in a `columns` entry logs an unknown-key warning.

```vue
<!-- before -->
<Column field="name" header="Name" :expandable="true" />
<!-- after -->
<Column field="name" header="Name" />
```

### Column `groupable` is renamed to `disableGrouping`

**What changed.** The per-column `groupable` option (default `true`) is now `disableGrouping` (default `false`). It still only controls whether the column is offered to the `#groupBar` slot. The table-level `groupable` prop (turns the `#groupBar` host on) is unchanged.

**Why.** Boolean options default to `false`, and opt-outs are named `disableX`.

**Who is affected.** Anyone who wrote `groupable: false` / `:groupable="false"` on a column. `groupable` / `:groupable="true"` on a column can be dropped, since that was the default.

```vue
<!-- before -->
<Column field="amount" header="Amount" :groupable="false" />
<!-- after -->
<Column field="amount" header="Amount" :disableGrouping="true" />
```

React: `groupable={false}` becomes `disableGrouping`. In a `columns` array: `{ field: 'amount', groupable: false }` becomes `{ field: 'amount', disableGrouping: true }`. Lit's attribute is `disablegrouping`.

### `expanded` and `grouping` default to empty values

**What changed.** `expanded` now defaults to `{}` and `grouping` to `[]`, instead of `null`. The types (React, Solid, Svelte, Angular) and the `onExpandedChange` / `onGroupingChange` callback parameters no longer include `null`. An explicit `null` is still accepted and treated as the default.

**Why.** Every other state slice defaults to an empty value of its own type. `null` made these two the exception and forced a null check on every read.

**Who is affected.** Anyone who initialised a bound `expanded` / `grouping` with `null`, compared either to `null`, or handled a `null` argument in `onExpandedChange` / `onGroupingChange` / the `expand-change` and `group-change` events.

```ts
// before
const expanded = ref(null)
const grouping = ref(null)
// after
const expanded = ref({})
const grouping = ref([])
```

Grouping still auto-expands its subtrees until the first toggle. An empty, untouched `expanded` counts as untouched, so a bound `expanded` of `{}` with grouping active auto-expands the groups until the user toggles one (before, a bound `{}` meant all collapsed). To start with every group collapsed, bind `expanded` to a non-empty object that matches no row, for example `{ none: true }`: only an empty `expanded` triggers the auto-expand, so the table renders all groups collapsed and the first toggle then writes real row ids as usual.

### Test ids become `data-rdt-*`

**What changed.** The five `data-testid` attributes in the table's own DOM are now valueless `data-rdt-*` attributes: `paste-announce` becomes `data-rdt-paste-announce`, `range-announce` becomes `data-rdt-range-announce`, `sortfilter-announce` becomes `data-rdt-sortfilter-announce`, and `fill-handle` (rendered in two places) becomes `data-rdt-fill-handle`. The table renders no `data-testid` any more.

**Why.** A test id in a library's production DOM can collide with the app's own test-id conventions, and these were never documented.

**Who is affected.** Tests (Playwright, Testing Library, Cypress) that selected those test ids, usually to read the announcement text.

```ts
// before
await page.getByTestId('range-announce').textContent()
// after
await page.locator('[data-rdt-range-announce]').textContent()
```

### Class hooks

**What changed.** The docs no longer promise that every `.rdt-*` class is stable. Nine hooks are supported: `.rozie-data-table-wrap` (component root), `.rozie-data-table` (the `<table>`), `.rdt-th` (header cell), `.rdt-tr` (row), `.rdt-td` (body cell), `.rdt-toolbar`, `.rdt-pagination`, and the new empty-state row's `.rdt-empty` and `.rdt-empty-cell` (the empty row carries neither `.rdt-tr` nor `.rdt-td`). Every other `.rdt-*` class is internal. Nothing was renamed in this release.

**Why.** Freezing every internal class would block internal changes after 1.0. Seven hooks cover the structure the tokens cannot reach, and the `--rozie-data-table-*` tokens remain the primary theming surface.

**Who is affected.** Stylesheets and tests selecting other `.rdt-*` classes. They still work today, but may break in any release.

### Unknown column options warn in development

**What changed.** A key in a `columns` entry that the table does not recognise now logs one `console.warn` naming the column and the key, in development builds. Production builds are silent. The key is still ignored.

**Why.** A typo such as `feild` was silently dropped, which looked like a broken column.

**Who is affected.** Anyone with a stray or retired key in a `columns` entry (including `expandable` and `groupable`). Remove or fix the key.

Also: `width` is numeric px (`120` or `'120px'`); the docs no longer call it a CSS length (other lengths were never applied, and now log a `console.warn` in development builds). And `editor` gains a `'date'` kind, a native date input that commits `YYYY-MM-DD`. A drag-resize below a column's minimum (`minWidth`, or table-core's default of 20px) now reports the width the column renders at in `columnSizing` and `resize-change`, so a drag below 20px reports `20`; a value you pass is not rewritten.
