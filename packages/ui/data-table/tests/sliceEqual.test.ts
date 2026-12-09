import { describe, expect, it } from 'vitest'
import { sliceEqual } from '../src/helpers/sliceEqual'

// S-7: "changed" for the sorting / columnFilters / globalFilter / grouping slices is structural,
// so an inline literal with the same contents on every parent render is not a change.
describe('sliceEqual', () => {
  it('equal sorting arrays of plain objects', () => {
    expect(sliceEqual([{ id: 'a', desc: false }], [{ id: 'a', desc: false }])).toBe(true)
  })
  it('a differing desc flag', () => {
    expect(sliceEqual([{ id: 'a', desc: false }], [{ id: 'a', desc: true }])).toBe(false)
  })
  it('empty arrays', () => {
    expect(sliceEqual([], [])).toBe(true)
  })
  it('empty objects', () => {
    expect(sliceEqual({}, {})).toBe(true)
  })
  it('column filter range values, one level into `value` arrays', () => {
    expect(sliceEqual([{ id: 'a', value: [1, 5] }], [{ id: 'a', value: [1, 5] }])).toBe(true)
    expect(sliceEqual([{ id: 'a', value: [1, 5] }], [{ id: 'a', value: [1, 6] }])).toBe(false)
  })
  it('null against an empty array', () => {
    expect(sliceEqual(null, [])).toBe(false)
  })
  it('arrays of different length or order', () => {
    expect(sliceEqual(['a', 'b'], ['a'])).toBe(false)
    expect(sliceEqual(['a', 'b'], ['b', 'a'])).toBe(false)
    expect(sliceEqual(['a', 'b'], ['a', 'b'])).toBe(true)
  })
  it('objects with different keys', () => {
    expect(sliceEqual({ a: true }, { b: true })).toBe(false)
    expect(sliceEqual({ a: true }, { a: true, b: true })).toBe(false)
    expect(sliceEqual({ 'region:North': true }, { 'region:North': true })).toBe(true)
  })
  it('primitives by Object.is', () => {
    expect(sliceEqual('x', 'x')).toBe(true)
    expect(sliceEqual('x', 'y')).toBe(false)
    expect(sliceEqual(true, {})).toBe(false)
    expect(sliceEqual(Number.NaN, Number.NaN)).toBe(true)
  })
})
