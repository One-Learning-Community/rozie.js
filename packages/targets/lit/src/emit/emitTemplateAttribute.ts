/**
 * emitTemplateAttribute — Lit target attribute emission (Plan 06.4-02 Task 1).
 *
 * Per PATTERNS.md emission table:
 *   - `class="static"`               → `class="static"`
 *   - `:class="expr"`                → `class=${expr}`
 *   - `:disabled="cond"` (boolean)   → `?disabled=${cond}`
 *   - `:value="expr"` on form input  → `.value=${expr}`
 *   - `@click="fn"`                  → handled inline in emitTemplate.ts (buildEventParts)
 *
 * Real attribute emission lives inside emitTemplate.ts (per-element walk needs
 * context). This module exposes a typed wrapper for unit tests + external
 * consumers.
 *
 * @experimental — shape may change before v1.0
 */
import * as bt from '@babel/types';
import type { AttributeBinding, IRComponent, ListenerSpreadIR } from '@rozie/core';
import { rewriteTemplateExpression } from '../rewrite/rewriteTemplateExpression.js';
import { kebabize, resolveLitSetterText } from './resolveLitSetterText.js';

/**
 * Test-wrapper context for emitTemplateAttribute. The real emit path
 * (emitTemplate.ts:emitAttribute) threads a richer `_state` channel so it
 * can mark `styleMapUsed` / `rozieSpreadUsed` for the import wiring; the
 * standalone wrapper exposes a minimal version of the same signals so unit
 * tests can observe whether a given attribute would trigger the styleMap
 * import or the `rozieSpread` (Plan 14-05) directive import.
 *
 * Quick-task 260518-e2t (Spike 004 Lit subset); Plan 14-05 adds
 * `rozieSpreadUsed` for the D-02 directive (14-RESEARCH Pattern 4).
 */
export interface EmitTemplateAttributeState {
  styleMapUsed: boolean;
  /**
   * Plan 14-05 / D-02 — set true whenever a `spreadBinding` is emitted via
   * `${rozieSpread(<expr>)}`. The emitLit shell reads this off the
   * `EmitTemplateResult` and conditionally adds
   * `import { rozieSpread } from '@rozie/runtime-lit';` to the shell imports
   * block, mirroring the existing `styleMapUsed` → `lit/directives/style-map.js`
   * plumbing.
   */
  rozieSpreadUsed: boolean;
  /**
   * Plan 15-05 / D-12 — set true whenever a `ListenerSpreadIR` is emitted via
   * `${rozieListeners(<expr>)}` element-position AsyncDirective. The emitLit
   * shell reads this off the `EmitTemplateResult` and conditionally adds
   * `import { rozieListeners } from '@rozie/runtime-lit';` to the shell
   * imports block (mirrors the `rozieSpreadUsed` plumbing).
   */
  rozieListenersUsed: boolean;
  /**
   * Phase 26 (D-06/SPEC-4) — set true whenever an attribute-binding or class
   * interpolation is wrapped in `rozieDisplay(...)`. The real walker in
   * `emitTemplate.ts` registers the import on `opts.runtime` directly; this
   * flag is the observable signal for the standalone unit-test surface.
   */
  rozieDisplayUsed?: boolean;
}

const BOOLEAN_ATTRS = new Set([
  'disabled',
  'checked',
  'readonly',
  'required',
  'autofocus',
  'hidden',
  'open',
  'multiple',
  'selected',
]);

const FORM_INPUT_TAGS = new Set(['input', 'textarea', 'select']);

/**
 * A binding on a NATIVE element that must set the DOM property, not the attribute, because the
 * element stops following the attribute once the user has interacted (or has no attribute at
 * all). Vue sets these as properties:
 *   - `value` / `checked` on input / textarea / select (a clicked checkbox ignores `checked`);
 *   - `selected` on option (the attribute is only the default selection);
 *   - `indeterminate` on input (no such attribute exists);
 *   - `muted` on video / audio (the attribute is only the initial state).
 * Called only for native (`html`) tags; components and custom elements keep their own rules.
 */
/**
 * Static template text — text or an attribute value — as it must be written inside the `html`
 * tagged template literal: a backslash would start an escape, a backtick would end the literal
 * and `${` would open an expression, so those three are escaped and the literal cooks back to
 * the text (data-table 0.11.0 wave; attribute values in fix round 1, F10: `pattern="\d{3}"`
 * rendered `d{3}` and a backtick in `title` broke the module).
 */
export function litTemplateText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
}

/**
 * A static attribute value (or the static part of an interpolated one) inside the template's
 * double-quoted attribute: the template-literal escapes, plus `"` written as `&quot;` — a `"`
 * from a single-quoted source value ended the attribute (fix round 2, G2). Character references
 * stay as written; the browser's HTML parser decodes them, as it does for a bare `&`.
 */
export function litAttrText(text: string): string {
  return litTemplateText(text).replace(/"/g, '&quot;');
}

export function bindsNativeProperty(name: string, tagName: string): boolean {
  if ((name === 'value' || name === 'checked') && FORM_INPUT_TAGS.has(tagName)) return true;
  if (name === 'selected') return tagName === 'option';
  if (name === 'indeterminate') return tagName === 'input';
  // Fix round 1 (F11): `muted` on a media element — the attribute is only the initial state.
  if (name === 'muted') return tagName === 'video' || tagName === 'audio';
  return false;
}

export function emitTemplateAttribute(
  attr: AttributeBinding,
  ir: IRComponent,
  tagName = 'div',
  state?: EmitTemplateAttributeState,
): string {
  if (attr.kind === 'static') {
    return `${attr.name}="${litAttrText(attr.value)}"`;
  }
  // Phase 14 R2 / D-07 / D-02 / Plan 14-05 — the bare-spread `r-bind="<expr>"`
  // form (and the synthesized `$attrs` auto-fallthrough spread). Lit has no
  // native attribute-object spread; D-02 / 14-RESEARCH Pattern 4 specifies a
  // lit-html element-position `rozieSpread` directive shipped from
  // `@rozie/runtime-lit`. Emit `${rozieSpread(<expr>)}` in element position;
  // the directive does cross-render diffing (removes keys dropped between
  // renders, null/false → removeAttribute). The `_state.rozieSpreadUsed` flag
  // tells the emitLit shell to add the `import { rozieSpread } …` line.
  //
  // No key normalization is applied (D-03 is React/Solid-only). HTML attribute
  // names flow through verbatim.
  //
  // AUTO-FALLTHROUGH TARGET (resolves CONTEXT.md A1 for Lit): the synthesized
  // `$attrs` `spreadBinding` from Plan 14-02 lands on the template-root element
  // INSIDE the component's shadow tree (the `<button>` the author wrote),
  // NEVER the host custom element. The emitter places the directive on the
  // inner element it sees in the author's template; the host element receives
  // consumer attributes natively via lit-element's reflection layer.
  if (attr.kind === 'spreadBinding') {
    const expr = rewriteTemplateExpression(attr.expression, ir);
    if (state) state.rozieSpreadUsed = true;
    return `\${rozieSpread(${expr})}`;
  }
  // Phase 07.3 Plan 07.3-08 (TWO-WAY-03) — consumer-side `r-model:propName=`
  // two-way binding. Producer side (createLitControllableProperty +
  // dispatchEvent('<kebab(propName)>-change', { detail })) is already locked
  // by Phase 06.4 (see Modal.lit.ts:155-162); this branch emits the
  // consumer-side pair that wires INTO that contract.
  //
  // Landmine guard (RESEARCH §Landmines): the listener arg MUST be annotated
  // `(e: CustomEvent)` — Lit's default @event arg type is `Event`, which
  // does not expose `.detail`. Untyped `($event)` would emit but fail TS.
  if (attr.kind === 'twoWayBinding') {
    const valueExpr = rewriteTemplateExpression(attr.expression, ir);
    const setterText = resolveLitSetterText(attr.expression, ir);
    const eventName = `${kebabize(attr.name)}-change`;
    return `.${attr.name}=\${${valueExpr}} @${eventName}=\${($event: CustomEvent) => { ${setterText} = $event.detail; }}`;
  }
  if (attr.kind === 'binding') {
    // Quick-task 260518-e2t (Spike 004 Lit subset) — literal-object `:style`
    // lowers through Lit's styleMap directive. Bails to passthrough on
    // spread/method/computed-key props (caller falls through to existing
    // `[object Object]` toString path — known broken, documented gap).
    if (
      attr.name === 'style' &&
      bt.isObjectExpression(attr.expression) &&
      attr.expression.properties.every((p) => bt.isObjectProperty(p) && !p.computed)
    ) {
      const expr = rewriteTemplateExpression(attr.expression, ir);
      if (state) state.styleMapUsed = true;
      return `style=\${styleMap(${expr})}`;
    }
    const expr = rewriteTemplateExpression(attr.expression, ir);
    // Form-input value/checked bind the property, before the boolean-attribute rule (see
    // emitTemplate.ts: a clicked checkbox stops following the `checked` attribute).
    if (bindsNativeProperty(attr.name, tagName)) {
      return `.${attr.name}=\${${expr}}`;
    }
    if (BOOLEAN_ATTRS.has(attr.name)) {
      return `?${attr.name}=\${${expr}}`;
    }
    // Phase 26 (D-06/SPEC-4) — wrap a non-primitive default attribute binding
    // so it renders portable JSON instead of `[object Object]`. Raw otherwise.
    if (attr.wrapForDisplay) {
      if (state) state.rozieDisplayUsed = true;
      return `${attr.name}=\${rozieDisplay(${expr})}`;
    }
    return `${attr.name}=\${${expr}}`;
  }
  if (attr.kind === 'interpolated') {
    const parts = attr.segments.map((seg) => {
      if (seg.kind === 'static') return litAttrText(seg.text);
      const code = rewriteTemplateExpression(seg.expression, ir);
      // Phase 26 (D-06/SPEC-4) — wrap a non-primitive interpolated segment.
      if (seg.wrapForDisplay) {
        if (state) state.rozieDisplayUsed = true;
        return `\${rozieDisplay(${code})}`;
      }
      return `\${${code}}`;
    });
    return `${attr.name}="${parts.join('')}"`;
  }
  return '';
}

/**
 * Plan 15-05 / D-12 — emit a single dynamic `ListenerSpreadIR` for Lit as a
 * `${rozieListeners(<expr>)}` element-position AsyncDirective binding. The
 * directive owns the per-Element WeakMap diff (cross-render add/remove/
 * replace), the FORBIDDEN_KEYS prototype-pollution skip (T-15-V5-03), AND
 * the `disconnected()` cleanup that prevents listener leaks across element
 * disposal (T-15-V5-04 — the load-bearing reason `rozieListeners` extends
 * `AsyncDirective` instead of regular `Directive`; Pitfall 7 / A2 LOCKED).
 *
 * The LITERAL path is NOT routed through this helper — literal-key spreads
 * are decomposed into synthetic `Listener` entries spliced into the events
 * list (so modifier-bearing keys like `'click.stop'` reuse Lit's existing
 * `emitTemplateEvent.ts`/`buildEventParts` modifier-pipeline emit; the per-
 * element walker's same-event grouping handles R6 collision merge
 * automatically). The real emit chokepoint lives in `emitTemplate.ts`'s
 * `emitElementOpenTag` — this wrapper is the unit-test surface (Phase 14
 * Pitfall 6 — the standalone wrapper is the test decoy; the real walker is
 * in emitTemplate.ts).
 *
 * D-19 bare `$listeners`: the bare Identifier passes through
 * `rewriteTemplateExpression` unchanged (registered in STABLE_IDENTIFIERS)
 * and resolves to `undefined` at runtime; the directive's `obj ?? {}`
 * coercion makes that a clean no-op. The directive still runs because Lit
 * has no native object-form listener directive — the AsyncDirective IS the
 * lowering for ALL dynamic shapes including bare `$listeners`.
 */
export function emitListenerSpread(
  spread: ListenerSpreadIR,
  ir: IRComponent,
  state?: EmitTemplateAttributeState,
): string {
  const expr = rewriteTemplateExpression(spread.expression, ir);
  if (state) state.rozieListenersUsed = true;
  return `\${rozieListeners(${expr})}`;
}
