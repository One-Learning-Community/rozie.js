/**
 * registry-unregister.test.tsx — Quick 261205-m0z (D-02) behavioural proof.
 *
 * Mounts the checked-in `RegistryUnregisterProbe.compiled.tsx` (real emitter
 * output — see its header for the compiled `.rozie` source). The parent
 * `$provide`s a registry whose `unregister` is the copy-then-delete-then-assign
 * shape (`const n = { ...$data.reg }; delete n[id]; $data.reg = n`) used by the
 * MapLibre `<Source>` / `<Layer>` registries, the data-table `<Column>` registry
 * and the rete `<NodeType>` registry.
 *
 * Pre-fix the unregister lowers to `setReg(n)` over a copy of the RENDER-TIME
 * `reg`, so when two children unmount in ONE commit each clobbers the other's
 * removal (last write wins) and the registry keeps a stale entry. Post-fix it
 * lowers to a block-bodied functional updater over `prev`, so both removals land.
 *
 * Static imports only (a dynamic `await import()` starves the cold TS transform
 * under turbo's parallel runs — see mount-computed-live.test.tsx).
 */
import { StrictMode } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import RegistryUnregisterProbe from './integration/RegistryUnregisterProbe.compiled.js';

afterEach(() => {
  cleanup();
});

describe('RegistryUnregisterProbe (React) — Quick 261205-m0z D-02', () => {
  it('registers every child on mount', () => {
    const { getByTestId } = render(<RegistryUnregisterProbe />);
    expect(getByTestId('count').textContent).toBe('3');
  });

  it('removing ONE child leaves the other two registered', () => {
    const { getByTestId } = render(<RegistryUnregisterProbe />);
    fireEvent.click(getByTestId('drop-one'));
    expect(getByTestId('count').textContent).toBe('2');
  });

  it('removing TWO children in ONE state change removes both from the registry', () => {
    const { getByTestId } = render(<RegistryUnregisterProbe />);
    fireEvent.click(getByTestId('drop-two'));
    // Only child `c` remains. Pre-fix the second unregister overwrites the
    // first with a copy of the stale render-time registry, leaving 2.
    expect(getByTestId('count').textContent).toBe('1');
  });

  it('under StrictMode the registry holds exactly the mounted children', () => {
    const { getByTestId } = render(
      <StrictMode>
        <RegistryUnregisterProbe />
      </StrictMode>,
    );
    expect(getByTestId('count').textContent).toBe('3');
    fireEvent.click(getByTestId('drop-two'));
    expect(getByTestId('count').textContent).toBe('1');
  });
});
