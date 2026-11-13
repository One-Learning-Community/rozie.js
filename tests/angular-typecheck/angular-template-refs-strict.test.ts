/**
 * Inline template `$refs` reads under `ngc --strictTemplates`.
 *
 * Template `$refs.X` reads lower to `this.X()` (the class `viewChild` signal, not the
 * same-named `#X` template variable; Task 2b). `viewChild<T>()` is `T | undefined`, so a
 * member access or call on it needs the same `!` the `<script>` lowering emits
 * (`this.X()!.ping()`), or a consumer's strict template build reports TS18048 / TS2532.
 * Optional-member forms (`$refs.X?.ping()`) and bare reads stay without `!`. Template
 * interpolations cannot read `$refs` at all (ROZ123), so handlers are the only position.
 * The Angular CLI turns strictTemplates on by default; the leaves build with it off.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, symlinkSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const LEAF = resolve(ROOT, 'packages/ui/pagination/packages/angular');

const CHILD = `<rozie name="Child">
<data>{ hits: 0 }</data>
<script lang="ts">
const ping = (): string => {
  $data.hits += 1
  return 'ok'
}
$expose({ ping })
</script>
<template><span>{{ $data.hits }}</span></template>
</rozie>`;

const PARENT = `<rozie name="Parent">
<components>{ Child: './Child.rozie' }</components>
<data>{ show: true }</data>
<template>
<div>
  <Child ref="api" />
  <input ref="field" />
  <button @click="$refs.api.ping()">component call</button>
  <button @click="$refs.field.focus()">dom call</button>
  <button @click="$refs.api?.ping()">optional call</button>
  <button @click="$refs.field.value = ''">dom write</button>
  <div r-if="$data.show"><button @click="$refs.api.ping()">nested call</button></div>
</div>
</template>
</rozie>`;

function ngcStrictTemplates(files: Record<string, string>): string {
  const ngc = join(LEAF, 'node_modules/.bin/ngc');
  if (!existsSync(ngc)) throw new Error(`ngc not found at ${ngc} — install/build the workspace first.`);
  const dir = mkdtempSync(join(tmpdir(), 'rozie-angular-template-refs-'));
  try {
    for (const [name, code] of Object.entries(files)) writeFileSync(join(dir, name), code);
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          noEmit: true,
          target: 'ES2022',
          module: 'ES2022',
          moduleResolution: 'bundler',
          strict: true,
          noImplicitAny: false,
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
          useDefineForClassFields: false,
          esModuleInterop: true,
          skipLibCheck: true,
          lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        },
        angularCompilerOptions: { strictTemplates: true },
        include: ['*.ts'],
      }),
    );
    copyFileSync(join(HERE, 'engine-modules.d.ts'), join(dir, 'engine-modules.d.ts'));
    symlinkSync(join(LEAF, 'node_modules'), join(dir, 'node_modules'), 'dir');
    try {
      execFileSync(ngc, ['-p', 'tsconfig.json'], { cwd: dir, stdio: 'pipe' });
      return '';
    } catch (err) {
      return (
        ((err as { stdout?: Buffer }).stdout?.toString() ?? '') +
        ((err as { stderr?: Buffer }).stderr?.toString() ?? '')
      ).replace(/\x1b\[[0-9;]*m/g, '');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const emit = (name: string, src: string) => {
  const r = compile(src, { target: 'angular', filename: `${name}.rozie`, sourceMap: false });
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return r.code;
};

describe('Angular inline template $refs reads under strictTemplates', () => {
  it('ngc strictTemplates is clean', () => {
    const parent = emit('Parent', PARENT);
    const out = ngcStrictTemplates({ 'Parent.ts': parent, 'Child.ts': emit('Child', CHILD) });
    expect(out, out).toBe('');
    expect(parent).toContain('(click)="this.api()!.ping()"');
    expect(parent).toContain('(click)="this.field()!.nativeElement.focus()"');
    expect(parent).toContain('(click)="this.api()?.ping()"');
    expect(parent).not.toContain('!?.');
  }, 120000);
});
