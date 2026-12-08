// columnDefUtils.ts — pure column-def helpers extracted from columnBuilders.rzts
// (D-22, Phase 87 plan 87-01). Sigil-free, self-contained: no $props/$data/$emit/
// $computed/$onMount/$refs/$el/$expose/$watch, and no cross-partial host-symbol
// calls. Moved verbatim (bodies + explanatory comments intact) — behavior-neutral
// extraction, proven by dist-parity zero drift + the data-table VR gate.

// Prototype-safe id-keyed column resolution (T-48-PP): the `:columns` config array is
// applied FIRST (lower precedence), then the <Column> registry OVERRIDES by id (LWW).
// byId is a null-prototype object so a consumer column id of "__proto__"/"constructor"
// cannot pollute Object.prototype. Returns the table-core ColumnDef[]. (No per-column
// render callbacks — cells render via the single #cell/#header scoped slot on this
// component, dispatched by columnId; <Column> carries metadata only.)
const isSafeKey = (k: any) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype'

// wrapAggregationFn (phase 50 req-5, D-05, threat T-50-04): resolve a per-column
// aggregationFn straight onto the ColumnDef (no component-side switch — RESEARCH
// anti-pattern). A built-in NAME string ('sum'/'min'/'max'/'extent'/'mean'/'median'/
// 'unique'/'uniqueCount'/'count'/'first'/'last') passes through verbatim — table-core resolves it from its
// built-in `aggregationFns` map. A CUSTOM function `(columnId, leafRows, childRows) => any`
// is DEFENSIVELY WRAPPED (the runValidator precedent): a consumer fn runs per group, so a
// throw is coerced to `undefined` and can never crash getGroupedRowModel (DoS guard).
// Anything else → undefined (no aggregation; the cell renders as a placeholder).
// table-core 9 takes a custom aggregation as an AggregationFnDef `{ aggregate(ctx) }` (a bare
// function is not called). The public signature stays positional: the adapter passes
// ctx.rows (the group's leaf rows) and ctx.subRows (its direct child rows) — the same two
// arrays v8 passed.
const wrapAggregationFn = (fn: any) => {
  if (typeof fn === 'string') return fn
  if (typeof fn !== 'function') return undefined
  return {
    aggregate: (ctx: any) => {
      try {
        return fn(ctx.columnId, ctx.rows, ctx.subRows ?? [])
      } catch (err) {
        return undefined
      }
    },
  }
}

// ruleSignature: one string naming a column's aggregationFn, filterFn and sortingFn as the
// CONSUMER passed them — a built-in name verbatim, a custom function by its source text. Built
// from the raw spec, never from the built ColumnDef: the def holds wrapAggregationFn's wrapper
// and resolveFilterFn/resolveSortingFn's adapters, whose source is the same for every custom
// function. DataTable's columnSetSignature folds this in, so a changed rule re-runs table-core's
// sort / filter / grouping stages (which memoize on state, not on column defs). Source text is
// the same equivalence the <Column> registry uses (columnSpecsEquivalent): an inline arrow
// re-created every render is not a change, and a closure whose captured value changes while its
// source stays the same is not picked up either.
const ruleTag = (v: any): string => {
  if (typeof v === 'string') return 's:' + v
  if (typeof v === 'function') {
    try {
      return 'f:' + String(v)
    } catch (err) {
      return 'f:?'
    }
  }
  return ''
}
// A <Column> registers a custom filterFn/sortingFn as a stable trampoline (Column.rozie) and
// passes the consumer function's source alongside it as filterFnSource / sortingFnSource; a
// `:columns` config entry passes the consumer function itself.
// ruleParts: the three tags separately — [aggregationFn, filterFn, sortingFn].
const ruleParts = (spec: any): string[] => {
  if (!spec) return ['', '', '']
  const filterTag = spec.filterFnSource ? 'f:' + spec.filterFnSource : ruleTag(spec.filterFn)
  const sortingTag = spec.sortingFnSource ? 'f:' + spec.sortingFnSource : ruleTag(spec.sortingFn)
  // S-6: a custom aggregationFn is registered as a trampoline too, so its source rides along.
  const aggTag = spec.aggregationFnSource ? 'f:' + spec.aggregationFnSource : ruleTag(spec.aggregationFn)
  return [aggTag, filterTag, sortingTag]
}
const ruleSignature = (spec: any): string => {
  if (!spec) return ''
  return ruleParts(spec).join('\u0001')
}

// ruleSwapIsViewChange: whether a column's rule change counts as a VIEW change (DataTable's
// rulesChanged → release a held view, return to page 1). Only a rule the current view uses:
// a sortingFn while the column is sorted, a filterFn while the column has a filter value, an
// aggregationFn while grouping is active. Any other swap still re-runs the stages (through the
// column signature) but keeps the page and the held view. `prev` undefined = first sighting,
// never a change (the incremental <Column> registration at mount on React/Solid/Lit).
const hasFilterValue = (filters: any, columnId: string): boolean => {
  if (!Array.isArray(filters)) return false
  for (let i = 0; i < filters.length; i++) {
    const f = filters[i]
    if (f && String(f.id) === columnId) return f.value !== undefined && f.value !== null && f.value !== ''
  }
  return false
}
const isSortedBy = (sorting: any, columnId: string): boolean => {
  if (!Array.isArray(sorting)) return false
  for (let i = 0; i < sorting.length; i++) if (sorting[i] && String(sorting[i].id) === columnId) return true
  return false
}
const ruleSwapIsViewChange = (prev: string[] | undefined, next: string[], columnId: string, state: any): boolean => {
  if (!prev) return false
  const st = state || {}
  if (prev[0] !== next[0] && Array.isArray(st.grouping) && st.grouping.length > 0) return true
  if (prev[1] !== next[1] && hasFilterValue(st.columnFilters, columnId)) return true
  if (prev[2] !== next[2] && isSortedBy(st.sorting, columnId)) return true
  return false
}

// ── B1 (quick 260906-afh) — nested group leaf def index ─────────────────────────────
// LOOKUP-ONLY. This map is never fed to table-core (it does not replace/reshape the
// columnDefs() array table-core consumes for constructTable/setOptions — that stays
// byte-identical); it exists purely so `defFor(colId)` (columnChrome.rzts) can resolve
// a NESTED leaf's def (a `columns:` group child) in O(1), the same as a top-level leaf.
//
// collectNestedDefs: depth-first walk of a `columns` array (each entry may itself carry
// a nested `columns` array — 3+ levels deep is supported). Writes `out[String(d.id)] = d`
// ONLY when the id is ABSENT from `out` — first-write-wins so a caller can pre-seed `out`
// with the higher-precedence top-level defs and this pass only ever fills GAPS.
const collectNestedDefs = (list: any, out: any) => {
  if (!Array.isArray(list)) return
  for (const d of list) {
    if (!d || d.id == null) continue
    const id = String(d.id)
    if (!(id in out)) out[id] = d
    if (Array.isArray(d.columns)) collectNestedDefs(d.columns, out)
  }
}

// indexDefsById: builds a null-prototype `{ id: def }` map from a `columnDefs()`-shaped
// array in TWO passes. Pass 1 registers every TOP-LEVEL def unconditionally — so any id
// that already resolves at HEAD (a top-level leaf OR a top-level group's OWN id) keeps
// resolving to the EXACT SAME def, the byte-identical-lookup guarantee for every
// pre-existing caller. Pass 2 walks each top-level entry's `columns` (if any) via
// collectNestedDefs, so a nested leaf only fills a GAP — it can never shadow a
// same-named top-level id (top-level wins regardless of array order). Object.create(null)
// (T-AFH-01): a consumer column id of "__proto__"/"constructor" cannot pollute
// Object.prototype through this map — mirrors the existing `byId` T-48-PP guard in
// columnBuilders.rzts.
const indexDefsById = (defs: any): any => {
  const out = Object.create(null)
  if (!Array.isArray(defs)) return out
  for (const d of defs) {
    if (!d || d.id == null) continue
    out[String(d.id)] = d
  }
  for (const d of defs) {
    if (d && Array.isArray(d.columns)) collectNestedDefs(d.columns, out)
  }
  return out
}

// ── C5+C6 (quick 260906-cvo) — groupable-leaf collection for the #groupBar ──────────────
// C5: buildConfigDef's GROUP branch (columnBuilders.rzts) returns `{ id, header, columns }`
// with NO grouping key and no accessor, so the OLD `groupableColumns()` loop's
// opt-out skip never fired for a group column — it was wrongly OFFERED to
// the bar even though a group column can never produce a grouping value.
// C6: that same loop walked TOP-LEVEL `columnDefs()` entries only, so a genuinely groupable
// NESTED leaf (a `columns:` group child) was never offered at all.
//
// collectGroupableLeafDefs: a DEDICATED depth-first walk, NOT a reuse of `indexDefsById`.
// `indexDefsById` is a LOOKUP index — it deliberately registers group columns too (a group
// id must keep resolving for `defFor`), and its insertion order is all-top-level-first-then-
// nested, which would both offer group columns AND hand the group bar an order that does not
// match the rendered header order. This walk instead: recurses into a `columns:` array
// WITHOUT ever pushing the group entry itself (closes C5 — a group column has no accessor
// and cannot be a grouping target, so an explicit `disableGrouping: false` on a group entry is
// meaningless and is likewise never pushed); pushes every other (leaf) entry unless it opts
// out via `disableGrouping === true` (closes C6 — nested leaves are now reachable); walks in
// DECLARATION order, depth-first, matching the rendered header order.
const collectGroupableLeafDefs = (defs: any): any[] => {
  const out: any[] = []
  if (!Array.isArray(defs)) return out
  for (const d of defs) {
    if (!d) continue
    if (Array.isArray(d.columns)) {
      out.push(...collectGroupableLeafDefs(d.columns))
      continue
    }
    if (d.disableGrouping === true) continue
    out.push(d)
  }
  return out
}

// ── E-03: the `editor` union is FIVE built-ins (text, number, select, checkbox, date) plus the 'custom' gate ────────────────────
// `editorTypeOf` falls through to the plain text `<input>` for ANY unrecognised value, so a
// consumer writing `editor="date"` — a value the comparison page and the root README both
// advertised as a fifth built-in until the 260910 audit corrected them — got a text box with
// no error, no warning, and no hint that `EditorDate` is a DROP-IN reached through
// `editor="custom"` + an `#editor` fill. Same for any typo. The silent degradation was the
// defect; the docs half is already corrected.
//
// Pure and message-returning rather than warning in place, so the contract (which values are
// accepted, and what a rejected one is told) is unit-testable; `columnBuilders.rzts` owns the
// latch and the console.warn.
const EDITOR_KINDS = ['text', 'number', 'select', 'checkbox', 'date', 'custom'] as const
// The editor values the column builders accept. The public `DataTableEditorType`
// (helpers/publicTypes.ts) is held equal to it by tests/consumer-types/public-types-source.ts.
export type EditorKind = (typeof EDITOR_KINDS)[number]
const editorKindWarning = (id: any, editor: any): string | null => {
  if (editor == null) return null
  const kinds: readonly string[] = EDITOR_KINDS   // a string view of the literal list (widening)
  if (typeof editor === 'string' && kinds.indexOf(editor) !== -1) return null
  return (
    '[rozie-data-table] column "' + String(id) + '": editor="' + String(editor) + '" is not a ' +
    'built-in editor. The built-ins are text | number | select | checkbox | date; anything else ' +
    'needs editor="custom" plus an #editor slot fill. Falling back to the text input.'
  )
}


// ── C-09: is this column spec EQUIVALENT to the one already registered? ──────────────────
// `<Column>`'s re-register `$watch` keys on `$props.editorOptions`, `$props.aggregationFn` and
// `$props.validate` — all reference types. The documented wiring for them is an INLINE literal
// (`:editorOptions="[{ value: 'a' }, …]"`, `:validate="(v) => v !== ''"`), and an inline
// literal is a NEW identity on every consumer render. So the watch fired every render,
// `registerColumn` whole-object-replaced `$data.colReg`, the parent's re-feed watch keys on
// `$data.colReg`, the re-feed re-rendered the parent, and the next render produced a new
// identity again: not a slow path, a feedback loop.
//
// Equality is by VALUE, with functions compared on identity first and `toString()` second.
// Source-text comparison is the point rather than a shortcut: an inline arrow re-created each
// render has a different identity and identical source, which is exactly the case that has to
// stop churning, while a genuinely different validator has different source and still
// re-registers. Depth-bounded so a consumer object graph with a cycle cannot hang the compare.
const columnSpecsEquivalent = (a: any, b: any, depth?: number): boolean => {
  const d = typeof depth === 'number' ? depth : 0
  if (a === b) return true
  if (d > 4) return false
  const ta = typeof a
  const tb = typeof b
  if (ta !== tb) return false
  if (ta === 'function') {
    try {
      return String(a) === String(b)
    } catch (err) {
      return false
    }
  }
  if (ta === 'number') return a !== a && b !== b   // NaN === NaN, for this purpose
  if (a === null || b === null || ta !== 'object') return false
  const aArr = Array.isArray(a)
  if (aArr !== Array.isArray(b)) return false
  if (aArr) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!columnSpecsEquivalent(a[i], b[i], d + 1)) return false
    return true
  }
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  for (let i = 0; i < ka.length; i++) {
    const k = ka[i]
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false
    if (!columnSpecsEquivalent(a[k], b[k], d + 1)) return false
  }
  return true
}

// ── X-1: order registered <Column> children by where they sit in the document ────────────
// Each <Column> hands the registry its own hidden element. Two such elements may live in
// different trees: on Lit each one is inside its own <Column> element's shadow root. A node is
// lifted through shadow hosts (node, its root's host, that host's root's host, …) until both
// chains reach a common tree; the INNERMOST common tree is the one that decides, so columns
// nested together inside some other component's shadow root still compare by their own place.
// Nodes that share no tree (or are the same node) compare equal.
const DOCUMENT_POSITION_PRECEDING = 2
const DOCUMENT_POSITION_FOLLOWING = 4
const hostChain = (node: any): any[] => {
  const chain: any[] = []
  let cur = node
  while (cur && chain.length < 64) {
    chain.push(cur)
    const root = typeof cur.getRootNode === 'function' ? cur.getRootNode() : null
    cur = root && root !== cur && root.host ? root.host : null
  }
  return chain
}
const compareDocumentPosition = (a: any, b: any): number => {
  if (!a || !b || a === b) return 0
  const ca = hostChain(a)
  const cb = hostChain(b)
  for (const x of ca) {
    const rx = x.getRootNode()
    for (const y of cb) {
      if (y.getRootNode() !== rx) continue
      if (x === y || typeof x.compareDocumentPosition !== 'function') return 0
      const pos = x.compareDocumentPosition(y)
      if (pos & DOCUMENT_POSITION_FOLLOWING) return -1
      if (pos & DOCUMENT_POSITION_PRECEDING) return 1
      return 0
    }
  }
  return 0
}
// `ids` sorted by the document position of `anchors[id]`. Stable, so ids that compare equal (no
// anchor, or no common tree) keep their incoming (registration) order. Ids without an anchor go
// last. Returns the input array itself when there is nothing to reorder.
const orderByDocumentPosition = (ids: string[], anchors: any): string[] => {
  if (ids.length < 2) return ids
  const placed: string[] = []
  const unplaced: string[] = []
  for (const id of ids) (anchors && anchors[id] ? placed : unplaced).push(id)
  placed.sort((p, q) => compareDocumentPosition(anchors[p], anchors[q]))
  return placed.concat(unplaced)
}

export { isSafeKey, wrapAggregationFn, ruleSignature, ruleParts, ruleSwapIsViewChange, collectNestedDefs, indexDefsById, collectGroupableLeafDefs, EDITOR_KINDS, editorKindWarning, columnSpecsEquivalent, orderByDocumentPosition }


// ── Surface freeze §7: unknown-key guard for a column config entry / <Column> spec ───────
// Every key `buildConfigDef` (columnBuilders.rzts) reads from a `columns` config entry — the
// same keys `<Column>` exposes as props — plus the group-header `columns`. Only config entries
// are checked against it (a <Column> cannot carry an unknown key; its props are fixed). A key
// outside this set is almost always a typo (`feild`) that would otherwise be silently ignored. Later waves that add a column key MUST add it here too.
// Literal-typed, so the keys of the public `DataTableColumnConfig` union (helpers/publicTypes.ts,
// leaf and group members together) can be held equal to it by tests/consumer-types/public-types-source.ts.
export const KNOWN_COLUMN_KEYS = new Set([
  'id',
  'field',
  'header',
  'sortable',
  'filterable',
  'filterFn',
  'sortingFn',
  'pinned',
  'width',
  'minWidth',
  'maxWidth',
  'align',
  'disableResize',
  'disableHiding',
  'disablePinning',
  'disableGrouping',
  'aggregationFn',
  'editable',
  'editor',
  'editorOptions',
  'validate',
  'columns',
] as const)

// Surface freeze §10: a column's `align` and `minWidth` / `maxWidth`, as def fields. Shared by
// both def builders (config entry and <Column> spec) in columnBuilders.rzts, so the two forms
// build the same def. `align` ('start' | 'center' | 'end', anything else → '') is read by the
// header/body cell styles; minWidth / maxWidth (px numbers) become table-core's minSize /
// maxSize, which clamp getSize() — so the rendered width, pinned offsets, column windowing and
// a drag-resize all stay inside the bounds. A missing or non-positive bound is left OFF the def
// (spread), so table-core's own defaults apply.
const COLUMN_ALIGNS: ReadonlySet<string> = new Set(['start', 'center', 'end'])
const positivePx = (v: any): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
export const columnLayout = (spec: any): { align: '' | 'start' | 'center' | 'end'; minSize?: number; maxSize?: number } => {
  const align = spec && typeof spec.align === 'string' && COLUMN_ALIGNS.has(spec.align) ? spec.align : ''
  const out: { align: '' | 'start' | 'center' | 'end'; minSize?: number; maxSize?: number } = { align }
  const min = spec ? positivePx(spec.minWidth) : null
  const max = spec ? positivePx(spec.maxWidth) : null
  if (min != null) out.minSize = min
  if (max != null) out.maxSize = max
  return out
}

// Production check that survives both a bundler that replaces `process.env.NODE_ENV` and a
// bare browser where `process` does not exist (ReferenceError → treated as not-production).
// Module-scoped ambient so consumer tsc (no @types/node) accepts the bundler-replaced read.
declare const process: any
export const isProductionEnv = (): boolean => {
  try {
    return process.env.NODE_ENV === 'production'
  } catch (_e) {
    return false
  }
}

// Surface freeze §4: the per-column chrome opt-outs, normalised to booleans. Shared by both
// def builders (config entry and <Column> spec) in columnBuilders.rzts. UI-only — never mapped
// to table-core's enableResizing/enableHiding/enablePinning (column.toggleVisibility checks
// getCanHide(), so that would also block the toggleColumnVisibility verb).
export const chromeOptOuts = (spec: any): { disableResize: boolean; disableHiding: boolean; disablePinning: boolean } => ({
  disableResize: !!spec && spec.disableResize === true,
  disableHiding: !!spec && spec.disableHiding === true,
  disablePinning: !!spec && spec.disablePinning === true,
})

// Dev-only `console.warn` for unknown keys in one column entry; silent in production. `warned`
// latches per key so a column-set rebuild cannot flood the console. `env` is injectable for tests.
export const warnUnknownColumnKeys = (entry: any, warned: any, env?: string): void => {
  if (entry == null || typeof entry !== 'object') return
  if ((env !== undefined ? env === 'production' : isProductionEnv())) return
  const id = entry.id != null ? entry.id : entry.field != null ? entry.field : entry.header
  // A string-keyed view of the literal-typed set (a widening assignment, so `has` takes any key).
  const known: ReadonlySet<string> = KNOWN_COLUMN_KEYS
  for (const key of Object.keys(entry)) {
    if (known.has(key)) continue
    const latch = String(id) + '\u0000' + key
    if (warned[latch]) continue
    warned[latch] = true
    console.warn(
      '[rozie-data-table] column "' + String(id) + '": unknown column option "' + key +
        '" is ignored. Known options: ' + Array.from(KNOWN_COLUMN_KEYS).join(', ') + '.',
    )
  }
}

// Column `width`: a number or a plain px string (`120`, `'120px'`) is the column's size. Any other
// CSS length (`'12rem'`, `'20%'`, `'auto'`) has no px value when the column is built, so it is
// ignored and the column keeps its default width. Dev-only warning, latched per column and value
// so a column-set rebuild cannot flood the console; silent in production. `env` is injectable for
// tests. The px pattern matches parseWidthToSize in columnBuilders.rzts.
const PX_WIDTH = /^\d+(\.\d+)?(px)?$/i
export const warnColumnWidth = (id: any, width: any, warned: any, env?: string): void => {
  if (typeof width !== 'string') return
  const t = width.trim()
  if (t === '' || PX_WIDTH.test(t)) return
  if ((env !== undefined ? env === 'production' : isProductionEnv())) return
  const latch = String(id) + '\u0000' + t
  if (warned[latch]) return
  warned[latch] = true
  console.warn(
    '[rozie-data-table] column "' + String(id) + '": width "' + t + '" is ignored. A column width ' +
      'is a number of pixels or a px string such as "120px"; other CSS lengths are not supported.',
  )
}
