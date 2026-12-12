<!-- Fix round 1 (F3): the data-table docs recipe on Vue — `<template #editor="scope">` with the
     scope bound whole into EditorText / EditorNumber (`v-bind="scope"`). Hand-written (a `.rozie`
     slot fill cannot take the scope whole); mounted by entry.vue.ts for ?example=TypedTextSpread. -->
<script setup lang="ts">
import { ref } from 'vue';
import DataTable from '../../../../packages/ui/data-table/src/DataTable.rozie';
import Column from '../../../../packages/ui/data-table/src/Column.rozie';
import EditorText from '../../../../packages/ui/data-table/src/EditorText.rozie';
import EditorNumber from '../../../../packages/ui/data-table/src/EditorNumber.rozie';

const rows = ref([
  { id: 1, name: 'Alpha', qty: 12 },
  { id: 2, name: 'Beta', qty: 7 },
]);
</script>

<template>
  <div>
    <pre data-testid="sp-model">{{ JSON.stringify(rows) }}</pre>
    <div data-testid="spread-table">
      <DataTable interaction-mode="grid" v-model:data="rows">
        <Column field="name" header="Name" :editable="true" editor="custom" />
        <Column field="qty" header="Qty" :editable="true" editor="custom" />
        <template #editor="scope">
          <EditorText v-if="scope.columnId === 'name'" v-bind="scope" />
          <EditorNumber v-else v-bind="scope" />
        </template>
      </DataTable>
    </div>
  </div>
</template>
