<template>

<input ref="inputElRef" class="rdt-cell-editor" type="text" data-editing-cell="" :aria-label="(a11yLabel()) ?? undefined" :value="draftValue()" @input="onInput($event)" @keydown="onKeydown($event)" @focus="onFocus($event)" @blur="onBlur()" />

</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false });

import { onMounted, ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    /**
     * The column id (mirrors the `#editor` slot scope). Used as the input `aria-label` fallback.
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
     * The current cell value the editor seeds its local draft from (setup-once).
     */
    value?: Record<string, any> | null;
    /**
     * `(value) => void` — commit the edited cell value (from the `#editor` slot scope). Null-guarded at call sites.
     */
    commit?: ((...args: any[]) => any) | null;
    /**
     * `() => void` — revert the edit and close the editor (from the `#editor` slot scope). Null-guarded at call sites.
     */
    cancel?: ((...args: any[]) => any) | null;
    /**
     * Focus this editor's primary input when true — the host sets it for the one editor that should hold focus; reactive.
     */
    autofocus?: boolean;
    /**
     * The text the user typed to open this editor, from the `#editor` slot scope. A string starts the draft from it instead of `value`, with the caret at the end; `null` (the default) starts from `value`.
     */
    typedText?: string | null;
    /**
     * The column's human header, forwarded by the slot scope — used as the control's accessible name in place of the internal column id.
     */
    columnLabel?: string;
  }>(),
  { columnId: '', column: null, row: null, value: null, commit: null, cancel: null, autofocus: false, typedText: null, columnLabel: '' }
);

const draft = ref('');
const touched = ref(false);

const inputElRef = ref<HTMLInputElement>();

// Seed the draft once at setup from the incoming value (setup-once, NOT in the
// template). Normalize null/undefined to '' so the input value binds to a string.
// ── N-04: the draft is DERIVED, not seeded setup-once ───────────────────────────────────
// A top-level `$data.draft = <read of $props.x>` is setup-once, and on ANGULAR the emitter
// places setup-once statements in the CONSTRUCTOR, where an `input()` signal still returns its
// DEFAULT — Angular sets inputs after construction. Measured on the sibling EditorDate: it
// opened EMPTY on angular for every row while vue and lit seeded correctly. Reading the prop
// through a derived function is correct on all six by construction, with no flash of an empty
// control on the fine-grained targets and no per-target branch — the pattern `FilterSelect`
// already uses (`selectValue()`), which is why FilterSelect was the one drop-in unaffected.
// `touched` keeps the live prop read from overwriting the user once they start typing.
// 0.11.0: a typed opening (`typedText` a string) starts the draft from the typed text instead.
const typedOpen = () => typeof props.typedText === 'string';
const draftValue = () => touched.value ? draft.value : typedOpen() ? String(props.typedText) : props.value != null ? String(props.value) : '';
// 0.11.0: once the input has focus the typed text is the user's draft — it stops following the
// prop — and the caret goes to its end (no select-all), as on the built-in editors.
const onFocus = (e: any) => {
  if (touched.value || !typedOpen()) return;
  const text = String(props.typedText);
  draft.value = text;
  touched.value = true;
  const el = e ? e.target : null;
  if (el && el.setSelectionRange) {
    const end = text.length;
    try {
      el.setSelectionRange(end, end);
    } catch (err: any) {}
  }
};
// Untyped handler param neutralizes to `any`, so reading e.target.value typechecks
// ×6 (the global-filter idiom). Never inline `$data.x = $event.target.value`.
const onInput = (e: any) => {
  draft.value = e && e.target ? e.target.value : '';
  touched.value = true;
};
// commit/cancel are Function props (default null) — guard before calling.
// C-08: an untouched editor commits the stored value as it is (a number 5 or a null stays
// itself; the text draft would have committed "5" / ""), which the host sees as no change.
const doCommit = () => {
  props.commit && props.commit(touched.value ? draft.value : typedOpen() ? draftValue() : props.value);
};
const doCancel = () => {
  props.cancel && props.cancel();
};
const onKeydown = (e: any) => {
  // C-17: a key that is part of an IME composition (the Enter that confirms a candidate) is the IME's.
  if (e && (e.isComposing || e.nativeEvent && e.nativeEvent.isComposing || e.keyCode === 229)) return;
  if (e && e.key === 'Enter') {
    e.preventDefault();
    doCommit();
  } else if (e && e.key === 'Escape') {
    e.preventDefault();
    doCancel();
  }
};
const onBlur = () => {
  doCommit();
};

// Editor-owns-focus contract: focus OUR OWN input when the host says we should hold focus.
// $onMount covers the initial open (autofocus already true on first render); the LAZY $watch
// (NOT { immediate: true } — an immediate watch fires PRE-mount, null ref on Lit/Solid) covers
// a REACTIVE refocus while already mounted (e.g. a row-mode validation failure that flips
// autofocus back onto this already-open drop-in).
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

onMounted(() => {
  if (props.autofocus) inputElRef.value?.focus();
});

watch(() => props.autofocus, (v: any) => {
  if (v) inputElRef.value?.focus();
}, { flush: 'post' });
</script>
