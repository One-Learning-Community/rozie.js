import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, describeViolation, takeViolations, withStrictCsp } from '../helpers/csp';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * sortable-csp — SortableList under a strict CSP (quick 261217-4fe, bug #2).
 *
 * The page is served with `style-src 'self'` (no 'unsafe-inline'): a runtime `<style>`
 * element or a `style="..."` attribute written through markup is refused. Under that
 * policy the SortableList must still
 *   - keep its aria-live region visually hidden (otherwise every announcement prints on
 *     the page): position absolute, a box no larger than 1x1. Asserted on ALL six
 *     targets. The component applies the visually-hidden declarations through the CSSOM
 *     (style.setProperty), which style-src does not govern.
 *   - keep the lifted row's tint and ring (computed box-shadow is not none) and have no
 *     rozie stylesheet refused. Asserted on vue, react, svelte, solid and lit. Angular is
 *     excluded from these two: Angular injects its own component styles as <style>
 *     elements and relies on its nonce (CSP_NONCE / ngCspNonce) for strict policies, so
 *     those refusals are framework-owned (see csp-all-components.spec.ts).
 *
 * Red at HEAD: solid (its CSS arrives through a head <style data-rozie-style>) loses both
 * the live-region rules and the lifted ring; angular's component styles are refused
 * without a nonce, so its live region stays visible.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

const ITEM = '[class*="rozie-sortable-item"]';
const GRIP = '[class*="grip"]';
const LIFTED = '[class*="rozie-sortable-item-lifted"]';
const ARIA_LIVE = '[data-rozie-sortable-aria-live]';

/** Mount the adoption fixture under the strict CSP and lift Alpha with Space. */
async function liftAlphaUnderCsp(page: Page, target: Target) {
  await withStrictCsp(page);
  await page.goto(`/?example=SortableListAdoption&target=${target}`);
  const mount = page.getByTestId('rozie-mount');
  await expect(mount).toBeVisible();
  const section = mount.getByTestId('adoption-handle');
  const items = section.locator(ITEM);
  await expect(items).toHaveCount(4);
  await items.nth(0).locator(GRIP).focus();
  await page.keyboard.press('Space');
  const aria = section.locator(ARIA_LIVE);
  await expect(aria).toHaveText('Lifted Alpha, position 1 of 4');
  return { section, items, aria };
}

for (const target of TARGETS) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  const runner = built ? test : test.fixme;

  runner(`sortable-csp [${target}]: the aria-live region stays visually hidden under style-src 'self'`, async ({ page }) => {
    const { aria } = await liftAlphaUnderCsp(page, target);
    const position = await aria.evaluate((el) => getComputedStyle(el).position);
    expect(position).toBe('absolute');
    const box = await aria.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(1);
    expect(box!.height).toBeLessThanOrEqual(1);
  });

  if (target !== 'angular') {
    runner(`sortable-csp [${target}]: the lifted row keeps its ring and no rozie stylesheet is refused`, async ({ page }) => {
      const { section } = await liftAlphaUnderCsp(page, target);
      const lifted = section.locator(LIFTED);
      await expect(lifted).toHaveCount(1);
      const shadow = await lifted.evaluate((el) => getComputedStyle(el).boxShadow);
      expect(shadow).not.toBe('none');
      const refused = (await takeViolations(page)).filter((v) => classify(v) === 'rozie');
      expect(refused.map(describeViolation)).toEqual([]);
    });
  }
}
