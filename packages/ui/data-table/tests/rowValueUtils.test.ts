import { describe, it, expect } from 'vitest'
import { setDeep, getDeep, replaceRowValue, replaceRowValues } from '../src/helpers/rowValueUtils'

describe('setDeep (C-04)', () => {
  it('sets a dotted path without mutating the input, cloning each object on the path', () => {
    const input = { a: { b: 1, c: 2 }, d: 3 }
    const result: any = setDeep(input, 'a.b', 9)
    expect(result).toEqual({ a: { b: 9, c: 2 }, d: 3 })
    expect(input).toEqual({ a: { b: 1, c: 2 }, d: 3 })
    expect(result).not.toBe(input)
    expect(result.a).not.toBe(input.a)
  })

  it('leaves siblings by reference', () => {
    const sib = { x: 1 }
    const input = { a: { b: 1 }, s: sib }
    const result: any = setDeep(input, 'a.b', 2)
    expect(result.s).toBe(sib)
  })

  it('creates missing intermediate objects', () => {
    expect(setDeep({ id: 1 }, 'address.city.name', 'Oslo')).toEqual({ id: 1, address: { city: { name: 'Oslo' } } })
    expect(setDeep({ a: null }, 'a.b', 1)).toEqual({ a: { b: 1 } })
  })

  it('a path without dots is a shallow set', () => {
    const input = { a: 1, b: { c: 1 } }
    const result: any = setDeep(input, 'a', 5)
    expect(result).toEqual({ a: 5, b: { c: 1 } })
    expect(result.b).toBe(input.b)
  })
})

describe('getDeep', () => {
  it('reads dotted and plain paths', () => {
    expect(getDeep({ a: { b: 7 } }, 'a.b')).toBe(7)
    expect(getDeep({ a: 1 }, 'a')).toBe(1)
    expect(getDeep({ a: null }, 'a.b')).toBeUndefined()
    expect(getDeep(null, 'a')).toBeUndefined()
  })
})

describe('replaceRowValue / replaceRowValues write deep', () => {
  it('replaceRowValue writes a dotted field deep, with no flat key', () => {
    const rows = [{ id: 1, address: { city: 'Oslo', zip: '1' } }, { id: 2 }]
    const out: any = replaceRowValue(rows, 0, 'address.city', 'Bergen')
    expect(out[0]).toEqual({ id: 1, address: { city: 'Bergen', zip: '1' } })
    expect(Object.keys(out[0])).not.toContain('address.city')
    expect(out[1]).toBe(rows[1])
    expect(rows[0].address.city).toBe('Oslo')
  })

  it('replaceRowValues writes each field, deep where dotted', () => {
    const rows = [{ id: 1, name: 'a', address: { city: 'Oslo' } }]
    const out: any = replaceRowValues(rows, 0, { name: 'b', 'address.city': 'Bergen' })
    expect(out[0]).toEqual({ id: 1, name: 'b', address: { city: 'Bergen' } })
  })
})

import { matchOption, selectCommitValue, selectShownValue } from '../src/helpers/selectOption'

describe('select option helpers (G-12, C-11)', () => {
  const opts = [{ value: 1, label: 'One' }, { value: 2, label: 'Two' }]
  it('maps the DOM string back to the option value', () => {
    expect(selectCommitValue(opts, '2')).toBe(2)
    expect(matchOption(opts, 2)?.label).toBe('Two')
  })
  it('a value not among the options commits the first option', () => {
    expect(selectCommitValue(opts, null)).toBe(1)
    expect(selectCommitValue(opts, 'zzz')).toBe(1)
    expect(selectShownValue(opts, null)).toBe('1')
  })
  it('no options leaves the value alone', () => {
    expect(selectCommitValue([], 'x')).toBe('x')
  })
})
