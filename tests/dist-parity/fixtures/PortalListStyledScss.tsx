import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { memo as _rozieMemo, useEffect as _rozieUseEffect, useSyncExternalStore as _rozieUseSyncExternalStore } from 'react';
import { clsx } from '@rozie/runtime-react';
import './PortalListStyledScss.css';
import './PortalListStyledScss.global.css';

interface ItemCtx { item: any; }

interface PortalListStyledScssProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'items' | 'renderItem' | 'slots' | 'children' | 'dangerouslySetInnerHTML'> {
  items?: any[];
  renderItem?: (ctx: ItemCtx) => ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

const _rozieEffectDepthKey = Symbol.for('rozie:react:effect-depth');
function _rozieEffectDepth(): number {
  return (globalThis as unknown as Record<symbol, number | undefined>)[_rozieEffectDepthKey] ?? 0;
}
function _rozieTracked<T>(fn: () => T): T {
  const g = globalThis as unknown as Record<symbol, number | undefined>;
  g[_rozieEffectDepthKey] = _rozieEffectDepth() + 1;
  try {
    return fn();
  } finally {
    g[_rozieEffectDepthKey] = _rozieEffectDepth() - 1;
  }
}
function useEffect(effect: import('react').EffectCallback, deps?: import('react').DependencyList): void {
  _rozieUseEffect(() => {
    const cleanup = _rozieTracked(effect);
    return typeof cleanup === 'function' ? () => _rozieTracked(cleanup) : cleanup;
  }, deps);
}

interface _RoziePortalEntry {
  readonly key: number;
  readonly container: Element;
  readonly content: import('react').ReactNode;
}
function _rozieCreatePortalStore() {
  let entries: readonly _RoziePortalEntry[] = [];
  let nextKey = 0;
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };
  // Inside a Rozie effect `flushSync` cannot flush (React warns and degrades to the
  // end of the passive flush), so only notify: the sync-lane render commits at the end
  // of that flush. Outside, commit before returning so the engine sees the content.
  const commit = (next: readonly _RoziePortalEntry[]): void => {
    entries = next;
    if (_rozieEffectDepth() > 0) notify();
    else flushSync(notify);
  };
  return {
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: (): readonly _RoziePortalEntry[] => entries,
    add: (container: Element, content: import('react').ReactNode): number => {
      const key = nextKey++;
      commit([...entries, { key, container, content }]);
      return key;
    },
    update: (key: number, content: import('react').ReactNode): void => {
      if (!entries.some((e) => e.key === key)) return;
      commit(entries.map((e) => (e.key === key ? { key, container: e.container, content } : e)));
    },
    remove: (key: number): void => {
      if (!entries.some((e) => e.key === key)) return;
      commit(entries.filter((e) => e.key !== key));
    },
    clear: (): void => {
      if (entries.length === 0) return;
      commit([]);
    },
  };
}
type _RoziePortalStore = ReturnType<typeof _rozieCreatePortalStore>;
const _RoziePortalHost = _rozieMemo(function _RoziePortalHost(props: { store: _RoziePortalStore }): JSX.Element {
  const entries = _rozieUseSyncExternalStore(props.store.subscribe, props.store.getSnapshot, props.store.getSnapshot);
  return <>{entries.map((entry) => createPortal(entry.content, entry.container, String(entry.key)))}</>;
});

export default function PortalListStyledScss(_props: PortalListStyledScssProps): JSX.Element {
  const _roziePortalStore = useState(_rozieCreatePortalStore)[0];
  const __defaultItems = useState(() => (() => [])())[0];
  const props: Omit<PortalListStyledScssProps, 'items'> & { items: any[] } = {
    ..._props,
    items: _props.items ?? __defaultItems,
  };
  const attrs: Record<string, unknown> = (() => {
    const { items, renderItem, slots, ...rest } = _props as PortalListStyledScssProps & Record<string, unknown>;
    void items; void renderItem; void slots;
    return rest;
  })();
  const _renderItemRef = useRef(props.renderItem);
  _renderItemRef.current = props.renderItem;
  const portals = {
    item: (container: HTMLElement, scope: { item: unknown }): (() => void) => {
      const slot = _renderItemRef.current ?? props.slots?.['item'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal item { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-item', '860cc87e');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
  };
  const instance = useRef<any>(null);
  const _itemsRef = useRef(props.items);
  _itemsRef.current = props.items;
  const __rozieRoot = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    instance.current = new MiniListEngine(__rozieRoot.current!, {
      items: _itemsRef.current,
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
    return () => {
      _roziePortalStore.clear();
      instance.current?.destroy();
    };
  }, []);

  return (
    <>
    <div ref={__rozieRoot} {...attrs} className={clsx("rozie-portal-list", (attrs.className as string | undefined))} data-rozie-s-860cc87e="">
      
    </div>
      <_RoziePortalHost store={_roziePortalStore} />
    </>
  );
}
