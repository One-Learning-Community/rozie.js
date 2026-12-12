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
