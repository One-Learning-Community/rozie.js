import { test, expect, type Page } from '@playwright/test';

/**
 * Quick 261205-m0z (D-01) — React DEV / StrictMode check across every portal family.
 *
 * Before D-01 every React portal slot mounted its content with a per-item
 * `createRoot` + `flushSync` from inside the wrapper's own `useEffect`. React logs
 * `flushSync was called from inside a lifecycle method` for that (dev only) and the
 * flush degrades to the end of the passive flush. The portal host now renders each
 * entry through `createPortal` from the wrapper's own tree and only calls `flushSync`
 * when NO Rozie effect is on the stack. This spec loads one demo per portal family
 * under `<StrictMode>` (`&strict=1`, dev server — see playwright.strictmode.config.ts),
 * waits for portal content, and asserts:
 *
 *   - zero `flushSync` console errors that ORIGINATE IN PORTAL CODE (the stack of each
 *     such error is captured with `new Error().stack` by an init script; a stack that
 *     goes through the `$expose` handle dispatcher is the SEPARATE pre-existing
 *     expose-verb pattern and is counted + logged, not failed);
 *   - zero uncaught page errors (a `removeChild` NotFound from a dispose, T-m0z-01);
 *   - the family-specific portal content is on screen (and, for PortalContext, carries
 *     the ancestor-provided value).
 *
 * This spec is local-only (no workflow runs the strictmode configs).
 */

interface Family {
  name: string;
  example: string;
  /**
   * Wrap the cell in `<StrictMode>` (`&strict=1`). The `flushSync was called from inside
   * a lifecycle method` warning is a DEV-build warning that fires without StrictMode too,
   * so a family whose cell cannot run under StrictMode for an unrelated reason is run
   * dev-only here (see FlowCanvas).
   */
  strict?: boolean;
  /** Drive the cell until portal content shows; returns when it is on screen. */
  ready: (page: Page) => Promise<void>;
}

const FAMILIES: Family[] = [
  {
    name: 'PortalContext',
    example: 'PortalContext',
    ready: async (page) => {
      const buttons = page.locator('[data-theme-button]');
      await expect(buttons).toHaveCount(2, { timeout: 10_000 });
      await expect(buttons.first()).toHaveText('red', { timeout: 10_000 });
    },
  },
  {
    name: 'PortalList',
    example: 'PortalList',
    ready: async (page) => {
      await expect(page.locator('[data-portal-list-label]').first()).toBeVisible({ timeout: 10_000 });
    },
  },
  {
    name: 'MapLibreBehavior',
    example: 'MapLibreBehavior',
    ready: async (page) => {
      await expect(page.getByTestId('bh-pin').first()).toBeAttached({ timeout: 20_000 });
    },
  },
  {
    name: 'ChartBehavior',
    example: 'ChartBehavior',
    ready: async (page) => {
      const canvas = page.locator('.rozie-chart canvas, [class*="rozie-chart"] canvas').first();
      await expect(canvas).toBeVisible({ timeout: 10_000 });
      // Bars are wide hover targets (a line chart's points are a few px).
      await page.getByRole('button', { name: 'Bar' }).click();
      await page.waitForTimeout(1_000);
      const box = await canvas.boundingBox();
      if (!box) throw new Error('chart canvas has no box');
      // Sweep the plot until a hover lands on a data point: Chart.js's external
      // tooltip handler then fires the `tooltip` portal.
      await expect
        .poll(
          async () => {
            for (let row = 1; row <= 5; row++) {
              for (let col = 1; col <= 12; col++) {
                await page.mouse.move(
                  box.x + (box.width * col) / 13,
                  box.y + (box.height * row) / 6,
                );
                if ((await page.getByTestId('chart-tooltip').count()) > 0) return 1;
              }
            }
            return 0;
          },
          { timeout: 15_000, intervals: [300, 600, 1000] },
        )
        .toBeGreaterThan(0);
    },
  },
  {
    name: 'CodeMirror',
    example: 'CodeMirror',
    ready: async (page) => {
      await expect(page.locator('.cm-editor').first()).toBeVisible({ timeout: 10_000 });
      await page.getByTestId('toggle-panel').click();
      await expect(page.locator('.rozie-cm-panel > *').first()).toBeAttached({ timeout: 10_000 });
    },
  },
  {
    name: 'FullCalendarSlots',
    example: 'FullCalendarSlots',
    ready: async (page) => {
      await expect(page.locator('.fc-slot-daycell').first()).toBeAttached({ timeout: 15_000 });
    },
  },
  {
    name: 'FlowCanvas',
    example: 'FlowCanvas',
    // Dev-only (no StrictMode): under `<StrictMode>` rete's `<NodeType>` never projects its
    // `#body` portal slot. Its `$onMount` latches `registered = true`, the cleanup
    // unregisters the type, and StrictMode's replayed mount sees the latch and skips
    // `registerType`, so the canvas falls back to default chrome (no portal call at
    // all). Pre-existing and independent of the portal mechanism (identical before the
    // createPortal host); recorded in the quick 261205-m0z T3 notes. The dev build is
    // what produces the flushSync warning, so the portal path is still exercised.
    strict: false,
    ready: async (page) => {
      await expect(page.locator('.rozie-demo-node').first()).toBeAttached({ timeout: 15_000 });
    },
  },
  {
    name: 'TipTapNodeView',
    example: 'TipTapNodeView',
    ready: async (page) => {
      await expect(page.getByTestId('mention-chip').first()).toBeVisible({ timeout: 10_000 });
    },
  },
];

/** True when the recorded stack goes through an `$expose` verb dispatcher. */
function isExposeStack(stack: string): boolean {
  return /_rozieExposeRef|useImperativeHandle/.test(stack);
}

for (const family of FAMILIES) {
  test(`portal strict-mode [react] ${family.name}: no portal-origin flushSync warning, no page error`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(() => {
      const w = window as unknown as { __flushSyncStacks: string[] };
      w.__flushSyncStacks = [];
      const orig = console.error;
      console.error = function (...args: unknown[]) {
        const text = args.map((a) => String(a)).join(' ');
        if (text.includes('flushSync')) {
          w.__flushSyncStacks.push(`${new Error().stack ?? ''}\n--- message ---\n${text}`);
        }
        return orig.apply(this, args as []);
      };
    });

    await page.goto(
      `/react/host/entry.react.html?example=${family.example}&target=react${
        family.strict === false ? '' : '&strict=1'
      }`,
    );
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    await family.ready(page);
    // let any deferred commit / rAF-chained work settle
    await page.waitForTimeout(500);

    const stacks = await page.evaluate(
      () => (window as unknown as { __flushSyncStacks: string[] }).__flushSyncStacks,
    );
    const exposeStacks = stacks.filter(isExposeStack);
    const portalStacks = stacks.filter((s) => !isExposeStack(s));
    if (exposeStacks.length > 0) {
      console.log(
        `[portal-strictmode] ${family.name}: ${exposeStacks.length} expose-verb flushSync warning(s) (pre-existing pattern, not failed)`,
      );
    }
    expect(
      portalStacks,
      `flushSync warnings from portal code:\n${portalStacks.join('\n=====\n')}`,
    ).toEqual([]);
    expect(pageErrors, `uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
  });
}
