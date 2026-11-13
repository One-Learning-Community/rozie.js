import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, type Page } from '@playwright/test';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * reactivity-budget: table-core 9 prototype methods write `this._memo_*` onto row / header-group
 * objects. Vue (`ref<any[]>`) and Svelte (`$state([])`) hold those arrays deep-reactive, so the
 * writes go through reactive proxies and could start recursive-update storms. This probe drives
 * sort x3, page 2 and back, expand, select and a 20px resize on `DataTableSuperDemo` (the demo
 * that has paging + selection + expand + resize together; `DataTableBasicsDemo` has only 4 rows
 * and no paging/selection/expand), on every target, and asserts:
 *   - no console error/warning matches the recursive-update regex, and no page errors;
 *   - the median of the three sort clicks settles in < 500 ms on Vue and Svelte (timed by
 *     performance.now() brackets);
 *   - rows stay correct (sorted first cell values; the unsorted dataset head, id 1, restored after
 *     the third click; exact id 26 on page 2).
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];
const BOUNDED: ReadonlySet<Target> = new Set(['vue', 'svelte']);
const STORM = /Maximum recursive updates|effect_update_depth_exceeded|infinite/i;

function runnerFor(target: Target) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  return built ? test : test.fixme;
}

async function dragResize(page: Page, colId: string, dx: number) {
  const handle = page.locator(`th[data-col="${colId}"] button.rdt-resize-handle`);
  const hb = await handle.boundingBox();
  expect(hb, 'resize handle must have a layout box').not.toBeNull();
  const x = hb!.x + hb!.width / 2;
  const y = hb!.y + hb!.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 4; i++) await page.mouse.move(x + (dx / 4) * i, y, { steps: 2 });
  await page.mouse.up();
}

for (const target of TARGETS) {
  runnerFor(target)(`reactivity-budget: no recursive-update storm, bounded sort, rows correct [${target}]`, async ({ page }) => {
    const messages: string[] = [];
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') messages.push(`${m.type()}: ${m.text()}`);
    });

    await page.goto(`/?example=DataTableSuper&target=${target}`);
    const firstRow = page.locator('tbody tr.rdt-tr').first();
    await expect(firstRow).toBeVisible({ timeout: 15_000 });

    const customerSort = page.locator('th[data-col="customer"] button.rdt-sort-btn').first();
    const firstCustomer = () => page.locator('tbody tr.rdt-tr').first().locator('td[data-col="customer"] .rdt-cell-value');
    // Exact id match (`/^1$/` after trimming), so id 1 is not satisfied by 10, 11, 100...
    const firstId = () => page.locator('tbody tr.rdt-tr').first().locator('td[data-col="id"] .rdt-cell-value');
    const exactId = (id: number) => new RegExp(`^\\s*${id}\\s*$`);

    // Sort x3 on customer: asc -> desc -> cleared. Each click is timed.
    const timings: number[] = [];
    const sortStep = async (expected: string | RegExp) => {
      const t0 = await page.evaluate(() => performance.now());
      await customerSort.click();
      await expect(firstCustomer()).toHaveText(expected, { timeout: 10_000 });
      const t1 = await page.evaluate(() => performance.now());
      timings.push(Math.round(t1 - t0));
    };
    await sortStep('Ada Lovelace'); // ascending: alphabetically first of the nine names
    await sortStep('Radia Perlman'); // descending: last
    // Cleared: dataset order. The demo's seeded LCG (seed 42) makes row id 1 'Edsger Dijkstra'.
    await sortStep('Edsger Dijkstra');
    await expect(firstId()).toHaveText(exactId(1));
    console.log(`[reactivity-budget:${target}] sort-click timings ms: ${timings.join(', ')}`);

    // Page 2 and back.
    await page.locator('button.rdt-page-next').first().click();
    await expect(firstId()).toHaveText(exactId(26));
    await page.locator('button.rdt-page-prev').first().click();
    await expect(firstId()).toHaveText(exactId(1));

    // Expand a row, toggle selection.
    const expander = firstRow.locator('button.rdt-expander').first();
    await expander.click();
    await expect(expander).toHaveAttribute('aria-expanded', 'true');
    const check = page.locator('tbody input.rdt-select-row').first();
    await check.check();
    await expect(check).toBeChecked();

    // Resize a column by 20px.
    const th = page.locator('th[data-col="customer"]');
    const before = await th.evaluate((el) => el.getBoundingClientRect().width);
    await dragResize(page, 'customer', 20);
    await expect
      .poll(() => th.evaluate((el) => el.getBoundingClientRect().width), { timeout: 10_000 })
      .toBeGreaterThan(before + 10);

    // Rows still correct after the whole sequence: one more asc sort lands on the sorted head.
    await customerSort.click();
    await expect(firstCustomer()).toHaveText('Ada Lovelace', { timeout: 10_000 });

    // Let any async effects flush before judging the logs.
    await page.waitForTimeout(500);

    expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    const storms = messages.filter((m) => STORM.test(m));
    expect(storms, `recursive-update messages: ${storms.join(' | ')}`).toEqual([]);
    if (BOUNDED.has(target)) {
      // Median of the three sort clicks, so one slow sample (a CI hiccup) does not fail the bound
      // but a storm that slows every click still does.
      const median = [...timings].sort((a, b) => a - b)[Math.floor(timings.length / 2)];
      expect(median, `median sort click settle time (samples: ${timings.join(', ')} ms)`).toBeLessThan(500);
    }
  });
}
