---
"@rozie-ui/data-table-react": major
"@rozie-ui/data-table-vue": major
"@rozie-ui/data-table-svelte": major
"@rozie-ui/data-table-angular": major
"@rozie-ui/data-table-solid": major
"@rozie-ui/data-table-lit": major
---

data-table 1.0 freezes the public API. This release contains breaking changes; see the migration guide at /components/data-table-migrating-to-1.0.

## Breaking changes

### Every public row index is now absolute

`editCell`, `editRow`, `row-activate.index`, `getSelectedRange()` and `range-change` now use the same row index as `focusCell` and `getActiveCell`: the row's position in the sorted, filtered view **before pagination**. Before, these five used the row's position on the current page, so on page 2 and later the two sets of APIs disagreed.

**Why:** one index should mean one row. Code like `editCell(getActiveCell().rowIndex, c)` edited the wrong row (or nothing) on page 2+, because `getActiveCell` returned an absolute index and `editCell` read it as a page position.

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
// edits the active cell's row, on any page
dt.value.editCell(dt.value.getActiveCell().rowIndex, 1)
</script>
```

React: the same applies to `onRowActivate`, `onRangeChange`, and the `editCell` / `editRow` / `getSelectedRange` handle methods (`ref.current.editCell(ref.current.getActiveCell().rowIndex, 1)`).

If you need the old page-relative position, convert with `getRowIndexRelativeToPage(index)`.

### `activecell-change` is renamed to `active-cell-change`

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

### `filter-change` is split into `search-change` and `column-filter-change`

The single `filter-change` event is gone. `search-change` fires when the global search string changes, with payload `{ globalFilter: string }` (type `DataTableSearchChangePayload`). `column-filter-change` fires when the per-column filters change, with payload `{ columnFilters: ColumnFiltersState }` (type `DataTableColumnFilterChangePayload`). `DataTableFilterChangePayload` is removed. There is no alias: `filter-change` never fires.

**Why:** the old payload had two optional keys and exactly one was ever set, so every handler had to branch on `'globalFilter' in payload`. Two events give two exact payload types. The global event is `search-change`, not `global-filter-change`, because `global-filter-change` already names the `globalFilter` two-way binding channel (`onGlobalFilterChange` on React and Solid, the `global-filter-change` event on Lit, the `globalFilterChange` output on Angular). The same convention gives `sort-change` for `sorting` and `expand-change` for `expanded`.

**Who is affected:** anyone listening for `filter-change`, and TypeScript code that imports `DataTableFilterChangePayload`. Each write fires its event once; writing both `globalFilter` and `columnFilters` fires one of each.

| Target | Before | After (search) | After (column filters) |
| --- | --- | --- | --- |
| Vue | `@filter-change` | `@search-change` | `@column-filter-change` |
| React | `onFilterChange` | `onSearchChange` | `onColumnFilterChange` |
| Solid | `onFilterChange` | `onSearchChange` | `onColumnFilterChange` |
| Svelte | `onfilterchange` | `onsearchchange` | `oncolumnfilterchange` |
| Angular | `(filter-change)` | `(search-change)` | `(column-filter-change)` |
| Lit | `filter-change` | `search-change` | `column-filter-change` |

Before (Vue template):

```vue
<DataTable @filter-change="(p) => 'globalFilter' in p ? (q = p.globalFilter) : (filters = p.columnFilters)" />
```

After:

```vue
<DataTable @search-change="(p) => (q = p.globalFilter)" @column-filter-change="(p) => (filters = p.columnFilters)" />
```

React:

```tsx
// before
<DataTable onFilterChange={(p) => ('globalFilter' in p ? setQ(p.globalFilter) : setFilters(p.columnFilters))} />
// after
<DataTable onSearchChange={(p) => setQ(p.globalFilter)} onColumnFilterChange={(p) => setFilters(p.columnFilters)} />
```

## Added

## Changed

### `active-cell-change` always sends `isHeader`, and fires on click and Tab-in

- `focusCell()` now sends `isHeader: false` in its `active-cell-change` payload. Before, `focusCell` left `isHeader` out, so the payload shape depended on what moved the cell. `isHeader` is now always present.
- A click on a cell, Tab into the grid, and Tab / Shift+Tab from an open editor to the next editable cell (single-cell or full-row edit) now fire `active-cell-change`. Before, only keyboard navigation, `focusCell`, and the active cell following its record fired it, so a consumer mirroring the active cell missed every mouse move.
- It still fires only when the cell changed: a click on the cell that is already active, or Tab back onto the cell it last reported, fires nothing; one click fires once.
- When a click leaves an editor whose value fails validation, the editor stays open and takes focus back; the event fires for the clicked cell and then again for the editor's cell, so the last payload names the real active cell.
