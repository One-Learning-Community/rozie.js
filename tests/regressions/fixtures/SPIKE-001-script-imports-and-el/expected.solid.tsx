import type { JSX } from 'solid-js';
import { children, onCleanup, onMount, splitProps } from 'solid-js';
import DummyEngine from 'dummy-engine';

interface SpikeImportElProps extends Omit<import('solid-js').ComponentProps<'div'>, 'children' | 'slots' | 'innerHTML' | 'innerText' | 'textContent' | 'ref'> {
  // D-131: default slot resolved via children() at body top
  children?: JSX.Element;
  slots?: Record<string, (ctx: any) => JSX.Element>;
}

export default function SpikeImportEl(_props: SpikeImportElProps): JSX.Element {
  const [local, attrs] = splitProps(_props, ['children', 'slots']);
  const resolved = children(() => local.children);

  onMount(() => {
    const _cleanup = (() => {
    instance = new DummyEngine(__rozieRootRef!, {
      animation: 150
    });
  })() as unknown;
    if (typeof _cleanup === 'function') onCleanup(_cleanup as () => void);
    onCleanup(() => instance?.destroy());
  });
  let __rozieRootRef: HTMLElement | null = null;

  let instance: any = null;

  return (
    <>
    <div ref={(el) => { __rozieRootRef = el as HTMLElement; }} {...attrs} class={"spike-root" + (((attrs as unknown as Record<string, unknown>).class as string | undefined) ? " " + ((attrs as unknown as Record<string, unknown>).class as string | undefined) : "")} data-rozie-s-f590f443="">
      {resolved()}
    </div>
    </>
  );
}
