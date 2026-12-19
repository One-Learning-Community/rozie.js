/**
 * injectGlobalStyles — D-LIT-15 idempotent global-styles injection for
 * `@rozie/runtime-lit`.
 *
 * Lit components live inside a shadow root, so `<style>` blocks in
 * `static styles = css\`...\`` are scoped automatically. The `:root { ... }`
 * escape hatch in Rozie's `<style>` block needs to land in the LIGHT DOM —
 * the document — so that CSS custom properties (e.g.
 * `--rozie-modal-z: 9999`) reach `document.documentElement`, and so that the
 * engine rules of a component that portals its content out of its shadow root
 * (a command palette, a modal) still match it.
 *
 * The Rozie Lit emitter generates module-level calls like
 * `injectGlobalStyles('rozie-modal-global', ':root { ... }')` which run once
 * per module load. The `id` parameter is a stable per-component string;
 * subsequent calls with the same id are silently no-ops (idempotent; the first
 * call's CSS wins).
 *
 * Constructable stylesheets, not `<style>` elements (strict CSP). A page whose
 * CSP has `style-src` without `'unsafe-inline'` refuses every `<style>` element
 * a script creates, which used to leave a portalled Lit component unstyled. Where
 * constructable stylesheets are available the CSS is therefore delivered as ONE
 * `CSSStyleSheet` per id (`replaceSync`), adopted into `document.adoptedStyleSheets`
 * at the end, after the rozie global sheets adopted before it (first-call order); no
 * sheet already adopted moves. Constructable sheets are not governed by `style-src`, so no
 * nonce is needed. A `<style data-rozie-global-id>` appended to document.head is
 * only the FALLBACK, where constructable stylesheets are unavailable or adoption
 * throws.
 *
 * Adopting into the document fires no mutation record, so this function signals
 * `adoptDocumentStyles` (see documentSheetsChanged.ts), which mirrors
 * `document.adoptedStyleSheets` into adopting shadow roots and re-syncs at once.
 *
 * Idempotency: the id -> sheet map is module state, so a repeat call (a Vite HMR
 * boundary crossing, a test re-import) adds nothing. The fallback marks its
 * element with `data-rozie-global-id` and checks for the marker the same way.
 *
 * Safety. CSS is compile-time author text and is only ever written through
 * `replaceSync` and `textContent`, never `innerHTML`.
 *
 * @public — runtime API consumed by emitted Lit `.ts` files.
 */
import { notifyDocumentSheetsChanged } from './documentSheetsChanged.js';

const STYLE_MARKER_ATTR = 'data-rozie-global-id';

/** Sheets this module adopted into the document, by id, in first-call order. */
const ADOPTED = new Map<string, CSSStyleSheet>();

/** Constructable stylesheets usable on the document (older engines and some DOM shims lack them). */
function canAdoptIntoDocument(): boolean {
  return (
    typeof CSSStyleSheet === 'function' &&
    typeof CSSStyleSheet.prototype.replaceSync === 'function' &&
    'adoptedStyleSheets' in document
  );
}

/** Adopt `css` for `id`; false when adoption is unavailable or refused (nothing is left behind). */
function adoptSheet(id: string, css: string): boolean {
  if (!canAdoptIntoDocument()) return false;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    // Append: after every rozie global sheet adopted before it (so the first-call order is the
    // cascade order) and after whatever else the document adopted, none of which moves.
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    ADOPTED.set(id, sheet);
    return true;
  } catch {
    return false;
  }
}

export function injectGlobalStyles(id: string, css: string): void {
  // SSR / non-browser guard: silently no-op if `document` isn't defined
  // (e.g., the module loads in a Node test runner without happy-dom).
  /* v8 ignore next 2 -- SSR guard: happy-dom always defines `document`, so the
     non-browser early-return is unreachable under the vitest happy-dom env. */
  if (typeof document === 'undefined') return;

  // Already adopted for this id: preserve idempotency, do not re-inject.
  if (ADOPTED.has(id)) return;

  // WR-02 fix: use CSS.escape() instead of manual quote-only escaping so
  // CSS-syntactic characters (], \, etc.) in `id` don't break querySelector.
  // CSS.escape is available in all target browsers (Baseline since 2016).
  const existing = document.head.querySelector(
    `style[${STYLE_MARKER_ATTR}="${CSS.escape(id)}"]`,
  );
  if (existing !== null) {
    // Already injected as a fallback element — preserve idempotency, do not re-inject.
    return;
  }

  if (adoptSheet(id, css)) {
    notifyDocumentSheetsChanged();
    return;
  }

  const styleEl = document.createElement('style');
  styleEl.setAttribute(STYLE_MARKER_ATTR, id);
  styleEl.textContent = css;
  document.head.appendChild(styleEl);
}
