import { describe, expect, it } from 'vitest'
import { rangeFillTargets, fillPlan, fillDragCorners } from '../src/helpers/rangeFill'

describe('rangeFillTargets', () => {
  it('targets the active cell alone when there is no range', () => {
    expect(rangeFillTargets(null, 2, 1)).toEqual({ top: 2, bottom: 2, col: 1, size: 1 })
  })

  it('targets every range row in the active column', () => {
    expect(rangeFillTargets({ r0: 0, r1: 3, c0: 1, c1: 1 }, 3, 1)).toEqual({ top: 0, bottom: 3, col: 1, size: 4 })
  })

  it('normalizes reversed corners', () => {
    expect(rangeFillTargets({ r0: 4, r1: 1, c0: 2, c1: 2 }, 1, 2)).toEqual({ top: 1, bottom: 4, col: 2, size: 4 })
  })

  it('fills only the active column of a multi-column range', () => {
    expect(rangeFillTargets({ r0: 0, r1: 2, c0: 1, c1: 3 }, 2, 2)).toEqual({ top: 0, bottom: 2, col: 2, size: 3 })
  })

  it('falls back to the active cell when it lies outside the range', () => {
    expect(rangeFillTargets({ r0: 0, r1: 2, c0: 1, c1: 1 }, 5, 4)).toEqual({ top: 5, bottom: 5, col: 4, size: 1 })
    expect(rangeFillTargets({ r0: 0, r1: 2, c0: 1, c1: 1 }, 1, 4)).toEqual({ top: 1, bottom: 1, col: 4, size: 1 })
  })
})

describe('fillPlan (B-03)', () => {
  const obj = { k: 1 }
  // Source row 0: a number, a boolean and an object; every other row holds something else.
  const grid: unknown[][] = [
    [5, false, obj],
    [1, true, { k: 2 }],
    [2, true, { k: 3 }],
    [3, true, { k: 4 }],
  ]
  const valueAt = (r: number, c: number) => grid[r][c]

  it('a 1x1 source dragged down 3 rows makes 3 writes, none to the source, each the raw value', () => {
    const { writes } = fillPlan({ r0: 0, r1: 0, c0: 0, c1: 0 }, { r: 3, c: 0 }, valueAt)
    expect(writes).toHaveLength(3)
    expect(writes.some((w) => w.r === 0 && w.c === 0)).toBe(false)
    expect(writes.map((w) => [w.r, w.c])).toEqual([[1, 0], [2, 0], [3, 0]])
    for (const w of writes) expect(w.value).toBe(5)
  })

  it('keeps a boolean false and the same object reference', () => {
    const flag = fillPlan({ r0: 0, r1: 0, c0: 1, c1: 1 }, { r: 3, c: 1 }, valueAt).writes
    expect(flag.map((w) => w.value)).toEqual([false, false, false])
    const objs = fillPlan({ r0: 0, r1: 0, c0: 2, c1: 2 }, { r: 3, c: 2 }, valueAt).writes
    expect(objs).toHaveLength(3)
    for (const w of objs) expect(w.value).toBe(obj)
  })

  it('a multi-row source dragged up tiles from the source and skips every source cell', () => {
    const { box, writes } = fillPlan({ r0: 2, r1: 3, c0: 0, c1: 0 }, { r: 0, c: 0 }, valueAt)
    expect(box).toEqual({ r0: 0, r1: 3, c0: 0, c1: 0 })
    expect(writes).toEqual([{ r: 0, c: 0, value: 2 }, { r: 1, c: 0, value: 3 }])
  })

  it('a drag that stays inside the source writes nothing', () => {
    expect(fillPlan({ r0: 0, r1: 2, c0: 0, c1: 1 }, { r: 1, c: 1 }, valueAt).writes).toEqual([])
  })
})

describe('fillDragCorners (G-16)', () => {
  it('down: anchor at the source top-left, focus at the end row', () => {
    expect(fillDragCorners({ r0: 1, r1: 1, c0: 2, c1: 2 }, { r: 4, c: 2 })).toEqual({ anchor: { r: 1, c: 2 }, focus: { r: 4, c: 2 } })
  })

  it('up from a two-row source: the painted box keeps the whole source', () => {
    expect(fillDragCorners({ r0: 3, r1: 4, c0: 1, c1: 1 }, { r: 1, c: 1 })).toEqual({ anchor: { r: 4, c: 1 }, focus: { r: 1, c: 1 } })
  })

  it('left from a two-column source', () => {
    expect(fillDragCorners({ r0: 0, r1: 0, c0: 2, c1: 3 }, { r: 0, c: 0 })).toEqual({ anchor: { r: 0, c: 3 }, focus: { r: 0, c: 0 } })
  })
})
