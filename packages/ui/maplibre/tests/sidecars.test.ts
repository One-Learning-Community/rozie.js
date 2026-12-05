/**
 * sidecars.test.ts — the IDE-sidecar guard gate for @rozie-ui/maplibre (quick
 * 261205-jx6, D-02; ported from the dialog / rete precedent).
 *
 * GUARDS THE `4a095fdd` FAILURE MODE. `scripts/codegen.mjs` reads the leaf
 * `package.json` `version` AT GENERATION TIME when it builds the Vue leaf's
 * `web-types.json` / the Lit leaf's `custom-elements.json`. That makes the
 * generator correct by construction but leaves a WORKFLOW hole: a version bump
 * that lands WITHOUT a codegen regen leaves a stale committed sidecar, which
 * then silently re-dirties every subsequent whole-repo build. This suite
 * converts that silent re-dirtying into a RED TEST (after `changeset version`,
 * re-run `pnpm --filter @rozie-ui/maplibre build` and commit the sidecars).
 *
 * It also pins the package.json wiring (`web-types` / `customElements` fields
 * plus their `files` entries; the guarded push must not duplicate) and the
 * three-component coverage (MapLibre, Source, Layer), so dropping a component
 * from a sidecar fails loudly.
 *
 * Every count and name below is derived from a FRESH `parse()`/`lowerToIR()` of
 * the three `.rozie` sources (the same primitive tests/surface.test.ts uses),
 * never a hardcoded number: a title or assertion that hand-counted the surface
 * would be the hand-count-rot class the audit flagged.
 *
 * The Lit assertions are deliberately NOT restatements of constants: each
 * manifest `tagName`, every attribute name, the model-change events and every
 * emit are checked against the `@customElement` / `attribute:` / dispatch
 * literals actually present in the emitted leaf source, so the manifest and the
 * emitted element cannot drift apart.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefaultRegistry, lowerToIR, parse, printTSType } from '@rozie/core';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '..', 'src');
const PKGS = resolve(HERE, '..', 'packages');

const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
/** camelCase -> kebab-case, as the Lit emitter derives attribute / event names. */
const kebab = (name: string) =>
  name.replace(/([a-z0-9]|[A-Z](?=[A-Z][a-z]))([A-Z])/g, '$1-$2').toLowerCase();

/** The components the family ships, in codegen (COMPONENTS) order. */
const COMPONENTS = ['MapLibre', 'Source', 'Layer'] as const;
const PARENT = 'MapLibre';

interface IrProp {
  name: string;
  isModel?: boolean;
  tsType?: unknown;
}
interface IrSlot {
  name: string;
}
interface IrExpose {
  name: string;
}
interface Ir {
  props: IrProp[];
  emits: string[];
  slots: IrSlot[];
  expose: IrExpose[];
}

const irs = Object.fromEntries(
  COMPONENTS.map((name) => {
    const source = readFileSync(resolve(SRC, `${name}.rozie`), 'utf8');
    const { ast } = parse(source, { filename: `${name}.rozie` });
    const { ir } = lowerToIR(ast, { modifierRegistry: createDefaultRegistry() });
    return [name, ir as Ir];
  }),
) as Record<(typeof COMPONENTS)[number], Ir>;
const ir = irs[PARENT];

const VUE_DIR = resolve(PKGS, 'vue');
const LIT_DIR = resolve(PKGS, 'lit');

const vuePkg = readJson(resolve(VUE_DIR, 'package.json'));
const litPkg = readJson(resolve(LIT_DIR, 'package.json'));
const webTypes = readJson(resolve(VUE_DIR, 'web-types.json'));
const cem = readJson(resolve(LIT_DIR, 'custom-elements.json'));

const TAG: Record<(typeof COMPONENTS)[number], string> = {
  MapLibre: 'rozie-map-libre',
  Source: 'rozie-source',
  Layer: 'rozie-layer',
};
const modelNames = (i: Ir): string[] => i.props.filter((p) => p.isModel).map((p) => p.name);

const vueComps = webTypes.contributions.html['vue-components'] as Array<{
  name: string;
  props: Array<{ name: string; type: string[] }>;
  js: { events: Array<{ name: string }> };
  slots: Array<{ name: string }>;
}>;
const compByName = (name: string) => vueComps.find((c) => c.name === name)!;

describe('vue leaf — web-types.json sidecar', () => {
  // THE 4a095fdd GUARD. If this fails, a version bump landed without a codegen
  // regen: run `pnpm --filter @rozie-ui/maplibre build` and commit the
  // regenerated sidecar. Do NOT hand-edit web-types.json: it is a generated
  // artifact.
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
    expect(vuePkg.files).toContain('web-types.json');
    expect(vuePkg.files.filter((f: string) => f === 'web-types.json')).toHaveLength(1);
  });

  it('covers MapLibre, Source and Layer, in codegen order', () => {
    expect(vueComps.map((c) => c.name)).toEqual([...COMPONENTS]);
    for (const c of webTypes.contributions.html['vue-components']) {
      expect(c.source).toEqual({ module: vuePkg.name, symbol: c.name });
    }
  });

  for (const name of COMPONENTS) {
    it(`${name}: every prop from the IR, kebab-cased`, () => {
      expect(compByName(name).props.map((p) => p.name)).toEqual(
        irs[name].props.map((p) => kebab(p.name)),
      );
    });

    it(`${name}: every slot from the IR`, () => {
      expect(compByName(name).slots.map((s) => s.name)).toEqual(
        irs[name].slots.map((s) => (s.name === '' ? 'default' : s.name)),
      );
    });
  }

  it("MapLibre: lists every model prop's update:<prop> event", () => {
    const events = compByName(PARENT).js.events.map((e) => e.name);
    expect(modelNames(ir).length).toBeGreaterThan(0);
    for (const name of modelNames(ir)) {
      expect(events).toContain(`update:${name}`);
    }
  });

  it('MapLibre: lists every source emit as an event, alongside the model events', () => {
    const events = compByName(PARENT).js.events.map((e) => e.name);
    expect(ir.emits.length).toBeGreaterThan(0);
    for (const emitName of ir.emits) {
      expect(events).toContain(emitName);
    }
    expect(events).toHaveLength(ir.emits.length + modelNames(ir).length);
  });

  it('Source / Layer declare no events of their own', () => {
    for (const name of ['Source', 'Layer'] as const) {
      expect(irs[name].emits).toHaveLength(0);
      expect(modelNames(irs[name])).toHaveLength(0);
      expect(compByName(name).js.events).toHaveLength(0);
    }
  });

  // The sidecar prints a prop through the tsType-preferring printer, so the IDE
  // shows the real typed-surface type, not the loose runtime constructor.
  it('typed props carry their printed tsType', () => {
    const center = ir.props.find((p) => p.name === 'center')!;
    expect(center.tsType).toBeTruthy();
    expect(compByName('MapLibre').props.find((p) => p.name === 'center')!.type).toEqual([
      printTSType(center.tsType),
    ]);

    const layerType = irs.Layer.props.find((p) => p.name === 'type')!;
    expect(layerType.tsType).toBeTruthy();
    expect(compByName('Layer').props.find((p) => p.name === 'type')!.type).toEqual([
      printTSType(layerType.tsType),
    ]);

    const spec = irs.Source.props.find((p) => p.name === 'spec')!;
    expect(spec.tsType).toBeTruthy();
    expect(compByName('Source').props.find((p) => p.name === 'spec')!.type).toEqual([
      printTSType(spec.tsType),
    ]);
  });
});

describe('lit leaf — custom-elements.json manifest', () => {
  const litSource = (name: string) => readFileSync(resolve(LIT_DIR, 'src', `${name}.ts`), 'utf8');
  const mod = cem.modules[0];
  const decls = mod.declarations as Array<{
    name: string;
    tagName: string;
    members: Array<{ kind: string; name: string; type?: { text: string } }>;
    attributes: Array<{ name: string; fieldName: string }>;
    events: Array<{ name: string }>;
  }>;
  const declByName = (name: string) => decls.find((d) => d.name === name)!;

  it('package.json wires the `customElements` field', () => {
    expect(litPkg.customElements).toBe('custom-elements.json');
  });

  it('package.json ships custom-elements.json in `files`, exactly once', () => {
    expect(litPkg.files).toContain('custom-elements.json');
    expect(litPkg.files.filter((f: string) => f === 'custom-elements.json')).toHaveLength(1);
  });

  it('is a single module declaring MapLibre, Source and Layer, in codegen order', () => {
    expect(cem.modules).toHaveLength(1);
    expect(decls.map((d) => d.name)).toEqual([...COMPONENTS]);
    for (const name of COMPONENTS) {
      expect(declByName(name).tagName).toBe(TAG[name]);
    }
  });

  for (const name of COMPONENTS) {
    // The real guard: the manifest tag must match the tag the EMITTED leaf
    // actually registers, not just a constant in this file.
    it(`${name}: tagName matches the @customElement literal in the emitted leaf source`, () => {
      const m = litSource(name).match(/@customElement\(\s*'([^']+)'\s*\)/);
      expect(m, `no @customElement(...) found in lit/src/${name}.ts`).not.toBeNull();
      expect(m?.[1]).toBe(declByName(name).tagName);
    });

    // Every manifest attribute must be the attribute the emitted element
    // observes: an explicit `attribute: '<name>'` literal, or (for a single
    // lowercase word) Lit's default, i.e. a `@property` field of that name.
    it(`${name}: every attribute is one the emitted leaf actually observes`, () => {
      const attrs = declByName(name).attributes;
      expect(attrs.map((a) => a.fieldName)).toEqual(irs[name].props.map((p) => p.name));
      const src = litSource(name);
      for (const a of attrs) {
        const explicit = src.includes(`attribute: '${a.name}'`);
        const defaulted = new RegExp(`@property\\(\\{[^\\n]*\\}\\)\\s+${a.fieldName}\\b`).test(src);
        expect(explicit || (defaulted && a.name === a.fieldName.toLowerCase()), `${name} attribute ${a.name}`).toBe(
          true,
        );
      }
    });
  }

  it('MapLibre: lists every exposed method from the IR as a CEM class member', () => {
    const members = declByName(PARENT).members.filter((m) => m.kind === 'method');
    expect(ir.expose.length).toBeGreaterThan(0);
    expect(members).toHaveLength(ir.expose.length);
    expect(members.map((m) => m.name).sort()).toEqual([...ir.expose.map((e) => e.name)].sort());
  });

  it('Source / Layer expose no methods', () => {
    for (const name of ['Source', 'Layer'] as const) {
      expect(irs[name].expose).toHaveLength(0);
      expect(declByName(name).members.filter((m) => m.kind === 'method')).toHaveLength(0);
    }
  });

  it("MapLibre: lists every model prop's <prop>-change event, as the emitted element dispatches it", () => {
    const events = declByName(PARENT).events.map((e) => e.name);
    const src = litSource(PARENT);
    expect(modelNames(ir).length).toBeGreaterThan(0);
    for (const name of modelNames(ir)) {
      const evt = `${kebab(name)}-change`;
      expect(events).toContain(evt);
      expect(src).toContain(`'${evt}'`);
    }
  });

  it('MapLibre: lists every source emit, as the emitted element dispatches it', () => {
    const events = declByName(PARENT).events.map((e) => e.name);
    const src = litSource(PARENT);
    expect(ir.emits.length).toBeGreaterThan(0);
    for (const emitName of ir.emits) {
      expect(events).toContain(kebab(emitName));
      expect(src).toContain(`"${kebab(emitName)}"`);
    }
    expect(events).toHaveLength(ir.emits.length + modelNames(ir).length);
  });

  it('typed props carry their printed tsType', () => {
    const center = ir.props.find((p) => p.name === 'center')!;
    expect(center.tsType).toBeTruthy();
    expect(declByName('MapLibre').members.find((m) => m.name === 'center')!.type!.text).toBe(
      printTSType(center.tsType),
    );

    const layerType = irs.Layer.props.find((p) => p.name === 'type')!;
    expect(layerType.tsType).toBeTruthy();
    expect(declByName('Layer').members.find((m) => m.name === 'type')!.type!.text).toBe(
      printTSType(layerType.tsType),
    );

    const spec = irs.Source.props.find((p) => p.name === 'spec')!;
    expect(spec.tsType).toBeTruthy();
    expect(declByName('Source').members.find((m) => m.name === 'spec')!.type!.text).toBe(
      printTSType(spec.tsType),
    );
  });

  it('exports exactly one default (MapLibre) and one custom-element-definition per component', () => {
    const exports = mod.exports as Array<{ kind: string; name: string; declaration: { name: string } }>;
    const defaults = exports.filter((e) => e.kind === 'js' && e.name === 'default');
    expect(defaults).toHaveLength(1);
    expect(defaults[0]!.declaration.name).toBe(PARENT);

    const ceDefs = exports.filter((e) => e.kind === 'custom-element-definition');
    expect(ceDefs.map((e) => e.name)).toEqual(COMPONENTS.map((n) => TAG[n]));
    for (const name of COMPONENTS) {
      expect(exports.filter((e) => e.kind === 'js' && e.name === name)).toHaveLength(1);
    }
  });
});
