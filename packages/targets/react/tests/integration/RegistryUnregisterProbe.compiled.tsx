// Quick 261205-m0z (D-02) — parent half of the registry-unregister probe (copy-delete-assign unregister).
//
// This file is EMITTER OUTPUT, not hand-authored. Compiled with `compile()`
// from `@rozie/core` (target: react) from the source below. If it drifts from what
// the emitter produces, recompile and replace it wholesale — never hand-edit it.
//
// Source compiled:
//
//   <rozie name="RegistryUnregisterProbe">
//   <components>
//   {
//     RegistryUnregisterChild: './RegistryUnregisterChild.rozie',
//   }
//   </components>
//   <data>
//   {
//     reg: {},
//     ids: ['a', 'b', 'c'],
//   }
//   </data>
//   <script>
//   $provide('probe:registry', {
//     register: (id, v) => { $data.reg = { ...$data.reg, [id]: v } },
//     unregister: (id) => { const n = { ...$data.reg }; delete n[id]; $data.reg = n },
//   })
//   const dropTwo = () => { $data.ids = ['c'] }
//   const dropOne = () => { $data.ids = ['b', 'c'] }
//   </script>
//   <template>
//   <div>
//     <span data-testid="count">{{ Object.keys($data.reg).length }}</span>
//     <button data-testid="drop-two" @click="dropTwo()">drop two</button>
//     <button data-testid="drop-one" @click="dropOne()">drop one</button>
//     <RegistryUnregisterChild r-for="id in $data.ids" :key="id" :id="id" />
//   </div>
//   </template>
//   </rozie>
//
import { useCallback, useState } from 'react';
import { rozieContext } from '@rozie/runtime-react';
import RegistryUnregisterChild from './RegistryUnregisterChild.compiled';

interface RegistryUnregisterProbeProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'children' | 'dangerouslySetInnerHTML'> {}

export default function RegistryUnregisterProbe(props: RegistryUnregisterProbeProps): JSX.Element {
  const __ctx_probe_registry = rozieContext("probe:registry");
  const attrs = props as Record<string, unknown>;
  const [reg, setReg] = useState<Record<string, any>>({});
  const [ids, setIds] = useState(['a', 'b', 'c']);

  const dropTwo = useCallback(() => {
    setIds(['c']);
  }, []);
  const dropOne = useCallback(() => {
    setIds(['b', 'c']);
  }, []);

  return (
    <__ctx_probe_registry.Provider value={{
  register: (id: any, v: any) => {
    setReg(prev => ({
      ...prev,
      [id]: v
    }));
  },
  unregister: (id: any) => {
    setReg(prev => {
      const n = {
        ...prev
      };
      delete n[id];
      return n;
    });
  }
}}>
    <>
    <div {...attrs} data-rozie-s-a1822fba="">
      <span data-testid="count" data-rozie-s-a1822fba="">{Object.keys(reg).length}</span>
      <button data-testid="drop-two" onClick={($event) => { dropTwo(); }} data-rozie-s-a1822fba="">drop two</button>
      <button data-testid="drop-one" onClick={($event) => { dropOne(); }} data-rozie-s-a1822fba="">drop one</button>
      {ids.map((id) => <RegistryUnregisterChild key={id} id={id} data-rozie-s-a1822fba="" />)}
    </div>
    </>
    </__ctx_probe_registry.Provider>
  );
}
