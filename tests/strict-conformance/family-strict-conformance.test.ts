/**
 * FAMILY-STRICT-CONFORMANCE — Layer-3 baseline-split strict-tsc gate over the
 * committed @rozie-ui React/Solid/Lit family leaf bodies (Phase 65, Plan 03).
 *
 * Mirror of tests/vue-typecheck/family-children.test.ts (the Bundle-A
 * reported/baseline-split pattern), but driving PLAIN `tsc --noEmit` under the
 * THREE strict flags the leaf tsconfigs currently RELAX (`strictNullChecks` +
 * `noImplicitAny` + `exactOptionalPropertyTypes`) over each leaf's committed
 * `src/*.{tsx,ts}` (react/solid emit `.tsx`, lit emits `.ts`). Reuses the 65-01
 * harness (`typecheckLeaf`: tmpdir copy + symlinked LEAF node_modules + pinned
 * tsc, `parseErrors` keyed `file → { TScode → count }`).
 *
 * ── WHY EVERY LEAF CARRIES A BASELINE (none enforced-clean YET) ───────────────
 * The empirical post-65-01/02 state (captured 2026-06-29) is that NO react/solid/
 * lit leaf — including the combobox/slider/select "canaries" — is fully strict-
 * clean. 65-01 (Class 1: nullable-prop→attr) and 65-02 (Class 2/5: narrow signal/
 * `<data>` defaults) ARE fixed and their dedicated witnesses stay GREEN — but the
 * leaf bodies still carry INHERENT residual that this phase explicitly does NOT
 * fix (65-CONTEXT scope fence):
 *   - Class 3 (TS2339 `Property … does not exist on type 'never'`) — was the shared
 *     `windowing.rzts` `return null`→`never`-narrowed helper, dominant in combobox +
 *     select (8 each × 3 targets). CLEARED by Plan 04 (the `pinMeasurement` typed
 *     wrapper retype in headless-core/windowing.rzts gives the host pin-hook read a
 *     real object-or-null shape, so `pm && pm.start` keeps the object branch). The
 *     TS2339 counts have been removed from the baselines below; select/lit reached
 *     zero and is now ENFORCED CLEAN ({}).
 *   - Class 4 (TS2531 / TS18047 / TS18046 / the `… not assignable to 'null'`
 *     TS2322/TS2345 from member-mutated body consts like `const foCache = {…null}`)
 *     — body-passthrough nullability. Inherent; CONTEXT forbids blanket
 *     `as any`/`!` to zero it.
 *   - Class 6 (TS7006 / TS7053 / TS7022/3/4 / TS2379) — the noImplicitAny /
 *     implicit-index tail. Inherent body-passthrough; out of scope.
 * So strict-flag RE-ENABLE in the leaf tsconfigs is (for Plan 03) EMPTY — turning
 * the flags on would make each leaf's own typecheck RED on this inherent residual.
 * Instead this gate LOCKS the residual: it is the durable regression boundary
 * that keeps the inherent inventory from silently rotting and forces a baseline
 * tightening the moment any emitter/authoring fix (Plan 04+) reduces it.
 *
 * ── BASELINE-SPLIT SEMANTICS (mirror of family-children.test.ts) ──────────────
 *   - Each leaf declares a BASELINE of its current strict errors, keyed
 *     `file → { TScode → count }` (counts, NOT line numbers — robust to the line
 *     shifts a routine regen produces).
 *   - The gate asserts the LIVE per-file/per-code counts EQUAL the baseline.
 *   - MORE errors (regression: new file/code/higher count) flips RED.
 *   - FEWER errors (an emitter/authoring fix improved a leaf) ALSO flips RED —
 *     intentional: it forces whoever improves the emitter to TIGHTEN this
 *     baseline (and, ideally, delete it → switch to `{}`) rather than let the
 *     gate rot.
 *   - A leaf with an EMPTY baseline ({}) is ENFORCED CLEAN — any error fails.
 *     (None today; this is the target state as Plans 04+ shrink the residual.)
 *
 * Baselines captured 2026-06-29 from the 65-01 strict harness (strict +
 * strictNullChecks + noImplicitAny + exactOptionalPropertyTypes) over each
 * leaf's committed src. Tighten/delete per the IMPROVEMENT-flips-RED rule above.
 */
import { describe, it, expect } from 'vitest';
import {
  typecheckLeaf,
  totalErrors,
  type Inventory,
  type LeafSpec,
} from './strict-conformance.harness.js';

interface FamilySpec extends LeafSpec {
  /**
   * Currently-known strict-typecheck errors, keyed file → code → count. RECORDED,
   * NOT FIXED here (inherent Class 3/4/6 residual — see module docblock). Empty
   * ({}) = ENFORCED CLEAN.
   */
  baseline: Inventory;
}

const FAMILIES: FamilySpec[] = [
  // ── combobox ── Class-3 windowing (TS2339 ×8/target, → Plan 04) + Class-4
  // foCache body-const nullability (TS2322 `… to 'null'`, TS2531, TS18047) +
  // Class-6 tail (react TS7006/TS2345). NOT the Class-1/2 signatures (those are
  // fixed; witnesses green).
  {
    name: 'combobox',
    target: 'react',
    leaf: 'packages/ui/combobox/packages/react',
    baseline: {
      'Combobox.tsx': {
        // Quick 260717-8zb strict-safe $memo cache shape (keys-null sentinel +
        // __rozieMemoPrev local capture + `null as any[] | null`/`null as any`
        // property casts): the wrapper now returns `val: any`, which swallows
        // the ENTIRE downstream Class-4 nullable-return body-noise chain that
        // previously flowed out of filteredOptions() (TS2531 6→0, TS2322 2→0,
        // TS2345 1→0, TS18047 8→0 — all cleared). The one cost: `.map`/callback
        // params downstream of the any-returning accessor lose contextual
        // typing, +1 Class-6 TS7006 (1→2). Net 18→2 — accepted per
        // feedback_no_cosmetic_tsc_on_emitted_bodies (leaf-body noise, consumer
        // surface untouched), do-not-fix-here per this file's scope fence.
        TS7006: 2,
      },
    },
  },
  {
    name: 'combobox',
    target: 'solid',
    leaf: 'packages/ui/combobox/packages/solid',
    // Quick 260717-8zb strict-safe $memo cache shape: the `val: any` wrapper
    // return swallowed the whole Class-4 chain (TS2322 2→0, TS2531 5→0,
    // TS18047 8→0, TS2769 1→0) and Solid's fine-grained accessors add no
    // TS7006 tail — ENFORCED-CLEAN per the harness's own graduation rule.
    baseline: { 'Combobox.tsx': {} },
  },
  {
    name: 'combobox',
    target: 'lit',
    leaf: 'packages/ui/combobox/packages/lit',
    // Quick 260717-8zb strict-safe $memo cache shape: same clearing as solid
    // (TS2769 1→0, TS2531 7→0, TS2322 3→0, TS18047 6→0) — ENFORCED-CLEAN.
    baseline: { 'Combobox.ts': {} },
  },

  // ── slider ── NO windowing (no Class-3). Pure Class-4 body-passthrough
  // nullability (TS2531/TS18047) + solid Class-6 unknown-tail (TS18046/TS2349).
  {
    name: 'slider',
    target: 'react',
    leaf: 'packages/ui/slider/packages/react',
    baseline: {
      'Slider.tsx': {
        TS18047: 2,
        TS2531: 2,
      },
    },
  },
  {
    name: 'slider',
    target: 'solid',
    leaf: 'packages/ui/slider/packages/solid',
    baseline: {
      'Slider.tsx': {
        TS18046: 2,
        // TS2349 cleared 260712-a09 (Pattern F object/array-prop default cast).
        TS18047: 2,
        TS2531: 2,
      },
    },
  },
  {
    name: 'slider',
    target: 'lit',
    leaf: 'packages/ui/slider/packages/lit',
    baseline: {
      'Slider.ts': {
        TS18047: 2,
        TS2531: 2,
      },
    },
  },

  // ── select ── Was almost entirely Class-3 windowing (TS2339 ×8/target);
  // Plan 04 (windowing.rzts pinMeasurement retype) CLEARED it. react keeps a
  // single Class-6 tail (TS7006); solid a single TS2349; lit is now ENFORCED
  // CLEAN ({}) — the first leaf to reach zero.
  {
    name: 'select',
    target: 'react',
    leaf: 'packages/ui/select/packages/react',
    baseline: {
      'Select.tsx': {
        // TS2339 ×8 (Class-3 windowing) CLEARED by Plan 04.
        // 1 → 4 (select option groups): `visibleOptions()` is now host-local and
        // reads a `$memo` (`orderedOptions`), whose wrapper returns `val: any`, so
        // the flat branch's `.map((opt, index) => …)` loses contextual typing (+2);
        // the grouped branch's `blk.items.map((row) => …)` iterates the result of an
        // emitter-annotated `(b: any)` callback (+1). The same Class-6 leaf-body
        // noise combobox/react records for its `$memo` (see above); the consumer
        // surface (Select.d.ts) is untouched.
        // 4 → 7 (select native picker): the native <select>'s rows come from one
        // `$memo` (`nativeRows`, so the option blocks are computed once per
        // option/group change instead of twice per render). A `$memo` wrapper returns
        // `val: any`, so the three template maps over it —
        // `nativeRows().loose.map((row) => …)`, `nativeRows().grouped.map((blk) => …)`
        // and the inner `blk.items.map((row) => …)` — have no contextual type (+3).
        // The same Class-6 leaf-body shape as the `orderedOptions` memo above, not a
        // new class; Select.d.ts only gains the `nativePicker?: boolean` prop.
        // 7 → 8 (select cleanup, stable group blocks): `groupBlocks()` now reads the
        // same `$memo` (`grouping`) as the visual order instead of re-partitioning on
        // every call, so the grouped branch's outer `groupBlocks().map((blk) => …)`
        // iterates a `val: any` too (+1; its inner `blk.items.map((row) => …)` was
        // already counted). Same Class-6 leaf-body shape; Select.d.ts changes are
        // JSDoc text only.
        // 8 → 7 (select cleanup, selection per render): the flat list now iterates
        // `flatRows()` with ONE callback parameter (`row`) where it iterated a `$memo`
        // result with two (`opt, index`): one implicit `any` fewer, same Class-6 shape.
        TS7006: 7,
      },
    },
  },
  {
    name: 'select',
    target: 'solid',
    leaf: 'packages/ui/select/packages/solid',
    // ENFORCED CLEAN: TS2339 ×8 (Class-3 windowing) CLEARED by Plan 04; the
    // remaining TS2349 cleared 260712-a09 (Pattern F object/array-prop
    // default cast). Empty baseline ({}) — ANY strict error now fails this leaf.
    baseline: {},
  },
  {
    name: 'select',
    target: 'lit',
    leaf: 'packages/ui/select/packages/lit',
    // ENFORCED CLEAN: Plan 04 cleared the only residual (TS2339 ×8 Class-3
    // windowing). Empty baseline ({}) — ANY strict error now fails this leaf.
    baseline: {},
  },

  // ── data-table ── the inherent-residual heavyweight (Classes 3/4/6 mixed).
  // Class 3 shrinks when Plan 04 lands the windowing fix; the rest is body-
  // passthrough Class 4/6 (TS7053 implicit-index, TS2345 narrow-default fallout,
  // TS7006/7022/7023/7024 noImplicitAny tail). Locked, do-not-fix-here.
  {
    name: 'data-table',
    target: 'react',
    leaf: 'packages/ui/data-table/packages/react',
    baseline: {
      'DataTable.tsx': {
        TS7023: 1,
        TS7022: 1,
        // 9 → 11 (260708-ni6, grid pointer §1): the two new `isActiveCell(...)` header
        // calls mirror `cellTabindex`'s existing `level = null` param shape (a `number`
        // hgLevel passed to a param TS narrows to `null`) — the identical inherent
        // strict-null residual already recorded for cellTabindex's header calls.
        // Quick 260922-mkb: 11 → 9 — resolveCellEl's `level` annotated `number | null`
        // (494ff8630). A decrease only.
        // data-table 0.10 patch: 9 → 11. Two inherent body-passthrough sites: the cut record's
        // `rows: []` infers `never[]`, so `cut.rows.push({...})` is TS2345 (8737146d7), and one more
        // `false` passed to focusActiveCell's untyped `= null` param (gridActiveCellVerbs).
        TS2345: 11,
        // data-table 0.10 patch: columnChrome's untyped `const out = []` (c1c53b407) — TS7034 at the
        // declaration and TS7005 at the return. Body passthrough, not emitter-fixable.
        TS7034: 1,
        TS7005: 1,
        // 4 → 6 (gap-closure 87-11, correcting a misattribution in
        // deferred-items.md that blamed gap-closure 87-09's isColRtl() RTL
        // wiring): the actual introducing commit is gap-closure 87-05 Task 1
        // (1598ae96d) — windowedHeadersFor()'s `const idxSet = {}` +
        // `idxSet[idx[i]] = true` / `idxSet[c]` bracket-indexed lookup-map,
        // confirmed via git-archive bisection across every phase-87 commit
        // touching data-table/src + headless-core/src (live count was 4
        // through 87-04, became 6 at 1598ae96d, unchanged through 87-09/
        // 87-10). Identical inherent Class-6 implicit-any-index residual
        // already tolerated for the other 4 sites in this file; not a defect.
        // data-table 0.10 patch: 6 → 7. groupDetailDefault's bare `{}` lookup map indexed by row id
        // (f37384c93), the same implicit-any-index idiom as the other sites.
        TS7053: 7,
        TS2379: 1,
        TS7006: 12,
        TS2322: 4,
      },
      'DetailPanel.tsx': {
        // data-table 0.10 patch: 2 → 1. A decrease only.
        TS7053: 1,
      },
    },
  },
  {
    name: 'data-table',
    target: 'solid',
    leaf: 'packages/ui/data-table/packages/solid',
    baseline: {
      'DataTable.tsx': {
        // 11 → 13 (260708-ni6, grid pointer §1): the two new `isActiveCell(...)` header
        // calls mirror `cellTabindex`'s existing `level = null` inherent strict-null shape.
        // 13 → 11 (260712-kl1): `createControllableSignal<T>` now widens to `T | null`
        // for a literal `default: null` model prop — `expanded`/`grouping` (2 sites)
        // no longer TS2345 (`null` not assignable to `T`) under strictNullChecks.
        // Quick 260922-mkb: 11 → 9 — resolveCellEl's `level` annotated `number | null`
        // (494ff8630). A decrease only.
        // data-table 0.10 patch: 9 → 11. Two inherent body-passthrough sites: the cut record's
        // `rows: []` infers `never[]`, so `cut.rows.push({...})` is TS2345 (8737146d7), and one more
        // `false` passed to focusActiveCell's untyped `= null` param (gridActiveCellVerbs).
        TS2345: 11,
        // data-table 0.10 patch: columnChrome's untyped `const out = []` (c1c53b407) — TS7034 at the
        // declaration and TS7005 at the return. Body passthrough, not emitter-fixable.
        TS7034: 1,
        TS7005: 1,
        TS2379: 1,
        TS7023: 1,
        TS7022: 1,
        // 4 → 6 (gap-closure 87-11): windowedHeadersFor()'s idxSet
        // bracket-indexed lookup-map, introduced by gap-closure 87-05 Task 1
        // (1598ae96d), NOT gap-closure 87-09 as deferred-items.md originally
        // recorded — see the react baseline's full account above (same root
        // cause, same shared DataTable.rozie template function, all six
        // compile targets).
        // data-table 0.10 patch: 6 → 7. groupDetailDefault's bare `{}` lookup map indexed by row id
        // (f37384c93), the same implicit-any-index idiom as the other sites.
        TS7053: 7,
        // TS2322 (2) cleared 2026-07-05: the rozieAttr nullish-union type fix
        // (a nullish member of a mixed string-literal union now maps to `never`,
        // not `string`) narrows the two role/aria attr bindings that previously
        // widened to `string` and tripped Solid's strict AriaRole union.
        // TS7006 2 → 0 (quick 261002-ekf): typed `<emits>` payloads, slot
        // :param-types and $expose signatures leave no implicit-any parameter.
      },
      'DetailPanel.tsx': {
        // data-table 0.10 patch: 2 → 1. A decrease only.
        TS7053: 1,
      },
      // GroupBar.tsx TS2345/TS2322 cleared 260712-a09 (Pattern D onMount
      // ref-call non-null assertion + Pattern F object/array-prop default
      // cast) — the file is now strict-clean, so it's dropped from this
      // leaf's baseline entirely.
    },
  },
  {
    name: 'data-table',
    target: 'lit',
    leaf: 'packages/ui/data-table/packages/lit',
    baseline: {
      'DataTable.ts': {
        // TS2322 1 → 0 (quick 261019-ti9, add-on F): the `grouping` model prop
        // (`default: null`) now types its controllable generic and accessor
        // `any[] | null`, so `defaultValue: null` is assignable.
        TS2379: 1,
        // 9 → 11 (260708-ni6, grid pointer §1): the two new `isActiveCell(...)` header
        // calls mirror `cellTabindex`'s existing `level = null` inherent strict-null shape.
        // Quick 260922-mkb: 11 → 9 — resolveCellEl's `level` annotated `number | null`
        // (494ff8630). A decrease only.
        // data-table 0.10 patch: 9 → 11. Two inherent body-passthrough sites: the cut record's
        // `rows: []` infers `never[]`, so `cut.rows.push({...})` is TS2345 (8737146d7), and one more
        // `false` passed to focusActiveCell's untyped `= null` param (gridActiveCellVerbs).
        TS2345: 11,
        // data-table 0.10 patch: columnChrome's untyped `const out = []` (c1c53b407) — TS7034 at the
        // declaration and TS7005 at the return. Body passthrough, not emitter-fixable.
        TS7034: 1,
        TS7005: 1,
        // TS7006 2 → 0 (quick 261002-ekf): typed `<emits>` payloads, slot
        // :param-types and $expose signatures leave no implicit-any parameter.
        TS7024: 1,
        TS7022: 1,
        // 4 → 6 (gap-closure 87-11): same windowedHeadersFor() idxSet
        // bracket-indexed lookup-map introduced by gap-closure 87-05 Task 1
        // (1598ae96d) — see the react baseline's full account above.
        // data-table 0.10 patch: 6 → 7. groupDetailDefault's bare `{}` lookup map indexed by row id
        // (f37384c93), the same implicit-any-index idiom as the other sites.
        TS7053: 7,
      },
      'DetailPanel.ts': {
        // data-table 0.10 patch: 2 → 1. A decrease only.
        TS7053: 1,
      },
    },
  },
];

/**
 * Diff live inventory against baseline. Returns human-readable mismatch lines
 * (empty = exact match). A mismatch is any of: a file with errors absent from
 * the baseline, a missing baseline file, a new/missing error code, or a count
 * delta. Flags BOTH directions (REGRESSION on increase, IMPROVED on decrease).
 */
function diffAgainstBaseline(live: Inventory, baseline: Inventory): string[] {
  const mismatches: string[] = [];
  const files = new Set([...Object.keys(live), ...Object.keys(baseline)]);
  for (const file of [...files].sort()) {
    const liveCodes = live[file] ?? {};
    const baseCodes = baseline[file] ?? {};
    const codes = new Set([...Object.keys(liveCodes), ...Object.keys(baseCodes)]);
    for (const code of [...codes].sort()) {
      const lc = liveCodes[code] ?? 0;
      const bc = baseCodes[code] ?? 0;
      if (lc !== bc) {
        const verb = lc > bc ? 'REGRESSION' : 'IMPROVED (tighten baseline)';
        mismatches.push(`  ${file} ${code}: live=${lc} baseline=${bc}  [${verb}]`);
      }
    }
  }
  return mismatches;
}

describe('FAMILY-STRICT-CONFORMANCE — strict tsc over @rozie-ui react/solid/lit family leaf bodies (Plan 03 baseline lock)', () => {
  for (const spec of FAMILIES) {
    const baselineTotal = totalErrors(spec.baseline);
    const label =
      baselineTotal === 0
        ? `${spec.name}/${spec.target}: leaf body is strict-clean (enforced)`
        : `${spec.name}/${spec.target}: strict errors match the recorded baseline (${baselineTotal} known, do-not-fix-here)`;

    it(label, () => {
      const { inventory } = typecheckLeaf(spec);
      const mismatches = diffAgainstBaseline(inventory, spec.baseline);
      expect(
        mismatches,
        `[${spec.name}/${spec.target}] strict-typecheck inventory drifted from the recorded baseline.\n` +
          `If you ADDED an error, that is a regression — fix it.\n` +
          `If you FIXED emitter/authoring residual (e.g. Plan 04 windowing), tighten/remove this leaf's baseline in family-strict-conformance.test.ts ` +
          `(and switch it to {} once it reaches zero so it becomes enforced-clean).\n` +
          mismatches.join('\n'),
      ).toEqual([]);
    });
  }
});
