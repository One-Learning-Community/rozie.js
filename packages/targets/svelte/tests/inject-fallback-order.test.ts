// Quick 261213-auk — a Svelte `$inject('k', FALLBACK)` whose fallback reads a script const.
//
// emitContext re-emits `const theme = getContext('k') ?? FALLBACK` in the preamble, ABOVE the
// residual user script, so with no provider mounted the `??` right-hand side read `FALLBACK`
// before its `const` ran (`ReferenceError: Cannot access 'FALLBACK' before initialization`),
// whether the const was declared before or after the `$inject` in the source. The binder must
// land after the declarations its fallback reads, and before any statement that reads the binder.
//
// V1-V4 mount the compiled component (a thrown ReferenceError fails the case); G1/G2 guard the
// emitted order: only a binder that reads ahead moves.
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from '../../../core/src/parse.js';
import { lowerToIR } from '../../../core/src/ir/lower.js';
import { createDefaultRegistry } from '../../../core/src/modifiers/registerBuiltins.js';
import { emitSvelte } from '../src/emitSvelte.js';
import * as runtimeSvelte from '../../../runtime/svelte/src/index.js';
import * as svelteCompiler from 'svelte/compiler';
import * as svelteInternalClient from 'svelte/internal/client';
import 'svelte/internal/disclose-version';
import * as svelte from 'svelte';

function emitRozie(name: string, src: string): string {
  const filename = `${name}.rozie`;
  const parsed = parse(src, { filename });
  if (!parsed.ast) throw new Error(`parse failed: ${name}`);
  const lowered = lowerToIR(parsed.ast, { modifierRegistry: createDefaultRegistry() });
  if (!lowered.ir) throw new Error(`lowerToIR failed: ${name}`);
  const emitted = emitSvelte(lowered.ir, { filename, source: src });
  const errors = emitted.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) throw new Error(JSON.stringify(errors));
  return emitted.code;
}

async function evalEsModule(source: string, importMap: Record<string, unknown>): Promise<unknown> {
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

/** Compile a Svelte source (a component or a hand-written wrapper); `Child.svelte` resolves to `child`. */
async function load(svelteSource: string, child?: unknown): Promise<unknown> {
  const compiled = svelteCompiler.compile(svelteSource, {
    generate: 'client',
    filename: 'Probe.svelte',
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
        if (/Child\.svelte$/.test(spec) && child !== undefined) return { default: child };
        throw new Error(`unmapped import ${spec}`);
      },
    },
  );
  return evalEsModule(compiled.js.code, importMap);
}

const mounted: Array<{ target: HTMLElement; instance: unknown }> = [];
function mountInto(component: unknown): HTMLElement {
  const target = document.body.appendChild(document.createElement('div'));
  const instance = svelte.mount(component as never, { target, props: {} });
  svelte.flushSync();
  mounted.push({ target, instance });
  return target;
}
afterEach(() => {
  for (const { target, instance } of mounted.splice(0)) {
    try {
      svelte.unmount(instance as never);
    } catch {
      /* already unmounted */
    }
    target.remove();
  }
});

const wrap = (script: string, template: string): string =>
  `<rozie name="Probe">
<script>
${script}
</script>
<template>
${template}
</template>
</rozie>`;

const out = (t: HTMLElement): string | null => t.querySelector('.o')!.textContent;

describe('V: a Svelte $inject fallback that reads a script const, mounted without a provider', () => {
  it('V1 the const is declared before the $inject', async () => {
    const Comp = await load(
      emitRozie(
        'Probe',
        wrap(
          ["const DEFAULT_THEME = 'light'", "const theme = $inject('theme', DEFAULT_THEME)"].join('\n'),
          '<div><output class="o">{{ theme }}</output></div>',
        ),
      ),
    );
    expect(out(mountInto(Comp))).toBe('light');
  });

  it('V2 the const is declared after the $inject', async () => {
    const Comp = await load(
      emitRozie(
        'Probe',
        wrap(
          ["const theme = $inject('theme', DEFAULT_THEME)", "const DEFAULT_THEME = 'light'"].join('\n'),
          '<div><output class="o">{{ theme }}</output></div>',
        ),
      ),
    );
    expect(out(mountInto(Comp))).toBe('light');
  });

  it('V3 a top-level statement reads the injected binder (it must stay below the binder)', async () => {
    const Comp = await load(
      emitRozie(
        'Probe',
        wrap(
          [
            "const theme = $inject('theme', DEFAULT_THEME)",
            "const DEFAULT_THEME = 'light'",
            "const label = theme + '!'",
          ].join('\n'),
          '<div><output class="o">{{ label }}</output></div>',
        ),
      ),
    );
    expect(out(mountInto(Comp))).toBe('light!');
  });

  it('V4 a provider is mounted: its value wins over the fallback', async () => {
    const Child = await load(
      emitRozie(
        'Probe',
        wrap(
          ["const DEFAULT_THEME = 'light'", "const theme = $inject('theme', DEFAULT_THEME)"].join('\n'),
          '<div><output class="o">{{ theme }}</output></div>',
        ),
      ),
    );
    const Parent = await load(
      `<script>
import { setContext } from 'svelte';
import Child from './Child.svelte';
setContext('theme', 'dark');
</script>
<Child />`,
      Child,
    );
    expect(out(mountInto(Parent))).toBe('dark');
  });
});

describe('G: only a binder that reads ahead moves', () => {
  it('G1 a binder whose fallback is a literal stays in the preamble above the user script', () => {
    const code = emitRozie(
      'Probe',
      wrap(
        ["const theme = $inject('theme', 'light')", 'const factor = 2'].join('\n'),
        '<div>{{ theme }}-{{ factor }}</div>',
      ),
    );
    const binder = code.indexOf("const theme = getContext('theme')");
    const factor = code.indexOf('const factor = 2');
    expect(binder).toBeGreaterThan(-1);
    expect(factor).toBeGreaterThan(-1);
    expect(binder).toBeLessThan(factor);
  });

  it('G2 the binder reading a later const lands after it, and above the statement that reads the binder', () => {
    const code = emitRozie(
      'Probe',
      wrap(
        [
          "const theme = $inject('theme', DEFAULT_THEME)",
          "const DEFAULT_THEME = 'light'",
          "const label = theme + '!'",
        ].join('\n'),
        '<div>{{ label }}</div>',
      ),
    );
    const decl = code.indexOf("const DEFAULT_THEME = 'light'");
    const binder = code.indexOf("const theme = getContext('theme')");
    const label = code.indexOf("const label = theme + '!'");
    expect(decl).toBeGreaterThan(-1);
    expect(binder).toBeGreaterThan(decl);
    expect(label).toBeGreaterThan(binder);
  });
});
