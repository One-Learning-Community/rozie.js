/**
 * Forward-compat pin: the React export stays `forwardRef`-shaped at 1.0, and a
 * `Row` generic can be added later as a declaration intersection WITHOUT changing
 * what existing consumers write. `DT` is that future declaration. If a future
 * emitter change breaks the intersection pattern, this file stops compiling.
 *
 * Note: without an explicit type argument, inference picks the non-generic
 * overload (row stays `any`); consumers opt in with `<DT<Row> ...>`.
 */
import type { ComponentProps, ComponentRef, ReactElement, RefAttributes } from 'react';
import { DataTable, type DataTableProps, type DataTableHandle } from '@rozie-ui/data-table-react';
import type { Expect, Same } from './assert';

declare const DT: typeof DataTable &
  (<Row = any>(
    p: Omit<DataTableProps, 'data' | 'defaultData'> & { data?: Row[]; defaultData?: Row[] } & RefAttributes<DataTableHandle>,
  ) => ReactElement | null);

const rows = [{ id: 1, name: 'Ada' }];
const cols = [{ field: 'name', header: 'Name' }];

// Existing JSX forms (same as react.tsx) still compile against DT, with no type args.
export const uncontrolled = <DT defaultData={rows} columns={cols} />;
export const controlled = <DT data={rows} onDataChange={() => {}} columns={cols} />;
export const withRef = <DT ref={(h: DataTableHandle | null) => void h} defaultData={rows} />;

// Utility types still resolve through the intersection.
type P = ComponentProps<typeof DT>;
type R = ComponentRef<typeof DT>;
export type Checks = [
  Expect<Same<R, DataTableHandle>>,
  Expect<Same<(typeof DT)['displayName'], string | undefined>>,
  Expect<Same<P['selectionMode'], DataTableProps['selectionMode']>>,
];
export const displayName: string | undefined = DT.displayName;

// Opt-in generic: Row is enforced.
export const typedRows = <DT<{ id: number }> data={[{ id: 1 }]} />;
// @ts-expect-error id must be number when Row = { id: number }
export const badRows = <DT<{ id: number }> data={[{ id: 'x' }]} />;
