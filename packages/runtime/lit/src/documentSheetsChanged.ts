/**
 * documentSheetsChanged — a tiny in-process signal between `injectGlobalStyles` (which adopts a
 * constructable sheet into `document.adoptedStyleSheets`) and `adoptDocumentStyles` (which mirrors
 * the document's sheets into adopting shadow roots).
 *
 * Why a signal. Adopting a sheet into the document fires no DOM mutation record, so the
 * `MutationObserver` `adoptDocumentStyles` uses for `<style>` / `<link>` changes never sees it.
 * `injectGlobalStyles` calls `notifyDocumentSheetsChanged()` after adopting, and a live
 * `adoptDocumentStyles` registry re-syncs its hosts at once. It is a separate module so a bundle
 * that only calls `injectGlobalStyles` does not pull the bridge in, and not exported from the
 * package index.
 */

const listeners = new Set<() => void>();

/** Subscribe; returns the unsubscribe function. */
export function onDocumentSheetsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Tell every subscriber that `document.adoptedStyleSheets` changed. */
export function notifyDocumentSheetsChanged(): void {
  for (const listener of Array.from(listeners)) listener();
}
