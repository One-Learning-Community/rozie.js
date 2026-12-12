import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Portal content reads a context provided ABOVE the wrapper (Quick 261205-m0z,
 * D-01 / D-11) — six-target consumer cell.
 *
 * `examples/demos/PortalContextDemo.rozie`:
 *
 *     ThemeProvider   $provide('theme', { get color, cycle })
 *       PortalList      engine-owned rows filled through the `item` portal slot
 *         ThemeButton     $inject('theme') — rendered INSIDE the portal content
 *
 * The button label is the injected `theme.color` ('red' at mount). A target whose
 * portal mounts the consumer fragment into a root that does not carry the wrapper's
 * contexts renders the button EMPTY (the inject falls back to its default). Clicking
 * the button cycles the provider's color through the context, so the cell also
 * proves portal content stays connected to the provider.
 *
 * Structural-only (no toHaveScreenshot): runs locally on macOS without Linux
 * baselines. Deliberately NOT in matrix.spec.ts EXAMPLES.
 *
 * Lit's injected value is async (REQ-30, `context-request` round-trip), so the
 * assertions wait for EVENTUAL fill.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;

// PortalContext mounts its rows from the wrapper's `$onMount`; PortalContextTimer adds them
// from a setTimeout callback and a promise continuation, i.e. with NO owner / component
// context / effect current (the way a real engine event calls a portal).
const EXAMPLES = ['PortalContext', 'PortalContextTimer'] as const;

for (const example of EXAMPLES)
for (const target of TARGETS) {
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  const runner = built ? test : test.fixme;

  runner(`portal-context ${example} [${target}]: portal content reads the ancestor-provided context`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto(`/?example=${example}&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();

    // The portal content rendered (two rows, one ThemeButton each).
    const labels = mount.locator('[data-portal-context-label]');
    await expect(labels).toHaveCount(2, { timeout: 10_000 });

    // The button INSIDE the portal content shows the ancestor's color.
    const buttons = mount.locator('[data-theme-button]');
    await expect(buttons).toHaveCount(2, { timeout: 10_000 });
    await expect(buttons.first(), 'injected value reached portal content').toHaveText('red', {
      timeout: 10_000,
    });
    await expect(buttons.last()).toHaveText('red', { timeout: 10_000 });

    // Reactive round-trip through the portal: a click calls theme.cycle() on the
    // injected provider API; BOTH portal buttons re-render with the new color.
    await buttons.first().click();
    await expect(buttons.first()).toHaveText('green', { timeout: 10_000 });
    await expect(buttons.last()).toHaveText('green', { timeout: 10_000 });

    if (example === 'PortalContext') {
      // Whole-scope portal fill `#item="scope"` (round 4c C9): `scope` is the object the
      // wrapper passes to `$portals.item` (Angular binds it through the view's `$implicit`).
      const whole = mount.locator('[data-portal-whole-scope-label]');
      await expect(whole).toHaveCount(2, { timeout: 10_000 });
      await expect(whole.first()).toHaveText('scope: Alpha');
      await expect(whole.last()).toHaveText('scope: Beta');
    }

    expect(pageErrors, `uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(consoleErrors, `console errors: ${consoleErrors.join('; ')}`).toEqual([]);
  });
}
