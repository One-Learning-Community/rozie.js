/**
 * litEventMap — typed public surface P1 (Lit). The ONE place the Lit target
 * derives its typed-event surface from `ir.emitDecls`, shared by the compiled
 * module (emitLit / emitScript / the two `$emit` dispatch lowerings) and the
 * `.d.rozie.ts` sidecar (emitTypes), so the two cannot drift:
 *
 *   - `declaredPayloadType(ir, name)` — the authored payload for a dispatch's
 *     `new CustomEvent<P>(…)` type argument (type-only).
 *   - `renderLitEventMap(ir)` — `export interface Rozie<Name>EventMap extends
 *     Omit<HTMLElementEventMap, '<declared keys>'> { '<kebab>': CustomEvent<P>;
 *     … }` at module scope. Keys use the SAME `kebabize` the dispatch uses. The
 *     `Omit` makes any DOM-name collision (`select`, `click`, `toggle`, …) a
 *     replacement rather than an incompatible override (no TS2430). Every
 *     `model: true` prop also contributes its `<kebab-prop>-change` event (the
 *     name the controllable-property runtime dispatches), typed with the prop's
 *     own static type (`litStaticType`: the authored `tsType` when present,
 *     widened with `| null` for a `null` initializer exactly like the field and
 *     accessor) — the two-way model's change event is part of the typed
 *     surface too (release-0.8.0 audit B6: Popover's only change signal).
 *   - `renderLitListenerOverloads(ir, mode)` — typed `addEventListener` /
 *     `removeEventListener` overloads. `'class'` appends an implementation that
 *     is a behaviour-identical `super` pass-through (the single allowed
 *     runtime-visible addition); `'declare'` is declaration-only (sidecar).
 *
 * The map and overloads are emitted only when the component has a typed event
 * surface: it declares `<emits>`, or has a model prop with an authored
 * `tsType`. Every helper returns `''` / `null` otherwise, so such a component
 * stays byte-identical.
 *
 * @experimental — added in typed-surface P1
 */
import * as t from '@babel/types';
import type { IRComponent } from '@rozie/core';
import { indentContinuation, printTSType } from '@rozie/core';
import { kebabize } from './resolveLitSetterText.js';
import { toKebabCase } from './emitDecorator.js';
import { litStaticType } from './emitScript.js';
import { litEventMapName as coreLitEventMapName } from '../../../../core/src/codegen/generatedTypeNames.js';

/** `Rozie<Name>EventMap` — the exported event-map interface name. */
export function litEventMapName(ir: IRComponent): string {
  return coreLitEventMapName(ir.name);
}

/**
 * The declared payload type for `$emit('<name>', …)`, cloned for placement as
 * `new CustomEvent<P>(…)`'s type argument; `null` when there is no `<emits>`
 * block, the event is undeclared, or it declares no payload.
 */
export function declaredPayloadType(ir: IRComponent, name: string): t.TSType | null {
  if (ir.emitDecls == null) return null;
  const decl = ir.emitDecls.find((d) => d.name === name);
  return decl?.payload ? t.cloneNode(decl.payload, true) : null;
}

/** `new CustomEvent<P>(…)` — attach the declared payload (type-only). */
export function typeCustomEventDispatch(
  ir: IRComponent,
  name: string,
  newExpr: t.NewExpression,
): void {
  const payload = declaredPayloadType(ir, name);
  if (payload !== null) newExpr.typeParameters = t.tsTypeParameterInstantiation([payload]);
}

/**
 * Whether the component has a typed event surface: it declares `<emits>`, or has
 * a model prop with an authored `tsType` (whose `<prop>-change` detail type is
 * worth typing). A component with neither stays byte-identical (no map).
 */
function hasTypedEventSurface(ir: IRComponent): boolean {
  return ir.emitDecls != null || ir.props.some((p) => p.isModel && p.tsType != null);
}

/** The module-scope event-map interface; `''` without `<emits>` or a tsType model prop. */
export function renderLitEventMap(ir: IRComponent): string {
  if (!hasTypedEventSurface(ir)) return '';
  const emitDecls = ir.emitDecls ?? [];
  const keys = emitDecls.map((d) => `'${kebabize(d.name)}'`);
  const members = emitDecls.map((d, i) => {
    const payload = d.payload ? indentContinuation(printTSType(d.payload)) : 'undefined';
    return `  ${keys[i]}: CustomEvent<${payload}>;`;
  });
  // Model change events — same name as emitScript's controllable property
  // (`${toKebabCase(prop.name)}-change`). A declared emit of the same name wins.
  for (const p of ir.props) {
    if (!p.isModel) continue;
    const key = `'${toKebabCase(p.name)}-change'`;
    if (keys.includes(key)) continue;
    keys.push(key);
    members.push(`  ${key}: CustomEvent<${litStaticType(p)}>;`);
  }
  // `Omit` the declared keys first: a declared name that collides with a DOM
  // event whose map type is NOT plain `Event` (`click` → PointerEvent, `focus`
  // → FocusEvent, `toggle` → ToggleEvent, …) would otherwise be an incompatible
  // override (TS2430). Every other DOM event stays inherited.
  return `export interface ${litEventMapName(ir)} extends Omit<HTMLElementEventMap, ${keys.length > 0 ? keys.join(' | ') : 'never'}> {\n${members.join('\n')}\n}`;
}

/**
 * Typed listener overloads, 2-space indented for a class body; `''` without a
 * typed event surface (`<emits>` or a tsType model prop). `mode: 'class'` adds the `super` pass-through implementations.
 */
export function renderLitListenerOverloads(ir: IRComponent, mode: 'class' | 'declare'): string {
  if (!hasTypedEventSurface(ir)) return '';
  const map = litEventMapName(ir);
  const cls = ir.name;
  const opts = (kind: 'Add' | '') => `options?: boolean | ${kind}EventListenerOptions`;
  const lines: string[] = [];
  for (const [method, kind] of [
    ['addEventListener', 'Add'],
    ['removeEventListener', ''],
  ] as const) {
    const plain = `${method}(type: string, listener: EventListenerOrEventListenerObject, ${opts(kind)}): void`;
    lines.push(
      `  ${method}<K extends keyof ${map}>(type: K, listener: (this: ${cls}, ev: ${map}[K]) => any, ${opts(kind)}): void;`,
    );
    lines.push(`  ${plain};`);
    if (mode === 'class') {
      lines.push(`  ${plain} {\n    super.${method}(type, listener, options);\n  }`);
    }
  }
  return lines.join('\n');
}
