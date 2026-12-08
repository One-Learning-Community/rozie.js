import { describe, expect, it } from 'vitest'
import { locateAbsRow } from '../src/helpers/indexMath'

// G-01: the page that holds an absolute row, and the row's index on that page, bounded by the
// total the table knows about (under `manual` that is `rowCount`, not the fed page).
describe('locateAbsRow', () => {
  it('finds a row on a later server page', () => {
    expect(locateAbsRow(25, 2, 10, 95)).toEqual({ page: 2, local: 5 })
  })

  it('clamps past the end to the last row of the last page', () => {
    expect(locateAbsRow(999, 0, 10, 95)).toEqual({ page: 9, local: 4 })
  })

  it('clamps a negative row to the first row', () => {
    expect(locateAbsRow(-3, 4, 10, 95)).toEqual({ page: 0, local: 0 })
  })

  it('returns the first row when the total is zero', () => {
    expect(locateAbsRow(7, 3, 10, 0)).toEqual({ page: 0, local: 0 })
  })

  it('treats a non-numeric row as row 0', () => {
    expect(locateAbsRow(Number.NaN, 1, 10, 95)).toEqual({ page: 0, local: 0 })
  })

  it('truncates a fractional row', () => {
    expect(locateAbsRow(12.9, 0, 10, 95)).toEqual({ page: 1, local: 2 })
  })
})
