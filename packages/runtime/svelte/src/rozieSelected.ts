/**
 * `rozieSelected` — `<option :selected="expr">` on Svelte (fix round 1, F12).
 *
 * Svelte 5 writes `selected={x}` on an `<option>` as the ATTRIBUTE, which is only the default
 * selection: once the user has picked another option, the option no longer follows `x`. The
 * emitter writes `use:rozieSelected={x}` instead; this action sets the `selected` PROPERTY on
 * mount and whenever `x` changes, as Vue's `:selected` and Lit's `.selected` do.
 *
 * @public — runtime API consumed by emitted components.
 */
export function rozieSelected(
  node: HTMLOptionElement,
  value: unknown,
): { update: (value: unknown) => void } {
  node.selected = !!value;
  return {
    update(next: unknown) {
      node.selected = !!next;
    },
  };
}
