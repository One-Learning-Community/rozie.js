/**
 * Gate A (data-table 0.10.x patch) — template whitespace is the same on every target, with Vue's
 * condense rules as the reference. Core normalises the text nodes once
 * (ir/lowerers/condenseWhitespace.ts); Angular must emit them so its own whitespace removal
 * (`preserveWhitespaces: false`, the default) leaves what Vue renders: one space between an
 * interpolation or text and an element on the next line, nothing between two elements on separate
 * lines, ONE space between two elements on one line (Angular deleted it: `&ngsp;` keeps it), and
 * <pre> verbatim (the template re-indent used to add spaces after each of its line breaks).
 * Checked against Angular's own template parser, so the assertions are about rendered text.
 */
import { parseTemplate } from '@angular/compiler';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitAngular } from '../../emitAngular.js';

function emitTemplate(src: string): string {
  const { ast } = parse(src, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  const code = emitAngular(ir, { filename: 'Test.rozie', source: src }).code;
  const start = code.indexOf('template: `') + 'template: `'.length;
  return code.slice(start, code.indexOf('`,', start));
}

// The text Angular renders for each text/interpolation node (static strings joined, each
// expression shown as `{}`), per element with a class, after its whitespace handling.
function renderedTextsByClass(template: string): Record<string, string[]> {
  const parsed = parseTemplate(template, 'Test.html', { preserveWhitespaces: false });
  expect(parsed.errors ?? []).toEqual([]);
  const out: Record<string, string[]> = {};
  const collect = (nodes: any[], into: string[]): void => {
    for (const n of nodes) {
      if (!n) continue;
      if (typeof n.value === 'string' && n.constructor.name === 'Text') into.push(n.value);
      else if (n.value && n.value.ast && Array.isArray(n.value.ast.strings)) into.push(n.value.ast.strings.join('{}'));
      if (Array.isArray(n.children)) collect(n.children, into);
      if (Array.isArray(n.branches)) collect(n.branches, into);
    }
  };
  const walk = (nodes: any[]): void => {
    for (const n of nodes) {
      if (!n) continue;
      const cls = Array.isArray(n.attributes) ? n.attributes.find((a: any) => a.name === 'class') : null;
      if (cls && cls.value.length === 1) {
        out[cls.value] = [];
        collect(n.children ?? [], out[cls.value]!);
      } else if (Array.isArray(n.children)) walk(n.children);
    }
  };
  walk(parsed.nodes);
  return out;
}

const SRC = `<rozie name="WsParity">
<data>{ n: 3, list: [1, 2] }</data>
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
  <button class="i">
    {{ $data.n }}
  </button>
  <span class="j">
    {{ $data.n }} left
  </span>
  <span class="k"><b r-if="$data.n">
    {{ $data.n }}
  </b></span>
  <span class="l"><b>a</b> <i>b</i></span>
  <span class="m"><b>a</b>&nbsp;<i>b</i></span>
  <span class="n">x<template r-if="$data.n"> {{ $data.n }} </template>y</span>
  <span class="p">x<template r-for="it in $data.list" :key="it">
    {{ it }}
  </template>y</span>
  <span class="r"><b r-if="$data.n">a</b> <i>b</i></span>
  <span class="s"><i r-for="it in $data.list" :key="it">{{ it }}</i> <u>c</u></span>
  <pre class="q">

x</pre>
</div>
</template>
</rozie>`;

describe('Angular template whitespace parity (Gate A)', () => {
  it('renders each shape as Vue does', () => {
    expect(renderedTextsByClass(emitTemplate(SRC))).toEqual({
      a: ['{} ', 'items'],
      b: ['items', ' {}'],
      c: ['Total ', 'items'],
      d: ['items', ' left'],
      e: ['a', 'b'],
      f: ['a', ' ', 'b'],
      g: ['a  b\n  c '],
      h: ['a', '\n', 'b'],
      // An interpolation alone between line breaks: the edge line breaks render nothing on Vue,
      // so they must not fold into Angular's text node (which would render " 3 ").
      i: ['{}'],
      j: ['{} left '],
      k: ['{}'],
      // A no-break space is not whitespace to HTML or to Vue's condense: it renders as itself, and
      // must not become Angular's \`&ngsp;\` (an ordinary space).
      l: ['a', '\u00a0', 'b'],
      m: ['a', '\u00a0', 'b'],
      // <template r-if> is a non-rendering group: its edge spaces are first/last-child
      // whitespace, which renders nothing.
      n: ['x', '{}', 'y'],
      // Final fix wave B5: an @for body that starts or ends with text gets no newline padding.
      p: ['x', '{}', 'y'],
      // B6: HTML drops ONE line break after <pre>; a second, authored blank line stays.
      q: ['\nx'],
      // Final fix wave: one space between a block (@if / @for) and the element after it. Angular
      // drops a whitespace-only text node that follows a block, even an `&ngsp;` one.
      r: ['a', ' ', 'b'],
      s: ['{}', ' ', 'c'],
    });
  });
});
