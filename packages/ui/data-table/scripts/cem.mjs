/**
 * cem.mjs — build a Custom Elements Manifest (`custom-elements.json`) for the LIT
 * leaf from the once-parsed Rozie IR.
 *
 * WHY (parallel to scripts/web-types.mjs, but for Lit): a Lit leaf publishes a
 * custom element per component (`<rozie-data-table>`, `<rozie-column>`, …). With
 * no manifest, neither VS Code nor JetBrains offer attribute/property/event
 * completion for those tags in HTML/lit-html templates. The Custom Elements
 * Manifest is the web-components-native standard (custom-elements-manifest
 * schema) that BOTH editors read — linked via the
 * package.json `customElements` field. Unlike web-types (Vue/JetBrains-only), CEM
 * is cross-editor and also feeds Storybook / API-doc tooling.
 *
 * Copied byte-for-byte (apart from comments) from
 * `packages/ui/text-field/scripts/cem.mjs`, the newest builder (tsType-aware,
 * 7c26db930). The builder is single-component by construction; data-table ships
 * twelve components, so scripts/codegen.mjs calls it once per component and
 * merges the declarations into one module (the rete/chartjs merge). The
 * CURRENT Lit emitter (kebab-cased: `total-pages`, `model-value-change`), not the
 * pre-0.8.0 lowercase form — tests/sidecars.test.ts checks both against the
 * emitted leaf source.
 *
 * Everything here is derivable from the IR + the Lit emit conventions this
 * repo's emitter uses, verified against the emitted DataTable.ts:
 *   - tag name        = `rozie-` + kebab(componentName)   (@customElement)
 *   - model event     = `<kebab(modelProp)>-change`        (createLitControllable…)
 *   - HTML attribute  = kebab-cased prop name (`totalPages` -> `total-pages`; the
    emitter declares `attribute: '<kebab>'` whenever it differs from the lowercase)
 *   - source events   = ir.emits, kebab-cased at dispatch (quick 260811-nre,
 *     D-01 — a multi-word emit name like `regionIn` is dispatched hyphenated
 *     as `region-in`, NOT dispatched verbatim)
 *
 * Pure glue over the `@rozie/core` public IR — NO compiler/emitter surface.
 */

import { litEventName } from '../../lit-event-name.mjs';
import { printTSType } from '@rozie/core';
import { slotIdentity } from './web-types.mjs';

const SCHEMA_VERSION = '2.1.0';

/** camelCase / PascalCase → kebab-case (for the custom-element tag name). */
function kebab(name) {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/** Rozie constructor-identifier type → a TS `type.text` string for CEM. */
function litTypeText(typeAnnotation) {
  if (!typeAnnotation) return 'any';
  if (typeAnnotation.kind === 'union' && Array.isArray(typeAnnotation.members)) {
    return [...new Set(typeAnnotation.members.map(litTypeText))].join(' | ');
  }
  if (typeAnnotation.kind === 'identifier') {
    switch (typeAnnotation.name) {
      case 'Array':
        return 'any[]';
      case 'String':
        return 'string';
      case 'Number':
        return 'number';
      case 'Boolean':
        return 'boolean';
      case 'Object':
        return 'Record<string, any>';
      case 'Function':
        // Parenthesized so it reads correctly inside a union (`string | ((…) => any)`).
        return '((...args: any[]) => any)';
      default:
        return typeAnnotation.name || 'any';
    }
  }
  return 'any';
}

/** Babel default node → a CEM `default` string, or undefined when not a clean literal. */
function defaultText(node) {
  if (node == null) return undefined;
  switch (node.type) {
    case 'NullLiteral':
      return 'null';
    case 'BooleanLiteral':
    case 'NumericLiteral':
      return String(node.value);
    case 'StringLiteral':
      return JSON.stringify(node.value);
    case 'ArrayExpression':
      return node.elements?.length ? undefined : '[]';
    case 'ObjectExpression':
      return node.properties?.length ? undefined : '{}';
    case 'ArrowFunctionExpression': {
      const b = node.body;
      if (b?.type === 'ArrayExpression') return b.elements?.length ? undefined : '[]';
      if (b?.type === 'ObjectExpression') return b.properties?.length ? undefined : '{}';
      return undefined;
    }
    case 'Identifier':
      return node.name;
    default:
      return undefined;
  }
}

/**
 * Build the Custom Elements Manifest document for one Lit leaf component.
 *
 * @param {object}  opts
 * @param {object}  opts.ir            once-parsed IR (props/emits/slots/expose)
 * @param {string}  opts.componentName class / symbol name (e.g. DataTable)
 * @param {string}  [opts.description] component description (markdown)
 * @param {string}  [opts.modulePath]  published module path (default dist/index.mjs)
 * @param {object}  [opts.eventManifest]  { [event]: description }
 * @param {object}  [opts.handleManifest] { [method]: description } for exposed methods
 * @returns {object} the CEM JSON document
 */
export function buildCustomElementsManifest({
  ir,
  componentName,
  description,
  modulePath = 'dist/index.mjs',
  eventManifest = {},
  handleManifest = {},
}) {
  const tagName = `rozie-${kebab(componentName)}`;
  const modelProps = ir.props.filter((p) => p.isModel);

  // Fields (reactive properties) + exposed methods → CEM `members`.
  const fieldMembers = ir.props.map((p) => {
    const m = {
      kind: 'field',
      name: p.name,
      ...(p.docs?.description ? { description: p.docs.description } : {}),
      type: { text: p.tsType ? printTSType(p.tsType) : litTypeText(p.typeAnnotation) },
      attribute: litEventName(p.name),
    };
    const def = defaultText(p.defaultValue);
    if (def !== undefined) m.default = def;
    return m;
  });
  const methodMembers = (ir.expose || []).map((mth) => ({
    kind: 'method',
    name: mth.name,
    ...(handleManifest[mth.name] ? { description: handleManifest[mth.name] } : {}),
  }));

  // HTML attributes (kebab-cased property name, as the Lit emitter declares them), linked to their field.
  const attributes = ir.props.map((p) => {
    const a = {
      name: litEventName(p.name),
      ...(p.docs?.description ? { description: p.docs.description } : {}),
      type: { text: p.tsType ? printTSType(p.tsType) : litTypeText(p.typeAnnotation) },
      fieldName: p.name,
    };
    const def = defaultText(p.defaultValue);
    if (def !== undefined) a.default = def;
    return a;
  });

  // Events: source emits, kebab-cased at dispatch via the shared litEventName
  // (the compiler's own toKebabCase algorithm — a superset of the tag-name
  // kebab()) + the model `<prop>-change` writeback.
  const events = ir.emits.map((name) => ({
    name: litEventName(name),
    type: { text: 'CustomEvent' },
    ...(eventManifest[name] ? { description: eventManifest[name] } : {}),
  }));
  for (const mp of modelProps) {
    events.push({
      name: `${litEventName(mp.name)}-change`,
      type: { text: 'CustomEvent' },
      description: `Fired with the updated \`${mp.name}\` (\`event.detail\`) when it changes.`,
    });
  }

  // Slots (real light-DOM <slot>s the emitter renders): default '' + named.
  // One entry per slot identity (P-19): the template repeats a slot per structural branch, and a
  // per-column family is listed by family name (`cell-<id>`), not as a second nameless slot.
  const slots = [];
  const seen = new Set();
  for (const s of ir.slots) {
    const name = slotIdentity(s);
    if (seen.has(name)) continue;
    seen.add(name);
    slots.push({
      name,
      ...(s.params?.length
        ? { description: `Scoped slot — props: ${s.params.map((p) => p.name).join(', ')}.` }
        : {}),
    });
  }

  const declRef = { name: componentName, module: modulePath };

  return {
    schemaVersion: SCHEMA_VERSION,
    readme: '',
    modules: [
      {
        kind: 'javascript-module',
        path: modulePath,
        declarations: [
          {
            kind: 'class',
            ...(description ? { description } : {}),
            name: componentName,
            tagName,
            customElement: true,
            superclass: { name: 'LitElement', package: 'lit' },
            members: [...fieldMembers, ...methodMembers],
            attributes,
            events,
            slots,
          },
        ],
        exports: [
          { kind: 'js', name: componentName, declaration: declRef },
          { kind: 'js', name: 'default', declaration: declRef },
          { kind: 'custom-element-definition', name: tagName, declaration: declRef },
        ],
      },
    ],
  };
}
