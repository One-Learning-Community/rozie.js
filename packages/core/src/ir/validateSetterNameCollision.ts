/**
 * validateSetterNameCollision — quick 261213-8pe (ROZ165 STATE_SETTER_NAME_COLLISION).
 *
 * React and Solid generate one setter per `<data>` key and per `model: true`
 * prop, named `'set' + capitalize(name)` (`log` → `setLog`). A binding named
 * exactly like that setter is declared a second time in the React and Solid
 * output (`Identifier 'setLog' has already been declared`) while Vue, Svelte,
 * Angular and Lit compile it. This pass turns that silent 2-of-6 failure into
 * one author-time ERROR on every target, so a component stays portable.
 *
 * OWNERS (bindings that get a generated setter on React AND Solid): every
 * `ir.state` entry and every `ir.props` entry with `isModel === true`.
 *
 * For an owner with setter S the output declares S twice when S equals:
 *   1. another `<data>` key                         (`ir.state`)
 *   2. a model prop                                 (`ir.props`, isModel)
 *   3. a `$computed`                                (`ir.computed`)
 *   4. a ref name: React emits `const <ref> = useRef(...)`
 *   5. a ref name + 'Ref': Solid emits `let <ref>Ref`
 *   6. the setter of a DIFFERENT, EARLIER owner     (`log` and `Log`)
 *
 * Verified NOT to declare twice (so never flagged): non-model props (React
 * reads `props.x`, Solid `local.x`), top-level `<script>` helpers / consts /
 * lets / `$inject` locals (React and Solid auto-rename them to `setX$local`,
 * Phase 46 ITEM-5 D-02 — ROZ524 is now only an internal assertion), imports,
 * r-for aliases (block scope), emits and slots (member fields). Capitalization
 * is exact: `settings` beside `tings`, `log` beside `setlog` and a lone `setLog`
 * are all clean.
 *
 * Runs on the IR AFTER `deconflictStateExposeCollision(ir)` (lower.ts) because
 * that pass renames a `<data>` key or `$computed` colliding with an `$expose`
 * verb to `X$local`, and the emitters generate the setter from the renamed name.
 *
 * `setterOf` is byte-identical to the `capitalize` helpers the emitters use
 * (core cannot import a target package, so it is inlined — the ROZ148
 * `toPascalCase` precedent):
 *   - packages/targets/react/src/emit/emitScript.ts          (`capitalize`, model props + data)
 *   - packages/targets/react/src/rewrite/rewriteScript.ts    (`capitalize`)
 *   - packages/targets/solid/src/emit/emitScript.ts          (`capitalize`, model props + data)
 *   - packages/targets/solid/src/rewrite/rewriteTemplateExpression.ts (`capitalize`)
 *
 * Local-IR-only; per D-08 collected-not-thrown (NEVER throws). Mutates
 * `diagnostics` in place; never mutates `ir`. One diagnostic per owner.
 *
 * @experimental — shape may change before v1.0
 */
import { RozieErrorCode } from '../diagnostics/codes.js';
import type { Diagnostic } from '../diagnostics/Diagnostic.js';
import type { SourceLoc } from '../ast/types.js';
import type { IRComponent } from './types.js';

/** `'set' + capitalize(name)` — mirrors the React/Solid emitter `capitalize` helpers. */
function setterOf(name: string): string {
  return 'set' + name.charAt(0).toUpperCase() + name.slice(1);
}

interface Owner {
  kind: '<data> key' | 'model prop';
  name: string;
  setter: string;
  loc: SourceLoc;
}

export function validateSetterNameCollision(
  ir: IRComponent,
  diagnostics: Diagnostic[],
): void {
  try {
    const owners: Owner[] = [];
    for (const s of ir.state ?? []) {
      if (s.name === '') continue;
      owners.push({ kind: '<data> key', name: s.name, setter: setterOf(s.name), loc: s.sourceLoc });
    }
    for (const p of ir.props ?? []) {
      if (!p.isModel || p.name === '') continue;
      owners.push({ kind: 'model prop', name: p.name, setter: setterOf(p.name), loc: p.sourceLoc });
    }
    if (owners.length === 0) return;

    const stateByName = new Map((ir.state ?? []).map((s) => [s.name, s]));
    const modelPropByName = new Map(
      (ir.props ?? []).filter((p) => p.isModel).map((p) => [p.name, p]),
    );
    const computedByName = new Map((ir.computed ?? []).map((c) => [c.name, c]));
    const refByName = new Map((ir.refs ?? []).map((r) => [r.name, r]));
    const refBySuffixedName = new Map((ir.refs ?? []).map((r) => [r.name + 'Ref', r]));

    const seenSetters = new Map<string, Owner>();

    for (const owner of owners) {
      const S = owner.setter;

      const push = (
        claimantLoc: SourceLoc,
        claimed: string,
        extra: string,
        relatedMessage: string,
        relatedLoc: SourceLoc,
      ): void => {
        diagnostics.push({
          code: RozieErrorCode.STATE_SETTER_NAME_COLLISION,
          severity: 'error',
          message: `'${S}' is declared twice in the React and Solid output: it is the setter generated for the ${owner.kind} '${owner.name}', and ${claimed}${extra}.`,
          loc: claimantLoc,
          hint: `Rename '${S}' or '${owner.name}' so no binding is named 'set' plus another binding's capitalized name. ROZ165 is an error on every target so the component compiles the same everywhere.`,
          related: [{ message: relatedMessage, loc: relatedLoc }],
        });
      };
      const ownerRelated = `${owner.kind} '${owner.name}' declared here (its setter is '${S}')`;

      // 1. another <data> key (a key is never its own setter: `setX` !== `x`).
      const dataClaim = stateByName.get(S);
      if (dataClaim !== undefined) {
        push(dataClaim.sourceLoc, `it is also the <data> key '${S}'`, '', ownerRelated, owner.loc);
        seenSetters.set(S, owner);
        continue;
      }

      // 2. a model prop.
      const modelClaim = modelPropByName.get(S);
      if (modelClaim !== undefined) {
        push(modelClaim.sourceLoc, `it is also the model prop '${S}'`, '', ownerRelated, owner.loc);
        seenSetters.set(S, owner);
        continue;
      }

      // 3. a $computed.
      const computedClaim = computedByName.get(S);
      if (computedClaim !== undefined) {
        push(computedClaim.sourceLoc, `it is also the $computed '${S}'`, '', ownerRelated, owner.loc);
        seenSetters.set(S, owner);
        continue;
      }

      // 4. a ref named exactly S (React declares a ref under its own name).
      const refClaim = refByName.get(S);
      if (refClaim !== undefined) {
        push(
          refClaim.sourceLoc,
          `it is also the ref '${S}'`,
          ` (React declares a ref under its own name)`,
          ownerRelated,
          owner.loc,
        );
        seenSetters.set(S, owner);
        continue;
      }

      // 5. a ref R with R + 'Ref' === S (Solid declares it as `<R>Ref`).
      const refSuffixClaim = refBySuffixedName.get(S);
      if (refSuffixClaim !== undefined) {
        push(
          refSuffixClaim.sourceLoc,
          `it is also the ref '${refSuffixClaim.name}'`,
          ` (Solid declares it as '${S}')`,
          ownerRelated,
          owner.loc,
        );
        seenSetters.set(S, owner);
        continue;
      }

      // 6. an EARLIER owner whose setter is also S (`log` and `Log`).
      const earlier = seenSetters.get(S);
      if (earlier !== undefined && earlier !== owner) {
        diagnostics.push({
          code: RozieErrorCode.STATE_SETTER_NAME_COLLISION,
          severity: 'error',
          message: `'${S}' is declared twice in the React and Solid output: it is the setter generated for the ${owner.kind} '${owner.name}', and it is also the setter generated for the ${earlier.kind} '${earlier.name}'.`,
          loc: owner.loc,
          hint: `Rename '${owner.name}' or '${earlier.name}' so their capitalized names differ. ROZ165 is an error on every target so the component compiles the same everywhere.`,
          related: [
            {
              message: `${earlier.kind} '${earlier.name}' declared here (its setter is '${S}')`,
              loc: earlier.loc,
            },
          ],
        });
        continue;
      }
      seenSetters.set(S, owner);
    }
  } catch {
    // D-08: a malformed or partial IR must never crash compile() or a Vite build.
  }
}
