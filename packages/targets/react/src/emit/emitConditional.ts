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
import { jsxShownChildren } from '../../../../core/src/emit/jsxBoundaryWhitespace.js';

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
/** The JSX key expression for a branch key, row-qualified inside an unkeyed loop. */
function branchKeyCode(branchKey: string, ctx: EmitNodeCtx): string {
  const row = ctx.branchKeyRowIndex ?? null;
  if (row !== null && ctx.branchKeyRowIndexUse) ctx.branchKeyRowIndexUse.used = true;
  return row === null ? JSON.stringify(branchKey) : `\`${branchKey}-\${${row}}\``;
}

function renderBranchBody(
  body: TemplateNode[],
  ctx: EmitNodeCtx,
  emitNodeFn: (n: TemplateNode, ctx: EmitNodeCtx) => string,
  branchKey: string | null = null,
): string {
  const shown = jsxShownChildren(body);
  if (shown.length === 0) return 'null';
  // A lone text child takes the fragment path below: bare text is not an expression.
  if (shown.length === 1 && shown[0]!.type !== 'TemplateStaticText') {
    const only = shown[0]!;
    const rendered = emitNodeFn(
      only,
      branchKey !== null && only.type === 'TemplateElement'
        ? {
            ...ctx,
            pendingKey: branchKeyCode(branchKey, ctx),
            branchKeyRowIndex: null,
            branchKeyRowIndexUse: null,
          }
        : { ...ctx, branchKeyRowIndex: null, branchKeyRowIndexUse: null },
    );
    const inner = stripBalancedMustache(rendered);
    if (inner !== null) {
      return `(${inner})`;
    }
    return rendered;
  }
  // Wrap multiple children in a fragment.
  const parts = body
    .map((c) => emitNodeFn(c, { ...ctx, branchKeyRowIndex: null, branchKeyRowIndexUse: null }))
    .join('');
  if (branchKey !== null) {
    ctx.collectors.react.add('Fragment');
    return `<Fragment key={${branchKeyCode(branchKey, ctx)}}>${parts}</Fragment>`;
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

/**
 * An element root whose author key the React emitter actually emits keeps it:
 * a component `:key` (`remountKeyExpression`) or a static `key="x"`. A bound
 * `:key` on a DOM element is dropped by the React emitter (only components get
 * `remountKeyExpression`), so it does not count — the branch gets its own key.
 */
function authorKeyed(body: TemplateNode[]): boolean {
  const only = body.length === 1 ? body[0] : undefined;
  if (only?.type !== 'TemplateElement') return false;
  if (only.remountKeyExpression) return true;
  return only.attributes.some((a) => a.kind === 'static' && a.name === 'key');
}

/**
 * Branch keys for an r-if chain. React reuses ONE instance across branches whose
 * roots share a type at the same position (`cond ? <X a/> : <X b/>` keeps X's
 * state and DOM when `cond` flips); Vue keys v-if branches and the other four
 * targets render each branch in its own block, so they remount. A branch whose
 * root type also appears in another branch gets `rozie-if-<chain>-<index>`
 * (`chain` = the chain's document-order ordinal in the component), unless the
 * author keyed it. A lone r-if, or branches of distinct types, are unchanged —
 * React already remounts across different types.
 */
/**
 * Document-order ordinal of every r-if chain / r-match ladder in a component,
 * keyed by its `branches` array (shared by an r-match's synthetic conditional,
 * which is rebuilt on every emit). Two chains can be siblings under one parent,
 * so a branch key must name its chain as well as its branch, or chain B's
 * `rozie-if-0` collides with chain A's and React moves B's instance into A.
 */
const chainOrdinals = new WeakMap<object, Map<unknown, number>>();

function chainOrdinal(node: TemplateConditionalIR, ctx: EmitNodeCtx): number {
  let ordinals = chainOrdinals.get(ctx.ir);
  if (!ordinals) {
    const found = new Map<unknown, number>();
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) {
        for (const v of value) visit(v);
        return;
      }
      if (value === null || typeof value !== 'object') return;
      const type = (value as { type?: unknown }).type;
      // Only IR template nodes and their untyped containers (branch records);
      // never descend into Babel expressions.
      if (typeof type === 'string' && !type.startsWith('Template')) return;
      if (type === 'TemplateConditional' || type === 'TemplateMatch') {
        const branches = (value as { branches: unknown }).branches;
        if (!found.has(branches)) found.set(branches, found.size);
      }
      for (const [k, v] of Object.entries(value)) {
        if (k === 'sourceLoc') continue;
        visit(v);
      }
    };
    visit(ctx.ir.template);
    ordinals = found;
    chainOrdinals.set(ctx.ir, ordinals);
  }
  let n = ordinals.get(node.branches);
  if (n === undefined) {
    // A chain the walk did not reach (a hand-built test IR): append it.
    n = ordinals.size;
    ordinals.set(node.branches, n);
  }
  return n;
}

function computeBranchKeys(node: TemplateConditionalIR, ctx: EmitNodeCtx): Array<string | null> {
  const branches = node.branches;
  const none = branches.map(() => null);
  // Inside a keyed loop the enclosing element/Fragment already carries the key;
  // never compete with it.
  if (branches.length < 2 || (ctx.pendingKey ?? null) !== null) return none;
  const types = branches.map((b) => branchRootType(b.body));
  const chain = chainOrdinal(node, ctx);
  return branches.map((b, i) => {
    const type = types[i];
    if (type === null || type === undefined) return null;
    if (!types.some((other, j) => j !== i && other === type)) return null;
    if (authorKeyed(b.body)) return null;
    return `rozie-if-${chain}-${i}`;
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
