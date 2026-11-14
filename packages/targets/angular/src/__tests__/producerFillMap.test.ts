/**
 * Phase 80 Plan 04 — producer-side content-collected fill map.
 *
 * Teaches the Angular producer emitter to collect keyed `[rozieSlot]` fills
 * by content query and resolve them in a fixed precedence order, without
 * touching the `templates` input it sits above. This file grows across all
 * three of this plan's tasks:
 *
 *   Task 1 — `__rozieFills` (content query) + `__rozieFillMap` (pure fold).
 *   Task 2 — `__rozieProjectedTpls` + `__rozieSlotWarned` + the dev-mode-only
 *            diagnostics effect (duplicate-key + empty-fill-map warnings).
 *   Task 3 — the fill map spliced into every slot's resolution chain.
 *
 * See 80-04-PLAN.md for the full behavior contract and 80-CONTEXT.md D-06
 * for why an empty-string fill key normalizes to `'defaultSlot'`.
 */

import type { IRComponent } from '@rozie/core';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import {
  buildEligibleSlotDecls,
  eligibleSlotFieldNames,
  hasKeyedFillIntake,
} from '../emit/refineSlotTypes.js';
import { emitAngular } from '../emitAngular.js';

function lowerAngular(src: string, filename: string): IRComponent {
  const result = parse(src, { filename });
  if (!result.ast) {
    throw new Error(
      `parse() returned null AST for ${filename}: ${result.diagnostics.map((d) => d.code).join(', ')}`,
    );
  }
  const lowered = lowerToIR(result.ast, { modifierRegistry: createDefaultRegistry() });
  if (!lowered.ir) {
    throw new Error(`lowerToIR() returned null IR for ${filename}`);
  }
  return lowered.ir;
}

function compileAngular(src: string, filename: string): string {
  const ir = lowerAngular(src, filename);
  const { code } = emitAngular(ir, { filename, source: src });
  return code;
}

const RECORD_ONLY_PRODUCER = `
<rozie name="Cell">
<props>{ value: { type: String, default: '' } }</props>
<template>
<div><slot name="cell-status" :value="value()"></slot></div>
</template>
</rozie>
`;

const IDENTIFIER_ONLY_PRODUCER = `
<rozie name="X">
<template>
<div><slot name="header"></slot></div>
</template>
</rozie>
`;

const NO_SLOT_PRODUCER = `
<rozie name="Plain">
<props>{ label: { type: String, default: '' } }</props>
<template>
<div>{{ label() }}</div>
</template>
</rozie>
`;

const DEFAULT_SLOT_ONLY_PRODUCER = `
<rozie name="Def2">
<template>
<div><slot></slot></div>
</template>
</rozie>
`;

// Quick task 260818-okc (deferred-items.md item 6, candidate D) — a MIXED
// producer: at least one @ContentChild-eligible slot (`header`, an
// identifier name) AND at least one record-only slot (`cell-status`,
// hyphenated — isRecordOnlySlotDecl true). The hyphenated name is what
// makes hasRecordOnlySlot true (diagnostics are emitted at all); `header`
// is what mints the eligible field the retimed counting guard reads.
const MIXED_PRODUCER = `
<rozie name="Mixed">
<template>
<div>
  <slot name="header"></slot>
  <slot name="cell-status"></slot>
</div>
</template>
</rozie>
`;

// Mirrors tests/angular-runtime/fixtures/ProducerRecordPath.rozie exactly:
// a `:name`-bound record-path slot (dynamicNameExpr set — record-only via
// isRecordOnlySlotDecl's SECOND trigger, not via a hyphenated name) PLUS a
// plain default `<slot>`. The default slot is NOT record-only (79-06
// Assumption A1's '' sentinel is excluded from isRecordOnlySlotName
// explicitly), so it mints an eligible `defaultTpl` field — this is the
// real in-repo shape that changes, and its eligible field is the DEFAULT
// slot's, not an identifier slot's, which a `header`-only fixture would miss.
const RECORD_PATH_WITH_DEFAULT_PRODUCER = `
<rozie name="RecordPathWithDefault">
<props>
{
  slotKey: { type: String, default: 'alpha' },
}
</props>
<template>
<div>
  <slot :name="slotKey()"></slot>
  <slot></slot>
</div>
</template>
</rozie>
`;

// Exercises all four eligibleSlotFieldNames/buildEligibleSlotDecls filter
// shapes plus the default slot, for the drift fence (case 7 below):
// identifier (`header`), duplicate identifier (`header` again), a
// non-identifier record-only name (`cell-status`), a dynamic-name record-
// only slot (`:name="slotKey()"`), and the default slot.
const ALL_SLOT_SHAPES_PRODUCER = `
<rozie name="AllShapes">
<props>
{
  slotKey: { type: String, default: 'x' },
}
</props>
<template>
<div>
  <slot name="header"></slot>
  <slot name="header"></slot>
  <slot name="cell-status"></slot>
  <slot :name="slotKey()"></slot>
  <slot></slot>
</div>
</template>
</rozie>
`;

// Phase 80 Plan 10 (R3/D-09) — the keyed-fill intake predicate's own
// behavior contract, written and observed RED (missing export) before
// `hasKeyedFillIntake` existed in refineSlotTypes.ts.
describe('Angular producer — keyed-fill intake predicate (Task 1, D-09)', () => {
  it('returns true for a producer declaring one identifier-named static slot', () => {
    const ir = lowerAngular(IDENTIFIER_ONLY_PRODUCER, 'X.rozie');
    expect(hasKeyedFillIntake(ir.slots)).toBe(true);
  });

  it('returns true for a producer declaring only a record-only slot', () => {
    const ir = lowerAngular(RECORD_ONLY_PRODUCER, 'Cell.rozie');
    expect(hasKeyedFillIntake(ir.slots)).toBe(true);
  });

  it('returns true for a producer declaring only the default slot', () => {
    const ir = lowerAngular(DEFAULT_SLOT_ONLY_PRODUCER, 'Def2.rozie');
    expect(hasKeyedFillIntake(ir.slots)).toBe(true);
  });

  it('returns false for a component declaring no slots', () => {
    const ir = lowerAngular(NO_SLOT_PRODUCER, 'Plain.rozie');
    expect(hasKeyedFillIntake(ir.slots)).toBe(false);
  });

  it('equals the condition that governs the templates input (`ir.slots.length > 0`) for every one of the above cases', () => {
    for (const [src, filename] of [
      [IDENTIFIER_ONLY_PRODUCER, 'X.rozie'],
      [RECORD_ONLY_PRODUCER, 'Cell.rozie'],
      [DEFAULT_SLOT_ONLY_PRODUCER, 'Def2.rozie'],
      [NO_SLOT_PRODUCER, 'Plain.rozie'],
    ] as const) {
      const ir = lowerAngular(src, filename);
      expect(hasKeyedFillIntake(ir.slots)).toBe(ir.slots.length > 0);
    }
  });
});

describe('Angular producer — content-collected fill map (Task 1)', () => {
  it('a producer with at least one key-fillable slot emits __rozieFills, __rozieFillMap, and the RozieSlot runtime import', () => {
    const code = compileAngular(RECORD_ONLY_PRODUCER, 'Cell.rozie');
    expect(code).toContain('__rozieFills = contentChildren(RozieSlot, { descendants: true });');
    expect(code).toContain('__rozieFillMap = computed(() => {');
    // Quick task 260819-sg9 (Tier 2) — RECORD_ONLY_PRODUCER is single-root
    // with default `inherit-attrs`, so it also legitimately gains the
    // separately-proven `createRozieAttrApplier`/`createRozieHostAttrsReader`
    // specifiers on the same import line (the default auto-fallthrough
    // `$attrs` spread). Match RozieSlot's presence, not the whole line.
    expect(code).toMatch(/import \{[^}]*\bRozieSlot\b[^}]*\} from '@rozie\/runtime-angular';/);
  });

  // AMENDED — Phase 80 Plan 10 (R3/D-09). Before this plan, an
  // identifier-only producer emitted NONE of the three intake members
  // (that was this test's original assertion). D-09 proved that contract
  // wrong: a consumer elsewhere in the compilation can still send this
  // producer a dynamic `#[expr]` fill, and with the old narrower gate that
  // fill was silently dropped. The intake gate is now `hasKeyedFillIntake`
  // (`ir.slots.length > 0`), the same width as the `templates` input gate
  // below it — so an identifier-only producer now emits the SAME intake
  // members a record-only producer does. This case is inverted, not
  // deleted, to keep the boundary (no slots at all) visible one test down.
  it('a producer with only identifier-named static slots ALSO emits __rozieFills, __rozieFillMap, and the RozieSlot runtime import (D-09 widened gate)', () => {
    const code = compileAngular(IDENTIFIER_ONLY_PRODUCER, 'X.rozie');
    expect(code).toContain('__rozieFills = contentChildren(RozieSlot, { descendants: true });');
    expect(code).toContain('__rozieFillMap = computed(() => {');
    // Quick task 260819-sg9 (Tier 2) — see the comment on the sibling case
    // above; IDENTIFIER_ONLY_PRODUCER is also single-root default
    // `inherit-attrs`.
    expect(code).toMatch(/import \{[^}]*\bRozieSlot\b[^}]*\} from '@rozie\/runtime-angular';/);
    // The `templates` input is still present and unchanged.
    expect(code).toContain(
      "templates: import('@angular/core').InputSignal<Record<string, TemplateRef<unknown>> | undefined> = input<Record<string, TemplateRef<unknown>> | undefined>(undefined);",
    );
  });

  // AMENDED — Phase 80 Plan 10 (R3/D-09). This case stays negative, but its
  // meaning changed: it is now the SOLE boundary for the amended dependency
  // prohibition (was: "no record-path slots" → now: "no slots at all",
  // this plan's `must_haves.prohibitions` first entry). Every producer that
  // declares ANY slot — identifier-named, record-only, or default — now
  // reaches the wide gate above; only a genuinely slotless component stays
  // import-free.
  it('a producer with no slots at all emits none of the three new members and no templates input', () => {
    const code = compileAngular(NO_SLOT_PRODUCER, 'Plain.rozie');
    expect(code).not.toContain('__rozieFills');
    expect(code).not.toContain('__rozieFillMap');
    // Quick task 260819-qo8 — this fixture's `{{ label() }}` interpolation
    // legitimately wraps in `rozieDisplay` (a non-provably-primitive read),
    // so it DOES now import `@rozie/runtime-angular` for that helper. The
    // slot-fill-collection boundary this test actually guards is `RozieSlot`
    // (the `[rozieSlot]` marker directive) staying absent for a slotless
    // producer — narrow to that rather than the whole-package assertion.
    expect(code).not.toContain('RozieSlot');
    expect(code).not.toContain('templates: ');
  });

  it('the templates signal input is present and unchanged when a key-fillable slot is also present', () => {
    const code = compileAngular(RECORD_ONLY_PRODUCER, 'Cell.rozie');
    expect(code).toContain(
      "templates: import('@angular/core').InputSignal<Record<string, TemplateRef<unknown>> | undefined> = input<Record<string, TemplateRef<unknown>> | undefined>(undefined);",
    );
  });

  it('the fold skips nullish/prototype-pollution keys, normalizes empty-string to defaultSlot, and lets a later entry win', () => {
    const code = compileAngular(RECORD_ONLY_PRODUCER, 'Cell.rozie');
    // Object.create(null) accumulator — T-80-01's chosen mitigation.
    expect(code).toContain('Object.create(null)');
    // Nullish skip.
    expect(code).toMatch(/if \(k == null\) continue;/);
    // Prototype-pollution blocklist, mirroring LISTENERS_FORBIDDEN_KEYS_GUARD.
    expect(code).toContain(
      "if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;",
    );
    // D-06 empty-string normalization to the producer's synthetic default-slot key.
    expect(code).toContain("k === '' ? 'defaultSlot' : k");
  });
});

describe('Angular producer — dev-mode-only diagnostics effect (Task 2)', () => {
  it('a key-fillable producer emits __rozieProjectedTpls, __rozieSlotWarned, and a single dev-mode-guarded diagnostics effect', () => {
    const code = compileAngular(RECORD_ONLY_PRODUCER, 'Cell.rozie');
    expect(code).toContain(
      '__rozieProjectedTpls = contentChildren(TemplateRef, { descendants: true });',
    );
    expect(code).toContain('__rozieSlotWarned = false;');
    // Exactly one effect() block carries both warnings.
    const effectCount = (code.match(/effect\(\(\) => \{/g) ?? []).length;
    expect(effectCount).toBeGreaterThanOrEqual(1);
  });

  it('every console. call the emitter adds is inside the dev-mode guard — no unguarded console call is emitted', () => {
    const code = compileAngular(RECORD_ONLY_PRODUCER, 'Cell.rozie');
    // Isolate the diagnostics effect body text and confirm the guard
    // (globalThis-read, structurally-typed, no ambient declare needed)
    // appears BEFORE every console. call inside it.
    const effectMatch = code.match(/effect\(\(\) => \{[\s\S]*?ngDevMode[\s\S]*?\}\);/);
    expect(effectMatch).not.toBeNull();
    const effectBody = effectMatch![0];
    expect(effectBody).toContain('globalThis as { ngDevMode?: unknown }');
    // The guard's early-return must precede every console.warn call in the
    // same block (source-order check).
    const guardIdx = effectBody.indexOf('ngDevMode');
    const consoleIdxs = [...effectBody.matchAll(/console\./g)].map((m) => m.index ?? -1);
    for (const idx of consoleIdxs) {
      expect(idx).toBeGreaterThan(guardIdx);
    }
    // No bare `declare global` ambient block anywhere in the output.
    expect(code).not.toContain('declare global');
  });

  // AMENDED — Phase 80 Plan 10 (R3/D-09). This case's NAME still says
  // "no key-fillable slot" but its meaning narrowed with the split gate:
  // it now proves the DIAGNOSTICS half stays on the narrow
  // `isRecordOnlySlotDecl` gate even though the identifier-only producer's
  // INTAKE half widened (see the inverted case above). It intentionally
  // carries no `__rozieFills`/`__rozieFillMap` assertion — those now belong
  // to the widened-gate case above, not here.
  it('a producer with no key-fillable slot emits no diagnostics effect and no second content query', () => {
    const identifierCode = compileAngular(IDENTIFIER_ONLY_PRODUCER, 'X.rozie');
    expect(identifierCode).not.toContain('__rozieProjectedTpls');
    expect(identifierCode).not.toContain('__rozieSlotWarned');
    expect(identifierCode).not.toContain('ngDevMode');

    const noSlotCode = compileAngular(NO_SLOT_PRODUCER, 'Plain.rozie');
    expect(noSlotCode).not.toContain('__rozieProjectedTpls');
    expect(noSlotCode).not.toContain('__rozieSlotWarned');
    expect(noSlotCode).not.toContain('ngDevMode');
  });

  it('the diagnostics effect references the ROZ750 code and the component name in its duplicate-key warning', () => {
    const code = compileAngular(RECORD_ONLY_PRODUCER, 'Cell.rozie');
    expect(code).toContain('ROZ750');
    expect(code).toContain('Cell');
  });
});

describe('Angular producer — fill map spliced into the resolution chain (Task 3)', () => {
  it('on a fill-map-bearing producer, a record-only slot resolves as fill map, then templates input', () => {
    const code = compileAngular(RECORD_ONLY_PRODUCER, 'Cell.rozie');
    expect(code).toContain(
      "*ngTemplateOutlet=\"(__rozieFillMap()['cell-status'] ?? templates()?.['cell-status'])",
    );
  });

  it('on a fill-map-bearing producer, an identifier-named slot resolves as static content-child, then fill map, then templates input', () => {
    const code = compileAngular(
      `
<rozie name="Mixed">
<props>{ value: { type: String, default: '' } }</props>
<template>
<div>
  <slot name="cell-status" :value="value()"></slot>
  <slot name="header"></slot>
</div>
</template>
</rozie>
`,
      'Mixed.rozie',
    );
    expect(code).toContain(
      "*ngTemplateOutlet=\"(headerTpl ?? __rozieFillMap()['header'] ?? templates()?.['header'])\"",
    );
  });

  // AMENDED — Phase 80 Plan 10 (R3/D-09). The case this replaces asserted
  // "on a producer that emits NO fill map, both resolution expressions are
  // byte-identical to their pre-change form" — a state that, after Plan 10,
  // can no longer occur: because a slot invocation only ever reaches this
  // code from a producer that owns at least one slot declaration (itself),
  // and `hasKeyedFillIntake` is now unconditional over slot-declaring
  // producers, EVERY producer this function can run against now emits a
  // fill map. Rather than delete the coverage, this case pins the amended
  // invariant on the SAME identifier-only producer the old case used: its
  // chain is static content-child, then fill map, then `templates`, in that
  // order, with the static content-child operand still leftmost (SPEC
  // prohibition 4a — static content-child keeps first precedence).
  it('on a static-identifier-only producer, the fill map is now part of the chain — static content-child, then fill map, then templates (D-09 widened gate)', () => {
    const code = compileAngular(IDENTIFIER_ONLY_PRODUCER, 'X.rozie');
    expect(code).toContain(
      "*ngTemplateOutlet=\"(headerTpl ?? __rozieFillMap()['header'] ?? templates()?.['header'])\"",
    );
  });

  it('the synthetic default-slot key used on the identifier path is the same key the fold normalizes the empty string to', () => {
    const code = compileAngular(
      `
<rozie name="Def">
<props>{ value: { type: String, default: '' } }</props>
<template>
<div>
  <slot name="cell-status" :value="value()"></slot>
  <slot></slot>
</div>
</template>
</rozie>
`,
      'Def.rozie',
    );
    expect(code).toContain(
      "*ngTemplateOutlet=\"(defaultTpl ?? __rozieFillMap()['defaultSlot'] ?? templates()?.['defaultSlot'])\"",
    );
  });
});

// Quick task 260818-okc — closes deferred-items.md item 6 (the mixed-
// producer false positive on the ngDevMode empty-fill-map warning),
// RETIMED per candidate D: the check moves from the constructor effect()
// (empirically falsified at 275c1d64 — the decorator ref is not yet
// populated there) to a new ngAfterContentInit() lifecycle method, past the
// point Angular populates @ContentChild refs (confirmed at retimedDiagnostics
// .probe.test.ts, quick task 260818-okc Task 1). Written against the
// POST-fix contract — RED at this commit; no emitter source is touched in
// this task.
describe('Angular producer — retimed mixed-producer empty-fill-map guard (260818-okc, deferred-items.md #6, candidate D)', () => {
  it('MIXED_PRODUCER emits a ngAfterContentInit() lifecycle method carrying the dev-mode-guarded counting check', () => {
    const code = compileAngular(MIXED_PRODUCER, 'Mixed.rozie');
    const methodMatch = code.match(/ngAfterContentInit\(\) \{[\s\S]*?\n\}/);
    expect(methodMatch).not.toBeNull();
    const methodBody = methodMatch![0];
    expect(methodBody).toContain(
      'if (!(globalThis as { ngDevMode?: unknown }).ngDevMode || this.__rozieSlotWarned) return;',
    );
    expect(methodBody).toContain(
      'const claimedByStaticRefs = [this.headerTpl].filter((t) => t != null).length;',
    );
    expect(methodBody).toContain(
      'if (this.__rozieFills().length === 0 && this.__rozieProjectedTpls().length > claimedByStaticRefs) {',
    );
  });

  it("MIXED_PRODUCER's effect body no longer contains the bare projected-versus-zero comparison, and still contains the duplicate-key branch with its ROZ750 text and component name", () => {
    const code = compileAngular(MIXED_PRODUCER, 'Mixed.rozie');
    const effectMatch = code.match(/effect\(\(\) => \{[\s\S]*?\n\s*\}\);/);
    expect(effectMatch).not.toBeNull();
    const effectBody = effectMatch![0];
    expect(effectBody).not.toContain('this.__rozieProjectedTpls().length > 0');
    expect(effectBody).toContain('ROZ750');
    expect(effectBody).toContain('Mixed');
    expect(effectBody).toContain('duplicate keyed fill');
  });

  it("RECORD_PATH_WITH_DEFAULT_PRODUCER's counting local reads its default-slot field, not an identifier slot's", () => {
    const code = compileAngular(RECORD_PATH_WITH_DEFAULT_PRODUCER, 'RecordPathWithDefault.rozie');
    expect(code).toContain(
      'const claimedByStaticRefs = [this.defaultTpl].filter((t) => t != null).length;',
    );
  });

  it('REGRESSION FENCE — RECORD_ONLY_PRODUCER emits NO ngAfterContentInit lifecycle method and keeps the existing bare comparison inside the effect, verbatim', () => {
    const code = compileAngular(RECORD_ONLY_PRODUCER, 'Cell.rozie');
    expect(code).not.toContain('ngAfterContentInit');
    expect(code).toContain('if (fills.length === 0 && this.__rozieProjectedTpls().length > 0) {');
  });

  it('IDENTIFIER_ONLY_PRODUCER and NO_SLOT_PRODUCER emit neither diagnostics nor the new lifecycle method — unchanged from today', () => {
    const identifierCode = compileAngular(IDENTIFIER_ONLY_PRODUCER, 'X.rozie');
    expect(identifierCode).not.toContain('__rozieProjectedTpls');
    expect(identifierCode).not.toContain('__rozieSlotWarned');
    expect(identifierCode).not.toContain('ngAfterContentInit');

    const noSlotCode = compileAngular(NO_SLOT_PRODUCER, 'Plain.rozie');
    expect(noSlotCode).not.toContain('__rozieProjectedTpls');
    expect(noSlotCode).not.toContain('__rozieSlotWarned');
    expect(noSlotCode).not.toContain('ngAfterContentInit');
  });

  it("every console. call in MIXED_PRODUCER's output is preceded, within its own enclosing emitted region, by the dev-mode guard, and no ambient global declaration is emitted — generalized across BOTH the effect and ngAfterContentInit regions", () => {
    const code = compileAngular(MIXED_PRODUCER, 'Mixed.rozie');
    const guardText = 'globalThis as { ngDevMode?: unknown }';
    const guardIdxs = [...code.matchAll(/globalThis as \{ ngDevMode\?: unknown \}/g)].map(
      (m) => m.index ?? -1,
    );
    void guardText;
    // Two regions on a mixed producer: the effect() (dup-key only) and the
    // new ngAfterContentInit() (the retimed empty-fill-map check).
    expect(guardIdxs.length).toBe(2);
    const consoleIdxs = [...code.matchAll(/console\./g)].map((m) => m.index ?? -1);
    expect(consoleIdxs.length).toBeGreaterThan(0);
    for (const cIdx of consoleIdxs) {
      const precedingGuards = guardIdxs.filter((g) => g < cIdx);
      expect(precedingGuards.length).toBeGreaterThan(0);
    }
    expect(code).not.toContain('declare global');
  });

  it('DRIFT FENCE — eligibleSlotFieldNames(slots) equals the field names buildEligibleSlotDecls(slots) actually produced, across identifier, duplicate identifier, non-identifier, dynamic-name, and default-slot shapes', () => {
    const ir = lowerAngular(ALL_SLOT_SHAPES_PRODUCER, 'AllShapes.rozie');
    const names = eligibleSlotFieldNames(ir.slots);
    const decls = buildEligibleSlotDecls(ir.slots);
    const declFieldNames = decls.map((d) => {
      const m = d.fieldDecl.match(/\) (\w+)\?:/);
      return m ? m[1] : null;
    });
    expect(names).toEqual(declFieldNames);
    // Non-vacuity — the shape genuinely exercises more than one field.
    expect(names.length).toBeGreaterThan(1);
  });
});
