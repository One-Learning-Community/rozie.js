/**
 * validatePropTsTypes — typed props (spec §3.5): ROZ026 / ROZ027.
 *
 * A best-effort, primitive-level comparison of each prop's authored `tsType`
 * against its runtime `type:`:
 *
 *   - ROZ027 (error): the runtime type includes `Boolean` but the tsType
 *     (when classifiable) cannot be `true`. Vue prints such props as
 *     `true | (tsType)` so compiler-sfc keeps Boolean casting; a tsType that
 *     excludes `true` would make that print a lie.
 *   - ROZ026 (warning): otherwise, the tsType's non-nullish kinds are disjoint
 *     from the runtime kinds (e.g. `type: Number` with `tsType: 'string'`).
 *
 * Anything the classifier cannot see through — an imported name, a generic,
 * an intersection, `any`/`unknown` — is unclassifiable and never diagnoses. A
 * prop whose runtime `type:` is not a builtin constructor is exempt.
 *
 * Diagnostics are COLLECTED (D-08), never thrown.
 *
 * @experimental — shape may change before v1.0
 */
import * as t from '@babel/types';
import type { Diagnostic } from '../diagnostics/Diagnostic.js';
import { RozieErrorCode } from '../diagnostics/codes.js';
import { printTSType } from '../codegen/renderAuthoredType.js';
import type { PropDecl, PropTypeAnnotation, TypesBlockIR } from './types.js';

type Kind = 'string' | 'number' | 'true' | 'false' | 'function' | 'object' | 'array' | 'nullish';

type LocalDecl = t.TSTypeAliasDeclaration | t.TSInterfaceDeclaration;

function collectLocalDecls(types: TypesBlockIR | null): Map<string, LocalDecl> {
  const out = new Map<string, LocalDecl>();
  if (!types) return out;
  for (const stmt of types.statements) {
    const decl = t.isExportNamedDeclaration(stmt) ? stmt.declaration : stmt;
    if (t.isTSTypeAliasDeclaration(decl) || t.isTSInterfaceDeclaration(decl)) {
      out.set(decl.id.name, decl);
    }
  }
  return out;
}

/**
 * A type literal / interface with a call or construct signature
 * (`{ (x: number): string }`) describes a callable — a function at runtime.
 */
function hasCallSignature(members: t.TSTypeElement[]): boolean {
  return members.some((m) => t.isTSCallSignatureDeclaration(m) || t.isTSConstructSignatureDeclaration(m));
}

/**
 * Classify a TSType into the set of runtime kinds it can hold, or `null` when
 * it cannot be classified (⇒ no diagnostic).
 */
function classifyTsType(
  type: t.TSType,
  localDecls: Map<string, LocalDecl>,
  seen: Set<string>,
): Set<Kind> | null {
  switch (type.type) {
    case 'TSStringKeyword':
      return new Set(['string']);
    case 'TSNumberKeyword':
      return new Set(['number']);
    case 'TSBooleanKeyword':
      return new Set(['true', 'false']);
    case 'TSNullKeyword':
    case 'TSUndefinedKeyword':
    case 'TSVoidKeyword':
      return new Set(['nullish']);
    case 'TSLiteralType': {
      const lit = type.literal;
      if (t.isStringLiteral(lit) || t.isTemplateLiteral(lit)) return new Set(['string']);
      if (t.isNumericLiteral(lit)) return new Set(['number']);
      if (t.isBooleanLiteral(lit)) return new Set([lit.value ? 'true' : 'false']);
      if (t.isUnaryExpression(lit) && t.isNumericLiteral(lit.argument)) return new Set(['number']);
      return null; // bigint literal etc.
    }
    case 'TSTemplateLiteralType':
      return new Set(['string']);
    case 'TSFunctionType':
    case 'TSConstructorType':
      return new Set(['function']);
    case 'TSTypeLiteral':
      return new Set([hasCallSignature(type.members) ? 'function' : 'object']);
    case 'TSMappedType':
      return new Set(['object']);
    case 'TSArrayType':
    case 'TSTupleType':
      return new Set(['array']);
    case 'TSParenthesizedType':
      return classifyTsType(type.typeAnnotation, localDecls, seen);
    case 'TSUnionType': {
      const acc = new Set<Kind>();
      for (const member of type.types) {
        const k = classifyTsType(member, localDecls, seen);
        if (k === null) return null;
        for (const x of k) acc.add(x);
      }
      return acc;
    }
    case 'TSTypeOperator':
      // `readonly X[]` / `readonly [A, B]` — the array-ness survives.
      return type.operator === 'readonly' ? classifyTsType(type.typeAnnotation, localDecls, seen) : null;
    case 'TSTypeReference': {
      if (!t.isIdentifier(type.typeName)) return null; // qualified name (`NS.T`)
      const name = type.typeName.name;
      if (name === 'Array' || name === 'ReadonlyArray') return new Set(['array']);
      if (name === 'Record') return new Set(['object']);
      const local = localDecls.get(name);
      if (!local || type.typeParameters) return null;
      if (t.isTSInterfaceDeclaration(local)) {
        if (hasCallSignature(local.body.body)) return new Set(['function']);
        // A heritage clause may contribute a call signature we cannot see.
        return local.extends && local.extends.length > 0 ? null : new Set(['object']);
      }
      if (local.typeParameters || seen.has(name)) return null;
      const next = new Set(seen);
      next.add(name);
      return classifyTsType(local.typeAnnotation, localDecls, next);
    }
    // any / unknown / never / bigint / object keyword / intersection /
    // indexed access / conditional / typeof / infer / … ⇒ unclassifiable.
    default:
      return null;
  }
}

const RUNTIME_KINDS: Record<string, Kind[]> = {
  String: ['string'],
  Number: ['number'],
  Boolean: ['true', 'false'],
  Function: ['function'],
  Object: ['object'],
  Array: ['array'],
  string: ['string'],
  number: ['number'],
  boolean: ['true', 'false'],
  function: ['function'],
  object: ['object'],
  array: ['array'],
};

/** Runtime kinds of a `type:` annotation, or `null` ⇒ exempt (non-builtin). */
function runtimeKinds(ann: PropTypeAnnotation): Set<Kind> | null {
  if (ann.kind === 'union') {
    const acc = new Set<Kind>();
    for (const m of ann.members) {
      const k = runtimeKinds(m);
      if (k === null) return null;
      for (const x of k) acc.add(x);
    }
    return acc;
  }
  const key = ann.kind === 'identifier' ? ann.name : ann.value;
  const kinds = Object.prototype.hasOwnProperty.call(RUNTIME_KINDS, key) ? RUNTIME_KINDS[key] : undefined;
  return kinds ? new Set(kinds) : null;
}

function printRuntimeType(ann: PropTypeAnnotation): string {
  if (ann.kind === 'union') return `[${ann.members.map(printRuntimeType).join(', ')}]`;
  return ann.kind === 'identifier' ? ann.name : ann.value;
}

/** @experimental */
export function validatePropTsTypes(
  props: PropDecl[],
  types: TypesBlockIR | null,
  diagnostics: Diagnostic[],
): void {
  let localDecls: Map<string, LocalDecl> | null = null;
  for (const prop of props) {
    if (!prop.tsType) continue;
    const runtime = runtimeKinds(prop.typeAnnotation);
    if (runtime === null) continue;
    localDecls ??= collectLocalDecls(types);
    const authored = classifyTsType(prop.tsType, localDecls, new Set());
    if (authored === null) continue;
    const tsText = printTSType(prop.tsType);
    // A function / constructor / conditional top node binds looser than `|`,
    // so the suggested `boolean | …` must parenthesise it to stay valid TS.
    let top: t.TSType = prop.tsType;
    while (t.isTSParenthesizedType(top)) top = top.typeAnnotation;
    const hintText =
      t.isTSFunctionType(top) || t.isTSConstructorType(top) || t.isTSConditionalType(top) ? `(${tsText})` : tsText;
    const rtText = printRuntimeType(prop.typeAnnotation);
    if (runtime.has('true') && !authored.has('true')) {
      diagnostics.push({
        code: RozieErrorCode.PROP_TSTYPE_BOOLEAN_NOT_TRUE,
        severity: 'error',
        message: `Prop '${prop.name}' has runtime type: ${rtText}, which includes Boolean, but its tsType '${tsText}' cannot be true. A bare boolean attribute (\`<C ${prop.name}>\`) means true, so the static type must admit it.`,
        loc: prop.sourceLoc,
        hint: `Include \`boolean\` or \`true\` in the tsType (e.g. \`boolean | ${hintText}\`), or drop Boolean from type:.`,
      });
      continue;
    }
    const nonNullish = [...authored].filter((k) => k !== 'nullish');
    if (nonNullish.length > 0 && nonNullish.every((k) => !runtime.has(k))) {
      diagnostics.push({
        code: RozieErrorCode.PROP_TSTYPE_CONTRADICTS_TYPE,
        severity: 'warning',
        message: `Prop '${prop.name}' has tsType '${tsText}', which contradicts its runtime type: ${rtText}.`,
        loc: prop.sourceLoc,
        hint: 'Make the tsType a narrowing of the runtime type: (or widen type: to match).',
      });
    }
  }
}
