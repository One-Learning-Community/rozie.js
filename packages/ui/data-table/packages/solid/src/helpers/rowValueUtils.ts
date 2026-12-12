// rowValueUtils.ts — pure row-value helpers extracted from editCellLifecycle.rzts /
// editRowLifecycle.rzts (D-22, Phase 87 plan 87-01). Sigil-free, self-contained: no
// $props/$data/$emit/$computed/$onMount/$refs/$el/$expose/$watch, and no cross-partial
// host-symbol calls. Moved verbatim (bodies + explanatory comments intact) —
// behavior-neutral extraction, proven by dist-parity zero drift + the data-table VR gate.

// C-04: a dotted `field` ('address.city') is read DEEP by table-core (its accessorKey splits on
// '.'), so it must be written deep too — a flat `{ ['address.city']: v }` added a stray key and
// the cell kept showing the old value. getDeep mirrors table-core's read; setDeep returns a new
// record with the path set, cloning each object on the path (siblings stay by reference) and
// creating missing intermediate objects. A path without dots is a plain shallow set.
const getDeep = (record: any, path: any): any => {
  if (record == null) return undefined
  const key = String(path)
  if (key.indexOf('.') < 0) return record[key]
  const parts = key.split('.')
  let cur = record
  for (let i = 0; i < parts.length; i++) {
    if (cur == null) return undefined
    cur = cur[parts[i]]
  }
  return cur
}

const setDeep = (record: object, path: string, value: unknown): object => {
  const base: any = record || {}
  const key = String(path)
  if (key.indexOf('.') < 0) return { ...base, [key]: value }
  const parts = key.split('.')
  const out: any = { ...base }
  let cur = out
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i]
    const child = cur[k]
    const copy = child != null && typeof child === 'object' ? (Array.isArray(child) ? child.slice() : { ...child }) : {}
    cur[k] = copy
    cur = copy
  }
  cur[parts[parts.length - 1]] = value
  return out
}

// replaceRowValue: build a FRESH array with ONE row object replaced (the column's field
// set to the new value); the rest share by reference (the family immutable whole-array
// replace — in-place mutation is silently dropped on React/Solid/Angular/Lit). rowIndex
// is over currentData() (== the visible model order for the non-virtual, unsorted/
// unfiltered single-cell case; the row id is carried for the commit payload).
const replaceRowValue = (rows: any, rowIndex: any, field: any, value: any) => {
  const src = rows || []
  const out = []
  for (let i = 0; i < src.length; i++) {
    if (i === rowIndex) {
      // WR-03: own-property spread, NOT `for (const k in orig)` which walks the prototype chain
      // and would copy inherited enumerable props of typed/class-instance row objects.
      // C-04: setDeep — a dotted field writes deep (a plain field is the same shallow spread).
      out.push(setDeep(src[i] || {}, field, value))
    } else {
      out.push(src[i])
    }
  }
  return out
}

// replaceRowValues: like replaceRowValue but applies a MAP of field→value to ONE row object
// in a single fresh-array replace (req-6 — the whole-row commit is ONE write, not per cell).
const replaceRowValues = (rows: any, rowIndex: any, fieldValues: any) => {
  const src = rows || []
  const fv = fieldValues || {}
  const out = []
  for (let i = 0; i < src.length; i++) {
    if (i === rowIndex) {
      // WR-03: own-property spread (orig then the field→value map), NOT a `for..in`
      // prototype-walking copy. Spread copies own enumerable props only.
      // C-04: each field through setDeep so a dotted field writes deep.
      let rec: any = { ...(src[i] || {}) }
      for (const k of Object.keys(fv)) rec = setDeep(rec, k, fv[k])
      out.push(rec)
    } else {
      out.push(src[i])
    }
  }
  return out
}

// B23: the index of a committed row WITHIN a given (fresh) visible-model array, resolved by
// row IDENTITY. table-core's default getRowId is source-index-based, so a row's id is stable
// across a re-sort (only its VISIBLE position moves); a committed edit replaces the row object
// via a fresh spread (the `original` reference changes), so match by `id` FIRST, `original`
// only as a fallback. Returns -1 when the row filtered out of the view. PURE (the caller passes
// the FRESH row list — refreshRowModel's just-pulled `nextRows`, never the React-stale state).
const indexOfRowIn = (rows: any, rowOriginal: any, rowId: any) => {
  const list = rows || []
  for (let i = 0; i < list.length; i++) {
    const r = list[i]
    if (!r) continue
    if (rowId != null && r.id === rowId) return i
    if (rowOriginal != null && r.original === rowOriginal) return i
  }
  return -1
}

// G-14: two records hold the same own keys with the same values (Object.is), one level deep.
const shallowEqualRecord = (a: any, b: any): boolean => {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  for (let i = 0; i < ka.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(b, ka[i]) || !Object.is(a[ka[i]], b[ka[i]])) return false
  }
  return true
}

// 0.11.0 (F2): are two records the same DATA? Dates compare by getTime(), plain objects and
// arrays recursively, everything else (class instances, functions, Maps, primitives) by
// Object.is. Used to tell a refetch that returns what the table wrote — a JSON / structuredClone
// round-trip of plain data — from one that changed the record. Bounded: past MAX_DEPTH levels
// the answer is "not equal", which is the safe side (the open edit is cancelled).
// Fix round 2 (G5): the top-level record compares by its own enumerable keys whatever its
// prototype (0.10.2's shallow rule: `new Row(1)` equals `new Row(1)`); below it a non-plain object
// is still same-instance only. Every pair of objects is compared once: the answer is a pure AND
// over all pairs, so a pair already entered counts as equal — any unequal pair makes the whole
// answer false anyway. That makes shared substructure linear and cycles finite.
const MAX_DEPTH = 32
const isPlainObject = (v: any): boolean => {
  if (!v || typeof v !== 'object') return false
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}
const structurallyEqualAt = (a: any, b: any, depth: number, entered: WeakMap<object, WeakSet<object>>): boolean => {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && Object.is(a.getTime(), b.getTime())
  }
  const arr = Array.isArray(a)
  if (arr !== Array.isArray(b)) return false
  if (!arr && depth > 0 && !(isPlainObject(a) && isPlainObject(b))) return false
  if (depth >= MAX_DEPTH) return false
  let partners = entered.get(a)
  if (partners && partners.has(b)) return true
  if (!partners) {
    partners = new WeakSet()
    entered.set(a, partners)
  }
  partners.add(b)
  if (arr) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      if (!structurallyEqualAt(a[i], b[i], depth + 1, entered)) return false
    }
    return true
  }
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  for (let i = 0; i < ka.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(b, ka[i])) return false
    if (!structurallyEqualAt(a[ka[i]], b[ka[i]], depth + 1, entered)) return false
  }
  return true
}
const structurallyEqualRecord = (a: any, b: any): boolean => structurallyEqualAt(a, b, 0, new WeakMap())

export { shallowEqualRecord, structurallyEqualRecord, getDeep, setDeep, replaceRowValue, replaceRowValues, indexOfRowIn }
