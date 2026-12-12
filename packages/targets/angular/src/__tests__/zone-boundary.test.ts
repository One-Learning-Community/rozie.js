/**
 * zone-boundary — emit INVARIANTS for the Angular zone boundary (quick 261207-aqa;
 * owner decision "Universal", planner decisions Z-1..Z-9). Invariants, never golden
 * strings (REQ-33): the runtime behaviour (zero ticks per engine frame, consumers
 * re-rendering through outputs / model writes / portals, zoneless pass-through) is
 * proven against a real NgZone in tests/angular-runtime/zoneBoundary.test.ts.
 *
 *   - each author `$onMount` hook (setup + its paired onDestroy) sits in ONE
 *     `runOutsideAngular` arrow; an early `return` in a hook cannot skip a later hook;
 *   - `$watch` callbacks run outside the zone, the first-run guard stays outside;
 *   - class-code `$emit`, model writes and the CVA sequence re-enter via `run`;
 *     TEMPLATE `$emit` is unchanged;
 *   - portal view creation and the reactive `update` re-enter the zone;
 *   - `private __rozieNgZone = inject(NgZone)` is the FIRST class field, `NgZone` comes
 *     from the component's own `@angular/core`, and a component with none of the
 *     constructs emits neither.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitAngular } from '../emitAngular.js';

function compile(src: string, filename = 'Probe.rozie'): string {
  const { ast, diagnostics: parseDiags } = parse(src, { filename });
  if (!ast) throw new Error(`parse() null AST: ${parseDiags.map((d) => d.code).join(', ')}`);
  const registry = createDefaultRegistry();
  const { ir } = lowerToIR(ast, { modifierRegistry: registry });
  if (!ir) throw new Error('lowerToIR() null IR');
  const { code, diagnostics } = emitAngular(ir, { filename, source: src, modifierRegistry: registry });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return code;
}

/** First class-field line of the emitted component class. */
function firstClassMember(code: string): string {
  const open = code.indexOf('export class ');
  const body = code.slice(code.indexOf('{', open) + 1);
  return body.split('\n').find((l) => l.trim().length > 0)!.trim();
}

const ENGINE = `<rozie name="Engine">
<props>{ zoom: { type: Number, default: 1 }, value: { type: Number, default: 0, model: true } }</props>
<data>{ n: 0 }</data>
<script>
$onMount(() => {
  const el = $refs.box
  const onFrame = () => { $data.n = $data.n + 1 }
  el.addEventListener('frame', onFrame)
  return () => el.removeEventListener('frame', onFrame)
})
$onMount(() => {
  if ($props.zoom > 100) return
  $data.n = 1
})
$watch(() => $props.zoom, (z) => { $data.n = z })
const announce = () => { $emit('moved', $data.n) }
const bump = () => { $model.value = $props.value + 1 }
</script>
<template><div ref="box" @click="announce()">{{ $data.n }}</div></template>
</rozie>`;

describe('angular zone boundary — emit invariants (quick 261207-aqa)', () => {
  const code = compile(ENGINE);

  it('declares NgZone from @angular/core and injects it as the FIRST class field', () => {
    expect(code).toMatch(/import \{[^}]*\bNgZone\b[^}]*\} from '@angular\/core';/);
    expect(code).not.toMatch(/NgZone[^\n]*from '@rozie\/runtime-angular'/);
    expect(firstClassMember(code)).toBe('private __rozieNgZone = inject(NgZone);');
    expect(code.split('private __rozieNgZone = inject(NgZone);').length - 1).toBe(1);
  });

  it('wraps each $onMount hook, its paired onDestroy registration included, in ONE runOutsideAngular', () => {
    const wrappers = code.match(/this\.__rozieNgZone\.runOutsideAngular\(\(\) => \{\n/g) ?? [];
    // two author hooks → two wrappers (the $watch callback is an expression-bodied wrapper)
    expect(wrappers).toHaveLength(2);
    const first = code.slice(code.indexOf('ngAfterViewInit()'));
    const firstWrapper = first.slice(first.indexOf('runOutsideAngular'), first.indexOf('});\n') + 4);
    expect(firstWrapper).toContain("addEventListener('frame'");
    expect(firstWrapper).toContain('this.__rozieDestroyRef.onDestroy(');
  });

  it('an early return in one hook cannot skip a later hook', () => {
    // the early-return hook is its own closure, so the later hook still runs
    const afterViewInit = code.slice(code.indexOf('ngAfterViewInit()'));
    const hooks = afterViewInit.split('this.__rozieNgZone.runOutsideAngular(').slice(1);
    expect(hooks).toHaveLength(2);
    expect(hooks[1]).toMatch(/return;/);
    expect(afterViewInit.indexOf('return;')).toBeGreaterThan(afterViewInit.indexOf('runOutsideAngular'));
  });

  it('runs the $watch callback outside the zone and keeps the first-run guard outside', () => {
    const watchLine = code.split('\n').find((l) => l.includes('__watchVal'))!;
    expect(watchLine).toMatch(/if \(this\.__rozieWatchInitial_0\) \{ this\.__rozieWatchInitial_0 = false; return; \} this\.__rozieNgZone\.runOutsideAngular\(\(\) =>/);
  });

  it('re-enters the zone for a class-code $emit and for a model write', () => {
    expect(code).toMatch(/this\.__rozieNgZone\.run\(\(\) => this\.moved\.emit\(/);
    expect(code).toMatch(/this\.__rozieNgZone\.run\(\(\) => \(?this\.value\.set\(/);
  });

  it('does NOT wrap $data writes (plain signals, no consumer code)', () => {
    expect(code).not.toMatch(/__rozieNgZone\.run\(\(\) => this\.n\.set/);
  });

  it('leaves a TEMPLATE $emit unwrapped (the renderer already runs template handlers in the zone)', () => {
    const tpl = compile(`<rozie name="TplEmit">
<script>
const noop = () => {}
</script>
<template><button @click="$emit('pressed')">x</button></template>
</rozie>`);
    expect(tpl).toContain('(click)="pressed.emit()"');
    expect(tpl).not.toContain('__rozieNgZone');
    expect(tpl).not.toMatch(/\bNgZone\b/);
  });

  it('wraps the CVA sequence of a single-model component inside the same run', () => {
    const cva = compile(`<rozie name="Cva">
<props>{ value: { type: Number, default: 0, model: true } }</props>
<script>
const set = () => { $model.value = 5 }
</script>
<template><button @click="set()">x</button></template>
</rozie>`);
    expect(cva).toMatch(
      /this\.__rozieNgZone\.run\(\(\) => \(this\.value\.set\(5\), this\.__rozieCvaOnChange\(this\.value\(\)\)\)\)/,
    );
  });

  it('re-enters the zone for a <listeners> $emit', () => {
    const lst = compile(`<rozie name="Lst">
<listeners>
  <listener :target="document" @keydown="$emit('key')" />
</listeners>
<template><div>x</div></template>
</rozie>`);
    expect(lst).toMatch(/this\.__rozieNgZone\.run\(\(\) => this\.key\.emit\(\)\)/);
    expect(firstClassMember(lst)).toBe('private __rozieNgZone = inject(NgZone);');
  });

  it('runs portal view creation and the reactive update inside the zone', () => {
    const portal = compile(`<rozie name="Pt">
<script>
$onMount(() => {
  const node = document.createElement('div')
  $portals.item(node, { item: 1 })
})
</script>
<template><div><slot name="item" portal :params="['item']" /></div></template>
</rozie>`);
    expect(portal).toMatch(/return this\.__rozieNgZone\.run\(\(\) => \{[\s\S]*?createEmbeddedView[\s\S]*?\}\);/);
    expect(firstClassMember(portal)).toBe('private __rozieNgZone = inject(NgZone);');

    const reactive = compile(`<rozie name="PtR">
<props>{ item: { type: Number, default: 1 } }</props>
<script>
let handle = null
$onMount(() => {
  const node = document.createElement('div')
  handle = $portals.item(node, { item: $props.item })
})
$watch(() => $props.item, (v) => { handle.update({ item: v }) })
</script>
<template><div><slot name="item" portal reactive :params="['item']" /></div></template>
</rozie>`);
    expect(reactive).toMatch(/update: \(s: unknown\): void => \{\n\s*this\.__rozieNgZone\.run\(\(\) => \{\n\s*Object\.assign\(view\.context as object, s as object, \{ \$implicit: s \}\);\n\s*view\.detectChanges\(\);/);
  });

  it('emits no NgZone import and no zone field for a component with none of the constructs', () => {
    const plain = compile(`<rozie name="Plain">
<props>{ label: { type: String, default: 'x' } }</props>
<data>{ n: 0 }</data>
<script>
const inc = () => { $data.n = $data.n + 1 }
</script>
<template><button @click="inc()">{{ $props.label }} {{ $data.n }}</button></template>
</rozie>`);
    expect(plain).not.toContain('NgZone');
    expect(plain).not.toContain('__rozieNgZone');
  });

  it('keeps an author binding named like the injected zone from colliding (renamed, never shadowed)', () => {
    const clash = compile(`<rozie name="Clash">
<script>
const __rozieNgZone = 1
$onMount(() => { void __rozieNgZone })
</script>
<template><div>x</div></template>
</rozie>`);
    // the author's binding is renamed, never shadowing the emitter's injected zone
    expect(clash).toContain('__rozieNgZone$local = 1');
    expect(clash.split('private __rozieNgZone = inject(NgZone);').length - 1).toBe(1);
    expect(clash).toContain('void this.__rozieNgZone$local;');
  });

  it('wraps an async $onMount as an async IIFE (inlined awaits are invalid TS)', () => {
    const asyncHook = compile(`<rozie name="Asy">
<data>{ n: 0 }</data>
<script>
$onMount(async () => { const r = await Promise.resolve(1); $data.n = r })
</script>
<template><div>{{ $data.n }}</div></template>
</rozie>`);
    expect(asyncHook).toMatch(/runOutsideAngular\(\(\) => \{\n\s*\(async \(\) => \{/);
  });
});
