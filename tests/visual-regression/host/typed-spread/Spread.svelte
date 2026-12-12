<!-- Fix round 1 (F3): the data-table docs recipe on Svelte — `{#snippet editor(scope)}` with the
     scope spread into EditorText / EditorNumber (`{...scope}`). Hand-written (a `.rozie` slot fill
     cannot take the scope whole); mounted by entry.svelte.ts for ?example=TypedTextSpread. -->
<script lang="ts">
  import DataTable from '../../../../packages/ui/data-table/src/DataTable.rozie';
  import Column from '../../../../packages/ui/data-table/src/Column.rozie';
  import EditorText from '../../../../packages/ui/data-table/src/EditorText.rozie';
  import EditorNumber from '../../../../packages/ui/data-table/src/EditorNumber.rozie';

  let rows = $state([
    { id: 1, name: 'Alpha', qty: 12 },
    { id: 2, name: 'Beta', qty: 7 },
  ]);
</script>

<div>
  <pre data-testid="sp-model">{JSON.stringify(rows)}</pre>
  <div data-testid="spread-table">
    <DataTable interactionMode="grid" bind:data={rows}>
      <Column field="name" header="Name" editable editor="custom" />
      <Column field="qty" header="Qty" editable editor="custom" />
      {#snippet editor(scope)}
        {#if scope.columnId === 'name'}
          <EditorText {...scope} />
        {:else}
          <EditorNumber {...scope} />
        {/if}
      {/snippet}
    </DataTable>
  </div>
</div>
