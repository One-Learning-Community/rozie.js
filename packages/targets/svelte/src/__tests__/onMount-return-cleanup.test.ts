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
import { emitSvelte } from '../emitSvelte.js';

function emit(script: string, props = ''): string {
  const source = `<rozie name="Probe">\n${props}<script>\n${script}\n</script>\n<template><div /></template>\n</rozie>`;
  const { ast } = parse(source, { filename: 'Probe.rozie' });
  const registry = createDefaultRegistry();
  const { ir } = lowerToIR(ast!, { modifierRegistry: registry });
  return emitSvelte(ir!, { filename: 'Probe.rozie', source, modifierRegistry: registry }).code;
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

describe('svelte — $onMount non-function return (Task 2b E2)', () => {
  // Svelte 5's `onMount` registers the callback's return value only when it is a
  // function, so the hooks pass through as authored.
  it('`return undefined` stays inside onMount, and the $onUnmount runs once', () => {
    const code = emit(RETURN_UNDEFINED);
    expect(code).toMatch(/onMount\(\(\) => \{[^}]*return undefined;\s*\}\);/);
    expect(count(code, '- 1')).toBe(1);
  });

  it('a bare `return;` in a branch and `return () => {…}` pass through', () => {
    const code = emit(EARLY_RETURN, EARLY_RETURN_PROPS);
    expect(code).toContain('return;');
    expect(code).toContain('return () => clearInterval(timer);');
    const code2 = emit(FN_AND_MAYBE);
    expect(code2).toContain('return () => clearInterval(timer);');
    expect(code2).toContain('return off;');
  });
});

// Stage 1 fix wave item 1 — E2's 'maybe' extraction applies to $onMount only. A returned
// call in $onUpdate is part of the update body (there is no update cleanup), so it must
// still run on every update, as it did before E2.
describe('svelte — $onUpdate keeps a returned call in the update body', () => {
  it('`return track()` still runs in the update hook', () => {
    const code = emit(`const track = () => { globalThis.__t = 1 }
\$onUpdate(() => {
  globalThis.__u = 2
  return track()
})`);
    const at = code.indexOf('$effect(');
    expect(at).toBeGreaterThanOrEqual(0);
    const hook = code.slice(at, at + 400);
    expect(hook).toContain('globalThis.__u = 2');
    expect(hook).toMatch(/track\(\);/);
  });
});

// Task 3b bug 2 — an expression-bodied `$onMount(() => expr)` returns `expr`. Svelte 5's
// `onMount` already registers a returned value only when it is a function, so the concise
// callback passes through unchanged: the call runs once at mount and a function result is the
// cleanup. Regression guard (green before the fix, as for E2).
describe('svelte — concise-body $onMount passes through (Task 3b)', () => {
  const HELPERS = `const someFn = () => { globalThis.__f = 1 }
const subscribe = () => () => { globalThis.__s = 1 }`;
  it.each(['subscribe()', 'someFn', 'undefined', '42'])('`() => %s` stays `onMount(() => %s)`', (expr) => {
    const code = emit(`${HELPERS}\n\$onMount(() => ${expr})`);
    expect(code).toContain(`onMount(() => ${expr});`);
    expect(code).not.toContain('undefined()');
  });
});

// Task 3b bug 1 — `$onUpdate` has no cleanup (Vue's `onUpdated` model). A function it returns is
// never registered or run as a cleanup; a returned call still runs on every update.
// Svelte's `$effect` used to run a returned function as its teardown; now nothing returned reaches it.
describe('svelte — $onUpdate has no cleanup (Task 3b)', () => {
  const HELPERS = `const tick = () => { globalThis.__t = 1 }
const off = () => { globalThis.__o = 1 }
const track = () => { globalThis.__k = 1 }`;
  const NO_CLEANUP: string[] = ["return () => clearInterval", "return off", "return track()"];
  const SHAPES: Array<[string, string]> = [
    ['function literal', `$onUpdate(() => {\n  const id = setInterval(tick, 1000)\n  return () => clearInterval(id)\n})`],
    ['identifier', `$onUpdate(() => {\n  globalThis.__u = 1\n  return off\n})`],
    ['maybe call', `$onUpdate(() => {\n  globalThis.__u = 2\n  return track()\n})`],
    ['early identifier return', `$onUpdate(() => {\n  if (globalThis.__u) return off\n  return track()\n})`],
    ['concise identifier', `$onUpdate(() => off)`],
    ['concise function literal', `$onUpdate(() => () => clearInterval(1))`],
  ];

  it.each(SHAPES)('%s: registers no cleanup', (_name, hook) => {
    const code = emit(`${HELPERS}\n${hook}`);
    for (const needle of NO_CLEANUP) expect(code).not.toContain(needle);
  });

  it('a returned call still runs on every update', () => {
    const code = emit(`${HELPERS}\n$onUpdate(() => {\n  globalThis.__u = 2\n  return track()\n})`);
    const at = code.indexOf("$effect(");
    expect(code.slice(at, at + 400)).toContain("track();");
  });

  it('a concise identifier return is neither a cleanup nor called', () => {
    const code = emit(`${HELPERS}\n$onUpdate(() => off)`);
    expect(code).not.toContain("=> off)");
  });

  it('`$onUpdate(tick)` still calls tick on every update', () => {
    const code = emit(`${HELPERS}\n$onUpdate(tick)`);
    expect(code).toContain("$effect(() => { (tick)(); });");
  });
});
