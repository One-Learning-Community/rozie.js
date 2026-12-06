import { LitElement, css, html } from 'lit';
import { customElement, property, queryAssignedElements, state } from 'lit/decorators.js';
import { SignalWatcher, effect, signal, untracked } from '@lit-labs/preact-signals';
import { ContextConsumer, ContextProvider, createContext } from '@lit/context';

// Typed public surface: `spec` is maplibre-gl's own `SourceSpecification`. Nothing is
// exported from here (the family types live in MapLibre.rozie, whose barrel carries
// them), so the six leaf barrels cannot hit a duplicate-export collision.
import type { SourceSpecification } from 'maplibre-gl';

const __rozieCtx_maplibre_source = createContext(Symbol.for("rozie:maplibre:source"));

const __rozieCtx_maplibre_sources = createContext(Symbol.for("rozie:maplibre:sources"));

@customElement('rozie-source')
export default class Source extends SignalWatcher(LitElement) {
  static styles = css`
:host{display:contents}
`;

  /**
   * The MapLibre source id (required). A `LayerSpecification.source` references this string, and nested `<Layer>` children auto-bind to it. Exposed to children as a live getter so it stays reactive. Changing it unregisters the old id (the old source and its layers are removed) and registers the new one.
   * @example
   * <rozie-source id="pts" .spec=${geojson}><rozie-layer id="circles" type="circle"></rozie-layer></rozie-source>
   */
  @property({ type: String, reflect: true }) id!: string;
  /**
   * The `SourceSpecification` (geojson / vector / raster / …). Registered into the parent `<MapLibre>` on mount and reconciled once the style has loaded: a GeoJSON `data` change calls `setData` (only when the `data` reference changes — replace the object, do not mutate it); any other change (vector `tiles` / `maxzoom`, a GeoJSON `cluster` option, ...) removes the source and its dependent layers and re-adds them. A `spec` that is still `undefined` (not loaded yet) is skipped until it arrives.
   */
  @property({ type: Object }) spec?: SourceSpecification;
private __rozieWatchVer_0 = -1;
private __rozieWatchPrev_0: unknown;
private __rozieWatchInitial_0 = true;
private __rozieFirstUpdateDone = false;
private __rozieCtxVer = signal(0);
private __rozieCtxProvider_maplibre_source = new ContextProvider(this, { context: __rozieCtx_maplibre_source, initialValue: ((__rozieCtxHost) => ({
  get id() {
    return __rozieCtxHost.id;
  }
}))(this) });
private __rozieCtxReady = false;
private __rozieCtxConsumer_maplibre_sources = new ContextConsumer(this, { context: __rozieCtx_maplibre_sources, subscribe: true, callback: () => { untracked(() => { this.__rozieCtxVer.value += 1; }); } });
private get sources() { return this.__rozieCtxConsumer_maplibre_sources.value; }

  @state() private _hasSlotDefault = false;
  @queryAssignedElements({ flatten: true }) private _slotDefaultElements!: Element[];

  private _disconnectCleanups: Array<() => void> = [];
  // Re-parenting guard: set true once the deferred teardown has actually
  // run (a genuine un-mount), so a subsequent reconnect knows to re-arm.
  private _rozieTornDown = false;

  private _armListeners(): void {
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
    this._hasSlotDefault = Array.from(this.children).some((el) => !el.hasAttribute('slot') && (el.nodeType !== 3 || (el.textContent?.trim().length ?? 0) > 0));
    super.connectedCallback();
    if (this.hasUpdated && this._rozieTornDown) { this._rozieTornDown = false; this.firstUpdated(); }
  }

  firstUpdated(): void {
    this._rozieTornDown = false;
    if (!this.isConnected) { this._rozieTornDown = true; return; }

    this._armListeners();

    this.reg = this.sources;

    this._disconnectCleanups.push((() => {
      if (this.reg && this.registeredId != null) this.reg.unregister(this.registeredId);
      this.registeredId = null;
    }));

    this._disconnectCleanups.push(effect(() => { const __ctxVer = this.__rozieCtxVer.value; const __watchVal = (() => this.sources)(); untracked(() => { const __ctxOnly = this.__rozieWatchVer_0 !== -1 && __ctxVer !== this.__rozieWatchVer_0; this.__rozieWatchVer_0 = __ctxVer; const __prevVal = this.__rozieWatchPrev_0; this.__rozieWatchPrev_0 = __watchVal; if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } if (__ctxOnly && Object.is(__prevVal, __watchVal)) return; ((live: any) => {
      if (this.didRegister || live == null) return;
      this.reg = live;
      this.didRegister = true;
      this.registeredId = this.id;
      this.reg.register(this.id, {
        id: this.id,
        spec: this.spec
      });
    })(__watchVal); }); }));

    // register this source's spec into the parent registry; the parent's
    // applyLayers() reconcile (style-load gated) picks it up via its registry watch.
    // On Lit the injected sources registry may still be undefined here (async
    // context, REQ-30) — the $onUpdate below registers once it resolves.
    if (this.reg && !this.didRegister) {
      this.didRegister = true;
      this.registeredId = this.id;
      this.reg.register(this.id, {
        id: this.id,
        spec: this.spec
      });
    }
    // unregister on unmount so the parent reaps this source (its layers first).
  }

  updated(changedProperties: Map<string, unknown>): void {
    if (this.__rozieCtxReady && (changedProperties.has('id'))) { this.__rozieCtxProvider_maplibre_source.setValue(((__rozieCtxHost) => ({
      get id() {
        return __rozieCtxHost.id;
      }
    }))(this), true); }
    this.__rozieCtxReady = true;

    if (this.__rozieFirstUpdateDone && (changedProperties.has('id'))) { const __watchVal = (() => this.id)(); ((next: any) => {
      if (!this.reg || this.registeredId == null || next === this.registeredId) return;
      this.reg.unregister(this.registeredId);
      this.registeredId = next;
      this.reg.register(next, {
        id: next,
        spec: this.spec
      });
    })(__watchVal); }
    if (this.__rozieFirstUpdateDone && (changedProperties.has('spec'))) { const __watchVal = (() => this.spec)(); ((v: any) => {
      if (this.reg && this.registeredId != null) this.reg.update(this.registeredId, {
        id: this.registeredId,
        spec: v
      });
    })(__watchVal); }
    this.__rozieFirstUpdateDone = true;
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    queueMicrotask(() => {
      if (this.isConnected || this._rozieTornDown) return;
      this._rozieTornDown = true;
      for (const fn of this._disconnectCleanups) fn();
      this._disconnectCleanups = [];
      this.__rozieWatchInitial_0 = true;
    });
  }

  render() {
    return html`
<slot></slot>
`;
  }

  // $inject is typed `unknown` (Phase 36 D-4: no rich type synthesis yet), which the
  // STRICT BUNDLED-LEAF tsc rejects on `.register(...)` (TS2339). The .rozie-native
  // fix is the null-let → `any` typeNeutralize idiom: alias the injected API through
  // a MODULE-SCOPE `let reg = null` (typeNeutralize types it `any`) kept fresh from
  // the live inject every setup pass. Module-scope (not hook-local) so the alias is
  // in scope from the Solid teardown — which the Solid emitter hoists into a sibling
  // onCleanup() OUTSIDE the mount closure (the same reason MapLibre keeps its entry
  // maps at component scope). On React the alias is auto-hoisted to per-instance
  // useRef storage and re-synced every render (the registry API object is the live value
  // of the inject each render, so the ref always holds the current one); this alias only
  // serves `.register` / `.update` calls from lifecycle hooks, so nothing watches it.
  reg: any = null;

  // idempotency flag so the $onMount register and the late-context $onUpdate path
  // (Lit async, REQ-30) never double-register the source.
  didRegister = false;

  // The id this source is CURRENTLY registered under (module-scope null-let; see `reg`).
  // An `id` change must unregister the OLD id and register the NEW one; teardown
  // unregisters this tracked id, never `$props.id`.
  registeredId: any = null;
}
