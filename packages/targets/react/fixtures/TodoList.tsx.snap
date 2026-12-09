import { useCallback, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { clsx, rozieDisplay, useControllableState } from '@rozie/runtime-react';
import './TodoList.css';

interface HeaderCtx { remaining: any; total: any; }

interface ChildrenCtx { item: any; toggle: any; remove: any; }

interface TodoListProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'items' | 'defaultItems' | 'onItemsChange' | 'title' | 'onAdd' | 'onToggle' | 'onRemove' | 'renderHeader' | 'children' | 'renderEmpty' | 'slots' | 'dangerouslySetInnerHTML'> {
  items?: any[];
  defaultItems?: any[];
  onItemsChange?: (items: any[]) => void;
  title?: string;
  onAdd?: (...args: any[]) => void;
  onToggle?: (...args: any[]) => void;
  onRemove?: (...args: any[]) => void;
  renderHeader?: (ctx: HeaderCtx) => ReactNode;
  children?: ReactNode | ((ctx: ChildrenCtx) => ReactNode);
  renderEmpty?: () => ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

export default function TodoList(_props: TodoListProps): JSX.Element {
  const props: Omit<TodoListProps, 'title'> & { title: string } = {
    ..._props,
    title: _props.title ?? 'Todo',
  };
  const attrs: Record<string, unknown> = (() => {
    const { items, title, defaultValue, onItemsChange, defaultItems, onAdd, onToggle, onRemove, renderHeader, children, renderEmpty, slots, ...rest } = _props as TodoListProps & Record<string, unknown>;
    void items; void title; void defaultValue; void onItemsChange; void defaultItems; void onAdd; void onToggle; void onRemove; void renderHeader; void children; void renderEmpty; void slots;
    return rest;
  })();
  const [items, setItems] = useControllableState({
    value: props.items,
    defaultValue: props.defaultItems ?? (() => [])(),
    onValueChange: props.onItemsChange,
  });
  const _onAddRef = useRef(props.onAdd);
  _onAddRef.current = props.onAdd;
  const _onRemoveRef = useRef(props.onRemove);
  _onRemoveRef.current = props.onRemove;
  const _onToggleRef = useRef(props.onToggle);
  _onToggleRef.current = props.onToggle;
  const [draft, setDraft] = useState('');
  const remaining = useMemo(() => items.filter((i: any) => !i.done).length, [items]);

  const add = useCallback(() => {
    const text = draft.trim();
    if (!text) return;
    setItems(prev => [...prev, {
      id: crypto.randomUUID(),
      text,
      done: false
    }]);
    setDraft('');
    _onAddRef.current && _onAddRef.current(text);
  }, [draft, setItems]);
  const toggle = useCallback((id: any) => {
    setItems(prev => prev.map((i: any) => i.id === id ? {
      ...i,
      done: !i.done
    } : i));
    _onToggleRef.current && _onToggleRef.current(id);
  }, [setItems]);
  // Internal method renamed from `remove` to `removeItem` to avoid colliding
  // with `HTMLElement.prototype.remove()` on the Lit target — Lit emits user
  // methods as class fields and the resulting `remove(id)` signature is
  // incompatible with the inherited `remove(): void`. Public API is unchanged:
  // the slot param is still `:remove`, the emitted event is still `'remove'`.
  const removeItem = useCallback((id: any) => {
    setItems(prev => prev.filter((i: any) => i.id !== id));
    _onRemoveRef.current && _onRemoveRef.current(id);
  }, [setItems]);

  return (
    <>
    <div {...attrs} className={clsx("todo-list", (attrs.className as string | undefined))} data-rozie-s-52bec3de="">
      <header data-rozie-s-52bec3de="">
        {(props.renderHeader ?? props.slots?.['header']) ? ((props.renderHeader ?? props.slots?.['header']) as Function)({ remaining, total: items.length }) : <h3 data-rozie-s-52bec3de="">{props.title} ({rozieDisplay(remaining)} remaining)</h3>}
      </header>

      <form onSubmit={($event) => { $event.preventDefault(); ((add) as ((...args: any[]) => any))($event); }} data-rozie-s-52bec3de="">
        <input placeholder="What needs doing?" value={draft} onChange={e => setDraft(e.target.value)} data-rozie-s-52bec3de="" />
        <button type="submit" disabled={!draft.trim()} data-rozie-s-52bec3de="">Add</button>
      </form>

      {(items.length > 0) ? <ul data-rozie-s-52bec3de="">
        {items.map((item) => <li key={item.id} className={clsx({ done: item.done })} data-rozie-s-52bec3de="">
          
          {typeof (props.children ?? props.slots?.['']) === 'function' ? ((props.children ?? props.slots?.['']) as Function)({ item, toggle: () => toggle(item.id), remove: () => removeItem(item.id) }) : ((props.children ?? props.slots?.['']) ?? <><label data-rozie-s-52bec3de=""><input type="checkbox" checked={item.done} onChange={($event) => { toggle(item.id); }} data-rozie-s-52bec3de="" /><span data-rozie-s-52bec3de="">{rozieDisplay(item.text)}</span></label><button aria-label="Remove" onClick={($event) => { removeItem(item.id); }} data-rozie-s-52bec3de="">×</button></>)}
        </li>)}
      </ul> : <p className={"empty"} data-rozie-s-52bec3de="">
        {(props.renderEmpty ?? props.slots?.['empty']) ? ((props.renderEmpty ?? props.slots?.['empty']) as Function)() : "Nothing to do. ✨"}
      </p>}
    </div>
    </>
  );
}
