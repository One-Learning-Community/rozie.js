import { test, expect, type Locator, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * WebGL map-engine behavioral smoke — MapLibre GL JS (Phase 35).
 *
 * MapLibre is the WebGL-canvas two-way-camera archetype: camera moves flow back
 * via the engine's `moveend`/`zoomend` events (echo-guarded by the
 * `rozieProgrammatic` eventData), and the wrapper reflects consumer-driven
 * writes into the live map through `$watch(() => $props.center/zoom)` → easeTo.
 * `examples/demos/MapLibreDemo.rozie` binds `r-model:center` + `r-model:zoom` to
 * `$data`, passes an OFFLINE style object (network-free — Docker/CI has NO
 * network, so the default demotiles URL would fail to load), renders a
 * navigation control, fills the REACTIVE multi-instance `marker` portal slot
 * (3 entries), and fills the MOUNT-ONCE `control` portal slot.
 *
 *   1. **Mount.** The map mounts (`new maplibregl.Map()` adds `.maplibregl-map`
 *      / `.maplibregl-canvas` to the wrapper's host div) — proves the
 *      $onMount → new Map() path picked up the offline style + camera props.
 *
 *   2. **Standard control (all 6 targets).** `:controls="['navigation']"` adds a
 *      `maplibregl.NavigationControl`, which renders a `.maplibregl-ctrl`. Its
 *      presence proves the controls reconcile fired.
 *
 *   3. **Reactive marker portal slot (all 6 targets).** `:markers` drives the
 *      REACTIVE multi-instance `marker` portal slot; each entry mounts the
 *      consumer `<template #marker>` fragment (`.rozie-demo-pin`) into a
 *      `maplibregl.Marker` element. The pins appearing proves the reactive
 *      multi-instance portal mounted framework-native content.
 *
 *   4. **Camera.** Clicking "Zoom in" mutates `$data.zoom`; the LIVE map zoom
 *      (read through the $expose handle) must reach 5, and the control-slot button
 *      (a handle flyTo) must make the bound readout climb past 5 via the moveend
 *      echo.
 *
 * Per `feedback_vr_linux_baselines`: structural/behavioral assertions only — no
 * `toHaveScreenshot`. The deterministic pixel baseline is the SEPARATE
 * `MapLibreScreenshot` matrix cell (`MapLibreScreenshotDemo`). Like
 * `leaflet-map.spec.ts`, this spec runs locally on macOS without a Docker
 * baseline.
 *
 * If this spec is red but the other engine specs (chart, tiptap) are green, the
 * regression is in the MapLibre wrapper's engine-mount path (`new
 * maplibregl.Map()` on `$onMount`, the controls/marker reconcilers, or the
 * `$watch` camera reconciliation) — not the broader engine-wrapper pattern.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;

const KNOWN_FAILING: ReadonlySet<typeof TARGETS[number]> = new Set<
  typeof TARGETS[number]
>();

for (const target of TARGETS) {
  // Build-availability gate — when the per-target VR sub-build did not produce
  // `dist/<target>/`, the cell registers with `test.fixme` (known-pending)
  // rather than erroring.
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  const runner = !built || KNOWN_FAILING.has(target) ? test.fixme : test;
  runner(`maplibre-map [${target}]: map mounts, control + marker portals render, two-way camera updates`, async ({
    page,
  }) => {
    await page.goto(`/?example=MapLibre&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();

    // ---- 1. mount ----
    // `new maplibregl.Map()` adds `.maplibregl-map` to the wrapper's host div and
    // `.maplibregl-canvas` (the WebGL canvas) inside it once the engine boots —
    // the deterministic post-mount signal. The CSS locator pierces Lit's open
    // shadow root.
    const mapRoot = page.locator('.maplibregl-map').first();
    await expect(mapRoot).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({
      timeout: 15_000,
    });

    // ---- 2. standard navigation control (ALL 6 targets) ----
    // `:controls="['navigation']"` adds a NavigationControl → `.maplibregl-ctrl`.
    await expect(page.locator('.maplibregl-ctrl').first()).toBeVisible({
      timeout: 10_000,
    });

    // ---- 3. reactive marker portal slot (ALL 6 targets) ----
    // Each `:markers` entry mounts the `<template #marker>` fragment
    // (`.rozie-demo-pin`) into a maplibregl.Marker element. Poll for all 3.
    await expect
      .poll(async () => await page.locator('.rozie-demo-pin').count(), {
        timeout: 10_000,
        intervals: [200, 400, 800, 1600],
      })
      .toBe(3);

    // ---- 4. two-way camera round-trip (quick 261205-9ly — no longer tautological) ----
    // The demo writes `$data.zoom` itself, so asserting only the bound readout proves
    // nothing about the engine (audit F14). Assert the LIVE map zoom, read through the
    // $expose handle, then drive a handle flyTo from the control-slot button and
    // assert its moveend echoes back into the bound readout.
    const readout = mount.getByTestId('readout-zoom');
    const liveZoom = mount.getByTestId('readout-live-zoom');
    await expect(readout).toHaveText('4', { timeout: 5_000 });
    await mount.getByTestId('zoom-in').click();
    await expect
      .poll(
        async () => {
          await mount.getByTestId('read-live-zoom').click();
          return Number((await liveZoom.textContent())?.trim() ?? 'NaN');
        },
        { timeout: 8_000, intervals: [200, 400, 800] },
      )
      .toBe(5);
    await expect
      .poll(
        async () => Number((await readout.textContent())?.trim() ?? '0'),
        { timeout: 5_000, intervals: [200, 400, 800] },
      )
      .toBe(5);
    // The custom-control slot button lives INSIDE the engine's control host.
    const ctrlBtn = page.locator('.rozie-maplibre-control').getByTestId('demo-ctrl-btn');
    await expect(ctrlBtn).toBeVisible({ timeout: 5_000 });
    await ctrlBtn.click();
    await expect
      .poll(
        async () => Number((await readout.textContent())?.trim() ?? '0'),
        { timeout: 10_000, intervals: [250, 500, 1000] },
      )
      .toBeGreaterThan(5);
  });
}

/**
 * Phase 37 — declarative `<Source>` / `<Layer>` children + the D-02 union-merge.
 *
 * `examples/demos/MapLibreDeclarativeDemo.rozie` feeds ONE `<MapLibre>` BOTH a
 * config-array (`:sources` / `:layers`) AND declarative children — a nested
 * `<Source id="pts"><Layer id="circles"/></Source>` + a flat background
 * `<Layer id="bg"/>`. The parent's `applyLayers()` reconcile runs off
 * (registry ∪ config-array props), so ALL of them must reach the live engine:
 *   - layers: `arr-pts` (config-array) + `circles` (nested) + `bg` (flat) = 3
 *   - sources: `arr` (config-array) + `pts` (nested) = 2
 *
 * The demo's "Check union" button reads the LIVE map via the `$expose getMap()`
 * handle and writes how many of those expected entities the engine actually has
 * into two readouts — the behavioral D37-04 union-merge assertion (NO new pixel
 * baseline, D-08).
 *
 * Quick 261205-9ly: the old "Angular's component ref is the host element (no
 * `getMap`)" skip is gone — the compiled Angular demo declares
 * `map = viewChild<MapLibre>('map')`, so the template ref resolves to the component
 * instance and the $expose handle is reachable on all six targets.
 */
for (const target of TARGETS) {
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  const runner = !built || KNOWN_FAILING.has(target) ? test.fixme : test;
  runner(`maplibre-declarative [${target}]: nested + flat children union-merge with config-array (D-02 / D37-04)`, async ({
    page,
  }) => {
    await page.goto(`/?example=MapLibreDeclarative&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();

    // ---- 1. mount (the declarative children fed the same engine path) ----
    const mapRoot = page.locator('.maplibregl-map').first();
    await expect(mapRoot).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({
      timeout: 15_000,
    });

    // ---- 2. D-02 union via the $expose getMap() handle (all 6 targets) ----
    const layersReadout = mount.getByTestId('readout-union-layers');
    const sourcesReadout = mount.getByTestId('readout-union-sources');
    await expect(layersReadout).toHaveText('0');
    // Click after the style has loaded — applyLayers() is style-load gated, so
    // poll until all 3 layers + 2 sources are present in the live engine.
    await expect
      .poll(
        async () => {
          await mount.getByTestId('check-union').click();
          return Number((await layersReadout.textContent())?.trim() ?? '0');
        },
        { timeout: 15_000, intervals: [300, 600, 1200, 2000] },
      )
      .toBe(3);
    await expect(sourcesReadout).toHaveText('2');
  });
}

/**
 * Quick 261205-8kw — map-prefixed pointer emits.
 *
 * MapLibre's pointer emits (click, dblclick, contextmenu, mousemove, mouseenter,
 * mouseleave) were renamed mapClick / mapDblclick / ... because a same-named emit
 * collides with the NATIVE DOM event that bubbles out of the map canvas: an
 * Angular host `(click)` binds the component OUTPUT *and* the native listener, and
 * Lit's component listener unwraps `CustomEvent.detail`, so a native click hands
 * the consumer `MouseEvent.detail` (the click count) instead of the map payload.
 *
 * `MapLibreDemo` carries a native-named `@click` probe AND a `@map-click` probe on
 * `<MapLibre>`. One click on the canvas must fire map-click EXACTLY ONCE with the
 * structured payload, and the native-named listener must never receive the map
 * payload (readout-click-payload stays 0). Red against the unrenamed source:
 * readout-mapclick stays 0 and readout-click-payload is 1; clickCalls is 2 on
 * Angular + Lit (map output plus native click) and 1 elsewhere.
 */
for (const target of TARGETS) {
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  const runner = !built || KNOWN_FAILING.has(target) ? test.fixme : test;
  runner(`maplibre-map [${target}]: map pointer events are map-prefixed — mapClick fires once with the payload, a native-named click listener never gets it`, async ({
    page,
  }) => {
    await page.goto(`/?example=MapLibre&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();

    const canvas = page.locator('.maplibregl-canvas').first();
    await expect(canvas).toBeVisible({ timeout: 15_000 });

    // Readiness: the 3 marker pins mounted, so the map + wrapper are fully live.
    await expect
      .poll(async () => await page.locator('.rozie-demo-pin').count(), {
        timeout: 10_000,
        intervals: [200, 400, 800, 1600],
      })
      .toBe(3);

    const mapClick = mount.getByTestId('readout-mapclick');
    const clickPayload = mount.getByTestId('readout-click-payload');
    const clickCalls = mount.getByTestId('readout-click-calls');
    const mapClickLng = mount.getByTestId('readout-mapclick-lng');
    await expect(mapClick).toHaveText('0');
    await expect(clickPayload).toHaveText('0');

    // Top-left canvas corner: clear of the markers (near centre) and both
    // controls (top-right). Map centre is lng -77 at bearing 0, so lng < -77.
    await canvas.click({ position: { x: 30, y: 30 } });

    // Soft assertions so a red run reports every readout, not just the first.
    await expect
      .soft(mapClick, 'map-click fired with the structured payload')
      .toHaveText('1', { timeout: 5_000 });
    await page.waitForTimeout(750);
    await expect.soft(mapClick, 'map-click fired exactly once').toHaveText('1');
    await expect
      .soft(clickPayload, 'native-named click listener never got the map payload')
      .toHaveText('0');
    const lng = Number((await mapClickLng.textContent())?.trim());
    expect.soft(Number.isFinite(lng), 'payload lngLat.lng is a finite number').toBe(true);
    expect.soft(lng, 'top-left click is west of the map centre').toBeLessThan(-77);

    console.log(
      `[map-pointer-probe] ${target}: mapClick=${(await mapClick.textContent())?.trim()} ` +
        `clickPayload=${(await clickPayload.textContent())?.trim()} ` +
        `clickCalls=${(await clickCalls.textContent())?.trim()} ` +
        `mapClickLng=${(await mapClickLng.textContent())?.trim()}`,
    );
  });
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Quick 261205-9ly — behavioural probes for the pre-debut audit (F14 red half).
 *
 * `examples/demos/MapLibreBehaviorDemo.rozie` and the extended
 * `MapLibreDeclarativeDemo.rozie` expose one `data-testid` readout per probe. Every
 * cell uses `expect.soft` so a RED run reports every observed value, and ends with a
 * single `[maplibre-<cell>] <target>: k=v ...` console line (in a `finally`, so a
 * hard failure still logs what was read). Cells re-open the page between independent
 * sub-steps so one red step cannot poison the next.
 *
 * Expected RED values against the UNCHANGED source are listed per cell. A step whose
 * bug is timing-sensitive may read green on some targets; the log line says so and
 * the step stays as a regression pin.
 * ─────────────────────────────────────────────────────────────────────────────
 */

const sleep = (page: Page, ms: number) => page.waitForTimeout(ms);

async function until<T>(
  page: Page,
  read: () => Promise<T>,
  ok: (v: T) => boolean,
  ms = 3000,
  every = 250,
): Promise<T> {
  const end = Date.now() + ms;
  let v = await read();
  while (!ok(v) && Date.now() < end) {
    await sleep(page, every);
    v = await read();
  }
  return v;
}

function makeProbe(page: Page) {
  const mount = page.getByTestId('rozie-mount');
  const txt = async (id: string): Promise<string> => {
    try {
      return ((await mount.getByTestId(id).first().textContent({ timeout: 1500 })) ?? '').trim();
    } catch {
      return 'UNREACHABLE';
    }
  };
  const num = async (id: string): Promise<number> => Number(await txt(id));
  const press = async (id: string): Promise<void> => {
    await mount.getByTestId(id).first().click({ timeout: 5000 });
  };
  const pressSafe = async (id: string): Promise<boolean> => {
    try {
      await press(id);
      return true;
    } catch {
      return false;
    }
  };
  const canvasBox = async () => {
    const c = page.locator('.maplibregl-canvas').first();
    await c.scrollIntoViewIfNeeded();
    const b = await c.boundingBox();
    if (!b) throw new Error('no canvas bounding box');
    return b;
  };
  const markerBox = async () => {
    const m = page.locator('.maplibregl-marker').first();
    await m.scrollIntoViewIfNeeded();
    return await m.boundingBox();
  };
  const readLayers = async () => {
    if (!(await pressSafe('bh-check-layers'))) {
      return { source: 'UNREACHABLE', layer: 'UNREACHABLE', late: 'UNREACHABLE', baseA: 'UNREACHABLE', baseB: 'UNREACHABLE', version: 'UNREACHABLE', spy: 'UNREACHABLE' };
    }
    await sleep(page, 250);
    return {
      source: await txt('bh-has-user-source'),
      layer: await txt('bh-has-user-layer'),
      late: await txt('bh-has-late-layer'),
      baseA: await txt('bh-has-base-a'),
      baseB: await txt('bh-has-base-b'),
      version: await txt('bh-data-version'),
      spy: await txt('bh-spy-count'),
    };
  };
  const readLive = async () => {
    await press('bh-read-live');
    await sleep(page, 150);
    return {
      lng: await num('bh-live-lng'),
      lat: await num('bh-live-lat'),
      zoom: await num('bh-live-zoom'),
      bearing: await num('bh-live-bearing'),
      pitch: await num('bh-live-pitch'),
      dragRotate: await txt('bh-live-dragrotate'),
    };
  };
  return { mount, txt, num, press, pressSafe, canvasBox, markerBox, readLayers, readLive };
}

type Probe = ReturnType<typeof makeProbe>;

async function openBehavior(page: Page, target: string, query = ''): Promise<Probe> {
  await page.goto(`/?example=MapLibreBehavior&target=${target}${query}`);
  const p = makeProbe(page);
  await expect(p.mount).toBeVisible();
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 15_000 });
  // marker pin + popup body mount through the reactive portals (non-throwing waits).
  await until(page, async () => await page.locator('.bh-pin').count(), (n) => n === 1, 8000);
  await until(page, async () => await page.locator('.bh-popup-body').count(), (n) => n === 1, 8000);
  return p;
}

const logCell = (cell: string, target: string, r: Record<string, unknown>) => {
  console.log(
    `[maplibre-${cell}] ${target}: ` +
      Object.entries(r)
        .map(([k, v]) => `${k}=${v}`)
        .join(' '),
  );
};

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

for (const target of TARGETS) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  const runner = !built || KNOWN_FAILING.has(target) ? test.fixme : test;

  /**
   * CAMERA — F10 + options passthrough NIT + attribution NIT.
   * RED today: bounds write-back (center stays 0,0 / zoom 1), maxZoom clamp (bound zoom
   * stays 12), flight interruption (mid-flight model values win), dragRotate (live
   * handler enabled despite options), attribution (2 elements). GREEN pins: set-camera
   * settles exactly on both values (echo guard), bearing/pitch prop write and handle
   * jumpTo echo.
   */
  runner(`maplibre-behavior [${target}]: camera — bounds write-back, echo guard, maxZoom clamp, flight interruption, bearing/pitch, options toggles, attribution`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const r: Record<string, unknown> = {};
    try {
      const p = await openBehavior(page, target);

      // F10: `bounds` fit → models. RED: stays [0,0] / 1.
      const fitted = await until(
        page,
        async () => ({ lng: await p.num('bh-center-lng'), lat: await p.num('bh-center-lat'), zoom: await p.num('bh-zoom') }),
        (v) => v.lng > -78 && v.lng < -76 && v.zoom > 3,
        4000,
      );
      const liveFit = await p.readLive();
      r.bounds_bound = `${fitted.lng},${fitted.lat},z${fitted.zoom}`;
      r.bounds_live = `${liveFit.lng},${liveFit.lat},z${liveFit.zoom}`;
      expect.soft(fitted.lng > -78 && fitted.lng < -76, 'F10: bounds fit is written back to the bound center (lng in -78..-76)').toBe(true);
      expect.soft(fitted.zoom > 3, 'F10: bounds fit is written back to the bound zoom (> 3)').toBe(true);

      // option toggles / attribution (read while the page is fresh).
      const attribCount = await page.locator('.maplibregl-ctrl-attrib').count();
      r.dragrotate_live = liveFit.dragRotate;
      r.attribution_count = attribCount;
      expect.soft(liveFit.dragRotate, 'options: { dragRotate: false } leaves the live handler disabled').toBe('false');
      expect.soft(attribCount, "'attribution' in controls replaces the default (exactly one .maplibregl-ctrl-attrib)").toBe(1);

      // set center + zoom in ONE handler → settles exactly on both (echo guard, GREEN pin).
      await p.press('bh-set-camera');
      await sleep(page, 700);
      const sc = await p.readLive();
      const scBound = { lng: await p.num('bh-center-lng'), lat: await p.num('bh-center-lat'), zoom: await p.num('bh-zoom') };
      r.setcamera_live = `${sc.lng},${sc.lat},z${sc.zoom}`;
      r.setcamera_bound = `${scBound.lng},${scBound.lat},z${scBound.zoom}`;
      expect.soft(near(sc.lng, -76, 1e-4) && near(sc.lat, 38, 1e-4) && near(sc.zoom, 6, 1e-3), 'set-camera: live map settles on [-76, 38] z6').toBe(true);
      expect.soft(near(scBound.lng, -76, 1e-6) && near(scBound.lat, 38, 1e-6) && near(scBound.zoom, 6, 1e-6), 'set-camera: bound models hold exactly [-76, 38] z6 (no echo drift)').toBe(true);

      // maxZoom clamp echo. RED: bound zoom stays 12 while the live map clamps to 8.
      await p.press('bh-set-zoom-over');
      const clamped = await until(page, async () => await p.num('bh-zoom'), (z) => z === 8, 3000);
      const clampLive = await p.readLive();
      r.clamp_bound_zoom = clamped;
      r.clamp_live_zoom = clampLive.zoom;
      expect.soft(clampLive.zoom, 'zoom 12 with maxZoom 8: the live map clamps to 8').toBe(8);
      expect.soft(clamped, 'F10: the clamped zoom (8) is echoed back into the bound model').toBe(8);

      // prop write 300 ms into a handle flyTo keeps the prop values. RED where
      // reproducible: the stopped flight's moveend echoes mid-flight values over them.
      await p.press('bh-fly');
      await sleep(page, 300);
      await p.press('bh-set-camera-b');
      await sleep(page, 3000);
      const fb = await p.readLive();
      const fbBound = { lng: await p.num('bh-center-lng'), lat: await p.num('bh-center-lat'), zoom: await p.num('bh-zoom') };
      r.fly_live = `${fb.lng},${fb.lat},z${fb.zoom}`;
      r.fly_bound = `${fbBound.lng},${fbBound.lat},z${fbBound.zoom}`;
      expect.soft(near(fb.lng, -70, 1e-3) && near(fb.lat, 41, 1e-3) && near(fb.zoom, 5, 1e-3), 'flight interruption: live map lands on the prop write [-70, 41] z5').toBe(true);
      expect.soft(near(fbBound.lng, -70, 1e-3) && near(fbBound.lat, 41, 1e-3) && near(fbBound.zoom, 5, 1e-3), 'flight interruption: bound models keep the prop write (no mid-flight values)').toBe(true);

      // bearing / pitch: prop write reaches the live map; handle jumpTo echoes (GREEN pins).
      await p.press('bh-set-bearing-pitch');
      await sleep(page, 700);
      const bp = await p.readLive();
      r.bearingpitch_live = `${bp.bearing},${bp.pitch}`;
      expect.soft(near(bp.bearing, 45, 1e-3) && near(bp.pitch, 30, 1e-3), 'bearing/pitch prop write reaches the live map (45 / 30)').toBe(true);
      await p.press('bh-handle-bearing-pitch');
      const echoed = await until(
        page,
        async () => ({ b: await p.num('bh-bearing'), pt: await p.num('bh-pitch') }),
        (v) => v.b === 90 && v.pt === 10,
        3000,
      );
      r.handle_bearingpitch_bound = `${echoed.b},${echoed.pt}`;
      expect.soft(echoed.b === 90 && echoed.pt === 10, 'handle jumpTo({bearing:90,pitch:10}) echoes into the bound bearing/pitch').toBe(true);
    } finally {
      logCell('behavior-camera', target, r);
    }
  });

  /**
   * SOURCES — F1 (style swap, setData during load), F2 (setData churn), F8 (malformed
   * source, runs LAST). Observed RED against the unchanged source: the user source and
   * layer are lost after the swap (all 6); a second setData issued while the first is
   * still loading is dropped, version stays 4 (all 6 — the DETERMINISTIC F1 probe); the
   * spy count is 1, not 0 (all 6); the late layer is absent (all 6; React unmounts the
   * whole demo, the others log a pageerror or swallow it). The two timing-sensitive F1
   * variants (setData in the same handler as a jumpTo, and one rAF after it) read GREEN
   * everywhere except the same-handler step on Angular — they stay as regression pins.
   */
  runner(`maplibre-behavior [${target}]: sources — style swap, setData during load, setData churn, malformed source`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const r: Record<string, unknown> = {};
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    try {
      // A. style swap (F1)
      let p = await openBehavior(page, target);
      const base = await until(page, () => p.readLayers(), (v) => v.layer === 'true', 8000);
      r.baseline = `source=${base.source} layer=${base.layer} version=${base.version}`;
      expect.soft(base.layer, 'baseline: the user layer is present after mount').toBe('true');
      await p.press('bh-swap-style');
      await sleep(page, 1200);
      const swapped = await until(page, () => p.readLayers(), (v) => v.baseB === 'true' && v.layer === 'true', 4000);
      r.swap = `baseB=${swapped.baseB} baseA=${swapped.baseA} source=${swapped.source} layer=${swapped.layer}`;
      expect.soft(swapped.baseB, 'style swap landed (style B base layer present)').toBe('true');
      expect.soft(swapped.source, 'F1: the user source survives a mapStyle swap').toBe('true');
      expect.soft(swapped.layer, 'F1: the user layer survives a mapStyle swap').toBe('true');

      // B. setData issued with a jumpTo (same handler) and one frame after it (F1).
      p = await openBehavior(page, target);
      await until(page, () => p.readLayers(), (v) => v.layer === 'true', 8000);
      await p.press('bh-update-data');
      const v2 = await until(page, () => p.readLayers(), (v) => v.version === '2', 3000);
      r.update_data_same_handler = `version=${v2.version}`;
      expect.soft(v2.version, 'F1: setData issued in the same handler as a jumpTo lands (version 2)').toBe('2');
      await p.press('bh-update-data-loading');
      const v3 = await until(page, () => p.readLayers(), (v) => v.version === '3', 3000);
      r.update_data_during_load = `version=${v3.version}`;
      expect.soft(v3.version, 'F1: setData issued while tiles are loading lands (version 3)').toBe('3');
      // deterministic variant: a big collection, then a second update 40 ms later while
      // the worker is still indexing it (isStyleLoaded() false). RED: version stays 4.
      await p.press('bh-update-data-chain');
      const v5 = await until(page, () => p.readLayers(), (v) => v.version === '5', 4000, 400);
      r.update_data_chain = `version=${v5.version}`;
      expect.soft(v5.version, 'F1: a second setData issued while the first is still loading lands (version 5)').toBe('5');

      // C. setData churn (F2): changing only a layer paint must not re-send an unchanged source.
      p = await openBehavior(page, target);
      await until(page, () => p.readLayers(), (v) => v.layer === 'true', 8000);
      await p.press('bh-arm-spy-and-repaint');
      await sleep(page, 1200);
      const spied = await p.readLayers();
      r.spy = `count=${spied.spy} layer=${spied.layer}`;
      expect.soft(spied.spy, 'F2: an unchanged GeoJSON source is not re-sent through setData (spy count 0)').toBe('0');

      // D. malformed / not-yet-loaded source (F8) — LAST: React may unmount the demo.
      p = await openBehavior(page, target);
      await until(page, () => p.readLayers(), (v) => v.layer === 'true', 8000);
      const pressed = await p.pressSafe('bh-bad-source');
      await sleep(page, 1500);
      const late = await until(page, () => p.readLayers(), (v) => v.late === 'true', 3000);
      r.bad_source = `pressed=${pressed} late=${late.late} user=${late.layer} pageErrors=${pageErrors.length}`;
      expect.soft(late.late, 'F8: a spec-less source does not abort the reconcile — the later valid layer lands').toBe('true');
    } finally {
      if (pageErrors.length) r.pageerror_first = pageErrors[0].slice(0, 90);
      logCell('behavior-sources', target, r);
    }
  });

  /**
   * OVERLAYS — F7. RED: popupClose 0 / '' and no reopen; markerDragend 0, marker snaps
   * back on a reconcile; anchor class absent after reconfigure and the marker still drags.
   */
  runner(`maplibre-behavior [${target}]: overlays — popup close/reopen, marker drag, marker reconfigure`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const r: Record<string, unknown> = {};
    try {
      const p = await openBehavior(page, target);
      const popupBody = page.locator('.bh-popup-body');
      r.popup_initial = await popupBody.count();
      expect.soft(r.popup_initial, 'the popup renders').toBe(1);

      // popup X → popupClose, then re-supplying the array reopens it.
      await page.locator('.maplibregl-popup-close-button').first().click({ timeout: 3000 }).catch(() => undefined);
      const closed = await until(page, async () => await popupBody.count(), (n) => n === 0, 2000);
      await sleep(page, 300);
      r.popup_after_x = closed;
      r.popupclose_count = await p.txt('bh-ev-popupclose');
      r.popupclose_id = await p.txt('bh-popupclose-id');
      expect.soft(closed, 'clicking the popup X hides it').toBe(0);
      expect.soft(r.popupclose_count, 'F7: popupClose emitted once').toBe('1');
      expect.soft(r.popupclose_id, 'F7: popupClose carries the entry id').toBe('p1');
      await p.press('bh-reopen-popups');
      const reopened = await until(page, async () => await popupBody.count(), (n) => n === 1, 2000);
      r.popup_after_reopen = reopened;
      expect.soft(reopened, 'F7: re-supplying the popups array shows the popup again').toBe(1);

      // draggable marker → markerDragend, controlled write-back keeps it put.
      const b0 = await p.markerBox();
      if (b0) {
        const sx = b0.x + b0.width / 2;
        const sy = b0.y + b0.height / 2;
        await page.mouse.move(sx, sy);
        await page.mouse.down();
        await page.mouse.move(sx + 90, sy + 70, { steps: 8 });
        await page.mouse.up();
      }
      await sleep(page, 500);
      const b1 = await p.markerBox();
      r.marker_drag_dx = b0 && b1 ? Math.round(b1.x - b0.x) : 'nobox';
      r.markerdragend_count = await p.txt('bh-ev-markerdragend');
      r.markerdrag_lng = await p.txt('bh-markerdrag-lng');
      expect.soft(r.markerdragend_count, 'F7: markerDragend emitted once').toBe('1');
      const dragLng = Number(r.markerdrag_lng);
      expect.soft(Number.isFinite(dragLng) && dragLng > -79.5, 'F7: markerDragend carries a moved lng (east of -79.5)').toBe(true);
      await p.press('bh-touch-markers');
      await sleep(page, 500);
      const b2 = await p.markerBox();
      r.marker_after_reconcile_dx = b1 && b2 ? Math.round(b2.x - b1.x) : 'nobox';
      expect.soft(b1 && b2 && Math.abs(b2.x - b1.x) < 3, 'F7: after the write-back + a reconcile the marker stays where it was dropped').toBe(true);

      // reconfigure: anchor bottom / offset / draggable false.
      await p.press('bh-reconfigure-marker');
      await sleep(page, 500);
      const anchorBottom = await page.locator('.maplibregl-marker-anchor-bottom').count();
      r.anchor_bottom_count = anchorBottom;
      expect.soft(anchorBottom, 'F7: the reconfigured marker gets the anchor-bottom class').toBe(1);
      const b3 = await p.markerBox();
      const popupBox = () => page.locator('.bh-popup-body').first().boundingBox();
      const pb3 = await popupBox();
      const dragendBefore = await p.txt('bh-ev-markerdragend');
      if (b3) {
        const sx = b3.x + b3.width / 2;
        const sy = b3.y + b3.height / 2;
        await page.mouse.move(sx, sy);
        await page.mouse.down();
        await page.mouse.move(sx + 60, sy + 60, { steps: 6 });
        await page.mouse.up();
      }
      await sleep(page, 1200);
      const b4 = await p.markerBox();
      const pb4 = await popupBox();
      // A drag that starts on a NON-draggable marker is a plain map drag-pan (the pointer
      // is over the canvas container, so MapLibre pans the map, with inertia): the
      // marker legitimately moves on screen WITH the map. "Moves nothing" therefore
      // means "not dragged relative to the map": it keeps its offset to another
      // geo-anchored overlay (the popup, same pan) and emits no further markerDragend.
      // (The first form of this assertion compared raw screen x and read +195..249 px on
      // all six targets purely because of the pan — see 261205-9ly-T2-NOTES.md.)
      const markerDx = b3 && b4 ? b4.x - b3.x : NaN;
      const popupDx = pb3 && pb4 ? pb4.x - pb3.x : NaN;
      r.nondraggable_dx = Number.isFinite(markerDx) ? Math.round(markerDx) : 'nobox';
      r.nondraggable_popup_dx = Number.isFinite(popupDx) ? Math.round(popupDx) : 'nobox';
      r.nondraggable_dragend_count = await p.txt('bh-ev-markerdragend');
      expect.soft(
        Number.isFinite(markerDx) && Number.isFinite(popupDx) && Math.abs(markerDx - popupDx) < 3,
        'F7: draggable:false → a later drag attempt does not drag the marker relative to the map (it moves exactly like the popup)',
      ).toBe(true);
      expect.soft(r.nondraggable_dragend_count, 'F7: draggable:false → no further markerDragend').toBe(dragendBefore);
    } finally {
      logCell('behavior-overlays', target, r);
    }
  });

  /**
   * POINTER — D-1 + features fill. RED: drag counters 0 (drag family not yet renamed),
   * bh-mapclick-features 0 (always []). GREEN pins: hover enter/leave 1/1, contextmenu,
   * dblclick, lifecycle counters.
   */
  runner(`maplibre-behavior [${target}]: pointer — drag family, hover, click features, contextmenu, dblclick, lifecycle counters`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const r: Record<string, unknown> = {};
    try {
      const p = await openBehavior(page, target);
      await until(page, () => p.readLayers(), (v) => v.layer === 'true', 8000);
      await until(page, async () => await p.num('bh-ev-idle'), (n) => n >= 1, 6000);
      await sleep(page, 800);

      // hover in the user polygon (canvas centre), then out (bottom-left corner).
      let box = await p.canvasBox();
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      await page.mouse.move(cx - 40, cy + 30);
      await page.mouse.move(cx, cy, { steps: 5 });
      const enter = await until(page, async () => await p.txt('bh-ev-mapmouseenter'), (v) => v === '1', 3000);
      await page.mouse.move(box.x + 20, box.y + box.height - 20, { steps: 8 });
      const leave = await until(page, async () => await p.txt('bh-ev-mapmouseleave'), (v) => v === '1', 3000);
      r.hover = `enter=${enter} leave=${leave}`;
      expect.soft(enter, 'hover inside the polygon: mapMouseenter 1').toBe('1');
      expect.soft(leave, 'hover outside the polygon: mapMouseleave 1').toBe('1');

      // click inside the polygon → payload.features filled over interactiveLayerIds.
      await page.mouse.move(cx, cy, { steps: 4 });
      await page.mouse.click(cx, cy);
      await sleep(page, 500);
      r.click = `mapClick=${await p.txt('bh-ev-mapclick')} features=${await p.txt('bh-mapclick-features')}`;
      expect.soft(await p.txt('bh-ev-mapclick'), 'map click: mapClick 1').toBe('1');
      expect.soft(Number(await p.txt('bh-mapclick-features')) >= 1, 'D-features: a click inside the polygon carries >= 1 feature').toBe(true);

      // right-click → mapContextmenu 1.
      await page.mouse.click(cx, cy, { button: 'right' });
      await sleep(page, 400);
      r.contextmenu = await p.txt('bh-ev-mapcontextmenu');
      expect.soft(r.contextmenu, 'right-click: mapContextmenu 1').toBe('1');

      // real mouse drag on the canvas → the drag family (D-1) + the bound center moves.
      const lngBefore = await p.num('bh-center-lng');
      box = await p.canvasBox();
      const dx0 = box.x + 120;
      const dy0 = box.y + box.height - 70;
      await page.mouse.move(dx0, dy0);
      await page.mouse.down();
      await page.mouse.move(dx0 + 120, dy0 - 30, { steps: 8 });
      await page.mouse.up();
      await sleep(page, 900);
      const lngAfter = await until(page, async () => await p.num('bh-center-lng'), (v) => v !== lngBefore, 3000);
      r.drag = `dragstart=${await p.txt('bh-ev-mapdragstart')} drag=${await p.txt('bh-ev-mapdrag')} dragend=${await p.txt('bh-ev-mapdragend')} lngBefore=${lngBefore} lngAfter=${lngAfter}`;
      expect.soft(await p.txt('bh-ev-mapdragstart'), 'D-1: mapDragstart 1 on a real drag').toBe('1');
      expect.soft(Number(await p.txt('bh-ev-mapdrag')) >= 1, 'D-1: mapDrag >= 1').toBe(true);
      expect.soft(await p.txt('bh-ev-mapdragend'), 'D-1: mapDragend 1').toBe('1');
      expect.soft(lngAfter !== lngBefore, 'the drag moved the bound center').toBe(true);

      // double-click LAST (it zooms).
      box = await p.canvasBox();
      await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
      await sleep(page, 900);
      r.dblclick = await p.txt('bh-ev-mapdblclick');
      expect.soft(r.dblclick, 'double-click: mapDblclick 1').toBe('1');

      const life: Record<string, number> = {};
      for (const id of ['load', 'idle', 'styledata', 'sourcedata', 'moveend', 'zoomend']) {
        life[id] = await p.num(`bh-ev-${id}`);
        expect.soft(life[id] >= 1, `lifecycle counter ${id} >= 1`).toBe(true);
      }
      r.lifecycle = Object.entries(life).map(([k, v]) => `${k}:${v}`).join(',');
      r.errors = `${await p.txt('bh-ev-error')} ${await p.txt('bh-last-error')}`;
    } finally {
      logCell('behavior-pointer', target, r);
    }
  });

  /**
   * EXPOSE — all 15 handle verbs (green pin; on Angular this is the expose-path proof).
   */
  runner(`maplibre-behavior [${target}]: expose — all 15 handle verbs`, async ({ page }) => {
    test.setTimeout(60_000);
    const r: Record<string, unknown> = {};
    try {
      const p = await openBehavior(page, target);
      await until(page, () => p.readLayers(), (v) => v.layer === 'true', 8000);
      await until(page, async () => await p.num('bh-ev-idle'), (n) => n >= 1, 6000);
      await sleep(page, 1000);
      await p.press('bh-run-verbs');
      await sleep(page, 300);
      r.first = `ok=${await p.txt('bh-verbs-ok')} fail=[${await p.txt('bh-verbs-fail')}]`;
      if ((await p.txt('bh-verbs-ok')) !== '15') {
        await p.press('bh-run-verbs');
        await sleep(page, 300);
        r.retry = `ok=${await p.txt('bh-verbs-ok')} fail=[${await p.txt('bh-verbs-fail')}]`;
      }
      expect.soft(await p.txt('bh-verbs-ok'), 'all 15 $expose verbs behave').toBe('15');
      expect.soft(await p.txt('bh-verbs-fail'), 'no verb failed').toBe('');
    } finally {
      logCell('behavior-expose', target, r);
    }
  });

  /**
   * DECLARATIVE — Source/Layer update, unmount, rename, config reconcile (F3, F9).
   * RED: circles stays after the id rename; pts stays after the source rename (where
   * reproducible); arr-vec absent (kebab source-layer dropped); config layer type /
   * filter / zoom range / beforeId ignored; vector source maxzoom change ignored;
   * removing a referenced source leaves it. GREEN pins: unmount/remount, recolor.
   */
  runner(`maplibre-declarative [${target}]: Source/Layer update, unmount, rename, config reconcile`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const r: Record<string, unknown> = {};
    try {
      await page.goto(`/?example=MapLibreDeclarative&target=${target}`);
      const p = makeProbe(page);
      await expect(p.mount).toBeVisible();
      await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 15_000 });
      const ids = [
        'readout-union-layers', 'readout-union-sources', 'dc-has-circles', 'dc-has-circles2', 'dc-has-pts', 'dc-has-pts2',
        'dc-has-arr', 'dc-has-arr-vec', 'dc-has-arr-pts', 'dc-has-vec', 'dc-circle-color', 'dc-circles2-source',
        'dc-arr-pts-type', 'dc-arr-pts-filter', 'dc-arr-pts-min', 'dc-arr-pts-max', 'dc-arr-pts-before-fill', 'dc-vec-maxzoom',
        'dc-has-vec-line', 'dc-vec-line-source-layer', 'dc-vec-line-filter', 'dc-vec-line-min', 'dc-vec-line-max', 'dc-vec-line-meta',
      ];
      const snap = async (): Promise<Record<string, string>> => {
        if (!(await p.pressSafe('check-union'))) return { UNREACHABLE: 'true' };
        await sleep(page, 200);
        const out: Record<string, string> = {};
        for (const id of ids) out[id] = await p.txt(id);
        return out;
      };
      const short = (s: Record<string, string>, keys: string[]) => keys.map((k) => `${k.replace('dc-', '')}=${s[k]}`).join(',');

      // 0. initial union + the vector config layer (F3: kebab 'source-layer').
      const init = await until(page, snap, (s) => s['readout-union-layers'] === '3' && s['readout-union-sources'] === '2', 15_000, 500);
      r.initial = `union=${init['readout-union-layers']}/${init['readout-union-sources']} ${short(init, ['dc-has-vec', 'dc-has-arr-vec'])}`;
      expect.soft(init['readout-union-layers'], 'D-02: 3 layers').toBe('3');
      expect.soft(init['readout-union-sources'], 'D-02: 2 sources').toBe('2');
      expect.soft(init['dc-has-vec'], 'the vector source is present').toBe('true');
      expect.soft(init['dc-has-arr-vec'], "F3: a config layer with the kebab 'source-layer' key is added").toBe('true');

      // 0b. nested <Layer> on a vector <Source> carrying sourceLayer / filter / minzoom /
      // maxzoom / metadata (green-only feature probe: the new <Layer> props).
      const vl = await until(page, snap, (s) => s['dc-has-vec-line'] === 'true', 8000, 500);
      r.vec_line = short(vl, ['dc-has-vec-line', 'dc-vec-line-source-layer', 'dc-vec-line-filter', 'dc-vec-line-min', 'dc-vec-line-max', 'dc-vec-line-meta']);
      expect.soft(vl['dc-has-vec-line'], 'a nested <Layer source-layer> on a vector <Source> is added').toBe('true');
      expect.soft(vl['dc-vec-line-source-layer'], '<Layer sourceLayer> reaches the live layer').toBe('roads');
      expect.soft(vl['dc-vec-line-filter'], '<Layer :filter> reaches getFilter').toBe('["==",["get","kind"],"a"]');
      expect.soft(vl['dc-vec-line-min'], '<Layer :minzoom> reaches the live layer').toBe('1');
      expect.soft(vl['dc-vec-line-max'], '<Layer :maxzoom> reaches the live layer').toBe('12');
      expect.soft(vl['dc-vec-line-meta'], '<Layer :metadata> reaches the live layer').toBe('{"tag":"x"}');
      await p.press('mutate-vec-line');
      const vm = await until(page, snap, (s) => s['dc-vec-line-min'] === '3', 3000);
      await sleep(page, 300);
      const vm2 = await snap();
      r.vec_line_mutated = short(vm2, ['dc-vec-line-filter', 'dc-vec-line-min']);
      expect.soft(vm['dc-vec-line-min'], 'changing <Layer :minzoom> reaches getLayer().minzoom').toBe('3');
      expect.soft(vm2['dc-vec-line-filter'], 'changing <Layer :filter> reaches getFilter').toBe('["==",["get","kind"],"b"]');

      // 1. recolor (green pin).
      await p.press('recolor');
      const rc = await until(page, snap, (s) => s['dc-circle-color'].toLowerCase().includes('2563eb'), 3000);
      r.recolor = rc['dc-circle-color'];
      expect.soft(rc['dc-circle-color'].toLowerCase(), 'recolor reaches the live circle-color').toContain('2563eb');

      // 2. unmount / remount the nested <Layer> (green pin).
      await p.press('toggle-circles');
      const off = await until(page, snap, (s) => s['dc-has-circles'] === 'false', 3000);
      await p.press('toggle-circles');
      const on = await until(page, snap, (s) => s['dc-has-circles'] === 'true', 3000);
      r.toggle = `off=${off['dc-has-circles']} on=${on['dc-has-circles']}`;
      expect.soft(off['dc-has-circles'], 'unmounting the <Layer> removes it').toBe('false');
      expect.soft(on['dc-has-circles'], 'remounting the <Layer> re-adds it').toBe('true');

      // 3. <Layer :id> rename (F9).
      await p.press('rename-circles');
      const rl = await until(page, snap, (s) => s['dc-has-circles2'] === 'true' && s['dc-has-circles'] === 'false', 3000);
      r.rename_layer = short(rl, ['dc-has-circles', 'dc-has-circles2']);
      expect.soft(rl['dc-has-circles2'], 'the renamed layer id is added').toBe('true');
      expect.soft(rl['dc-has-circles'], 'F9: the OLD layer id is removed').toBe('false');

      // 4. <Source :id> rename (F9) and the nested <Layer> re-bind (Quick 261205-m0z, D-04):
      //    the Source provides a LIVE getter over its `id` prop, so the nested Layer must
      //    follow the rename and report the NEW source id (the emitter owns this on React
      //    and Lit; Layer.rozie / Source.rozie carry no workaround).
      await p.press('rename-source');
      await until(page, snap, (s) => s['dc-has-pts2'] === 'true' && s['dc-has-pts'] === 'false', 3000);
      const rs = await until(page, snap, (s) => s['dc-circles2-source'] === 'pts2', 4000);
      r.rename_source = `${short(rs, ['dc-has-pts', 'dc-has-pts2'])} circles2.source=${rs['dc-circles2-source']}`;
      expect.soft(rs['dc-has-pts2'], 'the renamed source id is added').toBe('true');
      expect.soft(rs['dc-has-pts'], 'F9: the OLD source id is removed').toBe('false');
      expect.soft(rs['dc-circles2-source'], 'D-04: the nested <Layer> re-binds to the renamed <Source> (reports pts2)').toBe('pts2');

      // 5. config layer mutation on an existing layer (F3).
      await p.press('mutate-config');
      const mc = await until(page, snap, (s) => s['dc-arr-pts-type'] === 'symbol', 3000);
      await sleep(page, 400);
      const mc2 = await snap();
      r.mutate_config = short(mc2, ['dc-arr-pts-type', 'dc-arr-pts-filter', 'dc-arr-pts-min', 'dc-arr-pts-max', 'dc-arr-pts-before-fill']);
      expect.soft(mc['dc-arr-pts-type'], 'F3: a config layer type change re-adds it with the new type').toBe('symbol');
      expect.soft(mc2['dc-arr-pts-filter'], 'F3: a config layer filter reaches getFilter').toBe('["==",["geometry-type"],"Point"]');
      expect.soft(mc2['dc-arr-pts-min'], 'F3: minzoom reaches the live layer').toBe('2');
      expect.soft(mc2['dc-arr-pts-max'], 'F3: maxzoom reaches the live layer').toBe('10');
      expect.soft(mc2['dc-arr-pts-before-fill'], "F3: beforeId 'fill' moves the layer below fill in getLayersOrder").toBe('true');

      // 6. vector source maxzoom change must re-add the source (F9).
      await p.press('swap-vec-spec');
      const sv = await until(page, snap, (s) => s['dc-vec-maxzoom'] === '12', 3000);
      r.swap_vec = `maxzoom=${sv['dc-vec-maxzoom']} ${short(sv, ['dc-has-vec', 'dc-has-arr-vec'])}`;
      expect.soft(sv['dc-vec-maxzoom'], 'F9: a non-GeoJSON spec change re-adds the source (maxzoom 12)').toBe('12');

      // 7. remove a source a config layer still references (F9).
      await p.press('drop-arr-source');
      const da = await until(page, snap, (s) => s['dc-has-arr'] === 'false', 3000);
      r.drop_arr = short(da, ['dc-has-arr', 'dc-has-arr-pts']);
      expect.soft(da['dc-has-arr'], 'F9: the referenced source is removed').toBe('false');
      expect.soft(da['dc-has-arr-pts'], 'F9: its dependent config layer is removed first').toBe('false');
    } finally {
      logCell('declarative', target, r);
    }
  });
}

/**
 * REGISTRY DROP-TWO — quick 261205-m0z (D-02). Two nested <Layer>s unmounted in ONE state
 * change must BOTH leave the map. On React the parent's registry `unregister` was
 * `const n = { ...$data.layerReg }; delete n[id]; $data.layerReg = n`, which lowered to
 * `setLayerReg(n)` over a copy of the render-time registry: the second unregister of the
 * same commit overwrote the first and one layer stayed on the map. No screenshot here.
 */
for (const target of TARGETS) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  const runner = !built || KNOWN_FAILING.has(target) ? test.fixme : test;
  runner(`maplibre-declarative [${target}]: dropping two <Layer>s in one commit removes both`, async ({ page }) => {
    test.setTimeout(90_000);
    const r: Record<string, unknown> = {};
    try {
      await page.goto(`/?example=MapLibreDeclarative&target=${target}`);
      const p = makeProbe(page);
      await expect(p.mount).toBeVisible();
      await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 15_000 });
      const snap = async (): Promise<Record<string, string>> => {
        if (!(await p.pressSafe('check-union'))) return { UNREACHABLE: 'true' };
        await sleep(page, 200);
        return {
          circles: await p.txt('dc-has-circles'),
          vecLine: await p.txt('dc-has-vec-line'),
        };
      };
      const before = await until(page, snap, (s) => s.circles === 'true' && s.vecLine === 'true', 15_000, 500);
      r.before = `circles=${before.circles} vecLine=${before.vecLine}`;
      expect.soft(before.circles, 'baseline: the nested circles layer is on the map').toBe('true');
      expect.soft(before.vecLine, 'baseline: the nested vec-line layer is on the map').toBe('true');

      await p.press('drop-two-layers');
      const after = await until(page, snap, (s) => s.circles === 'false' && s.vecLine === 'false', 5000, 500);
      await sleep(page, 400);
      const settled = await snap();
      r.after = `circles=${settled.circles} vecLine=${settled.vecLine}`;
      expect.soft(after.circles, 'D-02: the first dropped layer is removed').toBe('false');
      expect.soft(settled.circles, 'D-02: the first dropped layer stays removed').toBe('false');
      expect.soft(settled.vecLine, 'D-02: the second dropped layer is removed too (not resurrected by a stale registry write)').toBe('false');
    } finally {
      logCell('declarative-drop-two', target, r);
    }
  });
}

/**
 * LIT RECONNECT — F5. Lit re-runs the mount body (`firstUpdated`) on a disconnect +
 * reconnect with the SAME element, but the component-scope `featureListeners` Map is
 * not cleared by teardown, so the layer-scoped hover listeners are never re-registered
 * on the fresh engine instance. RED today: mapMouseenter does not increment.
 */
{
  const target = 'lit' as const;
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  const runner = !built || KNOWN_FAILING.has(target) ? test.fixme : test;
  runner(`maplibre-behavior [${target}]: hover survives a disconnect/reconnect`, async ({ page }) => {
    test.setTimeout(90_000);
    const r: Record<string, unknown> = {};
    try {
      const p = await openBehavior(page, target);
      await until(page, () => p.readLayers(), (v) => v.layer === 'true', 8000);
      await until(page, async () => await p.num('bh-ev-idle'), (n) => n >= 1, 6000);
      await sleep(page, 800);

      const hover = async () => {
        const box = await p.canvasBox();
        await page.mouse.move(box.x + 20, box.y + box.height - 20);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
        await sleep(page, 500);
        await page.mouse.move(box.x + 20, box.y + box.height - 20, { steps: 6 });
        await sleep(page, 300);
      };
      await hover();
      const before = await until(page, async () => await p.num('bh-ev-mapmouseenter'), (n) => n >= 1, 3000);
      r.enter_before_reconnect = before;
      expect.soft(before, 'baseline: hover increments mapMouseenter').toBeGreaterThanOrEqual(1);

      // detach + re-insert the <rozie-map-libre> element at the same position.
      const found = await page.evaluate(async () => {
        const deep = (root: any, sel: string): Element | null => {
          const hit = root.querySelector?.(sel);
          if (hit) return hit;
          for (const el of root.querySelectorAll?.('*') ?? []) {
            if ((el as Element).shadowRoot) {
              const h = deep((el as Element).shadowRoot, sel);
              if (h) return h;
            }
          }
          return null;
        };
        const el = deep(document, 'rozie-map-libre');
        if (!el || !el.parentNode) return false;
        (window as any).__bhOldCanvas = deep(document, '.maplibregl-canvas');
        const parent = el.parentNode;
        const next = el.nextSibling;
        parent.removeChild(el);
        await new Promise((res) => setTimeout(res, 100));
        parent.insertBefore(el, next);
        return true;
      });
      r.reinserted = found;
      expect.soft(found, 'found and re-inserted the rozie-map-libre element').toBe(true);
      const fresh = await page
        .waitForFunction(
          () => {
            const deep = (root: any, sel: string): Element | null => {
              const hit = root.querySelector?.(sel);
              if (hit) return hit;
              for (const el of root.querySelectorAll?.('*') ?? []) {
                if ((el as Element).shadowRoot) {
                  const h = deep((el as Element).shadowRoot, sel);
                  if (h) return h;
                }
              }
              return null;
            };
            const c = deep(document, '.maplibregl-canvas');
            return !!c && c !== (window as any).__bhOldCanvas;
          },
          undefined,
          { timeout: 10_000 },
        )
        .then(() => true)
        .catch(() => false);
      r.fresh_canvas = fresh;
      expect.soft(fresh, 'the reconnect mounted a fresh engine canvas').toBe(true);
      const layers = await until(page, () => p.readLayers(), (v) => v.layer === 'true', 8000);
      r.user_layer_after_reconnect = layers.layer;
      await sleep(page, 800);

      await hover();
      const after = await until(page, async () => await p.num('bh-ev-mapmouseenter'), (n) => n > before, 3000);
      r.enter_after_reconnect = after;
      expect.soft(after, 'F5: hover still increments mapMouseenter after a Lit reconnect').toBeGreaterThan(before);
    } finally {
      logCell('behavior-lit-reconnect', target, r);
    }
  });
}
