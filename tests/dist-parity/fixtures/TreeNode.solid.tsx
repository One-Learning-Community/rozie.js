import type { JSX } from 'solid-js';
import { Show, mergeProps, splitProps } from 'solid-js';
import { Key } from '@solid-primitives/keyed';
import { __rozieInjectStyle, rozieAttr, rozieDisplay } from '@rozie/runtime-solid';

__rozieInjectStyle('TreeNode-a7176a6e', `.tree-node[data-rozie-s-a7176a6e] { font-family: system-ui; padding-left: 0.5rem; }
.tree-node__label[data-rozie-s-a7176a6e] { display: inline-block; }
.tree-node__children[data-rozie-s-a7176a6e] { list-style: none; margin: 0.25rem 0 0 0; padding-left: 1rem; border-left: 1px dashed currentColor; }`);

interface TreeNodeProps extends Omit<import('solid-js').ComponentProps<'div'>, 'node' | 'children' | 'innerHTML' | 'innerText' | 'textContent' | 'ref'> {
  node?: Record<string, any>;
}

export default function TreeNode(_props: TreeNodeProps): JSX.Element {
  const _merged = mergeProps({ node: (() => ({
  id: '',
  label: '',
  children: []
}))() as Record<string, any> }, _props);
  const [local, attrs] = splitProps(_merged, ['node']);

  return (
    <>
    <div {...attrs} class={"tree-node" + (((attrs as unknown as Record<string, unknown>).class as string | undefined) ? " " + ((attrs as unknown as Record<string, unknown>).class as string | undefined) : "")} data-rozie-s-a7176a6e="">
      <span class={"tree-node__label"} data-rozie-s-a7176a6e="">{rozieDisplay(local.node.label)}</span>
      {<Show when={local.node.children && local.node.children.length > 0}><ul class={"tree-node__children"} data-rozie-s-a7176a6e="">
        <Key each={local.node.children as readonly any[]} by={(child) => child.id}>{(child, childIndex) => <li data-index={rozieAttr(childIndex())} data-rozie-s-a7176a6e="">
          <TreeNode node={child()} data-rozie-s-a7176a6e="" />
        </li>}</Key>
      </ul></Show>}
    </div>
    </>
  );
}
