/**
 * threadParamTypes — Phase 07.2 Plan 01 Task 3 (R4 + R7).
 *
 * Post-pass that walks the lowered IR template, resolves each component-tag's
 * (or self-recursive tag's) producer across three branches — 'self' → the
 * consumer's own IR, a PUBLISHED cross-package specifier → the compiled
 * `rozie-manifest.json` surface, otherwise → `resolveProducerPath` + the
 * `.rozie` `IRCache` — and threads TWO producer facts onto the consuming
 * component-tag node (quick task 260811-trz, D-02):
 *
 *   - `filler.paramTypes` — for each consumer `SlotFillerDecl`, from the
 *     producer's matching `SlotDecl.paramTypes` (R4 type-flow). Also
 *     validates that consumer scoped-param names exist in the producer
 *     `SlotDecl.params` — mismatches push ROZ947 `SCOPED_PARAM_MISMATCH`
 *     (D-09). When the producer doesn't declare the filled slot at all,
 *     pushes ROZ941 `UNKNOWN_SLOT_NAME` (warning per D-08).
 *   - `node.producerEmits` — the producer's RAW authored `$emit` names,
 *     verbatim, when non-empty (D-01). Threaded for EVERY resolved
 *     component/self tag, independent of whether it has slot fillers — this
 *     is why producer resolution runs unconditionally now, not gated behind
 *     "has slot fillers" as it was before this task.
 *   - `node.producerProps` — the producer's DECLARED prop names, verbatim,
 *     when non-empty (quick task 260812-2ur). The exact prop-side sibling of
 *     `producerEmits`: same three branches, same non-empty gate, same
 *     placement before the slot-filler early-return. Consumed by the
 *     react/svelte/solid attribute emitters to decide whether a kebab-spelled
 *     consumer attribute is a declared prop (convert to the declared
 *     camelCase key) or a genuine passthrough attribute (preserve).
 *
 * DIAGNOSTIC-GATING INVARIANT (read before touching the guard below): making
 * producer resolution run unconditionally means a component tag with NO slot
 * fillers can now reach a resolution-failure branch that was previously
 * unreachable for it. `CROSS_PACKAGE_LOOKUP_FAILED` (ROZ945) and the
 * manifest-error branch are BOTH `severity: 'error'` — newly firing either
 * for a no-filler tag would hard-fail compiles that pass today. Both
 * diagnostic pushes are therefore gated on a local `hasSlotFillers` boolean,
 * computed once per node before resolution: a no-filler tag with an
 * unresolvable producer degrades SILENTLY (no `producerEmits`, no
 * `producerProps`, no diagnostic) — a filler-bearing tag still gets the
 * diagnostic exactly as before. The prop-side `producerProps` field (quick
 * task 260812-2ur) obeys the IDENTICAL gate — it adds no diagnostic of its
 * own and changes no existing one. Do not "simplify" this gate back to an
 * unconditional push; the two halves of this invariant are each pinned by
 * dedicated tests (`threadProducerEmits.test.ts` T6 / T7 and
 * `threadProducerProps.test.ts` T6 / T7).
 *
 * The `if (producerEmits.length > 0)` branch that threads
 * `node.producerEmits` also hosts the ROZ998 UNMATCHED_COMPONENT_LISTENER
 * check (quick task 260812-i67) — deliberately nested INSIDE that branch,
 * NOT hoisted before it, NOT moved after the slot-filler early-return.
 * WHY: an UNRESOLVED callee (resolver miss, cycle,
 * parse failure, manifest failure) and a resolved callee that declares ZERO
 * emits are both structurally UNREACHABLE by the check — `producerEmits` is
 * empty on those paths, so the branch never runs. That structural
 * unreachability is what keeps case 1 of the unmatched-listener todo
 * (`angular-event-name-unmatched-listener-no-diagnostic.md`) deliberately
 * silent: a listener on a callee the compiler could not resolve produces
 * BYTE-IDENTICAL diagnostics to before this change. A tag with no authored
 * listeners iterates an empty `node.events` array and stays silent for free.
 * Do NOT hoist the listener loop out of the non-empty-producerEmits branch —
 * doing so would re-open the false-positive surface D-06 documented (every
 * unresolved callee's listeners would suddenly warn) and is pinned by the
 * unresolved-callee case in `unmatchedComponentListener.test.ts`.
 *
 * When the cache returns null (cycle, parse failure, or unreadable file), this
 * pass silently degrades — type-flow and `producerEmits` become empty for
 * that consumer but the compile succeeds (collected-not-thrown discipline).
 * This silent-degrade behavior is unchanged by this task.
 *
 * Per D-08: NEVER throws. All failures push a diagnostic and continue.
 *
 * Per RESEARCH Pitfall 3: this pass consumes ONLY `SlotDecl.paramTypes`
 * (a `TSType[]`), never `SlotDecl.sourceLoc`. Producer source locations are
 * informational and do NOT flow into consumer-side IR.
 *
 * @experimental — shape may change before v1.0
 */
import * as t from '@babel/types';
import type { IRComponent, SlotDecl, TemplateNode } from './types.js';
import type { Diagnostic } from '../diagnostics/Diagnostic.js';
import { RozieErrorCode } from '../diagnostics/codes.js';
import { canonicalEventKey } from '../diagnostics/canonicalEventKey.js';
import { didYouMean } from '../diagnostics/didYouMean.js';
import { isKnownNonEmitEvent } from '../diagnostics/nativeDomEvents.js';
import type { IRCache } from './cache.js';
import type { ProducerResolver } from '../resolver/index.js';
import type { RozieTarget } from '../codegen/rewriteRozieImport.js';
// Phase 75 Plan 02 (COMP-04 bounded exception) — for a PUBLISHED cross-package
// specifier, thread producer slots/props from the compiled rozie-manifest.json
// (D-09) instead of resolveProducerPath + IRCache. Local `.rozie` specifiers
// are UNCHANGED — see the isPublishedSpecifier branch below.
import { isPublishedSpecifier, resolveManifestProducer } from '../manifest/index.js';
import { inlineEmptyWholeScope } from './renameWholeScopeBindings.js';
import {
  exportedTypeNamesFromSource,
  referencedTypeNames,
} from '../codegen/collectFillerTypeImports.js';

/**
 * Recursive template walker: visit every TemplateNode in source order.
 */
function walkTemplate(
  node: TemplateNode | null,
  visit: (n: TemplateNode) => void,
): void {
  if (node === null) return;
  visit(node);
  switch (node.type) {
    case 'TemplateElement':
      for (const child of node.children) walkTemplate(child, visit);
      // Also walk into slot-filler bodies so re-projection / nested
      // component-tag fills are reached.
      if (node.slotFillers) {
        for (const filler of node.slotFillers) {
          for (const child of filler.body) walkTemplate(child, visit);
        }
      }
      break;
    case 'TemplateConditional':
      for (const branch of node.branches) {
        for (const child of branch.body) walkTemplate(child, visit);
      }
      break;
    case 'TemplateLoop':
      for (const child of node.body) walkTemplate(child, visit);
      break;
    case 'TemplateSlotInvocation':
      for (const child of node.fallback) walkTemplate(child, visit);
      break;
    case 'TemplateFragment':
      for (const child of node.children) walkTemplate(child, visit);
      break;
    case 'TemplateInterpolation':
    case 'TemplateStaticText':
      break;
  }
}

/**
 * Phase 07.2 Plan 05 — collect re-projection sites.
 *
 * Walks the IR's template and gathers TemplateSlotInvocationIR nodes by
 * context. Used by ROZ943 emission to flag fill-body slots whose name is
 * NEVER declared at producer-side (context='declaration') in the same
 * component's template.
 *
 * Returns:
 *   - declaredNames: set of slot names that appear with context='declaration'
 *   - reprojections: array of { slotName, loc } for slots with context='fill-body'
 */
function collectSlotInvocationsByContext(
  rootTemplate: TemplateNode | null,
): {
  declaredNames: Set<string>;
  reprojections: Array<{ slotName: string; loc: { start: number; end: number } }>;
} {
  const declaredNames = new Set<string>();
  const reprojections: Array<{
    slotName: string;
    loc: { start: number; end: number };
  }> = [];
  walkTemplate(rootTemplate, (n) => {
    if (n.type !== 'TemplateSlotInvocation') return;
    if (n.context === 'declaration') {
      declaredNames.add(n.slotName);
    } else if (n.context === 'fill-body') {
      reprojections.push({ slotName: n.slotName, loc: n.sourceLoc });
    }
  });
  return { declaredNames, reprojections };
}

/**
 * Phase 07.2 Plan 05 — check whether a SlotFillerDecl.body contains any
 * re-projection (a `<slot>` invocation with context='fill-body'). Used by
 * ROZ944 to differentiate the "pointless re-projection" case from the
 * generic ROZ941 unknown-slot-name warning.
 */
function bodyContainsReprojection(body: readonly TemplateNode[]): boolean {
  let found = false;
  for (const child of body) {
    walkTemplate(child, (n) => {
      if (
        n.type === 'TemplateSlotInvocation' &&
        n.context === 'fill-body'
      ) {
        found = true;
      }
    });
    if (found) return true;
  }
  return false;
}

/**
 * Thread producer paramTypes onto consumer SlotFillerDecl.paramTypes for every
 * component-tag fill in `ir.template`. Emits ROZ941 / ROZ945 / ROZ947 per D-08.
 *
 * Mutates `ir` in place (the lowerer produces a fresh IR per call so this is
 * safe). Mutates `diagnostics` by pushing.
 *
 * @param ir            - the consumer's lowered IRComponent
 * @param consumerPath  - absolute path of the consumer `.rozie` file (used for
 *   the cache reverse-dep edge + resolver `fromFile` argument)
 * @param cache         - per-compiler-instance IRCache (D-01)
 * @param resolver      - per-compiler-instance ProducerResolver (D-02 / D-12)
 * @param target        - the per-call compile target (Phase 75 Plan 02 —
 *   selects the derived per-target package for a PUBLISHED specifier; D-09)
 * @param diagnostics   - accumulator
 */
export function threadParamTypes(
  ir: IRComponent,
  consumerPath: string,
  cache: IRCache,
  resolver: ProducerResolver,
  target: RozieTarget,
  diagnostics: Diagnostic[],
): void {
  // Phase 07.2 Plan 05 — ROZ943 REPROJECTION_UNDECLARED_WRAPPER_SLOT.
  //
  // Walk the wrapper's template and check each fill-body slot invocation
  // against ir.slots (the declared, consumer-fillable slot surface).
  // ROZ943 fires when a fill-body `<slot name="X">` references a name that
  // does NOT appear in ir.slots — i.e., the consumer cannot fill X because
  // X is not a declared slot.
  //
  // Under current `lowerSlots` semantics, fill-body slots are lifted into
  // ir.slots regardless of context — so the simple wrapper-with-only-fill-
  // body-slot pattern (consumer-re-projection.fixture) does NOT fire
  // ROZ943: the fill-body slot IS in ir.slots. This means ROZ943 is mostly
  // reserved for typo protection in adversarial / synthetic IR cases (or
  // future stricter lowering that excludes fill-body slots from the
  // declared surface).
  const declaredSlotNames = new Set(ir.slots.map((s) => s.name));
  const { reprojections } = collectSlotInvocationsByContext(ir.template);
  for (const reproj of reprojections) {
    if (!declaredSlotNames.has(reproj.slotName)) {
      diagnostics.push({
        code: RozieErrorCode.REPROJECTION_UNDECLARED_WRAPPER_SLOT,
        severity: 'error',
        message: `<slot name="${
          reproj.slotName || 'default'
        }"> inside a fill body has no matching slot declaration in this component — the wrapper does not expose '${
          reproj.slotName || 'default'
        }' to its consumer, so the re-projection is unreachable.`,
        loc: reproj.loc,
        hint:
          `Add a top-level <slot name="${
            reproj.slotName || 'default'
          }"> to expose '${
            reproj.slotName || 'default'
          }' to consumers, or fix the slot name to match an existing declaration.`,
      });
    }
  }

  walkTemplate(ir.template, (node) => {
    if (node.type !== 'TemplateElement') return;
    if (node.tagKind !== 'component' && node.tagKind !== 'self') return;

    // Quick task 260811-trz (D-02) — computed BEFORE producer resolution so
    // both diagnostic-push sites below can gate on it. See the module
    // docstring's DIAGNOSTIC-GATING INVARIANT section.
    const hasSlotFillers =
      node.slotFillers !== undefined && node.slotFillers.length > 0;

    // 'self' tagKind references the outer-name component (recursion case) —
    // the producer is the consumer itself. Skip resolver+cache; use ir.slots
    // / ir.props / ir.emits directly. Unlike 'component', 'self' NEVER sets
    // `componentRef` (see lowerTemplate.ts's `annotateTagKind`), so the
    // componentRef guard below is scoped to the 'component' branch only —
    // gating it unconditionally (as a top-level check before this branch)
    // would silently skip every self-recursive tag.
    let producerSlots: readonly SlotDecl[];
    let producerProps: readonly { name: string }[];
    let producerEmits: readonly string[];
    // Names the producer's `<types>` block exports — a threaded authored
    // param type referencing one needs an `import type` in the consumer
    // (`filler.paramTypeImports`). Lazily computed; 'self' needs none (the
    // names are declared in this very module).
    let producerTypeNames: () => ReadonlySet<string> = () => new Set();
    if (node.tagKind === 'self') {
      producerSlots = ir.slots;
      producerProps = ir.props;
      producerEmits = ir.emits;
    } else {
      const componentRef = node.componentRef;
      if (componentRef === undefined) return;

      if (isPublishedSpecifier(componentRef.importPath)) {
        // Phase 75 Plan 02 (COMP-04 bounded exception) — PUBLISHED cross-package
        // specifier: thread producer slots/props/emits from the compiled
        // rozie-manifest.json (D-08/D-09/D-10) instead of resolveProducerPath +
        // IRCache. No `.rozie` producer source is read for this branch.
        const { surface, error } = resolveManifestProducer({
          specifier: componentRef.importPath,
          target,
          fromFile: consumerPath,
          resolver,
        });
        if (error !== null) {
          // Quick task 260811-trz (D-02 / T6-T7) — producer resolution now
          // runs for EVERY component tag, including ones with no slot
          // fillers (previously unreached). Gate on hasSlotFillers so a
          // no-filler tag's diagnostic surface stays byte-identical to
          // before this restructure (T6); a filler-bearing tag still gets
          // the diagnostic exactly as before (T7 — no over-suppression).
          if (hasSlotFillers) {
            diagnostics.push({
              code: error.code,
              severity: 'error',
              message: error.message,
              loc: componentRef.sourceLoc,
              hint: 'Verify the per-target package is installed as a dependency and ships a compatible rozie-manifest.json.',
            });
          }
          return;
        }
        // parseManifest never returns { surface: null, error: null } — but
        // narrow defensively rather than assert, per D-08 collected-not-thrown.
        if (surface === null) return;
        producerSlots = surface.slots;
        producerProps = surface.props;
        producerEmits = surface.emits;
        const typesSource = surface.types;
        producerTypeNames = () =>
          new Set(typesSource == null ? [] : exportedTypeNamesFromSource(typesSource));
      } else {
        const resolvedPath = resolver.resolveProducerPath(
          componentRef.importPath,
          consumerPath,
        );
        if (resolvedPath === null) {
          // Quick task 260811-trz (D-02 / T6-T7) — SAME diagnostic-gating
          // invariant as the manifest-error branch above.
          if (hasSlotFillers) {
            diagnostics.push({
              code: RozieErrorCode.CROSS_PACKAGE_LOOKUP_FAILED,
              severity: 'error',
              message: `Cannot resolve <components> import '${componentRef.importPath}' from '${consumerPath}'.`,
              loc: componentRef.sourceLoc,
              hint: 'Verify the path exists and is reachable via tsconfig "paths" / Node module resolution / npm install.',
            });
          }
          return;
        }
        const producerIR = cache.getIRComponent(resolvedPath, consumerPath);
        if (producerIR === null) return; // cycle or parse failure — silent degrade (unchanged)
        producerSlots = producerIR.slots;
        producerProps = producerIR.props;
        producerEmits = producerIR.emits;
        const exported = producerIR.types?.exportedNames ?? [];
        producerTypeNames = () => new Set(exported);
      }
    }

    const producerSlotsByName = new Map(
      producerSlots.map((s) => [s.name, s] as const),
    );
    const producerPropNames = new Set(producerProps.map((p) => p.name));
    // Quick task 260811-trz — a human-readable producer label for the
    // filler-loop diagnostic messages below. `node.componentRef` is
    // undefined for 'self' tagKind by construction (see the branch above),
    // so those messages cannot dereference `.importPath` unconditionally —
    // this label substitutes the component's own name for the self case.
    const producerLabel =
      node.tagKind === 'self'
        ? `<self recursion: ${ir.name}>`
        : (node.componentRef?.importPath ?? '<unresolved producer>');

    // Phase 79-07 (R2 / R7d / AC-6 / AC-13) — build the family-prefix
    // candidate list ONCE per producer resolution, not per fill. An empty
    // or absent `namePrefix` is excluded HERE, before selection, never
    // filtered afterward — an empty prefix would match every fill (T-79-14).
    // A producer with zero dynamic-name slots leaves `dynamicFamilies` empty,
    // so every downstream branch below falls straight through to the
    // pre-phase behavior untouched (AC-13).
    //
    // Task 2 — ROZ093 duplicate-prefix detection also happens HERE, once
    // per producer, rather than being re-triggered by every unmatched fill
    // in the loop below — two producer <slot>s deriving an identical
    // `namePrefix` is a hard error so a tie is never silently resolved by
    // declaration order (T-79-15).
    //
    // Phase 88 Plan 04 (D-04b) — a duplicate prefix is exempted from ROZ093
    // when BOTH declarations carry an identical scoped-param signature (same
    // param names, same order). This is the legitimate three-tier-precedence
    // shape a mutually-exclusive branch ladder produces (e.g. a sortable-arm
    // and non-sortable-arm each declaring `colHeader-${columnId}` with the
    // exact same :columnId/:column/:label params) — only ONE branch ever
    // renders for a given column at runtime, and since the param shapes
    // match byte-for-byte, a consumer fill matching the prefix resolves to
    // exactly ONE type regardless of which branch is live: there is no
    // "which family?" ambiguity for ROZ093 to protect against. A prefix
    // collision between declarations with DIFFERENT param shapes (the
    // original T-79-15 hazard — genuinely no way to know which shape a
    // consumer fill should be typed against) still hard-errors exactly as
    // before. `dynamicFamilies` keeps only the FIRST-declared SlotDecl per
    // prefix either way — downstream family-matching only needs one
    // representative per prefix, never a duplicate entry.
    const dynamicFamilies: SlotDecl[] = [];
    const seenPrefixes = new Map<string, SlotDecl>();
    for (const slot of producerSlots) {
      const prefix = slot.namePrefix;
      if (prefix === undefined || prefix.length === 0) continue;
      const firstDeclared = seenPrefixes.get(prefix);
      if (firstDeclared !== undefined) {
        const sameParamShape =
          firstDeclared.params.length === slot.params.length &&
          firstDeclared.params.every((p, i) => p.name === slot.params[i]?.name);
        if (sameParamShape) continue;
        diagnostics.push({
          code: RozieErrorCode.SLOT_FAMILY_PREFIX_DUPLICATE,
          severity: 'error',
          message: `Two <slot :name> declarations in ${producerLabel} derive the identical family prefix '${prefix}' — a consumer fill matching '${prefix}' would have no unique family to resolve to.`,
          loc: slot.sourceLoc,
          hint: `Give one of the two ':name' template literals a distinct leading quasi so their families don't collide.`,
          related: [
            {
              message: `first '${prefix}' family declared here`,
              loc: firstDeclared.sourceLoc,
            },
          ],
        });
        continue;
      }
      seenPrefixes.set(prefix, slot);
      dynamicFamilies.push(slot);
    }

    // Quick task 260811-trz (D-01) — thread the callee's raw declared emit
    // names onto this component/self tag when non-empty (absent, not `[]`,
    // otherwise — keeps IR for every non-emitting producer byte-identical).
    // Populated regardless of slot-filler presence: T2's load-bearing
    // no-filler assertion is exactly this line running before the
    // slot-filler early-return below.
    if (producerEmits.length > 0) {
      node.producerEmits = producerEmits;

      // Quick task 260812-i67 (ROZ998) — flag a consumer listener on this
      // RESOLVED, emit-declaring callee that matches no declared emit. Nested
      // INSIDE this non-empty-producerEmits branch on purpose — see the
      // module docstring's DIAGNOSTIC-GATING INVARIANT section before moving
      // it. Matching mirrors the Angular target's resolveEventBindingName
      // exactly: exact string first, then `canonicalEventKey` equivalence
      // (pinned to sanitizeEventName by the agreement test) — a listener that
      // resolves on the targets must stay silent here. The RAW authored name
      // is what feeds the native-DOM / Rozie-synthetic allowlist: `@click` on
      // a component tag binds the native bubbling event and is correct.
      const declaredCanonical = new Set(
        producerEmits.map((e) => canonicalEventKey(e)),
      );
      for (const listener of node.events) {
        const raw = listener.event;
        if (producerEmits.includes(raw)) continue;
        if (declaredCanonical.has(canonicalEventKey(raw))) continue;
        if (isKnownNonEmitEvent(raw)) continue;
        const suggestion = didYouMean(raw, producerEmits);
        const declaredList = [...producerEmits]
          .sort()
          .map((e) => `'${e}'`)
          .join(', ');
        diagnostics.push({
          code: RozieErrorCode.UNMATCHED_COMPONENT_LISTENER,
          severity: 'warning',
          message: `@${raw} on ${producerLabel} matches no event the callee declares — the listener will never fire from a declared $emit (and '${raw}' is not a native DOM event).`,
          loc: listener.sourceLoc,
          hint: `${suggestion !== null ? `Did you mean '${suggestion}'? ` : ''}${producerLabel} declares: ${declaredList}.`,
        });
      }
    }

    // Quick task 260812-2ur — the prop-side sibling of the emit line above:
    // thread the callee's DECLARED prop names when non-empty (absent, not
    // `[]`, otherwise — keeps IR for every prop-less producer byte-identical).
    // Same load-bearing placement: before the slot-filler early-return, so
    // no-filler tags (the common composition case) get it too.
    if (producerProps.length > 0) {
      node.producerProps = producerProps.map((p) => p.name);
    }

    if (!node.slotFillers || node.slotFillers.length === 0) return;

    for (const filler of node.slotFillers) {
      // Dynamic-name fills cannot be statically matched against a producer
      // slot — skip silently (D-05: runtime miss falls back to producer's
      // defaultContent).
      if (filler.isDynamic) continue;

      const exactMatch = producerSlotsByName.get(filler.name);
      let matchingSlot: SlotDecl | undefined = exactMatch;

      // Phase 79-07 (R2 / AC-6) — family-matching second pass. Only runs
      // when the exact-name lookup above missed: an exact match ALWAYS
      // short-circuits before this runs at all, so `#cell-total` against a
      // producer declaring both a static `cell-total` slot AND a `cell-`
      // family threads the static slot's types and never sets
      // `matchedFamily`. Longest-prefix-wins, measured by string length —
      // ties are impossible because ROZ093 (above) already hard-errors on
      // any duplicate `namePrefix` before this point is ever reached.
      if (matchingSlot === undefined && dynamicFamilies.length > 0) {
        let bestPrefixLength = -1;
        for (const family of dynamicFamilies) {
          const prefix = family.namePrefix as string;
          if (!filler.name.startsWith(prefix)) continue;
          if (prefix.length > bestPrefixLength) {
            matchingSlot = family;
            bestPrefixLength = prefix.length;
          }
        }
        // Additive-field discipline (matches dynamicNameExpr/namePrefix
        // precedent) — assigned only on a hit, never as explicit `false` or
        // `undefined`.
        if (matchingSlot !== undefined) {
          filler.matchedFamily = true;
        }
      }

      if (matchingSlot === undefined) {
        // Task 2 (AC-7) — name every non-empty prefix that was tried, sorted
        // for a deterministic message. AC-13 — a producer with zero dynamic-
        // name slots (dynamicFamilies empty) appends NO clause at all, so
        // the message stays character-for-character identical to pre-phase.
        const triedPrefixesClause =
          dynamicFamilies.length > 0
            ? ` Tried dynamic-name families: ${[
                ...new Set(dynamicFamilies.map((s) => s.namePrefix as string)),
              ]
                .sort()
                .map((p) => `'${p}'`)
                .join(', ')}.`
            : '';
        diagnostics.push({
          code: RozieErrorCode.UNKNOWN_SLOT_NAME,
          severity: 'warning',
          message: `<template #${
            filler.name || 'default'
          }> does not match any slot declared by ${producerLabel}.${triedPrefixesClause}`,
          loc: filler.sourceLoc,
        });
        // Phase 07.2 Plan 05 — ROZ944 REPROJECTION_UNDECLARED_INNER_SLOT.
        // When the wrapper's fill body for an undeclared inner slot contains
        // a `<slot>` re-projection, that re-projection is doubly pointless:
        // (a) ROZ941 already warns the fill goes nowhere on the inner;
        // (b) the re-projection wiring is wasted code.
        if (bodyContainsReprojection(filler.body)) {
          diagnostics.push({
            code: RozieErrorCode.REPROJECTION_UNDECLARED_INNER_SLOT,
            severity: 'warning',
            message: `<template #${
              filler.name || 'default'
            }> contains a <slot> re-projection but ${
              producerLabel
            } does not declare a '${
              filler.name || 'default'
            }' slot — the re-projection is pointless because the fill itself never reaches the inner producer.`,
            loc: filler.sourceLoc,
            hint:
              `Either remove the <template #${
                filler.name || 'default'
              }> fill or add a matching <slot name="${
                filler.name || 'default'
              }"> declaration to ${producerLabel}.`,
          });
        }
        continue;
      }

      // Phase 07.5 — thread producer SlotDecl.isPortal + scope-param-count onto consumer
      // SlotFillerDecl, so per-target emitters can switch between function-prop and
      // light-DOM emit paths without re-walking the producer IR at emit time.
      // WR-05 (Phase 07.5 review): symmetric assignment — the producer slot is the
      // single source of truth for the consumer-side flag, so always overwrite from
      // matchingSlot. The one-way `if (... === true) filler.isPortal = true` form
      // would leak a stale `true` across re-threads (watch-mode loops) if an
      // upstream pass ever pre-seeded the filler.
      filler.isPortal = matchingSlot.isPortal === true;
      filler.producerSlotParamCount = matchingSlot.params.length;
      // Round 4c (C8) — a whole-scope fill (`#name="scope"`) of a slot that declares no params:
      // the producer passes nothing, so the scope is `{}` and the fill keeps the no-param shape.
      // A portal is excluded: its scope is whatever the author passes to `$portals.x(el, scope)`.
      if (matchingSlot.params.length === 0 && matchingSlot.isPortal !== true) {
        inlineEmptyWholeScope(filler);
      }
      // Phase 33 / REQ-26 — thread the producer slot's opt-in `reactive` flag so
      // the Solid consumer-side filler can switch to the accessor-scope form (the
      // reactive portal passes scope as a `() => scope` accessor, not a
      // pre-destructured value). Symmetric overwrite (WR-05 rationale) — the
      // producer slot is the single source of truth. Non-Solid targets ignore it.
      filler.isReactive = matchingSlot.isReactive === true;
      // Lit-target member disambiguation: when the producer declares a same-named
      // prop, its portal-slot @property bridge member is suffixed with `Slot`
      // (collision-gated). The Lit consumer must emit `.<name>Slot=` to match.
      // Symmetric overwrite (WR-05 rationale) — producer is source of truth.
      filler.producerPropCollision =
        filler.name !== '' && producerPropNames.has(filler.name);

      // R4 — thread producer paramTypes onto consumer, RE-ALIGNED to the
      // filler's own params by NAME. `SlotDecl.paramTypes` is index-aligned to
      // the PRODUCER's `params`; a consumer may destructure a subset or a
      // reordering (`#row="{ tone }"`), and every consumer of
      // `SlotFillerDecl.paramTypes` indexes it by the FILLER param's position.
      // Typed public surface P1: once authored `:param-types` flow here, a
      // positional copy would hand `tone` the type of the producer's first
      // param. A filler param the producer does not declare (ROZ947, below)
      // gets the `any` floor.
      if (matchingSlot.paramTypes !== undefined) {
        const producerTypes = matchingSlot.paramTypes;
        filler.paramTypes = filler.params.map((fp) => {
          const idx = matchingSlot.params.findIndex((p) => p.name === fp.name);
          const ty = idx >= 0 ? producerTypes[idx] : undefined;
          return ty ?? t.tsAnyKeyword();
        });
        if (matchingSlot.paramTypesAuthored === true) {
          filler.paramTypesAuthored = true;
        } else {
          delete filler.paramTypesAuthored;
        }
        // Producer-`<types>` names the threaded types reference (symmetric —
        // absent when none, so every other filler's IR is byte-identical).
        const typeImports =
          filler.paramTypesAuthored === true
            ? referencedTypeNames(filler.paramTypes, producerTypeNames())
            : [];
        if (typeImports.length > 0) filler.paramTypeImports = typeImports;
        else delete filler.paramTypeImports;
      } else {
        // Symmetric (WR-05): a re-thread against a producer that no longer
        // carries paramTypes must not leave a previous thread's types behind
        // (typed-surface P1 final wave L6).
        delete filler.paramTypes;
        delete filler.paramTypesAuthored;
        delete filler.paramTypeImports;
      }

      // D-09 / ROZ947 — validate consumer scoped-param names against producer
      // SlotDecl.params. The producer param set is the source of truth; the
      // consumer must destructure from that set.
      if (filler.params.length > 0) {
        const producerParamNames = new Set(
          matchingSlot.params.map((p) => p.name),
        );
        for (const consumerParam of filler.params) {
          if (!producerParamNames.has(consumerParam.name)) {
            diagnostics.push({
              code: RozieErrorCode.SCOPED_PARAM_MISMATCH,
              severity: 'error',
              message: `Scoped param '${consumerParam.name}' is not declared by producer slot '${
                filler.name || 'default'
              }' in ${producerLabel}.`,
              loc: consumerParam.sourceLoc,
              hint:
                matchingSlot.params.length > 0
                  ? `Producer declares: ${matchingSlot.params
                      .map((p) => `'${p.name}'`)
                      .join(', ')}.`
                  : `Producer slot '${filler.name || 'default'}' declares no scoped params.`,
            });
          }
        }
      }
    }
  });
}
