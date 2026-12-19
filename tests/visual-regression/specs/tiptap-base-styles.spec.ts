import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withStrictCsp } from '../helpers/csp';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * tiptap-base-styles — TipTap's own base rules still apply (quick 261217-4fe, decision D-7).
 *
 * TipTap's core appends `<style data-tiptap-style>` to document.head unless the editor is built
 * with `injectCSS: false`. A page with `style-src 'self'` refuses that element, which silently
 * drops TipTap's base styling (`.ProseMirror { position: relative; white-space: break-spaces; ... }`).
 * The wrapper therefore builds the editor with `injectCSS: false` and ships the same rules in its
 * own component CSS (delivered like every other component's CSS, CSP-safely).
 *
 * This spec reads the computed style of the ProseMirror element on every target, both under the
 * strict policy (red before the fix: the injected style is refused) and without a policy (green
 * before and after: the rules arrive either way), so the move cannot lose the styling.
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;

async function readBase(page: import('@playwright/test').Page) {
  const pm = page.locator('.ProseMirror').first();
  await expect(pm).toBeVisible();
  return pm.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      position: cs.position,
      whiteSpace: cs.whiteSpace,
      overflowWrap: cs.overflowWrap,
      fontVariantLigatures: cs.fontVariantLigatures,
    };
  });
}

for (const target of TARGETS) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  const runner = built ? test : test.fixme;

  for (const strict of [true, false]) {
    // Angular under the strict policy is exempt (as in csp-all-components.spec.ts): Angular delivers
    // every component's CSS, engine-DOM rules included (`::ng-deep`), as <style> elements it injects
    // at runtime and relies on its own nonce support (CSP_NONCE / ngCspNonce), so under a policy
    // without a nonce those component styles are framework-refused. The no-policy case still runs.
    if (strict && target === 'angular') continue;
    runner(
      `tiptap-base-styles [${target}]: .ProseMirror keeps TipTap's base rules ${strict ? "under style-src 'self'" : 'without a policy'}`,
      async ({ page }) => {
        if (strict) await withStrictCsp(page);
        await page.goto(`/?example=TipTap&target=${target}`);
        await expect(page.getByTestId('rozie-mount')).toBeAttached();
        const base = await readBase(page);
        expect(base.position).toBe('relative');
        expect(base.whiteSpace).toBe('break-spaces');
        expect(base.overflowWrap).toBe('break-word');
        expect(base.fontVariantLigatures).toBe('none');
      },
    );
  }
}
