// Phase 2 Plan 02-05 Task 2 — D-19 LifecycleHook IR pairing tests.
//
// REACT-04 + REACT-05 + D-19: Each $onMount/$onUnmount/$onUpdate produces ONE
// LifecycleHook IR node. Pairing happens at IR-lowering time:
//   1. Cleanup-return extraction — $onMount(() => { ...; return fn })
//   2. Adjacent $onMount(setup) + $onUnmount(cleanup) — Modal.rozie's
//      lockScroll/unlockScroll pattern (T-2-05-05 conservative pairing).
//   3. Async detection — $onMount(async () => { return cleanup }) emits ROZ105.
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as t from '@babel/types';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parse } from '../../src/parse.js';
import { lowerToIR } from '../../src/ir/lower.js';
import { createDefaultRegistry } from '../../src/modifiers/registerBuiltins.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../../..');
const EXAMPLES = resolve(REPO_ROOT, 'examples');

function loadExample(name: string): string {
  return fs.readFileSync(resolve(EXAMPLES, `${name}.rozie`), 'utf8');
}

function lowerExample(name: string) {
  const src = loadExample(name);
  const result = parse(src, { filename: `${name}.rozie` });
  if (!result.ast) {
    throw new Error(`parse() returned null AST for ${name}.rozie`);
  }
  return lowerToIR(result.ast, { modifierRegistry: createDefaultRegistry() });
}

describe('LifecycleHook IR — Plan 02-05 (D-19 pairing)', () => {
  it('Modal.rozie produces LifecycleHook[] of length 2 (paired): pair 0 = mount with cleanup, pair 1 = mount no cleanup', () => {
    const { ir, diagnostics } = lowerExample('Modal');
    expect(ir).not.toBeNull();
    // No ROZ-error diagnostics expected for the canonical example.
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);

    const lifecycle = ir!.lifecycle;
    expect(lifecycle).toHaveLength(2);

    // Pair 0: $onMount(lockScroll) + $onUnmount(unlockScroll) merged via T-2-05-05 rule.
    const pair0 = lifecycle[0]!;
    expect(pair0.phase).toBe('mount');
    // Identifier-style setup
    expect(t.isIdentifier(pair0.setup)).toBe(true);
    if (t.isIdentifier(pair0.setup)) {
      expect(pair0.setup.name).toBe('lockScroll');
    }
    expect(pair0.cleanup).toBeDefined();
    expect(t.isIdentifier(pair0.cleanup!)).toBe(true);
    if (pair0.cleanup && t.isIdentifier(pair0.cleanup)) {
      expect(pair0.cleanup.name).toBe('unlockScroll');
    }

    // Pair 1: $onMount(() => { $refs.dialogEl?.focus() }) — arrow body, no cleanup.
    const pair1 = lifecycle[1]!;
    expect(pair1.phase).toBe('mount');
    expect(pair1.cleanup).toBeUndefined();
  });

  it('SearchInput.rozie produces LifecycleHook[] of length 1 with cleanup-return extracted', () => {
    const { ir, diagnostics } = lowerExample('SearchInput');
    expect(ir).not.toBeNull();
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);

    const lifecycle = ir!.lifecycle;
    expect(lifecycle).toHaveLength(1);

    const hook = lifecycle[0]!;
    expect(hook.phase).toBe('mount');
    expect(hook.cleanup).toBeDefined();
    // Cleanup is a function expression (the teardown returned from the body).
    expect(
      t.isArrowFunctionExpression(hook.cleanup!) || t.isFunctionExpression(hook.cleanup!),
    ).toBe(true);
    // Setup is a BlockStatement WITHOUT the trailing ReturnStatement.
    expect(t.isBlockStatement(hook.setup)).toBe(true);
    if (t.isBlockStatement(hook.setup)) {
      const lastStmt = hook.setup.body[hook.setup.body.length - 1];
      // The trailing ReturnStatement must have been removed.
      expect(lastStmt && t.isReturnStatement(lastStmt)).toBe(false);
    }
  });

  it('Dropdown.rozie produces LifecycleHook[] of length 2 (both mount, no cleanup, source order)', () => {
    const { ir, diagnostics } = lowerExample('Dropdown');
    expect(ir).not.toBeNull();
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);

    const lifecycle = ir!.lifecycle;
    expect(lifecycle).toHaveLength(2);
    expect(lifecycle[0]!.phase).toBe('mount');
    expect(lifecycle[1]!.phase).toBe('mount');
    expect(lifecycle[0]!.cleanup).toBeUndefined();
    expect(lifecycle[1]!.cleanup).toBeUndefined();
  });

  it('Counter.rozie + TodoList.rozie produce LifecycleHook[] of length 0', () => {
    const counter = lowerExample('Counter');
    const todoList = lowerExample('TodoList');
    expect(counter.ir!.lifecycle).toHaveLength(0);
    expect(todoList.ir!.lifecycle).toHaveLength(0);
  });

  it('Synthetic $onMount(async () => { return cleanup }) emits ROZ105 warning, cleanup === undefined (Pitfall 2)', () => {
    const synthSrc = `<rozie name="AsyncCleanup">
<script>
$onMount(async () => {
  return () => { /* teardown */ }
})
</script>
<template><div /></template>
</rozie>`;
    const result = parse(synthSrc, { filename: 'AsyncCleanup.rozie' });
    expect(result.ast).not.toBeNull();
    const lowered = lowerToIR(result.ast!, { modifierRegistry: createDefaultRegistry() });

    const lifecycle = lowered.ir!.lifecycle;
    expect(lifecycle).toHaveLength(1);
    expect(lifecycle[0]!.phase).toBe('mount');
    expect(lifecycle[0]!.cleanup).toBeUndefined();

    // ROZ105 must be emitted as a warning.
    const roz105 = lowered.diagnostics.find((d) => d.code === 'ROZ105');
    expect(roz105).toBeDefined();
    expect(roz105!.severity).toBe('warning');
  });

  it('WR-01 regression: $onMount(async () => { return cleanup }) emits EXACTLY ONE ROZ105 from lowerToIR (no duplicate from analyzeAST)', () => {
    // This test guards against the double-emission bug fixed in WR-01.
    // Previously unknownRefValidator.checkLifecycleSiting also emitted ROZ105,
    // resulting in two diagnostics for the same source pattern.
    // The fix removes the emission from the validator; lowerScript is the sole source.
    const src = `<rozie name="AsyncOnce">
<script>
$onMount(async () => {
  return () => { console.log('teardown') }
})
</script>
<template><div /></template>
</rozie>`;
    const result = parse(src, { filename: 'AsyncOnce.rozie' });
    expect(result.ast).not.toBeNull();
    const lowered = lowerToIR(result.ast!, { modifierRegistry: createDefaultRegistry() });

    const roz105All = lowered.diagnostics.filter((d) => d.code === 'ROZ105');
    expect(
      roz105All,
      `Expected exactly 1 ROZ105 diagnostic but got ${roz105All.length}: ${JSON.stringify(roz105All)}`,
    ).toHaveLength(1);
  });

  it('WR-02 regression: conditional cleanup return emits ROZ107, NOT ROZ105', () => {
    // $onMount(() => { return condition ? cleanA : cleanB }) is a non-async
    // cleanup-shape warning — should use CONDITIONAL_CLEANUP_RETURN (ROZ107),
    // not ASYNC_ONMOUNT_RETURN (ROZ105).
    const src = `<rozie name="ConditionalCleanup">
<script>
$onMount(() => {
  return isOpen ? openCleanup : closeCleanup
})
</script>
<template><div /></template>
</rozie>`;
    const result = parse(src, { filename: 'ConditionalCleanup.rozie' });
    expect(result.ast).not.toBeNull();
    const lowered = lowerToIR(result.ast!, { modifierRegistry: createDefaultRegistry() });

    // Must NOT be tagged ROZ105 (that code is async-specific).
    expect(lowered.diagnostics.filter((d) => d.code === 'ROZ105')).toHaveLength(0);
    // Must carry ROZ107 (CONDITIONAL_CLEANUP_RETURN).
    const roz107 = lowered.diagnostics.filter((d) => d.code === 'ROZ107');
    expect(roz107).toHaveLength(1);
    expect(roz107[0]!.severity).toBe('warning');
  });

  it('WR-02 regression: non-function cleanup return emits ROZ108, NOT ROZ105', () => {
    // $onMount(() => { return 42 }) — returning a non-function value as cleanup
    // should use NON_FUNCTION_CLEANUP_RETURN (ROZ108), not ASYNC_ONMOUNT_RETURN (ROZ105).
    const src = `<rozie name="NonFnCleanup">
<script>
$onMount(() => {
  return 42
})
</script>
<template><div /></template>
</rozie>`;
    const result = parse(src, { filename: 'NonFnCleanup.rozie' });
    expect(result.ast).not.toBeNull();
    const lowered = lowerToIR(result.ast!, { modifierRegistry: createDefaultRegistry() });

    // Must NOT be tagged ROZ105.
    expect(lowered.diagnostics.filter((d) => d.code === 'ROZ105')).toHaveLength(0);
    // Must carry ROZ108 (NON_FUNCTION_CLEANUP_RETURN).
    const roz108 = lowered.diagnostics.filter((d) => d.code === 'ROZ108');
    expect(roz108).toHaveLength(1);
    expect(roz108[0]!.severity).toBe('warning');
  });
});

// Task 2b E2 — a non-function return from $onMount is not a cleanup.
describe('LifecycleHook IR — non-function returns (E2)', () => {
  function lowerSrc(script: string) {
    const src = `<rozie name="E2">\n<script>\n${script}\n</script>\n<template><div /></template>\n</rozie>`;
    const result = parse(src, { filename: 'E2.rozie' });
    return lowerToIR(result.ast!, { modifierRegistry: createDefaultRegistry() });
  }
  const lastIsReturn = (setup: t.Node): boolean =>
    t.isBlockStatement(setup) && setup.body.length > 0 && t.isReturnStatement(setup.body.at(-1));

  it.each([
    ['return undefined', false],
    ['return void 0', false],
    ['return null', true],
    ['return 42', true],
  ])('`%s` → no cleanup, the return is dropped (ROZ108: %s)', (ret, warns) => {
    const { ir, diagnostics } = lowerSrc(`$onMount(() => {\n  console.log('x')\n  ${ret}\n})`);
    const hook = ir!.lifecycle[0]!;
    expect(hook.cleanup).toBeUndefined();
    expect(lastIsReturn(hook.setup)).toBe(false);
    expect(diagnostics.some((d) => d.code === 'ROZ108')).toBe(warns);
  });

  it('`return undefined` followed by $onUnmount keeps them as two hooks', () => {
    const { ir } = lowerSrc(
      `$onMount(() => {\n  console.log('a')\n  return undefined\n})\n$onUnmount(() => {\n  console.log('b')\n})`,
    );
    expect(ir!.lifecycle.map((h) => [h.phase, h.cleanup === undefined])).toEqual([
      ['mount', true],
      ['unmount', true],
    ]);
  });

  it('a call result is a (maybe-function) cleanup, with no ROZ108', () => {
    const { ir, diagnostics } = lowerSrc(`$onMount(() => {\n  return subscribe()\n})`);
    expect(t.isCallExpression(ir!.lifecycle[0]!.cleanup)).toBe(true);
    expect(diagnostics.some((d) => d.code === 'ROZ108')).toBe(false);
  });
});

describe('LifecycleHook IR — $onUpdate keeps a maybe-function return in setup (fix wave item 1)', () => {
  const lowerSrc = (script: string) => {
    const source = `<rozie name="P">\n<script>\n${script}\n</script>\n<template><div /></template>\n</rozie>`;
    const { ast } = parse(source, { filename: 'P.rozie' });
    return lowerToIR(ast!, { modifierRegistry: createDefaultRegistry() });
  };
  const lastIsReturn = (setup: t.Node): boolean =>
    t.isBlockStatement(setup) && t.isReturnStatement(setup.body[setup.body.length - 1]);

  // Task 3b: the returned value is evaluated as a statement (no `return`), so a returned call
  // still runs and no update target can mistake the value for a cleanup.
  it.each([
    ['return track()', 'track'],
    ['return off', 'off'],
  ])('$onUpdate `%s` stays in setup as a statement, no cleanup', (ret, name) => {
    const { ir } = lowerSrc(`$onUpdate(() => {\n  console.log('u')\n  ${ret}\n})`);
    const hook = ir!.lifecycle[0]!;
    expect(hook.phase).toBe('update');
    expect(hook.cleanup).toBeUndefined();
    expect(lastIsReturn(hook.setup)).toBe(false);
    const last = (hook.setup as t.BlockStatement).body.at(-1)!;
    expect(t.isExpressionStatement(last)).toBe(true);
    const e = (last as t.ExpressionStatement).expression;
    expect(t.isCallExpression(e) ? (e.callee as t.Identifier).name : (e as t.Identifier).name).toBe(name);
  });

  it('$onMount `return track()` is still lifted into cleanup', () => {
    const { ir } = lowerSrc(`$onMount(() => {\n  console.log('m')\n  return track()\n})`);
    const hook = ir!.lifecycle[0]!;
    expect(t.isCallExpression(hook.cleanup)).toBe(true);
    expect(lastIsReturn(hook.setup)).toBe(false);
  });
});

// Task 3b bug 2 — an expression-bodied `$onMount(() => expr)` returns `expr`, so it is
// classified and lowered exactly like `$onMount(() => { return expr })`.
describe('LifecycleHook IR — concise-body $onMount is lowered like a block return (Task 3b)', () => {
  const lowerSrc = (script: string) => {
    const source = `<rozie name="P">\n<script>\n${script}\n</script>\n<template><div /></template>\n</rozie>`;
    const { ast } = parse(source, { filename: 'P.rozie' });
    return lowerToIR(ast!, { modifierRegistry: createDefaultRegistry() });
  };
  const isEmptyBlock = (n: t.Node): boolean => t.isBlockStatement(n) && n.body.length === 0;

  it('`() => subscribe()` → empty setup, the call is the (maybe-function) cleanup, no ROZ108', () => {
    const { ir, diagnostics } = lowerSrc(`$onMount(() => subscribe())`);
    const hook = ir!.lifecycle[0]!;
    expect(isEmptyBlock(hook.setup)).toBe(true);
    expect(t.isCallExpression(hook.cleanup)).toBe(true);
    expect(diagnostics.some((d) => d.code === 'ROZ108')).toBe(false);
  });

  it('`() => someFn` → empty setup, the identifier is the cleanup, and it does not pair with $onUnmount', () => {
    const { ir } = lowerSrc(`$onMount(() => someFn)\n$onUnmount(() => { console.log('u') })`);
    const [mount, unmount] = ir!.lifecycle;
    expect(isEmptyBlock(mount!.setup)).toBe(true);
    expect(t.isIdentifier(mount!.cleanup) && (mount!.cleanup as t.Identifier).name).toBe('someFn');
    expect(unmount!.phase).toBe('unmount');
  });

  it.each([
    ['undefined', false],
    ['void 0', false],
    ['null', true],
    ['42', true],
  ])('`() => %s` → empty setup, no cleanup (ROZ108: %s)', (expr, warns) => {
    const { ir, diagnostics } = lowerSrc(`$onMount(() => ${expr})`);
    const hook = ir!.lifecycle[0]!;
    expect(isEmptyBlock(hook.setup)).toBe(true);
    expect(hook.cleanup).toBeUndefined();
    expect(diagnostics.some((d) => d.code === 'ROZ108')).toBe(warns);
  });

  it('`$onUpdate(() => track())` keeps the call in the update setup', () => {
    const { ir } = lowerSrc(`$onUpdate(() => track())`);
    const hook = ir!.lifecycle[0]!;
    expect(hook.cleanup).toBeUndefined();
    // Task 3b bug 1: `{ track(); }` — the call as a statement, never a returned value.
    const only = (hook.setup as t.BlockStatement).body[0]!;
    expect(t.isExpressionStatement(only) && t.isCallExpression(only.expression)).toBe(true);
  });
});

// Task 3b bug 1 — `$onUpdate` has no cleanup (Vue's `onUpdated` model): nothing it returns is a
// cleanup. A returned function literal is dropped with ROZ164; a maybe-function is evaluated
// silently; early `return <arg>`s are emptied too.
describe('LifecycleHook IR — $onUpdate has no cleanup (Task 3b)', () => {
  const lowerSrc = (script: string) => {
    const source = `<rozie name="P">\n<script>\n${script}\n</script>\n<template><div /></template>\n</rozie>`;
    const { ast } = parse(source, { filename: 'P.rozie' });
    return lowerToIR(ast!, { modifierRegistry: createDefaultRegistry() });
  };
  const hasValueReturn = (n: t.Node): boolean => {
    if (t.isReturnStatement(n)) return n.argument != null;
    if (t.isFunction(n)) return false;
    for (const k of t.VISITOR_KEYS[n.type] ?? []) {
      const c = (n as unknown as Record<string, unknown>)[k];
      for (const x of Array.isArray(c) ? c : [c]) {
        if (x && typeof x === 'object' && 'type' in x && hasValueReturn(x as t.Node)) return true;
      }
    }
    return false;
  };

  it.each([
    ['a block function-literal return', `$onUpdate(() => {\n  const id = setInterval(tick, 1000)\n  return () => clearInterval(id)\n})`],
    ['a concise function literal', `$onUpdate(() => () => clearInterval(1))`],
  ])('%s → ROZ164 warning, no cleanup, no value return', (_n, src) => {
    const { ir, diagnostics } = lowerSrc(src);
    const hook = ir!.lifecycle[0]!;
    expect(hook.cleanup).toBeUndefined();
    expect(hasValueReturn(hook.setup)).toBe(false);
    const roz164 = diagnostics.filter((d) => d.code === 'ROZ164');
    expect(roz164).toHaveLength(1);
    expect(roz164[0]!.severity).toBe('warning');
    expect(roz164[0]!.message).toContain('$onUpdate');
    expect(roz164[0]!.hint).toContain('$onMount');
    expect(roz164[0]!.hint).toContain('$onUnmount');
  });

  it.each([
    ['return off', `$onUpdate(() => {\n  console.log('u')\n  return off\n})`],
    ['return track()', `$onUpdate(() => {\n  console.log('u')\n  return track()\n})`],
    ['an early return off', `$onUpdate(() => {\n  if (x) return off\n  console.log('u')\n})`],
    ['a conditional return', `$onUpdate(() => ok ? a : b)`],
    ['return 42', `$onUpdate(() => {\n  console.log('u')\n  return 42\n})`],
  ])('%s → no cleanup, no value return, no warning', (_n, src) => {
    const { ir, diagnostics } = lowerSrc(src);
    const hook = ir!.lifecycle[0]!;
    expect(hook.cleanup).toBeUndefined();
    expect(hasValueReturn(hook.setup)).toBe(false);
    expect(diagnostics.filter((d) => ['ROZ107', 'ROZ108', 'ROZ164'].includes(d.code))).toEqual([]);
  });

  it('a concise `$onUpdate(() => off)` is a block `{ off; }`, not a callable Identifier setup', () => {
    const { ir } = lowerSrc(`$onUpdate(() => off)`);
    const setup = ir!.lifecycle[0]!.setup;
    expect(t.isBlockStatement(setup)).toBe(true);
    const only = (setup as t.BlockStatement).body[0]!;
    expect(t.isExpressionStatement(only) && t.isIdentifier(only.expression, { name: 'off' })).toBe(true);
  });

  it('an update body with no value return keeps its node identity', () => {
    const { ir } = lowerSrc(`$onUpdate(() => {\n  if (x) return;\n  console.log('u')\n})`);
    const hook = ir!.lifecycle[0]!;
    expect(t.isBlockStatement(hook.setup)).toBe(true);
    expect((hook.setup as t.BlockStatement).body).toHaveLength(2);
  });

  it('$onMount still lifts a returned function into cleanup (no ROZ164)', () => {
    const { ir, diagnostics } = lowerSrc(`$onMount(() => {\n  const id = setInterval(tick, 1)\n  return () => clearInterval(id)\n})`);
    expect(t.isArrowFunctionExpression(ir!.lifecycle[0]!.cleanup)).toBe(true);
    expect(diagnostics.some((d) => d.code === 'ROZ164')).toBe(false);
  });
});
