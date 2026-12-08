// rangeFill.ts — which cells a range fill and a fill-handle drag write. Pure, sigil-free.
//
// A range fill (Ctrl/Cmd+Enter in an editor, or Space on a checkbox range) writes one value
// down the ACTIVE cell's column for every row the range covers. Other columns of a
// multi-column range are left alone: one typed value rarely makes sense in several columns.
// With no range, or an active cell outside it, the fill is the active cell alone (size 1).

import { tileIndex } from './tsvGrid'

export interface FillRange { r0: number; r1: number; c0: number; c1: number }
export interface FillTargets { top: number; bottom: number; col: number; size: number }
export interface FillCell { r: number; c: number }
export interface FillWrite { r: number; c: number; value: unknown }

const rangeFillTargets = (range: FillRange | null, activeRow: number, activeCol: number): FillTargets => {
  const single = { top: activeRow, bottom: activeRow, col: activeCol, size: 1 }
  if (!range) return single
  const top = Math.min(range.r0, range.r1)
  const bottom = Math.max(range.r0, range.r1)
  const left = Math.min(range.c0, range.c1)
  const right = Math.max(range.c0, range.c1)
  if (activeCol < left || activeCol > right || activeRow < top || activeRow > bottom) return single
  return { top, bottom, col: activeCol, size: bottom - top + 1 }
}

// fillDragBox(src, end): the rectangle a fill-handle drag covers — the source box grown to
// reach the cell the drag ended on.
const fillDragBox = (src: FillRange, end: FillCell): FillRange => ({
  r0: Math.min(src.r0, end.r),
  r1: Math.max(src.r1, end.r),
  c0: Math.min(src.c0, end.c),
  c1: Math.max(src.c1, end.c),
})

// G-16: the range corners to paint while (and after) a fill-handle drag reaches `end`. The
// painted rectangle is the source box plus the filled cells: the anchor is the source corner
// opposite the drag direction and the focus is the far corner of the grown box. Painting
// `anchor..end` instead (the old behaviour) dropped part of the source on an up or left drag.
const fillDragCorners = (src: FillRange, end: FillCell): { anchor: FillCell; focus: FillCell } => {
  const box = fillDragBox(src, end)
  const up = end.r < src.r0
  const left = end.c < src.c0
  return {
    anchor: { r: up ? box.r1 : box.r0, c: left ? box.c1 : box.c0 },
    focus: { r: up ? box.r0 : box.r1, c: left ? box.c0 : box.c1 },
  }
}

// B-03: the writes a fill-handle drag makes. Every cell of the grown box OUTSIDE the source
// box copies the source cell in its own column (and row, when the source spans rows), tiled
// across the source. The value is the source's RAW value (a number stays a number, an object
// stays the same reference); the source cells themselves are never written.
const fillPlan = (src: FillRange, end: FillCell, valueAt: (r: number, c: number) => unknown): { box: FillRange; writes: FillWrite[] } => {
  const box = fillDragBox(src, end)
  const writes: FillWrite[] = []
  for (let r = box.r0; r <= box.r1; r++) {
    for (let c = box.c0; c <= box.c1; c++) {
      if (r >= src.r0 && r <= src.r1 && c >= src.c0 && c <= src.c1) continue
      writes.push({ r, c, value: valueAt(tileIndex(r, src.r0, src.r1), tileIndex(c, src.c0, src.c1)) })
    }
  }
  return { box, writes }
}

export { rangeFillTargets, fillDragBox, fillDragCorners, fillPlan }
