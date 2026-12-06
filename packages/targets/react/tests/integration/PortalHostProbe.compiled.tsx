// Quick 261205-m0z (D-01) — portal slots rendered through the host.
//
// This file is EMITTER OUTPUT, not hand-authored. Compiled with `compile()`
// from `@rozie/core` (target: react) from the source below. If it drifts from what
// the emitter produces, recompile and replace it wholesale — never hand-edit it.
//
// Source compiled:
//
//   <rozie name="PortalHostProbe">
//   <props>
//   {
//     label: { type: String, default: 'a' },
//   }
//   </props>
//   <script>
//   let stage = null
//   let onceDispose = null
//   let liveHandle = null
//   let tipNode = null
//   let tipDispose = null
//   let liveN = 1
//   let seq = 0
//   
//   const makeNode = (id) => {
//     const n = document.createElement('div')
//     n.setAttribute('data-node', id)
//     stage.appendChild(n)
//     return n
//   }
//   
//   const bumpLive = () => {
//     liveN = liveN + 1
//     if (liveHandle) liveHandle.update({ n: liveN })
//   }
//   const disposeOnce = () => {
//     if (onceDispose) onceDispose()
//     onceDispose = null
//   }
//   const disposeLive = () => {
//     if (liveHandle) liveHandle.dispose()
//     liveHandle = null
//   }
//   const retip = () => {
//     if (tipDispose) tipDispose()
//     seq = seq + 1
//     tipDispose = $portals.tip(tipNode, { text: 'tip-' + seq })
//   }
//   const disposeTip = () => {
//     if (tipDispose) tipDispose()
//     tipDispose = null
//   }
//   
//   $onMount(() => {
//     stage = $refs.stage
//     onceDispose = $portals.item(makeNode('mount-once'), { n: 1 })
//     liveHandle = $portals.live(makeNode('mount-live'), { n: liveN })
//     tipNode = makeNode('tip-host')
//     seq = 1
//     tipDispose = $portals.tip(tipNode, { text: 'tip-1' })
//     const btn = $refs.nativeBtn
//     const onNative = () => {
//       seq = seq + 1
//       const node = makeNode('native-' + seq)
//       $portals.item(node, { n: 3 })
//       stage.setAttribute('data-sync-present', node.childNodes.length > 0 ? 'yes' : 'no')
//     }
//     btn.addEventListener('click', onNative)
//     return () => btn.removeEventListener('click', onNative)
//   })
//   
//   $watch(() => $props.label, () => {
//     seq = seq + 1
//     $portals.item(makeNode('watch-' + seq), { n: 2 })
//     if (liveHandle) liveHandle.update({ n: 100 })
//   })
//   </script>
//   <template>
//   <div class="portal-host-probe">
//     <div ref="stage" data-testid="stage"></div>
//     <button ref="nativeBtn" type="button" data-testid="native-btn">native</button>
//     <button type="button" data-testid="bump-live" @click="bumpLive">bump</button>
//     <button type="button" data-testid="dispose-once" @click="disposeOnce">dispose once</button>
//     <button type="button" data-testid="dispose-live" @click="disposeLive">dispose live</button>
//     <button type="button" data-testid="retip" @click="retip">retip</button>
//     <button type="button" data-testid="dispose-tip" @click="disposeTip">dispose tip</button>
//     <slot name="item" portal :params="['n']" />
//     <slot name="live" portal reactive :params="['n']" />
//     <slot name="tip" portal :params="['text']" />
//   </div>
//   </template>
//   </rozie>
//
import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { memo as _rozieMemo, useEffect as _rozieUseEffect, useSyncExternalStore as _rozieUseSyncExternalStore } from 'react';
import { clsx } from '@rozie/runtime-react';

interface ItemCtx { n: any; }

interface LiveCtx { n: any; }

interface TipCtx { text: any; }

interface PortalHostProbeProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'label' | 'renderItem' | 'renderLive' | 'renderTip' | 'slots' | 'children' | 'dangerouslySetInnerHTML'> {
  label?: string;
  renderItem?: (ctx: ItemCtx) => ReactNode;
  renderLive?: (ctx: LiveCtx) => ReactNode;
  renderTip?: (ctx: TipCtx) => ReactNode;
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

export default function PortalHostProbe(_props: PortalHostProbeProps): JSX.Element {
  const _roziePortalStore = useState(_rozieCreatePortalStore)[0];
  const props: Omit<PortalHostProbeProps, 'label'> & { label: string } = {
    ..._props,
    label: _props.label ?? 'a',
  };
  const attrs: Record<string, unknown> = (() => {
    const { label, renderItem, renderLive, renderTip, slots, ...rest } = _props as PortalHostProbeProps & Record<string, unknown>;
    void label; void renderItem; void renderLive; void renderTip; void slots;
    return rest;
  })();
  const _renderItemRef = useRef(props.renderItem);
  _renderItemRef.current = props.renderItem;
  const _renderLiveRef = useRef(props.renderLive);
  _renderLiveRef.current = props.renderLive;
  const _renderTipRef = useRef(props.renderTip);
  _renderTipRef.current = props.renderTip;
  interface ReactivePortalHandle {
    update(scope: unknown): void;
    dispose(): void;
  }
  const portals = {
    item: (container: HTMLElement, scope: { n: unknown }): (() => void) => {
      const slot = _renderItemRef.current ?? props.slots?.['item'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal item { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-item', '7cddbf8c');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
    live: (container: HTMLElement, scope: { n: unknown }): ReactivePortalHandle => {
      const slot = _renderLiveRef.current ?? props.slots?.['live'];
      if (typeof slot !== 'function') return { update() {}, dispose() {} };
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal live { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-live', '7cddbf8c');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return {
        update: (s: { n: unknown }): void => _roziePortalStore.update(entryKey, slot(s)),
        dispose: (): void => _roziePortalStore.remove(entryKey),
      };
    },
    tip: (container: HTMLElement, scope: { text: unknown }): (() => void) => {
      const slot = _renderTipRef.current ?? props.slots?.['tip'];
      if (typeof slot !== 'function') return () => {};
      // Spike 004: portal-scope attribute injection.
      // Cascades the @portal tip { … } selectors from the
      // component's .module.css into the engine-owned subtree.
      container.setAttribute('data-rozie-portal-tip', '7cddbf8c');
      const entryKey = _roziePortalStore.add(container, slot(scope));
      return () => {
        _roziePortalStore.remove(entryKey);
      };
    },
  };
  const onceDispose = useRef<any>(null);
  const liveHandle = useRef<any>(null);
  const liveN = useRef(1);
  const tipNode = useRef<any>(null);
  const seq = useRef(0);
  const tipDispose = useRef<any>(null);
  const stage$local = useRef<any>(null);
  const stage = useRef<HTMLDivElement | null>(null);
  const nativeBtn = useRef<HTMLButtonElement | null>(null);
  const _watch0Seen = useRef<unknown[] | null>(null);

  const makeNode = useCallback((id: any) => {
    const n = document.createElement('div');
    n.setAttribute('data-node', id);
    stage$local.current.appendChild(n);
    return n;
  }, []);
  const bumpLive = useCallback(() => {
    liveN.current = liveN.current + 1;
    if (liveHandle.current) liveHandle.current.update({
      n: liveN.current
    });
  }, []);
  const disposeOnce = useCallback(() => {
    if (onceDispose.current) onceDispose.current();
    onceDispose.current = null;
  }, []);
  const disposeLive = useCallback(() => {
    if (liveHandle.current) liveHandle.current.dispose();
    liveHandle.current = null;
  }, []);
  const retip = useCallback(() => {
    if (tipDispose.current) tipDispose.current();
    seq.current = seq.current + 1;
    tipDispose.current = portals.tip(tipNode.current, {
      text: 'tip-' + seq.current
    });
  }, []);
  const disposeTip = useCallback(() => {
    if (tipDispose.current) tipDispose.current();
    tipDispose.current = null;
  }, []);

  useEffect(() => {
    stage$local.current = stage.current;
    onceDispose.current = portals.item(makeNode('mount-once'), {
      n: 1
    });
    liveHandle.current = portals.live(makeNode('mount-live'), {
      n: liveN.current
    });
    tipNode.current = makeNode('tip-host');
    seq.current = 1;
    tipDispose.current = portals.tip(tipNode.current, {
      text: 'tip-1'
    });
    const btn = nativeBtn.current;
    const onNative = () => {
      seq.current = seq.current + 1;
      const node = makeNode('native-' + seq.current);
      portals.item(node, {
        n: 3
      });
      stage$local.current.setAttribute('data-sync-present', node.childNodes.length > 0 ? 'yes' : 'no');
    };
    btn.addEventListener('click', onNative);
    return () => {
      _roziePortalStore.clear();
      btn.removeEventListener('click', onNative);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch0Cur = [props.label];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    seq.current = seq.current + 1;
    portals.item(makeNode('watch-' + seq.current), {
      n: 2
    });
    if (liveHandle.current) liveHandle.current.update({
      n: 100
    });
  }, [props.label]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
    <div {...attrs} className={clsx("portal-host-probe", (attrs.className as string | undefined))} data-rozie-s-7cddbf8c="">
      <div ref={stage} data-testid="stage" data-rozie-s-7cddbf8c="" />
      <button ref={nativeBtn} type="button" data-testid="native-btn" data-rozie-s-7cddbf8c="">native</button>
      <button type="button" data-testid="bump-live" onClick={bumpLive} data-rozie-s-7cddbf8c="">bump</button>
      <button type="button" data-testid="dispose-once" onClick={disposeOnce} data-rozie-s-7cddbf8c="">dispose once</button>
      <button type="button" data-testid="dispose-live" onClick={disposeLive} data-rozie-s-7cddbf8c="">dispose live</button>
      <button type="button" data-testid="retip" onClick={retip} data-rozie-s-7cddbf8c="">retip</button>
      <button type="button" data-testid="dispose-tip" onClick={disposeTip} data-rozie-s-7cddbf8c="">dispose tip</button>
      
      
      
    </div>
      <_RoziePortalHost store={_roziePortalStore} />
    </>
  );
}
