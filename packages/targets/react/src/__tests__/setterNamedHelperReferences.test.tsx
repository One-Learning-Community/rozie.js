/**
 * Quick 261213-97y — a top-level `<script>` binding named like a generated setter (`setOpen`
 * beside `<data>` `open`, or beside a model prop `value` -> `setValue`) is renamed `setOpen$local`
 * in the script clone (and an import is aliased `setOpen$import`). Every reference in the
 * template, the bare-reference handlers, the `<listeners>` block and the dependency arrays must
 * follow the rename; before the fix they called / read the generated `useState` setter instead.
 *
 * R1-R11: setter collisions. R12: the same gap for a binding renamed because it shares a name with
 * a React-internal binding (`attrs`, `props`). R11 mounts the compiled component for real.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseExpression } from '@babel/parser';
import { act, render } from '@testing-library/react';
import { compile, createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitReact } from '../emitReact.js';

function emit(source: string, name = 'Helper'): string {
  const filename = `${name}.rozie`;
  const { ast } = parse(source, { filename });
  if (!ast) throw new Error('parse() returned null AST');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() returned null IR');
  const { code, diagnostics } = emitReact(ir, { filename, source });
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new Error(JSON.stringify(errors));
  return code;
}

/** The returned JSX, parsed so a syntax error fails the test too. */
function jsx(code: string): string {
  const body = code.slice(code.indexOf('return (') + 'return ('.length, code.lastIndexOf(');'));
  parseExpression(body, { plugins: ['jsx', 'typescript'] });
  return body;
}

/** A bare (not `$`-suffixed, not a member) occurrence of `name` followed by `tail`. */
const bare = (name: string, tail = ''): RegExp =>
  new RegExp(`(?<![$\\w.])${name.replace(/\$/g, '\\$')}${tail}`);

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

describe('React: template / listeners / dep arrays follow the setter-collision rename', () => {
  it('R1 a template call reaches the author function, not the state setter', () => {
    const code = emit(
      wrap({
        data: '{ open: false }',
        script: 'function setOpen(v) { $data.open = v }',
        template: '<div><button @click="setOpen(true)">o</button></div>',
      }),
    );
    const t = jsx(code);
    expect(t).toContain('setOpen$local(true)');
    expect(t).not.toMatch(bare('setOpen', '\\(true\\)'));
  });

  it('R2 a bare-reference handler reaches the author function', () => {
    const code = emit(
      wrap({
        data: '{ flag: false }',
        script: 'const setFlag = () => { $data.flag = true }',
        template: '<div><button @click="setFlag">f</button></div>',
      }),
    );
    const t = jsx(code);
    expect(t).toContain('setFlag$local');
    expect(t).not.toMatch(bare('setFlag', '(?![$\\w])'));
  });

  it('R3 a <listeners> entry calls the author function and lists it in its dep array', () => {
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
    expect(code).toMatch(/\}, \[[^\]]*setOpen\$local[^\]]*\]\);/);
    expect(code).not.toMatch(/\}, \[(?:[^\]]*, )?setOpen(?:, [^\]]*)?\]\);/);
  });

  it('R4 an interpolation of a const named like a setter reads the author const', () => {
    const code = emit(
      wrap({
        data: "{ log: '' }",
        script: 'const setLog = 5',
        template: '<div><span>{{ setLog }}</span></div>',
      }),
    );
    expect(jsx(code)).toContain('rozieDisplay(setLog$local)');
  });

  it('R5 an interpolation of an $inject binding named like a setter reads the injected value', () => {
    const code = emit(
      wrap({
        data: '{ other: 0 }',
        script: "const setOther = $inject('k')",
        template: '<div><span>{{ setOther }}</span></div>',
      }),
    );
    expect(jsx(code)).toContain('rozieDisplay(setOther$local)');
  });

  it('R6 an import named like a setter is aliased and every reference follows', () => {
    const code = emit(
      wrap({
        data: "{ mode: 'a' }",
        script: "import { setMode } from './helpers'",
        template: `<div><button @click="setMode('b')">m</button></div>`,
      }),
    );
    expect(code).toContain("import { setMode as setMode$import } from './helpers'");
    expect(jsx(code)).toContain("setMode$import('b')");
    expect(code).toContain("const [mode, setMode] = useState('a')");
  });

  it('R7 a model prop setter collision follows the rename', () => {
    const code = emit(
      wrap({
        props: "{ value: { type: String, default: '', model: true } }",
        script: "function setValue(v) { console.log('value helper', v) }",
        template: `<div><button @click="setValue('x')">v</button></div>`,
      }),
    );
    expect(jsx(code)).toContain("setValue$local('x')");
    expect(jsx(code)).not.toMatch(bare('setValue', "\\('x'\\)"));
  });

  it('R8 a $computed dep array lists the renamed binding', () => {
    const code = emit(
      wrap({
        data: '{ n: 1, log: 0 }',
        script: 'const setLog = 5\nconst total = $computed(() => $data.n + setLog)',
        template: '<div>{{ total }}</div>',
      }),
    );
    const memo = code.match(/useMemo\([^;]*?\[([^\]]*)\]\)/);
    expect(memo).not.toBeNull();
    expect(memo![1]).toContain('setLog$local');
    expect(memo![1]).not.toMatch(bare('setLog', '(?![$\\w])'));
  });

  it('R9 regression guards: lifecycle bodies, the generated setter, and other targets', () => {
    const src = wrap({
      data: '{ open: false }',
      script: 'function setOpen(v) { $data.open = v }\n$onMount(() => { setOpen(true) })',
      template: '<div>x</div>',
    });
    const code = emit(src);
    expect(code).toContain('setOpen$local(true)');
    expect(code).toContain('const [open, setOpen] = useState(false)');
    const vue = compile(src, { target: 'vue', filename: '/tmp/Helper.rozie' }).code;
    expect(vue).not.toContain('$local');
    expect(vue).not.toContain('$import');
  });

  it('R10 a colliding helper takes the same useCallback shape as a non-colliding one', () => {
    const make = (helper: string): string =>
      emit(
        wrap({
          data: '{ open: false }',
          script: `const ${helper} = (v) => { $data.open = v }`,
          listeners: `<listener :target="document" @keydown.escape="${helper}(false)" />`,
          template: `<div><button @click="${helper}(true)">o</button></div>`,
        }),
      );
    expect(make('chooseOpen')).toContain('const chooseOpen = useCallback(');
    expect(make('setOpen')).toContain('const setOpen$local = useCallback(');
  });

  it('R12 a template reference to a binding renamed for a React-internal name follows', () => {
    const attrs = emit(
      wrap({
        script: 'const attrs = 3',
        template: '<div><span>{{ attrs }}</span></div>',
      }),
    );
    expect(jsx(attrs)).toContain('rozieDisplay(attrs$local)');
    const props = emit(
      wrap({
        script: 'const props = 4',
        template: '<div><span>{{ props }}</span></div>',
      }),
    );
    expect(jsx(props)).toContain('rozieDisplay(props$local)');
  });
});

describe('R11 React render: the template and a listener reach the author function', () => {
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

  it('clicking runs the author function (20), Escape on document runs it too (50)', async () => {
    const code = emit(SRC, 'Counter');
    const dir = resolve(dirname(fileURLToPath(import.meta.url)), '.compiled');
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, '.gitignore'), '*\n');
    const file = resolve(dir, 'SetterNamedCounter.tsx');
    writeFileSync(file, code);
    const Counter = (await import(/* @vite-ignore */ file)).default;
    const { container } = render(<Counter />);
    const out = () => container.querySelector('.c')!.textContent;
    expect(out()).toBe('0');
    act(() => {
      container.querySelector('.b')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(out()).toBe('20');
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(out()).toBe('50');
  });
});

describe('X1 React: an $expose verb named like a generated setter', () => {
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
    expect(code).toContain('const [open, setOpen] = useState(false)');
    expect(code).toContain('useRef({ setOpen: setOpen$local, toggle })');
    expect(code).toContain('_rozieExposeRef.current = { setOpen: setOpen$local, toggle };');
    expect(code).toContain(
      'setOpen: (...args: Parameters<typeof setOpen$local>): ReturnType<typeof setOpen$local> => flushSync(() => _rozieExposeRef.current.setOpen(...args))',
    );
    expect(code).toMatch(/export interface ExposeHandle \{\s+setOpen: /);
    expect(code).toContain('onClick={($event) => { setOpen$local(true); }}');
  });

  it('the handle runs the author function, and the generated state setter still works', async () => {
    const code = emit(SRC, 'Expose');
    const dir = resolve(dirname(fileURLToPath(import.meta.url)), '.compiled');
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, '.gitignore'), '*\n');
    const file = resolve(dir, 'SetterNamedExpose.tsx');
    writeFileSync(file, code);
    const Expose = (await import(/* @vite-ignore */ file)).default;
    const calls: unknown[] = [];
    (globalThis as Record<string, unknown>).__authorSetOpen = (v: unknown) => calls.push(v);
    const ref = { current: null as null | { setOpen: (v: boolean) => void; toggle: () => void } };
    const { container } = render(<Expose ref={ref} />);
    const out = () => container.querySelector('.o')!.textContent;
    expect(out()).toBe('no');
    act(() => ref.current!.setOpen(true));
    expect(calls).toEqual([true]);
    expect(out()).toBe('yes');
    act(() => ref.current!.toggle());
    expect(out()).toBe('no');
    act(() => {
      container.querySelector('.b')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(calls).toEqual([true, true]);
    expect(out()).toBe('yes');
    delete (globalThis as Record<string, unknown>).__authorSetOpen;
  });
});
