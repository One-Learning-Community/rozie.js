// Fix round 1 (F3): the data-table docs recipe on React — the #editor render prop's whole scope
// SPREAD into EditorText / EditorNumber (`<EditorText {...scope} />`). A `.rozie` demo cannot
// express this (a slot fill that binds the whole scope, `#editor="scope"`, compiles with the
// binding dropped), so this is a hand-written React consumer mounted by entry.react.ts for
// `?example=TypedTextSpread`. Its test: "F3 the docs recipe forwards typedText to EditorText and
// EditorNumber" in specs/data-table-dropins.spec.ts.
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import DataTable from '../../../../packages/ui/data-table/src/DataTable.rozie';
import Column from '../../../../packages/ui/data-table/src/Column.rozie';
import EditorText from '../../../../packages/ui/data-table/src/EditorText.rozie';
import EditorNumber from '../../../../packages/ui/data-table/src/EditorNumber.rozie';

const ROWS = [
  { id: 1, name: 'Alpha', qty: 12 },
  { id: 2, name: 'Beta', qty: 7 },
];

function Spread() {
  const [rows, setRows] = useState(ROWS);
  return (
    <div>
      <pre data-testid="sp-model">{JSON.stringify(rows)}</pre>
      <div data-testid="spread-table">
        <DataTable
          interactionMode="grid"
          data={rows}
          onDataChange={setRows}
          renderEditor={(scope: any) =>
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
  createRoot(el).render(h(Spread));
}
