// Quick 261205-m0z (D-01) — Rozie $provide / $inject pair for the portal-context probe.
//
// This file is EMITTER OUTPUT, not hand-authored. Compiled with `compile()`
// from `@rozie/core` (target: react) from the source below. If it drifts from what
// the emitter produces, recompile and replace it wholesale — never hand-edit it.
//
// Source compiled:
//
//   <rozie name="PortalCtxReader">
//   <script>
//   const ctx = $inject('portal-ctx-tone')
//   </script>
//   <template>
//   <b data-testid="rozie-ctx">{{ ctx ? ctx.tone : 'none' }}</b>
//   </template>
//   </rozie>
//
import { useContext } from 'react';
import { rozieContext, rozieDisplay } from '@rozie/runtime-react';

interface PortalCtxReaderProps extends Omit<import('react').ComponentPropsWithoutRef<'b'>, 'children' | 'dangerouslySetInnerHTML'> {}

export default function PortalCtxReader(props: PortalCtxReaderProps): JSX.Element {
  const ctx = useContext(rozieContext("portal-ctx-tone"));
  const attrs = props as Record<string, unknown>;

  return (
    <>
    <b data-testid="rozie-ctx" {...attrs} data-rozie-s-30f36814="">{rozieDisplay(ctx ? ctx.tone : 'none')}</b>
    </>
  );
}
