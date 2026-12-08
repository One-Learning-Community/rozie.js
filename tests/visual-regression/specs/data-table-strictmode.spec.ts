import { test, expect, type Locator, type Page } from '@playwright/test';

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

/**
 * First rendered row index and the leading spacer's height at the scroll offset `y`. The spacer
 * is the virtualizer's start offset of that row: `index * estimate` while every row above it is
 * unmeasured, something else once the remeasure sweep has handed rows 0..n to measureElement.
 */
async function windowAt(scroll: Locator, y: number): Promise<{ first: number; lead: number }> {
  await scroll.evaluate((el, top) => {
    el.scrollTop = top;
  }, y);
  // Settled: the window and the offset read the same twice in a row. The offset itself may
  // move off `y` (virtual-core adjusts it when a row above the viewport measures taller).
  let previous = '';
  await expect
    .poll(
      async () => {
        const now = await scroll.evaluate((el) => {
          const first = el.querySelector('tbody.rdt-tbody > tr[data-index]');
          return `${el.scrollTop}:${first ? first.getAttribute('data-index') : 'none'}`;
        });
        const settled = now === previous && !now.endsWith(':none');
        previous = now;
        return settled;
      },
      { timeout: 15_000, intervals: [100, 100, 200] },
    )
    .toBe(true);
  return scroll.evaluate((el) => {
    const first = el.querySelector('tbody.rdt-tbody > tr[data-index]') as HTMLElement;
    const lead = el.querySelector('tbody.rdt-tbody > tr:not([data-index])') as HTMLElement;
    return {
      first: Number(first.getAttribute('data-index')),
      lead: lead.getBoundingClientRect().height,
    };
  });
}

/**
 * Rows are laid out in flow between two spacer rows, so an unmeasured row cannot overlap its
 * neighbour. The symptom of a dead remeasure sweep is that the virtualizer never leaves its
 * estimate: the leading spacer is exactly `first * estimate` at EVERY offset, however many rows
 * of unequal height have been through the window. Once rows are measured the spacer-per-row
 * ratio differs from one offset to the next, so visit several offsets and require the ratios
 * to disagree.
 */
async function expectRowsMeasured(scroll: Locator): Promise<void> {
  const ratios: number[] = [];
  await expect
    .poll(
      async () => {
        for (const y of [2000, 0, 2000, 8000]) {
          const w = await windowAt(scroll, y);
          if (w.first > 5) ratios.push(w.lead / w.first);
        }
        return Math.max(...ratios) - Math.min(...ratios) > 0.5;
      },
      { timeout: 20_000 },
    )
    .toBe(true);
}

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
