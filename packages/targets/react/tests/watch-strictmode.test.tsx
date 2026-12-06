/**
 * watch-strictmode.test.tsx — Quick 261205-m0z (D-03) behavioural proof.
 *
 * Mounts the checked-in `WatchStrictModeProbe.compiled.tsx` (real emitter output —
 * see its header for the compiled `.rozie` source) with and without `<StrictMode>`.
 *
 * A LAZY `$watch` must not fire at mount. Pre-fix the first-run guard was a hoisted
 * boolean ref spent by the first effect pass, so StrictMode's replayed effect pass
 * (dev double-invoke, same refs, same deps) found it spent and fired the callback
 * with the initial values. Post-fix the guard compares against the last-seen deps,
 * so a replay with identical deps stays silent while a real change still fires.
 *
 * An `{ immediate: true }` watcher is deliberately unchanged: its callback runs on
 * every effect pass, including the StrictMode replay (the replay re-runs `$onMount`
 * too, which rebuilds the engine the watcher configures).
 */
import { StrictMode } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import WatchStrictModeProbe from './integration/WatchStrictModeProbe.compiled.js';

afterEach(() => {
  cleanup();
});

const fires = (r: ReturnType<typeof render>) => r.getByTestId('fires').textContent;
const imm = (r: ReturnType<typeof render>) => r.getByTestId('imm').textContent;

describe('WatchStrictModeProbe (React) — Quick 261205-m0z D-03', () => {
  it('without StrictMode: lazy watch is 0 at mount and 1 after a change', () => {
    const r = render(<WatchStrictModeProbe x={0} />);
    expect(fires(r)).toBe('0');
    r.rerender(<WatchStrictModeProbe x={1} />);
    expect(fires(r)).toBe('1');
    // a re-render with the SAME value does not fire again
    r.rerender(<WatchStrictModeProbe x={1} />);
    expect(fires(r)).toBe('1');
  });

  it('under StrictMode: lazy watch is STILL 0 after mount (the replayed effect pass stays silent)', () => {
    const r = render(
      <StrictMode>
        <WatchStrictModeProbe x={0} />
      </StrictMode>,
    );
    expect(fires(r)).toBe('0');
  });

  it('under StrictMode: lazy watch fires once per real change and not on a same-value re-render', () => {
    const r = render(
      <StrictMode>
        <WatchStrictModeProbe x={0} />
      </StrictMode>,
    );
    r.rerender(
      <StrictMode>
        <WatchStrictModeProbe x={1} />
      </StrictMode>,
    );
    expect(fires(r)).toBe('1');
    r.rerender(
      <StrictMode>
        <WatchStrictModeProbe x={1} />
      </StrictMode>,
    );
    expect(fires(r)).toBe('1');
  });

  it('immediate watch keeps today\'s behaviour: 1 at mount, and one more on the StrictMode replay', () => {
    const plain = render(<WatchStrictModeProbe x={0} />);
    expect(imm(plain)).toBe('1');
    plain.unmount();
    const strict = render(
      <StrictMode>
        <WatchStrictModeProbe x={0} />
      </StrictMode>,
    );
    expect(imm(strict)).toBe('2');
  });
});
