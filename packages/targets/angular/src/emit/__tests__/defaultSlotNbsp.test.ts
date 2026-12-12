/**
 * Final fix wave B10 — a component's default-slot content that is only a no-break space is
 * content, not whitespace: Angular's `isMeaningfulChild` used `trim()`, which strips U+00A0, so
 * the child showed its fallback instead.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitAngular } from '../../emitAngular.js';

function emit(body: string): string {
  const src = `<rozie name="P">
<components>{ C: './C.rozie' }</components>
<template>
<div><C>${body}</C></div>
</template>
</rozie>`;
  const { ast } = parse(src, { filename: 'P.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitAngular(ir, { filename: 'P.rozie', source: src }).code;
}

describe('Angular default slot of a lone no-break space', () => {
  it('passes the no-break space as default-slot content', () => {
    // Static text is decoded and written again (fix round 3), and a no-break space is written as
    // `&nbsp;` either way.
    expect(emit('\u00a0')).toContain('<ng-template #defaultSlot>&nbsp;</ng-template>');
    expect(emit('&nbsp;')).toContain('<ng-template #defaultSlot>&nbsp;</ng-template>');
  });
});
