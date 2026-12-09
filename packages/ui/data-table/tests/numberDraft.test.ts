/**
 * numberDraft.test.ts — X-7, X-8, C-03, C-10 (data-table 0.10.x patch, Task 7).
 *
 * A number cell holds its draft as TEXT while editing, so the partial input a user passes
 * through on the way to a number (`-`, `.`, `1e`) survives. `parseNumberDraft` decides at commit
 * time: an empty draft clears the cell, a complete number commits it, anything else is not a
 * number and the edit is cancelled (no write).
 */
import { describe, it, expect } from 'vitest';
import { parseNumberDraft, numberSourceInvalid } from '../src/helpers/numberDraft';

describe('parseNumberDraft', () => {
  it('an empty draft clears the cell', () => {
    expect(parseNumberDraft('')).toEqual({ ok: true, value: null });
    expect(parseNumberDraft('   ')).toEqual({ ok: true, value: null });
  });

  it('reads negative, decimal and exponent numbers', () => {
    expect(parseNumberDraft('-5')).toEqual({ ok: true, value: -5 });
    expect(parseNumberDraft('.5')).toEqual({ ok: true, value: 0.5 });
    expect(parseNumberDraft('1e3')).toEqual({ ok: true, value: 1000 });
    expect(parseNumberDraft('12')).toEqual({ ok: true, value: 12 });
    expect(parseNumberDraft('-0.25')).toEqual({ ok: true, value: -0.25 });
    expect(parseNumberDraft('+7')).toEqual({ ok: true, value: 7 });
    expect(parseNumberDraft('2.')).toEqual({ ok: true, value: 2 });
    expect(parseNumberDraft('1E-2')).toEqual({ ok: true, value: 0.01 });
    expect(parseNumberDraft(' 42 ')).toEqual({ ok: true, value: 42 });
  });

  it('partial or non-numeric text is not a number', () => {
    for (const s of ['-', '.', 'e', '1e', 'abc', '5-', '-.', '1e+', '0x10', 'Infinity', '1,5', '1 2']) {
      expect(parseNumberDraft(s)).toEqual({ ok: false });
    }
  });
});

describe('numberSourceInvalid (a paste or fill source for a number column)', () => {
  it('a finite number, empty text, number text and null are accepted', () => {
    for (const v of [0, -5, 0.5, 1e3, '', '  ', '42', '-0.25', null, undefined]) {
      expect(numberSourceInvalid(v)).toBe(false);
    }
  });

  it('NaN and the infinities are invalid, like the other rejected sources', () => {
    for (const v of [NaN, Infinity, -Infinity]) {
      expect(numberSourceInvalid(v)).toBe(true);
    }
  });

  it('booleans, Dates, objects and non-number text are invalid', () => {
    for (const v of [true, false, new Date(0), { a: 1 }, [1], 'abc', 'NaN', 'Infinity']) {
      expect(numberSourceInvalid(v)).toBe(true);
    }
  });
});
