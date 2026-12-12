/**
 * data-table 0.11.0 wave (item 3) — static template text renders literally on Lit.
 *
 * Lit's template is a JS template literal, so a backtick ended it, `${` opened an expression and
 * a backslash started an escape: `<p>tick ` dollar ${ y }</p>` did not compile or rendered the
 * wrong text. Static text escapes those three; the rest is HTML the browser decodes.
 */
import { parse as babelParse } from '@babel/parser';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitLit } from '../../emitLit.js';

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
  return emitLit(ir, { filename: 'Test.rozie', source: src }).code;
}

function decodeHtml(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * The text each `<p class="tN">` renders: every `html` template's strings as lit-html receives
 * them (the cooked quasis, `#` for each expression), then the element's HTML text decoded.
 */
function renderedTexts(code: string): Record<string, string> {
  const file = babelParse(code, { sourceType: 'module', plugins: ['typescript', 'decorators'] });
  const templates: string[] = [];
  const visit = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(visit);
    if (n.type === 'TaggedTemplateExpression' && n.tag.type === 'Identifier' && n.tag.name === 'html') {
      templates.push(n.quasi.quasis.map((q: any) => q.value.cooked).join('#'));
    }
    for (const k of Object.keys(n)) if (k !== 'loc') visit(n[k]);
  };
  visit(file.program);
  const texts: Record<string, string> = {};
  for (const t of templates) {
    for (const m of t.matchAll(/<(p|pre) class="(t\d+)"[^>]*>([\s\S]*?)<\/\1>/g)) texts[m[2]!] = decodeHtml(m[3]!);
  }
  return texts;
}

describe('Lit static template text renders literally', () => {
  let texts: Record<string, string> = {};
  let error: unknown = null;
  try {
    texts = renderedTexts(compile(SRC));
  } catch (e) {
    error = e;
  }
  it('the emitted module parses', () => {
    expect(error).toBeNull();
  });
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
  it('is printed as written (only the template literal\'s own escapes)', () => {
    const code = compile(RAW_SRC);
    expect(code).toContain(RAW_CSS);
    expect(code).toContain(RAW_JSON);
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
  // Lit's template is HTML the browser parses, which decodes references (and keeps a bare `&`),
  // so the values are written as the author wrote them, with only `"` turned into `&quot;`. The
  // browser case is raw-text-parity.spec.ts.
  it('are written as authored, for the browser to decode', () => {
    const code = compile(REF_SRC);
    expect(code).toContain('data-amp="a &amp; b"');
    expect(code).toContain('data-bare="a & b"');
    expect(code).toContain('data-quote="say &quot;hi&quot;"');
    expect(code).toContain(`data-apos="it's"`);
    expect(code).toContain('data-lt="1 &lt; 2"');
    expect(code).toContain('data-num="&#123;x&#125;"');
    expect(code).toContain('>a &amp; b &lt; c &#123;d&#125; e & f</span>');
    expect(Object.keys(REF_ATTRS).length + REF_TEXT.length).toBeGreaterThan(0);
  });
});
