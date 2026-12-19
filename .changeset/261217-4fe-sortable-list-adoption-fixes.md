---
"@rozie-ui/sortable-list-react": patch
"@rozie-ui/sortable-list-vue": patch
"@rozie-ui/sortable-list-svelte": patch
"@rozie-ui/sortable-list-angular": patch
"@rozie-ui/sortable-list-solid": patch
"@rozie-ui/sortable-list-lit": patch
---

Six fixes to `SortableList` found while adopting it, on all six targets.

- Dragging a row upward with the pointer works when the rows use their index as the key. The list put the dragged row back before the wrong neighbour after SortableJS moved it, so the rendered order did not match your data.
- The visually hidden live region that announces lifts and drops no longer depends on an inline `style` attribute, so a page with a strict Content Security Policy (`style-src` without `'unsafe-inline'`) no longer refuses it and shows it on screen. Its rules are applied through the CSSOM.
- A keyboard lift now ends as a drop when focus leaves the lifted handle (the row, in row mode) for anything other than the list's own refocus after a move. The drop is announced and does not move focus, so the list is not left holding a lift nobody can finish.
- In handle mode, a click with `detail` 0 (a screen reader or `element.click()` activating the handle) acts as Space.
- `labelFor` receives a third argument, `currentIndex`, the row's position before the change being announced, and its type is exported as `SortableLabelFor`. The second argument, `index`, is the destination position, which your data does not reflect yet when you apply moves from the `reorder` event, so read the label from the item rather than from your array at `index`; the docs now say so. Additive; existing `labelFor` functions keep working.

`@rozie-ui/sortable-list-vue` also gets the Vue packaging change described under the Vue leaves: a dual entry (bundlers get an entry that imports `dist/style.css`, so the CSS is extracted; plain Node and Vite's externalized SSR get an entry that adopts the same CSS as a constructable stylesheet), and declarations that resolve under strict TypeScript module resolution. `@rozie-ui/sortable-list-react` gets the matching dual entry, described in the React packages' changeset.
