<script module lang="ts">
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
</script>
<script lang="ts">
import { applyListeners } from '@rozie/runtime-svelte';

interface Props extends Omit<import('svelte/elements').SvelteHTMLElements['div'], 'selectionMode' | 'virtual' | 'page' | 'expanded' | 'columns' | 'getRowId' | 'formatter' | 'label' | 'children'> {
  selectionMode?: ('none' | 'single' | 'multiple');
  virtual?: VirtualMode;
  page?: PageState;
  expanded?: ExpandedMap;
  columns?: ColumnConfig[];
  getRowId?: (((row: unknown, index: number) => string | null)) | null;
  formatter?: ((value: number) => string);
  label?: string;
}

let __defaultColumns = (() => [])();

let {
  selectionMode = 'none',
  virtual = false,
  page = $bindable((() => ({
  pageIndex: 0,
  pageSize: 10
}))()),
  expanded = $bindable((() => ({}))()),
  columns = __defaultColumns,
  getRowId = null,
  formatter,
  label = '',
  ...__rozieAttrs
}: Props = $props();

const nextPage = () => {
  page = {
    pageIndex: page.pageIndex + 1,
    pageSize: page.pageSize
  };
};
</script>

<div {...__rozieAttrs} class={["props-tstype", (__rozieAttrs)?.class]} use:applyListeners={__rozieAttrs} data-rozie-s-7bb1ee12><span data-rozie-s-7bb1ee12>{selectionMode} {String(virtual)} {columns.length} {label}</span><button onclick={($event) => { nextPage(); }} data-rozie-s-7bb1ee12>next</button></div>
