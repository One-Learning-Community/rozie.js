import type { Page } from '@playwright/test';

/**
 * Strict-CSP helpers (quick 261217-4fe, D-6).
 *
 * A consumer page that sets `style-src 'self'` (no 'unsafe-inline', no nonce)
 * refuses every `<style>` element a component creates at runtime and every
 * `style="..."` attribute set through markup or setAttribute. Constructable
 * stylesheets (document.adoptedStyleSheets) and CSSOM writes
 * (`el.style.setProperty`) are NOT governed by style-src, so a component that
 * delivers its CSS that way keeps working. This module lets a spec load a page
 * under exactly that policy and classify what the browser refused.
 */

/** The policy every strict-CSP spec runs under. `'report-sample'` fills `sample`. */
export const STRICT_CSP = "style-src 'self' 'report-sample'";

/**
 * The nonce-based variant (quick 261217-4fe, D-9): the page allows exactly the style elements
 * that carry this nonce. A consumer that cannot extract an engine's runtime `<style>` (CodeMirror's
 * style-mod, wavesurfer.js) must hand the engine a nonce; the wrappers' `cspNonce` prop does.
 */
export function nonceCsp(nonce: string): string {
  return `style-src 'self' 'nonce-${nonce}' 'report-sample'`;
}

/** One recorded `securitypolicyviolation`. */
export interface CspViolation {
  effectiveDirective: string;
  sample: string;
  blockedURI: string;
  sourceFile: string;
  /** The refused element's `data-rozie-style` attribute (runtime-solid's marker), or null. */
  rozieStyle: string | null;
  /** The refused element's `data-rozie-global-id` attribute (runtime-lit's marker), or null. */
  rozieGlobalId: string | null;
  /** The refused element's `data-tiptap-style` attribute (TipTap's own injected style), or null. */
  tiptapStyle: string | null;
  /** The refused element's id, or null. */
  elementId: string | null;
  /** The refused element's tag name, lower case, or ''. */
  tag: string;
}

export type CspClass = 'rozie' | 'allowed' | 'attr' | 'unknown';

declare global {
  interface Window {
    __cspViolations?: CspViolation[];
  }
}

/**
 * Route every document response through the browser-side fetch so the page loads
 * with the strict CSP header, and record every violation into
 * `window.__cspViolations`. Call BEFORE `page.goto`. Non-document requests pass
 * through untouched. `opts.nonce` switches the policy to `nonceCsp(nonce)`.
 */
export async function withStrictCsp(page: Page, opts: { nonce?: string } = {}): Promise<void> {
  const policy = opts.nonce != null ? nonceCsp(opts.nonce) : STRICT_CSP;
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') {
      await route.fallback();
      return;
    }
    const response = await route.fetch();
    const headers: Record<string, string> = { ...response.headers() };
    // The fetched body is already decoded: keep neither the encoding nor the length.
    delete headers['content-encoding'];
    delete headers['content-length'];
    // Replace any policy the server set (none today) with ours.
    for (const k of Object.keys(headers)) {
      if (k.toLowerCase() === 'content-security-policy') delete headers[k];
    }
    headers['content-security-policy'] = policy;
    await route.fulfill({ response, headers });
  });

  await page.addInitScript(() => {
    const store: CspViolation[] = [];
    window.__cspViolations = store;
    document.addEventListener(
      'securitypolicyviolation',
      (ev: SecurityPolicyViolationEvent) => {
        // The refused element, when the browser names one. composedPath()[0] reaches
        // an element inside a shadow root.
        const path = typeof ev.composedPath === 'function' ? ev.composedPath() : [];
        const el = (path[0] ?? ev.target) as Element | null;
        const attr = (name: string): string | null =>
          el && typeof (el as Element).getAttribute === 'function' ? (el as Element).getAttribute(name) : null;
        store.push({
          effectiveDirective: ev.effectiveDirective,
          sample: ev.sample ?? '',
          blockedURI: ev.blockedURI ?? '',
          sourceFile: ev.sourceFile ?? '',
          rozieStyle: attr('data-rozie-style'),
          rozieGlobalId: attr('data-rozie-global-id'),
          tiptapStyle: attr('data-tiptap-style'),
          elementId: attr('id'),
          tag: el && (el as Element).tagName ? (el as Element).tagName.toLowerCase() : '',
        });
      },
      true,
    );
  });
}

/** Read and clear the violations recorded so far. */
export async function takeViolations(page: Page): Promise<CspViolation[]> {
  return page.evaluate(() => {
    const store = window.__cspViolations ?? [];
    return store.splice(0, store.length);
  });
}

/**
 * Non-rozie stylesheet sources the sweep tolerates. EVERY entry needs a one-line reason.
 * A rozie-owned refusal can never be added here: stop and report it instead.
 *
 * (TipTap's own `<style data-tiptap-style>` is deliberately NOT here: decision D-7 fixes
 * it in the wrapper, so the sweep must fail on it until the wrapper stops the injection.)
 *
 * `examples` scopes an entry to host examples whose name matches; omitted = any example.
 */
const ALLOWLIST: ReadonlyArray<{
  id: string;
  examples?: RegExp;
  test: (v: CspViolation) => boolean;
  reason: string;
}> = [
  {
    id: 'fixture-theme',
    examples: /^DataTableSuper$/,
    test: (v) => v.elementId != null && v.elementId.startsWith('rdt-theme-'),
    reason:
      "DataTableSuperDemo's fixture theme switch writes a <style id=\"rdt-theme-...\"> from test code; it is fixture code that never ships in any package.",
  },
  {
    id: 'lit-harness-reset',
    test: (v) => v.sample.startsWith('.dropdown-panel, .modal-backdrop { position: static') || v.sample.startsWith('.dropdown-panel, .modal-backdrop { posit'),
    reason:
      "host/entry.lit.ts applyShadowReset() prepends a <style> position-static override into every Lit shadow root so screenshots can clip; VR harness code that never ships.",
  },
  {
    id: 'rawtext-fixture',
    examples: /^RawTextParity$/,
    test: (v) => v.sample.startsWith('.rt-probe'),
    reason:
      "RawTextParityDemo carries a literal <style> element in its own template raw text (a parser parity fixture); it is the demo's markup, not component CSS delivery.",
  },
  {
    id: 'codemirror',
    examples: /^CodeMirror/,
    test: (v) => v.sample === '' || v.sample.includes('.\u037c'),
    reason:
      "CodeMirror's own style-mod creates a document-level <style> (an empty tag it fills through the CSSOM, whose rules are the .\u037c-prefixed theme and base styles). Under a strict CSP it is refused unless the page passes a CSP NONCE: set the wrapper's `cspNonce` prop (CodeMirror's `EditorView.cspNonce` facet). Engine-owned, not rozie code; specs/csp-nonce.spec.ts proves the prop reaches the element.",
  },
  {
    id: 'wavesurfer',
    examples: /^Waveform/,
    test: (v) => /^:host\s*\{\s*user-select:\s*none/.test(v.sample),
    reason:
      "wavesurfer.js injects a <style> into its own shadow root. Under a strict CSP it is refused unless the page passes a CSP NONCE: set the wrapper's `cspNonce` prop (wavesurfer's `cspNonce` option). Engine-owned, not rozie code; specs/csp-nonce.spec.ts proves the prop reaches the element.",
  },
];

/**
 * The id of the allowlist entry a violation matches for `example` (or null). specs/csp-nonce.spec.ts
 * uses it to assert that, with a nonce, NO refusal matches the CodeMirror / wavesurfer entries.
 */
export function allowlistId(v: CspViolation, example?: string): string | null {
  const hit = ALLOWLIST.find((a) => (a.examples == null || (example != null && a.examples.test(example))) && a.test(v));
  return hit ? hit.id : null;
}

/** The allowlist reasons, for the SUMMARY and for anyone reading a failure. */
export function allowlistReasons(): string[] {
  return ALLOWLIST.map((a) => `${a.examples ? `[${a.examples.source}] ` : ''}${a.reason}`);
}

/** True when the violation is a refused stylesheet (an element), not a style attribute. */
function isStylesheetDirective(v: CspViolation): boolean {
  return v.effectiveDirective === 'style-src-elem' || v.effectiveDirective === 'style-src';
}

/** True when the refused element carries one of the markers rozie's runtimes put on it. */
export function hasRozieMarker(v: CspViolation): boolean {
  return v.rozieStyle != null || v.rozieGlobalId != null;
}

/**
 * `example` is the host example the page was loaded for (allowlist entries can be scoped to it).
 *
 * - 'rozie'   a refused stylesheet owned by rozie: it carries a rozie marker, or its sample
 *             holds a rozie scoping selector (`[data-rozie-s-`, `[data-v-`) or `.rozie-`.
 * - 'allowed' matches the commented ALLOWLIST.
 * - 'attr'    a refused style ATTRIBUTE (style-src-attr): recorded, never failing.
 * - 'unknown' anything else (an engine's own style, a test fixture, ...): fails the sweep so
 *             it gets triaged into the allowlist with a reason, or reported as a scope question.
 */
export function classify(v: CspViolation, example?: string): CspClass {
  if (v.effectiveDirective === 'style-src-attr') return 'attr';
  if (ALLOWLIST.some((a) => (a.examples == null || (example != null && a.examples.test(example))) && a.test(v))) {
    return 'allowed';
  }
  if (isStylesheetDirective(v)) {
    if (
      hasRozieMarker(v) ||
      v.sample.includes('[data-rozie-s-') ||
      v.sample.includes('[data-v-') ||
      v.sample.includes('.rozie-')
    ) {
      return 'rozie';
    }
  }
  return 'unknown';
}

/** One-line description of a violation for a failure message. */
export function describeViolation(v: CspViolation): string {
  const marker =
    v.rozieStyle != null
      ? `data-rozie-style=${v.rozieStyle}`
      : v.rozieGlobalId != null
        ? `data-rozie-global-id=${v.rozieGlobalId}`
        : v.tiptapStyle != null
          ? `data-tiptap-style`
          : v.elementId != null
            ? `id=${v.elementId}`
            : `<${v.tag || '?'}>`;
  const sample = v.sample.replace(/\s+/g, ' ').slice(0, 80);
  return `${v.effectiveDirective} ${marker} sample="${sample}"`;
}
