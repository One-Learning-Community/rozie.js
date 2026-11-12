---
title: Migrating to 1.0
---

# Migrating to 1.0

`@rozie-ui/data-table` 1.0 freezes the public API. Some props, events, and slots were renamed or reshaped on the way there. This page lists every change and what to do about it.

Each entry shows the Vue-template form and the React form, plus the per-target event names where they differ.

## Find-and-replace checklist

| Find | Replace with | Notes |
| --- | --- | --- |
| `activecell-change` | `active-cell-change` | Vue `@…`, Angular `(…)`, Lit `addEventListener('…')`. Grid mode only. |
| `onActivecellChange` | `onActiveCellChange` | React and Solid. Svelte's `onactivecellchange` is unchanged. |
| `DataTableActiveCellChangePayload` | `DataTableActiveCell` | Same fields; `isHeader` is now always present. |
| `filter-change` | `search-change` and `column-filter-change` | Split by payload. See "`filter-change` is split" below. |
| `onFilterChange` | `onSearchChange` and `onColumnFilterChange` | React and Solid. Svelte `onfilterchange` becomes `onsearchchange` and `oncolumnfilterchange`. |
| `DataTableFilterChangePayload` | `DataTableSearchChangePayload` and `DataTableColumnFilterChangePayload` | |

## Behavior changes

### Every public row index is absolute

**What changed.** `editCell`, `editRow`, the `row-activate` event's `index`, `getSelectedRange()` and the `range-change` event now all use the **absolute row index**: the row's position in the sorted, filtered view, before pagination. This is the index `focusCell` and `getActiveCell` already used. Before 1.0 these five used the row's position on the current page. See [Row indices](/components/data-table-api#row-indices).

**Why.** The two sets of APIs disagreed on page 2 and later, so passing an index from one to the other hit the wrong row.

**Who is affected.**

- Grid mode (`interactionMode="grid"`) with pagination, when the user is on page 2 or later: `editCell`, `editRow`, `getSelectedRange()`, `range-change` and `row-activate`.
- Table mode (no `interactionMode`) with pagination, on page 2 or later: `row-activate`.
- Not affected: page 1, unpaginated tables, and tables with row windowing (`virtual`). There the two indices were already equal.

**Also new.** `editCell` and `editRow` switch to the page that holds the row before opening the editor, as `focusCell` already did. Before, an index past the current page was clamped to the page's last row.

**Before** (page 2 of a grid with 10 rows per page — this edited the wrong row, or none):

```vue
<script setup>
const ac = dt.value.getActiveCell()   // { rowIndex: 12, ... } — absolute
dt.value.editCell(ac.rowIndex, 1)     // read 12 as a page position → clamped to row 9 of the page
</script>
```

**After** (the same code now edits the active row):

```vue
<script setup>
const ac = dt.value.getActiveCell()   // { rowIndex: 12, ... }
dt.value.editCell(ac.rowIndex, 1)     // opens the editor on row 12 (page 2, third row)
</script>
```

React:

```tsx
const ac = ref.current.getActiveCell()
ref.current.editCell(ac.rowIndex, 1)
// onRowActivate={(e) => e.index}  → 12 for the third row of page 2 (was 2)
```

The event and verb names are unchanged on every target (`row-activate` / `onRowActivate` / `onrowactivate`, `range-change` / `onRangeChange` / `onrangechange`); only the index values change.

**Converting code that relied on page-relative indices.** If you were indexing your own copy of the current page with these values, convert the absolute index first:

```ts
const pageRow = ref.current.getRowIndexRelativeToPage(e.index)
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

### `filter-change` is split into `search-change` and `column-filter-change`

**What changed.** `filter-change` carried `{ globalFilter }` for the search box or `{ columnFilters }` for a column filter. It is replaced by two events: `search-change` with `{ globalFilter: string }`, and `column-filter-change` with `{ columnFilters: ColumnFiltersState }`. There is no alias.

**Why.** Every handler had to branch on `'globalFilter' in payload`. Two events give each handler one exact payload type. The global event is called `search-change`, not `global-filter-change`, because `global-filter-change` would collide with the `globalFilter` two-way binding channel on React, Solid, Lit and Angular. `search-change` and `column-filter-change` are the notification events; `update:globalFilter` / `onGlobalFilterChange` are binding plumbing.

**Who is affected.** Anyone listening for `filter-change`. Each write fires its event once. When one action changes both (a reset that clears search and column filters), you get one `search-change` and one `column-filter-change`.

**Before:**

```vue
<DataTable @filter-change="(p) => 'globalFilter' in p ? (q = p.globalFilter) : (filters = p.columnFilters)" />
```

**After:**

```vue
<DataTable @search-change="(p) => (q = p.globalFilter)" @column-filter-change="(p) => (filters = p.columnFilters)" />
```

React:

```tsx
<DataTable onSearchChange={(p) => setQ(p.globalFilter)} onColumnFilterChange={(p) => setFilters(p.columnFilters)} />
```

Per target: Vue `@search-change` / `@column-filter-change`, React/Solid `onSearchChange` / `onColumnFilterChange`, Svelte `onsearchchange` / `oncolumnfilterchange`, Angular `(search-change)` / `(column-filter-change)`, Lit `search-change` / `column-filter-change`.
