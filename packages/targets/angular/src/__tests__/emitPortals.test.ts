/**
 * emitPortals — Angular-target unit coverage (quick-260521-spv).
 *
 * Drives `emitPortals.ts` past the `portals.length === 0` early return:
 * the portal-emitting body (`buildSlotMethod`, `setAttrLine`, fieldDecls,
 * closure + destroyRegister blocks) is exercised here directly.
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as t from '@babel/types';
import type { IRComponent, SlotDecl } from '@rozie/core';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitPortals } from '../emit/emitPortals.js';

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

describe('emitPortals — Angular', () => {
  it('no portal slots → early return with empty fields', () => {
    const ir = buildMinimalIR({ slots: [] });
    const result = emitPortals(ir);
    expect(result.hasPortals).toBe(false);
    expect(result.templateAppend).toBe('');
    expect(result.fieldDecls).toEqual([]);
    expect(result.closureBlock).toBe('');
    expect(result.destroyRegister).toBe('');
    expect(result.needsDestroyRefField).toBe(false);
    expect(result.angularImports).toEqual([]);
  });

  it('one portal slot → happy path (PortalList example)', () => {
    const ir = lowerExample('PortalList');
    const result = emitPortals(ir);
    expect(result.hasPortals).toBe(true);
    expect(result.templateAppend).toContain('rozie_portalAnchor');
    expect(result.fieldDecls.some((l) => l.includes("contentChild('item'"))).toBe(true);
    expect(result.fieldDecls.some((l) => l.includes('_itemTpl'))).toBe(true);
    expect(result.fieldDecls.some((l) => l.includes('_portalAnchor'))).toBe(true);
    expect(result.fieldDecls.some((l) => l.includes('_portalViews'))).toBe(true);
    expect(result.closureBlock).toContain('createEmbeddedView');
    expect(result.closureBlock).toContain('item:');
    expect(result.destroyRegister).toContain('onDestroy');
    expect(result.needsDestroyRefField).toBe(true);
    expect(result.angularImports).toContain('TemplateRef');
    expect(result.angularImports).toContain('ViewContainerRef');
    expect(result.angularImports).toContain('contentChild');
    expect(result.angularImports).toContain('viewChild');
    expect(result.angularImports).toContain('DestroyRef');
  });

  it('multiple portal slots → both names in joined output', () => {
    const ir = buildMinimalIR({
      slots: [portalSlot('header', ['h']), portalSlot('footer', ['f'])],
    });
    const result = emitPortals(ir);
    expect(result.hasPortals).toBe(true);
    expect(result.closureBlock).toContain('header:');
    expect(result.closureBlock).toContain('footer:');
    expect(result.fieldDecls.some((l) => l.includes('_headerTpl'))).toBe(true);
    expect(result.fieldDecls.some((l) => l.includes('_footerTpl'))).toBe(true);
  });

  it('scopeHash empty vs non-empty → setAttrLine both arms', () => {
    const ir = buildMinimalIR({ slots: [portalSlot('item', ['item'])] });
    const empty = emitPortals(ir, '');
    expect(empty.closureBlock).not.toContain('container.setAttribute');

    const scoped = emitPortals(ir, 'abc123');
    expect(scoped.closureBlock).toContain('container.setAttribute(');
    expect(scoped.closureBlock).toContain('abc123');
  });

  it('portalParamNames present vs absent → scopeType branch', () => {
    const withParams = emitPortals(buildMinimalIR({ slots: [portalSlot('item', ['item'])] }));
    expect(withParams.closureBlock).toContain('{ item: unknown }');

    const noParams = emitPortals(buildMinimalIR({ slots: [portalSlot('item')] }));
    expect(noParams.closureBlock).toContain('scope: unknown');
  });

  // ── Phase 33 / REQ-21, REQ-22 — reactive portal branch ───────────────────
  it('reactive portal slot → Object.assign(view.context)+detectChanges + { update, dispose }', () => {
    const ir = buildMinimalIR({ slots: [reactivePortalSlot('nodeView', ['node', 'selected'])] });
    const result = emitPortals(ir);
    // Quick 260829-cd4 — the reactive-handle interface is split OUT of
    // closureBlock into its own `interfaceDecl` field (a TS `interface`
    // cannot be declared inside a class body; closureBlock is now a private
    // class-field declaration).
    expect(result.interfaceDecl).toContain('interface ReactivePortalHandle');
    expect(result.closureBlock).not.toContain('interface ReactivePortalHandle');
    expect(result.closureBlock).toContain('private portals = {');
    expect(result.closureBlock).toContain('nodeView: (container');
    expect(result.closureBlock).toContain('ReactivePortalHandle => {');
    // REQ-21: mutate context IN PLACE + detectChanges; NEVER recreate the view.
    expect(result.closureBlock).toContain('Object.assign(view.context as object, s as object, { $implicit: s })');
    expect(result.closureBlock).toContain('view.detectChanges()');
    expect(result.closureBlock).toContain('update: (s: unknown): void => {');
    expect(result.closureBlock).toContain('dispose: (): void => {');
    // create exactly once — the update path must not re-create the embedded view.
    const createCount = (result.closureBlock.match(/createEmbeddedView/g) ?? []).length;
    expect(createCount).toBe(1);
  });

  it('non-reactive portal slot → mount-once () => void body verbatim (byte-identical regression guard)', () => {
    const ir = buildMinimalIR({ slots: [portalSlot('nodeView', ['node', 'selected'])] });
    const result = emitPortals(ir);
    expect(result.closureBlock).not.toContain('ReactivePortalHandle');
    expect(result.closureBlock).not.toContain('Object.assign(view.context');
    expect(result.closureBlock).toContain('): (() => void) => {');
    expect(result.closureBlock).toContain('view.destroy();');
    expect(result.closureBlock).toContain('return () => {');
  });

  // ── Round 4c (C9) — a whole-scope fill (`<template #pop="scope">` → bare `let-scope`) binds
  // the context's `$implicit`. Portal views get the raw scope as their context, so `$implicit`
  // must carry the scope too (the named keys stay for destructured fills).
  it('mount-once portal view context carries $implicit = scope alongside the named keys', () => {
    const result = emitPortals(buildMinimalIR({ slots: [portalSlot('item', ['item'])] }));
    expect(result.closureBlock).toContain(
      'vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>)',
    );
  });

  it('reactive portal view context carries $implicit on create and on every update', () => {
    const result = emitPortals(buildMinimalIR({ slots: [reactivePortalSlot('pop', ['label'])] }));
    expect(result.closureBlock).toContain(
      'vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>)',
    );
    expect(result.closureBlock).toContain('Object.assign(view.context as object, s as object, { $implicit: s })');
  });

  // ── Phase 37 — $portals.default (DEFAULT portal slot) ─────────────────────
  it('DEFAULT portal slot → closure key `default`, queries the `defaultSlot` ref', () => {
    const ir = buildMinimalIR({ slots: [portalSlot('', ['id', 'label'])] });
    const result = emitPortals(ir);
    expect(result.hasPortals).toBe(true);
    expect(result.closureBlock).toContain('default: (container');
    expect(result.closureBlock).not.toContain("'': (container");
    // Default slot queries the synthetic `defaultSlot` content-projection ref
    // into `_defaultTpl` (the same ref the non-portal default slot uses).
    expect(result.fieldDecls.some((l) => l.includes("contentChild('defaultSlot'"))).toBe(true);
    expect(result.fieldDecls.some((l) => l.includes('_defaultTpl'))).toBe(true);
    expect(result.closureBlock).toContain('this._defaultTpl()');
  });

  it('GATE: a NAMED portal slot is byte-unaffected by the default-portal feature', () => {
    const ir = buildMinimalIR({ slots: [portalSlot('item', ['item'])] });
    const result = emitPortals(ir);
    expect(result.closureBlock).toContain('item: (container');
    expect(result.fieldDecls.some((l) => l.includes("contentChild('item'"))).toBe(true);
    expect(result.fieldDecls.some((l) => l.includes('_itemTpl'))).toBe(true);
    expect(result.closureBlock).not.toContain('default: (container');
    expect(result.fieldDecls.some((l) => l.includes("contentChild('defaultSlot'"))).toBe(false);
  });
});

// Task 2b E4 — one throwing consumer fill must not abort the host's portal
// teardown: each view is destroyed in isolation, its error reported.
describe('emitPortals — Angular teardown isolates each view (E4)', () => {
  it('a throwing view.destroy() is reported and the loop continues', () => {
    const { destroyRegister } = emitPortals(lowerExample('PortalList'));
    let teardown: (() => void) | undefined;
    const destroyed: string[] = [];
    const view = (name: string, throws = false) => ({
      destroy: () => {
        destroyed.push(name);
        if (throws) throw new Error(`${name} threw`);
      },
    });
    const host = {
      __rozieDestroyRef: { onDestroy: (fn: () => void) => { teardown = fn; } },
      _portalViews: new Set([view('a', true), view('b'), view('c', true), view('d')]),
    };
    new Function(destroyRegister).call(host);
    const reported: unknown[] = [];
    const origError = console.error;
    console.error = (...args: unknown[]) => { reported.push(args[0]); };
    try {
      expect(() => teardown!()).not.toThrow();
    } finally {
      console.error = origError;
    }
    expect(destroyed).toEqual(['a', 'b', 'c', 'd']);
    expect(reported.map((e) => (e as Error).message)).toEqual(['a threw', 'c threw']);
    expect(host._portalViews.size).toBe(0);
  });
});

// Stage 1 fix wave item 6 — a per-slot disposer removes its view from
// `_portalViews` BEFORE destroying it. Destroying first left a throwing view in
// the set, so the bulk DestroyRef loop destroyed (and logged) it a second time.
describe('emitPortals — Angular per-slot disposer deletes before destroying', () => {
  const disposerBodies = (closureBlock: string): string[] =>
    [...closureBlock.matchAll(/(?:return \(\) => \{|dispose: \(\): void => \{)\n([\s\S]*?)\n\s*\}[,;]?\n/g)].map(
      (m) => m[1]!.replace(/ as EmbeddedViewRef<unknown>/g, ''),
    );

  it.each([
    ['mount-once', () => buildMinimalIR({ slots: [portalSlot('item')] })],
    ['reactive', () => buildMinimalIR({ slots: [reactivePortalSlot('item')] })],
  ])('%s: a throwing view is destroyed once and leaves the set', (_kind, makeIR) => {
    const { closureBlock } = emitPortals(makeIR());
    const bodies = disposerBodies(closureBlock);
    expect(bodies).toHaveLength(1);
    let calls = 0;
    const view = {
      destroy: () => {
        calls++;
        throw new Error('view threw');
      },
    };
    const host = { _portalViews: new Set([view]) };
    expect(() => new Function('view', bodies[0]!).call(host, view)).toThrow('view threw');
    expect(host._portalViews.has(view)).toBe(false);
    expect(calls).toBe(1);
  });
});
