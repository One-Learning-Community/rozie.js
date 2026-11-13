import { useCallback } from 'react';
import { clsx, rozieDisplay, useControllableState } from '@rozie/runtime-react';

export type Sel = {
  kind: 'none';
} | {
  kind: 'one';
  id: string;
} | {
  kind: 'many';
  ids: string[];
};

interface DiscriminatedModelNarrowProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'sel' | 'defaultSel' | 'onSelChange' | 'children' | 'dangerouslySetInnerHTML'> {
  sel?: Sel;
  defaultSel?: Sel;
  onSelChange?: (sel: Sel) => void;
}

export default function DiscriminatedModelNarrow(props: DiscriminatedModelNarrowProps): JSX.Element {
  const attrs: Record<string, unknown> = (() => {
    const { sel, defaultValue, onSelChange, defaultSel, ...rest } = props as DiscriminatedModelNarrowProps & Record<string, unknown>;
    void sel; void defaultValue; void onSelChange; void defaultSel;
    return rest;
  })();
  const [sel, setSel] = useControllableState({
    value: props.sel,
    defaultValue: props.defaultSel ?? (() => ({
    kind: 'none'
  }))(),
    onValueChange: props.onSelChange,
  });

  function label(): string {
    return sel.kind === 'one' ? sel.id : '';
  }
  function count(): number {
    if (sel.kind === 'many') return sel.ids.length;
    if (sel.kind !== 'one') return 0;
    return 1;
  }
  function first(): string {
    if (sel.kind === 'many') {
      return sel.ids[0] ?? '';
    }
    return '';
  }
  // Two hoistable guards in one block: the second local gets a fresh name.
  function both(): string {
    if (sel.kind === 'one') return sel.id;
    if (sel.kind === 'many') return sel.ids.join(',');
    return '';
  }
  // A guarded region that REASSIGNS the model is not hoisted (the local would go stale).
  const reset = useCallback((): void => {
    if (sel.kind !== 'none') {
      console.info(sel.kind);
      setSel({
        kind: 'none'
      });
    }
  }, [sel, setSel]);

  return (
    <>
    <div {...attrs} className={clsx("sel", (attrs.className as string | undefined))} data-rozie-s-e171bcde="">
      {rozieDisplay(label())} {rozieDisplay(count())} {rozieDisplay(first())} {rozieDisplay(both())}
      <button onClick={($event) => { reset(); }} data-rozie-s-e171bcde="">reset</button>
    </div>
    </>
  );
}
