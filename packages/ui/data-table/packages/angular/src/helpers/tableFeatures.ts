// tableFeatures.ts — the table-core 9 feature set DataTable builds every table with.
// Sigil-free, self-contained: no $props/$data/$emit/$computed/$onMount/$refs/$el/$expose/
// $watch, no host-symbol calls.
//
// table-core 9 is opt-in: a table API exists ONLY if its feature is registered, a string
// filterFn / sortFn / aggregationFn name resolves ONLY if its registry is passed, and the row
// models live in feature slots read once by constructTable (they are not table options, so
// setOptions can neither replace nor drop them). `coreReactivityFeature` is required —
// constructTable dereferences it unconditionally; storeReactivityBindings() is the vanilla
// (no host framework) binding, which queues the row-model auto-resets in a microtask.
//
// Order matters: a feature must come after the features it builds on (filtering before
// global filtering, sizing before resizing).
//
// Build ONE feature set per table instance: the held filtered/sorted factories close over
// that instance's hold controller (helpers/heldView.ts), so the set cannot be shared.
import {
  aggregationFns,
  columnFacetingFeature,
  columnFilteringFeature,
  columnGroupingFeature,
  columnOrderingFeature,
  columnPinningFeature,
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createExpandedRowModel,
  createFacetedMinMaxValues,
  createFacetedRowModel,
  createFacetedUniqueValues,
  createGroupedRowModel,
  createPaginatedRowModel,
  filterFns,
  globalFilteringFeature,
  rowAggregationFeature,
  rowExpandingFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
} from '@tanstack/table-core'
import { storeReactivityBindings } from '@tanstack/table-core/store-reactivity-bindings'
import { textOrNumberRange } from './columnRuleUtils'

// A row-model factory: `(table) => () => RowModel`. The held wrappers keep this shape.
export type RowModelFactory = (table: any) => () => any

export const buildTableFeatures = (held: { filtered: RowModelFactory; sorted: RowModelFactory }) =>
  tableFeatures({
    coreReactivityFeature: storeReactivityBindings(),
    columnFilteringFeature,
    globalFilteringFeature,
    rowSortingFeature,
    columnGroupingFeature,
    rowAggregationFeature,
    rowExpandingFeature,
    rowPaginationFeature,
    rowSelectionFeature,
    columnFacetingFeature,
    columnVisibilityFeature,
    columnOrderingFeature,
    columnPinningFeature,
    columnSizingFeature,
    columnResizingFeature,
    // Held view: the wrapped filtered/sorted factories (pass-through while not holding).
    filteredRowModel: held.filtered,
    sortedRowModel: held.sorted,
    paginatedRowModel: createPaginatedRowModel(),
    expandedRowModel: createExpandedRowModel(),
    groupedRowModel: createGroupedRowModel(),
    // Faceting: inert until a column facet is read (the getFaceted* verbs / #filter slot). The
    // unique-values and min/max models are cross-filtered (rows passing every OTHER filter).
    facetedRowModel: createFacetedRowModel(),
    facetedUniqueValues: createFacetedUniqueValues(),
    facetedMinMaxValues: createFacetedMinMaxValues(),
    // V-NEW-1 / C-05: 'auto' picks inNumberRange for a numeric column. A number filter value is an
    // exact match and a text value matches the value as text; only an array is a [min, max] range.
    filterFns: { ...filterFns, inNumberRange: textOrNumberRange(filterFns.inNumberRange) },
    sortFns,
    aggregationFns,
  })

export type DataTableFeatures = ReturnType<typeof buildTableFeatures>
