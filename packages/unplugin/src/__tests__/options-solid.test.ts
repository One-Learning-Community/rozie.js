/**
 * Plan 06.3-01 Task 3 — Solid options + peer-dep tests.
 *
 * Tests:
 *   - validateOptions({ target: 'solid' }) returns { target: 'solid' }
 *   - assertSolidPeerDeps throws ROZ810 when vite-plugin-solid not resolvable
 *   - assertSolidPeerDeps throws ROZ811 when solid-js not resolvable
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ModifierRegistry, registerBuiltins } from '@rozie/core';
import { compile } from '../../../core/src/compile.js';
import { validateOptions } from '../options.js';
import { createLoadHook, createTransformHook } from '../transform.js';

const COUNTER = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../examples/Counter.rozie');

function makeRegistry(): ModifierRegistry {
  const r = new ModifierRegistry();
  registerBuiltins(r);
  return r;
}

describe('validateOptions — target: solid', () => {
  it('accepts target: solid', () => {
    expect(() => validateOptions({ target: 'solid' })).not.toThrow();
    expect(validateOptions({ target: 'solid' })).toEqual({ target: 'solid' });
  });
});

describe('validateOptions — solid.styleTarget (quick 261216-51e, P1)', () => {
  it('returns a valid solid namespace unchanged', () => {
    expect(validateOptions({ target: 'solid', solid: { styleTarget: 'root' } })).toEqual({
      target: 'solid',
      solid: { styleTarget: 'root' },
    });
    expect(validateOptions({ target: 'solid', solid: { styleTarget: 'head' } })).toEqual({
      target: 'solid',
      solid: { styleTarget: 'head' },
    });
    expect(validateOptions({ target: 'solid' })).toEqual({ target: 'solid' });
  });

  it.each([
    ['a string', 'root', /string/],
    ['an array', [], /array/],
    ['null', null, /object/],
    ["an unknown styleTarget", { styleTarget: 'shadow' }, /shadow/],
    ['a boolean styleTarget', { styleTarget: true }, /true/],
  ])('throws ROZ406 for %s', (_label, solid, named) => {
    const fn = () => validateOptions({ target: 'solid', solid } as never);
    expect(fn).toThrowError(/\[ROZ406\]/);
    expect(fn).toThrowError(named);
  });
});

describe('unplugin hooks thread solid.styleTarget (quick 261216-51e, P2)', () => {
  const source = readFileSync(COUNTER, 'utf8');
  const viaCompile = (styleTarget?: 'root'): string =>
    compile(source, {
      target: 'solid',
      filename: COUNTER,
      sourceMap: false,
      ...(styleTarget ? { solid: { styleTarget } } : {}),
    } as never).code;

  it('createTransformHook with root matches compile() root output', () => {
    const t = createTransformHook(makeRegistry(), 'solid', undefined, undefined, 'root');
    const out = (t as any).call({}, source, COUNTER) as { code: string };
    expect(out.code).toContain('__rozieRegisterStyle(');
    expect(out.code).toContain('__rozieStyleSink(');
    expect(out.code).toBe(viaCompile('root'));
  });

  it('createTransformHook without the option matches compile() without it', () => {
    const t = createTransformHook(makeRegistry(), 'solid');
    const out = (t as any).call({}, source, COUNTER) as { code: string };
    expect(out.code).toContain('__rozieInjectStyle(');
    expect(out.code).toBe(viaCompile());
  });

  it('createLoadHook with root loads the virtual .tsx id in root mode', () => {
    const load = createLoadHook(makeRegistry(), 'solid', undefined, undefined, 'root');
    const out = (load as any).call({}, `${COUNTER}.tsx`) as { code: string };
    expect(out.code).toContain('__rozieRegisterStyle(');
  });
});

describe('assertSolidPeerDeps', () => {
  it('throws ROZ810 when vite-plugin-solid is not resolvable', async () => {
    vi.resetModules();
    vi.doMock('../solid-detect.js', () => ({
      detectSolidPlugin: () => false,
      canResolveSolidJs: () => true,
    }));
    const { assertSolidPeerDeps: assert } = await import('../options.js');
    expect(() => assert('/tmp')).toThrowError(/\[ROZ810\]/);
    expect(() => assert('/tmp')).toThrowError(/vite-plugin-solid/);
    vi.doUnmock('../solid-detect.js');
  });

  it('throws ROZ811 when solid-js is not resolvable', async () => {
    vi.resetModules();
    vi.doMock('../solid-detect.js', () => ({
      detectSolidPlugin: () => true,
      canResolveSolidJs: () => false,
    }));
    const { assertSolidPeerDeps: assert } = await import('../options.js');
    expect(() => assert('/tmp')).toThrowError(/\[ROZ811\]/);
    expect(() => assert('/tmp')).toThrowError(/solid-js/);
    vi.doUnmock('../solid-detect.js');
  });
});
