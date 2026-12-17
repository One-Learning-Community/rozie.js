// Behavior tests for `createKeynavStateMachine` — SPEC §4 (keyboard map) +
// §6 (active-only boundary). A fake in-memory host stands in for the six
// real per-target controllers; the reducer itself is pure and framework-free.
import { describe, expect, it, vi } from 'vitest';
import { createKeynavStateMachine } from '../stateMachine.js';
import type { KeynavConfig, KeynavHost, KeynavKeyboardEvent } from '../types.js';

interface FakeItem {
  label?: string;
  disabled?: boolean;
}

function makeHost(
  source: FakeItem[],
  initialActive = 0,
  opts: { withCommit?: boolean } = {},
): KeynavHost & { active: number; committed: number[] } {
  const host: KeynavHost & { active: number; committed: number[] } = {
    active: initialActive,
    committed: [] as number[],
    getSource: () => source,
    getActive: () => host.active,
    setActive: (i: number) => {
      host.active = i;
    },
  };
  // exactOptionalPropertyTypes: a commit-less host must not carry the key at
  // all (an explicit `commit: undefined` is a different shape).
  if (opts.withCommit !== false) {
    host.commit = (i: number) => {
      host.committed.push(i);
    };
  }
  return host;
}

function key(k: string, extra: Partial<KeynavKeyboardEvent> = {}): KeynavKeyboardEvent & { prevented: boolean } {
  const e = {
    key: k,
    prevented: false,
    preventDefault(this: { prevented: boolean }) {
      this.prevented = true;
    },
    ...extra,
  };
  return e as KeynavKeyboardEvent & { prevented: boolean };
}

const baseConfig: KeynavConfig = {
  focusModel: 'tabindex',
  orientation: 'vertical',
  loop: false,
  typeahead: false,
  skipDisabled: true,
};

describe('createKeynavStateMachine', () => {
  it('vertical: ArrowDown moves +1, ArrowUp moves -1', () => {
    const host = makeHost([{}, {}, {}], 0);
    const sm = createKeynavStateMachine(host, baseConfig);
    sm.onKeydown(key('ArrowDown'));
    expect(host.active).toBe(1);
    sm.onKeydown(key('ArrowDown'));
    expect(host.active).toBe(2);
    sm.onKeydown(key('ArrowUp'));
    expect(host.active).toBe(1);
  });

  it('horizontal: ArrowRight/ArrowLeft move active, vertical arrows ignored', () => {
    const host = makeHost([{}, {}, {}], 0);
    const sm = createKeynavStateMachine(host, { ...baseConfig, orientation: 'horizontal' });
    sm.onKeydown(key('ArrowDown'));
    expect(host.active).toBe(0);
    sm.onKeydown(key('ArrowRight'));
    expect(host.active).toBe(1);
    sm.onKeydown(key('ArrowLeft'));
    expect(host.active).toBe(0);
  });

  it('both: all four arrow keys move active', () => {
    const host = makeHost([{}, {}, {}], 1);
    const sm = createKeynavStateMachine(host, { ...baseConfig, orientation: 'both' });
    sm.onKeydown(key('ArrowDown'));
    expect(host.active).toBe(2);
    sm.onKeydown(key('ArrowUp'));
    expect(host.active).toBe(1);
    sm.onKeydown(key('ArrowRight'));
    expect(host.active).toBe(2);
    sm.onKeydown(key('ArrowLeft'));
    expect(host.active).toBe(1);
  });

  it('loop=false clamps at the ends', () => {
    const host = makeHost([{}, {}, {}], 2);
    const sm = createKeynavStateMachine(host, { ...baseConfig, loop: false });
    sm.onKeydown(key('ArrowDown'));
    expect(host.active).toBe(2);
    host.setActive(0);
    sm.onKeydown(key('ArrowUp'));
    expect(host.active).toBe(0);
  });

  it('loop=true wraps (last -> first on next, first -> last on prev)', () => {
    const host = makeHost([{}, {}, {}], 2);
    const sm = createKeynavStateMachine(host, { ...baseConfig, loop: true });
    sm.onKeydown(key('ArrowDown'));
    expect(host.active).toBe(0);
    sm.onKeydown(key('ArrowUp'));
    expect(host.active).toBe(2);
  });

  it('skipDisabled=true skips disabled items on arrow move', () => {
    const host = makeHost([{}, { disabled: true }, {}], 0);
    const sm = createKeynavStateMachine(host, { ...baseConfig, skipDisabled: true });
    sm.onKeydown(key('ArrowDown'));
    expect(host.active).toBe(2);
  });

  it('skipDisabled=false lands on disabled items', () => {
    const host = makeHost([{}, { disabled: true }, {}], 0);
    const sm = createKeynavStateMachine(host, { ...baseConfig, skipDisabled: false });
    sm.onKeydown(key('ArrowDown'));
    expect(host.active).toBe(1);
  });

  it('skipDisabled=true + loop=true wraps past disabled items', () => {
    const host = makeHost([{ disabled: true }, {}, { disabled: true }], 1);
    const sm = createKeynavStateMachine(host, { ...baseConfig, skipDisabled: true, loop: true });
    sm.onKeydown(key('ArrowDown'));
    // index 2 disabled, wraps to 0 disabled, back to 1 (full circle) -> no enabled other than self
    expect(host.active).toBe(1);
  });

  it('Home moves to first enabled index; End moves to last enabled index', () => {
    const host = makeHost([{ disabled: true }, {}, {}, { disabled: true }], 2);
    const sm = createKeynavStateMachine(host, baseConfig);
    sm.onKeydown(key('Home'));
    expect(host.active).toBe(1);
    sm.onKeydown(key('End'));
    expect(host.active).toBe(2);
  });

  it('typeahead=true: printable char jumps to next item whose label prefix-matches (case-insensitive)', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(0);
      const host = makeHost([{ label: 'Apple' }, { label: 'Banana' }, { label: 'Cherry' }], 0);
      const sm = createKeynavStateMachine(host, { ...baseConfig, typeahead: true });
      sm.onKeydown(key('b'));
      expect(host.active).toBe(1);
      vi.setSystemTime(600); // beyond the ~500ms buffer window -> fresh search
      sm.onKeydown(key('C'));
      expect(host.active).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('typeahead buffer accumulates within ~500ms then resets', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(0);
      const host = makeHost([{ label: 'Apple' }, { label: 'Apricot' }, { label: 'Banana' }], 0);
      const sm = createKeynavStateMachine(host, { ...baseConfig, typeahead: true });
      sm.onKeydown(key('a'));
      expect(host.active).toBe(0); // 'a' matches Apple (self) first in the circular scan
      vi.setSystemTime(100);
      sm.onKeydown(key('p'));
      // buffer is now 'ap' (within 500ms) -> matches Apple or Apricot
      expect([0, 1]).toContain(host.active);
      vi.setSystemTime(700); // > 500ms since last keypress -> buffer resets
      sm.onKeydown(key('b'));
      expect(host.active).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('typeahead: Space with a LIVE buffer is taken by typeahead (prevented, appended, no commit)', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(0);
      const host = makeHost([{ label: 'Save' }, { label: 'Save as' }, { label: 'Share' }], 0);
      const sm = createKeynavStateMachine(host, { ...baseConfig, typeahead: true });
      sm.onKeydown(key('s'));
      sm.onKeydown(key('a'));
      vi.setSystemTime(100);
      const space = key(' ');
      sm.onKeydown(space);
      // Prevented: on a native <button> item this cancels the browser click,
      // so the space typed mid-label can never commit.
      expect(space.prevented).toBe(true);
      expect(host.committed).toEqual([]);
      // And APPENDED to the buffer (proved below).
      const host2 = makeHost([{ label: 'Save' }, { label: 'Save as' }, { label: 'Share' }], 0);
      const sm2 = createKeynavStateMachine(host2, { ...baseConfig, typeahead: true });
      vi.setSystemTime(1000);
      for (const k of ['s', 'a', 'v', 'e']) sm2.onKeydown(key(k));
      sm2.onKeydown(key(' '));
      sm2.onKeydown(key('a'));
      expect(host2.active).toBe(1); // 'save a' only matches 'Save as'
      expect(host2.committed).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('typeahead: Space with an EMPTY or EXPIRED buffer is not taken (not prevented), so a native click commits', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(0);
      const host = makeHost([{ label: 'Save' }, { label: 'Share' }], 0);
      const sm = createKeynavStateMachine(host, { ...baseConfig, typeahead: true });
      const empty = key(' ');
      sm.onKeydown(empty);
      expect(empty.prevented).toBe(false);
      sm.onKeydown(key('s'));
      vi.setSystemTime(900); // beyond the 500ms window
      const expired = key(' ');
      sm.onKeydown(expired);
      expect(expired.prevented).toBe(false);
      expect(host.active).toBe(0);
      expect(host.committed).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('typeahead (grid mode): Space with a live buffer is prevented; with an empty buffer it is not', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(0);
      const host = makeHost([{ label: 'Save' }, { label: 'Share' }], 0);
      const sm = createKeynavStateMachine(host, {
        ...baseConfig,
        typeahead: true,
        grid: { columns: () => 2 },
      });
      const first = key(' ');
      sm.onKeydown(first);
      expect(first.prevented).toBe(false);
      sm.onKeydown(key('s'));
      vi.setSystemTime(50);
      const live = key(' ');
      sm.onKeydown(live);
      expect(live.prevented).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('typeahead=false ignores printable chars', () => {
    const host = makeHost([{ label: 'Apple' }, { label: 'Banana' }], 0);
    const sm = createKeynavStateMachine(host, { ...baseConfig, typeahead: false });
    sm.onKeydown(key('b'));
    expect(host.active).toBe(0);
  });

  it('Enter returns a COMMIT intent carrying the active index, never mutates selection', () => {
    const host = makeHost([{}, {}, {}], 1);
    const sm = createKeynavStateMachine(host, baseConfig);
    const enter = key('Enter');
    sm.onKeydown(enter);
    expect(host.committed).toEqual([1]);
    expect(enter.prevented).toBe(true); // bound commit: Enter is claimed
    expect(host.active).toBe(1); // unchanged — Enter does not move
    // the fake host exposes no selection API at all; commit firing is the
    // only observable effect, proving the machine never reaches for one.
  });

  it('no commit handler: Enter is left to the browser (not prevented), active unchanged, no throw', () => {
    const host = makeHost([{}, {}, {}], 1, { withCommit: false });
    const sm = createKeynavStateMachine(host, baseConfig);
    const enter = key('Enter');
    expect(() => sm.onKeydown(enter)).not.toThrow();
    expect(enter.prevented).toBe(false);
    expect(host.active).toBe(1);
    expect(host.committed).toEqual([]);
  });

  it('no commit handler: pointer activation sets active and does not throw', () => {
    const host = makeHost([{}, {}, {}], 0, { withCommit: false });
    const sm = createKeynavStateMachine(host, baseConfig);
    expect(() => sm.onPointerActivate(2)).not.toThrow();
    expect(host.active).toBe(2);
  });

  it('pointer/click on index i sets active to i and fires commit', () => {
    const host = makeHost([{}, {}, {}], 0);
    const sm = createKeynavStateMachine(host, baseConfig);
    sm.onPointerActivate(2);
    expect(host.active).toBe(2);
    expect(host.committed).toEqual([2]);
  });

  it('all-disabled source: arrow move, Home/End, and typeahead are all safe no-ops', () => {
    const host = makeHost([{ disabled: true }, { disabled: true }], 0);
    const sm = createKeynavStateMachine(host, { ...baseConfig, typeahead: true, loop: true });
    expect(() => sm.onKeydown(key('ArrowDown'))).not.toThrow();
    expect(host.active).toBe(0);
    expect(() => sm.onKeydown(key('Home'))).not.toThrow();
    expect(host.active).toBe(0);
    expect(() => sm.onKeydown(key('End'))).not.toThrow();
    expect(host.active).toBe(0);
    expect(() => sm.onKeydown(key('a'))).not.toThrow();
    expect(host.active).toBe(0);
  });

  it('moveTo clamps to valid bounds', () => {
    const host = makeHost([{}, {}, {}], 0);
    const sm = createKeynavStateMachine(host, baseConfig);
    sm.moveTo(10);
    expect(host.active).toBe(2);
    sm.moveTo(-5);
    expect(host.active).toBe(0);
  });

  it('dispose() does not throw and clears internal typeahead state', () => {
    const host = makeHost([{ label: 'Apple' }], 0);
    const sm = createKeynavStateMachine(host, { ...baseConfig, typeahead: true });
    sm.onKeydown(key('a'));
    expect(() => sm.dispose()).not.toThrow();
  });

  it('empty source is a safe no-op', () => {
    const host = makeHost([], 0);
    const sm = createKeynavStateMachine(host, baseConfig);
    expect(() => sm.onKeydown(key('ArrowDown'))).not.toThrow();
    expect(() => sm.onKeydown(key('Home'))).not.toThrow();
    expect(() => sm.onPointerActivate(0)).not.toThrow();
  });

  // ---- 261216-qdt: commit on click, native Enter left to the browser ----

  it('onClickActivate(i): sets active to i and commits once with i', () => {
    const host = makeHost([{}, {}, {}], 0);
    const sm = createKeynavStateMachine(host, baseConfig);
    sm.onClickActivate(2);
    expect(host.active).toBe(2);
    expect(host.committed).toEqual([2]);
  });

  it('onClickActivate(i) on the already-active item does not call setActive again, still commits', () => {
    const host = makeHost([{}, {}, {}], 1);
    const setActive = vi.spyOn(host, 'setActive');
    const sm = createKeynavStateMachine(host, baseConfig);
    sm.onClickActivate(1);
    expect(setActive).not.toHaveBeenCalled();
    expect(host.committed).toEqual([1]);
  });

  it('onClickActivate(i): 1D commits a disabled-flagged item too (only grid mode is inert)', () => {
    const host = makeHost([{}, { disabled: true }, {}], 0);
    const sm = createKeynavStateMachine(host, baseConfig);
    sm.onClickActivate(1);
    expect(host.committed).toEqual([1]);
  });

  it('onClickActivate(i): no commit handler sets active and does not throw', () => {
    const host = makeHost([{}, {}, {}], 0, { withCommit: false });
    const sm = createKeynavStateMachine(host, baseConfig);
    expect(() => sm.onClickActivate(2)).not.toThrow();
    expect(host.active).toBe(2);
  });

  it('onClickActivate(i): clamps an out-of-range index and is a no-op on an empty source', () => {
    const host = makeHost([{}, {}, {}], 0);
    const sm = createKeynavStateMachine(host, baseConfig);
    sm.onClickActivate(99);
    expect(host.active).toBe(2);
    expect(host.committed).toEqual([2]);
    const empty = makeHost([], 0);
    const smEmpty = createKeynavStateMachine(empty, baseConfig);
    expect(() => smEmpty.onClickActivate(0)).not.toThrow();
    expect(empty.committed).toEqual([]);
  });

  it('native-activation Enter (ctx.nativeActivation): bound commit is neither prevented nor committed', () => {
    const host = makeHost([{}, {}, {}], 1);
    const sm = createKeynavStateMachine(host, baseConfig);
    const enter = key('Enter');
    sm.onKeydown(enter, { nativeActivation: true });
    expect(enter.prevented).toBe(false);
    expect(host.committed).toEqual([]);
    expect(host.active).toBe(1);
  });

  it('Enter without the native-activation context (or with false) still prevents and commits once', () => {
    const host = makeHost([{}, {}, {}], 1);
    const sm = createKeynavStateMachine(host, baseConfig);
    const plain = key('Enter');
    sm.onKeydown(plain);
    const falsy = key('Enter');
    sm.onKeydown(falsy, { nativeActivation: false });
    expect(plain.prevented).toBe(true);
    expect(falsy.prevented).toBe(true);
    expect(host.committed).toEqual([1, 1]);
  });

  it('native-activation Enter with no commit handler stays unprevented (unchanged)', () => {
    const host = makeHost([{}, {}, {}], 1, { withCommit: false });
    const sm = createKeynavStateMachine(host, baseConfig);
    const enter = key('Enter');
    sm.onKeydown(enter, { nativeActivation: true });
    expect(enter.prevented).toBe(false);
    expect(host.committed).toEqual([]);
  });

  it('onPointerActivate is unchanged (deprecated): sets active and commits in one call', () => {
    const host = makeHost([{}, {}, {}], 0);
    const sm = createKeynavStateMachine(host, baseConfig);
    sm.onPointerActivate(1);
    expect(host.active).toBe(1);
    expect(host.committed).toEqual([1]);
  });
});
