// labels.ts — the table's built-in text (surface freeze §5). Pure, sigil-free.
import { isProductionEnv } from './columnDefUtils'
//
// DEFAULT_LABELS is the English text the table renders on its own. The public type
// `DataTableLabels` is declared below and re-exported by DataTable.rozie's <types> block (so every
// leaf exports it) and Picked by the drop-ins' label types. DEFAULT_LABELS must stay exactly that
// shape: tests/consumer-types/labels-source.ts asserts ResolvedLabels ≡ DataTableLabels. Static
// strings are strings; anything that carries a number or a name is a function so a translation
// can change the word order.

// The verb a clipboard/fill write reports: `paste` (Ctrl+V), `cut` (Ctrl+X), `clear` (Delete on
// a range), `fill` (dragging the fill handle) and `update` (a range fill: one value written down
// the column from Ctrl/Cmd+Enter in an editor, `commit(value, { toRange: true })`, or Space on a
// checkbox cell with a range selected).
type CellsChangedOp = DataTableCellsChangedOp

/** The write a `cellsChanged` / `noCellsChanged` announcement reports: `paste` (Ctrl+V), `cut` (Ctrl+X), `clear` (Delete on a range), `fill` (dragging the fill handle) or `update` (a range fill: Ctrl/Cmd+Enter from an editor, `commit(value, { toRange: true })`, or Space on a checkbox cell with a range). */
type DataTableCellsChangedOp = 'paste' | 'cut' | 'clear' | 'fill' | 'update'
/** Every piece of text the table renders on its own. Pass any subset as the `labels` prop; missing keys keep the English default. Static text is a string; text with a number or a name is a function, so a translation can change the word order. */
interface DataTableLabels {
  /** Search box `aria-label`. Default `Search table`. */
  search: string
  /** Columns menu button. Default `Columns`. */
  columns: string
  /** Columns menu `aria-label`. Default `Toggle columns`. */
  toggleColumns: string
  /** Header ⋯ button `aria-label`. Default `Column options for {label}`. */
  columnOptions: (label: string) => string
  /** Header menu item that pins a column to the start. Default `Pin left`. */
  pinStart: string
  /** Header menu item that pins a column to the end. Default `Pin right`. */
  pinEnd: string
  /** Header menu item. Default `Unpin`. */
  unpin: string
  /** Header menu item. Default `Hide column`. */
  hideColumn: string
  /** Resize handle `aria-label`. Default `Resize {label}`. */
  resizeColumn: (label: string) => string
  /** Header filter input `aria-label`. Default `Filter {label}`. */
  filterColumn: (label: string) => string
  /** Row checkbox `aria-label`. Default `Select row`. */
  selectRow: string
  /** Header checkbox `aria-label`. Default `Select all rows`. */
  selectAllRows: string
  /** Row expander `aria-label` (collapsed). Default `Expand row`. */
  expandRow: string
  /** Row expander `aria-label` (expanded). Default `Collapse row`. */
  collapseRow: string
  /** Group row toggle `aria-label` (collapsed). Default `Expand group`. */
  expandGroup: string
  /** Group row toggle `aria-label` (expanded). Default `Collapse group`. */
  collapseGroup: string
  /** Pager `aria-label`. Default `Pagination`. */
  pagination: string
  /** Previous-page button. Default `Prev`. */
  prev: string
  /** Next-page button. Default `Next`. */
  next: string
  /** Rows-per-page select `aria-label`. Default `Rows per page`. */
  rowsPerPage: string
  /** Pager status; `page` is 1-based. Default `Page {page} of {pageCount}`. */
  pageStatus: (page: number, pageCount: number) => string
  /** Announced after a sort. Default `Sorted by {label}, ascending` / `descending`. */
  sorted: (label: string, desc: boolean) => string
  /** Announced when sorting is cleared. Default `Sorting cleared`. */
  sortCleared: string
  /** Announced after a filter or search change. Default `{count} results`. */
  filterResults: (count: number) => string
  /** Announced after a paste, cut, clear, fill or column update. Default `{applied} of {total} cells pasted` (`cut`, `cleared`, `filled`, `updated`). */
  cellsChanged: (applied: number, total: number, op: DataTableCellsChangedOp) => string
  /** Announced when no cell could be written. Default `No cells pasted — {total} cells were invalid or read-only` (`1 cell was` for one). */
  noCellsChanged: (total: number, op: DataTableCellsChangedOp) => string
  /** Validation message when a validator throws or returns a non-string rejection. Default `Invalid value`. */
  invalidValue: string
  /** Announced when the cell range changes. Default `1 cell selected` / `{rows} rows by {cols} columns selected, {rows*cols} cells`. */
  rangeSelected: (rows: number, cols: number) => string
  /** Empty-table text. Default `No rows`. */
  empty: string
  /** GroupBar column chip `aria-label`. Default `Group by {label}`. */
  groupBy: (label: string) => string
  /** GroupBar active-grouping region `aria-label`. Default `Active grouping`. */
  activeGrouping: string
  /** GroupBar empty drop zone. Default `Drag columns here to group`. */
  groupDropHint: string
  /** GroupBar token `aria-label`. Default `{label} grouping, position {position} of {count}. Alt+Arrow to reorder, Delete to remove.` */
  groupToken: (label: string, position: number, count: number) => string
  /** GroupBar token remove button `aria-label`. Default `Remove {label} grouping`. */
  removeGrouping: (label: string) => string
  /** GroupBar clear button. Default `Clear`. */
  clearGrouping: string
  /** FilterSelect empty option. Default `All`. */
  filterAll: string
  /** FilterNumberRange minimum input `aria-label`. Default `{label} min`. */
  rangeMin: (label: string) => string
  /** FilterNumberRange maximum input `aria-label`. Default `{label} max`. */
  rangeMax: (label: string) => string
  /** Loading text. Default `Loading…`. */
  loading: string
}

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
  filterResults: (count: number): string => count + (count === 1 ? ' result' : ' results'),
  cellsChanged: (applied: number, total: number, op: CellsChangedOp): string =>
    applied + ' of ' + total + ' cells ' + opVerb(op),
  noCellsChanged: (total: number, op: CellsChangedOp): string =>
    'No cells ' + opVerb(op) + ' — ' + total + (total === 1 ? ' cell was' : ' cells were') + ' invalid or read-only',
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
// fresh, frozen object (never the defaults, never the input) so a caller cannot mutate either.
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
  // Frozen (dev and prod): the object is cached and handed to every slot scope and drop-in, so an
  // in-place write would silently change the text for every other reader. Frozen, a write throws
  // in strict-mode code instead. Nothing here writes to a resolved object after this point.
  return Object.freeze(out) as ResolvedLabels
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
export type { CellsChangedOp, DataTableCellsChangedOp, DataTableLabels, ResolvedLabels }
