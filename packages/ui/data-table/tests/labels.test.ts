import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_LABELS, createLabelsResolver, resolveLabels } from '../src/helpers/labels'

// Surface freeze §5: one `labels` prop, merged over English defaults. The defaults below are
// copied from the spec table; a change here is a change to the frozen 1.0 surface.
describe('resolveLabels', () => {
  it('returns the English defaults for an empty or missing object', () => {
    expect(resolveLabels({})).toEqual(DEFAULT_LABELS)
    expect(resolveLabels(null)).toEqual(DEFAULT_LABELS)
    expect(resolveLabels(undefined)).toEqual(DEFAULT_LABELS)
  })

  it('has the spec §5 static strings', () => {
    const l = resolveLabels({})
    expect(l.search).toBe('Search table')
    expect(l.columns).toBe('Columns')
    expect(l.toggleColumns).toBe('Toggle columns')
    expect(l.pinStart).toBe('Pin left')
    expect(l.pinEnd).toBe('Pin right')
    expect(l.unpin).toBe('Unpin')
    expect(l.hideColumn).toBe('Hide column')
    expect(l.selectRow).toBe('Select row')
    expect(l.selectAllRows).toBe('Select all rows')
    expect(l.expandRow).toBe('Expand row')
    expect(l.collapseRow).toBe('Collapse row')
    expect(l.expandGroup).toBe('Expand group')
    expect(l.collapseGroup).toBe('Collapse group')
    expect(l.pagination).toBe('Pagination')
    expect(l.prev).toBe('Prev')
    expect(l.next).toBe('Next')
    expect(l.rowsPerPage).toBe('Rows per page')
    expect(l.sortCleared).toBe('Sorting cleared')
    expect(l.invalidValue).toBe('Invalid value')
    expect(l.empty).toBe('No rows')
    expect(l.activeGrouping).toBe('Active grouping')
    expect(l.groupDropHint).toBe('Drag columns here to group')
    expect(l.clearGrouping).toBe('Clear')
    expect(l.filterAll).toBe('All')
    expect(l.loading).toBe('Loading…')
  })

  it('has the spec §5 function strings', () => {
    const l = resolveLabels({})
    expect(l.columnOptions('Price')).toBe('Column options for Price')
    expect(l.resizeColumn('Price')).toBe('Resize Price')
    expect(l.filterColumn('Price')).toBe('Filter Price')
    expect(l.pageStatus(2, 5)).toBe('Page 2 of 5')
    expect(l.sorted('Price', true)).toBe('Sorted by Price, descending')
    expect(l.sorted('Price', false)).toBe('Sorted by Price, ascending')
    expect(l.filterResults(7)).toBe('7 results')
    // S-14 (0.10.x patch): singular for one.
    expect(l.filterResults(1)).toBe('1 result')
    expect(l.filterResults(2)).toBe('2 results')
    expect(l.cellsChanged(3, 4, 'paste')).toBe('3 of 4 cells pasted')
    expect(l.cellsChanged(3, 4, 'cut')).toBe('3 of 4 cells cut')
    expect(l.cellsChanged(3, 4, 'fill')).toBe('3 of 4 cells filled')
    expect(l.cellsChanged(3, 4, 'clear')).toBe('3 of 4 cells cleared')
    expect(l.cellsChanged(3, 4, 'update')).toBe('3 of 4 cells updated')
    expect(l.noCellsChanged(4, 'paste')).toBe('No cells pasted — 4 cells were invalid or read-only')
    expect(l.noCellsChanged(2, 'fill')).toBe('No cells filled — 2 cells were invalid or read-only')
    expect(l.noCellsChanged(1, 'fill')).toBe('No cells filled — 1 cell was invalid or read-only')
    expect(l.noCellsChanged(1, 'paste')).toBe('No cells pasted — 1 cell was invalid or read-only')
    expect(l.rangeSelected(1, 1)).toBe('1 cell selected')
    expect(l.rangeSelected(2, 3)).toBe('2 rows by 3 columns selected, 6 cells')
    expect(l.rangeSelected(1, 3)).toBe('1 row by 3 columns selected, 3 cells')
    expect(l.rangeSelected(4, 1)).toBe('4 rows by 1 column selected, 4 cells')
    expect(l.groupBy('City')).toBe('Group by City')
    expect(l.groupToken('City', 1, 2)).toBe('City grouping, position 1 of 2. Alt+Arrow to reorder, Delete to remove.')
    expect(l.removeGrouping('City')).toBe('Remove City grouping')
    expect(l.rangeMin('Price')).toBe('Price min')
    expect(l.rangeMax('Price')).toBe('Price max')
  })

  it('merges a partial object over the defaults; missing or null keys keep English', () => {
    const pageStatus = (p: number, n: number) => `Página ${p} de ${n}`
    const l = resolveLabels({ prev: 'Anterior', next: null as any, pageStatus })
    expect(l.prev).toBe('Anterior')
    expect(l.next).toBe('Next')
    expect(l.pageStatus(2, 5)).toBe('Página 2 de 5')
    expect(l.columns).toBe('Columns')
  })

  it('null on any key (string or function) keeps the English default', () => {
    const l = resolveLabels({ prev: null, pageStatus: null, filterAll: null })
    expect(l.prev).toBe('Prev')
    expect(l.pageStatus(2, 5)).toBe('Page 2 of 5')
    expect(l.filterAll).toBe('All')
    const resolve = createLabelsResolver()
    expect(resolve({ next: null }).next).toBe('Next')
  })

  it('never mutates the defaults or the input', () => {
    const input = { prev: 'Anterior' }
    resolveLabels(input)
    expect(DEFAULT_LABELS.prev).toBe('Prev')
    expect(input).toEqual({ prev: 'Anterior' })
  })

  it('returns a frozen object: writing to it throws instead of corrupting the cache', () => {
    const l = resolveLabels({ prev: 'Anterior' })
    expect(Object.isFrozen(l)).toBe(true)
    expect(() => { ;(l as any).prev = 'X' }).toThrow(TypeError)
    expect(l.prev).toBe('Anterior')
    expect(Object.isFrozen(resolveLabels(null))).toBe(true)
  })

  it('the per-instance resolver hands out a frozen object and still re-resolves on a key change', () => {
    const resolve = createLabelsResolver()
    const input: any = { prev: 'A' }
    const first = resolve(input)
    expect(Object.isFrozen(first)).toBe(true)
    expect(resolve(input)).toBe(first)
    input.prev = 'B'
    const second = resolve(input)
    expect(second).not.toBe(first)
    expect(second.prev).toBe('B')
    expect(Object.isFrozen(second)).toBe(true)
    // A frozen resolved object passes straight through (a drop-in handed the table's labels).
    expect(resolve(second)).toBe(second)
  })
})

// The 39 spec §5 keys (the DataTableLabels interface in DataTable.rozie lists the same set).
const SPEC_KEYS = [
  'search', 'columns', 'toggleColumns', 'columnOptions', 'pinStart', 'pinEnd', 'unpin', 'hideColumn',
  'resizeColumn', 'filterColumn', 'selectRow', 'selectAllRows', 'expandRow', 'collapseRow',
  'expandGroup', 'collapseGroup', 'pagination', 'prev', 'next', 'rowsPerPage', 'pageStatus', 'sorted',
  'sortCleared', 'filterResults', 'cellsChanged', 'noCellsChanged', 'invalidValue', 'rangeSelected',
  'empty', 'groupBy', 'activeGrouping', 'groupDropHint', 'groupToken', 'removeGrouping',
  'clearGrouping', 'filterAll', 'rangeMin', 'rangeMax', 'loading',
]

describe('DEFAULT_LABELS key set', () => {
  it('is exactly the spec §5 keys', () => {
    expect(Object.keys(DEFAULT_LABELS).sort()).toEqual([...SPEC_KEYS].sort())
  })
})

describe('resolveLabels guards consumer values', () => {
  afterEach(() => vi.restoreAllMocks())

  it('keeps the default when a value has the wrong type, and warns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const l = resolveLabels({ pageStatus: 'Página' as any, prev: (() => 'x') as any })
    expect(l.pageStatus(2, 5)).toBe('Page 2 of 5')
    expect(l.prev).toBe('Prev')
    expect(warn).toHaveBeenCalled()
    expect(warn.mock.calls.some((c) => String(c[0]).includes('labels.pageStatus'))).toBe(true)
  })

  it('falls back to English when a consumer function throws, and warns once per key', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const l = resolveLabels({ sorted: () => { throw new Error('boom') } })
    expect(l.sorted('Price', true)).toBe('Sorted by Price, descending')
    expect(l.sorted('Price', false)).toBe('Sorted by Price, ascending')
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('labels.sorted')).length).toBe(1)
  })

  it('falls back to English when a consumer function returns a non-string', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const l = resolveLabels({ filterResults: (() => undefined) as any, rangeSelected: (() => 6) as any })
    expect(l.filterResults(7)).toBe('7 results')
    expect(l.rangeSelected(2, 3)).toBe('2 rows by 3 columns selected, 6 cells')
    expect(warn).toHaveBeenCalled()
  })
})
