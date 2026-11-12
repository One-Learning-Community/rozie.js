// rowClass.ts — the `rowClass` prop (1.0 surface freeze §10). Pure and sigil-free so the
// contract is unit-testable; filterPaginationRowChrome.rzts decides WHICH rows call it (record
// rows only) and with which index (absolute).
import { isProductionEnv } from './columnDefUtils'

// Normalise the consumer's return value to one space-separated class string, so the template
// binds a plain string on all six targets. Accepts a string, an array (nested arrays and
// objects inside it are normalised too), or an object whose truthy values name the classes.
// Anything else (undefined, null, false, a number, a function) adds nothing.
export const normalizeRowClass = (value: any, depth = 0): string => {
  if (value == null || depth > 8) return ''
  if (typeof value === 'string') return value.trim().split(/\s+/).filter(Boolean).join(' ')
  if (Array.isArray(value)) {
    const out: string[] = []
    for (const v of value) {
      const c = normalizeRowClass(v, depth + 1)
      if (c) out.push(c)
    }
    return out.join(' ')
  }
  if (typeof value === 'object') {
    const out: string[] = []
    for (const k of Object.keys(value)) {
      if (value[k]) {
        const c = normalizeRowClass(k, depth + 1)
        if (c) out.push(c)
      }
    }
    return out.join(' ')
  }
  return ''
}

// One dev warning per page load, not per row: a throwing rowClass runs for every row on every
// render, and a flood would bury the message.
let warnedThrow = false
const warnRowClassThrew = (err: any): void => {
  if (isProductionEnv() || warnedThrow) return
  warnedThrow = true
  console.warn('[rozie-data-table] rowClass threw (' + String(err) + '); the row gets no extra class.')
}

// Call the consumer's rowClass and return the class string. A missing function, a throw or an
// unusable return value all give '' — a broken rowClass never aborts a render.
export const callRowClass = (fn: any, row: any, index: number): string => {
  if (typeof fn !== 'function') return ''
  let out: any
  try {
    out = fn(row, index)
  } catch (err) {
    warnRowClassThrew(err)
    return ''
  }
  return normalizeRowClass(out)
}
