/**
 * inject-alias-rebind.test.tsx — Quick 261205-m0z (D-04) behavioural proof.
 *
 * Mounts the checked-in `InjectAliasRebindProvider` / `InjectAliasRebindConsumer`
 * compiled.tsx (real emitter output — see their headers for the `.rozie` source).
 * The provider `$provide`s `{ get id() { return $props.id } }`; the nested consumer
 * `$inject`s it TWICE — once read directly, once through the module-scope null-let
 * alias (`let alias = null; alias = injected`, the maplibre `<Layer>` idiom) — has a
 * `useCallback`-wrapped helper over each, and a lazy `$watch` over each helper that
 * records the last value it saw.
 *
 * Pre-fix the helpers lower to `useCallback(..., [props.source])`: the injected binding
 * (or its hoisted alias ref) is not a dependency, so when the provider re-renders with a
 * new `id` the helper identity — and so the watch effect's deps — never change and the
 * watch never re-runs, leaving the consumer on a stale value. Post-fix both reads are
 * tracked, so both watches see the new value.
 *
 * Static imports only (see mount-computed-live.test.tsx).
 */
import { StrictMode } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import InjectAliasRebindProvider from './integration/InjectAliasRebindProvider.compiled.js';
import InjectAliasRebindConsumer from './integration/InjectAliasRebindConsumer.compiled.js';

afterEach(() => {
  cleanup();
});

function Harness({ id, source }: { id: string; source?: string }) {
  return (
    <InjectAliasRebindProvider id={id}>
      <InjectAliasRebindConsumer source={source} />
    </InjectAliasRebindProvider>
  );
}

describe('InjectAliasRebindProbe (React) — Quick 261205-m0z D-04', () => {
  it('reads the injected id at mount through both the direct and the alias helper', () => {
    const { getByTestId } = render(<Harness id="a" />);
    expect(getByTestId('mount').textContent).toBe('a|a');
    // lazy watches never fire at mount
    expect(getByTestId('direct').textContent).toBe('');
    expect(getByTestId('alias').textContent).toBe('');
  });

  it('a DIRECT read of the injected binding: the watch sees the provider\'s new id', () => {
    const { getByTestId, rerender } = render(<Harness id="a" />);
    rerender(<Harness id="b" />);
    expect(getByTestId('direct').textContent).toBe('b');
  });

  it('an ALIASED read (module-let null-alias): the watch sees the provider\'s new id', () => {
    const { getByTestId, rerender } = render(<Harness id="a" />);
    rerender(<Harness id="b" />);
    expect(getByTestId('alias').textContent).toBe('b');
  });

  it('an explicit consumer prop still wins over the injected id', () => {
    const { getByTestId, rerender } = render(<Harness id="a" source="own" />);
    rerender(<Harness id="b" source="own" />);
    expect(getByTestId('direct').textContent).toBe('');
    expect(getByTestId('alias').textContent).toBe('');
  });

  it('under StrictMode the watches stay quiet at mount and follow a later change', () => {
    const { getByTestId, rerender } = render(
      <StrictMode>
        <Harness id="a" />
      </StrictMode>,
    );
    expect(getByTestId('direct').textContent).toBe('');
    expect(getByTestId('alias').textContent).toBe('');
    rerender(
      <StrictMode>
        <Harness id="b" />
      </StrictMode>,
    );
    expect(getByTestId('direct').textContent).toBe('b');
    expect(getByTestId('alias').textContent).toBe('b');
  });
});
