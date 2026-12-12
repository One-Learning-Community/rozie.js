import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * A declarative native `<select :value="…">` (examples/demos/NativeSelectValueDemo.rozie):
 * the bound value selects its <option> at mount, when the value changes, when the options
 * are replaced by an equal set, and when the options arrive after the value.
 *
 * Behavioral assertions only (no screenshots). CSS / test-id locators pierce Lit's open
 * shadow roots.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;

for (const target of TARGETS) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  const runner = built ? test : test.fixme;

  runner(`native-select-value [${target}]: the bound value selects its option`, async ({ page }) => {
    await page.goto(`/?example=NativeSelectValue&target=${target}`);
    const sel = page.getByTestId('sel');
    await expect(page.getByTestId('readout')).toHaveText('b');
    await expect(sel).toHaveValue('b'); // first render

    await page.getByTestId('pick-c').click();
    await expect(page.getByTestId('readout')).toHaveText('c');
    await expect(sel).toHaveValue('c'); // the value changed

    await page.getByTestId('replace').click();
    // The replacement has rendered (its counter has), and a frame has passed after it.
    await expect(page.getByTestId('replaced')).toHaveText('1');
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    await expect(sel).toHaveValue('c'); // equal options, re-rendered

    await sel.selectOption('a');
    await expect(page.getByTestId('readout')).toHaveText('a');
    await expect(sel).toHaveValue('a');

    const late = page.getByTestId('late');
    await page.getByTestId('fill').click();
    await expect(late.locator('option')).toHaveCount(3);
    await expect(late).toHaveValue('c'); // options arriving after the value
  });

  // data-table 0.11.0 wave: `<option :selected>` and `<input :indeterminate>` set the DOM
  // property, so they keep following state after the user has interacted. Lit bound the
  // attributes (an option the user picked ignores its `selected` attribute, and `indeterminate`
  // has no attribute at all); fix round 1: Svelte 5 also set `selected` as the attribute (now the
  // `rozieSelected` action) and React has no `indeterminate` prop (now set through the ref).
  runner(`native-select-value [${target}]: <option :selected> follows state after a user pick`, async ({ page }) => {
    await page.goto(`/?example=NativeSelectValue&target=${target}`);
    const sel = page.getByTestId('optsel');
    await expect(sel).toHaveValue('a'); // first render
    await sel.selectOption('c'); // the user picks c
    await expect(page.getByTestId('opt-readout')).toHaveText('c');
    await page.getByTestId('opt-a').click();
    await expect(page.getByTestId('opt-readout')).toHaveText('a');
    await expect(sel).toHaveValue('a');
    await page.getByTestId('opt-c').click(); // back to the option the user picked
    await expect(page.getByTestId('opt-readout')).toHaveText('c');
    await expect(sel).toHaveValue('c');
  });

  runner(`native-select-value [${target}]: <input :indeterminate> follows state`, async ({ page }) => {
    await page.goto(`/?example=NativeSelectValue&target=${target}`);
    const box = page.getByTestId('mixed');
    const indeterminate = () => box.evaluate((el) => (el as HTMLInputElement).indeterminate);
    await expect.poll(indeterminate).toBe(true); // first render
    await box.click(); // a click clears indeterminate natively
    await expect.poll(indeterminate).toBe(false);
    await page.getByTestId('mixed-off').click();
    await page.getByTestId('mixed-on').click();
    await expect.poll(indeterminate).toBe(true);
    await page.getByTestId('mixed-off').click();
    await expect.poll(indeterminate).toBe(false);
  });
}
