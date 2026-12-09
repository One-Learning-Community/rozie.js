/**
 * Final fix wave B11 — the static parts of an interpolated attribute (`title="a {{ n }}⏎    b"`)
 * carried a raw line break into the emitted template literal, where the output's re-indent pass
 * could change the indentation of the next line. The break is written as an escape instead, so no
 * re-indent can reach the value.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitAngular } from '../../emitAngular.js';

describe('angular: interpolated attribute whitespace', () => {
  it('writes a line break in a static part as an escape', () => {
    const src = '<rozie name="T">\n<data>{ n: 3 }</data>\n<template>\n<div>\n  <section>\n    <span title="a {{ $data.n }}\n    b">z</span>\n  </section>\n</div>\n</template>\n</rozie>';
    const { ast } = parse(src, { filename: 'T.rozie' });
    const { ir } = lowerToIR(ast!, { modifierRegistry: createDefaultRegistry() });
    const code = emitAngular(ir!, { filename: 'T.rozie', source: src }).code;
    const line = code.split('\n').find((l) => l.includes('title'))!;
    expect(line).toMatch(/a \\?\$\{.*\}(\\n|&#10;) {4}b/);
  });
});
