import { describe, expect, it } from 'vitest'
import { constructTable, createFilteredRowModel, createSortedRowModel } from '@tanstack/table-core'
import { buildTableFeatures } from '../src/helpers/tableFeatures'
import { installPageResetGuard, type PaginationState } from '../src/helpers/pageResetGuard'

// DataTable's wiring, reduced: controlled `state.pagination`, `onPaginationChange` writing an
// external store and re-feeding it with setOptions. The guard must keep table-core's automatic
// page reset (fired after the core / filtered / sorted / grouped model recomputes) from turning
// the page, while still re-writing the CURRENT page as a re-render tick.
// Identity held factories: the stock filtered / sorted models, unwrapped (a hold controller
// that is not holding returns them unchanged).

function mk(pageIndex: number) {
  const data = Array.from({ length: 30 }, (_, i) => ({ n: i }))
  let pg: PaginationState = { pageIndex, pageSize: 10 }
  const writes: PaginationState[] = []
  let table: any
  const reFeed = () => table.setOptions((prev: any) => ({ ...prev, state: { ...prev.state, pagination: pg } }))
  table = constructTable({
    features: buildTableFeatures({ filtered: createFilteredRowModel(), sorted: createSortedRowModel() }),
    data,
    columns: [{ id: 'n', accessorKey: 'n' }],
    state: { pagination: pg },
    onPaginationChange: (u: any) => {
      pg = typeof u === 'function' ? u(pg) : u
      reFeed()
    },
  } as any)
  return { table, data, writes, pg: () => pg }
}

const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

describe('installPageResetGuard', () => {
  it('keeps the page on a data write', async () => {
    const { table, data, writes, pg } = mk(2)
    table.getRowModel()
    installPageResetGuard(table, (p) => {
      writes.push(p)
    })
    table.setOptions((prev: any) => ({ ...prev, data: [...data] }))
    table.getRowModel()
    await flush()
    expect(pg().pageIndex).toBe(2)
    expect(writes.at(-1)).toEqual({ pageIndex: 2, pageSize: 10 })
  })

  it('still re-writes on page 0 (re-render tick)', async () => {
    const { table, data, writes, pg } = mk(0)
    table.getRowModel()
    installPageResetGuard(table, (p) => {
      writes.push(p)
    })
    table.setOptions((prev: any) => ({ ...prev, data: [...data] }))
    table.getRowModel()
    await flush()
    expect(pg().pageIndex).toBe(0)
    expect(writes.length).toBeGreaterThan(0)
    expect(writes.at(-1)).toEqual({ pageIndex: 0, pageSize: 10 })
  })

  it('stays silent under manualPagination', async () => {
    const { table, data, writes, pg } = mk(2)
    table.setOptions((prev: any) => ({ ...prev, manualPagination: true }))
    table.getRowModel()
    installPageResetGuard(table, (p) => {
      writes.push(p)
    })
    table.setOptions((prev: any) => ({ ...prev, data: [...data] }))
    table.getRowModel()
    await flush()
    expect(pg().pageIndex).toBe(2)
    expect(writes).toEqual([])
  })

  it('does not loop when the grouped model recomputes on a fresh columns array', async () => {
    // table-core 9's grouped row model memoizes on table.options.columns, and DataTable's reFeed
    // passes a freshly built columns array every time. With grouping on, each re-feed therefore
    // re-runs the grouped and sorted stages, and the sorted stage schedules an auto page reset.
    // A guard that re-writes the page on every such reset (which re-feeds) never settles.
    const data = [{ r: 'N', p: 'a' }, { r: 'N', p: 'b' }, { r: 'S', p: 'c' }]
    const cols = () => [{ id: 'r', accessorKey: 'r' }, { id: 'p', accessorKey: 'p' }]
    const st: any = { grouping: ['r'], expanded: true, pagination: { pageIndex: 0, pageSize: 10 }, sorting: [] }
    let table: any
    let writes = 0
    const reFeed = () => {
      table.setOptions((prev: any) => ({ ...prev, columns: cols(), state: { ...st } }))
      table.getRowModel()
    }
    table = constructTable({
      features: buildTableFeatures({ filtered: createFilteredRowModel(), sorted: createSortedRowModel() }),
      data,
      columns: cols(),
      state: { ...st },
      autoResetExpanded: false,
    } as any)
    table.getRowModel()
    installPageResetGuard(table, (p) => {
      writes++
      st.pagination = { ...p }
      if (writes < 50) reFeed()
    })
    // A data write: one re-write (the re-render tick), then the re-feeds it causes settle.
    table.setOptions((prev: any) => ({ ...prev, data: [...data] }))
    table.getRowModel()
    for (let i = 0; i < 40; i++) await Promise.resolve()
    expect(writes).toBe(1)
    // A later re-feed with no new data / sort / filter / grouping input stays silent.
    reFeed()
    for (let i = 0; i < 40; i++) await Promise.resolve()
    expect(writes).toBe(1)
    // A sort change is a real input change: re-written once more.
    st.sorting = [{ id: 'p', desc: true }]
    reFeed()
    for (let i = 0; i < 40; i++) await Promise.resolve()
    expect(writes).toBe(2)
  })
})
