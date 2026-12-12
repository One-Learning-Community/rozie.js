/**
 * classifyCleanupReturn — what a `$onMount` / `$onUpdate` callback's trailing
 * `return <arg>` means for teardown, shared by every target.
 *
 *   - 'none'     — statically NOT a function: a bare `return;`, `return undefined`,
 *                  `return void 0`, `return null`, or another primitive literal.
 *                  There is no cleanup: emit no cleanup path at all and drop the
 *                  `return` (it has no side effects).
 *   - 'function' — a function literal (`() => {…}` / `function () {…}`): always a
 *                  function, so it is registered as-is.
 *   - 'maybe'    — anything else (`return off`, `return subscribe()`,
 *                  `return ok ? a : b`): evaluate it where the return was and
 *                  register it only when `typeof r === 'function'`.
 *
 * TS-only wrappers (`x as T`, `x!`, `x satisfies T`) and parentheses are looked
 * through, so `return null as unknown as () => void` is still 'none'.
 *
 * @experimental — shape may change before v1.0
 */
import * as t from '@babel/types';

export type CleanupReturnKind = 'none' | 'function' | 'maybe';

function unwrap(node: t.Expression): t.Expression {
  let cur: t.Expression = node;
  for (;;) {
    if (
      t.isTSAsExpression(cur) ||
      t.isTSSatisfiesExpression(cur) ||
      t.isTSNonNullExpression(cur) ||
      t.isTSTypeAssertion(cur) ||
      t.isParenthesizedExpression(cur)
    ) {
      cur = cur.expression;
      continue;
    }
    return cur;
  }
}

/** True for a side-effect-free value that can never be a function. */
function isStaticNonFunction(node: t.Expression): boolean {
  if (t.isIdentifier(node)) return node.name === 'undefined';
  if (
    t.isNullLiteral(node) ||
    t.isBooleanLiteral(node) ||
    t.isNumericLiteral(node) ||
    t.isStringLiteral(node) ||
    t.isBigIntLiteral(node)
  ) {
    return true;
  }
  if (t.isTemplateLiteral(node)) return node.expressions.length === 0;
  if (t.isUnaryExpression(node) && node.operator === 'void') {
    return isStaticNonFunction(unwrap(node.argument)) || t.isLiteral(node.argument);
  }
  return false;
}

export function classifyCleanupReturn(arg: t.Expression | null | undefined): CleanupReturnKind {
  if (arg === null || arg === undefined) return 'none';
  const node = unwrap(arg);
  if (t.isArrowFunctionExpression(node) || t.isFunctionExpression(node)) return 'function';
  if (isStaticNonFunction(node)) return 'none';
  return 'maybe';
}

/**
 * `return undefined` / `return void 0` say "no cleanup" on purpose, so they get
 * no ROZ108 warning; `return null` / `return 42` still do.
 */
export function isExplicitNoCleanup(arg: t.Expression): boolean {
  const node = unwrap(arg);
  return (t.isIdentifier(node) && node.name === 'undefined') ||
    (t.isUnaryExpression(node) && node.operator === 'void');
}

/**
 * Task 3b — an expression-bodied `$onMount(() => expr)` returns `expr`, so it
 * means exactly `$onMount(() => { return expr })`. Returns the block-bodied
 * equivalent of a concise, non-async callback (params are reused by reference)
 * and any other callback unchanged, so every lowering of a trailing
 * `return <arg>` covers the concise form too. Async callbacks are left alone:
 * their value is a Promise, never a cleanup.
 *
 * @experimental — shape may change before v1.0
 */
export function blockBodiedLifecycleCallback<
  T extends t.ArrowFunctionExpression | t.FunctionExpression,
>(callback: T): T | t.ArrowFunctionExpression {
  if (callback.async || t.isBlockStatement(callback.body)) return callback;
  return t.arrowFunctionExpression(
    callback.params,
    t.blockStatement([t.returnStatement(callback.body)]),
    false,
  );
}

/**
 * Task 3b — `$onUpdate` has no cleanup (Vue's `onUpdated` model): whatever its
 * callback returns is ignored on every target. Targets whose update primitive
 * DOES treat a return value as a cleanup (React `useEffect`, Svelte `$effect`)
 * must therefore never see one.
 *
 * Returns a copy of `block` in which every `return <arg>` of the callback's own
 * scope (nested functions and classes are left alone) returns nothing:
 *   - a 'maybe' argument (`track()`, `off`) is still evaluated, as a statement
 *     before a bare `return;` — a returned call keeps running on every update;
 *   - a 'function' or 'none' argument has no side effects and is dropped.
 * The trailing top-level `return` loses its now-redundant bare `return;`.
 * A block with no such `return` is returned as-is (same node), so a plain
 * update body keeps its identity and its emitted output.
 *
 * @experimental — shape may change before v1.0
 */
export function discardReturnValues(block: t.BlockStatement): t.BlockStatement {
  if (!hasOwnValueReturn(block)) return block;
  const out = t.cloneNode(block, true, false);

  const replacement = (ret: t.ReturnStatement): t.Statement[] => {
    if (!ret.argument || classifyCleanupReturn(ret.argument) !== 'maybe') {
      return [t.returnStatement(null)];
    }
    return [t.expressionStatement(ret.argument), t.returnStatement(null)];
  };
  const needsRewrite = (n: unknown): n is t.ReturnStatement =>
    t.isReturnStatement(n as t.Node) && (n as t.ReturnStatement).argument != null;

  const visit = (node: t.Node): void => {
    const keys = t.VISITOR_KEYS[node.type] ?? [];
    for (const key of keys) {
      const child = (node as unknown as Record<string, unknown>)[key];
      if (Array.isArray(child)) {
        for (let i = 0; i < child.length; i++) {
          const c = child[i] as t.Node | null;
          if (!c) continue;
          if (needsRewrite(c)) {
            const rep = replacement(c);
            child.splice(i, 1, ...rep);
            i += rep.length - 1;
          } else if (!t.isFunction(c) && !t.isClass(c)) {
            visit(c);
          }
        }
      } else if (child && typeof child === 'object' && 'type' in child) {
        const c = child as t.Node;
        if (needsRewrite(c)) {
          (node as unknown as Record<string, unknown>)[key] = t.blockStatement(replacement(c));
        } else if (!t.isFunction(c) && !t.isClass(c)) {
          visit(c);
        }
      }
    }
  };
  visit(out);

  // `…; track(); return;` at the very end → `…; track();`
  const last = out.body[out.body.length - 1];
  if (last && t.isReturnStatement(last) && !last.argument && block.body.length > 0) {
    const origLast = block.body[block.body.length - 1];
    if (origLast && t.isReturnStatement(origLast) && origLast.argument) out.body.pop();
  }
  return out;
}

/** True when `node` contains a `return <arg>` of its own scope (not in a nested function/class). */
function hasOwnValueReturn(node: t.Node): boolean {
  if (t.isReturnStatement(node)) return node.argument != null;
  for (const key of t.VISITOR_KEYS[node.type] ?? []) {
    const child = (node as unknown as Record<string, unknown>)[key];
    const kids = Array.isArray(child) ? child : [child];
    for (const c of kids) {
      if (!c || typeof c !== 'object' || !('type' in c)) continue;
      if (t.isFunction(c as t.Node) || t.isClass(c as t.Node)) continue;
      if (hasOwnValueReturn(c as t.Node)) return true;
    }
  }
  return false;
}
