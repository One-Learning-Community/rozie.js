/**
 * typed-surface.test.ts — oinbox 0.8.0 feedback F9: DataTable's 17 events, its
 * `$expose` handle and its scoped-slot params must carry real types on every
 * target instead of `(...args: any[]) => void` / `(...args: any[]) => any` /
 * `any`. Row data has no generic (generic components are out of scope), so the
 * row-data positions stay `any`; everything structural around them is typed.
 *
 * Asserts the COMPILED output of DataTable.rozie (the emitters own the lowering).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, createDefaultRegistry, lowerToIR, ProducerResolver, parse } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const FILENAME = resolve(ROOT, 'src', 'DataTable.rozie');
const source = readFileSync(FILENAME, 'utf8');
const resolver = new ProducerResolver({ root: ROOT });

type Target = 'react' | 'vue' | 'svelte' | 'angular' | 'solid' | 'lit';
const compiled: Partial<Record<Target, ReturnType<typeof compile>>> = {};
const build = (target: Target) =>
  (compiled[target] ??= compile(source, { target, filename: FILENAME, resolverRoot: ROOT, resolver }));
const emit = (target: Target) => build(target).code;

/** event name -> [React/Solid prop, Svelte prop, payload type or null] */
const EVENTS: Array<[string, string, string, string | null]> = [
  ['active-cell-change', 'onActiveCellChange', 'onactivecellchange', 'DataTableActiveCell'],
  ['cell-edit-commit', 'onCellEditCommit', 'oncelleditcommit', 'DataTableCellEditCommitPayload'],
  ['expand-change', 'onExpandChange', 'onexpandchange', 'ExpandedState'],
  ['column-search-change', 'onColumnSearchChange', 'oncolumnsearchchange', 'DataTableColumnSearchChangePayload'],
  ['group-change', 'onGroupChange', 'ongroupchange', 'GroupingState'],
  ['history-change', 'onHistoryChange', 'onhistorychange', 'DataTableHistoryChangePayload'],
  ['page-change', 'onPageChange', 'onpagechange', 'PaginationState'],
  ['pin-change', 'onPinChange', 'onpinchange', 'ColumnPinningState'],
  ['range-change', 'onRangeChange', 'onrangechange', 'DataTableRangeChangePayload'],
  ['reorder-change', 'onReorderChange', 'onreorderchange', 'ColumnOrderState'],
  ['resize-change', 'onResizeChange', 'onresizechange', 'ColumnSizingState'],
  ['row-activate', 'onRowActivate', 'onrowactivate', 'DataTableRowActivatePayload'],
  ['row-edit-commit', 'onRowEditCommit', 'onroweditcommit', 'DataTableRowEditCommitPayload'],
  ['selection-change', 'onSelectionChange', 'onselectionchange', 'RowSelectionState'],
  ['search-change', 'onSearchChange', 'onsearchchange', 'DataTableSearchChangePayload'],
  ['sort-change', 'onSortChange', 'onsortchange', 'SortingState'],
  ['visibility-change', 'onVisibilityChange', 'onvisibilitychange', 'ColumnVisibilityState'],
  ['view-state-change', 'onViewStateChange', 'onviewstatechange', 'DataTableViewState'],
  ['visible-range-change', 'onVisibleRangeChange', 'onvisiblerangechange', 'DataTableVisibleRangeChangePayload'],
];

const VERBS = [
  'sortColumn', 'clearSorting', 'toggleRowExpanded', 'expandAll', 'collapseAll', 'getExpandedRows',
  'applyGrouping', 'clearGrouping', 'getFacetedUniqueValues', 'getFacetedMinMaxValues', 'getColumnDefs',
  'toggleAllRows', 'clearSelection', 'getSelectedRows', 'setPage', 'setPageSize',
  'toggleColumnVisibility', 'applyColumnOrder', 'resetColumnSizing', 'pinColumn', 'focusCell',
  'getActiveCell', 'clearActiveCell', 'getScrollElement', 'getRowIndexRelativeToPage', 'editCell',
  'commitEditing', 'editRow', 'getSelectedRange', 'cut', 'undo', 'redo', 'canUndo', 'canRedo', 'clearHistory',
  'refreshView', 'getViewState', 'scrollToRow',
];

describe('DataTable typed events (F9)', () => {
  it('declares <emits> for all 17 events and exports the payload types', () => {
    const { ast } = parse(source, { filename: FILENAME });
    const { ir } = lowerToIR(ast, {
      modifierRegistry: createDefaultRegistry(),
      filename: FILENAME,
      resolver,
    });
    expect(ir.emitDecls?.map((d: { name: string }) => d.name).sort()).toEqual(
      EVENTS.map((e) => e[0]).sort(),
    );
    expect(ir.types?.exportedNames).toEqual(
      expect.arrayContaining([
        'DataTableActiveCell',
        'DataTableCellPosition',
        'DataTableCellEditCommitPayload',
        'DataTableRowEditCommitPayload',
        'DataTableRowActivatePayload',
        'DataTableSearchChangePayload',
        'DataTableColumnSearchChangePayload',
        'DataTableRangeChangePayload',
      ]),
    );
  });

  it.each(['react', 'solid'] as const)('%s: no event handler is (...args: any[]) => void', (target) => {
    const code = emit(target);
    for (const [name, prop, , payload] of EVENTS) {
      expect(code, `${name} must not be untyped`).not.toMatch(
        new RegExp(`${prop}\\?: \\(\\.\\.\\.args: any\\[\\]\\) => void`),
      );
      expect(code, `${name} payload`).toContain(`${prop}?: (payload: ${payload}) => void`);
    }
  });

  it('svelte: no event handler is (...args: any[]) => void', () => {
    const code = emit('svelte');
    for (const [name, , prop, payload] of EVENTS) {
      expect(code, `${name} must not be untyped`).not.toMatch(
        new RegExp(`${prop}\\?: \\(\\.\\.\\.args: any\\[\\]\\) => void`),
      );
      expect(code, `${name} payload`).toContain(`${prop}?: (payload: ${payload}) => void`);
    }
  });

  it('vue: the Boolean-typed `virtual` prop keeps `true` admitted next to the literal union (3a Boolean guard)', () => {
    // Vue's boolean casting makes a bare `<DataTable virtual />` arrive as `''`/`true`, so the
    // emitter prints `true | T` (parenthesised only when T needs it). DataTableVirtual itself
    // already admits `boolean`, which makes this a belt-and-braces guard on the printed shape.
    expect(emit('vue')).toMatch(/virtual\?: true \| \(?DataTableVirtual\)?;/);
  });

  it('vue: defineEmits carries the payloads', () => {
    const code = emit('vue');
    for (const [name, , , payload] of EVENTS) {
      expect(code, name).toMatch(new RegExp(`'?${name}'?: \\[payload: ${payload}\\]`));
    }
  });

  it('angular: typed outputs', () => {
    const code = emit('angular');
    for (const [name, , , payload] of EVENTS) {
      expect(code, name).toContain(`output<${payload}>(`);
    }
  });

  it.each(['react', 'vue', 'svelte', 'angular', 'solid', 'lit'] as const)(
    '%s: the removed DataTableActiveCellChangePayload type is gone',
    (target) => {
      expect(emit(target)).not.toContain('DataTableActiveCellChangePayload');
    },
  );

  it('lit: CustomEvent payloads in the event map', () => {
    const code = emit('lit');
    for (const [name, , , payload] of EVENTS) {
      expect(code, name).toContain(`CustomEvent<${payload}>`);
    }
  });
});

describe('DataTable typed handle (F9)', () => {
  it('react: the 35 untyped verbs are gone from DataTableHandle', () => {
    const code = emit('react');
    const handle = code.slice(code.indexOf('export interface DataTableHandle'));
    const body = handle.slice(0, handle.indexOf('\n}\n'));
    for (const verb of VERBS) {
      expect(body, `${verb} must not be (...args: any[]) => any`).not.toMatch(
        new RegExp(`\\b${verb}: \\(\\.\\.\\.args: any\\[\\]\\) => any`),
      );
    }
    expect(body).toMatch(/sortColumn[^\n]*columnId: string/);
    expect(body).toMatch(/getActiveCell[^\n]*DataTableActiveCell/);
    expect(body).toMatch(/getSelectedRange[^\n]*DataTableRange/);
    expect(body).toMatch(/pinColumn: \(columnId: string, side: 'start' \| 'end' \| 'left' \| 'right' \| false\) => void;/);
    expect(body).toMatch(/scrollToRow: \(index: number, options\?: \{/);
    expect(body).toMatch(/getColumnDefs[^\n]*ColumnDef<any, any, any>\[\]/);
  });

  it('solid: DataTableHandle is typed too', () => {
    const code = emit('solid');
    const handle = code.slice(code.indexOf('export interface DataTableHandle'));
    const body = handle.slice(0, handle.indexOf('\n}\n'));
    expect(body).not.toMatch(/\(\.\.\.args: any\[\]\) => any/);
    expect(body).toMatch(/getActiveCell[^\n]*DataTableActiveCell/);
  });
});

describe('DataTable vocabulary renames (1.0 surface freeze)', () => {
  const TARGETS: Target[] = ['react', 'vue', 'svelte', 'angular', 'solid', 'lit'];
  for (const target of TARGETS) {
    it(`${target}: setPageSize / columnId, no setRowsPerPage / colId / maxHeight prop`, () => {
      const code = emit(target);
      expect(code).toMatch(/setPageSize/);
      expect(code).not.toMatch(/setRowsPerPage/);
      // Public surface: every line that declares/implements one of the column-id handle verbs
      // must not mention `colId`, and no typed `colId: string` / `{ [colId]: ... }` doc key
      // (slot-scope, event payload, handle types) may remain. Internal untyped helpers
      // (`colId: any`) are not public and are deliberately not scanned.
      const COLUMN_VERBS = ['sortColumn', 'getFacetedUniqueValues', 'getFacetedMinMaxValues', 'toggleColumnVisibility', 'pinColumn'];
      for (const verb of COLUMN_VERBS) {
        const lines = code.split('\n').filter((l) => new RegExp(`\\b${verb}\\b`).test(l) && /[:=(]/.test(l));
        expect(lines.length, `${verb} appears`).toBeGreaterThan(0);
        for (const l of lines) expect(l, `${verb} line`).not.toMatch(/\bcolId\b/);
      }
      expect(code).not.toMatch(/\bcolId\??: string|\{ \[colId\]/);
      expect(code).not.toMatch(/\bmaxHeight\b/);
    });
  }
  it('react: handle signatures use setPageSize(size) and columnId', () => {
    const code = emit('react');
    const handle = code.slice(code.indexOf('export interface DataTableHandle'));
    const body = handle.slice(0, handle.indexOf('\n}\n'));
    expect(body).toMatch(/setPageSize: \(size: number\) => void/);
    expect(body).not.toMatch(/setRowsPerPage/);
    for (const verb of ['sortColumn', 'getFacetedUniqueValues', 'getFacetedMinMaxValues', 'toggleColumnVisibility', 'pinColumn']) {
      expect(body, verb).toMatch(new RegExp(`${verb}[^\\n]*columnId: string`));
    }
  });
});

describe('DataTable default shapes (1.0 surface freeze)', () => {
  it('react/solid: expanded and grouping props and callbacks are not nullable', () => {
    for (const target of ['react', 'solid'] as const) {
      const code = emit(target);
      expect(code, `${target} expanded prop`).not.toMatch(/\bexpanded\?: [^;\n]*\| null;/);
      expect(code, `${target} onExpandedChange`).not.toMatch(/onExpandedChange\?: \([^)]*\| null\)/);
      expect(code, `${target} grouping prop`).not.toMatch(/\bgrouping\?: [^;\n]*\| null;/);
      expect(code, `${target} onGroupingChange`).not.toMatch(/onGroupingChange\?: \([^)]*\| null\)/);
    }
  });
  it('svelte/angular: expanded and grouping types are not nullable', () => {
    const svelte = emit('svelte');
    expect(svelte).not.toMatch(/\bexpanded\?: [^;\n]*\| null;/);
    expect(svelte).not.toMatch(/\bgrouping\?: [^;\n]*\| null;/);
    const angular = emit('angular');
    // Anchors: the negative checks below need the fields to exist.
    expect(angular).toMatch(/__rozieModelIn_expanded: [^\n]*= input</);
    expect(angular).toMatch(/\bgrouping: [^\n]*= rozieModel</);
    expect(angular).not.toMatch(/__rozieModelIn_expanded: [^\n]*\| null/);
    expect(angular).not.toMatch(/__rozieModelIn_grouping: [^\n]*\| null/);
    expect(angular).not.toMatch(/\bexpanded: [^\n]*= rozieModel<[^\n]*\| null/);
    expect(angular).not.toMatch(/\bgrouping: [^\n]*= rozieModel<[^\n]*\| null/);
  });
  const DEFAULTS: Record<Target, RegExp[]> = {
    react: [/defaultValue: props\.defaultExpanded \?\? \(\(\) => \(\{\}\)\)\(\)/, /defaultValue: props\.defaultGrouping \?\? \(\(\) => \[\]\)\(\)/],
    vue: [/'expanded', \{ default: \(\) => \(\{\}\) \}/, /'grouping', \{ default: \(\) => \[\] \}/],
    svelte: [/expanded = \$bindable\(\(\(\) => \(\{\}\)\)\(\)\)/, /grouping = \$bindable\(\(\(\) => \[\]\)\(\)\)/],
    angular: [/this\.expandedChange, \(\(\) => \(\{\}\)\)\(\)/, /this\.groupingChange, \(\(\) => \[\]\)\(\)/],
    solid: [/'expanded', \(\(\) => \(\{\}\)\)\(\)\)/, /'grouping', \(\(\) => \[\]\)\(\)\)/],
    lit: [/eventName: 'expanded-change', defaultValue: \{\}/, /eventName: 'grouping-change', defaultValue: \[\]/],
  };
  for (const target of Object.keys(DEFAULTS) as Target[]) {
    it(`${target}: expanded defaults to {} and grouping to []`, () => {
      const code = emit(target);
      for (const r of DEFAULTS[target]) expect(code).toMatch(r);
    });
  }
});

describe('DataTable typed slot params (F9)', () => {
  it('react: slot contexts carry real param types', () => {
    const code = emit('react');
    const ctx = (name: string) => {
      // Up to the interface's own closing brace: a member type may contain braces of its own
      // (EditorCtx's `commit` takes `options?: { toRange?: boolean }`).
      const m = code.match(new RegExp(`interface ${name} \\{([\\s\\S]*?) \\}\\n`));
      expect(m, `${name} interface`).not.toBeNull();
      return m![1];
    };
    expect(ctx('CellCtx')).toMatch(/columnId: string/);
    // table-core 9: Column<TFeatures, TData, TValue>.
    expect(ctx('CellCtx')).toMatch(/column: TableColumn<any, any, unknown>/);
    expect(ctx('ColHeaderCtx')).toMatch(/label: string/);
    expect(ctx('SelectAllCtx')).toMatch(/checked: boolean/);
    expect(ctx('PlaceholderCtx')).toMatch(/index: number/);
    expect(ctx('EditorCtx')).toMatch(/commit: \(value: any, options\?: \{\s*toRange\?: boolean;\s*\}\) => void/);
    expect(ctx('EditorCtx')).toMatch(/rangeSize: number/);
    // 0.11.0: the text typed to open the editor, or null.
    expect(ctx('EditorCtx')).toMatch(/typedText: string \| null/);
    expect(ctx('EditorCtx')).toMatch(/cancel: \(\) => void/);
    expect(ctx('FilterCtx')).toMatch(/setFilter: \(columnId: string, value: any\) => void/);
    expect(ctx('GroupBarCtx')).toMatch(/grouping: string\[\]/);
  });
});

describe('DataTable #toolbar / #pager slot contexts (1.0 surface freeze §4)', () => {
  const TOOLBAR_KEYS = ['globalFilter', 'setGlobalFilter', 'columns', 'toggleColumn'];
  const PAGER_KEYS = ['pageIndex', 'pageCount', 'pageSize', 'pageSizeOptions', 'canPrev', 'canNext', 'prev', 'next', 'setPage', 'setPageSize'];

  it('declares and exports DataTableToolbarSlotContext and DataTablePagerSlotContext', () => {
    const { ast } = parse(source, { filename: FILENAME });
    const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry(), filename: FILENAME, resolver });
    expect(ir.types?.exportedNames).toEqual(
      expect.arrayContaining(['DataTableToolbarSlotContext', 'DataTablePagerSlotContext']),
    );
  });

  it('react: the leaf exports both context types and types the render props', () => {
    // Whitespace-collapsed: the emitter prints the inline column type over several lines.
    const code = emit('react').replace(/\s+/g, ' ');
    const iface = (name: string) => {
      const m = code.match(new RegExp(`export interface ${name} \\{(.*?)\\} (?:/\\*\\*|export|interface)`));
      expect(m, `${name} exported`).not.toBeNull();
      return m![1];
    };
    const toolbar = iface('DataTableToolbarSlotContext');
    for (const k of TOOLBAR_KEYS) expect(toolbar, k).toContain(k);
    expect(toolbar).toMatch(/globalFilter: string/);
    expect(toolbar).toMatch(/setGlobalFilter\(v: string\): void/);
    expect(toolbar).toMatch(/columns: Array<\{ id: string; label: string; visible: boolean; hideable: boolean; \}>/);
    expect(toolbar).toMatch(/toggleColumn\(columnId: string\): void/);
    const pager = iface('DataTablePagerSlotContext');
    for (const k of PAGER_KEYS) expect(pager, k).toContain(k);
    expect(pager).toMatch(/pageSizeOptions: number\[\]/);
    expect(pager).toMatch(/setPage\(index: number\): void/);
    expect(pager).toMatch(/setPageSize\(size: number\): void/);
    // The render props are typed with the same keys (not `any`).
    expect(code).toMatch(/renderToolbar\?: \(ctx: ToolbarCtx\) => ReactNode/);
    expect(code).toMatch(/renderPager\?: \(ctx: PagerCtx\) => ReactNode/);
    const ctx = (name: string) => code.match(new RegExp(`interface ${name} \\{(.*?) \\} interface`))?.[1] ?? '';
    expect(ctx('ToolbarCtx')).toMatch(/setGlobalFilter: \(value: string\) => void/);
    expect(ctx('ToolbarCtx')).toMatch(/hideable: boolean/);
    expect(ctx('PagerCtx')).toMatch(/pageCount: number/);
    expect(ctx('PagerCtx')).toMatch(/setPageSize: \(size: number\) => void/);
  });

  it('react: the package entry re-exports every DataTable type', () => {
    const index = readFileSync(resolve(ROOT, 'packages', 'react', 'src', 'index.ts'), 'utf8');
    expect(index).toContain("export type * from './DataTable';");
  });

  // A token per target that only exists when the slot itself is emitted (the base build
  // already had `.rdt-toolbar` / `disablePager`, so a bare /toolbar/ match proves nothing).
  const SLOT_TOKENS: Record<Target, [string, string]> = {
    react: ['renderToolbar?:', 'renderPager?:'],
    solid: ["['toolbar']", "['pager']"],
    vue: ['<slot name="toolbar"', '<slot name="pager"'],
    svelte: ['{@render toolbar', '{@render pager'],
    angular: ["@ContentChild('toolbar'", "@ContentChild('pager'"],
    lit: ["slot: 'toolbar'", "slot: 'pager'"],
  };
  it.each(['react', 'vue', 'svelte', 'angular', 'solid', 'lit'] as const)('%s: both slots and both context types are emitted', (target) => {
    const code = emit(target);
    expect(code).toContain('export interface DataTableToolbarSlotContext');
    expect(code).toContain('export interface DataTablePagerSlotContext');
    const [toolbar, pager] = SLOT_TOKENS[target];
    expect(code, `${target} toolbar slot`).toContain(toolbar);
    expect(code, `${target} pager slot`).toContain(pager);
  });
});

describe('DataTable public type exports (1.0 surface freeze §9)', () => {
  const SLOT_CONTEXTS = ['Toolbar', 'GroupBar', 'SelectAll', 'Placeholder', 'SelectCell', 'Detail', 'Pager', 'ColHeader', 'Filter', 'Cell', 'Editor']
    .map((s) => `DataTable${s}SlotContext`);
  const COMPONENTS = ['DataTable', 'Column', 'EditorText', 'EditorNumber', 'EditorSelect', 'EditorCheckbox', 'EditorDate', 'FilterText', 'FilterNumberRange', 'FilterSelect', 'GroupBar', 'DetailPanel'];
  const leafIndex = (t: Target) => readFileSync(resolve(ROOT, 'packages', t, 'src', 'index.ts'), 'utf8');

  it('declares a public context type for every slot that has params', () => {
    const { ast } = parse(source, { filename: FILENAME });
    const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry(), filename: FILENAME, resolver });
    expect(ir.types?.exportedNames).toEqual(expect.arrayContaining(SLOT_CONTEXTS));
  });

  it.each(['react', 'vue', 'svelte', 'angular', 'solid', 'lit'] as const)('%s: the barrel re-exports the drop-in label types', (t) => {
    const index = leafIndex(t);
    const ext = t === 'vue' ? '.vue' : t === 'svelte' ? '.svelte' : '';
    for (const c of ['GroupBar', 'FilterSelect', 'FilterNumberRange']) expect(index).toContain(`export type * from './${c}${ext}';`);
  });

  it.each(['react', 'vue', 'svelte', 'solid'] as const)('%s: the barrel exports <Component>Props for every component', (t) => {
    const index = leafIndex(t);
    for (const c of COMPONENTS) expect(index, c).toMatch(new RegExp(`export type ${c}Props = `));
  });

  it('react: no .d.ts sidecar ships next to the .tsx (one type surface)', () => {
    const files = readdirSync(resolve(ROOT, 'packages', 'react', 'src')).filter((f) => f.endsWith('.d.ts'));
    expect(files).toEqual([]);
  });

  it.each(['react', 'solid'] as const)('%s: data is optional so defaultData alone typechecks', (t) => {
    expect(emit(t)).toMatch(/\n {2}data\?: any\[\];/);
  });
});

// A-04: the two-way state slices print table-core 9's own state types on every target, in and
// out; `columns` and the function props print the public config types. Asserts the compiled text
// (the consumer fixtures in tests/consumer-types check the same through the published .d.ts).
describe('DataTable typed state slices, columns and function props (A-04)', () => {
  const SLICES: Array<[string, string]> = [
    ['sorting', 'SortingState'], ['columnFilters', 'ColumnFiltersState'], ['pagination', 'PaginationState'],
    ['rowSelection', 'RowSelectionState'], ['expanded', 'ExpandedState'], ['grouping', 'GroupingState'],
    ['columnVisibility', 'ColumnVisibilityState'], ['columnSizing', 'ColumnSizingState'],
    ['columnOrder', 'ColumnOrderState'], ['columnPinning', 'ColumnPinningState'],
  ];
  const cap = (k: string) => k[0].toUpperCase() + k.slice(1);
  const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
  const esc = (t: string) => t.replace(/[[\]()|]/g, (c) => '\\' + c);

  it.each(['react', 'solid'] as const)('%s: slice prop, default and change handler carry the state type', (t) => {
    const code = emit(t);
    for (const [k, T] of SLICES) {
      expect(code, k).toContain(`\n  ${k}?: ${T};`);
      expect(code, k).toContain(`\n  default${cap(k)}?: ${T};`);
      expect(code, k).toContain(`\n  on${cap(k)}Change?: (${k}: ${T}) => void;`);
    }
  });
  it('vue: defineModel carries the state type (`true | ExpandedState` for the Boolean-typed expanded)', () => {
    const code = emit('vue');
    for (const [k, T] of SLICES) {
      const printed = k === 'expanded' ? `true | ${T}` : T;
      expect(code, k).toContain(`defineModel<${printed}>('${k}'`);
    }
  });
  it('svelte: the bindable slice prop carries the state type', () => {
    const code = emit('svelte');
    for (const [k, T] of SLICES) expect(code, k).toContain(`\n  ${k}?: ${T};`);
  });
  it('angular: the model input and its xChange output carry the state type', () => {
    const code = emit('angular');
    for (const [k, T] of SLICES) {
      expect(code, k).toContain(`${k}Change: import('@angular/core').OutputEmitterRef<${T}> = output<${T}>();`);
      expect(code, k).toMatch(new RegExp(`__rozieModelIn_${k}: import\\('@angular/core'\\)\\.InputSignal<${esc(T)} \\| undefined> = input<${esc(T)} \\| undefined>`));
    }
  });
  it('lit: the xx-change event and the controllable property carry the state type', () => {
    const code = emit('lit');
    for (const [k, T] of SLICES) {
      expect(code, k).toContain(`'${kebab(k)}-change': CustomEvent<${T}>;`);
      expect(code, k).toContain(`createLitControllableProperty<${T}>({ host: this, eventName: '${kebab(k)}-change'`);
    }
  });

  const PROPS: Record<Target, string[]> = {
    react: ['columns?: DataTableColumnConfig[];', 'getRowId?: (DataTableGetRowId) | null;', 'getSubRows?: (DataTableGetSubRows) | null;', 'data?: any[];'],
    solid: ['columns?: DataTableColumnConfig[];', 'getRowId?: (DataTableGetRowId) | null;', 'getSubRows?: (DataTableGetSubRows) | null;', 'data?: any[];'],
    vue: ['columns?: DataTableColumnConfig[];', 'getRowId?: DataTableGetRowId | null;', 'getSubRows?: DataTableGetSubRows | null;'],
    svelte: ['columns?: DataTableColumnConfig[];', 'getRowId?: (DataTableGetRowId) | null;', 'getSubRows?: (DataTableGetSubRows) | null;'],
    angular: ["columns: import('@angular/core').InputSignal<DataTableColumnConfig[]> = input<DataTableColumnConfig[]>(", "getRowId: import('@angular/core').InputSignal<DataTableGetRowId | null> = input<DataTableGetRowId | null>(null);", "getSubRows: import('@angular/core').InputSignal<DataTableGetSubRows | null> = input<DataTableGetSubRows | null>(null);"],
    lit: ['columns: DataTableColumnConfig[] = [];', 'getRowId: DataTableGetRowId | null = null;', 'getSubRows: DataTableGetSubRows | null = null;'],
  };
  it.each(Object.keys(PROPS) as Target[])('%s: columns and the row functions carry the public types', (t) => {
    const code = emit(t);
    for (const decl of PROPS[t]) expect(code, decl).toContain(decl);
  });
});
