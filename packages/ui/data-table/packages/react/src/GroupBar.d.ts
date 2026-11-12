import type { ReactNode } from 'react';

export interface GroupBarProps {
  /**
   * The ordered active grouping key array (read-only source of truth from the `#groupBar` slot scope). This drop-in never keeps its own copy — it always reads this and writes through `applyGrouping` / `clearGrouping`.
   */
  grouping?: unknown[];
  /**
   * The columns offered as grouping targets — `[{ id, label }]` — rendered as draggable chips.
   */
  groupableColumns?: unknown[];
  /**
   * `(cols: string[]) => void` — the only add/reorder writer for the grouping order. Null-guarded at call sites.
   */
  applyGrouping?: ((...args: any[]) => any) | null;
  /**
   * `() => void` — the only clear writer; resets grouping to empty. Null-guarded at call sites.
   */
  clearGrouping?: ((...args: any[]) => any) | null;
  /**
   * The text this drop-in renders (`groupBy`, `activeGrouping`, `groupDropHint`, `groupToken`, `removeGrouping`, `clearGrouping`), as a `DataTableLabelsInput` (any subset of `DataTableLabels`). Forward the `labels` key of the `#groupBar` slot scope and it follows the table's own `labels` prop; keys left out, `null` or `undefined` keep the English default.
   */
  labels?: (Record<string, unknown>) | null;
}

declare function GroupBar(props: GroupBarProps): JSX.Element;
export default GroupBar;
