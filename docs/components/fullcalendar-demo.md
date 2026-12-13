---
title: FullCalendar — live demo
---

<script setup lang="ts">
import { ref } from 'vue';
import { useData } from 'vitepress';
import FullCalendar from '@rozie-ui/fullcalendar-vue';

// Follow the site's dark mode: the classic palette turns dark under any
// ancestor with data-color-scheme="dark".
const { isDark } = useData();

// In-memory events with FIXED dates — network-free (so the demo works offline
// and in CI) and deterministic. Paired with a fixed `initialDate` (June 2026)
// below so the events are always in view on first paint.
const events = ref([
  { id: '1', title: 'Kickoff', start: '2026-06-03' },
  { id: '2', title: 'Design review', start: '2026-06-09', color: '#8b5cf6' },
  { id: '3', title: 'Sprint planning', start: '2026-06-15', color: '#10b981' },
  { id: '4', title: 'Release', start: '2026-06-22', color: '#ef4444' },
  { id: '5', title: 'Retro', start: '2026-06-26' },
]);

const view = ref('dayGridMonth');
const cal = ref();
const title = ref('');

// Pull the current toolbar title (the month/week label) off the raw Calendar
// instance via the `getApi` handle verb.
const syncTitle = () => { title.value = cal.value?.getApi()?.view?.title ?? ''; };
const go = (verb: 'prev' | 'next' | 'today') => { cal.value?.[verb](); syncTitle(); };
const setView = (v: string) => { view.value = v; cal.value?.changeView(v); syncTitle(); };
</script>

# FullCalendar — live demo

This is the **real `@rozie-ui/fullcalendar-vue` package** running on this page (VitePress is itself a Vue app). Click the events, drag the toolbar, switch views — then use the controls below to drive the imperative handle. The same `FullCalendar` component, with the same API, ships for React, Vue, Svelte, Angular, Solid, and Lit.

<ClientOnly>
<div class="fc-live">
  <div class="fc-live__controls">
    <button @click="go('prev')">‹ Prev</button>
    <button @click="go('today')">Today</button>
    <button @click="go('next')">Next ›</button>
    <span class="fc-live__sep" />
    <button :class="{ 'fc-live__primary': view === 'dayGridMonth' }" @click="setView('dayGridMonth')">Month</button>
    <button :class="{ 'fc-live__primary': view === 'timeGridWeek' }" @click="setView('timeGridWeek')">Week</button>
  </div>

  <div class="fc-live__stage" :data-color-scheme="isDark ? 'dark' : 'light'">
    <FullCalendar
      ref="cal"
      v-model:view="view"
      :events="events"
      :height="480"
      :options="{ initialDate: '2026-06-15' }"
      @datesSet="syncTitle"
    />
  </div>

  <div class="fc-live__readout">
    <code>view <strong>{{ view }}</strong><template v-if="title"> · {{ title }}</template></code>
  </div>
</div>
</ClientOnly>

The active `view` is two-way bound with `v-model:view` — the readout updates whether you click the calendar's own toolbar or the **Month / Week** buttons above, which drive the imperative handle (`changeView`). The **Prev / Today / Next** buttons call the `prev`, `today`, and `next` handle verbs, and the current month/week label is read back off the raw `Calendar` instance via `getApi()`. The calendar follows the site's light/dark switch through FullCalendar 7's `data-color-scheme` attribute. See the [full API](/components/fullcalendar) for the complete prop/event/handle surface.

## What ships for each framework

You author the component **once** as a `.rozie` file:

<<< ../../packages/ui/fullcalendar/src/FullCalendar.rozie{html}[FullCalendar.rozie — the source]

…and Rozie compiles it to six framework-native components. Switch the tabs to see the **actual generated output** for each target (this is exactly what ships in `@rozie-ui/fullcalendar-{react,vue,svelte,angular,solid,lit}`):

::: code-group

<<< ../../packages/ui/fullcalendar/packages/react/src/FullCalendar.tsx[React]
<<< ../../packages/ui/fullcalendar/packages/vue/src/FullCalendar.vue[Vue]
<<< ../../packages/ui/fullcalendar/packages/svelte/src/FullCalendar.svelte[Svelte]
<<< ../../packages/ui/fullcalendar/packages/angular/src/FullCalendar.ts[Angular]
<<< ../../packages/ui/fullcalendar/packages/solid/src/FullCalendar.tsx[Solid]
<<< ../../packages/ui/fullcalendar/packages/lit/src/FullCalendar.ts[Lit]

:::

Each is a real component for its framework — React `forwardRef` + hooks, Vue `<script setup>` + `defineModel`, Svelte 5 runes, an Angular standalone component, a Solid component, and a Lit custom element. Same props, same events, same imperative handle, identical on every target.

## See also

- [FullCalendar — showcase & API](/components/fullcalendar) — install, per-framework quick starts, the `:options` passthrough, the opt-in plugin model, and the full reference.
- [The portal-slot primitive](/examples/portal-list) — how the eleven `*Content` render hooks route a consumer fragment through each target's imperative-render API.

<style scoped>
.fc-live {
  margin: 1.5rem 0;
  padding: 1rem;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}
.fc-live__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0.85rem;
}
.fc-live__controls button {
  font: inherit;
  font-size: 0.82rem;
  padding: 0.3rem 0.7rem;
  border: 1px solid var(--vp-c-divider);
  border-radius: 7px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.fc-live__controls button:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}
.fc-live__controls button.fc-live__primary {
  background: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  color: #fff;
  font-weight: 600;
}
.fc-live__sep {
  width: 1px;
  align-self: stretch;
  margin: 0 0.3rem;
  background: var(--vp-c-divider);
}
.fc-live__stage {
  background: var(--vp-c-bg);
  border-radius: 8px;
  overflow: hidden;
  padding: 0.5rem;
}
.fc-live__readout {
  min-height: 1.4rem;
  margin-top: 0.6rem;
  font-size: 0.82rem;
  color: var(--vp-c-text-2);
}

/*
 * FullCalendar 7 lays its grids out with flexbox, but any <table>/<tr>/<td> it
 * does render would pick up VitePress's `.vp-doc table|tr|td|th` rules
 * (`display: block`, zebra rows, 8px/16px cell padding). Neutralize just those
 * declarations inside the calendar. `:deep()` is required because the calendar
 * DOM is rendered by the component, not authored in this (scoped) page; the
 * wrapper's `.rozie-fullcalendar` root class raises specificity above
 * `.vp-doc tr:nth-child()` so we win the cascade without `!important`.
 */
.fc-live__stage :deep(.rozie-fullcalendar table) {
  display: table;
  margin: 0;
  overflow: visible;
}
.fc-live__stage :deep(.rozie-fullcalendar tr) {
  border-top: 0;
  background-color: transparent;
}
.fc-live__stage :deep(.rozie-fullcalendar td),
.fc-live__stage :deep(.rozie-fullcalendar th) {
  padding: 0;
}
</style>
