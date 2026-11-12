/** Compile-time assertions shared by the consumer fixtures. */
export type Expect<T extends true> = T;
/** Both directions assign: the public type and the type the component really uses agree. */
export type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
/** The context a render-function / snippet / scoped-slot member is called with. */
export type CtxOf<F> = F extends (...args: infer P) => any ? P[0] : never;
