import { useCallback, useContext, useEffect, useRef } from 'react';
import { rozieContext } from '@rozie/runtime-react';

// Typed public surface: the style-spec types of maplibre-gl, indexed rather than
// hand-rolled. Nothing is exported from here (the family types live in MapLibre.rozie,
// whose barrel carries them), so the six leaf barrels cannot hit a duplicate-export
// collision.
import type { FilterSpecification, LayerSpecification } from 'maplibre-gl';

interface LayerProps {
  /**
   * The MapLibre layer id (required). Identifies the layer in the parent `<MapLibre>` registry and the underlying style. Changing it unregisters the old id (the old layer is removed) and registers the new one.
   * @example
   * <Layer id="circles" type="circle" paint={{ 'circle-radius': 5 }} />
   */
  id: string;
  /**
   * The `LayerSpecification.type` — `'circle'` / `'fill'` / `'line'` / `'symbol'` / `'raster'` / `'background'` / … A `'background'` layer needs no source; every other type requires a `source` (explicit or injected from a parent `<Source>`).
   */
  type?: LayerSpecification['type'];
  /**
   * The layer's `paint` properties (the `LayerSpecification.paint` object, e.g. `{ 'line-color': '#e11', 'line-width': 3 }`). Changes are reconciled via `setPaintProperty` with no remount.
   */
  paint?: LayerSpecification['paint'];
  /**
   * The layer's `layout` properties (the `LayerSpecification.layout` object, e.g. `{ 'line-cap': 'round' }`). Changes are reconciled via `setLayoutProperty` with no remount.
   */
  layout?: LayerSpecification['layout'];
  /**
   * Explicit source id for the flat shape (a background layer needs none, or a cross-source reference). When omitted inside a `<Source>`, the injected source context supplies the id automatically.
   */
  source?: string;
  /**
   * The layer inside a vector source to draw (the style spec's `'source-layer'`). Required for any layer on a `vector` source; ignored for GeoJSON.
   */
  sourceLayer?: string;
  /**
   * A style-spec filter expression (e.g. `['==', ['get', 'kind'], 'park']`). Applied when the layer is added and reconciled with `setFilter` on change; removing it clears the filter.
   */
  filter?: FilterSpecification;
  /**
   * The minimum zoom level at which the layer is drawn (`LayerSpecification.minzoom`). Reconciled with `setLayerZoomRange` on change.
   */
  minzoom?: number;
  /**
   * The maximum zoom level at which the layer is drawn (`LayerSpecification.maxzoom`). Reconciled with `setLayerZoomRange` on change.
   */
  maxzoom?: number;
  /**
   * Arbitrary layer `metadata` (`LayerSpecification.metadata`). Carried on the added layer; changing it re-adds the layer at the same position.
   */
  metadata?: unknown;
  /**
   * Insert this layer immediately **before** the layer with this id, controlling draw order (the `addLayer` `beforeId` argument). Omit to append on top. Changing it later moves the layer with `moveLayer`.
   */
  beforeId?: string;
}

export default function Layer(_props: LayerProps): JSX.Element {
  const srcCtx = useContext(rozieContext("maplibre:source")) ?? null;
  const layers = useContext(rozieContext("maplibre:layers"));
  const props: Omit<LayerProps, 'type' | 'paint' | 'layout' | 'source' | 'sourceLayer' | 'filter' | 'minzoom' | 'maxzoom' | 'metadata' | 'beforeId'> & { type: (LayerSpecification['type']) | undefined; paint: (LayerSpecification['paint']) | undefined; layout: (LayerSpecification['layout']) | undefined; source: (string) | undefined; sourceLayer: (string) | undefined; filter: (FilterSpecification) | undefined; minzoom: (number) | undefined; maxzoom: (number) | undefined; metadata: (unknown) | undefined; beforeId: (string) | undefined } = {
    ..._props,
    type: _props.type ?? undefined,
    paint: _props.paint ?? undefined,
    layout: _props.layout ?? undefined,
    source: _props.source ?? undefined,
    sourceLayer: _props.sourceLayer ?? undefined,
    filter: _props.filter ?? undefined,
    minzoom: _props.minzoom ?? undefined,
    maxzoom: _props.maxzoom ?? undefined,
    metadata: _props.metadata ?? undefined,
    beforeId: _props.beforeId ?? undefined,
  };
  const attrs: Record<string, unknown> = (() => {
    const { id, type, paint, layout, source, sourceLayer, filter, minzoom, maxzoom, metadata, beforeId, ...rest } = _props as LayerProps & Record<string, unknown>;
    void id; void type; void paint; void layout; void source; void sourceLayer; void filter; void minzoom; void maxzoom; void metadata; void beforeId;
    return rest;
  })();
  const reg = useRef<any>(null);
  const didRegister = useRef(false);
  const appliedSource = useRef<any>(null);
  const registeredId = useRef<any>(null);
  const ctx = useRef<any>(null);
  const _idRef = useRef(props.id);
  _idRef.current = props.id;
  const _watch0Seen = useRef<unknown[] | null>(null);
  const _watch1Seen = useRef<unknown[] | null>(null);
  const _watch2Seen = useRef<unknown[] | null>(null);
  const _watch3Seen = useRef<unknown[] | null>(null);
  const _watch4Seen = useRef<unknown[] | null>(null);
  const _watch5Seen = useRef<unknown[] | null>(null);
  const _watch6Seen = useRef<unknown[] | null>(null);
  const _watch7Seen = useRef<unknown[] | null>(null);
  const _watch8Seen = useRef<unknown[] | null>(null);
  const _watch9Seen = useRef<unknown[] | null>(null);
  const _watch10Seen = useRef<unknown[] | null>(null);

  reg.current = layers;
  ctx.current = srcCtx;

  // Effective source id: explicit prop wins, else the nearest <Source> ancestor id,
  // else undefined (a sourceless layer e.g. background). Reads the LIVE `ctx`/`srcCtx`
  // at CALL time so a late-resolving <Source> context (parent mounts AFTER this child
  // on React/Vue/Svelte/Angular; async on Lit) is picked up on re-register. `ctx` is
  // the `any` alias so the `.id` read type-checks on the strict bundled leaves.
  const resolveSource = useCallback(() => props.source ?? (ctx.current && ctx.current.id), [props.source, srcCtx]);
  // The last source id we registered with. A nested <Layer> may register on mount
  // (React/Vue/Svelte/Angular) BEFORE its <Source> parent has mounted, so its
  // injected source ctx is null and resolveSource() yields undefined — registering a
  // non-background layer with no source, which applyLayers can't add. When the source
  // ctx resolves we re-register with the now-correct source id (idempotent upsert in
  // the parent registry). null = not yet registered.
  const buildSpec = useCallback(() => ({
    id: props.id,
    type: props.type,
    paint: props.paint,
    layout: props.layout,
    source: resolveSource(),
    beforeId: props.beforeId,
    sourceLayer: props.sourceLayer,
    filter: props.filter,
    minzoom: props.minzoom,
    maxzoom: props.maxzoom,
    metadata: props.metadata
  }), [props.beforeId, props.filter, props.id, props.layout, props.maxzoom, props.metadata, props.minzoom, props.paint, props.sourceLayer, props.type, resolveSource]);
  // The id this layer is CURRENTLY registered under (module-scope null-let, same reason
  // as `reg`/`ctx` above). An `id` change must unregister the OLD id and register the
  // NEW one; teardown unregisters this tracked id, never `$props.id` (which has already
  // moved on by then).
  // React to spec-prop changes (lazy $watch — post-mount transitions). Every one
  // re-publishes the WHOLE spec through buildSpec(); the parent's reconcile diffs it.
  function republish() {
    if (reg.current && registeredId.current != null) reg.current.update(registeredId.current, buildSpec());
  }

  const _buildSpecRef = useRef(buildSpec);
  _buildSpecRef.current = buildSpec;
  const _resolveSourceRef = useRef(resolveSource);
  _resolveSourceRef.current = resolveSource;
  useEffect(() => {
    if (reg.current) {
      didRegister.current = true;
      appliedSource.current = _resolveSourceRef.current();
      registeredId.current = _idRef.current;
      reg.current.register(_idRef.current, _buildSpecRef.current());
    }
    return () => {
      if (reg.current && registeredId.current != null) reg.current.unregister(registeredId.current);
      registeredId.current = null;
    };
  }, []);
  useEffect(() => {
    const _watch0Cur = [props.id];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    const next = props.id;
    if (!reg.current || registeredId.current == null || next === registeredId.current) return;
    reg.current.unregister(registeredId.current);
    registeredId.current = next;
    appliedSource.current = resolveSource();
    reg.current.register(next, buildSpec());
  }, [props.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch1Cur = [resolveSource()];
    const _watch1Prev = _watch1Seen.current;
    _watch1Seen.current = _watch1Cur;
    if (_watch1Prev === null || _watch1Cur.every((_v, _i) => Object.is(_v, _watch1Prev[_i]))) return;
    const src = resolveSource();
    if (!reg.current || src == null || src === appliedSource.current) return;
    appliedSource.current = src;
    reg.current.update(props.id, buildSpec());
  }, [resolveSource]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch2Cur = [props.paint];
    const _watch2Prev = _watch2Seen.current;
    _watch2Seen.current = _watch2Cur;
    if (_watch2Prev === null || _watch2Cur.every((_v, _i) => Object.is(_v, _watch2Prev[_i]))) return;
    republish();
  }, [props.paint]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch3Cur = [props.layout];
    const _watch3Prev = _watch3Seen.current;
    _watch3Seen.current = _watch3Cur;
    if (_watch3Prev === null || _watch3Cur.every((_v, _i) => Object.is(_v, _watch3Prev[_i]))) return;
    republish();
  }, [props.layout]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch4Cur = [props.type];
    const _watch4Prev = _watch4Seen.current;
    _watch4Seen.current = _watch4Cur;
    if (_watch4Prev === null || _watch4Cur.every((_v, _i) => Object.is(_v, _watch4Prev[_i]))) return;
    republish();
  }, [props.type]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch5Cur = [props.beforeId];
    const _watch5Prev = _watch5Seen.current;
    _watch5Seen.current = _watch5Cur;
    if (_watch5Prev === null || _watch5Cur.every((_v, _i) => Object.is(_v, _watch5Prev[_i]))) return;
    republish();
  }, [props.beforeId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch6Cur = [props.sourceLayer];
    const _watch6Prev = _watch6Seen.current;
    _watch6Seen.current = _watch6Cur;
    if (_watch6Prev === null || _watch6Cur.every((_v, _i) => Object.is(_v, _watch6Prev[_i]))) return;
    republish();
  }, [props.sourceLayer]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch7Cur = [props.filter];
    const _watch7Prev = _watch7Seen.current;
    _watch7Seen.current = _watch7Cur;
    if (_watch7Prev === null || _watch7Cur.every((_v, _i) => Object.is(_v, _watch7Prev[_i]))) return;
    republish();
  }, [props.filter]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch8Cur = [props.minzoom];
    const _watch8Prev = _watch8Seen.current;
    _watch8Seen.current = _watch8Cur;
    if (_watch8Prev === null || _watch8Cur.every((_v, _i) => Object.is(_v, _watch8Prev[_i]))) return;
    republish();
  }, [props.minzoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch9Cur = [props.maxzoom];
    const _watch9Prev = _watch9Seen.current;
    _watch9Seen.current = _watch9Cur;
    if (_watch9Prev === null || _watch9Cur.every((_v, _i) => Object.is(_v, _watch9Prev[_i]))) return;
    republish();
  }, [props.maxzoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch10Cur = [props.metadata];
    const _watch10Prev = _watch10Seen.current;
    _watch10Seen.current = _watch10Cur;
    if (_watch10Prev === null || _watch10Cur.every((_v, _i) => Object.is(_v, _watch10Prev[_i]))) return;
    republish();
  }, [props.metadata]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    null
  );
}
