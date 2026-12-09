import type { JSX } from 'solid-js';
import { Show, mergeProps, splitProps } from 'solid-js';
import { __rozieInjectStyle } from '@rozie/runtime-solid';

__rozieInjectStyle('CardHeader-f3e60f5a', `.card-header[data-rozie-s-f3e60f5a] { display: flex; justify-content: space-between; align-items: center; padding: 0.75rem 1rem; border-bottom: 1px solid #eee; }
.card-header__title[data-rozie-s-f3e60f5a] { margin: 0; font-size: 1rem; font-weight: 600; }
.card-header__close[data-rozie-s-f3e60f5a] { background: none; border: 0; cursor: pointer; font-size: 1.25rem; padding: 0; line-height: 1; }`);

interface CardHeaderProps extends Omit<import('solid-js').ComponentProps<'header'>, 'title' | 'onClose' | 'children' | 'innerHTML' | 'innerText' | 'textContent' | 'ref'> {
  title?: string;
  onClose?: ((...args: any[]) => any) | null;
}

export default function CardHeader(_props: CardHeaderProps): JSX.Element {
  const _merged = mergeProps({ title: '', onClose: null }, _props);
  const [local, attrs] = splitProps(_merged, ['title', 'onClose']);

  return (
    <>
    <header {...attrs} class={"card-header" + (((attrs as unknown as Record<string, unknown>).class as string | undefined) ? " " + ((attrs as unknown as Record<string, unknown>).class as string | undefined) : "")} data-rozie-s-f3e60f5a="">
      <h3 class={"card-header__title"} data-rozie-s-f3e60f5a="">{local.title}</h3>
      {<Show when={local.onClose}><button class={"card-header__close"} onClick={($event: MouseEvent & { currentTarget: HTMLButtonElement; target: Element }) => { (local.onClose)?.($event); }} data-rozie-s-f3e60f5a="">×</button></Show>}
    </header>
    </>
  );
}
