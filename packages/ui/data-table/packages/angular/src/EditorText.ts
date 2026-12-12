import { Component, DestroyRef, ElementRef, NgZone, ViewEncapsulation, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { rozieAttr as __rozieAttr, rozieDisplay as __rozieDisplay } from '@rozie/runtime-angular';

@Component({
  selector: 'rozie-editor-text',
  standalone: true,
  template: `

    <input #inputEl class="rdt-cell-editor" type="text" data-editing-cell="" [attr.aria-label]="rozieAttr(a11yLabel())" [value]="draftValue()" (input)="onInput($event)" (keydown)="onKeydown($event)" (focus)="onFocus($event)" (blur)="onBlur()" />

  `,
  styles: [`
    :host(rozie-editor-text) { display: contents; }
  `],
})
export class EditorText {
  private __rozieNgZone = inject(NgZone);
  /**
   * The column id (mirrors the `#editor` slot scope). Used as the input `aria-label` fallback.
   */
  columnId: import('@angular/core').InputSignal<string> = input<string>('');
  /**
   * The table-core column object (opaque passthrough from the `#editor` slot scope).
   */
  column: import('@angular/core').InputSignal<unknown | null> = input<unknown | null>(null);
  /**
   * The consumer's row data object (opaque passthrough from the `#editor` slot scope).
   */
  row: import('@angular/core').InputSignal<unknown | null> = input<unknown | null>(null);
  /**
   * The current cell value the editor seeds its local draft from (setup-once).
   */
  value: import('@angular/core').InputSignal<unknown | null> = input<unknown | null>(null);
  /**
   * `(value) => void` — commit the edited cell value (from the `#editor` slot scope). Null-guarded at call sites.
   */
  commit: import('@angular/core').InputSignal<((...args: any[]) => any) | null> = input<((...args: any[]) => any) | null>(null);
  /**
   * `() => void` — revert the edit and close the editor (from the `#editor` slot scope). Null-guarded at call sites.
   */
  cancel: import('@angular/core').InputSignal<((...args: any[]) => any) | null> = input<((...args: any[]) => any) | null>(null);
  /**
   * Focus this editor's primary input when true — the host sets it for the one editor that should hold focus; reactive.
   */
  autofocus: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * The text the user typed to open this editor, from the `#editor` slot scope. A string starts the draft from it instead of `value`, with the caret at the end; `null` (the default) starts from `value`.
   */
  typedText: import('@angular/core').InputSignal<string | null> = input<string | null>(null);
  /**
   * The column's human header, forwarded by the slot scope — used as the control's accessible name in place of the internal column id.
   */
  columnLabel: import('@angular/core').InputSignal<string> = input<string>('');
  draft = signal('');
  touched = signal(false);
  inputEl = viewChild<ElementRef<HTMLInputElement>>('inputEl');
  private __rozieWatchInitial_0 = true;

  constructor() {
    effect(() => { const __watchVal = (() => this.autofocus())(); untracked(() => { if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (v) this.inputEl()?.nativeElement?.focus();
    })(__watchVal)); }); });
  }

  ngAfterViewInit() {
    this.__rozieNgZone.runOutsideAngular(() => {
      if (this.autofocus()) this.inputEl()?.nativeElement?.focus();
    });
  }

  // Seed the draft once at setup from the incoming value (setup-once, NOT in the
  // template). Normalize null/undefined to '' so the input value binds to a string.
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
  typedOpen = () => typeof this.typedText() === 'string';
  draftValue = () => this.touched() ? this.draft() : this.typedOpen() ? String(this.typedText()) : this.value() != null ? String(this.value()) : '';
  // 0.11.0: once the input has focus the typed text is the user's draft — it stops following the
  // prop — and the caret goes to its end (no select-all), as on the built-in editors.
  onFocus = (e: any) => {
    if (this.touched() || !this.typedOpen()) return;
    const text = String(this.typedText());
    this.draft.set(text);
    this.touched.set(true);
    const el = e ? e.target : null;
    if (el && el.setSelectionRange) {
      const end = text.length;
      try {
        el.setSelectionRange(end, end);
      } catch (err: any) {}
    }
  };
  // Untyped handler param neutralizes to `any`, so reading e.target.value typechecks
  // ×6 (the global-filter idiom). Never inline `$data.x = $event.target.value`.
  onInput = (e: any) => {
    this.draft.set(e && e.target ? e.target.value : '');
    this.touched.set(true);
  };
  // commit/cancel are Function props (default null) — guard before calling.
  // C-08: an untouched editor commits the stored value as it is (a number 5 or a null stays
  // itself; the text draft would have committed "5" / ""), which the host sees as no change.
  doCommit = () => {
    const __commit = this.commit();
    __commit && __commit(this.touched() ? this.draft() : this.typedOpen() ? this.draftValue() : this.value());
  };
  doCancel = () => {
    const __cancel = this.cancel();
    __cancel && __cancel();
  };
  onKeydown = (e: any) => {
    // C-17: a key that is part of an IME composition (the Enter that confirms a candidate) is the IME's.
    if (e && (e.isComposing || e.nativeEvent && e.nativeEvent.isComposing || e.keyCode === 229)) return;
    if (e && e.key === 'Enter') {
      e.preventDefault();
      this.doCommit();
    } else if (e && e.key === 'Escape') {
      e.preventDefault();
      this.doCancel();
    }
  };
  onBlur = () => {
    this.doCommit();
  };
  // Editor-owns-focus contract: focus OUR OWN input when the host says we should hold focus.
  // $onMount covers the initial open (autofocus already true on first render); the LAZY $watch
  // (NOT { immediate: true } — an immediate watch fires PRE-mount, null ref on Lit/Solid) covers
  // a REACTIVE refocus while already mounted (e.g. a row-mode validation failure that flips
  // autofocus back onto this already-open drop-in).
  // C-11 — the accessible name must be the column's HUMAN header, not its internal id.
  // `columnId` is a lookup key (`unit_price`, `col_3`); a screen reader announcing it is
  // reading an implementation detail aloud. table-core keeps the authored header on
  // `column.columnDef.header`, which is a string for every declarative `<Column header>`;
  // a header rendered by a function has no static text, so fall back to the id rather
  // than invent one.
  a11yLabel = () => {
    const __columnLabel = this.columnLabel();
    if (typeof __columnLabel === 'string' && __columnLabel !== '') return __columnLabel;
    return this.columnId();
  };

  rozieDisplay(v: unknown): string { return __rozieDisplay(v); }

  rozieAttr(v: unknown): string | null { return __rozieAttr(v); }
}

export default EditorText;
