// Quick 261205-m0z (D-04) — consumer half of the nested-$inject re-bind probe (direct + module-let alias + helper + lazy $watch).
//
// This file is EMITTER OUTPUT, not hand-authored. Compiled with `compile()`
// from `@rozie/core` (target: react) from the source below. If it drifts from what
// the emitter produces, recompile and replace it wholesale — never hand-edit it.
//
// Source compiled:
//
//   <rozie name="InjectAliasRebindConsumer">
//   <components>
//   {}
//   </components>
//   <props>
//   {
//     source: { type: String, default: undefined },
//   }
//   </props>
//   <data>
//   {
//     directSeen: '',
//     aliasSeen: '',
//     mountSaw: '',
//   }
//   </data>
//   <script>
//   const injected = $inject('probe:rebind', null)
//   let alias = null
//   alias = injected
//   
//   const readDirect = () => $props.source ?? (injected && injected.id)
//   const readAlias = () => $props.source ?? (alias && alias.id)
//   
//   $onMount(() => {
//     $data.mountSaw = readAlias() + '|' + readDirect()
//   })
//   
//   $watch(() => readDirect(), (v) => {
//     $data.directSeen = v
//   })
//   $watch(() => readAlias(), (v) => {
//     $data.aliasSeen = v
//   })
//   </script>
//   <template>
//   <div>
//     <i data-testid="direct">{{ $data.directSeen }}</i>
//     <i data-testid="alias">{{ $data.aliasSeen }}</i>
//     <i data-testid="mount">{{ $data.mountSaw }}</i>
//   </div>
//   </template>
//   </rozie>
//
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { rozieContext } from '@rozie/runtime-react';

interface InjectAliasRebindConsumerProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'source' | 'children' | 'dangerouslySetInnerHTML'> {
  source?: string;
}

export default function InjectAliasRebindConsumer(_props: InjectAliasRebindConsumerProps): JSX.Element {
  const injected = useContext(rozieContext("probe:rebind")) ?? null;
  const props: Omit<InjectAliasRebindConsumerProps, 'source'> & { source: string } = {
    ..._props,
    source: _props.source ?? undefined,
  };
  const attrs: Record<string, unknown> = (() => {
    const { source, ...rest } = _props as InjectAliasRebindConsumerProps & Record<string, unknown>;
    void source;
    return rest;
  })();
  const alias = useRef<any>(null);
  const [directSeen, setDirectSeen] = useState('');
  const [aliasSeen, setAliasSeen] = useState('');
  const [mountSaw, setMountSaw] = useState('');
  const _watch0Seen = useRef<unknown[] | null>(null);
  const _watch1Seen = useRef<unknown[] | null>(null);

  alias.current = injected;
  const readDirect = useCallback(() => props.source ?? (injected && injected.id), [injected, props.source]);
  const readAlias = useCallback(() => props.source ?? (alias.current && alias.current.id), [injected, props.source]);

  const _readAliasRef = useRef(readAlias);
  _readAliasRef.current = readAlias;
  const _readDirectRef = useRef(readDirect);
  _readDirectRef.current = readDirect;
  useEffect(() => {
    setMountSaw(_readAliasRef.current() + '|' + _readDirectRef.current());
  }, []);
  useEffect(() => {
    const _watch0Cur = [readDirect()];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    const v = readDirect();
    setDirectSeen(v);
  }, [readDirect]);
  useEffect(() => {
    const _watch1Cur = [readAlias()];
    const _watch1Prev = _watch1Seen.current;
    _watch1Seen.current = _watch1Cur;
    if (_watch1Prev === null || _watch1Cur.every((_v, _i) => Object.is(_v, _watch1Prev[_i]))) return;
    const v = readAlias();
    setAliasSeen(v);
  }, [readAlias]);

  return (
    <>
    <div {...attrs} data-rozie-s-14a945ea="">
      <i data-testid="direct" data-rozie-s-14a945ea="">{directSeen}</i>
      <i data-testid="alias" data-rozie-s-14a945ea="">{aliasSeen}</i>
      <i data-testid="mount" data-rozie-s-14a945ea="">{mountSaw}</i>
    </div>
    </>
  );
}
