/**
 * Fix round 3 (0.11 wave) — character references in static attribute values and static text,
 * Vue. Every probe compiles with Vue's own compiler, and the value Vue reads is what an HTML
 * parser reads from the source: a plain value stays a static attribute, the static part of an
 * interpolated value is the bound template literal's static text (Vue decodes the attribute, then
 * parses the expression), and static text stays text.
 */
import { parseExpression } from '@babel/parser';
import { compileTemplate, parse as parseSfc } from '@vue/compiler-sfc';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { PROBE_CASES } from '../../../../core/tests/helpers/characterReferenceProbes.js';
import { emitVue } from '../emitVue.js';

function compile(src: string): string {
  const { ast } = parse(src, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitVue(ir, { filename: 'Test.rozie', source: src }).code;
}

/** What the probe reads as in Vue's compiled template, or a description of what went wrong. */
function probeReading(kind: string, sfc: string): string {
  const { descriptor, errors } = parseSfc(sfc, { filename: 'Test.vue' });
  const compiled = compileTemplate({ source: descriptor.template!.content, filename: 'Test.vue', id: 'x' });
  const all = [...errors, ...compiled.errors].map((e: any) => (typeof e === 'string' ? e : e.message));
  if (all.length > 0) return `<errors: ${all.join('; ')}>`;
  let el: any = null;
  const visit = (n: any): void => {
    if (!n || typeof n !== 'object' || el) return;
    if (n.type === 1 && n.props.some((p: any) => p.type === 6 && p.name === 'class' && p.value?.content === 'probe')) {
      el = n;
      return;
    }
    for (const c of n.children ?? []) visit(c);
  };
  // The parse AST (before transforms rewrite the expression), from the compile that reported no errors.
  visit(descriptor.template!.ast);
  if (!el) return '<no probe element>';
  if (kind === 'text') return el.children.map((c: any) => (c.type === 2 ? c.content : '<expression>')).join('');
  if (kind === 'plain') {
    const attr = el.props.find((p: any) => p.name === 'title');
    return attr?.type === 6 ? attr.value.content : '<not a static attribute>';
  }
  const bind = el.props.find((p: any) => p.type === 7 && p.arg?.content === 'title');
  if (!bind) return '<no bound title>';
  let tl: any;
  try {
    tl = parseExpression(bind.exp.content);
  } catch (e) {
    return `<expression does not parse: ${(e as Error).message}>`;
  }
  if (tl.type !== 'TemplateLiteral' || tl.expressions.length !== 1 || tl.quasis[1].value.cooked !== '') {
    return '<not one static part + one expression>';
  }
  return tl.quasis[0].value.cooked;
}

describe('Vue: character references in static values and text (fix round 3)', () => {
  for (const probe of PROBE_CASES) {
    it(`${probe.label} reads as ${JSON.stringify(probe.expected)}`, () => {
      expect(probeReading(probe.kind, compile(probe.source))).toBe(probe.expected);
    });
  }
});
