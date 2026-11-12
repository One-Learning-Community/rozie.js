// pageSizeOptions.ts — the rows-per-page option list (surface freeze §4). Pure, sigil-free.

const DEFAULT_PAGE_SIZE_OPTIONS: number[] = [10, 25, 50, 100]

// The options the rows-per-page select renders: the consumer's `pageSizeOptions` (positive
// integers only, de-duplicated) or the defaults when none is usable. When the current page
// size is not in the list it is inserted, so the select can always show the live value; the
// result is sorted ascending. Never mutates `options`.
const pageSizeOptionsWith = (options: any, current: any): number[] => {
  const out: number[] = []
  const src = Array.isArray(options) ? options : []
  for (const v of src) {
    if (typeof v === 'number' && Number.isInteger(v) && v > 0 && out.indexOf(v) < 0) out.push(v)
  }
  if (!out.length) for (const v of DEFAULT_PAGE_SIZE_OPTIONS) out.push(v)
  if (typeof current === 'number' && Number.isInteger(current) && current > 0 && out.indexOf(current) < 0) out.push(current)
  out.sort((a, b) => a - b)
  return out
}

export { DEFAULT_PAGE_SIZE_OPTIONS, pageSizeOptionsWith }
