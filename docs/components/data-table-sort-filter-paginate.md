# Sort, filter & paginate

The three everyday table operations are each an independent two-way slice with an uncontrolled fallback — bind one only when you want to own it. None require any `onChange → setState` wiring; the table writes a fresh slice back on every transition and fires the matching change event regardless of binding.

## Sorting (multi-sort)

Mark a column `sortable` and clicking its header cycles the sort; **shift-click** a second sortable header to add a secondary sort. The state is `SortingState` — `[{ id, desc }]` — surfaced through `r-model:sorting` and the `sort-change` event, with an uncontrolled fallback when unbound.

```rozie
<DataTable :data="$data.rows" r-model:sorting="$data.sorting">
  <Column field="name" header="Name" sortable />
  <Column field="created" header="Created" sortable />
</DataTable>
```

Drive it imperatively with the `sortColumn(columnId, desc?)` and `clearSorting()` handle verbs (see the [API reference](/components/data-table-api#imperative-handle)).

## Filtering — global + per-column

Two filter surfaces. Each has its own notification event: `search-change` for the global search string and `column-search-change` for the per-column filters. (`update:globalFilter` / `onGlobalFilterChange` and their `columnFilters` equivalents are the two-way binding channel, not these events.)

- **Global filter** — `r-model:globalFilter` is a single search string that narrows all columns.
- **Per-column filter** — `r-model:columnFilters` is `[{ id, value }]`, gated by each column's `filterable` flag (only `filterable` columns show an input and accept a filter).

```rozie
<DataTable :data="$data.rows"
  r-model:globalFilter="$data.search"
  r-model:columnFilters="$data.columnFilters">
  <Column field="name" header="Name" filterable />
  <Column field="status" header="Status" filterable />
</DataTable>
```

For checkbox lists / range sliders built on a column's cross-filtered distinct values, see [Faceted filtering](/components/data-table-faceted-filtering).

## Custom filter and sort rules {#custom-filter-and-sort-rules}

By default each column filters and sorts with table-core's `'auto'` rule, which picks a rule from the column's value type. On a numeric column the default filter treats a `[min, max]` array as a number range, a number as an exact match (so choosing `1` in a `FilterSelect` shows only the rows whose value is 1), and any other value as text to find in the value as text (`String(value)`, not your `#cell` output), so typing `12` in the filter box matches 12, 112 and 120. An explicit `filterFn: 'inNumberRange'` given a value that is not an array behaves the same way. The type of the filter value decides: a value restored as a numeric string (`"1"` read back from a URL, say) is a contains match, while the number `1` is exact. Set `filterFn` and/or `sortingFn` on a `<Column>` (or on a `:columns` config entry) to choose the rule yourself. Each takes either a built-in name or a function.

**Built-in names.** Filters: `includesString`, `includesStringSensitive`, `equalsString`, `equalsStringSensitive`, `startsWith`, `endsWith`, `arrIncludes`, `arrIncludesAll`, `arrIncludesSome`, `arrHas`, `equals`, `weakEquals`, `empty`, `notEmpty`, `inNumberRange`, `inDateRange`, `between`, `betweenInclusive`. Sorting: `alphanumeric`, `alphanumericCaseSensitive`, `text`, `textCaseSensitive`, `datetime`, `basic`. An unknown name falls back to `'auto'` and logs one console warning for that column and name.

**Functions.** The table calls your function with cell values and the original row objects, never table-core's internal `Row`:

- `filterFn(value, filterValue, row) => boolean`: `value` is the cell value, `filterValue` is the column's current filter value, and `row` is the original data object. Return `true` to keep the row.
- `sortingFn(a, b, rowA, rowB) => number`: `a` and `b` are the two cell values and `rowA` / `rowB` the original data objects. Sort ascending (negative when `a` comes first); table-core handles descending order, `sortUndefined` and tie-breaking around it, as it does for the built-ins.

A filter function that throws counts as a match, so a bug in it shows rows rather than hiding them. A sort function that throws counts as equal (`0`). If your filter function carries table-core's `resolveFilterValue` property, it is honoured.

`filterFn` changes *how* a column matches, not *whether* it can be filtered: a column still filters only when it is `filterable`.

```rozie
<script>
// The cell holds a list of grade ids, e.g. [40, 41]. '__empty' keeps rows with no grades;
// any other filter value is a list of ids to match.
const gradesRule = (value, filter) =>
  filter === '__empty' ? !value?.length : value?.some((id) => filter.includes(id))
</script>

<template>
<DataTable :data="$data.rows" r-model:columnFilters="$data.columnFilters">
  <Column field="grades" header="Grades" :filterable="true" :filterFn="gradesRule" />
  <Column field="owner" header="Owner" :filterable="true" filterFn="equalsString" />
  <Column field="access" header="Public" :filterable="true" filterFn="equals" />
</DataTable>
</template>
```

Define a rule function in `<script>` and bind it by name, as above. Don't write it inline in the attribute: Angular's template compiler rejects arrow functions in templates.

With that column set, `columnFilters` of `[{ id: 'grades', value: '__empty' }]` shows the rows with no grades, and `[{ id: 'grades', value: [40] }]` shows the rows that include grade 40. For the plain "includes any of" case, the built-in `filterFn="arrIncludesSome"` with a filter value of `[40]` does the same without a function. Because the `data` array never changes, changing filters and sorts this way keeps [undo history](/components/data-table-grid-mode#undo-redo) intact; filtering the array yourself before passing it in counts as a new dataset and clears it.

Things to know:

- **The table re-filters and re-sorts only when its inputs change**: when `data`, `columnFilters`, `globalFilter` or `sorting` change. A rule that reads outside state (an owner-name lookup, a "selected owner" variable) does not re-run when that state changes, and swapping in a new rule function whose source text is the same does not re-run it either (a rule with different source re-runs the stages; it returns to page 1 and releases a held view only when the view uses it — the column is sorted, has a filter value, or, for `aggregationFn`, grouping is active). Call the [`refreshView()`](/components/data-table-api#imperative-handle) handle verb after the outside inputs change. It works whether or not [`holdView`](/components/data-table-grid-mode#holding-the-view-while-editing) is on. On `<Column>`, the table always calls the latest `filterFn` / `sortingFn` you passed, so a closure over a changing value picks up the new value on the next refresh. On React, `<Column>` picks up a new function after the render that passes it, so call `refreshView()` after that render (in an effect, or on the next tick), not in the same handler that changed the state the rule reads; otherwise the refresh still runs the previous closure.
- **The built-in header filter input passes text.** A column whose cells hold lists or ids needs its own filter UI that sets a matching filter value: the [`#filter` slot](/components/data-table-faceted-filtering) (whose `setFilter(columnId, value)` parameter applies it) or `r-model:columnFilters`. Otherwise your rule receives whatever string was typed.
- **Clearing a filter means removing its entry from `columnFilters`.** Emptying the built-in filter input, or calling the `#filter` slot's `setFilter(columnId, value)` with `null` or `''`, does that for you. The table keeps every other value you set, so a sentinel such as `'__empty'`, `[]` or `0` stays in effect until the entry is removed.

## Pagination

`r-model:pagination` is `{ pageIndex, pageSize }` (default `{ pageIndex: 0, pageSize: 10 }`); it feeds the built-in prev/next + page-size chrome and surfaces through `page-change`. Drive it with the `setPage(index)` / `setPageSize(size)` handle verbs.

A `pageIndex` past the last page is pulled back to the last page. With client pagination this waits until `data` has rows, so a saved page bound before your fetch resolves survives the empty table and applies once the rows arrive. Under `manual`, a server total of zero returns to the first page.

The rows-per-page select offers `pageSizeOptions` (default `[10, 25, 50, 100]`); if the current page size is not in the list it is added, and the list is shown in ascending order. `disablePager` hides the pager controls but keeps pagination, so the body still shows one page of `pageSize` rows — set a `pageSize` at least as large as the data to show every row.

The toolbar above the table holds the search box and the Columns menu. `disableToolbar` hides the whole toolbar (the `globalFilter` model still filters); `disableColumnMenu` hides the Columns menu and each header's ⋯ options menu but keeps the search box. Per column, `disableResize`, `disableHiding` and `disablePinning` remove that column's resize handle, its Columns-menu entry and Hide action, and its Pin actions — see [Columns](/components/data-table-columns). These options hide built-in UI only: the models and the `toggleColumnVisibility()` / `pinColumn()` handle verbs still work.

To build your own toolbar or pager, fill the `#toolbar` or `#pager` slot. A filled slot replaces the whole built-in bar, and its functions take the same paths as the built-in controls, so `search-change` and `page-change` still fire. `disableToolbar` / `disablePager` hide the region whether or not the slot is filled. If the component that fills the slot is itself written in Rozie, name its data fields differently from the slot's keys (`columns`, `pageIndex`, …): in its Angular build a field with the same name hides the slot variable.

```rozie
<script>
const onSearchInput = (setGlobalFilter, evt) => setGlobalFilter(evt.target.value)
</script>

<template>
<DataTable :data="$data.rows">
  <template #toolbar="{ globalFilter, setGlobalFilter, columns, toggleColumn }">
    <input :value="globalFilter" @input="onSearchInput(setGlobalFilter, $event)" />
    <button r-for="c in columns" :key="c.id" :disabled="!c.hideable" @click="toggleColumn(c.id)">
      {{ c.label }}
    </button>
  </template>
  <template #pager="{ pageIndex, pageCount, canPrev, canNext, prev, next }">
    <button :disabled="!canPrev" @click="prev()">Back</button>
    <span>{{ 'Page ' + (pageIndex + 1) + ' of ' + pageCount }}</span>
    <button :disabled="!canNext" @click="next()">Forward</button>
  </template>
</DataTable>
</template>
```

The full context lists are in the [API reference](/components/data-table-api#slots) (types `DataTableToolbarSlotContext` and `DataTablePagerSlotContext`).

## Server-side (`manual`) mode

Set `manual` to flip on `manualPagination` / `manualFiltering` / `manualSorting` at once: table-core then trusts the consumer-supplied rows (it does not sort/filter/paginate them itself) and only emits the change events, so you can fetch the matching page/sort/filter slice from a server and feed it back through `:data`.

Under `manual`, `:data` holds only the current page, not the full dataset — table-core can no longer derive a page count from `data.length`. Without a count supplied from elsewhere, `getPageCount()` stays `-1` and `getCanNextPage()` stays permanently `false`, so the consumer can never leave page 0. Supply one of:

- **`rowCount`** — the total server-side row count; table-core derives `⌈rowCount / pageSize⌉`.
- **`pageCount`** — an explicit total page count; wins over a `rowCount`-derived value when both are set.

```rozie
<DataTable :data="$data.page" manual :rowCount="$data.totalRows"
  r-model:pagination="$data.pagination"
  r-model:sorting="$data.sorting"
  @page-change="$data.fetchPage($event)">
  <Column field="name" header="Name" sortable />
</DataTable>
```

## Per-framework code

The idiomatic per-target consumption snippet is on the [usage page](/components/data-table-usage); the [live demo](/components/data-table-demo) binds `sorting`, `globalFilter`, and `pagination` against the real Vue package.

## See also

- [API reference](/components/data-table-api) — the full `sorting` / `globalFilter` / `columnFilters` / `pagination` / `manual` prop and event details.
- [Faceted filtering](/components/data-table-faceted-filtering) — cross-filtered facets per column.
- [Row selection](/components/data-table-selection) — none / single / multiple selection.
