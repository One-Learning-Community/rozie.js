import { describe, expect, it } from 'vitest'
import { Virtualizer } from '@tanstack/virtual-core'

// The row-commit observer (src/virtualization.rzts, onRowsCommitted) reads two virtual-core
// instance fields that are not part of its documented API: `scrollOffset` (the offset at the last
// scroll event) and `scrollAdjustments` (the corrections virtual-core has made since). Its guard
// reads `virtualizer.scrollAdjustments || 0`, so a rename in a 3.x release would turn the guard's
// reference into the last scroll event's offset without any error. This pins both fields: after a
// row above the offset is measured taller than its estimate, `scrollAdjustments` holds that
// correction.
describe('virtual-core private fields read by the row-commit observer', () => {
  it('scrollAdjustments is the correction made since the last scroll event, after a measured resize', () => {
    const scrolls: number[] = []
    let reportOffset: ((offset: number, isScrolling: boolean) => void) | null = null
    const scrollElement = {} as unknown as Element
    const v = new Virtualizer<Element, Element>({
      count: 100,
      estimateSize: () => 40,
      getScrollElement: () => scrollElement,
      // virtual-core's own elementScroll scrolls to offset + adjustments.
      scrollToFn: (offset: number, { adjustments = 0 }: { adjustments?: number }) => { scrolls.push(offset + adjustments) },
      observeElementRect: (_instance: unknown, cb: (rect: { width: number; height: number }) => void) => {
        cb({ width: 600, height: 400 })
        return () => {}
      },
      observeElementOffset: (_instance: unknown, cb: (offset: number, isScrolling: boolean) => void) => {
        reportOffset = cb
        return () => {}
      },
    })
    v._willUpdate()
    expect(reportOffset).not.toBeNull()
    // A scroll event: the offset 2,000 (row 50 at the top).
    reportOffset!(2000, false)
    expect(v.scrollOffset).toBe(2000)
    expect((v as unknown as { scrollAdjustments: unknown }).scrollAdjustments).toBe(0)

    // Row 3 (above the offset) measures 60, estimated 40: virtual-core corrects by 20.
    v.resizeItem(3, 60)
    const adjustments = (v as unknown as { scrollAdjustments: unknown }).scrollAdjustments
    expect(typeof adjustments).toBe('number')
    expect(adjustments).toBe(20)
    expect(scrolls[scrolls.length - 1]).toBe(2020)

    // The next scroll event resets it.
    reportOffset!(2020, false)
    expect((v as unknown as { scrollAdjustments: unknown }).scrollAdjustments).toBe(0)
  })
})
