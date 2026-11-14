---
"@rozie-ui/data-table-vue": minor
"@rozie-ui/data-table-lit": minor
---

The Vue leaf ships a `web-types.json` and the Lit leaf a `custom-elements.json`, so JetBrains IDEs and `lit-plugin` complete the props, events and slots of `DataTable`, `Column` and every editor, filter, group-bar and detail-panel drop-in. Prop types come from the component's own TypeScript types (`SortingState`, `ColumnFiltersState`, `DataTableColumnConfig[]`, …), each two-way prop lists its `update:<prop>` (Vue) or `<prop>-change` (Lit) event, and the Lit manifest lists the `DataTable` handle methods.
