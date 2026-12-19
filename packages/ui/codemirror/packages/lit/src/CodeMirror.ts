import { LitElement, css, html, nothing, render } from 'lit';
import { customElement, property, query, queryAssignedElements, state } from 'lit/decorators.js';
import { SignalWatcher, effect, untracked } from '@lit-labs/preact-signals';
import { adoptDocumentStyles, createLitControllableProperty, injectGlobalStyles } from '@rozie/runtime-lit';
import { styleMap } from 'lit/directives/style-map.js';
import { EditorState, Compartment, EditorSelection, StateField, RangeSet } from '@codemirror/state';
// `gutter` is imported under an alias: the `gutter` SLOT (G5 wave 2) lowers into
// a same-scope local on targets that bind slots as locals (Svelte snippet prop
// `gutter`, etc.), so the bare CM6 `gutter` import would collide ("Identifier
// 'gutter' has already been declared"). Same discipline as `basicSetup as
// basicSetupBundle` below (a prop-vs-import collision). The `decoration` slot has
// no matching import name, so `Decoration` (capitalized, distinct) needs no alias.
import { EditorView, keymap, lineNumbers, showPanel, showTooltip, placeholder as placeholderExt, gutter as gutterExt, GutterMarker, Decoration, WidgetType } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
// Namespace import for the command functions exposed as verbs (undo/redo/
// selectAll). A NAMED `import { undo as undoCmd }` would put the export name
// `undo` in an ImportSpecifier's `imported` slot, and the Lit emitter's
// identifier-rewrite (exposed verb → `this.undo`) mis-rewrites that slot into a
// MemberExpression — a latent emitter limitation. The namespace form keeps the
// command names as MEMBER accesses (`cmCommands.undo`), which the rewrite leaves
// untouched, so the public verbs can be named `undo`/`redo`/`selectAll`.
import * as cmCommands from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
// Imported under an alias: the `basicSetup` PROP (G1) would otherwise collide
// with this binding on targets that lower props into same-scope locals (Svelte
// `let basicSetup`, Solid/React destructured `props.basicSetup`).
import { basicSetup as basicSetupBundle } from 'codemirror';

interface ReactivePortalHandle {
  update(scope: unknown): void;
  dispose(): void;
}

interface RoziePanelSlotCtx {
  view: any;
}

interface RozieTopPanelSlotCtx {
  view: any;
}

interface RozieTooltipSlotCtx {
  view: any;
  pos: any;
}

interface RozieGutterSlotCtx {
  line: any;
  view: any;
}

interface RozieDecorationSlotCtx {
  from: any;
  to: any;
  view: any;
}

@customElement('rozie-code-mirror')
export default class CodeMirror extends SignalWatcher(LitElement) {
  static styles = css`
:host{display:contents}
.rozie-codemirror[data-rozie-s-34cfda5a] {
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 4px;
  overflow: hidden;
  font-family: ui-monospace, SFMono-Regular, 'SF Mono', Consolas, 'Liberation Mono', Menlo, monospace;
}
.cm-mount[data-rozie-s-34cfda5a] {
  height: 100%;
  width: 100%;
}
.rozie-codemirror .cm-editor {
    height: 100%;
    font-size: 13px;
  }
.rozie-codemirror .cm-scroller {
    height: 100%;
  }
.rozie-codemirror .rozie-cm-panel {
    padding: 2px 8px;
    border-top: 1px solid rgba(0, 0, 0, 0.12);
    font-size: 12px;
  }
.rozie-codemirror .rozie-cm-panel-top {
    padding: 2px 8px;
    border-bottom: 1px solid rgba(0, 0, 0, 0.12);
    font-size: 12px;
  }
.rozie-codemirror .rozie-cm-tooltip {
    padding: 2px 6px;
    font-size: 11px;
    background: #1a1a1a;
    color: #fff;
    border-radius: 3px;
    white-space: nowrap;
  }
.rozie-codemirror .rozie-cm-gutter {
    min-width: 14px;
  }
.rozie-codemirror .rozie-cm-gutter-marker {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    font-size: 11px;
    line-height: 1;
  }
.rozie-codemirror .rozie-cm-decoration {
    display: inline-flex;
    align-items: center;
    vertical-align: text-bottom;
  }
`;

  /**
   * The two-way document text (`r-model:value`) — the editor's contents as a string. Typing in the editor writes the new text back through the model path (CodeMirror's `updateListener` extension); a consumer write reflects into the live document, echo-guarded so a programmatic set does not ping-pong. As the sole `model: true` prop this **is** the only change channel — there are no events.
   * @example
   * <rozie-code-mirror .value=${source} @value-change=${…} language="javascript" theme="dark"></rozie-code-mirror>
   */
  @property({ type: String, attribute: 'value' }) _value_attr: string = '';
  private _valueControllable = createLitControllableProperty<string>({ host: this, eventName: 'value-change', defaultValue: '', initialControlledValue: undefined });
  /**
   * Convenience language. `javascript` loads the bundled `@codemirror/lang-javascript`; any other value falls back to plain text (no syntax highlighting, no throw). Add other languages through `:extensions`. Runtime-updatable via a `langCompartment` reconfigure — switching the prop re-highlights without a remount.
   */
  @property({ type: String, reflect: true }) language: string = 'javascript';
  /**
   * Editor theme. The built-in strings `light` (the editor default — no theme) or `dark` (the bundled `@codemirror/theme-one-dark`), **or** a CodeMirror `Extension` / `Extension[]` passed straight through (G3) — drop in a theme package or an `EditorView.theme({…})`. A non-string theme is composed via the live `themeCompartment` so it reconfigures with no remount, same as the string forms.
   */
  @property({ type: Object }) theme: unknown = 'light';
  /**
   * Make the document read-only. Runtime-updatable via a `readOnlyCompartment` reconfigure (no remount).
   */
  @property({ type: Boolean, reflect: true, attribute: 'read-only' }) readOnly: boolean = false;
  /**
   * Editor height in pixels, applied to the wrapper's host box.
   */
  @property({ type: Number, reflect: true }) height: number = 240;
  /**
   * Placeholder text shown when the document is empty (the bundled `@codemirror/view` `placeholder` extension). An empty string means no placeholder. Runtime-updatable via a `placeholderCompartment` reconfigure.
   */
  @property({ type: String, reflect: true }) placeholder: string = '';
  /**
   * Consumer-extensible passthrough — an arbitrary `Extension[]` composed **last** so it wins CodeMirror's last-registered-wins facets. The CodeMirror 6 analog of an options bag: line-wrapping, autocomplete, linting, custom key-bindings, additional languages/themes — anything the curated props do not special-case. Runtime-reconfigurable via an `extensionsCompartment` (no remount when the array changes).
   */
  @property({ type: Array }) extensions: any[] = [];
  /**
   * When `true`, swap the thin manual baseline (line numbers + history + default/history keymaps) for CodeMirror 6's batteries-included `basicSetup` bundle — autocomplete, search, bracket matching, code folding, lint gutter, and richer keymaps. The curated props and consumer `:extensions` still compose **after** it, so they continue to win. Runtime-updatable via a `baselineCompartment` reconfigure — toggling it swaps the bundle live, no remount required.
   */
  @property({ type: Boolean, reflect: true, attribute: 'basic-setup' }) basicSetup: boolean = false;
  /**
   * The 1-based line numbers that each get a custom gutter marker rendered by the `gutter` reactive multi-instance portal slot (one portal handle per visible marker). Out-of-range lines are ignored. Runtime-updatable via a `gutterCompartment` reconfigure — changing the array re-marks the lines with no remount. Only meaningful when the `gutter` slot is filled.
   */
  @property({ type: Array, attribute: 'gutter-lines' }) gutterLines: any[] = [];
  /**
   * An array of `{ from, to? }` **0-based document offsets** that each get an inline widget rendered by the `decoration` reactive multi-instance portal slot (one portal handle per visible widget). A point widget is placed at `from`; `to` is passed through in scope for the consumer's awareness. Compute an offset from a line via `view.state.doc.line(n).from`. Runtime-updatable via a `decorationCompartment` reconfigure. Only meaningful when the `decoration` slot is filled.
   */
  @property({ type: Array }) decorations: any[] = [];
  /**
   * The page's CSP nonce, passed to CodeMirror's `EditorView.cspNonce` facet so the style element CodeMirror builds at runtime (its theme and base CSS) carries it. **Required under a strict Content Security Policy** (`style-src` without `'unsafe-inline'`): without a nonce the browser refuses that element and the editor is unstyled. Empty (the default) adds no nonce. Read once when the editor is created; changing it later has no effect.
   */
  @property({ type: String, attribute: 'csp-nonce' }) cspNonce: string = '';
  @query('[data-rozie-ref="hostEl"]') private _refHostEl!: HTMLElement;
private __rozieWatchInitial_0 = true;
private __rozieFirstUpdateDone = false;
private _portalContainers = new Set<HTMLElement>();
private portals = {
  panel: (container: HTMLElement, scope: { view: unknown }): (() => void) => {
    const tpl = this.panel;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-panel', '34cfda5a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  topPanel: (container: HTMLElement, scope: { view: unknown }): (() => void) => {
    const tpl = this.topPanel;
    if (typeof tpl !== 'function') return () => {};
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-topPanel', '34cfda5a');
    render(tpl(scope), container);
    this._portalContainers.add(container);
    return () => {
      render(nothing, container);
      this._portalContainers.delete(container);
    };
  },
  tooltip: (container: HTMLElement, scope: { view: unknown; pos: unknown }): ReactivePortalHandle => {
    const tpl = this.tooltip;
    if (typeof tpl !== 'function') return { update() {}, dispose() {} };
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-tooltip', '34cfda5a');
    const renderScope = (s: { view: unknown; pos: unknown }): void => {
      render(tpl(s), container);
    };
    renderScope(scope);
    this._portalContainers.add(container);
    return {
      update: (s: { view: unknown; pos: unknown }): void => renderScope(s),
      dispose: (): void => {
        render(nothing, container);
        this._portalContainers.delete(container);
      },
    };
  },
  gutter: (container: HTMLElement, scope: { line: unknown; view: unknown }): ReactivePortalHandle => {
    const tpl = this.gutter;
    if (typeof tpl !== 'function') return { update() {}, dispose() {} };
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-gutter', '34cfda5a');
    const renderScope = (s: { line: unknown; view: unknown }): void => {
      render(tpl(s), container);
    };
    renderScope(scope);
    this._portalContainers.add(container);
    return {
      update: (s: { line: unknown; view: unknown }): void => renderScope(s),
      dispose: (): void => {
        render(nothing, container);
        this._portalContainers.delete(container);
      },
    };
  },
  decoration: (container: HTMLElement, scope: { from: unknown; to: unknown; view: unknown }): ReactivePortalHandle => {
    const tpl = this.decoration;
    if (typeof tpl !== 'function') return { update() {}, dispose() {} };
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-decoration', '34cfda5a');
    const renderScope = (s: { from: unknown; to: unknown; view: unknown }): void => {
      render(tpl(s), container);
    };
    renderScope(scope);
    this._portalContainers.add(container);
    return {
      update: (s: { from: unknown; to: unknown; view: unknown }): void => renderScope(s),
      dispose: (): void => {
        render(nothing, container);
        this._portalContainers.delete(container);
      },
    };
  },
};

  @state() private _hasSlotPanel = false;
  @queryAssignedElements({ slot: 'panel', flatten: true }) private _slotPanelElements!: Element[];
  @property({ attribute: false }) panel?: (scope: { view: any }) => unknown;
  @state() private _hasSlotTopPanel = false;
  @queryAssignedElements({ slot: 'topPanel', flatten: true }) private _slotTopPanelElements!: Element[];
  @property({ attribute: false }) topPanel?: (scope: { view: any }) => unknown;
  @state() private _hasSlotTooltip = false;
  @queryAssignedElements({ slot: 'tooltip', flatten: true }) private _slotTooltipElements!: Element[];
  @property({ attribute: false }) tooltip?: (scope: { view: any; pos: any }) => unknown;
  @state() private _hasSlotGutter = false;
  @queryAssignedElements({ slot: 'gutter', flatten: true }) private _slotGutterElements!: Element[];
  @property({ attribute: false }) gutter?: (scope: { line: any; view: any }) => unknown;
  @state() private _hasSlotDecoration = false;
  @queryAssignedElements({ slot: 'decoration', flatten: true }) private _slotDecorationElements!: Element[];
  @property({ attribute: false }) decoration?: (scope: { from: any; to: any; view: any }) => unknown;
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
      const slotEl = this.shadowRoot?.querySelector('slot[name="panel"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotPanel = this._slotPanelElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="topPanel"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotTopPanel = this._slotTopPanelElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="tooltip"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotTooltip = this._slotTooltipElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="gutter"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotGutter = this._slotGutterElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot[name="decoration"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotDecoration = this._slotDecorationElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }
  }

  connectedCallback(): void {
    // Phase 07.3.1 D-LIT-15 — pre-seed _hasSlot<X> from light DOM so first render isn't deadlocked.
    this._hasSlotPanel = Array.from(this.children).some((el) => el.getAttribute('slot') === 'panel');
    this._hasSlotTopPanel = Array.from(this.children).some((el) => el.getAttribute('slot') === 'topPanel');
    this._hasSlotTooltip = Array.from(this.children).some((el) => el.getAttribute('slot') === 'tooltip');
    this._hasSlotGutter = Array.from(this.children).some((el) => el.getAttribute('slot') === 'gutter');
    this._hasSlotDecoration = Array.from(this.children).some((el) => el.getAttribute('slot') === 'decoration');
    super.connectedCallback();
    if (this.hasUpdated && this._rozieTornDown) { this._rozieTornDown = false; this.firstUpdated(); }
  }

  firstUpdated(): void {
    this._rozieTornDown = false;
    adoptDocumentStyles(this);

    if (!this.isConnected) { this._rozieTornDown = true; return; }

    this._armListeners();

    this._disconnectCleanups.push((() => this.view?.destroy()));

    this._disconnectCleanups.push(effect(() => { const __watchVal = (() => this.value)(); untracked(() => { if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } ((v: any) => this.writeDoc(v))(__watchVal); }); }));

    this.view = new EditorView({
      state: this.buildState(this.value),
      parent: this._refHostEl
    });
  }

  updated(changedProperties: Map<string, unknown>): void {
    if (this.__rozieFirstUpdateDone && (changedProperties.has('language'))) { const __watchVal = (() => this.language)(); (() => {
      this.scheduleReconfigure(this.langCompartment, this.langExt);
    })(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('theme'))) { const __watchVal = (() => this.theme)(); (() => {
      this.scheduleReconfigure(this.themeCompartment, this.themeExt);
    })(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('readOnly'))) { const __watchVal = (() => this.readOnly)(); (() => {
      this.scheduleReconfigure(this.readOnlyCompartment, () => EditorState.readOnly.of(this.readOnly));
    })(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('placeholder'))) { const __watchVal = (() => this.placeholder)(); (() => {
      this.scheduleReconfigure(this.placeholderCompartment, this.phExt);
    })(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('extensions'))) { const __watchVal = (() => this.extensions)(); (() => {
      this.scheduleReconfigure(this.extensionsCompartment, () => this.extensions);
    })(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('basicSetup'))) { const __watchVal = (() => this.basicSetup)(); (() => {
      this.scheduleReconfigure(this.baselineCompartment, this.baselineExt);
    })(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('gutterLines'))) { const __watchVal = (() => this.gutterLines)(); (() => {
      this.scheduleReconfigure(this.gutterCompartment, () => this.rebuildGutterExt());
    })(); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('decorations'))) { const __watchVal = (() => this.decorations)(); (() => {
      this.scheduleReconfigure(this.decorationCompartment, () => this.rebuildDecorationExt());
    })(); }
    this.__rozieFirstUpdateDone = true;
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    queueMicrotask(() => {
      if (this.isConnected || this._rozieTornDown) return;
      this._rozieTornDown = true;
      for (const container of this._portalContainers) render(nothing, container);
      this._portalContainers.clear();
      for (const fn of this._disconnectCleanups) fn();
      this._disconnectCleanups = [];
      this.__rozieWatchInitial_0 = true;
    });
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    super.attributeChangedCallback(name, old, value);
    if (name === 'value') this._valueControllable.notifyAttributeChange(value as unknown as string);
  }

  render() {
    return html`<div class="rozie-codemirror" style=${styleMap({ height: this.height + 'px' })} data-rozie-s-34cfda5a><div class="cm-mount" data-rozie-ref="hostEl" data-rozie-s-34cfda5a></div></div><slot name="panel"></slot><slot name="topPanel"></slot><slot name="tooltip"></slot><slot name="gutter"></slot><slot name="decoration"></slot>`;
  }

  view: any = null;

  // CodeMirror's updateListener fires on EVERY transaction, including our own
  // $watch-driven dispatch when the consumer changes `value`. Without a guard
  // the wrapper would emit its own dispatch back through the model path on
  // the next tick — a slow ping-pong loop that doesn't crash but eats RAFs.
  suppressEmit = false;

  // Compartments let us swap individual extensions at runtime via
  // `view.dispatch({ effects: compartment.reconfigure(newExt) })` without
  // rebuilding the entire EditorState. Each runtime-updatable prop gets one so
  // prop changes don't lose cursor/history/scroll position.
  baselineCompartment = new Compartment();

  langCompartment = new Compartment();

  themeCompartment = new Compartment();

  readOnlyCompartment = new Compartment();

  placeholderCompartment = new Compartment();

  extensionsCompartment = new Compartment();

  panelCompartment = new Compartment();

  // topPanel is the top-docked sibling of `panel` — a SECOND mount-once portal
  // slot (G5 wave 1) wired through the same `showPanel` facet with `top: true`.
  topPanelCompartment = new Compartment();

  // gutter / decoration are the REACTIVE MULTI-INSTANCE portal slots (G5 wave 2) —
  // one portal handle per visible marker/widget (the TipTap nodeView template).
  // Each owns a compartment so its driving prop (`gutterLines` / `decorations`)
  // reconfigures the marked lines / decorated ranges LIVE with no remount, like
  // every other runtime-updatable prop. The GutterMarker/WidgetType classes that
  // capture $portals.gutter / $portals.decoration are declared inline inside the
  // top-level makeGutterExt/makeDecorationExt factories below — no mount-scope
  // bridge needed; these compartments are filled directly from those factories.
  gutterCompartment = new Compartment();

  decorationCompartment = new Compartment();

  // tooltip is CodeMirror's FIRST REACTIVE portal slot (G5 wave 1) — a
  // cursor-anchored tooltip via the `showTooltip` facet. Driven by a StateField
  // (`tooltipField`, a top-level factory) so it tracks the caret; the reactive
  // portal handle re-renders the consumer fragment IN PLACE on caret move rather
  // than remounting it each keystroke. NO compartment — a StateField is the
  // idiomatic showTooltip source and there is no runtime prop to reconfigure it
  // against (slot presence is decided once at mount).
  // language is a convenience prop mapping to the ONE bundled language
  // (@codemirror/lang-javascript). Any other value → [] (plain text, no syntax
  // highlighting); consumers add other languages via :extensions (D-03). This
  // FIXES the prior declared-but-ignored bug where buildState hard-coded
  // javascript() regardless of $props.language.
  langExt = (): any => this.language === 'javascript' ? javascript() : [];

  // theme resolution (G3): the two built-in strings map to oneDark / [];
  // anything else is treated as a CM Extension (or Extension[]) and passed
  // straight through the themeCompartment. The $watch(theme) reconfigure below
  // covers extension themes live, identical to the string forms.
  themeExt = (): any => {
  const t = this.theme;
  if (t === 'dark') return oneDark;
  if (t === 'light' || t === '' || t == null) return [];
  // t is a CM Extension / Extension[] passthrough by this branch (the widened
  // `theme` prop accepts a string OR an Extension). The strict-tsc leaves get a
  // codegen return-type aid (`themeExt(): any`) so `Compartment.of`/`reconfigure`
  // accept it; the type-neutral targets strip types entirely.
  return t;
};

  // placeholder ext only when a non-empty placeholder string is supplied.
  phExt = (): any => this.placeholder ? placeholderExt(this.placeholder) : [];

  // baseline keymap/gutter set (G1). When `basicSetup` is on, use CM6's
  // `basicSetup` bundle (autocomplete, search, bracket matching, code folding,
  // lint gutter, richer keymaps — it ALREADY includes line numbers + history, so
  // the manual trio would double those up). When off, keep the exact thin
  // baseline the wrapper shipped before G1 (line numbers + history + default/
  // history keymaps) → existing consumers stay byte-stable. Composed through
  // `baselineCompartment` (see below) so the `$watch(basicSetup)` reconfigure
  // can swap the bundle live.
  baselineExt = () => this.basicSetup ? [basicSetupBundle] : [lineNumbers(), history(), keymap.of([...defaultKeymap, ...historyKeymap])];

  // buildState + the panel/tooltip/gutter/decoration slot wiring are top-level
  // now that quick 260829-cd4 hoists the portals closure to component scope on
  // all six targets; $portals.panel / $portals.topPanel / $portals.tooltip /
  // $portals.gutter / $portals.decoration all resolve directly with no
  // mount-scope bridge. buildState is only ever called from $onMount below, but
  // nothing about it is mount-exclusive — it is a plain factory function.
  // FullCalendar's opts.*Content callbacks are a DIFFERENT case: they stay in
  // mount scope because `opts` is the engine's construction argument, not
  // because of $portals.
  // One `panel` portal slot — mounted through CM6's `showPanel` facet. The
  // Panel's `dom` is the portal host node; $portals.panel(dom, scope) mounts the
  // consumer's framework-native fragment on Panel.mount() and the returned
  // dispose runs in Panel.destroy(). Empty extension ([]) when the consumer
  // doesn't fill the slot.
  // NOTE: the Panel's mount/destroy are ARROW-FUNCTION properties (not object
  // `mount() {}` methods) and the panel host element + view are captured in
  // plain `const`s. The object-method form gives each method its own `this`
  // scope, and the Lit emitter's component-field rewrite walks INTO that method
  // body and rewrites a closure-captured `view` reference to `this.view`
  // (TS2339 "Property 'view' does not exist on type 'Panel'"). Arrow-function
  // properties share the enclosing lexical scope, so the captured `panelView`
  // const resolves correctly on every target. CM6 calls `panel.mount()` /
  // `panel.destroy()` either way.
  panelExt = () => {
  if (!(this.panel !== undefined)) return [];
  return showPanel.of((panelView: any) => {
    const dom = document.createElement('div');
    dom.className = 'rozie-cm-panel';
    const scope = {
      view: panelView
    };
    let dispose: any = null;
    return {
      dom,
      top: false,
      mount: () => {
        dispose = this.portals.panel(dom, scope);
      },
      destroy: () => {
        dispose?.();
        dispose = null;
      }
    };
  });
};

  // topPanel — the TOP-docked mount-once sibling of `panel` (G5 wave 1). Same
  // `showPanel` facet, same arrow-function-property mount/destroy form (NOT
  // object-method `mount() {}` — the Lit field-rewrite caveat documented on
  // panelExt above applies identically), differing ONLY in `top: true` and the
  // `.rozie-cm-panel-top` host class. Empty ([]) when the slot is unfilled.
  topPanelExt = () => {
  if (!(this.topPanel !== undefined)) return [];
  return showPanel.of((panelView: any) => {
    const dom = document.createElement('div');
    dom.className = 'rozie-cm-panel-top';
    const scope = {
      view: panelView
    };
    let dispose: any = null;
    return {
      dom,
      top: true,
      mount: () => {
        dispose = this.portals.topPanel(dom, scope);
      },
      destroy: () => {
        dispose?.();
        dispose = null;
      }
    };
  });
};

  // tooltip — CodeMirror's FIRST REACTIVE portal slot (G5 wave 1). A
  // cursor-anchored tooltip provided through the `showTooltip` facet via a
  // StateField that yields ONE Tooltip at the main selection head whenever the
  // `tooltip` slot is filled.
  //
  // UPDATE-IN-PLACE reconciliation (verified against the installed
  // @codemirror/view@6.43 tooltip source, TooltipViewManager.update): CM reuses
  // an existing TooltipView — calling TooltipView.update(viewUpdate) instead of
  // destroy+create — when the new Tooltip's `create` is REFERENCE-EQUAL to the
  // old one's (`other.create == tip.create`); and when the whole showTooltip
  // facet INPUT is unchanged it skips matching entirely and calls update() on
  // every live view. We satisfy BOTH by holding ONE module-stable Tooltip object
  // (`stableTooltip`, stable `create`) and returning that SAME object from the
  // field's `update` while the head only moved. So the consumer fragment mounts
  // ONCE (TooltipView.mount → $portals.tooltip → reactive {update,dispose}) and
  // every caret move flows through TooltipView.update → handle.update(scope) —
  // re-rendering the fragment IN PLACE, never remounting it.
  tooltipField = () => {
  if (!(this.tooltip !== undefined)) return [];
  // The reactive portal handle for the SINGLE live tooltip view. Hoisted to
  // the field's closure so create()/update()/destroy() share it across the
  // tooltip's lifetime.
  let handle: any = null;
  // Stable Tooltip object — its `create` reference never changes, so CM
  // reuses the TooltipView across caret moves (update-in-place, no remount).
  // NOTE: `create` is an ARROW-FUNCTION property and its param is named
  // `tipView` (NOT `view`) — both for the SAME Lit reason documented on
  // panelExt: an object-method `create(view) {}` would get its own `this`,
  // and the Lit emitter's component-field rewrite walks into the body and
  // rewrites a `view`-named token (matching the top-level `let view`) to
  // `this.view`. An arrow property shares the enclosing scope, and the
  // non-colliding param name keeps the caret-view reference correct on every
  // target. CM calls `tooltip.create(view)` either way.
  const stableTooltip = {
    pos: 0,
    above: true,
    create: (tipView: any) => {
      const dom = document.createElement('div');
      dom.className = 'rozie-cm-tooltip';
      return {
        dom,
        mount: () => {
          handle = this.portals.tooltip(dom, {
            view: tipView,
            pos: tipView.state.selection.main.head
          });
        },
        // Reactive in-place update — fired by CM on every ViewUpdate while the
        // tooltip view is reused. Re-renders the consumer fragment with the
        // fresh caret position; the fragment is NOT remounted (REQ — verified
        // empirically via the demo's mount/update counters).
        update: (u: any) => {
          handle?.update({
            view: u.view,
            pos: u.state.selection.main.head
          });
        },
        destroy: () => {
          handle?.dispose();
          handle = null;
        }
      };
    }
  };
  // NOTE: the StateField.update callback's first param is named `cur` (NOT the
  // idiomatic `value`): a `value` model prop makes the React emitter rewrite a
  // local `value` binding into the prop-state ref (`_valueRef.current`) — it
  // walks into this callback and corrupts the field's accumulator
  // (TS2339 "Property 'pos' does not exist on type 'string'"). Same collision
  // class as the setValue→replaceValue $expose rename (ROZ524). `cur` is
  // collision-free across all 6 targets.
  return StateField.define({
    create: (state: any) => ({
      ...stableTooltip,
      pos: state.selection.main.head
    }),
    update: (cur: any, tr: any) => {
      // Keep the SAME stable `create`; only the head moves. Reuse the existing
      // object when the head is unchanged so the facet input is identity-stable.
      const head = tr.state.selection.main.head;
      if (cur && cur.pos === head) return cur;
      return {
        ...stableTooltip,
        pos: head
      };
    },
    provide: (f: any) => showTooltip.from(f)
  });
};

  // gutter — a custom-gutter REACTIVE MULTI-INSTANCE portal slot (G5 wave 2).
  // Each line in `gutterLines` gets a `RozieGutterMarker` whose `toDOM` mounts
  // the consumer fragment via $portals.gutter(dom, scope) — ONE live portal
  // handle PER VISIBLE marker (CM calls toDOM when the line scrolls into view and
  // destroy() when it scrolls out; the reactive handle disposes cleanly). This is
  // the TipTap nodeView multi-instance template: the GutterMarker class captures
  // $portals.gutter and is therefore defined inside this top-level factory.
  //
  // The GutterMarker subclass is declared inline (GutterMarker REQUIRES
  // subclassing), but its per-marker state (`line`, the live portal handle) lives
  // in CLOSURE — `makeGutterMarker(line)` captures them — NOT in `this` fields.
  // This is deliberate for the strict-tsc bundled leaves (react/solid/lit): ES
  // class fields assigned only in the constructor (`this.line = …`) without a
  // declaration trip TS2339 under those leaves' strict tsc, and the emitter passes
  // the class through verbatim (a class-field type aid is an emitter concern, OUT
  // OF SCOPE). Closure capture has zero `this`-field surface, so it typechecks
  // cleanly across all six. The overriding CM methods (toDOM/destroy) cannot carry
  // the TS-only `override` keyword — the `<script>` is plain JS (no `lang="ts"`),
  // so `override` is unparseable — so the three bundled leaves relax
  // `noImplicitOverride` in their tsconfig (the Lit leaf already did; react/solid
  // now match). The `view` param is named `mView` — the Lit field-rewrite walks
  // into a method body and rewrites a bare `view` token (matching the top-level
  // `let view`) to `this.view`; `mView` is collision-free. (The panelExt lesson.)
  makeGutterExt = (gv: any) => {
  if (!(this.gutter !== undefined)) return [];
  const makeGutterMarker = (line: any) => {
    let handle: any = null;
    return new class extends GutterMarker {
      toDOM(mView: any) {
        const dom = document.createElement('div');
        dom.className = 'rozie-cm-gutter-marker';
        handle = gv(dom, {
          line,
          view: mView
        });
        return dom;
      }
      destroy() {
        handle?.dispose();
        handle = null;
      }
    }();
  };
  // Recompute the marker RangeSet from `gutterLines` against the live doc —
  // one marker at the START of each in-range line. RangeSet.of REQUIRES the
  // ranges sorted by `from`, so sort the resolved positions.
  const buildMarkers = (mView: any): any => {
    const doc = mView.state.doc;
    const ranges = [];
    for (const n of this.gutterLines as any) {
      if (typeof n !== 'number' || n < 1 || n > doc.lines) continue;
      ranges.push(makeGutterMarker(n).range(doc.line(n).from));
    }
    ranges.sort((a: any, b: any) => a.from - b.from);
    return RangeSet.of(ranges);
  };
  return gutterExt({
    class: 'rozie-cm-gutter',
    markers: (mView: any) => buildMarkers(mView)
  });
};

  // decoration — an inline-widget REACTIVE MULTI-INSTANCE portal slot (G5 wave
  // 2). Each `{ from, to? }` in `decorations` gets a `RozieWidget` whose `toDOM`
  // mounts the consumer fragment via $portals.decoration(dom, scope) — ONE live
  // portal handle PER VISIBLE widget. The decoration set is provided through a
  // compartment-wrapped facet so the `decorations` prop reconfigures it live.
  // The WidgetType class captures $portals.decoration and is declared inline
  // (WidgetType REQUIRES subclassing); it needs no mount-scope bridge —
  // $portals.decoration resolves directly from this top-level factory.
  makeDecorationExt = (dv: any) => {
  // Unfilled slot → EMPTY EXTENSION (`[]`), NOT `Decoration.none`. The latter
  // is a DecorationSet (a RangeSet), which is NOT a valid Extension; placing it
  // in the extensions array (via `decorationCompartment.of(...)`) makes
  // EditorState.create throw at runtime — the editor never mounts. Only the
  // browser surfaces this (CM's facet types are loose, so build/typecheck pass).
  if (!(this.decoration !== undefined)) return [];
  // The WidgetType subclass is declared inline (WidgetType REQUIRES subclassing)
  // but its per-widget state (`from`/`to`, the live portal handle) lives in
  // CLOSURE — `makeWidget(from, to)` captures them — NOT in `this` fields, for
  // the same strict-tsc-bundled-leaf reason as the gutter marker (undeclared
  // `this` fields trip TS2339; the overriding methods can't carry the TS-only
  // `override` keyword from plain-JS `<script>`, so the bundled leaves relax
  // `noImplicitOverride`). No `eq` override is needed: the decoration set is
  // rebuilt from the prop on every reconfigure, so default reference-`eq`
  // (always "different") correctly remounts each widget instead of reusing stale
  // DOM. The `view` param is `dView` (the Lit field-rewrite lesson).
  const makeWidget = (from: any, to: any) => {
    let handle: any = null;
    return new class extends WidgetType {
      toDOM(dView: any) {
        const dom = document.createElement('span');
        dom.className = 'rozie-cm-decoration';
        handle = dv(dom, {
          from,
          to,
          view: dView
        });
        return dom;
      }
      destroy() {
        handle?.dispose();
        handle = null;
      }
      // Inline widgets must not be considered editable content.
      ignoreEvent() {
        return false;
      }
    }();
  };
  // Build the DecorationSet from `decorations` against the live doc. Each entry
  // is a point widget at `from` (side: 1 — after the position); out-of-range
  // offsets are clamped to the doc length and skipped if `from` is invalid.
  // Decoration.set REQUIRES the ranges sorted by `from`.
  const buildSet = (state: any) => {
    const len = state.doc.length;
    const ranges = [];
    for (const d of this.decorations as any) {
      if (!d || typeof d.from !== 'number') continue;
      const from = Math.max(0, Math.min(d.from, len));
      const to = typeof d.to === 'number' ? Math.max(0, Math.min(d.to, len)) : from;
      ranges.push(Decoration.widget({
        widget: makeWidget(from, to),
        side: 1
      }).range(from));
    }
    ranges.sort((a: any, b: any) => a.from - b.from);
    return Decoration.set(ranges);
  };
  // A StateField yields the DecorationSet and provides it to EditorView.
  // decorations. The set is rebuilt on every prop-driven reconfigure (the
  // $watch dispatches decorationCompartment.reconfigure(makeDecorationExt(…))),
  // and tracked across local doc edits via mapping so widget positions follow.
  return StateField.define({
    create: (state: any) => buildSet(state),
    update: (deco: any, tr: any) => tr.docChanged ? deco.map(tr.changes) : deco,
    provide: (f: any) => EditorView.decorations.from(f)
  });
};

  // Rebuild the gutter/decoration extension from the current $portals helper —
  // called directly by both buildState (mount) and the gutterLines/decorations
  // $watch reconfigures (below); $portals.gutter/$portals.decoration resolve here
  // with no bridge required now that quick 260829-cd4 hoists the portals closure
  // to component scope on all six targets.
  rebuildGutterExt = () => this.makeGutterExt(this.portals.gutter);

  rebuildDecorationExt = () => this.makeDecorationExt(this.portals.decoration);

  buildState = (doc: any) => EditorState.create({
  doc,
  extensions: [this.baselineCompartment.of(this.baselineExt()), this.langCompartment.of(this.langExt()), this.themeCompartment.of(this.themeExt()), this.readOnlyCompartment.of(EditorState.readOnly.of(this.readOnly)), this.placeholderCompartment.of(this.phExt()), this.panelCompartment.of(this.panelExt()), this.topPanelCompartment.of(this.topPanelExt()),
  // gutter / decoration — the REACTIVE MULTI-INSTANCE portal slots (G5 wave
  // 2). Each lives in a compartment so its driving prop (gutterLines /
  // decorations) reconfigures live; rebuildGutterExt/rebuildDecorationExt
  // read $portals.gutter/$portals.decoration directly (top-level, no bridge).
  this.gutterCompartment.of(this.rebuildGutterExt()), this.decorationCompartment.of(this.rebuildDecorationExt()),
  // tooltipField() returns a StateField extension (or [] when the slot is
  // unfilled); no compartment — it is a one-shot mount-time decision.
  this.tooltipField(),
  // CSP nonce for style-mod's runtime style element (D-9). Mount-time only: the facet is read
  // when the view mounts its styles. Before the consumer extensions so a prop wins.
  this.cspNonce ? EditorView.cspNonce.of(this.cspNonce) : [], EditorView.updateListener.of((update: any) => {
    if (!update.docChanged) return;
    if (this.suppressEmit) return;
    // Push the new doc out through the model:true emit path. Consumers
    // bound via `r-model:value="$data.x"` receive the change.
    this._valueControllable.write(update.state.doc.toString());
  }),
  // Consumer extensions LAST so they win CM6's last-registered-wins facets.
  this.extensionsCompartment.of(this.extensions)]
});

  // Shared suppress-echo write helper. Both the $watch(value) consumer-driven
  // reflect AND the $expose setValue verb route through this so a programmatic
  // or prop-driven set doesn't ping-pong back through the model path. When the
  // editor itself was the source of the change, the doc already matches `v`, so
  // dispatching another transaction would mint a duplicate undo-history entry
  // for no UI change.
  writeDoc = (v: any) => {
  if (!this.view) return;
  const current = this.view.state.doc.toString();
  const next = v ?? '';
  if (current === next) return;
  this.suppressEmit = true;
  try {
    this.view.dispatch({
      changes: {
        from: 0,
        to: current.length,
        insert: next
      }
    });
  } finally {
    this.suppressEmit = false;
  }
};

  // Consumer-driven value writes: reflect into the live editor (echo-guarded).
  // RE-ENTRANCY-SAFE compartment reconfigures (UAT 2026-08-10). On Vue the prop
  // $watches compile to PRE-flush watchers, and a portal-slot fill mounting
  // inside a CM update runs a nested render() that flushes any still-pending
  // sibling watcher SYNCHRONOUSLY — dispatching into the SAME EditorView
  // mid-update throws "Calls to EditorView.update are not allowed while an
  // update is in progress". Observed live: one toggle changing BOTH gutterLines
  // and decorations — the gutter reconfigure's marker toDOM portal-mounts its
  // fill, the nested render flushes the decorations watcher, boom. So every
  // reconfigure goes through this microtask-deferred batcher: same-tick prop
  // changes coalesce into ONE dispatch (deduped per compartment, extension
  // thunks re-read $props at flush so the LATEST values win), and the microtask
  // runs after the whole current task — outside any in-progress CM update, still
  // before paint on every target. The `value` writeDoc path above deliberately
  // stays synchronous: doc writes are echo-guarded by the sync-scoped
  // suppressEmit window, which a deferral would break.
  pendingReconfigures: any = null;

  scheduleReconfigure = (compartment: any, buildExt: any) => {
  if (!this.view) return;
  if (!this.pendingReconfigures) {
    this.pendingReconfigures = new Map();
    queueMicrotask(() => {
      const batch = this.pendingReconfigures;
      this.pendingReconfigures = null;
      if (!this.view || !batch) return;
      const effects = [];
      for (const entry of batch as any) effects.push(entry[0].reconfigure(entry[1]()));
      this.view.dispatch({
        effects
      });
    });
  }
  this.pendingReconfigures.set(compartment, buildExt);
};

  // Imperative handle (Phase 21 $expose). The 12 editor verbs a consumer can't
  // drive through props alone — exposed uniformly to all 6 targets. Each guards
  // the pre-mount/destroyed `view = null`. Collision-clear: none of the names
  // collide with the props (value/language/theme/readOnly/height/placeholder/
  // extensions/basicSetup/gutterLines/decorations) and there are no events (D-08).
  //
  // undo/redo/selectAll are the basic editor-command verbs a toolbar needs (history
  // ships with basicSetup / the bundled `history()` extension); the @codemirror/
  // commands functions are reached via the `cmCommands` namespace import so the
  // public verb names don't self-shadow the imports. scrollToPos reveals a document
  // position — it is NOT named `scrollIntoView`/`scrollTo` (both inherited
  // HTMLElement methods → would shadow on the Lit leaf, the embla scrollTo lesson).
  getView() {
    return this.view;
  }

  focus() {
    this.view?.focus();
  }

  getValue() {
    return this.view ? this.view.state.doc.toString() : '';
  }

  // replaceValue routes through the SAME suppress-echo guard as $watch(value).
  // NOTE: named `replaceValue` (not `setValue`) — a `value` model prop makes
  // React auto-generate a `setValue` state setter, so a `setValue` $expose verb
  // collides on the React target (ROZ524: "already declared" + recursive rewrite).
  // Renamed to preserve the value-setter semantics collision-free across all 6
  // targets. (Deviation from the locked D-06 name `setValue`.)
  replaceValue(v: any) {
    this.writeDoc(v);
  }

  dispatch(tr: any) {
    this.view?.dispatch(tr);
  }

  insertText(text: any) {
    if (!this.view) return;
    const {
      from,
      to
    } = this.view.state.selection.main;
    this.view.dispatch({
      changes: {
        from,
        to,
        insert: text
      },
      userEvent: 'input.type'
    });
  }

  getSelection() {
    return this.view ? this.view.state.selection.main : null;
  }

  setSelection(range: any) {
    if (!this.view) return;
    const sel = typeof range === 'number' ? EditorSelection.single(range) : EditorSelection.single(range.anchor, range.head);
    this.view.dispatch({
      selection: sel
    });
  }

  undo() {
    if (this.view) cmCommands.undo(this.view);
  }

  redo() {
    if (this.view) cmCommands.redo(this.view);
  }

  selectAll() {
    if (this.view) cmCommands.selectAll(this.view);
  }

  // Reveal a document position (jump-to-line, scroll-to-match/error). setSelection
  // moves the caret but does not guarantee scroll; this dispatches the scroll
  // effect. opts default centers the position vertically.
  scrollToPos(pos: any, opts: any) {
    if (!this.view) return;
    this.view.dispatch({
      effects: EditorView.scrollIntoView(pos, opts ?? {
        y: 'center'
      })
    });
  }

  get value(): string { return this._valueControllable.read(); }
  set value(v: string) { this._valueControllable.notifyPropertyWrite(v); }
}

injectGlobalStyles('rozie-code-mirror-2ae4b7f1-global', `
.rozie-codemirror .cm-editor {
    height: 100%;
    font-size: 13px;
  }
.rozie-codemirror .cm-scroller {
    height: 100%;
  }
.rozie-codemirror .rozie-cm-panel {
    padding: 2px 8px;
    border-top: 1px solid rgba(0, 0, 0, 0.12);
    font-size: 12px;
  }
.rozie-codemirror .rozie-cm-panel-top {
    padding: 2px 8px;
    border-bottom: 1px solid rgba(0, 0, 0, 0.12);
    font-size: 12px;
  }
.rozie-codemirror .rozie-cm-tooltip {
    padding: 2px 6px;
    font-size: 11px;
    background: #1a1a1a;
    color: #fff;
    border-radius: 3px;
    white-space: nowrap;
  }
.rozie-codemirror .rozie-cm-gutter {
    min-width: 14px;
  }
.rozie-codemirror .rozie-cm-gutter-marker {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    font-size: 11px;
    line-height: 1;
  }
.rozie-codemirror .rozie-cm-decoration {
    display: inline-flex;
    align-items: center;
    vertical-align: text-bottom;
  }
`);
