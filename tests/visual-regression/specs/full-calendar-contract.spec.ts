import { test, expect, type Locator, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * FullCalendar consumer contract — behavioral proof on all six targets for the
 * release-0.8.0 audit fixes (C3–C9, C11). Drives
 * `examples/demos/FullCalendarContractDemo.rozie`; dates are pinned through
 * `:options` (`initialDate` + engine `now`), so nothing depends on the wall
 * clock. The demo's `eventSources` feed (`/fc-feed.json`) is served by a route
 * interception here, which also counts the fetches.
 *
 *   - FC-C3b: the inline `:options` literal is re-created on every demo render;
 *     re-rendering does NOT refetch the feed;
 *   - FC-C3a: `options.height: 999` and `options.eventClick` never win over the
 *     curated `height` and the wrapped `eventClick`, at mount or after renders;
 *   - FC-C4: `options.firstDay: 1` reaches the engine (curated `firstDay` unset);
 *   - FC-C7: `eventClick` carries `el` + `jsEvent` for a pointer click AND for
 *     Enter; `eventMouseLeave` carries `el`; `dateClick` carries `dayEl` +
 *     `jsEvent`; `eventDrop` carries `oldEvent`, `allDay` on both refs, and a
 *     working `revert()`; the event ref on eventClick, eventMouseEnter,
 *     eventMouseLeave and eventDrop (both refs) carries `url` and `extendedProps`
 *     (eventDrop: the very same `extendedProps` object on both refs), and each
 *     `eventsSet` entry carries them too (261212-v8e);
 *   - FC-C6: the untitled event has `aria-label="Untitled event"`;
 *   - FC-C5: runtime `height` `'600'` → 600px, `''` → the 480 default,
 *     `'auto'` → content height; a STATIC `height="600"` attribute → 600px (the
 *     Lit attribute-converter path, end to end);
 *   - FC-C8: replacing `events` keeps the feed's events;
 *   - FC 7: the deprecated `updateSize` verb is a no-op that does not throw
 *     (not Angular, for the same handle reason as FC-C9);
 *   - FC-C9: after unmount the handle's `getApi()` returns null (not Angular,
 *     where the component ref is the host ElementRef — see
 *     full-calendar-behavior.spec.ts);
 *   - FC 7 handle verbs: every other exposed verb is called once on a third
 *     calendar and its effect asserted — getDate / getEvents return values,
 *     addEvent / removeEvent the rendered event, next / prev / nextYear /
 *     prevYear / gotoDate / today the toolbar title, changeView the time grid,
 *     scrollToTime the scroller position, selectRange / clearSelection the
 *     `select` / `unselect` events. Not Angular, for the same handle reason as
 *     FC-C9 (`$refs` to a component is the host ElementRef there; the verbs run
 *     on Angular through the other five targets' shared source);
 *   - locale week start: `locale="de"` with the `de` locale registered through
 *     `options.locales` starts the week on Monday with no `firstDay`.
 *     `locale="de"` alone gets German day names but still starts on Sunday:
 *     FullCalendar 7 reads week rules from the registered locale object, not
 *     from Intl (documented on the `firstDay` prop);
 *   - the demo's readout panes never reflow: a longer readout above the
 *     calendar would slide the event out from under the pointer and
 *     FullCalendar would report a spurious `eventMouseLeave` after the click;
 *   - no uncaught page errors throughout.
 *
 * Per `feedback_vr_linux_baselines`: DOM/behavioral assertions only — no
 * `toHaveScreenshot`, so there are no PNG baselines.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
const TOLERANCE = 2;

async function heightOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('element has no bounding box');
  return box.height;
}

async function expectHeight(locator: Locator, expected: number) {
  await expect
    .poll(async () => Math.round(await heightOf(locator)), { timeout: 10_000 })
    .toBeGreaterThanOrEqual(expected - TOLERANCE);
  await expect
    .poll(async () => Math.round(await heightOf(locator)), { timeout: 10_000 })
    .toBeLessThanOrEqual(expected + TOLERANCE);
}

// The element's top edge in document coordinates, so a scroll between two
// reads (Playwright scrolls a target into view before clicking) is not mistaken
// for the layout moving.
async function documentTop(locator: Locator): Promise<number> {
  return locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
}

async function centerOf(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('element has no bounding box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

for (const target of TARGETS) {
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  const runner = !built ? test.fixme : test;
  runner(`full-calendar-contract [${target}]: options churn, curated keys, payloads, height, reconcile, handle verbs, locale, teardown`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    // Vue's and Angular's error handlers catch a throwing handler and only
    // console.error it, so pageerror alone misses those two targets.
    page.on('console', (msg) => {
      if (msg.type() === 'error') pageErrors.push(`console.error: ${msg.text()}`);
    });

    let feedRequests = 0;
    await page.route('**/fc-feed.json**', async (route) => {
      feedRequests += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([{ id: 'feed', title: 'Feed event', start: '2026-01-20' }]),
      });
    });

    await page.goto(`/?example=FullCalendarContract&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();

    const log = page.getByTestId('log');
    const main = page.getByTestId('main-calendar');
    // FullCalendar 7 renders hashed class names (no `.fc-*` hooks), so the
    // spec reads the wrapper root (`.rozie-fullcalendar`, the element the
    // engine mounts into and sizes) plus ARIA roles/labels and `data-date`.
    const mainFc = main.locator('.rozie-fullcalendar').first();
    const staticFc = page.getByTestId('static-height-calendar').locator('.rozie-fullcalendar').first();
    const dayCell = (date: string) => main.locator(`[role="cell"][data-date="${date}"]`);
    const untitled = main.getByRole('button', { name: 'Untitled event', exact: true });
    await expect(mainFc).toBeVisible({ timeout: 15_000 });
    await expect(main.getByText('Feed event')).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText('Drag me')).toBeVisible();

    // ---- FC-C7 (261212-v8e): each eventsSet entry carries url + extendedProps ----
    await expect(page.getByTestId('set-log')).toHaveText('eventsSet:linked:url=/fc-linked:kind=external', { timeout: 10_000 });

    // ---- FC-C4: options.firstDay reaches the engine → weeks start Monday ----
    await expect(main.getByRole('columnheader').first()).toContainText('Monday');

    // ---- FC-C3a (mount): curated height 420 beats options.height 999 ----
    await expectHeight(mainFc, 420);

    // ---- FC-C5 static attribute: height="600" → 600px ----
    await expectHeight(staticFc, 600);

    // ---- FC-C3b: re-rendering with a new inline options literal never refetches ----
    expect(feedRequests).toBe(1);
    for (let i = 1; i <= 3; i++) {
      await page.getByTestId('rerender').click();
      await expect(page.getByTestId('tick')).toHaveText(String(i));
    }
    await page.waitForTimeout(500);
    expect(feedRequests, 'inline :options re-render must not refetch eventSources').toBe(1);
    await expect(main.getByText('Feed event')).toBeVisible();
    // ...and the re-renders did not apply options.height either.
    await expectHeight(mainFc, 420);

    // ---- FC-C6: the untitled event has an accessible name ----
    await expect(untitled).toHaveCount(1);

    // ---- FC-C7 + C3a: pointer eventClick carries el + jsEvent; wrapped handler wins ----
    const dragEvent = main.getByRole('button', { name: 'Drag me', exact: true }).first();
    // The readout panes (log, enter-log, set-log) sit above the calendar, so a
    // longer readout must never reflow that row: a calendar that slides out
    // from under the stationary pointer makes the browser fire a real
    // mouseleave, FullCalendar reports eventMouseLeave, and (when the demo
    // re-renders after Playwright's hit-target check, as React does) that
    // overwrites the click's log. Hovering the event updates enter-log, and
    // the click updates log, so this is checked at exactly that moment.
    const calendarTop = await documentTop(main);
    await dragEvent.click();
    await expect(page.getByTestId('enter-log')).toHaveText('eventMouseEnter:drag:url=[]:kind=meeting');
    expect(await documentTop(main), 'readout updates must not move the calendar').toBe(calendarTop);
    await expect(log).toHaveText(/^eventClick:[A-Z]+:click:drag:url=\[\]:kind=meeting$/);

    // ---- FC-C7: keyboard activation → jsEvent is the keydown ----
    await page.getByTestId('rerender').click();
    await dragEvent.focus();
    await page.keyboard.press('Enter');
    await expect(log).toHaveText(/^eventClick:[A-Z]+:keydown:drag:url=\[\]:kind=meeting$/);

    // ---- FC-C7: eventMouseLeave carries el ----
    await dragEvent.hover();
    await expect(page.getByTestId('enter-log')).toHaveText('eventMouseEnter:drag:url=[]:kind=meeting');
    await page.getByRole('heading', { name: 'FullCalendar consumer contract' }).hover();
    await expect(log).toHaveText(/^eventMouseLeave:[A-Z]+:drag:url=\[\]:kind=meeting$/);

    // ---- FC-C7: dateClick carries dayEl + jsEvent ----
    // FullCalendar 7 renders the day cell as a `<div role="cell">` (v6: `<td>`);
    // `dayEl` is still that cell.
    const emptyDay = dayCell('2026-01-28');
    const dayBox = await emptyDay.boundingBox();
    if (!dayBox) throw new Error('day cell has no bounding box');
    await page.mouse.click(dayBox.x + dayBox.width / 2, dayBox.y + dayBox.height - 6);
    await expect(log).toHaveText(/^dateClick:DIV:2026-01-28:(click|mouseup|pointerup)$/);

    // ---- FC-C7: eventDrop carries oldEvent, allDay + url + extendedProps on both refs (same extendedProps object), and revert(); the demo reverts ----
    const fromCell = dayCell('2026-01-13');
    const toCell = dayCell('2026-01-16');
    const from = await centerOf(page, dragEvent);
    const to = await centerOf(page, toCell);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 10, from.y + 2, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
    await expect(log).toHaveText('eventDrop:reverted:old=drag:allDay=true:oldAllDay=true:url=[]:oldUrl=[]:kind=meeting:oldKind=meeting:sameXp=true', { timeout: 10_000 });
    await expect(fromCell.getByText('Drag me')).toBeVisible();
    await expect(toCell.getByText('Drag me')).toHaveCount(0);

    // ---- FC-C5: runtime height '600' → 600, '' → 480 default, 'auto' → content ----
    await page.getByTestId('height-600').click();
    await expectHeight(mainFc, 600);
    await page.getByTestId('height-empty').click();
    await expectHeight(mainFc, 480);
    await page.getByTestId('height-auto').click();
    await expect
      .poll(async () => Math.round(await heightOf(mainFc)), { timeout: 10_000 })
      .not.toBe(480);

    // ---- FC-C8: replacing `events` keeps the feed's events ----
    await page.getByTestId('replace-events').click();
    await expect(main.getByText('Replaced')).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText('Drag me')).toHaveCount(0);
    await expect(untitled).toHaveCount(0);
    await expect(main.getByText('Feed event')).toBeVisible();
    expect(feedRequests).toBe(1);

    // ---- Locale week start (all six targets) ----
    const localeCal = page.getByTestId('locale-calendar');
    await expect(localeCal.getByRole('columnheader').first()).toContainText('Montag', { timeout: 10_000 });
    const unregistered = page.getByTestId('locale-unregistered-calendar');
    await expect(unregistered.getByRole('columnheader').first()).toContainText('Sonntag', { timeout: 10_000 });

    // ---- FullCalendar 7: every handle verb once (not Angular: see header) ----
    if (target !== 'angular') {
      const verbs = page.getByTestId('verbs-calendar');
      const verbLog = page.getByTestId('verb-log');
      const selectLog = page.getByTestId('select-log');
      const title = verbs.getByRole('heading', { level: 2 }).first();
      const verb = async (name: string) => page.getByTestId(`verb-${name}`).click();
      await expect(title).toHaveText('January 2026', { timeout: 10_000 });

      await verb('getDate');
      await expect(verbLog).toHaveText('getDate:2026-01-15');
      await verb('getEvents');
      await expect(verbLog).toHaveText('getEvents:verb-seed');
      await verb('addEvent');
      await expect(verbLog).toHaveText('addEvent:added');
      await expect(verbs.getByText('Added by verb')).toBeVisible();
      await verb('getEvents');
      await expect(verbLog).toHaveText('getEvents:verb-seed,added');
      await verb('removeEvent');
      await expect(verbLog).toHaveText('removeEvent:ok');
      await expect(verbs.getByText('Added by verb')).toHaveCount(0);

      await verb('next');
      await expect(title).toHaveText('February 2026');
      await verb('prev');
      await expect(title).toHaveText('January 2026');
      await verb('nextYear');
      await expect(title).toHaveText('January 2027');
      await verb('prevYear');
      await expect(title).toHaveText('January 2026');
      await verb('gotoDate');
      await expect(title).toHaveText('March 2026');
      await verb('today');
      await expect(title).toHaveText('January 2026');
      await expect(verbLog).toHaveText('today:ok');

      await verb('changeView');
      await expect(verbLog).toHaveText('changeView:ok');
      // FullCalendar 7 titles a week by its month ("January 2026"), so the time
      // grid shows in the day-by-day column headers of the week of Jan 15.
      const weekCols = verbs.getByRole('columnheader');
      await expect(weekCols).toHaveCount(7);
      await expect(weekCols.first()).toContainText('January 11, 2026');
      await expect(weekCols.last()).toContainText('January 17, 2026');
      // The time grid's scroller: the largest scrollable box inside the calendar.
      const scrollTop = () =>
        verbs.locator('.rozie-fullcalendar').first().evaluate((root) => {
          let best = 0;
          for (const el of Array.from(root.querySelectorAll('*'))) {
            if (el.scrollHeight > el.clientHeight + 1) best = Math.max(best, el.scrollTop);
          }
          return best;
        });
      const scrollBefore = await scrollTop();
      await verb('scrollToTime');
      await expect(verbLog).toHaveText('scrollToTime:ok');
      await expect.poll(scrollTop, { timeout: 10_000 }).toBeGreaterThan(scrollBefore);

      await verb('selectRange');
      await expect(verbLog).toHaveText('selectRange:ok');
      await expect(selectLog).toHaveText(/^select:2026-01-13T10:00:00.*:2026-01-13T12:00:00/);
      await verb('clearSelection');
      await expect(verbLog).toHaveText('clearSelection:ok');
      await expect(selectLog).toHaveText('unselect:null');
    }

    // ---- FullCalendar 7: the deprecated updateSize verb is a no-op that does not throw ----
    if (target !== 'angular') {
      await page.getByTestId('update-size').click();
      await expect(log).toHaveText('updateSize:ok');
    }

    // ---- FC-C9: after unmount the handle's getApi() is null ----
    if (target !== 'angular') {
      await page.getByTestId('teardown').click();
      await expect(main).toHaveCount(0, { timeout: 10_000 });
      await page.getByTestId('probe-api').click();
      await expect(log).toHaveText('api-after-unmount:null');
    }

    // The wrapped eventClick was never replaced by options.eventClick.
    await expect(log).not.toHaveText('options-eventClick-LEAKED');
    expect(pageErrors, `uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
  });
}
