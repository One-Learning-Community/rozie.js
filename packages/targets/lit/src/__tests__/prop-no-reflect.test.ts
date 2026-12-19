/**
 * prop-no-reflect.test.ts — Lit target (quick 261217-4fe, D-10).
 *
 * Lit mirrors every primitive prop to a host attribute (`reflect: true`). A nonce mirrored that
 * way (`csp-nonce="..."`) is readable by CSS attribute selectors, which a real `nonce` attribute
 * is not, so an injected stylesheet could read it back. A `<props>` entry with `reflect: false`
 * opts out; the attribute is still OBSERVED (a consumer can still set it), only the property
 * to attribute echo stops. The two components that take a `cspNonce` prop use it.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');

function emit(src: string, name = 'P'): string {
  const { code, diagnostics } = compile(src, { target: 'lit', filename: `${name}.rozie`, sourceMap: false });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return code;
}

const propertyLine = (code: string, field: string) =>
  code.split('\n').find((l) => l.includes('@property(') && new RegExp(`\\) ${field}[:!]`).test(l));

const wrap = (props: string) => `<rozie name="P">
<props>
{
${props}
}
</props>
<template><div>{{ $props.label }}</div></template>
</rozie>`;

describe('<props> reflect: false — lit', () => {
  it('reflects a primitive prop by default', () => {
    const code = emit(wrap(`label: { type: String, default: '' },`));
    expect(propertyLine(code, 'label')).toContain('reflect: true');
  });

  it('reflect: false drops reflect:true but keeps the (kebab) attribute observed', () => {
    const code = emit(wrap(`label: { type: String, default: '' },
cspNonce: { type: String, default: '', reflect: false },`));
    const line = propertyLine(code, 'cspNonce');
    expect(line).toBeDefined();
    expect(line).not.toContain('reflect');
    expect(line).toContain("attribute: 'csp-nonce'");
    // Neighbours are unaffected.
    expect(propertyLine(code, 'label')).toContain('reflect: true');
  });

  it('reflect: false is ignored by the other five targets (no error, no output change)', () => {
    const a = wrap(`label: { type: String, default: '' },
cspNonce: { type: String, default: '' },`);
    const b = wrap(`label: { type: String, default: '' },
cspNonce: { type: String, default: '', reflect: false },`);
    for (const target of ['react', 'vue', 'svelte', 'angular', 'solid'] as const) {
      const ra = compile(a, { target, filename: 'P.rozie', sourceMap: false });
      const rb = compile(b, { target, filename: 'P.rozie', sourceMap: false });
      expect(rb.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      expect(rb.code, target).toBe(ra.code);
    }
  });
});

describe('cspNonce never reflects (CodeMirror + Waveform sources)', () => {
  for (const [name, rel] of [
    ['CodeMirror', 'packages/ui/codemirror/src/CodeMirror.rozie'],
    ['Waveform', 'packages/ui/wavesurfer/src/Waveform.rozie'],
  ] as const) {
    it(`${name}: cspNonce is a plain observed property`, () => {
      const code = emit(readFileSync(resolve(ROOT, rel), 'utf8'), name);
      const line = propertyLine(code, 'cspNonce');
      expect(line, `no @property line for cspNonce in ${name}`).toBeDefined();
      expect(line).not.toContain('reflect');
    });
  }
});
