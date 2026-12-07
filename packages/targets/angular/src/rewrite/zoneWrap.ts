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

/**
 * `this.__rozieNgZone.runOutsideAngular(() => { <code> });` as emitted TEXT (the lifecycle
 * and `$watch` assembly sites build strings). `code` is already-generated statements.
 */
export function wrapOutsideAngularText(code: string): string {
  const indented = code
    .split('\n')
    .map((l) => (l.length > 0 ? `  ${l}` : l))
    .join('\n');
  return `this.${ZONE_FIELD}.runOutsideAngular(() => {\n${indented}\n});`;
}
