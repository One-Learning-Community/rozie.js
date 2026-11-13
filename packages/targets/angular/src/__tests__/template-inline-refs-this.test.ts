/**
 * Inline template `$refs.X` reads must reach the CLASS's `viewChild` signal, not
 * Angular's template reference variable.
 *
 * Every `ref="X"` is emitted as BOTH a template reference variable `#X` and a
 * class member `X = viewChild(...)`. Inside an Angular template, a template
 * variable shadows a component member of the same name, so the old lowering
 * `X()` called the template variable (the child component instance, or the
 * DOM element) and threw `X is not a function` at runtime. Found by the
 * data-table pinned-seed VR spec (Angular only): `@click="$refs.api.pinColumn(...)"`.
 *
 * The lowering is now `this.X()` (`this.X()!` as the object of a member access or
 * call, like the `<script>` path; strictTemplates types viewChild as T | undefined).
 * Angular resolves an explicit `this.` read on
 * the root component context and skips the template-scope lookup
 * (`ThisReceiver` → `ContextExpr(job.root.xref)` in @angular/compiler). The
 * `<script>` path already reads `this.X()` and is unchanged.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitAngular } from '../emitAngular.js';

const SRC = (template: string) => `<rozie name="Test">
<components>{ Child: './Child.rozie' }</components>
<script>
const viaScript = () => { $refs.api.pinColumn('a'); $refs.input.focus() }
</script>
<template>
<div>
  <Child ref="api" />
  <input ref="input" />
${template}
</div>
</template>
</rozie>`;

function emit(template: string) {
  const src = SRC(template);
  const { ast } = parse(src, { filename: 'Test.rozie' });
  const registry = createDefaultRegistry();
  const { ir } = lowerToIR(ast!, { modifierRegistry: registry });
  const r = emitAngular(ir!, { filename: 'Test.rozie', source: src, modifierRegistry: registry });
  return { code: r.code, errors: r.diagnostics.filter((d) => d.severity === 'error') };
}

describe('Angular: inline template $refs reads use the class viewChild, not the #ref variable', () => {
  it('component ref: an inline handler calls this.api()!, the exposed method on the instance', () => {
    const { code, errors } = emit(`<button @click="$refs.api.pinColumn('amount', 'right')">a</button>`);
    expect(errors).toEqual([]);
    // `!` matches the <script> lowering: viewChild<T>() is T | undefined (strictTemplates)
    expect(code).toContain(`(click)="this.api()!.pinColumn('amount', 'right')"`);
    // the template reference variable and the viewChild are both still emitted
    expect(code).toContain('<rozie-child #api>');
    expect(code).toContain(`api = viewChild<Child>('api');`);
  });

  it('DOM element ref: an inline handler calls this.input()!.nativeElement', () => {
    const { code, errors } = emit(`<button @click="$refs.input.focus()">b</button>`);
    expect(errors).toEqual([]);
    expect(code).toContain(`(click)="this.input()!.nativeElement.focus()"`);
  });

  it('optional-member and interpolation reads are qualified the same way', () => {
    const { code, errors } = emit(
      `<button @click="$refs.api?.pinColumn('x')">c</button>\n  <span>{{ $refs.api ? 'y' : 'n' }}</span>`,
    );
    expect(errors).toEqual([]);
    expect(code).toContain(`(click)="this.api()?.pinColumn('x')"`);
    expect(code).not.toContain('!?.');
    expect(code).toContain(`rozieDisplay(this.api() ? 'y' : 'n')`);
  });

  it('the <script> lowering is unchanged', () => {
    const { code } = emit('');
    expect(code).toContain(`this.api()!.pinColumn('a');`);
    expect(code).toContain('this.input()!.nativeElement.focus();');
  });

  it('templates that do not read $refs inline are unaffected', () => {
    const { code } = emit(`<button @click="viaScript()">d</button>`);
    expect(code).toContain(`(click)="viaScript()"`);
    expect(code).not.toMatch(/="[^"]*this\./);
  });
});
