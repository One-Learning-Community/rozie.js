import { useCallback, useMemo, useRef, useState } from 'react';
import { clsx, useControllableState } from '@rozie/runtime-react';

interface ModelParamShadowProps extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'token' | 'defaultToken' | 'onTokenChange' | 'onVerify' | 'children' | 'dangerouslySetInnerHTML'> {
  token?: string;
  defaultToken?: string;
  onTokenChange?: (token: string) => void;
  onVerify?: (...args: any[]) => void;
}

export default function ModelParamShadow(props: ModelParamShadowProps): JSX.Element {
  const attrs: Record<string, unknown> = (() => {
    const { token, defaultValue, onTokenChange, defaultToken, onVerify, ...rest } = props as ModelParamShadowProps & Record<string, unknown>;
    void token; void defaultValue; void onTokenChange; void defaultToken; void onVerify;
    return rest;
  })();
  const [token, setToken] = useControllableState({
    value: props.token,
    defaultValue: props.defaultToken ?? '',
    onValueChange: props.onTokenChange,
  });
  const _onVerifyRef = useRef(props.onVerify);
  _onVerifyRef.current = props.onVerify;
  const [status, setStatus] = useState('');
  const label = useMemo(() => status + '!', [status]);

  // solve(token): param == the model prop name. `$model.token = token` lowers on
  // Vue to `token.value = token` (param shadows the defineModel ref) pre-fix.
  const solve = useCallback((token$local: any) => {
    setToken(token$local);
    _onVerifyRef.current && _onVerifyRef.current({
      token: token$local
    });
  }, [setToken]);
  // setStatus(status): param == the $data key. `$data.status = status` lowers on
  // Vue to `status.value = status` (param shadows the state ref) pre-fix.
  const setStatus$local = useCallback((status: any) => {
    setStatus(status);
  }, [status]);
  // logLabel(label): param == the $computed name. The bare `label` read lowers on
  // Vue to `label.value` (reads the computed ref, not the param) pre-fix.
  const logLabel = useCallback((label: any) => {
    _onVerifyRef.current && _onVerifyRef.current({
      token: label
    });
  }, [label]);

  return (
    <>
    <div {...attrs} className={clsx("model-param-shadow", (attrs.className as string | undefined))} data-rozie-s-9db1b80e="">
      <button onClick={($event) => { solve('demo-token'); }} data-rozie-s-9db1b80e="">solve</button>
      <button onClick={($event) => { setStatus$local('ready'); }} data-rozie-s-9db1b80e="">status</button>
      <button onClick={($event) => { logLabel('hi'); }} data-rozie-s-9db1b80e="">label</button>
      <span className={"status"} data-rozie-s-9db1b80e="">{status}</span>
    </div>
    </>
  );
}
