import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { clsx, rozieAttr, rozieDisplay, useControllableState } from '@rozie/runtime-react';
import './Tags.css';
import './Tags.global.css';

interface TagCtx { tag: any; index: any; remove: any; }

interface TagsProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'modelValue' | 'defaultModelValue' | 'onModelValueChange' | 'delimiters' | 'allowDuplicates' | 'max' | 'disabled' | 'readonly' | 'validate' | 'placeholder' | 'ariaLabel' | 'onChange' | 'onAdd' | 'onRemove' | 'renderTag' | 'slots' | 'children' | 'dangerouslySetInnerHTML'> {
  /**
   * The committed tokens — `model: true`, so a commit/remove/paste writes a **fresh** array back through `r-model:modelValue` (uncontrolled fallback `[]`). Because it is the sole model prop, the Angular output is a `ControlValueAccessor` (`[formControl]` / `[(ngModel)]` bind directly).
   * @example
   * <Tags modelValue={skills} onModelValueChange={setSkills} placeholder="Add a skill…" />
   */
  modelValue?: any[];
  defaultModelValue?: any[];
  onModelValueChange?: (modelValue: any[]) => void;
  /**
   * The keys that commit the current draft as a token (matched against the key event's `key`). Default `[',', 'Enter']`. Non-`'Enter'` entries also act as the split characters when pasting bulk text: a paste containing one is split and every part is added, and the parts that are rejected (by `validate` or `max`) are inserted at the caret, so the typed draft is kept. A paste with no split character is ordinary text. Use e.g. `[' ', 'Enter']` for a space-delimited input.
   */
  delimiters?: any[];
  /**
   * Allow the same token value to be added more than once. Defaults to `false` — a candidate equal (case-sensitive) to an existing token is silently rejected on commit. Set `true` to permit duplicates.
   */
  allowDuplicates?: boolean;
  /**
   * Maximum number of tokens. Once the list reaches `max`, the input is disabled and further adds (type, paste, programmatic) are rejected. `null` (the default) means unlimited.
   */
  max?: (number) | null;
  /**
   * Disable the whole control — the text input is disabled, every remove button is disabled, and no token can be added or removed. Also sets the Angular CVA disabled state.
   */
  disabled?: boolean;
  /**
   * Render the tokens read-only — they remain visible but cannot be added or removed, and the text input is hidden. Unlike `disabled` it carries no disabled styling, so it reads as a display of committed values.
   */
  readonly?: boolean;
  /**
   * Optional per-token validator / normalizer. Called with `(candidate, tokens)` for each commit; return a (possibly normalized) **string** to accept it, or a falsy value (`false` / `null` / `""`) to reject the candidate. Runs before the dedup + `max` checks. Example: `v => /^\S+@\S+$/.test(v) ? v.toLowerCase() : false` for emails.
   * @example
   * validate: (v) => (v.length >= 2 ? v.trim() : false)
   */
  validate?: ((...args: any[]) => any) | null;
  /**
   * Placeholder text for the inline text input (e.g. `"Add a tag…"`).
   */
  placeholder?: string;
  /**
   * Accessible name for the whole control (`role="group"`). The inline text input is labelled with the same name so assistive tech announces what is being entered. A visually-hidden live region announces the current token count on change.
   */
  ariaLabel?: (string) | null;
  onChange?: (...args: any[]) => void;
  onAdd?: (...args: any[]) => void;
  onRemove?: (...args: any[]) => void;
  renderTag?: (ctx: TagCtx) => ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

export interface TagsHandle {
  clear: (...args: any[]) => any;
  focus: (...args: any[]) => any;
}

const Tags = forwardRef<TagsHandle, TagsProps>(function Tags(_props: TagsProps, ref): JSX.Element {
  const __defaultDelimiters = useState(() => (() => [',', 'Enter'])())[0];
  const props: Omit<TagsProps, 'delimiters' | 'allowDuplicates' | 'max' | 'disabled' | 'readonly' | 'validate' | 'placeholder' | 'ariaLabel'> & { delimiters: any[]; allowDuplicates: boolean; max: (number) | null; disabled: boolean; readonly: boolean; validate: ((...args: any[]) => any) | null; placeholder: string; ariaLabel: (string) | null } = {
    ..._props,
    delimiters: _props.delimiters ?? __defaultDelimiters,
    allowDuplicates: _props.allowDuplicates ?? false,
    max: _props.max ?? null,
    disabled: _props.disabled ?? false,
    readonly: _props.readonly ?? false,
    validate: _props.validate ?? null,
    placeholder: _props.placeholder ?? '',
    ariaLabel: _props.ariaLabel ?? null,
  };
  const attrs: Record<string, unknown> = (() => {
    const { modelValue, delimiters, allowDuplicates, max, disabled, readonly, validate, placeholder, ariaLabel, defaultValue, onModelValueChange, defaultModelValue, onChange, onAdd, onRemove, renderTag, slots, ...rest } = _props as TagsProps & Record<string, unknown>;
    void modelValue; void delimiters; void allowDuplicates; void max; void disabled; void readonly; void validate; void placeholder; void ariaLabel; void defaultValue; void onModelValueChange; void defaultModelValue; void onChange; void onAdd; void onRemove; void renderTag; void slots;
    return rest;
  })();
  const [modelValue, setModelValue] = useControllableState({
    value: props.modelValue,
    defaultValue: props.defaultModelValue ?? (() => [])(),
    onValueChange: props.onModelValueChange,
  });
  const _onAddRef = useRef(props.onAdd);
  _onAddRef.current = props.onAdd;
  const _onChangeRef = useRef(props.onChange);
  _onChangeRef.current = props.onChange;
  const _onRemoveRef = useRef(props.onRemove);
  _onRemoveRef.current = props.onRemove;
  const [draft, setDraft] = useState('');
  const root = useRef<HTMLDivElement | null>(null);

  // ---- derived view (plain functions, uniform ×6) ------------------------
  // The committed tokens, normalized to a string[].
  const tokens = useCallback(() => Array.isArray(modelValue) ? modelValue : [], [modelValue]);
  // The configured commit keys, normalized to a string[].
  function commitKeys() {
    return Array.isArray(props.delimiters) ? props.delimiters : [',', 'Enter'];
  }

  // The non-Enter delimiters act as split characters for paste.
  function splitChars() {
    return commitKeys().filter((k: any) => k !== 'Enter');
  }

  // Whether the control has reached its token cap.
  function atMax() {
    return typeof props.max === 'number' && tokens().length >= props.max;
  }

  // Whether new input is accepted at all.
  function canEdit() {
    return !props.disabled && !props.readonly;
  }

  // ---- write funnel (single $emit site) ----------------------------------
  // Write the model and emit change. Every committed-list mutation funnels here.
  function commitTokens(next: any) {
    setModelValue(next);
    _onChangeRef.current && _onChangeRef.current({
      value: next
    });
  }

  // ---- add / remove ------------------------------------------------------
  // Normalize → validate → dedup → cap ONE candidate against the running list
  // `cur`. Returns `{ value }` to add, or `value: null` with a reason: 'duplicate' (already a
  // token — dropping it loses nothing) or 'rejected' (empty, invalid or over the
  // cap).
  function candidateFor(raw: any, cur: any) {
    let candidate = String(raw == null ? '' : raw).trim();
    if (!candidate) return {
      value: null,
      reject: 'rejected'
    };
    if (typeof props.validate === 'function') {
      const result = props.validate(candidate, cur);
      if (!result) return {
        value: null,
        reject: 'rejected'
      };
      candidate = String(result);
      if (!candidate) return {
        value: null,
        reject: 'rejected'
      };
    }
    if (!props.allowDuplicates && cur.indexOf(candidate) !== -1) return {
      value: null,
      reject: 'duplicate'
    };
    if (typeof props.max === 'number' && cur.length >= props.max) return {
      value: null,
      reject: 'rejected'
    };
    return {
      value: candidate,
      reject: ''
    };
  }

  // Add every raw candidate in order: ONE model write (commitTokens) with the
  // accumulated list, then one `add` per added token with the running list as of
  // that token. Accumulating locally matters: re-reading `tokens()` between adds
  // in one handler sees the pre-write list on React (and on Vue until the next
  // tick), so a multi-part paste used to keep only its last part. Returns the
  // added tokens and the raw candidates that were rejected (duplicates are neither).
  function addTokens(raws: any) {
    if (!canEdit()) return {
      added: [],
      rejected: raws.slice()
    };
    let next = tokens();
    const added = [];
    const snapshots = [];
    const rejected = [];
    for (let i = 0; i < raws.length; i++) {
      const r = candidateFor(raws[i], next);
      if (r.value === null) {
        if (r.reject === 'rejected') rejected.push(raws[i]);
        continue;
      }
      next = next.concat([r.value]);
      added.push(r.value);
      snapshots.push(next);
    }
    if (added.length > 0) commitTokens(next);
    for (let i = 0; i < added.length; i++) {
      _onAddRef.current && _onAddRef.current({
        value: added[i],
        tokens: snapshots[i]
      });
    }
    return {
      added,
      rejected
    };
  }

  // Add one candidate. Returns true if it was added (so the caller can clear the
  // draft).
  function addToken(raw: any) {
    return addTokens([raw]).added.length === 1;
  }

  // Remove the token at `idx`, commit, and emit remove.
  const removeAt = useCallback((idx: any) => {
    if (!canEdit()) return;
    const cur = tokens();
    if (idx < 0 || idx >= cur.length) return;
    const removed = cur[idx];
    const next = cur.slice(0, idx).concat(cur.slice(idx + 1));
    commitTokens(next);
    _onRemoveRef.current && _onRemoveRef.current({
      value: removed,
      index: idx,
      tokens: next
    });
  }, [canEdit, commitTokens, tokens]);
  // ---- focus (container ref, post-mount only) ----------------------------
  // Read $refs.root only here / in $onMount / in $expose verbs (post-mount →
  // ROZ123-safe). querySelector reaches the input inside Lit's shadow root too.
  function focusTheInput() {
    const root$local = root.current;
    if (!root$local) return;
    const el = root$local.querySelector('input');
    if (el) el.focus();
  }

  // ---- input handlers ----------------------------------------------------
  // Mirror the typed text into the draft buffer. Capture the fresh local value
  // (do NOT re-read $data.draft in the same handler — React setState is async and
  // would read the pre-write value).
  const onInput = useCallback((e: any) => {
    setDraft(e && e.target ? e.target.value : '');
  }, []);
  // A delimiter key commits the current draft; Backspace in an empty input
  // deletes the previous token.
  const onKeydown = useCallback((e: any) => {
    if (!canEdit()) return;
    const key = e ? e.key : '';
    const value = e && e.target ? e.target.value : '';
    if (commitKeys().indexOf(key) !== -1) {
      if (e) e.preventDefault();
      if (addToken(value)) setDraft('');
      return;
    }
    if (key === 'Backspace' && value === '') {
      const cur = tokens();
      if (cur.length > 0) {
        if (e) e.preventDefault();
        removeAt(cur.length - 1);
      }
    }
  }, [addToken, canEdit, commitKeys, removeAt, tokens]);
  // Commit any leftover draft when the input loses focus (a common chips UX).
  const onBlur = useCallback((e: any) => {
    if (!canEdit()) return;
    const value = e && e.target ? e.target.value : '';
    if (value && addToken(value)) setDraft('');
  }, [addToken, canEdit]);
  // insertAtCaret(el, text): insert `text` into the input at the caret, replacing
  // the selection — what an ordinary paste does — and leave the caret after it.
  // The element is written directly too: Angular skips a `[value]` write when the
  // bound value equals the last RENDERED one.
  function insertAtCaret(el: any, text: any) {
    const cur = el && typeof el.value === 'string' ? el.value : String(draft);
    const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : cur.length;
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : start;
    const next = cur.slice(0, start) + text + cur.slice(end);
    setDraft(next);
    if (el && typeof el.value === 'string' && el.value !== next) el.value = next;
    const caret = start + text.length;
    if (el && typeof el.setSelectionRange === 'function') el.setSelectionRange(caret, caret);
  }

  // Paste: text containing a delimiter character is split on them and bulk-added;
  // the parts that are rejected (invalid, or over `max`) are inserted at the caret
  // as an ordinary paste would be, so the typed draft is kept. Text with no
  // delimiter is an ordinary paste into the draft (the browser handles it).
  const onPaste = useCallback((e: any) => {
    if (!canEdit()) return;
    const text = e && e.clipboardData && e.clipboardData.getData('text') || '';
    const seps = splitChars();
    let hasSep = false;
    for (let s = 0; s < seps.length; s++) {
      if (text.indexOf(seps[s]) !== -1) hasSep = true;
    }
    if (!hasSep) return;
    if (e) e.preventDefault();
    let parts = [text];
    // Split on every separator char in turn.
    for (let s = 0; s < seps.length; s++) {
      const sep = seps[s];
      const out = [];
      for (let p = 0; p < parts.length; p++) {
        const pieces = String(parts[p]).split(sep);
        for (let q = 0; q < pieces.length; q++) out.push(pieces[q]);
      }
      parts = out;
    }
    const trimmed = parts.map((p: any) => String(p).trim()).filter((p: any) => p.length > 0);
    const rejected = addTokens(trimmed).rejected;
    if (rejected.length > 0) insertAtCaret(e ? e.target : null, rejected.join(seps[0] + ' '));
  }, [addTokens, canEdit, insertAtCaret, splitChars]);
  // ---- per-element attribute helpers -------------------------------------
  function removeLabel(t: any) {
    return 'Remove ' + String(t);
  }
  function countLabel() {
    const n = tokens().length;
    return n === 1 ? '1 tag' : n + ' tags';
  }

  // ---- lifecycle + imperative handle -------------------------------------
  // clear() — remove every token (emits change with []) and focus the input.
  function clear() {
    commitTokens([]);
    setDraft('');
    focusTheInput();
  }
  // focus() — move DOM focus to the text input. DELIBERATELY overrides the
  // inherited HTMLElement.focus on the Lit custom element (warn-only ROZ137,
  // accepted — the public focus() handle is the intended semantics; otp/slider
  // precedent, consistent with NumberField which also exposes `focus`).
  function focus() {
    return focusTheInput();
  }

  const _rozieExposeRef = useRef({ clear, focus });
  _rozieExposeRef.current = { clear, focus };
  useImperativeHandle(ref, () => ({ clear: (...args: Parameters<typeof clear>): ReturnType<typeof clear> => flushSync(() => _rozieExposeRef.current.clear(...args)), focus: (...args: Parameters<typeof focus>): ReturnType<typeof focus> => flushSync(() => _rozieExposeRef.current.focus(...args)) }), []);

  return (
    <>
    <div ref={root} role="group" aria-label={rozieAttr(props.ariaLabel)} {...attrs} className={clsx(clsx("rozie-tags", { "rozie-tags--disabled": props.disabled, "rozie-tags--readonly": props.readonly }), (attrs.className as string | undefined))} data-rozie-s-64848f8e="">
      <ul className={"rozie-tags-list"} data-rozie-s-64848f8e="">
        {tokens().map((t) => <li key={t + ':' + tokens().indexOf(t)} className={"rozie-tags-chip"} data-rozie-s-64848f8e="">
          {(props.renderTag ?? props.slots?.['tag']) ? ((props.renderTag ?? props.slots?.['tag']) as Function)({ tag: t, index: tokens().indexOf(t), remove: () => removeAt(tokens().indexOf(t)) }) : <><span className={"rozie-tags-chip__label"} data-rozie-s-64848f8e="">{rozieDisplay(t)}</span>{!!(!props.readonly) && <button type="button" className={"rozie-tags-chip__remove"} disabled={!!props.disabled} aria-label={rozieAttr(removeLabel(t))} onClick={($event) => { removeAt(tokens().indexOf(t)); }} data-rozie-s-64848f8e="">×</button>}</>}
        </li>)}
      </ul>

      {!!(!props.readonly) && <input className={"rozie-tags-input"} type="text" autoComplete="off" autoCapitalize="off" value={draft} placeholder={props.placeholder} disabled={!!props.disabled || !!atMax()} aria-label={rozieAttr(props.ariaLabel)} aria-disabled={!!props.disabled} onInput={($event) => { onInput($event); }} onKeyDown={($event) => { onKeydown($event); }} onPaste={($event) => { onPaste($event); }} onBlur={($event) => { onBlur($event); }} data-rozie-s-64848f8e="" />}

      <span className={"rozie-tags-count"} aria-live="polite" data-rozie-s-64848f8e="">{rozieDisplay(countLabel())}</span>
    </div>
    </>
  );
});
export default Tags;
