import type { ReactNode } from 'react';

export interface PageState {
  pageIndex: number;
  pageSize: number;
}
export interface ColumnConfig {
  field: string;
  header?: string;
}
export type VirtualMode = boolean | 'rows' | 'columns';
export type ExpandedMap = true | Record<string, boolean>;

export interface PropsTsTypeProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'selectionMode' | 'virtual' | 'page' | 'defaultPage' | 'onPageChange' | 'expanded' | 'defaultExpanded' | 'onExpandedChange' | 'columns' | 'getRowId' | 'formatter' | 'label' | 'children' | 'dangerouslySetInnerHTML'> {
  selectionMode?: ('none' | 'single' | 'multiple');
  virtual?: VirtualMode;
  page?: PageState;
  defaultPage?: PageState;
  onPageChange?: (next: PageState) => void;
  expanded?: ExpandedMap;
  defaultExpanded?: ExpandedMap;
  onExpandedChange?: (next: ExpandedMap) => void;
  columns?: ColumnConfig[];
  getRowId?: (((row: unknown, index: number) => string | null)) | null;
  formatter: ((value: number) => string);
  label?: string;
}

declare function PropsTsType(props: PropsTsTypeProps): JSX.Element;
export default PropsTsType;
