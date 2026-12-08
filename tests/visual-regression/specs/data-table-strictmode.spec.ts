import { test, expect, type Page } from '@playwright/test';
import { expectRowsMeasured } from '../helpers/data-table-measure';

/**
 * 0.10.x patch, Task 2 (S-1) — React DEV / StrictMode check for `<Column>` children.
 *
 * Under `<StrictMode>` (`&strict=1`, dev server — see playwright.strictmode.config.ts) React
 * runs every effect, tears it down, and runs it again with the SAME refs. `<Column>`'s
 * `$onMount` guarded its registration behind a `registered` latch that the cleanup never
 * reset, so the replayed mount skipped `registerColumn`: the table rendered rows and no
 * columns (0 `th`, 0 `td`). Each demo is loaded twice, plain and strict, and the strict
 * render must show the same header count as the plain one.
 *
 * React only (the other five targets run mount once per instance). Local-only, like the
 * other strictmode specs.
 */

const DEMOS = ['DataTableBasics', 'DataTableColumns', 'DataTableVirtual'] as const;

const url = (example: string, strict: boolean) =>
  `/react/host/entry.react.html?example=${example}&target=react${strict ? '&strict=1' : ''}`;

/** Wait until the header count is non-zero and holds still, then return it. */
async function settledHeaderCount(page: Page): Promise<number> {
  const th = page.getByTestId('rozie-mount').locator('th');
  await expect.poll(async () => th.count(), { timeout: 15_000 }).toBeGreaterThan(0);
  return th.count();
}

for (const demo of DEMOS) {
  test(`data-table strict-mode [react] ${demo}: columns survive the StrictMode effect replay`, async ({
    page,
  }) => {
    await page.goto(url(demo, false));
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const plain = await settledHeaderCount(page);

    await page.goto(url(demo, true));
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const th = page.getByTestId('rozie-mount').locator('th');
    await expect.poll(async () => th.count(), { timeout: 15_000 }).toBeGreaterThan(0);
    await expect.poll(async () => th.count(), { timeout: 15_000 }).toBe(plain);
    await expect
      .poll(async () => page.getByTestId('rozie-mount').locator('tbody td').count(), {
        timeout: 15_000,
      })
      .toBeGreaterThan(0);
  });
}

// Only the variable-height fixture can move off the estimate: the uniform one measures to
// exactly the estimate.
const MEASURED = [{ example: 'DataTableVirtualVarHeight', testId: 'varheight-table' }] as const;

for (const { example, testId } of MEASURED) {
  test(`data-table strict-mode [react] ${example}: rows keep measured heights after scrolling`, async ({
    page,
  }) => {
    await page.goto(url(example, true));
    const scroll = page.getByTestId(testId).locator('.rdt-scroll');
    await expect(scroll).toBeVisible({ timeout: 15_000 });
    const rows = page.getByTestId(testId).locator('tbody.rdt-tbody > tr[data-index]');
    await expect.poll(async () => rows.count(), { timeout: 15_000 }).toBeGreaterThan(0);

    await expectRowsMeasured(scroll);
  });
}
