// Quick 261205-m0z (D-01) — whole-component wiring invariants of the createPortal
// portal host (emitPortals.ts + emitReact.ts + shell.ts). Mounted behaviour is proven in
// tests/portal-host.test.tsx; the contracts here are structural and snapshot-free:
//
//   - the host is a sibling of the component's root INSIDE the innermost `$provide`
//     provider (portal content sees the wrapper's own provided contexts);
//   - the `react` import omits `useEffect` (the module-scope shim owns the name) and the
//     portal import line carries the aliased helpers;
//   - a component with BOTH a portal slot and an `r-portal` element teleport imports
//     `createPortal` exactly once;
//   - a component with NO portal slot is untouched (plain `useEffect` import, no shim,
//     no host).
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefaultRegistry, lowerToIR, parse } from '@rozie/core';
import { describe, expect, it } from 'vitest';
import { emitReact } from '../emitReact.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../../../..');

function compile(src: string, name: string): string {
  const filename = resolve(REPO_ROOT, 'examples', `${name}.rozie`);
  const result = parse(src, { filename });
  if (!result.ast) throw new Error(`parse() null AST: ${result.diagnostics.map((d) => d.code)}`);
  const lowered = lowerToIR(result.ast, { modifierRegistry: createDefaultRegistry() });
  if (!lowered.ir) throw new Error('lowerToIR() null IR');
  const { code, diagnostics } = emitReact(lowered.ir, { filename, source: src });
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return code;
}

const PROVIDING_PORTAL = `<rozie name="ProvidingPortal">
<props>{ n: { type: Number, default: 0 } }</props>
<script>
$provide('providing-portal', { get n() { return $props.n } })
$onMount(() => { $portals.item(document.createElement('div'), { n: 1 }) })
</script>
<template>
<div class="root"><span>x</span></div>
<slot name="item" portal :params="['n']" />
</template>
</rozie>`;

const PORTAL_AND_TELEPORT = `<rozie name="PortalAndTeleport">
<props>{ open: { type: Boolean, default: true } }</props>
<script>
$onMount(() => { $portals.item(document.createElement('div'), { n: 1 }) })
</script>
<template>
<div class="root">
  <div r-if="$props.open" r-portal="document.body" class="overlay">o</div>
</div>
<slot name="item" portal :params="['n']" />
</template>
</rozie>`;

const NO_PORTAL = `<rozie name="NoPortal">
<props>{ n: { type: Number, default: 0 } }</props>
<script>
$onMount(() => { document.title = 'x' })
</script>
<template>
<div class="root">{{ $props.n }}</div>
</template>
</rozie>`;

describe('React portal host wiring (quick 261205-m0z D-01)', () => {
  it('the host sits inside the innermost $provide provider, after the component root', () => {
    const code = compile(PROVIDING_PORTAL, 'ProvidingPortal');
    const open = code.indexOf('.Provider value=');
    const root = code.indexOf('"root"', open);
    const host = code.indexOf('<_RoziePortalHost store={_roziePortalStore} />');
    const close = code.indexOf('.Provider>', host);
    expect(open).toBeGreaterThan(-1);
    expect(root).toBeGreaterThan(open);
    expect(host).toBeGreaterThan(root);
    expect(close).toBeGreaterThan(host);
    // exactly one host, no client root
    expect(code.match(/<_RoziePortalHost /g)?.length).toBe(1);
    expect(code).not.toContain('react-dom/client');
    expect(code).not.toContain('createRoot');
  });

  it('imports: main react import omits useEffect; the portal line aliases the react helpers', () => {
    const code = compile(PROVIDING_PORTAL, 'ProvidingPortal');
    const reactImport = code.match(/^import \{([^}]*)\} from 'react';$/m);
    expect(reactImport).not.toBeNull();
    expect(reactImport![1]).not.toMatch(/\buseEffect\b/);
    expect(code).toContain("import { createPortal, flushSync } from 'react-dom';");
    expect(code).toContain(
      "import { memo as _rozieMemo, useEffect as _rozieUseEffect, useSyncExternalStore as _rozieUseSyncExternalStore } from 'react';",
    );
    // the module-scope shim owns `useEffect`; the emitted effects call it
    expect(code).toContain('function useEffect(');
    expect(code).toMatch(/^ {2}useEffect\(\(\) => \{/m);
  });

  it('a portal slot AND an r-portal element teleport import createPortal exactly once', () => {
    const code = compile(PORTAL_AND_TELEPORT, 'PortalAndTeleport');
    const bindings = code.match(/import \{[^}]*\bcreatePortal\b[^}]*\} from 'react-dom';/g) ?? [];
    expect(bindings).toHaveLength(1);
    // both usages are present
    expect(code).toContain('createPortal(entry.content, entry.container');
    expect(code).toMatch(/createPortal\(\s*<|createPortal\(/);
  });

  it('a component without a portal slot is untouched: plain useEffect import, no shim, no host', () => {
    const code = compile(NO_PORTAL, 'NoPortal');
    const reactImport = code.match(/^import \{([^}]*)\} from 'react';$/m);
    expect(reactImport![1]).toMatch(/\buseEffect\b/);
    expect(code).not.toContain('_rozie');
    expect(code).not.toContain('function useEffect(');
    expect(code).not.toContain('_RoziePortalHost');
    expect(code).not.toContain('react-dom');
  });
});
