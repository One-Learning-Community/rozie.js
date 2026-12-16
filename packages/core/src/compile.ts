/**
 * compile() — Phase 6 public API entrypoint (DIST-01 / D-80).
 *
 * The single source of truth for `.rozie` → per-target compilation.
 * Consumed by:
 *   - `@rozie/unplugin` (Vite/Rollup/Webpack/etc plugin) — load hook
 *   - `@rozie/babel-plugin` (Webpack/Metro pipelines) — ImportDeclaration visitor
 *   - `@rozie/cli` (`rozie build`) — per (input × target) tuple dispatch
 *
 * Internal sequencing (D-80 / RESEARCH §"compile() Public API Surface"):
 *   1. parse(source, { filename })
 *   2. lowerToIR(ast, { modifierRegistry })
 *   3. switch (opts.target):
 *        case 'vue':     emitVue(ir, emitOpts)
 *        case 'react':   emitReact(ir, emitOpts) + emitReactTypes(ir) (Plan 06-02 D-84)
 *        case 'svelte':  emitSvelte(ir, emitOpts)
 *        case 'angular': emitAngular(ir, emitOpts)
 *
 * Per D-81 collected-not-thrown: NEVER throws on user input. Errors flow
 * through `result.diagnostics`. `code: ''`, `map: null`, `types: ''` on fatal.
 *
 * Per D-82: `opts.modifierRegistry` defaults to `createDefaultRegistry()`.
 * Per D-83: `opts.types` defaults true; `opts.sourceMap` defaults true.
 *
 * Per Pitfall 6 (RESEARCH.md): when `wantSourceMap === false`, set
 * `result.map = null` regardless of what the emitter computed. The
 * emitter still pays the compute cost — revisit in v2 if hot-path
 * benchmarks show pressure.
 *
 * Note on emit-target imports: per RESEARCH §"compile() skeleton" we use
 * RELATIVE imports into the sibling target packages (matching the existing
 * pattern at `packages/unplugin/src/transform.ts:40-43`). Importing via
 * `@rozie/target-vue` package name would create a circular dep
 * (target-vue depends on @rozie/core). The relative-path strategy is
 * already proven by `@rozie/unplugin` — `tsdown` inlines workspace siblings
 * when bundling.
 *
 * Note on emitReactTypes: imported from `@rozie/target-react`'s
 * `packages/targets/react/src/emit/emitTypes.ts` (Plan 06-02 D-84). Used
 * only for the React target — Vue/Svelte/Angular are inline-typed via
 * defineProps<T>(), $props<T>(), and @Input() decorators respectively, so
 * `result.types` stays `''` for those targets.
 */
import { parse } from './parse.js';
import { lowerToIR } from './ir/lower.js';
import { createDefaultRegistry } from './modifiers/registerBuiltins.js';
import type { Diagnostic } from './diagnostics/Diagnostic.js';
import { stampMissingFilename } from './diagnostics/stampFilename.js';
import type { ModifierRegistry } from './modifiers/ModifierRegistry.js';
import type { SourceMap } from 'magic-string';
// Phase 07.2 Plan 01 Task 3 — wire IRCache + ProducerResolver + threadParamTypes
// into the lowerToIR → per-target-emit pipeline so consumer-side SlotFillerDecl
// gets producer paramTypes threaded onto it before any emitter sees the IR.
import { IRCache } from './ir/cache.js';
import { ProducerResolver } from './resolver/index.js';
import { threadParamTypes } from './ir/threadParamTypes.js';
// Phase 07.3 Plan 02 — consumer-side two-way binding validator. Runs AFTER
// threadParamTypes so any producer IR fetched for paramTypes threading is
// already cached (lookup-order-independent, but threading errors fire first).
import { validateTwoWayBindings } from './ir/validateTwoWayBindings.js';
import { validatePortalScopedStyle } from './ir/validatePortalScopedStyle.js';
// Phase 81 Plan 03 (R3 / SPEC D-04) — pre-emit `docs.example` markup
// validator. Reads only `ir.props`, needs no cache or resolver.
import { validatePropExampleMarkup } from './ir/validatePropExampleMarkup.js';
// Phase 10 Plan 04 — splice compiled SCSS-to-CSS into the emitter source string.
// For `<style lang="scss">` the six emitStyle.ts files slice rule bodies at byte
// offsets that index the COMPILED CSS (built by parseStyle, Plan 10-03); the
// helper substitutes that compiled CSS into the style-block body span so a later
// `source.slice(rule.loc.start, rule.loc.end)` lands on plain CSS (SPEC-REQ-2).
// No-op (byte-identical) for plain-CSS components (SPEC-REQ-8).
import { substituteCompiledStyle } from './codegen/substituteCompiledStyle.js';

// Per-target imports use RELATIVE paths to avoid the `@rozie/target-*` →
// `@rozie/core` circular dep (mirrors @rozie/unplugin's transform.ts).
import { emitVue } from '../../targets/vue/src/emitVue.js';
import { emitReact } from '../../targets/react/src/emitReact.js';
import { emitReactTypes } from '../../targets/react/src/emit/emitTypes.js';
import { emitSvelte } from '../../targets/svelte/src/emitSvelte.js';
import { emitAngular } from '../../targets/angular/src/emitAngular.js';
import { emitSolid } from '../../targets/solid/src/emitSolid.js';
import { emitLit } from '../../targets/lit/src/emitLit.js';

export type CompileTarget = 'vue' | 'react' | 'svelte' | 'angular' | 'solid' | 'lit';

/**
 * Options accepted by `compile()`.
 *
 * @public
 */
export interface CompileOptions {
  /** Required: the per-call target framework. */
  target: CompileTarget;
  /** Optional: filename label for diagnostics + source-map paths. */
  filename?: string;
  /**
   * Optional: a populated `ModifierRegistry`. When omitted, `compile()`
   * constructs `createDefaultRegistry()` (the 11 builtin impls) per call.
   */
  modifierRegistry?: ModifierRegistry;
  /** Default true. Set false to skip `.d.ts` emission (no-op for inline-typed targets). */
  types?: boolean;
  /** Default true. Set false to drop the SourceMap (emitter still pays the compute cost in v1 — Pitfall 6). */
  sourceMap?: boolean;
  /**
   * Phase 26 (D-11) — the GLOBAL, cross-target safe-interpolation opt-out.
   * Default ON. When `true` (or omitted), non-provably-primitive `{{ }}`,
   * `:attr`, and class interpolations are wrapped in the injected `rozieDisplay`
   * helper on the five non-Vue targets so a plain object/array renders identical
   * JSON everywhere (avoiding React's "Objects are not valid as a React child"
   * crash and the `[object Object]` divergence). When `false`, interpolation
   * reverts to RAW per-target emit (pre-phase behavior — re-exposes that crash if
   * a non-primitive is interpolated; the author's informed choice). Threaded into
   * `lowerToIR` via conditional-spread so OMITTING it is byte-identical to today.
   * Per-component override: the `<rozie safe-interpolation="…">` envelope attribute
   * wins over this global (force-OFF or force-ON). The bare-sigil diagnostic
   * (ROZ978) is unaffected — it is always-on (D-14).
   */
  safeInterpolation?: boolean;
  /**
   * Phase 07.2 D-01 — optional pre-built per-compiler-instance IR cache. When
   * omitted, `compile()` builds a fresh per-call instance. Pass a shared cache
   * across multiple `compile()` calls (e.g., from `@rozie/unplugin`) to
   * amortize producer parse + lower across the consumer set.
   */
  irCache?: IRCache;
  /**
   * Phase 07.2 D-02 / D-12 — optional pre-built producer resolver. When
   * omitted, `compile()` builds a fresh per-call instance rooted at
   * `opts.resolverRoot ?? process.cwd()`.
   */
  resolver?: ProducerResolver;
  /**
   * Phase 07.2 D-02 / D-12 — root directory for tsconfig discovery. Defaults
   * to `process.cwd()`. Each entrypoint (CLI / unplugin / babel-plugin /
   * Vite-runtime) MUST derive this consistently from a single source of
   * truth to preserve byte-identical dist-parity (RESEARCH Pitfall 1).
   */
  resolverRoot?: string;
  /**
   * Phase 23 — the FIRST per-target emit-semantics config namespace. Each
   * `<target>: { ... }` key carries options that affect ONLY that target's
   * emit, threaded into the matching emitter's `Emit*Options`. Omission
   * preserves the emitter-side default (Angular CVA defaults ON via
   * `opts.cva ?? true`), so CLI / babel-plugin / unplugin all behave
   * identically when the namespace is absent (dist-parity byte-equality).
   *
   * `angular.cva` (default ON): when `false`, suppresses the auto
   * `ControlValueAccessor` emit (static shape + dynamic write-site hookup +
   * disabled merge) on single-model Angular components.
   *
   * `angular.cssSideEffectImports` (default `'keep'`): `'omit'` drops bare
   * `import '<spec>.css'` side-effect imports from the Angular output. For
   * published Angular libraries: Angular's webpack builders
   * (`@angular-devkit/build-angular:browser`, Karma) cannot compile a `.css`
   * imported from a library's TypeScript, so the library omits the imports and
   * documents that apps add the sheets to their global styles. Imports with
   * bindings or a query (`?url`, `?inline`) are never touched.
   */
  angular?: { cva?: boolean; cssSideEffectImports?: 'keep' | 'omit' };
  /**
   * Quick 261216-51e — Solid per-target emit-semantics namespace (same shape idea as
   * `angular`). Threaded into `emitSolid` ONLY for the solid target; a no-op for the other
   * five targets.
   *
   * `solid.styleTarget` (default `'head'`): where a component's CSS goes at runtime.
   * `'head'` is today's behavior, one `<style>` per component in `document.head` at module
   * load. `'root'` puts the CSS in the root node the component's elements render in: an
   * adopted stylesheet (shared per component) in a shadow root, the usual head `<style>` in
   * the light DOM; flat `:root { }` rules always go to `document.head`. Omission and
   * `'head'` produce byte-identical output.
   */
  solid?: { styleTarget?: 'head' | 'root' };
}

/**
 * Phase 06.2 P3 (D-120): metadata about a `.rozie` component declared in the
 * source's `<components>` block. Populated in source-order from
 * `IRComponent.components`. Empty array when the source has no
 * `<components>` block.
 *
 * Consumers (CLI, IDE plugin, babel-plugin) inspect this to resolve component
 * graphs without re-parsing the emitted `.code`.
 *
 * @public
 */
export interface ComponentDep {
  /** PascalCase identifier from the `<components>` key (e.g., 'Modal'). */
  localName: string;
  /** Verbatim `.rozie` import path from the `<components>` value (e.g., './Modal.rozie'). */
  importPath: string;
}

/**
 * Result returned by `compile()`. Always returned — never thrown (D-81).
 *
 * On fatal error: `code: ''`, `map: null`, `types: ''`, `diagnostics`
 * carries one or more `severity === 'error'` entries.
 *
 * @public
 */
export interface CompileResult {
  /** Emitted target source. Empty string when fatal error prevents emission. */
  code: string;
  /** SourceMap when `sourceMap !== false` and emitter produced one; otherwise null. */
  map: SourceMap | null;
  /** `.d.ts` text. Empty for inline-typed targets (Vue/Svelte/Angular). React-only per Plan 06-02 D-84. */
  types: string;
  /** React-only: scoped CSS body for the sibling `.css` file (attribute-scoped via `[data-rozie-s-<hash>]`; plain CSS, not CSS Modules). */
  css?: string;
  /** React-only: `:root`-scoped global CSS body for the sibling `.global.css` file. */
  globalCss?: string;
  /**
   * Phase 06.2 P3 (D-120): components declared via `<components>` block.
   * Source-order. Empty array when no `<components>` block. Optional for
   * forward-compat with pre-06.2 consumers.
   */
  componentDeps?: ComponentDep[];
  /** Collected diagnostics from parse, lower, and emit phases. */
  diagnostics: Diagnostic[];
}

/**
 * Compile a `.rozie` source into target-framework code + types + maps.
 *
 * @public — Phase 6 DIST-01 stable surface.
 *
 * @example
 *   const result = compile(source, { target: 'react', filename: 'Counter.rozie' });
 *   if (result.diagnostics.some((d) => d.severity === 'error')) {
 *     for (const d of result.diagnostics) console.error(renderDiagnostic(d, source));
 *     return;
 *   }
 *   writeFileSync('Counter.tsx', result.code);
 *   if (result.types) writeFileSync('Counter.d.ts', result.types);
 *   if (result.css)   writeFileSync('Counter.css', result.css);
 */
export function compile(source: string, opts: CompileOptions): CompileResult {
  const filename = opts.filename;
  const wantTypes = opts.types !== false;
  const wantSourceMap = opts.sourceMap !== false;
  const registry = opts.modifierRegistry ?? createDefaultRegistry();

  const fail = (diagnostics: Diagnostic[]): CompileResult => ({
    code: '',
    map: null,
    types: '',
    // Phase 06.2 P3 D-120: predictable empty array on fatal-error paths so
    // consumers can rely on the field being present (the optional `?` is
    // forward-compat for pre-06.2 consumers; new code can dot-into it).
    componentDeps: [],
    diagnostics,
  });

  /**
   * Final-return guard (ROZ977). When a per-target emitter returns `code: ''`
   * but no error-level diagnostic was recorded along the way, the consumer
   * has no signal that the compile failed — surfaced as silent docs/build
   * failures during 260526-uj3. This guard appends an explicit ROZ977 so
   * the failure is loud and consumers (CLI, unplugin, docs builds) get a
   * diagnostic they can print or fail-build on. Cheap O(N) scan over the
   * accumulator on a path that runs at most once per compile.
   */
  const guardEmpty = (result: CompileResult): CompileResult => {
    if (result.code !== '') return result;
    if (result.diagnostics.some((d) => d.severity === 'error')) return result;
    return {
      ...result,
      diagnostics: [
        ...result.diagnostics,
        {
          code: 'ROZ977',
          severity: 'error',
          message:
            'compile() produced empty code with no error diagnostics — likely an internal parser/lowerer/emitter failure. Common cause: malformed `.rozie` source (unmatched block tags, missing <template>, etc).',
          loc: { start: 0, end: 0 },
          ...(filename !== undefined ? { filename } : {}),
        },
      ],
    };
  };

  // 1. parse
  // exactOptionalPropertyTypes:true — conditional spread on `filename` (Phase 1 convention).
  const { ast, diagnostics: parseDiags } = parse(
    source,
    filename !== undefined ? { filename } : {},
  );
  if (!ast || parseDiags.some((d) => d.severity === 'error')) {
    return fail(parseDiags);
  }

  // Phase 07.2 — the cache + resolver are per-compiler-instance (D-01).
  // Construct them HERE (before lowerToIR) — hoisted above the threadParamTypes
  // site below — so the SAME ProducerResolver also threads into lowerToIR for
  // Phase 54 `.rzts`/`.rzjs` script-partial resolution. Output is a pure
  // function of (consumerSource, producerSource), not of cache-fill order
  // (RESEARCH Pitfall 2). Each entrypoint derives `resolverRoot` from one source
  // of truth to preserve byte-identical dist-parity (RESEARCH Pitfall 1).
  const cache = opts.irCache ?? new IRCache({ modifierRegistry: registry });
  const resolver =
    opts.resolver ??
    new ProducerResolver({ root: opts.resolverRoot ?? process.cwd() });

  // 2. lowerToIR
  // Phase 26 (D-11) — thread the GLOBAL `safeInterpolation` opt-out into the
  // lowerer via conditional-spread (mirror the `angular.cva` spread below) so
  // OMITTING the option passes nothing → the lowerer's effective-flag default
  // (`?? true`) keeps dist-parity byte-identical to today. The per-component
  // `<rozie safe-interpolation="…">` envelope attr (captured by the splitter,
  // Plan 06) wins over this in lower.ts. NEVER pass `safeInterpolation: undefined`.
  //
  // Phase 54 — thread the producer `resolver` + host `filename` so
  // `inlineScriptPartials` (first pass inside lowerToIR) can resolve + splice
  // `.rzts`/`.rzjs` script partials. Conditional-spread on `filename` keeps the
  // key absent under exactOptionalPropertyTypes when no filename was supplied.
  const { ir, diagnostics: irDiags } = lowerToIR(ast, {
    modifierRegistry: registry,
    ...(opts.safeInterpolation !== undefined
      ? { safeInterpolation: opts.safeInterpolation }
      : {}),
    resolver,
    ...(filename !== undefined ? { filename } : {}),
  });
  const acc: Diagnostic[] = [...parseDiags, ...irDiags];
  // Phase 07.3 Plan 02 — defer the irDiags-error gate until AFTER validators
  // run. lowerToIR may have surfaced an error (e.g. ROZ920 unknown component),
  // but the validators still produce useful diagnostics from the partial IR
  // (ROZ949/950/951 catch consumer-side two-way mistakes even on an unknown-
  // component element). Without this deferral the user sees only ROZ920 and
  // re-runs the compile to discover ROZ950 below it — the classic "fix one
  // error, hit the next" loop. Fail-fast still applies on a missing IR.
  if (!ir) {
    // Route through guardEmpty so a no-IR-no-diagnostic path (e.g.
    // `<rozie></rozie>` with no body — lowerToIR returns no IR but emits
    // no diagnostic) still surfaces ROZ977 instead of silently empty output.
    return guardEmpty(fail(acc));
  }

  // 2.5. Phase 07.2 — thread producer paramTypes onto consumer SlotFillerDecl.
  // Uses the `cache` + `resolver` constructed above (hoisted so the same
  // resolver also feeds Phase 54 partial inlining in lowerToIR). Output is a
  // pure function of (consumerSource, producerSource), not of cache-fill order
  // (RESEARCH Pitfall 2 — cache iteration order MUST NEVER drive emit decisions).
  threadParamTypes(ir, filename ?? '<anonymous>', cache, resolver, opts.target, acc);

  // 2.55. Phase 38 — flag scoped <style> rules whose subject class/tag is used
  // EXCLUSIVELY in portal-fill content (ROZ088, collected warning). MUST run
  // AFTER threadParamTypes: `filler.isPortal` is set only there, so wiring it
  // earlier (e.g. inside lowerToIR) would see isPortal undefined everywhere and
  // warn on nothing (silent false negative). Reads the already-threaded IR — no
  // cache/resolver of its own. severity: 'warning' passes the :error gate below.
  validatePortalScopedStyle(ir, acc);

  // 2.6. Phase 07.3 — validate consumer-side two-way bindings (r-model:propName=).
  // Pasted-line pattern after threadParamTypes (per 07.3-RESEARCH §A5 — runs
  // after threading so threading errors fire first; the shared cache means
  // producer IRs fetched during threading are reused here for free). Emits
  // ROZ949 (dual-frame producer prop lacks model:true), ROZ950 (shape error
  // — empty propName or non-component target), ROZ951 (RHS not a writable
  // lvalue per D-03), and ROZ945 (cross-package resolver miss) when needed.
  validateTwoWayBindings(ir, filename ?? '<anonymous>', cache, resolver, opts.target, acc);

  // 2.65. Phase 81 Plan 03 (R3 / SPEC D-04) — reject any prop's
  // `docs.example` that carries a construct the per-target example renderer
  // (`renderExampleMarkup`, Plan 01) cannot map. Runs here, after the two
  // existing pre-emit validators and BEFORE the filename backfill + error
  // gate below: it reads only `ir.props`, needs no cache or resolver, and
  // MUST precede the gate because that gate is what makes the empty `code`
  // guarantee uniform across all six targets — an unsupported example must
  // never reach even one target's emitter.
  validatePropExampleMarkup(ir, filename, acc);

  // Backfill `filename` on every pre-emit diagnostic that doesn't already
  // carry one (threadParamTypes/validatePortalScopedStyle/validateTwoWayBindings
  // push plain Diagnostic objects with no filename context of their own).
  stampMissingFilename(acc, filename);

  // Gate on accumulated errors before emit. Both the deferred irDiags errors
  // (ROZ920 etc.) and any validator errors (ROZ947/949/950/951/945) block.
  // Emitters traverse the IR's AttributeBinding union and TypeScript
  // exhaustiveness requires per-target branches for kind: 'twoWayBinding'
  // (added in Wave 3); running an emitter on a ROZ949/950/951-flagged IR
  // would hit the unhandled-kind branch and throw, masking the validator's
  // diagnostics. Returning early surfaces them cleanly to callers.
  if (acc.some((d) => d.severity === 'error')) {
    return fail(acc);
  }

  // Phase 07.3 Plan 09 — the Wave-2 `hasTwoWayBinding` short-circuit guard
  // was removed here. All 6 target emitters (Wave 3 plans 07.3-03..08) now
  // ship `kind: 'twoWayBinding'` branches in their `emitTemplateAttribute`,
  // so the IR can reach the emitter directly. Keeping the guard caused
  // silent empty-output for the dogfood combination
  // (`model: true` prop + `r-model:open="$props.open"` forwarding pattern),
  // because the IR contains a valid twoWayBinding and the guard returned
  // early before any per-target branch could run.

  // 3. emit per target
  // Phase 10 Plan 04 — for a `<style lang="scss">` component the emitters slice
  // CSS rule bodies at offsets that index the compiled CSS; substitute that
  // compiled CSS into the style-block body span of the source string the
  // emitters receive. Byte-identical to `source` for plain-CSS components
  // (SPEC-REQ-8). CLI + babel-plugin inherit this through compile().
  const emitSource = substituteCompiledStyle(source, ast);
  // Per Phase 1 convention: exactOptionalPropertyTypes:true requires conditional
  // spread on `filename` so we never pass `filename: undefined` into Emit*Options.
  const emitOpts = {
    source: emitSource,
    modifierRegistry: registry,
    ...(filename !== undefined ? { filename } : {}),
  };

  // Phase 06.2 P3 D-120: project IRComponent.components (which is
  // ComponentDecl[] from the IR) onto the public ComponentDep[] surface.
  // Source-order preserved via the IR's Map insertion order. Empty when no
  // <components> block — the IR exposes [] in that case (P1 contract).
  const componentDeps: ComponentDep[] = ir.components.map((decl) => ({
    localName: decl.localName,
    importPath: decl.importPath,
  }));
  switch (opts.target) {
    case 'vue': {
      const r = emitVue(ir, emitOpts);
      return guardEmpty({
        code: r.code,
        map: wantSourceMap ? r.map : null,
        types: '', // D-84 inline-typed via defineProps<T>()
        componentDeps, // D-120
        diagnostics: stampMissingFilename([...acc, ...r.diagnostics], filename),
      });
    }
    case 'react': {
      const r = emitReact(ir, emitOpts);
      // D-121: emitReactTypes accepts an optional linkedComponents map
      // (accepted-but-ignored in v1.0). v2 wire-up will pass it through here.
      const types = wantTypes ? emitReactTypes(ir) : '';
      const result: CompileResult = {
        code: r.code,
        map: wantSourceMap ? r.map : null,
        types,
        css: r.css,
        componentDeps, // D-120
        diagnostics: stampMissingFilename([...acc, ...r.diagnostics], filename),
      };
      if (r.globalCss !== undefined) {
        result.globalCss = r.globalCss;
      }
      return guardEmpty(result);
    }
    case 'svelte': {
      const r = emitSvelte(ir, emitOpts);
      return guardEmpty({
        code: r.code,
        map: wantSourceMap ? r.map : null,
        types: '', // D-84 inline-typed via $props<T>()
        componentDeps, // D-120
        diagnostics: stampMissingFilename([...acc, ...r.diagnostics], filename),
      });
    }
    case 'angular': {
      // Phase 23 — thread the per-target `angular.cva` emit-semantics option
      // into emitAngular ONLY for the angular branch (non-angular targets keep
      // the shared `emitOpts` untouched). Conditional-spread per
      // exactOptionalPropertyTypes so omission preserves the emitter-side
      // `opts.cva ?? true` default — byte-identical to today.
      const r = emitAngular(ir, {
        ...emitOpts,
        ...(opts.angular?.cva !== undefined ? { cva: opts.angular.cva } : {}),
        ...(opts.angular?.cssSideEffectImports !== undefined
          ? { cssSideEffectImports: opts.angular.cssSideEffectImports }
          : {}),
      });
      return guardEmpty({
        code: r.code,
        map: wantSourceMap ? r.map : null,
        types: '', // D-84 inline-typed via @Input() decorators
        componentDeps, // D-120
        diagnostics: stampMissingFilename([...acc, ...r.diagnostics], filename),
      });
    }
    case 'solid': {
      // Quick 261216-51e — thread the per-target `solid.styleTarget` option into emitSolid ONLY
      // for the solid branch. Conditional-spread per exactOptionalPropertyTypes so omission
      // leaves the emitter default (`'head'`) — byte-identical to today.
      const r = emitSolid(ir, {
        ...emitOpts,
        ...(opts.solid?.styleTarget !== undefined ? { styleTarget: opts.solid.styleTarget } : {}),
      });
      return guardEmpty({
        code: r.code,
        map: wantSourceMap ? r.map : null,
        types: '', // inline-typed via splitProps + TypeScript inference
        componentDeps, // D-120
        diagnostics: stampMissingFilename([...acc, ...r.diagnostics], filename),
      });
    }
    case 'lit': {
      const r = emitLit(ir, emitOpts);
      return guardEmpty({
        code: r.code,
        map: wantSourceMap ? r.map : null,
        types: '', // inline-typed via @property decorators + TypeScript inference
        componentDeps, // D-120
        diagnostics: stampMissingFilename([...acc, ...r.diagnostics], filename),
      });
    }
    default: {
      // Exhaustiveness check — TypeScript narrows opts.target to `never` here.
      // Runtime path: emit ROZ800 if a JS caller passes an invalid target.
      const target = opts.target as string;
      return fail([
        {
          code: 'ROZ800',
          severity: 'error',
          message: `unknown target '${target}' (expected vue|react|svelte|angular|solid|lit)`,
          loc: { start: 0, end: 0 },
        },
      ]);
    }
  }
}
