import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { SignalWatcher, effect, signal, untracked } from '@lit-labs/preact-signals';
import { rozieAttr } from '@rozie/runtime-lit';
import { createLabelsResolver } from './helpers/labels';
import { parseNumberDraft } from './helpers/numberDraft';

// The text this drop-in renders: the `labels` prop merged over the English defaults. Reads the
// prop and each key on every call, so an in-place change to a reactive object shows up.

import type { DataTableLabels } from './helpers/labels';

/** The text FilterNumberRange renders: any subset of these `DataTableLabels` keys. Pass the `labels` key of the table's slot scope, or your own object. */
export type FilterNumberRangeLabels = { [K in 'rangeMin' | 'rangeMax']?: DataTableLabels[K] | null };

@customElement('rozie-filter-number-range')
export default class FilterNumberRange extends SignalWatcher(LitElement) {
  static styles = css`
:host{display:contents}
`;

  /**
   * The column id (mirrors the `#filter` slot scope) — used as the filter key and the input `aria-label` base.
   */
  @property({ type: String, reflect: true, attribute: 'column-id' }) columnId: string = '';
  /**
   * The table-core column object (opaque passthrough from the `#filter` slot scope).
   */
  @property({ type: Object }) column: unknown = null;
  /**
   * The current column filter value (`[min, max]` tuple or null) the two inputs seed from (setup-once).
   */
  @property({ type: Object }) value: unknown = null;
  /**
   * `(columnId, value) => void` — apply the column filter as a `[min, max]` tuple (each side coerced to a Number or `undefined`, so a one-sided range works); both empty clears the filter. Null-guarded at call sites.
   */
  @property({ type: Function, attribute: 'set-filter' }) setFilter: ((...args: any[]) => any) | null = null;
  /**
   * The faceted `[min, max]` bounds for this column (`[number, number]` or null) — drives the input placeholders only.
   */
  @property({ type: Object, attribute: 'min-max' }) minMax: unknown = null;
  /**
   * The column's human header, forwarded by the `#filter` slot scope — used as the control's accessible name in place of the internal column id.
   */
  @property({ type: String, reflect: true, attribute: 'column-label' }) columnLabel: string = '';
  /**
   * The text this drop-in renders (`rangeMin`, `rangeMax`), as a `FilterNumberRangeLabels` (those keys of `DataTableLabels`; any subset). Forward the `labels` key of the `#filter` slot scope and it follows the table's own `labels` prop; keys left out, `null` or `undefined` keep the English default.
   */
  @property({ type: Object }) labels: FilterNumberRangeLabels | null = null;
  private _minDraft = signal('');
  private _maxDraft = signal('');
  private _minTouched = signal(false);
  private _maxTouched = signal(false);
private __rozieWatchPrev_0: unknown;
private __rozieWatchInitial_0 = true;
private __rozieFirstUpdateDone = false;

  private _disconnectCleanups: Array<() => void> = [];
  // Re-parenting guard: set true once the deferred teardown has actually
  // run (a genuine un-mount), so a subsequent reconnect knows to re-arm.
  private _rozieTornDown = false;

  connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated && this._rozieTornDown) { this._rozieTornDown = false; this.firstUpdated(); }
  }

  firstUpdated(): void {
    this._rozieTornDown = false;
    if (!this.isConnected) { this._rozieTornDown = true; return; }

    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => Array.isArray(this.value) ? String(this.value[0]) + '\u0000' + String(this.value[1]) : '')(); untracked(() => { this.__rozieWatchPrev_0 = __watchVal; if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } (() => {
      this._minTouched.value = false;
      this._maxTouched.value = false;
    })(); }); }));
  }

  updated(changedProperties: Map<string, unknown>): void {
    if (this.__rozieFirstUpdateDone && (changedProperties.has('value'))) { const __watchVal = untracked(() => Array.isArray(this.value) ? String(this.value[0]) + '\u0000' + String(this.value[1]) : ''); if (!Object.is(__watchVal, this.__rozieWatchPrev_0)) { this.__rozieWatchPrev_0 = __watchVal; untracked(() => (() => {
      this._minTouched.value = false;
      this._maxTouched.value = false;
    })()); } }
    this.__rozieFirstUpdateDone = true;
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    queueMicrotask(() => {
      if (this.isConnected || this._rozieTornDown) return;
      this._rozieTornDown = true;
      for (const fn of this._disconnectCleanups) fn();
      this._disconnectCleanups = [];
      this.__rozieWatchInitial_0 = true;
    });
  }

  render() {
    return html`<span style="display:flex; align-items: center" data-rozie-s-97b2c090><input class="rdt-col-filter" part="col-filter" type="number" aria-label=${rozieAttr(this.L().rangeMin(this.a11yLabel()))} placeholder=${rozieAttr(this.minPlaceholder())} .value=${this.minDraftValue()} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onMinInput($event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onKeydown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onBlur(); }} data-rozie-s-97b2c090 /><span data-rozie-s-97b2c090> - </span><input class="rdt-col-filter" part="col-filter" type="number" aria-label=${rozieAttr(this.L().rangeMax(this.a11yLabel()))} placeholder=${rozieAttr(this.maxPlaceholder())} .value=${this.maxDraftValue()} @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onMaxInput($event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onKeydown($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onBlur(); }} data-rozie-s-97b2c090 /></span>`;
  }

  resolveLabelsProp = createLabelsResolver();

  L = () => this.resolveLabelsProp(this.labels);

  // ── C-08 + N-04: both drafts are DERIVED from `$props.value`, with a `touched` latch ─────
  //
  // C-08 — this component mounts once per rendered filter row and is NOT remounted when the
  // filter changes, and both drafts were seeded setup-once. A programmatic reset or an external
  // `columnFilters` write moved the real filter while these two inputs went on displaying the
  // old numbers. See FilterText for the full reasoning; `FilterSelect` was never affected
  // because it reads `$props.value` live, which is the pattern adopted here.
  //
  // N-04 — the setup-once seed was ALSO wrong on Angular from the start: the emitter places
  // setup-once statements in the CONSTRUCTOR, where an `input()` signal still returns its
  // DEFAULT. Measured on the sibling EditorDate.
  //
  // The watch clears `touched` rather than writing the drafts, so the derived readers pick the
  // new value up on their own. It is keyed on the TUPLE ELEMENTS, not the array identity: the
  // funnel writes a fresh `[min, max]` array for every apply, so an identity key would fire on
  // every apply, and a consumer mutating a tuple in place would be missed by it anyway. The key
  // is a joined STRING rather than an array — an array-returning watch getter is compared by
  // identity on Lit, so a fresh array every read means it can never report "unchanged" (measured:
  // the range half of the C-08 case stayed red on lit alone with an array key).
  // C-06: each side reads its OWN latch. One shared `touched` made the side the user had not
  // typed in read its stale local draft ('' on a fresh mount), so with [20, 60] applied, typing a
  // new max and leaving applied [undefined, max] and the min bound was lost.
  appliedSide = (i: any) => Array.isArray(this.value) && this.value[i] != null ? String(this.value[i]) : '';

  minDraftValue = () => this._minTouched.value ? this._minDraft.value : this.appliedSide(0);

  maxDraftValue = () => this._maxTouched.value ? this._maxDraft.value : this.appliedSide(1);

  // Untyped handler params neutralize to `any` (the global-filter idiom).
  // C-01 — the range used to commit from `@change`, which is NOT the same event across
  // targets for a text/number input: React maps `onChange` onto the native `input`
  // event, so on React it fired on EVERY keystroke, in the same tick as the `@input`
  // handler's `$data` write. `$data` is an async `useState` write there, so the commit
  // re-read the PREVIOUS keystroke's draft and the filter ran one keystroke behind (the
  // first keystroke cleared it). The other five use the real `change` event — blur or
  // Enter — and were already correct.
  //
  // Fixed by committing on the events that mean the same thing everywhere, Enter and
  // blur, which is also the contract FilterText already uses; and by making applyRange
  // take both drafts as arguments so it can never re-read a value written in its own
  // tick. That combination is target-independent rather than a React special case.
  onMinInput = (e: any) => {
  this._minDraft.value = e && e.target ? e.target.value : '';
  this._minTouched.value = true;
};

  onMaxInput = (e: any) => {
  this._maxDraft.value = e && e.target ? e.target.value : '';
  this._maxTouched.value = true;
};

  // Commit the range on Enter or blur — the same commit-on-commit contract FilterText
  // uses, NOT per keystroke. Both read the drafts in a tick where nothing has just
  // written them, so every target reads the settled value.
  onKeydown = (e: any) => {
  // C-17: a key that is part of an IME composition (the Enter that confirms a candidate) is the IME's.
  if (e && (e.isComposing || e.nativeEvent && e.nativeEvent.isComposing || e.keyCode === 229)) return;
  if (e && e.key === 'Enter') this.applyRange(this.minDraftValue(), this.maxDraftValue());
};

  onBlur = () => {
  this.applyRange(this.minDraftValue(), this.maxDraftValue());
};

  // Plain string-coercion functions for the placeholders (NOT $computed — the
  // EditorSelect/listbox lesson; opaque slot-scope props rejected by strict leaf tsc).
  minPlaceholder = () => Array.isArray(this.minMax) && this.minMax[0] != null ? String(this.minMax[0]) : '';

  maxPlaceholder = () => Array.isArray(this.minMax) && this.minMax[1] != null ? String(this.minMax[1]) : '';

  // Convert a draft to a Number or undefined (empty string → undefined so a
  // one-sided range works). Both undefined → clear the filter.
  // Takes both drafts as ARGUMENTS — never re-reads $data — so it is correct on all six
  // targets regardless of when in the tick it runs. Callers that have just written a
  // draft pass the value they wrote.
  // The same number parser the number editors use: '' (and text that is not a number) is an
  // open bound.
  boundOf = (draft: any) => {
  const parsed = parseNumberDraft(draft);
  return parsed.ok && parsed.value != null ? parsed.value : undefined;
};

  // C-07: an apply that would not change the filter does nothing. Blur used to re-apply the same
  // range every time, which fired column-search-change with an equal payload and sent a paginated
  // table back to page 1 (and released a held view) when the user had only clicked into the input.
  sameBound = (a: any, b: any) => a == null && b == null || a === b;

  applyRange = (minDraft: any, maxDraft: any) => {
  const minNum = this.boundOf(minDraft);
  const maxNum = this.boundOf(maxDraft);
  const cur = Array.isArray(this.value) ? this.value : null;
  const curMin = cur && cur[0] != null && cur[0] !== '' ? Number(cur[0]) : undefined;
  const curMax = cur && cur[1] != null && cur[1] !== '' ? Number(cur[1]) : undefined;
  if (this.sameBound(minNum, curMin) && this.sameBound(maxNum, curMax)) return;
  if (minNum === undefined && maxNum === undefined) {
    this.setFilter && this.setFilter(this.columnId, '');
  } else {
    this.setFilter && this.setFilter(this.columnId, [minNum, maxNum]);
  }
};

  // C-11 — the accessible name must be the column's HUMAN header, not its internal id.
  // `columnId` is a lookup key (`unit_price`, `col_3`); a screen reader announcing it is
  // reading an implementation detail aloud. table-core keeps the authored header on
  // `column.columnDef.header`, which is a string for every declarative `<Column header>`;
  // a header rendered by a function has no static text, so fall back to the id rather
  // than invent one.
  a11yLabel = () => {
  if (typeof this.columnLabel === 'string' && this.columnLabel !== '') return this.columnLabel;
  return this.columnId;
};
}
