<template>

<div class="sel" v-bind="$attrs">
  {{ label() }} {{ count() }} {{ first() }} {{ both() }}
  <button @click="reset()">reset</button>
</div>

</template>

<script lang="ts">
export type Sel = {
  kind: 'none';
} | {
  kind: 'one';
  id: string;
} | {
  kind: 'many';
  ids: string[];
};
</script>

<script setup lang="ts">
import { computed, getCurrentInstance } from 'vue';

const __rozieVm = getCurrentInstance()!;
/** Whether the consumer binds a value (not `undefined`) to the two-way prop `name`. */
const __rozieBound = (name: string): boolean => {
  const raw = __rozieVm.vnode.props;
  if (!raw) return false;
  const kebab = name.replace(/\B([A-Z])/g, '-$1').toLowerCase();
  return (name in raw ? raw[name] : raw[kebab]) !== undefined;
};
const __rozieModel_sel = defineModel<Sel>('sel', { default: () => ({
  kind: 'none'
}) });
const sel = computed<Sel>({
  get: () => __rozieModel_sel.value,
  set: (v) => { if (__rozieBound('sel')) __rozieVm.emit('update:sel', v); else __rozieModel_sel.value = v; },
});

const label = (): string => sel.value.kind === 'one' ? sel.value.id : '';
const count = (): number => {
  if (sel.value.kind === 'many') return sel.value.ids.length;
  if (sel.value.kind !== 'one') return 0;
  return 1;
};
const first = (): string => {
  if (sel.value.kind === 'many') {
    return sel.value.ids[0] ?? '';
  }
  return '';
};
// Two hoistable guards in one block: the second local gets a fresh name.
const both = (): string => {
  if (sel.value.kind === 'one') return sel.value.id;
  if (sel.value.kind === 'many') return sel.value.ids.join(',');
  return '';
};
// A guarded region that REASSIGNS the model is not hoisted (the local would go stale).
const reset = (): void => {
  if (sel.value.kind !== 'none') {
    console.info(sel.value.kind);
    sel.value = {
      kind: 'none'
    };
  }
};
</script>
