/**
 * Round 4 (C2) — a `<script>` written inside a template.
 *
 * Angular's template compiler removes every `<script>` element from a component template (a
 * framework security rule), so the element the other five targets render never reaches the DOM.
 * Parity is not reachable through the template; the Angular emitter warns instead (ROZ725),
 * located at the element.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitAngular } from '../emitAngular.js';

function warnings(src: string) {
  const { ast } = parse(src, { filename: 'Probe.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  return emitAngular(ir, { filename: 'Probe.rozie', source: src }).diagnostics.filter((d) => d.code === 'ROZ725');
}

const SCRIPT = '<script type="application/ld+json">{ "@type": "Thing" }</script>';
const SRC = `<rozie name="Probe">
<template>
<div>
  <style>.a { color: red }</style>
  ${SCRIPT}
  <p>text</p>
</div>
</template>
</rozie>`;

describe('a <script> inside an Angular template (round 4, C2)', () => {
  it('is a ROZ725 warning located at the element', () => {
    const ds = warnings(SRC);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.severity).toBe('warning');
    expect(ds[0]!.message).toBe(
      'Angular removes <script> elements from component templates; this one will not be rendered on the angular target',
    );
    expect(SRC.slice(ds[0]!.loc.start, ds[0]!.loc.end)).toBe(SCRIPT);
  });

  it('is reported inside r-if / r-for too', () => {
    const src = `<rozie name="Probe">
<data>{ items: [1], on: true }</data>
<template>
<div>
  <template r-if="$data.on"><script>window.a = 1</script></template>
  <div r-for="i in $data.items" :key="i"><script>window.b = 1</script></div>
</div>
</template>
</rozie>`;
    expect(warnings(src)).toHaveLength(2);
  });

  it('does not fire without a <script> element', () => {
    expect(warnings(SRC.replace(SCRIPT, ''))).toEqual([]);
  });
});
