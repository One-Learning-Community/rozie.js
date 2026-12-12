# @rozie-ui/data-table-angular

Idiomatic **angular** `DataTable` — a headless, fully-accessible (WAI-ARIA) data table (sorting, global + per-column filtering, pagination, row selection, column visibility / resize / pinning (plus a programmatic `columnOrder` slice, no drag affordance), sticky header) compiled from one [Rozie](https://github.com/One-Learning-Community/rozie.js) source. The state engine is `@tanstack/table-core` — the SAME framework-agnostic core behind TanStack Table, wired to this framework's reactivity with NO per-framework adapter. The table's primary surfaces are themed through 20 `--rozie-data-table-*` custom properties, so it re-skins to any design system. This package is generated; do not edit `src/` by hand.

## Install

```bash
npm i @rozie-ui/data-table-angular
```

Peer dependencies: `@angular/core + @angular/common + @angular/forms + @tanstack/table-core + @tanstack/virtual-core + @rozie-ui/popover-angular`. Install them alongside this package.

Also installed: `@rozie/runtime-angular` — Rozie's small, tree-shaken runtime helper package (controllable state, keyboard navigation, event modifiers, and safe interpolation). It arrives as a regular dependency, so npm pulls it for you. Your bundler keeps only the helpers this component actually uses — typically a few hundred bytes to a few KB, minified and gzipped. [What's in it and what it costs](https://github.com/One-Learning-Community/rozie.js/blob/main/docs/guide/output-and-runtime.md).

## Usage

Columns may be declared as a `columns` config array **or** as `<Column>` children (or both — an id-keyed last-write-wins union). Per-cell rendering is one parent `#cell` / `#colHeader` renderer on `<DataTable>`, dispatched by `columnId`, so it works the same with either column form.

### Columns as a config array

```ts
import { Component } from '@angular/core';
import { DataTable } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable],
  template: `
    <rozie-data-table [data]="rows" [columns]="columns" [(sorting)]="sorting" selectionMode="multiple" [stickyHeader]="true" />
  `,
})
export class DemoComponent {
  rows = [
    { id: 1, name: 'Ada Lovelace',   email: 'ada@analytical.engine',  status: 'active' },
    { id: 2, name: 'Alan Turing',    email: 'alan@bletchley.park',    status: 'active' },
    { id: 3, name: 'Grace Hopper',   email: 'grace@navy.mil',         status: 'away'   },
  ];
  columns = [
    { field: 'name',   header: 'Name',   sortable: true, filterable: true },
    { field: 'email',  header: 'Email' },
    { field: 'status', header: 'Status', sortable: true },
  ];
  sorting: { id: string; desc: boolean }[] = [];
}
```

### Declarative `<Column>` children + a custom cell

```ts
import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: `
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
  `,
})
export class DemoComponent {
  rows = [
    { id: 1, name: 'Ada Lovelace',   email: 'ada@analytical.engine',  status: 'active' },
    { id: 2, name: 'Alan Turing',    email: 'alan@bletchley.park',    status: 'active' },
    { id: 3, name: 'Grace Hopper',   email: 'grace@navy.mil',         status: 'away'   },
  ];
  sorting: { id: string; desc: boolean }[] = [];
}
```

### Virtualized rows (windowing)

```ts
import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: `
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
  `,
})
export class DemoComponent {
  rows = Array.from({ length: 10_000 }, (_, i) => ({
    id: i + 1,
    name: `Row ${i + 1}`,
    email: `user${i + 1}@example.com`,
    status: i % 2 ? 'active' : 'away',
  }));
}
```

### Editable cells (inline edit + validation)

```ts
import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: `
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
  `,
})
export class DemoComponent {
  rows = [
    { id: 1, name: 'Alpha', qty: 3, status: 'active',   active: true,  score: 41, due: '2027-01-15' },
    { id: 2, name: 'Beta',  qty: 7, status: 'archived', active: false, score: 92, due: '2027-02-01' },
  ];
  statusOptions = [
    { value: 'active',   label: 'Active' },
    { value: 'archived', label: 'Archived' },
    { value: 'pending',  label: 'Pending' },
  ];
  validateQty = (value: unknown) => Number(value) >= 0 || 'must be >= 0';
  onCellCommit(p: unknown) { console.log('cell commit', p); }
  onRowCommit(p: unknown) { console.log('row commit', p); }
}
```

### Expandable rows: nested sub-rows (`getSubRows`)

```ts
import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: `
    <!-- expandable opts in; [(expanded)] keeps MULTIPLE rows open; getSubRows yields nested rows. -->
    <rozie-data-table [data]="rows" [expandable]="true" [(expanded)]="expanded" [getSubRows]="getSubRows">
      <rozie-column field="name" header="Name" />
      <rozie-column field="headcount" header="Headcount" />
    </rozie-data-table>
  `,
})
export class DemoComponent {
  rows = [
    { id: 1, name: 'Engineering', headcount: 12, children: [
      { id: 11, name: 'Frontend', headcount: 5 },
      { id: 12, name: 'Backend',  headcount: 7 },
    ] },
    { id: 2, name: 'Sales', headcount: 8 },
  ];
  expanded: Record<string, boolean> | true = {};
  getSubRows = (row: { children?: unknown[] }) => row.children;
}
```

### Expandable rows: a detail panel (`#detail`)

```ts
import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: `
    <!-- The #detail scoped slot is an ng-template receiving { row }; it renders under each open
         row (no sub-rows: a row with children would expand into its children instead). -->
    <rozie-data-table [data]="rows" [expandable]="true">
      <rozie-column field="name" header="Name" />
      <rozie-column field="email" header="Email" />

      <ng-template #detail let-row="row">
        <aside class="detail">More about {{ row.name }}</aside>
      </ng-template>
    </rozie-data-table>
  `,
})
export class DemoComponent {
  rows = [
    { id: 1, name: 'Ada Lovelace',   email: 'ada@analytical.engine',  status: 'active' },
    { id: 2, name: 'Alan Turing',    email: 'alan@bletchley.park',    status: 'active' },
    { id: 3, name: 'Grace Hopper',   email: 'grace@navy.mil',         status: 'away'   },
  ];
}
```

### Grouping + aggregation (headless `#groupBar`)

```ts
import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: `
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
  `,
})
export class DemoComponent {
  rows = [
    { id: 1, region: 'North', category: 'Hardware', units: 3, score: 41 },
    { id: 2, region: 'North', category: 'Hardware', units: 5, score: 67 },
    { id: 3, region: 'North', category: 'Software', units: 2, score: 90 },
    { id: 4, region: 'South', category: 'Hardware', units: 7, score: 60 },
  ];
  grouping: string[] = [];
  scoreRange = (columnId: string, leafRows: { getValue: (id: string) => number }[]) => {
    const v = leafRows.map((r) => Number(r.getValue(columnId)));
    return v.length ? Math.max(...v) - Math.min(...v) : 0;
  };
  onGroupChange(g: string[]) { console.log('grouping', g); }
}
```

### Faceted filtering exposure (headless `#filter`)

```ts
import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: `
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
  `,
})
export class DemoComponent {
  rows = [
    { id: 1, name: 'Alpha',   category: 'Hardware', price: 30 },
    { id: 2, name: 'Beta',    category: 'Software', price: 90 },
    { id: 3, name: 'Gamma',   category: 'Hardware', price: 10 },
    { id: 4, name: 'Delta',   category: 'Service',  price: 50 },
  ];
  columnFilters: { id: string; value: unknown }[] = [];
}
```

### Drop-in editor components (`#editor`)

```ts
import { Component } from '@angular/core';
import {
  DataTable, Column,
  EditorText, EditorNumber, EditorSelect, EditorCheckbox, EditorDate,
} from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column, EditorText, EditorNumber, EditorSelect, EditorCheckbox, EditorDate],
  template: `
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
  `,
})
export class DemoComponent {
  rows = [
    { id: 1, name: 'Alpha', qty: 3, status: 'active',   active: true,  score: 41, due: '2027-01-15' },
    { id: 2, name: 'Beta',  qty: 7, status: 'archived', active: false, score: 92, due: '2027-02-01' },
  ];
  statusOptions = [
    { value: 'active',   label: 'Active' },
    { value: 'archived', label: 'Archived' },
    { value: 'pending',  label: 'Pending' },
  ];
  onCellCommit(p: unknown) { console.log('cell commit', p); }
}
```

### Drop-in filter components (`#filter`)

```ts
import { Component } from '@angular/core';
import {
  DataTable, Column,
  FilterText, FilterNumberRange, FilterSelect,
} from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column, FilterText, FilterNumberRange, FilterSelect],
  template: `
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
  `,
})
export class DemoComponent {
  rows = [
    { id: 1, name: 'Alpha',   category: 'Hardware', price: 30 },
    { id: 2, name: 'Beta',    category: 'Software', price: 90 },
    { id: 3, name: 'Gamma',   category: 'Hardware', price: 10 },
    { id: 4, name: 'Delta',   category: 'Service',  price: 50 },
  ];
  columnFilters: { id: string; value: unknown }[] = [];
}
```

### Drop-in group bar + detail panel (`#groupBar` / `#detail`)

```ts
import { Component } from '@angular/core';
import {
  DataTable, Column, GroupBar, DetailPanel,
} from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column, GroupBar, DetailPanel],
  template: `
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
  `,
})
export class DemoComponent {
  rows = [
    { id: 1, region: 'North', category: 'Hardware', units: 3, score: 41 },
    { id: 2, region: 'North', category: 'Hardware', units: 5, score: 67 },
    { id: 3, region: 'North', category: 'Software', units: 2, score: 90 },
    { id: 4, region: 'South', category: 'Hardware', units: 7, score: 60 },
  ];
  grouping: string[] = [];
  expanded: Record<string, boolean> | true = {};
}
```

### Per-column slot families (`cell-<id>` / `colHeader-<id>` / `filter-<id>` / `editor-<id>`)

```ts
import { Component } from '@angular/core';
import { DataTable, Column } from '@rozie-ui/data-table-angular';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DataTable, Column],
  template: `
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
  `,
})
export class DemoComponent {
  rows = [
    { id: 1, name: 'Alpha',   category: 'Hardware', price: 30 },
    { id: 2, name: 'Beta',    category: 'Software', price: 90 },
    { id: 3, name: 'Gamma',   category: 'Hardware', price: 10 },
    { id: 4, name: 'Delta',   category: 'Service',  price: 50 },
  ];
}
```

## Theming

The table's primary surfaces are themed through 20 `--rozie-data-table-*` CSS custom properties — override any of them at any ancestor scope. Some internal details (the grid active-cell ring, range highlight, fill handle, the per-header column ⋯ menu, and most of the pagination bar beyond its control border/radius/disabled-opacity) are not yet part of the public token surface. Ready-made design-system bridges ship in the package (import `base.css` first, then a bridge):

```ts
import '@rozie-ui/data-table-angular/themes/base.css';
import '@rozie-ui/data-table-angular/themes/shadcn.css';    // or material.css, bootstrap.css
```

## Props

| Name | Type | Default | Two-way (model) | Required | Description |
| --- | --- | --- | :---: | :---: | --- |
| `data` | `Array` | `[]` | ✓ |  | The row data — `model: true`, so a committed cell/row edit writes a **fresh** array back through the two-way `data` binding; a one-way `:data` stays uncontrolled (edits are kept internally). On React and Solid the uncontrolled form is `defaultData` with no `data` prop. A stable reference per Rozie's setup-once model — fed directly into table-core (never map/cloned in the watcher). |
| `columns` | `Array` | `[]` |  |  | Config-array column fallback (lower precedence than `<Column>` children). A leaf entry needs `field` or `id` and accepts: `id`, `field`, `header`, `sortable`, `filterable`, `filterFn`, `sortingFn`, `pinned`, `width` (px), `minWidth` / `maxWidth` (px), `align`, `disableResize`, `disableHiding`, `disablePinning`, `disableGrouping`, `aggregationFn`, `editable`, `editor`, `editorOptions`, `validate`. A group entry takes only `id`, `header` and `columns` (its children, entries of this same shape) and needs `id` or `header`; leaf options on a group are a type error (the runtime always ignored them), and a group with neither `id` nor `header` is dropped. `filterFn`/`sortingFn` take a table-core built-in name or a custom function. An unrecognised key is ignored and logs a `console.warn` in development builds (silent in production). Columns may come from this array, from `<Column>` children, or both (id-keyed last-write-wins union). A `pinned` value of `'start'` or `'end'` is applied once as the table's initial `columnPinning` state — identical to `<Column pinned>` — which also REORDERS that column, since table-core orders visible cells `[start-pinned, center, end-pinned]`. Start and end are logical edges: under `dir="rtl"` the start rail is on the right. The older `'left'` / `'right'` are still accepted (as `'start'` / `'end'`) with a development-build deprecation warning, and stop working in 2.0. A consumer who has already expressed a pin (an initial two-way `columnPinning` model value or an interactive pin) owns the slice and this declaration is ignored. |
| `selectionMode` | `String` | `"none"` |  |  | Row-selection mode: `'none'` \| `'single'` \| `'multiple'`. `'multiple'` auto-injects a leading checkbox column with a select-all header. |
| `sorting` | `Array` | `[]` | ✓ |  | `SortingState` — `[{ id, desc }]`. Uncontrolled fallback when unbound. Two-way: writes funnel a fresh value through the `sort-change` event regardless of binding. |
| `globalFilter` | `String` | `''` | ✓ |  | The global search string — narrows all columns. Feeds `getFilteredRowModel()`. Notification event: `search-change`. Two-way: fires `search-change` regardless of binding. |
| `columnFilters` | `Array` | `[]` | ✓ |  | `ColumnFiltersState` — `[{ id, value }]` per-column narrowing (gated by each column's `filterable`). Two-way: whole-array replace on write, fires `column-search-change`. |
| `pagination` | `Object` | `{…}` | ✓ |  | `{ pageIndex, pageSize }`. Defaults to `{ pageIndex: 0, pageSize: 10 }`; feeds the prev/next + page-size chrome (and `getPaginatedRowModel()`). Two-way: funnels a fresh object through `page-change`. |
| `manual` | `Boolean` | `false` |  |  | Server-side hook: sets `manualPagination` / `manualFiltering` / `manualSorting` so table-core trusts the consumer-supplied rows and only emits the change events (the consumer fetches each page). |
| `rowCount` | `Number` | `null` |  |  | Total server-side row count for `manual` pagination; lets the table compute page count when it doesn't hold the full dataset. |
| `pageCount` | `Number` | `null` |  |  | Explicit total page count for `manual` pagination; overrides rowCount-derived count. |
| `disableToolbar` | `Boolean` | `false` |  |  | Hide the toolbar above the table (the search box and the Columns menu). Default `false`. The `globalFilter` model still filters rows. |
| `disableColumnMenu` | `Boolean` | `false` |  |  | Hide both column menus: the toolbar Columns menu (show/hide columns) and the ⋯ options menu in each header (pin and hide). Default `false`. The search box stays; the `columnVisibility` / `columnPinning` models and the `toggleColumnVisibility()` / `pinColumn()` handle verbs still work. |
| `disablePager` | `Boolean` | `false` |  |  | Hide the pager controls (Prev / Next, the page status and the rows-per-page select). Default `false`. Pagination still applies, so the body shows one page of `pageSize` rows; to show every row, set a `pageSize` at least as large as the data. Drive the page yourself through the `pagination` model or the `setPage()` / `setPageSize()` handle verbs. |
| `pageSizeOptions` | `Array` | `[…]` |  |  | The choices in the rows-per-page select, as positive whole numbers. Default `[10, 25, 50, 100]`. If the current page size is not in the list it is added, and the list is shown in ascending order. |
| `labels` | `DataTableLabelsInput` | `null` |  |  | Replaces the text the table renders on its own: the search box and Columns menu, header menu items and button names, checkbox and expander names, the pager, and the screen-reader announcements. Pass any subset of `DataTableLabels` (typed `DataTableLabelsInput`); keys you leave out keep the English default. Text with a number or a name is a function (`pageStatus: (page, pageCount) => …`), so a translation can change the word order. Binding a new object updates the text in place, without a remount; on Vue, Svelte and Solid a key changed in place on a reactive object also updates it, while React, Angular and Lit need a new object. Text inside your own slots is yours. Define the object in your script and bind it (Angular templates reject inline arrow functions). |
| `loading` | `Boolean` | `false` |  |  | Show the loading indicator (the `#loadingIndicator` slot, default text `labels.loading`) above the table and set `aria-busy="true"` on the `<table>`. Rows already rendered stay in place (dimmed); while `loading` is true the empty state is not shown. Default `false`. |
| `rowClass` | `DataTableRowClass` | `null` |  |  | Extra classes for each record row's `<tr>`: `(row, index) => string \| string[] \| Record<string, boolean> \| undefined`, where `row` is the original data object and `index` its absolute display-order index: the row's position after sorting, filtering, grouping and expansion, before pagination (the same index `row-activate` reports). Group header rows and lazy placeholder rows never get it. Returning `undefined` adds nothing; a function that throws adds nothing (with one console warning outside production). Define the function in your script and bind it (Angular templates reject inline arrow functions). |
| `expandable` | `Boolean` | `false` |  |  | Opt-in **expandable rows**. When `true`, a leading chevron expander column auto-injects (after the select column) and `getExpandedRowModel` activates; default `false` is byte-identical-off. Every row can expand to reveal a `#detail` panel unless `getSubRows` is supplied (then only rows with children expand). Pass `expandable` as a real boolean — a valueless attribute only coerces to `true` on Vue and Lit. |
| `expanded` | `any` | `{}` | ✓ |  | `ExpandedState` — `{ [rowId]: true }`, or the `true` literal after `expandAll` (declared `type: [Object, Boolean]`). Multi-expand (multiple rows open at once). Surfaces through `expand-change`; defaults to `{}` (nothing expanded). When grouping is active and `expanded` is still empty and untouched, group subtrees auto-expand. |
| `getRowId` | `Function` | `null` |  |  | Row identity `(originalRow, index, parentRow?) => string \| number` — the key `rowSelection`, `expanded` and the per-row caches use. Default null → table-core keys rows by position (`"0"`, `"1"`, … and `"0.1"` for sub-rows), so inserting or removing rows above a selected or expanded row moves that state onto whatever row now sits at its index. Supply it whenever rows can be added or removed while state is held (server push, live lists); the result is coerced to a string. |
| `getSubRows` | `Function` | `null` |  |  | Table-level child-row accessor `(originalRow, index) => TData[] \| undefined` that drives nested sub-rows. When supplied (with `expandable`), table-core flattens the hierarchy and the expand seam reveals depth-indented child rows. Null → the `#detail` scoped slot is the expand mode. |
| `groupable` | `Boolean` | `false` |  |  | Opt-in gate for the **headless `#groupBar`** host region. Default `false` is byte-identical-off. `getGroupedRowModel` is wired unconditionally (inert when `grouping` is empty), so grouping is driven by the `grouping` model; this flag only gates the consumer-facing group-bar surface (the component ships **no** built-in drag UI). |
| `grouping` | `Array` | `[]` | ✓ |  | `GroupingState` — an ordered `string[]` of column ids (multi-column → nested groups, e.g. `['region','category']`). An empty/unbound list is ungrouped (byte-identical-off). Group-header rows are collapsible (they ride the expand model). Surfaces through `group-change`; defaults to `[]`. All reads are null-guarded, so table-core still receives an array. |
| `rowSelection` | `Object` | `{}` | ✓ |  | `RowSelectionState` — `{ [rowId]: true }`. Checkbox-only toggle (the row body does not select). Driven by the `selectionMode` chrome. Two-way: fires `selection-change` regardless of binding. |
| `columnVisibility` | `Object` | `{}` | ✓ |  | `ColumnVisibilityState` — `{ [columnId]: boolean }`. Hidden columns drop automatically from header + body. Two-way: funnels a fresh object through `visibility-change`. |
| `columnSizing` | `Object` | `{}` | ✓ |  | `ColumnSizingState` — `{ [columnId]: number }`. Driven live by the pointer-drag resize handle (`columnResizeMode: 'onChange'`). Two-way: fires `resize-change`. |
| `columnOrder` | `Array` | `[]` | ✓ |  | `ColumnOrderState` — `string[]`. A fresh order array on reorder (never an in-place splice). Two-way: fires `reorder-change`. |
| `columnPinning` | `Object` | `{…}` | ✓ |  | `ColumnPinningState` — `{ start: string[], end: string[] }`. Start and end are logical edges: under `dir="rtl"` the start rail is on the right. Pinned columns get `position: sticky` + computed `inset-inline-start` / `inset-inline-end` offsets. Defaults to `{ start: [], end: [] }`. An older `{ left, right }` value is still accepted (read as `{ start, end }`) with a development-build deprecation warning, and stops working in 2.0; `pin-change` and the two-way value always use `{ start, end }`. Two-way: fires `pin-change`. |
| `stickyHeader` | `Boolean` | `false` |  |  | Pure-CSS sticky header: the `<thead>` sticks to the top of the scroll container. |
| `columnLines` | `Boolean` | `false` |  |  | Draw a line between columns, plus an outer line at the start of each row and above the header row. The colour follows `--rozie-data-table-border-color` unless `--rozie-data-table-column-border-color` is set. Each line takes 1px inside the cell, so outside column windowing a column renders 1px wider than without lines; pinned and windowed columns keep their declared width. |
| `interactionMode` | `String` | `"table"` |  |  | `'table'` (default, row-oriented, byte-behaviorally identical to a plain accessible table) \| `'grid'` — lights up the full WAI-ARIA **[grid interaction mode](/components/data-table-grid-mode)**: `role="grid"`, a roving single tab-stop, 2-D APG arrow-key cell navigation, range selection, and clipboard support. |
| `singleClickEdit` | `Boolean` | `false` |  |  | Grid mode only. When `true`, a plain click on an **editable** cell opens its editor immediately (single-click-to-edit) instead of just activating the cell. Default `false` keeps click-to-activate (double-click opens the editor). Shift+click (range selection) and clicks on non-editable cells are unaffected. |
| `undoable` | `Boolean` | `false` |  |  | Grid mode. When `true`, every committed data mutation (cell/row edit, paste, fill, cut, clear) becomes one undo step: Ctrl/Cmd+Z undoes, Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z redoes. Default `false` records no history and Ctrl+Z/Y are inert. |
| `undoLimit` | `Number` | `100` |  |  | The maximum number of undo steps retained (oldest evicted past this depth). Only consulted when `undoable` is `true`. |
| `holdView` | `Boolean` | `false` |  |  | When `true`, the table holds its current view through its own writes (edit, paste, fill, range fill, cut, clear, the boolean toggle, undo and redo): rows keep the membership and order they had before the write and new values render in place, so an edited row does not jump or vanish under an active sort or filter. The view is re-derived (and both mismatch counts reset to 0) when `sorting`, `columnFilters` or `globalFilter` change, when `refreshView()` is called, when the dataset is swapped externally, or when `holdView` is toggled. Paging, page size, column visibility/order/pinning/sizing and expanding rows move through the held rows; a table write or `refreshView()` never changes the page (a sort, filter or grouping change returns to the first page). Falls back to live behaviour (with one console warning) while grouping is active, in `manual` mode, or with tree data (`getSubRows`). Passing a fresh `data` array that did not come from the table (for example reloading from the server after a save) is an external swap: it re-derives the view and clears undo history. Track mismatches with `view-state-change` / `getViewState()`. |
| `virtual` | `any` | `false` |  |  | Opt-in windowing grammar: `false` (default, off — byte-identical to a non-virtual table) \| `true` or `'rows'` (vertical row windowing; `true` is byte-behavior-identical to every existing consumer, zero churn) \| `'columns'` (horizontal column windowing) \| `'both'` (both axes windowed). Row windowing renders only the visible slice of rows inside a bounded `rdt-scroll` container (with leading/trailing spacer rows preserving total scroll height), windowing over the full filtered + sorted (pre-pagination) model and suppressing the client pagination chrome. Column windowing renders only the visible slice of leaf columns inside the same `rdt-scroll` container. An unrecognised string behaves as `false`. Choose it when the table mounts: changing `virtual` afterwards is not supported (remount the table instead). |
| `estimateRowHeight` | `Number` | `40` |  |  | Estimated row height (px) — the first-paint seed for the windowing engine before any row has been measured. Only consulted when rows are windowed. When `autoMeasure` is `true`, later renders progressively refine the estimate from measured content; when `autoMeasure` is `false` this remains the explicit override for every render. |
| `autoMeasure` | `Boolean` | `false` |  |  | Opt-in content-driven row-size estimation. When `true`, the windowing engine feeds `estimateSize()` a running mean of measured row heights instead of the fixed `estimateRowHeight` seed, so `getTotalSize()` converges to the true content total on a large table with variable-height rows. Falls back to `estimateRowHeight` before any row has been measured. Default `false` keeps the estimate fixed at `estimateRowHeight` for every render (today's behavior). |

## Events

| Event | Description |
| --- | --- |
| `active-cell-change` | Fired (grid interaction mode only) whenever the active cell moves — by keyboard navigation, a click on a cell, Tab into the grid, or a `focusCell` call; also when it follows its record after a re-sort, filter change or table write, or parks on the column header because its record left the view. Never fires when the cell did not change (a clamped edge move, a click on the already-active cell). One-way notification; payload is `DataTableActiveCell` `{ rowIndex, colIndex, isHeader }` — `rowIndex` the absolute display-order index (before pagination), `null` on a header cell with `isHeader: true`. |
| `cell-edit-commit` | Fired when an editable cell commits a NEW, validated value — once per committed cell, from the single `commitEdit` call site (a rejected/invalid commit fires nothing). Pairs with the two-way `data` write (one fresh-array replace per commit). Payload is `{ rowId, columnId, oldValue, newValue }`. `cancel`/`Escape` and a validation failure emit nothing. |
| `expand-change` | Fired when the expanded-row set changes (an expander chevron toggle — click / Enter / Space — or a `toggleRowExpanded`/`expandAll`/`collapseAll` call). Fires exactly once per change (the echo-guarded write funnel dedups the React multi-render re-entry) and REGARDLESS of whether the two-way `expanded` model is bound. Payload is the fresh `ExpandedState` — a `{ [rowId]: true }` object, or the `true` literal after `expandAll` (passed through verbatim — never `Object.keys` it without a `=== true` guard). Named `expand-change` (not `expanded-change`): the model:true `expanded` prop owns the `onExpandedChange` callback on the React/Solid Props interface, so the event stems off a distinct name to avoid a duplicate-identifier collision (the house convention every slice follows). |
| `search-change` | Fired when the global search string changes (the toolbar search box, or a `globalFilter` write). Payload is the fresh search string itself. Named `search-change` (not `global-filter-change`): the `globalFilter` model owns that name on Lit and `onGlobalFilterChange` on React/Solid, so the notification event stems off a distinct name. |
| `column-search-change` | Fired when the per-column filters change. Payload is the fresh `ColumnFiltersState` array `[{ id, value }]` itself. Named `column-search-change` (not `column-filters-change`): the `columnFilters` model owns that name on Lit and `onColumnFiltersChange` on React/Solid, so the notification event stems off a distinct name, pairing with `search-change`. |
| `group-change` | Fired when the grouping state changes (a consumer-built `#groupBar` apply/clear, mutating the `grouping` model, or an `applyGrouping`/`clearGrouping` call). Fires exactly once per change (the echo-guarded write funnel dedups the React multi-render re-entry) and REGARDLESS of whether the two-way `grouping` model is bound. Payload is the fresh `GroupingState` — an ORDERED `string[]` of column ids (e.g. `["region","category"]` for nested groups), or `[]` when cleared. Named `group-change` (not `grouping-change`): the model:true `grouping` prop owns the `onGroupingChange` callback on the React/Solid Props interface, so the event stems off a distinct name to avoid a duplicate-identifier collision (the house convention every slice follows — sorting→sort-change, expanded→expand-change). |
| `history-change` | Fired when undo/redo AVAILABILITY changes (one unified grid-wide undo/redo stack, not scoped per-cell or per-row) — EDGE-triggered (only when `canUndo`/`canRedo` actually flip, not on every recorded edit) so a toolbar can enable/disable its buttons without polling. Only meaningful when `undoable` is `true`. Payload is `{ canUndo, canRedo }` booleans. No `history` model prop exists, so there is no model-prop==emit-name duplicate-identifier collision. |
| `page-change` | Fired when pagination changes (prev/next, a page-size change, or a `setPage`/`setPageSize` call). Payload is the fresh `{ pageIndex, pageSize }` object. |
| `pin-change` | Fired when a column is pinned/unpinned (the per-header pin buttons or a `pinColumn` call). Payload is the fresh `ColumnPinningState` `{ start: string[], end: string[] }` object. |
| `range-change` | Fired whenever the rectangular cell-range selection changes — extended by `Shift+Arrow` / `Shift+Click` from the single `extendRange`/`setRangeFocus` call sites (React multi-emit dedup). One-way notification (the range is NOT a `model:true` slice — the model:true count stays at 12, leaving the Angular multi-model-CVA condition untouched); it is a SEPARATE layer from the row-selection slice and the two never corrupt each other. Payload is `getSelectedRange()` → `{ anchor, focus }` where each corner is a `{ rowIndex, colIndex }` index pair over the visible model (integers only — no row data, no DOM node), or `{ anchor: null, focus: null }` when no range is set. |
| `reorder-change` | Fired when the column order changes. Column reorder is programmatic only — an `applyColumnOrder` call or a two-way `columnOrder` write; the component ships NO drag or menu affordance for it. Payload is the fresh `ColumnOrderState` `string[]`. |
| `resize-change` | Fired live during a column resize drag (`columnResizeMode: "onChange"`). Payload is the fresh `ColumnSizingState` `{ [columnId]: number }` object. |
| `row-activate` | Fired when the user opens a row (list-style "open this item" — oinbox's email thread). A plain click on a body data row, outside any control in the clicked cell (the selection checkbox, the expander, links, inputs, drop-in widgets and an open editor do NOT activate), in both interaction modes; not a shift/ctrl/meta click (selection gestures), the end of a drag-select, or a `singleClickEdit` click on an editable grid cell (that opens the editor). In grid mode also Enter on a non-editable cell that has no controls of its own (Enter on an editable cell still begins the edit; Enter on a cell with controls still enters them). Group-header and detail rows never activate. Payload is `{ row, index, trigger }` — `row` the original data object, `index` its position in the rendered model (page-relative; the full model when virtual), `trigger` `'click'` or `'keyboard'`. |
| `row-edit-commit` | Fired when a FULL-ROW edit commits — once per row save, from the single `commitRow` call site (React multi-emit dedup). A row enters full-row edit via `Shift+F2` or the `editRow` verb (every editable cell edits at once); one save validates every edited cell (a single failure blocks the whole row and emits nothing) then writes the two-way `data` model ONCE (a single fresh-array row-object replace with all changes applied) and fires this event ONCE. `Escape` reverts the whole row as a unit and emits nothing. Payload is `{ rowId, changes }` where `changes` is `[{ columnId, oldValue, newValue }]` for ONLY the columns whose value actually changed. |
| `selection-change` | Fired when the row selection changes (a row/select-all checkbox toggle or a `toggleAllRows`/`clearSelection` call). Payload is the fresh `RowSelectionState` `{ [rowId]: true }` object. |
| `sort-change` | Fired when the sort state changes (header click / shift-click multi-sort / a `sortColumn`/`clearSorting` call). Payload is the fresh `SortingState` array `[{ id, desc }]`. |
| `visibility-change` | Fired when a column is shown/hidden (the column-toggle menu or a `toggleColumnVisibility` call). Payload is the fresh `ColumnVisibilityState` `{ [columnId]: boolean }` object. |
| `view-state-change` | Fired when the held-view state changes (`holdView`) — EDGE-triggered (only when `held`, `filterMismatches` or `sortMismatches` changes). Payload `{ held, filterMismatches, sortMismatches }`: `held` is whether the view is held right now (`false` when `holdView` is off or the table fell back to live behaviour under grouping, `manual` or tree data — both counts are then 0); `filterMismatches` counts rows whose membership differs from the current filters in either direction; `sortMismatches` counts rows written since the last re-derive whose held position differs from the live sort. Call `refreshView()` to re-derive. |
| `visible-range-change` | Fired when the RENDERED row window changes under row windowing (`virtual`) — the window the table actually renders, overscan included — and once after mount. Payload `{ start, end }` over the full row space (`end` exclusive; with lazy rows that space is `rowCount` long). Deduped: a scroll that does not move the window emits nothing. Pair with `manual` + `rowCount` and sparse `data` to fetch the rows the viewport needs. |

## Imperative handle

Beyond props, the component exposes imperative methods (declared once in the Rozie source via `$expose`). Grab a handle with the native ref mechanism and call them directly:

| Method | Description |
| --- | --- |
| `sortColumn` | Toggle (or set) the sort for a column — `sortColumn(columnId, desc?)`. Drives table-core so `sort-change` fires with the fresh `SortingState`. |
| `clearSorting` | Clear all sorting — `clearSorting()`. Resets to the unsorted core row model and fires `sort-change`. |
| `toggleRowExpanded` | Toggle ONE row's expanded state — `toggleRowExpanded(rowId)` where `rowId` is the consumer's row `id` (the data field) OR the table-core row id (both resolve). Scans the core flat-row set so a collapsed parent is still resolvable. Drives table-core so `expand-change` fires with the fresh `ExpandedState`. Multi-expand: it does not collapse other open rows. |
| `expandAll` | Open every expandable row — `expandAll()`. Drives table-core (`toggleAllRowsExpanded(true)`) so `expand-change` fires; the payload may be the `true` expand-all literal. |
| `collapseAll` | Collapse every row — `collapseAll()`. Resets the expanded set to a blank state (`resetExpanded(true)` → `{}`) and fires `expand-change` with `{}`. |
| `getExpandedRows` | Return the original row data for the currently-expanded rows — `getExpandedRows()` → `unknown[]` (empty when nothing is expanded). The read-verb twin of the `expand-change` event. |
| `applyGrouping` | Set the full grouping — `applyGrouping(cols)` where `cols` is a fresh ORDERED `string[]` of column ids (multi-column → nested groups, e.g. `["region","category"]`). Drives table-core (`table.setGrouping`) so `group-change` fires with the fresh `GroupingState`. (Named `applyGrouping`, not `setGrouping`: a `set<ModelProp>` verb collides with React`s auto-generated `grouping` useState setter and an $expose verb is rename-protected — ROZ524; same `applyColumnOrder` precedent.) |
| `clearGrouping` | Clear all grouping — `clearGrouping()`. Resets to the ungrouped (flat) row model (`table.setGrouping([])`) and fires `group-change` with `[]`. |
| `getFacetedUniqueValues` | Return a column's CROSS-FILTERED distinct values — `getFacetedUniqueValues(columnId)` → `unknown[]` of distinct values (KEYS ONLY — occurrence counts are deliberately NOT exposed). Resolves the column via `table.getColumn(columnId)` and reads table-core's faceted unique-value map, returning `Array.from(map.keys())`. Cross-filtered: the values reflect rows passing all OTHER active column filters and update when an upstream filter changes. Empty array when the column/table is missing. Inert (the faceted models stay off-path) until this verb or the `#filter` slot reads a facet. |
| `getFacetedMinMaxValues` | Return a numeric column's CROSS-FILTERED `[min, max]` range — `getFacetedMinMaxValues(columnId)` → `[number, number] | null`. Resolves the column via `table.getColumn(columnId)` and reads table-core's faceted min/max. Cross-filtered (reflects rows passing all OTHER active column filters) and updates when an upstream filter changes. `null` when unavailable. The read twin handed to the `#filter` scoped slot so a consumer builds a numeric range slider purely from exposed values. |
| `getColumnDefs` | Return the resolved `ColumnDef[]` (the id-keyed LWW union of the `columns` config array and the `<Column>` children) — `getColumnDefs()`. |
| `toggleAllRows` | Select or clear all (filtered) rows — `toggleAllRows(value)`. Drives table-core so `selection-change` fires with the fresh `RowSelectionState`. |
| `clearSelection` | Clear the row selection — `clearSelection()`. Fires `selection-change` with `{}`. |
| `getSelectedRows` | Return the original row data for the currently-selected rows — `getSelectedRows()` → `unknown[]` (empty when nothing is selected). |
| `setPage` | Go to a 0-based page index — `setPage(index)`. Drives table-core so `page-change` fires with the fresh `{ pageIndex, pageSize }`. |
| `setPageSize` | Set the page size — `setPageSize(size)`. Fires `page-change` with the fresh pagination object. |
| `toggleColumnVisibility` | Show/hide a column — `toggleColumnVisibility(columnId)`. Drives table-core so `visibility-change` fires with the fresh `ColumnVisibilityState`. |
| `applyColumnOrder` | Set the full column order — `applyColumnOrder(order)` where `order` is a fresh `string[]`. Fires `reorder-change`. (Named `applyColumnOrder`, not `setColumnOrder`: a `set<ModelProp>` verb collides with React`s auto-generated `columnOrder` setter and an $expose verb is rename-protected — ROZ524.) |
| `resetColumnSizing` | Reset all column widths to their defaults — `resetColumnSizing()`. Fires `resize-change`. |
| `pinColumn` | Pin a column to a side or unpin it — `pinColumn(columnId, side)` where `side` is `'start'` | `'end'` | `false` (logical edges: under `dir="rtl"` the start rail is on the right). The older `'left'` / `'right'` are still accepted (as `'start'` / `'end'`) with a development-build deprecation warning, and stop working in 2.0. Fires `pin-change` with the fresh `ColumnPinningState` (`{ start, end }`). |
| `focusCell` | Move + focus the active cell (grid interaction mode) — `focusCell(rowIndex, colIndex)`. `rowIndex` is the ABSOLUTE display-order position in `getPrePaginatedRowModel().rows` (filter+sort+expand applied, BEFORE pagination/windowing), in BOTH paginated and virtual modes: a paginated `focusCell(abs)` switches to `Math.floor(abs/pageSize)` then focuses; a virtual `focusCell(abs)` scrolls-then-focuses. Args coerced to integers + clamped to bounds. Fires `active-cell-change` with the absolute `rowIndex`. (Named `focusCell`, not `focus`: a bare `focus` verb shadows the inherited `HTMLElement.focus` on Lit — ROZ137.) |
| `getActiveCell` | Return the current active-cell position — `getActiveCell()` → `{ rowIndex, colIndex, isHeader }`. For a body cell `rowIndex` is the ABSOLUTE display-order index (matching `focusCell` / `active-cell-change`) and `isHeader` is `false`; for a header-active cell `rowIndex` is `null` and `isHeader` is `true` (integers only — no row data, no DOM node). |
| `clearActiveCell` | Reset the roving active-cell position to the entry cell and exit interaction mode — `clearActiveCell()`. The next Tab-in re-enters at the entry cell. (Named `clearActiveCell`, not `clear`: distinct from the listbox `clear` selection verb.) |
| `scrollToRow` | Scroll a row into view on a `virtual` table — `scrollToRow(index, options?)` where `options` mirrors TanStack virtual-core's own `ScrollToOptions` (`{ align?: 'start'|'center'|'end'|'auto', behavior?: 'auto'|'smooth'|'instant' }`) and is forwarded UNCHANGED to `virtualizer.scrollToIndex`. INDEPENDENT of grid-mode focus: never moves the roving active cell and never fires `active-cell-change`, callable in either `interactionMode`. `index` is coerced to an integer (never range-clamped here — virtual-core's own `scrollToIndex` already clamps to `[0, options.count-1]`). A no-op when rows are not windowed (`virtual` off, or `'columns'`-only). |
| `getScrollElement` | Return the scroll-container DOM node the row and column virtualizer(s) observe — `getScrollElement()` → `HTMLElement | null`. The supported replacement for reaching into the internal `.rdt-scroll` class selector. Returns `null` when nothing is windowed. |
| `getRowIndexRelativeToPage` | Convert an ABSOLUTE display-order row index (the `focusCell` / `getActiveCell` / `active-cell-change` space) to the PAGE-RELATIVE index — `getRowIndexRelativeToPage(absRow?)` → `number`. With no argument it converts the current active cell (`abs - pageIndex*pageSize`). In virtual mode (no pagination) it returns the absolute index unchanged. Mirrors MUI `getRowIndexRelativeToVisibleRows`. (Named `getRowIndexRelativeToPage`: collision-clean against the verb/event/prop and Lit ROZ137 reserved sets.) |
| `editCell` | Programmatically open the editor on a cell — `editCell(rowIndex, colIndex)`, addressed by index over the visible model (args coerced to integers + clamped). No-op on a non-editable cell. (Named `editCell`, not `edit`: collision-clean against the verb/event/prop and Lit ROZ137 reserved sets.) |
| `commitEditing` | Programmatically commit the open editor — `commitEditing()`. Runs the column validator; on success writes the two-way `data` model and fires one `cell-edit-commit`; on a validation failure keeps the editor open. No-op when no cell is editing. (Named `commitEditing`, not `commit`.) |
| `cancelEditing` | Programmatically cancel the open editor — `cancelEditing()`. Closes an open cell editor or full-row editor without committing, the same path as `Escape`: the draft is discarded, the two-way `data` model is not written, no `cell-edit-commit` / `row-edit-commit` fires, and focus returns to the cell. Also drops an `editCell` / `editRow` request still waiting for its page switch, so the editor does not open afterwards. No-op when nothing is open. (Named `cancelEditing`, the twin of `commitEditing`.) |
| `editRow` | Programmatically enter FULL-ROW edit on a body row — `editRow(rowIndex)`, addressed by index over the visible model (args coerced to integers + clamped). The API twin of the `Shift+F2` shortcut: every editable cell in the row enters edit at once. A later save commits the whole row in one two-way `data` model write + one `row-edit-commit`; `Escape` reverts the row as a unit. No-op on a row with no editable columns. (Named `editRow`, not `edit`/`editColumn`: collision-clean against the verb/event/prop and Lit ROZ137 reserved sets.) |
| `getSelectedRange` | Return the current rectangular cell-range selection — `getSelectedRange()` → `{ anchor, focus }` where each corner is a `{ rowIndex, colIndex }` index pair over the visible model (integers only — no row data, no DOM node), or `{ anchor: null, focus: null }` when no range is set. The range is extended by `Shift+Arrow` / `Shift+Click` and is ONE-WAY (this read verb + the `range-change` event), NOT a `model:true` slice. (Named `getSelectedRange`, not `getRange`/`getSelection`: collision-clean against `getSelectedRows`, the verb/event/prop, and the Lit ROZ137 reserved sets.) |
| `cut` | Cut the current cell-range selection — `cut()`. Copies the range to the clipboard as TSV (the same escaped serialization `Ctrl+C` produces) THEN clears the source cells through the two-way `data` model write-funnel in a single `writeData` (each cell coerced to its column empty — `null` on a numeric column, the empty string on text — under the editable + validator skip rule, firing one `cell-edit-commit` per cleared cell). The API twin of the `Ctrl/Cmd+X` shortcut. A no-op while a header cell is active (the reusable clipboard guard). (Named `cut`, the spreadsheet-standard verb: collision-clean against the verb/event/prop, the React auto-setter set, and the Lit ROZ137 reserved DOM members — `cut` is not on `HTMLElement`.) |
| `undo` | Undo the most recent data mutation (grid-wide undo/redo) — `undo()`. Only meaningful when `undoable` is `true`. Pops the most recent pre-mutation snapshot, pushes the current data onto the redo stack, and replays the snapshot through the SAME `writeData` funnel every edit/paste/fill/cut/clear commits through — so the two-way `data` model writeback keeps working with zero new code. Fires `history-change` once per call. A no-op when nothing is undoable (`canUndo()` is `false`). The API twin of the `Ctrl/Cmd+Z` shortcut. |
| `redo` | Redo the most recently undone data mutation — `redo()`. Symmetric to `undo()`: pops the redo stack, pushes the current data back onto the undo stack, replays through the same `writeData` seam, fires `history-change` once. A no-op when nothing is redoable (`canRedo()` is `false`). The API twin of the `Ctrl/Cmd+Y` / `Ctrl/Cmd+Shift+Z` shortcuts. |
| `canUndo` | Return whether an undo step is available — `canUndo()` → `boolean`. Reflects the undo stack depth; use alongside the `history-change` event to drive a toolbar button`s disabled state without polling. |
| `canRedo` | Return whether a redo step is available — `canRedo()` → `boolean`. Reflects the redo stack depth; cleared by any new edit after an undo (standard undo semantics). |
| `clearHistory` | Discard all undo/redo history — `clearHistory()`. Empties both stacks (`canUndo()`/`canRedo()` become `false`). Also called internally on an external data-reference swap (a dataset the component itself did not write), since undoing across a dataset boundary is incoherent. |
| `refreshView` | Re-derive the view from the current filters and sort — `refreshView()`. Releases a held view (`holdView`) and resets both mismatch counts to 0, so rows the held view kept on screen leave and re-sort. Works with `holdView` off too: it forces custom `filterFn`/`sortingFn` rules (for example a closure over outside state, or a rule whose logic changed) to re-run, since table-core does not re-filter or re-sort when only a column rule changes. |
| `getViewState` | Return the held-view state — `getViewState()` → `{ held, filterMismatches, sortMismatches }` (the `view-state-change` payload). `held` is `false` when `holdView` is off or the table fell back to live behaviour (grouping, `manual`, tree data); a non-zero count means `refreshView()` would change what is on screen. |

```ts
@Component({ /* ... */ })
export class DemoComponent {
  @ViewChild(DataTable) tbl!: DataTable;   // or the viewChild() signal
  selectAll() { this.tbl.toggleAllRows(true); }
  read() { return this.tbl.getSelectedRows(); }
  editFirstRow() { this.tbl.editRow(0); }            // full-row edit on row 0
  readRange() { return this.tbl.getSelectedRange(); } // the active cell-range rectangle
  expandEverything() { this.tbl.expandAll(); }       // collapseAll / toggleRowExpanded / getExpandedRows
  groupByRegion() { this.tbl.applyGrouping(['region']); } // clearGrouping to reset
  facetKeys() { return this.tbl.getFacetedUniqueValues('category'); } // getFacetedMinMaxValues too
}
```

## Slots

All rendering slots live on the parent `<DataTable>` (a `<Column>` carries metadata only). The `cell` / `colHeader` slots are single renderers dispatched by `columnId` — switch on it to vary the render per column; a column the slot does not render shows the plain accessor value. (On React/Solid these are render-prop props — `renderCell` / `renderColHeader` / `cellSlot` / `colHeaderSlot`; on Lit they are the `.cell` / `.colHeader` properties — the documented cross-framework divergence.)

The `detail` (expandable rows), `groupBar` (grouping), `filter` (faceted filtering) and `placeholder` (lazy-loading skeleton) scoped slots follow the SAME render-prop convention: on React they are `renderDetail` / `renderGroupBar` / `renderFilter` / `renderPlaceholder`; on Solid they are `detailSlot` / `groupBarSlot` / `filterSlot` / `placeholderSlot`; on Lit they are the `.detail` / `.groupBar` / `.filter` / `.placeholder` properties — the documented React render-prop edge (per the cross-framework compatibility bar). On Vue / Svelte / Angular they are ordinary named scoped slots (`#detail` / `#groupBar` / `#filter` / `#placeholder`). The `groupBar` and `filter` slots are HEADLESS — the component ships NO built-in group-bar / facet control, so the consumer builds the UI purely from the exposed slot props. `placeholder` DOES ship a default (a skeleton bar) — fill it only to replace that default with your own loading affordance; it renders for a `virtual` + `manual` + `rowCount` row not yet present in `data`.

`cell`, `colHeader`, `filter` and `editor` each also have a **per-column slot family** — a statically-named fill per `columnId` (`cell-price`, `colHeader-price`, `filter-category`, `editor-score`, …) that takes precedence OVER the matching generic slot above it: `<seam>-<id>` → the generic `<seam>` slot → the built-in render. `editor-<id>` (and `editor`) only render on a column declared `editor="custom"`; `filter-<id>` (and `filter`) only render on a column declared `filterable`; `cell-<id>` / `colHeader-<id>` have no gate. The auto-injected row-select / row-expander chrome columns never reach any family — they are excluded structurally. On Angular the family is the additive **`templates`** input — `[templates]="{ 'cell-price': cellPriceTpl }"` — a **type-erased** `Record<string, TemplateRef<unknown>>` (the one documented Angular divergence: no per-key scoped-param typing).

A misspelled family key does not fail to compile — the emitted type carries a trailing catch-all index signature alongside the templated key, so it typechecks but is simply never invoked. See the "Per-column slot families" example in Usage above for the full per-target syntax.

| Slot | Params |
| --- | --- |
| (default) |  |
| toolbar | globalFilter, setGlobalFilter, columns, toggleColumn |
| groupBar | grouping, groupableColumns, applyGrouping, clearGrouping, labels |
| loadingIndicator |  |
| selectAll | checked, indeterminate, toggle |
| colHeader-<id> | columnId, column, label |
| filter-<id> | columnId, value, uniqueValues, minMax, columnLabel, setFilter, labels |
| placeholder | index, columnId |
| selectCell | row, checked, toggle |
| cell-<id> | columnId, column, row, value |
| editor-<id> | columnId, column, row, value, commit, cancel, columnLabel, autofocus, typedText, rangeSize, labels |
| detail | row |
| empty |  |
| pager | pageIndex, pageCount, pageSize, pageSizeOptions, canPrev, canNext, prev, next, setPage, setPageSize |
| colHeader | columnId, column, label |
| filter | columnId, value, uniqueValues, minMax, columnLabel, setFilter, labels |
| cell | columnId, column, row, value |
| editor | columnId, column, row, value, commit, cancel, columnLabel, autofocus, typedText, rangeSize, labels |
