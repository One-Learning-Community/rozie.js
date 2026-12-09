/**
 * Gate A (data-table 0.10.x patch) — template whitespace is the same on every target, with Vue's
 * condense rules as the reference. Core normalises the text nodes once
 * (ir/lowerers/condenseWhitespace.ts); this target must emit them so they render as Vue does:
 * one space between an interpolation or text and an element on the next line, nothing between
 * two elements on separate lines, one space between two elements on one line, and <pre> verbatim.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitReact } from '../emitReact.js';

function compileTo(rozieSrc: string): string {
  const { ast } = parse(rozieSrc, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitReact(ir, { filename: 'Test.rozie', source: rozieSrc }).code.replace(/ data-rozie-s-[0-9a-f]+(="")?/g, '');
}

const SRC = `<rozie name="WsParity">
<data>{ n: 3 }</data>
<template>
<div class="ws">
  <span class="a">{{ $data.n }}
    <b>items</b></span>
  <span class="b"><b>items</b>
    {{ $data.n }}</span>
  <span class="c">Total
    <b>items</b></span>
  <span class="d"><b>items</b>
    left</span>
  <span class="e"><b>a</b>
    <i>b</i></span>
  <span class="f"><b>a</b> <i>b</i></span>
  <pre class="g">a  b
  c </pre>
  <pre class="h"><b>a</b>
<i>b</i></pre>
  <span class="i">x<span> Close </span>y</span>
  <span class="j"><slot name="fb"><b>a</b> <i>b</i></slot></span>
  <span class="k">x<slot name="fb3"> Close </slot>y</span>
</div>
</template>
</rozie>`;

describe('react template whitespace parity (Gate A)', () => {
  const code = compileTo(SRC);
  it('interpolation, line break, element: one space', () => {
    expect(code).toContain('<span className={"a"}>{n} <b>items</b></span>');
  });
  it('element, line break, interpolation: one space', () => {
    expect(code).toContain('<span className={"b"}><b>items</b> {n}</span>');
  });
  it('text, line break, element: one space', () => {
    expect(code).toContain('<span className={"c"}>Total <b>items</b></span>');
  });
  it('element, line break, text: one space', () => {
    expect(code).toContain('<span className={"d"}><b>items</b> left</span>');
  });
  it('element, line break, element: nothing (the line break is printed; JSX drops it)', () => {
    expect(code).toMatch(/<span className=\{"e"\}><b>a<\/b>\n\s*<i>b<\/i><\/span>/);
  });
  it('element, space, element on one line: one space', () => {
    expect(code).toContain('<span className={"f"}><b>a</b> <i>b</i></span>');
  });
  it('<pre> is emitted verbatim', () => {
    expect(code).toContain('<pre className={"g"}>{"a  b\\n  c "}</pre>');
  });
  it('<pre> keeps a line break between two elements', () => {
    expect(code).toContain('<pre className={"h"}><b>{"a"}</b>{"\\n"}<i>{"b"}</i></pre>');
  });
  it('slot fallback keeps the space between two elements', () => {
    expect(code).toContain('<><b>a</b> <i>b</i></>');
  });
  it('a text-only slot fallback keeps its edge spaces', () => {
    expect(code).toContain('" Close "');
  });
});
