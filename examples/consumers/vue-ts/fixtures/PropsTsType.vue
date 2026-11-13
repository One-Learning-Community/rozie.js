<template>

<div class="props-tstype" v-bind="$attrs">
  <span>{{ props.selectionMode }} {{ String(props.virtual) }} {{ props.columns.length }} {{ props.label }}</span>
  <button @click="nextPage()">next</button>
</div>

</template>

<script lang="ts">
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

<script setup lang="ts">
import { computed, getCurrentInstance } from 'vue';

const props = withDefaults(
  defineProps<{ selectionMode?: ('none' | 'single' | 'multiple'); virtual?: true | VirtualMode; columns?: ColumnConfig[]; getRowId?: ((row: unknown, index: number) => string | null) | null; formatter?: ((value: number) => string); label?: string }>(),
  { selectionMode: 'none', virtual: false, columns: () => [], getRowId: null, label: '' }
);

const __rozieVm = getCurrentInstance()!;
/** Whether the consumer binds a value (not `undefined`) to the two-way prop `name`. */
const __rozieBound = (name: string): boolean => {
  const raw = __rozieVm.vnode.props;
  if (!raw) return false;
  const kebab = name.replace(/\B([A-Z])/g, '-$1').toLowerCase();
  return (name in raw ? raw[name] : raw[kebab]) !== undefined;
};
const __rozieModel_page = defineModel<PageState>('page', { default: () => ({
  pageIndex: 0,
  pageSize: 10
}) });
const page = computed<PageState>({
  get: () => __rozieModel_page.value,
  set: (v) => { if (__rozieBound('page')) __rozieVm.emit('update:page', v); else __rozieModel_page.value = v; },
});
const __rozieModel_expanded = defineModel<true | ExpandedMap>('expanded', { default: () => ({}) });
const expanded = computed<true | ExpandedMap>({
  get: () => __rozieModel_expanded.value,
  set: (v) => { if (__rozieBound('expanded')) __rozieVm.emit('update:expanded', v); else __rozieModel_expanded.value = v; },
});

const nextPage = () => {
  page.value = {
    pageIndex: page.value.pageIndex + 1,
    pageSize: page.value.pageSize
  };
};
</script>
