import type { ReactNode } from 'react';

export interface TreeNodeProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'node' | 'children' | 'dangerouslySetInnerHTML'> {
  node?: Record<string, any>;
}

declare function TreeNode(props: TreeNodeProps): JSX.Element;
export default TreeNode;
