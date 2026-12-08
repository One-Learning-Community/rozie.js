/**
 * Phase 2 semantic-analysis coordinator (Plan 02-02 Task 1).
 *
 * `analyzeAST(ast)` runs the collectors substage (Plan 02-01) followed by
 * the three validator passes (Plan 02-02). It is the single semantic-
 * analysis entrypoint Plan 02-05 lowerToIR will wrap.
 *
 * Pipeline:
 *   1. collectAllDeclarations — populate the BindingsTable from
 *      <props>, <data>, <template>, and <script>. Silent (no diagnostics).
 *   2. runUnknownRefValidator — ROZ100..ROZ106 (SEM-01).
 *   3. runPropWriteValidator — ROZ200 (SEM-02). Stubbed in Task 1; Task 2
 *      replaces with the live implementation.
 *   4. runUpdateExpressionValidator — ROZ203 (260530). Expression-context
 *      `++`/`--`/compound/plain mutation of reactive state ($data.<key> or a
 *      model:true $props.<key>) where the value is consumed — unlowerable.
 *   5. runRForKeyValidator — ROZ300/ROZ301/ROZ302 (SEM-03). Stubbed in
 *      Task 1; Task 3 replaces.
 *   6. runReservedIdentifierValidator — ROZ202. Flags <data> fields and
 *      r-for loop variables that shadow a reserved `$`-sigil.
 *
 * Per D-08 collected-not-thrown: NEVER throws. A malformed AST (e.g., empty
 * RozieAST wrapper) returns a non-null bindings table and an empty/
 * populated diagnostics array; callers decide what to do with the results.
 *
 * @experimental — shape may change before v1.0
 */
import type { RozieAST } from '../ast/types.js';
import type { BindingsTable } from './types.js';
import type { Diagnostic } from '../diagnostics/Diagnostic.js';
import { collectAllDeclarations } from './bindings.js';
import { runUnknownRefValidator } from './validators/unknownRefValidator.js';
import { runPropWriteValidator } from './validators/propWriteValidator.js';
import { runUpdateExpressionValidator } from './validators/updateExpressionValidator.js';
import { runRForKeyValidator } from './validators/rForKeyValidator.js';
import { runRForAliasShadowValidator } from './validators/rForAliasShadowValidator.js';
import { runReservedIdentifierValidator } from './validators/reservedIdentifierValidator.js';
import { runListenerElementValidator } from './validators/listenerElementValidator.js';
import { runExposeValidator } from './validators/exposeValidator.js';
import { runContextValidator } from './validators/contextValidator.js';
import { runEmitNameValidator } from './validators/emitNameValidator.js';
import { runRefsPreMountValidator } from './validators/refsPreMountValidator.js';
import { runPortalsPreMountValidator } from './validators/portalsPreMountValidator.js';
import { runSetupOncePropReadValidator } from './validators/setupOncePropReadValidator.js';
import { runStructuredCloneReactiveValidator } from './validators/structuredCloneReactiveValidator.js';
import { runExposeReservedMemberValidator } from './validators/exposeReservedMemberValidator.js';
import { runReservedNameCollisionValidator } from './validators/reservedNameCollisionValidator.js';
import { runPropEmitCallbackCollisionValidator } from './validators/propEmitCallbackCollisionValidator.js';
import { runReactStaleReadValidator } from './validators/reactStaleReadValidator.js';
import { runDataNestedMutationValidator } from './validators/dataNestedMutationValidator.js';
import { runDataInitSigilValidator } from './validators/dataInitSigilValidator.js';
import { runBareSigilValidator } from './validators/bareSigilValidator.js';
import { runMemoValidator } from './validators/memoValidator.js';
import { runLitInheritedPropertyValidator } from './validators/litInheritedPropertyValidator.js';
import { runReservedSlotNameValidator } from './validators/reservedSlotNameValidator.js';
import { runPlainLetNotReactiveValidator } from './validators/plainLetNotReactiveValidator.js';

export interface AnalyzeResult {
  bindings: BindingsTable;
  diagnostics: Diagnostic[];
}

/**
 * Analyze a parsed RozieAST. Returns the BindingsTable and a list of
 * semantic diagnostics. NEVER throws (D-08).
 *
 * @param ast — non-null RozieAST from `parse()`.
 * @returns `{ bindings, diagnostics }` with diagnostics in the ROZ100..ROZ399 range.
 *
 * @experimental — shape may change before v1.0
 */
export function analyzeAST(ast: RozieAST): AnalyzeResult {
  const bindings = collectAllDeclarations(ast);
  const diagnostics: Diagnostic[] = [];
  runUnknownRefValidator(ast, bindings, diagnostics);
  runPropWriteValidator(ast, bindings, diagnostics);
  runUpdateExpressionValidator(ast, bindings, diagnostics);
  runRForKeyValidator(ast, diagnostics);
  runRForAliasShadowValidator(ast, bindings, diagnostics);
  runReservedIdentifierValidator(ast, bindings, diagnostics);
  // Phase 21 — $expose methods-only validation (ROZ115–ROZ120). Reads
  // bindings.exposeCalls; emits at most one diagnostic per offending site.
  runExposeValidator(ast, bindings, diagnostics);
  // Phase 36 — $provide/$inject context validation (ROZ129–ROZ132). Reads
  // bindings.provideCalls/injectCalls (collected-not-thrown, D-08). NEVER throws.
  runContextValidator(bindings, diagnostics);
  // Quick 260601-l2u — ROZ122: reject empty/whitespace-only $emit event names (script + template + listeners). No binding dependency.
  runEmitNameValidator(ast, diagnostics);
  // Quick 260602-dv1 — ROZ123: $refs read in a pre-mount eval position ($computed body / $watch getter / template binding/interpolation/r-if/r-show/r-for-iterable expr). No binding dependency.
  runRefsPreMountValidator(ast, diagnostics);
  // Quick 260829-cd4 — ROZ149: $portals.<x> read in a setup/render eval
  // position (script Program top level / $computed body / $watch getter /
  // template binding|interpolation|r-if|r-show|r-for-iterable). No binding
  // dependency. Registered immediately adjacent to ROZ123's runner so the
  // two pre-mount validators read together.
  runPortalsPreMountValidator(ast, diagnostics);
  // Quick 260922-hk4 — ROZ150 (warning): a setup-once <script> read of
  // $props.<x>/$model.<x> (no enclosing function) sees the input DEFAULT on
  // Angular (constructor / class field) and, for a top-level declaration
  // initializer, on Lit. Cross-target parity advisory, never blocks a build.
  // No bindings dependency.
  runSetupOncePropReadValidator(ast, diagnostics);
  // Phase 45 (D-02) — ROZ135 (warning): structuredClone($data.x/$props.x/$model.x)
  // throws on Vue reactive()/Svelte $state proxies — steer authors to $clone(x).
  // No binding dependency.
  runStructuredCloneReactiveValidator(ast, diagnostics);
  // Phase 46 (ITEM-3, D-02/D-03b) — ROZ137 (warning): an $expose verb whose name
  // shadows an inherited Object.prototype member (Angular+Lit) or HTMLElement/
  // Element/Node member (Lit) — the exposed method becomes a colliding class
  // member on the class-based targets. Reads bindings.expose.
  runExposeReservedMemberValidator(ast, bindings, diagnostics);
  // Phase 61 (Half B, SC-3) — ROZ142 (error): a public-contract prop key that
  // collides with a per-target reserved name (Vue strip / React swallow SILENT
  // tier handled FIRST, plus Lit DOM-member / Object.prototype / Angular
  // lifecycle / JS reserved / Svelte rune hard breaks); ROZ981 (error): two
  // emits that normalize to the same Svelte callback prop collapse at runtime.
  // A public-contract name cannot be auto-renamed. Reads bindings.props/emits;
  // slot collisions are owned by validateSlotPropCollision (ROZ127), $expose
  // verbs by the widened ROZ137 — no double-firing.
  runReservedNameCollisionValidator(ast, bindings, diagnostics);
  // Quick 260807-2qn — ROZ148 (error): a <props> key exactly equal to the
  // on<Pascal> callback field React/Solid synthesize for a declared emit —
  // BOTH fields would land on one generated props interface with different
  // types (TS2300). A DIFFERENT collision class from ROZ142/ROZ981 above (a
  // declared name colliding with a COMPILER-SYNTHESIZED name, not a reserved
  // name), so it owns its own file and runs immediately after — see that
  // file's OWNERSHIP header for why it is not folded into
  // reservedNameCollisionValidator.ts. Reads bindings.props/emits.
  runPropEmitCallbackCollisionValidator(ast, bindings, diagnostics);
  // Quick 260717-8zb (Task 2 Item 5) — ROZ147 (suppressible warning): a <props>
  // key colliding with an inherited HTMLElement/Element/Node PROPERTY name not
  // already covered by ROZ142's curated LIT_DOM_PROP_FOOTGUNS tier. Reads
  // bindings.props; runs immediately after ROZ142 so the ownership-split
  // rationale (no double-firing) is legible in source order.
  runLitInheritedPropertyValidator(ast, bindings, diagnostics);
  // Phase 46 (ITEM-4, D-03b/A3) — ROZ138 (warning): within one <script> function
  // body, a read of $data/$model/$props.x dominated by an earlier write to the
  // same key (React setState is async → the read binds the pre-write value).
  // Conservative same-body write-before-read scan; no binding dependency.
  runReactStaleReadValidator(ast, diagnostics);
  // Spike-012 R8 — ROZ207 (error): an in-place mutation of NESTED `$data`
  // (`$data.obj.field = …`, `$data.arr[i] = …`, `$data.arr.push(…)`) is silently
  // non-reactive on React/Solid/Angular/Lit; steer to a whole-object-replace of
  // the top-level key. Reads bindings.data; <script>-scoped (mirrors propWrite).
  runDataNestedMutationValidator(ast, bindings, diagnostics);
  // Spike-012 R9 — ROZ208 (error): a member-access `$`-sigil ($props/$data/$refs/
  // $slots) inside a `<data>` INITIALIZER (`data: { count: $props.initial }`) is
  // carried into the emit verbatim — no sigil-lowering — so it leaks a raw free
  // identifier on all six targets (TS2304 + runtime ReferenceError), silently.
  // Steer to seeding derived state in `$onMount`. Reads bindings.data; the
  // member-access complement of ROZ978 (which covers only bare whole-object sigils).
  runDataInitSigilValidator(bindings, diagnostics);
  // Phase 26 (SPEC-5, D-04/D-05/D-14) — ROZ978: a bare whole-object
  // $props/$data/$refs/$slots identifier (not a member access; $attrs/$listeners
  // exempt) used across template/script/listeners expressions. Always-on,
  // independent of safeInterpolation. No binding dependency.
  runBareSigilValidator(ast, diagnostics);
  // Quick 260717-8zb — ROZ146: any `$memo(...)` call still present after
  // expandMemo (lowerToIR, runs BEFORE this analyzeAST call) is, by
  // construction, a misuse expandMemo declined to expand. No binding
  // dependency (a pure AST walk over ast.script.program).
  runMemoValidator(ast, diagnostics);
  // Phase 19 (D-08) — final pass: a <listener> placed inside <template> is a
  // misplaced element (ROZ206). No binding dependency.
  runListenerElementValidator(ast, diagnostics);
  // Quick 260808-iyh (D5) — ROZ210: a <slot> whose name is the reserved
  // unnamed-slot key "default". Plain AST walk; no binding dependency.
  runReservedSlotNameValidator(ast, diagnostics);

  // ROZ162 (quick 261207-aqa) — a plain top-level `let` the template reads, written from a nested
  // function. A plain script variable is not reactive on any target; steer to <data>. Core-only, so
  // all six targets report the same warning.
  runPlainLetNotReactiveValidator(ast, diagnostics);
  return { bindings, diagnostics };
}
