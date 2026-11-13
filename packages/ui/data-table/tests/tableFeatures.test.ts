import { describe, expect, it } from 'vitest'
import { constructTable, createFilteredRowModel, createSortedRowModel } from '@tanstack/table-core'
import { buildTableFeatures } from '../src/helpers/tableFeatures'
import { createHoldController } from '../src/helpers/heldView'
import { wrapAggregationFn } from '../src/helpers/columnDefUtils'
import { columnRuleKeys } from '../src/helpers/columnRuleUtils'

const stock = () => buildTableFeatures({ filtered: createFilteredRowModel(), sorted: createSortedRowModel() })

describe('buildTableFeatures', () => {
  it('registers every API DataTable calls', () => {
    const table: any = constructTable({
      features: stock(),
      data: [{ a: 1 }, { a: 2 }],
      columns: [{ id: 'a', accessorKey: 'a' }],
    } as any)
    for (const m of [
      'getPrePaginatedRowModel',
      'getFilteredRowModel',
      'getSortedRowModel',
      'getGroupedRowModel',
      'getExpandedRowModel',
      'getSelectedRowModel',
      'setColumnPinning',
      'setColumnResizing',
      'getPageCount',
    ]) {
      expect(typeof table[m], `table.${m}`).toBe('function')
    }
    const col = table.getColumn('a')
    for (const m of ['getFacetedUniqueValues', 'getFacetedMinMaxValues', 'pin', 'getStart', 'getAfter', 'getIsResizing']) {
      expect(typeof col[m], `column.${m}`).toBe('function')
    }
  })

  it('custom aggregation matches v8 output', () => {
    // Spike 020's scenario: the public positional `(columnId, leafRows, childRows)` callable,
    // grouped by dept. v8 rendered "3L/3C" for the Eng group; so must the v9 adapter.
    const customAgg = (_columnId: string, leafRows: any[], childRows: any[]) => `${leafRows.length}L/${childRows.length}C`
    const data = [
      { id: 'a', name: 'Ada', dept: 'Eng', age: 36, kids: [{ id: 'a1', name: 'Ada Jr', dept: 'Eng', age: 3 }] },
      { id: 'b', name: 'Bob', dept: 'Ops', age: 45 },
      { id: 'c', name: 'Cy', dept: 'Eng', age: 29 },
      { id: 'd', name: 'Di', dept: 'Ops', age: 52 },
      { id: 'e', name: 'Ed', dept: 'Eng', age: 41 },
      { id: 'f', name: 'Flo', dept: 'Sales', age: 33 },
    ]
    const table: any = constructTable({
      features: stock(),
      data,
      columns: [
        { id: 'name', accessorKey: 'name', aggregationFn: wrapAggregationFn(customAgg) },
        { id: 'dept', accessorKey: 'dept' },
        { id: 'age', accessorKey: 'age', aggregationFn: wrapAggregationFn('sum') },
      ],
      getSubRows: (r: any) => r.kids,
      getRowId: (r: any) => r.id,
      state: { grouping: ['dept'], expanded: {}, pagination: { pageIndex: 0, pageSize: 20 } },
    } as any)
    const g = table.getRowModel().rows.find((r: any) => r.getIsGrouped() && r.groupingValue === 'Eng')
    expect(g.getValue('name')).toBe('3L/3C')
    expect(g.getValue('age')).toBe(106)
  })

  it('a throwing custom aggregation yields undefined, never a crash', () => {
    const table: any = constructTable({
      features: stock(),
      data: [{ k: 'x', v: 1 }, { k: 'x', v: 2 }],
      columns: [
        { id: 'k', accessorKey: 'k' },
        { id: 'v', accessorKey: 'v', aggregationFn: wrapAggregationFn(() => { throw new Error('boom') }) },
      ],
      state: { grouping: ['k'] },
    } as any)
    const g = table.getRowModel().rows[0]
    expect(g.getIsGrouped()).toBe(true)
    expect(g.getValue('v')).toBeUndefined()
  })

  it('refreshView re-derives the held view', () => {
    // refreshView() (exposeStateVerbs.rzts) re-feeds fresh copies of the sorting and
    // columnFilters arrays so table-core's filter / sort stages re-run (custom rule functions
    // read state table-core cannot see). Through the held wrappers, on v9.
    const ctrl = createHoldController()
    let calls = 0
    const rule = (v: any) => {
      calls++
      return v > 0
    }
    const state: any = {
      columnFilters: [{ id: 'n', value: 'x' }],
      sorting: [{ id: 'n', desc: false }],
      pagination: { pageIndex: 0, pageSize: 10 },
    }
    const table: any = constructTable({
      features: buildTableFeatures({
        filtered: ctrl.wrapFiltered(createFilteredRowModel()),
        sorted: ctrl.wrapSorted(createSortedRowModel()),
      }),
      data: [{ n: 3 }, { n: 0 }, { n: 1 }],
      columns: [{ id: 'n', accessorKey: 'n', ...columnRuleKeys({ filterFn: rule }, 'n') }],
      state,
    } as any)
    const before = table.getFilteredRowModel().rows
    const callsBefore = calls
    // Same references → memoized.
    table.setOptions((p: any) => ({ ...p, state: { ...p.state } }))
    expect(table.getFilteredRowModel().rows).toBe(before)
    // refreshView's re-feed.
    table.setOptions((p: any) => ({
      ...p,
      state: { ...p.state, columnFilters: [...p.state.columnFilters], sorting: [...p.state.sorting] },
    }))
    const after = table.getFilteredRowModel().rows
    expect(after).not.toBe(before)
    expect(calls).toBeGreaterThan(callsBefore)
    expect(table.getRowModel().rows.map((r: any) => r.original.n)).toEqual([1, 3])
  })
})
