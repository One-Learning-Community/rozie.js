// Quick task 260526-ljo — slot-scope-param rename (`{ item: column }`).
//
// `<template #default="{ item: column }">` in a consumer SFC declares that the
// producer-supplied slot scope value at key `item` should be bound locally to
// the identifier `column`. The lowerer's `parseScopedParams` should populate
// `ParamDecl.bindAs` accordingly:
//
//   - `{ item }`                  → ParamDecl{ name: 'item', bindAs: undefined }
//   - `{ item: column }`          → ParamDecl{ name: 'item', bindAs: 'column' }
//   - `{ item: column, index: idx }`
//                                 → both ParamDecls carry bindAs values
//   - `{ item: { nested } }`      → param skipped + ROZ948 warning emitted
//
// The producer-side validator threadParamTypes (ROZ947) continues to match on
// `name` (`item`), NOT `bindAs` (`column`) — that contract is intentionally
// NOT exercised here (it's the emitters' concern in Task 2).
import { describe, it, expect } from 'vitest';
import * as t from '@babel/types';
import _generate from '@babel/generator';
import { parse } from '../parse.js';
import { lowerToIR } from '../ir/lower.js';
import { createDefaultRegistry } from '../modifiers/registerBuiltins.js';
import { RozieErrorCode } from '../diagnostics/codes.js';
// @babel/generator ships CJS; the default export is the module under ESM interop.
const generate = ((_generate as unknown as { default?: typeof _generate }).default ?? _generate);
import type {
  TemplateNode as IRTemplateNode,
  TemplateElementIR,
  SlotFillerDecl,
} from '../ir/types.js';

/**
 * Build a minimal consumer-SFC source that uses a `<Producer>` component-tag
 * and projects content via `<template #default="<paramsExpr>">`. The Producer
 * itself is a stub `.rozie` source we register via `<components>` block in the
 * caller; for this lowering-only test we don't need the resolver to succeed —
 * we only need `parseScopedParams` to run on the consumer's `<template>` attr
 * value, which happens regardless of whether the Producer tag resolves.
 */
function consumerSource(paramsExpr: string): string {
  return `<rozie name="Consumer">
<components>
{ Producer: './Producer.rozie' }
</components>
<template>
  <Producer>
    <template #default="${paramsExpr}">
      <span>x</span>
    </template>
  </Producer>
</template>
</rozie>
`;
}

/**
 * Lower a consumer source and walk the IR template to find the first
 * SlotFillerDecl. Returns its params + the full diagnostics list.
 */
function lowerFiller(
  source: string,
): {
  params: SlotFillerDecl['params'];
  diagnostics: ReturnType<typeof lowerToIR>['diagnostics'];
  filler: SlotFillerDecl;
} {
  const { ast, diagnostics: parseDiags } = parse(source);
  expect(ast, JSON.stringify(parseDiags)).not.toBeNull();
  const { ir, diagnostics } = lowerToIR(ast!, {
    modifierRegistry: createDefaultRegistry(),
  });
  expect(ir, JSON.stringify(diagnostics)).not.toBeNull();

  // Walk the template to find the first TemplateElement with slotFillers.
  const stack: IRTemplateNode[] = ir!.template ? [ir!.template] : [];
  while (stack.length > 0) {
    const cur = stack.shift()!;
    if (cur.type === 'TemplateElement') {
      const el = cur as TemplateElementIR;
      if (el.slotFillers && el.slotFillers.length > 0) {
        return { params: el.slotFillers[0]!.params, diagnostics, filler: el.slotFillers[0]! };
      }
      stack.push(...el.children);
    } else if (cur.type === 'TemplateFragment') {
      stack.push(...cur.children);
    } else if (cur.type === 'TemplateConditional' || cur.type === 'TemplateMatch') {
      for (const b of cur.branches) stack.push(...b.body);
    } else if (cur.type === 'TemplateLoop') {
      stack.push(...cur.body);
    }
  }
  throw new Error('no SlotFillerDecl found in IR');
}

describe('parseScopedParams — slot-scope-param rename (quick 260526-ljo)', () => {
  it('shorthand `{ item }` → ParamDecl{ name:"item", bindAs:undefined }', () => {
    const { params } = lowerFiller(consumerSource('{ item }'));
    expect(params.length).toBe(1);
    expect(params[0]!.name).toBe('item');
    expect(params[0]!.bindAs).toBeUndefined();
    // Identity binding survives — valueExpression still points at `item`.
    expect(t.isIdentifier(params[0]!.valueExpression)).toBe(true);
    expect((params[0]!.valueExpression as t.Identifier).name).toBe('item');
  });

  it('rename `{ item: column }` → ParamDecl{ name:"item", bindAs:"column" }', () => {
    const { params } = lowerFiller(consumerSource('{ item: column }'));
    expect(params.length).toBe(1);
    expect(params[0]!.name).toBe('item');
    expect(params[0]!.bindAs).toBe('column');
  });

  it('mixed `{ item: column, index: idx }` — both params carry bindAs values', () => {
    const { params } = lowerFiller(
      consumerSource('{ item: column, index: idx }'),
    );
    expect(params.length).toBe(2);
    expect(params[0]!.name).toBe('item');
    expect(params[0]!.bindAs).toBe('column');
    expect(params[1]!.name).toBe('index');
    expect(params[1]!.bindAs).toBe('idx');
  });

  it('mixed shorthand + rename `{ item, index: idx }` — first stays bindAs-less', () => {
    const { params } = lowerFiller(consumerSource('{ item, index: idx }'));
    expect(params.length).toBe(2);
    expect(params[0]!.name).toBe('item');
    expect(params[0]!.bindAs).toBeUndefined();
    expect(params[1]!.name).toBe('index');
    expect(params[1]!.bindAs).toBe('idx');
  });

  it('nested-pattern rename `{ item: { nested } }` — param dropped, ROZ948 emitted', () => {
    const { params, diagnostics } = lowerFiller(
      consumerSource('{ item: { nested } }'),
    );
    // Single property, non-identifier value → dropped → params is empty AND
    // ROZ948 SCOPED_PARAMS_ALL_DROPPED fires (every-property-non-simple branch).
    expect(params.length).toBe(0);
    const warn = diagnostics.find(
      (d) =>
        d.code === RozieErrorCode.SCOPED_PARAMS_ALL_DROPPED &&
        d.severity === 'warning',
    );
    expect(warn, 'expected a ROZ948 warning for nested destructure').toBeDefined();
  });
});

describe('whole-scope binding `#name="scope"` (round 4, C1)', () => {
  it('a bare identifier is scopeAs, with no params and no diagnostics', () => {
    const { params, diagnostics, filler } = lowerFiller(consumerSource('scope'));
    // Round 4c (C10): bound under a generated name, so it cannot capture an emitted identifier.
    expect(filler.scopeAs).toBe('scope$$scope');
    expect(params).toEqual([]);
    expect(diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  });

  it('a destructure leaves scopeAs absent', () => {
    expect('scopeAs' in lowerFiller(consumerSource('{ item }')).filler).toBe(false);
  });
});

// Round 4c (C10) — the whole-scope name is bound under a generated name and the fill's own
// references are rewritten to it, so `#default="props"` cannot capture the identifiers the
// emitters generate (`props.label` on React, `local` on Solid, bare names on Svelte/Vue/Angular).
describe('whole-scope binding rename + ROZ163 (round 4c, C10)', () => {
  function fillSource(scopeName: string, body: string): string {
    return `<rozie name="Consumer">
<components>{ Producer: './Producer.rozie' }</components>
<props>{ label: { type: String, default: '' } }</props>
<template>
  <Producer>
    <template #default="${scopeName}">${body}</template>
  </Producer>
</template>
</rozie>
`;
  }

  function interpolations(filler: SlotFillerDecl): t.Expression[] {
    const out: t.Expression[] = [];
    const walk = (n: IRTemplateNode): void => {
      if (n.type === 'TemplateInterpolation') out.push(n.expression);
      else if (n.type === 'TemplateElement') {
        // A component element's fill bodies are also its children: walk them once.
        if (n.slotFillers) for (const f of n.slotFillers) f.body.forEach(walk);
        else n.children.forEach(walk);
      } else if (n.type === 'TemplateLoop') n.body.forEach(walk);
      else if (n.type === 'TemplateFragment') n.children.forEach(walk);
    };
    filler.body.forEach(walk);
    return out;
  }

  const gen = (e: t.Expression): string => generate(e).code.replace(/\s+/g, ' ');

  it('rewrites the fill\'s references to the generated name and leaves $props alone', () => {
    const { filler, diagnostics } = lowerFiller(
      fillSource('props', '<b>{{ $props.label }}</b><i>{{ props.x }}</i><u :title="JSON.stringify({ props })"></u>'),
    );
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(filler.scopeAs).toBe('props$$scope');
    expect(interpolations(filler).map(gen)).toEqual(['$props.label', 'props$$scope.x']);
    const u = filler.body.find(
      (n): n is TemplateElementIR => n.type === 'TemplateElement' && n.tagName === 'u',
    )!;
    const title = u.attributes.find((a) => a.kind === 'binding' && a.name === 'title') as { expression: t.Expression };
    // A shorthand property keeps its key: `{ props }` → `{ props: props$$scope }`.
    expect(gen(title.expression)).toBe('JSON.stringify({ props: props$$scope })');
  });

  it('does not rename a name an inner binding shadows (arrow param, r-for alias, inner fill)', () => {
    const { filler } = lowerFiller(
      fillSource(
        's',
        '<i>{{ [1].map((s) => s) }}</i><p r-for="s in s.list">{{ s }}</p>' +
          '<Producer><template #default="{ s }">{{ s }}</template></Producer>' +
          '<Producer><template #default="t">{{ s.y }}</template></Producer>',
      ),
    );
    expect(filler.scopeAs).toBe('s$$scope');
    expect(interpolations(filler).map(gen)).toEqual(['[1].map(s => s)', 's', 's', 's$$scope.y']);
    const loop = filler.body.find((n) => n.type === 'TemplateLoop')!;
    expect(gen((loop as { iterableExpression: t.Expression }).iterableExpression)).toBe('s$$scope.list');
  });

  // Round 4e (E3): a write to the scope name is a reference to the fill's binding too. Before,
  // `t.isReferenced` skipped assignment and destructuring-assignment targets, so
  // `@click="props = null"` kept the bare `props` and wrote the component's own `props` on React.
  it('rewrites assignment, destructuring-assignment and update targets (round 4e, E3)', () => {
    const { filler } = lowerFiller(
      fillSource(
        'props',
        '<button @click="props = null">a</button>' +
          '<button @click="({ x: props } = $props)">b</button>' +
          '<button @click="[props, ...props] = [1]">c</button>' +
          '<button @click="({ props = 1 } = {})">d</button>' +
          '<button @click="({ props } = $props)">g</button>' +
          '<button @click="props++">e</button>' +
          '<button @click="() => { let props; props = 1 }">f</button>',
      ),
    );
    expect(filler.scopeAs).toBe('props$$scope');
    const handlers = filler.body
      .filter((n): n is TemplateElementIR => n.type === 'TemplateElement' && n.tagName === 'button')
      .map((b) => gen(b.events[0]!.handler));
    expect(handlers).toEqual([
      'props$$scope = null',
      '{ x: props$$scope } = $props',
      '[props$$scope, ...props$$scope] = [1]',
      '{ props: props$$scope = 1 } = {}',
      '{ props: props$$scope } = $props',
      'props$$scope++',
      // An inner declaration of the name keeps its own writes.
      '() => { let props; props = 1; }',
    ]);
  });

  it.each(['$props', '$data', '$foo', 'let', 'await', 'yield', 'arguments', 'eval'])(
    '`#default="%s"` is ROZ163',
    (name) => {
      const { diagnostics } = lowerFiller(fillSource(name, '<i>x</i>'));
      const err = diagnostics.find((d) => d.code === RozieErrorCode.SLOT_SCOPE_NAME_INVALID);
      expect(err, JSON.stringify(diagnostics)).toBeDefined();
      expect(err!.severity).toBe('error');
      expect(err!.code).toBe('ROZ163');
    },
  );
});
