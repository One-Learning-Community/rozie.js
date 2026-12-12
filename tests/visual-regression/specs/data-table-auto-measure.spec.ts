import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, type Page } from '@playwright/test';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Phase 87 87-03 (Wave 0) — the CONTENT-DRIVEN AUTO-MEASURE RED-first battery. Drives
 * `examples/demos/DataTableColumnVirtualDemo.rozie`'s mount (B) — `virtual="both"` +
 * `autoMeasure="true"`, 200 rows where every 5th is genuinely taller than the 40px
 * `estimateRowHeight` seed — across all six targets.
 *
 * Covers the Decision -> Test map rows from 87-VALIDATION.md:
 *   D-15 — `estimateSize()` returns a running mean of measured rows (with hysteresis),
 *          so the UNRENDERED tail's contribution to the total reflects observed content,
 *          not a flat 40px assumption.
 *   D-16 — anchor-preserving scroll: when the estimate changes, the row under the user's
 *          eye does not visibly lurch.
 *   D-17 — `estimateRowHeight` is unchanged in type/name/default; it remains the
 *          first-paint seed regardless of `autoMeasure`.
 *   D-19 — the phase's headline acceptance bar: scrolling to the container's maximum
 *          offset lands on the TRUE last row, not one short of it.
 *
 * `autoMeasure` is COMPLETELY INERT in this plan (Task 2 declares the prop; nothing reads
 * it yet — 87-06/87-07 wire the running-mean estimator). Given that, D-15 is the one case in
 * this file that is GENUINELY RED today, proven via a naive-vs-actual total-height delta (see
 * its own comment for the exact arithmetic — never a `getTotalSize()`-within-N%-tolerance
 * assertion, which D-19's own rejected-alternatives explicitly rule out). D-16, D-17, and
 * D-19 are recorded here as the target-state invariants Task 3 is asked to encode, but each
 * currently PASSES for a specific, investigated reason documented at its own test — SEE THE
 * 87-03-SUMMARY.md "RED / GREEN Baseline" table for the full empirical account (this session
 * found D-19's literal wording holds as an architectural invariant of count-known
 * virtualization, independent of `autoMeasure`, on both a 200-row and an artificially
 * extreme 2,000-row / 200px-tall-row dataset tested during authoring).
 *
 * DOM/behavioral assertions only (no PNG baseline) — the pinned Linux Docker run is the CI
 * gate; macOS/Linux kerning noise flakes pixel diffs on windowing-invariant assertions (the
 * data-table-virtual.spec.ts precedent).
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

const KNOWN_FAILING: ReadonlySet<Target> = new Set<Target>([]);

function runnerFor(target: Target) {
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  return !built || KNOWN_FAILING.has(target) ? test.fixme : test;
}

// ── Scoped shadow-piercing helpers ──────────────────────────────────────────────────────
// This fixture mounts TWO `<DataTable>` instances on ONE page (`grid-table` and
// `grid-table-both`), so a two-step find is required: (1) locate the light-DOM testid
// `<div>` anchor via a PLAIN `document.querySelector` (always in light DOM, for every
// target); (2) walk DOWN from that anchor through every open shadow root under it (a no-op
// for the five light-DOM targets; descends into `<rozie-data-table>`'s OWN shadow root for
// Lit) searching for the INNER selector alone — a compound selector spanning the outer
// testid AND an inner shadow-hosted element cannot match in one query, since regular CSS
// combinators do not cross shadow boundaries. Installed onto `window` once per test
// (`installBothHelpers`) because Playwright's `page.evaluate(fn)` serializes `fn` via
// `Function.prototype.toString()` — a helper referenced from a SEPARATELY defined evaluate
// callback is not part of that callback's own source text and throws `ReferenceError`.
async function installBothHelpers(page: Page): Promise<void> {
  await page.evaluate(() => {
    function walkFind(root: Document | Element | ShadowRoot, inner: string): Element | null {
      const direct = root.querySelector(inner);
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) {
          const found = walkFind(sr, inner);
          if (found) return found;
        }
      }
      return null;
    }
    // The anchor lookup ITSELF must shadow-pierce (from `document`, not a plain
    // `document.querySelector`): for Lit, the WHOLE demo — including its own
    // `<div data-testid="grid-table-both">` wrapper — renders inside the demo custom
    // element's OWN open shadow root, not light DOM.
    (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth = (inner: string) => {
      const anchor = walkFind(document, '[data-testid="grid-table-both"]');
      return anchor ? walkFind(anchor, inner) : null;
    };
  });
}

async function gotoDemo(page: Page, target: Target): Promise<void> {
  await page.goto(`/?example=DataTableColumnVirtual&target=${target}`);
  await expect(page.getByTestId('rozie-mount')).toBeVisible();
  const scrollEl = page.locator('[data-testid="grid-table-both"] .rdt-scroll');
  await expect(scrollEl).toBeVisible({ timeout: 15_000 });
  await installBothHelpers(page);
}

/** Find `[data-testid="grid-table-both"]`'s `<tbody>`, shadow-piercing (the Lit
 *  open-shadow-root case). Returns geometry the row-axis auto-measure cases need. */
async function autoMeasureStats(page: Page): Promise<{
  tbodyHeight: number;
  renderedSum: number;
  renderedCount: number;
  lastRenderedIndex: number;
  heightsByIndex: Record<number, number>;
} | null> {
  return page.evaluate(() => {
    const find = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth;
    const tbody = find('tbody[class*="rdt-tbody"]') as HTMLElement | null;
    if (!tbody) return null;
    const trs = Array.from(tbody.querySelectorAll('tr[data-index]')) as HTMLElement[];
    const renderedSum = trs.reduce((acc, tr) => acc + tr.getBoundingClientRect().height, 0);
    let lastRenderedIndex = -1;
    // heightsByIndex (Task 2): every rendered row's REAL height keyed by its full-model
    // index — lets a case measure a genuine regular-vs-tall row height EMPIRICALLY (the
    // fixture's actual box-model/font metrics) rather than assume a flat literal value,
    // which would be fragile across targets/browsers.
    const heightsByIndex: Record<number, number> = {};
    for (const tr of trs) {
      const idx = parseInt(tr.getAttribute('data-index') || '-1', 10);
      if (idx > lastRenderedIndex) lastRenderedIndex = idx;
      if (idx >= 0) heightsByIndex[idx] = tr.getBoundingClientRect().height;
    }
    return {
      tbodyHeight: tbody.getBoundingClientRect().height,
      renderedSum,
      renderedCount: trs.length,
      lastRenderedIndex,
      heightsByIndex,
    };
  });
}

/** The `data-row`/`data-col-index` of the deepest real `document.activeElement`'s owning
 *  `[data-grid-cell]`, shadow-piercing (the Lit open-shadow-root case). Page-wide (focus is
 *  a singleton) — no grid-scoping needed even with two mounts on the page (mirrors
 *  data-table-grid-column-virtual.spec.ts's activeCellColIndex helper, widened to also read
 *  the row). */
async function activeCellRowCol(page: Page): Promise<{ row: string | null; col: string | null }> {
  return page.evaluate(() => {
    let node: (Element & { shadowRoot?: ShadowRoot | null }) | null = document.activeElement as Element | null;
    while (node && node.shadowRoot && node.shadowRoot.activeElement) {
      node = node.shadowRoot.activeElement as Element & { shadowRoot?: ShadowRoot | null };
    }
    if (!node) return { row: null, col: null };
    const cell = node.closest('[data-grid-cell]');
    return cell ? { row: cell.getAttribute('data-row'), col: cell.getAttribute('data-col-index') } : { row: null, col: null };
  });
}

async function scrollBothToOffset(page: Page, fraction: number): Promise<void> {
  await page.evaluate((frac) => {
    const find = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth;
    const el = find('.rdt-scroll') as HTMLElement | null;
    if (!el) return;
    el.scrollTop = el.scrollHeight * frac;
  }, fraction);
}

async function scrollBothToMax(page: Page): Promise<void> {
  await page.evaluate(() => {
    const find = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth;
    const el = find('.rdt-scroll') as HTMLElement | null;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  });
}

/** Mount (B) has rows and a spacer to scroll over. `gotoDemo` returns as soon as the scroll
 *  container exists, which is before the demo's data has reached the table: a `scrollTop`
 *  written then clamps to 0 and nothing scrolls (seen as "last rendered index 13"). This waits
 *  for something to scroll, NOT for the first measurement — see the seed-window cases below. */
async function waitBothScrollable(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    const find = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth;
    const el = find('.rdt-scroll') as HTMLElement | null;
    return el ? el.scrollHeight - el.clientHeight : 0;
  })).toBeGreaterThan(1000);
}

const ROW_COUNT = 200;
const ESTIMATE_ROW_HEIGHT = 40;

// CLOSED — gap-closure 87-10 (was: Phase 87-07 Task 2's confirmed, root-caused Solid-specific
// gap). Root cause (framework-agnostic; the Solid-specific symptom only EXPOSED it — confirmed
// by instrumenting the installed @tanstack/virtual-core@3.17.1 source directly): virtual-core's
// resizeItem() calls its own onChange SYNCHRONOUSLY, once per row whose real measured size
// differs from its cache — which the FIRST measurement sweep does for every never-before-
// measured row in a single synchronous loop, well BEFORE refineRowEstimate()'s own
// fold-then-re-feed (which runs only AFTER that loop) has folded those measurements into the
// running mean or re-fed the converged estimate. React/Vue/Svelte/Angular/Lit all batch their
// own reactivity to at least a microtask boundary, so their downstream padTop()/padBottom()
// reads land AFTER the whole burst settles — accidentally correct, not correct by construction.
// Solid does not auto-batch a signal write made outside a Solid-owned event/effect context, so
// it re-ran those reads SYNCHRONOUSLY on every individual resize, mid-sweep, before the fold had
// even happened once — and since virtual-core's own getMeasurements() memo is never invalidated
// again by a bare setOptions() call (it is keyed on itemSizeCacheVersion, never on the
// estimateSize function reference), Solid's LAST such mid-sweep read stayed the ONLY read,
// frozen on a stale pre-fold snapshot indefinitely. Fixed in `windowing.rzts` by coalescing
// every windowVer-bump requester (virtual-core's own onChange AND refineRowEstimate()'s
// explicit re-feed bump) behind ONE microtask-deferred write (`bumpWindowVer()`), so the render
// lands exactly once, strictly after the whole synchronous burst, on every target by
// construction. See deferred-items.md for the full instrumented trace.

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-15 — estimateSize() returns a running mean of measured rows, not the flat seed.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-auto-measure [${target}]: D-15 the unrendered tail's contribution reflects the running mean, not the flat 40px seed`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    await page.waitForTimeout(400); // let the existing afterFirstFrame remeasure sweep settle.
    const stats = await autoMeasureStats(page);
    expect(stats).not.toBeNull();
    const { tbodyHeight, renderedSum, renderedCount } = stats!;
    // The NAIVE ceiling: what today's system (a flat 40px estimate for every unrendered row,
    // regardless of autoMeasure) produces — the ACTUAL measured heights of the rendered
    // window's rows, plus a flat 40px for every row that has never been rendered.
    const naiveCeiling = renderedSum + (ROW_COUNT - renderedCount) * ESTIMATE_ROW_HEIGHT;
    // RED today: with autoMeasure inert, tbodyHeight tracks naiveCeiling almost exactly
    // (a ~1px rounding delta, empirically confirmed this session). A working running-mean
    // estimator, having already observed at least one taller-than-seed row in the initial
    // window, would project a noticeably LARGER total across the ~186 still-unrendered rows
    // — this margin (150px, well above the ~1px measurement-rounding noise observed today)
    // is what 87-06/87-07 must clear, not a getTotalSize()-within-N%-tolerance shape.
    expect(tbodyHeight).toBeGreaterThan(naiveCeiling + 150);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-16 — anchor-preserving scroll: no visible lurch when the estimate changes.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-auto-measure [${target}]: D-16 the topmost rendered row does not lurch as later measurements land`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    await scrollBothToOffset(page, 0.4);
    await page.waitForTimeout(200);
    const before = await autoMeasureStats(page);
    expect(before).not.toBeNull();
    // Give the existing rAF/microtask remeasure sweep (scheduleRemeasure) — and, once
    // 87-07 lands it, the D-15/D-16 re-feed — a further tick to land any pending estimate
    // update, WITHOUT the test itself scrolling again.
    await page.waitForTimeout(500);
    const after = await autoMeasureStats(page);
    expect(after).not.toBeNull();
    // Phase 87-07 Task 3 UPDATE: no longer vacuous — autoMeasure is now genuinely wired, so
    // a re-feed CAN fire during this window. Task 3's anchor correction (refineRowEstimate())
    // is what keeps lastRenderedIndex stable across it: without the correction, a re-feed
    // shifts every row's computed offset, which would shift WHICH indices fall in the fixed
    // viewport window even at a constant scrollTop — the visible lurch D-16 exists to prevent.
    expect(after!.lastRenderedIndex).toBe(before!.lastRenderedIndex);
  });
}

// D-16 (Task 3, explicit anchor-hold case): scroll to a mid-table position, force an
// estimate change by scrolling forward-then-back across new (never-before-measured) rows so
// the mean genuinely moves, and assert the TOPMOST rendered row's own index is unchanged
// across the refinement — the direct anchor claim, distinct from D-16's original
// lastRenderedIndex (bottom-of-window) proxy above.
for (const target of TARGETS) {
  runnerFor(target)(`data-table-auto-measure [${target}]: D-16 the topmost row's own index is unchanged across a forced estimate refinement`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    await scrollBothToOffset(page, 0.4);
    await page.waitForTimeout(300);
    const before = await autoMeasureStats(page);
    expect(before).not.toBeNull();
    const topBefore = Math.min(...Object.keys(before!.heightsByIndex).map(Number));
    // Capture the ABSOLUTE scrollTop (not a fraction) so "return to the same position" is
    // exact even though scrollHeight itself grows as the mean converges — a FRACTIONAL
    // offset (e.g. 0.4 * scrollHeight) would resolve to a DIFFERENT pixel position once the
    // total changes, which is a test-harness artifact, not a lurch the anchor correction is
    // meant to prevent.
    const scrollTopBefore = await page.evaluate(() => {
      const find = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth;
      const el = find('.rdt-scroll') as HTMLElement | null;
      return el ? el.scrollTop : -1;
    });
    // Force a genuine estimate change: scroll forward into fresh (never-before-measured)
    // territory, then back to the EXACT original scrollTop — the mean now reflects MORE
    // folded rows than it did before, so a re-feed is likely, without the test itself ever
    // changing the final scroll position it is checking against.
    await scrollBothToOffset(page, 0.7);
    await page.waitForTimeout(300);
    await page.evaluate((top) => {
      const find = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth;
      const el = find('.rdt-scroll') as HTMLElement | null;
      if (el) el.scrollTop = top;
    }, scrollTopBefore);
    await page.waitForTimeout(400);
    const after = await autoMeasureStats(page);
    expect(after).not.toBeNull();
    const topAfter = Math.min(...Object.keys(after!.heightsByIndex).map(Number));
    expect(topAfter).toBe(topBefore);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-17 — estimateRowHeight is unchanged in type/name/default; still the first-paint seed.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-auto-measure [${target}]: D-17 estimateRowHeight still seeds the FIRST-PAINT total regardless of autoMeasure`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    const stats = await autoMeasureStats(page);
    expect(stats).not.toBeNull();
    // Phase 87-07 Task 2 UPDATE (documented, not silent): 87-03 authored this as a TIGHT
    // symmetric `naiveCeiling ± 50` bound, correct only while autoMeasure was inert (its own
    // comment: "the regression guard for future plans"). Now that estimateRowSize() genuinely
    // converges, an unrendered row's contribution is the RUNNING MEAN (pulled UP by the tall
    // rows) rather than the flat 40px seed — by the time this assertion runs, the initial
    // rAF/microtask remeasure pass has typically already folded the first window's
    // measurements in, so tbodyHeight LEGITIMATELY exceeds naiveCeiling. D-17's TRUE invariant
    // survives as a ONE-SIDED bound: the seed is still the floor every never-measured row
    // starts from, so the total can never be MEANINGFULLY BELOW naiveCeiling (only at/above
    // it, modulo a small measurement-rounding margin) — a converging mean only ever pulls the
    // total up here, never down, since every measured row this fixture ships is >= the seed.
    const naiveCeiling = stats!.renderedSum + (ROW_COUNT - stats!.renderedCount) * ESTIMATE_ROW_HEIGHT;
    expect(stats!.tbodyHeight).toBeGreaterThan(naiveCeiling - 50);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-19 — the headline bar: scroll-to-end lands on the TRUE last row.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-auto-measure [${target}]: D-19 scrolling to the container's maximum offset renders the TRUE last row`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    await waitBothScrollable(page);
    await scrollBothToMax(page);
    // Written exactly as D-19 states — NOT a getTotalSize()-within-N%-tolerance assertion.
    // Empirically found to ALREADY PASS today (both on this 200-row fixture and on an
    // artificially extreme 2,000-row / 200px-tall-row dataset tested during authoring): a
    // spacer-based virtualizer's `count` is fixed and known upfront (unlike infinite-scroll),
    // so `getTotalSize()` is by construction the cumulative end of the LAST known index —
    // scrolling to the CURRENT total therefore always resolves to that last index, whether or
    // not the per-item size ESTIMATES feeding that total are individually accurate. This
    // invariant is unaffected by autoMeasure being inert; it is documented as a finding in
    // 87-03-SUMMARY.md for the plan that implements D-15/D-16 to reconcile against.
    await expect.poll(async () => (await autoMeasureStats(page))?.lastRenderedIndex ?? -1, { timeout: 5_000 }).toBe(ROW_COUNT - 1);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Phase 87 87-07 Task 2 — the running-mean accumulator, estimateRowSize(), and the
// hysteresis re-feed land. `DataTableColumnVirtualDemo` is the ONLY fixture wired for
// `autoMeasure` and is NOT in this plan's `files_modified`, so no new fixture was added;
// the OFF-path regression guard below instead reuses the pre-existing, UNMODIFIED
// `DataTableVirtualDemo` (100k uniform ~40px rows, `autoMeasure` unbound -> its declared
// default `false`) rather than a new "flat 80px" demo the plan's wording assumed.
// ═══════════════════════════════════════════════════════════════════════════════════════

// D-15 off-path regression guard: the OFF branch never touches accumulator state or calls
// setOptions with a new estimate. NOTE: getTotalSize() is NOT frozen bit-for-bit by this
// alone — the PRE-EXISTING, autoMeasure-INDEPENDENT CR-01 measureElement sweep (Phase 53)
// already refines each newly-rendered row's REAL height into virtual-core's own per-item
// cache regardless of autoMeasure, so a long scroll naturally drifts the total by a small
// amount from ordinary measurement-rounding (observed empirically: a few hundred px out of
// ~4,000,000 on this 100k-row fixture). The bound below is sized to comfortably absorb that
// pre-existing baseline noise while still catching, by orders of magnitude, a genuine
// regression where the off path incorrectly re-feeds a new (autoMeasure-driven) estimate
// across the ~99,800 never-rendered rows (which would move the total by tens of thousands
// of px, not hundreds).
for (const target of TARGETS) {
  runnerFor(target)(`data-table-auto-measure [${target}]: D-15 the OFF path (DataTableVirtualDemo, autoMeasure unset) stays a byte-behavioral no-op across a 200+ row scroll`, async ({
    page,
  }) => {
    await page.goto(`/?example=DataTableVirtual&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const scrollEl = page.locator('[data-testid="virtual-table"] .rdt-scroll');
    await expect(scrollEl).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(300);
    const before = await scrollEl.evaluate((el) => el.scrollHeight);
    // ~40px/row: 10,000px covers 250 rows, well past the "at least 200 rows" bar. Scroll
    // forward then part-way back so measurement passes have run repeatedly on both sides.
    await scrollEl.evaluate((el) => { el.scrollTop = 10_000; });
    await page.waitForTimeout(400);
    await scrollEl.evaluate((el) => { el.scrollTop = 2_000; });
    await page.waitForTimeout(400);
    const after = await scrollEl.evaluate((el) => el.scrollHeight);
    expect(Math.abs(after - before)).toBeLessThan(Math.max(before * 0.0005, 1000));
  });
}

// D-15 convergence mechanism check, adapted from the plan's literal "uniform 80px rows"
// wording to this fixture's REAL row-height distribution (4/5 regular rows, 1/5 "tall"):
// R and T (a regular and a tall row's REAL rendered height) are measured EMPIRICALLY from
// the currently-rendered window — robust to font/box-model differences across
// targets/browsers — rather than assuming a flat literal value no fixture here provides.
// A tighter, more precise convergence bound than the existing (looser) D-15 case above.
for (const target of TARGETS) {
  runnerFor(target)(`data-table-auto-measure [${target}]: D-15 the total converges toward the TRUE weighted mean of measured row heights`, async ({
    page,
  }) => {
    // Gap-closure 87-10: previously fixme'd for Solid (this case's OWN 20%-of-expectedTotal
    // tolerance would otherwise mask the CLOSED gap-closure-87-10 bug as an accidental pass —
    // the frozen pre-fix value happened to fall inside the loose band). Now GREEN on all six
    // targets since windowVer bumps are coalesced (see the file-header comment above).
    await gotoDemo(page, target);
    await page.waitForTimeout(500);
    const stats = await autoMeasureStats(page);
    expect(stats).not.toBeNull();
    const heights = stats!.heightsByIndex;
    const regularEntry = Object.entries(heights).find(([idx]) => Number(idx) % 5 !== 0);
    const tallEntry = Object.entries(heights).find(([idx]) => Number(idx) % 5 === 0);
    expect(regularEntry).toBeDefined();
    expect(tallEntry).toBeDefined();
    const regularHeight = regularEntry![1];
    const tallHeight = tallEntry![1];
    const expectedMean = (4 * regularHeight + tallHeight) / 5;
    const expectedTotal = ROW_COUNT * expectedMean;
    // A 2-sample (one regular + one tall row) estimate of the population mean, compared
    // against the PRODUCTION accumulator's actual running mean over every row folded so
    // far (which legitimately differs slightly — the production estimate is Math.round()ed,
    // and by test time may have folded a different/larger set of rows than the two sampled
    // here). 20% is loose enough to absorb that sampling gap while remaining ORDERS OF
    // MAGNITUDE tighter than the flat-40px-seed baseline this guards against (which would be
    // off by roughly 50-60%, not 20%, on this fixture).
    expect(Math.abs(stats!.tbodyHeight - expectedTotal)).toBeLessThan(expectedTotal * 0.2);
  });
}

// D-15 double-count resistance (T-87-07-03): scrolling back and forth over the SAME rows
// repeatedly must not skew the running mean — a re-measured row UPDATES the accumulator
// rather than being folded in a second time.
for (const target of TARGETS) {
  runnerFor(target)(`data-table-auto-measure [${target}]: D-15 re-measuring the same rows on a back-and-forth scroll does not skew the running mean`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    await page.waitForTimeout(500);
    const settled = await autoMeasureStats(page);
    expect(settled).not.toBeNull();
    const totalBefore = settled!.tbodyHeight;
    // A NARROW, small-offset back-and-forth (0 <-> 0.05, well within the FIRST window's own
    // overscan) rather than a large scroll — the intent is re-measuring rows ALREADY folded,
    // not exposing genuinely NEW never-before-measured rows (which would legitimately keep
    // improving the mean, a correct behavior distinct from double-counting).
    for (let i = 0; i < 3; i++) {
      await scrollBothToOffset(page, 0.05);
      await page.waitForTimeout(150);
      await scrollBothToOffset(page, 0);
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(400);
    const after = await autoMeasureStats(page);
    expect(after).not.toBeNull();
    // A stability guard, not a first-convergence check: a settled, correctly-deduped mean
    // should not drift FAR from repeated re-measurement of a small, already-folded set of
    // rows. Loose enough to absorb ordinary continued convergence (e.g. an overscan row
    // entering the fold for the first time), tight enough to catch an UNBOUNDED double-count
    // drift, which would keep growing indefinitely rather than settling.
    expect(Math.abs(after!.tbodyHeight - totalBefore)).toBeLessThan(Math.max(totalBefore * 0.2, 50));
  });
}

// T-87-07-02: the hysteresis re-feed never fights a programmatic scroll. Drives the
// EXISTING dtBoth.focusCell(150,55) both-axes control (D-08/D-12, 87-06), which issues a
// REAL virtualizer.scrollToIndex on the row axis — the exact window
// refineRowEstimate()'s virtualizer.scrollState bail must hold through. Success here (DOM
// focus correctly lands on row150/col55) is evidence the scroll target was never starved
// by an in-flight re-feed, mirroring T-87-06-03's own verification shape for the column
// axis.
for (const target of TARGETS) {
  runnerFor(target)(`data-table-auto-measure [${target}]: D-15 a both-axes scrollToIndex under autoMeasure lands focus correctly (no re-feed starves the scroll)`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    await page.waitForTimeout(300);
    await page.getByTestId('call-focuscell-both').click();
    await expect(async () => {
      const cell = await activeCellRowCol(page);
      expect(cell.row).toBe('150');
      expect(cell.col).toBe('55');
    }).toPass({ timeout: 5_000 });
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// N-05 (quick 260923-rrr) — after a scrollbar jump into never-measured rows, the view settles
// within a few frames and then STAYS PUT.
//
// The host's remeasure sweep hands each rendered <tr> to virtual-core's measureElement; while
// virtual-core considers the user to be scrolling that only OBSERVES the row (its
// ResizeObserver then measures it and applies the above-viewport scroll adjustment). The sweep
// ran in a microtask + one rAF — early enough on the fine-grained targets and Vue, but React and
// Angular commit the new window AFTER that rAF, so the sweep measured the OLD rows and the new
// ones were only handed over when virtual-core's 150ms "scrolling ended" tick fired. The user saw
// the un-adjusted layout for ~150ms and then the whole view jumped 1–3 rows (measured: React top
// row 80→77, Angular 80→79). Asserted as the user sees it: the topmost VISIBLE row and its pixel
// offset at 100ms are the ones still there at 800ms.
// ═══════════════════════════════════════════════════════════════════════════════════════
async function topVisibleRow(page: Page): Promise<{ idx: string | null; off: number | null }> {
  return page.evaluate(() => {
    const find = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth;
    const sc = find('.rdt-scroll') as HTMLElement | null;
    if (!sc) return { idx: null, off: null };
    const top = sc.getBoundingClientRect().top;
    const trs = Array.from(sc.querySelectorAll('tr[data-index]')) as HTMLElement[];
    const vis = trs
      .filter((tr) => tr.getBoundingClientRect().bottom > top + 1)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    return vis
      ? { idx: vis.getAttribute('data-index'), off: Math.round((vis.getBoundingClientRect().top - top) * 10) / 10 }
      : { idx: null, off: null };
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-auto-measure [${target}]: N-05 after a scrollbar jump the view settles within a few frames and does not lurch later`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    await scrollBothToOffset(page, 0.4);
    await page.waitForTimeout(100);
    const early = await topVisibleRow(page);
    expect(early.idx).not.toBeNull();
    await page.waitForTimeout(700);
    const late = await topVisibleRow(page);
    expect(late.idx, `early=${JSON.stringify(early)} late=${JSON.stringify(late)}`).toBe(early.idx);
    expect(Math.abs((late.off ?? 0) - (early.off ?? 0))).toBeLessThanOrEqual(1);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-19 residual (quick 260923-rrr) — a user who scrolled to the END stays at the end while the
// rows around them measure, and a user who then scrolls AWAY is not dragged back.
//
// virtual-core compensates above-viewport size changes with a scroll adjustment, but on
// React/Angular that adjustment is written before the framework commits the taller spacer, so
// the browser clamped it to the old maximum and it was lost: measured before the fix, Angular
// ended 30px short on every run, React 593–1025px short on 3 of 40 (the D-19 flake). Asserted as
// the geometry the user sees — distance from the bottom — not just "is the last row rendered".
// ═══════════════════════════════════════════════════════════════════════════════════════
async function distanceFromBottom(page: Page): Promise<number> {
  return page.evaluate(() => {
    const sc = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth('.rdt-scroll') as HTMLElement;
    return Math.round(sc.scrollHeight - sc.scrollTop - sc.clientHeight);
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-auto-measure [${target}]: D-19 a user at the end stays at the end as rows measure`, async ({ page }) => {
    await gotoDemo(page, target);
    await waitBothScrollable(page);
    await scrollBothToMax(page);
    await expect.poll(() => distanceFromBottom(page), { timeout: 5_000 }).toBeLessThanOrEqual(1);
    await expect.poll(async () => (await autoMeasureStats(page))?.lastRenderedIndex ?? -1, { timeout: 5_000 }).toBe(ROW_COUNT - 1);
    const seen = await watchBoth(page, 60);
    expect(Math.round(seen.maxDist), JSON.stringify(seen)).toBeLessThanOrEqual(1);
  });

  runnerFor(target)(`data-table-auto-measure [${target}]: D-19 control — scrolling up from the end is not pulled back down`, async ({ page }) => {
    await gotoDemo(page, target);
    await waitBothScrollable(page);
    await scrollBothToMax(page);
    await expect.poll(() => distanceFromBottom(page), { timeout: 5_000 }).toBeLessThanOrEqual(1);
    // The table has acted on the scroll to the end (its window is there) before the scroll up:
    // two scrolls inside one frame are one scroll as far as any scroll listener can tell.
    await expect.poll(async () => (await autoMeasureStats(page))?.lastRenderedIndex ?? -1, { timeout: 5_000 }).toBe(ROW_COUNT - 1);
    await page.evaluate(() => {
      const sc = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth('.rdt-scroll') as HTMLElement;
      sc.scrollTop = sc.scrollTop - 300;
    });
    const seen = await watchBoth(page, 48);
    // Not 300: the rows scrolled into view above measure and the content below the view
    // settles by some tens of px. Pulled back down would read 0.
    expect(seen.minDist, JSON.stringify(seen)).toBeGreaterThan(100);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-19 seed window — a scroll to the end made BEFORE the first measurement has settled.
//
// The two D-19 cases above scroll a few round trips after the table appears, so whether the
// scroll lands before or after the first measurement is decided by machine load. These cases
// pin the moment: an init script scrolls `.rdt-scroll` to its maximum at a chosen point after
// the first `tr[data-index]` of mount (B) is committed. From there the total has to GROW (the
// 40px seed under-estimates the tall rows) and the table has to carry the view down with it.
// Asserted on the outcome, polled: at the bottom, with the true last row rendered.
// ═══════════════════════════════════════════════════════════════════════════════════════
// 'scrollable' = the first instant mount (B) has rows and a spacer to scroll over (checked on
// every DOM mutation and every frame); '+N' = N animation frames later; 'measured' = inside the
// ResizeObserver delivery that first measures mount (B)'s rows, right after the table's own
// callback has run — the rows are measured, the taller spacer is not committed yet, so the
// maximum the scroll reaches is already out of date.
type EarlyScrollMoment = 'scrollable' | '+1' | '+2' | '+3' | '+4' | 'measured';
const EARLY_SCROLL_MOMENTS: readonly EarlyScrollMoment[] = ['scrollable', '+1', '+2', '+3', '+4', 'measured'];

/** When the scroll UP of the pinned-moment controls is made, counted from the first instant the
 *  end window (the last row) is in the DOM after the early scroll to the end:
 *  'commit' = in that same DOM mutation; 'frame' = in the next animation frame's callbacks, i.e.
 *  before the ResizeObserver delivery that first measures those rows; 'task' = in a task right
 *  after that frame, before the next scroll event. */
type ScrollUpMoment = 'commit' | 'frame' | 'task';
const SCROLL_UP_MOMENTS: readonly ScrollUpMoment[] = ['commit', 'frame', 'task'];
type ScrollUpResult = { done: boolean; from: number; fromDist: number; top: number; minDist: number; endDist: number };

async function installEarlyScroll(page: Page, moment: EarlyScrollMoment | 'never', thenUp: ScrollUpMoment | null = null, shortBy = 0): Promise<void> {
  await page.addInitScript(({ when, thenUp, shortBy }) => {
    const w = window as unknown as { __earlyScroll: { fired: boolean; top: number; max: number; log: string[]; up: { done: boolean; from: number; fromDist: number; top: number; minDist: number; endDist: number } | null } };
    w.__earlyScroll = { fired: false, top: -1, max: -1, log: [], up: null };
    if (when === 'never') return;
    const walkFind = (root: Document | Element | ShadowRoot, inner: string): Element | null => {
      const direct = root.querySelector(inner);
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) {
          const found = walkFind(sr, inner);
          if (found) return found;
        }
      }
      return null;
    };
    let armed = false;
    const fire = (): void => {
      const anchor = walkFind(document, '[data-testid="grid-table-both"]');
      const sc = anchor ? (walkFind(anchor, '.rdt-scroll') as HTMLElement | null) : null;
      if (!sc || w.__earlyScroll.fired) return;
      w.__earlyScroll.fired = true;
      sc.scrollTop = shortBy ? sc.scrollHeight - sc.clientHeight - shortBy : sc.scrollHeight;
      w.__earlyScroll.top = sc.scrollTop;
      w.__earlyScroll.max = sc.scrollHeight - sc.clientHeight;
    };
    if (when === 'measured') {
      const NativeRO = window.ResizeObserver;
      window.ResizeObserver = class extends NativeRO {
        constructor(cb: ResizeObserverCallback) {
          super((entries, obs) => {
            cb(entries, obs);
            if (w.__earlyScroll.fired) return;
            const anchor = walkFind(document, '[data-testid="grid-table-both"]');
            const sc = anchor ? (walkFind(anchor, '.rdt-scroll') as HTMLElement | null) : null;
            if (!sc || sc.scrollHeight - sc.clientHeight < 1000) return;
            if (entries.some((e) => (e.target as Element).matches('tr[data-index]') && sc.contains(e.target))) fire();
          });
        }
      };
      return;
    }
    // The scroll up of the pinned-moment controls, then 45 frames of watching the distance from
    // the end (sampled after each frame's own callbacks, as watchBoth does): the smallest seen,
    // and the one it ends on.
    let upArmed = false;
    const scrollUp = (sc: HTMLElement): void => {
      const up = { done: false, from: sc.scrollTop, fromDist: sc.scrollHeight - sc.scrollTop - sc.clientHeight, top: -1, minDist: Infinity, endDist: -1 };
      w.__earlyScroll.up = up;
      sc.scrollTop = sc.scrollTop - 300;
      up.top = sc.scrollTop;
      let n = 0;
      const watch = (): void => {
        up.endDist = sc.scrollHeight - sc.scrollTop - sc.clientHeight;
        up.minDist = Math.min(up.minDist, up.endDist);
        if (++n >= 45) { up.done = true; return; }
        requestAnimationFrame(() => setTimeout(watch, 0));
      };
      requestAnimationFrame(() => setTimeout(watch, 0));
    };
    const checkUp = (): void => {
      if (!thenUp || upArmed || !w.__earlyScroll.fired) return;
      const anchor = walkFind(document, '[data-testid="grid-table-both"]');
      const sc = anchor ? (walkFind(anchor, '.rdt-scroll') as HTMLElement | null) : null;
      if (!sc || !sc.querySelector('tbody.rdt-tbody > tr[data-index="199"]')) return;
      upArmed = true;
      if (thenUp === 'commit') scrollUp(sc);
      else if (thenUp === 'frame') requestAnimationFrame(() => scrollUp(sc));
      else requestAnimationFrame(() => setTimeout(() => scrollUp(sc), 0));
    };
    const check = (): void => {
      checkUp();
      if (armed) return;
      const anchor = walkFind(document, '[data-testid="grid-table-both"]');
      const row = anchor ? walkFind(anchor, 'tbody.rdt-tbody > tr[data-index]') : null;
      const sc = anchor ? (walkFind(anchor, '.rdt-scroll') as HTMLElement | null) : null;
      if (!row || !sc) return;
      if (sc.scrollHeight - sc.clientHeight < 1000) return;
      armed = true;
      let frames = when === 'scrollable' ? 0 : parseInt(when.slice(1), 10);
      const step = (): void => {
        if (frames === 0) { fire(); return; }
        frames--;
        requestAnimationFrame(step);
      };
      step();
    };
    const tick = (): void => { check(); if (!armed || (thenUp && !upArmed)) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    // MutationObserver does not cross shadow roots (Lit): observe each one as it is attached.
    const mo = new MutationObserver(check);
    const opts = { childList: true, subtree: true };
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init: ShadowRootInit): ShadowRoot {
      const sr = attach.call(this, init);
      mo.observe(sr, opts);
      return sr;
    };
    mo.observe(document, opts);
  }, { when: moment, thenUp, shortBy });
}

/** Watch `.rdt-scroll` for `frames` animation frames; report the extremes seen. */
async function watchBoth(page: Page, frames: number): Promise<{ minTop: number; maxTop: number; minDist: number; maxDist: number; endDist: number; firstIndex: number }> {
  return page.evaluate(async (n) => {
    const find = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth;
    const sc = find('.rdt-scroll') as HTMLElement;
    let minTop = Infinity;
    let maxTop = -Infinity;
    let minDist = Infinity;
    let maxDist = -Infinity;
    for (let i = 0; i < n; i++) {
      // Sampled AFTER the frame's own callbacks have run (a task queued from rAF), i.e. the
      // state that frame paints — not a half-finished one seen from a callback that happened to
      // be registered ahead of the table's.
      await new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(null), 0)));
      minTop = Math.min(minTop, sc.scrollTop);
      maxTop = Math.max(maxTop, sc.scrollTop);
      minDist = Math.min(minDist, sc.scrollHeight - sc.scrollTop - sc.clientHeight);
      maxDist = Math.max(maxDist, sc.scrollHeight - sc.scrollTop - sc.clientHeight);
    }
    const tbody = find('tbody[class*="rdt-tbody"]') as HTMLElement;
    const idx = Array.from(tbody.querySelectorAll('tr[data-index]')).map((tr) => parseInt(tr.getAttribute('data-index') || '-1', 10));
    return { minTop, maxTop, minDist, maxDist, endDist: sc.scrollHeight - sc.scrollTop - sc.clientHeight, firstIndex: Math.min(...idx) };
  }, frames);
}

for (const target of TARGETS) {
  for (const moment of EARLY_SCROLL_MOMENTS) {
    runnerFor(target)(`data-table-auto-measure [${target}]: D-19 seed window (${moment}) — a scroll to the end before the first measurement settles still ends at the end`, async ({ page }) => {
      await installEarlyScroll(page, moment);
      await gotoDemo(page, target);
      await expect.poll(() => page.evaluate(() => (window as unknown as { __earlyScroll: { fired: boolean } }).__earlyScroll.fired)).toBe(true);
      // The scroll really moved the container (not the "nothing to scroll yet" case).
      const early = await page.evaluate(() => (window as unknown as { __earlyScroll: { top: number; max: number } }).__earlyScroll);
      expect(early.top, JSON.stringify(early)).toBeGreaterThan(1000);
      await expect.poll(() => distanceFromBottom(page), { timeout: 5_000 }).toBeLessThanOrEqual(1);
      await expect.poll(async () => (await autoMeasureStats(page))!.lastRenderedIndex, { timeout: 5_000 }).toBe(ROW_COUNT - 1);
      // …and it stays there once everything has measured.
      // …and never leaves it again: the LARGEST distance seen over the next frames.
      const settled = await watchBoth(page, 45);
      expect(Math.round(settled.maxDist), JSON.stringify(settled)).toBeLessThanOrEqual(1);
    });
  }

  runnerFor(target)(`data-table-auto-measure [${target}]: D-19 seed window control — scrolling up after an early scroll to the end is not pulled back down`, async ({ page }) => {
    await installEarlyScroll(page, 'scrollable');
    await gotoDemo(page, target);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __earlyScroll: { fired: boolean } }).__earlyScroll.fired)).toBe(true);
    // Scroll up as soon as the table has acted on the scroll to the end (its window is there;
    // two scrolls inside one frame are one scroll to any scroll listener) — rows are still
    // measuring — then again once settled.
    await expect.poll(async () => (await autoMeasureStats(page))?.lastRenderedIndex ?? -1, { timeout: 5_000 }).toBe(ROW_COUNT - 1);
    for (let round = 0; round < 2; round++) {
      const top = await page.evaluate(() => {
        const sc = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth('.rdt-scroll') as HTMLElement;
        sc.scrollTop = sc.scrollTop - 300;
        return sc.scrollTop;
      });
      const seen = await watchBoth(page, 45);
      // Where the view ENDS, not the smallest distance seen — see the pinned-moment controls
      // below for the one frame an unheld view can spend on the maximum of that moment.
      expect(seen.endDist, `round ${round} top=${top} ${JSON.stringify(seen)}`).toBeGreaterThan(200);
    }
  });

  // The control above scrolls up a few round trips after the scroll to the end, so WHICH frame
  // the scroll up lands in is decided by machine load; under load it landed in the two frames
  // where it was undone (3 of 30 React runs on Linux). These pin the moment.
  //   'frame': the scroll up and virtual-core's correction for the rows first measured in that
  //     frame are both made before any scroll event. The correction is "the offset at the last
  //     scroll event (the end) plus a little": it put the view back on the old maximum, which
  //     was then taken for a new scroll to the end (red on every target).
  //   'task': the taller spacer commits before the next scroll event; with the browser's scroll
  //     anchoring following that growth, "up 300" and "anchored down 806" arrived as one move
  //     DOWN, the hold was kept and the view put back at the bottom (red on React, Linux).
  //   'commit' / 'frame': the estimate re-feed's own correction, clamped to the maximum of
  //     that moment, read as the user arriving at the end (red on React, Linux).
  for (const upAt of SCROLL_UP_MOMENTS) {
    runnerFor(target)(`data-table-auto-measure [${target}]: D-19 seed window control (${upAt}) — a scroll up made as the end rows first measure is not pulled back down`, async ({ page }) => {
      await installEarlyScroll(page, 'scrollable', upAt);
      await gotoDemo(page, target);
      await expect.poll(() => page.evaluate(() => (window as unknown as { __earlyScroll: { up: ScrollUpResult | null } }).__earlyScroll.up?.done === true), { timeout: 10_000 }).toBe(true);
      const up = await page.evaluate(() => (window as unknown as { __earlyScroll: { up: ScrollUpResult } }).__earlyScroll.up);
      // The scroll up really moved the container…
      expect(up.from - up.top, JSON.stringify(up)).toBeGreaterThan(200);
      // …and the view is not back at the end. Judged on where it ENDS, not on the smallest
      // distance seen: the estimate re-feed corrects the scroll position before the taller
      // spacer is committed, so for one frame an unheld view near the end can sit on the
      // maximum of that moment (React, Linux: distance 0 for one frame, then 1,202). A view
      // pulled back down stays at 0.
      expect(up.endDist, JSON.stringify(up)).toBeGreaterThan(200);
    });
  }

  // Where a scroll up made as the end rows first measure ENDS: about as far from the end as it
  // scrolled, added to the distance it started from (the rows below the view are measured by
  // then: they were the end window). Two things moved it further:
  //   - the grid's active row, kept rendered above the window, was the browser's scroll anchor:
  //     each commit of the window moving up inserted rows below it, which pushed the view up by
  //     their height, and the window followed (React: 670–9,120px from the end, i.e. up to the
  //     top; Angular, 'task': 1,378);
  //   - the estimate re-feed's correction for the rows above the view was clamped to the
  //     maximum of the moment, before the taller spacer was committed (React, Linux: 1,202,
  //     traced once). The table does not complete a clamped correction; no run of this test has
  //     reproduced the clamp, so it does not pin that case.
  for (const upAt of SCROLL_UP_MOMENTS) {
    runnerFor(target)(`data-table-auto-measure [${target}]: D-19 seed window (${upAt}) — a scroll up made as the end rows first measure ends as far from the end as it scrolled`, async ({ page }) => {
      await installEarlyScroll(page, 'scrollable', upAt);
      await gotoDemo(page, target);
      await expect.poll(() => page.evaluate(() => (window as unknown as { __earlyScroll: { up: ScrollUpResult | null } }).__earlyScroll.up?.done === true), { timeout: 10_000 }).toBe(true);
      const up = await page.evaluate(() => (window as unknown as { __earlyScroll: { up: ScrollUpResult } }).__earlyScroll.up);
      expect(up.from - up.top, JSON.stringify(up)).toBeGreaterThan(200);
      // From where it was (the end, or the few px short of it the end rows' growth left it).
      expect(Math.abs(up.endDist - (up.fromDist + up.from - up.top)), JSON.stringify(up)).toBeLessThanOrEqual(50);
    });
  }

  // A scroll that stops 60px short of the end while the rows there are still estimates: it was
  // never at the end, so the table must not hold it there. The rows above the view measure, and
  // virtual-core's correction for them can land the view exactly on the maximum (the rows below
  // it were over-estimated): that is geometry, not the user scrolling to the end, and must not
  // latch the hold that would carry the view down as the content grows. The hold is visible as
  // the `overflow-anchor: none` the table sets inline on its scroll container while it lasts.
  runnerFor(target)(`data-table-auto-measure [${target}]: D-19 seed window — a scroll that stops 60px short of the end is not held at the end`, async ({ page }) => {
    await installEarlyScroll(page, 'scrollable', null, 60);
    await gotoDemo(page, target);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __earlyScroll: { fired: boolean } }).__earlyScroll.fired)).toBe(true);
    const early = await page.evaluate(() => (window as unknown as { __earlyScroll: { top: number; max: number } }).__earlyScroll);
    expect(early.max - early.top, JSON.stringify(early)).toBe(60);
    // The rows there render, measure, and the estimate is re-fed, within these frames.
    const held = await page.evaluate(async () => {
      const sc = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth('.rdt-scroll') as HTMLElement;
      const frames: Array<{ dist: number; anchor: string }> = [];
      for (let i = 0; i < 45; i++) {
        await new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(null), 0)));
        frames.push({ dist: Math.round(sc.scrollHeight - sc.scrollTop - sc.clientHeight), anchor: sc.style.getPropertyValue('overflow-anchor') });
      }
      return frames;
    });
    expect(held.filter((f) => f.anchor === 'none'), JSON.stringify({ early, held: held.slice(0, 12) })).toEqual([]);
  });

  runnerFor(target)(`data-table-auto-measure [${target}]: D-19 control — a table nobody scrolled does not open at the bottom`, async ({ page }) => {
    await installEarlyScroll(page, 'never');
    await gotoDemo(page, target);
    await expect.poll(async () => (await autoMeasureStats(page))?.renderedCount ?? 0).toBeGreaterThan(0);
    const seen = await watchBoth(page, 60);
    expect(seen.maxTop, JSON.stringify(seen)).toBe(0);
    expect(seen.firstIndex).toBe(0);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-19 — what must NOT hold the end.
// ═══════════════════════════════════════════════════════════════════════════════════════
/** Geometry of mount (C)'s scroll container (shadow-piercing). */
async function smallScroll(page: Page): Promise<{ top: number; max: number; rows: number }> {
  return page.evaluate(() => {
    const walkFind = (root: Document | Element | ShadowRoot, inner: string): Element | null => {
      const direct = root.querySelector(inner);
      if (direct) return direct;
      for (const el of Array.from(root.querySelectorAll('*'))) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) {
          const found = walkFind(sr, inner);
          if (found) return found;
        }
      }
      return null;
    };
    const anchor = walkFind(document, '[data-testid="grid-table-small"]');
    const sc = anchor ? (walkFind(anchor, '.rdt-scroll') as HTMLElement | null) : null;
    if (!sc) return { top: -1, max: -1, rows: 0 };
    return { top: sc.scrollTop, max: sc.scrollHeight - sc.clientHeight, rows: sc.querySelectorAll('tbody.rdt-tbody > tr[data-index]').length };
  });
}

for (const target of TARGETS) {
  // A slow scroll away from the end: one pixel per frame (the first frames of a smooth scroll,
  // a trackpad). Each step is within a pixel of the last one; the sum is not.
  // Two things used to put this view back at the bottom, each on its own: a 1px tolerance on
  // "moved up" (every step compared against the offset recorded one step earlier), and judging
  // "at the end" on virtual-core's model (the view, 30px above the DOM end, is still within a
  // pixel of the model's).
  runnerFor(target)(`data-table-auto-measure [${target}]: D-19 control — creeping up from the end a pixel at a time is not pulled back down`, async ({ page }) => {
    await gotoDemo(page, target);
    await waitBothScrollable(page);
    await scrollBothToMax(page);
    await expect.poll(() => distanceFromBottom(page), { timeout: 5_000 }).toBeLessThanOrEqual(1);
    // Measure the rows just above the end first (up and back), so nothing changes height
    // under the creep and the distance covered is exactly the distance scrolled.
    await page.evaluate(() => {
      const sc = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth('.rdt-scroll') as HTMLElement;
      sc.scrollTop = sc.scrollTop - 400;
    });
    await watchBoth(page, 20);
    await scrollBothToMax(page);
    await expect.poll(() => distanceFromBottom(page), { timeout: 5_000 }).toBeLessThanOrEqual(1);
    await watchBoth(page, 20);
    await page.evaluate(async () => {
      const sc = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth('.rdt-scroll') as HTMLElement;
      for (let i = 0; i < 30; i++) {
        sc.scrollTop = sc.scrollTop - 1;
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
    });
    // Past virtual-core's 150ms scrolling-ended tick, which runs a sweep.
    const seen = await watchBoth(page, 40);
    expect(seen.minDist, JSON.stringify(seen)).toBeGreaterThanOrEqual(25);
  });

  // The hold ends when the row count changes (appended rows are not followed). The
  // `overflow-anchor: none` the table sets inline while it holds the end goes with it, in the
  // same commit — not at whatever later scroll or sweep happens to look again.
  runnerFor(target)(`data-table-auto-measure [${target}]: D-19 control — adding rows ends the hold and its overflow-anchor at once`, async ({ page }) => {
    await gotoDemo(page, target);
    await waitBothScrollable(page);
    await scrollBothToMax(page);
    await expect.poll(() => distanceFromBottom(page), { timeout: 5_000 }).toBeLessThanOrEqual(1);
    await expect.poll(async () => (await autoMeasureStats(page))?.lastRenderedIndex ?? -1, { timeout: 5_000 }).toBe(ROW_COUNT - 1);
    await watchBoth(page, 20);
    const anchorNow = (): Promise<string> => page.evaluate(() => ((window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth('.rdt-scroll') as HTMLElement).style.getPropertyValue('overflow-anchor'));
    expect(await anchorNow()).toBe('none');
    // Watch every animation frame, and every mutation of the table, from the click on: the
    // inline value seen once the new row count is in the DOM.
    await page.evaluate(() => {
      const find = (window as unknown as { __findWithinGridTableBoth: (s: string) => Element | null }).__findWithinGridTableBoth;
      const sc = find('.rdt-scroll') as HTMLElement;
      const table = sc.querySelector('table') as HTMLElement;
      const seen: string[] = [];
      const before = table.getAttribute('aria-rowcount');
      const look = (): void => {
        if (table.getAttribute('aria-rowcount') !== before) seen.push(sc.style.getPropertyValue('overflow-anchor') || 'auto');
      };
      new MutationObserver(look).observe(sc, { attributes: true, subtree: true, childList: true });
      let n = 0;
      const tick = (): void => { look(); if (++n < 30) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      (window as unknown as { __anchorSeen: string[] }).__anchorSeen = seen;
    });
    await page.getByTestId('add-rows').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __anchorSeen: string[] }).__anchorSeen.length)).toBeGreaterThan(3);
    const seen = await page.evaluate(() => (window as unknown as { __anchorSeen: string[] }).__anchorSeen);
    expect(seen.filter((v) => v === 'none'), JSON.stringify(seen.slice(0, 10))).toEqual([]);
  });

  // Mount (C): five short rows in a 300px box — nothing to scroll, so no end to be at.
  for (const [button, what] of [['small-grow', 'its rows grow taller'], ['small-add', 'rows are added']] as const) {
    runnerFor(target)(`data-table-auto-measure [${target}]: D-19 control — a table too short to scroll stays at the top when ${what}`, async ({ page }) => {
      await gotoDemo(page, target);
      await expect.poll(async () => (await smallScroll(page)).rows).toBe(5);
      const before = await smallScroll(page);
      expect(before.max, JSON.stringify(before)).toBe(0);
      // Let the first measurement of the five rows land (a sweep judges the pin).
      await watchBoth(page, 10);
      await page.getByTestId(button).click();
      await expect.poll(async () => (await smallScroll(page)).max).toBeGreaterThan(100);
      for (let i = 0; i < 4; i++) {
        await watchBoth(page, 12);
        expect((await smallScroll(page)).top).toBe(0);
      }
    });
  }
}
