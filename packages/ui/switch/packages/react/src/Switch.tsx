import { forwardRef, useCallback, useImperativeHandle, useRef } from 'react';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { clsx, mergeListeners, pickListeners, rozieAttr, useControllableState } from '@rozie/runtime-react';
import './Switch.css';

interface ChildrenCtx { checked: any; toggle: any; }

interface SwitchProps extends Omit<import('react').ComponentPropsWithoutRef<'button'>, 'modelValue' | 'defaultModelValue' | 'onModelValueChange' | 'disabled' | 'readonly' | 'ariaLabel' | 'onChange' | 'children' | 'slots' | 'dangerouslySetInnerHTML'> {
  /**
   * The on/off state of the switch (two-way `r-model`). As the sole `model: true` prop it drives the Angular `ControlValueAccessor`, so a switch **is** a form control (`[(ngModel)]` / `[formControl]` bind directly). `true` is the checked/on state; reflected as `aria-checked`.
   * @example
   * <Switch modelValue={on} onModelValueChange={setOn} ariaLabel="Wi-Fi" />
   */
  modelValue?: boolean;
  defaultModelValue?: boolean;
  onModelValueChange?: (modelValue: boolean) => void;
  /**
   * Disable the control entirely — it becomes non-focusable (`tabindex` is dropped), non-toggleable (click and keyboard are ignored), and `aria-disabled` is set. Also sets the Angular `ControlValueAccessor` disabled state.
   */
  disabled?: boolean;
  /**
   * Make the switch read-only — its state is shown and the control stays focusable, but the user cannot toggle it (click and keyboard are ignored). Reflected as `aria-readonly`.
   */
  readonly?: boolean;
  /**
   * Accessible name applied to the `role="switch"` control (`aria-label`). Provide this (or an external `<label>`) so the switch is announced.
   */
  ariaLabel?: (string) | null;
  onChange?: (...args: any[]) => void;
  children?: ReactNode | ((ctx: ChildrenCtx) => ReactNode);
  slots?: Record<string, () => import('react').ReactNode>;
}

export interface SwitchHandle {
  focus: (...args: any[]) => any;
  toggle: (...args: any[]) => any;
}

const Switch = forwardRef<SwitchHandle, SwitchProps>(function Switch(_props: SwitchProps, ref): JSX.Element {
  const props: Omit<SwitchProps, 'disabled' | 'readonly' | 'ariaLabel'> & { disabled: boolean; readonly: boolean; ariaLabel: (string) | null } = {
    ..._props,
    disabled: _props.disabled ?? false,
    readonly: _props.readonly ?? false,
    ariaLabel: _props.ariaLabel ?? null,
  };
  const attrs: Record<string, unknown> = (() => {
    const { modelValue, disabled, readonly, ariaLabel, defaultValue, onModelValueChange, defaultModelValue, onChange, children, slots, ...rest } = _props as SwitchProps & Record<string, unknown>;
    void modelValue; void disabled; void readonly; void ariaLabel; void defaultValue; void onModelValueChange; void defaultModelValue; void onChange; void children; void slots;
    return rest;
  })();
  const [modelValue, setModelValue] = useControllableState({
    value: props.modelValue,
    defaultValue: props.defaultModelValue ?? false,
    onValueChange: props.onModelValueChange,
  });
  const _onChangeRef = useRef(props.onChange);
  _onChangeRef.current = props.onChange;
  const control = useRef<HTMLButtonElement | null>(null);

  // ---- derived view (plain function, uniform ×6) -----------------------------
  // The current on/off state as a real boolean. Named isChecked, NOT a bare
  // `checked` (which would become a Lit class field colliding with inherited DOM)
  // nor `valueOf` (which cascades TS1240/1271 across the Lit class). A plain
  // function (read in the template AND inside handlers/verbs) — never $computed,
  // whose value-vs-accessor form diverges between React and Solid.
  function isChecked() {
    return modelValue === true;
  }

  // ---- write funnel (single $emit site) --------------------------------------
  // Write the model and emit change. Named commitValue (NOT writeValue) so it does
  // not collide with the generated Angular ControlValueAccessor.writeValue (TS2300).
  function commitValue(next: any) {
    const v = next === true;
    setModelValue(v);
    _onChangeRef.current && _onChangeRef.current({
      checked: v
    });
  }

  // Flip the state, unless disabled / readonly. The public toggle verb + the
  // click/keyboard handlers all funnel through here.
  function toggle() {
    if (props.disabled || props.readonly) return;
    commitValue(!isChecked());
  }

  // ---- pointer + keyboard handlers -------------------------------------------
  const onClick = useCallback(() => {
    toggle();
  }, [toggle]);
  // Space and Enter toggle the switch (the WAI-ARIA switch keyboard pattern).
  // preventDefault on Space so the page does not scroll.
  const onKeydown = useCallback((e: any) => {
    if (props.disabled || props.readonly) return;
    const key = e ? e.key : '';
    if (key === ' ' || key === 'Spacebar' || key === 'Enter') {
      if (e) e.preventDefault();
      toggle();
    }
  }, [props.disabled, props.readonly, toggle]);
  // ---- focusability helper (plain function, uniform ×6) ----------------------
  // tabindex is 0 when interactive, dropped (null → attribute omitted) when
  // disabled. Returns number | null; rozieAttr drops the attr on null.
  function controlTabindex() {
    return props.disabled ? null : 0;
  }

  // ---- imperative handle -----------------------------------------------------
  // focus() — move DOM focus to the control. DELIBERATELY overrides
  // HTMLElement.focus on Lit (ROZ137 warn, accepted; the public focus() handle is
  // intended). Reads $refs in a post-mount handle call (ROZ123-safe). $refs.control
  // types to the generic HTMLElement on the tsdown/vue leaves, so we only touch
  // HTMLElement members here (`focus`). toggle() — flip the state (same funnel as
  // the UI), a no-op when disabled / readonly.
  function focus() {
    const el = control.current;
    if (el && el.focus) el.focus();
  }

  const _rozieExposeRef = useRef({ focus, toggle });
  _rozieExposeRef.current = { focus, toggle };
  useImperativeHandle(ref, () => ({ focus: (...args: Parameters<typeof focus>): ReturnType<typeof focus> => flushSync(() => _rozieExposeRef.current.focus(...args)), toggle: (...args: Parameters<typeof toggle>): ReturnType<typeof toggle> => flushSync(() => _rozieExposeRef.current.toggle(...args)) }), []);

  return (
    <>
    <button ref={control} type="button" role="switch" tabIndex={controlTabindex()} disabled={!!props.disabled} aria-checked={!!modelValue} aria-disabled={!!props.disabled} aria-readonly={!!props.readonly} aria-label={rozieAttr(props.ariaLabel)} {...attrs} className={clsx(clsx("rozie-switch", { "rozie-switch--checked": isChecked(), "rozie-switch--disabled": props.disabled }), (attrs.className as string | undefined))} {...mergeListeners({ onClick: ($event) => { onClick(); }, onKeyDown: ($event) => { onKeydown($event); } } satisfies import('react').ComponentPropsWithoutRef<'button'> & Record<string, unknown>, pickListeners(attrs))} data-rozie-s-5a76e232="">
      {typeof (props.children ?? props.slots?.['']) === 'function' ? ((props.children ?? props.slots?.['']) as Function)({ checked: isChecked(), toggle }) : ((props.children ?? props.slots?.['']) ?? <span className={"rozie-switch-track"} data-rozie-s-5a76e232="">
          <span className={"rozie-switch-thumb"} data-rozie-s-5a76e232="" />
        </span>)}
    </button>
    </>
  );
});
export default Switch;
