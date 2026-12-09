/**
 * Final fix wave B2 — <pre>/<textarea> text is emitted as a JS string literal (JSX would re-flow
 * it), and a string literal does not decode HTML character references the way JSX text does:
 * `<pre>&lt;b&gt; a &amp; b</pre>` rendered the raw entities. B6 — core no longer drops the line
 * break after `<pre>`; Solid keeps it too, since it inlines the string into template HTML and that
 * parser drops one, so an authored second one survives.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitSolid } from '../emitSolid.js';

function emit(template: string): string {
  const src = `<rozie name="T">
<template>
<div>${template}</div>
</template>
</rozie>`;
  const { ast } = parse(src, { filename: 'T.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitSolid(ir, { filename: 'T.rozie', source: src }).code;
}

describe('solid: <pre> text', () => {
  it('decodes character references', () => {
    expect(emit('<pre>&lt;b&gt; a &amp; b &#65;&#x42;&nbsp;</pre>')).toContain('{"<b> a & b AB\u00a0"}');
  });
  it('keeps both leading line breaks: Solid inlines the string into template HTML, whose parser drops one', () => {
    expect(emit('<pre>\n\nx</pre>')).toContain('{"\\n\\nx"}');
  });
});
