import { Component, ContentChild, DestroyRef, EmbeddedViewRef, NgZone, TemplateRef, ViewContainerRef, ViewEncapsulation, computed, contentChild, contentChildren, effect, forwardRef, inject, input, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RozieSlot, rozieToken } from '@rozie/runtime-angular';

interface BodyCtx {
  $implicit: { node: any; selected: any; emit: any };
  node: any;
  selected: any;
  emit: any;
}

interface DefaultCtx {}

interface ReactivePortalHandle {
  update(scope: unknown): void;
  dispose(): void;
}

@Component({
  selector: 'rozie-node-type',
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `




    <div class="rozie-node-type-children" style="display:none"><ng-container *ngTemplateOutlet="(defaultTpl ?? __rozieFillMap()['defaultSlot'] ?? templates()?.['defaultSlot'])" /></div>
    <ng-container #rozie_portalAnchor></ng-container>
  `,
  styles: [`
    :host(rozie-node-type) { display: contents; }
  `],
  providers: [
    {
      provide: rozieToken('rete:nodeType'),
      useFactory: () => { const __rozieCtxHost = inject(forwardRef(() => NodeType)); return ({
  get type() {
    return __rozieCtxHost.type();
  },
  addPort: (side: any, key: any, portType: any, label: any, multiple: any, position: any) => {
    if (__rozieCtxHost.cv) __rozieCtxHost.cv.addTypePort(__rozieCtxHost.type(), side, key, portType, label, multiple, position);
  }
}); },
    },
  ],
})
export class NodeType {
  private __rozieNgZone = inject(NgZone);
  /**
   * The node TYPE id (required). Every graph node whose `type` matches renders this template and uses this type's `<Port>` schema. There is no id/x/y here — this is a render-by-type TEMPLATE, not an instance; instance identity and position live in the bound `graph` model.
   * @example
   * <rozie-node-type type="source"><rozie-port output="num" type="number" /></rozie-node-type>
   */
  type: import('@angular/core').InputSignal<string> = input.required<string>();
  /**
   * Opt this node TYPE into corner-handle resizing (default OFF). When true, selecting a node of this type shows 4 corner drag handles (the React Flow <NodeResizer/> parity); dragging one persists an explicit node.width/node.height (a fixed box, D-07) that overrides auto-sizing for that node instance. A double-click on a handle resets the node back to auto-size.
   */
  resizable: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * Fixed width (px) for EVERY node of this type — the design-consistency knob, so a node does not resize as its `#body` content changes. Unset (the default) auto-sizes to the body. A node instance's own `width` in the bound graph (what a `resizable` corner-drag persists) overrides this; `minWidth`/`maxWidth` clamp whichever wins. An explicit width also lowers the default 140px node floor, so a value below it renders as authored.
   * @example
   * <rozie-node-type type="task" [width]="240"><rozie-port output="out" /></rozie-node-type>
   */
  width: import('@angular/core').InputSignal<number | null> = input<number | null>(null);
  /**
   * Fixed height (px) for EVERY node of this type. Unset (the default) auto-sizes to the body. Same precedence as `width`: a node instance's own `height` overrides it, and `minHeight`/`maxHeight` clamp the result.
   * @example
   * <rozie-node-type type="task" [height]="120"><rozie-port output="out" /></rozie-node-type>
   */
  height: import('@angular/core').InputSignal<number | null> = input<number | null>(null);
  /**
   * Minimum width (px) for this type. Clamps the RENDERED box whatever its size came from — auto-sized body content, an authored `width`, or a resize gesture — and bounds how far a corner-drag may shrink it. Falls back to a small sane default (~40px) if resizable is true and this is unset, so a node can never be dragged to 0px.
   */
  minWidth: import('@angular/core').InputSignal<number | null> = input<number | null>(null);
  /**
   * Minimum height (px) for this type. Clamps the RENDERED box whatever its size came from, and bounds how far a corner-drag may shrink it. Falls back to a small sane default (~40px) if resizable is true and this is unset, so a node can never be dragged to 0px.
   */
  minHeight: import('@angular/core').InputSignal<number | null> = input<number | null>(null);
  /**
   * Maximum width (px) for this type. Clamps the RENDERED box whatever its size came from — auto-sized body content, an authored `width`, or a resize gesture — so body content can never stretch a node past it. Unset = unbounded.
   */
  maxWidth: import('@angular/core').InputSignal<number | null> = input<number | null>(null);
  /**
   * Maximum height (px) for this type. Clamps the RENDERED box whatever its size came from, so body content can never stretch a node past it. Unset = unbounded.
   */
  maxHeight: import('@angular/core').InputSignal<number | null> = input<number | null>(null);
  @ContentChild('body', { read: TemplateRef }) bodyTpl?: TemplateRef<BodyCtx>;
  @ContentChild('defaultSlot', { read: TemplateRef }) defaultTpl?: TemplateRef<DefaultCtx>;
  templates: import('@angular/core').InputSignal<Record<string, TemplateRef<unknown>> | undefined> = input<Record<string, TemplateRef<unknown>> | undefined>(undefined);
  __rozieFills = contentChildren(RozieSlot, { descendants: true });
  __rozieFillMap = computed(() => {
    const map = Object.create(null) as Record<string, TemplateRef<unknown>>;
    for (const f of this.__rozieFills()) {
      const k = f.rozieSlot();
      if (k == null) continue;
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      map[k === '' ? 'defaultSlot' : k] = f.templateRef;
    }
    return map;
  });
  private _portalViews = new Set<EmbeddedViewRef<unknown>>();
  private _portalAnchor = viewChild('rozie_portalAnchor', { read: ViewContainerRef });
  private _bodyTpl = contentChild('body', { read: TemplateRef });
  private portals = {
    body: (container: HTMLElement, scope: { node: unknown; selected: unknown; emit: unknown }): ReactivePortalHandle => {
      const tpl = this._bodyTpl();
      const vcr = this._portalAnchor();
      if (!tpl || !vcr) return { update() {}, dispose() {} };
      return this.__rozieNgZone.run((): ReactivePortalHandle => {
      // Spike 004: portal-scope attribute injection.
      container.setAttribute('data-rozie-portal-body', '372f9492');
      const view = vcr.createEmbeddedView(tpl, { ...(scope as object), $implicit: scope } as unknown as Record<string, unknown>);
      view.detectChanges();
      for (const node of view.rootNodes as globalThis.Node[]) container.appendChild(node);
      this._portalViews.add(view as EmbeddedViewRef<unknown>);
      return {
        update: (s: unknown): void => {
          this.__rozieNgZone.run(() => {
            Object.assign(view.context as object, s as object, { $implicit: s });
            view.detectChanges();
          });
        },
        dispose: (): void => {
          this._portalViews.delete(view as EmbeddedViewRef<unknown>);
          view.destroy();
        },
      };
      });
    },
  };
  canvas = inject(rozieToken('rete:canvas'));
  private __rozieDestroyRef = inject(DestroyRef);
  private __rozieWatchInitial_0 = true;

  constructor() {
    this.cv = this.canvas;
    this.bodyHandles = new Set();
    effect(() => { const __watchVal = (() => this.type())(); untracked(() => { if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } this.__rozieNgZone.runOutsideAngular(() => (() => {
      if (this.cv) this.cv.registerType(this.type(), this.buildSpec());
    })()); }); });
  }

  ngAfterViewInit() {
    this.__rozieNgZone.runOutsideAngular(() => {
      // register this TYPE's spec INCLUDING the bodyRenderer callback. The canvas's
      // renderNode resolves typeReg[node.type].bodyRenderer for every graph node of this
      // type and projects the body into the engine host. On Lit the injected canvas may
      // still be undefined here (REQ-30 async context); the $onUpdate below performs the
      // registration once the value arrives.
      if (this.cv && !this.registered) {
        this.registered = true;
        this.cv.registerType(this.type(), this.buildSpec());
      }
      this.__rozieDestroyRef.onDestroy(() => {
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
        if (this.cv) this.cv.unregisterType(this.type());
      });
    });
    this.__rozieDestroyRef.onDestroy(() => {
      for (const view of this._portalViews) {
        try {
          view.destroy();
        } catch (err) {
          console.error(err);
        }
      }
      this._portalViews.clear();
    });
  }

  ngAfterViewChecked() {
    (() => {
      if (this.registered) return;
      const live = this.canvas;
      if (live == null) return;
      this.cv = live;
      this.registered = true;
      this.cv.registerType(this.type(), this.buildSpec());
    })();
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
    type: this.type(),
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
    resizable: this.resizable(),
    // 260825-mip: the type-level authored box, read by renderNode's resolveNodeBox.
    width: this.width(),
    height: this.height(),
    minWidth: this.minWidth(),
    minHeight: this.minHeight(),
    maxWidth: this.maxWidth(),
    maxHeight: this.maxHeight()
  });

  static ngTemplateContextGuard(
    _dir: NodeType,
    _ctx: unknown,
  ): _ctx is BodyCtx | DefaultCtx {
    return true;
  }
}

export default NodeType;
