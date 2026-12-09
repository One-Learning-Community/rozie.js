/**
 * data-table 0.10.x patch (final fix wave, C11 / D-17) — `:checked` on an `<input>` binds the
 * `checked` PROPERTY on Lit, as Vue does.
 *
 * The boolean-attribute rule ran first, so `:checked="x"` emitted `?checked=${x}`: an attribute.
 * Once a user has clicked a checkbox, the browser stops syncing its checked state from the
 * attribute, so a later `false` left the box ticked. The data-table's select column kept three
 * boxes ticked after a switch to single selection had pruned the selection to one row.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitLit } from '../../emitLit.js';

function compileLit(rozieSrc: string): string {
  const { ast } = parse(rozieSrc, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitLit(ir, { filename: 'Test.rozie', source: rozieSrc }).code;
}

const SRC = `<rozie name="CheckedProbe">
<props>{ on: { type: Boolean, default: false } }</props>
<template>
<div>
  <input type="checkbox" :checked="$props.on" />
  <button :disabled="$props.on">b</button>
</div>
</template>
</rozie>`;

describe('Lit :checked on an input', () => {
  it('binds the checked property, not the attribute', () => {
    const code = compileLit(SRC);
    expect(code).toContain('.checked=${this.on}');
    expect(code).not.toContain('?checked=');
  });

  it('keeps other boolean attributes as attributes', () => {
    expect(compileLit(SRC)).toContain('?disabled=${this.on}');
  });
});
