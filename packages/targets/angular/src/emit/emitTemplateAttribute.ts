/**
 * emitTemplateAttribute — Phase 5 Plan 05-04a Task 2.
 *
 * Renders an element's AttributeBinding[] as Angular-template attribute strings.
 *
 * Three AttributeBinding kinds:
 *   - 'static'       — `class="counter"` (HTML-escape value)
 *   - 'binding'      — `[prop]="expr"` (Angular property binding)
 *   - 'interpolated' — segments[]; emit as Angular template-literal binding:
 *                      `[class]="\`card card--${variant()}\`"`
 *
 * Special-case attribute names:
 *   - `r-model` on form input  → `[(ngModel)]="formData().x"` (FormsModule
 *     wired by emitDecorator).
 *   - `ref="name"`             → `#name` (Angular template-ref variable).
 *   - `r-html="expr"`          → emitted as `[innerHTML]="expr"` and ROZ721
 *     when the same element has children. Filtered from regular attribute
 *     emission by emitTemplateNode.
 *
 * @experimental — shape may change before v1.0
 */
import * as t from '@babel/types';
import type { AttributeBinding, IRComponent, ListenerSpreadIR } from '@rozie/core';
// command-palette-portal-overlay phase — `rewriteListenerExpression` is the
// SCRIPT-context sibling of `rewriteTemplateExpression` (mirrors emitKeynav.ts's
// identical split): a `r-portal` container expression is spliced into an
// `effect()` FIELD-INITIALIZER callback body, not a template binding, so a bare
// user-declared script function reference (e.g. `resolveTo` in
// `resolveTo($props.to)`) needs an EXPLICIT `this.` prefix — Angular's
// template-scope implicit-`this` resolution does not apply outside a template
// string. `rewriteTemplateExpression`'s `prefixThis` option only prefixes
// KNOWN sigil-derived categories (props/data/refs/computed); it does NOT know
// about arbitrary user-declared script functions, which is exactly what
// `classMembers` + `rewriteListenerExpression`'s Identifier visitor solves.
import { decodeAttributeValue } from '../../../../core/src/emit/jsxBoundaryWhitespace.js';
import { rewriteListenerExpression } from '../rewrite/rewriteListenerExpression.js';
import {
  hoistTemplateDoubleReadAccessor,
  rewriteTemplateExpression,
} from '../rewrite/rewriteTemplateExpression.js';
import type { AngularScriptInjection } from './emitTemplateEvent.js';

export interface EmitAttrCtx {
  ir: IRComponent;
  collisionRenames?: ReadonlyMap<string, string> | undefined;
  /** Loop-local bindings in scope (e.g., `item` from r-for). */
  loopBindings?: ReadonlySet<string> | undefined;
  /**
   * Phase 06.2 — element's tagKind. When 'component' or 'self', kebab-case
   * binding names are camelCased before emit (Angular component properties
   * are camelCase by convention, and Angular rejects `on-` prefix bindings
   * with NG0306 for security). HTML elements keep kebab-case; dynamic
   * `aria-*` / `data-*` are additionally routed through Angular's
   * `[attr.NAME]` form by `resolveBindingName` — a plain `[aria-label]`
   * property binding is a silent no-op (no scalar DOM property exists).
   */
  elementTagKind?: 'html' | 'component' | 'self';
  /**
   * Release-0.8.0 — the composed callee's declared prop names
   * (`TemplateElementIR.producerProps`). A STATIC kebab attribute on a
   * component tag is renamed to the declared camelCase input it spells
   * (`id-base="x"` → `idBase="x"`); Angular binds a static attribute to an
   * input only under the input's exact name. Same declaration-gated rule as
   * react/svelte/solid `resolveDeclaredProp`; no match → verbatim, so a
   * passthrough `data-*` / `aria-*` attribute stays a plain host attribute.
   */
  producerProps?: readonly string[] | undefined;
  /**
   * Quick task 260520-w18 follow-up — class-body field injections collected
   * during attribute emission. When a template attribute expression reads the
   * SAME `$props.X` / `$data.X` accessor 2+ times in a guard-and-use shape,
   * a single-read getter member is synthesised here and the attribute binds to
   * it instead — Angular `strictTemplates` cannot narrow a signal-call result
   * across two independent `X()` calls. emitTemplateNode threads its own
   * `scriptInjections` array + `injectionCounter` through so the synthesised
   * getter lands in the class body via emitAngular's class-body composer.
   * Synthesised member names are disambiguated against the names already in
   * this array, so no separate counter is needed.
   */
  scriptInjections?: AngularScriptInjection[] | undefined;
  /**
   * Plan 14-05 / D-01 — per-component counter for the `rozieSpread_<N>`
   * template-ref / `__rozieSpread_<N>_effect` field-decl pair synthesised on
   * every `spreadBinding`. The same counter is shared with `emitTemplateEvent`
   * so suffixes never collide. emitTemplateNode threads its own counter
   * through this channel; absent → the spreadBinding arm allocates fresh
   * names with `0` as the start.
   */
  injectionCounter?: { next: number } | undefined;
  /**
   * Plan 14-05 — set to `true` by the `spreadBinding` arm when at least one
   * `r-bind`/`$attrs` spread was lowered to the `effect()` + `Renderer2`
   * `applyAttrs` path. emitAngular reads this off `EmitTemplateResult` and
   * conditionally adds `inject`/`Renderer2`/`ElementRef`/`effect`/`viewChild`
   * to the `@angular/core` import line (the same pattern `hasDynamicSlotFiller`
   * uses to add `ViewChild`/`TemplateRef`/`NgTemplateOutlet`).
   */
  hasSpreadBinding?: { value: boolean } | undefined;
  /**
   * Plan 15-05 / D-13 — set to `true` by the listener-spread arm when at
   * least one dynamic `ListenerSpreadIR` was lowered to the per-element
   * `effect()` + `Renderer2.listen()` inline body. emitAngular reads this
   * off `EmitTemplateResult` and conditionally adds `inject`/`Renderer2`/
   * `ElementRef`/`effect`/`viewChild`/`DestroyRef` to the `@angular/core`
   * import line (same pattern as `hasSpreadBinding`). Overlaps with
   * `hasSpreadBinding` — emitAngular dedups imports via the collector's
   * Set semantics.
   */
  hasListenerSpread?: { value: boolean } | undefined;
  /**
   * Phase 26 (SPEC-4, D-06/D-07) — set to `true` by the attribute-binding /
   * class-interpolation arms when a `wrapForDisplay`-flagged value is wrapped
   * in `rozieDisplay(...)`. emitAngular reads this off `EmitTemplateResult`
   * (unioned with the text-position flag) to gate the inlined module-scope
   * `function __rozieDisplay` + delegating class method `rozieDisplay`. Same
   * boxed-flag plumbing as `hasSpreadBinding`.
   */
  hasDisplayWrap?: { value: boolean } | undefined;
  /**
   * Plan 15-05 / Phase 13 coordination — set to `true` by the listener-spread
   * arm when the emitted dynamic-Renderer2 effect() needs to register a
   * `__rozieDestroyRef.onDestroy(...)` cleanup. emitScript reads this and
   * unions it into `lifecycleNeedsDestroyRefField` so the
   * `private __rozieDestroyRef = inject(DestroyRef);` field is hoisted
   * EXACTLY ONCE per component regardless of how many lifecycle / portal /
   * listener-spread sources signal the need.
   */
  needsDestroyRefField?: { value: boolean } | undefined;
  /**
   * Phase 23 — Task 2 disabled OR-merge gate. The single CVA model prop name (or
   * null) + whether a `disabled` prop is declared. Threaded into every bound-attr
   * `rewriteTemplateExpression` call so `:disabled="$props.disabled"` merges with
   * `this.__rozieCvaDisabled()`.
   */
  cvaModelProp?: string | null | undefined;
  cvaMergeDisabled?: boolean | undefined;
  /**
   * SN-1 parity (add-on G) — component-state paths asserted non-null by an
   * enclosing `@if` (see `EmitNodeCtx.nonNullReads`). Threaded into every
   * bound-attribute `rewriteTemplateExpression` call; the hoisted double-read
   * getter path keeps its own local narrowing and does not take it.
   */
  nonNullReads?: ReadonlySet<string> | undefined;
  /**
   * command-palette-portal-overlay phase — class members from rewriteScript
   * (includes user method names). Threaded ONLY into `emitPortalDirective`'s
   * `rewriteListenerExpression` call (SCRIPT context) so a bare user-function
   * reference inside an `r-portal` container expression gets the `this.`
   * prefix a class-field-initializer `effect()` body requires. Optional/
   * back-compat — `emitSpreadBinding`/`emitListenerSpread` do NOT consume
   * this field (a pre-existing, narrower gap in those two paths, out of
   * scope for this phase).
   */
  classMembers?: ReadonlySet<string> | undefined;
}

/**
 * Convert kebab-case to camelCase for component property bindings.
 * `on-close` → `onClose`. `aria-label` and `data-*` are NEVER passed to this
 * helper because callers gate on tagKind: 'component'|'self'. HTML element
 * bindings keep kebab-case.
 */
function kebabToCamel(name: string): string {
  if (!name.includes('-')) return name;
  return name.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

/**
 * A decoded static value as a double-quoted Angular template attribute value: `&`, `"` and a line
 * break written as character references. The source value is decoded first (HTML attribute rules,
 * core `decodeAttributeValue`), because Angular's decoder is not HTML's: it rejects a bare `&`
 * before a name and `;` (`AT&T; Verizon`), an unknown name (`&foo;`), `&Amp;` and a numeric
 * reference with no `;` (`&#65`), and reads `&#0;` as U+0000 (fix round 3, R2). A line break as
 * `&#10;` stays out of reach of the template's re-indent.
 */
function escapeAttrValue(decoded: string): string {
  return decoded.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/\r?\n/g, '&#10;');
}

/**
 * A string as an Angular expression string literal that no HTML or Angular syntax can reach:
 * every character but letters, digits, space and plain punctuation is written as a `\uXXXX`
 * escape (Angular's lexer reads them), so the literal holds no `{`, `&`, quote or backslash.
 */
export function angularStringLiteral(s: string): string {
  return `'${s.replace(/[^A-Za-z0-9 _.,:;!?()-]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)}'`;
}

/**
 * One static attribute value, decoded. Angular interpolates a `{{ }}` it finds in an attribute
 * value after decoding, so a value that decodes to one (`title="&#123;&#123; x &#125;&#125;"`)
 * would become a live binding; only then is it written as a binding to a string literal, which
 * Angular cannot interpolate (fix round 3, R3). `bindName` is the binding target to use then.
 */
function staticAttr(name: string, bindName: string, value: string): string {
  const decoded = decodeAttributeValue(value);
  if (decoded.includes('{{')) return `[${bindName}]="${angularStringLiteral(decoded)}"`;
  return `${name}="${escapeAttrValue(decoded)}"`;
}

/**
 * HTML attributes whose dynamic Angular binding name differs from the
 * lowercased HTML attribute name. Angular `[name]="expr"` is a DOM-PROPERTY
 * binding: `[colspan]` assigns a no-op `el['colspan']` expando — the real
 * `colSpan` property and `colspan` attribute stay at their default, so the
 * binding silently does nothing (the table cell never spans). The DOM
 * property is camelCased; emit that.
 *
 * This is the FULL set of current-spec, non-deprecated HTML attributes with a
 * simple camelCase casing mismatch — table layout, form controls, media /
 * embedding, microdata, etc. We list them all rather than only the ones an
 * example happens to exercise: a missing entry is a silent no-op footgun that
 * surfaces only at runtime, with no compile error to catch it.
 *
 * Every value is a VERIFIED standard DOM-property name — NOT a React-JSX
 * alias. React's attribute map cannot be copied wholesale: React's `srcSet` /
 * `spellCheck` / `autoComplete` are React-isms whose real DOM properties are
 * lowercase (`srcset` / `spellcheck` / `autocomplete`), so a blind copy would
 * emit NEW silent no-ops. Attributes already lowercase as DOM properties
 * (`srcset`, `spellcheck`, `autocomplete`, `autofocus`, `hreflang`, `enctype`,
 * …) are correctly absent — `[srcset]` works as-is.
 *
 * DELIBERATELY EXCLUDED:
 *   - `aria-*` / `data-*`: attribute-only (no scalar DOM property), so a
 *     dynamic `:aria-label` / `:data-x` needs Angular's `[attr.aria-label]`
 *     form — a property-vs-attribute decision, not a casing remap. Handled
 *     separately in `resolveBindingName` (which prefixes `attr.`), NOT via
 *     this casing map.
 *   - Deprecated/obsolete attrs (`cellpadding`, `frameborder`, `bgcolor`,
 *     `valign`, `marginwidth`, …) — out of scope for modern target frameworks.
 *   - `popovertarget` — reflects to an *element* reference, not a string;
 *     not a simple casing remap.
 *
 * STATIC attributes are unaffected — `colspan="3"` emits as a plain HTML
 * attribute, which the browser reflects onto `colSpan` natively. Property
 * binding (not `[attr.]`) is also why this map is correct for the boolean
 * members (`readonly`, `ismap`, `nomodule`, `novalidate`, `formnovalidate`,
 * `playsinline`, `allowfullscreen`, `itemscope`): `[attr.readonly]="false"`
 * leaves `readonly="false"` present (still readonly), whereas `[readOnly]=
 * "false"` correctly clears it.
 */
const HTML_ATTR_CASING: Readonly<Record<string, string>> = {
  // Table layout
  colspan: 'colSpan',
  rowspan: 'rowSpan',
  // Global / accessibility
  tabindex: 'tabIndex',
  contenteditable: 'contentEditable',
  accesskey: 'accessKey',
  inputmode: 'inputMode',
  enterkeyhint: 'enterKeyHint',
  // Form controls
  readonly: 'readOnly',
  maxlength: 'maxLength',
  minlength: 'minLength',
  for: 'htmlFor',
  novalidate: 'noValidate',
  formaction: 'formAction',
  formenctype: 'formEnctype',
  formmethod: 'formMethod',
  formnovalidate: 'formNoValidate',
  formtarget: 'formTarget',
  acceptcharset: 'acceptCharset',
  dirname: 'dirName',
  // Media / embedding
  crossorigin: 'crossOrigin',
  referrerpolicy: 'referrerPolicy',
  fetchpriority: 'fetchPriority',
  usemap: 'useMap',
  ismap: 'isMap',
  playsinline: 'playsInline',
  allowfullscreen: 'allowFullscreen',
  nomodule: 'noModule',
  // Time
  datetime: 'dateTime',
  // Microdata
  itemid: 'itemId',
  itemprop: 'itemProp',
  itemref: 'itemRef',
  itemscope: 'itemScope',
  itemtype: 'itemType',
};

/**
 * Resolve the Angular binding name for an attribute bound on the current
 * element. Component/self tags camelCase kebab names (Angular `@Input`
 * convention). HTML elements keep the name verbatim EXCEPT casing-mismatched
 * DOM-property attributes (see HTML_ATTR_CASING), which must bind to the
 * camelCase property or the binding is a silent no-op.
 */
function resolveBindingName(name: string, ctx: EmitAttrCtx): string {
  if (isComponentTag(ctx)) return kebabToCamel(name);
  // `aria-*` / `data-*` have no scalar DOM property — Angular's default
  // `[name]` is a DOM-PROPERTY binding, so `[aria-label]="x"` assigns a no-op
  // `el['aria-label']` expando and the real attribute is never set. The
  // attribute-binding form `[attr.aria-label]="x"` sets it correctly. Every
  // `binding` / `interpolated` emit path wraps this return value as
  // `[<name>]="…"`, so returning `attr.aria-label` here yields a valid
  // `[attr.aria-label]` target. (STATIC `aria-`/`data-` attributes bypass this
  // — they emit as plain HTML attributes via the `attr.kind === 'static'`
  // branch — and component tags never reach this line.)
  if (name.startsWith('aria-') || name.startsWith('data-')) {
    return `attr.${name}`;
  }
  return HTML_ATTR_CASING[name] ?? name;
}

/** Render interpolated segments as the inside of a JS template literal. */
function renderInterpolatedTemplateLiteral(
  segments: Array<
    | { kind: 'static'; text: string }
    | { kind: 'binding'; expression: t.Expression; deps: unknown; wrapForDisplay?: boolean }
  >,
  ctx: EmitAttrCtx,
): string {
  let out = '';
  for (const seg of segments) {
    if (seg.kind === 'static') {
      // The static part is HTML: decode it (attribute rules), escape it for the JS template
      // literal (backslash, backtick, `${`), then escape `&` and `"` for the double-quoted
      // attribute, which Angular decodes before it reads the expression; a line break last, as
      // `&#10;`, out of reach of the re-indent (B11). In any other order a reference became JS
      // syntax: `&#96;` ended the literal, `&#36;{x}` evaluated `x`, `&#92;` escaped the next
      // character (fix round 3, R5).
      out += escapeAttrValue(
        decodeAttributeValue(seg.text).replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${'),
      );
    } else {
      const code = rewriteTemplateExpression(seg.expression, ctx.ir, {
        collisionRenames: ctx.collisionRenames,
        loopBindings: ctx.loopBindings,
        cvaModelProp: ctx.cvaModelProp,
        cvaMergeDisabled: ctx.cvaMergeDisabled,
        nonNullReads: ctx.nonNullReads,
      });
      // Phase 26 (SPEC-4) — a multi-segment interpolated attribute
      // (`class="card--{{ $data.x }}"`) ALWAYS renders as attribute text (it is
      // a string-concat template literal), so the position-aware exemptions do
      // not apply — wrap purely on the IR gate. Calls the synthesized class
      // method `rozieDisplay` (Task 2) and flips the gate flag.
      if (seg.wrapForDisplay) {
        if (ctx.hasDisplayWrap) ctx.hasDisplayWrap.value = true;
        out += '${rozieDisplay(' + code + ')}';
      } else {
        out += '${' + code + '}';
      }
    }
  }
  return out;
}

/**
 * Test whether an attribute should map to `[(ngModel)]` rather than the
 * generic `[r-model]="..."` shape. r-model on form input/select/textarea is
 * the v1 contract.
 */
function isFormInputTag(tagName: string): boolean {
  const lc = tagName.toLowerCase();
  return lc === 'input' || lc === 'select' || lc === 'textarea';
}

/**
 * Phase 12 — partition a resolved `r-model` modifier list into the pieces the
 * Angular emitter needs:
 *   - `valueTransforms`: ordered `$v`-placeholder fragments (D-07-canonical).
 *   - `isLazy`: whether any modifier declares `eventSwap: 'change'` (`.lazy`).
 */
function partitionAngularModelModifiers(
  modifiers:
    | { name: string; descriptor: { valueTransform?: string; eventSwap?: 'change' } }[]
    | undefined,
): { valueTransforms: string[]; isLazy: boolean } {
  const valueTransforms: string[] = [];
  let isLazy = false;
  for (const m of modifiers ?? []) {
    if (m.descriptor.valueTransform) valueTransforms.push(m.descriptor.valueTransform);
    if (m.descriptor.eventSwap === 'change') isLazy = true;
  }
  return { valueTransforms, isLazy };
}

/**
 * Phase 12 / CR-02 (12-REVIEW) — substitute the reserved `$v` value-access
 * placeholder token in a `valueTransform` fragment. Token-aware: only `$v`
 * appearing as a standalone token (not part of a longer identifier such as
 * `$value` or `__$v_tmp`) is replaced, so a chain step whose intermediate
 * output contains the literal substring `$v` cannot be double-substituted by
 * a later iteration. `$` is a JS identifier character, so the lookbehind
 * excludes both `\w` and `$` and the lookahead excludes `\w`.
 */
function substituteValuePlaceholder(fragment: string, replacement: string): string {
  return fragment.replace(/(?<![\w$])\$v(?!\w)/g, `(${replacement})`);
}

/**
 * Phase 12 — splice the resolved `valueTransform` fragments into a value-access
 * expression STRING. Each fragment carries the literal `$v` placeholder (D-03);
 * substitute `$v` with the current expression text and chain. Empty list ⇒ the
 * input string is returned unchanged.
 */
function applyValueTransformsString(valueAccess: string, valueTransforms: string[]): string {
  let current = valueAccess;
  for (const fragment of valueTransforms) {
    current = substituteValuePlaceholder(fragment, current);
  }
  return current;
}

/**
 * Emitter-hardening item #7 sub-shape (i) — a modifier `valueTransform`
 * fragment is DOCUMENTED to be a single pure, statement-free expression
 * (`project_modifier_valuetransform_pure_expr`) because Angular splices the
 * resolved `committedValue` verbatim into a template EVENT BINDING
 * (`(ngModelChange)="value.set(<committedValue>)"`), whose grammar forbids
 * block-body arrows / `const` / `return` the same way Angular's property/
 * interpolation grammar forbids bare function literals (sub-shape ii). The
 * shipped built-in modifiers (`.number`, `.trim`) already follow this
 * discipline by convention — but `registerModifier` is a PUBLIC API (Phase
 * 12), and nothing in the emitter enforces or repairs an impure THIRD-PARTY
 * fragment: it silently JIT-falls-back and throws "JIT compiler unavailable"
 * under an AOT-only bootstrap (passes `compile()` ×6 and the surface gate).
 *
 * A crude marker scan is deliberately used instead of a full parse: `=>`, a
 * `function` keyword, or a `const`/`let`/`var`/`return` statement token are
 * exactly the shapes the pure-expression convention forbids (per the memory
 * note's own wording) and exactly what an IIFE-with-block-body needs.
 */
const IMPURE_FRAGMENT_MARKER = /=>|(?:^|[^.\w$])function\b|(?:^|[;{]\s*)(?:const|let|var|return)\b/;

/**
 * When any resolved `valueTransforms` fragment is impure (see
 * `IMPURE_FRAGMENT_MARKER`), hoist the FULL composed transform into a
 * generated parameterized class-body method — mirroring
 * `emitSlotInvocation.ts`'s `buildSlotCtxHelper` arrow-field shape (Analog C).
 * The impure body now lives in real TS method-body code, never spliced into
 * the template string, so the template reference becomes a plain call
 * expression (`_rModelTransform_0($event)`), which Angular's restricted
 * template-expression grammar always accepts.
 *
 * Returns `committedValue` UNCHANGED when every fragment is pure (the
 * overwhelming majority — every shipped built-in is pure) or when no
 * injection channel is available (defensive fallback for callers that don't
 * plumb `scriptInjections`, e.g. the per-block `emitTemplate.test.ts`
 * harness) — zero-drift on every existing r-model modifier fixture.
 */
function hoistValueTransformIfImpure(
  valueTransforms: string[],
  valueAccess: string,
  committedValue: string,
  ctx: EmitAttrCtx,
): string {
  if (valueTransforms.length === 0) return committedValue;
  if (!valueTransforms.some((f) => IMPURE_FRAGMENT_MARKER.test(f))) {
    return committedValue;
  }
  if (ctx.scriptInjections === undefined || ctx.injectionCounter === undefined) {
    return committedValue;
  }
  const taken = new Set(ctx.scriptInjections.map((si) => si.name));
  const base = '_rModelTransform';
  let methodName = `${base}_${ctx.injectionCounter.next}`;
  ctx.injectionCounter.next++;
  while (taken.has(methodName)) {
    methodName = `${base}_${ctx.injectionCounter.next}`;
    ctx.injectionCounter.next++;
  }
  // Re-apply the SAME transform chain against a plain parameter name so the
  // impure body lives inside the method, not the template. `__v` cannot
  // collide with the outer `valueAccess` ($event / $event.target.value).
  const methodBody = applyValueTransformsString('__v', valueTransforms);
  const decl = `private ${methodName} = (__v: unknown): unknown => (${methodBody});`;
  ctx.scriptInjections.push({ name: methodName, decl });
  return `${methodName}(${valueAccess})`;
}

/**
 * Resolve a writable signal-backed LHS to its signal identifier name.
 *
 * Returns the bare signal name when `expr` is `$data.X` (where X is a declared
 * state signal) or `$props.X` (where X is a declared model prop). Returns null
 * for any other shape — caller falls back to a one-way binding.
 *
 * Shared by the `r-model` form-input branch (emits `[ngModel]`/`(ngModelChange)`)
 * and the Phase 07.3 consumer-side two-way binding branch (emits
 * `[prop]`/`(propChange)` per D-01 long-form). Both call sites historically
 * inlined the same logic; extracted here for parity. Behaviour preserved
 * byte-for-byte — the existing form-input snapshot lock is unaffected.
 */
function resolveSignalNameForLValue(expr: t.Expression, ir: IRComponent): string | null {
  if (expr.type !== 'MemberExpression') return null;
  const me = expr;
  if (me.computed || me.property.type !== 'Identifier' || me.object.type !== 'Identifier') {
    return null;
  }
  const dataNames = new Set(ir.state.map((s) => s.name));
  const modelProps = new Set(ir.props.filter((p) => p.isModel).map((p) => p.name));
  if (me.object.name === '$data' && dataNames.has(me.property.name)) {
    return me.property.name;
  }
  // quick 261207-aqa review — `$model.X` is the producer-side two-way-write sigil: model-only by
  // contract (the semantic pass rejects `$model.<nonModelProp>`), and every other lowering
  // normalises it to `$props.X`. Without this, `r-model="$model.value"` on a form input missed the
  // signal path and fell back to `[(ngModel)]="value()"`, which Angular cannot parse as a two-way
  // target (NG5002 "Unsupported expression in a two-way binding").
  if ((me.object.name === '$props' || me.object.name === '$model') && modelProps.has(me.property.name)) {
    return me.property.name;
  }
  return null;
}

/**
 * Lower a single bound-attribute expression to a template-binding string.
 *
 * When the expression reads the SAME `$props.X` / `$data.X` accessor 2+ times
 * in a guard-and-use shape, synthesise a single-read getter class member
 * (registered on `ctx.scriptInjections`) and return the bare getter name so
 * the attribute binds to it — Angular `strictTemplates` cannot narrow a
 * signal-call result across two independent `X()` calls (Uppy's
 * `:accept="$props.allowedFileTypes ? $props.allowedFileTypes.join(',') : null"`).
 *
 * Falls back to the normal `rewriteTemplateExpression` path when no double-read
 * accessor is present — reference examples are byte-stable.
 */
function lowerBoundAttrExpression(expr: t.Expression, ctx: EmitAttrCtx, attrName: string): string {
  if (ctx.scriptInjections !== undefined) {
    const taken = new Set(ctx.scriptInjections.map((si) => si.name));
    const hoist = hoistTemplateDoubleReadAccessor(expr, ctx.ir, attrName, taken, {
      collisionRenames: ctx.collisionRenames,
      loopBindings: ctx.loopBindings,
      cvaModelProp: ctx.cvaModelProp,
      cvaMergeDisabled: ctx.cvaMergeDisabled,
    });
    if (hoist !== null) {
      ctx.scriptInjections.push({ name: hoist.memberName, decl: hoist.decl });
      return hoist.memberName;
    }
  }
  return rewriteTemplateExpression(expr, ctx.ir, {
    collisionRenames: ctx.collisionRenames,
    loopBindings: ctx.loopBindings,
    cvaModelProp: ctx.cvaModelProp,
    cvaMergeDisabled: ctx.cvaMergeDisabled,
    nonNullReads: ctx.nonNullReads,
    // A `[prop]` binding on a composed child is checked against the child's
    // declared input type under strictTemplates — the whole value needs the
    // narrowing (SN-1 parity). An HTML host's DOM property is not checked.
    nonNullTop: ctx.elementTagKind === 'component' || ctx.elementTagKind === 'self',
  });
}

/**
 * Form-input tags whose `value`/`checked` are controlled-input PROPERTIES on
 * the host element rather than rendered attribute text. Phase 26 — used by
 * `shouldWrapAttrBinding` (mirror of the React target's same-named set).
 */
const FORM_INPUT_TAGS: ReadonlySet<string> = new Set(['input', 'textarea', 'select']);

/**
 * CR-02 — HTML attributes whose value is a `boolean` (mirror of the React/Svelte/
 * Solid sets). A boolean-attr binding is never display TEXT; wrapping it routes
 * a string through `[disabled]="rozieDisplay(...)"` ("false"-is-truthy flip) and
 * diverges from Lit's correctly-raw `?disabled=${...}`.
 */
const BOOLEAN_HTML_ATTRS: ReadonlySet<string> = new Set([
  'multiple',
  'disabled',
  'readonly',
  'required',
  'checked',
  'selected',
  'hidden',
  'autofocus',
  'autoplay',
  'controls',
  'loop',
  'muted',
  'default',
  'open',
  'novalidate',
  'formnovalidate',
  'itemscope',
  'reversed',
]);

/**
 * Quick 260802-v1v seam 3 (Angular half, discovered mid-verification by the
 * shared `AttrNullishDrop.rozie` fixture's positions 4/5) — is `expr` a RAW
 * read of a `null`-defaulted prop (`$props.ariaLabel` where `<props>`
 * declares `ariaLabel: { default: null }`)?
 *
 * Port of React's `isNullablePropRead` (`emitTemplateAttribute.ts:292-305`),
 * Solid's identical carve-out (`:263-276`), and Lit's port
 * (`lit/src/emit/emitTemplate.ts`, quick 260802-v1v seam 3). A bare
 * `$props.<nullable String>` read is provably primitive
 * (`wrapForDisplay=false`), so the `wrapForDisplay` branch below (which
 * already force-drops via `[attr.NAME]="rozieAttr(...)"` — see the
 * `attrDropName` comment there) never runs for it, and the fall-through
 * `[${bindingName}]="${expr}"` emits a PLAIN PROPERTY binding. Angular's
 * renderer does `el.title = null` for a property binding, which the DOM
 * coerces to the string `"null"` (renders `title="null"`, worse than
 * `title=""`) instead of dropping the attribute — the exact class of bug
 * the `wrapForDisplay` branch's comment already documents for THIS reason,
 * just not gated for the non-wrapForDisplay case.
 */
function isNullablePropRead(expr: t.Expression, ir: IRComponent): boolean {
  if (
    !t.isMemberExpression(expr) ||
    expr.computed ||
    !t.isIdentifier(expr.object, { name: '$props' }) ||
    !t.isIdentifier(expr.property)
  ) {
    return false;
  }
  const name = expr.property.name;
  return ir.props.some(
    (p) => p.name === name && p.defaultValue != null && t.isNullLiteral(p.defaultValue),
  );
}

/**
 * Phase 26 (SPEC-4, D-06/D-07) — position-aware refinement of the IR's
 * `wrapForDisplay` gate for ATTRIBUTE positions. `wrapForDisplay` only says the
 * value MIGHT be non-primitive; the binding POSITION decides whether
 * `rozieDisplay(...)` is the correct lowering (the wrap is only meaningful where
 * a non-primitive would otherwise stringify to `[object Object]` as attribute
 * TEXT). Exemptions, mirroring the React emitter's `shouldWrapAttrBinding`:
 *   - component/self-tag prop bindings pass the value STRUCTURALLY (Angular
 *     `[prop]="x"` hands the object through; JSON-stringifying it would corrupt
 *     the consumer's prop) → NO wrap.
 *   - `value`/`checked` on a form input are controlled-input properties → NO wrap.
 *   - an object-literal expression (`:style="{...}"`, `:class="{...}"`) is
 *     structural, never display text → NO wrap.
 * Everything else on an HTML host element renders as attribute text → wrap.
 */
function shouldWrapAttrBinding(
  name: string,
  expr: t.Expression,
  ctx: EmitAttrCtx,
  elementTagName: string,
): boolean {
  if (ctx.elementTagKind === 'component' || ctx.elementTagKind === 'self') {
    return false;
  }
  // CR-02 — Boolean HTML attrs are not display text; always raw (matches Lit).
  if (BOOLEAN_HTML_ATTRS.has(name.toLowerCase())) return false;
  if (
    (name === 'value' || name === 'checked') &&
    FORM_INPUT_TAGS.has(elementTagName.toLowerCase())
  ) {
    return false;
  }
  // `:style` is a structural binding, not display text — Angular's `[style]=`
  // property binding accepts a string-or-object directly (v9+), so a dynamic
  // `:style` emits native `[style]="<expr>"` with no helper. Mirrors the
  // React/Solid/Svelte `shouldWrapAttrBinding` style exclusion (260608-sya — this
  // was the lone Angular omission; without it `:style` wrongly routed through the
  // display-wrap branch, and the nullish-drop `[attr.*]` forcing then mangled it
  // to `[attr.style]`).
  if (name === 'style') return false;
  // 260620-kby — `:class` is a structural binding, not display text. Angular
  // (≥19 floor) native `[class]="<expr>"` accepts `string | string[] |
  // Record<string,boolean>` directly, normalizing every shape with NO inlined
  // helper and NO core edit. Without this exemption a single `:class="arr"`
  // wrongly routed through the display-wrap branch → `[attr.class]="rozieAttr(
  // arr)"` → `String()`'d the array to `a,b`. The merge path (`[ngClass]`) is
  // already natively array/object-capable. Mirrors the `style` exclusion above.
  // (annotateDisplayWrap skip-:class was rejected to keep the change off
  // packages/core/* and off the active-core-session file set.)
  // Array ENTRIES must be strings for both `[class]` and `[ngClass]`, though:
  // an object or nested array inside a list is dropped/rejected, so a value
  // that may hold one is flattened through `rozieClass(...)` instead — see
  // `isNativeClassValue` + the class branches in emitSingleAttr/emitAttributes.
  if (name === 'class') return false;
  if (t.isObjectExpression(expr)) return false;
  return true;
}

/**
 * Quick task 260711-tgk — Angular's `[style]=` (`ɵɵstyleMap`) parses the bound
 * value into a semicolon-delimited key:value map. Its parser corrupts on an
 * EMPTY declaration (`;;` — e.g. `pinStyle(colId) + ';' + pad` when
 * `pinStyle` already ends in `;`), silently DROPPING the declaration that
 * follows the empty segment. The other 5 targets apply a `:style` STRING
 * value via the browser's own (tolerant) CSS parser — Angular is the lone
 * outlier because `[style]=` binds through `ɵɵstyleMap`, not `setAttribute`.
 *
 * Fix (see the call site in emitSingleAttr's binding branch): when a
 * `:style` binding's expression is PROVABLY a string at compile time, emit
 * `[attr.style]="<expr>"` instead of `[style]="<expr>"`. `[attr.style]`
 * compiles to `ɵɵattribute` → `setAttribute('style', <string>)`, which the
 * browser parses tolerantly — matching the other 5 targets' behavior. This
 * is only reachable for the element's SOLE style contributor: emitAttributes'
 * `counts.get('style') > 1` merge path (`[ngStyle]`) always intercepts
 * multi-source style bindings (a co-existing static `style=` or a second
 * `:style`) via its own `continue`, before emitSingleAttr is ever called for
 * a style attribute in that case.
 *
 * Conservative by design: a false NEGATIVE (returning false for a value that
 * IS always a string) just keeps the current, already-correct-for-non-`;;`
 * `[style]=` behavior. A false POSITIVE (returning true for a value that can
 * be an object) would break object-valued styles — so every branch below is
 * additive-only and defaults to `false`.
 */
function isProvablyStringStyleExpression(expr: t.Expression): boolean {
  if (t.isStringLiteral(expr)) return true;
  if (t.isTemplateLiteral(expr)) return true;
  if (t.isBinaryExpression(expr) && expr.operator === '+') {
    // A BinaryExpression's `left` may type as PrivateName (`#x in y` shape);
    // narrow to Expression before recursing.
    if (!t.isExpression(expr.left)) return false;
    return (
      isProvablyStringStyleExpression(expr.left) || isProvablyStringStyleExpression(expr.right)
    );
  }
  if (t.isConditionalExpression(expr)) {
    return (
      isProvablyStringStyleExpression(expr.consequent) &&
      isProvablyStringStyleExpression(expr.alternate)
    );
  }
  return false;
}

/**
 * A `:class` value Angular's native `[class]` / `[ngClass]` already applies
 * the way the other five targets do (Vue `:class` semantics), so it can bind
 * as-is: a provable string (literal, template literal, string concat, both-
 * string conditional), a plain object literal (`{ name: cond }` — Angular reads
 * each value truthily), or an array literal whose entries are ALL provable
 * strings.
 *
 * Anything else may, at runtime, be (or contain) an array holding an object or
 * a nested array — `:class="['a', { b: cond }]"`, `:class="['a',
 * $props.listClass]"`, `:class="$props.listClass"` — and Angular's array form
 * takes string entries only: `[class]` drops the rest, `[ngClass]` throws on
 * them. Those values are flattened by `rozieClass(...)` (`@rozie/runtime-angular`,
 * same algorithm as the Lit/Solid/Svelte helper of that name and React's clsx)
 * into one space-joined class string.
 *
 * Conservative: a false NEGATIVE only adds a harmless `rozieClass(...)` wrap;
 * every branch that returns true is a shape Angular provably handles.
 */
function isNativeClassValue(expr: t.Expression): boolean {
  if (isProvablyStringStyleExpression(expr)) return true;
  if (t.isObjectExpression(expr)) return true;
  if (t.isArrayExpression(expr)) {
    return expr.elements.every(
      (el) => el !== null && t.isExpression(el) && isProvablyStringStyleExpression(el),
    );
  }
  return false;
}

/**
 * The AST a class merge source contributes, or `'string'` when the source is
 * provably a string (a static `class="…"` or a multi-segment interpolation,
 * which renders as a template literal).
 */
function classSourceExpression(attr: AttributeBinding): t.Expression | 'string' {
  if (attr.kind === 'binding') return attr.expression;
  if (attr.kind === 'interpolated') {
    if (attr.segments.length === 1 && attr.segments[0]!.kind === 'binding') {
      return (attr.segments[0] as { expression: t.Expression }).expression;
    }
    return 'string';
  }
  return 'string';
}

/**
 * Plan 14-05 R6 — keys that must never reach the emitted object from an
 * author-controlled `r-bind` LITERAL. Mirrors the React/Solid/Vue/Svelte
 * `FORBIDDEN_SPREAD_KEYS` set + the Phase 02 `collectPropDecls` write-time
 * guard (T-14-11 — prototype-pollution).
 */
const FORBIDDEN_SPREAD_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

/**
 * Read an ObjectProperty's static key name, or null when the key is not a
 * statically-knowable Identifier / StringLiteral (computed expressions etc.).
 */
function staticSpreadPropKey(prop: t.ObjectProperty): string | null {
  if (t.isIdentifier(prop.key) && !prop.computed) return prop.key.name;
  if (t.isStringLiteral(prop.key)) return prop.key.value;
  return null;
}

/**
 * Plan 14-05 R6 — split an `r-bind` LITERAL object into (classValue, styleValue,
 * rest). The `class`/`style` keys are extracted so they can be fed into the
 * existing multi-source class/style merge paths (Angular `[ngClass]`/`[ngStyle]`);
 * `rest` is the object with those keys removed, ready for the `applyAttrs`
 * effect. Returns null entries when a key is absent. T-14-11:
 * `__proto__`/`constructor`/`prototype` keys are dropped from the literal
 * entirely (mirrors the React/Solid/Vue/Svelte compile-time pollution guard).
 *
 * Operates on Angular HTML attribute names verbatim — no key remap is applied
 * here (D-03 is React/Solid-only; Angular wants HTML names through).
 */
function splitClassStyleFromAngularLiteral(obj: t.ObjectExpression): {
  classValue: t.Expression | null;
  styleValue: t.Expression | null;
  rest: t.ObjectExpression;
} {
  let classValue: t.Expression | null = null;
  let styleValue: t.Expression | null = null;
  const restProps: t.ObjectExpression['properties'] = [];
  for (const prop of obj.properties) {
    if (t.isObjectProperty(prop)) {
      const keyName = staticSpreadPropKey(prop);
      // T-14-11 — drop a pollution-vector literal key entirely.
      if (keyName !== null && FORBIDDEN_SPREAD_KEYS.has(keyName)) continue;
      if (keyName === 'class' && t.isExpression(prop.value)) {
        classValue = prop.value;
        continue;
      }
      if (keyName === 'style' && t.isExpression(prop.value)) {
        styleValue = prop.value;
        continue;
      }
    }
    restProps.push(prop);
  }
  const rest = t.objectExpression(restProps);
  return { classValue, styleValue, rest };
}

/**
 * Extract a `class`/`style` value from an `r-bind` LITERAL so it can be folded
 * into the element's `[ngClass]`/`[ngStyle]` merge. Returns null entries when
 * the spread is not a literal (dynamic spreads / `$attrs` — keys unknowable;
 * see KNOWN LIMITATION at the `emitSpreadBinding` call site).
 */
function extractLiteralClassStyleFromAngularSpread(
  attr: Extract<AttributeBinding, { kind: 'spreadBinding' }>,
): { classValue: t.Expression | null; styleValue: t.Expression | null } {
  if (!t.isObjectExpression(attr.expression)) {
    return { classValue: null, styleValue: null };
  }
  const { classValue, styleValue } = splitClassStyleFromAngularLiteral(attr.expression);
  return { classValue, styleValue };
}

/**
 * Plan 14-05 / D-01, relocated by Quick task 260819-sg9 (Tier 2) — the
 * `__rozieApplyAttrs` / `__rozieGetHostAttrs` private class fields used to be
 * ~85 lines of inlined IIFE body per component (the diff/merge logic itself,
 * plus the `inject(Renderer2)` / `inject(ElementRef)` calls). Both bodies now
 * live in `@rozie/runtime-angular` as `createRozieAttrApplier` /
 * `createRozieHostAttrsReader` — two exported factories that RECEIVE their
 * Angular dependency as a caller-supplied argument instead of resolving it
 * themselves (see that package's doc comments for the full merge-semantics
 * and caller-injects-contract explanation, carried across verbatim).
 *
 * The emitted field initializer keeps BOTH the `inject()` call and the field
 * position exactly where they were — only the multi-line body collapses to a
 * one-line factory call. `APPLY_ATTRS_FIELD_NAME` / `HOST_ATTRS_GETTER_NAME`
 * are exported so `emitAngular.ts` can gate its `imports.addRuntime(...)`
 * calls on whether `emitSpreadBinding` actually pushed the corresponding
 * field decl (not on `hasSpreadBinding`, which is also set on paths where no
 * decl is pushed at all — see `emitAngular.ts`'s gate comment).
 */
export const APPLY_ATTRS_FIELD_NAME = '__rozieApplyAttrs';
export const HOST_ATTRS_GETTER_NAME = '__rozieGetHostAttrs';

/**
 * Plan 14-05 / D-01 — emit the per-element machinery for ONE `spreadBinding`:
 *   - a `#rozieSpread_<N>` template-ref attribute (returned for splicing
 *     onto the open tag),
 *   - a `viewChild<ElementRef>('rozieSpread_<N>')` private field (pushed onto
 *     `ctx.scriptInjections`),
 *   - the SHARED `__rozieApplyAttrs` IIFE field (pushed once per component),
 *   - a `private __rozieSpread_<N>_effect = effect(() => { ... });` field
 *     initializer that guards `nativeElement` (Pitfall 7) and feeds the
 *     rewritten expression into the diff helper.
 *
 * The diff helper is in a field initializer (injection context — Phase 05
 * Pitfall 8). The `effect()` call also lives in a field initializer (the
 * effect signal subscribes to reactive reads in its body — `inject` /
 * `effect` must both be in injection context, which a field initializer IS).
 *
 * KNOWN LIMITATION (RESEARCH OQ1 / A4 / Option a) — for a DYNAMIC `r-bind`
 * object the keys are NOT known at compile time, so a `class`/`style` key
 * inside a dynamic spread CANNOT be extracted into the class/style merge
 * path. `applyAttrs` sets all object keys imperatively, so a dynamic `class`
 * inside the spread overwrites rather than merges with an explicit `class`/
 * `[ngClass]` sibling. The R6 acceptance fixture uses a LITERAL `r-bind`,
 * so the literal path is the mandatory one and is fully merge-correct.
 */
function emitSpreadBinding(
  attr: Extract<AttributeBinding, { kind: 'spreadBinding' }>,
  ctx: EmitAttrCtx,
  /** When the element has an explicit class/style binding, the literal's
   *  class/style is extracted upstream — emit only the `rest`. */
  hasExplicitClassOrStyle: boolean,
): string {
  // Allocate a fresh ref name. Use the shared injection counter when present;
  // otherwise start fresh (test path / standalone wrapper).
  const counter = ctx.injectionCounter ?? { next: 0 };
  const idx = counter.next++;
  const refName = `rozieSpread_${idx}`;
  const effectFieldName = `__rozieSpread_${idx}_effect`;

  // Plan 14-05 — detect the bare `$attrs` Identifier. Angular has no native
  // template-side `$attrs` accessor (unlike Vue); the consumer's attributes
  // land on the host custom element (`<rozie-foo id="x">`) and we must
  // re-project them onto the TEMPLATE-ROOT element (CONTEXT.md A1). Lower the
  // `$attrs` Identifier to a call into a synthesised `__rozieGetHostAttrs()`
  // helper; on each effect run it returns the host's current attributes.
  const isAttrsSpread = t.isIdentifier(attr.expression, { name: '$attrs' });

  // Build the spread expression: when an explicit class/style sibling exists,
  // drop class/style from the LITERAL object — the extracted values are fed
  // into the Angular [ngClass]/[ngStyle] merge path by emitAttributes.
  let exprText: string;
  if (isAttrsSpread) {
    // $attrs → synthesised host-attrs getter call. Bypasses the regular
    // rewriter because the bare `$attrs` Identifier has no template-side
    // meaning on Angular; the meaning is encoded in the synthesised helper.
    exprText = `this.${HOST_ATTRS_GETTER_NAME}()`;
  } else {
    let exprNode: t.Expression;
    if (hasExplicitClassOrStyle && t.isObjectExpression(attr.expression)) {
      const { rest } = splitClassStyleFromAngularLiteral(attr.expression);
      exprNode = rest;
    } else if (t.isObjectExpression(attr.expression)) {
      // LITERAL spread without an explicit class/style sibling — apply the
      // T-14-11 pollution guard, then re-attach scrubbed class/style so they
      // flow through the spread (no merge target exists). Mirrors Vue/Svelte.
      const { rest, classValue, styleValue } = splitClassStyleFromAngularLiteral(attr.expression);
      const restProps = [...rest.properties];
      if (classValue !== null) {
        restProps.push(t.objectProperty(t.identifier('class'), classValue));
      }
      if (styleValue !== null) {
        restProps.push(t.objectProperty(t.identifier('style'), styleValue));
      }
      exprNode = t.objectExpression(restProps);
    } else {
      // DYNAMIC spread — pass through.
      exprNode = attr.expression;
    }

    // The spread expression is evaluated inside a CLASS-FIELD INITIALIZER's
    // `effect()` body, NOT inside an Angular template binding. Pass
    // `prefixThis: true` so `$data.X` lowers to `this.X()` (signal call on the
    // class member), `$props.Y` to `this.Y()`, etc. — Angular templates have
    // implicit-this resolution at the binding level, but a class-body
    // initializer has no such implicit binding and tsc requires the explicit
    // `this.` qualifier (TS2663). Mirrors the slot-invocation / class-body
    // pattern in this file.
    exprText = rewriteTemplateExpression(exprNode, ctx.ir, {
      collisionRenames: ctx.collisionRenames,
      loopBindings: ctx.loopBindings,
      prefixThis: true,
      cvaModelProp: ctx.cvaModelProp,
      cvaMergeDisabled: ctx.cvaMergeDisabled,
      nonNullReads: ctx.nonNullReads,
    });
  }

  // Push the viewChild query for the spread target.
  if (ctx.scriptInjections !== undefined) {
    ctx.scriptInjections.push({
      name: refName,
      decl: `private ${refName} = viewChild<ElementRef>('${refName}');`,
    });

    // Push the shared applyAttrs IIFE — only once per component.
    const helperAlreadyPushed = ctx.scriptInjections.some(
      (si) => si.name === APPLY_ATTRS_FIELD_NAME,
    );
    if (!helperAlreadyPushed) {
      ctx.scriptInjections.push({
        name: APPLY_ATTRS_FIELD_NAME,
        decl: `private ${APPLY_ATTRS_FIELD_NAME} = createRozieAttrApplier(inject(Renderer2));`,
      });
    }

    // Push the host-attrs getter when this spread is a `$attrs` lowering.
    // One per component (dedup); only synthesised when actually needed.
    if (isAttrsSpread) {
      const hostGetterAlreadyPushed = ctx.scriptInjections.some(
        (si) => si.name === HOST_ATTRS_GETTER_NAME,
      );
      if (!hostGetterAlreadyPushed) {
        ctx.scriptInjections.push({
          name: HOST_ATTRS_GETTER_NAME,
          decl: `private ${HOST_ATTRS_GETTER_NAME} = createRozieHostAttrsReader(inject(ElementRef));`,
        });
      }
    }

    // Push the per-spread `afterRenderEffect()` field initializer. The guard
    // (`viewChild()?.nativeElement` is undefined before first render) makes
    // the hook a no-op until the element exists (Pitfall 7).
    //
    // Phase 14.1 / WR-A1 — switched from `effect()` to `afterRenderEffect()`.
    // `effect()` schedules into the same render cycle that runs the wrapper's
    // `[ngClass]` / `ɵɵstyleMap` bindings, and Angular's styleMap re-applies
    // after the effect, clobbering the consumer-merged style declarations
    // (including a `setProperty(prop, val, 'important')` priority — styleMap's
    // re-call with empty priority strips it). `afterRenderEffect` runs
    // reactively but in the post-render phase, AFTER every CD cycle's binding
    // instructions have committed, so the merged class/style win against the
    // wrapper-author's own `:class` / `:style` bindings (R6 always-merge
    // last-wins). Subsequent CD cycles that re-call ɵɵstyleMap with the same
    // map skip via reference-equality, then this hook re-asserts the consumer
    // values to keep them durable.
    const effectDecl = [
      `private ${effectFieldName} = afterRenderEffect(() => {`,
      `  const el = this.${refName}()?.nativeElement;`,
      `  if (!el) return;`,
      `  this.${APPLY_ATTRS_FIELD_NAME}(el, ${exprText});`,
      `});`,
    ].join('\n');
    ctx.scriptInjections.push({
      name: effectFieldName,
      decl: effectDecl,
    });
  }

  // Signal to emitAngular that the new @angular/core imports are needed.
  if (ctx.hasSpreadBinding !== undefined) {
    ctx.hasSpreadBinding.value = true;
  }

  // The template attribute is the template-ref declaration `#rozieSpread_<N>`.
  // AUTO-FALLTHROUGH TARGET (resolves CONTEXT.md A1 for Angular): the
  // synthesized `$attrs` spreadBinding from Plan 14-02 lowers through the
  // SAME effect()+Renderer2 path and lands on the template-root element
  // (the `<button>` the author wrote), NOT the Angular host element. The
  // host element receives consumer attributes natively via Angular's
  // attribute forwarding, but cross-target parity requires fallthrough to
  // land on the inner element.
  return `#${refName}`;
}

/**
 * Plan 15-05 / D-13 — the SHARED `__rozieListenersRenderer` private class
 * field that holds the injected `Renderer2`. One per component, mirrors the
 * Phase 14 shared-applier pattern (the `__rozieApplyAttrs` field, Quick task
 * 260819-sg9) of sharing a single Renderer2 injection across multiple
 * per-element effect() bodies. `__rozieApplyAttrs` carries its Renderer2
 * internally (passed into `createRozieAttrApplier`); for listeners we can
 * hoist the field-level inject because the effect() body needs a direct call
 * site for the disposer-returning `renderer.listen(el, event, fn)` form.
 */
const LISTENERS_RENDERER_FIELD_NAME = '__rozieListenersRenderer';

function listenersRendererFieldDecl(): string {
  return `private ${LISTENERS_RENDERER_FIELD_NAME} = inject(Renderer2);`;
}

/**
 * Plan 15-05 / D-13 — keys that would either trigger prototype-pollution on
 * iteration or attempt to invoke `Renderer2.listen` for non-DOM-event names.
 * The latter is benign — no `__proto__` event fires — but the silent skip
 * keeps the emitted code consistent with the other five Phase 15 runtime
 * helpers' guard (T-15-V5-03 defence-in-depth across spec changes).
 *
 * Emitted inline inside each spread's effect() body via a single inline
 * string check (not factored into a separate field — keeps the spread
 * self-contained for snapshot legibility).
 */
const LISTENERS_FORBIDDEN_KEYS_GUARD = `if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;`;

/**
 * Plan 15-05 / D-13 — emit the per-element machinery for ONE dynamic
 * `ListenerSpreadIR`:
 *   - a `#rozieListenersTarget_<N>` template-ref attribute (returned for
 *     splicing onto the open tag),
 *   - a `viewChild<ElementRef>('rozieListenersTarget_<N>')` private field
 *     (pushed onto `ctx.scriptInjections`),
 *   - the SHARED `__rozieListenersRenderer` field that injects `Renderer2`
 *     once per component (pushed only on the first lowering),
 *   - a `private __rozieListenersDisposers_<N>: Array<() => void> = [];`
 *     per-spread disposer accumulator,
 *   - a `private __rozieListenersEffect_<N> = effect(() => { ... });` field
 *     initializer with `?.nativeElement` guard (Pitfall 9), per-effect-run
 *     teardown of `__rozieListenersDisposers_<N>`, a re-attach loop with
 *     normalizeKey + FORBIDDEN_KEYS skip + non-function skip, and a one-time
 *     `__rozieDestroyRef.onDestroy(...)` registration gated by
 *     `__listenerDestroyRegistered_<N>`.
 *
 * The `effect()` lives in a field initializer (a class-field initializer IS
 * injection context — Phase 05 Pitfall 8 mitigation; mirrors the Phase 14
 * `__rozieSpread_<N>_effect` shape).
 *
 * The `__rozieDestroyRef` field is NOT declared here — `needsDestroyRefField`
 * is flipped on the emit-collector struct so `emitScript` hoists the single
 * shared `private __rozieDestroyRef = inject(DestroyRef);` field exactly once
 * (Phase 13 coordination — memory `project_rozie_angular_onmount_emit_bug`;
 * the same flag the lifecycle path and portals path already union).
 *
 * D-19 bare `$listeners`: routed through this SAME path because the
 * consumer's `$listeners` cluster is opaque at compile time. At runtime
 * Angular has no `$listeners` magic accessor; the bare identifier resolves
 * to undefined → the `obj ?? {}` coercion makes the loop a clean no-op.
 *
 * Key normalization: a leading `on` prefix is stripped (cheap cross-target
 * authored-object compatibility per D-13 — handles `onClick` style keys
 * from a consumer that wrote React-shape names by inheriting from a parent
 * component's $listeners cluster).
 */
function emitListenerSpread(spread: ListenerSpreadIR, ctx: EmitAttrCtx): string {
  const counter = ctx.injectionCounter ?? { next: 0 };
  const idx = counter.next++;
  const refName = `rozieListenersTarget_${idx}`;
  const disposersFieldName = `__rozieListenersDisposers_${idx}`;
  const effectFieldName = `__rozieListenersEffect_${idx}`;
  const destroyRegisteredFieldName = `__rozieListenersDestroyRegistered_${idx}`;

  // The spread expression is evaluated inside a CLASS-FIELD INITIALIZER's
  // `effect()` body, NOT inside an Angular template binding. Pass
  // `prefixThis: true` so `$data.X` lowers to `this.X()` (signal call) etc.
  // Mirror the Phase 14 emitSpreadBinding pattern.
  //
  // D-19 / Plan 15-05 — bare `$listeners` Identifier: Angular has no native
  // `$listeners` magic accessor (unlike Vue's template-side `$listeners` or
  // Svelte's `__rozieAttrs` rest binding). The consumer's `$listeners`
  // cluster is opaque at compile time, so the bare identifier resolves to
  // an empty listener cluster — the effect()'s for-loop iterates zero
  // entries and the per-render teardown remains a clean no-op. Without
  // this special-case, the emitted effect() body would reference a bare
  // `$listeners` at class scope and throw `ReferenceError: $listeners is
  // not defined` at runtime — the synthesized auto-fallthrough
  // (`r-on="$listeners"` on every default-fallthrough single-root template)
  // would crash every Angular component on instantiation. Mirrors the
  // Lit-side runtime nullish coercion (Lit's directive's `obj ?? {}` handles
  // the equivalent undefined case) and Svelte's `__rozieAttrs` rewrite.
  //
  // The D-19 form emits `const obj: Record<string, unknown> = {};`
  // directly (NOT `const obj = (undefined) ?? {};`) — TS strict mode flags
  // the nullish-coalescing form as TS2871 ("This expression is always
  // nullish") because `undefined ?? {}` is statically always `{}`. The
  // explicit empty-object form is byte-shorter, type-safe under strict
  // tsconfig (consumer-side Angular projects with `strict: true` typecheck
  // clean), and produces the same runtime behavior — zero loop iterations,
  // zero listener attachments.
  let isDashListenersBare = false;
  let exprText: string;
  if (t.isIdentifier(spread.expression, { name: '$listeners' })) {
    isDashListenersBare = true;
    exprText = '';
  } else {
    exprText = rewriteTemplateExpression(spread.expression, ctx.ir, {
      collisionRenames: ctx.collisionRenames,
      loopBindings: ctx.loopBindings,
      prefixThis: true,
      cvaModelProp: ctx.cvaModelProp,
      cvaMergeDisabled: ctx.cvaMergeDisabled,
      nonNullReads: ctx.nonNullReads,
    });
  }

  // Push fields onto scriptInjections (one bucket per field, dedupe by name).
  if (ctx.scriptInjections !== undefined) {
    // Per-spread viewChild template-ref query.
    ctx.scriptInjections.push({
      name: refName,
      decl: `private ${refName} = viewChild<ElementRef>('${refName}');`,
    });

    // Shared Renderer2 injection — once per component.
    const rendererAlreadyPushed = ctx.scriptInjections.some(
      (si) => si.name === LISTENERS_RENDERER_FIELD_NAME,
    );
    if (!rendererAlreadyPushed) {
      ctx.scriptInjections.push({
        name: LISTENERS_RENDERER_FIELD_NAME,
        decl: listenersRendererFieldDecl(),
      });
    }

    // Per-spread disposer accumulator.
    ctx.scriptInjections.push({
      name: disposersFieldName,
      decl: `private ${disposersFieldName}: Array<() => void> = [];`,
    });

    // One-time destroy-registration gate.
    ctx.scriptInjections.push({
      name: destroyRegisteredFieldName,
      decl: `private ${destroyRegisteredFieldName} = false;`,
    });

    // The effect() body — A8 / Pitfall 9: nativeElement guard early-returns
    // before first render so a pre-render effect tick is a no-op. The
    // per-effect-run teardown drains the disposer accumulator BEFORE the
    // re-attach loop so a reference-changed listener-object cleanly
    // detaches the prior listeners; the one-time onDestroy registration
    // fires the same teardown on component disposal (cross-target D-14
    // contract — Angular leg).
    const objDecl = isDashListenersBare
      ? `  const obj: Record<string, unknown> = {};`
      : `  const obj = (${exprText}) ?? {};`;
    const effectDecl = [
      `private ${effectFieldName} = effect(() => {`,
      `  const el = this.${refName}()?.nativeElement;`,
      `  if (!el) return;`,
      `  for (const off of this.${disposersFieldName}) off();`,
      `  this.${disposersFieldName} = [];`,
      objDecl,
      `  for (const [k, v] of Object.entries(obj)) {`,
      `    ${LISTENERS_FORBIDDEN_KEYS_GUARD}`,
      `    if (typeof v !== 'function') continue;`,
      `    const norm = k.startsWith('on') ? k.slice(2).toLowerCase() : k;`,
      `    const dispose = this.${LISTENERS_RENDERER_FIELD_NAME}.listen(el, norm, v as EventListener);`,
      `    this.${disposersFieldName}.push(dispose);`,
      `  }`,
      `  if (!this.${destroyRegisteredFieldName}) {`,
      `    this.${destroyRegisteredFieldName} = true;`,
      `    this.__rozieDestroyRef.onDestroy(() => {`,
      `      for (const off of this.${disposersFieldName}) off();`,
      `      this.${disposersFieldName} = [];`,
      `    });`,
      `  }`,
      `});`,
    ].join('\n');
    ctx.scriptInjections.push({
      name: effectFieldName,
      decl: effectDecl,
    });
  }

  // Flag the cross-cutting concerns for emitAngular + emitScript.
  if (ctx.hasListenerSpread !== undefined) {
    ctx.hasListenerSpread.value = true;
  }
  if (ctx.needsDestroyRefField !== undefined) {
    ctx.needsDestroyRefField.value = true;
  }

  // The template attribute is the template-ref declaration `#refName`.
  // AUTO-FALLTHROUGH TARGET (resolves CONTEXT.md A1 for Angular — listener
  // half): the synthesized `$listeners` `ListenerSpreadIR` from Plan 15-02
  // lowers through the SAME effect()+Renderer2.listen() path and lands on
  // the template-root element (the `<button>` the author wrote), NOT the
  // Angular host element.
  return `#${refName}`;
}

/**
 * command-palette-portal-overlay phase — the SHARED (once-per-component)
 * `__roziePortalPlace` helper method. Mirrors the shared `__rozieApplyAttrs`
 * field push / `listenersRendererFieldDecl`'s dedup pattern: pushed onto
 * `ctx.scriptInjections` at most once regardless of how many `r-portal`
 * elements the component has.
 *
 * A `WeakMap<Element, anchor>` lazily captures each portalled element's
 * ORIGINAL parent + next-sibling on first placement (so a later falsy
 * `target` restores it to its exact natural template position — the AOT-
 * safe, signals-era analog of Vue's `<Teleport :disabled>` / React's
 * ternary in-place fallback). A truthy `target` moves the element via
 * native `appendChild` and records it in `__roziePortalMoved` so the
 * shared `ngOnDestroy` teardown (registered by the per-portal effect, see
 * `emitPortalDirective`) can remove any STILL-relocated node — Angular's
 * own view-destroy machinery is not guaranteed to find a node that has
 * been moved outside its logical view position.
 */
const ROZIE_PORTAL_PLACE_FIELD_NAME = '__roziePortalPlace';
const ROZIE_PORTAL_ANCHORS_FIELD_NAME = '__roziePortalAnchors';
const ROZIE_PORTAL_MOVED_FIELD_NAME = '__roziePortalMoved';

function portalAnchorsFieldDecl(): string {
  return `private ${ROZIE_PORTAL_ANCHORS_FIELD_NAME} = new WeakMap<Element, { parent: Node | null; next: Node | null }>();`;
}

function portalMovedFieldDecl(): string {
  return `private ${ROZIE_PORTAL_MOVED_FIELD_NAME} = new Set<Element>();`;
}

function portalPlaceMethodDecl(): string {
  return [
    `private ${ROZIE_PORTAL_PLACE_FIELD_NAME}(el: Element, target: Element | null | undefined): void {`,
    `  let anchor = this.${ROZIE_PORTAL_ANCHORS_FIELD_NAME}.get(el);`,
    `  if (!anchor) {`,
    `    anchor = { parent: el.parentNode, next: el.nextSibling };`,
    `    this.${ROZIE_PORTAL_ANCHORS_FIELD_NAME}.set(el, anchor);`,
    `  }`,
    `  if (target) {`,
    // Finding 10 (R3) — resurrect GUARD (ported from RoziePortalController):
    // a never-moved, currently-disconnected node was removed by its
    // structural directive (`@if`) — a newly-truthy target must NOT append
    // it back (that resurrects a removed node).
    `    if (!this.${ROZIE_PORTAL_MOVED_FIELD_NAME}.has(el) && !el.isConnected) return;`,
    // Position GUARD: appendChild of an already-parented node is a MOVE
    // (detach + reattach), NOT a no-op — it blurs any focused descendant.
    // The effect re-runs on every signal tick, so re-asserting an already-
    // correct position must leave the node physically untouched.
    `    if (el.parentNode !== target) {`,
    `      target.appendChild(el);`,
    `    }`,
    `    this.${ROZIE_PORTAL_MOVED_FIELD_NAME}.add(el);`,
    `    return;`,
    `  }`,
    // Falsy target (render in place). Only restore when we PREVIOUSLY moved
    // the node out — re-inserting a never-moved node would blur a focused
    // descendant (mirrors the Lit `if (!this.moved) return;` falsy guard).
    `  if (!this.${ROZIE_PORTAL_MOVED_FIELD_NAME}.has(el)) return;`,
    `  this.${ROZIE_PORTAL_MOVED_FIELD_NAME}.delete(el);`,
    `  if (anchor.parent) {`,
    `    if (anchor.next && anchor.next.parentNode === anchor.parent) {`,
    `      anchor.parent.insertBefore(el, anchor.next);`,
    `    } else {`,
    `      anchor.parent.appendChild(el);`,
    `    }`,
    `  }`,
    `}`,
  ].join('\n');
}

/**
 * command-palette-portal-overlay phase — emit the per-element machinery for
 * ONE `r-portal="<expr>"` element:
 *   - a `#roziePortal_<N>` template-ref attribute (returned for splicing
 *     onto the open tag),
 *   - a `viewChild<ElementRef>('roziePortal_<N>')` private field,
 *   - the SHARED `__roziePortalPlace`/anchors/moved-set fields (once per
 *     component — mirrors `emitSpreadBinding`'s shared `__rozieApplyAttrs`
 *     field-push dedup),
 *   - a `private __roziePortal_<N>_effect = effect(() => { ... });` field
 *     initializer that guards `nativeElement` (Pitfall 7 — `viewChild()`
 *     signals return `undefined` until the view is initialized, so a
 *     pre-render effect tick is a safe no-op) and re-runs the placement
 *     whenever the container expression's SIGNAL dependencies change
 *     (the AOT-safe, signals-era analog of a reactive `$watch`).
 *
 * AOT-SAFE by construction: no `import.meta.url` (not referenced at all),
 * no inline template arrow (the container expression is a plain property/
 * method-call expression spliced into a `effect()` callback BODY — a
 * function statement, not a template-attribute arrow literal; analogjs AOT
 * rejects arrows INSIDE `{{ }}`/binding attribute VALUES, not inside a
 * class-field-initializer's own script-side callback).
 *
 * `effect()` in a field initializer is valid Angular injection context
 * (mirrors `emitSpreadBinding`/`emitListenerSpread`'s identical Pitfall-8
 * rationale) — no separate `ngAfterViewInit`/constructor wiring is needed,
 * unlike the r-keynav controller (which needs `viewChild()` to resolve
 * itself for the FIRST commit-timing-sensitive read; a portal's placement
 * has no such ordering hazard — `effect()`'s own no-op-until-mounted guard
 * covers the initial-render case identically to every render after it).
 */
function emitPortalDirective(
  element: { portalTo: { expression: t.Expression } },
  ctx: EmitAttrCtx,
): string {
  const counter = ctx.injectionCounter ?? { next: 0 };
  const idx = counter.next++;
  const refName = `roziePortal_${idx}`;
  const effectFieldName = `__roziePortal_${idx}_effect`;
  const destroyRegisteredFieldName = `__roziePortal_${idx}_destroyRegistered`;

  // Field-initializer (SCRIPT, not template) context — `rewriteListenerExpression`
  // (NOT `rewriteTemplateExpression`, whose `prefixThis` only prefixes KNOWN
  // sigil categories) so `$props.appendTo` lowers to `this.appendTo()` AND a
  // bare user-declared script function (`resolveTo`/`resolveAppendTo`) gets
  // `this.`-prefixed via `classMembers` — mirrors emitKeynav.ts's identical
  // SCRIPT-context rationale (`buildGetSourceCode`/`buildCommitCode`).
  const containerCode = rewriteListenerExpression(element.portalTo.expression, ctx.ir, {
    collisionRenames: ctx.collisionRenames,
    classMembers: ctx.classMembers,
    cvaModelProp: ctx.cvaModelProp,
    cvaMergeDisabled: ctx.cvaMergeDisabled,
  });

  if (ctx.scriptInjections !== undefined) {
    ctx.scriptInjections.push({
      name: refName,
      decl: `private ${refName} = viewChild<ElementRef>('${refName}');`,
    });

    // Shared anchors/moved-set/place-method fields — once per component.
    if (!ctx.scriptInjections.some((si) => si.name === ROZIE_PORTAL_ANCHORS_FIELD_NAME)) {
      ctx.scriptInjections.push({
        name: ROZIE_PORTAL_ANCHORS_FIELD_NAME,
        decl: portalAnchorsFieldDecl(),
      });
      ctx.scriptInjections.push({
        name: ROZIE_PORTAL_MOVED_FIELD_NAME,
        decl: portalMovedFieldDecl(),
      });
      ctx.scriptInjections.push({
        name: ROZIE_PORTAL_PLACE_FIELD_NAME,
        decl: portalPlaceMethodDecl(),
      });
    }

    ctx.scriptInjections.push({
      name: destroyRegisteredFieldName,
      decl: `private ${destroyRegisteredFieldName} = false;`,
    });

    const effectDecl = [
      `private ${effectFieldName} = effect(() => {`,
      `  const el = this.${refName}()?.nativeElement;`,
      `  if (!el) return;`,
      `  this.${ROZIE_PORTAL_PLACE_FIELD_NAME}(el, ${containerCode});`,
      `  if (!this.${destroyRegisteredFieldName}) {`,
      `    this.${destroyRegisteredFieldName} = true;`,
      `    this.__rozieDestroyRef.onDestroy(() => {`,
      `      for (const moved of this.${ROZIE_PORTAL_MOVED_FIELD_NAME}) {`,
      `        moved.parentNode?.removeChild(moved);`,
      `      }`,
      `    });`,
      `  }`,
      `});`,
    ].join('\n');
    ctx.scriptInjections.push({
      name: effectFieldName,
      decl: effectDecl,
    });
  }

  if (ctx.hasListenerSpread !== undefined) {
    // Reuse the existing hasListenerSpread flag's downstream effect: it
    // already drives emitAngular's `inject`/`Renderer2`/`ElementRef`/
    // `effect`/`viewChild`/`DestroyRef` import additions to `@angular/core`
    // (NOT `hasSpreadBinding`, which adds `afterRenderEffect` instead of
    // `effect` — the wrong scheduling primitive for portal placement) — the
    // exact surface `r-portal`'s effect()+viewChild()+DestroyRef machinery
    // needs too (`Renderer2` rides along unused, which is harmless — no
    // `noUnusedLocals` gate in this project's tsconfig). No new flag/
    // import-wiring is required.
    ctx.hasListenerSpread.value = true;
  }
  if (ctx.needsDestroyRefField !== undefined) {
    ctx.needsDestroyRefField.value = true;
  }

  return `#${refName}`;
}

/**
 * Plan 15-05 — public re-export for the cross-cutting per-element walker
 * in `emitTemplateNode.ts`, which needs to emit a dynamic `ListenerSpreadIR`
 * as a sibling template-ref attribute alongside the per-event `(click)=`
 * bindings.
 *
 * command-palette-portal-overlay phase — `emitPortalDirective` re-exported
 * alongside it for the SAME reason (a per-element `r-portal` teleport
 * spliced onto the open tag as `#roziePortal_<N>`).
 */
export { emitListenerSpread, emitPortalDirective };

/**
 * Emit a single attribute. Returns null when the attribute should be dropped
 * (e.g., r-html, which gets emitted later as `[innerHTML]="..."` by the
 * element emitter).
 */
export function emitSingleAttr(
  attr: AttributeBinding,
  ctx: EmitAttrCtx,
  elementTagName: string,
): string | null {
  // Phase 14 R2 / D-07 / D-01 / Plan 14-05 — the bare-spread `r-bind="<expr>"`
  // form (and the synthesized `$attrs` auto-fallthrough spread). Angular has
  // NO native attribute-object spread; D-01 / 14-RESEARCH Pattern 3 specifies
  // an `afterRenderEffect()` + `Renderer2` imperative diff helper. Quick task
  // 260819-sg9 (Tier 2) moved the shared diff/merge logic itself into
  // `@rozie/runtime-angular`'s `createRozieAttrApplier` — the emitted field
  // still performs `inject(Renderer2)` and passes it into the factory (the
  // `APPLY_ATTRS_FIELD_NAME` push in `emitSpreadBinding` below emits the
  // one-line call); `effect()` / `afterRenderEffect()` lives in a field
  // initializer and guards
  // `viewChild()?.nativeElement` (Pitfall 7). See `emitSpreadBinding` for the
  // full mechanism.
  if (attr.kind === 'spreadBinding') {
    return emitSpreadBinding(attr, ctx, /* hasExplicitClassOrStyle */ false);
  }

  // r-html handled at the element level.
  if (attr.name === 'r-html') return null;

  // Phase 07.3 Wave 3 Plan 07.3-05 — consumer-side r-model:propName= two-way
  // binding. Emits Angular LONG-FORM `[propName]="X()" (propNameChange)="X.set($event)"`
  // (NOT the `[(propName)]` banana sugar) per RESEARCH §Landmines — some
  // Angular 19.x point releases mis-recognise WritableSignal LHS under the
  // banana-in-a-box form. Mirrors the existing `r-model` form-input branch
  // below which uses the same long-form for `[ngModel]`/`(ngModelChange)`.
  //
  // Signal target detection uses the shared resolveSignalNameForLValue
  // helper. The validator (validateTwoWayBindings — ROZ950/951) has already
  // gated empty propName, non-component targets, and non-writable LHS by the
  // time we reach this emit.
  if (attr.kind === 'twoWayBinding') {
    const signalName = resolveSignalNameForLValue(attr.expression, ctx.ir);
    const bindingName = resolveBindingName(attr.name, ctx);
    if (signalName !== null) {
      // Phase 23 CR-01 — the view→model bridge. When the bound signal IS the
      // single CVA model prop, the change-output half must also notify Angular's
      // form machinery via `__rozieCvaOnChange($event)` — otherwise consumer-side
      // `r-model:value=` updates the internal signal but never reaches the
      // FormControl (silently broken forms integration). The bare
      // `__rozieCvaOnChange(...)` resolves against `this` in the template event
      // scope, matching the `signalName.set(...)` setter convention. We emit a
      // SequenceExpression (`a; b`) so the change handler stays a single
      // expression. The notify is appended ONLY when CVA is active for this prop
      // (`signalName === ctx.cvaModelProp`); `cva:false` (cvaModelProp === null)
      // emits the bare setter unchanged, preserving dist-parity byte-equality.
      const change =
        signalName === ctx.cvaModelProp
          ? `${signalName}.set($event); __rozieCvaOnChange($event)`
          : `${signalName}.set($event)`;
      return `[${bindingName}]="${signalName}()" (${bindingName}Change)="${change}"`;
    }
    // Non-signal fallback — rare-case degrade to one-way binding (the
    // change-output half is lost). Per Plan 07.3-05 task: "lossy on the
    // change-output half, planner accepts as rare-case degrade".
    const expr = rewriteTemplateExpression(attr.expression, ctx.ir, {
      collisionRenames: ctx.collisionRenames,
      loopBindings: ctx.loopBindings,
      cvaModelProp: ctx.cvaModelProp,
      cvaMergeDisabled: ctx.cvaMergeDisabled,
      nonNullReads: ctx.nonNullReads,
    });
    return `[${bindingName}]="${expr}"`;
  }

  if (attr.kind === 'static') {
    if (attr.name === 'ref') {
      const refNames = new Set(ctx.ir.refs.map((r) => r.name));
      if (refNames.has(attr.value)) {
        return `#${attr.value}`;
      }
    }
    const name = resolveStaticComponentAttrName(attr.name, ctx);
    // A `{{` in the decoded value is bound (R3): a declared input of the callee as itself, any
    // other name as the attribute it is.
    const asInput = isComponentTag(ctx) && (ctx.producerProps?.includes(name) ?? false);
    return staticAttr(name, asInput ? name : `attr.${attr.name}`, attr.value);
  }

  if (attr.kind === 'binding') {
    // r-model on form input → [ngModel]/(ngModelChange) long form because
    // signal-typed targets require explicit `.set($event)` (Angular's
    // `[(ngModel)]` shorthand requires an LValue, not a signal getter call).
    // For `r-model="$data.query"`, emit:
    //   [ngModel]="query()" (ngModelChange)="query.set($event)"
    // For non-signal LValues (rare; user typed `r-model="someObj.field"`),
    // fall back to the shorthand form.
    if (attr.name === 'r-model' && isFormInputTag(elementTagName)) {
      // Detect simple signal-target shape: $data.X or $props.X (model:true).
      // Plan 07.3-05 extracted this into resolveSignalNameForLValue so the
      // consumer-side r-model:propName= twoWayBinding branch above can reuse
      // it. Behaviour is byte-identical — the existing SearchInput snapshot
      // shape-lock in emitTemplate.test.ts is unaffected.
      const signalName = resolveSignalNameForLValue(attr.expression, ctx.ir);

      if (signalName !== null) {
        // Phase 12 — the resolved `r-model` modifier chain. `.number`/`.trim`
        // hand-emit a value coercion spliced into the change-handler
        // expression; `.lazy` swaps the bound event from `(ngModelChange)` to
        // `(change)` (D-08). Both are empty/absent for bare `r-model`, so its
        // emit stays byte-identical to pre-phase.
        const { valueTransforms, isLazy } = partitionAngularModelModifiers(attr.modifiers);
        // `(ngModelChange)` receives the value directly; the native `(change)`
        // DOM event (used for `.lazy`) carries an Event, so the value access
        // differs. The `$v` placeholder is substituted with the appropriate
        // access expression and the resolved transforms are chained in D-07
        // list order.
        const valueAccess = isLazy ? '$event.target.value' : '$event';
        const committedValueRaw = applyValueTransformsString(valueAccess, valueTransforms);
        // Item #7 sub-shape (i) — hoist to a generated method when the
        // resolved transform chain is impure (see hoistValueTransformIfImpure);
        // a no-op passthrough of committedValueRaw for the pure/no-transform
        // case (every shipped built-in), so this is zero-drift there.
        const committedValue = hoistValueTransformIfImpure(
          valueTransforms,
          valueAccess,
          committedValueRaw,
          ctx,
        );
        const eventBinding = isLazy ? 'change' : 'ngModelChange';
        // Phase 23 CR-01 — the view→model bridge for the native `r-model` form
        // input (the most natural single-form-control shape, and exactly what a
        // CVA is for). When the bound signal IS the single CVA model prop, the
        // change handler must also notify Angular's form machinery via
        // `__rozieCvaOnChange(<committedValue>)` — otherwise keystrokes update
        // the internal signal but the FormControl stays pristine/empty. We feed
        // the SAME `committedValue` (post-`.number`/`.trim` transform) to both
        // the setter and the notify so the form receives the committed value, not
        // the raw event. Appended ONLY when `signalName === ctx.cvaModelProp`;
        // `cva:false` (cvaModelProp === null) emits the bare setter unchanged,
        // preserving dist-parity byte-equality.
        const modelSetExpr =
          signalName === ctx.cvaModelProp
            ? `${signalName}.set(${committedValue}); __rozieCvaOnChange(${committedValue})`
            : `${signalName}.set(${committedValue})`;
        // [ngModelOptions]="{standalone:true}" prevents NG01352 when this input
        // is nested inside a <form> — Angular would otherwise require a `name`
        // attribute to register the control with the parent FormGroup. Rozie
        // manages state via signals, so we always opt out of the forms model.
        return `[ngModel]="${signalName}()" (${eventBinding})="${modelSetExpr}" [ngModelOptions]="{standalone: true}"`;
      }
      // Non-signal target — fall back to bare [(ngModel)] with rewritten expression.
      const expr = rewriteTemplateExpression(attr.expression, ctx.ir, {
        collisionRenames: ctx.collisionRenames,
        loopBindings: ctx.loopBindings,
        cvaModelProp: ctx.cvaModelProp,
        cvaMergeDisabled: ctx.cvaMergeDisabled,
        nonNullReads: ctx.nonNullReads,
      });
      return `[(ngModel)]="${expr}" [ngModelOptions]="{standalone: true}"`;
    }
    const bindingName = resolveBindingName(attr.name, ctx);
    // Quick task 260717-uvk — array-form `:style="[a, b]"` merge. Angular's
    // `[style]=` (`ɵɵstyleMap`) does not merge array elements (only Vue lowers
    // an array natively), so route through the SAME `[attr.style]` setAttribute
    // seam the provably-string carve-out below uses, calling a self-contained
    // `__rozieMergeStyle(...)` class method (injected by emitAngular when the
    // template contains the `__rozieMergeStyle(` sentinel — see emitTemplate.ts
    // `detectMergeStyleUsage` + emitAngular.ts `MERGE_STYLE_CLASS_METHOD`) that
    // merges its string/object args left-to-right into one CSS string. Checked
    // BEFORE computing `expr` on the whole array so the double-read-accessor
    // hoist below never runs against the ArrayExpression as a whole — each
    // element is lowered independently instead. Reachable only for the
    // element's SOLE style contributor, same reachability guarantee as
    // `isProvablyStringStyleExpression` (a co-existing static `style=` or a
    // second `:style` routes through the `[ngStyle]` multi-source merge path
    // in emitAttributes before this function is ever called for `style`).
    if (attr.name === 'style' && t.isArrayExpression(attr.expression)) {
      const elementExprs = attr.expression.elements
        .filter((el): el is t.Expression => el !== null && t.isExpression(el))
        .map((el) => lowerBoundAttrExpression(el, ctx, bindingName));
      return `[attr.style]="__rozieMergeStyle(${elementExprs.join(', ')})"`;
    }
    const expr = lowerBoundAttrExpression(attr.expression, ctx, bindingName);
    // Phase 26 (SPEC-4) — wrap when the IR gate says the value may be
    // non-primitive AND the attribute position renders as text (not a
    // component prop / form-control property / structural object). Calls the
    // synthesized class method `rozieDisplay` (Task 2), flips the gate flag.
    if (
      attr.wrapForDisplay &&
      shouldWrapAttrBinding(attr.name, attr.expression, ctx, elementTagName)
    ) {
      // 260608-sya — whole-value attribute binding: route through the
      // synthesized `rozieAttr` class method (delegating to inline
      // `__rozieAttr`) so a nullish value DROPS the attribute, matching Vue's
      // `:attr` semantics. `false` still stringifies (preserves a11y). The
      // interpolated-segment branch below stays on `rozieDisplay`. Sets the
      // same display-wrap flag so both `__rozieDisplay` + `__rozieAttr` inline.
      //
      // The drop MUST use the `[attr.NAME]` binding form (ɵɵattribute →
      // removeAttribute on null). A PROPERTY binding `[title]="null"` does NOT
      // drop — Angular's renderer does `el.title = null`, which the DOM coerces
      // to the string "null" (renders `title="null"`, worse than `title=""`).
      // `resolveBindingName` already returns `attr.*` for aria-/data-; force it
      // here for property-bindable names (title/id/alt/href/placeholder/…) too,
      // so every wrapped generic attribute drops uniformly. This branch is
      // HTML-host-only (shouldWrapAttrBinding excludes component/self tags), so
      // forcing the attribute form is always correct here — it also matches
      // Vue's setAttribute-based `patchAttr` for these positions. `expr` is left
      // computed with the original `bindingName` (its only effect is the
      // hoisted double-read accessor name), so the expression stays identical.
      if (ctx.hasDisplayWrap) ctx.hasDisplayWrap.value = true;
      const attrDropName = bindingName.startsWith('attr.') ? bindingName : `attr.${attr.name}`;
      return `[${attrDropName}]="rozieAttr(${expr})"`;
    }
    // Quick 260802-v1v seam 3 (Angular half) — a RAW read of a
    // `null`-defaulted prop (`title={{ $props.maybeNullProp }}` /
    // `:title="$props.maybeNullProp"`) is provably primitive
    // (`wrapForDisplay=false`), so the branch above never runs for it and it
    // fell through to the plain property-binding return below — the exact
    // "PROPERTY binding `[title]="null"` does NOT drop" hazard that branch's
    // own comment documents, just not gated for this shape. Route it through
    // the SAME force-`[attr.NAME]` + `rozieAttr` drop, gated on
    // `shouldWrapAttrBinding` so component/self-tag props, form-control
    // value/checked, and boolean attrs stay untouched (byte-identical) —
    // same position-gating the `wrapForDisplay` branch above uses.
    if (
      isNullablePropRead(attr.expression, ctx.ir) &&
      shouldWrapAttrBinding(attr.name, attr.expression, ctx, elementTagName)
    ) {
      if (ctx.hasDisplayWrap) ctx.hasDisplayWrap.value = true;
      const attrDropName = bindingName.startsWith('attr.') ? bindingName : `attr.${attr.name}`;
      return `[${attrDropName}]="rozieAttr(${expr})"`;
    }
    // Quick task 260711-tgk — additive carve-out: a `:style` binding whose
    // expression is PROVABLY a string emits [attr.style]= (setAttribute, raw
    // string, tolerant browser CSS parser) instead of [style]= (ɵɵstyleMap,
    // which corrupts on a `;;` empty declaration). See
    // isProvablyStringStyleExpression for the full rationale and the
    // sole-style-contributor reachability guarantee. Object-valued and
    // non-provably-string `:style` fall through unchanged to [style]=.
    if (attr.name === 'style' && isProvablyStringStyleExpression(attr.expression)) {
      return `[attr.style]="${expr}"`;
    }
    // A `:class` whose value may be (or hold) an object/nested array inside a
    // list — which native `[class]` drops — is flattened through the
    // synthesized `rozieClass` class method (delegating to the
    // `@rozie/runtime-angular` export; emitAngular adds both when the template
    // contains the `rozieClass(` sentinel). Shapes Angular already handles
    // bind unwrapped, unchanged. See isNativeClassValue.
    if (bindingName === 'class' && !isNativeClassValue(attr.expression)) {
      return `[class]="rozieClass(${expr})"`;
    }
    return `[${bindingName}]="${expr}"`;
  }

  // interpolated: simplify single-binding-segment to direct property binding.
  if (attr.segments.length === 1 && attr.segments[0]!.kind === 'binding') {
    const seg = attr.segments[0]! as {
      kind: 'binding';
      expression: t.Expression;
      deps: unknown;
      wrapForDisplay?: boolean;
    };
    const bindingName = resolveBindingName(attr.name, ctx);
    const expr = lowerBoundAttrExpression(seg.expression, ctx, bindingName);
    // Phase 26 (SPEC-4) — class/attr interpolation reduced to a single binding
    // segment (e.g. `class="{{ $data.x }}"`). Same position-aware wrap gate.
    if (
      seg.wrapForDisplay &&
      shouldWrapAttrBinding(attr.name, seg.expression, ctx, elementTagName)
    ) {
      if (ctx.hasDisplayWrap) ctx.hasDisplayWrap.value = true;
      return `[${bindingName}]="rozieDisplay(${expr})"`;
    }
    return `[${bindingName}]="${expr}"`;
  }

  // Multi-segment — render as Angular property-binding with template literal.
  const lit = renderInterpolatedTemplateLiteral(attr.segments, ctx);
  const bindingName = resolveBindingName(attr.name, ctx);
  return `[${bindingName}]="\`${lit}\`"`;
}

/**
 * A static attribute on a component tag whose kebab name camelizes to a
 * DECLARED input of the callee takes that input's name; anything else (no
 * declaration list, no match, a plain host attribute) passes through verbatim.
 */
function resolveStaticComponentAttrName(name: string, ctx: EmitAttrCtx): string {
  if (!isComponentTag(ctx) || !name.includes('-')) return name;
  const declared = ctx.producerProps;
  if (declared === undefined || declared.length === 0 || declared.includes(name)) return name;
  const camel = kebabToCamel(name);
  return declared.includes(camel) ? camel : name;
}

function isComponentTag(ctx: EmitAttrCtx): boolean {
  return ctx.elementTagKind === 'component' || ctx.elementTagKind === 'self';
}

/**
 * Convert a single AttributeBinding into a JS expression string suitable for
 * inclusion in an array (used by class merge below).
 */
function attrToArraySegment(attr: AttributeBinding, ctx: EmitAttrCtx): string {
  // Phase 07.3 Wave 3 stub — twoWayBinding never participates in class/style
  // array merge (it's a component-prop binding, not an attribute aggregator).
  if (attr.kind === 'twoWayBinding') {
    throw new Error(
      `Angular target: twoWayBinding not valid in class/style array context (Phase 07.3 Wave 3 Plan 07.3-05).`,
    );
  }
  if (attr.kind === 'static') {
    return JSON.stringify(attr.value);
  }
  if (attr.kind === 'binding') {
    return rewriteTemplateExpression(attr.expression, ctx.ir, {
      collisionRenames: ctx.collisionRenames,
      loopBindings: ctx.loopBindings,
      cvaModelProp: ctx.cvaModelProp,
      cvaMergeDisabled: ctx.cvaMergeDisabled,
      nonNullReads: ctx.nonNullReads,
    });
  }
  if (attr.kind === 'spreadBinding') {
    // Phase 14 — `spreadBinding` is the name-less kind: it never reaches a
    // class/style merge (no name to coalesce on). Unreachable; mirrors the
    // `twoWayBinding` guard above.
    throw new Error(
      `Angular target: spreadBinding not valid in class/style array context (Phase 14).`,
    );
  }
  if (attr.segments.length === 1 && attr.segments[0]!.kind === 'binding') {
    const seg = attr.segments[0]! as { kind: 'binding'; expression: t.Expression; deps: unknown };
    return rewriteTemplateExpression(seg.expression, ctx.ir, {
      collisionRenames: ctx.collisionRenames,
      loopBindings: ctx.loopBindings,
      cvaModelProp: ctx.cvaModelProp,
      cvaMergeDisabled: ctx.cvaMergeDisabled,
      nonNullReads: ctx.nonNullReads,
    });
  }
  return '`' + renderInterpolatedTemplateLiteral(attr.segments, ctx) + '`';
}

/**
 * Emit ALL attributes on an element as a single space-separated string.
 * Handles class/style merge for multi-attr cases via Angular's `[ngClass]`
 * binding that accepts an object/array.
 */
export function emitAttributes(
  attrs: AttributeBinding[],
  ctx: EmitAttrCtx,
  elementTagName: string,
): string {
  if (attrs.length === 0) return '';

  // Group by name to detect class/style merges. Phase 14 — `spreadBinding`
  // is the name-less kind: it never participates in class/style merging, so
  // it is excluded from the duplicate-name count.
  const counts = new Map<string, number>();
  for (const a of attrs) {
    if (a.kind === 'spreadBinding') continue;
    if (a.name === 'r-html') continue;
    counts.set(a.name, (counts.get(a.name) ?? 0) + 1);
  }

  // Plan 14-05 R6 — does the element have an explicit `class`/`style` binding?
  // When so, a `class`/`style` key inside an `r-bind` LITERAL must be folded
  // into the [ngClass]/[ngStyle] merge path (not spread via applyAttrs, which
  // would imperatively overwrite the explicit class/style on every effect run).
  const hasExplicitClass = (counts.get('class') ?? 0) > 0;
  const hasExplicitStyle = (counts.get('style') ?? 0) > 0;

  // Plan 14-05 R6 — synthesise extra `class`/`style` AttributeBindings from any
  // `r-bind` LITERAL that carries those keys, so the existing class/style merge
  // path sees both the explicit binding(s) AND the literal's value as merge
  // sources. Mirrors the Vue/Svelte 14-04 pattern; preserves positional
  // last-wins (Pitfall 2) by adopting the spread's source position.
  const literalClassBindings = new Map<AttributeBinding, AttributeBinding>();
  const literalStyleBindings = new Map<AttributeBinding, AttributeBinding>();
  for (const a of attrs) {
    if (a.kind !== 'spreadBinding') continue;
    const { classValue, styleValue } = extractLiteralClassStyleFromAngularSpread(a);
    if (hasExplicitClass && classValue !== null) {
      literalClassBindings.set(a, {
        kind: 'binding',
        name: 'class',
        expression: classValue,
        deps: [],
        sourceLoc: a.sourceLoc,
      });
      counts.set('class', (counts.get('class') ?? 0) + 1);
    }
    if (hasExplicitStyle && styleValue !== null) {
      literalStyleBindings.set(a, {
        kind: 'binding',
        name: 'style',
        expression: styleValue,
        deps: [],
        sourceLoc: a.sourceLoc,
      });
      counts.set('style', (counts.get('style') ?? 0) + 1);
    }
  }

  const out: string[] = [];
  const consumed = new WeakSet<AttributeBinding>();

  for (const a of attrs) {
    if (consumed.has(a)) continue;

    // Plan 14-05 — the name-less `spreadBinding` goes straight to
    // `emitSingleAttr` (which lowers it via the effect()+Renderer2 mechanism),
    // bypassing the class/style name-merge logic that would read its absent
    // `.name`. When a sibling explicit class/style exists, the literal's
    // class/style is folded into the merge below; `emitSpreadBinding` drops
    // those keys from the spread's `rest` (so applyAttrs doesn't apply them).
    if (a.kind === 'spreadBinding') {
      const dropClass = literalClassBindings.has(a);
      const dropStyle = literalStyleBindings.has(a);
      const rendered = emitSpreadBinding(a, ctx, dropClass || dropStyle);
      out.push(rendered);
      consumed.add(a);
      continue;
    }

    if (a.name === 'r-html') continue;

    // class= merge: multiple class attrs combine via Angular's [ngClass].
    // Plan 14-05 R6 — includes synthetic bindings extracted from r-bind
    // LITERAL spreads.
    if (a.name === 'class' && (counts.get('class') ?? 0) > 1) {
      const sameName: AttributeBinding[] = [];
      for (const src of attrs) {
        if (src.kind === 'spreadBinding') {
          const synthetic = literalClassBindings.get(src);
          if (synthetic) sameName.push(synthetic);
        } else if (src.name === 'class') {
          sameName.push(src);
          consumed.add(src);
        }
      }
      // Static classes stay as `class="..."`; dynamic merges to `[ngClass]`.
      const staticParts: string[] = [];
      const dynamicParts: string[] = [];
      const dynamicSources: AttributeBinding[] = [];
      for (const x of sameName) {
        if (x.kind === 'static') {
          staticParts.push(x.value);
        } else {
          dynamicParts.push(attrToArraySegment(x, ctx));
          dynamicSources.push(x);
        }
      }
      if (staticParts.length > 0) {
        out.push(staticAttr('class', 'class', staticParts.join(' ')));
      }
      if (dynamicParts.length > 0) {
        // Multiple dynamic class bindings — merge into Angular's [ngClass].
        // The merged value is an Angular expression; emit it VERBATIM into the
        // double-quoted attribute, exactly as the single-binding path does
        // (emitSingleAttr emits `[${bindingName}]="${expr}"` with no escaping).
        // attrToArraySegment produces single-quoted string literals
        // (`{ 'is-readonly': … }`), so the value never collides with the `"`
        // attribute delimiter.
        //
        // Earlier revisions escaped this value — first HTML-entity (`&quot;`),
        // then backslash (`\'`, "WR-06"). Both were wrong: a `"`-delimited HTML
        // attribute needs NO escaping of `'`, and `\'` is invalid in an Angular
        // expression — the object key `{ 'is-readonly': … }` became
        // `{ \'is-readonly\': … }` → Angular template parse error → the
        // component fell back to a runtime `@Component` decorator (no AOT
        // `ɵcmp`) → "JIT compiler unavailable" at runtime (TipTap/Uppy·angular).
        //
        // NgClass takes string array entries only (an object entry throws), so
        // unless every source is a shape it already handles — one plain object
        // or provable string, or several provable strings — the sources are
        // flattened by `rozieClass(...)` into one class string (see
        // isNativeClassValue / the matching emitSingleAttr branch).
        const sources = dynamicSources.map(classSourceExpression);
        const native =
          sources.length === 1
            ? sources[0] === 'string' || isNativeClassValue(sources[0]!)
            : sources.every((src) => src === 'string' || isProvablyStringStyleExpression(src));
        if (!native) {
          out.push(`[ngClass]="rozieClass(${dynamicParts.join(', ')})"`);
        } else if (dynamicParts.length === 1) {
          out.push(`[ngClass]="${dynamicParts[0]!}"`);
        } else {
          out.push(`[ngClass]="[${dynamicParts.join(', ')}]"`);
        }
      }
      continue;
    }

    // style= merge similarly via [ngStyle].
    // Plan 14-05 R6 — includes synthetic bindings extracted from r-bind
    // LITERAL spreads.
    if (a.name === 'style' && (counts.get('style') ?? 0) > 1) {
      const sameName: AttributeBinding[] = [];
      for (const src of attrs) {
        if (src.kind === 'spreadBinding') {
          const synthetic = literalStyleBindings.get(src);
          if (synthetic) sameName.push(synthetic);
        } else if (src.name === 'style') {
          sameName.push(src);
          consumed.add(src);
        }
      }
      const staticParts: string[] = [];
      const dynamicParts: string[] = [];
      for (const x of sameName) {
        if (x.kind === 'static') {
          staticParts.push(x.value);
        } else {
          dynamicParts.push(attrToArraySegment(x, ctx));
        }
      }
      if (staticParts.length > 0) {
        out.push(staticAttr('style', 'style', staticParts.join(';')));
      }
      if (dynamicParts.length > 0) {
        // Emit the merged [ngStyle] expression verbatim — same rationale as the
        // [ngClass] block above (no escaping; the value is a single-quoted
        // Angular expression that never collides with the `"` delimiter).
        if (dynamicParts.length === 1) {
          out.push(`[ngStyle]="${dynamicParts[0]!}"`);
        } else {
          out.push(`[ngStyle]="[${dynamicParts.join(', ')}]"`);
        }
      }
      continue;
    }

    const rendered = emitSingleAttr(a, ctx, elementTagName);
    if (rendered !== null) out.push(rendered);
    consumed.add(a);
  }

  return out.join(' ');
}

/** Detect r-html attribute on an element. */
export function findRHtml(attrs: AttributeBinding[]): { expression: t.Expression } | null {
  for (const a of attrs) {
    // Phase 14 — `spreadBinding` is the name-less kind; skip before `.name`.
    if (a.kind === 'spreadBinding') continue;
    if (a.name !== 'r-html') continue;
    if (a.kind === 'binding') return { expression: a.expression };
  }
  return null;
}

/** Detect r-show attribute. Returns the expression node or null. */
export function findRShow(attrs: AttributeBinding[]): { expression: t.Expression } | null {
  for (const a of attrs) {
    // Phase 14 — `spreadBinding` is the name-less kind; skip before `.name`.
    if (a.kind === 'spreadBinding') continue;
    if (a.name !== 'r-show') continue;
    if (a.kind === 'binding') return { expression: a.expression };
  }
  return null;
}
