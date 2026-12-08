<template>

<dl class="rdt-detail-panel">
  
  <div v-for="pair in entries()" :key="pair.key" class="rdt-detail-entry">
    <dt class="rdt-detail-key">{{ pair.key }}</dt>
    <dd class="rdt-detail-value">{{ pair.value }}</dd>
  </div>
</dl>

</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    /**
     * The raw row object (the `#detail` slot scope `row` = `row.original`). This drop-in walks its own enumerable keys and String-coerces each value into a key/value definition list; a null row renders an empty list.
     */
    row?: Record<string, any> | null;
  }>(),
  { row: null }
);

// Plain setup-once helper (NOT $computed — a $computed can't be aliased; the
// EditorSelect plain-function lesson). Build `[{ key, value }]` from the row's own
// enumerable keys, String-coercing each value. A null row yields an empty list.
// C-20: a nested object or array value printed "[object Object]". It is shown as JSON instead
// (a Date keeps its own string; a value JSON cannot print falls back to String).
const showValue = (v: any) => {
  if (v == null) return '';
  if (typeof v !== 'object' || v instanceof Date) return String(v);
  try {
    const json = JSON.stringify(v);
    return json === undefined ? String(v) : json;
  } catch (err: any) {
    return String(v);
  }
};
const entries = () => {
  const r = props.row;
  if (!r) return [];
  return Object.keys(r).map((key: any) => ({
    key,
    value: showValue(r[key])
  }));
};
</script>
