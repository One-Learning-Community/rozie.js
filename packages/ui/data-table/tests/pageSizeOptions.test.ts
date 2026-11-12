import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PAGE_SIZE_OPTIONS, pageSizeOptionsWith, warnUnusablePageSizeOptions } from '../src/helpers/pageSizeOptions';

// Surface freeze §4: the rows-per-page select is driven by `pageSizeOptions`. When the
// current page size is not one of the options it is inserted, so the select can show it.
describe('pageSizeOptionsWith', () => {
  it('defaults to 10, 25, 50, 100', () => {
    expect(DEFAULT_PAGE_SIZE_OPTIONS).toEqual([10, 25, 50, 100]);
    expect(pageSizeOptionsWith(undefined, 10)).toEqual([10, 25, 50, 100]);
    expect(pageSizeOptionsWith(null, 25)).toEqual([10, 25, 50, 100]);
  });

  it('returns the given options when they include the current size', () => {
    expect(pageSizeOptionsWith([5, 20], 5)).toEqual([5, 20]);
  });

  it('inserts a missing current size and sorts ascending', () => {
    expect(pageSizeOptionsWith([5, 20], 10)).toEqual([5, 10, 20]);
    expect(pageSizeOptionsWith([50, 20], 7)).toEqual([7, 20, 50]);
  });

  it('drops invalid entries and duplicates, and does not mutate the input', () => {
    const input = [20, 5, 5, 0, -3, Number.NaN, 2.5];
    expect(pageSizeOptionsWith(input, 5)).toEqual([5, 20]);
    expect(input).toEqual([20, 5, 5, 0, -3, Number.NaN, 2.5]);
  });

  it('falls back to the defaults when no usable option is given', () => {
    expect(pageSizeOptionsWith([], 10)).toEqual([10, 25, 50, 100]);
  });
});

describe('warnUnusablePageSizeOptions', () => {
  afterEach(() => vi.restoreAllMocks());

  it('warns once per unusable entry in development', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const warned = Object.create(null);
    warnUnusablePageSizeOptions([5, 0, 'x', 2.5, 20], warned, 'development');
    warnUnusablePageSizeOptions([5, 0, 'x', 2.5, 20], warned, 'development');
    expect(warn).toHaveBeenCalledTimes(3);
    expect(String(warn.mock.calls[0][0])).toContain('pageSizeOptions entry 0 is ignored');
  });

  it('is silent for usable entries, for no prop, and in production', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnUnusablePageSizeOptions([10, 25], Object.create(null), 'development');
    warnUnusablePageSizeOptions(undefined, Object.create(null), 'development');
    warnUnusablePageSizeOptions([0, -1], Object.create(null), 'production');
    expect(warn).not.toHaveBeenCalled();
  });
});
