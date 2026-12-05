// Ambient stubs for the vanilla-JS engine modules that the engine-wrapper
// example `<script>` blocks import (TipTap → `@tiptap/*`, Uppy → `@uppy/*`,
// SortableList → `sortablejs`, Flatpickr → `flatpickr`).
//
// This gate verifies that ROZIE'S EMITTED component scaffolding type-checks —
// not that the engine libraries are correctly typed — so most engine modules
// resolve to `any` here. That keeps the gate dependency-free: no need to
// install @tiptap/core, … into every per-target typecheck workspace just to
// exercise the engine-wrapper emit path.
// @tiptap/core is a block, not a shorthand module: TipTap's `<types>` imports
// `Editor` as a TYPE (the `ready` payload), and a shorthand ambient module's
// names cannot be used as types (TS2709). Every name stays `any`.
declare module '@tiptap/core' {
  export const Editor: any;
  export type Editor = any;
  export const Node: any;
  export type Node = any;
  export const Extension: any;
}
declare module '@tiptap/extensions';
declare module '@tiptap/extension-bubble-menu';
declare module '@tiptap/extension-floating-menu';
declare module '@tiptap/extension-image';
declare module '@tiptap/extension-character-count';
declare module '@tiptap/starter-kit';
declare module 'flatpickr';
declare module '@uppy/core';
declare module '@uppy/xhr-upload';
// MapLibre (Phase 35). The MapLibre.rozie wrapper does `import maplibregl from
// 'maplibre-gl'` and constructs `new maplibregl.Map(...)` / `.Marker(...)` /
// `.Popup(...)` / `.NavigationControl(...)` etc. Its `<types>` block (typed-surface
// quick 261205-jx6) also `import type`s engine types, which a shorthand
// `declare module` cannot supply as TYPES ("Cannot use namespace 'X' as a type",
// TS2709), so the default export and each imported name resolve to the loose type
// here. This gate verifies the emitted scaffolding type-checks, not that
// maplibre-gl is correctly typed; the typed-surface consumer test
// (maplibre-typed-surface.test.ts) resolves the REAL maplibre-gl types instead.
declare module 'maplibre-gl' {
  const maplibregl: any;
  export default maplibregl;
  export type AnimationOptions = any;
  export type ControlPosition = any;
  export type EaseToOptions = any;
  export type FilterSpecification = any;
  export type FitBoundsOptions = any;
  export type FlyToOptions = any;
  export type JumpToOptions = any;
  export type LayerSpecification = any;
  export type LngLat = any;
  export type LngLatBounds = any;
  export type LngLatBoundsLike = any;
  export type LngLatLike = any;
  export type MapGeoJSONFeature = any;
  export type MapEventType = any;
  export type MapLibreMap = any;
  export type MapOptions = any;
  export type MarkerOptions = any;
  export type NavigationControlOptions = any;
  export type GeolocateControlOptions = any;
  export type ScaleControlOptions = any;
  export type FullscreenControlOptions = any;
  export type AttributionControlOptions = any;
  export type Point = any;
  export type PointLike = any;
  export type PopupOptions = any;
  export type QueryRenderedFeaturesOptions = any;
  export type SourceSpecification = any;
  export type StyleSpecification = any;
}

// `@floating-ui/dom` — imported by the Phase 61 Plan 04 collision fixture
// (`AngularDataReserved.rozie`) to exercise the import-binding-vs-prop alias
// (`import { offset } from '@floating-ui/dom'` colliding with a prop `offset`).
// The gate verifies the emitted scaffolding type-checks, not floating-ui's
// types, so the named exports resolve to `any`.
declare module '@floating-ui/dom';

// `sortablejs` is declared with a minimal REAL shape (not bare `any`) because
// the typed engine-wrapper fixture `examples/typed/SortableList.rozie` annotates
// its engine instance `let instance: SortableJS | null = null` and
// `examples/typed/TypedCard.rozie` does `import type { Options } from
// 'sortablejs'`. A bare `declare module 'sortablejs';` makes the default import
// a value-only binding that cannot be used as a type (TS2709). The default
// export is therefore a class — usable as BOTH a constructor value and a type —
// with permissive `any` members so the UNTYPED `SortableList` example (whose
// emitted instance is typed `any`) still type-checks unchanged.
declare module 'sortablejs' {
  export interface Options {
    [key: string]: any;
  }
  // `SortableEvent` is imported (type-only) by the @rozie-ui/sortable-list
  // package's internal `useSortableJS` helper, staged into the tmp dir for the
  // SortableList engine-wrapper case.
  export interface SortableEvent {
    [key: string]: any;
  }
  export default class Sortable {
    constructor(el: any, options?: Options);
    destroy(): void;
    option(name: any, value?: any): any;
  }
}
