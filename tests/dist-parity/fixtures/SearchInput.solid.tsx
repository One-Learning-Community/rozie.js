import type { JSX } from 'solid-js';
import { Show, createMemo, createSignal, mergeProps, onCleanup, onMount, splitProps } from 'solid-js';
import { __rozieInjectStyle, createDebouncedHandler } from '@rozie/runtime-solid';

__rozieInjectStyle('SearchInput-8bbc4a60', `.search-input[data-rozie-s-8bbc4a60] { display: inline-flex; align-items: center; gap: 0.25rem; }
input[data-rozie-s-8bbc4a60] { padding: 0.25rem 0.5rem; }
.clear-btn[data-rozie-s-8bbc4a60] { background: none; border: none; cursor: pointer; font-size: 1.25rem; }
.hint[data-rozie-s-8bbc4a60] { color: rgba(0, 0, 0, 0.4); font-size: 0.85em; }`);

interface SearchInputProps extends Omit<import('solid-js').ComponentProps<'div'>, 'placeholder' | 'minLength' | 'autofocus' | 'onSearch' | 'onClear' | 'children' | 'innerHTML' | 'innerText' | 'textContent' | 'ref'> {
  placeholder?: string;
  minLength?: number;
  autofocus?: boolean;
  onSearch?: (...args: any[]) => void;
  onClear?: (...args: any[]) => void;
}

export default function SearchInput(_props: SearchInputProps): JSX.Element {
  const _merged = mergeProps({ placeholder: 'Search…', minLength: 2, autofocus: false }, _props);
  const [local, attrs] = splitProps(_merged, ['placeholder', 'minLength', 'autofocus', 'onSearch', 'onClear']);

  const [query, setQuery] = createSignal('');
  const isValid = createMemo(() => query().length >= local.minLength);
  onMount(() => {
    const _cleanup = (() => {
    if (local.autofocus) inputElRef?.focus();

    // Returning a function from $onMount registers a teardown — equivalent to
    // a separate $onUnmount, useful when setup and teardown logic belong together.
  })() as unknown;
    if (typeof _cleanup === 'function') onCleanup(_cleanup as () => void);
    onCleanup(() => {
    // e.g., abort an in-flight request initialized in this hook
  });
  });
  let inputElRef: HTMLElement | null = null;

  function onSearch() {
    if (isValid()) _props.onSearch?.(query());
  }
  function clear() {
    setQuery('');
    _props.onClear?.();
  }

  const _rozieDebouncedOnSearch = createDebouncedHandler(onSearch, 300);

  return (
    <>
    <div {...attrs} class={"search-input" + (((attrs as unknown as Record<string, unknown>).class as string | undefined) ? " " + ((attrs as unknown as Record<string, unknown>).class as string | undefined) : "")} data-rozie-s-8bbc4a60="">
      
      <input type="search" ref={(el) => { inputElRef = el as HTMLElement; }} placeholder={local.placeholder} value={query()} onInput={($event: InputEvent & { currentTarget: HTMLInputElement; target: Element }) => { (e => setQuery(e.currentTarget.value))($event); _rozieDebouncedOnSearch($event); }} onKeyDown={($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: Element }) => { (($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: Element }) => { if ($event.key !== 'Enter') return; onSearch(); })($event); (($event: KeyboardEvent & { currentTarget: HTMLInputElement; target: Element }) => { if ($event.key !== 'Escape') return; clear(); })($event); }} data-rozie-s-8bbc4a60="" />

      {<Show when={query().length > 0} fallback={<span class={"hint"} data-rozie-s-8bbc4a60="">{local.minLength}+ chars</span>}><button aria-label="Clear" class={"clear-btn"} onClick={clear} data-rozie-s-8bbc4a60=""> × </button></Show>}
    </div>
    </>
  );
}
