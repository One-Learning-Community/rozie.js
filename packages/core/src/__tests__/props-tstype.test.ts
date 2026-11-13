// Typed props (tsType) — Task 2: the @rozie/core half. PropDecl.tsType
// parsing (ROZ022), the shared union-safe printer `renderPropStaticType` +
// `tsTypeAdmitsNull`, the ROZ026/ROZ027 validator, the sidecar field types and
// the props-table Type column.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../parse.js';
import { lowerToIR } from '../ir/lower.js';
import { createDefaultRegistry } from '../modifiers/registerBuiltins.js';
import { compile } from '../compile.js';
import { parseAuthoredType, printTSType } from '../codegen/renderAuthoredType.js';
import { renderPropStaticType, tsTypeAdmitsNull } from '../codegen/renderPropStaticType.js';
import { renderPropsTable } from '../codegen/renderPropDescription.js';
import * as core from '../index.js';
import type * as t from '@babel/types';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const FIXTURE_PATH = resolve(ROOT, 'examples/PropsTsType.rozie');

function lower(src: string) {
  const { ast, diagnostics: parseDiags } = parse(src, { filename: 'P.rozie' });
  if (!ast) throw new Error(parseDiags.map((d) => d.message).join(', '));
  const { ir, diagnostics } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  return { ir: ir!, diagnostics: [...parseDiags, ...diagnostics] };
}

function comp(props: string, types = ''): ReturnType<typeof lower> {
  return lower(`<rozie name="P">
${types ? `<types>\n${types}\n</types>` : ''}
<props>
{
${props}
}
</props>
<template><div></div></template>
</rozie>`);
}

const tsCodes = (diags: { code: string }[]) => diags.filter((d) => d.code === 'ROZ026' || d.code === 'ROZ027');

function ty(src: string): t.TSType {
  const r = parseAuthoredType(src);
  if ('error' in r) throw new Error(r.error);
  return r.type;
}

describe('tsType — parse', () => {
  it('tsType absent → PropDecl has no tsType key', () => {
    const { ir } = comp(`x: { type: String, default: '' },`);
    expect('tsType' in ir.props[0]!).toBe(false);
  });

  it('tsType string → PropDecl.tsType is the parsed TSType', () => {
    const { ir, diagnostics } = comp(`x: { type: String, tsType: "'none' | 'single' | 'multiple'", default: 'none' },`);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(printTSType(ir.props[0]!.tsType!)).toBe("'none' | 'single' | 'multiple'");
  });

  it('non-string tsType → ROZ022', () => {
    const { ir, diagnostics } = comp(`x: { type: Number, tsType: 42 },`);
    const errs = diagnostics.filter((d) => d.severity === 'error');
    expect(errs).toHaveLength(1);
    expect(errs[0]!.code).toBe('ROZ022');
    expect(errs[0]!.message).toContain('<props> `x.tsType` must be a string literal');
    expect('tsType' in ir.props[0]!).toBe(false);
  });

  it('unparseable tsType → ROZ022', () => {
    const { ir, diagnostics } = comp(`x: { type: String, tsType: 'string |' },`);
    const errs = diagnostics.filter((d) => d.code === 'ROZ022');
    expect(errs).toHaveLength(1);
    expect(errs[0]!.severity).toBe('error');
    expect(errs[0]!.message).toContain('<props> `x.tsType` is not a valid TypeScript type');
    expect('tsType' in ir.props[0]!).toBe(false);
  });

  it('tombstone with tsType → ROZ159', () => {
    const { diagnostics } = comp(`x: { removed: 'gone', tsType: 'string' },`);
    expect(diagnostics.map((d) => d.code)).toContain('ROZ159');
  });
});

describe('tsType — ROZ026 / ROZ027 validator', () => {
  it('ROZ026 Number vs string literals', () => {
    const { diagnostics } = comp(`x: { type: Number, tsType: "'a' | 'b'" },`);
    expect(tsCodes(diagnostics)).toHaveLength(1);
    expect(tsCodes(diagnostics)[0]).toMatchObject({ code: 'ROZ026', severity: 'warning' });
  });

  it('ROZ026 String vs function', () => {
    const { diagnostics } = comp(`x: { type: String, tsType: '(x: number) => string' },`);
    expect(tsCodes(diagnostics).map((d) => d.code)).toEqual(['ROZ026']);
  });

  it('ROZ027 Boolean union vs literal-only tsType', () => {
    const { diagnostics } = comp(`x: { type: [Boolean, String], tsType: "'rows' | 'columns'" },`);
    expect(tsCodes(diagnostics)).toHaveLength(1);
    expect(tsCodes(diagnostics)[0]).toMatchObject({ code: 'ROZ027', severity: 'error' });
  });

  it('ROZ027 Boolean vs false', () => {
    const { diagnostics } = comp(`x: { type: Boolean, tsType: 'false' },`);
    expect(tsCodes(diagnostics).map((d) => d.code)).toEqual(['ROZ027']);
  });

  it('ROZ027 Boolean vs local interface', () => {
    const { diagnostics } = comp(`x: { type: Boolean, tsType: 'Settings' },`, `export interface Settings { a: number }`);
    expect(tsCodes(diagnostics).map((d) => d.code)).toEqual(['ROZ027']);
  });

  it('no diagnostic for local alias admitting boolean', () => {
    const { diagnostics } = comp(
      `x: { type: [Boolean, String], tsType: 'VirtualMode', default: false },`,
      `export type VirtualMode = boolean | 'rows' | 'columns'`,
    );
    expect(tsCodes(diagnostics)).toEqual([]);
  });

  it('no diagnostic for imported name', () => {
    const { diagnostics } = comp(
      `a: { type: Boolean, tsType: 'Ext' },\n b: { type: Number, tsType: 'Ext' },`,
      `import type { Ext } from 'x'`,
    );
    expect(tsCodes(diagnostics)).toEqual([]);
  });

  it('no diagnostic for non-builtin runtime type', () => {
    const { diagnostics } = comp(
      `x: { type: Orientation, tsType: 'string' },`,
      `export type Orientation = 'h' | 'v'`,
    );
    expect(tsCodes(diagnostics)).toEqual([]);
  });

  it('documented ROZ026 example: type: Number with tsType string', () => {
    const { diagnostics } = comp(`x: { type: Number, tsType: 'string' },`);
    expect(tsCodes(diagnostics)).toHaveLength(1);
    expect(tsCodes(diagnostics)[0]).toMatchObject({ code: 'ROZ026', severity: 'warning' });
  });

  it('alias cycle is unclassifiable → no diagnostic', () => {
    const { diagnostics } = comp(
      `x: { type: Number, tsType: 'A' },`,
      `export type A = B\nexport type B = A`,
    );
    expect(tsCodes(diagnostics)).toEqual([]);
  });

  it('readonly X[] classifies as array', () => {
    expect(tsCodes(comp(`x: { type: String, tsType: 'readonly string[]' },`).diagnostics).map((d) => d.code)).toEqual([
      'ROZ026',
    ]);
    expect(tsCodes(comp(`x: { type: Array, tsType: 'readonly string[]' },`).diagnostics)).toEqual([]);
  });

  it('Record<…> classifies as object', () => {
    expect(tsCodes(comp(`x: { type: Array, tsType: 'Record<string, number>' },`).diagnostics).map((d) => d.code)).toEqual([
      'ROZ026',
    ]);
    expect(tsCodes(comp(`x: { type: Object, tsType: 'Record<string, number>' },`).diagnostics)).toEqual([]);
  });

  it('multi-line type literal classifies as object', () => {
    const multi = `'{\\n  a: number\\n  b: string\\n}'`;
    expect(tsCodes(comp(`x: { type: String, tsType: ${multi} },`).diagnostics).map((d) => d.code)).toEqual([
      'ROZ026',
    ]);
    expect(tsCodes(comp(`x: { type: Object, tsType: ${multi} },`).diagnostics)).toEqual([]);
  });

  it('call-signature type literal / interface classifies as function', () => {
    expect(tsCodes(comp(`x: { type: Function, tsType: '{ (x: number): string }' },`).diagnostics)).toEqual([]);
    expect(
      tsCodes(comp(`x: { type: Function, tsType: 'Fmt' },`, `export interface Fmt { (x: number): string; label: string }`).diagnostics),
    ).toEqual([]);
    expect(tsCodes(comp(`x: { type: String, tsType: '{ (x: number): string }' },`).diagnostics).map((d) => d.code)).toEqual([
      'ROZ026',
    ]);
    // A heritage clause may hide a call signature ⇒ unclassifiable.
    expect(
      tsCodes(comp(`x: { type: Function, tsType: 'Fmt' },`, `export interface Fmt extends Base { label: string }`).diagnostics),
    ).toEqual([]);
  });

  it('ROZ027 hint parenthesises a function tsType', () => {
    const { diagnostics } = comp(`x: { type: Boolean, tsType: '(x: number) => string' },`);
    const [d] = tsCodes(diagnostics);
    expect(d).toMatchObject({ code: 'ROZ027' });
    expect((d as { hint?: string }).hint).toContain('boolean | ((x: number) => string)');
  });

  it('the fixture raises no ROZ026/ROZ027 and no errors', () => {
    const { diagnostics } = lower(readFileSync(FIXTURE_PATH, 'utf8'));
    expect(tsCodes(diagnostics)).toEqual([]);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });
});

describe('renderPropStaticType / tsTypeAdmitsNull', () => {
  const ident = { kind: 'identifier', name: 'String' } as const;
  const r = (src: string) => renderPropStaticType({ typeAnnotation: ident, tsType: ty(src) }, () => 'X');

  it('is exported from the @rozie/core barrel', () => {
    expect(core.renderPropStaticType).toBe(renderPropStaticType);
    expect(core.tsTypeAdmitsNull).toBe(tsTypeAdmitsNull);
    expect(core.RozieErrorCode.PROP_TSTYPE_CONTRADICTS_TYPE).toBe('ROZ026');
    expect(core.RozieErrorCode.PROP_TSTYPE_BOOLEAN_NOT_TRUE).toBe('ROZ027');
  });

  it('paren-safety', () => {
    expect(renderPropStaticType({ typeAnnotation: ident }, () => 'X')).toBe('X');
    expect(r('(a: number) => string | null')).toBe('((a: number) => string | null)');
    expect(r("'a' | 'b'")).toBe("('a' | 'b')");
    expect(r('PageState')).toBe('PageState');
    expect(r('ColumnConfig[]')).toBe('ColumnConfig[]');
    expect(r('A & B')).toBe('(A & B)');
    expect(r('T extends string ? 1 : 2')).toBe('(T extends string ? 1 : 2)');
    expect(r('new () => Foo')).toBe('(new () => Foo)');
  });

  it('tsTypeAdmitsNull', () => {
    expect(tsTypeAdmitsNull(ty('Foo | null'))).toBe(true);
    expect(tsTypeAdmitsNull(ty('(r: unknown) => string | null'))).toBe(false);
    expect(tsTypeAdmitsNull(ty('any'))).toBe(true);
    expect(tsTypeAdmitsNull(ty('unknown'))).toBe(true);
    expect(tsTypeAdmitsNull(ty('(Foo | null)'))).toBe(true);
    expect(tsTypeAdmitsNull(ty('Foo'))).toBe(false);
  });
});

describe('tsType — sidecar + props table', () => {
  it('sidecar prints tsType incl. model triplet', () => {
    const src = readFileSync(FIXTURE_PATH, 'utf8');
    const res = compile(src, { target: 'react', filename: 'PropsTsType.rozie', sourceMap: false });
    const types = res.types;
    expect(types).toContain("selectionMode?: ('none' | 'single' | 'multiple');");
    expect(types).toContain('page?: PageState;');
    expect(types).toContain('defaultPage?: PageState;');
    expect(types).toContain('onPageChange?: (next: PageState) => void;');
    expect(types).toContain('getRowId?: (((row: unknown, index: number) => string | null)) | null;');
    expect(types).toContain('label?: string;');
  });

  it('props table prefers tsType', () => {
    const { ir } = lower(readFileSync(FIXTURE_PATH, 'utf8'));
    const table = renderPropsTable(ir);
    const row = (name: string) => table.split('\n').find((l) => l.startsWith(`| \`${name}\``))!;
    expect(row('selectionMode')).toContain("`'none' \\| 'single' \\| 'multiple'`");
    expect(row('label')).toContain('`String`');
  });
});
