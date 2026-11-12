/**
 * rowClass.test.ts — 1.0 surface freeze §10, the `rowClass` prop.
 *
 * helpers/rowClass.ts turns the consumer's return value (string | string[] |
 * Record<string, boolean> | undefined) into one class string, and keeps a throwing function
 * from aborting a render. Which rows call it (record rows only) and the absolute index are
 * covered by the basics VR spec ×6.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { callRowClass, normalizeRowClass } from '../src/helpers/rowClass';

describe('normalizeRowClass', () => {
  it('passes a string through, collapsing whitespace', () => {
    expect(normalizeRowClass('is-late')).toBe('is-late');
    expect(normalizeRowClass('  a   b ')).toBe('a b');
  });

  it('joins an array, skipping empty entries and normalising nested values', () => {
    expect(normalizeRowClass(['a', '', undefined, 'b'])).toBe('a b');
    expect(normalizeRowClass(['a', ['b', { c: true, d: false }]])).toBe('a b c');
  });

  it('keeps the keys of an object whose values are truthy', () => {
    expect(normalizeRowClass({ 'is-late': true, 'is-done': false, x: 1, y: 0 })).toBe('is-late x');
  });

  it('adds nothing for undefined, null, false, numbers and functions', () => {
    for (const v of [undefined, null, false, 0, 3, () => 'a']) expect(normalizeRowClass(v)).toBe('');
  });
});

describe('callRowClass', () => {
  afterEach(() => vi.restoreAllMocks());

  it('calls the function with the row and the index', () => {
    const fn = vi.fn(() => 'r');
    const row = { id: 1 };
    expect(callRowClass(fn, row, 7)).toBe('r');
    expect(fn).toHaveBeenCalledWith(row, 7);
  });

  it('returns "" without a function', () => {
    expect(callRowClass(null, {}, 0)).toBe('');
    expect(callRowClass('is-late', {}, 0)).toBe('');
  });

  it('a throw adds no class and warns once', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const boom = () => { throw new Error('boom'); };
    expect(callRowClass(boom, {}, 0)).toBe('');
    expect(callRowClass(boom, {}, 1)).toBe('');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0][0])).toContain('rowClass threw');
  });
});

describe('the template binds rowClassFor on record rows of both bodies', () => {
  it('both body <tr>s pass an absolute index', () => {
    const src = readFileSync(new URL('../src/DataTable.rozie', import.meta.url), 'utf8');
    expect(src).toContain('rowClassFor(wr.row, wr.vi.index)');
    expect(src).toContain('rowClassFor(row)]');
    const chrome = readFileSync(new URL('../src/filterPaginationRowChrome.rzts', import.meta.url), 'utf8');
    expect(chrome).toContain('absIndex != null ? absIndex : absRowIndexOf(row)');
  });
});
