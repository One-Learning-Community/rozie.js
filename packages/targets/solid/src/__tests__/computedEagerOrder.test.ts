/**
 * Quick 261213-auk — Solid `createMemo` / `$inject` binders must not run before the top-level
 * `<script>` bindings they read.
 *
 * `createMemo` runs its callback at creation, and every memo (and every `$inject` binder) used to
 * sit in the hook section above every user script statement. So a `$computed` that read a
 * top-level `const` / `let` / `class` threw `ReferenceError: Cannot access 'x' before
 * initialization` at mount, whether the binding was declared before or after the `$computed`.
 *
 * R1-R7 mount the compiled component for real (a thrown ReferenceError fails the case); G1/G2
 * guard the emitted order (only memos that read ahead move).
 */
import { transformSync } from '@babel/core';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import solidPreset from 'babel-preset-solid';
import * as solid from 'solid-js';
import * as solidWeb from 'solid-js/web';
import ts from 'typescript';
import { afterEach, describe, expect, it } from 'vitest';
import * as runtimeSolid from '../../../../runtime/solid/src/index.js';
import { emitSolid } from '../emitSolid.js';

function emit(source: string, name = 'Probe'): string {
  const filename = `${name}.rozie`;
  const { ast } = parse(source, { filename });
  if (!ast) throw new Error('parse() returned null AST');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null IR');
  const { code, diagnostics } = emitSolid(ir, { filename, source });
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new Error(JSON.stringify(errors));
  return code;
}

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

function mount(source: string, name = 'Probe'): HTMLElement {
  const Comp = loadComponent(emit(source, name), name);
  const target = document.body.appendChild(document.createElement('div'));
  disposers.push(solidWeb.render(() => solid.createComponent(Comp as never, {} as never), target));
  return target;
}

const wrap = (body: { data?: string; script: string; template: string }): string =>
  `<rozie name="Probe">
${body.data ? `<data>${body.data}</data>` : ''}
<script>
${body.script}
</script>
<template>
${body.template}
</template>
</rozie>`;

const out = (t: HTMLElement): string | null => t.querySelector('.o')!.textContent;

describe('R: a Solid $computed / $inject mounts although it reads a top-level script binding', () => {
  it('R1 the Tdz repro: $computed reads a const declared after it', () => {
    const t = mount(
      wrap({
        data: '{ n: 1 }',
        script: ['const doubled = $computed(() => $data.n * factor)', 'const factor = 2'].join('\n'),
        template: '<div><button class="b" @click="$data.n = 2">go</button><output class="o">{{ doubled }}</output></div>',
      }),
    );
    expect(out(t)).toBe('2');
    t.querySelector('.b')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(out(t)).toBe('4');
  });

  it('R2 the const is declared before the $computed', () => {
    const t = mount(
      wrap({
        data: '{ n: 1 }',
        script: ['const factor = 2', 'const doubled = $computed(() => $data.n * factor)'].join('\n'),
        template: '<div><output class="o">{{ doubled }}</output></div>',
      }),
    );
    expect(out(t)).toBe('2');
  });

  it('R3 a forward $computed chain: a reads b, b declared after a', () => {
    const t = mount(
      wrap({
        data: '{ n: 1 }',
        script: ['const a = $computed(() => b() + 1)', 'const b = $computed(() => $data.n * 2)'].join('\n'),
        template: '<div><output class="o">{{ a }}</output></div>',
      }),
    );
    expect(out(t)).toBe('3');
  });

  it('R4 a $computed calls a hoisted function that reads a later const', () => {
    const t = mount(
      wrap({
        data: '{ n: 1 }',
        script: [
          'const doubled = $computed(() => helper())',
          'function helper() { return $data.n * factor }',
          'const factor = 2',
        ].join('\n'),
        template: '<div><output class="o">{{ doubled }}</output></div>',
      }),
    );
    expect(out(t)).toBe('2');
  });

  it('R5 a top-level statement reads the moved memo', () => {
    const t = mount(
      wrap({
        data: '{ n: 1 }',
        script: [
          'const doubled = $computed(() => $data.n * factor)',
          'const factor = 2',
          'const snapshot = doubled() + 1',
        ].join('\n'),
        template: '<div><output class="o">{{ snapshot }}</output></div>',
      }),
    );
    expect(out(t)).toBe('3');
  });

  it('R6 an $inject fallback reads a script const, mounted without a provider', () => {
    const t = mount(
      wrap({
        data: '{ n: 1 }',
        script: ["const DEFAULT_THEME = 'light'", "const theme = $inject('theme', DEFAULT_THEME)"].join('\n'),
        template: '<div><output class="o">{{ theme }}</output></div>',
      }),
    );
    expect(out(t)).toBe('light');
  });

  it('R7 measurement: a $watch immediate callback and $onMount read a later const', () => {
    const t = mount(
      wrap({
        data: '{ n: 1, seen: 0, mounted: 0 }',
        script: [
          '$watch(() => $data.n, (v) => { $data.seen = v * factor }, { immediate: true })',
          '$onMount(() => { $data.mounted = factor })',
          'const factor = 3',
        ].join('\n'),
        template: '<div><output class="o">{{ $data.seen }}-{{ $data.mounted }}</output></div>',
      }),
    );
    expect(out(t)).toBe('3-3');
  });
});

describe('G: only a memo that reads ahead moves', () => {
  it('G1 a memo that reads no script binding keeps its position above the user section', () => {
    const code = emit(
      wrap({
        data: '{ n: 1 }',
        script: ['const doubled = $computed(() => $data.n * 2)', 'const factor = 2'].join('\n'),
        template: '<div>{{ doubled }}-{{ factor }}</div>',
      }),
    );
    const memo = code.indexOf('createMemo(() => n() * 2)');
    const factor = code.indexOf('const factor = 2');
    expect(memo).toBeGreaterThan(-1);
    expect(factor).toBeGreaterThan(-1);
    expect(memo).toBeLessThan(factor);
  });

  it('G2 the memo that reads a later const lands after it, the independent memo stays put', () => {
    const code = emit(
      wrap({
        data: '{ n: 1 }',
        script: [
          'const ok = $computed(() => $data.n)',
          'const bad = $computed(() => $data.n * factor)',
          'const factor = 2',
        ].join('\n'),
        template: '<div>{{ ok }}-{{ bad }}</div>',
      }),
    );
    const ok = code.indexOf('const ok = createMemo');
    const bad = code.indexOf('const bad = createMemo');
    const factor = code.indexOf('const factor = 2');
    expect(ok).toBeGreaterThan(-1);
    expect(bad).toBeGreaterThan(-1);
    expect(factor).toBeGreaterThan(-1);
    expect(ok).toBeLessThan(factor);
    expect(bad).toBeGreaterThan(factor);
  });
});
