import { LitElement, css, html, nothing, render } from 'lit';
import { customElement, property, queryAssignedElements, state } from 'lit/decorators.js';
import { SignalWatcher } from '@lit-labs/preact-signals';
import { ContextConsumer, ContextProvider, createContext } from '@lit/context';

interface ReactivePortalHandle {
  update(scope: unknown): void;
  dispose(): void;
}

const __rozieCtx_rete_nodeType = createContext(Symbol.for("rozie:rete:nodeType"));

const __rozieCtx_rete_canvas = createContext(Symbol.for("rozie:rete:canvas"));

interface RozieBodySlotCtx {
  node: any;
  selected: any;
  emit: any;
}

@customElement('rozie-node-type')
export default class NodeType extends SignalWatcher(LitElement) {
  static styles = css`
:host{display:contents}
`;

  /**
   * The node TYPE id (required). Every graph node whose `type` matches renders this template and uses this type's `<Port>` schema. There is no id/x/y here — this is a render-by-type TEMPLATE, not an instance; instance identity and position live in the bound `graph` model.
   * @example
   * <rozie-node-type type="source"><rozie-port output="num" type="number"></rozie-port></rozie-node-type>
   */
  @property({ type: String, reflect: true }) type!: string;
  /**
   * Opt this node TYPE into corner-handle resizing (default OFF). When true, selecting a node of this type shows 4 corner drag handles (the React Flow <NodeResizer/> parity); dragging one persists an explicit node.width/node.height (a fixed box, D-07) that overrides auto-sizing for that node instance. A double-click on a handle resets the node back to auto-size.
   */
  @property({ type: Boolean, reflect: true }) resizable: boolean = false;
  /**
   * Fixed width (px) for EVERY node of this type — the design-consistency knob, so a node does not resize as its `#body` content changes. Unset (the default) auto-sizes to the body. A node instance's own `width` in the bound graph (what a `resizable` corner-drag persists) overrides this; `minWidth`/`maxWidth` clamp whichever wins. An explicit width also lowers the default 140px node floor, so a value below it renders as authored.
   * @example
   * <rozie-node-type type="task" .width=${240}><rozie-port output="out"></rozie-port></rozie-node-type>
   */
  @property({ type: Number, reflect: true }) width: number | null = null;
  /**
   * Fixed height (px) for EVERY node of this type. Unset (the default) auto-sizes to the body. Same precedence as `width`: a node instance's own `height` overrides it, and `minHeight`/`maxHeight` clamp the result.
   * @example
   * <rozie-node-type type="task" .height=${120}><rozie-port output="out"></rozie-port></rozie-node-type>
   */
  @property({ type: Number, reflect: true }) height: number | null = null;
  /**
   * Minimum width (px) for this type. Clamps the RENDERED box whatever its size came from — auto-sized body content, an authored `width`, or a resize gesture — and bounds how far a corner-drag may shrink it. Falls back to a small sane default (~40px) if resizable is true and this is unset, so a node can never be dragged to 0px.
   */
  @property({ type: Number, reflect: true, attribute: 'min-width' }) minWidth: number | null = null;
  /**
   * Minimum height (px) for this type. Clamps the RENDERED box whatever its size came from, and bounds how far a corner-drag may shrink it. Falls back to a small sane default (~40px) if resizable is true and this is unset, so a node can never be dragged to 0px.
   */
  @property({ type: Number, reflect: true, attribute: 'min-height' }) minHeight: number | null = null;
  /**
   * Maximum width (px) for this type. Clamps the RENDERED box whatever its size came from — auto-sized body content, an authored `width`, or a resize gesture — so body content can never stretch a node past it. Unset = unbounded.
   */
  @property({ type: Number, reflect: true, attribute: 'max-width' }) maxWidth: number | null = null;
  /**
   * Maximum height (px) for this type. Clamps the RENDERED box whatever its size came from, so body content can never stretch a node past it. Unset = unbounded.
   */
  @property({ type: Number, reflect: true, attribute: 'max-height' }) maxHeight: number | null = null;
private __rozieFirstUpdateDone = false;
private _portalContainers = new Set<HTMLElement>();
private portals = {
  body: (container: HTMLElement, scope: { node: unknown; selected: unknown; emit: unknown }): ReactivePortalHandle => {
    const tpl = this.body;
    if (typeof tpl !== 'function') return { update() {}, dispose() {} };
    // Spike 004: portal-scope attribute injection.
    container.setAttribute('data-rozie-portal-body', '372f9492');
    const renderScope = (s: { node: unknown; selected: unknown; emit: unknown }): void => {
      render(tpl(s), container);
    };
    renderScope(scope);
    this._portalContainers.add(container);
    return {
      update: (s: { node: unknown; selected: unknown; emit: unknown }): void => renderScope(s),
      dispose: (): void => {
        render(nothing, container);
        this._portalContainers.delete(container);
      },
    };
  },
};
private __rozieCtxProvider_rete_nodeType = new ContextProvider(this, { context: __rozieCtx_rete_nodeType, initialValue: ((__rozieCtxHost) => ({
  get type() {
    return __rozieCtxHost.type;
  },
  addPort: (side: any, key: any, portType: any, label: any, multiple: any, position: any) => {
    if (__rozieCtxHost.cv) __rozieCtxHost.cv.addTypePort(__rozieCtxHost.type, side, key, portType, label, multiple, position);
  }
}))(this) });
private __rozieCtxReady = false;
private __rozieCtxConsumer_rete_canvas = new ContextConsumer(this, { context: __rozieCtx_rete_canvas, subscribe: true });
private get canvas() { return this.__rozieCtxConsumer_rete_canvas.value; }

  @state() private _hasSlotBody = false;
  @queryAssignedElements({ slot: 'body', flatten: true }) private _slotBodyElements!: Element[];
  @property({ attribute: false }) body?: (scope: { node: any; selected: any; emit: any }) => unknown;
  @state() private _hasSlotDefault = false;
  @queryAssignedElements({ flatten: true }) private _slotDefaultElements!: Element[];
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
      const slotEl = this.shadowRoot?.querySelector('slot[name="body"]');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotBody = this._slotBodyElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }

    {
      const slotEl = this.shadowRoot?.querySelector('slot:not([name])');
      if (slotEl !== null && slotEl !== undefined) {
        const update = () => { this._hasSlotDefault = this._slotDefaultElements.length > 0; };
        slotEl.addEventListener('slotchange', update);
        // CR-05 fix: push cleanup so the listener is removed on disconnectedCallback.
        this._disconnectCleanups.push(() => slotEl.removeEventListener('slotchange', update));
        update();
      }
    }
  }

  connectedCallback(): void {
    // Phase 07.3.1 D-LIT-15 — pre-seed _hasSlot<X> from light DOM so first render isn't deadlocked.
    this._hasSlotBody = Array.from(this.children).some((el) => el.getAttribute('slot') === 'body');
    this._hasSlotDefault = Array.from(this.children).some((el) => !el.hasAttribute('slot') && (el.nodeType !== 3 || (el.textContent?.trim().length ?? 0) > 0));
    super.connectedCallback();
    if (this.hasUpdated && this._rozieTornDown) { this._rozieTornDown = false; this.firstUpdated(); }
  }

  firstUpdated(): void {
    this._rozieTornDown = false;
    if (!this.isConnected) { this._rozieTornDown = true; return; }

    this._armListeners();

    this.cv = this.canvas;
    this.bodyHandles = new Set();

    this._disconnectCleanups.push((() => {
      // sweep any body projections still live at teardown (the canvas normally disposes
      // each per node unmount, but a component-level unmount must clean any stragglers).
      if (this.bodyHandles) {
        for (const h of this.bodyHandles as any) {
          if (h && h.dispose) {
            try {
              h.dispose();
            } catch (e: any) {}
          }
        }
        this.bodyHandles.clear();
      }
      // Reset the idempotency latch: the registration this mount made is gone (unregisterType
      // below), so a REPLAYED mount (React StrictMode's dev double-invoke, a Lit disconnect /
      // reconnect) must register again. Without this the replay saw `registered === true`,
      // skipped registerType, and the type's #body portal was never projected.
      this.registered = false;
      if (this.cv) this.cv.unregisterType(this.type);
    }));

    // register this TYPE's spec INCLUDING the bodyRenderer callback. The canvas's
    // renderNode resolves typeReg[node.type].bodyRenderer for every graph node of this
    // type and projects the body into the engine host. On Lit the injected canvas may
    // still be undefined here (REQ-30 async context); the $onUpdate below performs the
    // registration once the value arrives.
    if (this.cv && !this.registered) {
      this.registered = true;
      this.cv.registerType(this.type, this.buildSpec());
    }
  }

  updated(changedProperties: Map<string, unknown>): void {
    if (this.__rozieCtxReady && (changedProperties.has('type'))) { this.__rozieCtxProvider_rete_nodeType.setValue(((__rozieCtxHost) => ({
      get type() {
        return __rozieCtxHost.type;
      },
      addPort: (side: any, key: any, portType: any, label: any, multiple: any, position: any) => {
        if (__rozieCtxHost.cv) __rozieCtxHost.cv.addTypePort(__rozieCtxHost.type, side, key, portType, label, multiple, position);
      }
    }))(this), true); }
    this.__rozieCtxReady = true;

    if (this.__rozieFirstUpdateDone && (changedProperties.has('type'))) { const __watchVal = (() => this.type)(); (() => {
      if (this.cv) this.cv.registerType(this.type, this.buildSpec());
    })(); }
    this.__rozieFirstUpdateDone = true;

    (() => {
      if (this.registered) return;
      const live = this.canvas;
      if (live == null) return;
      this.cv = live;
      this.registered = true;
      this.cv.registerType(this.type, this.buildSpec());
    })();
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
    });
  }

  render() {
    return html`

<slot name="body"></slot>

<div class="rozie-node-type-children" style="display:none" data-rozie-s-372f9492><slot></slot></div>
`;
  }

  // $inject is typed `unknown` (Phase 36 D-4: no rich type synthesis yet), which the
  // STRICT BUNDLED-LEAF tsc rejects on `.registerType(...)` (TS2339). The .rozie-native
  // fix is the null-let → `any` typeNeutralize idiom: alias the injected API through
  // a MODULE-SCOPE `let cv = null` (typeNeutralize types it `any`). Module-scope (not
  // hook-local) so the alias is in scope from the Solid teardown — which the Solid
  // emitter hoists into a sibling onCleanup() OUTSIDE the mount closure (the MapLibre
  // Source/Layer lesson). ZERO emitter change.
  cv: any = null;

  // The live $portals.body handle ({ dispose }) returned by the parent-invoked
  // bodyRenderer callback. Module-scope `any` so the teardown — which the Solid
  // emitter hoists into a sibling onCleanup() OUTSIDE the mount closure — can dispose
  // it. (A NodeType type-template projects ONE body root per graph node; the canvas
  // disposes per-node on node unmount, this is the last-projection handle.)
  //
  // PER-NODE FIX: a Set of INDEPENDENT handles — ONE PER GRAPH NODE of this type.
  // render-by-type calls bodyRenderer once per node a->b->c; the old single-handle
  // form disposed the PRIOR node's body on each call, leaving only the LAST node of
  // the type rendered (3 nodes, 1 body — the count-only-VR-masking bug). Each call now
  // mounts an INDEPENDENT handle and disposes NONE of its siblings; the canvas already
  // owns per-node disposal (entry.bodyHandle in nodeEntries, torn down on node unmount).
  // Module-scope `any` so the Solid-hoisted teardown can sweep any leftovers. This is
  // the controlled-graph analog of FlowCanvas's per-node $portals.node handle map.
  bodyHandles: any = null;

  // The body-mount closure. Mounts an INDEPENDENT body root PER graph node (the
  // canvas calls this once per node of the type), so every instance keeps its OWN
  // #body — it must NOT dispose any sibling's handle (the bug: a single shared
  // handle torn down on each call left only the LAST node rendered). Each returned
  // { dispose } is wrapped to deregister ITSELF from `bodyHandles` when the canvas
  // disposes that node's projection (entry.bodyHandle on node unmount / port-resync);
  // a leftover handle is swept by the component teardown in $onMount. Historically
  // this closure was DEFINED INSIDE $onMount as a bridge for a mount-scoped `portals`
  // local on React/Angular/Lit — quick 260829-gbs removed that bridge after quick
  // 260829-cd4 hoisted the portals closure to component scope on all six targets, so
  // `$portals.body` now resolves correctly from this top-level closure directly.
  mountBody = (host: any, scope: any) => {
  if (!host) return null;
  const s = scope || {};
  const h = this.portals.body(host, {
    node: s.node,
    selected: s.selected,
    emit: s.emit
  });
  if (!h) return null;
  this.bodyHandles.add(h);
  return {
    update: (next: any) => {
      if (h && h.update) {
        try {
          return h.update(next);
        } catch (e: any) {}
      }
    },
    dispose: () => {
      this.bodyHandles.delete(h);
      if (h && h.dispose) {
        try {
          h.dispose();
        } catch (e: any) {}
      }
    }
  };
};

  // idempotency flag so a reactive late-context registration (Lit async first
  // paint, REQ-30) and the $onMount registration never double-register the type.
  registered = false;

  // the canvas TYPE spec builder — shared by the $onMount register and the late-context
  // $onUpdate below. The bodyRenderer render-callback is invoked by the canvas's
  // renderNode (per graph node of this type) from the canvas's own render scope with
  // the engine `body` host div + the { node, selected, emit } scope; the NodeType then
  // mounts its OWN `body` portal slot INTO that host via $portals.body — reusing the
  // shipped reactive-portal machinery (6/6 green on the config-array `node` path). NO
  // framework DOM is relocated. Returns { dispose } so the canvas can tear the body
  // projection down on node unmount / port-resync.
  buildSpec = () => ({
  type: this.type,
  // RENDER-BY-TYPE callback: the canvas hands the engine body host + scope; delegate
  // to the top-level mountBody closure. Returns the { dispose } handle.
  bodyRenderer: (host: any, scope: any) => {
    // try/catch so a per-target portal-render hiccup (e.g. a Lit lit-html "cannot
    // find node" when re-rendering into an engine-owned host the area re-created)
    // can NEVER abort the canvas's renderNode loop — a thrown bodyRenderer would
    // propagate out of area.update/addNode and stop the whole graph from building.
    if (host) {
      try {
        return this.mountBody(host, scope);
      } catch (e: any) {}
    }
    return null;
  },
  // NodeResizer (D-14/D-17): carried into the canvas's typeReg registry so
  // renderNode/the resize gesture can read resizable/min/max for this type.
  resizable: this.resizable,
  // 260825-mip: the type-level authored box, read by renderNode's resolveNodeBox.
  width: this.width,
  height: this.height,
  minWidth: this.minWidth,
  minHeight: this.minHeight,
  maxWidth: this.maxWidth,
  maxHeight: this.maxHeight
});
}
