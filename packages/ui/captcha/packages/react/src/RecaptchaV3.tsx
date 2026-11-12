import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { flushSync } from 'react-dom';
import { clsx, useControllableState } from '@rozie/runtime-react';
// The v3 api.js loader (inject-once-per-sitekey singleton + ready-gate + token
// execute) lives in a vendored internal module so its branchy logic is
// unit-tested independent of any framework (see internal/loadRecaptchaV3.test.ts).
// codegen copies src/internal/ into every leaf, so this import resolves ×6.
import { loadRecaptchaV3, execute as v3Execute } from './internal/loadRecaptchaV3';

// `disposed` MUST be top-level (not $onMount-local): the exported `execute()`
// below — callable any time via `$expose({ execute })`, including after
// unmount — reads it to guard a late resolve that fires post-unmount. That
// cross-function visibility (not a per-target emitter limitation) is why this
// one stays top-level even after emitter-hardening backlog item #2 landed
// (contrast Captcha.rozie's `disposed`, which IS $onMount-local — its
// exposed handle functions don't read it).

interface RecaptchaV3Props extends Omit<import('react').ComponentPropsWithoutRef<'div'>, 'sitekey' | 'action' | 'token' | 'defaultToken' | 'onTokenChange' | 'executeOnMount' | 'onError' | 'onVerify' | 'children' | 'dangerouslySetInnerHTML'> {
  /**
   * Required. The public reCAPTCHA v3 site key from your Google admin console.
   */
  sitekey: string;
  /**
   * The default action label reported to reCAPTCHA's risk analysis (e.g. `submit`, `login`). Overridable per call via `execute(action)`.
   */
  action?: string;
  /**
   * The latest verification token (two-way `r-model`). As the sole `model: true` prop it drives the Angular `ControlValueAccessor`. Written on each successful `execute()` — read it to attach the fresh token to your request.
   * @example
   * <RecaptchaV3 token={token} onTokenChange={setToken} sitekey="…" action="signup" />
   */
  token?: string;
  defaultToken?: string;
  onTokenChange?: (token: string) => void;
  /**
   * Opt in to running one `execute()` at mount and emitting `@verify` with the initial token. Off by default — v3 is imperative-first and tokens are short-lived (~2 min), so fetch one at the moment of submission rather than eagerly at mount.
   */
  executeOnMount?: boolean;
  onError?: (...args: any[]) => void;
  onVerify?: (...args: any[]) => void;
}

export interface RecaptchaV3Handle {
  execute: (...args: any[]) => any;
}

const RecaptchaV3 = forwardRef<RecaptchaV3Handle, RecaptchaV3Props>(function RecaptchaV3(_props: RecaptchaV3Props, ref): JSX.Element {
  const props: Omit<RecaptchaV3Props, 'action' | 'executeOnMount'> & { action: string; executeOnMount: boolean } = {
    ..._props,
    action: _props.action ?? 'submit',
    executeOnMount: _props.executeOnMount ?? false,
  };
  const attrs: Record<string, unknown> = (() => {
    const { sitekey, action, token, executeOnMount, defaultValue, onTokenChange, defaultToken, onError, onVerify, ...rest } = _props as RecaptchaV3Props & Record<string, unknown>;
    void sitekey; void action; void token; void executeOnMount; void defaultValue; void onTokenChange; void defaultToken; void onError; void onVerify;
    return rest;
  })();
  const disposed = useRef(false);
  const [token, setToken] = useControllableState({
    value: props.token,
    defaultValue: props.defaultToken ?? '',
    onValueChange: props.onTokenChange,
  });
  const _executeOnMountRef = useRef(props.executeOnMount);
  _executeOnMountRef.current = props.executeOnMount;
  const _onErrorRef = useRef(props.onError);
  _onErrorRef.current = props.onError;
  const _onVerifyRef = useRef(props.onVerify);
  _onVerifyRef.current = props.onVerify;
  const _sitekeyRef = useRef(props.sitekey);
  _sitekeyRef.current = props.sitekey;

  // Run a v3 challenge and return a fresh token. The optional `action` arg
  // overrides the prop default for this one call. On success writes the two-way
  // token + emits @verify; on failure emits @error. NB: the resolved param must
  // NOT be named `token` — on Vue, $model.token lowers to a `defineModel('token')`
  // ref named `token`, and a same-named param shadows it (`token.value = token`
  // would write the param). Use `tok` (mirrors Captcha.rozie's `response`).
  //
  // A bare `action` (no author default) is fine — the emitter now lowers a
  // TRAILING `$expose` verb param optional (`action?: any`) whenever it sees a
  // fewer-arg internal call to the SAME verb, which the no-arg
  // executeOnMount path (`execute()`) below is (emitter-hardening backlog
  // item #5). The `action = null` author-side default this comment used to
  // require is gone — the compiler owns the arity now, not this source.
  function execute(action?: any) {
    const a = action != null ? action : props.action;
    return loadRecaptchaV3(props.sitekey).then(() => v3Execute(props.sitekey, {
      action: a
    })).then((tok: any) => {
      if (disposed.current) return tok;
      setToken(tok);
      _onVerifyRef.current && _onVerifyRef.current({
        token: tok,
        action: a
      });
      return tok;
    }).catch((err: any) => {
      if (!disposed.current) _onErrorRef.current && _onErrorRef.current({
        error: err
      });
      throw err;
    });
  }

  const _executeRef = useRef(execute);
  _executeRef.current = execute;
  useEffect(() => {
    disposed.current = false;
    // Warm the script once for this sitekey. If opted in, run an initial execute.
    loadRecaptchaV3(_sitekeyRef.current).then(() => {
      if (disposed.current || !_executeOnMountRef.current) return;
      _executeRef.current();
    }).catch((err: any) => {
      if (disposed.current) return;
      _onErrorRef.current && _onErrorRef.current({
        error: err
      });
    });
    return () => {
      disposed.current = true;
    };
  }, []);

  const _rozieExposeRef = useRef({ execute });
  _rozieExposeRef.current = { execute };
  useImperativeHandle(ref, () => ({ execute: (...args: Parameters<typeof execute>): ReturnType<typeof execute> => flushSync(() => _rozieExposeRef.current.execute(...args)) }), []);

  return (
    <>
    <div style={{ display: "none" }} {...attrs} className={clsx("rozie-recaptcha-v3", (attrs.className as string | undefined))} data-rozie-s-9148a0b0="" />
    </>
  );
});
export default RecaptchaV3;
