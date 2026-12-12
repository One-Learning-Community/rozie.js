/**
 * emitTemplateAttribute — Plan 04-03 Task 1 (React target).
 *
 * Renders an element's AttributeBinding[] as JSX-attribute strings.
 * Implements:
 *
 *   - D-55 — `class=` rewrites to `className=` (React idiom)
 *   - D-53 — single static class → `className={"x"}` (plain string literal)
 *   - D-54 — multi-static class → `className={"x y"}` (plain string literal)
 *   - D-37 — mustache-in-attribute → backtick template literal (plain tokens)
 *   - Pitfall 7 carryover — class + :class on same element merge into one className
 *   - Object-form `:class="{ active: x }"` → `className={clsx({ active: x })}`
 *     (auto-imports clsx from @rozie/runtime-react)
 *   - Pure-binding `:class="someExpr"` → `className={someExpr}` (emitted as-is for v1)
 *
 * Phase 25 — React no longer routes scoped `<style>` through CSS Modules; class
 * tokens emit as PLAIN string literals (never `styles.X` lookups). Attribute
 * scoping (`[data-rozie-s-HASH]`, applied by scopeCss) is the sole isolation
 * layer, matching the other five targets' native scoping.
 *   - kebab-case `:prop` → camelCase JSX attribute
 *   - r-* directives (r-if/r-else/r-else-if/r-for/r-show/r-html/r-text/r-model)
 *     are CONSUMED by emitTemplateElement, NOT emitted as attributes
 *   - @event attributes are CONSUMED by emitTemplateEvent, NOT emitted here
 *
 * Per RESEARCH Pattern 6 lines 699-718 (className composition cases).
 *
 * @experimental — shape may change before v1.0
 */

import type { GeneratorOptions } from '@babel/generator';
import _generate from '@babel/generator';
import * as t from '@babel/types';
import type {
  AttributeBinding,
  Diagnostic,
  IRComponent,
  ListenerSpreadIR,
  RefDecl,
} from '@rozie/core';
import { RozieErrorCode } from '@rozie/core';
import postcss from 'postcss';
import type {
  ReactImportCollector,
  RuntimeReactImportCollector,
} from '../rewrite/collectReactImports.js';
import { rewriteTemplateExpression } from '../rewrite/rewriteTemplateExpression.js';
import { resolveTwoWayTarget } from './resolveTwoWayTarget.js';
import { decodeAttributeValue, jsxAttrString } from '../../../../core/src/emit/jsxBoundaryWhitespace.js';

// CJS interop normalization.
type GenerateFn = typeof import('@babel/generator').default;
const generate: GenerateFn =
  typeof _generate === 'function'
    ? (_generate as GenerateFn)
    : (_generate as unknown as { default: GenerateFn }).default;

const GEN_OPTS: GeneratorOptions = { retainLines: false, compact: false };

function flattenInlineCode(code: string): string {
  return code
    .replace(/\s*\n\s*/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export interface EmitAttrCtx {
  ir: IRComponent;
  collectors: { react: ReactImportCollector; runtime: RuntimeReactImportCollector };
  /**
   * Phase 26 — the host element's tagKind + tagName. The `rozieDisplay` wrap
   * (SPEC-4) applies ONLY where a binding renders as attribute TEXT on an HTML
   * host element. Component/self-tag prop bindings (`<Child node={x} />`) pass
   * the value structurally and must NOT wrap, and `value`/`checked` on a form
   * input are controlled-input properties (boolean/value), not display text —
   * also exempt. Optional so legacy/test call sites default to "html"/no-wrap.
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

/**
 * Names that are CONSUMED upstream and never emitted as JSX attributes:
 *   - r-* control-flow directives (consumed by emitTemplateElement / emitConditional / emitLoop)
 *   - r-html / r-show / r-text / r-model (consumed by emitTemplateElement special-cases)
 *   - @event* (consumed by emitTemplateEvent)
 *   - :key (consumed by emitTemplateLoop's key= injection)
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
 * Map of HTML attribute names that React expects in non-standard casing.
 * Covers the long-tail of DOM attrs whose JSX prop name does NOT match the
 * lowercased HTML name 1:1 (React has historically followed JS DOM property
 * naming for these). Aria-* and data-* attributes are preserved hyphenated
 * and not listed here.
 */
const HTML_TO_JSX_ATTR: Readonly<Record<string, string>> = {
  tabindex: 'tabIndex',
  readonly: 'readOnly',
  maxlength: 'maxLength',
  minlength: 'minLength',
  for: 'htmlFor',
  class: 'className',
  contenteditable: 'contentEditable',
  spellcheck: 'spellCheck',
  autofocus: 'autoFocus',
  autocomplete: 'autoComplete',
  autocapitalize: 'autoCapitalize',
  // Quick 260802-v1v seam 5 — @types/react@18.3.28:2952 and @19.2.14:2833
  // both declare `autoCorrect?: string` and NO lowercase `autocorrect`.
  autocorrect: 'autoCorrect',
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

/**
 * HTML attribute names whose value should be coerced to a JSX numeric
 * expression rather than a string literal. e.g., `tabindex="-1"` → `tabIndex={-1}`.
 */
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
  // Numeric grid/treegrid ARIA attributes — React's `AriaAttributes` types these
  // `number | undefined`. A nullish-droppable binding (`x ? n : null`) routed through
  // `rozieAttr` widens to `string | undefined` → TS2322 against the `number` slot (the
  // data-table `aria-rowindex` class). The `?? undefined` numeric path preserves the
  // `number | undefined` type AND the nullish-drop (a `null`/`undefined` value → the JSX
  // omits the attribute), matching the `rozieAttr` drop without the string widening.
  'aria-rowindex',
  'aria-colindex',
  'aria-rowcount',
  'aria-colcount',
  'aria-level',
  // quick 261019-9g1 (add-on C) — the remaining numeric ARIA names React types
  // `number | undefined`: grid span, and the listbox/tree position set.
  'aria-colspan',
  'aria-rowspan',
  'aria-posinset',
  'aria-setsize',
  // LB6 SEAM 2 — the slider/resizable `aria-valuenow`/`aria-valuemin`/`aria-valuemax`
  // re-emit (sibling of the `aria-rowindex` class above). React types these
  // `number | undefined`; a number-typed call/member/logical expr now emits RAW
  // instead of `rozieAttr`-widening to `string | undefined`. (`aria-valuetext` is a
  // STRING in React and is deliberately NOT listed — it stays on the rozieAttr path.)
  'aria-valuenow',
  'aria-valuemin',
  'aria-valuemax',
]);

/**
 * ARIA attributes whose JSX prop type is `Booleanish | undefined` (the boolean-enumerated
 * ARIA shape `boolean | "true" | "false" | undefined`) and which a `.rozie` author may bind
 * with a NULLISH-droppable form — e.g. `aria-expanded` on a treegrid group row:
 * `rowIsGrouped(row) ? !!rowIsExpanded(row) : null` (drop the attribute on non-group rows).
 * Routing that ternary through `rozieAttr` widens it to `string | undefined`, which fails the
 * `Booleanish` slot (TS2322 — the BOOLEAN sibling of the `aria-rowindex`/`aria-level` NUMERIC
 * class in NUMERIC_HTML_ATTRS). The `?? undefined` form preserves `boolean | undefined` AND the
 * nullish-drop (a `null`/`undefined` value → `undefined` → JSX omits the attribute), matching
 * `rozieAttr`'s drop semantics without the string widening. A PROVABLY-boolean binding (`!!x`)
 * is `wrapForDisplay=false` and emits raw without reaching this branch, so the always-present
 * expander-button `aria-expanded={!!rowIsExpanded(row)}` form is byte-unchanged.
 */
const BOOLEAN_NULLISH_ARIA_ATTRS: ReadonlySet<string> = new Set([
  // Pure-`Booleanish` ARIA attributes (React `AriaAttributes` types each as
  // `boolean | 'false' | 'true' | undefined`). A nullish-branch boolean binding
  // (`cond ? !!x : null`) routed through `rozieAttr` widens to `string` → TS2322.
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
  // Tristate ARIA attributes (`boolean | 'false' | 'mixed' | 'true' | undefined`).
  // A `boolean | undefined` value from `(expr) ?? undefined` is assignable to the
  // tristate slot, so the same nullish-boolean shape is served correctly here too.
  'aria-checked',
  'aria-pressed',
]);

/**
 * Does the (normalized) attribute expression have a `null`/`undefined` branch? A boolean-
 * enumerated ARIA attribute (`aria-expanded`) only needs the `?? undefined` rescue when its
 * value can be `boolean | null/undefined` — `rozieAttr` widens the BOOLEAN part to `string`
 * (TS2322). A NON-nullish form (`cond ? 'true' : 'false'`) is a STRING union that `rozieAttr`
 * already types correctly (`'true' | 'false' | undefined` is assignable to `Booleanish`), so it
 * stays on the existing `rozieAttr` path (no drift) — and emitting `?? undefined` on a
 * provably-non-nullish operand would be TS2869 (unreachable right operand).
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
 * A numeric-attribute binding the emitter should emit RAW (`name={expr}`) rather than wrapping in
 * the `?? undefined` nullish-drop. The `?? undefined` rescue exists ONLY to keep a PROVABLY-nullish
 * numeric binding (a `x ? n : null` ternary, normalized to `x ? n : undefined`) typed
 * `number | undefined` while dropping the attribute on the nullish branch. For every OTHER shape we
 * prefer RAW: appending `?? undefined` to an operand that is statically `number` (never nullish)
 * makes the right operand unreachable → TS2869 (WR-02 — the shipped
 * `aria-rowcount={(totalRowCount()) ?? undefined}` only dodged it by `any`-inference; a strictly-
 * typed `number`-returning helper, or a strict re-typecheck of the leaf, would break).
 *
 * Recognized as non-nullish (→ raw), mirroring the `.length` member that already emits raw via
 * `wrapForDisplay=false`:
 *   - a numeric literal, an arithmetic BinaryExpression (`a + 1`, `i * 2`), a unary `+`/`-`;
 *   - a CallExpression / MemberExpression (`totalRowCount()`, `rows.length`) — the IR cannot prove
 *     these nullable from the AST; React's `number | undefined` slot accepts a bare `number`, and
 *     a runtime `null`/`undefined` is still dropped by React (IN-01 — the non-virtual
 *     `aria-rowcount={totalRowCount()}` now matches the virtual `aria-rowcount={rows.length}`);
 *   - a LogicalExpression `a || n` / `a ?? n` / `a && n` whose RHS is itself non-nullish
 *     (`span || 1`) — the `||`/`??` fallback (and a non-nullish `&&` RHS) yields a non-nullish result.
 * The genuinely-nullish ConditionalExpression form (`x ? n : null`) is deliberately NOT recognized
 * here, so it still falls through to the `?? undefined` drop (its `: undefined` branch makes the
 * right operand reachable → no TS2869).
 */
const ARITHMETIC_BINARY_OPS: ReadonlySet<string> = new Set(['+', '-', '*', '/', '%', '**']);
const NON_NULLISH_LOGICAL_OPS: ReadonlySet<string> = new Set(['||', '&&', '??']);
function isProvablyNonNullishNumeric(expr: t.Expression): boolean {
  if (t.isNumericLiteral(expr)) return true;
  if (t.isBinaryExpression(expr)) return ARITHMETIC_BINARY_OPS.has(expr.operator);
  if (t.isUnaryExpression(expr)) return expr.operator === '+' || expr.operator === '-';
  // A bald call / member access — nullability is unprovable from the AST; prefer RAW over an
  // unconditional `?? undefined` that is TS2869 when the value is statically `number`.
  if (t.isCallExpression(expr) || t.isOptionalCallExpression(expr)) return true;
  if (t.isMemberExpression(expr) || t.isOptionalMemberExpression(expr)) return true;
  // `a || 1` / `a ?? 1` / `a && 1` — a non-nullish RHS fallback yields a non-nullish result.
  if (t.isLogicalExpression(expr) && NON_NULLISH_LOGICAL_OPS.has(expr.operator)) {
    return isProvablyNonNullishNumeric(expr.right);
  }
  return false;
}

/**
 * Phase 65 (Class 1 / SC-1) — is `expr` a RAW read of a `null`-defaulted prop
 * (`$props.ariaLabel` where `<props>` declares `ariaLabel: { default: null }`)?
 *
 * Such a prop's interface type is widened with `| null` (emitPropsInterface,
 * Phase 16 R1) so sub-component composition sees the accurate contract. Bound
 * RAW to a `string | undefined` JSX attribute slot that produces a TS2322 — the
 * exact gap the wrapped sibling (`aria-controls={rozieAttr(listId())}`) avoids.
 *
 * Gated STRICTLY on a resolved null-default prop read so a non-nullable prop
 * read, a literal, or any other expression stays byte-identical (the carve-out
 * must not widen non-nullable cases — dist-parity is the oracle).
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
 * HTML attributes whose JSX prop type is `boolean`. A valueless boolean
 * attribute in `.rozie` source (`<input multiple>`) arrives at the static
 * emit branch with `attr.value === ''` — emitting `multiple=""` (a string)
 * fails React's `boolean`-typed JSX prop (TS2322 `'string'` vs `'boolean'`).
 * Quick task 260520-w18 bug class 4 — emit the JSX boolean form `multiple={true}`.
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
 * Translate a bare DOM attribute name (lowercased) to its React JSX prop
 * name. For non-mapped names, returns the input unchanged.
 *
 * Quick 260711-i5m (editor-owns-focus contract): the alias table applies
 * ONLY to actual DOM elements (`elementTagKind === 'html'`, the default when
 * unset). A `<Component>` custom prop that happens to share a name with an
 * HTML attribute (`autofocus`, `tabindex`, …) must pass through VERBATIM —
 * React does not camelCase-alias arbitrary function-component props, so
 * aliasing here silently breaks the binding (a `:autofocus="expr"` on a child
 * component was emitted as `autoFocus={expr}`, which the component's
 * declared `autofocus` prop never receives — found via EditorText's
 * reactive-refocus VR test failing on React only).
 */
function htmlAttrToJsxName(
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
  return HTML_TO_JSX_ATTR[lower] ?? name;
}

/**
 * Quick task 260812-2ur — resolve a bound attribute name against the composed
 * callee's DECLARED prop list (`EmitAttrCtx.producerProps`, threaded from
 * `TemplateElementIR.producerProps`). Returns the matching DECLARED prop name
 * — so the callee's own destructuring key list receives it, never a
 * locally-recomputed camelization — or null to fall through to the current
 * logic untouched (260811-trz's D-05/D-06 resolve-then-fallback shape).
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
 * declaration-gated form of that rule — the aria-/data- preservation below
 * still applies verbatim to native elements and to genuine passthrough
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
 * kebab-case to camelCase for JSX prop name conversion.
 *   'aria-label' → 'aria-label' (preserved — JSX accepts hyphenated DOM aria/data attrs)
 *   'on-something' → not encountered (handled by emitTemplateEvent)
 *   ':my-prop' → 'myProp' (custom-component prop)
 *
 * For DOM elements, hyphenated `aria-*` and `data-*` are preserved. For
 * everything else, the colon-prefixed form is converted to camelCase.
 * Then the HTML→JSX attribute alias map is applied for special-cased names
 * (native DOM elements only — see `htmlAttrToJsxName`).
 */
function colonPropToJsxName(
  name: string,
  elementTagKind?: 'html' | 'component' | 'self',
  producerProps?: readonly string[],
): string {
  // strip the leading ':' if present
  const bare = name.startsWith(':') ? name.slice(1) : name;
  // Quick task 260812-2ur — declared-prop resolution front-runs the aria-/
  // data- preservation: on a composed component tag whose callee DECLARES a
  // matching prop (exact, then kebab→camel equivalence), the declared name
  // wins. No hit → the current logic below runs untouched (resolve-then-
  // fallback, 260811-trz D-05/D-06). See `resolveDeclaredProp` for why this
  // cannot change the shape of any non-hyphenated attribute.
  const declared = resolveDeclaredProp(bare, elementTagKind, producerProps);
  if (declared !== null) return declared;
  // Preserve aria-/data- hyphenated form
  if (bare.startsWith('aria-') || bare.startsWith('data-')) return bare;
  // Convert kebab to camel
  let out = bare;
  if (out.includes('-')) {
    out = out.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
  }
  // Apply HTML→JSX special-case alias (tabindex → tabIndex, etc.) — native
  // DOM elements only.
  return htmlAttrToJsxName(out, elementTagKind);
}

/**
 * Minimal HTML attribute-value escape for static attribute literals.
 * JSX accepts string literals in the same shape as HTML. We escape `"` as a character
 * reference; other characters pass through.
 */
// A line break in a static attribute value is written as `&#10;` (JSX decodes it): kept as a
// real line break, the output's re-indent added spaces after it, inside the value.
// A JSX attribute string has no backslash escapes (fix round 1, F10): `\` is literal, so it is
// written as is, and a `"` is written as `&quot;` (JSX decodes character references).
// Fix round 3 (R4): the value is decoded with HTML attribute rules first and written with only
// the references JSX reads correctly (core `jsxAttrString`).
function escapeJsxAttrLiteral(s: string): string {
  return jsxAttrString(s);
}

/**
 * Render a Babel Expression for embedding inside a JSX expression container.
 * Same as rewriteTemplateExpression but the caller decides on the wrapping.
 */
function renderExpr(expr: t.Expression, ir: IRComponent): string {
  return rewriteTemplateExpression(expr, ir);
}

/** Form-input tags whose `value`/`checked` are controlled-input PROPERTIES. */
const FORM_INPUT_TAGS = new Set(['input', 'textarea', 'select']);

/**
 * Phase 26 — does a `wrapForDisplay`-flagged attribute binding actually render
 * as attribute TEXT (where `[object Object]` would surface)? The gate
 * (`wrapForDisplay`) only says the value MIGHT be non-primitive; the position
 * decides whether wrapping is correct:
 *   - component/self-tag prop bindings pass the value structurally → NO wrap
 *   - `value`/`checked` on a form input are controlled-input props → NO wrap
 *   - everything else on an HTML host element renders as attribute text → wrap
 */
function shouldWrapAttrBinding(name: string, expr: t.Expression, ctx: EmitAttrCtx): boolean {
  if (ctx.elementTagKind === 'component' || ctx.elementTagKind === 'self') return false;
  // CR-02 — Boolean HTML attrs are not display text; wrapping feeds a string
  // into a boolean prop (TS2322 + "false"-is-truthy flip) and diverges from
  // Lit/Angular which keep boolean-attr bindings raw. Always raw, matching them.
  if (BOOLEAN_HTML_ATTRS.has(name.toLowerCase())) return false;
  if (
    (name === 'value' || name === 'checked') &&
    ctx.tagName !== undefined &&
    FORM_INPUT_TAGS.has(ctx.tagName)
  ) {
    return false;
  }
  // `style` is a structural OBJECT prop in React (not attribute text) — wrapping
  // it would JSON-stringify the style object and break React's style prop.
  if (name === 'style') return false;
  // An object-expression binding (e.g. `:style="{...}"`, `:class="{...}"`) is
  // structural, not display text — never wrap.
  if (t.isObjectExpression(expr)) return false;
  return true;
}

/**
 * Quick task 260520-w18 — `:attr` binding `null`-fallback normalization.
 *
 * A `.rozie` author writes the Vue idiom `:accept="x ? x.join(',') : null"`,
 * where `null` means "remove the attribute". React's optional HTML-attribute
 * JSX props are typed `string | undefined` (NOT `string | null`), so a
 * `null`-yielding ternary branch is a TS2322. React treats `undefined`
 * identically to `null` at runtime ("attribute absent"), so translating a
 * branch-position `null` literal to `undefined` is the faithful cross-target
 * mapping. Returns a cloned expression with branch-position `NullLiteral`
 * nodes replaced — the IR node is never mutated.
 */
function normalizeNullAttrBinding(expr: t.Expression): t.Expression {
  if (!t.isConditionalExpression(expr)) return expr;
  const cloned = t.cloneNode(expr, true, false) as t.ConditionalExpression;
  if (t.isNullLiteral(cloned.consequent)) {
    cloned.consequent = t.identifier('undefined');
  }
  if (t.isNullLiteral(cloned.alternate)) {
    cloned.alternate = t.identifier('undefined');
  }
  return cloned;
}

/**
 * Detect whether an expression's source-text is an object-literal expression
 * (e.g., `{ active: isActive }`). Used to route :class={...} to the
 * `clsx({...})` form per RESEARCH Pattern 6 line 713.
 */
function isObjectLiteralExpression(expr: t.Expression): boolean {
  return t.isObjectExpression(expr);
}

/**
 * Phase 14 D-04 — the magic accessor whose `r-bind` spread is EXEMPT from key
 * normalization. A `$attrs` cluster already carries target-native keys (the
 * consumer wrote `className`, not `class`), so it is spread verbatim.
 */
function isAttrsIdentifier(expr: t.Expression): boolean {
  return t.isIdentifier(expr, { name: '$attrs' });
}

/**
 * Phase 14 SECURITY (T-14-06) — keys that must never reach the emitted object
 * from an author-controlled `r-bind` literal. Mirrors the runtime
 * `normalizeAttrs` `FORBIDDEN_KEYS` set and the Phase 02 `collectPropDecls`
 * guard.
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
function staticPropKey(prop: t.ObjectProperty): string | null {
  if (t.isIdentifier(prop.key) && !prop.computed) return prop.key.name;
  if (t.isStringLiteral(prop.key)) return prop.key.value;
  return null;
}

/**
 * Quick 260804-4cy — the `r-bind` LITERAL key remap, gated on tag kind.
 *
 * On a NATIVE tag this is exactly what `:522` did before: delegate to
 * `htmlAttrToJsxName`, applying all 45 `HTML_TO_JSX_ATTR` aliases.
 *
 * On a COMPONENT/self tag the keys reach the child's props interface, which
 * declares the RAW authored names — so `readonly`/`tabindex`/`for` must pass
 * through VERBATIM or the prop is silently lost.
 *
 * D-02 — `class` is the ONE EXEMPTION, and it is deliberate:
 *   - `className` is ALREADY what a `:class` on a React component tag emits.
 *     The `class` bucket bypasses `colonPropToJsxName` entirely, so quick
 *     260711-i5m's `:attr` gate never touched it. `class` is React's universal
 *     class-prop name, NOT an HTML-attribute alias — categorically different
 *     from the `readonly`/`tabindex` shape this gate targets.
 *   - The shipped R6 literal class-merge on component tags
 *     (`<Child :class="'x'" r-bind="{ class: 'c' }" />` →
 *     `className={clsx('x','c')}`) DEPENDS on the rename happening BEFORE
 *     `splitClassStyleFromLiteral` looks for `className` (`:552`). Gating
 *     `class` would silently kill a working merge.
 *   - A Rozie-compiled React child drops a raw `class` key on the floor — its
 *     fallthrough bucket reads `attrs.className`
 *     (`packages/ui/switch/packages/react/src/Switch.tsx:47,97`) while its props
 *     interface declares the raw names (`Switch.d.ts:21`) — and spreading
 *     `class` onto a DOM node makes React warn `Invalid DOM property 'class'`.
 *
 * So gating `class` would be three regressions traded for zero gain.
 * The Solid twin needs no such exemption: `class` is deliberately absent from
 * its `RBIND_HTML_TO_SOLID_ATTR` table, and its `splitClassStyleFromLiteral`
 * keys off `class` rather than `className`.
 */
function rbindKeyToJsxName(
  keyName: string,
  elementTagKind?: 'html' | 'component' | 'self',
): string {
  if (elementTagKind === 'component' || elementTagKind === 'self') {
    // D-02 — preserve the case-insensitive lookup semantics of the map path.
    return keyName.toLowerCase() === 'class' ? 'className' : keyName;
  }
  return htmlAttrToJsxName(keyName);
}

/**
 * Phase 14 D-03 — compile-time key remap of an `r-bind` LITERAL object for the
 * React target. Returns a NEW ObjectExpression (the IR node is never mutated)
 * with HTML-shape keys renamed to React-DOM naming (`class`→`className`, …) and
 * `__proto__`/`constructor`/`prototype` keys SKIPPED (T-14-06). Spread / method
 * / computed-key properties pass through verbatim — only statically-named
 * data properties are remappable.
 *
 * Quick 260804-4cy: the alias table applies ONLY to real DOM elements
 * (`elementTagKind === 'html'`, the default when unset) — see
 * `rbindKeyToJsxName` above for the gate and for D-02's `class` exemption.
 * This is the THIRD and final member of the component-tag rename class
 * (260711-i5m react `:attr` → 260803-swj solid `:attr` → 260804-4cy react +
 * solid `r-bind` literal). PARITY, not invention: Vue, Svelte, Angular and Lit
 * already emit these keys verbatim on a component tag (`vue:420-421`,
 * `svelte:427-428` document "no key remap is applied here").
 *
 * SCOPE FENCES:
 *   - The `FORBIDDEN_SPREAD_KEYS` strip (T-14-06) stays ABOVE the gate and is
 *     therefore unconditional on every tag kind — a security guard, not a
 *     naming concern.
 *   - `splitClassStyleFromLiteral` is NOT touched; given D-02 the object it
 *     receives still carries `className`/`style`, so the class/style split is
 *     byte-identical on every tag kind.
 *   - The DYNAMIC `r-bind` path is now gated too (quick 260804-f15): it selects
 *     `normalizeComponentAttrs` over `normalizeAttrs` on a component/self tag.
 *     That needed a new runtime export — the helper performs its own
 *     `FORBIDDEN_KEYS` strip, so un-wrapping the call would have traded the
 *     naming bug for a security regression. The component helper preserves
 *     D-02's `class`→`className` clause. See `emitSpread` below. The
 *     literal/dynamic asymmetry this comment used to record is CLOSED.
 */
function remapObjectKeysReact(
  obj: t.ObjectExpression,
  elementTagKind?: 'html' | 'component' | 'self',
): t.ObjectExpression {
  const cloned = t.cloneNode(obj, true, false) as t.ObjectExpression;
  const kept: t.ObjectExpression['properties'] = [];
  for (const prop of cloned.properties) {
    if (!t.isObjectProperty(prop)) {
      // SpreadElement / ObjectMethod — pass through; not key-remappable.
      kept.push(prop);
      continue;
    }
    const keyName = staticPropKey(prop);
    if (keyName !== null && FORBIDDEN_SPREAD_KEYS.has(keyName)) {
      // SECURITY (T-14-06) — drop a pollution-vector literal key entirely.
      continue;
    }
    if (keyName !== null) {
      const mapped = rbindKeyToJsxName(keyName, elementTagKind);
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
 * The `class`/`style` keys are extracted so they can be fed into the existing
 * multi-source class/style merge paths; `rest` is the object with those keys
 * removed, ready for a `{...rest}` spread. Returns null entries when a key is
 * absent. Operates on the ALREADY-REMAPPED object (key is `className`/`style`).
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
      if (keyName === 'className' && t.isExpression(prop.value)) {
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
 * Render an object-literal expression's properties as a clsx-compatible
 * object expression with PLAIN class keys.
 *
 * Phase 25 — React no longer hashes class names, so keys are emitted verbatim
 * (quoted only when non-identifier), never as `[styles.X]` computed lookups:
 *
 *   { hovering: $data.hovering }  →  { hovering: hovering }
 *   { 'foo-bar': x }              →  { "foo-bar": x }
 */
function renderObjectFormForClsx(expr: t.ObjectExpression, ir: IRComponent): string {
  const propStrings: string[] = [];
  for (const prop of expr.properties) {
    if (!t.isObjectProperty(prop)) {
      // Spread / method properties — passthrough as-is via generator.
      const code = generate(prop, GEN_OPTS).code;
      propStrings.push(flattenInlineCode(code));
      continue;
    }
    // Get the key name as a string.
    let keyText: string;
    if (t.isIdentifier(prop.key) && !prop.computed) {
      keyText = prop.key.name;
    } else if (t.isStringLiteral(prop.key)) {
      keyText = prop.key.value;
    } else {
      // Fall back to generator output if we don't recognise the key.
      const code = generate(prop, GEN_OPTS).code;
      propStrings.push(flattenInlineCode(code));
      continue;
    }

    // Render the value via rewriteTemplateExpression.
    if (!t.isExpression(prop.value)) {
      const code = generate(prop, GEN_OPTS).code;
      propStrings.push(flattenInlineCode(code));
      continue;
    }
    const valueText = renderExpr(prop.value, ir);

    // Phase 25 — React no longer hashes class names via CSS Modules, so the
    // clsx object emits the plain key (quoted if non-identifier) directly
    // (`{ active: cond }`), never a `[styles.active]: cond` lookup. Attribute
    // scoping (`[data-rozie-s-HASH]`) is the sole isolation layer.
    const keyOut = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(keyText) ? keyText : JSON.stringify(keyText);
    propStrings.push(`${keyOut}: ${valueText}`);
  }
  return `{ ${propStrings.join(', ')} }`;
}

/**
 * Render a single class token as a plain JSON string literal.
 *
 * Phase 25 — React class names are no longer hashed via CSS Modules, so every
 * class token emits as a plain string literal (`"counter"`) rather than a
 * `styles.counter` lookup. Attribute scoping (`[data-rozie-s-HASH]`) does the
 * isolation. The `ir` parameter is retained for call-site signature stability.
 */
function renderStaticClassLookup(className: string, _ir: IRComponent): string {
  return JSON.stringify(className);
}

/**
 * Compose a className value for a class-bucket of attributes (one or more
 * sources, kinds: static / binding / interpolated).
 *
 * Returns the JSX expression contents WITHOUT surrounding `{...}` braces;
 * caller wraps as `className={...}`.
 *
 * Cases (Phase 25 — plain string class tokens, no `styles` lookups):
 *   - 1 static, 1 token   → "x"
 *   - 1 static, N tokens  → "x y"
 *   - 1 binding (object)  → clsx({ x: cond, ... })
 *   - 1 binding (other)   → expr (passthrough)
 *   - 1 interpolated      → backtick template literal (plain tokens)
 *   - mixed (static + bind/etc.) → clsx(...)
 */
function composeClassName(attrs: AttributeBinding[], ctx: EmitAttrCtx): string {
  const ir = ctx.ir;

  // Inline interpolated-segment shape (matches AttributeBinding's
  // 'interpolated' kind body without recreating the discriminator).
  // Phase 26 — carry the per-segment `wrapForDisplay` gate through so the
  // class-token renderer can wrap non-primitive class interpolations (SPEC-4).
  type InterpolatedSeg =
    | { kind: 'static'; text: string }
    | { kind: 'binding'; expression: t.Expression; deps: unknown; wrapForDisplay?: boolean };

  // Categorize each attribute
  const segments: Array<
    | { kind: 'staticTokens'; tokens: string[] }
    | { kind: 'objectBinding'; expr: t.ObjectExpression }
    | { kind: 'plainBinding'; expr: t.Expression; wrapForDisplay?: boolean | undefined }
    | { kind: 'interpolated'; segments: InterpolatedSeg[] }
  > = [];

  for (const a of attrs) {
    if (a.kind === 'twoWayBinding') {
      // Phase 07.3 Wave 3 stub — twoWayBinding never appears in a class merge.
      throw new Error(
        `React target: twoWayBinding not valid in class array context (Phase 07.3 Wave 3 Plan 07.3-06).`,
      );
    } else if (a.kind === 'static') {
      // Fix round 3 (R6): a static class value is HTML, decoded (attribute rules) before it is
      // split into tokens, as the other attribute paths do.
      const tokens = decodeAttributeValue(a.value).split(/\s+/).filter(Boolean);
      segments.push({ kind: 'staticTokens', tokens });
    } else if (a.kind === 'binding') {
      if (isObjectLiteralExpression(a.expression)) {
        segments.push({ kind: 'objectBinding', expr: a.expression as t.ObjectExpression });
      } else {
        segments.push({
          kind: 'plainBinding',
          expr: a.expression,
          wrapForDisplay: a.wrapForDisplay,
        });
      }
    } else if (a.kind === 'spreadBinding') {
      // Phase 14 — `spreadBinding` is the name-less kind: `bucket()` skips it
      // so it never reaches a `class` merge. Unreachable; mirrors the
      // `twoWayBinding` guard above.
      throw new Error(`React target: spreadBinding not valid in class array context (Phase 14).`);
    } else {
      // interpolated — its static parts are HTML, decoded here (fix round 3, R6); a `:class`
      // string or template literal reaching renderInterpolatedClass is JS and is not decoded.
      segments.push({
        kind: 'interpolated',
        segments: (a.segments as InterpolatedSeg[]).map((seg) =>
          seg.kind === 'static' ? { kind: 'static', text: decodeAttributeValue(seg.text) } : seg,
        ),
      });
    }
  }

  // CASE A: Single static segment
  if (segments.length === 1 && segments[0]!.kind === 'staticTokens') {
    const seg = segments[0]! as { kind: 'staticTokens'; tokens: string[] };
    if (seg.tokens.length === 0) return '""';
    if (seg.tokens.length === 1) {
      return renderStaticClassLookup(seg.tokens[0]!, ir);
    }
    // Phase 25 — multi-static class emits as a single plain quoted string
    // literal (`"counter card"`); React no longer hashes class names so there
    // is no per-token `styles.X` lookup to interpolate.
    return JSON.stringify(seg.tokens.join(' '));
  }

  // CASE B: Single object-form binding
  if (segments.length === 1 && segments[0]!.kind === 'objectBinding') {
    ctx.collectors.runtime.add('clsx');
    const objExpr = (segments[0]! as { kind: 'objectBinding'; expr: t.ObjectExpression }).expr;
    return `clsx(${renderObjectFormForClsx(objExpr, ir)})`;
  }

  // CASE C: Single plain binding (e.g., :class="someComputed")
  if (segments.length === 1 && segments[0]!.kind === 'plainBinding') {
    const seg = segments[0]! as {
      kind: 'plainBinding';
      expr: t.Expression;
      wrapForDisplay?: boolean | undefined;
    };
    // A plain-binding `:class` whose expression is a statically-shaped string
    // — a string literal or a template literal — IS tokenisable at compile
    // time, so it is routed through `renderInterpolatedClass` for consistent
    // per-token rendering (Phase 25: each token is now a plain string literal,
    // not a `styles.X` lookup — React no longer hashes class names). Non-
    // decomposable expressions (identifiers, calls, members) still pass through
    // as-is — a documented v1 limitation.
    // String/template-literal `:class` is provably a string — route it through
    // the statically-shaped per-token renderer FIRST (Phase 25 plain-token
    // decompose), keeping it byte-identical. `clsx` is reserved for genuinely
    // non-decomposable non-string bindings below.
    const staticSegs = decomposeStaticClassExpr(seg.expr);
    if (staticSegs) {
      return renderInterpolatedClass(staticSegs, ctx);
    }
    // A non-decomposable, non-provably-string `:class` binding (array/object/
    // identifier/member/call/conditional — `wrapForDisplay=true`) is normalized
    // through `clsx` (quick task 260620-kby) so an array/object class value
    // renders a valid space-joined string instead of `a,b` / `[object Object]` /
    // JSON. Provably-string bindings (`wrapForDisplay=false`) fall through raw.
    if (seg.wrapForDisplay) {
      ctx.collectors.runtime.add('clsx');
      return `clsx(${renderExpr(seg.expr, ir)})`;
    }
    return renderExpr(seg.expr, ir);
  }

  // CASE D: Single interpolated (mustache-in-attribute)
  if (segments.length === 1 && segments[0]!.kind === 'interpolated') {
    const seg = segments[0]! as {
      kind: 'interpolated';
      segments: Array<
        | { kind: 'static'; text: string }
        | { kind: 'binding'; expression: t.Expression; deps: unknown; wrapForDisplay?: boolean }
      >;
    };
    return renderInterpolatedClass(seg.segments, ctx);
  }

  // CASE E: Multi-source (mixed) — use clsx aggregator
  ctx.collectors.runtime.add('clsx');
  const clsxArgs: string[] = [];
  for (const s of segments) {
    if (s.kind === 'staticTokens') {
      // Each static token becomes a plain string-literal clsx arg (Phase 25).
      for (const tok of s.tokens) {
        clsxArgs.push(renderStaticClassLookup(tok, ir));
      }
    } else if (s.kind === 'objectBinding') {
      clsxArgs.push(renderObjectFormForClsx(s.expr, ir));
    } else if (s.kind === 'plainBinding') {
      clsxArgs.push(renderExpr(s.expr, ir));
    } else {
      // interpolated → render as a backtick template literal
      const interpSegs = (
        s as unknown as {
          segments: Array<
            | { kind: 'static'; text: string }
            | { kind: 'binding'; expression: t.Expression; deps: unknown; wrapForDisplay?: boolean }
          >;
        }
      ).segments;
      clsxArgs.push(renderInterpolatedClass(interpSegs, ctx));
    }
  }
  return `clsx(${clsxArgs.join(', ')})`;
}

/**
 * Decompose a statically-shaped class expression — a string literal or a
 * template literal — into the `{ static | binding }` segment stream consumed
 * by `renderInterpolatedClass`. This lets a plain-binding `:class` whose
 * value is a template literal (e.g. `` `badge badge-${value}` ``) route its
 * class tokens through the plain-string per-token renderer, identically to a
 * `{{ }}`-interpolated `class` attribute. (Post-Phase-25: tokens are emitted
 * as plain strings — there is no CSS-Modules `styles` lookup.)
 *
 * Returns null for any other expression shape (identifier, member, call, …)
 * which cannot be statically tokenised — those keep the as-is passthrough.
 */
function decomposeStaticClassExpr(
  expr: t.Expression,
): Array<
  { kind: 'static'; text: string } | { kind: 'binding'; expression: t.Expression; deps: unknown }
> | null {
  if (t.isStringLiteral(expr)) {
    return [{ kind: 'static', text: expr.value }];
  }
  if (t.isTemplateLiteral(expr)) {
    const segs: Array<
      | { kind: 'static'; text: string }
      | { kind: 'binding'; expression: t.Expression; deps: unknown }
    > = [];
    // A TemplateLiteral interleaves `quasis` (n+1 static chunks) and
    // `expressions` (n interpolations): quasi[0] expr[0] quasi[1] … quasi[n].
    for (let i = 0; i < expr.quasis.length; i++) {
      const cooked = expr.quasis[i]!.value.cooked ?? expr.quasis[i]!.value.raw;
      if (cooked.length > 0) segs.push({ kind: 'static', text: cooked });
      const e = expr.expressions[i];
      if (e && t.isExpression(e)) {
        segs.push({ kind: 'binding', expression: e, deps: undefined });
      }
    }
    return segs;
  }
  return null;
}

/**
 * Render an interpolated attribute's segments for a class attribute. Static
 * text is split on whitespace and each token is rendered as a plain class
 * string; binding segments interpolate inline as part of the surrounding
 * class-name token (e.g., `card--{{variant}}` becomes `card--${variant}`).
 *
 * Phase 25 — React no longer hashes class names via CSS Modules, so every
 * token renders plainly (a pure-static token as `${"card"}`, a composite token
 * as a verbatim backtick segment `card--${variant}`). Attribute scoping
 * (`[data-rozie-s-HASH]`) is the sole isolation layer; there is no `styles`
 * lookup to interpolate.
 *
 * The whole segment list is rendered as a single backtick template literal.
 */
function renderInterpolatedClass(
  segments: Array<
    | { kind: 'static'; text: string }
    | { kind: 'binding'; expression: t.Expression; deps: unknown; wrapForDisplay?: boolean }
  >,
  ctx: EmitAttrCtx,
): string {
  const ir = ctx.ir;
  // Build a token-stream where each token is either:
  //   { kind: 'static'; text: string }                  // a complete class token
  //   { kind: 'composite'; parts: Array<...> }          // a token spanning binding+static
  //
  // Walk the segments left-to-right, splitting static text on whitespace and
  // accumulating composite tokens that contain a binding segment.
  type Part = { kind: 'static'; text: string } | { kind: 'binding'; code: string };
  type Token = { parts: Part[] };

  const tokens: Token[] = [];
  let current: Token | null = null;

  function pushTextRun(text: string) {
    // Split on whitespace; runs of whitespace separate tokens.
    const re = /(\S+)|\s+/g;
    let m: RegExpExecArray | null = re.exec(text);
    while (m !== null) {
      if (m[0].trim().length === 0) {
        // whitespace boundary — close current token
        if (current && current.parts.length > 0) {
          tokens.push(current);
          current = null;
        }
      } else {
        if (!current) current = { parts: [] };
        current.parts.push({ kind: 'static', text: m[1]! });
      }
      m = re.exec(text);
    }
  }

  for (const seg of segments) {
    if (seg.kind === 'static') {
      pushTextRun(seg.text);
    } else {
      // Phase 26 (D-06/SPEC-4) — wrap a non-primitive class interpolation so it
      // renders portable JSON rather than `[object Object]` in the class token.
      // Raw when provably primitive (SPEC-3, byte-identical to pre-phase).
      const rawCode = renderExpr(seg.expression, ir);
      let code = rawCode;
      if (seg.wrapForDisplay) {
        ctx.collectors.runtime.add('rozieDisplay');
        code = `rozieDisplay(${rawCode})`;
      }
      if (!current) current = { parts: [] };
      current.parts.push({ kind: 'binding', code });
    }
  }
  if (current && current.parts.length > 0) tokens.push(current);

  if (tokens.length === 0) return '""';

  // Build template-literal-friendly representations. Phase 25 — every token is
  // rendered plainly (no `styles` lookup); React class names are un-hashed.
  const renderedTokens = tokens.map((tok) => {
    // Pure-static token → plain string literal embedded as `${"card"}`.
    if (tok.parts.length === 1 && tok.parts[0]!.kind === 'static') {
      return '${' + renderStaticClassLookup(tok.parts[0]!.text, ir) + '}';
    }
    // Composite token (mix of static + binding) → verbatim backtick segment.
    const inner = tok.parts
      .map((p) => {
        if (p.kind === 'static') {
          // Backtick-escape: \, `, and ${
          return p.text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\r?\n/g, '\\n'); // B11: line break as an escape, out of reach of the re-indent
        }
        return '${' + p.code + '}';
      })
      .join('');
    return inner;
  });

  // Join tokens with single spaces
  return '`' + renderedTokens.join(' ') + '`';
}

/**
 * Group attributes by name, returning a Map for lookup.
 *
 * Phase 14 — `spreadBinding` is the name-less `AttributeBinding` kind (D-07):
 * it binds an open-ended object, not a single named attribute, so it never
 * participates in class name-bucketing and is skipped here. `emitAttributes`
 * emits it directly as a JSX spread (`{...<expr>}`).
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
 * Tag-name → specific HTML element interface, shared by every React `useRef`
 * declaration that needs a `ref={X}`-compatible type. React's JSX `ref=`
 * typing is INVARIANT on `RefObject['current']` (a mutable property), so a
 * `useRef<HTMLElement | null>` is NOT assignable to a `<div ref={X}>`'s
 * expected `LegacyRef<HTMLDivElement>` — TS2322, "Property 'align' is
 * missing in type 'HTMLElement'" (a `<div>`-specific quirk in React's DOM
 * typings). 77-07 — exported (was `inferRefDomType`'s private switch) so
 * `emitKeynav.ts`'s minted keynav-root ref can reuse the SAME tag→type
 * mapping instead of hard-coding a second, driftable copy.
 */
export function htmlElementTypeForTag(tagName: string): string {
  switch (tagName.toLowerCase()) {
    case 'input':
      return 'HTMLInputElement';
    case 'textarea':
      return 'HTMLTextAreaElement';
    case 'select':
      return 'HTMLSelectElement';
    case 'button':
      return 'HTMLButtonElement';
    case 'form':
      return 'HTMLFormElement';
    case 'canvas':
      return 'HTMLCanvasElement';
    case 'div':
      return 'HTMLDivElement';
    case 'img':
      return 'HTMLImageElement';
    case 'ul':
      return 'HTMLUListElement';
    case 'li':
      return 'HTMLLIElement';
  }
  return 'HTMLElement';
}

/**
 * Determine the React DOM event-handler arg shape based on the ref's element
 * tag. Used for `ref={X}` in JSX.
 */
function inferRefDomType(refName: string, refs: RefDecl[]): string {
  const r = refs.find((x) => x.name === refName);
  if (!r) return 'HTMLElement';
  return htmlElementTypeForTag(r.elementTag);
}

/**
 * Convert a kebab-case CSS property name to a React style-object key.
 * Mirrors `@rozie/runtime-react`'s `toStyleObjectKey` — kept as a small
 * self-contained emitter local (per the emitter's self-contained style;
 * no shared home for a ~10-line converter).
 *
 *   background-color  →  backgroundColor
 *   -webkit-mask      →  WebkitMask
 *   --custom-prop     →  --custom-prop  (CSS custom properties pass through)
 */
function cssPropToStyleKey(prop: string): string {
  if (prop.startsWith('--')) return prop;
  if (prop.startsWith('-')) {
    const stripped = prop.slice(1);
    const camel = stripped.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    return camel.charAt(0).toUpperCase() + camel.slice(1);
  }
  return prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

/**
 * Lower a string-LITERAL `style` value at compile time. PostCSS-parses the
 * declaration list and renders a JSX object-expression — byte-identical in
 * shape to object-form `:style`. When a declaration carries `!important`,
 * a ROZ083 WARN is collected (React's object form silently drops it).
 *
 * Called from BOTH the `:style="'literal'"` binding path and the bare
 * `style="literal"` static-attribute path — React requires `style` to be an
 * object at runtime; a bare string-literal `style` attribute that survives
 * to JSX throws "Style prop value must be an object" and unmounts the
 * subtree (Phase 14-06 cross-target divergence: ThemedButtonConsumer's
 * `style="--btn-bg: #ef4444"`).
 *
 * Spike 004 locked decision #8: v1 is syntactic-parse only — a malformed
 * style string surfaces as a ROZ080 diagnostic (caught here, never a raw
 * PostCSS throw); no CSS property-name validation.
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
          `\`!important\` on \`${decl.prop}\` is dropped by React's style-object form. ` +
          `React silently ignores \`!important\` in inline style objects.`,
        loc: sourceLoc,
      });
    }
    props.push(`${keyOut}: ${JSON.stringify(decl.value)}`);
  });
  const objBody = props.length > 0 ? `{ ${props.join(', ')} }` : '{}';
  return { jsx: `style={${objBody}}`, diagnostics };
}

/**
 * Emit a single non-class attribute as a JSX attribute pair.
 * Returns the rendered attribute string (e.g., `onClick={handler}`).
 */
function emitNonClassAttribute(
  attr: AttributeBinding,
  ctx: EmitAttrCtx,
): { jsx: string; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];

  // ref="name" — special-case → `ref={name}`
  if (attr.kind === 'static' && attr.name === 'ref') {
    const refNames = new Set(ctx.ir.refs.map((r) => r.name));
    if (refNames.has(attr.value)) {
      // The ref local is the same name (Plan 04-02 emitScript declares `const X = useRef<...>`).
      void inferRefDomType; // (type is already in the useRef declaration)
      return { jsx: `ref={${attr.value}}`, diagnostics };
    }
    // Unknown ref — pass through as a plain string attribute (rare).
  }

  // 'class' static → 'className' static
  if (attr.kind === 'static' && attr.name === 'class') {
    return { jsx: `className="${escapeJsxAttrLiteral(attr.value)}"`, diagnostics };
  }
  // bare `style="k1: v1; k2: v2"` static → object form. React requires `style`
  // to be an object at runtime; a string-literal `style` JSX prop throws
  // "Style prop value must be an object" and unmounts the subtree (Phase
  // 14-06 ThemedButtonConsumer divergence). Mirror the `:style="'literal'"`
  // binding-path lowering so a static and bound string literal emit identically.
  if (attr.kind === 'static' && attr.name === 'style') {
    return lowerStringLiteralStyle(attr.sourceLoc, decodeAttributeValue(attr.value));
  }
  if (attr.kind === 'static') {
    // Apply HTML→JSX alias for special-cased names (tabindex → tabIndex, etc.)
    // 260812-2ur — ctx.producerProps lets a declared prop win on component tags.
    const jsxName = htmlAttrToJsxName(attr.name, ctx.elementTagKind, ctx.producerProps);
    // Valueless boolean HTML attribute (`<input multiple>`) — emit the JSX
    // boolean form `multiple={true}` (not `multiple=""`, which is a string
    // and fails React's boolean-typed JSX prop, TS2322). Quick task
    // 260520-w18 bug class 4.
    if (attr.value === '' && BOOLEAN_HTML_ATTRS.has(attr.name.toLowerCase())) {
      return { jsx: `${jsxName}={true}`, diagnostics };
    }
    // Coerce known-numeric DOM attrs to JSX expression form: tabindex="-1" → tabIndex={-1}
    if (NUMERIC_HTML_ATTRS.has(attr.name.toLowerCase()) && /^-?\d+(?:\.\d+)?$/.test(attr.value)) {
      return { jsx: `${jsxName}={${attr.value}}`, diagnostics };
    }
    return { jsx: `${jsxName}="${escapeJsxAttrLiteral(attr.value)}"`, diagnostics };
  }

  if (attr.kind === 'binding') {
    // `:style` special-case (Spike 004 string-form `:style` lowering).
    //   - ObjectExpression → leave to the generic binding emit below (React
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
        const exprCode = renderExpr(attr.expression, ctx.ir);
        return { jsx: `style={parseInlineStyle(${exprCode})}`, diagnostics };
      }
      // ObjectExpression falls through to the generic binding emit.
    }
    // ':name="expr"' → camelCased JSX name + expression value.
    // A `null`-fallback ternary (`x ? … : null`) is normalized to yield
    // `undefined` so React's `string | undefined` attr types accept it
    // (quick task 260520-w18). `style`/`class` already handled above.
    const jsxName = colonPropToJsxName(attr.name, ctx.elementTagKind, ctx.producerProps);
    const normalizedAttrExpr = normalizeNullAttrBinding(attr.expression);
    const exprCode = renderExpr(normalizedAttrExpr, ctx.ir);
    // Phase 26 (D-06/SPEC-4) — attribute-binding wrap. When the IR flags this
    // binding `wrapForDisplay` AND the position renders as attribute text on an
    // HTML host (not a structural component prop / controlled-input property), a
    // non-primitive value renders portable JSON instead of `[object Object]`.
    // Raw otherwise (SPEC-3).
    if (attr.wrapForDisplay && shouldWrapAttrBinding(attr.name, attr.expression, ctx)) {
      // 260608-sya — whole-value attribute binding: route through `rozieAttr`
      // so a nullish value DROPS the attribute (returns `undefined` → JSX omits
      // it) instead of rendering `attr=""`, matching Vue's `:attr` semantics.
      // `false` still stringifies (preserves aria-/data- a11y). Interpolated
      // SEGMENTS below stay on `rozieDisplay` (a null segment in a composed
      // string is `''`, matching Vue interpolation).
      //
      // Phase 49 — known-numeric DOM attributes (`tabIndex`, `colSpan`, …) are
      // typed `number | undefined` by React, but `rozieAttr` stringifies any
      // non-string input (→ `string | undefined`) → TS2322. For these, emit the
      // `?? undefined` form instead: it preserves the `number | undefined` type
      // AND keeps the nullish-drop (a `null`/`undefined` value → `undefined` →
      // JSX omits the attribute), matching the `rozieAttr` drop semantics for
      // the numeric case without the string widening.
      if (NUMERIC_HTML_ATTRS.has(attr.name.toLowerCase())) {
        // WR-02: emit RAW whenever nullability is NOT provable from the AST — a numeric literal,
        // arithmetic, unary `+`/`-`, a bald call/member (`totalRowCount()`, `rows.length`), or a
        // `|| n`/`?? n` fallback. These are `number`(-ish); appending `?? undefined` to a static
        // `number` makes the right operand unreachable (TS2869). Only the genuinely-nullish
        // ConditionalExpression form (`x ? n : null` → normalized `: undefined`) falls through to
        // the `?? undefined` drop below (reachable → no TS2869), preserving the attribute-drop.
        if (isProvablyNonNullishNumeric(normalizedAttrExpr)) {
          return { jsx: `${jsxName}={${exprCode}}`, diagnostics };
        }
        // WR-01 (260618-ao9) — parenthesize the expression. An unparenthesized
        // top-level `||`/`&&` adjacent to `??` is a JS SyntaxError
        // (`span || 1 ?? undefined` fails to parse), so wrap `exprCode` so the
        // `?? undefined` nullish-drop is always well-formed.
        return { jsx: `${jsxName}={(${exprCode}) ?? undefined}`, diagnostics };
      }
      // Phase 63 wave-8 (C2) — a NULLISH-droppable boolean-enumerated ARIA attribute
      // (`aria-expanded` on a treegrid group row) types `Booleanish | undefined`, which
      // `rozieAttr` would string-widen (TS2322). Emit the `?? undefined` form (same shape as
      // the numeric path above) to preserve `boolean | undefined` AND the nullish-drop. The
      // normalized expr already maps a branch-position `: null` → `undefined`, so `?? undefined`
      // is reachable (no TS2869); a provably-boolean `!!x` form never reaches here (raw emit).
      if (
        BOOLEAN_NULLISH_ARIA_ATTRS.has(attr.name.toLowerCase()) &&
        hasNullishBranch(normalizedAttrExpr)
      ) {
        return { jsx: `${jsxName}={(${exprCode}) ?? undefined}`, diagnostics };
      }
      ctx.collectors.runtime.add('rozieAttr');
      return { jsx: `${jsxName}={rozieAttr(${exprCode})}`, diagnostics };
    }
    // Phase 65 (Class 1 / SC-1) — a RAW read of a `null`-defaulted prop typed
    // `T | null` (`aria-label={props.ariaLabel}`) is a TS2322 against React's
    // `string | undefined` attr slot. Route it through the SAME nullish-drop
    // machinery as the wrapped sibling (`aria-controls={rozieAttr(listId())}`):
    // `rozieAttr` (→ `T | undefined`) for string attrs, `(expr) ?? undefined`
    // for numeric / boolean-enum ARIA (preserving `number`/`boolean | undefined`
    // without the string widening). Gated on a resolved null-default prop read at
    // an attribute-text position (shouldWrapAttrBinding) — a non-nullable prop
    // read, literal, component prop, controlled-input `value`, boolean attr, or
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
    // Phase 07.3 Plan 07.3-06 — D-01 React consumer-side two-way binding.
    // Emits the JSX attribute-pair `<propName>={local} on<Cap>Change={setter}`
    // where {local, setter} are resolved via resolveTwoWayTarget. The
    // propName casing is preserved (camelCase passes through colonPropToJsxName
    // unchanged when there are no hyphens / aria-/data- prefixes).
    const { local, setter } = resolveTwoWayTarget(attr.expression, ctx.ir);
    const propName = colonPropToJsxName(attr.name, ctx.elementTagKind);
    const eventProp = `on${propName.charAt(0).toUpperCase()}${propName.slice(1)}Change`;
    return {
      jsx: `${propName}={${local}} ${eventProp}={${setter}}`,
      diagnostics,
    };
  }

  // Phase 14 — `spreadBinding` is handled in `emitAttributes` before this
  // function is ever called (the JSX `{...obj}` spread has no name to render
  // as a pair). This guard is for TS exhaustiveness only.
  if (attr.kind === 'spreadBinding') {
    return { jsx: `{...${renderExpr(attr.expression, ctx.ir)}}`, diagnostics };
  }

  // interpolated
  const jsxName = colonPropToJsxName(attr.name, ctx.elementTagKind);
  // Build a backtick template literal directly without class-token splitting
  let lit = '';
  for (const seg of attr.segments) {
    if (seg.kind === 'static') {
      lit += decodeAttributeValue(seg.text).replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\r?\n/g, '\\n'); // B11: line break as an escape, out of reach of the re-indent. G3: references decoded — nothing decodes a JS string; R1: with attribute rules, so `&region=eu` stays as written
    } else {
      // Phase 26 (D-06/SPEC-4) — per-segment wrap. A non-primitive interpolated
      // into an attribute string renders portable JSON instead of `[object
      // Object]`. Raw when the segment is provably primitive (SPEC-3).
      const segCode = renderExpr(seg.expression, ctx.ir);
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
 * Phase 14 D-03/D-04/R6 — render an `r-bind` spread for the React target.
 *
 * Three cases:
 *   - `$attrs` (bare Identifier) → `{...attrs}` — EXEMPT from key normalization
 *     (D-04). `rewriteTemplateExpression` rewrites the `$attrs` accessor.
 *   - LITERAL ObjectExpression  → keys remapped at compile time
 *     (`class`→`className`, …); `__proto__`/`constructor`/`prototype` skipped.
 *     R6: when the element ALSO has an explicit `class` binding, the literal's
 *     `className` key is extracted (see `extractLiteralClassExpr`) and only the
 *     `rest` keys are spread here.
 *   - DYNAMIC (any other expr)  → gated on tag kind (quick 260804-f15):
 *       html          → `{...normalizeAttrs(<expr>)}`
 *       component/self→ `{...normalizeComponentAttrs(<expr>)}`
 *     The chosen runtime import is collected. Both helpers perform the SAME
 *     `FORBIDDEN_KEYS` strip from the same shared const AND both map
 *     `class`→`className` (D-02); they differ only in whether the rest of
 *     `REACT_ATTR_KEY_MAP` is applied. Un-wrapping to a bare `{...expr}` on a
 *     component tag was NOT an option — it would trade the naming bug for a
 *     prototype-pollution regression (T-14-05).
 *
 * KNOWN LIMITATION (RESEARCH Open Question 1 / Assumption A4) — for a DYNAMIC
 * `r-bind` object the keys are NOT known at compile time, so a `class`/`style`
 * key inside a dynamic spread CANNOT be extracted into the class/style merge.
 * Per RESEARCH Option (a) this is an accepted v1 limitation: React's own JSX
 * `{...obj}` last-wins ordering applies (a later `{...obj}` overrides an
 * earlier `className`). The R6 acceptance fixture uses a LITERAL `r-bind`, so
 * the literal path is the mandatory one and is fully merge-correct.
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
    return `{...${renderExpr(attr.expression, ctx.ir)}}`;
  }
  if (t.isObjectExpression(attr.expression)) {
    // D-03 LITERAL — compile-time key remap, zero runtime cost.
    // Quick 260804-4cy — gated on tag kind; component keys pass through
    // (except `class`→`className`, D-02).
    const remapped = remapObjectKeysReact(attr.expression, ctx.elementTagKind);
    if (hasExplicitClass) {
      // R6 — `className`/`style` already extracted into the merge paths; only
      // spread the remaining keys.
      const { rest } = splitClassStyleFromLiteral(remapped);
      return `{...${renderExpr(rest, ctx.ir)}}`;
    }
    return `{...${renderExpr(remapped, ctx.ir)}}`;
  }
  // D-03 DYNAMIC — runtime key remap.
  // Quick 260804-f15 — gated on tag kind, exactly like the LITERAL branch
  // above. A component tag receives the CHILD's declared prop names, so the DOM
  // alias table must not run; but a bare `{...expr}` would drop the runtime
  // `FORBIDDEN_KEYS` strip, so the gate selects a sibling helper that strips
  // identically (shared const) rather than un-wrapping. D-02: the component
  // helper STILL maps `class`→`className` — see `rbindKeyToJsxName` above.
  const isComponentTag = ctx.elementTagKind === 'component' || ctx.elementTagKind === 'self';
  const helper = isComponentTag ? 'normalizeComponentAttrs' : 'normalizeAttrs';
  ctx.collectors.runtime.add(helper);
  return `{...${helper}(${renderExpr(attr.expression, ctx.ir)})}`;
}

/**
 * Phase 15 D-19 — the magic accessor whose `r-on` spread is EXEMPT from key
 * normalization. A `$listeners` cluster already carries React JSX listener-
 * prop names (the consumer wrote `onClick`, not `click`), so it is spread
 * verbatim. Mirrors `isAttrsIdentifier` (Phase 14 D-04).
 *
 * Both the synthesized auto-fallthrough push (lowerTemplate.ts
 * `synthesizeListenersFallthrough`) and an author-written
 * `r-on="$listeners"` lower to a bare `$listeners` Identifier — the emitter
 * cannot (and need not) distinguish them.
 */
function isListenersIdentifier(expr: t.Expression): boolean {
  return t.isIdentifier(expr, { name: '$listeners' });
}

/**
 * Phase 15 — emit a single `ListenerSpreadIR` as a standalone JSX spread.
 *
 * Used when the per-element R6 merge logic determines that no static handler
 * collides with this spread (i.e. the spread reaches the DOM unwrapped).
 * When collisions exist, the spread is instead routed through a single
 * `mergeListeners(...)` call assembled by the per-element walker.
 *
 * Three cases:
 *   - bare `$listeners` (D-19 exempt)  →  `{...$listeners}` — no remap
 *   - LITERAL ObjectExpression         →  per-key dispatcher emit handles this
 *                                          entirely (the spread does not emit
 *                                          as `{...obj}`; it is fully consumed
 *                                          by the per-key path)
 *   - DYNAMIC expression               →  `{...normalizeListeners(<expr>)}`
 *                                          + `normalizeListeners` runtime
 *                                          import collected
 */
export function emitListenerSpread(spread: ListenerSpreadIR, ctx: EmitAttrCtx): string {
  if (isListenersIdentifier(spread.expression)) {
    // D-19 — $listeners spread, no key normalization.
    return `{...${renderExpr(spread.expression, ctx.ir)}}`;
  }
  // Dynamic spread — runtime key remap.
  ctx.collectors.runtime.add('normalizeListeners');
  return `{...normalizeListeners(${renderExpr(spread.expression, ctx.ir)})}`;
}

/**
 * Phase 15 — produce the source-text expression that builds an
 * `r-on` partial for inclusion in a `mergeListeners(...)` call (the
 * mixed-literal-and-dynamic R6 merge path).
 *
 *   - bare `$listeners` (D-19 exempt) → `$listeners` (raw identifier;
 *      consumer's $listeners cluster already carries target-native keys, so
 *      it is passed without a normalizeListeners wrap)
 *   - DYNAMIC expression              → `normalizeListeners(<expr>)`
 *                                       (collects the runtime import)
 *
 * LITERAL ObjectExpression spreads do NOT go through this function — when
 * literalKeys are present they participate in the per-key dispatcher emit
 * directly.
 */
export function emitListenerSpreadAsMergePartial(
  spread: ListenerSpreadIR,
  ctx: EmitAttrCtx,
): string {
  if (isListenersIdentifier(spread.expression)) {
    // D-19 — pass $listeners through unwrapped; consumer JSX already has
    // target-native keys.
    return renderExpr(spread.expression, ctx.ir);
  }
  // Dynamic — runtime key-remap.
  ctx.collectors.runtime.add('normalizeListeners');
  return `normalizeListeners(${renderExpr(spread.expression, ctx.ir)})`;
}

/**
 * Phase 14 R6 — extract a `class`/`className` value from an `r-bind` LITERAL so
 * it can be folded into the element's class-merge. Returns the value
 * expressions (class + style) when the spread is a literal carrying those
 * keys, else null entries. Dynamic spreads return nulls (keys unknowable —
 * see `emitSpread` KNOWN LIMITATION).
 */
function extractLiteralClassStyle(
  attr: Extract<AttributeBinding, { kind: 'spreadBinding' }>,
  ctx: EmitAttrCtx,
): { classValue: t.Expression | null; styleValue: t.Expression | null } {
  if (isAttrsIdentifier(attr.expression) || !t.isObjectExpression(attr.expression)) {
    return { classValue: null, styleValue: null };
  }
  // Quick 260804-4cy — same tag-kind gate as `emitSpread`, so the object this
  // split sees is byte-identical to the one that gets spread. `class` stays
  // exempt (D-02), so the `className` key the split keys off is still present
  // on a component tag and the R6 merge is unaffected.
  const remapped = remapObjectKeysReact(attr.expression, ctx.elementTagKind);
  const { classValue, styleValue } = splitClassStyleFromLiteral(remapped);
  return { classValue, styleValue };
}

/**
 * Phase 14 R6 — React-specific opaque-spread class-merge support.
 *
 * React's JSX `{...spread}` semantics are *last-wins* per key — a `className`
 * key inside the spread silently overwrites an earlier explicit `className=`
 * on the same element. For an OPAQUE spread (`$attrs` from auto-fallthrough,
 * or a dynamic `r-bind="obj"`) we cannot extract the spread's `className` at
 * compile time, so we instead need to:
 *
 *   1. Emit the spread FIRST (preserves all non-class keys reaching the DOM).
 *   2. Re-emit `className=` AFTER the spread, with `clsx(<base>, <readExpr>)`
 *      that reads the spread's `className` and appends it to our base class.
 *
 * Returns the source-level expression code to read `className` from at
 * runtime, or null for a LITERAL spread (whose class is extracted at compile
 * time elsewhere).
 *
 * `$attrs`            → `attrs.className`   (rewriteTemplateExpression already
 *                                            lowers `$attrs` → `attrs`)
 * Dynamic `r-bind`    → `normalizeAttrs(<expr>).className`  — the `class` key
 *                       in the source is remapped to `className` by
 *                       normalizeAttrs, so reading `.className` matches the
 *                       key that the JSX spread emits.
 * LITERAL `r-bind`    → null (handled by extractLiteralClassStyle path)
 */
function opaqueSpreadClassReadExpr(
  attr: Extract<AttributeBinding, { kind: 'spreadBinding' }>,
  ctx: EmitAttrCtx,
): string | null {
  if (t.isObjectExpression(attr.expression)) return null;
  if (isAttrsIdentifier(attr.expression)) {
    // `$attrs` lowers to `attrs` (the rest bucket synthesised by emitScript)
    // typed as `Record<string, unknown>`. Cast the indexed read to
    // `string | undefined` so `clsx(...)` accepts it directly — without
    // the cast, `attrs.className` widens to `unknown` and fails TS2345
    // under react-typecheck. The cast is conservative: practically every
    // consumer-passed className is a string, and clsx is happy with that
    // union without a cross-package import.
    return `(attrs.className as string | undefined)`;
  }
  // Dynamic — read `.className` off the normalized expression. normalizeAttrs
  // remaps `class` → `className` (HTML_TO_JSX_ATTR), matching the key that
  // the JSX `{...normalizeAttrs(expr)}` spread reaches the DOM with.
  //
  // D-09 SCOPE FENCE (quick 260804-f15) — this call site deliberately stays on
  // `normalizeAttrs` and is NOT gated on `ctx.elementTagKind`, even though the
  // sibling spread in `emitSpread` now is. The zero-diff argument: on React
  // BOTH helpers map `class`→`className` (D-02), so on a component tag the
  // spread emits `normalizeComponentAttrs(expr)` while this merge reads
  // `normalizeAttrs(expr).className` — the SAME object key carrying the SAME
  // value. The merge is value-correct unchanged.
  //
  // The only artifact is that an element with BOTH an explicit `:class` AND a
  // dynamic non-`$attrs` `r-bind` on a component tag imports both helpers.
  // That is honest — they do two different jobs — and it costs nothing.
  // Asserted by fixture: `rbindDynamicComponentTag.test.ts` GREEN GUARD-4.
  ctx.collectors.runtime.add('normalizeAttrs');
  const exprCode = renderExpr(attr.expression, ctx.ir);
  return `(normalizeAttrs(${exprCode}).className as string | undefined)`;
}

/**
 * Top-level entry: emit all attributes for an element. Buckets `class` and
 * `:class` together for single-className composition, and emits other
 * attributes through emitNonClassAttribute.
 *
 * Skips attributes that are CONSUMED upstream (r-* directives, @event, :key).
 */
export function emitAttributes(attrs: AttributeBinding[], ctx: EmitAttrCtx): EmitAttributesResult {
  const diagnostics: Diagnostic[] = [];
  if (attrs.length === 0) return { jsx: '', diagnostics };

  const buckets = bucket(attrs);
  const out: string[] = [];
  const consumed = new Set<AttributeBinding>();
  /**
   * R6 opaque-spread merge — when set, the deferred `className={...}` is
   * appended AFTER any spreads so JSX last-write ordering keeps our
   * (already-merged) `className` winning over the spread's `className` key.
   */
  let pendingPostSpreadClassName: string | null = null;

  // Phase 14 R6 — does the element have an explicit `class` binding? When so,
  // a `class`/`className` key inside an `r-bind` LITERAL must be folded into
  // the class-merge (not spread as a separate `className`, which would clobber
  // the explicit one). A bare `class` static / `:class` binding both bucket
  // under name `class` in Phase-2 IR.
  const hasExplicitClass = (buckets.get('class')?.length ?? 0) > 0;

  // Phase 14 R6 — synthesise extra `class` AttributeBindings from any `r-bind`
  // LITERAL that carries a `class` key, so `composeClassName` merges them with
  // the explicit `:class`. The synthetic bindings adopt the spread's source
  // position so the existing positional last-wins semantics are preserved.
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

  // Phase 14 R6 — OPAQUE-spread className-merge (React-specific). React's JSX
  // `{...spread}` is last-wins per key, so a spread's `className` silently
  // overwrites our explicit `className=` unless we re-emit `className=` AFTER
  // the spread with a `clsx(<base>, attrs.className)` that reads the spread's
  // `className` and appends it to the base class. Collect the source-level
  // "read className" expression for each opaque spread (in source order) so we
  // can append it to the base class value, AND emit the className attribute
  // AFTER the spreads.
  const opaqueSpreadClassReads: string[] = [];
  if (hasExplicitClass) {
    for (const a of attrs) {
      if (a.kind !== 'spreadBinding') continue;
      if (literalClassBindings.has(a)) continue; // LITERAL — already extracted.
      const readExpr = opaqueSpreadClassReadExpr(a, ctx);
      if (readExpr !== null) opaqueSpreadClassReads.push(readExpr);
    }
  }
  const needsPostSpreadClassName = opaqueSpreadClassReads.length > 0;

  for (const a of attrs) {
    if (consumed.has(a)) continue;

    // Phase 14 R2 / D-07 — the bare-spread `r-bind="<expr>"` form (and the
    // synthesized `$attrs` auto-fallthrough spread). React's native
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

    if (a.name === 'class') {
      // Bucket all attributes with name="class" — Phase 2 normalises both
      // `class="x"` (kind:'static') and `:class="{...}"` (kind:'binding') to
      // the same name, kind disambiguates.
      const classAttrs: AttributeBinding[] = [];
      const bucketAttrs = buckets.get('class') ?? [];
      for (const ba of bucketAttrs) {
        if (!consumed.has(ba)) {
          classAttrs.push(ba);
          consumed.add(ba);
        }
      }
      // R6 — fold in the class extracted from any `r-bind` LITERAL, in the
      // spread's source order (positional last-wins is preserved).
      const merged: AttributeBinding[] = [];
      for (const src of attrs) {
        if (src.kind === 'spreadBinding') {
          const synthetic = literalClassBindings.get(src);
          if (synthetic) merged.push(synthetic);
        } else if (classAttrs.includes(src)) {
          merged.push(src);
        }
      }
      if (merged.length === 0) continue;
      let classNameValue = composeClassName(merged, ctx);
      if (needsPostSpreadClassName) {
        // R6 opaque-spread merge: wrap the base value in `clsx(<base>,
        // <readExpr>...)` so an `extra-variant` className from `$attrs` (or a
        // dynamic spread) joins the explicit `btn primary` instead of
        // overwriting it. The className attribute is also DEFERRED past the
        // spread emission below — we hold it in pendingPostSpreadClassName and
        // append at the very end.
        ctx.collectors.runtime.add('clsx');
        const clsxArgs = [classNameValue, ...opaqueSpreadClassReads];
        classNameValue = `clsx(${clsxArgs.join(', ')})`;
        pendingPostSpreadClassName = `className={${classNameValue}}`;
      } else {
        out.push(`className={${classNameValue}}`);
      }
      continue;
    }

    const result = emitNonClassAttribute(a, ctx);
    out.push(result.jsx);
    for (const d of result.diagnostics) diagnostics.push(d);
    consumed.add(a);
  }

  // R6 opaque-spread merge: emit the deferred `className=` AFTER all
  // attrs/spreads so it wins JSX's last-write ordering.
  if (pendingPostSpreadClassName !== null) {
    out.push(pendingPostSpreadClassName);
  }

  return { jsx: out.join(' '), diagnostics };
}
