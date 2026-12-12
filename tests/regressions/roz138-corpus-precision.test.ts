/**
 * roz138-corpus-precision.test.ts — quick task 260829-8w1.
 *
 * Pins the ROZ138 (React stale-read) warning count on the SHIPPED
 * `packages/ui` corpus. Before this task's fix, the validator's dominance
 * test was a raw textual offset comparison with no branch/loop reasoning,
 * and 24 of 24 live warnings across two files were false positives (see
 * `.planning/notes/roz138-triage.md` for the full per-site derivation).
 *
 * RED BY DESIGN at landing time (2026-08-29): this test is authored with the
 * POST-fix expectation — total 3, survivors at `gridKeydownHandlers.rzts`
 * lines 567/570/571 (the `gridEmptyFallback ⇒ activeIsHeader` cluster, the
 * one site in the corpus with a genuine — if harmless — React-vs-others
 * control-flow divergence). It is RED until Task 2
 * (`reactStaleReadValidator.ts`) lands the (A) abrupt-completion and (B)
 * branch-exclusivity narrowings. See 260829-8w1-SUMMARY.md for the verbatim
 * RED observation (actual total: 24) and the commit that turns this green.
 *
 * IMPORTANT: `tests/regressions` resolves `@rozie/core` through its published
 * `dist/index.mjs` (see package.json `main`/`module`/`exports` — no source
 * path), so this test only reflects a `reactStaleReadValidator.ts` source
 * change AFTER `pnpm --filter @rozie/core build` has been re-run. Running it
 * against a stale `dist/` re-observes the PRE-fix count even after the
 * source fix lands.
 *
 * Line-number resolution: `d.loc.filename` may point at a spliced `.rzts`
 * PARTIAL (the DataTable warnings surface inside `gridKeydownHandlers.rzts`
 * / `gridFocusNav.rzts`, not in `DataTable.rozie` itself) — `compile()`
 * backfills `d.filename` from `d.loc.filename ?? hostFilename`
 * (`stampFilename.ts`), so `d.filename` is always the correct origin file to
 * read line text from. This file computes line numbers locally (a tiny
 * reimplementation of the internal `offsetToLineCol` helper, which is not
 * part of `@rozie/core`'s public surface) rather than adding a new export
 * for one test.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, RozieErrorCode } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
// tests/regressions -> repo root.
const ROOT = join(HERE, '..', '..');

const SORTABLE_LIST_PATH = join(
  ROOT,
  'packages/ui/sortable-list/src/SortableList.rozie',
);
const DATA_TABLE_PATH = join(ROOT, 'packages/ui/data-table/src/DataTable.rozie');

/**
 * 1-indexed line number of `offset` within `source`. Local reimplementation
 * of `packages/core/src/diagnostics/offsetToLineCol.ts` (not exported from
 * `@rozie/core`'s public surface).
 */
function lineOf(source: string, offset: number): number {
  let line = 1;
  const limit = Math.min(offset, source.length);
  for (let i = 0; i < limit; i++) {
    if (source.charCodeAt(i) === 10 /* '\n' */) line++;
  }
  return line;
}

interface Survivor {
  filename: string;
  line: number;
}

/** Cache of file text read for line resolution — bounded by files this test touches. */
const textCache = new Map<string, string>();
function readCached(path: string): string {
  const cached = textCache.get(path);
  if (cached !== undefined) return cached;
  const text = readFileSync(path, 'utf8');
  textCache.set(path, text);
  return text;
}

function roz138Survivors(sourcePath: string): Survivor[] {
  const source = readFileSync(sourcePath, 'utf8');
  const result = compile(source, { target: 'react', filename: sourcePath });
  return result.diagnostics
    .filter((d) => d.code === RozieErrorCode.REACT_STALE_READ)
    .map((d) => {
      const originPath = d.filename ?? d.loc.filename ?? sourcePath;
      const originText = originPath === sourcePath ? source : readCached(originPath);
      return {
        filename: originPath.replace(ROOT + '/', ''),
        line: lineOf(originText, d.loc.start),
      };
    });
}

describe('ROZ138 corpus precision (quick task 260829-8w1)', () => {
  it('the shipped packages/ui corpus carries exactly 3 ROZ138 warnings, at the named gridKeydownHandlers.rzts sites', () => {
    const survivors = [
      ...roz138Survivors(SORTABLE_LIST_PATH),
      ...roz138Survivors(DATA_TABLE_PATH),
    ];

    const summary = survivors
      .map((s) => `  ${s.filename}:${s.line}`)
      .join('\n');

    expect(survivors.length, `survivors:\n${summary}`).toBe(3);

    const survivorSet = survivors
      .map((s) => `${s.filename}:${s.line}`)
      .sort();
    expect(survivorSet).toEqual(
      [
        // Quick 260906-cvo (C1): shifted from 567/570/571 by the corrected
        // gridKeydownHandlers.rzts comment above this cluster (the now-false "verified
        // invariant" claim was replaced with the actual isActiveCellEditable/
        // rowIndexIsGrouped mechanism) — same 3 sites, same semantics, +7 lines.
        // Quick 260922-hk4: shifted again 574/577/578 → 603/606/607 (+29) by the
        // 260921-tsu clipboard/2C-2D edits above this cluster. Verified statement-by-
        // statement against 134eb21d5: `if (!$data.activeIsHeader)`, `const row =
        // clamp($data.activeRow, …)`, `if (row !== $data.activeRow)` — same 3 sites.
        // Quick 260922-mkb (B-15): +35 more (603/606/607 → 638/641/642) from the
        // Shift+Space / Ctrl+Space / Escape block inserted above; same 3 statements.
        // Quick 260922-mkb (B-04): +2 (638/641/642 → 640/643/644) from the focus-corner
        // comment added to the Ctrl+Shift+Arrow branch above; same 3 statements.
        // row-activate (c0d41e522): +49 (640/643/644 → 689/692/693) from the Enter and
        // dblclick row-activate branches above; same 3 statements, verified line-for-line
        // against 9b07154fa.
        // held-view Part 3 (40c21f799 / f92e62eca): +118 (689/692/693 → 807/810/811) from
        // the active-cell follow/park block inserted above in clampActiveCell; same 3
        // statements, verified line-for-line against 5d51195af.
        // final-review fixes: +11 (807/810/811 → 818/821/822) from the empty-grid focus park
        // (followActiveCell / clampActiveCell's B6 branch); same 3 statements.
        // range fill: +9 (818/821/822 → 827/830/831) from the keep-the-range-while-editing
        // branch in syncActiveFromEvent; same 3 statements.
        // 1.0 surface freeze: +50 (827/830/831 → 877/880/881) across 48a4bb46b, eda072d4b,
        // ce1881ee0 and 4f8fae9f7, all inserting above clampActiveCell; same 3 statements.
        // data-table 0.10 patch: +55 (877/880/881 → 932/935/936) from the batch A-D edits
        // above clampActiveCell; same 3 statements, verified line-for-line against main.
        // data-table 0.10 fix round 1: +4 (932/935/936 → 936/939/940) from the type-ahead hook
        // in onGridKeyDown; same 3 statements.
        // data-table 0.10 final fix wave: +5 (936/939/940 → 941/944/945) from the OD-2 cell-press
        // stamp in onGridMouseDown; same 3 statements.
        // data-table 0.11.0: +6 (941/944/945 → 947/950/951) from the custom-editor typedText
        // branch in onGridKeyDown; same 3 statements, verified line-for-line.
        // data-table 0.11.0 fix round 1: +2 (947/950/951 → 949/952/953) from the F7 type-ahead
        // follow in followOpenEditors; same 3 statements, verified line-for-line.
        'packages/ui/data-table/src/gridKeydownHandlers.rzts:949',
        'packages/ui/data-table/src/gridKeydownHandlers.rzts:952',
        'packages/ui/data-table/src/gridKeydownHandlers.rzts:953',
      ].sort(),
    );
  });
});
