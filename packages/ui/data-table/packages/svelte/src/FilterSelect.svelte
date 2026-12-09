<script module lang="ts">
import type { DataTableLabels } from './helpers/labels';

/** The text FilterSelect renders: any subset of these `DataTableLabels` keys. Pass the `labels` key of the table's slot scope, or your own object. */
export type FilterSelectLabels = { [K in 'filterAll']?: DataTableLabels[K] | null };
</script>
<script lang="ts">
import { rozieAttr, rozieDisplay } from '@rozie/runtime-svelte';

interface Props {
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

let __defaultUniqueValues = (() => [])();

let {
  columnId = '',
  column = null,
  value = null,
  setFilter = null,
  uniqueValues = __defaultUniqueValues,
  columnLabel = '',
  labels = null
}: Props = $props();

import { createLabelsResolver } from './helpers/labels';
// The text this drop-in renders: the `labels` prop merged over the English defaults. Reads the
// prop and each key on every call, so an in-place change to a reactive object shows up.
const resolveLabelsProp = createLabelsResolver();
const L = () => resolveLabelsProp(labels);
// The <select> value binding coerced to a string. $props.value is typed `unknown`
// (opaque slot-scope), which the strict bundled-leaf tsc rejects against the native
// select `value` type on React/Solid — the fix is a plain function returning a
// string (uniform ×6, NOT a $computed; the EditorSelect/listbox value lesson).
const selectValue = () => value != null ? String(value) : '';
// Immediate-apply-on-change: read the selected value the global-filter way. An
// empty value (the leading "All" option) clears the column filter.
// Fix round 1: the <select> reads back TEXT, so on a numeric column choosing `1` used to filter by
// the string '1' — a text match that also kept 10..19 and 21. The chosen option is mapped back to
// its raw `uniqueValues` key, and a number filter value is an exact match.
const rawKeyFor = (text: any) => {
  const keys = Array.isArray(uniqueValues) ? uniqueValues : [];
  for (let i = 0; i < keys.length; i++) {
    if (String(keys[i]) === text) return keys[i];
  }
  return text;
};
const onChange = (e: any) => {
  const v = e && e.target ? e.target.value : '';
  if (v === '') {
    setFilter && setFilter(columnId, '');
  } else {
    setFilter && setFilter(columnId, rawKeyFor(v));
  }
};
// C-11 — the accessible name must be the column's HUMAN header, not its internal id.
// `columnId` is a lookup key (`unit_price`, `col_3`); a screen reader announcing it is
// reading an implementation detail aloud. table-core keeps the authored header on
// `column.columnDef.header`, which is a string for every declarative `<Column header>`;
// a header rendered by a function has no static text, so fall back to the id rather
// than invent one.
const a11yLabel = () => {
  if (typeof columnLabel === 'string' && columnLabel !== '') return columnLabel;
  return columnId;
};
</script>

<select class="rdt-col-filter" part="col-filter" aria-label={rozieAttr(a11yLabel())} value={rozieAttr(selectValue())} onchange={($event) => { onChange($event); }} data-rozie-s-d75b42b2><option value="" data-rozie-s-d75b42b2>{rozieDisplay(L().filterAll)}</option>{#each uniqueValues as opt (opt)}<option value={rozieAttr(opt)} data-rozie-s-d75b42b2>{rozieDisplay(opt)}</option>{/each}</select>
