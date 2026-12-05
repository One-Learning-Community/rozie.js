/**
 * SVELTE-MAPLIBRE-TYPED-SURFACE — the Svelte half of the consumer-side typed-surface
 * gate for @rozie-ui/maplibre (quick 261205-jx6, audit F13). svelte-checks
 * compile(MapLibre / Source / Layer .rozie) through the leaf's committed barrel
 * (`src/index.ts`): `bind:center` is the `[lng, lat]` tuple `MapLibreLngLat`,
 * `onmapclick` / `onpopupclose` / `onmarkerdragend` / `onerror` / `onload` payloads
 * are typed, the `marker` snippet params are typed, the 15 handle verbs are typed with
 * maplibre-gl's own option types, `<Layer>` / `<Source>` props are maplibre-gl's
 * style-spec types, and the `MapLibre*` family types plus the re-exported engine types
 * are importable from the package entry.
 *
 * `maplibre-gl` resolves to the REAL engine types (path-mapped to the maplibre Svelte
 * leaf's node_modules; the harness engine-modules.d.ts `any` stub is not in this temp
 * project), so a `fitBounds` negative naming `LngLatBoundsLike` proves the engine types
 * are live. Negatives are pinned to the specific svelte-check message (no vacuous
 * passes). The harness tsconfig is the same relaxed one the sibling gates use.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, readFileSync, symlinkSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const LEAF = resolve(ROOT, 'packages/ui/maplibre/packages/svelte');
const SRC_DIR = resolve(ROOT, 'packages/ui/maplibre/src');
const COMPONENTS = ['MapLibre', 'Source', 'Layer'] as const;
const BARREL = readFileSync(resolve(LEAF, 'src/index.ts'), 'utf8');

const FAMILY =
  'MapLibreLngLat, MapLibreLngLatLiteral, MapLibrePointerPayload, MapLibrePopupClosePayload, MapLibreMarkerDragendPayload, MapLibreReconcileError, MapLibreErrorPayload, MapLibreMarkerEntry, MapLibrePopupEntry, MapLibreSourceEntry, MapLibreLayerEntry, MapLibreControlType, MapLibreControl, MapLibreStyle';
const ENGINE = 'LayerSpecification, StyleSpecification, LngLatLike, SourceSpecification, FitBoundsOptions';
const typeImports = (names: string) => names.split(', ').map((n) => `type ${n}`).join(', ');

const IMPORTS = `import { MapLibre, Source, Layer, ${typeImports(FAMILY)}, ${typeImports(ENGINE)} } from './index';`;

const OK = `<script lang="ts">
  ${IMPORTS}
  let inst: ReturnType<typeof MapLibre> | undefined = $state();
  let center: MapLibreLngLat = $state([0, 0]);
  inst?.fitBounds([[0, 0], [1, 1]], { padding: 10 });
  inst?.flyTo({ center: [1, 2], zoom: 3 });
  inst?.zoomIn({ duration: 0 });
  const c: MapLibreLngLat | null | undefined = inst?.getCenter();
  const z: number | null | undefined = inst?.getZoom();
  const pr = inst?.project([1, 2]);
  void c; void z; void pr;
  const markers: MapLibreMarkerEntry[] = [{ lng: 1, lat: 2, id: 'a', label: 'extra field rides the index signature' }];
  const popups: MapLibrePopupEntry[] = [{ lng: 1, lat: 2, closeButton: false }];
  const sources: MapLibreSourceEntry[] = [{ id: 's', spec: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }];
  const layers: MapLibreLayerEntry[] = [{ id: 'l', type: 'circle', source: 's' }];
  const controls: MapLibreControl[] = ['navigation', { type: 'scale', position: 'bottom-left' }];
  function onmapclick(p: MapLibrePointerPayload) { const x: number | undefined = p.point?.x; void x; }
</script>

<MapLibre
  bind:this={inst}
  bind:center
  {markers}
  {popups}
  {sources}
  {layers}
  {controls}
  {onmapclick}
  onpopupclose={(p: MapLibrePopupClosePayload) => { const i: number = p.index; void i; }}
  onmarkerdragend={(p: MapLibreMarkerDragendPayload) => { const lng: number = p.lngLat.lng; void lng; }}
  onerror={(p: MapLibreErrorPayload) => { void p; }}
  onload={(e) => { const t: string = e.type; void t; }}
>
  {#snippet marker({ marker: m, index })}<span>{(m satisfies MapLibreMarkerEntry).lng + index}</span>{/snippet}
</MapLibre>

<MapLibre>
  <Source id="s" spec={{ type: 'geojson', data: { type: 'FeatureCollection', features: [] } }}>
    <Layer id="c" type="circle" paint={{ 'circle-radius': 5 }} filter={['==', ['get', 'k'], 'v']} />
  </Source>
</MapLibre>
`;

const NEGATIVES: Array<{ name: string; markup: string; script?: string; match: RegExp }> = [
  {
    name: 'bind:center rejects a number',
    markup: `<MapLibre bind:center={n} />`,
    script: `let n = $state(0);`,
    match: /Type 'number' is not assignable to type '(MapLibreLngLat|\[lng: number, lat: number\])/,
  },
  {
    name: 'onmapclick payload has no `nope`',
    markup: `<MapLibre onmapclick={(p) => p.nope} />`,
    match: /Property 'nope' does not exist on type 'MapLibrePointerPayload'/,
  },
  {
    name: 'onpopupclose index is a number, not a string',
    markup: `<MapLibre onpopupclose={(p) => { const s: string = p.index; void s; }} />`,
    match: /Type 'number' is not assignable to type 'string'/,
  },
  {
    name: 'handle getZoom() takes no arguments',
    script: `let inst: ReturnType<typeof MapLibre> | undefined = $state();\n  inst?.getZoom(1);`,
    markup: `<MapLibre bind:this={inst} />`,
    match: /Expected 0 arguments, but got 1/,
  },
  {
    name: 'handle fitBounds() rejects a string (real LngLatBoundsLike)',
    script: `let inst: ReturnType<typeof MapLibre> | undefined = $state();\n  inst?.fitBounds('nope');`,
    markup: `<MapLibre bind:this={inst} />`,
    match: /Argument of type 'string' is not assignable to parameter of type 'LngLatBoundsLike'/,
  },
  {
    name: 'marker snippet param lng is a number',
    markup: `<MapLibre>{#snippet marker({ marker: m })}{m.lng.toUpperCase()}{/snippet}</MapLibre>`,
    match: /Property 'toUpperCase' does not exist on type 'number'/,
  },
  {
    name: 'Layer type rejects an unknown literal',
    markup: `<Layer id="x" type="nope" />`,
    match: /Type '"nope"' is not assignable to type/,
  },
  {
    name: 'Source spec rejects an unknown source type',
    markup: `<Source id="s" spec={{ type: 'nope' }} />`,
    match: /Type '"nope"' is not assignable to type/,
  },
];

function svelteCheck(files: Record<string, string>): { threw: boolean; output: string } {
  const tmpDir = mkdtempSync(join(tmpdir(), 'rozie-svelte-maplibre-'));
  try {
    for (const [name, code] of Object.entries(files)) writeFileSync(join(tmpDir, name), code, 'utf8');
    copyFileSync(join(HERE, 'tsconfig.json'), join(tmpDir, 'tsconfig.base.json'));
    // Real `maplibre-gl` types, resolved from the maplibre Svelte leaf (NOT the stub).
    writeFileSync(
      join(tmpDir, 'tsconfig.json'),
      JSON.stringify({
        extends: './tsconfig.base.json',
        compilerOptions: { paths: { 'maplibre-gl': [join(LEAF, 'node_modules/maplibre-gl/dist/maplibre-gl.d.ts')] } },
      }),
    );
    symlinkSync(join(HERE, 'node_modules'), join(tmpDir, 'node_modules'), 'dir');
    try {
      execFileSync(resolve(HERE, 'node_modules/.bin/svelte-check'), ['--tsconfig', './tsconfig.json', '--threshold', 'error', '--output', 'human'], { cwd: tmpDir, stdio: 'pipe' });
      return { threw: false, output: '' };
    } catch (err) {
      return {
        threw: true,
        output: ((err as { stdout?: Buffer }).stdout?.toString() ?? '') + ((err as { stderr?: Buffer }).stderr?.toString() ?? ''),
      };
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

describe('SVELTE-MAPLIBRE-TYPED-SURFACE — typed bind:center, payloads, snippet params, handle, Source / Layer, barrel type exports', () => {
  const compiled = COMPONENTS.map((n) => ({
    name: n,
    r: compile(readFileSync(resolve(SRC_DIR, `${n}.rozie`), 'utf8'), { target: 'svelte', filename: `${n}.rozie`, sourceMap: false }),
  }));
  const compiledFiles = Object.fromEntries(compiled.map(({ name, r }) => [`${name}.svelte`, r.code]));
  const files = (consumer: string) => ({ ...compiledFiles, 'index.ts': BARREL, 'Consumer.svelte': consumer });

  it('compiles without errors', () => {
    for (const { r } of compiled) expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('typed consumer (importing through the barrel) is svelte-check clean', () => {
    const r = svelteCheck(files(OK));
    expect(r.threw, r.output).toBe(false);
  });

  for (const neg of NEGATIVES) {
    it(`negative fails for the right reason: ${neg.name}`, () => {
      const consumer = `<script lang="ts">\n  ${IMPORTS}\n  void MapLibre; void Source; void Layer;\n  void (null as MapLibreLngLat | MapLibreMarkerEntry | StyleSpecification | LngLatLike | LayerSpecification | SourceSpecification | FitBoundsOptions | null);\n  ${neg.script ?? ''}\n</script>\n\n${neg.markup}\n`;
      const r = svelteCheck(files(consumer));
      expect(r.threw).toBe(true);
      expect(r.output).toMatch(neg.match);
      expect(r.output).not.toMatch(/TS2304|TS2614|TS2307|Cannot find name|has no exported member|Cannot find module/);
    });
  }
});
