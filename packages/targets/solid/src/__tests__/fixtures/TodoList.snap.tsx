import type { JSX } from 'solid-js';
import { Show, children, createMemo, createSignal, mergeProps, splitProps } from 'solid-js';
import { Key } from '@solid-primitives/keyed';
import { __rozieInjectStyle, createControllableSignal, rozieClass, rozieDisplay } from '@rozie/runtime-solid';

__rozieInjectStyle('TodoList-52bec3de', `.todo-list[data-rozie-s-52bec3de] { font-family: system-ui, sans-serif; }
ul[data-rozie-s-52bec3de] { list-style: none; padding: 0; }
li[data-rozie-s-52bec3de] { display: flex; align-items: center; gap: 0.5rem; padding: 0.25rem 0; }
li.done[data-rozie-s-52bec3de] span[data-rozie-s-52bec3de] { text-decoration: line-through; opacity: 0.5; }
.empty[data-rozie-s-52bec3de] { color: rgba(0, 0, 0, 0.4); font-style: italic; }
form[data-rozie-s-52bec3de] { display: flex; gap: 0.25rem; margin-block: 0.5rem; }`);

interface HeaderSlotCtx { remaining: any; total: any; }

interface DefaultSlotCtx { item: any; toggle: any; remove: any; }

interface TodoListProps extends Omit<import('solid-js').ComponentProps<'div'>, 'items' | 'defaultItems' | 'onItemsChange' | 'title' | 'onAdd' | 'onToggle' | 'onRemove' | 'headerSlot' | 'children' | 'emptySlot' | 'slots' | 'innerHTML' | 'innerText' | 'textContent' | 'ref'> {
  items?: any[];
  defaultItems?: any[];
  onItemsChange?: (items: any[]) => void;
  title?: string;
  onAdd?: (...args: any[]) => void;
  onToggle?: (...args: any[]) => void;
  onRemove?: (...args: any[]) => void;
  headerSlot?: (ctx: HeaderSlotCtx) => JSX.Element;
  // D-131: default slot resolved via children() at body top
  children?: JSX.Element | ((ctx: DefaultSlotCtx) => JSX.Element);
  emptySlot?: JSX.Element;
  slots?: Record<string, (ctx: any) => JSX.Element>;
}

export default function TodoList(_props: TodoListProps): JSX.Element {
  const _merged = mergeProps({ title: 'Todo' }, _props);
  const [local, attrs] = splitProps(_merged, ['items', 'title', 'children', 'onAdd', 'onToggle', 'onRemove', 'headerSlot', 'emptySlot', 'slots']);
  const resolved = children(() => local.children as JSX.Element);

  const [items, setItems] = createControllableSignal<any[]>(_props as unknown as Record<string, unknown>, 'items', (() => [])());
  const [draft, setDraft] = createSignal('');
  const remaining = createMemo(() => items().filter((i: any) => !i.done).length);

  function add() {
    const text = draft().trim();
    if (!text) return;
    setItems([...items(), {
      id: crypto.randomUUID(),
      text,
      done: false
    }]);
    setDraft('');
    _props.onAdd?.(text);
  }
  function toggle(id: any) {
    setItems(items().map((i: any) => i.id === id ? {
      ...i,
      done: !i.done
    } : i));
    _props.onToggle?.(id);
  }

  // Internal method renamed from `remove` to `removeItem` to avoid colliding
  // with `HTMLElement.prototype.remove()` on the Lit target — Lit emits user
  // methods as class fields and the resulting `remove(id)` signature is
  // incompatible with the inherited `remove(): void`. Public API is unchanged:
  // the slot param is still `:remove`, the emitted event is still `'remove'`.
  function removeItem(id: any) {
    setItems(items().filter((i: any) => i.id !== id));
    _props.onRemove?.(id);
  }

  return (
    <>
    <div {...attrs} class={"todo-list" + (((attrs as unknown as Record<string, unknown>).class as string | undefined) ? " " + ((attrs as unknown as Record<string, unknown>).class as string | undefined) : "")} data-rozie-s-52bec3de="">
      <header data-rozie-s-52bec3de="">
        {(_props.headerSlot ?? _props.slots?.['header'])?.({ get remaining() { return remaining(); }, get total() { return items().length; } }) ?? <h3 data-rozie-s-52bec3de="">{local.title} ({rozieDisplay(remaining())} remaining)</h3>}
      </header>

      <form onSubmit={($event: Event & { currentTarget: HTMLFormElement; target: Element }) => { $event.preventDefault(); add(); }} data-rozie-s-52bec3de="">
        <input placeholder="What needs doing?" value={draft()} onInput={e => setDraft(e.currentTarget.value)} data-rozie-s-52bec3de="" />
        <button type="submit" disabled={!draft().trim()} data-rozie-s-52bec3de="">Add</button>
      </form>

      {<Show when={items().length > 0} fallback={<p class={"empty"} data-rozie-s-52bec3de="">
        {(_props.emptySlot ?? _props.slots?.['empty']?.({})) ?? "Nothing to do. ✨"}
      </p>}><ul data-rozie-s-52bec3de="">
        <Key each={items() as readonly any[]} by={(item) => item.id}>{(item) => <li class={rozieClass({ done: item().done })} data-rozie-s-52bec3de="">
          
          {typeof local.children === 'function' ? (local.children as (s: any) => any)({ get item() { return item(); }, toggle: () => toggle(item().id), remove: () => removeItem(item().id) }) : (resolved() ?? <><label data-rozie-s-52bec3de=""><input type="checkbox" checked={item().done} onChange={($event: Event & { currentTarget: HTMLInputElement; target: Element }) => { toggle(item().id); }} data-rozie-s-52bec3de="" /><span data-rozie-s-52bec3de="">{rozieDisplay(item().text)}</span></label><button aria-label="Remove" onClick={($event: MouseEvent & { currentTarget: HTMLButtonElement; target: Element }) => { removeItem(item().id); }} data-rozie-s-52bec3de="">×</button></>)}
        </li>}</Key>
      </ul></Show>}
    </div>
    </>
  );
}
