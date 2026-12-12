import type { JSX } from 'solid-js';
import { createEffect, createSignal, mergeProps, on, onMount, splitProps, untrack } from 'solid-js';
import { rozieAttr } from '@rozie/runtime-solid';
import { parseNumberDraft } from './helpers/numberDraft';

// Seed the draft string once from the incoming value (setup-once).
// ── N-04: the draft is DERIVED, not seeded setup-once ───────────────────────────────────
// A top-level `$data.draft = <read of $props.x>` is setup-once, and on ANGULAR the emitter
// places setup-once statements in the CONSTRUCTOR, where an `input()` signal still returns its
// DEFAULT — Angular sets inputs after construction. Measured on the sibling EditorDate: it
// opened EMPTY on angular for every row while vue and lit seeded correctly. Reading the prop
// through a derived function is correct on all six by construction, with no flash of an empty
// control on the fine-grained targets and no per-target branch — the pattern `FilterSelect`
// already uses (`selectValue()`), which is why FilterSelect was the one drop-in unaffected.
// `touched` keeps the live prop read from overwriting the user once they start typing.
// 0.11.0: a typed opening (`typedText` a string) starts the draft from the typed text instead.

interface EditorNumberProps {
  /**
   * The column id (mirrors the `#editor` slot scope). Used as the input `aria-label`.
   */
  columnId?: string;
  /**
   * The table-core column object (opaque passthrough from the `#editor` slot scope).
   */
  column?: (unknown) | null;
  /**
   * The consumer's row data object (opaque passthrough from the `#editor` slot scope).
   */
  row?: (unknown) | null;
  /**
   * The current cell value the local draft string seeds from (setup-once).
   */
  value?: (unknown) | null;
  /**
   * `(value) => void` — commit the cell. The text draft is parsed at commit time: an empty/whitespace draft commits `null`, a number (`-5`, `.5`, `1e3`) commits that number, and text that is not a number cancels the edit instead (never `NaN`). Null-guarded at call sites.
   */
  commit?: ((...args: any[]) => any) | null;
  /**
   * `() => void` — revert the edit (Escape). Null-guarded at call sites.
   */
  cancel?: ((...args: any[]) => any) | null;
  /**
   * Focus this editor's primary control when true — the host sets it for the one editor that should hold focus; reactive.
   */
  autofocus?: boolean;
  /**
   * The text the user typed to open this editor, from the `#editor` slot scope. A string starts the draft from it instead of `value`, with the caret at the end; `null` (the default) starts from `value`.
   */
  typedText?: (string) | null;
  /**
   * The column's human header, forwarded by the slot scope — used as the control's accessible name in place of the internal column id.
   */
  columnLabel?: string;
}

export default function EditorNumber(_props: EditorNumberProps): JSX.Element {
  const _merged = mergeProps({ columnId: '', column: null, row: null, value: null, commit: null, cancel: null, autofocus: false, typedText: null, columnLabel: '' }, _props);
  const [local, attrs] = splitProps(_merged, ['columnId', 'column', 'row', 'value', 'commit', 'cancel', 'autofocus', 'typedText', 'columnLabel']);

  const [draft, setDraft] = createSignal('');
  const [touched, setTouched] = createSignal(false);
  createEffect(on(() => (() => local.autofocus)(), (v) => untrack(() => ((v: any) => {
    if (v) inputElRef?.focus();
  })(v)), { defer: true }));
  onMount(() => {
    if (local.autofocus) inputElRef?.focus();
  });
  let inputElRef: HTMLElement | null = null;

  // Seed the draft string once from the incoming value (setup-once).
  // ── N-04: the draft is DERIVED, not seeded setup-once ───────────────────────────────────
  // A top-level `$data.draft = <read of $props.x>` is setup-once, and on ANGULAR the emitter
  // places setup-once statements in the CONSTRUCTOR, where an `input()` signal still returns its
  // DEFAULT — Angular sets inputs after construction. Measured on the sibling EditorDate: it
  // opened EMPTY on angular for every row while vue and lit seeded correctly. Reading the prop
  // through a derived function is correct on all six by construction, with no flash of an empty
  // control on the fine-grained targets and no per-target branch — the pattern `FilterSelect`
  // already uses (`selectValue()`), which is why FilterSelect was the one drop-in unaffected.
  // `touched` keeps the live prop read from overwriting the user once they start typing.
  // 0.11.0: a typed opening (`typedText` a string) starts the draft from the typed text instead.
  function typedOpen() {
    return typeof local.typedText === 'string';
  }
  function draftValue() {
    return touched() ? draft() : typedOpen() ? String(local.typedText) : local.value != null ? String(local.value) : '';
  }

  // 0.11.0: once the input has focus the typed text is the user's draft — it stops following the
  // prop — and the caret goes to its end (no select-all), as on the built-in editors.
  function onFocus(e: any) {
    if (touched() || !typedOpen()) return;
    const text = String(local.typedText);
    setDraft(text);
    setTouched(true);
    const el = e ? e.target : null;
    if (el && el.setSelectionRange) {
      const end = text.length;
      try {
        el.setSelectionRange(end, end);
      } catch (err: any) {}
    }
  }
  function onInput(e: any) {
    setDraft(e && e.target ? e.target.value : '');
    setTouched(true);
  }

  // Parse the text draft at commit time (X-7, X-8, C-10). The input is a TEXT input: a number input
  // reads back '' for the partial input on the way to a number ('-', '.', '1e'), so '-5' committed 5
  // and '-' + Enter cleared the cell. It carries no inputmode: the iOS decimal keypad has no minus
  // key and no "e", so negatives and exponents could not be typed there. An empty draft
  // commits null; a complete number commits it; anything else is not a number and commits the stored
  // value unchanged (final fix wave A2): a single-cell edit closes with no write and no event, and
  // in a full-row edit only this field keeps its stored value — cancel() there would discard the
  // whole row and its other drafts.
  function doCommit() {
    if (!local.commit) return;
    // C-08: an untouched editor commits the stored value as it is — a stored "5" or an undefined is
    // not rewritten to 5 / null by a bare Enter or blur (the host sees no change).
    if (!touched() && !typedOpen()) {
      local.commit(local.value);
      return;
    }
    const parsed = parseNumberDraft(draftValue());
    if (parsed.ok) local.commit(parsed.value);else local.commit(local.value);
  }
  function doCancel() {
    local.cancel && local.cancel();
  }
  function onKeydown(e: any) {
    // C-17: a key that is part of an IME composition (the Enter that confirms a candidate) is the IME's.
    if (e && (e.isComposing || e.nativeEvent && e.nativeEvent.isComposing || e.keyCode === 229)) return;
    if (e && e.key === 'Enter') {
      e.preventDefault();
      doCommit();
    } else if (e && e.key === 'Escape') {
      e.preventDefault();
      doCancel();
    }
  }
  function onBlur() {
    doCommit();
  }

  // C-11 — the accessible name must be the column's HUMAN header, not its internal id.
  // `columnId` is a lookup key (`unit_price`, `col_3`); a screen reader announcing it is
  // reading an implementation detail aloud. table-core keeps the authored header on
  // `column.columnDef.header`, which is a string for every declarative `<Column header>`;
  // a header rendered by a function has no static text, so fall back to the id rather
  // than invent one.
  function a11yLabel() {
    if (typeof local.columnLabel === 'string' && local.columnLabel !== '') return local.columnLabel;
    return local.columnId;
  }

  // C-02 / editor-owns-focus: focus OUR OWN control when the host says we should hold it.
  // $onMount covers the initial open (autofocus is already true on first render); the LAZY
  // $watch (NOT { immediate: true } — an immediate watch fires PRE-mount and sees a null
  // ref on Lit/Solid) covers a REACTIVE refocus while already mounted, e.g. a row-mode
  // validation failure flipping autofocus back onto this already-open drop-in.

  return (
    <>
    <input type="text" data-editing-cell="" aria-label={rozieAttr(a11yLabel())} ref={(el) => { inputElRef = el as HTMLElement; }} class={"rdt-cell-editor"} value={draftValue()} onInput={($event: InputEvent & { currentTarget: HTMLInputElement; target: Element }) => { onInput($event); }} onKeyDown={($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: Element }) => { onKeydown($event); }} onFocus={($event: FocusEvent & { currentTarget: HTMLInputElement; target: Element }) => { onFocus($event); }} onBlur={($event: FocusEvent & { currentTarget: HTMLInputElement; target: Element }) => { onBlur(); }} data-rozie-s-b2792b32="" />
    </>
  );
}
