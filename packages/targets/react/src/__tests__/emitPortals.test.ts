/**
 * emitPortals — React-target unit coverage (quick-260521-spv; contract rewritten for
 * the createPortal host in quick 261205-m0z, D-01).
 *
 * Drives `emitPortals.ts` past the `portals.length === 0` early return:
 * the portal-emitting body (`buildSlotMethod`, `setAttrLine`, `pascalCase`,
 * `rendererRefLines`, closure/dispose blocks) is exercised here directly. The
 * assertions are INVARIANTS of the new contract (entries go to the store, the host
 * renders one `createPortal` per entry, no client root, the portal-scope attribute is
 * set on the container, `{ update, dispose }` shape for reactive slots), not golden
 * strings; the mounted behaviour is proven in tests/portal-host.test.tsx.
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as t from '@babel/types';
import type { IRComponent, SlotDecl } from '@rozie/core';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitPortals } from '../emit/emitPortals.js';
import {
  ReactImportCollector,
  RuntimeReactImportCollector,
} from '../rewrite/collectReactImports.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../../../..');
const EXAMPLES = resolve(REPO_ROOT, 'examples');

function lowerExample(name: string): IRComponent {
  const src = readFileSync(resolve(EXAMPLES, `${name}.rozie`), 'utf8');
  const result = parse(src, { filename: `${name}.rozie` });
  if (!result.ast) throw new Error(`parse() returned null AST for ${name}`);
  const lowered = lowerToIR(result.ast, { modifierRegistry: createDefaultRegistry() });
  if (!lowered.ir) throw new Error(`lowerToIR() returned null IR for ${name}`);
  return lowered.ir;
}

function buildMinimalIR(overrides: Partial<IRComponent> = {}): IRComponent {
  return {
    type: 'IRComponent',
    types: null,
    emitDecls: null,
    name: 'Wrapper',
    props: [],
    state: [],
    computed: [],
    refs: [],
    emits: [],
    slots: [],
    lifecycle: [],
    watchers: [],
    listeners: [],
    styles: {
      type: 'StyleSection',
      scopedRules: [],
      rootRules: [],
      portalRules: [],
      engineRules: [],
      sourceLoc: { start: 0, end: 0 },
    },
    components: [],
    setupBody: { type: 'SetupBody', scriptProgram: t.file(t.program([])), annotations: [] },
    template: null,
    sourceLoc: { start: 0, end: 0 },
    ...overrides,
  };
}

function portalSlot(name: string, portalParamNames?: string[]): SlotDecl {
  return {
    type: 'SlotDecl',
    name,
    defaultContent: null,
    params: [],
    presence: 'always',
    nestedSlots: [],
    isPortal: true,
    ...(portalParamNames !== undefined ? { portalParamNames } : {}),
    sourceLoc: { start: 0, end: 0 },
  };
}

function reactivePortalSlot(name: string, portalParamNames?: string[]): SlotDecl {
  return { ...portalSlot(name, portalParamNames), isReactive: true };
}

function newCollectors() {
  return {
    react: new ReactImportCollector(),
    runtime: new RuntimeReactImportCollector(),
  };
}

describe('emitPortals — React', () => {
  it('no portal slots → early return with empty fields', () => {
    const ir = buildMinimalIR({ slots: [] });
    const result = emitPortals(ir, newCollectors());
    expect(result.hasPortals).toBe(false);
    expect(result.modulePrelude).toBe('');
    expect(result.hostJsx).toBe('');
    expect(result.refDeclLine).toBe('');
    expect(result.rendererRefLines).toBe('');
    expect(result.closureBlock).toBe('');
    expect(result.bulkDisposeBlock).toBe('');
    expect(result.portalSlotNames).toEqual(new Set());
  });

  it('one portal slot → happy path (PortalList example)', () => {
    const ir = lowerExample('PortalList');
    const result = emitPortals(ir, newCollectors());
    expect(result.hasPortals).toBe(true);
    expect(result.refDeclLine).toContain('_roziePortalStore');
    expect(result.hostJsx).toBe('<_RoziePortalHost store={_roziePortalStore} />');
    expect(result.rendererRefLines).toContain('_renderItemRef');
    expect(result.rendererRefLines).toContain('props.renderItem');
    expect(result.closureBlock).toContain('item:');
    // The closure hands the element to the per-instance store; it never creates a
    // client root and never calls flushSync itself (the store owns the commit policy).
    expect(result.closureBlock).toContain('_roziePortalStore.add(container, slot(scope))');
    expect(result.closureBlock).toContain('_roziePortalStore.remove(entryKey)');
    expect(result.closureBlock).not.toContain('createRoot');
    expect(result.closureBlock).not.toContain('flushSync');
    expect(result.bulkDisposeBlock).toBe('_roziePortalStore.clear();');
    expect(result.portalSlotNames).toEqual(new Set(['item']));
  });

  it('module prelude → one keyed createPortal per entry, effect-depth commit policy, useEffect shim', () => {
    const result = emitPortals(lowerExample('PortalList'), newCollectors());
    const prelude = result.modulePrelude;
    // host: subscribes through useSyncExternalStore, renders a keyed createPortal per entry
    expect(prelude).toContain('_rozieUseSyncExternalStore(');
    expect(prelude).toContain('createPortal(entry.content, entry.container, String(entry.key))');
    expect(prelude).toContain('_rozieMemo(function _RoziePortalHost');
    // no client root anywhere
    expect(prelude).not.toContain('createRoot');
    expect(prelude).not.toContain('react-dom/client');
    // commit policy: flushSync only when no Rozie effect is on the stack; the counter is
    // page-global (Symbol.for) so a portal call that crosses components is seen by both
    expect(prelude).toContain("Symbol.for('rozie:react:effect-depth')");
    expect(prelude).toMatch(/if \(_rozieEffectDepth\(\) > 0\) notify\(\);\s*else flushSync\(notify\);/);
    // the module-scope `useEffect` shim brackets every effect setup AND cleanup
    expect(prelude).toContain('function useEffect(');
    expect(prelude).toContain('_rozieUseEffect(() => {');
    expect(prelude).toContain('_rozieTracked(effect)');
    expect(prelude).toContain('() => _rozieTracked(cleanup)');
    // store surface
    for (const verb of ['subscribe', 'getSnapshot', 'add', 'update', 'remove', 'clear']) {
      expect(prelude).toContain(`${verb}:`);
    }
  });

  it('multiple portal slots → both names in joined output', () => {
    const ir = buildMinimalIR({
      slots: [portalSlot('header', ['h']), portalSlot('footer', ['f'])],
    });
    const result = emitPortals(ir, newCollectors());
    expect(result.hasPortals).toBe(true);
    expect(result.closureBlock).toContain('header:');
    expect(result.closureBlock).toContain('footer:');
    expect(result.rendererRefLines).toContain('_renderHeaderRef');
    expect(result.rendererRefLines).toContain('_renderFooterRef');
    expect(result.portalSlotNames).toEqual(new Set(['header', 'footer']));
  });

  it('scopeHash empty vs non-empty → setAttrLine both arms', () => {
    const ir = buildMinimalIR({ slots: [portalSlot('item', ['item'])] });
    const empty = emitPortals(ir, newCollectors(), '');
    expect(empty.closureBlock).not.toContain('container.setAttribute');

    const scoped = emitPortals(ir, newCollectors(), 'abc123');
    expect(scoped.closureBlock).toContain('container.setAttribute(');
    expect(scoped.closureBlock).toContain('abc123');
  });

  it('portalParamNames present vs absent → scopeType branch', () => {
    const withParams = emitPortals(
      buildMinimalIR({ slots: [portalSlot('item', ['item'])] }),
      newCollectors(),
    );
    expect(withParams.closureBlock).toContain('{ item: unknown }');

    const noParams = emitPortals(buildMinimalIR({ slots: [portalSlot('item')] }), newCollectors());
    expect(noParams.closureBlock).toContain('scope: unknown');
  });

  it('pascalCase separator branch — slot name with a dash', () => {
    const ir = buildMinimalIR({ slots: [portalSlot('my-cell', ['x'])] });
    const result = emitPortals(ir, newCollectors());
    expect(result.rendererRefLines).toContain('_renderMyCellRef');
  });

  // ── Phase 33 / REQ-22 — reactive portal branch ───────────────────────────
  it('reactive portal slot → returns { update, dispose } + ReactivePortalHandle', () => {
    const ir = buildMinimalIR({ slots: [reactivePortalSlot('nodeView', ['node', 'selected'])] });
    const result = emitPortals(ir, newCollectors());
    expect(result.hasPortals).toBe(true);
    expect(result.closureBlock).toContain('interface ReactivePortalHandle');
    expect(result.closureBlock).toContain('nodeView: (container');
    expect(result.closureBlock).toContain('ReactivePortalHandle => {');
    // update types its param as the slot's scopeType (NOT bare `unknown`) — the slot
    // template fn is typed by its declared portal params, so a bare `unknown` fails
    // strict typecheck where the slot fn has a typed param (Phase 33 dogfood: TipTap
    // nodeView is the first typed-param reactive portal). Mirrors the mount-once
    // path's typed `scope`.
    expect(result.closureBlock).toContain(
      'update: (s: { node: unknown; selected: unknown }): void => _roziePortalStore.update(entryKey, slot(s))',
    );
    expect(result.closureBlock).toContain(
      'dispose: (): void => _roziePortalStore.remove(entryKey)',
    );
    // The entry is RETAINED (added once) and its element replaced on update, so React
    // reconciles the portal's children in place.
    expect(result.closureBlock).toContain('const entryKey = _roziePortalStore.add(container, slot(scope));');
    expect(result.closureBlock).not.toContain('createRoot');
    expect(result.closureBlock).not.toContain('flushSync');
  });

  it('non-reactive portal slot → mount-once () => void body verbatim (byte-identical regression guard)', () => {
    const ir = buildMinimalIR({ slots: [portalSlot('nodeView', ['node', 'selected'])] });
    const result = emitPortals(ir, newCollectors());
    // The mount-once shape is untouched by the reactive opt-in.
    expect(result.closureBlock).not.toContain('ReactivePortalHandle');
    expect(result.closureBlock).not.toContain('update:');
    expect(result.closureBlock).toContain('): (() => void) => {');
    expect(result.closureBlock).toContain("if (typeof slot !== 'function') return () => {};");
    expect(result.closureBlock).toContain('_roziePortalStore.add(container, slot(scope))');
    expect(result.closureBlock).toContain('return () => {');
  });

  // ── Phase 37 — $portals.default (DEFAULT portal slot) ─────────────────────
  it('DEFAULT portal slot → closure key `default`, sources props.children', () => {
    const ir = buildMinimalIR({ slots: [portalSlot('', ['id', 'label'])] });
    const result = emitPortals(ir, newCollectors());
    expect(result.hasPortals).toBe(true);
    // Closure object KEY is the reserved `default`, never the empty string.
    expect(result.closureBlock).toContain('default: (container');
    expect(result.closureBlock).not.toContain("'': (container");
    // Source is props.children (no render<Pascal> prop for the default slot).
    expect(result.rendererRefLines).toContain('_renderDefaultRef = useRef(props.children)');
    expect(result.closureBlock).toContain("_renderDefaultRef.current ?? props.slots?.['default']");
    // Default content may be a ReactNode (not a fn) — guard is `== null`,
    // render is the typeof-function branch.
    expect(result.closureBlock).toContain('if (slot == null) return () => {};');
    expect(result.closureBlock).toContain("typeof slot === 'function'");
    // portalSlotNames carries the effective key `default` (drives dep filtering).
    expect(result.portalSlotNames).toEqual(new Set(['default']));
  });

  it('reactive DEFAULT portal slot → { update, dispose } keyed `default`', () => {
    const ir = buildMinimalIR({ slots: [reactivePortalSlot('', ['id', 'label'])] });
    const result = emitPortals(ir, newCollectors());
    expect(result.closureBlock).toContain('interface ReactivePortalHandle');
    expect(result.closureBlock).toContain('default: (container');
    expect(result.closureBlock).toContain('ReactivePortalHandle => {');
    expect(result.closureBlock).toContain(
      'if (slot == null) return { update() {}, dispose() {} };',
    );
    expect(result.portalSlotNames).toEqual(new Set(['default']));
  });

  it('GATE: a NAMED portal slot is byte-unaffected by the default-portal feature', () => {
    const ir = buildMinimalIR({ slots: [portalSlot('item', ['item'])] });
    const result = emitPortals(ir, newCollectors());
    // No `default`-keyed shapes leak into a named-only component.
    expect(result.closureBlock).toContain('item: (container');
    expect(result.closureBlock).not.toContain('default: (container');
    expect(result.closureBlock).toContain("if (typeof slot !== 'function') return () => {};");
    expect(result.rendererRefLines).toContain('props.renderItem');
    expect(result.portalSlotNames).toEqual(new Set(['item']));
  });
});
