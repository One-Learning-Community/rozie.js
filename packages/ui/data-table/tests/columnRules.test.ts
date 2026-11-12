import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  KNOWN_COLUMN_KEYS,
  warnUnknownColumnKeys,
  collectGroupableLeafDefs,
  chromeOptOuts,
} from '../src/helpers/columnDefUtils'
import {
  createTable,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  filterFns,
  sortingFns,
} from '@tanstack/table-core'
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
  return createTable<any>({
    data,
    columns,
    state,
    onStateChange: () => {},
    renderFallbackValue: null,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  } as any)
}

const filteredIds = (columns: any[], columnFilters: any[]) =>
  build(columns, { columnFilters }).getFilteredRowModel().rows.map((r) => r.id)

const sortedRows = (columns: any[], sorting: any[]) =>
  build(columns, { sorting }).getSortedRowModel().rows

describe('columnRuleUtils', () => {
  it('name lists match table-core', () => {
    expect([...FILTER_FN_NAMES].sort()).toEqual(Object.keys(filterFns).sort())
    expect([...SORTING_FN_NAMES].sort()).toEqual(Object.keys(sortingFns).sort())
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
