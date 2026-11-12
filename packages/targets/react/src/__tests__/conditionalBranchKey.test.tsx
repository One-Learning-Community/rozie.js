/**
 * Each branch of an r-if / r-else-if / r-else chain is its own instance.
 *
 * React reconciles by position and type, so `cond ? <X a/> : <X b/>` REUSES one
 * X (component state, DOM node) when `cond` flips. Vue keys v-if branches, and
 * Svelte / Angular / Solid / Lit render each branch in its own block, so the
 * other five targets remount. React now keys a branch whose root shares its
 * type (same tag, or a fragment) with another branch of the chain, unless the
 * author keyed it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, fireEvent, render } from '@testing-library/react';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it, vi } from 'vitest';
import { emitReact } from '../emitReact.js';

function compile(src: string, name = 'Test'): string {
  const { ast } = parse(src, { filename: `${name}.rozie` });
  const { ir } = lowerToIR(ast!, { modifierRegistry: createDefaultRegistry() });
  return emitReact(ir!, { filename: `${name}.rozie`, source: src }).code;
}

const wrap = (tpl: string, name = 'Test'): string => `<rozie name="${name}">
<components>{ Foo: './Foo.rozie' }</components>
<data>{ mode: 0 }</data>
<template>
${tpl}
</template>
</rozie>`;

describe('React r-if chain branch keys', () => {
  it('same-component branches get distinct keys', () => {
    const code = compile(
      wrap(
        '<div><Foo r-if="$data.mode === 0" /><Foo r-else-if="$data.mode === 1" /><Foo r-else /></div>',
      ),
    );
    const keys = [...code.matchAll(/<Foo [^>]*key=\{("[^"]+")\}/g)].map((m) => m[1]);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(3);
  });

  it('an author key is kept and not doubled', () => {
    const code = compile(wrap('<div><Foo r-if="$data.mode" key="mine" /><Foo r-else /></div>'));
    expect(code).toMatch(/<Foo [^>]*key="mine"/);
    expect(code.match(/key=/g)).toHaveLength(2);
  });

  it('branches of different types are left unkeyed (React already remounts them)', () => {
    const code = compile(wrap('<div><Foo r-if="$data.mode" /><p r-else>none</p></div>'));
    expect(code).not.toContain('key=');
  });

  it('only the branches that share a type are keyed', () => {
    const code = compile(
      wrap('<div><Foo r-if="$data.mode === 0" /><p r-else-if="$data.mode === 1">x</p><Foo r-else /></div>'),
    );
    expect(code).toContain('key={"rozie-if-0-0"}');
    expect(code).toContain('key={"rozie-if-0-2"}');
    expect(code).not.toMatch(/<p [^>]*key=/);
  });

  it('a bound :key on a DOM branch (dropped by the React emitter) does not count as an author key', () => {
    const code = compile(wrap('<div><p r-if="$data.mode" :key="$data.mode">x</p><p r-else>y</p></div>'));
    expect(code).toContain('key={"rozie-if-0-0"}');
    expect(code).toContain('key={"rozie-if-0-1"}');
  });

  it('a chain inside a keyed <template r-for>: the row Fragment takes the loop key, the branches their own', () => {
    const code = compile(
      wrap(
        '<ul><template r-for="it in $data.items" :key="it.id"><li r-if="it.on">a</li><li r-else>b</li></template></ul>',
      ).replace('{ mode: 0 }', '{ mode: 0, items: [] }'),
    );
    expect(code).toContain('<Fragment key={it.id}>');
    expect(code).toMatch(/<li key=\{"rozie-if-0-0"\}/);
    expect(code).toMatch(/<li key=\{"rozie-if-0-1"\}/);
  });

  it('an UNKEYED <template r-for> whose body is a chain: no duplicate keys, rows keep their own instances', async () => {
    const src = `<rozie name="Rows">
<data>{ rows: [{ on: true }, { on: true }, { on: true }] }</data>
<script>
const flip = (i) => { $data.rows = $data.rows.map((r, j) => (j === i ? { on: !r.on } : r)) }
</script>
<template>
<div>
<button @click="flip(1)">flip</button>
<template r-for="it in $data.rows"><input r-if="it.on" class="on" /><input r-else class="off" /></template>
</div>
</template>
</rozie>`;
    const code = compile(src, 'Rows');
    const dir = resolve(dirname(fileURLToPath(import.meta.url)), '.compiled');
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, '.gitignore'), '*\n');
    const file = resolve(dir, 'Rows.tsx');
    writeFileSync(file, code);
    const Rows = (await import(/* @vite-ignore */ file)).default;
    const errors: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => {
      errors.push(a.map(String).join(' '));
    });
    const { container } = render(<Rows />);
    const before = [...container.querySelectorAll('input')] as HTMLInputElement[];
    before.forEach((el, i) => {
      el.value = 'row' + i;
    });
    act(() => {
      fireEvent.click(container.querySelector('button')!);
    });
    spy.mockRestore();
    const after = [...container.querySelectorAll('input')] as HTMLInputElement[];
    expect(errors.filter((e) => /same key/i.test(e))).toEqual([]);
    // Row 1 switched branch → a fresh input; rows 0 and 2 keep their nodes and values.
    expect(after[0]).toBe(before[0]);
    expect(after[2]).toBe(before[2]);
    expect(after[2]!.value).toBe('row2');
    expect(after[1]).not.toBe(before[1]);
    expect(after[1]!.className).toContain('off');
  });

  it('an unkeyed loop over a distinct-type chain needs no row index', () => {
    const code = compile(
      wrap('<ul><template r-for="it in $data.items"><li r-if="it">a</li><p r-else>b</p></template></ul>').replace(
        '{ mode: 0 }',
        '{ mode: 0, items: [] }',
      ),
    );
    expect(code).toContain('items.map((it) =>');
    expect(code).not.toContain('__rozieRowIndex');
  });

  it('the outer loop keeps no synthetic row index when only a nested loop used one', () => {
    const code = compile(
      wrap(
        '<ul><template r-for="g in $data.items"><li r-if="g.a"><template r-for="it in g.rows"><input r-if="it.on" class="a" /><input r-else class="b" /></template></li><p r-else>none</p></template></ul>',
      ).replace('{ mode: 0 }', '{ mode: 0, items: [] }'),
    );
    expect(code).toContain('items.map((g) =>');
    expect(code).toMatch(/g\.rows\.map\(\(it, __rozieRowIndex\) =>/);
  });

  it('an item alias named __rozieRowIndex gets a distinct synthetic index name', () => {
    const code = compile(
      wrap(
        '<ul><template r-for="__rozieRowIndex in $data.items"><input r-if="__rozieRowIndex" class="a" /><input r-else class="b" /></template></ul>',
      ).replace('{ mode: 0 }', '{ mode: 0, items: [] }'),
    );
    const m = code.match(/items\.map\(\(([^)]*)\) =>/);
    expect(m).not.toBeNull();
    const params = m![1]!.split(',').map((p) => p.trim());
    expect(params).toHaveLength(2);
    expect(new Set(params).size).toBe(2);
  });

  it('a lone r-if (no chain) is unchanged', () => {
    expect(compile(wrap('<div><Foo r-if="$data.mode" /></div>'))).not.toContain('key=');
  });

  it('two sibling chains under one parent get distinct keys', () => {
    const code = compile(
      wrap(
        '<div><Foo r-if="$data.mode === 0" /><Foo r-else /><Foo r-if="$data.mode === 1" /><Foo r-else /></div>',
      ),
    );
    const keys = [...code.matchAll(/<Foo [^>]*key=\{("[^"]+")\}/g)].map((m) => m[1]);
    expect(keys).toHaveLength(4);
    expect(new Set(keys).size).toBe(4);
  });

  it('two sibling chains keep their own instances', async () => {
    const src = wrap(
      `<div>
<button @click="$data.mode = $data.mode + 1">next</button>
<input r-if="$data.mode < 10" class="a1" /><input r-else class="a2" />
<input r-if="$data.mode < 1" class="b1" /><input r-else class="b2" />
</div>`,
      'Twin',
    ).replace("<components>{ Foo: './Foo.rozie' }</components>\n", '');
    const dir = resolve(dirname(fileURLToPath(import.meta.url)), '.compiled');
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, '.gitignore'), '*\n');
    const file = resolve(dir, 'Twin.tsx');
    writeFileSync(file, compile(src, 'Twin'));
    const Twin = (await import(/* @vite-ignore */ file)).default;
    const errors: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => {
      errors.push(a.map(String).join(' '));
    });
    const { container } = render(<Twin />);
    const a1 = container.querySelector('input.a1') as HTMLInputElement;
    a1.value = 'kept';
    act(() => {
      fireEvent.click(container.querySelector('button')!);
    });
    spy.mockRestore();
    // Chain A did not switch: its input is the same node with its value.
    expect(container.querySelector('input.a1')).toBe(a1);
    expect(a1.value).toBe('kept');
    expect(container.querySelector('input.b2')).not.toBeNull();
    expect(errors.filter((e) => /same key/i.test(e))).toEqual([]);
  });

  it('flipping the branch remounts: the DOM node is replaced', async () => {
    const src = wrap(
      `<div>
<button @click="$data.mode = 1 - $data.mode">flip</button>
<input r-if="$data.mode === 0" class="a" />
<input r-else class="b" />
</div>`,
      'Flip',
    ).replace("<components>{ Foo: './Foo.rozie' }</components>\n", '');
    const dir = resolve(dirname(fileURLToPath(import.meta.url)), '.compiled');
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, '.gitignore'), '*\n');
    const file = resolve(dir, 'Flip.tsx');
    writeFileSync(file, compile(src, 'Flip'));
    const Flip = (await import(/* @vite-ignore */ file)).default;
    const { container } = render(<Flip />);
    const before = container.querySelector('input')!;
    (before as HTMLInputElement).value = 'typed';
    act(() => {
      fireEvent.click(container.querySelector('button')!);
    });
    const after = container.querySelector('input')!;
    expect(after.className).toContain('b');
    expect(after).not.toBe(before);
    expect((after as HTMLInputElement).value).toBe('');
  });
});
