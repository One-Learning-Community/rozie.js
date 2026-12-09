<template>

<input ref="inputElRef" class="rdt-cell-editor" type="checkbox" data-editing-cell="" :aria-label="(a11yLabel()) ?? undefined" :checked="!!props.value" @change="onChange($event)" @keydown="onKeydown($event)" @blur="onBlur($event)" />

</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false });

import { onMounted, ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    /**
     * The column id (mirrors the `#editor` slot scope). Used as the input `aria-label`.
     */
    columnId?: string;
    /**
     * The table-core column object (opaque passthrough from the `#editor` slot scope).
     */
    column?: Record<string, any> | null;
    /**
     * The consumer's row data object (opaque passthrough from the `#editor` slot scope).
     */
    row?: Record<string, any> | null;
    /**
     * The current cell value — coerced to a real boolean via `!!` to seed the checkbox `checked` state.
     */
    value?: Record<string, any> | null;
    /**
     * `(value) => void` — commit the cell. This editor immediately commits the boolean checked state on `@change`. Null-guarded at call sites.
     */
    commit?: ((...args: any[]) => any) | null;
    /**
     * `() => void` — revert the edit (Escape). Null-guarded at call sites.
     */
    cancel?: ((...args: any[]) => any) | null;
    /**
     * Focus this editor's primary control when true — the host sets it for the one editor that should hold focus; reactive.
     */
    autofocus?: boolean;
    /**
     * The column's human header, forwarded by the slot scope — used as the control's accessible name in place of the internal column id.
     */
    columnLabel?: string;
  }>(),
  { columnId: '', column: null, row: null, value: null, commit: null, cancel: null, autofocus: false, columnLabel: '' }
);

const inputElRef = ref<HTMLInputElement>();

// Immediate-commit-on-change: read .checked the global-filter way, coerce to a
// real boolean, and commit it directly. A blur commits too (below).
const onChange = (e: any) => {
  props.commit && props.commit(!!(e && e.target ? e.target.checked : false));
};
// C-02: commit on blur like the other drop-ins. A checkbox commits on change already, so a blur
// usually has nothing new — but without it a click-away from an untouched checkbox left the
// editor open and the grid keymap dead. An unchanged value is a no-op commit that just closes.
// A5: "unchanged" is judged on the box the user sees: when the stored value shows as the same
// state (null/undefined shows unchecked, a truthy non-boolean shows checked), the stored value is
// committed as it is, so a blur never rewrites null as false or "yes" as true.
const onBlur = (e: any) => {
  if (!props.commit) return;
  const c = !!(e && e.target ? e.target.checked : props.value);
  props.commit(c === !!props.value ? props.value : c);
};
const onKeydown = (e: any) => {
  // C-17: a key that is part of an IME composition (the Enter that confirms a candidate) is the IME's.
  if (e && (e.isComposing || e.nativeEvent && e.nativeEvent.isComposing || e.keyCode === 229)) return;
  if (e && e.key === 'Escape') {
    e.preventDefault();
    props.cancel && props.cancel();
  }
};
// C-11 — the accessible name must be the column's HUMAN header, not its internal id.
// `columnId` is a lookup key (`unit_price`, `col_3`); a screen reader announcing it is
// reading an implementation detail aloud. table-core keeps the authored header on
// `column.columnDef.header`, which is a string for every declarative `<Column header>`;
// a header rendered by a function has no static text, so fall back to the id rather
// than invent one.
const a11yLabel = () => {
  if (typeof props.columnLabel === 'string' && props.columnLabel !== '') return props.columnLabel;
  return props.columnId;
};

// C-02 / editor-owns-focus: focus OUR OWN control when the host says we should hold it.
// $onMount covers the initial open (autofocus is already true on first render); the LAZY
// $watch (NOT { immediate: true } — an immediate watch fires PRE-mount and sees a null
// ref on Lit/Solid) covers a REACTIVE refocus while already mounted, e.g. a row-mode
// validation failure flipping autofocus back onto this already-open drop-in.

onMounted(() => {
  if (props.autofocus) inputElRef.value?.focus();
});

watch(() => props.autofocus, (v: any) => {
  if (v) inputElRef.value?.focus();
}, { flush: 'post' });
</script>
