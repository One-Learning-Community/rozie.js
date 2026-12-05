import type { ReactNode } from 'react';

// Typed public surface: the style-spec types of maplibre-gl, indexed rather than
// hand-rolled. Nothing is exported from here (the family types live in MapLibre.rozie,
// whose barrel carries them), so the six leaf barrels cannot hit a duplicate-export
// collision.
import type { FilterSpecification, LayerSpecification } from 'maplibre-gl';

export interface LayerProps {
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

declare function Layer(props: LayerProps): JSX.Element;
export default Layer;
