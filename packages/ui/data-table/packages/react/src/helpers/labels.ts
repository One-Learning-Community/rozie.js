// labels.ts — the table's built-in text (surface freeze §5). Pure, sigil-free.
import { isProductionEnv } from './columnDefUtils'
//
// DEFAULT_LABELS is the English text the table renders on its own. The public type is
// `DataTableLabels` (declared in DataTable.rozie's <types> block so every leaf exports it); this
// module stays structurally identical to it. Static strings are strings; anything that carries a
// number or a name is a function so a translation can change the word order.

// The verb a clipboard/fill write reports: `paste` (Ctrl+V), `cut` (Ctrl+X), `clear` (Delete on
// a range), `fill` (dragging the fill handle) and `update` (a range fill: one value written down
// the column from Ctrl/Cmd+Enter in an editor, `commit(value, { toRange: true })`, or Space on a
// checkbox cell with a range selected).
type CellsChangedOp = 'paste' | 'cut' | 'clear' | 'fill' | 'update'

const OP_VERB: Record<CellsChangedOp, string> = {
  paste: 'pasted',
  cut: 'cut',
  clear: 'cleared',
  fill: 'filled',
  update: 'updated',
}
const opVerb = (op: CellsChangedOp): string => OP_VERB[op] || OP_VERB.paste

const DEFAULT_LABELS = {
  search: 'Search table',
  columns: 'Columns',
  toggleColumns: 'Toggle columns',
  columnOptions: (label: string): string => 'Column options for ' + label,
  pinStart: 'Pin left',
  pinEnd: 'Pin right',
  unpin: 'Unpin',
  hideColumn: 'Hide column',
  resizeColumn: (label: string): string => 'Resize ' + label,
  filterColumn: (label: string): string => 'Filter ' + label,
  selectRow: 'Select row',
  selectAllRows: 'Select all rows',
  expandRow: 'Expand row',
  collapseRow: 'Collapse row',
  expandGroup: 'Expand group',
  collapseGroup: 'Collapse group',
  pagination: 'Pagination',
  prev: 'Prev',
  next: 'Next',
  rowsPerPage: 'Rows per page',
  pageStatus: (page: number, pageCount: number): string => 'Page ' + page + ' of ' + pageCount,
  sorted: (label: string, desc: boolean): string => 'Sorted by ' + label + ', ' + (desc ? 'descending' : 'ascending'),
  sortCleared: 'Sorting cleared',
  filterResults: (count: number): string => count + ' results',
  cellsChanged: (applied: number, total: number, op: CellsChangedOp): string =>
    applied + ' of ' + total + ' cells ' + opVerb(op),
  noCellsChanged: (total: number, op: CellsChangedOp): string =>
    'No cells ' + opVerb(op) + ' — ' + total + ' cells were invalid or read-only',
  invalidValue: 'Invalid value',
  rangeSelected: (rows: number, cols: number): string => {
    if (rows === 1 && cols === 1) return '1 cell selected'
    const rowPart = rows + (rows === 1 ? ' row' : ' rows')
    const colPart = cols + (cols === 1 ? ' column' : ' columns')
    return rowPart + ' by ' + colPart + ' selected, ' + (rows * cols) + ' cells'
  },
  empty: 'No rows',
  groupBy: (label: string): string => 'Group by ' + label,
  activeGrouping: 'Active grouping',
  groupDropHint: 'Drag columns here to group',
  groupToken: (label: string, position: number, count: number): string =>
    label + ' grouping, position ' + position + ' of ' + count + '. Alt+Arrow to reorder, Delete to remove.',
  removeGrouping: (label: string): string => 'Remove ' + label + ' grouping',
  clearGrouping: 'Clear',
  filterAll: 'All',
  rangeMin: (label: string): string => label + ' min',
  rangeMax: (label: string): string => label + ' max',
  loading: 'Loading…',
}

type ResolvedLabels = typeof DEFAULT_LABELS

// Non-enumerable marker on every object resolveLabels returns.
const RESOLVED = Symbol('rozie-data-table-resolved-labels')

// Dev-only warnings, latched per key (and per reason) so a re-render cannot flood the console.
const warnedLabels: Record<string, boolean> = Object.create(null)
const warnLabel = (key: string, reason: string, latch: string): void => {
  if (isProductionEnv()) return
  if (warnedLabels[latch]) return
  warnedLabels[latch] = true
  console.warn('[rozie-data-table] labels.' + key + ' ' + reason + '; the English default is used.')
}

// Wrap a consumer label function: a throw or a non-string return falls back to the English
// default for that call (with one dev warning per key and reason), so a broken translation can
// never abort a render or an announcement.
const guardLabelFn = (key: string, fn: (...args: any[]) => any, fallback: (...args: any[]) => string) =>
  (...args: any[]): string => {
    let out: any
    try {
      out = fn(...args)
    } catch (err) {
      warnLabel(key, 'threw (' + String(err) + ')', key + '\u0000throw')
      return fallback(...args)
    }
    if (typeof out === 'string') return out
    warnLabel(key, 'returned ' + (out === null ? 'null' : typeof out) + ' instead of a string', key + '\u0000return')
    return fallback(...args)
  }

// Merge a consumer's partial `labels` over the defaults. A key that is missing, `null` or
// `undefined` keeps the English default silently. A value whose type differs from the default's
// (a string where a function is expected, or the reverse) also keeps the default, with a dev
// warning. Consumer functions are wrapped by guardLabelFn. Unknown keys are dropped. Returns a
// fresh object (never the defaults, never the input) so a caller cannot mutate either.
const resolveLabels = (partial: any): ResolvedLabels => {
  // An object this function already produced is returned as-is, so a drop-in handed the table's
  // merged `labels` does not wrap every consumer function a second time.
  if (partial != null && typeof partial === 'object' && partial[RESOLVED] === true) return partial as ResolvedLabels
  const out: any = {}
  const src = partial != null && typeof partial === 'object' ? partial : null
  for (const key of Object.keys(DEFAULT_LABELS)) {
    const def = (DEFAULT_LABELS as any)[key]
    const v = src ? src[key] : undefined
    if (v == null) { out[key] = def; continue }
    if (typeof v !== typeof def) {
      warnLabel(key, 'should be a ' + typeof def + ' but is a ' + typeof v, key + '\u0000type')
      out[key] = def
      continue
    }
    out[key] = typeof def === 'function' ? guardLabelFn(key, v, def) : v
  }
  Object.defineProperty(out, RESOLVED, { value: true })
  return out as ResolvedLabels
}

// The label keys, in a fixed order (labelsFor compares a consumer object key by key).
const LABEL_KEYS: string[] = Object.keys(DEFAULT_LABELS)

// A per-instance resolver. Call it on every read with the current `labels` input: it reads the
// input AND each label key of it every time (so a render tracks the prop and its keys on every
// target: a swapped object, or on Vue/Svelte/Solid a key mutated in place on a reactive object,
// takes effect on the next render without a remount), and rebuilds the merged object only when
// the identity or any key's value changed since the last call. A resolved object passes through.
const createLabelsResolver = (): ((input: any) => ResolvedLabels) => {
  let lastInput: any = undefined
  let lastValues: any[] = []
  let lastResolved: ResolvedLabels | null = null
  return (input: any): ResolvedLabels => {
    if (input != null && typeof input === 'object' && input[RESOLVED] === true) return input as ResolvedLabels
    const src = input != null && typeof input === 'object' ? input : null
    let changed = lastResolved === null || input !== lastInput
    const values: any[] = []
    for (let i = 0; i < LABEL_KEYS.length; i++) {
      const v = src ? src[LABEL_KEYS[i]] : undefined
      values.push(v)
      if (!changed && v !== lastValues[i]) changed = true
    }
    if (changed) {
      lastInput = input
      lastValues = values
      lastResolved = resolveLabels(input)
    }
    return lastResolved as ResolvedLabels
  }
}

export { DEFAULT_LABELS, LABEL_KEYS, resolveLabels, createLabelsResolver }
export type { CellsChangedOp, ResolvedLabels }
