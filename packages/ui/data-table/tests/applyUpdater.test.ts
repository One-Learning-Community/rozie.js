import { describe, expect, it } from 'vitest'
import { constructTable, createFilteredRowModel, createSortedRowModel } from '@tanstack/table-core'
import { buildTableFeatures } from '../src/helpers/tableFeatures'
import { applyUpdater } from '../src/helpers/indexMath'

// DataTable's write funnels promise a FRESH value per table-core write (writeFunnels.rzts).
// table-core 9's setStateSlice hands back the identical `current` object when an update changes
// nothing (v8 built a new one), so `setPage(currentPage)` — openEditorAtAbs re-asserting its
// page after a superseded cross-page edit — would write the same reference: no reactive change
// on Vue / Lit, no re-feed, and the parked editor is never opened.
describe('applyUpdater', () => {
  it('a no-op table-core update still yields a fresh value', () => {
    let pg: any = { pageIndex: 0, pageSize: 3 }
    const seen: any[] = []
    const table: any = constructTable({
      features: buildTableFeatures({ filtered: createFilteredRowModel(), sorted: createSortedRowModel() }),
      data: Array.from({ length: 9 }, (_, i) => ({ n: i })),
      columns: [{ id: 'n', accessorKey: 'n' }],
      state: { pagination: pg },
      onPaginationChange: (u: any) => {
        const next = applyUpdater(u, pg)
        seen.push(next)
      },
    } as any)
    table.setPageIndex(0)
    expect(seen).toHaveLength(1)
    expect(seen[0]).toEqual({ pageIndex: 0, pageSize: 3 })
    expect(seen[0]).not.toBe(pg)
  })

  it('a changing update passes through unchanged', () => {
    const cur = { pageIndex: 0, pageSize: 3 }
    const next = { pageIndex: 1, pageSize: 3 }
    expect(applyUpdater(() => next, cur)).toBe(next)
    expect(applyUpdater(next, cur)).toBe(next)
    expect(applyUpdater((c: any) => c, 'x')).toBe('x')
    expect(applyUpdater((c: any) => c, [1, 2])).toEqual([1, 2])
  })
})
