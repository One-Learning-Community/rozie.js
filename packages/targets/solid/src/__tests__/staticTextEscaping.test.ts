/**
 * data-table 0.11.0 wave (item 3) — static template text renders literally on Solid.
 *
 * JSX reads `{` as the start of an expression and rejects a raw `}`, `<` or `>` in text, so
 * `<p>a { b } c</p>` emitted JSX that evaluated `b`. The JSX text boundary (`jsxText`) writes
 * those four characters as character references, which JSX decodes back.
 */
import { parse as babelParse } from '@babel/parser';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitSolid } from '../emitSolid.js';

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
  return emitSolid(ir, { filename: 'Test.rozie', source: src }).code;
}

/** The text each `<p class="tN">` renders, read from the parsed JSX (`#` = an expression). */
function renderedTexts(code: string): Record<string, string> {
  const file = babelParse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
  const out: Record<string, string> = {};
  const visit = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(visit);
    if (n.type === 'JSXElement') {
      const cls = n.openingElement.attributes.find((a: any) => a.name?.name === 'class');
      const v = cls?.value;
      const name = v?.type === 'StringLiteral' ? v.value : v?.expression?.type === 'StringLiteral' ? v.expression.value : null;
      if (name && /^t\d+$/.test(name)) {
        out[name] = n.children
          .map((c: any) =>
            c.type === 'JSXText'
              ? c.value
              : c.expression?.type === 'StringLiteral'
                ? c.expression.value
                : '#',
          )
          .join('');
      }
    }
    for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'extra') visit(n[k]);
  };
  visit(file.program);
  return out;
}

describe('Solid static template text renders literally', () => {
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
  // dom-expressions inlines a constant string CHILD into template HTML with `<` / `&` escaped,
  // which raw text never decodes — so the text goes through the `textContent` property.
  it('is set through textContent, as written', () => {
    const code = compile(RAW_SRC);
    expect(code).toContain(`textContent={${JSON.stringify(RAW_CSS)}}`);
    expect(code).toContain(`textContent={${JSON.stringify(RAW_JSON)}}`);
  });
});

// Fix round 1 (F10, JSX half): a JSX attribute string has no backslash escapes — `\` and every
// other character is literal, and only character references are decoded. A static value must
// therefore reach the DOM exactly as written (a `pattern` regex, a quote in a single-quoted value).
describe('static attribute values (fix round 1, F10)', () => {
  it('arrive as written', () => {
    const code = compile(
      `<rozie name="AttrProbe"><template><div><input class="a1" pattern="\\d{3}" title='say "hi" \\z \` \${y} {w}' /></div></template></rozie>`,
    );
    const ast = babelParse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
    const values: Record<string, string> = {};
    const walk = (n: unknown): void => {
      if (Array.isArray(n)) return n.forEach(walk);
      if (!n || typeof n !== 'object') return;
      const o = n as { type?: string; name?: { name?: string }; value?: { type?: string; value?: string } };
      if (o.type === 'JSXAttribute' && o.value?.type === 'StringLiteral' && o.name?.name) {
        values[o.name.name] = o.value.value as string;
      }
      Object.values(o).forEach(walk);
    };
    walk(ast.program);
    expect(values['pattern']).toBe('\\d{3}');
    expect(values['title']).toBe('say "hi" \\z ` ${y} {w}');
  });
});
