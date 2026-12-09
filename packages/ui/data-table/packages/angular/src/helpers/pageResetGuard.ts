// pageResetGuard.ts — keep table-core's automatic page reset from turning the page.
// Sigil-free, self-contained: no $props/$data/$emit/$computed/$onMount/$refs/$el/$expose/
// $watch, no host-symbol calls, and no @tanstack/table-core import.
//
// table-core 9 (unless manualPagination) schedules `table.autoResetPageIndex()` in a microtask
// whenever the core, filtered, sorted or grouped row model recomputes — which includes every
// table write (new data) and refreshView()'s state copy. Left alone it turns to page 1, so a
// write on page 2 would move the user (and the active cell) to another page. DataTable resets
// the page explicitly instead (on a sort / filter / grouping change, in its reFeed).
//
// The seam is `table.autoResetPageIndex`: the row models call it through the table instance
// (featureStubs → `table.autoResetPageIndex?.()`). Overriding `table.resetPageIndex` does
// nothing on v9 — the stock autoResetPageIndex calls the static `table_resetPageIndex`
// directly — and the stock version also skips the call when already on page 0.
//
// The override never turns the page. It re-writes the current page (page 0 included) whenever
// data/sort/filter/grouping changed, reading the page from the table's fed state. That
// pagination write is a re-render tick several React / Solid paths rely on (relocated-row
// focus, the column-virtual window, the header tab stop, editor focus return all regress
// without it).
//
// Only a real input change re-writes: the data reference, or the sorting, column filters, global
// filter or grouping content, differs from the last re-write. table-core 9's grouped row model also
// memoizes on `table.options.columns`, and DataTable's reFeed passes a freshly built columns
// array every time, so with grouping on every re-feed re-runs the grouped and sorted stages
// and schedules a reset. Re-writing on those would re-feed again, forever (React "Maximum
// update depth exceeded", a hung Vue mount). The inputs checked are exactly the ones v8's
// resets keyed on, so the re-writes match v8's.

import { sliceEqual } from './sliceEqual'

export interface PaginationState {
  pageIndex: number
  pageSize: number
}

const resetInputs = (table: any): unknown[] => {
  const a = table.atoms
  return [table.options.data, a.sorting?.get(), a.columnFilters?.get(), a.globalFilter?.get(), a.grouping?.get()]
}

export const installPageResetGuard = (table: any, rewrite: (pg: PaginationState) => void): void => {
  let lastInputs: unknown[] | null = null
  table.autoResetPageIndex = () => {
    // The stock gate, kept: no reset (so no re-write) under manualPagination unless the
    // options opt back in — a server-paginated table must not see a spurious page write.
    const o = table.options
    if (!(o.autoResetAll ?? o.autoResetPageIndex ?? !o.manualPagination)) return
    const inputs = resetInputs(table)
    const prev = lastInputs
    // S-7: data by reference (a new array is new rows), the view slices by content — an inline
    // sorting literal re-fed with the same contents on every parent render is not a change, and
    // re-writing the page for it would loop (the write re-renders the parent, which makes a new
    // literal, which re-feeds).
    if (prev && inputs[0] === prev[0] && inputs.every((v, i) => i === 0 || sliceEqual(v, prev[i]))) return
    lastInputs = inputs
    const pg = table.atoms.pagination.get()
    rewrite({ pageIndex: pg.pageIndex, pageSize: pg.pageSize })
  }
}

// D-03: two pagination payloads describe the same page. `page-change` fires only when the
// payload differs from the last one emitted — the guard's re-write above (and a re-feed of the
// same page) is a re-render tick, not a page change.
export const samePagination = (a: any, b: any): boolean =>
  !!a && !!b && a.pageIndex === b.pageIndex && a.pageSize === b.pageSize
