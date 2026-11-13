import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { SignalWatcher } from '@lit-labs/preact-signals';
import { createLitControllableProperty, rozieDisplay, rozieListeners, rozieSpread } from '@rozie/runtime-lit';

export type Sel = {
  kind: 'none';
} | {
  kind: 'one';
  id: string;
} | {
  kind: 'many';
  ids: string[];
};

export interface RozieDiscriminatedModelNarrowEventMap extends Omit<HTMLElementEventMap, 'sel-change'> {
  'sel-change': CustomEvent<Sel>;
}

@customElement('rozie-discriminated-model-narrow')
export default class DiscriminatedModelNarrow extends SignalWatcher(LitElement) {
  static styles = css`
:host{display:contents}
`;

  @property({ type: Object, attribute: 'sel' }) _sel_attr: Sel = {
  kind: 'none'
};
  private _selControllable = createLitControllableProperty<Sel>({ host: this, eventName: 'sel-change', defaultValue: {
  kind: 'none'
}, initialControlledValue: undefined });

  private _disconnectCleanups: Array<() => void> = [];
  // Re-parenting guard: set true once the deferred teardown has actually
  // run (a genuine un-mount), so a subsequent reconnect knows to re-arm.
  private _rozieTornDown = false;

  disconnectedCallback(): void {
    super.disconnectedCallback();
    queueMicrotask(() => {
      if (this.isConnected || this._rozieTornDown) return;
      this._rozieTornDown = true;
      for (const fn of this._disconnectCleanups) fn();
      this._disconnectCleanups = [];
    });
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    super.attributeChangedCallback(name, old, value);
    if (name === 'sel') this._selControllable.notifyAttributeChange(value as unknown as Sel);
  }

  render() {
    return html`
<div class="sel" ${rozieSpread(this.$attrs)} ${rozieListeners(this.$listeners)} data-rozie-s-e171bcde>
  ${rozieDisplay(this.label())} ${rozieDisplay(this.count())} ${rozieDisplay(this.first())} ${rozieDisplay(this.both())}
  <button @click=${($event: MouseEvent & { currentTarget: HTMLButtonElement; target: HTMLButtonElement }) => { this.reset(); }} data-rozie-s-e171bcde>reset</button>
</div>
`;
  }

  label = (): string => this.sel.kind === 'one' ? this.sel.id : '';

  count = (): number => {
  if (this.sel.kind === 'many') return this.sel.ids.length;
  if (this.sel.kind !== 'one') return 0;
  return 1;
};

  first = (): string => {
  if (this.sel.kind === 'many') {
    return this.sel.ids[0] ?? '';
  }
  return '';
};

  // Two hoistable guards in one block: the second local gets a fresh name.
  both = (): string => {
  if (this.sel.kind === 'one') return this.sel.id;
  if (this.sel.kind === 'many') return this.sel.ids.join(',');
  return '';
};

  // A guarded region that REASSIGNS the model is not hoisted (the local would go stale).
  reset = (): void => {
  if (this.sel.kind !== 'none') {
    console.info(this.sel.kind);
    this._selControllable.write({
      kind: 'none'
    });
  }
};

  get sel(): Sel { return this._selControllable.read(); }
  set sel(v: Sel) { this._selControllable.notifyPropertyWrite(v); }

  addEventListener<K extends keyof RozieDiscriminatedModelNarrowEventMap>(type: K, listener: (this: DiscriminatedModelNarrow, ev: RozieDiscriminatedModelNarrowEventMap[K]) => any, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, listener, options);
  }
  removeEventListener<K extends keyof RozieDiscriminatedModelNarrowEventMap>(type: K, listener: (this: DiscriminatedModelNarrow, ev: RozieDiscriminatedModelNarrowEventMap[K]) => any, options?: boolean | EventListenerOptions): void;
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
    const __skip = new Set<string>(['data-rozie-ref', 'sel']);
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
