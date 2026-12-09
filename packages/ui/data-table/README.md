# `@rozie-ui/data-table`

A headless, fully-accessible (WAI-ARIA) **data table** for React, Vue, Svelte, Solid, Lit, and Angular — sorting, filtering, pagination, row selection, column visibility / resize / pinning (plus a programmatic `columnOrder` slice), sticky header, expandable + nested rows, grouping + aggregation, faceted filtering, row virtualization, inline editing, a spreadsheet-grade grid mode, and grid-wide undo/redo. The table's primary surfaces are themed through 20 `--rozie-data-table-*` custom properties, so it re-skins to any design system.

The state engine is [`@tanstack/table-core`](https://tanstack.com/table) — the same framework-agnostic core behind TanStack Table — wired to each framework's native reactivity with **no per-framework adapter**. Windowing rides [`@tanstack/virtual-core`](https://tanstack.com/virtual).

> **This is the source-of-truth package (`private: true`) — you don't install it.** One [Rozie](https://github.com/One-Learning-Community/rozie.js) source (`src/DataTable.rozie`) compiles to six idiomatic, pre-built per-framework leaves. Install the leaf for your framework, not this package.

## Install the leaf for your framework

| Framework | Package | Peer dependencies |
| --- | --- | --- |
| React | [`@rozie-ui/data-table-react`](./packages/react) | `react` · `react-dom` · `@tanstack/table-core` · `@tanstack/virtual-core` · `@rozie-ui/popover-react` |
| Vue | [`@rozie-ui/data-table-vue`](./packages/vue) | `vue` · `@tanstack/table-core` · `@tanstack/virtual-core` · `@rozie-ui/popover-vue` |
| Svelte | [`@rozie-ui/data-table-svelte`](./packages/svelte) | `svelte` · `@tanstack/table-core` · `@tanstack/virtual-core` · `@rozie-ui/popover-svelte` |
| Solid | [`@rozie-ui/data-table-solid`](./packages/solid) | `solid-js` · `@tanstack/table-core` · `@tanstack/virtual-core` · `@rozie-ui/popover-solid` |
| Lit | [`@rozie-ui/data-table-lit`](./packages/lit) | `lit` · `@lit/context` · `@lit-labs/preact-signals` · `@preact/signals-core` · `@tanstack/table-core` · `@tanstack/virtual-core` · `@rozie-ui/popover-lit` |
| Angular | [`@rozie-ui/data-table-angular`](./packages/angular) | `@angular/core` · `@angular/common` · `@angular/forms` · `@tanstack/table-core` · `@tanstack/virtual-core` · `@rozie-ui/popover-angular` |

```bash
npm i @rozie-ui/data-table-react   # + its peers
```

Each leaf ships its own README with framework-idiomatic usage snippets for every feature below — start there. The full cross-framework reference lives in the [documentation site](https://github.com/One-Learning-Community/rozie.js) (`docs/components/data-table-*`).

```tsx
// React — columns as a config array OR <Column> children (id-keyed last-write-wins union)
import { useState } from 'react';
import { DataTable, Column } from '@rozie-ui/data-table-react';

const [sorting, setSorting] = useState<{ id: string; desc: boolean }[]>([]);

<DataTable data={rows} sorting={sorting} onSortingChange={setSorting} selectionMode="multiple" stickyHeader>
  <Column field="name"   header="Name"   sortable filterable />
  <Column field="email"  header="Email" />
  <Column field="status" header="Status" sortable />
</DataTable>
```

## Features

- **Data grid basics** — sorting (single + shift-click multi), global + per-column filtering, client pagination, and a `manual` mode for server-side sort/filter/paginate (with `rowCount` / `pageCount`).
- **Columns** — declare via a `:columns` config array, `<Column>` children, or both. Per-column visibility, resize, and left/right pinning (sticky offsets computed for you), plus a programmatic `columnOrder` slice (no drag affordance ships).
- **Selection** — `single` / `multiple` row selection with an auto-injected checkbox column and select-all header.
- **Expandable + nested rows** — a `#detail` panel under any open row, or depth-indented sub-rows via `getSubRows`. Multi-expand.
- **Grouping + aggregation** — an ordered, multi-column `grouping` model (nested groups) with per-column `aggregationFn` (built-in name or custom fn) and a **headless** `#groupBar`.
- **Faceted filtering** — cross-filtered distinct values + numeric min/max exposed to a **headless** `#filter` slot (build any checkbox list / range slider).
- **Virtualization** — opt-in row and column windowing over the full filtered + sorted model, driven by `@tanstack/virtual-core`.
- **Editing** — inline cell editing with validation, full-row editing, and five built-in editor types (`text` / `number` / `select` / `checkbox` / `date`) plus `editor="custom"` for a headless `#editor` slot.
- **Grid interaction mode** (`interactionMode="grid"`) — a WAI-ARIA `role="grid"` with a roving single tab-stop, 2-D APG arrow-key cell navigation, rectangular range selection, TSV clipboard copy / paste / cut, drag-fill, Delete/Backspace clear, and `Ctrl+A` / `Ctrl+Arrow`.
- **Undo / redo** — opt-in grid-wide history (`undoable`): every committed mutation (edit, paste, fill, cut, clear) is one `Ctrl/Cmd+Z` step, with `history-change` events to drive a toolbar.
- **Headless by default, batteries optional** — the component ships no built-in group-bar / facet / editor UI; opt-in **drop-in** components (`GroupBar`, `DetailPanel`, five `Editor*`, three `Filter*`) are additive named exports you use as-is or fork as a template.
- **Accessible + themeable** — WAI-ARIA throughout; the table's primary surfaces are themed through 20 `--rozie-data-table-*` custom properties, each with a built-in fallback, plus ready-made `base.css` + `shadcn` / `material` / `bootstrap` bridges (on Lit, set them at or above the `<rozie-data-table>` element — `:root`, a wrapper, or the element itself — never on the `.rozie-data-table` classes, which render inside its shadow root). Some internal details (the grid active-cell ring, range highlight, fill handle, the per-header column ⋯ menu, and most of the pagination bar beyond its control border/radius/disabled-opacity) are not yet part of the public token surface; see [Theming](../../../docs/components/data-table-theming.md).

## The surface at a glance

<!-- surface:start -->
- **38 props**, including 12 independent **two-way `r-model` slices** (`data` + 11 table-state slices) — each an optional two-way binding with an uncontrolled fallback.
- **19 events**, plus each two-way slice's own model-update event. Every table-state slice also fires a change event *regardless* of whether it's bound, so you can observe transitions without two-way binding.
- **A 39-method imperative handle** (`$expose`) — `sortColumn`, `toggleAllRows`, `expandAll`, `applyGrouping`, `focusCell`, `editRow`, `undo`/`redo`, and more — grabbed via each framework's native ref mechanism.
- **11 scoped slots** — `toolbar`, `groupBar`, `selectAll`, `placeholder`, `selectCell`, `detail`, `pager`, `colHeader`, `filter`, `cell`, `editor` — and 4 per-column slot families (`colHeader-<id>`, `filter-<id>`, `cell-<id>`, `editor-<id>`).
<!-- surface:end -->

> **One documented cross-framework divergence:** on React/Solid the scoped slots are render-prop props (`renderCell` / `renderEditor` / …); on Lit they are `.cell` / `.editor` properties; on Vue / Svelte / Angular they are ordinary named scoped slots. See any leaf README's *Slots* section.

Full reference: [Props / events / handle / slots](../../../docs/components/data-table-api.md) · [`<Column>` attributes](../../../docs/components/data-table-columns.md) · [Grid mode](../../../docs/components/data-table-grid-mode.md) · [Theming](../../../docs/components/data-table-theming.md).

## For contributors

This package is **authored once and compiled to six leaves** — you edit `src/`, never `packages/<target>/src/` (those are generated; the leaf READMEs carry a *"do not edit"* banner for exactly this reason).

```
src/
  DataTable.rozie        # the component — props, template, styles
  Column.rozie           # the <Column> metadata child
  Editor*.rozie          # drop-in cell editors (text/number/select/checkbox/date)
  Filter*.rozie          # drop-in facet filters (text/number-range/select)
  GroupBar.rozie         # drop-in group bar     DetailPanel.rozie  # drop-in detail panel
  *.rzts                 # script-partials inlined into <script> at compile
                         # (virtualization, edit lifecycle, grid nav, clipboard,
                         #  undo history, state assembly, …)
```

`.rzts` partials are compile-time script fragments that **dissolve** into each leaf's `<script>` (they are not standalone TS). Two source-only workspace packages compose in the same way — zero runtime dependency:

- [`@rozie-ui/headless-core`](../headless-core) — the shared `windowing.rzts` virtualization math.
- [`@rozie-ui/popover`](../popover) — vendored at codegen time (Option-B authoring-time vendoring) for the per-column header `⋯` menu; each leaf takes the matching `@rozie-ui/popover-<target>` as a direct peer dependency, and `@floating-ui/dom` is in turn *popover's* own peer — so a consumer installs both, but only the popover package is data-table's direct peer.

```bash
pnpm --filter @rozie-ui/data-table build   # codegen.mjs: parse-once → emit-6 → vendor themes → render 6 READMEs
pnpm --filter @rozie-ui/data-table test    # source unit tests (behavioral coverage lives in the VR matrix)
```

The real behavioral gate is the cross-framework **visual-regression matrix** in `tests/visual-regression/specs/data-table*.spec.ts` (28 spec files, run against all six targets in the pinned CI container).

## License

MIT
