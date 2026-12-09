/**
 * Final fix wave B1 (data-table 0.10.x) — a text-only `<template r-if|r-else-if|r-else>`,
 * `<template r-case>` or `<template r-for>` body must emit valid JSX. Lifting the <template>
 * group's children (fix round 1) left a bare text child, which was spliced into an expression
 * position: `{(ok) ? yes it is : no items}`, `fallback={no items}`, `items.map((it) => row )`.
 * A whitespace-only body gave `: }` / `fallback={}`.
 */
import { parse as babelParse } from '@babel/parser';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitSolid } from '../emitSolid.js';

function emit(template: string): string {
  const src = `<rozie name="T">
<props>{ ok: { type: Boolean, default: true }, k: { type: String, default: 'a' }, items: { type: Array, default: () => [] } }</props>
<template>
<div>${template}</div>
</template>
</rozie>`;
  const { ast } = parse(src, { filename: 'T.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitSolid(ir, { filename: 'T.rozie', source: src }).code;
}

function parses(code: string): void {
  babelParse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
}

// Each text must land in JSX text position (between tags), not as a bare identifier.
const TEXTS: Record<string, string[]> = {
  'if / else-if / else, text only': ['yes it is', 'maybe', 'no items'],
  'lone if, text only': ['solo'],
  'whitespace-only bodies': [],
  'r-case text bodies': ['case a', 'other'],
  'r-for text body': ['row'],
};

const CASES: Record<string, string> = {
  'if / else-if / else, text only': '<p><template r-if="$props.ok">yes it is</template><template r-else-if="$props.k">maybe</template><template r-else>no items</template></p>',
  'lone if, text only': '<p><template r-if="$props.ok">solo</template></p>',
  'whitespace-only bodies': '<p><template r-if="$props.ok">  </template><template r-else> </template></p>',
  'r-case text bodies': '<p><template r-match="$props.k"><template r-case="\'a\'">case a</template><template r-default>other</template></template></p>',
  'r-for text body': '<p><template r-for="it in $props.items" :key="it">row </template></p>',
};

describe('solid: text-only branch and loop bodies emit valid JSX', () => {
  for (const [name, tpl] of Object.entries(CASES)) {
    it(name, () => {
      const code = emit(tpl);
      expect(() => parses(code), code).not.toThrow();
      expect(code).not.toContain('<template');
      for (const text of TEXTS[name]!) expect(code).toMatch(new RegExp(`>\\s*${text}\\s*<`));
      // An empty body is an expression `null`, never the JSX TEXT "null" (`<Show …>null</Show>`).
      expect(code).not.toMatch(/>\s*null\s*</);
    });
  }
});
