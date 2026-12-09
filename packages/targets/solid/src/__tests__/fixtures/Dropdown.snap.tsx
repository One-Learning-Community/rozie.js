import type { JSX } from 'solid-js';
import { Show, children, createEffect, mergeProps, on, onCleanup, onMount, splitProps, untrack } from 'solid-js';
import { __rozieInjectStyle, createControllableSignal, createOutsideClick, createThrottledHandler } from '@rozie/runtime-solid';

__rozieInjectStyle('Dropdown-6d6bd882', `.dropdown[data-rozie-s-6d6bd882] { position: relative; display: inline-block; }
.dropdown-panel[data-rozie-s-6d6bd882] {
  position: fixed;
  z-index: var(--rozie-dropdown-z, 1000);
  background: white;
  border: 1px solid rgba(0, 0, 0, 0.1);
  border-radius: 6px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
}
:root {
  --rozie-dropdown-z: 1000;
}`);

interface TriggerSlotCtx { open: any; toggle: any; }

interface DefaultSlotCtx { close: any; }

interface DropdownProps extends Omit<import('solid-js').ComponentProps<'div'>, 'open' | 'defaultOpen' | 'onOpenChange' | 'closeOnOutsideClick' | 'closeOnEscape' | 'triggerSlot' | 'children' | 'slots' | 'ref' | 'innerHTML' | 'innerText' | 'textContent'> {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  closeOnOutsideClick?: boolean;
  closeOnEscape?: boolean;
  triggerSlot?: (ctx: TriggerSlotCtx) => JSX.Element;
  // D-131: default slot resolved via children() at body top
  children?: JSX.Element | ((ctx: DefaultSlotCtx) => JSX.Element);
  slots?: Record<string, (ctx: any) => JSX.Element>;
  ref?: (h: DropdownHandle) => void;
}

export interface DropdownHandle {
  toggle: (...args: any[]) => any;
  close: (...args: any[]) => any;
}

export default function Dropdown(_props: DropdownProps): JSX.Element {
  const _merged = mergeProps({ closeOnOutsideClick: true, closeOnEscape: true }, _props);
  const [local, attrs] = splitProps(_merged, ['open', 'closeOnOutsideClick', 'closeOnEscape', 'children', 'ref', 'triggerSlot', 'slots']);
  const resolved = children(() => local.children as JSX.Element);
  onMount(() => { local.ref?.({ toggle, close }); });

  const [open, setOpen] = createControllableSignal<boolean>(_props as unknown as Record<string, unknown>, 'open', false);
  createEffect(on(() => (() => open())(), (v) => untrack(() => (() => {
    if (open()) reposition();
  })()), { defer: true }));
  onMount(() => {
    // Initial reposition only if the panel is open at mount time.
    if (open()) reposition();
  });
  onMount(() => {});
  let triggerElRef: HTMLElement | null = null;
  let panelElRef: HTMLElement | null = null;

  function toggle() {
    setOpen(!open());
  }
  function close() {
    setOpen(false);
  }
  function reposition() {
    if (!panelElRef || !triggerElRef) return;
    const rect = triggerElRef!.getBoundingClientRect();
    Object.assign(panelElRef!.style, {
      top: `${rect.bottom}px`,
      left: `${rect.left}px`
    });
  }

  // Re-fire reposition() whenever the open transition flips on. The panel
  // element is r-if-gated, so $refs.panelEl is undefined at mount time — $watch
  // is the primitive that re-runs the effect after panel mount.

  const _rozieThrottleLReposition = createThrottledHandler(reposition, 100);

  createOutsideClick(
    [() => triggerElRef, () => panelElRef],
    close,
    () => open() && local.closeOnOutsideClick,
  );

  createEffect(() => {
    if (!(open() && local.closeOnEscape)) return;
    const _rozieHandler = ($event: KeyboardEvent) => {
      if ($event.key !== 'Escape') return;
      ((close) as ((...args: any[]) => any))($event);
    };
    document.addEventListener('keydown', _rozieHandler);
    onCleanup(() => document.removeEventListener('keydown', _rozieHandler));
  });

  createEffect(() => {
    if (!(open())) return;
    window.addEventListener('resize', _rozieThrottleLReposition, { passive: true } as AddEventListenerOptions);
    onCleanup(() => window.removeEventListener('resize', _rozieThrottleLReposition, { passive: true } as AddEventListenerOptions));
  });

  return (
    <>
    <div {...attrs} class={"dropdown" + (((attrs as unknown as Record<string, unknown>).class as string | undefined) ? " " + ((attrs as unknown as Record<string, unknown>).class as string | undefined) : "")} data-rozie-s-6d6bd882="">
      <div ref={(el) => { triggerElRef = el as HTMLElement; }} onClick={toggle} data-rozie-s-6d6bd882="">
        {(_props.triggerSlot ?? _props.slots?.['trigger'])?.({ get open() { return open(); }, toggle })}
      </div>

      {<Show when={open()}><div ref={(el) => { panelElRef = el as HTMLElement; }} class={"dropdown-panel"} role="menu" data-rozie-s-6d6bd882="">
        {typeof local.children === 'function' ? (local.children as (s: any) => any)({ close }) : resolved()}
      </div></Show>}
    </div>
    </>
  );
}
