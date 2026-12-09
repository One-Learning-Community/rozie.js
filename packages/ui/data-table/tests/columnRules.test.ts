import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  KNOWN_COLUMN_KEYS,
  warnUnknownColumnKeys,
  collectGroupableLeafDefs,
  chromeOptOuts,
  warnColumnWidth,
  ruleParts,
  ruleSwapIsViewChange,
} from '../src/helpers/columnDefUtils'
import {
  constructTable,
  createFilteredRowModel,
  createSortedRowModel,
  filterFns,
  sortFns,
} from '@tanstack/table-core'
import { buildTableFeatures } from '../src/helpers/tableFeatures'
import {
  FILTER_FN_NAMES,
  SORTING_FN_NAMES,
  resolveFilterFn,
  resolveSortingFn,
  columnRuleKeys,
} from '../src/helpers/columnRuleUtils'

const data = [
  { id: 1, grades: [40, 41], t: 'b' },
  { id: 2, grades: [] as number[], t: 'a' },
  { id: 3, grades: [41], t: 'c' },
]

function build(columns: any[], state: any = {}) {
  const table: any = constructTable({
    features: buildTableFeatures({ filtered: createFilteredRowModel(), sorted: createSortedRowModel() }),
    data,
    columns,
    state,
    renderFallbackValue: null,
  } as any)
  return table
}

const filteredIds = (columns: any[], columnFilters: any[]) =>
  build(columns, { columnFilters }).getFilteredRowModel().rows.map((r) => r.id)

const sortedRows = (columns: any[], sorting: any[]) =>
  build(columns, { sorting }).getSortedRowModel().rows

describe('columnRuleUtils', () => {
  it('name lists match table-core', () => {
    expect([...FILTER_FN_NAMES].sort()).toEqual(Object.keys(filterFns).sort())
    expect([...SORTING_FN_NAMES].sort()).toEqual(Object.keys(sortFns).sort())
  })

  it('emits the v9 ColumnDef key sortFn for the public sortingFn', () => {
    const keys: any = columnRuleKeys({ sortingFn: 'text' }, 't')
    expect(keys).toEqual({ sortFn: 'text' })
    expect('sortingFn' in keys).toBe(false)
  })

  it('null leaves no key', () => {
    expect(columnRuleKeys({ filterFn: null, sortingFn: null }, 'g')).toEqual({})
    expect('filterFn' in columnRuleKeys({}, 'g')).toBe(false)
  })

  it('column without filterFn still filters', () => {
    const cols = [{ id: 't', accessorKey: 't', ...columnRuleKeys({}, 't') }]
    expect(filteredIds(cols, [{ id: 't', value: 'a' }])).toEqual(['1'])
  })

  it('column without sortingFn still sorts', () => {
    const cols = [{ id: 't', accessorKey: 't', ...columnRuleKeys({}, 't') }]
    const rows = sortedRows(cols, [{ id: 't', desc: false }])
    expect(rows.map((r) => r.original.t)).toEqual(['a', 'b', 'c'])
  })

  it('built-in name', () => {
    const cols = [
      { id: 'grades', accessorKey: 'grades', ...columnRuleKeys({ filterFn: 'arrIncludesSome' }, 'grades') },
    ]
    expect(filteredIds(cols, [{ id: 'grades', value: [40] }])).toEqual(['0'])
  })

  it('unknown name falls back to auto and warns once', () => {
    const warn = vi.fn()
    expect(resolveFilterFn('nope', 'g', warn)).toBe('auto')
    expect(resolveFilterFn('nope', 'g', warn)).toBe('auto')
    expect(warn).toHaveBeenCalledTimes(1)
    const warnS = vi.fn()
    expect(resolveSortingFn('nope', 'g', warnS)).toBe('auto')
    expect(warnS).toHaveBeenCalledTimes(1)
  })

  it('custom filter gets value, filterValue, original', () => {
    const fn = (v: any, f: any) => (f === '__empty' ? !v?.length : v?.some((id: number) => f.includes(id)))
    const cols = [{ id: 'grades', accessorKey: 'grades', ...columnRuleKeys({ filterFn: fn }, 'grades') }]
    expect(filteredIds(cols, [{ id: 'grades', value: '__empty' }])).toEqual(['1'])
    const seen = vi.fn(() => true)
    const cols2 = [{ id: 't', accessorKey: 't', ...columnRuleKeys({ filterFn: seen }, 't') }]
    filteredIds(cols2, [{ id: 't', value: 'zz' }])
    expect(seen).toHaveBeenCalledWith('b', 'zz', data[0])
  })

  it('throwing filter passes', () => {
    const cols = [
      {
        id: 't',
        accessorKey: 't',
        ...columnRuleKeys({ filterFn: () => { throw new Error('x') } }, 't'),
      },
    ]
    expect(filteredIds(cols, [{ id: 't', value: 'a' }])).toHaveLength(3)
  })

  it('custom sort and throwing sort', () => {
    const cols = [
      {
        id: 'grades',
        accessorKey: 'grades',
        ...columnRuleKeys({ sortingFn: (a: any, b: any) => a.length - b.length }, 'grades'),
      },
    ]
    const rows = sortedRows(cols, [{ id: 'grades', desc: false }])
    expect(rows.map((r) => r.original.grades.length)).toEqual([0, 1, 2])

    const bad = [
      {
        id: 'grades',
        accessorKey: 'grades',
        ...columnRuleKeys({ sortingFn: () => { throw new Error('x') } }, 'grades'),
      },
    ]
    expect(() => sortedRows(bad, [{ id: 'grades', desc: false }])).not.toThrow()
    expect(sortedRows(bad, [{ id: 'grades', desc: false }])).toHaveLength(3)
  })

  it('autoRemove and resolveFilterValue survive', () => {
    const fn: any = () => true
    fn.autoRemove = () => false
    fn.resolveFilterValue = (v: any) => v
    const adapter: any = resolveFilterFn(fn, 'g')
    expect(adapter.autoRemove).toBe(fn.autoRemove)
    expect(adapter.resolveFilterValue).toBe(fn.resolveFilterValue)
  })
})

// ── Task 5 (surface freeze §7): column option cleanup ───────────────────────────────────
describe('disableGrouping (config entry and <Column> spec share one key)', () => {
  it('a column with disableGrouping: true is dropped from the groupable list; {} stays groupable', () => {
    const on = { id: 'a', disableGrouping: true };
    const off = { id: 'b' };
    expect(collectGroupableLeafDefs([on, off])).toEqual([off]);
  });

  it('every <Column> prop is a known config key, so the two forms accept the same options', () => {
    const src = readFileSync(new URL('../src/Column.rozie', import.meta.url), 'utf8');
    const propsBlock = src.slice(src.indexOf('<props>'), src.indexOf('</props>'));
    const names = [...propsBlock.matchAll(/^ {2}([a-zA-Z]+):\s*\{/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(10);
    for (const n of names) expect(KNOWN_COLUMN_KEYS.has(n), n).toBe(true);
    expect(names).toContain('disableGrouping');
    expect(names).not.toContain('groupable');
    expect(names).not.toContain('expandable');
  });

  it('expandable and groupable are no longer known keys', () => {
    expect(KNOWN_COLUMN_KEYS.has('expandable')).toBe(false);
    expect(KNOWN_COLUMN_KEYS.has('groupable')).toBe(false);
    expect(KNOWN_COLUMN_KEYS.has('disableGrouping')).toBe(true);
  });

  it('the config-only and builder-read keys are all listed', () => {
    for (const k of ['columns', 'editorOptions', 'validate', 'aggregationFn', 'filterFn', 'sortingFn', 'editable', 'editor', 'pinned', 'width']) {
      expect(KNOWN_COLUMN_KEYS.has(k), k).toBe(true);
    }
  });
});

describe('warnUnknownColumnKeys', () => {
  afterEach(() => vi.restoreAllMocks());

  it('warns once, naming the unknown key, outside production', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const warned = Object.create(null);
    warnUnknownColumnKeys({ field: 'x', feild: 'x' }, warned, 'development');
    warnUnknownColumnKeys({ field: 'x', feild: 'x' }, warned, 'development');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0][0])).toContain('feild');
  });

  it('is silent in production', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnUnknownColumnKeys({ feild: 'x' }, Object.create(null), 'production');
    expect(spy).not.toHaveBeenCalled();
  });

  it('is silent for a fully-known entry and warns for the removed `expandable`', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnUnknownColumnKeys({ id: 'a', field: 'a', sortable: true, disableGrouping: true }, Object.create(null), 'development');
    expect(spy).not.toHaveBeenCalled();
    warnUnknownColumnKeys({ field: 'a', expandable: true }, Object.create(null), 'development');
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('warnUnknownColumnKeys (real environment path)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('warns with no injected env under vitest (NODE_ENV is not production)', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnUnknownColumnKeys({ field: 'x', feild: 'x' }, Object.create(null));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('names a group entry by its header when it has no id or field', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnUnknownColumnKeys({ header: 'Details', columns: [], bogus: 1 }, Object.create(null), 'development');
    expect(spy).toHaveBeenCalledTimes(1);
    const msg = String(spy.mock.calls[0][0]);
    expect(msg).toContain('"Details"');
    expect(msg).not.toContain('undefined');
  });
});

// ── Task 8 (surface freeze §4): per-column chrome opt-outs ──────────────────────────────
describe('per-column chrome opt-outs', () => {
  it('disableResize, disableHiding and disablePinning are known keys and <Column> props', () => {
    const src = readFileSync(new URL('../src/Column.rozie', import.meta.url), 'utf8');
    const propsBlock = src.slice(src.indexOf('<props>'), src.indexOf('</props>'));
    const names = [...propsBlock.matchAll(/^ {2}([a-zA-Z]+):\s*\{/gm)].map((m) => m[1]);
    for (const k of ['disableResize', 'disableHiding', 'disablePinning']) {
      expect(KNOWN_COLUMN_KEYS.has(k), k).toBe(true);
      expect(names, k).toContain(k);
    }
  });
});

// Behavioural: chromeOptOuts is the one seam both def builders (config entry and <Column>
// spec) spread onto the built def (columnBuilders.rzts cannot be imported here: it reads
// $props/$data). The template's columnCanResize/Hide/Pin read exactly these def fields.
describe('chromeOptOuts (the def fields the header/Columns menus read)', () => {
  it('carries each flag set to true onto the def', () => {
    expect(chromeOptOuts({ id: 'a', disableResize: true, disableHiding: true, disablePinning: true }))
      .toEqual({ disableResize: true, disableHiding: true, disablePinning: true });
    expect(chromeOptOuts({ id: 'a', disableHiding: true }))
      .toEqual({ disableResize: false, disableHiding: true, disablePinning: false });
  });

  it('defaults every flag to false, and only a real true counts', () => {
    expect(chromeOptOuts({ id: 'a' })).toEqual({ disableResize: false, disableHiding: false, disablePinning: false });
    expect(chromeOptOuts(null)).toEqual({ disableResize: false, disableHiding: false, disablePinning: false });
    expect(chromeOptOuts({ disableResize: 'true', disableHiding: 1, disablePinning: undefined }))
      .toEqual({ disableResize: false, disableHiding: false, disablePinning: false });
  });

  it('both builders in columnBuilders.rzts spread it', () => {
    const src = readFileSync(new URL('../src/columnBuilders.rzts', import.meta.url), 'utf8');
    expect(src).toContain('...chromeOptOuts(c),');
    expect(src).toContain('...chromeOptOuts(spec),');
  });
});

describe('warnColumnWidth (C8: a width that is not plain px is ignored)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is silent for a number, a bare-number string and a px string', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const warned = Object.create(null);
    for (const w of [120, 0.5, '120', '120px', '120.5px', ' 80px ', undefined, null, '']) {
      warnColumnWidth('a', w, warned, 'development');
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('warns once per column and value for a CSS length that is not px', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const warned = Object.create(null);
    warnColumnWidth('price', '12rem', warned, 'development');
    warnColumnWidth('price', '12rem', warned, 'development');
    warnColumnWidth('name', '20%', warned, 'development');
    expect(spy).toHaveBeenCalledTimes(2);
    const msg = String(spy.mock.calls[0][0]);
    expect(msg).toContain('"price"');
    expect(msg).toContain('12rem');
  });

  it('is silent in production', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnColumnWidth('price', '12rem', Object.create(null), 'production');
    expect(spy).not.toHaveBeenCalled();
  });

  it('warns with no injected env under vitest (NODE_ENV is not production)', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnColumnWidth('price', 'auto', Object.create(null));
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('ruleSwapIsViewChange (C12: only a rule in use is a view change)', () => {
  const st = (over: any = {}) => ({ sorting: [], columnFilters: [], grouping: [], ...over });
  const parts = (agg: any, filter: any, sort: any) => ruleParts({ aggregationFn: agg, filterFn: filter, sortingFn: sort });

  it('a first sighting is never a change', () => {
    expect(ruleSwapIsViewChange(undefined, parts('sum', 'x', 'y'), 'a', st({ sorting: [{ id: 'a', desc: false }] }))).toBe(false);
  });

  it('sortingFn: a change only while the column is sorted', () => {
    const prev = parts('', '', 'basic');
    const next = parts('', '', 'text');
    expect(ruleSwapIsViewChange(prev, next, 'a', st())).toBe(false);
    expect(ruleSwapIsViewChange(prev, next, 'a', st({ sorting: [{ id: 'b', desc: false }] }))).toBe(false);
    expect(ruleSwapIsViewChange(prev, next, 'a', st({ sorting: [{ id: 'a', desc: true }] }))).toBe(true);
  });

  it('filterFn: a change only while the column has a filter value', () => {
    const prev = parts('', 'includesString', '');
    const next = parts('', 'equalsString', '');
    expect(ruleSwapIsViewChange(prev, next, 'a', st())).toBe(false);
    expect(ruleSwapIsViewChange(prev, next, 'a', st({ columnFilters: [{ id: 'b', value: 'x' }] }))).toBe(false);
    expect(ruleSwapIsViewChange(prev, next, 'a', st({ columnFilters: [{ id: 'a', value: '' }] }))).toBe(false);
    expect(ruleSwapIsViewChange(prev, next, 'a', st({ columnFilters: [{ id: 'a', value: 'x' }] }))).toBe(true);
  });

  it('aggregationFn: a change only while grouping is active', () => {
    const prev = parts('sum', '', '');
    const next = parts('mean', '', '');
    expect(ruleSwapIsViewChange(prev, next, 'a', st())).toBe(false);
    expect(ruleSwapIsViewChange(prev, next, 'a', st({ grouping: ['b'] }))).toBe(true);
  });

  it('an unchanged rule is never a change, whatever is active', () => {
    const p = parts('sum', 'x', 'y');
    expect(ruleSwapIsViewChange(p, parts('sum', 'x', 'y'), 'a', st({ sorting: [{ id: 'a', desc: false }], columnFilters: [{ id: 'a', value: 1 }], grouping: ['a'] }))).toBe(false);
  });

  it('a custom function compares by source text', () => {
    const f1 = (a: any, b: any) => a - b;
    const f2 = (a: any, b: any) => a - b;
    const sorted = st({ sorting: [{ id: 'a', desc: false }] });
    expect(ruleSwapIsViewChange(parts('', '', f1), parts('', '', f2), 'a', sorted)).toBe(false);
    expect(ruleSwapIsViewChange(parts('', '', f1), parts('', '', (a: any, b: any) => b - a), 'a', sorted)).toBe(true);
  });
});

// V-NEW-1 / C-05: a numeric column with no filterFn resolves to table-core's 'auto' rule, which
// picks inNumberRange. A text filter value ('12' from the built-in filter box) matches the value
// as text; a number (FilterSelect's raw key) is an exact match and must not throw.
describe('auto filter on a numeric column (V-NEW-1)', () => {
  const numData = [{ n: 12 }, { n: 120 }, { n: 312 }, { n: 5 }, { n: 1 }, { n: 2 }]
  const numIds = (value: unknown) => {
    const table: any = constructTable({
      features: buildTableFeatures({ filtered: createFilteredRowModel(), sorted: createSortedRowModel() }),
      data: numData,
      columns: [{ id: 'n', accessorKey: 'n', ...columnRuleKeys({}, 'n') }],
      state: { columnFilters: [{ id: 'n', value }] },
      renderFallbackValue: null,
    } as any)
    return table.getFilteredRowModel().rows.map((r: any) => r.original.n)
  }

  it("the string '12' matches 12, 120 and 312 as text, not 5 (or 1 and 2)", () => {
    expect(numIds('12')).toEqual([12, 120, 312])
  })

  it('a bare number does not throw and is an exact match', () => {
    expect(() => numIds(12)).not.toThrow()
    expect(numIds(12)).toEqual([12])
    expect(numIds(1)).toEqual([1])
  })

  it("the string '1' still matches as text", () => {
    expect(numIds('1')).toEqual([12, 120, 312, 1])
  })

  it("an explicit filterFn 'inNumberRange' behaves the same", () => {
    const table: any = constructTable({
      features: buildTableFeatures({ filtered: createFilteredRowModel(), sorted: createSortedRowModel() }),
      data: numData,
      columns: [{ id: 'n', accessorKey: 'n', ...columnRuleKeys({ filterFn: 'inNumberRange' }, 'n') }],
      state: { columnFilters: [{ id: 'n', value: '12' }] },
      renderFallbackValue: null,
    } as any)
    expect(table.getFilteredRowModel().rows.map((r: any) => r.original.n)).toEqual([12, 120, 312])
  })

  it('an array value is still a number range', () => {
    expect(numIds([5, 120])).toEqual([12, 120, 5])
    expect(numIds([10, null])).toEqual([12, 120, 312])
  })
})
