// Portal content reads an ancestor's context (Quick 261205-m0z, D-11) — Svelte, mounted.
//
// The Svelte portal closure mounts the consumer's snippet with the imperative `mount(PortalHost,
// { target, props })`. `mount()` inherits the component context that is CURRENT at call time, so
// a portal called from the wrapper's `$onMount` (the component is still initialising) happens to
// see the ancestors' contexts, while a portal called later from a timer or after an `await`
// (an engine event: a MapLibre popup on reconcile, a FullCalendar re-render on navigate) runs
// with no component context and the injected value is lost.
//
// This test compiles the real examples through `emitSvelte` -> `svelte/compiler` -> an in-memory
// ESM evaluator, and mounts them in happy-dom. The $onMount rows are the green pin; the timer /
// after-an-await rows are the case that is red before the fix. A reactive slot must still update
// in place and dispose must still remove the content.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../../../core/src/parse.js';
import { lowerToIR } from '../../../core/src/ir/lower.js';
import { createDefaultRegistry } from '../../../core/src/modifiers/registerBuiltins.js';
import { emitSvelte } from '../src/emitSvelte.js';
import * as runtimeSvelte from '../../../runtime/svelte/src/index.js';
import * as svelteCompiler from 'svelte/compiler';
import * as svelteInternalClient from 'svelte/internal/client';
import 'svelte/internal/disclose-version';
import * as svelte from 'svelte';

const HERE = dirname(fileURLToPath(import.meta.url));
const EXAMPLES = resolve(HERE, '../../../../examples');
const RUNTIME_SRC = resolve(HERE, '../../../runtime/svelte/src');

type Input =
  | { rozie: string }
  | { rozieSource: string }
  | { svelte: string }
  | { runtimeFile: string };

function emitRozie(name: string, path: string, src: string): string {
  const parsed = parse(src, { filename: path });
  if (!parsed.ast) throw new Error(`parse failed: ${name}`);
  const lowered = lowerToIR(parsed.ast, { modifierRegistry: createDefaultRegistry() });
  if (!lowered.ir) throw new Error(`lowerToIR failed: ${name}`);
  const emitted = emitSvelte(lowered.ir, { filename: path, source: src });
  const errors = emitted.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new Error(JSON.stringify(errors));
  return emitted.code;
}

function toSvelteSource(name: string, input: Input): string {
  if ('rozie' in input) {
    const path = resolve(EXAMPLES, input.rozie);
    return emitRozie(name, path, readFileSync(path, 'utf8'));
  }
  if ('rozieSource' in input) {
    return emitRozie(name, resolve(EXAMPLES, `${name}.rozie`), input.rozieSource);
  }
  if ('runtimeFile' in input) return readFileSync(resolve(RUNTIME_SRC, input.runtimeFile), 'utf8');
  return input.svelte;
}

async function evalEsModule(
  source: string,
  importMap: Record<string, unknown>,
): Promise<unknown> {
  let body = source.replace(/^[\t ]*import\s+['"]([^'"]+)['"];?[\t ]*$/gm, '');
  body = body.replace(
    /^[\t ]*import\s+([\s\S]+?)\s+from\s+['"]([^'"]+)['"];?[\t ]*$/gm,
    (_m, clauseRaw: string, spec: string) => {
      const safe = JSON.stringify(spec);
      const clause = clauseRaw.trim();
      if (clause.startsWith('* as ')) return `const ${clause.slice(5).trim()} = __imports[${safe}];`;
      if (clause.startsWith('{')) {
        const dest = clause
          .replace(/^\{|\}$/g, '')
          .split(',')
          .map((e) => e.trim())
          .filter(Boolean)
          .map((e) => e.replace(/\s+as\s+/, ': '))
          .join(', ');
        return `const { ${dest} } = __imports[${safe}];`;
      }
      return `const ${clause} = __imports[${safe}].default;`;
    },
  );
  body = body.replace(/^[\t ]*export\s+default\s+/gm, '__exports.default = ');
  const factory = new Function(
    `"use strict"; return (async function (__imports, __exports) { ${body}\n return __exports; });`,
  )();
  return (await factory(importMap, {})).default;
}

/** Compile a set of components; each may import the earlier ones by `<Name>.svelte`. */
async function compileGraph(files: Array<[string, Input]>): Promise<Record<string, unknown>> {
  const registry: Record<string, unknown> = {};
  for (const [name, input] of files) {
    const compiled = svelteCompiler.compile(toSvelteSource(name, input), {
      generate: 'client',
      filename: `${name}.svelte`,
      runes: true,
    });
    const importMap = new Proxy(
      {
        'svelte/internal/client': svelteInternalClient,
        'svelte/internal/disclose-version': {},
        svelte,
        '@rozie/runtime-svelte': runtimeSvelte,
      } as Record<string, unknown>,
      {
        get(target, spec: string) {
          if (spec in target) return target[spec];
          const m = /([^/]+)\.svelte$/.exec(spec);
          if (m && m[1] in registry) return { default: registry[m[1]] };
          throw new Error(`unmapped import ${spec} in ${name}`);
        },
      },
    );
    registry[name] = await evalEsModule(compiled.js.code, importMap);
  }
  return registry;
}

const RUNTIME: Array<[string, Input]> = [
  ['PortalHost', { runtimeFile: 'PortalHost.svelte' }],
  ['PortalHostReactive', { runtimeFile: 'PortalHostReactive.svelte' }],
];

const mountedTargets: Array<{ target: HTMLElement; instance: unknown }> = [];

function mountInto(component: unknown, props: Record<string, unknown> = {}): HTMLElement {
  const target = document.body.appendChild(document.createElement('div'));
  const instance = svelte.mount(component as never, { target, props });
  svelte.flushSync();
  mountedTargets.push({ target, instance });
  return target;
}

afterEach(() => {
  for (const { target, instance } of mountedTargets.splice(0)) {
    try {
      svelte.unmount(instance as never);
    } catch {
      /* already unmounted by the test */
    }
    target.remove();
  }
});

const ITEMS = [
  { id: 1, label: 'Alpha' },
  { id: 2, label: 'Beta' },
];

describe('Svelte portal content reads the wrapper ancestor context (D-11)', () => {
  it('reads a Rozie $provide above PortalList (rows mounted from $onMount) and round-trips', async () => {
    const g = await compileGraph([
      ...RUNTIME,
      ['ThemeProvider', { rozie: 'ThemeProvider.rozie' }],
      ['ThemeButton', { rozie: 'ThemeButton.rozie' }],
      ['PortalList', { rozie: 'PortalList.rozie' }],
      ['PortalContextDemo', { rozie: 'demos/PortalContextDemo.rozie' }],
    ]);
    const target = mountInto(g.PortalContextDemo);
    const buttons = target.querySelectorAll('[data-theme-button]');
    expect(buttons).toHaveLength(2);
    expect(buttons[0].textContent?.trim()).toBe('red');
    expect(buttons[1].textContent?.trim()).toBe('red');
    (buttons[0] as HTMLElement).click();
    svelte.flushSync();
    const after = target.querySelectorAll('[data-theme-button]');
    expect(after[0].textContent?.trim()).toBe('green');
    expect(after[1].textContent?.trim()).toBe('green');
  });

  it('reads a Rozie $provide when the portal is called from a timer and after an await', async () => {
    const g = await compileGraph([
      ...RUNTIME,
      ['ThemeProvider', { rozie: 'ThemeProvider.rozie' }],
      ['ThemeButton', { rozie: 'ThemeButton.rozie' }],
      ['PortalTimerList', { rozie: 'PortalTimerList.rozie' }],
      ['PortalContextTimerDemo', { rozie: 'demos/PortalContextTimerDemo.rozie' }],
    ]);
    const target = mountInto(g.PortalContextTimerDemo);
    await vi.waitFor(() =>
      expect(target.querySelectorAll('[data-portal-context-label]')).toHaveLength(2),
    );
    svelte.flushSync();
    const buttons = target.querySelectorAll('[data-theme-button]');
    expect(buttons).toHaveLength(2);
    expect(buttons[0].textContent?.trim()).toBe('red');
    expect(buttons[1].textContent?.trim()).toBe('red');
  });

  it('reads a native setContext() of an ancestor, from $onMount and from a timer', async () => {
    const g = await compileGraph([
      ...RUNTIME,
      ['PortalList', { rozie: 'PortalList.rozie' }],
      ['PortalTimerList', { rozie: 'PortalTimerList.rozie' }],
      [
        'NativeReader',
        {
          svelte: `<script>
  import { getContext } from 'svelte';
  const v = getContext('ancestor-key') ?? 'ancestor-missing';
</script>
<span data-native>{v}</span>`,
        },
      ],
      [
        'HostNow',
        {
          svelte: `<script>
  import { setContext } from 'svelte';
  import PortalList from './PortalList.svelte';
  import NativeReader from './NativeReader.svelte';
  setContext('ancestor-key', 'ancestor-ok');
  let { items } = $props();
</script>
<PortalList {items}>
  {#snippet item(s)}<NativeReader />{/snippet}
</PortalList>`,
        },
      ],
      [
        'HostLater',
        {
          svelte: `<script>
  import { setContext } from 'svelte';
  import PortalTimerList from './PortalTimerList.svelte';
  import NativeReader from './NativeReader.svelte';
  setContext('ancestor-key', 'ancestor-ok');
  let { items } = $props();
</script>
<PortalTimerList {items}>
  {#snippet item(s)}<NativeReader />{/snippet}
</PortalTimerList>`,
        },
      ],
    ]);
    const now = mountInto(g.HostNow, { items: ITEMS });
    const nowSpans = now.querySelectorAll('[data-native]');
    expect(nowSpans).toHaveLength(2);
    expect(nowSpans[0].textContent).toBe('ancestor-ok');
    expect(nowSpans[1].textContent).toBe('ancestor-ok');

    const later = mountInto(g.HostLater, { items: ITEMS });
    await vi.waitFor(() => expect(later.querySelectorAll('[data-native]')).toHaveLength(2));
    const laterSpans = later.querySelectorAll('[data-native]');
    expect(laterSpans[0].textContent).toBe('ancestor-ok');
    expect(laterSpans[1].textContent).toBe('ancestor-ok');
  });

  it('a reactive slot still updates in place (marker survives) and dispose does not throw', async () => {
    const g = await compileGraph([
      ...RUNTIME,
      [
        'ReactiveBox',
        {
          rozieSource: `<rozie name="ReactiveBox">
<script>
let handle = null
let node = null
$onMount(() => {
  node = document.createElement('div')
  node.setAttribute('data-box', '')
  $el.appendChild(node)
  handle = $portals.item(node, { label: 'one' })
  return () => {}
})
const bump = (label) => { handle.update({ label }) }
const drop = () => { handle.dispose() }
$expose({ bump, drop })
</script>
<template>
<div class="box"><slot name="item" portal reactive :params="['label']" /></div>
</template>
</rozie>`,
        },
      ],
      [
        'Host',
        {
          svelte: `<script>
  import { setContext } from 'svelte';
  import ReactiveBox from './ReactiveBox.svelte';
  setContext('ancestor-key', 'ancestor-ok');
  let box = $state();
  export function api() { return box; }
</script>
<ReactiveBox bind:this={box}>
  {#snippet item(s)}<p data-cell><em data-label>{s.label}</em></p>{/snippet}
</ReactiveBox>`,
        },
      ],
    ]);
    const target = mountInto(g.Host);
    const cell = target.querySelector('[data-cell]') as HTMLElement;
    expect(cell).not.toBeNull();
    expect(target.querySelector('[data-label]')!.textContent).toBe('one');
    cell.setAttribute('data-marker', 'kept');
    // Reach the exposed handle through the instance exports.
    const inst = mountedTargets[mountedTargets.length - 1].instance as { api(): { bump(l: string): void; drop(): void } };
    inst.api().bump('two');
    svelte.flushSync();
    expect(target.querySelector('[data-label]')!.textContent).toBe('two');
    expect(target.querySelector('[data-cell]')).toBe(cell);
    expect(cell.getAttribute('data-marker')).toBe('kept');
    // dispose() is `unmount(inst)` and is unchanged by the context work. (Svelte's own
    // unmount() of an `{@render}`-only host leaves the rendered nodes to the engine, which
    // clears its container itself, so removal is not asserted here.)
    expect(() => inst.api().drop()).not.toThrow();
  });
});
