/**
 * zoneWrap — the Angular zone boundary primitives (quick 261207-aqa, owner decision
 * "Universal", planner decisions Z-1..Z-9).
 *
 * Engine work a Rozie component starts from `$onMount` / `$watch` runs OUTSIDE the Angular
 * zone (`NgZone.runOutsideAngular`), so an engine frame (a DOM listener, a timer, an rAF
 * chain) adds zero change-detection ticks. Everything that crosses back to CONSUMER code
 * re-enters the zone with `NgZone.run`: script `$emit`, model-prop writes (their
 * `<name>Change` output and the CVA callback) and portal view creation.
 *
 * The component injects `NgZone` as a field initializer, `private __rozieNgZone =
 * inject(NgZone);`, declared FIRST among the class fields (emitAngular gates it on the
 * final class text, so every construct that uses it turns it on). `NgZone` comes from the
 * component's OWN `@angular/core` import — never via `@rozie/runtime-angular`: a foreign
 * core copy would be a different DI token, and prohibition 2 keeps runtime-free components
 * runtime-free. In a zoneless app `NgZone` is `NoopNgZone`, so both calls are pass-throughs.
 *
 * @experimental — shape may change before v1.0
 */
import * as t from '@babel/types';
import { indentCode } from '../../../../core/src/codegen/indentCode.js';

/** The injected-NgZone class field every wrapped construct references. */
export const ZONE_FIELD = '__rozieNgZone';

/** The exact field declaration emitted (first class field) when the class text uses it. */
export const ZONE_FIELD_DECL = `private ${ZONE_FIELD} = inject(NgZone);`;

/**
 * `this.__rozieNgZone.run(() => <expr>)` — ONE expression node, so it stays valid in arrow
 * bodies, ternary arms and sequences. The arrow keeps `this` lexical.
 */
export function zoneRunCall(expr: t.Expression): t.CallExpression {
  return t.callExpression(
    t.memberExpression(t.memberExpression(t.thisExpression(), t.identifier(ZONE_FIELD)), t.identifier('run')),
    [t.arrowFunctionExpression([], expr)],
  );
}

/** True when `node` contains an `await` that belongs to the enclosing function (not a nested one). */
function containsAwait(node: t.Node): boolean {
  let found = false;
  const walk = (n: unknown): void => {
    if (found || !n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      for (const c of n) walk(c);
      return;
    }
    const nn = n as t.Node & Record<string, unknown>;
    if (typeof nn.type !== 'string') return;
    if (nn.type === 'AwaitExpression') {
      found = true;
      return;
    }
    // an `await` inside a nested function belongs to THAT function
    if (t.isFunction(nn)) return;
    for (const key of Object.keys(nn)) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'type') continue;
      walk(nn[key]);
    }
  };
  walk(node);
  return found;
}

/**
 * `this.__rozieNgZone.run(() => <build(args)>)` for a call whose ARGUMENTS may contain `await`.
 *
 * An arrow that holds an `await` must itself be async, and `run`'s callback is not. So any
 * argument containing `await` is evaluated OUTSIDE `run` — passed in as a typed parameter of an
 * immediately-invoked arrow — and only the emit / set call stays inside it:
 *
 *   ((__zoneArg0: any) => this.__rozieNgZone.run(() => this.x.emit(__zoneArg0)))(await f())
 *
 * With no awaited argument this is exactly `zoneRunCall(build(args))`. The awaited argument is
 * evaluated in the caller's own (async) context, in source order relative to the other arguments
 * that stay inline.
 */
export function zoneRunWithArgs<A extends t.Expression | t.SpreadElement | t.ArgumentPlaceholder>(
  args: A[],
  build: (args: A[]) => t.Expression,
): t.Expression {
  const outer: t.Expression[] = [];
  const params: t.Identifier[] = [];
  const inner = args.map((a, i): A => {
    if (t.isSpreadElement(a) && containsAwait(a.argument)) {
      const id = t.identifier(`__zoneArg${i}`);
      id.typeAnnotation = t.tsTypeAnnotation(t.tsAnyKeyword());
      params.push(id);
      outer.push(a.argument);
      return t.spreadElement(t.identifier(`__zoneArg${i}`)) as A;
    }
    if (t.isExpression(a) && containsAwait(a)) {
      const id = t.identifier(`__zoneArg${i}`);
      id.typeAnnotation = t.tsTypeAnnotation(t.tsAnyKeyword());
      params.push(id);
      outer.push(a);
      return t.identifier(`__zoneArg${i}`) as unknown as A;
    }
    return a;
  });
  const call = zoneRunCall(build(inner));
  if (params.length === 0) return call;
  return t.callExpression(t.arrowFunctionExpression(params, call), outer);
}

/**
 * `this.__rozieNgZone.runOutsideAngular(() => { <code> });` as emitted TEXT (the lifecycle
 * and `$watch` assembly sites build strings). `code` is already-generated statements.
 */
export function wrapOutsideAngularText(code: string): string {
  // indentCode leaves the lines inside a multi-line template literal alone (they are string content)
  const indented = indentCode(code);
  return `this.${ZONE_FIELD}.runOutsideAngular(() => {\n${indented}\n});`;
}
