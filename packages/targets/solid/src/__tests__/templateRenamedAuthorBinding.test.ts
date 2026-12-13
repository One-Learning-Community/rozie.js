/**
 * Round 4e (E1) — an author `<script>` binding named like a Solid helper / emitter local
 * (`function rozieAttr`, `const on`, `const attrs`) is renamed `<name>$local` in the script; the
 * template's references to it must follow, or they resolve to the helper / emitter local (or are
 * unbound: `rozieAttr` is not imported unless an attribute needs it). Every template position:
 * interpolation, event handler, attribute binding, r-for / r-if expression, slot fill body. A
 * template binding that rebinds the name (r-for alias, slot fill param) keeps it.
 */
import { parseExpression } from '@babel/parser';
import type { IRComponent } from '@rozie/core';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitSolid } from '../emitSolid.js';

function compile(source: string, name = 'Helper'): string {
  const result = parse(source, { filename: `${name}.rozie` });
  if (!result.ast) throw new Error('parse() returned null AST');
  const lowered = lowerToIR(result.ast, { modifierRegistry: createDefaultRegistry() });
  if (!lowered.ir) throw new Error('lowerToIR() returned null IR');
  return emitSolid(lowered.ir as IRComponent, { filename: `${name}.rozie`, source }).code;
}

const component = (template: string, extra = ''): string => `<rozie name="Helper">
<props>{ items: { type: Array, default: () => [] } }</props>
${extra}
<script>
function rozieAttr(x) { return 'v' + x }
const on = (x) => !!x
const attrs = 3
</script>
<template>
${template}
</template>
</rozie>`;

/** The JSX of the returned template, parsed so a syntax error fails the test too. */
function jsx(code: string): string {
  const body = code.slice(code.indexOf('return (') + 'return ('.length, code.lastIndexOf(');'));
  parseExpression(body, { plugins: ['jsx', 'typescript'] });
  return body;
}

describe('Solid: template references to an author binding renamed `$local` (round 4e, E1)', () => {
  it('renames the script declarations (existing behaviour)', () => {
    const code = compile(component('<div>{{ rozieAttr(2) }}</div>'));
    expect(code).toContain('function rozieAttr$local(x');
    expect(code).toContain('function on$local(x');
    expect(code).toContain('const attrs$local = 3');
  });

  it('interpolation calls the author function', () => {
    const t = jsx(compile(component('<div><span>{{ rozieAttr(2) }}</span></div>')));
    expect(t).toContain('rozieAttr$local(2)');
    expect(t).not.toMatch(/[^$\w]rozieAttr\(2\)/);
  });

  it('event handler calls the author function', () => {
    const t = jsx(compile(component('<div><button @click="rozieAttr(1)">a</button></div>')));
    expect(t).toContain('rozieAttr$local(1)');
    expect(t).not.toMatch(/[^$\w]rozieAttr\(1\)/);
  });

  it('attribute binding reads the author bindings, not the helper / splitProps `attrs`', () => {
    const t = jsx(compile(component('<div><i :title="rozieAttr(3)" :data-n="attrs">b</i></div>')));
    expect(t).toContain('rozieAttr$local(3)');
    expect(t).not.toContain('rozieAttr(rozieAttr(3))');
    expect(t).toContain('attrs$local');
    expect(t).not.toMatch(/data-n=\{rozieAttr\(attrs\)\}/);
  });

  it('r-for iterable and r-if test read the author bindings', () => {
    const t = jsx(
      compile(
        component(
          '<div><ul><li r-for="(it, i) in $props.items.filter(on)" :key="i">{{ it }}</li></ul><p r-if="on(attrs)">yes</p></div>',
        ),
      ),
    );
    expect(t).toContain('.filter(on$local)');
    expect(t).toContain('on$local(attrs$local)');
  });

  it('an r-for alias that rebinds the name keeps it', () => {
    const t = jsx(compile(component('<div><ul><li r-for="(on, i) in $props.items" :key="i">{{ on }}</li></ul></div>')));
    expect(t).not.toContain('on$local');
    expect(t).toMatch(/\(on(: \w+)?, i(: \w+)?\) =>/);
  });

  it('a <listeners> entry reads the author bindings in its handler and r-if', () => {
    const code = compile(
      component(
        '<div>x</div>',
        '<listeners>\n  <listener :target="document" @keydown="rozieAttr($event)" r-if="on(attrs)" />\n</listeners>',
      ),
    );
    expect(code).toContain('rozieAttr$local($event)');
    expect(code).toContain('on$local(attrs$local)');
    expect(code).not.toMatch(/[^$\w]rozieAttr\(\$event\)/);
  });

  it('slot fill bodies read the author bindings; a fill param rebinding the name keeps it', () => {
    const t = jsx(
      compile(
        component(
          `<div><Child>
  <template #row="{ on: flag }">{{ rozieAttr(flag) }}</template>
  <template #head="{ on }">{{ on }}</template>
  <template #default>{{ on(attrs) }}</template>
</Child></div>`,
          "<components>{ Child: './Child.rozie' }</components>",
        ),
      ),
    );
    // Solid reads a destructured fill param off the slot argument (`_rozieSlot.on`).
    expect(t).toContain('rozieAttr$local(_rozieSlot.on)');
    expect(t).not.toMatch(/[^$\w]rozieAttr\(_rozieSlot/);
    expect(t).toContain('on$local(attrs$local)');
    // `#head="{ on }"` binds its own `on`.
    expect(t).toContain('headSlot={(_rozieSlot) => (<>{rozieDisplay(_rozieSlot.on)}</>)}');
  });
});

describe('Solid: lifecycle / computed / watch bodies follow the reserved-name rename (quick 261213-97y, S11)', () => {
  it('S11 a body reading a binding renamed for a Solid reserved name reads the author binding', () => {
    const code = compile(`<rozie name="Helper">
<data>{ n: 1 }</data>
<script>
const local = 7
const attrs = 3
const total = $computed(() => $data.n + attrs)
$onMount(() => { console.log(local) })
</script>
<template>
<div>{{ total }}</div>
</template>
</rozie>`);
    expect(code).toContain('const local$local = 7');
    expect(code).toContain('console.log(local$local)');
    expect(code).not.toMatch(/console\.log\(local\)/);
    expect(code).toContain('createMemo(() => n() + attrs$local)');
  });
});
