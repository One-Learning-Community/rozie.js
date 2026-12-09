/**
 * X-2 (data-table 0.10 patch, Task 3) — Angular wrapped slot fallback content in newlines.
 *
 * `emitSlotInvocation` emitted `} @else {\n${fallbackMarkup}\n}`. When the fallback is a bare
 * interpolation written without whitespace (`<slot>{{ label }}</slot>`), Angular's whitespace
 * collapse turns `\n{{ label }}\n` into the text node `" Name "`: the data-table header label
 * was 3.5px wider than on Vue/React/Svelte/Solid. The fallback is now emitted exactly as
 * authored. Checked against Angular's own template parser (preserveWhitespaces: false, the
 * default), so the assertion is about the rendered text, not the emitted bytes.
 */
import { parseTemplate } from '@angular/compiler';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitAngular } from '../../emitAngular.js';

function emitTemplate(src: string): string {
  const { ast } = parse(src, { filename: 'Test.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  const code = emitAngular(ir, { filename: 'Test.rozie', source: src }).code;
  const start = code.indexOf('template: `') + 'template: `'.length;
  return code.slice(start, code.indexOf('`,', start));
}

// The text Angular renders for each text/interpolation node (static strings joined, each
// expression shown as `{}`), in document order, after its whitespace handling.
function renderedTexts(template: string): string[] {
  const parsed = parseTemplate(template, 'Test.html', { preserveWhitespaces: false });
  expect(parsed.errors ?? []).toEqual([]);
  const out: string[] = [];
  const walk = (nodes: any[]): void => {
    for (const n of nodes) {
      if (!n) continue;
      if (typeof n.value === 'string' && n.constructor.name === 'Text') out.push(n.value);
      else if (n.value && n.value.ast && Array.isArray(n.value.ast.strings)) out.push(n.value.ast.strings.join('{}'));
      if (Array.isArray(n.children)) walk(n.children);
      if (Array.isArray(n.branches)) for (const b of n.branches) walk(b.children);
    }
  };
  walk(parsed.nodes);
  return out;
}

const src = (fallback: string) => `<rozie name="WsProbe">
<props>{ label: { type: String, default: 'Name' } }</props>
<template>
<div class="row">
  <span class="lab"><slot name="lab">${fallback}</slot></span>
  <span class="count">(4)</span>
</div>
</template>
</rozie>`;

describe('Angular slot fallback whitespace (X-2)', () => {
  it('a bare-interpolation fallback renders without surrounding spaces', () => {
    expect(renderedTexts(emitTemplate(src('{{ $props.label }}')))).toEqual(['{}', '(4)']);
  });

  it('text adjacent to an interpolation in a fallback keeps its spaces', () => {
    expect(renderedTexts(emitTemplate(src('Hi {{ $props.label }} there')))).toEqual(['Hi {} there', '(4)']);
  });

  it('element fallback markup still parses and renders its text', () => {
    expect(renderedTexts(emitTemplate(src('<b>a</b><i>{{ $props.label }}</i>')))).toEqual(['a', '{}', '(4)']);
  });
});
