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

  // D-03 (quick 261205-m0z): under StrictMode's dev double-invoke a lazy `$watch` must NOT
  // fire at mount. It used to (the React first-run guard was a boolean ref the first pass
  // spent), so every camera watch fired once on the replayed pass with the initial model
  // values ([0,0] / 1) and yanked the `bounds`-fitted camera off the polygon. Assert the live
  // camera is still the bounds-fitted one BEFORE any model write: pressing set-camera first
  // would hide the bug. (The bounds write-back fills the bound models; the live map is what
  // the watch used to reset.)
  await mount.getByTestId('bh-read-live').click({ timeout: 3000 });
  await page.waitForTimeout(300);
  const liveLng = Number(await txt('bh-live-lng'));
  const liveZoom = Number(await txt('bh-live-zoom'));
  expect.soft(liveLng > -78 && liveLng < -76, `D-03: live camera lng is bounds-fitted at mount (-78..-76), got ${liveLng}`).toBe(true);
  expect.soft(liveZoom > 3, `D-03: live camera zoom is bounds-fitted at mount (> 3), got ${liveZoom}`).toBe(true);

  // Re-aim explicitly anyway (set-camera [-76, 38] z6 puts the polygon under the canvas
  // centre) so the hover assertions below do not depend on the exact fit.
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
