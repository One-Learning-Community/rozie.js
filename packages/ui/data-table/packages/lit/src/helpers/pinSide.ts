// Logical column pinning (table-core 9): a column pins to the inline `'start'` or `'end'` edge,
// which flips with the writing direction. The pre-1.0 physical names `'left'` / `'right'` are
// still accepted as INPUT (`pinned`, `pinColumn`, a bound `columnPinning` object) and mapped
// to `'start'` / `'end'` with one dev-only warning per table instance. Removed in 2.0.
import { isProductionEnv } from './columnDefUtils'

export type PinSide = 'start' | 'end'
export type ColumnPinningState = { start: string[]; end: string[] }

export const PIN_LEGACY_WARNING =
  '[rozie-data-table] pinned side "left"/"right" is deprecated; use "start"/"end". It will stop working in 2.0.'

// One warner per table instance: `warned` is the instance's latch holder (the same idiom as
// warnUnknownColumnKeys), so however many legacy inputs a table sees it logs once. Silent in
// production. `env` is injectable for tests.
export const makePinLegacyWarner = (warned: any, env?: string): ((msg: string) => void) => (msg: string) => {
  if ((env !== undefined ? env === 'production' : isProductionEnv())) return
  if (warned.pinLegacy) return
  warned.pinLegacy = true
  console.warn(msg)
}

// `'left'` → `'start'` and `'right'` → `'end'`, each reported through `warn`; `'start'` /
// `'end'` pass through; anything else (`''`, `false`, `null`, unknown strings) is unpinned.
export const normalizePinSide = (side: unknown, warn?: (msg: string) => void): PinSide | false => {
  if (side === 'start' || side === 'end') return side
  if (side === 'left' || side === 'right') {
    if (warn) warn(PIN_LEGACY_WARNING)
    return side === 'left' ? 'start' : 'end'
  }
  return false
}

const ids = (v: unknown): string[] => (Array.isArray(v) ? v : [])
const union = (a: string[], b: string[]): string[] => {
  if (!b.length) return a
  const out = a.slice()
  for (const id of b) if (!out.includes(id)) out.push(id)
  return out
}

// Accepts `{ start, end }`, partials, or the legacy `{ left, right }` (reported through
// `warn`) and always returns both arrays. A state that is already `{ start: [], end: [] }`
// with no legacy keys comes back BY REFERENCE; any other object input is normalized once and
// the result cached on the input's identity, so a bound partial or legacy value read on every
// re-feed yields the same object and does not defeat table-core's memos. (State values are
// replaced, never mutated in place, so identity is the right key.)
const normalized = new WeakMap<object, ColumnPinningState>()
export const normalizePinningState = (s: unknown, warn?: (msg: string) => void): ColumnPinningState => {
  const o: any = s != null && typeof s === 'object' ? s : {}
  const hasLegacy = o.left !== undefined || o.right !== undefined
  if (!hasLegacy && Array.isArray(o.start) && Array.isArray(o.end)) return o as ColumnPinningState
  if (hasLegacy && warn) warn(PIN_LEGACY_WARNING)
  const cached = o === s ? normalized.get(o) : undefined
  if (cached) return cached
  const out = { start: union(ids(o.start), ids(o.left)), end: union(ids(o.end), ids(o.right)) }
  if (o === s) normalized.set(o, out)
  return out
}
