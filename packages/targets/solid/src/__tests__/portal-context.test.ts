/**
 * Portal content reads an ancestor's context (Quick 261205-m0z, D-11) — Solid, mounted.
 *
 * The Solid portal closure mounts the consumer's slot with `render(() => slot(scope),
 * container)`. `render()` builds a new root that takes its context from the Owner that is
 * CURRENT at call time. A portal called from the wrapper's `onMount` still has the wrapper's
 * owner current, so it happens to see the ancestors' contexts; a portal called from a timer or
 * after an `await` (an engine event: a MapLibre popup on reconcile, a FullCalendar re-render on
 * navigate) runs with no owner and the injected value is lost.
 *
 * The test compiles the real examples through `emitSolid` -> TypeScript strip -> Solid's own JSX
 * compiler (browser build) -> an in-memory ESM evaluator, and mounts them in happy-dom. The
 * `onMount` rows are the green pin, the timer / after-an-await rows are the red case. A reactive
 * slot must still update in place and dispose must still remove the content.
 */
import { transformSync } from '@babel/core';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import solidPreset from 'babel-preset-solid';
import * as solid from 'solid-js';
import * as solidWeb from 'solid-js/web';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as runtimeSolid from '../../../../runtime/solid/src/index.js';
import { emitSolid } from '../emitSolid.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const EXAMPLES = resolve(HERE, '../../../../../examples');

type Input = string | { rozieSource: string } | { tsx: string };

function emitRozie(name: string, path: string, src: string): string {
  const { ast } = parse(src, { filename: path });
  const registry = createDefaultRegistry();
  const { ir } = lowerToIR(ast!, { modifierRegistry: registry });
  const r = emitSolid(ir!, { filename: path, source: src, modifierRegistry: registry });
  const errors = r.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new Error(`${name}: ${JSON.stringify(errors)}`);
  return r.code;
}

function toTsx(name: string, input: Input): string {
  if (typeof input === 'string') {
    const path = resolve(EXAMPLES, input);
    return emitRozie(name, path, readFileSync(path, 'utf8'));
  }
  if ('rozieSource' in input) {
    return emitRozie(name, resolve(EXAMPLES, `${name}.rozie`), input.rozieSource);
  }
  return input.tsx;
}

/** TSX -> plain JS: strip the types with TypeScript, then compile the JSX with Solid's compiler. */
function toJs(name: string, tsx: string): string {
  const stripped = ts.transpileModule(tsx, {
    fileName: `${name}.tsx`,
    compilerOptions: {
      jsx: ts.JsxEmit.Preserve,
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      verbatimModuleSyntax: false,
    },
  }).outputText;
  return transformSync(stripped, {
    filename: `${name}.jsx`,
    babelrc: false,
    configFile: false,
    presets: [[solidPreset, {}]],
  })!.code!;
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

/** The native Solid context an ancestor of the wrapper provides (shared by the inline hosts). */
const NativeCtx = solid.createContext<string>('ancestor-missing');

/** Compile a set of components; each may import the earlier ones by `./<Name>` or `../<Name>`. */
async function compileGraph(files: Array<[string, Input]>): Promise<Record<string, unknown>> {
  const registry: Record<string, unknown> = {};
  for (const [name, input] of files) {
    const js = toJs(name, toTsx(name, input));
    const importMap = new Proxy(
      {
        'solid-js': solid,
        'solid-js/web': solidWeb,
        '@rozie/runtime-solid': runtimeSolid,
        'native-ctx': { NativeCtx },
      } as Record<string, unknown>,
      {
        get(target, spec: string) {
          if (spec in target) return target[spec];
          const m = /^\.{1,2}\/(?:.*\/)?([^/]+)$/.exec(spec);
          if (m && m[1] in registry) return { default: registry[m[1]] };
          throw new Error(`unmapped import ${spec} in ${name}`);
        },
      },
    );
    registry[name] = await evalEsModule(js, importMap);
  }
  return registry;
}

const disposers: Array<() => void> = [];

function mountInto(component: unknown, props: Record<string, unknown> = {}): HTMLElement {
  const target = document.body.appendChild(document.createElement('div'));
  disposers.push(
    solidWeb.render(
      () => solid.createComponent(component as never, props as never),
      target,
    ),
  );
  return target;
}

afterEach(() => {
  for (const d of disposers.splice(0)) d();
  document.body.innerHTML = '';
});

const ITEMS = [
  { id: 1, label: 'Alpha' },
  { id: 2, label: 'Beta' },
];

const NATIVE_READER = `
import { useContext } from 'solid-js';
import { NativeCtx } from 'native-ctx';
export default function NativeReader() {
  const v = useContext(NativeCtx);
  return <span data-native>{v}</span>;
}
`;

const hostSource = (listName: string): string => `
import { NativeCtx } from 'native-ctx';
import List from './${listName}';
import NativeReader from './NativeReader';
export default function Host(props) {
  return (
    <NativeCtx.Provider value="ancestor-ok">
      <List items={props.items} itemSlot={() => <NativeReader />} />
    </NativeCtx.Provider>
  );
}
`;

describe('Solid portal content reads the wrapper ancestor context (D-11)', () => {
  it('reads a Rozie $provide above PortalList (rows mounted from onMount) and round-trips', async () => {
    const g = await compileGraph([
      ['ThemeProvider', 'ThemeProvider.rozie'],
      ['ThemeButton', 'ThemeButton.rozie'],
      ['PortalList', 'PortalList.rozie'],
      ['PortalContextDemo', 'demos/PortalContextDemo.rozie'],
    ]);
    const target = mountInto(g.PortalContextDemo);
    const buttons = target.querySelectorAll('[data-theme-button]');
    expect(buttons).toHaveLength(2);
    expect(buttons[0].textContent?.trim()).toBe('red');
    expect(buttons[1].textContent?.trim()).toBe('red');
    (buttons[0] as HTMLElement).click();
    const after = target.querySelectorAll('[data-theme-button]');
    expect(after[0].textContent?.trim()).toBe('green');
    expect(after[1].textContent?.trim()).toBe('green');
  });

  it('reads a Rozie $provide when the portal is called from a timer and after an await', async () => {
    const g = await compileGraph([
      ['ThemeProvider', 'ThemeProvider.rozie'],
      ['ThemeButton', 'ThemeButton.rozie'],
      ['PortalTimerList', 'PortalTimerList.rozie'],
      ['PortalContextTimerDemo', 'demos/PortalContextTimerDemo.rozie'],
    ]);
    const target = mountInto(g.PortalContextTimerDemo);
    await vi.waitFor(() =>
      expect(target.querySelectorAll('[data-portal-context-label]')).toHaveLength(2),
    );
    const buttons = target.querySelectorAll('[data-theme-button]');
    expect(buttons).toHaveLength(2);
    expect(buttons[0].textContent?.trim()).toBe('red');
    expect(buttons[1].textContent?.trim()).toBe('red');
  });

  it('reads a native Solid context of an ancestor, from onMount and from a timer', async () => {
    const g = await compileGraph([
      ['PortalList', 'PortalList.rozie'],
      ['PortalTimerList', 'PortalTimerList.rozie'],
      ['NativeReader', { tsx: NATIVE_READER }],
      ['HostNow', { tsx: hostSource('PortalList') }],
      ['HostLater', { tsx: hostSource('PortalTimerList') }],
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

  it('a reactive slot still updates in place (marker survives) and dispose removes the content', async () => {
    const api: { current: { bump(l: string): void; drop(): void } | null } = { current: null };
    const g = await compileGraph([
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
          tsx: `
import { NativeCtx } from 'native-ctx';
import ReactiveBox from './ReactiveBox';
export default function Host(props) {
  return (
    <NativeCtx.Provider value="ancestor-ok">
      <ReactiveBox ref={props.apiRef} itemSlot={(s) => <p data-cell><em data-label>{s().label}</em></p>} />
    </NativeCtx.Provider>
  );
}
`,
        },
      ],
    ]);
    const target = mountInto(g.Host, { apiRef: (h: typeof api.current) => (api.current = h) });
    const cell = target.querySelector('[data-cell]') as HTMLElement;
    expect(cell).not.toBeNull();
    expect(target.querySelector('[data-label]')!.textContent).toBe('one');
    cell.setAttribute('data-marker', 'kept');
    api.current!.bump('two');
    expect(target.querySelector('[data-label]')!.textContent).toBe('two');
    expect(target.querySelector('[data-cell]')).toBe(cell);
    expect(cell.getAttribute('data-marker')).toBe('kept');
    api.current!.drop();
    expect(target.querySelector('[data-cell]')).toBeNull();
  });
});
