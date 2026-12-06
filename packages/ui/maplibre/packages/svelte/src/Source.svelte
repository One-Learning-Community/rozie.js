<script module lang="ts">
// Typed public surface: `spec` is maplibre-gl's own `SourceSpecification`. Nothing is
// exported from here (the family types live in MapLibre.rozie, whose barrel carries
// them), so the six leaf barrels cannot hit a duplicate-export collision.
import type { SourceSpecification } from 'maplibre-gl';
</script>
<script lang="ts">
import type { Snippet } from 'svelte';
import { getContext, onMount, setContext, untrack } from 'svelte';

interface Props {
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
  children?: Snippet;
  snippets?: Record<string, any>;
  [key: string]: unknown;
}

let {
  id,
  spec = undefined,
  children: __childrenProp,
  snippets,
  ...__rozieAttrs
}: Props = $props();

const children = $derived(__childrenProp ?? snippets?.children);

const sources = getContext('maplibre:sources');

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

setContext('maplibre:source', {
  get id() {
    return id;
  }
});

let __rozieWatchInitial_0 = true;
$effect(() => { const __watchVal = (() => sources)(); untrack(() => { if (__rozieWatchInitial_0) { __rozieWatchInitial_0 = false; return; } ((live: any) => {
  if (didRegister || live == null) return;
  reg = live;
  didRegister = true;
  registeredId = id;
  reg.register(id, {
    id: id,
    spec: spec
  });
})(__watchVal); }); });
let __rozieWatchInitial_1 = true;
$effect(() => { const __watchVal = (() => id)(); untrack(() => { if (__rozieWatchInitial_1) { __rozieWatchInitial_1 = false; return; } ((next: any) => {
  if (!reg || registeredId == null || next === registeredId) return;
  reg.unregister(registeredId);
  registeredId = next;
  reg.register(next, {
    id: next,
    spec: spec
  });
})(__watchVal); }); });
let __rozieWatchInitial_2 = true;
$effect(() => { const __watchVal = (() => spec)(); untrack(() => { if (__rozieWatchInitial_2) { __rozieWatchInitial_2 = false; return; } ((v: any) => {
  if (reg && registeredId != null) reg.update(registeredId, {
    id: registeredId,
    spec: v
  });
})(__watchVal); }); });

onMount(() => {
  // register this source's spec into the parent registry; the parent's
  // applyLayers() reconcile (style-load gated) picks it up via its registry watch.
  // On Lit the injected sources registry may still be undefined here (async
  // context, REQ-30) — the $onUpdate below registers once it resolves.
  if (reg && !didRegister) {
    didRegister = true;
    registeredId = id;
    reg.register(id, {
      id: id,
      spec: spec
    });
  }
  // unregister on unmount so the parent reaps this source (its layers first).
  return () => {
    if (reg && registeredId != null) reg.unregister(registeredId);
    registeredId = null;
  };
});
</script>

{@render children?.()}
