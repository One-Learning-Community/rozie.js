// `reflect: false` on a <props> entry (quick 261217-4fe, D-10): a prop-level opt-out of
// attribute reflection. Only the Lit target mirrors props to host attributes; the IR carries
// the opt-out for it. Absent key => no `reflect` key on the PropDecl (byte-identical IR for
// every existing component), so only an authored `reflect: false` changes anything.
import { describe, expect, it } from 'vitest';
import { parse } from '../parse.js';
import { lowerToIR } from '../ir/lower.js';
import { createDefaultRegistry } from '../modifiers/registerBuiltins.js';

function lower(props: string) {
  const src = `<rozie name="P">
<props>
{
${props}
}
</props>
<template><div></div></template>
</rozie>`;
  const { ast, diagnostics: parseDiags } = parse(src, { filename: 'P.rozie' });
  if (!ast) throw new Error(parseDiags.map((d) => d.message).join(', '));
  const { ir, diagnostics } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  return { ir: ir!, diagnostics: [...parseDiags, ...diagnostics] };
}

describe('<props> reflect: false', () => {
  it('absent key leaves the PropDecl without a reflect key', () => {
    const { ir } = lower(`x: { type: String, default: '' },`);
    expect('reflect' in ir.props[0]!).toBe(false);
  });

  it('reflect: false lowers to PropDecl.reflect === false', () => {
    const { ir, diagnostics } = lower(`x: { type: String, default: '', reflect: false },`);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(ir.props[0]!.reflect).toBe(false);
  });

  it('only the literal boolean false opts out (true and non-boolean values are ignored)', () => {
    const { ir } = lower(`a: { type: String, default: '', reflect: true },
b: { type: String, default: '', reflect: 0 },`);
    expect('reflect' in ir.props[0]!).toBe(false);
    expect('reflect' in ir.props[1]!).toBe(false);
  });
});
