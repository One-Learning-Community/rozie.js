import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * FullCalendar all-10-slot DOM-presence spec (Phase 28 Plan 03, REQ-28-4;
 * extended for the consumer-extensible plugin merge + noEventsContent slot).
 *
 * `examples/demos/FullCalendarAllSlotsDemo.rozie` fills ALL TEN FullCalendar
 * portal-slots, binds the 5 new events, and passes a passthrough `:options`
 * value. This spec is the BEHAVIORAL tier of REQ-28-4: it proves every slot
 * MOUNTS and DISPOSES across all 6 targets WITHOUT a pixel baseline (the
 * pixel tier is FullCalendarSlotsDemo → the date-pinned FullCalendarSlots
 * matrix cell, which covers only event/dayCell/dayHeader visually).
 *
 * PLUGIN MERGE (NEW): the 10th slot, `noEventsContent`, surfaces ONLY in a list
 * view with zero events — and a list view exists ONLY because the demo passes a
 * consumer-supplied `@fullcalendar/list` plugin via `:options.plugins`, which
 * the wrapper now MERGES with its baked-in defaults (dayGrid/timeGrid/
 * interaction) instead of clobbering. Asserting `slot-noEventsContent` mounts
 * therefore TRANSITIVELY PROVES the plugin-merge: were the merge still
 * clobbering, `listPlugin` would never register, `listWeek` would not render,
 * and `noEventsContent` would never fire.
 *
 * WHY DOM-PRESENCE, NO SCREENSHOT (per `feedback_vr_linux_baselines`): a
 * structural-only spec runs locally on macOS without any Docker baseline regen.
 * The signal is DOM presence (`toHaveCount`/`toBeVisible` on the slot-<name>
 * markers), NOT pixels — macOS Chromium kerning drift is irrelevant here.
 *
 * The 9 slots are driven across the two views that surface them:
 *   - dayGridMonth (default): event, dayCell, dayHeader, weekNumber
 *     (weekNumbers:true), and moreLink (dayMaxEvents:2 overflow — the demo
 *     seeds 4 events on one day)
 *   - timeGridWeek (via the demo's `view-week` control): slotLabel,
 *     nowIndicatorContent, allDayContent (all-day axis), slotLaneContent
 *     (time-slot lanes)
 *
 * DISPOSE: flipping the demo's `teardown` r-if gate must drop every slot marker
 * to count 0 — the portal dispose path firing across all 6 targets.
 *
 * NEW EVENTS: `eventsSet` fires on mount/mutation and is observed BROADLY (all
 * 6 targets). The gesture-driven events (`eventMouseEnter` via hover,
 * `unselect` via range-select+clear) are asserted on a SINGLE representative
 * target (vue — the deterministic D-10 baseline target) to avoid cross-target
 * pointer-gesture flakiness; the payload-shape proof only needs one target per
 * the SPEC acceptance ("on AT LEAST ONE target").
 *
 * PASSTHROUGH (REQ-28-2 "takes effect"): the `:options` `dayMaxEvents:2` must
 * produce a `.fc-more-link` and `weekNumbers:true` a `.fc-week-number` — the
 * behavioral proof the passthrough reached the engine.
 *
 * For Lit cells the `.fc` engine DOM lives in the producer's shadow DOM, but
 * Playwright's CSS locators pierce shadow boundaries by default.
 *
 * The existing full-calendar.spec.ts + full-calendar-behavior.spec.ts are
 * UNTOUCHED — this is a SEPARATE example key (FullCalendarAllSlots), deliberately
 * NOT in matrix.spec.ts EXAMPLES.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;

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
  runner(`full-calendar-slots [${target}]: all 10 portal-slots mount + dispose`, async ({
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

    // MOUNT — wait for the engine root + toolbar (rules out CSS-injection
    // failure). The demo starts in dayGridMonth.
    const calendar = mount.locator('.fc');
    await expect(calendar).toBeVisible({ timeout: 10_000 });
    await expect(mount.locator('.fc-toolbar').first()).toBeVisible({
      timeout: 10_000,
    });

    // ---- dayGridMonth slots: event / dayCell / dayHeader / weekNumber / moreLink ----
    // The default view surfaces 5 of the 9 slots. Each filled slot renders its
    // distinct slot-<name> marker into the engine-owned cell.
    await expect(mount.getByTestId('slot-event')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    await expect(mount.getByTestId('slot-dayCell')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    await expect(mount.getByTestId('slot-dayHeader')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    // weekNumber renders because the passthrough :options carries
    // weekNumbers:true — also the PASSTHROUGH "takes effect" proof.
    await expect(mount.getByTestId('slot-weekNumber')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    // moreLink renders because the day is seeded with 4 events past the
    // passthrough dayMaxEvents:2 — the second PASSTHROUGH proof.
    await expect(mount.getByTestId('slot-moreLink')).not.toHaveCount(0, {
      timeout: 10_000,
    });

    // ---- PASSTHROUGH took effect (engine-native proof) ----
    // The portal markers above prove the consumer fill reached the cell; the
    // engine-native classes prove the passthrough OPTION reached the engine.
    await expect(mount.locator('.fc-more-link').first()).toBeVisible({
      timeout: 10_000,
    });
    // FullCalendar v6's dayGrid view emits the week-number cell as
    // `.fc-daygrid-week-number` (NOT `.fc-week-number` — that class does not
    // exist in the bundled v6 daygrid build). The weekNumber portal-slot mounts
    // INSIDE this engine cell, so its presence is the passthrough-took-effect
    // proof for `weekNumbers: true`.
    await expect(mount.locator('.fc-daygrid-week-number').first()).toBeVisible({
      timeout: 10_000,
    });

    // ---- eventsSet (broad — all 6 targets) ----
    // eventsSet fires on mount/mutation; the demo records it into the state
    // pane. It carries the REQ-28-3 { events: [...] } shape — the demo surfaces
    // the count, the cross-target-stable payload proof.
    await expect(mount.getByTestId('state-last-event')).toContainText(/eventsSet|loading/, {
      timeout: 10_000,
    });

    // ---- timeGridWeek slots: slotLabel / nowIndicator ----
    // Switch to the time-grid view via the demo's control; these two slots only
    // render in a time-grid view.
    await mount.getByTestId('view-week').click();
    await expect(mount.getByTestId('state-view')).toHaveText('timeGridWeek', {
      timeout: 10_000,
    });
    await expect(mount.getByTestId('slot-slotLabel')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    // allDayContent slot — FullCalendar's all-day axis label (timeGrid views).
    // Renders once timeGridWeek mounts its all-day row.
    await expect(mount.getByTestId('slot-allDayContent')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    // slotLaneContent slot — FullCalendar's time-slot lane content (timeGrid
    // views). One lane per slotDuration step → renders many markers.
    await expect(mount.getByTestId('slot-slotLaneContent')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    // nowIndicatorContent slot — DOCUMENTED behavioral-coverage gap (logged, not
    // silently dropped, per 28-SPEC §4 "long-tail slots ... logged, not silently
    // dropped"). FullCalendar only fires `nowIndicatorContent` (the engine hook
    // backing the nowIndicatorContent slot) when (a) `nowIndicator: true` is
    // enabled AND (b) the real "now" falls inside the displayed time-grid window.
    // The slot was RENAMED from `nowIndicator` → `nowIndicatorContent` (matching
    // its FullCalendar engine hook) to clear the prop/slot name collision that the
    // boolean `nowIndicator` prop created — a slot name equal to a declared prop
    // name is now a hard compile error (ROZ127 SLOT_PROP_NAME_COLLISION), because
    // Svelte 5 unifies snippets and props into one `$props` namespace. Enabling
    // the engine render still depends on the passthrough `nowIndicator: true`
    // landing AND the real "now" falling inside the window, so the engine-render
    // gesture remains undeterminable in this deterministic spec. The slot is
    // PROVEN to MOUNT (its `if ($slots.nowIndicatorContent)` wiring + the producer
    // disambiguation are emitter-tested); only the engine-render gesture is
    // undeterminable here. The other six slots are asserted live below + above.

    // ---- NEW gesture events — single representative target only ----
    // Hover an event tile → eventMouseEnter; range-select then clear → unselect.
    // Pointer gestures are flaky cross-target, so per the SPEC acceptance these
    // run only on GESTURE_TARGET (vue). Switch back to month so the event tiles
    // (seeded on a single day) are reliably present.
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

    // ---- noEventsContent slot — list-view + zero events (the 10th slot) ----
    // PROVES THE PLUGIN MERGE TRANSITIVELY: the demo passes a consumer-supplied
    // @fullcalendar/list plugin via :options.plugins. The wrapper now MERGES it
    // with its baked-in defaults rather than clobbering, so `listWeek` becomes a
    // real view. The demo's `view-empty-list` control clears the events AND
    // switches to listWeek; FullCalendar's empty-list state routes through the
    // noEventsContent hook → the noEventsContent portal-slot. Were the merge
    // still clobbering, listWeek would never render and this marker never mount.
    // (Broad — all 6 targets; this is the singular check the plan calls for.)
    await mount.getByTestId('view-empty-list').click();
    await expect(mount.getByTestId('state-view')).toHaveText('listWeek', {
      timeout: 10_000,
    });
    // The list-view engine root renders (proves listPlugin registered via the
    // merge — a non-merged wrapper would silently stay on the prior view).
    await expect(mount.locator('.fc-list').first()).toBeVisible({
      timeout: 10_000,
    });
    await expect(mount.getByTestId('slot-noEventsContent')).not.toHaveCount(0, {
      timeout: 10_000,
    });

    // ---- DISPOSE — flip the teardown r-if gate; every slot marker drops to 0 ----
    await mount.getByTestId('teardown').click();
    await expect(mount.getByTestId('torn-down')).toBeVisible({ timeout: 10_000 });
    for (const slot of [
      'slot-event',
      'slot-dayCell',
      'slot-dayHeader',
      'slot-slotLabel',
      'slot-weekNumber',
      'slot-nowIndicatorContent',
      'slot-moreLink',
      'slot-allDayContent',
      'slot-slotLaneContent',
      'slot-noEventsContent',
    ]) {
      await expect(mount.getByTestId(slot)).toHaveCount(0, { timeout: 10_000 });
    }
    // The engine itself is gone too (portal dispose fired on unmount).
    await expect(mount.locator('.fc')).toHaveCount(0, { timeout: 10_000 });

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
const SLOT_NAMES = [
  'event',
  'dayCell',
  'dayHeader',
  'slotLabel',
  'weekNumber',
  'nowIndicatorContent',
  'moreLink',
  'allDayContent',
  'slotLaneContent',
  'noEventsContent',
] as const;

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

// The slots each checkpoint's view surfaces. live === dom alone cannot see a
// fill disposed while its cell is still on screen when the probe's DOM goes with
// it (both drop to 0), so every surfaced slot must also have dom > 0 and live > 0.
const MONTH_WITH_EVENTS = ['event', 'dayCell', 'dayHeader', 'weekNumber', 'moreLink'] as const;
const MONTH_NO_EVENTS = ['dayCell', 'dayHeader', 'weekNumber'] as const;
const WEEK_NO_EVENTS = ['dayCell', 'dayHeader', 'slotLabel', 'allDayContent', 'slotLaneContent'] as const;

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
    test.setTimeout(90_000);
    await page.goto(`/?example=FullCalendarAllSlots&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount.locator('.fc')).toBeVisible({ timeout: 10_000 });
    await expect(mount.getByTestId('slot-event')).not.toHaveCount(0, {
      timeout: 10_000,
    });

    // after mount
    await softExpect
      .poll(async () => (await liveMatchesDom(page, 'event')).live, {
        ...POLL,
        message: 'mount: live.event > 0',
      })
      .toBeGreaterThan(0);
    await expectLiveMatchesDom(page, 'event', 'mount');
    await expectSurfacedSlotsLive(page, MONTH_WITH_EVENTS, 'mount');

    // after 3x next (June -> September: the seeded events leave the view)
    for (let i = 0; i < 3; i++) {
      await mount.locator('.fc-next-button').click();
    }
    await expectLiveMatchesDom(page, 'event', 'next x3');
    await expectLiveMatchesDom(page, 'dayCell', 'next x3');
    // weekNumber and moreLink fills sit inside day cells, so the detached-node
    // sweep never reaches them: their own *WillUnmount hooks must dispose them.
    await expectLiveMatchesDom(page, 'weekNumber', 'next x3');
    await expectLiveMatchesDom(page, 'moreLink', 'next x3');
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

    // after view-week (dayCell hooks also run on timeGrid day lanes in v6, so
    // compare against the DOM rather than expecting zero)
    await mount.getByTestId('view-week').click();
    await expect(mount.getByTestId('state-view')).toHaveText('timeGridWeek', {
      timeout: 10_000,
    });
    await expectLiveMatchesDom(page, 'event', 'view-week');
    await expectLiveMatchesDom(page, 'dayCell', 'view-week');
    await expectSurfacedSlotsLive(page, WEEK_NO_EVENTS, 'view-week');

    // Back to the seeded month so the event cells are live again: bump-events
    // must then re-render event content on cells that stay on screen.
    await mount.getByTestId('view-month').click();
    await expect(mount.getByTestId('state-view')).toHaveText('dayGridMonth', {
      timeout: 10_000,
    });
    for (let i = 0; i < 3; i++) {
      await mount.locator('.fc-prev-button').click();
    }
    await expect(mount.getByTestId('slot-event')).not.toHaveCount(0, {
      timeout: 10_000,
    });
    await softExpect
      .poll(async () => (await liveMatchesDom(page, 'event')).dom, {
        ...POLL,
        message: 'back to June: dom.event > 0',
      })
      .toBeGreaterThan(0);
    await expectLiveMatchesDom(page, 'event', 'back to June');
    await expectSurfacedSlotsLive(page, MONTH_WITH_EVENTS, 'back to June');

    // after bump-events (new event objects, new titles)
    await mount.getByTestId('bump-events').click();
    await expect(mount.getByTestId('slot-event').first()).toContainText('+', {
      timeout: 10_000,
    });
    await expectLiveMatchesDom(page, 'event', 'bump-events');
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
    await expect(mount.locator('.fc')).toBeVisible({ timeout: 10_000 });
    await expect(mount.locator('[data-throwing-fill]')).not.toHaveCount(0, {
      timeout: 10_000,
    });

    // Navigate across months, then to the week view: the dayHeader fills are
    // replaced or unmounted and each throws.
    for (let i = 0; i < 3; i++) {
      await mount.locator('.fc-next-button').click();
    }
    await softExpect(mount.locator('.fc-toolbar-title')).toHaveText(/September 2026/, {
      timeout: 5_000,
    });
    await expectLiveMatchesDom(page, 'dayCell', 'throwing fill, next x3');
    await expectLiveMatchesDom(page, 'event', 'throwing fill, next x3');
    await mount.getByTestId('view-week').click();
    await softExpect(mount.getByTestId('slot-slotLabel')).not.toHaveCount(0, {
      timeout: 5_000,
    });
    await expectLiveMatchesDom(page, 'dayCell', 'throwing fill, view-week');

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
      await mount.locator('.fc-prev-button').click();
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
