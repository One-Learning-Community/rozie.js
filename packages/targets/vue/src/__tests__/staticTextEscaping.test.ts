/**
 * data-table 0.11.0 wave (item 3) — static template text renders literally on Vue.
 *
 * Vue's only text syntax is `{{ }}`, and a Rozie `{{ }}` is its own interpolation node, so static
 * text cannot form one. Checked against Vue's own compiler: the template compiles without errors
 * and each `<p class="tN">` holds the authored text.
 */
import { compileTemplate, parse as parseSfc } from '@vue/compiler-sfc';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitVue } from '../emitVue.js';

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
  return emitVue(ir, { filename: 'Test.rozie', source: src }).code;
}

/** The text each `<p class="tN">` renders, read from Vue's own parse (`#` = an interpolation). */
function renderedTexts(sfc: string): { errors: string[]; texts: Record<string, string> } {
  const { descriptor, errors } = parseSfc(sfc, { filename: 'Test.vue' });
  const template = descriptor.template!;
  const compiled = compileTemplate({ source: template.content, filename: 'Test.vue', id: 'x' });
  const texts: Record<string, string> = {};
  const visit = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 1) {
      const cls = n.props.find((p: any) => p.type === 6 && p.name === 'class');
      const name = cls?.value?.content;
      if (name && /^t\d+$/.test(name)) {
        texts[name] = n.children.map((c: any) => (c.type === 2 ? c.content : c.type === 5 ? '#' : '')).join('');
      }
    }
    for (const c of n.children ?? []) visit(c);
  };
  visit(template.ast);
  return {
    errors: [...errors, ...compiled.errors].map((e: any) => (typeof e === 'string' ? e : e.message)),
    texts,
  };
}

describe('Vue static template text renders literally', () => {
  const { errors, texts } = renderedTexts(compile(SRC));
  it('the template compiles without errors', () => {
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
const RAW_CSS = ".a { color: red } a > b { x: '@y' } @media (x) { .c { y: 1 } } .d::after { content: '&amp;' }";
const RAW_JSON = '{ "s": "a<b & c", "t": "@if {y}" }';
const RAW_SRC =
  '<rozie name="RawProbe"><template><div><style>' + RAW_CSS + '</style><script type="application/json">' +
  RAW_JSON + '</script><p>{ p }</p></div></template></rozie>';

describe('raw text in a template <style> / <script> (fix round 1, F9)', () => {
  it('renders through <component is> with the text as a v-text string literal', () => {
    const code = compile(RAW_SRC);
    const attr = (s: string) => JSON.stringify(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    expect(code).toContain(`<component is="style"`);
    expect(code).toContain(`v-text="${attr(RAW_CSS)}"`);
    expect(code).toContain(`<component is="script" type="application/json"`);
    expect(code).toContain(`v-text="${attr(RAW_JSON)}"`);
  });
});
