/**
 * README rendering + docs-table validation for @rozie-ui/data-table.
 *
 * Everything structural is derived from a SINGLE parse of DataTable.rozie
 * (`ir.props` / `ir.slots` / `ir.emits` / `ir.expose`) so the per-leaf READMEs
 * cannot drift from the compiled output. Only the event + handle prose comes
 * from the hand-kept manifests.
 *
 * Pure glue over the `@rozie/core` public IR — NO compiler/emitter surface.
 * (Mirror of packages/ui/slider/scripts/readme.mjs, retargeted to the
 * headless data-table surface: the nine-slice multi-model state, the eight
 * change events, the `<Column>` declarative child + its `#cell`/`#header`
 * templates, and the single `@tanstack/table-core` engine peer dependency.)
 */

import { renderPropDescription } from '@rozie/core';
import { litEventName, litEventNamesDiverge, LIT_EVENT_NOTE } from '../../lit-event-name.mjs';
import { runtimeDepNote } from '../../runtime-dep-note.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// IR-derivation helpers (shared by README rendering AND the docs validator).
// ---------------------------------------------------------------------------

/**
 * The family README's "surface at a glance" block, from the IR (P-2). codegen patches it between
 * the `<!-- surface:start -->` / `<!-- surface:end -->` markers, and the token count in the
 * "themed through N `--rozie-data-table-*`" sentences, so the counts cannot drift from the source.
 * tests/readmeSamples.test.ts compares them with a fresh parse.
 */
export function renderSurfaceAtAGlance(ir) {
  const models = ir.props.filter((p) => p.isModel);
  const named = [...new Set(ir.slots.filter((s) => s.name && !s.namePrefix && s.params?.length).map((s) => s.name))];
  const families = [...new Set(ir.slots.filter((s) => s.namePrefix).map((s) => s.namePrefix))];
  return [
    `- **${ir.props.length} props**, including ${models.length} independent **two-way \`r-model\` slices** (\`data\` + ${models.length - 1} table-state slices) — each an optional two-way binding with an uncontrolled fallback.`,
    `- **${ir.emits.length} events**, plus each two-way slice's own model-update event. Every table-state slice also fires a change event *regardless* of whether it's bound, so you can observe transitions without two-way binding.`,
    `- **A ${ir.expose.length}-method imperative handle** (\`$expose\`) — \`sortColumn\`, \`toggleAllRows\`, \`expandAll\`, \`applyGrouping\`, \`focusCell\`, \`editRow\`, \`undo\`/\`redo\`, and more — grabbed via each framework's native ref mechanism.`,
    `- **${named.length} scoped slots** — ${named.map((n) => `\`${n}\``).join(', ')} — and ${families.length} per-column slot families (${families.map((f) => `\`${f}<id>\``).join(', ')}).`,
  ].join('\n');
}

/** Count of the public `--rozie-data-table-*` tokens in a family `base.css`. */
export function countThemeTokens(css) {
  return new Set(css.match(/--rozie-data-table-[a-z0-9-]+/g) || []).size;
}

// The public token count, read from the family's own base.css (P-22).
const THEME_TOKEN_COUNT = countThemeTokens(
  readFileSync(fileURLToPath(new URL('../src/themes/base.css', import.meta.url)), 'utf8'),
);

/** Patch the family README's generated counts (surface block + token count); returns the text. */
export function patchFamilyReadme(text, ir, tokenCount) {
  const start = '<!-- surface:start -->';
  const end = '<!-- surface:end -->';
  const a = text.indexOf(start);
  const b = text.indexOf(end);
  if (a < 0 || b < a) throw new Error('data-table README: missing <!-- surface:start/end --> markers');
  const out = `${text.slice(0, a + start.length)}\n${renderSurfaceAtAGlance(ir)}\n${text.slice(b)}`;
  return out.replace(/themed through \d+ `--rozie-data-table-\*`/g, `themed through ${tokenCount} \`--rozie-data-table-*\``);
}

export function renderPropType(typeAnnotation) {
  if (!typeAnnotation) return 'any';
  if (typeAnnotation.kind === 'identifier') return typeAnnotation.name;
  if (typeAnnotation.kind === 'literal') {
    return typeAnnotation.value === null ? 'any' : String(typeAnnotation.value);
  }
  if (typeAnnotation.name) return typeAnnotation.name;
  if (typeAnnotation.value !== undefined) {
    return typeAnnotation.value === null ? 'any' : String(typeAnnotation.value);
  }
  return 'any';
}

export function renderPropDefault(defaultValue) {
  if (defaultValue == null) return '—';
  const node = defaultValue;
  switch (node.type) {
    case 'NullLiteral':
      return 'null';
    case 'BooleanLiteral':
      return String(node.value);
    case 'NumericLiteral':
      return String(node.value);
    case 'StringLiteral':
      return node.value === '' ? "''" : JSON.stringify(node.value);
    case 'ArrayExpression':
      return node.elements && node.elements.length ? '[…]' : '[]';
    case 'ObjectExpression':
      return node.properties && node.properties.length ? '{…}' : '{}';
    case 'ArrowFunctionExpression': {
      const body = node.body;
      if (body && body.type === 'ArrayExpression') return body.elements && body.elements.length ? '[…]' : '[]';
      if (body && body.type === 'ObjectExpression') return body.properties && body.properties.length ? '{…}' : '{}';
      return '() => …';
    }
    case 'Identifier':
      return node.name;
    default:
      return String(node.type);
  }
}

function renderSlotName(name) {
  return name === '' ? '(default)' : name;
}
function slotParams(slot) {
  return (slot.params || []).map((p) => p.name).join(', ');
}

// ---------------------------------------------------------------------------
// Per-framework consumer usage snippets (idiomatic; short + correct).
// data is a config-array column declaration via `:columns`; `sorting` is one of
// the nine two-way slices; the eight change events fire as native framework
// events.
// ---------------------------------------------------------------------------

const ROWS = `[
    { id: 1, name: 'Ada Lovelace',   email: 'ada@analytical.engine',  status: 'active' },
    { id: 2, name: 'Alan Turing',    email: 'alan@bletchley.park',    status: 'active' },
    { id: 3, name: 'Grace Hopper',   email: 'grace@navy.mil',         status: 'away'   },
  ]`;
const COLS = `[
    { field: 'name',   header: 'Name',   sortable: true, filterable: true },
    { field: 'email',  header: 'Email' },
    { field: 'status', header: 'Status', sortable: true },
  ]`;

// Each target carries an ALIGNED list of example sets (same titles, same order)
// so the README and the docs page can render one set per heading / code-group.
const SET_A_TITLE = 'Columns as a config array';
const SET_B_TITLE = 'Declarative `<Column>` children + a custom cell';
const SET_C_TITLE = 'Virtualized rows (windowing)';
const SET_D_TITLE = 'Editable cells (inline edit + validation)';
// Two samples, not one: with \`getSubRows\` set, a row with children expands into its children and
// the \`#detail\` panel never renders, so one sample showing both would show a panel that never
// appears (E-03). tests/readmeSamples.test.ts rejects a sample that passes both.
const SET_E_TITLE = 'Expandable rows: nested sub-rows (`getSubRows`)';
const SET_E2_TITLE = 'Expandable rows: a detail panel (`#detail`)';
const SET_F_TITLE = 'Grouping + aggregation (headless `#groupBar`)';
const SET_G_TITLE = 'Faceted filtering exposure (headless `#filter`)';
const SET_H_TITLE = 'Drop-in editor components (`#editor`)';
const SET_I_TITLE = 'Drop-in filter components (`#filter`)';
const SET_J_TITLE = 'Drop-in group bar + detail panel (`#groupBar` / `#detail`)';
const SET_K_TITLE = 'Per-column slot families (`cell-<id>` / `colHeader-<id>` / `filter-<id>` / `editor-<id>`)';

// Phase 88 shipped four DYNAMIC-NAME slot families (cell-<id> / colHeader-<id> /
// filter-<id> / editor-<id>, one per `<column>-scoped seam) but this generator was
// never taught about them — every family declaration's `SlotDecl.name` is the SAME
// empty-string sentinel (its public identity lives in `SlotDecl.namePrefix` instead),
// so the pre-fix Slots-table dedup (keyed on `s.name`) silently collapsed all four
// families onto the ONE existing default `<slot />` entry, and no per-target Usage
// example ever demonstrated the syntax. Same blind spot docs/scripts/surface-hash.mjs
// had — see commit 7f6abc104 for the sibling fix on that file.
const FAMILY_SYNTAX_NOTE = {
  react:
    'On React the family is the additive **`slots`** record prop — ' +
    "`slots={{ 'cell-price': (ctx) => … }}` — keyed by the exact `<seam>-<id>` string.",
  solid:
    'On Solid the family is the additive **`slots`** record prop — ' +
    "`slots={{ 'cell-price': (ctx) => … }}` — keyed by the exact `<seam>-<id>` string.",
  vue:
    'On Vue a family fill is an ordinary **native named slot** — ' +
    '`<template #cell-price="ctx">…</template>` — no special Rozie syntax.',
  svelte:
    'On Svelte the family is the additive **`snippets`** record prop — ' +
    "`snippets={{ 'cell-price': cellPriceSnippet }}` — keyed by the exact `<seam>-<id>` string.",
  angular:
    'On Angular the family is the additive **`templates`** input — ' +
    '`[templates]="{ \'cell-price\': cellPriceTpl }"` — a **type-erased** ' +
    '`Record<string, TemplateRef<unknown>>` (the one documented Angular divergence: no ' +
    'per-key scoped-param typing).',
  lit:
    'On Lit the family is the additive **`.rozieSlots`** record property — ' +
    "`.rozieSlots=${{ 'cell-price': (ctx) => html`…` }}` — keyed by the exact `<seam>-<id>` string.",
};

// Editing example dataset — one field per built-in editor type (text/number/select/
// checkbox) + the `score` field routed through the custom `#editor` scoped slot. The
// component OWNS edit state: the consumer binds ONE model (`data`) and listens for the
// commit events; no manual re-sync.
const EDIT_ROWS = `[
    { id: 1, name: 'Alpha', qty: 3, status: 'active',   active: true,  score: 41, due: '2027-01-15' },
    { id: 2, name: 'Beta',  qty: 7, status: 'archived', active: false, score: 92, due: '2027-02-01' },
  ]`;
const STATUS_OPTIONS = `[
    { value: 'active',   label: 'Active' },
    { value: 'archived', label: 'Archived' },
    { value: 'pending',  label: 'Pending' },
  ]`;

// A larger row set for the windowing example (the windowing path only earns its
// keep past a few hundred rows). Synthesised inline so the snippet stays short.
const MANY_ROWS = `Array.from({ length: 10_000 }, (_, i) => ({
    id: i + 1,
    name: \`Row \${i + 1}\`,
    email: \`user\${i + 1}@example.com\`,
    status: i % 2 ? 'active' : 'away',
  }))`;

// Hierarchical dataset for the expandable-rows example: each top-level row carries a
// \`children\` array of same-shape sub-rows — \`getSubRows\` turns them into depth-indented
// nested rows; the \`#detail\` scoped slot renders an arbitrary panel under any open row.
const TREE_ROWS = `[
    { id: 1, name: 'Engineering', headcount: 12, children: [
      { id: 11, name: 'Frontend', headcount: 5 },
      { id: 12, name: 'Backend',  headcount: 7 },
    ] },
    { id: 2, name: 'Sales', headcount: 8 },
  ]`;

// Grouping/aggregation dataset: two groupable string columns (region, category) and two
// numeric columns (units → built-in \`sum\`; score → a custom range aggregation).
const GROUP_ROWS = `[
    { id: 1, region: 'North', category: 'Hardware', units: 3, score: 41 },
    { id: 2, region: 'North', category: 'Hardware', units: 5, score: 67 },
    { id: 3, region: 'North', category: 'Software', units: 2, score: 90 },
    { id: 4, region: 'South', category: 'Hardware', units: 7, score: 60 },
  ]`;

// Faceting dataset: one category column (distinct keys Hardware/Software/Service) + one
// numeric column (price, range 10..90). The #filter slot exposes the cross-filtered keys
// + [min,max] so a consumer builds the checkbox list / range slider — NO built-in control.
const FACET_ROWS = `[
    { id: 1, name: 'Alpha',   category: 'Hardware', price: 30 },
    { id: 2, name: 'Beta',    category: 'Software', price: 90 },
    { id: 3, name: 'Gamma',   category: 'Hardware', price: 10 },
    { id: 4, name: 'Delta',   category: 'Service',  price: 50 },
  ]`;

export const USAGE = {
  react: [
    {
      title: SET_A_TITLE,
      lang: 'tsx',
      code: `import { useState } from 'react';
import { DataTable } from '@rozie-ui/data-table-react';

export function Demo() {
  const rows = ${ROWS};
  const columns = ${COLS};
  const [sorting, setSorting] = useState<{ id: string; desc: boolean }[]>([]);
  return (
    <DataTable
      data={rows}
      columns={columns}
      sorting={sorting}
      onSortingChange={setSorting}
      selectionMode="multiple"
      stickyHeader
    />
  );
}`,
    },
    {
      title: SET_B_TITLE,
      lang: 'tsx',
      code: `import { DataTable, Column } from '@rozie-ui/data-table-react';

export function Demo() {
  const rows = ${ROWS};
  // One cell renderer on <DataTable>, dispatched by columnId — it works the same
  // whether columns are declared as <Column> children or via the columns config array.
  return (
    <DataTable
      data={rows}
      selectionMode="multiple"
      stickyHeader
      renderCell={({ columnId, value }) =>
        columnId === 'status' ? <StatusBadge status={value} /> : value
      }
    >
      <Column field="name" header="Name" sortable filterable />
      <Column field="email" header="Email" />
      <Column field="status" header="Status" sortable />
    </DataTable>
  );
}`,
    },
    {
      title: SET_C_TITLE,
      lang: 'tsx',
      code: `import { DataTable, Column } from '@rozie-ui/data-table-react';

const rows = ${MANY_ROWS};

// HEIGHT — bound the scroll container with the --rozie-data-table-max-height CSS
// custom property (there is no height prop). DataTable takes no style/className
// prop, so set the token in your stylesheet on the table's own wrap element, scoped
// by a parent class (this also outranks the base.css default):
//   .orders .rozie-data-table-wrap { --rozie-data-table-max-height: 400px; }
// estimateRowHeight tunes the row-height seed.
export function Demo() {
  return (
    <div className="orders">
      <DataTable data={rows} virtual estimateRowHeight={48}>
        <Column field="name" header="Name" />
        <Column field="email" header="Email" />
        <Column field="status" header="Status" />
      </DataTable>
    </div>
  );
}`,
    },
    {
      title: SET_D_TITLE,
      lang: 'tsx',
      code: `import { useState } from 'react';
import { DataTable, Column } from '@rozie-ui/data-table-react';

export function Demo() {
  // The component OWNS edit state — bind ONE model ('data') + listen for commits.
  const [rows, setRows] = useState(${EDIT_ROWS});
  return (
    <DataTable
      interactionMode="grid"
      data={rows}
      onDataChange={setRows}
      onCellEditCommit={({ rowId, columnId, oldValue, newValue }) =>
        console.log('cell commit', rowId, columnId, oldValue, '→', newValue)
      }
      onRowEditCommit={({ rowId, changes }) => console.log('row commit', rowId, changes)}
      // The #editor scoped slot is a render prop on React (the documented edge).
      renderEditor={({ columnId, value, commit, cancel }) =>
        columnId === 'score' ? (
          <span>
            <button onClick={() => commit(Number(value) - 1)}>−</button>
            <button onClick={() => commit(Number(value) + 1)}>+</button>
            <button onClick={cancel}>esc</button>
          </span>
        ) : null
      }
    >
      <Column field="name" header="Name" editable editor="text" />
      <Column field="qty" header="Qty" editable editor="number"
        validate={(value) => Number(value) >= 0 || 'must be >= 0'} />
      <Column field="status" header="Status" editable editor="select" editorOptions={${STATUS_OPTIONS}} />
      <Column field="active" header="Active" editable editor="checkbox" />
      <Column field="score" header="Score" editable editor="custom" />
    </DataTable>
  );
}`,
    },
    {
      title: SET_E_TITLE,
      lang: 'tsx',
      code: `import { useState } from 'react';
import type { ExpandedState } from '@tanstack/table-core';
import { DataTable, Column } from '@rozie-ui/data-table-react';

export function Demo() {
  // \`expandable\` opts the table into getExpandedRowModel + the auto-injected chevron
  // column. \`getSubRows\` yields depth-indented child rows. The two-way \`expanded\` state
  // keeps MULTIPLE rows open (\`true\` means every row).
  const rows = ${TREE_ROWS};
  const [expanded, setExpanded] = useState<ExpandedState>({});
  return (
    <DataTable
      data={rows}
      expandable
      expanded={expanded}
      onExpandedChange={setExpanded}
      getSubRows={(row) => row.children}
    >
      <Column field="name" header="Name" />
      <Column field="headcount" header="Headcount" />
    </DataTable>
  );
}`,
    },
    {
      title: SET_E2_TITLE,
      lang: 'tsx',
      code: `import { DataTable, Column } from '@rozie-ui/data-table-react';

export function Demo() {
  // The #detail scoped slot renders a panel under any open row (no sub-rows: a row
  // with children would expand into its children instead). It is a render prop on React.
  const rows = ${ROWS};
  return (
    <DataTable
      data={rows}
      expandable
      renderDetail={({ row }) => <aside className="detail">More about {row.name}</aside>}
    >
      <Column field="name" header="Name" />
      <Column field="email" header="Email" />
    </DataTable>
  );
}`,
    },
    {
      title: SET_F_TITLE,
      lang: 'tsx',
      code: `import { useState } from 'react';
import { DataTable, Column } from '@rozie-ui/data-table-react';

export function Demo() {
  // \`groupable\` enables getGroupedRowModel. The \`grouping\` model is an ORDERED column-id
  // list (multi-column → nested groups). Per-column \`aggregationFn\` rolls leaf values up
  // into the group-header row (a built-in name OR a custom fn). #groupBar is HEADLESS —
  // you build the bar from its props; the component ships NO drag UI.
  const rows = ${GROUP_ROWS};
  const [grouping, setGrouping] = useState<string[]>([]);
  const scoreRange = (columnId: string, leafRows: { getValue: (id: string) => number }[]) => {
    const v = leafRows.map((r) => Number(r.getValue(columnId)));
    return v.length ? Math.max(...v) - Math.min(...v) : 0;
  };
  return (
    <DataTable
      data={rows}
      groupable
      grouping={grouping}
      onGroupingChange={setGrouping}
      // The #groupBar scoped slot is a render prop on React (the documented edge).
      renderGroupBar={({ grouping, groupableColumns, applyGrouping, clearGrouping }) => (
        <div>
          <button onClick={() => applyGrouping(['region', 'category'])}>Group region → category</button>
          <button onClick={() => clearGrouping()}>Clear</button>
          <span>{grouping.join(' → ') || 'ungrouped'} ({groupableColumns.length} groupable)</span>
        </div>
      )}
    >
      <Column field="region" header="Region" />
      <Column field="category" header="Category" />
      <Column field="units" header="Units" aggregationFn="sum" />
      <Column field="score" header="Score" aggregationFn={scoreRange} />
    </DataTable>
  );
}`,
    },
    {
      title: SET_G_TITLE,
      lang: 'tsx',
      code: `import { useRef, useState } from 'react';
import { DataTable, Column, type DataTableHandle } from '@rozie-ui/data-table-react';

export function Demo() {
  // Faceting is HEADLESS + read-only: NO event, NO built-in facet control. The #filter
  // scoped slot hands you the cross-filtered \`uniqueValues\` (keys only) + numeric \`minMax\`;
  // you build the checkbox list / range slider and drive \`columnFilters\`. The
  // getFacetedUniqueValues / getFacetedMinMaxValues handle verbs read the same data back.
  const rows = ${FACET_ROWS};
  const [columnFilters, setColumnFilters] = useState<{ id: string; value: unknown }[]>([]);
  const tbl = useRef<DataTableHandle>(null);
  return (
    <DataTable
      ref={tbl}
      data={rows}
      columnFilters={columnFilters}
      onColumnFiltersChange={setColumnFilters}
      // The #filter scoped slot is a render prop on React (the documented edge).
      renderFilter={({ columnId, uniqueValues, minMax }) =>
        columnId === 'category' ? (
          <fieldset>
            {uniqueValues.map((v: unknown) => (
              <label key={String(v)}><input type="checkbox" /> {String(v)}</label>
            ))}
          </fieldset>
        ) : (
          <input type="range" min={minMax?.[0]} max={minMax?.[1]} />
        )
      }
    >
      <Column field="name" header="Name" />
      <Column field="category" header="Category" filterable />
      <Column field="price" header="Price" filterable />
    </DataTable>
  );
}`,
    },
    {
      title: SET_H_TITLE,
      lang: 'tsx',
      code: `import { useState } from 'react';
import {
  DataTable, Column,
  EditorText, EditorNumber, EditorSelect, EditorCheckbox, EditorDate,
} from '@rozie-ui/data-table-react';

export function Demo() {
  // OPT-IN drop-in editors fill the #editor slot — DataTable stays the headless
  // DEFAULT; the editors are additive named exports. Mark each column editor="custom"
  // (the drop-in owns rendering) and dispatch by columnId. Each editor takes the slot
  // scope as props ({ columnId, columnLabel, column, row, value, commit, cancel,
  // autofocus }); EditorSelect also takes \`options\`. Use them as-is, or fork one as a template.
  const [rows, setRows] = useState(${EDIT_ROWS});
  const statusOptions = ${STATUS_OPTIONS};
  return (
    <DataTable
      interactionMode="grid"
      data={rows}
      onDataChange={setRows}
      onCellEditCommit={(p) => console.log('cell commit', p)}
      // The #editor scoped slot is a render prop on React (the documented edge).
      renderEditor={(scope) => {
        switch (scope.columnId) {
          case 'name':   return <EditorText {...scope} />;
          case 'qty':    return <EditorNumber {...scope} />;
          case 'status': return <EditorSelect {...scope} options={statusOptions} />;
          case 'active': return <EditorCheckbox {...scope} />;
          case 'due':    return <EditorDate {...scope} />;
          default:       return null;
        }
      }}
    >
      <Column field="name" header="Name" editable editor="custom" />
      <Column field="qty" header="Qty" editable editor="custom" />
      <Column field="status" header="Status" editable editor="custom" />
      <Column field="active" header="Active" editable editor="custom" />
      <Column field="due" header="Due" editable editor="custom" />
    </DataTable>
  );
}`,
    },
    {
      title: SET_I_TITLE,
      lang: 'tsx',
      code: `import { useState } from 'react';
import {
  DataTable, Column,
  FilterText, FilterNumberRange, FilterSelect,
} from '@rozie-ui/data-table-react';

export function Demo() {
  // OPT-IN drop-in filters fill the #filter slot — DataTable stays the headless
  // DEFAULT; the filters are additive named exports. Mark each column \`filterable\`
  // (the #filter slot only renders for filterable columns) and dispatch by columnId.
  // Each filter takes the slot scope as props ({ columnId, columnLabel, value, setFilter });
  // FilterSelect also reads \`uniqueValues\`, FilterNumberRange also reads \`minMax\` —
  // both arrive in the slot scope, so spreading it through wires them up.
  const rows = ${FACET_ROWS};
  const [columnFilters, setColumnFilters] = useState<{ id: string; value: unknown }[]>([]);
  return (
    <DataTable
      data={rows}
      columnFilters={columnFilters}
      onColumnFiltersChange={setColumnFilters}
      // The #filter scoped slot is a render prop on React (the documented edge).
      renderFilter={(scope) => {
        switch (scope.columnId) {
          case 'name':     return <FilterText {...scope} />;
          case 'category': return <FilterSelect {...scope} />;
          case 'price':    return <FilterNumberRange {...scope} />;
          default:         return null;
        }
      }}
    >
      <Column field="name" header="Name" filterable />
      <Column field="category" header="Category" filterable />
      <Column field="price" header="Price" filterable />
    </DataTable>
  );
}`,
    },
    {
      title: SET_J_TITLE,
      lang: 'tsx',
      code: `import { useState } from 'react';
import type { ExpandedState } from '@tanstack/table-core';
import {
  DataTable, Column, GroupBar, DetailPanel,
} from '@rozie-ui/data-table-react';

export function Demo() {
  // OPT-IN drop-ins: GroupBar fills the #groupBar slot (drag the column chips into the
  // zone to group; remove tokens; clear) and DetailPanel fills the #detail slot (the
  // open row as a key/value list). Both are additive named exports — DataTable stays the
  // headless DEFAULT. Forward the slot scope to each; fork either as a starter.
  const rows = ${GROUP_ROWS};
  const [grouping, setGrouping] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<ExpandedState>({});
  return (
    <DataTable
      data={rows}
      groupable
      expandable
      grouping={grouping}
      onGroupingChange={setGrouping}
      expanded={expanded}
      onExpandedChange={setExpanded}
      // The #groupBar / #detail scoped slots are render props on React (the documented edge).
      renderGroupBar={(scope) => <GroupBar {...scope} />}
      renderDetail={(scope) => <DetailPanel {...scope} />}
    >
      <Column field="region" header="Region" />
      <Column field="category" header="Category" />
      <Column field="units" header="Units" aggregationFn="sum" />
    </DataTable>
  );
}`,
    },
    {
      title: SET_K_TITLE,
      lang: 'tsx',
      code: `import { DataTable, Column } from '@rozie-ui/data-table-react';

export function Demo() {
  // A family fill is a STATIC per-column override — the additive \`slots\` record prop,
  // NOT an extension of renderCell/renderColHeader/renderFilter/renderEditor. Precedence
  // per seam: slots['<seam>-<id>'] → the generic render<Seam> prop → the built-in render.
  // editor-<id> only reaches a column declared editor="custom"; filter-<id> only reaches
  // a column declared filterable (shown on \`category\` below); cell-<id> / colHeader-<id>
  // have no gate. A misspelled key silently no-ops — it typechecks (a trailing catch-all
  // index signature) but is never invoked.
  const rows = ${FACET_ROWS};
  return (
    <DataTable
      data={rows}
      slots={{
        'cell-price': ({ value }) => <>💲 {value}</>,
        'colHeader-price': ({ label }) => <>🏷️ {label}</>,
        'filter-category': ({ columnId, uniqueValues, setFilter }) => (
          <select onChange={(e) => setFilter(columnId, e.target.value || null)}>
            <option value="">All</option>
            {uniqueValues.map((v: unknown) => <option key={String(v)} value={String(v)}>{String(v)}</option>)}
          </select>
        ),
      }}
    >
      <Column field="name" header="Name" />
      <Column field="category" header="Category" filterable />
      <Column field="price" header="Price" />
    </DataTable>
  );
}`,
    },
  ],
  vue: [
    {
      title: SET_A_TITLE,
      lang: 'vue',
      code: `<script setup lang="ts">
import { ref } from 'vue';
import DataTable from '@rozie-ui/data-table-vue';

const rows = ${ROWS};
const columns = ${COLS};
const sorting = ref<{ id: string; desc: boolean }[]>([]);
</script>

<template>
  <DataTable :data="rows" :columns="columns" v-model:sorting="sorting" selection-mode="multiple" sticky-header />
</template>`,
    },
    {
      title: SET_B_TITLE,
      lang: 'vue',
      code: `<script setup lang="ts">
import { ref } from 'vue';
import DataTable, { Column } from '@rozie-ui/data-table-vue';

const rows = ${ROWS};
const sorting = ref<{ id: string; desc: boolean }[]>([]);
</script>

<template>
  <DataTable :data="rows" v-model:sorting="sorting" selection-mode="multiple" sticky-header>
    <Column field="name" header="Name" :sortable="true" :filterable="true" />
    <Column field="email" header="Email" />
    <Column field="status" header="Status" :sortable="true" />

    <!-- One #cell slot on <DataTable>, dispatched by columnId (works with :columns too) -->
    <template #cell="{ columnId, value }">
      <span v-if="columnId === 'status'" class="badge">{{ value }}</span>
      <template v-else>{{ value }}</template>
    </template>
  </DataTable>
</template>`,
    },
    {
      title: SET_C_TITLE,
      lang: 'vue',
      code: `<script setup lang="ts">
import DataTable, { Column } from '@rozie-ui/data-table-vue';

const rows = ${MANY_ROWS};
</script>

<template>
  <!-- HEIGHT — bound the scroll container with the --rozie-data-table-max-height CSS custom
       property (there is no height prop). DataTable sets inheritAttrs: false, so a
       style attribute on it is dropped — set the token on the table's own wrap element,
       scoped by a parent class (this also outranks the base.css default).
       :estimateRowHeight tunes the seed. -->
  <div class="orders">
    <DataTable :data="rows" :virtual="true" :estimateRowHeight="48">
      <Column field="name" header="Name" />
      <Column field="email" header="Email" />
      <Column field="status" header="Status" />
    </DataTable>
  </div>
</template>

<style scoped>
.orders :deep(.rozie-data-table-wrap) { --rozie-data-table-max-height: 400px; }
</style>`,
    },
    {
      title: SET_D_TITLE,
      lang: 'vue',
      code: `<script setup lang="ts">
import { ref } from 'vue';
import DataTable, { Column } from '@rozie-ui/data-table-vue';

// The component OWNS edit state — bind ONE model (v-model:data) + listen for commits.
const rows = ref(${EDIT_ROWS});
const statusOptions = ${STATUS_OPTIONS};
const validateQty = (value: unknown) => Number(value) >= 0 || 'must be >= 0';
</script>

<template>
  <DataTable
    interaction-mode="grid"
    v-model:data="rows"
    @cell-edit-commit="(p) => console.log('cell commit', p)"
    @row-edit-commit="(p) => console.log('row commit', p)"
  >
    <Column field="name" header="Name" :editable="true" editor="text" />
    <Column field="qty" header="Qty" :editable="true" editor="number" :validate="validateQty" />
    <Column field="status" header="Status" :editable="true" editor="select" :editorOptions="statusOptions" />
    <Column field="active" header="Active" :editable="true" editor="checkbox" />
    <Column field="score" header="Score" :editable="true" editor="custom" />

    <!-- The #editor scoped slot replaces the built-in editor for one column. -->
    <template #editor="{ columnId, value, commit, cancel }">
      <span v-if="columnId === 'score'">
        <button type="button" @click="commit(Number(value) - 1)">−</button>
        <button type="button" @click="commit(Number(value) + 1)">+</button>
        <button type="button" @click="cancel()">esc</button>
      </span>
    </template>
  </DataTable>
</template>`,
    },
    {
      title: SET_E_TITLE,
      lang: 'vue',
      code: `<script setup lang="ts">
import { ref } from 'vue';
import DataTable, { Column } from '@rozie-ui/data-table-vue';

const rows = ${TREE_ROWS};
const expanded = ref<Record<string, boolean> | true>({});
const getSubRows = (row: { children?: unknown[] }) => row.children;
</script>

<template>
  <!-- expandable opts in; v-model:expanded keeps MULTIPLE rows open; getSubRows yields
       depth-indented child rows. -->
  <DataTable :data="rows" :expandable="true" v-model:expanded="expanded" :getSubRows="getSubRows">
    <Column field="name" header="Name" />
    <Column field="headcount" header="Headcount" />
  </DataTable>
</template>`,
    },
    {
      title: SET_E2_TITLE,
      lang: 'vue',
      code: `<script setup lang="ts">
import DataTable, { Column } from '@rozie-ui/data-table-vue';

const rows = ${ROWS};
</script>

<template>
  <!-- The #detail scoped slot renders a panel under each open row (no sub-rows: a row with
       children would expand into its children instead). -->
  <DataTable :data="rows" :expandable="true">
    <Column field="name" header="Name" />
    <Column field="email" header="Email" />

    <template #detail="{ row }">
      <aside class="detail">More about {{ row.name }}</aside>
    </template>
  </DataTable>
</template>`,
    },
    {
      title: SET_F_TITLE,
      lang: 'vue',
      code: `<script setup lang="ts">
import { ref } from 'vue';
import DataTable, { Column } from '@rozie-ui/data-table-vue';

const rows = ${GROUP_ROWS};
const grouping = ref<string[]>([]);
// A custom per-column aggregation (range = max − min) over the group's leaf rows.
const scoreRange = (columnId: string, leafRows: { getValue: (id: string) => number }[]) => {
  const v = leafRows.map((r) => Number(r.getValue(columnId)));
  return v.length ? Math.max(...v) - Math.min(...v) : 0;
};
</script>

<template>
  <!-- groupable enables grouping; the model is an ORDERED column-id list; aggregationFn
       rolls leaf values into the group header. The event is \`group-change\`. -->
  <DataTable :data="rows" :groupable="true" v-model:grouping="grouping" @group-change="(g) => console.log('grouping', g)">
    <Column field="region" header="Region" />
    <Column field="category" header="Category" />
    <Column field="units" header="Units" aggregationFn="sum" />
    <Column field="score" header="Score" :aggregationFn="scoreRange" />

    <!-- #groupBar is HEADLESS — build the bar from its props (NO built-in drag UI). -->
    <template #groupBar="{ grouping, groupableColumns, applyGrouping, clearGrouping }">
      <div class="group-bar">
        <button type="button" @click="applyGrouping(['region', 'category'])">Group region → category</button>
        <button type="button" @click="clearGrouping()">Clear</button>
        <span>{{ grouping.join(' → ') || 'ungrouped' }} ({{ groupableColumns.length }} groupable)</span>
      </div>
    </template>
  </DataTable>
</template>`,
    },
    {
      title: SET_G_TITLE,
      lang: 'vue',
      code: `<script setup lang="ts">
import { ref } from 'vue';
import DataTable, { Column } from '@rozie-ui/data-table-vue';

const rows = ${FACET_ROWS};
const columnFilters = ref<{ id: string; value: unknown }[]>([]);
</script>

<template>
  <!-- Faceting is HEADLESS + read-only (NO event, NO built-in control). The #filter slot
       hands you \`uniqueValues\` (keys, cross-filtered) + numeric \`minMax\`; build the UI and
       drive v-model:columnFilters. -->
  <DataTable :data="rows" v-model:columnFilters="columnFilters">
    <Column field="name" header="Name" />
    <Column field="category" header="Category" :filterable="true" />
    <Column field="price" header="Price" :filterable="true" />

    <template #filter="{ columnId, uniqueValues, minMax }">
      <fieldset v-if="columnId === 'category'">
        <label v-for="v in uniqueValues" :key="v"><input type="checkbox" /> {{ v }}</label>
      </fieldset>
      <input v-else type="range" :min="minMax[0]" :max="minMax[1]" />
    </template>
  </DataTable>
</template>`,
    },
    {
      title: SET_H_TITLE,
      lang: 'vue',
      code: `<script setup lang="ts">
import { ref } from 'vue';
import DataTable, {
  Column, EditorText, EditorNumber, EditorSelect, EditorCheckbox, EditorDate,
} from '@rozie-ui/data-table-vue';

// OPT-IN drop-in editors fill the #editor slot — DataTable stays the headless DEFAULT
// export; the editors are additive named exports. v-bind the whole slot scope through
// to each drop-in ({ columnId, column, row, value, commit, cancel, autofocus }); EditorSelect
// also takes :options. Use them as-is, or fork one as a template.
const rows = ref(${EDIT_ROWS});
const statusOptions = ${STATUS_OPTIONS};
</script>

<template>
  <DataTable
    interaction-mode="grid"
    v-model:data="rows"
    @cell-edit-commit="(p) => console.log('cell commit', p)"
  >
    <Column field="name" header="Name" :editable="true" editor="custom" />
    <Column field="qty" header="Qty" :editable="true" editor="custom" />
    <Column field="status" header="Status" :editable="true" editor="custom" />
    <Column field="active" header="Active" :editable="true" editor="custom" />
    <Column field="due" header="Due" :editable="true" editor="custom" />

    <!-- One #editor slot, dispatched by columnId, wiring the drop-in editors. -->
    <template #editor="scope">
      <EditorText v-if="scope.columnId === 'name'" v-bind="scope" />
      <EditorNumber v-else-if="scope.columnId === 'qty'" v-bind="scope" />
      <EditorSelect v-else-if="scope.columnId === 'status'" v-bind="scope" :options="statusOptions" />
      <EditorCheckbox v-else-if="scope.columnId === 'active'" v-bind="scope" />
      <EditorDate v-else-if="scope.columnId === 'due'" v-bind="scope" />
    </template>
  </DataTable>
</template>`,
    },
    {
      title: SET_I_TITLE,
      lang: 'vue',
      code: `<script setup lang="ts">
import { ref } from 'vue';
import DataTable, {
  Column, FilterText, FilterNumberRange, FilterSelect,
} from '@rozie-ui/data-table-vue';

// OPT-IN drop-in filters fill the #filter slot — DataTable stays the headless DEFAULT
// export; the filters are additive named exports. Mark each column :filterable (the
// #filter slot only renders for filterable columns) and v-bind the whole slot scope
// through to each drop-in ({ columnId, value, uniqueValues, minMax, setFilter }).
const rows = ref(${FACET_ROWS});
const columnFilters = ref<{ id: string; value: unknown }[]>([]);
</script>

<template>
  <DataTable v-model:data="rows" v-model:columnFilters="columnFilters">
    <Column field="name" header="Name" :filterable="true" />
    <Column field="category" header="Category" :filterable="true" />
    <Column field="price" header="Price" :filterable="true" />

    <!-- One #filter slot, dispatched by columnId, wiring the drop-in filters. -->
    <template #filter="scope">
      <FilterText v-if="scope.columnId === 'name'" v-bind="scope" />
      <FilterSelect v-else-if="scope.columnId === 'category'" v-bind="scope" />
      <FilterNumberRange v-else-if="scope.columnId === 'price'" v-bind="scope" />
    </template>
  </DataTable>
</template>`,
    },
    {
      title: SET_J_TITLE,
      lang: 'vue',
      code: `<script setup lang="ts">
import { ref } from 'vue';
import DataTable, {
  Column, GroupBar, DetailPanel,
} from '@rozie-ui/data-table-vue';

// OPT-IN drop-ins fill the #groupBar + #detail slots — DataTable stays the headless
// DEFAULT export; both are additive named exports. v-bind the whole slot scope through
// to each (GroupBar gets { grouping, groupableColumns, applyGrouping, clearGrouping };
// DetailPanel gets { row }). Use them as-is, or fork either as a starter.
const rows = ref(${GROUP_ROWS});
const grouping = ref<string[]>([]);
const expanded = ref<Record<string, boolean> | true>({});
</script>

<template>
  <DataTable
    :data="rows"
    :groupable="true"
    :expandable="true"
    v-model:grouping="grouping"
    v-model:expanded="expanded"
  >
    <Column field="region" header="Region" />
    <Column field="category" header="Category" />
    <Column field="units" header="Units" aggregationFn="sum" />

    <!-- GroupBar fills #groupBar; DetailPanel fills #detail. -->
    <template #groupBar="scope">
      <GroupBar v-bind="scope" />
    </template>
    <template #detail="scope">
      <DetailPanel v-bind="scope" />
    </template>
  </DataTable>
</template>`,
    },
    {
      title: SET_K_TITLE,
      lang: 'vue',
      code: `<script setup lang="ts">
import DataTable, { Column } from '@rozie-ui/data-table-vue';

const rows = ${FACET_ROWS};
</script>

<template>
  <!-- A family fill is an ordinary NATIVE named slot — Vue's own convention, not special
       Rozie syntax. Precedence per seam: #cell-<id> → the generic #cell → the built-in
       render. #editor-<id> needs editor="custom"; #filter-<id> needs :filterable="true"
       (shown on category below); #cell-<id> / #colHeader-<id> have no gate. -->
  <DataTable :data="rows">
    <Column field="name" header="Name" />
    <Column field="category" header="Category" :filterable="true" />
    <Column field="price" header="Price" />

    <template #cell-price="{ value }">💲 {{ value }}</template>
    <template #colHeader-price="{ label }">🏷️ {{ label }}</template>
    <template #filter-category="{ columnId, uniqueValues, setFilter }">
      <select @change="setFilter(columnId, ($event.target as HTMLSelectElement).value || null)">
        <option value="">All</option>
        <option v-for="v in uniqueValues" :key="String(v)" :value="v">{{ v }}</option>
      </select>
    </template>
  </DataTable>
</template>`,
    },
  ],
  svelte: [
    {
      title: SET_A_TITLE,
      lang: 'svelte',
      code: `<script lang="ts">
  import DataTable from '@rozie-ui/data-table-svelte';

  const rows = ${ROWS};
  const columns = ${COLS};
  let sorting = $state<{ id: string; desc: boolean }[]>([]);
</script>

<DataTable data={rows} {columns} bind:sorting selectionMode="multiple" stickyHeader />`,
    },
    {
      title: SET_B_TITLE,
      lang: 'svelte',
      code: `<script lang="ts">
  import DataTable, { Column } from '@rozie-ui/data-table-svelte';

  const rows = ${ROWS};
  let sorting = $state<{ id: string; desc: boolean }[]>([]);
</script>

<DataTable data={rows} bind:sorting selectionMode="multiple" stickyHeader>
  <Column field="name" header="Name" sortable filterable />
  <Column field="email" header="Email" />
  <Column field="status" header="Status" sortable />

  <!-- One cell snippet on <DataTable>, dispatched by columnId -->
  {#snippet cell({ columnId, value })}
    {#if columnId === 'status'}<span class="badge">{value}</span>{:else}{value}{/if}
  {/snippet}
</DataTable>`,
    },
    {
      title: SET_C_TITLE,
      lang: 'svelte',
      code: `<script lang="ts">
  import DataTable, { Column } from '@rozie-ui/data-table-svelte';

  const rows = ${MANY_ROWS};
</script>

<!-- HEIGHT — bound the scroll container with the --rozie-data-table-max-height CSS
     custom property (there is no height prop). DataTable takes no style/class prop, so set
     the token on the table's own wrap element, scoped by a parent class (this also
     outranks the base.css default). estimateRowHeight tunes the seed. -->
<div class="orders">
  <DataTable data={rows} virtual estimateRowHeight={48}>
    <Column field="name" header="Name" />
    <Column field="email" header="Email" />
    <Column field="status" header="Status" />
  </DataTable>
</div>

<style>
  .orders :global(.rozie-data-table-wrap) { --rozie-data-table-max-height: 400px; }
</style>`,
    },
    {
      title: SET_D_TITLE,
      lang: 'svelte',
      code: `<script lang="ts">
  import DataTable, { Column } from '@rozie-ui/data-table-svelte';

  // The component OWNS edit state — bind ONE model (bind:data) + listen for commits.
  let rows = $state(${EDIT_ROWS});
  const statusOptions = ${STATUS_OPTIONS};
  const validateQty = (value: unknown) => Number(value) >= 0 || 'must be >= 0';
</script>

<DataTable
  interactionMode="grid"
  bind:data={rows}
  oncelleditcommit={(p) => console.log('cell commit', p)}
  onroweditcommit={(p) => console.log('row commit', p)}
>
  <Column field="name" header="Name" editable editor="text" />
  <Column field="qty" header="Qty" editable editor="number" validate={validateQty} />
  <Column field="status" header="Status" editable editor="select" editorOptions={statusOptions} />
  <Column field="active" header="Active" editable editor="checkbox" />
  <Column field="score" header="Score" editable editor="custom" />

  <!-- The #editor scoped slot is a snippet on Svelte; it replaces the built-in editor. -->
  {#snippet editor({ columnId, value, commit, cancel })}
    {#if columnId === 'score'}
      <span>
        <button type="button" onclick={() => commit(Number(value) - 1)}>−</button>
        <button type="button" onclick={() => commit(Number(value) + 1)}>+</button>
        <button type="button" onclick={() => cancel()}>esc</button>
      </span>
    {/if}
  {/snippet}
</DataTable>`,
    },
    {
      title: SET_E_TITLE,
      lang: 'svelte',
      code: `<script lang="ts">
  import DataTable, { Column } from '@rozie-ui/data-table-svelte';

  const rows = ${TREE_ROWS};
  // bind:expanded keeps MULTIPLE rows open; getSubRows yields depth-indented child rows.
  let expanded = $state<Record<string, boolean> | true>({});
  const getSubRows = (row: { children?: unknown[] }) => row.children;
</script>

<DataTable data={rows} expandable bind:expanded {getSubRows}>
  <Column field="name" header="Name" />
  <Column field="headcount" header="Headcount" />
</DataTable>`,
    },
    {
      title: SET_E2_TITLE,
      lang: 'svelte',
      code: `<script lang="ts">
  import DataTable, { Column } from '@rozie-ui/data-table-svelte';

  const rows = ${ROWS};
</script>

<DataTable data={rows} expandable>
  <Column field="name" header="Name" />
  <Column field="email" header="Email" />

  <!-- The #detail scoped slot is a snippet on Svelte; it renders under each open row
       (no sub-rows: a row with children would expand into its children instead). -->
  {#snippet detail({ row })}
    <aside class="detail">More about {row.name}</aside>
  {/snippet}
</DataTable>`,
    },
    {
      title: SET_F_TITLE,
      lang: 'svelte',
      code: `<script lang="ts">
  import DataTable, { Column } from '@rozie-ui/data-table-svelte';

  const rows = ${GROUP_ROWS};
  let grouping = $state<string[]>([]);
  const scoreRange = (columnId: string, leafRows: { getValue: (id: string) => number }[]) => {
    const v = leafRows.map((r) => Number(r.getValue(columnId)));
    return v.length ? Math.max(...v) - Math.min(...v) : 0;
  };
</script>

<!-- groupable enables grouping; the model is an ORDERED column-id list; the event is
     \`group-change\` → ongroupchange. aggregationFn rolls leaf values into the group header. -->
<DataTable data={rows} groupable bind:grouping ongroupchange={(g) => console.log('grouping', g)}>
  <Column field="region" header="Region" />
  <Column field="category" header="Category" />
  <Column field="units" header="Units" aggregationFn="sum" />
  <Column field="score" header="Score" aggregationFn={scoreRange} />

  <!-- #groupBar is HEADLESS — build the bar from its props (NO built-in drag UI). -->
  {#snippet groupBar({ grouping, groupableColumns, applyGrouping, clearGrouping })}
    <div class="group-bar">
      <button type="button" onclick={() => applyGrouping(['region', 'category'])}>Group region → category</button>
      <button type="button" onclick={() => clearGrouping()}>Clear</button>
      <span>{grouping.join(' → ') || 'ungrouped'} ({groupableColumns.length} groupable)</span>
    </div>
  {/snippet}
</DataTable>`,
    },
    {
      title: SET_G_TITLE,
      lang: 'svelte',
      code: `<script lang="ts">
  import DataTable, { Column } from '@rozie-ui/data-table-svelte';

  // Faceting is HEADLESS + read-only (NO event, NO built-in control). The #filter slot
  // hands you \`uniqueValues\` (keys, cross-filtered) + numeric \`minMax\`.
  const rows = ${FACET_ROWS};
  let columnFilters = $state<{ id: string; value: unknown }[]>([]);
</script>

<DataTable data={rows} bind:columnFilters>
  <Column field="name" header="Name" />
  <Column field="category" header="Category" filterable />
  <Column field="price" header="Price" filterable />

  {#snippet filter({ columnId, uniqueValues, minMax })}
    {#if columnId === 'category'}
      <fieldset>
        {#each uniqueValues as v}<label><input type="checkbox" /> {v}</label>{/each}
      </fieldset>
    {:else}
      <input type="range" min={minMax[0]} max={minMax[1]} />
    {/if}
  {/snippet}
</DataTable>`,
    },
    {
      title: SET_H_TITLE,
      lang: 'svelte',
      code: `<script lang="ts">
  import DataTable, {
    Column, EditorText, EditorNumber, EditorSelect, EditorCheckbox, EditorDate,
  } from '@rozie-ui/data-table-svelte';

  // OPT-IN drop-in editors fill the #editor snippet — DataTable stays the headless
  // DEFAULT export; the editors are additive named exports. Spread the snippet scope
  // through to each drop-in ({ columnId, column, row, value, commit, cancel, autofocus });
  // EditorSelect also takes \`options\`. Use them as-is, or fork one as a template.
  let rows = $state(${EDIT_ROWS});
  const statusOptions = ${STATUS_OPTIONS};
</script>

<DataTable
  interactionMode="grid"
  bind:data={rows}
  oncelleditcommit={(p) => console.log('cell commit', p)}
>
  <Column field="name" header="Name" editable editor="custom" />
  <Column field="qty" header="Qty" editable editor="custom" />
  <Column field="status" header="Status" editable editor="custom" />
  <Column field="active" header="Active" editable editor="custom" />
  <Column field="due" header="Due" editable editor="custom" />

  <!-- One #editor snippet, dispatched by columnId, wiring the drop-in editors. -->
  {#snippet editor(scope)}
    {#if scope.columnId === 'name'}
      <EditorText {...scope} />
    {:else if scope.columnId === 'qty'}
      <EditorNumber {...scope} />
    {:else if scope.columnId === 'status'}
      <EditorSelect {...scope} options={statusOptions} />
    {:else if scope.columnId === 'active'}
      <EditorCheckbox {...scope} />
    {:else if scope.columnId === 'due'}
      <EditorDate {...scope} />
    {/if}
  {/snippet}
</DataTable>`,
    },
    {
      title: SET_I_TITLE,
      lang: 'svelte',
      code: `<script lang="ts">
  import DataTable, {
    Column, FilterText, FilterNumberRange, FilterSelect,
  } from '@rozie-ui/data-table-svelte';

  // OPT-IN drop-in filters fill the #filter snippet — DataTable stays the headless
  // DEFAULT export; the filters are additive named exports. Mark each column filterable
  // (the #filter snippet only renders for filterable columns) and spread the snippet
  // scope ({ columnId, value, uniqueValues, minMax, setFilter }) through.
  let rows = $state(${FACET_ROWS});
  let columnFilters = $state<{ id: string; value: unknown }[]>([]);
</script>

<DataTable bind:data={rows} bind:columnFilters>
  <Column field="name" header="Name" filterable />
  <Column field="category" header="Category" filterable />
  <Column field="price" header="Price" filterable />

  <!-- One #filter snippet, dispatched by columnId, wiring the drop-in filters. -->
  {#snippet filter(scope)}
    {#if scope.columnId === 'name'}
      <FilterText {...scope} />
    {:else if scope.columnId === 'category'}
      <FilterSelect {...scope} />
    {:else if scope.columnId === 'price'}
      <FilterNumberRange {...scope} />
    {/if}
  {/snippet}
</DataTable>`,
    },
    {
      title: SET_J_TITLE,
      lang: 'svelte',
      code: `<script lang="ts">
  import DataTable, {
    Column, GroupBar, DetailPanel,
  } from '@rozie-ui/data-table-svelte';

  // OPT-IN drop-ins fill the #groupBar + #detail snippets — DataTable stays the headless
  // DEFAULT export; both are additive named exports. Spread the snippet scope through to
  // each (GroupBar gets { grouping, groupableColumns, applyGrouping, clearGrouping };
  // DetailPanel gets { row }). Use them as-is, or fork either as a starter.
  let rows = $state(${GROUP_ROWS});
  let grouping = $state<string[]>([]);
  let expanded = $state<Record<string, boolean> | true>({});
</script>

<DataTable data={rows} groupable expandable bind:grouping bind:expanded>
  <Column field="region" header="Region" />
  <Column field="category" header="Category" />
  <Column field="units" header="Units" aggregationFn="sum" />

  <!-- GroupBar fills #groupBar; DetailPanel fills #detail. -->
  {#snippet groupBar(scope)}
    <GroupBar {...scope} />
  {/snippet}
  {#snippet detail(scope)}
    <DetailPanel {...scope} />
  {/snippet}
</DataTable>`,
    },
    {
      title: SET_K_TITLE,
      lang: 'svelte',
      code: `<script lang="ts">
  import DataTable, { Column } from '@rozie-ui/data-table-svelte';

  // A family fill is a STATIC per-column override — the additive \`snippets\` record prop,
  // NOT an extension of the generic cell/colHeader/filter/editor snippets. Precedence per
  // seam: snippets['<seam>-<id>'] → the generic snippet → the built-in render. editor-<id>
  // needs editor="custom"; filter-<id> needs filterable (shown on \`category\` below);
  // cell-<id> / colHeader-<id> have no gate.
  const rows = ${FACET_ROWS};
</script>

{#snippet cellPrice({ value })}💲 {value}{/snippet}
{#snippet colHeaderPrice({ label })}🏷️ {label}{/snippet}
{#snippet filterCategory({ columnId, uniqueValues, setFilter })}
  <select onchange={(e) => setFilter(columnId, e.currentTarget.value || null)}>
    <option value="">All</option>
    {#each uniqueValues as v}<option value={v}>{v}</option>{/each}
  </select>
{/snippet}

<DataTable
  data={rows}
  snippets={{ 'cell-price': cellPrice, 'colHeader-price': colHeaderPrice, 'filter-category': filterCategory }}
>
  <Column field="name" header="Name" />
  <Column field="category" header="Category" filterable />
  <Column field="price" header="Price" />
</DataTable>`,
    },
  ],
  angular: [
    {
      title: SET_A_TITLE,
      lang: 'ts',
      code: `import { Component } from '@angular/core';
import { DataTable } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable],
  template: \`
    <rozie-data-table [data]="rows" [columns]="columns" [(sorting)]="sorting" selectionMode="multiple" [stickyHeader]="true" />
  \`,
})
export class DemoComponent {
  rows = ${ROWS};
  columns = ${COLS};
  sorting: { id: string; desc: boolean }[] = [];
}`,
    },
    {
      title: SET_B_TITLE,
      lang: 'ts',
      code: `import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: \`
    <rozie-data-table [data]="rows" [(sorting)]="sorting" selectionMode="multiple" [stickyHeader]="true">
      <rozie-column field="name" header="Name" [sortable]="true" [filterable]="true" />
      <rozie-column field="email" header="Email" />
      <rozie-column field="status" header="Status" [sortable]="true" />

      <!-- One #cell template on <rozie-data-table>, dispatched by columnId -->
      <ng-template #cell let-columnId="columnId" let-value="value">
        @if (columnId === 'status') {
          <span class="badge">{{ value }}</span>
        } @else {
          {{ value }}
        }
      </ng-template>
    </rozie-data-table>
  \`,
})
export class DemoComponent {
  rows = ${ROWS};
  sorting: { id: string; desc: boolean }[] = [];
}`,
    },
    {
      title: SET_C_TITLE,
      lang: 'ts',
      code: `import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: \`
    <!-- HEIGHT — bound the scroll container with the --rozie-data-table-max-height CSS custom property (there is no height prop). [estimateRowHeight] tunes the seed. -->
    <rozie-data-table
      [data]="rows"
      [virtual]="true"
      [estimateRowHeight]="48"
      style="--rozie-data-table-max-height: 400px"
    >
      <rozie-column field="name" header="Name" />
      <rozie-column field="email" header="Email" />
      <rozie-column field="status" header="Status" />
    </rozie-data-table>
  \`,
})
export class DemoComponent {
  rows = ${MANY_ROWS};
}`,
    },
    {
      title: SET_D_TITLE,
      lang: 'ts',
      code: `import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: \`
    <!-- The component OWNS edit state — bind ONE model [(data)] + listen for commits. -->
    <rozie-data-table
      interactionMode="grid"
      [(data)]="rows"
      (cell-edit-commit)="onCellCommit($event)"
      (row-edit-commit)="onRowCommit($event)"
    >
      <rozie-column field="name" header="Name" [editable]="true" editor="text" />
      <rozie-column field="qty" header="Qty" [editable]="true" editor="number" [validate]="validateQty" />
      <rozie-column field="status" header="Status" [editable]="true" editor="select" [editorOptions]="statusOptions" />
      <rozie-column field="active" header="Active" [editable]="true" editor="checkbox" />
      <rozie-column field="score" header="Score" [editable]="true" editor="custom" />

      <!-- The #editor scoped slot is an ng-template; it replaces the built-in editor. -->
      <ng-template #editor let-columnId="columnId" let-value="value" let-commit="commit" let-cancel="cancel">
        @if (columnId === 'score') {
          <span>
            <button type="button" (click)="commit(+value - 1)">−</button>
            <button type="button" (click)="commit(+value + 1)">+</button>
            <button type="button" (click)="cancel()">esc</button>
          </span>
        }
      </ng-template>
    </rozie-data-table>
  \`,
})
export class DemoComponent {
  rows = ${EDIT_ROWS};
  statusOptions = ${STATUS_OPTIONS};
  validateQty = (value: unknown) => Number(value) >= 0 || 'must be >= 0';
  onCellCommit(p: unknown) { console.log('cell commit', p); }
  onRowCommit(p: unknown) { console.log('row commit', p); }
}`,
    },
    {
      title: SET_E_TITLE,
      lang: 'ts',
      code: `import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: \`
    <!-- expandable opts in; [(expanded)] keeps MULTIPLE rows open; getSubRows yields nested rows. -->
    <rozie-data-table [data]="rows" [expandable]="true" [(expanded)]="expanded" [getSubRows]="getSubRows">
      <rozie-column field="name" header="Name" />
      <rozie-column field="headcount" header="Headcount" />
    </rozie-data-table>
  \`,
})
export class DemoComponent {
  rows = ${TREE_ROWS};
  expanded: Record<string, boolean> | true = {};
  getSubRows = (row: { children?: unknown[] }) => row.children;
}`,
    },
    {
      title: SET_E2_TITLE,
      lang: 'ts',
      code: `import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: \`
    <!-- The #detail scoped slot is an ng-template receiving { row }; it renders under each open
         row (no sub-rows: a row with children would expand into its children instead). -->
    <rozie-data-table [data]="rows" [expandable]="true">
      <rozie-column field="name" header="Name" />
      <rozie-column field="email" header="Email" />

      <ng-template #detail let-row="row">
        <aside class="detail">More about {{ row.name }}</aside>
      </ng-template>
    </rozie-data-table>
  \`,
})
export class DemoComponent {
  rows = ${ROWS};
}`,
    },
    {
      title: SET_F_TITLE,
      lang: 'ts',
      code: `import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: \`
    <!-- groupable enables grouping; [(grouping)] is an ORDERED column-id list; the event
         is 'group-change'. aggregationFn rolls leaf values into the group header. -->
    <rozie-data-table [data]="rows" [groupable]="true" [(grouping)]="grouping" (group-change)="onGroupChange($event)">
      <rozie-column field="region" header="Region" />
      <rozie-column field="category" header="Category" />
      <rozie-column field="units" header="Units" aggregationFn="sum" />
      <rozie-column field="score" header="Score" [aggregationFn]="scoreRange" />

      <!-- #groupBar is HEADLESS — build the bar from its props (NO built-in drag UI). -->
      <ng-template #groupBar let-grouping="grouping" let-groupableColumns="groupableColumns" let-applyGrouping="applyGrouping" let-clearGrouping="clearGrouping">
        <div class="group-bar">
          <button type="button" (click)="applyGrouping(['region', 'category'])">Group region → category</button>
          <button type="button" (click)="clearGrouping()">Clear</button>
          <span>{{ grouping.join(' → ') || 'ungrouped' }} ({{ groupableColumns.length }} groupable)</span>
        </div>
      </ng-template>
    </rozie-data-table>
  \`,
})
export class DemoComponent {
  rows = ${GROUP_ROWS};
  grouping: string[] = [];
  scoreRange = (columnId: string, leafRows: { getValue: (id: string) => number }[]) => {
    const v = leafRows.map((r) => Number(r.getValue(columnId)));
    return v.length ? Math.max(...v) - Math.min(...v) : 0;
  };
  onGroupChange(g: string[]) { console.log('grouping', g); }
}`,
    },
    {
      title: SET_G_TITLE,
      lang: 'ts',
      code: `import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: \`
    <!-- Faceting is HEADLESS + read-only (NO event, NO built-in control). The #filter slot
         hands you uniqueValues (keys, cross-filtered) + numeric minMax. -->
    <rozie-data-table [data]="rows" [(columnFilters)]="columnFilters">
      <rozie-column field="name" header="Name" />
      <rozie-column field="category" header="Category" [filterable]="true" />
      <rozie-column field="price" header="Price" [filterable]="true" />

      <ng-template #filter let-columnId="columnId" let-uniqueValues="uniqueValues" let-minMax="minMax">
        @if (columnId === 'category') {
          <fieldset>
            @for (v of uniqueValues; track v) { <label><input type="checkbox" /> {{ v }}</label> }
          </fieldset>
        } @else {
          <input type="range" [min]="minMax[0]" [max]="minMax[1]" />
        }
      </ng-template>
    </rozie-data-table>
  \`,
})
export class DemoComponent {
  rows = ${FACET_ROWS};
  columnFilters: { id: string; value: unknown }[] = [];
}`,
    },
    {
      title: SET_H_TITLE,
      lang: 'ts',
      code: `import { Component } from '@angular/core';
import {
  DataTable, Column,
  EditorText, EditorNumber, EditorSelect, EditorCheckbox, EditorDate,
} from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column, EditorText, EditorNumber, EditorSelect, EditorCheckbox, EditorDate],
  template: \`
    <!-- OPT-IN drop-in editors fill the #editor template — DataTable stays the headless
         default; the editors are additive named exports. Each takes the slot scope as
         inputs ([columnId] [columnLabel] [column] [row] [value] [commit] [cancel] [autofocus]); EditorSelect
         also takes [options], and EditorText / EditorNumber take [typedText]. Mark each column editor="custom" so the #editor slot drives it. -->
    <rozie-data-table
      interactionMode="grid"
      [(data)]="rows"
      (cell-edit-commit)="onCellCommit($event)"
    >
      <rozie-column field="name" header="Name" [editable]="true" editor="custom" />
      <rozie-column field="qty" header="Qty" [editable]="true" editor="custom" />
      <rozie-column field="status" header="Status" [editable]="true" editor="custom" />
      <rozie-column field="active" header="Active" [editable]="true" editor="custom" />
      <rozie-column field="due" header="Due" [editable]="true" editor="custom" />

      <ng-template #editor let-columnId="columnId" let-columnLabel="columnLabel" let-column="column" let-row="row" let-value="value" let-commit="commit" let-cancel="cancel" let-autofocus="autofocus" let-typedText="typedText">
        @switch (columnId) {
          @case ('name') {
            <rozie-editor-text [columnId]="columnId" [columnLabel]="columnLabel" [column]="column" [row]="row" [value]="value" [commit]="commit" [cancel]="cancel" [autofocus]="autofocus" [typedText]="typedText" />
          }
          @case ('qty') {
            <rozie-editor-number [columnId]="columnId" [columnLabel]="columnLabel" [column]="column" [row]="row" [value]="value" [commit]="commit" [cancel]="cancel" [autofocus]="autofocus" [typedText]="typedText" />
          }
          @case ('status') {
            <rozie-editor-select [columnId]="columnId" [columnLabel]="columnLabel" [column]="column" [row]="row" [value]="value" [commit]="commit" [cancel]="cancel" [autofocus]="autofocus" [options]="statusOptions" />
          }
          @case ('active') {
            <rozie-editor-checkbox [columnId]="columnId" [columnLabel]="columnLabel" [column]="column" [row]="row" [value]="value" [commit]="commit" [cancel]="cancel" [autofocus]="autofocus" />
          }
          @case ('due') {
            <rozie-editor-date [columnId]="columnId" [columnLabel]="columnLabel" [column]="column" [row]="row" [value]="value" [commit]="commit" [cancel]="cancel" [autofocus]="autofocus" />
          }
        }
      </ng-template>
    </rozie-data-table>
  \`,
})
export class DemoComponent {
  rows = ${EDIT_ROWS};
  statusOptions = ${STATUS_OPTIONS};
  onCellCommit(p: unknown) { console.log('cell commit', p); }
}`,
    },
    {
      title: SET_I_TITLE,
      lang: 'ts',
      code: `import { Component } from '@angular/core';
import {
  DataTable, Column,
  FilterText, FilterNumberRange, FilterSelect,
} from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column, FilterText, FilterNumberRange, FilterSelect],
  template: \`
    <!-- OPT-IN drop-in filters fill the #filter template — DataTable stays the headless
         default; the filters are additive named exports. Each takes the slot scope as
         inputs ([columnId] [columnLabel] [value] [setFilter]); FilterSelect also takes
         [uniqueValues], FilterNumberRange also takes [minMax]. Mark each column
         filterable so the #filter slot renders. -->
    <rozie-data-table [(data)]="rows" [(columnFilters)]="columnFilters">
      <rozie-column field="name" header="Name" [filterable]="true" />
      <rozie-column field="category" header="Category" [filterable]="true" />
      <rozie-column field="price" header="Price" [filterable]="true" />

      <ng-template #filter let-columnId="columnId" let-columnLabel="columnLabel" let-value="value" let-setFilter="setFilter" let-uniqueValues="uniqueValues" let-minMax="minMax">
        @switch (columnId) {
          @case ('name') {
            <rozie-filter-text [columnId]="columnId" [columnLabel]="columnLabel" [value]="value" [setFilter]="setFilter" />
          }
          @case ('category') {
            <rozie-filter-select [columnId]="columnId" [columnLabel]="columnLabel" [value]="value" [setFilter]="setFilter" [uniqueValues]="uniqueValues" />
          }
          @case ('price') {
            <rozie-filter-number-range [columnId]="columnId" [columnLabel]="columnLabel" [value]="value" [setFilter]="setFilter" [minMax]="minMax" />
          }
        }
      </ng-template>
    </rozie-data-table>
  \`,
})
export class DemoComponent {
  rows = ${FACET_ROWS};
  columnFilters: { id: string; value: unknown }[] = [];
}`,
    },
    {
      title: SET_J_TITLE,
      lang: 'ts',
      code: `import { Component } from '@angular/core';
import {
  DataTable, Column, GroupBar, DetailPanel,
} from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column, GroupBar, DetailPanel],
  template: \`
    <!-- OPT-IN drop-ins fill the #groupBar + #detail templates — DataTable stays the
         headless default; both are additive named exports. GroupBar takes the group-bar
         scope as inputs ([grouping] [groupableColumns] [applyGrouping] [clearGrouping]);
         DetailPanel takes [row]. Use them as-is, or fork either as a starter. -->
    <rozie-data-table
      [data]="rows"
      [groupable]="true"
      [expandable]="true"
      [(grouping)]="grouping"
      [(expanded)]="expanded"
    >
      <rozie-column field="region" header="Region" />
      <rozie-column field="category" header="Category" />
      <rozie-column field="units" header="Units" aggregationFn="sum" />

      <ng-template #groupBar let-grouping="grouping" let-groupableColumns="groupableColumns" let-applyGrouping="applyGrouping" let-clearGrouping="clearGrouping">
        <rozie-group-bar [grouping]="grouping" [groupableColumns]="groupableColumns" [applyGrouping]="applyGrouping" [clearGrouping]="clearGrouping" />
      </ng-template>
      <ng-template #detail let-row="row">
        <rozie-detail-panel [row]="row" />
      </ng-template>
    </rozie-data-table>
  \`,
})
export class DemoComponent {
  rows = ${GROUP_ROWS};
  grouping: string[] = [];
  expanded: Record<string, boolean> | true = {};
}`,
    },
    {
      title: SET_K_TITLE,
      lang: 'ts',
      code: `import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: \`
    <!-- A family fill is a STATIC per-column override wired through the [templates]
         input — a plain Record<string, TemplateRef<unknown>>, type-erased per key (the
         one documented Angular divergence: no per-key scoped-param typing). Precedence
         per seam: templates()['<seam>-<id>'] → the generic #<seam> ng-template → the
         built-in render. editor-<id> needs editor="custom"; filter-<id> needs
         [filterable]="true" (shown on category below); cell-<id> / colHeader-<id> have
         no gate. -->
    <rozie-data-table
      [data]="rows"
      [templates]="{ 'cell-price': cellPriceTpl, 'colHeader-price': colHeaderPriceTpl, 'filter-category': filterCategoryTpl }"
    >
      <rozie-column field="name" header="Name" />
      <rozie-column field="category" header="Category" [filterable]="true" />
      <rozie-column field="price" header="Price" />
    </rozie-data-table>

    <ng-template #cellPriceTpl let-value="value">💲 {{ value }}</ng-template>
    <ng-template #colHeaderPriceTpl let-label="label">🏷️ {{ label }}</ng-template>
    <ng-template #filterCategoryTpl let-columnId="columnId" let-uniqueValues="uniqueValues" let-setFilter="setFilter">
      <select (change)="setFilter(columnId, $any($event.target).value || null)">
        <option value="">All</option>
        @for (v of uniqueValues; track v) { <option [value]="v">{{ v }}</option> }
      </select>
    </ng-template>
  \`,
})
export class DemoComponent {
  rows = ${FACET_ROWS};
}`,
    },
  ],
  solid: [
    {
      title: SET_A_TITLE,
      lang: 'tsx',
      code: `import { createSignal } from 'solid-js';
import { DataTable } from '@rozie-ui/data-table-solid';

export function Demo() {
  const rows = ${ROWS};
  const columns = ${COLS};
  const [sorting, setSorting] = createSignal<{ id: string; desc: boolean }[]>([]);
  return (
    <DataTable data={rows} columns={columns} sorting={sorting()} onSortingChange={setSorting} selectionMode="multiple" stickyHeader />
  );
}`,
    },
    {
      title: SET_B_TITLE,
      lang: 'tsx',
      code: `import { createSignal } from 'solid-js';
import { DataTable, Column } from '@rozie-ui/data-table-solid';

export function Demo() {
  const rows = ${ROWS};
  const [sorting, setSorting] = createSignal<{ id: string; desc: boolean }[]>([]);
  return (
    <DataTable
      data={rows}
      sorting={sorting()}
      onSortingChange={setSorting}
      selectionMode="multiple"
      stickyHeader
      cellSlot={({ columnId, value }) =>
        columnId === 'status' ? <StatusBadge status={value} /> : value
      }
    >
      <Column field="name" header="Name" sortable filterable />
      <Column field="email" header="Email" />
      <Column field="status" header="Status" sortable />
    </DataTable>
  );
}`,
    },
    {
      title: SET_C_TITLE,
      lang: 'tsx',
      code: `import { DataTable, Column } from '@rozie-ui/data-table-solid';

const rows = ${MANY_ROWS};

// HEIGHT — bound the scroll container with the --rozie-data-table-max-height CSS
// custom property (there is no height prop). DataTable takes no style/class prop, so
// set the token in your stylesheet on the table's own wrap element, scoped by a
// parent class (this also outranks the base.css default):
//   .orders .rozie-data-table-wrap { --rozie-data-table-max-height: 400px; }
// estimateRowHeight tunes the row-height seed.
export function Demo() {
  return (
    <div class="orders">
      <DataTable data={rows} virtual estimateRowHeight={48}>
        <Column field="name" header="Name" />
        <Column field="email" header="Email" />
        <Column field="status" header="Status" />
      </DataTable>
    </div>
  );
}`,
    },
    {
      title: SET_D_TITLE,
      lang: 'tsx',
      code: `import { createSignal } from 'solid-js';
import { DataTable, Column } from '@rozie-ui/data-table-solid';

export function Demo() {
  // The component OWNS edit state — bind ONE model ('data') + listen for commits.
  const [rows, setRows] = createSignal(${EDIT_ROWS});
  const statusOptions = ${STATUS_OPTIONS};
  return (
    <DataTable
      interactionMode="grid"
      data={rows()}
      onDataChange={setRows}
      onCellEditCommit={(p) => console.log('cell commit', p)}
      onRowEditCommit={(p) => console.log('row commit', p)}
      // The #editor scoped slot is a render prop on Solid (the documented edge).
      editorSlot={({ columnId, value, commit, cancel }) =>
        columnId === 'score' ? (
          <span>
            <button onClick={() => commit(Number(value) - 1)}>−</button>
            <button onClick={() => commit(Number(value) + 1)}>+</button>
            <button onClick={() => cancel()}>esc</button>
          </span>
        ) : null
      }
    >
      <Column field="name" header="Name" editable editor="text" />
      <Column field="qty" header="Qty" editable editor="number"
        validate={(value) => Number(value) >= 0 || 'must be >= 0'} />
      <Column field="status" header="Status" editable editor="select" editorOptions={statusOptions} />
      <Column field="active" header="Active" editable editor="checkbox" />
      <Column field="score" header="Score" editable editor="custom" />
    </DataTable>
  );
}`,
    },
    {
      title: SET_E_TITLE,
      lang: 'tsx',
      code: `import { createSignal } from 'solid-js';
import type { ExpandedState } from '@tanstack/table-core';
import { DataTable, Column } from '@rozie-ui/data-table-solid';

export function Demo() {
  // expandable opts in; the two-way \`expanded\` state keeps MULTIPLE rows open; getSubRows
  // yields depth-indented child rows.
  const rows = ${TREE_ROWS};
  const [expanded, setExpanded] = createSignal<ExpandedState>({});
  return (
    <DataTable
      data={rows}
      expandable
      expanded={expanded()}
      onExpandedChange={setExpanded}
      getSubRows={(row) => row.children}
    >
      <Column field="name" header="Name" />
      <Column field="headcount" header="Headcount" />
    </DataTable>
  );
}`,
    },
    {
      title: SET_E2_TITLE,
      lang: 'tsx',
      code: `import { DataTable, Column } from '@rozie-ui/data-table-solid';

export function Demo() {
  // The #detail scoped slot renders a panel under any open row (no sub-rows: a row with
  // children would expand into its children instead). It is a render prop on Solid.
  const rows = ${ROWS};
  return (
    <DataTable
      data={rows}
      expandable
      detailSlot={({ row }) => <aside class="detail">More about {row.name}</aside>}
    >
      <Column field="name" header="Name" />
      <Column field="email" header="Email" />
    </DataTable>
  );
}`,
    },
    {
      title: SET_F_TITLE,
      lang: 'tsx',
      code: `import { createSignal } from 'solid-js';
import { DataTable, Column } from '@rozie-ui/data-table-solid';

export function Demo() {
  // groupable enables grouping; the \`grouping\` model is an ORDERED column-id list;
  // aggregationFn rolls leaf values into the group header. #groupBar is HEADLESS (no drag).
  const rows = ${GROUP_ROWS};
  const [grouping, setGrouping] = createSignal<string[]>([]);
  const scoreRange = (columnId: string, leafRows: { getValue: (id: string) => number }[]) => {
    const v = leafRows.map((r) => Number(r.getValue(columnId)));
    return v.length ? Math.max(...v) - Math.min(...v) : 0;
  };
  return (
    <DataTable
      data={rows}
      groupable
      grouping={grouping()}
      onGroupingChange={setGrouping}
      // The #groupBar scoped slot is a render prop on Solid (the documented edge).
      groupBarSlot={({ grouping, groupableColumns, applyGrouping, clearGrouping }) => (
        <div>
          <button onClick={() => applyGrouping(['region', 'category'])}>Group region → category</button>
          <button onClick={() => clearGrouping()}>Clear</button>
          <span>{grouping.join(' → ') || 'ungrouped'} ({groupableColumns.length} groupable)</span>
        </div>
      )}
    >
      <Column field="region" header="Region" />
      <Column field="category" header="Category" />
      <Column field="units" header="Units" aggregationFn="sum" />
      <Column field="score" header="Score" aggregationFn={scoreRange} />
    </DataTable>
  );
}`,
    },
    {
      title: SET_G_TITLE,
      lang: 'tsx',
      code: `import { createSignal } from 'solid-js';
import { DataTable, Column } from '@rozie-ui/data-table-solid';

export function Demo() {
  // Faceting is HEADLESS + read-only (NO event, NO built-in control). The #filter slot
  // hands you \`uniqueValues\` (keys, cross-filtered) + numeric \`minMax\`.
  const rows = ${FACET_ROWS};
  const [columnFilters, setColumnFilters] = createSignal<{ id: string; value: unknown }[]>([]);
  return (
    <DataTable
      data={rows}
      columnFilters={columnFilters()}
      onColumnFiltersChange={setColumnFilters}
      // The #filter scoped slot is a render prop on Solid (the documented edge).
      filterSlot={({ columnId, uniqueValues, minMax }) =>
        columnId === 'category' ? (
          <fieldset>
            {uniqueValues.map((v: unknown) => <label><input type="checkbox" /> {String(v)}</label>)}
          </fieldset>
        ) : (
          <input type="range" min={minMax?.[0]} max={minMax?.[1]} />
        )
      }
    >
      <Column field="name" header="Name" />
      <Column field="category" header="Category" filterable />
      <Column field="price" header="Price" filterable />
    </DataTable>
  );
}`,
    },
    {
      title: SET_H_TITLE,
      lang: 'tsx',
      code: `import { createSignal, Switch, Match } from 'solid-js';
import {
  DataTable, Column,
  EditorText, EditorNumber, EditorSelect, EditorCheckbox, EditorDate,
} from '@rozie-ui/data-table-solid';

export function Demo() {
  // OPT-IN drop-in editors fill the #editor slot — DataTable stays the headless
  // default; the editors are additive named exports. Spread the slot scope through to
  // each drop-in ({ columnId, column, row, value, commit, cancel, autofocus }); EditorSelect
  // also takes \`options\`. Use them as-is, or fork one as a template.
  const [rows, setRows] = createSignal(${EDIT_ROWS});
  const statusOptions = ${STATUS_OPTIONS};
  return (
    <DataTable
      interactionMode="grid"
      data={rows()}
      onDataChange={setRows}
      onCellEditCommit={(p) => console.log('cell commit', p)}
      // The #editor scoped slot is a render prop on Solid (the documented edge).
      editorSlot={(scope) => (
        <Switch>
          <Match when={scope.columnId === 'name'}><EditorText {...scope} /></Match>
          <Match when={scope.columnId === 'qty'}><EditorNumber {...scope} /></Match>
          <Match when={scope.columnId === 'status'}><EditorSelect {...scope} options={statusOptions} /></Match>
          <Match when={scope.columnId === 'active'}><EditorCheckbox {...scope} /></Match>
          <Match when={scope.columnId === 'due'}><EditorDate {...scope} /></Match>
        </Switch>
      )}
    >
      <Column field="name" header="Name" editable editor="custom" />
      <Column field="qty" header="Qty" editable editor="custom" />
      <Column field="status" header="Status" editable editor="custom" />
      <Column field="active" header="Active" editable editor="custom" />
      <Column field="due" header="Due" editable editor="custom" />
    </DataTable>
  );
}`,
    },
    {
      title: SET_I_TITLE,
      lang: 'tsx',
      code: `import { createSignal, Switch, Match } from 'solid-js';
import {
  DataTable, Column,
  FilterText, FilterNumberRange, FilterSelect,
} from '@rozie-ui/data-table-solid';

export function Demo() {
  // OPT-IN drop-in filters fill the #filter slot — DataTable stays the headless
  // default; the filters are additive named exports. Mark each column filterable (the
  // #filter slot only renders for filterable columns) and spread the slot scope through
  // to each drop-in ({ columnId, value, uniqueValues, minMax, setFilter }).
  const rows = ${FACET_ROWS};
  const [columnFilters, setColumnFilters] = createSignal<{ id: string; value: unknown }[]>([]);
  return (
    <DataTable
      data={rows}
      columnFilters={columnFilters()}
      onColumnFiltersChange={setColumnFilters}
      // The #filter scoped slot is a render prop on Solid (the documented edge).
      filterSlot={(scope) => (
        <Switch>
          <Match when={scope.columnId === 'name'}><FilterText {...scope} /></Match>
          <Match when={scope.columnId === 'category'}><FilterSelect {...scope} /></Match>
          <Match when={scope.columnId === 'price'}><FilterNumberRange {...scope} /></Match>
        </Switch>
      )}
    >
      <Column field="name" header="Name" filterable />
      <Column field="category" header="Category" filterable />
      <Column field="price" header="Price" filterable />
    </DataTable>
  );
}`,
    },
    {
      title: SET_J_TITLE,
      lang: 'tsx',
      code: `import { createSignal } from 'solid-js';
import type { ExpandedState } from '@tanstack/table-core';
import {
  DataTable, Column, GroupBar, DetailPanel,
} from '@rozie-ui/data-table-solid';

export function Demo() {
  // OPT-IN drop-ins fill the #groupBar + #detail slots — DataTable stays the headless
  // default; both are additive named exports. Spread the slot scope through to each
  // (GroupBar gets { grouping, groupableColumns, applyGrouping, clearGrouping };
  // DetailPanel gets { row }). Use them as-is, or fork either as a starter.
  const rows = ${GROUP_ROWS};
  const [grouping, setGrouping] = createSignal<string[]>([]);
  const [expanded, setExpanded] = createSignal<ExpandedState>({});
  return (
    <DataTable
      data={rows}
      groupable
      expandable
      grouping={grouping()}
      onGroupingChange={setGrouping}
      expanded={expanded()}
      onExpandedChange={setExpanded}
      // The #groupBar / #detail scoped slots are render props on Solid (the documented edge).
      groupBarSlot={(scope) => <GroupBar {...scope} />}
      detailSlot={(scope) => <DetailPanel {...scope} />}
    >
      <Column field="region" header="Region" />
      <Column field="category" header="Category" />
      <Column field="units" header="Units" aggregationFn="sum" />
    </DataTable>
  );
}`,
    },
    {
      title: SET_K_TITLE,
      lang: 'tsx',
      code: `import { DataTable, Column } from '@rozie-ui/data-table-solid';

export function Demo() {
  // A family fill is a STATIC per-column override — the additive \`slots\` record prop,
  // NOT an extension of cellSlot/colHeaderSlot/filterSlot/editorSlot. Precedence per
  // seam: slots['<seam>-<id>'] → the generic <seam>Slot prop → the built-in render.
  // editor-<id> only reaches a column declared editor="custom"; filter-<id> only reaches
  // a column declared filterable (shown on \`category\` below); cell-<id> / colHeader-<id>
  // have no gate. A misspelled key silently no-ops — it typechecks (a trailing catch-all
  // index signature) but is never invoked.
  const rows = ${FACET_ROWS};
  return (
    <DataTable
      data={rows}
      slots={{
        'cell-price': ({ value }) => <>💲 {value}</>,
        'colHeader-price': ({ label }) => <>🏷️ {label}</>,
        'filter-category': ({ columnId, uniqueValues, setFilter }) => (
          <select onChange={(e) => setFilter(columnId, e.currentTarget.value || null)}>
            <option value="">All</option>
            {uniqueValues.map((v: unknown) => <option value={String(v)}>{String(v)}</option>)}
          </select>
        ),
      }}
    >
      <Column field="name" header="Name" />
      <Column field="category" header="Category" filterable />
      <Column field="price" header="Price" />
    </DataTable>
  );
}`,
    },
  ],
  lit: [
    {
      title: SET_A_TITLE,
      lang: 'ts',
      code: `import '@rozie-ui/data-table-lit';
import type { DataTable } from '@rozie-ui/data-table-lit';

// <rozie-data-table> is a custom element. Set \`data\`/\`columns\` as properties
// and listen for the change events (\`sort-change\`, \`search-change\`, \`column-search-change\`, …).
const el = document.querySelector<DataTable>('rozie-data-table');
if (el) {
  el.data = ${ROWS};
  el.columns = ${COLS};
  el.addEventListener('sort-change', (e) => {
    console.log('sorting', e.detail);
  });
}`,
    },
    // Lit attributes are kebab-case: every multi-word prop declares an explicit `attribute:`
    // (`interaction-mode`, `selection-mode`, `sticky-header`, `estimate-row-height`, …), and the
    // lowercase form is ignored. tests/readmeSamples.test.ts checks every attribute a sample writes
    // against the CEM sidecar (E-02 / P-3).
    {
      title: SET_B_TITLE,
      lang: 'ts',
      code: `import { html, render } from 'lit';
import '@rozie-ui/data-table-lit';

const rows = ${ROWS};

// Declare columns as <rozie-column> children and supply ONE cell renderer —
// a function returning a Lit template, dispatched by columnId.
render(html\`
  <rozie-data-table
    .data=\${rows}
    selection-mode="multiple"
    sticky-header
    .cell=\${({ columnId, value }) =>
      columnId === 'status' ? html\`<span class="badge">\${value}</span>\` : value}
  >
    <rozie-column field="name" header="Name" sortable filterable></rozie-column>
    <rozie-column field="email" header="Email"></rozie-column>
    <rozie-column field="status" header="Status" sortable></rozie-column>
  </rozie-data-table>
\`, document.body);`,
    },
    {
      title: SET_C_TITLE,
      lang: 'ts',
      code: `import { html, render } from 'lit';
import '@rozie-ui/data-table-lit';

const rows = ${MANY_ROWS};


// HEIGHT — bound the scroll container with the --rozie-data-table-max-height CSS custom
// property (there is no height prop). \`estimate-row-height\` tunes the seed:
//   <rozie-data-table .data=\${rows} virtual estimate-row-height="48"
//     style="--rozie-data-table-max-height: 400px"> … </rozie-data-table>`,
    },
    {
      title: SET_D_TITLE,
      lang: 'ts',
      code: `import { html, render } from 'lit';
import '@rozie-ui/data-table-lit';
import type { DataTable } from '@rozie-ui/data-table-lit';

// Setting the \`data\` property makes \`data\` controlled on Lit: the table reports each edit with
// \`data-change\` and shows it once you write \`e.detail\` back to the element.
let rows = ${EDIT_ROWS};
const statusOptions = ${STATUS_OPTIONS};
const validateQty = (value: unknown) => Number(value) >= 0 || 'must be >= 0';

render(html\`
  <rozie-data-table
    interaction-mode="grid"
    .data=\${rows}
    @data-change=\${(e: CustomEvent) => { rows = e.detail; (e.currentTarget as DataTable).data = rows; }}
    @cell-edit-commit=\${(e: CustomEvent) => console.log('cell commit', e.detail)}
    @row-edit-commit=\${(e: CustomEvent) => console.log('row commit', e.detail)}
    .editor=\${({ columnId, value, commit, cancel }) =>
      columnId === 'score'
        ? html\`<span>
            <button @click=\${() => commit(Number(value) - 1)}>−</button>
            <button @click=\${() => commit(Number(value) + 1)}>+</button>
            <button @click=\${() => cancel()}>esc</button>
          </span>\`
        : null}
  >
    <rozie-column field="name" header="Name" editable editor="text"></rozie-column>
    <rozie-column field="qty" header="Qty" editable editor="number" .validate=\${validateQty}></rozie-column>
    <rozie-column field="status" header="Status" editable editor="select" .editorOptions=\${statusOptions}></rozie-column>
    <rozie-column field="active" header="Active" editable editor="checkbox"></rozie-column>
    <rozie-column field="score" header="Score" editable editor="custom"></rozie-column>
  </rozie-data-table>
\`, document.body);`,
    },
    {
      title: SET_E_TITLE,
      lang: 'ts',
      code: `import { html, render } from 'lit';
import '@rozie-ui/data-table-lit';

const rows = ${TREE_ROWS};

// expandable opts in; getSubRows yields depth-indented nested rows. \`expanded-change\` reports
// the open set (unbound, the table keeps it itself).
render(html\`
  <rozie-data-table
    .data=\${rows}
    expandable
    .getSubRows=\${(row: { children?: unknown[] }) => row.children}
    @expanded-change=\${(e: CustomEvent) => console.log('expanded', e.detail)}
  >
    <rozie-column field="name" header="Name"></rozie-column>
    <rozie-column field="headcount" header="Headcount"></rozie-column>
  </rozie-data-table>
\`, document.body);`,
    },
    {
      title: SET_E2_TITLE,
      lang: 'ts',
      code: `import { html, render } from 'lit';
import '@rozie-ui/data-table-lit';

const rows = ${ROWS};

// The #detail scoped slot is the \`.detail\` property (a function returning a template); it
// renders under each open row (no sub-rows: a row with children would expand into its
// children instead).
render(html\`
  <rozie-data-table
    .data=\${rows}
    expandable
    .detail=\${({ row }) => html\`<aside class="detail">More about \${row.name}</aside>\`}
  >
    <rozie-column field="name" header="Name"></rozie-column>
    <rozie-column field="email" header="Email"></rozie-column>
  </rozie-data-table>
\`, document.body);`,
    },
    {
      title: SET_F_TITLE,
      lang: 'ts',
      code: `import { html, render } from 'lit';
import '@rozie-ui/data-table-lit';

const rows = ${GROUP_ROWS};
const scoreRange = (columnId: string, leafRows: { getValue: (id: string) => number }[]) => {
  const v = leafRows.map((r) => Number(r.getValue(columnId)));
  return v.length ? Math.max(...v) - Math.min(...v) : 0;
};

// groupable enables grouping; listen for \`group-change\`; #groupBar is the headless
// \`.groupBar\` property (NO built-in drag UI) — build the bar from its props.
render(html\`
  <rozie-data-table
    .data=\${rows}
    groupable
    @group-change=\${(e: CustomEvent) => console.log('grouping', e.detail)}
    .groupBar=\${({ grouping, groupableColumns, applyGrouping, clearGrouping }) => html\`
      <div>
        <button @click=\${() => applyGrouping(['region', 'category'])}>Group region → category</button>
        <button @click=\${() => clearGrouping()}>Clear</button>
        <span>\${grouping.join(' → ') || 'ungrouped'} (\${groupableColumns.length} groupable)</span>
      </div>\`}
  >
    <rozie-column field="region" header="Region"></rozie-column>
    <rozie-column field="category" header="Category"></rozie-column>
    <rozie-column field="units" header="Units" .aggregationFn=\${'sum'}></rozie-column>
    <rozie-column field="score" header="Score" .aggregationFn=\${scoreRange}></rozie-column>
  </rozie-data-table>
\`, document.body);`,
    },
    {
      title: SET_G_TITLE,
      lang: 'ts',
      code: `import { html, render } from 'lit';
import '@rozie-ui/data-table-lit';

const rows = ${FACET_ROWS};

// Faceting is HEADLESS + read-only (NO event, NO built-in control). The #filter slot is the
// \`.filter\` property; it receives \`uniqueValues\` (keys, cross-filtered) + numeric \`minMax\`.
render(html\`
  <rozie-data-table
    .data=\${rows}
    .filter=\${({ columnId, uniqueValues, minMax }) =>
      columnId === 'category'
        ? html\`<fieldset>\${uniqueValues.map((v: unknown) => html\`<label><input type="checkbox" /> \${v}</label>\`)}</fieldset>\`
        : html\`<input type="range" min=\${minMax?.[0]} max=\${minMax?.[1]} />\`}
  >
    <rozie-column field="name" header="Name"></rozie-column>
    <rozie-column field="category" header="Category" filterable></rozie-column>
    <rozie-column field="price" header="Price" filterable></rozie-column>
  </rozie-data-table>
\`, document.body);`,
    },
    {
      title: SET_H_TITLE,
      lang: 'ts',
      code: `import { html, render } from 'lit';
// The single side-effect import registers <rozie-data-table> AND the drop-in editor
// custom elements (<rozie-editor-text>, <rozie-editor-number>, <rozie-editor-select>,
// <rozie-editor-checkbox>, <rozie-editor-date>). DataTable stays the headless default;
// the editors are additive.
import '@rozie-ui/data-table-lit';
import type { DataTable } from '@rozie-ui/data-table-lit';

let rows = ${EDIT_ROWS};
const statusOptions = ${STATUS_OPTIONS};

// The #editor slot is the \`.editor\` property — a function returning a Lit template,
// dispatched by columnId. Pass the slot scope ({ columnId, columnLabel, column, row, value,
// commit, cancel, autofocus }) as element properties; <rozie-editor-select> also takes \`.options\`,
// and the text/number editors take \`.typedText\` (the text typed to open the editor).
render(html\`
  <rozie-data-table
    interaction-mode="grid"
    .data=\${rows}
    @data-change=\${(e: CustomEvent) => { rows = e.detail; (e.currentTarget as DataTable).data = rows; }}
    @cell-edit-commit=\${(e: CustomEvent) => console.log('cell commit', e.detail)}
    .editor=\${({ columnId, columnLabel, column, row, value, commit, cancel, autofocus, typedText }) => {
      const p = { columnId, columnLabel, column, row, value, commit, cancel, autofocus, typedText };
      switch (columnId) {
        case 'name':   return html\`<rozie-editor-text .columnId=\${p.columnId} .columnLabel=\${p.columnLabel} .column=\${p.column} .row=\${p.row} .value=\${p.value} .commit=\${p.commit} .cancel=\${p.cancel} .autofocus=\${p.autofocus} .typedText=\${p.typedText}></rozie-editor-text>\`;
        case 'qty':    return html\`<rozie-editor-number .columnId=\${p.columnId} .columnLabel=\${p.columnLabel} .column=\${p.column} .row=\${p.row} .value=\${p.value} .commit=\${p.commit} .cancel=\${p.cancel} .autofocus=\${p.autofocus} .typedText=\${p.typedText}></rozie-editor-number>\`;
        case 'status': return html\`<rozie-editor-select .columnId=\${p.columnId} .columnLabel=\${p.columnLabel} .column=\${p.column} .row=\${p.row} .value=\${p.value} .commit=\${p.commit} .cancel=\${p.cancel} .autofocus=\${p.autofocus} .options=\${statusOptions}></rozie-editor-select>\`;
        case 'active': return html\`<rozie-editor-checkbox .columnId=\${p.columnId} .columnLabel=\${p.columnLabel} .column=\${p.column} .row=\${p.row} .value=\${p.value} .commit=\${p.commit} .cancel=\${p.cancel} .autofocus=\${p.autofocus}></rozie-editor-checkbox>\`;
        case 'due':    return html\`<rozie-editor-date .columnId=\${p.columnId} .columnLabel=\${p.columnLabel} .column=\${p.column} .row=\${p.row} .value=\${p.value} .commit=\${p.commit} .cancel=\${p.cancel} .autofocus=\${p.autofocus}></rozie-editor-date>\`;
        default:       return null;
      }
    }}
  >
    <rozie-column field="name" header="Name" editable editor="custom"></rozie-column>
    <rozie-column field="qty" header="Qty" editable editor="custom"></rozie-column>
    <rozie-column field="status" header="Status" editable editor="custom"></rozie-column>
    <rozie-column field="active" header="Active" editable editor="custom"></rozie-column>
    <rozie-column field="due" header="Due" editable editor="custom"></rozie-column>
  </rozie-data-table>
\`, document.body);`,
    },
    {
      title: SET_I_TITLE,
      lang: 'ts',
      code: `import { html, render } from 'lit';
// The single side-effect import registers <rozie-data-table> AND the drop-in filter
// custom elements (<rozie-filter-text>, <rozie-filter-number-range>,
// <rozie-filter-select>). DataTable stays the headless default; the filters are additive.
import '@rozie-ui/data-table-lit';
import type { DataTable } from '@rozie-ui/data-table-lit';

let rows = ${FACET_ROWS};
let columnFilters: { id: string; value: unknown }[] = [];

// The #filter slot is the \`.filter\` property — a function returning a Lit template,
// dispatched by columnId. Pass the slot scope ({ columnId, columnLabel, value, uniqueValues,
// minMax, setFilter }) as element properties.
render(html\`
  <rozie-data-table
    .data=\${rows}
    .columnFilters=\${columnFilters}
    @column-filters-change=\${(e: CustomEvent) => { columnFilters = e.detail; (e.currentTarget as DataTable).columnFilters = columnFilters; }}
    .filter=\${({ columnId, columnLabel, value, setFilter, uniqueValues, minMax }) => {
      const p = { columnId, columnLabel, value, setFilter, uniqueValues, minMax };
      switch (columnId) {
        case 'name':     return html\`<rozie-filter-text .columnId=\${p.columnId} .columnLabel=\${p.columnLabel} .value=\${p.value} .setFilter=\${p.setFilter}></rozie-filter-text>\`;
        case 'category': return html\`<rozie-filter-select .columnId=\${p.columnId} .columnLabel=\${p.columnLabel} .value=\${p.value} .setFilter=\${p.setFilter} .uniqueValues=\${p.uniqueValues}></rozie-filter-select>\`;
        case 'price':    return html\`<rozie-filter-number-range .columnId=\${p.columnId} .columnLabel=\${p.columnLabel} .value=\${p.value} .setFilter=\${p.setFilter} .minMax=\${p.minMax}></rozie-filter-number-range>\`;
        default:         return null;
      }
    }}
  >
    <rozie-column field="name" header="Name" filterable></rozie-column>
    <rozie-column field="category" header="Category" filterable></rozie-column>
    <rozie-column field="price" header="Price" filterable></rozie-column>
  </rozie-data-table>
\`, document.body);`,
    },
    {
      title: SET_J_TITLE,
      lang: 'ts',
      code: `import { html, render } from 'lit';
// The single side-effect import registers <rozie-data-table> AND the drop-in
// <rozie-group-bar> + <rozie-detail-panel> custom elements. DataTable stays the headless
// default; both are additive.
import '@rozie-ui/data-table-lit';

const rows = ${GROUP_ROWS};

// #groupBar is the \`.groupBar\` property; #detail is the \`.detail\` property — each a
// function returning a Lit template, dispatched at render time. Pass the slot scope
// through as element properties (GroupBar: the group-bar scope; DetailPanel: { row }).
render(html\`
  <rozie-data-table
    .data=\${rows}
    groupable
    expandable
    .groupBar=\${({ grouping, groupableColumns, applyGrouping, clearGrouping }) =>
      html\`<rozie-group-bar .grouping=\${grouping} .groupableColumns=\${groupableColumns} .applyGrouping=\${applyGrouping} .clearGrouping=\${clearGrouping}></rozie-group-bar>\`}
    .detail=\${({ row }) => html\`<rozie-detail-panel .row=\${row}></rozie-detail-panel>\`}
  >
    <rozie-column field="region" header="Region"></rozie-column>
    <rozie-column field="category" header="Category"></rozie-column>
    <rozie-column field="units" header="Units" .aggregationFn=\${'sum'}></rozie-column>
  </rozie-data-table>
\`, document.body);`,
    },
    {
      title: SET_K_TITLE,
      lang: 'ts',
      code: `import { html, render } from 'lit';
import '@rozie-ui/data-table-lit';

const rows = ${FACET_ROWS};

// A family fill is a STATIC per-column override — the \`.rozieSlots\` record property
// (NOT an extension of \`.cell\` / \`.colHeader\` / \`.filter\` / \`.editor\`). Precedence per
// seam: rozieSlots['<seam>-<id>'] → the generic .<seam> property → the built-in render.
// editor-<id> needs editor="custom"; filter-<id> needs filterable (shown on category
// below); cell-<id> / colHeader-<id> have no gate.
render(html\`
  <rozie-data-table
    .data=\${rows}
    .rozieSlots=\${{
      'cell-price': ({ value }) => html\`💲 \${value}\`,
      'colHeader-price': ({ label }) => html\`🏷️ \${label}\`,
      'filter-category': ({ columnId, uniqueValues, setFilter }) => html\`
        <select @change=\${(e: Event) => setFilter(columnId, (e.target as HTMLSelectElement).value || null)}>
          <option value="">All</option>
          \${uniqueValues.map((v: unknown) => html\`<option value=\${String(v)}>\${String(v)}</option>\`)}
        </select>\`,
    }}
  >
    <rozie-column field="name" header="Name"></rozie-column>
    <rozie-column field="category" header="Category" filterable></rozie-column>
    <rozie-column field="price" header="Price"></rozie-column>
  </rozie-data-table>
\`, document.body);`,
    },
  ],
};

// The README "Peer dependencies:" install line is DERIVED from each leaf's
// actual `peerDependencies` (passed in from codegen, read from the leaf
// package.json) rather than a hand-kept per-target string — a curated list
// silently drifted from reality (it omitted `@tanstack/virtual-core` and the
// composed `@rozie-ui/popover-<target>` peer, both imported UNCONDITIONALLY at
// module top of the emitted code, so a reader who `npm i`-ed only the listed
// peers hit an unresolved-module build failure). Deriving from the manifest
// makes that class of drift impossible.
//
// Ordering is the package.json key order, which is authored framework
// runtime dep(s) → `@tanstack/table-core` engine → the rest. Only
// NON-optional peers are listed (optional peers must not be forced on the
// consumer via "install them alongside this package").
export function derivePeerLabel(peerDependencies = {}, peerDependenciesMeta = {}) {
  const keys = Object.keys(peerDependencies).filter(
    (name) => peerDependenciesMeta[name]?.optional !== true,
  );
  if (keys.length === 0) {
    throw new Error('derivePeerLabel: leaf package.json declares no peerDependencies');
  }
  return keys.join(' + ');
}

// Per-framework "obtain the imperative handle" snippets (`$expose`).
export const HANDLE_USAGE = {
  react: {
    lang: 'tsx',
    code: `import { useRef } from 'react';
import { DataTable, type DataTableHandle } from '@rozie-ui/data-table-react';

const tbl = useRef<DataTableHandle>(null);
// <DataTable ref={tbl} ... />
tbl.current?.toggleAllRows(true);
const selected = tbl.current?.getSelectedRows();
tbl.current?.editRow(0);                       // full-row edit on row 0
const range = tbl.current?.getSelectedRange(); // the active cell-range rectangle
tbl.current?.expandAll();                      // open every expandable row (collapseAll / toggleRowExpanded / getExpandedRows)
tbl.current?.applyGrouping(['region']);        // set grouping (clearGrouping to reset)
const cats = tbl.current?.getFacetedUniqueValues('category'); // cross-filtered facet keys (getFacetedMinMaxValues too)`,
  },
  vue: {
    lang: 'vue',
    code: `<script setup>
import { ref } from 'vue';
const tbl = ref();          // template ref
</script>

<template>
  <DataTable ref="tbl" :data="rows" />
  <button @click="tbl.clearSelection()">Clear</button>
  <button @click="tbl.editRow(0)">Edit row 0</button>
  <button @click="console.log(tbl.getSelectedRange())">Read range</button>
  <button @click="tbl.expandAll()">Expand all</button>
  <button @click="tbl.applyGrouping(['region'])">Group by region</button>
  <button @click="console.log(tbl.getFacetedUniqueValues('category'))">Facet keys</button>
</template>`,
  },
  svelte: {
    lang: 'svelte',
    code: `<script>
  let tbl;                  // component instance via bind:this
</script>

<DataTable bind:this={tbl} data={rows} />
<button onclick={() => tbl.clearSelection()}>Clear</button>
<button onclick={() => tbl.editRow(0)}>Edit row 0</button>
<button onclick={() => console.log(tbl.getSelectedRange())}>Read range</button>
<button onclick={() => tbl.expandAll()}>Expand all</button>
<button onclick={() => tbl.applyGrouping(['region'])}>Group by region</button>
<button onclick={() => console.log(tbl.getFacetedUniqueValues('category'))}>Facet keys</button>`,
  },
  angular: {
    lang: 'ts',
    code: `@Component({ /* ... */ })
export class DemoComponent {
  @ViewChild(DataTable) tbl!: DataTable;   // or the viewChild() signal
  selectAll() { this.tbl.toggleAllRows(true); }
  read() { return this.tbl.getSelectedRows(); }
  editFirstRow() { this.tbl.editRow(0); }            // full-row edit on row 0
  readRange() { return this.tbl.getSelectedRange(); } // the active cell-range rectangle
  expandEverything() { this.tbl.expandAll(); }       // collapseAll / toggleRowExpanded / getExpandedRows
  groupByRegion() { this.tbl.applyGrouping(['region']); } // clearGrouping to reset
  facetKeys() { return this.tbl.getFacetedUniqueValues('category'); } // getFacetedMinMaxValues too
}`,
  },
  solid: {
    lang: 'tsx',
    code: `import { DataTable, type DataTableHandle } from '@rozie-ui/data-table-solid';

let handle: DataTableHandle | undefined;
// The ref callback receives the HANDLE object (not the DOM node).
<DataTable ref={(h) => (handle = h)} data={rows} />;
handle?.toggleAllRows(true);
handle?.editRow(0);                       // full-row edit on row 0
const range = handle?.getSelectedRange(); // the active cell-range rectangle
handle?.expandAll();                      // collapseAll / toggleRowExpanded / getExpandedRows
handle?.applyGrouping(['region']);        // clearGrouping to reset
const cats = handle?.getFacetedUniqueValues('category'); // getFacetedMinMaxValues too`,
  },
  lit: {
    lang: 'ts',
    code: `// The custom element IS the handle — exposed methods are public element
// methods.
import type { DataTable } from '@rozie-ui/data-table-lit';

const el = document.querySelector<DataTable>('rozie-data-table');
if (el) {
  el.toggleAllRows(true);
  const selected = el.getSelectedRows();
  el.editRow(0);                       // full-row edit on row 0
  const range = el.getSelectedRange();  // the active cell-range rectangle
  el.expandAll();                      // collapseAll / toggleRowExpanded / getExpandedRows
  el.applyGrouping(['region']);        // clearGrouping to reset
  const cats = el.getFacetedUniqueValues('category'); // getFacetedMinMaxValues too
}`,
  },
};

// ---------------------------------------------------------------------------
// README rendering.
// ---------------------------------------------------------------------------

export function renderReadme(target, ir, eventManifest, pkgName, handleManifest = {}, peerLabel = '') {
  if (!peerLabel) {
    throw new Error(`renderReadme: missing derived peer-dependency label for target "${target}"`);
  }
  const usageSets = USAGE[target];
  if (!usageSets || usageSets.length === 0) {
    throw new Error(`renderReadme: no usage snippet for target "${target}"`);
  }
  const primaryLang = usageSets[0].lang;

  const lines = [];
  lines.push(`# ${pkgName}`);
  lines.push('');
  lines.push(
    `Idiomatic **${target}** \`DataTable\` — a headless, fully-accessible (WAI-ARIA) ` +
      `data table (sorting, global + per-column filtering, pagination, row selection, ` +
      `column visibility / resize / pinning (plus a programmatic \`columnOrder\` slice, ` +
      `no drag affordance), sticky header) compiled from one ` +
      `[Rozie](https://github.com/One-Learning-Community/rozie.js) source. ` +
      `The state engine is \`@tanstack/table-core\` — the SAME framework-agnostic core ` +
      `behind TanStack Table, wired to this framework's reactivity with NO per-framework ` +
      `adapter. The table's primary surfaces are themed through ${THEME_TOKEN_COUNT} ` +
      `\`--rozie-data-table-*\` custom properties, so it re-skins to any design ` +
      `system. This package is generated; do not edit \`src/\` by hand.`,
  );
  lines.push('');

  // Install
  lines.push('## Install');
  lines.push('');
  lines.push('```bash');
  lines.push(`npm i ${pkgName}`);
  lines.push('```');
  lines.push('');
  lines.push(`Peer dependencies: \`${peerLabel}\`. Install them alongside this package.`);
  lines.push('');

  // Disclose the @rozie/runtime-* dependency this leaf actually carries.
  // Derived from its package.json — null when the leaf imports none.
  const runtimeNote = runtimeDepNote(pkgName);
  if (runtimeNote) {
    lines.push(runtimeNote);
    lines.push('');
  }

  // Usage — one heading per aligned example set.
  lines.push('## Usage');
  lines.push('');
  lines.push(
    'Columns may be declared as a `columns` config array **or** as `<Column>` children ' +
      '(or both — an id-keyed last-write-wins union). Per-cell rendering is one parent ' +
      '`#cell` / `#colHeader` renderer on `<DataTable>`, dispatched by `columnId`, so it ' +
      'works the same with either column form.',
  );
  lines.push('');
  for (const set of usageSets) {
    lines.push(`### ${set.title}`);
    lines.push('');
    lines.push('```' + set.lang);
    lines.push(set.code);
    lines.push('```');
    lines.push('');
  }

  // Theming
  lines.push('## Theming');
  lines.push('');
  lines.push(
    `The table's primary surfaces are themed through ${THEME_TOKEN_COUNT} \`--rozie-data-table-*\` CSS custom ` +
      'properties — override any of them at any ancestor scope' +
      (target === 'lit'
        ? ' (on Lit, set them at or above the `<rozie-data-table>` element — `:root`, a ' +
          'wrapper, or the element itself — never on the `.rozie-data-table` classes, which ' +
          'render inside the shadow root where a document stylesheet cannot reach them)'
        : '') +
      '. Some internal details (the grid active-cell ring, range highlight, fill handle, ' +
      'the per-header column ⋯ menu, and most of the pagination bar beyond its control ' +
      'border/radius/disabled-opacity) are not yet part of the public token surface. ' +
      'Ready-made design-system bridges ship in the package (import `base.css` first, ' +
      'then a bridge):',
  );
  lines.push('');
  lines.push('```' + (target === 'lit' ? 'ts' : primaryLang === 'vue' ? 'ts' : primaryLang));
  if (target === 'svelte') {
    // A bare `import` is not valid top-level Svelte file content — it has to
    // live inside a <script> block, the way the Vue/Angular equivalents above
    // are already valid as plain `ts`.
    lines.push('<script>');
    lines.push(`  import '${pkgName}/themes/base.css';`);
    lines.push(`  import '${pkgName}/themes/shadcn.css';    // or material.css, bootstrap.css`);
    lines.push('</script>');
  } else {
    lines.push(`import '${pkgName}/themes/base.css';`);
    lines.push(`import '${pkgName}/themes/shadcn.css';    // or material.css, bootstrap.css`);
  }
  lines.push('```');
  lines.push('');

  // Props
  lines.push('## Props');
  lines.push('');
  lines.push('| Name | Type | Default | Two-way (model) | Required | Description |');
  lines.push('| --- | --- | --- | :---: | :---: | --- |');
  for (const p of ir.props) {
    const type = renderPropType(p.typeAnnotation);
    const def = renderPropDefault(p.defaultValue);
    const model = p.isModel ? '✓' : '';
    const required = p.required ? '✓' : '';
    // Description is the LAST column on purpose: validateDocsPropsTable reads only
    // cells[0]/[1]/[2] (name/type/default), so appending here cannot shift the
    // validated indices. T-58-08: escape pipes + collapse newlines so an author
    // `docs.description` containing `|` or a line break cannot break the Markdown
    // table row (mirrors the table-cell safety the Events column relies on).
    lines.push(
      `| \`${p.name}\` | \`${type}\` | \`${def}\` | ${model} | ${required} | ${renderPropDescription(p)} |`,
    );
  }
  lines.push('');

  // Events
  lines.push('## Events');
  lines.push('');
  if (target === 'lit' && litEventNamesDiverge(ir.emits)) {
    lines.push(LIT_EVENT_NOTE);
    lines.push('');
  }
  lines.push('| Event | Description |');
  lines.push('| --- | --- |');
  for (const ev of ir.emits) {
    const desc = eventManifest[ev];
    if (!desc) throw new Error(`renderReadme: event "${ev}" missing from event-manifest`);
    const eventCol = target === 'lit' ? litEventName(ev) : ev;
    lines.push(`| \`${eventCol}\` | ${desc} |`);
  }
  lines.push('');

  // Imperative handle.
  if (ir.expose && ir.expose.length > 0) {
    const handleUsage = HANDLE_USAGE[target];
    if (!handleUsage) throw new Error(`renderReadme: no handle-usage snippet for target "${target}"`);
    lines.push('## Imperative handle');
    lines.push('');
    lines.push(
      'Beyond props, the component exposes imperative methods (declared once in the Rozie source ' +
        'via `$expose`). Grab a handle with the native ref mechanism and call them directly:',
    );
    lines.push('');
    lines.push('| Method | Description |');
    lines.push('| --- | --- |');
    for (const m of ir.expose) {
      const desc = handleManifest[m.name];
      if (!desc) throw new Error(`renderReadme: exposed method "${m.name}" missing from handle-manifest`);
      lines.push(`| \`${m.name}\` | ${desc} |`);
    }
    lines.push('');
    lines.push('```' + handleUsage.lang);
    lines.push(handleUsage.code);
    lines.push('```');
    lines.push('');
  }

  // Slots
  lines.push('## Slots');
  lines.push('');
  lines.push(
    'All rendering slots live on the parent `<DataTable>` (a `<Column>` carries metadata ' +
      'only). The `cell` / `colHeader` slots are single renderers dispatched by `columnId` ' +
      '— switch on it to vary the render per column; a column the slot does not render shows ' +
      'the plain accessor value. (On React/Solid these are render-prop props — `renderCell` / ' +
      '`renderColHeader` / `cellSlot` / `colHeaderSlot`; on Lit they are the `.cell` / ' +
      '`.colHeader` properties — the documented cross-framework divergence.)',
  );
  lines.push('');
  lines.push(
    'The `detail` (expandable rows), `groupBar` (grouping), `filter` (faceted filtering) and ' +
      '`placeholder` (lazy-loading skeleton) scoped slots follow the SAME render-prop ' +
      'convention: on React they are `renderDetail` / `renderGroupBar` / `renderFilter` / ' +
      '`renderPlaceholder`; on Solid they are `detailSlot` / `groupBarSlot` / `filterSlot` / ' +
      '`placeholderSlot`; on Lit they are the `.detail` / `.groupBar` / `.filter` / ' +
      '`.placeholder` properties — the documented React render-prop edge (per the ' +
      'cross-framework compatibility bar). On Vue / Svelte / Angular they are ordinary named ' +
      'scoped slots (`#detail` / `#groupBar` / `#filter` / `#placeholder`). The `groupBar` and ' +
      '`filter` slots are HEADLESS — the component ships NO built-in group-bar / facet control, ' +
      'so the consumer builds the UI purely from the exposed slot props. `placeholder` DOES ship ' +
      'a default (a skeleton bar) — fill it only to replace that default with your own loading ' +
      'affordance; it renders for a `virtual` + `manual` + `rowCount` row not yet present in `data`.',
  );
  lines.push('');
  lines.push(
    '`cell`, `colHeader`, `filter` and `editor` each also have a **per-column slot ' +
      'family** — a statically-named fill per `columnId` (`cell-price`, `colHeader-price`, ' +
      '`filter-category`, `editor-score`, …) that takes precedence OVER the matching ' +
      'generic slot above it: `<seam>-<id>` → the generic `<seam>` slot → the built-in ' +
      'render. `editor-<id>` (and `editor`) only render on a column declared ' +
      '`editor="custom"`; `filter-<id>` (and `filter`) only render on a column declared ' +
      '`filterable`; `cell-<id>` / `colHeader-<id>` have no gate. The auto-injected ' +
      'row-select / row-expander chrome columns never reach any family — they are ' +
      `excluded structurally. ${FAMILY_SYNTAX_NOTE[target] || ''}`,
  );
  lines.push('');
  lines.push(
    'A misspelled family key does not fail to compile — the emitted type carries a ' +
      'trailing catch-all index signature alongside the templated key, so it typechecks ' +
      'but is simply never invoked. See the "Per-column slot families" example in Usage ' +
      'above for the full per-target syntax.',
  );
  lines.push('');
  lines.push('| Slot | Params |');
  lines.push('| --- | --- |');
  // De-duplicate by IDENTITY = `namePrefix ?? name`, NOT by `name` alone. Two reasons a
  // slot repeats in `ir.slots`:
  //  1. The same logical slot is DECLARED more than once in the source when a template
  //     branch is duplicated for an r-if/r-else structural guard (phase 53 windowing
  //     duplicates the <table> — and thus its #cell/#colHeader/#selectAll/#selectCell
  //     slots — across the virtual and non-virtual branches).
  //  2. A DYNAMIC-NAME slot FAMILY (`:name="`cell-${id}`"`) carries its public identity in
  //     `namePrefix` ('cell-'), NOT in `name` — `name` is the SAME empty-string sentinel
  //     for every family declaration AND for the plain default `<slot />`. Deduping on
  //     `name` alone collapsed all four of this component's families onto that one
  //     existing default-slot row — the exact blind spot docs/scripts/surface-hash.mjs
  //     had before commit 7f6abc104 (see that commit for the sibling fix). Keying on
  //     `namePrefix ?? name` gives each family its own row instead.
  const seenSlots = new Set();
  for (const s of ir.slots) {
    const identity = s.namePrefix ?? s.name;
    if (seenSlots.has(identity)) continue;
    seenSlots.add(identity);
    const label = s.namePrefix ? `${s.namePrefix}<id>` : renderSlotName(s.name);
    lines.push(`| ${label} | ${slotParams(s)} |`);
  }
  lines.push('');

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Docs props-table validator (VALIDATE-NOT-OVERWRITE).
// ---------------------------------------------------------------------------

export function validateDocsPropsTable(ir, docsMarkdown) {
  const errors = [];

  // The props table is a `## Props` (H2) section on the API reference page
  // (docs/components/data-table-api.md since the 260623-dt8 docs restructure);
  // it was a `### Props` (H3) on the old single-page guide. Accept either heading
  // level so the validator follows the canonical table wherever the IA puts it.
  const headingMatch = docsMarkdown.match(/(?:^|\n)#{2,3} Props(?=\s|$)/);
  if (!headingMatch) {
    return { ok: false, errors: ['docs: "## Props" heading not found'], checkedRows: 0 };
  }
  const afterHeading = docsMarkdown.slice(headingMatch.index + headingMatch[0].length);
  const nextHeadingIdx = afterHeading.search(/\n#{1,3}\s/);
  const section = nextHeadingIdx === -1 ? afterHeading : afterHeading.slice(0, nextHeadingIdx);

  // D-05: when the `## Props` section is a build-time `rozie-props` fence, the docs
  // table IS regenerated from the SAME `ir` at vitepress build, so the IR-vs-docs
  // structural drift check is moot — short-circuit to a pass. This relaxation is
  // SCOPED to the fence path; the legacy hand-authored-row throw-on-drift path below
  // is untouched, so other families still get the full structural check.
  if (/\n```\s*rozie-props\b/.test(section)) {
    return { ok: true, errors: [], checkedRows: 0 };
  }

  const docRows = new Map();
  for (const rawLine of section.split('\n')) {
    const line = rawLine.trim();
    if (!line.startsWith('|')) continue;
    const cells = line
      .split(/(?<!\\)\|/)
      .slice(1, -1)
      .map((c) => c.replace(/\\\|/g, '|').trim());
    if (cells.length < 3) continue;
    const nameMatch = cells[0].match(/^`([^`]+)`$/);
    if (!nameMatch) continue;
    docRows.set(nameMatch[1], { type: cells[1], def: cells[2] });
  }

  const irNames = new Set(ir.props.map((p) => p.name));
  const docNames = new Set(docRows.keys());
  for (const n of irNames) if (!docNames.has(n)) errors.push(`docs missing prop row: "${n}" (present in source)`);
  for (const n of docNames) if (!irNames.has(n)) errors.push(`docs has stale prop row: "${n}" (absent from source)`);

  const stripCode = (s) => s.replace(/`/g, '').trim();
  for (const p of ir.props) {
    const doc = docRows.get(p.name);
    if (!doc) continue;
    const irType = renderPropType(p.typeAnnotation);
    const docType = stripCode(doc.type);
    const docTypeTokens = docType.split('|').map((t) => t.trim());
    if (!docTypeTokens.includes(irType)) {
      errors.push(`prop "${p.name}": type drift — source \`${irType}\`, docs \`${docType}\``);
    }
    const irDef = renderPropDefault(p.defaultValue);
    const docDef = stripCode(doc.def);
    if (irDef !== '—' && docDef !== irDef) {
      errors.push(`prop "${p.name}": default drift — source \`${irDef}\`, docs \`${docDef}\``);
    }
  }

  return { ok: errors.length === 0, errors, checkedRows: docRows.size };
}
