// Converge the shared fallback prop types: the sidecar `.d.ts` (renderPropType)
// must agree with the inline emitters, which print `any[]` / `Record<string, any>`.
import { describe, it, expect } from 'vitest';
import { compile } from '../compile.js';
import { renderPropType } from '../codegen/renderPropsInterface.js';

const SRC = `<rozie name="Conv">
<props>
{
  items: { type: Array, default: () => [] },
  meta: { type: Object, default: null },
  cb: { type: Function, default: null },
}
</props>
<template>
<div>{{ $props.items.length }}</div>
</template>
</rozie>
`;

function propLines(text: string): string[] {
  const m = /interface ConvProps[^{]*\{([\s\S]*?)\n\}/.exec(text);
  expect(m, 'ConvProps interface present').not.toBeNull();
  return m![1]!
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^(items|meta|cb)\??:/.test(l));
}

describe('prop type fallback convergence', () => {
  it('react inline props interface and .d.ts agree for Array/Object/Function props', () => {
    const result = compile(SRC, { target: 'react', filename: 'Conv.rozie' });
    const inline = propLines(result.code);
    const sidecar = propLines(result.types);
    expect(inline).toHaveLength(3);
    expect(sidecar).toEqual(inline);
    expect(result.types).toContain('items?: any[];');
    expect(result.types).toContain('meta?: (Record<string, any>) | null;');
  });

  it('renderPropType maps Array/Object (identifier + literal) to any', () => {
    expect(renderPropType({ kind: 'identifier', name: 'Array' } as never)).toBe('any[]');
    expect(renderPropType({ kind: 'identifier', name: 'Object' } as never)).toBe('Record<string, any>');
    expect(renderPropType({ kind: 'literal', value: 'array' } as never)).toBe('any[]');
    expect(renderPropType({ kind: 'literal', value: 'object' } as never)).toBe('Record<string, any>');
  });

  // Every inline emitter (incl. model/controllable paths) must print `any`, never
  // `unknown`, for Array/Object prop fallbacks — so inline and sidecar agree.
  const MODEL_SRC = `<rozie name="Conv">
<props>
{
  items: { type: Array, default: () => [], model: true },
  meta: { type: Object, default: () => ({}), model: true },
}
</props>
<template>
<div>{{ $props.items.length }}</div>
</template>
</rozie>
`;
  it.each(['react', 'vue', 'svelte', 'angular', 'solid', 'lit'] as const)(
    '%s inline emit never prints unknown[] / Record<string, unknown> for model Array/Object props',
    (target) => {
      const result = compile(MODEL_SRC, { target, filename: 'Conv.rozie' });
      expect(result.code).not.toBe('');
      expect(result.code).not.toContain('unknown[]');
      // prop-typed positions only: `meta: T` / `meta?: T` declarations. (The
      // `attrs`/props-object casts `as Record<string, unknown>` are not prop types.)
      expect(result.code).not.toMatch(/\bmeta[?!]?:\s*\(?Record<string, unknown>/);
      expect(result.code).not.toMatch(/<unknown\[\]>|<Record<string, unknown>>/);
      if (result.types) {
        expect(result.types).not.toMatch(/unknown\[\]|Record<string, unknown>/);
      }
    },
  );
});
