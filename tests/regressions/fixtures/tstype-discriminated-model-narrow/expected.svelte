<script module lang="ts">
export type Sel = {
  kind: 'none';
} | {
  kind: 'one';
  id: string;
} | {
  kind: 'many';
  ids: string[];
};
</script>
<script lang="ts">
import { applyListeners, rozieDisplay } from '@rozie/runtime-svelte';

interface Props extends Omit<import('svelte/elements').SvelteHTMLElements['div'], 'sel' | 'children'> {
  sel?: Sel;
}

let { sel = $bindable((() => ({
  kind: 'none'
}))()), ...__rozieAttrs }: Props = $props();

const label = (): string => sel.kind === 'one' ? sel.id : '';
const count = (): number => {
  if (sel.kind === 'many') return sel.ids.length;
  if (sel.kind !== 'one') return 0;
  return 1;
};
const first = (): string => {
  if (sel.kind === 'many') {
    return sel.ids[0] ?? '';
  }
  return '';
};
// Two hoistable guards in one block: the second local gets a fresh name.
const both = (): string => {
  if (sel.kind === 'one') return sel.id;
  if (sel.kind === 'many') return sel.ids.join(',');
  return '';
};
// A guarded region that REASSIGNS the model is not hoisted (the local would go stale).
const reset = (): void => {
  if (sel.kind !== 'none') {
    console.info(sel.kind);
    sel = {
      kind: 'none'
    };
  }
};
</script>

<div {...__rozieAttrs} class={["sel", (__rozieAttrs)?.class]} use:applyListeners={__rozieAttrs} data-rozie-s-e171bcde>{rozieDisplay(label())} {rozieDisplay(count())} {rozieDisplay(first())} {rozieDisplay(both())} <button onclick={($event) => { reset(); }} data-rozie-s-e171bcde>reset</button></div>
