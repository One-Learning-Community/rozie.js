import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  classify,
  describeViolation,
  hasRozieMarker,
  takeViolations,
  withStrictCsp,
  type CspViolation,
} from '../helpers/csp';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * csp-all-components — a PERMANENT strict-CSP sweep (quick 261217-4fe, decision D-6).
 *
 * Every host example on every target is loaded under `style-src 'self'` (no
 * 'unsafe-inline', no nonce). A component that delivers its CSS by creating a
 * runtime `<style>` element has that element refused by the browser, which loses
 * the component's styling for any adopter with a strict policy. The sweep fails on
 * any refused rozie stylesheet, so a future component (or a regression in a runtime
 * or a leaf's packaging) that reintroduces runtime style injection goes red here.
 *
 * The example list is parsed out of host/main.ts, so every new cell is swept
 * automatically; the sweep fails loudly if fewer than 200 names parse.
 *
 * Failure rule:
 *   - vue, react, svelte, solid, lit: any violation classified 'rozie' or 'unknown'
 *     (see helpers/csp.ts) fails the chunk. 'unknown' means "a stylesheet we have not
 *     triaged": give it a commented allowlist entry if it is an engine's or a test
 *     fixture's, or report it if it is rozie-owned.
 *   - angular: fails only on style elements carrying a rozie marker. Angular injects its
 *     own component styles as <style> elements and relies on its nonce (CSP_NONCE /
 *     ngCspNonce) for strict policies; those refusals are framework-owned and exempt.
 *     The Angular runtime and leaves create no rozie-marked style elements.
 *
 * Refused style ATTRIBUTES (style-src-attr: a `style="..."` set through markup or
 * setAttribute, e.g. a Lit `:style` binding) are recorded in test annotations and never
 * fail: an attribute is not a stylesheet.
 *
 * A cell that does not mount within 5 s is recorded in an annotation, not failed:
 * mounting is the job of the other specs.
 *
 * A permanent canary per target appends a `<style data-rozie-style="csp-canary">` and
 * asserts the recorder sees it and classifies it 'rozie', so the sweep can never pass
 * because the header or the recorder silently stopped working.
 *
 * Lit :root proof (D-5): a Lit component with `:root` engine rules, portalled out of its
 * shadow root (CommandPaletteClipped, appendTo=body), must keep its layout under the
 * policy. Its rules arrive only through injectGlobalStyles.
 */

// The config does not set fullyParallel, so tests of one file would run serially in one worker
// (about 10 minutes for the sweep). The chunks are independent: run them in parallel.
test.describe.configure({ mode: 'parallel' });

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

const CHUNK = 12;

/** Parse the EXAMPLES names out of host/main.ts. */
function parseExamples(): string[] {
  const src = readFileSync(resolve(__dirname, '../host/main.ts'), 'utf8');
  const start = src.indexOf('export const EXAMPLES = [');
  if (start < 0) throw new Error('csp-all-components: EXAMPLES block not found in host/main.ts');
  const end = src.indexOf('] as const;', start);
  if (end < 0) throw new Error('csp-all-components: EXAMPLES block is not terminated in host/main.ts');
  const names: string[] = [];
  for (const line of src.slice(start, end).split('\n').slice(1)) {
    const m = /^\s*'([A-Za-z0-9_]+)',\s*(?:\/\/.*)?$/.exec(line);
    if (m?.[1]) names.push(m[1]);
  }
  if (names.length < 200) {
    throw new Error(`csp-all-components: parsed only ${names.length} examples from host/main.ts (expected >= 200)`);
  }
  return names;
}

const EXAMPLES = parseExamples();
const CHUNKS: string[][] = [];
for (let i = 0; i < EXAMPLES.length; i += CHUNK) CHUNKS.push(EXAMPLES.slice(i, i + CHUNK));

function failing(target: Target, v: CspViolation, example?: string): boolean {
  if (target === 'angular') return hasRozieMarker(v);
  const c = classify(v, example);
  return c === 'rozie' || c === 'unknown';
}

for (const target of TARGETS) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  const runner = built ? test : test.fixme;

  runner(`csp-all-components [${target}] canary: the recorder sees and classifies a refused rozie style element`, async ({ page }) => {
    await withStrictCsp(page);
    await page.goto(`/?example=Counter&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeAttached();
    await takeViolations(page);
    await page.evaluate(() => {
      const el = document.createElement('style');
      el.setAttribute('data-rozie-style', 'csp-canary');
      el.textContent = '.csp-canary { color: red; }';
      document.head.appendChild(el);
    });
    await expect.poll(async () => (await page.evaluate(() => window.__cspViolations?.length ?? 0)), { timeout: 3000 }).toBeGreaterThan(0);
    const seen = await takeViolations(page);
    expect(seen.map((v) => classify(v))).toContain('rozie');
    expect(seen.some((v) => v.rozieStyle === 'csp-canary')).toBe(true);
    // The canary also holds on angular's rule: its marker is what fails there.
    expect(seen.some((v) => failing(target, v))).toBe(true);
  });

  CHUNKS.forEach((names, i) => {
    runner(`csp-all-components [${target}] chunk ${i + 1}/${CHUNKS.length}`, async ({ page }, testInfo) => {
      test.setTimeout(180_000);
      await withStrictCsp(page);
      const problems: string[] = [];
      for (const example of names) {
        await page.goto(`/?example=${example}&target=${target}`);
        // The static wrapper exists at load (host/reset.css pins it to 1x1), so "mounted"
        // means the wrapper has content. A cell that never mounts is noted, not failed.
        const mounted = await page
          .waitForFunction(
            () => {
              const m = document.querySelector('[data-testid="rozie-mount"]');
              return !!m && (m.childElementCount > 0 || (m.textContent ?? '').trim() !== '');
            },
            undefined,
            { timeout: 5000 },
          )
          .then(() => true)
          .catch(() => false);
        if (!mounted) testInfo.annotations.push({ type: 'not-mounted', description: `${example} [${target}]` });
        await page.waitForTimeout(300);
        const seen = await takeViolations(page);
        const attrs = seen.filter((v) => classify(v) === 'attr');
        if (attrs.length > 0) {
          testInfo.annotations.push({
            type: 'style-attribute-refused',
            description: `${example} [${target}]: ${attrs.length}`,
          });
        }
        for (const v of seen) {
          if (failing(target, v, example)) problems.push(`${example}: ${describeViolation(v)}`);
        }
      }
      expect(problems, `refused stylesheets under style-src 'self':\n${problems.join('\n')}`).toEqual([]);
    });
  });
}

// Lit :root proof (D-5). Lit target only.
{
  const target: Target = 'lit';
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  const runner = built ? test : test.fixme;
  runner(`csp-all-components [lit] :root proof: a portalled command palette keeps its layout (injectGlobalStyles rules)`, async ({ page }) => {
    await withStrictCsp(page);
    await page.goto(`/?example=CommandPaletteClipped&target=${target}`);
    await expect(page.getByTestId('rozie-mount')).toBeVisible();
    await page.getByTestId('clipped-toggle-append-to').click();
    await expect(page.getByTestId('clipped-append-to-readout')).toHaveText('body');
    await page.getByTestId('clipped-open-palette').click();
    await expect(page.getByTestId('command-palette-frame')).toBeVisible({ timeout: 15_000 });

    // `.rozie-command-palette` leaves the shadow root when portalled, so its layout (position
    // fixed, inset 0) comes only from the document-level injectGlobalStyles rules.
    const position = await page.evaluate(() => {
      const find = (root: Document | ShadowRoot): Element | null => {
        const direct = root.querySelector('.rozie-command-palette');
        if (direct) return direct;
        for (const el of Array.from(root.querySelectorAll('*'))) {
          const sr = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
          if (sr) {
            const found = find(sr);
            if (found) return found;
          }
        }
        return null;
      };
      const el = find(document);
      return el ? getComputedStyle(el).position : null;
    });
    const seen = await takeViolations(page);
    expect(seen.filter((v) => v.rozieGlobalId != null).map(describeViolation)).toEqual([]);
    expect(position).toBe('fixed');
  });
}

// Leaf CSS proof (261218-9ox, D-A). Vue and React targets.
//
// The Vue and React leaves have a dual entry: bundlers resolve the `module` export condition to
// the bundler entry (dist/index.bundler.mjs), which imports the leaf's CSS file, so the CSS is
// extracted into a same-origin stylesheet that `style-src 'self'` allows and that server-
// rendered pages include. The adopter entry (constructable stylesheet, dist/index.mjs) is for
// Node-side tools (plain Node, Vite's externalized SSR, Vitest) and is covered by the adopter
// unit tests. The CommandPaletteClipped cell of each target bundles the published combobox
// leaf dist, so this is the real-browser check of the bundler path: under `style-src 'self'`
// the combobox CSS must sit in a document stylesheet that is not an adopted sheet, match live
// elements, and leave no adopter registry key, no rozie fallback element and no refusal behind.
// The Vue row replaces the 261218-8gr proof, which asserted the opposite (an adopted sheet).
// The React row guards the pre-change behavior: the React leaf CSS was always an extracted
// stylesheet, and the dual entry must keep it so.
{
  const rows = [
    { target: 'vue', registry: 'rozie.vue-leaf-css', keyPrefix: '@rozie-ui/combobox-vue@', scope: '[data-v-' },
    { target: 'react', registry: 'rozie.react-leaf-css', keyPrefix: '@rozie-ui/combobox-react@', scope: '[data-rozie-s-' },
  ] as const;
  for (const { target, registry, keyPrefix, scope } of rows) {
    const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
    const runner = built ? test : test.fixme;
    runner(`csp-all-components [${target}] leaf CSS proof: combobox-${target} CSS arrives through the bundler entry as a same-origin stylesheet (261218-9ox)`, async ({ page }) => {
      await withStrictCsp(page);
      await page.goto(`/?example=CommandPaletteClipped&target=${target}`);
      await expect(page.getByTestId('rozie-mount')).toBeVisible();
      await page.getByTestId('clipped-open-palette').click();
      await expect(page.getByTestId('command-palette-frame')).toBeVisible({ timeout: 15_000 });

      const proof = await page.evaluate(
        ({ registry, scope }) => {
          const reg = (globalThis as Record<symbol, unknown>)[Symbol.for(registry)] as Map<string, unknown> | undefined;
          const keys = reg ? Array.from(reg.keys()) : [];
          const adopted = new Set<CSSStyleSheet>(Array.from(document.adoptedStyleSheets));
          const selectors: string[] = [];
          for (const sheet of Array.from(document.styleSheets)) {
            if (adopted.has(sheet)) continue;
            let rules: CSSRuleList;
            try {
              rules = sheet.cssRules;
            } catch {
              continue; // cross-origin sheet: not ours
            }
            for (const rule of Array.from(rules)) {
              const sel = (rule as CSSStyleRule).selectorText;
              if (typeof sel === 'string' && sel.startsWith('.rozie-combobox') && sel.includes(scope)) selectors.push(sel);
            }
          }
          const matching = selectors.filter((sel) => {
            try {
              return document.querySelector(sel) !== null;
            } catch {
              return false;
            }
          });
          const fallbackEls = Array.from(document.querySelectorAll('style[data-rozie-style]'))
            .map((el) => el.getAttribute('data-rozie-style') ?? '')
            .filter((k) => k.startsWith('@rozie-ui/'));
          return { keys, selectors: selectors.length, matching: matching.length, fallbackEls };
        },
        { registry, scope },
      );
      expect(
        proof.keys.filter((k) => k.startsWith(keyPrefix)),
        `the adopter ran although a bundler entry should have been resolved; registry keys: ${proof.keys.join(', ')}`,
      ).toEqual([]);
      expect(proof.selectors, `no non-adopted document stylesheet has a rule starting .rozie-combobox and containing ${scope}`).toBeGreaterThan(0);
      expect(proof.matching, 'no live element matches a stylesheet combobox rule').toBeGreaterThan(0);
      expect(proof.fallbackEls, 'a <style data-rozie-style="@rozie-ui/..."> fallback element exists').toEqual([]);
      const seen = await takeViolations(page);
      expect(seen.filter((v) => failing(target, v, 'CommandPaletteClipped')).map(describeViolation)).toEqual([]);
    });
  }
}
