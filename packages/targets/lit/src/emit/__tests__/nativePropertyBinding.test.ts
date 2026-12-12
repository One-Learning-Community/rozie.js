/**
 * data-table 0.11.0 wave (item 4) — `:selected` on an `<option>` and `:indeterminate` on an
 * `<input>` bind the PROPERTY on Lit, as `:checked` does since 631ac5bf7.
 *
 * `?selected=${x}` sets the attribute, which an `<option>` stops following once the user has
 * picked another option (the attribute is only the default selection). `indeterminate` has no
 * attribute at all: `indeterminate=${x}` never changed the checkbox. Vue sets the property for
 * both. Custom elements and components keep their own binding rules.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitLit } from '../../emitLit.js';
import { emitTemplateAttribute } from '../emitTemplateAttribute.js';

function lower(rozieSrc: string) {
  const { ast } = parse(rozieSrc, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return ir;
}

function compileLit(rozieSrc: string): string {
  return emitLit(lower(rozieSrc), { filename: 'Test.rozie', source: rozieSrc }).code;
}

const SRC = `<rozie name="NativePropProbe">
<props>{ on: { type: Boolean, default: false }, v: { type: String, default: '' } }</props>
<template>
<div>
  <select><option :selected="$props.on">a</option><option>b</option></select>
  <input type="checkbox" :indeterminate="$props.on" />
  <input :value="$props.v" />
  <textarea :value="$props.v"></textarea>
  <select :value="$props.v"><option value="a">a</option></select>
  <video :muted="$props.on"></video>
  <my-widget :selected="$props.on" :indeterminate="$props.on"></my-widget>
  <button :disabled="$props.on">b</button>
</div>
</template>
</rozie>`;

describe('Lit native property bindings', () => {
  const code = compileLit(SRC);

  it(':selected on an <option> binds the selected property', () => {
    expect(code).toContain('<option .selected=${this.on}');
    expect(code).not.toMatch(/<option \?selected=/);
  });

  it(':indeterminate on an <input> binds the indeterminate property', () => {
    expect(code).toContain('<input type="checkbox" .indeterminate=${this.on}');
  });

  it(':value on input / textarea / select stays a property binding', () => {
    expect(code).toContain('<input .value=${this.v}');
    expect(code).toContain('<textarea .value=${this.v}');
    expect(code).toContain('<select .value=${this.v}');
  });

  it('a custom element keeps attribute bindings for the same names', () => {
    expect(code).toContain('<my-widget ?selected=${this.on} indeterminate=${this.on}');
  });

  it(':muted on <video> / <audio> binds the muted property (fix round 1, F11)', () => {
    expect(code).toContain('<video .muted=${this.on}');
    const audio = compileLit(SRC.replace('<video :muted="$props.on"></video>', '<audio :muted="$props.on"></audio>'));
    expect(audio).toContain('<audio .muted=${this.on}');
  });

  it('other boolean attributes stay attributes', () => {
    expect(code).toContain('?disabled=${this.on}');
  });

  it('the standalone attribute emitter agrees', () => {
    const ir = lower(SRC);
    // Walk the IR for the bindings rather than hand-building them.
    const found: Array<{ tag: string; out: string }> = [];
    const visit = (n: any) => {
      if (!n || typeof n !== 'object') return;
      if (n.type === 'TemplateElement') {
        for (const a of n.attributes ?? []) {
          if (a.kind === 'binding' && (a.name === 'selected' || a.name === 'indeterminate')) {
            found.push({ tag: n.tagName, out: emitTemplateAttribute(a, ir, n.tagName) });
          }
        }
      }
      for (const v of Object.values(n)) {
        if (Array.isArray(v)) v.forEach(visit);
        else if (v && typeof v === 'object' && (v as any).type) visit(v);
      }
    };
    visit(ir.template);
    expect(found).toContainEqual({ tag: 'option', out: '.selected=${this.on}' });
    expect(found).toContainEqual({ tag: 'input', out: '.indeterminate=${this.on}' });
  });
});

// Fix round 1 (F10): a static attribute value is written into the `html` template literal too, so
// a backslash, a backtick and `${` in it are escaped (the literal cooks back to the value).
describe('Lit static attribute values', () => {
  const ATTR_SRC = `<rozie name="AttrEscapeProbe">
<data>{ x: 1 }</data>
<template>
<div>
  <input class="p1" pattern="\\d{3}" title="a \`tick\` \${y} back\\slash" />
  <span class="p2 \`q\`" data-k="v\\w {{ $data.x }} \${z}">s</span>
</div>
</template>
</rozie>`;

  it('escapes a backslash, a backtick and ${ in a static attribute value', () => {
    const code = compileLit(ATTR_SRC);
    expect(code).toContain('pattern="\\\\d{3}"');
    expect(code).toContain('title="a \\`tick\\` \\${y} back\\\\slash"');
    expect(code).toContain('class="p2 \\`q\\`"');
    // An attribute with an interpolation escapes its static parts.
    expect(code).toContain('data-k="v\\\\w ');
    expect(code).toContain(' \\${z}"');
  });

  // Fix round 2 (G2): a `"` in a value (written in single quotes) is written as `&quot;` in the
  // double-quoted attribute — it ended the attribute. A character reference stays as written
  // (the browser's HTML parser decodes it), and a bare `&` stays itself.
  it('writes a double quote in a static value as &quot;, references kept as written', () => {
    const code = compileLit(`<rozie name="QuoteProbe"><data>{ x: 1 }</data><template><div>
  <span class="q1 'k'" data-quote='say "hi"' data-amp="a &amp; b" data-bare="a & b" data-mix='a "b" {{ $data.x }}'>s</span>
</div></template></rozie>`);
    expect(code).toContain('data-quote="say &quot;hi&quot;"');
    expect(code).toContain('data-amp="a &amp; b"');
    expect(code).toContain('data-bare="a & b"');
    expect(code).toContain('data-mix="a &quot;b&quot; ');
    expect(code).not.toMatch(/data-quote="say "/);
  });
});
