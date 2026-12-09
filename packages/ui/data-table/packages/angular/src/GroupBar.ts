import { Component, DestroyRef, ElementRef, NgZone, ViewEncapsulation, effect, inject, input, signal, viewChild } from '@angular/core';
import { NgClass } from '@angular/common';
import { rozieAttr as __rozieAttr, rozieDisplay as __rozieDisplay } from '@rozie/runtime-angular';

import { createLabelsResolver } from './helpers/labels';

// The text this drop-in renders: the `labels` prop merged over the English defaults. Reads the
// prop and each key on every call, so an in-place change to a reactive object shows up.

import type { DataTableLabels } from './helpers/labels';

/** The text GroupBar renders: any subset of these `DataTableLabels` keys. Pass the `labels` key of the table's slot scope, or your own object. */
export type GroupBarLabels = { [K in 'groupBy' | 'activeGrouping' | 'groupDropHint' | 'groupToken' | 'removeGrouping' | 'clearGrouping']?: DataTableLabels[K] | null };

@Component({
  selector: 'rozie-group-bar',
  standalone: true,
  imports: [NgClass],
  template: `

    <div class="rdt-group-bar" #barEl>
      
      @for (col of groupableColumns(); track col.id) {
    <button type="button" class="rdt-group-token rdt-group-token-add" part="group-token" draggable="true" [attr.aria-pressed]="rozieAttr(grouping().indexOf(col.id) !== -1 ? 'true' : 'false')" [attr.aria-label]="rozieAttr(L().groupBy(col.label))" [attr.data-group-chip]="rozieAttr(col.id)" (dragstart)="onChipDragStart($event, col.id)" (dragend)="onDragEnd()" (click)="toggleKey(col.id)">{{ rozieDisplay(col.label) }}</button>
    }

      
      <span class="rdt-group-drop-zone" [ngClass]="{ 'is-over': isOver() }" data-group-drop-zone="" role="list" [attr.aria-label]="rozieAttr(L().activeGrouping)" (dragover)="onDragOver($event)" (dragleave)="onDragLeave($event)" (drop)="onDrop($event)">
        
        @if (!grouping().length) {
    <span class="rdt-group-drop-hint">{{ rozieDisplay(L().groupDropHint) }}</span>
    }
        
        @for (gk of grouping(); track gk) {
    <span class="rdt-group-token" [ngClass]="{ 'is-drop-target': dragKind() === 'token' && dropKey() === gk && draggingId() !== gk }" part="group-token" data-group-token="" draggable="true" role="listitem" tabindex="0" [attr.aria-label]="rozieAttr(L().groupToken(labelFor(gk), grouping().indexOf(gk) + 1, grouping().length))" (dragstart)="onTokenDragStart($event, gk)" (dragover)="onTokenDragOver($event, gk)" (dragend)="onDragEnd()" (keydown)="onTokenKeydown($event, gk)">{{ rozieDisplay(labelFor(gk)) }}&ngsp;<button type="button" class="rdt-group-token-remove" [attr.aria-label]="rozieAttr(L().removeGrouping(labelFor(gk)))" (click)="removeKey(gk)">×</button>
        </span>
    }
      </span>

      
      @if (grouping().length) {
    <button type="button" class="rdt-group-clear" (click)="clearAll()">{{ rozieDisplay(L().clearGrouping) }}</button>
    }
    </div>

  `,
  styles: [`
    :host(rozie-group-bar) { display: contents; }
    .rdt-group-drop-zone {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--rdt-group-bar-gap, 0.375rem);
      min-width: var(--rdt-group-drop-zone-min, 8rem);
      min-height: 1.75rem;
      padding: var(--rdt-group-drop-zone-pad, 0.1875rem 0.5rem);
      border: 1px dashed var(--rdt-group-drop-zone-border, rgba(0, 0, 0, 0.2));
      border-radius: var(--rdt-group-drop-zone-radius, 0.375rem);
      background: var(--rdt-group-drop-zone-bg, transparent);
      transition: border-color 0.12s ease, background 0.12s ease;
    }
    .rdt-group-drop-zone.is-over {
      border-color: var(--rdt-group-drop-zone-border-over, rgba(37, 99, 235, 0.7));
      background: var(--rdt-group-drop-zone-bg-over, rgba(37, 99, 235, 0.08));
    }
    .rdt-group-token-add {
      font: inherit;
      color: inherit;
      border: none;
      background: none;
      cursor: pointer;
    }
    .rdt-group-token-add:focus-visible,
    .rdt-group-drop-zone [data-group-token]:focus-visible {
      outline: var(--rdt-focus-ring, 2px solid #2563eb);
      outline-offset: 1px;
    }
    .rdt-group-drop-hint {
      opacity: 0.55;
      font-size: 0.8125em;
      user-select: none;
      pointer-events: none;
    }
    .rdt-group-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--rdt-group-bar-gap, 0.375rem);
    }
    .rdt-group-token-remove {
      display: inline-flex;
      align-items: center;
      margin-inline-start: 0.125rem;
      padding: 0;
      border: none;
      background: none;
      color: inherit;
      font: inherit;
      line-height: 1;
      cursor: pointer;
      opacity: 0.6;
    }
    .rdt-group-token-remove:hover {
      opacity: 1;
    }
    .rdt-group-clear {
      cursor: pointer;
    }
    .rdt-group-token-remove:focus-visible,
    .rdt-group-clear:focus-visible {
      outline: var(--rdt-focus-ring, 2px solid rgba(37, 99, 235, 0.7));
      outline-offset: 1px;
      border-radius: 2px;
    }
    .rdt-group-token.is-drop-target {
      box-shadow: inset 3px 0 0 0 var(--rdt-group-drop-marker, rgba(37, 99, 235, 0.9));
    }
  `],
})
export class GroupBar {
  private __rozieNgZone = inject(NgZone);
  /**
   * The ordered active grouping key array (read-only source of truth from the `#groupBar` slot scope). This drop-in never keeps its own copy — it always reads this and writes through `applyGrouping` / `clearGrouping`.
   */
  grouping: import('@angular/core').InputSignal<any[]> = input<any[]>((() => [])());
  /**
   * The columns offered as grouping targets — `[{ id, label }]` — rendered as draggable chips.
   */
  groupableColumns: import('@angular/core').InputSignal<any[]> = input<any[]>((() => [])());
  /**
   * `(cols: string[]) => void` — the only add/reorder writer for the grouping order. Null-guarded at call sites.
   */
  applyGrouping: import('@angular/core').InputSignal<((...args: any[]) => any) | null> = input<((...args: any[]) => any) | null>(null);
  /**
   * `() => void` — the only clear writer; resets grouping to empty. Null-guarded at call sites.
   */
  clearGrouping: import('@angular/core').InputSignal<((...args: any[]) => any) | null> = input<((...args: any[]) => any) | null>(null);
  /**
   * The text this drop-in renders (`groupBy`, `activeGrouping`, `groupDropHint`, `groupToken`, `removeGrouping`, `clearGrouping`), as a `GroupBarLabels` (those keys of `DataTableLabels`; any subset). Forward the `labels` key of the `#groupBar` slot scope and it follows the table's own `labels` prop; keys left out, `null` or `undefined` keep the English default.
   */
  labels: import('@angular/core').InputSignal<GroupBarLabels | null> = input<GroupBarLabels | null>(null);
  draggingId = signal('');
  isOver = signal(false);
  dragKind = signal('');
  dropKey = signal('');
  barEl = viewChild<ElementRef<HTMLDivElement>>('barEl');

  ngAfterViewInit() {
    this.__rozieNgZone.runOutsideAngular(() => {
      this.barRoot = this.barEl()?.nativeElement || null;
    });
  }

  resolveLabelsProp = createLabelsResolver();
  L = () => this.resolveLabelsProp(this.labels());
  // Untyped handler params neutralize to `any` so the native drag-event shapes
  // (dataTransfer / preventDefault) typecheck across all six strict leaves — the
  // global-filter idiom (see FilterText.rozie). NEVER annotate these params.
  // A palette CHIP started dragging → this is an ADD-a-new-column drag.
  onChipDragStart = (e: any, id: any) => {
    this.draggingId.set(id);
    this.dragKind.set('chip');
    if (e && e.dataTransfer) e.dataTransfer.setData('text/plain', id);
  };
  // An active TOKEN started dragging → this is a REORDER drag.
  onTokenDragStart = (e: any, gk: any) => {
    this.draggingId.set(gk);
    this.dragKind.set('token');
    if (e && e.dataTransfer) e.dataTransfer.setData('text/plain', gk);
  };
  // MUST preventDefault — native HTML5 DnD never fires @drop on a zone that does not
  // cancel the dragover default. Also raises the drop-target highlight.
  onDragOver = (e: any) => {
    if (e) e.preventDefault();
    this.isOver.set(true);
  };
  // While reordering, record the token under the pointer as the insertion anchor
  // (we drop BEFORE it). preventDefault so the zone still accepts the drop. Ignored
  // for chip drags — those just append at the end.
  onTokenDragOver = (e: any, gk: any) => {
    if (e) e.preventDefault();
    if (this.dragKind() === 'token') this.dropKey.set(gk);
  };
  // Clear the highlight only on a REAL leave: dragleave ALSO fires when the pointer
  // crosses onto a child token, so ignore leaves whose relatedTarget is still inside
  // the zone (prevents flicker as you hover over existing grouping tokens).
  onDragLeave = (e: any) => {
    if (e && e.currentTarget && e.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return;
    this.isOver.set(false);
    this.dropKey.set('');
  };
  // Single reset for all ephemeral drag bookkeeping — called on drop AND on dragend
  // (so an aborted drag, dropped outside the zone, still clears the marker/highlight).
  resetDrag = () => {
    this.draggingId.set('');
    this.dragKind.set('');
    this.dropKey.set('');
    this.isOver.set(false);
  };
  onDragEnd = () => {
    this.resetDrag();
  };
  onDrop = (e: any) => {
    const __grouping = this.grouping();
    const __applyGrouping = this.applyGrouping();
    if (e) e.preventDefault();
    const kind = this.dragKind();
    const anchor = this.dropKey();
    const id = e && e.dataTransfer && e.dataTransfer.getData('text/plain') || this.draggingId();
    this.resetDrag();
    if (!id) return;
    if (kind === 'token') {
      // REORDER: pull the dragged key out, then splice it back in BEFORE the anchor
      // token (or at the end when dropped on empty zone space). Shift-safe because we
      // resolve the anchor by KEY inside the already-filtered array, not by raw index.
      if (__grouping.indexOf(id) === -1) return;
      const without = __grouping.filter((k: any) => k !== id);
      let to = without.length;
      if (anchor && anchor !== id) {
        const j = without.indexOf(anchor);
        if (j !== -1) to = j;
      }
      const next = without.slice(0, to).concat([id]).concat(without.slice(to));
      __applyGrouping && __applyGrouping(next);
      return;
    }
    // APPEND (chip): add the dragged column IF not already grouped — read the order
    // from $props.grouping, write the NEW order through applyGrouping.
    if (__grouping.indexOf(id) !== -1) return;
    const next = __grouping.concat([id]);
    __applyGrouping && __applyGrouping(next);
  };
  // C-18a: removing a token (Delete/Backspace, its × button) or pressing Clear unmounts the focused
  // element, and focus fell to <body>. When focus was inside the bar, it moves — after the bar
  // re-renders — to the token now in the removed one's place, else the one before it, else the
  // removed column's palette chip (Clear: the first palette chip). barRoot is captured in $onMount.
  barRoot: any = null;
  focusInBar = () => {
    if (!this.barRoot || !this.barRoot.getRootNode) return false;
    const ae = this.barRoot.getRootNode().activeElement;
    return !!ae && this.barRoot.contains(ae);
  };
  refocusAfterRemoval = (index: any, key: any) => {
    let tries = 0;
    const tryFocus = () => {
      if (!this.barRoot) return;
      const root = this.barRoot.getRootNode ? this.barRoot.getRootNode() : null;
      const ae = root ? root.activeElement : null;
      // Focus is still on a live element (the bar has not re-rendered yet, or the user moved on):
      // only a focus that fell to <body> (null inside a shadow root) is recovered.
      if (ae && ae.isConnected && ae.tagName !== 'BODY') return;
      const tokens = this.barRoot.querySelectorAll('[data-group-token]');
      let target: any = null;
      if (index >= 0 && tokens.length) target = tokens[Math.min(index, tokens.length - 1)];
      if (!target) {
        const chips = this.barRoot.querySelectorAll('.rdt-group-token-add');
        for (let i = 0; i < chips.length && !target; i++) {
          if (key == null || chips[i].getAttribute('data-group-chip') === key) target = chips[i];
        }
        if (!target && chips.length) target = chips[0];
      }
      if (target && target.focus) {
        target.focus();
        return;
      }
      tries = tries + 1;
      if (tries < 10) {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 16);
      }
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tryFocus);else setTimeout(tryFocus, 0);
  };
  removeKey = (key: any) => {
    const __grouping = this.grouping();
    const __applyGrouping = this.applyGrouping();
    const hadFocus = this.focusInBar();
    const index = __grouping.indexOf(key);
    __applyGrouping && __applyGrouping(__grouping.filter((k: any) => k !== key));
    if (hadFocus) this.refocusAfterRemoval(index, key);
  };
  // ── C-04: the keyboard half of the group bar ────────────────────────────────────────────
  // DECLARED AFTER removeKey ON PURPOSE: toggleKey and onTokenKeydown call it, and the React
  // emitter lowers each to a useCallback whose dependency array is evaluated EAGERLY — declared
  // above removeKey, every React GroupBar died at mount with a TDZ ReferenceError (measured in
  // quick 260922-mkb; the same 87-02 ordering lesson as onEditorDropinKeyDown).
  // Native HTML5 drag-and-drop was the SOLE input path for both adding and reordering, on
  // elements with no tabindex, no role and no click/keydown handler. Remove and Clear were real
  // `<button>`s, so a keyboard user could UNGROUP but could never group or reorder — the bar was
  // a one-way door. HTML5 DnD has no keyboard equivalent by construction, so a parallel,
  // explicitly-keyboard path is the only fix; both halves write through the SAME
  // `applyGrouping` funnel the drop handler uses, so there is one ordering rule, not two.
  //
  // The palette chips become real `<button>`s (Enter/Space for free, focusable for free) rather
  // than spans with `tabindex` + a hand-rolled key handler — the same reasoning that already
  // made Remove and Clear buttons. A `<button draggable="true">` keeps the existing pointer
  // path working unchanged.
  //
  // Reorder is Alt+Arrow on a grouping token, not plain Arrow: the tokens sit in a toolbar that
  // a user also arrows THROUGH, and stealing bare arrows would trap them. Alt is the modifier
  // Windows/macOS list reordering conventionally uses.
  toggleKey = (id: any) => {
    const __grouping = this.grouping();
    const __applyGrouping = this.applyGrouping();
    if (!id) return;
    if (__grouping.indexOf(id) !== -1) {
      this.removeKey(id);
      return;
    }
    __applyGrouping && __applyGrouping(__grouping.concat([id]));
  };
  // Move a grouping key one position left/right. No-op at the ends (never wraps: a wrap would
  // make a held key cycle forever with no signal that the end was reached).
  moveKey = (key: any, delta: any) => {
    const __applyGrouping = this.applyGrouping();
    const cur = this.grouping();
    const from = cur.indexOf(key);
    if (from === -1) return;
    const to = from + delta;
    if (to < 0 || to >= cur.length) return;
    const next = cur.slice();
    next.splice(from, 1);
    next.splice(to, 0, key);
    __applyGrouping && __applyGrouping(next);
  };
  onTokenKeydown = (e: any, gk: any) => {
    if (!e || e.isComposing || e.nativeEvent && e.nativeEvent.isComposing || e.keyCode === 229) return;
    const key = e.key;
    if (key === 'Delete' || key === 'Backspace') {
      e.preventDefault();
      this.removeKey(gk);
      return;
    }
    if (!e.altKey) return;
    if (key === 'ArrowLeft') {
      e.preventDefault();
      this.moveKey(gk, -1);
    } else if (key === 'ArrowRight') {
      e.preventDefault();
      this.moveKey(gk, 1);
    }
  };
  clearAll = () => {
    const __clearGrouping = this.clearGrouping();
    const hadFocus = this.focusInBar();
    __clearGrouping && __clearGrouping();
    if (hadFocus) this.refocusAfterRemoval(-1, null);
  };
  // Resolve a grouping key to its column's friendly label (falls back to the raw
  // key). Used for both the token text and the remove button's aria-label so the
  // bar reads in human terms, not internal column ids. Untyped like the handlers.
  labelFor = (key: any) => {
    const col = this.groupableColumns().find((c: any) => c.id === key);
    return col && col.label || key;
  };

  rozieDisplay(v: unknown): string { return __rozieDisplay(v); }

  rozieAttr(v: unknown): string | null { return __rozieAttr(v); }
}

export default GroupBar;
