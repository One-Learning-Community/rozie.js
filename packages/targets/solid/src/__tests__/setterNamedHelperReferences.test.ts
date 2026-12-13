/**
 * Quick 261213-97y — a top-level `<script>` binding named like a generated setter (`setOpen`
 * beside `<data>` `open`, or beside a model prop `value` -> `setValue`) is renamed `setOpen$local`
 * in the script clone (and an import is aliased `setOpen$import`). Solid emits the template, the
 * `<listeners>` block and the `$computed` / `$onMount` / `$onUnmount` / `$watch` bodies from the
 * IR, not from the renamed clone, so every one of those references must take the same rename.
 * Before the fix they called / read the generated `createSignal` setter instead.
 *
 * S1-S7 mirror the React cases; S8 covers the IR bodies, S9 the scope rule, S10 mounts the
 * compiled component for real.
 */
import { parseExpression } from '@babel/parser';
import { transformSync } from '@babel/core';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import solidPreset from 'babel-preset-solid';
import * as solid from 'solid-js';
import * as solidWeb from 'solid-js/web';
import ts from 'typescript';
import { afterEach, describe, expect, it } from 'vitest';
import * as runtimeSolid from '../../../../runtime/solid/src/index.js';
import { emitSolid } from '../emitSolid.js';

function emit(source: string, name = 'Helper'): string {
  const filename = `${name}.rozie`;
  const { ast } = parse(source, { filename });
  if (!ast) throw new Error('parse() returned null AST');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null IR');
  const { code, diagnostics } = emitSolid(ir, { filename, source });
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new Error(JSON.stringify(errors));
  // The whole output must survive Solid's own compiler (a syntax error fails the test).
  transformSync(ts.transpileModule(code, { fileName: `${name}.tsx`, compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext } }).outputText, {
    filename: `${name}.jsx`,
    babelrc: false,
    configFile: false,
    presets: [[solidPreset, {}]],
  });
  return code;
}

/** The returned JSX, parsed so a syntax error fails the test too. */
function jsx(code: string): string {
  const body = code.slice(code.indexOf('return (') + 'return ('.length, code.lastIndexOf(');'));
  parseExpression(body, { plugins: ['jsx', 'typescript'] });
  return body;
}

/** A bare (not `$`-suffixed, not a member) occurrence of `name` followed by `tail`. */
const bare = (name: string, tail = ''): RegExp => new RegExp(`(?<![$\\w.])${name.replace(/\$/g, '\\$')}${tail}`);

const wrap = (body: { props?: string; data?: string; script: string; listeners?: string; template: string }): string =>
  `<rozie name="Helper">
${body.props ? `<props>${body.props}</props>` : ''}
${body.data ? `<data>${body.data}</data>` : ''}
<script>
${body.script}
</script>
${body.listeners ? `<listeners>\n${body.listeners}\n</listeners>` : ''}
<template>
${body.template}
</template>
</rozie>`;

describe('Solid: template / listeners / IR bodies follow the setter-collision rename', () => {
  it('S1 a template call reaches the author function, not the state setter', () => {
    const t = jsx(
      emit(
        wrap({
          data: '{ open: false }',
          script: 'function setOpen(v) { $data.open = v }',
          template: '<div><button @click="setOpen(true)">o</button></div>',
        }),
      ),
    );
    expect(t).toContain('setOpen$local(true)');
    expect(t).not.toMatch(bare('setOpen', '\\(true\\)'));
  });

  it('S2 a bare-reference handler reaches the author function', () => {
    const t = jsx(
      emit(
        wrap({
          data: '{ flag: false }',
          script: 'const setFlag = () => { $data.flag = true }',
          template: '<div><button @click="setFlag">f</button></div>',
        }),
      ),
    );
    expect(t).toContain('setFlag$local');
    expect(t).not.toMatch(bare('setFlag', '(?![$\\w])'));
  });

  it('S3 a <listeners> entry calls the author function', () => {
    const code = emit(
      wrap({
        data: '{ open: false }',
        script: 'function setOpen(v) { $data.open = v }',
        listeners: '<listener :target="document" @keydown.escape="setOpen(false)" />',
        template: '<div>x</div>',
      }),
    );
    expect(code).toContain('setOpen$local(false)');
    expect(code).not.toMatch(bare('setOpen', '\\(false\\)'));
  });

  it('S4 an interpolation of a const named like a setter reads the author const', () => {
    const t = jsx(
      emit(
        wrap({
          data: "{ log: '' }",
          script: 'const setLog = 5',
          template: '<div><span>{{ setLog }}</span></div>',
        }),
      ),
    );
    expect(t).toContain('rozieDisplay(setLog$local)');
  });

  it('S5 an interpolation of an $inject binding named like a setter reads the injected value', () => {
    const t = jsx(
      emit(
        wrap({
          data: '{ other: 0 }',
          script: "const setOther = $inject('k')",
          template: '<div><span>{{ setOther }}</span></div>',
        }),
      ),
    );
    expect(t).toContain('rozieDisplay(setOther$local)');
  });

  it('S6 an import named like a setter is aliased and every reference follows', () => {
    const code = emit(
      wrap({
        data: "{ mode: 'a' }",
        script: "import { setMode } from './helpers'",
        template: `<div><button @click="setMode('b')">m</button></div>`,
      }),
    );
    expect(code).toContain("import { setMode as setMode$import } from './helpers'");
    expect(jsx(code)).toContain("setMode$import('b')");
    expect(code).toContain("const [mode, setMode] = createSignal('a')");
  });

  it('S7 a model prop setter collision follows the rename', () => {
    const t = jsx(
      emit(
        wrap({
          props: "{ value: { type: String, default: '', model: true } }",
          script: "function setValue(v) { console.log('value helper', v) }",
          template: `<div><button @click="setValue('x')">v</button></div>`,
        }),
      ),
    );
    expect(t).toContain("setValue$local('x')");
    expect(t).not.toMatch(bare('setValue', "\\('x'\\)"));
  });

  it('S8 $computed, $onMount, $onUnmount and $watch bodies call the renamed helper', () => {
    const code = emit(
      wrap({
        data: '{ open: false, log: 0, n: 1 }',
        script: [
          'const setLog = 5',
          "function setOpen(v) { console.log('helper', v) }",
          'const total = $computed(() => $data.n + setLog)',
          '$onMount(() => { setOpen(true) })',
          '$onUnmount(() => { setOpen(false) })',
          '$watch(() => $data.n, () => { setOpen(true) })',
        ].join('\n'),
        template: '<div>{{ total }}</div>',
      }),
    );
    expect(code).toContain('createMemo(() => n() + setLog$local)');
    // Three call sites: the watch effect, onMount and onCleanup (the helper's own body only logs).
    expect(code.match(/setOpen\$local\((true|false)\)/g)?.length).toBe(3);
    expect(code).not.toMatch(bare('setOpen', '\\((true|false)\\)'));
  });

  it('S9 a parameter inside a body that rebinds the name is its own binding, not the import', () => {
    const code = emit(
      wrap({
        data: "{ mode: 'a' }",
        script: [
          "import { setMode } from './helpers'",
          '$onMount(() => { const f = (setMode) => setMode(1); f(() => {}) })',
        ].join('\n'),
        template: `<div><button @click="setMode('b')">m</button></div>`,
      }),
    );
    // The nested parameter keeps pointing at itself (the existing nested rename gives it `$local`);
    // a rename that ignored scope would turn it into the import's `setMode$import`.
    expect(code).toMatch(/const f = \((setMode\$local)(?:: \w+)?\) => \1\(1\)/);
  });
});

/** emitted TSX -> JS (types stripped, JSX compiled by Solid) evaluated against the real runtime. */
function loadComponent(tsx: string, name: string): unknown {
  const stripped = ts.transpileModule(tsx, {
    fileName: `${name}.tsx`,
    compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, verbatimModuleSyntax: false },
  }).outputText;
  let body = transformSync(stripped, {
    filename: `${name}.jsx`,
    babelrc: false,
    configFile: false,
    presets: [[solidPreset, {}]],
  })!.code!;
  const imports: Record<string, unknown> = {
    'solid-js': solid,
    'solid-js/web': solidWeb,
    '@rozie/runtime-solid': runtimeSolid,
  };
  body = body.replace(
    /^[\t ]*import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?[\t ]*$/gm,
    (_m, names: string, spec: string) =>
      `const { ${names.split(',').map((e) => e.trim().replace(/\s+as\s+/, ': ')).filter(Boolean).join(', ')} } = __imports[${JSON.stringify(spec)}];`,
  );
  body = body.replace(/^[\t ]*import\s+['"][^'"]+['"];?[\t ]*$/gm, '');
  body = body.replace(/^[\t ]*export\s+default\s+/gm, '__exports.default = ');
  const factory = new Function(`"use strict"; return (function (__imports, __exports) { ${body}\n return __exports; });`)();
  return factory(imports, {}).default;
}

const disposers: Array<() => void> = [];
afterEach(() => {
  for (const d of disposers.splice(0)) d();
  document.body.innerHTML = '';
});

describe('S10 Solid render: the template and a listener reach the author function', () => {
  const SRC = `<rozie name="Counter">
<data>{ count: 0 }</data>
<script>
const setCount = (n) => { $data.count = n * 10 }
</script>
<listeners>
<listener :target="document" @keydown.escape="setCount(5)" />
</listeners>
<template>
<div>
<button class="b" @click="setCount(2)">go</button>
<output class="c">{{ $data.count }}</output>
</div>
</template>
</rozie>`;

  it('clicking runs the author function (20), Escape on document runs it too (50)', () => {
    const Counter = loadComponent(emit(SRC, 'Counter'), 'Counter');
    const target = document.body.appendChild(document.createElement('div'));
    disposers.push(solidWeb.render(() => solid.createComponent(Counter as never, {} as never), target));
    const out = (): string | null => target.querySelector('.c')!.textContent;
    expect(out()).toBe('0');
    target.querySelector('.b')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(out()).toBe('20');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(out()).toBe('50');
  });
});

describe('X1 Solid: an $expose verb named like a generated setter', () => {
  const SRC = `<rozie name="Expose">
<data>{ open: false }</data>
<script>
function setOpen(v) { globalThis.__authorSetOpen?.(v); $data.open = v }
function toggle() { $data.open = !$data.open }
$expose({ setOpen, toggle })
</script>
<template>
<div><button class="b" @click="setOpen(true)">o</button><output class="o">{{ $data.open ? 'yes' : 'no' }}</output></div>
</template>
</rozie>`;

  it('renames the internal function, keeps the public handle key', () => {
    const code = emit(SRC, 'Expose');
    expect(code).toContain('function setOpen$local(v');
    expect(code).toContain('const [open, setOpen] = createSignal(false)');
    expect(code).toContain('local.ref?.({ setOpen: setOpen$local, toggle })');
    expect(code).toMatch(/export interface ExposeHandle \{\s+setOpen: /);
    expect(jsx(code)).toContain('setOpen$local(true)');
  });

  it('the handle runs the author function, and the generated state setter still works', () => {
    const tsx = emit(SRC, 'Expose');
    const Expose = loadComponent(tsx, 'Expose');
    const calls: unknown[] = [];
    (globalThis as Record<string, unknown>).__authorSetOpen = (v: unknown) => calls.push(v);
    let handle: { setOpen: (v: boolean) => void; toggle: () => void } | undefined;
    const target = document.body.appendChild(document.createElement('div'));
    disposers.push(
      solidWeb.render(
        () => solid.createComponent(Expose as never, { ref: (h: typeof handle) => (handle = h) } as never),
        target,
      ),
    );
    const out = (): string | null => target.querySelector('.o')!.textContent;
    expect(out()).toBe('no');
    handle!.setOpen(true);
    expect(calls).toEqual([true]);
    expect(out()).toBe('yes');
    handle!.toggle();
    expect(out()).toBe('no');
    target.querySelector('.b')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(calls).toEqual([true, true]);
    expect(out()).toBe('yes');
    delete (globalThis as Record<string, unknown>).__authorSetOpen;
  });
});
