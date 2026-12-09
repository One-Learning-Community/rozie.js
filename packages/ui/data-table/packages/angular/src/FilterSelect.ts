import { Component, ViewEncapsulation, input } from '@angular/core';
import { rozieAttr as __rozieAttr, rozieDisplay as __rozieDisplay } from '@rozie/runtime-angular';

import { createLabelsResolver } from './helpers/labels';

// The text this drop-in renders: the `labels` prop merged over the English defaults. Reads the
// prop and each key on every call, so an in-place change to a reactive object shows up.

import type { DataTableLabels } from './helpers/labels';

/** The text FilterSelect renders: any subset of these `DataTableLabels` keys. Pass the `labels` key of the table's slot scope, or your own object. */
export type FilterSelectLabels = { [K in 'filterAll']?: DataTableLabels[K] | null };

@Component({
  selector: 'rozie-filter-select',
  standalone: true,
  template: `

    <select class="rdt-col-filter" part="col-filter" [attr.aria-label]="rozieAttr(a11yLabel())" [value]="selectValue()" (change)="onChange($event)">
      <option value="">{{ rozieDisplay(L().filterAll) }}</option>
      @for (opt of uniqueValues(); track opt) {
    <option [attr.value]="rozieAttr(opt)" [selected]="opt === selectValue()">{{ rozieDisplay(opt) }}</option>
    }
    </select>

  `,
  styles: [`
    :host(rozie-filter-select) { display: contents; }
  `],
})
export class FilterSelect {
  /**
   * The column id (mirrors the `#filter` slot scope) — used as the filter key and the select `aria-label`.
   */
  columnId: import('@angular/core').InputSignal<string> = input<string>('');
  /**
   * The table-core column object (opaque passthrough from the `#filter` slot scope).
   */
  column: import('@angular/core').InputSignal<unknown | null> = input<unknown | null>(null);
  /**
   * The current column filter value the select seeds from (String-coerced).
   */
  value: import('@angular/core').InputSignal<unknown | null> = input<unknown | null>(null);
  /**
   * `(columnId, value) => void` — apply the column filter on change; the leading empty "All" option clears it. Null-guarded at call sites.
   */
  setFilter: import('@angular/core').InputSignal<((...args: any[]) => any) | null> = input<((...args: any[]) => any) | null>(null);
  /**
   * The faceted distinct keys for this column (cross-filtered, keys only — no occurrence counts) used to build the `<option>` list.
   */
  uniqueValues: import('@angular/core').InputSignal<any[]> = input<any[]>((() => [])());
  /**
   * The column's human header, forwarded by the `#filter` slot scope — used as the control's accessible name in place of the internal column id.
   */
  columnLabel: import('@angular/core').InputSignal<string> = input<string>('');
  /**
   * The text this drop-in renders (`filterAll`), as a `FilterSelectLabels` (those keys of `DataTableLabels`; any subset). Forward the `labels` key of the `#filter` slot scope and it follows the table's own `labels` prop; keys left out, `null` or `undefined` keep the English default.
   */
  labels: import('@angular/core').InputSignal<FilterSelectLabels | null> = input<FilterSelectLabels | null>(null);

  resolveLabelsProp = createLabelsResolver();
  L = () => this.resolveLabelsProp(this.labels());
  // The <select> value binding coerced to a string. $props.value is typed `unknown`
  // (opaque slot-scope), which the strict bundled-leaf tsc rejects against the native
  // select `value` type on React/Solid — the fix is a plain function returning a
  // string (uniform ×6, NOT a $computed; the EditorSelect/listbox value lesson).
  selectValue = () => this.value() != null ? String(this.value()) : '';
  // Immediate-apply-on-change: read the selected value the global-filter way. An
  // empty value (the leading "All" option) clears the column filter.
  // Fix round 1: the <select> reads back TEXT, so on a numeric column choosing `1` used to filter by
  // the string '1' — a text match that also kept 10..19 and 21. The chosen option is mapped back to
  // its raw `uniqueValues` key, and a number filter value is an exact match.
  rawKeyFor = (text: any) => {
    const __uniqueValues = this.uniqueValues();
    const keys = Array.isArray(__uniqueValues) ? __uniqueValues : [];
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i]) === text) return keys[i];
    }
    return text;
  };
  onChange = (e: any) => {
    const __setFilter = this.setFilter();
    const __columnId = this.columnId();
    const v = e && e.target ? e.target.value : '';
    if (v === '') {
      __setFilter && __setFilter(__columnId, '');
    } else {
      __setFilter && __setFilter(__columnId, this.rawKeyFor(v));
    }
  };
  // C-11 — the accessible name must be the column's HUMAN header, not its internal id.
  // `columnId` is a lookup key (`unit_price`, `col_3`); a screen reader announcing it is
  // reading an implementation detail aloud. table-core keeps the authored header on
  // `column.columnDef.header`, which is a string for every declarative `<Column header>`;
  // a header rendered by a function has no static text, so fall back to the id rather
  // than invent one.
  a11yLabel = () => {
    const __columnLabel = this.columnLabel();
    if (typeof __columnLabel === 'string' && __columnLabel !== '') return __columnLabel;
    return this.columnId();
  };

  rozieDisplay(v: unknown): string { return __rozieDisplay(v); }

  rozieAttr(v: unknown): string | null { return __rozieAttr(v); }
}

export default FilterSelect;
