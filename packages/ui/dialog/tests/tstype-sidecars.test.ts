/**
 * tstype-sidecars.test.ts - the IDE metadata scripts prefer an authored
 * `tsType` (Vue web-types `type`, Lit CEM `type.text`) over the lossy
 * runtime-constructor mapping, and keep the fallback unchanged without one.
 * Synthetic IR props: no family uses tsType yet.
 */
import { describe, it, expect } from 'vitest';
import { parseAuthoredType } from '@rozie/core';
// @ts-expect-error - plain .mjs glue, no declarations
import { buildWebTypes } from '../scripts/web-types.mjs';
// @ts-expect-error - plain .mjs glue, no declarations
import { buildCustomElementsManifest } from '../scripts/cem.mjs';

function tsTypeOf(src: string) {
  const r = parseAuthoredType(src);
  if ('error' in r) throw new Error(r.error);
  return r.type;
}

const strId = { kind: 'identifier', name: 'String' };
const mkIr = (props: object[]) => ({ props, emits: [], slots: [], expose: [] });
const prop = (name: string, extra: object) => ({ name, typeAnnotation: strId, isModel: false, ...extra });

describe('tsType in IDE sidecars', () => {
  it('web-types prop type is the printed tsType when present, token fallback otherwise', () => {
    const ir = mkIr([
      prop('mode', { tsType: tsTypeOf("'a' | 'b'") }),
      prop('plain', {}),
    ]);
    const doc = buildWebTypes({ ir, pkgName: 'x', version: '0.0.0', componentName: 'Dialog', description: 'd' });
    const props = doc.contributions.html['vue-components'][0].props;
    expect(props.find((p: { name: string }) => p.name === 'mode').type).toEqual(["'a' | 'b'"]);
    expect(props.find((p: { name: string }) => p.name === 'plain').type).toEqual(['string']);
  });

  it('CEM field and attribute type.text is the printed tsType when present, token fallback otherwise', () => {
    const ir = mkIr([
      prop('mode', { tsType: tsTypeOf("'a' | 'b'") }),
      prop('plain', {}),
    ]);
    const m = buildCustomElementsManifest({ ir, componentName: 'Dialog', description: 'd' });
    const decl = m.modules[0].declarations[0];
    const field = (n: string) => decl.members.find((x: { name: string }) => x.name === n);
    const attr = (n: string) => decl.attributes.find((x: { name: string }) => x.name === n);
    expect(field('mode').type.text).toBe("'a' | 'b'");
    expect(attr('mode').type.text).toBe("'a' | 'b'");
    expect(field('plain').type.text).toBe('string');
    expect(attr('plain').type.text).toBe('string');
  });
});
