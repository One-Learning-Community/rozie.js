/**
 * Fix round 3 (0.11 wave) — character references in static attribute values and static text,
 * Svelte. Every probe compiles with Svelte's own compiler, and the value Svelte reads is what an
 * HTML parser reads from the source: a plain value stays static text in the attribute (Svelte's
 * own decoder departs from HTML for `&#0;`, surrogates, out-of-range code points and `&#10;`, so
 * the value is decoded at emit), the static part of an interpolated value is the template
 * literal's static text, and static text stays text.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { compile as svelteCompile, parse as svelteParse } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { PROBE_CASES } from '../../../../core/tests/helpers/characterReferenceProbes.js';
import { emitSvelte } from '../emitSvelte.js';

function compile(src: string): string {
  const { ast } = parse(src, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitSvelte(ir, { filename: 'Test.rozie', source: src }).code;
}

/** What the probe reads as in Svelte's parse, or a description of what went wrong. */
function probeReading(kind: string, code: string): string {
  try {
    svelteCompile(code, { filename: 'Test.svelte', generate: 'client' });
  } catch (e) {
    return `<does not compile: ${(e as Error).message}>`;
  }
  const ast = svelteParse(code, { modern: true }) as any;
  let el: any = null;
  const visit = (n: any): void => {
    if (!n || typeof n !== 'object' || el) return;
    if (Array.isArray(n)) return n.forEach(visit);
    if (n.type === 'RegularElement') {
      const cls = n.attributes.find((a: any) => a.name === 'class');
      if (Array.isArray(cls?.value) && cls.value.length === 1 && cls.value[0].data === 'probe') {
        el = n;
        return;
      }
    }
    for (const k of Object.keys(n)) if (k !== 'parent' && k !== 'metadata') visit(n[k]);
  };
  visit(ast.fragment);
  if (!el) return '<no probe element>';
  if (kind === 'text') {
    return el.fragment.nodes
      .map((c: any) =>
        c.type === 'Text' ? c.data : c.type === 'ExpressionTag' && c.expression.type === 'Literal' ? String(c.expression.value) : '<expression>',
      )
      .join('');
  }
  const title = el.attributes.find((a: any) => a.name === 'title');
  if (!title) return '<no title>';
  const parts = Array.isArray(title.value) ? title.value : [title.value];
  if (kind === 'plain') {
    return parts.every((p: any) => p.type === 'Text') ? parts.map((p: any) => p.data).join('') : '<not static>';
  }
  const tl = parts.length === 1 && parts[0].type === 'ExpressionTag' ? parts[0].expression : null;
  if (tl?.type !== 'TemplateLiteral' || tl.expressions.length !== 1 || tl.quasis[1].value.cooked !== '') {
    return '<not one static part + one expression>';
  }
  return tl.quasis[0].value.cooked;
}

describe('Svelte: character references in static values and text (fix round 3)', () => {
  for (const probe of PROBE_CASES) {
    it(`${probe.label} reads as ${JSON.stringify(probe.expected)}`, () => {
      expect(probeReading(probe.kind, compile(probe.source))).toBe(probe.expected);
    });
  }
});
