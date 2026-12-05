/**
 * VUE-MAPLIBRE-TYPED-SURFACE — the Vue half of the consumer-side typed-surface gate
 * for @rozie-ui/maplibre (quick 261205-jx6, audit F13). vue-tsc-checks
 * compile(MapLibre / Source / Layer .rozie) through the leaf's committed barrel
 * (`src/index.ts`) under the strict consumer tsconfig:
 *   - `v-model:center` is the `[lng, lat]` tuple `MapLibreLngLat`,
 *   - `@map-click` / `@popup-close` / `@marker-dragend` / `@error` / `@load` payloads
 *     are typed,
 *   - the `marker` portal-slot params are typed,
 *   - the 15 handle verbs are typed with maplibre-gl's own option types,
 *   - `<Layer>` / `<Source>` props are maplibre-gl's style-spec types,
 *   - the `MapLibre*` family types + `MapLibreHandle` + the re-exported engine types
 *     are importable from the package entry.
 *
 * `maplibre-gl` resolves to the REAL engine types (path-mapped to the maplibre Vue
 * leaf's node_modules; this suite's engine-modules.d.ts stub is NOT copied), so a
 * `fitBounds` negative naming `LngLatBoundsLike` proves the engine types are live.
 * Negatives are pinned to the specific vue-tsc message (no vacuous passes).
 *
 * Only diagnostics reported ON the consumer files (`Consumer.vue`, the committed barrel
 * `index.ts`) count. This harness compiles the emitted component BODIES under the strict
 * consumer flags too, and MapLibre's body is not `noImplicitAny`-clean (the id->spec
 * registries are `ref({})`, indexed by an `any` id in `unregister`). A strict consumer
 * never sees the body (it imports the declarations), so the body residual is recorded in
 * the quick 261205-jx6 notes rather than counted here or hidden.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, symlinkSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const LEAF = resolve(ROOT, 'packages/ui/maplibre/packages/vue');
const SRC_DIR = resolve(ROOT, 'packages/ui/maplibre/src');
const COMPONENTS = ['MapLibre', 'Source', 'Layer'] as const;
const BARREL = readFileSync(resolve(LEAF, 'src/index.ts'), 'utf8');

const FAMILY =
  'MapLibreLngLat, MapLibreLngLatLiteral, MapLibrePointerPayload, MapLibrePopupClosePayload, MapLibreMarkerDragendPayload, MapLibreReconcileError, MapLibreErrorPayload, MapLibreMarkerEntry, MapLibrePopupEntry, MapLibreSourceEntry, MapLibreLayerEntry, MapLibreControlType, MapLibreControl, MapLibreStyle';
const ENGINE = 'LayerSpecification, StyleSpecification, LngLatLike, SourceSpecification, FitBoundsOptions';
const typeImports = (names: string) => names.split(', ').map((n) => `type ${n}`).join(', ');

const IMPORTS = `import { ref } from 'vue';
import { MapLibre, Source, Layer, type MapLibreHandle, ${typeImports(FAMILY)}, ${typeImports(ENGINE)} } from './index';`;

const OK = `<script setup lang="ts">
${IMPORTS}
const h = ref<MapLibreHandle | null>(null);
h.value?.fitBounds([[0, 0], [1, 1]], { padding: 10 });
h.value?.flyTo({ center: [1, 2], zoom: 3 });
h.value?.zoomIn({ duration: 0 });
const c: MapLibreLngLat | null | undefined = h.value?.getCenter();
const z: number | null | undefined = h.value?.getZoom();
const pr = h.value?.project([1, 2]);
void c; void z; void pr;
const center = ref<MapLibreLngLat>([0, 0]);
const markers: MapLibreMarkerEntry[] = [{ lng: 1, lat: 2, id: 'a', label: 'extra field rides the index signature' }];
const popups: MapLibrePopupEntry[] = [{ lng: 1, lat: 2, closeButton: false }];
const sources: MapLibreSourceEntry[] = [{ id: 's', spec: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }];
const layers: MapLibreLayerEntry[] = [{ id: 'l', type: 'circle', source: 's' }];
const controls: MapLibreControl[] = ['navigation', { type: 'scale', position: 'bottom-left' }];
const onClick = (p: MapLibrePointerPayload) => { const x: number | undefined = p.point?.x; void x; };
</script>
<template>
  <MapLibre
    ref="h"
    v-model:center="center"
    :markers="markers"
    :popups="popups"
    :sources="sources"
    :layers="layers"
    :controls="controls"
    @map-click="onClick"
    @popup-close="(p: MapLibrePopupClosePayload) => { const i: number = p.index; void i; }"
    @marker-dragend="(p: MapLibreMarkerDragendPayload) => { const lng: number = p.lngLat.lng; void lng; }"
    @error="(p: MapLibreErrorPayload) => { void p; }"
    @load="(e) => { const t: string = e.type; void t; }"
    @update:center="(n) => { const t: MapLibreLngLat = n; const lng: number = n[0]; void t; void lng; }"
  >
    <template #marker="{ marker, index }">{{ (marker satisfies MapLibreMarkerEntry).lng + index }}</template>
  </MapLibre>
  <MapLibre>
    <Source id="s" :spec="{ type: 'geojson', data: { type: 'FeatureCollection', features: [] } }">
      <Layer id="c" type="circle" :paint="{ 'circle-radius': 5 }" :filter="['==', ['get', 'k'], 'v']" />
    </Source>
  </MapLibre>
</template>
`;

const NEGATIVES: Array<{ name: string; script?: string; template: string; match: RegExp }> = [
  {
    name: 'v-model:center rejects a number ref',
    script: `const n = ref(0);\nvoid n;`,
    template: `<MapLibre v-model:center="n" />`,
    match: /Type 'number' is not assignable to type '(MapLibreLngLat|\[lng: number, lat: number\])'/,
  },
  {
    name: 'update:center payload is the tuple, not a string',
    template: `<MapLibre @update:center="(n) => { const s: string = n; void s; }" />`,
    match: /Type '(MapLibreLngLat|\[lng: number, lat: number\])' is not assignable to type 'string'/,
  },
  {
    name: 'map-click payload has no `nope`',
    template: `<MapLibre @map-click="(p) => p.nope" />`,
    match: /Property 'nope' does not exist on type 'MapLibrePointerPayload'/,
  },
  {
    name: 'popup-close index is a number, not a string',
    template: `<MapLibre @popup-close="(p) => { const s: string = p.index; void s; }" />`,
    match: /Type 'number' is not assignable to type 'string'/,
  },
  {
    name: 'handle getZoom() takes no arguments',
    script: `const h = ref<MapLibreHandle | null>(null);\nh.value?.getZoom(1);`,
    template: `<MapLibre ref="h" />`,
    match: /Expected 0 arguments, but got 1/,
  },
  {
    name: 'handle fitBounds() rejects a string (real LngLatBoundsLike)',
    script: `const h = ref<MapLibreHandle | null>(null);\nh.value?.fitBounds('nope');`,
    template: `<MapLibre ref="h" />`,
    match: /Argument of type 'string' is not assignable to parameter of type 'LngLatBoundsLike'/,
  },
  {
    name: 'marker slot param lng is a number',
    template: `<MapLibre><template #marker="{ marker }">{{ marker.lng.toUpperCase() }}</template></MapLibre>`,
    match: /Property 'toUpperCase' does not exist on type 'number'/,
  },
  {
    name: 'Layer type rejects an unknown literal',
    template: `<Layer id="x" type="nope" />`,
    match: /Type '"nope"' is not assignable to type/,
  },
  {
    name: 'Source spec rejects an unknown source type',
    template: `<Source id="s" :spec="{ type: 'nope' }" />`,
    match: /Type '"nope"' is not assignable to type/,
  },
];

const CONSUMER_FILES = /^(Consumer\.vue|index\.ts)\(/;
const DIAG_HEAD = /^\S.*\(\d+,\d+\): error TS\d+:/;
/** Keep only the diagnostics (with their indented continuation lines) reported on consumer files. */
function consumerOnly(raw: string): string {
  const keep: string[] = [];
  let on = false;
  for (const line of raw.split('\n')) {
    if (DIAG_HEAD.test(line)) on = CONSUMER_FILES.test(line);
    else if (!/^\s/.test(line)) on = false;
    if (on) keep.push(line);
  }
  return keep.join('\n');
}

function run(files: Record<string, string>): { ok: boolean; out: string; raw: string } {
  const tmpDir = mkdtempSync(join(tmpdir(), 'rozie-vue-maplibre-'));
  try {
    copyFileSync(join(HERE, 'tsconfig.consumer.strict.json'), join(tmpDir, 'tsconfig.base.json'));
    // Real `maplibre-gl` types, resolved from the maplibre Vue leaf (NOT the stub).
    writeFileSync(
      join(tmpDir, 'tsconfig.json'),
      JSON.stringify({
        extends: './tsconfig.base.json',
        compilerOptions: { paths: { 'maplibre-gl': [join(LEAF, 'node_modules/maplibre-gl/dist/maplibre-gl.d.ts')] } },
      }),
    );
    symlinkSync(join(HERE, 'node_modules'), join(tmpDir, 'node_modules'), 'dir');
    for (const [name, body] of Object.entries(files)) writeFileSync(join(tmpDir, name), body, 'utf8');
    try {
      execFileSync(resolve(HERE, 'node_modules/.bin/vue-tsc'), ['--noEmit', '-p', 'tsconfig.json'], { cwd: tmpDir, stdio: 'pipe' });
      return { ok: true, out: '', raw: '' };
    } catch (err) {
      const e = err as { stdout?: Buffer; stderr?: Buffer };
      const raw = (e.stdout?.toString() ?? '') + (e.stderr?.toString() ?? '');
      const out = consumerOnly(raw);
      return { ok: out === '', out, raw };
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

describe('VUE-MAPLIBRE-TYPED-SURFACE — typed model, payloads, slot params, handle, Source / Layer, barrel type exports', () => {
  const compiled = COMPONENTS.map((n) => ({
    name: n,
    r: compile(readFileSync(resolve(SRC_DIR, `${n}.rozie`), 'utf8'), { target: 'vue', filename: `${n}.rozie`, sourceMap: false }),
  }));
  const compiledFiles = Object.fromEntries(compiled.map(({ name, r }) => [`${name}.vue`, r.code]));
  const files = (consumer: string) => ({ ...compiledFiles, 'index.ts': BARREL, 'Consumer.vue': consumer });

  it('compiles without errors', () => {
    for (const { r } of compiled) expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('strict typed consumer (importing through the barrel) is clean', () => {
    const r = run(files(OK));
    expect(r.out).toBe('');
    expect(r.ok).toBe(true);
  });

  for (const neg of NEGATIVES) {
    it(`negative fails for the right reason: ${neg.name}`, () => {
      const consumer = `<script setup lang="ts">\n${IMPORTS}\nvoid ref; void MapLibre; void Source; void Layer;\nvoid (null as MapLibreHandle | MapLibreLngLat | MapLibreMarkerEntry | StyleSpecification | LngLatLike | LayerSpecification | SourceSpecification | FitBoundsOptions | null);\n${neg.script ?? ''}\n</script>\n<template>\n  ${neg.template}\n</template>\n`;
      const r = run(files(consumer));
      expect(r.ok).toBe(false);
      expect(r.out).toMatch(neg.match);
      expect(r.raw).not.toMatch(/TS2304|TS2614|TS2305|TS2307/);
    });
  }
});
