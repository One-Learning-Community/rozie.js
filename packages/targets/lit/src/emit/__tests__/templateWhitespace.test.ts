/**
 * X-2 (data-table 0.10 patch, Task 3) — Lit keeps template FORMATTING whitespace.
 *
 * `emitStaticText` returned `node.text` verbatim, so the whitespace-only text between two tags
 * on separate source lines (`</span>\n  <span>`) became a real text node in the lit-html
 * template. Between inline elements that renders as a space: the data-table header label was
 * 3.5px wider than on Vue/React/Svelte/Solid, and the `(n)` count of a grouped row wrapped under
 * its label. Vue condenses that whitespace away, React/Solid apply the JSX rule, and Svelte
 * drops it (`isInsignificantWhitespaceText`, svelte emitTemplateNode.ts). Lit now applies the
 * same rule as Svelte: a static text node that is whitespace-only AND contains a newline is
 * dropped — except inside `<pre>` / `<textarea>`, where whitespace is content.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitLit } from '../../emitLit.js';

function compileLit(rozieSrc: string): string {
  const { ast } = parse(rozieSrc, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitLit(ir, { filename: 'Test.rozie', source: rozieSrc }).code;
}

// The render() template literal only, with the per-component scope attribute removed so the
// assertions read like the source.
function renderTemplate(rozieSrc: string): string {
  const code = compileLit(rozieSrc);
  const start = code.indexOf('return html`');
  const end = code.indexOf('`;', start);
  return code.slice(start + 'return html`'.length, end).replace(/ data-rozie-s-[0-9a-f]+/g, '');
}

const SRC = `<rozie name="WsProbe">
<props>{ label: { type: String, default: 'Name' } }</props>
<template>
<div class="row">
  <span class="lab"><slot name="lab">{{ $props.label }}</slot></span>
  <span class="count">(4)</span>
  <p class="inline"><b>a</b> <i>b</i> Hello <em>x</em> Hi {{ $props.label }}!</p>
  <span class="edge"> <b>x</b> </span>
  <pre class="pre">
  <b>x</b>
</pre>
  <textarea class="ta">
</textarea>
</div>
</template>
</rozie>`;

describe('Lit template whitespace (X-2)', () => {
  it('drops newline-bearing whitespace between tags on separate lines', () => {
    const t = renderTemplate(SRC);
    expect(t).toContain('</span><span class="count">(4)</span>');
    expect(t).not.toMatch(/<\/span>\s*\n\s*<span class="count">/);
  });

  it('keeps a space between inline elements and between text and an inline element on one line', () => {
    const t = renderTemplate(SRC);
    expect(t).toContain('<b>a</b> <i>b</i> Hello <em>x</em>');
  });

  it('keeps text adjacent to an interpolation', () => {
    const t = renderTemplate(SRC);
    expect(t).toContain('</em> Hi ${this.label}!</p>');
  });

  it('keeps whitespace inside <pre> and <textarea>', () => {
    const t = renderTemplate(SRC);
    // Everything is kept as authored, including the newline right after <pre>/<textarea>: the
    // HTML parser lit-html hands the template to drops that one (final fix wave B6 — core no
    // longer drops it, which lost a second, authored blank line).
    expect(t).toContain('<pre class="pre">\n  <b>x</b>\n</pre>');
    expect(t).toContain('<textarea class="ta">\n</textarea>');
  });

  it('Gate A: a whitespace-only first/last child renders nothing, even without a line break', () => {
    const t = renderTemplate(SRC);
    expect(t).toContain('<span class="edge"><b>x</b></span>');
  });
});
