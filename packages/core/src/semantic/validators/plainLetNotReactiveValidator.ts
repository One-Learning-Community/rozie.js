/**
 * ROZ162 — a plain top-level `let` that the template reads, written from a nested function.
 *
 * A plain script variable is NOT reactive state on any target. Writing it never re-renders the
 * view: React keeps it in a `useRef`, Vue / Svelte / Solid keep a plain variable, Lit and Angular a
 * plain class field. Angular under zone.js happened to look reactive, because ANY task that ran in
 * the zone (a timer, a listener) triggered a change-detection pass; since engine work from
 * `$onMount` / `$watch` runs outside the zone (quick 261207-aqa) that accident is gone, and the
 * other five targets never had it. The author's real intent ("the view should show this") needs
 * `<data>` and `$data.x`, which is reactive on all six. This warns, once per variable, in core, so
 * every target reports the same thing.
 *
 * ── FIRES when ALL of these hold ─────────────────────────────────────────────
 *   1. the variable is a top-level `let` (`let msg = 'a'`) in `<script>`;
 *   2. the `<template>` READS it in a render position, directly or through a top-level helper
 *      function, transitively: an interpolation, a `:binding`, r-if / r-show / r-text / r-html, an
 *      r-for iterable, or a `{{ }}` inside a static attribute;
 *   3. it is WRITTEN (`x = …`, `x += …`, `x++`) from inside a function: a lifecycle hook, a
 *      `$watch` callback, a `<listeners>` handler, a helper, any nested closure.
 *
 * ── STAYS SILENT ─────────────────────────────────────────────────────────────
 *   - a variable the template never reads (an engine handle, a flag, a cache);
 *   - a write that only happens in synchronous top-level setup (`let ctx = null; ctx = injected`);
 *   - a read only inside an `@event` handler (it does not render);
 *   - a name the template shadows with an r-for alias or a slot parameter;
 *   - `$data` / `$props` / `$computed`, which are reactive.
 *
 * Helper reachability is one cheap call-graph walk over top-level function declarations and
 * `const f = (…) => …` / `$computed(fn)` / `$memo(fn, key)` bindings. It is conservative: a helper
 * reached only through something it cannot resolve is not followed.
 *
 * Severity is `warning`. Template expression text is re-parsed with `@babel/parser` inside a
 * try/catch (the parser layer already diagnosed malformed text; this never throws).
 *
 * @experimental — shape may change before v1.0
 */
import * as t from '@babel/types';
import _traverse from '@babel/traverse';
import type { NodePath, Scope } from '@babel/traverse';
import { parseExpression } from '@babel/parser';
import type { RozieAST, SourceLoc } from '../../ast/types.js';
import type {
  TemplateElement,
  TemplateNode,
  TemplateAttr,
} from '../../ast/blocks/TemplateAST.js';
import type { Diagnostic } from '../../diagnostics/Diagnostic.js';
import { RozieErrorCode } from '../../diagnostics/codes.js';

type TraverseFn = typeof import('@babel/traverse').default;
const traverse: TraverseFn =
  typeof _traverse === 'function'
    ? _traverse
    : (_traverse as unknown as { default: TraverseFn }).default;

/** Callees whose callback is a lifecycle / reaction: used only to name the write's context. */
const CONTEXT_CALLEES: Record<string, string> = {
  $onMount: '$onMount',
  $onUnmount: '$onUnmount',
  $onUpdate: '$onUpdate',
  $watch: '$watch',
};

/** Directive attributes whose value is evaluated while rendering. */
const RENDER_DIRECTIVES = new Set(['if', 'else-if', 'show', 'text', 'html']);

interface WriteSite {
  loc: SourceLoc;
  context: string;
  /** The top-level helper function the write sits in, or null (a hook callback, a listener, …). */
  inHelper: string | null;
}

function loc(node: t.Node, base = 0): SourceLoc {
  return { start: (node.start ?? 0) + base, end: (node.end ?? 0) + base };
}

/** Names bound by a parameter / destructuring pattern text (`{ item, index }`, `row`). */
function namesInPattern(text: string): string[] {
  try {
    const expr = parseExpression(`(${text}) => 0`, { sourceType: 'module', plugins: ['typescript'] });
    if (!t.isArrowFunctionExpression(expr)) return [];
    const out: string[] = [];
    const visit = (n: t.Node | null | undefined): void => {
      if (!n) return;
      if (t.isIdentifier(n)) out.push(n.name);
      else if (t.isObjectPattern(n)) n.properties.forEach((p) => visit(t.isRestElement(p) ? p.argument : (p as t.ObjectProperty).value));
      else if (t.isArrayPattern(n)) n.elements.forEach(visit);
      else if (t.isAssignmentPattern(n)) visit(n.left);
      else if (t.isRestElement(n)) visit(n.argument);
    };
    expr.params.forEach(visit);
    return out;
  } catch {
    return [];
  }
}

/** Names an `r-for="(row, i) in items"` LHS introduces. */
function rForAliases(value: string): string[] {
  const m = /\s+(?:in|of)\s+/.exec(value);
  if (!m || m.index === undefined) return [];
  const lhs = value.slice(0, m.index).trim().replace(/^\(|\)$/g, '');
  return lhs
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[A-Za-z_$][\w$]*$/.test(s));
}

interface TemplateScan {
  /** Free identifier names read in render positions. */
  reads: Set<string>;
  /** The subset of `reads` that is only ever used as a VALUE (`:handler="fn"`), never called. */
  valueOnly: Set<string>;
}

function scanTemplate(ast: RozieAST): TemplateScan {
  const reads = new Set<string>();
  const called = new Set<string>();
  const locals = new Set<string>();

  // Pass 1: names the template introduces itself (r-for aliases, slot-fill params). Collected from
  // the WHOLE template and excluded everywhere: conservative (silence beats a false positive).
  const collectLocals = (node: TemplateNode): void => {
    if (node.type !== 'TemplateElement') return;
    for (const a of node.attributes) {
      if (a.kind === 'directive' && a.name === 'for' && a.value) rForAliases(a.value).forEach((n) => locals.add(n));
      if (a.rawName.startsWith('#') && a.value) namesInPattern(a.value).forEach((n) => locals.add(n));
    }
    node.children.forEach(collectLocals);
  };
  ast.template?.children.forEach(collectLocals);

  const addFree = (text: string): void => {
    let expr: t.Expression;
    try {
      expr = parseExpression(text, { sourceType: 'module', plugins: ['typescript'] });
    } catch {
      return;
    }
    const file = t.file(t.program([t.expressionStatement(expr)]));
    try {
      traverse(file, {
        ReferencedIdentifier(path) {
          const name = (path.node as t.Identifier).name;
          if (path.scope.getBinding(name) || locals.has(name)) return;
          reads.add(name);
          if (path.parentPath?.isCallExpression({ callee: path.node })) called.add(name);
        },
      });
    } catch {
      /* never throws */
    }
  };

  const visitAttr = (a: TemplateAttr): void => {
    if (a.value === null) return;
    if (a.kind === 'event') return; // handlers run on events: they do not render
    if (a.kind === 'static') {
      // `{{ }}` interpolations inside a plain attribute value are render positions
      for (const m of a.value.matchAll(/\{\{([\s\S]*?)\}\}/g)) addFree(m[1]!);
      return;
    }
    if (a.kind === 'binding') {
      addFree(a.value);
      return;
    }
    if (a.kind === 'directive') {
      if (a.name === 'for') {
        const m = /\s+(?:in|of)\s+/.exec(a.value);
        if (m && m.index !== undefined) addFree(a.value.slice(m.index + m[0].length));
        return;
      }
      if (RENDER_DIRECTIVES.has(a.name)) addFree(a.value);
    }
  };

  const visit = (node: TemplateNode): void => {
    if (node.type === 'TemplateInterpolation') {
      addFree(node.rawExpr);
      return;
    }
    if (node.type !== 'TemplateElement') return;
    (node as TemplateElement).attributes.forEach(visitAttr);
    node.children.forEach(visit);
  };
  ast.template?.children.forEach(visit);
  return { reads, valueOnly: new Set([...reads].filter((n) => !called.has(n))) };
}

/** The function-ish initialiser a top-level `const f = …` binding runs on demand, if any. */
function helperBody(init: t.Node | null | undefined): t.Node | null {
  if (!init) return null;
  if (t.isArrowFunctionExpression(init) || t.isFunctionExpression(init)) return init;
  // `$computed(fn)` / `$memo(fn, key)`: the callbacks run on demand
  if (t.isCallExpression(init) && t.isIdentifier(init.callee) && (init.callee.name === '$computed' || init.callee.name === '$memo')) {
    return init;
  }
  return null;
}

export function runPlainLetNotReactiveValidator(ast: RozieAST, diagnostics: Diagnostic[]): void {
  if (!ast.script || !ast.template) return;
  try {
    const program = ast.script.program;
    // 1. top-level `let` names
    const letNames = new Set<string>();
    for (const stmt of program.program.body) {
      if (t.isVariableDeclaration(stmt) && stmt.kind === 'let') {
        for (const d of stmt.declarations) if (t.isIdentifier(d.id)) letNames.add(d.id.name);
      }
    }
    if (letNames.size === 0) return;

    // 2. template reads
    const { reads, valueOnly } = scanTemplate(ast);
    if (reads.size === 0) return;

    // 3. writes inside functions + the top-level helper call graph, in one scope-aware walk
    const writes = new Map<string, WriteSite[]>();
    const helperRefs = new Map<string, Set<string>>();
    let programScope: Scope | null = null;

    const isProgramBinding = (scope: Scope, name: string): boolean => {
      const b = scope.getBinding(name);
      return b !== undefined && programScope !== null && b.scope === programScope;
    };

    const contextOf = (path: NodePath): string => {
      let label = 'a nested function';
      let cur: NodePath | null = path;
      while (cur) {
        if (cur.isCallExpression()) {
          const callee = cur.node.callee;
          if (t.isIdentifier(callee) && CONTEXT_CALLEES[callee.name]) label = CONTEXT_CALLEES[callee.name]!;
        }
        cur = cur.parentPath;
      }
      return label;
    };

    /** The name of the top-level helper (function declaration / `const f = fn`) enclosing `path`. */
    const helperOf = (path: NodePath): string | null => {
      const stmt = path.findParent((p) => p.parentPath?.isProgram() === true);
      const node = stmt?.node;
      if (!node) return null;
      if (t.isFunctionDeclaration(node) && node.id) return node.id.name;
      if (t.isVariableDeclaration(node)) {
        for (const d of node.declarations) {
          if (t.isIdentifier(d.id) && helperBody(d.init) !== null) return d.id.name;
        }
      }
      return null;
    };

    const addWrite = (name: string, site: WriteSite): void => {
      const list = writes.get(name) ?? [];
      list.push(site);
      writes.set(name, list);
    };

    const noteWrite = (path: NodePath, name: string, node: t.Node): void => {
      if (!letNames.has(name)) return;
      if (!isProgramBinding(path.scope, name)) return;
      if (!path.getFunctionParent()) return; // synchronous top-level setup: exempt
      addWrite(name, { loc: loc(node), context: contextOf(path), inHelper: helperOf(path) });
    };

    traverse(program, {
      Program(p) {
        programScope = p.scope;
      },
      AssignmentExpression(path) {
        const left = path.node.left;
        if (t.isIdentifier(left)) noteWrite(path, left.name, path.node);
      },
      UpdateExpression(path) {
        const arg = path.node.argument;
        if (t.isIdentifier(arg)) noteWrite(path, arg.name, path.node);
      },
    });

    // <listeners> handlers are Babel expressions already; their writes are nested-function writes.
    for (const entry of ast.listeners?.entries ?? []) {
      try {
        const wrapper = t.file(t.program([t.expressionStatement(t.cloneNode(entry.value, true, false))]));
        traverse(wrapper, {
          AssignmentExpression(path) {
            const left = path.node.left;
            if (t.isIdentifier(left) && letNames.has(left.name) && !path.scope.getBinding(left.name)) {
              addWrite(left.name, { loc: loc(path.node), context: '<listeners>', inHelper: null });
            }
          },
          UpdateExpression(path) {
            const arg = path.node.argument;
            if (t.isIdentifier(arg) && letNames.has(arg.name) && !path.scope.getBinding(arg.name)) {
              addWrite(arg.name, { loc: loc(path.node), context: '<listeners>', inHelper: null });
            }
          },
        });
      } catch {
        /* never throws */
      }
    }
    if (writes.size === 0) return;

    // 4. helper call graph over top-level bindings
    const body = program.program.body;
    const collectRefs = (node: t.Node, into: Set<string>): void => {
      const file = t.file(t.program([t.expressionStatement(t.cloneNode(node as t.Expression, true, false))]));
      try {
        traverse(file, {
          ReferencedIdentifier(path) {
            const name = (path.node as t.Identifier).name;
            if (!path.scope.getBinding(name)) into.add(name);
          },
        });
      } catch {
        /* never throws */
      }
    };
    for (const stmt of body) {
      if (t.isFunctionDeclaration(stmt) && stmt.id) {
        const refs = new Set<string>();
        collectRefs(t.functionExpression(null, stmt.params, stmt.body, stmt.generator, stmt.async), refs);
        helperRefs.set(stmt.id.name, refs);
      } else if (t.isVariableDeclaration(stmt)) {
        for (const d of stmt.declarations) {
          if (!t.isIdentifier(d.id)) continue;
          const fn = helperBody(d.init);
          if (!fn) continue;
          const refs = new Set<string>();
          collectRefs(fn, refs);
          helperRefs.set(d.id.name, refs);
        }
      }
    }

    // A helper that also reads reactive state (`$data` / `$props` / `$model` / `$slots`, or a
    // top-level `$computed` / `$memo`) re-renders when THAT changes; a plain `let` it consults is a
    // handle, not the thing driving the view. Such a path is not followed (conservative).
    const reactiveNames = new Set<string>();
    for (const stmt of body) {
      if (t.isVariableDeclaration(stmt)) {
        for (const d of stmt.declarations) {
          if (t.isIdentifier(d.id) && t.isCallExpression(d.init) && t.isIdentifier(d.init.callee) && (d.init.callee.name === '$computed' || d.init.callee.name === '$memo')) {
            reactiveNames.add(d.id.name);
          }
        }
      }
    }
    const reactiveSigils = new Set(['$data', '$props', '$model', '$slots']);
    const readsReactive = (name: string): boolean => {
      const refs = helperRefs.get(name);
      if (!refs) return false;
      for (const r of refs) if (reactiveSigils.has(r) || reactiveNames.has(r)) return true;
      return false;
    };

    // 5. reachability from the template's reads through helpers, remembering the first path found
    const reach = new Set<string>();
    const parent = new Map<string, string>(); // reached name -> the name it was reached from
    // a function referenced only as a value (`:onPick="fn"`) is not evaluated while rendering
    const seeds = [...reads].filter((n) => !(valueOnly.has(n) && helperRefs.has(n)));
    const queue: string[] = [...seeds];
    for (const r of seeds) reach.add(r);
    while (queue.length > 0) {
      const name = queue.shift()!;
      if (readsReactive(name)) continue;
      for (const ref of helperRefs.get(name) ?? []) {
        if (reach.has(ref)) continue;
        reach.add(ref);
        parent.set(ref, name);
        queue.push(ref);
      }
    }
    /** `a() → b()`: the helpers between the template's read and `name` (empty when read directly). */
    const chainTo = (name: string): string[] => {
      const out: string[] = [];
      let cur = parent.get(name);
      while (cur !== undefined) {
        out.unshift(cur);
        cur = parent.get(cur);
      }
      return out;
    };

    // 6. report once per variable
    for (const [name, sites] of writes) {
      if (!reach.has(name)) continue;
      // A write made by a helper the template itself calls while rendering (a memo / guard the
      // render path maintains) needs no re-render. Only writes from outside the render path count.
      const site = sites.find((w) => w.inHelper === null || !reach.has(w.inHelper));
      if (!site) continue;
      const chain = seeds.includes(name) ? [] : chainTo(name);
      const how = chain.length > 0 ? ` (through ${chain.map((c) => `${c}()`).join(' → ')})` : '';
      diagnostics.push({
        code: RozieErrorCode.PLAIN_LET_NOT_REACTIVE,
        severity: 'warning',
        message: `'${name}' is a plain \`let\`, not reactive state: the template reads it${how} and it is written from ${site.context}, but a plain script variable does not re-render the view on any target (React, Vue, Svelte, Solid, Lit or Angular). Declare it in <data> and write $data.${name}.`,
        loc: site.loc,
        hint: `Move '${name}' into <data> ({ ${name}: … }) and read/write $data.${name}; <data> is reactive on all six targets. Keep a plain \`let\` only for values the template never reads (an engine handle, a flag).`,
      });
    }
  } catch {
    // Never propagate (D-08): a validator crash must not fail a compile.
  }
}
