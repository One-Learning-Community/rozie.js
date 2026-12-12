/**
 * data-table 0.11.0 wave (item 3) — static template text renders literally on Angular.
 *
 * Under Angular's control-flow syntax `@` followed by a name opens a block, `}` closes one, and
 * `{` opens an ICU expansion, so `<p>a { b } c</p>` failed to compile. Static text writes `{`,
 * `}` and `@` as character references (Angular's own advice in those errors), which Angular
 * decodes back to the literal character.
 */
import { parse as babelParse } from '@babel/parser';
import { parseTemplate } from '@angular/compiler';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitAngular } from '../../emitAngular.js';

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

/** The component's template, as the TS template literal's cooked value. */
function emitTemplate(src: string): string {
  const { ast } = parse(src, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  const code = emitAngular(ir, { filename: 'Test.rozie', source: src }).code;
  const file = babelParse(code, { sourceType: 'module', plugins: ['typescript', 'decorators'] });
  let template: string | null = null;
  const visit = (n: any): void => {
    if (!n || typeof n !== 'object' || template !== null) return;
    if (Array.isArray(n)) return n.forEach(visit);
    if (n.type === 'ObjectProperty' && n.key?.name === 'template' && n.value.type === 'TemplateLiteral') {
      template = n.value.quasis.map((q: any) => q.value.cooked).join('');
      return;
    }
    for (const k of Object.keys(n)) if (k !== 'loc') visit(n[k]);
  };
  visit(file.program);
  if (template === null) throw new Error('no template');
  return template;
}

/** The text each `<p class="tN">` renders, read from Angular's own parse (`#` = an expression). */
function renderedTexts(template: string): { errors: string[]; texts: Record<string, string> } {
  const parsed = parseTemplate(template, 'Test.html', { preserveWhitespaces: false });
  const texts: Record<string, string> = {};
  const textOf = (nodes: any[]): string =>
    nodes
      .map((n: any) => {
        if (n.constructor.name === 'Text') return n.value;
        if (n.value?.ast && Array.isArray(n.value.ast.strings)) return n.value.ast.strings.join('#');
        return '';
      })
      .join('');
  const walk = (nodes: any[]): void => {
    for (const n of nodes ?? []) {
      if (!n) continue;
      const cls = Array.isArray(n.attributes) ? n.attributes.find((a: any) => a.name === 'class') : null;
      if (cls && /^t\d+$/.test(cls.value)) texts[cls.value] = textOf(n.children ?? []);
      walk(n.children);
      walk(n.branches);
    }
  };
  walk(parsed.nodes);
  return { errors: (parsed.errors ?? []).map((e: any) => e.msg), texts };
}

describe('Angular static template text renders literally', () => {
  const { errors, texts } = renderedTexts(emitTemplate(SRC));
  it('the template parses without errors', () => {
    expect(errors).toEqual([]);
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
  it('is printed as written', () => {
    const template = emitTemplate(RAW_SRC);
    expect(template).toContain(RAW_CSS);
    expect(template).toContain(RAW_JSON);
    expect(template).toContain('&#123; p &#125;');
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
  it('mean their character, read from Angular\'s own parse', () => {
    const parsed = parseTemplate(emitTemplate(REF_SRC), 'Test.html', { preserveWhitespaces: false });
    expect((parsed.errors ?? []).map((e: any) => e.msg)).toEqual([]);
    let span: any = null;
    const walk = (nodes: any[]): void => {
      for (const n of nodes ?? []) {
        if (!n || span) continue;
        if (n.name === 'span') { span = n; return; }
        walk(n.children);
      }
    };
    walk(parsed.nodes);
    const attrs: Record<string, string> = {};
    for (const a of span.attributes) if (a.name.startsWith('data-') && !a.name.startsWith('data-rozie')) attrs[a.name] = a.value;
    expect(attrs).toEqual(REF_ATTRS);
    expect(span.children.map((c: any) => (c.constructor.name === 'Text' ? c.value : '#')).join('')).toBe(REF_TEXT);
  });
});

describe('the static parts of an interpolated attribute (fix round 2, G2/G3)', () => {
  // A `"` from a single-quoted source value ended the double-quoted `[attr.x]="…"`; it is
  // written as `&quot;`, which Angular decodes before it reads the expression (as `&amp;`).
  it('keep a double quote without breaking the template', () => {
    const template = emitTemplate(`<rozie name="MixProbe"><data>{ hi: 'hi' }</data><template><div><span data-mix="a &amp; {{ $data.hi }} &lt;d" data-mix-q='say "{{ $data.hi }}"'>s</span></div></template></rozie>`);
    const parsed = parseTemplate(template, 'Test.html', { preserveWhitespaces: false });
    expect((parsed.errors ?? []).map((e: any) => e.msg)).toEqual([]);
    expect(template).toContain('say &quot;');
  });
});
