// The FullCalendar demo on the angular and solid previews. Their import maps
// once lacked `@rozie/runtime-angular` / `@solid-primitives/keyed`, which the
// compiled output imports, so the demo failed with "Failed to resolve module
// specifier". Same flow as svelte-portal.spec.ts: switch the target first
// (absorbing the default snippet's compile and the iframe's cold esbuild-wasm
// start), then select the demo.
import { test, expect, type Page } from '@playwright/test';

test.setTimeout(90_000);

async function openDemo(page: Page, target: string): Promise<string[]> {
  await page.goto('/');
  await page.locator('#target').selectOption(target);
  await page.waitForTimeout(20_000);

  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.locator('#snippet').selectOption('bundle/FullCalendarDemo');
  await expect(page.locator('#preview-status')).toHaveText('rendered', { timeout: 45_000 });
  await page.locator('.tab-btn[data-tab="preview"]').click();
  return errors;
}

test('bundle/FullCalendarDemo renders console-clean on solid', async ({ page }) => {
  const errors = await openDemo(page, 'solid');
  const frame = page.frameLocator('.preview-cell[data-target="solid"] iframe');
  const calendar = frame.locator('.rozie-fullcalendar');
  await expect(calendar).toBeVisible({ timeout: 20_000 });
  // The engine rendered its toolbar title and its day cells.
  await expect(calendar.getByRole('heading', { level: 2 })).not.toBeEmpty({ timeout: 20_000 });
  expect(await calendar.locator('[role="cell"], [role="gridcell"]').count()).toBeGreaterThan(0);
  expect(errors, `console/page errors on solid: ${errors.join('\n')}`).toEqual([]);
});

// Angular: the import map now resolves every module the demo needs. The
// calendar itself still does not mount there: the harness JIT-compiles
// esbuild output, and JIT does not register signal `input()` / `viewChild()`
// declarations without the Angular CLI's JIT transform (NG0303 "Can't bind to
// 'view'", then an undefined view-child ref). That is a known playground
// harness limit, not a compiler bug; the VR matrix renders the same demo.
test('bundle/FullCalendarDemo resolves every module on angular', async ({ page }) => {
  const errors = await openDemo(page, 'angular');
  const unresolved = errors.filter((e) => e.includes('Failed to resolve module specifier'));
  expect(unresolved, unresolved.join('\n')).toEqual([]);
  // The demo's own (non-calendar) markup rendered.
  const frame = page.frameLocator('.preview-cell[data-target="angular"] iframe');
  await expect(frame.locator('.fc-demo')).toBeVisible({ timeout: 20_000 });
});
