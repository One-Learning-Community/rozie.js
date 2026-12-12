/**
 * emitAngular — Phase 5 Plan 05-04a Task 3.
 *
 * Top-level Angular 17+ standalone-component emitter. Mirrors emitVue/emitReact's
 * coordinator orchestration but emits a CLASS body (not function body):
 *
 *   1. emitScript          → { classBody, imports, interfaceDecls }
 *   2. emitTemplate        → { template, scriptInjections, hasNgModel, diagnostics }
 *   3. emitListeners       → { constructorBody, fieldInitializers, needsRenderer }
 *   4. emitStyle           → { stylesArrayBody, diagnostics }
 *   5. registerDecoratorImports — adds NgTemplateOutlet/FormsModule to import set
 *      based on observed template features (Pitfall 10).
 *   6. emitDecorator       → @Component({...}) text
 *   7. Splice template + listener scriptInjections into class body
 *   8. buildShell composes the .ts file via magic-string
 *   9. composeSourceMap produces a real SourceMap referencing the .rozie source.
 *
 * Per RESEARCH OQ A8/A9 RESOLVED: debounce/throttle/outsideClick stay
 * inline (remaining Tier-2-adjacent duplication — CVA fields, keynav
 * wiring, listener disposers, `__rozieMergeStyle` — each needs a different
 * extraction shape than a plain factory, or has zero current uses; see
 * PROJECT deferred-items). Phase 80 reversed the narrower "NO
 * `@rozie/runtime-angular` imports" half of that decision for the
 * `[rozieSlot]` marker directive — see the `hasDynamicSlotFiller` block
 * below. Quick task 260819-qo8 extended the same reversal to
 * `rozieDisplay`/`rozieAttr`/`rozieToken` (previously inlined at module
 * scope per-emitted-file; now real `@rozie/runtime-angular` exports). Quick
 * task 260819-sg9 (Tier 2) extended it again to `__rozieApplyAttrs`/
 * `__rozieGetHostAttrs` (`createRozieAttrApplier`/`createRozieHostAttrsReader`
 * — the emitted field still performs its own `inject()` call and passes the
 * resolved instance into the factory; the factory itself never resolves an
 * Angular DI token, which is what makes the peer-keyed instance-identity
 * hazard behind `71dff1d5` structurally unreachable here). See
 * `collectAngularImports.ts`'s `runtimeSymbols` bucket for all six.
 *
 * Per RESEARCH Pitfall 8: all `inject(Renderer2)` / `inject(DestroyRef)` calls
 * are constructor-body or field initializers — never inside arrow methods.
 *
 * Per CONTEXT D-67: `emitAngular(ir, opts) → { code, map, diagnostics }`.
 *
 * @experimental — shape may change before v1.0
 */
import type {
  BlockMap,
  Diagnostic,
  IRComponent,
  ModifierRegistry,
  PropDecl,
  IRTemplateNode as TemplateNode,
} from '@rozie/core';
import {
  createDefaultRegistry,
  isBareCssSideEffectImport,
  readCssSideEffectImport,
  RozieErrorCode,
} from '@rozie/core';
import { computeScopeHash } from '../../../core/src/codegen/portalCss.js';
import { rewriteRozieImport } from '../../../core/src/codegen/rewriteRozieImport.js';
import { splitBlocks } from '../../../core/src/splitter/splitBlocks.js';

/**
 * Phase 06.2 P2 — recursive walk over the IR template detecting any
 * `tagKind: 'self'` element. Mirror of emitVue/emitSvelte helpers; O(n)
 * over the IR tree per threat T-06.2-P2-04 mitigation.
 */
function templateContainsSelfReference(node: TemplateNode | null): boolean {
  if (!node) return false;
  switch (node.type) {
    case 'TemplateElement': {
      if (node.tagKind === 'self') return true;
      for (const child of node.children) {
        if (templateContainsSelfReference(child)) return true;
      }
      return false;
    }
    case 'TemplateConditional': {
      for (const branch of node.branches) {
        for (const child of branch.body) {
          if (templateContainsSelfReference(child)) return true;
        }
      }
      return false;
    }
    case 'TemplateLoop': {
      for (const child of node.body) {
        if (templateContainsSelfReference(child)) return true;
      }
      return false;
    }
    case 'TemplateSlotInvocation': {
      for (const child of node.fallback) {
        if (templateContainsSelfReference(child)) return true;
      }
      return false;
    }
    case 'TemplateFragment': {
      for (const child of node.children) {
        if (templateContainsSelfReference(child)) return true;
      }
      return false;
    }
    default:
      return false;
  }
}

import type { File } from '@babel/types';
import * as t from '@babel/types';
import type { SourceMap } from 'magic-string';
import { buildPartialLineOffsets } from '../../../core/src/codegen/composeMaps.js';
import {
  deconflictRefsAgainstUserBindings,
  deconflictReservedComputedInjectNames,
  deconflictReservedDataRefNames,
  reservedClassMembers,
} from '../../../core/src/rewrite/deconflict.js';
import {
  cvaDiagnostics as computeCvaDiagnostics,
  hasBooleanDisabledProp,
} from './cvaDiagnostics.js';
import { emitDecorator, registerDecoratorImports } from './emit/emitDecorator.js';
// Phase 71 Plan 09 (r-keynav, Angular — highest blast radius), extended
// Phase 77 Plan 05 (multi-root) — resolved ONCE here and threaded through
// both emitScript (class-body wiring) and emitTemplate (declarative
// attribute stamping). See emitKeynav.ts's module doc comment.
import { resolveKeynavPlans } from './emit/emitKeynav.js';
import { emitListeners } from './emit/emitListeners.js';
import { buildCvaTemplateSetMethod, emitScript } from './emit/emitScript.js';
import { emitStyle, globalizeImportedCss } from './emit/emitStyle.js';
import { emitTemplate } from './emit/emitTemplate.js';
// Quick task 260819-sg9 (Tier 2) — the field-decl NAME constants
// `emitSpreadBinding` pushes onto `ctx.scriptInjections`. Used below to gate
// `imports.addRuntime('createRozieAttrApplier' | 'createRozieHostAttrsReader')`
// on whether the corresponding decl was actually pushed, not on
// `hasSpreadBinding` (see the gate's own comment for why).
import { APPLY_ATTRS_FIELD_NAME, HOST_ATTRS_GETTER_NAME } from './emit/emitTemplateAttribute.js';
import { buildShell } from './emit/shell.js';
import { cloneScriptProgram } from './rewrite/cloneProgram.js';
import { collectUserMethodNames, rewriteRozieIdentifiers } from './rewrite/rewriteScript.js';
import { sanitizeEventName } from './rewrite/sanitizeEventName.js';
import { ZONE_FIELD, ZONE_FIELD_DECL } from './rewrite/zoneWrap.js';
import { composeSourceMap } from './sourcemap/compose.js';

/**
 * Bug 5: build a handler-name → parameter-count map from the (un-rewritten)
 * cloned script Program. Maps each top-level `const x = (a, b) => {}` arrow,
 * `const x = function (a) {}` function-expression, and `function x(a) {}`
 * declaration to its `params.length`. Used by emitTemplateEvent's guarded
 * wrapper synthesis to decide whether to pass the event arg to the inner
 * handler (`this.x(e)`) or call it bare (`this.x()`).
 */
function buildHandlerArityMap(program: File): Map<string, number> {
  const arity = new Map<string, number>();
  for (const stmt of program.program.body) {
    if (t.isVariableDeclaration(stmt)) {
      for (const d of stmt.declarations) {
        if (!t.isIdentifier(d.id) || !d.init) continue;
        if (t.isArrowFunctionExpression(d.init) || t.isFunctionExpression(d.init)) {
          arity.set(d.id.name, d.init.params.length);
        }
      }
      continue;
    }
    if (t.isFunctionDeclaration(stmt) && stmt.id) {
      arity.set(stmt.id.name, stmt.params.length);
    }
  }
  return arity;
}

/**
 * Angular-only (template≠module scope alias). Of the `<script>` VALUE-import
 * local names in `valueImportNames`, return those referenced as a BARE,
 * FREE identifier inside any template-context expression — the IR template tree
 * (attribute/property bindings, `@event` handler + `when` expressions,
 * `r-on`/`r-bind` spreads, interpolations, `r-if`/`r-for`/`r-show`/`r-match`
 * structural-directive expressions, `:key`, slot args) AND the `<listeners>`
 * block (`when` + `handler`).
 *
 * The detection is AST-based (NOT a scan of the rendered template string): it
 * harvests `t.Identifier` nodes in read position from each collected
 * `t.Expression`, so an import name that merely appears inside a STRING literal
 * — a CSS class (`class="rozie-flatpickr"`) or a static attribute value — never
 * counts. A string scan would false-positive on those (the import is real but
 * the reference is not), spuriously aliasing it and churning generated leaves.
 *
 * Excludes any name already declared as a component member (`classMembers`) —
 * that is a pre-existing author-level name clash; aliasing it would emit a
 * duplicate field.
 *
 * Returns names de-duplicated and sorted so the emitted alias block is
 * deterministic.
 */
function detectTemplateReferencedImports(
  valueImportNames: ReadonlySet<string>,
  classMembers: ReadonlySet<string>,
  ir: IRComponent,
): string[] {
  if (valueImportNames.size === 0) return [];

  // Harvest every BARE identifier read-reference from a single Expression.
  // Skips: member-property positions (`a.listPlugin` — the `.listPlugin` part),
  // non-computed object keys (`{ listPlugin: 1 }`), and pattern-binding
  // positions (a destructured param / loop var named after an import). String
  // literals are not Identifier nodes, so they are inherently excluded.
  const harvested = new Set<string>();
  const collectFromExpression = (expr: t.Expression | null | undefined): void => {
    if (!expr) return;
    const visit = (node: t.Node, parent: t.Node | null, key: string | null): void => {
      if (t.isIdentifier(node)) {
        // Member property: `obj.NAME` (non-computed) — not a free reference.
        if (
          parent &&
          (t.isMemberExpression(parent) || t.isOptionalMemberExpression(parent)) &&
          parent.property === node &&
          !parent.computed
        ) {
          return;
        }
        // Non-computed object key: `{ NAME: … }` / method key.
        if (
          parent &&
          (t.isObjectProperty(parent) || t.isObjectMethod(parent)) &&
          parent.key === node &&
          !parent.computed
        ) {
          return;
        }
        // Binding position: a pattern subtree (destructured param, loop var).
        if (
          parent &&
          (t.isObjectProperty(parent) ||
            t.isArrayPattern(parent) ||
            t.isObjectPattern(parent) ||
            t.isRestElement(parent) ||
            t.isAssignmentPattern(parent)) &&
          // `key === 'value' | 'elements' | 'argument' | 'left'` are binding
          // sides; only an AssignmentPattern's `right` is an expression side.
          !(t.isAssignmentPattern(parent) && key === 'right')
        ) {
          return;
        }
        // Function param identifiers are bindings, not references.
        if (parent && t.isFunction(parent) && key === 'params') return;
        harvested.add(node.name);
        return;
      }
      for (const k of t.VISITOR_KEYS[node.type] ?? []) {
        const child = (node as unknown as Record<string, unknown>)[k];
        if (Array.isArray(child)) {
          for (const c of child) {
            if (c && typeof c === 'object' && 'type' in c) {
              visit(c as t.Node, node, k);
            }
          }
        } else if (child && typeof child === 'object' && 'type' in child) {
          visit(child as t.Node, node, k);
        }
      }
    };
    visit(expr, null, null);
  };

  // Walk the IR template tree, feeding every Expression-bearing field to the
  // harvester. Mirrors the recursive TemplateNode union (lower.ts shapes).
  const walkNode = (node: TemplateNode | null | undefined): void => {
    if (!node) return;
    switch (node.type) {
      case 'TemplateElement': {
        for (const attr of node.attributes) {
          if (attr.kind === 'binding' || attr.kind === 'twoWayBinding') {
            collectFromExpression(attr.expression);
          } else if (attr.kind === 'spreadBinding') {
            collectFromExpression(attr.expression);
          } else if (attr.kind === 'interpolated') {
            for (const seg of attr.segments) {
              if (seg.kind === 'binding') collectFromExpression(seg.expression);
            }
          }
        }
        for (const ev of node.events) {
          collectFromExpression(ev.when);
          collectFromExpression(ev.handler);
        }
        for (const ls of node.listenerSpreads) {
          collectFromExpression(ls.expression);
        }
        for (const filler of node.slotFillers ?? []) {
          // `<template #[expr]>` dynamic-name expression.
          collectFromExpression(filler.dynamicNameExpr);
          // The filler body is a TemplateNode tree the consumer authored.
          for (const child of filler.body) walkNode(child);
        }
        for (const child of node.children) walkNode(child);
        return;
      }
      case 'TemplateConditional': {
        for (const branch of node.branches) {
          collectFromExpression(branch.test);
          for (const child of branch.body) walkNode(child);
        }
        return;
      }
      case 'TemplateMatch': {
        collectFromExpression(node.discriminant);
        for (const branch of node.branches) {
          collectFromExpression(branch.test);
          for (const child of branch.body) walkNode(child);
        }
        if (node.hostElement) walkNode(node.hostElement);
        return;
      }
      case 'TemplateLoop': {
        collectFromExpression(node.iterableExpression);
        collectFromExpression(node.keyExpression);
        for (const child of node.body) walkNode(child);
        return;
      }
      case 'TemplateSlotInvocation': {
        for (const arg of node.args) collectFromExpression(arg.expression);
        for (const child of node.fallback) walkNode(child);
        return;
      }
      case 'TemplateFragment': {
        for (const child of node.children) walkNode(child);
        return;
      }
      case 'TemplateInterpolation': {
        collectFromExpression(node.expression);
        return;
      }
      case 'TemplateStaticText':
        return;
      default:
        return;
    }
  };
  walkNode(ir.template);

  // `<listeners>`-block expressions (when + handler).
  for (const l of ir.listeners) {
    collectFromExpression(l.when);
    collectFromExpression(l.handler);
  }

  const out: string[] = [];
  for (const name of valueImportNames) {
    // Collision guard: a prop / $data key / exposed method / existing member
    // shadowing the import name is a pre-existing author clash — do NOT emit a
    // duplicate field. (The import still works inside <script>.)
    if (classMembers.has(name)) continue;
    if (harvested.has(name)) out.push(name);
  }
  return out.sort();
}

export interface EmitAngularOptions {
  filename?: string | undefined;
  source?: string | undefined;
  modifierRegistry?: ModifierRegistry | undefined;
  /**
   * Phase 06.1 Plan 01 (DX-04): block byte offsets from splitBlocks() —
   * required by buildShell() for accurate source maps. When omitted,
   * derived from `opts.source` via splitBlocks() if available.
   */
  blockOffsets?: BlockMap | undefined;
  /**
   * Phase 23 (angular-cva-forms-integration) — compiler-config gate for the
   * auto-`ControlValueAccessor` emit. DEFAULT IS ON IN THE EMITTER
   * (`opts.cva ?? true`): when omitted, a component with exactly one
   * `model: true` prop auto-emits the CVA class shape + `NG_VALUE_ACCESSOR`
   * provider + `(focusout)` host binding. Set `false` to suppress CVA on a
   * single-model component (Plan 04 threads this from the compiler config).
   *
   * The default-ON-in-the-emitter rule is load-bearing for the dist-parity
   * byte-equality contract (Pitfall 2): compile()'s emitOpts and unplugin's two
   * direct emitAngular calls all omit `cva`, so they must all behave identically
   * — i.e. ON — without coordination.
   */
  cva?: boolean | undefined;
}

export interface EmitAngularResult {
  code: string;
  map: SourceMap | null;
  diagnostics: Diagnostic[];
}

/**
 * Phase 26 (D-02) — the delegating class method synthesized into the component
 * body (via the `allFieldInjections` / classBodyParts mechanism, the same path
 * the `$expose` methods + listener field initializers use). The template calls
 * `rozieDisplay(expr)` against `this`; this method forwards to the imported
 * `rozieDisplay` (aliased `__rozieDisplay`, `@rozie/runtime-angular` — Quick
 * task 260819-qo8). Gated on `tmplResult.hasDisplayWrap`.
 */
const DISPLAY_CLASS_METHOD = 'rozieDisplay(v: unknown): string { return __rozieDisplay(v); }';

/**
 * 260608-sya — the delegating class method synthesized into the component body
 * (same mechanism as `DISPLAY_CLASS_METHOD`). The template calls `rozieAttr(expr)`
 * against `this`; this forwards to the imported `rozieAttr` (aliased
 * `__rozieAttr`, `@rozie/runtime-angular` — Quick task 260819-qo8). Gated on
 * `tmplResult.hasDisplayWrap` (the attr swap flips it).
 */
const ATTR_CLASS_METHOD = 'rozieAttr(v: unknown): string | null { return __rozieAttr(v); }';

/**
 * The delegating class method for a flattened `:class` value (same mechanism as
 * `DISPLAY_CLASS_METHOD`). The template calls `rozieClass(expr)` against `this`;
 * this forwards to the imported `rozieClass` (aliased `__rozieClass`,
 * `@rozie/runtime-angular`). Gated on `tmplResult.usesRozieClass`.
 */
const CLASS_CLASS_METHOD =
  'rozieClass(...args: unknown[]): string { return __rozieClass(...args); }';

/**
 * Quick task 260717-uvk — self-contained class method for an array-form
 * `:style="[a, b]"` binding. `@rozie/runtime-angular` exists (unlike when
 * this comment was first written) but `__rozieMergeStyle` still inlines —
 * it has ZERO current uses (deliberately out of scope for both Quick task
 * 260819-qo8's `rozieDisplay`/`rozieAttr`/`rozieToken` move and Quick task
 * 260819-sg9's `__rozieApplyAttrs`/`__rozieGetHostAttrs` move — moving it
 * would be pure churn with no emitted-file benefit) — so the merge logic
 * lives directly in the class as a single method (no free-function
 * indirection needed; unlike `rozieDisplay`/`rozieAttr` it has no shared
 * dependency to delegate to).
 *
 * Merges its args left-to-right into ONE CSS-declaration string (a later arg
 * overrides an earlier one for the same property — Vue `normalizeStyle`
 * semantics): a string arg is trimmed and a trailing `;` stripped (so the
 * join never produces a `;;` empty declaration — the corruption class
 * `isProvablyStringStyleExpression` above already routes around for the
 * single-string case); an object arg's own-enumerable entries are emitted as
 * `"<kebab(key)>: <value>"` (the same camelCase→kebab rule
 * `packages/runtime/svelte/src/rozieStyle.ts`'s `kebabizeStyleKey` applies,
 * since the merged result is a STRING consumed via `[attr.style]`
 * (`setAttribute` + the browser's own tolerant CSS parser), not `styleMap`).
 * The template calls `__rozieMergeStyle(...)` directly (Angular templates
 * resolve bare identifiers against the component instance), so no delegating
 * wrapper method is needed. Gated on `tmplResult.usesMergeStyle` (detected by
 * scanning the emitted template for the `__rozieMergeStyle(` token, mirroring
 * `usesNgClass`/`usesNgStyle`), so a component with no array-form `:style`
 * stays byte-identical to pre-feature output.
 */
const MERGE_STYLE_CLASS_METHOD = [
  '__rozieMergeStyle(',
  '  ...parts: Array<string | Record<string, string | number> | null | undefined>',
  '): string {',
  '  const decls: string[] = [];',
  '  for (const part of parts) {',
  '    if (part == null) continue;',
  "    if (typeof part === 'string') {",
  "      const trimmed = part.trim().replace(/;+\\s*$/, '');",
  "      if (trimmed !== '') decls.push(trimmed);",
  '      continue;',
  '    }',
  '    for (const key of Object.keys(part)) {',
  '      const value = part[key];',
  '      if (value == null) continue;',
  "      const kebabKey = key.startsWith('--')",
  '        ? key',
  "        : key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());",
  '      decls.push(`${kebabKey}: ${value}`);',
  '    }',
  '  }',
  "  return decls.join('; ');",
  '}',
].join('\n');

export function emitAngular(ir: IRComponent, opts: EmitAngularOptions = {}): EmitAngularResult {
  const registry = opts.modifierRegistry ?? createDefaultRegistry();

  // ─── Phase 61 Plan 04 (cross-target-name-collision) — STEP 0: IR-LEVEL
  //     reserved-member deconfliction for <data> / $refs / $computed / $inject.
  //
  //     These four kinds lower via signal()/viewChild()/computed()/get-accessor
  //     CODEGEN that reads names back from the IR — NOT from the cloned <script>
  //     declarators — so the per-target clone rename in rewriteScript (which
  //     covers <script> HELPERS + import bindings) cannot reach them. We rename
  //     the IR source-of-truth + every reference (script + template subtrees) +
  //     the viewChild selector + the template `ref=` attribute BEFORE any
  //     emitter (incl. the previewRewrite below + emitScript) reads them. Each
  //     compile() lowers a FRESH IR per target, so mutating THIS IR never leaks
  //     to the other five. Only-on-collision: a non-reserved name is
  //     byte-identical. The CVA quartet is reserved ONLY on a single-model
  //     component (cvaModelProp !== null), so the reserved set is gated on the
  //     same `singleModel` flag the class-field pass uses (resolved here, once).
  //     Public-contract names (props / $expose verbs) are NEVER renamed (D-02).
  {
    const cvaEnabledForGate = opts.cva ?? true;
    const singleModel = cvaEnabledForGate && ir.props.filter((p) => p.isModel).length === 1;
    const reserved = reservedClassMembers('angular', { singleModel });
    const protectedNames = new Set<string>([
      ...(ir.expose ?? []).map((e) => e.name),
      ...ir.props.map((p) => p.name),
    ]);
    deconflictReservedDataRefNames(ir, reserved, protectedNames);
    deconflictReservedComputedInjectNames(ir, reserved, protectedNames);

    // Spike-012 R3-5 — a `ref="X"` name colliding with a TOP-LEVEL user
    // `<script>` binding of the same name (`const box`/`let box`/`function box`,
    // the last possibly an `$expose` verb) both mint a `box` class member → dup
    // (TS2300) + the user reference wrongly lowered to the ref's `this.box()`
    // signal. Rename the INTERNAL ref (field + selector + `#template-ref` var) to
    // `<name>Ref`; only-on-collision, so the non-colliding corpus is byte-identical.
    //
    // Spike-012 R5 (C4-emit) — on Angular an `$emit('X')` also mints a class
    // member (`X = output()`, named `sanitizeEventName('X')`), so a `ref="X"` of
    // the same name is a second same-named member → TS2300. Include the emitted
    // output member names in the collision surface so the internal ref renames to
    // `<name>Ref`. Angular-only: on React/Svelte an emit lowers to an `onX` prop
    // callback / dispatch — no `X` member — so those callers do NOT pass emits.
    const angularUserBindings = new Set<string>([
      ...collectUserMethodNames(ir.setupBody.scriptProgram),
      ...ir.emits.map(sanitizeEventName),
    ]);
    deconflictRefsAgainstUserBindings(ir, angularUserBindings);
  }

  // Pre-compute collisionRenames + classMembers + signalMembers by running a
  // "preview" rewrite — we need them for emitTemplate / emitListeners but
  // emitScript runs the real rewrite internally. The cheapest thing to do is
  // re-run rewrite on a clone here.
  const previewClone = cloneScriptProgram(ir.setupBody.scriptProgram);
  // Bug 5: compute the handler-arity map from the un-rewritten clone BEFORE
  // rewriteRozieIdentifiers mutates it (the rewrite doesn't touch param lists,
  // but compute up-front for clarity + to key by original handler names).
  const handlerArity = buildHandlerArityMap(previewClone);
  const previewRewrite = rewriteRozieIdentifiers(previewClone, ir);
  const collisionRenames = previewRewrite.collisionRenames;
  const classMembers = previewRewrite.classMembers;
  const signalMembers = previewRewrite.signalMembers;

  // Phase 23 (angular-cva-forms-integration) — compute the auto-CVA gate ONCE,
  // here, mirroring the previewRewrite single-source precedent. Every downstream
  // CVA decision (emitScript's methods/members, emitDecorator's providers/host)
  // branches on `cvaModelProp !== null`, NOT on a re-derived model-prop count —
  // this single-gate discipline is what keeps zero-model and ≥2-model components
  // byte-identical to today (Pitfall 5).
  //
  //   - cva omitted        → ON  (opts.cva ?? true — the dist-parity default)
  //   - cva === false      → OFF (cvaModelProp === null regardless of count)
  //   - exactly one model  → that prop (CVA emitted)
  //   - zero or ≥2 models  → null (no single-control accessor; Plan 03 fires
  //                                ROZ125 for the ≥2 case)
  const cvaEnabled = opts.cva ?? true;
  const modelProps = ir.props.filter((p) => p.isModel);
  const cvaModelProp = cvaEnabled && modelProps.length === 1 ? modelProps[0]! : null;
  // Phase 23 Plan 03 — populate the reserved slot with ROZ124 (collision error),
  // ROZ125 (≥2-model info), and ROZ126 (no-disabled info). Computed from the IR +
  // the single resolved gate; never throws (D-08). Flows through the diagnostics
  // aggregation spread at the bottom of emitAngular.
  const cvaDiagnostics: Diagnostic[] = computeCvaDiagnostics(
    ir,
    cvaModelProp !== null ? cvaModelProp.name : null,
    // WR-01 — thread the resolved `cva` flag so ROZ125 (multi-model info) is
    // suppressed when the user explicitly opted out via `cva:false`; the info
    // should only fire when the model count is the actual reason no CVA exists.
    cvaEnabled,
  );

  // 1. Script-side emission.
  // Phase 06.1 P2: thread filename for sourceFileName + capture scriptMap.
  // Spike 004 — per-component scope hash for `@portal` CSS scoping. Angular
  // has no native scope-hash infra (it uses `_ngcontent-*`); the shared
  // helper gives the identical FNV-1a value the other targets compute.
  const portalScopeHash = computeScopeHash(ir.name, opts.filename);
  // Phase 71 (r-keynav), extended Phase 77 (multi-root) — resolved ONCE per
  // component (not per element). `[]` for the overwhelming majority of
  // components (no `r-keynav` root) — every downstream keynav call site
  // short-circuits on an empty array, so this stays a cheap no-op for every
  // existing fixture (SPEC §7.4: "no corpus rebless").
  const keynavPlans = resolveKeynavPlans(ir);
  const scriptOpts: {
    filename?: string;
    inlinedCssImports?: ReadonlySet<string>;
    portalScopeHash?: string;
    cvaModelProp?: PropDecl | null;
    keynavPlans?: ReturnType<typeof resolveKeynavPlans>;
  } = {
    portalScopeHash,
    // Phase 23 — thread the single CVA gate so emitScript appends the four CVA
    // methods + three private members when (and only when) it is non-null.
    cvaModelProp,
    keynavPlans,
  };
  if (opts.filename !== undefined) scriptOpts.filename = opts.filename;
  // Bare `import '<spec>.css'` side-effect imports → component styles. The Angular
  // CLI application builder bundles a `.css` imported from TypeScript into a
  // `main-*.css` it never links, so the sheet is read here at compile time and
  // shipped in the component's own `styles` (unscoped via `::ng-deep`), and the
  // import is dropped so Vite doesn't deliver it a second time. A sheet that can't
  // be inlined keeps its import and warns (ROZ726).
  const cssImports = inlineCssSideEffectImports(ir, opts.filename);
  if (cssImports.inlined.size > 0) scriptOpts.inlinedCssImports = new Set(cssImports.inlined.keys());
  const scriptResult = emitScript(ir, scriptOpts);

  // 2. Template-side emission.
  // Phase 23 — thread the resolved CVA gate so template model-writes inject
  // __rozieCvaOnChange (Task 1) and `disabled` reads OR-merge __rozieCvaDisabled
  // (Task 2). cvaMergeDisabled is true only when CVA-receiving AND a BOOLEAN
  // `disabled` prop is declared (WR-05). A non-Boolean `disabled` prop is NOT
  // OR-merged — `(this.disabled() || this.__rozieCvaDisabled())` mixing e.g. a
  // string with a boolean is truthy-broken (`'no' || false` is `'no'`), so
  // setDisabledState(false) could never re-enable the control. The shared
  // `hasBooleanDisabledProp` helper keeps this gate in lockstep with ROZ126.
  const cvaMergeDisabled = cvaModelProp !== null && hasBooleanDisabledProp(ir.props);
  const tmplResult = emitTemplate(ir, registry, {
    collisionRenames,
    handlerArity,
    classMembers,
    cvaModelProp: cvaModelProp !== null ? cvaModelProp.name : null,
    cvaMergeDisabled,
    keynavPlans,
  });

  // 3. Listeners-block emission.
  // Phase 23 — thread the resolved CVA gate (Task 1 write-site / Task 2 disabled
  // merge) into the <listeners>-block lowering.
  const listenersResult = emitListeners(
    ir.listeners,
    ir,
    registry,
    collisionRenames,
    classMembers,
    signalMembers,
    {
      cvaModelProp: cvaModelProp !== null ? cvaModelProp.name : null,
      cvaMergeDisabled,
    },
  );

  // 4. Style emission.
  const styleResult =
    opts.source !== undefined
      ? emitStyle(ir.styles, opts.source, portalScopeHash)
      : { stylesArrayBody: '', portalStylesEntry: '', diagnostics: [] as Diagnostic[] };

  // 5. Register conditional imports based on template features.
  const imports = scriptResult.imports;
  registerDecoratorImports(imports, {
    hasSlots: ir.slots.length > 0,
    hasNgModel: tmplResult.hasNgModel,
  });

  // Phase 06.2 P2 (Pitfall 5): when a template contains `tagKind: 'self'`,
  // ensure `forwardRef` is in the @angular/core import line BEFORE the
  // decorator + shell render. Defensive `?? []` guards pre-P1 hand-rolled IRs.
  const components = ir.components ?? [];
  const selfReferenced = templateContainsSelfReference(ir.template);
  if (selfReferenced) {
    imports.add('forwardRef');
  }

  // Phase 23 — when the CVA gate is active the emitted class needs:
  //   - `signal`     for the `private __rozieCvaDisabled = signal(false)` member
  //                  (NOT guaranteed present: collectAngularImports only adds
  //                  `signal` when `ir.state.length > 0`).
  //   - `forwardRef` for the self-referencing `useExisting: forwardRef(() => X)`
  //                  in the NG_VALUE_ACCESSOR provider (the collector adds it for
  //                  the `tagKind: 'self'` template case, not for CVA — add
  //                  unconditionally here; the import Set dedupes).
  //   - `NG_VALUE_ACCESSOR` from @angular/forms — the provider token.
  if (cvaModelProp !== null) {
    imports.add('signal');
    imports.add('forwardRef');
    imports.addForms('NG_VALUE_ACCESSOR');
  }

  // Phase 80 Plan 05 (R4): when the consumer's template emits at least one
  // record-path slot fill (dynamic-name `<template #[expr]>`, a
  // non-identifier static name, or a matchedFamily fill), it declares a
  // `<ng-template [rozieSlot]="...">` marker — the producer's own
  // `contentChildren(RozieSlot, { descendants: true })` content query
  // collects it, so the consumer itself needs only the `RozieSlot` directive
  // imported from `@rozie/runtime-angular`. This replaces the prior
  // `ViewChild` + `TemplateRef` + `NgTemplateOutlet` trio, which existed only
  // to serve the deleted class-body capture/getter/binding path.
  //
  // Fallback note: if `tests/angular-typecheck` or `tests/strict-conformance`
  // later reports an unresolved reference naming one of the three removed
  // symbols, re-add only that one symbol and record why — do not restore the
  // block wholesale on suspicion.
  if (tmplResult.hasDynamicSlotFiller) {
    imports.addRuntime('RozieSlot');
  }

  // Debug fix(33-04) (tiptap-nodeview): the multi-source class/style merge path
  // emits `[ngClass]` / `[ngStyle]` bindings. These are NOT Angular built-ins
  // (unlike `[class]`/`[style]`) — they require the `NgClass` / `NgStyle`
  // directives from `@angular/common` to be in the standalone component's
  // `imports: [...]`. Without them the binding is an inert DOM property
  // assignment (`element.ngClass = ...`) that silently never applies the merged
  // class — surfaced where a dynamic `:class` is load-bearing inside an embedded
  // view (the TipTap reactive node-view portal slot's scoped `display:none`).
  // Add to BOTH the @angular/common import line (collector) AND the decorator
  // `imports: [...]` array (emitDecorator opts below). Gated on the emitted
  // template actually containing the binding, so directive-free components stay
  // byte-identical.
  if (tmplResult.usesNgClass) {
    imports.addCommon('NgClass');
  }
  // Template `@event.capture`/`.passive`/`.once` on a plain element is attached
  // by the RozieListen directive (Angular `(event)` cannot carry options).
  if (tmplResult.usesRozieListen) {
    imports.addRuntime('RozieListen');
  }
  // `.once` on a component event is gated by the RozieOnce directive.
  if (tmplResult.usesRozieOnce) {
    imports.addRuntime('RozieOnce');
  }
  if (tmplResult.usesNgStyle) {
    imports.addCommon('NgStyle');
  }

  // Plan 14-05 / D-01 — when the template lowered at least one `spreadBinding`
  // (`r-bind="<expr>"` or the synthesized `$attrs` auto-fallthrough), the
  // emitted component needs `inject` (for the shared `__rozieApplyAttrs`
  // IIFE's `Renderer2` injection), `Renderer2` (the safe imperative DOM API),
  // `ElementRef` (the `viewChild<ElementRef>(...)` generic),
  // `afterRenderEffect` (the post-render reactive subscriber — Phase 14.1 /
  // WR-A1: post-render ordering is load-bearing so the merged class/style
  // wins over the wrapper-author's own `[ngClass]` / `ɵɵstyleMap` bindings,
  // which re-fire after a plain `effect()` and clobber the merge), and
  // `viewChild` (the signal-based template-ref query). Same conditional-
  // import pattern as `hasDynamicSlotFiller`.
  if (tmplResult.hasSpreadBinding) {
    imports.add('inject');
    imports.add('Renderer2');
    imports.add('ElementRef');
    imports.add('afterRenderEffect');
    imports.add('viewChild');
  }

  // Quick task 260819-sg9 (Tier 2) — the `r-bind`/`$attrs` applier and
  // host-attrs reader now come from `@rozie/runtime-angular`
  // (`createRozieAttrApplier` / `createRozieHostAttrsReader`) instead of an
  // inlined IIFE pair. Gate on whether `emitSpreadBinding` actually PUSHED
  // the corresponding field decl onto `tmplResult.scriptInjections`
  // (`APPLY_ATTRS_FIELD_NAME` / `HOST_ATTRS_GETTER_NAME`), NOT on
  // `hasSpreadBinding` — that flag is also set on the standalone/test path
  // where `ctx.scriptInjections` is undefined and no decl is pushed at all,
  // so gating on it here would emit an import for a field that does not
  // exist. The two gates are INDEPENDENT: the applier fires for ANY spread
  // (literal or `$attrs`); the host reader fires only when the spread IS the
  // `$attrs` lowering — most tracked fixtures carry both (the default
  // `inherit-attrs` auto-fallthrough is itself an `$attrs` spread), but a
  // component that explicitly sets `inherit-attrs="false"` and only ever
  // writes a literal `r-bind` gets the applier alone.
  if (tmplResult.scriptInjections.some((si) => si.name === APPLY_ATTRS_FIELD_NAME)) {
    imports.addRuntime('createRozieAttrApplier');
  }
  if (tmplResult.scriptInjections.some((si) => si.name === HOST_ATTRS_GETTER_NAME)) {
    imports.addRuntime('createRozieHostAttrsReader');
  }

  // Plan 15-05 / D-13 — when the template lowered at least one dynamic
  // `ListenerSpreadIR`, the emitted component needs the same `inject` /
  // `Renderer2` / `ElementRef` / `effect` / `viewChild` surface as the
  // attribute spread, plus `DestroyRef` (for the per-spread one-time
  // `__rozieDestroyRef.onDestroy(...)` cleanup registration — D-14 contract).
  // `effect` (not `afterRenderEffect`) is sufficient here because listener
  // attach/detach has no class/style binding race the post-render scheduling
  // was solving for the attribute spread; standard `effect()` runs once per
  // reactive read change and is the right schedule for `addEventListener`.
  // Import overlap with `hasSpreadBinding` is deduped by the collector Set.
  if (tmplResult.hasListenerSpread) {
    imports.add('inject');
    imports.add('Renderer2');
    imports.add('ElementRef');
    imports.add('effect');
    imports.add('viewChild');
    imports.add('DestroyRef');
  }

  // Portal-slot primitive (Spike 003) — append `<ng-container #rozie_portalAnchor>`
  // to the rendered template so the ViewContainerRef query has an anchor to
  // read. The portal closure synthesized in ngAfterViewInit reads from this
  // anchor; without it `_portalAnchor()` returns undefined and every portal
  // mount silently no-ops.
  const finalTemplate =
    scriptResult.portalTemplateAppend.length > 0
      ? tmplResult.template + scriptResult.portalTemplateAppend
      : tmplResult.template;

  // 6. Build the @Component decorator.
  const decorator = emitDecorator(ir, {
    componentName: ir.name,
    template: finalTemplate,
    stylesArrayBody: styleResult.stylesArrayBody,
    portalStylesEntry: styleResult.portalStylesEntry,
    importedStylesEntries: [...cssImports.inlined.values()],
    hasSlots: ir.slots.length > 0,
    hasNgModel: tmplResult.hasNgModel,
    hasDynamicSlotFiller: tmplResult.hasDynamicSlotFiller,
    usesNgClass: tmplResult.usesNgClass,
    usesNgStyle: tmplResult.usesNgStyle,
    usesRozieListen: tmplResult.usesRozieListen,
    usesRozieOnce: tmplResult.usesRozieOnce,
    componentDecls: components,
    selfReferenced,
    // Phase 23 — gate providers: NG_VALUE_ACCESSOR + host: (focusout) on the
    // single CVA prop. Decorator branches on `cvaModelProp !== null`.
    cvaModelProp,
    // Phase 36 ($provide) — the per-key context `providers` entries, MERGED with
    // the CVA entry into a single `providers: [...]` array by emitDecorator
    // (Pitfall 2). Empty `[]` for non-context components → byte-identical
    // decorator.
    contextProviderEntries: scriptResult.contextProviderEntries,
  });

  // 7. Compose the class body. Insertion order:
  //    - existing classBody from emitScript (fields + constructor + computed + methods + guard)
  //    - listener field initializers (debounce/throttle wraps) — appended to fields
  //    - listener effect blocks — spliced into constructor body
  //    - template scriptInjections (debounce/throttle template-event wraps,
  //      guarded handler wrappers) — appended to fields
  //
  // Strategy: rather than re-parse the classBody string, we splice fragments
  // into well-known anchor positions. The classBody from emitScript has the
  // shape:
  //
  //   <field declarations>
  //
  //   constructor() {
  //     <existing constructor body>
  //   }
  //
  //   <computed properties>
  //
  //   <user methods>
  //
  //   [optional ngTemplateContextGuard]
  //
  // To inject listener effect blocks into the constructor body and add
  // listener/template field initializers, we splice both fragments into the
  // classBody string.
  let classBody = scriptResult.classBody;

  // Plan 15-05 / Phase 13 coordination — when emitTemplate's dynamic
  // listener-spread lowering needs the `__rozieDestroyRef.onDestroy(...)`
  // cleanup registration AND the class body does NOT already declare the
  // shared `private __rozieDestroyRef = inject(DestroyRef);` field (it would
  // already be there when the component uses `$onMount` paired-cleanup OR
  // portal slots — emitScript handles both of those sources directly via
  // `lifecycleNeedsDestroyRefField`), prepend the field declaration to the
  // template scriptInjections so the union site below produces exactly ONE
  // field declaration per component (the regression to avoid per memory
  // `project_rozie_angular_onmount_emit_bug`). The string-level "already
  // declares" check uses a literal-substring match against the emitted shape;
  // both emitScript's L895 emit and this synthesised emit use the same
  // canonical text so the dedupe is exact.
  const HOIST_DESTROY_REF_LINE = 'private __rozieDestroyRef = inject(DestroyRef);';
  const destroyRefAlreadyEmitted = classBody.includes(HOIST_DESTROY_REF_LINE);
  const destroyRefSynthesised: string[] = [];
  if (tmplResult.needsDestroyRefField && !destroyRefAlreadyEmitted) {
    destroyRefSynthesised.push(HOIST_DESTROY_REF_LINE);
  }

  // Inject `const renderer = inject(Renderer2);` at the top of constructor
  // body when listener effect blocks are present. The fragment is spliced
  // right after `constructor() {\n` and before the existing body.
  // Angular-only (template≠module scope) — alias every `<script>` VALUE-import
  // whose local name is referenced inside a template-context expression (the
  // emitted template OR the lowered `<listeners>` constructor body) to a
  // `protected readonly <name> = <name>;` component field. Angular AOT resolves
  // a bare template identifier against the component INSTANCE, but the import is
  // hoisted to module scope and is not a class member — so without the alias the
  // reference is `undefined` at runtime AND the import is tree-shaken (its only
  // use lives in the separate template compilation context). The field name ===
  // the import local name so the UNCHANGED bare template reference resolves
  // against `this` (Angular templates reference members bare); `readonly` (not
  // mutable) and `protected` (AOT template type-checking cannot see `private`).
  // Imports used ONLY in `<script>` (not referenced in any template/listener
  // expression) are NOT aliased — they already work via the module import; only
  // template-referenced value imports need this. Collision-guarded against
  // existing class members inside the detector. The other five targets emit
  // NOTHING new (this whole block is Angular-only), so their output stays
  // byte-identical.
  const templateReferencedImports = detectTemplateReferencedImports(
    scriptResult.valueImportNames,
    classMembers,
    ir,
  );

  const allFieldInjections: string[] = [
    ...destroyRefSynthesised,
    ...listenersResult.fieldInitializers.map((fi) => fi.decl),
    ...tmplResult.scriptInjections.map((si) => si.decl),
    // Quick task 260520-w18 bug class 6(ii) — expose well-known JS global
    // namespaces referenced in template expressions (e.g. `Math.round(...)`)
    // as component members so Angular's `strictTemplates` resolves them
    // against the class instead of failing TS2339.
    ...tmplResult.usedGlobals.map((g) => `protected readonly ${g} = ${g};`),
    // Angular-only — `<script>` value-imports referenced in template-context
    // expressions, aliased to a `protected readonly` field (see block above).
    ...templateReferencedImports.map((n) => `protected readonly ${n} = ${n};`),
    // Phase 26 (D-02) — the delegating `rozieDisplay` class method, synthesized
    // ONLY when an interpolation wrapped. The template calls it against `this`;
    // it forwards to the inlined module-scope `__rozieDisplay` (emitted below
    // via the interfaceDecls bucket). Both gated on the same flag so a
    // non-wrapping component stays byte-identical to pre-phase (SPEC-3).
    ...(tmplResult.hasDisplayWrap ? [DISPLAY_CLASS_METHOD] : []),
    // 260608-sya — the delegating `rozieAttr` class method, synthesized on the
    // SAME flag (a wrapped whole-value attr binding flips `hasDisplayWrap`).
    // `__rozieAttr` depends on `__rozieDisplay`, so both inline together.
    ...(tmplResult.hasDisplayWrap ? [ATTR_CLASS_METHOD] : []),
    // Quick task 260717-uvk — the self-contained `__rozieMergeStyle` class
    // method, synthesized ONLY when the template lowered an array-form
    // `:style` binding (detected via the `__rozieMergeStyle(` template
    // sentinel). Non-array-style components stay byte-identical.
    ...(tmplResult.usesMergeStyle ? [MERGE_STYLE_CLASS_METHOD] : []),
    // A `:class` value flattened through `rozieClass(...)` — the delegating
    // method, ONLY when the template uses it (other components unchanged).
    ...(tmplResult.usesRozieClass ? [CLASS_CLASS_METHOD] : []),
  ];

  // quick 261207-aqa review — a model write inside a TEMPLATE handler of an auto-CVA component
  // calls `__rozieCvaSet(...)` (and an `r-model` binding calls `__rozieCvaOnChange(...)`) FROM THE
  // TEMPLATE. A template type-check block cannot reach a `private` member (TS2341 under
  // strictTemplates), so when the emitted template uses either, `__rozieCvaOnChange` becomes
  // `protected` (as `__rozieCvaDisabled` already is) and the single-call write helper is added.
  // Gated on the template text so every other CVA component stays byte-identical.
  if (cvaModelProp !== null) {
    const usesCvaSet = finalTemplate.includes('__rozieCvaSet(');
    if (usesCvaSet) allFieldInjections.push(buildCvaTemplateSetMethod(cvaModelProp));
    if (usesCvaSet || finalTemplate.includes('__rozieCvaOnChange(')) {
      classBody = classBody.replace('private __rozieCvaOnChange:', 'protected __rozieCvaOnChange:');
    }
  }

  // Find the constructor block and splice the listener effects + renderer
  // setup INTO it. If no constructor exists yet (no script body, no
  // lifecycle, no listeners), synthesize one.
  if (listenersResult.constructorBody.length > 0) {
    const rendererSetup = `    const renderer = inject(Renderer2);`;
    const listenerBlock = `    ${listenersResult.constructorBody}`;

    if (/constructor\s*\(\s*\)\s*\{/.test(classBody)) {
      // Insert renderer + listener blocks right BEFORE the existing
      // constructor body's content. Match the constructor opening, then
      // splice content right after. Use a whitespace-flexible regex so a
      // future @babel/generator formatting change (extra space, compact flag,
      // etc.) does not silently drop the constructor injection. Closes WR-05.
      classBody = classBody.replace(
        /constructor\s*\(\s*\)\s*\{\n/,
        `constructor() {\n${rendererSetup}\n\n${listenerBlock}\n\n`,
      );
    } else {
      // No constructor — synthesize one.
      const synthesized = [`constructor() {`, rendererSetup, ``, listenerBlock, `}`].join('\n');
      // Append after field declarations (before any computed/method/guard sections).
      // Heuristic: append at end of fields section. Simplest — prepend before
      // first non-field block (computed/method/guard). For v1, prepend after
      // the first non-field newline. As a robust fallback, prepend the
      // synthesized constructor at the start of classBody.
      classBody = synthesized + '\n\n' + classBody;
    }
  }

  // Append additional field initializers (debounce/throttle wrappers from
  // listeners + template events, guarded handler methods). Place AFTER user
  // methods so they can reference them in arrow bodies if needed.
  if (allFieldInjections.length > 0) {
    classBody = classBody + '\n\n' + allFieldInjections.join('\n\n');
  }

  // quick 261207-aqa (Z-6) — the zone boundary's injected NgZone. Gated on the FINAL class
  // text, so every construct that references `__rozieNgZone` (wrapped `$onMount` / `$watch`,
  // `$emit` and model-write re-entry, portal views, `<listeners>` `$emit`) turns it on and a
  // component with none of them stays byte-identical (no `NgZone` import, no field). It is
  // declared FIRST among the class fields so no field initializer (the portal closure is a
  // class field) can reach a wrapped call before it exists. `NgZone` is the component's OWN
  // `@angular/core` import (never `@rozie/runtime-angular`): a foreign core copy would be a
  // different DI token, and prohibition 2 keeps runtime-free components runtime-free.
  let preambleSectionLines = scriptResult.preambleSectionLines;
  if (classBody.includes(ZONE_FIELD)) {
    imports.add('inject');
    imports.add('NgZone');
    // `preambleSectionLines` counts field entries + one blank separator + the constructor
    // header (see emitScript): a first field adds 2 lines when there were none, else 1.
    const hadFields = scriptResult.preambleSectionLines > 1;
    preambleSectionLines += hadFields ? 1 : 2;
    classBody = `${ZONE_FIELD_DECL}\n${hadFields ? '' : '\n'}${classBody}`;
  }

  // 8. Build the .ts shell.
  // Phase 06.1 Plan 01 (DX-04) — anchor MagicString at .rozie source bytes via
  // overwrite() over the <rozie> envelope's byte range. blockOffsets resolution:
  //   1. opts.blockOffsets (caller threaded splitBlocks result through)
  //   2. derive from opts.source via splitBlocks()
  //   3. degenerate empty BlockMap (legacy fallback path).
  let resolvedBlockOffsets: BlockMap;
  if (opts.blockOffsets !== undefined) {
    resolvedBlockOffsets = opts.blockOffsets;
  } else if (opts.source !== undefined) {
    resolvedBlockOffsets = splitBlocks(opts.source, opts.filename);
  } else {
    resolvedBlockOffsets = {};
  }

  // Phase 06.2 P2 (D-118): synthesize NAMED top-of-file component imports
  // (skipping self-entry — the class is in scope of its own decorator and
  // referenced via forwardRef(() => Self) in @Component({ imports: [...] })).
  const componentImportsLines: string[] = components
    .filter((decl) => decl.localName !== ir.name)
    .map((decl) => {
      const rewritten = rewriteRozieImport(decl.importPath, 'angular');
      return `import { ${decl.localName} } from '${rewritten}';`;
    });
  const componentImportsBlock =
    componentImportsLines.length > 0 ? componentImportsLines.join('\n') + '\n' : '';

  // Phase 26 (D-01-correction/D-02), reversed by Quick task 260819-qo8 — when
  // any interpolation wrapped, import `rozieDisplay`/`rozieAttr` (aliased
  // `__rozieDisplay`/`__rozieAttr`) from `@rozie/runtime-angular` instead of
  // inlining a module-scope copy. `imports.addRuntime()` is dedupe-safe and
  // the `.size > 0` render gate (`AngularImportCollector.render()`) is the
  // structural mechanism keeping a non-wrapping component byte-identical to
  // pre-260819-qo8 output (SPEC-3 / R12) — no other check re-verifies that.
  // 260608-sya — `rozieAttr` is added alongside `rozieDisplay` (it delegates
  // to it); both are gated on the SAME `hasDisplayWrap` flag (the attr swap
  // flips it too).
  if (tmplResult.hasDisplayWrap) {
    imports.addRuntime('rozieDisplay');
    imports.addRuntime('rozieAttr');
  }
  // Phase 36 ($provide/$inject), reversed by Quick task 260819-qo8 — when the
  // component uses the context primitive, import `rozieToken` from
  // `@rozie/runtime-angular` instead of inlining the module-scope helper +
  // `globalThis`-backed registry (D-1/REQ-28). Gated on
  // `scriptResult.needsRozieTokenHelper` so non-context components stay
  // import-free (R12).
  if (scriptResult.needsRozieTokenHelper) {
    imports.addRuntime('rozieToken');
  }
  // A flattened `:class` value — import `rozieClass` (aliased `__rozieClass`)
  // for the delegating class method above. Gated so other components stay
  // import-free.
  if (tmplResult.usesRozieClass) {
    imports.addRuntime('rozieClass');
  }
  const moduleDecls = scriptResult.interfaceDecls;

  const {
    ms,
    scriptOutputOffset,
    scriptMap: shellScriptMap,
    userCodeLineOffset,
  } = buildShell({
    // Phase 71 (r-keynav) — the ONLY non-`@angular/*` runtime import Angular
    // emits (`@rozie/runtime-keynav-core`'s `createKeynavStateMachine`[,
    // `normalizeClassTokens`]); empty string for the overwhelming majority of
    // components (no `r-keynav` root), so importLines stays byte-identical.
    importLines: imports.render() + scriptResult.keynavRuntimeImportLine,
    interfaceDecls: moduleDecls,
    decorator,
    componentName: ir.name,
    classBody,
    rozieSource: opts.source ?? '',
    blockOffsets: resolvedBlockOffsets,
    scriptMap: scriptResult.scriptMap,
    preambleSectionLines,
    componentImportsBlock,
    userImports: scriptResult.userImports,
  });

  const code = ms.toString();

  // 9. Phase 06.1 P2 (D-109): composeSourceMap chains shell map + scriptMap
  // via composeMaps(). Pass userCodeLineOffset so the semicolon-prefix VLQ
  // shift aligns script map generated lines with actual .ts output lines.
  const map =
    opts.filename !== undefined && opts.source !== undefined
      ? composeSourceMap(ms, {
          filename: opts.filename,
          source: opts.source,
          scriptMap: shellScriptMap,
          scriptOutputOffset,
          userCodeLineOffset,
          // Phase 55 Plan 03 (SC-2): spliced `.rzts` line-restore table.
          partialLineOffsets: buildPartialLineOffsets(ir.setupBody.scriptProgram),
        })
      : null;

  return {
    code,
    map,
    diagnostics: [
      ...scriptResult.diagnostics,
      ...tmplResult.diagnostics,
      ...listenersResult.diagnostics,
      ...styleResult.diagnostics,
      ...cssImports.diagnostics,
      ...cvaDiagnostics,
    ],
  };
}

const CSS_IMPORT_FAILURE: Record<'unresolved' | 'unreadable' | 'relative-url' | 'nested-import', string> = {
  unresolved: 'it could not be resolved from this file',
  unreadable: 'it could not be read',
  'relative-url': 'it contains a relative url(), which only resolves from the sheet\'s own path',
  'nested-import': 'it contains an @import, which only resolves from the sheet\'s own path',
};

/**
 * Resolve + read each bare `import '<spec>.css'` in the component's script (first
 * occurrence wins; import order kept) and globalize it for the `styles` array.
 * Returns specifier → ready-to-embed CSS for the ones inlined, plus a ROZ726
 * warning for each that keeps its import.
 */
function inlineCssSideEffectImports(
  ir: IRComponent,
  filename: string | undefined,
): { inlined: Map<string, string>; diagnostics: Diagnostic[] } {
  const inlined = new Map<string, string>();
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<string>();
  for (const stmt of ir.setupBody.scriptProgram.program.body) {
    if (!isBareCssSideEffectImport(stmt)) continue;
    const spec = stmt.source.value;
    if (seen.has(spec)) continue;
    seen.add(spec);
    const read = readCssSideEffectImport(spec, filename);
    if (read.ok) {
      inlined.set(spec, globalizeImportedCss(read.css));
      continue;
    }
    diagnostics.push({
      code: RozieErrorCode.TARGET_ANGULAR_CSS_IMPORT_NOT_INLINED,
      severity: 'warning',
      message: `'${spec}' was not inlined into the Angular component's styles: ${CSS_IMPORT_FAILURE[read.reason]}. The import is kept, so the Angular CLI application builder will not apply it`,
      loc: { start: stmt.start ?? 0, end: stmt.end ?? 0 },
      ...(filename !== undefined ? { filename } : {}),
      hint: "Add the sheet to angular.json's build `styles`, or import it from the app.",
    });
  }
  return { inlined, diagnostics };
}
