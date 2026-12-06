<template>

<div class="rozie-portal-list" ref="__rozieRootRef" v-bind="$attrs">
  
</div>

</template>

<script setup lang="ts">
import { Fragment, getCurrentInstance, h, onBeforeUnmount, onMounted, ref, render, useSlots } from 'vue';

const props = withDefaults(
  defineProps<{ items?: any[] }>(),
  { items: () => [] }
);

defineSlots<{
  item(props: { item: any }): any;
}>();

const slots = useSlots();

const __rozieRootRef = ref<HTMLElement>();

// Portal context bridge: render slot content under the wrapper's app context + provides.
const __roziePortalVm = getCurrentInstance() as unknown as {
  appContext: Record<string, unknown>;
  provides: Record<string | symbol, unknown>;
} | null;
const __roziePortalBridge = Object.assign(
  (p: { nodes: unknown }) => h(Fragment, null, p.nodes as never),
  { props: ['nodes'] },
);
const __rozieRenderPortal = (container: HTMLElement, nodes: unknown): void => {
  const vnode = h(__roziePortalBridge as never, { nodes });
  if (__roziePortalVm) {
    vnode.appContext = { ...__roziePortalVm.appContext, provides: __roziePortalVm.provides } as never;
  }
  render(vnode, container);
};
const portalContainers = new Set<HTMLElement>();
const portals = {
  item: (container: HTMLElement, scope: { item: unknown }): (() => void) => {
    const slotFn = slots.item;
    if (!slotFn) return () => {};
    // Spike 004: portal-scope attribute injection. Cascades the @portal
    // item { … } selectors from the unscoped <style> block below into
    // the engine-owned subtree.
    container.setAttribute('data-rozie-portal-item', '860cc87e');
    __rozieRenderPortal(container, slotFn(scope));
    portalContainers.add(container);
    return () => {
      render(null, container);
      portalContainers.delete(container);
    };
  },
};
onBeforeUnmount(() => {
  for (const container of portalContainers) render(null, container);
  portalContainers.clear();
});

// Tiny inline "engine" — same shape as examples/PortalList.rozie but
// with the inline-style ceremony removed. The engine now just creates
// structural DOM; cosmetic styling is the wrapper's <style> block's job.
//
// Destruction order still matters: dispose all cells BEFORE removing
// the structural container (same constraint as FullCalendar / AG-Grid).
class MiniListEngine {
  constructor(rootEl: any, opts: any) {
    this.rootEl = rootEl;
    this.items = opts.items;
    this.cellRenderer = opts.cellRenderer;
    this.disposers = [];
    this._mount();
  }
  _mount() {
    const ul = document.createElement('ul');
    for (const item of this.items as any) {
      const li = document.createElement('li');
      const cell = this.cellRenderer(item);
      li.appendChild(cell.node);
      this.disposers.push(cell.dispose);
      ul.appendChild(li);
    }
    this.rootEl.appendChild(ul);
  }
  destroy() {
    for (const dispose of this.disposers as any) dispose();
    this.disposers = [];
    while (this.rootEl.firstChild) this.rootEl.removeChild(this.rootEl.firstChild);
  }
}
let instance: any = null;

let _cleanup_0: (() => void) | undefined;
onMounted(() => {
  instance = new MiniListEngine(__rozieRootRef.value!, {
    items: props.items,
    cellRenderer: (item: any) => {
      const node = document.createElement('div');
      const dispose = portals.item(node, {
        item
      });
      return {
        node,
        dispose
      };
    }
  });
  _cleanup_0 = () => instance?.destroy();
});
onBeforeUnmount(() => { _cleanup_0?.(); });
</script>

<style scoped>
.rozie-portal-list {
  display: block;
  font-family: system-ui, -apple-system, sans-serif;
  color: var(--rozie-portal-list-fg);
}
.rozie-portal-list ul {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid #ededed;
  border-radius: 6px;
}
</style>

<style>
:root {
  --rozie-portal-list-gap: 8px;
  --rozie-portal-list-fg: #1a1a1a;
}
</style>

<style>
[data-rozie-portal-item="860cc87e"][data-rozie-portal-item="860cc87e"] ul {
  list-style: none;
  margin: 0;
  padding: 0;
  overflow: hidden;
}
[data-rozie-portal-item="860cc87e"][data-rozie-portal-item="860cc87e"] li {
  padding: 0.5rem 0.75rem;
}
[data-rozie-portal-item="860cc87e"][data-rozie-portal-item="860cc87e"] li + li {
  border-top: 1px solid #ededed;
}
[data-rozie-portal-item="860cc87e"][data-rozie-portal-item="860cc87e"] li:hover {
  background: #f5f5f5;
}
[data-rozie-portal-item="860cc87e"][data-rozie-portal-item="860cc87e"] div {
  display: flex;
  align-items: center;
  gap: var(--rozie-portal-list-gap);
}
</style>
