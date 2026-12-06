// Portal content reads an ancestor's context (Quick 261205-m0z, D-11) — Vue, mounted.
//
// The Vue portal closure mounts the consumer's slot content with the imperative
// `render(vnode, container)`. A vnode rendered that way has no parent component and the
// empty app context, so `inject()` inside the portal content found nothing: not the app's
// `provide`, not a `provide()` of an ancestor of the wrapper, not a Rozie `$provide`.
//
// This test compiles the real examples through `emitVue` -> `@vue/compiler-sfc` -> TS strip
// -> an in-memory ESM evaluator, mounts them with `@vue/test-utils`, and asserts that the
// portal content (rendered into engine-owned DOM) reads all three kinds of context.
//
// PortalList mounts its rows from `$onMount`; PortalTimerList calls the portal from a timer
// and a promise continuation. Both must read the context, and a reactive update plus a
// dispose must still behave as before.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from '@babel/core';
import * as vue from 'vue';
import { compileScript, parse as parseSfc } from '@vue/compiler-sfc';
import { mount } from '@vue/test-utils';
import { parse } from '../../../core/src/parse.js';
import { lowerToIR } from '../../../core/src/ir/lower.js';
import { createDefaultRegistry } from '../../../core/src/modifiers/registerBuiltins.js';
import { emitVue } from '../src/emitVue.js';
import * as runtimeVue from '../../../runtime/vue/src/index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const EXAMPLES = resolve(HERE, '../../../../examples');

type Source = string | { source: string };

function emitSfc(name: string, input: Source): string {
  const path = resolve(EXAMPLES, typeof input === 'string' ? input : `${name}.rozie`);
  const src = typeof input === 'string' ? readFileSync(path, 'utf8') : input.source;
  const parsed = parse(src, { filename: path });
  if (!parsed.ast) throw new Error(`parse failed: ${name}`);
  const lowered = lowerToIR(parsed.ast, { modifierRegistry: createDefaultRegistry() });
  if (!lowered.ir) throw new Error(`lowerToIR failed: ${name}`);
  const emitted = emitVue(lowered.ir, { filename: path, source: src });
  const errors = emitted.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new Error(JSON.stringify(errors));
  return emitted.code;
}

/** .vue source -> a JS module string (script setup compiled with the template inlined). */
function sfcToJs(name: string, sfc: string): string {
  const { descriptor, errors } = parseSfc(sfc, { filename: `${name}.vue` });
  if (errors.length > 0) throw new Error(`sfc parse: ${errors.map(String).join('; ')}`);
  const script = compileScript(descriptor, { id: name, inlineTemplate: true });
  const out = transformSync(script.content, {
    filename: `${name}.ts`,
    babelrc: false,
    configFile: false,
    presets: [['@babel/preset-typescript', { onlyRemoveTypeImports: false }]],
  });
  return out!.code!;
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
    `"use strict"; return (function (__imports, __exports) { ${body}\n return __exports; });`,
  )();
  return factory(importMap, {}).default;
}

/** Compile a set of examples; each may import the earlier ones by `<Name>.vue`. */
async function compileGraph(files: Array<[string, Source]>): Promise<Record<string, unknown>> {
  const registry: Record<string, unknown> = {};
  for (const [name, file] of files) {
    const js = sfcToJs(name, emitSfc(name, file));
    const importMap = new Proxy(
      { vue, '@rozie/runtime-vue': runtimeVue } as Record<string, unknown>,
      {
        get(target, spec: string) {
          if (spec in target) return target[spec];
          const m = /([^/]+)\.vue$/.exec(spec);
          if (m && m[1] in registry) return { default: registry[m[1]] };
          throw new Error(`unmapped import ${spec} in ${name}`);
        },
      },
    );
    registry[name] = await evalEsModule(js, importMap);
  }
  return registry;
}

const ITEMS = [
  { id: 1, label: 'Alpha' },
  { id: 2, label: 'Beta' },
];

/** A fill component that reads all three kinds of context the portal content can see. */
const NativeReader = vue.defineComponent({
  name: 'NativeReader',
  setup() {
    const fromApp = vue.inject<string>('app-key', 'app-missing');
    const fromAncestor = vue.inject<string>('ancestor-key', 'ancestor-missing');
    return () =>
      vue.h('span', { 'data-native': '' }, `${fromApp}|${fromAncestor}`);
  },
});

/** Inline reactive portal wrapper: mounts one cell, `bump(label)` -> handle.update(scope). */
const REACTIVE_BOX = {
  source: `<rozie name="ReactiveBox">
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
};

afterEach(() => {
  document.body.innerHTML = '';
});

const flush = async (): Promise<void> => {
  await vue.nextTick();
};

describe('Vue portal content reads the wrapper ancestor context (D-11)', () => {
  it('reads a Rozie $provide above PortalList (rows mounted from $onMount)', async () => {
    const g = await compileGraph([
      ['ThemeProvider', 'ThemeProvider.rozie'],
      ['ThemeButton', 'ThemeButton.rozie'],
      ['PortalList', 'PortalList.rozie'],
      ['PortalContextDemo', 'demos/PortalContextDemo.rozie'],
    ]);
    const wrapper = mount(g.PortalContextDemo as never, { attachTo: document.body });
    await flush();
    const buttons = wrapper.element.querySelectorAll('[data-theme-button]');
    expect(buttons).toHaveLength(2);
    expect(buttons[0].textContent?.trim()).toBe('red');
    expect(buttons[1].textContent?.trim()).toBe('red');
    // Reactive round-trip: a click calls the injected provider's cycle().
    (buttons[0] as HTMLElement).click();
    await flush();
    const after = wrapper.element.querySelectorAll('[data-theme-button]');
    expect(after[0].textContent?.trim()).toBe('green');
    expect(after[1].textContent?.trim()).toBe('green');
    wrapper.unmount();
  });

  it('reads a Rozie $provide when the portal is called from a timer and after an await', async () => {
    const g = await compileGraph([
      ['ThemeProvider', 'ThemeProvider.rozie'],
      ['ThemeButton', 'ThemeButton.rozie'],
      ['PortalTimerList', 'PortalTimerList.rozie'],
      ['PortalContextTimerDemo', 'demos/PortalContextTimerDemo.rozie'],
    ]);
    const wrapper = mount(g.PortalContextTimerDemo as never, { attachTo: document.body });
    await vi.waitFor(() =>
      expect(wrapper.element.querySelectorAll('[data-portal-context-label]')).toHaveLength(2),
    );
    const buttons = wrapper.element.querySelectorAll('[data-theme-button]');
    expect(buttons).toHaveLength(2);
    expect(buttons[0].textContent?.trim()).toBe('red');
    expect(buttons[1].textContent?.trim()).toBe('red');
    wrapper.unmount();
  });

  it('reads the app-level provide and a native provide() of an ancestor of the wrapper', async () => {
    const g = await compileGraph([['PortalList', 'PortalList.rozie']]);
    const Host = vue.defineComponent({
      name: 'Host',
      setup() {
        vue.provide('ancestor-key', 'ancestor-ok');
        return () =>
          vue.h(
            g.PortalList as never,
            { items: ITEMS },
            { item: () => vue.h(NativeReader) },
          );
      },
    });
    const wrapper = mount(Host, {
      attachTo: document.body,
      global: { provide: { 'app-key': 'app-ok' } },
    });
    await flush();
    const spans = wrapper.element.querySelectorAll('[data-native]');
    expect(spans).toHaveLength(2);
    expect(spans[0].textContent).toBe('app-ok|ancestor-ok');
    expect(spans[1].textContent).toBe('app-ok|ancestor-ok');
    wrapper.unmount();
  });

  it('a reactive slot still updates in place (marker survives) and dispose removes the content', async () => {
    const g = await compileGraph([['ReactiveBox', REACTIVE_BOX]]);
    const Host = vue.defineComponent({
      name: 'ReactiveHost',
      setup(_p, { expose }) {
        const box = vue.ref<{ bump(l: string): void; drop(): void } | null>(null);
        vue.provide('ancestor-key', 'ancestor-ok');
        expose({ box });
        return () =>
          vue.h(
            g.ReactiveBox as never,
            { ref: box },
            {
              item: (s: { label: string }) =>
                vue.h('p', { 'data-cell': '' }, [
                  vue.h(NativeReader),
                  vue.h('em', { 'data-label': '' }, s.label),
                ]),
            },
          );
      },
    });
    const wrapper = mount(Host, { attachTo: document.body });
    // The render is synchronous: present right after mount, no tick needed.
    const cell = wrapper.element.querySelector('[data-cell]') as HTMLElement;
    expect(cell).not.toBeNull();
    expect(wrapper.element.querySelector('[data-label]')!.textContent).toBe('one');
    expect(wrapper.element.querySelector('[data-native]')!.textContent).toBe('app-missing|ancestor-ok');
    cell.setAttribute('data-marker', 'kept');
    const box = (wrapper.vm as unknown as { box: { bump(l: string): void; drop(): void } }).box;
    box.bump('two');
    // update() is synchronous too, and patches the same element in place.
    expect(wrapper.element.querySelector('[data-label]')!.textContent).toBe('two');
    expect(wrapper.element.querySelector('[data-cell]')).toBe(cell);
    expect(cell.getAttribute('data-marker')).toBe('kept');
    box.drop();
    expect(wrapper.element.querySelector('[data-cell]')).toBeNull();
    wrapper.unmount();
  });

  it('the bulk teardown removes every portal mounted by the wrapper', async () => {
    const g = await compileGraph([['PortalList', 'PortalList.rozie']]);
    const Host = vue.defineComponent({
      name: 'TeardownHost',
      setup() {
        return () => vue.h(g.PortalList as never, { items: ITEMS }, { item: () => vue.h(NativeReader) });
      },
    });
    const wrapper = mount(Host, { attachTo: document.body });
    expect(document.body.querySelectorAll('[data-native]')).toHaveLength(2);
    wrapper.unmount();
    expect(document.body.querySelectorAll('[data-native]')).toHaveLength(0);
  });
});
