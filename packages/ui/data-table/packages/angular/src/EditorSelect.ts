import { Component, DestroyRef, ElementRef, NgZone, ViewEncapsulation, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { rozieAttr as __rozieAttr, rozieDisplay as __rozieDisplay } from '@rozie/runtime-angular';

import { matchOption, selectCommitValue, selectShownValue } from './helpers/selectOption';

// Seed the draft once from the incoming value (setup-once). Normalize null/undefined
// to '' so the <select> binds to a string.
// ── N-04: the draft is DERIVED, not seeded setup-once ───────────────────────────────────
// A top-level `$data.draft = <read of $props.x>` is setup-once, and on ANGULAR the emitter
// places setup-once statements in the CONSTRUCTOR, where an `input()` signal still returns its
// DEFAULT — Angular sets inputs after construction. Measured on the sibling EditorDate: it
// opened EMPTY on angular for every row while vue and lit seeded correctly. Reading the prop
// through a derived function is correct on all six by construction, with no flash of an empty
// control on the fine-grained targets and no per-target branch — the pattern `FilterSelect`
// already uses (`selectValue()`), which is why FilterSelect was the one drop-in unaffected.
// `touched` keeps the live prop read from overwriting the user once they start typing.
// G-12: the control shows the option the value matches, else the first option.

@Component({
  selector: 'rozie-editor-select',
  standalone: true,
  template: `

    <select #selectEl class="rdt-cell-editor" data-editing-cell="" [attr.aria-label]="rozieAttr(a11yLabel())" [value]="draftValue()" (change)="onChange($event)" (keydown)="onKeydown($event)" (blur)="onBlur()">
      @for (opt of options(); track opt.value) {
    <option [attr.value]="rozieAttr(opt.value)" [selected]="opt.value === draftValue()">{{ rozieDisplay(opt.label) }}</option>
    }
    </select>

  `,
  styles: [`
    :host(rozie-editor-select) { display: contents; }
  `],
})
export class EditorSelect {
  private __rozieNgZone = inject(NgZone);
  /**
   * The column id (mirrors the `#editor` slot scope). Used as the select `aria-label`.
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
   * The current cell value the local draft seeds from (setup-once); String-coerced for the `<select>` binding.
   */
  value: import('@angular/core').InputSignal<unknown | null> = input<unknown | null>(null);
  /**
   * `(value) => void` — commit the cell with the selected value (Enter / blur). Null-guarded at call sites.
   */
  commit: import('@angular/core').InputSignal<((...args: any[]) => any) | null> = input<((...args: any[]) => any) | null>(null);
  /**
   * `() => void` — revert the edit (Escape). Null-guarded at call sites.
   */
  cancel: import('@angular/core').InputSignal<((...args: any[]) => any) | null> = input<((...args: any[]) => any) | null>(null);
  /**
   * The select options — `[{ value, label }]`. Mirrors `<Column editorOptions>`.
   */
  options: import('@angular/core').InputSignal<any[]> = input<any[]>((() => [])());
  /**
   * Focus this editor's primary control when true — the host sets it for the one editor that should hold focus; reactive.
   */
  autofocus: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * The column's human header, forwarded by the slot scope — used as the control's accessible name in place of the internal column id.
   */
  columnLabel: import('@angular/core').InputSignal<string> = input<string>('');
  draft = signal('');
  touched = signal(false);
  selectEl = viewChild<ElementRef<HTMLSelectElement>>('selectEl');
  private __rozieWatchInitial_0 = true;

  constructor() {
    effect(() => { const __watchVal = (() => this.autofocus())(); untracked(() => { if (this.__rozieWatchInitial_0) { this.__rozieWatchInitial_0 = false; return; } this.__rozieNgZone.runOutsideAngular(() => ((v: any) => {
      if (v) this.selectEl()?.nativeElement?.focus();
    })(__watchVal)); }); });
  }

  ngAfterViewInit() {
    this.__rozieNgZone.runOutsideAngular(() => {
      if (this.autofocus()) this.selectEl()?.nativeElement?.focus();
    });
  }

  draftValue = () => selectShownValue(this.options(), this.touched() ? this.draft() : this.value());
  // Picking/arrow-cycling an option updates the draft only — no commit.
  onChange = (e: any) => {
    this.draft.set(e && e.target ? e.target.value : '');
    this.touched.set(true);
  };
  // commit/cancel are Function props (default null) — guard before calling.
  // G-12 / C-11 / C-08: commit the option the control shows, as that option's OWN value (a numeric
  // option stays a number). Untouched, a value that matches an option is committed as it is.
  // OD-1: an untouched control over a value that is not among the options shows the first option,
  // and writes it only on an explicit Enter (`explicit`). Leaving by blur or Tab commits the stored
  // value as it is — no write, no commit event.
  doCommit = (explicit: any = false) => {
    const __commit = this.commit();
    const __touched = this.touched();
    const __value = this.value();
    if (!__commit) return;
    const opts = this.options();
    if (!__touched && (explicit !== true || !Array.isArray(opts) || opts.length === 0 || matchOption(opts, __value))) {
      __commit(__value);
      return;
    }
    __commit(selectCommitValue(opts, __touched ? this.draft() : __value));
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
      this.doCommit(true);
    } else if (e && e.key === 'Escape') {
      e.preventDefault();
      this.doCancel();
    }
  };
  onBlur = () => {
    this.doCommit(false);
  };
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

export default EditorSelect;
