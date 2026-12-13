/**
 * Quick 261213-97y — the pure rename-map helpers behind "a `<script>` binding named like a
 * generated `useState` / `createSignal` setter is renamed, and every reference follows".
 *
 * C1 generatedSetterNames, C2 setterCollisionRenames (the map), C3 applyProgramScopeRenames
 * (applying it to a Program). The React and Solid emitters apply the one map to both the script
 * clone and the IR (template, listeners, IR bodies).
 */
import { parse as babelParse } from '@babel/parser';
import _generate from '@babel/generator';
import type { File } from '@babel/types';
import { describe, expect, it } from 'vitest';
import {
  applyProgramScopeRenames,
  generatedSetterNames,
  setterCollisionRenames,
  topLevelBindingCollisionRenames,
} from '../rewrite/deconflict.js';

type GenerateFn = typeof import('@babel/generator').default;
const generate: GenerateFn =
  typeof _generate === 'function'
    ? (_generate as GenerateFn)
    : (_generate as unknown as { default: GenerateFn }).default;

function parseProgram(code: string): File {
  return babelParse(code, { sourceType: 'module', plugins: ['typescript'] });
}

const irLike = (over: {
  state?: string[];
  props?: Array<{ name: string; isModel: boolean }>;
  expose?: string[];
}) =>
  ({
    state: (over.state ?? []).map((name) => ({ name })),
    props: over.props ?? [],
    expose: (over.expose ?? []).map((name) => ({ name })),
  }) as never;

describe('C1 generatedSetterNames', () => {
  it('is set + Capitalized for each <data> key and model prop, and nothing for plain props', () => {
    const names = generatedSetterNames(
      irLike({
        state: ['open', 'log'],
        props: [
          { name: 'value', isModel: true },
          { name: 'label', isModel: false },
        ],
      }),
    );
    expect([...names].sort()).toEqual(['setLog', 'setOpen', 'setValue']);
  });

  it('keeps an empty name empty (matches the emitters capitalize)', () => {
    const names = generatedSetterNames(irLike({ state: [''] }));
    expect([...names]).toEqual(['set']);
  });
});

describe('C2 setterCollisionRenames', () => {
  const program = parseProgram(`
    import { setMode } from './h';
    import type { setT } from './t';
    import { type setU } from './u';
    function setOpen() {}
    const setLog = 5;
    let setN = 1;
    const setOther = $inject('k');
    const { setPair } = obj;
    function other() { const setOpen = 1; return setOpen }
  `);
  const ir = irLike({
    state: ['open', 'log', 'n', 'other', 'pair', 'mode', 't', 'u'],
  });

  it('maps top-level declarations to $local and value imports to $import', () => {
    const map = setterCollisionRenames(program, ir);
    expect(Object.fromEntries(map)).toEqual({
      setOpen: 'setOpen$local',
      setLog: 'setLog$local',
      setN: 'setN$local',
      setOther: 'setOther$local',
      setPair: 'setPair$local',
      setMode: 'setMode$import',
    });
  });

  it('renames a setter-named $expose verb too (the emitter keeps the public handle key)', () => {
    const map = setterCollisionRenames(
      program,
      irLike({ state: ['open', 'log'], expose: ['setOpen'] }),
    );
    expect(map.get('setOpen')).toBe('setOpen$local');
    expect(map.get('setLog')).toBe('setLog$local');
  });

  it('topLevelBindingCollisionRenames skips a protected name', () => {
    const map = topLevelBindingCollisionRenames(
      program,
      new Set(['setOpen', 'setLog']),
      new Set(['setOpen']),
    );
    expect(map.has('setOpen')).toBe(false);
    expect(map.get('setLog')).toBe('setLog$local');
  });

  it('is empty when the component has no state or model prop', () => {
    expect(setterCollisionRenames(program, irLike({})).size).toBe(0);
  });

  it('topLevelBindingCollisionRenames returns an empty map for an empty name set', () => {
    expect(topLevelBindingCollisionRenames(program, new Set(), new Set()).size).toBe(0);
  });
});

describe('C3 applyProgramScopeRenames', () => {
  it('renames declaration + references, aliases the import, leaves nested params alone', () => {
    const program = parseProgram(`
      import { setMode } from './h';
      function setOpen(v) { return v }
      const go = () => { setOpen(1); setMode('x') };
      const nested = (setOpen) => setOpen(2);
    `);
    const map = new Map([
      ['setOpen', 'setOpen$local'],
      ['setMode', 'setMode$import'],
    ]);
    applyProgramScopeRenames(program, map);
    const code = generate(program).code;
    expect(code).toContain("import { setMode as setMode$import } from './h'");
    expect(code).toContain('function setOpen$local(v)');
    expect(code).toContain('setOpen$local(1)');
    expect(code).toContain("setMode$import('x')");
    expect(code).toMatch(/const nested = \(?setOpen\)? => setOpen\(2\)/);
  });

  it('with an empty map the program is untouched', () => {
    const src = `function setOpen() {}\nsetOpen();`;
    const program = parseProgram(src);
    const before = generate(program).code;
    applyProgramScopeRenames(program, new Map());
    expect(generate(program).code).toBe(before);
  });
});
