/**
 * Order the Solid component setup so no statement reads a `const` / `let` / `class` binding
 * before its declaration has run (a TDZ ReferenceError at mount).
 *
 * The rule is the one React's `orderByEagerDeps` applies (`packages/targets/react/src/emit/
 * orderByEagerDeps.ts`, the origin of this file): per top-level statement, compute the TDZ
 * bindings it reads WHILE setup runs — everything outside nested functions, plus the callbacks
 * run on the spot (`createMemo`'s first argument, IIFEs), plus, transitively, the bodies of the
 * script's own functions it calls. Variable and class declarations own a TDZ binding; function
 * declarations (including hoisted arrows) do not, but are followed as callables.
 *
 * Why Solid needs it: `createMemo` runs its callback at creation, and emitScript puts every
 * `createMemo` line and every `$inject` binder line in the hook section, above every residual
 * user `<script>` statement. A memo reading a top-level script binding therefore throws at mount,
 * whether the binding is declared before or after the `$computed` in the source. So the sequence
 * analysed here starts with all the movable hook statements (their current position, which keeps
 * the no-hazard path byte-identical) followed by the residual user statements.
 *
 * Differences from React's pass (both are Solid-only because the sequence is two sections):
 *   - a movable statement STAYS in the hook section when everything it reads there is itself
 *     staying (so a `$data`-only memo never moves because a neighbour does); the statements that
 *     move are placed with the user section;
 *   - when nothing reads ahead, or only residual user statements read ahead of each other (the
 *     author's own TDZ, not this emitter's), it returns null: the output is byte-identical.
 * React's `_rozieFwd_` forward-writer handling and `useCallback` unwrapping are React-only and
 * are not ported.
 */

import type { NodePath, Scope } from '@babel/traverse';
import _traverse from '@babel/traverse';
import * as t from '@babel/types';

type TraverseFn = typeof import('@babel/traverse').default;
const traverse: TraverseFn =
  typeof _traverse === 'function'
    ? (_traverse as TraverseFn)
    : (_traverse as unknown as { default: TraverseFn }).default;

/** Solid primitives whose function argument runs during the setup that calls them. */
const EAGER_CALLBACK_FNS = new Set(['createMemo']);

export interface SetupOrder {
  /** Indices into `movable` of the statements that move out of the hook section. */
  moved: number[];
  /** The statements to generate with the user section, in order: the ORIGINAL nodes. */
  tail: t.Statement[];
}

/**
 * @param movable hook-section statements that may move (a `createMemo` or `$inject` binder), in
 *   hook-section order
 * @param residual the residual user statements, in generation order
 * @returns null when nothing needs to move, otherwise the moved indices and the user-section order
 */
export function orderSetupByEagerDeps(
  movable: t.Statement[],
  residual: t.Statement[],
): SetupOrder | null {
  if (movable.length === 0) return null;
  const originals = [...movable, ...residual];
  if (originals.length < 2) return null;

  let order: SetupOrder | null = null;
  try {
    order = analyse(originals, movable.length);
  } catch {
    // An analysis surprise must never break the emit: keep today's order.
    return null;
  }
  return order;
}

function analyse(originals: t.Statement[], movableCount: number): SetupOrder | null {
  const fn = t.functionDeclaration(
    t.identifier('__rozieSetup'),
    [],
    t.blockStatement(originals.map((s) => t.cloneNode(s, true, true))),
  );
  const file = t.file(t.program([fn]));

  let bodyPath: NodePath<t.BlockStatement> | null = null;
  traverse(file, {
    FunctionDeclaration(p) {
      if (p.node.id?.name === '__rozieSetup') {
        bodyPath = p.get('body');
        p.stop();
      }
    },
  });
  if (bodyPath === null) return null;
  const body: NodePath<t.BlockStatement> = bodyPath;
  const bodyScope = body.scope;
  const stmts = body.get('body');
  if (stmts.length !== originals.length) return null;

  // Which statement declares each TDZ binding, and the callable bodies of the setup's own functions.
  const tdzOwner = new Map<string, number>();
  const callables = new Map<string, NodePath<t.Function>>();
  stmts.forEach((s, i) => {
    if (s.isVariableDeclaration()) {
      for (const d of s.get('declarations')) {
        for (const name of Object.keys(t.getBindingIdentifiers(d.node.id))) tdzOwner.set(name, i);
        const id = d.node.id;
        if (!t.isIdentifier(id)) continue;
        const init = d.get('init');
        if (init.isFunction()) callables.set(id.name, init);
      }
    } else if (s.isClassDeclaration() && s.node.id) {
      tdzOwner.set(s.node.id.name, i);
    } else if (s.isFunctionDeclaration() && s.node.id) {
      callables.set(s.node.id.name, s);
    }
  });

  const isBodyBinding = (name: string, scope: Scope): boolean =>
    scope.getBinding(name)?.scope === bodyScope;

  // Reads (and calls) made by running `root`, not descending into functions that are only created
  // there.
  const direct = (root: NodePath): { reads: Set<string>; calls: Set<string> } => {
    const reads = new Set<string>();
    const calls = new Set<string>();
    const visitRef = (p: NodePath<t.Identifier>): void => {
      if (!p.isReferencedIdentifier()) return;
      const name = p.node.name;
      if (!isBodyBinding(name, p.scope)) return;
      reads.add(name);
      if (p.parentPath?.isCallExpression() && p.parentPath.node.callee === p.node) calls.add(name);
    };
    const visitor = {
      Function(p: NodePath<t.Function>) {
        if (p === root) return;
        if (!runsImmediately(p)) p.skip();
      },
      // Types are erased: `x as typeof later` reads nothing at runtime.
      TSType(p: NodePath<t.TSType>) {
        p.skip();
      },
      Identifier: visitRef,
    };
    if (root.isFunction()) {
      root.get('body').traverse(visitor);
    } else if (root.isIdentifier()) {
      visitRef(root);
    } else {
      root.traverse(visitor);
    }
    return { reads, calls };
  };

  // Everything calling a setup function reads, transitively.
  const callReads = new Map<string, Set<string>>();
  const readsOfCall = (name: string, seen: Set<string>): Set<string> => {
    const cached = callReads.get(name);
    if (cached) return cached;
    const callable = callables.get(name);
    const out = new Set<string>();
    if (!callable || seen.has(name)) return out;
    seen.add(name);
    const { reads, calls } = direct(callable);
    for (const r of reads) out.add(r);
    for (const c of calls) for (const r of readsOfCall(c, seen)) out.add(r);
    callReads.set(name, out);
    return out;
  };

  const deps: Array<Set<number>> = stmts.map((s, i) => {
    const out = new Set<number>();
    if (s.isFunctionDeclaration()) return out;
    const { reads, calls } = direct(s);
    const all = new Set(reads);
    for (const c of calls) for (const r of readsOfCall(c, new Set())) all.add(r);
    for (const name of all) {
      const owner = tdzOwner.get(name);
      if (owner !== undefined && owner !== i) out.add(owner);
    }
    return out;
  });

  // A hook-section statement is only wrong when it reads something declared after it. A hazard
  // among the residual statements alone is the author's own and stays as written.
  if (!deps.slice(0, movableCount).some((d, i) => [...d].some((o) => o > i))) {
    // Movable statements may still read a movable one that moves; but with no forward read among
    // them nothing moves at all.
    return null;
  }

  // Movable statements that stay in the hook section: everything they read is itself staying.
  const kept = new Set<number>();
  for (let i = 0; i < movableCount; i++) {
    if ([...deps[i]!].every((o) => kept.has(o))) kept.add(i);
  }
  const moved: number[] = [];
  for (let i = 0; i < movableCount; i++) if (!kept.has(i)) moved.push(i);
  if (moved.length === 0) return null;

  // The user section: moved movable statements and every residual statement, in a stable
  // topological order (the earliest statement whose reads are all declared goes next; a cycle
  // keeps source order).
  const pool: number[] = [];
  for (let i = 0; i < stmts.length; i++) if (!kept.has(i)) pool.push(i);
  const placed = new Set<number>(kept);
  const sequence: number[] = [];
  while (sequence.length < pool.length) {
    let pick = -1;
    for (const i of pool) {
      if (placed.has(i)) continue;
      if ([...deps[i]!].every((o) => placed.has(o))) {
        pick = i;
        break;
      }
    }
    if (pick === -1) pick = pool.find((i) => !placed.has(i))!;
    placed.add(pick);
    sequence.push(pick);
  }

  return { moved, tail: sequence.map((i) => originals[i]!) };
}

/** A function that runs where it is created: a `createMemo` callback or an IIFE. */
function runsImmediately(p: NodePath<t.Function>): boolean {
  const parent = p.parentPath;
  if (!parent?.isCallExpression()) return false;
  if (parent.node.callee === p.node) return true;
  const callee = parent.node.callee;
  return (
    parent.node.arguments[0] === p.node &&
    t.isIdentifier(callee) &&
    EAGER_CALLBACK_FNS.has(callee.name)
  );
}
