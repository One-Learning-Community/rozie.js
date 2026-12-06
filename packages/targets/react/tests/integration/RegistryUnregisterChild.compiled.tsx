// Quick 261205-m0z (D-02) — child half of the registry-unregister probe.
//
// This file is EMITTER OUTPUT, not hand-authored. Compiled with `compile()`
// from `@rozie/core` (target: react) from the source below. If it drifts from what
// the emitter produces, recompile and replace it wholesale — never hand-edit it.
//
// Source compiled:
//
//   <rozie name="RegistryUnregisterChild">
//   <components>
//   {}
//   </components>
//   <props>
//   {
//     id: { type: String, required: true },
//   }
//   </props>
//   <script>
//   const reg = $inject('probe:registry')
//   $onMount(() => {
//     reg.register($props.id, { id: $props.id })
//     return () => {
//       reg.unregister($props.id)
//     }
//   })
//   </script>
//   <template>
//   <i data-testid="child">{{ $props.id }}</i>
//   </template>
//   </rozie>
//
import { useContext, useEffect, useRef } from 'react';
import { rozieContext } from '@rozie/runtime-react';

interface RegistryUnregisterChildProps extends Omit<import('react').ComponentPropsWithoutRef<'i'>, 'id' | 'children' | 'dangerouslySetInnerHTML'> {
  id: string;
}

export default function RegistryUnregisterChild(props: RegistryUnregisterChildProps): JSX.Element {
  const reg = useContext(rozieContext("probe:registry"));
  const attrs: Record<string, unknown> = (() => {
    const { id, ...rest } = props as RegistryUnregisterChildProps & Record<string, unknown>;
    void id;
    return rest;
  })();
  const _idRef = useRef(props.id);
  _idRef.current = props.id;

  useEffect(() => {
    reg.register(_idRef.current, {
      id: _idRef.current
    });
    return () => {
      reg.unregister(_idRef.current);
    };
  }, []);

  return (
    <>
    <i data-testid="child" {...attrs} data-rozie-s-167159ca="">{props.id}</i>
    </>
  );
}
