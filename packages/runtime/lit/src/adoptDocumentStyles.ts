/**
 * adoptDocumentStyles — bridge the document's global stylesheets INTO a Lit
 * component's shadow root (Item 3, the engine-CSS shadow bridge).
 *
 * Engine-wrapper components (Cropper.js, MapLibre GL, FullCalendar, …) rely on
 * the engine's CSS being global (`import 'cropperjs/dist/cropper.css'`). That
 * stylesheet lands in the LIGHT DOM (document head, via the bundler) and styles
 * the engine's DOM on the 5 light-DOM targets, where the engine builds its
 * chrome as light-DOM siblings. On the **Lit** target the engine builds that
 * same chrome INSIDE the wrapper's shadow root, and global CSS does not cross a
 * shadow boundary — so the engine DOM renders unstyled.
 *
 * The Rozie Lit emitter generates a `adoptDocumentStyles(this)` call in
 * `firstUpdated()` whenever the `<rozie adopt-document-styles>` envelope
 * attribute is present. This helper clones every SAME-ORIGIN document
 * stylesheet into a constructable `CSSStyleSheet` and adds them to the host's
 * `shadowRoot.adoptedStyleSheets`, so the global engine CSS reaches the
 * shadow-rooted engine DOM. It is a no-op on the other 5 targets (the emitter
 * never calls it there — their engine DOM is in light DOM already).
 *
 * **Live, not a snapshot.** A stylesheet can reach the document after a host
 * mounted (a lazy chunk's CSS, a theme loaded on demand, an HMR update) or
 * leave it. So every adopting host is kept in a registry while it is connected,
 * and ONE shared `MutationObserver` on the document watches for `<style>` /
 * `<link rel="stylesheet">` additions, removals and changes; each change re-syncs
 * every registered host. A `<link>` is re-synced once it has loaded (its sheet
 * is empty until then). The observer exists only while at least one host is
 * registered: hosts register on connect and unregister on disconnect (through a
 * Lit reactive controller), and the last one out disconnects the observer and
 * drops any pending `<link>` load listeners, so nothing leaks.
 *
 * Why clone rather than share: a `<style>`/`<link>`-backed `CSSStyleSheet` is
 * NOT constructable and cannot be placed into `adoptedStyleSheets`, so its
 * rules are re-serialized into a fresh constructable sheet. One clone per
 * document sheet is shared by every host (a constructable sheet can be adopted
 * by any number of shadow roots); when the source's rules change the clone is
 * updated in place, so every host sees it at once.
 *
 * Adopted document sheets too (strict CSP). A page whose CSP has `style-src` without
 * `'unsafe-inline'` refuses runtime `<style>` elements, so rozie's runtimes
 * (`injectGlobalStyles`, runtime-solid) deliver their document-level CSS as constructable
 * sheets adopted into `document.adoptedStyleSheets`. Those are NOT listed in
 * `document.styleSheets`, so each sync also mirrors `document.adoptedStyleSheets`, adopted
 * into the shadow root BY REFERENCE (they are already constructable, no clone), after the
 * clones (the document's own cascade order: its own stylesheets, then its adopted ones).
 * Adopting into the document fires no mutation record, so `injectGlobalStyles` signals
 * through documentSheetsChanged.ts and a live registry re-syncs at once.
 *
 * Cross-origin stylesheets (e.g. a CDN `<link>`) throw on `.cssRules` access
 * (CORS) — they are skipped silently. The consumer's bundled engine CSS is
 * same-origin, so it is reachable. The clones sit AFTER the component's own
 * `static styles` (first adoption appends them), so document rules win on a
 * selector tie, matching the `adoptConsumerStyles` precedence convention; a
 * re-sync replaces the bridged block (clones, then the adopted document sheets)
 * where it already sits, so sheets adopted after it keep their precedence too.
 *
 * Idempotent: a reconnect / re-render re-syncs rather than piling up
 * duplicate sheets.
 *
 * @public — runtime API consumed by emitted Lit `.ts` files.
 */

import { onDocumentSheetsChanged } from './documentSheetsChanged.js';

interface AdoptDocumentStylesHost {
  shadowRoot: ShadowRoot | null;
  /** `Node.isConnected` — false when the first update runs after a disconnect. */
  isConnected?: boolean;
  /** Lit's `ReactiveElement.addController` — present on every emitted Lit host. */
  addController?: (controller: {
    hostConnected?: () => void;
    hostDisconnected?: () => void;
  }) => void;
}

/** The block of sheets (clones, then adopted document sheets) last placed in each shadow root, so a re-sync can tell it from the host's own sheets. */
const BLOCKS = new WeakMap<ShadowRoot, CSSStyleSheet[]>();
/** Document sheet → its shared constructable clone and the rule text it was built from. */
const CLONES = new WeakMap<CSSStyleSheet, { clone: CSSStyleSheet; text: string }>();
/** Hosts that already carry the registering controller. */
const CONTROLLED = new WeakSet<object>();
/** Connected adopting hosts. */
const LIVE_HOSTS = new Set<AdoptDocumentStylesHost>();

let observer: MutationObserver | null = null;
/** Unsubscribes from documentSheetsChanged while at least one host is registered. */
let offDocumentSheets: (() => void) | null = null;
/** `<link>` elements whose load we're waiting on, with the listener to remove. */
const pendingLinks = new Map<HTMLLinkElement, () => void>();

export function adoptDocumentStyles(host: AdoptDocumentStylesHost): void {
  // SSR / non-browser guard.
  /* v8 ignore next 2 -- SSR guard: happy-dom defines `document`, so this is
     unreachable under the vitest happy-dom env. */
  if (typeof document === 'undefined') return;

  const root = host.shadowRoot;
  if (!root) return;

  // Constructable-stylesheet support guard (Baseline since 2023; the Lit
  // targets require it for `static styles` anyway, so this is belt-and-braces).
  if (
    typeof CSSStyleSheet === 'undefined' ||
    typeof root.adoptedStyleSheets === 'undefined'
  ) {
    return;
  }

  if (!CONTROLLED.has(host) && typeof host.addController === 'function') {
    CONTROLLED.add(host);
    // Lit calls hostConnected at once when the host is already connected (the
    // usual case: this runs from firstUpdated), and on every reconnect after.
    host.addController({
      hostConnected: () => register(host),
      hostDisconnected: () => unregister(host),
    });
  }
  // Lit runs a pending first update even after the host was disconnected, and
  // addController only calls hostConnected on a connected host. Registering a
  // disconnected host here would keep it (and the observer) alive forever with
  // no hostDisconnected to come; the controller registers it on reconnect.
  if (host.isConnected === false) return;
  register(host);
}

function register(host: AdoptDocumentStylesHost): void {
  LIVE_HOSTS.add(host);
  syncHost(host, bridgedSheets());
  if (offDocumentSheets === null) offDocumentSheets = onDocumentSheetsChanged(syncAll);
  if (observer === null && typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(onMutations);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['href', 'rel', 'media', 'disabled'],
    });
    watchPendingLinks();
  }
}

function unregister(host: AdoptDocumentStylesHost): void {
  LIVE_HOSTS.delete(host);
  if (LIVE_HOSTS.size > 0) return;
  observer?.disconnect();
  observer = null;
  offDocumentSheets?.();
  offDocumentSheets = null;
  for (const off of pendingLinks.values()) off();
  pendingLinks.clear();
}

function isStyleNode(node: Node | null): boolean {
  if (node === null || node.nodeType !== 1) return false;
  const tag = (node as Element).tagName;
  return tag === 'STYLE' || (tag === 'LINK' && /\bstylesheet\b/i.test((node as HTMLLinkElement).rel));
}

function onMutations(records: MutationRecord[]): void {
  let relevant = false;
  for (const r of records) {
    if (r.type === 'childList') {
      for (const n of Array.from(r.addedNodes)) if (isStyleNode(n)) relevant = true;
      for (const n of Array.from(r.removedNodes)) if (isStyleNode(n)) relevant = true;
      if (isStyleNode(r.target)) relevant = true; // a <style>'s text node replaced
    } else if (r.type === 'characterData') {
      if (isStyleNode(r.target.parentNode)) relevant = true;
    } else if (r.type === 'attributes') {
      if (r.target.nodeType === 1 && ((r.target as Element).tagName === 'LINK' || (r.target as Element).tagName === 'STYLE')) {
        relevant = true;
      }
    }
  }
  if (!relevant) return;
  watchPendingLinks();
  syncAll();
}

/** Re-sync once each not-yet-loaded stylesheet `<link>` loads (or fails). */
function watchPendingLinks(): void {
  for (const link of Array.from(document.querySelectorAll<HTMLLinkElement>('link'))) {
    if (!/\bstylesheet\b/i.test(link.rel) || pendingLinks.has(link)) continue;
    if (link.sheet !== null && linkSheetLoaded(link)) continue;
    const done = (): void => {
      off();
      if (observer !== null) syncAll();
    };
    const off = (): void => {
      link.removeEventListener('load', done);
      link.removeEventListener('error', done);
      pendingLinks.delete(link);
    };
    link.addEventListener('load', done);
    link.addEventListener('error', done);
    pendingLinks.set(link, off);
  }
}

/** A `<link>`'s sheet object can exist before its rules have arrived; treat an empty readable sheet as not loaded yet. */
function linkSheetLoaded(link: HTMLLinkElement): boolean {
  try {
    return (link.sheet?.cssRules.length ?? 0) > 0;
  } catch {
    return true; // cross-origin — loaded, just unreadable (skipped anyway)
  }
}

function syncAll(): void {
  const block = bridgedSheets();
  for (const host of LIVE_HOSTS) syncHost(host, block);
}

/**
 * What every adopting host's bridged block holds: one shared clone per readable document sheet,
 * in document order, then the sheets the document itself adopted (by reference).
 */
function bridgedSheets(): CSSStyleSheet[] {
  const out = documentClones();
  const adoptedByDocument = (document as unknown as { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets;
  if (adoptedByDocument !== undefined) {
    for (const sheet of adoptedByDocument) if (!out.includes(sheet)) out.push(sheet);
  }
  return out;
}

/** One shared constructable clone per readable document sheet, in document order. */
function documentClones(): CSSStyleSheet[] {
  const out: CSSStyleSheet[] = [];
  // A disabled sheet doesn't apply to the document, so it mustn't apply in the
  // shadow root either. A `<link disabled>` is matched through the element as
  // well as the sheet's own flag, and the observer re-syncs when that attribute
  // toggles. (Setting `sheet.disabled` from script fires no mutation; it is
  // picked up at the next re-sync.)
  const disabledLinkSheets = new Set<CSSStyleSheet>();
  for (const link of Array.from(document.querySelectorAll<HTMLLinkElement>('link[disabled]'))) {
    if (link.sheet) disabledLinkSheets.add(link.sheet);
  }
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.disabled || disabledLinkSheets.has(sheet)) continue;
    let rules: CSSRuleList;
    try {
      // Cross-origin sheets throw here (CORS) — skip them.
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    let cssText = '';
    for (const rule of Array.from(rules)) {
      // `@import` rules cannot be re-inserted via replaceSync and would throw;
      // skip them (the imported sheet appears as its own entry in
      // document.styleSheets and is cloned on its own).
      if (typeof CSSImportRule !== 'undefined' && rule instanceof CSSImportRule) {
        continue;
      }
      cssText += rule.cssText + '\n';
    }
    if (cssText.length === 0) continue;
    const cached = CLONES.get(sheet);
    if (cached !== undefined) {
      if (cached.text !== cssText) {
        try {
          cached.clone.replaceSync(cssText);
          cached.text = cssText;
        } catch {
          // Keep the last good clone rather than drop the sheet.
        }
      }
      out.push(cached.clone);
      continue;
    }
    try {
      const clone = new CSSStyleSheet();
      clone.replaceSync(cssText);
      CLONES.set(sheet, { clone, text: cssText });
      out.push(clone);
    } catch {
      // A non-serialisable rule slipped through — skip this sheet rather than
      // abort the whole bridge.
      continue;
    }
  }
  return out;
}

/**
 * Make the host's bridged block equal `block`: replace it where it sits, or append it after the
 * host's own sheets on first adoption. The block is tracked per shadow root, so a re-sync
 * replaces exactly the sheets this module placed and the host's own sheets keep their positions.
 */
function syncHost(host: AdoptDocumentStylesHost, block: CSSStyleSheet[]): void {
  const root = host.shadowRoot;
  if (!root) return;
  const current = root.adoptedStyleSheets;
  const previous = new Set(BLOCKS.get(root) ?? []);
  const at = current.findIndex((s) => previous.has(s));
  const others = current.filter((s) => !previous.has(s));
  const insertAt = at === -1 ? others.length : current.slice(0, at).filter((s) => !previous.has(s)).length;
  const next = [...others.slice(0, insertAt), ...block, ...others.slice(insertAt)];
  BLOCKS.set(root, block);
  if (next.length === current.length && next.every((s, i) => s === current[i])) return;
  root.adoptedStyleSheets = next;
}

/** Test seam: whether the shared observer is live, and how many hosts / pending links it holds. */
export function __adoptDocumentStylesState(): { observing: boolean; hosts: number; pendingLinks: number } {
  return { observing: observer !== null, hosts: LIVE_HOSTS.size, pendingLinks: pendingLinks.size };
}
