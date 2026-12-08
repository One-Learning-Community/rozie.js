import { test, expect, type Locator, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * data-table 0.10 patch, Task 3 — header structure and emitter-rooted rendering, ×6.
 *
 *   S-3  A multi-level header that mixes an ungrouped column with a group has PLACEHOLDER
 *        headers above the ungrouped column and above the select rail. They rendered as full
 *        headers: the ungrouped label (with sort, ⋯ menu and resize handle) twice, and two
 *        select-all checkboxes. (DataTableGridGroupedHeader, `mixed-table`.)
 *   S-12 `pinned` on a leaf inside a group entry was ignored.
 *   S-13 The group header over a pinned leaf went sticky as wide as the whole group.
 *   X-1  Angular ordered `<Column r-if>` children before the unconditional ones; and on every
 *        target a conditional column that turns on after mount registers last.
 *        (DataTableColumns, `drop-two-table`.)
 *   X-2  Lit and Angular kept template whitespace the other four drop: the header label was
 *        3.5px wider, and on Lit the grouped-row count wrapped. Each target is measured against
 *        vue. (DataTableGroupPlaceholder.)
 *
 * Pattern: data-table-dropins.spec.ts (TARGETS ×6, `runnerFor` build gate, expect.poll,
 * locators that pierce Lit's open shadow roots).
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

function runnerFor(target: Target) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  return built ? test : test.fixme;
}

async function open(page: Page, example: string, target: Target, testId: string): Promise<Locator> {
  await page.goto(`/?example=${example}&target=${target}`);
  const mount = page.getByTestId('rozie-mount');
  await expect(mount).toBeVisible();
  const container = mount.getByTestId(testId);
  await expect(container.locator('table')).toBeVisible({ timeout: 15_000 });
  return container;
}

/** Trimmed `.rdt-header-label` text of every header cell, in DOM order. */
async function headerLabels(container: Locator): Promise<string[]> {
  return container
    .locator('thead th .rdt-header-label')
    .evaluateAll((els) => els.map((e) => (e.textContent || '').trim()));
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-structure [${target}]: S-3 mixed grouped/ungrouped header renders placeholders empty`, async ({ page }) => {
    const table = await open(page, 'DataTableGridGroupedHeader', target, 'mixed-table');
    const head = table.locator('thead');
    // Wait for the two header rows (group row + leaf row) to render.
    await expect.poll(() => head.locator('tr').count(), { timeout: 15_000 }).toBe(2);
    await expect.poll(() => head.locator('th[data-col="cost"]').count(), { timeout: 15_000 }).toBe(1);

    // The ungrouped column's label appears in exactly one header cell.
    await expect.poll(async () => (await headerLabels(table)).filter((t) => t === 'Name').length).toBe(1);
    // Exactly one select-all checkbox.
    await expect(table.locator('.rdt-select-all')).toHaveCount(1);
    // The placeholder above Name (header level 0) is an empty cell: no sort / menu / resize button.
    const placeholder = head.locator('th[data-col="name"][data-header-level="0"]');
    await expect(placeholder).toHaveCount(1);
    await expect(placeholder.locator('button')).toHaveCount(0);
    // The real Name header below it keeps its sort button.
    await expect(head.locator('th[data-col="name"][data-header-level="1"] .rdt-sort-btn')).toHaveCount(1);
  });

  runnerFor(target)(`data-table-structure [${target}]: S-12/S-13 a pinned leaf inside a group is sticky; the group header covers only its pinned leaves`, async ({ page }) => {
    const table = await open(page, 'DataTableGridGroupedHeader', target, 'mixed-table');
    const head = table.locator('thead');
    const cityTh = head.locator('th[data-col="city"][data-header-level="1"]');
    await expect(cityTh).toHaveCount(1, { timeout: 15_000 });

    // S-12: the leaf's `pinned: 'start'` inside the Geo group pins it (header and body cells).
    await expect.poll(() => cityTh.evaluate((e) => getComputedStyle(e).position), { timeout: 15_000 }).toBe('sticky');
    const cityTd = table.locator('tbody td[data-col="city"]').first();
    await expect.poll(() => cityTd.evaluate((e) => getComputedStyle(e).position)).toBe('sticky');

    // S-13: the sticky Geo group header sits over City alone — same width, same inline start.
    const geometry = async () =>
      head.locator('th[data-col="geo"]').evaluateAll((ths, cityEl) => {
        const city = (cityEl as Element).getBoundingClientRect();
        const sticky = ths.filter((th) => getComputedStyle(th).position === 'sticky');
        return sticky.map((th) => {
          const r = th.getBoundingClientRect();
          return { dw: Math.abs(r.width - city.width), dl: Math.abs(r.left - city.left) };
        });
      }, await cityTh.elementHandle());
    await expect
      .poll(async () => {
        const g = await geometry();
        return g.length === 1 && g[0]!.dw <= 1 && g[0]!.dl <= 1;
      }, { timeout: 15_000 })
      .toBe(true);
    // The unpinned remainder of Geo (over Qty) is a separate, non-sticky header.
    await expect
      .poll(() =>
        head
          .locator('th[data-col="geo"]')
          .evaluateAll((ths) => ths.filter((th) => getComputedStyle(th).position !== 'sticky').length),
      )
      .toBe(1);
  });

  runnerFor(target)(`data-table-structure [${target}]: X-1 conditional <Column>s render in template order, also after re-mount`, async ({ page }) => {
    const table = await open(page, 'DataTableColumns', target, 'drop-two-table');
    const expected = ['Name', 'Status', 'Amount'];
    await expect.poll(() => headerLabels(table), { timeout: 15_000 }).toEqual(expected);

    const toggle = table.getByTestId('toggle-status-column');
    await toggle.click();
    await expect.poll(() => headerLabels(table), { timeout: 15_000 }).toEqual(['Name', 'Amount']);
    await toggle.click();
    await expect.poll(() => headerLabels(table), { timeout: 15_000 }).toEqual(expected);
  });

  runnerFor(target)(`data-table-structure [${target}]: X-2 header label width and group row height match vue`, async ({ page }) => {
    const measure = async (t: Target) => {
      const table = await open(page, 'DataTableGroupPlaceholder', t, 'placeholder-table');
      const groupRows = table.locator('tbody tr[data-group-header]');
      await expect.poll(() => groupRows.count(), { timeout: 15_000 }).toBeGreaterThan(1);
      const labels = table.locator('thead th .rdt-header-label');
      await expect.poll(() => labels.count(), { timeout: 15_000 }).toBeGreaterThan(0);
      return {
        labelWidths: await labels.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width)),
        groupRowHeights: await groupRows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height)),
      };
    };
    const ref = await measure('vue');
    const got = await measure(target);

    expect(got.labelWidths.length).toBe(ref.labelWidths.length);
    got.labelWidths.forEach((w, i) => expect(Math.abs(w - ref.labelWidths[i]!), `label ${i}: ${w} vs vue ${ref.labelWidths[i]}`).toBeLessThanOrEqual(0.5));
    expect(got.groupRowHeights.length).toBe(ref.groupRowHeights.length);
    got.groupRowHeights.forEach((h, i) => expect(Math.abs(h - ref.groupRowHeights[i]!), `group row ${i}: ${h} vs vue ${ref.groupRowHeights[i]}`).toBeLessThanOrEqual(1));
  });
}
