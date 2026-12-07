import { useContext, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { rozieContext } from '@rozie/runtime-react';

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
  children?: ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

export default function Source(_props: SourceProps): JSX.Element {
  const sources = useContext(rozieContext("maplibre:sources"));
  const __ctx_maplibre_source = rozieContext("maplibre:source");
  const props: Omit<SourceProps, 'spec'> & { spec: (SourceSpecification) | undefined } = {
    ..._props,
    spec: _props.spec ?? undefined,
  };
  const attrs: Record<string, unknown> = (() => {
    const { id, spec, children, slots, ...rest } = _props as SourceProps & Record<string, unknown>;
    void id; void spec; void children; void slots;
    return rest;
  })();
  const reg = useRef<any>(null);
  const didRegister = useRef(false);
  const registeredId = useRef<any>(null);
  const _idRef = useRef(props.id);
  _idRef.current = props.id;
  const _specRef = useRef(props.spec);
  _specRef.current = props.spec;
  const _watch0Seen = useRef<unknown[] | null>(null);
  const _watch1Seen = useRef<unknown[] | null>(null);
  const _watch2Seen = useRef<unknown[] | null>(null);

  reg.current = sources;

  // idempotency flag so the $onMount register and the late-context $onUpdate path
  // (Lit async, REQ-30) never double-register the source.

  // The id this source is CURRENTLY registered under (module-scope null-let; see `reg`).
  // An `id` change must unregister the OLD id and register the NEW one; teardown
  // unregisters this tracked id, never `$props.id`.

  useEffect(() => {
    // register this source's spec into the parent registry; the parent's
    // applyLayers() reconcile (style-load gated) picks it up via its registry watch.
    // On Lit the injected sources registry may still be undefined here (async
    // context, REQ-30) — the $onUpdate below registers once it resolves.
    if (reg.current && !didRegister.current) {
      didRegister.current = true;
      registeredId.current = _idRef.current;
      reg.current.register(_idRef.current, {
        id: _idRef.current,
        spec: _specRef.current
      });
    }
    // unregister on unmount so the parent reaps this source (its layers first).
    return () => {
      if (reg.current && registeredId.current != null) reg.current.unregister(registeredId.current);
      registeredId.current = null;
    };
  }, []);
  useEffect(() => {
    const _watch0Cur = [sources];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    const live = sources;
    if (didRegister.current || live == null) return;
    reg.current = live;
    didRegister.current = true;
    registeredId.current = props.id;
    reg.current.register(props.id, {
      id: props.id,
      spec: props.spec
    });
  }, [sources]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch1Cur = [props.id];
    const _watch1Prev = _watch1Seen.current;
    _watch1Seen.current = _watch1Cur;
    if (_watch1Prev === null || _watch1Cur.every((_v, _i) => Object.is(_v, _watch1Prev[_i]))) return;
    const next = props.id;
    if (!reg.current || registeredId.current == null || next === registeredId.current) return;
    reg.current.unregister(registeredId.current);
    registeredId.current = next;
    reg.current.register(next, {
      id: next,
      spec: props.spec
    });
  }, [props.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch2Cur = [props.spec];
    const _watch2Prev = _watch2Seen.current;
    _watch2Seen.current = _watch2Cur;
    if (_watch2Prev === null || _watch2Cur.every((_v, _i) => Object.is(_v, _watch2Prev[_i]))) return;
    const v = props.spec;
    if (reg.current && registeredId.current != null) reg.current.update(registeredId.current, {
      id: registeredId.current,
      spec: v
    });
  }, [props.spec]);

  return (
    <__ctx_maplibre_source.Provider value={{
  get id() {
    return props.id;
  }
}}>
    <>
    {(typeof (props.children ?? props.slots?.['']) === 'function' ? ((props.children ?? props.slots?.['']) as Function)() : (props.children ?? props.slots?.['']))}
    </>
    </__ctx_maplibre_source.Provider>
  );
}
