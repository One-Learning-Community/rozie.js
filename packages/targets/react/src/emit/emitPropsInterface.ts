/**
 * emitPropsInterface — Plan 04-02 Task 2.
 *
 * Emits `interface FooProps { ... }` inline above the function declaration.
 * REACT-T-07 — Phase 4 v1 ships inline interfaces; consumer-side tsc reads
 * them as the source-of-truth for prop types. Phase 6 (TYPES-01) emits
 * separate .d.ts via dts-buddy.
 *
 * Model:true props synthesize 3 fields per D-31/D-56 React analog, all keyed
 * to the model name (shown here for a model prop named `value`):
 *   - `value?: T`         (controlled-input current value)
 *   - `defaultValue?: T`  (uncontrolled-mode initial value — `default${Pascal}`)
 *   - `onValueChange?: (value: T) => void`  (parent notification)
 *
 * Slot decls produce render-prop signatures (`renderX?: (ctx: XCtx) => ReactNode`)
 * — the slot fields come from emitSlotDecl (Plan 04-03).
 *
 * Each entry in ir.emits synthesizes an additional optional field on the
 * interface: `on<PascalCase>?: <handler type>` from core `renderEmitHandlerType`
 * — `(payload: P) => void` / `() => void` when `<emits>` declares the event,
 * `(...args: any[]) => void` otherwise (typed public surface P1).
 *
 * @experimental — shape may change before v1.0
 */
import * as t from '@babel/types';
import type { IRComponent, PropTypeAnnotation } from '@rozie/core';
import { buildPropJsdoc, renderEmitHandlerType, renderPropStaticType, renderHtmlAttrsExtends, renderRemovedMemberFields } from '@rozie/core';
import { buildSlotsRecordType } from './refineSlotTypes.js';
import { propsInterfaceName } from '../../../../core/src/codegen/generatedTypeNames.js';

/**
 * Render a PropTypeAnnotation as a TypeScript type string.
 *
 *   - { kind: 'identifier', name: 'Number' }   → 'number'
 *   - { kind: 'identifier', name: 'String' }   → 'string'
 *   - { kind: 'identifier', name: 'Boolean' }  → 'boolean'
 *   - { kind: 'identifier', name: 'Array' }    → 'any[]'
 *   - { kind: 'identifier', name: 'Object' }   → 'Record<string, any>'
 *   - { kind: 'identifier', name: 'Function' } → '(...args: any[]) => any'
 *   - { kind: 'union', members }               → join with ' | '
 *   - { kind: 'literal', value }               → 'string'/'number'/etc.
 *
 * 2026-05-18 — `Array → any[]` (not `unknown[]`) and `Object → Record<string, any>`
 * (not `Record<string, unknown>`) to permit consumer-side property access without
 * forcing the author to type each rozie `<props>` element-by-element. Mirrors the
 * Solid+Lit emit fix (commit 536575a). The gate is the React-emit tsc gate at
 * tests/react-typecheck/; with `unknown` the gate fires TS18046 on every
 * `items.filter(i => !i.done)` shape and TS2339 on every `node.label` lookup.
 * `(...args: any[]) => any` for Function lets bare `@click="$props.onClose"`
 * call shapes type-check; the alternative is per-call-site casts which would
 * leak into emit at every template event.
 */
function renderType(ann: PropTypeAnnotation): string {
  if (ann.kind === 'identifier') {
    switch (ann.name) {
      case 'Number':
        return 'number';
      case 'String':
        return 'string';
      case 'Boolean':
        return 'boolean';
      case 'Array':
        return 'any[]';
      case 'Object':
        return 'Record<string, any>';
      case 'Function':
        return '(...args: any[]) => any';
      default:
        return ann.name;
    }
  }
  if (ann.kind === 'union') {
    // A function-type member MUST be parenthesized inside a union — `string | (...) => x`
    // is ambiguous/invalid TS (the arrow binds the whole union); `string | ((...) => x)` is
    // correct. Only function members need wrapping.
    return ann.members
      .map((m) => {
        const r = renderType(m);
        const isFn =
          (m.kind === 'identifier' && m.name === 'Function') ||
          (m.kind === 'literal' && m.value === 'function');
        return isFn ? `(${r})` : r;
      })
      .join(' | ');
  }
  if (ann.kind === 'literal') {
    if (ann.value === 'array') return 'any[]';
    if (ann.value === 'object') return 'Record<string, any>';
    if (ann.value === 'function') return '(...args: any[]) => any';
    return ann.value;
  }
  return 'unknown';
}

/** Capitalize first letter. */
function capitalize(name: string): string {
  if (name.length === 0) return name;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * PascalCase from hyphenated/snake_case event name.
 *
 * Exported (Quick 260802-v1v seam 1) so `emitScript.ts`'s destructure skip
 * list can derive the SAME `on<Pascal>` handler names this file uses to
 * declare the props-interface fields, instead of re-deriving independently
 * — re-derivation is how the two sides would silently drift on a kebab
 * emit name (`my-event` → `onMyEvent` here vs a differently-cased
 * destructure key there).
 */
export function toPascalCase(eventName: string): string {
  const parts = eventName.split(/[-_]/).filter(Boolean);
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('');
}

export function emitPropsInterface(ir: IRComponent, slotPropFields?: string[]): string {
  const fields: string[] = [];

  // Props (split by isModel).
  // 260521-oao — `p.required` is the SOLE optionality determinant: a
  // `required: true` prop emits a non-optional contract (`name: T`), every
  // other prop keeps the optional `name?: T` form. The model `default`/
  // `on…Change` companion fields STAY optional regardless of `required`.
  for (const p of ir.props) {
    let tsType = renderPropStaticType(p, renderType);
    // Phase 16 R1 — when the prop declares `default: null`, widen the
    // interface field type with `| null` so all consumers (including
    // sub-component composition where one Rozie component passes its
    // null-defaulted prop into another Rozie component's slot) see the
    // accurate type contract. Without this, downstream `<Card onClose={
    // props.onClose} />` invocations fail TS2322 because `Card.onClose`
    // is typed `((...args:any[]) => any) | undefined` but the parent's
    // merged props now expose it as `... | null`.
    if (p.defaultValue !== null && t.isNullLiteral(p.defaultValue)) {
      tsType = `(${tsType}) | null`;
    }
    const opt = p.required ? '' : '?';
    // Phase 58 (SC-2/SC-3) — leading per-prop JSDoc from the shared builder,
    // gated on `p.docs` (returns '' for a docless prop → byte-identical, SC-5).
    // Strip the trailing newline because each member is a separate `fields`
    // entry joined by '\n'.
    const jsdoc = buildPropJsdoc(p, 'react', '  ');
    if (p.isModel) {
      // 3-field synthesis per D-31/D-56 React analog. All three are keyed to
      // the model name — `default${Pascal}` matches emitTypes.ts's `.d.ts`
      // emission (and Radix's `defaultOpen`/`defaultChecked` convention).
      if (jsdoc) fields.push(jsdoc.replace(/\n$/, ''));
      fields.push(`  ${p.name}${opt}: ${tsType};`);
      fields.push(`  default${capitalize(p.name)}?: ${tsType};`);
      fields.push(`  on${capitalize(p.name)}Change?: (${p.name}: ${tsType}) => void;`);
    } else {
      if (jsdoc) fields.push(jsdoc.replace(/\n$/, ''));
      fields.push(`  ${p.name}${opt}: ${tsType};`);
    }
  }

  // Emits → optional `on<EventPascal>` props, typed by the shared core
  // `renderEmitHandlerType`: the authored `<emits>` payload when declared,
  // else `(...args: any[]) => void` (`any[]`, not `unknown[]`, so consumer-side
  // TS accepts handlers written with a concrete parameter type).
  for (const e of ir.emits) {
    const eventPascal = toPascalCase(e);
    if (eventPascal.length === 0) continue;
    fields.push(
      `  on${eventPascal}?: ${renderEmitHandlerType(ir.emitDecls?.find((d) => d.name === e))};`,
    );
  }

  // Quick 261002-ekf (F8) — removed-member tombstones: `onChange?: never` /
  // `oldName?: never` under `@deprecated <msg>`, so a removed member is
  // rejected with the author's note instead of falling into the native attrs
  // passthrough (it is also listed in the `Omit<…>` below). [] ⇒ byte-identical.
  fields.push(
    ...renderRemovedMemberFields(
      ir,
      (e) => (toPascalCase(e).length === 0 ? '' : `on${toPascalCase(e)}`),
      fields,
    ),
  );

  // Slots — Plan 04-03 fills slotPropFields via emitSlotDecl(ir).
  // Backward-compat fallback: if no slotPropFields passed, fall through to the
  // Plan 04-02 union stub.
  if (slotPropFields !== undefined) {
    for (const line of slotPropFields) {
      fields.push(line);
    }
  } else {
    for (const s of ir.slots) {
      if (s.name === '') {
        // default slot → children
        fields.push(
          `  children?: import('react').ReactNode | ((ctx: unknown) => import('react').ReactNode);`,
        );
      } else {
        fields.push(`  render${capitalize(s.name)}?: (ctx: unknown) => import('react').ReactNode;`);
      }
    }
  }

  // Phase 07.3.2 — accept consumer-side dynamic-name slots map (D-SV-16
  // cross-target port of Svelte commit 6060408); merged into named
  // render-prop fields at each invocation site in emitSlotInvocation.ts.
  // The consumer-side emitter (emitSlotFiller.ts:140 emitDynamicSlotsProp)
  // emits `slots={{ [expr]: (ctx) => (<>...</>) }}` for `<template #[dynamic]>`
  // fills; without this field the producer Props interface silently rejects
  // the consumer's dynamic-name projection. Gated on `ir.slots.length > 0`
  // so non-slotted components (Counter, SearchInput) stay byte-equivalent
  // per D-05.
  //
  // Phase 07.3.2 Plan 07 (CR-01 fix) — value type is `() =>` (zero args)
  // matching the no-params named-slot invocation form at
  // emitSlotInvocation.ts:302. Earlier Plan 01 wrote `(ctx: any) =>` (one
  // arg) but Plan 04's `?.()` call site invokes with zero args — the
  // mismatch crashes consumers who destructure ctx (`(ctx) => ctx.x`
  // throws `TypeError: Cannot read properties of undefined`). Aligning the
  // declared type with the actual call site closes the contract gap
  // surfaced by REVIEW.md CR-01.
  if (ir.slots.length > 0) {
    // Phase 79 Plan 12 (R6) — the generic Record degrades to a family-aware
    // object type when the component declares any dynamic-name slot; a
    // component with none stays on the EXACT pre-Plan-12 generic Record text.
    fields.push(`  slots?: ${buildSlotsRecordType(ir.slots, "import('react').ReactNode")};`);
  }

  // Typed public surface phase 3 (spec §5) — when attribute auto-fallthrough
  // fires, the consumer's undeclared attrs land on the root at runtime; extend
  // that root's React attribute type so the public contract matches (own
  // members omitted, so they win on a collision). '' ⇒ byte-identical.
  const htmlAttrsExtends = renderHtmlAttrsExtends(ir, 'react', fields);

  if (fields.length === 0) {
    return `interface ${propsInterfaceName(ir.name)}${htmlAttrsExtends} {}`;
  }

  return `interface ${propsInterfaceName(ir.name)}${htmlAttrsExtends} {\n${fields.join('\n')}\n}`;
}
