/**
 * emitSlotInvocation — Solid target (P2 complete implementation).
 *
 * Lowers a TemplateSlotInvocationIR to a JSX expression per D-133 patterns:
 *
 * | Pattern                       | JSX form                                            |
 * |-------------------------------|-----------------------------------------------------|
 * | Default, no params            | `{resolved()}` (children() accessor per D-131)      |
 * | Default with params           | `{resolved?.({ param })}` (rare; treated as named)  |
 * | Named, no params              | `{_props.headerSlot}` (direct JSX.Element access)   |
 * | Named with params             | `{_props.triggerSlot?.({ open: open() })}`          |
 * | Named with fallback           | `{_props.headerSlot ?? <fallback>}`                 |
 *
 * Slot field name convention: slot `trigger` → `triggerSlot`, slot `header` → `headerSlot`.
 *
 * NOTE: For the default slot, shell.ts declares `const resolved = children(() => local.children)`
 * and the body uses `{resolved()}`. This module emits that accessor reference.
 *
 * Phase 07.2 Plan 05 — slot re-projection (R6 / D-06):
 *
 *   When `node.context === 'fill-body'` (sticky-downward flag set by the
 *   lowerer in Plan 07.2-01 for any <slot> nested inside a SlotFillerDecl.body),
 *   this emitter requires NO branch. The producer-side `{_props.<X>Slot}` /
 *   `{_props.<X>Slot?.(ctx)}` shape IS the correct re-projection shape
 *   because `_props` refers to the wrapper's OWN props scope. When a wrapper
 *   re-projects its consumer's `title` slot into Inner's `header` slot via
 *   `<Inner><template #header><slot name="title"/></template></Inner>`,
 *   the emitted Solid reads `{_props.titleSlot ?? "default title"}` — the
 *   wrapper's OWN titleSlot prop, which is its incoming slot from its
 *   consumer.
 *
 *   D-07 wrapper-only-params semantics are honored by construction: the emit
 *   references ONLY `_props.titleSlot`, never the enclosing fill body's
 *   scoped params.
 *
 *   No parent-chain walking is needed (D-SM-01 anti-pattern avoided).
 *
 * @experimental — shape may change before v1.0
 */
import type { IRComponent, SlotDecl, TemplateSlotInvocationIR } from '@rozie/core';
import { slotFieldName } from './emitSlotDecl.js';
import { escapeSingleQuotedKey } from '../../../../core/src/codegen/escapeSingleQuotedKey.js';
import { isSlotNameIdentifier } from '../../../../core/src/codegen/slotNameIdentifier.js';
import { rewriteTemplateExpression } from '../rewrite/rewriteTemplateExpression.js';
import type { NarrowedReads, ScopeAccessorParams } from '../rewrite/rewriteTemplateExpression.js';
import type { EmitNodeCtx } from './emitTemplateNode.js';
// Late-import to avoid circular reference; both modules initialize independently.
import * as _emitTemplateNodeModule from './emitTemplateNode.js';
import { jsxTextAsString } from '../../../../core/src/emit/jsxBoundaryWhitespace.js';

/**
 * Escape a single-quoted string-literal key body: backslash first (so a
 * backslash inserted by the quote-escape step is not itself re-escaped),
 * then single quotes. Mirrors Vue's/React's refineSlotTypes.ts escape helper
 * (Phase 79 Plans 03/04) so every target's record-key emission escapes the
 * same way (T-79-07).
 */
function findSlotDecl(name: string, ir: IRComponent): SlotDecl | null {
  for (const s of ir.slots) {
    if (s.name === name) return s;
  }
  return null;
}

/**
 * Build the param-object literal text from invocation args.
 *   args = [{name:'open', expression: <ID('open')>}]  → `{ get open() { return open(); } }`
 * Shorthand collapse: when arg.name === renderedExpression, emit `{ open }` form.
 *
 * F-03 — WHY COMPUTED VALUES ARE GETTERS AND NOT PLAIN PROPERTIES.
 * This object is constructed INSIDE the JSX insert that invokes the slot:
 *   {(_props.anchorSlot ?? _props.slots?.['anchor'])?.({ … })}
 * In Solid, a JSX insert subscribes to every signal read while it evaluates. Emitting
 * `{ open: open() }` therefore made the INSERT itself depend on `open()`, so each toggle
 * re-ran it, re-invoked the consumer's slot function, and REPLACED the rendered subtree.
 * Observed consequence: opening the data-table column menu tore the just-focused
 * `.rdt-col-menu-trigger` out of the DOM, making the documented "Escape returns focus to
 * the trigger" guarantee FALSE on Solid — while the same guarantee held on the other five.
 * (This was mis-filed for weeks as a Playwright limitation on the strength of a
 * monkey-patched `HTMLElement.prototype.focus` that "never fired" — non-probative, since
 * native focus-on-mousedown is a browser default action, not a call to that method.)
 *
 * A getter defers the read to whenever the CONSUMER touches the property, which happens in
 * the consumer's own reactive scope — so the value stays fully reactive for them while the
 * insert no longer subscribes. This is Solid's own convention for passing reactive props.
 *
 * Bare-identifier shorthand is deliberately left as-is: `{ toggle }` passes a function
 * reference and reading an identifier is not a signal read, so wrapping it would add noise
 * without changing behaviour.
 */
/** Literals that provably cannot read a signal: numbers, quoted strings, and the four
 *  keyword atoms. Deliberately conservative — anything else gets a getter. */
const IS_JS_LITERAL = /^(-?\d+(?:\.\d+)?|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\$]|\\.)*`|true|false|null|undefined)$/;

/** Function-valued expressions: creating a closure never reads a signal, so these are safe
 *  to pass eagerly (and must be, to keep a stable identity across property accesses). */
const IS_FUNCTION_VALUE = /^(async\s+)?(function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/;

function buildParamObj(
  args: TemplateSlotInvocationIR['args'],
  ir: IRComponent,
  invokeAccessors?: ReadonlySet<string> | undefined,
  loopValueBindings?: ReadonlySet<string> | undefined,
  scopeAccessorParams?: ScopeAccessorParams | undefined,
  narrowedReads?: NarrowedReads | undefined,
): string {
  if (args.length === 0) return '{}';
  const parts = args.map((a) => {
    const code = rewriteTemplateExpression(a.expression, ir, {
      invokeAccessors,
      loopValueBindings,
      scopeAccessorParams,
      narrowedReads,
    });
    if (code === a.name) return a.name;
    // A literal cannot read a signal, so a getter would be pure noise. Neither can CREATING a
    // function: an arrow's body is deferred, so `() => toggle(item().id)` reads nothing at
    // construction — and wrapping it would hand the consumer a NEW function identity on every
    // property access, which is a behaviour change for no benefit. Keeping both plain holds the
    // library-wide diff to the shapes that actually needed changing.
    if (IS_JS_LITERAL.test(code) || IS_FUNCTION_VALUE.test(code)) return `${a.name}: ${code}`;
    // F-03: lazy, so constructing this object does not subscribe the JSX insert.
    return `get ${a.name}() { return ${code}; }`;
  });
  return `{ ${parts.join(', ')} }`;
}

/**
 * Render the invocation-site fallback children (inline <slot>children</slot>)
 * as a JSX expression. Returns 'null' when no meaningful children.
 */
function renderInvocationFallback(
  fallback: TemplateSlotInvocationIR['fallback'],
  ctx: EmitNodeCtx,
): string {
  const realChildren = fallback.filter(
    // Gate A: only whitespace core marked `formatting` (renders nothing under Vue's rules) is
    // dropped; a ' ' between two fallback children (`<b>a</b> <i>b</i>`) renders.
    (c) => !(c.type === 'TemplateStaticText' && c.formatting),
  );
  if (realChildren.length === 0) return 'null';
  const emitNodeFn = _emitTemplateNodeModule.emitNode;
  const parts = realChildren.map((child) => emitNodeFn(child, ctx));
  if (parts.length === 1) {
    const single = parts[0]!;
    if (single.startsWith('{') && single.endsWith('}') && single.length > 2) {
      return single.slice(1, -1);
    }
    const trimmed = single.trim();
    if (realChildren[0]!.type === 'TemplateStaticText' && !trimmed.startsWith('<')) {
      // Gate A: core already condensed this text (Vue's rule keeps one edge space). B7: stringify
      // the template text itself, decoded, not its JSX-text spelling (`&nbsp;` is not decoded in a
      // JS string).
      return jsxTextAsString((realChildren[0] as { text: string }).text);
    }
    return single;
  }
  return `<>${parts.join('')}</>`;
}

export function emitSlotInvocation(node: TemplateSlotInvocationIR, ctx: EmitNodeCtx): string {
  // Portal-slot primitive (Spike 003) — skip template emit. Portal slots are
  // render()ed into foreign engine containers from script via `$portals.<name>(...)`.
  if (node.isPortal) return '';
  const slotName = node.slotName;
  const slot = findSlotDecl(slotName, ctx.ir);
  const invocationFallback = renderInvocationFallback(node.fallback, ctx);
  const hasInvocationFallback = invocationFallback !== 'null';

  // Default slot: use the children() accessor declared by shell.ts (D-131).
  //
  // SCOPED-PARAMS CARVE-OUT: when the default-slot SlotDecl declares params
  // (e.g. `<slot :item="item" :index="index" />` in the producer template),
  // the consumer's children IS a function — `children={({ item }) => …}`.
  // Solid's `children()` helper resolves accessor functions but does NOT pass
  // arguments to a function-typed child, so `{resolved()}` would invoke the
  // consumer's fn with `undefined` and trigger
  // `Cannot destructure property 'item' of 'undefined'` at runtime.
  //
  // Switch to invoking the raw children prop directly with the scope obj,
  // mirroring how named-with-params slots emit below.
  if (slotName === '') {
    // Phase 79 Plan 10 (R3/D-09) — a producer `<slot :name="expr">` whose
    // bound name does NOT constant-fold keeps `slotName === ''` (the
    // default-slot sentinel — lowerTemplate.ts / lowerSlots.ts's documented
    // Assumption A1) but is NOT the genuine default slot. It must route
    // through the `slots` record keyed on its OWN runtime expression,
    // BEFORE falling into the `resolved()`/`local.children` default-slot
    // machinery below (which has no concept of a record lookup at all — a
    // dynamic-name producer slot must never reach it). Drop straight to the
    // record form with no `??` merge and no static field operand, mirroring
    // the non-identifier record-only branch below.
    //
    // The KEY source is the INVOCATION node's own `dynamicNameExpr` (not a
    // by-name SlotDecl lookup) — a producer may declare more than one
    // runtime-named slot, and every one of them shares the identical ''
    // sentinel, so resolving the key via `findSlotDecl('')` would risk
    // sourcing the WRONG slot's expression. `node.args` (not `slot.params`)
    // is the params source for the same reason — it is always scoped to
    // THIS invocation, never to whichever '' decl `findSlotDecl` happened to
    // match first.
    if (node.dynamicNameExpr !== undefined) {
      const dynKeyExpr = rewriteTemplateExpression(node.dynamicNameExpr, ctx.ir, {
        invokeAccessors: ctx.invokeAccessors,
        loopValueBindings: ctx.loopValueBindings,
        scopeAccessorParams: ctx.scopeAccessorParams,
        narrowedReads: ctx.narrowedReads,
      });
      const dynFieldRef = `_props.slots?.[${dynKeyExpr}]`;
      if (node.args.length > 0) {
        const paramObj = buildParamObj(
          node.args,
          ctx.ir,
          ctx.invokeAccessors,
          ctx.loopValueBindings,
          ctx.scopeAccessorParams,
          ctx.narrowedReads,
        );
        if (hasInvocationFallback) {
          return `{${dynFieldRef}?.(${paramObj}) ?? ${invocationFallback}}`;
        }
        return `{${dynFieldRef}?.(${paramObj})}`;
      }
      if (hasInvocationFallback) {
        return `{${dynFieldRef}?.() ?? ${invocationFallback}}`;
      }
      return `{${dynFieldRef}?.()}`;
    }
    const slotHasParams = slot ? slot.params.length > 0 : false;
    if (slotHasParams) {
      const paramObj = buildParamObj(node.args, ctx.ir, ctx.invokeAccessors, ctx.loopValueBindings, ctx.scopeAccessorParams, ctx.narrowedReads);
      // Function-child case: invoke with scope. Non-function child case: fall
      // back to the standard `resolved()` (Solid children() accessor) path so
      // existing static-child reactivity semantics are preserved.
      if (hasInvocationFallback) {
        return `{typeof local.children === 'function' ? (local.children as (s: any) => any)(${paramObj}) : (resolved() ?? ${invocationFallback})}`;
      }
      return `{typeof local.children === 'function' ? (local.children as (s: any) => any)(${paramObj}) : resolved()}`;
    }
    if (hasInvocationFallback) {
      return `{resolved() ?? ${invocationFallback}}`;
    }
    return `{resolved()}`;
  }

  // Named slot — build the prop field name with Slot suffix.
  const fieldName = slotFieldName(slotName);
  const hasParams = slot ? slot.params.length > 0 : false;
  const paramObj =
    slot && hasParams
      ? buildParamObj(node.args, ctx.ir, ctx.invokeAccessors, ctx.loopValueBindings, ctx.scopeAccessorParams, ctx.narrowedReads)
      : null;

  // Phase 07.3.2 — merge static slot prop with the consumer-side dynamic
  // `slots?:` map (D-SV-16 cross-target port of commit 6060408,
  // svelte/emit/emitScript.ts:266-274). Static-named consumer fill wins (D-02
  // left-precedence); dynamic-name fill catches the runtime case from
  // `<template #[expr]>`. Pitfall 2 / Assumption A2: the merge expression
  // STAYS INSIDE the JSX `{...}` braces in every emit branch below — Solid's
  // compiler wraps the JSX expression in an effect-tracking accessor, so the
  // reactive dependency on `_props.slots` is only picked up while the merge
  // lives inside JSX. Hoisting outside (e.g., a local `const merged = ...`
  // declaration in the emitted output) would break reactivity-on-change.
  //
  // Type tension: the static prop type for a no-context slot is `JSX.Element`
  // (direct), but the dynamic `slots?:` map ALWAYS stores functions
  // `(ctx: any) => JSX.Element`. Naively merging the two as `(static ?? dyn)`
  // unions an Element with a Function and JSX rejects the Function side
  // (TS2322). The fix invokes the dynamic-side function with an empty scope
  // for no-context slots so both sides resolve to `JSX.Element | undefined`.
  const slotKey = `'${slotName}'`;
  // Phase 79 Plan 04 (R12/D-03) — a non-identifier slot name (e.g.
  // `cell-status`) cannot even PARSE as `_props.${fieldName}`
  // (`_props.cell-statusSlot` reads as subtraction). ROZ127's identifier
  // check retired in 79-03 is what lets such a name reach this point at all.
  // Drop the left operand and the `??` in BOTH the function form and the
  // direct-call form, keying the record lookup on the escaped literal alone.
  // The direct-call form's zero-arg backstop (`?.()` not `?.({})`) matches
  // because a record-only slot has no static field to type-align with.
  // Identifier names keep the EXACT pre-phase merged forms, byte-identical
  // (AC-22).
  const isRecordOnly = !isSlotNameIdentifier(slotName);
  const recordKey = isRecordOnly ? `'${escapeSingleQuotedKey(slotName)}'` : slotKey;
  const mergedFnForm = isRecordOnly
    ? `_props.slots?.[${recordKey}]`
    : `(_props.${fieldName} ?? _props.slots?.[${slotKey}])`;
  const mergedDirectForm = isRecordOnly
    ? `_props.slots?.[${recordKey}]?.()`
    : `(_props.${fieldName} ?? _props.slots?.[${slotKey}]?.({}))`;

  // No SlotDecl found — best-effort fallback using naming convention. Treat as
  // no-context (direct form) so the rendered JSX type checks.
  if (!slot) {
    if (hasInvocationFallback) {
      return `{${mergedDirectForm} ?? ${invocationFallback}}`;
    }
    return `{${mergedDirectForm}}`;
  }

  if (!hasParams) {
    // Named slot WITHOUT context → `{(_props.headerSlot ?? _props.slots?.['header']?.({}))}` (D-133 static form + Phase 07.3.2 merge with no-scope invocation)
    if (hasInvocationFallback) {
      return `{${mergedDirectForm} ?? ${invocationFallback}}`;
    }
    return `{${mergedDirectForm}}`;
  }

  // Named slot WITH context → `{(_props.triggerSlot ?? _props.slots?.['trigger'])?.({ open: open() })}` (D-133 function call + Phase 07.3.2 merge).
  // Use optional-call form for the fallback branch too — `(merged ? merged(p) : fallback)`
  // double-accesses `merged` and TS can't narrow the second access (TS2722). The
  // optional-call short-circuits when `merged` is undefined and yields the same
  // semantics with single-access type narrowing.
  if (hasInvocationFallback) {
    return `{${mergedFnForm}?.(${paramObj!}) ?? ${invocationFallback}}`;
  }
  return `{${mergedFnForm}?.(${paramObj!})}`;
}
