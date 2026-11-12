/**
 * columnSpecEquivalence.test.ts — C-09, quick task 260921-tsu.
 *
 * `<Column>`'s re-register `$watch` keys on `$props.editorOptions`, `$props.aggregationFn` and
 * `$props.validate`, all reference types whose DOCUMENTED wiring is an inline literal
 * (`:editorOptions="[{ value: 'a' }, …]"`, `:validate="(v) => v !== ''"`). An inline literal is
 * a new identity on every consumer render, so the watch fired every render, `registerColumn`
 * whole-object-replaced `$data.colReg`, the parent's re-feed watch keys on `$data.colReg`, the
 * re-feed re-rendered the parent — and the next render produced a new identity again. Not a
 * slow path: a feedback loop.
 *
 * `columnSpecsEquivalent` is the guard `registerColumn` consults before writing. What it has to
 * get right is narrow and specific: an inline arrow re-created each render (different identity,
 * identical source) must compare EQUAL, while a genuinely different validator must not.
 *
 * RED before the fix: the export did not exist.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { describe as d2, it as i2, expect as e2, vi, afterEach } from 'vitest';
import {
  columnSpecsEquivalent,
  KNOWN_COLUMN_KEYS,
  warnUnknownColumnKeys,
  collectGroupableLeafDefs,
} from '../src/helpers/columnDefUtils';

const spec = (over: Record<string, unknown> = {}) => ({
  id: 'status',
  field: 'status',
  header: 'Status',
  sortable: true,
  filterable: false,
  editable: true,
  editor: 'select',
  editorOptions: [
    { value: 'active', label: 'Active' },
    { value: 'archived', label: 'Archived' },
  ],
  validate: null,
  ...over,
});

describe('columnSpecsEquivalent', () => {
  it('treats two structurally identical specs built independently as equivalent', () => {
    // This IS the render-to-render case: same author source, two separate object graphs.
    const a = spec();
    const b = spec();
    expect(a).not.toBe(b);
    expect(a.editorOptions).not.toBe(b.editorOptions);
    expect(columnSpecsEquivalent(a, b)).toBe(true);
  });

  it('treats an inline arrow re-created each render as equivalent', () => {
    const build = () => spec({ validate: (v: unknown) => v !== '' });
    const a = build();
    const b = build();
    expect(a.validate).not.toBe(b.validate);
    expect(columnSpecsEquivalent(a, b)).toBe(true);
  });

  it('treats re-created inline filterFn/sortingFn as equivalent', () => {
    const build = () => spec({ filterFn: (v: unknown) => !!v, sortingFn: (a: number, b: number) => a - b });
    expect(columnSpecsEquivalent(build(), build())).toBe(true);
  });

  it('does not treat a different filterFn as equivalent', () => {
    const a = spec({ filterFn: (v: unknown) => !!v });
    const b = spec({ filterFn: (v: unknown) => !v });
    expect(columnSpecsEquivalent(a, b)).toBe(false);
  });

  it('does NOT treat a genuinely different validator as equivalent', () => {
    const a = spec({ validate: (v: unknown) => v !== '' });
    const b = spec({ validate: (v: unknown) => v !== null });
    expect(columnSpecsEquivalent(a, b)).toBe(false);
  });

  it('catches a changed option value, label, count and order', () => {
    const base = spec();
    expect(columnSpecsEquivalent(base, spec({ editorOptions: [{ value: 'active', label: 'Live' }, { value: 'archived', label: 'Archived' }] }))).toBe(false);
    expect(columnSpecsEquivalent(base, spec({ editorOptions: [{ value: 'active', label: 'Active' }] }))).toBe(false);
    expect(columnSpecsEquivalent(base, spec({ editorOptions: [{ value: 'archived', label: 'Archived' }, { value: 'active', label: 'Active' }] }))).toBe(false);
  });

  it('catches a changed scalar, an added key and a removed key', () => {
    expect(columnSpecsEquivalent(spec(), spec({ header: 'State' }))).toBe(false);
    expect(columnSpecsEquivalent(spec(), spec({ sortable: false }))).toBe(false);
    const extra = { ...spec(), pinned: 'left' };
    expect(columnSpecsEquivalent(spec(), extra)).toBe(false);
    expect(columnSpecsEquivalent(extra, spec())).toBe(false);
  });

  it('does not confuse null, undefined, 0, "" and false', () => {
    expect(columnSpecsEquivalent({ v: null }, { v: undefined })).toBe(false);
    expect(columnSpecsEquivalent({ v: 0 }, { v: '' })).toBe(false);
    expect(columnSpecsEquivalent({ v: 0 }, { v: false })).toBe(false);
    expect(columnSpecsEquivalent({ v: '' }, { v: false })).toBe(false);
  });

  it('distinguishes an array from an object with the same numeric keys', () => {
    expect(columnSpecsEquivalent({ v: ['a'] }, { v: { 0: 'a' } })).toBe(false);
  });

  it('terminates on a self-referential graph instead of hanging', () => {
    const a: Record<string, unknown> = { id: 'x' };
    const b: Record<string, unknown> = { id: 'x' };
    a.self = a;
    b.self = b;
    // Depth-bounded: the answer is "not provably equivalent", which makes registerColumn
    // fall through to its write — the safe direction.
    expect(columnSpecsEquivalent(a, b)).toBe(false);
  });
});


// ── Task 5 (surface freeze §7): column option cleanup ───────────────────────────────────
d2('disableGrouping (config entry and <Column> spec share one key)', () => {
  i2('a column with disableGrouping: true is dropped from the groupable list; {} stays groupable', () => {
    const on = { id: 'a', disableGrouping: true };
    const off = { id: 'b' };
    e2(collectGroupableLeafDefs([on, off])).toEqual([off]);
  });

  i2('every <Column> prop is a known config key, so the two forms accept the same options', () => {
    const src = readFileSync(new URL('../src/Column.rozie', import.meta.url), 'utf8');
    const propsBlock = src.slice(src.indexOf('<props>'), src.indexOf('</props>'));
    const names = [...propsBlock.matchAll(/^ {2}([a-zA-Z]+):\s*\{/gm)].map((m) => m[1]);
    e2(names.length).toBeGreaterThan(10);
    for (const n of names) e2(KNOWN_COLUMN_KEYS.has(n), n).toBe(true);
    e2(names).toContain('disableGrouping');
    e2(names).not.toContain('groupable');
    e2(names).not.toContain('expandable');
  });

  i2('expandable and groupable are no longer known keys', () => {
    e2(KNOWN_COLUMN_KEYS.has('expandable')).toBe(false);
    e2(KNOWN_COLUMN_KEYS.has('groupable')).toBe(false);
    e2(KNOWN_COLUMN_KEYS.has('disableGrouping')).toBe(true);
  });

  i2('the config-only and builder-read keys are all listed', () => {
    for (const k of ['columns', 'editorOptions', 'validate', 'aggregationFn', 'filterFn', 'sortingFn', 'editable', 'editor', 'pinned', 'width']) {
      e2(KNOWN_COLUMN_KEYS.has(k), k).toBe(true);
    }
  });
});

d2('warnUnknownColumnKeys', () => {
  afterEach(() => vi.restoreAllMocks());

  i2('warns once, naming the unknown key, outside production', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const warned = Object.create(null);
    warnUnknownColumnKeys({ field: 'x', feild: 'x' }, warned, 'development');
    warnUnknownColumnKeys({ field: 'x', feild: 'x' }, warned, 'development');
    e2(spy).toHaveBeenCalledTimes(1);
    e2(String(spy.mock.calls[0][0])).toContain('feild');
  });

  i2('is silent in production', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnUnknownColumnKeys({ feild: 'x' }, Object.create(null), 'production');
    e2(spy).not.toHaveBeenCalled();
  });

  i2('is silent for a fully-known entry and warns for the removed `expandable`', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnUnknownColumnKeys({ id: 'a', field: 'a', sortable: true, disableGrouping: true }, Object.create(null), 'development');
    e2(spy).not.toHaveBeenCalled();
    warnUnknownColumnKeys({ field: 'a', expandable: true }, Object.create(null), 'development');
    e2(spy).toHaveBeenCalledTimes(1);
  });
});
