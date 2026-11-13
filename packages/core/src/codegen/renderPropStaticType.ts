/**
 * renderPropStaticType — typed props (spec §3.5 / §4.1). The ONE printer every
 * target uses for a prop's STATIC (TypeScript) type.
 *
 * - No authored `tsType` ⇒ `fallback(prop.typeAnnotation)` is returned
 *   UNCHANGED, so components without `tsType` stay byte-identical.
 * - An authored `tsType` ⇒ the shared authored-type printer, re-indented for
 *   field placement, and parenthesised when its top node would bind looser
 *   than `|` / `&` (function, constructor, conditional) or IS a union /
 *   intersection. The result is therefore always safe to suffix with
 *   ` | null` / ` | undefined` and to prefix with `true | ` — e.g. the
 *   authored `(row) => string | null` with `default: null` never collapses to
 *   `(row) => string | null | null`.
 *
 * Runtime DECISIONS (Lit `@property` token, Vue runtime `type:`, zero values,
 * Angular CVA boolean detection, …) keep reading `typeAnnotation`; only
 * PRINTING reads `tsType`.
 *
 * @experimental — shape may change before v1.0
 */
import * as t from '@babel/types';
import type { PropDecl, PropTypeAnnotation } from '../ir/types.js';
import { indentContinuation, printTSType } from './renderAuthoredType.js';

/** Look through any number of `TSParenthesizedType` wrappers. */
function unwrapParens(type: t.TSType): t.TSType {
  let cur = type;
  while (t.isTSParenthesizedType(cur)) cur = cur.typeAnnotation;
  return cur;
}

/** @experimental */
export function renderPropStaticType(
  prop: Pick<PropDecl, 'typeAnnotation' | 'tsType'>,
  fallback: (ann: PropTypeAnnotation) => string,
): string {
  if (!prop.tsType) return fallback(prop.typeAnnotation);
  const printed = indentContinuation(printTSType(prop.tsType));
  const top = unwrapParens(prop.tsType);
  const needsParens =
    t.isTSFunctionType(top) ||
    t.isTSConstructorType(top) ||
    t.isTSConditionalType(top) ||
    t.isTSUnionType(top) ||
    t.isTSIntersectionType(top);
  return needsParens ? `(${printed})` : printed;
}

/**
 * True when the TOP-LEVEL type (looking through parentheses) already admits
 * `null`: it is, or is a union with a member that is, `null` / `any` /
 * `unknown`. A function type's return union does NOT count — `(r) => T | null`
 * is a function, never null.
 *
 * @experimental
 */
export function tsTypeAdmitsNull(type: t.TSType): boolean {
  const top = unwrapParens(type);
  const members = t.isTSUnionType(top) ? top.types.map(unwrapParens) : [top];
  return members.some(
    (m) =>
      t.isTSNullKeyword(m) ||
      t.isTSAnyKeyword(m) ||
      t.isTSUnknownKeyword(m) ||
      // A nested union inside parentheses (`(A | null) | B`).
      (t.isTSUnionType(m) && tsTypeAdmitsNull(m)),
  );
}
