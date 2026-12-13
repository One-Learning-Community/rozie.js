// quick 261213-8pe — ROZ165 STATE_SETTER_NAME_COLLISION.
//
// React and Solid generate a setter named `set` + capitalized name for every
// `<data>` key and every `model: true` prop. A binding with that exact name
// (another `<data>` key, a model prop, a `$computed`, a ref) is declared twice
// in the React and Solid output (`Identifier 'setLog' has already been
// declared`) while Vue, Svelte, Angular and Lit compile it. That silent 2-of-6
// failure is now a hard ERROR on every target.
//
// The validator runs in `lowerToIR` (the chokepoint `compile()` and
// `@rozie/unplugin` share). Every source below is an INLINE string — a
// colliding `.rozie` fixture in the repo would break other gates.
import { describe, it, expect } from 'vitest';
import { compile, type CompileTarget } from '../compile.js';
import { parse } from '../parse.js';
import { lowerToIR } from '../ir/lower.js';
import { createDefaultRegistry } from '../modifiers/registerBuiltins.js';

const TARGETS: CompileTarget[] = ['react', 'vue', 'svelte', 'angular', 'solid', 'lit'];
const CODE = 'ROZ165';

// ── Positives: a duplicate declaration today on React and Solid, zero diagnostics ──

/** P1 — a `<data>` key `setLog` beside the `<data>` key `log`. */
const P1 = `<rozie name="P">
<data>{ log: 'a', setLog: 'b' }</data>
<template><div>{{ $data.log }}{{ $data.setLog }}</div></template>
</rozie>`;

/** P2 — a `<data>` key `setValue` beside the model prop `value`. */
const P2 = `<rozie name="P">
<props>{ value: { type: String, default: '', model: true } }</props>
<data>{ setValue: 'b' }</data>
<template><div>{{ $props.value }}{{ $data.setValue }}</div></template>
</rozie>`;

// ── Negatives: clean today ─────────────────────────────────────────────────

/** N1 — `settings` beside `tings` (setter `setTings`): exact match only. */
const N1 = `<rozie name="P">
<data>{ settings: 'a', tings: 'b' }</data>
<template><div>{{ $data.settings }}{{ $data.tings }}</div></template>
</rozie>`;

/** N2 — a lone `setLog` with no `log` beside it. */
const N2 = `<rozie name="P">
<data>{ setLog: 'b' }</data>
<template><div>{{ $data.setLog }}</div></template>
</rozie>`;

/** N3 — `log` beside `setlog` (lowercase l): capitalization is exact. */
const N3 = `<rozie name="P">
<data>{ log: 'a', setlog: 'b' }</data>
<template><div>{{ $data.log }}{{ $data.setlog }}</div></template>
</rozie>`;

function roz165(src: string, target: CompileTarget) {
  const { diagnostics } = compile(src, {
    target,
    filename: 'P.rozie',
    types: false,
    sourceMap: false,
  });
  return diagnostics.filter((d) => d.code === CODE);
}

describe('ROZ165 [quick 261213-8pe] — a <data> key or model prop named like another binding\'s setter', () => {
  for (const target of TARGETS) {
    it(`P1 (<data> log + <data> setLog) → exactly one ROZ165 error on ${target}`, () => {
      const hits = roz165(P1, target);
      expect(hits).toHaveLength(1);
      const d = hits[0]!;
      expect(d.severity).toBe('error');
      expect(d.message).toContain("'setLog'");
      expect(d.message).toContain("'log'");
      expect(d.related?.[0]?.loc).toBeDefined();
    });

    it(`P2 (model prop value + <data> setValue) → exactly one ROZ165 error on ${target}`, () => {
      const hits = roz165(P2, target);
      expect(hits).toHaveLength(1);
      expect(hits[0]!.severity).toBe('error');
      expect(hits[0]!.message).toContain("'setValue'");
      expect(hits[0]!.message).toContain("'value'");
    });

    for (const [label, src] of [['N1 settings/tings', N1], ['N2 lone setLog', N2], ['N3 log/setlog', N3]] as const) {
      it(`${label} → no ROZ165 on ${target}`, () => {
        expect(roz165(src, target)).toHaveLength(0);
      });
    }
  }

  it('P1 fires through parse() → lowerToIR() (the @rozie/unplugin chokepoint)', () => {
    const { ast } = parse(P1, { filename: 'P.rozie' });
    expect(ast, 'parse() should produce an AST').not.toBeNull();
    const { diagnostics } = lowerToIR(ast!, { modifierRegistry: createDefaultRegistry() });
    const hits = diagnostics.filter((d) => d.code === CODE && d.severity === 'error');
    expect(hits).toHaveLength(1);
  });
});
