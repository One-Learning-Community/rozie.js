/**
 * Keyboard registry for cross-list moves between SortableLists.
 *
 * A `globalThis` singleton (keyed by `Symbol.for`) so separately bundled
 * copies of the component share one registry. Framework-free.
 */

import type { AnnouncementContext, AnnouncementKind } from './announcements';

export type Interaction = 'pointer' | 'keyboard';

/**
 * The one payload every `start` / `end` / `reorder` / `add` / `remove` event
 * carries, for pointer and keyboard alike.
 */
export interface SortablePayload {
  interaction: Interaction;
  /** The item's data value (never an element). */
  item: unknown;
  /** The row element; null when there is none (a lost lift). */
  el: HTMLElement | null;
  /** The list element the row came from. */
  from: HTMLElement;
  /** The list element the row went to. */
  to: HTMLElement;
  /** Item-row index in `from`; -1 for `add`. */
  oldIndex: number;
  /** Item-row index in `to`; -1 for `remove` and a lost lift. */
  newIndex: number;
  /** Pointer only: the raw SortableJS event. */
  originalEvent?: unknown;
}
export type GroupOption =
  | string
  | { name: string; pull?: unknown; put?: unknown }
  | null
  | undefined;

export interface ListEntry {
  el: HTMLElement;
  group(): GroupOption;
  label(): string | null;
  keyboardEnabled(): boolean;
  items(): readonly unknown[];
  keyOf(item: unknown, index: number): string;
  /**
   * The screen-reader label of one of this list's items (its `labelFor`, else
   * `item.label`, else the text of `row`, the item's row element). `index` is
   * the row's position after the change being announced (its destination);
   * `currentIndex` its position before it (default: `index`), passed to
   * `labelFor` as its third argument.
   */
  labelOf(item: unknown, index: number, row?: HTMLElement | null, currentIndex?: number): string;
  /** The text this list says for announcement `kind` (its `announcements`, else the default). */
  message(kind: AnnouncementKind, ctx: AnnouncementContext): string;
  /**
   * Handle a reorder key for the lift this list holds. Keys pressed in any
   * list while a lift exists are routed here, to the holder. Returns true
   * when the key was handled (the caller then calls preventDefault).
   */
  onKey(key: string, shift: boolean): boolean;
  /**
   * Focus landed on `node` (reported to the list holding the lift by every
   * list's `focusin` listener). The holder ends the lift as a drop when `node`
   * is not the lifted row's own focus owner (see `liftOwnsFocus`). Optional:
   * an older copy of the component sharing this registry has no such method.
   */
  focusMoved?(node: Node | null): void;
  write(next: unknown[]): void;
  setLifted(index: number | null): void;
  announce(text: string): void;
  focusRow(item: unknown, index: number): void;
  /**
   * Focus this list's row (or its handle) nearest `index`, but only while
   * focus has been lost to <body>. Used when a lift ends because the
   * consumer took the lifted item away.
   */
  focusNear(index: number): void;
  rowEl(index: number): HTMLElement | null;
  emit(name: 'add' | 'remove' | 'reorder' | 'start' | 'end', payload: SortablePayload): void;
  /**
   * Called when the lists this one could hop a row into may have changed (a
   * grouped list registered or unregistered, or a list's group changed),
   * with the new `hasHopPeer` answer.
   */
  peersChanged?(hasPeer: boolean): void;
}

export interface Lift {
  holder: ListEntry;
  key: string;
  /** The lifted item's data value. */
  item: unknown;
  copy: boolean;
  /** True once the row has hopped out of its origin list. */
  hopped: boolean;
  /**
   * True while a refocus after a keyboard move is outstanding: a key that
   * falls to <body> meanwhile belongs to this lift.
   */
  focusPending?: boolean;
  origin: { list: ListEntry; index: number };
  liftedRowEl: HTMLElement | null;
  /** The lifted row's last known index in its holder. */
  index?: number;
}

export interface KeyboardRegistry {
  register(entry: ListEntry): () => void;
  has(entry: ListEntry): boolean;
  /** The registered entry whose list element is `el`, else null. */
  entryFor(el: HTMLElement): ListEntry | null;
  /** Whether `el` is (or was, before it unmounted) a SortableList's list element. */
  wasList(el: HTMLElement): boolean;
  lift: Lift | null;
  /** The list whose aria-live region spoke last (cleared when another speaks). */
  speaker: ListEntry | null;
  orderedLists(): ListEntry[];
  findHopTarget(from: ListEntry, dir: 1 | -1): ListEntry | null;
  listName(entry: ListEntry): string;
  /**
   * Whether another registered list could take a row hopped out of `entry`
   * by its group rules (`canHop`). Visibility and keyboard state are left
   * out: they change without notice.
   */
  hasHopPeer(entry: ListEntry): boolean;
  /** Tell every list that the lists it could reach may have changed (a group changed). */
  notifyPeers(): void;
  indexOfLift(): number;
  /**
   * Run `fire` (an `end` emit) in a task, after every write made so far and
   * whatever framework flush those writes scheduled (`afterFlush`). Pending
   * ends run in order; `flushEnds()` runs them now. `fire` gets the list to
   * emit from, chosen when it runs: `owner` (the list the row ended up in)
   * while it is mounted, else `fallback` (the list that emitted `start`)
   * while that one is, else nothing runs — an unmounted list never emits.
   * "Mounted" means registered: a list unregisters when it unmounts. A list
   * that is registered but out of the page (deactivated by Vue's
   * `<KeepAlive>`, or moved) is still mounted; since a framework may remove a
   * list's element a task before the cleanup that unregisters it (React's
   * passive effects), such a list gets one more flush to unregister before
   * its end runs.
   */
  deferEnd(fire: (host: ListEntry) => void, owner: ListEntry | null, fallback?: ListEntry | null): void;
  /** Run every pending `end` now (before a new drag or lift emits `start`). */
  flushEnds(): void;
}

interface Singleton {
  registry: KeyboardRegistry;
  counter: number;
}

const KEY = Symbol.for('rozie.sortable-list.keyboard.v1');

/**
 * Run `fn` after the work a framework scheduled for writes made so far:
 * microtasks (Vue, Svelte, React during a discrete event), timers, and
 * posted messages (React's scheduler renders in a MessageChannel task). A
 * `setTimeout(0)` alone runs before an earlier-posted message in Chrome, so it
 * hops once more through a fresh MessageChannel: posted messages run in the
 * order they were posted, so ours runs after one a framework posted first.
 */
export function afterFlush(fn: () => void): void {
  setTimeout(() => {
    if (typeof MessageChannel !== 'function') {
      fn();
      return;
    }
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      fn();
    };
    ch.port2.postMessage(null);
  }, 0);
}

// Composed-tree parent: slot assignment, then light/shadow parent, then host.
function composedParent(n: any): any {
  return n.assignedSlot ?? n.parentNode ?? n.host ?? null;
}

function chainOf(n: Node): Node[] {
  const out: Node[] = [];
  let c: any = n;
  while (c) {
    out.push(c);
    c = composedParent(c);
  }
  return out;
}

/** <0 when `a` precedes `b` in composed document order. */
export function composedCompare(a: Node, b: Node): number {
  if (a === b) return 0;
  const ca = chainOf(a);
  const cb = chainOf(b);
  const inB = new Map<Node, number>();
  cb.forEach((n, i) => inB.set(n, i));
  let ia = -1;
  let ib = -1;
  for (let i = 0; i < ca.length; i++) {
    const j = inB.get(ca[i]!);
    if (j !== undefined) {
      ia = i;
      ib = j;
      break;
    }
  }
  if (ia < 0) return 0; // disconnected: no defined order
  if (ia === 0) return -1; // a is an ancestor of b
  if (ib === 0) return 1;
  const childA = ca[ia - 1]!;
  const childB = cb[ib - 1]!;
  if (childA.parentNode && childA.parentNode === childB.parentNode) {
    const pos = childA.compareDocumentPosition(childB);
    return pos & 4 /* FOLLOWING */ ? -1 : pos & 2 /* PRECEDING */ ? 1 : 0;
  }
  // Different trees under the common ancestor (a host): shadow content
  // renders in place of the host's own children.
  const aShadow = (childA as any).host === ca[ia];
  const bShadow = (childB as any).host === cb[ib];
  if (aShadow !== bShadow) return aShadow ? -1 : 1;
  return 0;
}

/** True for an element node (not a shadow root, text or document). */
function isElement(n: any): n is Element {
  return n != null && n.nodeType === 1;
}

/** Whether `row` is a direct row of `listEl` carrying data-id `key`. */
function isLiftedRow(row: any, listEl: HTMLElement, key: string): boolean {
  return (
    isElement(row) &&
    row.classList.contains('rozie-sortable-item') &&
    row.parentNode === listEl &&
    row.getAttribute('data-id') === key
  );
}

/**
 * The row a handle belongs to: from the handle, the nearest `.rozie-sortable-item`
 * up the composed tree (slot assignment, then parent, then shadow host), or null.
 */
function rowOfHandle(handle: Element): Element | null {
  let m: any = composedParent(handle);
  while (m) {
    if (isElement(m) && m.classList.contains('rozie-sortable-item')) return m;
    m = composedParent(m);
  }
  return null;
}

/**
 * The element at or above `node` (composed tree) that matches the handle
 * selector, met before any other row: the handle `node` is at or inside, or
 * null (a press or focus inside a row but outside every handle, or on another
 * row's content).
 */
function handleAt(node: Node, selector: string): Element | null {
  let n: any = node;
  while (n) {
    if (isElement(n)) {
      if (safeMatches(n, selector)) return n;
      if (n.classList.contains('rozie-sortable-item')) return null;
    }
    n = composedParent(n);
  }
  return null;
}

/**
 * Whether `node` (where focus just landed) belongs to the lifted row's own
 * focus: the lift holder's row with data-id `liftKey` in row mode
 * (`handleSelector` null: the row element itself), or, in handle mode, the
 * handle in that row (`node` is at or inside an element matching
 * `handleSelector` whose row is the lifted one, reached without crossing another
 * row). Anything else — another row, other content of the lifted row, the list
 * element, a row of a list nested in the lifted row, no node — is focus that
 * left the lift. Pure DOM; no tag or type checks.
 */
export function liftOwnsFocus(
  node: Node | null,
  holderListEl: HTMLElement,
  liftKey: string,
  handleSelector: string | null,
): boolean {
  if (node == null) return false;
  if (handleSelector == null) return isLiftedRow(node, holderListEl, liftKey);
  const handle = handleAt(node, handleSelector);
  if (handle == null) return false;
  return isLiftedRow(rowOfHandle(handle), holderListEl, liftKey);
}

/**
 * Whether a pointer press at `node` is on the lifted row: in row mode on the
 * row or anything inside it (the row is what a pointer grabs), in handle mode
 * on the row's handle (as `liftOwnsFocus`). A press anywhere else ends the lift
 * as a drop.
 */
export function pressInsideLift(
  node: Node | null,
  holderListEl: HTMLElement,
  liftKey: string,
  handleSelector: string | null,
): boolean {
  if (node == null) return false;
  if (handleSelector != null) return liftOwnsFocus(node, holderListEl, liftKey, handleSelector);
  let n: any = node;
  while (n) {
    if (isLiftedRow(n, holderListEl, liftKey)) return true;
    n = composedParent(n);
  }
  return false;
}

export function isRenderable(el: HTMLElement): boolean {
  if (el.getClientRects().length === 0) return false;
  let n: any = el;
  while (n) {
    if (n.nodeType === 1) {
      if (
        n.hasAttribute('inert') ||
        n.hasAttribute('hidden') ||
        n.getAttribute('aria-hidden') === 'true'
      ) {
        return false;
      }
    }
    n = composedParent(n);
  }
  return true;
}

function contains(root: Node, target: Node): boolean {
  let n: any = target;
  while (n) {
    if (n === root) return true;
    n = composedParent(n);
  }
  return false;
}

export interface LiftRules {
  /** SortableJS `filter`: a selector list, or `(evt, target, sortable) => boolean`. */
  filter: unknown;
  /** SortableJS `draggable` selector (undefined: every row). */
  draggable: unknown;
  /** The SortableJS instance, passed to a function filter. */
  sortable: unknown;
}

function safeMatches(el: Element, sel: string): boolean {
  try {
    return el.matches(sel);
  } catch {
    return false;
  }
}

// The row's slot root: the one element its content is rendered in, when that
// element covers the row — the row's single element child, with no text (other
// than whitespace) beside it. A <slot> (Lit) is read through the nodes assigned
// to it. A row with several top-level elements, or text beside an element
// (`{{ label }} <button class="js-remove">`), has no slot root: none of its
// elements covers the row.
function slotRoots(row: Element): Element[] {
  const nodes: Node[] = [];
  for (const c of Array.from(row.childNodes)) {
    if (c.nodeType === 1 && (c as Element).tagName === 'SLOT' && typeof (c as HTMLSlotElement).assignedNodes === 'function') {
      nodes.push(...(c as HTMLSlotElement).assignedNodes({ flatten: true }));
    } else {
      nodes.push(c);
    }
  }
  const elements: Element[] = [];
  for (const n of nodes) {
    if (n.nodeType === 1) elements.push(n as Element);
    else if (n.nodeType === 3 && (n.textContent ?? '').trim() !== '') return [];
  }
  return elements.length === 1 ? elements : [];
}

// SortableJS filters a press with `closest(pressedElement, filter, list)`. A
// key press has no pressed element inside the row, so it counts as a press on
// the row itself, which a filter can mark directly or through the element the
// row's content is rendered in (its slot root, which covers the row). Any other
// control (a `.js-remove` button, an `input`), nested or beside other content,
// blocks only presses on it, so it does not block the row.
function rowHas(row: Element, sel: string): boolean {
  if (safeMatches(row, sel)) return true;
  return slotRoots(row).some((r) => safeMatches(r, sel));
}

/**
 * Whether a keyboard lift may start on `row`, by the rules SortableJS applies
 * to a pointer press: the row must match `draggable` (when set; a leading `>`
 * is SortableJS's child syntax), and must not be filtered. A selector filter
 * is a comma-separated list checked against the row and its slot roots (see
 * rowHas). A function filter is called as SortableJS calls it, with a
 * synthetic `{}` event and the row; if it throws (it read something the
 * synthetic event lacks), the row is not filtered.
 */
export function rowLiftable(row: HTMLElement, rules: LiftRules): boolean {
  const d = rules.draggable;
  if (typeof d === 'string' && d.trim() !== '') {
    const sel = d.trim()[0] === '>' ? d.trim().slice(1) : d.trim();
    let ok = true;
    try {
      ok = row.matches(sel);
    } catch {
      ok = true;
    }
    if (!ok) return false;
  }
  const f = rules.filter;
  if (typeof f === 'function') {
    try {
      return !f.call(rules.sortable, {}, row, rules.sortable);
    } catch {
      return true;
    }
  }
  if (typeof f === 'string' && f.trim() !== '') {
    for (const part of f.split(',')) {
      const sel = part.trim();
      if (sel !== '' && rowHas(row, sel)) return false;
    }
  }
  return true;
}

interface NormGroup {
  name: string | undefined;
  pull: unknown;
  put: unknown;
}

function norm(g: GroupOption): NormGroup | null {
  if (g == null) return null;
  if (typeof g === 'string') return { name: g, pull: undefined, put: undefined };
  return { name: g.name, pull: g.pull, put: g.put };
}

/**
 * Mirrors SortableJS group semantics: an absent `pull` means pull allowed;
 * an absent `put` means same-group-name only; `put: true` accepts any group;
 * a string / array `put` lists accepted source group names; `pull` may be
 * `false`, `'clone'`, or a list of target group names. Function-valued
 * pull/put cannot be evaluated without a drag event, so such hops are
 * unreachable by keyboard (a function on the source's put or target's pull is irrelevant to the hop).
 */
export function canHop(from: GroupOption, to: GroupOption): { ok: boolean; copy: boolean } {
  const no = { ok: false, copy: false };
  const f = norm(from);
  const t = norm(to);
  if (!f || !t) return no;
  for (const v of [f.pull, t.put]) if (typeof v === 'function') return no;
  const same = f.name != null && f.name === t.name;

  let copy = false;
  const pull = f.pull;
  if (pull === false) return no;
  if (pull === 'clone') copy = true;
  else if (typeof pull === 'string') {
    if (pull !== t.name) return no;
  } else if (Array.isArray(pull)) {
    if (!pull.includes(t.name)) return no;
  } else if (pull != null && pull !== true) return no;

  const put = t.put;
  if (put == null) {
    if (!same) return no;
  } else if (put === false) return no;
  else if (put === true) {
    /* any group */
  } else if (typeof put === 'string') {
    if (put !== f.name) return no;
  } else if (Array.isArray(put)) {
    if (!put.includes(f.name)) return no;
  } else return no;

  return { ok: true, copy };
}

function createState(): Singleton {
  const entries = new Set<ListEntry>();
  const pendingEnds: Array<{
    fire: (host: ListEntry) => void;
    owner: ListEntry | null;
    fallback: ListEntry | null;
    /**
     * Set once this end waits a flush for an out-of-page list to unregister:
     * the token of that flush's callback, the only run that may fire it from
     * a task (another end's earlier-scheduled run must not hurry it).
     */
    waited: object | null;
  }> = [];
  // Run pending ends in order. `now` (a new drag or lift starting) runs them
  // all; from a task, an end whose host would be a registered list that is
  // out of the page waits one more flush first (see deferEnd). `token` names
  // the waiting end a run was scheduled for.
  const runEnds = (now: boolean, token: object | null = null) => {
    while (pendingEnds.length > 0) {
      const p = pendingEnds[0]!;
      if (!now && p.waited != null && p.waited !== token) return;
      const host = entries.has(p.owner!) ? p.owner! : entries.has(p.fallback!) ? p.fallback! : null;
      if (host != null && !now && p.waited == null && host.el != null && host.el.isConnected === false) {
        const wait = {};
        p.waited = wait;
        afterFlush(() => runEnds(false, wait));
        return;
      }
      pendingEnds.shift();
      if (host != null) p.fire(host);
    }
  };
  const known = new WeakSet<HTMLElement>();
  const registry: KeyboardRegistry = {
    lift: null,
    speaker: null,
    register(entry) {
      entries.add(entry);
      if (entry.el) known.add(entry.el);
      // An ungrouped list can hop nowhere and take no hop: registering or
      // leaving changes nobody's answer (its own starts, and stays, false).
      if (norm(entry.group()) != null) registry.notifyPeers();
      return () => {
        if (!entries.delete(entry)) return;
        if (registry.lift && registry.lift.holder === entry) registry.lift = null;
        if (registry.speaker === entry) registry.speaker = null;
        if (norm(entry.group()) != null) registry.notifyPeers();
      };
    },
    hasHopPeer(entry) {
      const from = entry.group();
      if (norm(from) == null) return false;
      for (const e of entries) {
        if (e !== entry && canHop(from, e.group()).ok) return true;
      }
      return false;
    },
    notifyPeers() {
      // Each list's group is read once per sweep (reads may be reactive
      // proxies or signals); an ungrouped list is answered without a scan.
      const all = [...entries].map((e) => ({ e, g: e.group() }));
      for (const { e, g } of all) {
        if (e.peersChanged == null) continue;
        let peer = false;
        if (norm(g) != null) {
          for (const o of all) {
            if (o.e !== e && canHop(g, o.g).ok) {
              peer = true;
              break;
            }
          }
        }
        e.peersChanged(peer);
      }
    },
    has(entry) {
      return entries.has(entry);
    },
    entryFor(el) {
      for (const e of entries) if (e.el === el) return e;
      return null;
    },
    wasList(el) {
      return el != null && known.has(el);
    },
    orderedLists() {
      return [...entries].sort((x, y) => composedCompare(x.el, y.el));
    },
    findHopTarget(from, dir) {
      const all = registry.orderedLists();
      const at = all.indexOf(from);
      if (at < 0) return null;
      const lifted = registry.lift?.liftedRowEl ?? null;
      for (let i = at + dir; i >= 0 && i < all.length; i += dir) {
        const cand = all[i]!;
        if (!cand.keyboardEnabled()) continue;
        if (!canHop(from.group(), cand.group()).ok) continue;
        if (!isRenderable(cand.el)) continue;
        if (lifted && contains(lifted, cand.el)) continue;
        return cand;
      }
      return null;
    },
    listName(entry) {
      const label = entry.label();
      if (label != null) return label;
      const gname = norm(entry.group())?.name ?? null;
      const peers = registry
        .orderedLists()
        .filter((e) => (norm(e.group())?.name ?? null) === gname);
      return `list ${peers.indexOf(entry) + 1} of ${peers.length}`;
    },
    indexOfLift() {
      const l = registry.lift;
      if (!l) return -1;
      const items = l.holder.items();
      let i = items.findIndex((it, j) => l.holder.keyOf(it, j) === l.key);
      if (i >= 0) {
        // Found by key: the consumer may have swapped in a new object with
        // the same key, so follow it.
        l.item = items[i];
      } else {
        // Not by key: the consumer may have re-keyed the lifted object
        // itself. Find it by reference and adopt its new key.
        i = items.indexOf(l.item);
        if (i < 0) return -1;
        l.key = l.holder.keyOf(items[i], i);
      }
      l.index = i;
      return i;
    },
    deferEnd(fire, owner, fallback = null) {
      pendingEnds.push({ fire, owner, fallback, waited: null });
      afterFlush(() => runEnds(false));
    },
    flushEnds() {
      runEnds(true);
    },
  };
  return { registry, counter: 0 };
}

function state(): Singleton {
  const g = globalThis as any;
  return (g[KEY] ??= createState());
}

export function getKeyboardRegistry(): KeyboardRegistry {
  return state().registry;
}

export function nextInstructionsId(): string {
  return 'rozie-sortable-instructions-' + ++state().counter;
}
