/**
 * Phase 80 Plan 07 (Task 3) — the five SPEC prohibitions as standing
 * negative-assertion tests. Each describe block names the prohibition it
 * enforces so a future failure is self-explaining.
 *
 * Phase 80 Plan 12 (Task 3) — AMENDED prohibitions 2 and 4 for the D-09 fix
 * (the widened `hasKeyedFillIntake` gate — 80-CONTEXT.md D-09). Prohibition
 * 2's dependency boundary moved from "does NOT use record-path slots" to
 * "declares NO slots"; prohibition 4 split into 4a (RETAINED byte-identical:
 * @ContentChild path, per-slot context interfaces, consumer static filler
 * markup, static-content-child-leftmost precedence) and 4b, which for a time
 * carried a machine-checked inverse transform instead of whole-file
 * byte-identity. Quick task 260819-qo8 further extended that transform (the
 * `rozieDisplay`/`rozieAttr`/`rozieToken` move to `@rozie/runtime-angular`
 * imports).
 *
 * Quick task 260819-sg9 (Tier 2, Task 3 STEP 9-10) RETIRED the inverse
 * transform entirely and advanced `BASELINE_COMMIT` to this quick task's own
 * re-bless commit. Reasons (full rationale in that commit's message and the
 * plan's `<open_question_resolution>`): the transform had grown to 9
 * permitted differences across two amendments and each addition further
 * eroded real byte-comparison coverage over the tracked corpus (by the time
 * of retirement, 120 of 131 tracked 4b fixtures carried the applier body a
 * tenth extension would have had to re-fabricate rather than compare); the
 * transform's own doc comment stated its job was proving the widened intake
 * gate's insertions were *additive*, but Tier 2 is a *deletion* (the inlined
 * IIFE bodies leave the emitted text entirely), so extending the transform a
 * tenth time would have made the sibling `no-deletion` guard self-satisfying
 * rather than a real check. Prohibition 4b is now, once again, whole-file
 * byte-identity against `BASELINE_COMMIT` for every tracked fixture — the
 * baseline reset restores the original, strictly stronger form with zero
 * enumerated tolerances. Prohibition 5's machine-checkable half (the
 * `RECORD_PATH_FIXTURES` "must differ from baseline" list) is retired for
 * the same reason: at a fresh baseline nothing in the tracked corpus differs
 * from it by construction, so that half would be vacuously true. The
 * WORDING of prohibitions 1, 2, 3, 4a, and 5 is otherwise unaffected.
 *
 * Phase 81 Plan 06 advanced `BASELINE_COMMIT` again, to
 * `1b1d444cb2d23b022559d7b694df23b1394e8894` — the `pnpm --filter
 * dist-parity bootstrap` rebless commit that regenerated
 * `tests/dist-parity/fixtures/PropDocs.angular.ts` under the frozen 81-05
 * per-target `docs.example` renderer (its `@example` block now reads
 * `<rozie-prop-docs label="Save" />` instead of `<PropDocs label="Save" />`).
 * This IS the owed prohibition-5 hand-diff for this advance (performed, not
 * deferred again): `git diff --name-only 78d5b5b0c621dad0c6e0643204b0f15c040e739a
 * 1b1d444cb2d23b022559d7b694df23b1394e8894` scoped to the same three globs
 * `listAngularFixtureFiles()` below tracks (dist-parity fixtures, slot-matrix
 * expected-output fixtures, regressions expected-output fixtures) returned exactly one
 * path, `tests/dist-parity/fixtures/PropDocs.angular.ts`, out of 131 tracked
 * fixtures. That is precisely the fixture this phase's rebless was supposed
 * to touch (`PropDocs.rozie` is the only compiled fixture carrying a
 * `docs.example`) and nothing else in the tracked corpus silently drifted or
 * silently failed to change, despite several intervening emitter-adjacent
 * commits between the two baselines (e.g. `packages/targets/angular/src/emit/
 * emitScript.ts` and `emitTypes.ts` both changed in that range) — none of
 * those changes touched any byte this tracked corpus exercises, corroborated
 * independently by prohibition 4b itself passing 130/131 cases (the sole
 * failure being the one fixture this phase intentionally changed) BEFORE
 * this baseline advance landed. The freshly advanced baseline again makes
 * prohibition 5's machine-checkable half vacuous by construction; the next
 * advance owes this same by-hand diff.
 *
 * Quick task 260818-okc (Task 3) — GENERALIZES prohibition 1's source-level
 * case's region-discovery, defensively, ahead of a follow-up cold-rebuild
 * task. `ProducerRecordPath` is a MIXED producer (its plain `<slot>` mints a
 * `defaultTpl` @ContentChild field alongside its `:name`-bound record-path
 * slot), so once the emitter fix from 260818-okc lands in a rebuilt
 * `@rozie/target-angular` dist, this fixture's diagnostics gain a SECOND
 * dev-mode-guarded region (`ngAfterContentInit()`) alongside the existing
 * `effect()` — the old single-region form (isolate `effect(() => {` and
 * require every `console.` index to fall inside it) would fail against that
 * post-rebuild output, handing a latent breakage to the rebuild task. The
 * WORDING of prohibition 1 does NOT change (still: zero unguarded console
 * output in production builds) — only the region-DISCOVERY implementation
 * generalizes to find every guarded region instead of assuming exactly one.
 *
 * Quick task 260819-sg9 (Tier 2, Task 2) AMENDED prohibition 2 again — see
 * that describe block's own comment for the full account.
 *
 * Ambient globals (`describe`, `it`, `expect`, `vi`) per setup-vitest.ts —
 * do NOT `import { describe, it, expect } from 'vitest'` here.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TestBed } from '@angular/core/testing';
import { compileAngular } from './compileAngular';
import { ConsumerDuplicateRuntimeKeys } from './fixtures/ConsumerDuplicateRuntimeKeys.rozie';
import { ensureTestBedInit } from './testBedInit';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');
const FIXTURES_DIR = join(HERE, 'fixtures');

function readFixture(name: string): string {
  return readFileSync(join(FIXTURES_DIR, `${name}.rozie`), 'utf8');
}

function readExample(name: string): string {
  return readFileSync(join(REPO_ROOT, 'examples', `${name}.rozie`), 'utf8');
}

/**
 * The byte-identity baseline for every tracked Angular fixture (prohibition
 * 4b). Advanced to `f32d99a3f` (2026-12-12), the dist-parity rebless for the stage 1 fix wave
 * (item 6: a per-slot portal disposer now deletes its view from `_portalViews` before
 * `view.destroy()`, so a throwing view is destroyed once). The owed prohibition-5 hand-diff
 * (performed, not deferred): `git diff --name-only 4cf44f5dd f32d99a3f` over the three tracked
 * globs changed 2 of 133 fixtures, `PortalListStyled.angular.ts` and
 * `PortalListStyledScss.angular.ts`, each by that two-line swap in its mount-once disposer
 * closure only. They are the only tracked fixtures with a
 * portal slot (`_portalViews`); nothing else drifted. The next advance owes the same diff.
 * Previously advanced to `4cf44f5dd` (2026-12-12), the rebless for the Task 2b emitter fixes (the
 * Angular `_portalViews` teardown loop now isolates each `view.destroy()` in try/catch; a
 * returned maybe-function cleanup is typeof-guarded; a nested callback's prop read stays live).
 * The owed prohibition-5 hand-diff (performed, not deferred): `git diff --name-only 0e1e1bfe6
 * 4cf44f5dd` over the three tracked globs changed 2 of 133 fixtures, `PortalListStyled.angular.ts`
 * and `PortalListStyledScss.angular.ts`, each by the teardown loop only. Those are the only
 * tracked fixtures with a portal slot. Of the unchanged ones, `Modal.angular.ts` registers
 * `onDestroy(this.unlockScroll)` from an IR-paired `$onMount(lockScroll)` + `$onUnmount`, which is
 * deliberately not guarded; no tracked fixture returns a non-function-literal cleanup or reads a
 * hoisted prop inside a nested callback (MemoBasic and tstype-discriminated-model-narrow hoist,
 * but their nested reads already went through `this.x()`). The next advance owes the same diff.
 * Previously advanced to `0e1e1bfe6` (2026-12-11), the dist-parity rebless for the Angular portal
 * view context now carrying the scope as `$implicit` (ddb6946a5). The owed prohibition-5
 * hand-diff (performed, not deferred): `git diff --name-only d9178cdb3 0e1e1bfe6` over the three
 * tracked globs changed 2 of 133 fixtures, `PortalListStyled.angular.ts` and
 * `PortalListStyledScss.angular.ts`, each by the one `createEmbeddedView` context line. Those are
 * the only tracked fixtures that create a portal view; no tracked fixture's source uses a
 * character reference or a whole-scope slot fill, the other emitter changes in that range, so
 * nothing else was due to change. The next advance owes the same diff.
 * Previously advanced to `d9178cdb3` (2026-12-08), the data-table 0.10 final fix wave's rebless commit
 * (B3: the whitespace after an `r-if` chain is no longer swallowed by the else-lookahead, so the
 * formatting line break after a closing `}` stays in the emitted template). The owed
 * prohibition-5 hand-diff (performed, not deferred): `git diff --name-only 5ca2774da d9178cdb3`
 * over the three tracked globs changed 11 of 133 fixtures (9 dist-parity, 1 regressions, 1
 * slot-matrix). Every hunk is a line break (and indentation) added after a control-flow `}`, or
 * a trailing blank line before the template's closing backtick (PortalOverlay). Each changed
 * template was parsed with `@angular/compiler` 21.2.13 `parseTemplate` (preserveWhitespaces:
 * false) at both commits: the node trees are identical once source locations are ignored, so
 * nothing renders differently. A scan of the 122 unchanged fixtures for the other shapes this
 * wave touched on Angular (`@for` bodies with text at an edge, <pre>/<textarea>, a `{{ }}`
 * attribute spanning lines, a same-line space after a block, a no-break space, a block followed
 * directly by text) found only false positives: a <pre> holding a lone interpolation
 * (PropDefaultCoercion) and `&ngsp;` between interpolations already in the 5ca2774da baseline
 * (tstype-discriminated-model-narrow). The next advance owes the same diff.
 * Previously advanced to `5ca2774da` (2026-12-08), the data-table 0.10 patch's whitespace reblesses
 * (Gate A: template whitespace on Vue's condense rules, 84074e0e5 + 7c0acc4e3, and the X-2 slot
 * fallback commit f32df017a). The owed prohibition-5 hand-diff (performed, not deferred):
 * `git diff --name-only 25b9cd778 5ca2774da` over the three tracked globs changed 26 of 133
 * fixtures. Every one either had a slot fallback or control-flow block with blank wrapping lines,
 * an edge line break next to an interpolation, or a whitespace-only node between interpolations or
 * an interpolation and an element (now `&ngsp;`). A scan of the 107 unchanged fixtures for those
 * shapes (multi-line text, same-line space between tags, blank line before `}`, interpolation
 * next to a line break and an element, <pre>/<textarea>) found only false positives: `@if (...) {`
 * control-flow text and a <pre> holding a lone interpolation. The first pass of this check found
 * a real gap (Tab, the ThemedButton family, BadgeGridStyledScss unchanged though their button
 * text sat between edge line breaks), fixed in 7c0acc4e3. The next advance owes the same diff.
 * Previously advanced to `25b9cd778` (2026-12-07), quick 261207-aqa's third regen commit (the
 * review fixes): a component whose TEMPLATE calls `__rozieCvaOnChange(...)` (an `r-model` binding on
 * a form input) now declares it `protected` instead of `private`, because a template type-check
 * block cannot reach a private member (TS2341 under strictTemplates). The owed prohibition-5
 * hand-diff (performed, not deferred): `git diff --name-only 6551e0928 25b9cd778` over the three
 * tracked globs changed 2 of 133 fixtures (`dist-parity/WrapperModal`, `regressions/
 * 06.4-lit-checkbox-rmodel`), and they are exactly the fixtures whose emitted template calls
 * `__rozieCvaOnChange(` or the new `__rozieCvaSet(`; the other 131 have no such template call and
 * keep `private`. The next advance owes the same by-hand diff.
 * Previously advanced to `6551e0928` (2026-12-07), quick 261207-aqa's second regen commit (the
 * auto-CVA write site): the `__rozieCvaOnChange(...)` argument is no longer a re-evaluated clone
 * of the write's right-hand side but the model read back after the setter (`this.value()` in
 * class code, `value()` in a template), and a CVA write inline in a template handler is emitted as
 * `;`-separated statements (the comma form is rejected by Angular's template parser). The owed
 * prohibition-5 hand-diff (performed, not deferred): `git diff --name-only 8f6f938c9 6551e0928`
 * over the three tracked globs changed 9 of 133 fixtures (6 dist-parity, 3 regressions), and
 * every one carries an author-side CVA model write whose callback argument changed. None of the
 * 124 unchanged fixtures does: the only `__rozieCvaOnChange(` calls left in them are the `r-model`
 * bindings `(ngModelChange)="x.set($event); __rozieCvaOnChange($event)"` (`WrapperModal`,
 * `06.4-lit-checkbox-rmodel`), whose argument is the plain `$event` and was already single-
 * evaluation. The next advance owes the same by-hand diff.
 * Previously advanced to `8f6f938c9` (2026-12-07), quick 261207-aqa's regen commit
 * (the Angular zone boundary): every author `$onMount` hook and `$watch`
 * callback now sits in `this.__rozieNgZone.runOutsideAngular(...)`, script and
 * `<listeners>` `$emit`, script-side model writes (setter + CVA callback) and
 * portal view creation re-enter via `this.__rozieNgZone.run(...)`, a component
 * with one of those gains `private __rozieNgZone = inject(NgZone);` as its first
 * class field, and an empty-object `<data>` default is typed
 * `signal<Record<string, any>>({})`. The owed prohibition-5 hand-diff
 * (performed, not deferred): `git diff --name-only 652573be3 8f6f938c9` over the
 * three tracked globs changed 32 of 133 fixtures (22 dist-parity, 10
 * regressions), and every one of them carries a `__rozieNgZone` wrapper or a
 * widened `{}` state default. None of the 101 unchanged fixtures contains an
 * author-side wrapped construct: no `ngAfterViewInit`, no `.emit(`, no
 * `__rozieWatchInitial`, no portal slot and no `signal({})`; their only model
 * `.set(` calls are the emitter-owned CVA `writeValue()` body (Angular forms
 * calls it) and one template-context debounce handler
 * (`spike012-r5-c3-angular-assign-rhs-lower`), neither of which is wrapped by
 * design. The next advance owes the same by-hand diff.
 * Previously advanced to `652573be3` (2026-11-13): every Angular input, output,
 * model and event-output field now carries an explicit type annotation so a
 * `strict: false` leaf build keeps `| undefined` / `| null` in its `.d.ts`,
 * and `(T) | null` parenthesizes only a function type. The owed prohibition-5
 * hand-diff (performed, not deferred): over the three tracked globs, 98 of 133
 * fixtures changed, and each differs from `26f79d865` only by those
 * annotations and the dropped parentheses (checked by stripping both and
 * byte-comparing). The other 35 declare no input, output or model field, so
 * none of them should have changed.
 * Previously advanced to `26f79d865` (tstype-props final review M2): adds the new
 * regression fixture `regressions/tstype-discriminated-model-narrow` (a
 * `tsType` discriminated-union model prop, concise-arrow conditional now
 * hoisted to one `const v = this.sel()` read; tsc-gated by the Angular
 * polymorphic-model-guard-narrow typecheck test). The owed prohibition-5
 * hand-diff (performed, not deferred): `git diff 54962c575 26f79d865` over the
 * three tracked globs is exactly that one ADDED file; no existing tracked
 * fixture changed.
 * Previously advanced to `54962c575f76892ff927803ed3f2ad23d192ca8a`
 * (54962c575): a `:class` value that may hold an object or nested array inside
 * a list is flattened through `rozieClass(...)` (`[class]="rozieClass(x)"` /
 * `[ngClass]="rozieClass(x)"`, plus the `rozieClass as __rozieClass` runtime
 * import and the delegating `rozieClass` class method); provable strings,
 * plain object literals and arrays of provable strings stay unwrapped. The
 * owed prohibition-5 hand-diff (performed, not deferred): `git diff e9e18bb10
 * 54962c575` over the three tracked globs changed 5 fixtures (the four
 * ThemedButton* dist-parity fixtures, `[ngClass]="variant()"`, and
 * regressions/class-normalizer-shapes); every unchanged tracked fixture's
 * `[class]`/`[ngClass]` value is an object literal, a string concat, a
 * template literal or an array of string literals.
 * Previously advanced to `e9e18bb108a2ca0770bf4d5c9fd0ee538b1ac930`
 * (e9e18bb10): the class fields Angular templates call — guarded (`_guarded*`),
 * `debounced*` / `throttled*` and same-event `_merged_*` wrappers — are
 * `protected` instead of `private` (strict template type-checking rejects a
 * private member, TS2341). The owed prohibition-5 hand-diff (performed, not
 * deferred): `git diff e2e327a91 e9e18bb10` over the three tracked globs
 * changed 8 of 132 fixtures, every changed line a `private` → `protected`
 * swap on one of those wrappers, and no tracked fixture at e9e18bb10 still has
 * a `private` wrapper its template calls (Dropdown's `<listeners>`
 * `throttledLReposition` stays private: only class code calls it).
 * Previously advanced to `e2e327a91eabc9b0d28d1172ac99a4dcd538dfae`
 * (e2e327a91): `rozieModel(...)` takes the component's own
 * `{ signal, computed, untracked }` (the runtime's own `@angular/core` copy made
 * signals the app's change detection could not see), and `untracked` joins the
 * `@angular/core` import of every component with a two-way prop. The owed
 * prohibition-5 hand-diff (performed, not deferred): over all 188 Angular
 * fixtures tracked at cf49212a9, every one containing `rozieModel<` changed
 * (15: 8 dist-parity, 7 regressions) and no other fixture did.
 * Previously advanced to `cf49212a9b23cdd68a6f6fa6c7fadc38dcbba7a9`
 * (cf49212a9), the compiler-fixes-from-select commit: two-way props lower to
 * `rozieModel` over an aliased input + `<name>Change` output (was `model()`),
 * `$onUpdate` to `ngAfterViewChecked()`, an output named `change`/`submit`/
 * `reset`/`select` gains a host native-event guard. The owed prohibition-5
 * hand-diff (performed, not deferred): `git diff d75d6777d cf49212a9` over the
 * three tracked globs changed 15 of 132 fixtures, each carrying one of those
 * shapes; none of the 117 unchanged fixtures still contains `= model<`, an
 * `effect(() => () =>`, a `change`/`submit`/`reset`/`select` output, or a
 * top-level `return` in `ngAfterViewInit()`. The next advance owes the same.
 * Previously advanced during the release-0.8.0 prep to
 * `d75d6777df434d8c240f6c1caf2def7d1bdc9b7d` (d75d6777d), the audit commit that made Angular's `.outside` listeners
 * capture-phase (`renderer.listen('document', 'click', handler)` →
 * `listenTarget.addEventListener('click', handler, true)`). It re-blessed the
 * Dropdown fixture in the same commit but did not run this suite, so 4b went
 * red against `f22b0ee46` (Typecheck + Angular matrix on the pushed wave). The
 * owed prohibition-5 hand-diff (performed, not deferred): `git diff
 * f22b0ee46 d75d6777d` over the three tracked globs changes exactly
 * `tests/dist-parity/fixtures/Dropdown.angular.ts`, the only tracked fixture
 * whose source declares an `.outside` listener (examples/Modal.rozie mentions
 * `.outside` only in a comment; its document listener is `@keydown.escape`).
 * No tracked fixture changed after d75d6777d.
 * Previously advanced by Quick task 260929-lyc to
 * `f22b0ee4686994a061ffb0ccec1d915364431159` — quick 260929-mn8's commit, which
 * re-blessed the Dropdown/Modal dist-parity fixtures for the deliberate
 * `<listeners>` handler-shape parity fix (method-ref handlers are now invoked
 * with the DOM event: `this.close();` → `((this.close) as (...args: any[]) =>
 * any)($event);`). mn8 did not run this suite, so 4b went red against the prior
 * `7bbca75dd` baseline. The owed prohibition-5 hand-diff for this advance
 * (performed, not deferred): `git diff --name-only 7bbca75dd f22b0ee46` scoped
 * to the three globs `listAngularFixtureFiles()` tracks returned exactly
 * `tests/dist-parity/fixtures/Dropdown.angular.ts` and
 * `tests/dist-parity/fixtures/Modal.angular.ts`. Those are precisely the two
 * tracked fixtures (of 132) whose `.rozie` source declares a `<listeners>`
 * block (examples/SearchInput.rozie only mentions it in a comment). Nothing
 * that should have changed stayed the same, and nothing else drifted.
 * Previously advanced by Quick task 260830-j53 to `7bbca75dd`; before that by
 * Quick task 260829-cd4 to
 * `ba42bc291c7e32fca77cd1f015578b1d84bcda8a` — that quick task's own `pnpm
 * --filter dist-parity bootstrap` re-bless commit, which hoisted the
 * `$portals` closure to component/class scope on react/angular/lit (Task 3's
 * emitter fix: the closure moves from a `const` local scoped to
 * `ngAfterViewInit()` into a private class field, `this.`-qualified). This IS
 * the owed prohibition-5 hand-diff for this advance (performed, not
 * deferred): `git diff --name-only 179dbf03447ec44a9828924e3bfd24d4b661d1bb
 * ba42bc291c7e32fca77cd1f015578b1d84bcda8a` scoped to the same three globs
 * `listAngularFixtureFiles()` below tracks returned exactly two paths,
 * `tests/dist-parity/fixtures/PortalListStyled.angular.ts` and
 * `tests/dist-parity/fixtures/PortalListStyledScss.angular.ts` — precisely
 * the two tracked fixtures that declare a portal slot, out of 139 tracked
 * fixtures. Nothing else in the tracked corpus silently drifted. The freshly
 * advanced baseline again makes prohibition 5's machine-checkable half
 * vacuous by construction; the next advance owes this same by-hand diff.
 * Previously advanced by Phase 82 Plan 05 to
 * `179dbf03447ec44a9828924e3bfd24d4b661d1bb` (see prior paragraph, now
 * superseded) — before that, Phase 81 Plan 06 to
 * `1b1d444cb2d23b022559d7b694df23b1394e8894`.
 */
// NOTE: reading this commit requires real git history. CI must check out with
// `fetch-depth: 0` — actions/checkout's default depth-1 shallow clone does not
// contain this object, and every gate below then fails with
// "Command failed: git show …" (134 of 144 tests, one root cause). The
// angular-matrix workflow sets it explicitly; keep them in sync.
const BASELINE_COMMIT = 'f32d99a3f';

/** `git show <commit>:<path>` — throws if the path did not exist at that commit. */
function readAtBaseline(relPath: string): string {
  return execFileSync('git', ['show', `${BASELINE_COMMIT}:${relPath}`], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
}

/**
 * Every Angular fixture family this phase's rebless passes touched.
 *
 * Phase 80 Plan 12 — widened the slot-matrix glob from
 * `expected.angular.ts` to `expected*.angular.ts` so it also catches
 * `expected.wrapper.angular.ts` (the `consumer-re-projection` wrapper
 * fixture, which the D-09 widening also drifted — a real tracked fixture
 * this sweep previously silently skipped by filename shape, not by design).
 */
function listAngularFixtureFiles(): string[] {
  const out = execFileSync(
    'git',
    [
      'ls-files',
      'tests/dist-parity/fixtures/*.angular.ts',
      'tests/slot-matrix/fixtures/*/expected*.angular.ts',
      'tests/regressions/fixtures/*/expected.angular.ts',
    ],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  );
  return out.split('\n').filter((l) => l.length > 0);
}

/**
 * Quick task 260818-okc (Task 3) — the GENERALIZED region-discovery helper
 * for prohibition 1's source-level case. Finds every occurrence of the
 * shared `ngDevMode` guard text — each occurrence begins a dev-mode-guarded
 * region, whether that region is an `effect(() => { ... });` arrow body or a
 * bare `ngAfterContentInit() { ... }` method body (or any future
 * dev-mode-guarded shape sharing the same guard text). Does not attempt to
 * locate each region's closing brace: by construction, every `console.` call
 * this emitter produces is the FIRST guard-protected statement's sibling
 * inside its own region, and no unguarded `console.` call is ever emitted
 * between two regions — so "at least one guard occurrence precedes this
 * console. call, in source order" is a sufficient, shape-agnostic
 * region-membership test without hardcoding either header text.
 */
function findGuardOccurrences(code: string): number[] {
  const guardText = 'globalThis as { ngDevMode?: unknown }';
  const idxs: number[] = [];
  let idx = code.indexOf(guardText);
  while (idx !== -1) {
    idxs.push(idx);
    idx = code.indexOf(guardText, idx + guardText.length);
  }
  return idxs;
}

describe('prohibition 1 — MUST NOT emit console output from compiled components in production builds', () => {
  it('source-level: every `console.` occurrence in the emitted record-path producer sits inside a dev-mode-guarded region, with the guard preceding it in source order — GENERALIZED to discover ALL such regions (was: isolated the single effect() block; see the doc comment above this describe block for why ProducerRecordPath specifically needs this)', () => {
    const code = compileAngular(readFixture('ProducerRecordPath'), 'ProducerRecordPath.rozie');
    const guardIdxs = findGuardOccurrences(code);
    expect(guardIdxs.length).toBeGreaterThan(0);

    const consoleOccurrences: number[] = [];
    let idx = code.indexOf('console.');
    while (idx !== -1) {
      consoleOccurrences.push(idx);
      idx = code.indexOf('console.', idx + 1);
    }
    expect(consoleOccurrences.length).toBeGreaterThan(0);
    for (const occ of consoleOccurrences) {
      const precedingGuards = guardIdxs.filter((g) => g < occ);
      expect(precedingGuards.length).toBeGreaterThan(0);
    }
  });

  it('behavioral: mounting the duplicate-runtime-key consumer with dev mode OFF produces zero console output (DESIRED post-fix — blocked by OPEN RISK R-80-NG0203 today)', () => {
    const g = globalThis as { ngDevMode?: unknown };
    const prevDevMode = g.ngDevMode;
    g.ngDevMode = false;
    try {
      ensureTestBedInit();
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ imports: [ConsumerDuplicateRuntimeKeys] });
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const fixture = TestBed.createComponent(ConsumerDuplicateRuntimeKeys);
      fixture.detectChanges();

      expect(warnSpy).not.toHaveBeenCalled();
      expect(logSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();

      warnSpy.mockRestore();
      logSpy.mockRestore();
      errorSpy.mockRestore();
      fixture.destroy();
    } finally {
      g.ngDevMode = prevDevMode;
    }
  });
});

// Phase 80 Plan 12 — AMENDED (D-09 fix, 80-CONTEXT.md D-09, SPEC prohibition
// #2 amendment). OLD wording: "MUST NOT make @rozie/runtime-angular a
// dependency of Angular output that does NOT use record-path slots" — this
// tied the dependency boundary to how a producer named its OWN slots
// (identifier vs. record-only), which is exactly the accidental coupling
// that silently dropped a consumer's dynamic `#[expr]` fill whenever its
// target producer's own slots happened to be static identifier names
// (deferred-items.md #3, the D-09 regression this whole plan closes). NEW
// wording: "MUST NOT make @rozie/runtime-angular a dependency of Angular
// output that declares NO slots" — the boundary is now `ir.slots.length >
// 0` (the SAME gate that already governed the `templates` input), so the
// runtime dependency tracks "does this component participate in slot
// filling at all," not "what shape are its own slot names." The
// `ProducerIdentifierOnly` case below INVERTS from a negative assertion
// (Plan 07) to a positive control (Plan 12) for exactly this reason — it
// is no longer on the safe side of the boundary, and pinning it as a
// negative would silently re-encode the bug this plan fixed.
// Quick task 260819-sg9 (Tier 2) — AMENDED AGAIN. `createRozieAttrApplier`/
// `createRozieHostAttrsReader` widened the `@rozie/runtime-angular` import
// gate beyond slots: ANY component whose single-root template gets the
// default `inherit-attrs` auto-fallthrough `$attrs` spread now ALSO
// references the runtime package, regardless of whether it declares slots.
// `examples/Counter.rozie` is zero-slot but IS single-root with default
// `inherit-attrs`, so it legitimately gains the spread factories — the
// prior "SOLE remaining negative boundary" framing no longer holds for
// Counter. The prohibition's SUBJECT (the SLOT dependency boundary — "output
// that declares NO slots must not depend on the slot machinery") is
// untouched; only Counter's role as a package-level control is retired.
// Split into two boundaries: Counter narrows to the SLOT-machinery-specific
// assertion (no RozieSlot, no contentChildren), and
// `examples/ROnProbe.rozie` (`inherit-attrs="false"` + no spread) becomes
// the PACKAGE-LEVEL boundary — a component using none of the runtime
// package's exports at all.
describe('prohibition 2 — AMENDED: MUST NOT make @rozie/runtime-angular a dependency of Angular output that declares NO slots', () => {
  it('a zero-slot component (examples/Counter.rozie) emits no slot-machinery reference — the SLOT dependency boundary (it now legitimately imports the spread factories via the default $attrs auto-fallthrough, unrelated to slots)', () => {
    const code = compileAngular(readExample('Counter'), 'Counter.rozie');
    expect(code).not.toContain('RozieSlot');
    expect(code).not.toContain('contentChildren(');
    // Package-level note, not a boundary assertion: Counter DOES reference
    // @rozie/runtime-angular now (the spread factories), which is why it can
    // no longer serve as the package-level control below.
    expect(code).toContain('@rozie/runtime-angular');
  });

  it('a genuinely no-runtime-package component (examples/ROnProbe.rozie, inherit-attrs="false", no slots, no spread) emits no reference to @rozie/runtime-angular at all — the PACKAGE-LEVEL boundary', () => {
    const code = compileAngular(readExample('ROnProbe'), 'ROnProbe.rozie');
    expect(code).not.toContain('@rozie/runtime-angular');
  });

  it("POSITIVE CONTROL (inverted from Plan 07's negative): a component with only identifier-named static slots (ProducerIdentifierOnly) legitimately DOES import @rozie/runtime-angular under the amended, widened intake gate", () => {
    const code = compileAngular(
      readFixture('ProducerIdentifierOnly'),
      'ProducerIdentifierOnly.rozie',
    );
    expect(code).toMatch(/import \{[^}]*\bRozieSlot\b[^}]*\} from '@rozie\/runtime-angular';/);
    expect(code).toContain('contentChildren(RozieSlot');
  });

  it('POSITIVE CONTROL: a record-path producer (ProducerRecordPath) DOES import @rozie/runtime-angular — proves the zero-slot negative assertion above is not vacuous', () => {
    const code = compileAngular(readFixture('ProducerRecordPath'), 'ProducerRecordPath.rozie');
    expect(code).toMatch(/import \{[^}]*\bRozieSlot\b[^}]*\} from '@rozie\/runtime-angular';/);
  });
});

describe("prohibition 3 — MUST NOT remove, narrow, or silently retype the producer's `templates` input", () => {
  it('the emitted record-path producer still declares the exact pre-phase `templates` signal input text', () => {
    const code = compileAngular(readFixture('ProducerRecordPath'), 'ProducerRecordPath.rozie');
    // Read verbatim from emitScript.ts rather than paraphrasing (per Task 3's
    // explicit instruction). The explicit `InputSignal<...>` annotation (2026-11-13)
    // states the same type the initializer infers; it keeps `| undefined` in a
    // `strict: false` build's `.d.ts`, and is not a retype.
    expect(code).toContain(
      "templates: import('@angular/core').InputSignal<Record<string, TemplateRef<unknown>> | undefined> = input<Record<string, TemplateRef<unknown>> | undefined>(undefined);",
    );
  });
});

describe('prohibition 4a — RETAINED byte-identical: @ContentChild declaration path, per-slot context interfaces, consumer static filler markup, static-content-child-leftmost precedence', () => {
  const files = listAngularFixtureFiles();

  it('discovers a non-trivial set of tracked Angular fixture files (sanity — a broken glob would make every case below vacuous)', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('the identifier-only producer keeps its exact pre-fix @ContentChild declarations and per-slot context interfaces — what prohibition 4 was really protecting, unaffected by the 4b amendment', () => {
    const code = compileAngular(
      readFixture('ProducerIdentifierOnly'),
      'ProducerIdentifierOnly.rozie',
    );
    expect(code).toContain(
      "@ContentChild('header', { read: TemplateRef }) headerTpl?: TemplateRef<HeaderCtx>;",
    );
    expect(code).toContain(
      "@ContentChild('footer', { read: TemplateRef }) footerTpl?: TemplateRef<FooterCtx>;",
    );
    expect(code).toMatch(/interface HeaderCtx\b/);
    expect(code).toMatch(/interface FooterCtx\b/);
  });

  it('static content-child stays the LEFTMOST operand in the amended three-tier resolution chain (D-02 invariant, unaffected by the 4b amendment)', () => {
    const code = compileAngular(
      readFixture('ProducerIdentifierOnly'),
      'ProducerIdentifierOnly.rozie',
    );
    const match = code.match(
      /\*ngTemplateOutlet="\((\w+Tpl)\s*\?\?\s*__rozieFillMap\(\)\['([^']+)'\]\s*\?\?\s*templates\(\)\?\.\['([^']+)'\]\)/,
    );
    expect(match).not.toBeNull();
    expect(match![1]).toBe('headerTpl');
    expect(match![2]).toBe('header');
  });

  it("a real consumer's plain static named fill (ModalConsumer's Modal 1 #header) still emits the exact pre-fix filler markup — an <ng-template #name> projection, never a [rozieSlot] marker; this fixture is NOT in this plan's own rebless set (verified: it never appears in the 42-file Task 2 commit), so its unchanged form IS the 4a control", () => {
    const code = readFileSync(
      join(REPO_ROOT, 'tests/dist-parity/fixtures/ModalConsumer.angular.ts'),
      'utf8',
    );
    expect(code).toContain('<ng-template #header let-close="close">');
    expect(code).not.toMatch(/#header[^>]*\[rozieSlot\]/);
  });
});

// Quick task 260819-sg9 (Tier 2, Task 3 STEP 9-10) — RETIRED the machine-
// checked inverse transform Phase 80 Plan 12 introduced (and Quick task
// 260819-qo8 extended). See this file's header comment for the full
// rationale. Prohibition 4b is restored to its ORIGINAL, strictly stronger
// form: whole-file byte-identity against `BASELINE_COMMIT` for every tracked
// non-record-path Angular fixture, no enumerated tolerances. The advanced
// baseline (this quick task's own re-bless commit) already reflects every
// legitimate emitter change up to and including this quick task, so there
// is no longer a "record path" carve-out to maintain here — every tracked
// fixture is checked, unconditionally.
describe('prohibition 4b — the emitted Angular fixture is byte-identical to BASELINE_COMMIT (RESTORED from the retired 260819-qo8/Phase-80-Plan-12 inverse-transform amendment)', () => {
  const files = listAngularFixtureFiles();

  it.each(files)('%s: byte-identical to the baseline commit', (relPath) => {
    const current = readFileSync(join(REPO_ROOT, relPath), 'utf8');
    const baseline = readAtBaseline(relPath);
    if (current !== baseline) {
      throw new Error(
        `${relPath}: not byte-identical to BASELINE_COMMIT (${BASELINE_COMMIT}) — a real emitted-output regression, or BASELINE_COMMIT needs advancing again after a deliberate emitter change.`,
      );
    }
    expect(current).toBe(baseline);
  });
});

describe('prohibition 5 — MUST NOT re-bless a fixture without a behavioral assertion establishing the new bytes are correct', () => {
  // This prohibition routes to JUDGMENT and cannot be fully automated (SPEC's
  // explicit verification: judgment). The judgment half — each rebless
  // citing the runtime test or precedence check that proves its new bytes —
  // lives in the commit message of whichever change re-blessed the fixture,
  // and is reviewed there, not here.
  //
  // Quick task 260819-sg9 (Tier 2, Task 3 STEP 9-10) RETIRED the
  // machine-checkable half (the `RECORD_PATH_FIXTURES` "must differ from
  // baseline" list) alongside the `BASELINE_COMMIT` advance: at a freshly
  // advanced baseline, every tracked fixture is (by construction, per
  // prohibition 4b above) byte-identical to that baseline, so a "must
  // differ from baseline" assertion would be vacuously true for the entire
  // corpus — not a real check. This is a genuine loss of automated coverage
  // for the specific failure mode "an emitter change should have touched
  // this fixture but silently didn't" — that check must be re-established
  // BY HAND against the NEXT baseline advance (diff the two baseline commits
  // and confirm every fixture the change was supposed to touch actually
  // changed), not assumed to still be running here.
  it('the machine-checkable half of this prohibition is retired at the current BASELINE_COMMIT — see the doc comment above for why, and re-establish it by hand at the next baseline advance', () => {
    expect(true).toBe(true);
  });
});
