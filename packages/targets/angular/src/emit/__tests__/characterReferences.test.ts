/**
 * Fix round 3 (0.11 wave) — character references in static attribute values and static text,
 * Angular. Every probe parses with Angular's own template parser, and the value Angular reads is
 * what an HTML parser reads from the source. A plain value stays a static attribute, or (only
 * when it holds `{{`, which Angular would interpolate) a binding to a string literal; the static
 * part of an interpolated value is the bound template literal's static text; static text stays
 * text, or (only when it holds `{{`) an interpolation of a string literal. Nothing becomes a live
 * expression.
 */
import { parse as babelParse } from '@babel/parser';
import { parseTemplate } from '@angular/compiler';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { PROBE_CASES } from '../../../../../core/tests/helpers/characterReferenceProbes.js';
import { emitAngular } from '../../emitAngular.js';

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

/** A string literal's value, or null when the expression is anything else. */
function literalString(ast: any): string | null {
  return ast?.constructor?.name === 'LiteralPrimitive' && typeof ast.value === 'string' ? ast.value : null;
}

/** What the probe reads as in Angular's parse, or a description of what went wrong. */
function angularProbeReading(kind: string, template: string, elName = 'probe'): string {
  const parsed = parseTemplate(template, 'Test.html', { preserveWhitespaces: false });
  const errors = (parsed.errors ?? []).map((e: any) => e.msg);
  if (errors.length > 0) return `<errors: ${errors.join('; ')}>`;
  let el: any = null;
  const walk = (nodes: any[]): void => {
    for (const n of nodes ?? []) {
      if (!n || el) continue;
      if (Array.isArray(n.attributes) && n.attributes.some((a: any) => a.name === 'class' && a.value === elName)) {
        el = n;
        return;
      }
      walk(n.children);
      walk(n.branches);
    }
  };
  walk(parsed.nodes);
  if (!el) return '<no probe element>';
  if (kind === 'text') {
    return el.children
      .map((c: any) => {
        if (c.constructor.name === 'Text') return c.value;
        // `{{ 'literal' }}` — an interpolation of one string literal and nothing else.
        const ast = c.value?.ast;
        if (ast?.strings?.every((s: string) => s === '') && ast.expressions.length === 1) {
          return literalString(ast.expressions[0]) ?? '<expression>';
        }
        return '<expression>';
      })
      .join('');
  }
  const attr = el.attributes.find((a: any) => a.name === 'title');
  const input = el.inputs.find((i: any) => i.name === 'title');
  if (kind === 'plain') {
    if (attr) return attr.value;
    return literalString(input?.value?.ast) ?? '<not static>';
  }
  const tl = input?.value?.ast;
  if (tl?.constructor?.name !== 'TemplateLiteral' || tl.expressions.length !== 1 || tl.elements[1]?.text !== '') {
    return '<not one static part + one expression>';
  }
  return tl.elements[0].text;
}

describe('Angular: character references in static values and text (fix round 3)', () => {
  for (const probe of PROBE_CASES) {
    it(`${probe.label} reads as ${JSON.stringify(probe.expected)}`, () => {
      expect(angularProbeReading(probe.kind, emitTemplate(probe.source))).toBe(probe.expected);
    });
  }
});

describe('Angular: static class and style values follow the same rule (fix round 3, R2)', () => {
  it('a class merged with a binding and a style merged with a binding keep their static part', () => {
    const template = emitTemplate(
      `<rozie name="MergeProbe"><data>{ on: true }</data><template><div><span class="probe AT&T;x" :class="{ on: $data.on }" style="--a: 'x&foo;y'" :style="{ color: 'red' }"></span></div></template></rozie>`,
    );
    const parsed = parseTemplate(template, 'Test.html', { preserveWhitespaces: false });
    expect((parsed.errors ?? []).map((e: any) => e.msg)).toEqual([]);
    const span: any = parsed.nodes[0] && (parsed.nodes[0] as any).children.find((c: any) => c.name === 'span');
    const attrs = Object.fromEntries(span.attributes.map((a: any) => [a.name, a.value]));
    expect(attrs['class']).toBe('probe AT&T;x');
    expect(attrs['style']).toBe("--a: 'x&foo;y'");
  });
});

describe('Angular: a decoded `{{` never becomes a live binding (fix round 3, R3)', () => {
  /** The emitted template for a source, with `producerProps` set on its component tags. */
  function emitWithProps(src: string, producerProps: string[]): string {
    const { ast } = parse(src, { filename: 'Test.rozie' });
    const { ir } = lowerToIR(ast!, { modifierRegistry: createDefaultRegistry() });
    const mark = (n: any): void => {
      if (!n || typeof n !== 'object') return;
      if (n.type === 'TemplateElement' && (n.tagKind === 'component' || n.tagKind === 'self')) n.producerProps = producerProps;
      for (const c of n.children ?? []) mark(c);
    };
    mark(ir!.template);
    const code = emitAngular(ir!, { filename: 'Test.rozie', source: src }).code;
    const m = /template: `([\s\S]*?)`,\n/.exec(code);
    if (!m) throw new Error('no template');
    return m[1]!.replace(/\\\\/g, '\\');
  }

  it('a static string prop on a component that decodes to `{{ }}` is bound to a string literal', () => {
    const template = emitWithProps(
      `<rozie name="Host"><components>{ Child: "./Child.rozie" }</components><template><div><Child class="probe" label="&#123;&#123; x &#125;&#125;" note="a &amp; b"></Child></div></template></rozie>`,
      ['label', 'note'],
    );
    const parsed = parseTemplate(template, 'Test.html', { preserveWhitespaces: false });
    expect((parsed.errors ?? []).map((e: any) => e.msg)).toEqual([]);
    const child: any = (parsed.nodes[0] as any).children.find((c: any) => c.name === 'rozie-child' || /child/i.test(c.name));
    const label = child.inputs.find((i: any) => i.name === 'label');
    expect(literalString(label.value.ast)).toBe('{{ x }}');
    expect(child.attributes.find((a: any) => a.name === 'note').value).toBe('a & b');
  });

  it('decoded `@`, `{` and `}` in text inside a control-flow block render literally', () => {
    const template = emitTemplate(
      `<rozie name="FlowProbe"><data>{ show: true }</data><template><div><p class="probe" r-if="$data.show">&#64;if (x) &#123; y &#125; &commat;else &lbrace;&rbrace;</p></div></template></rozie>`,
    );
    expect(angularProbeReading('text', template)).toBe('@if (x) { y } @else {}');
  });

  it('decoded `{{` in text inside a control-flow block renders literally', () => {
    const template = emitTemplate(
      `<rozie name="FlowProbe2"><data>{ show: true }</data><template><div><p class="probe" r-if="$data.show">a &#123;&#123; x &#125;&#125; b</p></div></template></rozie>`,
    );
    expect(angularProbeReading('text', template)).toBe('a {{ x }} b');
  });
});
