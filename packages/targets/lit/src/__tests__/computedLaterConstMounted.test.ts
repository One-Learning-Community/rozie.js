/**
 * Quick 261213-auk — Lit mounted check: a `$computed` that reads a top-level const declared AFTER
 * it. Lit emits `$computed` as a lazy getter and `factor` as a class field, so this mounts today;
 * the case pins that (the Solid emitter had to be fixed for the same source).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { compile } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const TMP_DIR = resolve(HERE, '.tmp-computed-later-const');
const OUT_FILE = resolve(TMP_DIR, 'TdzProbe.mjs');

const SOURCE = `<rozie name="TdzProbe">

<data>
{ n: 1 }
</data>

<script>
const doubled = $computed(() => $data.n * factor)
const factor = 2
</script>

<template>
<div><button class="b" @click="$data.n = 2">go</button><output class="o">{{ doubled }}</output></div>
</template>

</rozie>
`;

interface TdzProbeElement extends HTMLElement {
  updateComplete: Promise<boolean>;
}

describe('Lit $computed reading a later top-level const (quick 261213-auk)', () => {
  beforeAll(async () => {
    const result = compile(SOURCE, { target: 'lit', filename: 'TdzProbe.rozie', sourceMap: false });
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const transpiled = ts.transpileModule(result.code, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        experimentalDecorators: true,
        useDefineForClassFields: false,
      },
    }).outputText;
    mkdirSync(TMP_DIR, { recursive: true });
    writeFileSync(OUT_FILE, transpiled, 'utf8');
    await import(pathToFileURL(OUT_FILE).href);
  });

  afterAll(() => {
    rmSync(TMP_DIR, { recursive: true, force: true });
  });

  it('L1 mounts, shows 2, then 4 after $data.n becomes 2', async () => {
    const el = document.createElement('rozie-tdz-probe') as TdzProbeElement;
    document.body.appendChild(el);
    await el.updateComplete;
    const o = (): string | null => (el.shadowRoot ?? el).querySelector('.o')!.textContent;
    expect(o()).toBe('2');
    (el.shadowRoot ?? el).querySelector('.b')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(o()).toBe('4');
    el.remove();
  });
});
