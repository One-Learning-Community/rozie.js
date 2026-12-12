// @vitest-environment happy-dom
/**
 * `rozieSelected` — the action the Svelte emitter puts on `<option :selected="x">` (fix round 1,
 * F12; tests fix round 2, G7). It sets the `selected` PROPERTY, so the option follows `x` even
 * after the user picked another option (the attribute is only the default selection).
 */
import { describe, expect, it } from 'vitest';
import { rozieSelected } from '../rozieSelected.js';

function select(): { sel: HTMLSelectElement; a: HTMLOptionElement; b: HTMLOptionElement } {
  const sel = document.createElement('select');
  const a = document.createElement('option');
  a.value = 'a';
  const b = document.createElement('option');
  b.value = 'b';
  sel.append(a, b);
  return { sel, a, b };
}

describe('rozieSelected', () => {
  it('sets the selected property on mount', () => {
    const { sel, b } = select();
    rozieSelected(b, true);
    expect(b.selected).toBe(true);
    expect(sel.value).toBe('b');
  });

  it('follows the value on update, also after the user picked another option', () => {
    const { sel, a, b } = select();
    const action = rozieSelected(b, false);
    expect(b.selected).toBe(false);
    a.selected = true; // the user's pick
    action.update(true);
    expect(b.selected).toBe(true);
    expect(sel.value).toBe('b');
    action.update(0);
    expect(b.selected).toBe(false);
  });

  it('never writes the selected attribute', () => {
    const { sel, b } = select();
    rozieSelected(b, true).update(false);
    expect(b.hasAttribute('selected')).toBe(false);
  });
});
