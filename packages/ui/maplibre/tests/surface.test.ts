/**
 * surface.test.ts — the MapLibre.rozie surface gate as a vitest test (so it runs
 * under `turbo run test`, not just the standalone scripts/compile-maplibre-check.mjs).
 *
 * Re-asserts the SAME contract the .mjs script checks (Wave 1):
 *   1. lowerToIR() emits ZERO error-severity diagnostics.
 *   2. The IR surface (name / props / model props / emits / slots + portal-reactive
 *      flags / expose) matches the SPEC contract exactly.
 *   3. compile()×6 emits ZERO error-severity diagnostics + non-empty code
 *      (ROZ127 slot==prop, ROZ121 expose-verb==event, ROZ524 React model-setter,
 *      Lit reserved-lifecycle all surface here as compile() errors).
 *
 * Pure GLUE over the @rozie/core public API — no compiler/emitter/IR change.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, createDefaultRegistry, lowerToIR, parse } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '..', 'src', 'MapLibre.rozie');
const FILENAME = 'MapLibre.rozie';
const source = readFileSync(SRC, 'utf8');

const EXPECT = {
  name: 'MapLibre',
  props: [
    'center', 'zoom', 'bearing', 'pitch', 'mapStyle', 'minZoom', 'maxZoom',
    'maxBounds', 'bounds', 'fitBoundsOptions', 'dragPan', 'dragRotate',
    'scrollZoom', 'doubleClickZoom', 'boxZoom', 'keyboard', 'touchZoomRotate',
    'touchPitch', 'markers', 'popups', 'sources', 'layers', 'interactiveLayerIds',
    'controls', 'options',
  ],
  models: ['center', 'zoom', 'bearing', 'pitch'],
  // 22 emits — continuous `zoom`/`pitch` omitted (would collide with the
  // zoom/pitch model:true camera props on Vue/Angular; terminal zoomend/pitchend
  // carry the need). move/rotate stay (center/bearing models ≠ those names). The
  // drag family is map-prefixed (D-1); popupClose / markerDragend are the
  // controlled-overlay hooks.
  emits: [
    'load', 'idle', 'move', 'rotate', 'mapDragstart', 'mapDrag',
    'mapDragend', 'mapClick', 'mapDblclick', 'mapContextmenu', 'mapMousemove', 'error',
    'styledata', 'sourcedata', 'moveend', 'zoomend', 'rotateend', 'pitchend',
    'mapMouseenter', 'mapMouseleave', 'popupClose', 'markerDragend',
  ],
  // marker/popup/control = the reactive portal slots (config-array path); '' = the
  // default slot that hosts the Phase 37 declarative <Source>/<Layer> children (added
  // in 37-01). All coexist.
  slots: ['', 'marker', 'popup', 'control'],
  expose: [
    'getMap', 'flyTo', 'easeTo', 'jumpTo', 'fitBounds', 'getCenter', 'getZoom', 'resize',
    'queryRenderedFeatures', 'project', 'unproject', 'getBounds', 'zoomIn', 'zoomOut', 'panBy',
  ],
} as const;

const sorted = (a: readonly string[]) => [...a].sort();

describe('MapLibre.rozie surface gate', () => {
  const { ast } = parse(source, { filename: FILENAME });
  const { ir, diagnostics: lowerDiags = [] } = lowerToIR(ast, {
    modifierRegistry: createDefaultRegistry(),
  });

  it('lowerToIR emits zero error diagnostics', () => {
    const errs = lowerDiags.filter((d) => d.severity === 'error');
    expect(errs).toEqual([]);
  });

  it('component name matches', () => {
    expect(ir.name).toBe(EXPECT.name);
  });

  it('props surface matches (25 props)', () => {
    const propNames = ir.props.map((p: { name: string }) => p.name);
    expect(sorted(propNames)).toEqual(sorted(EXPECT.props));
  });

  it('model:true props match (center/zoom/bearing/pitch)', () => {
    const modelNames = ir.props
      .filter((p: { isModel?: boolean }) => p.isModel)
      .map((p: { name: string }) => p.name);
    expect(sorted(modelNames)).toEqual(sorted(EXPECT.models));
  });

  it('emits surface matches (22 emits)', () => {
    expect(sorted(ir.emits)).toEqual(sorted(EXPECT.emits));
  });

  it('no emit shares a name with a native DOM event', () => {
    // click / dblclick / contextmenu / mousemove / mouseenter / mouseleave were
    // renamed map* because a same-named emit collides with the NATIVE DOM event
    // bubbling out of the canvas (Angular host `(click)` binds output AND native
    // listener; Lit's component listener unwraps `.detail`, so a native click hands
    // the consumer the click count). The drag family (dragstart / drag / dragend) is
    // map-prefixed too (D-1): draggable content in a marker slot bubbles the native
    // HTML5 drag events. load / error are deliberately kept.
    const emits = ir.emits as string[];
    for (const n of [
      'click', 'dblclick', 'contextmenu', 'mousemove', 'mouseenter', 'mouseleave',
      'dragstart', 'drag', 'dragend',
    ]) {
      expect(emits, `${n} must be map-prefixed`).not.toContain(n);
    }
  });

  it('no emit shares a name with a model prop (Vue defineModel / Angular ModelSignal clash)', () => {
    const models = new Set(
      ir.props.filter((p: { isModel?: boolean }) => p.isModel).map((p: { name: string }) => p.name),
    );
    const clash = (ir.emits as string[]).filter((e) => models.has(e));
    expect(clash).toEqual([]);
  });

  it('slots surface matches (marker/popup/control)', () => {
    const slotNames = ir.slots.map((s: { name: string }) => s.name);
    expect(sorted(slotNames)).toEqual(sorted(EXPECT.slots));
  });

  it('marker/popup/control are portal slots; marker/popup are REACTIVE, control is mount-once', () => {
    const slotByName = Object.fromEntries(
      ir.slots.map((s: { name: string }) => [s.name, s]),
    ) as Record<string, { isPortal?: boolean; isReactive?: boolean }>;
    for (const n of ['marker', 'popup', 'control']) {
      expect(slotByName[n]?.isPortal, `${n} should be a portal slot`).toBe(true);
    }
    for (const n of ['marker', 'popup']) {
      expect(slotByName[n]?.isReactive, `${n} should be REACTIVE`).toBe(true);
    }
    expect(
      Boolean(slotByName.control?.isReactive),
      'control should be MOUNT-ONCE (not reactive)',
    ).toBe(false);
  });

  it('expose surface matches (15 verbs)', () => {
    const exposeNames = ir.expose.map((e: { name: string }) => e.name);
    expect(sorted(exposeNames)).toEqual(sorted(EXPECT.expose));
  });

  // Typed public surface (quick 261205-jx6, audit F13): the component declares its
  // payloads, handle signatures, slot params and non-scalar prop types in the SOURCE,
  // so a loosening (a dropped `tsType`, an `<emits>` entry without a payload) fails here.
  describe('typed public surface completeness', () => {
    it('<emits> is declared: names equal ir.emits, every payload typed, every entry described', () => {
      expect(ir.emitDecls).not.toBeNull();
      const decls = ir.emitDecls as Array<{ name: string; payload: unknown; docs?: { description?: string } }>;
      expect(sorted(decls.map((d) => d.name))).toEqual(sorted(ir.emits));
      for (const d of decls) {
        expect(d.payload, `${d.name} has no payload type`).not.toBeNull();
        expect(d.payload, `${d.name} has no payload type`).toBeDefined();
        expect((d.docs?.description ?? '').trim().length, `${d.name} has no description`).toBeGreaterThan(0);
      }
    });

    it('every $expose verb has a typed signature', () => {
      for (const e of ir.expose as Array<{ name: string; signature?: unknown }>) {
        expect(e.signature, `${e.name} has no $expose signature`).toBeDefined();
      }
    });

    it('every prop whose runtime type is not String / Number / Boolean has a tsType', () => {
      const SCALAR = new Set(['String', 'Number', 'Boolean']);
      const loose = (ir.props as Array<{ name: string; tsType?: unknown; typeAnnotation?: { kind: string; name?: string } }>)
        .filter((p) => !(p.typeAnnotation?.kind === 'identifier' && SCALAR.has(p.typeAnnotation.name ?? '')))
        .filter((p) => !p.tsType)
        .map((p) => p.name);
      expect(loose, 'props with a loose static type').toEqual([]);
    });

    it('marker / popup / control slots carry authored param types', () => {
      const byName = Object.fromEntries(
        (ir.slots as Array<{ name: string; paramTypesAuthored?: boolean }>).map((s) => [s.name, s]),
      );
      for (const n of ['marker', 'popup', 'control']) {
        expect(byName[n]?.paramTypesAuthored, `${n} slot has no :param-types`).toBe(true);
      }
    });
  });

  const TARGETS = ['react', 'vue', 'svelte', 'angular', 'solid', 'lit'] as const;
  it.each(TARGETS)('compile(%s) emits zero error diagnostics + non-empty code', (target) => {
    const r = compile(source, { target, filename: FILENAME });
    const errs = r.diagnostics.filter((d) => d.severity === 'error');
    expect(errs).toEqual([]);
    expect(r.code.length).toBeGreaterThan(0);
  });
});

// ── declarative children: <Layer> / <Source> ───────────────────────────────
const readSrc = (f: string) => readFileSync(resolve(HERE, '..', 'src', f), 'utf8');

describe('Layer.rozie / Source.rozie surface gate', () => {
  const layerSrc = readSrc('Layer.rozie');
  const sourceSrc = readSrc('Source.rozie');
  const layerIr = lowerToIR(parse(layerSrc, { filename: 'Layer.rozie' }).ast, {
    modifierRegistry: createDefaultRegistry(),
  }).ir;

  it('Layer props include the vector-layer surface', () => {
    const names = layerIr.props.map((p: { name: string }) => p.name);
    for (const n of [
      'id', 'type', 'paint', 'layout', 'source', 'beforeId',
      'sourceLayer', 'filter', 'minzoom', 'maxzoom', 'metadata',
    ]) {
      expect(names, `Layer should declare ${n}`).toContain(n);
    }
  });

  // Typed public surface: every non-scalar Source / Layer prop carries a `tsType`
  // (maplibre-gl's own spec types), so none leaks out loose on any target.
  const sourceIr = lowerToIR(parse(sourceSrc, { filename: 'Source.rozie' }).ast, {
    modifierRegistry: createDefaultRegistry(),
  }).ir;
  it.each([['Layer', layerIr], ['Source', sourceIr]] as const)(
    '%s: every prop whose runtime type is not String / Number / Boolean has a tsType',
    (_name, childIr) => {
      const SCALAR = new Set(['String', 'Number', 'Boolean']);
      const loose = (childIr.props as Array<{ name: string; tsType?: unknown; typeAnnotation?: { kind: string; name?: string } }>)
        .filter((p) => !(p.typeAnnotation?.kind === 'identifier' && SCALAR.has(p.typeAnnotation.name ?? '')))
        .filter((p) => !p.tsType)
        .map((p) => p.name);
      expect(loose, 'props with a loose static type').toEqual([]);
    },
  );

  const TARGETS_CHILD = ['react', 'vue', 'svelte', 'angular', 'solid', 'lit'] as const;
  it.each(TARGETS_CHILD)('compile(%s) Layer + Source emit zero error diagnostics', (target) => {
    for (const [file, src] of [['Layer.rozie', layerSrc], ['Source.rozie', sourceSrc]] as const) {
      const r = compile(src, { target, filename: file });
      const errs = r.diagnostics.filter((d) => d.severity === 'error');
      expect(errs, `${file} -> ${target}`).toEqual([]);
      expect(r.code.length).toBeGreaterThan(0);
    }
  });
});
