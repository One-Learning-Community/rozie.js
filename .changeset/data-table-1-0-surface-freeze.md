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

## Added

## Changed
