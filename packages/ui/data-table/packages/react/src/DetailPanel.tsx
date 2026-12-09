import { rozieDisplay } from '@rozie/runtime-react';

interface DetailPanelProps {
  /**
   * The raw row object (the `#detail` slot scope `row` = `row.original`). This drop-in walks its own enumerable keys and String-coerces each value into a key/value definition list; a null row renders an empty list.
   */
  row?: (unknown) | null;
}

export default function DetailPanel(_props: DetailPanelProps): JSX.Element {
  const props: Omit<DetailPanelProps, 'row'> & { row: (unknown) | null } = {
    ..._props,
    row: _props.row ?? null,
  };

  // Plain setup-once helper (NOT $computed — a $computed can't be aliased; the
  // EditorSelect plain-function lesson). Build `[{ key, value }]` from the row's own
  // enumerable keys, String-coercing each value. A null row yields an empty list.
  // C-20: a nested object or array value printed "[object Object]". It is shown as JSON instead
  // (a Date keeps its own string; a value JSON cannot print falls back to String).
  function showValue(v: any) {
    if (v == null) return '';
    if (typeof v !== 'object' || v instanceof Date) return String(v);
    try {
      const json = JSON.stringify(v);
      return json === undefined ? String(v) : json;
    } catch (err: any) {
      return String(v);
    }
  }
  function entries() {
    const r = props.row;
    if (!r) return [];
    return Object.keys(r).map((key: any) => ({
      key,
      value: showValue(r[key])
    }));
  }

  return (
    <>
    <dl className={"rdt-detail-panel"} data-rozie-s-8f65bdaa="">
      
      {entries().map((pair) => <div key={pair.key} className={"rdt-detail-entry"} data-rozie-s-8f65bdaa="">
        <dt className={"rdt-detail-key"} data-rozie-s-8f65bdaa="">{rozieDisplay(pair.key)}</dt>
        <dd className={"rdt-detail-value"} data-rozie-s-8f65bdaa="">{rozieDisplay(pair.value)}</dd>
      </div>)}
    </dl>
    </>
  );
}
