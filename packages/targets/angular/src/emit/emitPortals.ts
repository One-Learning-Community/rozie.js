/**
 * Portal-slot primitive (Spike 003) — Angular-target scaffolding.
 *
 * Synthesizes the per-target portal-mount machinery for a Rozie wrapper that
 * uses `<slot name="X" portal />`. Five artefacts:
 *
 *   1. `templateAppend`   — `<ng-container #rozie_portalAnchor></ng-container>`
 *                            appended to the component template so the
 *                            ViewContainerRef query has an anchor to read.
 *   2. `fieldDecls`       — one `private _<name>Tpl = contentChild(...)` per
 *                            portal slot, plus `_portalAnchor = viewChild(...)`
 *                            and `_portalViews = new Set<EmbeddedViewRef<any>>();`
 *   3. `closureBlock`     — `const portals = { X: (...) => {...} };` placed
 *                            at the top of `ngAfterViewInit()`.
 *   4. `destroyRegister`  — `this.__rozieDestroyRef.onDestroy(() => {...})`
 *                            for bulk dispose at component teardown.
 *
 * Per Spike 002 Demo.angular.ts: Angular 19's signal-based `viewChild` /
 * `contentChild` APIs handle DI automatically — no `inject(...)` calls
 * needed for the portal-mount machinery itself.
 *
 * REQ-7: Angular's `contentChild('eventName', { read: TemplateRef })`
 * inference works WITHOUT a locator generic; adding one (e.g. `contentChild<...>`)
 * produces TS2322 conflicts with the `read` option's inferred return type.
 * The emit below omits the generic deliberately.
 *
 * V1 reactivity constraint (REQ-5): portal slots are NOT reactive after mount.
 */
import type { IRComponent, SlotDecl } from '@rozie/core';
import { portalAttrName } from '../../../../core/src/codegen/portalCss.js';
import { portalScopeType } from '../../../../core/src/codegen/slotParamTypeLowering.js';
import { portalKey } from '../../../../core/src/ir/types.js';
import type { AngularCoreImport } from '../rewrite/collectAngularImports.js';

/**
 * Phase 37 — the Angular `contentChild` template-ref query NAME for a portal
 * slot. Named slots query their bare name; the DEFAULT (unnamed) portal slot
 * queries the synthetic `defaultSlot` ref — the SAME ref the non-portal default
 * slot uses (emitSlotInvocation's `#defaultSlot` / the `<ng-template #defaultSlot>`
 * wrap in emitTemplateNode). The closure object KEY is the effective portalKey
 * (`default`); the class field name uses the portalKey too (`_defaultTpl`).
 */
function angularTplRefName(slot: SlotDecl): string {
  return slot.name === '' ? 'defaultSlot' : slot.name;
}

/** The class field identifier holding a portal slot's TemplateRef query. */
function angularTplField(slot: SlotDecl): string {
  return `_${portalKey(slot)}Tpl`;
}

/**
 * Spike 004 — portal-scope `setAttribute` line, or '' when no scopeHash.
 *
 * Open question Q4 resolution: the attribute is set on the per-cell
 * `container` (the value passed to the portal closure), NOT on the wrapper
 * root once. All 6 hand-written exemplars set it per-container.
 */
function setAttrLine(slotName: string, scopeHash: string): string {
  if (scopeHash.length === 0) return '';
  return (
    `    // Spike 004: portal-scope attribute injection.\n` +
    `    container.setAttribute('${portalAttrName(slotName)}', '${scopeHash}');\n`
  );
}

/**
 * The `{ update, dispose }` interface a reactive portal slot's method returns.
 * Emitted once into ngAfterViewInit's closure block when any reactive portal
 * slot is present (REQ-22). Non-reactive slots keep the `() => void` shape.
 */
const REACTIVE_HANDLE_INTERFACE_ANGULAR =
  'interface ReactivePortalHandle {\n' +
  '  update(scope: unknown): void;\n' +
  '  dispose(): void;\n' +
  '}';

function buildSlotMethod(slot: SlotDecl, scopeHash: string): string {
  if (slot.isReactive === true) return buildReactiveSlotMethod(slot, scopeHash);
  const slotName = portalKey(slot);
  const tplField = angularTplField(slot);
  const scopeType = portalScopeType(slot);
  return (
    `  ${slotName}: (container: HTMLElement, scope: ${scopeType}): (() => void) => {\n` +
    `    const tpl = this.${tplField}();\n` +
    `    const vcr = this._portalAnchor();\n` +
    `    if (!tpl || !vcr) return () => {};\n` +
    // quick 261207-aqa (Z-4) — the view is created INSIDE the Angular zone. zone.js runs a DOM
    // listener in the zone it was REGISTERED in, so a portal view created from outside-zone
    // engine code (an `$onMount` listener) would otherwise register the consumer's template
    // `(click)` handlers outside the zone and their plain-field mutations would never render.
    `    return this.__rozieNgZone.run(() => {\n` +
    setAttrLine(slotName, scopeHash) +
    // Round 4c (C9): `$implicit` carries the whole scope so a whole-scope fill (`let-scope`,
    // from `<template #name="scope">`) binds it; the named keys serve destructured fills.
    `    const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);\n` +
    `    view.detectChanges();\n` +
    // `globalThis.Node`, not bare `Node`: a component whose <script> does
    // `import { Node } from '@tiptap/core'` (or any engine exporting a `Node`)
    // shadows the global DOM `Node` in module scope, retyping `rootNodes` to the
    // engine's `Node` and breaking `container.appendChild(node)` under strict tsc.
    `    for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);\n` +
    `    this._portalViews.add(view as EmbeddedViewRef<unknown>);\n` +
    // Delete before destroying: a view whose destroy throws must not stay in the set,
    // or the bulk DestroyRef loop destroys (and reports) it a second time.
    `    return () => {\n` +
    `      this._portalViews.delete(view as EmbeddedViewRef<unknown>);\n` +
    `      view.destroy();\n` +
    `    };\n` +
    `    });\n` +
    `  },`
  );
}

/**
 * Phase 33 / REQ-21 — reactive portal-slot method body.
 *
 * Δ vs mount-once: returns `{ update, dispose }`. The EmbeddedViewRef is
 * RETAINED; update() mutates `view.context` IN PLACE via `Object.assign`
 * (keeping the object identity the template bindings captured) then calls
 * `view.detectChanges()` — the view's DOM nodes persist, only changed
 * bindings update. NEVER recreate the view (that would remount). dispose()
 * calls `view.destroy()` (mount-once teardown, unchanged). Mirrors spike 007
 * angular.reactive-portal.ts.
 */
function buildReactiveSlotMethod(slot: SlotDecl, scopeHash: string): string {
  const slotName = portalKey(slot);
  const tplField = angularTplField(slot);
  const scopeType = portalScopeType(slot);
  return (
    `  ${slotName}: (container: HTMLElement, scope: ${scopeType}): ReactivePortalHandle => {\n` +
    `    const tpl = this.${tplField}();\n` +
    `    const vcr = this._portalAnchor();\n` +
    `    if (!tpl || !vcr) return { update() {}, dispose() {} };\n` +
    // quick 261207-aqa (Z-4) — view creation AND every reactive `update` re-enter the zone
    // (see buildSlotMethod).
    `    return this.__rozieNgZone.run((): ReactivePortalHandle => {\n` +
    setAttrLine(slotName, scopeHash) +
    // Round 4c (C9): `$implicit` carries the whole scope so a whole-scope fill (`let-scope`,
    // from `<template #name="scope">`) binds it; the named keys serve destructured fills.
    `    const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);\n` +
    `    view.detectChanges();\n` +
    // `globalThis.Node`, not bare `Node`: a component whose <script> does
    // `import { Node } from '@tiptap/core'` (or any engine exporting a `Node`)
    // shadows the global DOM `Node` in module scope, retyping `rootNodes` to the
    // engine's `Node` and breaking `container.appendChild(node)` under strict tsc.
    `    for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);\n` +
    `    this._portalViews.add(view as EmbeddedViewRef<unknown>);\n` +
    `    return {\n` +
    `      update: (s: unknown): void => {\n` +
    `        this.__rozieNgZone.run(() => {\n` +
    `          Object.assign(view.context as object, s as object, { $implicit: s });\n` +
    `          view.detectChanges();\n` +
    `        });\n` +
    `      },\n` +
    `      dispose: (): void => {\n` +
    `        this._portalViews.delete(view as EmbeddedViewRef<unknown>);\n` +
    `        view.destroy();\n` +
    `      },\n` +
    `    };\n` +
    `    });\n` +
    `  },`
  );
}

export interface PortalsEmit {
  hasPortals: boolean;
  /** Markup to append to the component template (after existing body). */
  templateAppend: string;
  /** Class field lines (template queries, anchor query, view-tracking Set). */
  fieldDecls: string[];
  /**
   * Quick 260829-cd4 — the `portals` closure itself, reshaped from a
   * `const` declaration into a private class-field declaration (`private
   * portals = { ... };`). Consumed by emitScript.ts alongside `fieldDecls`,
   * NOT prepended to `ngAfterViewInit()` anymore. The closure body reads
   * nothing eagerly — `this.<name>Tpl()` / `this._portalAnchor()` are all
   * signal reads INSIDE arrows — so field-initializer ordering is safe.
   */
  closureBlock: string;
  /**
   * Quick 260829-cd4 — the `interface ReactivePortalHandle { ... }` that
   * `closureBlock` used to carry inline (via `interfacePrefix`), split out
   * because a TS `interface` is illegal inside a class body. '' when no
   * portal slot is reactive. Routed by emitScript.ts into the module-scope
   * `interfaceDecls` bucket (rendered above the `@Component` class).
   */
  interfaceDecl: string;
  /** Destroy registration appended to ngAfterViewInit body. */
  destroyRegister: string;
  /** When true, emitScript hoists `this.__rozieDestroyRef = inject(DestroyRef);`. */
  needsDestroyRefField: boolean;
  /** Angular core symbol names to add to the import collector. */
  angularImports: AngularCoreImport[];
}

export function emitPortals(ir: IRComponent, scopeHash: string = ''): PortalsEmit {
  const portals = ir.slots.filter((s) => s.isPortal === true);
  if (portals.length === 0) {
    return {
      hasPortals: false,
      templateAppend: '',
      fieldDecls: [],
      closureBlock: '',
      interfaceDecl: '',
      destroyRegister: '',
      needsDestroyRefField: false,
      angularImports: [],
    };
  }

  // `<ng-container #rozie_portalAnchor></ng-container>` — Spike 002 uses
  // `#portalAnchor` but the `rozie_` prefix matches the project's reserved-
  // identifier convention to avoid colliding with consumer template refs.
  const templateAppend = '<ng-container #rozie_portalAnchor></ng-container>';

  const fieldDecls: string[] = [];
  fieldDecls.push('private _portalViews = new Set<EmbeddedViewRef<unknown>>();');
  fieldDecls.push(
    `private _portalAnchor = viewChild('rozie_portalAnchor', { read: ViewContainerRef });`,
  );
  for (const slot of portals) {
    // Phase 37: the default portal slot queries the synthetic `defaultSlot` ref
    // (the same ref the non-portal default slot uses) and stores it in
    // `_defaultTpl`; named slots query their bare name into `_<name>Tpl`.
    fieldDecls.push(
      `private ${angularTplField(slot)} = contentChild('${angularTplRefName(slot)}', { read: TemplateRef });`,
    );
  }

  const methodLines = portals.map((slot) => buildSlotMethod(slot, scopeHash)).join('\n');
  const hasReactive = portals.some((s) => s.isReactive === true);
  // Quick 260829-cd4 — the reactive-handle interface is split OUT of
  // closureBlock (a TS `interface` cannot be declared inside a class body)
  // and closureBlock itself is reshaped from `const portals = {...}` into a
  // private class-field declaration `private portals = {...};`.
  const interfaceDecl = hasReactive ? REACTIVE_HANDLE_INTERFACE_ANGULAR : '';
  const closureBlock = `private portals = {\n${methodLines}\n};`;

  // Task 2b E4 — destroy each view in isolation: one fill whose own teardown
  // throws must not stop the others. The error is still reported. The guard
  // covers only the views still in `_portalViews` when this component's
  // DestroyRef callbacks run. The fill views live in `_portalAnchor`, a
  // container Angular owns, so when the component itself is destroyed Angular
  // destroys those views first, in its own view-tree teardown, outside this loop.
  const destroyRegister =
    'this.__rozieDestroyRef.onDestroy(() => {\n' +
    '  for (const view of this._portalViews) {\n' +
    '    try {\n' +
    '      view.destroy();\n' +
    '    } catch (err) {\n' +
    '      console.error(err);\n' +
    '    }\n' +
    '  }\n' +
    '  this._portalViews.clear();\n' +
    '});';

  return {
    hasPortals: true,
    templateAppend,
    fieldDecls,
    closureBlock,
    interfaceDecl,
    destroyRegister,
    needsDestroyRefField: true,
    angularImports: [
      'TemplateRef',
      'ViewContainerRef',
      'EmbeddedViewRef',
      'contentChild',
      'viewChild',
      'inject',
      'DestroyRef',
    ],
  };
}
