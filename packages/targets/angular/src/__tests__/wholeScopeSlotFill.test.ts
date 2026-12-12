/**
 * Round 4 (C1) — `<template #name="scope">`: a bare identifier binds the slot's whole params
 * object, as in Vue. It used to be dropped (the fill compiled with `scope` unbound).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDefaultRegistry,
  type Diagnostic,
  IRCache,
  lowerToIR,
  parse,
  ProducerResolver,
  threadParamTypes,
} from '@rozie/core';
import { parse as babelParse } from '@babel/parser';
import { parseTemplate } from '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { emitAngular } from '../emitAngular.js';

const PRODUCER = `<rozie name="ScopeList">
<props>{ items: { type: Array, default: () => [] } }</props>
<template>
<div>
  <slot name="head" :title="'T'" />
  <ul><li r-for="(item, index) in $props.items" :key="index"><slot name="row" :item="item" :index="index" /></li></ul>
</div>
</template>
</rozie>`;

const CONSUMER = `<rozie name="ScopeHost">
<components>{ ScopeList: './ScopeList.rozie' }</components>
<data>{ items: [{ name: 'a' }] }</data>
<template>
<ScopeList :items="$data.items">
  <template #row="scope"><b>{{ scope.item.name }}:{{ scope.index }}</b></template>
  <template #head="h"><i>{{ h.title }}</i></template>
</ScopeList>
</template>
</rozie>`;

// Under this package's node_modules (git-ignored): the consumer resolves its producer from disk.
const dir = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/.rozie-whole-scope');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'ScopeList.rozie'), PRODUCER);

function compile(consumer = CONSUMER, name = 'ScopeHost'): string {
  const file = join(dir, `${name}.rozie`);
  const registry = createDefaultRegistry();
  const { ast } = parse(consumer, { filename: file });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: registry });
  if (!ir) throw new Error('lowerToIR() returned null');
  const diagnostics: Diagnostic[] = [];
  threadParamTypes(ir, file, new IRCache({ modifierRegistry: registry }), new ProducerResolver({ root: dir }), 'angular', diagnostics);
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return emitAngular(ir, { filename: file, source: consumer }).code;
}

describe('Angular: <template #name="scope"> (round 4, C1)', () => {
  it('binds the identifier to the template context $implicit (the whole params object)', () => {
    const code = compile();
    expect(code).toMatch(/<ng-template #row let-scope\$\$scope>/);
    expect(code).toMatch(/<ng-template #head let-h\$\$scope>/);
    expect(code).toContain('rozieDisplay(scope$$scope.item.name)');
    expect(code).toContain('rozieDisplay(h$$scope.title)');
  });
});

// Round 4c (C10): the whole-scope name is bound under a generated name (`<name>$$scope`) and the
// fill's references to it are rewritten, so a scope named like an identifier the emitter
// generates (`props` on React, `local` on Solid, a bare prop name on Svelte/Vue/Angular) no
// longer captures the component's own `$props.label` read.
const CAPTURE_PRODUCER = `<rozie name="CaptureProducer">
<template>
<div>
  <slot name="head" :title="'T'" />
  <slot name="row" :item="{ name: 'n' }" />
  <slot name="foot" :note="'N'" />
</div>
</template>
</rozie>`;

const CAPTURE_CONSUMER = `<rozie name="CaptureHost">
<components>{ CaptureProducer: './CaptureProducer.rozie' }</components>
<props>{ label: { type: String, default: 'L' } }</props>
<data>{ count: 1 }</data>
<template>
<CaptureProducer>
  <template #head="props"><i>{{ $props.label }}/{{ props.title }}</i></template>
  <template #row="local"><b>{{ $props.label }}/{{ local.item.name }}</b></template>
  <template #foot="label"><u>{{ $props.label }}/{{ label.note }}/{{ $data.count }}</u></template>
</CaptureProducer>
</template>
</rozie>`;

describe('Angular: a whole-scope name cannot capture an emitted identifier (round 4c, C10)', () => {
  it('binds a generated name and reads $props.label from the component', () => {
    writeFileSync(join(dir, 'CaptureProducer.rozie'), CAPTURE_PRODUCER);
    const code = compile(CAPTURE_CONSUMER, 'CaptureHost');
    expect(code).toContain('<ng-template #head let-props$$scope><i>{{ label() }}/{{ rozieDisplay(props$$scope.title) }}</i>');
    expect(code).toContain('<ng-template #row let-local$$scope><b>{{ label() }}/{{ rozieDisplay(local$$scope.item.name) }}</b>');
    expect(code).toContain('<ng-template #foot let-label$$scope><u>{{ label() }}/{{ rozieDisplay(label$$scope.note) }}/{{ count() }}</u>');
  });
});

// Round 4c (C8): a whole-scope fill on a producer slot that declares no params. The producer
// passes nothing, so `scope` is `{}` on every target and the fill keeps the no-param emit shape
// (React default children stay raw children, Lit projects through the light DOM, Angular binds
// no `let-`). Before: React rendered a function child, Lit threw a ReferenceError, and the
// other targets read `undefined`.
const EMPTY_PRODUCER = `<rozie name="EmptyScope">
<template>
<div><slot name="note" /><slot /></div>
</template>
</rozie>`;

const EMPTY_CONSUMER = `<rozie name="EmptyScopeHost">
<components>{ EmptyScope: './EmptyScope.rozie' }</components>
<template>
<EmptyScope>
  <template #note="n"><i>{{ n.value ?? 'none' }}</i></template>
  <template #default="d"><b>{{ d.value ?? 'none' }}</b></template>
</EmptyScope>
</template>
</rozie>`;

describe('Angular: whole-scope fill of a slot with no params (round 4c, C8)', () => {
  it('binds `{}` and keeps the no-param shape', () => {
    writeFileSync(join(dir, 'EmptyScope.rozie'), EMPTY_PRODUCER);
    const code = compile(EMPTY_CONSUMER, 'EmptyScopeHost');
    expect(code).not.toContain('$$scope');
    expect(code.match(/\(\{\}\)\.value \?\? 'none'/g)).toHaveLength(2);
    expect(code).not.toContain('let-');
  });
});

// Round 4e (E2): the `{}` a no-param whole scope becomes is printed parenthesised, so an
// inline-statement handler that starts with the scope (`n.onClose?.()`) is not read as a block
// (`{ {}.onClose?.(); }` was a SyntaxError), including inside a hoisted modifier wrapper.
const HANDLER_CONSUMER = `<rozie name="EmptyHandlerHost">
<components>{ EmptyScope: './EmptyScope.rozie' }</components>
<script>
function go() {}
</script>
<template>
<EmptyScope>
  <template #note="n"><button @click="n.onClose?.()">x</button><button @click="n.ok && go()">y</button><button @click.self="n.onClose?.()">z</button></template>
</EmptyScope>
</template>
</rozie>`;

describe('Angular: a handler on a whole-scope fill of a slot with no params (round 4e, E2)', () => {
  it('prints the scope as `({})`', () => {
    writeFileSync(join(dir, 'EmptyScope.rozie'), EMPTY_PRODUCER);
    const code = compile(HANDLER_CONSUMER, 'EmptyHandlerHost');
    expect(code).toContain('({}).onClose?.()');
    expect(code).toContain('({}).ok && ');
    expect(code).not.toMatch(/(^|[^(])\{\}\./m);
    expect(() => babelParse(code, { sourceType: 'module', plugins: ['typescript', 'decorators'] })).not.toThrow();
    const template = code.slice(code.indexOf('template: `') + 11, code.indexOf('`,', code.indexOf('template: `')));
    expect(parseTemplate(template, 'EmptyHandlerHost.html').errors ?? []).toEqual([]);
  });
});

// Round 4e (E4): the C10 spec's own example, a default-slot fill named `props`.
const DEFAULT_PRODUCER = `<rozie name="DefaultProducer">
<template>
<div><slot :x="'X'" /></div>
</template>
</rozie>`;

const DEFAULT_CONSUMER = `<rozie name="DefaultHost">
<components>{ DefaultProducer: './DefaultProducer.rozie' }</components>
<props>{ label: { type: String, default: 'L' } }</props>
<template>
<DefaultProducer>
  <template #default="props"><i>{{ $props.label }}/{{ props.x }}</i></template>
</DefaultProducer>
</template>
</rozie>`;

describe('Angular: default-slot fill named `props` (round 4e, E4)', () => {
  it('reads $props.label from the component and props.x from the slot', () => {
    writeFileSync(join(dir, 'DefaultProducer.rozie'), DEFAULT_PRODUCER);
    const code = compile(DEFAULT_CONSUMER, 'DefaultHost');
    expect(code).toContain('<ng-template #defaultSlot let-props$$scope><i>{{ label() }}/{{ rozieDisplay(props$$scope.x) }}</i></ng-template>');
  });
});
