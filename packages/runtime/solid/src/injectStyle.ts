/**
 * injectStyle — Solid runtime helpers for per-component style injection.
 *
 * Two modes. The compiler picks one per component (`solid: { styleTarget }`,
 * default `'head'`); a build never mixes them for one component.
 *
 * HEAD MODE — `__rozieInjectStyle(key, css)`
 *
 * Why this exists. Solid has no CSS Modules pipeline analogous to Vite's
 * React CSS Modules, so Rozie's pre-pre-Phase-16 Solid emitter inlined each
 * component's scoped CSS as a sibling `<style>` JSX element in the rendered
 * tree. That worked for the in-isolation case but broke same-specificity
 * cascade when a consumer composed a wrapper: the wrapper's `<style>` got
 * rendered AFTER the consumer's `<style>` (one wrapper `<style>` per
 * wrapper INSTANCE, all positioned as children of the consumer's container),
 * so source-order made the wrapper's same-specificity rules win — wiping
 * the consumer's `.extra-variant { font-weight: 600 }` overrides in the
 * `ThemedButtonConsumer · solid` matrix VR cell (a `.btn { font: inherit }`
 * shorthand from the wrapper reset font-weight back to "normal").
 *
 * Fix. Hoist each component's CSS to the document ONCE per component (via
 * this helper), called as a module-top side effect when the emitted Solid
 * component module is first imported. Wrapper modules are imported BEFORE
 * consumer modules (consumer's `import X from '...'` resolves wrapper first),
 * so wrapper styles land first and consumer styles second — restoring the
 * source-order cascade the other five targets achieve via their respective
 * per-framework style pipelines (Vue `<style scoped>`, React CSS Modules,
 * Svelte `:global { }`, Angular `ViewEncapsulation.Emulated`, Lit
 * `static styles = css\`\``).
 *
 * Document sheets, not `<style>` elements (strict CSP). A page whose CSP has
 * `style-src` without `'unsafe-inline'` refuses every `<style>` element a script
 * creates, which used to leave every Solid component unstyled. Every
 * document-level stylesheet this module delivers (head mode, root mode's
 * light-DOM sink and its `:global` sink) is therefore a constructable
 * `CSSStyleSheet` adopted into `document.adoptedStyleSheets`; constructable
 * sheets and the CSSOM are not governed by `style-src`, so no nonce is needed.
 * A `<style data-rozie-style="<key>">` in document.head is only the FALLBACK,
 * where constructable stylesheets are unavailable on the document or adoption
 * throws (then CSP is whatever the page allows, as before).
 *
 * Cascade note. Adopted sheets apply after the document's own stylesheets
 * (`<link>`/`<style>` in document order), which matches the production order
 * the head elements had: they were appended after the page's own links. Among
 * the rozie sheets the order is the registration order below.
 *
 * Cache. A module-scoped `Map<key, sheet>` deduplicates by the caller-supplied
 * key (typically the per-component scope hash). HMR-safe: when an
 * already-injected key receives different CSS text, the existing sheet is
 * rewritten in place (`replaceSync`) rather than a second one being adopted —
 * so Vite HMR style edits propagate immediately.
 *
 * Head mode styles nothing inside a shadow root (the page's stylesheets do not
 * reach into it) and leaks every rule onto the host page.
 *
 * ROOT MODE — `__rozieRegisterStyle(...)` + `__rozieStyleSink(key)`
 *
 * For Solid components rendered inside a shadow root (web components, widgets).
 * The compiler splits a component's CSS in three parts and emits, at module top,
 * `__rozieRegisterStyle(key, local, document, engine)`:
 *
 *   - `local`    — the scoped rules, then the `@portal` rules.
 *   - `document` — the flat `:root { }` rules.
 *   - `engine`   — the nested `:root { .sel { } }` engine rules.
 *
 * and, in the component body, `const __rozieStyle = __rozieStyleSink(key)`. Each
 * anchor element (the template's outermost HTML elements, `r-portal` elements,
 * slot-fill content) calls `__rozieStyle(el)` from its `ref`. Once the component
 * has mounted, the sink asks each anchor for `getRootNode()` and routes the CSS:
 *
 *   - Shadow root: one shared constructable `CSSStyleSheet` per component
 *     (`local + engine`) is adopted into the root, once per root. Without
 *     constructable stylesheets, or when adoption throws, a deduped
 *     `<style data-rozie-style="<key>">` inside the shadow root takes its place.
 *     A flat `:root { }` rule can never match inside a shadow tree, but custom
 *     properties inherit into it, so `document + engine` goes to the document
 *     as its own sheet (`<key>:global`). Engine rules therefore land in BOTH
 *     sinks (the dual sink Lit ships). Scoped and `@portal` rules never reach
 *     the document from a shadow-root mount.
 *   - Light DOM or a detached tree: one document sheet holding the full text, as
 *     head mode does.
 *
 * Ordering. Registration order is module-load order, and wrapper modules load
 * before their consumers, so it is the cascade order head mode gets. Head-mode
 * keys take their slot from the same counter at their first call, so head and root
 * mode share one cascade order. Every sink positions by it: an adopted sheet
 * (document or shadow root) is inserted before the first sheet with a greater
 * registration order (foreign sheets carry none and never move), a fallback
 * `<style>` before the first rozie `<style>` with a greater order. A wrapper
 * therefore stays ahead of its consumer however mounting interleaves.
 *
 * Timing. The sink's own `onMount` is created at the top of the component body,
 * before the author's hooks, and Solid runs user effects in creation order. So a
 * component's styles are attached before its own `$onMount`. An anchor created
 * after mount (a later `r-if` / `r-for` branch) attaches through an `onMount`
 * registered under the branch's owner, which runs after Solid inserted the branch.
 *
 * HMR. Re-running `__rozieRegisterStyle` for a known key keeps its order and
 * rewrites the shared sheet, the document sheets and any fallback element in place
 * (`replaceSync` / `textContent`).
 *
 * SSR. `typeof document === 'undefined'` is a no-op in `__rozieInjectStyle` and
 * `__rozieStyleSink`; `__rozieRegisterStyle` touches no DOM at all. Rozie's v1
 * Solid scope is client-side rendering; SSR will need its own server-side style
 * stream mechanism (Solid Start uses `useAssets()`) when added later.
 *
 * Safety. CSS is compile-time author text and is only ever written through
 * `replaceSync` and `textContent`, never `innerHTML`.
 *
 * @public
 */
import { onMount } from 'solid-js';

/** Fallback `<style>` elements in document.head, by id (only where document adoption is unavailable). */
const __ROZIE_INJECTED = new Map<string, HTMLStyleElement>();
/** Document-adopted sheets by id, with the CSS text each was last written with. */
const __ROZIE_DOC_SHEETS = new Map<string, { sheet: CSSStyleSheet; css: string }>();
/** Registration order of every head-mode key, from the shared counter, taken at its first call. */
const __ROZIE_HEAD_ORDER = new Map<string, number>();

export function __rozieInjectStyle(key: string, css: string): void {
  if (typeof document === 'undefined') return;
  let order = __ROZIE_HEAD_ORDER.get(key);
  if (order === undefined) {
    // A root-mode key keeps the slot its registration gave it; a head-mode key takes the next one.
    order = __ROZIE_REGISTRY.get(key)?.order ?? ++__rozieNextOrder;
    __ROZIE_HEAD_ORDER.set(key, order);
  }
  ensureDocumentStyle(key, css, order);
}

// ---------------------------------------------------------------------------------------------
// ROOT MODE
// ---------------------------------------------------------------------------------------------

interface RegisteredStyle {
  /** Module-load registration order — the cascade order head mode gets for free. */
  order: number;
  localCss: string;
  documentCss: string;
  engineCss: string;
  /** Shared constructable sheet (`local + engine`), created at the first shadow-root attach. */
  sheet?: CSSStyleSheet;
}

const __ROZIE_REGISTRY = new Map<string, RegisteredStyle>();
const __ROZIE_SHEET_ORDER = new WeakMap<CSSStyleSheet, number>();
const __ROZIE_ELEMENT_ORDER = new WeakMap<Element, number>();
let __rozieNextOrder = 0;

const joinCss = (...parts: string[]): string => parts.filter((p) => p.length > 0).join('\n');
const sheetCss = (e: RegisteredStyle): string => joinCss(e.localCss, e.engineCss);
const globalCss = (e: RegisteredStyle): string => joinCss(e.documentCss, e.engineCss);
const fullCss = (e: RegisteredStyle): string => joinCss(e.localCss, e.documentCss, e.engineCss);

/**
 * Record a component's CSS parts at module load. No DOM access (SSR-safe). A repeat call for
 * the same key (HMR re-execution) keeps the registration order and refreshes the stored text,
 * the shared sheet and any head element already created for the key.
 */
export function __rozieRegisterStyle(
  key: string,
  localCss: string,
  documentCss: string,
  engineCss: string,
): void {
  let entry = __ROZIE_REGISTRY.get(key);
  if (entry) {
    entry.localCss = localCss;
    entry.documentCss = documentCss;
    entry.engineCss = engineCss;
  } else {
    entry = { order: ++__rozieNextOrder, localCss, documentCss, engineCss };
    __ROZIE_REGISTRY.set(key, entry);
  }
  if (entry.sheet) entry.sheet.replaceSync(sheetCss(entry));
  refreshDocumentStyle(key, fullCss(entry));
  refreshDocumentStyle(`${key}:global`, globalCss(entry));
}

/**
 * Constructable stylesheets are usable on `target` (a shadow root or the document): the
 * constructor and `replaceSync` exist and the target has an `adoptedStyleSheets` property
 * (older engines and some DOM shims lack them).
 */
function canAdopt(target: ShadowRoot | Document): boolean {
  return (
    typeof CSSStyleSheet === 'function' &&
    typeof CSSStyleSheet.prototype.replaceSync === 'function' &&
    'adoptedStyleSheets' in target
  );
}

/** Put `sheet` into `target.adoptedStyleSheets` at its registration-order slot (a no-op if present). */
function placeSheet(target: ShadowRoot | Document, sheet: CSSStyleSheet, order: number): void {
  const current = target.adoptedStyleSheets;
  if (current.includes(sheet)) return;
  const next = [...current];
  const at = next.findIndex((s) => {
    const o = __ROZIE_SHEET_ORDER.get(s);
    return o !== undefined && o > order;
  });
  if (at < 0) next.push(sheet);
  else next.splice(at, 0, sheet);
  target.adoptedStyleSheets = next;
}

/**
 * Deliver `css` to the document under `id`, at its registration-order slot: a constructable sheet
 * adopted into `document.adoptedStyleSheets` (strict-CSP safe), or, where that is unavailable or
 * throws, a `<style data-rozie-style=id>` in document.head. Repeat calls rewrite in place.
 */
function ensureDocumentStyle(id: string, css: string, order: number): void {
  const known = __ROZIE_DOC_SHEETS.get(id);
  if (known) {
    try {
      if (known.css !== css) {
        known.sheet.replaceSync(css);
        known.css = css;
      }
      placeSheet(document, known.sheet, order); // heals a sheet something removed
      return;
    } catch {
      // fall through to the element path below
    }
  }
  const cached = __ROZIE_INJECTED.get(id);
  if (!cached && canAdopt(document)) {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      __ROZIE_SHEET_ORDER.set(sheet, order);
      placeSheet(document, sheet, order);
      __ROZIE_DOC_SHEETS.set(id, { sheet, css });
      return;
    } catch {
      // adoption refused: use a <style> element instead
    }
  }
  ensureHeadStyle(id, css, order);
}

/** HMR: rewrite the sheet or fallback element an id already has; nothing is created. */
function refreshDocumentStyle(id: string, css: string): void {
  const known = __ROZIE_DOC_SHEETS.get(id);
  if (known) {
    if (known.css !== css) {
      try {
        known.sheet.replaceSync(css);
        known.css = css;
      } catch {
        // keep the last good sheet
      }
    }
    return;
  }
  const el = __ROZIE_INJECTED.get(id);
  if (el && el.textContent !== css) el.textContent = css;
}

/** Fallback: create or refresh the `<style data-rozie-style=id>` in document.head, at its registration-order slot. */
function ensureHeadStyle(id: string, css: string, order: number): void {
  const cached = __ROZIE_INJECTED.get(id);
  if (cached && cached.isConnected) {
    if (cached.textContent !== css) cached.textContent = css;
    return;
  }
  const el = cached ?? document.createElement('style');
  if (!cached) el.setAttribute('data-rozie-style', id);
  el.textContent = css;
  __ROZIE_ELEMENT_ORDER.set(el, order);
  let before: Element | null = null;
  for (const other of document.head.querySelectorAll('style[data-rozie-style]')) {
    const o = __ROZIE_ELEMENT_ORDER.get(other);
    if (o !== undefined && o > order) {
      before = other;
      break;
    }
  }
  document.head.insertBefore(el, before);
  __ROZIE_INJECTED.set(id, el);
}

/** `nodeType === 11` plus a `host` property, rather than `instanceof`, so other realms work. */
function isShadowRoot(node: Node): node is ShadowRoot {
  return node.nodeType === 11 && 'host' in node;
}

function adoptSheet(entry: RegisteredStyle, root: ShadowRoot): void {
  let sheet = entry.sheet;
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(sheetCss(entry));
    entry.sheet = sheet;
    __ROZIE_SHEET_ORDER.set(sheet, entry.order);
  }
  placeSheet(root, sheet, entry.order);
}

/** Adopt, reporting failure instead of throwing (a sheet built in another document is refused). */
function tryAdopt(entry: RegisteredStyle, root: ShadowRoot): boolean {
  try {
    adoptSheet(entry, root);
    return true;
  } catch {
    return false;
  }
}

/**
 * No constructable stylesheets (or adoption was refused): one deduped
 * `<style data-rozie-style="<key>">` inside the shadow root, positioned by registration order
 * like the adopted sheets. The lookup compares `getAttribute` values rather than building a
 * selector from the key. Dedupe by presence also heals a style that Solid's container
 * reconciliation removed: the next attach re-inserts it. After an HMR re-register the text is
 * refreshed on the next attach (the fallback elements are not tracked globally).
 */
function fallbackStyle(entry: RegisteredStyle, key: string, root: ShadowRoot): void {
  const css = sheetCss(entry);
  let before: Element | null = null;
  for (const other of root.querySelectorAll('style[data-rozie-style]')) {
    if (other.getAttribute('data-rozie-style') === key) {
      if (other.textContent !== css) other.textContent = css;
      return;
    }
    const o = __ROZIE_ELEMENT_ORDER.get(other);
    if (before === null && o !== undefined && o > entry.order) before = other;
  }
  const el = document.createElement('style');
  el.setAttribute('data-rozie-style', key);
  el.textContent = css;
  __ROZIE_ELEMENT_ORDER.set(el, entry.order);
  root.insertBefore(el, before);
}

function attachStyle(key: string, el: Element): void {
  const entry = __ROZIE_REGISTRY.get(key);
  if (!entry) return;
  const root = el.getRootNode();
  if (isShadowRoot(root)) {
    if (!canAdopt(root) || !tryAdopt(entry, root)) fallbackStyle(entry, key, root);
    const global = globalCss(entry);
    if (global.length > 0) ensureDocumentStyle(`${key}:global`, global, entry.order);
  } else {
    ensureDocumentStyle(key, fullCss(entry), entry.order);
  }
}

/**
 * Per-instance style sink. Call it once at the top of the component body, before the author's
 * hooks; pass the returned function each anchor element from its `ref`. Anchors seen before the
 * component mounted are flushed by the sink's own `onMount`; later anchors attach through an
 * `onMount` registered under the caller's owner.
 */
export function __rozieStyleSink(key: string): (el: Element) => void {
  if (typeof document === 'undefined') return () => {};
  const pending: Element[] = [];
  let mounted = false;
  onMount(() => {
    mounted = true;
    for (const el of pending.splice(0)) attachStyle(key, el);
  });
  return (el: Element): void => {
    if (!mounted) pending.push(el);
    else onMount(() => attachStyle(key, el));
  };
}
