/**
 * Quick 261216-51e — opt-in Solid style sink (`solid: { styleTarget: 'root' }`).
 *
 * Head mode (the default) hoists every component's CSS into `document.head` at module load, so a
 * Solid component rendered inside a shadow root is unstyled and its rules leak onto the host page.
 * With `styleTarget: 'root'` the compiler emits `__rozieRegisterStyle(...)` at module top and a
 * per-instance `__rozieStyleSink(...)` whose closure is called from a `ref` on every anchor
 * element, so the CSS lands in the root node the element actually renders in (`getRootNode()`).
 *
 * Every case MOUNTS the compiled component in happy-dom (15.11, which computes styles from
 * `adoptedStyleSheets` inside a shadow root). R1-R10 cover the top-level anchors; E1-E4 (below)
 * cover `r-portal` and slot-fill anchors. Each case uses its own component name because the
 * runtime registry is module state shared by this whole file.
 *
 * R2 / R5 / R7b / R9 pin light-DOM parity, that omission is byte-identical, cascade order in the
 * light DOM, and that a component with no anchor stays in head mode.
 *
 * Quick 261217-4fe (strict CSP): every document-level sheet (the light-DOM sink, the :global part
 * of a shadow-root mount, head mode) is a constructable stylesheet adopted into
 * `document.adoptedStyleSheets`, not a `<style>` in document.head (a page with `style-src 'self'`
 * refuses runtime style elements). R2, R7b, R8 and E1 read the document's adopted sheets.
 */
import { transformSync } from '@babel/core';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import solidPreset from 'babel-preset-solid';
import * as solid from 'solid-js';
import * as solidWeb from 'solid-js/web';
import ts from 'typescript';
import { afterEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../../../../core/src/compile.js';
import * as runtimeSolid from '../../../../runtime/solid/src/index.js';
import { emitSolid } from '../emitSolid.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = resolve(HERE, '../..');
const EXAMPLES = resolve(HERE, '../../../../../examples');

type Mode = 'root' | 'head' | undefined;

// ---------------------------------------------------------------------------------------------
// source builders + compile helpers
// ---------------------------------------------------------------------------------------------

interface Spec {
  name: string;
  components?: string;
  props?: string;
  data?: string;
  script?: string;
  template: string;
  style?: string;
}

function rozie(s: Spec): string {
  return [
    `<rozie name="${s.name}">`,
    s.components ? `<components>\n${s.components}\n</components>` : '',
    s.props ? `<props>\n${s.props}\n</props>` : '',
    s.data ? `<data>\n${s.data}\n</data>` : '',
    s.script ? `<script>\n${s.script}\n</script>` : '',
    `<template>\n${s.template}\n</template>`,
    s.style ? `<style>\n${s.style}\n</style>` : '',
    '</rozie>',
    '',
  ].join('\n');
}

/** Compile through core SOURCE (the target-solid tests' `@rozie/core` is a prebuilt dist). */
function compileCode(name: string, source: string, mode: Mode): string {
  const r = compile(source, {
    target: 'solid',
    filename: resolve(EXAMPLES, `${name}.rozie`),
    resolverRoot: EXAMPLES,
    sourceMap: false,
    ...(mode !== undefined ? { solid: { styleTarget: mode } } : {}),
  } as never);
  const errors = r.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new Error(`${name}: ${JSON.stringify(errors)}`);
  return r.code;
}

/** emitted TSX -> JS (types stripped, JSX compiled by Solid). */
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

/** In-memory ESM evaluator: imports come from `importMap`. */
function evalEsModule(source: string, importMap: Record<string, unknown>): unknown {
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

const BASE_IMPORTS: Record<string, unknown> = {
  'solid-js': solid,
  'solid-js/web': solidWeb,
  '@rozie/runtime-solid': runtimeSolid,
};

function loadComponent(code: string, name: string): any {
  return evalEsModule(toJs(name, code), BASE_IMPORTS);
}

/** Compile + load one self-contained component through core-source `compile`. */
function load(name: string, source: string, mode: Mode = 'root'): { Comp: any; code: string } {
  const code = compileCode(name, source, mode);
  return { Comp: loadComponent(code, name), code };
}

/** emitSolid straight from IR (multi-component graphs; `<components>` maps `./Name` imports). */
function emitRozie(name: string, source: string, mode: Mode): string {
  const filename = resolve(EXAMPLES, `${name}.rozie`);
  const { ast } = parse(source, { filename });
  const registry = createDefaultRegistry();
  const { ir } = lowerToIR(ast!, { modifierRegistry: registry });
  const r = emitSolid(ir!, {
    filename,
    source,
    modifierRegistry: registry,
    ...(mode !== undefined ? { styleTarget: mode } : {}),
  } as never);
  const errors = r.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new Error(`${name}: ${JSON.stringify(errors)}`);
  return r.code;
}

/** Compile a set of components in order; each may import the earlier ones by `./<Name>`. */
function compileGraph(
  files: Array<[string, string]>,
  mode: Mode = 'root',
): { registry: Record<string, any>; codes: Record<string, string> } {
  const registry: Record<string, any> = {};
  const codes: Record<string, string> = {};
  for (const [name, source] of files) {
    const code = emitRozie(name, source, mode);
    codes[name] = code;
    const importMap = new Proxy(BASE_IMPORTS, {
      get(target, spec: string) {
        if (spec in target) return target[spec];
        const m = /^\.{1,2}\/(?:.*\/)?([^/]+)$/.exec(spec);
        if (m && m[1]! in registry) return { default: registry[m[1]!] };
        throw new Error(`unmapped import ${spec} in ${name}`);
      },
    });
    registry[name] = evalEsModule(toJs(name, code), importMap);
  }
  return { registry, codes };
}

// ---------------------------------------------------------------------------------------------
// mounting + DOM probes
// ---------------------------------------------------------------------------------------------

const disposers: Array<() => void> = [];
afterEach(() => {
  for (const d of disposers.splice(0)) d();
  document.body.innerHTML = '';
});

function mountShadow(Comp: unknown, props: Record<string, unknown> = {}): { host: HTMLElement; root: ShadowRoot } {
  const host = document.body.appendChild(document.createElement('div'));
  const root = host.attachShadow({ mode: 'open' });
  disposers.push(solidWeb.render(() => solid.createComponent(Comp as never, props as never), root as never));
  return { host, root };
}

function mountLight(Comp: unknown, props: Record<string, unknown> = {}): HTMLElement {
  const host = document.body.appendChild(document.createElement('div'));
  disposers.push(solidWeb.render(() => solid.createComponent(Comp as never, props as never), host));
  return host;
}

const registerKey = (code: string): string => /__rozieRegisterStyle\('([^']+)'/.exec(code)![1]!;
const scopeHash = (code: string): string => /data-rozie-s-([0-9a-f]+)/.exec(code)![1]!;

function headStyles(prefix: string): HTMLStyleElement[] {
  return [...document.head.querySelectorAll<HTMLStyleElement>('style[data-rozie-style]')].filter((e) =>
    e.getAttribute('data-rozie-style')!.startsWith(prefix),
  );
}
const headStyle = (key: string): HTMLStyleElement | undefined =>
  headStyles(key).find((e) => e.getAttribute('data-rozie-style') === key);

/** Sheets adopted by the document, in cascade order, as rule text. */
const docTexts = (): string[] =>
  [...((document as any).adoptedStyleSheets as CSSStyleSheet[])].map((sh) =>
    Array.from(sh.cssRules)
      .map((r) => r.cssText)
      .join('\n'),
  );
const docIndex = (needle: string): number => docTexts().findIndex((t) => t.includes(needle));

function sheets(root: ShadowRoot): CSSStyleSheet[] {
  return [...((root as any).adoptedStyleSheets as CSSStyleSheet[])];
}
function sheetText(sheet: CSSStyleSheet): string {
  return Array.from(sheet.cssRules)
    .map((r) => r.cssText)
    .join('\n');
}
const color = (el: Element): string => getComputedStyle(el).color;

/** The opening tag of the first `<tag` at or after `from` (brace-depth aware: JSX props hold `=>`). */
function openingTag(code: string, tag: string, from = 0): string {
  const start = code.indexOf(`<${tag}`, from);
  if (start < 0) throw new Error(`no <${tag}`);
  let depth = 0;
  for (let i = start; i < code.length; i++) {
    const ch = code[i];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '>' && depth === 0) return code.slice(start, i + 1);
  }
  throw new Error(`unterminated <${tag}`);
}
const refCount = (tag: string): number => (tag.match(/(^|\s)ref=/g) ?? []).length;
const refBody = (tag: string): string => /ref=\{([\s\S]*)\}(?=\s|\/?>|$)/.exec(tag)?.[1] ?? '';

// ---------------------------------------------------------------------------------------------
// fixtures
// ---------------------------------------------------------------------------------------------

const shadowProbe = (name: string): string =>
  rozie({
    name,
    template: '<div class="probe"><span class="inner">x</span></div>',
    style: '.probe { color: red; }\n.inner { color: blue; }',
  });

describe('R: styleTarget root puts a Solid component styles in the root it renders in', () => {
  it('R1 ShadowProbe: styled in the shadow root, nothing in head, light DOM stays unstyled', () => {
    const { Comp, code } = load('ShadowProbe', shadowProbe('ShadowProbe'));
    const { root } = mountShadow(Comp);
    expect(color(root.querySelector('.probe')!)).toBe('red');
    expect(color(root.querySelector('.inner')!)).toBe('blue');
    expect(headStyles('ShadowProbe-')).toHaveLength(0);
    const adopted = sheets(root);
    expect(adopted).toHaveLength(1);
    expect(sheetText(adopted[0]!)).toContain('.probe[data-rozie-s-');
    // A light-DOM element with the same class and scope attribute must stay unstyled.
    const lit = document.body.appendChild(document.createElement('div'));
    lit.className = 'probe';
    lit.setAttribute(`data-rozie-s-${scopeHash(code)}`, '');
    expect(color(lit)).toBe('');
  });

  it('R2 LightProbe: a light-DOM mount adopts the style into the document', () => {
    const { Comp, code } = load('LightProbe', shadowProbe('LightProbe'));
    const host = mountLight(Comp);
    expect(color(host.querySelector('.probe')!)).toBe('red');
    const key = /__rozie(?:Register|Inject)Style\('([^']+)'/.exec(code)![1]!;
    // adopted by the document, not a <style> in head
    expect(docIndex(`.probe[data-rozie-s-${scopeHash(code)}]`)).toBeGreaterThanOrEqual(0);
    expect(headStyle(key)).toBeUndefined();
  });

  it('R3 MountProbe: a component $onMount already sees its styles applied', () => {
    const { Comp } = load(
      'MountProbe',
      rozie({
        name: 'MountProbe',
        data: '{ seen: "" }',
        script: '$onMount(() => { $data.seen = getComputedStyle($el).color })',
        template: '<div class="probe">{{ $data.seen }}</div>',
        style: '.probe { color: red; }',
      }),
    );
    const { root } = mountShadow(Comp);
    expect(root.querySelector('.probe')!.textContent).toBe('red');
  });

  it('R4 SharedProbe: one shared CSSStyleSheet per component across shadow roots', () => {
    const { Comp } = load('SharedProbe', shadowProbe('SharedProbe'));
    const hostA = document.body.appendChild(document.createElement('div'));
    const rootA = hostA.attachShadow({ mode: 'open' });
    disposers.push(
      solidWeb.render(
        () => [solid.createComponent(Comp, {}), solid.createComponent(Comp, {})] as never,
        rootA as never,
      ),
    );
    const { root: rootB } = mountShadow(Comp);
    expect(sheets(rootA)).toHaveLength(1);
    expect(sheets(rootB)).toHaveLength(1);
    expect(sheets(rootA)[0]).toBe(sheets(rootB)[0]);
  });

  it('R5 omission: no option and styleTarget head are byte-identical for every example', () => {
    const files = readdirSync(EXAMPLES)
      .filter((f) => f.endsWith('.rozie'))
      .sort();
    expect(files.length).toBeGreaterThan(50);
    for (const f of files) {
      const path = resolve(EXAMPLES, f);
      const source = readFileSync(path, 'utf8');
      const base = { target: 'solid', filename: path, resolverRoot: EXAMPLES, sourceMap: false } as const;
      const a = compile(source, base as never);
      const b = compile(source, { ...base, solid: { styleTarget: 'head' } } as never);
      expect(b.code, f).toBe(a.code);
      expect(b.diagnostics.length, f).toBe(a.diagnostics.length);
    }
    for (const f of ['Counter', 'Dropdown', 'EngineDomEscape']) {
      const path = resolve(EXAMPLES, `${f}.rozie`);
      const r = compile(readFileSync(path, 'utf8'), {
        target: 'solid',
        filename: path,
        resolverRoot: EXAMPLES,
        sourceMap: false,
        solid: { styleTarget: 'head' },
      } as never);
      expect(r.code, f).toContain("__rozieInjectStyle('");
      expect(r.code, f).not.toContain('__rozieRegisterStyle');
      expect(r.code, f).not.toContain('__rozieStyleSink');
    }
  }, 120_000);

  it('R6 shape: one register statement, one sink, one ref on the anchor only', () => {
    const { code } = load('ShapeProbe', shadowProbe('ShapeProbe'));
    const head = code.slice(0, code.indexOf('export default function'));
    expect(head.match(/__rozieRegisterStyle\('ShapeProbe-/g)).toHaveLength(1);
    expect(code).not.toContain('__rozieInjectStyle');
    expect(code.match(/const __rozieStyle = __rozieStyleSink\('ShapeProbe-/g)).toHaveLength(1);
    expect(code.indexOf('const __rozieStyle = __rozieStyleSink(')).toBeGreaterThan(
      code.indexOf('export default function'),
    );
    const div = openingTag(code, 'div');
    expect(refCount(div)).toBe(1);
    expect(refBody(div).startsWith('(el) => { __rozieStyle(el);')).toBe(true);
    expect(refCount(openingTag(code, 'span'))).toBe(0);

    const { code: refCode } = load(
      'RefProbe',
      rozie({
        name: 'RefProbe',
        script: "$onMount(() => { $refs.box.dataset.ok = '1' })",
        template: '<div ref="box" class="probe">x</div>',
        style: '.probe { color: red; }',
      }),
    );
    const refDiv = openingTag(refCode, 'div');
    expect(refCount(refDiv)).toBe(1);
    expect(refDiv).toContain('__rozieStyle(el);');
    expect(refDiv).toContain('boxRef = el');
    expect(refCode.indexOf('const __rozieStyle = __rozieStyleSink(')).toBeLessThan(
      refCode.indexOf('onMount('),
    );
  });

  const ORDER_WRAPPER = rozie({
    name: 'OrderWrapper',
    template: '<button class="btn"><slot /></button>',
    style: '.btn { color: blue; }',
  });
  const ORDER_CONSUMER = rozie({
    name: 'OrderConsumer',
    components: "{ OrderWrapper: './OrderWrapper.rozie' }",
    template: '<div class="c"><OrderWrapper class="extra">x</OrderWrapper></div>',
    style: '.extra { color: red; }',
  });

  it('R7 cascade order: wrapper sheet before the consumer sheet in a shadow root, consumer wins', () => {
    const { registry } = compileGraph([
      ['OrderWrapper', ORDER_WRAPPER],
      ['OrderConsumer', ORDER_CONSUMER],
    ]);
    const { root } = mountShadow(registry.OrderConsumer);
    expect(color(root.querySelector('button')!)).toBe('red');
    const adopted = sheets(root).map(sheetText);
    const iw = adopted.findIndex((t) => t.includes('.btn[data-rozie-s-'));
    const ic = adopted.findIndex((t) => t.includes('.extra[data-rozie-s-'));
    expect(iw).toBeGreaterThanOrEqual(0);
    expect(ic).toBeGreaterThan(iw);
  });

  it('R7b the same pair in the light DOM: consumer wins, wrapper document sheet first', () => {
    const { registry, codes } = compileGraph([
      ['OrderWrapper', ORDER_WRAPPER],
      ['OrderConsumer', ORDER_CONSUMER],
    ]);
    const host = mountLight(registry.OrderConsumer);
    expect(color(host.querySelector('button')!)).toBe('red');
    const iw = docIndex(`.btn[data-rozie-s-${scopeHash(codes.OrderWrapper!)}]`);
    const ic = docIndex(`.extra[data-rozie-s-${scopeHash(codes.OrderConsumer!)}]`);
    expect(iw).toBeGreaterThanOrEqual(0);
    expect(ic).toBeGreaterThan(iw);
  });

  it('R8 EngineDomEscape: :root custom props to head, scoped + engine rules in the shadow root', () => {
    const path = resolve(EXAMPLES, 'EngineDomEscape.rozie');
    const code = compile(readFileSync(path, 'utf8'), {
      target: 'solid',
      filename: path,
      resolverRoot: EXAMPLES,
      sourceMap: false,
      solid: { styleTarget: 'root' },
    } as never).code;
    const Comp = loadComponent(code, 'EngineDomEscape');
    const { root } = mountShadow(Comp);
    const key = registerKey(code);
    const globalAt = docIndex('--rozie-engine-accent');
    expect(globalAt).toBeGreaterThanOrEqual(0);
    expect(docTexts()[globalAt]).toContain('.cm-editor');
    expect(headStyle(`${key}:global`)).toBeUndefined();
    expect(headStyle(key)).toBeUndefined();
    const adopted = sheets(root);
    expect(adopted).toHaveLength(1);
    const text = sheetText(adopted[0]!);
    expect(text).toContain('.rozie-engine-host[data-rozie-s-');
    expect(text).toContain('.cm-editor');
    // the flat :root custom-property DECLARATION stays in head (the engine rule only reads it)
    expect(text).not.toContain(':root');
    expect(text).not.toContain('--rozie-engine-accent:');
    const editor = root.querySelector('.cm-editor')!;
    expect(editor).not.toBeNull();
    expect(getComputedStyle(editor).fontSize).toBe('13px');
  });

  it('R9 a template with no HTML element keeps head mode (byte-identical to omission)', () => {
    const source = rozie({
      name: 'NoAnchor',
      template: '<slot />',
      style: '.x { color: red; }',
    });
    const root = compileCode('NoAnchor', source, 'root');
    const head = compileCode('NoAnchor', source, undefined);
    expect(root).toBe(head);
    expect(root).toContain('__rozieInjectStyle(');
  });

  it('R10 consumer types: root-mode output passes strict tsc', () => {
    const shadow = compileCode('TscShadowProbe', shadowProbe('TscShadowProbe'), 'root');
    const ref = compileCode(
      'TscRefProbe',
      rozie({
        name: 'TscRefProbe',
        script: "$onMount(() => { $refs.box.dataset.ok = '1' })",
        template: '<div ref="box" class="probe">x</div>',
        style: '.probe { color: red; }',
      }),
      'root',
    );
    expect(shadow).toContain('__rozieStyleSink(');
    expect(ref).toContain('__rozieStyleSink(');
    const tmpDir = mkdtempSync(join(tmpdir(), 'rozie-solid-style-root-tsc-'));
    try {
      writeFileSync(join(tmpDir, 'TscShadowProbe.solid.tsx'), shadow, 'utf8');
      writeFileSync(join(tmpDir, 'TscRefProbe.solid.tsx'), ref, 'utf8');
      writeFileSync(
        join(tmpDir, 'tsconfig.json'),
        JSON.stringify(
          {
            compilerOptions: {
              noEmit: true,
              module: 'ESNext',
              target: 'ES2022',
              moduleResolution: 'bundler',
              strict: true,
              verbatimModuleSyntax: true,
              jsx: 'preserve',
              jsxImportSource: 'solid-js',
              skipLibCheck: true,
              strictNullChecks: true,
              exactOptionalPropertyTypes: false,
              noImplicitAny: false,
              lib: ['ES2022', 'DOM', 'DOM.Iterable'],
            },
            include: ['TscShadowProbe.solid.tsx', 'TscRefProbe.solid.tsx'],
          },
          null,
          2,
        ),
        'utf8',
      );
      symlinkSync(join(PKG_ROOT, 'node_modules'), join(tmpDir, 'node_modules'), 'dir');
      try {
        execFileSync(resolve(PKG_ROOT, 'node_modules/.bin/tsc'), ['--noEmit', '-p', 'tsconfig.json'], {
          cwd: tmpDir,
          stdio: 'pipe',
        });
      } catch (err) {
        const stdout = (err as { stdout?: Buffer }).stdout?.toString() ?? '';
        const stderr = (err as { stderr?: Buffer }).stderr?.toString() ?? '';
        throw new Error('tsc --noEmit exited non-zero:\n' + stdout + '\n' + stderr);
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 90_000);
});

// ---------------------------------------------------------------------------------------------
// E: styles follow portaled and slot-filled elements
// ---------------------------------------------------------------------------------------------

describe('E: portaled and slot-filled elements resolve their own root', () => {
  const PORTAL_INNER = rozie({
    name: 'PortalInner',
    script: 'const target = () => document.body',
    template:
      '<div class="inner-host"><div r-portal="target()" class="inner-pop"><slot /></div></div>',
    style: '.inner-host { color: blue; }',
  });
  const FILL_CONSUMER = rozie({
    name: 'FillConsumer',
    components: "{ PortalInner: './PortalInner.rozie' }",
    template:
      '<div class="outer"><p class="plain">q</p><PortalInner><span class="fill">f</span></PortalInner></div>',
    style: '.fill { color: red; }',
  });

  it('E1 slot content rendered elsewhere is styled where it lands', () => {
    const { registry, codes } = compileGraph([
      ['PortalInner', PORTAL_INNER],
      ['FillConsumer', FILL_CONSUMER],
    ]);
    const { root } = mountShadow(registry.FillConsumer);
    const fill = document.body.querySelector('.fill');
    expect(fill).not.toBeNull();
    expect(root.querySelector('.fill')).toBeNull();
    expect(color(fill!)).toBe('red');
    const key = /__rozieRegisterStyle\('([^']+)'/.exec(codes.FillConsumer!)![1]!;
    // the light-DOM sink: adopted by the document (the slot content lands in document.body)
    expect(docIndex(`.fill[data-rozie-s-${scopeHash(codes.FillConsumer!)}]`)).toBeGreaterThanOrEqual(0);
    expect(headStyle(key)).toBeUndefined();
  });

  it('E2 an r-portal element is styled where it lands, its host in the shadow root', () => {
    const { Comp } = load(
      'PortalProbe',
      rozie({
        name: 'PortalProbe',
        script: 'const target = () => document.body',
        template: '<div class="host"><div r-portal="target()" class="pop">p</div></div>',
        style: '.host { color: blue; }\n.pop { color: red; }',
      }),
    );
    const { root } = mountShadow(Comp);
    const pop = document.body.querySelector('.pop');
    expect(pop).not.toBeNull();
    expect(root.querySelector('.pop')).toBeNull();
    expect(color(pop!)).toBe('red');
    expect(color(root.querySelector('.host')!)).toBe('blue');
  });

  it('E3 an element added after mount (r-if) is styled when it appears', () => {
    const { Comp } = load(
      'LateProbe',
      rozie({
        name: 'LateProbe',
        props: '{ open: { type: Boolean, default: false } }',
        template: '<div r-if="$props.open" class="late">x</div>',
        style: '.late { color: red; }',
      }),
    );
    const [open, setOpen] = solid.createSignal(false);
    const { root } = mountShadow(Comp, {
      get open() {
        return open();
      },
    });
    expect(sheets(root)).toHaveLength(0);
    setOpen(true);
    expect(sheets(root)).toHaveLength(1);
    expect(color(root.querySelector('.late')!)).toBe('red');
  });

  it('E4 shape: fill and portal elements carry the sink ref, nested plain elements do not', () => {
    const { codes } = compileGraph([
      ['PortalInner', PORTAL_INNER],
      ['FillConsumer', FILL_CONSUMER],
    ]);
    const code = codes.FillConsumer!;
    for (const [tag, marker] of [
      ['span', 'class="fill"'],
      ['div', 'class="outer"'],
    ] as const) {
      const at = code.indexOf(marker);
      const tagStart = code.lastIndexOf(`<${tag}`, at);
      const t = openingTag(code, tag, tagStart);
      expect(refCount(t), marker).toBe(1);
      expect(refBody(t).startsWith('(el) => { __rozieStyle(el);'), marker).toBe(true);
    }
    expect(refCount(openingTag(code, 'p', code.lastIndexOf('<p', code.indexOf('class="plain"'))))).toBe(0);

    const { code: popCode } = load(
      'PortalShape',
      rozie({
        name: 'PortalShape',
        script: 'const target = () => document.body',
        template: '<div class="host"><div r-portal="target()" class="pop">p</div></div>',
        style: '.pop { color: red; }',
      }),
    );
    let from = 0;
    let seen = 0;
    for (;;) {
      const at = popCode.indexOf('class={"pop"}', from);
      if (at < 0) break;
      const t = openingTag(popCode, 'div', popCode.lastIndexOf('<div', at));
      expect(refBody(t).startsWith('(el) => { __rozieStyle(el);')).toBe(true);
      seen++;
      from = at + 1;
    }
    // both copies inside emitPortalWrap (Show fallback + Portal)
    expect(seen).toBe(2);
  });
});
