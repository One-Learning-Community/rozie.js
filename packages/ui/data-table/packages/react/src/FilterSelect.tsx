import { useCallback, useState } from 'react';
import { rozieAttr, rozieDisplay } from '@rozie/runtime-react';
import { createLabelsResolver } from './helpers/labels';

// The text this drop-in renders: the `labels` prop merged over the English defaults. Reads the
// prop and each key on every call, so an in-place change to a reactive object shows up.

import type { DataTableLabels } from './helpers/labels';

/** The text FilterSelect renders: any subset of these `DataTableLabels` keys. Pass the `labels` key of the table's slot scope, or your own object. */
export type FilterSelectLabels = { [K in 'filterAll']?: DataTableLabels[K] | null };

interface FilterSelectProps {
  /**
   * The column id (mirrors the `#filter` slot scope) — used as the filter key and the select `aria-label`.
   */
  columnId?: string;
  /**
   * The table-core column object (opaque passthrough from the `#filter` slot scope).
   */
  column?: (unknown) | null;
  /**
   * The current column filter value the select seeds from (String-coerced).
   */
  value?: (unknown) | null;
  /**
   * `(columnId, value) => void` — apply the column filter on change; the leading empty "All" option clears it. Null-guarded at call sites.
   */
  setFilter?: ((...args: any[]) => any) | null;
  /**
   * The faceted distinct keys for this column (cross-filtered, keys only — no occurrence counts) used to build the `<option>` list.
   */
  uniqueValues?: any[];
  /**
   * The column's human header, forwarded by the `#filter` slot scope — used as the control's accessible name in place of the internal column id.
   */
  columnLabel?: string;
  /**
   * The text this drop-in renders (`filterAll`), as a `FilterSelectLabels` (those keys of `DataTableLabels`; any subset). Forward the `labels` key of the `#filter` slot scope and it follows the table's own `labels` prop; keys left out, `null` or `undefined` keep the English default.
   */
  labels?: (FilterSelectLabels) | null;
}

export default function FilterSelect(_props: FilterSelectProps): JSX.Element {
  const __defaultUniqueValues = useState(() => (() => [])())[0];
  const props: Omit<FilterSelectProps, 'columnId' | 'column' | 'value' | 'setFilter' | 'uniqueValues' | 'columnLabel' | 'labels'> & { columnId: string; column: (unknown) | null; value: (unknown) | null; setFilter: ((...args: any[]) => any) | null; uniqueValues: any[]; columnLabel: string; labels: (FilterSelectLabels) | null } = {
    ..._props,
    columnId: _props.columnId ?? '',
    column: _props.column ?? null,
    value: _props.value ?? null,
    setFilter: _props.setFilter ?? null,
    uniqueValues: _props.uniqueValues ?? __defaultUniqueValues,
    columnLabel: _props.columnLabel ?? '',
    labels: _props.labels ?? null,
  };

  // The text this drop-in renders: the `labels` prop merged over the English defaults. Reads the
  // prop and each key on every call, so an in-place change to a reactive object shows up.
  const resolveLabelsProp = createLabelsResolver();
  function L() {
    return resolveLabelsProp(props.labels);
  }

  // The <select> value binding coerced to a string. $props.value is typed `unknown`
  // (opaque slot-scope), which the strict bundled-leaf tsc rejects against the native
  // select `value` type on React/Solid — the fix is a plain function returning a
  // string (uniform ×6, NOT a $computed; the EditorSelect/listbox value lesson).
  function selectValue() {
    return props.value != null ? String(props.value) : '';
  }

  // Immediate-apply-on-change: read the selected value the global-filter way. An
  // empty value (the leading "All" option) clears the column filter.
  // Fix round 1: the <select> reads back TEXT, so on a numeric column choosing `1` used to filter by
  // the string '1' — a text match that also kept 10..19 and 21. The chosen option is mapped back to
  // its raw `uniqueValues` key, and a number filter value is an exact match.
  function rawKeyFor(text: any) {
    const keys = Array.isArray(props.uniqueValues) ? props.uniqueValues : [];
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i]) === text) return keys[i];
    }
    return text;
  }
  const { setFilter: _rozieProp_setFilter } = props;
    const onChange = useCallback((e: any) => {
    const v = e && e.target ? e.target.value : '';
    if (v === '') {
      _rozieProp_setFilter && _rozieProp_setFilter(props.columnId, '');
    } else {
      _rozieProp_setFilter && _rozieProp_setFilter(props.columnId, rawKeyFor(v));
    }
  }, [_rozieProp_setFilter, props.columnId, rawKeyFor]);
  // C-11 — the accessible name must be the column's HUMAN header, not its internal id.
  // `columnId` is a lookup key (`unit_price`, `col_3`); a screen reader announcing it is
  // reading an implementation detail aloud. table-core keeps the authored header on
  // `column.columnDef.header`, which is a string for every declarative `<Column header>`;
  // a header rendered by a function has no static text, so fall back to the id rather
  // than invent one.
  function a11yLabel() {
    if (typeof props.columnLabel === 'string' && props.columnLabel !== '') return props.columnLabel;
    return props.columnId;
  }

  return (
    <>
    <select className={"rdt-col-filter"} part="col-filter" aria-label={rozieAttr(a11yLabel())} value={selectValue()} onChange={($event) => { onChange($event); }} data-rozie-s-d75b42b2="">
      <option value="" data-rozie-s-d75b42b2="">{rozieDisplay(L().filterAll)}</option>
      {props.uniqueValues.map((opt) => <option key={opt} value={rozieAttr(opt)} data-rozie-s-d75b42b2="">{rozieDisplay(opt)}</option>)}
    </select>
    </>
  );
}
