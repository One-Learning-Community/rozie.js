/**
 * `<input :indeterminate="expr">` on React (fix round 1, F13). React has no `indeterminate` prop:
 * JSX `indeterminate={x}` sets nothing, and the checkbox never showed the mixed state. The
 * emitter writes `ref={rozieIndeterminate(expr, forward)}` instead: the ref callback sets the
 * DOM property, and since the callback is a new function on every render React calls it again
 * after each render, so the property follows `expr` (a click, which clears `indeterminate`
 * natively, is overridden on the next render that still holds `true`). The element's own ref —
 * the author's `ref`, a bound `:ref`, or the native-listener ref — is forwarded, since an element
 * takes a single `ref`.
 */
import type { RozieForwardRef } from './rozieNativeListeners.js';

export function rozieIndeterminate<T extends HTMLInputElement = HTMLInputElement>(
  value: unknown,
  forward?: RozieForwardRef<T>,
): (el: T | null) => void {
  return (el: T | null): void => {
    if (el !== null) el.indeterminate = !!value;
    if (typeof forward === 'function') forward(el);
    else if (forward) forward.current = el;
  };
}
