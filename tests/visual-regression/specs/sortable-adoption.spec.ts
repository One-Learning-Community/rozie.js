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
 * Bug #4 (a keyboard lift survives focus leaving): a lift ends as a DROP (announces
 * "Dropped ...", moves no focus) when focus lands on another element or the pointer
 * is pressed outside the lifted row's handle (row mode: the row). Back-to-back moves
 * (the library's own refocus) never end it.
 * Bug #5 (screen-reader browse mode cannot reorder): in handle mode a click with
 * detail 0 on the handle (element.click()) acts as Space; a mouse click never lifts.
 * Bug #6 (labelFor gets an index that does not match the consumer's data yet):
 * labelFor(item, index, currentIndex), index = destination, currentIndex = pre-move.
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
const LIFTED = '[class*="rozie-sortable-item-lifted"]';
const ARIA_LIVE = '[data-rozie-sortable-aria-live]';
const HANDLE_STATE_LI = '[class*="state-list"] li';
const ROW_STATE_LI = '[class*="row-state"] li';

/** Deepest active element (walks open shadow roots) -> tag / aria-label / testid. */
function deepestActive(page: Page) {
  return page.evaluate(() => {
    let a: Element | null = document.activeElement;
    while (a && (a as HTMLElement).shadowRoot && (a as HTMLElement).shadowRoot!.activeElement) {
      a = (a as HTMLElement).shadowRoot!.activeElement;
    }
    if (!a) return { tag: '', ariaLabel: null as string | null, testid: null as string | null };
    return { tag: a.tagName, ariaLabel: a.getAttribute('aria-label'), testid: a.getAttribute('data-testid') };
  });
}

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

/** Run `fn` on every target cell (built dist only; a missing dist becomes test.fixme). */
for (const target of TARGETS) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  const runner = !built || KNOWN_FAILING.has(target) ? test.fixme : test;

  /** Focus Alpha's grip and lift it with Space; returns the section pieces. */
  async function liftAlpha(page: Page) {
    await mountFixture(page, target);
    const mount = page.getByTestId('rozie-mount');
    const section = mount.getByTestId('adoption-handle');
    const items = section.locator(ITEM);
    const aria = section.locator(ARIA_LIVE);
    await items.nth(0).locator(GRIP).focus();
    await expect.poll(async () => (await deepestActive(page)).ariaLabel, { timeout: 2000 }).toBe('Reorder Alpha');
    await page.keyboard.press('Space');
    await expect(aria).toHaveText('Lifted Alpha, position 1 of 4');
    return { mount, section, items, aria };
  }

  runner(`sortable-adoption [${target}]: #4 handle mode: clicking an input elsewhere drops the lift, and another handle's ArrowDown moves nothing`, async ({ page }) => {
    const { mount, section, items, aria } = await liftAlpha(page);
    await page.keyboard.press('ArrowDown');
    await expect(aria).toHaveText('Moved Alpha to position 2 of 4');
    await expect.poll(async () => (await deepestActive(page)).ariaLabel, { timeout: 5000 }).toBe('Reorder Alpha');

    await mount.getByTestId('outside-input').click();
    await expect(aria).toHaveText('Dropped Alpha at position 2 of 4');
    await expect(section.locator(LIFTED)).toHaveCount(0);
    expect((await deepestActive(page)).testid).toBe('outside-input');
    const expected = ['Bravo', 'Alpha', 'Charlie', 'Delta'];
    await expect.poll(() => displayedLabels(items)).toEqual(expected);
    await expect.poll(() => stateLabels(section.locator(HANDLE_STATE_LI))).toEqual(expected);

    // The lift is over: ArrowDown on another handle moves nothing.
    await items.nth(2).locator(GRIP).focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);
    expect(await displayedLabels(items)).toEqual(expected);
    expect(await stateLabels(section.locator(HANDLE_STATE_LI))).toEqual(expected);
    await expect(aria).toHaveText('Dropped Alpha at position 2 of 4');
  });

  runner(`sortable-adoption [${target}]: #4 handle mode: Tab away from the handle drops the lift`, async ({ page }) => {
    const { section, items, aria } = await liftAlpha(page);
    await page.keyboard.press('ArrowDown');
    await expect(aria).toHaveText('Moved Alpha to position 2 of 4');
    await expect.poll(async () => (await deepestActive(page)).ariaLabel, { timeout: 5000 }).toBe('Reorder Alpha');
    await page.keyboard.press('Tab');
    await expect(aria).toHaveText('Dropped Alpha at position 2 of 4');
    await expect(section.locator(LIFTED)).toHaveCount(0);
    await expect.poll(() => displayedLabels(items)).toEqual(['Bravo', 'Alpha', 'Charlie', 'Delta']);
  });

  runner(`sortable-adoption [${target}]: #4 handle mode: a press on non-focusable text outside drops the lift`, async ({ page }) => {
    const { mount, section, aria } = await liftAlpha(page);
    await mount.getByTestId('outside-text').click();
    await expect(aria).toHaveText('Dropped Alpha at position 1 of 4');
    await expect(section.locator(LIFTED)).toHaveCount(0);
  });

  runner(`sortable-adoption [${target}]: #4 row mode: clicking an input elsewhere drops the lift, and another row's ArrowDown moves nothing`, async ({ page }) => {
    await mountFixture(page, target);
    const mount = page.getByTestId('rozie-mount');
    const section = mount.getByTestId('adoption-row');
    const items = section.locator(ITEM);
    const aria = section.locator(ARIA_LIVE);
    await items.nth(0).focus();
    await page.keyboard.press('Space');
    await expect(aria).toHaveText('Lifted One, position 1 of 4');
    await page.keyboard.press('ArrowDown');
    await expect(aria).toHaveText('Moved One to position 2 of 4');
    await expect.poll(() => displayedLabels(items)).toEqual(['Two', 'One', 'Three', 'Four']);

    await mount.getByTestId('outside-input').click();
    await expect(aria).toHaveText('Dropped One at position 2 of 4');
    await expect(section.locator(LIFTED)).toHaveCount(0);
    expect((await deepestActive(page)).testid).toBe('outside-input');

    await items.nth(2).focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);
    expect(await displayedLabels(items)).toEqual(['Two', 'One', 'Three', 'Four']);
    await expect(aria).toHaveText('Dropped One at position 2 of 4');
  });

  runner(`sortable-adoption [${target}]: #4 control: back-to-back moves keep the lift (the library's own refocus never ends it)`, async ({ page }) => {
    const { section, items, aria } = await liftAlpha(page);
    // No waits between the keys: every refocus is still outstanding.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    await expect(aria).toHaveText('Dropped Alpha at position 4 of 4');
    await expect(section.locator(LIFTED)).toHaveCount(0);
    await expect.poll(() => displayedLabels(items)).toEqual(['Bravo', 'Charlie', 'Delta', 'Alpha']);
    await expect.poll(async () => (await deepestActive(page)).ariaLabel, { timeout: 5000 }).toBe('Reorder Alpha');
  });

  runner(`sortable-adoption [${target}]: #5 handle mode: a detail-0 click on the handle lifts and drops (screen-reader activation)`, async ({ page }) => {
    await mountFixture(page, target);
    const mount = page.getByTestId('rozie-mount');
    const section = mount.getByTestId('adoption-handle');
    const items = section.locator(ITEM);
    const aria = section.locator(ARIA_LIVE);
    await items.nth(0).locator(GRIP).focus();
    // element.click() is a click with detail 0, as a screen reader's browse mode sends.
    await items.nth(0).locator(GRIP).evaluate((el) => (el as HTMLElement).click());
    await expect(aria).toHaveText('Lifted Alpha, position 1 of 4');
    await expect(section.locator(LIFTED)).toHaveCount(1);
    expect(await items.nth(0).evaluate((el) => /rozie-sortable-item-lifted/.test(el.className))).toBe(true);

    await page.keyboard.press('ArrowDown');
    await expect(aria).toHaveText('Moved Alpha to position 2 of 4');
    await section.locator('[aria-label="Reorder Alpha"]').evaluate((el) => (el as HTMLElement).click());
    await expect(aria).toHaveText('Dropped Alpha at position 2 of 4');
    await expect(section.locator(LIFTED)).toHaveCount(0);
    const expected = ['Bravo', 'Alpha', 'Charlie', 'Delta'];
    await expect.poll(() => displayedLabels(items)).toEqual(expected);
    await expect.poll(() => stateLabels(section.locator(HANDLE_STATE_LI))).toEqual(expected);
  });

  runner(`sortable-adoption [${target}]: #5 handle mode: a mouse click (detail 1) on the handle lifts nothing`, async ({ page }) => {
    await mountFixture(page, target);
    const section = page.getByTestId('rozie-mount').getByTestId('adoption-handle');
    const items = section.locator(ITEM);
    await items.nth(0).locator(GRIP).click();
    await page.waitForTimeout(300);
    await expect(section.locator(ARIA_LIVE)).toHaveText('');
    await expect(section.locator(LIFTED)).toHaveCount(0);
  });

  runner(`sortable-adoption [${target}]: #6 labelFor gets (item, destination index, pre-move index)`, async ({ page }) => {
    const { mount, aria } = await liftAlpha(page);
    const args = mount.getByTestId('label-args');
    // Lifted: nothing moves, so index and currentIndex agree.
    await expect(args).toHaveText('Alpha|Alpha|0|0');
    await page.keyboard.press('ArrowDown');
    await expect(aria).toHaveText('Moved Alpha to position 2 of 4');
    // index 1 = destination; currentIndex 0 = pre-move; the consumer's data
    // (applied from the reorder event, after the announcement) still has Alpha there.
    await expect(args).toHaveText('Alpha|Alpha|1|0');
  });
}
