/**
 * Fix round 3 (0.11 wave) — character references in static attribute values and static text,
 * Solid. Every probe compiles, and the value read from Babel's JSX parse is what an HTML parser
 * reads from the source: a plain value stays a string attribute, the static part of an
 * interpolated value is the template literal's static text (nothing decodes a JS string), and
 * static text stays JSX text.
 */
import { parse as babelParse } from '@babel/parser';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { PROBE_CASES } from '../../../../core/tests/helpers/characterReferenceProbes.js';
import { emitSolid } from '../emitSolid.js';

function compile(src: string): string {
  const { ast } = parse(src, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitSolid(ir, { filename: 'Test.rozie', source: src }).code;
}

/** The `class="probe"` element of the parsed output. */
function probeElement(code: string): any {
  const file = babelParse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
  let found: any = null;
  const visit = (n: any): void => {
    if (!n || typeof n !== 'object' || found) return;
    if (Array.isArray(n)) return n.forEach(visit);
    if (n.type === 'JSXElement') {
      const cls = n.openingElement.attributes.find((a: any) => a.name?.name === 'class');
      const v = cls?.value?.type === 'JSXExpressionContainer' ? cls.value.expression : cls?.value;
      if (v?.type === 'StringLiteral' && v.value === 'probe') {
        found = n;
        return;
      }
    }
    for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'extra') visit(n[k]);
  };
  visit(file.program);
  if (!found) throw new Error('no probe element');
  return found;
}

/** What the probe reads as, or a description of a shape that is not static. */
function probeReading(kind: string, el: any): string {
  if (kind === 'text') {
    return el.children
      .map((c: any) =>
        c.type === 'JSXText' ? c.value : c.expression?.type === 'StringLiteral' ? c.expression.value : '<expression>',
      )
      .join('');
  }
  const title = el.openingElement.attributes.find((a: any) => a.name?.name === 'title');
  if (!title) return '<no title>';
  if (kind === 'plain') return title.value?.type === 'StringLiteral' ? title.value.value : `<${title.value?.type}>`;
  const tl = title.value?.expression;
  if (tl?.type !== 'TemplateLiteral' || tl.expressions.length !== 1 || tl.quasis[1].value.cooked !== '') {
    return `<not one static part + one expression>`;
  }
  return tl.quasis[0].value.cooked;
}

describe('Solid: character references in static values and text (fix round 3)', () => {
  for (const probe of PROBE_CASES) {
    it(`${probe.label} reads as ${JSON.stringify(probe.expected)}`, () => {
      expect(probeReading(probe.kind, probeElement(compile(probe.source)))).toBe(probe.expected);
    });
  }
});

describe('Solid: the class paths decode too (fix round 3, R6)', () => {
  it('a static class and the static parts of an interpolated class are decoded', () => {
    const one = compile(
      `<rozie name="ClassProbe"><data>{ e: 'z' }</data><template><div><span class="a&amp;b x-{{ $data.e }} &lt;c"></span><i class="s&amp;t"></i></div></template></rozie>`,
    );
    expect(one).toContain('`a&b x-${');
    expect(one).toContain('} <c`');
    expect(one).toContain('class={"s&t"}');
  });
});
