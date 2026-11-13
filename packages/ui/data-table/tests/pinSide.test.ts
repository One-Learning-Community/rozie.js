import { describe, expect, it, vi } from 'vitest'
import {
  makePinLegacyWarner,
  normalizePinningState,
  normalizePinSide,
  PIN_LEGACY_WARNING,
} from '../src/helpers/pinSide'

describe('pinSide', () => {
  it('normalizes legacy pin input', () => {
    const warn = vi.fn()
    expect(normalizePinSide('left', warn)).toBe('start')
    expect(normalizePinSide('right', warn)).toBe('end')
    expect(normalizePinSide('', warn)).toBe(false)
    expect(normalizePinningState({ left: ['a'] }, warn)).toEqual({ start: ['a'], end: [] })
    expect(normalizePinningState({ start: ['a'], end: ['b'] }, warn)).toEqual({ start: ['a'], end: ['b'] })
    expect(warn).toHaveBeenCalledTimes(3)
  })

  it('passes logical sides through and maps everything else to false, silently', () => {
    const warn = vi.fn()
    expect(normalizePinSide('start', warn)).toBe('start')
    expect(normalizePinSide('end', warn)).toBe('end')
    expect(normalizePinSide(false, warn)).toBe(false)
    expect(normalizePinSide(null, warn)).toBe(false)
    expect(normalizePinSide(undefined, warn)).toBe(false)
    expect(normalizePinSide('middle', warn)).toBe(false)
    expect(warn).not.toHaveBeenCalled()
  })

  it('fills missing arrays and keeps an already-logical state by reference', () => {
    const warn = vi.fn()
    expect(normalizePinningState(null, warn)).toEqual({ start: [], end: [] })
    expect(normalizePinningState({ end: ['z'] }, warn)).toEqual({ start: [], end: ['z'] })
    expect(normalizePinningState({ right: ['z'] }, warn)).toEqual({ start: [], end: ['z'] })
    const s = { start: ['a'], end: [] }
    expect(normalizePinningState(s, warn)).toBe(s)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('returns the same normalized object for the same partial or legacy input', () => {
    const warn = vi.fn()
    const legacy = { left: ['a'], right: ['b'] }
    const first = normalizePinningState(legacy, warn)
    expect(normalizePinningState(legacy, warn)).toBe(first)
    const partial = { start: ['a'] }
    expect(normalizePinningState(partial, warn)).toBe(normalizePinningState(partial, warn))
    // A different (replaced) input object is normalized afresh.
    const next = { left: ['c'] }
    expect(normalizePinningState(next, warn)).toEqual({ start: ['c'], end: [] })
    expect(normalizePinningState(next, warn)).not.toBe(first)
  })

  it('merges a mixed legacy + logical state without duplicates', () => {
    const warn = vi.fn()
    expect(normalizePinningState({ start: ['a'], left: ['a', 'b'], right: ['c'] }, warn)).toEqual({
      start: ['a', 'b'],
      end: ['c'],
    })
  })

  it('the instance warner logs once, and never in production', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const warn = makePinLegacyWarner({}, 'development')
      normalizePinSide('left', warn)
      normalizePinningState({ right: ['x'] }, warn)
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy).toHaveBeenCalledWith(PIN_LEGACY_WARNING)
      spy.mockClear()
      const prod = makePinLegacyWarner({}, 'production')
      normalizePinSide('left', prod)
      expect(spy).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })

  it('carries the exact deprecation text', () => {
    expect(PIN_LEGACY_WARNING).toBe(
      '[rozie-data-table] pinned side "left"/"right" is deprecated; use "start"/"end". It will stop working in 2.0.',
    )
  })
})
