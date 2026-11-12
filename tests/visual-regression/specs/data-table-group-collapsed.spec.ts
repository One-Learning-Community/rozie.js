import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * 1.0 surface freeze §8 — with grouping active, a bound `expanded` of `{}` auto-expands the
 * groups; a bound non-empty object that matches no row (`{ none: true }`) keeps them collapsed.
 * This is the documented way for a controlled consumer to start collapsed. DOM assertions only.
 */
const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

function runnerFor(target: Target) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  return !built ? test.fixme : test;
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-group-collapsed [${target}]: bound {} auto-expands, bound {none:true} stays collapsed`, async ({ page }) => {
    await page.goto(`/?example=DataTableGroupCollapsed&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    const open = mount.getByTestId('empty-bound');
    const closed = mount.getByTestId('collapsed-bound');
    await expect(open.locator('[data-group-header]')).toHaveCount(2, { timeout: 15_000 });
    await expect(closed.locator('[data-group-header]')).toHaveCount(2, { timeout: 15_000 });
    await expect(open.locator('[data-group-leaf]')).toHaveCount(3, { timeout: 10_000 });
    await page.waitForTimeout(300);
    expect(await closed.locator('[data-group-leaf]').count()).toBe(0);
    expect(await closed.locator('[data-group-header][aria-expanded="false"]').count()).toBe(2);
  });
}
