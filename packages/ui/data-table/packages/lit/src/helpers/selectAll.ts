// selectAll.ts — the header select-all's "every row selected" check, read against a GIVEN
// rowSelection rather than table-core's atom. Sigil-free; no @tanstack/table-core import.
//
// The per-row checkboxes already read the live controlled selection (rowIsSelected,
// filterPaginationRowChrome.rzts) because table-core's atom only catches up after the re-feed
// pushes the new state, which on React can land after the last re-render: a controlled
// checkbox then renders the stale value and `.check()` sees no change (F6). The select-all
// read table.getIsAllRowsSelected() and hit the same race on the lazy table (all loaded rows
// selected, header box still unchecked).
//
// Mirrors table-core 9's table_getIsAllRowsSelected: over the filtered flat rows, true when the
// selection is non-empty and no row that "select all" would select is unselected. A row counts
// for select-all when row.getCanSelect() and, unless enableSubRowSelection === true, every
// ancestor allows sub-row selection (row.getCanSelectSubRows()).

const isSelected = (row: any, sel: Record<string, unknown>): boolean =>
  Object.prototype.hasOwnProperty.call(sel, row.id) && !!sel[row.id]

export const allRowsSelectedIn = (rows: any[], sel: Record<string, unknown> | null | undefined, table: any): boolean => {
  const s = sel || {}
  if (!rows.length || !Object.keys(s).length) return false
  const subRowsFree = !!(table && table.options && table.options.enableSubRowSelection === true)
  const ancestorsOk = new Map<string, boolean>()
  const ancestorsAllow = (row: any): boolean => {
    if (subRowsFree || row.parentId === undefined) return true
    const cached = ancestorsOk.get(row.parentId)
    if (cached !== undefined) return cached
    let ok = true
    let id = row.parentId
    while (id !== undefined) {
      const parent = table.getRow(id, true)
      if (!parent || !parent.getCanSelectSubRows()) { ok = false; break }
      id = parent.parentId
    }
    ancestorsOk.set(row.parentId, ok)
    return ok
  }
  for (const row of rows) {
    if (!isSelected(row, s) && row.getCanSelect() && ancestorsAllow(row)) return false
  }
  return true
}

// The header's "some selected" half, read against the same GIVEN rowSelection. Mirrors table-core
// 9's table_getIsSomeRowsSelected(): any key in the selection (getSelectedRowIds() is
// Object.keys(rowSelection), unfiltered). Reading the live state keeps the indeterminate mark
// from lingering after a clear-all while table-core's atom catches up.
export const someRowsSelectedIn = (sel: Record<string, unknown> | null | undefined): boolean =>
  !!sel && Object.keys(sel).length > 0

// D-07: select-all (the header box, the #selectAll toggle, the toggleAllRows verb) in `single`
// selection mode may only clear: selecting every row is not a single selection. `value`
// undefined means "toggle", which can select, so it is refused too.
export const selectAllAllowed = (mode: unknown, value: unknown): boolean => mode !== 'single' || value === false
