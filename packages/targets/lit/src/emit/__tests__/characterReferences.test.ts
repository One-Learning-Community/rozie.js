/**
 * Fix round 3 (0.11 wave) — character references in static attribute values and static text,
 * Lit. Lit leaves decoding to the browser: the `html` template's strings are parsed as HTML, and
 * an attribute with a binding is split on lit-html's marker after the browser has parsed (and
 * decoded) the value. This suite rebuilds what lit-html hands the browser (the cooked strings,
 * joined with a marker) and reads it with HTML rules (core's decoders, checked against parse5),
 * so every probe must already be in the form the browser reads correctly. The six-target browser
 * case in raw-text-parity.spec.ts is the end-to-end check.
 */
import { parse as babelParse } from '@babel/parser';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import {
  decodeAttributeValue,
  decodeCharacterReferences,
} from '../../../../../core/src/emit/jsxBoundaryWhitespace.js';
import { PROBE_CASES } from '../../../../../core/tests/helpers/characterReferenceProbes.js';
import { emitLit } from '../../emitLit.js';

// lit-html's attribute marker shape (`lit$<digits>$`).
const MARKER = 'lit$123456$';

function compile(src: string): string {
  const { ast } = parse(src, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitLit(ir, { filename: 'Test.rozie', source: src }).code;
}

/** What the probe reads as once the browser parses the template, or what went wrong. */
function probeReading(kind: string, code: string): string {
  let file: any;
  try {
    file = babelParse(code, { sourceType: 'module', plugins: ['typescript', 'decorators'] });
  } catch (e) {
    return `<module does not parse: ${(e as Error).message}>`;
  }
  const templates: string[] = [];
  const visit = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(visit);
    if (n.type === 'TaggedTemplateExpression' && n.tag.type === 'Identifier' && n.tag.name === 'html') {
      templates.push(n.quasi.quasis.map((q: any) => q.value.cooked).join(MARKER));
    }
    for (const k of Object.keys(n)) if (k !== 'loc') visit(n[k]);
  };
  visit(file.program);
  for (const t of templates) {
    if (kind === 'text') {
      const m = /<p class="probe"[^>]*>([^<]*)<\/p>/.exec(t);
      if (m) return m[1]!.includes(MARKER) ? '<expression>' : decodeCharacterReferences(m[1]!);
      continue;
    }
    const m = /<span class="probe"[^>]*?\stitle="([^"]*)"/.exec(t);
    if (!m) continue;
    const value = decodeAttributeValue(m[1]!);
    if (kind === 'plain') return value.includes(MARKER) ? '<not static>' : value;
    const parts = value.split(MARKER);
    return parts.length === 2 && parts[1] === '' ? parts[0]! : '<not one static part + one expression>';
  }
  return '<no probe element>';
}

describe('Lit: character references in static values and text (fix round 3)', () => {
  for (const probe of PROBE_CASES) {
    it(`${probe.label} reads as ${JSON.stringify(probe.expected)}`, () => {
      expect(probeReading(probe.kind, compile(probe.source))).toBe(probe.expected);
    });
  }
});
