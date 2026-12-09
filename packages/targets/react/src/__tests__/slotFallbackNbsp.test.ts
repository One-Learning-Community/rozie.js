/**
 * Final fix wave B7 — a text-only slot fallback is spliced as a JS string (`?? "fb"`), so the
 * `&nbsp;` spelling JSX text needs for U+00A0 rendered literally as "&nbsp;". The same rewrite
 * must not reach JSX code that is spliced through a synthetic text node (the r-match host ladder),
 * where a no-break space sits inside a JS string literal.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitReact } from '../emitReact.js';

function emit(template: string): string {
  const src = `<rozie name="T">
<props>{ k: { type: String, default: 'a' } }</props>
<template>
<div>${template}</div>
</template>
</rozie>`;
  const { ast } = parse(src, { filename: 'T.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitReact(ir, { filename: 'T.rozie', source: src }).code;
}

describe('react: no-break space in spliced strings', () => {
  it('a text-only slot fallback keeps the character, not the entity', () => {
    const code = emit('<slot name="fb">a b</slot>');
    expect(code).toContain('"a b"');
    expect(code).not.toContain('a&nbsp;b');
  });
  it('a text-only slot fallback decodes character references', () => {
    expect(emit('<slot name="fb">a &amp; b</slot>')).toContain('"a & b"');
  });
  it('an r-match host ladder keeps a no-break space inside a string literal', () => {
    const code = emit('<p r-match="$props.k"><template r-case="\'x \'">x</template><template r-default>d</template></p>');
    expect(code).not.toContain("'x&nbsp;'");
  });
});
