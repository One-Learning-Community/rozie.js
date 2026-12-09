/**
 * lowerRootElementRef — Spike 001 B2 fix.
 *
 * IR-level pass that detects script-context use of `$el` and synthesises a
 * `RefDecl { name: '__rozieRoot' }` plus a matching `ref="__rozieRoot"`
 * AttributeBinding on the root template element. After this pass runs, each
 * per-target `rewriteScript.ts` lowers a free `$el` Identifier to
 * `MemberExpression($refs, __rozieRoot)`, which then flows through the
 * existing `$refs.X` MemberExpression handler and produces the target-native
 * root-element accessor (Vue templateRef.value / React .current /
 * Svelte bind:this / Solid callback-ref / Angular viewChild()?.nativeElement /
 * Lit this._ref__rozieRoot).
 *
 * Per .planning/spikes/001-sortablejs-port/README.md Iteration 1:
 * `examples/Modal.rozie` documents `$el` as "root element access for
 * vanilla-JS lib integration" but only Lit's emitter previously rewrote it
 * (→ `this`); the other 5 targets emitted it as a literal free identifier
 * producing runtime `ReferenceError`. This pass closes that gap at the IR
 * layer so a single Identifier-case in each per-target rewriteScript suffices.
 *
 * v1 limitations (documented inline at the bail-out sites):
 *   - User already declared `ref="X"` on the root element → no synthesis;
 *     synthesising a second ref on the same element produces two refs which
 *     no renderer handles cleanly. Workaround: use `$refs.<X>` directly.
 *   - Root template is NOT a single `TemplateElement` (conditional, loop,
 *     fragment, null) → no synthesis. v1 punt — the root-element accessor
 *     model assumes a single mountable element.
 *
 * Per IR-04: this pass does NOT mutate any AST nodes. The Babel script
 * program stays untouched in the IR. Per-target `rewriteScript.ts` handles
 * the Identifier-side rewrite at clone-time.
 *
 * Per D-08 collected-not-thrown: never throws on user input.
 *
 * @experimental — shape may change before v1.0
 */
import * as t from '@babel/types';
import type {
  IRComponent,
  RefDecl,
  AttributeBinding,
  TemplateNode,
  TemplateElementIR,
} from '../types.js';

/**
 * Walk the given Babel Node (BlockStatement / Expression / Statement) and
 * return true if a free read of the `$el` Identifier is found.
 *
 * "Free read" = `t.isIdentifier(node) && node.name === '$el'` AND its parent
 * path is NOT a binding/declaration position. Mirrors the per-target Lit
 * gating in `packages/targets/lit/src/rewrite/rewriteScript.ts:234-242`.
 */
const VISITOR_KEYS = (t as unknown as { VISITOR_KEYS: Record<string, string[]> }).VISITOR_KEYS;

/**
 * Depth-first walk of `node` and everything under it, calling `visit(node,
 * parent)`; stops as soon as `visit` returns true and reports whether it did.
 *
 * A plain structural walk on purpose. Neither check below needs scope or
 * binding data, and `@babel/traverse` crawls every scope before visiting
 * anything — run once per top-level statement, per hook, per watcher and per
 * listener, that was ~5s of a 119s host build.
 */
function someNode(
  node: t.Node,
  parent: t.Node | null,
  visit: (node: t.Node, parent: t.Node | null) => boolean,
): boolean {
  if (visit(node, parent)) return true;
  const keys = VISITOR_KEYS[node.type];
  if (!keys) return false;
  for (const key of keys) {
    const child = (node as unknown as Record<string, unknown>)[key];
    if (Array.isArray(child)) {
      for (const c of child) {
        if (c && typeof (c as t.Node).type === 'string' && someNode(c as t.Node, node, visit)) {
          return true;
        }
      }
    } else if (child && typeof (child as t.Node).type === 'string') {
      if (someNode(child as t.Node, node, visit)) return true;
    }
  }
  return false;
}

function nodeContainsFreeEl(node: t.Node): boolean {
  if (!t.isStatement(node) && !t.isExpression(node)) return false;
  return someNode(node, null, (n, parent) => {
    if (!t.isIdentifier(n) || n.name !== '$el') return false;
    // A bare root expression used to be wrapped in an ExpressionStatement, so
    // an Identifier always had a parent; none of the exclusions below match
    // that wrapper, so a parentless `$el` is a free reference.
    if (!parent) return true;

    // Skip binding positions — these aren't reads of the value $el.
    // VariableDeclarator id position (`let $el = ...` — unusual but possible).
    if (t.isVariableDeclarator(parent) && parent.id === n) return false;
    // Property key of a non-computed MemberExpression (`x.$el` — different name).
    if (t.isMemberExpression(parent) && parent.property === n && !parent.computed) return false;
    // ObjectProperty key (non-computed) — `{ $el: ... }` is a property name.
    if (t.isObjectProperty(parent) && parent.key === n && !parent.computed) return false;
    // Function parameter binding (`($el) => ...`).
    if (t.isFunction(parent) && (parent.params as t.Node[]).includes(n)) return false;
    return true;
  });
}


/**
 * Phase 16 — detect a `$restoreFocus(...)` CallExpression anywhere reachable
 * from `node`. Svelte and Solid lower `$restoreFocus` to
 * `queueMicrotask(() => $el.querySelectorAll(sel)[idx]?.focus())`, where the
 * synthesised `$el` identifier flows through the per-target `rewriteScript`
 * Identifier handler (→ `$refs.__rozieRoot`). Without the matching
 * `__rozieRoot` RefDecl synthesised here, the lowering references a ref that
 * does not exist; this function lets `lowerRootElementRef` synthesise the ref
 * even when the user's source never explicitly mentions `$el`. Lit uses
 * `this.renderRoot` inline so it does not depend on `__rozieRoot`;
 * React/Vue/Angular lower to `void 0` so the question is moot — but the
 * detection is target-agnostic (one ref-synthesis pass covers all six).
 */
function nodeContainsRestoreFocusCall(node: t.Node): boolean {
  if (!t.isStatement(node) && !t.isExpression(node)) return false;
  return someNode(
    node,
    null,
    (n) => t.isCallExpression(n) && t.isIdentifier(n.callee) && n.callee.name === '$restoreFocus',
  );
}

/**
 * Scan every script/lifecycle/watcher/listener body in the IR for a free
 * `$el` read, OR a `$restoreFocus(...)` call (Phase 16 — the per-target
 * Svelte/Solid lowering synthesises a `$el` identifier that needs the
 * `__rozieRoot` ref to resolve). Listeners' `target` field (the "this listener
 * is bound to the root element" sentinel) is unrelated — `lowerListeners.ts`
 * already handles that. Here we only care about `$el` as a value Identifier
 * inside expressions and `$restoreFocus(...)` calls.
 */
function irHasScriptContextEl(ir: IRComponent): boolean {
  const triggers = (node: t.Node): boolean =>
    nodeContainsFreeEl(node) || nodeContainsRestoreFocusCall(node);

  // 1. Top-level script body.
  for (const stmt of ir.setupBody.scriptProgram.program.body) {
    if (triggers(stmt)) return true;
  }
  // 2. Lifecycle hooks — setup + cleanup bodies.
  for (const hook of ir.lifecycle) {
    if (triggers(hook.setup)) return true;
    if (hook.cleanup && triggers(hook.cleanup)) return true;
  }
  // 3. Watcher hooks — getter + callback bodies.
  for (const wh of ir.watchers) {
    if (triggers(wh.getter)) return true;
    if (triggers(wh.callback)) return true;
  }
  // 4. Listener bodies — `handler` and `when` (the value-position reads inside
  //    expressions, NOT the listener's `target` field which is a sentinel).
  for (const listener of ir.listeners) {
    if (triggers(listener.handler)) return true;
    if (listener.when && triggers(listener.when)) return true;
  }
  return false;
}

/**
 * Resolve the "effective" root element when `ir.template` is a TemplateFragment
 * (a common shape — leading/trailing whitespace text nodes around a single
 * structural element produce a fragment wrapper at lower time). Returns the
 * single TemplateElement child when:
 *   - ir.template is itself a TemplateElement (direct hit), OR
 *   - ir.template is a TemplateFragment whose children contain EXACTLY one
 *     TemplateElement and zero other structural nodes (text-only siblings
 *     are skipped as cosmetic whitespace).
 * Returns null otherwise — conditional, loop, multi-element fragment, etc.
 */
function resolveRootElement(node: TemplateNode | null): TemplateElementIR | null {
  if (!node) return null;
  if (node.type === 'TemplateElement') return node;
  if (node.type !== 'TemplateFragment') return null;

  let only: TemplateElementIR | null = null;
  for (const child of node.children) {
    if (child.type === 'TemplateStaticText') continue; // cosmetic whitespace
    // Portal-slot primitive (Spike 003) — portal slots are declared in the
    // template tree but NEVER render. They exist only to surface a
    // consumer-facing prop in the per-target slot-decl machinery. Skipping
    // them here lets a wrapper that uses `$el` AND a portal slot still
    // qualify as single-root, which is what lowerRootElementRef cares about
    // (does the template have exactly one mountable element?).
    if (child.type === 'TemplateSlotInvocation' && child.isPortal === true) continue;
    if (child.type === 'TemplateElement') {
      if (only !== null) return null; // multiple structural elements — not a single root
      only = child;
      continue;
    }
    // Any non-element/non-text structural sibling disqualifies — conditional,
    // loop, non-portal slot invocation, interpolation are not single-root shapes.
    return null;
  }
  return only;
}

/**
 * Mutate the IR in place to add a synthesised `__rozieRoot` RefDecl and a
 * matching `ref="__rozieRoot"` static AttributeBinding on the root template
 * element, IF AND ONLY IF:
 *   1. A free `$el` read is found in any script/lifecycle/watcher/listener body, AND
 *   2. The template resolves to a single root `TemplateElement` (directly OR
 *      wrapped in a TemplateFragment of whitespace + one element), AND
 *   3. The root element does NOT already have a `ref` attribute.
 *
 * Otherwise the IR is left untouched (v1 limitations documented in the
 * file-level comment).
 */
export function lowerRootElementRef(ir: IRComponent): void {
  // Gate 1 — only synthesise when $el is actually used in script context.
  if (!irHasScriptContextEl(ir)) return;

  // Gate 2 — root template must resolve to a single TemplateElement.
  // Multi-element fragments / conditional / loop roots are v1 limitations:
  // the root-element accessor model assumes a single mountable element.
  const rootEl = resolveRootElement(ir.template);
  if (!rootEl) return;

  // Gate 3 — bail if user already declared `ref="X"` on the root element.
  // v1 limitation: when user already declared ref=... on root, $el remains a
  // free identifier — workaround: use $refs.<userRefName> directly. The
  // alternative (synthesise __rozieRoot alongside the user-authored root ref)
  // produces two refs on the same element which neither Vue's templateRef nor
  // Lit's @query handles cleanly.
  const hasUserRootRef = rootEl.attributes.some(
    (attr) => attr.kind === 'static' && attr.name === 'ref',
  );
  if (hasUserRootRef) return;

  // Synthesise the RefDecl. Anchor sourceLoc to the root element so devtools
  // resolves __rozieRoot back to the template element that mounts it.
  const synthRef: RefDecl = {
    type: 'RefDecl',
    name: '__rozieRoot',
    elementTag: rootEl.tagName,
    sourceLoc: rootEl.sourceLoc,
  };
  ir.refs.push(synthRef);

  // Synthesise the matching `ref="__rozieRoot"` attribute on the root element.
  const synthAttr: AttributeBinding = {
    kind: 'static',
    name: 'ref',
    value: '__rozieRoot',
    sourceLoc: rootEl.sourceLoc,
  };
  rootEl.attributes.push(synthAttr);
}
