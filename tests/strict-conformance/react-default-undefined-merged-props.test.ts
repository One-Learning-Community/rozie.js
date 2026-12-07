/**
 * REACT / SOLID `default: undefined` MERGED-PROPS WITNESS (quick 261207-aqa, item 3).
 *
 * A non-model prop declared `default: undefined` gets the React merge line
 * `x: _props.x ?? undefined`. The merged `props` type overrides every defaulted slot
 * as REQUIRED (so `props.x` reads do not fire TS18048), and `default: null` widens
 * that override with `| null`. `default: undefined` did not widen with `| undefined`,
 * so `x: Foo` received `Foo | undefined` and the strict compile failed with TS2322.
 * This is the shape every `tsType` + `default: undefined` prop in the maplibre
 * `MapLibre` / `Layer` / `Source` bodies has.
 *
 * RED-FIRST: the fixture below is compiled and strict-typechecked with the harness's
 * strict flags. Solid is a control (inferred `mergeProps`), expected green throughout.
 */
import { describe, it, expect } from 'vitest';
import { compile } from '@rozie/core';
import { typecheckCompiled, totalErrors, type Target } from './strict-conformance.harness.js';

const FIXTURE = `<rozie name="UndefinedDefaults">
<types>
interface Foo { a: number }
</types>
<props>
{
  // tsType + default: undefined (the maplibre Layer 'paint' / 'layout' shape)
  foo: { default: undefined, tsType: 'Foo' },
  // type: Number + default: undefined
  num: { type: Number, default: undefined },
  // control: default: null already widens
  label: { type: String, default: null },
}
</props>
<script lang="ts">
function describeAll() {
  const f = $props.foo
  return String(f ? f.a : 0) + String($props.num) + String($props.label)
}
</script>
<template>
  <div>{{ describeAll() }}</div>
</template>
</rozie>
`;

const NM_FROM: Record<'react' | 'solid', string> = {
  react: 'packages/ui/combobox/packages/react',
  solid: 'packages/ui/combobox/packages/solid',
};

describe('REACT-DEFAULT-UNDEFINED-MERGED-PROPS — `default: undefined` stays in the merged props type', () => {
  for (const target of ['react', 'solid'] as const) {
    it(`${target}: tsType + default:undefined fixture is strict-clean`, () => {
      const { code, diagnostics } = compile(FIXTURE, {
        target,
        filename: 'UndefinedDefaults.rozie',
        sourceMap: false,
      });
      expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      if (target === 'react') {
        // Premise: the merge line the type must accommodate.
        expect(code).toContain('foo: _props.foo ?? undefined');
      }
      const { raw, inventory } = typecheckCompiled({
        target: target as Target,
        files: { 'UndefinedDefaults.tsx': code },
        nodeModulesFrom: NM_FROM[target],
      });
      expect(totalErrors(inventory), raw).toBe(0);
    });
  }
});
