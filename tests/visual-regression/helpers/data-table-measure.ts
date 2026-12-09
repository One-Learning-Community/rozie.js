import { expect, type Locator } from '@playwright/test';

// Shared by data-table-column-lifecycle.spec.ts and data-table-strictmode.spec.ts.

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
export async function expectRowsMeasured(scroll: Locator): Promise<void> {
  await expect
    .poll(
      async () => {
        // Fresh samples per poll iteration: a stale early sample must not satisfy the spread check.
        const ratios: number[] = [];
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
