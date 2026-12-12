// Fix round 1 (F3): the data-table docs recipe on Solid — `editorSlot={(scope) => <EditorText
// {...scope} />}`. Hand-written (a `.rozie` slot fill cannot take the scope whole); mounted by
// entry.solid.ts for `?example=TypedTextSpread`.
import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import DataTable from '../../../../packages/ui/data-table/src/DataTable.rozie';
import Column from '../../../../packages/ui/data-table/src/Column.rozie';
import EditorText from '../../../../packages/ui/data-table/src/EditorText.rozie';
import EditorNumber from '../../../../packages/ui/data-table/src/EditorNumber.rozie';

function Spread() {
  const [rows, setRows] = createSignal([
    { id: 1, name: 'Alpha', qty: 12 },
    { id: 2, name: 'Beta', qty: 7 },
  ]);
  return (
    <div>
      <pre data-testid="sp-model">{JSON.stringify(rows())}</pre>
      <div data-testid="spread-table">
        <DataTable
          interactionMode="grid"
          data={rows()}
          onDataChange={setRows}
          editorSlot={(scope: any) =>
            scope.columnId === 'name' ? <EditorText {...scope} /> : <EditorNumber {...scope} />
          }
        >
          <Column field="name" header="Name" editable editor="custom" />
          <Column field="qty" header="Qty" editable editor="custom" />
        </DataTable>
      </div>
    </div>
  );
}

export function mountSpread(el: HTMLElement): void {
  render(() => <Spread />, el);
}
