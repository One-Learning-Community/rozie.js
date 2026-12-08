/**
 * Multi-line template literals keep their exact contents on every target (quick 261207-aqa review).
 *
 * The emitters nest generated code by prefixing lines with spaces. Prefixing EVERY line also
 * prefixed the lines inside a multi-line template literal, changing the string's runtime value.
 * Vue and Svelte were already correct; React, Solid, Lit and Angular were not. This compiles one
 * component with literals in a helper, a `$onMount` body, a top-level statement and an
 * `$onUnmount` body to all six targets and checks each literal byte-for-byte.
 */
import { describe, expect, it } from 'vitest';
import { compile } from '../compile.js';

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
</script>
<template><div>{{ tpl() }}</div></template>
</rozie>`;

/** The literal that opens with `start` (a backtick followed by `start`), up to its closing backtick. */
function literalStartingWith(code: string, start: string): string {
  const at = code.indexOf('`' + start);
  return at < 0 ? '<<literal not found>>' : code.slice(at + 1, code.indexOf('`', at + 1));
}

describe('multi-line template literals are not re-indented (all six targets)', () => {
  for (const target of ['react', 'vue', 'svelte', 'solid', 'lit', 'angular'] as const) {
    describe(target, () => {
      const { code, diagnostics } = compile(SRC, { target, filename: 'Literals.rozie', sourceMap: false });

      it('compiles without errors', () => {
        expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      });
      it('a helper literal', () => {
        expect(literalStartingWith(code, 'line1')).toBe('line1\nline2\n  indented');
      });
      it('a $onMount body literal', () => {
        expect(literalStartingWith(code, 'a\n')).toBe('a\nb');
      });
      it('a top-level statement literal', () => {
        expect(literalStartingWith(code, 'top\n')).toBe('top\nlevel');
      });
      it('an $onUnmount body literal', () => {
        expect(literalStartingWith(code, 'u1\n')).toBe('u1\nu2');
      });
    });
  }
});
