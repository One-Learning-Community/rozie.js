# DataTable — overview & install

`DataTable` is Rozie's headless, fully-accessible data table / data grid: the same component, with the same props, twelve two-way state slices, events, imperative handle, and slots, in React, Vue, Svelte, Angular, Solid, and Lit.

## What you get

- **Sorting** — single & multi-column (shift-click)
- **Filtering** — global + per-column, plus headless **faceted filters**
- **Pagination** — client-side, or server-side via `manual` mode
- **Row selection** — single or multiple, with select-all
- **Column management** — visibility, resize, reorder, pinning
- **Sticky header**
- **Row and column virtualization** — windowed rendering on either or both axes (`virtual="rows"` / `"columns"` / `"both"`), with content-driven `autoMeasure` row heights, tested to 100,000 rows.
- **Expandable rows & master-detail**
- **Grouping & aggregation** — multi-column, collapsible group rows
- **Inline editing** — single cell or full row, with validation
- **WAI-ARIA grid mode** — 2-D keyboard nav + cell range selection
- **Clipboard & undo/redo** — copy/cut/paste over cell ranges, plus an opt-in grid-wide edit history (the `undoable` prop; `undo`/`redo` verbs + `Ctrl+Z`)
- **Themeable** — CSS-variable tokens; shadcn/ui, Material 3, Bootstrap 5 bridges

Under the hood the "engine" is **`@tanstack/table-core`** — the *same* framework-agnostic state machine that powers TanStack Table — wired to each framework's reactivity **with no per-framework adapter**. `table-core` owns no DOM (it is a pure `createTable → setOptions → getRowModel` pull-based state machine), so `DataTable` is the controlled-state half of an engine wrapper with none of the DOM-mutation half: Rozie owns the author-side API (the twelve two-way `r-model` slices, the `<Column>` declarative children, the per-column `#cell` / `#colHeader` reactive templates, and the accessible chrome), table-core owns the row model, and the consumer just binds state.

And because **the table's primary surfaces are themed through 20 `--rozie-data-table-*` CSS custom properties**, each with a built-in fallback, it re-skins to any design system — with ready-made bridges for shadcn/ui, Material 3, and Bootstrap 5 (on Lit, set them at or above the `<rozie-data-table>` element — `:root`, a wrapper, or the element itself — never on the `.rozie-data-table` classes, which render inside its shadow root). Some internal details (the grid active-cell ring, range highlight, fill handle, the per-header column ⋯ menu, and most of the pagination bar beyond its control border/radius/disabled-opacity) are not yet part of the public token surface; see [Theming](/components/data-table-theming).

## The `@rozie-ui/data-table` packages

`DataTable` (plus its declarative `Column` child) ships as six pre-compiled, per-framework packages; install only the one for your framework. There is no build step and no Rozie toolchain to add:

| Package | Install | README |
| --- | --- | --- |
| `@rozie-ui/data-table-react` | `npm i @rozie-ui/data-table-react` | [react/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/data-table/packages/react/README.md) |
| `@rozie-ui/data-table-vue` | `npm i @rozie-ui/data-table-vue` | [vue/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/data-table/packages/vue/README.md) |
| `@rozie-ui/data-table-svelte` | `npm i @rozie-ui/data-table-svelte` | [svelte/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/data-table/packages/svelte/README.md) |
| `@rozie-ui/data-table-angular` | `npm i @rozie-ui/data-table-angular` | [angular/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/data-table/packages/angular/README.md) |
| `@rozie-ui/data-table-solid` | `npm i @rozie-ui/data-table-solid` | [solid/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/data-table/packages/solid/README.md) |
| `@rozie-ui/data-table-lit` | `npm i @rozie-ui/data-table-lit` | [lit/README](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/data-table/packages/lit/README.md) |

Each package carries **three required peers** besides its framework peer (`react + react-dom`, `vue`, `svelte`, `@angular/core + @angular/common + @angular/forms`, `solid-js`, or `lit + @lit/context + @lit-labs/preact-signals + @preact/signals-core`): `@tanstack/table-core` (the row-model engine), `@tanstack/virtual-core` (row windowing), and `@rozie-ui/popover-<target>` (the popover primitive behind the per-column header menus). All three are peers so you control the versions; none is a bundled copy. Install them alongside the framework package:

```bash
npm i @rozie-ui/data-table-react @tanstack/table-core@^9.3 @tanstack/virtual-core @rozie-ui/popover-react
```

data-table 0.10 requires `@tanstack/table-core` 9. If you are on table-core 8, stay on `@rozie-ui/data-table@0.9`. See [Migrating to 0.10](/components/data-table-migrating-to-1.0#table-core-9-is-required) for the module-format notes.

Each leaf imports **only** `@tanstack/table-core`, never a `@tanstack/<framework>-table` adapter; the single-core, no-adapter design is the whole point of the family.

## Explore the docs

This page is the front door. Each concept below has its own page — start at **Quick start**, then dive into whichever capability you need:

- [**Quick start**](/components/data-table-quick-start) — pass `data`, declare columns, and bind the state slices you want to control (everything works uncontrolled out of the box).
- [**Columns**](/components/data-table-columns) — the declarative `<Column>` API, the `:columns` config-array escape hatch, and the parent `#cell` / `#colHeader` rendering slots dispatched by `columnId`.
- [**Sort, filter & paginate**](/components/data-table-sort-filter-paginate) — click + shift-click multi-sort, global and per-column filtering, the pagination chrome, and the `manual` server-side hook.
- [**Faceted filtering**](/components/data-table-faceted-filtering) — the headless `#filter` slot's cross-filtered distinct values / numeric ranges and the `FilterText` / `FilterNumberRange` / `FilterSelect` drop-ins.
- [**Row selection**](/components/data-table-selection) — none / single / multiple selection, the auto-injected checkbox column, and select-all scoping to the filtered rows.
- [**Expandable rows & master-detail**](/components/data-table-expandable) — the `#detail` panel, nested sub-rows via `getSubRows`, multi-expand, and the imperative expand verbs.
- [**Grouping & aggregation**](/components/data-table-grouping) — multi-column grouping, the `aggregationFn` per column, collapsible group headers, and the headless `#groupBar`.
- [**Virtualization**](/components/data-table-virtualization) — opt-in row and column windowing (tested to 100,000 rows) with `virtual` / `estimateRowHeight` / `autoMeasure` and the `--rozie-data-table-max-height` token.
- [**Editing**](/components/data-table-editing) — editable cells and full-row edit, five built-in editor types (`text` / `number` / `select` / `checkbox` / `date`) plus `editor="custom"`, validation, and the `#editor` slot + drop-in editor components.
- [**Grid mode & keyboard**](/components/data-table-grid-mode) — the opt-in WAI-ARIA grid pattern (`role="grid"`, roving tab-stop, 2-D arrow-key navigation, cell range selection) and the accessibility contract.
- [**API reference**](/components/data-table-api) — the dense Props / Models / Events / Imperative handle / Slots tables.
- [**Migrating to 0.10**](/components/data-table-migrating-to-1.0) — every breaking change in the 0.10 surface freeze, with before/after code.
- [**Theming**](/components/data-table-theming) — the `--rozie-data-table-*` CSS custom properties and the shadcn / Material 3 / Bootstrap 5 design-system bridges.
- [**Comparison**](/components/data-table-comparison) — how `@rozie-ui/data-table` stacks up against TanStack Table, AG Grid, PrimeVue, Material, and the per-framework grids.
- [**Per-framework usage code**](/components/data-table-usage) — the idiomatic consumption snippet for each of the six targets.
- [**Live demo**](/components/data-table-demo) — the real Vue package running in the page, plus the one `.rozie` source and all six generated outputs.

Under the hood the engine is `@tanstack/table-core` (a peer dependency you control). The table's primary surfaces are themed through 20 `--rozie-data-table-*` CSS custom properties, each with a built-in fallback, so the table renders zero-config without any theme import, and a theme swap re-skins it without touching structure (on Lit, set them at or above the `<rozie-data-table>` element — `:root`, a wrapper, or the element itself — never on the `.rozie-data-table` classes, which render inside its shadow root). Some internal details (the grid active-cell ring, range highlight, fill handle, the per-header column ⋯ menu, and most of the pagination bar beyond its control border/radius/disabled-opacity) are not yet part of the public token surface. See [Theming](/components/data-table-theming) for the token vocabulary and the design-system bridges.

## See also

- [Data table comparison](/components/data-table-comparison) — how `@rozie-ui/data-table` stacks up against TanStack Table, AG Grid, PrimeVue, Material, and the per-framework grids.
- [DataTable — live demo](/components/data-table-demo) — the real Vue package running in the page, plus the one `.rozie` source and the six generated outputs.
- [`DataTable.rozie` source on GitHub](https://github.com/One-Learning-Community/rozie.js/blob/main/packages/ui/data-table/src/DataTable.rozie)
