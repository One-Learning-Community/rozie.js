// Quick 261205-m0z (D-03) — lazy vs immediate $watch under StrictMode.
//
// This file is EMITTER OUTPUT, not hand-authored. Compiled with `compile()`
// from `@rozie/core` (target: react) from the source below. If it drifts from what
// the emitter produces, recompile and replace it wholesale — never hand-edit it.
//
// Source compiled:
//
//   <rozie name="WatchStrictModeProbe">
//   <props>
//   {
//     x: { type: Number, default: 0 },
//   }
//   </props>
//   <data>
//   {
//     fires: 0,
//     immFires: 0,
//   }
//   </data>
//   <script>
//   $watch(() => $props.x, (v) => { $data.fires = $data.fires + 1 })
//   $watch(() => $props.x, (v) => { $data.immFires = $data.immFires + 1 }, { immediate: true })
//   </script>
//   <template>
//   <div>
//     <span data-testid="fires">{{ $data.fires }}</span>
//     <span data-testid="imm">{{ $data.immFires }}</span>
//   </div>
//   </template>
//   </rozie>
//
import { useEffect, useRef, useState } from 'react';

interface WatchStrictModeProbeProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'x' | 'children' | 'dangerouslySetInnerHTML'> {
  x?: number;
}

export default function WatchStrictModeProbe(_props: WatchStrictModeProbeProps): JSX.Element {
  const props: Omit<WatchStrictModeProbeProps, 'x'> & { x: number } = {
    ..._props,
    x: _props.x ?? 0,
  };
  const attrs: Record<string, unknown> = (() => {
    const { x, ...rest } = _props as WatchStrictModeProbeProps & Record<string, unknown>;
    void x;
    return rest;
  })();
  const [fires, setFires] = useState(0);
  const [immFires, setImmFires] = useState(0);
  const _watch0Seen = useRef<unknown[] | null>(null);

  useEffect(() => {
    const _watch0Cur = [props.x];
    const _watch0Prev = _watch0Seen.current;
    _watch0Seen.current = _watch0Cur;
    if (_watch0Prev === null || _watch0Cur.every((_v, _i) => Object.is(_v, _watch0Prev[_i]))) return;
    const v = props.x;
    setFires(prev => prev + 1);
  }, [props.x]);
  useEffect(() => {
    const v = props.x;
    setImmFires(prev => prev + 1);
  }, [props.x]);

  return (
    <>
    <div {...attrs} data-rozie-s-43b3a2d2="">
      <span data-testid="fires" data-rozie-s-43b3a2d2="">{fires}</span>
      <span data-testid="imm" data-rozie-s-43b3a2d2="">{immFires}</span>
    </div>
    </>
  );
}
