/**
 * Order the Svelte component init so an `$inject` binder never reads a `const` / `let` / `class`
 * binding before its declaration has run (a TDZ ReferenceError at mount), and never lands after
 * a top-level statement that reads the binder.
 *
 * Same rule as the Solid pass (`packages/targets/solid/src/emit/orderByEagerDeps.ts`) and React's
 * `orderByEagerDeps`: per top-level statement, compute the TDZ bindings it reads WHILE init runs
 * (everything outside nested functions, plus IIFEs, plus, transitively, the bodies of the
 * script's own functions it calls), then place statements in a stable topological order.
 *
 * Why Svelte needs it: emitScript puts every `const x = getContext('k') ?? FALLBACK` binder in
 * the preamble, above the residual user `<script>` statements, so a fallback that reads a script
 * const throws when no provider is mounted. `$derived` is lazy and is not in the sequence, and
 * Svelte has no eager callback primitive, so the movable statements are the inject binders only.
 * The sequence analysed is `[inject binders] ++ [residual user statements]` (the binders' current
 * position, which keeps the no-hazard path byte-identical). A binder stays in the preamble when
 * everything it reads is itself staying; when nothing reads ahead, or only residual statements
 * read ahead of each other (the author's own TDZ), it returns null.
 */

import type { NodePath, Scope } from '@babel/traverse';
import _traverse from '@babel/traverse';
import * as t from '@babel/types';

type TraverseFn = typeof import('@babel/traverse').default;
const traverse: TraverseFn =
  typeof _traverse === 'function'
    ? (_traverse as TraverseFn)
    : (_traverse as unknown as { default: TraverseFn }).default;

/** Svelte has no call that runs a function argument at init apart from an IIFE (handled below). */
const EAGER_CALLBACK_FNS = new Set<string>();

export interface SetupOrder {
  /** Indices into `movable` of the binders that move out of the preamble. */
  moved: number[];
  /** The statements to generate as the residual script, in order: the ORIGINAL nodes. */
  tail: t.Statement[];
}

/**
 * @param movable the `$inject` binder statements that may move, in preamble order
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
    t.identifier('__rozieInit'),
    [],
    t.blockStatement(originals.map((s) => t.cloneNode(s, true, true))),
  );
  const file = t.file(t.program([fn]));

  let bodyPath: NodePath<t.BlockStatement> | null = null;
  traverse(file, {
    FunctionDeclaration(p) {
      if (p.node.id?.name === '__rozieInit') {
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

  // Which statement declares each TDZ binding, and the callable bodies of the init's own functions.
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

  // Everything calling an init function reads, transitively.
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

  // A preamble statement is only wrong when it reads something declared after it. A hazard
  // among the residual statements alone is the author's own and stays as written.
  if (!deps.slice(0, movableCount).some((d, i) => [...d].some((o) => o > i))) {
    // Movable statements may still read a movable one that moves; but with no forward read among
    // them nothing moves at all.
    return null;
  }

  // Movable statements that stay in the preamble: everything they read is itself staying.
  const kept = new Set<number>();
  for (let i = 0; i < movableCount; i++) {
    if ([...deps[i]!].every((o) => kept.has(o))) kept.add(i);
  }
  const moved: number[] = [];
  for (let i = 0; i < movableCount; i++) if (!kept.has(i)) moved.push(i);
  if (moved.length === 0) return null;

  // The residual script: moved binders and every residual statement, in a stable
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

/** A function that runs where it is created: a call argument listed above, or an IIFE. */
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
