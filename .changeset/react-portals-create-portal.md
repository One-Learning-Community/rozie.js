---
"@rozie/core": patch
"@rozie-ui/chartjs-react": minor
"@rozie-ui/codemirror-react": minor
"@rozie-ui/fullcalendar-react": minor
"@rozie-ui/rete-react": minor
"@rozie-ui/tiptap-react": minor
---

On React, portal slot content now renders inside your app's React tree. Every slot the chart, editor, calendar and node-flow components hand to an engine to fill (the Chart.js `tooltip`, the CodeMirror `panel`, `topPanel`, `tooltip`, `gutter` and `decoration` slots, the ten FullCalendar content slots, the rete `node`, `body` and `toolbar` slots and the TipTap `nodeView`, `toolbar`, `bubbleMenu`, `floatingMenu` and `linkEditor` slots) used to mount into its own detached React root. That root carried no context, so a context provider, router, theme or store above the component never reached the slot content, and React logged `flushSync was called from inside a lifecycle method` in development for every mounted item.

The slot content is now drawn with `createPortal` from the component's own tree, into the same container the engine hands over. What changes for you:

- Context reaches slot content: anything provided above the component (React context, a router, a query client, a Rozie `$provide`, and what the component provides itself) is readable from inside a slot.
- Synthetic React events raised inside slot content now bubble through the component's React ancestors, as they would for any child, so an `onClick` or `onKeyDown` on a wrapping element above the component can see them. Add `event.stopPropagation()` in the slot if you relied on the old isolation.
- The `flushSync` warning is gone from development and StrictMode builds. Slot content is still in the DOM before the engine call returns when the engine calls from outside React (an engine event or a timer); when the engine call comes from inside one of the component's own effects, the content lands at the end of that effect flush, as before.
- Reactive slots (TipTap `nodeView` and `linkEditor`, CodeMirror `gutter`, `decoration` and `tooltip`, rete `node`, `body` and `toolbar`) still update the rendered element in place; a DOM node you stamped inside slot content survives an update.

**Who is affected:** React consumers of the five packages above who fill a portal slot. The slot props and their parameters are unchanged. The one visible difference is the event bubbling above, hence the minor bump.
