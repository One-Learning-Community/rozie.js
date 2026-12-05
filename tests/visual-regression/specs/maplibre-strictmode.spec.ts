import { test, expect } from '@playwright/test';

/**
 * Quick 261205-9ly — F5 (pre-debut audit): the MapLibre wrapper's layer-scoped hover
 * listeners (`featureListeners`) are component-scope state that teardown never clears.
 *
 * React StrictMode double-invokes every effect in development (mount → cleanup →
 * mount, against the SAME component instance — not a real unmount+remount). The
 * second mount builds a fresh engine instance, but `reconcileInteractive` sees the
 * stale `featureListeners` entry for `user-fill`, skips registering on the new
 * instance, and `mapMouseenter` / `mapMouseleave` never fire again.
 *
 * Needs the DEV-mode React server (see playwright.strictmode.config.ts) — StrictMode's
 * double-invoke is a no-op in the production `vite build` output the main config serves.
 * RED against the unchanged source: hover count 0. GREEN afterwards. Also asserts the
 * double-invoke left exactly one canvas, one marker pin and one popup body.
 */
test('maplibre StrictMode [react]: hover survives the dev double-invoke; no duplicate canvas / marker / popup', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/react/host/entry.react.html?example=MapLibreBehavior&target=react&strict=1');
  const mount = page.getByTestId('rozie-mount');
  await expect(mount).toBeVisible();
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 15_000 });

  const txt = async (id: string) => ((await mount.getByTestId(id).first().textContent({ timeout: 1500 }).catch(() => null)) ?? 'UNREACHABLE').trim();
  const check = mount.getByTestId('bh-check-layers');

  // wait for the user layer to land (style.load gated reconcile), non-throwing.
  let layer = 'false';
  for (let i = 0; i < 24 && layer !== 'true'; i += 1) {
    await check.click({ timeout: 3000 }).catch(() => undefined);
    await page.waitForTimeout(250);
    layer = await txt('bh-has-user-layer');
    if (layer !== 'true') await page.waitForTimeout(250);
  }
  await page.waitForTimeout(1000);

  // Put the camera on the polygon explicitly. Under StrictMode's dev double-invoke the
  // React emitter's `$watch` first-run guard (`_watchNFirst` ref) is spent by the first
  // pass, so on the replayed pass EVERY camera watch fires once at mount with the initial
  // model values ([0,0] / 1) and yanks the `bounds`-fitted camera off the polygon — a
  // hover at the canvas centre would then miss it for a reason unrelated to the hover
  // listeners under test (EMITTER-BACKLOG, see 261205-9ly-T2-NOTES.md). A model write
  // through set-camera ([-76, 38] z6) puts the polygon under the canvas centre again.
  await mount.getByTestId('bh-set-camera').click({ timeout: 3000 });
  await page.waitForTimeout(1000);

  const canvas = page.locator('.maplibregl-canvas').first();
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('no canvas box');
  await page.mouse.move(box.x + 20, box.y + box.height - 20);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
  await page.waitForTimeout(500);
  await page.mouse.move(box.x + 20, box.y + box.height - 20, { steps: 6 });
  await page.waitForTimeout(400);

  const enter = Number(await txt('bh-ev-mapmouseenter'));
  const leave = Number(await txt('bh-ev-mapmouseleave'));
  const canvases = await page.locator('.maplibregl-canvas').count();
  const pins = await page.locator('.bh-pin').count();
  const popups = await page.locator('.bh-popup-body').count();

  expect.soft(layer, 'the user layer landed').toBe('true');
  expect.soft(enter, 'F5: hover increments mapMouseenter after the StrictMode remount').toBeGreaterThanOrEqual(1);
  expect.soft(leave, 'F5: hover increments mapMouseleave after the StrictMode remount').toBeGreaterThanOrEqual(1);
  expect.soft(canvases, 'exactly one engine canvas').toBe(1);
  expect.soft(pins, 'exactly one marker pin').toBe(1);
  expect.soft(popups, 'exactly one popup body').toBe(1);
  expect.soft(pageErrors, 'no uncaught page errors').toEqual([]);

  console.log(
    `[maplibre-behavior-strictmode] react: layer=${layer} mapMouseenter=${enter} mapMouseleave=${leave} ` +
      `canvases=${canvases} pins=${pins} popups=${popups} pageErrors=${pageErrors.length}` +
      (pageErrors.length ? ` first=${pageErrors[0].slice(0, 90)}` : ''),
  );
});
