---
"@rozie/core": patch
"@rozie-ui/chartjs-svelte": minor
"@rozie-ui/codemirror-svelte": minor
"@rozie-ui/fullcalendar-svelte": minor
"@rozie-ui/rete-svelte": minor
"@rozie-ui/tiptap-svelte": minor
---

On Svelte, portal slot content now reads the context provided above the component, whenever the engine mounts it. Every slot the chart, editor, calendar and node-flow components hand to an engine to fill (the Chart.js `tooltip`, the CodeMirror `panel`, `topPanel`, `tooltip`, `gutter` and `decoration` slots, the ten FullCalendar content slots, the rete `node`, `body` and `toolbar` slots and the TipTap `nodeView`, `toolbar`, `bubbleMenu`, `floatingMenu` and `linkEditor` slots) was mounted with a bare `mount()`, which inherits the component context that is current at the call. Called from the component's own `onMount` that happened to be the component, but an engine event, a timer or a promise continuation runs with no component context, so a `getContext` inside the slot content found nothing.

The component now captures every context visible to it once at init (`getAllContexts()`) and passes the map as `mount`'s `context` option, so the slot content reads every context above the component whenever the engine calls it.

What changes for you:

- Context reaches slot content from anywhere: any `setContext` value above the component and any Rozie `$provide`, also when the slot is filled from an engine event, a timer or after an `await`.
- Reactive slots (TipTap `nodeView` and `linkEditor`, CodeMirror `gutter`, `decoration` and `tooltip`, rete `node`, `body` and `toolbar`) still update the rendered element in place, and a dispose still removes the content.
- Nothing else about the slots changes: the slot props, their parameters, the moment the content is in the DOM and the dispose order are as before.

**Who is affected:** Svelte consumers of the five packages above who fill a portal slot and read a context inside it. The slot content is the one place where a context lookup used to find nothing, hence the minor bump.
