/**
 * portal-host.test.tsx — Quick 261205-m0z (D-01) behavioural proof of the React
 * portal-slot host.
 *
 * Mounts the checked-in `PortalHostProbe.compiled.tsx` (real emitter output — see
 * its header for the compiled `.rozie` source): a wrapper with a MOUNT-ONCE slot
 * (`item`), a REACTIVE slot (`live`) and a mount-once slot whose container is
 * disposed and re-mounted (`tip`, the chartjs tooltip shape). Portal calls come from
 * `$onMount`, from a lazy `$watch`, from a native DOM listener and from React event
 * handlers.
 *
 * Contract under test (D-01 / P-1..P-3):
 *  - context: content rendered through a portal reads BOTH a plain React context and
 *    a Rozie `$provide` that sit ABOVE the wrapper;
 *  - no lifecycle flushSync: mount / reactive update / dispose called from inside
 *    `$onMount`, from a `$watch` effect and from the unmount cleanup log zero
 *    `flushSync` console errors, with and without StrictMode;
 *  - synchronous availability OUTSIDE effects: a portal mounted from a native event
 *    handler has its content in the container when the call returns;
 *  - reactive `update(scope)` re-renders IN PLACE (an external marker stamped on the
 *    rendered element survives);
 *  - dispose removes the content; dispose then re-mount on the SAME container shows
 *    only the new content;
 *  - StrictMode leaves exactly one rendered instance per live entry.
 *
 * Static imports only (see mount-computed-live.test.tsx).
 */
import { StrictMode, createContext, useContext } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, within } from '@testing-library/react';
import PortalHostProbe from './integration/PortalHostProbe.compiled.js';
import PortalCtxProvider from './integration/PortalCtxProvider.compiled.js';
import PortalCtxReader from './integration/PortalCtxReader.compiled.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const PlainCtx = createContext('fallback');

function PlainReader({ tag }: { tag: string }) {
  const v = useContext(PlainCtx);
  return <i data-testid={`plain-${tag}`}>{v}</i>;
}

interface N {
  n: number;
}

function Probe({ label = 'a' }: { label?: string }) {
  return (
    <PlainCtx.Provider value="plain">
      <PortalCtxProvider tone="red">
        <PortalHostProbe
          label={label}
          renderItem={(s: N) => (
            <span data-testid={`item-${s.n}`}>
              <PlainReader tag={`item-${s.n}`} />
              <PortalCtxReader />
            </span>
          )}
          renderLive={(s: N) => (
            <span data-testid="live" data-n={s.n}>
              live-{s.n}
            </span>
          )}
          renderTip={(s: { text: string }) => <span data-testid="tip">{s.text}</span>}
        />
      </PortalCtxProvider>
    </PlainCtx.Provider>
  );
}

const mountProbe = (strict: boolean, label = 'a') =>
  render(strict ? <StrictMode><Probe label={label} /></StrictMode> : <Probe label={label} />);

const flushSyncErrors = (spy: { mock: { calls: unknown[][] } }) =>
  spy.mock.calls.filter((c) => c.some((a) => typeof a === 'string' && a.includes('flushSync')));

describe('React portal host (createPortal) — Quick 261205-m0z D-01', () => {
  it('portal content reads a plain React context AND a Rozie $provide above the wrapper', () => {
    const r = mountProbe(false);
    const stage = within(r.getByTestId('stage'));
    expect(stage.getByTestId('plain-item-1').textContent).toBe('plain');
    expect(stage.getByTestId('rozie-ctx').textContent).toBe('red');
  });

  for (const strict of [false, true]) {
    const mode = strict ? 'StrictMode' : 'plain';

    it(`logs zero flushSync errors across mount / watch update / dispose / unmount (${mode})`, () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const r = mountProbe(strict);
      // from inside a lazy $watch effect: mounts a new item, updates the live slot
      r.rerender(strict ? <StrictMode><Probe label="b" /></StrictMode> : <Probe label="b" />);
      // dispose from a React event handler (outside an effect)
      fireEvent.click(r.getByTestId('dispose-once'));
      fireEvent.click(r.getByTestId('dispose-live'));
      r.unmount();
      expect(flushSyncErrors(spy)).toEqual([]);
    });

    it(`a reactive update re-renders in place; the marker on the rendered element survives (${mode})`, () => {
      const r = mountProbe(strict);
      const stage = within(r.getByTestId('stage'));
      const el = stage.getByTestId('live');
      expect(el.getAttribute('data-n')).toBe('1');
      (el as unknown as { __marker: string }).__marker = 'kept';
      fireEvent.click(r.getByTestId('bump-live'));
      const after = stage.getByTestId('live');
      expect(after.getAttribute('data-n')).toBe('2');
      expect(after).toBe(el);
      expect((after as unknown as { __marker: string }).__marker).toBe('kept');
    });

    it(`a lazy $watch effect mounts content and updates a reactive slot (${mode})`, () => {
      const r = mountProbe(strict);
      const stage = within(r.getByTestId('stage'));
      r.rerender(strict ? <StrictMode><Probe label="b" /></StrictMode> : <Probe label="b" />);
      expect(stage.getByTestId('item-2')).toBeTruthy();
      expect(stage.getByTestId('live').getAttribute('data-n')).toBe('100');
    });

    it(`dispose removes the content; dispose then re-mount on the SAME container shows only the new one (${mode})`, () => {
      const r = mountProbe(strict);
      const stage = within(r.getByTestId('stage'));
      expect(stage.getAllByTestId('item-1')).toHaveLength(1);
      fireEvent.click(r.getByTestId('dispose-once'));
      expect(stage.queryAllByTestId('item-1')).toHaveLength(0);

      expect(stage.getByTestId('tip').textContent).toBe('tip-1');
      fireEvent.click(r.getByTestId('retip'));
      expect(stage.getAllByTestId('tip')).toHaveLength(1);
      expect(stage.getByTestId('tip').textContent).toBe('tip-2');
      fireEvent.click(r.getByTestId('dispose-tip'));
      expect(stage.queryAllByTestId('tip')).toHaveLength(0);
    });

    it(`exactly one rendered instance per live entry after mount (${mode})`, () => {
      const r = mountProbe(strict);
      const stage = within(r.getByTestId('stage'));
      expect(stage.getAllByTestId('item-1')).toHaveLength(1);
      expect(stage.getAllByTestId('live')).toHaveLength(1);
      expect(stage.getAllByTestId('tip')).toHaveLength(1);
    });
  }

  it('a portal mounted from a native event handler has its content in the container when the call returns', () => {
    const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const r = mountProbe(false);
    const prev = g.IS_REACT_ACT_ENVIRONMENT;
    g.IS_REACT_ACT_ENVIRONMENT = false; // a real native event runs outside `act`
    try {
      r.getByTestId('native-btn').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      // the probe reads `node.childNodes.length` right after `$portals.item(...)` returns
      expect(r.getByTestId('stage').getAttribute('data-sync-present')).toBe('yes');
    } finally {
      g.IS_REACT_ACT_ENVIRONMENT = prev;
    }
  });

  it('a portal mounted from a native event handler logs no flushSync error', () => {
    const g = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const r = mountProbe(false);
    // installed AFTER mount so only the native-handler path is measured
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const prev = g.IS_REACT_ACT_ENVIRONMENT;
    g.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      r.getByTestId('native-btn').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    } finally {
      g.IS_REACT_ACT_ENVIRONMENT = prev;
    }
    expect(flushSyncErrors(spy)).toEqual([]);
  });
});
