import type { JSX } from 'solid-js';
import { createEffect, mergeProps, on, onCleanup, onMount, splitProps, untrack, useContext } from 'solid-js';
import { rozieContext } from '@rozie/runtime-solid';

// Typed public surface: `spec` is maplibre-gl's own `SourceSpecification`. Nothing is
// exported from here (the family types live in MapLibre.rozie, whose barrel carries
// them), so the six leaf barrels cannot hit a duplicate-export collision.
import type { SourceSpecification } from 'maplibre-gl';

interface SourceProps {
  /**
   * The MapLibre source id (required). A `LayerSpecification.source` references this string, and nested `<Layer>` children auto-bind to it. Exposed to children as a live getter so it stays reactive. Changing it unregisters the old id (the old source and its layers are removed) and registers the new one.
   * @example
   * <Source id="pts" spec={geojson}><Layer id="circles" type="circle" /></Source>
   */
  id: string;
  /**
   * The `SourceSpecification` (geojson / vector / raster / …). Registered into the parent `<MapLibre>` on mount and reconciled once the style has loaded: a GeoJSON `data` change calls `setData` (only when the `data` reference changes — replace the object, do not mutate it); any other change (vector `tiles` / `maxzoom`, a GeoJSON `cluster` option, ...) removes the source and its dependent layers and re-adds them. A `spec` that is still `undefined` (not loaded yet) is skipped until it arrives.
   */
  spec?: SourceSpecification;
  // D-131: default slot resolved via children() at body top
  children?: JSX.Element;
  slots?: Record<string, (ctx: any) => JSX.Element>;
}

export default function Source(_props: SourceProps): JSX.Element {
  const _merged = mergeProps({ spec: undefined }, _props);
  const [local, attrs] = splitProps(_merged, ['id', 'spec', 'children', 'slots']);
  const resolved = () => local.children;

  const sources = useContext(rozieContext("maplibre:sources"));
  const __ctx_maplibre_source = rozieContext("maplibre:source");
  createEffect(on(() => (() => sources)(), (v) => untrack(() => ((live: any) => {
    if (didRegister || live == null) return;
    reg = live;
    didRegister = true;
    registeredId = local.id;
    reg.register(local.id, {
      id: local.id,
      spec: local.spec
    });
  })(v)), { defer: true }));
  createEffect(on(() => (() => local.id)(), (v) => untrack(() => ((next: any) => {
    if (!reg || registeredId == null || next === registeredId) return;
    reg.unregister(registeredId);
    registeredId = next;
    reg.register(next, {
      id: next,
      spec: local.spec
    });
  })(v)), { defer: true }));
  createEffect(on(() => (() => local.spec)(), (v) => untrack(() => ((v: any) => {
    if (reg && registeredId != null) reg.update(registeredId, {
      id: registeredId,
      spec: v
    });
  })(v)), { defer: true }));
  onMount(() => {
    const _cleanup = (() => {
    // register this source's spec into the parent registry; the parent's
    // applyLayers() reconcile (style-load gated) picks it up via its registry watch.
    // On Lit the injected sources registry may still be undefined here (async
    // context, REQ-30) — the $onUpdate below registers once it resolves.
    if (reg && !didRegister) {
      didRegister = true;
      registeredId = local.id;
      reg.register(local.id, {
        id: local.id,
        spec: local.spec
      });
    }
    // unregister on unmount so the parent reaps this source (its layers first).
  })() as unknown;
    if (typeof _cleanup === 'function') onCleanup(_cleanup as () => void);
    onCleanup(() => {
    if (reg && registeredId != null) reg.unregister(registeredId);
    registeredId = null;
  });
  });

  // $inject is typed `unknown` (Phase 36 D-4: no rich type synthesis yet), which the
  // STRICT BUNDLED-LEAF tsc rejects on `.register(...)` (TS2339). The .rozie-native
  // fix is the null-let → `any` typeNeutralize idiom: alias the injected API through
  // a MODULE-SCOPE `let reg = null` (typeNeutralize types it `any`) kept fresh from
  // the live inject every setup pass. Module-scope (not hook-local) so the alias is
  // in scope from the Solid teardown — which the Solid emitter hoists into a sibling
  // onCleanup() OUTSIDE the mount closure (the same reason MapLibre keeps its entry
  // maps at component scope). On React the alias is auto-hoisted to per-instance
  // useRef storage and re-synced every render (the registry API object is the live value
  // of the inject each render, so the ref always holds the current one); this alias only
  // serves `.register` / `.update` calls from lifecycle hooks, so nothing watches it.
  let reg: any = null;
  reg = sources;

  // idempotency flag so the $onMount register and the late-context $onUpdate path
  // (Lit async, REQ-30) never double-register the source.
  let didRegister = false;

  // The id this source is CURRENTLY registered under (module-scope null-let; see `reg`).
  // An `id` change must unregister the OLD id and register the NEW one; teardown
  // unregisters this tracked id, never `$props.id`.
  let registeredId: any = null;

  return (
    <__ctx_maplibre_source.Provider value={{
  get id() {
    return local.id;
  }
}}>
    <>
    {resolved()}
    </>
    </__ctx_maplibre_source.Provider>
  );
}
