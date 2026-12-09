import type { JSX } from 'solid-js';
import { Show, createSignal, mergeProps, onMount, splitProps } from 'solid-js';
import { Key } from '@solid-primitives/keyed';
import { __rozieInjectStyle, rozieAttr, rozieClass, rozieDisplay } from '@rozie/runtime-solid';
import { createLabelsResolver } from './helpers/labels';

// The text this drop-in renders: the `labels` prop merged over the English defaults. Reads the
// prop and each key on every call, so an in-place change to a reactive object shows up.

import type { DataTableLabels } from './helpers/labels';

/** The text GroupBar renders: any subset of these `DataTableLabels` keys. Pass the `labels` key of the table's slot scope, or your own object. */
export type GroupBarLabels = { [K in 'groupBy' | 'activeGrouping' | 'groupDropHint' | 'groupToken' | 'removeGrouping' | 'clearGrouping']?: DataTableLabels[K] | null };

__rozieInjectStyle('GroupBar-546c469a', `.rdt-group-drop-zone[data-rozie-s-546c469a] {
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
.rdt-group-drop-zone.is-over[data-rozie-s-546c469a] {
  border-color: var(--rdt-group-drop-zone-border-over, rgba(37, 99, 235, 0.7));
  background: var(--rdt-group-drop-zone-bg-over, rgba(37, 99, 235, 0.08));
}
.rdt-group-token-add[data-rozie-s-546c469a] {
  font: inherit;
  color: inherit;
  border: none;
  background: none;
  cursor: pointer;
}
.rdt-group-token-add[data-rozie-s-546c469a]:focus-visible,
.rdt-group-drop-zone[data-rozie-s-546c469a] [data-group-token][data-rozie-s-546c469a]:focus-visible {
  outline: var(--rdt-focus-ring, 2px solid #2563eb);
  outline-offset: 1px;
}
.rdt-group-drop-hint[data-rozie-s-546c469a] {
  opacity: 0.55;
  font-size: 0.8125em;
  user-select: none;
  pointer-events: none;
}
.rdt-group-bar[data-rozie-s-546c469a] {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--rdt-group-bar-gap, 0.375rem);
}
.rdt-group-token-remove[data-rozie-s-546c469a] {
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
.rdt-group-token-remove[data-rozie-s-546c469a]:hover {
  opacity: 1;
}
.rdt-group-clear[data-rozie-s-546c469a] {
  cursor: pointer;
}
.rdt-group-token-remove[data-rozie-s-546c469a]:focus-visible,
.rdt-group-clear[data-rozie-s-546c469a]:focus-visible {
  outline: var(--rdt-focus-ring, 2px solid rgba(37, 99, 235, 0.7));
  outline-offset: 1px;
  border-radius: 2px;
}
.rdt-group-token.is-drop-target[data-rozie-s-546c469a] {
  box-shadow: inset 3px 0 0 0 var(--rdt-group-drop-marker, rgba(37, 99, 235, 0.9));
}`);

interface GroupBarProps {
  /**
   * The ordered active grouping key array (read-only source of truth from the `#groupBar` slot scope). This drop-in never keeps its own copy — it always reads this and writes through `applyGrouping` / `clearGrouping`.
   */
  grouping?: any[];
  /**
   * The columns offered as grouping targets — `[{ id, label }]` — rendered as draggable chips.
   */
  groupableColumns?: any[];
  /**
   * `(cols: string[]) => void` — the only add/reorder writer for the grouping order. Null-guarded at call sites.
   */
  applyGrouping?: ((...args: any[]) => any) | null;
  /**
   * `() => void` — the only clear writer; resets grouping to empty. Null-guarded at call sites.
   */
  clearGrouping?: ((...args: any[]) => any) | null;
  /**
   * The text this drop-in renders (`groupBy`, `activeGrouping`, `groupDropHint`, `groupToken`, `removeGrouping`, `clearGrouping`), as a `GroupBarLabels` (those keys of `DataTableLabels`; any subset). Forward the `labels` key of the `#groupBar` slot scope and it follows the table's own `labels` prop; keys left out, `null` or `undefined` keep the English default.
   */
  labels?: (GroupBarLabels) | null;
}

export default function GroupBar(_props: GroupBarProps): JSX.Element {
  const _merged = mergeProps({ grouping: (() => [])() as any[], groupableColumns: (() => [])() as any[], applyGrouping: null, clearGrouping: null, labels: null }, _props);
  const [local, attrs] = splitProps(_merged, ['grouping', 'groupableColumns', 'applyGrouping', 'clearGrouping', 'labels']);

  const [draggingId, setDraggingId] = createSignal('');
  const [isOver, setIsOver] = createSignal(false);
  const [dragKind, setDragKind] = createSignal('');
  const [dropKey, setDropKey] = createSignal('');
  onMount(() => {
    barRoot = barElRef || null;
  });
  let barElRef: HTMLElement | null = null;

  // The text this drop-in renders: the `labels` prop merged over the English defaults. Reads the
  // prop and each key on every call, so an in-place change to a reactive object shows up.
  const resolveLabelsProp = createLabelsResolver();
  function L() {
    return resolveLabelsProp(local.labels);
  }

  // Untyped handler params neutralize to `any` so the native drag-event shapes
  // (dataTransfer / preventDefault) typecheck across all six strict leaves — the
  // global-filter idiom (see FilterText.rozie). NEVER annotate these params.

  // A palette CHIP started dragging → this is an ADD-a-new-column drag.
  function onChipDragStart(e: any, id: any) {
    setDraggingId(id);
    setDragKind('chip');
    if (e && e.dataTransfer) e.dataTransfer.setData('text/plain', id);
  }

  // An active TOKEN started dragging → this is a REORDER drag.
  function onTokenDragStart(e: any, gk: any) {
    setDraggingId(gk);
    setDragKind('token');
    if (e && e.dataTransfer) e.dataTransfer.setData('text/plain', gk);
  }

  // MUST preventDefault — native HTML5 DnD never fires @drop on a zone that does not
  // cancel the dragover default. Also raises the drop-target highlight.
  function onDragOver(e: any) {
    if (e) e.preventDefault();
    setIsOver(true);
  }

  // While reordering, record the token under the pointer as the insertion anchor
  // (we drop BEFORE it). preventDefault so the zone still accepts the drop. Ignored
  // for chip drags — those just append at the end.
  function onTokenDragOver(e: any, gk: any) {
    if (e) e.preventDefault();
    if (dragKind() === 'token') setDropKey(gk);
  }

  // Clear the highlight only on a REAL leave: dragleave ALSO fires when the pointer
  // crosses onto a child token, so ignore leaves whose relatedTarget is still inside
  // the zone (prevents flicker as you hover over existing grouping tokens).
  function onDragLeave(e: any) {
    if (e && e.currentTarget && e.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return;
    setIsOver(false);
    setDropKey('');
  }

  // Single reset for all ephemeral drag bookkeeping — called on drop AND on dragend
  // (so an aborted drag, dropped outside the zone, still clears the marker/highlight).
  function resetDrag() {
    setDraggingId('');
    setDragKind('');
    setDropKey('');
    setIsOver(false);
  }
  function onDragEnd() {
    resetDrag();
  }
  function onDrop(e: any) {
    if (e) e.preventDefault();
    const kind = dragKind();
    const anchor = dropKey();
    const id = e && e.dataTransfer && e.dataTransfer.getData('text/plain') || draggingId();
    resetDrag();
    if (!id) return;
    if (kind === 'token') {
      // REORDER: pull the dragged key out, then splice it back in BEFORE the anchor
      // token (or at the end when dropped on empty zone space). Shift-safe because we
      // resolve the anchor by KEY inside the already-filtered array, not by raw index.
      if (local.grouping.indexOf(id) === -1) return;
      const without = local.grouping.filter((k: any) => k !== id);
      let to = without.length;
      if (anchor && anchor !== id) {
        const j = without.indexOf(anchor);
        if (j !== -1) to = j;
      }
      const next = without.slice(0, to).concat([id]).concat(without.slice(to));
      local.applyGrouping && local.applyGrouping(next);
      return;
    }
    // APPEND (chip): add the dragged column IF not already grouped — read the order
    // from $props.grouping, write the NEW order through applyGrouping.
    if (local.grouping.indexOf(id) !== -1) return;
    const next = local.grouping.concat([id]);
    local.applyGrouping && local.applyGrouping(next);
  }

  // C-18a: removing a token (Delete/Backspace, its × button) or pressing Clear unmounts the focused
  // element, and focus fell to <body>. When focus was inside the bar, it moves — after the bar
  // re-renders — to the token now in the removed one's place, else the one before it, else the
  // removed column's palette chip (Clear: the first palette chip). barRoot is captured in $onMount.
  let barRoot: any = null;
  function focusInBar() {
    if (!barRoot || !barRoot.getRootNode) return false;
    const ae = barRoot.getRootNode().activeElement;
    return !!ae && barRoot.contains(ae);
  }
  function refocusAfterRemoval(index: any, key: any) {
    let tries = 0;
    const tryFocus = () => {
      if (!barRoot) return;
      const root = barRoot.getRootNode ? barRoot.getRootNode() : null;
      const ae = root ? root.activeElement : null;
      // Focus is still on a live element (the bar has not re-rendered yet, or the user moved on):
      // only a focus that fell to <body> (null inside a shadow root) is recovered.
      if (ae && ae.isConnected && ae.tagName !== 'BODY') return;
      const tokens = barRoot.querySelectorAll('[data-group-token]');
      let target: any = null;
      if (index >= 0 && tokens.length) target = tokens[Math.min(index, tokens.length - 1)];
      if (!target) {
        const chips = barRoot.querySelectorAll('.rdt-group-token-add');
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
  }
  function removeKey(key: any) {
    const hadFocus = focusInBar();
    const index = local.grouping.indexOf(key);
    local.applyGrouping && local.applyGrouping(local.grouping.filter((k: any) => k !== key));
    if (hadFocus) refocusAfterRemoval(index, key);
  }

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
  function toggleKey(id: any) {
    if (!id) return;
    if (local.grouping.indexOf(id) !== -1) {
      removeKey(id);
      return;
    }
    local.applyGrouping && local.applyGrouping(local.grouping.concat([id]));
  }

  // Move a grouping key one position left/right. No-op at the ends (never wraps: a wrap would
  // make a held key cycle forever with no signal that the end was reached).
  function moveKey(key: any, delta: any) {
    const cur = local.grouping;
    const from = cur.indexOf(key);
    if (from === -1) return;
    const to = from + delta;
    if (to < 0 || to >= cur.length) return;
    const next = cur.slice();
    next.splice(from, 1);
    next.splice(to, 0, key);
    local.applyGrouping && local.applyGrouping(next);
  }
  function onTokenKeydown(e: any, gk: any) {
    if (!e || e.isComposing || e.nativeEvent && e.nativeEvent.isComposing || e.keyCode === 229) return;
    const key = e.key;
    if (key === 'Delete' || key === 'Backspace') {
      e.preventDefault();
      removeKey(gk);
      return;
    }
    if (!e.altKey) return;
    if (key === 'ArrowLeft') {
      e.preventDefault();
      moveKey(gk, -1);
    } else if (key === 'ArrowRight') {
      e.preventDefault();
      moveKey(gk, 1);
    }
  }
  function clearAll() {
    const hadFocus = focusInBar();
    local.clearGrouping && local.clearGrouping();
    if (hadFocus) refocusAfterRemoval(-1, null);
  }
  // Resolve a grouping key to its column's friendly label (falls back to the raw
  // key). Used for both the token text and the remove button's aria-label so the
  // bar reads in human terms, not internal column ids. Untyped like the handlers.
  function labelFor(key: any) {
    const col = local.groupableColumns.find((c: any) => c.id === key);
    return col && col.label || key;
  }

  return (
    <>
    <div class={"rdt-group-bar"} ref={(el) => { barElRef = el as HTMLElement; }} data-rozie-s-546c469a="">
      
      <Key each={local.groupableColumns as readonly any[]} by={(col) => col.id}>{(col) => <button type="button" part="group-token" draggable="true" aria-pressed={rozieAttr(local.grouping.indexOf(col().id) !== -1 ? 'true' : 'false')} aria-label={rozieAttr(L().groupBy(col().label))} data-group-chip={rozieAttr(col().id)} class={"rdt-group-token rdt-group-token-add"} onDragStart={($event: DragEvent & { currentTarget: HTMLButtonElement; target: Element }) => { onChipDragStart($event, col().id); }} onDragEnd={($event: DragEvent & { currentTarget: HTMLButtonElement; target: Element }) => { onDragEnd(); }} onClick={($event: MouseEvent & { currentTarget: HTMLButtonElement; target: Element }) => { toggleKey(col().id); }} data-rozie-s-546c469a="">{rozieDisplay(col().label)}</button>}</Key>

      
      <span data-group-drop-zone="" role="list" aria-label={rozieAttr(L().activeGrouping)} class={"rdt-group-drop-zone" + " " + rozieClass({ 'is-over': isOver() })} onDragOver={($event: DragEvent & { currentTarget: HTMLSpanElement; target: Element }) => { onDragOver($event); }} onDragLeave={($event: DragEvent & { currentTarget: HTMLSpanElement; target: Element }) => { onDragLeave($event); }} onDrop={($event: DragEvent & { currentTarget: HTMLSpanElement; target: Element }) => { onDrop($event); }} data-rozie-s-546c469a="">
        
        {<Show when={!local.grouping.length}><span class={"rdt-group-drop-hint"} data-rozie-s-546c469a="">{rozieDisplay(L().groupDropHint)}</span></Show>}
        
        <Key each={local.grouping as readonly any[]} by={(gk) => gk}>{(gk) => <span part="group-token" data-group-token="" draggable="true" role="listitem" aria-label={rozieAttr(L().groupToken(labelFor(gk()), local.grouping.indexOf(gk()) + 1, local.grouping.length))} class={"rdt-group-token" + " " + rozieClass({ 'is-drop-target': dragKind() === 'token' && dropKey() === gk() && draggingId() !== gk() })} tabIndex={0} onDragStart={($event: DragEvent & { currentTarget: HTMLSpanElement; target: Element }) => { onTokenDragStart($event, gk()); }} onDragOver={($event: DragEvent & { currentTarget: HTMLSpanElement; target: Element }) => { onTokenDragOver($event, gk()); }} onDragEnd={($event: DragEvent & { currentTarget: HTMLSpanElement; target: Element }) => { onDragEnd(); }} onKeyDown={($event: KeyboardEvent & { currentTarget: HTMLSpanElement; target: Element }) => { onTokenKeydown($event, gk()); }} data-rozie-s-546c469a="">
          {rozieDisplay(labelFor(gk()))} <button type="button" aria-label={rozieAttr(L().removeGrouping(labelFor(gk())))} class={"rdt-group-token-remove"} onClick={($event: MouseEvent & { currentTarget: HTMLButtonElement; target: Element }) => { removeKey(gk()); }} data-rozie-s-546c469a="">×</button>
        </span>}</Key>
      </span>

      
      {<Show when={local.grouping.length}><button type="button" class={"rdt-group-clear"} onClick={($event: MouseEvent & { currentTarget: HTMLButtonElement; target: Element }) => { clearAll(); }} data-rozie-s-546c469a="">{rozieDisplay(L().clearGrouping)}</button></Show>}
    </div>
    </>
  );
}
