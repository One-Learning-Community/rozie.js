/**
 * data-table 0.11.0 wave (item 3) — static template text renders literally on Svelte.
 *
 * Svelte reads `{` in text as the start of an expression tag, so `<p>a { b } c</p>` rendered the
 * value of `b` (or failed to compile). Static text writes `{` and `}` as character references,
 * and a raw `<` (which Svelte would read as a tag) as `&lt;`.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { parse as svelteParse } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { emitSvelte } from '../emitSvelte.js';

// Static template text with characters that are syntax in some target's template language
// (data-table 0.11.0 wave, item 3). The same fixture is used by all six target suites; each
// renders `<p class="tN">` to the text below (`#` marks a Rozie `{{ }}` interpolation).
const SRC = `<rozie name="TextEscapeProbe">
<data>{ x: 1, show: true }</data>
<template>
<div>
  <p class="t1">a { b } c</p>
  <p class="t2">a { b } {{ $data.x }}</p>
  <p class="t3">lt &lt; gt &gt; amp &amp;</p>
  <p class="t4">tick \` dollar \${ y } back \\ slash</p>
  <p class="t5">mail a@b.c and @if (x) { y }</p>
  <p class="t6">close }} and {</p>
  <p class="t7">a { {{ $data.x }} }</p>
  <p class="t8">raw > gt and 1 < 2</p>
  <pre class="t9">{ pre } \`\${x}\` \\</pre>
  <p class="t10" r-if="$data.show">inside { b } @else</p>
</div>
</template>
</rozie>`;

const EXPECTED: Record<string, string> = {
  t1: 'a { b } c',
  t2: 'a { b } #',
  t3: 'lt < gt > amp &',
  t4: 'tick ` dollar ${ y } back \\ slash',
  t5: 'mail a@b.c and @if (x) { y }',
  t6: 'close }} and {',
  t7: 'a { # }',
  t8: 'raw > gt and 1 < 2',
  t9: '{ pre } `${x}` \\',
  t10: 'inside { b } @else',
};

function compile(src: string): string {
  const { ast } = parse(src, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitSvelte(ir, { filename: 'Test.rozie', source: src }).code;
}

/** The text each `<p class="tN">` renders, read from Svelte's own parse (`#` = an expression). */
function renderedTexts(code: string): Record<string, string> {
  const ast = svelteParse(code, { modern: true }) as any;
  const out: Record<string, string> = {};
  const visit = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(visit);
    if (n.type === 'RegularElement') {
      const cls = n.attributes.find((a: any) => a.name === 'class');
      const name = Array.isArray(cls?.value) && cls.value[0]?.type === 'Text' ? cls.value[0].data : null;
      if (name && /^t\d+$/.test(name)) {
        out[name] = n.fragment.nodes
          .map((c: any) =>
            c.type === 'Text'
              ? c.data
              : c.type === 'ExpressionTag' && c.expression.type === 'Literal'
                ? String(c.expression.value)
                : '#',
          )
          .join('');
      }
    }
    for (const k of Object.keys(n)) if (k !== 'parent' && k !== 'metadata') visit(n[k]);
  };
  visit(ast.fragment);
  return out;
}

describe('Svelte static template text renders literally', () => {
  const code = compile(SRC);
  const texts = renderedTexts(code);
  for (const [cls, text] of Object.entries(EXPECTED)) {
    it(`<p class="${cls}"> renders ${JSON.stringify(text)}`, () => {
      expect(texts[cls]).toBe(text);
    });
  }
});

// Fix round 1 (F9): `<style>` / `<script>` written inside a template hold HTML raw text. None of
// the static-text escaping above may reach it: the CSS / JSON must arrive exactly as written.
const RAW_CSS = ".a { color: red } a > b { x: '@y' } @media (x) { .c { y: 1 } } .d::after { content: '&amp;' }";
const RAW_JSON = '{ "s": "a<b & c", "t": "@if {y}" }';
const RAW_SRC =
  '<rozie name="RawProbe"><template><div><style>' + RAW_CSS + '</style><script type="application/json">' +
  RAW_JSON + '</script><p>{ p }</p></div></template></rozie>';

describe('raw text in a template <style> / <script> (fix round 1, F9)', () => {
  it('is printed as written, and Svelte still parses the component', () => {
    const code = compile(RAW_SRC);
    expect(code).toContain(RAW_CSS);
    expect(code).toContain(RAW_JSON);
    expect(code).toContain('&#123; p &#125;');
    expect(() => svelteParse(code, { modern: true })).not.toThrow();
  });
});

// Fix round 1 (F10, Svelte half): Svelte reads `{` in an attribute value as an expression tag, so
// `pattern="\d{3}"` rendered `\d3` and `title="{w}"` read an undefined `w`. A static value must
// be plain text to Svelte's parser, and arrive as written.
describe('static attribute values (fix round 1, F10)', () => {
  it('arrive as written', () => {
    const code = compile(
      `<rozie name="AttrProbe"><template><div><input class="a1" pattern="\\d{3}" title='say "hi" \\z \` \${y} {w} }' /></div></template></rozie>`,
    );
    const ast = svelteParse(code, { modern: true }) as any;
    const values: Record<string, unknown> = {};
    const visit = (n: any): void => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(visit);
      if (n.type === 'RegularElement' && n.name === 'input') {
        for (const a of n.attributes) {
          if (a.type !== 'Attribute') continue;
          values[a.name] = Array.isArray(a.value) && a.value.every((v: any) => v.type === 'Text')
            ? a.value.map((v: any) => v.data).join('')
            : 'NOT STATIC TEXT';
        }
      }
      for (const k of Object.keys(n)) if (k !== 'parent' && k !== 'metadata') visit(n[k]);
    };
    visit(ast.fragment);
    expect(values['pattern']).toBe('\\d{3}');
    expect(values['title']).toBe('say "hi" \\z ` ${y} {w} }');
  });
});
