---
"@rozie/core": patch
"@rozie-ui/chartjs-solid": minor
"@rozie-ui/codemirror-solid": minor
"@rozie-ui/fullcalendar-solid": minor
"@rozie-ui/rete-solid": minor
"@rozie-ui/tiptap-solid": minor
---

On Solid, portal slot content now reads the context provided above the component, whenever the engine mounts it. Every slot the chart, editor, calendar and node-flow components hand to an engine to fill (the Chart.js `tooltip`, the CodeMirror `panel`, `topPanel`, `tooltip`, `gutter` and `decoration` slots, the ten FullCalendar content slots, the rete `node`, `body` and `toolbar` slots and the TipTap `nodeView`, `toolbar`, `bubbleMenu`, `floatingMenu` and `linkEditor` slots) was rendered with a bare `render()`, which takes its context from whichever owner is current at the call. Mounted from the component's own `onMount` that happened to be the component's owner, but an engine event, a timer or a promise continuation (a MapLibre-style popup on update, a FullCalendar re-render on navigate, a Chart.js tooltip) runs with no owner, so a `useContext` inside the slot content returned its default.

The component now captures its owner once at setup and runs every slot `render()` under it (`runWithOwner`), so the slot content inherits every context above the component whenever the engine calls it. The root is still disposed by the slot's own dispose and by the component's cleanup.

What changes for you:

- Context reaches slot content from anywhere: any Solid context above the component, and the contexts the component itself provides, also when the slot is filled from an engine event, a timer or after an `await`.
- Reactive slots (TipTap `nodeView` and `linkEditor`, CodeMirror `gutter`, `decoration` and `tooltip`, rete `node`, `body` and `toolbar`) still update the rendered element in place, and a dispose still removes the content.
- Nothing else about the slots changes: the slot props, their parameters, the moment the content is in the DOM and the dispose order are as before.

**Who is affected:** Solid consumers of the five packages above who fill a portal slot and read a context inside it. The slot content is the one place where a context lookup used to find nothing, hence the minor bump.
