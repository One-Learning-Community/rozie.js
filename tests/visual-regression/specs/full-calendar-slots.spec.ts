import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * FullCalendar all-11-slot DOM-presence spec (Phase 28 Plan 03, REQ-28-4;
 * extended for the consumer-extensible plugin merge + noEventsContent slot;
 * moved to FullCalendar 7's slot names).
 *
 * `examples/demos/FullCalendarAllSlotsDemo.rozie` fills ALL ELEVEN FullCalendar
 * portal-slots, binds the 5 new events, and passes a passthrough `:options`
 * value. This spec is the BEHAVIORAL tier of REQ-28-4: it proves every slot
 * MOUNTS and DISPOSES across all 6 targets WITHOUT a pixel baseline (the
 * pixel tier is FullCalendarSlotsDemo → the date-pinned FullCalendarSlots
 * matrix cell, which covers only event/dayCellTop/dayHeader visually).
 *
 * PLUGIN MERGE: the `noEventsContent` slot surfaces ONLY in a list view with
 * zero events — and a list view exists ONLY because the demo passes the
 * consumer-supplied `fullcalendar/list` plugin via `:options.plugins`, which
 * the wrapper MERGES with its baked-in defaults (dayGrid/timeGrid/interaction/
 * classic theme) instead of clobbering. Asserting `slot-noEventsContent` mounts
 * therefore TRANSITIVELY PROVES the plugin-merge: were the merge clobbering,
 * `listPlugin` would never register, `listWeek` would not render, and
 * `noEventsContent` would never fire.
 *
 * WHY DOM-PRESENCE, NO SCREENSHOT (per `feedback_vr_linux_baselines`): a
 * structural-only spec runs locally on macOS without any Docker baseline regen.
 * The signal is DOM presence (`toHaveCount`/`toBeVisible` on the slot-<name>
 * markers), NOT pixels — macOS Chromium kerning drift is irrelevant here.
 *
 * The slots are driven across the views that surface them:
 *   - dayGridMonth (default): event, dayCellTop, dayHeader, inlineWeekNumber
 *     (weekNumbers:true), and moreLink (dayMaxEvents:2 overflow — the demo
 *     seeds 4 events on one day)
 *   - timeGridWeek (via the demo's `view-week` control): slotHeader,
 *     allDayHeader (all-day axis) and weekNumberHeader (weekNumbers:true);
 *     in the week of the engine's pinned `now` (2026-06-15T10:00, with the
 *     curated `nowIndicator` prop on) also nowIndicatorHeader +
 *     nowIndicatorLine. The demo is not a pixel cell, so pinning `now` inside
 *     the seeded week costs no determinism.
 *   - listWeek with zero events: noEventsContent
 * FullCalendar 7 does not render dayCellTop in time-grid views (its all-day
 * row has no day-number top), so dayCellTop is a dayGrid-only slot here.
 *
 * DISPOSE: flipping the demo's `teardown` r-if gate must drop every slot marker
 * to count 0 — the portal dispose path firing across all 6 targets.
 *
 * NEW EVENTS: `eventsSet` fires on mount/mutation and is observed BROADLY (all
 * 6 targets). The gesture-driven `eventMouseEnter` (via hover) is asserted on a
 * SINGLE representative target (vue — the deterministic D-10 baseline target)
 * to avoid cross-target pointer-gesture flakiness; the payload-shape proof only
 * needs one target per the SPEC acceptance ("on AT LEAST ONE target").
 *
 * PASSTHROUGH (REQ-28-2 "takes effect"): the `:options` `dayMaxEvents:2` must
 * produce the engine's "Show N more events" link, and `weekNumbers:true` the
 * week-number cells (FullCalendar only calls `inlineWeekNumberContent` /
 * `weekNumberHeaderContent` when `weekNumbers` is on, so the two week-number
 * slot markers are that proof).
 *
 * FullCalendar 7 renders hashed class names (`fc-classic-*`), so engine DOM is
 * selected through ARIA roles/labels and the wrapper's own `.rozie-fullcalendar`
 * root, never `.fc-*` classes. For Lit cells the engine DOM lives in the
 * producer's shadow DOM, but Playwright's CSS and role locators pierce shadow
 * boundaries by default.
 *
 * The existing full-calendar.spec.ts + full-calendar-behavior.spec.ts are
 * separate — this is a SEPARATE example key (FullCalendarAllSlots),
 * deliberately NOT in matrix.spec.ts EXAMPLES.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;

// Every portal slot the wrapper declares (FullCalendar 7 names).
const SLOT_NAMES = [
  'event',
  'dayCellTop',
  'dayHeader',
  'slotHeader',
  'inlineWeekNumber',
  'weekNumberHeader',
  'nowIndicatorHeader',
  'nowIndicatorLine',
  'moreLink',
  'allDayHeader',
  'noEventsContent',
] as const;

// The single representative target for the gesture-driven event assertions
// (eventMouseEnter / unselect). Vue is the deterministic D-10 baseline target.
const GESTURE_TARGET: typeof TARGETS[number] = 'vue';

const KNOWN_FAILING: ReadonlySet<typeof TARGETS[number]> = new Set<
  typeof TARGETS[number]
>();

for (const target of TARGETS) {
  // Build-availability gate — when the per-target VR sub-build did not produce
  // `dist/<target>/`, register the cell as `test.fixme` (known-pending) rather
  // than erroring. A GREEN spec RUN is a 28-04 gate (it builds the per-target
  // dist); until then every cell is fixme'd here.
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  const runner = !built || KNOWN_FAILING.has(target) ? test.fixme : test;
  runner(`full-calendar-slots [${target}]: all 11 portal-slots mount + dispose`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    // Vue's and Angular's error handlers catch a throwing handler and only
    // console.error it, so pageerror alone misses those two targets.
    page.on('console', (msg) => {
      if (msg.type() === 'error') pageErrors.push(`console.error: ${msg.text()}`);
    });

    await page.goto(`/?example=FullCalendarAllSlots&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();

    // MOUNT — wait for the wrapper root the engine mounts into + the toolbar
    // title (the engine's `role="heading" aria-level="2"`), which proves the
    // chrome rendered. The demo starts in dayGridMonth.
    const calendar = mount.locator('.rozie-fullcalendar');
    await expect(calendar).toBeVisible({ timeout: 10_000 });
    await expect(calendar.getByRole('heading', { level: 2 }).first()).toBeVisible({
      timeout: 10_000,
    });

    // ---- dayGridMonth slots: event / dayCellTop / dayHeader / inlineWeekNumber / moreLink ----
    // Each filled slot renders its distinct slot-<name> marker into the
    // engine-owned cell.
    await expect(mount.getByTestId('slot-event')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    await expect(mount.getByTestId('slot-dayCellTop')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    await expect(mount.getByTestId('slot-dayHeader')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    // inlineWeekNumber renders because the passthrough :options carries
    // weekNumbers:true (FullCalendar calls inlineWeekNumberContent only then)
    // — the first PASSTHROUGH "takes effect" proof.
    await expect(mount.getByTestId('slot-inlineWeekNumber')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    // moreLink renders because the day is seeded with 4 events past the
    // passthrough dayMaxEvents:2 — the second PASSTHROUGH proof.
    await expect(mount.getByTestId('slot-moreLink')).not.toHaveCount(0, {
      timeout: 10_000,
    });

    // ---- PASSTHROUGH took effect (engine-native proof) ----
    // The portal markers above prove the consumer fill reached the cell; the
    // engine's own "Show 2 more events" link (`role="button"`, a `title`, the
    // popover trigger) proves dayMaxEvents reached the engine.
    await expect(
      calendar.getByTitle(/^Show \d+ more events?$/).first(),
    ).toBeVisible({ timeout: 10_000 });

    // ---- eventsSet (broad — all 6 targets) ----
    // eventsSet fires on mount/mutation; the demo records it into the state
    // pane. It carries the REQ-28-3 { events: [...] } shape — the demo surfaces
    // the count, the cross-target-stable payload proof.
    await expect(mount.getByTestId('state-last-event')).toContainText(/eventsSet|loading/, {
      timeout: 10_000,
    });

    // ---- timeGridWeek slots ----
    // Switch to the time-grid view via the demo's control. The calendar's date
    // is still 2026-06-15, so the week shown contains the engine's pinned
    // `now` (2026-06-15T10:00) and the now-indicator renders.
    await mount.getByTestId('view-week').click();
    await expect(mount.getByTestId('state-view')).toHaveText('timeGridWeek', {
      timeout: 10_000,
    });
    // slotHeader — the time-axis labels, one per slot row.
    await expect(mount.getByTestId('slot-slotHeader')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    // allDayHeader — the all-day axis label.
    await expect(mount.getByTestId('slot-allDayHeader')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    // weekNumberHeader — the time-grid's week number (weekNumbers:true).
    await expect(mount.getByTestId('slot-weekNumberHeader')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    // nowIndicatorHeader + nowIndicatorLine — the two halves of the
    // now-indicator (v6's single nowIndicatorContent split in v7). They render
    // because the curated `nowIndicator` prop is on and the pinned `now` lies
    // inside this week.
    await expect(mount.getByTestId('slot-nowIndicatorHeader')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    await expect(mount.getByTestId('slot-nowIndicatorLine')).not.toHaveCount(0, {
      timeout: 10_000,
    });

    // ---- NEW gesture events — single representative target only ----
    // Hover an event tile → eventMouseEnter. Pointer gestures are flaky
    // cross-target, so per the SPEC acceptance this runs only on
    // GESTURE_TARGET (vue). Switch back to month so the event tiles (seeded on
    // a single day) are reliably present.
    if (target === GESTURE_TARGET) {
      await mount.getByTestId('view-month').click();
      await expect(mount.getByTestId('state-view')).toHaveText('dayGridMonth', {
        timeout: 10_000,
      });
      const eventMarker = mount.getByTestId('slot-event').first();
      await expect(eventMarker).toBeVisible({ timeout: 10_000 });
      await eventMarker.hover();
      await expect(mount.getByTestId('state-last-event')).toHaveText(
        'eventMouseEnter',
        { timeout: 10_000 },
      );
      // The detail cell carries the REQ-28-3 event sub-object shape (title/id).
      await expect(mount.getByTestId('state-last-detail')).toContainText('id=', {
        timeout: 10_000,
      });
      // 260929-lya FC-FB-3: the eventMouseEnter payload carries `el`, the event's DOM element.
      await expect(mount.getByTestId('state-last-detail')).toContainText('el=element', {
        timeout: 10_000,
      });
    }

    // ---- noEventsContent slot — list-view + zero events ----
    // PROVES THE PLUGIN MERGE TRANSITIVELY: the demo passes the consumer-supplied
    // fullcalendar/list plugin via :options.plugins. The wrapper MERGES it with
    // its baked-in defaults rather than clobbering, so `listWeek` becomes a
    // real view. The demo's `view-empty-list` control clears the events AND
    // switches to listWeek; FullCalendar's empty-list state routes through the
    // noEventsContent hook → the noEventsContent portal-slot. Were the merge
    // clobbering, listWeek would never render and this marker never mount.
    // (Broad — all 6 targets.)
    await mount.getByTestId('view-empty-list').click();
    await expect(mount.getByTestId('state-view')).toHaveText('listWeek', {
      timeout: 10_000,
    });
    // The list view's empty state renders (proves listPlugin registered via
    // the merge — a non-merged wrapper would silently stay on the prior view).
    // FullCalendar 7 marks it `role="status"`; the fill sits inside it.
    await expect(calendar.getByRole('status')).toContainText('nothing scheduled', {
      timeout: 10_000,
    });
    await expect(mount.getByTestId('slot-noEventsContent')).not.toHaveCount(0, {
      timeout: 10_000,
    });

    // ---- DISPOSE — flip the teardown r-if gate; every slot marker drops to 0 ----
    await mount.getByTestId('teardown').click();
    await expect(mount.getByTestId('torn-down')).toBeVisible({ timeout: 10_000 });
    for (const slot of SLOT_NAMES) {
      await expect(mount.getByTestId(`slot-${slot}`)).toHaveCount(0, { timeout: 10_000 });
    }
    // The engine itself is gone too (portal dispose fired on unmount).
    await expect(mount.locator('.rozie-fullcalendar')).toHaveCount(0, { timeout: 10_000 });

    // No uncaught runtime errors across all interactions.
    expect(pageErrors, `uncaught page errors: ${pageErrors.join('; ')}`).toEqual(
      [],
    );
  });
}

// ---- LIVE-PORTAL LEAK: fills must be disposed when their cells go away ----
// FullCalendarAllSlotsDemo renders a hidden PortalLifeProbe in every slot fill.
// The probe counts live instances in globalThis.__rozieLivePortals[name]; the
// DOM count is the probe nodes still attached. A portal whose DOM was removed
// without unmounting its component leaves live > dom.

async function liveMatchesDom(
  page: import('@playwright/test').Page,
  name: string,
): Promise<{ live: number; dom: number }> {
  const live = await page.evaluate(
    (n) =>
      ((globalThis as unknown as { __rozieLivePortals?: Record<string, number> })
        .__rozieLivePortals?.[n] ?? 0),
    name,
  );
  // Playwright CSS locators pierce open shadow roots (Lit).
  const dom = await page.locator(`[data-portal-probe="${name}"]`).count();
  return { live, dom };
}

// Soft + polled: every checkpoint reports in one run, and the comparison waits
// for the framework's async unmount instead of a fixed sleep.
const softExpect = expect.configure({ soft: true });
const POLL = { timeout: 5_000 };

/** Polls until live === dom for `name`; the failure message carries both. */
async function expectLiveMatchesDom(
  page: import('@playwright/test').Page,
  name: string,
  checkpoint: string,
): Promise<void> {
  await softExpect
    .poll(
      async () => {
        const r = await liveMatchesDom(page, name);
        return `live=${r.live} dom=${r.dom}`;
      },
      { ...POLL, message: `${checkpoint}: live.${name} vs dom.${name}` },
    )
    // Same number on both sides (the backreference).
    .toMatch(/^live=(\d+) dom=\1$/);
}

/**
 * live === dom for EVERY slot at a checkpoint, not only the ones the view
 * shows: a slot the view just stopped surfacing must drop to live 0 with its
 * DOM (that is its unmount hook's disposal proof), and one it still surfaces
 * must not leak replaced fills.
 */
async function expectAllLiveMatchDom(
  page: import('@playwright/test').Page,
  checkpoint: string,
): Promise<void> {
  for (const name of SLOT_NAMES) await expectLiveMatchesDom(page, name, checkpoint);
}

// The slots each checkpoint's view surfaces. live === dom alone cannot see a
// fill disposed while its cell is still on screen when the probe's DOM goes with
// it (both drop to 0), so every surfaced slot must also have dom > 0 and live > 0.
// FullCalendar 7 renders dayCellTop only in dayGrid views (v6 also ran the
// dayCell hooks on time-grid day lanes), so the week sets do not list it.
const MONTH_WITH_EVENTS = ['event', 'dayCellTop', 'dayHeader', 'inlineWeekNumber', 'moreLink'] as const;
const MONTH_NO_EVENTS = ['dayCellTop', 'dayHeader', 'inlineWeekNumber'] as const;
const WEEK_NO_EVENTS = ['dayHeader', 'slotHeader', 'allDayHeader', 'weekNumberHeader'] as const;
// The week of the pinned `now`: the seeded all-day events (two shown plus the
// "+2" overflow link) and both now-indicator halves.
const WEEK_OF_NOW = [
  'event',
  'dayHeader',
  'slotHeader',
  'allDayHeader',
  'weekNumberHeader',
  'nowIndicatorHeader',
  'nowIndicatorLine',
  'moreLink',
] as const;

/** Polls until every slot in `names` has a live fill in the DOM. */
async function expectSurfacedSlotsLive(
  page: import('@playwright/test').Page,
  names: readonly string[],
  checkpoint: string,
): Promise<void> {
  await softExpect
    .poll(
      async () => {
        const empty: string[] = [];
        for (const name of names) {
          const r = await liveMatchesDom(page, name);
          if (r.dom === 0 || r.live === 0) empty.push(`${name}: live=${r.live} dom=${r.dom}`);
        }
        return empty;
      },
      { ...POLL, message: `${checkpoint}: every surfaced slot has a live fill (dom > 0)` },
    )
    .toEqual([]);
}

for (const target of TARGETS) {
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  const runner = !built ? test.fixme : test;
  runner(`full-calendar-slots [${target}]: portals are disposed when cells go away`, async ({
    page,
  }) => {
    // Room for every soft checkpoint to time out on a red run.
    test.setTimeout(300_000);
    await page.goto(`/?example=FullCalendarAllSlots&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    const calendar = mount.locator('.rozie-fullcalendar');
    await expect(calendar).toBeVisible({ timeout: 10_000 });
    await expect(mount.getByTestId('slot-event')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    const nextBtn = calendar.getByRole('button', { name: /^Next / });
    // The toolbar's "Today" button is named for the view; this one exists only
    // once the engine has switched to the week view.
    const todayBtn = calendar.getByRole('button', { name: 'This Week' });

    // after mount
    await softExpect
      .poll(async () => (await liveMatchesDom(page, 'event')).live, {
        ...POLL,
        message: 'mount: live.event > 0',
      })
      .toBeGreaterThan(0);
    await expectAllLiveMatchDom(page, 'mount');
    await expectSurfacedSlotsLive(page, MONTH_WITH_EVENTS, 'mount');

    // after 3x next (June -> September: the seeded events leave the view).
    // event, moreLink, inlineWeekNumber and dayCellTop fills sit inside day
    // cells or rows, so the detached-node sweep never reaches them: their own
    // *WillUnmount hooks must dispose them (dayCellTop through
    // dayCellWillUnmount, whose info.el contains the dayCellTop content).
    for (let i = 0; i < 3; i++) {
      await nextBtn.click();
    }
    await expect(calendar.getByRole('heading', { level: 2 })).toHaveText(/September 2026/, {
      timeout: 10_000,
    });
    await expectAllLiveMatchDom(page, 'next x3');
    await expectSurfacedSlotsLive(page, MONTH_NO_EVENTS, 'next x3');
    // A consumer's own options.eventWillUnmount still runs alongside the
    // wrapper's dispose hook, and runs FIRST: every call still finds the event
    // fill's probe inside the cell (the wrapper disposes after it returns).
    await softExpect
      .poll(
        () =>
          page.evaluate(() => {
            const g = globalThis as unknown as {
              __fcConsumerUnmounts?: number;
              __fcConsumerUnmountsWithFill?: number;
            };
            return `calls=${g.__fcConsumerUnmounts ?? 0} withFill=${g.__fcConsumerUnmountsWithFill ?? 0}`;
          }),
        { ...POLL, message: 'next x3: options.eventWillUnmount ran, before the dispose' },
      )
      .toMatch(/^calls=([1-9]\d*) withFill=\1$/);

    // after view-week (September, no events). The month's dayCellTop and
    // inlineWeekNumber fills must all be disposed (live.dayCellTop === 0 ===
    // dom), and the time grid's slotHeader / allDayHeader / weekNumberHeader
    // fills are live.
    await mount.getByTestId('view-week').click();
    await expect(mount.getByTestId('state-view')).toHaveText('timeGridWeek', {
      timeout: 10_000,
    });
    // The engine applies the view change after the demo's state does.
    await expect(calendar.getByRole('tab', { name: 'Week view' })).toHaveAttribute(
      'aria-selected',
      'true',
      { timeout: 10_000 },
    );
    await expectAllLiveMatchDom(page, 'view-week');
    await expectSurfacedSlotsLive(page, WEEK_NO_EVENTS, 'view-week');

    // after Today in the week view (the week of the pinned `now`, 2026-06-15):
    // both now-indicator halves render, with the seeded all-day events.
    // The week title names only the month ("June 2026"); the Today button is
    // disabled exactly while the shown range contains `now`.
    await todayBtn.click();
    await expect(calendar.getByRole('heading', { level: 2 })).toHaveText(/June 2026/, {
      timeout: 10_000,
    });
    await expect(todayBtn).toBeDisabled({ timeout: 10_000 });
    await expectAllLiveMatchDom(page, 'week of now');
    await expectSurfacedSlotsLive(page, WEEK_OF_NOW, 'week of now');

    // after next in the week view (June 21-27: `now` and the events leave the
    // view). nowIndicatorHeader / nowIndicatorLine must be disposed by their
    // own unmount hooks (live === 0 === dom).
    await nextBtn.click();
    await expect(todayBtn).toBeEnabled({ timeout: 10_000 });
    await expectAllLiveMatchDom(page, 'next week');
    await expectSurfacedSlotsLive(page, WEEK_NO_EVENTS, 'next week');

    // after the empty list (events cleared, listWeek): the noEventsContent fill
    // is live, and every fill of the week view is gone.
    await mount.getByTestId('view-empty-list').click();
    await expect(mount.getByTestId('state-view')).toHaveText('listWeek', {
      timeout: 10_000,
    });
    await expect(calendar.getByRole('status')).toContainText('nothing scheduled', {
      timeout: 10_000,
    });
    await expectAllLiveMatchDom(page, 'empty list');
    await expectSurfacedSlotsLive(page, ['noEventsContent'], 'empty list');

    // Leave the list with the events back: noEventsWillUnmount must dispose the
    // noEventsContent fill (live === 0 === dom).
    await mount.getByTestId('restore-events').click();
    await mount.getByTestId('view-month').click();
    await expect(mount.getByTestId('state-view')).toHaveText('dayGridMonth', {
      timeout: 10_000,
    });
    await expect(calendar.getByRole('status')).toHaveCount(0, { timeout: 10_000 });
    await softExpect
      .poll(
        async () => {
          const r = await liveMatchesDom(page, 'noEventsContent');
          return `live=${r.live} dom=${r.dom}`;
        },
        { ...POLL, message: 'left the list: noEventsContent disposed' },
      )
      .toBe('live=0 dom=0');
    await expectAllLiveMatchDom(page, 'left the list');

    // Back to the seeded month (the calendar date is now in June) so the event
    // cells are live again: bump-events must then re-render event content on
    // cells that stay on screen. The time grid's slotHeader / allDayHeader /
    // weekNumberHeader fills must be disposed.
    await mount.getByTestId('view-month').click();
    await expect(mount.getByTestId('state-view')).toHaveText('dayGridMonth', {
      timeout: 10_000,
    });
    await expect(calendar.getByRole('heading', { level: 2 })).toHaveText(/June 2026/, {
      timeout: 10_000,
    });
    await expect(mount.getByTestId('slot-event')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    await softExpect
      .poll(async () => (await liveMatchesDom(page, 'event')).dom, {
        ...POLL,
        message: 'back to June: dom.event > 0',
      })
      .toBeGreaterThan(0);
    await expectAllLiveMatchDom(page, 'back to June');
    await expectSurfacedSlotsLive(page, MONTH_WITH_EVENTS, 'back to June');

    // after bump-events (new event objects, new titles)
    await mount.getByTestId('bump-events').click();
    await expect(mount.getByTestId('slot-event').first()).toContainText('+', {
      timeout: 10_000,
    });
    await expectAllLiveMatchDom(page, 'bump-events');
    await expectSurfacedSlotsLive(page, MONTH_WITH_EVENTS, 'bump-events');

    // after teardown
    const consumerCounts = () =>
      page.evaluate(() => {
        const g = globalThis as unknown as {
          __fcConsumerUnmounts?: number;
          __fcConsumerUnmountsWithFill?: number;
        };
        return { calls: g.__fcConsumerUnmounts ?? 0, withFill: g.__fcConsumerUnmountsWithFill ?? 0 };
      });
    const beforeTeardown = await consumerCounts();
    await mount.getByTestId('teardown').click();
    await expect(mount.getByTestId('torn-down')).toBeVisible({ timeout: 10_000 });
    // The consumer's eventWillUnmount fired by instance.destroy() still sees
    // each event fill: the wrapper disposes the fills after destroy(). Checked
    // where the wrapper's order decides it (angular, solid). On vue, svelte,
    // lit and react the compiled component tears down its own portal fills
    // before the author's $onMount cleanup runs (vue/svelte/lit bulk portal
    // teardown is registered ahead of it; react unmounts createPortal children
    // in the commit, before passive-effect cleanups), so the cells are already
    // empty when destroy() runs. That is emitter-owned ordering.
    if (target === 'angular' || target === 'solid') await softExpect
      .poll(
        async () => {
          const now = await consumerCounts();
          return `calls=${now.calls - beforeTeardown.calls} withFill=${now.withFill - beforeTeardown.withFill}`;
        },
        { ...POLL, message: 'teardown: options.eventWillUnmount ran, before the dispose' },
      )
      .toMatch(/^calls=([1-9]\d*) withFill=\1$/);
    await softExpect
      .poll(
        async () => {
          const leaked: string[] = [];
          for (const name of SLOT_NAMES) {
            const t = await liveMatchesDom(page, name);
            if (t.live !== 0) leaked.push(`${name}=${t.live}`);
          }
          return leaked;
        },
        { ...POLL, message: 'teardown: live portals left' },
      )
      .toEqual([]);
  });
}

// ---- A throwing fill dispose must not stop the other fills or the calendar ----
// With `?throwFill` the demo adds ThrowingFill (its unmount throws) to every
// dayHeader fill. dayHeader fills are the first ones the wrapper records, so a
// teardown loop that stopped at the throw would skip every other fill and
// instance.destroy().
//
// Navigation (the *WillUnmount and detached-node sweep paths) is checked on
// every target except React. On React the fill's unmount error goes through
// React's own commit and, with no error boundary, unmounts the consumer's root;
// no wrapper code runs in that path.
//
// Teardown (instance.destroy() then disposeAllPortals()) is checked on vue,
// svelte, lit and solid. On vue, svelte and lit it is a regression guard: those
// frameworks report the fill's error themselves, so the fill dispose does not
// throw there. On solid the compiled component's own portal teardown (the
// `portalDisposers` loop) disposes the throwing fill; each disposer runs in
// isolation, so the throw is reported and the consumer's r-if update completes.
// Not on angular: the fill views live in the component's own anchor
// ViewContainerRef, so Angular destroys them in its post-order view-tree
// teardown, before the component's DestroyRef callbacks (and the guarded
// `_portalViews` loop) run. The fill's throw escapes Angular's destroy and
// aborts the consumer's r-if update; no emitted code runs in that path.
// Proof that destroy() ran: the consumer's options.eventWillUnmount fires for
// the events on screen.
const NAV_TARGETS: ReadonlySet<string> = new Set(['vue', 'svelte', 'angular', 'solid', 'lit']);
const TEARDOWN_TARGETS: ReadonlySet<string> = new Set(['vue', 'svelte', 'lit', 'solid']);

for (const target of TARGETS) {
  if (!NAV_TARGETS.has(target)) continue;
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  const runner = !built ? test.fixme : test;
  runner(`full-calendar-slots [${target}]: a throwing fill dispose does not stop the calendar`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    const consumerUnmounts = () =>
      page.evaluate(
        () =>
          (globalThis as unknown as { __fcConsumerUnmounts?: number })
            .__fcConsumerUnmounts ?? 0,
      );

    await page.goto(`/?example=FullCalendarAllSlots&target=${target}&throwFill`);
    const mount = page.getByTestId('rozie-mount');
    const calendar = mount.locator('.rozie-fullcalendar');
    await expect(calendar).toBeVisible({ timeout: 10_000 });
    await expect(mount.locator('[data-throwing-fill]')).not.toHaveCount(0, {
      timeout: 10_000,
    });

    // Navigate across months, then to the week view: the dayHeader fills are
    // replaced or unmounted and each throws.
    for (let i = 0; i < 3; i++) {
      await calendar.getByRole('button', { name: /^Next / }).click();
    }
    await softExpect(calendar.getByRole('heading', { level: 2 })).toHaveText(/September 2026/, {
      timeout: 5_000,
    });
    await expectLiveMatchesDom(page, 'dayCellTop', 'throwing fill, next x3');
    await expectLiveMatchesDom(page, 'event', 'throwing fill, next x3');
    await mount.getByTestId('view-week').click();
    await softExpect(mount.getByTestId('slot-slotHeader')).not.toHaveCount(0, {
      timeout: 5_000,
    });
    // FullCalendar 7 renders no dayCellTop in the time grid, so this is the
    // month's dayCellTop fills all disposed (live 0) despite the throwing
    // dayHeader fills beside them.
    await expectLiveMatchesDom(page, 'dayCellTop', 'throwing fill, view-week');
    await expectLiveMatchesDom(page, 'slotHeader', 'throwing fill, view-week');

    // The throw was reported, not swallowed.
    await softExpect
      .poll(() => errors.some((e) => e.includes('rozie-test: fill teardown threw')), {
        ...POLL,
        message: 'throwing fill: the teardown error is reported',
      })
      .toBe(true);

    if (!TEARDOWN_TARGETS.has(target)) return;

    // Back to the June month view so events are on screen, then tear down.
    await mount.getByTestId('view-month').click();
    for (let i = 0; i < 3; i++) {
      await calendar.getByRole('button', { name: /^Previous / }).click();
    }
    await expect(mount.getByTestId('slot-event')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    const before = await consumerUnmounts();
    await mount.getByTestId('teardown').click();
    await expect(mount.getByTestId('torn-down')).toBeVisible({ timeout: 10_000 });
    await softExpect
      .poll(consumerUnmounts, {
        ...POLL,
        message: 'throwing fill, teardown: instance.destroy() ran (eventWillUnmount fired)',
      })
      .toBeGreaterThan(before);
    await softExpect
      .poll(
        async () => {
          const leaked: string[] = [];
          for (const name of SLOT_NAMES) {
            if (name === 'dayHeader') continue;
            const t = await liveMatchesDom(page, name);
            if (t.live !== 0) leaked.push(`${name}=${t.live}`);
          }
          return leaked;
        },
        { ...POLL, message: 'throwing fill, teardown: live portals left' },
      )
      .toEqual([]);
  });
}
