import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allowlistId, describeViolation, takeViolations, withStrictCsp } from '../helpers/csp';

// tests/visual-regression/package.json sets "type": "module".
const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * csp-nonce — the `cspNonce` prop of the CodeMirror and Waveform wrappers (quick 261217-4fe, D-9).
 *
 * Neither engine can ship its CSS as a static file: CodeMirror's style-mod builds its theme CSS
 * at runtime into a document-level <style>, and wavesurfer.js injects a <style> into its own
 * shadow root. Under `style-src 'self'` both are refused (csp-all-components.spec.ts records
 * them on its allowlist). Both engines accept a CSP nonce, so the wrappers expose a `cspNonce`
 * prop that hands it to CodeMirror's `EditorView.cspNonce` facet / wavesurfer's `cspNonce`
 * option, and the docs say a nonce is REQUIRED under a strict CSP.
 *
 * Here the page is served under `style-src 'self' 'nonce-<n>'`. The VR-only fixtures read the
 * nonce from `window.__rozieCspNonce` (set by an init script before the bundle runs) and pass
 * it as `cspNonce`. For each target and each engine:
 *   - every engine-owned <style> element that exists carries the nonce (`el.nonce`, which stays
 *     readable although browsers hide the attribute) and was not refused (it has a sheet);
 *   - no recorded violation matches the engine's allowlist entry (a refused engine style).
 *
 * Lit + CodeMirror: the editor lives in a Lit shadow root, where style-mod adopts a
 * constructable stylesheet instead of creating a <style>, so there is no element to carry a
 * nonce and the engine is never refused. That target is green at HEAD for that reason; the
 * element assertion is skipped when the engine created no <style>. The other five targets are
 * red at HEAD (no `cspNonce` prop: the engine's style carries no nonce and is refused).
 */

const TARGETS = ['vue', 'react', 'svelte', 'angular', 'solid', 'lit'] as const;
type Target = (typeof TARGETS)[number];

const NONCE = 'rozieNonceQuick4fe';

interface EngineStyle {
  nonce: string;
  hasSheet: boolean;
}

/** Every <style> element (document + all open shadow roots) whose rules belong to `engine`. */
async function engineStyles(page: Page, engine: 'codemirror' | 'wavesurfer'): Promise<EngineStyle[]> {
  return page.evaluate((which) => {
    const out: Array<{ nonce: string; hasSheet: boolean }> = [];
    const visit = (root: Document | ShadowRoot) => {
      for (const el of Array.from(root.querySelectorAll('style'))) {
        let text = el.textContent ?? '';
        const sheet = el.sheet as CSSStyleSheet | null;
        if (sheet) {
          try {
            text += Array.from(sheet.cssRules).map((r) => r.cssText).join('\n');
          } catch {
            /* a cross-origin or refused sheet has no readable rules */
          }
        }
        const isCodeMirror = text.includes('ͼ');
        const isWavesurfer = /:host\s*\{\s*user-select:\s*none/.test(text);
        if ((which === 'codemirror' && isCodeMirror) || (which === 'wavesurfer' && isWavesurfer)) {
          out.push({ nonce: el.nonce, hasSheet: sheet != null });
        }
      }
      for (const host of Array.from(root.querySelectorAll('*'))) {
        if (host.shadowRoot) visit(host.shadowRoot);
      }
    };
    visit(document);
    return out;
  }, engine);
}

/**
 * Every element (document + all open shadow roots) that carries a `csp-nonce` attribute.
 * A real `nonce` attribute is hidden from CSS attribute selectors by the browser, so a style
 * injection cannot read it back; a copy under another name is readable, i.e. leakable. Lit
 * mirrors primitive props to host attributes by default, so the `cspNonce` prop opts out
 * (`reflect: false`); no target may expose the nonce as a readable attribute.
 */
async function nonceAttributeHosts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const visit = (root: Document | ShadowRoot) => {
      for (const el of Array.from(root.querySelectorAll('*'))) {
        for (const a of Array.from(el.attributes)) {
          if (/^(csp-?nonce|data-csp-nonce)$/i.test(a.name)) out.push(`<${el.localName} ${a.name}="${a.value}">`);
        }
        if (el.shadowRoot) visit(el.shadowRoot);
      }
    };
    visit(document);
    return out;
  });
}

const CASES = [
  { example: 'CodeMirrorCspNonce', engine: 'codemirror' as const, ready: '.cm-editor' },
  { example: 'WaveformCspNonce', engine: 'wavesurfer' as const, ready: 'div' },
];

/** Deep-search for `selector` across open shadow roots (the Lit cells render inside one). */
async function waitForDeep(page: Page, selector: string) {
  await page.waitForFunction((sel) => {
    const find = (root: Document | ShadowRoot): boolean => {
      if (root.querySelector(sel)) return true;
      for (const host of Array.from(root.querySelectorAll('*'))) {
        if (host.shadowRoot && find(host.shadowRoot)) return true;
      }
      return false;
    };
    return find(document);
  }, selector);
}

for (const target of TARGETS) {
  const built = existsSync(resolve(__dirname, `../dist/${target}/host/entry.${target}.html`));
  const runner = built ? test : test.fixme;

  for (const c of CASES) {
    runner(`csp-nonce [${target}]: ${c.example} engine style carries the nonce and is not refused`, async ({ page }) => {
      await page.addInitScript((n) => {
        (window as unknown as { __rozieCspNonce?: string }).__rozieCspNonce = n;
      }, NONCE);
      await withStrictCsp(page, { nonce: NONCE });
      await page.goto(`/?example=${c.example}&target=${target}`);
      await expect(page.getByTestId('rozie-mount')).toBeAttached();
      if (c.engine === 'codemirror') await waitForDeep(page, '.cm-editor');
      else await waitForDeep(page, 'canvas');
      await page.waitForTimeout(300);

      const styles = await engineStyles(page, c.engine);
      // The refusal is recorded by the browser, so it also shows up in violations.
      const violations = await takeViolations(page);
      const refusedEngine = violations.filter((v) => {
        const id = allowlistId(v, c.example);
        return id === 'codemirror' || id === 'wavesurfer';
      });
      expect(
        refusedEngine.map(describeViolation),
        `the ${c.engine} <style> was refused although the page passed the nonce`,
      ).toEqual([]);

      expect(
        await nonceAttributeHosts(page),
        'the nonce is mirrored to a host attribute that CSS attribute selectors can read (D-10)',
      ).toEqual([]);

      const adoptedOnly = target === 'lit' && c.engine === 'codemirror';
      if (!adoptedOnly) {
        expect(styles.length, `no ${c.engine} <style> element found`).toBeGreaterThan(0);
      }
      for (const s of styles) {
        expect(s.nonce, `the ${c.engine} <style> carries no nonce`).toBe(NONCE);
        expect(s.hasSheet, `the ${c.engine} <style> has no sheet (refused)`).toBe(true);
      }
    });
  }
}
