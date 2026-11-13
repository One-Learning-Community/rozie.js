/**
 * react-ts consumer-types — TYPES-02 / TYPES-03 / D-94 / D-86
 *
 * Type-only assertions over the compiled React fixtures. Loaded by
 * `tsc --strict --noEmit` (NOT vitest) — every line must typecheck.
 *
 * The fixtures dir contains the .d.ts sidecars emitted by Plan 06-02's
 * emitReactTypes (TYPES-01). Per D-84 React-full, those .d.ts files carry
 * the canonical typed contract: `export interface FooProps { ... }`,
 * `declare function Foo(props: FooProps): JSX.Element;`, `export default Foo`.
 *
 * Coverage:
 *   - prop types per component (Counter/SearchInput/Dropdown/TodoList/Modal)
 *   - model:true two-way binding triplet — controlled, uncontrolled, both (TYPES-02)
 *   - slot context types — D-86 inference end-to-end (Dropdown.renderTrigger
 *     receives concrete `{ open: boolean; toggle: () => void }`, not `unknown`)
 *   - generic narrowing — Select<T> with @ts-expect-error for type mismatch (TYPES-03)
 */
import Counter from './fixtures/Counter';
import type { CounterProps } from './fixtures/Counter';
import SearchInput from './fixtures/SearchInput';
import type { SearchInputProps } from './fixtures/SearchInput';
import Dropdown from './fixtures/Dropdown';
import type { DropdownProps } from './fixtures/Dropdown';
import TodoList from './fixtures/TodoList';
import type { TodoListProps } from './fixtures/TodoList';
import Modal from './fixtures/Modal';
import type { ModalProps } from './fixtures/Modal';
import Select from './fixtures/Select';
import type { SelectProps } from './fixtures/Select';
import DynamicSlots from './fixtures/DynamicSlots';
import type { DynamicSlotsProps } from './fixtures/DynamicSlots';

// ---- Counter: model:true triplet (TYPES-02) ---------------------------
// Controlled (value + onValueChange).
const counterCtrl: CounterProps = {
  value: 5,
  onValueChange: (n: number) => void n,
};
// Uncontrolled (defaultValue only).
const counterUnc: CounterProps = { defaultValue: 5 };
// Both — overlap is allowed; React's controllable-state hook resolves at runtime.
const counterBoth: CounterProps = {
  value: 0,
  defaultValue: 0,
  onValueChange: (n) => void n,
  step: 1,
  min: -100,
  max: 100,
};
// @ts-expect-error — wrong type for `value` (string instead of number)
const counterBadType: CounterProps = { value: 'bad' };
// @ts-expect-error — unknown prop key
const counterBadKey: CounterProps = { value: 0, nonexistent: true };

// ---- SearchInput: simple props + emits ---------------------------------
const search: SearchInputProps = {
  placeholder: 'Search',
  minLength: 3,
  autofocus: true,
  onSearch: (...args: unknown[]) => void args,
  onClear: (...args: unknown[]) => void args,
};

// ---- Dropdown: D-86 slot context types end-to-end (TYPES-02) -----------
// renderTrigger's parameter type comes from the .d.ts: { open: boolean; toggle: () => void }
const dropdown: DropdownProps = {
  open: false,
  defaultOpen: false,
  onOpenChange: (next: boolean) => void next,
  closeOnOutsideClick: true,
  closeOnEscape: true,
  renderTrigger: ({ open, toggle }) => {
    // open MUST be boolean per D-86 inference (NOT unknown).
    const _o: boolean = open;
    // toggle MUST be a callable per the bare-identifier callable fallback.
    toggle();
    void _o;
    return null;
  },
};
const dropdownBad: DropdownProps = {
  // @ts-expect-error — renderTrigger param destructure with wrong open type
  renderTrigger: ({ open }: { open: number; toggle: () => void }) => {
    void open;
    return null;
  },
};

// ---- TodoList: scoped slots + emits ------------------------------------
const todoList: TodoListProps = {
  items: ['a', 'b'],
  defaultItems: [],
  onItemsChange: (next: unknown[]) => void next,
  title: 'My todos',
  onAdd: (...args: unknown[]) => void args,
  onToggle: (...args: unknown[]) => void args,
  onRemove: (...args: unknown[]) => void args,
  renderEmpty: () => null,
};

// ---- Modal: lifecycle props + named slots ------------------------------
const modal: ModalProps = {
  open: false,
  defaultOpen: false,
  onOpenChange: (next: boolean) => void next,
  closeOnEscape: true,
  closeOnBackdrop: true,
  lockBodyScroll: false,
  title: 'Hello',
  onClose: (...args: unknown[]) => void args,
  renderHeader: ({ close }) => {
    close();
    return null;
  },
  renderFooter: ({ close }) => {
    close();
    return null;
  },
};

// ---- Select<T> generic narrowing (TYPES-03 / D-85 React full) ----------
const selectStr: SelectProps<string> = {
  items: ['a', 'b', 'c'],
  selected: 'a',
  defaultSelected: 'a',
  onSelectedChange: (next) => {
    // next is narrowed to string at the call site
    const _s: string = next;
    void _s;
  },
};
const selectNum: SelectProps<number> = {
  items: [1, 2, 3],
  selected: 1,
  defaultSelected: 1,
  onSelectedChange: (next) => {
    const _n: number = next;
    void _n;
  },
};
const selectGenericMismatch: SelectProps<number> = {
  items: [1, 2],
  // @ts-expect-error — selected: 'a' is a string, but T=number ⇒ wrong type
  selected: 'a',
};

// ---- DynamicSlots: R6 template-literal-keyed family type surface (AC-10) -
// The `cell-` family's `slots?:` member types the fill's scope with the
// family's REAL params — proven by assigning to concretely-typed locals
// (mirrors `renderTrigger`'s `const _o: boolean = open;` pattern above).
const dynamicSlotsFamily: DynamicSlotsProps = {
  row: { status: 'ok' },
  total: 3,
  slots: {
    'cell-status': ({ row, value }) => {
      const _row: unknown = row;
      const _value: unknown = value;
      void _row;
      void _value;
      return null;
    },
  },
};
const dynamicSlotsFamilyBad: DynamicSlotsProps = {
  slots: {
    // @ts-expect-error — misspelled param destructure inside the cell- family shape
    'cell-status': ({ rowx, value }: { rowx: unknown; value: unknown }) => {
      void rowx;
      void value;
      return null;
    },
  },
};
// Zero-param family ('row-') types its value as a zero-argument function.
const dynamicSlotsZeroParamFamily: DynamicSlotsProps = {
  slots: {
    'row-anything': () => null,
  },
};
// Coexistence — the static `cell-total` slot typechecks against ITS OWN
// one-param shape, not the overlapping `cell-` family's two-param shape.
const dynamicSlotsCoexist: DynamicSlotsProps = {
  slots: {
    'cell-total': ({ value }) => {
      void value;
      return null;
    },
  },
};

// Suppress all "declared but never read" — these locals exist purely to
// pin down the typed shape of each fixture under tsc --strict --noEmit.
void [
  Counter,
  SearchInput,
  Dropdown,
  TodoList,
  Modal,
  Select,
  DynamicSlots,
  counterCtrl,
  counterUnc,
  counterBoth,
  counterBadType,
  counterBadKey,
  search,
  dropdown,
  dropdownBad,
  todoList,
  modal,
  selectStr,
  selectNum,
  selectGenericMismatch,
  dynamicSlotsFamily,
  dynamicSlotsFamilyBad,
  dynamicSlotsZeroParamFamily,
  dynamicSlotsCoexist,
];

// ---- Typed public surface phase 3 — pass-through HTML attributes --------
// Counter is a single-<div>-root, attr-inheriting component.
const counterAttrs: CounterProps = {
  value: 0,
  className: 'c',
  style: { color: 'red' },
  id: 'counter-1',
  'aria-label': 'Counter',
  onClick: (e) => void e.currentTarget,
};
void counterAttrs;
// @ts-expect-error — `href` is not a <div> attribute
const counterBadHref: CounterProps = { value: 0, href: '/x' };
void counterBadHref;

// ---- Typed props: `tsType:` on <props> (PropsTsType) -----------------------
// `tsType` narrows a constructor-typed prop in place; a model prop's change
// handler carries the same type.
import type PropsTsType from './fixtures/PropsTsType';
import type { PropsTsTypeProps, PageState } from './fixtures/PropsTsType';
const ptOk: PropsTsTypeProps = {
  selectionMode: 'single',
  virtual: 'rows',
  page: { pageIndex: 0, pageSize: 10 },
  onPageChange: (next: PageState) => void next.pageIndex.toFixed(),
  expanded: true,
  columns: [{ field: 'id' }],
  getRowId: (row, index) => `${index}`,
  formatter: (v) => v.toFixed(),
};
// @ts-expect-error — 'bogus' is not in the selectionMode union
const ptBadMode: PropsTsTypeProps = { selectionMode: 'bogus', formatter: (v) => String(v) };
// @ts-expect-error — columns entries need a `field`
const ptBadCols: PropsTsTypeProps = { columns: [{ header: 'x' }], formatter: (v) => String(v) };
// @ts-expect-error — the page handler receives a PageState, which has no 'nope'
const ptBadHandler: PropsTsTypeProps = { onPageChange: (n) => n.nope, formatter: (v) => String(v) };
const ptFn: typeof PropsTsType = (p) => { void p.page; return null as never; };
void [ptOk, ptBadMode, ptBadCols, ptBadHandler, ptFn];
