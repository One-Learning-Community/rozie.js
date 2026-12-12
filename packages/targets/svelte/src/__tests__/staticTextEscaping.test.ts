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
// Round 4 (C4): a `{{ }}` in raw text is text too, never an interpolation.
const RAW_CSS = ".a { color: red } a > b { x: '@y' } @media (x) { .c { y: 1 } } .d::after { content: '&amp;' } .e::after { content: '{{ $data.c }}' }";
const RAW_JSON = '{ "s": "a<b & c", "t": "@if {y}", "u": "{{$data.c}}" }';
const RAW_SRC =
  '<rozie name="RawProbe"><data>{ c: "c" }</data><template><div><style>' + RAW_CSS + '</style><script type="application/json">' +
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

// Fix round 2 (G2, G3): an author writes HTML, so a character reference in a static attribute value
// or in static text means its character, a bare `&` is itself, and a `"` / `'` in a value arrives
// as written. Same probe in all six target suites.
const REF_SRC =
  `<rozie name="RefProbe"><template><div><span class="r1" data-amp="a &amp; b" data-bare="a & b" data-quote='say "hi"' data-apos="it's" data-lt="1 &lt; 2" data-num="&#123;x&#125;">a &amp; b &lt; c &#123;d&#125; e & f</span></div></template></rozie>`;
const REF_ATTRS: Record<string, string> = {
  'data-amp': 'a & b',
  'data-bare': 'a & b',
  'data-quote': 'say "hi"',
  'data-apos': "it's",
  'data-lt': '1 < 2',
  'data-num': '{x}',
};
const REF_TEXT = 'a & b < c {d} e & f';

describe('character references in static attributes and text (fix round 2, G3)', () => {
  it('mean their character, read from Svelte\'s own parse', () => {
    const ast = svelteParse(compile(REF_SRC), { modern: true }) as any;
    let span: any = null;
    const visit = (n: any): void => {
      if (!n || typeof n !== 'object' || span) return;
      if (Array.isArray(n)) return n.forEach(visit);
      if (n.type === 'RegularElement' && n.name === 'span') { span = n; return; }
      for (const k of Object.keys(n)) if (k !== 'parent' && k !== 'metadata') visit(n[k]);
    };
    visit(ast.fragment);
    const attrs: Record<string, string> = {};
    for (const a of span.attributes) {
      if (a.type === 'Attribute' && a.name.startsWith('data-') && !a.name.startsWith('data-rozie')) {
        attrs[a.name] = Array.isArray(a.value) && a.value.every((v: any) => v.type === 'Text')
          ? a.value.map((v: any) => v.data).join('')
          : 'NOT STATIC TEXT';
      }
    }
    expect(attrs).toEqual(REF_ATTRS);
    const text = span.fragment.nodes
      .map((c: any) => (c.type === 'Text' ? c.data : c.type === 'ExpressionTag' && c.expression.type === 'Literal' ? String(c.expression.value) : '#'))
      .join('');
    expect(text).toBe(REF_TEXT);
  });
});

describe('the static parts of an interpolated attribute (fix round 2, G3)', () => {
  // They become a JS template literal, which nothing decodes, so a character reference is
  // decoded at emit (a bare `&` stays itself), as the HTML-parsed targets do.
  it('mean their character', () => {
    const code = compile(`<rozie name="MixProbe"><data>{ hi: 'hi' }</data><template><div><span data-mix="a &amp; {{ $data.hi }} &lt;d" data-mix-q='say "{{ $data.hi }}"'>s</span></div></template></rozie>`);
    expect(code).toMatch(/data-mix=\{`a & \$\{[^}]*\} <d`\}/);
    expect(code).toMatch(/data-mix-q=\{`say "\$\{[^}]*\}"`\}/);
  });
});
