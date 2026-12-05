/**
 * MAPLIBRE-TYPED-SURFACE — the consumer-side gate for @rozie-ui/maplibre's typed
 * public surface (quick 261205-jx6, audit F13), modelled on
 * dialog-typed-surface.test.ts.
 *
 * `compile(MapLibre.rozie / Source.rozie / Layer.rozie)` for the target, then a
 * STRICT consumer sees:
 *   - `center` / `onCenterChange` typed as the `[lng, lat]` tuple `MapLibreLngLat`,
 *   - every event payload typed (`MapLibrePointerPayload`, `MapLibrePopupClosePayload`,
 *     `MapLibreMarkerDragendPayload`, `MapLibreErrorPayload`, the engine event types),
 *   - the 15 handle verbs typed with maplibre-gl's OWN option / return types,
 *   - the entry props (`markers`, `popups`, `sources`, `layers`, `controls`) typed,
 *   - the `marker` portal slot param typed.
 *
 * The maplibre-gl types are the REAL ones, resolved from the maplibre leaf's
 * node_modules (this suite's engine-modules.d.ts carries NO maplibre stub), so a
 * `fitBounds` negative naming `LngLatBoundsLike` proves the engine types are live.
 *
 * Negatives are `@ts-expect-error` (TS2578 if one stops erroring) AND a separate run
 * of each negative WITHOUT the directive pins the specific TS error, so a negative can
 * never pass vacuously. This file holds the React, Solid and Lit cases; the vue /
 * svelte / angular cases live in their own harness dirs.
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { compile } from '@rozie/core';
import { typecheckCompiled } from './strict-conformance.harness.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SRC_DIR = resolve(ROOT, 'packages/ui/maplibre/src');
const COMPONENTS = ['MapLibre', 'Source', 'Layer'] as const;
const SOURCES = Object.fromEntries(
  COMPONENTS.map((n) => [n, readFileSync(resolve(SRC_DIR, `${n}.rozie`), 'utf8')]),
) as Record<(typeof COMPONENTS)[number], string>;

/** Compile every component for `target`; flag any error diagnostic. */
function compiledFiles(target: 'react' | 'solid' | 'lit', ext: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of COMPONENTS) {
    const r = compile(SOURCES[n], { target, filename: `${n}.rozie`, sourceMap: false });
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    out[`${n}.${ext}`] = r.code;
  }
  return out;
}

const NO_RESOLUTION_ERRORS = /TS2304|TS2305|TS2307|TS2614|Cannot find name/;

/**
 * Errors the CONSUMER-facing files report (`Consumer.tsx`, the committed barrel
 * `index.ts`). This harness compiles the emitted component BODIES under strict flags
 * too, and the MapLibre family bodies are not strict-clean (the same class of residual
 * the leaf tsconfigs relax: a \`default: undefined\` prop merged into a non-optional
 * type, a null-returning slot stub). A strict consumer never sees those bodies (it
 * imports the declarations), so this gate counts consumer-file errors only. The body
 * residual is recorded as EMITTER-BACKLOG in the quick 261205-jx6 notes, not hidden.
 */
const CONSUMER_FILES = new Set(['Consumer.tsx', 'Consumer.ts', 'index.ts']);
function consumerErrors(inv: Record<string, Record<string, number>>): number {
  return Object.entries(inv)
    .filter(([file]) => CONSUMER_FILES.has(file))
    .reduce((sum, [, codes]) => sum + Object.values(codes).reduce((a, n) => a + n, 0), 0);
}
/** A pinned message that must be reported ON a consumer line (never from a component body). */
const onConsumer = (code: string, message: string) =>
  new RegExp(`Consumer\\.tsx?\\(\\d+,\\d+\\): error ${code}: ${message}`);

// ─── React ──────────────────────────────────────────────────────────────────
const REACT_PRELUDE = `import { useRef } from 'react';
import MapLibre, { type MapLibreHandle, type MapLibreLngLat, type MapLibrePointerPayload, type MapLibrePopupClosePayload, type MapLibreMarkerDragendPayload, type MapLibreErrorPayload, type MapLibreMarkerEntry, type MapLibrePopupEntry, type MapLibreSourceEntry, type MapLibreLayerEntry, type MapLibreControl } from './MapLibre';
import Source from './Source';
import Layer from './Layer';
const h = useRef<MapLibreHandle>(null);
`;
const REACT_OK = `${REACT_PRELUDE}
h.current?.fitBounds([[0, 0], [1, 1]], { padding: 10 });
h.current?.flyTo({ center: [1, 2], zoom: 3 });
h.current?.zoomIn({ duration: 0 });
const c: MapLibreLngLat | null | undefined = h.current?.getCenter();
const z: number | null | undefined = h.current?.getZoom();
const pr = h.current?.project([1, 2]);
void c; void z; void pr;
export const ok = (
  <MapLibre
    ref={h}
    center={[0, 0]}
    onCenterChange={(next) => { const t: MapLibreLngLat = next; const lng: number = next[0]; void t; void lng; }}
    onMapClick={(p) => { const q: MapLibrePointerPayload = p; const x: number | undefined = p.point?.x; void q; void x; }}
    onPopupClose={(p) => { const q: MapLibrePopupClosePayload = p; const i: number = p.index; void q; void i; }}
    onMarkerDragend={(p) => { const q: MapLibreMarkerDragendPayload = p; const lng: number = p.lngLat.lng; void q; void lng; }}
    onError={(p) => { const q: MapLibreErrorPayload = p; void q; }}
    onLoad={(e) => { const t: string = e.type; void t; }}
    markers={[{ lng: 1, lat: 2, id: 'a', label: 'extra field rides the index signature' }] satisfies MapLibreMarkerEntry[]}
    popups={[{ lng: 1, lat: 2, closeButton: false }] satisfies MapLibrePopupEntry[]}
    sources={[{ id: 's', spec: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }] satisfies MapLibreSourceEntry[]}
    layers={[{ id: 'l', type: 'circle', source: 's' }] satisfies MapLibreLayerEntry[]}
    controls={['navigation', { type: 'scale', position: 'bottom-left' }] satisfies MapLibreControl[]}
    renderMarker={({ marker, index }) => { const lng: number = marker.lng; const i: number = index; void lng; void i; return null; }}
  />
);
export const okChildren = (
  <MapLibre>
    <Source id="s" spec={{ type: 'geojson', data: { type: 'FeatureCollection', features: [] } }}>
      <Layer id="c" type="circle" paint={{ 'circle-radius': 5 }} filter={['==', ['get', 'k'], 'v']} />
    </Source>
  </MapLibre>
);
`;
const REACT_NEG = {
  modelRead: { line: `export const bad = <MapLibre onCenterChange={(n) => { const s: string = n; void s; }} />;`, match: onConsumer('TS2322', "Type 'MapLibreLngLat' is not assignable to type 'string'") },
  payloadProp: { line: `export const bad = <MapLibre onMapClick={(p) => p.nope} />;`, match: onConsumer('TS2339', "Property 'nope' does not exist on type 'MapLibrePointerPayload'") },
  popupIndex: { line: `export const bad = <MapLibre onPopupClose={(p) => { const s: string = p.index; void s; }} />;`, match: onConsumer('TS2322', "Type 'number' is not assignable to type 'string'") },
  verbArgs: { line: `h.current?.getZoom(1);`, match: onConsumer('TS2554', 'Expected 0 arguments, but got 1') },
  verbResult: { line: `const badRes: string | null | undefined = h.current?.getZoom();\nvoid badRes;`, match: onConsumer('TS2322', "Type 'number \\| null \\| undefined' is not assignable to type 'string \\| null \\| undefined'") },
  threeElementCenter: { line: `export const bad = <MapLibre center={[0, 0, 0]} />;`, match: onConsumer('TS2322', "Type 'number' is not assignable to type 'undefined'") },
  arrayCenter: { line: `export const bad = <MapLibre center={[1, 2].map((n) => n)} />;`, match: onConsumer('TS2322', "Type 'number\\[\\]' is not assignable to type 'MapLibreLngLat'") },
  unknownControl: { line: `export const bad = <MapLibre controls={['nope']} />;`, match: onConsumer('TS2322', "Type '\"nope\"' is not assignable to type 'MapLibreControl'") },
  fitBoundsString: { line: `h.current?.fitBounds('nope');`, match: onConsumer('TS2345', "Argument of type 'string' is not assignable to parameter of type 'LngLatBoundsLike'") },
  markerString: { line: `export const bad = <MapLibre renderMarker={({ marker }) => { marker.lng.toUpperCase(); return null; }} />;`, match: onConsumer('TS2339', "Property 'toUpperCase' does not exist on type 'number'") },
  layerType: { line: `export const bad = <Layer id="x" type="nope" />;`, match: onConsumer('TS2322', "Type '\"nope\"' is not assignable to type") },
  sourceSpec: { line: `export const bad = <Source id="s" spec={{ type: 'nope' }} />;`, match: onConsumer('TS2322', "Type '\"nope\"' is not assignable to type") },
};

// ─── Solid ──────────────────────────────────────────────────────────────────
const SOLID_PRELUDE = `import MapLibre, { type MapLibreHandle, type MapLibreLngLat, type MapLibrePointerPayload, type MapLibrePopupClosePayload, type MapLibreMarkerDragendPayload, type MapLibreErrorPayload, type MapLibreMarkerEntry, type MapLibrePopupEntry, type MapLibreSourceEntry, type MapLibreLayerEntry, type MapLibreControl } from './MapLibre';
import Source from './Source';
import Layer from './Layer';
let h: MapLibreHandle | undefined;
`;
const SOLID_OK = `${SOLID_PRELUDE}
h?.fitBounds([[0, 0], [1, 1]], { padding: 10 });
h?.flyTo({ center: [1, 2], zoom: 3 });
h?.zoomIn({ duration: 0 });
const c: MapLibreLngLat | null | undefined = h?.getCenter();
const z: number | null | undefined = h?.getZoom();
const pr = h?.project([1, 2]);
void c; void z; void pr;
export const ok = (
  <MapLibre
    ref={(x) => { h = x; }}
    center={[0, 0]}
    onCenterChange={(next) => { const t: MapLibreLngLat = next; const lng: number = next[0]; void t; void lng; }}
    onMapClick={(p) => { const q: MapLibrePointerPayload = p; const x: number | undefined = p.point?.x; void q; void x; }}
    onPopupClose={(p) => { const q: MapLibrePopupClosePayload = p; const i: number = p.index; void q; void i; }}
    onMarkerDragend={(p) => { const q: MapLibreMarkerDragendPayload = p; const lng: number = p.lngLat.lng; void q; void lng; }}
    onError={(p) => { const q: MapLibreErrorPayload = p; void q; }}
    onLoad={(e) => { const t: string = e.type; void t; }}
    markers={[{ lng: 1, lat: 2, id: 'a', label: 'extra field rides the index signature' }] satisfies MapLibreMarkerEntry[]}
    popups={[{ lng: 1, lat: 2, closeButton: false }] satisfies MapLibrePopupEntry[]}
    sources={[{ id: 's', spec: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }] satisfies MapLibreSourceEntry[]}
    layers={[{ id: 'l', type: 'circle', source: 's' }] satisfies MapLibreLayerEntry[]}
    controls={['navigation', { type: 'scale', position: 'bottom-left' }] satisfies MapLibreControl[]}
    markerSlot={(ctx) => { const lng: number = ctx().marker.lng; const i: number = ctx().index; void lng; void i; return null; }}
  />
);
export const okChildren = (
  <MapLibre>
    <Source id="s" spec={{ type: 'geojson', data: { type: 'FeatureCollection', features: [] } }}>
      <Layer id="c" type="circle" paint={{ 'circle-radius': 5 }} filter={['==', ['get', 'k'], 'v']} />
    </Source>
  </MapLibre>
);
`;
const SOLID_NEG = {
  ...REACT_NEG,
  verbArgs: { line: `h?.getZoom(1);`, match: onConsumer('TS2554', 'Expected 0 arguments, but got 1') },
  verbResult: { line: `const badRes: string | null | undefined = h?.getZoom();\nvoid badRes;`, match: onConsumer('TS2322', "Type 'number \\| null \\| undefined' is not assignable to type 'string \\| null \\| undefined'") },
  fitBoundsString: { line: `h?.fitBounds('nope');`, match: onConsumer('TS2345', "Argument of type 'string' is not assignable to parameter of type 'LngLatBoundsLike'") },
  markerString: { line: `export const bad = <MapLibre markerSlot={(ctx) => { ctx().marker.lng.toUpperCase(); return null; }} />;`, match: onConsumer('TS2339', "Property 'toUpperCase' does not exist on type 'number'") },
};

// ─── Lit ────────────────────────────────────────────────────────────────────
const LIT_PRELUDE = `import MapLibre, { type MapLibreLngLat, type MapLibrePointerPayload, type MapLibrePopupClosePayload, type MapLibreMarkerDragendPayload, type MapLibreErrorPayload, type MapLibreMarkerEntry, type MapLibrePopupEntry, type MapLibreSourceEntry, type MapLibreLayerEntry, type MapLibreControl } from './MapLibre';
import Source from './Source';
import Layer from './Layer';
declare const el: MapLibre;
declare const lyr: Layer;
declare const src: Source;
`;
const LIT_OK = `${LIT_PRELUDE}
el.fitBounds([[0, 0], [1, 1]], { padding: 10 });
el.flyTo({ center: [1, 2], zoom: 3 });
el.zoomIn({ duration: 0 });
const c: MapLibreLngLat | null = el.getCenter();
const z: number | null = el.getZoom();
const pr = el.project([1, 2]);
void c; void z; void pr;
el.addEventListener('center-change', (e) => { const t: MapLibreLngLat = e.detail; const lng: number = e.detail[0]; void t; void lng; });
el.addEventListener('map-click', (e) => { const q: MapLibrePointerPayload = e.detail; const x: number | undefined = e.detail.point?.x; void q; void x; });
el.addEventListener('popup-close', (e) => { const q: MapLibrePopupClosePayload = e.detail; const i: number = e.detail.index; void q; void i; });
el.addEventListener('marker-dragend', (e) => { const q: MapLibreMarkerDragendPayload = e.detail; const lng: number = e.detail.lngLat.lng; void q; void lng; });
el.addEventListener('error', (e) => { const q: MapLibreErrorPayload = e.detail; void q; });
el.addEventListener('load', (e) => { const t: string = e.detail.type; void t; });
el.addEventListener('click', (e) => e.clientX.toFixed());
el.center = [0, 0];
el.markers = [{ lng: 1, lat: 2, id: 'a', label: 'extra field rides the index signature' }] satisfies MapLibreMarkerEntry[];
el.popups = [{ lng: 1, lat: 2, closeButton: false }] satisfies MapLibrePopupEntry[];
el.sources = [{ id: 's', spec: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }] satisfies MapLibreSourceEntry[];
el.layers = [{ id: 'l', type: 'circle', source: 's' }] satisfies MapLibreLayerEntry[];
el.controls = ['navigation', { type: 'scale', position: 'bottom-left' }] satisfies MapLibreControl[];
el.marker = ({ marker, index }) => { const lng: number = marker.lng; const i: number = index; void lng; void i; return null; };
src.spec = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
lyr.type = 'circle';
lyr.paint = { 'circle-radius': 5 };
lyr.filter = ['==', ['get', 'k'], 'v'];
`;
const LIT_NEG = {
  modelRead: { line: `el.addEventListener('center-change', (e) => { const s: string = e.detail; void s; });`, match: onConsumer('TS2322', "Type 'MapLibreLngLat' is not assignable to type 'string'") },
  payloadProp: { line: `el.addEventListener('map-click', (e) => e.detail.nope);`, match: onConsumer('TS2339', "Property 'nope' does not exist on type 'MapLibrePointerPayload'") },
  popupIndex: { line: `el.addEventListener('popup-close', (e) => { const s: string = e.detail.index; void s; });`, match: onConsumer('TS2322', "Type 'number' is not assignable to type 'string'") },
  verbArgs: { line: `el.getZoom(1);`, match: onConsumer('TS2554', 'Expected 0 arguments, but got 1') },
  verbResult: { line: `const badRes: string | null = el.getZoom();\nvoid badRes;`, match: onConsumer('TS2322', "Type 'number \\| null' is not assignable to type 'string \\| null'") },
  threeElementCenter: { line: `el.center = [0, 0, 0];`, match: onConsumer('TS2322', "Type '\\[number, number, number\\]' is not assignable to type 'MapLibreLngLat'") },
  arrayCenter: { line: `el.center = [1, 2].map((n) => n);`, match: onConsumer('TS2322', "Type 'number\\[\\]' is not assignable to type 'MapLibreLngLat'") },
  unknownControl: { line: `el.controls = ['nope'];`, match: onConsumer('TS2322', "Type '\"nope\"' is not assignable to type 'MapLibreControl'") },
  fitBoundsString: { line: `el.fitBounds('nope');`, match: onConsumer('TS2345', "Argument of type 'string' is not assignable to parameter of type 'LngLatBoundsLike'") },
  markerString: { line: `el.marker = ({ marker }) => { marker.lng.toUpperCase(); return null; };`, match: onConsumer('TS2339', "Property 'toUpperCase' does not exist on type 'number'") },
  layerType: { line: `lyr.type = 'nope';`, match: onConsumer('TS2322', "Type '\"nope\"' is not assignable to type") },
  sourceSpec: { line: `src.spec = { type: 'nope' };`, match: onConsumer('TS2322', "Type '\"nope\"' is not assignable to type") },
};

/** Mark a negative statement with @ts-expect-error (all negatives are top-level statements). */
const expectErr = (line: string) => `// @ts-expect-error — negative\n${line}`;

const CASES = [
  { target: 'react' as const, ext: 'tsx', consumer: 'Consumer.tsx', nm: 'packages/ui/maplibre/packages/react', ok: REACT_OK, neg: REACT_NEG },
  { target: 'solid' as const, ext: 'tsx', consumer: 'Consumer.tsx', nm: 'packages/ui/maplibre/packages/solid', ok: SOLID_OK, neg: SOLID_NEG },
  { target: 'lit' as const, ext: 'ts', consumer: 'Consumer.ts', nm: 'packages/ui/maplibre/packages/lit', ok: LIT_OK, neg: LIT_NEG },
];

describe('MAPLIBRE-TYPED-SURFACE — typed props, event payloads, handle, slot params (react / solid / lit)', () => {
  for (const c of CASES) {
    describe(c.target, () => {
      const files = compiledFiles(c.target, c.ext);
      const run = (consumerSrc: string) =>
        typecheckCompiled({
          target: c.target,
          files: { ...files, [c.consumer]: consumerSrc },
          nodeModulesFrom: c.nm,
        });

      it('strict consumer with @ts-expect-error negatives is clean', () => {
        const withNegs =
          c.ok +
          '\n' +
          Object.values(c.neg)
            .map((n, i) => expectErr(n.line).replace(/\bbad\b/, `bad${i}`).replace(/\bbadRes\b/g, `badRes${i}`))
            .join('\n') +
          '\n';
        const { raw, inventory } = run(withNegs);
        expect(consumerErrors(inventory), raw).toBe(0);
      });

      for (const [name, neg] of Object.entries(c.neg)) {
        it(`negative (${name}) fails for the right reason when the directive is removed`, () => {
          const { raw, inventory } = run(`${c.ok}\n${neg.line.replace(/\bbad\b/, 'badX')}\n`);
          expect(consumerErrors(inventory)).toBeGreaterThan(0);
          expect(raw).toMatch(neg.match);
          expect(raw).not.toMatch(NO_RESOLUTION_ERRORS);
        });
      }
    });
  }
});

/**
 * Barrel parity: the package entry (`src/index.ts`, the committed leaf barrel) must
 * let a consumer name every public type — the handle, each `MapLibre*` family type and
 * a sample of the re-exported maplibre-gl types.
 */
describe('MAPLIBRE-TYPED-SURFACE — leaf barrel re-exports the public types', () => {
  const FAMILY = 'MapLibreLngLat, MapLibreLngLatLiteral, MapLibrePointerPayload, MapLibrePopupClosePayload, MapLibreMarkerDragendPayload, MapLibreReconcileError, MapLibreErrorPayload, MapLibreMarkerEntry, MapLibrePopupEntry, MapLibreSourceEntry, MapLibreLayerEntry, MapLibreControlType, MapLibreControl, MapLibreStyle';
  const ENGINE = 'LayerSpecification, StyleSpecification, LngLatLike, SourceSpecification, FitBoundsOptions';
  const BARREL_CONSUMERS = {
    react: `import { MapLibre, Source, Layer, type MapLibreHandle, type ${FAMILY.split(', ').join(', type ')}, type ${ENGINE.split(', ').join(', type ')} } from './index';
declare const h: MapLibreHandle;
h.resize();
const style: StyleSpecification = { version: 8, sources: {}, layers: [] };
const ll: LngLatLike = [1, 2];
const tup: MapLibreLngLat = [1, 2];
const lyr: LayerSpecification = { id: 'l', type: 'background' };
const src: SourceSpecification = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
const fo: FitBoundsOptions = { padding: 4 };
const names: unknown[] = [MapLibre, Source, Layer];
const fam: Array<MapLibreLngLatLiteral | MapLibrePointerPayload | MapLibrePopupClosePayload | MapLibreMarkerDragendPayload | MapLibreReconcileError | MapLibreErrorPayload | MapLibreMarkerEntry | MapLibrePopupEntry | MapLibreSourceEntry | MapLibreLayerEntry | MapLibreControlType | MapLibreControl | MapLibreStyle | undefined> = [];
void style; void ll; void tup; void lyr; void src; void fo; void names; void fam;
`,
    solid: `import { MapLibre, Source, Layer, type MapLibreHandle, type ${FAMILY.split(', ').join(', type ')}, type ${ENGINE.split(', ').join(', type ')} } from './index';
declare const h: MapLibreHandle;
h.resize();
const style: StyleSpecification = { version: 8, sources: {}, layers: [] };
const ll: LngLatLike = [1, 2];
const tup: MapLibreLngLat = [1, 2];
const lyr: LayerSpecification = { id: 'l', type: 'background' };
const src: SourceSpecification = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
const fo: FitBoundsOptions = { padding: 4 };
const names: unknown[] = [MapLibre, Source, Layer];
const fam: Array<MapLibreLngLatLiteral | MapLibrePointerPayload | MapLibrePopupClosePayload | MapLibreMarkerDragendPayload | MapLibreReconcileError | MapLibreErrorPayload | MapLibreMarkerEntry | MapLibrePopupEntry | MapLibreSourceEntry | MapLibreLayerEntry | MapLibreControlType | MapLibreControl | MapLibreStyle | undefined> = [];
void style; void ll; void tup; void lyr; void src; void fo; void names; void fam;
`,
    lit: `import { MapLibre, Source, Layer, type RozieMapLibreEventMap, type ${FAMILY.split(', ').join(', type ')}, type ${ENGINE.split(', ').join(', type ')} } from './index';
const ev: RozieMapLibreEventMap['map-click'] = new CustomEvent('map-click', { detail: { lngLat: null, point: null, features: [], originalEvent: new MouseEvent('click') } });
const p: MapLibrePointerPayload = ev.detail;
declare const el: MapLibre;
el.resize();
const style: StyleSpecification = { version: 8, sources: {}, layers: [] };
const ll: LngLatLike = [1, 2];
const tup: MapLibreLngLat = [1, 2];
const lyr: LayerSpecification = { id: 'l', type: 'background' };
const src: SourceSpecification = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
const fo: FitBoundsOptions = { padding: 4 };
const names: unknown[] = [MapLibre, Source, Layer];
const fam: Array<MapLibreLngLatLiteral | MapLibrePopupClosePayload | MapLibreMarkerDragendPayload | MapLibreReconcileError | MapLibreErrorPayload | MapLibreMarkerEntry | MapLibrePopupEntry | MapLibreSourceEntry | MapLibreLayerEntry | MapLibreControlType | MapLibreControl | MapLibreStyle | undefined> = [];
void p; void style; void ll; void tup; void lyr; void src; void fo; void names; void fam;
`,
  } as const;
  for (const c of CASES) {
    it(`${c.target}: public types importable from the barrel`, () => {
      const index = readFileSync(resolve(ROOT, c.nm, 'src/index.ts'), 'utf8');
      const { raw, inventory } = typecheckCompiled({
        target: c.target,
        files: { ...compiledFiles(c.target, c.ext), 'index.ts': index, [c.consumer]: BARREL_CONSUMERS[c.target] },
        nodeModulesFrom: c.nm,
      });
      expect(consumerErrors(inventory), raw).toBe(0);
    });
  }
});
