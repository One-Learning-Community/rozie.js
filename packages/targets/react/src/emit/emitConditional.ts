/**
 * emitConditional — Plan 04-03 Task 1 (React target).
 *
 * Builds a right-to-left ternary chain for r-if / r-else-if / r-else
 * branches per RESEARCH Pattern 5 line 676.
 *
 * Cases:
 *   - Single r-if (no else):  `{cond && body}`         (short-circuit)
 *   - r-if + r-else:          `{cond ? body1 : body2}` (ternary)
 *   - r-if + r-else-if + r-else: right-to-left chained ternary
 *
 * The output is wrapped in JSX expression braces `{...}` so the caller
 * can splice it directly into a JSX child position.
 *
 * @experimental — shape may change before v1.0
 */
import type { TemplateConditionalIR, IRTemplateNode as TemplateNode } from '@rozie/core';
import { rewriteTemplateExpression } from '../rewrite/rewriteTemplateExpression.js';
import type { EmitNodeCtx } from './emitTemplateNode.js';
import { stripBalancedMustache } from './unwrapMustache.js';

/**
 * Render a branch's body as a single JSX expression. Multiple children
 * become a fragment `<>...</>`.
 *
 * R10-1 fix (260710-uwr): a single-child body that emits as a bare `{...}`
 * mustache (a `<slot>` or interpolation) is un-wrapped and re-parenthesized
 * before being handed to the caller. Every composition site below (the
 * short-circuit `&&`, the ternary consequent/alternate, and the base-case
 * r-else wrapped by the outer `{...}` at the bottom of emitConditional)
 * splices renderBranchBody's return value into JS-EXPRESSION position — a
 * `{...}` mustache there collapses into a block/object-literal
 * (`{cond && {expr}}`), which is invalid JSX. Fragment/element bodies start
 * with `<` and are left byte-identical. Parens are required, not optional:
 * some slot returns are unparenthesized (`typeof x === 'function' ? … : …`)
 * and both `&&`/`??` mixing and ternary precedence need them — mirrors the
 * existing un-wrap precedent in emitSlotInvocation.ts's renderInvocationFallback.
 *
 * 260711-ad5 — routed through the shared `stripBalancedMustache` primitive
 * (also used by `emitLoop`'s R11-1 fix). Byte-identical to the original
 * inline `startsWith/endsWith/length` check — same heuristic, same `(inner)`
 * wrap.
 */
function renderBranchBody(
  body: TemplateNode[],
  ctx: EmitNodeCtx,
  emitNodeFn: (n: TemplateNode, ctx: EmitNodeCtx) => string,
  branchKey: string | null = null,
): string {
  if (body.length === 0) return 'null';
  if (body.length === 1) {
    const only = body[0]!;
    const rendered = emitNodeFn(
      only,
      branchKey !== null && only.type === 'TemplateElement'
        ? { ...ctx, pendingKey: JSON.stringify(branchKey) }
        : ctx,
    );
    const inner = stripBalancedMustache(rendered);
    if (inner !== null) {
      return `(${inner})`;
    }
    return rendered;
  }
  // Wrap multiple children in a fragment.
  const parts = body.map((c) => emitNodeFn(c, ctx)).join('');
  if (branchKey !== null) {
    ctx.collectors.react.add('Fragment');
    return `<Fragment key=${JSON.stringify(branchKey)}>${parts}</Fragment>`;
  }
  return `<>${parts}</>`;
}

/**
 * The React reconciliation type of a branch root: the tag of a lone element, or
 * `fragment` for a multi-root body. `null` for anything else (a slot or an
 * interpolation), which has no instance to key.
 */
function branchRootType(body: TemplateNode[]): string | null {
  if (body.length > 1) return 'fragment';
  const only = body[0];
  if (only?.type === 'TemplateElement') return `element:${only.tagName}`;
  return null;
}

/** An element root the author keyed (`key="x"` or `:key`) keeps that key. */
function authorKeyed(body: TemplateNode[]): boolean {
  const only = body.length === 1 ? body[0] : undefined;
  if (only?.type !== 'TemplateElement') return false;
  if (only.remountKeyExpression) return true;
  return only.attributes.some((a) => 'name' in a && (a.name === 'key' || a.name === ':key'));
}

/**
 * Branch keys for an r-if chain. React reuses ONE instance across branches whose
 * roots share a type at the same position (`cond ? <X a/> : <X b/>` keeps X's
 * state and DOM when `cond` flips); Vue keys v-if branches and the other four
 * targets render each branch in its own block, so they remount. A branch whose
 * root type also appears in another branch gets `rozie-if-<index>`, unless the
 * author keyed it. A lone r-if, or branches of distinct types, are unchanged —
 * React already remounts across different types.
 */
function computeBranchKeys(node: TemplateConditionalIR, ctx: EmitNodeCtx): Array<string | null> {
  const branches = node.branches;
  const none = branches.map(() => null);
  // Inside a keyed loop the enclosing element/Fragment already carries the key;
  // never compete with it.
  if (branches.length < 2 || (ctx.pendingKey ?? null) !== null) return none;
  const types = branches.map((b) => branchRootType(b.body));
  return branches.map((b, i) => {
    const type = types[i];
    if (type === null || type === undefined) return null;
    if (!types.some((other, j) => j !== i && other === type)) return null;
    if (authorKeyed(b.body)) return null;
    return `rozie-if-${i}`;
  });
}

export function emitConditional(
  node: TemplateConditionalIR,
  ctx: EmitNodeCtx,
  emitNodeFn: (n: TemplateNode, ctx: EmitNodeCtx) => string,
): string {
  const branches = node.branches;
  if (branches.length === 0) return '{null}';

  const lastBranch = branches[branches.length - 1]!;
  const keys = computeBranchKeys(node, ctx);
  const lastKey = keys[branches.length - 1] ?? null;
  let out: string;

  if (lastBranch.test === null) {
    // Final r-else branch — base case (no condition wrapper)
    out = renderBranchBody(lastBranch.body, ctx, emitNodeFn, lastKey);
  } else {
    // No trailing r-else — short-circuit form `cond && body` for the last branch.
    // Boolean-coerce the test with `!!(...)`: React renders a falsy-but-non-boolean
    // short-circuit result LITERALLY — `{0 && <x>}` paints "0", `{'' && <x>}` paints
    // nothing but is still fragile, `{NaN && <x>}` paints "NaN". A bare `r-if="list.length"`
    // (0 when empty) is the common trap. `!!(...)` collapses any falsy value to `false`
    // (which React drops) while keeping truthy values gating the body. The other five
    // targets don't need this — only React's `cond && jsx` idiom leaks the raw value.
    // (The ternary branches below are already safe: a falsy test routes to `: alternate`.)
    // The `!!(...)` also supplies the precedence parens the old `(test)` form provided,
    // so inner `||` / `??` still can't bind tighter than the trailing `&&`.
    const testCode = rewriteTemplateExpression(lastBranch.test, ctx.ir);
    const bodyCode = renderBranchBody(lastBranch.body, ctx, emitNodeFn, lastKey);
    out = `!!(${testCode}) && ${bodyCode}`;
  }

  // Build right-to-left for any preceding branches.
  for (let i = branches.length - 2; i >= 0; i--) {
    const branch = branches[i]!;
    if (branch.test === null) {
      // r-else not at the end is malformed; emit body unconditionally.
      out = renderBranchBody(branch.body, ctx, emitNodeFn, keys[i] ?? null);
      continue;
    }
    // Same parenthesization rule as above for ternary tests.
    const testCode = rewriteTemplateExpression(branch.test, ctx.ir);
    const bodyCode = renderBranchBody(branch.body, ctx, emitNodeFn, keys[i] ?? null);
    out = `(${testCode}) ? ${bodyCode} : ${out}`;
  }

  return `{${out}}`;
}
