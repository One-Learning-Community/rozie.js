/**
 * Quick 261207-aqa (item 2) — mounted proof that a `$inject` module-let alias follows a
 * provider's re-publication on Lit.
 *
 * A provider that publishes a SNAPSHOT-field object (`$provide('k', { id: $props.ident })`,
 * not a getter) re-publishes a NEW object from `updated()` when `id` changes. A consumer
 * that aliases the injected value through the idiom `let ctx = null; ctx = injected` holds
 * the OLD object in `ctx` (the alias never goes through the accessor again), so a helper
 * reading `ctx && ctx.id` rendered the stale value. The consumer's `callback` now re-binds
 * the alias on every publication.
 *
 * Same compile / transpile / write-under-node_modules / happy-dom pattern as
 * `computedMemoStability.test.ts`. This asserts the runtime INVARIANT (the consumer
 * renders the provider's current id), not an emitted string.
 *
 * MUST FAIL against the pre-fix emitter (the consumer stays on 'a').
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { compile } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const TMP_DIR = resolve(HERE, '.tmp-inject-alias-rebind');

const PROVIDER = `<rozie name="SnapProvider">
<props>
{
  ident: { type: String, default: 'a' },
}
</props>
<script>
$provide('probe:snap', { id: $props.ident })
</script>
<template>
<div><slot /></div>
</template>
</rozie>
`;

const CONSUMER = `<rozie name="SnapConsumer">
<script lang="ts">
const c = $inject('probe:snap', null)
let ctx: any = null
ctx = c
const readId = () => (ctx && ctx.id) ?? 'none'
</script>
<template>
<span>{{ readId() }}</span>
</template>
</rozie>
`;

interface SettleEl {
  updateComplete: Promise<boolean>;
  hasUpdated: boolean;
  isUpdatePending: boolean;
}
interface ProviderEl extends HTMLElement, SettleEl {
  ident: string;
  updateComplete: Promise<boolean>;
}
interface ConsumerEl extends HTMLElement, SettleEl {
  requestUpdate(): void;
}

async function load(src: string, name: string): Promise<void> {
  const result = compile(src, { target: 'lit', filename: `${name}.rozie`, sourceMap: false });
  expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const transpiled = ts.transpileModule(result.code, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      experimentalDecorators: true,
      useDefineForClassFields: false,
    },
  }).outputText;
  mkdirSync(TMP_DIR, { recursive: true });
  const out = resolve(TMP_DIR, `${name}.mjs`);
  writeFileSync(out, transpiled, 'utf8');
  await import(pathToFileURL(out).href);
}

/** Poll until every element has completed its first update and has none pending. */
async function settle(...els: SettleEl[]): Promise<void> {
  for (let i = 0; i < 200; i++) {
    await Promise.all(els.map((e) => e.updateComplete));
    await new Promise((r) => setTimeout(r, 5));
    if (els.every((e) => e.hasUpdated && !e.isUpdatePending)) return;
  }
  throw new Error('elements never settled');
}

const text = (el: HTMLElement): string => el.shadowRoot?.textContent?.trim() ?? '';

describe('Lit $inject module-let alias follows a re-publishing provider (quick 261207-aqa)', () => {
  beforeAll(async () => {
    await load(PROVIDER, 'SnapProvider');
    await load(CONSUMER, 'SnapConsumer');
  });

  afterAll(() => {
    rmSync(TMP_DIR, { recursive: true, force: true });
  });

  it('the consumer renders the provider id at mount, then follows a new snapshot object', async () => {
    const provider = document.createElement('rozie-snap-provider') as ProviderEl;
    const consumer = document.createElement('rozie-snap-consumer') as ConsumerEl;
    provider.appendChild(consumer);
    document.body.appendChild(provider);
    await settle(provider, consumer);
    // The alias is assigned in `firstUpdated` (after the first render) on the pre-fix emit;
    // force one re-render so this assertion isolates the re-publication step below.
    consumer.requestUpdate();
    await settle(provider, consumer);
    expect(text(consumer)).toBe('a');

    provider.ident = 'b';
    await settle(provider, consumer);
    expect(text(consumer)).toBe('b');
  });
});
