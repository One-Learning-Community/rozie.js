/**
 * tsType on <props> — angular prints the authored type at every type print
 * site (input / input.required / output / rozieModel / CVA writeValue /
 * sidecar class members) while components without tsType stay byte-identical.
 * Fixture: examples/PropsTsType.rozie.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitAngularTypes } from '../index.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');
const SRC = readFileSync(resolve(ROOT, 'examples/PropsTsType.rozie'), 'utf8');

function emit(src: string, name = 'PropsTsType'): string {
  const { code, diagnostics } = compile(src, {
    target: 'angular',
    filename: `${name}.rozie`,
    sourceMap: false,
  });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return code;
}

function sidecar(src: string, name = 'PropsTsType'): string {
  const { ast } = parse(src, { filename: `${name}.rozie` });
  if (!ast) throw new Error('parse() null');
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
  if (!ir) throw new Error('lowerToIR() null');
  return emitAngularTypes(ir);
}

const PROP_NAMES = ['selectionMode', 'virtual', 'page', 'expanded', 'columns', 'getRowId', 'formatter', 'label'];

describe('props tsType — angular', () => {
  const code = emit(SRC);

  it('prints authored types in input / output / rozieModel', () => {
    expect(code).toContain("selectionMode: import('@angular/core').InputSignal<('none' | 'single' | 'multiple')> = input<('none' | 'single' | 'multiple')>(");
    expect(code).toContain("pageChange: import('@angular/core').OutputEmitterRef<PageState> = output<PageState>();");
    expect(code).toContain("rozieModel<PageState, import('@angular/core').ModelSignal<PageState>>");
    expect(code).toContain('input<PageState | undefined>(undefined, { alias: \'page\' })');
    expect(code).toContain("getRowId: import('@angular/core').InputSignal<((row: unknown, index: number) => string | null) | null> = input<((row: unknown, index: number) => string | null) | null>(null)");
    expect(code).toContain("formatter: import('@angular/core').InputSignal<((value: number) => string) | undefined> = input<((value: number) => string)>();");
  });

  it('sidecar class member agrees with the Props interface on `| null`', () => {
    const dts = sidecar(SRC);
    expect(dts).toContain('getRowId?: (((row: unknown, index: number) => string | null)) | null;');
    expect(dts).not.toContain('getRowId?: ((row: unknown, index: number) => string | null);');
  });

  it('byte-inert: stripping tsType changes only lines naming the props', () => {
    const stripped = SRC.replace(/\btsType:\s*(?:'[^']*'|"[^"]*"),?\s*/g, '');
    expect(stripped).not.toBe(SRC);
    const strip = (c: string) =>
      c
        .split('\n')
        .filter((l) => !PROP_NAMES.some((n) => new RegExp('(^|[^A-Za-z0-9_])' + n + '(?:Change)?(?![A-Za-z0-9_])', 'i').test(l)))
        .join('\n');
    expect(strip(emit(stripped))).toBe(strip(code));
  });

  it('CVA writeValue / registerOnChange print the authored model type', () => {
    const src = `<rozie name="CvaTs">
<types>
export interface Pt { x: number }
</types>
<props>{ value: { type: Object, model: true, tsType: 'Pt', default: () => ({ x: 0 }) } }</props>
<template><div>{{ $props.value.x }}</div></template>
</rozie>`;
    const c = emit(src, 'CvaTs');
    expect(c).toContain('writeValue(v: Pt | null): void');
    expect(c).toContain('registerOnChange(fn: (v: Pt) => void): void');
    expect(c).toContain('__rozieCvaOnChange: (v: Pt) => void');
  });

  it('required model prints the cast and input.required with the authored type', () => {
    const src = `<rozie name="ReqTs">
<types>
export interface Pt { x: number }
</types>
<props>{ value: { type: Object, model: true, required: true, tsType: 'Pt' }, other: { type: Object, required: true, tsType: 'Pt' } }</props>
<template><div>{{ $props.other.x }}</div></template>
</rozie>`;
    const c = emit(src, 'ReqTs');
    expect(c).toContain("input.required<Pt>({ alias: 'value' })");
    expect(c).toContain('undefined as unknown as Pt');
    expect(c).toContain("other: import('@angular/core').InputSignal<Pt> = input.required<Pt>();");
  });
});

describe('sidecar class member vs Props interface — default: null without tsType', () => {
  it('Function and Object props widen with | null on the class member too', () => {
    const src = `<rozie name="NullDef"><props>{ f: { type: Function, default: null }, o: { type: Object, default: null }, s: { type: String, default: null } }</props><template><div/></template></rozie>`;
    const dts = sidecar(src, 'NullDef');
    const iface = dts.slice(0, dts.indexOf('export declare class'));
    const cls = dts.slice(dts.indexOf('export declare class'));
    for (const name of ['f', 'o', 's']) {
      const re = new RegExp(`^  ${name}\\?: (.*);$`, 'm');
      const a = iface.match(re)?.[1];
      const b = cls.match(re)?.[1];
      expect(a).toMatch(/\| null$/);
      expect(b).toBe(a);
    }
  });
});

