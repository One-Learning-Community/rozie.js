// `<template r-if>` / `r-else-if` / `r-else` is a non-rendering group, as on Vue: its children are
// the branch body. Lowered as an element it became a literal, inert <template> on the five non-Vue
// targets (content in a DocumentFragment, never shown). Found by the WhitespaceParity
// `tpl-rif-edge` case (data-table 0.10.x fix round 1).
import { describe, it, expect } from 'vitest';
import { parse } from '../../src/parse.js';
import { lowerToIR } from '../../src/ir/lower.js';
import { createDefaultRegistry } from '../../src/modifiers/registerBuiltins.js';

function conditional(src: string) {
  const result = parse(src, { filename: 'template-if.rozie' });
  if (!result.ast) throw new Error('parse() returned null AST');
  const { ir } = lowerToIR(result.ast, { modifierRegistry: createDefaultRegistry() });
  const found: any[] = [];
  const visit = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'TemplateConditional') found.push(n);
    for (const v of Object.values(n)) (Array.isArray(v) ? v : [v]).forEach(visit);
  };
  visit(ir?.template);
  return found[0];
}

const kinds = (body: any[]) =>
  body.filter((n) => !(n.type === 'TemplateStaticText' && n.formatting)).map((n) => (n.type === 'TemplateElement' ? n.tagName : n.type));

describe('<template r-if> lowering', () => {
  it('lifts the children of each <template> branch into the branch body', () => {
    const c = conditional(`<rozie name="T"><data>{ n: 1 }</data><template><div>
      <template r-if="$data.n > 1"><b>many</b> {{ $data.n }}</template>
      <template r-else-if="$data.n === 1">one</template>
      <template r-else><i>none</i></template>
    </div></template></rozie>`);
    expect(c.branches.map((b: any) => kinds(b.body))).toEqual([
      ['b', 'TemplateStaticText', 'TemplateInterpolation'],
      ['TemplateStaticText'],
      ['i'],
    ]);
  });

  it('keeps an element branch, and a <template> carrying other attributes, as elements', () => {
    const c = conditional(`<rozie name="T"><data>{ n: 1 }</data><template><div>
      <p r-if="$data.n">a</p>
      <template r-else class="x">b</template>
    </div></template></rozie>`);
    expect(c.branches.map((b: any) => kinds(b.body))).toEqual([['p'], ['template']]);
  });

  it('an empty <template r-if> stays an element (no empty branch body)', () => {
    const c = conditional(`<rozie name="T"><data>{ n: 1 }</data><template><div><template r-if="$data.n"></template></div></template></rozie>`);
    expect(c.branches[0].body.length).toBe(1);
  });
});

// Final fix wave B3 — whitespace after the last branch of a chain is the next sibling, not part of
// the chain (it was swallowed: `<b r-if>Total</b>⏎{{ n }}` rendered "Total3").
describe('r-if chain lookahead', () => {
  function rootKids(inner: string): any[] {
    const result = parse(`<rozie name="T"><data>{ n: 1 }</data><template><p>${inner}</p></template></rozie>`, { filename: 't.rozie' });
    const { ir } = lowerToIR(result.ast!, { modifierRegistry: createDefaultRegistry() });
    return (ir!.template as any).children;
  }
  it('keeps the space after a lone r-if element', () => {
    const kids = rootKids('<b r-if="$data.n">Total</b>\n  {{ $data.n }}');
    expect(kids.map((k: any) => k.type)).toEqual(['TemplateConditional', 'TemplateStaticText', 'TemplateInterpolation']);
    expect(kids[1].text).toBe(' ');
  });
  it('keeps the space after an r-if / r-else chain', () => {
    const kids = rootKids('<b r-if="$data.n">a</b>\n<i r-else>b</i> <u>c</u>');
    expect(kids.map((k: any) => k.type)).toEqual(['TemplateConditional', 'TemplateStaticText', 'TemplateElement']);
  });
});
