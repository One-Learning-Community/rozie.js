import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { clsx, rozieAttr, useControllableState, useOutsideClick } from '@rozie/runtime-react';
import './Popover.css';
// The `offset` AND `arrow` middleware factories are ALIASED on import: both are
// ALSO author PROP names (`offset`, `arrow`). A bare `offset`/`arrow` shorthand in
// the buildMiddleware factories object resolves to the PROP — on Vue/Svelte the
// destructured prop local shadows the import, and on Angular the emitter rewrites
// the bare shorthand to the prop signal (`offset: this.offset()`, a number) instead
// of the middleware function (TS2322). Aliasing both severs the import↔prop clash.
// (The Cropper import-name==component-name class, applied to imports vs PROP names —
// two collisions, not one.) computePosition/autoUpdate/flip/shift carry no clash.
import { computePosition, autoUpdate, offset as offsetMiddleware, flip, shift, arrow as arrowMiddleware, size } from '@floating-ui/dom';
import { buildMiddleware, AVAILABLE_WIDTH_PROPERTY } from './internal/middleware';

// null-lets so the bundled-leaf typeNeutralize pass annotates them `any`:
//   anchorNode/floatingNode/arrowNode hold the resolved ref ELEMENTS (read ONLY in
//   $onMount/handlers, ROZ123). They are deliberately named DIFFERENTLY from the
//   `ref="anchorEl"` / `ref="floatingEl"` / `ref="arrowEl"` template ref names: the
//   React/Svelte emitters declare a `const anchorEl = useRef(...)` for the ref, and a
//   top-level `let anchorEl` hoisted to its own `useRef` would REDECLARE it (TS2451 —
//   the local-name==ref-name self-shadow class, here in its `let X = null; X = $refs.X`
//   variant, which deconflictRefShadows does NOT auto-rewrite since it only fires on the
//   `const X = $refs.X` init shape).
//   stopAutoUpdate is the autoUpdate teardown handle — a TOP-LEVEL `let` so the Solid
//   onMount→onCleanup split (teardown is a separate closure) can still see it.
//   lastFocusedEl (phase 72-06b; widened by release-0.8.0 audit B5) holds whatever
//   had DOM focus at the moment a non-tooltip popover opened — through its trigger,
//   the handle, or a controlled `open` write (natively the clicked trigger element
//   itself, since a mousedown focuses a native `<button>` before its `click` fires)
//   — restored on close only when focus would otherwise be lost (see restoreFocus).
//   Same null-let convention as the others: read/written only in handlers, `any`
//   via typeNeutralize.

/** An `aria-haspopup` token: what kind of popup a click popover's panel is (the `popupRole` prop). */
export type PopoverPopupRole = 'dialog' | 'menu' | 'listbox' | 'tree' | 'grid';

interface AnchorCtx { open: boolean; toggle: () => void; show: () => void; hide: () => void; panelId: string; popupRole: PopoverPopupRole | null; }

interface PopoverProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'open' | 'defaultOpen' | 'onOpenChange' | 'placement' | 'trigger' | 'offset' | 'disableFlip' | 'disableShift' | 'arrow' | 'disabled' | 'modal' | 'strategy' | 'bare' | 'disablePositioning' | 'keepMounted' | 'matchWidth' | 'disableDismiss' | 'popupRole' | 'idBase' | 'reference' | 'onChange' | 'renderAnchor' | 'children' | 'slots' | 'dangerouslySetInnerHTML'> {
  /**
   * Whether the floating content is open. The sole `model: true` prop, and its change event is the only change signal Popover fires. Bind it two-way — Vue `v-model:open`, React/Solid `open` + `onOpenChange`, Svelte `bind:open`, Angular `[(open)]`, Lit the `open` property + the `open-change` event — and Popover writes the new state back whenever the trigger, a dismissal or the handle toggles it. Left unbound it falls back to an uncontrolled default.
   */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * Floating UI placement of the content relative to the anchor — one of `top`/`right`/`bottom`/`left`, each optionally suffixed `-start`/`-end` (e.g. `bottom-start`). With `disableFlip` off, the content flips to the opposite side when it would overflow the viewport, and a `left`/`right` placement with no room on either side falls back to below or above the anchor. Reconciled at runtime.
   */
  placement?: string;
  /**
   * How the anchor opens the content: `'click'` toggles on click, `'hover'` opens on pointer-enter and closes on pointer-leave (tooltip-style), `'focus'` opens on focus and closes on blur, or `'manual'` for a composing component that drives `open` itself — every built-in gesture handler no-ops. Drives both the gesture handlers and the ARIA: `'click'` sets `aria-haspopup`/`aria-expanded`/`aria-controls` on the anchor wrapper; `'hover'`/`'focus'` are tooltips (`role="tooltip"` panel, `aria-describedby` on the wrapper, no popup claim); `'manual'` makes no anchor ARIA claim. The wrapper is not focusable, so put the matching attributes on your own focusable trigger too — the `anchor` slot passes `open`, `panelId` and `popupRole` for exactly that. The `aria-haspopup` value is the `popupRole` prop (default `'dialog'`).
   */
  trigger?: string;
  /**
   * Distance in pixels between the anchor and the floating content (the Floating UI `offset` middleware). Reconciled at runtime.
   */
  offset?: number;
  /**
   * Disable the Floating UI `flip` middleware. By default the content flips to the opposite side of the anchor when it would overflow the viewport, and a `left`/`right` placement with no room on either side falls back to below or above the anchor; set this to keep it pinned to `placement` regardless.
   */
  disableFlip?: boolean;
  /**
   * Disable the Floating UI `shift` middleware. By default the content shifts to stay within the viewport (a `left`/`right` placement that fits nowhere slides back across the anchor), and its width is capped at the available width Popover measures and publishes on the panel as `--rozie-popover-available-width`; set this to keep it strictly aligned to the anchor and drop that measured cap.
   */
  disableShift?: boolean;
  /**
   * Opt in to a positioned arrow element. When set, Popover renders an arrow `<div>` and runs the Floating UI `arrow` middleware against it so it points at the anchor. Style it via the `--rozie-popover-*` arrow CSS custom properties.
   */
  arrow?: boolean;
  /**
   * Disable the control entirely: the trigger no longer opens the content and any open content is suppressed.
   */
  disabled?: boolean;
  /**
   * Opt in to modal dialog semantics for a `click` popover. **Off by default:** a click popover is a non-modal, click-outside-dismissable layer, so its panel is rendered role-neutral (the slot content owns its own ARIA role — e.g. a `role="menu"`) and carries NO `aria-modal`. Set `modal` for a genuinely modal dialog popover: the panel then gets `role="dialog"` + `aria-modal="true"`. **Note:** Popover ships no focus trap (it stays a minimal headless primitive); if you set `modal`, provide your own focus containment so the `aria-modal` claim holds. Ignored for `hover`/`focus` triggers (always tooltip-flavored).
   */
  modal?: boolean;
  /**
   * Floating UI positioning strategy — 'absolute' (default) or 'fixed'. Use 'fixed' to escape a scrollable/overflow-clipping ancestor (e.g. a sticky table header). Reconciled at runtime.
   */
  strategy?: string;
  /**
   * Suppress the floating panel's own chrome (background, border, border-radius, box-shadow, padding) so a composing component can supply its own instead. Off by default — the panel keeps its standard `--rozie-popover-*` chrome tokens.
   */
  bare?: boolean;
  /**
   * Render the floating panel in normal document flow instead of computing a floating position — no `computePosition` call and no `autoUpdate` tracking is ever started. For a composing component that already controls the panel's layout (e.g. an `inline` consumer) rather than a genuinely floating popover.
   */
  disablePositioning?: boolean;
  /**
   * Render the floating panel hidden instead of unmounting it while closed, so a composing component whose panel content owns scroll state (e.g. a virtualizer) keeps its DOM across a close/open cycle. A one-shot position computation runs once at mount so the hidden panel already carries correct coordinates before the first open.
   */
  keepMounted?: boolean;
  /**
   * Match the floating panel's width exactly to the anchor's width, via the Floating UI `size` middleware. Writes the panel's `width` style only — never touches height.
   */
  matchWidth?: boolean;
  /**
   * Suppress Popover's own Escape-key and click-outside dismissal listeners while `true`. For a composing component that drives `open` itself and needs to temporarily veto Popover's independent dismissal — e.g. while a host sub-surface anchored to (but not nested inside) the composed control legitimately holds focus. Off by default; existing `trigger="manual"` consumers relying on real click-outside dismissal are unaffected unless they opt in.
   */
  disableDismiss?: boolean;
  /**
   * The kind of popup the panel content is, announced as `aria-haspopup` on the anchor wrapper of a `click` popover: `'dialog'` (the default), `'menu'`, `'listbox'`, `'tree'` or `'grid'`; any other value is treated as `'dialog'`. Set `'menu'` when the panel hosts a menu (your content carries `role="menu"`), so a menu button keeps the click trigger and its focus return. The `anchor` slot passes the same value as `popupRole` (with `open` and `panelId`) so you can put `aria-haspopup` / `aria-expanded` / `aria-controls` on your own focusable trigger. It is `null` for the tooltip triggers (`'hover'` / `'focus'`), which claim no popup; for `'manual'` it is the prop value, for the trigger you own.
   */
  popupRole?: string;
  /**
   * Id base for the floating panel, whose id is `idBase + '-panel'` — also exposed to the `anchor` slot as `panelId`, so your trigger can set `aria-controls` (click) or `aria-describedby` (tooltip) to it. Leave it empty (the default) and each instance generates a unique id base after mount (`rozie-popover-<n>`), so several popovers on one page never share a panel id; set it when you need a stable, predictable id. On Lit the panel lives in the element's shadow root, so an id reference from light DOM, including your slotted anchor content, cannot resolve to it; there the anchor wrapper's own attributes, which sit inside the shadow root, carry the reference. Named `idBase` (not `id`) to avoid shadowing `HTMLElement.id` on the Lit custom element.
   */
  idBase?: string;
  /**
   * Position the content against an external reference instead of the built-in anchor wrapper: either a DOM Element another component owns (e.g. a calendar event element) or a Floating UI virtual element — an object with a `getBoundingClientRect()` method and an optional `contextElement` — e.g. to open at a pointer position. The reference is measured and tracked with Floating UI's `autoUpdate` and reconciled at runtime; `null` (the default) keeps the built-in anchor. A click on a referenced Element does not count as an outside click (so a consumer toggle on it closes the panel); with a virtual element only the anchor wrapper and the panel count as inside. You own the trigger ARIA on your own element (`aria-haspopup` / `aria-expanded`, plus `aria-controls` pointing at `idBase + '-panel'`), typically with `trigger='manual'` and a two-way-bound `open`. If a referenced Element is removed from the document while open, the popover closes. Pass a stable value — a new object on every render restarts tracking.
   */
  reference?: (Element | Record<string, any>) | null;
  /**
   * @deprecated Removed in 0.3.0 — use the `open` model change event (React/Solid `onOpenChange`, Svelte `bind:open`).
   */
  onChange?: never;
  renderAnchor?: (ctx: AnchorCtx) => ReactNode;
  children?: ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

export interface PopoverHandle {
  show: () => void;
  hide: () => void;
  toggle: () => void;
  reposition: () => void;
}

const Popover = forwardRef<PopoverHandle, PopoverProps>(function Popover(_props: PopoverProps, ref): JSX.Element {
  const props: Omit<PopoverProps, 'placement' | 'trigger' | 'offset' | 'disableFlip' | 'disableShift' | 'arrow' | 'disabled' | 'modal' | 'strategy' | 'bare' | 'disablePositioning' | 'keepMounted' | 'matchWidth' | 'disableDismiss' | 'popupRole' | 'idBase' | 'reference'> & { placement: string; trigger: string; offset: number; disableFlip: boolean; disableShift: boolean; arrow: boolean; disabled: boolean; modal: boolean; strategy: string; bare: boolean; disablePositioning: boolean; keepMounted: boolean; matchWidth: boolean; disableDismiss: boolean; popupRole: string; idBase: string; reference: (Element | Record<string, any>) | null } = {
    ..._props,
    placement: _props.placement ?? 'bottom',
    trigger: _props.trigger ?? 'click',
    offset: _props.offset ?? 8,
    disableFlip: _props.disableFlip ?? false,
    disableShift: _props.disableShift ?? false,
    arrow: _props.arrow ?? false,
    disabled: _props.disabled ?? false,
    modal: _props.modal ?? false,
    strategy: _props.strategy ?? 'absolute',
    bare: _props.bare ?? false,
    disablePositioning: _props.disablePositioning ?? false,
    keepMounted: _props.keepMounted ?? false,
    matchWidth: _props.matchWidth ?? false,
    disableDismiss: _props.disableDismiss ?? false,
    popupRole: _props.popupRole ?? 'dialog',
    idBase: _props.idBase ?? '',
    reference: _props.reference ?? null,
  };
  const attrs: Record<string, unknown> = (() => {
    const { open, placement, trigger, offset, disableFlip, disableShift, arrow, disabled, modal, strategy, bare, disablePositioning, keepMounted, matchWidth, disableDismiss, popupRole, idBase, reference, defaultValue, onOpenChange, defaultOpen, renderAnchor, children, slots, ...rest } = _props as PopoverProps & Record<string, unknown>;
    void open; void placement; void trigger; void offset; void disableFlip; void disableShift; void arrow; void disabled; void modal; void strategy; void bare; void disablePositioning; void keepMounted; void matchWidth; void disableDismiss; void popupRole; void idBase; void reference; void defaultValue; void onOpenChange; void defaultOpen; void renderAnchor; void children; void slots;
    return rest;
  })();
  const anchorNode = useRef<any>(null);
  const liveReference = useRef<any>(null);
  const floatingNode = useRef<any>(null);
  const arrowNode = useRef<any>(null);
  const stopAutoUpdate = useRef<any>(null);
  const lastFocusedEl = useRef<any>(null);
  const [open, setOpen] = useControllableState({
    value: props.open,
    defaultValue: props.defaultOpen ?? false,
    onValueChange: props.onOpenChange,
  });
  const _disabledRef = useRef(props.disabled);
  _disabledRef.current = props.disabled;
  const _idBaseRef = useRef(props.idBase);
  _idBaseRef.current = props.idBase;
  const _keepMountedRef = useRef(props.keepMounted);
  _keepMountedRef.current = props.keepMounted;
  const _referenceRef = useRef(props.reference);
  _referenceRef.current = props.reference;
  const _openRef = useRef(open);
  _openRef.current = open;
  const [autoId, setAutoId] = useState('');
  const anchorEl = useRef<HTMLDivElement | null>(null);
  const floatingEl = useRef<HTMLDivElement | null>(null);
  const arrowEl = useRef<HTMLDivElement | null>(null);
  const _watch0Seen = useRef<unknown[] | null>(null);
  const _watch1Seen = useRef<unknown[] | null>(null);
  const _watch2Seen = useRef<unknown[] | null>(null);
  const _watch3Seen = useRef<unknown[] | null>(null);
  const _watch4Seen = useRef<unknown[] | null>(null);
  const _watch5Seen = useRef<unknown[] | null>(null);
  const _watch6Seen = useRef<unknown[] | null>(null);
  const _watch7Seen = useRef<unknown[] | null>(null);
  const _watch8Seen = useRef<unknown[] | null>(null);
  const _watch9Seen = useRef<unknown[] | null>(null);

  // The current `reference`, mirrored into a top-level let (release-0.8.0 audit
  // A2). The deferred outside-click check below runs after the click's handlers
  // and re-renders; a let is read live on every target (on React it is a ref),
  // where a `$props` read inside that callback could be a stale render closure.
  // null-lets so the bundled-leaf typeNeutralize pass annotates them `any`:
  //   anchorNode/floatingNode/arrowNode hold the resolved ref ELEMENTS (read ONLY in
  //   $onMount/handlers, ROZ123). They are deliberately named DIFFERENTLY from the
  //   `ref="anchorEl"` / `ref="floatingEl"` / `ref="arrowEl"` template ref names: the
  //   React/Svelte emitters declare a `const anchorEl = useRef(...)` for the ref, and a
  //   top-level `let anchorEl` hoisted to its own `useRef` would REDECLARE it (TS2451 —
  //   the local-name==ref-name self-shadow class, here in its `let X = null; X = $refs.X`
  //   variant, which deconflictRefShadows does NOT auto-rewrite since it only fires on the
  //   `const X = $refs.X` init shape).
  //   stopAutoUpdate is the autoUpdate teardown handle — a TOP-LEVEL `let` so the Solid
  //   onMount→onCleanup split (teardown is a separate closure) can still see it.
  //   lastFocusedEl (phase 72-06b; widened by release-0.8.0 audit B5) holds whatever
  //   had DOM focus at the moment a non-tooltip popover opened — through its trigger,
  //   the handle, or a controlled `open` write (natively the clicked trigger element
  //   itself, since a mousedown focuses a native `<button>` before its `click` fires)
  //   — restored on close only when focus would otherwise be lost (see restoreFocus).
  //   Same null-let convention as the others: read/written only in handlers, `any`
  //   via typeNeutralize.

  // `document.activeElement` stops at the OUTERMOST shadow-DOM host when focus
  // lives inside a NESTED shadow tree — e.g. a Lit consumer that composes
  // `<rozie-popover>` inside its own shadow root (data-table's vendored copy):
  // clicking the trigger focuses a real element several shadow boundaries deep,
  // but `document.activeElement` only resolves as far as the outermost custom
  // element (`<rozie-data-table>`), not the actual focused node. Walking
  // `.shadowRoot.activeElement` recursively drills to the true focused element.
  // On the other 5 targets (no shadow DOM) `el.shadowRoot` is always
  // null/undefined, so the loop is a no-op and this degrades to a plain
  // `document.activeElement` read — one implementation, safe on every target.
  function deepActiveElement() {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) {
      el = el.shadowRoot.activeElement;
    }
    return el;
  }

  // Focus-return (phase 72-06b, D-08 a11y finding; widened by release-0.8.0 audit
  // B5). Applies to every NON-tooltip trigger (`click` and `manual`, which is what a
  // `reference` popover or a composing component uses) and to every way of opening
  // (trigger, handle, controlled `open` write). Deliberately NOT applied to
  // `hover`/`focus` triggers (tooltip-flavored, see `isTooltip()`): those close on
  // pointerleave/blur constantly during normal mouse/keyboard traversal, and
  // forcing a focus() call on every such close would fight the user's own focus
  // movement rather than restore anything lost.
  //
  // Capture once per open cycle (the first of requestOpen / the open watch wins).
  function captureReturnFocus() {
    if (isTooltip() || lastFocusedEl.current) return;
    lastFocusedEl.current = deepActiveElement();
  }
  // Composed containment: also walks slot assignment and shadow hosts. On Lit
  // the panel's own content is SLOTTED (a light-DOM child of the popover host,
  // projected into the panel's <slot>), which plain `contains()` never sees.
  function composedContains(container: any, node: any) {
    let n: any = null;
    n = node;
    while (n) {
      if (n === container) return true;
      n = n.assignedSlot || n.parentNode || n.host || null;
    }
    return false;
  }

  // Restore only when focus would otherwise be LOST: it sits inside the closing
  // panel, or has already fallen back to <body> (the panel unmounted around it, or
  // the user clicked a non-focusable spot). Focus the user moved somewhere else —
  // e.g. a click into another input, which focuses it on mousedown before the
  // outside-click dismissal runs — is left alone, never stolen.
  function restoreFocus() {
    let el: any = null;
    el = lastFocusedEl.current;
    lastFocusedEl.current = null;
    if (isTooltip() || !el || !el.isConnected || typeof el.focus !== 'function') return;
    let active: any = null;
    active = deepActiveElement();
    const insidePanel = !!(floatingNode.current && active && composedContains(floatingNode.current, active));
    if (insidePanel) {
      el.focus();
      return;
    }
    const lost = !active || active === document.body || active === document.documentElement;
    if (!lost) return;
    // A close that runs INSIDE a blur (e.g. a composing combobox closing from its
    // input's blur on Tab) sees <body> as active only transiently: the browser
    // focuses the Tab destination after the blur listeners return. Judge "lost"
    // again after the focus change settles (a macrotask), so a user-initiated
    // focus move is never undone; focus that really fell to <body> (panel
    // unmounted around it, a click on a non-focusable spot) is still restored.
    setTimeout(() => {
      let now: any = null;
      now = deepActiveElement();
      const stillLost = !now || now === document.body || now === document.documentElement;
      if (stillLost && el.isConnected) el.focus();
    }, 0);
  }

  // Drive the two-way model in one place. Named `requestOpen` (NOT `setOpen`)
  // to dodge the React generated `setOpen` setter for the `open` model (ROZ524).
  function requestOpen(next: any) {
    if (open === next) return;
    if (next) captureReturnFocus();
    setOpen(next);
    // Restore while the panel is still mounted, so focus inside it is recognized.
    if (!next) restoreFocus();
  }

  // Apply the resolved x/y (and arrow offset, when present) onto the floating element.
  function applyPosition(x: any, y: any, middlewareData: any) {
    if (!floatingNode.current) return;
    // A computePosition() already in flight when positioning was switched off must not
    // write coordinates back after clearInlinePosition() emptied them.
    if (props.disablePositioning) return;
    floatingNode.current.style.left = x + 'px';
    floatingNode.current.style.top = y + 'px';
    if (arrowNode.current && middlewareData && middlewareData.arrow) {
      const ax = middlewareData.arrow.x;
      const ay = middlewareData.arrow.y;
      arrowNode.current.style.left = ax == null ? '' : ax + 'px';
      arrowNode.current.style.top = ay == null ? '' : ay + 'px';
    }
  }

  // Recompute the position once. Pure engine call; safe to invoke whenever both
  // elements exist and the content is open. `opts` is a null-let (→ `any`) so the
  // loosely-typed `<props>` placement (string) + the `unknown[]` middleware array don't
  // fail the strict leaf tsc against Floating UI's `Placement` / `Middleware[]` types
  // (the cropper `let cfg = null` constructor-args idiom).
  const position = useCallback(() => {
    if (props.disablePositioning) return;
    // The Floating UI reference: the `reference` prop (external Element or virtual
    // element) when set, else the built-in anchor wrapper (260929-lyc DD-3). A
    // function-local null-let so typeNeutralize makes it `any` in every leaf — the
    // union prop type never trips strict leaf tsc against `ReferenceElement`.
    let referenceEl: any = null;
    referenceEl = props.reference || anchorNode.current;
    if (!referenceEl || !floatingNode.current) return;
    // A referenced Element removed from the document measures as a zero rect at
    // the viewport origin (release-0.8.0 audit B2), e.g. a calendar event element
    // FullCalendar re-rendered. There is nothing left to point at, so close.
    if (referenceEl.nodeType === 1 && !referenceEl.isConnected) {
      if (open) requestOpen(false);
      return;
    }
    const middleware = buildMiddleware({
      offset: offsetMiddleware,
      flip,
      shift,
      arrow: arrowMiddleware,
      size
    }, {
      offset: props.offset,
      disableFlip: props.disableFlip,
      disableShift: props.disableShift,
      arrow: props.arrow,
      arrowEl: arrowNode.current,
      matchWidth: !!props.matchWidth
    });
    // 'fixed' inline position MUST be written before computePosition measures the
    // floating element's offset parent (fixed vs absolute changes the containing
    // block). Default 'absolute' explicitly CLEARS any inline position instead of
    // writing `position: absolute` — so a never-fixed popover still writes no
    // visible inline position (byte-identical-off preserved: `style.position = ''`
    // is a no-op when the property was never set), while a live `strategy`
    // reconcile (fixed → absolute, see the $watch below) correctly resets the
    // stale inline `fixed` so the stylesheet's `position: absolute` rule re-takes
    // over instead of positioning `fixed` with absolute-computed coordinates
    // (72-REVIEW.md WR-01).
    if (props.strategy === 'fixed') {
      floatingNode.current.style.position = 'fixed';
    } else {
      floatingNode.current.style.position = '';
    }
    let opts: any = null;
    opts = {
      placement: props.placement,
      strategy: props.strategy,
      middleware
    };
    computePosition(referenceEl, floatingNode.current, opts).then((result: any) => {
      applyPosition(result.x, result.y, result.middlewareData);
    });
  }, [applyPosition, open, props.arrow, props.disableFlip, props.disablePositioning, props.disableShift, props.matchWidth, props.offset, props.placement, props.reference, props.strategy, requestOpen]);
  // Start autoUpdate (idempotent — stop any prior subscription first) and do an
  // initial position. Floating UI's autoUpdate keeps the position fresh on scroll/
  // resize/ancestor-layout changes and returns its own teardown.
  const startTracking = useCallback(() => {
    if (props.disablePositioning) return;
    // Same reference resolution as position() (DD-3). autoUpdate accepts a virtual
    // element: it unwraps it to its optional `contextElement` for ancestor/resize
    // observation (skipped when absent) and still runs the initial update.
    let referenceEl: any = null;
    referenceEl = props.reference || anchorNode.current;
    if (!referenceEl || !floatingNode.current) return;
    if (stopAutoUpdate.current) {
      stopAutoUpdate.current();
      stopAutoUpdate.current = null;
    }
    stopAutoUpdate.current = autoUpdate(referenceEl, floatingNode.current, position);
  }, [position, props.disablePositioning, props.reference]);
  // The measured width cap (`--rozie-popover-available-width`, written by the width-limit
  // size middleware) belongs to a live tracking session: drop it whenever positioning is
  // torn down or goes static, so a panel that stops being measured (closed keepMounted,
  // disablePositioning, disableShift) never keeps a stale max-width cap.
  function clearAvailableWidth() {
    if (floatingNode.current) floatingNode.current.style.removeProperty(AVAILABLE_WIDTH_PROPERTY);
  }

  // Every inline declaration the positioning code writes on the panel (and the arrow)
  // besides the width-limit property above: `left` / `top` (applyPosition), the inline
  // `position: fixed` (position() with strategy="fixed") and the `matchWidth` width (the
  // size middleware). The `--static` class resets these with CLASS specificity, which an
  // inline declaration beats, so turning `disablePositioning` on while open must remove
  // them or the in-flow panel stays stuck at its old floating coordinates. Only these
  // properties are removed, never the whole style attribute (a consumer's own inline
  // style on the panel is not ours to touch).
  function clearInlinePosition() {
    if (floatingNode.current) {
      floatingNode.current.style.removeProperty('left');
      floatingNode.current.style.removeProperty('top');
      floatingNode.current.style.removeProperty('position');
      floatingNode.current.style.removeProperty('width');
    }
    if (arrowNode.current) {
      arrowNode.current.style.removeProperty('left');
      arrowNode.current.style.removeProperty('top');
    }
  }
  const stopTracking = useCallback(() => {
    if (stopAutoUpdate.current) {
      stopAutoUpdate.current();
      stopAutoUpdate.current = null;
    }
    clearAvailableWidth();
  }, [clearAvailableWidth]);
  // nextAutoId(): a page-wide counter shared by every Rozie component instance. It
  // lives on globalThis (read through Reflect, which type-checks in the plain-JS and
  // the TS script alike) so separately bundled copies of a leaf never hand out the
  // same id. The same four lines live in Combobox, Listbox and Popover.
  const nextAutoId = useCallback(() => {
    const n = (Number(Reflect.get(globalThis, '__rozieAutoId')) || 0) + 1;
    Reflect.set(globalThis, '__rozieAutoId', n);
    return n;
  }, []);
  // ─── open/close drives autoUpdate (lazy $watch — never fires on initial value) ──
  //
  // Phase 72-07 finding (canonical-Popover scope, routed here per the plan's own
  // contingency): reading `$refs.floatingEl` SYNCHRONOUSLY inside this $watch
  // callback gets a STALE (pre-toggle) value on Vue/Angular/Lit — Vue's `watch()`
  // defaults to `flush:'pre'` (runs BEFORE the newly-toggled `r-if` patches the
  // DOM), and Angular's signal `effect()` / Lit's `$watch` compilation have an
  // analogous ordering gap relative to when `floatingEl`'s viewChild/ref actually
  // reflects the just-rendered element. The practical effect: `floatingNode`
  // stayed `undefined`, `startTracking()`'s own `if (!anchorNode || !floatingNode)
  // return` guard silently no-opped, and the floating panel never got its
  // floating-ui-computed `left`/`top`/`position` — it rendered at the stylesheet's
  // default `position:absolute;left:0;top:0` relative to whatever positioned
  // ancestor happened to be nearest (the viewport's initial containing block in
  // a standalone demo; a data-table `<th>` in the pinned/sticky-header case),
  // nowhere near the actual anchor. React/Svelte/Solid were unaffected — their
  // own effect/reactive-statement timing already runs after the DOM commit.
  //
  // Fix: defer the ref read + startTracking() one microtask. A microtask
  // boundary is always AFTER the current synchronous DOM-patch pass completes
  // on every target (it's a JS-platform guarantee, not framework-specific), so
  // `$refs.floatingEl` is guaranteed fresh by the time this runs — on every
  // target, including the 3 that were already correct (their own post-render
  // timing means the ref is already fresh even before the extra microtask
  // delay, so the deferred read observes the same value, not a stale one).
  // trackWhenRendered(retries): read the just-rendered panel and start tracking.
  // The single-microtask deferral below assumes the framework's own re-render was
  // queued BEFORE this watch's microtask. On Lit that holds only while the render
  // watcher subscribed to `open` first: ANY re-render before the first open (e.g.
  // the generated id base landing after mount, quick 261002-ekf) re-subscribes it
  // behind this watch, so the microtask ran before the panel existed and
  // startTracking() silently no-opped — an unpositioned panel. When the panel is
  // not rendered yet, retry on the next microtask, which runs after the render
  // that is already queued.
  function trackWhenRendered(retries: any) {
    if (!open || props.disabled) return;
    floatingNode.current = floatingEl.current;
    arrowNode.current = arrowEl.current;
    if (!floatingNode.current && retries > 0) {
      queueMicrotask(() => trackWhenRendered(retries - 1));
      return;
    }
    startTracking();
  }
  // ─── reconcile positioning props while open ─────────────────────────────────────
  // Restart tracking rather than repositioning once (release-0.8.0 audit B3):
  // autoUpdate holds the position callback it was started with, which on React is
  // the render-time closure — a one-shot position() with the new props would be
  // reverted by the next scroll/resize update through the old closure.
  // startTracking() re-subscribes with the current callback and positions
  // immediately. Closed or untracked (disablePositioning) → plain position().
  function refresh() {
    if (!open) return;
    if (stopAutoUpdate.current) startTracking();else position();
  }
  // ─── trigger gesture handlers (wired conditionally on the anchor by `trigger`) ──
  const onAnchorClick = useCallback(() => {
    if (props.disabled) return;
    requestOpen(!open);
  }, [open, props.disabled, requestOpen]);
  const onAnchorPointerEnter = useCallback(() => {
    if (props.disabled) return;
    requestOpen(true);
  }, [props.disabled, requestOpen]);
  const onAnchorPointerLeave = useCallback(() => {
    if (props.disabled) return;
    requestOpen(false);
  }, [props.disabled, requestOpen]);
  const onAnchorFocus = useCallback(() => {
    if (props.disabled) return;
    requestOpen(true);
  }, [props.disabled, requestOpen]);
  const onAnchorBlur = useCallback(() => {
    if (props.disabled) return;
    requestOpen(false);
  }, [props.disabled, requestOpen]);
  // Dismissal handlers — method references for the <listeners> block. A method-ref
  // `<listener>` handler receives the DOM event on all 6 targets (260929-mn8 DD-8:
  // callable handlers are invoked with the event; inline statements run with
  // `$event` in scope), so dismissOutside can inspect the click.
  //
  // `dismiss` serves Escape and closes unconditionally: an Escape keydown whose
  // target is a focused EXTERNAL trigger (the `reference` element) must still close,
  // so Escape must NOT apply the inside check below.
  const dismiss = useCallback(() => {
    requestOpen(false);
  }, [requestOpen]);
  // Click-outside (260929-lyc DD-5). The `.outside(anchorEl, floatingEl)` modifier
  // already excludes the built-in anchor wrapper + the panel; an Element `reference`
  // is ALSO inside, so a click on it is left to the consumer's own toggle (which then
  // closes the panel instead of dismiss-then-reopen). `composedPath()` is checked
  // first — it is load-bearing for shadow-DOM (Lit) consumers, where a document-level
  // listener sees the click retargeted to the outermost host. A virtual element
  // (no `nodeType`) adds no inside region.
  function isInsideReference(path: any, target: any) {
    let referenceEl: any = null;
    referenceEl = liveReference.current;
    if (!referenceEl || referenceEl.nodeType !== 1) return false;
    if (path && path.includes(referenceEl)) return true;
    return !!(target && referenceEl.contains(target));
  }
  // The decision is made one task LATER (release-0.8.0 audit A2), after the
  // click's own handlers and the re-render they cause, against the reference as
  // it is THEN. So a consumer handler that repoints `reference` at the element
  // just clicked (and keeps `open` true) keeps the panel open and moves it,
  // instead of the dismissal closing it first and the handler reopening it. That
  // close-then-reopen round trip is not just a flicker on Angular: a parent that
  // writes `open` back to `true` in the same tick is not re-pushed to the
  // child's model (Angular only re-binds a CHANGED value), leaving the panel
  // closed while the parent believes it open. The path and target are captured
  // NOW — `composedPath()` is empty after dispatch, and the target may detach.
  const dismissOutside = useCallback((event: any) => {
    let path: any = null;
    path = event && typeof event.composedPath === 'function' ? event.composedPath() : null;
    let target: any = null;
    target = event ? event.target : null;
    if (isInsideReference(path, target)) return;
    setTimeout(() => {
      if (isInsideReference(path, target)) return;
      requestOpen(false);
    }, 0);
  }, [isInsideReference, requestOpen]);
  // ─── role helpers (plain functions; tooltip vs popover-dialog by trigger) ───────
  // Only a `click` trigger claims a popup on the anchor (`aria-haspopup` /
  // `aria-expanded` / `aria-controls`, see the template). `'manual'` never does
  // (D-01/D-02: a composing component driving `open` itself must not have its
  // wrapper claim a popup it does not own), and neither do the tooltip triggers
  // (release-0.8.0 audit B7): a tooltip is described by its panel
  // (`aria-describedby`), it does not expand a popup.
  // hover/focus triggers are tooltip-flavored; click is an interactive popover.
  function isTooltip() {
    return props.trigger === 'hover' || props.trigger === 'focus';
  }
  // Role: hover/focus → 'tooltip'; a click popover is 'dialog' ONLY when the consumer
  // opts into `modal` (which is what also emits aria-modal). A default (non-modal)
  // click popover returns `undefined` — a role-NEUTRAL positioned container, so the slot
  // content owns its own semantics (e.g. the data-table ⋯ menu declares role="menu").
  // Emitting role="dialog" + aria-modal="true" on a click-outside-dismissable panel
  // with no focus trap wrongly tells assistive tech that sibling content is inert (IN-03).
  // `undefined` (not `null`) for the neutral case: the Vue `:role` binding target is
  // `string | undefined`, and under strict vue-tsc `null` is not assignable to it —
  // `undefined` drops the attribute identically (Vue/Solid nullish-attr drop treats both
  // alike) while keeping the emitted leaf's inferred type a clean `'tooltip' | 'dialog' | undefined`.
  function floatingRole() {
    return isTooltip() ? 'tooltip' : props.modal ? 'dialog' : undefined;
  }
  // The `aria-haspopup` value for the consumer's own trigger, handed to the anchor
  // slot as `popupRole`: none for a tooltip (it describes, it does not pop up).
  // The popupRole prop narrowed to a valid `aria-haspopup` token (an unknown value
  // falls back to 'dialog'). Comparing against literals also gives the strict
  // React/Solid/Vue attribute types the ARIA token union they require.
  function popupToken() {
    const r = props.popupRole;
    return r !== 'menu' && r !== 'listbox' && r !== 'tree' && r !== 'grid' ? 'dialog' : r;
  }
  function anchorPopupRole() {
    return isTooltip() ? null : popupToken();
  }
  // The anchor wrapper's own `aria-haspopup`: a click trigger only. `undefined`
  // (not `null`) for the other triggers, for strict vue-tsc (see floatingRole).
  function anchorHaspopup() {
    return props.trigger === 'click' ? popupToken() : undefined;
  }
  // The panel id (audit B1), also handed to the anchor slot as `panelId`.
  // idRoot(): the `idBase` prop, else the per-instance id generated in $onMount,
  // else the pre-mount fallback. Generated after mount (not during setup) so a
  // server render and the hydrating client agree.
  function idRoot() {
    return props.idBase || autoId || 'rozie-popover';
  }
  function panelId() {
    return idRoot() + '-panel';
  }

  // ─── imperative handle ($expose) ────────────────────────────────────────────────
  // Verbs: show/hide/toggle/reposition. NOT `update` (reserved Lit lifecycle) → the
  // reposition verb is `reposition`. None collide with the `open` model or its
  // React `setOpen` setter, nor with inherited HTMLElement members.
  function show() {
    if (!props.disabled) requestOpen(true);
  }
  function hide() {
    requestOpen(false);
  }
  function toggle() {
    if (!props.disabled) requestOpen(!open);
  }
  function reposition() {
    position();
  }

  const _positionRef = useRef(position);
  _positionRef.current = position;
  const _startTrackingRef = useRef(startTracking);
  _startTrackingRef.current = startTracking;
  const _stopTrackingRef = useRef(stopTracking);
  _stopTrackingRef.current = stopTracking;
  useEffect(() => {
    if (!_idBaseRef.current) setAutoId('rozie-popover-' + nextAutoId());
    // $refs read ONLY here (ROZ123). The floating + arrow elements live behind r-if
    // and may be null until open (or keepMounted); startTracking re-reads via the
    // watch path.
    anchorNode.current = anchorEl.current;
    liveReference.current = _referenceRef.current;
    if (_openRef.current && !_disabledRef.current) {
      // floatingNode is populated by its r-if having rendered; read it lazily inside
      // the watch/handlers too. Position on next tick when it exists.
      floatingNode.current = floatingEl.current;
      arrowNode.current = arrowEl.current;
      _startTrackingRef.current();
    } else if (_keepMountedRef.current && !_disabledRef.current) {
      // keepMounted (D-03): the panel is mounted-but-hidden. Read the refs and run
      // a ONE-SHOT position() — never startTracking()/autoUpdate, which stays
      // strictly open-gated (D-11) — so the hidden panel already carries real
      // coordinates before the first open instead of painting at 0,0. position()
      // itself no-ops when disablePositioning is set.
      floatingNode.current = floatingEl.current;
      arrowNode.current = arrowEl.current;
      _positionRef.current();
    }
    return () => {
      _stopTrackingRef.current();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch0Cur = [open];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    const isOpen = open;
    if (isOpen && !props.disabled) {
      // A controlled `open` write (or the handle) never ran requestOpen's capture.
      captureReturnFocus();
      queueMicrotask(() => trackWhenRendered(3));
    } else {
      stopTracking();
      // A controlled close (the consumer wrote `open = false`); an internal close
      // already restored in requestOpen, so this is a no-op then.
      restoreFocus();
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch1Cur = [props.placement];
    const _watch1Prev = _watch1Seen.current;
    _watch1Seen.current = _watch1Cur;
    if (_watch1Prev === null || _watch1Cur.every((_v, _i) => Object.is(_v, _watch1Prev[_i]))) return;
    refresh();
  }, [props.placement]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch2Cur = [props.offset];
    const _watch2Prev = _watch2Seen.current;
    _watch2Seen.current = _watch2Cur;
    if (_watch2Prev === null || _watch2Cur.every((_v, _i) => Object.is(_v, _watch2Prev[_i]))) return;
    refresh();
  }, [props.offset]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch3Cur = [props.disableFlip];
    const _watch3Prev = _watch3Seen.current;
    _watch3Seen.current = _watch3Cur;
    if (_watch3Prev === null || _watch3Cur.every((_v, _i) => Object.is(_v, _watch3Prev[_i]))) return;
    refresh();
  }, [props.disableFlip]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch4Cur = [props.disableShift];
    const _watch4Prev = _watch4Seen.current;
    _watch4Seen.current = _watch4Cur;
    if (_watch4Prev === null || _watch4Cur.every((_v, _i) => Object.is(_v, _watch4Prev[_i]))) return;
    const off = props.disableShift;
    if (off) clearAvailableWidth();
    refresh();
  }, [props.disableShift]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch5Cur = [props.disablePositioning];
    const _watch5Prev = _watch5Seen.current;
    _watch5Seen.current = _watch5Cur;
    if (_watch5Prev === null || _watch5Cur.every((_v, _i) => Object.is(_v, _watch5Prev[_i]))) return;
    const off = props.disablePositioning;
    if (off) {
      stopTracking();
      clearInlinePosition();
    } else if (open && !props.disabled) {
      startTracking();
    }
  }, [props.disablePositioning]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch6Cur = [props.strategy];
    const _watch6Prev = _watch6Seen.current;
    _watch6Seen.current = _watch6Cur;
    if (_watch6Prev === null || _watch6Cur.every((_v, _i) => Object.is(_v, _watch6Prev[_i]))) return;
    refresh();
  }, [props.strategy]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch7Cur = [props.matchWidth];
    const _watch7Prev = _watch7Seen.current;
    _watch7Seen.current = _watch7Cur;
    if (_watch7Prev === null || _watch7Cur.every((_v, _i) => Object.is(_v, _watch7Prev[_i]))) return;
    const on = props.matchWidth;
    if (!on && floatingNode.current) floatingNode.current.style.width = '';
    refresh();
  }, [props.matchWidth]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch8Cur = [props.arrow];
    const _watch8Prev = _watch8Seen.current;
    _watch8Seen.current = _watch8Cur;
    if (_watch8Prev === null || _watch8Cur.every((_v, _i) => Object.is(_v, _watch8Prev[_i]))) return;
    queueMicrotask(() => {
      arrowNode.current = arrowEl.current;
      refresh();
    });
  }, [props.arrow]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const _watch9Cur = [props.reference];
    const _watch9Prev = _watch9Seen.current;
    _watch9Seen.current = _watch9Cur;
    if (_watch9Prev === null || _watch9Cur.every((_v, _i) => Object.is(_v, _watch9Prev[_i]))) return;
    liveReference.current = props.reference;
    if (props.disabled) return;
    if (stopAutoUpdate.current) {
      startTracking();
    } else if (props.keepMounted && floatingNode.current) {
      position();
    }
  }, [props.reference]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!(open && !props.disableDismiss)) return;
    const _rozieHandler = ($event: KeyboardEvent) => {
      if ($event.key !== 'Escape') return;
      ((dismiss) as ((...args: any[]) => any))($event);
    };
    document.addEventListener('keydown', _rozieHandler);
    return () => document.removeEventListener('keydown', _rozieHandler);
  }, [dismiss, open, props.disableDismiss]);

  useOutsideClick(
    [anchorEl, floatingEl],
    dismissOutside,
    () => !!(open && !props.disableDismiss),
  );

  const _rozieExposeRef = useRef({ show, hide, toggle, reposition });
  _rozieExposeRef.current = { show, hide, toggle, reposition };
  useImperativeHandle(ref, () => ({ show: (...args: Parameters<typeof show>): ReturnType<typeof show> => flushSync(() => _rozieExposeRef.current.show(...args)), hide: (...args: Parameters<typeof hide>): ReturnType<typeof hide> => flushSync(() => _rozieExposeRef.current.hide(...args)), toggle: (...args: Parameters<typeof toggle>): ReturnType<typeof toggle> => flushSync(() => _rozieExposeRef.current.toggle(...args)), reposition: (...args: Parameters<typeof reposition>): ReturnType<typeof reposition> => flushSync(() => _rozieExposeRef.current.reposition(...args)) }), []);

  return (
    <>
    <div {...attrs} className={clsx("rozie-popover", (attrs.className as string | undefined))} data-rozie-s-c6cf02ea="">

      
      <div className={"rozie-popover-anchor"} ref={anchorEl} aria-haspopup={rozieAttr(anchorHaspopup())} aria-expanded={(props.trigger === 'click' ? !!open : undefined) ?? undefined} aria-controls={rozieAttr(props.trigger === 'click' && open ? panelId() : undefined)} aria-describedby={rozieAttr(isTooltip() && open ? panelId() : undefined)} onClick={($event) => { props.trigger === 'click' && onAnchorClick(); }} onPointerEnter={($event) => { props.trigger === 'hover' && onAnchorPointerEnter(); }} onPointerLeave={($event) => { props.trigger === 'hover' && onAnchorPointerLeave(); }} onFocus={($event) => { props.trigger === 'focus' && onAnchorFocus(); }} onBlur={($event) => { props.trigger === 'focus' && onAnchorBlur(); }} data-rozie-s-c6cf02ea="">
        {(props.renderAnchor ?? props.slots?.['anchor'])?.({ open, toggle, show, hide, panelId: panelId(), popupRole: anchorPopupRole() })}
      </div>

      
      {!!((open || props.keepMounted) && !props.disabled) && <div className={clsx("rozie-popover-floating", { "rozie-popover-floating--static": props.disablePositioning, "rozie-popover-floating--bare": props.bare, "rozie-popover-floating--hidden": !open })} ref={floatingEl} id={rozieAttr(panelId())} role={rozieAttr(floatingRole())} aria-modal={(floatingRole() === 'dialog' ? 'true' : undefined) ?? undefined} data-rozie-s-c6cf02ea="">
        {!!(props.arrow) && <div className={"rozie-popover-arrow"} ref={arrowEl} data-rozie-s-c6cf02ea="" />}
        {(typeof (props.children ?? props.slots?.['']) === 'function' ? ((props.children ?? props.slots?.['']) as Function)() : (props.children ?? props.slots?.['']))}
      </div>}

    </div>
    </>
  );
});
export default Popover;
