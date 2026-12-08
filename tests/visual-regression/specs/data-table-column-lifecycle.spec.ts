import { test, expect } from '@playwright/test';
import { expectRowsMeasured } from '../helpers/data-table-measure';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * 0.10.x patch, Task 2 (D-05, D-08) — registration and measurement lifecycle, all six targets.
 *
 *   RENAME (D-08, DataTableColumnMgmt): a `<Column>` whose `field` (and so its id) changes at
 *     runtime must UNREGISTER the old id. Before the fix the watch re-registered under the new
 *     id and left the old one in the registry: the old header stayed and a new one was added.
 *   RECONNECT (D-05, Lit only, DataTableVirtualVarHeight): detaching the element and
 *     re-appending it runs the teardown and then `firstUpdated` again. Headers and rows must
 *     come back, and row measurement must still work (a latched `remeasureDisposed` left every
 *     row at the estimate height).
 *
 * Mirrors data-table-dropins.spec.ts: the TARGETS ×6 matrix, the `runnerFor` build-gate, no
 * `waitForTimeout`, Playwright locators that pierce Lit's open shadow root.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

function runnerFor(target: Target) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  return built ? test : test.fixme;
}

for (const target of TARGETS) {
  runnerFor(target)(
    `data-table-column-lifecycle [${target}]: renaming a Column drops the old header and adds exactly one new one`,
    async ({ page }) => {
      await page.goto(`/?example=DataTableColumnMgmt&target=${target}`);
      const mount = page.getByTestId('rozie-mount');
      await expect(mount.locator('table')).toBeVisible({ timeout: 15_000 });

      const headers = mount.locator('[role="columnheader"]');
      await expect.poll(async () => headers.count(), { timeout: 15_000 }).toBe(3);
      await expect(headers.filter({ hasText: 'City' })).toHaveCount(1);

      await page.getByTestId('rename-city').click();

      // Old header gone, exactly one new header, and the total is unchanged (no duplicate).
      await expect(headers.filter({ hasText: 'City' })).toHaveCount(0, { timeout: 10_000 });
      await expect(headers.filter({ hasText: 'Country' })).toHaveCount(1, { timeout: 10_000 });
      await expect.poll(async () => headers.count(), { timeout: 10_000 }).toBe(3);
      // Each body row carries one cell per column and shows the renamed column's data.
      const firstRowCells = mount.locator('tbody [role="row"]').first().locator('[role="cell"]');
      await expect.poll(async () => firstRowCells.count(), { timeout: 10_000 }).toBe(3);
      await expect(mount.locator('tbody [role="row"]').first()).toContainText('France');
    },
  );
}

runnerFor('lit')(
  'data-table-column-lifecycle [lit]: detach + re-append keeps headers, rows and row measurement',
  async ({ page }) => {
    await page.goto('/?example=DataTableVirtualVarHeight&target=lit');
    const wrap = page.getByTestId('varheight-table');
    const headers = wrap.locator('th');
    const rows = wrap.locator('tbody.rdt-tbody > tr[data-index]');
    await expect.poll(async () => rows.count(), { timeout: 15_000 }).toBeGreaterThan(0);
    await expect.poll(async () => headers.count(), { timeout: 15_000 }).toBe(2);
    const headersBefore = 2;

    // A real disconnect: the Lit teardown runs in a microtask, so the element must stay out of
    // the document across a macrotask before it is re-appended.
    await page.evaluate(async () => {
      const find = (root: ParentNode, sel: string): Element | null => {
        const hit = root.querySelector(sel);
        if (hit) return hit;
        for (const el of Array.from(root.querySelectorAll('*'))) {
          if (el.shadowRoot) {
            const inner = find(el.shadowRoot, sel);
            if (inner) return inner;
          }
        }
        return null;
      };
      const wrapEl = find(document, '[data-testid="varheight-table"]');
      const table = wrapEl && find(wrapEl, 'rozie-data-table');
      if (!table || !table.parentNode) throw new Error('rozie-data-table not found');
      const parent = table.parentNode;
      parent.removeChild(table);
      await new Promise((r) => setTimeout(r, 100));
      parent.appendChild(table);
    });

    await expect.poll(async () => headers.count(), { timeout: 15_000 }).toBe(headersBefore);
    await expect.poll(async () => rows.count(), { timeout: 15_000 }).toBeGreaterThan(0);

    await expectRowsMeasured(wrap.locator('.rdt-scroll'));
  },
);
