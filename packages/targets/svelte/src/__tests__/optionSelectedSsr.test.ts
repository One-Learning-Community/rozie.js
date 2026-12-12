/**
 * Round 4 (C3) — `<option :selected="expr">` in Svelte server-rendered HTML.
 *
 * The binding is kept in step on the client by the `rozieSelected` action (fix round 1, F12), but
 * actions do not run on the server, so the server HTML lacked the initial `selected`. The emitter
 * also writes the `selected` attribute, which the server renders.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { compile as svelteCompile } from 'svelte/compiler';
import { render } from 'svelte/server';
import { afterAll, describe, expect, it } from 'vitest';
import { emitSvelte } from '../emitSvelte.js';

const SRC = `<rozie name="OptSsr">
<props>{ pick: { type: String, default: 'b' } }</props>
<template>
<select>
  <option value="a" :selected="$props.pick === 'a'">a</option>
  <option value="b" :selected="$props.pick === 'b'">b</option>
</select>
</template>
</rozie>`;

// Under this package's node_modules (git-ignored), so the module's `svelte/*` imports resolve.
const dir = join(dirname(fileURLToPath(import.meta.url)), '../../node_modules/.rozie-svelte-ssr');
mkdirSync(dir, { recursive: true });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function serverRender(props: Record<string, unknown>): Promise<string> {
  const { ast } = parse(SRC, { filename: 'OptSsr.rozie' });
  if (!ast) throw new Error('parse() returned null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null');
  const svelteSource = emitSvelte(ir, { filename: 'OptSsr.rozie', source: SRC }).code;
  let js = svelteCompile(svelteSource, { generate: 'server', filename: 'OptSsr.svelte' }).js.code;
  // Stand in for the runtime helpers (actions and listener helpers do nothing on the server).
  js = js.replace(
    /import \{([^}]*)\} from '@rozie\/runtime-svelte';/,
    (_m, names: string) => `const {${names}} = new Proxy({}, { get: () => () => ({}) });`,
  );
  const file = join(dir, `OptSsr-${Object.values(props).join('-')}.js`);
  writeFileSync(file, js);
  const Component = (await import(/* @vite-ignore */ file)).default;
  return render(Component, { props }).body;
}

describe('Svelte SSR: <option :selected> (round 4, C3)', () => {
  it('the server HTML carries the initial selected attribute', async () => {
    const html = await serverRender({ pick: 'a' });
    expect(html).toMatch(/<option value="a"[^>]* selected[^>]*>/);
    expect(html).not.toMatch(/<option value="b"[^>]* selected[^>]*>/);
  });

  it('follows the prop', async () => {
    const html = await serverRender({ pick: 'b' });
    expect(html).toMatch(/<option value="b"[^>]* selected[^>]*>/);
    expect(html).not.toMatch(/<option value="a"[^>]* selected[^>]*>/);
  });
});
