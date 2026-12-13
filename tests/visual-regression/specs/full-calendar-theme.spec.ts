import { test, expect, type Locator } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * FullCalendar 7 CSS delivery, dark mode and theme swap — proven on all six
 * targets by computed style. Drives `examples/demos/FullCalendarThemeDemo.rozie`;
 * dates are pinned through `:options` (`initialDate` + engine `now`).
 *
 *   - default: the wrapper's bundled classic CSS (skeleton + theme + palette)
 *     styles the calendar with no consumer stylesheet import: the toolbar
 *     button has a non-transparent, themed `background-color`;
 *   - dark: `data-color-scheme="dark"` on `<html>` flips the calendar
 *     background (the classic palette's `--fc-classic-*` variables, which
 *     inherit into Lit's shadow root), and toggling it off flips it back;
 *     a second calendar with `:options.colorScheme: 'dark'` is dark on its own;
 *   - monarch: the monarch plugin + CSS load by dynamic `import()` only after
 *     the first calendar mounted, then a `:key` remount swaps themes: an element
 *     carries an `fc-monarch-*` class, none carries `fc-classic-*`, and the
 *     lazily loaded monarch CSS styles the remounted calendar. On Lit the
 *     remounted host is new, so this case alone does not prove that a sheet
 *     arriving later reaches a host that is already mounted;
 *   - late stylesheet, no remount (separate test): after the calendars mounted,
 *     a `<style>` and then a `<link rel="stylesheet">` are added to `<head>` and
 *     must restyle the mounted calendar, and removing them must revert it. On
 *     Lit this is `adopt-document-styles` re-adopting into the live shadow root;
 *     on the light-DOM targets it is ordinary document CSS;
 *   - no uncaught page errors throughout.
 *
 * Angular is proven here through the VR harness's analogjs/Vite build, which
 * delivers the leaf's bare CSS imports. The Angular CLI application builder
 * (`@angular/build:application`) does not link CSS imported from TypeScript;
 * its documented setup (the three sheets in angular.json `styles`) is proven
 * elsewhere: `examples/consumers/angular-ts/cli/build-and-check.mjs`, run by the
 * `angular-cli-leaf-css` job in angular-matrix.yml.
 *
 * Per `feedback_vr_linux_baselines`: computed-style assertions only — no
 * `toHaveScreenshot`, so there are no PNG baselines.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;

const TRANSPARENT = 'rgba(0, 0, 0, 0)';
// classic palette.css: --fc-classic-button #334155
const CLASSIC_BUTTON = 'rgb(51, 65, 85)';
// classic palette.css: --fc-classic-background #ffffff (light) / #030712 (dark)
const CLASSIC_BG_LIGHT = 'rgb(255, 255, 255)';
const CLASSIC_BG_DARK = 'rgb(3, 7, 18)';
// monarch palettes/purple.css: --fc-monarch-selected #625B71
const MONARCH_SELECTED = 'rgb(98, 91, 113)';

const bg = (locator: Locator) =>
  locator.evaluate((el) => getComputedStyle(el).backgroundColor);

/** Background colours of every element the test tagged as calendar background. */
const taggedBackgrounds = (root: Locator) =>
  root.evaluate((el) =>
    Array.from(el.querySelectorAll('[data-theme-probe]')).map(
      (e) => getComputedStyle(e).backgroundColor,
    ),
  );

/** Theme class prefixes present on the calendar root and its descendants. */
const themeClassCounts = (root: Locator) =>
  root.evaluate((el) => {
    let classic = 0;
    let monarch = 0;
    for (const e of [el, ...Array.from(el.querySelectorAll('*'))]) {
      for (const c of Array.from(e.classList)) {
        if (c.startsWith('fc-classic-')) classic++;
        if (c.startsWith('fc-monarch-')) monarch++;
      }
    }
    return { classic, monarch };
  });

for (const target of TARGETS) {
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  const runner = !built ? test.fixme : test;
  runner(`full-calendar-theme [${target}]: bundled CSS, dark mode, monarch swap`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') pageErrors.push(`console.error: ${msg.text()}`);
    });

    await page.goto(`/?example=FullCalendarTheme&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();

    const main = page.getByTestId('main-calendar');
    // FullCalendar 7 renders hashed class names, so the spec reads the wrapper
    // root (`.rozie-fullcalendar`) plus ARIA roles/labels.
    const mainFc = main.locator('.rozie-fullcalendar').first();
    const darkFc = page.getByTestId('dark-calendar').locator('.rozie-fullcalendar').first();
    await expect(mainFc).toBeVisible({ timeout: 15_000 });
    await expect(darkFc).toBeVisible({ timeout: 15_000 });

    // ---- default: themed, not unstyled ----
    const nextBtn = main.getByRole('button', { name: /^Next / });
    await expect(nextBtn).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => bg(nextBtn), { timeout: 10_000 }).not.toBe(TRANSPARENT);
    expect(await bg(nextBtn)).not.toBe('transparent');
    // The palette's button colour, not the UA's default button face.
    expect(await bg(nextBtn)).toBe(CLASSIC_BUTTON);

    // ---- dark: page-level data-color-scheme flips the calendar background ----
    const tagged = await mainFc.evaluate((el, light) => {
      let n = 0;
      for (const e of Array.from(el.querySelectorAll('*'))) {
        if (getComputedStyle(e).backgroundColor === light) {
          e.setAttribute('data-theme-probe', '');
          n++;
        }
      }
      return n;
    }, CLASSIC_BG_LIGHT);
    expect(tagged).toBeGreaterThan(0);
    const lightBgs = await taggedBackgrounds(mainFc);

    // The per-calendar `colorScheme: 'dark'` calendar is dark while the page is light.
    const darkCalendarHasDarkBg = () =>
      darkFc.evaluate(
        (el, dark) =>
          Array.from(el.querySelectorAll('*')).some(
            (e) => getComputedStyle(e).backgroundColor === dark,
          ),
        CLASSIC_BG_DARK,
      );
    expect(await darkCalendarHasDarkBg()).toBe(true);

    await page.getByTestId('toggle-dark').click();
    await expect(page.getByTestId('scheme')).toHaveText('dark');
    await expect
      .poll(async () => (await taggedBackgrounds(mainFc)).every((c) => c === CLASSIC_BG_DARK), {
        timeout: 10_000,
      })
      .toBe(true);
    const darkBgs = await taggedBackgrounds(mainFc);
    expect(darkBgs).not.toEqual(lightBgs);

    await page.getByTestId('toggle-dark').click();
    await expect(page.getByTestId('scheme')).toHaveText('light');
    await expect
      .poll(async () => (await taggedBackgrounds(mainFc)).every((c) => c === CLASSIC_BG_LIGHT), {
        timeout: 10_000,
      })
      .toBe(true);
    expect(await darkCalendarHasDarkBg()).toBe(true);

    // ---- monarch: lazy plugin + CSS, then a :key remount ----
    expect(await themeClassCounts(mainFc)).toMatchObject({ monarch: 0 });
    await page.getByTestId('swap-monarch').click();
    await expect(page.getByTestId('theme')).toHaveText('monarch', { timeout: 10_000 });

    await expect
      .poll(async () => (await themeClassCounts(mainFc)).monarch, { timeout: 10_000 })
      .toBeGreaterThan(0);
    expect((await themeClassCounts(mainFc)).classic).toBe(0);

    // The lazily loaded monarch CSS styles the remounted calendar: the selected
    // view tab takes the monarch palette colour.
    const monthBtn = main.getByRole('tab', { name: 'Month view' });
    await expect.poll(() => bg(monthBtn), { timeout: 10_000 }).toBe(MONARCH_SELECTED);

    expect(pageErrors).toEqual([]);
  });
}

// Rules a test adds to <head> after mount. They target the wrapper root, which
// is inside the shadow root on Lit, so only a live re-adoption reaches it there.
const LATE_STYLE = '.rozie-fullcalendar { outline: 3px solid rgb(255, 0, 0); }';
const LATE_LINK = '.rozie-fullcalendar { outline-offset: 7px; }';

for (const target of TARGETS) {
  const built = existsSync(
    resolve(__dirname, `../dist/${target}/host/entry.${target}.html`),
  );
  const runner = !built ? test.fixme : test;
  runner(`full-calendar-theme [${target}]: a stylesheet added after mount applies without a remount`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') pageErrors.push(`console.error: ${msg.text()}`);
    });

    await page.goto(`/?example=FullCalendarTheme&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    const mainFc = page.getByTestId('main-calendar').locator('.rozie-fullcalendar').first();
    await expect(mainFc).toBeVisible({ timeout: 15_000 });
    const nextBtn = page.getByTestId('main-calendar').getByRole('button', { name: /^Next / });
    await expect.poll(() => bg(nextBtn), { timeout: 10_000 }).toBe(CLASSIC_BUTTON);

    // The element the late rules must reach is the one already mounted.
    await mainFc.evaluate((el) => el.setAttribute('data-late-probe', ''));
    const outline = () =>
      mainFc.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { color: cs.outlineColor, style: cs.outlineStyle, offset: cs.outlineOffset };
      });
    expect(await outline()).toMatchObject({ style: 'none', offset: '0px' });

    // <style> added to <head>: applies, then reverts when removed.
    await page.evaluate((css) => {
      const s = document.createElement('style');
      s.id = 'late-probe-style';
      s.textContent = css;
      document.head.appendChild(s);
    }, LATE_STYLE);
    await expect
      .poll(outline, { timeout: 5_000 })
      .toMatchObject({ color: 'rgb(255, 0, 0)', style: 'solid' });

    // <link rel="stylesheet"> (same-origin blob URL): applies once it loads.
    await page.evaluate((css) => {
      const l = document.createElement('link');
      l.id = 'late-probe-link';
      l.rel = 'stylesheet';
      l.href = URL.createObjectURL(new Blob([css], { type: 'text/css' }));
      document.head.appendChild(l);
    }, LATE_LINK);
    await expect.poll(outline, { timeout: 5_000 }).toMatchObject({ offset: '7px' });

    await page.evaluate(() => {
      document.getElementById('late-probe-style')?.remove();
      document.getElementById('late-probe-link')?.remove();
    });
    await expect
      .poll(outline, { timeout: 5_000 })
      .toMatchObject({ style: 'none', offset: '0px' });

    // Still the same mounted element: nothing remounted along the way.
    expect(await mainFc.evaluate((el) => el.hasAttribute('data-late-probe'))).toBe(true);
    expect(pageErrors).toEqual([]);
  });
}
