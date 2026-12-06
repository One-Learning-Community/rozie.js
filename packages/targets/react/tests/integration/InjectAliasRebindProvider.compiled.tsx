// Quick 261205-m0z (D-04) — provider half of the nested-$inject re-bind probe.
//
// This file is EMITTER OUTPUT, not hand-authored. Compiled with `compile()`
// from `@rozie/core` (target: react) from the source below. If it drifts from what
// the emitter produces, recompile and replace it wholesale — never hand-edit it.
//
// Source compiled:
//
//   <rozie name="InjectAliasRebindProvider">
//   <components>
//   {}
//   </components>
//   <props>
//   {
//     id: { type: String, default: 'a' },
//   }
//   </props>
//   <script>
//   $provide('probe:rebind', {
//     get id() {
//       return $props.id
//     },
//   })
//   </script>
//   <template>
//   <div data-testid="provider"><slot /></div>
//   </template>
//   </rozie>
//
import type { ReactNode } from 'react';
import { rozieContext } from '@rozie/runtime-react';

interface InjectAliasRebindProviderProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'id' | 'children' | 'slots' | 'dangerouslySetInnerHTML'> {
  id?: string;
  children?: ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

export default function InjectAliasRebindProvider(_props: InjectAliasRebindProviderProps): JSX.Element {
  const __ctx_probe_rebind = rozieContext("probe:rebind");
  const props: Omit<InjectAliasRebindProviderProps, 'id'> & { id: string } = {
    ..._props,
    id: _props.id ?? 'a',
  };
  const attrs: Record<string, unknown> = (() => {
    const { id, children, slots, ...rest } = _props as InjectAliasRebindProviderProps & Record<string, unknown>;
    void id; void children; void slots;
    return rest;
  })();

  return (
    <__ctx_probe_rebind.Provider value={{
  get id() {
    return props.id;
  }
}}>
    <>
    <div data-testid="provider" {...attrs} data-rozie-s-df0c31e0="">{(typeof (props.children ?? props.slots?.['']) === 'function' ? ((props.children ?? props.slots?.['']) as Function)() : (props.children ?? props.slots?.['']))}</div>
    </>
    </__ctx_probe_rebind.Provider>
  );
}
