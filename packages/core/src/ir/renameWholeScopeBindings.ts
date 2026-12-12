/**
 * renameWholeScopeBindings — round 4c (C10).
 *
 * A whole-scope fill `<template #name="scope">` binds `scope` to the slot's params object. The
 * author picks the name, and it can equal an identifier an emitter generates inside the fill:
 * `#default="props"` with `{{ $props.label }}` emitted `(props) => … props.label` on React (the
 * scope captured the component prop read), and the same class hit Solid (`local`), Svelte and
 * Vue (bare prop / state names) and Angular (`label()`).
 *
 * This pass binds every whole-scope fill under a generated name (`<name>$$scope`) and rewrites
 * the fill's own references to the author's name to it, so the binding can never capture an
 * emitted identifier, on any target. It runs once on the lowered template, top-down, and is
 * scope-aware: a name rebound inside the fill (an r-for alias, a nested fill's params or
 * whole scope, an arrow / function parameter or local declaration inside an expression) is not
 * rewritten below that binding. Rewritten expressions are cloned first, so no parsed node is
 * mutated in place.
 *
 * @experimental — shape may change before v1.0
 */
import * as t from '@babel/types';
import type { Listener, SlotFillerDecl, TemplateNode } from './types.js';

/** The generated binding name for a whole-scope fill named `name`. */
export function wholeScopeBindingName(name: string): string {
  return `${name}$$scope`;
}

/** Names whose subtrees never hold a template expression the fill evaluates. */
const SKIP_KEYS = new Set(['sourceLoc', 'componentRef', 'paramTypes', 'deps', 'iterableDeps', 'producerEmits', 'producerProps']);

const TEMPLATE_NODE_TYPES = new Set([
  'TemplateElement',
  'TemplateConditional',
  'TemplateMatch',
  'TemplateLoop',
  'TemplateSlotInvocation',
  'TemplateFragment',
  'TemplateInterpolation',
  'TemplateStaticText',
]);

/** Name → the expression that replaces a reference to it. */
type Renames = ReadonlyMap<string, () => t.Expression>;

function without(map: Renames, names: Iterable<string>): Renames {
  let out: Map<string, () => t.Expression> | null = null;
  for (const n of names) {
    if (!map.has(n)) continue;
    out ??= new Map(map);
    out.delete(n);
  }
  return out ?? map;
}

/** Is `value` a template IR node (as opposed to a Babel node sharing a type name)? */
function isTemplateNode(value: Record<string, unknown>): boolean {
  if (!TEMPLATE_NODE_TYPES.has(value.type as string)) return false;
  // Babel's own `TemplateElement` (a template-literal quasi) carries `value`/`tail`.
  return value.type !== 'TemplateElement' || 'tagName' in value;
}

function isBabelNode(value: Record<string, unknown>): value is Record<string, unknown> & t.Node {
  return typeof value.type === 'string' && value.type in t.VISITOR_KEYS && !isTemplateNode(value);
}

/** Names a function-like node binds for its body: params, its own id, and local declarations. */
function functionBindings(fn: t.Function): string[] {
  const names: string[] = [];
  for (const p of fn.params) names.push(...Object.keys(t.getBindingIdentifiers(p)));
  if ((t.isFunctionExpression(fn) || t.isFunctionDeclaration(fn)) && fn.id) names.push(fn.id.name);
  const scan = (node: t.Node | null | undefined): void => {
    if (!node) return;
    if (t.isVariableDeclaration(node) || t.isFunctionDeclaration(node) || t.isClassDeclaration(node)) {
      names.push(...Object.keys(t.getBindingIdentifiers(node, false, true)));
    }
    if (t.isCatchClause(node) && node.param) names.push(...Object.keys(t.getBindingIdentifiers(node.param)));
    if (node !== fn && t.isFunction(node)) return;
    for (const key of t.VISITOR_KEYS[node.type] ?? []) {
      const child = (node as unknown as Record<string, unknown>)[key];
      if (Array.isArray(child)) for (const c of child) scan(c as t.Node);
      else if (child && typeof child === 'object') scan(child as t.Node);
    }
  };
  scan(fn.body);
  return names;
}

/** Does `node` reference (not just mention) any name in `renames`? */
function referencesAny(node: t.Node, renames: Renames): boolean {
  let found = false;
  visitExpression(node, null, null, renames, () => {
    found = true;
  });
  return found;
}

type Hit = (id: t.Identifier, parent: t.Node | null, replace: (n: t.Node) => void, write: boolean) => void;

/**
 * Walk a Babel subtree and call `hit(identifier, parent, replace, write)` for every identifier
 * that references a name in `renames` (scope-aware: inner functions rebinding the name hide it).
 * A write — an assignment or destructuring-assignment target (round 4e, E3), or an update's
 * argument — references the outer binding too, since any declaration of the name inside the
 * expression has already removed it from `renames`. `replace` swaps the identifier for another
 * node in its parent.
 */
function visitExpression(
  node: t.Node,
  parent: t.Node | null,
  grandparent: t.Node | null,
  renames: Renames,
  hit: Hit,
  replace: (n: t.Node) => void = () => {},
): void {
  if (renames.size === 0) return;
  if (t.isIdentifier(node)) {
    if (!renames.has(node.name)) return;
    if (parent === null) {
      hit(node, parent, replace, false);
    } else if (t.isReferenced(node, parent, grandparent ?? undefined)) {
      hit(node, parent, replace, t.isUpdateExpression(parent));
    } else if (t.isBinding(node, parent, grandparent ?? undefined)) {
      hit(node, parent, replace, true);
    }
    return;
  }
  // Type positions never reference a value; only an expression a TS wrapper holds does.
  if (node.type.startsWith('TS')) {
    const inner = (node as unknown as { expression?: t.Node }).expression;
    if (inner) {
      visitExpression(inner, node, parent, renames, hit, (n) => {
        (node as unknown as { expression: t.Node }).expression = n;
      });
    }
    return;
  }
  let inner = renames;
  if (t.isFunction(node)) inner = without(renames, functionBindings(node));
  const fields = node as unknown as Record<string, unknown>;
  for (const key of t.VISITOR_KEYS[node.type] ?? []) {
    if (key === 'typeAnnotation' || key === 'returnType' || key === 'typeParameters') continue;
    const child = fields[key];
    if (Array.isArray(child)) {
      child.forEach((c, i) => {
        if (c) visitExpression(c as t.Node, node, parent, inner, hit, (n) => (child[i] = n));
      });
    } else if (child && typeof child === 'object') {
      visitExpression(child as t.Node, node, parent, inner, hit, (n) => (fields[key] = n));
    }
  }
}

/** A clone of `node` with every reference to a name in `renames` replaced. */
function renamedClone(node: t.Node, renames: Renames): t.Node {
  let root = t.cloneNode(node, true, false);
  visitExpression(root, null, null, renames, (id, parent, replace, write) => {
    const replacement = renames.get(id.name)!();
    // Only an identifier can be written to (C8's `({})` cannot: such a write stays as authored).
    if (write && !t.isIdentifier(replacement)) return;
    // `{ scope }` shorthand: keep the key, replace the value (`{ scope: scope$$scope }`).
    if (parent && t.isObjectProperty(parent) && parent.shorthand && parent.value === id) {
      parent.shorthand = false;
      parent.value = replacement;
    } else if (parent === null) {
      root = replacement;
    } else {
      replace(replacement);
    }
  });
  return root;
}

/** Rewrite every Babel expression held (at any depth) by a non-template IR value. */
function renameInValue(holder: Record<string, unknown>, key: string, renames: Renames): void {
  if (renames.size === 0) return;
  const value = holder[key];
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) renameInValue(value as unknown as Record<string, unknown>, String(i), renames);
    return;
  }
  const obj = value as Record<string, unknown>;
  if (isTemplateNode(obj)) return; // walked structurally by `walkNode`
  if (isBabelNode(obj)) {
    if (referencesAny(obj, renames)) holder[key] = renamedClone(obj, renames);
    return;
  }
  for (const k of Object.keys(obj)) {
    if (SKIP_KEYS.has(k)) continue;
    renameInValue(obj, k, renames);
  }
}

/**
 * A component element keeps its lowered `children` AND its `slotFillers`, whose bodies are the
 * same node objects. Fillers are walked first (with their own bindings) and every node is
 * walked once, so the `children` path cannot rewrite a fill body with the outer bindings.
 */
type Seen = WeakSet<TemplateNode>;

function walkFiller(filler: SlotFillerDecl, outer: Renames, seen: Seen, bindWholeScope: boolean): void {
  const holder = filler as unknown as Record<string, unknown>;
  // The dynamic slot name is evaluated outside the fill, in the outer scope.
  if (filler.dynamicNameExpr) renameInValue(holder, 'dynamicNameExpr', outer);
  const own = filler.params.map((p) => p.bindAs ?? p.name);
  if (filler.scopeAs !== undefined) own.push(filler.scopeAs);
  let inner = without(outer, own);
  if (bindWholeScope && filler.scopeAs !== undefined) {
    const generated = wholeScopeBindingName(filler.scopeAs);
    inner = new Map(inner).set(filler.scopeAs, () => t.identifier(generated));
    filler.scopeAs = generated;
  }
  for (const child of filler.body) walkNode(child, inner, seen, bindWholeScope);
}

function walkNode(node: TemplateNode, renames: Renames, seen: Seen, bindWholeScope: boolean): void {
  if (seen.has(node)) return;
  seen.add(node);
  const holder = node as unknown as Record<string, unknown>;
  switch (node.type) {
    case 'TemplateLoop': {
      renameInValue(holder, 'iterableExpression', renames);
      const inner = without(renames, [node.itemAlias, ...(node.indexAlias ? [node.indexAlias] : [])]);
      renameInValue(holder, 'keyExpression', inner);
      for (const child of node.body) walkNode(child, inner, seen, bindWholeScope);
      return;
    }
    case 'TemplateElement': {
      for (const key of Object.keys(holder)) {
        if (key === 'children' || key === 'slotFillers' || SKIP_KEYS.has(key)) continue;
        renameInValue(holder, key, renames);
      }
      for (const filler of node.slotFillers ?? []) walkFiller(filler, renames, seen, bindWholeScope);
      for (const child of node.children) walkNode(child, renames, seen, bindWholeScope);
      return;
    }
    case 'TemplateConditional':
      for (const branch of node.branches) {
        renameInValue(branch as unknown as Record<string, unknown>, 'test', renames);
        for (const child of branch.body) walkNode(child, renames, seen, bindWholeScope);
      }
      return;
    case 'TemplateMatch':
      for (const key of Object.keys(holder)) {
        if (key === 'branches' || key === 'hostElement' || SKIP_KEYS.has(key)) continue;
        renameInValue(holder, key, renames);
      }
      for (const branch of node.branches) {
        const b = branch as unknown as Record<string, unknown>;
        for (const key of Object.keys(b)) if (key !== 'body' && !SKIP_KEYS.has(key)) renameInValue(b, key, renames);
        for (const child of branch.body) walkNode(child, renames, seen, bindWholeScope);
      }
      if (node.hostElement) walkNode(node.hostElement, renames, seen, bindWholeScope);
      return;
    case 'TemplateFragment':
      for (const child of node.children) walkNode(child, renames, seen, bindWholeScope);
      return;
    case 'TemplateSlotInvocation':
      for (const key of Object.keys(holder)) {
        if (key === 'fallback' || SKIP_KEYS.has(key)) continue;
        renameInValue(holder, key, renames);
      }
      for (const child of node.fallback) walkNode(child, renames, seen, bindWholeScope);
      return;
    case 'TemplateInterpolation':
      renameInValue(holder, 'expression', renames);
      return;
    default:
      return;
  }
}

/** Bind every whole-scope fill in `template` under its generated name (mutates the IR). */
export function renameWholeScopeBindings(template: TemplateNode | null): void {
  if (template === null) return;
  walkNode(template, new Map(), new WeakSet(), true);
}

/**
 * Round 4e (E1) — rewrite the template's and the `<listeners>` block's references to renamed
 * `<script>` bindings (old name → new name), scope-aware like the pass above: an r-for alias, a
 * fill's params or whole scope, or a binding inside an expression that rebinds an old name keeps
 * it below that binding. Mutates the IR; rewritten expressions are cloned first.
 */
export function renameTemplateReferences(
  component: { template: TemplateNode | null; listeners: Listener[] },
  renames: ReadonlyMap<string, string>,
): void {
  if (renames.size === 0) return;
  const map: Renames = new Map([...renames].map(([from, to]) => [from, () => t.identifier(to)]));
  if (component.template) walkNode(component.template, map, new WeakSet(), false);
  // Template `@event` listeners are walked with their element above; the block's own entries
  // (`when`, `handler`, modifier args) are evaluated at component scope.
  for (const listener of component.listeners) {
    if (listener.source !== 'listeners-block') continue;
    const holder = listener as unknown as Record<string, unknown>;
    for (const key of Object.keys(holder)) if (!SKIP_KEYS.has(key)) renameInValue(holder, key, map);
  }
}

/**
 * Round 4c (C8) — a whole-scope fill of a producer slot that declares no params: the producer
 * passes nothing, so the scope is `{}`. The fill drops its binding (every target then emits the
 * no-param shape: React raw children, Lit light-DOM projection, Angular no `let-`) and each of
 * its references to the scope becomes `({})`. Called by `threadParamTypes` once the producer
 * slot is known.
 */
export function inlineEmptyWholeScope(filler: SlotFillerDecl): void {
  if (filler.scopeAs === undefined) return;
  // Parenthesised (round 4e, E2): a bare `{}` opening an inline-statement handler
  // (`n.onClose?.()` → `{ {}.onClose?.(); }`) is read as a block, a SyntaxError.
  const renames: Renames = new Map([[filler.scopeAs, () => t.parenthesizedExpression(t.objectExpression([]))]]);
  delete filler.scopeAs;
  const seen: Seen = new WeakSet();
  for (const child of filler.body) walkNode(child, renames, seen, false);
}
