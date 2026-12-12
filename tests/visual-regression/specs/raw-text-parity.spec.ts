import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * data-table 0.11.0 fix round 1 (F9): a `<style>` and a `<script>` written inside a template keep
 * their text verbatim (examples/demos/RawTextParityDemo.rozie). Their content is raw text — the
 * static-text escaping of `{ } < @` that ordinary text needs must not reach it, and a `{{ }}` in
 * it is text, not an interpolation (round 4, C4). Behavioural only.
 */
const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;

for (const target of TARGETS) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  const runner = built ? test : test.fixme;

  runner(`raw-text-parity [${target}]: a template <style> and <script> keep their text`, async ({ page }) => {
    await page.goto(`/?example=RawTextParity&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    const probe = mount.locator('p.rt-probe');
    await expect(probe).toBeVisible();
    await expect.poll(() => probe.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(1, 2, 3)');
    expect(await probe.locator('b').evaluate((el) => getComputedStyle(el).color)).toBe('rgb(4, 5, 6)');
    expect(await probe.locator('i').evaluate((el) => getComputedStyle(el).color)).toBe('rgb(7, 8, 9)');
    expect(await probe.evaluate((el) => getComputedStyle(el, '::after').content)).toBe('"{x} `$` @y {{ $data.c }}"');
    // Angular's template compiler removes every `<script>` element from a template (a framework
    // security rule, not an emitter choice), so there is no script element to read there.
    if (target === 'angular') {
      await expect(mount.locator('script.rt-json')).toHaveCount(0);
    } else {
      const json = await mount.locator('script.rt-json').evaluate((el) => el.textContent);
      expect(JSON.parse(json || 'null')).toEqual({ k: [1, 2], s: 'a<b & c > d', t: '@if {y}', m: '{{ $data.c }}' });
    }
  });

  runner(`raw-text-parity [${target}]: static attribute values arrive as written (F10)`, async ({ page }) => {
    await page.goto(`/?example=RawTextParity&target=${target}`);
    const input = page.getByTestId('rozie-mount').locator('input.rt-attr');
    await expect(input).toHaveCount(1);
    expect(await input.getAttribute('pattern')).toBe('\\d{3}');
    expect(await input.getAttribute('title')).toBe('a `t` ${y} \\z {w} @if');
  });

  runner(`raw-text-parity [${target}]: character references in static attributes and text mean their character (G2, G3)`, async ({ page }) => {
    await page.goto(`/?example=RawTextParity&target=${target}`);
    const span = page.getByTestId('rozie-mount').locator('span.rt-ent');
    await expect(span).toHaveCount(1);
    expect(await span.getAttribute('data-amp')).toBe('a & b');
    expect(await span.getAttribute('data-bare')).toBe('a & b');
    expect(await span.getAttribute('data-quote')).toBe('say "hi"');
    expect(await span.getAttribute('data-apos')).toBe("it's");
    expect(await span.getAttribute('data-lt')).toBe('1 < 2');
    expect(await span.getAttribute('data-num')).toBe('{x}');
    expect(await span.getAttribute('data-q-ref')).toBe('"q"');
    // The static parts of an attribute with a `{{ }}` interpolation follow the same rule.
    expect(await span.getAttribute('data-mix')).toBe('a & b c <d');
    expect(await span.getAttribute('data-mix-q')).toBe('say "hi"');
    expect(await span.evaluate((el) => el.textContent)).toBe('a & b < c {d} e & f "g"');
  });

  runner(`raw-text-parity [${target}]: values read with HTML attribute rules, text with text rules, nothing interpolated (fix round 3)`, async ({ page }) => {
    await page.goto(`/?example=RawTextParity&target=${target}`);
    const mount = page.getByTestId('rozie-mount');
    const span = mount.locator('span.rt-ref3');
    await expect(span).toHaveCount(1);
    // A query string next to a `{{ }}`: `&region`, `&para`, `&not`, `&times` are not references here.
    expect(await mount.locator('a.rt-query').getAttribute('href')).toBe('/s?id=7&region=eu&param=1&notify=0&times=2');
    expect(await span.getAttribute('title')).toBe('AT&T; Verizon');
    expect(await span.getAttribute('data-check')).toBe('\u2713');
    // A value and a text that decode to `{{ x }}` stay literal (Angular would interpolate them).
    expect(await span.getAttribute('data-braces')).toBe('{{ x }}');
    expect(await span.evaluate((el) => el.textContent)).toBe('{{ x }}');
    // `&#96;` and `&#36;{x}` next to a `{{ }}` are characters, not template-literal syntax.
    expect(await span.getAttribute('data-tick')).toBe('a ` c');
    expect(await span.getAttribute('data-dollar')).toBe('cost ${price} c');
    // A static string prop reaches a child component decoded.
    await expect(mount.locator('span.rt-child')).toHaveCount(1);
    expect(await mount.locator('span.rt-child').evaluate((el) => el.textContent)).toBe('a & b');
  });
}
