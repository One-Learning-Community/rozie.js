/**
 * web-types.mjs — build a JetBrains `web-types.json` for one Vue leaf component from the
 * once-parsed Rozie IR (`ir.props` / `ir.emits` / `ir.slots`).
 *
 * WHY: vue-tsc's generated `*.vue.d.ts` (the `__VLS_*` / positional-generic
 * `DefineComponent` soup) is consumed perfectly by VS Code / Volar but is NOT
 * reliably read by JetBrains IDEs (WEB-57769) — PhpStorm/WebStorm don't surface
 * props/events/slots from it. `web-types` is JetBrains' own native channel for
 * exactly this: a JSON sidecar linked via the package.json `web-types` field
 * that the IDE reads straight out of `node_modules`. It leaves the `.d.ts`
 * untouched, so the VS Code/Volar path carries ZERO risk.
 *
 * Shape follows the modern, well-supported element-plus dialect:
 * `contributions.html.vue-components[]` with `props` (kebab names, `type`
 * array), events under `js.events`, and scoped-slot props via a `type` string.
 * v-model is inferred by the IDE from the model prop + its `update:<prop>`
 * event (both emitted below) — no separate `vue-model` object needed.
 *
 * Copied byte-for-byte (apart from comments) from
 * `packages/ui/text-field/scripts/web-types.mjs`, the newest builder (tsType-aware,
 * 7c26db930). The builder is single-component by construction; data-table ships
 * twelve components, so scripts/codegen.mjs calls it once per component and
 * splices the entries into one document (the rete/chartjs merge).
 *
 * Pure glue over the `@rozie/core` public IR — NO compiler/emitter surface.
 */

import { printTSType } from '@rozie/core';

const WEB_TYPES_SCHEMA =
  'https://raw.githubusercontent.com/JetBrains/web-types/master/schema/web-types.json';

/** camelCase / PascalCase prop name → kebab-case template attribute name. */
export function kebabCase(name) {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/** Map a single Rozie constructor-identifier type name → a web-types type token. */
function identToken(name) {
  switch (name) {
    case 'Array':
      return 'array';
    case 'String':
      return 'string';
    case 'Number':
      return 'number';
    case 'Boolean':
      return 'boolean';
    case 'Object':
      return 'object';
    case 'Function':
      return 'function';
    default:
      // A named type (`DataTableLabelsInput`, `DataTableRowClass`) keeps its case (P-19).
      return name || 'any';
  }
}

/** Rozie typeAnnotation → web-types `type` array (unions flatten to members). */
export function webTypesType(typeAnnotation) {
  if (!typeAnnotation) return ['any'];
  if (typeAnnotation.kind === 'identifier') return [identToken(typeAnnotation.name)];
  if (typeAnnotation.kind === 'union' && Array.isArray(typeAnnotation.members)) {
    const tokens = typeAnnotation.members.flatMap((m) => webTypesType(m));
    return [...new Set(tokens)];
  }
  if (typeAnnotation.name) return [identToken(typeAnnotation.name)];
  return ['any'];
}

/**
 * Rozie Babel `defaultValue` node → a clean web-types `default` string, or
 * `undefined` when there is no useful literal to show (factory arrows, none).
 */
export function webTypesDefault(defaultValue) {
  if (defaultValue == null) return undefined;
  const node = defaultValue;
  switch (node.type) {
    case 'NullLiteral':
      return 'null';
    case 'BooleanLiteral':
      return String(node.value);
    case 'NumericLiteral':
      return String(node.value);
    case 'StringLiteral':
      return JSON.stringify(node.value);
    case 'ArrayExpression':
      return node.elements && node.elements.length ? undefined : '[]';
    case 'ObjectExpression':
      return node.properties && node.properties.length ? undefined : '{}';
    case 'ArrowFunctionExpression': {
      const body = node.body;
      if (body && body.type === 'ArrayExpression')
        return body.elements && body.elements.length ? undefined : '[]';
      if (body && body.type === 'ObjectExpression')
        return body.properties && body.properties.length ? undefined : '{}';
      return undefined;
    }
    case 'Identifier':
      return node.name;
    default:
      return undefined;
  }
}

/** A slot's public name: a per-column family is `<prefix><id>`, the default slot is ''. */
export function slotIdentity(slot) {
  return slot.namePrefix ? `${slot.namePrefix}<id>` : slot.name;
}

/** Build the scoped-slot `type` string from a slot's params (`{ view: any; pos: any }`). */
function slotScopeType(slot) {
  const params = slot.params || [];
  if (!params.length) return undefined;
  const body = params.map((p) => `${p.name}: any`).join('; ');
  return `{ ${body} }`;
}

/**
 * Build the web-types document object for one Vue leaf component.
 *
 * @param {object}  opts
 * @param {object}  opts.ir            once-parsed IR (props/emits/slots)
 * @param {string}  opts.pkgName       leaf package name (e.g. @rozie-ui/data-table-vue)
 * @param {string}  opts.version       leaf version (from its package.json)
 * @param {string}  opts.componentName imported symbol / tag (e.g. DataTable)
 * @param {string}  opts.description   one-line component description (markdown)
 * @param {string}  [opts.docUrl]      docs URL for the component
 * @param {object}  [opts.eventManifest] { [event]: description } prose for events
 * @returns {object} the web-types JSON document (ready to JSON.stringify)
 */
export function buildWebTypes({
  ir,
  pkgName,
  version,
  componentName,
  description,
  docUrl,
  eventManifest = {},
}) {
  // Props → web-types props (kebab attribute names, type array, optional default).
  const props = ir.props.map((p) => {
    const entry = {
      name: kebabCase(p.name),
      ...(p.docs?.description ? { description: p.docs.description } : {}),
      ...(docUrl ? { 'doc-url': docUrl } : {}),
      ...(p.required ? { required: true } : {}),
      type: p.tsType ? [printTSType(p.tsType)] : webTypesType(p.typeAnnotation),
    };
    const def = webTypesDefault(p.defaultValue);
    if (def !== undefined) entry.default = def;
    return entry;
  });

  // Events: the source emits + the model writeback event(s) (drives v-model:<prop>).
  const modelProps = ir.props.filter((p) => p.isModel);
  const events = ir.emits.map((name) => ({
    name,
    ...(eventManifest[name] ? { description: eventManifest[name] } : {}),
    ...(docUrl ? { 'doc-url': docUrl } : {}),
  }));
  for (const mp of modelProps) {
    events.push({
      name: `update:${mp.name}`,
      description: `Emitted with the updated \`${mp.name}\` value; powers \`v-model:${mp.name}\`.`,
      ...(docUrl ? { 'doc-url': docUrl } : {}),
    });
  }

  // Slots: one entry per slot identity (P-19). The template repeats a slot once per structural
  // branch, and a per-column family has an empty `name` with its identity in `namePrefix`, so
  // it is listed by family name (`cell-<id>`). Default '' → "default".
  const slots = [];
  const seen = new Set();
  for (const s of ir.slots) {
    const name = slotIdentity(s) || 'default';
    if (seen.has(name)) continue;
    seen.add(name);
    const scope = slotScopeType(s);
    slots.push({
      name,
      ...(docUrl ? { 'doc-url': docUrl } : {}),
      ...(scope ? { type: scope } : {}),
    });
  }

  return {
    $schema: WEB_TYPES_SCHEMA,
    name: pkgName,
    version,
    'description-markup': 'markdown',
    framework: 'vue',
    contributions: {
      html: {
        'vue-components': [
          {
            name: componentName,
            source: { module: pkgName, symbol: componentName },
            ...(description ? { description } : {}),
            ...(docUrl ? { 'doc-url': docUrl } : {}),
            props,
            js: { events },
            slots,
          },
        ],
      },
    },
  };
}
