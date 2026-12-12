/**
 * Fix round 1 (F12) — `<option :selected="expr">` on Svelte.
 *
 * Svelte 5 writes `selected={x}` on an `<option>` as the attribute, which is only the default
 * selection, so after the user picked another option the option stopped following state. The
 * binding is emitted as the `rozieSelected` action (@rozie/runtime-svelte), which sets the DOM
 * property on mount and on every change.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { parse as svelteParse } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { emitSvelte } from '../emitSvelte.js';

function compile(src: string): string {
  const { ast } = parse(src, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitSvelte(ir, { filename: 'Test.rozie', source: src }).code;
}

const SRC = `<rozie name="OptProbe">
<props>{ pick: { type: String, default: 'a' } }</props>
<template>
<div>
  <select>
    <option value="a" :selected="$props.pick === 'a'">a</option>
    <option value="b">b</option>
  </select>
  <my-opt :selected="$props.pick === 'a'"></my-opt>
</div>
</template>
</rozie>`;

describe('Svelte :selected on an <option>', () => {
  const code = compile(SRC);

  it('is the rozieSelected action, with the selected attribute kept for server rendering (round 4, C3)', () => {
    expect(code).toContain(`use:rozieSelected={pick === 'a'}`);
    expect(code).toMatch(/<option[^>]* selected=\{pick === 'a'\}/);
    expect(code).toMatch(/import \{[^}]*rozieSelected[^}]*\} from '@rozie\/runtime-svelte'/);
    expect(() => svelteParse(code, { modern: true })).not.toThrow();
  });

  it('leaves a custom element alone', () => {
    expect(code).toMatch(/<my-opt[^>]* selected=\{pick === 'a'\}/);
  });
});
