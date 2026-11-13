/**
 * svelte-ts consumer-types — TYPES-02 / D-94 / D-85 Svelte best-effort
 *
 * Type-only assertions over compiled Svelte 5 fixtures. Loaded by
 * `svelte-check --tsconfig ./tsconfig.strict.json` (NOT vitest) — every
 * compile-time assertion must pass.
 *
 * Per D-84 (hybrid type strategy): Svelte's emitted SFC carries
 * `let { value }: Props = $props()` inline; svelte-check resolves the prop
 * shape from the `<script lang="ts">` body at the consumer-import site.
 * There is NO sibling .d.ts for Svelte (D-90 no-op). The typed contract is
 * the .svelte source itself.
 *
 * Coverage:
 *   - prop-shape extraction via Svelte 5's `ComponentProps<typeof X>` type
 *   - model:true binding via `$bindable()` (Svelte 5 idiom — D-31 Svelte analog)
 *   - wrong-type assignment rejected
 *
 * Per D-85: Svelte generic preservation is BEST-EFFORT in v1 — the
 * `<script generics="T" lang="ts">` syntax is supported by svelte-check but
 * the .rozie parser does not yet emit `generics="T"`. The Select<T> path is
 * deferred to v2 (commented out below) and documented as a v2 follow-up
 * once a real-world generic component surfaces friction.
 *
 * Previously the Svelte emit had pre-existing type bugs (debounce/throttle
 * spread-arg typing, r-for unknown narrowing, `passive` on
 * removeEventListener) that forced SearchInput/Dropdown/TodoList exclusion.
 * Those root causes were fixed during the 2026-05-18 svelte-check gate
 * rollout (commit 6b50a15) — all three fixtures now typecheck cleanly and
 * are pinned below alongside Counter + Modal.
 */
import type { ComponentProps } from 'svelte';
import Counter from './fixtures/Counter.svelte';
import SearchInput from './fixtures/SearchInput.svelte';
import Dropdown from './fixtures/Dropdown.svelte';
import TodoList from './fixtures/TodoList.svelte';
import Modal from './fixtures/Modal.svelte';
import DynamicSlots from './fixtures/DynamicSlots.svelte';

// ---- Counter: model:true via $bindable() (TYPES-02) -------------------
// Svelte 5's `$bindable()` exposes the prop as a two-way bind point at the
// consumer site. ComponentProps<> sees the typed props from `let {...}: Props = $props()`.
type CounterProps = ComponentProps<typeof Counter>;
const counterCtrl: CounterProps = {
  value: 5,
  step: 1,
};
const counterUnc: CounterProps = {};
// @ts-expect-error — wrong type for `value`
const counterBadType: CounterProps = { value: 'bad' };

// ---- Modal: model:true (open) + lifecycle props -----------------------
type ModalProps = ComponentProps<typeof Modal>;
const modal: ModalProps = {
  open: false,
  closeOnEscape: true,
  closeOnBackdrop: true,
  lockBodyScroll: false,
  title: 'Hello',
};

// ---- TYPES-03 generic Select<T> — DEFERRED v2 (D-85 Svelte best-effort)
// The Phase 6 emitter does NOT emit `<script generics="T">` for Svelte;
// generic preservation is best-effort and tooling is younger than React+Vue.
// Once a real-world generic component surfaces friction (or v2 parser adds
// `generic="T"` syntax to .rozie), uncomment and wire this:
//
// import Select from './fixtures/Select.svelte';
// type SelectProps<T> = ComponentProps<typeof Select<T>>;
// const selectStr: SelectProps<string> = { selected: 'a', items: ['a', 'b'] };
// const selectNum: SelectProps<number> = { selected: 1, items: [1, 2] };
// // @ts-expect-error — type-mismatch
// const selectBad: SelectProps<number> = { selected: 'bad' };

// ---- DynamicSlots: R6 template-literal-keyed family type surface (AC-10) -
// The FULL positive/negative/zero-param/coexistence proof (a real
// `{#snippet cellStatusSnippet({ row, value })}` block passed via
// `snippets={{ 'cell-status': cellStatusSnippet }}`, plus a `@ts-expect-error`
// misspelled-param negative, the `row-*` zero-param family, and the
// `cell-total` static-coexistence case) lives in
// `fixtures-support/DynamicSlotsWrapper.svelte` /
// `DynamicSlotsMismatchWrapper.svelte` — a real Snippet value can only be
// constructed via an actual `{#snippet}` block (Svelte's `Snippet` type is
// an opaque/branded function type, not a plain arrow function literal), so
// the proof lives in a `.svelte` file rather than this plain `.ts` module.
type DynamicSlotsProps = ComponentProps<typeof DynamicSlots>;
const dynamicSlots: DynamicSlotsProps = { row: { status: 'ok' }, total: 3 };

// Suppress "declared but never read" for shape-pin locals.
void [
  Counter,
  SearchInput,
  Dropdown,
  TodoList,
  Modal,
  DynamicSlots,
  counterCtrl,
  counterUnc,
  counterBadType,
  modal,
  dynamicSlots,
];

// ---- Typed public surface phase 3 — pass-through HTML attributes --------
// Counter is a single-<div>-root, attr-inheriting component.
const counterAttrs: CounterProps = { value: 0, class: 'c', style: 'color: red', id: 'counter-1', 'aria-label': 'Counter' };
void counterAttrs;
// @ts-expect-error — `href` is not a <div> attribute (was accepted by the old index signature)
const counterBadHref: CounterProps = { value: 0, href: '/x' };
void counterBadHref;

// ---- Typed public surface phase 1 — typed emits / <types> / handle --------
// `onping` payload is `PingPayload` (a `<types>` name exported from the module
// `<script module>` block); `onreset` is no-payload. A bad payload field is a
// type error.
import TypedEvents, { type PingPayload, type Count } from './fixtures/TypedEvents.svelte';
type TE = ComponentProps<typeof TypedEvents>;
const te: TE = { onping: (p) => p.count.toFixed(), onreset: () => {} };
// @ts-expect-error — payload has no 'nope'
const teBad: TE = { onping: (p) => p.nope };
// @ts-expect-error — `reset` has no payload, so a handler requiring an argument is rejected
const teBadReset: TE = { onreset: (x: number) => x };
const tePayload: PingPayload = { count: 1 satisfies Count, label: 'x' };
void [te, teBad, teBadReset, tePayload];

// ---- Typed props: `tsType:` on <props> (PropsTsType) -----------------------
// `tsType` narrows a constructor-typed prop in place.
import PropsTsType, { type PageState } from './fixtures/PropsTsType.svelte';
type PT = ComponentProps<typeof PropsTsType>;
const ptOk: PT = {
  selectionMode: 'single',
  virtual: 'rows',
  page: { pageIndex: 0, pageSize: 10 } satisfies PageState,
  columns: [{ field: 'id' }],
  getRowId: (row, index) => `${index}`,
  formatter: (v) => v.toFixed(),
};
// @ts-expect-error — 'bogus' is not in the selectionMode union
const ptBadMode: PT = { selectionMode: 'bogus' };
// @ts-expect-error — columns entries need a `field`
const ptBadCols: PT = { columns: [{ header: 'x' }] };
// @ts-expect-error — page is a PageState
const ptBadPage: PT = { page: { pageIndex: 'zero', pageSize: 10 } };
void [ptOk, ptBadMode, ptBadCols, ptBadPage];
