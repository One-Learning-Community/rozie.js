/**
 * ANGULAR-MAPLIBRE-TYPED-SURFACE — the Angular half of the consumer-side typed-surface
 * gate for @rozie-ui/maplibre (quick 261205-jx6, audit F13). tsc-checks
 * compile(MapLibre / Source / Layer .rozie) through the leaf's committed barrel
 * (`src/index.ts`), on the class surface (as the dialog / fullcalendar gates do):
 *   - `center` is a `ModelSignal<MapLibreLngLat>` (the `[lng, lat]` tuple),
 *   - every output is an `OutputEmitterRef` carrying the authored payload,
 *   - the 15 handle verbs are typed with maplibre-gl's own option / return types,
 *   - `<Layer>` / `<Source>` inputs are maplibre-gl's style-spec types (checked on the
 *     input's WRITE type, which is what a template binding is checked against),
 *   - the `MapLibre*` family types plus the re-exported engine types are importable
 *     from the package entry.
 *
 * `maplibre-gl` resolves to the REAL engine types (path-mapped to the maplibre Angular
 * leaf's node_modules; the harness engine-modules.d.ts stub is NOT copied), so a
 * `fitBounds` negative naming `LngLatBoundsLike` proves the engine types are live.
 * Negatives are pinned to specific TS codes + messages.
 *
 * Only diagnostics reported ON the consumer files (`consumer.ts`, the committed barrel
 * `index.ts`) count. This harness compiles the emitted component BODIES under strict
 * flags too, and the MapLibre family bodies are not strict-clean (`input<T>(undefined)`
 * for a `default: undefined` prop, and `inject()` of the family tokens resolving against
 * a second @angular/core copy through the runtime package). A strict consumer never sees
 * a body (it imports the ng-packagr-built declarations), so the body residual is recorded
 * as EMITTER-BACKLOG in the quick 261205-jx6 notes rather than counted here or hidden.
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
const LEAF = resolve(ROOT, 'packages/ui/maplibre/packages/angular');
const SRC_DIR = resolve(ROOT, 'packages/ui/maplibre/src');
const COMPONENTS = ['MapLibre', 'Source', 'Layer'] as const;
const BARREL = readFileSync(resolve(LEAF, 'src/index.ts'), 'utf8');

const FAMILY =
  'MapLibreLngLat, MapLibreLngLatLiteral, MapLibrePointerPayload, MapLibrePopupClosePayload, MapLibreMarkerDragendPayload, MapLibreReconcileError, MapLibreErrorPayload, MapLibreMarkerEntry, MapLibrePopupEntry, MapLibreSourceEntry, MapLibreLayerEntry, MapLibreControlType, MapLibreControl, MapLibreStyle';
const ENGINE = 'LayerSpecification, StyleSpecification, LngLatLike, SourceSpecification, FitBoundsOptions';
const typeImports = (names: string) => names.split(', ').map((n) => `type ${n}`).join(', ');

const PRELUDE = `import { MapLibre, Source, Layer, ${typeImports(FAMILY)}, ${typeImports(ENGINE)} } from './index';
import type { ModelSignal, OutputEmitterRef, InputSignalWithTransform } from '@angular/core';
declare const c: MapLibre;
declare const l: Layer;
declare const s: Source;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type WriteType<S> = S extends InputSignalWithTransform<any, infer W> ? W : never;
`;

const OK = `${PRELUDE}
const centerIsTuple: Equal<typeof c.center, ModelSignal<MapLibreLngLat>> = true;
const mapClickIsTyped: Equal<typeof c.mapClick, OutputEmitterRef<MapLibrePointerPayload>> = true;
const layerTypeWrite: Equal<WriteType<typeof l.type>, LayerSpecification['type']> = true;
const sourceSpecWrite: Equal<WriteType<typeof s.spec>, SourceSpecification> = true;
void centerIsTuple; void mapClickIsTyped; void layerTypeWrite; void sourceSpecWrite;
c.center.subscribe((n) => { const t: MapLibreLngLat = n; const lng: number = n[0]; void t; void lng; });
c.centerChange.subscribe((n) => { const t: MapLibreLngLat = n; void t; });
c.mapClick.subscribe((p) => { const q: MapLibrePointerPayload = p; const x: number | undefined = p.point?.x; void q; void x; });
c.popupClose.subscribe((p) => { const q: MapLibrePopupClosePayload = p; const i: number = p.index; void q; void i; });
c.markerDragend.subscribe((p) => { const q: MapLibreMarkerDragendPayload = p; const lng: number = p.lngLat.lng; void q; void lng; });
c.error.subscribe((p) => { const q: MapLibreErrorPayload = p; void q; });
c.load.subscribe((e) => { const t: string = e.type; void t; });
c.fitBounds([[0, 0], [1, 1]], { padding: 10 });
c.flyTo({ center: [1, 2], zoom: 3 });
c.zoomIn({ duration: 0 });
const ctr: MapLibreLngLat | null = c.getCenter();
const z: number | null = c.getZoom();
const pr = c.project([1, 2]);
const marks: MapLibreMarkerEntry[] = c.markers();
const pops: MapLibrePopupEntry[] = c.popups();
const srcs: MapLibreSourceEntry[] = c.sources();
const lyrs: MapLibreLayerEntry[] = c.layers();
const ctrls: MapLibreControl[] = c.controls();
const sty: MapLibreStyle | undefined = c.mapStyle();
const lt: LayerSpecification['type'] = l.type();
const sp: SourceSpecification = s.spec();
void ctr; void z; void pr; void marks; void pops; void srcs; void lyrs; void ctrls; void sty; void lt; void sp;
`;

const NEGATIVES: Array<{ name: string; body: string; match: RegExp }> = [
  {
    name: 'center() reads the tuple, not a string',
    body: `const x: string = c.center();`,
    match: /TS2322: Type 'MapLibreLngLat' is not assignable to type 'string'/,
  },
  {
    name: 'center.set rejects a three-element array',
    body: `c.center.set([0, 0, 0]);`,
    match: /TS2345: Argument of type '\[number, number, number\]' is not assignable to parameter of type/,
  },
  {
    name: 'mapClick payload has no `nope`',
    body: `c.mapClick.subscribe((p) => p.nope);`,
    match: /TS2339: Property 'nope' does not exist on type 'MapLibrePointerPayload'/,
  },
  {
    name: 'popupClose index is a number, not a string',
    body: `c.popupClose.subscribe((p) => { const s: string = p.index; void s; });`,
    match: /TS2322: Type 'number' is not assignable to type 'string'/,
  },
  {
    name: 'handle getZoom() takes no arguments',
    body: `c.getZoom(1);`,
    match: /TS2554: Expected 0 arguments, but got 1/,
  },
  {
    name: 'getZoom() returns number | null, not a string',
    body: `const x: string | null = c.getZoom();`,
    match: /TS2322: Type 'number \| null' is not assignable to type 'string \| null'/,
  },
  {
    name: 'handle fitBounds() rejects a string (real LngLatBoundsLike)',
    body: `c.fitBounds('nope');`,
    match: /TS2345: Argument of type 'string' is not assignable to parameter of type 'LngLatBoundsLike'/,
  },
  {
    name: 'Layer type input rejects an unknown literal',
    body: `const x: WriteType<typeof l.type> = 'nope';`,
    match: /TS2322: Type '"nope"' is not assignable to type/,
  },
  {
    name: 'Source spec input rejects an unknown source type',
    body: `const x: WriteType<typeof s.spec> = { type: 'nope' };`,
    match: /TS2322: Type '"nope"' is not assignable to type/,
  },
];

const CONSUMER_FILES = /^(consumer\.ts|index\.ts)\(/;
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

function tsc(files: Record<string, string>): { threw: boolean; output: string; raw: string } {
  const tmpDir = mkdtempSync(join(tmpdir(), 'rozie-angular-maplibre-'));
  try {
    for (const [name, code] of Object.entries(files)) writeFileSync(join(tmpDir, name), code, 'utf8');
    copyFileSync(join(HERE, 'tsconfig.json'), join(tmpDir, 'tsconfig.base.json'));
    // Real `maplibre-gl` types, resolved from the maplibre Angular leaf (NOT the stub).
    writeFileSync(
      join(tmpDir, 'tsconfig.json'),
      JSON.stringify({
        extends: './tsconfig.base.json',
        compilerOptions: { paths: { 'maplibre-gl': [join(LEAF, 'node_modules/maplibre-gl/dist/maplibre-gl.d.ts')] } },
      }),
    );
    symlinkSync(join(HERE, 'node_modules'), join(tmpDir, 'node_modules'), 'dir');
    try {
      execFileSync(resolve(HERE, 'node_modules/.bin/tsc'), ['--noEmit', '-p', 'tsconfig.json'], { cwd: tmpDir, stdio: 'pipe' });
      return { threw: false, output: '', raw: '' };
    } catch (err) {
      const raw = ((err as { stdout?: Buffer }).stdout?.toString() ?? '') + ((err as { stderr?: Buffer }).stderr?.toString() ?? '');
      const output = consumerOnly(raw);
      return { threw: output !== '', output, raw };
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

describe('ANGULAR-MAPLIBRE-TYPED-SURFACE — center: ModelSignal<MapLibreLngLat>, typed outputs, typed handle, Source / Layer inputs, barrel type exports', () => {
  const compiled = COMPONENTS.map((n) => ({
    name: n,
    r: compile(readFileSync(resolve(SRC_DIR, `${n}.rozie`), 'utf8'), { target: 'angular', filename: `${n}.rozie`, sourceMap: false, angular: { cva: false } }),
  }));
  const compiledFiles = Object.fromEntries(compiled.map(({ name, r }) => [`${name}.ts`, r.code]));
  const files = (consumer: string) => ({ ...compiledFiles, 'index.ts': BARREL, 'consumer.ts': consumer });

  it('compiles without errors and emits typed outputs', () => {
    for (const { r } of compiled) expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(compiledFiles['MapLibre.ts']).toMatch(/mapClick: [^\n]*= output<MapLibrePointerPayload>\(\);/);
  });

  it('typed consumer (importing through the barrel) tsc-checks clean', () => {
    const r = tsc(files(OK));
    expect(r.threw, r.output).toBe(false);
  });

  for (const neg of NEGATIVES) {
    it(`negative fails for the right reason: ${neg.name}`, () => {
      const r = tsc(files(`${PRELUDE}\n${neg.body}\n`));
      expect(r.threw).toBe(true);
      expect(r.output).toMatch(neg.match);
      expect(r.raw).not.toMatch(/TS2304|TS2614|TS2305|TS2307|Cannot find name|has no exported member/);
    });
  }
});
