/**
 * `$emit` from a `<script>` helper calls the consumer's LATEST handler.
 *
 * Every other target resolves the listener when the event fires (Vue `emit`,
 * Svelte/Solid live props, Angular `output.emit`, Lit `dispatchEvent`), and the
 * React model-prop setter already does (`useControllableState` keeps
 * `onValueChange` in a ref). The plain `$emit` lowering read `props.onX` from
 * the render that created the closure, so a helper that outlives its render —
 * handed to a third-party store in a `$watch` / `$onMount`, the data-table
 * pattern (table-core options re-fed only on a data change) — kept calling the
 * handler of that render: a handler added or replaced later was never called,
 * and an inline consumer arrow saw stale state.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, render } from '@testing-library/react';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { emitReact } from '../emitReact.js';

const SRC = `<rozie name="Fires">
<props>{ n: { type: Number, default: 0 } }</props>
<data>{ hits: 0 }</data>
<script>
const fire = (v) => { $data.hits = $data.hits + 1; $emit('fire', v) }
const store = { fn: null }
$onMount(() => { window.__fireStore = store; store.fn = fire })
$watch(() => $props.n, () => { store.fn = fire })
</script>
<template>
<span class="hits">{{ $data.hits }}</span>
</template>
</rozie>`;

function emit(): string {
  const { ast } = parse(SRC, { filename: 'Fires.rozie' });
  const { ir } = lowerToIR(ast!, { modifierRegistry: createDefaultRegistry() });
  return emitReact(ir!, { filename: 'Fires.rozie', source: SRC }).code;
}

async function load(): Promise<any> {
  const dir = resolve(dirname(fileURLToPath(import.meta.url)), '.compiled');
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, '.gitignore'), '*\n');
  const file = resolve(dir, 'Fires.tsx');
  writeFileSync(file, emit());
  return (await import(/* @vite-ignore */ file)).default;
}

const fireFromStore = (v: unknown): void => {
  act(() => {
    (window as any).__fireStore.fn(v);
  });
};

describe('React $emit calls the latest handler prop', () => {
  it('a handler added after mount is called by a closure created before it', async () => {
    const Fires = await load();
    const { rerender } = render(<Fires n={1} />);
    const later = vi.fn();
    rerender(<Fires n={1} onFire={later} />);
    fireFromStore('a');
    expect(later).toHaveBeenCalledWith('a');
  });

  it('a replaced handler: only the new one runs', async () => {
    const Fires = await load();
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Fires n={1} onFire={first} />);
    rerender(<Fires n={1} onFire={second} />);
    fireFromStore('b');
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith('b');
  });

  it('an inline consumer arrow sees the consumer state of the latest render', async () => {
    const Fires = await load();
    const seen: number[] = [];
    let bump: () => void = () => {};
    function Consumer(): JSX.Element {
      const [mode, setMode] = useState(1);
      bump = () => setMode((m) => m + 1);
      return <Fires n={1} onFire={() => seen.push(mode)} />;
    }
    render(<Consumer />);
    act(() => bump());
    act(() => bump());
    fireFromStore('c');
    expect(seen).toEqual([3]);
  });
});
