/** Compile-time assertions shared by the consumer fixtures. */
export type Expect<T extends true> = T;
/** `true` only for `any` (nothing else makes `1 & T` admit `0`). */
export type IsAny<T> = 0 extends 1 & T ? true : false;
/**
 * Both directions assign: the public type and the type the component really uses agree.
 * Any-strict on both sides: `any` matches only `any`, so a type that silently collapsed to
 * `any` (an unresolved `tsType`, a lost import) fails the gate instead of passing it.
 */
export type Same<A, B> = IsAny<A> extends true
  ? IsAny<B>
  : IsAny<B> extends true
    ? false
    : [A] extends [B]
      ? [B] extends [A]
        ? true
        : false
      : false;
/** The context a render-function / snippet / scoped-slot member is called with. */
export type CtxOf<F> = F extends (...args: infer P) => any ? P[0] : never;
