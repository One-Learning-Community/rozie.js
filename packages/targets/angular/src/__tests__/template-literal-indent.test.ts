/**
 * Template-literal contents survive the emitter's re-indentation (quick 261207-aqa review).
 *
 * The Angular emitter indents code lines to nest them in the class body and in the zone wrapper. It
 * used to add the indent to EVERY line, including the lines INSIDE a multi-line template literal,
 * which changes the string's runtime value. Vue and Svelte were already correct; React, Solid, Lit
 * and Angular were not.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitAngular } from '../emitAngular.js';

const SRC = `<rozie name="Literals">
<data>{ n: 0 }</data>
<script lang="ts">
const tpl = (): string => \`line1
line2
  indented\`
$onMount(() => {
  const s = \`a
b\`
  console.log(s)
})
console.log(\`top
level\`)
$onUnmount(() => { console.log(\`u1
u2\`) })
const nested = (): string => \`x \${[1, 2].map((i) => \`<\${i}>
  \${i}\`).join('')} end
tail\`
</script>
<template><div>{{ tpl() }}</div></template>
</rozie>`;

function compile(): string {
  const { ast } = parse(SRC, { filename: 'Literals.rozie' });
  const registry = createDefaultRegistry();
  const { ir } = lowerToIR(ast!, { modifierRegistry: registry });
  const { code } = emitAngular(ir!, { filename: 'Literals.rozie', source: SRC, modifierRegistry: registry });
  return code;
}

/** The text between the first ` after `anchor` and the matching closing `. */
function literalAfter(code: string, anchor: string): string {
  const start = code.indexOf('`', code.indexOf(anchor));
  const end = code.indexOf('`', start + 1);
  return code.slice(start + 1, end);
}

describe('angular emit — template-literal contents are not re-indented', () => {
  const code = compile();

  it('a class-level helper keeps its literal byte-for-byte', () => {
    expect(literalAfter(code, 'tpl = ')).toBe('line1\nline2\n  indented');
  });

  it('a $onMount body (inside the zone wrapper) keeps its literal', () => {
    expect(literalAfter(code, 'const s = ')).toBe('a\nb');
  });

  it('a top-level statement (constructor body) keeps its literal', () => {
    expect(literalAfter(code, 'console.log(`top')).toBe('top\nlevel');
  });

  it('an $onUnmount body keeps its literal', () => {
    expect(literalAfter(code, "console.log(`u1")).toBe('u1\nu2');
  });

  it('a template literal nested in an interpolation keeps every text line', () => {
    expect(code).toContain(
      "nested = (): string => `x ${[1, 2].map((i: any) => `<${i}>\n  ${i}`).join('')} end\ntail`;",
    );
  });
});
