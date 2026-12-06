// Quick 261205-m0z (D-01) — Rozie $provide / $inject pair for the portal-context probe.
//
// This file is EMITTER OUTPUT, not hand-authored. Compiled with `compile()`
// from `@rozie/core` (target: react) from the source below. If it drifts from what
// the emitter produces, recompile and replace it wholesale — never hand-edit it.
//
// Source compiled:
//
//   <rozie name="PortalCtxProvider">
//   <props>
//   {
//     tone: { type: String, default: 'red' },
//   }
//   </props>
//   <script>
//   $provide('portal-ctx-tone', {
//     get tone() {
//       return $props.tone
//     },
//   })
//   </script>
//   <template>
//   <div data-testid="ctx-provider">
//     <slot />
//   </div>
//   </template>
//   </rozie>
//
import type { ReactNode } from 'react';
import { rozieContext } from '@rozie/runtime-react';

interface PortalCtxProviderProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'tone' | 'children' | 'slots' | 'dangerouslySetInnerHTML'> {
  tone?: string;
  children?: ReactNode;
  slots?: Record<string, () => import('react').ReactNode>;
}

export default function PortalCtxProvider(_props: PortalCtxProviderProps): JSX.Element {
  const __ctx_portal_ctx_tone = rozieContext("portal-ctx-tone");
  const props: Omit<PortalCtxProviderProps, 'tone'> & { tone: string } = {
    ..._props,
    tone: _props.tone ?? 'red',
  };
  const attrs: Record<string, unknown> = (() => {
    const { tone, children, slots, ...rest } = _props as PortalCtxProviderProps & Record<string, unknown>;
    void tone; void children; void slots;
    return rest;
  })();

  return (
    <__ctx_portal_ctx_tone.Provider value={{
  get tone() {
    return props.tone;
  }
}}>
    <>
    <div data-testid="ctx-provider" {...attrs} data-rozie-s-4f83d024="">
      {(typeof (props.children ?? props.slots?.['']) === 'function' ? ((props.children ?? props.slots?.['']) as Function)() : (props.children ?? props.slots?.['']))}
    </div>
    </>
    </__ctx_portal_ctx_tone.Provider>
  );
}
