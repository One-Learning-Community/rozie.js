/**
 * emitTemplateAttribute — Solid target (P2 complete implementation).
 *
 * Renders an element's AttributeBinding[] as JSX-attribute strings for Solid.
 *
 * Key differences from React target:
 *   - `class=` stays as `class=` (Solid supports `class` natively — NO className)
 *   - `ref="foo"` → `ref={(el) => { fooRef = el; }}` (callback form, NOT useRef)
 *   - Signal reads in bindings go through rewriteTemplateExpression (which calls name())
 *   - No CSS Modules: class token lookups use plain string values (no styles.X)
 *   - Custom component props pass through normally (camelCase per D-141)
 *
 * Consumed upstream (not emitted as attributes):
 *   - r-* directives (r-if/r-else/r-else-if/r-for/r-show/r-html/r-text/r-model)
 *   - @event handlers (consumed by emitTemplateEvent)
 *   - :key (consumed by emitLoop's key expression)
 *
 * @experimental — shape may change before v1.0
 */
import * as t from '@babel/types';
import type { AttributeBinding, Diagnostic, IRComponent, ListenerSpreadIR } from '@rozie/core';
import { RozieErrorCode } from '@rozie/core';
import postcss from 'postcss';
import { resolveComponentRefs } from '../../../../core/src/codegen/resolveComponentRefs.js';
import type {
  RuntimeSolidImportCollector,
  SolidImportCollector,
} from '../rewrite/collectSolidImports.js';
import type { ScopeAccessorParams } from '../rewrite/rewriteTemplateExpression.js';
import { rewriteTemplateExpression } from '../rewrite/rewriteTemplateExpression.js';
import type { NarrowedReads } from '../rewrite/rewriteTemplateExpression.js';
import { resolveTwoWayTarget } from './resolveTwoWayTarget.js';
import { decodeAttributeValue, jsxAttrString } from '../../../../core/src/emit/jsxBoundaryWhitespace.js';

export interface EmitAttrCtx {
  ir: IRComponent;
  collectors: { solid: SolidImportCollector; runtime: RuntimeSolidImportCollector };
  /**
   * Loop-scoped accessor identifiers — see EmitNodeCtx.invokeAccessors.
   * Threaded so `:key="keyFor(item, index)"` lowers to `keyFor(item, index())`
   * inside a `<For>` loop body where `index` is a Solid Accessor.
   */
  invokeAccessors?: ReadonlySet<string> | undefined;
  /**
   * Spike-012 NEW-4 — keyless-`<For>` raw item aliases in scope; threaded so an
   * attribute binding using a loop var (`:title="item"`) stays bare when it
   * shadows a `$computed` (see `EmitNodeCtx.loopValueBindings`).
   */
  loopValueBindings?: ReadonlySet<string> | undefined;
  /**
   * Phase 33 / REQ-26 — reactive-portal scope-accessor map, threaded from the
   * EmitNodeCtx so attribute bindings inside a reactive portal fill body
   * (`:data-selected`, `:data-label`, `:class`, …) rewrite scope-param reads to
   * `<accessor>().<prop>` (in-place re-render). Undefined everywhere else.
   */
  scopeAccessorParams?: ScopeAccessorParams | undefined;
  /**
   * SN-1 (quick 261019-ti9) — component-state reads narrowed by enclosing gated
   * `<Show>` callbacks (see `EmitNodeCtx.narrowedReads`). Threaded so attribute
   * bindings inside a gated branch read the `NonNullable` accessor. Undefined
   * everywhere else (byte-identical back-compat).
   */
  narrowedReads?: NarrowedReads | undefined;
  /**
   * Phase 26 — host element tagKind + tagName. The `rozieDisplay` wrap (SPEC-4)
   * applies ONLY where a binding renders as attribute TEXT on an HTML host.
   * Component/self-tag prop bindings pass the value structurally (no wrap), and
   * `value`/`checked` on a form input are controlled-input props (no wrap).
   */
  elementTagKind?: 'html' | 'component' | 'self';
  tagName?: string;
  /**
   * Quick task 260812-2ur — the callee's declared prop names, threaded from
   * `TemplateElementIR.producerProps` (populated by `threadParamTypes` when
   * the composed child resolved and declares at least one prop). Absent for
   * native elements and unresolved callees — which is exactly what makes the
   * kebab-preservation fallback path the default.
   */
  producerProps?: readonly string[] | undefined;
}

/** Form-input tags whose `value`/`checked` are controlled-input PROPERTIES. */
const FORM_INPUT_TAGS = new Set(['input', 'textarea', 'select']);

/**
 * CR-02 — HTML attributes whose value is a `boolean` (mirror of the React/Svelte
 * sets). A boolean-attr binding is never display TEXT; wrapping it feeds a
 * string into a boolean prop ("false"-is-truthy flip) and diverges from Lit. */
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
 * Phase 26 — does a `wrapForDisplay`-flagged attribute binding render as
 * attribute TEXT (where `[object Object]` would surface)? See the React twin.
 */
function shouldWrapAttrBinding(name: string, expr: t.Expression, ctx: EmitAttrCtx): boolean {
  if (ctx.elementTagKind === 'component' || ctx.elementTagKind === 'self') return false;
  // CR-02 — Boolean HTML attrs are not display text; always raw (matches Lit).
  if (BOOLEAN_HTML_ATTRS.has(name.toLowerCase())) return false;
  if (
    (name === 'value' || name === 'checked') &&
    ctx.tagName !== undefined &&
    FORM_INPUT_TAGS.has(ctx.tagName)
  ) {
    return false;
  }
  // `style` is a structural OBJECT prop in Solid (not attribute text) — wrapping
  // would JSON-stringify the style object and break it.
  if (name === 'style') return false;
  // An object-expression binding (`:style="{...}"`, `:class="{...}"`) is
  // structural, not display text — never wrap.
  if (t.isObjectExpression(expr)) return false;
  return true;
}

/**
 * Names consumed upstream — these should never appear in emitted attrs.
 */
function isConsumedAttribute(name: string): boolean {
  if (name.startsWith('@')) return true;
  if (name === 'r-if' || name === 'r-else-if' || name === 'r-else') return true;
  if (name === 'r-for' || name === 'r-show' || name === 'r-html' || name === 'r-text') return true;
  if (name === 'r-model') return true;
  if (name === 'key' || name === ':key') return true;
  return false;
}

/**
 * Map of HTML attribute names that need special-casing in Solid JSX.
 * NOTE: Unlike React, Solid DOES support `class` directly. We still camelCase
 * most event/property-style attributes but class stays as class.
 *
 * Solid supports both `tabindex` and `tabIndex` but we normalize to the
 * JS-property form for consistency with the React target's snapshot output.
 */
const HTML_TO_SOLID_ATTR: Readonly<Record<string, string>> = {
  tabindex: 'tabIndex',
  readonly: 'readOnly',
  maxlength: 'maxLength',
  minlength: 'minLength',
  for: 'for', // Solid: <label for="..."> stays as `for`
  contenteditable: 'contentEditable',
  // Quick 260802-v1v seam 5 — solid-js@1.9.12/types/jsx.d.ts:1233 declares
  // lowercase `spellcheck` and NO `spellCheck`. Native-lowercase passthrough,
  // same pattern as the `autocapitalize` entry one line below. Do NOT
  // "helpfully" re-camelCase this to match React's HTML_TO_JSX_ATTR — Solid's
  // JSX intrinsics disagree with React's here.
  spellcheck: 'spellcheck',
  autofocus: 'autofocus',
  autocomplete: 'autocomplete',
  autocapitalize: 'autocapitalize',
  inputmode: 'inputMode',
  enterkeyhint: 'enterKeyHint',
  formaction: 'formAction',
  formenctype: 'formEnctype',
  formmethod: 'formMethod',
  formnovalidate: 'formNoValidate',
  formtarget: 'formTarget',
  novalidate: 'noValidate',
  crossorigin: 'crossOrigin',
  referrerpolicy: 'referrerPolicy',
  srcset: 'srcSet',
  usemap: 'useMap',
  rowspan: 'rowSpan',
  colspan: 'colSpan',
  cellpadding: 'cellPadding',
  cellspacing: 'cellSpacing',
  frameborder: 'frameBorder',
  marginheight: 'marginHeight',
  marginwidth: 'marginWidth',
  allowfullscreen: 'allowFullScreen',
  acceptcharset: 'acceptCharset',
  itemprop: 'itemProp',
  itemscope: 'itemScope',
  itemtype: 'itemType',
  itemid: 'itemID',
  itemref: 'itemRef',
  hreflang: 'hrefLang',
  longdesc: 'longDesc',
  datetime: 'dateTime',
  defaultchecked: 'defaultChecked',
  defaultvalue: 'defaultValue',
};

const NUMERIC_HTML_ATTRS: ReadonlySet<string> = new Set([
  'tabindex',
  'maxlength',
  'minlength',
  'rowspan',
  'colspan',
  'size',
  'cols',
  'rows',
  'span',
  'start',
]);

/**
 * Phase 63 wave-8 (C2) — ARIA attributes typed `Booleanish | undefined` in Solid's JSX
 * (`boolean | "false" | "true" | undefined`) that a `.rozie` author may bind with a
 * NULLISH-droppable form — `aria-expanded` on a treegrid group row:
 * `rowIsGrouped(row) ? !!rowIsExpanded(row) : null`. Solid's `rozieAttr` widens that to
 * `string | undefined`, which fails the strict `Booleanish` slot (TS2322) — unlike Solid's
 * loosely-typed numeric ARIA (`aria-level`/`aria-rowindex` accept `string`, so they stay on
 * the `rozieAttr` path). Emit the `(expr) ?? undefined` form so the value types
 * `boolean | undefined` AND a `null`/`undefined` drops the attribute. A provably-boolean
 * `!!x` binding is `wrapForDisplay=false` and never reaches here (raw emit, byte-unchanged).
 */
const BOOLEAN_NULLISH_ARIA_ATTRS: ReadonlySet<string> = new Set([
  // Pure-`Booleanish` ARIA attributes (Solid's JSX types each `boolean | 'false'
  // | 'true' | undefined`). A nullish-branch boolean binding (`cond ? !!x : null`)
  // routed through `rozieAttr` widens to `string` → TS2322.
  'aria-atomic',
  'aria-busy',
  'aria-disabled',
  'aria-expanded',
  'aria-grabbed',
  'aria-hidden',
  'aria-modal',
  'aria-multiline',
  'aria-multiselectable',
  'aria-readonly',
  'aria-required',
  'aria-selected',
  // Tristate ARIA attributes (`boolean | 'false' | 'mixed' | 'true' | undefined`);
  // a `boolean | undefined` value from `(expr) ?? undefined` is assignable.
  'aria-checked',
  'aria-pressed',
]);

/**
 * Does the attribute expression have a `null`/`undefined` branch? `aria-expanded` only needs
 * the `(expr) ?? undefined` rescue when its value can be `boolean | null` — `rozieAttr` widens
 * the BOOLEAN part to `string` (TS2322). A NON-nullish STRING form (`cond ? 'true' : 'false'`)
 * is already correctly typed by `rozieAttr`, so it stays on the existing path (no drift).
 */
function isNullishLiteralExpr(e: t.Expression): boolean {
  return t.isNullLiteral(e) || (t.isIdentifier(e) && e.name === 'undefined');
}
function hasNullishBranch(expr: t.Expression): boolean {
  if (isNullishLiteralExpr(expr)) return true;
  if (t.isConditionalExpression(expr)) {
    return hasNullishBranch(expr.consequent) || hasNullishBranch(expr.alternate);
  }
  return false;
}

/**
 * Translate a bare DOM attribute name (lowercased) to its Solid JSX prop name.
 * For non-mapped names, returns the input unchanged.
 *
 * Quick 260803-swj (seam 1): the alias table applies ONLY to actual DOM
 * elements (`elementTagKind === 'html'`, the default when unset). A
 * `<Component>` custom prop that happens to share a name with an HTML
 * attribute (`readonly`, `tabindex`, `contenteditable`, …) must pass through
 * VERBATIM — the child's `splitProps` key list is built from its `ir.props`,
 * so aliasing here silently breaks the binding (`<Child :readonly="x" />`
 * emitted `readOnly={x}`, which a child declaring `readonly` never receives).
 *
 * This is a straight port of the React twin, which fixed the identical shape
 * after a VR failure — see `react/src/emit/emitTemplateAttribute.ts:349-353`
 * (quick 260711-i5m, editor-owns-focus contract). The two files stay
 * structurally parallel.
 */
function htmlAttrToSolidName(
  name: string,
  elementTagKind?: 'html' | 'component' | 'self',
  producerProps?: readonly string[],
): string {
  // Quick task 260812-2ur — declared-prop resolution front-runs the
  // component/self verbatim return, so a PLAIN kebab-spelled attribute
  // (`aria-label="str"`) bound on a composed child that DECLARES `ariaLabel`
  // reaches the declared prop. No hit → verbatim, exactly as before.
  const declared = resolveDeclaredProp(name, elementTagKind, producerProps);
  if (declared !== null) return declared;
  if (elementTagKind === 'component' || elementTagKind === 'self') return name;
  const lower = name.toLowerCase();
  return HTML_TO_SOLID_ATTR[lower] ?? name;
}

/**
 * Quick task 260812-2ur — resolve a bound attribute name against the composed
 * callee's DECLARED prop list (`EmitAttrCtx.producerProps`, threaded from
 * `TemplateElementIR.producerProps`). Returns the matching DECLARED prop name
 * — so the callee's own `splitProps` key list (built from its `ir.props`)
 * receives it, never a locally-recomputed camelization — or null to fall
 * through to the current logic untouched (260811-trz's D-05/D-06
 * resolve-then-fallback shape).
 *
 * Semantics (identical across react/svelte/solid):
 *   1. Null unless the tag kind is component or self.
 *   2. Null when the declared-prop list is absent or empty.
 *   3. Exact match against a declared name wins first.
 *   4. Otherwise match a declared name equal to the kebab-to-camel transform
 *      of the bare name.
 *
 * Rule 3 is what preserves byte-identity for everything that is not
 * hyphenated: a single-word bound name can only ever match itself (its
 * kebab-to-camel transform is the identity), so it emits the same string it
 * emits today — do NOT "simplify" the exact-first ordering away. Prior art:
 * Angular's `emitTemplateAttribute.ts` camelizes UNCONDITIONALLY on component
 * tags (which is why Angular delivered `ariaLabel` all along); this is the
 * declaration-gated form of that rule — the file-header "KEBAB PASSTHROUGH"
 * rule still applies verbatim to native elements and to genuine passthrough
 * attributes (no declared match / unresolved callee).
 */
function resolveDeclaredProp(
  bareName: string,
  elementTagKind?: 'html' | 'component' | 'self',
  producerProps?: readonly string[],
): string | null {
  if (elementTagKind !== 'component' && elementTagKind !== 'self') return null;
  if (producerProps === undefined || producerProps.length === 0) return null;
  for (const declared of producerProps) {
    if (declared === bareName) return declared;
  }
  const camel = bareName.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
  for (const declared of producerProps) {
    if (declared === camel) return declared;
  }
  return null;
}

/**
 * Phase 65 (Class 1 / SC-1) — is `expr` a RAW read of a `null`-defaulted prop
 * (`$props.ariaLabel` where `<props>` declares `ariaLabel: { default: null }`)?
 *
 * The prop interface type is widened with `| null` (Phase 16 R1) so the
 * `local.ariaLabel` read is `string | null`; bound RAW to Solid's
 * `string | undefined` JSX attribute slot that produces a TS2322 — the exact gap
 * the wrapped sibling (`aria-controls={rozieAttr(listId())}`) avoids. Gated
 * STRICTLY on a resolved null-default prop read so a non-nullable prop read /
 * literal stays byte-identical (dist-parity is the oracle).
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
 * Phase 14 D-04 — the magic accessor whose `r-bind` spread is EXEMPT from key
 * normalization. A `$attrs` cluster already carries target-native keys.
 */
function isAttrsIdentifier(expr: t.Expression): boolean {
  return t.isIdentifier(expr, { name: '$attrs' });
}

/**
 * Phase 14 SECURITY (T-14-06) — keys that must never reach the emitted object
 * from an author-controlled `r-bind` literal.
 */
const FORBIDDEN_SPREAD_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

/**
 * Read an ObjectProperty's static key name, or null when the key is not a
 * statically-knowable Identifier / StringLiteral.
 */
function staticPropKey(prop: t.ObjectProperty): string | null {
  if (t.isIdentifier(prop.key) && !prop.computed) return prop.key.name;
  if (t.isStringLiteral(prop.key)) return prop.key.value;
  return null;
}

/**
 * Phase 14 D-03 — compile-time r-bind key remap for the Solid target.
 *
 * This map is INTENTIONALLY DISTINCT from `HTML_TO_SOLID_ATTR` (the generic
 * attribute-name map): for a `r-bind` LITERAL object, `for` MUST become
 * `htmlFor` to align with the runtime `normalizeAttrs` helper and with the
 * React-DOM-shared property names that Solid honors when used as a JSX
 * prop. (`HTML_TO_SOLID_ATTR.for` keeps `for` for `<label for="...">` —
 * a different code path; conflating the two would silently break consumers
 * who spread `for: 'input-id'` through `r-bind`.)
 *
 * Solid keeps `class` as `class` (Solid JSX native) — `class` is NOT in this
 * table.
 */
const RBIND_HTML_TO_SOLID_ATTR: Readonly<Record<string, string>> = {
  for: 'htmlFor',
  tabindex: 'tabIndex',
  readonly: 'readOnly',
  maxlength: 'maxLength',
  minlength: 'minLength',
  colspan: 'colSpan',
  rowspan: 'rowSpan',
  contenteditable: 'contentEditable',
  // Quick 260802-v1v seam 5 — same native-lowercase correction as
  // HTML_TO_SOLID_ATTR above; solid-js's jsx.d.ts has no `spellCheck`.
  spellcheck: 'spellcheck',
  crossorigin: 'crossOrigin',
  inputmode: 'inputMode',
  enterkeyhint: 'enterKeyHint',
  formaction: 'formAction',
  formenctype: 'formEnctype',
  formmethod: 'formMethod',
  formnovalidate: 'formNoValidate',
  formtarget: 'formTarget',
  referrerpolicy: 'referrerPolicy',
  srcset: 'srcSet',
  enctype: 'encType',
  novalidate: 'noValidate',
  usemap: 'useMap',
  acceptcharset: 'acceptCharset',
  hreflang: 'hrefLang',
  datetime: 'dateTime',
};

/**
 * Phase 14 D-03 — compile-time key remap of an `r-bind` LITERAL object for the
 * Solid target. Returns a NEW ObjectExpression (IR never mutated) with the
 * HTML-shape keys renamed to Solid-JSX naming, `class` KEPT (Solid difference),
 * and `__proto__`/`constructor`/`prototype` keys SKIPPED (T-14-06).
 *
 * Quick 260804-4cy: the alias table applies ONLY to real DOM elements
 * (`elementTagKind === 'html'`, the default when unset). On a `<Component>` tag
 * the literal's keys reach the child's `splitProps` key list, which is built
 * from the child's `ir.props` — so `<Child r-bind="{ readonly: true }" />`
 * emitting `{...{ readOnly: true }}` is a SILENT prop loss for a child that
 * declared `readonly`. Component keys must pass through VERBATIM.
 *
 * This is the THIRD and final member of the component-tag rename class:
 *   260711-i5m — react `:attr` (`react/…/emitTemplateAttribute.ts:349-353`)
 *   260803-swj — solid `:attr` (`htmlAttrToSolidName`, `:269-276` above)
 *   260804-4cy — react + solid `r-bind` literal (here)
 *
 * PARITY, not invention — the other four targets already emit these keys
 * verbatim on a component tag. Vue and Svelte explicitly document "no key remap
 * is applied here (D-03 is React/Solid-only)" (`vue:420-421`, `svelte:427-428`);
 * Angular hands the literal to `__rozieApplyAttrs` unremapped; Lit defers the
 * forbidden-key strip to the `rozieSpread` runtime directive.
 *
 * SCOPE FENCES:
 *   - The `FORBIDDEN_SPREAD_KEYS` strip (T-14-06) stays ABOVE the gate and is
 *     therefore unconditional on every tag kind — a security guard, not a
 *     naming concern.
 *   - `class` and `style` are absent from `RBIND_HTML_TO_SOLID_ATTR` (see its
 *     comment above), so `splitClassStyleFromLiteral` is provably unaffected by
 *     this gate and is NOT touched.
 *   - The DYNAMIC `r-bind` path is now gated too (quick 260804-f15): it selects
 *     `normalizeComponentAttrs` over `normalizeAttrs` on a component/self tag.
 *     That needed a new runtime export — the helper performs its own
 *     `FORBIDDEN_KEYS` strip, so un-wrapping the call would have traded the
 *     naming bug for a pollution regression. See `emitSpread` below. The
 *     literal/dynamic asymmetry this comment used to record is CLOSED.
 *   - `opaqueSpreadClassReadExpr` (the R6 opaque-spread class merge, below) is
 *     deliberately NOT touched by the f15 gate. It is a SECOND dynamic call
 *     site, reached only when an element has BOTH an explicit `:class` AND a
 *     dynamic non-`$attrs` `r-bind`, and it is already tag-kind-agnostic: it
 *     reads `.class` off the RAW expression precisely because
 *     `SOLID_ATTR_KEY_MAP` omits `class`. The new helper also leaves `class`
 *     alone, so the read stays correct by construction — zero diff.
 */
function remapObjectKeysSolid(
  obj: t.ObjectExpression,
  elementTagKind?: 'html' | 'component' | 'self',
): t.ObjectExpression {
  const cloned = t.cloneNode(obj, true, false) as t.ObjectExpression;
  const kept: t.ObjectExpression['properties'] = [];
  for (const prop of cloned.properties) {
    if (!t.isObjectProperty(prop)) {
      kept.push(prop);
      continue;
    }
    const keyName = staticPropKey(prop);
    if (keyName !== null && FORBIDDEN_SPREAD_KEYS.has(keyName)) {
      continue;
    }
    if (keyName !== null) {
      // r-bind uses a distinct remap table — see comment on
      // RBIND_HTML_TO_SOLID_ATTR for why this is NOT htmlAttrToSolidName.
      // Quick 260804-4cy — DOM elements only; a component's keys pass through.
      const mapped =
        elementTagKind === 'component' || elementTagKind === 'self'
          ? keyName
          : (RBIND_HTML_TO_SOLID_ATTR[keyName.toLowerCase()] ?? keyName);
      if (mapped !== keyName) {
        prop.key = t.identifier(mapped);
        prop.computed = false;
      }
    }
    kept.push(prop);
  }
  cloned.properties = kept;
  return cloned;
}

/**
 * Phase 14 R6 — split an `r-bind` LITERAL into (class-value, style-value, rest).
 * Operates on the ALREADY-REMAPPED object (Solid key for class is still `class`).
 */
function splitClassStyleFromLiteral(obj: t.ObjectExpression): {
  classValue: t.Expression | null;
  styleValue: t.Expression | null;
  rest: t.ObjectExpression;
} {
  let classValue: t.Expression | null = null;
  let styleValue: t.Expression | null = null;
  const restProps: t.ObjectExpression['properties'] = [];
  for (const prop of obj.properties) {
    if (t.isObjectProperty(prop)) {
      const keyName = staticPropKey(prop);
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

function colonPropToSolidName(
  name: string,
  elementTagKind?: 'html' | 'component' | 'self',
  producerProps?: readonly string[],
): string {
  const bare = name.startsWith(':') ? name.slice(1) : name;
  // Quick task 260812-2ur — declared-prop resolution front-runs the aria-/
  // data- preservation: on a composed component tag whose callee DECLARES a
  // matching prop (exact, then kebab→camel equivalence), the declared name
  // wins. No hit → the current logic below runs untouched (resolve-then-
  // fallback, 260811-trz D-05/D-06). See `resolveDeclaredProp` for why this
  // cannot change the shape of any non-hyphenated attribute.
  const declared = resolveDeclaredProp(bare, elementTagKind, producerProps);
  if (declared !== null) return declared;
  if (bare.startsWith('aria-') || bare.startsWith('data-')) return bare;
  let out = bare;
  // kebab→camel runs on EVERY tag kind — `:my-prop` → `myProp` is the
  // component-prop convention (D-141), and React performs the same conversion
  // BEFORE its own gate (`react/…/emitTemplateAttribute.ts:373-378`).
  if (out.includes('-')) {
    out = out.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
  }
  // Apply the HTML→Solid alias map — native DOM elements only (see
  // `htmlAttrToSolidName`).
  return htmlAttrToSolidName(out, elementTagKind);
}

// A line break in a static attribute value is written as `&#10;` (JSX decodes it): kept as a
// real line break, the output's re-indent added spaces after it, inside the value.
// A JSX attribute string has no backslash escapes (fix round 1, F10): `\` is literal, so it is
// written as is, and a `"` is written as `&quot;` (JSX decodes character references).
// Fix round 3 (R4): the value is decoded with HTML attribute rules first and written with only
// the references JSX reads correctly (core `jsxAttrString`).
function escapeJsxAttrLiteral(s: string): string {
  return jsxAttrString(s);
}

function capitalize(name: string): string {
  if (name.length === 0) return name;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Bundle of rewrite knobs threaded from the attribute-emit ctx into every
 * `rewriteTemplateExpression` call. `invokeAccessors` is the loop-index accessor
 * set; `scopeAccessorParams` is the Phase-33 reactive-portal scope-accessor map
 * (Solid-only; undefined on every non-reactive-portal-fill path → byte-identical
 * back-compat emit).
 */
type RenderExprOpts = {
  invokeAccessors?: ReadonlySet<string> | undefined;
  loopValueBindings?: ReadonlySet<string> | undefined;
  scopeAccessorParams?: ScopeAccessorParams | undefined;
  narrowedReads?: NarrowedReads | undefined;
};

function renderExpr(expr: t.Expression, ir: IRComponent, opts?: RenderExprOpts): string {
  return rewriteTemplateExpression(expr, ir, {
    invokeAccessors: opts?.invokeAccessors,
    loopValueBindings: opts?.loopValueBindings,
    scopeAccessorParams: opts?.scopeAccessorParams,
    narrowedReads: opts?.narrowedReads,
  });
}

/**
 * Solid has no CSS Modules pipeline — class tokens are emitted as plain
 * string literals (no styles.X lookups).
 */
// Fix round 3 (R6): a static class value is HTML, decoded (attribute rules) into the JS string.
function renderStaticClassValue(className: string): string {
  return JSON.stringify(decodeAttributeValue(className));
}

/**
 * Compose class= value from one or more class attrs.
 */
function composeClassValue(
  attrs: AttributeBinding[],
  ir: IRComponent,
  exprOpts?: RenderExprOpts,
  // Phase 26 — runtime collector so a non-primitive class interpolation can
  // register the `rozieDisplay` import when it wraps (SPEC-4).
  runtime?: RuntimeSolidImportCollector,
): string {
  // Single static → plain string
  if (attrs.length === 1 && attrs[0]!.kind === 'static') {
    return renderStaticClassValue(attrs[0]!.value);
  }

  // Single binding (object-form) — emit as clsx equivalent
  if (attrs.length === 1 && attrs[0]!.kind === 'binding') {
    const a = attrs[0]!;
    if (t.isObjectExpression(a.expression)) {
      // Object form: { active: isActive } → rozieClass({ active: isActive() })
      // so it renders a space-joined string for `class=`. We never emit a
      // separate `classList=` (Solid's className setter would clobber it when a
      // static class coexists — the systemic class/classList conflict).
      runtime?.add('rozieClass');
      return `rozieClass(${renderExpr(a.expression, ir, exprOpts)})`;
    }
    // A non-provably-string single `:class` binding (array/identifier/member/
    // call/conditional — `wrapForDisplay=true`) is normalized through
    // `rozieClass` (quick task 260620-kby) so an array/object class value
    // renders a valid space-joined string instead of `a,b` / `[object Object]`.
    // `rozieClass(...)` stays the DIRECT binding-site value (never a hoisted
    // const) so Solid fine-grained reactivity re-reads it. Provably-string
    // bindings (`wrapForDisplay=false`) AND template literals (provably a
    // string — `wrapForDisplay=true` only because the IR checker doesn't model
    // template literals) stay byte-identical (raw renderExpr).
    if (a.wrapForDisplay && !t.isTemplateLiteral(a.expression)) {
      runtime?.add('rozieClass');
      return `rozieClass(${renderExpr(a.expression, ir, exprOpts)})`;
    }
    return renderExpr(a.expression, ir, exprOpts);
  }

  // Single interpolated — backtick template
  if (attrs.length === 1 && attrs[0]!.kind === 'interpolated') {
    const a = attrs[0]!;
    let lit = '';
    for (const seg of a.segments) {
      if (seg.kind === 'static') {
        lit += decodeAttributeValue(seg.text).replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\r?\n/g, '\\n'); // B11: line break as an escape, out of reach of the re-indent. R6: decoded like every static attribute part (fix round 3)
      } else {
        // Phase 26 (D-06/SPEC-4) — wrap a non-primitive class interpolation.
        const segCode = renderExpr(seg.expression, ir, exprOpts);
        if (seg.wrapForDisplay) {
          runtime?.add('rozieDisplay');
          lit += '${rozieDisplay(' + segCode + ')}';
        } else {
          lit += '${' + segCode + '}';
        }
      }
    }
    return '`' + lit + '`';
  }

  // Multi-source — join with spaces using template literal or string concat
  const parts: string[] = [];
  for (const a of attrs) {
    if (a.kind === 'twoWayBinding') {
      // Phase 07.3 Wave 3 stub — twoWayBinding never appears in a class merge.
      throw new Error(
        `Solid target: twoWayBinding not valid in class array context (Phase 07.3 Wave 3 Plan 07.3-07).`,
      );
    } else if (a.kind === 'static') {
      parts.push(renderStaticClassValue(a.value));
    } else if (a.kind === 'binding') {
      // Parenthesize the binding expression before it joins the `+ " " +`
      // string concat below. A bare `:class` expression can be any JS
      // expression — a ternary (`x ? 'a' : 'b'`), a logical-or, etc. — whose
      // operators bind LOOSER than `+`. Without the wrap,
      // `"static" + " " + node.type.name === 'x' ? 'a' : 'b'` reparses (by JS
      // precedence: + > == > ?:) as `(("static "+node.type.name)==='x') ? …`,
      // silently dropping the static class and the intended branch. The wrap
      // isolates the binding as one operand. (Single-source bindings emit via
      // the early-return path above and are already self-delimited.)
      //
      // A non-provably-string merge member (`wrapForDisplay=true`) is normalized
      // through `rozieClass` (quick task 260620-kby) — a self-delimited call, so
      // it needs no extra parens in the `+ " " +` concat. Provably-string
      // members AND template literals (provably a string) stay the
      // byte-identical parenthesized raw form.
      if (
        (a.wrapForDisplay || t.isObjectExpression(a.expression)) &&
        !t.isTemplateLiteral(a.expression)
      ) {
        // Object-form `:class` and other non-provably-string bindings normalize
        // through rozieClass (clsx-style) so they join the class string as a
        // valid space-joined token list — never a separate classList=.
        runtime?.add('rozieClass');
        parts.push(`rozieClass(${renderExpr(a.expression, ir, exprOpts)})`);
      } else {
        parts.push(`(${renderExpr(a.expression, ir, exprOpts)})`);
      }
    } else if (a.kind === 'spreadBinding') {
      // Phase 14 — `spreadBinding` is the name-less kind: it never reaches a
      // class merge (no name to coalesce on). Unreachable; mirrors the
      // `twoWayBinding` guard above.
      throw new Error(`Solid target: spreadBinding not valid in class array context (Phase 14).`);
    } else {
      let lit = '';
      for (const seg of a.segments) {
        if (seg.kind === 'static') {
          lit += decodeAttributeValue(seg.text).replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\r?\n/g, '\\n'); // B11: line break as an escape, out of reach of the re-indent. R6: decoded like every static attribute part (fix round 3)
        } else {
          // Phase 26 (D-06/SPEC-4) — wrap a non-primitive class interpolation.
          const segCode = renderExpr(seg.expression, ir, exprOpts);
          if (seg.wrapForDisplay) {
            runtime?.add('rozieDisplay');
            lit += '${rozieDisplay(' + segCode + ')}';
          } else {
            lit += '${' + segCode + '}';
          }
        }
      }
      parts.push('`' + lit + '`');
    }
  }
  if (parts.length === 1) return parts[0]!;
  return parts.join(' + " " + ');
}

/**
 * Phase 14 — `spreadBinding` is the name-less `AttributeBinding` kind (D-07):
 * it never participates in class name-bucketing and is skipped here.
 * `emitAttributes` emits it directly as a JSX spread (`{...<expr>}`).
 */
function bucket(attrs: AttributeBinding[]): Map<string, AttributeBinding[]> {
  const map = new Map<string, AttributeBinding[]>();
  for (const a of attrs) {
    if (a.kind === 'spreadBinding') continue;
    const list = map.get(a.name) ?? [];
    list.push(a);
    map.set(a.name, list);
  }
  return map;
}

/**
 * Derive a Solid style-object key from a kebab-case CSS property name.
 *
 * KEBAB PASSTHROUGH (do NOT camelCase) — Solid diverges from React here.
 * Solid applies object-form `style` keys via
 * `CSSStyleDeclaration.setProperty(key, value)`, which requires kebab-case CSS
 * property names. A camelCased key (`paddingLeft`) is a SILENT no-op: the
 * declaration is dropped and nothing is applied. So the emitted Solid style
 * object must preserve the RAW kebab property name verbatim.
 *
 * This is the compile-time counterpart of quick task 260629-lb6 SEAM 3, which
 * fixed the same camelCase bug in the RUNTIME path
 * (`@rozie/runtime-solid`'s `parseInlineStyle.ts` / `toStyleObjectKey`). That
 * runtime camelCaser stays as-is for its React-shaped consumers; this
 * compile-time seam (quick task 260629-rsl) must NOT camelCase.
 *
 * Quoting is the consumer's job: `lowerStringLiteralStyle` (the single call
 * site) JSON.stringify-quotes any key that is not a valid JS identifier. So:
 *   background      →  background       (identifier → unquoted, byte-identical)
 *   padding-left    →  "padding-left"   (quoted kebab; setProperty honors it)
 *   -webkit-mask    →  "-webkit-mask"   (quoted kebab; setProperty honors it)
 *   --custom-prop   →  "--custom-prop"  (quoted; CSS custom property passes through)
 */
function cssPropToStyleKey(prop: string): string {
  return prop;
}

/**
 * Lower a string-LITERAL `:style` value at compile time. PostCSS-parses the
 * declaration list and renders a JSX object-expression — byte-identical in
 * shape to object-form `:style`. When a declaration carries `!important`,
 * a ROZ083 WARN is collected (Solid's object form silently drops it).
 *
 * Spike 004 locked decision #8: v1 is syntactic-parse only — a malformed
 * style string surfaces as a ROZ080 diagnostic (caught here, never a raw
 * PostCSS throw).
 */
function lowerStringLiteralStyle(
  sourceLoc: AttributeBinding['sourceLoc'],
  literal: string,
): { jsx: string; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const props: string[] = [];
  let root: ReturnType<typeof postcss.parse>;
  try {
    root = postcss.parse(literal);
  } catch (err) {
    // Malformed inline-style literal (e.g. an unclosed `url(` or stray brace).
    // Surface a ROZ080 rather than letting the raw PostCSS exception abort the
    // whole compile; fall back to an empty style object so the emitted
    // component still type-checks.
    diagnostics.push({
      code: RozieErrorCode.STYLE_PARSE_ERROR,
      severity: 'error',
      message:
        `Could not parse inline \`style\` string ${JSON.stringify(literal)}: ` +
        `${err instanceof Error ? err.message : String(err)}`,
      loc: sourceLoc,
    });
    return { jsx: 'style={{}}', diagnostics };
  }
  root.walkDecls((decl) => {
    const key = cssPropToStyleKey(decl.prop);
    const keyOut = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
    if (decl.important) {
      diagnostics.push({
        code: RozieErrorCode.STYLE_IMPORTANT_DROPPED_IN_STYLE_OBJECT,
        severity: 'warning',
        message:
          `\`!important\` on \`${decl.prop}\` is dropped by Solid's style-object form. ` +
          `Solid silently ignores \`!important\` in inline style objects.`,
        loc: sourceLoc,
      });
    }
    props.push(`${keyOut}: ${JSON.stringify(decl.value)}`);
  });
  const objBody = props.length > 0 ? `{ ${props.join(', ')} }` : '{}';
  return { jsx: `style={${objBody}}`, diagnostics };
}

function emitNonClassAttribute(
  attr: AttributeBinding,
  ctx: EmitAttrCtx,
): { jsx: string; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];

  // ref="name" → ref={(el) => { fooRef = el; }}
  // Solid uses a callback ref (not useRef). The variable is declared at top of
  // component body as `let fooRef: HTMLElement | null = null;` by emitScript.
  if (attr.kind === 'static' && attr.name === 'ref') {
    const refNames = new Set(ctx.ir.refs.map((r) => r.name));
    if (refNames.has(attr.value)) {
      const varName = attr.value + 'Ref';
      // Phase 66 (D-2 Handle-INTERFACE route, SC-1): a ref on a `<components>`-
      // composed CHILD declares `<Name>Handle | null` (emitScript.ts carve-out),
      // so the callback cast MUST match the Handle type — else the assignment
      // `childRef = el as HTMLElement` is a type error (TS2741/TS2352: HTMLElement
      // is not the child handle). The shared resolver returns the child's local
      // name for a composed ref; DOM refs are ABSENT → the `dialog`/HTMLElement
      // cast below runs unchanged (inertness/byte-identity carve-out).
      const componentLocalName = resolveComponentRefs(ctx.ir).get(attr.value);
      // Emitter-hardening backlog item #4 — this callback-cast site is an
      // 8th duplicate of the tag→element-type map (not in the original 7-site
      // table; found while verifying this fix against the current emitter).
      // It MUST agree with emitScript.ts's `let fooRef: <domType> | null`
      // declaration or the cast narrows to the wrong type under strict tsc.
      let domType = 'HTMLElement';
      switch (ctx.tagName?.toLowerCase()) {
        case 'dialog':
          domType = 'HTMLDialogElement';
          break;
        case 'img':
          domType = 'HTMLImageElement';
          break;
        case 'ul':
          domType = 'HTMLUListElement';
          break;
        case 'li':
          domType = 'HTMLLIElement';
          break;
      }
      const castType = componentLocalName !== undefined ? `${componentLocalName}Handle` : domType;
      return { jsx: `ref={(el) => { ${varName} = el as ${castType}; }}`, diagnostics };
    }
    // Unknown ref — pass through as static
  }

  // bare `style="k1: v1; k2: v2"` static → object form. Mirrors React's
  // matching emit path (Phase 14-06 ThemedButtonConsumer divergence): when a
  // child component is invoked with a string-form `style="..."` attribute,
  // the consumer's prop reaches the child as a STRING. The child's auto-
  // fallthrough spread (`{...attrs}`) then routes the string through Solid's
  // dom-expressions `style()` helper, which for string values does
  // `nodeStyle.cssText = value` — REPLACING the entire inline style and
  // wiping any wrapper-set `style={{...}}` defaults (the
  // `ThemedButtonConsumer · solid` matrix VR cell residual after Item 1:
  // wrapper's `--btn-fg: #ffffff` survived only via the `var(...)` fallback,
  // not via the inline style). Converting the string to an object literal
  // here ensures the child receives `props.style` as an object; Solid's
  // `style()` helper then iterates and `setProperty`s per key, MERGING with
  // the wrapper's defaults instead of clobbering them.
  if (attr.kind === 'static' && attr.name === 'style') {
    return lowerStringLiteralStyle(attr.sourceLoc, decodeAttributeValue(attr.value));
  }

  if (attr.kind === 'static') {
    // 260812-2ur — ctx.producerProps lets a declared prop win on component tags.
    const jsxName = htmlAttrToSolidName(attr.name, ctx.elementTagKind, ctx.producerProps);
    // Valueless boolean HTML attribute (`<input disabled>`) — emit the JSX
    // boolean form `disabled={true}` (not `disabled=""`, which is a STRING and
    // fails Solid's strict boolean-typed JSX prop, TS2322 "Type 'string' is
    // not assignable to type 'boolean'"). Straight port of the React target's
    // fix for the identical bug class (quick task 260520-w18 bug class 4,
    // `react/…/emitTemplateAttribute.ts:1256-1258`). The IR collapses a
    // genuinely-valueless attr and an explicit `attr=""` to the same
    // `{ kind: 'static', value: '' }` shape (lowerTemplate.ts's `attr.value ??
    // ''`), so the BOOLEAN_HTML_ATTRS name whitelist is the only safe signal —
    // `alt=""` is not in that set and stays a plain string literal.
    if (attr.value === '' && BOOLEAN_HTML_ATTRS.has(attr.name.toLowerCase())) {
      return { jsx: `${jsxName}={true}`, diagnostics };
    }
    if (NUMERIC_HTML_ATTRS.has(attr.name.toLowerCase()) && /^-?\d+(?:\.\d+)?$/.test(attr.value)) {
      return { jsx: `${jsxName}={${attr.value}}`, diagnostics };
    }
    return { jsx: `${jsxName}="${escapeJsxAttrLiteral(attr.value)}"`, diagnostics };
  }

  if (attr.kind === 'binding') {
    // `:style` special-case (Spike 004 string-form `:style` lowering).
    //   - ObjectExpression → leave to the generic binding emit below (Solid
    //     accepts object-form `style` natively; 260518-e2t object passthrough).
    //   - String LITERAL → PostCSS-parse at compile time, emit the object
    //     form (`style={{ ... }}`) — identical shape to object-form `:style`.
    //   - Dynamic (any other expr) → `style={parseInlineStyle(<expr>)}` +
    //     register the runtime helper import.
    if (attr.name === 'style') {
      if (t.isStringLiteral(attr.expression)) {
        return lowerStringLiteralStyle(attr.sourceLoc, attr.expression.value);
      }
      if (!t.isObjectExpression(attr.expression)) {
        ctx.collectors.runtime.add('parseInlineStyle');
        const exprCode = renderExpr(attr.expression, ctx.ir, {
          invokeAccessors: ctx.invokeAccessors,
          loopValueBindings: ctx.loopValueBindings,
          scopeAccessorParams: ctx.scopeAccessorParams,
          narrowedReads: ctx.narrowedReads,
        });
        return { jsx: `style={parseInlineStyle(${exprCode})}`, diagnostics };
      }
      // ObjectExpression falls through to the generic binding emit.
    }
    const jsxName = colonPropToSolidName(attr.name, ctx.elementTagKind, ctx.producerProps);
    const exprCode = renderExpr(attr.expression, ctx.ir, {
      invokeAccessors: ctx.invokeAccessors,
      loopValueBindings: ctx.loopValueBindings,
      scopeAccessorParams: ctx.scopeAccessorParams,
      narrowedReads: ctx.narrowedReads,
    });
    // Phase 26 (D-06/SPEC-4) — attribute-binding wrap on an HTML host attribute
    // text position only (structural component props / controlled-input props
    // are exempt). A non-primitive value renders portable JSON; raw otherwise
    // (SPEC-3). The wrap sits inside the JSX `{}` so the accessor read stays
    // tracked (A4).
    if (attr.wrapForDisplay && shouldWrapAttrBinding(attr.name, attr.expression, ctx)) {
      // Phase 63 wave-8 (C2) — a NULLISH-droppable boolean-enumerated ARIA attribute
      // (`aria-expanded` on a treegrid group row) types `Booleanish | undefined` in Solid's
      // strict JSX, which `rozieAttr` would string-widen (TS2322). Emit `(expr) ?? undefined`
      // so the value stays `boolean | undefined` AND a `null`/`undefined` drops the attribute.
      if (
        BOOLEAN_NULLISH_ARIA_ATTRS.has(attr.name.toLowerCase()) &&
        hasNullishBranch(attr.expression)
      ) {
        return { jsx: `${jsxName}={(${exprCode}) ?? undefined}`, diagnostics };
      }
      // 260608-sya — whole-value attribute binding: route through `rozieAttr`
      // so a nullish value DROPS the attribute (returns `undefined` → Solid
      // skips the setAttribute) instead of rendering `attr=""`, matching Vue's
      // `:attr` semantics. `false` still stringifies (preserves aria-/data-
      // a11y). Interpolated SEGMENTS stay on `rozieDisplay`.
      ctx.collectors.runtime.add('rozieAttr');
      return { jsx: `${jsxName}={rozieAttr(${exprCode})}`, diagnostics };
    }
    // Phase 65 (Class 1 / SC-1) — a RAW read of a `null`-defaulted prop typed
    // `T | null` (`aria-label={local.ariaLabel}`) is a TS2322 against Solid's
    // `string | undefined` attr slot. Route it through the SAME nullish-drop
    // machinery as the wrapped sibling (`aria-controls={rozieAttr(listId())}`):
    // `rozieAttr` (→ `T | undefined`) for string attrs, `(expr) ?? undefined`
    // for numeric / boolean-enum ARIA. Gated on a resolved null-default prop read
    // at an attribute-text position (shouldWrapAttrBinding) — a non-nullable prop
    // read, literal, component prop, controlled-input value, boolean attr, or
    // `style` stays RAW (byte-identical). wrapForDisplay reads already returned above.
    if (
      isNullablePropRead(attr.expression, ctx.ir) &&
      shouldWrapAttrBinding(attr.name, attr.expression, ctx)
    ) {
      if (
        NUMERIC_HTML_ATTRS.has(attr.name.toLowerCase()) ||
        BOOLEAN_NULLISH_ARIA_ATTRS.has(attr.name.toLowerCase())
      ) {
        return { jsx: `${jsxName}={(${exprCode}) ?? undefined}`, diagnostics };
      }
      ctx.collectors.runtime.add('rozieAttr');
      return { jsx: `${jsxName}={rozieAttr(${exprCode})}`, diagnostics };
    }
    return { jsx: `${jsxName}={${exprCode}}`, diagnostics };
  }

  if (attr.kind === 'twoWayBinding') {
    // Phase 07.3 D-01 — consumer-side `r-model:propName="expr"` emit.
    //
    // Solid shape: `${propName}={${local}()} on${Capitalize(propName)}Change={${setter}}`
    //
    // The Accessor invocation (`local()`) is the only structural difference
    // from React's emit — Solid signals expose the current value via a
    // callable Accessor (RESEARCH §Solid lines 179-184). The Setter is
    // passed as a bare identifier; downstream `_props.on${Cap}Change?.(v)`
    // is wired by createControllableSignal (runtime), not the consumer JSX.
    //
    // Event prop name follows the project-wide `on${Capitalize(propName)}Change`
    // convention (emitPropsInterface.ts:73, RESEARCH line 177).
    //
    // The IR-time validator (validateTwoWayBindings) has already rejected
    // invalid LHS shapes (ROZ949/950/951) before emit runs. resolveTwoWayTarget
    // returning null here is a defensive guard — fall back to a bare,
    // one-way binding so the build doesn't crash if validation was skipped
    // (e.g. unplugin pipeline edge cases).
    const target = resolveTwoWayTarget(attr.expression, ctx.ir);
    if (target === null) {
      const jsxNameFallback = colonPropToSolidName(attr.name, ctx.elementTagKind);
      const exprCodeFallback = renderExpr(attr.expression, ctx.ir, {
        invokeAccessors: ctx.invokeAccessors,
        loopValueBindings: ctx.loopValueBindings,
        scopeAccessorParams: ctx.scopeAccessorParams,
      });
      return { jsx: `${jsxNameFallback}={${exprCodeFallback}}`, diagnostics };
    }
    const { local, setter } = target;
    const jsxName = colonPropToSolidName(attr.name, ctx.elementTagKind);
    const eventProp = `on${capitalize(jsxName)}Change`;
    return {
      jsx: `${jsxName}={${local}()} ${eventProp}={${setter}}`,
      diagnostics,
    };
  }

  // Phase 14 — `spreadBinding` is handled in `emitAttributes` before this
  // function is ever called (the JSX `{...obj}` spread has no name to render
  // as a pair). This guard is for TS exhaustiveness only.
  if (attr.kind === 'spreadBinding') {
    return {
      jsx: `{...${renderExpr(attr.expression, ctx.ir, { invokeAccessors: ctx.invokeAccessors, loopValueBindings: ctx.loopValueBindings, scopeAccessorParams: ctx.scopeAccessorParams, narrowedReads: ctx.narrowedReads })}}`,
      diagnostics,
    };
  }

  // interpolated
  const jsxName = colonPropToSolidName(attr.name, ctx.elementTagKind);
  let lit = '';
  for (const seg of attr.segments) {
    if (seg.kind === 'static') {
      lit += decodeAttributeValue(seg.text).replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\r?\n/g, '\\n'); // B11: line break as an escape, out of reach of the re-indent. G3: references decoded — nothing decodes a JS string; R1: with attribute rules, so `&region=eu` stays as written
    } else {
      // Phase 26 (D-06/SPEC-4) — per-segment wrap for attribute interpolation.
      const segCode = renderExpr(seg.expression, ctx.ir, {
        invokeAccessors: ctx.invokeAccessors,
        loopValueBindings: ctx.loopValueBindings,
        scopeAccessorParams: ctx.scopeAccessorParams,
        narrowedReads: ctx.narrowedReads,
      });
      if (seg.wrapForDisplay) {
        ctx.collectors.runtime.add('rozieDisplay');
        lit += '${rozieDisplay(' + segCode + ')}';
      } else {
        lit += '${' + segCode + '}';
      }
    }
  }
  return { jsx: `${jsxName}={\`${lit}\`}`, diagnostics };
}

export interface EmitAttributesResult {
  jsx: string;
  diagnostics: Diagnostic[];
}

/**
 * Phase 14 D-03/D-04/R6 — render an `r-bind` spread for the Solid target.
 *
 * Three cases:
 *   - `$attrs` (bare Identifier) → `{...attrs}` — EXEMPT from key normalization
 *     (D-04). `rewriteTemplateExpression` rewrites the `$attrs` accessor.
 *   - LITERAL ObjectExpression  → keys remapped at compile time (`class` is
 *     KEPT for Solid; `for`→`htmlFor`, …); `__proto__`/`constructor`/`prototype`
 *     skipped. R6: when the element ALSO has an explicit `class` binding, the
 *     literal's `class` is extracted upstream and only `rest` is spread here.
 *   - DYNAMIC (any other expr)  → gated on tag kind (quick 260804-f15):
 *       html          → `{...normalizeAttrs(<expr>)}`
 *       component/self→ `{...normalizeComponentAttrs(<expr>)}`
 *     The chosen runtime import is collected. Both helpers perform the SAME
 *     `FORBIDDEN_KEYS` strip from the same shared const; they differ only in
 *     whether `SOLID_ATTR_KEY_MAP` is applied. Un-wrapping to a bare
 *     `{...expr}` on a component tag was NOT an option — it would trade the
 *     naming bug for a prototype-pollution regression (T-14-05).
 *
 * KNOWN LIMITATION (RESEARCH Open Question 1 / Assumption A4) — for a DYNAMIC
 * `r-bind` object the keys are NOT known at compile time, so a `class`/`style`
 * key inside a dynamic spread CANNOT be extracted into the class merge. Per
 * RESEARCH Option (a) this is an accepted v1 limitation: Solid's own JSX
 * `{...obj}` last-wins ordering applies. The R6 acceptance fixture uses a
 * LITERAL `r-bind`, so the literal path is the mandatory one and is fully
 * merge-correct.
 */
function emitSpread(
  attr: Extract<AttributeBinding, { kind: 'spreadBinding' }>,
  ctx: EmitAttrCtx,
  /** When the element has an explicit `class` binding, the literal's class is
   *  extracted upstream — emit only the `rest`. */
  hasExplicitClass: boolean,
): string {
  if (isAttrsIdentifier(attr.expression)) {
    // D-04 — $attrs spread, no key normalization.
    return `{...${renderExpr(attr.expression, ctx.ir, { invokeAccessors: ctx.invokeAccessors, loopValueBindings: ctx.loopValueBindings, scopeAccessorParams: ctx.scopeAccessorParams, narrowedReads: ctx.narrowedReads })}}`;
  }
  if (t.isObjectExpression(attr.expression)) {
    // D-03 LITERAL — compile-time key remap, zero runtime cost.
    // Quick 260804-4cy — gated on tag kind; component keys pass through.
    const remapped = remapObjectKeysSolid(attr.expression, ctx.elementTagKind);
    if (hasExplicitClass) {
      const { rest } = splitClassStyleFromLiteral(remapped);
      return `{...${renderExpr(rest, ctx.ir, { invokeAccessors: ctx.invokeAccessors, loopValueBindings: ctx.loopValueBindings, scopeAccessorParams: ctx.scopeAccessorParams, narrowedReads: ctx.narrowedReads })}}`;
    }
    return `{...${renderExpr(remapped, ctx.ir, { invokeAccessors: ctx.invokeAccessors, loopValueBindings: ctx.loopValueBindings, scopeAccessorParams: ctx.scopeAccessorParams, narrowedReads: ctx.narrowedReads })}}`;
  }
  // D-03 DYNAMIC — runtime key remap.
  // Quick 260804-f15 — gated on tag kind, exactly like the LITERAL branch
  // above. A component tag receives the CHILD's declared prop names, so the DOM
  // alias table must not run; but a bare `{...expr}` would drop the runtime
  // `FORBIDDEN_KEYS` strip, so the gate selects a sibling helper that strips
  // identically (shared const) and aliases nothing, rather than un-wrapping.
  const isComponentTag = ctx.elementTagKind === 'component' || ctx.elementTagKind === 'self';
  const helper = isComponentTag ? 'normalizeComponentAttrs' : 'normalizeAttrs';
  ctx.collectors.runtime.add(helper);
  return `{...${helper}(${renderExpr(attr.expression, ctx.ir, { invokeAccessors: ctx.invokeAccessors, loopValueBindings: ctx.loopValueBindings, scopeAccessorParams: ctx.scopeAccessorParams, narrowedReads: ctx.narrowedReads })})}`;
}

/**
 * Phase 15 D-19 — the magic accessor whose `r-on` spread is EXEMPT from key
 * normalization. A `$listeners` cluster already carries Solid JSX listener-
 * prop names (the consumer wrote `onClick`, not `click`), so it is spread
 * verbatim. Mirrors `isAttrsIdentifier` (Phase 14 D-04).
 *
 * Both the synthesized auto-fallthrough push and an author-written
 * `r-on="$listeners"` lower to a bare `$listeners` Identifier — the emitter
 * cannot (and need not) distinguish them.
 */
function isListenersIdentifier(expr: t.Expression): boolean {
  return t.isIdentifier(expr, { name: '$listeners' });
}

/**
 * Phase 15 — emit a single `ListenerSpreadIR` as a standalone JSX spread.
 *
 * When the per-element R6 merge logic determines that no static handler
 * collides with this spread, the spread reaches the DOM unwrapped (or
 * remapped, for dynamic). When collisions exist, the spread is instead
 * routed through a single `mergeListeners(...)` call assembled by the
 * per-element walker.
 *
 *   - bare `$listeners` (D-19 exempt)  →  `{...$listeners}` — no remap
 *   - LITERAL ObjectExpression         →  per-key dispatcher emit handles
 *                                          this entirely
 *   - DYNAMIC expression               →  `{...normalizeListeners(<expr>)}`
 *                                          + runtime import collected
 */
export function emitListenerSpread(spread: ListenerSpreadIR, ctx: EmitAttrCtx): string {
  if (isListenersIdentifier(spread.expression)) {
    return `{...${renderExpr(spread.expression, ctx.ir, { invokeAccessors: ctx.invokeAccessors, loopValueBindings: ctx.loopValueBindings, scopeAccessorParams: ctx.scopeAccessorParams, narrowedReads: ctx.narrowedReads })}}`;
  }
  ctx.collectors.runtime.add('normalizeListeners');
  return `{...normalizeListeners(${renderExpr(spread.expression, ctx.ir, { invokeAccessors: ctx.invokeAccessors, loopValueBindings: ctx.loopValueBindings, scopeAccessorParams: ctx.scopeAccessorParams, narrowedReads: ctx.narrowedReads })})}`;
}

/**
 * Phase 15 — produce the source-text expression that builds an `r-on`
 * partial for inclusion in a `mergeListeners(...)` call.
 *
 *   - bare `$listeners` (D-19 exempt) → `pickListeners($listeners)` — see
 *      the R6-clobber bugfix note below
 *   - DYNAMIC expression              → `normalizeListeners(<expr>)`
 *
 * BUGFIX (quick 260926) — the bare `$listeners`/`$attrs` identifier lowers to
 * the SAME `attrs` rest-of-props bucket in Solid (Phase 16 D-19/D-04 — see
 * `hasBareAttrsSpread`'s doc comment). That bucket carries every UNDECLARED
 * pass-through key, not just listeners: `class`, `style`, `id`, `aria-*`,
 * `data-*`, … When this element ALSO has an `@event` handler, the caller
 * (`emitElementListeners`'s mixed/dynamic-merge case) builds a SINGLE
 * `mergeListeners(<events-partial>, <this-partial>)` call that is spread onto
 * the element AFTER its own already-computed `class=`/`style=` attribute.
 * `mergeListeners` copies every key of every partial (non-function values
 * last-wins), so handing it the RAW `attrs` bucket re-introduces
 * `attrs.class`/`attrs.style` UNMODIFIED at the tail of the JSX attribute
 * list — silently overwriting the class/style the emitter just merged one
 * attribute earlier. Confirmed by a solid-js 1.9.12 render audit: a
 * consumer's `class="consumer-class"` REPLACED `"rozie-dialog"` instead of
 * appending to it (dialog/switch/pagination/toast, everywhere this shape
 * occurs).
 *
 * `pickListeners` filters the bucket down to its `on*`-prefixed,
 * function-valued keys ONLY — the sole shape `mergeListeners` needs for R6
 * all-fire — before it re-enters the merge, so class/style/other pass-
 * through attrs (already delivered via the element's own spread/recompute)
 * are never seen a second time. This does NOT affect the standalone
 * `emitListenerSpread` (no-events) path just above: with no `@event`s there
 * is no `mergeListeners` call, `attrs` IS the sole attrs carrier, and it must
 * stay whole.
 */
export function emitListenerSpreadAsMergePartial(
  spread: ListenerSpreadIR,
  ctx: EmitAttrCtx,
): string {
  if (isListenersIdentifier(spread.expression)) {
    ctx.collectors.runtime.add('pickListeners');
    const exprCode = renderExpr(spread.expression, ctx.ir, {
      invokeAccessors: ctx.invokeAccessors,
      loopValueBindings: ctx.loopValueBindings,
      scopeAccessorParams: ctx.scopeAccessorParams,
      narrowedReads: ctx.narrowedReads,
    });
    return `pickListeners(${exprCode})`;
  }
  ctx.collectors.runtime.add('normalizeListeners');
  return `normalizeListeners(${renderExpr(spread.expression, ctx.ir, { invokeAccessors: ctx.invokeAccessors, loopValueBindings: ctx.loopValueBindings, scopeAccessorParams: ctx.scopeAccessorParams, narrowedReads: ctx.narrowedReads })})`;
}

/**
 * Phase 14 R6 — extract a `class`/`style` value from an `r-bind` LITERAL so it
 * can be folded into the element's merge paths. Returns null entries for a
 * `$attrs` spread or a dynamic spread.
 */
function extractLiteralClassStyle(
  attr: Extract<AttributeBinding, { kind: 'spreadBinding' }>,
  ctx: EmitAttrCtx,
): { classValue: t.Expression | null; styleValue: t.Expression | null } {
  if (isAttrsIdentifier(attr.expression) || !t.isObjectExpression(attr.expression)) {
    return { classValue: null, styleValue: null };
  }
  // Quick 260804-4cy — same tag-kind gate as `emitSpread`, so the object this
  // split sees is byte-identical to the one that gets spread. `class`/`style`
  // are absent from the alias table, so the split itself is unaffected (D-03).
  const remapped = remapObjectKeysSolid(attr.expression, ctx.elementTagKind);
  const { classValue, styleValue } = splitClassStyleFromLiteral(remapped);
  return { classValue, styleValue };
}

/**
 * Phase 14 R6 — Solid-specific opaque-spread class-merge support.
 *
 * Solid's JSX `{...spread}` semantics are *last-wins* per key — a `class` key
 * inside the spread silently overwrites an earlier explicit `class=` on the
 * same element. For an OPAQUE spread (`$attrs` from auto-fallthrough, or a
 * dynamic `r-bind="obj"`) we cannot extract the spread's `class` at compile
 * time, so we instead need to:
 *
 *   1. Emit the spread FIRST (preserves all non-class keys reaching the DOM).
 *   2. Re-emit `class=` AFTER the spread, with a runtime concat that reads
 *      the spread's `class` and appends it to our base class string.
 *
 * Returns the source-level expression code to read `class` from at runtime, or
 * null for a LITERAL spread (whose class is extracted at compile time elsewhere).
 *
 * `$attrs`            → `attrs.class`
 * Dynamic `r-bind`    → `(<rewritten expr>).class`
 * LITERAL `r-bind`    → null (handled by extractLiteralClassStyle path)
 */
function opaqueSpreadClassReadExpr(
  attr: Extract<AttributeBinding, { kind: 'spreadBinding' }>,
  ctx: EmitAttrCtx,
): string | null {
  if (t.isObjectExpression(attr.expression)) return null;
  if (isAttrsIdentifier(attr.expression)) {
    // `$attrs` lowers to `attrs` (the rest bucket from splitProps). Solid's
    // splitProps types the rest as `Omit<TProps, …declared>` — which does
    // NOT declare a `class` field on most wrappers, so a bare `attrs.class`
    // read fails TS2339 under solid-lint. Cast through `Record<string,
    // unknown>` then to `string | undefined` to keep the runtime read
    // identical while satisfying solid-lint's `tsc --noEmit` gate.
    return `((attrs as unknown as Record<string, unknown>).class as string | undefined)`;
  }
  // Dynamic — read `.class` off the source expression. `normalizeAttrs` does
  // not alter the `class` key for Solid (SOLID_ATTR_KEY_MAP omits `class`),
  // so reading from the raw expression matches the spread's `class` key.
  const exprCode = renderExpr(attr.expression, ctx.ir, {
    invokeAccessors: ctx.invokeAccessors,
    loopValueBindings: ctx.loopValueBindings,
    scopeAccessorParams: ctx.scopeAccessorParams,
    narrowedReads: ctx.narrowedReads,
  });
  return `((${exprCode}) as unknown as Record<string, unknown>)?.class as string | undefined`;
}

/**
 * BUGFIX (quick 260926) — the `style` twin of `opaqueSpreadClassReadExpr`.
 *
 * A root element that computes its OWN `style` (e.g. `:style="fillStyle"`)
 * AND carries an opaque attrs spread (`$attrs` auto-fallthrough, or a
 * dynamic `r-bind`) previously emitted `style={parseInlineStyle(fillStyle())}
 * {...attrs}` — `style=` BEFORE the spread, with no re-merge after. Solid's
 * compiler flattens same-element attrs/spreads into ONE `mergeProps(...)`
 * call where a LATER source's key always wins (see `web.js`'s `mergeProps`,
 * a plain later-source-wins property merge — it has no special-cased style/
 * class handling of its own); a consumer's pass-through `style` prop (an
 * UNDECLARED key, so it lands in the `attrs` rest bucket) therefore replaced
 * the component's own style OUTRIGHT instead of merging (verified: Slider's
 * `--rozie-slider-fill-*` custom properties were wiped by a consumer
 * `style` prop). Vue's fallthrough-attrs system merges class AND style by
 * design (`normalizeStyle([own, fallthrough])`, fallthrough wins per
 * OVERLAPPING key, own properties the consumer didn't set survive) — that is
 * the parity target: React/Solid's own hand-authored `class` merge already
 * matches it (own class + `attrs.class` are concatenated at emitAttributes'
 * post-spread `class=` re-emit, below); `style` never got the equivalent
 * treatment.
 *
 * Only the OPAQUE (non-literal) spread shapes are handled — the ONE shape
 * that actually occurs today (Slider/Resizable's bare `$attrs`
 * auto-fallthrough). A LITERAL `r-bind="{ style: {...} }"` spread's `style`
 * key is left untouched (existing behavior; `extractLiteralClassStyle`
 * already extracts it for FUTURE use but no current leaf exercises that
 * combination — extending it is out of scope for this bugfix).
 *
 * `$attrs`            → `attrs.style`
 * Dynamic `r-bind`    → `(<rewritten expr>).style`
 * LITERAL `r-bind`    → null (out of scope — see above)
 */
function opaqueSpreadStyleReadExpr(
  attr: Extract<AttributeBinding, { kind: 'spreadBinding' }>,
  ctx: EmitAttrCtx,
): string | null {
  if (t.isObjectExpression(attr.expression)) return null;
  if (isAttrsIdentifier(attr.expression)) {
    return `((attrs as unknown as Record<string, unknown>).style as string | JSX.CSSProperties | undefined)`;
  }
  const exprCode = renderExpr(attr.expression, ctx.ir, {
    invokeAccessors: ctx.invokeAccessors,
    loopValueBindings: ctx.loopValueBindings,
    scopeAccessorParams: ctx.scopeAccessorParams,
    narrowedReads: ctx.narrowedReads,
  });
  return `((${exprCode}) as unknown as Record<string, unknown>)?.style as string | JSX.CSSProperties | undefined`;
}

/**
 * Strip the outer JSX `style={...}` wrapper off an already-rendered `style`
 * attribute string, returning just the inner value expression source. Used
 * to re-wrap an existing style emit (object-literal, string-literal-parsed,
 * or `parseInlineStyle(<expr>)`) inside a `parseInlineStyle([<value>, …])`
 * array-merge without re-implementing every style emit shape.
 */
function extractStyleValueExpr(jsx: string): string {
  const match = jsx.match(/^style=\{([\s\S]*)\}$/);
  return match ? match[1]! : jsx;
}

/**
 * Top-level entry: emit all attributes for an element.
 * Buckets `class` and `:class` together for composition.
 * Skips consumed (r-* / @event / :key) attributes.
 */
export function emitAttributes(attrs: AttributeBinding[], ctx: EmitAttrCtx): EmitAttributesResult {
  const diagnostics: Diagnostic[] = [];
  if (attrs.length === 0) return { jsx: '', diagnostics };

  const buckets = bucket(attrs);
  const out: string[] = [];
  const consumed = new Set<AttributeBinding>();
  /**
   * R6 opaque-spread merge — when set, deferred `class={...}` emit appended
   * after spreads so JSX last-write ordering keeps our (merged) class wins.
   */
  let pendingPostSpreadClass: string | null = null;
  /** BUGFIX (quick 260926) — the `style` twin of `pendingPostSpreadClass`. */
  let pendingPostSpreadStyle: string | null = null;

  // Phase 14 R6 — does the element have an explicit `class` binding?
  const hasExplicitClass = (buckets.get('class')?.length ?? 0) > 0;
  // BUGFIX (quick 260926) — does the element have an explicit `style` binding?
  const hasExplicitStyle = (buckets.get('style')?.length ?? 0) > 0;

  // BUGFIX (quick 260926) — OPAQUE-spread style-merge (Slider/Resizable's
  // clobbered `--rozie-slider-fill-*` custom properties). Mirrors the class
  // merge just below, minus the LITERAL-spread extraction path (out of scope
  // — see `opaqueSpreadStyleReadExpr`'s doc comment).
  const opaqueSpreadStyleReads: string[] = [];
  if (hasExplicitStyle) {
    for (const a of attrs) {
      if (a.kind !== 'spreadBinding') continue;
      const readExpr = opaqueSpreadStyleReadExpr(a, ctx);
      if (readExpr !== null) opaqueSpreadStyleReads.push(readExpr);
    }
  }
  const needsPostSpreadStyle = opaqueSpreadStyleReads.length > 0;

  // Phase 14 R6 — synthesise extra `class` AttributeBindings from any `r-bind`
  // LITERAL that carries a `class` key, in spread source order, so the existing
  // class merge sees them.
  const literalClassBindings = new Map<AttributeBinding, AttributeBinding>();
  if (hasExplicitClass) {
    for (const a of attrs) {
      if (a.kind !== 'spreadBinding') continue;
      const { classValue } = extractLiteralClassStyle(a, ctx);
      if (classValue !== null) {
        literalClassBindings.set(a, {
          kind: 'binding',
          name: 'class',
          expression: classValue,
          deps: [],
          sourceLoc: a.sourceLoc,
        });
      }
    }
  }

  // Phase 14 R6 — OPAQUE-spread class-merge (Solid-specific). Solid's JSX
  // `{...spread}` is last-wins per key, so a spread's `class` silently
  // overwrites our explicit `class=` unless we re-emit `class=` AFTER the
  // spread with a runtime concat. Collect the source-level "read class"
  // expression for each opaque spread (in source order) so we can append it
  // to the base class value, AND emit the class attribute AFTER the spreads.
  const opaqueSpreadClassReads: string[] = [];
  if (hasExplicitClass) {
    for (const a of attrs) {
      if (a.kind !== 'spreadBinding') continue;
      if (literalClassBindings.has(a)) continue; // LITERAL — already extracted.
      const readExpr = opaqueSpreadClassReadExpr(a, ctx);
      if (readExpr !== null) opaqueSpreadClassReads.push(readExpr);
    }
  }
  const needsPostSpreadClass = opaqueSpreadClassReads.length > 0;

  for (const a of attrs) {
    if (consumed.has(a)) continue;

    // Phase 14 R2 / D-07 — the bare-spread `r-bind="<expr>"` form (and the
    // synthesized `$attrs` auto-fallthrough spread). Solid's native
    // attribute-spread idiom is the JSX spread `{...<obj>}`.
    if (a.kind === 'spreadBinding') {
      out.push(emitSpread(a, ctx, literalClassBindings.has(a)));
      consumed.add(a);
      continue;
    }

    if (isConsumedAttribute(a.name)) {
      consumed.add(a);
      continue;
    }

    // Solid uses `class=` not `className=`. Bucket ALL class attrs (static,
    // interpolated, string-binding, AND object-form `:class="{ active: x }"`)
    // into a SINGLE `class=` value. We deliberately do NOT emit a separate
    // `classList=`: Solid applies `class` via `el.className = …`, which WIPES
    // any classes a sibling `classList.toggle()` set on the same element — so an
    // element carrying both a static class and an object `:class` silently lost
    // its conditional classes. Object forms are normalized through `rozieClass`
    // (clsx-style: truthy keys → space-joined string) inside composeClassValue,
    // so they merge into the one class string instead of fighting it.
    if (a.name === 'class') {
      const bucketAttrs = buckets.get('class') ?? [];
      const classStrAttrs: AttributeBinding[] = [];
      // Walk the FULL attrs list to preserve source order — at each spread
      // position with a literal class, insert the synthetic class binding so
      // the R6 positional last-wins merge matches the author's source order.
      for (const src of attrs) {
        if (src.kind === 'spreadBinding') {
          const synthetic = literalClassBindings.get(src);
          if (synthetic) classStrAttrs.push(synthetic);
          continue;
        }
        if (!bucketAttrs.includes(src)) continue;
        if (consumed.has(src)) continue;
        classStrAttrs.push(src);
        consumed.add(src);
      }
      // Emit a single `class=` for all class sources (object forms wrapped in
      // rozieClass by composeClassValue).
      if (classStrAttrs.length > 0) {
        let classValue = composeClassValue(
          classStrAttrs,
          ctx.ir,
          {
            invokeAccessors: ctx.invokeAccessors,
            loopValueBindings: ctx.loopValueBindings,
            scopeAccessorParams: ctx.scopeAccessorParams,
            narrowedReads: ctx.narrowedReads,
          },
          ctx.collectors.runtime,
        );
        if (needsPostSpreadClass) {
          // R6 opaque-spread merge: append each opaque spread's class at the
          // tail of the value so an `extra-variant` from `$attrs` joins our
          // `btn primary` instead of overwriting it. The class attribute is
          // also DEFERRED past the spread emission below — we hold it in
          // `pendingPostSpreadClass` and append at the very end.
          for (const readExpr of opaqueSpreadClassReads) {
            classValue = `${classValue} + (${readExpr} ? " " + ${readExpr} : "")`;
          }
          pendingPostSpreadClass = `class={${classValue}}`;
        } else {
          out.push(`class={${classValue}}`);
        }
      }
      continue;
    }

    // BUGFIX (quick 260926) — `style` twin of the `class` bucket above. Only
    // engages when an opaque spread's `style` was actually found (Slider/
    // Resizable's shape); otherwise `style` falls through to the unchanged
    // generic emit path below, so every other component's output is
    // byte-identical.
    if (a.name === 'style' && needsPostSpreadStyle) {
      const result = emitNonClassAttribute(a, ctx);
      for (const d of result.diagnostics) diagnostics.push(d);
      ctx.collectors.runtime.add('parseInlineStyle');
      const ownValueExpr = extractStyleValueExpr(result.jsx);
      pendingPostSpreadStyle = `style={parseInlineStyle([${ownValueExpr}, ${opaqueSpreadStyleReads.join(', ')}])}`;
      consumed.add(a);
      continue;
    }

    const result = emitNonClassAttribute(a, ctx);
    out.push(result.jsx);
    for (const d of result.diagnostics) diagnostics.push(d);
    consumed.add(a);
  }

  // R6 opaque-spread merge: emit the deferred `class=`/`style=` AFTER all
  // attrs/spreads so it wins JSX's last-write ordering.
  if (pendingPostSpreadClass !== null) {
    out.push(pendingPostSpreadClass);
  }
  if (pendingPostSpreadStyle !== null) {
    out.push(pendingPostSpreadStyle);
  }

  // A native `<select>`'s `value` can only select an option it already holds,
  // and Solid sets it when the value changes, not when the options do: options
  // that arrive after the value left another option selected. The binding goes
  // through `rozieSelectValue` (in the element's ref), which re-applies it on
  // both.
  if (ctx.tagName === 'select') {
    const vi = out.findIndex((a) => a.startsWith('value={') && a.endsWith('}'));
    if (vi !== -1) {
      const expr = out[vi]!.slice('value={'.length, -1);
      out.splice(vi, 1);
      ctx.collectors.runtime.add('rozieSelectValue');
      const call = `rozieSelectValue(el as HTMLSelectElement, () => (${expr}));`;
      const ri = out.findIndex((a) => a.startsWith('ref={(el) => { '));
      if (ri !== -1) out[ri] = out[ri]!.replace('ref={(el) => { ', `ref={(el) => { ${call} `);
      else out.push(`ref={(el) => { ${call} }}`);
    }
  }
  return { jsx: out.join(' '), diagnostics };
}
