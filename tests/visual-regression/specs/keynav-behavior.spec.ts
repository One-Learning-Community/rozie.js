import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * `r-keynav` six-target DOM-driven behavior spec (Phase 71 Plan 11, SPEC §11
 * gates 4-5). Modeled EXACTLY on context-behavior.spec.ts: a per-target
 * build-availability gate (`test.fixme` when the target sub-build is
 * absent), DOM-driven assertions only (NO `toHaveScreenshot` — pixel
 * coverage for these same two demos lives separately in `matrix.spec.ts`),
 * Angular included in TARGETS as a first-class real-DOM gate. THIS is also
 * the Angular real-DOM keynav proof deferred by 71-09's emit-only scope —
 * the treenode-mount.test.ts precedent that a real Playwright mount (not
 * happy-dom TestBed) is the canonical signal for Angular DOM behavior.
 *
 * Two fresh demos exercise the full SPEC §4 keyboard map across both focus
 * models — no existing `@rozie-ui/*` family is touched (the scope fence):
 *
 *   - 'KeynavMenu' (examples/demos/KeynavMenuDemo.rozie) — the TABINDEX
 *     model. role="menu" with five `r-keynav-item` buttons (index 2, 'Save',
 *     is `disabled`), `.loop.typeahead`. DOM focus MOVES to the active item
 *     (WAI-ARIA roving tabindex).
 *
 *   - 'KeynavCombobox' (examples/demos/KeynavComboboxDemo.rozie) — the
 *     ACTIVEDESCENDANT model. role="combobox" `<input>` + a SEPARATE
 *     role="listbox" `<ul>` subtree (index 2, 'Cherry', is `disabled`) —
 *     proving the association is shared-state (`:source` + `$data.active`),
 *     not DOM containment (SPEC §7). DOM focus STAYS on the input;
 *     `aria-activedescendant` tracks the active option's id.
 *
 * Assertions read the compiler's own canonical hooks —
 * `[data-rozie-keynav-item]` (the index marker; event delegation + focus
 * targeting, SPEC §8) and `[data-rozie-keynav-active]` (the always-present
 * active hook, SPEC §9) — so the spec is emitter-shape-agnostic across all 6
 * targets, never asserting on a per-target class name or DOM structure.
 *
 * If this spec is red, the regression is in the runtime controller (the
 * `createKeynavStateMachine` reducer, 71-03) or a per-target emitter/adapter
 * (71-04..71-09) — the exact real-DOM gap that let a prior Solid class bug
 * hide behind IR-snapshot-only tests.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;

for (const target of TARGETS) {
  // Build-availability gate — copied from context-behavior.spec.ts /
  // flatpickr-behavior.spec.ts. Angular is a first-class gate here: when its
  // analogjs sub-build is present, it runs as a real `test`, not
  // `test.fixme` (the deferred-from-71-09 real-DOM proof).
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  const runner = built ? test : test.fixme;

  runner(`keynav-behavior [${target}]: menu — tabindex model (move, wrap, skip-disabled, Home/End, typeahead, commit, roving focus)`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto(`/?example=KeynavMenu&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();

    const items = mount.locator('[data-rozie-keynav-item]');
    await expect(items).toHaveCount(5, { timeout: 10_000 });
    const readout = mount.getByTestId('readout-committed');
    const activeItem = () => mount.locator('[data-rozie-keynav-active]');

    // Item 0 ('New') is active on mount.
    await expect(activeItem()).toHaveAttribute(
      'data-rozie-keynav-item',
      '0',
      { timeout: 10_000 },
    );

    // Seed real DOM focus on the currently-active item (SPEC §3 tabindex
    // model: DOM focus MOVES to the active item — roving tabindex).
    await activeItem().focus();
    await expect(activeItem()).toBeFocused();

    // ---- move + skip-disabled (.skipdisabled default ON) ----
    // 0 ('New') -> 1 ('Open'). Item 2 ('Save') is disabled, so a SECOND
    // ArrowDown from 1 skips straight to 3 ('Print').
    await page.keyboard.press('ArrowDown');
    await expect(activeItem()).toHaveAttribute('data-rozie-keynav-item', '1');
    await page.keyboard.press('ArrowDown');
    await expect(activeItem()).toHaveAttribute('data-rozie-keynav-item', '3');
    // Roving focus follows the active index.
    await expect(activeItem()).toBeFocused();

    // ---- Home / End (skip-disabled applies to both) ----
    await page.keyboard.press('Home');
    await expect(activeItem()).toHaveAttribute('data-rozie-keynav-item', '0');
    await page.keyboard.press('End');
    await expect(activeItem()).toHaveAttribute('data-rozie-keynav-item', '4');

    // ---- loop (.loop) ----
    // From the LAST enabled item (4, 'Export'), ArrowDown WRAPS to the FIRST
    // enabled item (0, 'New') rather than clamping.
    await page.keyboard.press('ArrowDown');
    await expect(activeItem()).toHaveAttribute('data-rozie-keynav-item', '0');

    // ---- typeahead (.typeahead) ----
    // 'p' (case-insensitive prefix match) jumps directly to 'Print' (index
    // 3) — the only label starting with 'p' — skipping the disabled 'Save'
    // entry entirely.
    await page.keyboard.press('p');
    await expect(activeItem()).toHaveAttribute('data-rozie-keynav-item', '3');

    // ---- commit (Enter -> @keynav-commit) ----
    await expect(readout).toHaveText('');
    await page.keyboard.press('Enter');
    await expect(readout).toHaveText('Print');

    expect(pageErrors, `uncaught page errors: ${pageErrors.join('; ')}`).toEqual(
      [],
    );
    expect(consoleErrors, `console errors: ${consoleErrors.join('; ')}`).toEqual(
      [],
    );
  });

  // 261216-qdt — `@keynav-commit` fires on an item's CLICK, never on
  // pointerdown. The readout's `data-commit-count` / `data-commit-index`
  // attributes (attribute-only: the matrix.spec.ts pixel baselines do not
  // change) let this test assert "exactly once" per gesture instead of just
  // "the label changed". Every step reads the count FIRST and uses
  // `expect.soft`, so one red run reports every step.
  runner(`keynav-behavior [${target}]: menu commit-once (mouse click, element.click(), Space, Enter, press-and-drag-off)`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto(`/?example=KeynavMenu&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();

    const items = mount.locator('[data-rozie-keynav-item]');
    await expect(items).toHaveCount(5, { timeout: 10_000 });
    const readout = mount.getByTestId('readout-committed');
    const activeItem = () => mount.locator('[data-rozie-keynav-active]');
    await expect(activeItem()).toHaveAttribute('data-rozie-keynav-item', '0', {
      timeout: 10_000,
    });

    // A short settle before every read: a commit deferred by one render (the
    // React path) or a stray second commit must both have landed by then.
    const count = async (): Promise<number> => {
      await page.waitForTimeout(120);
      return Number((await readout.getAttribute('data-commit-count')) ?? '0');
    };

    // 1. A REAL mouse click on a non-active item ('Print', index 3): one
    // commit, with that item's index, reading the NEW active value.
    let before = await count();
    await items.nth(3).click();
    await expect.soft(activeItem(), 'step 1: active is 3').toHaveAttribute('data-rozie-keynav-item', '3');
    expect.soft(await count(), 'step 1: real click commits once').toBe(before + 1);
    await expect.soft(readout, 'step 1: commit index').toHaveAttribute('data-commit-index', '3');
    await expect.soft(readout, 'step 1: handler saw the new active item').toHaveText('Print');

    // 2. A programmatic click with NO pointer events on a non-active item
    // ('Export', index 4) — the screen-reader / element.click() case. On
    // React the handler must still observe the NEW active value (the commit
    // is deferred until after the re-render).
    before = await count();
    await items.nth(4).evaluate((el) => (el as HTMLElement).click());
    await expect.soft(activeItem(), 'step 2: element.click() sets active').toHaveAttribute('data-rozie-keynav-item', '4');
    expect.soft(await count(), 'step 2: element.click() commits once').toBe(before + 1);
    await expect.soft(readout, 'step 2: commit index').toHaveAttribute('data-commit-index', '4');
    await expect.soft(readout, 'step 2: handler saw the new active item').toHaveText('Export');

    // 3. Space on a focused native button: the browser turns it into a click.
    await items.nth(0).focus();
    await expect(items.nth(0)).toBeFocused();
    before = await count();
    await page.keyboard.press('Space');
    await expect.soft(activeItem(), 'step 3: active is 0').toHaveAttribute('data-rozie-keynav-item', '0');
    expect.soft(await count(), 'step 3: Space commits once').toBe(before + 1);
    await expect.soft(readout, 'step 3: commit index').toHaveAttribute('data-commit-index', '0');

    // 4. Enter on the same focused native button: the browser's own click is
    // the single commit (Enter is NOT also committed on keydown).
    before = await count();
    await page.keyboard.press('Enter');
    expect.soft(await count(), 'step 4: Enter commits exactly once').toBe(before + 1);
    await expect.soft(readout, 'step 4: commit index').toHaveAttribute('data-commit-index', '0');

    // 5. Press on item 1, drag to item 4, release: pressing down only moves
    // the active item; the click lands on the common ancestor, not an item.
    const box1 = await items.nth(1).boundingBox();
    const box4 = await items.nth(4).boundingBox();
    if (!box1 || !box4) throw new Error('missing item bounding boxes');
    before = await count();
    await page.mouse.move(box1.x + box1.width / 2, box1.y + box1.height / 2);
    await page.mouse.down();
    await page.mouse.move(box4.x + box4.width / 2, box4.y + box4.height / 2, { steps: 5 });
    await page.mouse.up();
    // The active marker flipping to 1 forces a render before the count read.
    await expect.soft(activeItem(), 'step 5: pointerdown sets active').toHaveAttribute('data-rozie-keynav-item', '1');
    expect.soft(await count(), 'step 5: press-and-drag-off commits nothing').toBe(before);

    // 6. Space typed while a typeahead search is live is swallowed: focus
    // 'New', type 'p' (typeahead jumps to 'Print' and focuses it), then Space
    // inside the 500 ms window. The Space belongs to the search (as in
    // "save as"), so it must not click the focused button and commit.
    await items.nth(0).focus();
    await expect(items.nth(0)).toBeFocused();
    before = await count();
    await page.keyboard.press('p');
    await expect.soft(activeItem(), 'step 6: typeahead moved to Print').toHaveAttribute('data-rozie-keynav-item', '3');
    await expect(items.nth(3)).toBeFocused();
    await page.keyboard.press('Space');
    expect.soft(await count(), 'step 6: Space mid-typeahead commits nothing').toBe(before);
    // Once the search window has expired Space is the browser's again: it
    // clicks the focused button, which commits once.
    await page.waitForTimeout(600);
    await page.keyboard.press('Space');
    expect.soft(await count(), 'step 6: Space after the window commits once').toBe(before + 1);
    await expect.soft(readout, 'step 6: commit index').toHaveAttribute('data-commit-index', '3');

    expect(pageErrors, `uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(consoleErrors, `console errors: ${consoleErrors.join('; ')}`).toEqual([]);
  });

  // 261216-qdt follow-up (F4) — pointerdown moves active, the re-render
  // REPLACES the pressed item's node, and the browser fires the click on the
  // common ancestor. The click must still commit exactly once, and a press
  // released on a different item must still commit nothing.
  runner(`keynav-behavior [${target}]: rebuilt items commit-once (real press and release while the pressed node is replaced)`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto(`/?example=KeynavRebuild&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();
    const items = mount.locator('[data-rozie-keynav-item]');
    await expect(items).toHaveCount(3, { timeout: 10_000 });
    const readout = mount.getByTestId('readout-committed');
    const activeItem = () => mount.locator('[data-rozie-keynav-active]');
    await expect(activeItem()).toHaveAttribute('data-rozie-keynav-item', '0', { timeout: 10_000 });

    const count = async (): Promise<number> => {
      await page.waitForTimeout(120);
      return Number((await readout.getAttribute('data-commit-count')) ?? '0');
    };
    const centre = async (i: number) => {
      const box = await items.nth(i).boundingBox();
      if (!box) throw new Error(`missing bounding box for item ${i}`);
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };

    // A. Press item 2, let the re-render run, release on the same item.
    // Whether this target actually replaced the node is recorded as an
    // annotation (a keyed reconciler that keeps the node still must commit
    // once, it just does not exercise the replaced-node path).
    let before = await count();
    const p2 = await centre(2);
    await items.nth(2).evaluate((el) => {
      (el as HTMLElement & { __pressedNode?: boolean }).__pressedNode = true;
    });
    await page.mouse.move(p2.x, p2.y);
    await page.mouse.down();
    await expect.soft(activeItem(), 'A: pointerdown sets active').toHaveAttribute('data-rozie-keynav-item', '2');
    await page.waitForTimeout(150);
    const replaced = await items.nth(2).evaluate(
      (el) => (el as HTMLElement & { __pressedNode?: boolean }).__pressedNode !== true,
    );
    test.info().annotations.push({ type: 'pressed-node-replaced', description: String(replaced) });
    await page.mouse.up();
    expect.soft(await count(), 'A: press + release on a replaced node commits once').toBe(before + 1);
    await expect.soft(readout, 'A: commit index').toHaveAttribute('data-commit-index', '2');

    // B. Press item 0, let the re-render run, release on item 1: drag-off.
    before = await count();
    const p0 = await centre(0);
    await page.mouse.move(p0.x, p0.y);
    await page.mouse.down();
    await expect.soft(activeItem(), 'B: pointerdown sets active').toHaveAttribute('data-rozie-keynav-item', '0');
    await page.waitForTimeout(150);
    const p1 = await centre(1);
    await page.mouse.move(p1.x, p1.y, { steps: 4 });
    await page.mouse.up();
    expect.soft(await count(), 'B: release on a different item commits nothing').toBe(before);

    // C. A plain real click on item 1 still commits once.
    before = await count();
    await items.nth(1).click();
    expect.soft(await count(), 'C: real click commits once').toBe(before + 1);
    await expect.soft(readout, 'C: commit index').toHaveAttribute('data-commit-index', '1');

    expect(pageErrors, `uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(consoleErrors, `console errors: ${consoleErrors.join('; ')}`).toEqual([]);
  });

  runner(`keynav-behavior [${target}]: combobox — activedescendant model (move, skip-disabled, aria-activedescendant tracking, commit, focus stays on input)`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto(`/?example=KeynavCombobox&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    await expect(mount).toBeVisible();

    const input = mount.locator('[role="combobox"]');
    await expect(input).toBeVisible({ timeout: 10_000 });
    const options = mount.locator('[data-rozie-keynav-item]');
    await expect(options).toHaveCount(5, { timeout: 10_000 });
    const readout = mount.getByTestId('readout-chosen');
    const activeOption = () => mount.locator('[data-rozie-keynav-active]');

    // Option 0 ('Apple') is active on mount.
    await expect(activeOption()).toHaveAttribute(
      'data-rozie-keynav-item',
      '0',
      { timeout: 10_000 },
    );

    // Root is the INPUT (activedescendant model) — DOM focus stays there for
    // the entire interaction, never on an option.
    await input.focus();
    await expect(input).toBeFocused();

    // aria-activedescendant on the input tracks the active option's id.
    const activeId0 = await activeOption().getAttribute('id');
    expect(activeId0).toBeTruthy();
    await expect(input).toHaveAttribute('aria-activedescendant', activeId0!);

    // ---- move + skip-disabled ----
    // 0 ('Apple') -> 1 ('Banana'). Item 2 ('Cherry') is disabled, so a
    // SECOND ArrowDown lands on 3 ('Date') directly.
    await page.keyboard.press('ArrowDown');
    await expect(activeOption()).toHaveAttribute(
      'data-rozie-keynav-item',
      '1',
    );
    await page.keyboard.press('ArrowDown');
    await expect(activeOption()).toHaveAttribute(
      'data-rozie-keynav-item',
      '3',
    );

    // DOM focus NEVER moved off the input — contrast with the menu's roving
    // roving-tabindex assertion above (the two focus models' defining split).
    await expect(input).toBeFocused();

    // aria-activedescendant tracks the NEW active option's id (a DIFFERENT
    // id than before — proves live tracking, not a stale first-paint value).
    const activeId1 = await activeOption().getAttribute('id');
    expect(activeId1).toBeTruthy();
    expect(activeId1).not.toBe(activeId0);
    await expect(input).toHaveAttribute('aria-activedescendant', activeId1!);

    // ---- commit (Enter -> @keynav-commit) ----
    await expect(readout).toHaveText('');
    await page.keyboard.press('Enter');
    await expect(readout).toHaveText('Date');
    // Commit does not move DOM focus off the input.
    await expect(input).toBeFocused();

    expect(pageErrors, `uncaught page errors: ${pageErrors.join('; ')}`).toEqual(
      [],
    );
    expect(consoleErrors, `console errors: ${consoleErrors.join('; ')}`).toEqual(
      [],
    );
  });
}
