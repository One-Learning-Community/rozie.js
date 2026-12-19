import { test, expect, type Locator, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nativeDrag, synthesizeDrag } from '../host/dragEvent';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * sortable-adoption — the six @rozie-ui/sortable-list adoption bugs
 * (quick 261217-4fe), proven in a real browser on every target cell.
 *
 * Fixture: SortableListAdoptionDemo, which reproduces the adopter's setup:
 *   - section `adoption-handle`: handle mode (grip <button> per row), INDEX keys
 *     (`itemKey` = `(item, index) => index`), `:items` bound ONE-WAY with the
 *     consumer applying every move from the `reorder` event; rows
 *     Alpha / Bravo / Charlie / Delta.
 *   - section `adoption-row`: row mode, index keys, r-model; rows
 *     One / Two / Three / Four.
 *
 * Bug #1 (upward drag restores before the wrong row). SortableJS moves the
 * dragged row itself; the list then puts it back so the framework reconciler
 * sees a clean model-vs-DOM shift. For an UPWARD drag the old restore used the
 * post-drag DOM to pick the reference row and was a no-op, so the row stayed
 * where the pointer dropped it. With identity keys the framework moves the
 * keyed row to its new position anyway and hides the bug; with INDEX keys the
 * reconciler patches rows in place and the row text stays wrong. Each test
 * asserts the displayed order differs from the pre-drag order (guards a no-op
 * drag) and equals the new data order, for both drivers (script-dispatched drop
 * and the real mouse) and both sections.
 *
 * upLast note: SortableJS (swapThreshold 1) inserts a row dragged UPWARD
 * before its target whichever half the pointer is in (the insert direction is
 * decided by the dragged row's position relative to the target, not by the
 * pointer), so dragging the last row onto row 1 puts it before row 1, between
 * rows 0 and 1. `half` only matters for downward drags.
 *
 * Red matrix at HEAD (077c508df): vue, react, svelte, angular, solid fail every
 * #1 test; lit fails only the "last row onto row 1" tests and is ACCIDENTALLY
 * CORRECT for "row 1 above row 0" (probably because its repeat re-renders the list after
 * the commit; not investigated further). The unit test in
 * useSortableJS.test.ts ('same-list restore') is the red proof for that shape.
 *
 * Conventions mirror sortable-keyboard-handle.spec.ts: six-target loop with the
 * dist-availability `test.fixme` fallback, empty KNOWN_FAILING, substring
 * locators (survive CSS-Modules hashing, pierce Lit shadow DOM), STRUCTURAL
 * assertions only (no screenshot matchers), `expect.poll` for reads after async
 * commits.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

const KNOWN_FAILING: ReadonlySet<Target> = new Set<Target>();

const ITEM = '[class*="rozie-sortable-item"]';
const GRIP = '[class*="grip"]';
const HANDLE_STATE_LI = '[class*="state-list"] li';
const ROW_STATE_LI = '[class*="row-state"] li';

function displayedLabels(locator: Locator): Promise<string[]> {
  return locator.evaluateAll((els) =>
    els.map((el) => {
      const label = el.querySelector('[class*="label"]');
      return ((label ?? el).textContent ?? '').trim();
    }),
  );
}

function stateLabels(locator: Locator): Promise<string[]> {
  return locator.evaluateAll((els) =>
    els.map((li) => {
      const label = li.querySelector('span:last-child');
      return ((label ?? li).textContent ?? '').trim();
    }),
  );
}

/** Mount the fixture and wait for both lists to render their four rows. */
async function mountFixture(page: Page, target: Target): Promise<void> {
  await page.goto(`/?example=SortableListAdoption&target=${target}`);
  const mount = page.getByTestId('rozie-mount');
  await expect(mount).toBeVisible();
  await expect(mount.getByTestId('adoption-handle').locator(ITEM)).toHaveCount(4);
  await expect(mount.getByTestId('adoption-row').locator(ITEM)).toHaveCount(4);
}

const DRIVERS = [
  { name: 'script-dispatched drop', drag: synthesizeDrag },
  { name: 'native mouse drop', drag: nativeDrag },
] as const;

const SECTIONS = [
  {
    id: 'adoption-handle',
    stateLi: HANDLE_STATE_LI,
    handled: true,
    before: ['Alpha', 'Bravo', 'Charlie', 'Delta'],
    // row 1 onto row 0's UPPER half
    upMid: ['Bravo', 'Alpha', 'Charlie', 'Delta'],
    // row 3 onto row 1 (see the upLast note in the header)
    upLast: ['Alpha', 'Delta', 'Bravo', 'Charlie'],
  },
  {
    id: 'adoption-row',
    stateLi: ROW_STATE_LI,
    handled: false,
    before: ['One', 'Two', 'Three', 'Four'],
    upMid: ['Two', 'One', 'Three', 'Four'],
    upLast: ['One', 'Four', 'Two', 'Three'],
  },
] as const;

for (const target of TARGETS) {
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  const runner = !built || KNOWN_FAILING.has(target) ? test.fixme : test;

  for (const driver of DRIVERS) {
    for (const sec of SECTIONS) {
      runner(
        `sortable-adoption [${target}]: #1 upward drag with index keys, ${driver.name}, ${sec.id}: row 1 above row 0`,
        async ({ page }) => {
          await mountFixture(page, target);
          const section = page.getByTestId('rozie-mount').getByTestId(sec.id);
          const items = section.locator(ITEM);
          expect(await displayedLabels(items)).toEqual([...sec.before]);

          const source = sec.handled ? items.nth(1).locator(GRIP).first() : items.nth(1);
          await expect(source).toBeVisible();
          await driver.drag(page, { sourceHandle: source, target: items.nth(0), half: 'upper' });

          // The displayed order must have changed (guards a no-op drag) and match the data.
          await expect.poll(() => displayedLabels(items), { timeout: 5000 }).toEqual([...sec.upMid]);
          await expect.poll(() => stateLabels(section.locator(sec.stateLi)), { timeout: 5000 }).toEqual([...sec.upMid]);
        },
      );

      runner(
        `sortable-adoption [${target}]: #1 upward drag with index keys, ${driver.name}, ${sec.id}: last row onto row 1`,
        async ({ page }) => {
          await mountFixture(page, target);
          const section = page.getByTestId('rozie-mount').getByTestId(sec.id);
          const items = section.locator(ITEM);
          expect(await displayedLabels(items)).toEqual([...sec.before]);

          const source = sec.handled ? items.nth(3).locator(GRIP).first() : items.nth(3);
          await expect(source).toBeVisible();
          await driver.drag(page, { sourceHandle: source, target: items.nth(1), half: 'lower' });

          await expect.poll(() => displayedLabels(items), { timeout: 5000 }).toEqual([...sec.upLast]);
          await expect.poll(() => stateLabels(section.locator(sec.stateLi)), { timeout: 5000 }).toEqual([...sec.upLast]);
        },
      );
    }
  }
}
