// sliceEqual.ts — structural equality for the table-state slices DataTable compares to decide
// whether a slice "changed" (S-7). Sigil-free, self-contained, no @tanstack/table-core import.
//
// The slices are tiny: sorting ([{ id, desc }]), columnFilters ([{ id, value }]), globalFilter
// (a string), grouping (string[]) and expanded ({ [rowId]: true } or `true`). A consumer who
// writes one inline in a template (a fresh literal on every parent render) hands the table a new
// reference each time with the same contents; comparing references read that as a sort / filter
// change and reset the page. So:
//   - arrays: same length, elements equal pairwise (plain-object elements compared as below);
//   - plain objects: same own enumerable keys, values compared with Object.is — except a `value`
//     array (a column filter's range), compared one level deep element by element;
//   - everything else: Object.is.

const isPlainObject = (v: unknown): v is Record<string, unknown> => {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}

const shallowArrayEqual = (a: unknown[], b: unknown[]): boolean => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false
  return true
}

const objectEqual = (a: Record<string, unknown>, b: Record<string, unknown>): boolean => {
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return false
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false
    const va = a[k]
    const vb = b[k]
    if (Object.is(va, vb)) continue
    if (k === 'value' && Array.isArray(va) && Array.isArray(vb) && shallowArrayEqual(va, vb)) continue
    return false
  }
  return true
}

export const sliceEqual = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      const x = a[i]
      const y = b[i]
      if (Object.is(x, y)) continue
      if (isPlainObject(x) && isPlainObject(y) && objectEqual(x, y)) continue
      return false
    }
    return true
  }
  if (isPlainObject(a) && isPlainObject(b)) return objectEqual(a, b)
  return false
}
