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
import { emitLit } from '../emitLit.js';

function emit(script: string, props = ''): string {
  const source = `<rozie name="Probe">\n${props}<script>\n${script}\n</script>\n<template><div /></template>\n</rozie>`;
  const { ast } = parse(source, { filename: 'Probe.rozie' });
  const registry = createDefaultRegistry();
  const { ir } = lowerToIR(ast!, { modifierRegistry: registry });
  return emitLit(ir!, { filename: 'Probe.rozie', source, modifierRegistry: registry }).code;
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

describe('lit — $onMount non-function return (Task 2b E2)', () => {
  it('`return undefined` pushes no cleanup, and the $onUnmount runs once', () => {
    const code = emit(RETURN_UNDEFINED);
    expect(code).not.toContain('push((undefined))');
    // (The emitted `$listeners` getter has its own `return undefined;`.)
    expect(count(code, 'return undefined')).toBe(1);
    expect(count(code, '- 1')).toBe(1);
  });

  it('a bare `return;` in a branch: one IIFE returns the cleanup, pushed only if a function', () => {
    const code = emit(EARLY_RETURN, EARLY_RETURN_PROPS);
    expect(code).not.toContain('push((() => clearInterval(timer)))');
    expect(code).toMatch(
      /const __rozieCleanup0 = \(\(\) => \{\s*if \(!this\.on\) return;\s*const timer = setInterval\(\(\) => \{\}, 1000\);\s*return \(\) => clearInterval\(timer\);\s*\}\)\(\);/,
    );
    expect(code).toContain("if (typeof __rozieCleanup0 === 'function') this._disconnectCleanups.push(__rozieCleanup0);");
  });

  it('`return () => {…}` is unchanged; `return off` is read after the setup and pushed only if a function', () => {
    const code = emit(FN_AND_MAYBE);
    expect(code).toContain('this._disconnectCleanups.push((() => clearInterval(timer)));');
    expect(code).not.toContain('push((off))');
    expect(code).toMatch(/const __rozieCleanup1 = \(\(\) => \{\s*const off = subscribe\(\);\s*return off;\s*\}\)\(\);/);
    expect(code).toContain("if (typeof __rozieCleanup1 === 'function') this._disconnectCleanups.push(__rozieCleanup1);");
  });

  it('a setup local renamed for a reserved member (`id`) is renamed inside its cleanup too', () => {
    const code = emit(`$onMount(() => {
  const id = setInterval(() => {}, 1000)
  return () => clearInterval(id)
})`);
    expect(code).toContain('const id$local = setInterval(');
    expect(code).toContain('clearInterval(id$local)');
    expect(code).not.toContain('clearInterval(id)');
  });
});

// Stage 1 fix wave item 1 — E2's 'maybe' extraction applies to $onMount only. A returned
// call in $onUpdate is part of the update body (there is no update cleanup), so it must
// still run on every update, as it did before E2.
describe('lit — $onUpdate keeps a returned call in the update body', () => {
  it('`return track()` still runs in the update hook', () => {
    const code = emit(`const track = () => { globalThis.__t = 1 }
\$onUpdate(() => {
  globalThis.__u = 2
  return track()
})`);
    const at = code.indexOf('updated(changedProperties');
    expect(at).toBeGreaterThanOrEqual(0);
    const hook = code.slice(at, at + 400);
    expect(hook).toContain('globalThis.__u = 2');
    expect(hook).toMatch(/track\(\);/);
  });
});

// Task 3b bug 2 — an expression-bodied `$onMount(() => expr)` returns `expr`. It must
// compile exactly like `$onMount(() => { return expr })`: evaluated once at mount, a
// cleanup only when it is a function, and the call still runs.
describe('lit — concise-body $onMount is lowered like a block return (Task 3b)', () => {
  const HELPERS = `const someFn = () => { globalThis.__f = 1 }
const subscribe = () => () => { globalThis.__s = 1 }`;
  it.each(['subscribe()', 'someFn', 'undefined', '42'])('`() => %s` compiles like the block-return form', (expr) => {
    const concise = emit(`${HELPERS}\n\$onMount(() => ${expr})`);
    const block = emit(`${HELPERS}\n\$onMount(() => { return ${expr} })`);
    expect(concise).toBe(block);
  });

  it('`() => undefined` / `() => 42` register no cleanup and call nothing', () => {
    for (const expr of ['undefined', '42']) {
      const code = emit(`\$onMount(() => ${expr})`);
      expect(code).not.toContain('undefined()');
      expect(code).not.toContain('typeof _rozieCleanup');
      expect(code).not.toContain('typeof __rozieCleanup');
      expect(code).not.toContain('typeof _cleanup');
    }
  });
});

// Task 3b bug 1 — `$onUpdate` has no cleanup (Vue's `onUpdated` model). A function it returns is
// never registered or run as a cleanup; a returned call still runs on every update.
// Lit ignored a returned block value, but a concise `$onUpdate(() => off)` called `this.off()`
// on every update and `$onUpdate(() => () => x)` was pushed as a disconnect cleanup.
describe('lit — $onUpdate has no cleanup (Task 3b)', () => {
  const HELPERS = `const tick = () => { globalThis.__t = 1 }
const off = () => { globalThis.__o = 1 }
const track = () => { globalThis.__k = 1 }`;
  const NO_CLEANUP: string[] = ["_disconnectCleanups.push"];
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
    const at = code.indexOf("updated(");
    expect(code.slice(at, at + 400)).toContain("this.track()");
  });

  it('a concise identifier return is neither a cleanup nor called', () => {
    const code = emit(`${HELPERS}\n$onUpdate(() => off)`);
    expect(code).not.toContain("this.off()");
  });

  it('`$onUpdate(tick)` still calls tick on every update', () => {
    const code = emit(`${HELPERS}\n$onUpdate(tick)`);
    expect(code).toContain("this.tick();");
  });
});
