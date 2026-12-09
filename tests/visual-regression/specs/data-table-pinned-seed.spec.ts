import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page, test } from '@playwright/test';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Quick task 260908-vcy — six-target coverage for the per-column `pinned` declaration as a
 * REAL initial columnPinning seed.
 *
 * Until this task `pinned` was carried onto every ColumnDef by columnBuilders.rzts and read by
 * nobody: `column.getIsPinned()` returned false for a column declared `pinned="left"`, so the
 * documented per-column API was inert and `r-model:columnPinning` was the only mechanism that
 * actually pinned anything. `docs/components/data-table-columns.md` had to carry an explicit
 * "Currently inert as an initial-pin seed" caveat. seedColumnPinning() (stateAssembly.rzts)
 * applies the declaration once, as initial state, and this file is its behavioural proof.
 *
 * Fixture: examples/demos/DataTablePinnedSeedDemo.rozie — three independent `<DataTable>`
 * mounts, one per contract:
 *   - `seed-declarative` — `<Column pinned="end">`. The children form registers DURING mount
 *     (`$data.colReg` is empty when $onMount runs), so this mount specifically exercises the
 *     re-feed-watch call site rather than the $onMount one. Both call sites are required; a
 *     regression that drops either would show up here or in `seed-config` but not both.
 *   - `seed-config` — the `:columns` config-array form with `pinned: 'start'`, plus the
 *     one-shot probe.
 *   - `seed-preempted` — the consumer binds `r-model:columnPinning` with `name` already pinned
 *     AND declares `pinned="end"` on `amount`; the consumer's pin must win outright.
 *   - `seed-legacy` — the pre-1.0 `<Column pinned="left">`. Still pins (to start) and logs the
 *     deprecation warning in development builds only.
 *
 * Why REORDER is the primary assertion rather than the sticky style: table-core's
 * `getVisibleCells()` returns [start-pinned, center, end-pinned], so a genuine pin MOVES the
 * column. A style-only assertion would pass against a cosmetic `position: sticky` that never
 * reached table-core's real columnPinning state — which is precisely the failure mode that
 * shipped before this fix (every `<th>` already carries `position: sticky` from the
 * sticky-header CSS, so "is it sticky" proves nothing at all here). Each case therefore asserts
 * column ORDER first and the pin offset (`inset-inline-start: 0px` / `inset-inline-end: 0px`)
 * second.
 *
 * The `config-pinning` / `preempted-pinning` readouts render the live two-way model, so the
 * seed is proven to reach the CONSUMER'S OWN binding, not merely the internal state — the seed
 * writes both the uncontrolled holder and `$model.columnPinning` for exactly that reason.
 *
 * DOM assertions only — no PNG baseline. A screenshot cannot distinguish "table-core reordered
 * the columns" from "CSS moved them", which is the whole ambiguity these assertions remove.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

// Empty known-failing set — the seed lives in a shared `.rzts` partial consumed identically by
// all six emitters, so a single-target failure would be a real finding, not something to fixme.
const KNOWN_FAILING: ReadonlySet<Target> = new Set<Target>([]);

function runnerFor(target: Target) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  return !built || KNOWN_FAILING.has(target) ? test.fixme : test;
}

async function gotoDemo(page: Page, target: Target): Promise<void> {
  await page.goto(`/?example=DataTablePinnedSeed&target=${target}`);
  await expect(page.getByTestId('rozie-mount')).toBeVisible();
  await expect(
    page.getByTestId('seed-declarative').locator('table.rozie-data-table'),
  ).toBeVisible({ timeout: 15_000 });
}

/**
 * Column ids in RENDERED order for one mount, each tagged with its pin side as resolved from
 * the inline offset the component writes (`pinStyle`, columnChrome.rzts): 'S' for a start rail
 * member, 'E' for an end rail member, '-' for unpinned. Reads the LOGICAL
 * `inset-inline-start: 0px` / `inset-inline-end: 0px` (table-core 9 pins to start/end, so the
 * offset follows the writing direction) rather than `position: sticky` because the sticky-header CSS makes EVERY `<th>` sticky, so a
 * `position` check would report every column as pinned on every target.
 *
 * Shadow-piercing is REQUIRED, and doubly so on Lit: the demo component has its own shadow root
 * AND the `<rozie-data-table>` inside it has another, so the `<th>`s sit two roots deep. A plain
 * `document.querySelector` returns nothing there (measured: all four cases returned '' on lit
 * while passing on the five light-DOM targets).
 *
 * The walker is INLINED rather than imported from `./_shadow-utils`: `page.evaluate` serializes
 * this callback via `Function.prototype.toString()` and re-executes the text in the browser, so
 * an imported helper referenced from inside it throws `ReferenceError` at runtime. That
 * constraint is documented at the top of `_shadow-utils.ts`; its exports are designed to be
 * passed directly AS the evaluate callback, which does not fit this two-step
 * (find-section-then-collect-within) shape.
 */
async function columnsOf(page: Page, testid: string): Promise<string[]> {
  return page.evaluate((id) => {
    const deepAll = (root: Document | ShadowRoot | Element, sel: string): Element[] => {
      const out: Element[] = [...root.querySelectorAll(sel)];
      for (const el of root.querySelectorAll('*')) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) out.push(...deepAll(sr, sel));
      }
      return out;
    };
    const host = deepAll(document, `[data-testid="${id}"]`)[0];
    if (!host) return [];
    return deepAll(host, 'thead th').map((th) => {
      // Whitespace-tolerant: Lit serializes the same pinStyle() string WITHOUT spaces
      // (`width:150px;position:sticky;inset-inline-start:0px;`) while the other five emit
      // `width: 150px; position: sticky; inset-inline-start: 0px;`. A space-sensitive match reports every
      // Lit column as unpinned — measured, and exactly the false negative this comment exists
      // to stop the next person re-introducing.
      const style = th.getAttribute('style') || '';
      const side = /(^|;)\s*inset-inline-start:\s*0px/.test(style)
        ? 'S'
        : /(^|;)\s*inset-inline-end:\s*0px/.test(style)
          ? 'E'
          : '-';
      return `${th.getAttribute('data-col')}:${side}`;
    });
  }, testid);
}

async function readoutJson(page: Page, testid: string): Promise<unknown> {
  const raw = await page.getByTestId(testid).textContent();
  return JSON.parse((raw || '').trim());
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// `<Column pinned="end">` — the children declaration form (re-feed-watch call site).
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-pinned-seed [${target}]: <Column pinned="end"> end-pins the column`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    // `amount` is declared LAST and pinned to the end, so a correct seed leaves it last but makes it
    // an end-rail member. The ordering assertion alone cannot distinguish seeded-from-inert
    // here (last either way) — the `:E` tag is what carries the proof for this form.
    await expect
      .poll(async () => (await columnsOf(page, 'seed-declarative')).join(' '), { timeout: 15_000 })
      .toBe('name:- status:- amount:E');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Several declared pins on one table. Lit registers `<Column>` children one at a time, and the
// seed used to latch after the FIRST declared pin, so on Lit only `status` was pinned. Every
// declared pin is applied, in declaration order within each rail, with the right offsets; the
// seed fires no pin-change; an unpin through the header menu is kept and nothing is re-pinned.
// ═══════════════════════════════════════════════════════════════════════════════════════
async function startOffsets(page: Page, testid: string): Promise<Record<string, number>> {
  return page.evaluate((id) => {
    const deepAll = (root: Document | ShadowRoot | Element, sel: string): Element[] => {
      const out: Element[] = [...root.querySelectorAll(sel)];
      for (const el of root.querySelectorAll('*')) {
        const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
        if (sr) out.push(...deepAll(sr, sel));
      }
      return out;
    };
    const host = deepAll(document, `[data-testid="${id}"]`)[0];
    const out: Record<string, number> = {};
    if (!host) return out;
    for (const th of deepAll(host, 'thead th[data-col]')) {
      const m = /inset-inline-start:\s*([\d.]+)px/.exec(th.getAttribute('style') || '');
      if (m) out[th.getAttribute('data-col') || ''] = Number(m[1]);
      out['w:' + th.getAttribute('data-col')] = (th as HTMLElement).getBoundingClientRect().width;
    }
    return out;
  }, testid);
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-pinned-seed [${target}]: two declared start pins and one end pin all apply, in declared order`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    const multi = page.getByTestId('seed-multi');
    // Declared: name, status (start), id (start), amount (end). Pinned, `id` moves ahead of
    // `name` (start rail in declared order: status, id) and only `status` sits at offset 0.
    await expect
      .poll(async () => (await columnsOf(page, 'seed-multi')).join(' '), { timeout: 15_000 })
      .toBe('status:S id:- name:- amount:E');
    const off = await startOffsets(page, 'seed-multi');
    expect(off.status).toBe(0);
    expect(Math.abs(off.id - off['w:status'])).toBeLessThanOrEqual(1);
    expect(off.name).toBeUndefined();
    // Seeding from declarations is initial state, not a user action: no pin-change.
    expect((await multi.getByTestId('multi-pin-changes').textContent())?.trim()).toBe('0');

    // Unpin `status` through its header menu: it goes back to the centre in declared order,
    // `id` moves to offset 0, and the declaration does not pin it again.
    await multi.getByRole('button', { name: 'Column options for Status', exact: true }).click();
    const menu = page.locator('[role="menu"].rdt-col-menu:visible');
    await menu.getByRole('menuitem', { name: 'Unpin' }).click();
    if (await menu.count()) await page.keyboard.press('Escape');
    await expect
      .poll(async () => (await columnsOf(page, 'seed-multi')).join(' '), { timeout: 15_000 })
      .toBe('id:S name:- status:- amount:E');
    expect((await multi.getByTestId('multi-pin-changes').textContent())?.trim()).toBe('1');
    await page.waitForTimeout(500);
    expect((await columnsOf(page, 'seed-multi')).join(' ')).toBe('id:S name:- status:- amount:E');
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-pinned-seed [${target}]: the seed follows a removed declared-pinned column, and a column added after an unpin stays unpinned`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    const multi = page.getByTestId('seed-multi');
    await expect
      .poll(async () => (await columnsOf(page, 'seed-multi')).join(' '), { timeout: 15_000 })
      .toBe('status:S id:- name:- amount:E');
    // Nobody has changed pinning yet: removing `id` leaves the seed's other pins as they were.
    await multi.getByTestId('multi-remove-id').click();
    await expect
      .poll(async () => (await columnsOf(page, 'seed-multi')).join(' '), { timeout: 15_000 })
      .toBe('status:S name:- amount:E');
    // The user unpins `amount`; a column declared `pinned` that arrives afterwards is not pinned,
    // and nothing that was unpinned comes back.
    await multi.getByRole('button', { name: 'Column options for Amount', exact: true }).click();
    const menu = page.locator('[role="menu"].rdt-col-menu:visible');
    await menu.getByRole('menuitem', { name: 'Unpin' }).click();
    if (await menu.count()) await page.keyboard.press('Escape');
    await expect
      .poll(async () => (await columnsOf(page, 'seed-multi')).join(' '), { timeout: 15_000 })
      .toBe('status:S name:- amount:-');
    await multi.getByTestId('multi-add-note').click();
    await expect
      .poll(async () => (await columnsOf(page, 'seed-multi')).join(' '), { timeout: 15_000 })
      .toBe('status:S name:- amount:- note:-');
    await page.waitForTimeout(500);
    expect((await columnsOf(page, 'seed-multi')).join(' ')).toBe('status:S name:- amount:- note:-');
    expect((await multi.getByTestId('multi-pin-changes').textContent())?.trim()).toBe('1');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// `:columns` `pinned: 'start'` — the config-array form ($onMount call site). Proven by the
// REORDER: `amount` is declared third and must render FIRST once genuinely pinned.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-pinned-seed [${target}]: :columns pinned:'start' start-pins AND reorders`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    await expect
      .poll(async () => (await columnsOf(page, 'seed-config')).join(' '), { timeout: 15_000 })
      .toBe('amount:S name:- status:-');
    // The seed must reach the consumer's own two-way binding, not just internal state.
    await expect.poll(async () => readoutJson(page, 'config-pinning'), { timeout: 15_000 })
      .toEqual({ start: ['amount'], end: [] });
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// One-shot: an interactive unpin must NOT be re-seeded by the re-feed that follows it.
// This is the regression this design exists to prevent — a seed folded into the pinning
// read path (rather than latched) would silently restore the pin here.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-pinned-seed [${target}]: unpinning a seeded column is not re-seeded`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    await expect
      .poll(async () => (await columnsOf(page, 'seed-config')).join(' '), { timeout: 15_000 })
      .toBe('amount:S name:- status:-');

    await page.getByTestId('unpin-amount').click();

    // Back to declaration order, nothing pinned — and it must STAY that way.
    await expect
      .poll(async () => (await columnsOf(page, 'seed-config')).join(' '), { timeout: 15_000 })
      .toBe('name:- status:- amount:-');
    await expect.poll(async () => readoutJson(page, 'config-pinning'), { timeout: 15_000 })
      .toEqual({ start: [], end: [] });
    // Settle past any further re-feed flush before re-reading, so a late re-seed cannot slip
    // through after the assertion above.
    await page.waitForTimeout(500);
    expect((await columnsOf(page, 'seed-config')).join(' ')).toBe('name:- status:- amount:-');
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// A consumer who has expressed a pin owns the slice — the declaration stands down.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-pinned-seed [${target}]: a consumer pin pre-empts the declaration`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    // `name` is pinned by the consumer's bound model; `amount` declares pinned="end" and must
    // be ignored entirely — neither reordered nor given a pin offset.
    await expect
      .poll(async () => (await columnsOf(page, 'seed-preempted')).join(' '), { timeout: 15_000 })
      .toBe('name:S status:- amount:-');
    await expect.poll(async () => readoutJson(page, 'preempted-pinning'), { timeout: 15_000 })
      .toEqual({ start: ['name'], end: [] });
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Legacy input: the pre-1.0 physical `pinned="left"` still pins, to the logical START rail.
// The deprecation warning is dev-only (gated on `process.env.NODE_ENV`, like the unknown
// column-key warning), and this matrix serves a production `vite build`, so here the
// contract is the other half: the pin works and the production build logs NO deprecation
// warning. The development-build warning (once per table) is covered by
// packages/ui/data-table/tests/pinSide.test.ts.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of ['vue', 'react'] as const) {
  runnerFor(target)(`data-table-pinned-seed [${target}]: legacy pinned="left" still pins (to start)`, async ({
    page,
  }) => {
    const warns: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warns.push(msg.text());
    });
    await gotoDemo(page, target);
    // `amount` is declared LAST with the legacy `pinned="left"`: a working pin reorders it to
    // the FRONT and sticks it at inline-start.
    await expect
      .poll(async () => (await columnsOf(page, 'seed-legacy')).join(' '), { timeout: 15_000 })
      .toBe('amount:S name:- status:-');
    await expect.poll(async () => readoutJson(page, 'legacy-pinning'), { timeout: 15_000 })
      .toEqual({ start: ['amount'], end: [] });
    await page.waitForTimeout(300);
    expect(warns.filter((w) => w.includes('deprecated'))).toEqual([]);
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// An UNPINNED cell renders exactly as the published releases rendered every cell: border-box,
// so its rendered width equals its declared `width` (120px), not width + cell padding (144px).
// Until the start/end migration every cell carried `rdt-pinned` (columnPinSide() returned
// `false`, and the class gate is `!== ''`), and the border-box rule hung off that class; the
// class now marks pinned cells only, so the rule lives on the base cells. The
// `#unpinned-geometry` mount sits in a `max-content` wrapper so the table takes its declared
// widths rather than stretching to the container. Playwright locators pierce Lit's shadow roots.
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-pinned-seed [${target}]: an unpinned cell is border-box and renders at its declared width`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    const section = page.getByTestId('unpinned-geometry');
    await expect(section.locator('table')).toBeVisible({ timeout: 15_000 });
    const cells = section.locator('thead th[data-col], tbody tr:first-child td[data-col]');
    await expect(cells).toHaveCount(6, { timeout: 15_000 });
    const measured = await cells.evaluateAll((els) => els.map((el) => ({
      col: el.getAttribute('data-col'),
      pinned: el.classList.contains('rdt-pinned'),
      boxSizing: getComputedStyle(el).boxSizing,
      width: Math.round(el.getBoundingClientRect().width * 10) / 10,
    })));
    for (const m of measured) {
      expect({ pinned: m.pinned, boxSizing: m.boxSizing }, JSON.stringify(m)).toEqual({ pinned: false, boxSizing: 'border-box' });
      expect(Math.abs(m.width - 120), JSON.stringify(m)).toBeLessThanOrEqual(0.5);
    }
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════════
// Legacy CONTROLLED `{ left: [...] }` (seeded, then a later legacy update) and
// `pinColumn(id, 'right')`: all read as start/end, and the pin-change payload plus the
// written-back two-way value are `{ start, end }`. Runs on all six targets (the warning is
// dev-only and not observable in this production build; see the legacy case above).
// ═══════════════════════════════════════════════════════════════════════════════════════
for (const target of TARGETS) {
  runnerFor(target)(`data-table-pinned-seed [${target}]: legacy controlled {left} + pinColumn(id,'right') pin to start/end and write back {start,end}`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    // Seeded `{ left: ['name'] }` → name start-pinned.
    await expect
      .poll(async () => (await columnsOf(page, 'legacy-controlled')).join(' '), { timeout: 15_000 })
      .toBe('name:S status:- amount:-');
    // A later legacy update `{ left: ['status'] }` → status start-pinned and reordered first.
    await page.getByTestId('legacy-ctl-update').click();
    await expect
      .poll(async () => (await columnsOf(page, 'legacy-controlled')).join(' '), { timeout: 15_000 })
      .toBe('status:S name:- amount:-');
    // pinColumn('amount', 'right') → amount end-pinned (a raw 'right' would UNPIN on v9).
    await page.getByTestId('legacy-ctl-pin-right').click();
    await expect
      .poll(async () => (await columnsOf(page, 'legacy-controlled')).join(' '), { timeout: 15_000 })
      .toBe('status:S name:- amount:E');
    await expect.poll(async () => readoutJson(page, 'legacy-pin-change'), { timeout: 15_000 })
      .toEqual({ start: ['status'], end: ['amount'] });
    await expect.poll(async () => readoutJson(page, 'legacy-ctl-pinning'), { timeout: 15_000 })
      .toEqual({ start: ['status'], end: ['amount'] });
  });
}

for (const target of TARGETS) {
  runnerFor(target)(`data-table-pinned-seed [${target}]: legacy :columns pinned:'right' end-pins the column`, async ({
    page,
  }) => {
    await gotoDemo(page, target);
    await expect
      .poll(async () => (await columnsOf(page, 'legacy-config')).join(' '), { timeout: 15_000 })
      .toBe('name:- status:- amount:E');
  });
}
