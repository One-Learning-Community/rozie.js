/**
 * Final fix wave B2 — <pre>/<textarea> text is emitted as a JS string literal (JSX would re-flow
 * it), and a string literal does not decode HTML character references the way JSX text does:
 * `<pre>&lt;b&gt; a &amp; b</pre>` rendered the raw entities. B6 — the one line break HTML drops
 * after `<pre>` is dropped by this emitter, not by core, so a second one survives.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitReact } from '../emitReact.js';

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
  return emitReact(ir, { filename: 'T.rozie', source: src }).code;
}

describe('react: <pre> text', () => {
  it('decodes character references', () => {
    expect(emit('<pre>&lt;b&gt; a &amp; b &#65;&#x42;&nbsp;</pre>')).toContain('{"<b> a & b AB\u00a0"}');
  });
  it('drops one leading line break, not two', () => {
    expect(emit('<pre>\n\nx</pre>')).toContain('{"\\nx"}');
  });
});
