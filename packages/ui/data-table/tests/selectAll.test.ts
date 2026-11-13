import { describe, expect, it } from 'vitest'
import { constructTable } from '@tanstack/table-core'
import { buildTableFeatures } from '../src/helpers/tableFeatures'
import { allRowsSelectedIn, someRowsSelectedIn } from '../src/helpers/selectAll'

// The header select-all must read the LIVE rowSelection (the value the write funnel just
// stored), not table-core's atom, which only catches up after the re-feed. These tests pin the
// helper to table-core 9's own getIsAllRowsSelected() semantics by building real tables.
type R = { id: string; sub?: R[] }

function mk(data: R[], rowSelection: Record<string, true>, opts: Record<string, unknown> = {}) {
  return constructTable({
    features: buildTableFeatures({}),
    data,
    columns: [{ id: 'id', accessorKey: 'id' }],
    getRowId: (r: R) => r.id,
    getSubRows: (r: R) => r.sub,
    state: { rowSelection },
    onRowSelectionChange: () => {},
    ...opts,
  } as any) as any
}

const live = (t: any, sel: Record<string, true>) =>
  allRowsSelectedIn(t.getFilteredRowModel().flatRows, sel, t)

describe('allRowsSelectedIn', () => {
  const flat: R[] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

  it('matches table-core when the state is fed', () => {
    for (const sel of [{}, { a: true }, { a: true, b: true, c: true }] as Array<Record<string, true>>) {
      const t = mk(flat, sel)
      expect(live(t, sel)).toBe(t.getIsAllRowsSelected())
    }
  })

  it('reads the selection it is given, not the stale atom', () => {
    const t = mk(flat, {})
    expect(t.getIsAllRowsSelected()).toBe(false)
    expect(live(t, { a: true, b: true, c: true })).toBe(true)
  })

  it('ignores rows that cannot be selected (lazy placeholders)', () => {
    const t = mk(flat, {}, { enableRowSelection: (row: any) => row.id !== 'c' })
    expect(live(t, { a: true, b: true })).toBe(true)
    expect(mk(flat, { a: true, b: true }, { enableRowSelection: (row: any) => row.id !== 'c' }).getIsAllRowsSelected()).toBe(true)
  })

  it('follows sub-row selectability like table-core', () => {
    const tree: R[] = [{ id: 'p', sub: [{ id: 'k' }] }, { id: 'q' }]
    for (const opts of [{}, { enableSubRowSelection: false }, { enableSubRowSelection: true }]) {
      for (const sel of [{ p: true, q: true }, { p: true, k: true, q: true }] as Array<Record<string, true>>) {
        const t = mk(tree, sel, opts)
        expect(live(t, sel), JSON.stringify({ opts, sel })).toBe(t.getIsAllRowsSelected())
      }
    }
  })
})

describe('someRowsSelectedIn', () => {
  const flat: R[] = [{ id: 'a' }, { id: 'b' }]

  it('matches table-core when the state is fed', () => {
    for (const sel of [{}, { a: true }, { a: true, b: true }] as Array<Record<string, true>>) {
      expect(someRowsSelectedIn(sel), JSON.stringify(sel)).toBe(mk(flat, sel).getIsSomeRowsSelected())
    }
  })

  it('reads the selection it is given, not the stale atom (clearing all on React)', () => {
    const t = mk(flat, { a: true, b: true })
    expect(t.getIsSomeRowsSelected()).toBe(true)
    expect(someRowsSelectedIn({})).toBe(false)
    expect(someRowsSelectedIn(null)).toBe(false)
  })
})
