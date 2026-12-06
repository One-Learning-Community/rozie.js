<script setup>
import { ref } from 'vue';
import PortalListDemo from '../../examples/demos/PortalListDemo.rozie';
</script>

# PortalList

The portal-slot primitive in action. `PortalList.rozie` ships a tiny inline vanilla-JS "engine" (`MiniListEngine`) that owns per-row `<li>` containers but delegates per-row CONTENT rendering to a portal slot. `PortalListDemo.rozie` fills the `#item` slot with `<template #item="{ item }">…</template>` and the per-target compiler routes the consumer's fragment through each framework's standard imperative-render API (React `createRoot`, Vue `render(h(...), container)`, Svelte `mount()`, Angular `vcr.createEmbeddedView`, Solid `render`, Lit `render`).

This is the cross-framework "foreign-engine cell rendering" pattern. Portal slots are what unlock wrappers like FullCalendar (`eventContent`), AG-Grid (`cellRenderer`), Swiper (slide content), and TipTap (custom node views): every engine whose plugin contract is "give us a callback that returns DOM, we'll mount it where we want." Rozie's `<slot name="X" portal />` + `$portals.X(container, scope) => disposeFn` shape is the cross-target equivalent of each official wrapper's per-framework portal mechanism (FullCalendar/React uses `createPortal`, FullCalendar/Vue uses `<Teleport>`, FullCalendar/Svelte uses `mount`, FullCalendar/Angular uses `ViewContainerRef`).

## Live demo

The PortalList below is the actual `examples/PortalList.rozie` + `examples/demos/PortalListDemo.rozie` files from the monorepo, compiled via `@rozie/unplugin/vite` at build time. The colored swatches, monospaced ids, and bold labels all come from the consumer's `<template #item>` filler; the surrounding `<ul>` and per-row `<li>` are owned by the wrapper's inline `MiniListEngine`. Open the dev tools and inspect the DOM: each row is a `<li class="mini-list__row">` wrapping a `<div class="mini-list__cell">`, and the `<div>` was filled by mounting the consumer's framework-native fragment imperatively.

<div class="rozie-demo">
  <ClientOnly>
    <PortalListDemo />
  </ClientOnly>
</div>

## Why portal slots exist

Rozie's ordinary scoped slots compile to each target's native slot mechanism: Vue's `<slot>`, React's `children` prop, Svelte's `{@render}`, Angular's `<ng-template>`, etc. Native slots can only render INSIDE the framework's own template tree. They can NOT be invoked imperatively from inside a foreign engine's callback like `cellRenderer(item) => DOM`.

Portal slots solve the gap by exposing the same `<slot name="X" />` authoring surface to the consumer but routing the producer-side invocation through each target's `imperative render → returned dispose handle` API. Authors write one wrapper; consumers fill it with `<template #X>` the same way they fill any other named slot.

::: tip V1 reactivity constraint
Portal slots are NOT reactive after mount in v1. They re-render only when the wrapper's script re-invokes them, which is how real engine callbacks behave anyway (FullCalendar re-calls `eventContent` when the event data changes; AG-Grid re-calls `cellRenderer` when the row updates). A reactive variant whose closure returns an `{ update, dispose }` handle also exists for engine-driven re-render; the [TipTap `nodeView` slot](/components/tiptap-node-views) is the shipped example.
:::

::: tip Styling engine-owned DOM
The `MiniListEngine` styles its row containers and `<ul>` via inline `el.style.foo = …` assignments rather than referencing classes from the wrapper's `<style>` block. The reason: every target scopes the wrapper's CSS via a `[data-rozie-s-<hash>]` attribute-selector rewrite bound to the declared template elements (React included — it emits a plain `.css` file scoped by that attribute, not CSS-Modules-hashed class names; Solid injects the same scoped CSS at runtime). Engine-created elements are NOT in the static template, so the scope attribute never reaches them. Inline styles bypass scoping uniformly across all 6 targets, which is the portable contract for engines that own their own DOM. The consumer's `<template #item>` content still flows through normal scoped CSS — that's the slot author's surface.
:::

## Authoring surface

The PortalList wrapper boils down to three pieces. The `<template>` block declares the portal slot:

```rozie
<template>
<div class="rozie-portal-list">
  <slot name="item" portal :params="['item']" />
</div>
</template>
```

The `<script>` block invokes the slot from inside the engine's per-cell callback:

```rozie
$onMount(() => {
  instance = new MiniListEngine($el, {
    items: $props.items,
    cellRenderer: (item) => {
      const node = document.createElement('div')
      const dispose = $portals.item(node, { item })
      return { node, dispose }
    },
  })
  return () => instance?.destroy()
})
```

And the consumer-side fill looks identical to any other scoped slot fill:

```rozie
<PortalList :items="$data.items">
  <template #item="{ item }">
    <span :style="{ background: item.color }"></span>
    <code>#{{ item.id }}</code>
    <strong>{{ item.label }}</strong>
  </template>
</PortalList>
```

## What the compiler does per target

Each target gets a `portals` closure synthesized at component scope plus a dispose-tracking registry (on React, the per-instance portal store):

| Target  | Mount API                                  | Closure lives in       | Bulk dispose runs in      |
| ------- | ------------------------------------------ | ---------------------- | ------------------------- |
| React   | `createPortal(slot(scope), c)` from a host | Component body         | `useEffect` cleanup       |
| Vue     | `render(h(bridge, { nodes }), c)`          | `<script setup>` top   | `onBeforeUnmount`         |
| Svelte 5| `mount(PortalHost, { target: c, props, context })` | `<script lang="ts">` top | `$effect` cleanup |
| Angular | `vcr.createEmbeddedView(tplRef, scope)`    | `ngAfterViewInit` body | `DestroyRef.onDestroy`    |
| Solid   | `runWithOwner(owner, () => render(() => slot(scope), c))` | Component body top | `onCleanup` |
| Lit     | `render(slot(scope), c)`                   | `firstUpdated` body    | `disconnectedCallback`    |

On React the portal content renders **inside the wrapper's own React tree**: each `$portals.item(c, scope)` call adds an entry to a small per-instance store, and a host component rendered next to the wrapper's root draws one keyed `createPortal` per entry into the container the engine handed over. So contexts, providers, routers and stores above the wrapper reach the portal content (and so do the contexts the wrapper itself provides), and synthetic events from the content bubble through the wrapper's React ancestors. The content is committed before the call returns when the engine calls from outside React (an engine event, a timer); when the call comes from inside one of the wrapper's own effects (`$onMount`, a `$watch`) it lands at the end of that same effect flush, with no `flushSync` warning in development.

On the other targets the portal is mounted imperatively (it has to be in the DOM before the call returns), so each closure carries the wrapper's context into the mount explicitly. Vue renders through a one-component bridge whose root vnode takes the wrapper's app context and its `provides` chain; Svelte captures `getAllContexts()` at init and passes it as `mount`'s `context`; Solid captures the wrapper's owner at setup and renders under it; Angular's embedded view and Lit's DOM render already sit under the wrapper's injector and DOM tree. The result is the same on every target: `provide` / `setContext` / a Solid or React context / a Rozie `$provide` above the wrapper, and the app-level provides, are readable from inside the portal content, including when the engine calls the portal later from a timer or after an `await`.

All six targets dispose every active portal mount BEFORE destroying the engine in cleanup order; otherwise we'd be unmounting framework trees from already-detached containers. The Svelte 5 case ships a small `PortalHost` Snippet→Component shim from `@rozie/runtime-svelte` because Svelte 5's `mount()` requires a Component, not a Snippet.

## Source — PortalList.rozie

```rozie-src PortalList
```

## Source — PortalListDemo.rozie

```rozie-src PortalListDemo
```

## Compiled output

::: code-group

```rozie-out PortalList vue
```

```rozie-out PortalList react
```

```rozie-out PortalList svelte
```

```rozie-out PortalList angular
```

```rozie-out PortalList solid
```

```rozie-out PortalList lit
```

:::
