/**
 * Template whitespace is normalised ONCE, in core, with Vue's `condense` rules, so every emitter
 * receives the same text nodes (Gate A, data-table 0.10.x patch).
 *
 *   - a whitespace-only node between text or an interpolation and an element (either side) is
 *     ONE space, line break or not;
 *   - a whitespace-only node with a line break between two elements renders nothing: it is kept
 *     verbatim and marked `formatting` (the emitted output's line layout);
 *   - a whitespace-only node between two elements on one line is one space;
 *   - every other text node has each whitespace run condensed to one space;
 *   - inside <pre> / <textarea> nothing is touched (one leading newline is dropped, as HTML and
 *     Vue do) and the text is marked `preserveWhitespace`;
 *   - the first and last whitespace-only child of an element (or of the root) is formatting too.
 */
import { describe, it, expect } from 'vitest';
import { parse } from '../../parse.js';
import { lowerToIR } from '../lower.js';
import { createDefaultRegistry } from '../../modifiers/registerBuiltins.js';
import type { TemplateNode as IRTemplateNode } from '../types.js';

function rootChildren(templateBody: string): IRTemplateNode[] {
  const source = `<rozie name="Ws">\n<data>{ n: 3 }</data>\n<template>\n<div>${templateBody}</div>\n</template>\n</rozie>\n`;
  const { ast, diagnostics } = parse(source, { filename: 'Ws.rozie' });
  if (!ast) throw new Error(diagnostics.map((d) => d.message).join(', '));
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry(), filename: 'Ws.rozie' });
  if (!ir || !ir.template) throw new Error('no template');
  let root = ir.template;
  if (root.type === 'TemplateFragment') {
    const el = root.children.find((c) => c.type === 'TemplateElement');
    if (!el) throw new Error('no root element');
    root = el;
  }
  if (root.type !== 'TemplateElement') throw new Error(`root is ${root.type}`);
  return root.children;
}

/** A compact shape: text as JSON (`!` preserved, `~` formatting that renders nothing), an
 *  interpolation as {{}}, an element as <tag>. */
function shape(nodes: readonly IRTemplateNode[]): string[] {
  return nodes.map((n) => {
    if (n.type === 'TemplateStaticText') return JSON.stringify(n.text) + (n.preserveWhitespace ? '!' : '') + (n.formatting ? '~' : '');
    if (n.type === 'TemplateInterpolation') return '{{}}';
    if (n.type === 'TemplateElement') return `<${n.tagName}>`;
    return n.type;
  });
}

describe('core template whitespace (Vue condense)', () => {
  it('interpolation, line break, element: one space', () => {
    expect(shape(rootChildren('{{ $data.n }}\n    <b>items</b>'))).toEqual(['{{}}', '" "', '<b>']);
  });
  it('element, line break, interpolation: one space', () => {
    expect(shape(rootChildren('<b>items</b>\n    {{ $data.n }}'))).toEqual(['<b>', '" "', '{{}}']);
  });
  it('text, line break, element: the text ends in one space', () => {
    expect(shape(rootChildren('Total\n    <b>items</b>'))).toEqual(['"Total "', '<b>']);
  });
  it('element, line break, text: the text starts with one space', () => {
    expect(shape(rootChildren('<b>items</b>\n    left'))).toEqual(['<b>', '" left"']);
  });
  it('element, line break, element: renders nothing, kept verbatim as formatting', () => {
    expect(shape(rootChildren('<b>a</b>\n    <i>b</i>'))).toEqual(['<b>', '"\\n    "~', '<i>']);
  });
  it('element, space, element on one line: one space', () => {
    expect(shape(rootChildren('<b>a</b>  <i>b</i>'))).toEqual(['<b>', '" "', '<i>']);
  });
  it('a line break inside text: one space', () => {
    expect(shape(rootChildren('one\n    two'))).toEqual(['"one two"']);
  });
  it('first and last whitespace-only children of an element: render nothing (formatting)', () => {
    expect(shape(rootChildren('\n  <b>a</b>\n  {{ $data.n }}\n'))).toEqual(['"\\n  "~', '<b>', '" "', '{{}}', '"\\n"~']);
  });
  it('<pre> keeps its whitespace and is marked; its leading newline is kept and flagged', () => {
    const kids = rootChildren('<pre>\na  b\n  c </pre>');
    const pre = kids[0];
    if (!pre || pre.type !== 'TemplateElement') throw new Error('no pre');
    expect(shape(pre.children)).toEqual([JSON.stringify('\na  b\n  c ') + '!']);
    expect((pre.children[0] as { preLeadingNewline?: true }).preLeadingNewline).toBe(true);
  });
  it('<pre> with a blank first line keeps both line breaks (final fix wave B6)', () => {
    const kids = rootChildren('<pre>\n\nx</pre>');
    const pre = kids[0];
    if (!pre || pre.type !== 'TemplateElement') throw new Error('no pre');
    expect(shape(pre.children)).toEqual([JSON.stringify('\n\nx') + '!']);
  });
  it('whitespace between elements inside <pre> is kept', () => {
    const kids = rootChildren('<pre><b>a</b>\n<i>b</i></pre>');
    const pre = kids[0];
    if (!pre || pre.type !== 'TemplateElement') throw new Error('no pre');
    expect(shape(pre.children)).toEqual(['<b>', '"\\n"!', '<i>']);
  });
});
