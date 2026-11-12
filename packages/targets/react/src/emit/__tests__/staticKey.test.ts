/**
 * A static `key="x"` attribute reaches the React output.
 *
 * `isConsumedAttribute` drops every `key` / `:key` attribute because the r-for
 * loop key and the component `:key` remount (`remountKeyExpression`) emit
 * `key=` themselves. A STATIC `key="x"` had no emit path, so it vanished:
 * `<DataTable key="slotted">` lost the key that `:key="'slotted'"` kept.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitReact } from '../../emitReact.js';

function compile(rozieSrc: string): string {
  const { ast } = parse(rozieSrc, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitReact(ir, { filename: 'Test.rozie', source: rozieSrc }).code;
}

const wrap = (tpl: string): string => `<rozie name="Test">
<components>{ Foo: './Foo.rozie' }</components>
<data>{ items: [1, 2] }</data>
<template>
${tpl}
</template>
</rozie>`;

describe('React static key attribute', () => {
  it('a static key on a component is emitted', () => {
    expect(compile(wrap('<div><Foo key="slotted" /></div>'))).toMatch(/<Foo [^>]*key="slotted"/);
  });

  it('a static key on a DOM element is emitted', () => {
    expect(compile(wrap('<div><p key="note">hi</p></div>'))).toMatch(/<p [^>]*key="note"/);
  });

  it('a bound :key on a component still emits once', () => {
    const code = compile(wrap(`<div><Foo :key="'slotted'" /></div>`));
    expect(code.match(/key=/g)).toHaveLength(1);
    expect(code).toContain(`key={'slotted'}`);
  });

  it('the r-for loop key wins over a static key on the loop element (emitted once)', () => {
    const code = compile(wrap('<ul><li r-for="i in $data.items" :key="i">{{ i }}</li></ul>'));
    expect(code.match(/key=/g)).toHaveLength(1);
  });
});
