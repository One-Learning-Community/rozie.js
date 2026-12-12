// @vitest-environment happy-dom
/**
 * `rozieIndeterminate` — the ref callback the React emitter puts on `<input :indeterminate="x">`
 * (fix round 1, F13; tests fix round 2, G7). It sets the DOM property and forwards the element's
 * own ref, function or object, including the `null` React passes on detach.
 */
import { describe, expect, it, vi } from 'vitest';
import { rozieIndeterminate } from '../rozieIndeterminate.js';

function checkbox(): HTMLInputElement {
  const el = document.createElement('input');
  el.type = 'checkbox';
  return el;
}

describe('rozieIndeterminate', () => {
  it('sets and clears the indeterminate property', () => {
    const el = checkbox();
    rozieIndeterminate(true)(el);
    expect(el.indeterminate).toBe(true);
    rozieIndeterminate(false)(el);
    expect(el.indeterminate).toBe(false);
    rozieIndeterminate(1)(el);
    expect(el.indeterminate).toBe(true);
  });

  it('forwards to a function ref, null on detach', () => {
    const el = checkbox();
    const fwd = vi.fn();
    const cb = rozieIndeterminate(true, fwd);
    cb(el);
    cb(null);
    expect(fwd.mock.calls).toEqual([[el], [null]]);
  });

  it('a forwarded callback ref that returns a cleanup gets the cleanup on detach, not null (React 19)', () => {
    const el = checkbox();
    const cleanup = vi.fn();
    const fwd = vi.fn((_el: HTMLInputElement | null) => cleanup);
    const cb = rozieIndeterminate(true, fwd);
    cb(el);
    cb(null);
    expect(fwd.mock.calls).toEqual([[el]]);
    expect(cleanup).toHaveBeenCalledTimes(1);
    // Detaching again does not run the cleanup twice.
    cb(null);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('forwards to an object ref, null on detach', () => {
    const el = checkbox();
    const fwd = { current: null as HTMLInputElement | null };
    const cb = rozieIndeterminate(true, fwd);
    cb(el);
    expect(fwd.current).toBe(el);
    cb(null);
    expect(fwd.current).toBe(null);
  });

  it('does nothing on detach without a forward ref', () => {
    expect(() => rozieIndeterminate(true)(null)).not.toThrow();
  });
});
