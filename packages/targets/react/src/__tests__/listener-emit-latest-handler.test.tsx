/**
 * A `<listeners>` entry whose handler is an inline `$emit` calls the
 * consumer's LATEST handler.
 *
 * The listener effect only re-subscribes when its own deps change, so an
 * inline `$emit` lowered to `props.onX?.(…)` kept the handler of the render
 * that subscribed. The listener path now reads the same synced `_onXRef`
 * the `<script>` `$emit` uses (emit-latest-handler.test.tsx).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, render } from '@testing-library/react';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it, vi } from 'vitest';
import { emitReact } from '../emitReact.js';

const SRC = `<rozie name="KeyFire">
<listeners>
<listener :target="document" @keydown="$emit('key', $event.key)" />
<listener :target="document" @click.outside($refs.box)="$emit('outside')" />
</listeners>
<template>
<div ref="box">box</div>
</template>
</rozie>`;

function emit(): string {
  const { ast } = parse(SRC, { filename: 'KeyFire.rozie' });
  const { ir } = lowerToIR(ast!, { modifierRegistry: createDefaultRegistry() });
  return emitReact(ir!, { filename: 'KeyFire.rozie', source: SRC }).code;
}

async function load(): Promise<any> {
  const dir = resolve(dirname(fileURLToPath(import.meta.url)), '.compiled');
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, '.gitignore'), '*\n');
  const file = resolve(dir, 'KeyFire.tsx');
  writeFileSync(file, emit());
  return (await import(/* @vite-ignore */ file)).default;
}

describe('React <listeners> inline $emit calls the latest handler prop', () => {
  it('keydown: a handler replaced after mount is the one called', async () => {
    const KeyFire = await load();
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<KeyFire onKey={first} />);
    rerender(<KeyFire onKey={second} />);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith('x');
  });

  it('click outside: a handler added after mount is called', async () => {
    const KeyFire = await load();
    const later = vi.fn();
    const { rerender } = render(<KeyFire />);
    rerender(<KeyFire onOutside={later} />);
    act(() => {
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(later).toHaveBeenCalled();
  });
});
