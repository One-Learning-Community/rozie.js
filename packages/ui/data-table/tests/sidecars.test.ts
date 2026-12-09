/**
 * sidecars.test.ts — the IDE-sidecar guard gate (ported from the rete/text-field
 * precedent).
 *
 * GUARDS THE `4a095fdd` FAILURE MODE. `scripts/codegen.mjs` reads the leaf
 * `package.json` `version` AT GENERATION TIME when it builds the Vue leaf's
 * `web-types.json`. That makes the generator correct by construction but leaves a
 * WORKFLOW hole: a version bump that lands WITHOUT a codegen regen leaves a stale
 * committed sidecar, which then silently re-dirties every subsequent whole-repo
 * build. This suite converts that silent re-dirtying into a RED TEST (after
 * `changeset version`, re-run `pnpm --filter @rozie-ui/data-table build` and commit
 * the sidecars).
 *
 * It also pins the package.json wiring (`web-types` / `customElements` fields plus
 * their `files` entries — the guarded push must not duplicate) and the coverage of
 * every component the leaf barrel exports, so dropping a component from a sidecar
 * fails loudly.
 *
 * Every per-component count and name is derived from a FRESH `parse()` /
 * `lowerToIR()` of that component's `.rozie` source (the same path codegen takes,
 * including the ProducerResolver for DataTable's composed popover), never a
 * hardcoded number. The Lit assertions are checked against the `@customElement` /
 * `attribute:` / event-name literals actually present in the emitted leaf source,
 * so the manifest and the emitted elements cannot drift apart.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefaultRegistry, lowerToIR, parse, ProducerResolver } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const PKGS = resolve(ROOT, 'packages');

const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
/** camelCase -> kebab-case, as the Lit emitter derives tag / attribute / event names. */
const kebab = (name: string) =>
  name.replace(/([a-z0-9]|[A-Z](?=[A-Z][a-z]))([A-Z])/g, '$1-$2').toLowerCase();
const countOf = (arr: string[], v: string) => arr.filter((x) => x === v).length;
/**
 * The slot names a sidecar should list (P-19): one entry per slot identity, in first-seen order.
 * The template repeats a slot once per structural branch (windowed and plain body), and a
 * per-column family (`cell-<id>`, …) has an empty `name` and its identity in `namePrefix`.
 */
const slotNames = (ir: { slots: Slot[] }) => [
  ...new Set(ir.slots.map((s) => (s.namePrefix ? `${s.namePrefix}<id>` : s.name === '' ? 'default' : s.name))),
];

const VUE_DIR = resolve(PKGS, 'vue');
const LIT_DIR = resolve(PKGS, 'lit');

const vuePkg = readJson(resolve(VUE_DIR, 'package.json'));
const litPkg = readJson(resolve(LIT_DIR, 'package.json'));
const webTypes = readJson(resolve(VUE_DIR, 'web-types.json'));
const cem = readJson(resolve(LIT_DIR, 'custom-elements.json'));

/**
 * The components the leaf barrels export, in barrel order (DataTable first). Read
 * from the emitted Vue barrel so a component added to the family without a sidecar
 * entry fails here.
 */
const COMPONENTS = [
  ...readFileSync(resolve(VUE_DIR, 'src', 'index.ts'), 'utf8').matchAll(
    /^export \{ default as (\w+) \} from '\.\/\w+\.vue';$/gm,
  ),
].map((m) => m[1]);

type Prop = { name: string; isModel?: boolean };
type Slot = { name: string; namePrefix?: string };
type IR = { props: Prop[]; emits: string[]; slots: Slot[]; expose: Array<{ name: string }> };

const resolver = new ProducerResolver({ root: ROOT });
const irs: Record<string, IR> = Object.fromEntries(
  COMPONENTS.map((name) => {
    const filename = resolve(ROOT, 'src', `${name}.rozie`);
    const { ast } = parse(readFileSync(filename, 'utf8'), { filename });
    const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry(), filename, resolver });
    return [name, ir as unknown as IR];
  }),
);

const vueComponents = webTypes.contributions.html['vue-components'] as Array<{
  name: string;
  source: { module: string; symbol: string };
  props: Array<{ name: string; type: string[] }>;
  js: { events: Array<{ name: string }> };
  slots: Array<{ name: string }>;
}>;
const litModule = cem.modules[0];
const litDecls = litModule.declarations as Array<{
  name: string;
  tagName: string;
  members: Array<{ kind: string; name: string }>;
  attributes: Array<{ name: string; fieldName: string }>;
  events: Array<{ name: string }>;
}>;

describe('the barrel export list', () => {
  it('names DataTable first and every compiled component after it', () => {
    expect(COMPONENTS[0]).toBe('DataTable');
    expect(COMPONENTS.length).toBeGreaterThan(1);
    // The Lit barrel exports the same components in the same order.
    const litBarrel = readFileSync(resolve(LIT_DIR, 'src', 'index.ts'), 'utf8');
    const litNames = [...litBarrel.matchAll(/^export \{ default as (\w+) \} from '\.\/\w+';$/gm)].map(
      (m) => m[1],
    );
    expect(litNames).toEqual(COMPONENTS);
  });
});

describe('vue leaf — web-types.json sidecar', () => {
  // THE 4a095fdd GUARD. If this fails, a version bump landed without a codegen
  // regen: run `pnpm --filter @rozie-ui/data-table build` and commit the
  // regenerated sidecar. Do NOT hand-edit web-types.json — it is generated.
  it('version is in lockstep with the leaf package.json version', () => {
    expect(webTypes.version).toBe(vuePkg.version);
  });

  it('identifies the leaf package and the vue framework', () => {
    expect(webTypes.name).toBe(vuePkg.name);
    expect(webTypes.framework).toBe('vue');
  });

  it('package.json wires the `web-types` field', () => {
    expect(vuePkg['web-types']).toBe('./web-types.json');
  });

  it('package.json ships web-types.json in `files`, exactly once', () => {
    expect(countOf(vuePkg.files, 'web-types.json')).toBe(1);
  });

  it('covers every exported component, in barrel order, sourced from the leaf', () => {
    expect(vueComponents.map((c) => c.name)).toEqual(COMPONENTS);
    for (const c of vueComponents) {
      expect(c.source).toEqual({ module: vuePkg.name, symbol: c.name });
    }
  });

  describe.each(COMPONENTS)('%s', (name) => {
    const comp = () => vueComponents.find((c) => c.name === name)!;
    const ir = irs[name];

    it('lists every prop from the IR, kebab-cased', () => {
      expect(comp().props.map((p) => p.name)).toEqual(ir.props.map((p) => kebab(p.name)));
    });

    it('lists every source emit and every model prop’s update:<prop> event', () => {
      const events = comp().js.events.map((e) => e.name);
      expect(events).toEqual([
        ...ir.emits,
        ...ir.props.filter((p) => p.isModel).map((p) => `update:${p.name}`),
      ]);
    });

    it('lists every slot from the IR once, per-column families by their family name', () => {
      expect(comp().slots.map((s) => s.name)).toEqual(slotNames(ir));
    });
  });

  it('DataTable: no slot listed twice or nameless; the four per-column families are named', () => {
    const names = vueComponents[0].slots.map((s) => s.name);
    expect(names.filter((n) => n === 'default').length).toBeLessThanOrEqual(1);
    expect(names.filter((n) => !n).length).toBe(0);
    expect(new Set(names).size).toBe(names.length);
    for (const fam of ['cell-<id>', 'colHeader-<id>', 'filter-<id>', 'editor-<id>']) expect(names).toContain(fam);
  });

  it('keeps the case of a prop typed by an identifier (labels, row-class)', () => {
    const props = vueComponents[0].props;
    expect(props.find((p) => p.name === 'labels')?.type).toEqual(['DataTableLabelsInput']);
    expect(props.find((p) => p.name === 'row-class')?.type).toEqual(['DataTableRowClass']);
  });

  it('types the DataTable state-slice props from their tsType', () => {
    const props = vueComponents[0].props;
    expect(props.find((p) => p.name === 'sorting')?.type).toEqual(['SortingState']);
    expect(props.find((p) => p.name === 'column-filters')?.type).toEqual(['ColumnFiltersState']);
  });
});

describe('lit leaf — custom-elements.json manifest', () => {
  it('package.json wires the `customElements` field', () => {
    expect(litPkg.customElements).toBe('custom-elements.json');
  });

  it('package.json ships custom-elements.json in `files`, exactly once', () => {
    expect(countOf(litPkg.files, 'custom-elements.json')).toBe(1);
  });

  it('declares every exported component in ONE module, in barrel order', () => {
    expect(cem.modules).toHaveLength(1);
    expect(litDecls.map((d) => d.name)).toEqual(COMPONENTS);
  });

  it('exports exactly one default (DataTable, the barrel default)', () => {
    const defaults = litModule.exports.filter(
      (e: { kind: string; name: string }) => e.kind === 'js' && e.name === 'default',
    );
    expect(defaults).toHaveLength(1);
    expect(defaults[0].declaration.name).toBe('DataTable');
  });

  it('exports a named js export and a custom-element-definition per component', () => {
    for (const d of litDecls) {
      const own = litModule.exports.filter(
        (e: { kind: string; name: string; declaration: { name: string } }) =>
          e.declaration.name === d.name && e.name !== 'default',
      );
      expect(own.map((e: { kind: string; name: string }) => `${e.kind}:${e.name}`)).toEqual([
        `js:${d.name}`,
        `custom-element-definition:${d.tagName}`,
      ]);
    }
  });

  it('DataTable: slots listed once, none nameless, per-column families by family name', () => {
    const names = (litDecls[0] as unknown as { slots: Array<{ name: string }> }).slots.map((s) => s.name);
    expect(names).toEqual(slotNames(irs.DataTable).map((n) => (n === 'default' ? '' : n)));
    expect(names.filter((n) => n === '').length).toBeLessThanOrEqual(1);
    expect(new Set(names).size).toBe(names.length);
    for (const fam of ['cell-<id>', 'colHeader-<id>', 'filter-<id>', 'editor-<id>']) expect(names).toContain(fam);
  });

  it('declares DataTable’s handle methods (the exposed verbs) and nothing else does', () => {
    for (const d of litDecls) {
      const methods = d.members.filter((m) => m.kind === 'method').map((m) => m.name).sort();
      expect(methods).toEqual(irs[d.name].expose.map((e) => e.name).sort());
    }
    expect(irs.DataTable.expose.length).toBeGreaterThan(0);
  });

  describe.each(COMPONENTS)('%s', (name) => {
    const decl = () => litDecls.find((d) => d.name === name)!;
    const ir = irs[name];
    const litSource = readFileSync(resolve(LIT_DIR, 'src', `${name}.ts`), 'utf8');

    // The real guard: the manifest tag must match the tag the EMITTED leaf
    // actually registers, not a constant in this file.
    it('tagName matches the @customElement literal in the emitted leaf source', () => {
      const m = litSource.match(/@customElement\(\s*'([^']+)'\s*\)/);
      expect(m, `no @customElement(...) in lit/src/${name}.ts`).not.toBeNull();
      expect(decl().tagName).toBe(m?.[1]);
      expect(decl().tagName).toBe(`rozie-${kebab(name)}`);
    });

    // Every manifest attribute must be the attribute the emitted element observes:
    // an explicit `attribute: '<name>'` literal, or (for a single lowercase word)
    // Lit's default, i.e. a `@property` field of that name.
    it('every attribute is one the emitted leaf actually observes', () => {
      const attrs = decl().attributes;
      expect(attrs.map((a) => a.fieldName)).toEqual(ir.props.map((p) => p.name));
      for (const a of attrs) {
        const explicit = litSource.includes(`attribute: '${a.name}'`);
        // `[^\n]*` not `[^}]*`: an option object can nest (`{ converter: { fromAttribute } }`).
        const defaulted = new RegExp(`@property\\(\\{[^\\n]*\\}\\)\\s+${a.fieldName}\\b`).test(litSource);
        expect(explicit || (defaulted && a.name === a.fieldName.toLowerCase()), `attribute ${a.name}`).toBe(
          true,
        );
      }
    });

    it('lists every source emit and model <prop>-change event, as the element dispatches them', () => {
      const events = decl().events.map((e) => e.name);
      const expected = [
        ...ir.emits.map(kebab),
        ...ir.props.filter((p) => p.isModel).map((p) => `${kebab(p.name)}-change`),
      ];
      expect(events).toEqual(expected);
      for (const evt of expected) {
        expect(litSource.includes(`'${evt}'`) || litSource.includes(`"${evt}"`), `event ${evt}`).toBe(true);
      }
    });
  });
});
