/**
 * tsType on a <props> descriptor types `$props.x` in the virtual TS: a string
 * literal that parses wins over the `type:` token; shorthand and unparseable
 * strings keep the TYPE_TOKENS result.
 */
import { describe, expect, it } from 'vitest';
import { generateVirtualTs } from '../../volar/virtualCode.js';

const rozie = (props: string): string => `<rozie name="T">
<props>
{
${props}
}
</props>
<template><div /></template>
</rozie>
`;

describe('generateVirtualTs - tsType', () => {
  it('descriptor tsType prints parenthesised over the type token', () => {
    const { code } = generateVirtualTs(rozie(`  mode: { type: String, tsType: "'a' | 'b'" },`));
    expect(code).toContain("mode?: ('a' | 'b');");
  });

  it('shorthand entry keeps the type token', () => {
    const { code } = generateVirtualTs(rozie(`  label: String,`));
    expect(code).toContain('label?: string;');
  });

  it('unparseable tsType falls back to the type token', () => {
    const { code } = generateVirtualTs(rozie(`  mode: { type: String, tsType: "'a' |" },`));
    expect(code).toContain('mode?: string;');
  });

  it('non-literal tsType falls back to the type token', () => {
    const { code } = generateVirtualTs(rozie(`  mode: { type: Number, tsType: someIdent },`));
    expect(code).toContain('mode?: number;');
  });
});
