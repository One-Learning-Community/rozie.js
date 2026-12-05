/**
 * codegen.mjs — the single parse-once → emit-6 → render-READMEs engine for
 * @rozie-ui/maplibre.
 *
 * Pure GLUE over the `@rozie/core` public API (compile / parse / lowerToIR /
 * createDefaultRegistry) — the exact primitive the @rozie-ui/codemirror codegen
 * uses. NO compiler/emitter/IR change. If a compile() call emits an
 * error-severity diagnostic this script THROWS (the same diagnostics-filter
 * contract as the codemirror codegen + the in-compile ROZ977 guard); per the
 * scope fence, an error means a mis-wired codegen path, never an emitter edit.
 *
 * Like @rozie-ui/codemirror (and UNLIKE @rozie-ui/sortable-list) there is NO
 * `src/internal/` helper to vendor: MapLibre.rozie imports `maplibre-gl`
 * directly, so the leaves carry no colocated bridge and there is NO
 * internal-helper copy step.
 *
 * Divergences from the CodeMirror codegen analog:
 *   - NO `languages.ts` sibling module / `/languages` subpath: that is a
 *     CodeMirror-specific tree-shakable language-preset surface. MapLibre ships
 *     ONLY the component, so the entire G2 language-preset machinery
 *     (`LANGUAGES_TS`, `LANG_EXTERNALS`, `patchLeafLangPackaging`) is omitted.
 *   - NO per-leaf type-aid `code.replace(...)` patches: MapLibre's emits
 *     compile strict-tsc-clean as-authored (verified), and the typed public surface
 *     (quick 261205-jx6) is authored in the source (`<types>`, prop `tsType:`,
 *     `<emits>`, `$expose` signatures, slot `:param-types`). If a future emit shape
 *     needs a patch, record it as an EMITTER-BACKLOG item — do NOT edit the emitter
 *     (SCOPE FENCE) and do NOT patch the emitted code.
 *   - Events README heading SHIPS (MapLibre is event-ful; readme.mjs gates it on
 *     ir.emits.length > 0 — the chartjs analog).
 *
 * BUILD-ORDER CONTRACT: this script writes each leaf's src/MapLibre.*, so it
 * MUST run before the bundled-leaf tsdown builds (`turbo run build --force`).
 *
 * Steps:
 *   1. read src/MapLibre.rozie
 *   2. parse() + lowerToIR() ONCE → ir (props/slots/emits/expose) for docs tables
 *   3. for each of the 6 targets: compile() → write leaf src/<file>
 *        (React only: also write MapLibre.css + MapLibre.global.css + MapLibre.d.ts)
 *        (Vue: web-types.json; Lit: custom-elements.json — the IDE sidecars, all
 *        three components merged, wired into the leaf package.json once)
 *   4. render each leaf README from the IR + the hand-kept handle manifest (the
 *        event descriptions come from the `<emits>` block, `ir.emitDecls`)
 *   5. ENFORCE validateDocsPropsTable against docs/components/maplibre.md
 *      (THROWS if the guide is absent AND on drift of the IR-derivable
 *      structural columns — prop name, type, default. Never rewrites the
 *      hand-authored prose. Wave 3 ships the guide; until then the
 *      ROZIE_MAPLIBRE_SKIP_GUIDE escape hatch relaxes the throw to a skip
 *      — see the step-(5) block.)
 *   6. ENFORCE validateDocsSurfaceNames — every emitted event / exposed handle
 *      name must appear backticked in the docs page(s) (../../docs-surface-guard.mjs)
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile, createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { validateDocsSurfaceNames } from '../../docs-surface-guard.mjs';
import { typedSurfaceBarrelLines } from '../../typed-surface-barrel.mjs';
import { buildCustomElementsManifest } from './cem.mjs';
import { handleManifest } from './handle-manifest.mjs';
import { renderReadme, validateDocsPropsTable } from './readme.mjs';
import { buildWebTypes } from './web-types.mjs';

const ROOT = resolve(import.meta.dirname, '..'); // packages/ui/maplibre
const REPO_ROOT = resolve(ROOT, '..', '..', '..'); // monorepo root

// Phase 37: the package now ships the parent <MapLibre> PLUS the declarative
// <Source>/<Layer> children (the dogfood of the Phase 36 $provide/$inject
// primitive). Codegen compiles each sibling .rozie source into all 6 leaves (the
// chartjs multi-variant precedent). MapLibre MUST be FIRST — it owns the
// handle-manifest + docs-table validation gates (the renderless children have no
// $expose / docs page); the children are pure additions.
const PARENT = 'MapLibre';
const COMPONENTS = [PARENT, 'Source', 'Layer'];

// IDE sidecars (quick 261205-jx6, D-02): JetBrains web-types for the Vue leaf and a
// Custom Elements Manifest for the Lit leaf, both covering all three components
// (merged at the call site in the @rozie-ui/rete shape). PhpStorm / WebStorm read
// `web-types` (NOT vue-tsc's `__VLS_` .d.ts, WEB-57769); VS Code (lit-plugin) and
// JetBrains both read the CEM for `<rozie-map-libre>` / `<rozie-source>` /
// `<rozie-layer>` completion.
const IDE_SIDECAR_DOC_URL = 'https://github.com/One-Learning-Community/rozie.js#readme';
const IDE_SIDECAR_DESCRIPTIONS = {
  MapLibre:
    'Data-bound interactive map wrapping MapLibre GL JS — two-way `center` / `zoom` / `bearing` / `pitch`, ' +
    'declarative markers, popups, sources, layers and controls, 22 typed map events, and a 15-verb imperative handle.',
  Source:
    'Declarative map source for `<MapLibre>` — registers its `spec` (a MapLibre `SourceSpecification`) under its `id` ' +
    'and lets nested `<Layer>` children bind to that id automatically.',
  Layer:
    'Declarative map layer for `<MapLibre>` — draws a `source` (or the enclosing `<Source>`) with a MapLibre `LayerSpecification` ' +
    'type, `paint`, `layout` and `filter`.',
};

/** Per-target leaf dir + emitted file extension (build mode is informational). */
//
// `barrelExt` is the module-path suffix the `src/index.ts` barrel uses ('.vue' /
// '.svelte' for SFCs, '' for extensionless TS modules). `exportStyle` is how each
// component module exports its component: 'default' (react/solid/lit .tsx/.ts and
// the vue/svelte SFCs) or 'named' (angular emits `export class <Name>` plus an
// `export default <Name>`).
const TARGETS = {
  react: { dir: 'react', ext: 'tsx', build: 'tsdown', barrelExt: '', exportStyle: 'default' },
  vue: { dir: 'vue', ext: 'vue', build: 'source', barrelExt: '.vue', exportStyle: 'default' },
  svelte: { dir: 'svelte', ext: 'svelte', build: 'source', barrelExt: '.svelte', exportStyle: 'default' },
  angular: { dir: 'angular', ext: 'ts', build: 'source', barrelExt: '', exportStyle: 'named' },
  solid: { dir: 'solid', ext: 'tsx', build: 'tsdown', barrelExt: '', exportStyle: 'default' },
  lit: { dir: 'lit', ext: 'ts', build: 'tsdown', barrelExt: '', exportStyle: 'default' },
};

function leafPkgName(dir) {
  const pkgPath = resolve(ROOT, 'packages', dir, 'package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  return pkg.name;
}

function main() {
  // Read every component source once. Keyed by component name.
  const sources = Object.fromEntries(
    COMPONENTS.map((name) => [name, readFileSync(resolve(ROOT, `src/${name}.rozie`), 'utf8')]),
  );

  // (2) parse + lower the PARENT ONCE for the doc tables + handle manifest. The
  // renderless <Source>/<Layer> children have no $expose and no docs page, so the
  // handle-manifest + docs-table validation gates apply to MapLibre only.
  const { ast } = parse(sources[PARENT], { filename: `${PARENT}.rozie` });
  const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });

  // The IDE sidecars cover all three components, so lower each child once too
  // (the MapLibre entry reuses the parent IR above).
  const irs = { [PARENT]: ir };
  for (const name of COMPONENTS.filter((n) => n !== PARENT)) {
    const parsed = parse(sources[name], { filename: `${name}.rozie` });
    irs[name] = lowerToIR(parsed.ast, { modifierRegistry: createDefaultRegistry() }).ir;
  }

  // The typed public surface (quick 261205-jx6): every emit is declared in the
  // source's `<emits>` block with a typed payload and a description. The README
  // Events table reads its descriptions from there (one home), so fail loudly if
  // the block is missing, out of lockstep with the emitted names, or incomplete.
  if (ir.emitDecls == null) {
    throw new Error('codegen: MapLibre.rozie has no <emits> block (ir.emitDecls is null)');
  }
  const declNames = ir.emitDecls.map((d) => d.name);
  const emitSet = new Set(ir.emits);
  const declSet = new Set(declNames);
  if (
    declNames.length !== ir.emits.length ||
    declSet.size !== emitSet.size ||
    [...emitSet].some((n) => !declSet.has(n))
  ) {
    throw new Error(
      `codegen: <emits> names differ from the emitted names — declared [${declNames.join(', ')}] vs emitted [${ir.emits.join(', ')}]`,
    );
  }
  /** event name → description (rendered into each README's Events table). */
  const eventDescriptions = {};
  for (const d of ir.emitDecls) {
    if (d.payload == null) throw new Error(`codegen: <emits> entry "${d.name}" has no payload type`);
    const desc = typeof d.docs?.description === 'string' ? d.docs.description.trim() : '';
    if (!desc) throw new Error(`codegen: <emits> entry "${d.name}" has no docs.description`);
    eventDescriptions[d.name] = d.docs.description;
  }

  // Keep the hand-kept handle manifest in lockstep with ir.expose (Phase 21).
  for (const m of ir.expose) {
    if (!handleManifest[m.name]) {
      throw new Error(
        `codegen: method "${m.name}" is exposed by the source but has no entry in handle-manifest.mjs`,
      );
    }
  }

  // (3)(4) per-target emit + README. Outer loop = target; inner loop = component.
  for (const [target, cfg] of Object.entries(TARGETS)) {
    const leafSrc = resolve(ROOT, 'packages', cfg.dir, 'src');
    mkdirSync(leafSrc, { recursive: true });

    // Compile each sibling component into this leaf. The SCOPE FENCE throw is
    // applied to EACH compile — an error means a mis-wired codegen/authoring path,
    // NEVER an emitter edit (escalate as a compiler gap instead).
    for (const componentName of COMPONENTS) {
      const filename = `${componentName}.rozie`;
      const r = compile(sources[componentName], { target, filename });
      const errs = r.diagnostics.filter((d) => d.severity === 'error');
      if (errs.length) {
        throw new Error(
          `codegen ${target} ${componentName}: compile emitted error diagnostics (SCOPE FENCE: do NOT edit any emitter — fix the codegen path):\n` +
            errs.map((e) => `  ${e.code}: ${e.message}`).join('\n'),
        );
      }

      // MapLibre's emits compile strict-tsc-clean as-authored (verified across all
      // leaves); the renderless children likewise. There is NO per-leaf type-aid
      // `code.replace(...)` patch. Emit the compiled code verbatim.
      writeFileSync(resolve(leafSrc, `${componentName}.${cfg.ext}`), r.code);

      // React-only sidecars, per component. The renderless children emit no CSS
      // and no synthesized handle type — the `if (r.css)` / `if (r.types)` guards
      // already handle absence; the global-css cleanup removes a stale sidecar if
      // a component carries no nested-:root engine rules.
      if (target === 'react') {
        if (r.css) writeFileSync(resolve(leafSrc, `${componentName}.css`), r.css);
        const globalCssPath = resolve(leafSrc, `${componentName}.global.css`);
        if (r.globalCss) {
          writeFileSync(globalCssPath, r.globalCss);
        } else if (existsSync(globalCssPath)) {
          rmSync(globalCssPath);
        }
        if (r.types) writeFileSync(resolve(leafSrc, `${componentName}.d.ts`), r.types);
      }
    }

    // Named-export BARREL on src/index.ts — written for EVERY target, not only
    // the bundled tsdown leaves (the @rozie-ui/rete pattern). Without it the
    // source-shipped leaves (vue/svelte/angular) could only point `exports["."]`
    // at MapLibre.<ext>, so `Source` / `Layer` were unreachable from the Svelte
    // and Angular packages. The barrel re-exports every component by name plus a
    // back-compat package default (= MapLibre). A default-exported component is
    // re-exported as `export { default as X }` (an `export *` would NOT forward a
    // default); angular re-exports the class by name. React/Solid also re-export
    // the `MapLibreHandle` type (Lit's handle is the custom element itself, and
    // importing the Lit barrel evaluates every module, so all three custom
    // elements register).
    const bx = cfg.barrelExt;
    const reexport = (name) =>
      cfg.exportStyle === 'named'
        ? `export { ${name} } from './${name}${bx}';\n`
        : `export { default as ${name} } from './${name}${bx}';\n`;
    const childExports = COMPONENTS.filter((n) => n !== PARENT)
      .map(reexport)
      .join('');
    const handleType =
      (target === 'react' || target === 'solid') && ir.expose.length > 0
        ? `\n/** The \`$expose\` imperative handle received via \`ref\` — { ${ir.expose
            .map((m) => m.name)
            .join(', ')} }. */\n` + `export type { MapLibreHandle } from './MapLibre';\n`
        : '';
    // Typed public surface on the package entry: the `<types>` names, Lit's
    // RozieMapLibreEventMap and Vue's module-script types via the shared helper.
    // Angular and Svelte need an explicit forward because this barrel re-exports the
    // component by name (it is not the component module itself, which the helper
    // assumes) — the data-table shape. Only MapLibre declares `<types>` exports, so
    // the `export type *` lines cannot collide.
    const barrel =
      reexport(PARENT) +
      `export { default } from './${PARENT}${bx}';\n` +
      childExports +
      handleType +
      typedSurfaceBarrelLines(target, ir, PARENT) +
      ((target === 'angular' || target === 'svelte') && ir.types?.exportedNames?.length
        ? `export type * from './${PARENT}${bx}';\n`
        : '');
    writeFileSync(resolve(leafSrc, 'index.ts'), barrel);

    // (4) README from the single PARENT IR parse.
    const pkgName = leafPkgName(cfg.dir);
    const readme = renderReadme(target, ir, pkgName, handleManifest, eventDescriptions);
    writeFileSync(resolve(ROOT, 'packages', cfg.dir, 'README.md'), readme);

    // JetBrains web-types sidecar for the Vue leaf — emitted from the same IRs the
    // README uses so it never drifts. MULTI-COMPONENT MERGE (the @rozie-ui/rete
    // shape): buildWebTypes is single-component by construction, so call it once per
    // component and splice the three `vue-components` entries into ONE document in
    // COMPONENTS order, keeping MapLibre's document as the base (its name / version /
    // framework are the leaf's). The version is read from the leaf package.json AT
    // GENERATION TIME, so a version bump must be followed by a regen —
    // tests/sidecars.test.ts turns the stale-sidecar failure mode into a red test.
    // The Vue codegen does not otherwise rewrite the leaf package.json, so wire the
    // `web-types` field + `files` entry idempotently.
    if (target === 'vue') {
      const leafDir = resolve(ROOT, 'packages', cfg.dir);
      const vuePkgPath = resolve(leafDir, 'package.json');
      const vuePkg = JSON.parse(readFileSync(vuePkgPath, 'utf8'));
      const perComponent = COMPONENTS.map((name) =>
        buildWebTypes({
          ir: irs[name],
          pkgName: vuePkg.name,
          version: vuePkg.version,
          componentName: name,
          description: IDE_SIDECAR_DESCRIPTIONS[name],
          docUrl: IDE_SIDECAR_DOC_URL,
          eventManifest: name === PARENT ? eventDescriptions : {},
        }),
      );
      const webTypesDoc = perComponent[0];
      webTypesDoc.contributions.html['vue-components'] = perComponent.map(
        (d) => d.contributions.html['vue-components'][0],
      );
      writeFileSync(
        resolve(leafDir, 'web-types.json'),
        `${JSON.stringify(webTypesDoc, null, 2)}\n`,
      );
      vuePkg['web-types'] = './web-types.json';
      if (!vuePkg.files.includes('web-types.json')) {
        vuePkg.files = [...vuePkg.files, 'web-types.json'];
      }
      writeFileSync(vuePkgPath, `${JSON.stringify(vuePkg, null, 2)}\n`);
    }

    // Lit leaf: a Custom Elements Manifest (`custom-elements.json`) from the same IRs
    // + the leaf package.json wiring (`customElements` field + `files` entry).
    //
    // MULTI-COMPONENT MERGE: buildCustomElementsManifest is single-component by
    // construction (`declarations: [ one ]`). All three genuinely live in ONE module
    // (`dist/index.mjs`) because the barrel re-exports all three, so the merge is a
    // faithful description of the published shape: append each child's class
    // declaration and its `{kind:'js'}` + `{kind:'custom-element-definition'}`
    // exports, but DROP each child's `{kind:'js', name:'default'}` (three `default`
    // exports would be a malformed manifest; the barrel's default is MapLibre). The
    // handle descriptions and the event descriptions belong to the PARENT only.
    if (target === 'lit') {
      const leafDir = resolve(ROOT, 'packages', cfg.dir);
      const litPkgPath = resolve(leafDir, 'package.json');
      const litPkg = JSON.parse(readFileSync(litPkgPath, 'utf8'));
      const perComponent = COMPONENTS.map((name) =>
        buildCustomElementsManifest({
          ir: irs[name],
          componentName: name,
          description: IDE_SIDECAR_DESCRIPTIONS[name],
          eventManifest: name === PARENT ? eventDescriptions : {},
          handleManifest: name === PARENT ? handleManifest : {},
        }),
      );
      const cem = perComponent[0];
      const mod = cem.modules[0];
      for (const child of perComponent.slice(1)) {
        const childMod = child.modules[0];
        mod.declarations.push(childMod.declarations[0]);
        mod.exports.push(
          ...childMod.exports.filter((e) => !(e.kind === 'js' && e.name === 'default')),
        );
      }
      writeFileSync(resolve(leafDir, 'custom-elements.json'), `${JSON.stringify(cem, null, 2)}\n`);
      litPkg.customElements = 'custom-elements.json';
      if (!litPkg.files.includes('custom-elements.json')) {
        litPkg.files = [...litPkg.files, 'custom-elements.json'];
      }
      writeFileSync(litPkgPath, `${JSON.stringify(litPkg, null, 2)}\n`);
    }

    // Vendor the repo LICENSE into each published leaf so the tarball carries
    // its own MIT license text (the root LICENSE does not propagate into
    // per-package tarballs). Copy-from-root keeps the 6 copies from drifting.
    cpSync(resolve(REPO_ROOT, 'LICENSE'), resolve(ROOT, 'packages', cfg.dir, 'LICENSE'));

    const sidecars =
      target === 'react'
        ? ' (+ .css + .global.css + .d.ts)'
        : target === 'vue'
          ? ' (+ web-types.json)'
          : target === 'lit'
            ? ' (+ custom-elements.json)'
            : '';
    const files = COMPONENTS.map((n) => `${n}.${cfg.ext}`).join(', ');
    console.log(`codegen: ${target.padEnd(8)} → ${cfg.dir}/src/{${files}}${sidecars}  ✓`);
  }

  // (5) ENFORCE docs props-table validation: the IR-derivable structural columns
  // (prop name + type + default) in docs/components/maplibre.md MUST match ir.props
  // or this script THROWS. It does NOT overwrite the hand-authored prose
  // (Runtime-updatable? column + Descriptions stay) — VALIDATE-NOT-OVERWRITE. The
  // docs file is the single-source-of-truth surface for the structural columns;
  // reconcile the table (not the validator) if it drifts. (Same ENFORCING shape
  // as @rozie-ui/codemirror.)
  //
  // Wave 3 authors docs/components/maplibre.md. Until it lands, the
  // ROZIE_MAPLIBRE_SKIP_GUIDE env escape hatch relaxes the absent-guide throw to
  // a skip so this wave can emit the leaves first. Wave 3 runs codegen WITHOUT
  // the flag, flipping validation back to ENFORCING-passing.
  const guideRelPath = 'docs/components/maplibre.md';
  const guideExists = existsSync(resolve(REPO_ROOT, guideRelPath));
  const skipGuide = process.env.ROZIE_MAPLIBRE_SKIP_GUIDE === '1';
  if (!guideExists && !skipGuide) {
    // ENFORCING: an absent guidePath is a HARD failure (the docs page ships a
    // real props table). throw here so codegen cannot silently emit leaves
    // without the single-source-of-truth docs surface.
    throw new Error(
      `codegen: docs props-table validation FAILED — ${guideRelPath} not found (the docs page is the ` +
        `single-source-of-truth surface and must exist). Wave 3 authors it; to emit the leaves ` +
        `before then, run with ROZIE_MAPLIBRE_SKIP_GUIDE=1.`,
    );
  }
  const guidePath = resolve(REPO_ROOT, guideRelPath);
  if (!guideExists) {
    console.log(
      'codegen: docs props-table validation SKIPPED — docs/components/maplibre.md not yet authored ' +
        '(ROZIE_MAPLIBRE_SKIP_GUIDE=1; Wave 3 authors the guide and re-runs WITHOUT the flag).',
    );
  } else {
    const docs = readFileSync(guidePath, 'utf8');
    const result = validateDocsPropsTable(ir, docs);
    if (!result.ok) {
      throw new Error(
        `codegen: docs props-table validation DRIFT — the IR-derivable structural columns in ${guidePath} ` +
          `do not match ir.props. Fix ONLY the structural columns in the docs table (preserve the ` +
          `Runtime-updatable? + Description prose); do NOT weaken this validator:\n` +
          result.errors.map((e) => `  - ${e}`).join('\n'),
      );
    }
    console.log(
      `codegen: docs props-table validation PASS — ${result.checkedRows} rows match ir.props (ENFORCING; throws on drift)`,
    );
  }

  // (6) ENFORCE docs events/handle name-presence (see ../../docs-surface-guard.mjs).
  validateDocsSurfaceNames(ir, 'maplibre', REPO_ROOT);

  console.log(
    `codegen: done — ${COMPONENTS.length} components × 6 targets emitted (${COMPONENTS.join(', ')}), 6 READMEs rendered, 6 LICENSEs vendored, Vue web-types + Lit CEM sidecars written.`,
  );
}

main();
