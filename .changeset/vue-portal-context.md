---
"@rozie/core": patch
"@rozie-ui/chartjs-vue": minor
"@rozie-ui/codemirror-vue": minor
"@rozie-ui/fullcalendar-vue": minor
"@rozie-ui/rete-vue": minor
"@rozie-ui/tiptap-vue": minor
---

On Vue, portal slot content now reads the context provided above the component. Every slot the chart, editor, calendar and node-flow components hand to an engine to fill (the Chart.js `tooltip`, the CodeMirror `panel`, `topPanel`, `tooltip`, `gutter` and `decoration` slots, the ten FullCalendar content slots, the rete `node`, `body` and `toolbar` slots and the TipTap `nodeView`, `toolbar`, `bubbleMenu`, `floatingMenu` and `linkEditor` slots) used to be mounted with a bare `render(vnode, container)`, which has no parent component and an empty app context. An `inject()` inside the slot content found nothing: not an app-level `provide`, not a `provide()` in an ancestor of the component, not a Rozie `$provide`.

The component now mounts each slot through a one-component bridge whose root vnode carries the component's own app context and `provides` chain, so the slot content inherits them the way any child component does. The mount is still imperative and synchronous: the content is in the DOM before the engine call returns.

What changes for you:

- Context reaches slot content from anywhere: an app-level `app.provide(...)`, a `provide()` in an ancestor of the component, a Rozie `$provide`, and what the component itself provides.
- Reactive slots (TipTap `nodeView` and `linkEditor`, CodeMirror `gutter`, `decoration` and `tooltip`, rete `node`, `body` and `toolbar`) still update the rendered element in place, and a dispose still removes the content.
- Nothing else about the slots changes: the slot props, their parameters, the moment the content is in the DOM and the dispose order are as before.

**Who is affected:** Vue consumers of the five packages above who fill a portal slot and read a context inside it. The slot content is the one place where a context lookup used to find nothing, hence the minor bump.
