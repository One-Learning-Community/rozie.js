import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, query, queryAssignedElements, state } from 'lit/decorators.js';
import { SignalWatcher, effect, signal, untracked } from '@lit-labs/preact-signals';
import { RozieSlotDistributor, createLitControllableProperty, rozieAttr, rozieDisplay, rozieListeners, rozieSpread, rozieStyle } from '@rozie/runtime-lit';
import { repeat } from 'lit/directives/repeat.js';
import '@rozie-ui/popover-lit';
// virtual-core: the framework-agnostic windowing state machine (the data-table
// precedent — NO per-framework adapter). The static import is emitted unconditionally;
// every RUNTIME reference sits behind `if ($props.virtual)` / a `virtualizer` guard so
// the non-virtual emitted path executes none of it (byte-identical-off).
import { Virtualizer, elementScroll, observeElementRect, observeElementOffset, measureElement } from '@tanstack/virtual-core';

// ---- native option grouping (combobox-native-groups: src/internal/groupOptions.ts) ----
// The PURE stable-partition helper is a RUNTIME import (unlike listCore/windowing
// above, it is NOT a compile-time `.rzts` partial that dissolves at compile) —
// codegen's `copyInternal` vendors it verbatim into each leaf at
// `./internal/groupOptions`, mirroring command-palette's `scoreCommands.ts`.
import { groupOptions } from './internal/groupOptions';

// Windowing instance state (reassigned module-`let`s → React hoists to useRef; do NOT
// const). NULL until $onMount, ONLY constructed when $props.virtual. gridScrollEl is the
// captured .rozie-combobox-list scroll div; remeasurePending dedupes the deferred sweep.

// The typed public surface (typed-surface P1; always TypeScript). `value` /
// `option` stay `any`: options are consumer-shaped objects (or primitives) the
// component never inspects beyond the label/value/disabled resolvers.
/** `search` payload — the current input text. */
export interface ComboboxSearchPayload {
  query: string;
}
/** `change` payload — `option` is the raw source option (`null` for a clear or a free-text commit); `text` is set ONLY on free-text commits. */
export interface ComboboxChangePayload {
  value: any;
  option: any;
  selected: boolean;
  text?: string;
}
/** `create` payload — the (untrimmed) query the user asked to create. */
export interface ComboboxCreatePayload {
  query: string;
}
/** An entry of the `groups` prop. */
export interface ComboboxGroup {
  id: string;
  label: string;
}
/** `chip` slot params — `remove()` removes the chip and refocuses the input. */
export interface ComboboxChipSlotCtx {
  option: any;
  remove: () => void;
  index: number;
}
/** `option` slot params. */
export interface ComboboxOptionSlotCtx {
  option: any;
  index: number;
  active: boolean;
  selected: boolean;
  disabled: boolean;
}
/** `empty` / `create` slot params. */
export interface ComboboxQuerySlotCtx {
  query: string;
}
/** `groupHeading` slot params. */
export interface ComboboxGroupHeadingSlotCtx {
  group: ComboboxGroup;
}
/** `groupMore` slot params. */
export interface ComboboxGroupMoreSlotCtx {
  group: ComboboxGroup | null;
  hidden: number;
  expand: () => void;
}

export interface RozieComboboxEventMap extends Omit<HTMLElementEventMap, 'search' | 'change' | 'create' | 'value-change'> {
  'search': CustomEvent<ComboboxSearchPayload>;
  'change': CustomEvent<ComboboxChangePayload>;
  'create': CustomEvent<ComboboxCreatePayload>;
  'value-change': CustomEvent<unknown>;
}

interface RozieChipSlotCtx {
  option: any;
  remove: () => void;
  index: number;
}

interface RozieOptionSlotCtx {
  option: any;
  index: number;
  active: boolean;
  selected: boolean;
  disabled: boolean;
}

interface RozieEmptySlotCtx {
  query: string;
}

interface RozieCreateSlotCtx {
  query: string;
}

interface RozieGroupHeadingSlotCtx {
  group: ComboboxGroup;
}

interface RozieGroupMoreSlotCtx {
  group: ComboboxGroup | null;
  hidden: number;
  expand: () => void;
}

@customElement('rozie-combobox')
export default class Combobox extends SignalWatcher(LitElement) {
  static shadowRootOptions: ShadowRootInit = { ...LitElement.shadowRootOptions, slotAssignment: 'manual' };

  static styles = css`
:host{display:contents}
.rozie-combobox[data-rozie-s-9546115a] {
  position: relative;
  display: inline-block;
  width: var(--rozie-combobox-width, var(--rcb-width, 16rem));
  font: var(--rozie-combobox-font, inherit);
  /* The text color reaches everything inside the root (input, chips), not only the input. */
  color: var(--rozie-combobox-color, var(--rcb-color, inherit));
}
.rozie-combobox-input[data-rozie-s-9546115a] {
  box-sizing: border-box;
  /* Phase 86 R2 (plan 86-03): EXPLICIT width, not \`100%\`. The input now renders
     inside popover's \`.rozie-popover-anchor\` (\`display: inline-block\`,
     shrink-to-fit) rather than as a direct 100%-width child of \`.rozie-combobox\`
     (\`width: var(--rozie-combobox-width, var(--rcb-width, 16rem))\`) — a percentage width here would
     be circular against that shrink-to-fit ancestor (CSS 2.1 §10.3.3: an
     unresolvable percentage against an auto-width parent degrades to the
     intrinsic/auto size, NOT the control's real width), which is exactly the
     bug this fixes: \`anchorEl\`'s measured rect must equal the input's real box
     for Floating UI's positioning AND \`matchWidth\`'s reference width to be
     correct. Reads the SAME \`--rozie-combobox-width\` token \`.rozie-combobox\`
     itself uses, so the rendered pixel width is IDENTICAL to before this change
     in the default (non-inline) case. \`.rozie-combobox--inline
     .rozie-combobox-input\` below restores \`100%\` for the inline pass-through
     path, where \`.rozie-combobox\` itself stretches to its container (unaffected
     by this fix — \`disablePositioning\` skips anchor measurement entirely there). */
  width: var(--rozie-combobox-width, var(--rcb-width, 16rem));
  padding: var(--rozie-combobox-input-padding, var(--rcb-input-padding, 0.5rem 0.75rem));
  font: inherit;
  color: var(--rozie-combobox-color, var(--rcb-color, inherit));
  background: var(--rozie-combobox-bg, var(--rcb-bg, #fff));
  border: var(--rozie-combobox-border-width, var(--rcb-border-width, 1px)) solid var(--rozie-combobox-border-color, var(--rcb-border-color, rgba(0, 0, 0, 0.25)));
  border-radius: var(--rozie-combobox-radius, var(--rcb-radius, 0.5rem));
  /*
    Render-neutral bottom-divider token (260715-50l finding 3). A longhand
    AFTER the \`border:\` shorthand above so it wins on the bottom side; the
    fallback REPLICATES the shorthand's own bottom (border-width solid
    border-color) so default rendering is byte-for-render unchanged. Lets a
    consumer (e.g. command-palette) render a borderless-with-underline input
    without touching the other three sides.
  */
  border-bottom: var(--rozie-combobox-input-underline, var(--rozie-combobox-border-width, var(--rcb-border-width, 1px)) solid var(--rozie-combobox-border-color, var(--rcb-border-color, rgba(0, 0, 0, 0.25))));
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.rozie-combobox-input[data-rozie-s-9546115a]:focus {
  /* Decoupled from --rozie-combobox-accent (finding 3) so a consumer can */
  /* neutralize the focus BORDER without touching the selected-option accent. */
  border-color: var(--rozie-combobox-focus-border-color, var(--rozie-combobox-accent, var(--rcb-accent, #0066cc)));
  box-shadow: 0 0 0 var(--rozie-combobox-focus-ring-width, var(--rcb-focus-ring-width, 3px)) var(--rozie-combobox-focus-ring-color, var(--rcb-focus-ring-color, rgba(0, 102, 204, 0.25)));
  /*
    Same underline token, focus-colored fallback — the longhand keeps
    WINNING on the bottom side over the :focus border-color override above,
    so a consumer-set divider survives both blurred and focused states.
  */
  border-bottom: var(--rozie-combobox-input-underline, var(--rozie-combobox-border-width, var(--rcb-border-width, 1px)) solid var(--rozie-combobox-focus-border-color, var(--rozie-combobox-accent, var(--rcb-accent, #0066cc))));
}
.rozie-combobox--disabled[data-rozie-s-9546115a] .rozie-combobox-input[data-rozie-s-9546115a] {
  cursor: not-allowed;
  opacity: var(--rozie-combobox-disabled-opacity, var(--rcb-disabled-opacity, 0.55));
  background: var(--rozie-combobox-disabled-bg, var(--rcb-disabled-bg, rgba(0, 0, 0, 0.04)));
}
.rozie-combobox-list[data-rozie-s-9546115a] {
  margin: 0;
  padding: var(--rozie-combobox-list-padding, var(--rcb-list-padding, 0.25rem));
  list-style: none;
  max-height: var(--rozie-combobox-list-max-height, var(--rcb-list-max-height, 16rem));
  overflow-y: auto;
  background: var(--rozie-combobox-list-bg, var(--rcb-list-bg, #fff));
  /* Set here too: the list sits inside the composed popover, which sets its own text color. */
  color: var(--rozie-combobox-color, var(--rcb-color, inherit));
  border: var(--rozie-combobox-border-width, var(--rcb-border-width, 1px)) solid var(--rozie-combobox-list-border-color, var(--rcb-list-border-color, rgba(0, 0, 0, 0.15)));
  border-radius: var(--rozie-combobox-radius, var(--rcb-radius, 0.5rem));
  box-shadow: var(--rozie-combobox-list-shadow, var(--rcb-list-shadow, 0 10px 24px rgba(0, 0, 0, 0.16)));
}
.rozie-combobox-option[data-rozie-s-9546115a] {
  padding: var(--rozie-combobox-option-padding, var(--rcb-option-padding, 0.4rem 0.6rem));
  border-radius: var(--rozie-combobox-option-radius, var(--rcb-option-radius, 0.375rem));
  cursor: pointer;
  color: var(--rozie-combobox-option-color, inherit);
}
.rozie-combobox-option--active[data-rozie-s-9546115a] {
  background: var(--rozie-combobox-option-active-bg, var(--rcb-option-active-bg, rgba(0, 102, 204, 0.12)));
}
.rozie-combobox-option--selected[data-rozie-s-9546115a] {
  font-weight: var(--rozie-combobox-option-selected-weight, var(--rcb-option-selected-weight, 600));
  color: var(--rozie-combobox-option-selected-color, var(--rozie-combobox-accent, var(--rcb-option-selected-color, var(--rcb-accent, #0066cc))));
}
.rozie-combobox-option--disabled[data-rozie-s-9546115a] {
  cursor: not-allowed;
  opacity: var(--rozie-combobox-option-disabled-opacity, var(--rcb-option-disabled-opacity, 0.45));
}
.rozie-combobox-empty[data-rozie-s-9546115a] {
  padding: var(--rozie-combobox-empty-padding, var(--rcb-empty-padding, 0.5rem 0.6rem));
  color: var(--rozie-combobox-empty-color, var(--rcb-empty-color, rgba(0, 0, 0, 0.5)));
  list-style: none;
}
.rozie-combobox-group[data-rozie-s-9546115a] {
  list-style: none;
}
.rozie-combobox-group-heading[data-rozie-s-9546115a] {
  /* Render-neutral section-separation token (260715-50l finding 4) — default */
  /* 0 = unchanged; a consumer-set value separates the leading ungrouped */
  /* block from the first group heading. */
  margin-top: var(--rozie-combobox-group-heading-margin-top, var(--rcb-group-heading-margin-top, 0));
  padding: var(--rozie-combobox-group-heading-padding, var(--rcb-group-heading-padding, 0.35rem 0.6rem 0.15rem));
  font-size: var(--rozie-combobox-group-heading-size, var(--rcb-group-heading-size, 0.75rem));
  font-weight: var(--rozie-combobox-group-heading-weight, var(--rcb-group-heading-weight, 600));
  text-transform: var(--rozie-combobox-group-heading-transform, var(--rcb-group-heading-transform, uppercase));
  letter-spacing: var(--rozie-combobox-group-heading-letter-spacing, var(--rcb-group-heading-letter-spacing, 0.03em));
  color: var(--rozie-combobox-group-heading-color, var(--rcb-group-heading-color, rgba(0, 0, 0, 0.5)));
  pointer-events: none;
  user-select: none;
}
.rozie-combobox-more[data-rozie-s-9546115a] {
  cursor: pointer;
  color: var(--rozie-combobox-more-color, var(--rcb-more-color, rgba(0, 0, 0, 0.55)));
  font-size: var(--rozie-combobox-more-size, var(--rcb-more-size, 0.875rem));
}
.rozie-combobox-create[data-rozie-s-9546115a] {
  cursor: pointer;
  color: var(--rozie-combobox-create-color, var(--rozie-combobox-accent, var(--rcb-accent, #0066cc)));
  background: var(--rozie-combobox-create-bg, var(--rcb-create-bg, transparent));
}
.rozie-combobox-spacer[data-rozie-s-9546115a] { margin: 0; padding: 0; border: 0; list-style: none; }
.rozie-combobox-list--virtual[data-rozie-s-9546115a] { overflow-anchor: none; }
.rozie-combobox-chips[data-rozie-s-9546115a] {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--rozie-combobox-chip-gap, var(--rcb-chip-gap, 0.4rem));
  padding: var(--rozie-combobox-chips-padding, var(--rcb-chips-padding, 0.35rem 0.45rem 0 0.45rem));
  margin: 0;
  list-style: none;
}
.rozie-combobox-chip[data-rozie-s-9546115a] {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: var(--rozie-combobox-chip-padding, var(--rcb-chip-padding, 0.15rem 0.5rem));
  font-size: var(--rozie-combobox-chip-size, var(--rcb-chip-size, 0.85rem));
  color: var(--rozie-combobox-chip-color, inherit);
  background: var(--rozie-combobox-chip-bg, var(--rcb-chip-bg, rgba(0, 102, 204, 0.12)));
  border-radius: var(--rozie-combobox-chip-radius, var(--rcb-chip-radius, 0.375rem));
  white-space: nowrap;
}
.rozie-combobox-chip__remove[data-rozie-s-9546115a] {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--rozie-combobox-chip-remove-size, var(--rcb-chip-remove-size, 1.1rem));
  height: var(--rozie-combobox-chip-remove-size, var(--rcb-chip-remove-size, 1.1rem));
  padding: 0;
  font: inherit;
  line-height: 1;
  color: var(--rozie-combobox-chip-remove-color, var(--rcb-chip-remove-color, currentColor));
  background: transparent;
  border: none;
  border-radius: 50%;
  cursor: pointer;
  transition: color 0.15s;
}
.rozie-combobox-chip__remove[data-rozie-s-9546115a]:hover:not([data-rozie-s-9546115a]:disabled) {
  color: var(--rozie-combobox-chip-remove-hover-color, var(--rozie-combobox-accent, var(--rcb-accent, #0066cc)));
}
.rozie-combobox-chip__remove[data-rozie-s-9546115a]:disabled {
  cursor: not-allowed;
  opacity: var(--rozie-combobox-option-disabled-opacity, var(--rcb-option-disabled-opacity, 0.45));
}
.rozie-combobox-control[data-rozie-s-9546115a] {
  display: contents;
}
.rozie-combobox--block[data-rozie-s-9546115a] {
  display: block;
  width: 100%;
  container-type: inline-size;
}
.rozie-combobox--block[data-rozie-s-9546115a] .rozie-combobox-control[data-rozie-s-9546115a] {
  display: block;
  width: 100cqw;
}
.rozie-combobox--block[data-rozie-s-9546115a] .rozie-combobox-input[data-rozie-s-9546115a] {
  width: 100%;
}
.rozie-combobox--chips-inline[data-rozie-s-9546115a] {
  container-type: inline-size;
}
.rozie-combobox--chips-inline[data-rozie-s-9546115a] .rozie-combobox-control[data-rozie-s-9546115a] {
  box-sizing: border-box;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--rozie-combobox-chip-gap, var(--rcb-chip-gap, 0.4rem));
  width: 100cqw;
  padding: var(--rozie-combobox-inline-padding, var(--rcb-inline-padding, 0.3rem 0.45rem));
  background: var(--rozie-combobox-bg, var(--rcb-bg, #fff));
  border: var(--rozie-combobox-border-width, var(--rcb-border-width, 1px)) solid var(--rozie-combobox-border-color, var(--rcb-border-color, rgba(0, 0, 0, 0.25)));
  border-radius: var(--rozie-combobox-radius, var(--rcb-radius, 0.5rem));
  transition: border-color 0.15s, box-shadow 0.15s;
}
.rozie-combobox--chips-inline[data-rozie-s-9546115a] .rozie-combobox-control[data-rozie-s-9546115a]:focus-within {
  border-color: var(--rozie-combobox-focus-border-color, var(--rozie-combobox-accent, var(--rcb-accent, #0066cc)));
  box-shadow: 0 0 0 var(--rozie-combobox-focus-ring-width, var(--rcb-focus-ring-width, 3px)) var(--rozie-combobox-focus-ring-color, var(--rcb-focus-ring-color, rgba(0, 102, 204, 0.25)));
}
.rozie-combobox--chips-inline[data-rozie-s-9546115a] .rozie-combobox-chips[data-rozie-s-9546115a] {
  display: contents;
}
.rozie-combobox--chips-inline[data-rozie-s-9546115a] .rozie-combobox-input[data-rozie-s-9546115a],
.rozie-combobox--chips-inline[data-rozie-s-9546115a] .rozie-combobox-input[data-rozie-s-9546115a]:focus {
  flex: 1 1 var(--rozie-combobox-inline-input-min-width, var(--rcb-inline-input-min-width, 6rem));
  width: auto;
  min-width: var(--rozie-combobox-inline-input-min-width, var(--rcb-inline-input-min-width, 6rem));
  padding: var(--rozie-combobox-inline-input-padding, var(--rcb-inline-input-padding, 0.2rem 0.25rem));
  background: transparent;
  border: none;
  box-shadow: none;
}
.rozie-combobox--inline[data-rozie-s-9546115a] {
  display: block;
  width: 100%;
}
.rozie-combobox--inline[data-rozie-s-9546115a] .rozie-combobox-list[data-rozie-s-9546115a] {
  /* \`position: static\` dropped (plan 86-03): \`.rozie-combobox-list\` carries no
     absolute positioning to undo anymore — that geometry lives on popover's
     \`.rozie-popover-floating\`, and \`:disable-positioning="$props.inline"\`
     (D-09) already renders it as a static pass-through via popover's own
     \`.rozie-popover-floating--static\` rule. */
  margin-top: var(--rozie-combobox-list-gap, var(--rcb-list-gap, 0.25rem));
  border: none;
  border-radius: 0;
  box-shadow: none;
}
.rozie-combobox--inline[data-rozie-s-9546115a] .rozie-combobox-input[data-rozie-s-9546115a] {
  width: 100%;
}
`;

  /**
   * The selected option's value (two-way `r-model`). As the sole `model: true` prop it drives the Angular `ControlValueAccessor`, so a combobox **is** a form control (`[(ngModel)]` / `[formControl]` bind directly). `null` when nothing is selected.
   * @example
   * <rozie-combobox .value=${country} @value-change=${…} .options=${countries}></rozie-combobox>
   */
  @property({ type: Object, attribute: 'value' }) _value_attr: unknown = null;
  private _valueControllable = createLitControllableProperty<unknown>({ host: this, eventName: 'value-change', defaultValue: null, initialControlledValue: undefined });
  /**
   * The option list — `[{ value, label, disabled?, group? }]`. `label` is the displayed text (and what client filtering matches against), `value` is what `r-model:value` reads and writes, an optional `disabled` flag makes an option non-selectable, and an optional `group` string buckets the option under a matching entry of the `groups` prop (or a first-appearance fallback section) when grouping is active.
   */
  @property({ type: Array }) options: any[] = [];
  /**
   * Placeholder text shown in the input while it is empty.
   */
  @property({ type: String, reflect: true }) placeholder: string = '';
  /**
   * Disable the control — the input becomes non-interactive and the popup cannot be opened. Also sets the Angular `ControlValueAccessor` disabled state.
   */
  @property({ type: Boolean, reflect: true }) disabled: boolean = false;
  /**
   * Opt **out** of built-in client filtering (async / server-side mode): render `options` exactly as supplied and rely on the `search` event to refetch. By default the component filters `options` by `label`, case-insensitively, against the typed query.
   */
  @property({ type: Boolean, reflect: true, attribute: 'disable-filter' }) disableFilter: boolean = false;
  /**
   * Accessible name for the input (`aria-label`), used when there is no visible `<label for>` pointing at it. Provide this (or an external label) so the combobox is announced.
   */
  @property({ type: String, reflect: true, attribute: 'aria-label' }) ariaLabel: string | null = null;
  /**
   * Id base for the listbox, option and popup elements — `aria-activedescendant` needs real ids. Option ids are derived as `idBase + "-opt-" + i`, the listbox id is `idBase + "-list"`. Leave it empty (the default) and each instance generates a unique id base after mount (`rozie-combobox-<n>`); set it when you need stable, predictable ids. Named `idBase` (not `id`) to avoid shadowing `HTMLElement.id` on the Lit custom element.
   */
  @property({ type: String, reflect: true, attribute: 'id-base' }) idBase: string = '';
  /**
   * Render the results list in normal flow (static) rather than as an absolutely-positioned popup. Use when embedding the combobox inside an `overflow:hidden` container (e.g. a command palette) so the list is not clipped. Defaults `false` (standalone dropdown behavior).
   */
  @property({ type: Boolean, reflect: true }) inline: boolean = false;
  /**
   * Close the popup after a selection commits. Unset (default) resolves through `effectiveCloseOnSelect()`: `true` in single-select (today's default behavior) and `false` in `multiple` mode, where closing after every chip pick would make multi-select unusable. Pass an explicit `true` or `false` to override in either mode.
   */
  @property({ type: Boolean, reflect: true, attribute: 'close-on-select' }) closeOnSelect: boolean | null = null;
  /**
   * `value` widens to hold an **array** of selected values and remains the sole `model: true` prop, so the Angular `ControlValueAccessor` is preserved (a second model would forfeit it — `ROZ125`). Re-selecting an already-selected option toggles it off. Default `false` is byte-identical to single-select.
   */
  @property({ type: Boolean, reflect: true }) multiple: boolean = false;
  /**
   * When the user commits text matching no option (case-insensitive, trimmed, exact label equality — no Unicode normalization applied), combobox emits `create` with the query and writes NOTHING to `value` — the consumer adds the option to `options` and updates the model itself. Composes with `multiple`. Turning this on replaces the `#empty` fill with the `#create` row whenever the query is creatable (non-empty, no exact match); `#empty` still renders for an empty or whitespace-only query. Default `false` is byte-identical to today.
   */
  @property({ type: Boolean, reflect: true }) creatable: boolean = false;
  /**
   * Resolver override for an object option's display label — `(option) => string`. Falls back to the option's `.label` property.
   */
  @property({ type: Function, attribute: 'option-label' }) optionLabel: ((...args: any[]) => any) | null = null;
  /**
   * Resolver override for an object option's committed value — `(option) => value`. Falls back to the option's `.value` property.
   */
  @property({ type: Function, attribute: 'option-value' }) optionValue: ((...args: any[]) => any) | null = null;
  /**
   * Resolver override marking an option non-selectable — `(option) => boolean`. Falls back to the option's `.disabled` property.
   */
  @property({ type: Function, attribute: 'option-disabled' }) optionDisabled: ((...args: any[]) => any) | null = null;
  /**
   * Opt-in vertical **option windowing** for long lists. When `true`, only the visible slice of options renders inside a bounded scrolling popup (leading/trailing spacers preserve the total scroll height), windowing over the filtered option set. Default `false` is byte-identical to a non-windowed combobox. Pair with `inline` + `maxHeight` so the windowed scroll container is bounded.
   */
  @property({ type: Boolean, reflect: true }) virtual: boolean = false;
  /**
   * Estimated option row height (px) seeding the windowing engine before `measureElement` refines actual heights. Only consulted when `virtual` is on.
   */
  @property({ type: Number, reflect: true, attribute: 'estimate-row-height' }) estimateRowHeight: number = 36;
  /**
   * A CSS length string bounding the popup scroll container when `virtual` is on (e.g. `'320px'`). Mirrored to the `--rozie-combobox-list-max-height` custom property; the prop wins, the token is the fallback. Ignored when `virtual` is off.
   */
  @property({ type: String, reflect: true, attribute: 'max-height' }) maxHeight: string = '';
  /**
   * Ordered section list `[{ id, label }]` setting group order + heading text. Options are partitioned by their optional `group?` string; groups present on options but absent here fall back to first-appearance order after the listed ones. Empty/absent ⇒ flat, ungrouped rendering (default).
   */
  @property({ type: Array }) groups: any[] = [];
  /**
   * Cap each native section group to its first `groupCap` results, adding a keyboard-reachable '+N more' row that expands that group IN PLACE when activated. `0`/absent = uncapped (default). Only applies to the non-virtual grouped render (`groups` non-empty); ignored when `virtual` is on.
   */
  @property({ type: Number, reflect: true, attribute: 'group-cap' }) groupCap: number = 0;
  /**
   * Floating UI placement of the popup relative to the control, forwarded to the composed `@rozie-ui/popover` leaf — one of `top`/`right`/`bottom`/`left`, each optionally suffixed `-start`/`-end`. Default `"bottom-start"` matches the pre-Phase-86 static popup alignment (flush with the control's left edge). Ignored when `inline` is set.
   */
  @property({ type: String, reflect: true }) placement: string = 'bottom-start';
  /**
   * Gap in pixels between the control and the popup, forwarded to the composed `@rozie-ui/popover` leaf. Default `4` preserves the pre-Phase-86 resting gap (`--rozie-combobox-list-gap`). Ignored when `inline` is set.
   */
  @property({ type: Number, reflect: true }) offset: number = 4;
  /**
   * Disable the popup's Floating UI `flip` middleware (forwarded to the composed `@rozie-ui/popover` leaf). By default the popup flips above the control when it would overflow the viewport below; set this to keep it pinned to `placement` regardless. Ignored when `inline` is set.
   */
  @property({ type: Boolean, reflect: true, attribute: 'disable-flip' }) disableFlip: boolean = false;
  /**
   * Disable the popup's Floating UI `shift` middleware (forwarded to the composed `@rozie-ui/popover` leaf). By default the popup shifts to stay within the viewport; set this to keep it strictly aligned to the control. Ignored when `inline` is set.
   */
  @property({ type: Boolean, reflect: true, attribute: 'disable-shift' }) disableShift: boolean = false;
  /**
   * Fill the container: the root becomes `display: block; width: 100%`, the control (chips + input) stretches to that width, and the width-matched popup follows. Adds the `rozie-combobox--block` modifier class on the root. Default `false` keeps the fixed `--rozie-combobox-width` sizing.
   */
  @property({ type: Boolean, reflect: true }) block: boolean = false;
  /**
   * Chip rail layout under `multiple`: `'stacked'` (default) renders the chips above the input; `'inline'` puts the chips and the input on ONE wrapping row (the Tags layout), with the input taking the remaining width (`flex: 1`, never narrower than `--rozie-combobox-inline-input-min-width`). Only meaningful with `multiple`.
   */
  @property({ type: String, reflect: true, attribute: 'chip-layout' }) chipLayout: string = 'stacked';
  /**
   * Do not open the list when the input gains focus. Typing and ArrowDown / ArrowUp still open it. Default `false` opens on focus.
   */
  @property({ type: Boolean, reflect: true, attribute: 'disable-open-on-focus' }) disableOpenOnFocus: boolean = false;
  /**
   * Show nothing instead of the empty state: when there are no option rows and no create row, the popup is not shown, the input reports `aria-expanded="false"`, and Escape is left to the host (not `preventDefault`ed). This is the supported way to render no popup at all; filling the `empty` slot with nothing still renders the fallback on most targets.
   */
  @property({ type: Boolean, reflect: true, attribute: 'hide-empty' }) hideEmpty: boolean = false;
  /**
   * Keys that commit the **typed text** as a value (matched against the key event's `key`), under `multiple` only — a delimiter never picks the highlighted option. Character entries (e.g. `[',', ';']`) also split pasted text: a paste containing a delimiter is split on them, every non-empty trimmed part that `validate` accepts is committed, and the rejected parts are inserted at the caret (replacing the selection) like an ordinary paste, so text typed before the paste is kept. Use `splitPaste` to replace this split. `'Enter'` and `'Tab'` are allowed; Enter then commits the typed text only when no option is highlighted. A non-empty list (or `validate`, `splitPaste` or `commitOnBlur`) turns on free-text commits, so Enter with no highlighted option commits the typed text too. Default `[]` (off).
   * @example
   * <rozie-combobox multiple .value=${to} @value-change=${…} .options=${contacts} .delimiters=${delims}></rozie-combobox>
   */
  @property({ type: Array }) delimiters: any[] = [];
  /**
   * Free-text gate and normaliser, `(text: string) => string | boolean | null | undefined`, under `multiple` only. Called with the trimmed typed (or pasted) text before every free-text commit. Return the **string to store** (e.g. the bare address out of `Sam Roe <sam@x.test>`), `true` to store the text as typed, or a falsy value (`false` / `null` / `''`) to reject it — rejected text stays in the input. The same shape as Tags' `validate`. Setting it also turns on free-text commits (Enter with no highlighted option commits the typed text). A free-text commit appends the stored string to `value` (skipped when already present), clears the input, and emits `change` with `option: null` and the stored string as `text`.
   * @example
   * <rozie-combobox multiple .value=${to} @value-change=${…} .options=${contacts} .validate=${toAddress}></rozie-combobox>
   */
  @property({ type: Function }) validate: ((...args: any[]) => any) | null = null;
  /**
   * Replaces the built-in paste split, `(text: string) => string[] | null`, under `multiple` only. Called with the clipboard text on every paste. Return the parts to commit — each is trimmed and passed through `validate`; accepted parts are committed and the rejected ones are inserted at the caret — or `null` to leave the paste to the browser untouched. Use it for syntax the delimiter split cannot know about, e.g. a quoted display name containing a comma (`"Roe, Sam" <sam@x.test>`). Setting it also turns on free-text commits.
   * @example
   * <rozie-combobox multiple .value=${to} @value-change=${…} .options=${contacts} .validate=${toAddress} .splitPaste=${splitAddresses}></rozie-combobox>
   */
  @property({ type: Function, attribute: 'split-paste' }) splitPaste: ((...args: any[]) => any) | null = null;
  /**
   * Commit the typed text when the input loses focus, under `multiple` only, through `validate` like every other free-text commit: accepted text is committed and the input cleared, rejected text stays. A blur into a pinned host sub-surface (`pinOpen(true)`) does not commit. Setting it also turns on free-text commits. Default `false`.
   */
  @property({ type: Boolean, reflect: true, attribute: 'commit-on-blur' }) commitOnBlur: boolean = false;
  /**
   * Tab picks the highlighted option while the popup is visible and an option is highlighted, keeping focus in the input. When nothing is picked, Tab moves focus normally. Default `false` (Tab always moves focus).
   */
  @property({ type: Boolean, reflect: true, attribute: 'select-on-tab' }) selectOnTab: boolean = false;
  private _inputText = signal('');
  private _isOpen = signal(false);
  private _activeIndex = signal(-1);
  private _rows = signal<any[]>([]);
  private _windowVer = signal(0);
  private _editVer = signal(0);
  private _expandedGroups = signal<any>({});
  private _createdQuery = signal<any>(null);
  private _pinned = signal(false);
  private _autoId = signal('');
  @query('[data-rozie-ref="inputEl"]') private _refInputEl!: HTMLElement;
  @query('[data-rozie-ref="__rozieRoot"]') private _ref__rozieRoot!: HTMLElement;
private __rozieWatchInitial_0 = true;
private __rozieWatchPrev_1: unknown;
private __rozieWatchInitial_1 = true;
private __rozieFirstUpdateDone = false;

  private _rozieSlotDistributor = new RozieSlotDistributor(this);

  @state() private _hasSlotChip = false;
  @queryAssignedElements({ slot: 'chip', flatten: true }) private _slotChipElements!: Element[];
  @property({ attribute: false }) chip?: (scope: { option: any; remove: () => void; index: number }) => unknown;
  @state() private _hasSlotOption = false;
  @queryAssignedElements({ slot: 'option', flatten: true }) private _slotOptionElements!: Element[];
  @property({ attribute: false }) option?: (scope: { option: any; index: number; active: boolean; selected: boolean; disabled: boolean }) => unknown;
  @state() private _hasSlotEmpty = false;
  @queryAssignedElements({ slot: 'empty', flatten: true }) private _slotEmptyElements!: Element[];
  @property({ attribute: false }) empty?: (scope: { query: string }) => unknown;
  @state() private _hasSlotCreate = false;
  @queryAssignedElements({ slot: 'create', flatten: true }) private _slotCreateElements!: Element[];
  @property({ attribute: false }) create?: (scope: { query: string }) => unknown;
  @state() private _hasSlotGroupHeading = false;
  @queryAssignedElements({ slot: 'groupHeading', flatten: true }) private _slotGroupHeadingElements!: Element[];
  @property({ attribute: false }) groupHeading?: (scope: { group: ComboboxGroup }) => unknown;
  @state() private _hasSlotGroupMore = false;
  @queryAssignedElements({ slot: 'groupMore', flatten: true }) private _slotGroupMoreElements!: Element[];
  @property({ attribute: false }) groupMore?: (scope: { group: ComboboxGroup | null; hidden: number; expand: () => void }) => unknown;
  // Phase 79 Plan 08 (R4) contract for 79-09: the record intake for
  // record-routed slot fills. 79-09's consumer-side emitSlotFiller
  // accumulates an object literal onto the SAME `.rozieSlots=${{ ... }}`
  // open-tag binding; the KEY is the fill's authored (possibly
  // non-identifier) name and the VALUE is a scope-taking render
  // function. `rozieSlots?.[name]` must be checked BEFORE the legacy
  // named function-prop / <slot> fallback (AC-9). Attribute
  // deserialization is disabled — this is a function-valued record,
  // never reflected to/from an HTML attribute.
  @property({ attribute: false }) rozieSlots?: Record<string, (scope: any) => unknown>;

  private _disconnectCleanups: Array<() => void> = [];
  // Re-parenting guard: set true once the deferred teardown has actually
  // run (a genuine un-mount), so a subsequent reconnect knows to re-arm.
  private _rozieTornDown = false;

  private _armListeners(): void {
    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="chip"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotChip = this._slotChipElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="option"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotOption = this._slotOptionElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="empty"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotEmpty = this._slotEmptyElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="create"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotCreate = this._slotCreateElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="groupHeading"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotGroupHeading = this._slotGroupHeadingElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="groupMore"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotGroupMore = this._slotGroupMoreElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }
  }

  connectedCallback(): void {
    // Phase 07.3.1 D-LIT-15 — pre-seed _hasSlot<X> from light DOM so first render isn't deadlocked.
    this._hasSlotChip = Array.from(this.children).some((el) => el.getAttribute('slot') === 'chip');
    this._hasSlotOption = Array.from(this.children).some((el) => el.getAttribute('slot') === 'option');
    this._hasSlotEmpty = Array.from(this.children).some((el) => el.getAttribute('slot') === 'empty');
    this._hasSlotCreate = Array.from(this.children).some((el) => el.getAttribute('slot') === 'create');
    this._hasSlotGroupHeading = Array.from(this.children).some((el) => el.getAttribute('slot') === 'groupHeading');
    this._hasSlotGroupMore = Array.from(this.children).some((el) => el.getAttribute('slot') === 'groupMore');
    super.connectedCallback();
    if (this.hasUpdated && this._rozieTornDown) { this._rozieTornDown = false; this.firstUpdated(); }
  }

  firstUpdated(): void {
    this._rozieTornDown = false;
    if (!this.isConnected) { this._rozieTornDown = true; return; }

    this._armListeners();

    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => this.value)(); untracked(() => { if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } (() => {
      this.syncQueryToValue();
    })(); }); }));
    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => (this.options ? this.options.length : 0) + '|' + this._inputText.value)(); untracked(() => { this.__rozieWatchPrev_1 = __watchVal; if (this.__rozieWatchInitial_1) { this.__rozieWatchInitial_1 = false; return; } (() => {
      if (this._expandedGroups.value && Object.keys(this._expandedGroups.value).length) this._expandedGroups.value = {};
      this.syncRows();
      if (this.virtual && this.virtualizer) {
        this.virtualizer.setOptions(this.virtualizerOptions());
        this.virtualizer._willUpdate();
        this._windowVer.value = this._windowVer.value + 1;
        this.scheduleRemeasure();
      }
    })(); }); }));

    if (!this.idBase) this._autoId.value = 'rozie-combobox-' + this.nextAutoId();
    this.syncQueryToValue();
    this.syncRows();
    this.didMount = true;
    // Routes through the SAME buildVirtualizer() the virtual $watch calls below
    // (VIRT-BUILD) — one construction site, so the mount path cannot drift from the flip
    // path.
    if (this.virtual) this.buildVirtualizer();
  }

  updated(changedProperties: Map<string, unknown>): void {
    if (this.__rozieFirstUpdateDone && (changedProperties.has('options'))) { const __watchVal = untracked(() => (this.options ? this.options.length : 0) + '|' + this._inputText.value); if (!Object.is(__watchVal, this.__rozieWatchPrev_1)) { this.__rozieWatchPrev_1 = __watchVal; untracked(() => (() => {
      if (this._expandedGroups.value && Object.keys(this._expandedGroups.value).length) this._expandedGroups.value = {};
      this.syncRows();
      if (this.virtual && this.virtualizer) {
        this.virtualizer.setOptions(this.virtualizerOptions());
        this.virtualizer._willUpdate();
        this._windowVer.value = this._windowVer.value + 1;
        this.scheduleRemeasure();
      }
    })()); } }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('virtual'))) { const __watchVal = (() => this.virtual)(); (() => {
      if (this._expandedGroups.value && Object.keys(this._expandedGroups.value).length) this._expandedGroups.value = {};
      if (this.virtual) {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => this.buildVirtualizer());else setTimeout(() => this.buildVirtualizer(), 0);
      } else {
        this.teardownVirtualizer();
      }
    })(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('disabled'))) { const __watchVal = (() => this.disabled)(); (() => {
      if (this.disabled && !this._pinned.value) this._isOpen.value = false;
    })(); }
    this.__rozieFirstUpdateDone = true;
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    queueMicrotask(() => {
      if (this.isConnected || this._rozieTornDown) return;
      this._rozieTornDown = true;
      (() => {
        if (this.virtualizerCleanup) this.virtualizerCleanup();
      })();
      for (const fn of this._disconnectCleanups) fn();
      this._disconnectCleanups = [];
      this.__rozieWatchInitial_0 = true;
      this.__rozieWatchInitial_1 = true;
    });
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    super.attributeChangedCallback(name, old, value);
    if (name === 'value') this._valueControllable.notifyAttributeChange(value as unknown as unknown);
  }

  render() {
    return html`
<div class="${Object.entries({ "rozie-combobox": true, 'rozie-combobox--open': this._isOpen.value, 'rozie-combobox--disabled': this.disabled, 'rozie-combobox--inline': this.inline, 'rozie-combobox--multiple': this.multiple, 'rozie-combobox--block': this.block, 'rozie-combobox--chips-inline': this.chipsInline() }).filter(([, v]) => v).map(([k]) => k).join(' ')}" ${rozieSpread(this.$attrs)} ${rozieListeners(this.$listeners)} data-rozie-ref="__rozieRoot" data-rozie-s-9546115a>
  
  <rozie-popover trigger="manual" .open=${this._isOpen.value} @open-change=${($event: CustomEvent) => { this._isOpen.value = $event.detail; }} .bare=${true} .matchWidth=${true} .keepMounted=${this.virtual} .disablePositioning=${this.inline} .disableDismiss=${this.inline || this._pinned.value} .placement=${this.placement} .offset=${this.offset} .disableFlip=${this.disableFlip} .disableShift=${this.disableShift} .idBase=${this.idRoot()} data-rozie-s-9546115a><div class="rozie-combobox-control" data-rozie-s-9546115a slot="anchor">
      ${this.multiple ? html`<ul class="rozie-combobox-chips" data-rozie-s-9546115a>
        ${repeat<any>(this.chipRows(), (row, idx) => 'chip-' + row.value, (row, idx) => html`<li class="rozie-combobox-chip" data-rozie-s-9546115a>
          ${this.rozieSlots?.['chip'] !== undefined ? this.rozieSlots?.['chip']!({option: row.option, remove: () => this.onChipRemoveActivate(row.value), index: idx}) : this.chip !== undefined ? this.chip({option: row.option, remove: () => this.onChipRemoveActivate(row.value), index: idx}) : html`<slot name="chip" data-rozie-params=${(() => { try { return JSON.stringify({option: row.option, index: idx}); } catch { return '{}'; } })()} @rozie-chip-remove=${($event: CustomEvent) => ((() => this.onChipRemoveActivate(row.value)) as (...args: any[]) => any)($event.detail)}>
            <span class="rozie-combobox-chip__label" data-rozie-s-9546115a>${rozieDisplay(row.label)}</span>
            <button class="rozie-combobox-chip__remove" type="button" ?disabled=${!!this.disabled} aria-label=${rozieAttr(this.chipRemoveLabel(row))} @mousedown=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { $event.preventDefault(); this.onChipRemovePointerDown(); }} @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { $event.stopPropagation(); this.onChipRemoveActivate(row.value); }} data-rozie-s-9546115a>×</button>
          </slot>`}
        </li>`)}
      </ul>` : nothing}<input class="rozie-combobox-input" type="text" role="combobox" aria-autocomplete="list" aria-expanded=${!!this.popupVisible()} aria-controls=${rozieAttr(this.listId())} aria-activedescendant=${rozieAttr(this.activeId())} aria-label=${rozieAttr(this.ariaLabel)} .value=${this._inputText.value} placeholder=${this.placeholder} ?disabled=${!!this.disabled} autocomplete="off" @input=${($event: InputEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onInput($event); }} @focus=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onFocus($event); }} @blur=${($event: FocusEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onBlur($event); }} @keydown=${($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onKeydown($event); }} @paste=${($event: Event & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { this.onPaste($event); }} @change=${($event: Event & { currentTarget: HTMLInputElement; target: HTMLInputElement }) => { $event.stopPropagation(); this.onNativeInputChange(); }} data-rozie-ref="inputEl" data-rozie-s-9546115a />
      </div>
    
    ${this.popupVisible() && !this.virtual && !this.isGrouped() ? html`<ul class="rozie-combobox-list" id=${rozieAttr(this.listId())} role="listbox" aria-multiselectable=${rozieAttr(this.multiple ? 'true' : null)} data-rozie-s-9546115a>
      ${repeat<any>(this.filteredOptions(), (opt, _idx) => opt.value, (opt, _idx) => html`<li class="${Object.entries({ "rozie-combobox-option": true, 'rozie-combobox-option--active': opt._i === this._activeIndex.value, 'rozie-combobox-option--selected': this.isRowSelected(opt), 'rozie-combobox-option--disabled': opt.disabled }).filter(([, v]) => v).map(([k]) => k).join(' ')}" id=${rozieAttr(this.optId(opt._i))} role="option" aria-selected=${!!this.isRowSelected(opt)} aria-disabled=${!!opt.disabled} @mousedown=${($event: MouseEvent & { currentTarget: HTMLLIElement; target: HTMLLIElement }) => { $event.preventDefault(); this.selectOption(opt); }} @mouseenter=${($event: MouseEvent & { currentTarget: HTMLLIElement; target: HTMLLIElement }) => { this._activeIndex.value = opt._i; }} data-rozie-s-9546115a>
        ${this.rozieSlots?.['option'] !== undefined ? this.rozieSlots?.['option']!({option: opt.option, index: opt._i, active: opt._i === this._activeIndex.value, selected: this.isRowSelected(opt), disabled: opt.disabled}) : this.option !== undefined ? this.option({option: opt.option, index: opt._i, active: opt._i === this._activeIndex.value, selected: this.isRowSelected(opt), disabled: opt.disabled}) : html`<slot name="option" data-rozie-params=${(() => { try { return JSON.stringify({option: opt.option, index: opt._i, active: opt._i === this._activeIndex.value, selected: this.isRowSelected(opt), disabled: opt.disabled}); } catch { return '{}'; } })()}>${rozieDisplay(opt.label)}</slot>`}
      </li>`)}

      ${this.filteredOptions().length === 0 && !this.isCreatableQuery() ? html`<li class="rozie-combobox-empty" role="presentation" data-rozie-s-9546115a>
        ${this.rozieSlots?.['empty'] !== undefined ? this.rozieSlots?.['empty']!({query: this._inputText.value}) : this.empty !== undefined ? this.empty({query: this._inputText.value}) : html`<slot name="empty" data-rozie-params=${(() => { try { return JSON.stringify({query: this._inputText.value}); } catch { return '{}'; } })()}>No results</slot>`}
      </li>` : nothing}${this.isCreatableQuery() ? html`<li class="${Object.entries({ "rozie-combobox-create": true, "rozie-combobox-option": true, 'rozie-combobox-option--active': this.filteredOptions().length === this._activeIndex.value }).filter(([, v]) => v).map(([k]) => k).join(' ')}" id=${rozieAttr(this.optId(this.filteredOptions().length))} role="option" @mousedown=${($event: MouseEvent & { currentTarget: HTMLLIElement; target: HTMLLIElement }) => { $event.preventDefault(); this.selectOption(this.createRowAt(this.filteredOptions().length)); }} @mouseenter=${($event: MouseEvent & { currentTarget: HTMLLIElement; target: HTMLLIElement }) => { this._activeIndex.value = this.filteredOptions().length; }} data-rozie-s-9546115a>
        ${this.rozieSlots?.['create'] !== undefined ? this.rozieSlots?.['create']!({query: this._inputText.value}) : this.create !== undefined ? this.create({query: this._inputText.value}) : html`<slot name="create" data-rozie-params=${(() => { try { return JSON.stringify({query: this._inputText.value}); } catch { return '{}'; } })()}>Create "${this._inputText.value}"</slot>`}
      </li>` : nothing}</ul>` : nothing}${this.popupVisible() && !this.virtual && this.isGrouped() && !this.isCapped() ? html`<ul class="rozie-combobox-list" id=${rozieAttr(this.listId())} role="listbox" aria-multiselectable=${rozieAttr(this.multiple ? 'true' : null)} data-rozie-s-9546115a>
      ${repeat<any>(this.groupBlocks(), (blk, _idx) => 'grp-' + (blk.group ? blk.group.id : '_ungrouped'), (blk, _idx) => html`<li class="rozie-combobox-group" role="group" aria-label=${rozieAttr(blk.group ? blk.group.label : null)} data-rozie-s-9546115a>
        ${blk.group ? html`<div class="rozie-combobox-group-heading" role="presentation" data-rozie-s-9546115a>
          ${this.rozieSlots?.['groupHeading'] !== undefined ? this.rozieSlots?.['groupHeading']!({group: blk.group}) : this.groupHeading !== undefined ? this.groupHeading({group: blk.group}) : html`<slot name="groupHeading" data-rozie-params=${(() => { try { return JSON.stringify({group: blk.group}); } catch { return '{}'; } })()}>${rozieDisplay(blk.group.label)}</slot>`}
        </div>` : nothing}${repeat<any>(blk.items, (opt, _idx) => opt.value, (opt, _idx) => html`<div class="${Object.entries({ "rozie-combobox-option": true, 'rozie-combobox-option--active': opt._i === this._activeIndex.value, 'rozie-combobox-option--selected': this.isRowSelected(opt), 'rozie-combobox-option--disabled': opt.disabled }).filter(([, v]) => v).map(([k]) => k).join(' ')}" id=${rozieAttr(this.optId(opt._i))} role="option" aria-selected=${!!this.isRowSelected(opt)} aria-disabled=${!!opt.disabled} @mousedown=${($event: MouseEvent & { currentTarget: HTMLDivElement; target: HTMLDivElement }) => { $event.preventDefault(); this.selectOption(opt); }} @mouseenter=${($event: MouseEvent & { currentTarget: HTMLDivElement; target: HTMLDivElement }) => { this._activeIndex.value = opt._i; }} data-rozie-s-9546115a>
          ${this.rozieSlots?.['option'] !== undefined ? this.rozieSlots?.['option']!({option: opt.option, index: opt._i, active: opt._i === this._activeIndex.value, selected: this.isRowSelected(opt), disabled: opt.disabled}) : this.option !== undefined ? this.option({option: opt.option, index: opt._i, active: opt._i === this._activeIndex.value, selected: this.isRowSelected(opt), disabled: opt.disabled}) : html`<slot name="option" data-rozie-params=${(() => { try { return JSON.stringify({option: opt.option, index: opt._i, active: opt._i === this._activeIndex.value, selected: this.isRowSelected(opt), disabled: opt.disabled}); } catch { return '{}'; } })()}>${rozieDisplay(opt.label)}</slot>`}
        </div>`)}
      </li>`)}

      ${this.groupBlocks().length === 0 && !this.isCreatableQuery() ? html`<li class="rozie-combobox-empty" role="presentation" data-rozie-s-9546115a>
        ${this.rozieSlots?.['empty'] !== undefined ? this.rozieSlots?.['empty']!({query: this._inputText.value}) : this.empty !== undefined ? this.empty({query: this._inputText.value}) : html`<slot name="empty" data-rozie-params=${(() => { try { return JSON.stringify({query: this._inputText.value}); } catch { return '{}'; } })()}>No results</slot>`}
      </li>` : nothing}${this.isCreatableQuery() ? html`<li class="${Object.entries({ "rozie-combobox-create": true, "rozie-combobox-option": true, 'rozie-combobox-option--active': this.filteredOptions().length === this._activeIndex.value }).filter(([, v]) => v).map(([k]) => k).join(' ')}" id=${rozieAttr(this.optId(this.filteredOptions().length))} role="option" @mousedown=${($event: MouseEvent & { currentTarget: HTMLLIElement; target: HTMLLIElement }) => { $event.preventDefault(); this.selectOption(this.createRowAt(this.filteredOptions().length)); }} @mouseenter=${($event: MouseEvent & { currentTarget: HTMLLIElement; target: HTMLLIElement }) => { this._activeIndex.value = this.filteredOptions().length; }} data-rozie-s-9546115a>
        ${this.rozieSlots?.['create'] !== undefined ? this.rozieSlots?.['create']!({query: this._inputText.value}) : this.create !== undefined ? this.create({query: this._inputText.value}) : html`<slot name="create" data-rozie-params=${(() => { try { return JSON.stringify({query: this._inputText.value}); } catch { return '{}'; } })()}>Create "${this._inputText.value}"</slot>`}
      </li>` : nothing}</ul>` : nothing}${this.popupVisible() && !this.virtual && this.isCapped() ? html`<ul class="rozie-combobox-list" id=${rozieAttr(this.listId())} role="listbox" aria-multiselectable=${rozieAttr(this.multiple ? 'true' : null)} data-rozie-s-9546115a>
      ${repeat<any>(this.cappedBlocks(), (blk, _idx) => 'grp-' + (blk.group ? blk.group.id : '_ungrouped'), (blk, _idx) => html`<li class="rozie-combobox-group" role="group" aria-label=${rozieAttr(blk.group ? blk.group.label : null)} data-rozie-s-9546115a>
        ${blk.group ? html`<div class="rozie-combobox-group-heading" role="presentation" data-rozie-s-9546115a>
          ${this.rozieSlots?.['groupHeading'] !== undefined ? this.rozieSlots?.['groupHeading']!({group: blk.group}) : this.groupHeading !== undefined ? this.groupHeading({group: blk.group}) : html`<slot name="groupHeading" data-rozie-params=${(() => { try { return JSON.stringify({group: blk.group}); } catch { return '{}'; } })()}>${rozieDisplay(blk.group.label)}</slot>`}
        </div>` : nothing}${repeat<any>(blk.items, (opt, _idx) => opt.value, (opt, _idx) => html`<div class="${Object.entries({ "rozie-combobox-option": true, 'rozie-combobox-option--active': opt._i === this._activeIndex.value, 'rozie-combobox-option--selected': this.isRowSelected(opt), 'rozie-combobox-option--disabled': opt.disabled }).filter(([, v]) => v).map(([k]) => k).join(' ')}" id=${rozieAttr(this.optId(opt._i))} role="option" aria-selected=${!!this.isRowSelected(opt)} aria-disabled=${!!opt.disabled} @mousedown=${($event: MouseEvent & { currentTarget: HTMLDivElement; target: HTMLDivElement }) => { $event.preventDefault(); this.selectOption(opt); }} @mouseenter=${($event: MouseEvent & { currentTarget: HTMLDivElement; target: HTMLDivElement }) => { this._activeIndex.value = opt._i; }} data-rozie-s-9546115a>
          ${this.rozieSlots?.['option'] !== undefined ? this.rozieSlots?.['option']!({option: opt.option, index: opt._i, active: opt._i === this._activeIndex.value, selected: this.isRowSelected(opt), disabled: opt.disabled}) : this.option !== undefined ? this.option({option: opt.option, index: opt._i, active: opt._i === this._activeIndex.value, selected: this.isRowSelected(opt), disabled: opt.disabled}) : html`<slot name="option" data-rozie-params=${(() => { try { return JSON.stringify({option: opt.option, index: opt._i, active: opt._i === this._activeIndex.value, selected: this.isRowSelected(opt), disabled: opt.disabled}); } catch { return '{}'; } })()}>${rozieDisplay(opt.label)}</slot>`}
        </div>`)}

        ${blk.more ? html`<div class="${Object.entries({ "rozie-combobox-more": true, "rozie-combobox-option": true, 'rozie-combobox-option--active': blk.more._i === this._activeIndex.value }).filter(([, v]) => v).map(([k]) => k).join(' ')}" id=${rozieAttr(this.optId(blk.more._i))} role="option" @mousedown=${($event: MouseEvent & { currentTarget: HTMLDivElement; target: HTMLDivElement }) => { $event.preventDefault(); this.selectOption(blk.more); }} @mouseenter=${($event: MouseEvent & { currentTarget: HTMLDivElement; target: HTMLDivElement }) => { this._activeIndex.value = blk.more._i; }} data-rozie-s-9546115a>
          ${this.rozieSlots?.['groupMore'] !== undefined ? this.rozieSlots?.['groupMore']!({group: blk.group, hidden: blk.more.hidden, expand: blk.more.expand}) : this.groupMore !== undefined ? this.groupMore({group: blk.group, hidden: blk.more.hidden, expand: blk.more.expand}) : html`<slot name="groupMore" data-rozie-params=${(() => { try { return JSON.stringify({group: blk.group, hidden: blk.more.hidden, expand: blk.more.expand}); } catch { return '{}'; } })()}>+${rozieDisplay(blk.more.hidden)} more</slot>`}
        </div>` : nothing}</li>`)}

      ${this.cappedBlocks().length === 0 && !this.isCreatableQuery() ? html`<li class="rozie-combobox-empty" role="presentation" data-rozie-s-9546115a>
        ${this.rozieSlots?.['empty'] !== undefined ? this.rozieSlots?.['empty']!({query: this._inputText.value}) : this.empty !== undefined ? this.empty({query: this._inputText.value}) : html`<slot name="empty" data-rozie-params=${(() => { try { return JSON.stringify({query: this._inputText.value}); } catch { return '{}'; } })()}>No results</slot>`}
      </li>` : nothing}${this.isCreatableQuery() ? html`<li class="${Object.entries({ "rozie-combobox-create": true, "rozie-combobox-option": true, 'rozie-combobox-option--active': this.cappedRowCount() === this._activeIndex.value }).filter(([, v]) => v).map(([k]) => k).join(' ')}" id=${rozieAttr(this.optId(this.cappedRowCount()))} role="option" @mousedown=${($event: MouseEvent & { currentTarget: HTMLLIElement; target: HTMLLIElement }) => { $event.preventDefault(); this.selectOption(this.createRowAt(this.cappedRowCount())); }} @mouseenter=${($event: MouseEvent & { currentTarget: HTMLLIElement; target: HTMLLIElement }) => { this._activeIndex.value = this.cappedRowCount(); }} data-rozie-s-9546115a>
        ${this.rozieSlots?.['create'] !== undefined ? this.rozieSlots?.['create']!({query: this._inputText.value}) : this.create !== undefined ? this.create({query: this._inputText.value}) : html`<slot name="create" data-rozie-params=${(() => { try { return JSON.stringify({query: this._inputText.value}); } catch { return '{}'; } })()}>Create "${this._inputText.value}"</slot>`}
      </li>` : nothing}</ul>` : nothing}${this.virtual ? html`<ul class="rozie-combobox-list rozie-combobox-list--virtual" id=${rozieAttr(this.listId())} role="listbox" aria-multiselectable=${rozieAttr(this.multiple ? 'true' : null)} style=${rozieStyle((this.popupVisible() ? '' : 'display:none;') + (this.maxHeight ? 'height:' + this.maxHeight + ';max-height:' + this.maxHeight + ';overflow-y:auto;--rozie-combobox-list-max-height:' + this.maxHeight : 'overflow-y:auto'))} data-rozie-s-9546115a>
      <li class="rozie-combobox-spacer" aria-hidden="true" style=${rozieStyle('height:' + this.padTop() + 'px')} data-rozie-s-9546115a></li>

      ${repeat<any>(this.windowedView(), (wr, _idx) => wr.row.id, (wr, _idx) => html`<li class="${Object.entries({ "rozie-combobox-option": true, 'rozie-combobox-option--active': wr.vi.index === this._activeIndex.value, 'rozie-combobox-option--selected': this.isRowSelected(wr.row), 'rozie-combobox-option--disabled': wr.row.disabled }).filter(([, v]) => v).map(([k]) => k).join(' ')}" id=${rozieAttr(this.optId(wr.vi.index))} data-index=${rozieAttr(wr.vi.index)} role="option" aria-selected=${!!this.isRowSelected(wr.row)} aria-disabled=${!!wr.row.disabled} @mousedown=${($event: MouseEvent & { currentTarget: HTMLLIElement; target: HTMLLIElement }) => { $event.preventDefault(); this.selectOption(wr.row); }} @mouseenter=${($event: MouseEvent & { currentTarget: HTMLLIElement; target: HTMLLIElement }) => { this._activeIndex.value = wr.vi.index; }} data-rozie-s-9546115a>
        ${this.rozieSlots?.['option'] !== undefined ? this.rozieSlots?.['option']!({option: wr.row.option, index: wr.vi.index, active: wr.vi.index === this._activeIndex.value, selected: this.isRowSelected(wr.row), disabled: wr.row.disabled}) : this.option !== undefined ? this.option({option: wr.row.option, index: wr.vi.index, active: wr.vi.index === this._activeIndex.value, selected: this.isRowSelected(wr.row), disabled: wr.row.disabled}) : html`<slot name="option" data-rozie-params=${(() => { try { return JSON.stringify({option: wr.row.option, index: wr.vi.index, active: wr.vi.index === this._activeIndex.value, selected: this.isRowSelected(wr.row), disabled: wr.row.disabled}); } catch { return '{}'; } })()}>${rozieDisplay(wr.row.label)}</slot>`}
      </li>`)}

      <li class="rozie-combobox-spacer" aria-hidden="true" style=${rozieStyle('height:' + this.padBottom() + 'px')} data-rozie-s-9546115a></li>

      ${this.windowSource().length === 0 && !this.isCreatableQuery() ? html`<li class="rozie-combobox-empty" role="presentation" data-rozie-s-9546115a>
        ${this.rozieSlots?.['empty'] !== undefined ? this.rozieSlots?.['empty']!({query: this._inputText.value}) : this.empty !== undefined ? this.empty({query: this._inputText.value}) : html`<slot name="empty" data-rozie-params=${(() => { try { return JSON.stringify({query: this._inputText.value}); } catch { return '{}'; } })()}>No results</slot>`}
      </li>` : nothing}${this.isCreatableQuery() ? html`<li class="${Object.entries({ "rozie-combobox-create": true, "rozie-combobox-option": true, 'rozie-combobox-option--active': this.windowSource().length === this._activeIndex.value }).filter(([, v]) => v).map(([k]) => k).join(' ')}" id=${rozieAttr(this.optId(this.windowSource().length))} role="option" @mousedown=${($event: MouseEvent & { currentTarget: HTMLLIElement; target: HTMLLIElement }) => { $event.preventDefault(); this.selectOption(this.createRowAt(this.windowSource().length)); }} @mouseenter=${($event: MouseEvent & { currentTarget: HTMLLIElement; target: HTMLLIElement }) => { this._activeIndex.value = this.windowSource().length; }} data-rozie-s-9546115a>
        ${this.rozieSlots?.['create'] !== undefined ? this.rozieSlots?.['create']!({query: this._inputText.value}) : this.create !== undefined ? this.create({query: this._inputText.value}) : html`<slot name="create" data-rozie-params=${(() => { try { return JSON.stringify({query: this._inputText.value}); } catch { return '{}'; } })()}>Create "${this._inputText.value}"</slot>`}
      </li>` : nothing}</ul>` : nothing}</rozie-popover>
</div>
`;
  }

  // ══ Shared headless LIST SPINE (Phase 64, D-06) — the target-agnostic list-core bridge ══
  // Lifted verbatim from Listbox.rozie's <script> (the monolithic pure-Rozie list logic). This
  // partial holds ONLY the PURE list spine — option resolvers, the client-side filter, enabled-index
  // navigation, the arrow/home/end/enter/escape/space/tab keyboard reducer, type-ahead, single+multi
  // selection, open/close state, and activeDescendant derivation. It is a compile-time `.rzts`
  // script-partial: it dissolves into each consumer's compiled leaf via inlineScriptPartials() before
  // IR lowering — leaving zero runtime dependency (the 64-01-proven cross-package bare-specifier path).
  //
  // ── PARAMETERIZATION (D-06) ──────────────────────────────────────────────────────────────────
  // The spine is parameterized BY HOST CONVENTION (the same implicit by-convention mixin contract
  // windowing.rzts uses) along two axes:
  //   - focus-model: `activedescendant` | `roving`. Both list families default to `activedescendant`
  //     (what they use today): the highlighted option is tracked virtually via `activeDescendant`
  //     (an option id) while DOM focus stays on the control. `roving` (real per-option tabindex
  //     focus) is SUPPORTED-BUT-UNUSED — no focus rewrite is forced here; a roving host would supply
  //     its own focus mover. The `activeDescendant` / `optionId` derivation below IS the
  //     activedescendant model.
  //   - input-mode: `select-only` (Listbox — a button trigger + type-ahead) | `filter-input`
  //     (Combobox — a text <input> that filters by the typed query). The mode is by HOST CONVENTION,
  //     NOT a discriminant prop (P3 retired the Listbox `combobox`/`filterable` props): a select-only
  //     host never writes `$data.query`, so `visibleOptions` is the identity path for it and the
  //     printable-char branch of the reducer feeds type-ahead; a filter-input host writes `$data.query`
  //     from its <input>, so `visibleOptions` substring-filters and `onInput` drives the query.
  //
  // ── HOST CONTRACT (symbols the consuming host MUST define before importing) ────────────────────
  //   - the reassigned module-`let`s `typeBuffer` / `typeTimer` — type-ahead scratch state. They are
  //     reassigned from handlers → the React emitter hoists them to `useRef` (the setup-once
  //     guarantee), so per the A==B playbook rule they STAY IN THE HOST; this partial only closes
  //     over them (in `onTypeahead`).
  //   - `idRoot()` — the host's id base (Listbox: the `id` prop, else the per-instance id it
  //     generates in $onMount); `optionId` below derives every option id from it.
  //   - `focusControl()` / `scrollActiveIntoView()` — impure ref-reading functions (they touch the
  //     control / list ref elements, which are post-mount-only per ROZ123), so they are per-consumer
  //     HOST functions; this partial only closes over them (it reads NO refs itself).
  //   - the option set + form surface (`$props.options` / `$props.value` (model) / `$props.multiple` /
  //     `$props.optionLabel` / `$props.optionValue` / `$props.optionDisabled` /
  //     `$props.closeOnSelect` / `$props.disabled`) and the reactive state (`$data.open` /
  //     `$data.activeIndex` / `$data.query`). Input-mode is by convention (the host's <input> writing
  //     `$data.query`), NOT a discriminant prop.
  // ---- option resolvers --------------------------------------------------
  labelOf = (opt: any) => {
  if (this.optionLabel !== null) return this.optionLabel(opt);
  if (opt !== null && typeof opt === 'object' && 'label' in opt) return opt.label;
  return String(opt);
};

  valueOf$local = (opt: any) => {
  if (this.optionValue !== null) return this.optionValue(opt);
  if (opt !== null && typeof opt === 'object' && 'value' in opt) return opt.value;
  return opt;
};

  disabledOf = (opt: any) => {
  if (this.optionDisabled !== null) return !!this.optionDisabled(opt);
  if (opt !== null && typeof opt === 'object' && 'disabled' in opt) return !!opt.disabled;
  return false;
};

  // ══ Generic vertical windowing math (Phase 64, D-04) — the target-agnostic virtual-core bridge ══
  // Lifted verbatim from the DataTable virtualization.rzts (the Phase 53/63 B13 baseline). This partial
  // holds ONLY the PURE windowing math; every DOM/refs/virtualizer-instance impurity stays per-consumer
  // in the host (ROZ123). It is a compile-time `.rzts` script-partial: it dissolves into each consumer's
  // compiled leaf via inlineScriptPartials() before IR lowering — leaving zero runtime dependency.
  //
  // HOST CONTRACT (symbols the consuming host MUST define before importing — the same implicit
  // by-convention mixin contract the DataTable host's other partials already use for `$data.windowVer`):
  //   - windowSource(): T[]   — the full list to window (the KEY generalization; the DataTable host
  //                             returns its pre-pagination row model, listbox/combobox return the
  //                             filtered options). This partial MUST NOT reach into the host data engine
  //                             directly — rows arrive ONLY through windowSource().
  //   - $props.estimateRowHeight — per-item size estimate (kept aliased for DataTable back-compat).
  //   - $data.windowVer / $data.editVer — window/edit-version reactivity bumps.
  //   - gridScrollEl              — the scroll-container element handle.
  //   - virtualizer               — the host virtual-core instance (built in $onMount from the ref).
  //   - observeElementRect / observeElementOffset / elementScroll / measureElement — virtual-core fns.
  //   - scheduleRemeasure()       — the host's rAF/microtask remeasure defer.
  //   - pinnedEditIndex() / pinnedMeasurement(pin) — the D-05 OPTIONAL pin-extension hook (host-provided,
  //                             defaulting to no-op): the DataTable host passes its edit-pinning hooks;
  //                             listbox passes nothing. Routing pinning through this host hook (NOT
  //                             inlining it) keeps DataTable's B13 edit-pinning behavior byte-identical.
  //   - rowsWindowed(): boolean  — is the ROW axis windowed. REQUIRED, no default — replaces every bare
  //                             truthiness read of the host's windowing prop (D-05); `windowedRows()` /
  //                             `padTop()` / `padBottom()` / `rowIsOutsideWindow()` below call it by
  //                             convention exactly as they already call `pinnedEditIndex()`.
  //   - colsWindowed(): boolean  — is the COLUMN axis windowed. REQUIRED, no default. `false` for every
  //                             host until it defines the real column-axis mechanism (87-04+).
  //   - columnCount(): number    — the leaf-column count the column virtualizer windows over. REQUIRED,
  //                             no default.
  //   - columnSize(i: number): number — the authoritative width of absolute leaf column `i`, sourced
  //                             from table-core's `getSize()` under D-06. REQUIRED, no default.
  //   - forcedColumns(): number[] — the D-10 OPTIONAL column-axis mirror of `pinnedEditIndex()`: the
  //                             DataTable host unions pinned + active-cell + editing column indices into
  //                             the column-window slice; listbox/combobox pass an empty array (host-
  //                             provided, defaulting to `[]`).
  //   - colVirtualizer           — the host's SECOND virtual-core instance, windowing the COLUMN axis
  //                             (see the AXIS MECHANISM note below). Host-provided, defaulting to `null`.
  //   - autoMeasureOn(): boolean — the D-18 REQUIRED content-driven-estimate gate (Phase 87 87-07):
  //                             data-table's real body reads `$props.autoMeasure === true`; listbox/
  //                             combobox/command-palette return `false` so the accumulator branch
  //                             estimateRowSize() gates on is dead code for them (D-20).
  //   - afterRowRemeasure        — OPTIONAL host-owned mutable `let` (defaults to a no-op / undefined),
  //                             assigned to refineRowEstimate() (below) by the host. The DataTable
  //                             host's remeasureWindow() (virtualization.rzts) calls it AFTER its
  //                             measureElement sweep so the fold + hysteresis re-feed run on every
  //                             window commit. Routed through a mutable `let` rather than a direct
  //                             call FROM virtualization.rzts INTO this file: a relative-partial CONST
  //                             calling a bare-specifier-partial CONST is the exact forward-reference
  //                             TDZ class remeasureColumnWindow()'s own DataTable.rozie comment
  //                             documents for columnVirtualizerOptions() (inlineScriptPartials()
  //                             groups the relative partial BEFORE the bare-specifier partial in the
  //                             merged per-target output, regardless of source import order). A
  //                             mutable `let` hoists to `useRef` on React and is excluded from a
  //                             useCallback's dependency array, sidestepping the hazard entirely — the
  //                             SAME mechanism `refreshRowModel` already relies on.
  //
  // AXIS MECHANISM (OQ1 / Assumption A1 — resolved from the installed source in 87-02;
  // LANDED in 87-04: `columnVirtualizerOptions()` below IS the second, horizontal instance this
  // note originally only documented). `horizontal` is a PER-INSTANCE field of `VirtualizerOptions`
  // (`node_modules/@tanstack/virtual-core/dist/esm/index.d.ts:67`, installed version 3.17.1 per
  // `package.json`), and every axis-sensitive internal read consults `instance.options.horizontal` —
  // `measureElement`'s inlineSize/blockSize + offsetWidth/offsetHeight branch
  // (`dist/esm/index.js:137,150`), `observeElementOffset`'s scrollLeft/scrollTop branch
  // (`dist/esm/index.js:118-121`), `getMaxScrollOffset`'s scrollWidth/scrollHeight branch
  // (`dist/esm/index.js:907-915`), and `scrollWithAdjustments`'s left/top branch
  // (`dist/esm/index.js:152-161`). So ONE `Virtualizer` instance windows exactly ONE axis: the column
  // axis needs its own SECOND, independent `Virtualizer` instance constructed with `horizontal: true`,
  // sharing the SAME `getScrollElement()` (the `rdt-scroll` wrapper) the row instance already uses.
  // Two options the row axis does not set that the column instance will need: `isRtl?: boolean`
  // (data-table ships an RTL grid path) and `overscan?: number` (D-07 gives the column axis its own
  // hardcoded constant, separate from the row axis's `overscan: 8` below).
  //
  // isRtl WIRING (gap-closure 87-09, LANDED — see `ensureColRtlWatch()`/`isColRtl()` below,
  // immediately ahead of `columnVirtualizerOptions()`): data-table has no construction-time RTL
  // signal (no `dir`/`rtl` prop), and `dir` can be set on `gridScrollEl` at ANY point relative to
  // mount. `isRtl` is therefore computed LIVE via `getComputedStyle`, not baked in once.
  // getItemKey reads the LIVE source (never a frozen mount-render $data.rows closure — the F6
  // React stale-closure lesson) so virtual-core's measurement cache keys by stable full-model row
  // id across recycling, aligned with the windowed <tr> :key="row.id" (Pitfall 3 / req-10).
  virtualItemKey = (i: any) => {
  const src = this.windowSource();
  return src && src[i] ? src[i].id : undefined;
};

  // ══ Phase 87 87-07 (D-15/D-18) — content-driven auto-measure: the shared engine's FIRST
  // mutable top-level state. Hoisted to `useRef` PER-INSTANCE by the React emitter's
  // hoistModuleLet — the SAME mechanism already load-bearing for `table`, `virtualizer`,
  // `remeasurePending`, and `gridScrollEl` in the DataTable host (Task 1's confirmed
  // precedent), so two DataTable instances on one page never share an accumulator
  // (T-87-07-04). measuredRowTotal/measuredRowCount together give the running MEAN of every
  // row folded in so far; lastFedRowEstimate is the estimate value most recently pushed into
  // virtual-core (the hysteresis comparison baseline). ══
  measuredRowTotal = 0;

  measuredRowCount = 0;

  // ══ Gap-closure 87-10 — windowVerBumpPending / bumpWindowVer(): coalesce EVERY $data.windowVer
  // write behind a SINGLE microtask-deferred increment, regardless of how many callers request
  // one within the same synchronous JS task. ══
  //
  // ROOT CAUSE (framework-agnostic; the Solid-specific symptom this closes only EXPOSES it) —
  // confirmed by instrumenting the installed @tanstack/virtual-core@3.17.1 source directly
  // (dist/esm/index.js), not by reasoning abstractly: virtual-core's resizeItem() calls
  // `this.notify(false)` — synchronously invoking `virtualizerOptions().onChange` below — EVERY
  // TIME a measured row's real size differs from its cached one (`delta !== 0`), independent of
  // framework (dist/esm/index.js:836-874). remeasureWindow()'s CR-01 sweep
  // (packages/ui/data-table/src/virtualization.rzts) measures EVERY currently-rendered `<tr>` in
  // ONE for-loop BEFORE calling afterRowRemeasure() (refineRowEstimate() below) — so a single
  // synchronous JS task (e.g. the very first measurement pass, which transitions N never-before-
  // measured rows from the flat seed to their real heights) can fire onChange, and therefore an
  // UNCOALESCED `$data.windowVer = $data.windowVer + 1`, MANY times in a row — well BEFORE
  // refineRowEstimate()'s own fold-then-re-feed (which runs only AFTER that loop finishes) has
  // folded those same measurements into the running mean or re-fed the converged estimate into
  // virtual-core via setOptions(). A live trace of this exact sequence (instrumented resizeItem/
  // getMeasurements calls, DataTableColumnVirtualDemo, autoMeasure on) showed Vue batching 3
  // resizeItem calls before its ONE downstream re-render reads getMeasurements() — already
  // reflecting the fully-folded, re-fed state — versus Solid re-running its padTop()/padBottom()
  // effects SYNCHRONOUSLY and IMMEDIATELY on EVERY individual windowVer write (11 interleaved
  // resize-then-immediate-recompute pairs, each recompute happening mid-sweep, before
  // refineRowEstimate() had run even once). React/Vue/Svelte/Angular/Lit all batch their own
  // reactivity to at least a microtask boundary, so their downstream reads land AFTER the whole
  // synchronous burst (measurement sweep + fold + re-feed) completes — accidentally correct, not
  // correct by construction. Solid does not auto-batch a signal write made from outside a
  // Solid-owned event/effect context, so it is the one target where the mid-burst TORN read is
  // externally observable. Because `setOptions()` + `_willUpdate()` alone do NOT invalidate
  // virtual-core's own `getMeasurements()` memo (keyed on itemSizeCacheVersion /
  // getMeasurementOptions() — never on the estimateSize FUNCTION reference itself; confirmed from
  // the same installed source, dist/esm/index.js:585-587,624), Solid's LAST such mid-sweep
  // recompute is also the LAST time getMeasurements() is ever invoked for that sweep once no
  // further row happens to differ from its cache — so the DOM stays frozen on that stale,
  // pre-fold/pre-re-feed snapshot indefinitely, even though the accumulator itself has already
  // converged correctly (T-87-07's own confirmed finding).
  //
  // FIX: coalesce every requester of a windowVer bump — virtual-core's own onChange AND
  // refineRowEstimate()'s explicit re-feed bump — behind ONE microtask-deferred write, the SAME
  // idiom scheduleRemeasure() already uses in virtualization.rzts. This makes the render happen
  // EXACTLY ONCE, strictly AFTER the entire synchronous burst (including refineRowEstimate()'s
  // fold + re-feed) on EVERY target, by construction rather than by incidental host-framework
  // batching. Scoped to the ROW axis only: colVirtualizer never calls resizeItem() at all (D-06 —
  // column widths come from table-core's getSize() oracle, never measured from the DOM), so
  // columnVirtualizerOptions()'s onChange cannot hit this burst class and is left untouched.
  windowVerBumpPending = false;

  bumpWindowVer = (): void => {
  if (this.windowVerBumpPending) return;
  this.windowVerBumpPending = true;
  const flush = () => {
    this.windowVerBumpPending = false;
    this._windowVer.value = this._windowVer.value + 1;
  };
  // Mirrors scheduleRemeasure()'s own defensive queueMicrotask-with-setTimeout-fallback
  // (virtualization.rzts) for environments where queueMicrotask is unavailable.
  if (typeof queueMicrotask !== 'undefined') queueMicrotask(flush);else setTimeout(flush, 0);
};

  // estimateRowSize(i) (D-15/D-17): the estimateSize() resolver. MUST check !autoMeasureOn()
  // FIRST so the off path touches zero accumulator state and returns $props.estimateRowHeight
  // verbatim (D-17's byte-behavioral no-op). The zero-measurements case (first paint,
  // regardless of autoMeasure) still returns the seed — the very first render has nothing
  // measured yet either way (D-15).
  estimateRowSize = (i: number): number => {
  if (!this.autoMeasureOn()) return this.estimateRowHeight;
  if (this.measuredRowCount === 0) return this.estimateRowHeight;
  return Math.round(this.measuredRowTotal / this.measuredRowCount);
};

  // The FULL virtualizer options. virtual-core's setOptions REPLACES options with
  // `{ ...defaults, ...opts }` (it does NOT merge with prior options — verified in the 3.17.1
  // source), so the re-feed MUST pass the complete set, exactly like every TanStack adapter.
  // Returned `any` (the currentState() precedent) so the strict bundled-leaf tsc does not choke
  // on virtual-core's generic option inference. onChange's windowVer write is routed through
  // bumpWindowVer() (87-10) rather than a raw `$data.x = $data.x + 1` — resizeItem() can call
  // this onChange MANY times in a single synchronous sweep (once per row whose real measured
  // size differs from its cache, e.g. every never-before-measured row in the FIRST window),
  // and coalescing those into one microtask-deferred write is what keeps every target's render
  // landing strictly AFTER the whole sweep (see bumpWindowVer()'s own comment for the confirmed
  // Solid-specific rendering gap this closes). The React emitter still lowers the underlying
  // `$data.windowVer = $data.windowVer + 1` to functional setState — correct even deferred to a
  // microtask, exactly as it was correct from a mount closure before.
  virtualizerOptions = (): any => ({
  count: this.windowSource().length,
  getScrollElement: () => this.gridScrollEl,
  estimateSize: (i: any) => this.estimateRowSize(i),
  observeElementRect,
  observeElementOffset,
  scrollToFn: elementScroll,
  measureElement,
  overscan: 8,
  getItemKey: this.virtualItemKey,
  onChange: () => {
    this.bumpWindowVer();
    // CR-01: re-observe the freshly-committed window so RECYCLED rows get measured.
    // virtual-core only observe()s a node you explicitly hand to measureElement (it does
    // NOT auto-discover rendered rows — measureElement is the SOLE caller of
    // observer.observe, virtual-core@3.17.1 dist/esm/index.js:794-817). Rows that recycle
    // into view on scroll are brand-new DOM nodes; without re-sweeping they keep the
    // estimateRowHeight seed forever and the spacer math drifts (req-2). Deferred one frame
    // so the new <tr> set is in the DOM before we measure. Safe from an infinite
    // measure→onChange→measure loop: measureElement is idempotent on an already-observed
    // node (the `prevNode !== node` guard), and resizeItem only re-fires onChange when the
    // measured height actually DIFFERS from the cached one (delta !== 0) — an unchanged
    // re-measure is a no-op.
    this.scheduleRemeasure();
  }
});

  // pinMeasurement(pin): the D-05 pin-hook read, RE-TYPED at the windowing layer so the
  // shared math is strict-clean across every host. The host-provided pinnedMeasurement() has
  // two shapes: the DataTable host returns a real virtual-core measurement; the listbox/combobox
  // no-op host returns bare `null` (inferred `(pin) => null`). Calling it directly makes
  // `const pm = pinnedMeasurement(pin)` flow-narrow to `null`, so the downstream `pm && pm.start`
  // guard collapses the object branch to `never` (TS2339, Class 3). Reading the hook through this
  // thin wrapper with an EXPLICIT return type (a return-type annotation is NOT flow-narrowed)
  // gives the measurement a real object-or-null shape, so `pm && pm.start` keeps the object branch.
  // Typing-only: the runtime value (a measurement or null) is unchanged.
  pinMeasurement = (pin: number): {
  start: number;
  size: number;
  index: number;
  end: number;
} | null => this.pinnedMeasurement(pin);

  // windowedRows(): the rendered slice. Off / pre-mount → the full $data.rows mapped to
  // { vi:null, row } (the r-else path never calls this, but the guard keeps it total). On → read
  // $data.windowVer to SUBSCRIBE (the rowIndexOf tick discipline) then map each VirtualItem to its
  // full-model row. NB the local is `rowList` (NOT `rows` — React lowers $data.rows to a bare
  // `rows` binding → TS2448 self-shadow, line ~1149 lesson).
  windowedRows = () => {
  // SUBSCRIBE FIRST (fine-grained targets): touch the reactive windowVer at the TOP — BEFORE any
  // early return — so Solid's <For>/Svelte's {#each} accessor subscribes to it on its FIRST eval,
  // which happens at initial render while `virtualizer` is still null (it is built in $onMount,
  // after the first render). `virtualizer` is a non-reactive `let`, so if the windowVer read sat
  // BELOW the `!virtualizer` guard the accessor would early-return [] without ever reading the
  // signal → it would NEVER re-run when onChange later bumps windowVer, and the window would stay
  // blank forever (the Solid/Svelte fine-grained bug). Coarse targets re-render wholesale so the
  // placement is a no-op for them. The post-construction windowVer bump in $onMount fires the
  // first re-run that picks up the now-non-null virtualizer.
  // ALSO subscribe to editVer here so the slice re-derives when an editor opens/closes (the
  // pin/unpin transition), mirroring the probe's windowVer bump on pin (Solid/Svelte fine-grained).
  void this._windowVer.value;
  void this._editVer.value;
  if (!this.virtualizer) {
    // Rows OFF (Phase 87 D-04: this now includes the colsWindowed()-only path, since the
    // wrapper template is entered whenever isWindowed(), not just rowsWindowed() — the row
    // virtualizer is never constructed when only the column axis is windowed, D-04) → the FULL
    // set, with a SYNTHETIC `vi.index` set to each row's array position (matching rowIndexOf's
    // own `$data.rows.indexOf(row)` semantics exactly, since $data.rows IS windowSource()'s
    // output here). Every windowed body binding reads wr.vi.index (data-row, aria-rowindex,
    // colIndexOf, isEditing, the fill handle) — a bare `null` there is a hard crash the moment
    // this branch is reached with the wrapper mounted, which colsWindowed()-only now does.
    // Row-virtual ON but the virtualizer is not yet constructed (pre-$onMount first paint) →
    // render NOTHING so the template never dereferences a not-yet-real `vi`; the rows appear on
    // the first onChange after _didMount.
    if (!this.rowsWindowed()) {
      const rowList = this._rows.value || [];
      return rowList.map((r: any, i: any) => ({
        vi: {
          index: i
        },
        row: r
      }));
    }
    return [];
  }
  const items = this.virtualizer.getVirtualItems();
  const rowList = this._rows.value || [];
  // WR-01: drop any virtual item whose index outruns the current full-model rows (a brief
  // shrink window where the virtualizer count is stale relative to $data.rows on the async
  // onChange→windowVer path). The template keys on wr.row.id, so a row:undefined entry would
  // throw "Cannot read properties of undefined"; filter it here so the template never sees it.
  const out = items.map((vi: any) => ({
    vi,
    row: rowList[vi.index]
  })).filter((wr: any) => wr.row);
  // ── D-02 pin-row union (req-9): if an editor is open on a row that is NOT in the current
  // window, UNION it into the slice (keyed on row.id so Lit repeat / Solid For never recycle it
  // into another full-model row), LEADING the slice when it sits above the window and TRAILING
  // it when below — so DOM order matches visual/aria order. The spacer subtraction (padTop/
  // padBottom) keeps the total exactly getTotalSize(). This is the 51-01-proven mechanism wired
  // into the real windowing.
  const pin = this.pinnedEditIndex();
  if (pin >= 0 && rowList[pin]) {
    let inWindow = false;
    for (let i = 0; i < items.length; i++) {
      if (items[i].index === pin) {
        inWindow = true;
        break;
      }
    }
    if (!inWindow) {
      const pm = this.pinMeasurement(pin);
      const firstStart = items.length ? items[0].start : 0;
      const above = pm ? pm.start < firstStart : pin < (items.length ? items[0].index : pin);
      const pinnedEntry = {
        vi: pm != null ? pm : {
          index: pin
        },
        row: rowList[pin],
        pinned: true
      };
      if (above) out.unshift(pinnedEntry);else out.push(pinnedEntry);
    }
  }
  return out;
};

  // Spacer-<tr> heights (D-03): the leading spacer occupies items[0].start; the trailing spacer
  // the gap between the last rendered item's end and getTotalSize(). Both windowVer-gated reads
  // (the `$data.windowVer` touch re-derives them as the window/measurements change). 0 when off.
  padTop = () => {
  // SUBSCRIBE FIRST (the windowedRows() discipline): touch windowVer + editVer at the TOP so the
  // spacer-<td> :style binding subscribes on the fine-grained targets before the early return,
  // and re-derives on the pin/unpin transition (the D-02 spacer subtraction below).
  void this._windowVer.value;
  void this._editVer.value;
  if (!this.rowsWindowed() || !this.virtualizer) return 0;
  const items = this.virtualizer.getVirtualItems();
  let pad = items.length ? items[0].start : 0;
  // D-02 spacer subtraction: when the pinned editing row sits ABOVE the window it is rendered
  // in-flow as the slice's LEADING <tr> (its measured height is now a real <tr>), so subtract
  // that height from the leading spacer to keep padTop + Σ rendered <tr> + padBottom = total.
  const pin = this.pinnedEditIndex();
  if (pin >= 0) {
    const pm = this.pinMeasurement(pin);
    const inWindow = this.pmIndexInWindow(items, pin);
    if (pm && !inWindow && pm.start < pad) pad = pad - pm.size;
  }
  return pad < 0 ? 0 : pad;
};

  padBottom = () => {
  // subscribe-first, see windowedRows() (IN-04): touch windowVer + editVer before the early
  // return so the fine-grained spacer :style binding subscribes on its first eval + re-derives
  // on pin/unpin.
  void this._windowVer.value;
  void this._editVer.value;
  if (!this.rowsWindowed() || !this.virtualizer) return 0;
  const items = this.virtualizer.getVirtualItems();
  if (!items.length) return 0;
  let pad = this.virtualizer.getTotalSize() - items[items.length - 1].end;
  // D-02 spacer subtraction: when the pinned editing row sits BELOW the window it is rendered
  // in-flow as the slice's TRAILING <tr>, so subtract its height from the trailing spacer.
  const pin = this.pinnedEditIndex();
  if (pin >= 0) {
    const pm = this.pinMeasurement(pin);
    const inWindow = this.pmIndexInWindow(items, pin);
    // WR-01: decide "below the window" by INDEX, not by start-OFFSET. On variable-height rows
    // measurement drift can leave pm.start at-or-past items[0].start while the pinned row's
    // index is actually ABOVE the window, mis-subtracting its height from the trailing spacer.
    // The pinned full-model index vs the last rendered item's index is drift-proof. Fall back to
    // the offset comparison only if the measurement lacks an index (defensive).
    const lastItemIdx = items[items.length - 1].index;
    const below = pm && pm.index != null ? pm.index > lastItemIdx : pm && pm.start >= items[0].start;
    if (pm && !inWindow && below) {
      // below the window → it trailed the slice; subtract its height from the trailing spacer.
      if (pm.end > items[items.length - 1].end) pad = pad - pm.size;
    }
  }
  return pad < 0 ? 0 : pad;
};

  // pmIndexInWindow: is full-model index `idx` present in the rendered virtual window?
  pmIndexInWindow = (items: any, idx: any) => {
  for (let i = 0; i < items.length; i++) if (items[i].index === idx) return true;
  return false;
};

  // rowIsOutsideWindow(r): is the full-model row index r absent from the currently rendered
  // window? Used by the scroll-then-focus seam (req-5 — scroll a far row in before focusing).
  rowIsOutsideWindow = (r: any) => {
  if (!this.rowsWindowed() || !this.virtualizer) return false;
  const items = this.virtualizer.getVirtualItems();
  for (const it of items as any) if (it.index === r) return false;
  return true;
};

  virtualizer: any = null;

  virtualizerCleanup: any = null;

  gridScrollEl: any = null;

  remeasurePending = false;

  // Scroll-end pin state (see recordScrollEnd()): whether the USER left the view at the end,
  // the option count at that moment, and the last scrollTop already accounted for.
  scrollEndPinned: boolean = false;

  scrollEndPinnedCount: number = -1;

  scrollEndPinnedTop: number = -1;

  // Non-reactive per-instance flag (Phase 86 R2, plan 86-03, Solid-only): true for
  // the duration of an onFocus-triggered open transition (set before the isOpen
  // write, cleared in the deferred microtask after). Lets onBlur distinguish a
  // blur caused by Solid recreating the anchor's DOM mid-open (skip closing) from
  // a genuine user-initiated blur (close normally). See onFocus/onBlur below.
  openingInProgress = false;

  // Non-reactive per-instance flag (combobox-virtual-reactivity phase): set true once
  // $onMount has run; read by windowedView() below so the blank-frame fallback (D-4) only
  // fires on a genuine RUNTIME flip — a virtual:true-at-mount (never-flipped) consumer's
  // first paint stays byte-stable (windowedRows()'s own pre-mount `[]` still applies before
  // didMount flips true). Mirrors the same write-in-$onMount/read-elsewhere holder class.
  didMount = false;

  // ---- derived view (plain functions, uniform ×6) ------------------------
  // The filtered option list, each carrying its filtered-list index `_i`, a stable
  // windowing key `id`, and the RAW source option (`option`) so `@change` + the
  // `#option` slot expose the original object (CP reads `e.option.id` / `option.group`).
  //
  // REFERENCE-KEYED MEMO, NOT $computed — this is load-bearing for windowed perf. TanStack
  // virtual-core calls getItemKey(i)/getMeasurements O(count) times per pass, and windowSource()
  // (below) aliases this, so without a memo every scroll re-`.map()`s ALL options into fresh
  // wrapper objects — O(N²). On vue each wrapper read trips a reactive Proxy trap (valueOf/labelOf/
  // disabledOf), so a 60-ArrowDown batch over 1,000 options cost ~16s. It is deliberately NOT a
  // $computed: a $computed would re-SUBSCRIBE to the reactive `options` Proxy and re-run on
  // unrelated reactive churn (and on vue re-trip the Proxy traps); the whole point is to AVOID
  // re-mapping when only activeIndex changed. The cache key is pure VALUE/REFERENCE comparison
  // (no reactive subscription), so it adds zero reactivity churn — it collapses virtual-core's
  // O(count) re-maps to ONE map per real (options-ref / query / disableFilter) change.
  //
  // Quick 260717-8zb dogfood: re-expressed on the `$memo(fn, keyFn)` primitive.
  // `$memo` lowers (core, shared across all 6 targets) to a member-mutated
  // fresh-object cache const + a wrapper function — EXACTLY this foCache shape,
  // generalized. On React the emitted cache const is stabilized to
  // `useMemo(() => ({…}), [])` by the EXISTING collectMutatedInstanceBinders/
  // tryWrapMutatedInstanceUseMemo machinery (feedback_react_const_mutinstance_
  // not_stabilized) — no per-target $memo code. On the 5 setup-once targets the
  // top-level consts persist for the instance lifetime naturally.
  //
  // keyFn is the SUBSCRIBE-FIRST half (fine-grained Solid <For> / Svelte
  // {#each}): it reads ALL FOUR reactive inputs UNCONDITIONALLY — $data.inputText
  // even when disableFilter is true (mirrors windowing.rzts windowedRows
  // void-touch discipline) and $props.groups even when $props.virtual (so a
  // groups change while windowed still invalidates the cache once virtual
  // toggles off) — evaluated BEFORE $memo's cache-hit check, so the r-for
  // accessor subscribes to them on every eval. Deliberately NOT a $computed: a
  // $computed would re-SUBSCRIBE to the reactive `options` Proxy and re-run on
  // unrelated reactive churn (and on Vue re-trip the Proxy traps); the whole
  // point is to AVOID re-mapping when only activeIndex changed. The cache key
  // is pure VALUE/REFERENCE comparison (no reactive subscription), so it adds
  // zero reactivity churn — it collapses virtual-core's O(count) re-maps to ONE
  // map per real (options-ref / query / disableFilter / groups-ref) change.
  //
  // fn is the MISS path (unchanged from the hand-rolled foCache): run the
  // filter, then (native option grouping, combobox-native-groups) a
  // NON-VIRTUAL-ONLY stable re-partition into group-visual order, then map to
  // wrapper rows.
  filteredOptionsCache = {
  keys: null as any[] | null,
  val: null as any
};

  filteredOptions = () => {
  const __rozieMemoKey = (() => {
    const opts = Array.isArray(this.options) ? this.options : [];
    const df = !!this.disableFilter;
    const q = String(this._inputText.value == null ? '' : this._inputText.value);
    const groupsProp = this.groups;
    return [opts, q, df, groupsProp];
  })();
  const __rozieMemoPrev = this.filteredOptionsCache.keys;
  if (__rozieMemoPrev !== null && __rozieMemoPrev.length === __rozieMemoKey.length && __rozieMemoKey.every((v: any, i: any) => v === __rozieMemoPrev[i])) {
    return this.filteredOptionsCache.val;
  }
  const __rozieMemoVal = (() => {
    const opts = Array.isArray(this.options) ? this.options : [];
    const df = !!this.disableFilter;
    const q = String(this._inputText.value == null ? '' : this._inputText.value);
    const groupsProp = this.groups;
    let list = opts;
    if (!df) {
      const ql = q.toLowerCase();
      if (ql) list = opts.filter((o: any) => String(this.labelOf(o)).toLowerCase().indexOf(ql) !== -1);
    }
    // Gated to !$props.virtual (groups×virtual is deferred/unsupported per design) AND to
    // $props.groups being a NON-EMPTY array — an explicit author opt-in. This is deliberately
    // NOT just "!$props.virtual" (groupOptions() would otherwise also fire whenever any raw
    // option happens to carry a `.group` field, even with `groups` absent — a real collision
    // discovered against command-palette's CommandItem.group, which is a PRE-EXISTING,
    // unrelated per-row-badge field, not an opt-in to combobox's native grouping. The design's
    // "Empty/absent `groups` ⇒ today's flat behavior, byte-identical" contract is about the
    // `groups` PROP only — never inferred from incidental option shape.
    if (!this.virtual && Array.isArray(groupsProp) && groupsProp.length > 0) {
      const partition = groupOptions(list, groupsProp, (o: any) => o && o.group != null ? String(o.group) : null);
      list = partition.ordered;
    }
    // `_i` is assigned over the (now group-ordered) list, so the flat keyboard model
    // (activeIndex/aria-activedescendant/nextEnabled) walks visual order unchanged.
    // `group` carries the wrapper's normalized group id for groupBlocks() below.
    return list.map((o: any, i: any) => ({
      value: this.valueOf$local(o),
      label: this.labelOf(o),
      disabled: this.disabledOf(o),
      _i: i,
      id: this.valueOf$local(o),
      option: o,
      group: o && o.group != null ? String(o.group) : null
    }));
  })();
  this.filteredOptionsCache.keys = __rozieMemoKey;
  this.filteredOptionsCache.val = __rozieMemoVal;
  return __rozieMemoVal;
};

  // windowSource(): the windowing.rzts host-contract row source — the FILTERED option
  // list (the same wrapper rows the template iterates). Kept === $data.rows so the math's
  // rowList[vi.index] resolves to the same wrapper the count windows over.
  windowSource = () => this.filteredOptions();

  // windowedView() (combobox-virtual-reactivity, VIRT-FALLBACK): the combobox-side
  // blank-frame fallback for the mid-flip frame. While `virtual` is on but the virtualizer
  // has not yet (re)attached (didMount-gated, so the never-flipped virtual:true-at-mount
  // first paint is untouched — windowedRows()'s own pre-mount `[]` still governs it),
  // render the UN-WINDOWED full windowSource() slice mapped to the `{ vi: { index }, row }`
  // shape the windowed template consumes (`wr.vi.index` resolves to the wrapper's own `_i`,
  // since windowSource() IS the filtered/indexed list navRows()/activeIndex already walk).
  // Once the virtualizer is built, delegates to windowedRows() UNCHANGED — byte-identical
  // to today's steady windowed state. Entirely combobox-side: @rozie-ui/headless-core/
  // windowing.rzts is untouched, preserving data-table's B13 A==B byte-identity + its
  // empty-diff regen.
  windowedView = () => {
  // SUBSCRIBE FIRST (fine-grained Solid <For> / Svelte {#each}) — touch windowVer at the
  // TOP, mirroring windowedRows()'s own subscribe-first discipline (windowing.rzts), so
  // the accessor re-runs when buildVirtualizer()/kickWindow() bump windowVer once the
  // virtualizer attaches — the transition OUT of this fallback and into windowedRows().
  void this._windowVer.value;
  if (this.virtual && !this.virtualizer && this.didMount) {
    return this.windowSource().map((row: any) => ({
      vi: {
        index: row._i
      },
      row
    }));
  }
  return this.windowedRows();
};

  // ---- native option grouping render helpers (combobox-native-groups) ---------------
  // groupBlocks(): re-partition the ALREADY group-ordered filteredOptions() wrappers into
  // CONTIGUOUS runs by wrapper.group (trivial + guarantees `_i` alignment, since `ordered`
  // from groupOptions() is already group-contiguous). Attaches each run's `{ id, label }`
  // from $props.groups (fallback label = the group id itself). Plain function — never
  // $computed (mirrors filteredOptions()'s convention). Non-virtual only (isGrouped() below
  // already gates the template branch that calls this).
  groupBlocks = () => {
  const wrappers = this.filteredOptions();
  const groupsProp = Array.isArray(this.groups) ? this.groups : [];
  const labelFor = (gid: any) => {
    const found = groupsProp.find((g: any) => g && g.id === gid);
    return found ? found.label : gid;
  };
  const blocks = [];
  let lastGid;
  for (let i = 0; i < wrappers.length; i++) {
    const w = wrappers[i];
    if (i === 0 || w.group !== lastGid) {
      blocks.push({
        group: w.group == null ? null : {
          id: w.group,
          label: labelFor(w.group)
        },
        items: [w]
      });
    } else {
      blocks[blocks.length - 1].items.push(w);
    }
    lastGid = w.group;
  }
  return blocks;
};

  // isGrouped(): the grouped-vs-flat template branch selector. Grouping is active
  // (non-virtual only) SOLELY when the author explicitly set a non-empty `groups` prop —
  // deliberately NOT "OR any option carries a group" (a real collision discovered against
  // command-palette's pre-existing CommandItem.group per-row-badge field; see the
  // filteredOptions() comment above). Mirrors that same non-empty-`groups` gate exactly, so
  // isGrouped() and the filteredOptions() partition never disagree about which branch is active.
  isGrouped = () => !this.virtual && Array.isArray(this.groups) && this.groups.length > 0;

  // ---- per-group result cap + expand-in-place "+N more" (combobox-group-cap) --------
  // capNum(): coerce $props.groupCap to a whole, positive cap; anything else (NaN,
  // negative, absent) degrades to 0 (uncapped). Plain function — never $computed.
  capNum = () => {
  const n = Number(this.groupCap);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

  // isCapped(): the capped-render branch selector. isGrouped() already gates non-
  // virtual + non-empty `groups`, so the cap is automatically gated OUT of the
  // virtual and ungrouped paths.
  isCapped = () => this.isGrouped() && this.capNum() > 0;

  // gkey(gid): normalize a group id (possibly null, for the leading ungrouped
  // section) into an expandedGroups map key.
  gkey = (gid: any) => gid == null ? '__ungrouped__' : String(gid);

  // isExpanded(gid): whether the group has been expanded via its "+N more" row.
  isExpanded = (gid: any) => !!(this._expandedGroups.value && this._expandedGroups.value[this.gkey(gid)]);

  // expandGroup(gid): replace $data.expandedGroups IMMUTABLY (load-bearing for
  // React re-render — feedback_react_const_mutinstance_not_stabilized / the
  // graph-writeback immutability rule).
  expandGroup = (gid: any) => {
  this._expandedGroups.value = Object.assign({}, this._expandedGroups.value, {
    [this.gkey(gid)]: true
  });
};

  // cappedBlocks(): the visible-block model for the capped render — groupBlocks()
  // re-sliced to `capNum()` per group (unless expanded or non-overflowing), with a
  // trailing "+N more" row appended to any still-capped block. Re-indexes `_i` as a
  // running counter over the WHOLE visible+more sequence so option ids/aria-
  // activedescendant stay contiguous and never disagree with navRows() below.
  cappedBlocks = () => {
  const blocks = this.groupBlocks();
  const cap = this.capNum();
  let running = 0;
  const out = [];
  for (let bi = 0; bi < blocks.length; bi++) {
    const blk = blocks[bi];
    const gid = blk.group ? blk.group.id : null;
    const showAll = this.isExpanded(gid) || blk.items.length <= cap;
    const visibleSrc = showAll ? blk.items : blk.items.slice(0, cap);
    const items = [];
    for (let vi = 0; vi < visibleSrc.length; vi++) {
      items.push(Object.assign({}, visibleSrc[vi], {
        _i: running
      }));
      running++;
    }
    let more: any = null;
    if (!showAll) {
      more = {
        isMore: true,
        group: gid,
        hidden: blk.items.length - cap,
        disabled: false,
        _i: running,
        expand: () => this.expandGroup(gid)
      };
      running++;
    }
    out.push({
      group: blk.group,
      items,
      more
    });
  }
  return out;
};

  // ---- creatable mode (Phase 86 R3, D-17..D-20) ---------------------------
  // normalizedQuery(): trimmed + lower-cased query — reuses the SAME case-fold
  // filteredOptions() already applies above, but for an EXACT-EQUALITY
  // comparison, never a substring search, and with NO Unicode normalization
  // (R3 locked: a composition-form difference must NOT be treated as a match).
  normalizedQuery = () => String(this._inputText.value == null ? '' : this._inputText.value).trim().toLowerCase();

  // queryMatchesOption(nq): whether the (already-normalized) query is an exact,
  // case-insensitive, trimmed match of some option's label.
  queryMatchesOption = (nq: any) => {
  const opts = Array.isArray(this.options) ? this.options : [];
  return opts.some((o: any) => String(this.labelOf(o)).trim().toLowerCase() === nq);
};

  // isCreatableQuery(): the create-row visibility gate (also gates the `#empty`
  // -> `#create` swap, D-19). `creatable` must be set, the normalized query
  // must be non-empty (an empty/whitespace-only query never offers create —
  // `#empty` keeps its job there), and no option's normalized label may equal
  // it exactly.
  isCreatableQuery = () => {
  if (!this.creatable) return false;
  const nq = this.normalizedQuery();
  if (!nq) return false;
  return !this.queryMatchesOption(nq);
};

  // createRowAt(baseCount): the synthetic, non-option `role="option"` create
  // row (D-17) — mirrors the `groupMore` "+N more" row shape exactly (a real
  // id, arrow-reachable, commits through the SAME selectOption() dispatch
  // without writing the model). Each render branch passes ITS OWN flattened
  // pre-create-row row count (`baseCount`) as the running index, exactly as
  // `cappedBlocks()` already re-indexes `_i` across options + the more row —
  // so ids / aria-activedescendant / navRows() can never disagree.
  createRowAt = (baseCount: any) => ({
  isCreate: true,
  _i: baseCount,
  disabled: false
});

  // cappedRowCount(): the total navigable row count cappedBlocks() flattens to
  // (visible items + more-rows, across every block) — the running index the
  // capped branch's own create row (below) must continue from. Mirrors
  // cappedBlocks()'s own `running` counter without re-deriving `_i` per item.
  cappedRowCount = () => {
  const blocks = this.cappedBlocks();
  let n = 0;
  for (let bi = 0; bi < blocks.length; bi++) {
    n += blocks[bi].items.length;
    if (blocks[bi].more) n++;
  }
  return n;
};

  // navRows(): the SINGLE keyboard/aria source of truth. Returns the EXACT
  // filteredOptions() reference when not capped and not creatable (byte-
  // identical-off — untouched virtual/ungrouped keyboard path); flattens
  // cappedBlocks() into visible items + more-rows, in order, when capped.
  // Appends the create row, AFTER the full flattened visible(+more) sequence,
  // whenever isCreatableQuery() — R3's locked "renders last, after all options
  // and group sections" is a positional fact here, not a per-branch special case.
  navRows = () => {
  if (!this.isCapped()) {
    const base = this.filteredOptions();
    if (!this.isCreatableQuery()) return base;
    return base.concat([this.createRowAt(base.length)]);
  }
  const out = [];
  const blocks = this.cappedBlocks();
  for (let bi = 0; bi < blocks.length; bi++) {
    const blk = blocks[bi];
    for (let ii = 0; ii < blk.items.length; ii++) out.push(blk.items[ii]);
    if (blk.more) out.push(blk.more);
  }
  if (this.isCreatableQuery()) out.push(this.createRowAt(out.length));
  return out;
};

  // D-05 NO-OP PIN HOOK (defined in THIS host, NOT the shared partial — keeps data-table
  // A==B intact). The shared windowedRows/padTop/padBottom call pinnedEditIndex()/
  // pinnedMeasurement() UNGUARDED by convention; a combobox has no edit-pinning, so these
  // reduce the pin union (-1 → never unioned) and the spacer subtraction (null → identity)
  // to a no-op. They MUST exist or the by-convention call ReferenceErrors at mount.
  pinnedEditIndex = () => -1;

  pinnedMeasurement = (pin: any) => null;

  // D-05 windowing.rzts host-contract one-liner (Phase 87 87-02). rowsWindowed() preserves
  // today's EXACT truthiness (byte-behavior-identical) — it is the REQUIRED symbol
  // windowing.rzts calls in place of a bare `$props.virtual` read.
  //
  // GAP-CLOSURE 87-16 (WR-02): the column-axis host-contract symbols (`colVirtualizer`,
  // `colsWindowed()`, `columnCount()`, `columnSize()`, `forcedColumns()`) that 87-02 added
  // alongside this were REMOVED here — they were dead code shipped on a mistaken premise
  // about the compiler's tree-shaking BFS. Combobox imports only `{ virtualItemKey,
  // virtualizerOptions, windowedRows, padTop, padBottom, pmIndexInWindow, rowIsOutsideWindow }`
  // from windowing.rzts; none of those functions' bodies reference the column-axis symbols
  // (only `columnVirtualizerOptions()`/`windowedColIndices()`/`colPadLeft()`/`colPadRight()`/
  // `colIsOutsideWindow()` do, and Combobox never imports any of those), so
  // `inlineScriptPartials()`'s BFS never needed them to exist. See 87-REVIEW.md WR-02 /
  // 87-16-SUMMARY.md for the verification trail.
  rowsWindowed = () => !!this.virtual;

  // autoMeasureOn() (Phase 87 87-07, D-18/D-20): the content-driven-estimate host-contract
  // gate. Combobox never lights this branch — a permanent `false` keeps windowing.rzts's
  // estimateRowSize()/refineRowEstimate() accumulator dead code here. RETAINED (unlike the
  // column-axis symbols above): `virtualizerOptions()` — which Combobox DOES import and call
  // — wires `estimateSize: (i) => estimateRowSize(i)`, and `estimateRowSize()` calls
  // `autoMeasureOn()` as its first line. This one IS reachable through the import graph.
  autoMeasureOn = (): boolean => false;

  // Keep $data.rows === windowSource() so the windowing math indexes the live filtered set.
  syncRows = () => {
  this._rows.value = this.windowSource();
};

  // SCROLL-END PIN (the data-table D-19 twin, shared shape with Listbox): keep a user who
  // scrolled to the END of a variable-height list at the end while the options in view measure
  // taller than their estimate. The view is judged on the DOM, and only at a move the USER
  // made — a move is virtual-core's own when it still holds an unreconciled scroll adjustment
  // (scrollAdjustments !== 0): its above-viewport compensation writes an ABSOLUTE scrollTop
  // computed from its last-observed (stale) offset, so it pulls the view back up from the end
  // and must neither clear the pin nor be mistaken for the user leaving the end. That position
  // is remembered so the scroll event that later reports it is not read as a user move either.
  // (Judging on virtual-core's MODEL, as the data-table host does, fails here: its total grows
  // with every option measured in the ResizeObserver batch while its offset stays at the stale
  // value, so the pin was cleared mid-batch — every target ended 10-126px short, measured.)
  recordScrollEnd = () => {
  if (!this.virtualizer || !this.gridScrollEl || this.virtualizer.scrollState) return;
  const top: number = this.gridScrollEl.scrollTop;
  if (top === this.scrollEndPinnedTop) return;
  this.scrollEndPinnedTop = top;
  if (this.virtualizer.scrollAdjustments !== 0) return;
  // Only a list that actually overflows has an end to hold: while the window has not painted
  // yet (or the list is closed), scrollHeight <= clientHeight reads as "at the end" and a pin
  // recorded then would jump the freshly opened list to the bottom.
  const sh = this.gridScrollEl.scrollHeight;
  const ch = this.gridScrollEl.clientHeight;
  this.scrollEndPinned = ch > 0 && sh - ch > 1 && sh - top - ch <= 1;
  this.scrollEndPinnedCount = this.windowSource().length;
};

  // Re-apply the pin after the framework has committed the window (called from the rAF pass):
  // the real maximum is known only then. Not while a programmatic scroll (scrollToIndex) is in
  // flight, and not when the option count changed since the user reached the end (a new query
  // or appended options must not be auto-followed).
  keepScrollEnd = () => {
  if (!this.scrollEndPinned || !this.virtualizer || !this.gridScrollEl || this.virtualizer.scrollState) return;
  if (this.windowSource().length !== this.scrollEndPinnedCount) return;
  const maxTop: number = this.gridScrollEl.scrollHeight - this.gridScrollEl.clientHeight;
  if (maxTop - this.gridScrollEl.scrollTop > 1) {
    this.gridScrollEl.scrollTop = maxTop;
    this.scrollEndPinnedTop = this.gridScrollEl.scrollTop;
  }
};

  // Defer remeasureWindow() until AFTER the framework commits the recycled window: TWO
  // passes (microtask THEN rAF) behind one in-flight flag (the data-table
  // virtualization.rzts pattern, copied per-consumer per D-04/D-09) — microtask catches
  // Solid's <For> / Svelte's {#each} synchronous commit (the Phase 63 Solid
  // under-convergence hazard — D-09 rAF-defer budget), rAF catches React's async commit.
  scheduleRemeasure = () => {
  this.recordScrollEnd();
  if (this.remeasurePending) return;
  this.remeasurePending = true;
  let ranMicro = false;
  const microPass = () => {
    this.remeasureWindow();
  };
  // N-05 (quick 260923-rrr): key the rAF pass on the OUTCOME. React and Angular commit the
  // recycled window AFTER the first rAF, so one pass measured the OLD options and the new ones
  // waited for virtual-core's 150ms scrolling-ended tick — with variable-height options the late
  // above-viewport adjustment then moved the whole list (measured). Re-run next frame until the
  // committed options cover the virtualizer's window, bounded (the data-table host twin).
  let rafAttempts = 0;
  const rafPass = () => {
    const covered = this.remeasureWindow();
    rafAttempts = rafAttempts + 1;
    if (!covered && rafAttempts < 10 && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(rafPass);
      return;
    }
    this.keepScrollEnd();
    this.remeasurePending = false;
  };
  if (typeof queueMicrotask !== 'undefined') {
    ranMicro = true;
    queueMicrotask(microPass);
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(rafPass);else if (ranMicro) this.remeasurePending = false;else setTimeout(rafPass, 0);
};

  // measureElement sweep: hand every rendered windowed option to the virtualizer so its
  // true height is observed (virtual-core measures ONLY nodes passed to measureElement,
  // keyed by the data-index attribute). Bails during a programmatic scroll.
  remeasureWindow = () => {
  if (!this.virtualizer || !this.gridScrollEl) return true;
  if (this.virtualizer.scrollState) return true;
  const els = this.gridScrollEl.querySelectorAll('.rozie-combobox-option[data-index]');
  const rendered = new Set();
  for (const el of els as any) {
    this.virtualizer.measureElement(el);
    rendered.add(el.getAttribute('data-index'));
  }
  // N-05: false while the framework has not yet committed the recycled window.
  const items = this.virtualizer.getVirtualItems();
  for (let i = 0; i < items.length; i++) {
    if (!rendered.has(String(items[i].index))) return false;
  }
  return true;
};

  // Keep the active option visible inside the popup. When windowing, route through the
  // virtualizer (scrollToIndex) so an active option OUTSIDE the rendered window scrolls
  // into view (the windowed-arrow-nav seam). When NOT windowing, resolve the active
  // option element directly (a within-own-shadow query, Lit-safe) and scrollIntoView it
  // with 'nearest' block alignment — a plain long list taller than the popup's
  // max-height must also keep the active option visible during arrow navigation.
  scrollActiveIntoView = () => {
  if (!this.virtual && this._isOpen.value && this._activeIndex.value >= 0) {
    const list = this._ref__rozieRoot ? this._ref__rozieRoot.querySelector('.rozie-combobox-list') : null;
    const opt = list ? list.querySelector('#' + this.optId(this._activeIndex.value)) : null;
    if (opt) opt.scrollIntoView({
      block: 'nearest'
    });
    return;
  }
  if (!this.virtual || !this.virtualizer || this._activeIndex.value < 0) return;
  // 'center' (not 'auto'): keep the active option well inside the rendered slice — 'auto'
  // lands it at the viewport edge where the overscan band can leave it just-unrendered for
  // a frame on the fine-grained targets (Solid).
  this.virtualizer.scrollToIndex(this._activeIndex.value, {
    align: 'center'
  });
  this.scheduleRemeasure();
};

  // idRoot(): the id base — the `idBase` prop, else the per-instance id generated
  // in $onMount (`autoId`), else the pre-mount fallback. Generated after mount (not
  // during setup) so a server render and the hydrating client agree.
  idRoot = () => this.idBase || this._autoId.value || 'rozie-combobox';

  optId = (i: any) => this.idRoot() + '-opt-' + i;

  listId = () => this.idRoot() + '-list';

  // popupVisible() (hideEmpty, COMBOBOX-SPEC item 4): whether the popup is actually
  // SHOWN — enabled, open, and (unless `hideEmpty`) has something to render. With `hideEmpty` an
  // open popup with no option rows AND no create row counts as hidden: the list
  // branches do not render, aria-expanded reports false, and Escape is left to the
  // host (B4).
  popupVisible = () => {
  if (this.disabled || !this._isOpen.value) return false;
  if (!this.hideEmpty) return true;
  return this.navRows().length > 0;
};

  // The active option's id for aria-activedescendant (null when none).
  activeId = () => {
  const list = this.navRows();
  if (this.popupVisible() && this._activeIndex.value >= 0 && list[this._activeIndex.value]) return this.optId(this._activeIndex.value);
  return null;
};

  // activeOption() (handle verb, COMBOBOX-SPEC item 8): the highlighted RAW source
  // option, or null (nothing highlighted, the popup is hidden, or the highlighted
  // row is a synthetic "+N more" / create row).
  activeOption: () => any = () => {
  const list = this.navRows();
  const ai = this._activeIndex.value;
  if (!this.popupVisible() || ai < 0) return null;
  const row = list[ai];
  if (!row || row.isMore || row.isCreate) return null;
  return row.option === undefined ? null : row.option;
};

  // Next selectable index in `dir` (+1/-1), skipping disabled, clamped to ends.
  nextEnabled = (list: any, from: any, dir: any) => {
  let i = from;
  for (let step = 0; step < list.length; step++) {
    i = i + dir;
    if (i < 0) i = 0;
    if (i >= list.length) i = list.length - 1;
    if (list[i] && !list[i].disabled) return i;
    if (dir < 0 && i === 0 || dir > 0 && i === list.length - 1) break;
  }
  return from;
};

  // ---- multi-select membership + effective-default helpers (Phase 86 R1) -----
  // Ported from @rozie-ui/headless-core/listCore.rzts's select()/isSelected()
  // algorithm (also shipped, verbatim, via @rozie-ui/listbox) — PORTED, not
  // imported: combobox's own open/active/query state machine is deliberately
  // host-local (see the header comment above), and listCore.rzts is also
  // consumed by the release-ignored listbox family, so pulling this into the
  // shared partial would put listbox's frozen leaves back in scope.
  //
  // selectedValues(): the current selection as a de-duplicated array, tolerant
  // of a null/undefined model. De-duplicates the MODEL array itself (not just
  // `options`) so a re-normalized selection never reports the same value twice
  // even if the model ever ends up holding a duplicate.
  selectedValues = () => {
  const cur = this.value;
  const arr = Array.isArray(cur) ? cur : [];
  return Array.from(new Set(arr));
};

  // isRowSelected(row): array membership under `multiple`, strict equality
  // otherwise. Replaces every raw `opt.value === $props.value` / `wr.row.value
  // === $props.value` template comparison (task 2) so all four render branches
  // share exactly ONE membership check and can never disagree.
  isRowSelected = (row: any) => {
  if (!row) return false;
  if (this.multiple) return this.selectedValues().indexOf(row.value) !== -1;
  return row.value === this.value;
};

  // effectiveCloseOnSelect(): resolves the `closeOnSelect` sentinel (see the
  // prop's own doc comment above for why the prop's default is `null`, not a
  // literal `true`). Unset ⇒ `true` in single-select (today's default,
  // unchanged), `false` under `multiple`; an explicit `true`/`false` from the
  // consumer always wins in either mode. Every existing `closeOnSelect` read
  // routes through this helper so the four render branches cannot disagree.
  effectiveCloseOnSelect = () => {
  const v = this.closeOnSelect;
  if (v === true || v === false) return v;
  return !this.multiple;
};

  // chipsInline() (chipLayout, COMBOBOX-SPEC item 2): chips + input on one
  // wrapping row — only meaningful under `multiple`.
  chipsInline = () => !!this.multiple && this.chipLayout === 'inline';

  // ---- chip rail (Phase 86 R1, plan 86-05, D-13/D-16/D-18) ---------------
  // chipRows(): selectedValues() (already de-duplicated — see above) mapped to
  // chip-rail display rows. Each row carries the raw source `option` when it is
  // still present in `options` (mirroring how filteredOptions() attaches the raw
  // option to every wrapper row), or a raw-value fallback label when the option
  // has disappeared from an asynchronously swapped `options` array — the locked
  // R1 concurrency edge: an orphan chip persists, labelled by its raw value,
  // rather than vanishing. `value` array order IS chip display order (R1
  // locked); selectedValues() already preserves it.
  chipRows = () => {
  const opts = Array.isArray(this.options) ? this.options : [];
  return this.selectedValues().map((v: any) => {
    const found = opts.find((o: any) => this.valueOf$local(o) === v);
    return found ? {
      value: v,
      label: this.labelOf(found),
      option: found
    } : {
      value: v,
      label: String(v),
      option: null
    };
  });
};

  // chipRemoveLabel(row): the aria-label naming what a chip's remove control removes.
  chipRemoveLabel = (row: any) => 'Remove ' + String(row.label);

  // removeChipValue(v) is defined AFTER selectOption() below (not here) — React's
  // emitter derives each `useCallback`'s static dependency array from the
  // helpers its body calls, and `removeChipValue` calls `selectOption`. Declaring
  // it before `selectOption`'s own `const` would put `selectOption` in
  // `removeChipValue`'s deps array ahead of its OWN initializer in the SAME
  // module scope — a real same-render TDZ (`ReferenceError` at runtime on
  // React, TS2448 "used before its declaration" at typecheck). Source order
  // here IS emission order for these plain top-level consts, so
  // `removeChipValue` must textually follow `selectOption`.
  // ---- selection (writes the model + syncs query) ------------------------
  // `opt` is a filtered-row wrapper ({ value, label, disabled, _i, option }). Fire
  // `@change` with BOTH the committed value AND the raw source `option` (CP reads
  // `e.option`). `effectiveCloseOnSelect()` gates the popup close.
  selectOption = (opt: any) => {
  if (this.disabled || !opt) return;
  if (opt.isMore) {
    this.expandGroup(opt.group);
    this._activeIndex.value = opt._i;
    return;
  }
  if (opt.isCreate) {
    // Read locals before any write (ROZ138 idiom).
    const q = this._inputText.value;
    const nq = this.normalizedQuery();
    // The double-commit latch (D-17/D-20): a second commit of the SAME
    // normalized query — whether a rapid double gesture, or the async
    // round-trip window before the consumer's `options` update lands — is a
    // no-op. An empty/whitespace normalized query never emits either (the
    // row should not even be reachable then, since isCreatableQuery() gates
    // it, but this guard is cheap insurance against a stale reference).
    if (!nq || nq === this._createdQuery.value) return;
    this._createdQuery.value = nq;
    this.dispatchEvent(new CustomEvent<ComboboxCreatePayload>("create", {
      detail: {
        query: q
      },
      bubbles: false,
      composed: false
    }));
    // D-20: after `create` fires, local UI state behaves like a pick — the
    // effective close-on-select applies, and the query clears in `multiple`
    // mode (ready for the next entry) and is left alone in single mode (the
    // consumer's async add flows back through the ordinary `value` watch).
    // `value` itself is untouched — R3 locked.
    if (this.effectiveCloseOnSelect()) this._isOpen.value = false;
    if (this.multiple) this.clearQuery(null);
    this._activeIndex.value = -1;
    return;
  }
  if (opt.disabled) return;
  if (this.multiple) {
    // Capture whether the value was already present BEFORE the toggle — this
    // local is what feeds the `selected` field on the `change` payload (D-15).
    const cur = this.selectedValues();
    const wasSelected = cur.indexOf(opt.value) !== -1;
    // Fresh array on every commit — in-place mutation (.push/.splice) is
    // silently dropped by the React/Solid/Lit/Angular change detectors.
    const next = wasSelected ? cur.filter((v: any) => v !== opt.value) : [...cur, opt.value];
    this._valueControllable.write(next);
    // D-14: clear the query on pick under `multiple` (not the option's label)
    // so Backspace-removes-last stays reachable immediately after a pick.
    // `opt.isRemoval` (set only by removeChipValue() below) skips this —
    // removing a chip is not a pick, and clobbering whatever the user was
    // mid-typing in the search box is a separate, unrelated data loss.
    if (!opt.isRemoval) this.clearQuery(null);
    if (this.effectiveCloseOnSelect()) this._isOpen.value = false;
    this._activeIndex.value = -1;
    this.dispatchEvent(new CustomEvent<ComboboxChangePayload>("change", {
      detail: {
        value: next,
        option: opt.option,
        selected: !wasSelected
      },
      bubbles: false,
      composed: false
    }));
    return;
  }
  this._valueControllable.write(opt.value);
  this._inputText.value = String(opt.label);
  if (this.effectiveCloseOnSelect()) this._isOpen.value = false;
  this._activeIndex.value = -1;
  // D-15: `selected` is additive and always `true` in single-select.
  this.dispatchEvent(new CustomEvent<ComboboxChangePayload>("change", {
    detail: {
      value: opt.value,
      option: opt.option,
      selected: true
    },
    bubbles: false,
    composed: false
  }));
};

  // removeChipValue(v): routes chip removal through the EXACT SAME toggle path
  // selectOption() uses for a re-select — a synthetic wrapper row is enough,
  // since the `multiple` branch above only reads `opt.value`/`opt.option`/
  // `opt.disabled`/`opt.isMore` — so removal and toggle-off can never diverge
  // into different payload shapes. Declared here, after selectOption(), not
  // alongside chipRows()/chipRemoveLabel() above — see the comment there.
  removeChipValue = (v: any) => {
  const opts = Array.isArray(this.options) ? this.options : [];
  const found = opts.find((o: any) => this.valueOf$local(o) === v);
  // isRemoval: true tells selectOption()'s `multiple` branch this is a
  // removal, not a pick — see the D-14 comment there.
  this.selectOption({
    value: v,
    option: found || null,
    isRemoval: true
  });
};

  // onChipRemovePointerDown() (quick-260903-0s1, E1 audit finding): the POINTER
  // half of the chip remove control's split binding. Deliberately empty —
  // the `.prevent` modifier this is bound to (mousedown) is its ENTIRE payload:
  // preventDefault on mousedown suppresses the native focus shift, which is
  // what keeps the input focused, keeps onBlur() from firing, and therefore
  // keeps the popup open (the CR-02 hazard commit `d02a145ef` closed). The
  // removal deliberately does NOT live here: preventDefault on mousedown does
  // NOT suppress the click that follows it, so a handler bound to BOTH events
  // would remove the chip twice per pointer press. See onChipRemoveActivate()
  // below for where the removal actually happens.
  onChipRemovePointerDown = () => {};

  // onNativeInputChange() (release-0.8.0): the `.stop` on the input's native
  // `change` is its whole payload — the native event bubbles out of the inner
  // <input> on blur after an edit, and on Angular (no shadow boundary) a consumer
  // `(change)` binding on <rozie-combobox> would receive that DOM Event as well as
  // the component's own `change` output (the same collision popover's audit B6
  // removed). Stopping it keeps `change` meaning only the component event.
  onNativeInputChange = () => {};

  // onChipRemoveActivate(v) (quick-260903-0s1, E1 audit finding): the CLICK half
  // of the split binding — the actual removal. `click` is the one event every
  // activation path produces: a real pointer press (mousedown+click), Enter or
  // Space on the focused button (native <button> behavior fires `click`, never
  // `keydown`-observable-as-such), AND a screen reader's synthesized activation
  // (which emits `click` with no preceding `mousedown` at all — the E1 defect
  // this fixes). Binding removal to `click` alone covers all three with exactly
  // one removal per activation.
  //
  // Keyboard/AT activation puts DOM focus ON the button, which this removal
  // then unmounts — without an explicit refocus, focus would fall to
  // `document.body`. Restore it using the EXACT idiom onFocus() above already
  // uses (proven on all six targets): a queued microtask that refocuses
  // `$refs.inputEl` only when it exists and is not already `document.activeElement`.
  // That activeElement guard is what makes this a strict no-op on the pointer
  // path — a pointer press never moves focus off the input in the first place
  // (onChipRemovePointerDown's preventDefault sees to that), so this refocus
  // never re-enters onFocus() and never re-selects the in-progress query.
  // $refs is safe here for the same reason it is safe everywhere else in this
  // file: this is a post-mount event handler, not module-init code.
  //
  // `.stop` on the template's `@click` binding (real-browser VR finding,
  // quick-260903-0s1): on Solid and Svelte specifically — the two targets whose
  // reactivity applies a DOM mutation SYNCHRONOUSLY, inside the very handler
  // that triggered it, rather than batched to a microtask like the other four
  // — removing this chip's own `<li>` mid-click detaches the click event's
  // `target` from the document BEFORE the event finishes bubbling. Popover's
  // own document-level `@click.outside($refs.anchorEl,$refs.floatingEl)`
  // dismiss listener (Popover.rozie) then evaluates `anchorEl.contains(target)`
  // against the NOW-DETACHED target, which is unconditionally `false` for any
  // detached node — misreading this internal removal as an outside click and
  // closing the popup. `.stop` (stopPropagation) keeps this click from ever
  // reaching that document listener, exactly like the sibling `@mousedown.stop`
  // pattern command-palette's own action-menu-affordance row already uses to
  // keep an inner gesture from bubbling into an ancestor's own listener.
  onChipRemoveActivate = (v: any) => {
  this.removeChipValue(v);
  queueMicrotask(() => {
    if (this._refInputEl && document.activeElement !== this._refInputEl) this._refInputEl.focus();
  });
};

  // Reflect the externally-selected value into the input text. D-14: no-ops
  // under `multiple` — there is no single label to mirror into the input once
  // `value` holds an array, and the query is owned by chip-picking instead.
  //
  // quick-260903-0s1 (E2 audit finding): routed through the SAME valueOf()/
  // labelOf() resolvers every other option read in this file uses
  // (filteredOptions(), chipRows(), removeChipValue(), queryMatchesOption()) —
  // this was the single site that still read the raw `.value`/`.label`
  // properties directly. `optionValue`/`optionLabel` are documented public
  // props, and the resolvers additionally carry the primitive-option fallback
  // (`String(opt)` when `opt` has no `.label`) — bypassing them blanked the
  // input on both the mount path ($onMount → syncQueryToValue()) and the
  // external-value path ($watch(() => $props.value, ...) → syncQueryToValue()).
  //
  // The "not found" guard is on `opt` being neither `undefined` NOR `null`,
  // deliberately not on truthiness: with primitive options the found entry IS
  // the option, so a legitimate selection of an empty string or a zero would be
  // discarded by a truthiness test and re-blank the input — reintroducing the
  // bug in a new shape. `Array.prototype.find` returns `undefined` on a miss,
  // so that is the correct miss test; the `null` check keeps a `null` option
  // from rendering as the literal text "null".
  syncQueryToValue = () => {
  if (this.multiple) return;
  const opts = Array.isArray(this.options) ? this.options : [];
  const opt = opts.find((o: any) => this.valueOf$local(o) === this.value);
  this._inputText.value = opt === undefined || opt === null ? '' : String(this.labelOf(opt));
};

  // ---- free-text commits (COMBOBOX-SPEC items 5-7, multiple only) --------
  // delimiterList(): the `delimiters` prop normalized to an array.
  delimiterList = () => Array.isArray(this.delimiters) ? this.delimiters : [];

  // splitDelimiters(): the CHARACTER delimiters (everything but 'Enter'/'Tab') —
  // the paste split characters.
  splitDelimiters = () => this.delimiterList().filter((k: any) => k !== 'Enter' && k !== 'Tab');

  // freeTextOn(): free-text commits are enabled under `multiple` when a delimiter
  // list, a validate function, a splitPaste function or commitOnBlur is supplied.
  freeTextOn = () => !!this.multiple && (this.delimiterList().length > 0 || typeof this.validate === 'function' || typeof this.splitPaste === 'function' || !!this.commitOnBlur);

  // storedText(t): the `validate` gate + normaliser (Tags' shape), for an already
  // trimmed, non-empty `t`. Returns the string to store, or null when rejected:
  // absent validate ⇒ t; a string return ⇒ that string ('' rejects); any other
  // truthy return (`true`) ⇒ t; a falsy return ⇒ rejected.
  storedText = (t: any) => {
  if (typeof this.validate !== 'function') return t;
  const r = this.validate(t);
  if (!r) return null;
  return typeof r === 'string' ? r : t;
};

  // commitTexts(texts): append every not-yet-present text to `value` (ONE fresh
  // array, ONE model write) and emit one `change` per committed text, each with the
  // running array as of that commit. Texts already present are skipped silently.
  commitTexts = (texts: any) => {
  let next = this.selectedValues();
  const committed = [];
  const snapshots = [];
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    if (next.indexOf(t) !== -1) continue;
    next = next.concat([t]);
    committed.push(t);
    snapshots.push(next);
  }
  if (committed.length > 0) this._valueControllable.write(next);
  this._activeIndex.value = -1;
  for (let i = 0; i < committed.length; i++) {
    this.dispatchEvent(new CustomEvent<ComboboxChangePayload>("change", {
      detail: {
        value: snapshots[i],
        option: null,
        selected: true,
        text: committed[i]
      },
      bubbles: false,
      composed: false
    }));
  }
};

  // syncInputText(el, text): also write the LIVE input element. Angular compares a
  // `[value]` binding against its last RENDERED value: fast typing followed by a
  // commit in the same frame (before change detection rendered the typed text)
  // leaves query '' === last-rendered '' — no DOM write, the typed text stays.
  // Writing the element directly is idempotent on every other target.
  syncInputText = (el: any, text: any) => {
  if (el && typeof el.value === 'string' && el.value !== text) el.value = text;
};

  // setTypedText(q, el): the input text changed to `q` — by typing (onInput) or by a
  // paste Combobox handled itself (insertAtCaret). Re-arms the create latch, opens
  // the list, highlights the first row and emits `search`, exactly as typing does.
  setTypedText = (q: any, el: any) => {
  this._inputText.value = q;
  this.syncInputText(el, q);
  // Any input change re-arms the double-commit latch (D-17/D-20) — a
  // freshly-typed query is a new gesture, never a repeat of whatever was
  // last created.
  this._createdQuery.value = null;
  this._isOpen.value = true;
  this._activeIndex.value = 0;
  this.dispatchEvent(new CustomEvent<ComboboxSearchPayload>("search", {
    detail: {
      query: q
    },
    bubbles: false,
    composed: false
  }));
};

  // clearQuery(el): Combobox clearing the input text ITSELF (a pick under
  // `multiple`, a create under `multiple`, a free-text commit, clear()). Emits
  // `search` with '' so a host tracking the query through `search` never goes
  // stale — a free-text commit of an already-selected value fires no `change`,
  // so this is the host's only signal. No emit when the text was already empty.
  // The live element is consulted too: on React a commit in the same frame as the
  // last keystroke still sees the pre-keystroke `inputText` in its closure.
  clearQuery = (el: any) => {
  const had = this._inputText.value !== '' || !!(el && typeof el.value === 'string' && el.value !== '');
  this._inputText.value = '';
  this.syncInputText(el, '');
  if (had) this.dispatchEvent(new CustomEvent<ComboboxSearchPayload>("search", {
    detail: {
      query: ''
    },
    bubbles: false,
    composed: false
  }));
};

  // insertAtCaret(el, text): insert `text` into the input at the caret, replacing
  // the selection — what an ordinary paste does — and leave the caret after it.
  insertAtCaret = (el: any, text: any) => {
  const cur = el && typeof el.value === 'string' ? el.value : String(this._inputText.value);
  const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : cur.length;
  const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : start;
  const next = cur.slice(0, start) + text + cur.slice(end);
  this.setTypedText(next, el);
  const caret = start + text.length;
  if (el && typeof el.setSelectionRange === 'function') el.setSelectionRange(caret, caret);
};

  // commitFreeText(raw, el): trim → validate (normalise) → commit + clear the input.
  // Returns true when the text was handled (committed, or already present ⇒ just
  // cleared); false when empty or rejected — rejected text stays in the input.
  commitFreeText = (raw: any, el: any) => {
  const t = String(raw == null ? '' : raw).trim();
  if (!t) return false;
  const stored = this.storedText(t);
  if (stored === null) return false;
  this.clearQuery(el);
  this.commitTexts([stored]);
  return true;
};

  // splitOnDelimiters(text): the built-in paste split — the clipboard text split on
  // every CHARACTER delimiter, or null when it contains none (an ordinary paste).
  splitOnDelimiters = (text: any) => {
  const seps = this.splitDelimiters();
  let hasSep = false;
  for (let s = 0; s < seps.length; s++) {
    if (text.indexOf(seps[s]) !== -1) hasSep = true;
  }
  if (!hasSep) return null;
  let parts = [text];
  for (let s = 0; s < seps.length; s++) {
    const out = [];
    for (let p = 0; p < parts.length; p++) {
      const pieces = String(parts[p]).split(seps[s]);
      for (let q = 0; q < pieces.length; q++) out.push(pieces[q]);
    }
    parts = out;
  }
  return parts;
};

  // onPaste(e) (item 6): under free-text mode the clipboard text is split — by
  // `splitPaste` when supplied, else on the character delimiters — and every
  // non-empty trimmed part `validate` accepts is committed (the paste is
  // preventDefault-ed). The rejected parts (joined by the first delimiter) are
  // inserted at the caret, replacing the selection, as an ordinary paste would be,
  // so text typed before the paste is kept. A split of null (splitPaste said "not
  // mine", or no delimiter in the text) leaves the paste to the browser.
  onPaste = (e: any) => {
  if (!this.freeTextOn()) return;
  const text = e && e.clipboardData && e.clipboardData.getData('text') || '';
  // typeof checked inline (not via a local flag) so strict TS narrows the call.
  const split = typeof this.splitPaste === 'function' ? this.splitPaste(text) : this.splitOnDelimiters(text);
  if (!Array.isArray(split)) return;
  if (e) e.preventDefault();
  const accepted = [];
  const rejected = [];
  for (let i = 0; i < split.length; i++) {
    const part = String(split[i] == null ? '' : split[i]).trim();
    if (!part) continue;
    const stored = this.storedText(part);
    if (stored === null) rejected.push(part);else accepted.push(stored);
  }
  const seps = this.splitDelimiters();
  const rest = rejected.join(seps.length > 0 ? seps[0] + ' ' : ' ');
  if (rest) this.insertAtCaret(e ? e.target : null, rest);
  this.commitTexts(accepted);
};

  // ---- input + keyboard handlers -----------------------------------------
  onInput = (e: any) => {
  const q = e && e.target ? e.target.value : '';
  this.setTypedText(q, null);
};

  onFocus = (e: any) => {
  // Phase 86 R2 (plan 86-03), Solid-only reentrancy guard: the input now
  // renders inside the composed popover's SCOPED `#anchor` slot
  // (`:open="$props.open"` among its params — see the <Popover> template
  // comment for why the input moved there). On Solid, a named slot invocation
  // with reactive scope params is a plain closure CALL re-run whenever any
  // param changes (@rozie/core's documented, intentional Solid
  // slot-reactivity design — not a bug to route around at the emitter level):
  // the `isOpen` write below changes the `open` param this exact handler is
  // responding to, which on Solid SYNCHRONOUSLY recreates the anchor's DOM
  // subtree (Solid's JSX has no virtual-DOM diffing to preserve node identity
  // across a closure re-invocation) — removing the just-focused `<input>`
  // fires a NATIVE blur on it, mid-call-stack, before this function even
  // returns. Without the guard below, that blur's own onBlur() would
  // immediately set isOpen back to false, and the deferred re-focus further
  // down would restart the SAME cycle on the fresh node — an infinite
  // recreate/blur/close/refocus loop. `openingInProgress` (below) tells
  // onBlur "this blur is a side effect of OUR OWN isOpen write, not the user
  // moving focus away" so it can skip closing. The other 5 targets diff their
  // scoped-slot re-render and keep the existing, already-focused node — no
  // blur ever fires there, so the guard is a no-op for them.
  // disableOpenOnFocus (item 3): focus alone never opens the list — typing
  // (onInput) and ArrowDown/ArrowUp (onKeydown) still do.
  if (this.disableOpenOnFocus) {
    if (e && e.target && e.target.select) e.target.select();
    return;
  }
  this.openingInProgress = true;
  this._isOpen.value = true;
  // Cleared SYNCHRONOUSLY, immediately after the write — Solid's reactive
  // cascade (if any) runs SYNCHRONOUSLY as part of that write, before this
  // line executes, so the guard window covers exactly the recreate/blur
  // cascade and nothing past it. A deferred (microtask) clear would leave a
  // stale `true` window spanning an `await` boundary whenever the re-focus
  // below re-enters onFocus, incorrectly suppressing a LATER, genuine blur.
  this.openingInProgress = false;
  if (e && e.target && e.target.select) e.target.select();
  queueMicrotask(() => {
    // Re-assert focus onto whatever node is CURRENT — after Solid's
    // synchronous signal-write reactivity (if any) has already run and
    // `$refs.inputEl` reflects the latest node — recovering focus if it was
    // stranded on a since-removed one.
    if (this._refInputEl && document.activeElement !== this._refInputEl) this._refInputEl.focus();
  });
};

  // @blur closes the popup. Option selection uses @mousedown.prevent, which keeps
  // focus on the input, so a click on an option does NOT blur-close before select.
  // While `pinned` (pinOpen(true)), early-return BEFORE the isOpen write — a host
  // sub-surface (e.g. command-palette's action flyout) is holding focus and the
  // popup must stay open until the host calls pinOpen(false) itself. While
  // `openingInProgress` (Solid-only, see onFocus above), early-return too — this
  // blur is a side effect of our OWN open-transition recreating the anchor's DOM,
  // not the user moving focus elsewhere.
  // commitOnBlur: leaving the field commits the typed text through validate (a blur
  // into a pinned host sub-surface, or the Solid recreate blur, returned above).
  onBlur = (e: any) => {
  if (this._pinned.value) return;
  if (this.openingInProgress) return;
  this._isOpen.value = false;
  if (this.commitOnBlur && this.freeTextOn()) {
    const el = e ? e.target : null;
    this.commitFreeText(el ? el.value : this._inputText.value, el);
  }
};

  onKeydown = (e: any) => {
  // B10: ignore every key while an IME composition is active — the Enter that
  // confirms a composition must never pick, commit or navigate. Read through
  // `nativeEvent` when present: React's synthetic keyboard event does not carry
  // `isComposing` (every other target hands the native event straight through).
  const ne = e && e.nativeEvent ? e.nativeEvent : e;
  if (ne && (ne.isComposing || ne.keyCode === 229)) return;
  const key = e ? e.key : '';
  const list = this.navRows();
  // Capture the reactive reads into locals BEFORE any write so React never binds
  // a pre-write value (ROZ138; the read-then-write-same-key idiom). Each branch
  // is mutually exclusive, but a flow-insensitive analysis can't see that.
  const wasOpen = this._isOpen.value;
  const ai = this._activeIndex.value;
  const visible = this.popupVisible();
  const liveText = e && e.target ? e.target.value : '';
  const highlighted = wasOpen && ai >= 0 && list[ai] ? list[ai] : null;
  // Character delimiters (item 5): commit the TYPED text — never the highlighted
  // option. 'Enter' / 'Tab' entries are handled in their own branches below.
  if (this.freeTextOn() && key !== 'Enter' && key !== 'Tab' && this.delimiterList().indexOf(key) !== -1) {
    if (e) e.preventDefault();
    this.commitFreeText(liveText, e ? e.target : null);
    return;
  }
  if (key === 'ArrowDown') {
    if (e) e.preventDefault();
    if (!wasOpen) {
      this._isOpen.value = true;
      this._activeIndex.value = 0;
      return;
    }
    this._activeIndex.value = this.nextEnabled(list, ai, 1);
  } else if (key === 'ArrowUp') {
    if (e) e.preventDefault();
    if (!wasOpen) {
      this._isOpen.value = true;
      return;
    }
    this._activeIndex.value = this.nextEnabled(list, ai, -1);
  } else if (key === 'Enter') {
    // B9: Enter with Ctrl / Meta / Alt is left to the host (e.g. a send shortcut).
    const modified = !!(e && (e.ctrlKey || e.metaKey || e.altKey));
    if (!modified) {
      if (highlighted) {
        if (e) e.preventDefault();
        this.selectOption(highlighted);
      } else if (this.freeTextOn() && String(liveText).trim()) {
        // Free-text mode (item 7): Enter with no highlighted option commits the
        // typed text (rejected text stays in the input).
        if (e) e.preventDefault();
        this.commitFreeText(liveText, e ? e.target : null);
      }
    }
  } else if (key === 'Tab') {
    // selectOnTab (item 8): pick the highlighted option while the popup is
    // visible; preventDefault ONLY when it picked. A 'Tab' delimiter commits the
    // typed text when nothing was picked. Otherwise Tab moves focus normally.
    if (this.selectOnTab && visible && highlighted && !highlighted.disabled) {
      if (e) e.preventDefault();
      this.selectOption(highlighted);
    } else if (this.freeTextOn() && this.delimiterList().indexOf('Tab') !== -1 && String(liveText).trim()) {
      if (this.commitFreeText(liveText, e ? e.target : null) && e) e.preventDefault();
    }
  } else if (key === 'Escape') {
    // B4: only consume Escape when the popup is actually VISIBLE.
    if (visible) {
      if (e) e.preventDefault();
      this._isOpen.value = false;
    }
  } else if (key === 'Home') {
    if (wasOpen) {
      if (e) e.preventDefault();
      this._activeIndex.value = this.nextEnabled(list, -1, 1);
    }
  } else if (key === 'End') {
    if (wasOpen) {
      if (e) e.preventDefault();
      this._activeIndex.value = this.nextEnabled(list, list.length, -1);
    }
  } else if (key === 'Backspace') {
    // Backspace-removes-last-chip (Tags.rozie precedent, Phase 86 R1 plan
    // 86-05): guarded on `multiple` AND the LIVE input value being empty —
    // read `e.target.value` directly (Tags' proven idiom), never the mirrored
    // `$data.inputText`. A non-empty query falls through to normal text editing —
    // nothing here removes a chip while there is text to delete.
    if (this.multiple) {
      const liveValue = e && e.target ? e.target.value : '';
      if (liveValue === '') {
        const cur = this.selectedValues();
        if (cur.length > 0) {
          if (e) e.preventDefault();
          this.removeChipValue(cur[cur.length - 1]);
        }
      }
    }
  }
  // Keep the (new) active option in view — routes through the virtualizer when
  // windowing, direct scrollIntoView otherwise.
  this.scrollActiveIntoView();
};

  // ---- lifecycle + imperative handle -------------------------------------
  // kickWindow: the cross-target first-paint settle (the data-table / listbox precedent).
  // Re-captures the LIVE scroll element, re-feeds the CURRENT option count, re-attaches the
  // rect observer (_willUpdate), and bumps the windowVer signal so the windowed slice
  // re-derives. Retried over a few frames because (a) virtual-core measures the scroll rect
  // asynchronously (D-09 Solid rAF-defer — a synchronous kick sees rectH 0 → empty window),
  // (b) Solid/Lit recreate the list node between mount and first commit (stale scrollElement),
  // and (c) the consumer often seeds options AFTER the combobox mounts (Lit/React). Stops once
  // the window paints — idempotent + loop-free.
  kickWindow = (attempts: any) => {
  if (!this.virtualizer) return;
  this.gridScrollEl = this._ref__rozieRoot ? this._ref__rozieRoot.querySelector('.rozie-combobox-list') : this.gridScrollEl;
  // Only re-feed the count from a NON-EMPTY source: on React these rAF closures capture
  // stale (mount-time, empty) props, so feeding here would CLOBBER the $watch's correct
  // count back to 0. The $watch (fresh useEffect props) owns React's count; the kick owns
  // the Solid/Lit scroll-element re-attach + the deferred windowVer re-derive.
  if (this.windowSource().length > 0) {
    this.syncRows();
    this.virtualizer.setOptions(this.virtualizerOptions());
  }
  this.virtualizer._willUpdate();
  this._windowVer.value = this._windowVer.value + 1;
  this.remeasureWindow();
  if (this.windowedRows().length === 0 && attempts > 0) {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => this.kickWindow(attempts - 1));else setTimeout(() => this.kickWindow(attempts - 1), 16);
  }
};

  // buildVirtualizer() (combobox-virtual-reactivity, VIRT-BUILD): the SINGLE virtualizer
  // construction site — called from $onMount below (mount-time virtual:true) AND from the
  // virtual $watch further down (a runtime false→true flip), so the mount path can never
  // drift from the flip path. Guarded so a build queued (rAF-deferred by the $watch) that
  // fires AFTER a flip-back is a no-op (rapid-flip idempotence), and so calling it twice
  // never double-constructs.
  buildVirtualizer = () => {
  if (!this.virtual || this.virtualizer) return;
  // Capture the scroll container via $el.querySelector (the data-table gridScrollEl
  // precedent, proven ×6 incl Lit shadow + Solid) — $refs on a conditionally-rendered
  // node is null on Solid/Lit, leaving the virtualizer with no scroll element. The windowed
  // popup stays mounted whenever virtual (r-if="$props.virtual"); it is only hidden via
  // display:none when closed (CR-01), so the .rozie-combobox-list scroll container already
  // exists here for the virtualizer to attach to.
  this.gridScrollEl = this._ref__rozieRoot ? this._ref__rozieRoot.querySelector('.rozie-combobox-list') : null;
  this.virtualizer = new Virtualizer(this.virtualizerOptions());
  this.virtualizerCleanup = this.virtualizer._didMount();
  this._windowVer.value = this._windowVer.value + 1;
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => this.kickWindow(8));else setTimeout(() => this.kickWindow(8), 0);
};

  // teardownVirtualizer() (VIRT-TEARDOWN): runs the SAME per-instance cleanup fn
  // $onUnmount invokes below, then nulls the instance state + bumps windowVer so the
  // windowed template branch (still mounted while $props.virtual — CR-01) re-derives to
  // the pre-construction fallback state instead of holding a stale virtualizer. This is
  // the true→false ResizeObserver-leak fix: previously ONLY $onUnmount ever called
  // virtualizerCleanup, so a runtime flip to non-virtual left the observer live.
  teardownVirtualizer = () => {
  if (this.virtualizerCleanup) this.virtualizerCleanup();
  this.virtualizer = null;
  this.virtualizerCleanup = null;
  this.gridScrollEl = null;
  this._windowVer.value = this._windowVer.value + 1;
};

  // nextAutoId(): a page-wide counter shared by every Rozie component instance. It
  // lives on globalThis (read through Reflect, which type-checks in the plain-JS and
  // the TS script alike) so separately bundled copies of a leaf never hand out the
  // same id. The same four lines live in Combobox, Listbox and Popover.
  nextAutoId = () => {
  const n = (Number(Reflect.get(globalThis, '__rozieAutoId')) || 0) + 1;
  Reflect.set(globalThis, '__rozieAutoId', n);
  return n;
};

  // focus() — focus the input (accepted ROZ137 Lit override). clear() — reset the
  // selection + query. seedQuery(text) — imperative-only: write the input text
  // (and therefore filteredOptions()'s filter) without touching the `value`
  // model or selection state (a command-palette #2 levels/restore-on-pop
  // prerequisite — repopulating the input on back-navigation is NOT a
  // selection). pinOpen(v) — imperative-only: pin (or unpin) the popup open so
  // onBlur() does not collapse it while a host sub-surface holds focus, AND
  // (Phase 86-07 regression fix) so the composed Popover's OWN independent
  // Escape/click-outside dismissal is vetoed too via `:disable-dismiss`
  // (command-palette-sub-actions prerequisite). pinOpen(false) ONLY unpins — it
  // does NOT itself close the popup or move focus; that is the host's job.
  // Render-neutral when never called. All four are post-mount → $refs safe.
  focus: () => void = () => this._refInputEl?.focus();

  clear: () => void = () => {
  // Fresh empty array under `multiple` (never in-place mutation), null in
  // single mode — mirrors selectOption()'s `{ value, option, selected }`
  // shape; nothing is selected after a clear, so `selected` is `false`.
  const empty = this.multiple ? [] : null;
  this._valueControllable.write(empty);
  this.clearQuery(null);
  this._activeIndex.value = -1;
  this.dispatchEvent(new CustomEvent<ComboboxChangePayload>("change", {
    detail: {
      value: empty,
      option: null,
      selected: false
    },
    bubbles: false,
    composed: false
  }));
};

  seedQuery: (text: string) => void = (text: any) => {
  this._inputText.value = String(text == null ? '' : text);
};

  pinOpen: (v: boolean) => void = (v: any) => {
  this._pinned.value = !!v;
};

  // query() — the current input text (what the last `search` reported).
  query: () => string = () => this._inputText.value;

  get value(): unknown { return this._valueControllable.read(); }
  set value(v: unknown) { this._valueControllable.notifyPropertyWrite(v); }

  addEventListener<K extends keyof RozieComboboxEventMap>(type: K, listener: (this: Combobox, ev: RozieComboboxEventMap[K]) => any, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, listener, options);
  }
  removeEventListener<K extends keyof RozieComboboxEventMap>(type: K, listener: (this: Combobox, ev: RozieComboboxEventMap[K]) => any, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void {
    super.removeEventListener(type, listener, options);
  }

  /**
   * Plan 14-05 — cross-framework attribute fallthrough source. Reads the
   * host custom element's attributes on each call so a consumer-side bound
   * attribute flows through on every render. The `rozieSpread` directive
   * (D-02) does the cross-render diff downstream.
   *
   * Phase 15 follow-up Bug A — declared-prop attribute names are filtered
   * out so `$attrs` returns "rest after declared props" (semantic parity
   * with React/Vue/Svelte/Solid/Angular). Both Lit attribute-naming
   * forms are folded into the skip set: kebab-case for model props
   * (explicit `attribute:`) AND lowercased property name (Lit's default).
   *
   * command-palette-per-level-virtual / portal-through-portal cluster —
   * `data-rozie-ref` is ALWAYS skipped too (a reserved compiler bookkeeping
   * attribute, never a consumer prop) so a parent-assigned `ref=` on this
   * component's own host tag can never clobber this component's OWN
   * internal `data-rozie-ref` ref markers via fallthrough re-application.
   */
  private get $attrs(): Record<string, string> {
    const __skip = new Set<string>(['data-rozie-ref', 'value', 'options', 'placeholder', 'disabled', 'disable-filter', 'disablefilter', 'aria-label', 'arialabel', 'id-base', 'idbase', 'inline', 'close-on-select', 'closeonselect', 'multiple', 'creatable', 'option-label', 'optionlabel', 'option-value', 'optionvalue', 'option-disabled', 'optiondisabled', 'virtual', 'estimate-row-height', 'estimaterowheight', 'max-height', 'maxheight', 'groups', 'group-cap', 'groupcap', 'placement', 'offset', 'disable-flip', 'disableflip', 'disable-shift', 'disableshift', 'block', 'chip-layout', 'chiplayout', 'disable-open-on-focus', 'disableopenonfocus', 'hide-empty', 'hideempty', 'delimiters', 'validate', 'split-paste', 'splitpaste', 'commit-on-blur', 'commitonblur', 'select-on-tab', 'selectontab']);
    const out: Record<string, string> = {};
    for (const a of Array.from(this.attributes)) {
      if (__skip.has(a.name)) continue;
      out[a.name] = a.value;
    }
    return out;
  }

  /**
   * Phase 15 D-19 — consumer-passed listener cluster placeholder.
   * Lit attaches event listeners directly on the host element via
   * `addEventListener` (no per-instance prop rest binding), so the
   * runtime value is undefined; the `rozieListeners` directive's
   * nullish coercion (`obj ?? {}`) handles the no-op cleanly.
   * The declaration exists to satisfy `tsc --noEmit` on consumer
   * projects with strict mode — bare `$listeners` in `render()`
   * would otherwise raise TS2304 (Cannot find name).
   */
  private get $listeners(): Record<string, EventListener> | undefined {
    return undefined;
  }
}
