// Quick 261205-m0z (D-04) — a provided value that reads `$props` must reach its
// nested `$inject` consumers when the prop changes, and the consumer's effect-route
// `$watch`es must re-run when it does. These are emit-INVARIANT tests (the plan's
// REQ-33 discipline: never golden strings); the runtime behaviour is proven by the
// `ContextRebind` / maplibre `rename-source` cells in the VR suite.
//
// Two gaps, both Lit-only (the other five targets re-bind because the provided
// getter's reads are signal-tracked there):
//
//   PROVIDER — `$provide('k', { get id() { return $props.id } })` only got an
//   `initialValue`. A `@property` is not a preact signal, so there was no `setValue`
//   effect, and `ContextProvider` never told its consumers the prop moved. Now an
//   `updated()` branch re-publishes (force-notify) when a prop the value reads changed.
//
//   CONSUMER — the injected value is `ContextConsumer.value`, a plain field, and a
//   `$watch` over a getter that reads it (directly, through a helper, or through the
//   `let ctx = null; ctx = injected` alias) lowers to a preact `effect()` that tracks
//   NO signal. Now the consumer bumps a per-component version signal from its
//   `callback`, and every effect-route `$watch` of a component with an `$inject`
//   touches it (and value-compares when the version is the only thing that moved).
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitLit } from '../emitLit.js';

function compile(src: string): string {
  const { ast, diagnostics: parseDiags } = parse(src, { filename: 'Probe.rozie' });
  if (!ast) throw new Error(`parse() null AST: ${parseDiags.map((d) => d.code).join(', ')}`);
  const registry = createDefaultRegistry();
  const { ir } = lowerToIR(ast, { modifierRegistry: registry });
  if (!ir) throw new Error('lowerToIR() null IR');
  const { code, diagnostics } = emitLit(ir, { filename: 'Probe.rozie', source: src, modifierRegistry: registry });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return code;
}

/** The `updated(...) { ... }` method body, or '' when the class has none. */
function updatedBody(code: string): string {
  const start = code.indexOf('\n  updated(');
  if (start < 0) return '';
  const rest = code.slice(start);
  return rest.slice(0, rest.indexOf('\n  }\n') + 4);
}

const PROPS_PROVIDER = `<rozie name="PropsProvider">
<props>{ id: { type: String, default: 'a' }, other: { type: String, default: 'x' } }</props>
<script>
$provide('probe:rebind', {
  get id() { return $props.id },
})
</script>
<template><div><slot /></div></template>
</rozie>`;

const CONSTANT_PROVIDER = `<rozie name="ConstProvider">
<props>{ id: { type: String, default: 'a' } }</props>
<script>
const api = { ping() {} }
$provide('probe:const', api)
</script>
<template><div><slot /></div></template>
</rozie>`;

const ALIAS_CONSUMER = `<rozie name="AliasConsumer">
<props>{ source: { type: String, default: undefined } }</props>
<data>{ seen: '' }</data>
<script>
const injected = $inject('probe:rebind', null)
let alias = null
alias = injected
const readAlias = () => $props.source ?? (alias && alias.id)
$watch(() => readAlias(), (v) => { $data.seen = v })
</script>
<template><div>{{ $data.seen }}</div></template>
</rozie>`;

const DIRECT_CONSUMER = `<rozie name="DirectConsumer">
<data>{ seen: '' }</data>
<script>
const injected = $inject('probe:rebind', null)
$watch(() => injected && injected.id, (v) => { $data.seen = v })
</script>
<template><div>{{ $data.seen }}</div></template>
</rozie>`;

const NO_INJECT = `<rozie name="NoInject">
<data>{ n: 0, seen: 0 }</data>
<script>
$watch(() => $data.n, (v) => { $data.seen = v })
</script>
<template><div>{{ $data.seen }}</div></template>
</rozie>`;

describe('Lit context re-bind (Quick 261205-m0z D-04)', () => {
  describe('provider: a $props-only provided value re-publishes when the prop changes', () => {
    const code = compile(PROPS_PROVIDER);
    const upd = updatedBody(code);

    it('emits an updated() branch gated on the prop the value reads, force-notifying consumers', () => {
      expect(upd, 'no updated() emitted').not.toBe('');
      // the branch for `id` calls setValue with the force flag
      expect(upd).toContain("changedProperties.has('id')");
      expect(upd).toMatch(
        /changedProperties\.has\('id'\)[\s\S]*?this\.__rozieCtxProvider_probe_rebind\.setValue\([\s\S]*?,\s*true\);/,
      );
    });

    it('does not re-publish for a prop the value does not read', () => {
      expect(upd).not.toContain("changedProperties.has('other')");
    });

    it('does not fire on the first update (the initialValue already published)', () => {
      expect(upd).toMatch(/if \(this\.__rozieCtxReady && \(changedProperties\.has\('id'\)\)\)/);
      // ...and the flag flips once the first update has run
      expect(upd).toMatch(/this\.__rozieCtxReady = true;/);
    });

    it('a constant provided value gets no re-publish branch', () => {
      expect(updatedBody(compile(CONSTANT_PROVIDER))).not.toMatch(/setValue\(/);
    });
  });

  describe('consumer: effect-route $watch re-runs when a publication arrives', () => {
    for (const [label, src] of [
      ['module-let alias read through a helper', ALIAS_CONSUMER],
      ['direct read of the injected binding', DIRECT_CONSUMER],
    ] as const) {
      describe(label, () => {
        const code = compile(src);

        it('the ContextConsumer bumps a version signal from its callback', () => {
          expect(code).toMatch(/new ContextConsumer\(this, \{[^}]*callback:/);
          expect(code).toMatch(/private __rozieCtxVer = signal\(0\)/);
        });

        it('the $watch effect touches the version signal', () => {
          const watchLine = code.split('\n').find((l) => l.includes('effect(() =>') && l.includes('__watchVal'));
          expect(watchLine, 'no effect-route $watch emitted').toBeDefined();
          expect(watchLine).toMatch(/this\.__rozieCtxVer\.value/);
        });

        it('value-compares when the version is the only thing that moved', () => {
          const watchLine = code.split('\n').find((l) => l.includes('effect(() =>') && l.includes('__watchVal'))!;
          expect(watchLine).toMatch(/Object\.is\(/);
        });
      });
    }

    it('a consumer with no effect-route $watch keeps the plain ContextConsumer (nothing to re-run)', () => {
      const code = compile(`<rozie name="PlainConsumer">
<script>
const injected = $inject('probe:rebind', null)
</script>
<template><div>{{ injected && injected.id }}</div></template>
</rozie>`);
      expect(code).toContain('new ContextConsumer(this, { context: __rozieCtx_probe_rebind, subscribe: true });');
      expect(code).not.toContain('__rozieCtxVer');
    });

    it('a props-route $watch alone does not opt a consumer in', () => {
      const code = compile(`<rozie name="PropsWatchConsumer">
<props>{ n: { type: Number, default: 0 } }</props>
<data>{ seen: 0 }</data>
<script>
const injected = $inject('probe:rebind', null)
$watch(() => $props.n, (v) => { $data.seen = v })
</script>
<template><div>{{ $data.seen }}</div></template>
</rozie>`);
      expect(code).not.toContain('__rozieCtxVer');
    });

    it('a component without $inject is untouched (no version signal, no extra touch)', () => {
      const code = compile(NO_INJECT);
      expect(code).not.toContain('__rozieCtxVer');
      expect(code).not.toContain('callback:');
    });
  });
});
