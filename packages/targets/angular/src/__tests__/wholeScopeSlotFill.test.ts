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

function compile(): string {
  const file = join(dir, 'ScopeHost.rozie');
  const registry = createDefaultRegistry();
  const { ast } = parse(CONSUMER, { filename: file });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: registry });
  if (!ir) throw new Error('lowerToIR() returned null');
  const diagnostics: Diagnostic[] = [];
  threadParamTypes(ir, file, new IRCache({ modifierRegistry: registry }), new ProducerResolver({ root: dir }), 'angular', diagnostics);
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return emitAngular(ir, { filename: file, source: CONSUMER }).code;
}

describe('Angular: <template #name="scope"> (round 4, C1)', () => {
  it('binds the identifier to the template context $implicit (the whole params object)', () => {
    const code = compile();
    expect(code).toMatch(/<ng-template #row let-scope>/);
    expect(code).toMatch(/<ng-template #head let-h>/);
    expect(code).toContain('rozieDisplay(scope.item.name)');
    expect(code).toContain('rozieDisplay(h.title)');
  });
});
