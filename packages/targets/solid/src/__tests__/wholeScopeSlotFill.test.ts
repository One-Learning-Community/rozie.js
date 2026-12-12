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
import { emitSolid } from '../emitSolid.js';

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
  threadParamTypes(ir, file, new IRCache({ modifierRegistry: registry }), new ProducerResolver({ root: dir }), 'solid', diagnostics);
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return emitSolid(ir, { filename: file, source: CONSUMER }).code;
}

describe('Solid: <template #name="scope"> (round 4, C1)', () => {
  it('binds the identifier to the slot function argument', () => {
    const code = compile();
    expect(code).toContain('rowSlot={(scope) =>');
    expect(code).toContain('headSlot={(h) =>');
    expect(code).toContain('rozieDisplay(scope.item.name)');
  });
});

// A reactive portal slot hands its fill a scope ACCESSOR, so a whole-scope fill reads the
// accessor's value (`p` → `_rozieScope()`), which keeps every read tracked.
const PORTAL_PRODUCER = `<rozie name="ScopePortal">
<template>
<div><slot name="pop" portal reactive :params="['label']" /></div>
</template>
</rozie>`;

const PORTAL_CONSUMER = `<rozie name="ScopePortalHost">
<components>{ ScopePortal: './ScopePortal.rozie' }</components>
<template>
<ScopePortal>
  <template #pop="p"><b>{{ p.label }}</b></template>
</ScopePortal>
</template>
</rozie>`;

describe('Solid: <template #name="scope"> on a reactive portal slot (round 4, C1)', () => {
  it('reads the scope accessor', () => {
    writeFileSync(join(dir, 'ScopePortal.rozie'), PORTAL_PRODUCER);
    const file = join(dir, 'ScopePortalHost.rozie');
    const registry = createDefaultRegistry();
    const { ast } = parse(PORTAL_CONSUMER, { filename: file });
    const { ir } = lowerToIR(ast!, { modifierRegistry: registry });
    const diagnostics: Diagnostic[] = [];
    threadParamTypes(ir!, file, new IRCache({ modifierRegistry: registry }), new ProducerResolver({ root: dir }), 'solid', diagnostics);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const code = emitSolid(ir!, { filename: file, source: PORTAL_CONSUMER }).code;
    expect(code).toContain('popSlot={_rozieScope =>');
    expect(code).toContain('rozieDisplay(_rozieScope().label)');
  });
});
