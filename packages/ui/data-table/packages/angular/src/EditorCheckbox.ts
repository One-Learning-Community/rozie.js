import { Component, DestroyRef, ElementRef, NgZone, ViewEncapsulation, effect, inject, input, untracked, viewChild } from '@angular/core';
import { rozieAttr as __rozieAttr, rozieDisplay as __rozieDisplay } from '@rozie/runtime-angular';

@Component({
  selector: 'rozie-editor-checkbox',
  standalone: true,
  template: `

    <input #inputEl class="rdt-cell-editor" type="checkbox" data-editing-cell="" [attr.aria-label]="rozieAttr(a11yLabel())" [checked]="!!value()" (change)="onChange($event)" (keydown)="onKeydown($event)" (blur)="onBlur($event)" />

  `,
  styles: [`
    :host(rozie-editor-checkbox) { display: contents; }
  `],
})
export class EditorCheckbox {
  private __rozieNgZone = inject(NgZone);
  /**
   * The column id (mirrors the `#editor` slot scope). Used as the input `aria-label`.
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
   * The current cell value — coerced to a real boolean via `!!` to seed the checkbox `checked` state.
   */
  value: import('@angular/core').InputSignal<unknown | null> = input<unknown | null>(null);
  /**
   * `(value) => void` — commit the cell. This editor immediately commits the boolean checked state on `@change`. Null-guarded at call sites.
   */
  commit: import('@angular/core').InputSignal<((...args: any[]) => any) | null> = input<((...args: any[]) => any) | null>(null);
  /**
   * `() => void` — revert the edit (Escape). Null-guarded at call sites.
   */
  cancel: import('@angular/core').InputSignal<((...args: any[]) => any) | null> = input<((...args: any[]) => any) | null>(null);
  /**
   * Focus this editor's primary control when true — the host sets it for the one editor that should hold focus; reactive.
   */
  autofocus: import('@angular/core').InputSignal<boolean> = input<boolean>(false);
  /**
   * The column's human header, forwarded by the slot scope — used as the control's accessible name in place of the internal column id.
   */
  columnLabel: import('@angular/core').InputSignal<string> = input<string>('');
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

  // Immediate-commit-on-change: read .checked the global-filter way, coerce to a
  // real boolean, and commit it directly. A blur commits too (below).
  onChange = (e: any) => {
    const __commit = this.commit();
    __commit && __commit(!!(e && e.target ? e.target.checked : false));
  };
  // C-02: commit on blur like the other drop-ins. A checkbox commits on change already, so a blur
  // usually has nothing new — but without it a click-away from an untouched checkbox left the
  // editor open and the grid keymap dead. An unchanged value is a no-op commit that just closes.
  // A5: "unchanged" is judged on the box the user sees: when the stored value shows as the same
  // state (null/undefined shows unchecked, a truthy non-boolean shows checked), the stored value is
  // committed as it is, so a blur never rewrites null as false or "yes" as true.
  onBlur = (e: any) => {
    const __commit = this.commit();
    const __value = this.value();
    if (!__commit) return;
    const c = !!(e && e.target ? e.target.checked : __value);
    __commit(c === !!__value ? __value : c);
  };
  onKeydown = (e: any) => {
    const __cancel = this.cancel();
    // C-17: a key that is part of an IME composition (the Enter that confirms a candidate) is the IME's.
    if (e && (e.isComposing || e.nativeEvent && e.nativeEvent.isComposing || e.keyCode === 229)) return;
    if (e && e.key === 'Escape') {
      e.preventDefault();
      __cancel && __cancel();
    }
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

export default EditorCheckbox;
