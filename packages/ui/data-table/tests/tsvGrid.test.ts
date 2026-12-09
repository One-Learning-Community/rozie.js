import { describe, expect, it } from 'vitest'
import { parseTsv, serializeTsv } from '../src/helpers/tsvGrid'

const roundTrip = (grid: string[][]) => parseTsv(serializeTsv(grid))

describe('serializeTsv / parseTsv round trip (G-03)', () => {
  it('a single empty cell', () => {
    expect(roundTrip([['']])).toEqual([['']])
  })

  it('a one-column range that ends in an empty cell', () => {
    expect(roundTrip([['a'], ['']])).toEqual([['a'], ['']])
  })

  it('cells holding a tab, a newline and a quote', () => {
    expect(roundTrip([['a\tb', 'c\nd', 'e"f']])).toEqual([['a\tb', 'c\nd', 'e"f']])
  })

  it('a 2x2 block', () => {
    expect(roundTrip([['a', 'b'], ['c', 'd']])).toEqual([['a', 'b'], ['c', 'd']])
  })

  it('a row of two empty cells', () => {
    expect(roundTrip([['', '']])).toEqual([['', '']])
  })
})

describe('serializeTsv output stays plain TSV', () => {
  it('a block whose last row is not a lone empty cell has no trailing newline', () => {
    expect(serializeTsv([['a', 'b'], ['c', 'd']])).toBe('a\tb\nc\td')
    expect(serializeTsv([['x']])).toBe('x')
  })
})

describe('parseTsv external input', () => {
  it('a trailing CRLF from Excel parses to one row', () => {
    expect(parseTsv('a\tb\r\n')).toEqual([['a', 'b']])
  })

  it('an empty clipboard is no rows', () => {
    expect(parseTsv('')).toEqual([])
  })
})
