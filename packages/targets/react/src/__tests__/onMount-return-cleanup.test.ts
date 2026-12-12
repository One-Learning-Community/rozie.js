/**
 * Task 2b E2 — a non-function value returned from `$onMount` is not a cleanup.
 *
 * `return undefined` (and `return null`, a literal) used to be lowered as a
 * cleanup, so teardown called `undefined()`; a returned value that may not be a
 * function (`return off`) was registered unguarded. Now a statically
 * non-function return emits no cleanup path, a maybe-function return is
 * registered only when `typeof r === 'function'`, and `return () => {…}` is
 * unchanged.
 */
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitReact } from '../emitReact.js';

function emit(script: string, props = ''): string {
  const source = `<rozie name="Probe">\n${props}<script>\n${script}\n</script>\n<template><div /></template>\n</rozie>`;
  const { ast } = parse(source, { filename: 'Probe.rozie' });
  const registry = createDefaultRegistry();
  const { ir } = lowerToIR(ast!, { modifierRegistry: registry });
  return emitReact(ir!, { filename: 'Probe.rozie', source, modifierRegistry: registry }).code;
}

const count = (code: string, needle: string): number => code.split(needle).length - 1;

// The PortalLifeProbe shape: `return undefined` followed by an `$onUnmount`.
const RETURN_UNDEFINED = `let count = 0
$onMount(() => {
  count = count + 1
  return undefined
})
$onUnmount(() => {
  count = count - 1
})`;

// A bare `return;` in a branch, then a real cleanup over a setup local.
const EARLY_RETURN_PROPS = '<props>\n{ on: { type: Boolean, default: false } }\n</props>\n';
const EARLY_RETURN = `$onMount(() => {
  if (!$props.on) return;
  const timer = setInterval(() => {}, 1000)
  return () => clearInterval(timer)
})`;

// The legitimate `return () => {…}` next to a maybe-function `return off`.
const FN_AND_MAYBE = `$onMount(() => {
  const timer = setInterval(() => {}, 1000)
  return () => clearInterval(timer)
})
$onMount(() => {
  const off = subscribe()
  return off
})`;

describe('react — $onMount non-function return (Task 2b E2)', () => {
  it('`return undefined` emits no cleanup, and the following $onUnmount runs once', () => {
    const code = emit(RETURN_UNDEFINED);
    expect(code).not.toContain('undefined)()');
    expect(code).not.toContain('return undefined');
    expect(count(code, '- 1')).toBe(1);
    expect(count(code, 'useEffect(() => {')).toBe(2);
  });

  it('a bare `return;` in a branch keeps the returned cleanup', () => {
    const code = emit(EARLY_RETURN, EARLY_RETURN_PROPS);
    expect(code).toContain('return;');
    expect(code).toContain('return () => clearInterval(timer);');
  });

  it('`return () => {…}` is unchanged; `return off` is evaluated at mount and called only if a function', () => {
    const code = emit(FN_AND_MAYBE);
    expect(code).toContain('return () => clearInterval(timer);');
    expect(code).toContain('const _rozieCleanup = off;');
    expect(code).toContain("if (typeof _rozieCleanup === 'function') _rozieCleanup();");
    expect(code).not.toContain('(off)()');
  });
});
