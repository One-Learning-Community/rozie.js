import { useCallback, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { rozieAttr, useControllableState } from '@rozie/runtime-react';
import './Modal.css';
import './Modal.global.css';

interface HeaderCtx { close: any; }

interface ChildrenCtx { close: any; }

interface FooterCtx { close: any; }

interface ModalProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  closeOnEscape?: boolean;
  closeOnBackdrop?: boolean;
  lockBodyScroll?: boolean;
  title?: string;
  onClose?: (...args: any[]) => void;
  renderHeader?: (ctx: HeaderCtx) => ReactNode;
  children?: ReactNode | ((ctx: ChildrenCtx) => ReactNode);
  renderFooter?: (ctx: FooterCtx) => ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

export default function Modal(_props: ModalProps): JSX.Element {
  const props: Omit<ModalProps, 'closeOnEscape' | 'closeOnBackdrop' | 'lockBodyScroll' | 'title'> & { closeOnEscape: boolean; closeOnBackdrop: boolean; lockBodyScroll: boolean; title: string } = {
    ..._props,
    closeOnEscape: _props.closeOnEscape ?? true,
    closeOnBackdrop: _props.closeOnBackdrop ?? true,
    lockBodyScroll: _props.lockBodyScroll ?? true,
    title: _props.title ?? '',
  };
  const attrs: Record<string, unknown> = (() => {
    const { open, closeOnEscape, closeOnBackdrop, lockBodyScroll, title, defaultValue, onOpenChange, defaultOpen, onClose, renderHeader, children, renderFooter, slots, ...rest } = _props as ModalProps & Record<string, unknown>;
    void open; void closeOnEscape; void closeOnBackdrop; void lockBodyScroll; void title; void defaultValue; void onOpenChange; void defaultOpen; void onClose; void renderHeader; void children; void renderFooter; void slots;
    return rest;
  })();
  const savedBodyOverflow = useRef('');
  const [open, setOpen] = useControllableState({
    value: props.open,
    defaultValue: props.defaultOpen ?? false,
    onValueChange: props.onOpenChange,
  });
  const _onCloseRef = useRef(props.onClose);
  _onCloseRef.current = props.onClose;
  const backdropEl = useRef<HTMLDivElement | null>(null);
  const dialogEl = useRef<HTMLDivElement | null>(null);
  const _watch0Seen = useRef<unknown[] | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    _onCloseRef.current && _onCloseRef.current();
  }, [setOpen]);
  // Body-scroll-lock state lives outside reactive data because it tracks DOM
  // rather than UI; managed entirely via lifecycle and listeners.
  const lockScroll = useCallback(() => {
    if (!props.lockBodyScroll || !open) return;
    savedBodyOverflow.current = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }, [open, props.lockBodyScroll]);
  const unlockScroll = useCallback(() => {
    if (!props.lockBodyScroll) return;
    document.body.style.overflow = savedBodyOverflow.current;
  }, [props.lockBodyScroll]);
  // $watch re-fires on every `open` toggle — the cross-target primitive for
  // reacting to a prop change. The $onMount/$onUnmount pair anchors the
  // unmount-time restore; $onMount runs exactly once on every target (a
  // guarded no-op here) and must not be relied on to re-fire.

  const _unlockScrollRef = useRef(unlockScroll);
  _unlockScrollRef.current = unlockScroll;
  useEffect(() => {
    lockScroll();
    return () => _unlockScrollRef.current();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    dialogEl.current?.focus();
  }, []);
  useEffect(() => {
    const _watch0Cur = [open];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    const isOpen = open;
    if (isOpen) lockScroll();else unlockScroll();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!(open && props.closeOnEscape)) return;
    const _rozieHandler = ($event: KeyboardEvent) => {
      if ($event.key !== 'Escape') return;
      ((close) as ((...args: any[]) => any))($event);
    };
    document.addEventListener('keydown', _rozieHandler);
    return () => document.removeEventListener('keydown', _rozieHandler);
  }, [close, open, props.closeOnEscape]);

  return (
    <>
    {!!(open) && <div className={"modal-backdrop"} ref={backdropEl} onClick={($event) => { if ($event.target !== $event.currentTarget) return; props.closeOnBackdrop && close(); }} data-rozie-s-fc45feb2="">
      <div ref={dialogEl} className={"modal-dialog"} role="dialog" aria-modal="true" aria-label={rozieAttr(props.title || undefined)} tabIndex={-1} data-rozie-s-fc45feb2="">
        {!!(props.title || (props.renderHeader ?? props.slots?.['header'])) && <header data-rozie-s-fc45feb2="">
          {(props.renderHeader ?? props.slots?.['header']) ? ((props.renderHeader ?? props.slots?.['header']) as Function)({ close }) : <h2 data-rozie-s-fc45feb2="">{props.title}</h2>}
          <button className={"close-btn"} aria-label="Close" onClick={close} data-rozie-s-fc45feb2="">×</button>
        </header>}

        <div className={"modal-body"} data-rozie-s-fc45feb2="">
          {typeof (props.children ?? props.slots?.['']) === 'function' ? ((props.children ?? props.slots?.['']) as Function)({ close }) : (props.children ?? props.slots?.[''])}
        </div>

        {!!((props.renderFooter ?? props.slots?.['footer'])) && <footer data-rozie-s-fc45feb2="">
          {(props.renderFooter ?? props.slots?.['footer'])?.({ close })}
        </footer>}
      </div>
    </div>}
    </>
  );
}
