import type { JSX } from 'solid-js';
import { splitProps } from 'solid-js';
import { createControllableSignal, rozieDisplay } from '@rozie/runtime-solid';

export type Sel = {
  kind: 'none';
} | {
  kind: 'one';
  id: string;
} | {
  kind: 'many';
  ids: string[];
};

interface DiscriminatedModelNarrowProps extends Omit<import('solid-js').ComponentProps<'div'>, 'sel' | 'defaultSel' | 'onSelChange' | 'children' | 'innerHTML' | 'innerText' | 'textContent' | 'ref'> {
  sel?: Sel;
  defaultSel?: Sel;
  onSelChange?: (sel: Sel) => void;
}

export default function DiscriminatedModelNarrow(_props: DiscriminatedModelNarrowProps): JSX.Element {
  const [local, attrs] = splitProps(_props, ['sel']);

  const [sel, setSel] = createControllableSignal<Sel>(_props as unknown as Record<string, unknown>, 'sel', (() => ({
    kind: 'none'
  }))());

  function label(): string {
    const v = sel();
    return v.kind === 'one' ? v.id : '';
  }
  function count(): number {
    const v = sel();
    if (v.kind === 'many') return v.ids.length;
    if (sel().kind !== 'one') return 0;
    return 1;
  }
  function first(): string {
    const v = sel();
    if (v.kind === 'many') {
      return v.ids[0] ?? '';
    }
    return '';
  }
  // Two hoistable guards in one block: the second local gets a fresh name.
  function both(): string {
    const v = sel();
    if (v.kind === 'one') return v.id;
    const _v = sel();
    if (_v.kind === 'many') return _v.ids.join(',');
    return '';
  }
  // A guarded region that REASSIGNS the model is not hoisted (the local would go stale).
  function reset(): void {
    if (sel().kind !== 'none') {
      console.info(sel().kind);
      setSel({
        kind: 'none'
      });
    }
  }

  return (
    <>
    <div {...attrs} class={"sel" + (((attrs as unknown as Record<string, unknown>).class as string | undefined) ? " " + ((attrs as unknown as Record<string, unknown>).class as string | undefined) : "")} data-rozie-s-e171bcde="">
      {rozieDisplay(label())} {rozieDisplay(count())} {rozieDisplay(first())} {rozieDisplay(both())}
      <button onClick={($event: MouseEvent & { currentTarget: HTMLButtonElement; target: Element }) => { reset(); }} data-rozie-s-e171bcde="">reset</button>
    </div>
    </>
  );
}
