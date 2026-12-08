/**
 * codegen.mjs — the single parse-once → emit-6 → copy-themes → render-READMEs
 * engine for @rozie-ui/data-table.
 *
 * Pure GLUE over the `@rozie/core` public API (compile / parse / lowerToIR /
 * createDefaultRegistry / ProducerResolver) — the exact primitives the slider /
 * rete / command-palette codegens use. NO compiler/emitter/IR change. If a
 * compile() call emits an error-severity diagnostic this script THROWS (the same
 * diagnostics-filter contract as the slider/rete codegens + the in-compile ROZ977
 * guard); per the scope fence, an error means a mis-wired codegen path, NEVER an
 * emitter edit.
 *
 * MULTI-COMPONENT (the rete/chartjs/maplibre precedent): the family ships the
 * parent <DataTable> PLUS the declarative <Column> child (a renderless column
 * definition carrying the per-column #cell / #headerTemplate render templates)
 * and the Editor / Filter / GroupBar / DetailPanel drop-ins. DataTable MUST be FIRST
 * — it owns the handle-manifest + docs-table validation gates (Column is
 * renderless: no $expose, no docs page). Codegen compiles each sibling .rozie
 * source into all six leaves.
 *
 * The @tanstack/table-core bridge is INLINE in DataTable.rozie (the chartjs/rete
 * confirmed pattern) — table-core is a PEER dependency of each leaf, never a
 * colocated copy.
 *
 * COMPOSED Popover (Option A — published-package composition, the command-palette
 * →combobox precedent graduated in Phase 75, D-05/D-06/D-07): the header
 * column-menu composes the shipped <Popover strategy="fixed"> primitive by
 * RESOLVING the authored STABLE package-style `<components>` specifier
 * `@rozie-ui/popover/Popover.rozie` to the PUBLISHED per-target
 * `@rozie-ui/popover-<target>` package's compiled manifest, via @rozie/core's
 * compiler-level resolver (resolveManifestProducer) — found by walking
 * node_modules UPWARD from data-table/src (the 6 popover-<target> packages are
 * devDependencies of this family root, so pnpm symlinks them there). There is NO
 * vendored `.rozie` sibling and NO in-memory specifier remap: the popover
 * resolves at compile-time for scoped-slot type threading + r-model two-way
 * validation, and is a runtime peerDependency of every data-table leaf. It is
 * NOT re-exported from the barrel — consumers use `@rozie-ui/popover-<target>`
 * directly.
 *
 * REQ-1 ADAPTER-IMPORT CHECK: after compiling each leaf, this script asserts the
 * emitted code imports ONLY `@tanstack/table-core` — NEVER a per-framework
 * adapter (`@tanstack/{react,vue,svelte,solid,angular,lit}-table`). The whole
 * point of the family is one framework-agnostic core wired by hand; an adapter
 * import would defeat it. The check THROWS on violation.
 *
 * Like the slider, this vendors the `src/themes/` design-token presets
 * (base / shadcn / material / bootstrap) into each leaf so consumers can
 * `import '@rozie-ui/data-table-<fw>/themes/X.css'`.
 *
 * Steps:
 *   1. read src/{DataTable,Column,...}.rozie
 *   2. parse() + lowerToIR() the PARENT ONCE (threading the ProducerResolver so
 *      the `<components>` popover specifier resolves) → ir for docs tables + manifests
 *   3. for each of the 6 targets, for each component: compile() (with the same
 *      resolver + resolverRoot) → write leaf src/<file>
 *        (+ run the req-1 adapter-import check on the emitted code)
 *        (React only: also write <Component>.css / .global.css sidecars)
 *   4. copy src/themes/ → each leaf src/themes/ (+ src/helpers/ → each leaf src/helpers/,
 *      D-22 — the pure-helper modules a hoisted `.rzts`-partial import resolves against)
 *   5. render each leaf README from the IR + the hand-kept event/handle manifests
 *   6. vendor the repo LICENSE per leaf (+ the Vue leaf's web-types.json and the Lit
 *      leaf's custom-elements.json IDE sidecars, wiring their package.json fields)
 *   7. VALIDATE-NOT-OVERWRITE the docs props-table against docs/components/data-table.md
 *        (THROWS on structural drift; ROZIE_DATA_TABLE_SKIP_GUIDE=1 relaxes the
 *        absent-guide throw to a skip while the docs page is a later wave)
 *   8. ENFORCE validateDocsSurfaceNames — every emitted event / exposed handle
 *      name must appear backticked in the docs page(s) (../../docs-surface-guard.mjs)
 *
 * BUILD-ORDER CONTRACT: this writes each leaf's src/<Component>.*, so it MUST run
 * before the bundled-leaf tsdown builds (`turbo run build --force`).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile, createDefaultRegistry, lowerToIR, ProducerResolver, parse } from '@rozie/core';
import { validateDocsSurfaceNames } from '../../docs-surface-guard.mjs';
import { typedSurfaceBarrelLines } from '../../typed-surface-barrel.mjs';
import { buildCustomElementsManifest } from './cem.mjs';
import { eventManifest } from './event-manifest.mjs';
import { handleManifest } from './handle-manifest.mjs';
import { countThemeTokens, derivePeerLabel, patchFamilyReadme, renderReadme, validateDocsPropsTable } from './readme.mjs';
import { buildWebTypes } from './web-types.mjs';

const ROOT = resolve(import.meta.dirname, '..'); // packages/ui/data-table
const REPO_ROOT = resolve(ROOT, '..', '..', '..'); // monorepo root

// DataTable FIRST (owns the handle-manifest + docs-table gates); Column is the
// renderless declarative child (no $expose, no docs page — a pure addition).
const PARENT = 'DataTable';
// DataTable FIRST (owns the default export + handle-manifest/docs-table gates).
// Column is the renderless declarative child. The five Editor* drop-ins are
// presentational #editor-slot fills (no $emit/$expose → no manifest entries; the
// manifest-completeness loops key off the PARENT-only IR below, not per-component).
// Popover is NO LONGER a component this codegen compiles: under Option A it comes
// from the published `@rozie-ui/popover-<target>` package (resolved at compile
// time via the ProducerResolver below), NOT a vendored sibling. Each of the rest
// becomes a NAMED re-export via childExports; DataTable stays the default.
const COMPONENTS = [
  PARENT,
  'Column',
  'EditorText',
  'EditorNumber',
  'EditorSelect',
  'EditorCheckbox',
  'EditorDate',
  'FilterText',
  'FilterNumberRange',
  'FilterSelect',
  'GroupBar',
  'DetailPanel',
];

// IDE metadata sidecars: the Vue leaf's JetBrains `web-types.json` and the Lit
// leaf's Custom Elements Manifest (`custom-elements.json`), generated below from
// the same IRs the READMEs render from, so they cannot drift from the source.
// Both builders are single-component; data-table ships twelve components, so each
// builder runs once per component and the results are merged into one document
// (the rete/chartjs merge). Descriptions are keyed by COMPONENTS name; the docs URL
// matches every other family's sidecars.
const IDE_SIDECAR_DOC_URL = 'https://github.com/One-Learning-Community/rozie.js#readme';

/** One-line role of each component, framework-neutral; the per-target prefix is added below. */
const IDE_SIDECAR_ROLES = {
  DataTable:
    'a headless WAI-ARIA data table on `@tanstack/table-core`, compiled from one Rozie ' +
    'source: sorting, global and per-column filtering, pagination, row selection, column ' +
    'visibility/sizing/order/pinning, grouping, expandable rows, cell and row editing, grid ' +
    'mode with range selection, virtualization, two-way state slices and an imperative handle.',
  Column:
    'a declarative column definition for the enclosing data table — `field`, `header`, ' +
    'sorting, filtering, pinning, sizing and editor metadata for ONE column. Renderless: it ' +
    'contributes configuration, not markup.',
  EditorText:
    'a ready-made text cell editor for the data table’s `#editor` slot. Forward the slot ' +
    'scope; Enter/blur commit, Escape cancels.',
  EditorNumber:
    'a ready-made numeric cell editor for the data table’s `#editor` slot. Commits a ' +
    'coerced number; Enter/blur commit, Escape cancels.',
  EditorSelect:
    'a ready-made `<select>` cell editor for the data table’s `#editor` slot, built from an ' +
    '`options` array of `{ value, label }`. Enter/blur commit, Escape cancels.',
  EditorCheckbox:
    'a ready-made checkbox cell editor for the data table’s `#editor` slot. Commits the ' +
    'checked state on change; Escape cancels.',
  EditorDate:
    'a ready-made native date-input cell editor for the data table’s `#editor` slot. ' +
    'Commits an ISO `YYYY-MM-DD` string; Enter/blur commit, Escape cancels.',
  FilterText:
    'a ready-made text column filter for the data table’s `#filter` slot. Forward the ' +
    'slot scope.',
  FilterNumberRange:
    'a ready-made `[min, max]` numeric range column filter for the data table’s `#filter` ' +
    'slot (table-core’s `inNumberRange` shape).',
  FilterSelect:
    'a ready-made faceted `<select>` column filter for the data table’s `#filter` slot, ' +
    'with options built from the column’s unique values.',
  GroupBar:
    'a ready-made drag-to-group bar for the data table’s `#groupBar` slot (native HTML5 ' +
    'drag and drop, no extra dependencies).',
  DetailPanel:
    'a forkable starter panel for the data table’s `#detail` slot (expandable rows): ' +
    'renders the open row’s fields as a key/value list.',
};

/** The sidecar description: `Idiomatic Vue <name> — <role>` / `Idiomatic Lit <tag> — <role>`. */
function ideSidecarDescription(target, name) {
  const label =
    target === 'lit'
      ? `\`<rozie-${name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()}>\``
      : `\`${name}\``;
  return `Idiomatic ${target === 'lit' ? 'Lit' : 'Vue'} ${label} — ${IDE_SIDECAR_ROLES[name]}`;
}

/**
 * Per-target leaf dir + emitted file extension (`build` mode is informational).
 *
 * `barrelExt` — the module-path suffix the barrel `index.ts` uses when it
 *   re-exports each component (`'.vue'` / `'.svelte'`, or `''` for extensionless
 *   TS/TSX module specifiers).
 * `exportStyle` — `'default'` (the component module's DEFAULT export is the
 *   component: react/solid/lit .tsx/.ts + the vue/svelte SFCs) vs `'named'`
 *   (angular emits `export class <Name>` — re-export by name). Mirrors the
 *   rete/chartjs barrel convention.
 */
const TARGETS = {
  react: { dir: 'react', ext: 'tsx', barrelExt: '', exportStyle: 'default', build: 'tsdown' },
  vue: { dir: 'vue', ext: 'vue', barrelExt: '.vue', exportStyle: 'default', build: 'source' },
  svelte: {
    dir: 'svelte',
    ext: 'svelte',
    barrelExt: '.svelte',
    exportStyle: 'default',
    build: 'source',
  },
  angular: { dir: 'angular', ext: 'ts', barrelExt: '', exportStyle: 'named', build: 'source' },
  solid: { dir: 'solid', ext: 'tsx', barrelExt: '', exportStyle: 'default', build: 'tsdown' },
  lit: { dir: 'lit', ext: 'ts', barrelExt: '', exportStyle: 'default', build: 'tsdown' },
};

// REQ-1 / REQ-4: forbidden per-framework adapter specifiers. The leaves must import
// ONLY the framework-agnostic cores `@tanstack/table-core` and `@tanstack/virtual-core`
// — a `@tanstack/<fw>-table` or `@tanstack/<fw>-virtual` adapter would defeat the
// single-core no-adapter design (D-02). NOTE: `@tanstack/virtual-core` is the ALLOWED
// virtualization import and is deliberately NOT in this list.
const FORBIDDEN_ADAPTERS = [
  '@tanstack/react-table',
  '@tanstack/vue-table',
  '@tanstack/svelte-table',
  '@tanstack/solid-table',
  '@tanstack/angular-table',
  '@tanstack/lit-table',
  '@tanstack/react-virtual',
  '@tanstack/vue-virtual',
  '@tanstack/svelte-virtual',
  '@tanstack/solid-virtual',
  '@tanstack/angular-virtual',
  '@tanstack/lit-virtual',
];

function leafPkg(dir) {
  const pkgPath = resolve(ROOT, 'packages', dir, 'package.json');
  return JSON.parse(readFileSync(pkgPath, 'utf8'));
}

/**
 * F-01 — the public→internal token wiring, re-emitted under `:host` for the LIT leaf only.
 *
 * WHY THIS EXISTS. `themes/base.css` maps every public `--rozie-data-table-*` token onto the
 * short internal `--rdt-*` the component reads, under the selectors
 * `.rozie-data-table-wrap, .rozie-data-table`. On Lit BOTH of those elements render inside the
 * component's own shadow root, and a document-level class selector cannot match inside one — so
 * the wiring never applied there and 17 of the 18 public tokens were inert. Measured before the
 * fix: `--rozie-data-table-header-bg` and `--rdt-header-bg` both resolved to the EMPTY STRING on
 * a header cell, and the rendered colour came from the component's inline `var()` fallback.
 *
 * The public tokens themselves DO cross the boundary — custom properties inherit through shadow
 * roots — so only the WIRING needs to move inside. Re-emitting it under `:host` closes the gap:
 * a consumer setting a token at `:root`, on a wrapper, or on the element gets it applied.
 *
 * WHY LIT-ONLY, AND NOT A `:host` RULE IN `DataTable.rozie`'s `<style>`. `:host` is not inert on
 * the other targets: Angular's emulated ViewEncapsulation REWRITES `:host` into its
 * host-attribute selector, so a shared rule would silently add a second, host-level wiring there
 * and move where `--rdt-*` resolves relative to a consumer's documented
 * `.rozie-data-table`-scoped override. That was tried and rejected once already — see
 * packages/ui/rete/src/FlowCanvas.rozie:4626-4635, which records the same finding.
 *
 * WHY IT IS DERIVED, NOT HARDCODED. base.css wires 26 `--rdt-*` tokens today and that set moves.
 * A hardcoded copy would drift the moment it does — the exact failure class this remediation
 * exists to remove. This parses the real block, so the two cannot disagree.
 *
 * BEHAVIOUR-NEUTRAL WHEN NOTHING IS IMPORTED. base.css's wiring carries each default as the
 * fallback of the var() reading the public token. The `:host` copy falls back instead to a
 * private `--rdt-ds-<token>` that base.css and the bridges declare on the document root
 * (`--rdt-font: var(--rozie-data-table-font, var(--rdt-ds-font))`), so their defaults / skin
 * reach even a Lit table nested in another shadow root. With neither imported and the public
 * token unset the declaration is invalid-at-computed-value-time and `--rdt-font` stays unset —
 * leaving the component's own inline `var(--rdt-font, <default>)` to apply. Zero-config Lit is
 * unchanged.
 */
function litHostTokenWiring() {
  const css = readFileSync(resolve(ROOT, 'src/themes/base.css'), 'utf8');
  // lastIndexOf: robust to a comment above the wiring rule naming it by the same words.
  const marker = css.lastIndexOf('Wire the PUBLIC tokens');
  if (marker === -1)
    throw new Error(
      'codegen: base.css no longer contains the "Wire the PUBLIC tokens" marker — the F-01 ' +
        ':host wiring cannot be derived. Fix litHostTokenWiring() rather than dropping it.',
    );
  const close = css.indexOf('\n}', marker);
  if (close === -1) throw new Error('codegen: could not find the end of base.css wiring block');
  const decls = css
    .slice(marker, close)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^--rdt-[a-z0-9-]+\s*:/.test(l));
  if (decls.length === 0)
    throw new Error('codegen: parsed ZERO --rdt-* wiring declarations from base.css');
  return `:host{\n${decls.map((d) => '  ' + d).join('\n')}\n}`;
}

/** base.css's wiring line → the `:host` copy: the innermost default of each chain of public
 * reads (`var(--rozie-data-table-P, var(--rozie-data-table-Q, <default>))`) is replaced by the
 * private root-level `var(--rdt-ds-P)` named for the OUTERMOST token P. */
function hostLineFor(decl, outer) {
  const PFX = '--rozie-data-table-';
  let out = '';
  let i = 0;
  while (i < decl.length) {
    const at = decl.indexOf(`var(${PFX}`, i);
    if (at === -1) {
      out += decl.slice(i);
      break;
    }
    out += decl.slice(i, at);
    let j = at + 4;
    let depth = 1;
    for (; j < decl.length && depth > 0; j++) {
      if (decl[j] === '(') depth++;
      else if (decl[j] === ')') depth--;
    }
    const inner = decl.slice(at + 4, j - 1);
    const comma = inner.indexOf(',');
    const name = (comma === -1 ? inner : inner.slice(0, comma)).trim();
    const fb = comma === -1 ? null : inner.slice(comma + 1).trim();
    const o = outer ?? name;
    if (fb === null) out += `var(${name})`;
    else if (fb.startsWith(`var(${PFX}`)) out += `var(${name}, ${hostLineFor(fb, o)})`;
    else out += `var(${name}, var(--rdt-ds-${o.slice(PFX.length)}))`;
    i = j;
  }
  return out;
}

/**
 * F-01 drift guard. `src/DataTable.rozie`'s `<style>` repeats base.css's wiring under `:host`
 * so it applies inside the Lit shadow root. Two copies of the same 26 declarations can drift,
 * and a silent drift is exactly the failure class this remediation exists to remove — so the
 * build FAILS if they stop agreeing. This is why the duplication is acceptable.
 */
function assertHostWiringMatchesBaseCss() {
  const expected = litHostTokenWiring()
    .replace(/^:host\{\n/, '')
    .replace(/\n\}$/, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const rozie = readFileSync(resolve(ROOT, 'src/DataTable.rozie'), 'utf8');
  const start = rozie.indexOf(':host {');
  if (start === -1)
    throw new Error(
      'codegen: DataTable.rozie no longer contains the F-01 `:host {` wiring block. Public ' +
        'theming tokens are inert inside the Lit shadow root without it — restore it, do not ' +
        'delete this check.',
    );
  const end = rozie.indexOf('\n}', start);
  const actual = rozie
    .slice(start, end)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^--rdt-[a-z0-9-]+\s*:/.test(l));
  // The :host copy is base.css's wiring with every default replaced by its private
  // `--rdt-ds-*` root-level name (see hostLineFor); compared order-insensitively.
  const norm = (list) => [...list].sort();
  const a = norm(actual).join('\n');
  const e = norm(expected.map((d) => hostLineFor(d))).join('\n');
  if (a !== e) {
    const exp = expected.map((d) => hostLineFor(d));
    const only = (x, y) => x.filter((d) => !y.includes(d));
    throw new Error(
      'codegen: the F-01 `:host` wiring in src/DataTable.rozie has DRIFTED from ' +
        'src/themes/base.css.\n' +
        `  base.css has ${expected.length} declaration(s), DataTable.rozie has ${actual.length}.\n` +
        `  only in base.css:        ${JSON.stringify(only(exp, actual))}\n` +
        `  only in DataTable.rozie: ${JSON.stringify(only(actual, exp))}\n` +
        '  Re-sync the :host block; the Lit leaf reads it, so a gap makes those tokens inert.',
    );
  }
}


/** Copy src/themes/ → leaf src/themes/ (the design-token presets). */
function copyThemes(leafSrc, pkgName) {
  const src = resolve(ROOT, 'src/themes');
  if (!existsSync(src))
    throw new Error('codegen: src/themes/ not found (token presets must exist)');
  const dest = resolve(leafSrc, 'themes');
  cpSync(src, dest, { recursive: true });
  // The canonical theme-bridge doc comments hardcode a `-react` example import
  // (only the react leaf's copy happens to be byte-correct). Rewrite that one
  // reference per leaf so every OTHER target's copy names its OWN package
  // instead of silently claiming to be `${family}-react`.
  for (const file of readdirSync(dest)) {
    if (!file.endsWith('.css')) continue;
    const filePath = resolve(dest, file);
    const content = readFileSync(filePath, 'utf8');
    const patched = content.replace(/@rozie-ui\/[\w-]+-react\/themes\//g, `${pkgName}/themes/`);
    if (patched !== content) writeFileSync(filePath, patched);
  }
}

/**
 * Copy src/helpers/ → leaf src/helpers/ (D-22, Phase 87 plan 87-01 — the pure sigil-free
 * helper modules extracted out of `.rzts` partials, e.g. `helpers/tsvGrid.ts`). Unlike a
 * `.rzts`/`.rzjs` script partial, a plain `.ts` sibling is NEVER inlined by
 * `inlineScriptPartials()` (PARTIAL_EXT only matches `.rzts`/`.rzjs`) — its import specifier
 * (e.g. `./helpers/tsvGrid`) is hoisted into the host script VERBATIM, unrewritten, so the
 * emitted leaf code keeps importing that exact relative path. Vendoring the directory into
 * every leaf (mirroring copyThemes) is what makes that relative import resolve post-emit.
 */
function copyHelpers(leafSrc) {
  const src = resolve(ROOT, 'src/helpers');
  if (!existsSync(src)) return;
  cpSync(src, resolve(leafSrc, 'helpers'), { recursive: true });
}

/** REQ-1: throw if the emitted code imports any per-framework @tanstack adapter. */
function assertNoAdapterImport(target, componentName, code) {
  for (const adapter of FORBIDDEN_ADAPTERS) {
    if (code.includes(adapter)) {
      throw new Error(
        `codegen ${target} ${componentName}: REQ-1 VIOLATION — emitted code imports the per-framework ` +
          `adapter "${adapter}". The leaves must import ONLY "@tanstack/table-core" and ` +
          `"@tanstack/virtual-core" (the framework-agnostic cores wired by hand). ` +
          `Remove the adapter import from the .rozie source.`,
      );
    }
  }
}

/**
 * `<Component>Props` for every component, on the targets whose components HAVE a props
 * type (1.0 surface freeze §9). The emitters keep the props interface module-private, so
 * the barrel derives each one from the component itself — it cannot drift from what the
 * component accepts. Angular (class inputs) and Lit (element properties) have no props
 * type to name, so they get none.
 */
function propsTypeAliases(target, bx) {
  const derive = {
    react: { imp: "import type { ComponentPropsWithoutRef } from 'react';", of: (m) => `ComponentPropsWithoutRef<typeof import('${m}').default>` },
    solid: { imp: "import type { ComponentProps } from 'solid-js';", of: (m) => `ComponentProps<typeof import('${m}').default>` },
    svelte: { imp: "import type { ComponentProps } from 'svelte';", of: (m) => `ComponentProps<typeof import('${m}').default>` },
    vue: { imp: '', of: (m) => `InstanceType<typeof import('${m}').default>['$props']` },
  }[target];
  if (!derive) return '';
  const lines = COMPONENTS.map(
    (n) => `/** The props \`<${n}>\` accepts. */\nexport type ${n}Props = ${derive.of(`./${n}${bx}`)};\n`,
  ).join('');
  return `\n${derive.imp ? `${derive.imp}\n` : ''}${lines}`;
}

function main() {
  // Read every component source once. Keyed by component name. Popover is NOT a
  // component here (Option A — it resolves from the published package), so there
  // is no vendored sibling to read and no ordering hazard to guard.
  const sources = Object.fromEntries(
    COMPONENTS.map((name) => [name, readFileSync(resolve(ROOT, `src/${name}.rozie`), 'utf8')]),
  );

  // Option A (P75 precedent): a per-run ProducerResolver, rooted at this package
  // (ROOT), reused across the doc-table lowerToIR() call and every per-target
  // compile() below. `resolverRoot`/`ResolverOptions.root` feeds ONLY the
  // tsconfig-paths matcher — the published `@rozie-ui/popover-<target>` package
  // itself is found by walking node_modules UPWARD from dirname(fromFile)
  // (data-table/src), which resolves because this family root declares each
  // popover-<target> as a devDependency, so pnpm symlinks them into
  // data-table/node_modules.
  const resolver = new ProducerResolver({ root: ROOT });

  // (2) parse + lower the PARENT ONCE for the doc tables + manifests. The
  // renderless <Column> child has no $expose and no docs page, so the
  // handle-manifest + docs-table validation gates apply to DataTable only.
  // Phase 54: pass the ABSOLUTE host path so inlineScriptPartials (inside lowerToIR)
  // can resolve the sibling expand/group/facet .rzts partials relative to src/. The
  // scope hash uses only the BASENAME, so absolute vs relative is byte-identical.
  // Use the RAW authored source (no specifier remap) — the stable
  // `@rozie-ui/popover/Popover.rozie` specifier now resolves to the published
  // per-target manifest via the threaded resolver.
  const { ast } = parse(sources[PARENT], { filename: resolve(ROOT, 'src', `${PARENT}.rozie`) });
  const { ir } = lowerToIR(ast, {
    modifierRegistry: createDefaultRegistry(),
    filename: resolve(ROOT, 'src', `${PARENT}.rozie`),
    resolver,
  });

  // Keep the hand-kept manifests in lockstep with the IR.
  for (const ev of ir.emits) {
    if (!eventManifest[ev]) {
      throw new Error(
        `codegen: event "${ev}" is emitted by the source but has no entry in event-manifest.mjs`,
      );
    }
  }
  for (const m of ir.expose) {
    if (!handleManifest[m.name]) {
      throw new Error(
        `codegen: method "${m.name}" is exposed by the source but has no entry in handle-manifest.mjs`,
      );
    }
  }

  // Lower every non-PARENT component once. The IRs feed the barrel (which children
  // declare a `<types>` block — their names go on the barrel) and the IDE sidecars.
  const irs = {
    [PARENT]: ir,
    ...Object.fromEntries(
      COMPONENTS.filter((n) => n !== PARENT).map((n) => {
        const filename = resolve(ROOT, 'src', `${n}.rozie`);
        const { ast: childAst } = parse(sources[n], { filename });
        const { ir: childIr } = lowerToIR(childAst, { modifierRegistry: createDefaultRegistry(), filename, resolver });
        return [n, childIr];
      }),
    ),
  };
  const childHasTypes = Object.fromEntries(
    COMPONENTS.filter((n) => n !== PARENT).map((n) => [n, Boolean(irs[n].types?.exportedNames?.length)]),
  );

  // F-01: fail fast if the duplicated :host wiring and base.css disagree.
  assertHostWiringMatchesBaseCss();

  // P-2: the family README's surface counts and token count are generated from the IR + base.css.
  {
    const famReadme = resolve(ROOT, 'README.md');
    const before = readFileSync(famReadme, 'utf8');
    const tokens = countThemeTokens(readFileSync(resolve(ROOT, 'src', 'themes', 'base.css'), 'utf8'));
    const after = patchFamilyReadme(before, ir, tokens);
    if (after !== before) writeFileSync(famReadme, after);
  }

  // (3)(4)(5)(6) per-target emit + req-1 check + vendor themes + README + LICENSE.
  for (const [target, cfg] of Object.entries(TARGETS)) {
    const leafSrc = resolve(ROOT, 'packages', cfg.dir, 'src');
    mkdirSync(leafSrc, { recursive: true });

    // Compile each sibling component into this leaf. The SCOPE FENCE throw is
    // applied to EACH compile — an error means a mis-wired codegen/authoring
    // path, NEVER an emitter edit (escalate as a compiler gap instead).
    for (const componentName of COMPONENTS) {
      // Phase 54: ABSOLUTE host path so the .rzts/.rzjs script-partial inline pass
      // resolves sibling partials against src/ (the DataTable host imports
      // ./expand.rzts / ./group.rzts / ./facet.rzts). Basename-only scope hash →
      // byte-identical leaf output vs the relative-filename pre-extraction form.
      const filename = resolve(ROOT, 'src', `${componentName}.rozie`);
      const r = compile(sources[componentName], { target, filename, resolverRoot: ROOT, resolver });
      const errs = r.diagnostics.filter((d) => d.severity === 'error');
      if (errs.length) {
        throw new Error(
          `codegen ${target} ${componentName}: compile emitted error diagnostics (SCOPE FENCE: do NOT edit any emitter — fix the codegen path):\n` +
            errs.map((e) => `  ${e.code}: ${e.message}`).join('\n'),
        );
      }

      // REQ-1: assert the emitted code imports only @tanstack/table-core.
      assertNoAdapterImport(target, componentName, r.code);

      // Option A: write the emitted code VERBATIM for every target. The composed
      // popover import is the bare published specifier `@rozie-ui/popover-<target>`
      // (e.g. Lit emits `import '@rozie-ui/popover-lit';`), NOT a `./Popover`
      // sibling, so there is nothing to rewrite.
      writeFileSync(resolve(leafSrc, `${componentName}.${cfg.ext}`), r.code);

      // React-only sidecars, per component. The renderless Column emits no
      // synthesized handle type; the `if (r.css)` / `if (r.types)` guards already
      // handle absence; the global-css cleanup removes a stale sidecar if a
      // component carries no nested-:root engine rules.
      if (target === 'react') {
        if (r.css) writeFileSync(resolve(leafSrc, `${componentName}.css`), r.css);
        const globalCssPath = resolve(leafSrc, `${componentName}.global.css`);
        if (r.globalCss) {
          writeFileSync(globalCssPath, r.globalCss);
        } else if (existsSync(globalCssPath)) {
          rmSync(globalCssPath);
        }
        // No `.d.ts` sidecar (1.0 surface freeze §9): it sat next to the `.tsx`, which
        // TypeScript resolves first, so it never reached `dist` and only drifted from it
        // (e.g. `data` optional there, required in the real props). One type surface —
        // the `.tsx` — and the barrel below exports its props and slot types. Remove any
        // sidecar an older codegen left behind.
        const sidecarPath = resolve(leafSrc, `${componentName}.d.ts`);
        if (existsSync(sidecarPath)) rmSync(sidecarPath);
      }
    }

    // Named-export BARREL — emitted for EVERY target. Re-exports DataTable +
    // Column by name + a back-compat default (= DataTable).
    //  - exportStyle 'default' (react/solid/lit .tsx/.ts + vue/svelte SFCs): the
    //    component is the module DEFAULT → `export { default as X } from './X<ext>'`
    //    (an `export *` would NOT forward a default).
    //  - exportStyle 'named' (angular): the emitter writes `export class <Name>`
    //    → re-export by NAME. The angular leaves ALSO emit `export default <Name>`,
    //    so the DataTable default re-export still resolves for back-compat.
    // For Lit the per-component module carries the `@customElement(...)`
    // self-registration side effect; re-exporting evaluates each module, so
    // importing the barrel runs both custom-element registrations.
    const bx = cfg.barrelExt;
    const reexport = (name) =>
      cfg.exportStyle === 'named'
        ? `export { ${name} } from './${name}${bx}';\n`
        : `export { default as ${name} } from './${name}${bx}';\n`;

    // Every non-PARENT component (Column + the Editor*/Filter*/GroupBar/DetailPanel
    // drop-ins) is a NAMED re-export. Popover is NOT among them — under Option A it
    // is an external published package (`@rozie-ui/popover-<target>`), not a
    // compiled sibling, so there is nothing local to re-export; consumers who want a
    // standalone popover use `@rozie-ui/popover-<target>` directly.
    const childExports = COMPONENTS.filter((n) => n !== PARENT)
      .map(reexport)
      .join('');
    const handleType =
      (target === 'react' || target === 'solid') && ir.expose.length > 0
        ? `\n/** The \`$expose\` imperative handle received via \`ref\` — { ${ir.expose
            .map((m) => m.name)
            .join(', ')} }. */\n` + `export type { DataTableHandle } from './DataTable';\n`
        : '';
    // Public types of the drop-in components (`GroupBarLabels`, …): every component whose
    // source declares `<types>` gets its own `export type *` line on every target.
    const childTypeExports = COMPONENTS.filter((n) => n !== PARENT && childHasTypes[n])
      .map((n) => `export type * from './${n}${bx}';\n`)
      .join('');
    const barrel =
      reexport(PARENT) +
      // Back-compat package default = DataTable (every target's DataTable leaf has
      // a default export: SFC default, .tsx/.ts default, angular `export default`).
      `export { default } from './DataTable${bx}';\n` +
      childExports +
      handleType +
      // Typed public surface on the package entry: the `<types>` names (the event
      // payloads, DataTableActiveCell, …), Lit's RozieDataTableEventMap and Vue's
      // module-script handle type via the shared helper. Angular and Svelte need an
      // explicit forward because this barrel re-exports the component by name
      // (it is not the component module itself, which the helper assumes).
      typedSurfaceBarrelLines(target, ir, 'DataTable') +
      ((target === 'angular' || target === 'svelte') && ir.types?.exportedNames?.length
        ? `export type * from './DataTable${bx}';\n`
        : '') +
      childTypeExports +
      propsTypeAliases(target, bx);
    writeFileSync(resolve(leafSrc, 'index.ts'), barrel);

    // (4) vendor the design-token presets, plus the D-22 pure-helper modules (when present)
    // that the hoisted `./helpers/<name>` imports inside DataTable's emitted code resolve
    // against.
    copyThemes(leafSrc, leafPkg(cfg.dir).name);
    copyHelpers(leafSrc);

    // (5) README from the single PARENT IR parse. The peer-dependency install
    // line is DERIVED from the leaf's real package.json peerDependencies so it
    // cannot drift from the modules the emitted code actually imports.
    const pkg = leafPkg(cfg.dir);
    const pkgName = pkg.name;
    const peerLabel = derivePeerLabel(pkg.peerDependencies, pkg.peerDependenciesMeta);
    const readme = renderReadme(target, ir, eventManifest, pkgName, handleManifest, peerLabel);
    writeFileSync(resolve(ROOT, 'packages', cfg.dir, 'README.md'), readme);

    // (6) vendor the repo LICENSE into each published leaf.
    cpSync(resolve(REPO_ROOT, 'LICENSE'), resolve(ROOT, 'packages', cfg.dir, 'LICENSE'));

    // (6b) JetBrains web-types sidecar for the Vue leaf. PhpStorm/WebStorm read this
    // (NOT vue-tsc's `__VLS_` .d.ts, WEB-57769) for prop/event/slot/v-model
    // completion. MULTI-COMPONENT MERGE: buildWebTypes returns one
    // `vue-components` entry; call it per component and splice the twelve entries
    // into ONE document, in COMPONENTS order (DataTable first), keeping DataTable's
    // document as the base (its name/version/framework are the leaf's). The version
    // is read from the leaf package.json AT GENERATION TIME, so a version bump must
    // be followed by a regen — tests/sidecars.test.ts turns a stale sidecar into a
    // red test. Codegen does not otherwise rewrite the leaf package.json, so the
    // `web-types` field + `files` entry are wired idempotently here.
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
          description: ideSidecarDescription('vue', name),
          docUrl: IDE_SIDECAR_DOC_URL,
          eventManifest: name === PARENT ? eventManifest : {},
        }),
      );
      const webTypesDoc = perComponent[0];
      webTypesDoc.contributions.html['vue-components'] = perComponent.map(
        (d) => d.contributions.html['vue-components'][0],
      );
      writeFileSync(resolve(leafDir, 'web-types.json'), `${JSON.stringify(webTypesDoc, null, 2)}\n`);
      vuePkg['web-types'] = './web-types.json';
      if (!vuePkg.files.includes('web-types.json')) {
        vuePkg.files = [...vuePkg.files, 'web-types.json'];
      }
      writeFileSync(vuePkgPath, `${JSON.stringify(vuePkg, null, 2)}\n`);
    }

    // (6c) Custom Elements Manifest for the Lit leaf, read by VS Code (lit-plugin)
    // and JetBrains for `<rozie-data-table>` / `<rozie-column>` / the drop-in tags.
    // MULTI-COMPONENT MERGE: every component lives in ONE published module
    // (`dist/index.mjs`, the barrel), so append each child's class declaration and
    // its `{kind:'js'}` + `{kind:'custom-element-definition'}` exports, but DROP each
    // child's `{kind:'js', name:'default'}` — the barrel's only default is DataTable.
    // The event/handle manifests describe DataTable only. Wired idempotently, like
    // the Vue branch.
    if (target === 'lit') {
      const leafDir = resolve(ROOT, 'packages', cfg.dir);
      const litPkgPath = resolve(leafDir, 'package.json');
      const litPkg = JSON.parse(readFileSync(litPkgPath, 'utf8'));
      const perComponent = COMPONENTS.map((name) =>
        buildCustomElementsManifest({
          ir: irs[name],
          componentName: name,
          description: ideSidecarDescription('lit', name),
          eventManifest: name === PARENT ? eventManifest : {},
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

    const sidecars = target === 'react' ? ' (+ .css/.global.css)' : '';
    const files = COMPONENTS.map((n) => `${n}.${cfg.ext}`).join(', ');
    console.log(
      `codegen: ${target.padEnd(8)} → ${cfg.dir}/src/{${files}}${sidecars}  ✓ (+ themes/, helpers/)`,
    );
  }

  // (7) ENFORCE docs props-table validation against docs/components/data-table-api.md
  // (the single-source-of-truth surface for the structural columns since the
  // 260623-dt8 docs restructure moved the dense API tables off the overview page
  // onto the dedicated API reference page).
  // VALIDATE-NOT-OVERWRITE: throws on drift of name/type/default, never rewrites
  // prose. Until the guide is authored (a later wave), ROZIE_DATA_TABLE_SKIP_GUIDE=1
  // relaxes the absent-guide throw to a skip.
  const guideRelPath = 'docs/components/data-table-api.md';
  const guidePath = resolve(REPO_ROOT, guideRelPath);
  const guideExists = existsSync(guidePath);
  const skipGuide = process.env.ROZIE_DATA_TABLE_SKIP_GUIDE === '1';
  if (!guideExists && !skipGuide) {
    throw new Error(
      `codegen: docs props-table validation FAILED — ${guideRelPath} not found (the docs page is the ` +
        `single-source-of-truth surface and must exist). To emit the leaves before then, run with ` +
        `ROZIE_DATA_TABLE_SKIP_GUIDE=1.`,
    );
  }
  if (!guideExists) {
    console.log('codegen: docs props-table validation SKIPPED (ROZIE_DATA_TABLE_SKIP_GUIDE=1).');
  } else {
    const docs = readFileSync(guidePath, 'utf8');
    const result = validateDocsPropsTable(ir, docs);
    if (!result.ok) {
      throw new Error(
        `codegen: docs props-table validation DRIFT — fix ONLY the structural columns in ${guidePath} ` +
          `(preserve prose); do NOT weaken the validator:\n` +
          result.errors.map((e) => `  - ${e}`).join('\n'),
      );
    }
    console.log(
      `codegen: docs props-table validation PASS — ${result.checkedRows} rows match ir.props (ENFORCING)`,
    );
  }

  // (8) ENFORCE docs events/handle name-presence (see ../../docs-surface-guard.mjs).
  validateDocsSurfaceNames(ir, 'data-table', REPO_ROOT);

  console.log(
    `codegen: done — ${COMPONENTS.length} components × 6 targets emitted (${COMPONENTS.join(', ')}), ` +
      `themes vendored, 6 READMEs rendered, 6 LICENSEs vendored, Vue web-types + Lit CEM sidecars written.`,
  );
}

main();
