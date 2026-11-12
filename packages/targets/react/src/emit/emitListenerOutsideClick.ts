/**
 * emitListenerOutsideClick — Plan 04-04 Task 2 / Class B emitter.
 *
 * Collapses a `<listeners>`-block entry whose modifier pipeline contains a
 * `wrap` entry for `.outside(...refs)` into a single `useOutsideClick(...)`
 * call. No `useEffect` wrapper at the emission site — the runtime helper
 * manages its own lifecycle internally (mount/unmount document listener).
 *
 * Mirrors Phase 3's `emitListenerCollapsedOutsideClick` (Vue D-42) with
 * React substitution.
 *
 * Refs are passed by IDENTITY (e.g. `triggerEl`), NOT `triggerEl.current` —
 * `useOutsideClick` accepts `RefObject[]` and reads `.current` internally.
 *
 * @experimental — shape may change before v1.0
 */
import type { Diagnostic, IRComponent, Listener, ModifierArg } from '@rozie/core';
import { classifyListenerHandler, RozieErrorCode } from '@rozie/core';
import type { RuntimeReactImportCollector } from '../rewrite/collectReactImports.js';
import { rewriteTemplateExpression } from '../rewrite/rewriteTemplateExpression.js';

export interface EmitListenerOutsideClickResult {
  code: string;
  diagnostics: Diagnostic[];
}

/**
 * Convert a refExpr ModifierArg (`{kind:'refExpr', ref:'triggerEl'}`) to its
 * React-side identifier (`triggerEl`). Per IR-04 the modifier-grammar parser
 * already strips the `$refs.` prefix; we just validate against the IR's
 * declared refs and emit a diagnostic if the user passed a non-ref.
 */
function refArgToIdentifier(
  arg: ModifierArg,
  ir: IRComponent,
  diagnostics: Diagnostic[],
): string | null {
  if (arg.kind !== 'refExpr') {
    diagnostics.push({
      code: RozieErrorCode.TARGET_REACT_RHTML_WITH_CHILDREN,
      severity: 'error',
      message: `'.outside' expected a $refs.X arg, got ${arg.kind}`,
      loc: arg.loc,
    });
    return null;
  }
  const refName = arg.ref;
  if (!ir.refs.some((r) => r.name === refName)) {
    diagnostics.push({
      code: RozieErrorCode.TARGET_REACT_RHTML_WITH_CHILDREN,
      severity: 'error',
      message: `'.outside($refs.${refName})' references unknown ref — declare via ref="${refName}" in <template>`,
      loc: arg.loc,
    });
    return null;
  }
  return refName;
}

/**
 * Emit a Class B listener (`<listeners>` entry with `.outside(...refs)`) as
 * a single `useOutsideClick(...)` call. Caller is responsible for funneling
 * the runtime import via the collector.
 */
export function emitListenerOutsideClick(
  listener: Listener,
  outsideArgs: ModifierArg[],
  ir: IRComponent,
  collectors: { runtime: RuntimeReactImportCollector },
): EmitListenerOutsideClickResult {
  const diagnostics: Diagnostic[] = [];
  collectors.runtime.add('useOutsideClick');

  // Resolve refs[].
  const refIdents = outsideArgs
    .map((arg) => refArgToIdentifier(arg, ir, diagnostics))
    .filter((x): x is string => x !== null);
  // If MOD-04 zero-arg form (`.outside()`) — no v1 fixture exercises this
  // shape, but the builtin grammar permits it. Emit ROZ520 for now (defer
  // $el-default handling to a follow-up plan).
  if (refIdents.length === 0) {
    diagnostics.push({
      code: RozieErrorCode.TARGET_REACT_RHTML_WITH_CHILDREN,
      severity: 'error',
      message: `'.outside()' (no-arg form) requires the $el default — not yet supported in React target. Pass at least one ref: '.outside($refs.X)'.`,
      loc: listener.sourceLoc,
    });
    return { code: '', diagnostics };
  }

  const refsArrayLiteral = `[${refIdents.join(', ')}]`;

  // Render handler. For Identifier handlers we pass by identity; for arrow /
  // call expressions we wrap them in `($event) => { ... }` (Pitfall 5: useOutsideClick
  // signature expects `($event: MouseEvent) => void`).
  //
  // quick 260929-mn8 (DD-8) — shared core contract, classified on the IR AST:
  // a bare identifier keeps the identity pass (the runtime forwards the
  // event); any OTHER callable (function expression / member ref) is invoked
  // with the event through a permissive cast (previously a function expression
  // was a no-op statement); anything else runs as a statement with `$event`
  // bound by the arrow param.
  const handlerCode = rewriteTemplateExpression(listener.handler, ir, { emitViaRef: true });
  const handlerExpr = /^[A-Za-z_$][\w$]*$/.test(handlerCode)
    ? handlerCode
    : classifyListenerHandler(listener.handler) === 'callable'
      ? `($event) => { ((${handlerCode}) as (...args: any[]) => any)($event); }`
      : `($event) => { ${handlerCode}; }`;

  // Render `when` predicate as `() => when` arrow (or undefined).
  // Per RESEARCH Pattern 10 Class B + D-42 Vue analog, the helper re-evaluates
  // the predicate on every event so the closure always sees the latest props.
  //
  // 2026-05-18 — Coerce predicate to a boolean via `!!(...)` so the arrow
  // returns `() => boolean` (matching the runtime signature
  // `useOutsideClick(refs, cb, when?: () => boolean)`). Without the coerce
  // bare `() => open && props.closeOnOutsideClick` returns `boolean | undefined`
  // when `props.closeOnOutsideClick?: boolean` — TS2769 mismatch under tests/
  // react-typecheck.
  const whenCode = listener.when
    ? `() => !!(${rewriteTemplateExpression(listener.when, ir)})`
    : 'undefined';

  // Multi-line layout with trailing comma — matches the canonical
  // RESEARCH Code Example 2 lines 1080-1095.
  const code = listener.when
    ? `useOutsideClick(\n  ${refsArrayLiteral},\n  ${handlerExpr},\n  ${whenCode},\n);`
    : `useOutsideClick(${refsArrayLiteral}, ${handlerExpr});`;

  return { code, diagnostics };
}
