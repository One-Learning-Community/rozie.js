import { describe, it, expect } from 'vitest'
import { setDeep, getDeep, replaceRowValue, replaceRowValues, structurallyEqualRecord } from '../src/helpers/rowValueUtils'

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

describe('structurallyEqualRecord (0.11.0 F2)', () => {
  it('treats a deep clone of plain data as equal: nested objects, arrays and Dates', () => {
    const a = { id: 1, name: 'x', when: new Date(2026, 0, 2), tags: ['p', 'q'], meta: { n: 1, deep: { k: [1, { z: 2 }] } } }
    expect(structurallyEqualRecord(a, structuredClone(a))).toBe(true)
    expect(structurallyEqualRecord(a, JSON.parse(JSON.stringify({ ...a, when: null })))).toBe(false)
  })
  it('sees a changed value anywhere in the record', () => {
    const a = { b: 'v', meta: { stamp: 1 }, when: new Date(1000) }
    expect(structurallyEqualRecord(a, { ...a, b: 'v ' })).toBe(false)
    expect(structurallyEqualRecord(a, { ...a, meta: { stamp: 2 } })).toBe(false)
    expect(structurallyEqualRecord(a, { ...a, when: new Date(1001) })).toBe(false)
    expect(structurallyEqualRecord(a, { ...a, extra: undefined })).toBe(false)
    expect(structurallyEqualRecord({ l: [1, 2] }, { l: [1, 2, 3] })).toBe(false)
    expect(structurallyEqualRecord({ l: [1, 2] }, { l: { 0: 1, 1: 2 } })).toBe(false)
  })
  it('compares everything else by Object.is', () => {
    expect(structurallyEqualRecord({ v: NaN }, { v: NaN })).toBe(true)
    expect(structurallyEqualRecord({ v: 0 }, { v: -0 })).toBe(false)
    const f = () => 1
    expect(structurallyEqualRecord({ f }, { f })).toBe(true)
    expect(structurallyEqualRecord({ f }, { f: () => 1 })).toBe(false)
    class Money { constructor(public n: number) {} }
    // A class instance is not plain data: same instance only.
    expect(structurallyEqualRecord({ m: new Money(1) }, { m: new Money(1) })).toBe(false)
    expect(structurallyEqualRecord(null, null)).toBe(true)
    expect(structurallyEqualRecord({ a: 1 }, null)).toBe(false)
  })
  it('is bounded and cycle-safe', () => {
    const a: any = { n: 1 }
    a.self = a
    const b: any = { n: 1 }
    b.self = b
    expect(() => structurallyEqualRecord(a, b)).not.toThrow()
    let deepA: any = { v: 1 }
    let deepB: any = { v: 1 }
    for (let i = 0; i < 200; i++) { deepA = { c: deepA }; deepB = { c: deepB } }
    // Past the depth bound the comparison answers "not equal" (the safe side), never throws.
    expect(() => structurallyEqualRecord(deepA, deepB)).not.toThrow()
    expect(structurallyEqualRecord(deepA, deepB)).toBe(false)
  })
})

describe('structurallyEqualRecord (0.11.0 fix round 2, G5)', () => {
  it('compares a top-level record by its own keys whatever its prototype (0.10.2 shallow rule)', () => {
    class Row { constructor(public id: number, public b: string) {} }
    expect(structurallyEqualRecord(new Row(1, 'x'), new Row(1, 'x'))).toBe(true)
    expect(structurallyEqualRecord(new Row(1, 'x'), new Row(1, 'y'))).toBe(false)
    class Money { constructor(public n: number) {} }
    // Below the top level a class instance is still not plain data: same instance only.
    expect(structurallyEqualRecord(new Row(1, 'x') as any, Object.assign(new Row(1, 'x'), {}))).toBe(true)
    const m = new Money(1)
    expect(structurallyEqualRecord({ m }, { m })).toBe(true)
    expect(structurallyEqualRecord({ m }, { m: new Money(1) })).toBe(false)
  })
  it('compares shared substructure once (a depth-25 diamond is fast)', () => {
    const diamond = (): any => {
      let d: any = { leaf: 1 }
      for (let i = 0; i < 25; i++) d = { l: d, r: d }
      return d
    }
    const a = diamond()
    const b = diamond()
    const t0 = performance.now()
    expect(structurallyEqualRecord(a, b)).toBe(true)
    expect(performance.now() - t0).toBeLessThan(200)
    // and an unequal leaf is still seen
    let c: any = { leaf: 2 }
    for (let i = 0; i < 25; i++) c = { l: c, r: c }
    expect(structurallyEqualRecord(a, c)).toBe(false)
  })
})

