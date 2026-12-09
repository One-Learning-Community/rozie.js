// numberDraft.ts — X-7, X-8, C-03, C-10. Sigil-free and self-contained (vendored into each leaf).
//
// A number cell editor holds its draft as TEXT. A native `<input type="number">` reads back `''`
// for the partial input a user passes through on the way to a number (`-`, `.`, `1e`), so a
// type-to-edit seed of `-` was lost (`-5` committed 5) and, on targets that write the bound value
// back, an open editor could not take a sign or exponent at all. The draft is now plain text and
// this function decides at commit time.
//
//   ''  (or whitespace)          → { ok: true, value: null }   the cell is cleared
//   a complete decimal number    → { ok: true, value: n }      '-5', '.5', '1e3', '+7', '2.'
//   anything else                → { ok: false }               the edit is cancelled, no write
//
// Deliberately strict: no hex, no `Infinity`, no thousands separators — `Number()` accepts the
// first two and `''`, none of which is something a user typing a number means.

export type NumberDraft = { ok: true; value: number | null } | { ok: false }

const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/

export const parseNumberDraft = (text: string): NumberDraft => {
  const s = String(text == null ? '' : text).trim()
  if (s === '') return { ok: true, value: null }
  if (!DECIMAL.test(s)) return { ok: false }
  const n = Number(s)
  return Number.isFinite(n) ? { ok: true, value: n } : { ok: false }
}

// A paste or fill SOURCE value bound for a number column. A fill carries the source cell's raw
// value, so besides text it can be a number, a boolean, a Date or an object. null and '' are a
// clear; text must parse (parseNumberDraft); a finite number passes (NaN and ±Infinity do not); anything else is invalid, and the
// cell keeps its value.
export const numberSourceInvalid = (raw: unknown): boolean => {
  if (raw == null) return false
  if (typeof raw === 'number') return !Number.isFinite(raw)
  return typeof raw === 'string' ? !parseNumberDraft(raw).ok : true
}
