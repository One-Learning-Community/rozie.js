/**
 * tsType on <props> — lit prints the authored type on the field, accessor,
 * controllable generic and `<prop>-change` event-map entry, while the
 * `@property({ ... })` decorator token and `_x_attr` field stay untouched.
 * Components without tsType stay byte-identical. Fixture: examples/PropsTsType.rozie.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '@rozie/core';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');
const SRC = readFileSync(resolve(ROOT, 'examples/PropsTsType.rozie'), 'utf8');

function emit(src: string, name = 'PropsTsType'): string {
  const { code, diagnostics } = compile(src, { target: 'lit', filename: `${name}.rozie`, sourceMap: false });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return code;
}

const stripTsType = (src: string) => src.replace(/ tsType: ("[^"]*"|'[^']*'),/g, '');
const propertyLines = (code: string) => code.split('\n').filter((l) => l.includes('@property('));
/** The @property({ ... }) decorator text only (field text after it varies with tsType). */
const decoratorTokens = (code: string) =>
  propertyLines(code).map((l) => l.slice(l.indexOf('@property('), l.indexOf(') ', l.indexOf('@property(') + 10) + 1));

describe('props tsType — lit', () => {
  const code = emit(SRC);

  it('lit @property tokens unchanged by tsType', () => {
    const base = emit(stripTsType(SRC));
    expect(base).not.toBe(code);
    expect(propertyLines(code).length).toBeGreaterThan(5);
    expect(decoratorTokens(code)).toEqual(decoratorTokens(base));
    // `_x_attr` field names unchanged too.
    expect(code).toContain('_page_attr');
    expect(code).toContain('_expanded_attr');
  });

  it('prints authored types on fields, accessors, controllable generic and event map', () => {
    expect(code).toContain("selectionMode: ('none' | 'single' | 'multiple') = 'none'");
    expect(code).toContain('virtual: VirtualMode = false');
    expect(code).toContain('columns: ColumnConfig[] = []');
    expect(code).toContain('get page(): PageState');
    expect(code).toContain('set page(v: PageState)');
    expect(code).toContain('createLitControllableProperty<PageState>');
    expect(code).toContain('get expanded(): ExpandedMap');
    expect(code).toContain('createLitControllableProperty<ExpandedMap>');
    expect(code).toContain('value as unknown as PageState');
  });

  it('prints the model type in the <prop>-change event-map entry', () => {
    // The event map is emitted only for components that declare <emits>.
    const out = emit(
      SRC.replace('<script>', '<emits>\n{ ping: { payload: "number" } }\n</emits>\n<script>'),
    );
    expect(out).toContain("'page-change': CustomEvent<PageState>;");
    expect(out).toContain("'expanded-change': CustomEvent<ExpandedMap>;");
  });

  it('types the model change event without <emits> and casts the attribute coerce to the tsType', () => {
    expect(code).toContain("'page-change': CustomEvent<PageState>;");
    expect(code).toContain('(value !== null) as unknown as ExpandedMap');
  });

  it('a component without tsType or <emits> gets no event map', () => {
    const out = emit(
      `<rozie name="N"><props>{ a: { type: Number, model: true, default: 0 } }</props>
<template><div>{{ $props.a }}</div></template></rozie>`,
      'N',
    );
    expect(out).not.toContain('EventMap');
    expect(out).toContain('notifyAttributeChange(value === null ? 0 : Number(value))');
  });

  it('lit field admits null init for tsType function without default', () => {
    expect(code).toContain('formatter?: ((value: number) => string) | null;');
  });

  it('lit getRowId is widened once', () => {
    expect(code).toContain('getRowId: ((row: unknown, index: number) => string | null) | null = null;');
  });

  it('a tsType admitting null is not widened again', () => {
    const src = `<rozie name="N"><props>{ a: { type: String, tsType: 'string | null', default: null } }</props>
<template><div>{{ $props.a }}</div></template></rozie>`;
    const out = emit(src, 'N');
    expect(out).toContain('a: (string | null) = null;');
    expect(out).not.toContain('string | null | null');
  });

  it('a no-tsType component is unaffected', () => {
    const src = `<rozie name="N"><props>{ a: { type: String, default: null }, f: { type: Function } }</props>
<template><div>{{ $props.a }}</div></template></rozie>`;
    const out = emit(src, 'N');
    expect(out).toContain('a: string | null = null;');
    expect(out).toContain('f?: ((...args: any[]) => any) | null;');
  });
});
