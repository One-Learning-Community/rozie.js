// pageSizeOptions.ts — the rows-per-page option list (surface freeze §4). Pure, sigil-free.
import { isProductionEnv } from './columnDefUtils'

const DEFAULT_PAGE_SIZE_OPTIONS: number[] = [10, 25, 50, 100]

// The options the rows-per-page select renders: the consumer's `pageSizeOptions` (positive
// integers only, de-duplicated) or the defaults when none is usable. When the current page
// size is not in the list it is inserted, so the select can always show the live value; the
// result is sorted ascending. Never mutates `options`.
const isUsableSize = (v: any): boolean => typeof v === 'number' && Number.isInteger(v) && v > 0

const pageSizeOptionsWith = (options: any, current: any): number[] => {
  const out: number[] = []
  const src = Array.isArray(options) ? options : []
  for (const v of src) {
    if (isUsableSize(v) && out.indexOf(v) < 0) out.push(v)
  }
  if (!out.length) for (const v of DEFAULT_PAGE_SIZE_OPTIONS) out.push(v)
  if (typeof current === 'number' && Number.isInteger(current) && current > 0 && out.indexOf(current) < 0) out.push(current)
  out.sort((a, b) => a - b)
  return out
}

// Dev-only `console.warn` (same production guard as the unknown-column-key warning) for
// `pageSizeOptions` entries that are not positive whole numbers — they are dropped. `warned`
// latches per entry so a re-render cannot flood the console. `env` is injectable for tests.
const warnUnusablePageSizeOptions = (options: any, warned: any, env?: string): void => {
  if (env !== undefined ? env === 'production' : isProductionEnv()) return
  if (options == null) return
  const list = Array.isArray(options) ? options : [options]
  for (const v of list) {
    if (isUsableSize(v)) continue
    const latch = typeof v + ':' + String(v)
    if (warned[latch]) continue
    warned[latch] = true
    console.warn(
      '[rozie-data-table] pageSizeOptions entry ' + String(v) +
        ' is ignored: each option must be a positive whole number.',
    )
  }
}

export { DEFAULT_PAGE_SIZE_OPTIONS, pageSizeOptionsWith, warnUnusablePageSizeOptions }
